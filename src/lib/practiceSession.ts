import {noteLimit} from './solutionNotes'
import type { Question, Subject } from '../types/question';
import type {
  AppState,
  AttemptRecord,
  QuestionProgress,
  SelfAssessTier,
} from '../types/storage';
import { applySelfAssessment } from './grading';
import { calculateSubjectEstimate, getModulesForSubject } from './roiEngine';
import { getExaminerInsight } from './examinerInsights';
import type { IslandPayload } from '../components/DynamicIsland';

// Full history now lives in IndexedDB; keep far more than a study week of answers.
const MAX_ATTEMPT_HISTORY = 20000;

export interface PracticeOutcomeInput {
  question: Question;
  tier: SelfAssessTier;
  mode: 'normal' | 'kill_pool';
  userAnswer?: string;
  thought?: string;
  allQuestions: Question[];
  triggerIslandOnMastered?: boolean;
  customTitle?: string;
}

export interface PracticeOutcomeResult {
  nextState: AppState;
  islandPayload: IslandPayload | null;
  wasKilled: boolean;
}

export type PracticeDisplayItem =
  | {
      kind: 'single';
      key: string;
      question: Question;
    }
  | {
      kind: 'banked_cloze_group';
      key: string;
      passageId: string;
      questions: Question[];
    };

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function groupQuestionsForPractice(questions: Question[]): PracticeDisplayItem[] {
  const items: PracticeDisplayItem[] = [];
  const seenGroupKeys = new Set<string>();

  for (const q of questions) {
    if (q.questionType === 'banked_cloze') {
      const groupKey = q.passageId ?? `banked_${q.year}`;
      if (seenGroupKeys.has(groupKey)) continue;
      seenGroupKeys.add(groupKey);
      const siblings = questions
        .filter(
          (cand) =>
            cand.questionType === 'banked_cloze' &&
            (cand.passageId ?? `banked_${cand.year}`) === groupKey
        )
        .sort((a, b) => a.number - b.number);
      items.push({
        kind: 'banked_cloze_group',
        key: `group_${groupKey}`,
        passageId: groupKey,
        questions: siblings,
      });
    } else {
      items.push({
        kind: 'single',
        key: q.id,
        question: q,
      });
    }
  }

  return items;
}

export function formatStreakStars(streak: number, killed: boolean = false): string {
  if (killed || streak >= 3) return '★★★';
  if (streak === 2) return '★★☆';
  if (streak === 1) return '★☆☆';
  return '☆☆☆';
}

import {englishToChinese,parentModule} from './practiceBank'
export function getQuestionTypeLabel(q: Question): string {
  switch (q.questionType) {
    case 'choice':
      return '选择题';
    case 'fill':
      return '填空题';
    case 'calc':
      return '计算题';
    case 'app':
      return '应用题';
    case 'proof':
      return '证明题';
    case 'reading':
      return '阅读理解';
    case 'tf':
      return '阅读判断';
    case 'cloze':
      return '完形填空';
    case 'trans_choice':
      return '英译汉选择';
    case 'banked_cloze':
      return '选词填空（十选五）';
    case 'trans_ce':
      return englishToChinese(q)?'英译汉':'汉译英';
    case 'error_corr':
      return '短文改错';
    case 'writing':
      return '英语作文';
    case 'vocab_grammar':
      return '词汇与语法';
  }
}

export function getModuleName(subject: Subject, moduleId: string): string {
  const mod = getModulesForSubject(subject).find((m) => m.id === moduleId);
  return mod?.name ?? moduleId;
}

import { addECNote } from './personalPlan';

