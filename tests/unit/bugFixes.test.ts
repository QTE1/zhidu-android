import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import katex from 'katex';
import mathQuestionsRaw from '../../src/data/math_questions.json';
import engQuestionsRaw from '../../src/data/eng_questions.json';
import type { Question } from '../../src/types/question';
import { MATH_CHEATSHEETS, ENG_CHEATSHEETS } from '../../src/data/cheatsheets';
import { MATH_ROUTINES } from '../../src/data/routines';
import { DeskPet } from '../../src/components/StudyTools/DeskPet';
import { FormulaDrawer } from '../../src/components/StudyTools/FormulaDrawer';
import { MathFunctionGraph, type MathGraphId } from '../../src/components/StudyTools/MathFunctionGraphs';
import { NoteEditorModal } from '../../src/components/StudyTools/NoteEditorModal';
import { CheatTipVaultModal } from '../../src/components/CheatTipVaultModal';
import { SettingsModal } from '../../src/components/SettingsModal';
import { Tutor } from '../../src/components/Tutor';
import { defaults as coachDefaults } from '../../src/lib/coach';
import {
  applyMemoryPatch,
  buildAdaptiveDrillSet,
  buildRecentPracticeBundle,
  extractMemoryPatchFromReply,
  formatLearnerMemoryForPrompt,
  parseGeneratedAdaptiveQuestions,
} from '../../src/lib/learnerMemory';
import { RoutineOverviewModal } from '../../src/components/RoutineOverviewModal';
import { RoutineModalContext } from '../../src/components/RoutineContext';
import { QuestionAnalysisPanel } from '../../src/components/questions/QuestionAnalysisPanel';
import {
  createDefaultAppState,
  exportStateJson,
  importStateJson,
} from '../../src/lib/storage';
import { mergeStudyState } from '../../src/lib/transfer';
import {
  buildRedBookMarkdown,
  buildRedBookPrintHtml,
  extractCleanUrl,
  makeFormulaPinKey,
  resolvePinnedBuiltInItems,
} from '../../src/lib/noteExport';
import { gradeObjective } from '../../src/lib/grading';
import {
  buildMockExamPaper,
  buildModuleBlastQueue,
  evaluateMockExam,
} from '../../src/lib/roiEngine';
import { BankedClozeQuestion } from '../../src/components/questions/BankedClozeQuestion';
import { renderPassageText } from '../../src/components/questions/SplitPassageLayout';
import { SubjectiveQuestion } from '../../src/components/questions/SubjectiveQuestion';

const MATH_QUESTIONS = mathQuestionsRaw as Question[];
const ENG_QUESTIONS = engQuestionsRaw as Question[];

