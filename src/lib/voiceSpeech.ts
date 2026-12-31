import { android, service, speech, cloudVoice, type CloudVoice } from './tutor'
import { endpoint } from './modelApi'
import { say } from './readAloud'
import type { Profile } from './modelApi'
import { edgeTtsAvailable, speakEdgeLine } from './edgeTts'
import { EDGE_VOICE_DEFAULT } from './edgeVoice'

import { cleanSpeech } from './callSpeech'
export { cleanSpeech } from './callSpeech'

/** Raised when an endpoint is confirmed to have no cloud speech capability; callers fall back to on-device speech. */
export class AsrUnavailableError extends Error {
  constructor(message = '当前接口未提供云端语音识别') { super(message); this.name = 'AsrUnavailableError' }
}
export class TtsUnavailableError extends Error {
  constructor(message = '当前接口未提供云端语音朗读') { super(message); this.name = 'TtsUnavailableError' }
}

export function isAsrUnavailable(e: unknown) { return e instanceof AsrUnavailableError || (e instanceof Error && e.name === 'AsrUnavailableError') }

export type AsrFailureKind = 'model-not-found' | 'model-denied' | 'endpoint-missing' | 'auth' | 'quota' | 'bad-audio' | 'rate-limit' | 'transient'

/** Classify a server rejection so probing never confuses a wrong model id with a missing endpoint. */
export function classifyAsrFailure(message: string): AsrFailureKind {
  const m = message || ''
  if (/model[_ -]not[_ -]allowed/i.test(m)) return 'model-denied'
  if (/HTTP (401|403)|鉴权失败|密钥无效|无权访问/i.test(m)) return 'auth'
  if (/HTTP 402|额度不足|账户欠费/i.test(m)) return 'quota'
  if (/model_not_found|no such model|invalid_model|model.*(?:not found|does not exist|not exist|not supported|不支持|不存在)|模型.*(?:不存在|不支持|无效)/i.test(m)) return 'model-not-found'
  if (/HTTP (404|405)|端点不存在/i.test(m)) {
    return /model|模型/i.test(m) ? 'model-not-found' : 'endpoint-missing'
  }
  if (/HTTP 429|太频繁|rate.?limit/i.test(m)) return 'rate-limit'
  // Native errors always include the word 语音, including unrelated gateway errors.
  if (/unsupported[_ -]?(endpoint|route|path)|(?:endpoint|route|path).{0,50}(?:unsupported|not supported|not found)|不支持(?:该|此)?(?:端点|路径|接口)|(?:端点|接口)(?:未开放|不支持)/i.test(m)) return 'endpoint-missing'
  if (/音频(?:时长)?(?:太短|过短|为空)|没有声音|未检测到语音|no speech detected|(?:audio|recording|speech).{0,45}(?:too short|silent|silence|empty)|(?:empty|silent) audio/i.test(m)) return 'bad-audio'
  return 'transient'
}

/** OpenAI-compatible base path derived from the chat endpoint itself (no separate speech endpoint setting). */
export function openAiBaseUrl(p: Pick<Profile, 'api' | 'model' | 'protocol'>): string {
  try {
    const target = endpoint(p)
    if (target.protocol === 'gemini' || target.protocol === 'anthropic') return ''
    const u = new URL(target.url)
    u.search = ''; u.hash = ''
    let path = u.pathname.replace(/\/+$/, '')
    path = path.replace(/\/(chat\/completions|completions|responses)$/i, '')
    if (!path) path = '/v1'
    return u.origin + path
  } catch { return '' }
}

export function isGlmSpeech(api:string):boolean {
  try {
    const url=new URL(api)
    const path=url.pathname.replace(/\/+$/,'').replace(/\/chat\/completions$/i,'')
    return url.protocol==='https:' && !url.port && !url.username && !url.password &&
      (url.hostname==='open.bigmodel.cn'||url.hostname==='api.z.ai') && path==='/api/paas/v4'
  } catch { return false }
}
const glmTranscription='glm-asr-2512'
export function asrModelCandidates(api: string): string[] {
  if(isGlmSpeech(api))return [glmTranscription]
  const host = (api || '').toLowerCase()
  if (host.includes('siliconflow')) return ['FunAudioLLM/SenseVoiceSmall', 'whisper-large-v3', 'whisper-1', 'gpt-4o-mini-transcribe']
  if (host.includes('openai.com')) return ['gpt-4o-mini-transcribe', 'whisper-1', 'whisper-large-v3']
  return ['whisper-1', 'FunAudioLLM/SenseVoiceSmall', 'gpt-4o-mini-transcribe', 'whisper-large-v3']
}

