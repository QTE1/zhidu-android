import {validReports} from './deep'
import {noteLimit} from './solutionNotes'
import { normalizePreparation } from './studyPlan';
import {
  STORAGE_KEY,
  type AdaptiveRecommendation,
  type AppSettings,
  type AppState,
  type AttemptRecord,
  type CustomStudyNote,
  type ErrorTrend,
  type GrowthCoachState,
  type GrowthDepthLevel,
  type GrowthMessage,
  type GrowthNextType,
  type GrowthReflection,
  type GrowthReflectionAnalysis,
  type GrowthStage,
  type LearnerDiagnosisLog,
  type LearnerErrorType,
  type LearnerProfileMemory,
  type LearnerStateNote,
  type LearnerWeakPoint,
  type MockExamRecord,
  type QuestionProgress,
  type SavedCheatTip,
  type VocabEntry,
} from '../types/storage';
import type { QuestionType } from '../types/question';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function createDefaultSettings(): AppSettings {
  return {
    theme: 'light',
    examFont: false,
    muted: false,
    autoClearCanvas: true,
    showDeskPet: true,
  };
}

export function createEmptyLearnerMemory(): LearnerProfileMemory {
  return {
    weakPoints: [],
    habits: [],
    strengths: [],
    teachingStyle: '',
    recentInsights: [],
    recommendedFocus: {},
    updatedAt: 0,
  };
}

export function createEmptyGrowthCoach(): GrowthCoachState {
  return { version: 1, stages: {}, messages: [] };
}

export function createDefaultAppState(): AppState {
  return {
    version: 1,
    progressMap: {},
    combo: 0,
    bestCombo: 0,
    xp: 0,
    vocabBook: [],
    savedCheatTips: [],
    customNotes: [],
    pinnedFormulaIds: [],
    learnerMemory: createEmptyLearnerMemory(),
    growthCoach: createEmptyGrowthCoach(),
    mockHistory: [],
    attemptHistory: [],
    settings: createDefaultSettings(),
  };
}

