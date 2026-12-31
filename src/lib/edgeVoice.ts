// Edge Read-Aloud natural Chinese voice roster + persisted selection.
// The call menu and the 设置→模型与语音 entry share this list and the same localStorage value.

export interface EdgeVoice {
  /** internal id used in localStorage and the UI */
  id: string
  /** SSML voice name sent to the Edge service */
  name: string
  /** short Chinese label shown in the picker */
  label: string
  /** gender / tone description */
  desc: string
}

export const EDGE_VOICES: EdgeVoice[] = [
  { id: 'xiaoxiao', name: 'zh-CN-XiaoxiaoNeural', label: '晓晓', desc: '女 · 温柔亲切' },
  { id: 'yunxi', name: 'zh-CN-YunxiNeural', label: '云希', desc: '男 · 自然流畅' },
  { id: 'xiaoyi', name: 'zh-CN-XiaoyiNeural', label: '晓伊', desc: '女 · 活泼明快' },
  { id: 'yunyang', name: 'zh-CN-YunyangNeural', label: '云扬', desc: '男 · 播音稳重' },
  { id: 'yunjian', name: 'zh-CN-YunjianNeural', label: '云健', desc: '男 · 沉稳低沉' },
]

export const EDGE_VOICE_DEFAULT = 'xiaoxiao'
export const CALL_VOICE_KEY = 'ui.zhidu.callVoice'

// Older app versions persisted the old cloud TTS choices (stella/tide/nova). They map onto the
// default Edge voice rather than breaking the picker; the old OpenAI voice ids are not reused here.
const LEGACY_VOICE_MAP: Record<string, string> = { stella: EDGE_VOICE_DEFAULT, tide: EDGE_VOICE_DEFAULT, nova: EDGE_VOICE_DEFAULT }

export function resolveVoiceId(raw: string | null | undefined): string {
  const v = (raw || '').trim()
  if (EDGE_VOICES.some(x => x.id === v)) return v
  if (LEGACY_VOICE_MAP[v]) return LEGACY_VOICE_MAP[v]
  return EDGE_VOICE_DEFAULT
}

export function readCallVoice(): string {
  try { return resolveVoiceId(localStorage.getItem(CALL_VOICE_KEY)) } catch { return EDGE_VOICE_DEFAULT }
}

export function writeCallVoice(id: string) {
  const safe = resolveVoiceId(id)
  try { localStorage.setItem(CALL_VOICE_KEY, safe) } catch { /* storage may be unavailable */ }
  return safe
}

export function edgeVoiceMeta(id: string): EdgeVoice {
  return EDGE_VOICES.find(x => x.id === resolveVoiceId(id)) || EDGE_VOICES[0]
}

export function edgeVoiceName(id: string): string {
  return edgeVoiceMeta(id).name
}
