import {describe,it,expect} from 'vitest'
import {createDefaultAppState,importStateJson,exportStateJson} from '../../src/lib/storage'
import {makePaper,follow,permitted,question,rubric,analyze,reminders,autoMark,planFor,status,difficulty,type Paper,type Report} from '../../src/lib/deep'
import {todaySet} from '../../src/lib/coach'
import {mergeStudyState} from '../../src/lib/transfer'
import type {Question} from '../../src/types/question'
import math from '../../src/data/math_questions.json'
import eng from '../../src/data/eng_questions.json'
const bank=[...math,...eng] as Question[],byId=new Map(bank.map(q=>[q.id,q]))
const fresh=createDefaultAppState,now=new Date(2027,0,24,10).getTime()
function paper(p:Paper):Report{
 const subject=p==='英语'?'eng':'math'
 const rows=makePaper(p,subject,bank,fresh(),now).map(r=>({...r,mark:0,belief:'猜的',cause:'方法不会'}))
 return {id:p,at:now,paper:p,subject,rows,extra:[]}
}
describe('深度诊断',()=>{
 for(const p of ['A','B','英语','周测'] as const)it(p+' 覆盖与来源',()=>{
  const rep=paper(p),qs=rep.rows.map(r=>question(byId.get(r.id)!,r,p))
  expect(qs.every(permitted)).toBe(true)
  expect(new Set(qs.map(q=>q.id)).size).toBe(qs.length)
  if(p==='A')expect(qs.map(q=>q.questionType).join()).toBe('choice,choice,fill,calc,choice,choice,fill,calc,choice,choice,fill,calc,calc,app')
  if(p==='B'){
   expect(qs.map(q=>q.questionType).join()).toBe('choice,fill,calc,calc,choice,calc,calc,choice,fill,calc,choice,calc,proof')
   expect(qs[3].answer).toContain('e^{2x}')
   expect(qs[4].stem).toContain('曲面')
   expect(qs[8].stem).toMatch(/全微分|dz/)
  }
  if(p==='英语'){
   expect(qs).toHaveLength(53)
   for(const [type,n] of Object.entries({reading:5,tf:5,cloze:20,error_corr:10,banked_cloze:5,trans_choice:5,trans_ce:2,writing:1})){
    const g=qs.filter(q=>q.questionType===type)
    expect(g.length).toBe(n)
    if(n>2)expect(new Set(g.map(q=>q.passageId||q.year)).size).toBe(1)
   }
  }
  if(p==='周测')expect(qs.every(q=>q.options.length)).toBe(true)
  for(const q of qs.filter(q=>!q.options.length))expect(rubric(q).reduce((s,v)=>s+v[1],0)).toBe(q.score)
  const extra=follow(rep,bank,fresh())
  expect(extra.length).toBeLessThanOrEqual(8)
  if(p!=='周测')expect(extra.length).toBeGreaterThanOrEqual(6)
  for(const r of extra){
   const q=byId.get(r.id)!
   expect(permitted(q)).toBe(true)
   expect(q.routineId).toEqual(byId.get(r.parent!)?.routineId)
  }
  const state={...fresh(),diagnostics:[rep]}
  expect(importStateJson(exportStateJson(state)).diagnostics).toEqual([rep])
  expect(mergeStudyState(state,state).diagnostics).toEqual([rep])
  const next=makePaper(p,rep.subject,bank,state,now)
  expect(next.filter(r=>rep.rows.some(x=>r.id===x.id)).length).toBeLessThan(qs.length/2)
 })
 it('微分方程追问定位及选做',()=>{
  const rep=paper('B')
  rep.rows.forEach((r,i)=>{if(i===12)r.skip=true;else if(i>=4)r.mark=byId.get(r.id)!.score})
  rep.extra=follow(rep,bank,fresh()).map((r,i)=>({...r,mark:i?0:2}))
  expect(rep.extra.map(r=>r.step)).toEqual([0,1,2])
  expect(analyze(rep,bank).diagnosis[0]).toContain('方法不熟')
  expect(analyze(rep,bank).all).toHaveLength(12)
 })
 it('时间、周日复测与两周专项权重',()=>{
  const rep=paper('A'),state={...fresh(),diagnostics:[rep]}
  expect(reminders('math',state,now).sunday).toBe(true)
  expect(reminders('math',state,now).phase).toContain('B')
  expect(planFor(rep,bank,now+14*86400000)).toHaveLength(0)
  expect(planFor(rep,bank,now)[0].weight).toBe(100)
  expect(todaySet('math',bank,state,30,now).some(q=>planFor(rep,bank,now).some(x=>x.id===q.routineId))).toBe(true)
 })
 it('改错部分得分，犹豫答对不算稳',()=>{
  const q=bank.find(q=>q.questionType==='error_corr'&&q.year===2022)!
  const [value,fix]=q.answer.split('|'),r={id:q.id,value,seconds:22,belief:'犹豫'}
  expect(autoMark(q,r)).toBe(1)
  expect(status(q,{...r,mark:autoMark(q,{...r,fix})})).toBe('不稳')
 })
 it('200 次后结合考点与本题校准难度',()=>{
  const state=fresh(),q=bank.find(q=>q.id==='math_2022_q44')!
  const start=difficulty(bank,state)(q)
  state.attemptHistory=Array.from({length:200},(_,i)=>({id:String(i),questionId:q.id,subject:q.subject,year:q.year,number:q.number,moduleId:q.moduleId,moduleName:q.moduleName,questionType:q.questionType,tier:'forgot',expectedAnswer:q.answer,knowledgePoints:[],answeredAt:now,mode:'normal'}))
  expect(difficulty(bank,state)(q)).toBeGreaterThan(start)
 })
})
