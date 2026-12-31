import {selfGradedEssay} from './practiceBank'
import moduleScores from '../data/moduleScores.json';
import {topicFor} from './practiceTopics';
import type { ErrorSubTag, Question, RoiTier, Subject } from '../types/question';
import type { QuestionProgress } from '../types/storage';
import { gradeErrorCorrection, gradeObjective } from './grading';

export interface ModuleMeta {
  id: string;
  subject: Subject;
  name: string;
  roiTier: RoiTier;
  roiLabel: string;
  fullScore: number;
  target120Score: number;
  isBonusPool?: boolean;
}

export interface RankInfo {
  level: 1 | 2 | 3 | 4 | 5;
  title: string;
  nextThreshold: number;
  progressPct: number;
  isAbove120: boolean;
}

export interface ModuleEstimate {
  estimated: number;
  fullScore: number;
  target120: number;
  masteredCount: number;
  totalCount: number;
}

export interface SubjectEstimateResult {
  totalEstimated: number;
  moduleEstimates: Record<string, ModuleEstimate>;
}

export interface ModuleBlastFilters {
  moduleId: string;
  topicId?: string;
  yearOrder?: 'asc' | 'desc';
  unmasteredOnly?: boolean;
  subTag?: ErrorSubTag | 'ALL';
  /** true：按做题习惯/答题情况加权随机洗牌（未掌握/错题优先、已掌握降权），每次顺序不同；默认 false 保持年份顺序。 */
  weighted?: boolean;
  includeSelfGradedWriting?:boolean;
}

export interface MockDiagnosticReport {
  summary: string;
  reached120: boolean;
  gapPoints: number;
  recommendedFocusModules: string[];
  unverifiedNote: string | null;
}

export interface MockExamEvaluation {
  subject: Subject;
  year: number;
  totalScore: number;
  maxScore: number;
  target120Gap: number;
  moduleBreakdown: Record<string, { earned: number; max: number }>;
  weakModules: string[];
  unverifiedQuestionIds: string[];
  diagnosticReport: MockDiagnosticReport;
}

// The annual module values are averages, not caps for individual papers.
// Keep full precision for scoring. Round only for display.
// The table is generated from the 2021–2026 bank (scripts/build_module_scores.mjs)
// so the question bank itself can stay out of the main bundle.
const sixYears = new Map<string,number>(Object.entries(moduleScores as Record<string,number>));
function allocation(id:string) {
  const fullScore = (sixYears.get(id)??0)/6;
  return {fullScore, target120Score:fullScore*120/150};
}

export const MATH_MODULES: readonly ModuleMeta[] = [
  {
    id: 'math_limit',
    subject: 'math',
    name: '函数、极限与连续',
    roiTier: 'T0',
    roiLabel: 'T0 必拿满',
    ...allocation('math_limit'),
  },
  {
    id: 'math_deriv',
    subject: 'math',
    name: '一元函数导数与微分',
    roiTier: 'T0',
    roiLabel: 'T0 必拿满',
    ...allocation('math_deriv'),
  },
  {
    id: 'math_integral',
    subject: 'math',
    name: '一元函数积分学',
    roiTier: 'T0',
    roiLabel: 'T0 必拿满',
    ...allocation('math_integral'),
  },
  {
    id: 'math_ode',
    subject: 'math',
    name: '常微分方程',
    roiTier: 'T1',
    roiLabel: 'T1 套路提分区',
    ...allocation('math_ode'),
  },
  {
    id: 'math_multi',
    subject: 'math',
    name: '多元函数微积分（偏导+二重积分）',
    roiTier: 'T1',
    roiLabel: 'T1 套路提分区',
    ...allocation('math_multi'),
  },
  {
    id: 'math_vector',
    subject: 'math',
    name: '向量代数与空间解析几何',
    roiTier: 'T1',
    roiLabel: 'T1 套路提分区',
    ...allocation('math_vector'),
  },
  {
    id: 'math_series',
    subject: 'math',
    name: '无穷级数',
    roiTier: 'T2',
    roiLabel: 'T2 只抓基础分',
    ...allocation('math_series'),
  },
  {
    id: 'math_proof_curve',
    subject: 'math',
    name: '中值定理证明题 & 曲线积分',
    roiTier: 'T3',
    roiLabel: 'T3 战略放弃偏题',
    ...allocation('math_proof_curve'),
  },
];