describe('v2.1 Bug Fix Regressions', () => {
  it('math_2016_q09 has 4 distinct options with C = $\\varphi(0)$', () => {
    const q = MATH_QUESTIONS.find((x) => x.id === 'math_2016_q09')!;
    expect(q.options).toEqual([
      "A. $\\varphi'(0)$",
      "B. $\\varphi'(1)$",
      'C. $\\varphi(0)$',
      'D. $\\varphi(1)$',
    ]);
    expect(new Set(q.options.map((o) => o.replace(/^[A-D]\.\s*/, ''))).size).toBe(4);
  });

  it('restores 2013 #19 distinct options (C=what, D=that) and distinguishes restored opposite signs', () => {
    const eng19 = ENG_QUESTIONS.find((x) => x.id === 'eng_2013_q19')!;
    expect(eng19.options).toEqual(['A. there', 'B. which', 'C. what', 'D. that']);
    expect(gradeObjective(eng19, 'C').isCorrect).toBe(true);
    expect(gradeObjective(eng19, 'D').isCorrect).toBe(false);
    expect(gradeObjective(eng19, 'A').isCorrect).toBe(false);

    const math12 = MATH_QUESTIONS.find((x) => x.id === 'math_2022_q12')!;
    expect(gradeObjective(math12, 'B').isCorrect).toBe(true);
    expect(gradeObjective(math12, 'A').isCorrect).toBe(false);
    expect(gradeObjective(math12, 'C').isCorrect).toBe(false);
  });

  it('evaluateMockExam excludes unverified objective questions from maxScore (math_2022 = 150, math_2026 = 148)', () => {
    const paper2022 = buildMockExamPaper('math', 2022, MATH_QUESTIONS);
    const full2022: Record<string, string> = {};
    for (const q of paper2022) {
      if (q.hasVerifiedAnswer === false) continue;
      full2022[q.id] = q.questionType === 'choice' ? q.answer : '__SELF__:mastered';
    }
    const eval2022 = evaluateMockExam('math', 2022, paper2022, full2022);
    expect(eval2022.maxScore).toBe(150);
    expect(eval2022.totalScore).toBe(150);
    expect(eval2022.weakModules).toEqual([]);

    const paper2026 = buildMockExamPaper('math', 2026, MATH_QUESTIONS);
    const eval2026 = evaluateMockExam('math', 2026, paper2026, {});
    expect(eval2026.maxScore).toBe(148);
  });

  it('buildModuleBlastQueue excludes contradictory duplicate eng_2026_q09 and eng_2026_q10', () => {
    const readingBlast = buildModuleBlastQueue('eng', ENG_QUESTIONS, {}, {
      moduleId: 'eng_reading',
    });
    expect(readingBlast.some((q) => q.id === 'eng_2026_q09')).toBe(false);
    expect(readingBlast.some((q) => q.id === 'eng_2026_q10')).toBe(false);
  });

  it('BankedClozeQuestion preserves non-target [51]-[55] blank markers on partial/single subset', () => {
    const q53 = ENG_QUESTIONS.find(
      (q) => q.year === 2025 && q.questionType === 'banked_cloze' && q.number === 53
    )!;
    const html = renderToStaticMarkup(
      React.createElement(BankedClozeQuestion, {
        questions: [q53],
        examFont: false,
        onCaptureVocab: () => {},
      })
    );
    expect(html).toContain('[51]');
    expect(html).toContain('[52]');
    expect(html).toContain('[53]');
    expect(html).toContain('[54]');
    expect(html).toContain('[55]');
  });

  it('renderPassageText renders <u> tags as HTML underline elements instead of raw tags', () => {
    const html = renderToStaticMarkup(
      React.createElement('div', null, renderPassageText('The word <u>sustain</u> means keep.'))
    );
    expect(html).toContain('<u');
    expect(html).not.toContain('&lt;u&gt;');
  });

  it('SubjectiveQuestion initializes textarea from initialDraft', () => {
    const q = MATH_QUESTIONS.find((x) => x.id === 'math_2025_q46')!;
    const html = renderToStaticMarkup(
      React.createElement(SubjectiveQuestion, {
        question: q,
        examFont: false,
        mockMode: true,
        initialDraft: 'My saved step 1',
      })
    );
    expect(html).toContain('My saved step 1');
  });
});

