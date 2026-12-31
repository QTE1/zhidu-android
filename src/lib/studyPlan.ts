import type { Question, Subject } from '../types/question'

export const dayMs = 86400000
export const exam = '2027-03-20'
export const minuteChoices = [10, 20, 30, 45, 60, 90, 120, 180, 240, 300, 360, 450]
// 春节 2027-02-06 前后 3 天：每天降为 90 分钟的轻量任务。
export const SPRING_START = '2027-02-03'
export const SPRING_END = '2027-02-09'
export const SPRING_MINUTES = 90
export type School = { name: string; cutoff: string; target: string; note?: string }
export type Preparation = {
  major: string
  destination: string
  schools: School[]
  examDate: string
  hideT3: boolean
  legacyGrammar: boolean
  wordpackEffects: boolean
  safety?: string
  mathShare?: number
  minutes: number
  // 各科真实考试时段（本地时间），用于考场时段模拟。
  engStart: string
  mathStart: string
  // 每日目标，默认按基础阶段设定。
  goalMath: number
  goalReading: number
  goalCloze: number
  goalError: number
  // 3 月 1 日前把 2024–2026 年的题挡在日常练习之外。
  reserveRecent: boolean
  // 自定义阶段边界：基础结束 / 强化结束 / 真题结束。留空则按考试日期推算。
  phaseEnds?: string[]
}

export function dateKey(t = Date.now()) {
  const d = new Date(t)
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-')
}
export function validExamDate(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s))
    && new Date(s).toISOString().slice(0,10) === s
}
export function normalizePreparation(input?: unknown, legacyTargets: string[] = []): Preparation {
  const raw = (input && typeof input === 'object' ? input : {}) as Partial<Preparation>
  const str = (value: unknown, fallback = '') => typeof value === 'string' ? value.slice(0,60) : fallback
  const score = (v: unknown) => typeof v === 'string' && /^\d{1,3}(\.\d)?$/.test(v) && +v >= 1 && +v <= 300 ? v : ''
  const time = (v: unknown, fallback: string) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : fallback
  const count = (v: unknown, fallback: number, max: number) =>
    typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : fallback
  // 3.12.0：新用户不预填专业/院校/安全线/时间分配；旧用户未写 schools 但本地留有目标分时迁移保留。
  const legacy = Array.isArray(legacyTargets)
    ? legacyTargets.slice(0,3).map(t => score(t)).filter((t): t is string => Boolean(t))
    : []
  const schools = Array.isArray(raw.schools)
    ? raw.schools.slice(0,3).filter(s => s && typeof s.name === 'string')
      .map(s => ({
        name: str(s.name),
        cutoff: score(s.cutoff),
        target: score(s.target),
        ...(typeof s.note === 'string' && s.note.trim() ? { note: s.note.slice(0,40) } : {}),
      }))
    : legacy.map(target => ({ name: '', cutoff: '', target }))
  const safety = score(raw.safety)
  const mathShare = raw.mathShare && [50,60,70].includes(raw.mathShare) ? raw.mathShare : undefined
  const phaseEnds = Array.isArray(raw.phaseEnds) && raw.phaseEnds.length === 3
    && raw.phaseEnds.every(validExamDate) && raw.phaseEnds[0] < raw.phaseEnds[1] && raw.phaseEnds[1] < raw.phaseEnds[2]
    ? [...raw.phaseEnds] : undefined
  return {
    major: str(raw.major,''), destination: str(raw.destination,''),
    examDate: validExamDate(raw.examDate) ? raw.examDate : exam, schools,
    ...(safety ? { safety } : {}),
    ...(mathShare ? { mathShare } : {}),
    hideT3: raw.hideT3 !== false, legacyGrammar: raw.legacyGrammar === true,
    wordpackEffects: raw.wordpackEffects === true,
    minutes: raw.minutes && minuteChoices.includes(raw.minutes) ? raw.minutes : 20,
    engStart: time(raw.engStart, '09:00'),
    mathStart: time(raw.mathStart, '15:00'),
    goalMath: count(raw.goalMath, 30, 200),
    goalReading: count(raw.goalReading, 2, 20),
    goalCloze: count(raw.goalCloze, 1, 10),
    goalError: count(raw.goalError, 1, 10),
    reserveRecent: raw.reserveRecent !== false,
    ...(phaseEnds ? { phaseEnds } : {}),
  }
}

// Old installs stored a normalized default even when nobody opened settings.
// Keep deliberate edits, including a user's choice to return to the defaults.
const defaultPlan = JSON.stringify(normalizePreparation())
export function hasPersonalPlan(s:{preparation?:Preparation;preparationEdited?:boolean}) {
  return !!s.preparation && (s.preparationEdited===true || JSON.stringify(normalizePreparation(s.preparation))!==defaultPlan)
}