export const ENG_MODULES: readonly ModuleMeta[] = [
  {
    id: 'eng_reading',
    subject: 'eng',
    name: '阅读理解与判断',
    roiTier: 'T0',
    roiLabel: 'T0 必拿满',
    ...allocation('eng_reading'),
  },
  {
    id: 'eng_fast_score',
    subject: 'eng',
    name: '翻译选择与十选五',
    roiTier: 'T0',
    roiLabel: 'T0 必拿满',
    ...allocation('eng_fast_score'),
  },
  {
    id: 'eng_error',
    subject: 'eng',
    name: '短文改错',
    roiTier: 'T1',
    roiLabel: 'T1 套路提分区',
    ...allocation('eng_error'),
  },
  {
    id: 'eng_trans_ce',
    subject: 'eng',
    name: '汉译英与翻译',
    roiTier: 'T1',
    roiLabel: 'T1 套路提分区',
    ...allocation('eng_trans_ce'),
  },
  {
    id: 'eng_writing',
    subject: 'eng',
    name: '英语作文',
    roiTier: 'T1',
    roiLabel: 'T1 套路提分区',
    ...allocation('eng_writing'),
  },
  {
    id: 'eng_cloze',
    subject: 'eng',
    name: '完形填空',
    roiTier: 'T2',
    roiLabel: 'T2 只抓基础分',
    ...allocation('eng_cloze'),
  },
  {
    id: 'eng_legacy_grammar',
    subject: 'eng',
    name: '经典词汇与语法单选（2010–2020巩固池）',
    roiTier: 'T2',
    roiLabel: 'T2 只抓基础分',
    ...allocation('eng_legacy_grammar'),
    isBonusPool: true,
  },
];

const ALL_MODULES: readonly ModuleMeta[] = [...MATH_MODULES, ...ENG_MODULES];
const MODULE_MAP = new Map<string, ModuleMeta>(ALL_MODULES.map((m) => [m.id, m]));

const ROI_TIER_PRIORITY: Record<RoiTier, number> = {
  T0: 0,
  T1: 1,
  T2: 2,
  T3: 3,
};

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function getModulesForSubject(subject: Subject): readonly ModuleMeta[] {
  return subject === 'math' ? MATH_MODULES : ENG_MODULES;
}

export function getRankInfo(subject: Subject, estimatedScore: number): RankInfo {
  const safeScore = Number.isFinite(estimatedScore) ? estimatedScore : 0;
  const clamped = Math.min(150, Math.max(0, safeScore));

  const titles =
    subject === 'math'
      ? ([
          '专科萌新',
          '等价无穷小新星',
          '洛必达剑客',
          '微积分宗师',
          '120分上岸战神',
        ] as const)
      : ([
          '词汇学徒',
          '十选五刺客',
          '改错猎人',
          '阅读狙击手',
          '120分上岸战神',
        ] as const);

  let level: 1 | 2 | 3 | 4 | 5;
  let minBound: number;
  let nextThreshold: number;

  if (clamped < 41) {
    level = 1;
    minBound = 0;
    nextThreshold = 41;
  } else if (clamped < 71) {
    level = 2;
    minBound = 41;
    nextThreshold = 71;
  } else if (clamped < 96) {
    level = 3;
    minBound = 71;
    nextThreshold = 96;
  } else if (clamped < 120) {
    level = 4;
    minBound = 96;
    nextThreshold = 120;
  } else {
    level = 5;
    minBound = 120;
    nextThreshold = 150;
  }

  const span = nextThreshold - minBound;
  const rawPct = span > 0 ? ((clamped - minBound) / span) * 100 : 100;
  const progressPct = Math.min(100, Math.max(0, round1(rawPct)));

  return {
    level,
    title: titles[level - 1],
    nextThreshold,
    progressPct,
    isAbove120: clamped >= 120,
  };
}

