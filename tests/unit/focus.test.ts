import {expect,it,describe} from 'vitest'
import {keyOf,rankFocus,todaySet,type Measures} from '../../src/lib/coach'
import {nextPractice} from '../../src/lib/path'
import {createDefaultAppState} from '../../src/lib/storage'
import type {Question} from '../../src/types/question'
import type {AppState,AttemptRecord} from '../../src/types/storage'
import math from '../../src/data/math_questions.json'

const bank=math as Question[]
const now=new Date(2026,11,17,12).getTime()
const day=86400000

function attempt(id:string,q:Question,tier:AttemptRecord['tier'],daysAgo:number):AttemptRecord{
  return {
    id,questionId:q.id,subject:q.subject,year:q.year,number:q.number,
    moduleId:q.moduleId,moduleName:q.moduleName,questionType:q.questionType,tier,
    expectedAnswer:q.answer,knowledgePoints:[],answeredAt:now-daysAgo*day,mode:'normal',
  }
}
const stateOf=(rows:AttemptRecord[]):AppState=>({...createDefaultAppState(),attemptHistory:rows})

// Questions that share one topic key, so a group can be judged as a whole.
function topic(moduleId:string){
  const list=bank.filter(q=>q.subject==='math'&&q.moduleId===moduleId)
  const key=keyOf(list[0])
  return list.filter(q=>keyOf(q)===key)
}
const limit=topic('math_limit')
const deriv=topic('math_deriv')
const series=topic('math_series')

describe('what to spend time on',()=>{
  it('separates wrong, half-known, confusable, solid and untouched topics',()=>{
    const state=stateOf([
      attempt('w1',limit[0],'forgot',1),
      attempt('w2',limit[1],'forgot',2),
      attempt('h1',deriv[0],'half',1),
      attempt('h2',deriv[1],'half',2),
      attempt('c1',series[0],'forgot',1),
      attempt('c2',series[1],'mastered',2),
    ])
    const focus=new Map(rankFocus('math',bank,state,{},now).map(f=>[f.key,f]))
    expect(focus.get(keyOf(limit[0]))?.kind).toBe('wrong')
    expect(focus.get(keyOf(deriv[0]))?.kind).toBe('half')
    expect(focus.get(keyOf(series[0]))?.kind).toBe('confusable')
    expect(focus.get(keyOf(bank.find(q=>q.moduleId==='math_ode')!))?.kind).toBe('new')
  })

  it('treats a right answer that needed help as not yet solid',()=>{
    const state=stateOf([attempt('a1',limit[0],'mastered',1),attempt('a2',limit[1],'mastered',2)])
    const metrics:Measures={a1:{seconds:60,kind:'daily',guess:true,date:now},a2:{seconds:60,kind:'daily',assisted:true,date:now}}
    const focus=new Map(rankFocus('math',bank,state,metrics,now).map(f=>[f.key,f]))
    expect(focus.get(keyOf(limit[0]))?.kind).toBe('confusable')
  })

  it('only calls a topic solid after two independent wins',()=>{
    const state=stateOf([attempt('s1',limit[0],'mastered',1),attempt('s2',limit[1],'mastered',2)])
    const focus=new Map(rankFocus('math',bank,state,{},now).map(f=>[f.key,f]))
    expect(focus.get(keyOf(limit[0]))?.kind).toBe('solid')
  })

  it('ranks weak ground first and solid ground last',()=>{
    const state=stateOf([
      attempt('w1',limit[0],'forgot',1),
      attempt('w2',limit[1],'forgot',2),
      attempt('s1',deriv[0],'mastered',1),
      attempt('s2',deriv[1],'mastered',2),
    ])
    const ranked=rankFocus('math',bank,state,{},now)
    expect(ranked[0].key).toBe(keyOf(limit[0]))
    expect(ranked.at(-1)!.kind).toBe('solid')
  })

  it('lifts a topic the tutor already flagged and one that is due for review',()=>{
    const state=stateOf([attempt('h1',deriv[0],'half',1),attempt('h2',deriv[1],'half',2)])
    const plain=rankFocus('math',bank,state,{},now).find(f=>f.key===keyOf(deriv[0]))!
    const memory={...createDefaultAppState().learnerMemory!,weakPoints:[{id:'wp',subject:'math' as const,moduleId:deriv[0].moduleId,routineId:deriv[0].routineId,topic:'导数',rootCause:'链式法则漏项',severity:'high' as const,updatedAt:now}]}
    const flagged=rankFocus('math',bank,{...state,learnerMemory:memory},{},now).find(f=>f.key===keyOf(deriv[0]))!
    expect(flagged.weight).toBeGreaterThan(plain.weight)

    const dueState={...state,progressMap:{[deriv[0].id]:{questionId:deriv[0].id,mastery:0.5 as const,attempts:1,correctCount:0,streak:0,inKillPool:true,lastAnsweredAt:now-day,nextReviewAt:now-day,notes:[]}}}
    const due=rankFocus('math',bank,dueState,{},now).find(f=>f.key===keyOf(deriv[0]))!
    expect(due.weight).toBeGreaterThan(plain.weight)
  })
})

describe('scheduling around the student',()=>{
  it('puts a weak topic ahead of a solid one in the daily set',()=>{
    const state=stateOf([
      attempt('w1',limit[0],'forgot',1),
      attempt('w2',limit[1],'forgot',2),
      attempt('s1',deriv[0],'mastered',1),
      attempt('s2',deriv[1],'mastered',2),
    ])
    const set=todaySet('math',bank,state,20,now,0,{})
    const count=(key:string)=>set.filter(q=>keyOf(q)===key).length
    expect(set.length).toBeGreaterThan(4)
    expect(count(keyOf(limit[0]))).toBeGreaterThan(0)
    expect(count(keyOf(deriv[0]))).toBeLessThan(count(keyOf(limit[0])))
  })

  it('leaves a solid topic for the one that needs work',()=>{
    const state=stateOf([
      attempt('s1',deriv[0],'mastered',1),
      attempt('s2',deriv[1],'mastered',2),
      attempt('w1',limit[0],'forgot',1),
      attempt('w2',limit[1],'forgot',2),
    ])
    const next=nextPractice(bank,state,deriv[2],[deriv[0].id,deriv[1].id,deriv[2].id],{},'正常',7,'',now)!
    expect(keyOf(next.picked)).not.toBe(keyOf(deriv[0]))
    expect(next.reason).toBe('常错考点，优先攻克')
    expect(next.level).toBe(0)
  })
})
