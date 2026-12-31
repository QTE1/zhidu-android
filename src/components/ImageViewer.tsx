import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, ChevronLeft, ChevronRight, Download, ImagePlus, ZoomIn, ZoomOut } from 'lucide-react'
import { android, service } from '../lib/tutor'
import { getImages } from '../lib/imageStore'
import './imageViewer.css'

export interface ViewerState {
  images: string[]
  index: number
}

export function ImageViewer({ state, onClose, onChangeIndex }: { state: ViewerState; onClose: () => void; onChangeIndex: (i: number) => void }) {
  const [scale, setScale] = useState(1)
  const [msg, setMsg] = useState('')
  const touchStart = useRef<number | null>(null)
  const { images, index } = state
  const safeIndex = Math.max(0, Math.min(images.length - 1, index))
  const src = images[safeIndex] || ''

  useEffect(() => { setScale(1); setMsg('') }, [safeIndex])

  useEffect(() => {
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowLeft' && images.length > 1) onChangeIndex((safeIndex - 1 + images.length) % images.length)
      if (e.key === 'ArrowRight' && images.length > 1) onChangeIndex((safeIndex + 1) % images.length)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [images.length, safeIndex, onClose, onChangeIndex])

  const save = async () => {
    if (!src) return
    setMsg('')
    try {
      const filename = `zhidu-${Date.now()}.jpg`
      if (android) {
        await service.saveImage({ filename, data: src })
        setMsg('已保存到相册（Pictures/Zhidu）')
      } else {
        const a = document.createElement('a')
        a.href = src
        a.download = filename
        document.body.appendChild(a)
        a.click()
        a.remove()
        setMsg('已开始下载图片')
      }
    } catch (e) {
      setMsg(e instanceof Error ? e.message : '保存失败，可长按图片保存。')
    }
  }

  return createPortal(
    <div
      className="img-viewer"
      role="dialog"
      aria-modal="true"
      aria-label="图片查看器"
      data-testid="image-viewer"
      onClick={onClose}
      onTouchStart={(e) => { touchStart.current = e.touches[0]?.clientX ?? null }}
      onTouchEnd={(e) => {
        if (touchStart.current == null || images.length < 2) return
        const dx = (e.changedTouches[0]?.clientX ?? touchStart.current) - touchStart.current
        touchStart.current = null
        if (Math.abs(dx) > 48) onChangeIndex(dx < 0 ? (safeIndex + 1) % images.length : (safeIndex - 1 + images.length) % images.length)
      }}
    >
      <div className="img-viewer-top" onClick={(e) => e.stopPropagation()}>
        <span>{safeIndex + 1} / {images.length}</span>
        <div className="img-viewer-top-actions">
          <button type="button" aria-label="缩小" onClick={() => setScale((s) => Math.max(1, +(s - 0.5).toFixed(2)))}><ZoomOut size={19} /></button>
          <button type="button" aria-label="放大" onClick={() => setScale((s) => Math.min(4, +(s + 0.5).toFixed(2)))}><ZoomIn size={19} /></button>
          <button type="button" aria-label="关闭图片查看" data-testid="image-viewer-close" onClick={onClose}><X size={22} /></button>
        </div>
      </div>
      <div className="img-viewer-stage" onClick={(e) => e.stopPropagation()}>
        {images.length > 1 && (
          <button type="button" className="img-viewer-nav prev" aria-label="上一张" onClick={() => onChangeIndex((safeIndex - 1 + images.length) % images.length)}>
            <ChevronLeft size={24} />
          </button>
        )}
        {src && (
          <img
            src={src}
            alt="大图预览"
            data-testid="image-viewer-img"
            style={{ transform: `scale(${scale})` }}
            onClick={() => setScale((s) => (s > 1 ? 1 : 2))}
          />
        )}
        {images.length > 1 && (
          <button type="button" className="img-viewer-nav next" aria-label="下一张" onClick={() => onChangeIndex((safeIndex + 1) % images.length)}>
            <ChevronRight size={24} />
          </button>
        )}
      </div>
      <div className="img-viewer-bottom" onClick={(e) => e.stopPropagation()}>
        {msg && <p>{msg}</p>}
        <button type="button" onClick={() => void save()}><Download size={16} />{android ? '保存到相册' : '下载原图'}</button>
      </div>
    </div>,
    document.body
  )
}

/** Renders persisted image thumbnails in a message bubble plus legacy 〔图片〕 placeholder with re-upload. */
export function MessageImages({
  imageIds,
  legacyTag = false,
  onReupload,
}: {
  imageIds?: string[]
  legacyTag?: boolean
  onReupload?: (dataUrls: string[]) => void
}) {
  const [urls, setUrls] = useState<string[]>([])
  const [viewer, setViewer] = useState<ViewerState | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)
  const [loadingRe, setLoadingRe] = useState(false)

  const load = useCallback(() => {
    let live = true
    if (imageIds && imageIds.length) {
      void getImages(imageIds).then((list) => { if (live) setUrls(list) })
    } else {
      setUrls([])
    }
    return () => { live = false }
  }, [imageIds?.join(',')])

  useEffect(() => load(), [load])

  const handleFiles = async (files: FileList | null) => {
    if (!files || !files.length || !onReupload) return
    setLoadingRe(true)
    try {
      const out: string[] = []
      for (const f of Array.from(files).slice(0, 4)) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const r = new FileReader()
          r.onload = () => resolve(String(r.result || ''))
          r.onerror = () => reject(Error('读取图片失败'))
          r.readAsDataURL(f)
        })
        out.push(dataUrl)
      }
      if (out.length) onReupload(out)
    } finally {
      setLoadingRe(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  if (!urls.length && !legacyTag) return null

  return (
    <div className="msg-images" data-testid="msg-images" onClick={(e) => e.stopPropagation()}>
      {urls.map((u, i) => (
        <button
          type="button"
          key={`${imageIds?.[i] || i}-${i}`}
          className="msg-thumb-btn"
          data-testid="msg-image-thumb"
          aria-label={`查看第 ${i + 1} 张图片`}
          onClick={() => setViewer({ images: urls, index: i })}
        >
          <img src={u} alt={`聊天图片 ${i + 1}`} />
        </button>
      ))}
      {legacyTag && urls.length === 0 && onReupload && (
        <>
          <button
            type="button"
            className="msg-legacy-img"
            data-testid="msg-legacy-reupload"
            disabled={loadingRe}
            onClick={() => fileRef.current?.click()}
          >
            <ImagePlus size={18} />
            <span>{loadingRe ? '正在补传…' : '旧记录未保存原图 · 点此补传'}</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            data-testid="msg-reupload-input"
            onChange={(e) => void handleFiles(e.target.files)}
          />
        </>
      )}
      {legacyTag && urls.length === 0 && !onReupload && (
        <div className="msg-legacy-static">（旧消息图片 · 当时未保存原图）</div>
      )}
      {viewer && (
        <ImageViewer
          state={viewer}
          onClose={() => setViewer(null)}
          onChangeIndex={(i) => setViewer((v) => (v ? { ...v, index: i } : null))}
        />
      )}
    </div>
  )
}
