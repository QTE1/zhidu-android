import {estimate} from '../../src/lib/coach'
import {it,expect,describe} from 'vitest'
import katex from 'katex'
import m from '../../src/data/math_questions.json'
import e from '../../src/data/eng_questions.json'
import {ALL_ROUTINES} from '../../src/data/routines'
import type {Question} from '../../src/types/question'
import {createDefaultAppState} from '../../src/lib/storage'
import {applyQuestionOutcome} from '../../src/lib/practiceSession'
import {gradeObjective} from '../../src/lib/grading'
import {setupProbe,sections,area,chooseProbeFollowup,levelFor,nextPractice,skill,summarizeProbe} from '../../src/lib/path'
import {shortWork,methods} from '../../src/lib/methods'
import {stepFor} from '../../src/lib/steps'
import {splitMathSegments} from '../../src/lib/latex'
const all=[...m,...e] as Question[]
const get=(id:string)=>all.find(q=>q.id===id)!
describe('题库与陪练',()=>{
 it('restores the directional derivative and opposite sign distractors',()=>{
   const q=get('math_2023_q19')
   expect(q.answer).toBe('C')
   expect(q.options[2]).toContain('\\frac{2}{5}')
   expect(gradeObjective(q,'A').isCorrect).toBe(false)
   expect((2*6-8)/Math.hypot(6,8)).toBe(2/5)
   expect(shortWork(q)).toContain('10')
   expect(stepFor(q)?.[1]).toBe('(3/5, 4/5)')
   expect(get('math_2019_q06').answer).toBe('C')
   expect(get('eng_2024_q13').answer).toBe('D')
   expect(get('eng_2026_q68').answer).toBe('B|was')
 })
 it('audits every prompt and compact explanation for broken text and formula rendering',()=>{
   expect(ALL_ROUTINES.filter(r=>!methods[r.id])).toEqual([])
   for(const q of all){
     const work=shortWork(q)
     expect(work.length,q.id).toBeGreaterThan(0)
     expect([q.stem,q.passage,...q.options,q.analysis,q.answer,q.cheatTip,work].join(' '),q.id).not.toMatch(/\[\?\]|�|\\n【/)
     if(q.subject==='math'){
       expect(new Set(q.options.map(o=>o.slice(2).trim())).size,q.id).toBe(q.options.length)
       for(const t of [work,...(stepFor(q)||[])]){
         expect(t.split('$').length%2,q.id+' '+t).toBe(1)
         for(const part of splitMathSegments(t))if(part.type!=='text')katex.renderToString(part.content,{throwOnError:true,strict:false})
       }
     }
   }
 })
 for(const sub of ['math','eng'] as const){
   it(sub+' broad sampling, fresh retests and in-scope probing',()=>{
     const state=createDefaultAppState()
     const start=setupProbe(sub,all,state,'',25)
     const count=sub==='math'?8:4
     expect(new Set(start.slice(0,count).map(area)).size).toBe(count)
     expect(start.map(x=>x.id)).not.toEqual(setupProbe(sub,all,state,'',500).map(x=>x.id))
     for(const group of sections(sub,all).filter(g=>g.auto)){
       const groupTest=setupProbe(sub,all,state,group.id,30)
       expect(new Set(groupTest.map(x=>x.id)).size).toBe(6)
       expect(groupTest.every(x=>area(x)===group.id)).toBe(true)
     }
     const done=start.slice(0,count)
     let current=state
     for(const [i,q] of done.entries())current=applyQuestionOutcome(current,{question:q,allQuestions:all,mode:'normal',tier:i?'mastered':'forgot'}).nextState
     const next=chooseProbeFollowup(all,current,done,'',{},12)!
     expect(area(next)).toBe(area(done[0]))
     expect(done.some(x=>x.id===next.id)).toBe(false)
     expect(summarizeProbe(done,current.attemptHistory!,{})[0].verdict).toBe('优先补')
   })
 }
 it('uses support and effort, and promotes only after two independent successes',()=>{
   const q=get('math_2023_q19'),second=get('math_2020_q25')
   let state=createDefaultAppState()
   for(const question of [q,second])state=applyQuestionOutcome(state,{question,tier:'mastered',allQuestions:all,mode:'normal'}).nextState
   const rows=state.attemptHistory!
   const measures={[rows[0].id]:{seconds:30,date:1,kind:'daily' as const,assisted:true}}
   expect(levelFor(rows,{},'正常')).toBe(2)
   expect(levelFor(rows,{},'有点累')).toBe(0)
   expect(levelFor(rows,measures,'正常')).toBe(0)
   expect(levelFor(rows.slice(0,1),{},'正常')).toBe(1)
   const next=nextPractice(all,state,second,[q.id,second.id],measures,'正常',92)!
   expect(skill(next.picked)).toBe('direction')
   expect(next.level).toBe(0)
   expect([q.id,second.id]).not.toContain(next.picked.id)
 })
})

it('does not infer a whole-subject score from a single module',()=>{
 let state=createDefaultAppState()
 for(const q of setupProbe('math',all,state,'math_deriv',21)){
   state=applyQuestionOutcome(state,{question:q,allQuestions:all,mode:'normal',tier:'mastered'}).nextState
 }
 expect(estimate('math',all,state,{}).current).toBeNull()
})
