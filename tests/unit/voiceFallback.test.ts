import { beforeEach, describe, expect, it, vi } from 'vitest'

const transcribeMock = vi.fn()
const recordStartMock = vi.fn()
const recordStopMock = vi.fn()
const listenMock = vi.fn()

vi.mock('../../src/lib/tutor', () => ({
  android: true,
  cloudVoice: () => null,
  speech: vi.fn().mockResolvedValue(undefined),
  service: {
    transcribe: (...a: unknown[]) => transcribeMock(...a),
    recordStart: (...a: unknown[]) => recordStartMock(...a),
    recordStop: (...a: unknown[]) => recordStopMock(...a),
    recordCancel: vi.fn().mockResolvedValue(undefined),
    callStop: vi.fn().mockResolvedValue(undefined),
    listen: (...a: unknown[]) => listenMock(...a),
    stopListening: vi.fn().mockResolvedValue(undefined),
    addListener: vi.fn().mockResolvedValue({ remove: () => Promise.resolve() }),
    speakHttp: vi.fn().mockResolvedValue({ started: true }),
    stopHttp: vi.fn().mockResolvedValue(undefined),
    ttsAbort: vi.fn().mockResolvedValue(undefined),
    stopSpeakCloud: vi.fn().mockResolvedValue(undefined),
  },
}))
vi.mock('../../src/lib/readAloud', () => ({ say: vi.fn().mockResolvedValue(undefined) }))

const memStore = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => (memStore.has(k) ? memStore.get(k)! : null),
  setItem: (k: string, v: string) => { memStore.set(k, String(v)) },
  removeItem: (k: string) => { memStore.delete(k) },
  clear: () => { memStore.clear() },
})

import { isAsrUnavailable, shouldTryCloudAsr, transcribeVoiceAuto, voiceSelfTestParams, buildVoiceSelfTestReport, selfTestHint, selfTestCloudDenied } from '../../src/lib/voiceSpeech'
import { createVoiceHold } from '../../src/lib/voiceHold'

const profile = { api: 'https://api.zhongzhuan.chat/v1', model: 'deepseek-v4-flash' }
const flush = () => new Promise((r) => setTimeout(r, 25))
const unsupported = '语音识别失败（HTTP 400，Unsupported endpoint: /v1/audio/transcriptions）'

