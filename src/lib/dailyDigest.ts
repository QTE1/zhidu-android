import type {AppState} from '../types/storage'
import type {Measures, Settings} from './coach'

import {dateKey, daysLeft, normalizePreparation} from './studyPlan'

// 知渡 3.17.2：每日学习摘要（App 本地计算 → 云端 zhidu_daily_digest 每天一行）。
// 所有统计口径复用现有函数/字段，不另造判定：正确= path.ts independent（自评会且非猜题/非借助提示）；
// 连续天数、错题池、未掌握、薄弱点与 learnerMemory / progressMap 保持一致。
export const DIGEST_TABLE = 'zhidu_daily_digest'
export const PENDING_KEY = 'zhidu.dailyDigest.pending'
export const SENT_KEY = 'zhidu.dailyDigest.sent'
export const PENDING_DAYS = 7
const dayMs = 86400000

export type DigestSubjectStat = {subject: string; attempts: number; correct: number; seconds: number}
export type DigestModuleStat = {moduleId: string; moduleName: string; subject: string; attempts: number; correct: number}

// Store the minimum facts needed for multi-device union. Never include the
// answer, feedback, notes, draft, question text or a permanent device id.
export type DigestEvent = {
  id:string; questionId:string; subject:string; moduleId:string; moduleName:string
  tier:'mastered'|'half'|'forgot'; seconds:number; guess:boolean; assisted:boolean; at:number
}
export type DailyDigest = {
  events?: DigestEvent[]
  distinctQuestions?: number
  day: string
  attempts: number
  correct: number
  accuracy: number
  mastered: number
  half: number
  forgot: number
  guessed: number
  assisted: number
  bySubject: DigestSubjectStat[]
  byModule: DigestModuleStat[]
  seconds: number
  timed: number
  wrong: number
  killPool: number
  unmastered: number
  weakTopics: number
  streakDays: number
  daysToExam: number
  examDate: string
  appVersion: string
  generatedAt: number
}

const round3 = (n: number) => Math.round(n * 1000) / 1000

function summarizeEvents(events:DigestEvent[]){
  let correct = 0
  let mastered = 0
  let half = 0
  let forgot = 0
  let guessed = 0
  let assisted = 0
  let seconds = 0
  let timed = 0

  const subjectMap = new Map<string, DigestSubjectStat>()
  const moduleMap = new Map<string, DigestModuleStat>()

  for (const a of events) {
    const ok = a.tier==='mastered' && !a.guess && !a.assisted
    if (ok) correct += 1
    if (a.tier === 'mastered') mastered += 1
    else if (a.tier === 'half') half += 1
    else forgot += 1
    if (a.guess) guessed += 1
    if (a.assisted) assisted += 1
    const sec = a.seconds
    const secOk = typeof sec === 'number' && sec > 0 ? sec : 0
    if (secOk) {
      seconds += secOk
      timed += 1
    }

    const sub = subjectMap.get(a.subject) || {subject: a.subject, attempts: 0, correct: 0, seconds: 0}
    sub.attempts += 1
    if (ok) sub.correct += 1
    sub.seconds += secOk
    subjectMap.set(a.subject, sub)

    const modKey = a.subject + '|' + a.moduleId
    const mod = moduleMap.get(modKey) || {
      moduleId: a.moduleId,
      moduleName: a.moduleName,
      subject: a.subject,
      attempts: 0,
      correct: 0,
    }
    mod.attempts += 1
    if (ok) mod.correct += 1
    moduleMap.set(modKey, mod)
  }

  return {
    events,distinctQuestions:new Set(events.map(e=>e.questionId)).size,
    attempts: events.length,
    correct,
    accuracy: events.length ? round3(correct / events.length) : 0,
    mastered,
    half,
    forgot,
    guessed,
    assisted,
    bySubject: [...subjectMap.values()].sort((a, b) => b.attempts - a.attempts || a.subject.localeCompare(b.subject)),
    byModule: [...moduleMap.values()].sort(
      (a, b) => b.attempts - a.attempts || a.subject.localeCompare(b.subject) || a.moduleId.localeCompare(b.moduleId)
    ),
    seconds,
    timed,
    wrong: half + forgot,
  }
}

