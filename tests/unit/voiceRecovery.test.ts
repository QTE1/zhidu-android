import { beforeEach, describe, expect, it, vi } from 'vitest'
const bridge = vi.hoisted(() => ({
  transcribe: vi.fn(), speakHttp: vi.fn(), stopHttp: vi.fn(async () => {}),
  ttsBegin: vi.fn(), ttsEnd: vi.fn(), ttsAbort: vi.fn(async () => {}),
  addListener: vi.fn(), say: vi.fn(async () => {}),
}))
vi.mock('../../src/lib/tutor', () => ({
  android: true, service: bridge,
  cloudVoice: (p: {api:string}) => p.api.includes('deepseek.com')
    ? {asr:p.api+'/tools/asr',tts:p.api+'/tools/tts',keyUrl:p.api} : null,
}))
vi.mock('../../src/lib/readAloud', () => ({say:bridge.say}))
import {CloudTtsSession,HttpTtsSession,shouldTryCloudAsr,transcribeVoiceAuto,AsrUnavailableError} from '../../src/lib/voiceSpeech'
const deep = {api:'https://api.deepseek.com/v1',model:'deepseek-chat'}
const profile = {api:'https://test.example/v1',model:'test'}
const events = new Map<string,(payload:{id:string;playedLines?:number;playedFrames?:number;skipped?:number;error?:string})=>void>()
beforeEach(() => {
  vi.clearAllMocks()
  const store = new Map<string,string>()
  vi.stubGlobal('localStorage', {getItem:(k:string)=>store.get(k),setItem:(k:string,v:string)=>store.set(k,v)})
  events.clear()
  bridge.addListener.mockImplementation(async (name, fn) => {
    events.set(name,fn)
    return {remove:async()=>events.delete(name)}
  })
})
describe('voice recovery', () => {
  it('uses system recognition after an unsupported DeepSeek speech endpoint', async () => {
    bridge.transcribe.mockRejectedValueOnce(Error('端点不存在（HTTP 404）'))
    await expect(transcribeVoiceAuto(deep,'mock')).rejects.toBeInstanceOf(AsrUnavailableError)
    expect(shouldTryCloudAsr(deep)).toBe(false)
    await expect(transcribeVoiceAuto(deep,'mock')).rejects.toBeInstanceOf(AsrUnavailableError)
    expect(bridge.transcribe).toHaveBeenCalledTimes(1)
    expect(shouldTryCloudAsr(profile)).toBe(true)
  })
  it('retains ASR after network errors or silence, and skips non-compatible API paths', async () => {
    bridge.transcribe.mockRejectedValueOnce(Error('HTTP 503')).mockResolvedValueOnce({text:''})
    await expect(transcribeVoiceAuto(deep,'mock')).rejects.toThrow('503')
    await expect(transcribeVoiceAuto(deep,'mock')).rejects.toThrow('没听清')
    expect(shouldTryCloudAsr(deep)).toBe(true)
    expect(shouldTryCloudAsr({...profile,protocol:'anthropic'})).toBe(false)
    expect(shouldTryCloudAsr({...profile,protocol:'gemini'})).toBe(false)
  })
  it('reads the failed sentence and remainder on device after partial HTTP playback',async()=>{
    bridge.speakHttp.mockImplementationOnce(async ({id})=>{
      events.get('httpTtsDone')?.({id})
      return {started:true}
    }).mockRejectedValueOnce(Error('HTTP 404'))
    const s=new HttpTtsSession(profile,new AbortController().signal)
    await s.open()
    s.feed('第一句。');s.feed('第二句。');s.feed('第三句。')
    expect((await s.finish()).played).toBe(true)
    expect(bridge.say.mock.calls.map(c=>Array.from(c)[0])).toEqual(['第二句。','第三句。'])
    expect(events.size).toBe(0)
  })
  it('aborts only its own in-flight HTTP playback',async()=>{
    bridge.speakHttp.mockResolvedValue({started:true})
    const s=new HttpTtsSession(profile,new AbortController().signal)
    await s.open();s.feed('测试。')
    await vi.waitFor(()=>expect(bridge.speakHttp).toHaveBeenCalled())
    await s.abort();await s.finish()
    expect(bridge.stopHttp).toHaveBeenCalledWith({id:bridge.speakHttp.mock.calls[0][0].id})
    expect(events.size).toBe(0)
  })
  it('cleans up a late listener without opening an aborted PCM session',async()=>{
    const c=new AbortController()
    const s=new CloudTtsSession({asr:'',tts:'',keyUrl:''},c.signal)
    const opened=s.open()
    c.abort()
    await expect(opened).rejects.toThrow('已暂停')
    expect(events.size).toBe(0)
    expect(bridge.ttsBegin).not.toHaveBeenCalled()
  })
  it('ends playback when the native end call rejects instead of wedging the next turn', async()=>{
    bridge.ttsBegin.mockResolvedValueOnce({started:true})
    bridge.ttsEnd.mockRejectedValueOnce(Error('通道断开'))
    const s=new CloudTtsSession({asr:'',tts:'',keyUrl:''},new AbortController().signal)
    await s.open()
    await expect(s.finish()).rejects.toThrow('通道断开')
    expect(events.size).toBe(0)
  })
  it('preserves the played prefix on a partial cloud error for local fallback', async()=>{
    bridge.ttsBegin.mockResolvedValueOnce({started:true})
    bridge.ttsEnd.mockImplementationOnce(async({id})=>{
      events.get('ttsSessionDone')?.({id,playedLines:2,playedFrames:32000,skipped:1,error:'API error'})
    })
    const s=new CloudTtsSession({asr:'',tts:'',keyUrl:''},new AbortController().signal)
    await s.open()
    expect(await s.finish()).toEqual({played:true,playedLines:2,skipped:1})
  })
})
