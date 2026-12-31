import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import mathQuestionsRaw from '../../src/data/math_questions.json';
import engQuestionsRaw from '../../src/data/eng_questions.json';
import type { Question } from '../../src/types/question';
import {
  createDefaultAppState,
  exportStateJson,
  importStateJson,
} from '../../src/lib/storage';
import { getExaminerInsight } from '../../src/lib/examinerInsights';
import { MathText } from '../../src/components/MathText';
import { QuestionAnalysisPanel } from '../../src/components/questions/QuestionAnalysisPanel';
import { StudyRecordModal } from '../../src/components/StudyRecordModal';
import {
  applyQuestionOutcome,
  formatStreakStars,
  groupQuestionsForPractice,
} from '../../src/lib/practiceSession';
import { ObjectiveQuestion } from '../../src/components/questions/ObjectiveQuestion';
import { BankedClozeQuestion } from '../../src/components/questions/BankedClozeQuestion';
import { ErrorCorrectionQuestion } from '../../src/components/questions/ErrorCorrectionQuestion';
import { SubjectiveQuestion } from '../../src/components/questions/SubjectiveQuestion';

const MATH_QUESTIONS = mathQuestionsRaw as Question[];
const ENG_QUESTIONS = engQuestionsRaw as Question[];
const ALL_QUESTIONS = [...MATH_QUESTIONS, ...ENG_QUESTIONS];

