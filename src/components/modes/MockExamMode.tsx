import {ExamSolution} from '../questions/ExamSolution'
import { SheetSelect, confirmAction } from '../Sheets';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useScrollQuestionTop } from '../../lib/questionScroll';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileCheck2,
  MessageCircle,
  Play,
  NotebookPen,
  Target,
} from 'lucide-react';
import { useCoach } from '../Coach';
import type { Question, Subject } from '../../types/question';
import type { AppState, MockExamRecord, TrainingMode, VocabEntry } from '../../types/storage';
import {
  buildMockExamPaper,
  evaluateMockExam,
  getModulesForSubject,
  type MockExamEvaluation,
} from '../../lib/roiEngine';
import {
  applyQuestionOutcome,
  groupQuestionsForPractice,
} from '../../lib/practiceSession';
import { gradeErrorCorrection, gradeObjective } from '../../lib/grading';
import type { IslandPayload } from '../DynamicIsland';
import { QuestionRenderer } from '../questions/QuestionRenderer';
import { examSlotState, normalizePreparation, weekIndex } from '../../lib/studyPlan';
import { buildPrintablePaper } from '../../lib/printablePaper';
import { clearMockSession, loadMockSession, remainingSeconds, saveMockSession, type MockSessionSnapshot } from '../../lib/mockSession';
import { printHtmlDocument, saveTextDocument } from '../../lib/documentExport';
import { MathText } from '../MathText';

export interface MockExamModeProps {
  subject: Subject;
  questions: Question[];
  allQuestions: Question[];
  appState: AppState;
  resetKey?: number;
  onUpdateAppState: React.Dispatch<React.SetStateAction<AppState>>;
  onTriggerIsland: (payload: IslandPayload) => void;
  onQuestionChange: (questionId: string) => void;
  onCaptureVocab: (
    entry: Omit<VocabEntry, 'id' | 'addedAt' | 'reviewCount' | 'mastered'>
  ) => void;
  onLaunchMode: (mode: TrainingMode, preselectedModuleId?: string) => void;
  onBackToDashboard: () => void;
}



function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const SELF_ASSESS_TYPES = new Set(['calc', 'app', 'proof', 'trans_ce', 'writing']);

function mockItemScore(q: Question, raw: string | undefined): number {
  if (['choice', 'vocab_grammar', 'reading', 'tf', 'cloze', 'trans_choice', 'banked_cloze'].includes(q.questionType)) {
    return gradeObjective(q, raw ?? '').scoreEarned;
  }
  if (q.questionType === 'error_corr') {
    if (!raw) return 0;
    if (raw.includes('|')) {
      const idx = raw.indexOf('|');
      return gradeErrorCorrection(q, raw.slice(0, idx), raw.slice(idx + 1)).scoreEarned;
    }
    return gradeErrorCorrection(q, raw, '').scoreEarned;
  }
  if (!raw || !raw.trim()) return 0;
  const trimmed = raw.trim();
  if (trimmed === '__SELF__:mastered') return q.score;
  if (trimmed === '__SELF__:half') return Math.round(q.score * 0.5 * 10) / 10;
  if (trimmed === '__SELF__:forgot') return 0;
  const n = Number(trimmed);
  return Number.isFinite(n) ? Math.min(q.score, Math.max(0, Math.round(n * 10) / 10)) : 0;
}

function displayAnswerFor(q: Question): string {
  const ans = q.answer || '';
  if (ans.startsWith('__SELF__')) return '见参考解析与解题要点';
  if (q.questionType === 'error_corr' && ans.includes('|')) {
    const [letter, word] = ans.split('|');
    return `${letter}（改为 ${word}）`;
  }
  return ans || '见解析';
}

function displayUserAnswer(draft: string | undefined, raw: string | undefined): string {
  const d = (draft || '').trim();
  const r = (raw || '').trim();
  const tag =
    r === '__SELF__:mastered' ? '【自评：全对】'
      : r === '__SELF__:half' ? '【自评：半对】'
        : r === '__SELF__:forgot' ? '【自评：不对】' : '';
  if (!d && !r) return '（未作答）';
  if (tag) return d ? `${d}\n${tag}` : tag;
  return d && d !== r ? `${d}\n（作答记录：${r}）` : r || d;
}

