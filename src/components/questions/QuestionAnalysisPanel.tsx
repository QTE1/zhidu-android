import {NoteView} from '../SolutionNote'
import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  GraduationCap,
  HelpCircle,
  History,
  MessageCircle,
  Plus,
  Sparkles,
  StickyNote,
  Target,
  X,
  XCircle,
} from 'lucide-react';
import type { Question } from '../../types/question';
import { answerWord, isEchoBlank } from '../../lib/clozeEcho';
import { getExaminerInsight } from '../../lib/examinerInsights';
import { SPRING_SNAPPY } from '../../lib/motion';
import { useRoutineModal } from '../RoutineContext';
import { useCoach } from '../Coach';
import { readableAnswer } from '../../lib/latex';
import { MathText } from '../MathText';
import {QuickSolution} from './QuickSolution';
import { QuestionRoutineCard } from './QuestionRoutineCard';

export interface QuestionAnalysisPanelProps {
  question: Question;
  examFont: boolean;
  verdictHeader?: React.ReactNode;
  standardAnswerBlock?: React.ReactNode;
  t3Message?: string | null;
  toneClass?: string;
  showDetailedAnalysis?: boolean;
  cheatTipLabel?: string;
  footerContent?: React.ReactNode;
}

const QUICK_MISTAKE_TAGS: Record<'math' | 'eng', readonly string[]> = {
  math: [
    '忘写 +C',
    '没分左右极限',
    '符号算反',
    '等价加减乱用',
    '公式记混',
    '计算粗心',
  ],
  eng: [
    '固定搭配漏记',
    '非谓语主被动混',
    '时态/单复数漏看',
    '熟词僻义',
    '漏看否定词',
  ],
};