describe('v2.2 Question Bank Audit & GPT Minimalist Cheatsheet Regressions', () => {
  it('fixes verified wrong answers in math_questions.json and eng_questions.json', () => {
    const byIdMath = Object.fromEntries(MATH_QUESTIONS.map((q) => [q.id, q]));
    const byIdEng = Object.fromEntries(ENG_QUESTIONS.map((q) => [q.id, q]));

    expect(byIdMath.math_2018_q08.answer).toBe('A');
    expect(byIdMath.math_2019_q07.answer).toBe('C');
    expect(byIdMath.math_2026_q04.answer).toBe('B');
    expect(byIdMath.math_2015_q42.answer).not.toContain('[?]');
    expect(byIdMath.math_2016_q48.answer).toContain('\\frac{C}{x}');
    expect(byIdMath.math_2019_q44.answer).toContain('$-\\frac{1}{3}$');
    expect(byIdMath.math_2022_q32.answer).toContain('\\frac{\\sqrt{2}}{2}');
    expect(byIdMath.math_2022_q46.answer).toContain('\\ln|\\ln x|');
    expect(byIdMath.math_2022_q51.answer).toContain('e^3');
    expect(byIdMath.math_2023_q28.answer).toBe('$2058$');
    expect(byIdMath.math_2023_q36.answer).toContain('\\cos x^2');
    expect(byIdMath.math_2024_q48.answer).toContain('-e^{-y}');

    expect(byIdEng.eng_2017_q87.answer).toContain('经理');
    expect(byIdEng.eng_2019_q101.answer).toContain('bear in mind');
    expect(byIdEng.eng_2022_q58.answer).toContain('Western');
    expect(byIdEng.eng_2022_q59.answer).toContain('At the');
    expect(byIdEng.eng_2022_q60.answer).not.toContain('Lhe');
  });

  it('all MATH_CHEATSHEETS (including 必记二级结论) render valid KaTeX with vertical fractions', () => {
    expect(MATH_CHEATSHEETS.some((s) => s.moduleId === 'math_shortcuts')).toBe(true);
    for (const sheet of MATH_CHEATSHEETS) {
      expect(sheet.shortName.length).toBeGreaterThan(0);
      for (const item of sheet.items) {
        expect(item.mnemonic?.length ?? 0).toBeGreaterThan(0);
        const combined = `${item.title} ${item.latex ?? ''} ${item.mnemonic ?? ''} ${item.note}`;
        expect(combined).not.toMatch(/e\^\{1\/x\}|\b1\/x\b|1\^∞/);
        // Ensure no accidental single-backslash JS escape sequences (\f, \b, \t, \v) leaked into text
        expect(`${item.title} ${item.mnemonic ?? ''} ${item.note}`).not.toMatch(/[\x00-\x08\x0b\x0c\x0e-\x1f]/);
        if (item.latex) {
          const out = katex.renderToString(item.latex, {
            displayMode: Boolean(item.displayMode),
            strict: false,
            throwOnError: true,
          });
          expect(out).not.toContain('katex-error');
        }
      }
    }
    for (const sheet of ENG_CHEATSHEETS) {
      expect(sheet.shortName.length).toBeGreaterThan(0);
    }
    for (const r of MATH_ROUTINES) {
      if (r.formulaOrTemplate) {
        const out = katex.renderToString(r.formulaOrTemplate, {
          displayMode: true,
          strict: false,
          throwOnError: true,
        });
        expect(out).not.toContain('katex-error');
      }
    }
  });

  it('FormulaDrawer and RoutineOverviewModal use single-row horizontal tabs and render MathText cleanly', () => {
    const drawerHtml = renderToStaticMarkup(
      React.createElement(FormulaDrawer, {
        isOpen: true,
        subject: 'math',
        activeModuleId: 'math_limit',
        onClose: () => {},
      })
    );
    expect(drawerHtml).toContain('flex-nowrap');
    expect(drawerHtml).toContain('必记二级结论');
    expect(drawerHtml).toContain('符号函数');
    expect(drawerHtml).not.toContain('katex-error');

    const shortcutsHtml = renderToStaticMarkup(
      React.createElement(FormulaDrawer, {
        isOpen: true,
        subject: 'math',
        activeModuleId: 'math_shortcuts',
        onClose: () => {},
      })
    );
    expect(shortcutsHtml).toContain('华里士点火公式');
    expect(shortcutsHtml).not.toContain('katex-error');

    const routineHtml = renderToStaticMarkup(
      React.createElement(RoutineOverviewModal, {
        isOpen: true,
        subject: 'math',
        focusRoutineId: 'math_limit_one_inf',
        onClose: () => {},
      })
    );
    expect(routineHtml).toContain('flex-nowrap');
    expect(routineHtml).toContain('1^∞ 型极限');
    expect(routineHtml).not.toContain('katex-error');
  });

  it('renders all 12 vector MathFunctionGraph diagrams and 江澜喻 high-yield tricks with zero NaN or katex-error', () => {
    const graphIds: MathGraphId[] = [
      'mermaid_invtrig',
      'taylor_fan',
      'exp_log_pair',
      'exp_inv_x',
      'arctan_inv_x',
      'sgn_and_abs',
      'sin_inv_oscillation',
      'power_cusp_family',
      'x_exp_and_lnx_over_x',
      'polar_circles',
      'tan_and_reciprocal',
      'tabular_integration_diagram',
      'trig_hexagon',
    ];
    for (const id of graphIds) {
      const svgHtml = renderToStaticMarkup(
        React.createElement(MathFunctionGraph, { graphId: id })
      );
      expect(svgHtml, id).toContain('<svg');
      expect(svgHtml, id).not.toContain('NaN');
      expect(svgHtml, id).not.toContain('Infinity');
    }

    const graphsDrawerHtml = renderToStaticMarkup(
      React.createElement(FormulaDrawer, {
        isOpen: true,
        subject: 'math',
        activeModuleId: 'math_graphs',
        onClose: () => {},
      })
    );
    expect(graphsDrawerHtml).toContain('人鱼之尾');
    expect(graphsDrawerHtml).toContain('<svg');
    expect(graphsDrawerHtml).not.toContain('katex-error');

    const tricksDrawerHtml = renderToStaticMarkup(
      React.createElement(FormulaDrawer, {
        isOpen: true,
        subject: 'math',
        activeModuleId: 'math_jiang_tricks',
        onClose: () => {},
      })
    );
    expect(tricksDrawerHtml).toContain('作图泰勒记忆法');
    expect(tricksDrawerHtml).toContain('赊还法');
    expect(tricksDrawerHtml).toContain('求挡代');
    expect(tricksDrawerHtml).toContain('表格积分法');
    expect(tricksDrawerHtml).not.toContain('katex-error');
  });
});

