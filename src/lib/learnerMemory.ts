import {questionSource} from './questionSource'
import {parseModelJson} from './modelJson'
import {explanationFor} from './solutionNotes'
import type { Question, QuestionType, Subject } from '../types/question';
import type {
  AdaptiveRecommendation,
  AppState,
  AttemptRecord,
  ErrorTrend,
  LearnerErrorType,
  LearnerProfileMemory,
  LearnerStateNote,
  LearnerWeakPoint,
  StudyEnergy,
  StudyPace,
} from '../types/storage';
import { createEmptyLearnerMemory } from './storage';
import { canRecommend, getModulesForSubject } from './roiEngine';
import { dateKey, keyOf, objective, rankFocus, topic, type Measures } from './coach';

export interface RecentPracticeEntry {
  question: Question;
  attempt: AttemptRecord;
  notes: string[];
}

export interface RecentPracticeBundle {
  subject: Subject;
  entries: RecentPracticeEntry[];
  wrongCount: number;
  halfCount: number;
  masteredCount: number;
  summaryLine: string;
  promptText: string;
}

export interface LearnerMemoryPatch {
  weakPoints?: Array<{
    topic: string;
    moduleId?: string;
    routineId?: string;
    rootCause: string;
    evidence?: string;
    severity?: 'high' | 'medium' | 'improving';
  }>;
  habits?: string[];
  strengths?: string[];
  teachingStyle?: string;
  summary?: string;
  stateNote?: string;
  recommendedFocus?: {
    moduleIds?: string[];
    routineIds?: string[];
    questionTypes?: string[];
    difficulty?: 'foundation' | 'standard' | 'challenge';
    rationale?: string;
  };
}

export interface AdaptiveDrillResult {
  questions: Question[];
  rationale: string;
  matchedTopics: string[];
  difficulty: 'foundation' | 'standard' | 'challenge';
}

export function getSubjectModuleCatalogText(subject: Subject): string {
  return getModulesForSubject(subject)
    .map((m) => `${m.id}(${m.name.split('（')[0]})`)
    .join('、');
}

export function buildRecentPracticeBundle(
  subject: Subject,
  bank: Question[],
  state: AppState,
  options?: { limit?: number; specificAttemptIds?: string[] }
): RecentPracticeBundle {
  const limit = options?.limit ?? 8;
  const byId = new Map(bank.map((q) => [q.id, q]));
  const allSubjectAttempts = (state.attemptHistory ?? []).filter(
    (a) => a.subject === subject
  );

  const sourceAttempts = options?.specificAttemptIds?.length
    ? allSubjectAttempts.filter((a) => options.specificAttemptIds!.includes(a.id))
    : allSubjectAttempts;

  // Deduplicate by questionId (keeping most recent attempt per question)
  const seen = new Set<string>();
  const deduped: RecentPracticeEntry[] = [];
  for (const attempt of sourceAttempts) {
    if (seen.has(attempt.questionId)) continue;
    const question = byId.get(attempt.questionId);
    if (!question || (attempt.expectedAnswer && attempt.expectedAnswer !== question.answer)) continue;
    seen.add(attempt.questionId);
    deduped.push({
      question,
      attempt,
      notes: state.progressMap[attempt.questionId]?.notes ?? [],
    });
    if (!options?.specificAttemptIds?.length && deduped.length >= Math.max(limit * 2, 14)) break;
  }

  // Check written reasoning first, including right answers reached by a faulty method.
  const priority=({attempt}:RecentPracticeEntry)=>(attempt.thought||attempt.reflection?2:0)+(attempt.tier==='mastered'?0:1)
  const picked=deduped.sort((a,b)=>priority(b)-priority(a)).slice(0,limit)

  const wrongCount = picked.filter((e) => e.attempt.tier === 'forgot').length;
  const halfCount = picked.filter((e) => e.attempt.tier === 'half').length;
  const masteredCount = picked.filter((e) => e.attempt.tier === 'mastered').length;

  const subLabel = subject === 'math' ? '高等数学' : '公共英语';
  const weakCount = wrongCount + halfCount;
  const summaryLine =
    picked.length === 0
      ? `暂无${subLabel}作答记录`
      : `最近 ${picked.length} 题（${subLabel} · 掌握 ${masteredCount} · 待攻克 ${weakCount}）`;

  const lines: string[] = [
    `【刚提交复盘的近期作答清单｜${summaryLine}】`,
  ];

  picked.forEach((entry, idx) => {
    const q = entry.question;
    const status =
      entry.attempt.tier === 'mastered'
        ? '已掌握'
        : entry.attempt.tier === 'half'
          ? '半对/算错'
          : '答错/不会';
    const stemPreview = q.stem.replace(/\s+/g, ' ').trim().slice(0, 140);
    const ansPreview = entry.attempt.userAnswer
      ? `我的作答：${entry.attempt.userAnswer.slice(0,90)}`
      : '自评作答';
    const thoughtText=explanationFor(entry.attempt,entry.attempt.thought&&entry.attempt.reflection?120:230)
    const noteText = entry.notes.length ? `｜学生自记踩坑：${entry.notes.join('；').slice(0,80)}` : '';
    lines.push(
      `${idx + 1}. [${status}] ${questionSource(q,true)}第${q.number}题 · ${q.moduleId}(${q.moduleName}) · ${topic(q)} · 题型:${q.questionType}` +
        `\n   题干：${stemPreview}` +
        `\n   ${ansPreview}｜参考答案：${q.answer.slice(0, 80)}${noteText}\n   ${thoughtText}`
    );
  });

  return {
    subject,
    entries: picked,
    wrongCount,
    halfCount,
    masteredCount,
    summaryLine,
    promptText: picked.length > 0 ? lines.join('\n') : '',
  };
}