type RouteCacheEntry = {
  asrStrategy?: string
  offlineAt?: number
  asrOk?: boolean; asrModel?: string; asrCheckedAt?: number
  ttsOk?: boolean; ttsModel?: string; ttsCheckedAt?: number
}
const ROUTE_STORE_KEY = 'zhidu.voice.routes.v1'
const NEGATIVE_TTL = 12 * 3600 * 1000

export function readVoiceRouteCache(apiBase: string): RouteCacheEntry {
  try {
    const all = JSON.parse(localStorage.getItem(ROUTE_STORE_KEY) || '{}')
    const entry:RouteCacheEntry=all && typeof all === 'object' && all[apiBase] ? all[apiBase] : {}
    if(isGlmSpeech(apiBase)&&entry.asrStrategy!==glmTranscription){
      // An older app tested Whisper on this endpoint. Keep its TTS facts,
      // but never reuse a negative audio verdict for another model.
      return {ttsOk:entry.ttsOk,ttsModel:entry.ttsModel,ttsCheckedAt:entry.ttsCheckedAt}
    }
    return entry
  } catch { return {} }
}
function writeVoiceRouteCache(apiBase: string, patch: Partial<RouteCacheEntry>) {
  try {
    const all = JSON.parse(localStorage.getItem(ROUTE_STORE_KEY) || '{}') || {}
    all[apiBase] = { ...readVoiceRouteCache(apiBase), ...patch,
      ...(isGlmSpeech(apiBase)?{asrStrategy:glmTranscription}:{}) }
    localStorage.setItem(ROUTE_STORE_KEY, JSON.stringify(all))
  } catch { /* storage may be unavailable */ }
}

// Keep the chat key and the audio separate. Ant chat accounts can reject the
// transcription model even though chat works. Prefer the bundled Mandarin model
// on that exact host, including installs carrying a 3.17.2 negative cache.
export function useOfflineVoice(p: Profile): boolean {
  if (!android) return false
  try {
    if (new URL(p.api).hostname.toLowerCase() === 'maas-api.antdigital.com') return true
  } catch { return false }
  const base = cloudVoice(p)?.asr || openAiBaseUrl(p)
  const at = base && readVoiceRouteCache(base).offlineAt
  return !!at && Date.now() - at < NEGATIVE_TTL
}
export function preferOfflineVoice(p: Profile) {
  const base = cloudVoice(p)?.asr || openAiBaseUrl(p)
  if (base) writeVoiceRouteCache(base, { offlineAt: Date.now() })
}
export function usesRecordedVoice(p: Profile) {
  return useOfflineVoice(p) || shouldTryCloudAsr(p)
}
async function decodeLocal(wav: string): Promise<string> {
  try {
    const result = await withTimeout(service.transcribeLocal({wav}), 20000, '本机识别超时，请缩短句子后重试。')
    const text = result.text?.trim()
    if (!text) throw Error('没听清，请再说一次。')
    return text
  } catch (err) {
    if (/没听清|没有听清/.test(errMsg(err))) throw err
    throw Error('本机中文识别失败，请运行语音自检。' + errMsg(err).slice(0,120))
  }
}
export function shouldTryCloudAsr(p: Profile): boolean {
  if (!android || useOfflineVoice(p)) return false
  const base = cloudVoice(p)?.asr || openAiBaseUrl(p)
  if (!base) return false
  const c = readVoiceRouteCache(base)
  if (c.asrOk === true) return true
  if (c.asrOk === false && c.asrCheckedAt && Date.now() - c.asrCheckedAt < NEGATIVE_TTL) return false
  return true
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  return new Promise<T>((resolve, reject) => {
    timer = setTimeout(() => reject(Error(message)), ms)
    promise.then((v) => { if (timer) clearTimeout(timer); resolve(v) }, (e) => { if (timer) clearTimeout(timer); reject(e) })
  })
}

