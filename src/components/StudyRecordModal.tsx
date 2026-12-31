import {questionSource} from '../lib/questionSource'
import {NoteView,ReviewNote} from './SolutionNote'
import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Clock,
  HelpCircle,
  History,
  Target,
  X,
  XCircle,
} from 'lucide-react';
import type { Question, Subject } from '../types/question';
import type { AttemptRecord, QuestionProgress, SelfAssessTier } from '../types/storage';
import { getExaminerInsight } from '../lib/examinerInsights';
import { getQuestionTypeLabel } from '../lib/practiceSession';
import { SPRING_SHEET, SPRING_SNAPPY } from '../lib/motion';
import { readableAnswer } from '../lib/latex';
import { MathText } from './MathText';

export interface StudyRecordModalProps {
  isOpen: boolean;
  subject: Subject;
  initialTab?: 'gaps' | 'history';
  allQuestions: Question[];
  progressMap: Record<string, QuestionProgress>;
  attemptHistory: AttemptRecord[];
  onAmend?: (id:string,text:string,remove?:boolean)=>void;
  onClose: () => void;
  onJumpToModule: (subject: Subject, moduleId: string) => void;
}

interface KnowledgeGapItem {
  point: string;
  moduleId: string;
  moduleName: string;
  totalAttempts: number;
  weakAttempts: number;
  masteredAttempts: number;
  accuracyPct: number;
}