export function calculateSubjectEstimate(
  subject: Subject,
  questions: Question[],
  progressMap: Record<string, QuestionProgress>,
  combo: number
): SubjectEstimateResult {
  const modules = getModulesForSubject(subject);
  // Adding optional simulations must not dilute prior exam progress.
  const subjectQuestions = questions.filter((q) => q.subject === subject && !q.simulated);
  const moduleEstimates: Record<string, ModuleEstimate> = {};

  let totalEstimated = 0;
  const safeCombo = Number.isFinite(combo) ? Math.max(0, combo) : 0;

  for (const mod of modules) {
    const modQuestions = subjectQuestions.filter((q) => q.moduleId === mod.id);
    let totalWeight = 0;
    let earnedWeight = 0;
    let masteredCount = 0;

    for (const q of modQuestions) {
      totalWeight += q.score;
      const p = progressMap[q.id];
      if (p) {
        // Items graduated from the Kill Pool permanently count at full 1.0 mastery.
        const effectiveMastery = p.killedAt !== undefined ? 1 : p.mastery;
        earnedWeight += q.score * effectiveMastery;
        if (effectiveMastery >= 1) {
          masteredCount++;
        }
      }
    }

    let estimated = 0;
    if (!mod.isBonusPool && mod.fullScore > 0 && totalWeight > 0 && earnedWeight > 0) {
      const scoreRatio = earnedWeight / totalWeight;
      const comboFactor = 1 + Math.min(safeCombo, 10) * 0.005;
      estimated = Math.min(mod.fullScore, mod.fullScore * scoreRatio * comboFactor);
    }

    moduleEstimates[mod.id] = {
      estimated:round1(estimated),
      fullScore: mod.fullScore,
      target120: mod.target120Score,
      masteredCount,
      totalCount: modQuestions.length,
    };

    totalEstimated += estimated;
  }

  return {
    totalEstimated: Math.min(150, round1(totalEstimated)),
    moduleEstimates,
  };
}

export function getT3StrategicReminder(question: Question): string | null {
  if (question.roiTier !== 'T3') return null;
  return '战略提示（T3 低性价比压轴区）：120分上岸核心在于 T0/T1 板块拿稳 105+ 分。此题若卡壳超过 3 分钟，请果断写出核心定理公式拿步骤分，切忌恋战消耗 T0 基础题时间！';
}

// Identical passage, stem and options, conflicting keys in the source paper.
// Keep both in the original mock exam, but do not recommend either for drills.
export function canRecommend(q: Question){
  return q.hasVerifiedAnswer !== false && !/\[\?\]|�|原卷选项空白/.test([q.stem,q.answer,...q.options].join(' ')) && q.id!=='eng_2026_q09' && q.id!=='eng_2026_q10'
}

function getSmartBucket(
  q: Question,
  p: QuestionProgress | undefined,
  now: number
): number {
  if (p?.inKillPool && p.nextReviewAt <= now) return 0; // Due kill-pool review
  if (!p) return q.moduleId === 'eng_legacy_grammar' ? 2 : 1; // Unattempted (core before legacy)
  if (p.killedAt === undefined && (p.mastery < 1 || p.inKillPool)) return 3; // Unmastered / upcoming kill
  return 4; // Mastered fallback
}