function errMsg(e: unknown) { return e instanceof Error ? e.message : String(e || '') }

/** 单句云端朗读（DeepSeek 官方 PCM 流式播放，兼容保留）。 */
export async function speakCloudVoice(cloud: CloudVoice, line: string, signal: AbortSignal, voice = 'stella', slot?: Profile['slot']) {
  const words = cleanSpeech(line)
  if (!words) return
  const id = 'tts-' + Date.now() + '-' + Math.random().toString(36).slice(2)
  await new Promise<void>((resolve, reject) => {
    let done = false
    const handles: Array<{ remove: () => Promise<void> }> = []
    const timeout = setTimeout(() => {
      void service.stopSpeakCloud({ id }).catch(() => {})
      finish(Error('云端朗读超时'))
    }, 120_000)
    const cleanup = () => {
      clearTimeout(timeout)
      signal.removeEventListener('abort', cancel)
      for (const h of handles.splice(0)) void h.remove().catch(() => {})
    }
    const finish = (err?: Error) => {
      if (done) return
      done = true
      cleanup()
      if (err) reject(err)
      else resolve()
    }
    const cancel = () => {
      if (done) return
      void service.stopSpeakCloud({ id }).catch(() => {})
      finish(Error('已暂停'))
    }
    signal.addEventListener('abort', cancel)
    if (signal.aborted) { cancel(); return }
    Promise.all([
      service.addListener('cloudTtsDone', (e) => { if (e.id === id) finish() }),
      service.addListener('cloudTtsError', (e) => { if (e.id === id) finish(Error(e.message || '朗读失败')) }),
    ]).then(([a, b]) => {
      handles.push(a, b)
      if (done) { void a.remove().catch(() => {}); void b.remove().catch(() => {}); return }
      void service.speakCloud({ id, url: cloud.tts, keyUrl: cloud.keyUrl, slot, text: words, voice }).then((r) => {
        if (!r.started && !done) finish(Error('云端朗读未启动'))
      }).catch((e) => finish(e instanceof Error ? e : Error('朗读启动失败')))
    }).catch((e) => finish(e instanceof Error ? e : Error('朗读失败')))
  })
}

export interface TtsSessionResult { played: boolean; skipped?: number; playedLines?:number }

export class CloudTtsSession {
  private id = 'sess-' + Date.now() + '-' + Math.random().toString(36).slice(2)
  private chain: Promise<unknown> = Promise.resolve()
  private closed = false
  private donePromise: Promise<TtsSessionResult>
  private resolveDone!: (r: TtsSessionResult) => void
  private rejectDone!: (e: Error) => void
  private handles: Array<{ remove: () => Promise<void> }> = []
  private started = false
  private readonly cloud: CloudVoice
  private readonly signal: AbortSignal
  private readonly voice: string
  private readonly slot?: Profile['slot']

  constructor(cloud: CloudVoice, signal: AbortSignal, voice = 'stella', slot?: Profile['slot']) {
    this.cloud = cloud
    this.signal = signal
    this.voice = voice
    this.slot = slot
    this.donePromise = new Promise<TtsSessionResult>((res, rej) => { this.resolveDone = res; this.rejectDone = rej })
    this.donePromise.catch(() => { /* handled by finish(); prevents unhandled rejection on early abort */ })
    signal.addEventListener('abort', this.onAbort, { once: true })
  }

  private onAbort = () => { void this.abort() }

