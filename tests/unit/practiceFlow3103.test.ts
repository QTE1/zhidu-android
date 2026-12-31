import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import mathQuestionsRaw from '../../src/data/math_questions.json';
import type { Question } from '../../src/types/question';
import { createDefaultAppState } from '../../src/lib/storage';
import type { AttemptRecord } from '../../src/types/storage';
import { ObjectiveQuestion } from '../../src/components/questions/ObjectiveQuestion';
import { SubjectiveQuestion } from '../../src/components/questions/SubjectiveQuestion';
import { QuestionRenderer } from '../../src/components/questions/QuestionRenderer';
import {
  buildRecentPracticeBundle,
  parseGeneratedAdaptiveQuestions,
} from '../../src/lib/learnerMemory';
import { applyQuestionOutcome } from '../../src/lib/practiceSession';

const MATH_QUESTIONS = mathQuestionsRaw as Question[];

function buttonTag(html: string, testId: string): string {
  const match = html.match(new RegExp(`<button[^>]*data-testid="${testId}"[^>]*>`));
  if (!match) throw new Error(`missing button ${testId}`);
  return match[0];
}

function isDisabledTag(tag: string): boolean {
  return /\sdisabled(?:=""|\s|>)/.test(tag);
}

describe('3.10.3 作答提交、选择题确认与 AI 题交接', () => {
  it('常规选择题不再点选即判分，先选择后确认提交；模考模式保持点选', () => {
    const q = MATH_QUESTIONS.find((x) => x.questionType === 'choice')!;
    const html = renderToStaticMarkup(
      React.createElement(ObjectiveQuestion, { question: q, examFont: false })
    );
    expect(html).toContain('data-testid="objective-submit-btn"');
    expect(html).toContain('请先选择一个选项');
    expect(isDisabledTag(buttonTag(html, 'objective-submit-btn'))).toBe(true);
    expect(html).not.toContain('回答正确');

    const mockHtml = renderToStaticMarkup(
      React.createElement(ObjectiveQuestion, { question: q, examFont: false, mockMode: true })
    );
    expect(mockHtml).not.toContain('data-testid="objective-submit-btn"');
  });

  it('主观题文字输入有提交给老师判分按钮，空内容禁用，填入内容后启用；模考不显示', () => {
    const q = MATH_QUESTIONS.find((x) => x.questionType === 'fill')!;
    const emptyHtml = renderToStaticMarkup(
      React.createElement(SubjectiveQuestion, { question: q, examFont: false })
    );
    expect(emptyHtml).toContain('data-testid="subjective-text-submit"');
    expect(emptyHtml).toContain('提交答案给老师判分');
    expect(emptyHtml).toContain('作答区 · 写下答案或关键推导');
    expect(isDisabledTag(buttonTag(emptyHtml, 'subjective-text-submit'))).toBe(true);

    const filledHtml = renderToStaticMarkup(
      React.createElement(SubjectiveQuestion, {
        question: q,
        examFont: false,
        initialDraft: '左右极限都是 2，f(0)=1，是可去间断点',
      })
    );
    expect(isDisabledTag(buttonTag(filledHtml, 'subjective-text-submit'))).toBe(false);

    const mockHtml = renderToStaticMarkup(
      React.createElement(SubjectiveQuestion, { question: q, examFont: false, mockMode: true })
    );
    expect(mockHtml).not.toContain('data-testid="subjective-text-submit"');
  });

  it('AI 生成的结构化随堂题在相同渲染器里标注 AI 定制，不冒充年份真题', () => {
    const base = MATH_QUESTIONS.find((x) => x.questionType === 'fill')!;
    const aiQ: Question = {
      ...base,
      id: 'ai_drill_3103_1',
      year: 2027,
      number: 1,
      cheatTip: '🎯 专属定制理由：针对分段点间断类型',
    };
    const html = renderToStaticMarkup(
      React.createElement(QuestionRenderer, {
        item: { kind: 'single', key: aiQ.id, question: aiQ },
        allQuestions: [...MATH_QUESTIONS, aiQ],
        appState: createDefaultAppState(),
        practiceMode: 'normal',
        onUpdateAppState: () => {},
        onTriggerIsland: () => {},
        onCaptureVocab: () => {},
      })
    );
    expect(html).toContain('AI 定制题');
    expect(html).not.toContain('2027年');
  });

  it('AI 出题解析支持对话整理出的单道填空题', () => {
    const raw = JSON.stringify([
      {
        questionType: 'fill',
        moduleId: 'math_limit',
        targetReason: '把老师刚布置的间断点任务做成同款练习',
        stem: '已知 $f(x)=\\begin{cases}2-x,&x\\ne0\\\\1,&x=0\\end{cases}$，则 $x=0$ 是 $f(x)$ 的哪类间断点？',
        answer: '可去间断点',
        analysis: '左右极限均为 2，$f(0)=1$，极限存在但不等于函数值，所以是可去间断点。',
        cheatTip: '左右极限相等但不等函数值：可去。',
      },
    ]);
    const qs = parseGeneratedAdaptiveQuestions(raw, 'math', 1766240000000);
    expect(qs).toHaveLength(1);
    expect(qs[0].id).toBe('ai_drill_1766240000000_1');
    expect(qs[0].questionType).toBe('fill');
    expect(qs[0].options).toEqual([]);
    expect(qs[0].answer).toBe('可去间断点');
  });

  it('AI 定制题纳入老师复盘语料，做完交回老师时不会丢题', () => {
    const base = MATH_QUESTIONS.find((x) => x.questionType === 'fill')!;
    const aiQ: Question = {
      ...base,
      id: 'ai_drill_3103_handoff_1',
      year: 2027,
      number: 1,
    };
    const outcome = applyQuestionOutcome(createDefaultAppState(), {
      question: aiQ,
      tier: 'half',
      mode: 'normal',
      userAnswer: '左右极限都是 2，所以是可去间断点',
      thought: '我漏说了极限值不等于函数值这一步',
      allQuestions: [...MATH_QUESTIONS, aiQ],
      triggerIslandOnMastered: false,
    });
    const attempt = outcome.nextState.attemptHistory?.[0] as AttemptRecord;
    expect(attempt.questionId).toBe(aiQ.id);

    // 老师只拿真题 bank 时看不到 AI 题；合并 customQuestions 后能完整带回复盘。
    const withoutAi = buildRecentPracticeBundle('math', MATH_QUESTIONS, outcome.nextState, {
      limit: 8,
      specificAttemptIds: [attempt.id],
    });
    expect(withoutAi.entries).toHaveLength(0);

    const withAi = buildRecentPracticeBundle('math', [...MATH_QUESTIONS, aiQ], outcome.nextState, {
      limit: 8,
      specificAttemptIds: [attempt.id],
    });
    expect(withAi.entries).toHaveLength(1);
    expect(withAi.entries[0].question.id).toBe(aiQ.id);
    expect(withAi.promptText).toContain('左右极限都是 2');
    expect(withAi.promptText).toContain('我漏说了极限值不等于函数值这一步');
    expect(withAi.summaryLine).toContain('1');
  });
});