const FORBIDDEN_MAP_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function assertSafeMapKeys(obj: Record<string, unknown>, mapPath: string): void {
  for (const key of Object.getOwnPropertyNames(obj)) {
    if (FORBIDDEN_MAP_KEYS.has(key)) {
      throw new Error(`Invalid state: forbidden key "${key}" in "${mapPath}".`);
    }
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const QUESTION_TYPES = new Set<QuestionType>([
  'choice', 'fill', 'calc', 'app', 'proof',
  'reading', 'tf', 'cloze', 'trans_choice', 'banked_cloze',
  'trans_ce', 'error_corr', 'writing', 'vocab_grammar',
]);

function finiteAtLeastZero(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function parseLearnerState(raw: unknown): LearnerStateNote | undefined {
  if (!isPlainObject(raw)) return undefined;
  const accuracy =
    typeof raw.accuracy === 'number' && Number.isFinite(raw.accuracy) && raw.accuracy >= 0 && raw.accuracy <= 1
      ? raw.accuracy
      : undefined;
  return {
    energy: raw.energy === '有点累' || raw.energy === '想挑战' ? raw.energy : '正常',
    pace: raw.pace === '偏快' || raw.pace === '偏慢' ? raw.pace : '正常',
    avgSeconds: finiteAtLeastZero(raw.avgSeconds),
    accuracy,
    recentCount: finiteAtLeastZero(raw.recentCount) ?? 0,
    streakDays: finiteAtLeastZero(raw.streakDays) ?? 0,
    lastStudiedAt: finiteAtLeastZero(raw.lastStudiedAt) ?? 0,
    summary: typeof raw.summary === 'string' ? raw.summary.trim().slice(0, 200) : '',
    note: typeof raw.note === 'string' && raw.note.trim() ? raw.note.trim().slice(0, 140) : undefined,
    noteAt: finiteAtLeastZero(raw.noteAt),
    updatedAt: finiteAtLeastZero(raw.updatedAt) ?? 0,
  };
}

function parseLearnerErrorTypes(raw: unknown): LearnerErrorType[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw
    .filter((x): x is Record<string, unknown> => isPlainObject(x))
    .filter(
      (x) =>
        (x.subject === 'math' || x.subject === 'eng') &&
        typeof x.questionType === 'string' &&
        QUESTION_TYPES.has(x.questionType as QuestionType) &&
        typeof x.label === 'string'
    )
    .map((x) => {
      const attempts = finiteAtLeastZero(x.attempts) ?? 0;
      const misses = finiteAtLeastZero(x.misses) ?? 0;
      const rate =
        typeof x.rate === 'number' && Number.isFinite(x.rate) && x.rate >= 0 && x.rate <= 1
          ? x.rate
          : attempts
            ? misses / attempts
            : 0;
      const trend: ErrorTrend =
        x.trend === 'worse' || x.trend === 'better' ? (x.trend as ErrorTrend) : 'steady';
      return {
        subject: x.subject as 'math' | 'eng',
        questionType: x.questionType as QuestionType,
        label: (x.label as string).trim().slice(0, 24),
        attempts,
        misses,
        rate,
        trend,
        lastMissAt: finiteAtLeastZero(x.lastMissAt) ?? 0,
        updatedAt: finiteAtLeastZero(x.updatedAt) ?? 0,
      };
    })
    .slice(0, 12);
}

function assertNonNegativeFinite(value: unknown, fieldPath: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error(`Invalid state: "${fieldPath}" must be a finite non-negative number.`);
  }
  return value;
}

function assertNonNegativeInteger(value: unknown, fieldPath: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new Error(`Invalid state: "${fieldPath}" must be a non-negative integer.`);
  }
  return value;
}

function assertString(value: unknown, fieldPath: string): string {
  if (typeof value !== 'string') {
    throw new Error(`Invalid state: "${fieldPath}" must be a string.`);
  }
  return value;
}

function assertBoolean(value: unknown, fieldPath: string): boolean {
  if (typeof value !== 'boolean') {
    throw new Error(`Invalid state: "${fieldPath}" must be a boolean.`);
  }
  return value;
}

function validateSettings(raw: unknown): AppSettings {
  if (!isPlainObject(raw)) {
    throw new Error('Invalid state: "settings" must be an object.');
  }
  if (raw.theme !== 'light' && raw.theme !== 'dark') {
    throw new Error('Invalid state: "settings.theme" must be "light" or "dark".');
  }
  return {
    theme: raw.theme,
    ...(raw.preparation === undefined ? {} : { preparation: normalizePreparation(raw.preparation) }),
    ...(raw.preparation !== undefined && raw.preparationEdited === true ? { preparationEdited: true } : {}),
    examFont: assertBoolean(raw.examFont, 'settings.examFont'),
    muted: assertBoolean(raw.muted, 'settings.muted'),
    autoClearCanvas: assertBoolean(raw.autoClearCanvas, 'settings.autoClearCanvas'),
    showDeskPet:
      raw.showDeskPet === undefined
        ? true
        : assertBoolean(raw.showDeskPet, 'settings.showDeskPet'),
  };
}

function validateProgressEntry(key: string, raw: unknown): QuestionProgress {
  const path = `progressMap.${key}`;
  if (!isPlainObject(raw)) {
    throw new Error(`Invalid state: "${path}" must be an object.`);
  }
  const questionId = assertString(raw.questionId, `${path}.questionId`);
  if (questionId.trim().length === 0 || questionId !== key) {
    throw new Error(`Invalid state: "${path}.questionId" must be non-empty and match map key "${key}".`);
  }
  if (raw.mastery !== 0 && raw.mastery !== 0.5 && raw.mastery !== 1) {
    throw new Error(`Invalid state: "${path}.mastery" must be 0, 0.5, or 1.`);
  }
  const attempts = assertNonNegativeInteger(raw.attempts, `${path}.attempts`);
  const correctCount = assertNonNegativeInteger(raw.correctCount, `${path}.correctCount`);
  const streak = assertNonNegativeInteger(raw.streak, `${path}.streak`);
  const inKillPool = assertBoolean(raw.inKillPool, `${path}.inKillPool`);
  const lastAnsweredAt = assertNonNegativeFinite(raw.lastAnsweredAt, `${path}.lastAnsweredAt`);
  const nextReviewAt = assertNonNegativeFinite(raw.nextReviewAt, `${path}.nextReviewAt`);

  let killedAt: number | undefined;
  if (raw.killedAt !== undefined) {
    killedAt = assertNonNegativeFinite(raw.killedAt, `${path}.killedAt`);
  }

  let userAnswer: string | undefined;
  if (raw.userAnswer !== undefined) {
    userAnswer = assertString(raw.userAnswer, `${path}.userAnswer`);
  }

  if (!Array.isArray(raw.notes) || !raw.notes.every((n) => typeof n === 'string')) {
    throw new Error(`Invalid state: "${path}.notes" must be an array of strings.`);
  }

  const entry: QuestionProgress = {
    questionId,
    mastery: raw.mastery,
    attempts,
    correctCount,
    streak,
    inKillPool,
    lastAnsweredAt,
    nextReviewAt,
    notes: [...raw.notes],
  };
  if (killedAt !== undefined) entry.killedAt = killedAt;
  if (userAnswer !== undefined) entry.userAnswer = userAnswer;
  return entry;
}

function validateVocabEntry(raw: unknown, index: number): VocabEntry {
  const path = `vocabBook[${index}]`;
  if (!isPlainObject(raw)) {
    throw new Error(`Invalid state: "${path}" must be an object.`);
  }
  const id = assertString(raw.id, `${path}.id`);
  if (id.trim().length === 0) {
    throw new Error(`Invalid state: "${path}.id" must be non-empty.`);
  }
  const year = raw.year;
  if (typeof year !== 'number' || !Number.isInteger(year)) {
    throw new Error(`Invalid state: "${path}.year" must be an integer.`);
  }
  return {
    id,
    word: assertString(raw.word, `${path}.word`),
    meaning: assertString(raw.meaning, `${path}.meaning`),
    exampleSentence: assertString(raw.exampleSentence, `${path}.exampleSentence`),
    sourceQuestionId: assertString(raw.sourceQuestionId, `${path}.sourceQuestionId`),
    year,
    addedAt: assertNonNegativeFinite(raw.addedAt, `${path}.addedAt`),
    reviewCount: assertNonNegativeInteger(raw.reviewCount, `${path}.reviewCount`),
    mastered: assertBoolean(raw.mastered, `${path}.mastered`),
  };
}

function validateSavedCheatTip(raw: unknown, index: number): SavedCheatTip {
  const path = `savedCheatTips[${index}]`;
  if (!isPlainObject(raw)) {
    throw new Error(`Invalid state: "${path}" must be an object.`);
  }
  if (raw.subject !== 'math' && raw.subject !== 'eng') {
    throw new Error(`Invalid state: "${path}.subject" must be "math" or "eng".`);
  }
  return {
    questionId: assertString(raw.questionId, `${path}.questionId`),
    subject: raw.subject,
    moduleId: assertString(raw.moduleId, `${path}.moduleId`),
    moduleName: assertString(raw.moduleName, `${path}.moduleName`),
    cheatTip: assertString(raw.cheatTip, `${path}.cheatTip`),
    savedAt: assertNonNegativeFinite(raw.savedAt, `${path}.savedAt`),
  };
}

function validateMockRecord(raw: unknown, index: number): MockExamRecord {
  const path = `mockHistory[${index}]`;
  if (!isPlainObject(raw)) {
    throw new Error(`Invalid state: "${path}" must be an object.`);
  }
  if (raw.subject !== 'math' && raw.subject !== 'eng') {
    throw new Error(`Invalid state: "${path}.subject" must be "math" or "eng".`);
  }
  const year = raw.year;
  if (typeof year !== 'number' || !Number.isInteger(year)) {
    throw new Error(`Invalid state: "${path}.year" must be an integer.`);
  }
  const maxScore = assertNonNegativeFinite(raw.maxScore, `${path}.maxScore`);
  if (maxScore <= 0) {
    throw new Error(`Invalid state: "${path}.maxScore" must be > 0.`);
  }
  if (typeof raw.target120Gap !== 'number' || !Number.isFinite(raw.target120Gap)) {
    throw new Error(`Invalid state: "${path}.target120Gap" must be a finite number.`);
  }
  if (!isPlainObject(raw.moduleBreakdown)) {
    throw new Error(`Invalid state: "${path}.moduleBreakdown" must be an object.`);
  }
  assertSafeMapKeys(raw.moduleBreakdown, `${path}.moduleBreakdown`);
  const moduleBreakdown: Record<string, { earned: number; max: number }> = {};
  for (const [modId, val] of Object.entries(raw.moduleBreakdown)) {
    if (!isPlainObject(val)) {
      throw new Error(`Invalid state: "${path}.moduleBreakdown.${modId}" must be an object.`);
    }
    moduleBreakdown[modId] = {
      earned: assertNonNegativeFinite(val.earned, `${path}.moduleBreakdown.${modId}.earned`),
      max: assertNonNegativeFinite(val.max, `${path}.moduleBreakdown.${modId}.max`),
    };
  }
  if (!Array.isArray(raw.weakModules) || !raw.weakModules.every((m) => typeof m === 'string')) {
    throw new Error(`Invalid state: "${path}.weakModules" must be an array of strings.`);
  }
  if (!isPlainObject(raw.answers)) {
    throw new Error(`Invalid state: "${path}.answers" must be an object.`);
  }
  assertSafeMapKeys(raw.answers, `${path}.answers`);
  const answers: Record<string, string> = {};
  for (const [qId, ans] of Object.entries(raw.answers)) {
    answers[qId] = assertString(ans, `${path}.answers.${qId}`);
  }

  return {
    id: assertString(raw.id, `${path}.id`),
    subject: raw.subject,
    year,
    completedAt: assertNonNegativeFinite(raw.completedAt, `${path}.completedAt`),
    durationSec: assertNonNegativeFinite(raw.durationSec, `${path}.durationSec`),
    totalScore: assertNonNegativeFinite(raw.totalScore, `${path}.totalScore`),
    maxScore,
    target120Gap: raw.target120Gap,
    moduleBreakdown,
    weakModules: [...raw.weakModules],
    answers,
  };
}

function validateAttemptRecord(raw: unknown, index: number): AttemptRecord {
  const path = `attemptHistory[${index}]`;
  if (!isPlainObject(raw)) {
    throw new Error(`Invalid state: "${path}" must be an object.`);
  }
  if (raw.subject !== 'math' && raw.subject !== 'eng') {
    throw new Error(`Invalid state: "${path}.subject" must be "math" or "eng".`);
  }
  if (raw.tier !== 'mastered' && raw.tier !== 'half' && raw.tier !== 'forgot') {
    throw new Error(`Invalid state: "${path}.tier" must be "mastered", "half", or "forgot".`);
  }
  if (raw.mode !== 'normal' && raw.mode !== 'kill_pool') {
    throw new Error(`Invalid state: "${path}.mode" must be "normal" or "kill_pool".`);
  }
  const year = raw.year;
  if (typeof year !== 'number' || !Number.isInteger(year)) {
    throw new Error(`Invalid state: "${path}.year" must be an integer.`);
  }
  const number = assertNonNegativeInteger(raw.number, `${path}.number`);
  if (
    !Array.isArray(raw.knowledgePoints) ||
    !raw.knowledgePoints.every((kp) => typeof kp === 'string')
  ) {
    throw new Error(`Invalid state: "${path}.knowledgePoints" must be an array of strings.`);
  }
  let userAnswer: string | undefined;
  if (raw.userAnswer !== undefined) {
    userAnswer = assertString(raw.userAnswer, `${path}.userAnswer`);
  }

  const record: AttemptRecord = {
    id: assertString(raw.id, `${path}.id`),
    questionId: assertString(raw.questionId, `${path}.questionId`),
    subject: raw.subject,
    year,
    number,
    moduleId: assertString(raw.moduleId, `${path}.moduleId`),
    moduleName: assertString(raw.moduleName, `${path}.moduleName`),
    questionType: assertString(raw.questionType, `${path}.questionType`) as QuestionType,
    tier: raw.tier,
    expectedAnswer: assertString(raw.expectedAnswer, `${path}.expectedAnswer`),
    knowledgePoints: [...raw.knowledgePoints],
    answeredAt: assertNonNegativeFinite(raw.answeredAt, `${path}.answeredAt`),
    mode: raw.mode,
  };
  if (typeof raw.thought === 'string' && raw.thought.trim()) record.thought=raw.thought.trim().slice(0,noteLimit)
  if (typeof raw.reflection === 'string' && raw.reflection.trim()) record.reflection=raw.reflection.trim().slice(0,noteLimit)
  if(typeof raw.noteUpdatedAt === 'number' && Number.isSafeInteger(raw.noteUpdatedAt) && raw.noteUpdatedAt>0)record.noteUpdatedAt=raw.noteUpdatedAt
  if (userAnswer !== undefined) record.userAnswer = userAnswer;
  return record;
}

function validateCustomStudyNote(raw: unknown, index: number): CustomStudyNote {
  const path = `customNotes[${index}]`;
  if (!isPlainObject(raw)) {
    throw new Error(`Invalid state: "${path}" must be an object.`);
  }
  const id = assertString(raw.id, `${path}.id`);
  if (id.trim().length === 0) {
    throw new Error(`Invalid state: "${path}.id" must be non-empty.`);
  }
  if (raw.subject !== 'math' && raw.subject !== 'eng') {
    throw new Error(`Invalid state: "${path}.subject" must be "math" or "eng".`);
  }
  const entry: CustomStudyNote = {
    id,
    subject: raw.subject,
    moduleId: assertString(raw.moduleId, `${path}.moduleId`),
    moduleName: assertString(raw.moduleName, `${path}.moduleName`),
    title: assertString(raw.title, `${path}.title`),
    note: assertString(raw.note, `${path}.note`),
    pinned: assertBoolean(raw.pinned, `${path}.pinned`),
    createdAt: assertNonNegativeFinite(raw.createdAt, `${path}.createdAt`),
    updatedAt: assertNonNegativeFinite(raw.updatedAt, `${path}.updatedAt`),
  };
  if (raw.latex !== undefined) {
    entry.latex = assertString(raw.latex, `${path}.latex`);
  }
  if (raw.mnemonic !== undefined) {
    entry.mnemonic = assertString(raw.mnemonic, `${path}.mnemonic`);
  }
  if (raw.imageDataUrl !== undefined) {
    const img = assertString(raw.imageDataUrl, `${path}.imageDataUrl`);
    if (img && !/^data:image\/(jpeg|png|webp);base64,/.test(img)) {
      throw new Error(`Invalid state: "${path}.imageDataUrl" must be a valid image data URL.`);
    }
    if (img) entry.imageDataUrl = img;
  }
  if (raw.sourceUrl !== undefined) {
    const url = assertString(raw.sourceUrl, `${path}.sourceUrl`);
    if (url) entry.sourceUrl = url;
  }
  return entry;
}

function parseGrowthNext(raw: unknown): GrowthNextType | undefined {
  if (!isPlainObject(raw)) return undefined;
  if (typeof raw.key !== 'string' || typeof raw.name !== 'string' || !raw.key.trim() || !raw.name.trim()) return undefined;
  return {
    key: raw.key.trim(),
    name: raw.name.trim().slice(0, 120),
    moduleId: typeof raw.moduleId === 'string' ? raw.moduleId : '',
    ...(typeof raw.routineId === 'string' && raw.routineId ? { routineId: raw.routineId } : {}),
    reason: typeof raw.reason === 'string' ? raw.reason.trim().slice(0, 160) : '',
  };
}

function parseGrowthAnalysis(raw: unknown): GrowthReflectionAnalysis | undefined {
  if (!isPlainObject(raw)) return undefined;
  const list = (value: unknown) =>
    Array.isArray(value)
      ? value.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim().slice(0, 240)).slice(0, 8)
      : [];
  const wrong = Array.isArray(raw.wrong)
    ? raw.wrong
        .filter((x): x is Record<string, unknown> => isPlainObject(x))
        .map((x) => ({
          said: typeof x.said === 'string' ? x.said.trim().slice(0, 160) : '',
          correction: typeof x.correction === 'string' ? x.correction.trim().slice(0, 260) : '',
        }))
        .filter((x) => x.said || x.correction)
        .slice(0, 6)
    : [];
  return {
    correct: list(raw.correct),
    missing: list(raw.missing),
    wrong,
    nextAction: typeof raw.nextAction === 'string' ? raw.nextAction.trim().slice(0, 260) : '',
    ...(typeof raw.personalized === 'string' && raw.personalized.trim()
      ? { personalized: raw.personalized.trim().slice(0, 260) }
      : {}),
    source: raw.source === 'local' ? 'local' : 'ai',
  };
}

