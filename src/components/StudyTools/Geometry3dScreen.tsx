import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

/** 知渡 · 3D模型（专升本空间几何3D，自包含离线页，主题跟随 App 深浅色）。 */
export function Geometry3dScreen({ onClose }: { onClose: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const currentTheme = () => (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light')
  const page = new URL('geometry3d/index.html', document.baseURI)
  page.searchParams.set('theme', currentTheme())

  useEffect(() => {
    const push = () => {
      frame.current?.contentWindow?.postMessage({ type: 'zhidu-geo-theme', theme: currentTheme() }, page.origin)
    }
    // 初始主题已随 URL 传入；iframe 加载完成后再补发一次，确保生效
    const onLoad = () => push()
    const el = frame.current
    el?.addEventListener('load', onLoad)
    // App 切换深浅色时实时同步给 iframe
    const observer = new MutationObserver(push)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => { el?.removeEventListener('load', onLoad); observer.disconnect() }
  }, [page.origin])

  return createPortal(
    <section role="dialog" aria-modal="true" aria-label="3D模型" className="zd-geo3d-screen" data-testid="geo3d-screen">
      <style>{`
        .zd-geo3d-screen{position:fixed;inset:0;z-index:1400;display:flex;flex-direction:column;background:var(--bg-app,#fff);color:var(--text-primary,#181818);padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)}
        .zd-geo3d-screen header{display:flex;align-items:center;gap:10px;padding:.55rem .85rem;border-bottom:1px solid var(--border-subtle,#00000018);background:var(--bg-app,#fff);min-height:52px}
        .zd-geo3d-screen header button{min-height:38px;padding:.35rem .75rem;border:1px solid var(--border-strong,#00000028);border-radius:999px;background:var(--bg-subtle,#f4f4f4);color:var(--text-primary,#181818);font:inherit;font-size:.88rem;font-weight:500;cursor:pointer;white-space:nowrap}
        .zd-geo3d-screen header b{font-size:.96rem;white-space:nowrap}
        .zd-geo3d-screen header small{margin-left:auto;font-size:.78rem;color:var(--text-secondary,#555);text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:52vw}
        .zd-geo3d-screen iframe{flex:1;width:100%;min-height:0;border:0;background:var(--bg-app,#fff)}
      `}</style>
      <header>
        <button type="button" onClick={onClose} autoFocus data-testid="geo3d-back-btn">‹ 返回</button>
        <b>3D模型</b>
        <small>空间几何 · 可转动 · 离线</small>
      </header>
      <iframe ref={frame} src={page.href} title="知渡3D模型" data-testid="geo3d-frame" />
    </section>,
    document.body
  )
}