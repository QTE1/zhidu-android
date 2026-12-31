import React, { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import { Bookmark, BookmarkCheck, Sparkles, Trophy, X } from 'lucide-react';
import type { Subject } from '../types/question';
import { playCorrectChord, playKillSweep } from '../lib/audio';
import { SPRING_ISLAND, SPRING_SNAPPY } from '../lib/motion';
import { MathText } from './MathText';

export interface IslandPayload {
  id: string;
  kind: 'correct' | 'kill' | 'milestone';
  title: string;
  scoreDelta: number;
  moduleName?: string;
  estimatedScore: number;
  gapTo120: number;
  combo: number;
  xpGain: number;
  questionId?: string;
  moduleId?: string;
  subject?: Subject;
  cheatTip?: string;
  isMetallic?: boolean;
}

export interface ComboBadgeProps {
  combo: number;
  bestCombo?: number;
  className?: string;
}

export const ComboBadge: React.FC<ComboBadgeProps> = ({
  combo,
  bestCombo,
  className = '',
}) => {
  if (combo < 1) {
    return null;
  }

  const isTenPlus = combo >= 10;
  const isFivePlus = combo >= 5;

  const toneClass = isTenPlus
    ? 'bg-amber-500/18 text-amber-600 dark:text-amber-300 shadow-[0_0_16px_rgba(255,159,10,0.22)]'
    : isFivePlus
      ? 'bg-amber-500/14 text-amber-700 dark:text-amber-300'
      : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300';

  return (
    <motion.div
      data-testid="combo-badge"
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={SPRING_SNAPPY}
      title={
        typeof bestCombo === 'number' && bestCombo > 0
          ? `当前连击 x${combo}（历史最高 x${bestCombo}）`
          : `当前连击 x${combo}`
      }
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums select-none ${toneClass} ${className}`}
    >
      <span aria-hidden="true">🔥</span>
      <span>x{combo}</span>
    </motion.div>
  );
};

export interface DynamicIslandProps {
  payload: IslandPayload | null;
  muted: boolean;
  isTipSaved?: boolean;
  onSaveTip?: (payload: IslandPayload) => void;
  onDismiss: () => void;
}

export const DynamicIsland: React.FC<DynamicIslandProps> = ({
  payload,
  muted,
  isTipSaved = false,
  onSaveTip,
  onDismiss,
}) => {
  const dismissRef=useRef(onDismiss)
  dismissRef.current=onDismiss
  const triggeredIdRef = useRef<string | null>(null);

  const isMilestone = Boolean(
    payload && (payload.isMetallic || payload.kind === 'milestone')
  );

  // Trigger audio + confetti on the same frame that a new payload arrives
  useEffect(() => {
    if (!payload || typeof window === 'undefined') {
      return;
    }
    if (triggeredIdRef.current === payload.id) {
      return;
    }
    triggeredIdRef.current = payload.id;

    if (payload.kind === 'kill') {
      playKillSweep(muted);
    } else {
      playCorrectChord(payload.combo, muted);
    }

    try {
      const milestoneBurst =
        payload.isMetallic || payload.kind === 'milestone';
      if (!milestoneBurst) return;
      void confetti({
        particleCount: 35,
        spread: 60,
        origin: { y: 0.12 },
        disableForReducedMotion: true,
        colors: ['#eed1a1','#d27c4d','#2a9c86','#6dba9e'],
      });
    } catch {
      // Ignore canvas-confetti errors in restricted environments
    }
  }, [payload, muted]);

  // Touch browsers keep synthetic hover/focus after a tap. Only reset the
  // timer for a new notice, never for a parent render or focus change.
  useEffect(() => {
    if(!payload)return
    const timer=window.setTimeout(()=>dismissRef.current(),payload.cheatTip?4500:2800)
    return () => window.clearTimeout(timer);
  }, [payload?.id]);

  const milestoneBadgeText = payload && payload.xpGain>0 ? '+'+payload.xpGain+' XP' : null;


  return (
    <div className="verdict-notice pointer-events-none fixed inset-x-0 z-[35] flex justify-center px-3">
      <AnimatePresence mode="wait">
        {payload && (
          <motion.div
            key={payload.id}
            data-testid="dynamic-island"
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: -16, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.93 }}
            transition={SPRING_ISLAND}
            className={`pointer-events-auto w-full max-w-xl rounded-[26px] px-4 py-3 ${
              isMilestone ? 'metallic-banner' : 'ios-island'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <div
                  className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                    isMilestone
                      ? 'bg-amber-500/25 text-amber-700 dark:text-amber-200'
                      : 'bg-emerald-400/18 text-emerald-400'
                  }`}
                >
                  {isMilestone ? (
                    <Trophy className="h-4 w-4" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold tracking-tight">
                      {payload.title}
                    </span>

                    {payload.combo >= 1 && (
                      <span
                        className={`caption-micro inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold tabular-nums ${
                          isMilestone
                            ? 'bg-black/8 dark:bg-white/12'
                            : 'bg-white/12 text-white/95'
                        }`}
                      >
                        {payload.combo+' 连击'}
                      </span>
                    )}

                    {milestoneBadgeText && (
                      <span
                        className={`caption-micro inline-flex items-center rounded-full px-2 py-0.5 font-semibold tabular-nums ${
                          isMilestone
                            ? 'bg-amber-500/20'
                            : 'bg-white/12 text-amber-300'
                        }`}
                      >
                        {milestoneBadgeText}
                      </span>
                    )}
                  </div>

                  <div
                    className={`mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums ${
                      isMilestone ? 'opacity-90' : 'text-white/75'
                    }`}
                  >
                    {payload.scoreDelta > 0 && (
                      <span
                        className={`font-semibold ${
                          isMilestone
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : 'text-emerald-400'
                        }`}
                      >
                        +{payload.scoreDelta} 分
                      </span>
                    )}
                    <span>
                      
                      题库进度预估 {payload.estimatedScore}/150
                    </span>
                    <span className="font-medium hidden sm:inline">
                      {payload.gapTo120 <= 0
                        ? '题库进度达到 120'
                        : `距进度 120 还差 ${payload.gapTo120} 分`}
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                aria-label="关闭灵动岛"
                onClick={onDismiss}
                className={`pressable shrink-0 rounded-full p-1 ${
                  isMilestone
                    ? 'opacity-70 hover:opacity-100 hover:bg-black/8 dark:hover:bg-white/12'
                    : 'text-white/70 hover:text-white hover:bg-white/12'
                }`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {payload.cheatTip && (
              <div
                className={`mt-2.5 flex items-center justify-between gap-2 rounded-[16px] border px-3 py-2 ${
                  isMilestone
                    ? 'border-black/10 dark:border-white/12 bg-black/[0.04] dark:bg-white/[0.05]'
                    : 'border-white/12 bg-white/[0.08] text-white/90'
                }`}
              >
                <div className="text-xs leading-relaxed min-w-0 flex-1">
                  <span className="font-semibold mr-1.5">提示</span>
                  <MathText
                    text={payload.cheatTip}
                    isMath={payload.subject !== 'eng'}
                  />
                </div>
                {onSaveTip && (
                  <button
                    type="button"
                    onClick={() => onSaveTip(payload)}
                    className={`pressable shrink-0 inline-flex items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      isTipSaved
                        ? isMilestone
                          ? 'bg-emerald-500/18 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                          : 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/30'
                        : isMilestone
                          ? 'bg-[var(--bg-card)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                          : 'bg-white/14 text-white hover:bg-white/20'
                    }`}
                  >
                    {isTipSaved ? (
                      <>
                        <BookmarkCheck className="h-3.5 w-3.5" />
                        <span>已收藏锦囊</span>
                      </>
                    ) : (
                      <>
                        <Bookmark className="h-3.5 w-3.5" />
                        <span>收藏锦囊</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default DynamicIsland;
