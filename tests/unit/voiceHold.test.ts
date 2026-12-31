import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createVoiceHold } from '../../src/lib/voiceHold'

const bridge = vi.hoisted(() => ({
  recordStart: vi.fn(), recordStop: vi.fn(), recordCancel: vi.fn(),
  listen: vi.fn(), stopListening: vi.fn(), addListener: vi.fn(),
}))
const transcribe = vi.hoisted(() => vi.fn())
vi.mock('../../src/lib/tutor', () => ({ service: bridge }))
vi.mock('../../src/lib/voiceSpeech', () => ({
  useOfflineVoice: () => false,
  preferOfflineVoice: vi.fn(),
  transcribeVoiceAuto: transcribe,
  isAsrUnavailable: (e: Error) => e.name === 'AsrUnavailableError',
  classifyAsrFailure: () => 'transient',
}))

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (e: Error) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}
const profile = { api: 'https://example.com/v1', model: 'test' }
const handle = { remove: vi.fn().mockResolvedValue(undefined) }
function begin(cloud = true) {
  const events = { stage: vi.fn(), seconds: vi.fn(), cancelling: vi.fn(), finish: vi.fn() }
  const hold = createVoiceHold(8, 500, profile, cloud, events)
  return { hold, events, started: hold.start() }
}

describe('问老师按住说话', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    bridge.recordStart.mockResolvedValue({ started: true })
    bridge.recordStop.mockResolvedValue({ ms: 2200, bytes: 70400, wav: 'wav' })
    bridge.recordCancel.mockResolvedValue(undefined)
    bridge.stopListening.mockResolvedValue(undefined)
    bridge.addListener.mockResolvedValue(handle)
    transcribe.mockResolvedValue('请讲定积分')
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('only sends once and targets the same recording when capture is lost after release', async () => {
    const { hold, events, started } = begin()
    await started
    hold.move(400)
    hold.move(500)
    hold.release(500)
    hold.lostCapture()
    hold.release(500)
    await vi.advanceTimersByTimeAsync(0)
    const { id } = bridge.recordStart.mock.calls[0][0]
    expect(id).toBeTruthy()
    expect(bridge.recordStop).toHaveBeenCalledWith({ id })
    expect(bridge.recordStop).toHaveBeenCalledTimes(1)
    expect(events.finish).toHaveBeenCalledExactlyOnceWith({ text: '请讲定积分', seconds: 2 }, undefined)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('cancels an upward release even if the final move event was dropped', async () => {
    const { hold, events, started } = begin()
    await started
    hold.release(430)
    expect(bridge.recordCancel).toHaveBeenCalledWith({ id: bridge.recordStart.mock.calls[0][0].id })
    expect(transcribe).not.toHaveBeenCalled()
    expect(events.finish).toHaveBeenCalledExactlyOnceWith(null, undefined)
  })

  it('cleans up only the old mic if permission was granted after release', async () => {
    const pending = deferred<{ started: boolean }>()
    bridge.recordStart.mockReturnValueOnce(pending.promise)
    const old = begin()
    old.hold.release(500)
    const next = begin()
    await next.started
    pending.resolve({ started: true })
    await old.started
    expect(bridge.recordCancel.mock.calls.every(([p]) => p.id === bridge.recordStart.mock.calls[0][0].id)).toBe(true)
    expect(bridge.recordStop).not.toHaveBeenCalled()
    expect(old.events.finish).toHaveBeenCalledExactlyOnceWith(null, expect.stringContaining('太短'))
    next.hold.lostCapture()
    expect(next.events.finish).toHaveBeenCalledExactlyOnceWith(null, undefined)
  })

  it('does not send a late cloud result after leaving the chat', async () => {
    const pending = deferred<string>()
    transcribe.mockReturnValueOnce(pending.promise)
    const { hold, events, started } = begin()
    await started
    hold.release(500)
    await vi.advanceTimersByTimeAsync(0)
    expect(transcribe).toHaveBeenCalledTimes(1)
    hold.cancel()
    pending.resolve('过期结果')
    await vi.advanceTimersByTimeAsync(0)
    expect(events.finish).toHaveBeenCalledExactlyOnceWith(null, undefined)
  })

  it('does not retry or send an empty result if the endpoint has no speech support', async () => {
    transcribe.mockRejectedValueOnce(Object.assign(Error('404'), { name: 'AsrUnavailableError' }))
    const { hold, events, started } = begin()
    await started
    hold.release(500)
    await vi.advanceTimersByTimeAsync(1500)
    expect(transcribe).toHaveBeenCalledTimes(1)
    expect(events.finish).toHaveBeenCalledExactlyOnceWith(null, expect.stringContaining('手机语音识别'))
  })

  it('never starts system recognition if release occurs during listener setup', async () => {
    const pending = deferred<typeof handle>()
    bridge.addListener.mockReturnValueOnce(pending.promise)
    const { hold, events, started } = begin(false)
    hold.release(500)
    pending.resolve(handle)
    await started
    expect(bridge.listen).not.toHaveBeenCalled()
    expect(handle.remove).toHaveBeenCalledTimes(1)
    expect(events.finish).toHaveBeenCalledExactlyOnceWith(null, expect.stringContaining('太短'))
  })

  it.each([true, false])('holds a system final until the user releases (cancel = %s)', async cancel => {
    bridge.listen.mockResolvedValueOnce({ text: '先换元' })
    const { hold, events, started } = begin(false)
    await started
    expect(events.finish).not.toHaveBeenCalled()
    expect(events.stage).toHaveBeenLastCalledWith('captured')
    hold.release(cancel ? 410 : 500)
    expect(events.finish).toHaveBeenCalledExactlyOnceWith(cancel ? null : { text: '先换元', seconds: 1 }, undefined)
    expect(handle.remove).toHaveBeenCalledTimes(1)
  })

  it('waits for the finalized transcript and excludes the native recognition delay from duration', async () => {
    const pending = deferred<{ text: string }>()
    bridge.listen.mockReturnValueOnce(pending.promise)
    const { hold, events, started } = begin(false)
    await vi.advanceTimersByTimeAsync(0)
    const { id } = bridge.listen.mock.calls[0][0]
    bridge.addListener.mock.calls[0][1]({ id, type: 'ready' })
    await vi.advanceTimersByTimeAsync(2000)
    hold.release(500)
    hold.lostCapture()
    expect(bridge.stopListening).toHaveBeenCalledExactlyOnceWith({ id, finalize: true })
    await vi.advanceTimersByTimeAsync(1800)
    pending.resolve({ text: '能再讲一遍吗' })
    await started
    expect(events.finish).toHaveBeenCalledExactlyOnceWith({ text: '能再讲一遍吗', seconds: 2 }, undefined)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('recovers from a missing native finalize reply and ignores late partial text', async () => {
    const pending = deferred<{ text: string }>()
    bridge.listen.mockReturnValueOnce(pending.promise)
    const { hold, events, started } = begin(false)
    await vi.advanceTimersByTimeAsync(0)
    const { id } = bridge.listen.mock.calls[0][0]
    bridge.addListener.mock.calls[0][1]({ id, type: 'partial', text: '中间结果' })
    hold.release(500)
    await vi.advanceTimersByTimeAsync(5100)
    expect(bridge.stopListening).toHaveBeenLastCalledWith({ id, finalize: false })
    pending.reject(Error('没有听清'))
    await started
    expect(events.finish).toHaveBeenCalledExactlyOnceWith(null, expect.stringContaining('超时'))
    expect(vi.getTimerCount()).toBe(0)
  })
})
