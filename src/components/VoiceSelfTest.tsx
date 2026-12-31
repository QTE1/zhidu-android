import { useCallback, useEffect, useRef, useState } from 'react'
import { Activity, ChevronRight, Mic } from 'lucide-react'
import { android, service } from '../lib/tutor'
import { detect, glmFlash, type Profile } from '../lib/modelApi'
import {
  buildVoiceSelfTestReport,
  selfTestCloudDenied,
  selfTestHint,
  selfTestStepNames,
  useOfflineVoice,
  voiceSelfTestParams,
  type VoiceSelfTestMeta,
  type VoiceSelfTestStep,
} from '../lib/voiceSpeech'
import { prepareVoicePack, voicePackNeeded, warmVoicePack } from './VoicePack'
import { VoiceToneSettingsEntry } from './VoiceTone'

const errMsg = (e: unknown) => (e instanceof Error ? e.message : '操作失败，请重试')

export function useVoiceSelfTest(p: Profile, opts?: { canStart?: () => boolean; requirePack?: boolean }) {
  const [selfTest, setSelfTest] = useState<VoiceSelfTestStep[] | null>(null)
  const [selfTestMeta, setSelfTestMeta] = useState<VoiceSelfTestMeta | null>(null)
  const [selfTestIface, setSelfTestIface] = useState('')
  const [selfTesting, setSelfTesting] = useState(false)
  const [selfTestCopied, setSelfTestCopied] = useState<'idle' | 'ok' | 'fail'>('idle')
  const busy = useRef(false)
  const canStart = opts?.canStart
  const requirePack = opts?.requirePack !== false
  useEffect(() => { if (useOfflineVoice(p)) void warmVoicePack() }, [p.api])
  const run = useCallback(async () => {
    if (busy.current) return
    if (canStart && !canStart()) return
    if (requirePack && useOfflineVoice(p) && voicePackNeeded()) return
    busy.current = true
    setSelfTesting(true)
    setSelfTest(null)
    setSelfTestCopied('idle')
    setSelfTestIface(`${p.protocol || detect(p.api || glmFlash.api)} · ${p.api || '(未配置)'}`)
    try {
      const r = await service.voiceSelfTest?.(voiceSelfTestParams(p))
      setSelfTest(r?.steps?.length ? r.steps : [{ step: 'error', ok: false, detail: '当前环境不支持语音自检（仅安卓应用内可用）', code: -1 }])
      setSelfTestMeta(r?.meta ?? null)
    } catch (e) {
      setSelfTest([{ step: 'error', ok: false, detail: errMsg(e), code: -1 }])
      setSelfTestMeta(null)
    } finally {
      busy.current = false
      setSelfTesting(false)
    }
  }, [p, canStart, requirePack])
  const copy = useCallback(async () => {
    if (!selfTest) return
    const text = buildVoiceSelfTestReport(selfTest, selfTestMeta ?? undefined, selfTestIface)
    let ok = false
    try { await navigator.clipboard.writeText(text); ok = true } catch {
      try {
        const ta = document.createElement('textarea')
        ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'
        document.body.appendChild(ta); ta.select()
        ok = document.execCommand('copy')
        ta.remove()
      } catch { ok = false }
    }
    setSelfTestCopied(ok ? 'ok' : 'fail')
    setTimeout(() => setSelfTestCopied('idle'), 2500)
  }, [selfTest, selfTestMeta, selfTestIface])
  const clear = useCallback(() => setSelfTest(null), [])
  return { selfTest, selfTestMeta, selfTestIface, selfTesting, selfTestCopied, run, copy, clear }
}
export type VoiceSelfTestController = ReturnType<typeof useVoiceSelfTest>

const chip = { padding: '2px 10px', borderRadius: 999, border: '1px solid currentColor', background: 'transparent', color: 'inherit', fontSize: 12, whiteSpace: 'nowrap' as const }