export const MockExamMode: React.FC<MockExamModeProps> = ({
  subject,
  questions,
  allQuestions,
  appState,
  resetKey = 0,
  onUpdateAppState,
  onTriggerIsland,
  onQuestionChange,
  onCaptureVocab,
  onLaunchMode,
  onBackToDashboard,
}) => {
  const examMinutes = subject==='math'?120:150;
  const EXAM_DURATION_SEC = examMinutes * 60;
  const availableYears = useMemo(() => {
    const yrs = new Set<number>();
    for (const q of questions) {
      if (q.subject === subject && !q.simulated) yrs.add(q.year);
    }
    return [...yrs].sort((a, b) => b - a);
  }, [questions, subject]);

  const coach = useCoach();
  const sprint = coach?.plan.index === 3;
  const prep = coach?.plan.p ?? normalizePreparation();
  const slot = examSlotState(prep, subject);
  // 真题阶段每周提醒一次按真实考试时段做卷。
  const [weeklySlotTip, setWeeklySlotTip] = useState(false);
  const [printTip, setPrintTip] = useState('');
  useEffect(() => {
    if (coach?.plan.index !== 2) {
      setWeeklySlotTip(false);
      return;
    }
    try {
      const week = weekIndex();
      const seen = Number(localStorage.getItem('zhidu.examSlotWeek') || 0);
      if (seen === week) {
        setWeeklySlotTip(false);
        return;
      }
      localStorage.setItem('zhidu.examSlotWeek', String(week));
      setWeeklySlotTip(true);
    } catch {
      setWeeklySlotTip(false);
    }
  }, [coach?.plan.index]);
  const choices = availableYears.filter(y=>sprint ? y>=2024 && y<=2026 : y>=2017 && y<=2023).reverse();
  const recommendation = choices.find(y=>!appState.mockHistory.some(r=>r.subject===subject && r.year===y)) ?? choices[0] ?? availableYears[0];
  const [selectedYear, setSelectedYear] = useState<number>(recommendation);
  const [phase, setPhase] = useState<'setup' | 'active' | 'report'>('setup');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [thoughts,setThoughts]=useState<Record<string,string>>({})
  const [previousAttempts,setPreviousAttempts]=useState<Set<string>>(new Set())
  const [subjectiveDrafts, setSubjectiveDrafts] = useState<Record<string, string>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [remainingSec, setRemainingSec] = useState(EXAM_DURATION_SEC);
  const [isTimedOut, setIsTimedOut] = useState(false);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [evaluation, setEvaluation] = useState<MockExamEvaluation | null>(null);
  const [paletteExpanded, setPaletteExpanded] = useState(false);
  const [resumable, setResumable] = useState<{
    year: number;
    answeredCount: number;
    remainingSec: number;
    totalQuestions: number;
  } | null>(null);
  const deadlineRef = useRef(0);
  const startedAtRef = useRef(0);
  const lastRecordIdRef = useRef('');
  const assessedIntoProgressRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const snap = loadMockSession(subject);
    if (snap && availableYears.includes(snap.year)) {
      setSelectedYear(snap.year);
      setResumable({
        year: snap.year,
        answeredCount: Object.values(snap.answers).filter((v) => v && String(v).trim()).length,
        remainingSec: remainingSeconds(snap.deadlineAt),
        totalQuestions: buildMockExamPaper(subject, snap.year, questions).length,
      });
    } else {
      setResumable(null);
      setSelectedYear(recommendation);
    }
    setPhase('setup');
    setAnswers({});
    setThoughts({});
    setSubjectiveDrafts({});
    setCurrentIndex(0);
    setRemainingSec(EXAM_DURATION_SEC);
    setIsTimedOut(false);
    setPaletteExpanded(false);
    setShowSubmitConfirm(false);
    setEvaluation(null);
    deadlineRef.current = 0;
    startedAtRef.current = 0;
    lastRecordIdRef.current = '';
    assessedIntoProgressRef.current = new Set();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject, availableYears, resetKey]);

  const paperQuestions = useMemo(
    () => buildMockExamPaper(subject, selectedYear, questions),
    [subject, selectedYear, questions]
  );

  const displayItems = useMemo(
    () => groupQuestionsForPractice(paperQuestions),
    [paperQuestions]
  );

  const paperMaxScore = useMemo(
    () => Math.round(paperQuestions.reduce((acc, q) => acc + q.score, 0) * 10) / 10,
    [paperQuestions]
  );

  // Flag running exam so App back/navigation handlers confirm before leaving.
  useEffect(() => {
    try {
      if (phase === 'active') localStorage.setItem('zhidu.mock.running', '1');
      else localStorage.removeItem('zhidu.mock.running');
    } catch { /* ignore */ }
    return () => {
      try { localStorage.removeItem('zhidu.mock.running'); } catch { /* ignore */ }
    };
  }, [phase]);

  // Persist year, answers, thoughts, drafts, index and deadline continuously.
  useEffect(() => {
    if (phase !== 'active') return;
    const flush = () => {
      if (deadlineRef.current <= 0) return;
      const snap: MockSessionSnapshot = {
        version: 1,
        subject,
        year: selectedYear,
        answers,
        thoughts,
        subjectiveDrafts,
        currentIndex,
        startedAt: startedAtRef.current || (deadlineRef.current - EXAM_DURATION_SEC * 1000),
        deadlineAt: deadlineRef.current,
        durationSec: EXAM_DURATION_SEC,
        updatedAt: Date.now(),
      };
      saveMockSession(snap);
    };
    flush();
    const onVisibility = () => { if (document.hidden) flush(); };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
      flush();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, subject, selectedYear, answers, thoughts, subjectiveDrafts, currentIndex]);

  // Countdown derived from absolute end timestamp (background time never pauses).
  useEffect(() => {
    if (phase !== 'active') return;
    const syncRemaining = () => {
      if (deadlineRef.current > 0) setRemainingSec(remainingSeconds(deadlineRef.current));
    };
    syncRemaining();
    const timer = window.setInterval(syncRemaining, 500);
    const onVisible = () => { if (!document.hidden) syncRemaining(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', syncRemaining);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', syncRemaining);
    };
  }, [phase]);

  useEffect(() => {
    if (phase === 'active' && remainingSec === 0 && !isTimedOut) {
      setIsTimedOut(true);
      setShowSubmitConfirm(true);
    }
  }, [phase, remainingSec, isTimedOut]);

  const activeItem = displayItems[currentIndex];
  const activeQuestionId = activeItem
    ? activeItem.kind === 'banked_cloze_group'
      ? activeItem.questions[0]?.id ?? ''
      : activeItem.question.id
    : '';
  const questionTopRef = useRef<HTMLDivElement>(null);
  useScrollQuestionTop(questionTopRef, activeQuestionId, phase === 'active' && !!activeItem);

  useEffect(() => {
    if (phase === 'active' && activeQuestionId) {
      onQuestionChange(activeQuestionId);
    }
  }, [phase, activeQuestionId, onQuestionChange]);

  const handleStartExam = (yearOverride?: number) => {
    if (yearOverride !== undefined) {
      setSelectedYear(yearOverride);
    }
    clearMockSession(subject);
    startedAtRef.current = Date.now();
    deadlineRef.current = startedAtRef.current + EXAM_DURATION_SEC * 1000;
    lastRecordIdRef.current = '';
    assessedIntoProgressRef.current = new Set();
    setAnswers({});
    setThoughts({});
    setSubjectiveDrafts({});
    setCurrentIndex(0);
    setRemainingSec(EXAM_DURATION_SEC);
    setIsTimedOut(false);
    setShowSubmitConfirm(false);
    setEvaluation(null);
    setResumable(null);
    setPhase('active');
  };

  const handleResumeExam = () => {
    const snap = loadMockSession(subject);
    if (!snap) return;
    setSelectedYear(snap.year);
    setAnswers(snap.answers);
    setThoughts(snap.thoughts);
    setSubjectiveDrafts(snap.subjectiveDrafts);
    setCurrentIndex(Math.max(0, snap.currentIndex));
    deadlineRef.current = snap.deadlineAt;
    startedAtRef.current = snap.startedAt;
    lastRecordIdRef.current = '';
    assessedIntoProgressRef.current = new Set();
    const left = remainingSeconds(snap.deadlineAt);
    setRemainingSec(left);
    setIsTimedOut(left <= 0);
    setShowSubmitConfirm(left <= 0);
    setEvaluation(null);
    setResumable(null);
    setPhase('active');
  };

  const handleConfirmSubmit = () => {
    setPreviousAttempts(new Set((appState.attemptHistory||[]).map(a=>a.id)))
    const evalResult = evaluateMockExam(subject, selectedYear, paperQuestions, answers);
    const durationSec = Math.max(1, EXAM_DURATION_SEC - remainingSec);

    const writtenAtSubmit = new Set<string>();
    for (const q of paperQuestions) {
      const rawAns = answers[q.id];
      if (!rawAns || !rawAns.trim() || q.hasVerifiedAnswer === false) continue;
      if (
        SELF_ASSESS_TYPES.has(q.questionType) &&
        rawAns !== '__SELF__:mastered' &&
        rawAns !== '__SELF__:half' &&
        rawAns !== '__SELF__:forgot'
      ) continue;
      writtenAtSubmit.add(q.id);
    }
    assessedIntoProgressRef.current = writtenAtSubmit;

    const record: MockExamRecord = {
      id: `mock_${subject}_${selectedYear}_${Date.now()}`,
      subject,
      year: selectedYear,
      completedAt: Date.now(),
      durationSec,
      totalScore: evalResult.totalScore,
      maxScore: evalResult.maxScore,
      target120Gap: evalResult.target120Gap,
      moduleBreakdown: evalResult.moduleBreakdown,
      weakModules: evalResult.weakModules,
      answers: { ...answers },
    };

    // Sync answered questions into progressMap (wrong answers automatically enter Kill Pool)
    lastRecordIdRef.current = record.id;
    onUpdateAppState((prev) => {
      let working: AppState = {
        ...prev,
        mockHistory: [record, ...prev.mockHistory].slice(0, 40),
      };

      for (const q of paperQuestions) {
        const rawAns = answers[q.id];
        if (!rawAns || rawAns.trim().length === 0) continue;
        if (q.hasVerifiedAnswer === false) continue;
        if (
          SELF_ASSESS_TYPES.has(q.questionType) &&
          rawAns !== '__SELF__:mastered' &&
          rawAns !== '__SELF__:half' &&
          rawAns !== '__SELF__:forgot'
        ) continue;

        if (q.questionType === 'error_corr') {
          const idx = rawAns.indexOf('|');
          const letter = idx >= 0 ? rawAns.slice(0, idx) : rawAns;
          const fix = idx >= 0 ? rawAns.slice(idx + 1) : '';
          const ecRes = gradeErrorCorrection(q, letter, fix);
          const full = ecRes.locationCorrect && ecRes.fixCorrect;
          working = applyQuestionOutcome(working, {
            question: q,
            tier: full ? 'mastered' : 'forgot',
            mode: 'normal',
            userAnswer: rawAns,
            thought: thoughts[q.id],
            allQuestions,
            triggerIslandOnMastered: false,
          }).nextState;
        } else if (
          q.questionType === 'fill' ||
          q.questionType === 'calc' ||
          q.questionType === 'app' ||
          q.questionType === 'proof' ||
          q.questionType === 'trans_ce' ||
          q.questionType === 'writing'
        ) {
          const tier =
            rawAns === '__SELF__:mastered'
              ? 'mastered'
              : rawAns === '__SELF__:half'
                ? 'half'
                : 'forgot';
          working = applyQuestionOutcome(working, {
            question: q,
            tier,
            mode: 'normal',
            userAnswer: rawAns,
            thought: thoughts[q.id],
            allQuestions,
            triggerIslandOnMastered: false,
          }).nextState;
        } else {
          const objRes = gradeObjective(q, rawAns);
          working = applyQuestionOutcome(working, {
            question: q,
            tier: objRes.isCorrect ? 'mastered' : 'forgot',
            mode: 'normal',
            userAnswer: rawAns,
            thought: thoughts[q.id],
            allQuestions,
            triggerIslandOnMastered: false,
          }).nextState;
        }
      }

      return working;
    });

    clearMockSession(subject);
    setResumable(null);
    setShowSubmitConfirm(false);
    setEvaluation(evalResult);
    setPhase('report');
  };

  // 成绩单对照参考答案自评：立即重算总分、120 分差值、板块明细，并同步保存到模考历史。
  const handleSelfAssess = (q: Question, tier: 'mastered' | 'half' | 'forgot') => {
    const nextAnswers = { ...answers, [q.id]: `__SELF__:${tier}` };
    setAnswers(nextAnswers);
    const nextEval = evaluateMockExam(subject, selectedYear, paperQuestions, nextAnswers);
    setEvaluation(nextEval);
    const shouldSyncProgress = !assessedIntoProgressRef.current.has(q.id);
    assessedIntoProgressRef.current.add(q.id);
    onUpdateAppState((prev) => {
      let working: AppState = {
        ...prev,
        mockHistory: (prev.mockHistory || []).map((r) =>
          r.id === lastRecordIdRef.current
            ? {
                ...r,
                totalScore: nextEval.totalScore,
                maxScore: nextEval.maxScore,
                target120Gap: nextEval.target120Gap,
                moduleBreakdown: nextEval.moduleBreakdown,
                weakModules: nextEval.weakModules,
                answers: { ...nextAnswers },
              }
            : r
        ),
      };
      if (shouldSyncProgress) {
        working = applyQuestionOutcome(working, {
          question: q,
          tier,
          mode: 'normal',
          userAnswer: subjectiveDrafts[q.id] || nextAnswers[q.id],
          thought: thoughts[q.id],
          allQuestions,
          triggerIslandOnMastered: false,
        }).nextState;
      }
      return working;
    });
  };

  // 安卓走原生系统打印面板（可直接打印或另存为 PDF），Web 走新窗口打印。
  const exportPrintable = async () => {
    try {
      const html = buildPrintablePaper(subject, selectedYear, paperQuestions, examMinutes, paperMaxScore);
      const res = await printHtmlDocument({
        title: `知渡-${subject === 'math' ? '高数' : '英语'}-${selectedYear}-打印版`,
        filename: `知渡-${subject === 'math' ? '高数' : '英语'}-${selectedYear}-打印版.html`,
        html,
      });
      setPrintTip(res.message);
    } catch (err) {
      setPrintTip('打印启动失败：' + (err instanceof Error ? err.message : '未知错误'));
    }
  };

  const exportPrintableFile = async () => {
    try {
      const html = buildPrintablePaper(subject, selectedYear, paperQuestions, examMinutes, paperMaxScore);
      const res = await saveTextDocument({
        filename: `知渡-${subject === 'math' ? '高数' : '英语'}-${selectedYear}-打印版.html`,
        content: html,
        mime: 'text/html',
      });
      setPrintTip(res.message);
    } catch (err) {
      setPrintTip('导出失败：' + (err instanceof Error ? err.message : '未知错误'));
    }
  };

  const modulesMap = useMemo(() => {
    return new Map(getModulesForSubject(subject).map((m) => [m.id, m]));
  }, [subject]);

  if (phase === 'setup') {
    const name=subject==='math'?'高等数学':'公共英语'
    return <div className="papers">
      {resumable && (
        <section className="panel" data-testid="mock-resume-card" style={{ borderColor: 'var(--accent-primary)', marginBottom: 12 }}>
          <div className="section-head"><h2>继续上次未完成的模考</h2></div>
          <p>
            {resumable.year} 年{subject === 'math' ? '高数' : '英语'}卷 · 已答 {resumable.answeredCount} / {resumable.totalQuestions} 题 ·{' '}
            {resumable.remainingSec > 0 ? `剩余 ${formatCountdown(resumable.remainingSec)}` : '考试时间已到，可进入后交卷核对'}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" data-testid="mock-resume-btn" onClick={handleResumeExam}>
              <Play size={15} fill="currentColor" />继续上次模考
            </button>
            <button
              type="button"
              onClick={() => {
                void confirmAction('放弃这套未交卷的作答并重新开始吗？（已交的历年成绩记录不受影响）').then((ok) => {
                  if (ok) handleStartExam(resumable.year);
                });
              }}
            >
              重新开始
            </button>
          </div>
        </section>
      )}
      <section className="paper-cover">
        <FileCheck2 className="study-paper" size={45} strokeWidth={1.55}/>
        <div className="paper-title">
          <span>河南专升本　/　历年真题模考</span>
          <h2>{selectedYear} 年 · {name}</h2>
          <p>共 {paperQuestions.length} 题　·　满分 {paperMaxScore} 分　·　{examMinutes} 分钟</p>
          {(slot.near || weeklySlotTip) && (
            <p className="exam-slot-tip">
              {slot.near
                ? `现在正好是考试时间（${name} ${slot.start} 开考），建议按真实时段做。`
                : `真题阶段建议每周在真实考试时段（${name} ${slot.start} 开考）做一次整卷模考。`}
            </p>
          )}
          <div className="paper-actions">
          <button type="button" onClick={()=>handleStartExam()}><Play size={15} fill="currentColor"/>开始模考</button>
          <button type="button" onClick={()=>void exportPrintable()}><NotebookPen size={15}/>打印 / 存 PDF</button>
          <button type="button" onClick={()=>void exportPrintableFile()}><NotebookPen size={15}/>导出打印版 HTML</button>
          </div>
        </div>
      </section>
      <section className="panel year-panel">
        <div className="section-head">
          <h2>选择试卷</h2>
          <SheetSelect aria-label="模考年份" name="year" value={String(selectedYear)} onChange={e=>setSelectedYear(Number(e.target.value))}>
            {availableYears.map(y=><option key={y} value={String(y)}>{y}年真题</option>)}
          </SheetSelect>
        </div>
        <div className="years">
          {availableYears.map(y=>{
            const last=appState.mockHistory.find(r=>r.subject===subject && r.year===y)
            return <button key={y} type="button" aria-pressed={y===selectedYear} onClick={()=>setSelectedYear(y)}>
              <b>{y}</b>
              <small>{last?'上次 '+last.totalScore+' 分':'真题卷'}</small>
            </button>
          })}
        </div>
        <p>{sprint?'冲刺阶段建议用近三年卷模拟考试。':'建议先做 2017–2023 年卷，近三年卷留到冲刺阶段。'}交卷后可查看分项得分与复习建议。</p>
        {printTip && <p>{printTip}</p>}
      </section>
    </div>
  }

  // Diagnostic Report View
  if (phase === 'report' && evaluation) {
    const gap = evaluation.target120Gap;
    return (
      <div className="mx-auto w-full max-w-5xl space-y-5 px-4 py-6 sm:px-6">
        <div className="surface-card rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
            <div className="space-y-1">
              <span className="caption-micro inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 font-semibold text-amber-700 dark:text-amber-300">
                <Target className="h-3.5 w-3.5" />
                120分差距诊断报告
              </span>
              <h2 className="display-heading text-xl font-bold">
                {evaluation.year}年{evaluation.subject === 'math' ? '高等数学' : '公共英语'}模考成绩单
              </h2>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                {evaluation.diagnosticReport.summary}
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-5 py-3 text-right tabular-nums">
              <div className="caption-micro text-[var(--text-muted)]">模考得分 / 卷面满分</div>
              <div className="mt-0.5 text-3xl font-bold text-[var(--text-primary)]">
                {evaluation.totalScore}
                <span className="text-base font-medium text-[var(--text-muted)]">
                  {' '}
                  / {evaluation.maxScore}
                </span>
              </div>
              <div className="caption-micro mt-1 font-semibold text-amber-600 dark:text-amber-400">
                {gap <= 0 ? `已超出 120 分线 ${Math.abs(gap)} 分` : `距 120 分还差 ${gap} 分`}
              </div>
            </div>
          </div>

          {evaluation.diagnosticReport.unverifiedNote && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{evaluation.diagnosticReport.unverifiedNote}</span>
            </div>
          )}

          {/* Module Breakdown */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">各考纲板块得分明细（薄弱板块优先提分）</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {Object.entries(evaluation.moduleBreakdown).map(([modId, stats]) => {
                const modMeta = modulesMap.get(modId);
                const pct = stats.max > 0 ? Math.min(100, (stats.earned / stats.max) * 100) : 0;
                const isWeak = evaluation.weakModules.includes(modId);
                return (
                  <div
                    key={modId}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="caption-micro rounded-md bg-[var(--bg-card)] px-2 py-0.5 font-semibold border border-[var(--border-subtle)]">
                          {modMeta?.roiTier ?? 'T1'}
                        </span>
                        <span className="text-xs font-semibold">
                          {modMeta?.name ?? modId}
                        </span>
                      </div>
                      <span className="text-xs font-bold tabular-nums">
                        {stats.earned} / {stats.max} 分
                      </span>
                    </div>

                    <div className="h-2 w-full rounded-full bg-[var(--bg-card)] overflow-hidden">
                      <div
                        style={{ width: `${pct}%` }}
                        className={`h-full rounded-full ${
                          isWeak ? 'bg-rose-500' : 'bg-emerald-500'
                        }`}
                      />
                    </div>

                    {isWeak && (
                      <button
                        type="button"
                        onClick={() => onLaunchMode('blast', modId)}
                        className="pressable text-xs font-semibold text-[var(--accent-primary)] hover:underline"
                      >
                        进入专项练习 →
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 逐题核对参考答案与主观题自评：不再盲估，对照解析逐题打分后总分自动重算 */}
          <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4" data-testid="mock-review-panel">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">逐题核对答案与主观题自评</h3>
              {(() => {
                const subQs = paperQuestions.filter((q) => SELF_ASSESS_TYPES.has(q.questionType));
                const done = subQs.filter((q) => {
                  const r = answers[q.id];
                  return r === '__SELF__:mastered' || r === '__SELF__:half' || r === '__SELF__:forgot';
                }).length;
                return (
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${done === subQs.length ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'}`}>
                    解答/翻译/作文自评 {done} / {subQs.length}
                  </span>
                );
              })()}
            </div>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              解答、翻译和写作题请对照下方参考答案与解析打分，点选后上方总分、距 120 分差值和各板块得分会立即自动重算。填空题支持自动判分，也可手动改判。
            </p>
            <div className="space-y-3">
              {paperQuestions.map((q) => {
                const isSub = SELF_ASSESS_TYPES.has(q.questionType);
                const canAssess = isSub || q.questionType === 'fill';
                const raw = answers[q.id];
                const isAssessed = raw === '__SELF__:mastered' || raw === '__SELF__:half' || raw === '__SELF__:forgot';
                const earned = mockItemScore(q, raw);
                const isMath = q.subject === 'math';
                return (
                  <div
                    key={q.id}
                    data-testid={`mock-review-${q.id}`}
                    className={`rounded-xl border p-3.5 space-y-2.5 ${isSub && !isAssessed ? 'border-amber-500/45 bg-amber-500/[0.04]' : 'border-[var(--border-subtle)] bg-[var(--bg-card)]'}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold">
                        第 {q.number} 题 <span className="font-normal text-[var(--text-muted)]">· {q.score} 分 · {modulesMap.get(q.moduleId)?.name ?? q.moduleId}</span>
                      </span>
                      {isSub && !isAssessed ? (
                        <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">待自评</span>
                      ) : (
                        <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold tabular-nums ${earned >= q.score ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : earned > 0 ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'}`}>
                          得 {earned} 分
                        </span>
                      )}
                    </div>

                    {q.passage && (
                      <details className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1.5">
                        <summary className="cursor-pointer text-xs font-semibold text-[var(--text-secondary)]">查看本篇阅读/完形原文</summary>
                        <MathText text={q.passage} isMath={isMath} className="mt-2 whitespace-pre-wrap text-xs leading-relaxed" />
                      </details>
                    )}

                    <MathText text={q.stem} isMath={isMath} className="block text-xs leading-relaxed text-[var(--text-primary)]" />

                    {q.options && q.options.length > 0 && q.questionType !== 'error_corr' && (
                      <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                        {q.options.map((opt, idx) => (
                          <div key={idx} className="rounded-md bg-[var(--bg-subtle)] px-2 py-1 text-[11px] text-[var(--text-secondary)]">
                            <MathText text={opt} isMath={isMath} />
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div className="rounded-lg bg-[var(--bg-subtle)] p-2.5">
                        <div className="caption-micro mb-1 font-semibold text-[var(--text-muted)]">我的作答 / 草稿 / 思路</div>
                        <div className="whitespace-pre-wrap text-xs leading-relaxed text-[var(--text-primary)]">
                          {SELF_ASSESS_TYPES.has(q.questionType)
                            ? displayUserAnswer(subjectiveDrafts[q.id], raw)
                            : (raw && !raw.startsWith('__SELF__') ? raw : (subjectiveDrafts[q.id] || displayUserAnswer('', raw)))}
                        </div>
                      </div>
                      <div className="rounded-lg bg-emerald-500/[0.07] p-2.5">
                        <div className="caption-micro mb-1 font-semibold text-emerald-700 dark:text-emerald-300">参考答案</div>
                        <MathText text={displayAnswerFor(q)} isMath={isMath} className="block text-xs leading-relaxed font-semibold" />
                      </div>
                    </div>

                    {isSub ? (
                      <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-2.5">
                        <div className="caption-micro mb-1 font-semibold text-[var(--text-muted)]">参考解析与给分要点</div>
                        <MathText text={q.analysis || '对照参考答案核对关键步骤。'} isMath={isMath} className="block text-xs leading-relaxed" />
                      </div>
                    ) : (
                      <details className="text-xs text-[var(--text-secondary)]">
                        <summary className="cursor-pointer font-semibold">查看解析</summary>
                        <MathText text={q.analysis || '暂无解析'} isMath={isMath} className="mt-1.5 block leading-relaxed" />
                      </details>
                    )}

                    <ExamSolution q={q}/>
                    {canAssess && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="text-[11px] text-[var(--text-muted)]">{isSub ? '对照后自评：' : '填空改判：'}</span>
                        {([
                          ['mastered', `全对 +${q.score}`],
                          ['half', `半对 +${Math.round(q.score * 0.5 * 10) / 10}`],
                          ['forgot', '不对 0'],
                        ] as const).map(([tier, label]) => {
                          const selected = raw === `__SELF__:${tier}`;
                          return (
                            <button
                              key={tier}
                              type="button"
                              data-testid={`self-assess-${q.id}-${tier}`}
                              onClick={() => handleSelfAssess(q, tier)}
                              className={`pressable rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                                selected
                                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white'
                                  : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setPhase('setup')}
                className="pressable rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-2 text-xs font-semibold"
              >
                返回重选年份
              </button>
              <button
                type="button"
                onClick={() => onLaunchMode('kill')}
                className="pressable inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white"
              >
                <NotebookPen className="h-3.5 w-3.5" />
                去错题本复习
              </button>
              {coach && (
                <button
                  type="button"
                  data-testid="mock-handoff-teacher-btn"
                  disabled={!appState.attemptHistory?.some(a=>!previousAttempts.has(a.id)&&a.subject===subject&&a.year===selectedYear&&answers[a.questionId])}
                  onClick={() => coach.handoffRecent(appState.attemptHistory?.filter(a=>!previousAttempts.has(a.id)&&a.subject===subject&&a.year===selectedYear&&answers[a.questionId]).map(a=>a.id))}
                  className="pressable inline-flex items-center gap-1.5 rounded-xl bg-[var(--ink)] px-4 py-2 text-xs font-semibold text-[var(--bg-app)]"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  交老师复盘 & 定制适配题
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onBackToDashboard}
              className="pressable rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-white"
            >
              回到首页
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Active Exam View
  const answeredCount = paperQuestions.filter((q) => Boolean(answers[q.id])).length;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 px-3.5 py-4 sm:space-y-5 sm:px-6 sm:py-6">
      {/* Exam Status Header */}
      <div className="exam-running surface-card flex flex-wrap items-center justify-between gap-2.5 rounded-2xl px-3.5 py-3 sm:gap-3 sm:px-5 sm:py-3.5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="display-heading text-base font-bold">
              {selectedYear}年{subject === 'math' ? '高等数学' : '公共英语'}整卷模考
            </h2>
            <span className="caption-micro rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 font-semibold tabular-nums">
              已答 {answeredCount} / {paperQuestions.length} 题
            </span>
          </div>
        </div>

          <div className="mock-exam-actions" role="group" aria-label="模考操作">
          <button
            type="button"
            data-testid="mock-exit-btn"
            onClick={onBackToDashboard}
              className="pressable mock-exam-exit"
          >
            保存并退出
          </button>
            <div className="mock-time-left" role="timer" aria-label="模考剩余时间">
            <Clock className="h-4 w-4" />
            <span>{formatCountdown(remainingSec)}</span>
          </div>

          <button
            type="button"
            onClick={() => setShowSubmitConfirm(true)}
              className="pressable mock-exam-grade"
          >
            <FileCheck2 className="h-3.5 w-3.5" />
            交卷判分
          </button>
        </div>
      </div>

      {/* Confirm Submit Modal / Inline Bar */}
      {showSubmitConfirm && (
        <div className="surface-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border-emerald-500/40 bg-emerald-500/[0.06] px-4 py-3">
          <span className="text-xs font-medium text-[var(--text-primary)]">
            {isTimedOut
              ? `${examMinutes} 分钟模考倒计时已结束（已作答 ${answeredCount} / ${paperQuestions.length} 题），请立即交卷生成「120分差距诊断报告」。`
              : `当前已作答 ${answeredCount} / ${paperQuestions.length} 题，确认立即交卷并生成「120分差距诊断报告」？`}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSubmitConfirm(false)}
              className="pressable rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium"
            >
              继续作答
            </button>
            <button
              type="button"
              onClick={handleConfirmSubmit}
              className="pressable inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              确认交卷
            </button>
          </div>
        </div>
      )}

      {/* Question Number Palette */}
      <div className="surface-card rounded-2xl p-3 sm:p-3.5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="caption-micro font-semibold text-[var(--text-muted)]">
            答题卡　{currentIndex+1} / {displayItems.length}
          </span>
          <button
            type="button"
            onClick={() => setPaletteExpanded((v) => !v)}
            aria-expanded={paletteExpanded} className="pressable text-[13px] font-semibold text-[var(--ink)]"
          >
            {paletteExpanded ? '收起题号' : '展开全部'}
          </button>
        </div>
        <div
          className="exam-map" data-expanded={paletteExpanded}
        >
          {displayItems.map((item, idx) => {
            const isGroup = item.kind === 'banked_cloze_group';
            const label = isGroup
              ? `${item.questions[0].number}-${item.questions[item.questions.length - 1].number}`
              : String(item.question.number);
            const isCurrent = idx === currentIndex;
            // Keep the active number in view, including the beginning and end of a paper.
            const inWindow = (length:number)=>{
              const start=Math.max(0,Math.min(currentIndex-Math.floor(length/2),displayItems.length-length))
              return idx>=start && idx<start+length
            }
            const isAnswered = isGroup
              ? item.questions.some((q) => Boolean(answers[q.id]))
              : Boolean(answers[item.question.id]);

            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {setCurrentIndex(idx);setPaletteExpanded(false)}} aria-current={isCurrent?'step':undefined}
                data-range={inWindow(5)?'near':inWindow(10)?'middle':'far'}
                className={`pressable shrink-0 min-w-[2rem] rounded-lg border px-2 py-1 text-xs font-semibold tabular-nums transition-colors ${
                  isCurrent
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white'
                    : isAnswered
                      ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Mock Question */}
      {activeItem && (
        <div ref={questionTopRef} data-testid="mock-question-top">
          <QuestionRenderer
            item={activeItem}
            allQuestions={allQuestions}
            appState={appState}
            practiceMode="normal"
            mockMode={true}
          mockThought={{value:thoughts[activeQuestionId]||'',change:value=>{
            const qs=activeItem.kind==='single'?[activeItem.question]:activeItem.questions
            setThoughts(prev=>({...prev,...Object.fromEntries(qs.map(q=>[q.id,value]))}))
          }}}
          mockAnswers={answers}
          mockDrafts={subjectiveDrafts}
          onChangeMockDraft={(qId, draft) =>
            setSubjectiveDrafts((prev) => ({ ...prev, [qId]: draft }))
          }
          onSelectMockAnswer={(qId, val) =>
            setAnswers((prev) => ({ ...prev, [qId]: val }))
          }
          onSelectMockAnswers={(updates) =>
            setAnswers((prev) => ({ ...prev, ...updates }))
          }
          onUpdateAppState={onUpdateAppState}
          onTriggerIsland={onTriggerIsland}
          onCaptureVocab={onCaptureVocab}
        />
        </div>
      )}

      <div className="next-controls">
        <button type="button" disabled={currentIndex === 0}
          onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
          className="pressable inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-2.5 text-xs font-semibold disabled:opacity-40 sm:py-2"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          上一题
        </button>

        <button
          type="button"
          disabled={currentIndex >= displayItems.length - 1}
          onClick={() =>
            setCurrentIndex((i) => Math.min(displayItems.length - 1, i + 1))
          }
          className="pressable inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-40 sm:py-2"
        >
          下一题
          <ArrowRight className="h-3.5 w-3.5" />
        </button>

        <span className="caption-micro col-span-2 text-center tabular-nums text-[var(--text-muted)] sm:col-span-1 sm:text-left">
          第 {currentIndex + 1} / {displayItems.length} 题组
        </span>
      </div>
    </div>
  );
};

export default MockExamMode;
