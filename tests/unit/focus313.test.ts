import {it,expect,vi} from 'vitest'
import {focusFor,handoffText,overloaded} from '../../src/lib/studyFocus'
import {createDefaultAppState} from '../../src/lib/storage'
import {defaults} from '../../src/lib/coach'
import {saveIsolated,ready,save,exportKeys,exchangeOffer,review} from '../../src/lib/tutor'
import {forCall,channelProfile} from '../../src/components/Connections'
import type {Question} from '../../src/types/question'
import math from '../../src/data/math_questions.json'
const pool=(math as Question[]).filter(q=>q.year<=2023&&q.routineId==='math_limit_domain')
const now=Date.now()
function data(results:number[]){
 const s=createDefaultAppState()
 s.attemptHistory=results.map((v,i)=>{
 const q=pool[Math.abs(v)]
 return {id:String(i),questionId:q.id,expectedAnswer:q.answer,subject:q.subject,year:q.year,number:q.number,moduleId:q.moduleId,moduleName:q.moduleName,questionType:q.questionType,tier:v>0?'mastered':'forgot',userAnswer:'secret-student-note',knowledgePoints:[],mode:'normal',answeredAt:now-i*1000}
 })
 return s
}
it('limits diagnosis based on recent mistakes',()=>{
 expect(overloaded([false,false,true,true])).toBe(false)
 expect(overloaded([false,true,false,true,false])).toBe(true)
 expect(focusFor(data([-1,-2,-3]),pool,'math',{},now)?.questions).toHaveLength(2)
 expect(focusFor(data([1,1,-1,-2,-3]),pool,'math',{},now)?.solved).toBe(1)
 expect(focusFor(data([2,1,-1,-2,-3]),pool,'math',{},now)).toBeUndefined()
 expect(focusFor(data([2,1,-1,-2,-3]),pool,'math',{'0':{kind:'daily',seconds:10,date:now,assisted:true}},now)).toBeDefined()
})
it('does not include raw answers in handoffs',()=>{
 const text=handoffText(data([-1,-2,-3]),pool,{},now)
 expect(text).toContain('近期先补')
 expect(text).not.toContain('secret-student-note')
})
it('keeps independent secrets at the same host and uses only the voice credential for SDP',async()=>{
 const api='https://example.test/v1',url=api+'/chat/completions'
 const p={...defaults,api,model:'text'}
 const voice=forCall(p,{api,model:'gpt-realtime-2.1',realtime:true})
 await save(url,'answer-test',false)
 expect(await ready(url,'voice')).toBe(false)
 await saveIsolated('voice',voice,'voice-test')
 const alt=channelProfile('handoff',{api,model:'lite',realtime:false})
 await saveIsolated('handoff',alt,'handoff-test')
 const req=vi.fn().mockResolvedValueOnce(new Response('v=0\r\nhello')).mockResolvedValueOnce(Response.json({choices:[{message:{content:'done'}}]}))
 vi.stubGlobal('fetch',req);vi.stubGlobal('location',{hostname:'example.test'})
 try{
 await exchangeOffer(voice,voice.model,'v=0',new AbortController().signal)
 expect(req.mock.calls[0][1].headers.Authorization).toBe('Bearer voice-test')
 await review({...p,...alt},'teacher','study','',new AbortController().signal)
 expect(req.mock.calls[1][1].headers.Authorization).toBe('Bearer handoff-test')
 expect((await exportKeys())[url]).toBe('answer-test')
 expect(Object.values(await exportKeys())).not.toContain('voice-test')
 }finally{vi.unstubAllGlobals()}
})