describe('M4 Practice Session & Question Engines', () => {
  it('groups sibling banked_cloze blanks into a single group while keeping other types single', () => {
    const fast2025 = ENG_QUESTIONS.filter(
      (q) => q.year === 2025 && q.moduleId === 'eng_fast_score'
    );
    const grouped = groupQuestionsForPractice(fast2025);
    expect(grouped.filter((g) => g.kind === 'single')).toHaveLength(5); // 5 trans_choice
    const clozeGroups = grouped.filter((g) => g.kind === 'banked_cloze_group');
    expect(clozeGroups).toHaveLength(1);
    if (clozeGroups[0].kind === 'banked_cloze_group') {
      expect(clozeGroups[0].questions.map((q) => q.number)).toEqual([51, 52, 53, 54, 55]);
    }
  });

  it('tracks combo, XP, score delta, and 3-streak kill transitions deterministically', ({onTestFinished}) => {
    const clock = vi.spyOn(Date,'now');
    onTestFinished(()=>clock.mockRestore());
    const t=Date.now();
    clock.mockReturnValue(t);
    const q = MATH_QUESTIONS.find((item) => item.id === 'math_2025_q01')!;
    let state = createDefaultAppState();

    // Mark wrong first -> enters Kill Pool
    const wrongOutcome = applyQuestionOutcome(state, {
      question: q,
      tier: 'forgot',
      mode: 'normal',
      allQuestions: ALL_QUESTIONS,
    });
    state = wrongOutcome.nextState;
    expect(state.combo).toBe(0);
    expect(state.progressMap[q.id].inKillPool).toBe(true);
    expect(formatStreakStars(state.progressMap[q.id].streak)).toBe('☆☆☆');

    clock.mockReturnValue(t + 1*86400000);
    // 1st kill pool right -> ★☆☆
    state = applyQuestionOutcome(state, {
      question: q,
      tier: 'mastered',
      mode: 'kill_pool',
      allQuestions: ALL_QUESTIONS,
    }).nextState;
    expect(state.progressMap[q.id].streak).toBe(1);
    expect(state.progressMap[q.id].inKillPool).toBe(true);
    expect(formatStreakStars(state.progressMap[q.id].streak)).toBe('★☆☆');

    clock.mockReturnValue(t + 3*86400000);
    // 2nd kill pool right -> ★★☆
    state = applyQuestionOutcome(state, {
      question: q,
      tier: 'mastered',
      mode: 'kill_pool',
      allQuestions: ALL_QUESTIONS,
    }).nextState;
    expect(state.progressMap[q.id].streak).toBe(2);
    expect(state.progressMap[q.id].inKillPool).toBe(true);
    expect(formatStreakStars(state.progressMap[q.id].streak)).toBe('★★☆');

    clock.mockReturnValue(t + 7*86400000);
    // 3rd kill pool right -> ★★★ killed!
    const killOutcome = applyQuestionOutcome(state, {
      question: q,
      tier: 'mastered',
      mode: 'kill_pool',
      allQuestions: ALL_QUESTIONS,
    });
    expect(killOutcome.wasKilled).toBe(true);
    expect(killOutcome.nextState.progressMap[q.id].inKillPool).toBe(false);
    expect(killOutcome.nextState.progressMap[q.id].killedAt).toBeDefined();
    expect(killOutcome.islandPayload?.kind).toBe('kill');
    expect(formatStreakStars(killOutcome.nextState.progressMap[q.id].streak, true)).toBe('★★★');
  });

  it('renders all 4 question interaction components cleanly with SSR', () => {
    const mathChoice = MATH_QUESTIONS.find((q) => q.id === 'math_2025_q01')!;
    const mathSubj = MATH_QUESTIONS.find((q) => q.id === 'math_2025_q46')!;
    const engEc = ENG_QUESTIONS.find((q) => q.id === 'eng_2025_q61')!;
    const engBc = ENG_QUESTIONS.filter(
      (q) => q.year === 2025 && q.questionType === 'banked_cloze'
    );

    const objHtml = renderToStaticMarkup(
      React.createElement(ObjectiveQuestion, {
        question: mathChoice,
        examFont: true,
      })
    );
    expect(objHtml).toContain('data-testid="question-stem"');
    expect(objHtml).toContain('exam-font');
    expect(objHtml).toContain('class="katex"');
    expect(objHtml).not.toContain('katex-error');

    const subjHtml = renderToStaticMarkup(
      React.createElement(SubjectiveQuestion, {
        question: mathSubj,
        examFont: false,
      })
    );
    expect(subjHtml).toContain('翻开解析');
    expect(subjHtml).toContain('class="katex"');

    const ecHtml = renderToStaticMarkup(
      React.createElement(ErrorCorrectionQuestion, {
        question: engEc,
        examFont: false,
      })
    );
    expect(ecHtml).toContain('(A)');
    expect(ecHtml).toContain('(B)');
    expect(ecHtml).toContain('(C)');
    expect(ecHtml).toContain('(D)');

    const bcHtml = renderToStaticMarkup(
      React.createElement(BankedClozeQuestion, {
        questions: engBc,
        examFont: false,
        onCaptureVocab: () => {},
      })
    );
    expect(bcHtml).toContain('data-testid="reading-passage-pane"');
    expect(bcHtml).toContain('data-testid="reading-question-pane"');
    expect(bcHtml).toContain('[51]');
    expect(bcHtml).toContain('J.');
  });

  it('generates examiner-perspective insights with zero katex-error across all 2,437 questions', () => {
    for (const q of ALL_QUESTIONS) {
      const insight = getExaminerInsight(q);
      expect(insight.knowledgePoints.length, q.id).toBeGreaterThanOrEqual(2);
      expect(insight.knowledgePoints.length, q.id).toBeLessThanOrEqual(4);
      expect(insight.examinerIntent.trim().length, q.id).toBeGreaterThan(10);
      expect(insight.plantedTrap.trim().length, q.id).toBeGreaterThan(4);
      expect(insight.gapCheckAdvice.trim().length, q.id).toBeGreaterThan(8);

      if (q.subject === 'math') {
        for (const seg of [insight.examinerIntent, insight.plantedTrap, insight.gapCheckAdvice]) {
          if (!seg.includes('$')) continue;
          const html = renderToStaticMarkup(
            React.createElement(MathText, { text: seg, isMath: true })
          );
          expect(html, `${q.id}: ${seg}`).not.toContain('katex-error');
        }
      }
    }
  }, 20000);

  it('records attemptHistory on every outcome, round-trips JSON, and renders analysis/record UI cleanly', () => {
    const q = MATH_QUESTIONS.find((item) => item.id === 'math_2025_q01')!;
    let state = createDefaultAppState();
    state = applyQuestionOutcome(state, {
      question: q,
      tier: 'forgot',
      mode: 'normal',
      userAnswer: 'A',
      allQuestions: ALL_QUESTIONS,
    }).nextState;
    state = applyQuestionOutcome(state, {
      question: q,
      tier: 'mastered',
      mode: 'normal',
      userAnswer: 'D',
      allQuestions: ALL_QUESTIONS,
    }).nextState;

    expect(state.attemptHistory).toHaveLength(2);
    expect(state.attemptHistory![0].tier).toBe('mastered');
    expect(state.attemptHistory![0].userAnswer).toBe('D');
    expect(state.attemptHistory![0].knowledgePoints.length).toBeGreaterThanOrEqual(2);
    expect(state.attemptHistory![1].tier).toBe('forgot');
    expect(state.attemptHistory![1].userAnswer).toBe('A');

    const roundTripped = importStateJson(exportStateJson(state));
    expect(roundTripped.attemptHistory).toHaveLength(2);

    const analysisHtml = renderToStaticMarkup(
      React.createElement(QuestionAnalysisPanel, {
        question: q,
        examFont: false,
      })
    );
    expect(analysisHtml).toContain('data-testid="examiner-perspective-card"');
    expect(analysisHtml).toContain('出题人视角');
    expect(analysisHtml).toContain('命题意图');
    expect(analysisHtml).toContain('查漏补缺');
    expect(analysisHtml).not.toContain('katex-error');

    const recordModalHtml = renderToStaticMarkup(
      React.createElement(StudyRecordModal, {
        isOpen: true,
        subject: 'math',
        initialTab: 'history',
        allQuestions: ALL_QUESTIONS,
        progressMap: state.progressMap,
        attemptHistory: state.attemptHistory ?? [],
        onClose: () => {},
        onJumpToModule: () => {},
      })
    );
    expect(recordModalHtml).toContain('data-testid="study-record-modal"');
    expect(recordModalHtml).toContain('做题记录与知识点查漏补缺');
    expect(recordModalHtml).not.toContain('katex-error');
  });
});
