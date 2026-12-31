import {it,expect,beforeEach,vi} from 'vitest'
import {absorb,activeJob,beginQuestion,clearDialogue,completed,dialogue,finishQuestion,historyFor,mergeThreads,parseThread,stopQuestion} from '../../src/lib/dialogue'
import {decodeReply} from '../../src/lib/modelApi'
import {planMinutes,offline,retryDelay} from '../../src/lib/tutor'

const disk = new Map<string,string>()
beforeEach(()=>{
  vi.stubGlobal('localStorage',{getItem:(k:string)=>disk.get(k),setItem:(k:string,v:string)=>disk.set(k,v)})
  clearDialogue('math')
  clearDialogue('eng')
})
it('persists outgoing immediately, refuses double taps, keeps incomplete exchanges private',()=>{
  const job=beginQuestion('math',{text:'一题'})!
  expect(disk.get('zhidu.dialogue.1.math')).toContain('一题')
  expect(beginQuestion('math',{text:'two'})).toBeUndefined()
  expect(completed('math').rows).toHaveLength(0)
  expect(dialogue('eng').rows).toHaveLength(0)
  expect(finishQuestion('math',job,{reply:'先拆分'})).toBe(true)
  expect(historyFor(dialogue('math').rows)).toEqual([{role:'user',content:'一题'},{role:'assistant',content:'先拆分'}])
})
it('does not resurrect a stopped response or duplicate a retry',()=>{
  const old=beginQuestion('math',{text:'a'})!
  stopQuestion('math')
  expect(old.controller.signal.aborted).toBe(true)
  const retry=beginQuestion('math',{text:'a'},old.id)!
  expect(finishQuestion('math',old,{reply:'late'})).toBe(false)
  expect(finishQuestion('math',retry,{reply:'yes'})).toBe(true)
  expect(completed('math').rows.map(r=>r.reply)).toEqual(['yes'])
})
it('merges devices by exchange id, honors clear and aborts pending requests',()=>{
  const job=beginQuestion('eng',{text:'test'})!
  finishQuestion('eng',job,{reply:'ok'})
  const first=completed('eng')
  const second={cleared:0,rows:[{id:'second',at:first.rows[0].at+1,text:'hi',reply:'there'}]}
  absorb('eng',second)
  expect(mergeThreads(completed('eng'),first).rows).toHaveLength(2)
  const pending=beginQuestion('eng',{text:'private'})!
  clearDialogue('eng')
  expect(pending.controller.signal.aborted).toBe(true)
  expect(activeJob('eng')).toBeUndefined()
  absorb('eng',first)
  expect(dialogue('eng').rows).toHaveLength(0)
})
it('validates cloud content and only retains known fields',()=>{
  const row={id:'a',at:1,text:'line',reply:'answer',auth:'token',context:'secret'}
  const doc={cleared:0,rows:[row]}
  expect(JSON.stringify(parseThread(doc,true))).not.toMatch(/secret|token/)
  expect(()=>parseThread({cleared:0,rows:[{...row,reply:undefined}]},true)).toThrow()
  expect(()=>parseThread({cleared:0,rows:[{...row,text:123}]},true)).toThrow()
})
it('limits storage and sends the last five complete exchanges',()=>{
  const rows=Array.from({length:125},(_,at)=>({id:'id'+at,at:at+1,text:'hi',reply:'ok'}))
  const merged=mergeThreads({cleared:0,rows},{cleared:0,rows:[]})
  expect(merged.rows).toHaveLength(100)
  expect(historyFor(merged.rows)).toHaveLength(10)
})
it('observes retry windows and avoids retrying configuration or billing issues',()=>{
  expect(retryDelay({status:503})).toBeGreaterThan(0)
  expect(retryDelay({status:429,retryAfter:'6'})).toBe(6000)
  expect(retryDelay({status:429,retryAfter:'60'})).toBe(0)
  expect(retryDelay({status:429,body:'insufficient_quota'})).toBe(0)
  for(const status of [200,400,401,403,404,422])expect(retryDelay({status})).toBe(0)
})
it('rejects partial replies instead of saving fragments as a complete answer',()=>{
  expect(()=>decodeReply(200,'data: {"choices":[{"delta":{"content":"half"}}]}')).toThrow(/中断/)
  expect(()=>decodeReply(200,'{"choices":[{"finish_reason":"length","message":{"content":"half"}}]}')).toThrow(/截断/)
  expect(decodeReply(200,'data: {"type":"response.output_text.delta","delta":"ok"}\n\ndata: {"type":"response.completed"}')).toBe('ok')
})

it('uses an explicit time budget only when the user is asking for a plan',()=>{
  expect(planMinutes('我今天只有 10 分钟',20)).toBe(10)
  expect(planMinutes('今天怎么学？',30)).toBe(30)
  expect(planMinutes('10 分钟内水位上升几米？',20)).toBe(0)
  expect(planMinutes('我有0分钟',20)).toBe(0)
})
it('prefers evidence specific to the problem over its broad routine',()=>{
  const q={analysis:'【一句话题意】两个极限都存在。\n【白话破题】① 先看乘法；② 选D。\n【易错提醒】先检查分母。',routineId:'math_limit_domain'} as import('../../src/types/question').Question
  expect(offline(q)).toContain('两个极限')
  expect(offline(q,1)).toContain('先看乘法')
  expect(offline(q,1)).not.toContain('选D')
  expect(offline(q,2)).toContain('先检查分母')
})