// A restored attempt keeps its id. A genuine retry of the same question has
// another id and counts as a new attempt, exactly as on the device.
export function mergeDailyDigest(remote:DailyDigest|undefined,local:DailyDigest):DailyDigest{
  if(!remote||remote.day!==local.day)return local
  if(!local.attempts)return remote
  const byId=new Map<string,DigestEvent>()
  for(const row of [remote,local]){
    for(const e of Array.isArray(row.events)?row.events:[]){
      if(!e||typeof e.id!=='string'||!e.id||typeof e.moduleId!=='string')continue
      const before=byId.get(e.id)
      if(!before||e.at>before.at||e.at===before.at&&
        (Number(e.guess)+Number(e.assisted)+Number(e.seconds>0)>Number(before.guess)+Number(before.assisted)+Number(before.seconds>0))){
        byId.set(e.id,e)
      }
    }
  }
  const events=[...byId.values()].sort((a,b)=>a.id.localeCompare(b.id))
  const largest=remote.attempts>=local.attempts?remote:local
  // Pre-upgrade rows have no attempt ids. Do not guess overlap, reduce a
  // known count, or add a legacy total and a partial history together.
  if(largest.attempts>events.length)return {...largest,events}
  return {...(remote.generatedAt>local.generatedAt?remote:local),...summarizeEvents(events),
    streakDays:Math.max(remote.streakDays||0,local.streakDays||0)}
}

export function computeDailyDigest(
  state: AppState,
  prefs: Pick<Settings, 'metrics'> | undefined,
  now = Date.now(),
  appVersion = ''
): DailyDigest {
  const metrics: Measures = prefs?.metrics || {}
  const all = state.attemptHistory || []
  const today = dateKey(now)
  const todays = all.filter((a) => dateKey(a.answeredAt) === today)

  const events=todays.map((a):DigestEvent=>({
    id:a.id, questionId:a.questionId, subject:a.subject, moduleId:a.moduleId, moduleName:a.moduleName,
    tier:a.tier, seconds:metrics[a.id]?.seconds||0, guess:!!metrics[a.id]?.guess,
    assisted:!!metrics[a.id]?.assisted, at:metrics[a.id]?.date||a.answeredAt
  }))
  let killPool = 0
  let unmastered = 0
  for (const prog of Object.values(state.progressMap || {})) {
    if (!prog) continue
    if (prog.inKillPool) killPool += 1
    if (prog.attempts > 0 && prog.mastery < 1) unmastered += 1
  }

  // 连续学习天数：与 learnerMemory.ts 同口径（从今天往前连续有作答记录的天数，今天没做则从昨天起算）。
  const days = new Set(all.map((a) => dateKey(a.answeredAt)))
  let streakDays = 0
  for (let d = 0; d < 365; d++) {
    if (days.has(dateKey(now - d * dayMs))) streakDays += 1
    else if (d > 0) break
  }

  const prep = normalizePreparation(state.settings?.preparation)
  const examDate = prep.examDate
  const daysToExam = Math.max(0, Math.round(daysLeft(now, examDate)))

  return {
    day: today,
    ...summarizeEvents(events),
    killPool,
    unmastered,
    weakTopics: state.learnerMemory?.weakPoints?.length || 0,
    streakDays,
    daysToExam,
    examDate,
    appVersion,
    generatedAt: now,
  }
}

// 去掉生成时间后的稳定指纹，用来判断“当天摘要有没有变化”，避免每次检查都重复上传。
export function digestSignature(d: DailyDigest) {
  const {generatedAt: _generatedAt, ...rest} = d
  return JSON.stringify(rest)
}

