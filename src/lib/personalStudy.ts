import {questionRef} from './questionSource'
import type { AttemptRecord } from '../types/storage'
import type { Subject, Question } from '../types/question'

import { readableAnswer } from './latex'
export const PERSONAL_STUDY_KEY = 'zhidu.personal-study.v1'

export const MATH_ERROR_TAGS = [
  '看错题设',
  '抄错符号',
  '漏掉条件',
  '公式套错',
  '运算粗心',
  '其它',
] as const

export const MATH_MODULE_OPTIONS = [
  { id: 'math_limit', name: '函数、极限与连续' },
  { id: 'math_deriv', name: '一元函数导数与微分' },
  { id: 'math_integral', name: '一元函数积分学' },
  { id: 'math_ode', name: '常微分方程' },
  { id: 'math_multi', name: '多元函数微积分' },
  { id: 'math_vector', name: '向量代数与空间解析几何' },
  { id: 'math_series', name: '无穷级数' },
  { id: 'math_proof_curve', name: '中值定理与曲线积分' },
] as const

export type DrillFamily = 'derivative' | 'integral' | 'integral_bounds' | 'chain_deriv'

export type Drill = {
  id: string
  a: number
  b: number
  c: number
  family: DrillFamily
}

export type PersonalPhrase = {
  id?: string
  meaning: string
  english: string
  example?: string
  createdAt?: number
  lastReviewedAt?: number
  lastAttempt?: string
  reviewCount?: number
}

export type PersonalEssay = {
  topic?: string
  view: string
  example: string
  draft: string
  phrases: PersonalPhrase[]
  updatedAt?: number
}

export type DrillMistake = {
  id: string
  source?: 'drill'
  drill: Drill
  index: number
  wrong: string
  resolved: boolean
  errorTag?: string
  moduleId?: string
  moduleName?: string
  note?: string
  createdAt?: number
  resolvedAt?: number
}

export type ManualMistake = {
  id: string
  source: 'manual'
  questionRef: string
  moduleId: string
  moduleName: string
  stepLabel: string
  errorTag: string
  wrong: string
  correctStep: string
  variantPrompt?: string
  variantAnswer?: string
  note?: string
  resolved: boolean
  createdAt: number
  resolvedAt?: number
}

export type PersonalMistake = DrillMistake | ManualMistake

export function isManualMistake(m: PersonalMistake): m is ManualMistake {
  return m.source === 'manual'
}

export type PersonalStudySaved = {
  mistakes: PersonalMistake[]
  essays: Record<string, PersonalEssay>
  date: string
}

export function blankEssay(): PersonalEssay {
  return {
    topic: '',
    view: '',
    example: '',
    draft: '',
    phrases: [
      { meaning: '', english: '', example: '' },
      { meaning: '', english: '', example: '' },
      { meaning: '', english: '', example: '' },
    ],
  }
}