export function daysLeft(now=Date.now(), date=exam) {
  return Math.max(0,(Date.parse(date)-Date.parse(dateKey(now)))/dayMs)
}
/** 今日打卡题数：按阅读 5 题/篇、完形 20 题/篇、改错 10 题/篇折算。 */
export function dailyGoalCount(p: Preparation) {
  return p.goalMath + p.goalReading * 5 + p.goalCloze * 20 + p.goalError * 10
}
/** 当前时间是否接近该科真实开考时间（前后 60 分钟内）。 */
export function examSlotState(p: Preparation, sub: Subject, now = Date.now()) {
  const start = sub === 'math' ? p.mathStart : p.engStart
  const [h, m] = start.split(':').map(Number)
  const d = new Date(now)
  const diff = d.getHours() * 60 + d.getMinutes() - (h * 60 + m)
  return { start, near: Math.abs(diff) <= 60, minutesFromStart: diff }
}
export function weekIndex(now = Date.now()) {
  return Math.floor(now / (7 * dayMs))
}
export const phaseNames = ['基础','强化','真题','冲刺'] as const
export function studyPlan(p=normalizePreparation(), now=Date.now()) {
  // Subtract calendar days, independent of local midnight and DST.
  const before = (days:number) => new Date(Date.parse(p.examDate)-days*dayMs).toISOString().slice(0,10)
  const today = dateKey(now)
  const left = daysLeft(now,p.examDate)
  const custom = p.phaseEnds
  const ends = custom ?? [before(59),before(28),before(10)]
  const index = custom
    ? (today <= ends[0] ? 0 : today <= ends[1] ? 1 : today <= ends[2] ? 2 : 3)
    : (left >= 59 ? 0 : left >= 28 ? 1 : left >= 10 ? 2 : 3)
  const release = before(19)
  const light = today >= SPRING_START && today <= SPRING_END
  return {
    p, left, today, index, phase:phaseNames[index], release,
    reserved: p.reserveRecent !== false && today < release,
    ends:[ends[0],ends[1],ends[2],before(1)], passed:today > p.examDate,
    light,
    minutes: light ? Math.min(p.minutes, SPRING_MINUTES) : p.minutes,
  }
}
export type StudyPlan = ReturnType<typeof studyPlan>
export function phaseHint(plan: StudyPlan, sub:Subject) {
  if (plan.passed) return '考试日期已过，可在备考设置中更新。'
  if (plan.left === 0) return '今天考试，轻量回看熟悉的错题与笔记。'
  if (plan.light) return `春节轻练，建议每天 ${SPRING_MINUTES} 分钟复习错题和红宝书。`
  if (plan.index === 0) return sub === 'math' ? '极限、导数、积分每天练，另做 2 道微分方程。' : '阅读 2 篇，完形 1 篇，改错 1 组，余时练选词。'
  if (plan.index === 1) return sub === 'math' ? '多元、向量、级数为主，回看 T0 错题。' : '主练改错、汉译英，本周完成 2 篇作文。'
  return plan.index === 2 ? '每周限时做 2–3 套 2017–2023 年真题，练习补薄弱点。' : '用 2024–2026 年卷模考，回放错题、复习红宝书。'
}
export function visibleModule(m:{id:string;roiTier:string}, p:Preparation) {
  return !(p.hideT3 && m.roiTier === 'T3') && (p.legacyGrammar || m.id !== 'eng_legacy_grammar')
}
// The paper viewer and the user's existing history always retain the complete bank.
export function inPractice(q:Question, plan:StudyPlan) {
  return !(plan.reserved && q.year >= 2024 && q.year <= 2026) &&
    visibleModule({id:q.moduleId,roiTier:q.roiTier}, plan.p)
}
export function inDaily(q:Question, plan:StudyPlan) {
  if (q.simulated || !inPractice(q,plan)) return false
  if (plan.index !== 0) return true
  return q.subject === 'math' ? q.roiTier === 'T0' || q.moduleId==='math_ode' : ['reading','tf','banked_cloze','cloze','error_corr'].includes(q.questionType)
}
export function stageBonus(q:Question, plan:StudyPlan) {
  if (plan.index === 1) return q.moduleId==='math_series' || q.roiTier === 'T1' ? 32 : 0
  if (plan.index === 2) return q.year >= 2017 && q.year <= 2023 ? 26 : 0
  if (plan.index === 3) return q.roiTier === 'T0' ? 10 : 0
  return 0
}