  async open() {
    const listener = await service.addListener('ttsSessionDone', (e) => {
      if (e.id !== this.id || this.closed) return
      this.closed = true
      this.cleanup()
      if (e.aborted || this.signal.aborted) this.rejectDone(Error('已暂停'))
      else if (e.error && !e.playedFrames) this.rejectDone(Error(e.error))
      else this.resolveDone({ played: (e.playedFrames || 0) > 0, playedLines:e.playedLines, skipped: e.skipped || (e.error?1:0) })
    })
    if (this.closed || this.signal.aborted) {
      void listener.remove().catch(() => {})
      throw Error('已暂停')
    }
    this.handles.push(listener)
    if (this.signal.aborted) { await this.abort(); throw Error('已暂停') }
    const result = await service.ttsBegin({ id: this.id, url: this.cloud.tts, keyUrl: this.cloud.keyUrl, slot: this.slot })
    if (!result.started) throw Error('朗读启动失败')
    this.started = true
    if (this.signal.aborted) await this.abort()
  }

  feed(line: string) {
    if (!this.started || this.closed || this.signal.aborted) return
    const text = cleanSpeech(line)
    if (!text) return
    this.chain = this.chain.then(() => {
      if (this.closed || this.signal.aborted) return undefined
      return service.ttsFeed({ id: this.id, text, voice: this.voice }).catch(() => undefined)
    })
  }

  async finish(): Promise<TtsSessionResult> {
    if (this.closed) return this.donePromise
    if (!this.started) return { played: false }
    await this.chain
    if (this.closed) return this.donePromise
    try {
      await service.ttsEnd({ id: this.id })
      return await withTimeout(this.donePromise, 120000, '云端朗读超时')
    } catch (e) {
      void this.abort()
      throw e
    }
  }

  async abort() {
    if (this.closed) return
    this.closed = true
    this.cleanup()
    this.rejectDone(Error('已暂停'))
    try { await service.ttsAbort({ id: this.id }) } catch { /* ignore */ }
  }

  private cleanup() {
    this.signal.removeEventListener('abort', this.onAbort)
    for (const h of this.handles.splice(0)) void h.remove().catch(() => {})
  }
}

function openAiVoiceName(voice: string) { return voice==='tide'?'onyx':voice==='nova'?'nova':'alloy' }

/** Play one OpenAI-compatible TTS request (MP3 decoded by native MediaPlayer on media volume). */
async function speakOpenAiOnce(p: Profile, base: string, model: string, line: string, signal: AbortSignal, voice: string): Promise<void> {
  const text = cleanSpeech(line)
  if (!text) return
  const keyUrl = endpoint(p).url
  const id = 'http-tts-' + Date.now() + '-' + Math.random().toString(36).slice(2)
  await new Promise<void>((resolve, reject) => {
    let done = false
    const handles: Array<{ remove: () => Promise<void> }> = []
    const timeout = setTimeout(() => {
      void service.stopHttp({ id }).catch(() => {})
      finish(Error('云端朗读超时'))
    }, 120_000)
    const cleanup = () => {
      clearTimeout(timeout)
      signal.removeEventListener('abort', onAbort)
      for (const h of handles.splice(0)) void h.remove().catch(() => {})
    }
    const finish = (err?: Error) => {
      if (done) return
      done = true
      cleanup()
      if (err) reject(err); else resolve()
    }
    const onAbort = () => {
      void service.stopHttp({ id }).catch(() => {})
      finish(Error('已暂停'))
    }
    signal.addEventListener('abort', onAbort)
    if (signal.aborted) { onAbort(); return }
    Promise.all([
      service.addListener('httpTtsDone', (e) => { if (e.id === id) finish() }),
      service.addListener('httpTtsError', (e) => { if (e.id === id) finish(Error(e.message || '语音合成失败')) }),
    ]).then(([a, b]) => {
      handles.push(a, b)
      if (done) { void a.remove().catch(() => {}); void b.remove().catch(() => {}); return }
      void service.speakHttp({ id, url: base + '/audio/speech', keyUrl, slot: p.slot, text, model, voice: openAiVoiceName(voice) }).then(r => {
        if (!r.started) finish(Error('云端朗读未启动'))
      }).catch((e) => {
        // A native error event may also fire; finish() deduplicates.
        finish(e instanceof Error ? e : Error('语音合成失败'))
      })
    }).catch((e) => finish(e instanceof Error ? e : Error('朗读监听初始化失败')))
  })
}

