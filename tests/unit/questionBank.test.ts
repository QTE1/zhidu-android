import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import katex from 'katex';
import type { Question, ErrorSubTag } from '../../src/types/question';
import { ALL_ROUTINES, ROUTINES_BY_ID } from '../../src/data/routines';

const ROOT = path.resolve(__dirname, '../..');
const mathQuestions: Question[] = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'src/data/math_questions.json'), 'utf-8')
);
const engQuestions: Question[] = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'src/data/eng_questions.json'), 'utf-8')
);
const simQuestions: Question[] = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'src/data/eng_sim_banked_cloze.json'), 'utf-8')
);
const allEngQuestions = [...engQuestions, ...simQuestions];

const MATH_MODULES = [
  'math_limit',
  'math_deriv',
  'math_integral',
  'math_ode',
  'math_multi',
  'math_vector',
  'math_series',
  'math_proof_curve',
] as const;

const ENG_MODULES = [
  'eng_reading',
  'eng_fast_score',
  'eng_error',
  'eng_trans_ce',
  'eng_writing',
  'eng_cloze',
  'eng_legacy_grammar',
] as const;

const ERROR_SUB_TAGS: ErrorSubTag[] = [
  '非谓语动词',
  '定语从句',
  '主谓一致',
  '虚拟语气',
  '固定搭配',
  '时态语态',
  '代词与名词单复数',
  '连词与平行结构',
];

function assertBalancedLatex(text: string, context: string) {
  const escapedRemoved = text.replace(/\\\$/g, '');
  const displayMatches = escapedRemoved.match(/\$\$/g) ?? [];
  expect(displayMatches.length % 2, `${context}: unbalanced $$`).toBe(0);
  const withoutDisplay = escapedRemoved.replace(/\$\$[\s\S]*?\$\$/g, '');
  const inlineMatches = withoutDisplay.match(/\$/g) ?? [];
  expect(inlineMatches.length % 2, `${context}: unbalanced $`).toBe(0);
}

