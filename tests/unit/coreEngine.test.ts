import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import katex from 'katex';
import type { ErrorSubTag, Question } from '../../src/types/question';
import type { QuestionProgress } from '../../src/types/storage';
import { STORAGE_KEY } from '../../src/types/storage';
import {
  createDefaultAppState,
  exportStateJson,
  importStateJson,
  loadAppState,
  saveAppState,
  type StorageLike,
} from '../../src/lib/storage';
import {
  ENG_MODULES,
  MATH_MODULES,
  buildMockExamPaper,
  buildModuleBlastQueue,
  buildSmartTrainingQueue,
  calculateSubjectEstimate,
  evaluateMockExam,
  getKillPoolQuestions,
  getRankInfo,
  getT3StrategicReminder,
} from '../../src/lib/roiEngine';
import {
  applySelfAssessment,
  gradeBankedCloze,
  gradeErrorCorrection,
  gradeObjective,
  parseErrorCorrSpans,
} from '../../src/lib/grading';
import {
  playCorrectChord,
  playKillSweep,
  playWrongTone,
  resetAudioContextForTests,
} from '../../src/lib/audio';
import {
  normalizeLatex,
  normalizeMathExpr,
  splitMathSegments,
} from '../../src/lib/latex';
import {
  ALL_CHEATSHEETS,
  ENG_CHEATSHEETS,
  ERROR_CORR_TRICKS,
  MATH_CHEATSHEETS,
  getCheatsheetByModule,
  getErrorCorrTrickByTag,
} from '../../src/data/cheatsheets';

const ROOT = path.resolve(__dirname, '../..');
const mathQuestions: Question[] = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'src/data/math_questions.json'), 'utf-8')
);
const engQuestions: Question[] = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'src/data/eng_questions.json'), 'utf-8')
);

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    store,
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  resetAudioContextForTests();
});

