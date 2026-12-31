import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { Check, CheckCircle2, Tag, XCircle } from 'lucide-react';
import type { Question } from '../../types/question';
import {
  gradeErrorCorrection,
  parseErrorCorrSpans,
  type ErrorCorrGradeResult,
} from '../../lib/grading';
import { QuestionAnalysisPanel } from './QuestionAnalysisPanel';

export interface ErrorCorrectionQuestionProps {
  question: Question;
  examFont: boolean;
  mockMode?: boolean;
  initialAnswer?: string;
  onSelectMockAnswer?: (questionId: string, encodedAnswer: string) => void;
  onGraded?: (payload: {
    question: Question;
    selectedLetter: string;
    userFix: string;
    result: ErrorCorrGradeResult;
  }) => void;
}

export const ErrorCorrectionQuestion: React.FC<ErrorCorrectionQuestionProps> = ({
  question,
  examFont,
  mockMode = false,
  initialAnswer = '',
  onSelectMockAnswer,
  onGraded,
}) => {
  const spans = useMemo(() => parseErrorCorrSpans(question.stem), [question.stem]);

  const initialParts = useMemo(() => {
    if (!initialAnswer || !initialAnswer.includes('|')) {
      return { letter: null as string | null, fix: '' };
    }
    const idx = initialAnswer.indexOf('|');
    return {
      letter: initialAnswer.slice(0, idx).toUpperCase(),
      fix: initialAnswer.slice(idx + 1),
    };
  }, [initialAnswer]);

  const [activeLetter, setActiveLetter] = useState<string | null>(initialParts.letter);
  const [fixInput, setFixInput] = useState<string>(initialParts.fix);
  const [gradeResult, setGradeResult] = useState<ErrorCorrGradeResult | null>(null);
  const [submitted, setSubmitted] = useState<{ letter: string; fix: string } | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setActiveLetter(initialParts.letter);
    setFixInput(initialParts.fix);
    setGradeResult(null);
    setSubmitted(null);
    // Only reset local draft when switching to a different question
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question.id]);

  useEffect(() => {
    if (activeLetter && (!gradeResult || mockMode)) {
      const id = window.requestAnimationFrame(() => {
        inputRef.current?.focus({ preventScroll: true });
      });
      return () => window.cancelAnimationFrame(id);
    }
    return undefined;
  }, [activeLetter, gradeResult, mockMode]);

  const handleSpanClick = (letter: string) => {
    if (!mockMode && gradeResult !== null) return;
    const changed = activeLetter !== letter;
    setActiveLetter(letter);
    if (!mockMode || changed) {
      setFixInput('');
      if (mockMode && changed) {
        onSelectMockAnswer?.(question.id, '');
      }
    }
  };

  const handleSubmitFix = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLetter) return;
    const trimmed = fixInput.trim();
    // Ignore empty / whitespace-only submissions cleanly
    if (!trimmed) return;

    if (mockMode) {
      onSelectMockAnswer?.(question.id, `${activeLetter}|${trimmed}`);
      return;
    }

    if (gradeResult !== null) return;
    setSubmitted({ letter: activeLetter, fix: trimmed });
    const res = gradeErrorCorrection(question, activeLetter, trimmed);
    setGradeResult(res);
    onGraded?.({
      question,
      selectedLetter: activeLetter,
      userFix: trimmed,
      result: res,
    });
  };

  const formatScoreLabel = (res: ErrorCorrGradeResult): string => {
    if (res.locationCorrect && res.fixCorrect) {
      return `得 ${res.scoreEarned} / ${res.maxScore} 分（满分）`;
    }
    if (res.locationCorrect) {
      return `选对位置得 ${res.scoreEarned} / ${res.maxScore} 分（改词未命中）`;
    }
    return `得 0 / ${res.maxScore} 分（位置错误）`;
  };

  return (
    <div className="space-y-4">
      <div className="surface-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="caption-micro text-[var(--text-muted)]">
            第 1 步：点击下方带下划线的错误短语（A–D） · 第 2 步：在句子下方的作答区输入改正后的词，点「确定」或回车（多余词填「删掉」）
          </span>
          {gradeResult && question.subTag && (
            <span className="caption-micro inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/12 px-2.5 py-0.5 font-semibold text-amber-700 dark:text-amber-300">
              <Tag className="h-3 w-3" />
              {question.subTag}
            </span>
          )}
        </div>

        {/* Inline Sentence with Clickable Spans & Anchored Capsule Input */}
        <div
          data-testid="question-stem"
          className={`py-1 leading-[2.4] text-[var(--text-primary)] ${
            examFont ? 'exam-font' : 'text-base'
          }`}
        >
          {spans.map((seg, idx) => {
            if (!seg.isSpan || !seg.letter) {
              return <React.Fragment key={idx}>{seg.text}</React.Fragment>;
            }

            const letter = seg.letter;
            const isSelected = activeLetter === letter;
            const isExpectedSpan = gradeResult?.expectedLetter === letter;

            let spanTone =
              'border-b-2 border-[var(--border-strong)] bg-[var(--bg-subtle)] hover:border-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/10';
            if (gradeResult) {
              if (isExpectedSpan && gradeResult.locationCorrect && gradeResult.fixCorrect) {
                spanTone = 'glow-correct border-b-2 border-emerald-500 bg-emerald-500/12';
              } else if (isExpectedSpan) {
                spanTone = 'border-b-2 border-emerald-500 bg-emerald-500/12';
              } else if (isSelected && !gradeResult.locationCorrect) {
                spanTone = 'glow-wrong border-b-2 border-rose-500 bg-rose-500/12';
              }
            } else if (isSelected) {
              spanTone =
                'border-b-2 border-[var(--accent-primary)] bg-[var(--accent-primary)]/14 text-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/25';
            }

            return (
              <span key={`${question.id}_${letter}_${idx}`} className="inline-block mx-1 align-baseline">
                <button
                  type="button"
                  onClick={() => handleSpanClick(letter)}
                  className={`pressable inline-flex items-baseline gap-1 rounded-md px-1.5 py-0.5 transition-colors ${spanTone}`}
                >
                  <span className="underline decoration-dotted underline-offset-4">
                    {seg.text}
                  </span>
                  <span className="caption-micro font-bold opacity-75">
                    ({letter})
                  </span>
                </button>
              </span>
            );
          })}
        </div>

        {/* 固定内联作答区：在句子下方占位，不遮挡题干与说明 */}
        {(mockMode || gradeResult === null) && (
          activeLetter ? (
            <form
              onSubmit={handleSubmitFix}
              data-testid="error-correction-answer-form"
              className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3 sm:p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[var(--text-primary)]">
                  已选错误处：
                  <span className="text-[var(--accent-primary)]">({activeLetter})</span>
                </span>
                <span className="caption-micro text-[var(--text-muted)]">
                  输入改正后的词，多余词填「删掉」
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  ref={inputRef}
                  type="text"
                  value={fixInput}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setFixInput(nextVal);
                    if (mockMode && activeLetter) {
                      const trimmed = nextVal.trim();
                      onSelectMockAnswer?.(
                        question.id,
                        trimmed ? `${activeLetter}|${trimmed}` : ''
                      );
                    }
                  }}
                  placeholder="改词/删掉"
                  aria-label={`修改 (${activeLetter}) 处错误`}
                  className="min-h-11 min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2.5 text-sm font-medium text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
                <button
                  type="submit"
                  data-testid="error-correction-submit-btn"
                  disabled={!fixInput.trim()}
                  aria-label="提交改错"
                  className="pressable inline-flex h-11 shrink-0 items-center justify-center gap-1 rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-semibold text-white disabled:opacity-40"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>确定</span>
                </button>
              </div>
            </form>
          ) : (
            <div
              data-testid="error-correction-answer-placeholder"
              className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-3 text-xs text-[var(--text-muted)]"
            >
              先点上面带下划线的错误短语（A–D），这里会出现作答区。
            </div>
          )
        )}

        {!mockMode && gradeResult !== null && submitted && (
          <div
            data-testid="error-correction-user-answer"
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-xs sm:text-sm"
          >
            <span className="font-semibold text-[var(--text-secondary)]">你的答案：</span>
            <span
              className={`font-mono font-bold ${
                gradeResult.locationCorrect && gradeResult.fixCorrect
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : 'text-rose-600 dark:text-rose-300'
              }`}
            >
              ({submitted.letter}) → {submitted.fix}
            </span>
          </div>
        )}

        {mockMode && activeLetter && fixInput.trim() && (
          <div className="text-xs text-emerald-700 dark:text-emerald-300">
            已暂存本题作答：({activeLetter}) → {fixInput.trim()}
          </div>
        )}
      </div>

      {/* Examiner Perspective Analysis */}
      <AnimatePresence>
        {!mockMode && gradeResult !== null && (
          <QuestionAnalysisPanel
            question={question}
            examFont={examFont}
            cheatTipLabel="改错锦囊："
            toneClass={
              gradeResult.locationCorrect && gradeResult.fixCorrect
                ? 'border-emerald-500/35 bg-emerald-500/[0.04]'
                : gradeResult.locationCorrect
                  ? 'border-amber-500/35 bg-amber-500/[0.04]'
                  : 'border-rose-500/35 bg-rose-500/[0.04]'
            }
            verdictHeader={
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-2 text-sm font-bold">
                  {gradeResult.locationCorrect && gradeResult.fixCorrect ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  ) : (
                    <XCircle className="h-4 w-4 text-rose-500" />
                  )}
                  <span>{formatScoreLabel(gradeResult)}</span>
                </div>

                {question.subTag && (
                  <span className="caption-micro rounded-full border border-amber-500/35 bg-amber-500/15 px-2.5 py-0.5 font-semibold text-amber-700 dark:text-amber-300">
                    高频套路：{question.subTag}
                  </span>
                )}
              </div>
            }
            standardAnswerBlock={
              <div
                data-testid="error-correction-answer-comparison"
                className="space-y-1.5 rounded-[14px] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-xs sm:text-sm"
              >
                {submitted && (
                  <div>
                    <span className="font-semibold text-[var(--text-secondary)]">你的答案：</span>
                    <span className="font-mono font-bold text-[var(--text-primary)]">
                      ({submitted.letter}) → {submitted.fix}
                    </span>
                  </div>
                )}
                <div>
                  <span className="font-semibold text-[var(--text-secondary)]">标准改正：</span>
                  <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                    ({gradeResult.expectedLetter}) → {gradeResult.expectedFix}
                  </span>
                </div>
              </div>
            }
          />
        )}
      </AnimatePresence>
    </div>
  );
};

export default ErrorCorrectionQuestion;
