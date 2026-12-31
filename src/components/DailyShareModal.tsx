import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy, Download, Image as ImageIcon, Loader2, Share2, Sparkles, Type, X } from 'lucide-react'
import { android, service } from '../lib/tutor'
import {
  buildShareText,
  collectTodaySummary,
  generateDailyContent,
  renderDailyPoster,
  type DailyPlanContent,
} from '../lib/dailyShare'
import type { AppState } from '../types/storage'
import type { Question } from '../types/question'
import './dailyShareModal.css'

export interface DailyShareModalProps {
  open: boolean
  onClose: () => void
  appState: AppState
  bank: Question[]
  settings: Parameters<typeof generateDailyContent>[0]
}

function toBase64FromDataUrl(dataUrl: string): string {
  const idx = dataUrl.indexOf(',')
  return idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl
}

export const DailyShareModal: React.FC<DailyShareModalProps> = ({ open, onClose, appState, bank, settings }) => {
  const today = useMemo(() => (open ? collectTodaySummary(appState, bank) : null), [open, appState, bank])
  const [content, setContent] = useState<DailyPlanContent | null>(null)
  const [poster, setPoster] = useState('')
  const [tab, setTab] = useState<'poster' | 'text'>('poster')
  const [notice, setNotice] = useState('')
  const [copied, setCopied] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const renderSeq = useRef(0)

  useEffect(() => {
    if (!open || !today) return
    setTab('poster')
    setNotice('')
    setCopied(false)
    const ctrl = new AbortController()
    abortRef.current = ctrl

    generateDailyContent(settings, today, ctrl.signal)
      .then((next) => {
        if (ctrl.signal.aborted) return
        if (next.source === 'ai') setContent(next)
      })
      .catch(() => {})

    return () => { ctrl.abort(); abortRef.current = null }
  }, [open, today, settings])

  // Local preview first, then AI upgrade
  useEffect(() => {
    if (!open || !today) return
    let cancelled = false
    const seq = ++renderSeq.current
    import('../lib/dailyShare').then(({ buildLocalDailyContent }) => {
      if (cancelled || seq !== renderSeq.current) return
      const local = buildLocalDailyContent(today)
      setContent((cur) => (cur && cur.source === 'ai' ? cur : local))
      void renderDailyPoster(today, local).then((url) => {
        if (!cancelled && seq === renderSeq.current) setPoster(url)
      })
    })
    return () => { cancelled = true }
  }, [open, today])

  useEffect(() => {
    if (!open || !today || !content || content.source !== 'ai') return
    let cancelled = false
    renderDailyPoster(today, content).then((url) => {
      if (!cancelled) setPoster(url)
    }).catch(() => {})
    return () => { cancelled = true }
  }, [content, open, today])

  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey) }
  }, [open, onClose])

  if (!open || !today || !content) return null

  const shareText = buildShareText(today, content)
  const filename = `知渡今日日报-${new Date().getMonth() + 1}月${new Date().getDate()}日.png`

  const downloadImage = (dataUrl: string) => {
    const a = document.createElement('a')
    a.href = dataUrl
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
  }

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const ta = document.createElement('textarea')
      ta.value = text
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      ta.remove()
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }

  const handleSharePoster = async () => {
    setNotice('')
    if (!poster) { setNotice('长图还在生成，请稍等半秒再试。'); return }
    if (android) {
      try {
        await service.share({ filename, data: toBase64FromDataUrl(poster), text: shareText })
        return
      } catch (e) {
        setNotice('系统分享面板未打开（' + (e instanceof Error ? e.message : String(e)) + '），已为你改用保存图片。')
      }
    }
    downloadImage(poster)
    await copyText(shareText)
    setNotice('长图已下载、文字已复制：在微信里把长图发给好友，再粘贴这段文字即可。')
  }

  const handleShareText = async () => {
    setNotice('')
    if (android) {
      try {
        await service.share({ filename: '', data: '', text: shareText })
        return
      } catch (e) {
        setNotice('系统分享面板未打开，已为你复制文字。')
      }
    }
    await copyText(shareText)
    setNotice('已复制今日日报文字，直接粘贴到微信聊天框发送给好友即可。')
  }

  const handleSave = async () => {
    if (!poster) return
    if (android) {
      try {
        await service.saveImage({ filename, data: toBase64FromDataUrl(poster) })
        setNotice('已保存到手机相册（Pictures/Zhidu）。')
        return
      } catch (e) {
        setNotice('保存相册失败：' + (e instanceof Error ? e.message : String(e)))
        return
      }
    }
    downloadImage(poster)
    setNotice('长图已开始下载。')
  }

  return (
    <div className="daily-share-overlay" role="dialog" aria-modal="true" aria-label="今日学习分享" data-testid="daily-share-modal" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="daily-share-dialog">
        <div className="daily-share-head">
          <div>
            <b>分享今天的学习</b>
            <small>{content.source === 'ai' ? <><Sparkles size={12} /> AI 已结合今日数据写好总结与明日规划</> : '本地实时统计 · 可分享给微信好友'}</small>
          </div>
          <button type="button" aria-label="关闭分享弹窗" onClick={onClose}><X size={20} /></button>
        </div>

        <div className="daily-share-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'poster'} className={tab === 'poster' ? 'active' : ''} data-testid="share-tab-poster" onClick={() => setTab('poster')}><ImageIcon size={15} />长图海报</button>
          <button type="button" role="tab" aria-selected={tab === 'text'} className={tab === 'text' ? 'active' : ''} data-testid="share-tab-text" onClick={() => setTab('text')}><Type size={15} />文字版</button>
        </div>

        <div className="daily-share-body">
          {tab === 'poster' ? (
            poster ? <img src={poster} alt="今日学习日报长图" className="daily-share-poster" data-testid="daily-share-poster" /> : (
              <div className="daily-share-loading"><Loader2 className="spin-icon" />正在绘制长图…</div>
            )
          ) : (
            <pre className="daily-share-text" data-testid="daily-share-text">{shareText}</pre>
          )}
        </div>

        {notice && <p className="daily-share-notice" data-testid="daily-share-notice">{notice}</p>}

        <div className="daily-share-actions">
          {tab === 'poster' ? (
            <>
              <button type="button" className="share-secondary" onClick={() => void handleSave()}><Download size={16} />{android ? '保存相册' : '下载图片'}</button>
              <button type="button" className="share-primary" data-testid="share-poster-btn" onClick={() => void handleSharePoster()}><Share2 size={16} />分享给微信好友</button>
            </>
          ) : (
            <>
              <button type="button" className="share-secondary" onClick={() => void copyText(shareText)}>{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? '已复制' : '复制文字'}</button>
              <button type="button" className="share-primary" data-testid="share-text-btn" onClick={() => void handleShareText()}><Share2 size={16} />微信发送文字版</button>
            </>
          )}
        </div>
        <p className="daily-share-hint">点「分享」会调起手机系统面板，选择「微信 → 发送给朋友」即可发给指定好友。</p>
      </div>
    </div>
  )
}