describe('storage.ts', () => {
  it('safely falls back to defaults in Node SSR when localStorage is absent', () => {
    const state = loadAppState();
    expect(state.version).toBe(1);
    expect(state.combo).toBe(0);
    expect(state.xp).toBe(0);
    expect(() => saveAppState(state)).not.toThrow();
  });

  it('persists and restores AppState via localStorage without overwriting corrupt data on read', () => {
    const mem = createMemoryStorage();
    vi.stubGlobal('localStorage', mem);

    const state = createDefaultAppState();
    state.combo = 5;
    state.bestCombo = 8;
    state.xp = 240;
    state.settings.theme = 'dark';
    state.progressMap['math_2025_q01'] = {
      questionId: 'math_2025_q01',
      mastery: 1,
      attempts: 1,
      correctCount: 1,
      streak: 1,
      inKillPool: false,
      lastAnsweredAt: 1700000000000,
      nextReviewAt: 1700600000000,
      userAnswer: 'B',
      notes: ['#秒杀'],
    };

    saveAppState(state);
    const loaded = loadAppState();
    expect(loaded).toEqual(state);

    // Corrupt raw JSON should not be overwritten by loadAppState()
    const corruptRaw = '{"version": 99, "bad": true}';
    mem.setItem(STORAGE_KEY, corruptRaw);
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fallback = loadAppState();
    expect(fallback).toEqual(createDefaultAppState());
    expect(mem.getItem(STORAGE_KEY)).toBe(corruptRaw);
    warnSpy.mockRestore();
  });

  it('supports exportStateJson / importStateJson round-trip and legacy JSON without xp', () => {
    const state = createDefaultAppState();
    state.combo = 3;
    state.bestCombo = 6;
    state.xp = 150;
    const raw = exportStateJson(state);
    expect(importStateJson(raw)).toEqual(state);

    const legacyObj = JSON.parse(raw) as Record<string, unknown>;
    delete legacyObj.xp;
    const importedLegacy = importStateJson(JSON.stringify(legacyObj));
    expect(importedLegacy.xp).toBe(0);
    expect(importedLegacy.combo).toBe(3);
  });

  it('rejects malformed JSON and schema violations with descriptive errors', () => {
    const valid = createDefaultAppState();
    const cases: Array<[string, RegExp]> = [
      ['', /empty/i],
      ['{bad json', /syntax error/i],
      ['[]', /plain object/i],
      [JSON.stringify({ ...valid, version: 2 }), /version/i],
      [JSON.stringify({ ...valid, combo: -1 }), /combo/i],
      [JSON.stringify({ ...valid, bestCombo: 1.5 }), /bestCombo/i],
      [JSON.stringify({ ...valid, xp: -10 }), /xp/i],
      [JSON.stringify({ ...valid, settings: { ...valid.settings, theme: 'blue' } }), /theme/i],
      [
        JSON.stringify({
          ...valid,
          progressMap: {
            q1: {
              questionId: 'q1',
              mastery: 0.7,
              attempts: 1,
              correctCount: 0,
              streak: 0,
              inKillPool: false,
              lastAnsweredAt: 1,
              nextReviewAt: 2,
              notes: [],
            },
          },
        }),
        /mastery/i,
      ],
      [
        JSON.stringify({
          ...valid,
          progressMap: {
            q1: {
              questionId: 'q2',
              mastery: 1,
              attempts: 1,
              correctCount: 1,
              streak: 1,
              inKillPool: false,
              lastAnsweredAt: 1,
              nextReviewAt: 2,
              notes: [],
            },
          },
        }),
        /match map key/i,
      ],
      [
        JSON.stringify({
          ...valid,
          progressMap: {
            q1: {
              questionId: 'q1',
              mastery: 1,
              attempts: 1,
              correctCount: 1,
              streak: 1,
              inKillPool: false,
              lastAnsweredAt: 1,
              nextReviewAt: 2,
              notes: [123],
            },
          },
        }),
        /notes/i,
      ],
      [
        JSON.stringify({
          ...valid,
          mockHistory: [{ id: 'm1', subject: 'math', year: 2025, completedAt: 1, durationSec: 10, totalScore: 100, maxScore: 0, target120Gap: 20, moduleBreakdown: {}, weakModules: [], answers: {} }],
        }),
        /maxScore/i,
      ],
    ];

    for (const [payload, pattern] of cases) {
      expect(() => importStateJson(payload)).toThrow(pattern);
    }
  });

  it('rejects prototype-polluting keys and non-integer years in JSON imports', () => {
    const base = createDefaultAppState();
    const baseJson = JSON.stringify(base);

    const protoProgressPayload = baseJson.replace(
      '"progressMap":{}',
      '"progressMap":{"__proto__":{"questionId":"__proto__","mastery":1,"attempts":1,"correctCount":1,"streak":1,"inKillPool":false,"lastAnsweredAt":1,"nextReviewAt":2,"notes":[]}}'
    );
    expect(() => importStateJson(protoProgressPayload)).toThrow(/forbidden key "__proto__" in "progressMap"/i);

    const ctorProgressPayload = baseJson.replace(
      '"progressMap":{}',
      '"progressMap":{"constructor":{"questionId":"constructor","mastery":1,"attempts":1,"correctCount":1,"streak":1,"inKillPool":false,"lastAnsweredAt":1,"nextReviewAt":2,"notes":[]}}'
    );
    expect(() => importStateJson(ctorProgressPayload)).toThrow(/forbidden key "constructor"/i);

    const protoBreakdownPayload = baseJson.replace(
      '"mockHistory":[]',
      '"mockHistory":[{"id":"m1","subject":"math","year":2025,"completedAt":1,"durationSec":10,"totalScore":120,"maxScore":150,"target120Gap":-30,"moduleBreakdown":{"__proto__":{"earned":5,"max":10}},"weakModules":[],"answers":{}}]'
    );
    expect(() => importStateJson(protoBreakdownPayload)).toThrow(/forbidden key "__proto__" in "mockHistory\[0\]\.moduleBreakdown"/i);

    const protoAnswersPayload = baseJson.replace(
      '"mockHistory":[]',
      '"mockHistory":[{"id":"m1","subject":"math","year":2025,"completedAt":1,"durationSec":10,"totalScore":120,"maxScore":150,"target120Gap":-30,"moduleBreakdown":{},"weakModules":[],"answers":{"__proto__":"A"}}]'
    );
    expect(() => importStateJson(protoAnswersPayload)).toThrow(/forbidden key "__proto__" in "mockHistory\[0\]\.answers"/i);

    const floatVocabYear = JSON.stringify({
      ...base,
      vocabBook: [
        {
          id: 'v1',
          word: 'abandon',
          meaning: '放弃',
          exampleSentence: 'Do not abandon hope.',
          sourceQuestionId: 'eng_2025_q01',
          year: 2025.5,
          addedAt: 1,
          reviewCount: 0,
          mastered: false,
        },
      ],
    });
    expect(() => importStateJson(floatVocabYear)).toThrow(/year.*integer/i);

    const floatMockYear = JSON.stringify({
      ...base,
      mockHistory: [
        {
          id: 'm1',
          subject: 'math',
          year: 2025.5,
          completedAt: 1,
          durationSec: 10,
          totalScore: 120,
          maxScore: 150,
          target120Gap: -30,
          moduleBreakdown: {},
          weakModules: [],
          answers: {},
        },
      ],
    });
    expect(() => importStateJson(floatMockYear)).toThrow(/year.*integer/i);
  });
});

