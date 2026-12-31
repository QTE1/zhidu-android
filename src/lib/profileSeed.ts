import type { AppState, LearnerWeakPoint } from '../types/storage';

const SEED_KEY = 'zhidu.profileSeeded.v34';

/** 3.4 首次启动时预填的薄弱点，可在「我的画像」里改。 */
export function defaultWeakPoints(now = Date.now()): LearnerWeakPoint[] {
  return [
    {
      id: 'seed-math-ode',
      subject: 'math',
      moduleId: 'math_ode',
      routineId: 'math_ode_first',
      topic: '常微分方程',
      rootCause: '题型识别和通解结构不熟，看到方程不知道该用哪一类解法。',
      severity: 'high',
      updatedAt: now,
    },
    {
      id: 'seed-math-quadric',
      subject: 'math',
      moduleId: 'math_vector',
      routineId: 'math_vec_geom',
      topic: '二次曲面识别',
      rootCause: '给方程判断柱面、锥面、抛物面等容易混，判别口诀没形成条件反射。',
      severity: 'high',
      updatedAt: now,
    },
    {
      id: 'seed-eng-writing',
      subject: 'eng',
      moduleId: 'eng_writing',
      topic: '英语作文',
      rootCause: '三段式结构不稳，高分表达和话题素材储备不足。',
      severity: 'medium',
      updatedAt: now,
    },
    {
      id: 'seed-eng-error',
      subject: 'eng',
      moduleId: 'eng_error',
      topic: '短文改错',
      rootCause: '8 大套路识别不准，找得到错处但改不完整。',
      severity: 'medium',
      updatedAt: now,
    },
    {
      id: 'seed-eng-cloze',
      subject: 'eng',
      moduleId: 'eng_cloze',
      topic: '完形填空',
      rootCause: '上下文复现词和逻辑衔接把握不稳。',
      severity: 'medium',
      updatedAt: now,
    },
  ];
}

function alreadySeeded(): boolean {
  try {
    return localStorage.getItem(SEED_KEY) === '1';
  } catch {
    return false;
  }
}

function markSeeded(): void {
  try {
    localStorage.setItem(SEED_KEY, '1');
  } catch {
    // Without storage the seed simply repeats next launch; harmless.
  }
}

/**
 * Adds the default weak points once. Existing entries win, so a profile the
 * user already curated is never overwritten or duplicated.
 */
export function seedLearnerProfile(state: AppState, now = Date.now()): AppState {
  if (alreadySeeded()) return state;
  markSeeded();
  const memory = state.learnerMemory;
  const existing = memory?.weakPoints ?? [];
  const have = new Set(existing.map((w) => `${w.subject}::${w.topic.trim().toLowerCase()}`));
  const added = defaultWeakPoints(now).filter(
    (w) => !have.has(`${w.subject}::${w.topic.trim().toLowerCase()}`)
  );
  if (!added.length) return state;
  return {
    ...state,
    learnerMemory: {
      ...(memory ?? {
        habits: [],
        strengths: [],
        teachingStyle: '',
        recentInsights: [],
        recommendedFocus: {},
        updatedAt: 0,
      }),
      weakPoints: [...added, ...existing],
      updatedAt: now,
    },
  };
}
