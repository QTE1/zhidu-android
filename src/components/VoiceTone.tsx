import { useRef, useState } from 'react'
import { Check, ChevronRight, Volume2 } from 'lucide-react'
import { EDGE_VOICES, edgeVoiceMeta, readCallVoice, writeCallVoice } from '../lib/edgeVoice'
import { edgeTtsAvailable, speakEdgeLine, edgePreviewText } from '../lib/edgeTts'

/** Preview one voice with the same Edge channel; failures stay silent so the picker never blocks. */
export async function previewVoice(id: string) {
  if (!edgeTtsAvailable()) return
  try {
    await speakEdgeLine(id, edgePreviewText(id), new AbortController().signal)
  } catch { /* preview unavailable on this device; ignore */ }
}

interface ToneRowsProps {
  value: string
  onPick: (id: string) => void
  onPreview?: (id: string) => void
  previewId?: string
}

export function VoiceToneRows({ value, onPick, onPreview, previewId }: ToneRowsProps) {
  const current = edgeVoiceMeta(value).id
  return (
    <div data-testid="voice-tone-rows" style={{ display: 'grid', gap: 6 }}>
      {EDGE_VOICES.map(v => (
        <div key={v.id} className="coach-line" data-testid={`voice-tone-${v.id}`} data-selected={v.id === current}
          role="menuitemradio" aria-checked={v.id === current} style={{ cursor: 'pointer' }}
          onClick={() => onPick(v.id)}>
          <span style={{ flex: 1, fontWeight: 600 }}>
            {v.label} <small style={{ color: 'var(--text-muted)', fontWeight: 400 }}>{v.desc}</small>
          </span>
          <button type="button" aria-label="试听" data-testid={`voice-tone-preview-${v.id}`}
            disabled={previewId === v.id}
            onClick={(e) => { e.stopPropagation(); onPreview?.(v.id) }}
            style={{ background: 'transparent', border: 'none', color: 'inherit', padding: 0, display: 'inline-flex' }}>
            <Volume2 size={16} />
          </button>
          {v.id === current && <Check size={16} />}
        </div>
      ))}
    </div>
  )
}

export function useTonePreview() {
  const [previewId, setPreviewId] = useState('')
  const busy = useRef(false)
  const onPreview = async (id: string) => {
    if (busy.current) return
    busy.current = true
    setPreviewId(id)
    await previewVoice(id).catch(() => {})
    busy.current = false
    setPreviewId('')
  }
  return { previewId, onPreview }
}

/** Settings → 模型与语音 entry: a row that expands to the shared roster, with a note on fallback. */
export function VoiceToneSettingsEntry() {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState<string>(() => readCallVoice())
  const { previewId, onPreview } = useTonePreview()
  const pick = (id: string) => setValue(writeCallVoice(id))
  const meta = edgeVoiceMeta(value)
  return (
    <div data-testid="settings-voice-tone">
      <button type="button" className="coach-line" data-testid="settings-voice-tone-btn"
        onClick={() => setOpen(v => !v)}>
        <Volume2 size={18} />语音通话音色
        <small data-testid="settings-voice-tone-current" style={{ color: 'var(--text-muted)', fontWeight: 400 }}>{meta.label} · {meta.desc}</small>
        <ChevronRight size={16} />
      </button>
      {open && (
        <div style={{ display: 'grid', gap: 6, padding: '4px 0 0' }}>
          <VoiceToneRows value={value} onPick={pick} onPreview={onPreview} previewId={previewId} />
          <small>免费在线自然语音；断网或合成失败时自动改用系统朗读，通话和聊天朗读共用这一音色。</small>
        </div>
      )}
    </div>
  )
}