const TYPE_LABEL: Record<QuestionType, string> = {
  choice: '选择题',
  fill: '填空题',
  calc: '计算题',
  app: '应用题',
  proof: '证明题',
  reading: '阅读理解',
  tf: '阅读判断',
  cloze: '完形填空',
  trans_choice: '英译汉选择',
  banked_cloze: '选词填空（十选五）',
  trans_ce: '汉译英翻译',
  error_corr: '短文改错',
  writing: '英语作文',
  vocab_grammar: '词汇与语法',
};

const SIGNAL_WINDOW_DAYS = 120;
const SIGNAL_MAX_ATTEMPTS = 80;
const dayMs = 86400000;

export interface LearnerSignals {
  state: LearnerStateNote;
  errorTypes: LearnerErrorType[];
}

const mean = (values: number[]) =>
  values.reduce((sum, v) => sum + v, 0) / Math.max(1, values.length);

/**
 * Rebuilds the study-state and error-prone question-type picture from the local
 * attempt history. Everything here is counted from real answers, so it stays true
 * even when the model is offline or wrong.
 */
export function refreshLearnerSignals(
  state: AppState,
  metrics: Measures,
  energy: StudyEnergy,
  memory?: LearnerProfileMemory,
  now = Date.now()
): LearnerSignals {
  const since = now - SIGNAL_WINDOW_DAYS * dayMs;
  const recent = [...(state.attemptHistory ?? [])]
    .filter((a) => a.answeredAt >= since)
    .sort((a, b) => b.answeredAt - a.answeredAt)
    .slice(0, SIGNAL_MAX_ATTEMPTS);

  const groups = new Map<string, { subject: Subject; type: QuestionType; rows: AttemptRecord[] }>();
  for (const attempt of recent) {
    const id = attempt.subject + '::' + attempt.questionType;
    const group = groups.get(id) ?? { subject: attempt.subject, type: attempt.questionType, rows: [] };
    group.rows.push(attempt);
    groups.set(id, group);
  }

  const errorTypes: LearnerErrorType[] = [];
  for (const group of groups.values()) {
    const attempts = group.rows.length;
    const misses = group.rows.filter((a) => a.tier !== 'mastered').length;
    if (attempts < 2 || misses < 1) continue;
    const rate = misses / attempts;
    if (rate < 0.25) continue;
    const half = Math.floor(attempts / 2);
    const newer = group.rows.slice(0, half).filter((a) => a.tier !== 'mastered').length / Math.max(1, half);
    const older = group.rows.slice(half).filter((a) => a.tier !== 'mastered').length / Math.max(1, attempts - half);
    const trend: ErrorTrend = newer - older > 0.2 ? 'worse' : older - newer > 0.2 ? 'better' : 'steady';
    errorTypes.push({
      subject: group.subject,
      questionType: group.type,
      label: TYPE_LABEL[group.type] ?? group.type,
      attempts,
      misses,
      rate,
      trend,
      lastMissAt: group.rows.find((a) => a.tier !== 'mastered')?.answeredAt ?? 0,
      updatedAt: now,
    });
  }
  errorTypes.sort(
    (a, b) =>
      b.rate * Math.min(b.attempts, 8) - a.rate * Math.min(a.attempts, 8) ||
      b.lastMissAt - a.lastMissAt
  );

  const last20 = recent.slice(0, 20);
  const independent = (a: AttemptRecord) =>
    a.tier === 'mastered' && !metrics[a.id]?.guess && !metrics[a.id]?.assisted;
  const accuracy = last20.length ? last20.filter(independent).length / last20.length : undefined;
  const timed = last20
    .map((a) => metrics[a.id]?.seconds)
    .filter((s): s is number => typeof s === 'number' && s > 0);
  const avgSeconds = timed.length ? Math.round(mean(timed)) : undefined;
  let pace: StudyPace = '正常';
  if (timed.length >= 6) {
    const half = Math.floor(timed.length / 2);
    const newer = mean(timed.slice(0, half));
    const older = mean(timed.slice(half));
    if (older > 0) {
      if (newer <= older * 0.8) pace = '偏快';
      else if (newer >= older * 1.25) pace = '偏慢';
    }
  }

  const days = new Set(recent.map((a) => dateKey(a.answeredAt)));
  let streakDays = 0;
  for (let d = 0; d < 365; d++) {
    if (days.has(dateKey(now - d * dayMs))) streakDays += 1;
    else if (d > 0) break;
  }

  const parts: string[] = [];
  if (last20.length) parts.push(`最近 ${last20.length} 题独立正确率 ${Math.round((accuracy ?? 0) * 100)}%`);
  if (avgSeconds) parts.push(`平均每题 ${avgSeconds} 秒，节奏${pace}`);
  parts.push(streakDays > 0 ? `连续学习 ${streakDays} 天` : '今天还没开始做题');
  const summary = parts.join('，') + '。';

  return {
    state: {
      energy,
      pace,
      avgSeconds,
      accuracy,
      recentCount: last20.length,
      streakDays,
      lastStudiedAt: recent[0]?.answeredAt ?? 0,
      summary,
      note: memory?.state?.note,
      noteAt: memory?.state?.noteAt,
      updatedAt: now,
    },
    errorTypes: errorTypes.slice(0, 8),
  };
}