export function readPersonalStudy(storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined): PersonalStudySaved {
  try {
    const raw = JSON.parse(storage?.getItem(PERSONAL_STUDY_KEY) || 'null')
    if (raw && Array.isArray(raw.mistakes) && raw.essays && typeof raw.essays === 'object' && typeof raw.date === 'string') {
      const essays: Record<string, PersonalEssay> = {}
      for (const [k, val] of Object.entries(raw.essays)) {
        if (!val || typeof val !== 'object') continue
        const e = val as Partial<PersonalEssay>
        const phrases = Array.isArray(e.phrases) && e.phrases.length > 0
          ? e.phrases.map((p) => ({
              ...(typeof p?.id === 'string' ? { id: p.id } : {}),
              meaning: typeof p?.meaning === 'string' ? p.meaning : '',
              english: typeof p?.english === 'string' ? p.english : '',
              example: typeof p?.example === 'string' ? p.example : '',
              ...(typeof p?.createdAt === 'number' ? { createdAt: p.createdAt } : {}),
              ...(typeof p?.lastReviewedAt === 'number' ? { lastReviewedAt: p.lastReviewedAt } : {}),
              ...(typeof p?.lastAttempt === 'string' ? { lastAttempt: p.lastAttempt } : {}),
              ...(typeof p?.reviewCount === 'number' ? { reviewCount: p.reviewCount } : {}),
            }))
          : blankEssay().phrases
        essays[k] = {
          topic: typeof e.topic === 'string' ? e.topic : '',
          view: typeof e.view === 'string' ? e.view : '',
          example: typeof e.example === 'string' ? e.example : '',
          draft: typeof e.draft === 'string' ? e.draft : '',
          phrases,
          ...(typeof e.updatedAt === 'number' ? { updatedAt: e.updatedAt } : {}),
        }
      }
      const mistakes: PersonalMistake[] = []
      for (const item of raw.mistakes) {
        if (!item || typeof item !== 'object' || typeof item.id !== 'string') continue
        if (item.source === 'manual') {
          if (typeof item.questionRef !== 'string' || typeof item.correctStep !== 'string') continue
          mistakes.push(item as ManualMistake)
        } else if (item.drill && typeof item.drill.family === 'string' && typeof item.index === 'number') {
          mistakes.push(item as DrillMistake)
        }
      }
      return { mistakes, essays, date: raw.date }
    }
  } catch {
    // Keep empty fallback on corrupted storage.
  }
  return { mistakes: [], essays: {}, date: '' }
}

export const examIntent = (text: string) =>
  /(?:明天|明日|后天|大后天|今天|下周[一二三四五六日天]?|这周[一二三四五六日天]?|\d{1,4}[-/.年]\d{1,2}(?:[-/.月]\d{1,2}[日号]?)?|\d{1,2}[月号日]|\d{1,2}\s*天后|[一二三四五六七八九十两]\s*天后|还有\s*\d{1,2}\s*天).{0,12}(?:月考|模考|考试)|(?:月考|模考|考试).{0,14}(?:明天|明日|后天|大后天|今天|下周[一二三四五六日天]?|这周[一二三四五六日天]?|\d{1,4}[-/.年]\d{1,2}(?:[-/.月]\d{1,2}[日号]?)?|\d{1,2}[月号日]|\d{1,2}\s*天后|[一二三四五六七八九十两]\s*天后|还有\s*\d{1,2}\s*天)|(?:月考|考前).{0,8}(?:提醒|复盘|注意|回放)/.test(text)

export function extractExamDateHint(text: string): string {
  const m = text.match(/(?:明天|明日|后天|大后天|今天|下周[一二三四五六日天]?|这周[一二三四五六日天]?|\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}[日号]?|\d{1,2}[月/-]\d{1,2}[日号]?|还有\s*\d{1,2}\s*天|\d{1,2}\s*天后)/)
  return m ? m[0].trim() : ''
}

export function daysUntilDate(dateStr: string, now = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim())
  if (!m) return null
  const target = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  if (Number.isNaN(target.getTime())) return null
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((target.getTime() - today.getTime()) / 86400000)
}

export const LOCAL_RULES = (sub: Subject) => [
  '首刷与错题记录规则：区分不熟板块、反复易错和已改正。只依据学生真实作答和提交的步骤；做错选择题绝不直接推断是审题、公式还是算错，缺步骤就直说并追问，不编错步。',
  sub === 'math'
    ? '高数计算准确训练与错步回放：第一遍刷题重点记录不熟板块、错误类型（看错题设 / 抄错符号 / 漏掉条件 / 公式套错 / 运算粗心）和实际错在第几步。错步回放先只重做原题错的那一步，再做一道同类变式验证；不强迫从头重刷整题，也不凭最终答案反推学生未提交过的解题步骤。'
    : '英语词汇与每周作文规则：把作文/翻译中需要会写会用的主动词，与阅读里只需认义的高频词分开，突出真题常用义与固定搭配/高分表达。每周作文先让学生写自己的观点和真实例子，再改表达；不套万能模板，不替学生编例子。每篇从学生真正想表达但没写好的内容里提炼 2–3 条表达进「个人作文词库」，保留原意和自己的例子，方便过几天遮住英文重写。',
  '考前回放规则：当学生说「明天月考」或给出考试日期，只根据真实做过的题、留下的错步和还没改掉的错误指出最该防的几处；每条说清当时的题目情境、学生怎么错的，以及考场上可以做的一个具体检查动作。没有记录就直说，不编历史、不给通用套话、不承诺系统通知。',
].join('\n')

