import {describe,it,expect} from 'vitest'
import {createDefaultAppState} from '../../src/lib/storage'
import {diagnostic,estimate,todaySet,priorities,keyOf,objective,dateKey,dayMs,daysLeft} from '../../src/lib/coach'
import {applyQuestionOutcome} from '../../src/lib/practiceSession'
import type {Question} from '../../src/types/question'
import math from '../../src/data/math_questions.json'
import english from '../../src/data/eng_questions.json'
import {address} from '../../src/lib/tutor'

const bank=[...math,...english] as Question[]
const now=new Date(2026,11,15,12).getTime()
const blank=createDefaultAppState()
describe('personal coaching',()=>{
 it('uses calendar days for countdown',()=>{
    expect(dateKey(now)).toBe('2026-12-15')
    expect(daysLeft(now)).toBe(95)
    expect(daysLeft(new Date(2027,3,1).getTime())).toBe(0)
 })
 for(const sub of ['math','eng'] as const){
   it(sub+' selects six distinct new objective items and prioritizes high yield practice',()=>{
     const six=diagnostic(sub,bank,blank,now)
     expect(new Set(six.map(q=>q.id)).size).toBe(6)
     expect(six.every(q=>q.subject===sub&&objective(q))).toBe(true)
     expect(new Set(six.map(q=>q.moduleId)).size).toBeGreaterThanOrEqual(3)
     const {top,ranked}=priorities(sub,bank,blank,now)
     expect(top.length).toBe(Math.ceil(ranked.length*.2))
     const a=todaySet(sub,bank,blank,20,now)
     expect(a[0].moduleId).toBe(sub==='math'?'math_ode':'eng_cloze')
     expect(todaySet(sub,bank,blank,120,now).some(q=>top.some(t=>t.key===keyOf(q)))).toBe(true)
     expect(a.length).toBeGreaterThanOrEqual(todaySet(sub,bank,blank,10,now).length)
     expect(a.map(q=>q.id)).toEqual(todaySet(sub,bank,blank,20,now+100).map(q=>q.id))
     expect(a.map(q=>q.id)).not.toEqual(todaySet(sub,bank,blank,20,now+dayMs).map(q=>q.id))
   })
 }
 it('requires evidence, rejects assisted items and ignores repeated attempts and combo',()=>{
   let state=createDefaultAppState()
   const qs=diagnostic('math',bank,state,now)
   expect(estimate('math',bank,state,{}).current).toBeNull()
   for(const [i,q] of qs.entries())state=applyQuestionOutcome(state,{question:q,mode:'normal',tier:i%2?'mastered':'forgot',allQuestions:bank}).nextState
   const first=estimate('math',bank,state,{})
   expect(first.n).toBe(6)
   expect(first.current).not.toBeNull()
   expect(first.future).toBeNull()
   const a=state.attemptHistory![0]
   expect(estimate('math',bank,state,{[a.id]:{date:now,kind:'daily',seconds:90,assisted:true}}).current).toBeNull()
   state=applyQuestionOutcome(state,{question:qs[0],mode:'normal',tier:'mastered',allQuestions:bank}).nextState
   state.combo=200
   expect(estimate('math',bank,state,{}).correct).toBe(3)
   expect(estimate('math',bank,state,{}).current).toEqual(first.current)
   expect(diagnostic('math',bank,state,now).some(q=>qs.includes(q))).toBe(false)
 })
 it('avoids projections from repeated mocks and bounds a trend',()=>{
    const s=createDefaultAppState()
    s.mockHistory=[0,1,2].map(i=>({id:'a'+i,subject:'eng',year:2026,completedAt:now-i*10*dayMs,durationSec:3800,totalScore:100-i*10,maxScore:150,target120Gap:0,moduleBreakdown:{},weakModules:[],answers:Object.fromEntries(Array.from({length:24},(_,j)=>['id'+j,'A']))}))
    expect(estimate('eng',bank,s,{},now).future).toBeNull()
    s.mockHistory.forEach((m,i)=>{m.year-=i})
    const result=estimate('eng',bank,s,{},now)
    expect(result.future?.[1]).toBeLessThanOrEqual(150)
    expect(result.current).not.toBeNull()
 })
 it('keeps credentials out of addresses and resolves API paths',()=>{
    expect(address('https://example.org')).toBe('https://example.org/v1/chat/completions')
    expect(address('https://example.org/v2/')).toBe('https://example.org/v2/chat/completions')
    expect(()=>address('http://example.org')).toThrow()
    expect(()=>address('https://example.org?token=x')).toThrow()
 })
})