describe('Question Bank Schema & Coverage (2010–2026)', () => {
  it('has exact total counts: 900 Math + 1,537 English 真题 + 50 原创模拟 = 2,487 unique IDs', () => {
    expect(mathQuestions).toHaveLength(900);
    expect(engQuestions).toHaveLength(1537);
    expect(simQuestions).toHaveLength(50);
    const all = [...mathQuestions, ...allEngQuestions];
    const ids = new Set(all.map((q) => q.id));
    expect(ids.size).toBe(2487);
  });

  it('matches exact per-year and per-type distribution for Math (2010–2026)', () => {
    for (let yr = 2010; yr <= 2026; yr++) {
      const qs = mathQuestions.filter((q) => q.year === yr);
      const byType = (t: string) => qs.filter((q) => q.questionType === t).length;
      if (yr === 2010) {
        expect(qs).toHaveLength(52);
        expect(byType('choice')).toBe(30);
        expect(byType('fill')).toBe(10);
        expect(byType('calc')).toBe(9);
        expect(byType('app')).toBe(2);
        expect(byType('proof')).toBe(1);
      } else if (yr <= 2020) {
        expect(qs).toHaveLength(53);
        expect(byType('choice')).toBe(30);
        expect(byType('fill')).toBe(10);
        expect(byType('calc')).toBe(10);
        expect(byType('app')).toBe(2);
        expect(byType('proof')).toBe(1);
      } else {
        expect(qs).toHaveLength(53);
        expect(byType('choice')).toBe(25);
        expect(byType('fill')).toBe(15);
        expect(byType('calc')).toBe(10);
        expect(byType('app')).toBe(2);
        expect(byType('proof')).toBe(1);
      }
    }
  });

  it('matches exact per-year and per-type distribution for English (2010–2026 真题 + 原创模拟)', () => {
    const typeSum = (rows: Question[], t: string) => rows.filter((q) => q.questionType === t).length;
    expect(typeSum(engQuestions, 'vocab_grammar')).toBe(440);
    expect(typeSum(engQuestions, 'reading')).toBe(340);
    expect(typeSum(engQuestions, 'cloze')).toBe(340);
    expect(typeSum(engQuestions, 'tf')).toBe(30);
    expect(typeSum(engQuestions, 'trans_choice')).toBe(30);
    expect(typeSum(engQuestions, 'banked_cloze')).toBe(30);
    expect(typeSum(engQuestions, 'error_corr')).toBe(160);
    expect(typeSum(engQuestions, 'trans_ce')).toBe(150);
    expect(typeSum(engQuestions, 'writing')).toBe(17);
    // 原创模拟十选五：10 组 / 50 空，单独成批，不冒充真题年份。
    expect(typeSum(simQuestions, 'banked_cloze')).toBe(50);
    expect(simQuestions.every((q) => q.simulated === true && q.year === 0)).toBe(true);

    for (let yr = 2010; yr <= 2026; yr++) {
      const qs = engQuestions.filter((q) => q.year === yr);
      expect(qs).toHaveLength(yr <= 2020 ? 101 : 71);
    }
  });

  it('原创模拟十选五：10 组/50 空，答案在选项内且互异，10 选项互异，解析四段齐全', () => {
    const groups = new Map<string, Question[]>();
    for (const q of simQuestions) {
      if (!groups.has(q.passageId!)) groups.set(q.passageId!, []);
      groups.get(q.passageId!)!.push(q);
    }
    expect(groups.size).toBe(10);
    const realPassageEn = new Set(
      engQuestions.filter((q) => q.questionType === 'banked_cloze').map((q) => q.passage)
    );
    for (const [, rows] of groups) {
      expect(rows).toHaveLength(5);
      const answers = rows.map((q) => q.answer);
      expect(new Set(answers).size).toBe(5);
      const passageEn = rows[0].passage.split('【英文选词】')[1];
      expect(typeof passageEn).toBe('string');
      expect(realPassageEn.has(rows[0].passage)).toBe(false);
      for (const q of rows) {
        const letters = q.options.map((o) => o.slice(0, 1));
        expect(new Set(letters).size).toBe(10);
        expect(letters).toContain(q.answer);
        expect(q.passage).toContain(`[${q.number}]`);
        expect(q.analysis.trim().length).toBeGreaterThan(20);
        for (const tag of ['【对应句意】', '【选词思路】', '【选项排雷】']) {
          expect(q.analysis).toContain(tag);
        }
        expect(q.routineId).toBe('eng_banked_cloze');
        expect(q.moduleId).toBe('eng_fast_score');
        expect(Number.isFinite(passageEn?.length)).toBe(true);
      }
    }
  });

  it('populates all required non-empty fields and valid options cardinality on every item', () => {
    for (const q of [...mathQuestions, ...allEngQuestions]) {
      expect(q.id.trim().length).toBeGreaterThan(0);
      expect(['math', 'eng']).toContain(q.subject);
      if (q.simulated) {
        expect(q.year).toBe(0);
      } else {
        expect(q.year).toBeGreaterThanOrEqual(2010);
        expect(q.year).toBeLessThanOrEqual(2026);
      }
      expect(q.number).toBeGreaterThanOrEqual(1);
      expect(q.moduleId.trim().length).toBeGreaterThan(0);
      expect(q.moduleName.trim().length).toBeGreaterThan(0);
      expect(['T0', 'T1', 'T2', 'T3']).toContain(q.roiTier);
      expect(q.score).toBeGreaterThan(0);
      expect(q.stem.trim().length).toBeGreaterThan(0);
      expect(q.answer.trim().length).toBeGreaterThan(0);
      expect(q.analysis.trim().length).toBeGreaterThan(0);
      expect(q.cheatTip.trim().length).toBeGreaterThan(0);

      if (['choice', 'vocab_grammar', 'reading', 'cloze', 'trans_choice'].includes(q.questionType)) {
        expect(q.options).toHaveLength(4);
        for (const opt of q.options) {
          expect(opt.trim(), `${q.id} option format`).toMatch(/^[A-D]\.\s*\S+/);
          expect(opt.replace(/^[A-D]\.\s*/, '').trim().length, `${q.id} empty option`).toBeGreaterThan(0);
        }
      } else if (q.questionType === 'tf') {
        expect(q.options).toEqual(['A. True', 'B. False']);
      } else if (q.questionType === 'banked_cloze') {
        expect(q.options).toHaveLength(10);
        for (const opt of q.options) {
          expect(opt.trim(), `${q.id} option format`).toMatch(/^[A-J]\.\s*\S+/);
          expect(opt.replace(/^[A-J]\.\s*/, '').trim().length, `${q.id} empty option`).toBeGreaterThan(0);
        }
        expect(q.passage).toContain('【中文原文】');
        expect(q.passage).toContain('【英文选词】');
        expect(q.passage).toContain(`[${q.number}]`);
      } else if (q.questionType === 'error_corr') {
        expect(q.options).toHaveLength(4);
      } else {
        expect(q.options).toHaveLength(0);
      }

      if (['reading', 'cloze', 'tf', 'banked_cloze'].includes(q.questionType)) {
        expect(q.passage.trim().length).toBeGreaterThan(0);
        expect(q.passageId?.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('achieves 100% coverage of all 8 Math modules, 7 English modules, and 8 EC sub-tags', () => {
    for (const m of MATH_MODULES) {
      expect(mathQuestions.filter((q) => q.moduleId === m).length, m).toBeGreaterThan(0);
    }
    expect(mathQuestions.every((q) => (MATH_MODULES as readonly string[]).includes(q.moduleId))).toBe(true);

    for (const m of ENG_MODULES) {
      expect(engQuestions.filter((q) => q.moduleId === m).length, m).toBeGreaterThan(0);
    }
    expect(engQuestions.every((q) => (ENG_MODULES as readonly string[]).includes(q.moduleId))).toBe(true);

    const ecs = engQuestions.filter((q) => q.questionType === 'error_corr');
    expect(ecs).toHaveLength(160);
    for (const tag of ERROR_SUB_TAGS) {
      expect(ecs.filter((q) => q.subTag === tag).length, tag).toBeGreaterThan(0);
    }
    expect(ecs.every((q) => q.subTag && ERROR_SUB_TAGS.includes(q.subTag))).toBe(true);
  });

  it('normalizes all 160 Error Correction stems to [word] (A) and answers to <LETTER>|<CORRECTION>', () => {
    const ecs = engQuestions.filter((q) => q.questionType === 'error_corr');
    for (const q of ecs) {
      expect(q.answer, q.id).toMatch(/^[A-D]\|.+$/);
      const markers = [...q.stem.matchAll(/\[[^\]]+\]\s*\(([A-D])\)/g)].map((m) => m[1]);
      expect(markers, q.id).toEqual(['A', 'B', 'C', 'D']);
    }
  });

  it('honestly marks all documented upstream source anomalies and unverified answers', () => {
    const expectedUnverifiedMath = [
      'math_2019_q05',
      'math_2019_q15',
      'math_2019_q25',
      'math_2026_q21',
    ];
    const unverifiedMath = mathQuestions.filter((q) => q.hasVerifiedAnswer === false).map((q) => q.id);
    expect(unverifiedMath).toEqual(expectedUnverifiedMath);
    for (const id of expectedUnverifiedMath) {
      const q = mathQuestions.find((item) => item.id === id);
      expect(q?.sourceAnomaly?.length, id).toBeGreaterThan(0);
    }

    const expectedUnverifiedEng = [
      'eng_2010_q101',
      'eng_2011_q101',
      'eng_2012_q101',
      'eng_2013_q101',
      'eng_2015_q101',
      'eng_2017_q101',
      'eng_2018_q101',
    ];
    const unverifiedEng = engQuestions.filter((q) => q.hasVerifiedAnswer === false).map((q) => q.id);
    expect(unverifiedEng).toEqual(expectedUnverifiedEng);

    for (const id of ['eng_2015_q33', 'eng_2016_q93', 'eng_2026_q09', 'eng_2026_q10', 'eng_2026_q68']) {
      const q = engQuestions.find((item) => item.id === id);
      expect(q?.sourceAnomaly?.length, id).toBeGreaterThan(0);
    }
  });

  it('renders all Math $...$ and $$...$$ segments via live KaTeX with zero errors', () => {
    const mathSegRe = /(\$\$[\s\S]*?\$\$|\$(?:\\.|[^$\\])+\$)/g;
    let renderedCount = 0;
    for (const q of mathQuestions) {
      const fields: Array<[string, string]> = [
        ['stem', q.stem],
        ['options', q.options.join('\n')],
        ['answer', q.answer],
        ['analysis', q.analysis],
      ];
      for (const [field, text] of fields) {
        const matches = text.match(mathSegRe) ?? [];
        for (const seg of matches) {
          const displayMode = seg.startsWith('$$') && seg.endsWith('$$');
          const inner = displayMode ? seg.slice(2, -2) : seg.slice(1, -1);
          expect(
            () => katex.renderToString(inner, { displayMode, strict: false, throwOnError: true }),
            `${q.id} ${field}: ${seg}`
          ).not.toThrow();
          renderedCount++;
        }
      }
    }
    expect(renderedCount).toBeGreaterThan(6000);
  }, 20000);

  it('has zero leaked Directions fragments, PDF footers, or mid-sentence passage splits in English', () => {
    const leakedDirPattern =
      /Directions:|You should choose|Answer Sheet|write the corresponding letter|paragraph meaningful|Afor True|A for True|marked A\s*,\s*B/i;
    const footerPattern = /(?:^|\n)\s*(?:\d{1,3}\s*[•·]\s*(?:20\d{2})?|\d{3})\s*(?:\n|$)/;

    for (const q of engQuestions) {
      if (['reading', 'cloze', 'tf', 'banked_cloze'].includes(q.questionType)) {
        expect(q.passage, `${q.id} passage leaked Directions`).not.toMatch(leakedDirPattern);
      }
      for (const [field, text] of [
        ['passage', q.passage],
        ['stem', q.stem],
        ['answer', q.answer],
        ['analysis', q.analysis],
      ] as const) {
        expect(text, `${q.id} ${field} leaked PDF footer`).not.toMatch(footerPattern);
      }
    }

    const q12_62 = engQuestions.find((q) => q.id === 'eng_2012_q62');
    expect(q12_62?.options[2]).toBe('C. Because Mrs. Morris lived all by herself.');
    expect(q12_62?.options[3]).toBe('D. Because of all the reasons mentioned in A, B and C.');

    expect(engQuestions.find((q) => q.id === 'eng_2015_q61')?.passage).toContain('Washington D.C.');
    expect(engQuestions.find((q) => q.id === 'eng_2015_q76')?.passage).toContain('received a B.');
    expect(engQuestions.find((q) => q.id === 'eng_2020_q66')?.passage).toContain('receive A or B.');
    expect(engQuestions.find((q) => q.id === 'eng_2021_q16')?.passage).toContain('Nathan C. Pettit');
    expect(engQuestions.find((q) => q.id === 'eng_2026_q08')?.options).toEqual([
      'A. She organized volunteer recruitment campaigns.',
      "B. She wrote articles about Bolivia's traditional culture.",
      'C. She translated many WFP materials into Spanish.',
      'D. She filmed interviews using her photojournalism skills.',
    ]);
  });

  it('correctly routes Math ROI edge cases and English EC sub-tags', () => {
    expect(mathQuestions.find((q) => q.id === 'math_2020_q41')?.moduleId).toBe('math_limit');
    expect(mathQuestions.find((q) => q.id === 'math_2010_q07')?.moduleId).toBe('math_deriv');

    expect(engQuestions.find((q) => q.id === 'eng_2011_q95')?.subTag).toBe('非谓语动词');
    expect(engQuestions.find((q) => q.id === 'eng_2014_q97')?.subTag).toBe('定语从句');
    expect(engQuestions.find((q) => q.id === 'eng_2011_q97')?.subTag).toBe('连词与平行结构');
    expect(engQuestions.find((q) => q.id === 'eng_2020_q95')?.subTag).toBe('连词与平行结构');
    expect(engQuestions.find((q) => q.id === 'eng_2021_q61')?.subTag).toBe('代词与名词单复数');
    expect(engQuestions.find((q) => q.id === 'eng_2026_q70')?.subTag).toBe('时态语态');
    expect(engQuestions.find((q) => q.id === 'eng_2018_q93')?.subTag).toBe('主谓一致');
  });

  it('has balanced $ and $$ LaTeX delimiters across all 900 Math items', () => {
    for (const q of mathQuestions) {
      assertBalancedLatex(q.stem, `${q.id} stem`);
      assertBalancedLatex(q.options.join('\n'), `${q.id} options`);
      assertBalancedLatex(q.answer, `${q.id} answer`);
      assertBalancedLatex(q.analysis, `${q.id} analysis`);
    }
  });

  it('contains zero external CDN links in index.html and (if built) dist/', () => {
    const cdnPattern =
      /https?:\/\/|fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com/i;
    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf-8');
    expect(indexHtml).not.toMatch(cdnPattern);

    const distIndex = path.join(ROOT, 'dist/index.html');
    if (fs.existsSync(distIndex)) {
      const distHtml = fs.readFileSync(distIndex, 'utf-8');
      expect(distHtml).not.toMatch(cdnPattern);
      const assetsDir = path.join(ROOT, 'dist/assets');
      const cssFiles = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.css'));
      expect(cssFiles.length).toBeGreaterThan(0);
      for (const f of cssFiles) {
        expect(fs.readFileSync(path.join(assetsDir, f), 'utf-8')).not.toMatch(cdnPattern);
      }
      const fontFiles = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.woff2'));
      expect(fontFiles.length).toBeGreaterThan(0);
    }
  });

  it('equips every one of all 2,437 questions with plain-language analysis (zero placeholders) and valid secondary routineId', () => {
    const usedRoutines = new Set<string>();
    const placeholders = ['暂未附', '未附逐题', 'IEt4LsJjiJfJ', '标注为“略”'];
    for (const q of [...mathQuestions, ...engQuestions]) {
      expect(q.routineId, `${q.id} missing routineId`).toBeDefined();
      expect(ROUTINES_BY_ID[q.routineId!], `${q.id} unknown routineId=${q.routineId}`).toBeDefined();
      usedRoutines.add(q.routineId!);
      for (const bad of placeholders) {
        expect(q.analysis, `${q.id} leaked placeholder ${bad}`).not.toContain(bad);
      }
      if (q.subject === 'math') {
        expect(q.analysis, `${q.id} missing 一句话题意`).toContain('【一句话题意】');
        expect(q.analysis, `${q.id} missing 白话破题`).toContain('【白话破题】');
        expect(q.analysis, `${q.id} missing 易错提醒`).toContain('【易错提醒】');
      }
    }
    expect(usedRoutines.size).toBe(ALL_ROUTINES.length);

    // Ensure every Math study routine's formulas also render cleanly via KaTeX
    for (const r of ALL_ROUTINES.filter((item) => item.subject === 'math')) {
      for (const line of [...r.signals, ...r.steps, ...r.traps]) {
        assertBalancedLatex(line, `routine ${r.id}`);
      }
      if (r.formulaOrTemplate) {
        expect(() =>
          katex.renderToString(r.formulaOrTemplate!, {
            displayMode: true,
            strict: false,
            throwOnError: true,
          })
        ).not.toThrow();
      }
    }
  });
});
