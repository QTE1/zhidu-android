import type { Profile } from './modelApi'
import { service } from './tutor'
import { classifyAsrFailure, isAsrUnavailable, preferOfflineVoice, transcribeVoiceAuto, useOfflineVoice } from './voiceSpeech'

type HoldStage = 'starting' | 'recording' | 'captured' | 'transcribing'
type HoldEvents = {
  stage: (stage: HoldStage) => void
  seconds: (seconds: number) => void
  cancelling: (cancel: boolean) => void
  finish: (result: { text: string; seconds: number } | null, error?: string) => void
}
const tooShort = '录音时间太短，请按住麦克风，等开始录音后说完一句再松开。'
const unclear = '没听清，请再按住说一次。'
const message = (e: unknown) => e instanceof Error ? e.message : '语音识别失败，请重试。'

/** One gesture owns one native request, including while awaiting permission or transcription. */
export function createVoiceHold(pointerId: number, startY: number, profile: Profile, cloud: boolean, events: HoldEvents) {
  const id = 'hold-' + Date.now() + '-' + Math.random().toString(36).slice(2)
  let finished = false, released = false, cancelling = false
  let micPending = false, recording = false
  let startedAt = Date.now(), endedAt = 0
  let partial = '', finalText = ''
  let listener: { remove: () => Promise<void> } | null = null
  let interval: ReturnType<typeof setInterval> | undefined
  let timeout: ReturnType<typeof setTimeout> | undefined

  function limit(ms: number, error: string) {
    clearTimeout(timeout)
    timeout = setTimeout(() => cancel(error), ms)
  }
  function finish(result: { text: string; seconds: number } | null, error?: string) {
    if (finished) return
    finished = true
    clearInterval(interval)
    clearTimeout(timeout)
    if (listener) void listener.remove().catch(() => {})
    events.finish(result, error)
  }
  function cancel(error?: string) {
    if (finished) return
    if (micPending) {
      const stop = cloud ? service.recordCancel({ id }) : service.stopListening({ id, finalize: false })
      void stop.catch(() => {})
    }
    finish(null, error)
  }
  function ready() {
    if (finished || recording || released) return
    recording = true
    startedAt = Date.now()
    events.stage('recording')
    const max = cloud ? 60 : 120
    interval = setInterval(() => events.seconds(Math.min(max, Math.floor((Date.now() - startedAt) / 1000))), 250)
    // The recorder caps the audio itself. Never upload on a timeout without a release.
    limit((max + 10) * 1000, '录音已超时，请重新按住说话。')
  }
  function sendSystemResult() {
    const seconds = Math.max(1, Math.round((endedAt - startedAt) / 1000))
    finish({ text: finalText, seconds })
  }
  async function startSystem() {
    const handle = await service.addListener('speechSignal', ev => {
      if (finished || ev.id !== id || finalText) return
      if (ev.type === 'ready' || ev.type === 'start' || ev.type === 'partial') ready()
      if (ev.type === 'partial' && ev.text.trim()) partial = ev.text.trim()
    }).catch(() => null)
    if (finished) {
      if (handle) void handle.remove().catch(() => {})
      return
    }
    listener = handle
    micPending = true
    if (!handle) ready()
    try {
      const result = await service.listen({ id })
      finalText = result.text?.trim() || partial
    } catch (e) {
      if (!finished && /错误(?:码)?\s*5\b|ERROR_CLIENT/i.test(message(e))) {
        preferOfflineVoice(profile)
        return finish(null, '系统识别返回错误 5，已切换到本机中文识别。请重新按住说话。')
      }
      if (!partial || !/没听清|没有听清/.test(message(e))) throw e
      finalText = partial
    } finally {
      micPending = false
    }
    if (finished) return
    if (!finalText) return finish(null, unclear)
    endedAt ||= Date.now()
    if (released) return sendSystemResult()
    // Android may return a final result at the first pause. The finger still controls send/cancel.
    clearInterval(interval)
    limit(30000, '等待松开超时，请重新按住说话。')
    events.stage('captured')
  }
  async function start() {
    events.stage('starting')
    limit(15000, '麦克风启动超时，请检查权限后再试。')
    try {
      if (!cloud) return await startSystem()
      micPending = true
      const res = await service.recordStart({ mode: 'message', id })
      if (finished) {
        if (res.started) void service.recordCancel({ id }).catch(() => {})
        return
      }
      if (!res.started) throw Error('麦克风启动失败，请再试一次。')
      ready()
    } catch (e) {
      cancel(message(e))
    }
  }
  async function transcribe() {
    try {
      const res = await service.recordStop({ id })
      micPending = false
      if (finished) return
      if (res.ms < 450 || res.bytes < 1200) return finish(null, tooShort)
      let text: string
      try {
        text = await transcribeVoiceAuto(profile, res.wav)
      } catch (e) {
        if (finished || useOfflineVoice(profile) || isAsrUnavailable(e) || /没听清|没有听清/.test(message(e)) ||
          !['rate-limit', 'transient'].includes(classifyAsrFailure(message(e)))) throw e
        await new Promise(resolve => setTimeout(resolve, 1000))
        if (finished) return
        text = await transcribeVoiceAuto(profile, res.wav)
      }
      if (!text.trim()) return finish(null, unclear)
      finish({ text: text.trim(), seconds: Math.max(1, Math.round(res.ms / 1000)) })
    } catch (e) {
      cancel(isAsrUnavailable(e)
        ? '当前接口无法转写这段录音，请再按住一次，改用手机语音识别。'
        : message(e))
    }
  }
  function move(y: number) {
    if (finished || released) return
    const next = startY - y > 56
    if (next !== cancelling) {
      cancelling = next
      events.cancelling(next)
    }
  }
  function release(y: number) {
    if (finished || released) return
    move(y)
    released = true
    if (cancelling) return cancel()
    if (finalText) return sendSystemResult()
    if (!micPending || (cloud && !recording)) return cancel(tooShort)
    clearInterval(interval)
    endedAt = Date.now()
    events.stage('transcribing')
    if (cloud) {
      limit(50000, '语音识别超时，请检查网络后重试。')
      void transcribe()
    } else {
      limit(5000, '手机语音识别超时，请再按住说一次。')
      void service.stopListening({ id, finalize: true }).catch(e => cancel(message(e)))
    }
  }
  return { pointerId, start, move, release, cancel, lostCapture: () => { if (!released) cancel() } }
}
