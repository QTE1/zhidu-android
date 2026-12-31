import {questionRef} from './questionSource'
import {parseModelJson} from './modelJson'
import type { Question, Subject } from '../types/question'
import type {
  AppState,
  AttemptRecord,
  GrowthCoachState,
  GrowthDepthLevel,
  GrowthDepthResult,
  GrowthMessage,
  GrowthNextType,
  GrowthReflectionAnalysis,
  GrowthStage,
  LearnerProfileMemory,
} from '../types/storage'
import { canRecommend } from './roiEngine'
import { keyOf, rankFocus, topic, type Measures } from './coach'
import { createEmptyLearnerMemory } from './storage'

const independent = (a: AttemptRecord, m: Measures) => a.tier === 'mastered' && !m[a.id]?.guess && !m[a.id]?.assisted

export const GROWTH_THRESHOLD = { window: 5, needIndependent: 4, streak: 3 } as const

export function createEmptyGrowthCoach(): GrowthCoachState {
  return { version: 1, stages: {}, messages: [] }
}

export function stageIdFor(subject: Subject, key: string) {
  return `${subject}::${key}`
}

export function depthLabel(level: GrowthDepthLevel) {
  return level === 'transfer' ? '能迁移' : level === 'clear' ? '讲得清' : '会套方法'
}

function validQuestion(a: AttemptRecord, q: Question | undefined): q is Question {
  return !!q && q.subject === a.subject && (!a.expectedAnswer || a.expectedAnswer === q.answer)
}

export function pickNextType(
  subject: Subject,
  currentKey: string,
  launchable: Question[],
  state: AppState,
  metrics: Measures = {},
  now = Date.now()
): GrowthNextType | undefined {
  const ranked = rankFocus(subject, launchable, state, metrics, now).filter((f) => f.key !== currentKey)
  const candidates = ranked
    .map((f) => {
      const q = launchable.find(
        (x) => x.subject === subject && keyOf(x) === f.key && canRecommend(x) && !x.id.startsWith('ai_')
      )
      return q ? { f, q } : undefined
    })
    .filter((x): x is { f: (typeof ranked)[number]; q: Question } => !!x)
  const picked = candidates.find((c) => c.f.kind !== 'solid') ?? candidates[0]
  if (!picked) return undefined
  return {
    key: picked.f.key,
    name: topic(picked.q) || picked.f.name,
    moduleId: picked.q.moduleId,
    ...(picked.q.routineId ? { routineId: picked.q.routineId } : {}),
    reason: picked.f.kind === 'solid' ? '换个新类型，保持迁移手感' : picked.f.reason,
  }
}

export interface StageEvaluation {
  stage: GrowthStage
  passed: boolean
  newlyPassed: boolean
  next?: GrowthNextType
}

export function evaluateStageForType(
  subject: Subject,
  key: string,
  bank: Question[],
  launchable: Question[],
  state: AppState,
  metrics: Measures = {},
  now = Date.now()
): StageEvaluation | undefined {
  const byId = new Map(bank.map((q) => [q.id, q]))
  const related = (state.attemptHistory ?? [])
    .filter((a) => a.subject === subject)
    .map((a) => ({ a, q: byId.get(a.questionId) }))
    .filter((x): x is { a: AttemptRecord; q: Question } => validQuestion(x.a, x.q) && keyOf(x.q) === key)
    .map((x) => x.a)
    .sort((a, b) => b.answeredAt - a.answeredAt)
  if (!related.length) return undefined
  const latestQ = byId.get(related[0].questionId)!
  const recent = related.slice(0, GROWTH_THRESHOLD.window)
  const independentRecent = recent.filter((a) => independent(a, metrics))
  const last3 = recent.slice(0, GROWTH_THRESHOLD.streak)
  const passed =
    recent.length >= GROWTH_THRESHOLD.needIndependent &&
    independentRecent.length >= GROWTH_THRESHOLD.needIndependent &&
    last3.length === GROWTH_THRESHOLD.streak &&
    last3.every((a) => independent(a, metrics))
  const id = stageIdFor(subject, key)
  const existing = state.growthCoach?.stages[id]
  const already = existing?.status === 'ready' || existing?.status === 'reflected'
  const newlyPassed = passed && !already
  const next =
    existing?.next ??
    (passed || already ? pickNextType(subject, key, launchable, state, metrics, now) : undefined)
  const stage: GrowthStage = {
    id,
    subject,
    key,
    moduleId: latestQ.moduleId,
    ...(latestQ.routineId ? { routineId: latestQ.routineId } : {}),
    name: topic(latestQ) || latestQ.moduleName,
    status: existing?.status === 'reflected' ? 'reflected' : already ? 'ready' : passed ? 'ready' : 'learning',
    independentCount: independentRecent.length,
    sampleCount: recent.length,
    lastAttemptAt: related[0].answeredAt,
    reachedAt: existing?.reachedAt ?? (passed ? now : undefined),
    updatedAt: now,
    next,
    ...(existing?.depth ? { depth: existing.depth } : {}),
    ...(existing?.reflection ? { reflection: existing.reflection } : {}),
  }
  return { stage, passed, newlyPassed, next }
}

