import { useEffect, useRef, useState } from 'react'
import { useCoach } from '../Coach'
import { createPortal } from 'react-dom'
import type { VocabEntry } from '../../types/storage'
import { parseWordpackImport } from '../../lib/wordpackImport'

type Entry = Omit<VocabEntry, 'id' | 'addedAt' | 'reviewCount' | 'mastered'>

export function WordpackScreen({ onClose, onAdd, known }: { onClose: () => void; onAdd: (entry: Entry) => void; known: string[] }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const sent = useRef(new Set<string>())
  const [message, setMessage] = useState('')
  const page = new URL('wordpack/index.html', document.baseURI)
  if (useCoach()?.plan.p.wordpackEffects) page.searchParams.set('effects','1')

  useEffect(() => {
    const handle = (e: MessageEvent) => {
      if (e.origin !== page.origin || e.source !== frame.current?.contentWindow || !e.data || e.data.type !== 'zhidu-wordpack-import' || typeof e.data.raw !== 'string') return
      let reply = ''
      let ok = false
      try {
        const imported = parseWordpackImport(e.data.raw)
        const existing = new Set([...known, ...sent.current].map((w) => w.trim().toLowerCase()))
        const fresh = imported.filter((w) => !existing.has(w.word.toLowerCase()))
        for (const w of fresh) {
          sent.current.add(w.word.toLowerCase())
          onAdd(w)
        }
        const skipped = imported.length - fresh.length
        ok = true
        reply = fresh.length
          ? `已添加 ${fresh.length} 个词到知渡生词本，跳过 ${skipped} 个已有词（旧记录未覆盖）。`
          : `没有新词要添加，${skipped} 个已有生词均保留原记录。`
      } catch (error) {
        reply = error instanceof Error ? error.message : '无法导入收藏。'
      }
      setMessage(reply)
      frame.current?.contentWindow?.postMessage(
        { type: 'zhidu-wordpack-import-result', ok, message: reply },
        page.origin
      )
    }
    window.addEventListener('message', handle)
    return () => window.removeEventListener('message', handle)
  }, [known, onAdd, page.origin])

  return createPortal(
    <section role="dialog" aria-modal="true" aria-label="每日拆包练词" className="zd-wordpack-screen" data-testid="wordpack-screen">
      <style>{`
        .zd-wordpack-screen{position:fixed;inset:0;z-index:1400;display:flex;flex-direction:column;background:var(--bg-app,#faf8f3);color:var(--text-primary,#181818);padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)}
        .zd-wordpack-screen header{display:flex;align-items:center;gap:10px;padding:.55rem .85rem;border-bottom:1px solid var(--border-subtle,#00000018);background:var(--bg-app,#ffffff);min-height:52px}
        .zd-wordpack-screen header button{min-height:38px;padding:.35rem .75rem;border:1px solid var(--border-strong,#00000028);border-radius:999px;background:var(--bg-subtle,#f4f4f4);color:var(--text-primary,#181818);font:inherit;font-size:.88rem;font-weight:500;cursor:pointer;white-space:nowrap}
        .zd-wordpack-screen header b{font-size:.96rem;white-space:nowrap}
        .zd-wordpack-screen header small{margin-left:auto;font-size:.78rem;color:var(--text-secondary,#555);text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:52vw}
        .zd-wordpack-screen iframe{flex:1;width:100%;min-height:0;border:0;background:#faf8f3}
      `}</style>
      <header>
        <button type="button" onClick={onClose} autoFocus data-testid="wordpack-back-btn">‹ 返回英语</button>
        <b>每日拆包练词</b>
        <small role="status">{message}</small>
      </header>
      <iframe ref={frame} src={page.href} title="知渡拆包练词" />
    </section>,
    document.body
  )
}
