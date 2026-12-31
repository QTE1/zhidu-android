import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Source-level regression: every SpeechRecognizer lifecycle call in the native plugin must run on the
// Android main thread. Real-device 3.16.6 self-test showed all components failing with
// "SpeechRecognizer should be used only from the application's main thread" because the probe created
// recognizers on a background pool. These assertions guard against re-introducing background creation.
const src = readFileSync(join(process.cwd(), 'android/app/src/main/java/com/henanzsb/sprint120/StudyServices.java'), 'utf8')

function between(start: string, end: string): string {
  const a = src.indexOf(start)
  expect(a, `marker not found: ${start}`).toBeGreaterThan(-1)
  const b = src.indexOf(end, a)
  expect(b, `end marker not found after ${start}: ${end}`).toBeGreaterThan(a)
  return src.slice(a, b)
}

describe('3.16.7 SpeechRecognizer main-thread invariant', () => {
  it('startMicSession hops to the main looper before creating/starting a recognizer', () => {
    const body = between('private void startMicSession(PluginCall call, int startIndex, int switches) {', 'local.startListening(intent)')
    expect(body).toContain('Looper.myLooper() != Looper.getMainLooper()')
    expect(body).toContain('ui.post(() -> startMicSession(call, startIndex, switches))')
    expect(body).toContain('SpeechRecognizer.createSpeechRecognizer')
  })

  it('safeDestroyRecognizer hops to the main looper before destroy()', () => {
    const body = between('private void safeDestroyRecognizer(SpeechRecognizer r) {', 'r.destroy()')
    expect(body).toContain('Looper.myLooper() != Looper.getMainLooper()')
    expect(body).toContain('ui.post(() -> safeDestroyRecognizer(r))')
  })

  it('closeMicInternal (cancel/destroy path) is guarded to the main looper', () => {
    const body = between('private void closeMicInternal(String text, String error, boolean userCancel) {', 'live.cancel()')
    expect(body).toContain('Looper.myLooper() != Looper.getMainLooper()')
    expect(body).toContain('ui.post(() -> closeMicInternal(text, error, userCancel))')
  })

  it('self-test recognizer probe runs on the main handler (ui.post), not the background pool', () => {
    const probe = between('// 4) System recognizer', '// 5) System TTS')
    expect(probe).toContain('ui.post(')
    expect(probe).toContain('SpeechRecognizer.createSpeechRecognizer')
    // The probe must not block the main thread waiting on a latch.
    expect(probe).not.toContain('latch.await')
  })

  it('self-test TTS blocking init wait runs on the voice pool, never on the main thread', () => {
    const tts = between('// 5) System TTS', 'call.resolve(new JSObject().put("steps",steps)')
    expect(tts).toContain('voicePool.execute(')
    const awaitAt = tts.indexOf('latch.await')
    const poolAt = tts.indexOf('voicePool.execute(')
    expect(poolAt).toBeGreaterThan(-1)
    expect(awaitAt).toBeGreaterThan(poolAt)
  })
})