export function evaluateRoundStages(
  subject: Subject,
  attempts: AttemptRecord[],
  bank: Question[],
  launchable: Question[],
  state: AppState,
  metrics: Measures = {},
  now = Date.now()
): StageEvaluation[] {
  const byId = new Map(bank.map((q) => [q.id, q]))
  const keys = [...new Set(attempts.map((a) => byId.get(a.questionId)).filter((q): q is Question => !!q).map(keyOf))]
  return keys
    .map((key) => evaluateStageForType(subject, key, bank, launchable, state, metrics, now))
    .filter((x): x is StageEvaluation => !!x)
}

export function pickQuestionsForType(
  bank: Question[],
  state: AppState,
  subject: Subject,
  key: string,
  count = 4
) {
  const pool = bank.filter(
    (q) =>
      q.subject === subject &&
      canRecommend(q) &&
      !q.id.startsWith('ai_') &&
      q.moduleId !== 'eng_legacy_grammar' &&
      q.questionType !== 'banked_cloze' &&
      keyOf(q) === key
  )
  if (!pool.length) return []
  const fresh = pool.filter((q) => !state.progressMap[q.id])
  const base = fresh.length >= Math.min(2, count) ? fresh : pool
  return base
    .slice()
    .sort((a, b) => b.year - a.year || a.number - b.number || a.id.localeCompare(b.id))
    .slice(0, count)
}

export function buildStageReadyMessage(stage: GrowthStage) {
  const nextLine = stage.next
    ? `下一类别在这儿反复刷了，换【${stage.next.name}】——${stage.next.reason}。`
    : '这类型已经稳住，可以换个类型继续。'
  return [
    `【${stage.name}】这一阶段过关了：最近 ${stage.sampleCount} 题里 ${stage.independentCount} 题独立做对，最近 3 题连续没靠提示。`,
    nextLine,
    '先做 2 道深挖题测测深度，或者用你自己的话把这类题的识别信号、关键步骤、易错点复盘一遍，我对照着帮你挑漏。',
  ].join('\n\n')
}

export function applyStageResults(state: AppState, results: StageEvaluation[], now = Date.now()) {
  if (!results.length) return { state, changed: false }
  const growth = state.growthCoach ?? createEmptyGrowthCoach()
  const stages = { ...growth.stages }
  const messages = growth.messages.slice()
  let changed = false
  for (const result of results) {
    const existing = stages[result.stage.id]
    if (result.newlyPassed && (!existing || existing.status === 'learning')) {
      const passed: GrowthStage = {
        ...result.stage,
        status: 'ready',
        reachedAt: result.stage.reachedAt ?? now,
        updatedAt: now,
      }
      stages[passed.id] = passed
      const message: GrowthMessage = {
        id: `growth-ready-${passed.id}-${now}`,
        subject: passed.subject,
        stageId: passed.id,
        kind: 'stage_ready',
        text: buildStageReadyMessage(passed),
        at: now,
        read: false,
      }
      messages.push(message)
      changed = true
    } else if ((!existing || existing.status === 'learning') && result.stage.status === 'learning') {
      const prev = existing
      if (
        !prev ||
        prev.independentCount !== result.stage.independentCount ||
        prev.sampleCount !== result.stage.sampleCount ||
        prev.lastAttemptAt !== result.stage.lastAttemptAt
      ) {
        stages[result.stage.id] = { ...result.stage, status: 'learning' }
        changed = true
      }
    }
  }
  if (!changed) return { state, changed: false }
  return {
    state: { ...state, growthCoach: { version: 1 as const, stages, messages: messages.slice(-40) } },
    changed: true,
  }
}