describe('roiEngine.ts', () => {
  it('matches exact module definitions and 150-pt fullScore sums with JSON corpus', () => {
    expect(MATH_MODULES).toHaveLength(8);
    expect(MATH_MODULES.reduce((s, m) => s + m.fullScore, 0)).toBe(150);

    expect(ENG_MODULES).toHaveLength(7);
    expect(ENG_MODULES.reduce((s, m) => s + m.fullScore, 0)).toBe(150);
    const legacyMod = ENG_MODULES.find((m) => m.id === 'eng_legacy_grammar');
    expect(legacyMod?.fullScore).toBe(0);
    expect(legacyMod?.isBonusPool).toBe(true);

    for (const mod of MATH_MODULES) {
      const sample = mathQuestions.find((q) => q.moduleId === mod.id);
      expect(sample, mod.id).toBeDefined();
      expect(sample?.moduleName).toBe(mod.name);
      expect(sample?.roiTier).toBe(mod.roiTier);
    }
    for (const mod of ENG_MODULES) {
      const sample = engQuestions.find((q) => q.moduleId === mod.id);
      expect(sample, mod.id).toBeDefined();
      expect(sample?.moduleName).toBe(mod.name);
      expect(sample?.roiTier).toBe(mod.roiTier);
    }
  });

  it('computes continuous Lv.1-Lv.5 ranks across all threshold boundaries', () => {
    expect(getRankInfo('math', 0)).toMatchObject({ level: 1, title: '专科萌新', isAbove120: false, progressPct: 0 });
    expect(getRankInfo('math', 40.5)).toMatchObject({ level: 1, title: '专科萌新', isAbove120: false });
    expect(getRankInfo('math', 41)).toMatchObject({ level: 2, title: '等价无穷小新星', isAbove120: false });
    expect(getRankInfo('math', 70.9)).toMatchObject({ level: 2, title: '等价无穷小新星', isAbove120: false });
    expect(getRankInfo('math', 71)).toMatchObject({ level: 3, title: '洛必达剑客', isAbove120: false });
    expect(getRankInfo('math', 95.9)).toMatchObject({ level: 3, title: '洛必达剑客', isAbove120: false });
    expect(getRankInfo('math', 96)).toMatchObject({ level: 4, title: '微积分宗师', isAbove120: false });
    expect(getRankInfo('math', 119.5)).toMatchObject({ level: 4, title: '微积分宗师', isAbove120: false });
    expect(getRankInfo('math', 120)).toMatchObject({ level: 5, title: '120分上岸战神', isAbove120: true, progressPct: 0 });
    expect(getRankInfo('math', 150)).toMatchObject({ level: 5, title: '120分上岸战神', isAbove120: true, progressPct: 100 });

    expect(getRankInfo('eng', 20)).toMatchObject({ level: 1, title: '词汇学徒', isAbove120: false });
    expect(getRankInfo('eng', 55)).toMatchObject({ level: 2, title: '十选五刺客', isAbove120: false });
    expect(getRankInfo('eng', 80)).toMatchObject({ level: 3, title: '改错猎人', isAbove120: false });
    expect(getRankInfo('eng', 105)).toMatchObject({ level: 4, title: '阅读狙击手', isAbove120: false });
    expect(getRankInfo('eng', 125)).toMatchObject({ level: 5, title: '120分上岸战神', isAbove120: true });
  });

  it('calibrates subject estimate within 0..150, respects killed items, and prevents legacy grammar inflation', () => {
    // 0 progress stays 0 even with combo = 10
    const emptyMath = calculateSubjectEstimate('math', mathQuestions, {}, 10);
    expect(emptyMath.totalEstimated).toBe(0);

    // Master all English legacy grammar items -> totalEstimated still 0, masteredCount = 440
    const legacyProgress: Record<string, QuestionProgress> = {};
    for (const q of engQuestions.filter((x) => x.moduleId === 'eng_legacy_grammar')) {
      legacyProgress[q.id] = {
        questionId: q.id,
        mastery: 1,
        attempts: 1,
        correctCount: 1,
        streak: 1,
        inKillPool: false,
        lastAnsweredAt: 1000,
        nextReviewAt: 2000,
        notes: [],
      };
    }
    const legacyEst = calculateSubjectEstimate('eng', engQuestions, legacyProgress, 10);
    expect(legacyEst.totalEstimated).toBe(0);
    expect(legacyEst.moduleEstimates['eng_legacy_grammar'].estimated).toBe(0);
    expect(legacyEst.moduleEstimates['eng_legacy_grammar'].masteredCount).toBe(440);
    expect(legacyEst.moduleEstimates['eng_legacy_grammar'].totalCount).toBe(440);

    // Full mastery on Math caps cleanly at 150
    const fullMathProgress: Record<string, QuestionProgress> = {};
    for (const q of mathQuestions) {
      fullMathProgress[q.id] = {
        questionId: q.id,
        mastery: 0.5,
        attempts: 3,
        correctCount: 3,
        streak: 3,
        inKillPool: false,
        killedAt: 5000, // killed items count permanently at 1.0
        lastAnsweredAt: 5000,
        nextReviewAt: 9000,
        notes: [],
      };
    }
    const fullMath = calculateSubjectEstimate('math', mathQuestions, fullMathProgress, 10);
    expect(fullMath.totalEstimated).toBe(150);
  });

  it('returns strategic reminder only for T3 questions', () => {
    const t3 = mathQuestions.find((q) => q.roiTier === 'T3')!;
    const t0 = mathQuestions.find((q) => q.roiTier === 'T0')!;
    expect(getT3StrategicReminder(t3)).toContain('T3');
    expect(getT3StrategicReminder(t0)).toBeNull();
  });

  it('builds Smart Training Queue respecting ROI ratios, due kill-pool priority, and verified answers', () => {
    const now = 1_700_000_000_000;
    const dueId = 'math_2025_q01';
    const progressMap: Record<string, QuestionProgress> = {
      [dueId]: {
        questionId: dueId,
        mastery: 0,
        attempts: 1,
        correctCount: 0,
        streak: 0,
        inKillPool: true,
        lastAnsweredAt: now - 100_000,
        nextReviewAt: now - 1_000,
        notes: [],
      },
    };

    const mathQueue = buildSmartTrainingQueue('math', mathQuestions, progressMap, 20, now);
    expect(mathQueue).toHaveLength(20);
    expect(new Set(mathQueue.map((q) => q.id)).size).toBe(20);
    expect(mathQueue.every((q) => q.hasVerifiedAnswer !== false)).toBe(true);
    expect(mathQueue[0].id).toBe(dueId);

    const tierCount = (t: string) => mathQueue.filter((q) => q.roiTier === t).length;
    expect(tierCount('T0')).toBe(11); // 55% of 20
    expect(tierCount('T1')).toBe(7); // 35% of 20
    expect(tierCount('T2') + tierCount('T3')).toBe(2); // 10% combined

    // English has zero T3 items: deterministic backfill must still return 12 unique items
    const engQueue = buildSmartTrainingQueue('eng', engQuestions, {}, 12, now);
    expect(engQueue).toHaveLength(12);
    expect(new Set(engQueue.map((q) => q.id)).size).toBe(12);
    expect(engQueue.every((q) => q.hasVerifiedAnswer !== false)).toBe(true);
  });

  it('builds exact queue length for counts 1..20 (including 10), floors floats, and guards non-finite counts', () => {
    const now = 1_700_000_000_000;
    for (let c = 1; c <= 20; c++) {
      const mQueue = buildSmartTrainingQueue('math', mathQuestions, {}, c, now);
      expect(mQueue, `math count=${c}`).toHaveLength(c);
      expect(new Set(mQueue.map((q) => q.id)).size, `math unique count=${c}`).toBe(c);

      const eQueue = buildSmartTrainingQueue('eng', engQuestions, {}, c, now);
      expect(eQueue, `eng count=${c}`).toHaveLength(c);
      expect(new Set(eQueue.map((q) => q.id)).size, `eng unique count=${c}`).toBe(c);
    }

    expect(buildSmartTrainingQueue('math', mathQuestions, {}, 12.7, now)).toHaveLength(12);
    expect(buildSmartTrainingQueue('math', mathQuestions, {}, 0.5, now)).toEqual([]);
    expect(buildSmartTrainingQueue('math', mathQuestions, {}, Number.NaN, now)).toEqual([]);
    expect(buildSmartTrainingQueue('math', mathQuestions, {}, Number.POSITIVE_INFINITY, now)).toEqual([]);
    expect(buildSmartTrainingQueue('math', mathQuestions, {}, -5, now)).toEqual([]);
  });

  it('filters Module Blast Queue by subTag, unmasteredOnly, and yearOrder', () => {
    const progressMap: Record<string, QuestionProgress> = {
      eng_2011_q95: {
        questionId: 'eng_2011_q95',
        mastery: 1,
        attempts: 1,
        correctCount: 1,
        streak: 1,
        inKillPool: false,
        lastAnsweredAt: 1000,
        nextReviewAt: 2000,
        notes: [],
      },
    };
    const filtered = buildModuleBlastQueue('eng', engQuestions, progressMap, {
      moduleId: 'eng_error',
      subTag: '非谓语动词',
      unmasteredOnly: true,
      yearOrder: 'desc',
    });
    expect(filtered.length).toBeGreaterThan(20);
    expect(filtered.some((q) => q.id === 'eng_2011_q95')).toBe(false);
    expect(filtered.every((q) => q.subTag === '非谓语动词')).toBe(true);
    for (let i = 1; i < filtered.length; i++) {
      expect(filtered[i - 1].year >= filtered[i].year).toBe(true);
    }
  });

  it('evaluates Mock Exams dynamically (150 for math_2010, 150 for math_2025/eng, unverified tracking in math_2019)', () => {
    const paper2010 = buildMockExamPaper('math', 2010, mathQuestions);
    expect(paper2010).toHaveLength(52);
    expect(paper2010.find((q) => q.number === 50)?.score).toBe(8);
    expect(paper2010.find((q) => q.number === 51)?.score).toBe(8);
    expect(paper2010.find((q) => q.number === 52)?.score).toBe(9);
    const eval2010 = evaluateMockExam('math', 2010, paper2010, {});
    expect(eval2010.maxScore).toBe(150);
    expect(eval2010.totalScore).toBe(0);
    expect(eval2010.target120Gap).toBe(120);
    expect(eval2010.diagnosticReport.reached120).toBe(false);

    const paper2019 = buildMockExamPaper('math', 2019, mathQuestions);
    const eval2019 = evaluateMockExam('math', 2019, paper2019, {
      math_2019_q05: 'A',
    });
    // 3 unverified 2-pt choice questions are excluded from maxScore so students aren't penalized
    expect(eval2019.maxScore).toBe(144);
    expect(eval2019.unverifiedQuestionIds).toEqual([
      'math_2019_q05',
      'math_2019_q15',
      'math_2019_q25',
    ]);
    expect(eval2019.diagnosticReport.unverifiedNote).toContain('math_2019_q05');

    // Answering all verified questions in math_2019 scores 144/144 with 0 weak modules
    const fullMath2019: Record<string, string> = {};
    for (const q of paper2019) {
      if (q.hasVerifiedAnswer === false) continue;
      fullMath2019[q.id] = q.questionType === 'choice' ? q.answer : '__SELF__:mastered';
    }
    const eval2019Full = evaluateMockExam('math', 2019, paper2019, fullMath2019);
    expect(eval2019Full.totalScore).toBe(144);
    expect(eval2019Full.maxScore).toBe(144);
    expect(eval2019Full.weakModules).toEqual([]);

    // Full-score English 2025 mock reaches >= 120
    const eng2025 = buildMockExamPaper('eng', 2025, engQuestions);
    const fullAnswers: Record<string, string> = {};
    for (const q of eng2025) {
      if (['reading', 'tf', 'cloze', 'trans_choice', 'banked_cloze'].includes(q.questionType)) {
        fullAnswers[q.id] = q.answer;
      } else if (q.questionType === 'error_corr') {
        fullAnswers[q.id] = q.answer;
      } else {
        fullAnswers[q.id] = '__SELF__:mastered';
      }
    }
    const evalEng2025 = evaluateMockExam('eng', 2025, eng2025, fullAnswers);
    expect(evalEng2025.maxScore).toBe(150);
    expect(evalEng2025.totalScore).toBe(150);
    expect(evalEng2025.target120Gap).toBe(-30);
    expect(evalEng2025.diagnosticReport.reached120).toBe(true);
    expect(evalEng2025.weakModules).toEqual([]);

    // English 2020-2024 canonical mock exams also score 150/150 (including slash error_corr keys)
    for (const yr of [2020, 2021, 2022, 2023, 2024]) {
      const paper = buildMockExamPaper('eng', yr, engQuestions);
      const ansMap: Record<string, string> = {};
      for (const q of paper) {
        if (
          ['vocab_grammar', 'reading', 'tf', 'cloze', 'trans_choice', 'banked_cloze', 'error_corr'].includes(
            q.questionType
          )
        ) {
          ansMap[q.id] = q.answer;
        } else {
          ansMap[q.id] = '__SELF__:mastered';
        }
      }
      const ev = evaluateMockExam('eng', yr, paper, ansMap);
      expect(ev.maxScore, `eng_${yr} maxScore`).toBe(150);
      expect(ev.totalScore, `eng_${yr} totalScore`).toBe(150);
    }
  });

  it('orders Kill Pool questions by due review timestamp then streak', () => {
    const progressMap: Record<string, QuestionProgress> = {
      math_2025_q01: {
        questionId: 'math_2025_q01',
        mastery: 0.5,
        attempts: 2,
        correctCount: 1,
        streak: 1,
        inKillPool: true,
        lastAnsweredAt: 1000,
        nextReviewAt: 5000,
        notes: [],
      },
      math_2025_q02: {
        questionId: 'math_2025_q02',
        mastery: 0,
        attempts: 1,
        correctCount: 0,
        streak: 0,
        inKillPool: true,
        lastAnsweredAt: 1000,
        nextReviewAt: 2000,
        notes: ['#粗心'],
      },
    };
    const pool = getKillPoolQuestions('math', mathQuestions, progressMap);
    expect(pool.map((q) => q.id)).toEqual(['math_2025_q02', 'math_2025_q01']);
  });
});

