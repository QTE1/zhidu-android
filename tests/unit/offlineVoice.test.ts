import {beforeEach,describe,expect,it,vi} from 'vitest'
import * as route from '../../src/lib/voiceSpeech'
import {createVoiceHold} from '../../src/lib/voiceHold'
import {service} from '../../src/lib/tutor'
import {say} from '../../src/lib/readAloud'
vi.mock('../../src/lib/tutor',()=>({
 android:true,cloudVoice:()=>null,speech:vi.fn(),
 service:{
   recordStart:vi.fn(async()=>({started:true})),
   recordStop:vi.fn(async()=>({wav:'unchanged',bytes:64000,ms:2000})),
   recordCancel:vi.fn(async()=>{}),
   transcribe:vi.fn(async()=>{throw Error('HTTP 403 Model not allowed')}),
   transcribeLocal:vi.fn(async()=>({text:'  这道题怎么做  '})),
   speakHttp:vi.fn(),addListener:vi.fn(async()=>({remove:async()=>{}})),
   listen:vi.fn(async()=>{throw Error('系统语音识别连接冲突（错误 5）')}),
 },
}))
vi.mock('../../src/lib/readAloud',()=>({say:vi.fn(async()=>{})}))
const proxy={api:'https://maas-api.antdigital.com/v1',model:'deepseek-chat'}
const other={...proxy,api:'https://proxy.example/v1'}
const mem=new Map<string,string>()
beforeEach(()=>{
  mem.clear()
  vi.clearAllMocks()
  vi.stubGlobal('localStorage',{getItem:(k:string)=>mem.get(k)??null,setItem:(k:string,v:string)=>mem.set(k,v)})
})
describe('voice on a chat-only relay with an unusable Android recognition service',()=>{
 it('uses local input on Ant even with the previous version’s 12-hour rejection cache',async()=>{
   mem.set('zhidu.voice.routes.v1',JSON.stringify({[proxy.api]:{asrOk:false,asrCheckedAt:Date.now()}}))
   expect(route.shouldTryCloudAsr(proxy)).toBe(false)
   expect(route.usesRecordedVoice?.(proxy)).toBe(true)
   expect(await route.transcribeVoiceAuto(proxy,'unchanged')).toBe('这道题怎么做')
   expect(service.transcribeLocal).toHaveBeenCalledWith({wav:'unchanged'})
   expect(service.transcribe).not.toHaveBeenCalled()
   expect(service.listen).not.toHaveBeenCalled()
   expect(route.shouldTryCloudAsr({...proxy,api:'https://maas-api.antdigital.com.example/v1'})).toBe(true)
 })
 it('a model_not_allowed response on another relay decodes that exact clip once and remembers the local route',async()=>{
   await expect(route.transcribeVoiceAuto(other,'unchanged')).resolves.toBe('这道题怎么做')
   expect(service.transcribeLocal).toHaveBeenCalledWith({wav:'unchanged'})
   expect(route.shouldTryCloudAsr(other)).toBe(false)
   expect(route.usesRecordedVoice(other)).toBe(true)
   expect(await route.transcribeVoiceAuto(other,'again')).toBe('这道题怎么做')
   expect(service.transcribe).toHaveBeenCalledTimes(1)
 })
 it('keeps endpoint missing distinct from model denial',()=>{
   expect(route.classifyAsrFailure('HTTP 403 {"error":{"code":"model_not_allowed"}}')).toBe('model-denied')
   expect(route.classifyAsrFailure('HTTP 403')).toBe('auth')
   expect(route.classifyAsrFailure('HTTP 400 Unsupported endpoint')).toBe('endpoint-missing')
 })
 it('sends once after release, never on swipe or late cancellation',async()=>{
   const finish=vi.fn()
   const press=()=>createVoiceHold(1,600,proxy,true,{stage:vi.fn(),seconds:vi.fn(),cancelling:vi.fn(),finish})
   const first=press();await first.start();first.release(600);first.release(600)
   await vi.waitFor(()=>expect(finish).toHaveBeenCalledTimes(1))
   expect(finish.mock.calls[0][0]).toEqual({text:'这道题怎么做',seconds:2})
   const swipe=press();await swipe.start();swipe.release(430)
   expect(service.recordCancel).toHaveBeenCalledTimes(1)
   const late=press();await late.start();late.release(600);late.cancel()
   await new Promise(resolve=>setTimeout(resolve,30))
   expect(finish.mock.calls.map(a=>a[0]?.text||null)).toEqual(['这道题怎么做',null,null])
   expect(service.transcribe).not.toHaveBeenCalled()
 })
 it('chooses local speech output on the relay without probing unsupported TTS models',async()=>{
   const signal=new AbortController().signal
   await route.speakVoice(proxy,'你好',signal)
   expect(say).toHaveBeenCalledWith('你好',signal)
   expect(service.speakHttp).not.toHaveBeenCalled()
   expect(service.addListener).not.toHaveBeenCalled()
 })
 it('does not upload or retry an empty or failed offline result',async()=>{
   vi.mocked(service.transcribeLocal).mockResolvedValueOnce({text:' '})
   await expect(route.transcribeVoiceAuto(proxy,'silence')).rejects.toThrow(/没听清/)
   expect(service.transcribe).not.toHaveBeenCalled()
 })
})
