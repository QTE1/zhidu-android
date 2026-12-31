import type { Question, Subject } from '../types/question'
import type { QuestionProgress } from '../types/storage'
import type { ModuleMeta } from './roiEngine'

export type BlastTierId = 'must' | 'push' | 'tolerate'
export type ModuleSortBy = 'smart' | 'annual' | 'stars'

export interface TierInfo {
  id: BlastTierId
  title: string
  subtitle: string
  target: string
  reason: string
  count: number
  mastered: number
}

export interface ModuleStat {
  id: string
  name: string
  roiTier: string
  roiLabel: string
  fullScore: number
  totalScore: number
  questionCount: number
  practiceCount: number
  yearMin: number
  yearMax: number
  yearCount: number
  annualScore: number
  perQuestionScore: number
  /** 难度 1-5 整数星 */
  stars: number
  freqScore: number
  valueScore: number
  easyScore: number
  composite: number
  strengthCount: number
  tags: string[]
  masteredCount: number
  progressPct: number
  tiers: TierInfo[]
  rank: number
}

const TYPE_BASE: Record<string, number> = {
  choice: 2,
  fill: 2.5,
  calc: 3.5,
  app: 4,
  proof: 4.5,
  vocab_grammar: 1.5,
  reading: 2.5,
  tf: 2,
  cloze: 3,
  trans_choice: 2.5,
  banked_cloze: 3,
  trans_ce: 4,
  error_corr: 3.5,
  writing: 4,
}

const TIER_BASE: Record<string, number> = { T0: -0.35, T1: 0, T2: 0.3, T3: 0.6 }

export function questionDifficultyStars(q: Question): number {
  const base = TYPE_BASE[q.questionType] ?? 2.8
  const tierAdj = TIER_BASE[q.roiTier] ?? 0
  const analysisLen = (q.analysis || '').length
  const lenAdj = analysisLen > 900 ? 0.4 : analysisLen > 450 ? 0.2 : analysisLen < 90 && q.questionType !== 'choice' ? -0.15 : 0
  const raw = base + tierAdj + lenAdj
  return Math.max(1, Math.min(5, Math.round(raw)))
}

/** Mutually exclusive & exhaustive 3-tier classification for every question in a module. */
export function tierForQuestion(q: Question): BlastTierId {
  const stars = questionDifficultyStars(q)
  if (q.roiTier === 'T0' && stars <= 3) return 'must'
  if (q.roiTier === 'T1' && stars <= 2) return 'must'
  if (q.roiTier === 'T3' || stars >= 4) return 'tolerate'
  return 'push'
}

export function moduleTierForQuestions(qs: Question[], id: BlastTierId): Question[] {
  return qs.filter((q) => tierForQuestion(q) === id)
}