export function computeDepthResult(
  attemptIds: string[],
  attempts: AttemptRecord[],
  metrics: Measures,
  runStarted: number,
  now = Date.now()
): GrowthDepthResult {
  const byId = new Map(attempts.map((a) => [a.id, a]))
  const rows = attemptIds.map((id) => byId.get(id)).filter((a): a is AttemptRecord => !!a)
  const total = rows.length
  const correct = rows.filter((a) => independent(a, metrics)).length
  const ratio = total ? correct / total : 0
  // 深挖固定 2 题：2/2「能迁移」、1/2「讲得清」、0/2「会套方法」；
  // 其他题量按 80% / 60% 两档换算，60% 向上取整避免出现无法触发的档位。
  const clearCount = total === 2 ? 1 : Math.ceil(total * 0.6)
  const level: GrowthDepthLevel =
    total > 0 && ratio >= 0.8 ? 'transfer' : total > 0 && correct >= clearCount ? 'clear' : 'basic'
  return { level, correct, total, at: now, attemptIds: rows.map((a) => a.id), runStarted }
}

export function applyDepthResult(
  state: AppState,
  stageId: string,
  attemptIds: string[],
  metrics: Measures,
  runStarted: number,
  now = Date.now()
) {
  const growth = state.growthCoach ?? createEmptyGrowthCoach()
  const stage = growth.stages[stageId]
  if (!stage || stage.depth?.runStarted === runStarted) return { state, changed: false }
  const depth = computeDepthResult(attemptIds, state.attemptHistory ?? [], metrics, runStarted, now)
  if (!depth.total) return { state, changed: false }
  const nextStage: GrowthStage = { ...stage, depth, updatedAt: now }
  const message: GrowthMessage = {
    id: `growth-depth-${stageId}-${runStarted}`,
    subject: stage.subject,
    stageId,
    kind: 'depth_done',
    text: buildDepthDoneMessage(nextStage, depth),
    at: now,
    read: false,
  }
  const messages = [...growth.messages.filter((m) => m.id !== message.id), message].slice(-40)
  return {
    state: {
      ...state,
      growthCoach: { ...growth, stages: { ...growth.stages, [stageId]: nextStage }, messages },
    },
    changed: true,
  }
}

export function buildDepthDoneMessage(stage: GrowthStage, depth: GrowthDepthResult) {
  return [
    `深挖检测结果出来了：【${stage.name}】现在是「${depthLabel(depth.level)}」——独立做对 ${depth.correct}/${depth.total} 题。`,
    '接下来别急着刷下一类，先用 2–3 句话复盘：这类题的识别信号是什么？关键步骤是什么？最容易错在哪？',
    '写成你自己的话发给我，我拿你的复盘对照真实作答和解析，帮你挑出漏掉的和你总结错的地方。',
  ].join('\n\n')
}

export function parseReflectionAnalysis(raw: string): GrowthReflectionAnalysis {
  const match = raw.match(/\{[\s\S]*\}/)
  if (!match) throw Error('模型未返回有效的复盘分析 JSON，请重试一次。')
  const obj = parseModelJson(match[0]) as Record<string, unknown>
  const texts = (value: unknown, max = 4) =>
    Array.isArray(value)
      ? value
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .map((x) => x.trim().slice(0, 220))
          .slice(0, max)
      : []
  const wrong = Array.isArray(obj.wrong)
    ? obj.wrong
        .map((item) => {
          if (typeof item === 'string' && item.trim()) {
            return { said: item.trim().slice(0, 120), correction: '这一步和参考解析不一致，需要按正确步骤更正。' }
          }
          if (!item || typeof item !== 'object') return undefined
          const row = item as Record<string, unknown>
          const said = typeof row.said === 'string' ? row.said.trim().slice(0, 120) : ''
          const correction = typeof row.correction === 'string' ? row.correction.trim().slice(0, 240) : ''
          return said || correction ? { said: said || '（你复盘中的说法）', correction: correction || '需要按参考解析更正。' } : undefined
        })
        .filter((x): x is { said: string; correction: string } => !!x)
        .slice(0, 4)
    : []
  const nextAction =
    typeof obj.nextAction === 'string' && obj.nextAction.trim()
      ? obj.nextAction.trim().slice(0, 240)
      : '把复盘里漏掉的那一步补成一句能执行的检查动作，下一道同类题先做它。'
  const personalized =
    typeof obj.personalized === 'string' && obj.personalized.trim()
      ? obj.personalized.trim().slice(0, 240)
      : undefined
  return {
    correct: texts(obj.correct),
    missing: texts(obj.missing),
    wrong,
    nextAction,
    ...(personalized ? { personalized } : {}),
    source: 'ai',
  }
}