async function resolveOpenAiTtsLine(p: Profile, base: string, line: string, signal: AbortSignal, voice: string): Promise<void> {
  const cached = readVoiceRouteCache(base)
  if (cached.ttsOk === false && cached.ttsCheckedAt && Date.now() - cached.ttsCheckedAt < NEGATIVE_TTL) {
    throw new TtsUnavailableError()
  }
  const candidates = cached.ttsOk === true && cached.ttsModel ? [cached.ttsModel] : ['tts-1', 'tts-1-hd']
  let lastFailure: unknown = null
  for (const model of candidates) {
    if (signal.aborted) throw Error('已暂停')
    try {
      await speakOpenAiOnce(p, base, model, line, signal, voice)
      writeVoiceRouteCache(base, { ttsOk: true, ttsModel: model, ttsCheckedAt: Date.now() })
      return
    } catch (e) {
      if (signal.aborted) throw e
      const kind = classifyAsrFailure(errMsg(e))
      if (kind === 'model-not-found') { lastFailure = e; continue }
      if (kind === 'endpoint-missing' || kind === 'auth' || kind === 'quota') {
        writeVoiceRouteCache(base, { ttsOk: false, ttsCheckedAt: Date.now() })
        throw new TtsUnavailableError(errMsg(e))
      }
      // A connection failure affects both models. Switch to local playback for this response.
      throw e
    }
  }
  throw (lastFailure instanceof Error ? lastFailure : Error('云端朗读暂时不可用'))
}

/**
 * Streaming-friendly session for OpenAI-compatible /audio/speech: sentences play in order without overlap.
 * If the endpoint has no cloud TTS at all, finish() returns { played:false } so callers read the full reply locally.
 */
export class HttpTtsSession {
  private chain: Promise<void> = Promise.resolve()
  private closed = false
  private unsupported = false
  private playedAny = false
  private localOnly = false
  private readonly playback = new AbortController()
  private readonly stopPlayback = () => this.playback.abort()
  private readonly p: Profile
  private readonly base: string
  private readonly signal: AbortSignal
  private readonly voice: string
  private readonly onIssue?: (reason: string) => void

  constructor(p: Profile, signal: AbortSignal, voice = 'stella', onIssue?: (reason: string) => void) {
    this.p = p
    this.base = openAiBaseUrl(p)
    this.signal = signal
    this.voice = voice
    this.onIssue = onIssue
    signal.addEventListener('abort', this.stopPlayback, { once: true })
  }

  async open() {
    if (!this.base || this.signal.aborted) throw new TtsUnavailableError()
    const cached = readVoiceRouteCache(this.base)
    if (cached.ttsOk === false && cached.ttsCheckedAt && Date.now() - cached.ttsCheckedAt < NEGATIVE_TTL) throw new TtsUnavailableError()
  }

  feed(line: string) {
    if (this.closed || this.signal.aborted || this.unsupported) return
    const piece = line.trim()
    if (!piece) return
    this.chain = this.chain.then(async () => {
      if (this.closed || this.signal.aborted || this.unsupported) return
      if (!this.localOnly) {
        try {
          await resolveOpenAiTtsLine(this.p, this.base, piece, this.playback.signal, this.voice)
          this.playedAny = true
          return
        } catch (e) {
          if (this.closed || this.signal.aborted) return
          this.localOnly = true
          if (e instanceof TtsUnavailableError && !this.playedAny) {
            this.unsupported = true
            this.onIssue?.('云端朗读未开放')
            return
          }
        }
      }
      // Preserve the failed sentence and those following it, without replaying the prefix.
      try { await say(cleanSpeech(piece), this.playback.signal); this.playedAny = true }
      catch { this.unsupported = true; this.onIssue?.('系统朗读中断') }
    })
  }

  async finish(): Promise<TtsSessionResult> {
    await this.chain.catch(() => {})
    this.signal.removeEventListener('abort', this.stopPlayback)
    return { played: this.playedAny }
  }

  async abort() {
    this.closed = true
    this.signal.removeEventListener('abort', this.stopPlayback)
    this.stopPlayback()
  }
}

