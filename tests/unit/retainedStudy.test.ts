import {afterEach,it,expect,vi} from 'vitest'
import {mergeExtraValue} from '../../src/lib/extraMerge'
import {refreshSolutionDrafts,draftFor,saveDraft} from '../../src/lib/solutionNotes'
import {getThoughtDraftImageIds,setThoughtDraftImageIds} from '../../src/lib/thoughtDraft'
import {createDefaultAppState} from '../../src/lib/storage'
import {mergeStudyState} from '../../src/lib/transfer'
afterEach(()=>{vi.unstubAllGlobals();refreshSolutionDrafts()})
it('图片草稿逐题并集，同题保留目标顺序，重试不会增加重复图片',()=>{
 const key='zhidu.solution.draftImages.v1'
 const here=JSON.stringify({q1:['a'],shared:['b','c','d','e']})
 const old=JSON.stringify({q2:['f'],shared:['d','g','h','i','j']})
 const merged=mergeExtraValue(key,here,old,1000,2000)!
 expect(JSON.parse(merged)).toEqual({q1:['a'],q2:['f'],shared:['b','c','d','e','g','h','i','j']})
 expect(mergeExtraValue(key,merged,old)).toBe(merged)
})
it('合并后再次读写图片草稿，不淘汰其他题或同题已有的图片',()=>{
 const shared=Array.from({length:8},(_,i)=>'img'+i)
 let data=JSON.stringify({...Object.fromEntries(Array.from({length:64},(_,i)=>['q'+i,['img'+i]])),shared})
 vi.stubGlobal('localStorage',{getItem:()=>data,setItem:(_:string,v:string)=>{data=v}})
 expect(getThoughtDraftImageIds('shared')).toEqual(shared)
 setThoughtDraftImageIds('new',['new'])
 setThoughtDraftImageIds('shared',shared.slice(1))
 expect(getThoughtDraftImageIds('q0')).toEqual(['img0'])
 expect(getThoughtDraftImageIds('shared')).toEqual(shared.slice(1))
 expect(Object.keys(JSON.parse(data))).toHaveLength(66)
})
it('图片草稿写入失败或原数据损坏时，保留旧数据，不宣称已保存',()=>{
 const value=JSON.stringify({q1:['first']})
 const write=vi.fn(()=>{throw new Error('QuotaExceededError')})
 vi.stubGlobal('localStorage',{getItem:()=>value,setItem:write})
 expect(setThoughtDraftImageIds('q1',['second'])).toEqual(['first'])
 expect(getThoughtDraftImageIds('q1')).toEqual(['first'])
 const replace=vi.fn()
 vi.stubGlobal('localStorage',{getItem:()=>'{',setItem:replace})
 expect(setThoughtDraftImageIds('q2',['new'])).toEqual([])
 expect(replace).not.toHaveBeenCalled()
})
it('不同题的编辑时间不能覆盖目标同题草稿',()=>{
 const here=JSON.stringify([['q1','目标的新思路'],['q3','第三题']])
 const source=JSON.stringify([['q1','旧思路'],['q2','第二题刚编辑']])
 const result=mergeExtraValue('zhidu.solution.drafts.1',here,source,1000,2000)!
 expect(Object.fromEntries(JSON.parse(result))).toEqual({q1:'目标的新思路',q2:'第二题刚编辑',q3:'第三题'})
})
it('旧计划中更晚的考试日期不能覆盖已更新的目标考试日',()=>{
 const key='zhidu.personal-study.v1'
 const plan=(date:string)=>JSON.stringify({mistakes:[],essays:{},date})
 const soon=plan('2026-12-27'),later=plan('2027-01-08')
 expect(JSON.parse(mergeExtraValue(key,soon,later,2000,1000)!).date).toBe('2026-12-27')
 expect(JSON.parse(mergeExtraValue(key,later,soon,1000,2000)!).date).toBe('2026-12-27')
 expect(JSON.parse(mergeExtraValue(key,soon,later)!).date).toBe('2026-12-27')
 expect(JSON.parse(mergeExtraValue(key,plan(''),later)!).date).toBe('2027-01-08')
})
it('保留用户两组思路草稿，重启及新写一条均不丢失',()=>{
 const key='zhidu.solution.drafts.1'
 const old=Array.from({length:32},(_,i)=>['a'+i,'旧草稿'+i])
 const here=Array.from({length:32},(_,i)=>['b'+i,'新草稿'+i])
 let data=mergeExtraValue(key,JSON.stringify(here),JSON.stringify(old))!
 vi.stubGlobal('localStorage',{getItem:()=>data,setItem:(_:string,v:string)=>{data=v}})
 refreshSolutionDrafts()
 expect(draftFor('a0')).toBe('旧草稿0')
 expect(draftFor('b31')).toBe('新草稿31')
 saveDraft('c','第三组')
 refreshSolutionDrafts()
 expect(JSON.parse(data)).toHaveLength(65)
})
it('同一作文主题合并短语并保留目标更新的草稿，专项错题不重复',()=>{
 const pack=(id:string,time:number)=>JSON.stringify({mistakes:[{id:'m',wrong:id,createdAt:time}],essays:{one:{draft:id,phrases:[{id,meaning:id,english:id,createdAt:time}],updatedAt:time}},date:'2026-12-10'})
 const text=mergeExtraValue('zhidu.personal-study.v1',pack('here',2000),pack('old',1000))!
 const row=JSON.parse(text)
 expect(row.essays.one.draft).toBe('here')
 expect(row.essays.one.phrases.map((p:{id:string})=>p.id).sort()).toEqual(['here','old'])
 expect(row.mistakes).toHaveLength(1)
 expect(row.mistakes[0].wrong).toBe('here')
})
it('同题较新锦囊和复习进度优先',()=>{
 const a=createDefaultAppState(),b=createDefaultAppState()
 a.savedCheatTips=[{questionId:'q',subject:'math',moduleId:'math_limit',moduleName:'极限',cheatTip:'old',savedAt:100}]
 b.savedCheatTips=[{...a.savedCheatTips[0],cheatTip:'new',savedAt:200}]
 a.vocabBook=[{id:'x',word:'word',meaning:'词',exampleSentence:'a',sourceQuestionId:'q',year:2023,addedAt:100,reviewCount:2,mastered:false}]
 b.vocabBook=[{...a.vocabBook[0],reviewCount:4,mastered:true}]
 for(const state of [mergeStudyState(a,b),mergeStudyState(b,a)]){
   expect(state.savedCheatTips[0].cheatTip).toBe('new')
   expect(state.vocabBook[0]).toMatchObject({reviewCount:4,mastered:true})
 }
})
