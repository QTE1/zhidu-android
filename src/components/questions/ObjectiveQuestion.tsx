import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import type { Question } from '../../types/question';
import { gradeObjective, type ObjectiveGradeResult } from '../../lib/grading';
import { getT3StrategicReminder } from '../../lib/roiEngine';
import { RegionDiagram } from './RegionDiagram';
import { MathText } from '../MathText';
import { QuestionAnalysisPanel } from './QuestionAnalysisPanel';
import { useOptionExclude } from '../../lib/optionExclude';

export interface ObjectiveQuestionProps {
  question: Question;
  examFont: boolean;
  actions?: React.ReactNode;
  mockMode?: boolean;
  initialSelected?: string;
  onSelectMockAnswer?: (questionId: string, answer: string) => void;
  onGraded?: (payload: {
    question: Question;
    selectedKey: string;
    result: ObjectiveGradeResult;
  }) => void;
}

function extractOptionKey(optionText: string, index: number): string {
  const m = optionText.trim().match(/^([A-J])(?:[\.\s、]|$)/i);
  if (m) return m[1].toUpperCase();
  return String.fromCharCode(65 + index);
}

function isEditableElement(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  const tag = el?.tagName?.toUpperCase();
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    Boolean(el?.isContentEditable)
  );
}

function hasOpenDialog(): boolean {
  if (typeof document === 'undefined') return false;
  if(document.querySelector('.coach-screen'))return true;
  const appRoot = document.querySelector('[data-modal-open]');
  if (appRoot) {
    return appRoot.getAttribute('data-modal-open') === 'true';
  }
  return Boolean(document.querySelector('[role="dialog"][aria-modal="true"]'));
}

