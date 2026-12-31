import { android, service } from './tutor'
import { cleanSpeech } from './callSpeech'
import { edgeVoiceMeta } from './edgeVoice'
import { generateSecMsGec } from './edgeDrm'

const WSS = 'wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1'
const TRUSTED = import.meta.env.VITE_EDGE_VOICE_CLIENT || ''
const GEC_VERSION = '2-143.0.3650.75'
const OUTPUT_FORMAT = 'audio-24khz-48kbitrate-mono-mp3'
const SYNTH_TIMEOUT = 15000

export class EdgeTtsUnavailableError extends Error {
  constructor(message = 'Edge 朗读不可用') { super(message); this.name = 'EdgeTtsUnavailableError' }
}

/** Edge channel is usable only on the Android WebView where the MP3 playback bridge exists. */
export function edgeTtsAvailable(): boolean {
  return !!TRUSTED && android && typeof WebSocket !== 'undefined' && typeof service.speakEdgeMp3 === 'function'
}

function randomHex(len: number): string {
  const arr = new Uint32Array(Math.ceil(len / 2))
  crypto.getRandomValues(arr)
  return Array.from(arr).map(x => x.toString(16).padStart(8, '0')).join('').slice(0, len)
}

function escapeSsml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function frame(headers: Record<string, string>, body: string): string {
  const head = Object.entries(headers).map(([k, v]) => `${k}:${v}`).join('\r\n')
  return `${head}\r\n\r\n${body}`
}

function toBase64(bytes: Uint8Array): string {
  let bin = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)))
  }
  return btoa(bin)
}

/** Open one Edge WebSocket turn and return the assembled MP3 bytes. Rejects on abort / timeout / close. */
function synthesizeEdge(voiceName: string, text: string, signal: AbortSignal): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(Error('已暂停'))
    const token = generateSecMsGec(Date.now() / 1000)
    const url = `${WSS}?TrustedClientToken=${TRUSTED}&ConnectionId=${randomHex(32)}&Sec-MS-GEC=${token}&Sec-MS-GEC-Version=${GEC_VERSION}`
    let ws: WebSocket
    let settled = false
    let chunks: Uint8Array[] = []
    let timer: ReturnType<typeof setTimeout> | undefined

    const finish = (err?: Error, audio?: Uint8Array) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      signal.removeEventListener('abort', onAbort)
      try { ws?.close() } catch { /* ignore */ }
      if (err) reject(err); else resolve(audio || new Uint8Array(0))
    }
    const onAbort = () => finish(Error('已暂停'))
    signal.addEventListener('abort', onAbort, { once: true })

    timer = setTimeout(() => finish(new EdgeTtsUnavailableError('Edge 朗读超时')), SYNTH_TIMEOUT)

    try { ws = new WebSocket(url) } catch (e) { return finish(e instanceof Error ? e : Error('Edge 连接失败')) }
    ws.binaryType = 'arraybuffer'

    ws.onopen = () => {
      const configBody = JSON.stringify({
        context: { synthesis: { audio: { metadataoptions: { sentenceBoundaryEnabled: false, wordBoundaryEnabled: false }, outputFormat: OUTPUT_FORMAT } } },
      })
      const ssml = `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='zh-CN'><voice name='${voiceName}'><prosody pitch='+0Hz' rate='+0%' volume='+0%'>${escapeSsml(text)}</prosody></voice></speak>`
      const config = frame({ 'X-Timestamp': new Date().toUTCString(), 'Content-Type': 'application/json; charset=utf-8', 'Path': 'speech.config' }, configBody)
      const ssmlMsg = frame({ 'X-RequestId': randomHex(32), 'Content-Type': 'application/ssml+xml', 'X-Timestamp': new Date().toUTCString(), 'Path': 'ssml' }, ssml)
      try { ws.send(config); ws.send(ssmlMsg) } catch (e) { finish(e instanceof Error ? e : Error('Edge 发送失败')) }
    }

    ws.onmessage = (ev) => {
      if (typeof ev.data === 'string') {
        if (ev.data.includes('turn.end')) {
          const audio = concatChunks(chunks)
          if (!audio.length) finish(new EdgeTtsUnavailableError('Edge 未返回音频'))
          else finish(undefined, audio)
        }
        return
      }
      const view = new Uint8Array(ev.data as ArrayBuffer)
      if (view.length < 2) return
      const hl = (view[0] << 8) | view[1]
      const payload = view.slice(2 + hl)
      if (payload.length) chunks.push(payload)
    }
    ws.onerror = () => finish(new EdgeTtsUnavailableError('Edge 朗读连接失败'))
    ws.onclose = () => {
      const audio = concatChunks(chunks)
      if (audio.length) finish(undefined, audio)
      else finish(new EdgeTtsUnavailableError('Edge 连接已关闭'))
    }
  })
}

function concatChunks(chunks: Uint8Array[]): Uint8Array {
  if (!chunks.length) return new Uint8Array(0)
  const n = chunks.reduce((a, c) => a + c.length, 0)
  const out = new Uint8Array(n)
  let o = 0
  for (const c of chunks) { out.set(c, o); o += c.length }
  return out
}

