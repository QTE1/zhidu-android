import {buildMockExamPaper,calculateSubjectEstimate,getModulesForSubject} from '../../src/lib/roiEngine'
import {computeModuleStats} from '../../src/lib/specialStats'
import {practiceModules,practiceQuestion} from '../../src/lib/practiceBank'
import {collectTodaySummary} from '../../src/lib/dailyShare'
import {createDefaultAppState} from '../../src/lib/storage'
import {it,expect} from 'vitest'
import simulated from '../../src/data/eng_sim_banked_cloze.json'
import english from '../../src/data/eng_questions.json'
import {currentMaterial,spokenLine} from '../../src/lib/liveLesson'
import {buildRedBookMarkdown,buildRedBookPrintHtml} from '../../src/lib/noteExport'
import {reviewRows} from '../../src/lib/personalStudy'
import {inDaily,studyPlan,normalizePreparation} from '../../src/lib/studyPlan'
import type {Question} from '../../src/types/question'
import type {AttemptRecord} from '../../src/types/storage'

const q=simulated[0] as Question
const real=english.find(row=>row.year===2020) as Question
const saved={questionId:q.id,subject:q.subject,year:q.year,number:q.number,moduleName:q.moduleName}
const payload={subjectFilter:q.subject,questionNotes:[{...saved,stemSnippet:'',notes:['练习笔记']}],customNotes:[],savedCheatTips:[],pinnedBuiltIns:[]}
const attempt={...saved,questionType:q.questionType,tier:'forgot',answeredAt:1} as AttemptRecord
for(const [title,show] of [
 ['通话当前题',()=>currentMaterial(q)],
 ['通话文字记录',()=>spokenLine(q,'怎么选？')],
 ['错题回看',()=>reviewRows('eng',[attempt],[q])[0].source],
 ['笔记 Markdown',()=>buildRedBookMarkdown(payload)],
 ['笔记打印',()=>buildRedBookPrintHtml(payload)]
] as const){
 it(title+'标明模拟题，不把占位年份当真题',()=>{
   const output=show()
   expect(output).not.toMatch(/(?:^|[^\d])0\s*年/)
   expect(output).toContain('原创模拟')
 })
}
it('保留以 0 结尾的真实年份',()=>{
 expect(spokenLine(real,'看这题')).toContain('2020 年第')
})
it('每日好题的直接准入检查也要排除模拟题',()=>{
 const plan=studyPlan(normalizePreparation({reserveRecent:true}),Date.parse('2026-12-30'))
 expect(inDaily(q,plan)).toBe(false)
})

it('模拟题仍可记录和分享，分享明细不显示占位年份',()=>{
 const now=Date.now()
 const state={...createDefaultAppState(),attemptHistory:[{...attempt,answeredAt:now}]}
 expect(collectTodaySummary(state,[q],now).rawItems[0].label).toContain('原创模拟')
})
const bank=[...english,...simulated] as Question[]
it('专项有全部 80 空，年均占分只按 30 空真题计算',()=>{
 const rows=bank.map(practiceQuestion)
 const stats=computeModuleStats(practiceModules(getModulesForSubject('eng')),rows,rows,{},'eng')
 const ten=stats.stats.find(m=>m.id==='eng_banked')!
 expect(ten.practiceCount).toBe(80)
 expect(ten.questionCount).toBe(30)
 expect(ten.totalScore).toBe(90)
 expect(stats.yearCount).toBe(17)
})
it('整卷模考按真题年份组卷，即使模拟题误填真实年份也不混入',()=>{
 expect(buildMockExamPaper('eng',0,bank)).toEqual([])
 expect(buildMockExamPaper('eng',2026,[...bank,{...q,year:2026}])).toEqual(english.filter(x=>x.year===2026).sort((a,b)=>a.number-b.number))
})
it('新增模拟题不能稀释用户原有的真题进度估分',()=>{
 const progress={...createDefaultAppState().progressMap}
 const actual=english.find(x=>x.moduleId===q.moduleId)!
 progress[actual.id]={mastery:1} as typeof progress[string]
 expect(calculateSubjectEstimate('eng',bank,progress,0).moduleEstimates[q.moduleId])
  .toEqual(calculateSubjectEstimate('eng',english as Question[],progress,0).moduleEstimates[q.moduleId])
})