export function buildSmartTrainingQueue(
  subject: Subject,
  questions: Question[],
  progressMap: Record<string, QuestionProgress>,
  count: number = 12,
  now: number = Date.now(),
  batch = 0
): Question[] {
  if (!Number.isFinite(count) || count <= 0) return [];
  const requestedCount = Math.floor(count);
  if (requestedCount <= 0) return [];

  const eligible = questions.filter(
    (q) => q.subject === subject && canRecommend(q) && !q.simulated
  );
  if (eligible.length === 0) return [];

  const targetCount = Math.min(requestedCount, eligible.length);
  const tiers: readonly RoiTier[] = ['T0', 'T1', 'T2', 'T3'];
  const pools: Record<RoiTier, Question[]> = { T0: [], T1: [], T2: [], T3: [] };

  for (const q of eligible) {
    pools[q.roiTier].push(q);
  }

  // Keep the existing tier mix. Pair recent mistakes with unseen questions
  // using the same routine, without repeating the same reading passage.
  const related = new Set<string>()
  const misses = eligible.filter(q=>progressMap[q.id]?.inKillPool && q.routineId)
    .sort((a,b)=>progressMap[b.id].lastAnsweredAt-progressMap[a.id].lastAnsweredAt)
  for(const miss of misses.slice(0,3)){
    const variant=eligible.find(q=>!progressMap[q.id] && q.routineId===miss.routineId &&
      q.moduleId===miss.moduleId && q.questionType===miss.questionType &&
      q.year!==miss.year && !related.has(q.id))
    if(variant) related.add(variant.id)
  }
  for (const tier of tiers) {
    pools[tier].sort((a, b) => {
      const pa = progressMap[a.id];
      const pb = progressMap[b.id];
      const ba = getSmartBucket(a, pa, now);
      const bb = getSmartBucket(b, pb, now);
      if (ba !== bb) return ba - bb;

      if (ba === 1 || ba === 2) {
        const priority = Number(related.has(b.id))-Number(related.has(a.id))
        if(priority) return priority
      }

      if (ba === 0 || ba === 3) {
        const ra = pa?.nextReviewAt ?? 0;
        const rb = pb?.nextReviewAt ?? 0;
        if (ra !== rb) return ra - rb;
      }

      if (ba === 4) {
        const la = pa?.lastAnsweredAt ?? 0;
        const lb = pb?.lastAnsweredAt ?? 0;
        if (la !== lb) return la - lb;
      }

      if (a.year !== b.year) return b.year - a.year;
      return a.number - b.number;
    });
  }

  // Rotate only within the same priority; due reviews always stay first.
  if (batch>0) for(const tier of tiers){
    const groups = new Map<number,Question[]>()
    for(const q of pools[tier]){
      const key=getSmartBucket(q,progressMap[q.id],now)
      if(!groups.has(key)) groups.set(key,[])
      groups.get(key)!.push(q)
    }
    pools[tier]=Array.from(groups,([bucket,list])=>{
      if(bucket===0 || list.length<2) return list
      const offset=(batch*Math.min(requestedCount,Math.ceil(list.length/2)))%list.length
      return list.slice(offset).concat(list.slice(0,offset))
    }).flat()
  }

  // Largest-remainder (Hamilton) quota allocation for T0 (55%), T1 (35%), T2 (8%), T3 (2%)
  const tierWeightsPct: Record<RoiTier, number> = { T0: 55, T1: 35, T2: 8, T3: 2 };
  const quotas: Record<RoiTier, number> = { T0: 0, T1: 0, T2: 0, T3: 0 };
  const remainders = tiers.map((tier, order) => {
    const scaled = targetCount * tierWeightsPct[tier];
    quotas[tier] = Math.floor(scaled / 100);
    return { tier, order, rem: scaled % 100 };
  });
  let leftover = targetCount - (quotas.T0 + quotas.T1 + quotas.T2 + quotas.T3);
  remainders.sort((a, b) => b.rem - a.rem || a.order - b.order);
  for (let i = 0; i < remainders.length && leftover > 0; i++) {
    quotas[remainders[i].tier] += 1;
    leftover -= 1;
  }

  const picked: Question[] = [];
  const pickedIds = new Set<string>();

  for (const tier of tiers) {
    if (picked.length >= targetCount) break;
    const take = Math.min(quotas[tier], pools[tier].length, targetCount - picked.length);
    for (let i = 0; i < take; i++) {
      const q = pools[tier][i];
      picked.push(q);
      pickedIds.add(q.id);
    }
  }

  // Deterministic backfill if any tier (e.g. English T3 = 0 items) came up short
  if (picked.length < targetCount) {
    for (const tier of tiers) {
      for (const q of pools[tier]) {
        if (picked.length >= targetCount) break;
        if (!pickedIds.has(q.id)) {
          picked.push(q);
          pickedIds.add(q.id);
        }
      }
      if (picked.length >= targetCount) break;
    }
  }

  return picked;
}

export function buildModuleBlastQueue(
  subject: Subject,
  questions: Question[],
  progressMap: Record<string, QuestionProgress>,
  filters: ModuleBlastFilters
): Question[] {
  const yearOrder = filters.yearOrder ?? 'asc';
  const list = questions.filter((q) => {
    if (q.subject !== subject || q.moduleId !== filters.moduleId) return false;
    if (filters.topicId && topicFor(q).id !== filters.topicId) return false;
    if (!canRecommend(q)&&!(filters.includeSelfGradedWriting&&selfGradedEssay(q))) return false;
    if (filters.subTag && filters.subTag !== 'ALL' && q.subTag !== filters.subTag) {
      return false;
    }
    if (filters.unmasteredOnly) {
      const p = progressMap[q.id];
      const isMastered = p !== undefined && (p.killedAt !== undefined || (p.mastery >= 1 && !p.inKillPool));
      if (isMastered) return false;
    }
    return true;
  });

  if (filters.weighted) {
    return weightedBlastShuffle(list, progressMap);
  }

  list.sort((a, b) => {
    if (a.year !== b.year) {
      return yearOrder === 'asc' ? a.year - b.year : b.year - a.year;
    }
    return a.number - b.number;
  });

  return list;
}