describe('grading.ts', () => {
  it('grades objective questions including unverified items', () => {
    const verified = mathQuestions.find((q) => q.id === 'math_2025_q01')!;
    expect(gradeObjective(verified, verified.answer)).toMatchObject({
      isCorrect: true,
      scoreEarned: verified.score,
      unverified: false,
    });
    expect(gradeObjective(verified, `${verified.answer}. some option`).isCorrect).toBe(true);

    const wrongChoice = verified.answer === 'A' ? 'B' : 'A';
    expect(gradeObjective(verified, wrongChoice)).toMatchObject({
      isCorrect: false,
      scoreEarned: 0,
      unverified: false,
    });

    const unverified = mathQuestions.find((q) => q.id === 'math_2019_q05')!;
    expect(gradeObjective(unverified, 'A')).toMatchObject({
      isCorrect: false,
      scoreEarned: 0,
      unverified: true,
    });
  });

  it('grades a real 5-blank banked cloze passage from eng_questions.json', () => {
    const passageItems = engQuestions.filter(
      (q) => q.passageId === 'eng_2025_banked_cloze'
    );
    expect(passageItems).toHaveLength(5);
    const answersMap: Record<string, string> = {};
    passageItems.forEach((q, idx) => {
      answersMap[q.id] = idx < 3 ? q.answer : q.answer === 'A' ? 'B' : 'A';
    });
    const res = gradeBankedCloze(passageItems, answersMap);
    expect(res.correctCount).toBe(3);
    expect(res.totalCount).toBe(5);
    expect(res.totalScore).toBe(9);
    expect(res.maxScore).toBe(15);
  });

  it('parses Error Correction spans including restored eng_2026_q70 four-span layout', () => {
    const qNormal = engQuestions.find((q) => q.id === 'eng_2025_q61')!;
    const normalSpans = parseErrorCorrSpans(qNormal.stem).filter((s) => s.isSpan);
    expect(normalSpans.map((s) => s.letter)).toEqual(['A', 'B', 'C', 'D']);

    const q70 = engQuestions.find((q) => q.id === 'eng_2026_q70')!;
    const spans70 = parseErrorCorrSpans(q70.stem).filter((s) => s.isSpan);
    expect(spans70.map((s) => s.letter)).toEqual(['A', 'B', 'C', 'D']);
  });

  it('grades Error Correction 1pt/2pt partial credit and all corpus special formats', () => {
    const q2012_97 = engQuestions.find((q) => q.id === 'eng_2012_q97')!; // B|删掉, score 1.5
    expect(gradeErrorCorrection(q2012_97, 'b', '删掉')).toMatchObject({
      locationCorrect: true,
      fixCorrect: true,
      scoreEarned: 1.5,
    });
    expect(gradeErrorCorrection(q2012_97, 'B', 'delete').fixCorrect).toBe(true);
    expect(gradeErrorCorrection(q2012_97, 'B', '')).toMatchObject({
      locationCorrect: true,
      fixCorrect: false,
      scoreEarned: 0.75,
    });

    const q2020_98 = engQuestions.find((q) => q.id === 'eng_2020_q98')!; // B|will/shall have worked, score 1
    expect(gradeErrorCorrection(q2020_98, 'B', 'will have worked')).toMatchObject({
      fixCorrect: true,
      scoreEarned: 1,
    });
    expect(gradeErrorCorrection(q2020_98, 'B', 'shall have worked').fixCorrect).toBe(true);
    expect(gradeErrorCorrection(q2020_98, 'B', 'will').fixCorrect).toBe(false);

    const q2022_62 = engQuestions.find((q) => q.id === 'eng_2022_q62')!; // B|that/删掉, score 2
    expect(gradeErrorCorrection(q2022_62, 'B', 'that').scoreEarned).toBe(2);
    expect(gradeErrorCorrection(q2022_62, 'B', '删除').scoreEarned).toBe(2);
    expect(gradeErrorCorrection(q2022_62, 'B', 'which')).toMatchObject({
      locationCorrect: true,
      fixCorrect: false,
      scoreEarned: 1,
    });

    const q2023_62 = engQuestions.find((q) => q.id === 'eng_2023_q62')!; // A|is/has been, score 2
    expect(gradeErrorCorrection(q2023_62, 'A', 'is').scoreEarned).toBe(2);
    expect(gradeErrorCorrection(q2023_62, 'A', 'has been').scoreEarned).toBe(2);
    expect(gradeErrorCorrection(q2023_62, 'A', 'is been').fixCorrect).toBe(false);

    const q2017_98 = engQuestions.find((q) => q.id === 'eng_2017_q98')!; // C|(should) be appointed
    expect(gradeErrorCorrection(q2017_98, 'C', 'should be appointed').fixCorrect).toBe(true);
    expect(gradeErrorCorrection(q2017_98, 'C', 'be appointed').fixCorrect).toBe(true);

    const q2025_69 = engQuestions.find((q) => q.id === 'eng_2025_q69')!; // C|(should)be built
    expect(gradeErrorCorrection(q2025_69, 'C', 'should be built').fixCorrect).toBe(true);
    expect(gradeErrorCorrection(q2025_69, 'C', 'be built').fixCorrect).toBe(true);

    const q2016_93 = engQuestions.find((q) => q.id === 'eng_2016_q93')!; // A|the girls'
    expect(gradeErrorCorrection(q2016_93, 'A', 'the girls’').fixCorrect).toBe(true);
    expect(gradeErrorCorrection(q2016_93, 'C', "the girls'")).toMatchObject({
      locationCorrect: false,
      fixCorrect: true,
      scoreEarned: 0,
    });
  });

  it('passes canonical round-trip grading on all 160 corpus error_corr items while rejecting invalid fixes', () => {
    const errorCorrItems = engQuestions.filter((q) => q.questionType === 'error_corr');
    expect(errorCorrItems).toHaveLength(160);

    for (const q of errorCorrItems) {
      const pipeIdx = q.answer.indexOf('|');
      expect(pipeIdx, q.id).toBeGreaterThan(0);
      const letter = q.answer.slice(0, pipeIdx);
      const fix = q.answer.slice(pipeIdx + 1);
      const res = gradeErrorCorrection(q, letter, fix);
      expect(res.locationCorrect, `${q.id} location`).toBe(true);
      expect(res.fixCorrect, `${q.id} fix (${fix})`).toBe(true);
      expect(res.scoreEarned, `${q.id} score`).toBe(q.score);
    }

    const q2023_62 = engQuestions.find((q) => q.id === 'eng_2023_q62')!;
    expect(gradeErrorCorrection(q2023_62, 'A', 'is been').fixCorrect).toBe(false);
    expect(gradeErrorCorrection(q2023_62, 'A', '').fixCorrect).toBe(false);
  });

  it('requires spaced correct reviews for graduation', () => {
    const t0 = 1_700_000_000_000;
    const forgot = applySelfAssessment(undefined, 'forgot', 'normal', 'math_2025_q41', t0);
    expect(forgot.mastery).toBe(0);
    expect(forgot.streak).toBe(0);
    expect(forgot.inKillPool).toBe(true);

    const hour = 3600_000;
    const early = applySelfAssessment(forgot, 'mastered', 'kill_pool', undefined, t0 + 19*hour);
    expect(early.streak).toBe(0);
    expect(early.correctCount).toBe(1);
    const s1 = applySelfAssessment(early, 'mastered', 'kill_pool', undefined, t0 + 39*hour);
    expect(s1.streak).toBe(1);
    expect(s1.inKillPool).toBe(true);
    expect(s1.killedAt).toBeUndefined();

    const s2 = applySelfAssessment(s1, 'mastered', 'kill_pool', undefined, t0 + 63*hour);
    expect(s2.streak).toBe(2);
    expect(s2.inKillPool).toBe(true);

    // Reset if forgot mid-streak
    const reset = applySelfAssessment(s2, 'forgot', 'kill_pool', undefined, t0 + 87*hour);
    expect(reset.streak).toBe(0);
    expect(reset.inKillPool).toBe(true);

    // Rebuild 3 streak -> kill!
    const r1 = applySelfAssessment(reset, 'mastered', 'kill_pool', undefined, t0 + 111*hour);
    const r2 = applySelfAssessment(r1, 'mastered', 'kill_pool', undefined, t0 + 135*hour);
    const killed = applySelfAssessment(r2, 'mastered', 'kill_pool', undefined, t0 + 159*hour);
    expect(killed.streak).toBe(3);
    expect(killed.inKillPool).toBe(false);
    expect(killed.mastery).toBe(1);
    expect(killed.killedAt).toBe(t0 + 159*hour);

    // Normal half assessment
    const half = applySelfAssessment(undefined, 'half', 'normal', 'math_2025_q42', t0);
    expect(half.mastery).toBe(0.5);
    expect(half.inKillPool).toBe(false);
  });
});

