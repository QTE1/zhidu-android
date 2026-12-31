import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Eraser, PenTool, Trash2, X } from 'lucide-react';
import type { ThemeMode } from '../../types/storage';

export interface DraftPadProps {
  isOpen: boolean;
  theme: ThemeMode;
  autoClearCanvas: boolean;
  clearTrigger?: string | number;
  onToggleAutoClear: () => void;
  onClose: () => void;
}

export const DraftPad: React.FC<DraftPadProps> = ({
  isOpen,
  theme,
  autoClearCanvas,
  clearTrigger,
  onToggleAutoClear,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const activePointerIdRef = useRef<number | null>(null);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const prevTriggerRef = useRef<string | number | undefined>(clearTrigger);

  const primaryInk = theme === 'dark' ? '#F3F4F6' : '#111827';
  const [selectedColorIndex, setSelectedColorIndex] = useState<0 | 1 | 2>(0);
  const [isEraser, setIsEraser] = useState(false);

  const colors = [
    { label: theme === 'dark' ? '白色画笔' : '黑色画笔', value: primaryInk },
    { label: '蓝色画笔', value: '#2563EB' },
    { label: '红色画笔', value: '#EF4444' },
  ] as const;

  const activeColor = colors[selectedColorIndex].value;

  const clearCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }, []);

  // Initialize and sync canvas resolution cleanly while preserving transparency
  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') {
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;

    const syncCanvasSize = () => {
      const cssW = canvas.clientWidth;
      const cssH = canvas.clientHeight;
      if (cssW <= 0 || cssH <= 0) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.floor(cssW * dpr);
      const targetH = Math.floor(cssH * dpr);

      if (canvas.width === targetW && canvas.height === targetH) {
        return;
      }

      // Preserve existing ink if resizing an already initialized canvas
      let snapshot: HTMLCanvasElement | null = null;
      if (canvas.width > 0 && canvas.height > 0 && typeof document !== 'undefined') {
        snapshot = document.createElement('canvas');
        snapshot.width = canvas.width;
        snapshot.height = canvas.height;
        const snapCtx = snapshot.getContext('2d');
        snapCtx?.drawImage(canvas, 0, 0);
      }

      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, targetW, targetH);
        if (snapshot) {
          ctx.drawImage(snapshot, 0, 0, targetW, targetH);
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };

    syncCanvasSize();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => syncCanvasSize());
      observer.observe(canvas);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', syncCanvasSize);
    return () => window.removeEventListener('resize', syncCanvasSize);
  }, [isOpen]);

  // Auto-clear when question changes and autoClearCanvas is enabled
  useEffect(() => {
    if (prevTriggerRef.current !== clearTrigger) {
      prevTriggerRef.current = clearTrigger;
      if (isOpen && autoClearCanvas) {
        clearCanvas();
      }
    }
  }, [clearTrigger, isOpen, autoClearCanvas, clearCanvas]);

  const getLocalCoords = (
    canvas: HTMLCanvasElement,
    e: React.PointerEvent<HTMLCanvasElement>
  ): { x: number; y: number } => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width > 0 ? canvas.clientWidth / rect.width : 1;
    const scaleY = rect.height > 0 ? canvas.clientHeight / rect.height : 1;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    e.preventDefault();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore in synthetic environments
    }

    const pt = getLocalCoords(canvas, e);
    drawingRef.current = true;
    activePointerIdRef.current = e.pointerId;
    lastPointRef.current = pt;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(
      typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
      2
    );
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const width = isEraser ? 22 : 2.6;
    ctx.globalCompositeOperation = isEraser ? 'destination-out' : 'source-over';
    ctx.fillStyle = isEraser ? 'rgba(0,0,0,1)' : activeColor;
    ctx.strokeStyle = isEraser ? 'rgba(0,0,0,1)' : activeColor;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = width;

    ctx.beginPath();
    ctx.arc(pt.x, pt.y, width / 2, 0, Math.PI * 2);
    ctx.fill();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || activePointerIdRef.current !== e.pointerId) {
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pt = getLocalCoords(canvas, e);
    const prev = lastPointRef.current ?? pt;

    ctx.globalCompositeOperation = isEraser ? 'destination-out' : 'source-over';
    ctx.strokeStyle = isEraser ? 'rgba(0,0,0,1)' : activeColor;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = isEraser ? 22 : 2.6;

    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();

    lastPointRef.current = pt;
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    drawingRef.current = false;
    activePointerIdRef.current = null;
    lastPointRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore in synthetic environments
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.aside
          key="draft-pad-panel"
          aria-label="屏幕草稿画板"
          initial={{ opacity: 0, y: 20, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.96 }}
          transition={{ type: 'spring', bounce: 0, duration: 0.3 }}
          className="glass-surface fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] right-4 z-40 flex h-[min(320px,54dvh)] w-[min(420px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl shadow-[var(--shadow-island)] sm:h-[340px]"
        >
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-2">
            <div className="flex items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-primary)] mr-1">
                <PenTool className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                草稿板
              </span>

              {colors.map((c, idx) => {
                const isActive = !isEraser && selectedColorIndex === idx;
                return (
                  <button
                    key={c.label}
                    type="button"
                    data-color={c.value}
                    aria-label={c.label}
                    title={c.label}
                    onClick={() => {
                      setSelectedColorIndex(idx as 0 | 1 | 2);
                      setIsEraser(false);
                    }}
                    className={`pressable flex h-6 w-6 items-center justify-center rounded-full border transition-all ${
                      isActive
                        ? 'border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/30 scale-105'
                        : 'border-[var(--border-strong)] opacity-80 hover:opacity-100'
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-black/15"
                      style={{ backgroundColor: c.value }}
                    />
                  </button>
                );
              })}

              <button
                type="button"
                aria-pressed={isEraser}
                onClick={() => setIsEraser((v) => !v)}
                className={`pressable inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium ${
                  isEraser
                    ? 'bg-[var(--accent-primary)] text-white'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Eraser className="h-3.5 w-3.5" />
                <span>橡皮擦</span>
              </button>

              <button
                type="button"
                onClick={clearCanvas}
                className="pressable inline-flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] px-2 py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-rose-600 dark:hover:text-rose-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>清空</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[var(--text-secondary)] select-none">
                <input
                  type="checkbox"
                  checked={autoClearCanvas}
                  onChange={onToggleAutoClear}
                  className="h-3.5 w-3.5 rounded accent-[var(--accent-primary)]"
                />
                <span>切题自动清空</span>
              </label>

              <button
                type="button"
                aria-label="关闭草稿画板"
                onClick={onClose}
                className="pressable rounded-full p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Transparent Drawing Surface */}
          <div className="relative flex-1 bg-[var(--bg-card)]/65">
            <canvas
              ref={canvasRef}
              data-testid="draft-pad-canvas"
              aria-label="草稿画板"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={finishStroke}
              onPointerCancel={finishStroke}
              className="canvas-touch-lock block h-full w-full cursor-crosshair"
            />
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
};

export default DraftPad;
