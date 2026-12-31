import {describe,it,expect} from 'vitest'
import {buildSmartTrainingQueue} from '../../src/lib/roiEngine'
import type {Question} from '../../src/types/question'
import {createDefaultAppState} from '../../src/lib/storage'
import {mergeStudyState} from '../../src/lib/transfer'
import math from '../../src/data/math_questions.json'
import eng from '../../src/data/eng_questions.json'

const bank = [...math,...eng] as Question[]
const progress = {questionId:bank[0].id,mastery:0 as const,attempts:1,correctCount:0,streak:0,inKillPool:true,lastAnsweredAt:20,nextReviewAt:100,notes:['a']}
describe('学习与存档',()=>{
  for(const subject of ['math','eng'] as const){
    it(subject+' 换组后得到不同的真题且没有未核验题',()=>{
      const a=buildSmartTrainingQueue(subject,bank,{},12,0,0)
      const b=buildSmartTrainingQueue(subject,bank,{},12,0,1)
      expect(b).toHaveLength(12)
      expect(b.every(q=>!a.includes(q)&&q.hasVerifiedAnswer!==false)).toBe(true)
    })
  }
  it('答案冲突的重复阅读题保留在试卷中，不计入推荐池',()=>{
    const questions=bank.filter(q=>['eng_2026_q09','eng_2026_q10'].includes(q.id))
    expect(questions).toHaveLength(2)
    expect(buildSmartTrainingQueue('eng',questions,{})).toEqual([])
  })
  it('优先不同年份的同类题，到期后先复习',()=>{
    const miss=bank[0]
    const variant={...miss,id:'variant',year:2009}
    const other={...miss,id:'other',year:2025,routineId:'other'}
    const queue=(time:number)=>buildSmartTrainingQueue('math',[miss,other,variant],{[miss.id]:progress},3,time)
    expect(queue(80)[0]).toBe(variant)
    expect(queue(120)[0]).toBe(miss)
  })
  it('合并存档保留笔记、新进度和本机偏好，反复合并不重复计数',()=>{
    const a=createDefaultAppState(),b=createDefaultAppState()
    a.progressMap[progress.questionId]=progress
    b.progressMap[progress.questionId]={...progress,notes:['b'],lastAnsweredAt:35,attempts:2}
    b.settings.theme='dark'
    const out=mergeStudyState(a,b)
    expect(out.settings).toEqual(a.settings)
    expect(out.progressMap[progress.questionId]).toMatchObject({notes:['a','b'],attempts:2,lastAnsweredAt:35})
    expect(mergeStudyState(out,b)).toEqual(out)
  })
})