/**
 * Unified ASR entry point used by both live calls and push-to-talk.
 * Official DeepSeek -> /v1/tools/asr; other endpoints -> auto-probed OpenAI-compatible /audio/transcriptions.
 * Throws AsrUnavailableError only when cloud ASR is definitely unavailable (caller switches to on-device recognition).
 */
export async function transcribeVoiceAuto(p: Profile, wav: string): Promise<string> {
  if (useOfflineVoice(p)) return decodeLocal(wav)
  // The bridge always sends a 44-byte header followed by mono PCM16 at 16 kHz.
  // GLM accepts at most 30 s. Keep the complete recording for longer messages.
  if (android && isGlmSpeech(p.api) && wav.length > Math.ceil((44+30*32000)/3)*4) return decodeLocal(wav)
  try {
    return await transcribeCloud(p, wav)
  } catch (err) {
    if (!android || classifyAsrFailure(errMsg(err)) !== 'model-denied') throw err
    const base = cloudVoice(p)?.asr || openAiBaseUrl(p)
    const now = Date.now()
    writeVoiceRouteCache(base, {asrOk:false,asrCheckedAt:now,offlineAt:now})
    return decodeLocal(wav)
  }
}

async function transcribeCloud(p: Profile, wav: string): Promise<string> {
  const cloud = cloudVoice(p)
  if (!android) throw new AsrUnavailableError('非安卓环境不走云端转写。')
  const base = cloud?.asr || openAiBaseUrl(p)
  const keyUrl = endpoint(p).url
  if (!base) throw new AsrUnavailableError('当前接口地址无法用于语音识别。')
  const asrUrl = base + '/audio/transcriptions'
  const cached = readVoiceRouteCache(base)
  if (cached.asrOk === false && cached.asrCheckedAt && Date.now() - cached.asrCheckedAt < NEGATIVE_TTL) {
    throw new AsrUnavailableError()
  }
  if (cloud) {
    try {
      const result = await withTimeout(service.transcribe({ url: cloud.asr, keyUrl: cloud.keyUrl, slot: p.slot, wav }), 20000, '语音识别请求超时（20s）')
      const text = (result.text || '').trim()
      if (!text) throw Error('没听清，请再说一次。')
      writeVoiceRouteCache(base, { asrOk: true, asrCheckedAt: Date.now() })
      return text
    } catch (e) {
      const kind = classifyAsrFailure(errMsg(e))
      if (!['endpoint-missing', 'model-not-found', 'auth', 'quota'].includes(kind)) throw e
      writeVoiceRouteCache(base, { asrOk: false, asrCheckedAt: Date.now() })
      throw new AsrUnavailableError(errMsg(e))
    }
  }
  const callAsr = (model: string) => withTimeout(
    service.transcribe({ url: asrUrl, keyUrl, slot: p.slot, wav, asrModel: model }),
    20000,
    '语音识别请求超时（20s）',
  ).then((r) => (r.text || '').trim())

  if (cached.asrOk === true && cached.asrModel) {
    try {
      const text = await callAsr(cached.asrModel)
      if (text) return text
      throw Error('没听清，请再说一次。')
    } catch (e) {
      const kind = classifyAsrFailure(errMsg(e))
      if (kind === 'model-not-found' || kind === 'endpoint-missing') {
        // Endpoint configuration changed or model deprecated: fall through to re-probe.
      } else if (kind === 'auth' || kind === 'quota') {
        writeVoiceRouteCache(base, { asrOk: false, asrCheckedAt: Date.now() })
        throw new AsrUnavailableError(errMsg(e))
      } else if (kind === 'rate-limit') {
        throw Error('语音识别请求太频繁，请稍等两秒再试。')
      } else {
        throw e
      }
    }
  }

  const candidates = asrModelCandidates(p.api || keyUrl)
  let sawTransient: Error | null = null
  for (const model of candidates) {
    try {
      const text = await callAsr(model)
      writeVoiceRouteCache(base, { asrOk: true, asrModel: model, asrCheckedAt: Date.now() })
      if (text) return text
      throw Error('没听清，请再说一次。')
    } catch (e) {
      const msg = errMsg(e)
      if (msg.includes('没听清')) throw e
      const kind = classifyAsrFailure(msg)
      if (kind === 'model-not-found') continue
      if (kind === 'bad-audio' || kind === 'rate-limit') {
        writeVoiceRouteCache(base, { asrOk: true, asrModel: model, asrCheckedAt: Date.now() })
        throw Error(kind === 'rate-limit' ? '语音识别请求太频繁，请稍等两秒再试。' : '没听清，请再说一次。')
      }
      if (kind === 'endpoint-missing' || kind === 'auth' || kind === 'quota') {
        writeVoiceRouteCache(base, { asrOk: false, asrCheckedAt: Date.now() })
        throw new AsrUnavailableError(msg)
      }
      // Transient network error: do NOT cache as unsupported, give up this turn gracefully.
      sawTransient = e instanceof Error ? e : Error(msg)
      break
    }
  }
  if (sawTransient) throw sawTransient
  writeVoiceRouteCache(base, { asrOk: false, asrCheckedAt: Date.now() })
  throw new AsrUnavailableError('当前对话接口未开放语音转写，已切换系统语音识别。')
}

