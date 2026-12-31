import { useEffect, useRef, type RefObject } from 'react'

type ElRef = RefObject<HTMLElement | null>

/** 切题后把题目顶部滚到视口上方；留出少量余量，避免被粘性顶栏盖住。 */
export function scrollQuestionTop(el: HTMLElement | null, switching = false): void {
  if (!el || typeof window === 'undefined') return
  const rect = el.getBoundingClientRect()
  const header = Math.max(0, document.querySelector('.study-top')?.getBoundingClientRect().bottom ?? 0)
  // Keep the first screen's controls visible when enough of the question fits.
  // After a switch, align the question just below the actual sticky header.
  if (!switching && rect.top >= header && rect.top <= window.innerHeight * .38) return
  if (document.activeElement?.matches('input[type="search"], .module-header input')) return
  const top = Math.max(0, rect.top + window.scrollY - header - 8)
  window.scrollTo({ top, behavior: 'instant' as ScrollBehavior })
}

/**
 * 切题/换组/交卷翻页后自动把当前题目回顶。
 * @param ref 题目容器 ref
 * @param activeKey 当前题目（或组）的唯一标识，变化即触发
 * @param enabled 关闭时不滚动（如处于选专项/选考点等非答题视图）
 */
export function useScrollQuestionTop(
  ref: ElRef,
  activeKey: unknown,
  enabled = true
): void {
  const previous = useRef<unknown>(undefined)
  useEffect(() => {
    if (!enabled) {
      previous.current = undefined
      return
    }
    const raf = requestAnimationFrame(() => {
      scrollQuestionTop(ref.current, previous.current !== undefined && previous.current !== activeKey)
      previous.current = activeKey
    })
    return () => cancelAnimationFrame(raf)
  }, [activeKey, enabled, ref])
}
