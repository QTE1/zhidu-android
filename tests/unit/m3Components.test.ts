import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import mathQuestionsRaw from '../../src/data/math_questions.json';
import engQuestionsRaw from '../../src/data/eng_questions.json';
import type { Question } from '../../src/types/question';
import { createDefaultAppState } from '../../src/lib/storage';
import { MATH_MODULES, ENG_MODULES } from '../../src/lib/roiEngine';
import { MathText, renderMathSegmentHtml } from '../../src/components/MathText';
import {
  ComboBadge,
  DynamicIsland,
  type IslandPayload,
} from '../../src/components/DynamicIsland';
import { Dashboard } from '../../src/components/Dashboard';
import { SettingsModal } from '../../src/components/SettingsModal';
import { CheatTipVaultModal } from '../../src/components/CheatTipVaultModal';
import { DraftPad } from '../../src/components/StudyTools/DraftPad';
import { FormulaDrawer } from '../../src/components/StudyTools/FormulaDrawer';
import { VocabBookModal } from '../../src/components/StudyTools/VocabBookModal';
import { RoutineOverviewModal } from '../../src/components/RoutineOverviewModal';
import { QuestionRoutineCard } from '../../src/components/questions/QuestionRoutineCard';
import { StructuredAnalysisView } from '../../src/components/questions/StructuredAnalysisView';
import App from '../../src/App';

const MATH_QUESTIONS = mathQuestionsRaw as Question[];
const ENG_QUESTIONS = engQuestionsRaw as Question[];
const ALL_QUESTIONS = [...MATH_QUESTIONS, ...ENG_QUESTIONS];

function renderHtml(element: React.ReactElement): string {
  return renderToStaticMarkup(element);
}

describe('M3 MathText & KaTeX Zero-Error Renderer', () => {
  it('renders inline and block LaTeX without emitting .katex-error', () => {
    const html = renderHtml(
      React.createElement(MathText, {
        text: String.raw`设函数 $f(x) = \lim_{x \to 0} \frac{\sin x}{x}$，且分段函数为 $$g(x) = \begin{cases} x^2, & x \ge 0 \\ -x, & x < 0 \end{cases}$$`,
        isMath: true,
        as: 'div',
      })
    );

    expect(html).toContain('class="katex"');
    expect(html).not.toContain('katex-error');
  });

  it('renders real math_questions.json samples containing \\begin{cases}, \\iint, and \\lim cleanly', () => {
    const casesQ = MATH_QUESTIONS.find((q) => q.stem.includes('\\begin{cases}'));
    const iintQ = MATH_QUESTIONS.find((q) => q.stem.includes('\\iint'));
    const limQ = MATH_QUESTIONS.find((q) => q.stem.includes('\\lim'));

    expect(casesQ).toBeDefined();
    expect(iintQ).toBeDefined();
    expect(limQ).toBeDefined();

    for (const q of [casesQ!, iintQ!, limQ!]) {
      const html = renderHtml(
        React.createElement(MathText, { text: q.stem, isMath: true })
      );
      expect(html).toContain('class="katex"');
      expect(html).not.toContain('katex-error');
    }
  });

  it('renders all 900 math questions across stem/options/analysis/cheatTip with zero katex-error', () => {
    for (const q of MATH_QUESTIONS) {
      const fields = [q.stem, ...q.options, q.analysis, q.cheatTip];
      for (const field of fields) {
        if (!field || !field.includes('$')) continue;
        const html = renderHtml(
          React.createElement(MathText, { text: field, isMath: true })
        );
        expect(html).not.toContain('katex-error');
      }
    }
  }, 20000);

  it('preserves English currency $ verbatim when isMath={false} without triggering KaTeX', () => {
    const sample = 'The museum ticket costs $100 for adults and $250 for VIP groups.';
    const html = renderHtml(
      React.createElement(MathText, { text: sample, isMath: false })
    );
    expect(html).toContain('$100');
    expect(html).toContain('$250');
    expect(html).not.toContain('class="katex"');
    expect(html).not.toContain('katex-error');

    const engCurrency = ENG_QUESTIONS.find(
      (q) => q.passage.includes('$') || q.stem.includes('$')
    );
    if (engCurrency) {
      const engHtml = renderHtml(
        React.createElement(MathText, {
          text: `${engCurrency.passage}\n${engCurrency.stem}`,
          isMath: false,
        })
      );
      expect(engHtml).not.toContain('class="katex"');
      expect(engHtml).not.toContain('katex-error');
    }
  });

  it('falls back cleanly on malformed LaTeX so .katex-error is never emitted', () => {
    const res = renderMathSegmentHtml(String.raw`\frac{1}{`, false);
    expect(res.fallback).toBe(true);
    expect(res.html).toBe('');

    const html = renderHtml(
      React.createElement(MathText, {
        text: String.raw`畸形公式测试 $\frac{1}{$ 结束`,
        isMath: true,
      })
    );
    expect(html).not.toContain('katex-error');
    expect(html).toContain(String.raw`\frac{1}{`);
  });
});