// Timestamps change on every run, so they are left out when deciding whether the
// picture actually moved and is worth writing back.
export function sameLearnerSignals(
  memory: LearnerProfileMemory | undefined,
  signals: LearnerSignals
): boolean {
  const strip = (value: unknown) =>
    JSON.stringify(value, (key, val) => (key === 'updatedAt' || key === 'noteAt' ? undefined : val));
  return (
    strip(memory?.state ?? null) === strip(signals.state) &&
    strip(memory?.errorTypes ?? null) === strip(signals.errorTypes)
  );
}

export function formatLearnerMemoryForPrompt(
  memory: LearnerProfileMemory | undefined,
  subject: Subject
): string {
  const m = memory ?? createEmptyLearnerMemory();
  const subWeak = m.weakPoints.filter((w) => w.subject === subject);
  const focus = m.recommendedFocus?.[subject];
  const subInsights = m.recentInsights
    .filter((i) => i.subject === subject)
    .slice(0, 4);

  const parts: string[] = [];
  if (subWeak.length > 0) {
    parts.push(
      '已确认薄弱点：' +
        subWeak
          .slice(0, 6)
          .map(
            (w) =>
              `${w.topic}(${w.moduleId || '通用'}，程度:${w.severity === 'high' ? '重点攻克' : w.severity === 'improving' ? '进步中' : '需巩固'})→根因:${w.rootCause}`
          )
          .join('；')
    );
  }
  if (m.habits.length > 0) {
    parts.push('常见做题习惯/易踩坑：' + m.habits.slice(0, 6).join('；'));
  }
  if (m.strengths.length > 0) {
    parts.push('已掌握优势：' + m.strengths.slice(0, 5).join('；'));
  }
  if (m.teachingStyle) {
    parts.push('最适配的讲解方式：' + m.teachingStyle);
  }
  if (m.state) {
    parts.push(
      '当前学习状态：' + m.state.summary + (m.state.note ? '（老师补充：' + m.state.note + '）' : '')
    );
  }
  const subErrors = (m.errorTypes ?? []).filter((e) => e.subject === subject).slice(0, 5);
  if (subErrors.length > 0) {
    parts.push(
      '易错题型：' +
        subErrors
          .map(
            (e) =>
              `${e.label}(近${e.attempts}题失${e.misses}，${Math.round(e.rate * 100)}%，${
                e.trend === 'worse' ? '在变差' : e.trend === 'better' ? '在好转' : '持平'
              })`
          )
          .join('；')
    );
  }
  if (focus && (focus.rationale || focus.moduleIds.length > 0)) {
    parts.push(
      `上次建议下轮重点：模块[${focus.moduleIds.join(',')}] 难度[${focus.difficulty}] ${focus.rationale}`
    );
  }
  if (subInsights.length > 0) {
    parts.push(
      '近期老师复盘记录：' + subInsights.map((x) => x.summary).join('；')
    );
  }
  return parts.join('\n');
}

