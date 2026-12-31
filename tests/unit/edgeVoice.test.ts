import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  EDGE_VOICES,
  EDGE_VOICE_DEFAULT,
  resolveVoiceId,
  readCallVoice,
  writeCallVoice,
  edgeVoiceMeta,
  CALL_VOICE_KEY,
} from '../../src/lib/edgeVoice'

const mem = new Map<string, string>()
beforeEach(() => {
  mem.clear()
  vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v) })
})

describe('Edge voice roster', () => {
  it('lists at least three Chinese voices with SSML names', () => {
    expect(EDGE_VOICES.length).toBeGreaterThanOrEqual(5)
    for (const v of EDGE_VOICES) expect(v.name).toMatch(/^zh-CN-/)
    expect(EDGE_VOICES[0].id).toBe(EDGE_VOICE_DEFAULT)
  })

  it('maps legacy stella/tide/nova and unknown values to the default voice', () => {
    expect(resolveVoiceId('stella')).toBe(EDGE_VOICE_DEFAULT)
    expect(resolveVoiceId('tide')).toBe(EDGE_VOICE_DEFAULT)
    expect(resolveVoiceId('nova')).toBe(EDGE_VOICE_DEFAULT)
    expect(resolveVoiceId('')).toBe(EDGE_VOICE_DEFAULT)
    expect(resolveVoiceId(null)).toBe(EDGE_VOICE_DEFAULT)
    expect(resolveVoiceId('nope')).toBe(EDGE_VOICE_DEFAULT)
  })

  it('persists and reads back the selected voice', () => {
    const picked = EDGE_VOICES[1].id
    expect(writeCallVoice(picked)).toBe(picked)
    expect(mem.get(CALL_VOICE_KEY)).toBe(picked)
    expect(readCallVoice()).toBe(picked)
  })

  it('resolves a persisted voice to its meta', () => {
    const meta = edgeVoiceMeta('yunxi')
    expect(meta.name).toBe('zh-CN-YunxiNeural')
    expect(edgeVoiceMeta('legacy-bad').id).toBe(EDGE_VOICE_DEFAULT)
  })
})
