import {normalizeActions,type StudyAction} from './studyActions'
import type { Subject } from '../types/question'
import type { Turn } from './modelApi'
import { bigStoreSupported, putMany, readAll } from './bigStore'

// A question and its reply travel together. Only the visible transcript is durable.
export type Exchange = {
  id: string
  at: number
  text: string
  reply?: string
  error?: string
  question?: string
  attempt?: string
  local?: boolean
  attachment?: boolean
  imageIds?: string[]
  batch?: boolean
  actions?: StudyAction[]
  via?:'pet'|'voice'|'report'
  voice?: boolean
  voiceDuration?: number
}
export type Thread = { cleared: number; rows: Exchange[] }
export const emptyThread = (): Thread => ({ cleared: 0, rows: [] })
const key = (sub: Subject) => 'zhidu.dialogue.1.' + sub
const states: Partial<Record<Subject, Thread>> = {}
const listeners = new Set<() => void>()
const volatile = new Set<Subject>()
type Job = { id: string; controller: AbortController; status: string }
const jobs: Partial<Record<Subject, Job>> = {}
export const activeJob = (sub: Subject) => jobs[sub]
export const unsaved = (sub: Subject) => volatile.has(sub)
export function subscribeDialogue(fn: () => void) {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

export function mergeThreads(a: Thread, b: Thread): Thread {
  const cleared = Math.max(a.cleared, b.cleared)
  const map = new Map<string, Exchange>()
  for (const row of [...a.rows, ...b.rows]) {
    if (row.at <= cleared) continue
    const old = map.get(row.id)
    if (!old || (old.via==='report'&&old.local&&row.via==='report'&&row.reply&&!row.local) || (!old.reply && (row.reply || !old.error))) map.set(row.id, row)
  }
  const rows = [...map.values()].sort((x,y) => x.at-y.at || x.id.localeCompare(y.id)).slice(-100)
  let size = 0
  for (let i = rows.length-1; i >= 0; --i) {
    size += JSON.stringify(rows[i]).length
    if (size > 400_000 && i < rows.length-1) {
      rows.splice(0,i+1)
      break
    }
  }
  return { cleared, rows }
}

export function parseThread(raw: unknown, cloud = false): Thread {
  const invalid = () => { throw Error('对话文件格式异常，未覆盖现有内容。') }
  if (!raw || typeof raw !== 'object') return invalid()
  const {cleared, rows} = raw as Thread
  if (!Number.isSafeInteger(cleared) || cleared < 0 || !Array.isArray(rows) || rows.length > 100) return invalid()
  return { cleared, rows: rows.map(r => {
    if (!r || typeof r.id !== 'string' || !/^[a-z0-9-]{1,80}$/i.test(r.id) ||
        !Number.isSafeInteger(r.at) || r.at <= 0 || typeof r.text !== 'string' || r.text.length > 12000 ||
        (r.reply !== undefined && (typeof r.reply !== 'string' || r.reply.length > 100000)) ||
        (cloud && !r.reply)) return invalid()
    return { id:r.id, at:r.at, text:r.text, reply:r.reply,
      actions:normalizeActions(r.actions),via:r.via==='pet'||r.via==='voice'||r.via==='report'?r.via:undefined,
      attempt:typeof r.attempt==='string'?r.attempt.slice(0,180):undefined,
      question:typeof r.question === 'string' ? r.question.slice(0,160) : undefined,
      local:r.local === true, attachment:r.attachment === true, batch:r.batch === true,
      imageIds:Array.isArray(r.imageIds)?r.imageIds.filter((x):x is string=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(x)).slice(0,6):undefined,
      voice:r.voice === true,
      voiceDuration:r.voice === true && typeof r.voiceDuration === 'number' && Number.isFinite(r.voiceDuration) && r.voiceDuration > 0
        ? Math.min(120, Math.round(r.voiceDuration)) : undefined,
      error: !cloud && typeof r.error === 'string' ? r.error.slice(0,320) : undefined }
  }) }
}
function fromDisk(sub: Subject) {
  // With IndexedDB available the in-memory thread is the only source of truth.
  if (bigStoreSupported()) return states[sub] ?? emptyThread()
  const raw = localStorage.getItem(key(sub))
  return raw ? parseThread(JSON.parse(raw)) : emptyThread()
}
type StoredThread = { id: string; cleared: number; rows: Exchange[] }
let hydrating = false
/** Loads both threads from IndexedDB once, migrating any 3.3 localStorage copy. */
export function initDialogue() {
  if (!bigStoreSupported() || hydrating) return
  hydrating = true
  void (async () => {
    const stored = await readAll<StoredThread>('dialogue')
    if (!stored) return
    const legacy: Partial<Record<Subject, Thread>> = {}
    for (const sub of ['math', 'eng'] as const) {
      try {
        const raw = localStorage.getItem(key(sub))
        if (raw) legacy[sub] = parseThread(JSON.parse(raw))
      } catch { /* corrupt legacy copy is ignored, never overwrites IndexedDB */ }
    }
    for (const sub of ['math', 'eng'] as const) {
      const doc = stored.find((row) => row.id === sub)
      const current = states[sub] ?? emptyThread()
      let next = current
      try {
        if (doc) next = mergeThreads(next, parseThread({ cleared: doc.cleared, rows: doc.rows }))
        if (legacy[sub]) next = mergeThreads(next, legacy[sub]!)
      } catch { continue }
      states[sub] = next
      await putMany('dialogue', [{ id: sub, cleared: next.cleared, rows: next.rows }])
      try { localStorage.removeItem(key(sub)) } catch { /* ignore */ }
    }
    listeners.forEach(fn => fn())
  })()
}
export function dialogue(sub: Subject): Thread {
  if (!states[sub]) {
    initDialogue()
    try { states[sub] = fromDisk(sub) }
    catch { states[sub] = emptyThread(); volatile.add(sub) }
  }
  return states[sub]!
}
function persistThread(sub: Subject, thread: Thread): boolean {
  if (bigStoreSupported()) {
    void putMany('dialogue', [{ id: sub, cleared: thread.cleared, rows: thread.rows }])
    return true
  }
  try {
    localStorage.setItem(key(sub), JSON.stringify(thread))
    return true
  } catch {
    return false
  }
}
function publish(sub: Subject, thread: Thread, persist = true) {
  states[sub] = thread
  if (persist) {
    if (persistThread(sub, thread)) volatile.delete(sub)
    else volatile.add(sub)
  }
  listeners.forEach(fn => fn())
}
function latest(sub: Subject) {
  const current = dialogue(sub)
  try { return mergeThreads(current, fromDisk(sub)) }
  catch { return current }
}
export function absorb(sub: Subject, incoming: Thread) {
  const next = mergeThreads(latest(sub), incoming)
  const job = jobs[sub]
  if (job && !next.rows.some(r => r.id === job.id && !r.reply)) {
    job.controller.abort()
    delete jobs[sub]
  }
  publish(sub, next)
}
if (typeof window !== 'undefined') window.addEventListener('storage', e => {
  if (bigStoreSupported()) return
  for (const sub of ['math','eng'] as const) {
    if (e.key !== key(sub) || !e.newValue) continue
    try {
      const stored = fromDisk(sub)
      const next = mergeThreads(dialogue(sub), stored)
      if (jobs[sub] && !next.rows.some(r => r.id === jobs[sub]?.id && !r.reply)) {
        jobs[sub]?.controller.abort()
        delete jobs[sub]
      }
      publish(sub, next, next.rows.some(r => !stored.rows.some(x => x.id === r.id && x.reply === r.reply)))
    } catch { /* keep current thread on corrupt external write */ }
  }
})

export function clearDialogue(sub: Subject) {
  jobs[sub]?.controller.abort()
  delete jobs[sub]
  const old = latest(sub)
  publish(sub, {cleared: Math.max(Date.now(), old.cleared, old.rows.at(-1)?.at || 0), rows:[]})
}
export function beginQuestion(sub: Subject, data: Omit<Exchange,'id'|'at'>, retryId?: string) {
  if (jobs[sub]) return
  const old = latest(sub)
  const retry = old.rows.find(x => x.id === retryId)
  if (retryId && (!retry || retry.reply)) return
  const at = Math.max(Date.now(), old.cleared + 1, (old.rows.at(-1)?.at || 0) + 1)
  const row = {...data, at, id:retryId || at.toString(36)+'-'+Math.random().toString(36).slice(2)}
  const job = {id:row.id, controller:new AbortController(), status:'正在想怎么讲…'}
  jobs[sub] = job
  publish(sub, mergeThreads({...old, rows:old.rows.filter(r=>r.id!==row.id)}, {cleared:0,rows:[row]}))
  return job
}
export function progress(sub: Subject, job: Job, status: string) {
  if (jobs[sub] !== job) return
  job.status = status
  publish(sub, {...dialogue(sub)}, false)
}
export function finishQuestion(sub: Subject, job: Job, result: {reply:string;local?:boolean;actions?:StudyAction[]} | {error:string}) {
  if (jobs[sub] !== job) return false
  delete jobs[sub]
  const thread = latest(sub)
  const found = thread.rows.some(r=>r.id===job.id && !r.reply)
  const rows = thread.rows.map(row => row.id === job.id && !row.reply ? {...row,...result} : row)
  publish(sub, mergeThreads({cleared:thread.cleared, rows}, emptyThread()))
  return found
}
export function stopQuestion(sub: Subject) {
  const job = jobs[sub]
  if (!job) return
  job.controller.abort()
  finishQuestion(sub, job, {error:'已停止，可重新发送。'})
}
export function addReport(sub:Subject,attempt:string,summary:string,actions:StudyAction[]=[]){
  const old=latest(sub)
  if(old.rows.some(x=>x.via==='report'&&x.attempt===attempt))return
  const at=Math.max(Date.now(),old.cleared+1,(old.rows.at(-1)?.at||0)+1)
  const id='pet-'+at.toString(36)+'-'+Math.random().toString(36).slice(2)
  publish(sub,mergeThreads(old,{cleared:0,rows:[{id,at,attempt,via:'report',text:'渡渡的练习汇报',reply:summary,local:true,actions}]}))
  return id
}
export function completeReport(sub:Subject,id:string,summary:string,actions:StudyAction[]){
 const old=latest(sub)
 if(!old.rows.some(x=>x.id===id&&x.via==='report'))return
 publish(sub,{...old,rows:old.rows.map(x=>x.id===id?{...x,local:false,reply:summary,actions}:x)})
}
export function historyFor(rows: Exchange[]): Turn[] {
  return rows.filter(r => r.reply).slice(-5).flatMap(r => [
    {role:'user' as const, content:r.text.slice(0,1000)},
    {role:'assistant' as const, content:r.reply!.slice(0,2000)}
  ])
}
export function completed(sub: Subject): Thread {
  const {cleared,rows} = latest(sub)
  return parseThread({cleared,rows:rows.filter(r=>r.reply)},true)
}

// A live call can be interrupted without leaving a failed retry card in chat.
export function logVoice(sub:Subject,text:string,reply:string,question?:string,actions?:StudyAction[],attachment=false,imageIds?:string[]){
 if(!reply.trim())return
 const old=latest(sub)
 const at=Math.max(Date.now(),old.cleared+1,(old.rows.at(-1)?.at||0)+1)
 const row:Exchange={id:'v-'+at.toString(36)+'-'+Math.random().toString(36).slice(2),at,via:'voice',text:text.slice(0,9000),reply:reply.slice(0,24000),question,actions,attachment,imageIds:imageIds?.length?imageIds.slice(0,6):undefined}
 publish(sub,mergeThreads(old,{cleared:0,rows:[row]}))
}
