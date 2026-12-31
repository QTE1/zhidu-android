export type Subject = 'math' | 'eng';
export type RoiTier = 'T0' | 'T1' | 'T2' | 'T3';

export type MathQuestionType = 'choice' | 'fill' | 'calc' | 'app' | 'proof';
export type EngQuestionType =
  | 'reading'
  | 'tf'
  | 'cloze'
  | 'trans_choice'
  | 'banked_cloze'
  | 'trans_ce'
  | 'error_corr'
  | 'writing'
  | 'vocab_grammar';

export type QuestionType = MathQuestionType | EngQuestionType;

export type ErrorSubTag =
  | '非谓语动词'
  | '定语从句'
  | '主谓一致'
  | '虚拟语气'
  | '固定搭配'
  | '时态语态'
  | '代词与名词单复数'
  | '连词与平行结构';

export interface Question {
  id: string;
  subject: Subject;
  year: number;
  number: number;
  questionType: QuestionType;
  moduleId: string;
  moduleName: string;
  roiTier: RoiTier;
  score: number;
  passage: string;
  passageId?: string;
  stem: string;
  options: string[];
  answer: string;
  analysis: string;
  cheatTip: string;
  routineId?: string;
  subTag?: ErrorSubTag;
  hasVerifiedAnswer?: boolean;
  sourceAnomaly?: string;
  /** 原创模拟题标记：不计入历年真题/年均占分统计，不进整卷模考、模考组卷、每日好题与错题本，仅在专项练习出现。 */
  simulated?: boolean;
}