describe('audio.ts', () => {
  it('gracefully no-ops in Node when window is undefined', () => {
    expect(() => playCorrectChord(1, false)).not.toThrow();
    expect(() => playKillSweep(false)).not.toThrow();
    expect(() => playWrongTone(false)).not.toThrow();
  });

  it('synthesizes combo-scaled frequencies and respects muted flag with stubbed AudioContext', () => {
    const freqs: number[] = [];
    class MockAudioContext {
      currentTime = 1.0;
      state = 'running';
      destination = {};
      resume = vi.fn().mockResolvedValue(undefined);
      close = vi.fn().mockResolvedValue(undefined);
      createOscillator() {
        return {
          type: 'sine',
          frequency: {
            setValueAtTime: (val: number) => freqs.push(val),
          },
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
        };
      }
      createGain() {
        return {
          gain: {
            setValueAtTime: vi.fn(),
            linearRampToValueAtTime: vi.fn(),
            exponentialRampToValueAtTime: vi.fn(),
          },
          connect: vi.fn(),
        };
      }
    }

    vi.stubGlobal('window', { AudioContext: MockAudioContext });

    playCorrectChord(1, true);
    expect(freqs).toHaveLength(0);

    playCorrectChord(1, false);
    const combo1Root = freqs[0];
    expect(freqs.length).toBe(6); // 3 notes * (fundamental + overtone)

    freqs.length = 0;
    playCorrectChord(5, false);
    const combo5Root = freqs[0];
    expect(freqs.length).toBe(8); // 4 notes (triad + crystal 9th) * 2
    expect(combo5Root).toBeGreaterThan(combo1Root);

    freqs.length = 0;
    playKillSweep(false);
    expect(freqs.length).toBe(8);

    freqs.length = 0;
    playWrongTone(false);
    expect(freqs.length).toBe(2);

    // Non-finite combo values clamp safely to base C5 chord (523.25 Hz)
    freqs.length = 0;
    playCorrectChord(Number.NaN, false);
    expect(freqs).toHaveLength(6);
    expect(freqs.every((f) => Number.isFinite(f))).toBe(true);
    expect(freqs[0]).toBeCloseTo(523.25, 2);

    freqs.length = 0;
    playCorrectChord(Number.POSITIVE_INFINITY, false);
    expect(freqs).toHaveLength(6);
    expect(freqs[0]).toBeCloseTo(523.25, 2);
  });
});

