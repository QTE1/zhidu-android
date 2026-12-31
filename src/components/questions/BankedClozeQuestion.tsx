import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, GraduationCap, Sparkles, X, XCircle } from 'lucide-react';
import type { Question } from '../../types/question';
import { gradeBankedCloze, type BankedClozeGradeResult } from '../../lib/grading';
import { getExaminerInsight } from '../../lib/examinerInsights';
import { SplitPassageLayout } from './SplitPassageLayout';
import type { VocabEntry } from '../../types/storage';
import {QuickSolution} from './QuickSolution';
import { QuestionRoutineCard } from './QuestionRoutineCard';

export interface BankedClozeQuestionProps {
  questions: Question[];
  examFont: boolean;
  mockMode?: boolean;
  initialAnswers?: Record<string, string>;
  onSelectMockAnswers?: (updates: Record<string, string>) => void;
  onCaptureVocab: (
    entry: Omit<VocabEntry, 'id' | 'addedAt' | 'reviewCount' | 'mastered'>
  ) => void;
  onGraded?: (payload: {
    questions: Question[];
    answersMap: Record<string, string>;
    result: BankedClozeGradeResult;
  }) => void;
}

function parseOptionParts(raw: string, index: number): { letter: string; word: string } {
  const m = raw.trim().match(/^([A-J])[\.\s、]+([\s\S]+)$/i);
  if (m) {
    return { letter: m[1].toUpperCase(), word: m[2].trim() };
  }
  return {
    letter: String.fromCharCode(65 + index),
    word: raw.trim(),
  };
}