/**
 * Extracts and cleanly strips the hidden [[MEMORY_UPDATE:{...}]] block from an AI reply.
 * Ensures raw machine JSON is never displayed in the visible chat transcript.
 */
export function extractMemoryPatchFromReply(rawReply: string): {
  cleanText: string;
  patch: LearnerMemoryPatch | null;
} {
  const tagRegex =
    /(?:```(?:json)?\s*)?\[\[MEMORY_UPDATE:([\s\S]*?)\]\](?:\s*```)?/i;
  const match = rawReply.match(tagRegex);
  if (!match) {
    return { cleanText: rawReply.split(/\[\[MEMORY_UPDATE:/i)[0].trim(), patch: null };
  }

  const cleanText = rawReply.replace(tagRegex, '').trim();
  try {
    const jsonStr = match[1].trim();
    const parsed = parseModelJson(jsonStr) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { cleanText, patch: null };
    }
    const patch: LearnerMemoryPatch = {};

    if (Array.isArray(parsed.weakPoints)) {
      const list = parsed.weakPoints
        .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
        .filter(
          (x) =>
            typeof x.topic === 'string' &&
            x.topic.trim().length > 0 &&
            typeof x.rootCause === 'string' &&
            x.rootCause.trim().length > 0
        )
        .map((x) => ({
          topic: (x.topic as string).trim().slice(0, 48),
          moduleId: typeof x.moduleId === 'string' ? x.moduleId.trim() : undefined,
          routineId: typeof x.routineId === 'string' ? x.routineId.trim() : undefined,
          rootCause: (x.rootCause as string).trim().slice(0, 140),
          evidence: typeof x.evidence === 'string' ? x.evidence.trim().slice(0, 120) : undefined,
          severity:
            x.severity === 'high' || x.severity === 'medium' || x.severity === 'improving'
              ? (x.severity as 'high' | 'medium' | 'improving')
              : 'medium',
        }));
      if (list.length > 0) patch.weakPoints = list;
    }

    if (Array.isArray(parsed.habits)) {
      const list = parsed.habits
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map((s) => s.trim().slice(0, 80));
      if (list.length > 0) patch.habits = list;
    }

    if (Array.isArray(parsed.strengths)) {
      const list = parsed.strengths
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map((s) => s.trim().slice(0, 80));
      if (list.length > 0) patch.strengths = list;
    }

    if (typeof parsed.teachingStyle === 'string' && parsed.teachingStyle.trim()) {
      patch.teachingStyle = parsed.teachingStyle.trim().slice(0, 140);
    }

    if (typeof parsed.summary === 'string' && parsed.summary.trim()) {
      patch.summary = parsed.summary.trim().slice(0, 160);
    }

    if (typeof parsed.stateNote === 'string' && parsed.stateNote.trim()) {
      patch.stateNote = parsed.stateNote.trim().slice(0, 140);
    }

    if (
      parsed.recommendedFocus &&
      typeof parsed.recommendedFocus === 'object' &&
      !Array.isArray(parsed.recommendedFocus)
    ) {
      const rf = parsed.recommendedFocus as Record<string, unknown>;
      patch.recommendedFocus = {
        moduleIds: Array.isArray(rf.moduleIds)
          ? rf.moduleIds.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
          : [],
        routineIds: Array.isArray(rf.routineIds)
          ? rf.routineIds.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
          : [],
        questionTypes: Array.isArray(rf.questionTypes)
          ? rf.questionTypes.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
          : [],
        difficulty:
          rf.difficulty === 'foundation' ||
          rf.difficulty === 'standard' ||
          rf.difficulty === 'challenge'
            ? rf.difficulty
            : 'standard',
        rationale:
          typeof rf.rationale === 'string' ? rf.rationale.trim().slice(0, 160) : '',
      };
    }

    const hasContent = Boolean(
      patch.weakPoints?.length ||
        patch.habits?.length ||
        patch.strengths?.length ||
        patch.teachingStyle ||
        patch.summary ||
        patch.stateNote ||
        patch.recommendedFocus
    );
    return { cleanText, patch: hasContent ? patch : null };
  } catch {
    return { cleanText, patch: null };
  }
}

export function applyMemoryPatch(
  current: LearnerProfileMemory | undefined,
  patch: LearnerMemoryPatch,
  subject: Subject,
  now = Date.now()
): { next: LearnerProfileMemory; addedCount: number } {
  const base = current ?? createEmptyLearnerMemory();
  const validModuleIds = new Set(getModulesForSubject(subject).map((m) => m.id));
  const fallbackMod = getModulesForSubject(subject)[0]?.id ?? '';
  let addedCount = 0;

  const wpMap = new Map<string, LearnerWeakPoint>(
    base.weakPoints.map((w) => [`${w.subject}::${w.topic.trim().toLowerCase()}`, w])
  );

  for (const incoming of patch.weakPoints ?? []) {
    const key = `${subject}::${incoming.topic.trim().toLowerCase()}`;
    const existing = wpMap.get(key);
    const resolvedMod =
      incoming.moduleId && validModuleIds.has(incoming.moduleId)
        ? incoming.moduleId
        : existing?.moduleId || fallbackMod;
    wpMap.set(key, {
      id: existing?.id ?? `wp_${now}_${Math.random().toString(36).slice(2, 6)}`,
      subject,
      moduleId: resolvedMod,
      routineId: incoming.routineId || existing?.routineId,
      topic: incoming.topic.trim(),
      rootCause: incoming.rootCause.trim(),
      evidence: incoming.evidence || existing?.evidence,
      severity: incoming.severity ?? existing?.severity ?? 'medium',
      updatedAt: now,
    });
    addedCount += 1;
  }

  const nextHabits = [...base.habits];
  for (const h of patch.habits ?? []) {
    if (!nextHabits.includes(h)) {
      nextHabits.unshift(h);
      addedCount += 1;
    }
  }

  const nextStrengths = [...base.strengths];
  for (const s of patch.strengths ?? []) {
    if (!nextStrengths.includes(s)) {
      nextStrengths.unshift(s);
      addedCount += 1;
    }
  }

  const nextInsights = [...base.recentInsights];
  if (patch.summary) {
    nextInsights.unshift({
      id: `ins_${now}_${Math.random().toString(36).slice(2, 6)}`,
      subject,
      summary: patch.summary,
      createdAt: now,
    });
    addedCount += 1;
  }

  const nextFocus: Partial<Record<Subject, AdaptiveRecommendation>> = {
    ...(base.recommendedFocus ?? {}),
  };
  if (patch.recommendedFocus) {
    const cleanedMods = (patch.recommendedFocus.moduleIds ?? []).filter((id) =>
      validModuleIds.has(id)
    );
    nextFocus[subject] = {
      subject,
      moduleIds: cleanedMods,
      routineIds: patch.recommendedFocus.routineIds ?? [],
      questionTypes: patch.recommendedFocus.questionTypes ?? [],
      difficulty: patch.recommendedFocus.difficulty ?? 'standard',
      rationale: patch.recommendedFocus.rationale ?? '',
      updatedAt: now,
    };
    addedCount += 1;
  }

  const nextTeachingStyle = patch.teachingStyle || base.teachingStyle;
  if (patch.teachingStyle && patch.teachingStyle !== base.teachingStyle) {
    addedCount += 1;
  }

  // The counted picture comes from local answers, so a model patch may only add
  // its own one-line remark on top of it.
  let nextState = base.state;
  if (patch.stateNote) {
    nextState = {
      energy: base.state?.energy ?? '正常',
      pace: base.state?.pace ?? '正常',
      avgSeconds: base.state?.avgSeconds,
      accuracy: base.state?.accuracy,
      recentCount: base.state?.recentCount ?? 0,
      streakDays: base.state?.streakDays ?? 0,
      lastStudiedAt: base.state?.lastStudiedAt ?? 0,
      summary: base.state?.summary ?? '',
      note: patch.stateNote,
      noteAt: now,
      updatedAt: now,
    };
    addedCount += 1;
  }

  return {
    next: {
      weakPoints: Array.from(wpMap.values())
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 24),
      habits: nextHabits.slice(0, 14),
      strengths: nextStrengths.slice(0, 14),
      teachingStyle: nextTeachingStyle,
      recentInsights: nextInsights.slice(0, 16),
      recommendedFocus: nextFocus,
      state: nextState,
      errorTypes: base.errorTypes,
      updatedAt: now,
    },
    addedCount,
  };
}