/** Unified single-line speech: Edge natural voice first, then official DeepSeek cloud TTS, then OpenAI-compatible TTS, then system TTS. */
export async function speakVoice(
  profile: Profile,
  line: string,
  signal: AbortSignal,
  voice = EDGE_VOICE_DEFAULT,
  onFallback?: (reason: string) => void
) {
  if (signal.aborted) throw Error('已暂停')
  // Recognition (offline voice pack) and reading are decoupled: the offline ASR state must not
  // block the Edge TTS channel. Edge is attempted first on Android, then the existing cloud chain.
  if (edgeTtsAvailable()) {
    try {
      await speakEdgeLine(voice, line, signal)
      return
    } catch (e) {
      if (signal.aborted) throw e
      onFallback?.(e instanceof Error ? e.message : 'Edge 朗读失败')
    }
  }
  // The offline endpoint has no cloud TTS either; skip probing it and go straight to system TTS.
  if (useOfflineVoice(profile)) { await say(cleanSpeech(line), signal); return }
  const cloud = android ? cloudVoice(profile) : null
  if (cloud) {
    try {
      await speakCloudVoice(cloud, line, signal, voice==='nova'?'stella':voice, profile.slot)
      return
    } catch (e) {
      if (signal.aborted) throw e
      onFallback?.(e instanceof Error ? e.message : '云端朗读失败')
    }
  } else if (android) {
    try {
      const base = openAiBaseUrl(profile)
      if (base) {
        await resolveOpenAiTtsLine(profile, base, line, signal, voice)
        return
      }
    } catch (e) {
      if (signal.aborted) throw e
      if (!(e instanceof TtsUnavailableError)) onFallback?.(e instanceof Error ? e.message : '云端朗读失败')
    }
  }
  await say(cleanSpeech(line), signal)
}

/** Official DeepSeek single-shot transcription (kept for existing callers). */
export async function transcribeVoice(profile: Profile, wav: string) {
  return transcribeVoiceAuto(profile, wav)
}

export async function cancelVoiceSpeech() {
  // Dispatch stops together. A late reply from one bridge call must not stop the next turn.
  await Promise.allSettled([
    speech(''),
    ...(android ? [service.ttsAbort({ id: '' }), service.stopSpeakCloud({ id: '' }), service.stopHttp({ id: '' })] : []),
  ])
}

export function cloudSpeechLabel(profile: Profile) {
  if (useOfflineVoice(profile)) return '本机中文识别 · 系统朗读 · 当前模型回答'
  return cloudVoice(profile)
    ? 'DeepSeek 云端语音 · 复用当前接口密钥'
    : '复用当前对话接口语音 · 不支持时自动回退系统语音'
}

