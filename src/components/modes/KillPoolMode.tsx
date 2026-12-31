import {MathText} from '../MathText';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Plus,
  NotebookPen,

  Tag,
  X,
} from 'lucide-react';
import type { Question, Subject } from '../../types/question';
import type { AppState, TrainingMode, VocabEntry } from '../../types/storage';
import { getKillPoolQuestions } from '../../lib/roiEngine';
import { formatStreakStars } from '../../lib/practiceSession';
import { useScrollQuestionTop } from '../../lib/questionScroll';
import type { IslandPayload } from '../DynamicIsland';
import { QuestionRenderer } from '../questions/QuestionRenderer';

export interface KillPoolModeProps {
  subject: Subject;
  questions: Question[];
  allQuestions: Question[];
  appState: AppState;
  onUpdateAppState: React.Dispatch<React.SetStateAction<AppState>>;
  onTriggerIsland: (payload: IslandPayload) => void;
  onQuestionChange: (questionId: string) => void;
  onCaptureVocab: (
    entry: Omit<VocabEntry, 'id' | 'addedAt' | 'reviewCount' | 'mastered'>
  ) => void;
  onLaunchMode: (mode: TrainingMode, preselectedModuleId?: string) => void;
  onBackToDashboard: () => void;
}

const PRESET_TAGS = ['#粗心算错', '#公式忘背', '#固定搭配', '#审题偏差'] as const;

