import {describe,it,expect,beforeEach,vi} from 'vitest'
import {asrModelCandidates,shouldTryCloudAsr,transcribeVoiceAuto,voiceSelfTestParams} from '../../src/lib/voiceSpeech'
import {glmFlash} from '../../src/lib/modelApi'
import {readFileSync} from 'node:fs'
const {transcribe,local}=vi.hoisted(()=>({transcribe:vi.fn(async(_p:unknown)=>({text:'智谱转写'})),local:vi.fn(async()=>({text:'本机长录音'}))}))
vi.mock('../../src/lib/tutor',()=>({android:true,cloudVoice:()=>null,service:{transcribe,transcribeLocal:local}}))
const store=new Map<string,string>()
beforeEach(()=>{
  store.clear();vi.clearAllMocks()
  vi.stubGlobal('localStorage',{getItem:(key:string)=>store.get(key)||null,setItem:(k:string,v:string)=>store.set(k,v)})
})
describe('智谱官方 ASR',()=>{
 it('只匹配官方地址，默认和自检一致',async()=>{
  expect(asrModelCandidates(glmFlash.api)[0]).toBe('glm-asr-2512')
  expect(asrModelCandidates(glmFlash.api+'/chat/completions')[0]).toBe('glm-asr-2512')
  expect(asrModelCandidates('https://open.bigmodel.cn.bad.example/api/paas/v4')).not.toContain('glm-asr-2512')
  const p=voiceSelfTestParams(glmFlash)
  expect(p.url).toBe('https://open.bigmodel.cn/api/paas/v4/audio/transcriptions')
  expect(p.asrModel).toBe('glm-asr-2512')
  await expect(transcribeVoiceAuto(glmFlash,'wav')).resolves.toBe('智谱转写')
  const {skipCloud:_skip,...route}=p
  expect(transcribe).toHaveBeenCalledWith({...route,wav:'wav'})
 })
 it('升级前的失败缓存不能阻断官方模型首次尝试，新失败缓存仍然生效',async()=>{
  store.set('zhidu.voice.routes.v1',JSON.stringify({[glmFlash.api]:{asrOk:false,asrModel:'whisper-1',asrCheckedAt:Date.now(),offlineAt:Date.now()}}))
  expect(shouldTryCloudAsr(glmFlash)).toBe(true)
  transcribe.mockRejectedValueOnce(Error('HTTP 404 Not Found'))
  await expect(transcribeVoiceAuto(glmFlash,'sample')).rejects.toThrow()
  expect(shouldTryCloudAsr(glmFlash)).toBe(false)
  expect(transcribe).toHaveBeenCalledTimes(1)
 })
 it('三十秒内走云端，超限改本机，不截断录音',async()=>{
  const wav=(n:number)=>Buffer.alloc(44+n*32000).toString('base64')
  await transcribeVoiceAuto(glmFlash,wav(30))
  await expect(transcribeVoiceAuto(glmFlash,wav(31))).resolves.toBe('本机长录音')
  expect(transcribe).toHaveBeenCalledTimes(1)
  expect(local).toHaveBeenCalledOnce()
 })
 it('按智谱的非流式协议构造请求',()=>{
  expect(readFileSync('android/app/src/main/java/com/henanzsb/sprint120/StudyServices.java','utf8')).toMatch(/"glm-asr-2512"[\s\S]{0,150}"stream","false"/)
 })
})