export const BankedClozeQuestion: React.FC<BankedClozeQuestionProps> = ({
  questions,
  examFont,
  mockMode = false,
  initialAnswers,
  onSelectMockAnswers,
  onCaptureVocab,
  onGraded,
}) => {
  const sortedQs = useMemo(
    () => [...questions].sort((a, b) => a.number - b.number),
    [questions]
  );
  const firstQuestion = sortedQs[0];
  const groupKey = sortedQs.map((q) => q.id).join('_');

  const [answersMap, setAnswersMap] = useState<Record<string, string>>(
    () => initialAnswers ?? {}
  );
  const [activeQuestionId, setActiveQuestionId] = useState<string>(
    firstQuestion?.id ?? ''
  );
  const [incompleteWarning, setIncompleteWarning] = useState<string | null>(null);
  const [gradeResult, setGradeResult] = useState<BankedClozeGradeResult | null>(null);

  useEffect(() => {
    setAnswersMap(initialAnswers ?? {});
    setActiveQuestionId(sortedQs[0]?.id ?? '');
    setIncompleteWarning(null);
    setGradeResult(null);
  }, [groupKey]);

  if (!firstQuestion) return null;

  const candidates = firstQuestion.options.map((opt, idx) =>
    parseOptionParts(opt, idx)
  );

  // Map candidate letter -> assigned questionId
  const letterToSlotId = new Map<string, string>();
  for (const q of sortedQs) {
    const letter = answersMap[q.id];
    if (letter) {
      letterToSlotId.set(letter, q.id);
    }
  }

  const slotNumbers = new Set(sortedQs.map((q) => q.number));
  const numberToQuestion = new Map(sortedQs.map((q) => [q.number, q]));

  const updateAnswers = (next: Record<string, string>) => {
    setAnswersMap(next);
    setIncompleteWarning(null);
    if (mockMode) {
      onSelectMockAnswers?.(next);
    }
  };

  const assignLetterToQuestion = (qId: string, letter: string) => {
    if (!mockMode && gradeResult !== null) return;
    // Prevent duplicate use if this letter is already used in another slot
    const existingOwner = letterToSlotId.get(letter);
    if (existingOwner && existingOwner !== qId) {
      return;
    }

    const next = { ...answersMap, [qId]: letter };
    updateAnswers(next);

    // Auto-advance active slot to the next unfilled slot for smooth flow
    const nextEmpty = sortedQs.find((q) => q.id !== qId && !next[q.id]);
    if (nextEmpty) {
      setActiveQuestionId(nextEmpty.id);
    }
  };

  const clearSlot = (qId: string) => {
    if (!mockMode && gradeResult !== null) return;
    if (!answersMap[qId]) return;
    const next = { ...answersMap };
    delete next[qId];
    updateAnswers(next);
    setActiveQuestionId(qId);
  };

  const handleCandidateClick = (letter: string) => {
    if (!mockMode && gradeResult !== null) return;
    const usedBy = letterToSlotId.get(letter);
    if (usedBy) return;

    const targetId =
      activeQuestionId && sortedQs.some((q) => q.id === activeQuestionId)
        ? activeQuestionId
        : sortedQs.find((q) => !answersMap[q.id])?.id ?? sortedQs[0].id;

    assignLetterToQuestion(targetId, letter);
  };

  const filledCount = sortedQs.filter((q) => Boolean(answersMap[q.id])).length;

  const handleSubmit = () => {
    if (gradeResult !== null) return;
    if (filledCount < sortedQs.length) {
      setIncompleteWarning(
        `当前已填 ${filledCount} / ${sortedQs.length} 空，请填满全部 ${sortedQs.length} 空后再提交判分（仍有未填空位）。`
      );
      return;
    }

    const res = gradeBankedCloze(sortedQs, answersMap);
    setGradeResult(res);
    onGraded?.({
      questions: sortedQs,
      answersMap,
      result: res,
    });
  };

  const renderInteractivePassage = () => {
    const blocks = firstQuestion.passage.split(/\n{2,}/).filter(Boolean);

    return (
      <div className="space-y-4">
        {blocks.map((block, bIdx) => {
          const cleanBlock = block.replace(/\s*\n\s*/g, ' ').trim();
          const isEnglishPart =
            cleanBlock.includes('【英文选词】') ||
            /\[(?:5[1-5])\]|<u>(?:5[1-5])<\/u>/.test(cleanBlock);

          if (!isEnglishPart) {
            return (
              <div
                key={bIdx}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5"
              >
                <p className="select-text leading-relaxed whitespace-pre-wrap">
                  {cleanBlock}
                </p>
              </div>
            );
          }

          // Parse inline slots [51]..[55] or <u>51</u>..<u>55</u>
          const parts: Array<
            | { kind: 'text'; text: string }
            | { kind: 'slot'; num: number }
            | { kind: 'readonly_slot'; num: number }
          > = [];
          const rx = /\[(\d+)\]|<u>(\d+)<\/u>/g;
          let cursor = 0;

          for (const match of cleanBlock.matchAll(rx)) {
            const idx = match.index ?? 0;
            const numVal = Number(match[1] ?? match[2]);
            if (idx > cursor) {
              parts.push({ kind: 'text', text: cleanBlock.slice(cursor, idx) });
            }
            if (slotNumbers.has(numVal)) {
              parts.push({ kind: 'slot', num: numVal });
            } else if (numVal >= 51 && numVal <= 55) {
              // Preserve other real blank positions when viewing a filtered subset (e.g. Kill Pool / Unmastered Only)
              parts.push({ kind: 'readonly_slot', num: numVal });
            } else {
              // Ignore anomalous/extra marker numbers like 56
              parts.push({ kind: 'text', text: ' ' });
            }
            cursor = idx + match[0].length;
          }
          if (cursor < cleanBlock.length) {
            parts.push({ kind: 'text', text: cleanBlock.slice(cursor) });
          }

          return (
            <p key={bIdx} className="select-text leading-[2.1]">
              {parts.map((part, pIdx) => {
                if (part.kind === 'text') {
                  return <React.Fragment key={pIdx}>{part.text}</React.Fragment>;
                }
                if (part.kind === 'readonly_slot') {
                  return (
                    <span
                      key={pIdx}
                      className="mx-1 inline-flex items-center rounded-md border border-dashed border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-xs font-medium text-[var(--text-muted)]"
                    >
                      [{part.num}]
                    </span>
                  );
                }

                const q = numberToQuestion.get(part.num)!;
                const assigned = answersMap[q.id];
                const isActive = activeQuestionId === q.id;
                const slotGrade = gradeResult?.resultsById[q.id];

                let slotStyle =
                  'border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--text-primary)]';
                if (slotGrade) {
                  slotStyle = slotGrade.isCorrect
                    ? 'glow-correct bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'glow-wrong bg-rose-500/15 text-rose-700 dark:text-rose-300';
                } else if (isActive) {
                  slotStyle =
                    'border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/30';
                } else if (assigned) {
                  slotStyle =
                    'border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300';
                }

                const assignedWord = assigned
                  ? candidates.find((c) => c.letter === assigned)?.word
                  : null;

                return (
                  <span key={pIdx} className="inline-flex items-center gap-0.5 mx-1 align-baseline">
                    <button
                      type="button"
                      onClick={() => setActiveQuestionId(q.id)}
                      onDoubleClick={() => clearSlot(q.id)}
                      onDragOver={(e) => {
                        e.preventDefault();
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const dropped = e.dataTransfer.getData('text/plain').trim().toUpperCase();
                        if (dropped && /^[A-J]$/.test(dropped)) {
                          assignLetterToQuestion(q.id, dropped);
                        }
                      }}
                      className={`pressable inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-semibold transition-colors ${slotStyle}`}
                    >
                      <span>[{part.num}]</span>
                      {assigned && (
                        <span>
                          {assigned}
                          {assignedWord ? `. ${assignedWord}` : ''}
                        </span>
                      )}
                    </button>
                    {assigned && !gradeResult && (
                      <button
                        type="button"
                        aria-label={`清除 ${part.num}`}
                        title={`清除 ${part.num}`}
                        onClick={() => clearSlot(q.id)}
                        className="pressable inline-flex h-5 w-5 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-rose-500/15 hover:text-rose-600"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </span>
                );
              })}
            </p>
          );
        })}
      </div>
    );
  };

  return (
    <SplitPassageLayout
      question={firstQuestion}
      examFont={examFont}
      onCaptureVocab={onCaptureVocab}
      customPassage={renderInteractivePassage()}
    >
      <div className="space-y-4">
        <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                选词填空（十选五 · 第 {sortedQs[0].number}–{sortedQs[sortedQs.length - 1].number} 题）
                {firstQuestion.simulated && (
                  <em className="ml-2 not-italic rounded-full bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-violet-600 dark:text-violet-300">原创模拟 · 非历年真题</em>
                )}
              </h3>
              <p className="caption-micro mt-0.5 text-[var(--text-muted)]">
                点击左侧空位 [51]–[55] 再选右侧词卡，或直接拖拽词卡填入空位；双击/点×可清除。
              </p>
            </div>
            <span className="caption-micro rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 font-semibold tabular-nums">
              已填 {filledCount} / {sortedQs.length}
            </span>
          </div>

          {/* 10 Candidate Cards (A-J) */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {candidates.map(({ letter, word }) => {
              const ownerId = letterToSlotId.get(letter);
              const isUsed = Boolean(ownerId);
              const ownerNum = ownerId
                ? sortedQs.find((q) => q.id === ownerId)?.number
                : null;

              return (
                <button
                  key={letter}
                  type="button"
                  draggable={(!mockMode && gradeResult !== null) || isUsed ? false : true}
                  onDragStart={(e) => {
                    if (isUsed || (!mockMode && gradeResult !== null)) {
                      e.preventDefault();
                      return;
                    }
                    e.dataTransfer.setData('text/plain', letter);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onClick={() => handleCandidateClick(letter)}
                  className={`pressable flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-sm transition-all ${
                    isUsed
                      ? 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] opacity-45 line-through cursor-not-allowed'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-card)] hover:border-[var(--accent-primary)]'
                  }`}
                >
                  <span className="font-medium">
                    <span className="mr-1.5 font-bold text-[var(--accent-primary)]">
                      {letter}.
                    </span>
                    {word}
                  </span>
                  {ownerNum !== null && (
                    <span className="caption-micro rounded bg-black/10 dark:bg-white/10 px-1.5 py-0.5 tabular-nums no-underline">
                      [{ownerNum}]
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {incompleteWarning && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-800 dark:text-amber-200">
              {incompleteWarning}
            </div>
          )}

          {!mockMode && gradeResult === null && (
            <button
              type="button"
              onClick={handleSubmit}
              className="pressable w-full rounded-xl bg-[var(--accent-primary)] py-2.5 text-sm font-semibold text-white shadow-xs"
            >
              提交判分（{filledCount}/{sortedQs.length}）
            </button>
          )}
        </div>

        {/* Graded Summary & Per-Blank Analysis */}
        <AnimatePresence>
          {!mockMode && gradeResult !== null && (
            <motion.div
              key={`bc_result_${groupKey}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ type: 'spring', bounce: 0, duration: 0.3 }}
              className={`rounded-2xl border p-4 space-y-3 ${
                gradeResult.correctCount === gradeResult.totalCount
                  ? 'border-emerald-500/35 bg-emerald-500/[0.04]'
                  : 'border-amber-500/35 bg-amber-500/[0.04]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold">
                  {gradeResult.correctCount === gradeResult.totalCount ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  ) : (
                    <XCircle className="h-4 w-4 text-amber-500" />
                  )}
                  判分结果：{gradeResult.correctCount} / {gradeResult.totalCount} 全对率 ·{' '}
                  {gradeResult.totalScore} / {gradeResult.maxScore} 分
                  {gradeResult.correctCount === gradeResult.totalCount ? '（全对！）' : ''}
                </span>
                <span className="caption-micro rounded-full bg-emerald-500/12 px-2.5 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                  已记入做题记录
                </span>
              </div>

              {(() => {
                const bcInsight = getExaminerInsight(firstQuestion);
                return (
                  <div className="rounded-[16px] border border-sky-500/20 bg-sky-500/[0.05] dark:bg-sky-400/[0.08] p-3 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 font-bold text-sky-700 dark:text-sky-300">
                        <GraduationCap className="h-3.5 w-3.5" />
                        出题人视角 · 本组考查知识点：
                      </span>
                      {bcInsight.knowledgePoints.map((kp) => (
                        <span
                          key={kp}
                          className="caption-micro rounded-full border border-sky-500/25 bg-[var(--bg-card)] px-2 py-0.5 font-semibold text-[var(--text-primary)]"
                        >
                          # {kp}
                        </span>
                      ))}
                    </div>
                    <p className="leading-relaxed text-[var(--text-secondary)]">
                      {bcInsight.gapCheckAdvice}
                    </p>
                  </div>
                );
              })()}

              <div className="space-y-2">
                {sortedQs.map((q) => {
                  const res = gradeResult.resultsById[q.id];
                  const picked = answersMap[q.id] || '未选';
                  return (
                    <div
                      key={q.id}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 text-xs leading-relaxed"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                        <span>
                          [{q.number}] 你的选择：{picked} · 标准答案：{res.expectedAnswer}
                        </span>
                        <span
                          className={
                            res.isCorrect
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }
                        >
                          {res.isCorrect ? `+${res.scoreEarned} 分` : '0 分'}
                        </span>
                      </div>
                      <div className="mt-1.5">
                        <QuickSolution q={q} examFont={examFont}/>
                      </div>
                    </div>
                  );
                })}
              </div>

              <QuestionRoutineCard question={firstQuestion} />

              {firstQuestion.cheatTip && (
                <div className="flex items-start gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                  <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                  <span>
                    <strong className="text-[var(--text-primary)]">秒杀锦囊：</strong>
                    {firstQuestion.cheatTip}
                  </span>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </SplitPassageLayout>
  );
};

export default BankedClozeQuestion;