describe('3.16.4 unsupported-endpoint seamless system fallback', () => {
  beforeEach(() => {
    memStore.clear()
    transcribeMock.mockReset(); recordStartMock.mockReset(); recordStopMock.mockReset(); listenMock.mockReset()
  })

  it('400 unsupported endpoint marks the route unavailable so the next press goes straight to on-device recognition', async () => {
    expect(shouldTryCloudAsr(profile)).toBe(true)
    transcribeMock.mockRejectedValue(Error(unsupported))
    await expect(transcribeVoiceAuto(profile, 'd2F2')).rejects.toSatisfy((e) => isAsrUnavailable(e))
    // Negative cache written: no success model cached, and cloud ASR is no longer attempted first.
    const cache = JSON.parse(memStore.get('zhidu.voice.routes.v1') || '{}')
    const entry = Object.values(cache)[0] as { asrOk?: boolean; asrModel?: string }
    expect(entry.asrOk).toBe(false)
    expect(entry.asrModel).toBeUndefined()
    expect(shouldTryCloudAsr(profile)).toBe(false)
  })

  it('a cloud hold-to-talk press that hits an unsupported endpoint hands over to system dictation instead of dead-ending', async () => {
    recordStartMock.mockResolvedValue({ started: true })
    recordStopMock.mockResolvedValue({ wav: 'd2F2', ms: 4000, bytes: 64000 })
    transcribeMock.mockRejectedValue(Error(unsupported))
    const finish = vi.fn()
    const press = createVoiceHold(1, 600, profile, true, {
      stage: vi.fn(), seconds: vi.fn(), cancelling: vi.fn(), finish,
    })
    void press.start()
    await flush()
    press.release(600)
    await flush()
    expect(finish).toHaveBeenCalledTimes(1)
    const [result, error] = finish.mock.calls[0]
    expect(result).toBeNull()
    // The error is the explicit hand-over cue Tutor maps to an immediate system re-listen, not "没听清".
    expect(String(error)).toMatch(/改用手机语音识别/)
    expect(String(error)).not.toMatch(/没听清/)
    expect(shouldTryCloudAsr(profile)).toBe(false)
  })

  it('once on-device mode is selected, a press completes a send through system recognition', async () => {
    listenMock.mockResolvedValue({ text: '我听不懂，能再讲一遍吗' })
    const finish = vi.fn()
    const press = createVoiceHold(2, 600, profile, false, {
      stage: vi.fn(), seconds: vi.fn(), cancelling: vi.fn(), finish,
    })
    void press.start()
    await flush()
    press.release(600)
    await flush()
    expect(finish).toHaveBeenCalledTimes(1)
    const [result, error] = finish.mock.calls[0]
    expect(error).toBeUndefined()
    expect(result.text).toBe('我听不懂，能再讲一遍吗')
    expect(listenMock).toHaveBeenCalledTimes(1)
    expect(transcribeMock).not.toHaveBeenCalled()
  })

  it('self-diagnostic parameters reuse the active chat endpoint and a concrete ASR model for a proxy', () => {
    const params = voiceSelfTestParams(profile)
    expect(params.url).toBe('https://api.zhongzhuan.chat/v1/audio/transcriptions')
    expect(params.keyUrl).toContain('zhongzhuan.chat')
    expect(params.asrModel).toBe('whisper-1')
    expect(params.skipCloud).toBe(false)
  })

  it('on-device recognition active -> self-diagnostic passes skipCloud so no cloud request is made', () => {
    memStore.set('zhidu.voice.routes.v1', JSON.stringify({ 'https://api.zhongzhuan.chat/v1': { offlineAt: Date.now() } }))
    expect(voiceSelfTestParams(profile).skipCloud).toBe(true)
  })
})

