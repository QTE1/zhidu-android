import type { Question } from '../types/question';
import type { QuestionProgress, SelfAssessTier } from '../types/storage';

export interface ObjectiveGradeResult {
  isCorrect: boolean;
  scoreEarned: number;
  maxScore: number;
  expectedAnswer: string;
  unverified: boolean;
}

export interface BankedClozeGradeResult {
  resultsById: Record<string, ObjectiveGradeResult>;
  correctCount: number;
  totalCount: number;
  totalScore: number;
  maxScore: number;
}

export interface ErrorCorrSpan {
  text: string;
  letter?: 'A' | 'B' | 'C' | 'D';
  isSpan: boolean;
}

export interface ErrorCorrGradeResult {
  locationCorrect: boolean;
  fixCorrect: boolean;
  scoreEarned: number;
  maxScore: number;
  expectedLetter: string;
  expectedFix: string;
}

const DELETION_SYNONYMS = [
  '删掉',
  '删除',
  '删去',
  '去掉',
  '多余',
  'delete',
  'del',
  'omit',
  'remove',
] as const;

const HOUR_MS = 3600_000;
const DAY_MS = 24 * HOUR_MS;
export const reviewGap = 20 * HOUR_MS;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function normalizeFixText(raw: string): string {
  return raw
    .replace(/[’‘`]/g, "'")
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function expandSlashTokens(expr: string): string[] {
  if (!expr.includes('/')) return [expr];
  if (expr === 'is/has been') {
    return ['is', 'has been'];
  }
  if (!expr.includes(' ')) {
    return expr
      .split('/')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  const tokens = expr.split(' ');
  let acc: string[] = [''];
  for (const tok of tokens) {
    const alts = tok.includes('/')
      ? tok
          .split('/')
          .map((s) => s.trim())
          .filter(Boolean)
      : [tok];
    const next: string[] = [];
    for (const prefix of acc) {
      for (const alt of alts) {
        next.push(prefix ? `${prefix} ${alt}` : alt);
      }
    }
    acc = next;
  }
  return acc;
}

function buildAcceptedErrorFixes(expectedFix: string): Set<string> {
  const base = normalizeFixText(expectedFix);
  const slashExpanded = expandSlashTokens(base);
  const variants = new Set<string>();

  if (base) {
    variants.add(base);
  }

  for (const item of slashExpanded) {
    const normItem = normalizeFixText(item);
    if (!normItem) continue;
    variants.add(normItem);

    // Handle optional parenthetical tokens such as "(should) be appointed" or "(should)be built"
    const parenRegex = /\(([^)]+)\)\s*/g;
    if (parenRegex.test(normItem)) {
      variants.add(normalizeFixText(normItem.replace(/\(([^)]+)\)\s*/g, '$1 ')));
      variants.add(normalizeFixText(normItem.replace(/\(([^)]+)\)\s*/g, '')));
      variants.add(normalizeFixText(normItem.replace(/\)\s*/g, ') ')));
    }
  }

  if (variants.has('删掉')) {
    for (const syn of DELETION_SYNONYMS) {
      variants.add(syn);
    }
  }

  variants.delete('');
  return variants;
}

export function gradeObjective(q: Question, selected: string): ObjectiveGradeResult {
  if (q.hasVerifiedAnswer === false) {
    return {
      isCorrect: false,
      scoreEarned: 0,
      maxScore: q.score,
      expectedAnswer: q.answer,
      unverified: true,
    };
  }

  const trimmed = selected.trim().toUpperCase();
  const letterMatch = trimmed.match(/^([A-J])(?:\.|\s|$)/);
  const picked = letterMatch ? letterMatch[1] : trimmed;
  const expected = q.answer.trim().toUpperCase();
  let isCorrect = picked.length > 0 && picked === expected;

  // Treat duplicate printed options (identical option text) as equivalent to the expected choice
  if (!isCorrect && picked.length === 1 && expected.length === 1 && q.options.length > 0) {
    const pIdx = picked.charCodeAt(0) - 65;
    const eIdx = expected.charCodeAt(0) - 65;
    if (pIdx >= 0 && pIdx < q.options.length && eIdx >= 0 && eIdx < q.options.length) {
      const stripPrefix = (opt: string) => opt.replace(/^[A-J]\.\s*/i, '').trim();
      const pBody = stripPrefix(q.options[pIdx]);
      const eBody = stripPrefix(q.options[eIdx]);
      if (pBody.length > 0 && pBody === eBody) {
        isCorrect = true;
      }
    }
  }

  return {
    isCorrect,
    scoreEarned: isCorrect ? q.score : 0,
    maxScore: q.score,
    expectedAnswer: expected,
    unverified: false,
  };
}

export function gradeBankedCloze(
  qList: Question[],
  answersMap: Record<string, string>
): BankedClozeGradeResult {
  const resultsById: Record<string, ObjectiveGradeResult> = {};
  let correctCount = 0;
  let totalScore = 0;
  let maxScore = 0;

  for (const q of qList) {
    const res = gradeObjective(q, answersMap[q.id] ?? '');
    resultsById[q.id] = res;
    if (res.isCorrect) correctCount++;
    totalScore = round2(totalScore + res.scoreEarned);
    maxScore = round2(maxScore + res.maxScore);
  }

  return {
    resultsById,
    correctCount,
    totalCount: qList.length,
    totalScore,
    maxScore,
  };
}

export function parseErrorCorrSpans(stem: string): ErrorCorrSpan[] {
  if (!stem) return [];
  const re = /\[([^\]]+)\]\s*\(([A-D])\)/g;
  const spans: ErrorCorrSpan[] = [];
  let cursor = 0;

  for (const match of stem.matchAll(re)) {
    const idx = match.index ?? 0;
    if (idx > cursor) {
      spans.push({ text: stem.slice(cursor, idx), isSpan: false });
    }
    spans.push({
      text: match[1],
      letter: match[2] as 'A' | 'B' | 'C' | 'D',
      isSpan: true,
    });
    cursor = idx + match[0].length;
  }

  if (cursor < stem.length) {
    spans.push({ text: stem.slice(cursor), isSpan: false });
  }

  return spans;
}

export function gradeErrorCorrection(
  q: Question,
  selectedLetter: string,
  userFix: string
): ErrorCorrGradeResult {
  const pipeIdx = q.answer.indexOf('|');
  const expectedLetter = (pipeIdx >= 0 ? q.answer.slice(0, pipeIdx) : q.answer)
    .trim()
    .toUpperCase();
  const expectedFix = pipeIdx >= 0 ? q.answer.slice(pipeIdx + 1).trim() : '';

  const normSelectedLetter = selectedLetter.trim().toUpperCase();
  const locationCorrect =
    normSelectedLetter.length > 0 && normSelectedLetter === expectedLetter;

  const acceptedFixes = buildAcceptedErrorFixes(expectedFix);
  const normUserFix = normalizeFixText(userFix);
  const fixCorrect = normUserFix.length > 0 && acceptedFixes.has(normUserFix);

  const maxScore = q.score;
  let scoreEarned = 0;
  if (locationCorrect && fixCorrect) {
    scoreEarned = maxScore;
  } else if (locationCorrect) {
    scoreEarned = round2(maxScore / 2);
  }

  return {
    locationCorrect,
    fixCorrect,
    scoreEarned,
    maxScore,
    expectedLetter,
    expectedFix,
  };
}

export function applySelfAssessment(
  prevRecord: QuestionProgress | undefined,
  tier: SelfAssessTier,
  mode: 'normal' | 'kill_pool',
  questionId?: string,
  now: number = Date.now()
): QuestionProgress {
  const resolvedId = questionId ?? prevRecord?.questionId ?? '';
  const attempts = (prevRecord?.attempts ?? 0) + 1;
  const correctCount = (prevRecord?.correctCount ?? 0) + (tier === 'mastered' ? 1 : 0);
  const notes = prevRecord?.notes ? [...prevRecord.notes] : [];

  if (tier === 'forgot') {
    const next: QuestionProgress = {
      questionId: resolvedId,
      mastery: 0,
      attempts,
      correctCount,
      streak: 0,
      inKillPool: true,
      lastAnsweredAt: now,
      nextReviewAt: now + DAY_MS,
      notes,
    };
    if (prevRecord?.userAnswer !== undefined) next.userAnswer = prevRecord.userAnswer;
    return next;
  }

  if (tier === 'half') {
    const next: QuestionProgress = {
      questionId: resolvedId,
      mastery: 0.5,
      attempts,
      correctCount,
      streak: 0,
      inKillPool: prevRecord?.inKillPool ?? false,
      lastAnsweredAt: now,
      nextReviewAt: now + 24 * HOUR_MS,
      notes,
    };
    if (prevRecord?.userAnswer !== undefined) next.userAnswer = prevRecord.userAnswer;
    return next;
  }

  // tier === 'mastered'
  const isKillFlow = mode === 'kill_pool' || prevRecord?.inKillPool === true;
  if (isKillFlow) {
    // Every attempt updates lastAnsweredAt, including a correct retry inside the gap.
    if (prevRecord && now - prevRecord.lastAnsweredAt < reviewGap) {
      return {
        questionId: resolvedId, mastery: prevRecord.mastery, attempts, correctCount,
        streak: prevRecord.streak, inKillPool: true, lastAnsweredAt: now,
        nextReviewAt: Math.max(prevRecord.nextReviewAt, now + reviewGap), notes,
        ...(prevRecord.userAnswer === undefined ? {} : {userAnswer: prevRecord.userAnswer}),
      };
    }
    const nextStreak = (prevRecord?.streak ?? 0) + 1;
    if (nextStreak >= 3) {
      const next: QuestionProgress = {
        questionId: resolvedId,
        mastery: 1,
        attempts,
        correctCount,
        streak: 3,
        inKillPool: false,
        killedAt: now,
        lastAnsweredAt: now,
        nextReviewAt: now + 30 * DAY_MS,
        notes,
      };
      if (prevRecord?.userAnswer !== undefined) next.userAnswer = prevRecord.userAnswer;
      return next;
    }

    // Suggested review days after a miss: day 1, 3 and 7.
    const intervalDays = nextStreak === 1 ? 2 : 4;
    const next: QuestionProgress = {
      questionId: resolvedId,
      mastery: 0.5,
      attempts,
      correctCount,
      streak: nextStreak,
      inKillPool: true,
      lastAnsweredAt: now,
      nextReviewAt: now + intervalDays * DAY_MS,
      notes,
    };
    if (prevRecord?.userAnswer !== undefined) next.userAnswer = prevRecord.userAnswer;
    return next;
  }

  const next: QuestionProgress = {
    questionId: resolvedId,
    mastery: 1,
    attempts,
    correctCount,
    streak: Math.max(prevRecord?.streak ?? 0, 1),
    inKillPool: false,
    lastAnsweredAt: now,
    nextReviewAt: now + 7 * DAY_MS,
    notes,
  };
  if (prevRecord?.killedAt !== undefined) next.killedAt = prevRecord.killedAt;
  if (prevRecord?.userAnswer !== undefined) next.userAnswer = prevRecord.userAnswer;
  return next;
}
