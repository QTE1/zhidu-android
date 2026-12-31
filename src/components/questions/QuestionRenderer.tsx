import {practiceQuestion} from '../../lib/practiceBank'
import {AutoTime} from '../Learning'
import {ThoughtBox} from '../SolutionNote'
import {submitDraft} from '../../lib/solutionNotes'
import React from 'react';
import {AskTeacher} from '../Coach';
import type { Question, RoiTier } from '../../types/question';
import type { AppState, VocabEntry } from '../../types/storage';
import { playWrongTone } from '../../lib/audio';
import {
  applyQuestionOutcome,
  getQuestionTypeLabel,
  type PracticeDisplayItem,
} from '../../lib/practiceSession';
import type { IslandPayload } from '../DynamicIsland';
import { ObjectiveQuestion } from './ObjectiveQuestion';
import { BankedClozeQuestion } from './BankedClozeQuestion';
import { ErrorCorrectionQuestion } from './ErrorCorrectionQuestion';
import { SubjectiveQuestion } from './SubjectiveQuestion';
import { SplitPassageLayout } from './SplitPassageLayout';

export interface QuestionRendererProps {
  item: PracticeDisplayItem;
  allQuestions: Question[];
  appState: AppState;
  practiceMode: 'normal' | 'kill_pool';
  mockMode?: boolean;
  mockThought?: {value:string;change:(s:string)=>void};
  mockAnswers?: Record<string, string>;
  mockDrafts?: Record<string, string>;
  onChangeMockDraft?: (questionId: string, draft: string) => void;
  onSelectMockAnswer?: (questionId: string, answer: string) => void;
  onSelectMockAnswers?: (updates: Record<string, string>) => void;
  onUpdateAppState: React.Dispatch<React.SetStateAction<AppState>>;
  onTriggerIsland: (payload: IslandPayload) => void;
  onCaptureVocab: (
    entry: Omit<VocabEntry, 'id' | 'addedAt' | 'reviewCount' | 'mastered'>
  ) => void;
  headerExtra?: React.ReactNode;
}

const ROI_CHIP_STYLE: Record<RoiTier, string> = {
  T0: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  T1: 'bg-blue-500/12 text-blue-700 dark:text-blue-300 border-blue-500/30',
  T2: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30',
  T3: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30',
};