/** Play one sentence through the native MP3 bridge (reuses the httpTtsDone/Error lifecycle). */
export async function speakEdgeOnce(voiceId: string, line: string, signal: AbortSignal, onIssue?: (reason: string) => void): Promise<void> {
  const words = cleanSpeech(line)
  if (!words) return
  if (!edgeTtsAvailable()) throw new EdgeTtsUnavailableError('Edge 朗读通道不可用')
  const id = 'edge-tts-' + Date.now() + '-' + Math.random().toString(36).slice(2)
  const meta = edgeVoiceMeta(voiceId)
  const bytes = await synthesizeEdge(meta.name, words, signal)
  if (!bytes.length) throw new EdgeTtsUnavailableError('Edge 未返回音频')
  onIssue?.(`Edge 音色 ${meta.label}`)
  await new Promise<void>((resolve, reject) => {
    let done = false
    const handles: Array<{ remove: () => Promise<void> }> = []
    const timeout = setTimeout(() => { void service.stopHttp({ id }).catch(() => {}); finish(Error('Edge 朗读超时')) }, 120_000)
    const cleanup = () => { clearTimeout(timeout); signal.removeEventListener('abort', onAbort); for (const h of handles.splice(0)) void h.remove().catch(() => {}) }
    const finish = (err?: Error) => { if (done) return; done = true; cleanup(); if (err) reject(err); else resolve() }
    const onAbort = () => { void service.stopHttp({ id }).catch(() => {}); finish(Error('已暂停')) }
    signal.addEventListener('abort', onAbort)
    if (signal.aborted) { onAbort(); return }
    Promise.all([
      service.addListener('httpTtsDone', e => { if (e.id === id) finish() }),
      service.addListener('httpTtsError', e => { if (e.id === id) finish(Error(e.message || 'Edge 朗读失败')) }),
    ]).then(([a, b]) => {
      handles.push(a, b)
      if (done) { void a.remove().catch(() => {}); void b.remove().catch(() => {}); return }
      void service.speakEdgeMp3({ id, base64: toBase64(bytes) }).then(r => {
        if (!r.started && !done) finish(Error('Edge 朗读未启动'))
      }).catch(e => finish(e instanceof Error ? e : Error('Edge 朗读启动失败')))
    }).catch(e => finish(e instanceof Error ? e : Error('Edge 朗读监听初始化失败')))
  })
}

export interface InnerTtsSession {
  feed(line: string): void
  finish(): Promise<{ played: boolean; skipped?: number; playedLines?: number }>
  abort(): Promise<void>
}

/**
 * Edge-first TTS session wrapping an existing cloud/system session.
 * Per line: try Edge; if the Edge channel is down (network / 403 / bridge missing), delegate that
 * and all following lines to the inner session. Abort closes the playback and stops the inner session.
 */
export class EdgeTtsSession {
  private chain: Promise<void> = Promise.resolve()
  private closed = false
  private edgeDown = false
  private readonly signal: AbortSignal
  private readonly voiceId: string
  private readonly inner: InnerTtsSession
  private readonly onIssue?: (reason: string) => void
  private readonly playback = new AbortController()
  private readonly stopPlayback = () => this.playback.abort()

  constructor(voiceId: string, signal: AbortSignal, inner: InnerTtsSession, onIssue?: (reason: string) => void) {
    this.signal = signal
    this.voiceId = voiceId
    this.inner = inner
    this.onIssue = onIssue
    signal.addEventListener('abort', this.stopPlayback, { once: true })
  }

  feed(line: string) {
    if (this.closed || this.signal.aborted) return
    this.chain = this.chain.then(async () => {
      if (this.closed || this.signal.aborted) return
      if (!this.edgeDown) {
        try {
          await speakEdgeOnce(this.voiceId, line, this.playback.signal)
          return
        } catch (e) {
          if (this.closed || this.signal.aborted) return
          this.edgeDown = true
          this.onIssue?.(e instanceof Error ? e.message : 'Edge 朗读失败')
        }
      }
      this.inner.feed(line)
    })
  }

  async finish(): Promise<{ played: boolean; skipped?: number; playedLines?: number }> {
    await this.chain.catch(() => {})
    this.signal.removeEventListener('abort', this.stopPlayback)
    return this.inner.finish()
  }

  async abort() {
    this.closed = true
    this.signal.removeEventListener('abort', this.stopPlayback)
    this.stopPlayback()
    await this.inner.abort()
  }
}

/** Single-line unified speech helper for the text chat: Edge first, then the caller's cloud/system path. */
export async function speakEdgeLine(voiceId: string, line: string, signal: AbortSignal): Promise<void> {
  if (!edgeTtsAvailable()) throw new EdgeTtsUnavailableError('Edge 朗读通道不可用')
  await speakEdgeOnce(voiceId, line, signal)
}

/** Preview sample text used by the 试听 button. */
export function edgePreviewText(voiceId: string): string {
  return `你好，我是${edgeVoiceMeta(voiceId).label}，这是音色试听。`
}