export function localReflectionFallback(stage: GrowthStage, _text: string): GrowthReflectionAnalysis {
  return {
    correct: [`你已经主动用文字复盘了【${stage.name}】，这一步能帮老师看到你的真实想法。`],
    missing: ['当前没有连接模型，暂时不能对照这道题的解析逐条检查漏点。'],
    wrong: [],
    nextAction: '先用「识别信号 → 关键步骤 → 易错点」自查一遍；连上模型后点“让老师重新分析”。',
    source: 'local',
  }
}

export function buildReflectionDoneMessage(stage: GrowthStage, analysis: GrowthReflectionAnalysis) {
  const missing = analysis.missing.length ? analysis.missing.slice(0, 2).join('；') : '没有明显漏项'
  const wrong = analysis.wrong.length
    ? analysis.wrong.slice(0, 2).map((w) => `「${w.said}」→ ${w.correction}`).join('；')
    : '暂时没发现总结错的地方'
  return [
    `看到你对【${stage.name}】的复盘了：漏掉的是 ${missing}；需要纠正的是 ${wrong}。`,
    `下一步：${analysis.nextAction}`,
  ].join('\n')
}

export function applyReflectionToMemory(
  memory: LearnerProfileMemory,
  stage: GrowthStage,
  reflectionText: string,
  analysis: GrowthReflectionAnalysis,
  now = Date.now()
): LearnerProfileMemory {
  const recentInsights = [
    {
      id: `growth-${stage.id}-${now}`,
      subject: stage.subject,
      summary: `阶段复盘【${stage.name}】：${analysis.nextAction}`.slice(0, 240),
      createdAt: now,
    },
    ...memory.recentInsights,
  ].slice(0, 20)
  let weakPoints = memory.weakPoints.slice()
  if (analysis.missing.length || analysis.wrong.length) {
    const rootCause = (analysis.wrong[0]?.correction || analysis.missing[0]).slice(0, 160)
    const idx = weakPoints.findIndex(
      (w) =>
        w.subject === stage.subject &&
        ((stage.routineId && w.routineId === stage.routineId) || w.topic === stage.name || w.moduleId === stage.moduleId)
    )
    const entry = {
      id: `wp-growth-${stage.id}`,
      subject: stage.subject,
      moduleId: stage.moduleId,
      ...(stage.routineId ? { routineId: stage.routineId } : {}),
      topic: stage.name,
      rootCause,
      evidence: `复盘原话：${reflectionText.slice(0, 120)}`,
      severity: 'medium' as const,
      updatedAt: now,
    }
    if (idx >= 0) {
      weakPoints[idx] = {
        ...weakPoints[idx],
        ...entry,
        id: weakPoints[idx].id,
        severity: weakPoints[idx].severity === 'high' ? 'high' : entry.severity,
      }
    } else {
      weakPoints = [entry, ...weakPoints]
    }
  }
  return {
    ...memory,
    weakPoints: weakPoints.slice(0, 30),
    recentInsights,
    updatedAt: now,
  }
}

