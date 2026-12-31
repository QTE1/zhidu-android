import { beforeEach, describe, expect, it, vi } from 'vitest'

const transcribeMock = vi.fn()
const speakHttpMock = vi.fn()

vi.mock('../../src/lib/tutor', () => ({
  android: true,
  cloudVoice: (p: { api: string }) => (p.api.includes('api.deepseek.com') ? { asr: 'https://api.deepseek.com/v1/tools/asr', tts: 'https://api.deepseek.com/v1/tools/tts', keyUrl: p.api } : null),
  speech: vi.fn().mockResolvedValue(undefined),
  service: {
    transcribe: (...args: unknown[]) => transcribeMock(...args),
    speakHttp: (...args: unknown[]) => speakHttpMock(...args),
    addListener: vi.fn().mockResolvedValue({ remove: () => Promise.resolve() }),
    stopHttp: vi.fn().mockResolvedValue(undefined),
    stopSpeakCloud: vi.fn().mockResolvedValue(undefined),
    ttsAbort: vi.fn().mockResolvedValue(undefined),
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

import { HttpTtsSession, isAsrUnavailable, transcribeVoiceAuto } from '../../src/lib/voiceSpeech'

const profile = { api: 'https://ark.example.com/api/v3', model: 'deepseek-v4-1-flash-1017' }

describe('voiceSpeech runtime routing (mocked native bridge)', () => {
  beforeEach(() => { memStore.clear(); transcribeMock.mockReset(); speakHttpMock.mockReset() })

  it('uses the active chat endpoint and key to transcribe WAV and caches the working ASR model', async () => {
    transcribeMock.mockResolvedValue({ text: '极限等于三' })
    const first = await transcribeVoiceAuto(profile, 'd2F2MQ==')
    expect(first).toBe('极限等于三')
    expect(transcribeMock).toHaveBeenCalledTimes(1)
    const req = transcribeMock.mock.calls[0][0] as { url: string; keyUrl: string; asrModel: string }
    expect(req.url).toBe('https://ark.example.com/api/v3/audio/transcriptions')
    expect(req.keyUrl).toBe('https://ark.example.com/api/v3/chat/completions')
    expect(req.asrModel).toBe('whisper-1')

    transcribeMock.mockClear()
    transcribeMock.mockResolvedValue({ text: '第二句' })
    expect(await transcribeVoiceAuto(profile, 'd2F2Mg==')).toBe('第二句')
    expect(transcribeMock).toHaveBeenCalledTimes(1)
    expect((transcribeMock.mock.calls[0][0] as { asrModel: string }).asrModel).toBe('whisper-1')
  })

  it('switches to the next candidate model when the first model is rejected as unknown', async () => {
    transcribeMock.mockImplementation((req: { asrModel: string }) => {
      if (req.asrModel === 'whisper-1') return Promise.reject(Error('语音识别失败（HTTP 404，Model whisper-1 does not exist）'))
      return Promise.resolve({ text: '换模型成功' })
    })
    expect(await transcribeVoiceAuto(profile, 'd2F2')).toBe('换模型成功')
    expect(transcribeMock.mock.calls[1][0].asrModel).toBe('FunAudioLLM/SenseVoiceSmall')
  })

  it('marks endpoint-level 404 as unavailable once and never retries HTTP requests afterwards', async () => {
    transcribeMock.mockRejectedValue(Error('语音识别端点不存在（HTTP 404）：Not Found'))
    await expect(transcribeVoiceAuto(profile, 'd2F2')).rejects.toSatisfy((e) => isAsrUnavailable(e))
    expect(transcribeMock).toHaveBeenCalledTimes(1)
    transcribeMock.mockClear()
    await expect(transcribeVoiceAuto(profile, 'd2F2')).rejects.toSatisfy((e) => isAsrUnavailable(e))
    expect(transcribeMock).not.toHaveBeenCalled()
  })

  it('HttpTtsSession returns played:false when endpoint has no /audio/speech so caller reads locally', async () => {
    const ctrl = new AbortController()
    const sess = new HttpTtsSession(profile, ctrl.signal)
    await sess.open()
    speakHttpMock.mockRejectedValue(Error('HTTP 404：Not Found'))
    sess.feed('同学们好')
    const res = await sess.finish()
    expect(res.played).toBe(false)
  })
})