describe('M3 DynamicIsland & ComboBadge', () => {
  const basePayload: IslandPayload = {
    id: 'isl_1',
    kind: 'correct',
    title: '回答正确',
    scoreDelta: 2,
    moduleName: '函数、极限与连续',
    estimatedScore: 28,
    gapTo120: 92,
    combo: 2,
    xpGain: 20,
    questionId: 'math_2025_q01',
    moduleId: 'math_limit',
    subject: 'math',
    cheatTip: '遇到 $1^\\infty$ 型极限先套 $e^{\\lim u v}$。',
  };

  it('unmounts DynamicIsland completely when payload is null', () => {
    const html = renderHtml(
      React.createElement(DynamicIsland, {
        payload: null,
        muted: false,
        onDismiss: () => {},
      })
    );
    expect(html).not.toContain('data-testid="dynamic-island"');
    expect(html).not.toContain('role="status"');
  });

  it('renders score delta, 120-pt gap, cheatTip & bookmark button when open', () => {
    const html = renderHtml(
      React.createElement(DynamicIsland, {
        payload: basePayload,
        muted: false,
        isTipSaved: false,
        onSaveTip: () => {},
        onDismiss: () => {},
      })
    );
    expect(html).toContain('data-testid="dynamic-island"');
    expect(html).toContain('role="status"');
    expect(html).toContain('+2 分');
    expect(html).toContain('预估 28/150');
    expect(html).toContain('92');
    expect(html).toContain('收藏锦囊');
    expect(html).toContain('class="katex"');

    const savedHtml = renderHtml(
      React.createElement(DynamicIsland, {
        payload: basePayload,
        muted: false,
        isTipSaved: true,
        onSaveTip: () => {},
        onDismiss: () => {},
      })
    );
    expect(savedHtml).toContain('已收藏锦囊');
  });

  it('renders x5 and x10 metallic milestone banners and bonus XP', () => {
    const html5 = renderHtml(
      React.createElement(DynamicIsland, {
        payload: { ...basePayload, combo: 5, xpGain: 50, isMetallic: true },
        muted: true,
        onDismiss: () => {},
      })
    );
    expect(html5).toContain('metallic-banner');
    expect(html5).toMatch(/x\s*5|5\s*连击|加成/i);

    const html10 = renderHtml(
      React.createElement(DynamicIsland, {
        payload: { ...basePayload, combo: 10, xpGain: 120, isMetallic: true },
        muted: true,
        onDismiss: () => {},
      })
    );
    expect(html10).toContain('metallic-banner');
    expect(html10).toMatch(/x\s*10|10\s*连击|加成/i);
  });

  it('hides ComboBadge at combo === 0 and renders 🔥 xN at combo >= 1', () => {
    const hiddenHtml = renderHtml(
      React.createElement(ComboBadge, { combo: 0 })
    );
    expect(hiddenHtml).toBe('');

    const visibleHtml = renderHtml(
      React.createElement(ComboBadge, { combo: 4, bestCombo: 7 })
    );
    expect(visibleHtml).toContain('data-testid="combo-badge"');
    expect(visibleHtml).toContain('🔥');
    expect(visibleHtml).toContain('x4');
  });
});

