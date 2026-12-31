import {cue} from '../../lib/methods'
import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  BookMarked,
  ChevronDown,
  Compass,
  ExternalLink,
  ListChecks,
} from 'lucide-react';
import type { Question } from '../../types/question';
import { inferFallbackRoutineId, getRoutineById } from '../../data/routines';
import { useRoutineModal } from '../RoutineContext';
import { MathText } from '../MathText';
import { SPRING_SNAPPY } from '../../lib/motion';

export interface QuestionRoutineCardProps {
  question: Question;
}

export const QuestionRoutineCard: React.FC<QuestionRoutineCardProps> = ({
  question,
}) => {
  const { openRoutine } = useRoutineModal();
  const [expanded, setExpanded] = useState(false);
  const isMath = question.subject === 'math';
  const resolvedId = question.routineId || inferFallbackRoutineId(question);
  const routine = useMemo(() => getRoutineById(resolvedId), [resolvedId]);

  if (!routine) return null;

  return (
    <div
      data-testid="question-routine-card"
      className="rounded-[16px] bg-indigo-500/[0.06] dark:bg-indigo-400/[0.09] px-3.5 py-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-indigo-500/14 px-2.5 py-0.5 text-xs font-bold text-indigo-700 dark:text-indigo-300">
            <Compass className="h-3.5 w-3.5" />
            解题方法
          </span>
          <span className="text-xs sm:text-sm font-semibold text-[var(--text-primary)] truncate">
            <MathText text={routine.title} isMath={isMath}/>
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            className="pressable inline-flex items-center gap-0.5 rounded-full bg-[var(--bg-card)] px-2.5 py-1 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 shadow-xs"
          >
            <span>{expanded ? '收起套路' : '展开步骤'}</span>
            <ChevronDown
              className={`h-3 w-3 transition-transform duration-200 ${
                expanded ? 'rotate-180' : ''
              }`}
            />
          </button>

          <button
            type="button"
            onClick={() => openRoutine(routine.id)}
            className="pressable inline-flex items-center gap-1 rounded-full bg-[var(--bg-card)] px-2.5 py-1 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 shadow-xs hover:bg-indigo-500/10"
          >
            <BookMarked className="h-3 w-3" />
            <span>套路总览</span>
            <ExternalLink className="h-3 w-3 opacity-75" />
          </button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            key="routine-body"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={SPRING_SNAPPY}
            className="overflow-hidden"
          >
            <div className="mt-2.5 space-y-2.5 border-t border-indigo-500/15 pt-2.5">
              <div className="method-path"><MathText text={cue(question)} isMath={isMath}/></div>
              <details className="extras"><summary>完整步骤与易错点</summary>
              <div className="text-xs leading-relaxed text-[var(--text-secondary)]">
                <span className="font-semibold text-[var(--text-primary)]">看到啥特征：</span>
                <MathText text={routine.signals[0] ?? ''} isMath={isMath} as="span" />
              </div>

              {/* Concrete Step-by-Step Playbook */}
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-primary)]">
                  <ListChecks className="h-3.5 w-3.5 text-indigo-500" />
                  <span>通用几步走：</span>
                </div>
                <ol className="space-y-1 pl-4 text-xs leading-relaxed text-[var(--text-secondary)] list-decimal">
                  {routine.steps.map((step, i) => (
                    <li key={i}>
                      <MathText text={step} isMath={isMath} as="span" />
                    </li>
                  ))}
                </ol>
              </div>

              {/* Common Traps */}
              {routine.traps.length > 0 && (
                <div className="flex items-start gap-1.5 rounded-xl bg-[var(--bg-card)] px-2.5 py-2 text-xs leading-relaxed text-amber-800 dark:text-amber-200 border border-amber-500/20">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                  <div>
                    <span className="font-semibold">别踩这坑：</span>
                    <MathText text={routine.traps[0]} isMath={isMath} as="span" />
                  </div>
                </div>
              )}
              </details>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default QuestionRoutineCard;