/** 单题优先权重：未掌握/半掌握/错题/到期复习优先，已掌握/已斩杀/连续正确降权。复用既有 progressMap 掌握度信号，不另起判定。 */
export function blastQuestionWeight(
  _q: Question,
  p: QuestionProgress | undefined,
  now: number = Date.now(),
): number {
  let w = 1;
  const mastery = p?.mastery ?? 0;
  if (mastery >= 1) w *= 0.35;
  else if (mastery === 0.5) w *= 1.4;
  else w *= 2.2;
  if (p?.inKillPool) w *= 1.8;
  if (p?.killedAt !== undefined) w *= 0.4;
  if (p && p.attempts > 0) {
    const wrongRatio = 1 - p.correctCount / p.attempts;
    w *= 1 + wrongRatio;
    if (p.streak >= 3) w *= 0.6;
  }
  if (p && p.nextReviewAt > 0 && p.nextReviewAt <= now) w *= 1.5;
  return Math.max(0.05, w);
}

/** 加权无放回洗牌（Efraimidis–Spirakis）：key=u^(1/w) 降序。权重越大越靠前，每次顺序不同，结果是原列表的一个排列（不重不漏）。 */
export function weightedBlastShuffle(
  list: Question[],
  progressMap: Record<string, QuestionProgress>,
  rng: () => number = Math.random,
  now: number = Date.now(),
): Question[] {
  const weak=new Set<string>(), formats=new Set<string>()
  const keyOf=(q:Question)=>q.moduleId+'|'+(q.stem?topicFor(q).id:q.questionType)
  const review=(p?:QuestionProgress)=>!!p&&p.killedAt===undefined&&(p.inKillPool||p.attempts>0&&p.mastery<1)
  for(const q of list)if(review(progressMap[q.id])){
    weak.add(keyOf(q));formats.add(keyOf(q)+'|'+q.questionType)
  }
  const priority=(q:Question)=>{
    const p=progressMap[q.id]
    if(review(p))return 0
    if(p&&(p.killedAt!==undefined||p.mastery>=1))return 4
    if(formats.has(keyOf(q)+'|'+q.questionType))return 1
    return weak.has(keyOf(q))?2:3
  }
  return list
    .map((q) => ({
      q,
      priority:priority(q),
      key: Math.pow(Math.max(1e-9, rng()), 1 / blastQuestionWeight(q, progressMap[q.id], now)),
    }))
    .sort((a, b) => a.priority-b.priority||b.key - a.key)
    .map((x) => x.q);
}

export function buildMockExamPaper(
  subject: Subject,
  year: number,
  questions: Question[]
): Question[] {
  return questions
    .filter((q) => q.subject === subject && q.year === year && !q.simulated)
    .sort((a, b) => a.number - b.number);
}

function gradeSubjectiveMockAnswer(q: Question, rawAnswer: string | undefined): number {
  if (!rawAnswer) return 0;
  const trimmed = rawAnswer.trim();
  if (!trimmed) return 0;

  if (trimmed === '__SELF__:mastered') return q.score;
  if (trimmed === '__SELF__:half') return round1(q.score * 0.5);
  if (trimmed === '__SELF__:forgot') return 0;

  const numeric = Number(trimmed);
  if (Number.isFinite(numeric)) {
    return Math.min(q.score, Math.max(0, round1(numeric)));
  }
  return 0;
}