describe('latex.ts', () => {
  it('normalizes Unicode math, \\sgn, \\arccot, and 2023 quirk only inside delimiters', () => {
    const expr = normalizeMathExpr('∂z/∂x + ∑_{i=1}^∞ \\sgn(x) + \\arccot x');
    expect(expr).toContain('\\partial z');
    expect(expr).toContain('\\sum');
    expect(expr).toContain('\\infty');
    expect(expr).toContain('\\operatorname{sgn}(x)');
    expect(expr).toContain('\\operatorname{arccot} x');

    expect(() =>
      katex.renderToString(expr, { displayMode: false, strict: false, throwOnError: true })
    ).not.toThrow();

    const mixed = '提示：Δx → ∞ 时求 $\\sgn(x) + ∂u/∂x$ 的极限 ×2';
    const normalized = normalizeLatex(mixed);
    expect(normalized).toContain('提示：Δx → ∞');
    expect(normalized).toContain('极限 ×2');
    expect(normalized).toContain('$\\operatorname{sgn}(x) + \\partial u/\\partial x$');

    const quirked = '设 $f(x) = （ ）$';
    expect(normalizeLatex(quirked)).toBe('设 $f(x) $=（ ）');
  });

  it('splits Math inline/display segments and keeps all English currency $ intact', () => {
    const mathSample = '设 $a=1$ $b=2$ 且 $$\\int_0^1 x^2\\,dx$$$$\\sum_{n=1}^{\\infty}\\frac{1}{n^2}$$';
    const segs = splitMathSegments(mathSample, true);
    expect(segs.filter((s) => s.type === 'inline').map((s) => s.content)).toEqual(['a=1', 'b=2']);
    expect(segs.filter((s) => s.type === 'display')).toHaveLength(2);

    const currencyQuestions = engQuestions.filter((q) =>
      [q.passage, q.stem, q.options.join(' '), q.analysis].some((t) => t.includes('$'))
    );
    expect(currencyQuestions.length).toBeGreaterThan(0);
    for (const q of currencyQuestions) {
      for (const text of [q.passage, q.stem, ...q.options, q.analysis]) {
        if (!text) continue;
        const parsed = splitMathSegments(text, false);
        expect(parsed).toEqual([{ type: 'text', content: text }]);
      }
    }
  });
});

