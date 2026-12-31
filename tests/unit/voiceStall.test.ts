import {beforeEach,afterEach,vi,it,expect} from 'vitest'
const api=vi.hoisted(()=>({
  listen:vi.fn(),stopListening:vi.fn(async (_: {id:string})=>{}),addListener:vi.fn(),
  removed:vi.fn(async()=>{}),
}))
vi.mock('../../src/lib/tutor',()=>({android:true,service:api}))
import {hear} from '../../src/lib/liveAudio'
import {classifyAsrFailure} from '../../src/lib/voiceSpeech'
let emit:(e:{type:string,id:string,text:string})=>void
beforeEach(()=>{
  vi.useFakeTimers()
  vi.clearAllMocks()
  api.addListener.mockImplementation(async (_name,cb)=>{emit=cb;return {remove:api.removed}})
  api.listen.mockImplementation(()=>new Promise(()=>{}))
})
afterEach(()=>vi.useRealTimers())
it('distinguishes endpoint, input and other gateway errors in Android messages',()=>{
  expect(classifyAsrFailure('语音识别失败（HTTP 400，Unsupported endpoint）')).toBe('endpoint-missing')
  expect(classifyAsrFailure('语音识别失败（HTTP 400，参数错误）')).toBe('transient')
  expect(classifyAsrFailure('语音识别失败（HTTP 400，audio too short）')).toBe('bad-audio')
  expect(classifyAsrFailure('语音识别失败（HTTP 400，未检测到语音）')).toBe('bad-audio')
})
it('times out only its own inactive request and renews on its own progress',async()=>{
  const c=new AbortController()
  const p=hear(c.signal,vi.fn(),vi.fn())
  const failure=expect(p).rejects.toThrow('超时')
  await vi.advanceTimersByTimeAsync(40000)
  const {id}=api.listen.mock.calls[0][0]
  emit({type:'partial',id,text:'正在继续'})
  await vi.advanceTimersByTimeAsync(40000)
  expect(api.stopListening).not.toHaveBeenCalled()
  emit({type:'partial',id:'wrong-id',text:'其他录音'})
  await vi.advanceTimersByTimeAsync(5000)
  await failure
  expect(api.stopListening).toHaveBeenCalledExactlyOnceWith({id})
  expect(api.removed).toHaveBeenCalledTimes(1)
  expect(vi.getTimerCount()).toBe(0)
})
it('cancels immediately even if the native result is stuck, and never stops twice',async()=>{
  const c=new AbortController()
  const p=hear(c.signal,vi.fn(),vi.fn())
  await vi.advanceTimersByTimeAsync(10)
  c.abort()
  await expect(p).rejects.toThrow('已暂停')
  await vi.advanceTimersByTimeAsync(90000)
  expect(api.stopListening).toHaveBeenCalledTimes(1)
  expect(api.removed).toHaveBeenCalledTimes(1)
  expect(vi.getTimerCount()).toBe(0)
})