describe('v2.2 Personal Red Book & Mistake Sticky Notes', () => {
  it('persists, validates, exports, imports, and WebDAV-merges customNotes & pinnedFormulaIds cleanly', () => {
    const base = createDefaultAppState();
    const noteA = {
      id: 'note_demo_1',
      subject: 'math' as const,
      moduleId: 'math_jiang_tricks',
      moduleName: '高分大招',
      title: '反三角人鱼尾秒算',
      latex: String.raw`\arctan\left(\frac{1}{x}\right) \xrightarrow{x\to 0^+} \frac{\pi}{2}`,
      mnemonic: '正趋二分之派，负趋负二分之派',
      note: '画人鱼尾看左右渐近线',
      imageDataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA==',
      sourceUrl: 'https://v.douyin.com/gsFgUVP0-Fs/',
      pinned: true,
      createdAt: 1700000000000,
      updatedAt: 1700000001000,
    };
    const pinKey = makeFormulaPinKey('math_graphs', '三角函数「六边形战士」秒记法（全部恒等式 + 导数一图打通）');
    const stateA = {
      ...base,
      customNotes: [noteA],
      pinnedFormulaIds: [pinKey],
    };

    const json = exportStateJson(stateA);
    const parsed = importStateJson(json);
    expect(parsed.customNotes).toHaveLength(1);
    expect(parsed.customNotes?.[0].title).toBe('反三角人鱼尾秒算');
    expect(parsed.pinnedFormulaIds).toEqual([pinKey]);

    // Legacy JSON without customNotes/pinnedFormulaIds stays 100% compatible
    const legacyObj = JSON.parse(json);
    delete legacyObj.customNotes;
    delete legacyObj.pinnedFormulaIds;
    const legacyParsed = importStateJson(JSON.stringify(legacyObj));
    expect(legacyParsed.customNotes).toEqual([]);
    expect(legacyParsed.pinnedFormulaIds).toEqual([]);

    // WebDAV merge keeps newer updatedAt and unions pinnedFormulaIds
    const newerNoteA = { ...noteA, title: '反三角人鱼尾终极版', updatedAt: 1700000099000 };
    const stateB = {
      ...base,
      customNotes: [newerNoteA],
      pinnedFormulaIds: [pinKey, 'math_limit::1^∞ 型极限秒杀'],
    };
    const merged = mergeStudyState(stateA, stateB);
    expect(merged.customNotes).toHaveLength(1);
    expect(merged.customNotes?.[0].title).toBe('反三角人鱼尾终极版');
    expect(merged.pinnedFormulaIds).toContain(pinKey);
    expect(merged.pinnedFormulaIds).toContain('math_limit::1^∞ 型极限秒杀');
  });

  it('extractCleanUrl parses Douyin share snippets and rejects unsafe URLs', () => {
    expect(
      extractCleanUrl('8.46 05/12 复制打开抖音 https://v.douyin.com/uJbPCxbDaBg/ 看看【小章学姐】')
    ).toBe('https://v.douyin.com/uJbPCxbDaBg/');
    expect(extractCleanUrl('javascript:alert(1)')).toBe('');
    expect(extractCleanUrl('纯文本没有链接')).toBe('');
  });

  it('builds Markdown and KaTeX A4 print HTML for Red Book with zero katex-error', () => {
    const firstGraphTitle = MATH_CHEATSHEETS.find((s) => s.moduleId === 'math_graphs')!.items[0].title;
    const pinKey = makeFormulaPinKey('math_graphs', firstGraphTitle);
    const pinnedBuiltIns = resolvePinnedBuiltInItems([pinKey], 'math');
    expect(pinnedBuiltIns).toHaveLength(1);

    const payload = {
      subjectFilter: 'all' as const,
      customNotes: [
        {
          id: 'note_export_1',
          subject: 'math' as const,
          moduleId: 'math_limit',
          moduleName: '极限与连续',
          title: '狗尾等价秒杀',
          latex: String.raw`\tan x - \sin x \sim \frac{1}{2}x^3`,
          mnemonic: 'tan 减 sin 等价二分之一 x 立方',
          note: '仅适用于乘除因子',
          pinned: true,
          createdAt: 1700000000000,
          updatedAt: 1700000000000,
        },
      ],
      pinnedBuiltIns,
      questionNotes: [
        {
          questionId: 'math_2014_q01',
          subject: 'math' as const,
          year: 2014,
          number: 1,
          moduleName: '函数、极限与连续',
          stemSnippet: '求函数定义域',
          notes: ['#忘写 +C', '#没分左右极限'],
        },
      ],
      savedCheatTips: [],
    };

    const md = buildRedBookMarkdown(payload);
    expect(md).toContain('知渡 · 我的河南专升本考前红宝书');
    expect(md).toContain('狗尾等价秒杀');
    expect(md).toContain('#忘写 +C');

    const html = buildRedBookPrintHtml(payload);
    expect(html).toContain('window.print()');
    expect(html).toContain('class="katex"');
    expect(html).not.toContain('katex-error');
    expect(html).toContain('狗尾等价秒杀');
  });

  it('renders NoteEditorModal, FormulaDrawer Red Book tab, upgraded CheatTipVaultModal, and QuestionAnalysisPanel mistake sticky notes', () => {
    const editorHtml = renderToStaticMarkup(
      React.createElement(NoteEditorModal, {
        isOpen: true,
        defaultSubject: 'math',
        onSave: () => {},
        onClose: () => {},
      })
    );
    expect(editorHtml).toContain('data-testid="note-editor-modal"');
    expect(editorHtml).toContain('AI 一键排版');
    expect(editorHtml).toContain('e^(1/x)');

    const sampleCard = {
      id: 'note_ui_1',
      subject: 'math' as const,
      moduleId: 'math_jiang_tricks',
      moduleName: '高分大招',
      title: '自建测试大招',
      latex: String.raw`\int \frac{1}{x} dx = \ln|x| + C`,
      mnemonic: '绝对值加 C 别忘写',
      note: '高频基础题必考',
      sourceUrl: 'https://v.douyin.com/uJbPCxbDaBg/',
      pinned: true,
      createdAt: 1700000000000,
      updatedAt: 1700000000000,
    };

    const redBookDrawerHtml = renderToStaticMarkup(
      React.createElement(FormulaDrawer, {
        isOpen: true,
        subject: 'math',
        activeModuleId: 'my_redbook',
        customNotes: [sampleCard],
        onTogglePinFormula: () => {},
        onCreateCustomNote: () => {},
        onOpenRedBookVault: () => {},
        onClose: () => {},
      })
    );
    expect(redBookDrawerHtml).toContain('data-testid="drawer-my-redbook-view"');
    expect(redBookDrawerHtml).toContain('自建测试大招');
    expect(redBookDrawerHtml).toContain('v.douyin.com');
    expect(redBookDrawerHtml).not.toContain('katex-error');

    const vaultHtml = renderToStaticMarkup(
      React.createElement(CheatTipVaultModal, {
        isOpen: true,
        savedCheatTips: [],
        customNotes: [sampleCard],
        onCreateCustomNote: () => {},
        onClose: () => {},
        onRemoveTip: () => {},
      })
    );
    expect(vaultHtml).toContain('data-testid="vault-export-md-btn"');
    expect(vaultHtml).toContain('data-testid="vault-export-print-btn"');
    expect(vaultHtml).toContain('自建测试大招');

    const sampleMath = MATH_QUESTIONS.find((q) => q.id === 'math_2014_q01')!;
    const analysisWithNotesHtml = renderToStaticMarkup(
      React.createElement(
        RoutineModalContext.Provider,
        {
          value: {
            openRoutine: () => {},
            openStudyRecords: () => {},
            progressMap: {
              [sampleMath.id]: {
                questionId: sampleMath.id,
                mastery: 0,
                attempts: 1,
                correctCount: 0,
                streak: 0,
                inKillPool: true,
                lastAnsweredAt: 1700000000000,
                nextReviewAt: 1700000000000,
                notes: ['#忘写 +C'],
              },
            },
            attemptHistory: [],
            addQuestionNote: () => {},
            removeQuestionNote: () => {},
          },
        },
        React.createElement(QuestionAnalysisPanel, {
          question: sampleMath,
          examFont: false,
        })
      )
    );
    expect(analysisWithNotesHtml).toContain('data-testid="question-mistake-reminder"');
    expect(analysisWithNotesHtml).toContain('上次踩坑提醒');
    expect(analysisWithNotesHtml).toContain('#忘写 +C');
    expect(analysisWithNotesHtml).toContain('data-testid="question-mistake-note-box"');
    expect(analysisWithNotesHtml).toContain('没分左右极限');
  });

  it('DeskPet persists showDeskPet toggle, renders when enabled, unmounts when disabled, and appears in SettingsModal', () => {
    const def = createDefaultAppState();
    expect(def.settings.showDeskPet).toBe(true);

    const disabledJson = exportStateJson({
      ...def,
      settings: { ...def.settings, showDeskPet: false },
    });
    expect(importStateJson(disabledJson).settings.showDeskPet).toBe(false);

    // Legacy backup without showDeskPet defaults cleanly to true
    const legacyObj = JSON.parse(disabledJson);
    delete legacyObj.settings.showDeskPet;
    expect(importStateJson(JSON.stringify(legacyObj)).settings.showDeskPet).toBe(true);

    expect(
      renderToStaticMarkup(
        React.createElement(DeskPet, {
          enabled: false,
          subject: 'math',
          mode: 'dashboard',
          combo: 0,
          todayCount: 0,
          onDisable: () => {},
        })
      )
    ).toBe('');

    const petHtml = renderToStaticMarkup(
      React.createElement(DeskPet, {
        enabled: true,
        subject: 'math',
        mode: 'smart',
        combo: 4,
        todayCount: 6,
        onDisable: () => {},
      })
    );
    expect(petHtml).toContain('data-testid="desk-pet-root"');
    expect(petHtml).toContain('data-testid="desk-pet-avatar"');
    expect(petHtml).toContain('data-testid="desk-pet-combo-badge"');
    expect(petHtml).toContain('<svg');

    const settingsHtml = renderToStaticMarkup(
      React.createElement(SettingsModal, {
        isOpen: true,
        appState: def,
        onClose: () => {},
        onUpdateSettings: () => {},
        onImportState: () => {},
        onResetState: () => {},
      })
    );
    expect(settingsHtml).toContain('data-testid="settings-toggle-deskpet"');
    expect(settingsHtml).toContain('学习小桌宠 · 渡渡');
  });
});