describe('3.16.6 self-diagnostic report: one-click copy with original codes', () => {
  const steps = [
    { step: 'permission', ok: true, detail: '系统 RECORD_AUDIO=已授予；Capacitor alias=granted', code: 0, ms: 3, raw: 'checkSelfPermission(RECORD_AUDIO)=PERMISSION_GRANTED(0); alias=granted' },
    { step: 'record', ok: true, detail: '录音2秒，采集 64000 字节', code: 0, ms: 2004, raw: 'bytes=64000' },
    { step: 'cloud', ok: false, detail: 'HTTP 400，端点不可用', code: 3, ms: 512, raw: 'HTTP 400\n{"error":{"message":"Unsupported endpoint: /v1/audio/transcriptions","code":"unsupported_endpoint"}}' },
    { step: 'recognizer', ok: false, detail: '识别服务可用=false；组件(0/0创建成功)：', code: 4, ms: 8, raw: 'isRecognitionAvailable=false; components=0; ' },
    { step: 'tts', ok: true, detail: 'TTS初始化=SUCCESS；引擎 2 个；已试播「语音自检」', code: 0, ms: 320, raw: 'initStatus=0; awaited=true; engines=2' },
  ]
  const meta = { appVersion: '3.16.6', device: 'Xiaomi 24117RK2CC', os: 'Android 15 (API 35)', endpoint: 'https://api.zhongzhuan.chat/v1/audio/transcriptions' }

  it('report carries app version, device, OS, active interface and each step PASS/FAIL + elapsed ms', () => {
    const text = buildVoiceSelfTestReport(steps, meta, 'chat · https://api.zhongzhuan.chat/v1')
    expect(text).toContain('应用版本: 3.16.6')
    expect(text).toContain('设备型号: Xiaomi 24117RK2CC')
    expect(text).toContain('系统版本: Android 15 (API 35)')
    expect(text).toContain('当前接口: chat · https://api.zhongzhuan.chat/v1')
    expect(text).toContain('①OS麦克风权限 PASS（码0，3ms）')
    expect(text).toContain('③云端转写 FAIL（码3，512ms）')
    expect(text).toContain('⑤系统朗读 PASS（码0，320ms）')
  })

  it('original error code/text is preserved verbatim, never translated away', () => {
    const text = buildVoiceSelfTestReport(steps, meta, 'chat')
    expect(text).toContain('原始: HTTP 400\n{"error":{"message":"Unsupported endpoint: /v1/audio/transcriptions","code":"unsupported_endpoint"}}')
    expect(text).toContain('原始: isRecognitionAvailable=false; components=0;')
  })

  it('a failed step gets an actionable hint without hiding its original code', () => {
    const text = buildVoiceSelfTestReport(steps, meta, 'chat')
    expect(text).toContain('建议: 当前接口未开放云端转写')
    expect(text).toContain('本机中文语音包')
    expect(text).toContain('建议: 系统识别组件不可用时，可用本机中文识别')
    // The hint line must coexist with the raw error, not replace it.
    expect(text.indexOf('原始: HTTP 400')).toBeGreaterThan(-1)
    expect(text.indexOf('建议: 当前接口未开放云端转写')).toBeGreaterThan(text.indexOf('原始: HTTP 400'))
    expect(selfTestHint('permission')).toMatch(/系统设置/)
  })

  it('missing meta/ms degrades gracefully instead of dropping the report', () => {
    const text = buildVoiceSelfTestReport([{ step: 'cloud', ok: false, detail: 'x', code: 3 }], undefined, '')
    expect(text).toContain('应用版本: 未知')
    expect(text).toContain('当前接口: 未知')
    expect(text).toContain('③云端转写 FAIL（码3，?ms）')
    expect(text).toContain('建议: ')
  })

  it('skipped cloud step (on-device recognition active) is reported as 跳过（不适用）, never PASS or FAIL', () => {
    const skipped = [
      { step: 'permission', ok: true, detail: '已授予', code: 0, ms: 3 },
      { step: 'cloud', ok: true, skipped: true, detail: '当前使用本机中文识别，不走云端转写（未发起请求）', code: 0, ms: 0, raw: 'skipCloud=true; 未请求 /audio/transcriptions' },
      { step: 'tts', ok: true, detail: 'TTS初始化=SUCCESS', code: 0, ms: 320 },
    ]
    const text = buildVoiceSelfTestReport(skipped, meta, 'chat')
    expect(text).toContain('③云端转写 跳过（不适用）（码0，0ms）')
    expect(text).not.toContain('③云端转写 PASS')
    expect(text).not.toContain('③云端转写 FAIL')
    expect(text).toContain('skipCloud=true; 未请求 /audio/transcriptions')
    expect(text).not.toContain('建议: 当前接口未开放云端转写')
    expect(text).toContain('①OS麦克风权限 PASS')
    expect(text).toContain('⑤系统朗读 PASS')
  })

  it('403 model_not_allowed cloud failure is recognised as actionable (voice pack or switch interface)', () => {
    const denied = { step: 'cloud', ok: false, detail: 'HTTP 403，当前接口不支持云端转写模型 whisper-1（model_not_allowed）：可下载并启用本机中文语音包改用本机中文识别，或在设置更换支持转写的接口', code: 3, ms: 547, raw: 'HTTP 403\n{"error":{"message":"Model not allowed","type":"model_not_allowed"}}' }
    expect(selfTestCloudDenied(denied)).toBe(true)
    expect(selfTestCloudDenied({ step: 'cloud', ok: false, detail: 'HTTP 400 端点不存在', code: 3 })).toBe(false)
    expect(selfTestCloudDenied({ step: 'cloud', ok: true, skipped: true, detail: '跳过', code: 0 })).toBe(false)
    const text = buildVoiceSelfTestReport([denied], meta, 'chat')
    expect(text).toContain('③云端转写 FAIL（码3，547ms）')
    expect(text).toContain('建议: 当前接口未开放云端转写')
    expect(text).toContain('Model not allowed')
  })
})