export type DigestStorage = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export function loadPendingDigests(storage: DigestStorage): DailyDigest[] {
  try {
    const raw = JSON.parse(storage.getItem(PENDING_KEY) || '[]')
    return Array.isArray(raw) ? raw.filter((x): x is DailyDigest => !!x && typeof x.day === 'string') : []
  } catch {
    return []
  }
}

export function savePendingDigests(storage: DigestStorage, list: DailyDigest[]) {
  try {
    if (list.length) storage.setItem(PENDING_KEY, JSON.stringify(list))
    else storage.setItem(PENDING_KEY, '[]')
  } catch {}
}

// 待传队列：同一天只留最新一份，按日期升序，最多保留最近 7 天，旧的先淘汰。
export function enqueueDigest(list: DailyDigest[], digest: DailyDigest): DailyDigest[] {
  const map = new Map<string, DailyDigest>()
  for (const item of list) map.set(item.day, item)
  map.set(digest.day, mergeDailyDigest(map.get(digest.day),digest))
  return [...map.values()].sort((a, b) => a.day.localeCompare(b.day)).slice(-PENDING_DAYS)
}

export type DigestSyncResult = 'skipped' | 'unchanged' | 'sent' | 'queued'
export type DigestSyncDeps = {
  version: string
  storage: DigestStorage
  upload: (digest: DailyDigest) => Promise<void>
  now?: () => number
  online?: () => boolean
}

// 自动上传控制器（由 useAccount 的自动云存档节拍调用）：
// - enabled=false（未登录或未开自动备份）直接跳过，不读不写、不上传；
// - 同一份指纹已上传且当天不在待传队列 → unchanged；
// - 先补传离线队列（成功即出队），再上传当天摘要（有变化才传）；
// - 失败只静默入队，联网/下次节拍重试，不弹窗不阻塞做题。
export function createDailyDigestSync(deps: DigestSyncDeps) {
  let busy = false
  const isOnline = () => (deps.online ? deps.online() : true)

  async function sync(state: AppState, prefs: Pick<Settings, 'metrics'> | undefined, opts: {enabled: boolean; owner?: string}): Promise<DigestSyncResult> {
    if (!opts.enabled) return 'skipped'
    if (busy) return 'queued'
    busy = true
    try {
      const pending = loadPendingDigests(deps.storage)
      const keep: DailyDigest[] = []
      if (isOnline()) {
        for (const item of pending) {
          try {
            await deps.upload(item)
          } catch {
            keep.push(item)
          }
        }
      } else {
        keep.push(...pending)
      }

      const current = computeDailyDigest(state, prefs, deps.now ? deps.now() : Date.now(), deps.version)
      const sig = (opts.owner || '') + '|' + digestSignature(current)
      let sent = ''
      try {
        sent = deps.storage.getItem(SENT_KEY) || ''
      } catch {}
      if (sent === sig && !keep.some((x) => x.day === current.day)) {
        savePendingDigests(deps.storage, keep)
        return 'unchanged'
      }

      if (!isOnline()) {
        savePendingDigests(deps.storage, enqueueDigest(keep, current))
        return 'queued'
      }
      try {
        await deps.upload(mergeDailyDigest(keep.find(x=>x.day===current.day),current))
        savePendingDigests(deps.storage, keep.filter((x) => x.day !== current.day))
        try {
          deps.storage.setItem(SENT_KEY, sig)
        } catch {}
        return 'sent'
      } catch {
        savePendingDigests(deps.storage, enqueueDigest(keep, current))
        return 'queued'
      }
    } finally {
      busy = false
    }
  }

  return {sync, pending: () => loadPendingDigests(deps.storage)}
}

export function formatDigestSeconds(seconds: number) {
  const s = Math.max(0, Math.round(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (h && m) return `${h}小时${m}分`
  if (h) return `${h}小时`
  if (m) return `${m}分`
  return `${s}秒`
}