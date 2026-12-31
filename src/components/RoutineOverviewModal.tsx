import {methods} from '../lib/methods'
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Search, X } from 'lucide-react';
import type { Subject } from '../types/question';
import { ALL_ROUTINES, getRoutinesBySubject, type StudyRoutine } from '../data/routines';
import { getModulesForSubject } from '../lib/roiEngine';
import { SPRING_SHEET } from '../lib/motion';
import { MathText } from './MathText';
import { QuickHelp } from './Learning';
import { RoutineExample } from './questions/ExamSolution';

export interface RoutineOverviewModalProps {
  isOpen: boolean;
  subject: Subject;
  focusRoutineId?: string | null;
  onSubjectChange?: (subject: Subject) => void;
  onClose: () => void;
}

const MODULE_SHORT_LABELS: Record<string, string> = {
  math_limit: '极限与连续',
  math_deriv: '导数与微分',
  math_integral: '一元积分',
  math_ode: '微分方程',
  math_multi: '多元微积分',
  math_vector: '向量几何',
  math_series: '无穷级数',
  math_proof_curve: '证明与曲线',
  eng_reading: '阅读判断',
  eng_fast_score: '翻译十选五',
  eng_error: '短文改错',
  eng_trans_ce: '汉译英',
  eng_writing: '英语作文',
  eng_cloze: '完形填空',
  eng_legacy_grammar: '语法巩固',
};

function formatRoutineTitleForMath(title: string, isMath: boolean): string {
  if (!isMath) return title;
  return title.replace(/1\^∞/g, '$1^\\infty$');
}

