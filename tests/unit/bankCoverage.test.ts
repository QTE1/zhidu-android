import {area} from '../../src/lib/path'
import {it,expect} from 'vitest'
import type {Question} from '../../src/types/question'
import english from '../../src/data/eng_questions.json'
import math from '../../src/data/math_questions.json'
import {MATH_CHEATSHEETS} from '../../src/data/cheatsheets'
import {practiceQuestion,practiceModules,englishToChinese} from '../../src/lib/practiceBank'
import {getModulesForSubject,buildModuleBlastQueue} from '../../src/lib/roiEngine'
import {getQuestionTypeLabel,groupQuestionsForPractice} from '../../src/lib/practiceSession'
import {exampleFor,workedSteps,equationSteps} from '../../src/lib/formulaExamples'
import {normalizePreparation,studyPlan,inPractice} from '../../src/lib/studyPlan'
it('keeps each original English item in exactly one direction or format',()=>{
 const rows=(english as Question[]).map(practiceQuestion)
 const collect=(id:string)=>buildModuleBlastQueue('eng',rows,{}, {moduleId:id,includeSelfGradedWriting:true,weighted:true})
 const all=practiceModules(getModulesForSubject('eng')).flatMap(m=>collect(m.id))
 expect(all.map(q=>q.id).sort()).toEqual(rows.filter(q=>!['eng_2026_q09','eng_2026_q10'].includes(q.id)).map(q=>q.id).sort())
 expect(new Set(all.map(q=>q.id)).size).toBe(1535)
 const sample=rows.find(q=>q.id==='eng_2011_q88')!
 expect(area(sample)).toBe('trans_ec')
 expect(collect('eng_trans_ce').every(q=>area(q)==='trans_ce')).toBe(true)
 expect(englishToChinese(sample)).toBe(true)
 expect(getQuestionTypeLabel(sample)).toBe('英译汉')
 expect(collect('eng_trans_ce')).toHaveLength(90)
 expect(collect('eng_trans_ce').every(q=>!englishToChinese(q))).toBe(true)
 expect(collect('eng_trans_ec')).toHaveLength(60)
 expect(collect('eng_trans_ec').every(englishToChinese)).toBe(true)
 expect(collect('eng_writing')).toHaveLength(17)
 expect(collect('eng_fast_score')).toHaveLength(30)
 expect(collect('eng_banked')).toHaveLength(30)
 expect(groupQuestionsForPractice(collect('eng_banked'))).toHaveLength(6)
 const plan=studyPlan(normalizePreparation({reserveRecent:true}),Date.parse('2026-12-30'))
 expect(collect('eng_writing').filter(q=>inPractice(q,plan))).toHaveLength(14)
 expect(collect('eng_fast_score').filter(q=>inPractice(q,plan))).toHaveLength(15)
})
it('all formula entries deep-link to verified exam rows with worked solutions',()=>{
 const items=MATH_CHEATSHEETS.flatMap(s=>s.items)
 for(const item of items){
  const eg=exampleFor(item.title)!
  expect(eg?.condition,item.title).toBeTruthy()
  const q=(math as Question[]).find(q=>q.id===eg.id)!
  expect(q?.hasVerifiedAnswer,item.title+' '+eg.id).toBe(true)
  expect(workedSteps(q).length,item.title).toBeGreaterThan(1)
 }
 expect(equationSteps((math as Question[]).find(q=>q.id==='math_2015_q06')!)[0]).toContain('=0')
 expect(equationSteps((math as Question[]).find(q=>q.id==='math_2022_q02')!)).toContain('\\infty')
 expect(equationSteps((math as Question[]).find(q=>q.id==='math_2022_q09')!).some(s=>s.endsWith('=-1'))).toBe(true)
 const coverage=(math as Question[]).filter(q=>equationSteps(q).some(s=>s.length>1))
 console.log('formula entries',items.length,'unique examples',new Set(items.map(i=>exampleFor(i.title)?.id)).size,'compact derivations',coverage.length)
 expect(equationSteps(english[0] as Question)).toEqual([])
})
