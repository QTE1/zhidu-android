import { useCallback, useEffect, useRef, useState } from 'react'
import './optionExclude.css'

export const LONG_PRESS_MS = 450
export const MOVE_CANCEL_PX = 10
export const CLICK_SUPPRESS_MS = 800

const excludedMap = new Map<string, Set<string>>()
const listeners = new Map<string, Set<() => void>>()

function notify(qid: string) {
  const set = listeners.get(qid)
  if (set) for (const fn of set) fn()
}

export function isOptionExcluded(qid: string, optKey: string): boolean {
  return excludedMap.get(qid)?.has(optKey) || false
}

export function excludedCount(qid: string): number {
  return excludedMap.get(qid)?.size || 0
}

export function toggleOptionExcluded(qid: string, optKey: string): boolean {
  let set = excludedMap.get(qid)
  if (!set) { set = new Set(); excludedMap.set(qid, set) }
  let next = false
  if (set.has(optKey)) { set.delete(optKey); next = false } else { set.add(optKey); next = true }
  if (set.size === 0) excludedMap.delete(qid)
  notify(qid)
  return next
}

export function clearOptionExcluded(qid: string): void {
  if (excludedMap.has(qid)) { excludedMap.delete(qid); notify(qid) }
}

/** Pure helper for unit tests: converts option index to A/B/C/D key. */
export function optionKeyFromIndex(index: number): string {
  return String.fromCharCode(65 + index)
}

export interface ExcludeHandlers {
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void
  onPointerMove: (e: React.PointerEvent<HTMLElement>) => void
  onPointerUp: (e: React.PointerEvent<HTMLElement>) => void
  onPointerCancel: (e: React.PointerEvent<HTMLElement>) => void
  onPointerLeave: (e: React.PointerEvent<HTMLElement>) => void
  onContextMenu: (e: React.MouseEvent<HTMLElement>) => void
  onClickCapture: (e: React.MouseEvent<HTMLElement>) => void
}

export function useOptionExclude(qid: string | undefined) {
  const [, setTick] = useState(0)
  const timer = useRef<number>(0)
  const start = useRef<{ x: number; y: number; key: string } | null>(null)
  const suppressUntil = useRef(0)

  useEffect(() => {
    if (!qid) return
    const fn = () => setTick((n) => n + 1)
    let set = listeners.get(qid)
    if (!set) { set = new Set(); listeners.set(qid, set) }
    set.add(fn)
    return () => {
      set!.delete(fn)
      if (timer.current) { window.clearTimeout(timer.current); timer.current = 0 }
    }
  }, [qid])

  const clearTimer = useCallback(() => {
    if (timer.current) { window.clearTimeout(timer.current); timer.current = 0 }
    start.current = null
  }, [])

  const bind = useCallback((optKey: string): ExcludeHandlers => ({
    onPointerDown: (e) => {
      if (!qid) return
      if (e.button !== undefined && e.button !== 0) return
      clearTimer()
      start.current = { x: e.clientX, y: e.clientY, key: optKey }
      timer.current = window.setTimeout(() => {
        timer.current = 0
        start.current = null
        suppressUntil.current = Date.now() + CLICK_SUPPRESS_MS
        toggleOptionExcluded(qid, optKey)
        try { navigator.vibrate?.(20) } catch { /* ignore */ }
      }, LONG_PRESS_MS)
    },
    onPointerMove: (e) => {
      if (!start.current) return
      const dx = Math.abs(e.clientX - start.current.x)
      const dy = Math.abs(e.clientY - start.current.y)
      if (Math.max(dx, dy) > MOVE_CANCEL_PX) clearTimer()
    },
    onPointerUp: clearTimer,
    onPointerCancel: clearTimer,
    onPointerLeave: clearTimer,
    onContextMenu: (e) => { e.preventDefault() },
    onClickCapture: (e) => {
      if (suppressUntil.current > Date.now()) {
        e.preventDefault()
        e.stopPropagation()
        suppressUntil.current = 0
      }
    },
  }), [qid, clearTimer])

  return {
    bind,
    isExcluded: useCallback((key: string) => (qid ? isOptionExcluded(qid, key) : false), [qid]),
    excludedKeys: (qid ? Array.from(excludedMap.get(qid) || []) : []),
    clear: useCallback(() => { if (qid) clearOptionExcluded(qid) }, [qid]),
  }
}