export function applyReflectionResult(
  state: AppState,
  stageId: string,
  text: string,
  analysis: GrowthReflectionAnalysis,
  now = Date.now()
) {
  const growth = state.growthCoach ?? createEmptyGrowthCoach()
  const stage = growth.stages[stageId]
  if (!stage) return { state, changed: false }
  const reflection = {
    id: `growth-reflection-${stageId}-${now}`,
    text: text.trim().slice(0, 1200),
    createdAt: now,
    analysis,
  }
  const nextStage: GrowthStage = { ...stage, status: 'reflected', reflection, updatedAt: now }
  const message: GrowthMessage = {
    id: `growth-reflect-${stageId}-${now}`,
    subject: stage.subject,
    stageId,
    kind: 'reflection_done',
    text: buildReflectionDoneMessage(nextStage, analysis),
    at: now,
    read: false,
  }
  const messages = [
    ...growth.messages.filter((m) => !(m.kind === 'reflection_done' && m.stageId === stageId)),
    message,
  ].slice(-40)
  const memory = applyReflectionToMemory(
    state.learnerMemory ?? createEmptyLearnerMemory(),
    nextStage,
    reflection.text,
    analysis,
    now
  )
  return {
    state: {
      ...state,
      growthCoach: { ...growth, stages: { ...growth.stages, [stageId]: nextStage }, messages },
      learnerMemory: memory,
    },
    changed: true,
  }
}

export function markGrowthMessagesRead(state: AppState) {
  const growth = state.growthCoach
  if (!growth || !growth.messages.some((m) => !m.read)) return state
  return {
    ...state,
    growthCoach: {
      ...growth,
      messages: growth.messages.map((m) => (m.read ? m : { ...m, read: true })),
    },
  }
}

export function latestGrowthMessage(growth: GrowthCoachState | undefined, subject?: Subject) {
  if (!growth) return undefined
  return growth.messages
    .filter((m) => !subject || m.subject === subject)
    .slice()
    .sort((a, b) => b.at - a.at)[0]
}

export function formatStageAttempts(stage: GrowthStage, state: AppState, bank: Question[]) {
  const byId = new Map(bank.map((q) => [q.id, q]))
  return (state.attemptHistory ?? [])
    .filter((a) => a.subject === stage.subject)
    .map((a) => ({ a, q: byId.get(a.questionId) }))
    .filter((x): x is { a: AttemptRecord; q: Question } => validQuestion(x.a, x.q))
    .filter(({ q }) => keyOf(q) === stage.key || q.moduleId === stage.moduleId)
    .sort((x, y) => y.a.answeredAt - x.a.answeredAt)
    .slice(0, 4)
    .map(({ a, q }) => {
      const verdict = a.tier === 'mastered' ? '掌握' : a.tier === 'half' ? '半会' : '未掌握'
      return [
        `${questionRef(q)}（${verdict}）`,
        `题干：${q.stem.replace(/\s+/g, ' ').slice(0, 160)}`,
        `学生作答：${(a.userAnswer || '未作答').slice(0, 120)}`,
        `参考答案：${q.answer.slice(0, 120)}`,
        `解析：${q.analysis.replace(/\s+/g, ' ').slice(0, 220)}`,
      ].join('\n')
    })
    .join('\n\n')
}

export function growthContextForPrompt(growth: GrowthCoachState | undefined, subject: Subject) {
  if (!growth) return ''
  const stages = Object.values(growth.stages)
    .filter((s) => s.subject === subject)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 2)
  if (!stages.length) return ''
  const lines = stages.map((s) => {
    const status =
      s.status === 'reflected'
        ? '已完成阶段复盘'
        : s.status === 'ready'
          ? '阶段已过关，待深挖/复盘'
          : '学习中'
    const depth = s.depth ? `深挖等级：${depthLabel(s.depth.level)}（${s.depth.correct}/${s.depth.total}）` : ''
    const reflection = s.reflection
      ? `复盘原话：${s.reflection.text.slice(0, 180)}；漏掉：${
          s.reflection.analysis.missing.slice(0, 2).join('、') || '暂无'
        }；总结错：${
          s.reflection.analysis.wrong
            .slice(0, 2)
            .map((w) => `${w.said}→${w.correction}`)
            .join('；') || '暂无'
        }；下一步：${s.reflection.analysis.nextAction}`
      : ''
    const next = s.next ? `下一类建议：${s.next.name}（${s.next.reason}）` : ''
    return `- ${s.name}：${status}${depth ? '；' + depth : ''}${reflection ? '；' + reflection : ''}${next ? '；' + next : ''}`
  })
  return [
    '【阶段成长记录】',
    ...lines,
    '规则：如果学生这一类型已经过关，别让他一直刷同类，明确提醒换下一类并说明理由；复盘时先用学生自己的话对照，指出漏掉的和总结错的，再给一个具体动作。按学生的学情画像调整说法，别每次都用同一套话。',
  ].join('\n')
}