describe('M3 Dashboard', () => {
  it('renders Math 8 modules, Lv.1 rank, 120-pt goal line, and 4 quick-launch cards cleanly', () => {
    const state = createDefaultAppState();
    const html = renderHtml(
      React.createElement(Dashboard, {
        subject: 'math',
        onSubjectChange: () => {},
        questions: ALL_QUESTIONS,
        progressMap: state.progressMap,
        combo: 0,
        xp: 0,
        killPoolCount: 0,
        vocabCount: 0,
        savedTipsCount: 0,
        onLaunchMode: () => {},
      })
    );

    expect(html).toContain('Lv.1 专科萌新');
    expect(html).toContain('data-testid="estimated-score-value"');
    expect(html).toContain('120分上岸目标线');
    expect(html).toContain('120分智能特训');
    expect(html).toContain('专项板块爆破');
    expect(html).toContain('历年真题模考');
    expect(html).toContain('错题斩杀池');
    for (const mod of MATH_MODULES) {
      expect(html).toContain(`data-testid="module-card-${mod.id}"`);
      expect(html).toContain(mod.name.replace(/&/g, '&amp;'));
      expect(html).toContain(mod.roiLabel);
    }
    expect(html).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('renders English 7 modules (6 core + legacy pool) and Lv.1 词汇学徒', () => {
    const state = createDefaultAppState();
    const html = renderHtml(
      React.createElement(Dashboard, {
        subject: 'eng',
        onSubjectChange: () => {},
        questions: ALL_QUESTIONS,
        progressMap: state.progressMap,
        combo: 0,
        xp: 0,
        killPoolCount: 0,
        vocabCount: 0,
        savedTipsCount: 0,
        onLaunchMode: () => {},
      })
    );

    expect(html).toContain('Lv.1 词汇学徒');
    for (const mod of ENG_MODULES) {
      expect(html).toContain(`data-testid="module-card-${mod.id}"`);
      expect(html).toContain(mod.name);
    }
    expect(html).not.toMatch(/NaN|Infinity|undefined/);
  });
});

describe('M3 Modals & StudyTools', () => {
  it('SettingsModal unmounts when closed and renders backup controls when open', () => {
    const state = createDefaultAppState();
    expect(
      renderHtml(
        React.createElement(SettingsModal, {
          isOpen: false,
          appState: state,
          onClose: () => {},
          onUpdateSettings: () => {},
          onImportState: () => {},
          onResetState: () => {},
        })
      )
    ).toBe('');

    const openHtml = renderHtml(
      React.createElement(SettingsModal, {
        isOpen: true,
        appState: state,
        onClose: () => {},
        onUpdateSettings: () => {},
        onImportState: () => {},
        onResetState: () => {},
      })
    );
    expect(openHtml).toContain('data-testid="settings-modal"');
    expect(openHtml).toContain('role="dialog"');
    expect(openHtml).toContain('导出存档');
    expect(openHtml).toContain('type="file"');
  });

  it('CheatTipVaultModal shows empty text when empty and contains NO "空" character when populated', () => {
    expect(
      renderHtml(
        React.createElement(CheatTipVaultModal, {
          isOpen: false,
          savedCheatTips: [],
          onClose: () => {},
          onRemoveTip: () => {},
        })
      )
    ).toBe('');

    const emptyHtml = renderHtml(
      React.createElement(CheatTipVaultModal, {
        isOpen: true,
        savedCheatTips: [],
        onClose: () => {},
        onRemoveTip: () => {},
      })
    );
    expect(emptyHtml).toContain('暂无收藏锦囊');

    const populatedHtml = renderHtml(
      React.createElement(CheatTipVaultModal, {
        isOpen: true,
        savedCheatTips: [
          {
            questionId: 'math_2025_q01',
            subject: 'math',
            moduleId: 'math_limit',
            moduleName: '函数、极限与连续',
            cheatTip: '求极限先判未定式类型。',
            savedAt: 1700000000000,
          },
        ],
        onClose: () => {},
        onRemoveTip: () => {},
      })
    );
    expect(populatedHtml).toContain('函数、极限与连续');
    expect(populatedHtml).toContain('求极限先判未定式类型。');
    expect(populatedHtml).toContain('移除');
    expect(populatedHtml).not.toContain('暂无收藏');
    expect(populatedHtml).not.toContain('空');
  });

  it('DraftPad unmounts when closed and renders transparent canvas + tools when open', () => {
    expect(
      renderHtml(
        React.createElement(DraftPad, {
          isOpen: false,
          theme: 'light',
          autoClearCanvas: true,
          onToggleAutoClear: () => {},
          onClose: () => {},
        })
      )
    ).toBe('');

    const openHtml = renderHtml(
      React.createElement(DraftPad, {
        isOpen: true,
        theme: 'light',
        autoClearCanvas: true,
        onToggleAutoClear: () => {},
        onClose: () => {},
      })
    );
    expect(openHtml).toContain('data-testid="draft-pad-canvas"');
    expect(openHtml).toContain('aria-label="草稿画板"');
    expect(openHtml).toContain('canvas-touch-lock');
    expect(openHtml).toContain('橡皮擦');
    expect(openHtml).toContain('清空');
    expect(openHtml).toContain('切题自动清空');
    expect(openHtml.match(/data-color="/g)?.length).toBe(3);
  });

  it('FormulaDrawer unmounts when closed and renders KaTeX formulas & English error tricks cleanly', () => {
    expect(
      renderHtml(
        React.createElement(FormulaDrawer, {
          isOpen: false,
          subject: 'math',
          activeModuleId: 'math_limit',
          onClose: () => {},
        })
      )
    ).toBe('');

    const mathHtml = renderHtml(
      React.createElement(FormulaDrawer, {
        isOpen: true,
        subject: 'math',
        activeModuleId: 'math_limit',
        onClose: () => {},
      })
    );
    expect(mathHtml).toContain('data-testid="formula-drawer"');
    expect(mathHtml).toContain('role="dialog"');
    expect(mathHtml).toContain('class="katex"');
    expect(mathHtml).not.toContain('katex-error');

    const engHtml = renderHtml(
      React.createElement(FormulaDrawer, {
        isOpen: true,
        subject: 'eng',
        activeModuleId: 'eng_error',
        onClose: () => {},
      })
    );
    expect(engHtml).toContain('8大改错套路');
    expect(engHtml).toContain('非谓语动词');
    expect(engHtml).toContain('固定搭配');
  });

  it('VocabBookModal renders empty state and populated browse/quiz trigger', () => {
    const emptyHtml = renderHtml(
      React.createElement(VocabBookModal, {
        isOpen: true,
        vocabBook: [],
        onClose: () => {},
        onAddVocab: () => {},
        onReviewVocab: () => {},
        onToggleMastered: () => {},
        onDeleteVocab: () => {},
      })
    );
    expect(emptyHtml).toContain('data-testid="vocab-book-modal"');
    expect(emptyHtml).toContain('暂无生词');

    const populatedHtml = renderHtml(
      React.createElement(VocabBookModal, {
        isOpen: true,
        vocabBook: [
          {
            id: 'v1',
            word: 'sustainable',
            meaning: 'adj. 可持续的',
            exampleSentence: 'Sustainable development matters.',
            sourceQuestionId: 'eng_2025_q21',
            year: 2025,
            addedAt: 1700000000000,
            reviewCount: 1,
            mastered: false,
          },
        ],
        onClose: () => {},
        onAddVocab: () => {},
        onReviewVocab: () => {},
        onToggleMastered: () => {},
        onDeleteVocab: () => {},
      })
    );
    expect(populatedHtml).toContain('sustainable');
    expect(populatedHtml).toContain('抽查背诵');
    expect(populatedHtml).not.toContain('暂无生词');
  });
});

describe('M3 App Shell SSR & Wayfinding Landmarks', () => {
  it('renders App cleanly in Node with required wayfinding testids and hidden DynamicIsland/ComboBadge', () => {
    const html = renderHtml(React.createElement(App));
    expect(html).toContain('data-testid="subject-switch-math"');
    expect(html).toContain('data-testid="subject-switch-eng"');
    expect(html).toContain('data-testid="mode-dashboard"');
    expect(html).toContain('data-testid="mode-smart"');
    expect(html).toContain('data-testid="mode-blast"');
    expect(html).toContain('data-testid="mode-mock"');
    expect(html).toContain('data-testid="mode-kill"');
    expect(html).toContain('aria-label="切换主题"');
    expect(html).toContain('aria-label="考场仿真字体"');
    expect(html).toContain('aria-label="音效开关"');
    expect(html).toContain('aria-label="草稿画板"');
    expect(html).toContain('aria-label="公式速查"');
    expect(html).toContain('aria-label="生词本"');
    expect(html).toContain('aria-label="锦囊库"');
    expect(html).toContain('aria-label="题型套路总览"');
    expect(html).toContain('data-testid="open-routine-modal"');
    expect(html).toContain('aria-label="设置与存档"');
    expect(html).not.toContain('data-testid="dynamic-island"');
    expect(html).not.toContain('data-testid="combo-badge"');
  });

  it('renders RoutineOverviewModal, QuestionRoutineCard, and StructuredAnalysisView with zero katex-error', () => {
    const routineModalHtml = renderHtml(
      React.createElement(RoutineOverviewModal, {
        isOpen: true,
        subject: 'math',
        focusRoutineId: 'math_limit_one_inf',
        onClose: () => {},
      })
    );
    expect(routineModalHtml).toContain('data-testid="routine-overview-modal"');
    expect(routineModalHtml).toContain('1^∞ 型极限');
    expect(routineModalHtml).not.toContain('katex-error');

    const sampleMath = MATH_QUESTIONS.find((q) => q.id === 'math_2014_q01')!;
    const cardHtml = renderHtml(
      React.createElement(QuestionRoutineCard, { question: sampleMath })
    );
    expect(cardHtml).toContain('data-testid="question-routine-card"');
    expect(cardHtml).toContain('解题方法');
    expect(cardHtml).not.toContain('katex-error');

    const analysisHtml = renderHtml(
      React.createElement(StructuredAnalysisView, {
        text: sampleMath.analysis,
        isMath: true,
      })
    );
    expect(analysisHtml).toContain('一句话题意');
    expect(analysisHtml).toContain('白话破题');
    expect(analysisHtml).toContain('易错提醒');
    expect(analysisHtml).not.toContain('katex-error');
  });
});