function parseGrowthReflection(raw: unknown): GrowthReflection | undefined {
  if (!isPlainObject(raw) || typeof raw.text !== 'string' || !raw.text.trim()) return undefined;
  const analysis = parseGrowthAnalysis(raw.analysis);
  if (!analysis) return undefined;
  return {
    id: typeof raw.id === 'string' ? raw.id : 'growth-reflection',
    text: raw.text.trim().slice(0, 1200),
    createdAt: finiteAtLeastZero(raw.createdAt) ?? 0,
    analysis,
  };
}

function parseGrowthCoach(raw: unknown): GrowthCoachState | undefined {
  if (!isPlainObject(raw)) return undefined;
  const stages: Record<string, GrowthStage> = {};
  if (isPlainObject(raw.stages)) {
    for (const [id, item] of Object.entries(raw.stages)) {
      if (FORBIDDEN_MAP_KEYS.has(id) || !isPlainObject(item)) continue;
      if (item.subject !== 'math' && item.subject !== 'eng') continue;
      if (typeof item.key !== 'string' || typeof item.name !== 'string' || !item.key.trim() || !item.name.trim()) continue;
      const status = item.status === 'ready' || item.status === 'reflected' ? item.status : 'learning';
      const depthRaw = isPlainObject(item.depth) ? item.depth : undefined;
      const level: GrowthDepthLevel | undefined =
        depthRaw?.level === 'transfer' || depthRaw?.level === 'clear' || depthRaw?.level === 'basic'
          ? depthRaw.level
          : undefined;
      const depth =
        depthRaw && level
          ? {
              level,
              correct: finiteAtLeastZero(depthRaw.correct) ?? 0,
              total: finiteAtLeastZero(depthRaw.total) ?? 0,
              at: finiteAtLeastZero(depthRaw.at) ?? 0,
              attemptIds: Array.isArray(depthRaw.attemptIds)
                ? depthRaw.attemptIds.filter((x): x is string => typeof x === 'string').slice(0, 20)
                : [],
              runStarted: finiteAtLeastZero(depthRaw.runStarted) ?? 0,
            }
          : undefined;
      const stage: GrowthStage = {
        id: typeof item.id === 'string' ? item.id : id,
        subject: item.subject,
        key: item.key.trim(),
        moduleId: typeof item.moduleId === 'string' ? item.moduleId : '',
        ...(typeof item.routineId === 'string' && item.routineId ? { routineId: item.routineId } : {}),
        name: item.name.trim().slice(0, 120),
        status,
        independentCount: finiteAtLeastZero(item.independentCount) ?? 0,
        sampleCount: finiteAtLeastZero(item.sampleCount) ?? 0,
        lastAttemptAt: finiteAtLeastZero(item.lastAttemptAt) ?? 0,
        ...(finiteAtLeastZero(item.reachedAt) !== undefined ? { reachedAt: finiteAtLeastZero(item.reachedAt) } : {}),
        updatedAt: finiteAtLeastZero(item.updatedAt) ?? 0,
        ...(parseGrowthNext(item.next) ? { next: parseGrowthNext(item.next) } : {}),
        ...(depth ? { depth } : {}),
        ...(parseGrowthReflection(item.reflection) ? { reflection: parseGrowthReflection(item.reflection) } : {}),
      };
      stages[id] = stage;
    }
  }
  const messages: GrowthMessage[] = Array.isArray(raw.messages)
    ? raw.messages
        .filter((x): x is Record<string, unknown> => isPlainObject(x))
        .filter(
          (x) =>
            typeof x.id === 'string' &&
            (x.subject === 'math' || x.subject === 'eng') &&
            typeof x.stageId === 'string' &&
            typeof x.text === 'string' &&
            x.text.trim().length > 0 &&
            (x.kind === 'stage_ready' || x.kind === 'depth_done' || x.kind === 'reflection_done')
        )
        .map((x) => ({
          id: x.id as string,
          subject: x.subject as 'math' | 'eng',
          stageId: x.stageId as string,
          kind: x.kind as GrowthMessage['kind'],
          text: (x.text as string).trim().slice(0, 1200),
          at: finiteAtLeastZero(x.at) ?? 0,
          read: x.read === true,
        }))
        .slice(-40)
    : [];
  return { version: 1, stages, messages };
}