function formatRecordTime(ts: number): string {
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

export const QuestionAnalysisPanel: React.FC<QuestionAnalysisPanelProps> = ({
  question,
  examFont,
  verdictHeader,
  standardAnswerBlock,
  t3Message,
  toneClass = '',
  showDetailedAnalysis = true,
  cheatTipLabel = '秒杀锦囊：',
  footerContent,
}) => {
  const {
    progressMap,
    attemptHistory,
    openStudyRecords,
    addQuestionNote,
    removeQuestionNote,
  } = useRoutineModal();
  const coach = useCoach();
  const [activeTab, setActiveTab] = useState<'examiner' | 'record'>('examiner');
  const [noteInput, setNoteInput] = useState('');

  const isMath = question.subject === 'math';
  const presetMistakeTags = QUICK_MISTAKE_TAGS[question.subject];
  const existingNotes = progressMap[question.id]?.notes ?? [];
  const insight = useMemo(() => getExaminerInsight(question), [question]);

  const progress = progressMap[question.id];
  const questionAttempts = useMemo(
    () => attemptHistory.filter((item) => item.questionId === question.id),
    [attemptHistory, question.id]
  );

  const attemptCount = Math.max(progress?.attempts ?? 0, questionAttempts.length);
  const correctCount = progress?.correctCount ?? questionAttempts.filter((a) => a.tier === 'mastered').length;
  const accuracyPct =
    attemptCount > 0 ? Math.round((correctCount / attemptCount) * 100) : 0;

  const handleSaveNote = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = noteInput.trim();
    if (!cleaned) return;
    addQuestionNote(question.id, cleaned);
    setNoteInput('');
  };

  const handleTogglePresetTag = (label: string) => {
    const normalized = `#${label}`;
    if (existingNotes.includes(normalized)) {
      removeQuestionNote(question.id, normalized);
    } else {
      addQuestionNote(question.id, label);
    }
  };

  const echoWord = question.questionType === 'cloze' && isEchoBlank(question) ? answerWord(question) : '';

  return (
    <motion.div
      key={`analysis_panel_${question.id}`}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={SPRING_SNAPPY}
      className={`analysis-box surface-card rounded-[22px] p-4 sm:p-5 space-y-4 ${toneClass}`}
    >
      {echoWord && (
        <p className="caption-micro rounded-full bg-sky-500/12 px-2.5 py-1 font-semibold text-sky-700 dark:text-sky-300">
          复现空 · 正确答案原词「{echoWord}」在文章中出现过
        </p>
      )}
      {/* Top Verdict + Live Record Status */}
      {(verdictHeader || attemptCount > 0) && (
        <div className="answer-status flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1">{verdictHeader}</div>

          {attemptCount > 0 && (
            <button
              type="button"
              data-testid="question-recorded-pill"
              onClick={() => setActiveTab((t) => (t === 'record' ? 'examiner' : 'record'))}
              className="pressable caption-micro inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/12 px-2.5 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums"
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              <span>已记录 · 第 {attemptCount} 次</span>
            </button>
          )}
        </div>
      )}



      {/* Segmented Switcher: Examiner Perspective vs Per-Question Record */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="glass-well inline-flex rounded-full p-0.5">
          <button
            type="button"
            onClick={() => setActiveTab('examiner')}
            className={`relative pressable rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
              activeTab === 'examiner'
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {activeTab === 'examiner' && (
              <motion.span
                layoutId={`analysis-tab-${question.id}`}
                transition={SPRING_SNAPPY}
                className="glass-pill-active absolute inset-0 rounded-full"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1">
              <GraduationCap className="h-3.5 w-3.5" />
              解法
            </span>
          </button>

          <button
            type="button"
            data-testid="question-record-tab"
            onClick={() => setActiveTab('record')}
            className={`relative pressable rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
              activeTab === 'record'
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {activeTab === 'record' && (
              <motion.span
                layoutId={`analysis-tab-${question.id}`}
                transition={SPRING_SNAPPY}
                className="glass-pill-active absolute inset-0 rounded-full"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1 tabular-nums">
              <History className="h-3.5 w-3.5" />
              做题记录{attemptCount > 0 ? ` (${attemptCount})` : ''}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {coach && (
            <button
              type="button"
              data-testid="analysis-handoff-teacher-btn"
              onClick={() => coach.open("teacher",question,"请根据我的这次作答，只带我补最关键的一步。")}
              className="pressable caption-micro inline-flex items-center gap-1 rounded-full bg-[var(--ink)] px-2.5 py-1 font-medium text-[var(--bg-app)]"
            >
              <MessageCircle className="h-3 w-3" />
              <span>追问这一步</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => openStudyRecords('gaps')}
            className="pressable caption-micro inline-flex items-center gap-1 rounded-full bg-[var(--bg-subtle)] px-2.5 py-1 font-semibold text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/12"
          >
            <Target className="h-3 w-3" />
            <span>查漏补缺总览</span>
          </button>
        </div>
      </div>

      {activeTab === 'examiner' ? (
        <div className="space-y-3.5">
          {/* Personal Mistake Reminder Banner (zero spoilers: only visible after answering) */}
          {existingNotes.length > 0 && (
            <div
              data-testid="question-mistake-reminder"
              className="rounded-r-xl border-l-2 border-rose-500 bg-rose-500/[0.06] px-3.5 py-2.5 dark:border-rose-400 dark:bg-rose-400/[0.10]"
            >
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                <StickyNote className="h-3.5 w-3.5 shrink-0" />
                <span>上次踩坑提醒</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {existingNotes.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-card)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] border border-rose-500/20"
                  >
                    <MathText text={tag} isMath={isMath} as="span" />
                    <button
                      type="button"
                      aria-label={`删除便签 ${tag}`}
                      onClick={() => removeQuestionNote(question.id, tag)}
                      className="rounded-full p-0.5 text-[var(--text-muted)] transition-colors hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-300"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}

          <details className="extras"><summary>出题人视角 · 考点与常见错误</summary>
          <div
            data-testid="examiner-perspective-card"
            className="rounded-[18px] border border-sky-500/20 bg-sky-500/[0.05] dark:bg-sky-400/[0.08] p-3.5 sm:p-4 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-700 dark:text-sky-300">
                <GraduationCap className="h-4 w-4" />
                本题考点
              </span>
              <span className="caption-micro rounded-full bg-[var(--bg-card)] px-2.5 py-0.5 font-medium text-[var(--text-secondary)]">
                {insight.roleBadge}
              </span>
            </div>

            {/* Knowledge Point Chips */}
            <div className="flex flex-wrap gap-1.5" aria-label="考查知识点">
              {insight.knowledgePoints.map((kp) => (
                <span
                  key={kp}
                  className="caption-micro inline-flex items-center rounded-full border border-sky-500/25 bg-[var(--bg-card)] px-2.5 py-0.5 font-semibold text-[var(--text-primary)]"
                >
                  # {kp}
                </span>
              ))}
            </div>

            {/* Examiner Intent */}
            <div className="text-xs sm:text-[13px] leading-relaxed text-[var(--text-primary)]">
              <span className="font-semibold text-sky-700 dark:text-sky-300">
                命题意图：
              </span>
              <MathText text={insight.examinerIntent} isMath={isMath} as="span" />
            </div>

            {/* Planted Trap & Gap-Check */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="rounded-xl bg-[var(--bg-card)]/85 px-3 py-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                <div className="mb-0.5 inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-300">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  易错点
                </div>
                <div>
                  <MathText text={insight.plantedTrap} isMath={isMath} as="span" />
                </div>
              </div>

              <div className="rounded-xl bg-[var(--bg-card)]/85 px-3 py-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                <div className="mb-0.5 inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300">
                  <Target className="h-3.5 w-3.5" />
                  查漏补缺建议
                </div>
                <div>
                  <MathText text={insight.gapCheckAdvice} isMath={isMath} as="span" />
                </div>
              </div>
            </div>
          </div>

          </details>
          {standardAnswerBlock}

          {question.sourceAnomaly&&<MathText as="div" isMath={isMath} className="text-xs text-[var(--text-secondary)]" text={question.sourceAnomaly}/>}
          {showDetailedAnalysis && question.analysis && (
            <div className="border-t border-[var(--border-subtle)]/70 pt-3 space-y-1.5">

              <QuickSolution q={question} examFont={examFont}/>
            </div>
          )}

          {coach?.inline(question)}
          {/* Compact 1-Line Collapsible Routine Card */}
          <QuestionRoutineCard question={question} />

          {!showDetailedAnalysis && question.cheatTip && (
            <div className="flex items-start gap-2 rounded-[14px] bg-[var(--bg-subtle)] px-3 py-2 text-xs leading-relaxed text-[var(--text-secondary)]">
              <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
              <div>
                <span className="font-semibold text-[var(--text-primary)]">
                  {cheatTipLabel}
                </span>
                <MathText text={question.cheatTip} isMath={isMath} />
              </div>
            </div>
          )}

          {t3Message && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/12 px-3.5 py-2.5 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
              🛡️ {t3Message}
            </div>
          )}

          {/* Quick Universal Mistake Sticky Note Bar (synced to Red Book) */}
          <div
            data-testid="question-mistake-note-box"
            className="space-y-2.5 border-t border-[var(--border-subtle)]/80 pt-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <StickyNote className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                我的专属踩坑便签
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">
                同步至红宝书 · 重做本题自动提醒
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {presetMistakeTags.map((label) => {
                const isActive = existingNotes.includes(`#${label}`);
                return (
                  <button
                    key={label}
                    type="button"
                    data-testid={`preset-mistake-tag-${label}`}
                    aria-pressed={isActive}
                    onClick={() => handleTogglePresetTag(label)}
                    className={`rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                      isActive
                        ? 'bg-[var(--ink)] text-[var(--bg-app)]'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {isActive ? '✓ ' : '+ '}
                    {label}
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleSaveNote} className="flex gap-2">
              <input
                type="text"
                data-testid="examiner-mistake-note-input"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder={
                  isMath
                    ? '顺手记一句（支持 $公式$，如：看到 $e^{1/x}$ 先分左右）...'
                    : '顺手记一句踩坑提醒（如：suggest 后接 doing）...'
                }
                className="min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
              />
              <button
                type="submit"
                data-testid="examiner-mistake-note-submit"
                disabled={!noteInput.trim()}
                className="pressable inline-flex shrink-0 items-center gap-1 rounded-xl bg-[var(--ink)] px-3 py-1.5 text-xs font-medium text-[var(--bg-app)] disabled:opacity-45"
              >
                <Plus className="h-3.5 w-3.5" />
                记下
              </button>
            </form>
          </div>
        </div>
      ) : (
        <div data-testid="question-record-panel" className="space-y-3.5">
          {/* Stats Strip */}
          <div className="glass-well grid grid-cols-3 divide-x divide-[var(--border-subtle)] rounded-[16px] py-2.5 text-center text-xs tabular-nums">
            <div className="px-2">
              <div className="caption-micro text-[var(--text-muted)]">累计作答</div>
              <div className="mt-0.5 font-bold">{attemptCount} 次</div>
            </div>
            <div className="px-2">
              <div className="caption-micro text-[var(--text-muted)]">历史正确率</div>
              <div className="mt-0.5 font-bold">{accuracyPct}%</div>
            </div>
            <div className="px-2">
              <div className="caption-micro text-[var(--text-muted)]">掌握状态</div>
              <div className="mt-0.5 font-bold">
                {progress?.killedAt
                  ? '已通过复习'
                  : progress?.inKillPool
                    ? '错题巩固中'
                    : progress?.mastery === 1
                      ? '已掌握'
                      : progress?.mastery === 0.5
                        ? '半对复盘'
                        : '待完成自评'}
              </div>
            </div>
          </div>

          {/* Per-question Chronological Attempt Log */}
          {questionAttempts.length > 0 ? (
            <div className="space-y-2 max-h-52 overflow-y-auto pr-0.5">
              {questionAttempts.map((rec, idx) => (
                <div
                  key={rec.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-subtle)] px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {rec.tier === 'mastered' ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    ) : rec.tier === 'half' ? (
                      <HelpCircle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                    )}
                    <span className="font-semibold text-[var(--text-primary)]">
                      第 {questionAttempts.length - idx} 次 ·{' '}
                      {rec.tier === 'mastered'
                        ? '已掌握'
                        : rec.tier === 'half'
                          ? '半对/算错'
                          : '答错待补'}
                    </span>
                    <NoteView a={rec}/>
                    {rec.userAnswer && (
                      <span className="min-w-0 break-words text-[var(--text-secondary)]">
                        你的作答：<MathText text={readableAnswer(rec.userAnswer)} isMath={isMath}/>
                      </span>
                    )}
                  </div>
                  <span className="caption-micro inline-flex shrink-0 items-center gap-1 text-[var(--text-muted)] tabular-nums">
                    <Clock className="h-3 w-3" />
                    {formatRecordTime(rec.answeredAt)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl bg-[var(--bg-subtle)] px-3.5 py-3 text-xs text-[var(--text-muted)]">
              完成本题作答或自评后，系统会自动记入你的个人做题档案。
            </div>
          )}

          {/* Inline Gap-Check Notes */}
          <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
            <div className="caption-micro font-semibold text-[var(--text-secondary)]">
              本题错因 / 查漏补缺笔记
            </div>
            {existingNotes.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {existingNotes.map((tag) => (
                  <span
                    key={tag}
                    className="caption-micro inline-flex items-center gap-1 rounded-full bg-rose-600/10 px-2.5 py-0.5 font-semibold text-rose-800 dark:bg-rose-400/15 dark:text-rose-300"
                  >
                    <MathText text={tag} isMath={isMath} as="span" />
                    <button
                      type="button"
                      aria-label={`删除便签 ${tag}`}
                      onClick={() => removeQuestionNote(question.id, tag)}
                      className="rounded-full p-0.5 hover:bg-black/10 dark:hover:bg-white/10"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <form onSubmit={handleSaveNote} className="flex gap-2">
              <input
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="记一条查漏补缺笔记（如：#等价替换漏系数）..."
                className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <button
                type="submit"
                className="pressable inline-flex shrink-0 items-center gap-1 rounded-xl bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                记录
              </button>
            </form>
          </div>
        </div>
      )}

      {footerContent}
    </motion.div>
  );
};

export default QuestionAnalysisPanel;
