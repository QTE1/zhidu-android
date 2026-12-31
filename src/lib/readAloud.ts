import { android, service, speech } from './tutor'

/** Reads text via the native TTS (or browser speechSynthesis on web). Rejects when playback errors. */
export function say(text: string, signal?: AbortSignal): Promise<void> {
  const clean = text.replace(/[*$#]/g, '').trim()
  if (!clean) return Promise.resolve()
  if (signal?.aborted) return Promise.reject(Error('已暂停'))
  return new Promise((resolve, reject) => {
    let done = false
    const handles: { remove: () => Promise<void> }[] = []
    const timer = setTimeout(() => {
      finish(Error('系统朗读超时'))
      void speech('').catch(() => {})
    }, 120_000)
    const cleanup = () => {
      signal?.removeEventListener('abort', onAbort)
      clearTimeout(timer)
      for (const h of handles.splice(0)) void h.remove().catch(() => {})
    }
    const finish = (err?: Error) => {
      if (done) return
      done = true
      cleanup()
      if (err) reject(err)
      else resolve()
    }
    const onAbort = () => {
      void speech('').catch(() => {})
      finish(Error('已暂停'))
    }
    signal?.addEventListener('abort', onAbort)
    if (android) {
      const keep = (h: typeof handles[number]) => {
        if (done) void h.remove().catch(() => {})
        else handles.push(h)
      }
      void Promise.all([
        service.addListener('ttsDone', () => finish()).then(keep),
        service.addListener('ttsError', e => finish(Error(e?.message || '系统朗读出错'))).then(keep),
      ]).then(() => { if (!done) return speech(clean) })
        .catch(e => finish(e instanceof Error ? e : Error('系统朗读启动失败')))
    } else {
      speech(clean, () => finish()).catch((e) => finish(e instanceof Error ? e : Error('系统朗读启动失败')))
    }
  })
}