export const ObjectiveQuestion: React.FC<ObjectiveQuestionProps> = ({
  question,
  actions,
  examFont,
  mockMode = false,
  initialSelected = '',
  onSelectMockAnswer,
  onGraded,
}) => {
  const [selectedKey, setSelectedKey] = useState<string>(initialSelected);
  const [gradeResult, setGradeResult] = useState<ObjectiveGradeResult | null>(null);
  const gradedRef = useRef(false);
  const exclude = useOptionExclude(question.id);

  // Sync state when switching questions
  useEffect(() => {
    setSelectedKey(initialSelected);
    setGradeResult(null);
    gradedRef.current = false;
  }, [question.id, initialSelected]);

  const handleChoose = (optKey: string) => {
    if (mockMode) {
      setSelectedKey(optKey);
      onSelectMockAnswer?.(question.id, optKey);
      return;
    }

    // 常规练习先选中，可反复改选；只有确认提交后才判分并锁定。
    if (gradedRef.current || gradeResult !== null) {
      return;
    }
    setSelectedKey(optKey);
  };

  const handleSubmit = () => {
    if (mockMode || !selectedKey || gradedRef.current || gradeResult !== null) return;
    gradedRef.current = true;

    const res = gradeObjective(question, selectedKey);
    setGradeResult(res);
    onGraded?.({
      question,
      selectedKey,
      result: res,
    });
  };

  // Keyboard 1-4 & A-D shortcuts
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if (isEditableElement(e.target) || hasOpenDialog()) return;
      if (!mockMode && gradeResult !== null) return;

      const keyLower = e.key.toLowerCase();
      let idx = -1;
      if (keyLower >= '1' && keyLower <= '4') {
        idx = Number(keyLower) - 1;
      } else if (keyLower >= 'a' && keyLower <= 'd') {
        idx = keyLower.charCodeAt(0) - 97;
      }

      if (idx >= 0 && idx < question.options.length) {
        e.preventDefault();
        const optKey = extractOptionKey(question.options[idx], idx);
        handleChoose(optKey);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const isMath = question.subject === 'math';
  const showT3Reminder =
    gradeResult !== null &&
    !gradeResult.unverified &&
    !gradeResult.isCorrect &&
    question.roiTier === 'T3';
  const t3Message = showT3Reminder ? getT3StrategicReminder(question) : null;

  return (
    <div className="objective space-y-4">
      {/* Stem */}
      <div
        data-testid="question-stem"
        className={`surface-card rounded-[20px] p-4 text-[var(--text-primary)] sm:p-5 ${
          examFont ? 'exam-font' : 'text-[15px] leading-relaxed'
        }`}
      >
        <MathText text={question.stem} isMath={isMath} as="div" />
        <RegionDiagram id={question.id}/>
      </div>

      {actions}
      {/* Options */}
      {gradeResult === null && (
        <div className="option-exclude-bar">
          <span>小技巧：长按选项可排除干扰项，再长按恢复</span>
          {exclude.excludedKeys.length > 0 && (
            <button type="button" data-testid="clear-excluded-options" onClick={() => exclude.clear()}>
              恢复已排除（{exclude.excludedKeys.length}）
            </button>
          )}
        </div>
      )}
      <div className="space-y-2.5" role="group" aria-label="题目选项">
        {question.options.map((optText, idx) => {
          const optKey = extractOptionKey(optText, idx);
          const isPicked = selectedKey === optKey;
          const isEx = gradeResult === null && exclude.isExcluded(optKey);
          const isExpected =
            gradeResult !== null &&
            !gradeResult.unverified &&
            gradeResult.expectedAnswer === optKey;

          let cardClass =
            'surface-card hover:border-[var(--border-strong)]';

          if (mockMode) {
            if (isPicked) {
              cardClass =
                'border-[var(--accent-primary)] bg-[var(--accent-primary)]/10 text-[var(--text-primary)] ring-1 ring-[var(--accent-primary)]/40';
            }
          } else if (gradeResult === null) {
            if (isPicked) {
              cardClass =
                'border-[var(--accent-primary)] bg-[var(--accent-primary)]/10 text-[var(--text-primary)] ring-1 ring-[var(--accent-primary)]/40';
            }
          } else {
            if (gradeResult.unverified) {
              if (isPicked) {
                cardClass = 'border-amber-500/60 bg-amber-500/10';
              }
            } else if (isExpected) {
              cardClass = 'glow-correct bg-emerald-500/[0.06]';
            } else if (isPicked && !gradeResult.isCorrect) {
              cardClass = 'glow-wrong bg-rose-500/[0.06]';
            }
          }

          return (
            <button
              key={`${question.id}_${optKey}_${idx}`}
              type="button"
              aria-pressed={isPicked}
              data-excluded={isEx ? 'true' : 'false'}
              {...(gradeResult === null ? exclude.bind(optKey) : {})}
              onClick={() => handleChoose(optKey)}
              className={`pressable flex w-full items-start justify-between gap-3 rounded-[16px] border px-3.5 py-3 text-left transition-colors sm:px-4 ${cardClass} ${
                examFont ? 'exam-font' : 'text-sm leading-relaxed'
              }${isEx ? ' option-excluded' : ''}`}
            >
              <span className="choice-key">{optKey}</span>
              <div className="min-w-0 flex-1">
                <MathText text={optText.replace(/^[A-J][.、]\s*/i,'')} isMath={isMath} as="span" />
              </div>
              {isEx && <span className="exclude-badge" aria-hidden="true">已排除</span>}

              <div className="mt-0.5 flex shrink-0 items-center gap-1.5">
                {!mockMode && gradeResult !== null && !gradeResult.unverified && isExpected && (
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                )}
                {!mockMode &&
                  gradeResult !== null &&
                  !gradeResult.unverified &&
                  isPicked &&
                  !gradeResult.isCorrect && <XCircle className="h-4 w-4 text-rose-500" />}
                <span className="key-cap caption-micro hidden sm:inline-block rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[var(--text-muted)]">
                  {idx + 1}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {!mockMode && gradeResult === null && (
        <div className="space-y-2">
          {selectedKey && (
            <p className="caption-micro text-center text-[var(--text-muted)]">
              已选中 {selectedKey}，提交前还可以点其他选项修改。
            </p>
          )}
          <button
            type="button"
            data-testid="objective-submit-btn"
            disabled={!selectedKey}
            onClick={handleSubmit}
            className="pressable w-full rounded-xl bg-[var(--accent-primary)] py-2.5 text-sm font-semibold text-white shadow-xs disabled:cursor-not-allowed disabled:opacity-45"
          >
            {selectedKey ? `确认提交（已选 ${selectedKey}）` : '请先选择一个选项'}
          </button>
        </div>
      )}

      {/* Examiner Perspective Analysis, Routine & Per-Question Record */}
      <AnimatePresence>
        {!mockMode && gradeResult !== null && (
          <QuestionAnalysisPanel
            question={question}
            examFont={examFont}
            t3Message={t3Message}
            toneClass={
              gradeResult.unverified
                ? 'border-amber-500/35 bg-amber-500/[0.06]'
                : gradeResult.isCorrect
                  ? 'border-emerald-500/35 bg-emerald-500/[0.04]'
                  : 'border-rose-500/35 bg-rose-500/[0.04]'
            }
            verdictHeader={
              <div className="flex flex-wrap items-center gap-2">
                {gradeResult.unverified ? (
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-700 dark:text-amber-300">
                    <AlertTriangle className="h-4 w-4" />
                    原卷暂无官方答案（待核验 · 本题不计入扣分与连击中断）
                  </span>
                ) : gradeResult.isCorrect ? (
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" />
                    回答正确 · 参考答案：{gradeResult.expectedAnswer}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-rose-700 dark:text-rose-300">
                    <XCircle className="h-4 w-4" />
                    回答错误 · 参考答案：{gradeResult.expectedAnswer} · 已加入错题本
                  </span>
                )}

                <span className="caption-micro rounded-full bg-[var(--bg-card)] px-2.5 py-0.5 border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                  分值 {question.score} 分
                </span>
              </div>
            }
          />
        )}
      </AnimatePresence>
    </div>
  );
};

export default ObjectiveQuestion;