export function validateAppState(raw: unknown): AppState {
  if (!isPlainObject(raw)) {
    throw new Error('Invalid state: root JSON value must be a plain object.');
  }
  if (raw.version !== 1) {
    throw new Error(`Invalid state: unsupported version "${String(raw.version)}". Expected version 1.`);
  }

  const combo = assertNonNegativeInteger(raw.combo, 'combo');
  const bestCombo = assertNonNegativeInteger(raw.bestCombo, 'bestCombo');
  const xp = raw.xp === undefined ? 0 : assertNonNegativeFinite(raw.xp, 'xp');

  if (!isPlainObject(raw.progressMap)) {
    throw new Error('Invalid state: "progressMap" must be an object.');
  }
  assertSafeMapKeys(raw.progressMap, 'progressMap');
  const progressMap: Record<string, QuestionProgress> = {};
  for (const [key, entry] of Object.entries(raw.progressMap)) {
    progressMap[key] = validateProgressEntry(key, entry);
  }

  if (!Array.isArray(raw.vocabBook)) {
    throw new Error('Invalid state: "vocabBook" must be an array.');
  }
  const vocabBook = raw.vocabBook.map((item, idx) => validateVocabEntry(item, idx));

  if (!Array.isArray(raw.savedCheatTips)) {
    throw new Error('Invalid state: "savedCheatTips" must be an array.');
  }
  const savedCheatTips = raw.savedCheatTips.map((item, idx) => validateSavedCheatTip(item, idx));

  if (!Array.isArray(raw.mockHistory)) {
    throw new Error('Invalid state: "mockHistory" must be an array.');
  }
  const mockHistory = raw.mockHistory.map((item, idx) => validateMockRecord(item, idx));

  let attemptHistory: AttemptRecord[] = [];
  if (raw.attemptHistory !== undefined) {
    if (!Array.isArray(raw.attemptHistory)) {
      throw new Error('Invalid state: "attemptHistory" must be an array.');
    }
    attemptHistory = raw.attemptHistory.map((item, idx) =>
      validateAttemptRecord(item, idx)
    );
  }

  let customNotes: CustomStudyNote[] = [];
  if (raw.customNotes !== undefined) {
    if (!Array.isArray(raw.customNotes)) {
      throw new Error('Invalid state: "customNotes" must be an array.');
    }
    customNotes = raw.customNotes.map((item, idx) => validateCustomStudyNote(item, idx));
  }

  let pinnedFormulaIds: string[] = [];
  if (raw.pinnedFormulaIds !== undefined) {
    if (
      !Array.isArray(raw.pinnedFormulaIds) ||
      !raw.pinnedFormulaIds.every((id) => typeof id === 'string')
    ) {
      throw new Error('Invalid state: "pinnedFormulaIds" must be an array of strings.');
    }
    pinnedFormulaIds = [...new Set(raw.pinnedFormulaIds)];
  }

  let learnerMemory: LearnerProfileMemory = createEmptyLearnerMemory();
  if (raw.learnerMemory !== undefined) {
    if (!isPlainObject(raw.learnerMemory)) {
      throw new Error('Invalid state: "learnerMemory" must be an object.');
    }
    const rawWeak = Array.isArray(raw.learnerMemory.weakPoints)
      ? raw.learnerMemory.weakPoints
      : [];
    const weakPoints: LearnerWeakPoint[] = rawWeak
      .filter((x): x is Record<string, unknown> => isPlainObject(x))
      .filter(
        (x) =>
          typeof x.id === 'string' &&
          (x.subject === 'math' || x.subject === 'eng') &&
          typeof x.topic === 'string' &&
          x.topic.trim().length > 0 &&
          typeof x.rootCause === 'string'
      )
      .map((x) => ({
        id: x.id as string,
        subject: x.subject as 'math' | 'eng',
        moduleId: typeof x.moduleId === 'string' ? x.moduleId : '',
        routineId: typeof x.routineId === 'string' && x.routineId ? x.routineId : undefined,
        topic: (x.topic as string).trim(),
        rootCause: (x.rootCause as string).trim(),
        evidence: typeof x.evidence === 'string' && x.evidence ? x.evidence : undefined,
        severity:
          x.severity === 'high' || x.severity === 'medium' || x.severity === 'improving'
            ? x.severity
            : 'medium',
        updatedAt:
          typeof x.updatedAt === 'number' && Number.isFinite(x.updatedAt) && x.updatedAt >= 0
            ? x.updatedAt
            : 0,
      }));

    const habits = Array.isArray(raw.learnerMemory.habits)
      ? [...new Set(raw.learnerMemory.habits.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).map((s) => s.trim()))]
      : [];
    const strengths = Array.isArray(raw.learnerMemory.strengths)
      ? [...new Set(raw.learnerMemory.strengths.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).map((s) => s.trim()))]
      : [];
    const teachingStyle =
      typeof raw.learnerMemory.teachingStyle === 'string'
        ? raw.learnerMemory.teachingStyle.trim()
        : '';

    const rawInsights = Array.isArray(raw.learnerMemory.recentInsights)
      ? raw.learnerMemory.recentInsights
      : [];
    const recentInsights: LearnerDiagnosisLog[] = rawInsights
      .filter((x): x is Record<string, unknown> => isPlainObject(x))
      .filter(
        (x) =>
          typeof x.id === 'string' &&
          (x.subject === 'math' || x.subject === 'eng') &&
          typeof x.summary === 'string' &&
          x.summary.trim().length > 0
      )
      .map((x) => ({
        id: x.id as string,
        subject: x.subject as 'math' | 'eng',
        summary: (x.summary as string).trim(),
        createdAt:
          typeof x.createdAt === 'number' && Number.isFinite(x.createdAt) && x.createdAt >= 0
            ? x.createdAt
            : 0,
      }));

    const recommendedFocus: Partial<Record<'math' | 'eng', AdaptiveRecommendation>> = {};
    if (isPlainObject(raw.learnerMemory.recommendedFocus)) {
      for (const sub of ['math', 'eng'] as const) {
        const rf = raw.learnerMemory.recommendedFocus[sub];
        if (isPlainObject(rf)) {
          recommendedFocus[sub] = {
            subject: sub,
            moduleIds: Array.isArray(rf.moduleIds)
              ? rf.moduleIds.filter((s): s is string => typeof s === 'string' && s.length > 0)
              : [],
            routineIds: Array.isArray(rf.routineIds)
              ? rf.routineIds.filter((s): s is string => typeof s === 'string' && s.length > 0)
              : [],
            questionTypes: Array.isArray(rf.questionTypes)
              ? rf.questionTypes.filter((s): s is string => typeof s === 'string' && s.length > 0)
              : [],
            difficulty:
              rf.difficulty === 'foundation' ||
              rf.difficulty === 'standard' ||
              rf.difficulty === 'challenge'
                ? rf.difficulty
                : 'standard',
            rationale: typeof rf.rationale === 'string' ? rf.rationale.trim() : '',
            updatedAt:
              typeof rf.updatedAt === 'number' && Number.isFinite(rf.updatedAt) && rf.updatedAt >= 0
                ? rf.updatedAt
                : 0,
          };
        }
      }
    }

    learnerMemory = {
      weakPoints,
      habits,
      strengths,
      teachingStyle,
      recentInsights,
      recommendedFocus,
      state: parseLearnerState(raw.learnerMemory.state),
      errorTypes: parseLearnerErrorTypes(raw.learnerMemory.errorTypes),
      updatedAt:
        typeof raw.learnerMemory.updatedAt === 'number' &&
        Number.isFinite(raw.learnerMemory.updatedAt) &&
        raw.learnerMemory.updatedAt >= 0
          ? raw.learnerMemory.updatedAt
          : 0,
    };
  }

  const settings = validateSettings(raw.settings);

  return {
    version: 1,
    ...(Array.isArray(raw.diagnostics)?{diagnostics:validReports(raw.diagnostics)}:{}),
    progressMap,
    combo,
    bestCombo,
    xp,
    vocabBook,
    savedCheatTips,
    customNotes,
    pinnedFormulaIds,
    learnerMemory,
    ...(raw.growthCoach !== undefined
      ? { growthCoach: parseGrowthCoach(raw.growthCoach) ?? createEmptyGrowthCoach() }
      : {}),
    mockHistory,
    attemptHistory,
    settings,
  };
}