// Parameters for the on-screen voice self-diagnostic, mirroring the real transcription routing.
// When on-device Mandarin recognition is active (useOfflineVoice), skipCloud tells the native probe
// not to call /audio/transcriptions at all: the cloud step is reported as skipped, not as a failure.
export function voiceSelfTestParams(p: Profile): { url: string; keyUrl: string; slot?: Profile['slot']; asrModel: string; skipCloud: boolean } {
  const skipCloud = useOfflineVoice(p)
  const cloud = cloudVoice(p)
  if (cloud) return { url: cloud.asr, keyUrl: cloud.keyUrl, slot: p.slot, asrModel: '', skipCloud }
  const base = openAiBaseUrl(p)
  const keyUrl = endpoint(p).url
  const cached = readVoiceRouteCache(base)
  const asrModel = cached.asrModel || asrModelCandidates(p.api || keyUrl)[0] || 'whisper-1'
  return { url: base ? base + '/audio/transcriptions' : '', keyUrl, slot: p.slot, asrModel, skipCloud }
}

// ok=true + skipped=true means "not applicable, no request was made" (e.g. cloud ASR step while on-device
// recognition is active). ok keeps its meaning "did not fail"; skipped is never reported as PASS.
export type VoiceSelfTestStep = { step: string; ok: boolean; skipped?: boolean; detail: string; code: number; ms?: number; raw?: string }
export type VoiceSelfTestMeta = { appVersion?: string; device?: string; os?: string; endpoint?: string }

export const selfTestStepNames: Record<string, string> = {
  offline: '⑥本机中文识别',
  permission: '①OS麦克风权限', record: '②录音2秒', cloud: '③云端转写', recognizer: '④系统识别组件', tts: '⑤系统朗读', error: '自检',
}

// Actionable hint for a failed step. Always shown alongside (never instead of) the original error code/text.
export function selfTestHint(step: string): string {
  switch (step) {
    case 'permission': return '到系统设置允许知渡使用麦克风后重试'
    case 'record': return '检查麦克风是否被其他应用占用，关闭占用应用后重试'
    case 'cloud': return '当前接口未开放云端转写：可下载并启用本机中文语音包改用本机中文识别，或在「模型与语音」换用支持转写的接口'
    case 'recognizer': return '系统识别组件不可用时，可用本机中文识别'
    case 'offline': return '请在自检开始时说一句普通话，确认麦克风未被占用后重试'
    case 'tts': return '检查系统朗读引擎与媒体音量'
    default: return '重试自检；仍失败请把本报告发回'
  }
}

// 403 model_not_allowed from the active endpoint: the interface simply does not offer cloud transcription.
// The UI offers the on-device Mandarin voice pack for this case instead of a dead-end red error.
export function selfTestCloudDenied(s: VoiceSelfTestStep): boolean {
  return s.step === 'cloud' && !s.ok && !s.skipped && /model_not_allowed|Model not allowed/i.test(s.detail + ' ' + (s.raw || ''))
}

// Plain-text full self-diagnostic report for one-click copy: app version, device, OS, active interface,
// each step's PASS/FAIL/跳过 + elapsed ms + original error code/text verbatim, and a hint for failed steps.
export function buildVoiceSelfTestReport(steps: VoiceSelfTestStep[], meta: VoiceSelfTestMeta | undefined, iface: string): string {
  const lines = [
    '知渡语音自检报告',
    '应用版本: ' + (meta?.appVersion || '未知'),
    '设备型号: ' + (meta?.device || '未知'),
    '系统版本: ' + (meta?.os || '未知'),
    '当前接口: ' + (iface || '未知'),
    '接口地址: ' + (meta?.endpoint || '未配置'),
    '生成时间: ' + new Date().toISOString(),
    '',
  ]
  for (const s of steps) {
    const status = s.skipped ? '跳过（不适用）' : s.ok ? 'PASS' : 'FAIL'
    lines.push(`${selfTestStepNames[s.step] || s.step} ${status}（码${s.code}，${s.ms ?? '?'}ms）`)
    lines.push('  结果: ' + s.detail)
    if (s.raw) lines.push('  原始: ' + s.raw)
    if (!s.ok && !s.skipped) lines.push('  建议: ' + selfTestHint(s.step))
  }
  return lines.join('\n')
}