const plain = (t: unknown, max = 160) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, max)

export function specificCheckAction(
  sub: Subject,
  info: { errorTag?: string; moduleId?: string; questionType?: string; hasStep: boolean }
): string {
  if (info.errorTag) {
    switch (info.errorTag) {
      case '看错题设':
        return '落笔前用笔圈出题干「求什么」和否定/限定词，算完再回头核对题设问法。'
      case '抄错符号':
        return '换行抄式时单独核对每一处负号、括号展开和移项变号，再往下算一步。'
      case '漏掉条件':
        return '列式前先在题旁写下定义域、分母不为 0、根号非负或上下限范围，收尾逐项回核。'
      case '公式套错':
        return '代入前默写完整公式原形并标出正负号/系数，确认满足适用条件再用。'
      case '运算粗心':
        return '关键系数和加减合并单独重算一遍，能代特值（如 x=0 或 x=1）时快速验算。'
    }
  }
  if (!info.hasStep) {
    return '这条还没记下实际错在哪一步；下次做同类题时把卡住的那一行写进复盘，再定专属检查动作。'
  }
  if (sub === 'math') {
    const byMod: Record<string, string> = {
      math_limit: '先判断极限类型（0/0、∞/∞、1^∞），确认满足条件后再化简或用洛必达。',
      math_deriv: '遇到复合函数先数层数，外层求导后立刻补乘内层导数，再代入数值。',
      math_integral: '求出原函数后先求导反查一次，定积分务必核对「上限值减下限值」的符号。',
      math_ode: '解完微分方程后检查是否漏写任意常数 C，初值题代回原方程验证。',
      math_multi: '求偏导时把另一变量当常数圈起来；二重积分先画积分区域再写上下限。',
      math_vector: '区分点积（结果是数）和叉积（结果是向量），核对法向量/方向向量坐标顺序。',
      math_series: '先判必要条件（通项趋 0），端点处单独代入原级数验证收敛性。',
      math_proof_curve: '先核对闭区间连续、开区间可导等定理前提，再构造辅助函数求导。',
    }
    return byMod[info.moduleId || ''] || '回看刚才写下的那一步，圈出容易漏写的符号、系数或边界条件再验算一次。'
  }
  const byType: Record<string, string> = {
    reading: '先把选项关键词回原文定位到原句，核对主语、程度词和否定词是否被偷换。',
    tf: '逐项对照原文核实是「相反」「未提及」还是「同义改写」，别凭常识补全。',
    cloze: '先看空前后固定搭配和逻辑转折词（however / although / therefore），再选词义。',
    banked_cloze: '先根据空格位置判断词性和单复数/时态，再从同词性候选词里挑语义最贴合的。',
    error_corr: '按「主谓一致 → 时态语态 → 非谓语 → 介词搭配 → 冠词代词」逐行排查。',
    trans_choice: '核对长难句主干和修饰关系，避免把定语/状语对象译错。',
    trans_ce: '先定主谓宾和时态，再检查固定搭配与单复数，写完通读一遍。',
    writing: '写完先对照自己的观点和例子是否跑题，再查拼写、时态和句子主谓完整。',
    vocab_grammar: '先判断句子缺什么成分和时态标志词，再排除形近/义近干扰项。',
  }
  return byType[info.questionType || ''] || '回看当时写下的判断依据，下次先核对句内关键词与限定条件再定答案。'
}