describe('cheatsheets.ts', () => {
  it('covers all 8 Math modules + 必记二级结论/常考图像/高分大招, 7 English modules, and 8 EC sub-tags with corpus parity', () => {
    expect(MATH_CHEATSHEETS).toHaveLength(11);
    expect(ENG_CHEATSHEETS).toHaveLength(7);
    expect(ALL_CHEATSHEETS).toHaveLength(18);
    expect(getCheatsheetByModule('math_shortcuts')).toBeDefined();
    expect(getCheatsheetByModule('math_graphs')).toBeDefined();
    expect(getCheatsheetByModule('math_jiang_tricks')).toBeDefined();

    for (const mod of MATH_MODULES) {
      const sheet = getCheatsheetByModule(mod.id);
      expect(sheet, mod.id).toBeDefined();
      expect(sheet?.moduleName).toBe(mod.name);
      expect(sheet?.roiTier).toBe(mod.roiTier);
      expect(sheet!.items.length).toBeGreaterThanOrEqual(3);
    }

    for (const mod of ENG_MODULES) {
      const sheet = getCheatsheetByModule(mod.id);
      expect(sheet, mod.id).toBeDefined();
      expect(sheet?.moduleName).toBe(mod.name);
      expect(sheet?.roiTier).toBe(mod.roiTier);
      expect(sheet!.items.length).toBeGreaterThanOrEqual(2);
    }

    const expectedTags: ErrorSubTag[] = [
      '非谓语动词',
      '定语从句',
      '主谓一致',
      '虚拟语气',
      '固定搭配',
      '时态语态',
      '代词与名词单复数',
      '连词与平行结构',
    ];
    expect(ERROR_CORR_TRICKS).toHaveLength(8);
    for (const tag of expectedTags) {
      const trick = getErrorCorrTrickByTag(tag);
      expect(trick, tag).toBeDefined();
      expect(trick!.traps.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('renders every Math cheatsheet formula via live KaTeX with throwOnError: true', () => {
    let formulaCount = 0;
    for (const sheet of MATH_CHEATSHEETS) {
      for (const item of sheet.items) {
        if (item.latex) {
          expect(
            () =>
              katex.renderToString(item.latex!, {
                displayMode: !!item.displayMode,
                strict: false,
                throwOnError: true,
              }),
            `${sheet.moduleId} -> ${item.title}`
          ).not.toThrow();
          formulaCount++;
        }
      }
    }
    expect(formulaCount).toBeGreaterThanOrEqual(30);
  });
});