/**
 * Selects the most adapted real Henan ZSB questions directly from the verified bank
 * based on AI-diagnosed LearnerProfileMemory + recent mistake history.
 */
export function buildAdaptiveDrillSet(
  subject: Subject,
  bank: Question[],
  state: AppState,
  memory: LearnerProfileMemory | undefined,
  count = 6,
  now = Date.now()
): AdaptiveDrillResult {
  const m = memory ?? createEmptyLearnerMemory();
  const focus = m.recommendedFocus?.[subject];
  const subWeak = m.weakPoints.filter(
    (w) => w.subject === subject && w.severity !== 'improving'
  );
  const improvingWeak = m.weakPoints.filter(
    (w) => w.subject === subject && w.severity === 'improving'
  );

  // Also infer weak modules from actual recent mistakes when AI memory is fresh
  const recentMissedMods = new Set<string>();
  const recentMissedRoutines = new Set<string>();
  const byId = new Map(bank.map((q) => [q.id, q]));
  for (const a of (state.attemptHistory ?? []).filter((x) => x.subject === subject).slice(0, 20)) {
    if (a.tier !== 'mastered') {
      recentMissedMods.add(a.moduleId);
      const q = byId.get(a.questionId);
      if (q?.routineId) recentMissedRoutines.add(q.routineId);
    }
  }

  const targetModules = new Set<string>([
    ...(focus?.moduleIds ?? []),
    ...subWeak.map((w) => w.moduleId).filter(Boolean),
    ...recentMissedMods,
  ]);
  const targetRoutines = new Set<string>([
    ...(focus?.routineIds ?? []),
    ...subWeak.map((w) => w.routineId ?? '').filter(Boolean),
    ...recentMissedRoutines,
  ]);
  // Topics that are wrong, half known or easily confused also belong in the drill.
  const kinds = new Map(rankFocus(subject, bank, state, {}, now).map((f) => [f.key, f.kind]));
  for (const q of bank) {
    if (q.subject !== subject) continue;
    const kind = kinds.get(keyOf(q));
    if (kind === 'wrong' || kind === 'half' || kind === 'confusable') {
      targetModules.add(q.moduleId);
      if (q.routineId) targetRoutines.add(q.routineId);
    }
  }
  const targetTypes = new Set<string>(focus?.questionTypes ?? []);
  const difficulty = focus?.difficulty ?? 'standard';
  const weakKeywords = subWeak
    .flatMap((w) => [w.topic, w.rootCause])
    .map((s) => s.toLowerCase())
    .filter((s) => s.length >= 2);

  const pool = bank.filter(
    (q) =>
      q.subject === subject &&
      canRecommend(q) &&
      q.moduleId !== 'eng_legacy_grammar' &&
      q.questionType !== 'banked_cloze'
  );

  const today = dateKey(now);
  const picked: Question[] = [];
  const routineCounts = new Map<string, number>();

  const scoreCandidate = (q: Question): number => {
    const p = state.progressMap[q.id];
    let s = 0;

    if (q.routineId && targetRoutines.has(q.routineId)) s += 55;
    if (targetModules.has(q.moduleId)) s += 36;
    if (improvingWeak.some((w) => w.moduleId === q.moduleId)) s += 14;
    if (targetTypes.has(q.questionType)) s += 22;

    // Keyword match against topic/analysis for precision targeting
    const hay = `${topic(q)} ${q.moduleName} ${q.cheatTip}`.toLowerCase();
    for (const kw of weakKeywords) {
      if (kw.length >= 2 && hay.includes(kw.slice(0, 6))) {
        s += 12;
        break;
      }
    }

    // Difficulty shaping
    if (difficulty === 'foundation') {
      if (objective(q)) s += 18;
      if (q.roiTier === 'T0') s += 14;
      if (q.roiTier === 'T3' || q.questionType === 'proof') s -= 28;
    } else if (difficulty === 'challenge') {
      if (['fill', 'calc', 'app', 'error_corr', 'trans_ce'].includes(q.questionType)) s += 18;
      if (q.roiTier === 'T1' || q.roiTier === 'T2') s += 10;
    } else {
      if (q.roiTier === 'T0' || q.roiTier === 'T1') s += 10;
    }

    // Freshness & spaced-repetition priority
    if (!p) s += 16;
    else if (p.inKillPool && p.nextReviewAt <= now) s += 26;
    else if (p.inKillPool) s += 10;
    else if (p.mastery === 1) s -= 48;

    // Strongly deprioritize questions already attempted today
    if (p && dateKey(p.lastAnsweredAt) === today) s -= 65;

    // Prefer newer real exam papers (2021-2026)
    if (q.year >= 2021) s += 6;

    // Encourage topic spread inside the batch
    const rep = routineCounts.get(keyOf(q)) ?? 0;
    s -= rep * 20;

    return s;
  };

  while (picked.length < count && picked.length < pool.length) {
    let best: Question | undefined;
    let bestScore = -Infinity;
    for (const q of pool) {
      if (picked.includes(q)) continue;
      const sc = scoreCandidate(q);
      if (sc > bestScore) {
        bestScore = sc;
        best = q;
      }
    }
    if (!best) break;
    picked.push(best);
    const k = keyOf(best);
    routineCounts.set(k, (routineCounts.get(k) ?? 0) + 1);
  }

  const matchedTopics = [...new Set(picked.map((q) => topic(q)))].slice(0, 4);
  const rationale =
    focus?.rationale ||
    (subWeak.length > 0
      ? `基于你已记录的薄弱点（${subWeak.slice(0, 2).map((w) => w.topic).join('、')}），为你匹配 ${picked.length} 道适配真题。`
      : `结合近期错题记录，为你定向编排 ${picked.length} 道高适配真题。`);

  return {
    questions: picked,
    rationale,
    matchedTopics,
    difficulty,
  };
}

