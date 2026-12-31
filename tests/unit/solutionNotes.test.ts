import {describe,expect,it} from 'vitest'
import {amendNote,draftFor,saveDraft,submitDraft,explanationFor,noteLimit} from '../../src/lib/solutionNotes'
import {createDefaultAppState,importStateJson,exportStateJson} from '../../src/lib/storage'
import {mergeStudyState} from '../../src/lib/transfer'
import {applyQuestionOutcome} from '../../src/lib/practiceSession'
import {buildRecentPracticeBundle} from '../../src/lib/learnerMemory'
import type {Question} from '../../src/types/question'
import type {AppState} from '../../src/types/storage'
import math from '../../src/data/math_questions.json'
const q=math.find(x=>x.id==='math_2023_q19') as Question
function answer(state:AppState,thought?:string){
 return applyQuestionOutcome(state,{question:q,thought,tier:'mastered',userAnswer:'C',allQuestions:[q],mode:'normal'}).nextState
}
describe('解题思路',()=>{
 it('keeps drafts separate and consumes a draft only when its question is answered',()=>{
  saveDraft(q.id,' 先求梯度 ')
  saveDraft('eng_2025_q01','定位')
  expect(submitDraft(q.id)).toBe('先求梯度')
  expect(draftFor(q.id)).toBe('')
  expect(submitDraft('eng_2025_q01')).toBe('定位')
 })
 it('keeps each attempt independent and does not affect grading',()=>{
  const state=answer(answer(createDefaultAppState(),'先点乘'),'先求模长')
  expect(state.attemptHistory!.map(x=>x.thought)).toEqual(['先求模长','先点乘'])
  expect(state.progressMap[q.id].correctCount).toBe(2)
  const copy=importStateJson(exportStateJson(state))
  expect(copy.attemptHistory).toEqual(state.attemptHistory)
  const batch=buildRecentPracticeBundle('math',[q],copy)
  expect(batch.promptText).toContain('先求模长')
  expect(batch.promptText).not.toContain('先点乘')
  const earlier=buildRecentPracticeBundle('math',[q],copy,{specificAttemptIds:[state.attemptHistory![1].id]})
  expect(earlier.promptText).toContain('先点乘')
  expect(earlier.promptText).not.toContain('先求模长')
 })
 it('persists reflection without rewriting original reasoning and propagates later deletion',()=>{
  const s=answer(createDefaultAppState(),'除以10')
  const original=s.attemptHistory![0]
  const changed=amendNote(original,'方向单位化')
  const revised={...s,attemptHistory:[changed]}
  const merged=mergeStudyState(s,revised)
  expect(merged.attemptHistory![0]).toEqual(changed)
  expect(explanationFor(changed)).toContain('作答后补充')
  expect(explanationFor(changed)).toContain('作答前的思路')
  const erased={...revised,attemptHistory:[amendNote(changed,'',true)]}
  for(const item of [mergeStudyState(erased,merged),mergeStudyState(merged,erased)]){
    expect(explanationFor(item.attemptHistory![0])).toBe('')
    expect(item.attemptHistory![0].userAnswer).toBe('C')
  }
 })
 it('prioritizes a written explanation even if it was the first item on a long exam',()=>{
   let state=answer(createDefaultAppState(),'最先做的题')
   for(const item of math.slice(0,25) as Question[]){
     state=applyQuestionOutcome(state,{question:item,tier:'forgot',allQuestions:[item],mode:'normal'}).nextState
   }
   const batch=buildRecentPracticeBundle('math',math as Question[],state,{limit:8,specificAttemptIds:state.attemptHistory!.map(a=>a.id)})
   expect(batch.entries).toHaveLength(8)
   expect(batch.entries[0].question.id).toBe(q.id)
   expect(batch.promptText).toContain('最先做的题')
 })
 it('keeps old records valid and bounds user input',()=>{
   const original=answer(createDefaultAppState())
   expect(importStateJson(exportStateJson(original)).attemptHistory![0].thought).toBeUndefined()
   const long=answer(createDefaultAppState(),'a'.repeat(5000))
   expect(long.attemptHistory![0].thought?.length).toBe(noteLimit)
 })
})