export function drillModuleOf(family: DrillFamily): { id: string; name: string } {
  if (family === 'derivative' || family === 'chain_deriv') {
    return { id: 'math_deriv', name: '一元函数导数与微分' }
  }
  return { id: 'math_integral', name: '一元函数积分学' }
}

export function drillFormula(d: Drill): string {
  switch (d.family) {
    case 'derivative':
      return `f(x) = ${d.a}x³ + ${d.b}x² + ${d.c}x，求 f′(1)。`
    case 'integral':
      return `求 ∫₀¹ (${3 * d.a}x² + ${2 * d.b}x + ${d.c}) dx。`
    case 'integral_bounds':
      return `求 ∫₋₁¹ (${3 * d.a}x² - ${2 * d.b}x + ${d.c}) dx（注意负下限与符号）。`
    case 'chain_deriv':
      return `f(x) = (${d.a}x + ${d.b})² + ${d.c}·e^(x-1)，求 f′(1)（注意复合求导内层系数）。`
  }
}

export const makeDrill = (family: DrillFamily, seed: number): Drill => {
  const n = Math.abs(Math.trunc(seed))
  return {
    id: family + '-' + n,
    a: 2 + (n % 5),
    b: 1 + (Math.floor(n / 5) % 7),
    c: 1 + (Math.floor(n / 35) % 9),
    family,
  }
}

export function variantOf(d: Drill): Drill {
  const raw = Number(d.id.split('-').at(-1)) || 1
  for (let delta = 17; delta < 200; delta += 6) {
    const next = makeDrill(d.family, raw + delta)
    if (next.a !== d.a || next.b !== d.b || next.c !== d.c) return next
  }
  return makeDrill(d.family, raw + 17)
}

export function expected(d: Drill): number[] {
  switch (d.family) {
    case 'derivative':
      return [3 * d.a, 2 * d.b, d.c, 3 * d.a + 2 * d.b + d.c]
    case 'integral':
      return [d.a, d.b, d.c, d.a + d.b + d.c]
    case 'integral_bounds':
      return [2 * d.a, 0, 2 * d.c, 2 * d.a + 2 * d.c]
    case 'chain_deriv':
      return [d.a + d.b, 2 * d.a * (d.a + d.b), d.c, 2 * d.a * (d.a + d.b) + d.c]
  }
}

export const stepNames = (d: Drill): string[] => {
  switch (d.family) {
    case 'derivative':
      return [`(${d.a}x³)′ 的二次项系数`, `(${d.b}x²)′ 的一次项系数`, `(${d.c}x)′ 的常数项`, '在 x=1 时的导数值']
    case 'integral':
      return [`∫₀¹ ${3 * d.a}x² dx 的值`, `∫₀¹ ${2 * d.b}x dx 的值`, `∫₀¹ ${d.c} dx 的值`, '三项相加的总值']
    case 'integral_bounds':
      return [`∫₋₁¹ ${3 * d.a}x² dx 的值`, `∫₋₁¹ (-${2 * d.b}x) dx 的值`, `∫₋₁¹ ${d.c} dx 的值`, '三项相加的总值']
    case 'chain_deriv':
      return [`内层 (${d.a}x+${d.b}) 在 x=1 的值`, `[(${d.a}x+${d.b})²]′ 在 x=1 的值（乘内导 ${d.a}）`, `[${d.c}·e^(x-1)]′ 在 x=1 的值`, '相加得到的 f′(1)']
  }
}