export function applyQuestionOutcome(
  prevState: AppState,
  input: PracticeOutcomeInput
): PracticeOutcomeResult {
  const {
    question,
    tier,
    mode,
    userAnswer,
    allQuestions,
    triggerIslandOnMastered = true,
    customTitle,
  } = input;

  if (question.hasVerifiedAnswer === false && question.questionType !== 'writing') {
    // Unverified upstream objective keys do not penalize or award combo
    return {
      nextState: prevState,
      islandPayload: null,
      wasKilled: false,
    };
  }

  const prevRecord = prevState.progressMap[question.id];
  const updatedRecord: QuestionProgress = applySelfAssessment(
    prevRecord,
    tier,
    mode,
    question.id
  );
  if (userAnswer !== undefined) {
    updatedRecord.userAnswer = userAnswer;
  }

  const nextProgressMap: Record<string, QuestionProgress> = {
    ...prevState.progressMap,
    [question.id]: updatedRecord,
  };

  const insight = getExaminerInsight(question);
  const answeredAt = updatedRecord.lastAnsweredAt || Date.now();
  const newAttemptRecord: AttemptRecord = {
    id: `att_${question.id}_${answeredAt}_${Math.random().toString(36).slice(2, 6)}`,
    questionId: question.id,
    subject: question.subject,
    year: question.year,
    number: question.number,
    moduleId: parentModule(question.moduleId),
    moduleName: question.moduleName,
    questionType: question.questionType,
    tier,
    ...(userAnswer !== undefined && userAnswer !== '' ? { userAnswer } : {}),
    ...(input.thought?.trim()?{thought:input.thought.trim().slice(0,noteLimit)}:{}),
    expectedAnswer: question.answer,
    knowledgePoints: insight.knowledgePoints,
    answeredAt,
    mode,
  };
  const nextAttemptHistory: AttemptRecord[] = [
    newAttemptRecord,
    ...(prevState.attemptHistory ?? []),
  ].slice(0, MAX_ATTEMPT_HISTORY);

  const wasKilled = Boolean(prevRecord?.inKillPool && updatedRecord.killedAt !== undefined);

  if (tier !== 'mastered') {
    return {
      nextState: {
        ...prevState,
        ...(question.questionType==='error_corr' ? {customNotes:addECNote(prevState.customNotes,question,newAttemptRecord)} : {}),
        progressMap: nextProgressMap,
        attemptHistory: nextAttemptHistory,
        combo: 0,
      },
      islandPayload: null,
      wasKilled: false,
    };
  }

  const nextCombo = prevState.combo + 1;
  const nextBestCombo = Math.max(prevState.bestCombo, nextCombo);
  const baseXp = Math.max(10, Math.round(question.score * 5));
  const comboBonusXp = nextCombo >= 10 ? 100 : nextCombo >= 5 ? 40 : 0;
  const killBonusXp = wasKilled ? 50 : 0;
  const xpGain = baseXp + comboBonusXp + killBonusXp;

  const nextState: AppState = {
    ...prevState,
    progressMap: nextProgressMap,
    attemptHistory: nextAttemptHistory,
    combo: nextCombo,
    bestCombo: nextBestCombo,
    xp: (prevState.xp ?? 0) + xpGain,
  };

  if (!triggerIslandOnMastered) {
    return {
      nextState,
      islandPayload: null,
      wasKilled,
    };
  }

  const beforeEstimate = calculateSubjectEstimate(
    question.subject,
    allQuestions,
    prevState.progressMap,
    prevState.combo
  );

  const afterEstimate = calculateSubjectEstimate(
    question.subject,
    allQuestions,
    nextProgressMap,
    nextCombo
  );

  const totalDelta = round1(afterEstimate.totalEstimated - beforeEstimate.totalEstimated);
  const beforeMod = beforeEstimate.moduleEstimates[parentModule(question.moduleId)]?.estimated ?? 0;
  const afterMod = afterEstimate.moduleEstimates[parentModule(question.moduleId)]?.estimated ?? 0;
  const modDelta = round1(afterMod - beforeMod);
  const rawDelta = totalDelta > 0 ? totalDelta : modDelta;
  const scoreDelta =
    rawDelta > 0
      ? rawDelta
      : question.moduleId === 'eng_legacy_grammar'
        ? 0
        : 0.1;

  const isFiveOrTen = nextCombo === 5 || nextCombo === 10 || (nextCombo > 10 && nextCombo % 5 === 0);
  const kind: IslandPayload['kind'] = wasKilled
    ? 'kill'
    : isFiveOrTen
      ? 'milestone'
      : 'correct';

  const defaultTitle = wasKilled
    ? '间隔复习通过 3 次，已移出错题本'
    : prevRecord?.inKillPool && updatedRecord.streak === prevRecord.streak
      ? '答对了，间隔不足 20 小时，本次不加星'
    : isFiveOrTen ? '连续答对 '+nextCombo+' 题' : '回答正确';

  const islandPayload: IslandPayload = {
    id: `isl_${question.id}_${Date.now()}_${nextCombo}`,
    kind,
    title: customTitle ?? defaultTitle,
    scoreDelta,
    moduleName: question.moduleName,
    estimatedScore: afterEstimate.totalEstimated,
    gapTo120: Math.max(0, round1(120 - afterEstimate.totalEstimated)),
    combo: nextCombo,
    xpGain,
    questionId: question.id,
    moduleId: parentModule(question.moduleId),
    subject: question.subject,
    cheatTip: question.cheatTip,
    isMetallic: isFiveOrTen || wasKilled,
  };

  return {
    nextState,
    islandPayload,
    wasKilled,
  };
}
