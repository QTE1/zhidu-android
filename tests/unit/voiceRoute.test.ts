import { describe, expect, it } from 'vitest'
import { asrModelCandidates, classifyAsrFailure, openAiBaseUrl } from '../../src/lib/voiceSpeech'

describe('3.16.1 voice route auto-adaptation', () => {
  it('derives OpenAI-compatible base path from chat completions endpoints without a separate speech endpoint', () => {
    expect(openAiBaseUrl({ api: 'https://api.deepseek.com/v1', model: 'deepseek-chat' })).toBe('https://api.deepseek.com/v1')
    expect(openAiBaseUrl({ api: 'https://ark.cn-beijing.volces.com/api/v3/chat/completions', model: 'deepseek-v4-1-flash-1017' })).toBe('https://ark.cn-beijing.volces.com/api/v3')
    expect(openAiBaseUrl({ api: 'https://proxy.example.com/v1/chat/completions', model: 'deepseek-chat' })).toBe('https://proxy.example.com/v1')
    expect(openAiBaseUrl({ api: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'deepseek-v3' })).toBe('https://dashscope.aliyuncs.com/compatible-mode/v1')
  })

  it('distinguishes wrong ASR model ids from missing endpoints so probing never gets stuck', () => {
    expect(classifyAsrFailure('语音识别失败（HTTP 404，Model whisper-1 does not exist）')).toBe('model-not-found')
    expect(classifyAsrFailure('{"error":{"code":"model_not_found"}}')).toBe('model-not-found')
    expect(classifyAsrFailure('语音识别端点不存在（HTTP 404）：Not Found')).toBe('endpoint-missing')
    expect(classifyAsrFailure('语音识别鉴权失败（HTTP 401），当前密钥未开放该语音服务。')).toBe('auth')
    expect(classifyAsrFailure('语音识别额度不足（HTTP 402）')).toBe('quota')
    expect(classifyAsrFailure('语音识别请求太频繁（HTTP 429）')).toBe('rate-limit')
    expect(classifyAsrFailure('语音识别失败（HTTP 400，audio file is too short or silent）')).toBe('bad-audio')
    expect(classifyAsrFailure('语音识别请求超时（20s）')).toBe('transient')
  })

  it('orders candidate ASR models by provider without requiring user configuration', () => {
    expect(asrModelCandidates('https://api.siliconflow.cn/v1')[0]).toBe('FunAudioLLM/SenseVoiceSmall')
    expect(asrModelCandidates('https://api.openai.com/v1')[0]).toBe('gpt-4o-mini-transcribe')
    expect(asrModelCandidates('https://ark.cn-beijing.volces.com/api/v3')[0]).toBe('whisper-1')
  })
})