export function parseMathInput(raw: string): number | null {
  const s = raw.trim().replace(/−/g, '-')
  if (!s) return null
  const frac = /^([+-]?\d+(?:\.\d+)?)\s*\/\s*([+-]?\d+(?:\.\d+)?)$/.exec(s)
  if (frac) {
    const num = Number(frac[1])
    const den = Number(frac[2])
    if (!Number.isFinite(num) || !Number.isFinite(den) || den === 0) return null
    return num / den
  }
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

export function mathValuesEqual(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-9
}

export const checkSteps = (d: Drill, given: string[]) =>
  expected(d).findIndex((v, i) => {
    const parsed = parseMathInput(given[i] || '')
    return parsed === null || !mathValuesEqual(parsed, v)
  })

export const avoid = (d: Drill, index: number) => {
  if (index === 3) return '最后逐项核对正负号后重新相加。'
  switch (d.family) {
    case 'derivative':
      return '先把指数写到系数前，再把幂减 1；一次项求导只剩系数。'
    case 'integral':
      return '先写原函数，再代入上下限，用上限值减下限值。'
    case 'integral_bounds':
      return index === 1
        ? '奇函数在对称区间 [-1,1] 积分为 0；若逐项代值，记得 (-1)²=+1，(-b)-(-b)=0。'
        : '代下限 -1 时先给 (-1) 加括号，注意奇次幂是负、上限减负值等于相加。'
    case 'chain_deriv':
      return index === 1
        ? '复合函数求导是「外导乘内导」：先算 2(ax+b)，再乘内层导数 a。'
        : index === 0
          ? '先把 x=1 代入括号内，算清 ax+b 再继续求导。'
          : 'e^(x-1) 在 x=1 时等于 e⁰=1，前面的系数 c 不要漏抄。'
  }
}

export function reviewRows(sub: Subject, history: AttemptRecord[], bank: Question[]) {
  const byId = new Map(bank.map((q) => [q.id, q]))
  const latest = new Map<string, AttemptRecord>()
  for (const h of [...history].sort((a, b) => b.answeredAt - a.answeredAt)) {
    if (h.subject === sub && !latest.has(h.questionId)) latest.set(h.questionId, h)
  }
  const repeat = new Map<string, number>()
  for (const h of history) {
    if (h.subject === sub && h.tier !== 'mastered') repeat.set(h.questionId, (repeat.get(h.questionId) || 0) + 1)
  }
  return [...latest.values()]
    .filter((h) => h.tier !== 'mastered')
    .sort((a, b) => {
      const aHasStep = a.reflection || a.thought ? 1 : 0
      const bHasStep = b.reflection || b.thought ? 1 : 0
      return (repeat.get(b.questionId) || 0) - (repeat.get(a.questionId) || 0) || bHasStep - aHasStep || b.answeredAt - a.answeredAt
    })
    .slice(0, 8)
    .map((h) => {
      const step = sub === 'math' ? h.reflection || h.thought || '' : plain(h.reflection || h.thought, 170)
      return {
        id: h.questionId,
        moduleId: h.moduleId,
        moduleName: h.moduleName,
        questionType: h.questionType,
        source: `${questionRef(h)} · ${h.moduleName}`,
        repeat: repeat.get(h.questionId) || 0,
        sample: sub === 'math' ? byId.get(h.questionId)?.stem || '' : plain(byId.get(h.questionId)?.stem),
        answer: readableAnswer(sub === 'math' ? h.userAnswer || '' : plain(h.userAnswer, 90)),
        step,
        action: specificCheckAction(sub, { moduleId: h.moduleId, questionType: h.questionType, hasStep: Boolean(step) }),
      }
    })
}

export function examReply(
  sub: Subject,
  history: AttemptRecord[],
  bank: Question[],
  savedPersonal?: PersonalStudySaved,
  queryText = ''
) {
  const saved = savedPersonal ?? readPersonalStudy()
  const rows = reviewRows(sub, history, bank).slice(0, 3)
  const calcMistakes = sub === 'math' ? saved.mistakes.filter((m) => !m.resolved).slice(0, 3) : []

  const hint = queryText ? extractExamDateHint(queryText) : ''
  const left = saved.date ? daysUntilDate(saved.date) : null
  const dateHeader = hint
    ? `收到考试时间「${hint}」。`
    : left !== null
      ? left > 0
        ? `距你登记的考试日期（${saved.date}）还有 ${left} 天。`
        : left === 0
          ? `你登记的考试日期（${saved.date}）就是今天。`
          : `你登记的考试日期是 ${saved.date}。`
      : ''

  if (!rows.length && !calcMistakes.length) {
    return (
      (dateHeader ? dateHeader + '\n\n' : '') +
      `目前这科还没有未掌握的做题记录或未改正的计算错步，我不会编造历史或塞通用考场套话。\n\n你可以先做几道真题并写下卡住的步骤，或者打开「考前回放」${sub === 'math' ? ' / 「计算准确训练」' : ''}补上最近一次真实出错的环节。`
    )
  }

  const blocks: string[] = []
  for (const r of rows) {
    blocks.push(
      [
        `• 题目情境：${r.source}${r.repeat > 1 ? `（有 ${r.repeat} 次未掌握记录）` : ''}${r.sample ? `｜${r.sample}` : ''}`,
        r.step
          ? `  我怎么错的：当时记录了「${r.step}」${r.answer ? `（作答：${r.answer}）` : ''}`
          : r.answer
            ? `  我怎么错的：当时作答为「${r.answer}」，未保存解题步骤，不猜测错因。`
            : '  我怎么错的：没有保存作答步骤，不猜测错因。',
        `  考场检查动作：${r.action}`,
      ].join('\n')
    )
  }

  for (const m of calcMistakes) {
    if (isManualMistake(m)) {
      blocks.push(
        [
          `• 题目情境：计算专项 · ${m.moduleName}｜${m.questionRef}（${m.stepLabel}）`,
          `  我怎么错的：${m.errorTag ? `[${m.errorTag}] ` : ''}上次写「${m.wrong}」${m.correctStep ? `，正确应为「${m.correctStep}」` : ''}`,
          `  考场检查动作：${specificCheckAction('math', { errorTag: m.errorTag, moduleId: m.moduleId, hasStep: true })}`,
        ].join('\n')
      )
    } else {
      const mod = drillModuleOf(m.drill.family)
      const sName = stepNames(m.drill)[m.index] || `第 ${m.index + 1} 步`
      blocks.push(
        [
          `• 题目情境：计算专项 · ${mod.name}｜${drillFormula(m.drill)}（第 ${m.index + 1} 步：${sName}）`,
          `  我怎么错的：${m.errorTag ? `[${m.errorTag}] ` : ''}上次输入「${m.wrong}」`,
          `  考场检查动作：${specificCheckAction('math', { errorTag: m.errorTag, moduleId: mod.id, hasStep: true })}`,
        ].join('\n')
      )
    }
  }

  return `${dateHeader ? dateHeader + '\n\n' : ''}按你真实的未掌握记录和未改掉的错步，考前最该防这 ${blocks.length} 处：\n\n${blocks.join('\n\n')}`
}

export function weekKey(now = new Date()) {
  const d = new Date(now)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-')
}

export function isPhraseDue(phrase: PersonalPhrase, sourceWeek: string, currentWeek = weekKey(), now = Date.now()): boolean {
  if (sourceWeek !== currentWeek) return true
  if (typeof phrase.createdAt === 'number' && now - phrase.createdAt >= 3 * 86400000) return true
  return false
}

export function normalizeEnglishCompare(text: string): string {
  return text.toLowerCase().replace(/[’‘]/g, "'").replace(/[.,!?;:"()]+/g, ' ').replace(/\s+/g, ' ').trim()
}

export function buildEssayReviewPrompt(essay: PersonalEssay, week: string): string {
  return [
    `请帮我修改 ${week} 的英语作文表达（请不要套万能模板，也不要替我编造新的观点或例子）：`,
    essay.topic?.trim() ? `题目：${essay.topic.trim()}` : '题目：写一件帮助我坚持学习的小事并解释原因',
    `我的观点：${essay.view.trim()}`,
    `我的真实例子：${essay.example.trim()}`,
    `我的英文稿：\n${essay.draft.trim()}`,
    '请直接指出 2–3 处我真正想表达但没写好的地方，给出保留原意的自然英文表达，并简要说明修改理由。',
  ].join('\n\n')
}