export function evaluateMockExam(
  subject: Subject,
  year: number,
  paperQuestions: Question[],
  answers: Record<string, string>
): MockExamEvaluation {
  const paper = buildMockExamPaper(subject, year, paperQuestions);
  const moduleBreakdown: Record<string, { earned: number; max: number }> = {};
  const unverifiedQuestionIds: string[] = [];

  let totalEarned = 0;
  let maxScore = 0;

  const SUBJECTIVE_TYPES = new Set([
    'fill',
    'calc',
    'app',
    'proof',
    'trans_ce',
    'writing',
  ]);

  for (const q of paper) {
    if (!moduleBreakdown[q.moduleId]) {
      moduleBreakdown[q.moduleId] = { earned: 0, max: 0 };
    }

    const isUnverifiedObjective =
      q.hasVerifiedAnswer === false && !SUBJECTIVE_TYPES.has(q.questionType);

    if (!isUnverifiedObjective) {
      moduleBreakdown[q.moduleId].max = round1(moduleBreakdown[q.moduleId].max + q.score);
      maxScore = round1(maxScore + q.score);
    }

    const rawAns = answers[q.id];
    let earned = 0;

    if (q.hasVerifiedAnswer === false) {
      unverifiedQuestionIds.push(q.id);
    }

    switch (q.questionType) {
      case 'choice':
      case 'vocab_grammar':
      case 'reading':
      case 'tf':
      case 'cloze':
      case 'trans_choice':
      case 'banked_cloze': {
        earned = gradeObjective(q, rawAns ?? '').scoreEarned;
        break;
      }
      case 'error_corr': {
        if (rawAns && rawAns.includes('|')) {
          const idx = rawAns.indexOf('|');
          const letter = rawAns.slice(0, idx);
          const fix = rawAns.slice(idx + 1);
          earned = gradeErrorCorrection(q, letter, fix).scoreEarned;
        } else if (rawAns) {
          earned = gradeErrorCorrection(q, rawAns, '').scoreEarned;
        }
        break;
      }
      case 'fill':
      case 'calc':
      case 'app':
      case 'proof':
      case 'trans_ce':
      case 'writing': {
        earned = gradeSubjectiveMockAnswer(q, rawAns);
        break;
      }
    }

    moduleBreakdown[q.moduleId].earned = round1(moduleBreakdown[q.moduleId].earned + earned);
    totalEarned = round1(totalEarned + earned);
  }

  const weakModules = Object.entries(moduleBreakdown)
    .filter(([, stats]) => stats.max > 0 && stats.earned / stats.max < 0.8)
    .sort((a, b) => {
      const ratioA = a[1].earned / a[1].max;
      const ratioB = b[1].earned / b[1].max;
      if (Math.abs(ratioA - ratioB) > 0.001) return ratioA - ratioB;
      const tierA = MODULE_MAP.get(a[0])?.roiTier ?? 'T3';
      const tierB = MODULE_MAP.get(b[0])?.roiTier ?? 'T3';
      return ROI_TIER_PRIORITY[tierA] - ROI_TIER_PRIORITY[tierB];
    })
    .map(([modId]) => modId);

  const totalScore = round1(totalEarned);
  const target120Gap = round1(120 - totalScore);
  const reached120 = totalScore >= 120;

  const focusNames = weakModules
    .slice(0, 3)
    .map((id) => MODULE_MAP.get(id)?.name ?? id);

  const unverifiedNote =
    unverifiedQuestionIds.length > 0
      ? `注：本卷含 ${unverifiedQuestionIds.length} 道原卷缺失参考答案的题目（${unverifiedQuestionIds.join(', ')}），客观题部分不计入自动扣分误判。`
      : null;

  const summary = reached120
    ? `${year}年${subject === 'math' ? '高等数学' : '公共英语'}模考总分 ${totalScore}/${maxScore} 分，已突破 120 分上岸线（超出 ${round1(totalScore - 120)} 分）。${
        focusNames.length > 0 ? `建议继续巩固：${focusNames.join('、')}。` : '各板块发挥均衡稳定！'
      }`
    : `${year}年${subject === 'math' ? '高等数学' : '公共英语'}模考总分 ${totalScore}/${maxScore} 分，距离 120 分目标线还差 ${target120Gap} 分。${
        focusNames.length > 0
          ? `优先提分突破口（按 ROI 与失分率排序）：${focusNames.join('、')}。`
          : '请通过专项板块爆破进一步压缩失分。'
      }`;

  return {
    subject,
    year,
    totalScore,
    maxScore,
    target120Gap,
    moduleBreakdown,
    weakModules,
    unverifiedQuestionIds,
    diagnosticReport: {
      summary,
      reached120,
      gapPoints: target120Gap,
      recommendedFocusModules: weakModules.slice(0, 3),
      unverifiedNote,
    },
  };
}

export function getKillPoolQuestions(
  subject: Subject,
  questions: Question[],
  progressMap: Record<string, QuestionProgress>
): Question[] {
  return questions
    .filter((q) => q.subject === subject && !q.simulated && progressMap[q.id]?.inKillPool === true)
    .sort((a, b) => {
      const pa = progressMap[a.id];
      const pb = progressMap[b.id];
      if (pa.nextReviewAt !== pb.nextReviewAt) {
        return pa.nextReviewAt - pb.nextReviewAt;
      }
      if (pa.streak !== pb.streak) {
        return pa.streak - pb.streak;
      }
      if (a.year !== b.year) return b.year - a.year;
      return a.number - b.number;
    });
}