export const QuestionRenderer: React.FC<QuestionRendererProps> = ({
  item,
  allQuestions,
  appState,
  practiceMode,
  mockMode = false,
  mockThought,
  mockAnswers,
  mockDrafts,
  onChangeMockDraft,
  onSelectMockAnswer,
  onSelectMockAnswers,
  onUpdateAppState,
  onTriggerIsland,
  onCaptureVocab,
  headerExtra,
}) => {
  const [answered,markAnswered]=React.useState('')
  React.useEffect(()=>markAnswered(''),[item.key])
  const examFont = appState.settings.examFont;
  const muted = appState.settings.muted;

  const primaryQ = item.kind === 'banked_cloze_group' ? item.questions[0] : item.question;
  if (!primaryQ) return null;

  const scoreValue =
    item.kind === 'banked_cloze_group'
      ? item.questions.reduce((acc, q) => acc + q.score, 0)
      : primaryQ.score;

  const primaryProgress = appState.progressMap[primaryQ.id];
  const isAiGenerated = primaryQ.id.startsWith('ai_drill_');

  const inlineChoice=item.kind==='single'&&['choice','vocab_grammar','reading','tf','cloze','trans_choice','banked_cloze'].includes(primaryQ.questionType)
  const actions=mockMode?(mockThought&&<ThoughtBox key={item.key} q={primaryQ} exam={mockThought}/>):<div className="question-actions">
    {answered!==item.key&&<ThoughtBox key={primaryQ.id} q={primaryQ}/>}
    <AskTeacher question={primaryQ}/>
  </div>
  const renderMetaBar = () => (
    <div className="item-meta">
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        <span className="caption-micro rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-0.5 font-semibold tabular-nums text-[var(--text-primary)]">
          {!mockMode&&<AutoTime key={item.key} q={primaryQ} done={answered===item.key}/>} {isAiGenerated ? `AI 定制题 · 第 ${primaryQ.number} 题` : primaryQ.simulated ? `原创模拟 · 第 ${primaryQ.number} 题` : `${primaryQ.year}年 · 第 ${primaryQ.number} 题`} · {scoreValue} 分
        </span>
        {primaryQ.simulated && (
          <span className="simulation-badge">
            原创模拟 · 非历年真题
          </span>
        )}
        <span className="caption-micro rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-0.5 font-medium text-[var(--text-secondary)]">
          {getQuestionTypeLabel(primaryQ)}
        </span>
        <span
          className={`caption-micro rounded-full border px-2.5 py-0.5 font-semibold ${
            ROI_CHIP_STYLE[primaryQ.roiTier]
          }`}
        >
          {primaryQ.roiTier} · {practiceQuestion(primaryQ).moduleName}
        </span>
        {primaryProgress && primaryProgress.attempts > 0 && (
          <span
            data-testid="question-history-badge"
            className={`caption-micro rounded-full px-2.5 py-0.5 font-semibold tabular-nums ${
              primaryProgress.mastery === 1 || primaryProgress.killedAt
                ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                : 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
            }`}
          >
            已做 {primaryProgress.attempts} 次 ·{' '}
            {primaryProgress.killedAt || primaryProgress.mastery === 1
              ? '已掌握'
              : primaryProgress.inKillPool && primaryProgress.streak>0
                ? '复习中'
                : primaryProgress.mastery === 0.5 ? '半对' : '待复习'}
          </span>
        )}
      </div>

      {!inlineChoice&&actions}
      {headerExtra}
    </div>
  );

  if (item.kind === 'banked_cloze_group') {
    const groupQs = item.questions;
    return (
      <div className="item-sheet paired">
        {renderMetaBar()}
        <BankedClozeQuestion
          key={item.key}
          questions={groupQs}
          examFont={examFont}
          mockMode={mockMode}
          initialAnswers={mockAnswers}
          onSelectMockAnswers={onSelectMockAnswers}
          onCaptureVocab={onCaptureVocab}
          onGraded={({ answersMap, result }) => {
            const allRight = result.correctCount === result.totalCount;
            let capturedIsland: IslandPayload | null = null;

            const thought = mockMode?'':submitDraft(primaryQ.id)
            markAnswered(item.key)
            onUpdateAppState((prev) => {
              let working = prev;
              let lastPayload: IslandPayload | null = null;
              for (const q of groupQs) {
                const res = result.resultsById[q.id];
                const outcome = applyQuestionOutcome(working, {
                  question: q,
                  tier: res?.isCorrect ? 'mastered' : 'forgot',
                  mode: practiceMode,
                  thought,
                  userAnswer: answersMap[q.id] ?? '',
                  allQuestions,
                  triggerIslandOnMastered: allRight,
                  customTitle: allRight
                    ? '选词填空，全部答对'
                    : undefined,
                });
                working = outcome.nextState;
                if (outcome.islandPayload) {
                  lastPayload = outcome.islandPayload;
                }
              }
              capturedIsland = allRight ? lastPayload : null;
              if (!allRight) {
                working = { ...working, combo: 0 };
              }
              return working;
            });

            if (allRight && capturedIsland) {
              onTriggerIsland(capturedIsland);
            } else if (!allRight) {
              playWrongTone(muted);
            }
          }}
        />
      </div>
    );
  }

  const q = item.question;

  const renderSingleEngine = () => {
    switch (q.questionType) {
      case 'error_corr':
        return (
          <ErrorCorrectionQuestion
            key={q.id}
            question={q}
            examFont={examFont}
            mockMode={mockMode}
            initialAnswer={mockAnswers?.[q.id] ?? ''}
            onSelectMockAnswer={onSelectMockAnswer}
            onGraded={({ selectedLetter, userFix, result }) => {
              const fullCredit = result.locationCorrect && result.fixCorrect;
              let capturedIsland: IslandPayload | null = null;

              const thought = mockMode?'':submitDraft(primaryQ.id)
              markAnswered(item.key)
              onUpdateAppState((prev) => {
                const outcome = applyQuestionOutcome(prev, {
                  question: q,
                  tier: fullCredit ? 'mastered' : 'forgot',
                  mode: practiceMode,
                  thought,
                  userAnswer: `${selectedLetter}|${userFix}`,
                  allQuestions,
                  triggerIslandOnMastered: fullCredit,
                  customTitle: '改错题作答正确',
                });
                capturedIsland = outcome.islandPayload;
                return outcome.nextState;
              });

              if (fullCredit && capturedIsland) {
                onTriggerIsland(capturedIsland);
              } else if (!fullCredit) {
                playWrongTone(muted);
              }
            }}
          />
        );

      case 'fill':
      case 'calc':
      case 'app':
      case 'proof':
      case 'trans_ce':
      case 'writing':
        return (
          <SubjectiveQuestion
            key={q.id}
            question={q}
            examFont={examFont}
            mockMode={mockMode}
            initialMockAnswer={mockAnswers?.[q.id] ?? ''}
            initialDraft={mockDrafts?.[q.id] ?? ''}
            onDraftChange={onChangeMockDraft}
            onSelectMockAnswer={onSelectMockAnswer}
            onAssess={({ tier, draftText }) => {
              let capturedIsland: IslandPayload | null = null;

              const thought = mockMode?'':submitDraft(primaryQ.id)
              markAnswered(item.key)
              onUpdateAppState((prev) => {
                const outcome = applyQuestionOutcome(prev, {
                  question: q,
                  tier,
                  mode: practiceMode,
                  thought,
                  userAnswer: draftText,
                  allQuestions,
                  triggerIslandOnMastered: tier === 'mastered',
                });
                capturedIsland = outcome.islandPayload;
                return outcome.nextState;
              });

              if (tier === 'mastered' && capturedIsland) {
                onTriggerIsland(capturedIsland);
              } else if (tier === 'forgot') {
                playWrongTone(muted);
              }
            }}
          />
        );

      case 'choice':
      case 'vocab_grammar':
      case 'reading':
      case 'tf':
      case 'cloze':
      case 'trans_choice':
      default: {
        const objectiveNode = (
          <ObjectiveQuestion
            actions={actions}
            key={q.id}
            question={q}
            examFont={examFont}
            mockMode={mockMode}
            initialSelected={mockAnswers?.[q.id] ?? ''}
            onSelectMockAnswer={onSelectMockAnswer}
            onGraded={({ selectedKey, result }) => {
              if (result.unverified) return;
              let capturedIsland: IslandPayload | null = null;

              const thought = mockMode?'':submitDraft(primaryQ.id)
              markAnswered(item.key)
              onUpdateAppState((prev) => {
                const outcome = applyQuestionOutcome(prev, {
                  question: q,
                  tier: result.isCorrect ? 'mastered' : 'forgot',
                  mode: practiceMode,
                  thought,
                  userAnswer: selectedKey,
                  allQuestions,
                  triggerIslandOnMastered: result.isCorrect,
                });
                capturedIsland = outcome.islandPayload;
                return outcome.nextState;
              });

              if (result.isCorrect && capturedIsland) {
                onTriggerIsland(capturedIsland);
              } else if (!result.isCorrect) {
                playWrongTone(muted);
              }
            }}
          />
        );

        if (q.passage && q.passage.trim().length > 0) {
          return (
            <SplitPassageLayout
              question={q}
              examFont={examFont}
              onCaptureVocab={onCaptureVocab}
            >
              {objectiveNode}
            </SplitPassageLayout>
          );
        }

        return objectiveNode;
      }
    }
  };

  return (
    <div key={item.key} className={primaryQ.passage?.trim()?'item-sheet paired':'item-sheet'}>
      {renderMetaBar()}
      {renderSingleEngine()}
    </div>
  );
};

export default QuestionRenderer;
