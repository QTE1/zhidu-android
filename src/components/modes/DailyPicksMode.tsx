import {practiceQuestion} from '../../lib/practiceBank'
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, History, House } from 'lucide-react';
import type { Question, Subject } from '../../types/question';
import type { AppState, VocabEntry } from '../../types/storage';
import { getDailyPicks } from '../../lib/dailyPicks';
import { useScrollQuestionTop } from '../../lib/questionScroll';
import type { IslandPayload } from '../DynamicIsland';
import { useRoutineModal } from '../RoutineContext';
import { QuestionRenderer } from '../questions/QuestionRenderer';

export interface DailyPicksModeProps {
  subject: Subject;
  allQuestions: Question[];
  appState: AppState;
  onUpdateAppState: React.Dispatch<React.SetStateAction<AppState>>;
  onTriggerIsland: (payload: IslandPayload) => void;
  onQuestionChange: (questionId: string) => void;
  onSubjectChange: (subject: Subject) => void;
  onCaptureVocab: (
    entry: Omit<VocabEntry, 'id' | 'addedAt' | 'reviewCount' | 'mastered'>
  ) => void;
  onBackToDashboard: () => void;
}

/** 首页「今日好题」独立整页：当天固定的 2 道高数 + 2 道英语串成一组刷题。 */
export const DailyPicksMode: React.FC<DailyPicksModeProps> = ({
  subject,
  allQuestions,
  appState,
  onUpdateAppState,
  onTriggerIsland,
  onQuestionChange,
  onSubjectChange,
  onCaptureVocab,
  onBackToDashboard,
}) => {
  const { openStudyRecords } = useRoutineModal();
  const picks = useMemo(() => getDailyPicks(new Date(), allQuestions), [allQuestions]);
  const items = useMemo(
    () =>
      picks.map(({ record, question }) => ({
        record,
        item: { kind: 'single' as const, key: question.id, question },
      })),
    [picks]
  );
  const [selected, setSelected] = useState(0)
  const index = items[selected]?.record.subject===subject ? selected :
    Math.max(0,items.findIndex(x=>x.record.subject===subject))
  const active = items[index]
  const activeId=active?.item.question.id
  const questionTopRef = useRef<HTMLDivElement>(null);
  useScrollQuestionTop(questionTopRef, activeId, !!active);
  // The header selects a subject. Only deliberate question navigation can
  // write a new subject back, avoiding two effects fighting over the index.
  useEffect(() => {
    if(activeId)onQuestionChange(activeId)
  }, [activeId,onQuestionChange])
  function selectItem(next:number){
    if(!items[next])return
    setSelected(next)
    if(subject!==items[next].record.subject)onSubjectChange(items[next].record.subject)
  }

  if (!items.length) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <div className="surface-card rounded-2xl p-8 text-center space-y-3">
          <p className="text-sm font-semibold">今天还没有可用的每日好题</p>
          <button
            type="button"
            onClick={onBackToDashboard}
            className="pressable rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-2 text-xs font-semibold"
          >
            返回首页
          </button>
        </div>
      </div>
    );
  }

  const activeQuestion = active.item.question;
  const hasSplitPassage = activeQuestion.passage.trim().length > 0;

  return (
    <div
      className={`mx-auto w-full ${
        hasSplitPassage ? 'max-w-6xl' : 'max-w-3xl'
      } space-y-4 px-3.5 py-4 sm:space-y-5 sm:px-6 sm:py-6`}
      data-testid="daily-picks-page"
    >
      <div className="session-heading">
        <div className="session-row">
          <h2>今日好题</h2>
          <span className="counter">
            {index + 1} / {items.length}
          </span>
          <button type="button" aria-label="做题记录" onClick={() => openStudyRecords('history')}>
            <History />
            <span className="hidden sm:inline">做题记录</span>
          </button>
          <button type="button" onClick={onBackToDashboard}>
            <House />
            <span className="hidden sm:inline">返回首页</span>
          </button>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 px-0.5 text-xs text-[var(--text-secondary)]">
          <span
            className={`rounded-full px-2.5 py-1 font-semibold ${
              active.record.kind === 'mother'
                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {active.record.kind === 'mother' ? '母题' : '好题'}
          </span>
          <span>{active.record.subject === 'math' ? '高数' : '英语'}</span>
          <span>·</span>
          <span>{practiceQuestion(activeQuestion).moduleName}</span>
          <span>·</span>
          <span>
            {activeQuestion.year} 年第 {activeQuestion.number} 题
          </span>
          <span className="ml-auto hidden sm:inline">每天 2 道高数 + 2 道英语，点开直接刷题</span>
        </div>
        <div className="step-map" aria-label="每日好题导航">
          {items.map(({ record, item }, idx) => (
            <button
              key={item.key}
              type="button"
              aria-label={`第 ${idx + 1} 题：${record.subject === 'math' ? '高数' : '英语'} ${item.question.year} 年第 ${item.question.number} 题`}
              aria-current={idx === index ? 'step' : undefined}
              className={idx < index ? 'prev-step' : ''}
              onClick={() => selectItem(idx)}
            >
              <i />
            </button>
          ))}
        </div>
      </div>

      <div ref={questionTopRef} data-testid="daily-picks-question-top">
        <QuestionRenderer
          item={active.item}
          allQuestions={allQuestions}
          appState={appState}
          practiceMode="normal"
          onUpdateAppState={onUpdateAppState}
          onTriggerIsland={onTriggerIsland}
          onCaptureVocab={onCaptureVocab}
        />
      </div>

      <div className="next-controls">
        <button
          type="button"
          disabled={index === 0}
          onClick={() => selectItem(index - 1)}
          className="pressable inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-2.5 text-xs font-semibold disabled:opacity-40 sm:py-2"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          上一题
        </button>

        {index < items.length - 1 ? (
          <button
            type="button"
            onClick={() => selectItem(index + 1)}
            className="pressable inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-xs font-semibold text-white shadow-xs sm:py-2"
          >
            下一题
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onBackToDashboard}
            className="pressable inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs sm:py-2"
          >
            <Check className="h-3.5 w-3.5" />
            完成今日好题
          </button>
        )}
      </div>
    </div>
  );
};

export default DailyPicksMode;
