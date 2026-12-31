import { describe, expect, it } from 'vitest';
import mathQuestionsRaw from '../../src/data/math_questions.json';
import type { Question } from '../../src/types/question';
import type { AttemptRecord, GrowthReflectionAnalysis, GrowthStage } from '../../src/types/storage';
import { createDefaultAppState, validateAppState } from '../../src/lib/storage';
import { mergeStudyState } from '../../src/lib/transfer';
import { keyOf } from '../../src/lib/coach';
import { canRecommend } from '../../src/lib/roiEngine';
import {
  applyDepthResult,
  applyReflectionResult,
  applyStageResults,
  computeDepthResult,
  depthLabel,
  evaluateStageForType,
  formatStageAttempts,
  growthContextForPrompt,
  localReflectionFallback,
  markGrowthMessagesRead,
  parseReflectionAnalysis,
  pickNextType,
  pickQuestionsForType,
  stageIdFor,
} from '../../src/lib/growthCoach';

const MATH = mathQuestionsRaw as Question[];
const NOW = 1766290000000;
const LAUNCHABLE = MATH.filter((q) => canRecommend(q));
const BASE = LAUNCHABLE.find((q) => q.questionType === 'choice')!;
const KEY = keyOf(BASE);

function attempt(
  q: Question,
  index: number,
  tier: AttemptRecord['tier'] = 'mastered',
  answeredAt = NOW - index * 1000
): AttemptRecord {
  return {
    id: `growth-test-attempt-${index}-${q.id}`,
    questionId: q.id,
    subject: q.subject,
    year: q.year,
    number: q.number,
    moduleId: q.moduleId,
    moduleName: q.moduleName,
    questionType: q.questionType,
    tier,
    userAnswer: q.answer,
    expectedAnswer: q.answer,
    knowledgePoints: [],
    answeredAt,
    mode: 'normal',
  };
}

function passedState() {
  const attempts = [0, 1, 2, 3].map((i) => attempt(BASE, i));
  attempts.push(attempt(BASE, 4, 'forgot', NOW - 40000));
  const state = { ...createDefaultAppState(), attemptHistory: attempts };
  const result = evaluateStageForType('math', KEY, MATH, LAUNCHABLE, state, {}, NOW);
  if (!result) throw new Error('missing evaluation');
  return { before: state, result, ...applyStageResults(state, [result], NOW) };
}