export function computeModuleStats(
  modules: readonly ModuleMeta[],
  allSubjectQuestions: Question[],
  practiceQuestions: Question[],
  progressMap: Record<string, QuestionProgress>,
  subject: Subject,
): { stats: ModuleStat[]; yearMin: number; yearMax: number; yearCount: number } {
  const pool = allSubjectQuestions.filter((q) => q.subject === subject && !q.simulated)
  const yearsSet = new Set(pool.map((q) => q.year).filter((y) => Number.isFinite(y) && y > 1990))
  const yearCount = Math.max(1, yearsSet.size)
  const yearMin = yearsSet.size ? Math.min(...Array.from(yearsSet)) : 0
  const yearMax = yearsSet.size ? Math.max(...Array.from(yearsSet)) : 0

  const raw = modules.map((mod) => {
    const qs = pool.filter((q) => q.moduleId === mod.id)
    const practiceQs = practiceQuestions.filter((q) => q.subject === subject && q.moduleId === mod.id)
    const totalScore = qs.reduce((acc, q) => acc + (Number(q.score) || 0), 0)
    const annualScore = totalScore / yearCount
    const perQuestionScore = qs.length ? totalScore / qs.length : 0
    const modYears = new Set(qs.map((q) => q.year)).size
    const freqRatio = modYears / yearCount
    const density = qs.length / yearCount
    const avgStars = qs.length ? qs.reduce((s, q) => s + questionDifficultyStars(q), 0) / qs.length : 3
    const stars = qs.length ? Math.max(1, Math.min(5, Math.round(avgStars))) : 3

    const masteredCount = practiceQs.filter((q) => progressMap[q.id]?.mastery === 1).length

    const tierDefs: Array<Omit<TierInfo, 'count' | 'mastered'>> = [
      {
        id: 'must',
        title: '必须拿满分',
        subtitle: '高频基础与核心套路题 · 目标正确率 ≥95%',
        target: '必须拿满分',
        reason: 'ROI T0/T1 低难度基本盘，公式和套路固定，尽量少丢分。',
      },
      {
        id: 'push',
        title: '重点突破',
        subtitle: '中档综合题 · 目标正确率 ≥80%',
        target: '重点突破',
        reason: '难度中等、常考综合变换，集中突破能把总分往上抬一档。',
      },
      {
        id: 'tolerate',
        title: '可以有容错',
        subtitle: '高难度/偏难怪题 · 允许取舍，争步骤分',
        target: '可以有容错',
        reason: '难度 4–5 星或 T3 低频偏难考点，考场时间紧可战略性放在最后，平时练思路拿步骤分。',
      },
    ]
    const tiers: TierInfo[] = tierDefs.map((def) => {
      const inTier = moduleTierForQuestions(practiceQs, def.id)
      return {
        ...def,
        count: inTier.length,
        mastered: inTier.filter((q) => progressMap[q.id]?.mastery === 1).length,
      }
    })

    return {
      id: mod.id,
      name: mod.name,
      roiTier: mod.roiTier,
      roiLabel: mod.roiLabel,
      fullScore: mod.fullScore,
      totalScore,
      questionCount: qs.length,
      practiceCount: practiceQs.length,
      yearMin,
      yearMax,
      yearCount,
      annualScore,
      perQuestionScore,
      stars,
      freqRaw: 0.6 * freqRatio + 0.4 * Math.min(1.5, density / 8),
      valueRaw: annualScore,
      easyRaw: (mod.roiTier === 'T0' ? 1 : mod.roiTier === 'T1' ? 0.8 : mod.roiTier === 'T2' ? 0.52 : 0.25) * 0.5 + (1 - (stars - 1) / 4) * 0.5,
      masteredCount,
      progressPct: practiceQs.length ? Math.round((masteredCount / practiceQs.length) * 100) : 0,
      tiers,
    }
  })

  // Normalize across modules of the same subject
  const maxAnnual = Math.max(1e-6, ...raw.map((r) => r.valueRaw))
  const maxFreq = Math.max(1e-6, ...raw.map((r) => r.freqRaw))

  const withScores = raw.map((r) => {
    const freqScore = Math.min(1, r.freqRaw / maxFreq)
    const valueScore = r.valueRaw / maxAnnual
    const easyScore = r.easyRaw
    const composite = Number((0.4 * valueScore + 0.35 * easyScore + 0.25 * freqScore).toFixed(4))
    return { ...r, freqScore, valueScore, easyScore, composite }
  })

  const percentile = (vals: number[], v: number) => {
    if (vals.length <= 1) return 1
    const sorted = [...vals].sort((a, b) => a - b)
    const below = sorted.filter((x) => x < v - 1e-9).length
    return below / (vals.length - 1)
  }
  const fVals = withScores.map((x) => x.freqScore)
  const sVals = withScores.map((x) => x.valueScore)
  const eVals = withScores.map((x) => x.easyScore)

  const tagged = withScores.map((r) => {
    const pF = percentile(fVals, r.freqScore)
    const pS = percentile(sVals, r.valueScore)
    const pE = percentile(eVals, r.easyScore)
    const flags = [
      { ok: pF >= 0.5, label: '最常考' },
      { ok: pS >= 0.5, label: '分值多' },
      { ok: pE >= 0.5, label: '好得分' },
    ].filter((x) => x.ok)
    return { ...r, strengthCount: flags.length, tags: flags.map((x) => x.label) }
  })

  const ranked = [...tagged].sort((a, b) => {
    if (b.strengthCount !== a.strengthCount) return b.strengthCount - a.strengthCount
    if (Math.abs(b.composite - a.composite) > 1e-6) return b.composite - a.composite
    if (b.annualScore !== a.annualScore) return b.annualScore - a.annualScore
    return a.stars - b.stars
  })

  const rankMap = new Map(ranked.map((r, idx) => [r.id, idx + 1]))
  const stats: ModuleStat[] = tagged
    .map((t) => ({ ...t, rank: rankMap.get(t.id) ?? 99 }))
    .sort((a, b) => a.rank - b.rank)

  return { stats, yearMin, yearMax, yearCount }
}

export function sortModuleStats(stats: ModuleStat[], sortBy: ModuleSortBy): ModuleStat[] {
  const arr = [...stats]
  if (sortBy === 'annual') return arr.sort((a, b) => b.annualScore - a.annualScore || b.strengthCount - a.strengthCount)
  if (sortBy === 'stars') return arr.sort((a, b) => a.stars - b.stars || b.annualScore - a.annualScore)
  return arr.sort((a, b) => a.rank - b.rank)
}

/** 专项优先权重：未掌握/薄弱专项优先（越薄弱越高），已全部掌握降权。复用 masteredCount/practiceCount/composite，不另起判定。 */
export function moduleBlastWeight(st: ModuleStat): number {
  if (st.practiceCount === 0) return 0.05
  const unmastered = Math.max(0, st.practiceCount - st.masteredCount)
  if (unmastered === 0) return 0.15
  const weakRatio = unmastered / st.practiceCount
  return 1 + weakRatio * 2 + st.composite
}

/** 推荐「继续未掌握专项」的目标：掌握度最低（权重最高）的未掌握专项；全部掌握时返回 null。 */
export function pickRecommendedUnmasteredModule(stats: ModuleStat[]): ModuleStat | null {
  const candidates = stats.filter((s) => s.practiceCount > s.masteredCount)
  if (!candidates.length) return null
  return [...candidates].sort(
    (a, b) => moduleBlastWeight(b) - moduleBlastWeight(a) || a.rank - b.rank,
  )[0]
}

/** 专项列表加权随机洗牌：未掌握/薄弱专项整体排前、已掌握排后，组内每次打开顺序不同（不重不漏）。 */
export function orderBlastModules(stats: ModuleStat[], rng: () => number = Math.random): ModuleStat[] {
  return stats
    .map((s) => ({ s, key: Math.pow(Math.max(1e-9, rng()), 1 / moduleBlastWeight(s)) }))
    .sort((a,b)=>Number(a.s.practiceCount<=a.s.masteredCount)-Number(b.s.practiceCount<=b.s.masteredCount)||b.key-a.key)
    .map((x) => x.s)
}

export function starString(stars: number): string {
  const n = Math.max(1, Math.min(5, Math.round(stars)))
  return '★'.repeat(n) + '☆'.repeat(5 - n)
}