function resolveStorage(override?: StorageLike): StorageLike | null {
  if (override) return override;
  if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
    try {
      const ls = (globalThis as unknown as { localStorage?: StorageLike }).localStorage;
      if (ls && typeof ls.getItem === 'function' && typeof ls.setItem === 'function') {
        return ls;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function loadAppState(storageOverride?: StorageLike): AppState {
  const storage = resolveStorage(storageOverride);
  if (!storage) {
    return createDefaultAppState();
  }
  let raw: string | null = null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch (err) {
    console.warn('[storage] Failed to read localStorage, falling back to defaults:', err);
    return createDefaultAppState();
  }
  if (raw === null || raw.trim() === '') {
    return createDefaultAppState();
  }
  try {
    return importStateJson(raw);
  } catch (err) {
    // Never overwrite corrupt localStorage on read so user data is not silently wiped.
    console.warn('[storage] Corrupt localStorage state detected, using defaults without overwriting:', err);
    return createDefaultAppState();
  }
}

export function saveAppState(state: AppState, storageOverride?: StorageLike): void {
  const storage = resolveStorage(storageOverride);
  if (!storage) {
    return;
  }
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn('[storage] Failed to persist AppState to localStorage:', err);
  }
}

export function exportStateJson(state: AppState): string {
  const validated = validateAppState(state);
  return JSON.stringify(validated, null, 2);
}

export function importStateJson(raw: string): AppState {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    throw new Error('Invalid backup JSON: input string is empty.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Invalid backup JSON: syntax error (${msg}).`);
  }
  return validateAppState(parsed);
}