describe('3.11.0 阶段成长教练', () => {
  it('最近 5 题里 ≥4 题独立正确且最近 3 题连续独立正确才算过关', () => {
    const attempts = [0, 1, 2, 3].map((i) => attempt(BASE, i));
    attempts.push(attempt(BASE, 4, 'forgot', NOW - 40000));
    const passed = evaluateStageForType('math', KEY, MATH, LAUNCHABLE, { ...createDefaultAppState(), attemptHistory: attempts }, {}, NOW);
    expect(passed?.passed).toBe(true);
    expect(passed?.stage.independentCount).toBe(4);
    expect(passed?.stage.sampleCount).toBe(5);

    // 猜对不计入独立正确：4 题掌握里有 1 题标注 guess，只剩 3 题独立正确。
    const guessed = [0, 1, 2, 3].map((i) => attempt(BASE, i));
    guessed.push(attempt(BASE, 4, 'forgot', NOW - 40000));
    const guessMetrics = { [guessed[1].id]: { date: NOW, kind: 'daily' as const, seconds: 30, guess: true } };
    const notEnough = evaluateStageForType('math', KEY, MATH, LAUNCHABLE, { ...createDefaultAppState(), attemptHistory: guessed }, guessMetrics, NOW);
    expect(notEnough?.passed).toBe(false);
    expect(notEnough?.stage.independentCount).toBe(3);

    // 独立正确总数够，但最近 3 题中断了连续独立正确，也不能过关。
    const streakBroken = [0, 1, 2, 3].map((i) => attempt(BASE, i, i === 1 ? 'half' : 'mastered'));
    streakBroken.push(attempt(BASE, 4, 'mastered', NOW - 40000));
    const noStreak = evaluateStageForType('math', KEY, MATH, LAUNCHABLE, { ...createDefaultAppState(), attemptHistory: streakBroken }, {}, NOW);
    expect(noStreak?.passed).toBe(false);
    expect(noStreak?.stage.independentCount).toBe(4);
  });

  it('过关后生成未读主动消息并推荐下一类，不重复通过、不重复发消息', () => {
    const first = passedState();
    expect(first.changed).toBe(true);
    const growth = first.state.growthCoach!;
    const id = stageIdFor('math', KEY);
    const stage = growth.stages[id];
    expect(stage.status).toBe('ready');
    expect(first.result.newlyPassed).toBe(true);
    expect(stage.next?.key).not.toBe(KEY);
    expect(growth.messages).toHaveLength(1);
    expect(growth.messages[0].kind).toBe('stage_ready');
    expect(growth.messages[0].read).toBe(false);
    expect(growth.messages[0].text).toContain(stage.name);

    const again = evaluateStageForType('math', KEY, MATH, LAUNCHABLE, first.state, {}, NOW + 1000);
    expect(again?.newlyPassed).toBe(false);
    const second = applyStageResults(first.state, [again!], NOW + 1000);
    expect(second.changed).toBe(false);
    expect(second.state.growthCoach?.messages).toHaveLength(1);

    const next = pickNextType('math', KEY, LAUNCHABLE, first.state, {}, NOW);
    expect(next?.key).toBeTruthy();
    expect(next?.key).not.toBe(KEY);
  });

  it('下一类优先挑非稳的考点，且 pickQuestionsForType 只出同类型可用真题', () => {
    const next = pickNextType('math', KEY, LAUNCHABLE, createDefaultAppState(), {}, NOW);
    expect(next).toBeDefined();
    expect(next?.key).not.toBe(KEY);
    const qs = pickQuestionsForType(LAUNCHABLE, createDefaultAppState(), 'math', next!.key, 4);
    expect(qs.length).toBeGreaterThan(0);
    expect(qs.every((q) => keyOf(q) === next!.key)).toBe(true);
    expect(qs.every((q) => !q.id.startsWith('ai_'))).toBe(true);
    expect(new Set(qs.map((q) => q.id)).size).toBe(qs.length);
  });

  it('深挖检测按独立正确率给出三档等级并写入阶段状态，同一次练习不重复记', () => {
    const first = passedState();
    const id = stageIdFor('math', KEY);
    const d1 = attempt(BASE, 20);
    const d2 = attempt(BASE, 21);
    const state = { ...first.state, attemptHistory: [d1, d2, ...(first.state.attemptHistory ?? [])] };

    expect(computeDepthResult([d1.id, d2.id], state.attemptHistory!, {}, 1, NOW).level).toBe('transfer');
    const dForget = attempt(BASE, 23, 'forgot');
    const stateWithForget = {
      ...state,
      attemptHistory: [d1, dForget, ...(state.attemptHistory ?? [])],
    };
    expect(computeDepthResult([d1.id, dForget.id], stateWithForget.attemptHistory!, {}, 1, NOW).level).toBe('clear');
    expect(computeDepthResult([dForget.id, dForget.id], stateWithForget.attemptHistory!, {}, 1, NOW).level).toBe('basic');
    expect(depthLabel('transfer')).toBe('能迁移');
    expect(depthLabel('clear')).toBe('讲得清');
    expect(depthLabel('basic')).toBe('会套方法');

    const depth = applyDepthResult(state, id, [d1.id, d2.id], {}, 12345, NOW + 100);
    expect(depth.changed).toBe(true);
    expect(depth.state.growthCoach!.stages[id].depth?.level).toBe('transfer');
    expect(depth.state.growthCoach!.stages[id].depth?.correct).toBe(2);
    const depthMsg = depth.state.growthCoach!.messages.find((m) => m.kind === 'depth_done');
    expect(depthMsg?.read).toBe(false);
    expect(depthMsg?.text).toContain('能迁移');

    const duplicate = applyDepthResult(depth.state, id, [d1.id, d2.id], {}, 12345, NOW + 200);
    expect(duplicate.changed).toBe(false);
    expect(duplicate.state.growthCoach!.messages.filter((m) => m.kind === 'depth_done')).toHaveLength(1);

    // 1/2 正确应为「讲得清」：猜测或非掌握都不算独立正确。
    const d3 = attempt(BASE, 22, 'forgot');
    const mixedState = { ...first.state, attemptHistory: [d1, d3, ...(first.state.attemptHistory ?? [])] };
    const mixed = applyDepthResult(mixedState, id, [d1.id, d3.id], {}, 777, NOW + 300);
    expect(mixed.state.growthCoach!.stages[id].depth?.level).toBe('clear');
  });

  it('复盘分析支持 JSON 提取与本地兜底，提交后写入画像与阶段记录', () => {
    const parsed = parseReflectionAnalysis(
      '```json\n{"correct":["识别信号说对了"],"missing":["忘记检查定义域"],"wrong":[{"said":"直接求导","correction":"先判断连续性"}],"nextAction":"下一题先写定义域","personalized":"你上次就漏在定义域"}\n```'
    );
    expect(parsed.correct).toEqual(['识别信号说对了']);
    expect(parsed.missing).toEqual(['忘记检查定义域']);
    expect(parsed.wrong[0].said).toBe('直接求导');
    expect(parsed.source).toBe('ai');
    expect(() => parseReflectionAnalysis('没有 JSON')).toThrow();

    const first = passedState();
    const id = stageIdFor('math', KEY);
    const fallback = localReflectionFallback(first.state.growthCoach!.stages[id], '我的复盘');
    expect(fallback.source).toBe('local');

    const analysis: GrowthReflectionAnalysis = {
      correct: ['能说出识别信号'],
      missing: ['漏了先检查定义域这一步'],
      wrong: [{ said: '直接求导', correction: '先确认连续性再求导' }],
      nextAction: '下一道同类题先写定义域再动笔',
      personalized: '你最近总在第一步跳步，这道先慢下来',
      source: 'ai',
    };
    const saved = applyReflectionResult(first.state, id, '我先看题型，然后直接求导。', analysis, NOW + 500);
    expect(saved.changed).toBe(true);
    const stage = saved.state.growthCoach!.stages[id];
    expect(stage.status).toBe('reflected');
    expect(stage.reflection?.text).toBe('我先看题型，然后直接求导。');
    expect(stage.reflection?.analysis.missing).toEqual(['漏了先检查定义域这一步']);
    expect(saved.state.growthCoach!.messages.filter((m) => m.kind === 'reflection_done')).toHaveLength(1);
    expect(saved.state.learnerMemory!.recentInsights[0].summary).toContain(stage.name);
    expect(saved.state.learnerMemory!.weakPoints.some((w) => w.rootCause.includes('先确认连续性'))).toBe(true);
    expect(saved.state.learnerMemory!.weakPoints[0].evidence).toContain('复盘原话');

    const replaced = applyReflectionResult(saved.state, id, '更新后的复盘', analysis, NOW + 600);
    expect(replaced.state.growthCoach!.messages.filter((m) => m.kind === 'reflection_done')).toHaveLength(1);
  });

  it('阶段上下文进入老师提示词，提醒换类并对照复盘', () => {
    const first = passedState();
    const id = stageIdFor('math', KEY);
    const context = growthContextForPrompt(first.state.growthCoach, 'math');
    expect(context).toContain('【阶段成长记录】');
    expect(context).toContain(first.state.growthCoach!.stages[id].name);
    expect(context).toContain('下一类建议');
    expect(context).toContain('别让他一直刷同类');
    expect(growthContextForPrompt(first.state.growthCoach, 'eng')).toBe('');

    const attemptsText = formatStageAttempts(first.state.growthCoach!.stages[id], first.state, MATH);
    expect(attemptsText).toContain('学生作答');
    expect(attemptsText).toContain('解析');
  });

  it('读取、标记已读、云同步合并都会保留阶段成长数据', () => {
    const first = passedState();
    const id = stageIdFor('math', KEY);
    const stage = first.state.growthCoach!.stages[id];

    const validated = validateAppState({
      ...first.state,
      growthCoach: {
        version: 1,
        stages: { [id]: { ...stage, badField: 'drop-me' }, broken: { id: 'broken' } },
        messages: [
          ...first.state.growthCoach!.messages,
          { id: '', subject: 'math', text: 'bad' },
          { id: 'msg-2', subject: 'math', stageId: id, kind: 'depth_done', text: '深挖结果', at: NOW + 5 },
        ],
      },
    });
    expect(validated.growthCoach?.stages[id].status).toBe('ready');
    expect(validated.growthCoach?.messages.map((m) => m.id)).not.toContain('');
    expect(validated.growthCoach?.messages.find((m) => m.id === 'msg-2')?.read).toBe(false);

    const read = markGrowthMessagesRead(validated);
    expect(read.growthCoach?.messages.every((m) => m.read)).toBe(true);
    expect(markGrowthMessagesRead(read)).toBe(read);

    const local = {
      ...first.state,
      growthCoach: { ...first.state.growthCoach!, messages: first.state.growthCoach!.messages.map((m) => ({ ...m, at: NOW })) },
    };
    const remoteStage: GrowthStage = {
      ...stage,
      updatedAt: NOW + 9000,
      depth: { level: 'clear', correct: 1, total: 2, at: NOW + 8000, attemptIds: ['x', 'y'], runStarted: 55 },
    };
    const remote = {
      ...createDefaultAppState(),
      growthCoach: {
        version: 1 as const,
        stages: { [id]: remoteStage },
        messages: [
          { id: local.growthCoach.messages[0].id, subject: 'math' as const, stageId: id, kind: 'stage_ready' as const, text: 'read', at: NOW, read: true },
          { id: 'remote-msg', subject: 'math' as const, stageId: id, kind: 'depth_done' as const, text: '深挖结果', at: NOW + 9000, read: false },
        ],
      },
    };
    const merged = mergeStudyState(local, remote);
    expect(merged.growthCoach?.stages[id].depth?.level).toBe('clear');
    expect(merged.growthCoach?.messages.find((m) => m.id === local.growthCoach.messages[0].id)?.read).toBe(true);
    expect(merged.growthCoach?.messages.some((m) => m.id === 'remote-msg')).toBe(true);
  });
});