import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, History, RefreshCw } from 'lucide-react';
import type { Question, Subject } from '../../types/question';
import type { AppState, VocabEntry } from '../../types/storage';
import { useCoach } from '../Coach';
import { inPractice } from '../../lib/studyPlan';
import { canRecommend, buildSmartTrainingQueue } from '../../lib/roiEngine';
import { groupQuestionsForPractice } from '../../lib/practiceSession';
import { useScrollQuestionTop } from '../../lib/questionScroll';
import type { IslandPayload } from '../DynamicIsland';
import { useRoutineModal } from '../RoutineContext';
import { QuestionRenderer } from '../questions/QuestionRenderer';

export interface SmartTrainingModeProps {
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
  onBackToDashboard: () => void;
}

export const SmartTrainingMode: React.FC<SmartTrainingModeProps> = ({
  subject,
  questions: source,
  allQuestions,
  appState,
  onUpdateAppState,
  onTriggerIsland,
  onQuestionChange,
  onCaptureVocab,
  onBackToDashboard,
}) => {
  const plan=useCoach()?.plan;
  const questions=useMemo(()=>plan ? source.filter(q=>inPractice(q,plan)) : source,[source,plan]);
  const { openStudyRecords } = useRoutineModal();
  const [sessionSeed, setSessionSeed] = useState(0);
  const [currentIndex, setCurrentIndex] = useState(0);

  // Snapshot the session so a grade does not change the current question.
  const sessionQueue = useMemo(() => {
    const rawQueue = buildSmartTrainingQueue(
      subject,
      questions,
      appState.progressMap,
      12,
      Date.now(),
      sessionSeed
    );
    return groupQuestionsForPractice(rawQueue);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject, questions, sessionSeed]);

  const allMastered = useMemo(() => {
    const verified = questions.filter((q) => canRecommend(q));
    if (verified.length === 0) return false;
    return verified.every((q) => {
      const p = appState.progressMap[q.id];
      return p !== undefined && (p.killedAt !== undefined || (p.mastery >= 1 && !p.inKillPool));
    });
  }, [questions, appState.progressMap]);

  useEffect(() => {
    setCurrentIndex(0);
  }, [subject, sessionSeed, questions]);

  const activeItem = sessionQueue[currentIndex];
  const activeQuestionId = activeItem
    ? activeItem.kind === 'banked_cloze_group'
      ? activeItem.questions[0]?.id ?? ''
      : activeItem.question.id
    : '';
  const questionTopRef = useRef<HTMLDivElement>(null);
  useScrollQuestionTop(questionTopRef, activeQuestionId, !!activeItem);

  useEffect(() => {
    if (activeQuestionId) {
      onQuestionChange(activeQuestionId);
    }
  }, [activeQuestionId, onQuestionChange]);

  const handleNext = () => {
    if (currentIndex < sessionQueue.length - 1) {
      setCurrentIndex((i) => i + 1);
    }
  };

  const handlePrev = () => {
    if (currentIndex > 0) {
      setCurrentIndex((i) => i - 1);
    }
  };

  const handleRestartBatch = () => {
    setSessionSeed((s) => s + 1);
    setCurrentIndex(0);
  };

  if (sessionQueue.length === 0) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <div className="surface-card rounded-2xl p-8 text-center space-y-3">
          <p className="text-sm font-semibold">当前科目暂无可用题目</p>
          <button
            type="button"
            onClick={onBackToDashboard}
            className="pressable rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-2 text-xs font-semibold"
          >
            返回总览仪表盘
          </button>
        </div>
      </div>
    );
  }

  const hasSplitPassage = Boolean(
    activeItem &&
      (activeItem.kind === 'banked_cloze_group' ||
        activeItem.question.passage.trim().length > 0)
  );
  return (
    <div
      className={`mx-auto w-full ${
        hasSplitPassage ? 'max-w-6xl' : 'max-w-3xl'
      } space-y-4 px-3.5 py-4 sm:space-y-5 sm:px-6 sm:py-6`}
    >
      <div className="session-heading">
        <div className="session-row">
          <h2>{allMastered?'巩固练习':'智能特训'}</h2>
          <span className="counter">{currentIndex+1} / {sessionQueue.length}</span>
          <button type="button" aria-label="做题记录" onClick={()=>openStudyRecords('history')}><History/><span className="hidden sm:inline">做题记录</span></button>
          <button type="button" onClick={handleRestartBatch}><RefreshCw/>换一组</button>
        </div>
        <div className="step-map" aria-label="跳转题目">
          {sessionQueue.map((item,idx)=>
            <button key={item.key} type="button" aria-label={'第 '+(idx+1)+' 题'} aria-current={idx===currentIndex?'step':undefined}
              className={idx<currentIndex?'prev-step':''} onClick={()=>setCurrentIndex(idx)}><i/></button>)}
        </div>
      </div>

      {/* Active Question */}
      {activeItem && (
        <div ref={questionTopRef} data-testid="smart-question-top">
          <QuestionRenderer
            item={activeItem}
            allQuestions={allQuestions}
            appState={appState}
            practiceMode="normal"
            onUpdateAppState={onUpdateAppState}
            onTriggerIsland={onTriggerIsland}
            onCaptureVocab={onCaptureVocab}
          />
        </div>
      )}

      {/* Bottom Step Navigation */}
      <div className="next-controls">
        <button
          type="button"
          disabled={currentIndex === 0}
          onClick={handlePrev}
          className="pressable inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-2.5 text-xs font-semibold disabled:opacity-40 sm:py-2"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          上一题
        </button>

        {currentIndex < sessionQueue.length - 1 ? (
          <button
            type="button"
            onClick={handleNext}
            className="pressable inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-xs font-semibold text-white shadow-xs sm:py-2"
          >
            下一题
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={handleRestartBatch}
            className="pressable inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs sm:py-2"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            开启下一组
          </button>
        )}


      </div>
    </div>
  );
};

export default SmartTrainingMode;