// Shared on-screen self-diagnostic panel: one glance shows every step's PASS / FAIL / 跳过 + code + detail.
// Original JSON is collapsed by default ("查看原始" inline) so the panel does not take over a phone screen, while
// the one-click copied report still carries every original code/text verbatim.
export function VoiceSelfTestPanel({ p, ctl, inset = true, maxHeight = '42dvh' }: { p: Profile; ctl: VoiceSelfTestController; inset?: boolean; maxHeight?: string }) {
  const { selfTest, selfTestMeta, selfTestIface, selfTestCopied, copy, clear } = ctl
  if (!selfTest) return null
  const offline = useOfflineVoice(p)
  return (
    <div data-testid="voice-selftest-panel" role="status" style={{ margin: inset ? '0 12px 6px' : '2px 0 6px', maxHeight, overflowY: 'auto', fontSize: 12, lineHeight: 1.6, border: '1px solid rgba(128,128,128,.35)', borderRadius: 8, padding: '6px 10px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
        <span style={{ fontWeight: 600 }}>语音自检{offline ? ' · 正在使用本机中文识别' : ''}</span>
        <button type="button" data-testid="voice-selftest-copy" onClick={() => void copy()} style={chip}>{selfTestCopied === 'ok' ? '已复制✓' : selfTestCopied === 'fail' ? '复制失败，请截图' : '一键复制全部报告'}</button>
      </div>
      {selfTestMeta && (
        <div data-testid="selftest-meta" style={{ opacity: 0.75, marginBottom: 4, wordBreak: 'break-all' }}>
          版本 {selfTestMeta.appVersion || '未知'} · {selfTestMeta.device || '未知'} · {selfTestMeta.os || '未知'} · 接口 {selfTestIface}
        </div>
      )}
      {selfTest.map((s, i) => {
        const skipped = !!s.skipped
        const denied = selfTestCloudDenied(s)
        return (
          <div key={i} data-testid={'selftest-step-' + s.step} data-status={skipped ? 'skip' : s.ok ? 'pass' : 'fail'} style={{ color: s.ok || skipped ? 'inherit' : '#c0392b', wordBreak: 'break-all', marginTop: 2 }}>
            <div>
              <span style={{ fontWeight: 600, opacity: skipped ? 0.65 : 1 }}>{skipped ? '跳过（不适用）' : s.ok ? 'PASS' : 'FAIL'} {selfTestStepNames[s.step] || s.step}</span>
              <span style={{ opacity: 0.7 }}>（码 {s.code}{typeof s.ms === 'number' ? `，${s.ms}ms` : ''}）</span>
              <span style={{ opacity: skipped ? 0.75 : 1 }}>：{s.detail}</span>
              {s.raw && (
                <details data-testid={'selftest-raw-box-' + s.step} style={{ display: 'inline', marginLeft: 6, opacity: 0.85 }}>
                  <summary data-testid={'selftest-raw-toggle-' + s.step} style={{ display: 'inline', cursor: 'pointer', opacity: 0.65, fontWeight: 400, color: 'inherit', padding: 0, fontSize: 11 }}>查看原始</summary>
                  <span data-testid={'selftest-raw-' + s.step} style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-all', fontSize: 11 }}>原始：{s.raw}</span>
                </details>
              )}
            </div>
            {!s.ok && !skipped && (
              <div style={{ opacity: 0.9 }}>
                建议：{selfTestHint(s.step)}
                {s.step === 'permission' && android && (
                  <button type="button" className="voice-perm-btn" style={{ ...chip, marginLeft: 8 }} onClick={() => { void service.openPermissionSettings?.() }}>去系统设置开启</button>
                )}
                {denied && android && (
                  <button type="button" data-testid="selftest-cloud-pack-btn" style={{ ...chip, marginLeft: 8 }} onClick={() => prepareVoicePack()}>下载/使用本机中文语音包</button>
                )}
              </div>
            )}
          </div>
        )
      })}
      <button type="button" onClick={() => clear()} style={{ marginTop: 4, fontSize: 11, background: 'transparent', border: 'none', color: 'inherit', opacity: 0.6, textDecoration: 'underline' }}>收起</button>
    </div>
  )
}

// Android-only voice entries for 设置 → 模型与语音: voice pack download/ready status + voice self-diagnostic.
export function VoiceSettingsEntries({ p }: { p: Profile }) {
  const ctl = useVoiceSelfTest(p, { requirePack: false })
  const [pack, setPack] = useState<'check' | 'ready' | 'missing'>('check')
  const checkPack = useCallback(async () => {
    try {
      const status = typeof service.voiceModelStatus === 'function' ? await service.voiceModelStatus() : null
      setPack(status === null || status?.ready ? 'ready' : 'missing')
    } catch { setPack('missing') }
  }, [])
  useEffect(() => {
    if (!android) return
    void checkPack()
    const onChange = () => { void checkPack() }
    window.addEventListener('zhidu-voice-pack-changed', onChange)
    return () => window.removeEventListener('zhidu-voice-pack-changed', onChange)
  }, [checkPack])
  if (!android) return null
  return (
    <div data-testid="settings-voice-section" style={{ display: 'grid', gap: 6 }}>
      <h3>语音</h3>
      <button type="button" className="coach-line" data-testid="settings-voice-pack" onClick={() => prepareVoicePack()}>
        <Mic size={18} />本机中文语音包
        <small data-testid="settings-voice-pack-status" style={{ color: 'var(--text-muted)', fontWeight: 400 }}>{pack === 'check' ? '检查中…' : pack === 'ready' ? '已就绪' : '未下载 · 点击下载'}</small>
        <ChevronRight size={16} />
      </button>
      <VoiceToneSettingsEntry />
      <button type="button" className="coach-line" data-testid="settings-voice-selftest" disabled={ctl.selfTesting} onClick={() => void ctl.run()}>
        <Activity size={18} />{ctl.selfTesting ? '自检中…' : '语音自检'}
        <ChevronRight size={16} />
      </button>
      <VoiceSelfTestPanel p={p} ctl={ctl} inset={false} />
      <small>语音自检逐项检查麦克风权限、录音、云端转写、系统识别组件、系统朗读和本机中文识别。正在使用本机中文识别时，云端转写会自动跳过、不发起请求。</small>
    </div>
  )
}
