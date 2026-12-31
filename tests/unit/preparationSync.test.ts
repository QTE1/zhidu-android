import {it,expect,vi,afterEach} from 'vitest'
import {createDefaultAppState,validateAppState} from '../../src/lib/storage'
import {normalizePreparation} from '../../src/lib/studyPlan'
import {snapshot,restore} from '../../src/lib/account'
import {defaults} from '../../src/lib/coach'
import {hasLocalStudy} from '../../src/lib/accountSpace'
import type {AppSettings} from '../../src/types/storage'
function setup(){
 const values=new Map<string,string>()
 vi.stubGlobal('localStorage',Object.create({getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v)}))
 const local=createDefaultAppState(),remote=createDefaultAppState()
 local.settings.preparation=normalizePreparation()
 remote.settings.preparation=normalizePreparation({minutes:90,major:'测试专业',goalMath:18})
 return {local,payload:JSON.parse(snapshot(remote,defaults,false)).payload}
}
afterEach(()=>vi.unstubAllGlobals())
it('ignores old implicit defaults for ownership and snapshots',()=>{
 const {local}=setup()
 expect(hasLocalStudy(local,defaults)).toBe(false)
 expect(JSON.parse(snapshot(local,defaults,false)).payload.state.settings.preparation).toBeUndefined()
})
it('restores cloud over implicit defaults even when the target already answered questions',()=>{
 const {local,payload}=setup()
 const attempt={id:'fixture',questionId:'math_2011_q24',subject:'math',year:2011,number:24,moduleId:'math_multi',moduleName:'多元函数',questionType:'choice',tier:'mastered',userAnswer:'D',expectedAnswer:'D',knowledgePoints:[],answeredAt:12345678,mode:'normal'}
 for(const state of [local,validateAppState({...local,attemptHistory:[attempt]})]){
  const result=restore(payload,state,defaults)
  expect(result.state.settings.preparation).toEqual(payload.state.settings.preparation)
 }
})
it('preserves prior custom settings and a deliberate reset to defaults',()=>{
 const {local,payload}=setup()
 for(const fields of [{preparation:normalizePreparation({minutes:30})},{preparationEdited:true}]){
  const settings:AppSettings={...local.settings,...fields}
  const state=validateAppState({...local,settings})
  expect(hasLocalStudy(state,defaults)).toBe(true)
  expect(restore(payload,state,defaults).state.settings.preparation).toEqual(settings.preparation)
 }
})