export const KillPoolMode: React.FC<KillPoolModeProps> = ({
  subject,
  questions,
  allQuestions,
  appState,
  onUpdateAppState,
  onTriggerIsland,
  onQuestionChange,
  onCaptureVocab,
  onLaunchMode,
  onBackToDashboard,
}) => {
  const [noteDraft, setNoteDraft] = useState('');
  const [currentIndex, setCurrentIndex] = useState(0);

  // Snapshot the active Kill Pool list on mount/subject-change so answering a question doesn't yank it mid-review
  const [sessionQueueIds, setSessionQueueIds] = useState<string[]>(() =>
    getKillPoolQuestions(subject, questions, appState.progressMap).map((q) => q.id)
  );

  // Sync queue when subject changes or when new questions enter the pool while empty
  useEffect(() => {
    const live = getKillPoolQuestions(subject, questions, appState.progressMap).map(
      (q) => q.id
    );
    setSessionQueueIds(live);
    setCurrentIndex(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject, questions]);

  const livePoolQuestions = useMemo(
    () => getKillPoolQuestions(subject, questions, appState.progressMap),
    [subject, questions, appState.progressMap]
  );

  // Add any newly missed questions to the session queue without removing the currently viewed card mid-turn
  useEffect(() => {
    setSessionQueueIds((prev) => {
      if (prev.length === 0) {
        return livePoolQuestions.map((q) => q.id);
      }
      const existing = new Set(prev);
      const additions = livePoolQuestions
        .map((q) => q.id)
        .filter((id) => !existing.has(id));
      return additions.length > 0 ? [...prev, ...additions] : prev;
    });
  }, [livePoolQuestions]);

  const questionMap = useMemo(
    () => new Map(questions.map((q) => [q.id, q])),
    [questions]
  );

  const sessionQuestions = useMemo(
    () =>
      sessionQueueIds
        .map((id) => questionMap.get(id))
        .filter((q): q is Question => Boolean(q)),
    [sessionQueueIds, questionMap]
  );

  const safeIndex = Math.min(currentIndex, Math.max(0, sessionQuestions.length - 1));
  const activeQuestion = sessionQuestions[safeIndex];
  const questionTopRef = useRef<HTMLDivElement>(null);
  useScrollQuestionTop(questionTopRef, activeQuestion?.id ?? '', !!activeQuestion);

  useEffect(() => {
    if (activeQuestion) {
      onQuestionChange(activeQuestion.id);
      setNoteDraft('');
    }
  }, [activeQuestion, onQuestionChange]);

  const activeProgress = activeQuestion
    ? appState.progressMap[activeQuestion.id]
    : undefined;
  const activeStreak = activeProgress?.streak ?? 0;
  const isKilledNow = Boolean(activeProgress?.killedAt !== undefined && !activeProgress?.inKillPool);
  const starsDisplay = formatStreakStars(activeStreak, isKilledNow);
  const activeNotes = activeProgress?.notes ?? [];

  const handleAddNote = (textToAdd: string) => {
    if (!activeQuestion) return;
    const cleaned = textToAdd.trim();
    if (!cleaned) return;
    const normalizedTag = cleaned.startsWith('#') ? cleaned : `#${cleaned}`;

    onUpdateAppState((prev) => {
      const existingRecord = prev.progressMap[activeQuestion.id] ?? {
        questionId: activeQuestion.id,
        mastery: 0 as const,
        attempts: 1,
        correctCount: 0,
        streak: 0,
        inKillPool: true,
        lastAnsweredAt: Date.now(),
        nextReviewAt: Date.now(),
        notes: [],
      };

      const nextNotes = existingRecord.notes.includes(normalizedTag)
        ? existingRecord.notes
        : [...existingRecord.notes, normalizedTag];

      return {
        ...prev,
        progressMap: {
          ...prev.progressMap,
          [activeQuestion.id]: {
            ...existingRecord,
            notes: nextNotes,
          },
        },
      };
    });

    setNoteDraft('');
  };

  const handleRemoveNote = (tag: string) => {
    if (!activeQuestion) return;
    onUpdateAppState((prev) => {
      const rec = prev.progressMap[activeQuestion.id];
      if (!rec) return prev;
      return {
        ...prev,
        progressMap: {
          ...prev.progressMap,
          [activeQuestion.id]: {
            ...rec,
            notes: rec.notes.filter((n) => n !== tag),
          },
        },
      };
    });
  };

  if (sessionQuestions.length === 0) {
    const killedTotal = questions.filter(q=>q.subject===subject && appState.progressMap[q.id]?.killedAt!==undefined).length
    return <div className="empty-review">
      <NotebookPen className="study-empty" size={44} strokeWidth={1.55}/>
      <h2>{killedTotal>0?'已完成本轮复习':'暂无错题'}</h2>
      <p>{killedTotal>0?'本学科已通过复习 '+killedTotal+' 题。':'答错的题会自动收进错题本。'}<br/>每次距上次作答至少 20 小时，连续答对 3 次后移出。</p>
      <button type="button" onClick={()=>onLaunchMode('smart')}>前往智能特训<ArrowRight size={17}/></button>
      <button type="button" onClick={onBackToDashboard}>回到首页</button>
    </div>
  }

  const hasSplitPassage = Boolean(activeQuestion?.passage.trim().length);

  return (
    <div
      className={`mx-auto w-full ${
        hasSplitPassage ? 'max-w-6xl' : 'max-w-3xl'
      } space-y-4 px-3.5 py-4 sm:space-y-5 sm:px-6 sm:py-6`}
    >
      <div className="session-row">
        <h2>错题本</h2><span className="counter">{livePoolQuestions.length} 道待复习</span>
        <button onClick={onBackToDashboard}>回到首页</button>
      </div>

      {/* Personal Note Tags & 3-Streak Status Bar (placed before QuestionCard so note input is primary) */}
      <div className="surface-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              复习进度
            </span>
            <span
              className={`rounded-full border px-3 py-0.5 text-sm font-bold tracking-widest ${
                isKilledNow
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300'
              }`}
            >
              {starsDisplay} {isKilledNow ? '已掌握' : `${activeStreak}/3 连对`}
            </span>
          </div>

          <span className="caption-micro tabular-nums text-[var(--text-muted)]">
            第 {safeIndex + 1} / {sessionQuestions.length} 题
          </span>
        </div>

        {!isKilledNow && activeProgress && <p className="text-sm text-[var(--text-secondary)]">
          距上次作答至少 20 小时，答对才加星。建议下次复习在 {new Date(activeProgress.nextReviewAt).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}。
        </p>}

        {/* Notes / Tags */}
        <div className="flex flex-wrap items-center gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAddNote(noteDraft);
            }}
            className="flex flex-1 min-w-[220px] items-center gap-2"
          >
            <input
              type="text"
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              placeholder="添加错因或笔记"
              className="min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
            <button
              type="submit"
              className="pressable inline-flex items-center gap-1 rounded-xl bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              保存笔记
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-1.5">
            {PRESET_TAGS.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => handleAddNote(tag)}
                className="pressable rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-1 text-xs text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
              >
                {tag}
              </button>
            ))}
          </div>
        </div>

        {activeNotes.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {activeNotes.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 rounded-full border border-blue-500/30 bg-blue-500/10 px-2.5 py-0.5 text-xs font-medium text-blue-700 dark:text-blue-300"
              >
                <Tag className="h-3 w-3" />
                <MathText text={tag} isMath={subject==='math'}/>
                <button
                  type="button"
                  aria-label={`删除标签 ${tag}`}
                  onClick={() => handleRemoveNote(tag)}
                  className="ml-0.5 rounded-full p-0.5 hover:bg-black/10 dark:hover:bg-white/10"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Active Question */}
      {activeQuestion && (
        <div ref={questionTopRef} data-testid="killpool-question-top">
          <QuestionRenderer
            item={
              activeQuestion.questionType === 'banked_cloze'
                ? {
                    kind: 'banked_cloze_group',
                    key: activeQuestion.id,
                    passageId: activeQuestion.passageId ?? activeQuestion.id,
                    questions: [activeQuestion],
                  }
                : { kind: 'single', key: activeQuestion.id, question: activeQuestion }
            }
            allQuestions={allQuestions}
            appState={appState}
            practiceMode="kill_pool"
            onUpdateAppState={onUpdateAppState}
            onTriggerIsland={onTriggerIsland}
            onCaptureVocab={onCaptureVocab}
          />
        </div>
      )}

      {/* Navigation */}
      <div className="next-controls">
        <button
          type="button"
          disabled={safeIndex === 0}
          onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
          className="pressable inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-2.5 text-xs font-semibold disabled:opacity-40 sm:py-2"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          上一题
        </button>

        <button
          type="button"
          disabled={safeIndex >= sessionQuestions.length - 1}
          onClick={() =>
            setCurrentIndex((i) => Math.min(sessionQuestions.length - 1, i + 1))
          }
          className="pressable inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-40 sm:py-2"
        >
          下一题
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};

export default KillPoolMode;
