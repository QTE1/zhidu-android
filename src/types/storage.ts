import type { QuestionType, Subject } from './question';

export type ThemeMode = 'light' | 'dark';
export type TrainingMode = 'dashboard' | 'smart' | 'blast' | 'mock' | 'kill' | 'daily';
export type SelfAssessTier = 'mastered' | 'half' | 'forgot';

export interface QuestionProgress {
  questionId: string;
  mastery: 0 | 0.5 | 1;
  attempts: number;
  correctCount: number;
  streak: number;
  inKillPool: boolean;
  killedAt?: number;
  lastAnsweredAt: number;
  nextReviewAt: number;
  userAnswer?: string;
  notes: string[];
}

export interface VocabEntry {
  id: string;
  word: string;
  meaning: string;
  exampleSentence: string;
  sourceQuestionId: string;
  year: number;
  addedAt: number;
  reviewCount: number;
  mastered: boolean;
}

export interface SavedCheatTip {
  questionId: string;
  subject: Subject;
  moduleId: string;
  moduleName: string;
  cheatTip: string;
  savedAt: number;
}

export interface CustomStudyNote {
  id: string;
  subject: Subject;
  moduleId: string;
  moduleName: string;
  title: string;
  latex?: string;
  mnemonic?: string;
  note: string;
  imageDataUrl?: string;
  sourceUrl?: string;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface MockExamRecord {
  id: string;
  subject: Subject;
  year: number;
  completedAt: number;
  durationSec: number;
  totalScore: number;
  maxScore: number;
  target120Gap: number;
  moduleBreakdown: Record<string, { earned: number; max: number }>;
  weakModules: string[];
  answers: Record<string, string>;
}

export interface AttemptRecord {
  id: string;
  questionId: string;
  subject: Subject;
  year: number;
  number: number;
  moduleId: string;
  moduleName: string;
  questionType: QuestionType;
  tier: SelfAssessTier;
  userAnswer?: string;
  thought?: string;
  reflection?: string;
  noteUpdatedAt?: number;
  expectedAnswer: string;
  knowledgePoints: string[];
  answeredAt: number;
  mode: 'normal' | 'kill_pool';
}

export interface LearnerWeakPoint {
  id: string;
  subject: Subject;
  moduleId: string;
  routineId?: string;
  topic: string;
  rootCause: string;
  evidence?: string;
  severity: 'high' | 'medium' | 'improving';
  updatedAt: number;
}

export interface LearnerDiagnosisLog {
  id: string;
  subject: Subject;
  summary: string;
  createdAt: number;
}

export type GrowthStageStatus = 'learning' | 'ready' | 'reflected';
export type GrowthDepthLevel = 'basic' | 'clear' | 'transfer';

export interface GrowthNextType {
  key: string;
  name: string;
  moduleId: string;
  routineId?: string;
  reason: string;
}

export interface GrowthReflectionWrong {
  said: string;
  correction: string;
}

export interface GrowthReflectionAnalysis {
  correct: string[];
  missing: string[];
  wrong: GrowthReflectionWrong[];
  nextAction: string;
  personalized?: string;
  source: 'ai' | 'local';
}

export interface GrowthReflection {
  id: string;
  text: string;
  createdAt: number;
  analysis: GrowthReflectionAnalysis;
}

export interface GrowthDepthResult {
  level: GrowthDepthLevel;
  correct: number;
  total: number;
  at: number;
  attemptIds: string[];
  runStarted: number;
}

export interface GrowthStage {
  id: string;
  subject: Subject;
  key: string;
  moduleId: string;
  routineId?: string;
  name: string;
  status: GrowthStageStatus;
  independentCount: number;
  sampleCount: number;
  lastAttemptAt: number;
  reachedAt?: number;
  updatedAt: number;
  next?: GrowthNextType;
  depth?: GrowthDepthResult;
  reflection?: GrowthReflection;
}

export interface GrowthMessage {
  id: string;
  subject: Subject;
  stageId: string;
  kind: 'stage_ready' | 'depth_done' | 'reflection_done';
  text: string;
  at: number;
  read: boolean;
}

export interface GrowthCoachState {
  version: 1;
  stages: Record<string, GrowthStage>;
  messages: GrowthMessage[];
}

export interface AdaptiveRecommendation {
  subject: Subject;
  moduleIds: string[];
  routineIds: string[];
  questionTypes: string[];
  difficulty: 'foundation' | 'standard' | 'challenge';
  rationale: string;
  updatedAt: number;
}

export interface LearnerProfileMemory {
  weakPoints: LearnerWeakPoint[];
  habits: string[];
  strengths: string[];
  teachingStyle: string;
  recentInsights: LearnerDiagnosisLog[];
  recommendedFocus?: Partial<Record<Subject, AdaptiveRecommendation>>;
  state?: LearnerStateNote;
  errorTypes?: LearnerErrorType[];
  updatedAt: number;
}

export type StudyEnergy = '正常' | '有点累' | '想挑战';
export type StudyPace = '偏快' | '正常' | '偏慢';
export type ErrorTrend = 'worse' | 'steady' | 'better';

// Recomputed from the local attempt history, so it never depends on the model.
export interface LearnerStateNote {
  energy: StudyEnergy;
  pace: StudyPace;
  avgSeconds?: number;
  accuracy?: number;
  recentCount: number;
  streakDays: number;
  lastStudiedAt: number;
  summary: string;
  note?: string;
  noteAt?: number;
  updatedAt: number;
}

export interface LearnerErrorType {
  subject: Subject;
  questionType: QuestionType;
  label: string;
  attempts: number;
  misses: number;
  rate: number;
  trend: ErrorTrend;
  lastMissAt: number;
  updatedAt: number;
}

export interface AppSettings {
  theme: ThemeMode;
  examFont: boolean;
  muted: boolean;
  autoClearCanvas: boolean;
  showDeskPet?: boolean;
  preparation?: import('../lib/studyPlan').Preparation;
  preparationEdited?: boolean;
}

export interface AppState {
  diagnostics?: import('../lib/deep').Report[];
  version: 1;
  progressMap: Record<string, QuestionProgress>;
  combo: number;
  bestCombo: number;
  xp?: number;
  vocabBook: VocabEntry[];
  savedCheatTips: SavedCheatTip[];
  customNotes?: CustomStudyNote[];
  pinnedFormulaIds?: string[];
  learnerMemory?: LearnerProfileMemory;
  growthCoach?: GrowthCoachState;
  mockHistory: MockExamRecord[];
  attemptHistory?: AttemptRecord[];
  settings: AppSettings;
}

export const STORAGE_KEY = 'henan_zsb_120_state_v1';