describe('v2.3 AI Socratic Diagnosis, Learner Memory & Adaptive Drills', () => {
  it('extracts hidden [[MEMORY_UPDATE]] cleanly, merges into LearnerProfileMemory, and survives export/import/WebDAV merge', () => {
    const rawReply = [
      '先看你刚错的两道极限题，我想先问你一个小问题：',
      '遇到 $e^{\\frac{1}{x}}$ 时，你第一步会直接代入 $x=0$，还是先拆成 $x\\to 0^+$ 和 $x\\to 0^-$？',
      '```json',
      '[[MEMORY_UPDATE:{"weakPoints":[{"topic":"分段点左右极限","moduleId":"math_limit","rootCause":"遇e^(1/x)易忘记分左右极限","severity":"high"}],"habits":["计算容易漏符号"],"strengths":["基本导数公式熟练"],"teachingStyle":"先画函数图像再给3步套路","summary":"定位到左右极限分界点漏判","recommendedFocus":{"moduleIds":["math_limit"],"routineIds":[],"questionTypes":["choice"],"difficulty":"foundation","rationale":"先用基础选择题巩固左右极限判别"}}]]',
      '```',
    ].join('\n');

    const { cleanText, patch } = extractMemoryPatchFromReply(rawReply);
    expect(cleanText).not.toContain('MEMORY_UPDATE');
    expect(cleanText).toContain('先拆成');
    expect(patch).not.toBeNull();

    const base = createDefaultAppState();
    const { next: mem1, addedCount } = applyMemoryPatch(base.learnerMemory, patch!, 'math', 1700001000000);
    expect(addedCount).toBeGreaterThanOrEqual(5);
    expect(mem1.weakPoints).toHaveLength(1);
    expect(mem1.weakPoints[0].topic).toBe('分段点左右极限');
    expect(mem1.recommendedFocus?.math?.difficulty).toBe('foundation');

    // Prompt summary renders cleanly
    const promptSummary = formatLearnerMemoryForPrompt(mem1, 'math');
    expect(promptSummary).toContain('分段点左右极限');
    expect(promptSummary).toContain('先画函数图像再给3步套路');

    // Storage round-trip + legacy backward compatibility + WebDAV merge
    const stateA = { ...base, learnerMemory: mem1 };
    const imported = importStateJson(exportStateJson(stateA));
    expect(imported.learnerMemory?.weakPoints[0].topic).toBe('分段点左右极限');

    const legacy = JSON.parse(exportStateJson(stateA));
    delete legacy.learnerMemory;
    expect(importStateJson(JSON.stringify(legacy)).learnerMemory?.weakPoints).toEqual([]);

    const { next: mem2 } = applyMemoryPatch(
      mem1,
      {
        weakPoints: [
          {
            topic: '分段点左右极限',
            moduleId: 'math_limit',
            rootCause: '已掌握分段拆解，偶尔算错符号',
            severity: 'improving',
          },
        ],
        habits: ['审题需圈出区间端点'],
      },
      'math',
      1700002000000
    );
    const merged = mergeStudyState(stateA, { ...base, learnerMemory: mem2 });
    expect(merged.learnerMemory?.weakPoints).toHaveLength(1);
    expect(merged.learnerMemory?.weakPoints[0].severity).toBe('improving');
    expect(merged.learnerMemory?.habits).toContain('审题需圈出区间端点');
    expect(merged.learnerMemory?.habits).toContain('计算容易漏符号');
  });

  it('builds recent practice handoff bundle, selects adaptive real bank drills, and parses AI custom variant questions', () => {
    const sampleQ1 = MATH_QUESTIONS.find((q) => q.moduleId === 'math_limit' && q.questionType === 'choice')!;
    const sampleQ2 = MATH_QUESTIONS.find((q) => q.moduleId === 'math_deriv' && q.questionType === 'choice')!;
    const state = {
      ...createDefaultAppState(),
      progressMap: {
        [sampleQ1.id]: {
          questionId: sampleQ1.id,
          mastery: 0 as const,
          attempts: 1,
          correctCount: 0,
          streak: 0,
          inKillPool: true,
          lastAnsweredAt: 1700001000000,
          nextReviewAt: 1700001000000,
          userAnswer: 'A',
          notes: ['#没分左右极限'],
        },
      },
      attemptHistory: [
        {
          id: 'att_1',
          questionId: sampleQ1.id,
          subject: 'math' as const,
          year: sampleQ1.year,
          number: sampleQ1.number,
          moduleId: sampleQ1.moduleId,
          moduleName: sampleQ1.moduleName,
          questionType: sampleQ1.questionType,
          tier: 'forgot' as const,
          mode: 'normal' as const,
          userAnswer: 'A',
          expectedAnswer: sampleQ1.answer,
          knowledgePoints: ['左右极限'],
          answeredAt: 1700001000000,
        },
        {
          id: 'att_2',
          questionId: sampleQ2.id,
          subject: 'math' as const,
          year: sampleQ2.year,
          number: sampleQ2.number,
          moduleId: sampleQ2.moduleId,
          moduleName: sampleQ2.moduleName,
          questionType: sampleQ2.questionType,
          tier: 'mastered' as const,
          mode: 'normal' as const,
          userAnswer: sampleQ2.answer,
          expectedAnswer: sampleQ2.answer,
          knowledgePoints: ['基本求导'],
          answeredAt: 1700000900000,
        },
      ],
    };

    const bundle = buildRecentPracticeBundle('math', MATH_QUESTIONS, state, { limit: 6 });
    expect(bundle.entries).toHaveLength(2);
    expect(bundle.wrongCount).toBe(1);
    expect(bundle.promptText).toContain('#没分左右极限');

    const { next: memory } = applyMemoryPatch(
      state.learnerMemory,
      {
        weakPoints: [
          {
            topic: '极限与连续',
            moduleId: 'math_limit',
            rootCause: '等价无穷小误用',
            severity: 'high',
          },
        ],
        recommendedFocus: {
          moduleIds: ['math_limit'],
          routineIds: [],
          questionTypes: ['choice'],
          difficulty: 'foundation',
          rationale: '用基础选择题打牢极限底子',
        },
      },
      'math',
      1700001500000
    );

    const drill = buildAdaptiveDrillSet('math', MATH_QUESTIONS, state, memory, 6, 1700500000000);
    expect(drill.questions).toHaveLength(6);
    expect(drill.questions.some((q) => q.moduleId === 'math_limit')).toBe(true);
    expect(drill.rationale).toContain('打牢极限底子');

    const rawAiJson = JSON.stringify([
      {
        questionType: 'choice',
        moduleId: 'math_limit',
        targetReason: '专练分段点左右极限',
        stem: String.raw`当 $x \to 0^+$ 时，$\lim_{x\to 0^+} e^{\frac{1}{x}} =$（）`,
        options: ['0', '1', String.raw`$+\infty$`, '不存在且振荡'],
        answer: 'C',
        analysis: String.raw`当 $x\to 0^+$ 时，$\frac{1}{x}\to +\infty$，故 $e^{\frac{1}{x}}\to +\infty$。`,
        cheatTip: '正趋正无穷，负趋零',
      },
    ]);
    const parsedQs = parseGeneratedAdaptiveQuestions(rawAiJson, 'math', 1700003000000);
    expect(parsedQs).toHaveLength(1);
    expect(parsedQs[0].options[2]).toContain('C.');
    expect(parsedQs[0].answer).toBe('C');
    expect(parsedQs[0].cheatTip).toContain('专练分段点左右极限');

    // Tutor SSR renders profile button, handoff card, and adaptive drill triggers cleanly
    const tutorHtml = renderToStaticMarkup(
      React.createElement(Tutor, {
        subject: 'math',
        bank: MATH_QUESTIONS,
        state: { ...state, learnerMemory: memory },
        learnerMemory: memory,
        settings: coachDefaults,
        change: () => {},
        summary: '近七天测试',
        onUpdateMemory: () => {},
        onLaunchAdaptiveDrill: () => {},
      })
    );
    expect(tutorHtml).toContain('data-testid="tutor-memory-btn"');
    expect(tutorHtml).toContain('data-testid="tutor-handoff-card"');
    expect(tutorHtml).toContain('data-testid="tutor-handoff-batch-btn"');
    expect(tutorHtml).toContain('data-testid="tutor-launch-adaptive-bank"');
    expect(tutorHtml).toContain('data-testid="tutor-launch-adaptive-ai"');
  });
});