const VALID_MATH_TYPES = new Set<QuestionType>(['choice', 'fill', 'calc', 'app', 'proof']);
const VALID_ENG_TYPES = new Set<QuestionType>([
  'vocab_grammar',
  'trans_choice',
  'error_corr',
  'trans_ce',
  'reading',
  'tf',
]);

/**
 * Safely parses & validates AI-generated custom variant questions into full interactive Question objects.
 */
export function parseGeneratedAdaptiveQuestions(
  rawText: string,
  subject: Subject,
  now = Date.now()
): Question[] {
  const jsonMatch = rawText.match(/\[[\s\S]*\]/) || rawText.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    throw new Error('模型未返回有效题组 JSON，请重试一次。');
  }
  const parsed = parseModelJson(jsonMatch[0]) as unknown;
  const arr = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).questions)
      ? ((parsed as Record<string, unknown>).questions as unknown[])
      : [];

  const modules = getModulesForSubject(subject);
  const modMap = new Map(modules.map((m) => [m.id, m]));
  const defaultMod = modules[0];

  const out: Question[] = [];
  arr.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    const stem = typeof obj.stem === 'string' ? obj.stem.trim() : '';
    const answer = typeof obj.answer === 'string' ? obj.answer.trim() : '';
    const analysis = typeof obj.analysis === 'string' ? obj.analysis.trim() : '';
    if (!stem || !answer) return;

    const rawType = typeof obj.questionType === 'string' ? (obj.questionType.trim() as QuestionType) : undefined;
    const validSet = subject === 'math' ? VALID_MATH_TYPES : VALID_ENG_TYPES;
    let qType: QuestionType =
      rawType && validSet.has(rawType)
        ? rawType
        : subject === 'math'
          ? 'choice'
          : 'vocab_grammar';

    let options: string[] = [];
    if (Array.isArray(obj.options)) {
      options = obj.options
        .filter((o): o is string => typeof o === 'string' && o.trim().length > 0)
        .map((o, i) => {
          const clean = o.trim();
          const prefix = `${String.fromCharCode(65 + i)}. `;
          return /^[A-D][.、\s]/i.test(clean) ? clean : `${prefix}${clean}`;
        })
        .slice(0, 4);
    }

    const isObjType = qType === 'choice' || qType === 'vocab_grammar' || qType === 'trans_choice';
    let normalizedAnswer = answer;
    if (isObjType) {
      if (options.length < 2) {
        qType = subject === 'math' ? 'fill' : 'trans_ce';
        options = [];
      } else {
        const letter = answer.toUpperCase().match(/[A-D]/)?.[0];
        normalizedAnswer = letter ?? 'A';
      }
    }

    const modId =
      typeof obj.moduleId === 'string' && modMap.has(obj.moduleId.trim())
        ? obj.moduleId.trim()
        : defaultMod.id;
    const modInfo = modMap.get(modId) ?? defaultMod;
    const targetReason =
      typeof obj.targetReason === 'string' && obj.targetReason.trim()
        ? obj.targetReason.trim()
        : '针对你当前薄弱点定向定制';
    const rawTip = typeof obj.cheatTip === 'string' ? obj.cheatTip.trim() : '';

    out.push({
      id: `ai_drill_${now}_${idx + 1}`,
      subject,
      year: 2027,
      number: idx + 1,
      questionType: qType,
      moduleId: modInfo.id,
      moduleName: modInfo.name.split('（')[0],
      roiTier: modInfo.roiTier,
      score: qType === 'calc' || qType === 'app' ? 6 : 2,
      passage: typeof obj.passage === 'string' ? obj.passage.trim() : '',
      stem,
      options,
      answer: normalizedAnswer,
      analysis: analysis || `参考答案：${normalizedAnswer}`,
      cheatTip: rawTip
        ? `🎯 专属定制（${targetReason}）：${rawTip}`
        : `🎯 专属定制理由：${targetReason}`,
      hasVerifiedAnswer: true,
    });
  });

  if (out.length === 0) {
    throw new Error('未能解析出可作答的定制题目，请重试。');
  }
  return out;
}