function formatDateTime(ts: number): string {
  try {
    const d = new Date(ts);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${mm}-${dd} ${hh}:${min}`;
  } catch {
    return '';
  }
}

function summarizeStem(stem: string, maxLen = 68): string {
  const clean = stem.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const slice = clean.slice(0, maxLen);
  const dollars = (slice.match(/\$/g) || []).length;
  if (dollars % 2 === 1) {
    const prev = slice.lastIndexOf('$');
    if (prev > 12) return `${slice.slice(0, prev).trim()}…`;
  }
  return `${slice}…`;
}

export const StudyRecordModal: React.FC<StudyRecordModalProps> = ({
  isOpen,
  subject,
  initialTab = 'history',
  allQuestions,
  progressMap,
  attemptHistory,
  onAmend,
  onClose,
  onJumpToModule,
}) => {
  const [tabSubject, setTabSubject] = useState<Subject>(subject);
  const [activeTab, setActiveTab] = useState<'history' | 'gaps'>(initialTab);
  const [tierFilter, setTierFilter] = useState<'all' | SelfAssessTier>('all');

  useEffect(() => {
    if (!isOpen) return;
    setTabSubject(subject);
    setActiveTab(initialTab);
    setTierFilter('all');
  }, [isOpen, subject, initialTab]);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const questionMap = useMemo(
    () => new Map(allQuestions.map((q) => [q.id, q])),
    [allQuestions]
  );

  // Combine attemptHistory with fallback synthetic records from legacy progressMap entries
  const effectiveRecords = useMemo<AttemptRecord[]>(() => {
    const subjectHistory = attemptHistory.filter((r) => r.subject === tabSubject);
    const seenIds = new Set(subjectHistory.map((r) => r.questionId));
    const fallback: AttemptRecord[] = [];

    for (const [qId, prog] of Object.entries(progressMap)) {
      if (seenIds.has(qId) || prog.attempts <= 0) continue;
      const q = questionMap.get(qId);
      if (!q || q.subject !== tabSubject) continue;
      const insight = getExaminerInsight(q);
      const tier: SelfAssessTier =
        prog.killedAt || prog.mastery === 1
          ? 'mastered'
          : prog.mastery === 0.5
            ? 'half'
            : 'forgot';
      fallback.push({
        id: `legacy_${qId}`,
        questionId: qId,
        subject: q.subject,
        year: q.year,
        number: q.number,
        moduleId: q.moduleId,
        moduleName: q.moduleName,
        questionType: q.questionType,
        tier,
        ...(prog.userAnswer ? { userAnswer: prog.userAnswer } : {}),
        expectedAnswer: q.answer,
        knowledgePoints: insight.knowledgePoints,
        answeredAt: prog.lastAnsweredAt,
        mode: prog.inKillPool ? 'kill_pool' : 'normal',
      });
    }

    return [...subjectHistory, ...fallback].sort((a, b) => b.answeredAt - a.answeredAt);
  }, [attemptHistory, progressMap, questionMap, tabSubject]);

  const filteredRecords = useMemo(() => {
    if (tierFilter === 'all') return effectiveRecords;
    return effectiveRecords.filter((r) => r.tier === tierFilter);
  }, [effectiveRecords, tierFilter]);

  const summary = useMemo(() => {
    const total = effectiveRecords.length;
    const uniqueQs = new Set(effectiveRecords.map((r) => r.questionId)).size;
    const mastered = effectiveRecords.filter((r) => r.tier === 'mastered').length;
    const weak = total - mastered;
    const acc = total > 0 ? Math.round((mastered / total) * 100) : 0;
    return { total, uniqueQs, mastered, weak, acc };
  }, [effectiveRecords]);

  const knowledgeGaps = useMemo<KnowledgeGapItem[]>(() => {
    const agg = new Map<
      string,
      {
        point: string;
        moduleId: string;
        moduleName: string;
        total: number;
        weak: number;
        mastered: number;
      }
    >();

    for (const rec of effectiveRecords) {
      const kps =
        rec.knowledgePoints.length > 0 ? rec.knowledgePoints : [rec.moduleName];
      for (const kp of kps) {
        const prev = agg.get(kp) ?? {
          point: kp,
          moduleId: rec.moduleId,
          moduleName: rec.moduleName,
          total: 0,
          weak: 0,
          mastered: 0,
        };
        prev.total += 1;
        if (rec.tier === 'mastered') prev.mastered += 1;
        else prev.weak += 1;
        agg.set(kp, prev);
      }
    }

    return [...agg.values()]
      .map((item) => ({
        point: item.point,
        moduleId: item.moduleId,
        moduleName: item.moduleName,
        totalAttempts: item.total,
        weakAttempts: item.weak,
        masteredAttempts: item.mastered,
        accuracyPct:
          item.total > 0 ? Math.round((item.mastered / item.total) * 100) : 0,
      }))
      .sort((a, b) => {
        if (b.weakAttempts !== a.weakAttempts) return b.weakAttempts - a.weakAttempts;
        if (a.accuracyPct !== b.accuracyPct) return a.accuracyPct - b.accuracyPct;
        return b.totalAttempts - a.totalAttempts;
      });
  }, [effectiveRecords]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="study-record-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-[95] flex items-end justify-center bg-black/35 p-0 backdrop-blur-[6px] sm:items-center sm:p-4"
        >
          <motion.div
            key="study-record-dialog"
            data-testid="study-record-modal"
            role={isOpen ? 'dialog' : undefined}
            aria-modal={isOpen ? 'true' : undefined}
            aria-label="做题记录与知识点查漏补缺"
            initial={{ opacity: 0, y: 36, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 28, scale: 0.98 }}
            transition={SPRING_SHEET}
            onClick={(e) => e.stopPropagation()}
            className="glass-sheet flex max-h-[88dvh] w-full max-w-3xl flex-col rounded-t-[28px] px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:max-h-[86dvh] sm:rounded-[24px] sm:p-6"
          >
            <div
              aria-hidden="true"
              className="mx-auto mb-3 h-1 w-10 shrink-0 rounded-full bg-black/15 dark:bg-white/20 sm:hidden"
            />

            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--ink)]">
                  <ClipboardList className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h2 className="display-heading text-base sm:text-lg font-bold">
                    做题记录
                  </h2>
                  <p className="caption-micro text-[var(--text-muted)]">
                    回看作答、解题思路和薄弱点
                  </p>
                </div>
              </div>

              <button
                type="button"
                aria-label="关闭做题记录"
                onClick={onClose}
                className="pressable rounded-full p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Subject & Tab Controls */}
            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5">
              <div className="glass-well inline-flex rounded-full p-0.5">
                {(['math', 'eng'] as const).map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => setTabSubject(sub)}
                    className={`relative pressable rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                      tabSubject === sub
                        ? 'text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {tabSubject === sub && (
                      <motion.span
                        layoutId="record-subject-pill"
                        transition={SPRING_SNAPPY}
                        className="glass-pill-active absolute inset-0 rounded-full"
                      />
                    )}
                    <span className="relative z-10">
                      {sub === 'math' ? '高等数学' : '公共英语'}
                    </span>
                  </button>
                ))}
              </div>

              <div className="glass-well inline-flex rounded-full p-0.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('history')}
                  className={`relative pressable rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                    activeTab === 'history'
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {activeTab === 'history' && (
                    <motion.span
                      layoutId="record-tab-pill"
                      transition={SPRING_SNAPPY}
                      className="glass-pill-active absolute inset-0 rounded-full"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-1 tabular-nums">
                    <History className="h-3.5 w-3.5" />
                    逐题记录 ({summary.total})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('gaps')}
                  className={`relative pressable rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                    activeTab === 'gaps'
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {activeTab === 'gaps' && (
                    <motion.span
                      layoutId="record-tab-pill"
                      transition={SPRING_SNAPPY}
                      className="glass-pill-active absolute inset-0 rounded-full"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-1 tabular-nums">
                    <Target className="h-3.5 w-3.5" />
                    知识点查漏 ({knowledgeGaps.filter((g) => g.weakAttempts > 0).length})
                  </span>
                </button>
              </div>
            </div>

            {/* Summary Metrics Strip */}
            <div className="mt-3 glass-well grid grid-cols-4 divide-x divide-[var(--border-subtle)] rounded-[16px] py-2 text-center text-xs tabular-nums">
              <div className="px-2">
                <div className="caption-micro text-[var(--text-muted)]">累计作答</div>
                <div className="mt-0.5 font-bold">{summary.total} 次</div>
              </div>
              <div className="px-2">
                <div className="caption-micro text-[var(--text-muted)]">已刷题数</div>
                <div className="mt-0.5 font-bold">{summary.uniqueQs} 题</div>
              </div>
              <div className="px-2">
                <div className="caption-micro text-[var(--text-muted)]">待补漏</div>
                <div className="mt-0.5 font-bold text-rose-600 dark:text-rose-400">
                  {summary.weak} 次
                </div>
              </div>
              <div className="px-2">
                <div className="caption-micro text-[var(--text-muted)]">综合正确率</div>
                <div className="mt-0.5 font-bold text-emerald-600 dark:text-emerald-400">
                  {summary.acc}%
                </div>
              </div>
            </div>

            {/* Body */}
            <div className="mt-3.5 min-h-0 flex-1 overflow-y-auto pr-0.5 space-y-2.5">
              {activeTab === 'history' ? (
                <>
                  {effectiveRecords.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pb-1">
                      {(
                        [
                          ['all', `全部 (${summary.total})`],
                          ['forgot', '答错待补'],
                          ['half', '半对'],
                          ['mastered', '已掌握'],
                        ] as const
                      ).map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setTierFilter(val)}
                          className={`pressable rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                            tierFilter === val
                              ? 'bg-[var(--accent-primary)] text-white'
                              : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}

                  {filteredRecords.length === 0 ? (
                    <div className="rounded-[18px] bg-[var(--bg-subtle)] py-10 px-4 text-center text-xs text-[var(--text-muted)]">
                      {effectiveRecords.length === 0
                        ? '还没有该科目的做题记录。去「120分智能特训」刷第 1 题，做完就会自动记入这里！'
                        : '当前筛选条件下暂无做题记录。'}
                    </div>
                  ) : (
                    filteredRecords.map((rec) => {
                      const q = questionMap.get(rec.questionId);
                      const isMath = rec.subject === 'math';
                      return (
                        <div
                          key={rec.id}
                          className="rounded-[18px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5 text-xs">
                              {rec.tier === 'mastered' ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  已掌握
                                </span>
                              ) : rec.tier === 'half' ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-2 py-0.5 font-semibold text-amber-700 dark:text-amber-300">
                                  <HelpCircle className="h-3.5 w-3.5" />
                                  半对
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/12 px-2 py-0.5 font-semibold text-rose-700 dark:text-rose-300">
                                  <XCircle className="h-3.5 w-3.5" />
                                  错题待补
                                </span>
                              )}

                              <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                                {questionSource(q ?? rec,true)} · 第 {rec.number} 题
                              </span>
                              <span className="caption-micro text-[var(--text-muted)]">
                                {q ? getQuestionTypeLabel(q) : rec.moduleName}
                              </span>
                            </div>

                            <span className="caption-micro inline-flex items-center gap-1 text-[var(--text-muted)] tabular-nums">
                              <Clock className="h-3 w-3" />
                              {formatDateTime(rec.answeredAt)}
                            </span>
                          </div>

                          {q && (
                            <div className="text-xs leading-relaxed text-[var(--text-secondary)]">
                              <MathText
                                text={q.subject === 'math' ? q.stem : summarizeStem(q.stem)}
                                isMath={isMath}
                                as="span"
                              />
                            </div>
                          )}

                          {onAmend&&!rec.id.startsWith('legacy_')?<ReviewNote a={rec} save={(text,remove)=>onAmend(rec.id,text,remove)}/>:<NoteView a={rec}/>}
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {rec.knowledgePoints.slice(0, 3).map((kp) => (
                                <span
                                  key={kp}
                                  className="caption-micro rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 font-medium text-[var(--text-secondary)]"
                                >
                                  # <MathText text={kp} isMath={isMath}/>
                                </span>
                              ))}
                              {rec.userAnswer && (
                                <span className="caption-micro text-[var(--text-muted)]">
                                  作答：<MathText text={readableAnswer(rec.userAnswer)} isMath={isMath}/>
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                onJumpToModule(rec.subject, rec.moduleId);
                                onClose();
                              }}
                              className="pressable caption-micro inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--bg-subtle)] px-2.5 py-1 font-semibold text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/12"
                            >
                              去板块复盘
                              <ArrowRight className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </>
              ) : knowledgeGaps.length === 0 ? (
                <div className="rounded-[18px] bg-[var(--bg-subtle)] py-10 px-4 text-center text-xs text-[var(--text-muted)]">
                  刷完题目后，系统会自动按出题人考查的知识点统计你的掌握率与高频失分点，帮你精准查漏补缺。
                </div>
              ) : (
                knowledgeGaps.map((gap) => (
                  <div
                    key={gap.point}
                    className="rounded-[18px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="text-sm font-bold text-[var(--text-primary)]">
                          # <MathText text={gap.point} isMath={tabSubject==='math'}/>
                        </span>
                        <span className="caption-micro rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[var(--text-secondary)]">
                          {gap.moduleName}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {gap.weakAttempts > 0 ? (
                          <span className="caption-micro rounded-full bg-rose-500/12 px-2.5 py-0.5 font-semibold tabular-nums text-rose-700 dark:text-rose-300">
                            失分/待补 {gap.weakAttempts} 次
                          </span>
                        ) : (
                          <span className="caption-micro rounded-full bg-emerald-500/12 px-2.5 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                            全对稳固
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            onJumpToModule(tabSubject, gap.moduleId);
                            onClose();
                          }}
                          className="pressable caption-micro inline-flex items-center gap-1 rounded-full bg-[var(--accent-primary)] px-2.5 py-1 font-semibold text-white"
                        >
                          专项补漏
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="relative h-1.5 w-full rounded-full bg-[var(--bg-subtle)]">
                        <div
                          style={{ width: `${gap.accuracyPct}%` }}
                          className={`h-full rounded-full transition-[width] duration-300 ${
                            gap.accuracyPct >= 80
                              ? 'bg-emerald-500'
                              : gap.accuracyPct >= 50
                                ? 'bg-amber-500'
                                : 'bg-rose-500'
                          }`}
                        />
                      </div>
                      <div className="caption-micro flex items-center justify-between tabular-nums text-[var(--text-muted)]">
                        <span>
                          已做 {gap.totalAttempts} 次 · 掌握 {gap.masteredAttempts} 次
                        </span>
                        <span>掌握率 {gap.accuracyPct}%</span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default StudyRecordModal;