export const RoutineOverviewModal: React.FC<RoutineOverviewModalProps> = ({
  isOpen,
  subject,
  focusRoutineId,
  onSubjectChange,
  onClose,
}) => {
  const [tabSubject, setTabSubject] = useState<Subject>(subject);
  const [selectedModuleId, setSelectedModuleId] = useState<string>('ALL');
  const [query, setQuery] = useState<string>('');
  const focusedRef = useRef<HTMLElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (focusRoutineId) {
      const target = ALL_ROUTINES.find((r) => r.id === focusRoutineId);
      if (target) {
        setTabSubject(target.subject);
        setSelectedModuleId('ALL');
        setQuery('');
        return;
      }
    }
    setTabSubject(subject);
    setSelectedModuleId('ALL');
  }, [isOpen, subject, focusRoutineId]);

  useEffect(() => {
    if (isOpen && focusRoutineId && focusedRef.current) {
      const timer = window.setTimeout(() => {
        focusedRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 120);
      return () => window.clearTimeout(timer);
    }
  }, [isOpen, focusRoutineId, tabSubject]);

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

  const subjectRoutines = useMemo(() => getRoutinesBySubject(tabSubject), [tabSubject]);
  const modules = useMemo(() => getModulesForSubject(tabSubject), [tabSubject]);

  const filteredRoutines = useMemo(() => {
    const q = query.trim().toLowerCase();
    return subjectRoutines.filter((r) => {
      if (selectedModuleId !== 'ALL' && r.moduleId !== selectedModuleId) {
        return false;
      }
      if (!q) return true;
      const blob = [
        r.title,
        r.moduleName,
        r.frequencyHint,
        r.cheatTip,
        ...r.signals,
        ...r.steps,
        ...r.traps,
      ]
        .join(' ')
        .toLowerCase();
      return blob.includes(q);
    });
  }, [subjectRoutines, selectedModuleId, query]);

  const handleSwitchSubject = (next: Subject) => {
    setTabSubject(next);
    setSelectedModuleId('ALL');
    onSubjectChange?.(next);
    listRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectModule = (moduleId: string) => {
    setSelectedModuleId(moduleId);
    listRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="routine-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-[95] flex items-end justify-center bg-black/30 p-0 backdrop-blur-[4px] sm:items-center sm:p-5"
        >
          <motion.div
            key="routine-modal-dialog"
            data-testid="routine-overview-modal"
            role={isOpen ? 'dialog' : undefined}
            aria-modal={isOpen ? 'true' : undefined}
            aria-label="题型套路总览"
            initial={{ opacity: 0, y: 28, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.985 }}
            transition={SPRING_SHEET}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-[26px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] pb-[env(safe-area-inset-bottom,0px)] shadow-2xl sm:max-h-[86dvh] sm:rounded-[24px]"
          >
            {/* Mobile drag handle */}
            <div
              aria-hidden="true"
              className="mx-auto mt-2.5 mb-1 h-1 w-9 shrink-0 rounded-full bg-[var(--border-strong)] sm:hidden"
            />

            {/* Compact ChatGPT-style Header */}
            <header className="flex shrink-0 items-center justify-between gap-3 px-5 py-3.5 sm:px-6">
              <div className="flex min-w-0 items-baseline gap-2.5">
                <h2 className="truncate text-[17px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                  题型做题套路
                </h2>
                <span className="shrink-0 text-xs text-[var(--text-muted)]">
                  共 {subjectRoutines.length} 套母题
                </span>
              </div>

              <button
                type="button"
                aria-label="关闭题型套路总览"
                onClick={onClose}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </header>

            {/* Subject Switcher + Search (clean single row) */}
            <div className="flex shrink-0 items-center gap-2 px-5 pb-3 sm:px-6">
              <div className="inline-flex shrink-0 rounded-full bg-[var(--bg-subtle)] p-1">
                {(['math', 'eng'] as const).map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => handleSwitchSubject(sub)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                      tabSubject === sub
                        ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-2xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {sub === 'math' ? '高数' : '英语'}
                  </button>
                ))}
              </div>

              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="搜索套路（如 1^∞、间断点、分部、非谓语）"
                  className="w-full rounded-full bg-[var(--bg-subtle)] py-1.5 pl-8.5 pr-3 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--border-strong)]"
                />
              </div>
            </div>

            {/* Single-row horizontally scrollable module tabs */}
            <nav
              aria-label="板块筛选"
              className="no-scrollbar flex shrink-0 flex-nowrap items-center gap-1 overflow-x-auto border-b border-[var(--border-subtle)] px-5 pb-3 sm:px-6"
            >
              <button
                type="button"
                onClick={() => handleSelectModule('ALL')}
                className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-[12.5px] transition-colors ${
                  selectedModuleId === 'ALL'
                    ? 'bg-[var(--ink)] font-medium text-[var(--bg-app)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                }`}
              >
                全部
              </button>
              {modules.map((mod) => (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => handleSelectModule(mod.id)}
                  className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-[12.5px] transition-colors ${
                    selectedModuleId === mod.id
                      ? 'bg-[var(--ink)] font-medium text-[var(--bg-app)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {MODULE_SHORT_LABELS[mod.id] ?? mod.name}
                </button>
              ))}
            </nav>

            {/* Editorial ChatGPT-style Routines List */}
            <div
              ref={listRef}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-10 sm:px-6"
            >
              {filteredRoutines.length === 0 ? (
                <div className="py-16 text-center text-sm text-[var(--text-muted)]">
                  未找到匹配的套路条目，试试换个关键词
                </div>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)]">
                  {filteredRoutines.map((routine: StudyRoutine) => {
                    const isFocused = focusRoutineId === routine.id;
                    const isMath = routine.subject === 'math';
                    const shortMod = MODULE_SHORT_LABELS[routine.moduleId] ?? routine.moduleName;
                    const pathText = methods[routine.id] || routine.cheatTip;
                    const askContext = [
                      `题型做题套路 · ${routine.subject === 'math' ? '高数' : '英语'} · ${routine.roiTier} · ${shortMod}`,
                      `题型：${routine.title}`,
                      `考频：${routine.frequencyHint}`,
                      `识别信号：${routine.signals.join('；')}`,
                      `套路主线：${pathText}`,
                      `解题步骤：${routine.steps.map((st, i) => `${i + 1}. ${st}`).join('；')}`,
                      routine.formulaOrTemplate ? `公式/模板：${routine.formulaOrTemplate}` : '',
                      `易错避坑：${routine.traps.join('；')}`,
                      `巧记口诀：${routine.cheatTip}`,
                    ].filter(Boolean).join('\n');
                    return (
                      <article
                        key={routine.id}
                        ref={isFocused ? focusedRef : undefined}
                        className={`py-6 transition-colors ${
                          isFocused
                            ? '-mx-3 rounded-2xl bg-[var(--bg-subtle)]/75 px-4 sm:-mx-4 sm:px-5'
                            : ''
                        }`}
                      >
                        {/* Quiet eyebrow metadata */}
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--text-muted)]">
                          <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 font-semibold text-[var(--text-secondary)]">
                            {routine.roiTier} · {shortMod}
                          </span>
                          <span>{routine.frequencyHint}</span>
                        </div>

                        {/* Clean Heading */}
                        <h3
                          aria-label={routine.title}
                          className="mt-2 text-[16px] font-semibold leading-snug tracking-[-0.015em] text-[var(--text-primary)] sm:text-[17px]"
                        >
                          <MathText
                            text={formatRoutineTitleForMath(routine.title, isMath)}
                            isMath={isMath}
                            as="span"
                          />
                        </h3>

                        <div className="method-path"><MathText text={pathText} isMath={isMath}/></div>
                        <details className="extras"><summary>公式、步骤与易错点</summary>
                        <div className="mt-4">
                          <div className="text-xs font-medium text-[var(--text-muted)]">
                            识别信号
                          </div>
                          <ul className="mt-1.5 list-disc space-y-1.5 pl-4.5 text-[13.5px] leading-[1.7] text-[var(--text-secondary)]">
                            {routine.signals.map((sig, i) => (
                              <li key={i}>
                                <MathText text={sig} isMath={isMath} as="span" />
                              </li>
                            ))}
                          </ul>
                        </div>

                        {/* Steps */}
                        <div className="mt-4">
                          <div className="text-xs font-medium text-[var(--text-muted)]">
                            解题步骤
                          </div>
                          <ol className="mt-1.5 space-y-2 text-[13.5px] leading-[1.75] text-[var(--text-primary)]">
                            {routine.steps.map((st, i) => (
                              <li key={i} className="flex gap-2.5">
                                <span className="mt-0.5 shrink-0 font-medium tabular-nums text-[var(--text-muted)]">
                                  {i + 1}.
                                </span>
                                <span className="min-w-0 flex-1">
                                  <MathText text={st} isMath={isMath} as="span" />
                                </span>
                              </li>
                            ))}
                          </ol>
                        </div>

                        {/* Formula / Template */}
                        {routine.formulaOrTemplate && (
                          <div className="mt-4 overflow-x-auto rounded-2xl bg-[var(--bg-subtle)] px-3 py-3 text-[13px] sm:px-4 sm:py-3.5 sm:text-[15px]">
                            {isMath ? (
                              <MathText
                                text={`$$${routine.formulaOrTemplate}$$`}
                                isMath={true}
                                as="div"
                              />
                            ) : (
                              <div className="whitespace-pre-wrap text-[13.5px] leading-[1.7] text-[var(--text-primary)]">
                                {routine.formulaOrTemplate}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Traps & Cheat Tip — clean hairline callouts, zero pale yellow! */}
                        <div className="mt-4 space-y-3">
                          <div className="border-l-2 border-rose-600/75 pl-3 text-[13px] leading-[1.7] text-[var(--text-secondary)] dark:border-rose-400/75">
                            <span className="font-semibold text-rose-700 dark:text-rose-300">
                              易错避坑：
                            </span>
                            <ul className="mt-1 list-disc space-y-1 pl-4">
                              {routine.traps.map((t, i) => (
                                <li key={i}>
                                  <MathText text={t} isMath={isMath} as="span" />
                                </li>
                              ))}
                            </ul>
                          </div>

                          <div className="border-l-2 border-emerald-600/80 pl-3 text-[13.5px] leading-[1.7] text-[var(--text-primary)] dark:border-emerald-400/80">
                            <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                              巧记口诀：
                            </span>
                            <MathText text={routine.cheatTip} isMath={isMath} as="span" />
                          </div>
                        </div>
                        </details>
                        <RoutineExample routineId={routine.id}/>
                        <div className="mt-3"><QuickHelp context={askContext} subject={routine.subject} label="随手问 AI"/></div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default RoutineOverviewModal;
