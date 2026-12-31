import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { localDateStr } from '../../src/lib/localDate';
import {
  clearMockSession,
  loadMockSession,
  parseMockSession,
  remainingSeconds,
  saveMockSession,
  type MockSessionSnapshot,
} from '../../src/lib/mockSession';
import { mergeExtraValue } from '../../src/lib/extraMerge';
import {
  accountKeysToClearOnLogout,
  entriesToKeyMap,
  localCandidatesForAccount,
  mergeVaultEntries,
} from '../../src/lib/keyVault';
import type { Question } from '../../src/types/question';
import mathBankJson from '../../src/data/math_questions.json';
import engBankJson from '../../src/data/eng_questions.json';

const MATH_QUESTIONS = (Array.isArray(mathBankJson) ? mathBankJson : []) as unknown as Question[];
const ENG_QUESTIONS = (Array.isArray(engBankJson) ? engBankJson : []) as unknown as Question[];
import { buildMockExamPaper, evaluateMockExam } from '../../src/lib/roiEngine';
import { gradeErrorCorrection, gradeObjective, parseErrorCorrSpans } from '../../src/lib/grading';

function makeStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
    removeItem: (k: string) => { map.delete(k); },
  };
}

const sampleSnap = (overrides: Partial<MockSessionSnapshot> = {}): MockSessionSnapshot => ({
  version: 1,
  subject: 'math',
  year: 2010,
  answers: { math_2010_q01: 'B' },
  thoughts: { math_2010_q01: '极限用等价无穷小' },
  subjectiveDrafts: { math_2010_q41: '对式子两边求导...' },
  currentIndex: 3,
  startedAt: 1_000_000,
  deadlineAt: 1_000_000 + 120 * 60 * 1000,
  durationSec: 120 * 60,
  updatedAt: 1_010_000,
  ...overrides,
});

describe('v3.16.2 PDF bug report regressions', () => {
  it('exports use local calendar date (never UTC date that shifts a day at 00:00–08:00 CST)', () => {
    // Local 01:30 on Dec 25 corresponds to UTC Dec 24 17:30 in UTC+8.
    expect(localDateStr(new Date(2026, 11, 25, 1, 30, 0))).toBe('2026-12-25');
    expect(localDateStr(new Date(2026, 11, 24, 23, 59, 0))).toBe('2026-12-24');
    expect(localDateStr(new Date(2027, 0, 5, 0, 1, 0))).toBe('2027-01-05');

    const noteExportSrc = fs.readFileSync('src/lib/noteExport.ts', 'utf8');
    const vaultModalSrc = fs.readFileSync('src/components/CheatTipVaultModal.tsx', 'utf8');
    expect(noteExportSrc).not.toContain('new Date().toISOString().slice(0, 10)');
    expect(vaultModalSrc).not.toContain('new Date().toISOString().slice(0, 10)');
    expect(noteExportSrc).toContain('localDateStr()');
  });

  it('keeps mock exam progress in localStorage and computes countdown from an absolute end timestamp', () => {
    const st = makeStorage();
    const snap = sampleSnap();
    saveMockSession(snap, st);
    expect(loadMockSession('math', st)).toMatchObject({
      year: 2010,
      answers: { math_2010_q01: 'B' },
      thoughts: { math_2010_q01: '极限用等价无穷小' },
      subjectiveDrafts: { math_2010_q41: '对式子两边求导...' },
      currentIndex: 3,
    });
    expect(loadMockSession('eng', st)).toBeNull();

    const t0 = snap.deadlineAt - 10 * 60 * 1000; // 10 minutes left
    expect(remainingSeconds(snap.deadlineAt, t0)).toBe(600);
    // Background for 4 minutes without ticking: elapsed real time is deducted.
    expect(remainingSeconds(snap.deadlineAt, t0 + 4 * 60 * 1000)).toBe(360);
    expect(remainingSeconds(snap.deadlineAt, snap.deadlineAt + 999999)).toBe(0);

    // Clearing another subject's state must not delete math session.
    clearMockSession('eng', st);
    expect(loadMockSession('math', st)).not.toBeNull();
    clearMockSession('math', st);
    expect(loadMockSession('math', st)).toBeNull();

    expect(parseMockSession('{broken json')).toBeNull();

    const modeSrc = fs.readFileSync('src/components/modes/MockExamMode.tsx', 'utf8');
    expect(modeSrc).toContain('remainingSeconds(deadlineRef.current)');
    expect(modeSrc).toContain('mock-resume-btn');
    expect(modeSrc).toContain('clearMockSession(subject)');
    expect(modeSrc).not.toContain('setRemainingSec((prev) => (prev > 0 ? prev - 1 : 0))');
  });

  it('merges cloud extra data by timestamp and item id instead of overwriting newer local records', () => {
    const localDraft = JSON.stringify({ q: '题', r: '本机刚写的新思路', updatedAt: 200 });
    const remoteOldDraft = JSON.stringify({ q: '题', r: '云端三天前旧草稿', updatedAt: 100 });
    expect(JSON.parse(mergeExtraValue('zhidu.studio.calculation.draft', localDraft, remoteOldDraft)!)).toMatchObject({
      r: '本机刚写的新思路',
    });

    const remoteNewDraft = JSON.stringify({ q: '题', r: '另一台手机刚写的新草稿', updatedAt: 300 });
    expect(JSON.parse(mergeExtraValue('zhidu.studio.calculation.draft', localDraft, remoteNewDraft)!)).toMatchObject({
      r: '另一台手机刚写的新草稿',
    });

    // Undated cloud snapshot never clobbers non-empty local data.
    const undatedRemote = JSON.stringify({ text: '无时间云端' });
    const localPlain = JSON.stringify({ text: '本机草稿' });
    expect(JSON.parse(mergeExtraValue('custom.key', localPlain, undatedRemote, 0, 0)!)).toMatchObject({ text: '本机草稿' });

    // Practice list union by id + resolved flag merge.
    const localList = JSON.stringify([{ id: 'm1', resolved: false }, { id: 'm2' }]);
    const remoteList = JSON.stringify([{ id: 'm1', resolved: true }, { id: 'm3' }]);
    const mergedList = JSON.parse(mergeExtraValue('zhidu.list', localList, remoteList)!) as Array<{ id: string; resolved?: boolean }>;
    expect(new Set(mergedList.map((x) => x.id))).toEqual(new Set(['m1', 'm2', 'm3']));
    expect(mergedList.find((x) => x.id === 'm1')?.resolved).toBe(true);
  });

  it('merges API keys by per-key updatedAt, honors deletion tombstones, and isolates accounts on switch/logout', () => {
    const url = 'https://api.deepseek.com';
    // Old remote string (no timestamp) never overrides a locally saved newer key.
    const m1 = mergeVaultEntries({ [url]: { v: 'sk-local-new', at: 200 } }, { [url]: 'sk-remote-legacy' });
    expect(entriesToKeyMap(m1)[url]).toBe('sk-local-new');

    // Newer remote key wins over older local key.
    const m2 = mergeVaultEntries({ [url]: { v: 'sk-local-old', at: 100 } }, { [url]: { v: 'sk-other-device', at: 300 } });
    expect(entriesToKeyMap(m2)[url]).toBe('sk-other-device');

    // Tombstone (deletion) prevents deleted keys from resurrecting from another device's stale vault.
    const m3 = mergeVaultEntries({ [url]: { v: 'sk-deleted', at: 200 } }, { [url]: { v: '', at: 300, deleted: true } });
    expect(entriesToKeyMap(m3)[url]).toBeUndefined();

    // Explicit re-entry after deletion can restore a key.
    const m4 = mergeVaultEntries({ [url]: { v: 'sk-readded', at: 400 } }, { [url]: { v: '', at: 300, deleted: true } });
    expect(entriesToKeyMap(m4)[url]).toBe('sk-readded');

    // Account switching: leftover keys from account A never mix into account B.
    const active = { [url]: 'sk-account-A', 'slot:https://api.other.com': 'isolated' };
    const switchB = localCandidatesForAccount(active, { [url]: 123 }, 'uidA', 'uidB');
    expect(switchB.foreignUrls).toContain(url);
    expect(switchB.candidates[url]).toBeUndefined();

    // Same account or fresh signed-out device entries merge normally.
    const sameA = localCandidatesForAccount(active, {}, 'uidA', 'uidA');
    expect(sameA.candidates[url].v).toBe('sk-account-A');
    const signedOut = localCandidatesForAccount(active, {}, '', 'uidB');
    expect(signedOut.candidates[url].v).toBe('sk-account-A');

    // Logout clears main https keys but never touches isolated slot keys.
    const toClear = accountKeysToClearOnLogout({ [url]: 'k', 'slot:https://api.other.com': 'slotK' });
    expect(toClear).toEqual([url]);
  });

  it('routes Android note/exam exports through native SAF save and PrintManager instead of WebView blob downloads', () => {
    const javaSrc = fs.readFileSync('android/app/src/main/java/com/henanzsb/sprint120/StudyServices.java', 'utf8');
    expect(javaSrc).toContain('public void printHtml(PluginCall call)');
    expect(javaSrc).toContain('createPrintDocumentAdapter');
    expect(javaSrc).toContain('json|md|html|txt');
    expect(javaSrc).not.toContain('filename.matches("[a-zA-Z0-9-]+[.]json")');

    const docExportSrc = fs.readFileSync('src/lib/documentExport.ts', 'utf8');
    expect(docExportSrc).toContain('service.exportBackup');
    expect(docExportSrc).toContain('service.printHtml');
    expect(docExportSrc).toContain('已取消保存');

    const vaultModalSrc = fs.readFileSync('src/components/CheatTipVaultModal.tsx', 'utf8');
    expect(vaultModalSrc).toContain('saveTextDocument');
    expect(vaultModalSrc).toContain('printHtmlDocument');
  });

  it('fixes 2010 math full score to 150 (52 questions: 50/51 = 8 pts, 52 = 9 pts) without adding fake items', () => {
    const math = MATH_QUESTIONS;
    const paper = buildMockExamPaper('math', 2010, math);
    expect(paper).toHaveLength(52);
    expect(paper.reduce((s, q) => s + q.score, 0)).toBe(150);
    expect(paper.find((q) => q.number === 49)?.score).toBe(5);
    expect(paper.find((q) => q.number === 50)?.score).toBe(8);
    expect(paper.find((q) => q.number === 51)?.score).toBe(8);
    expect(paper.find((q) => q.number === 52)?.score).toBe(9);
    expect(evaluateMockExam('math', 2010, paper, {}).maxScore).toBe(150);
  });

  it('fixes all 13 listed English typos and restores four spans/options on 2026 #70 while keeping answers intact', () => {
    const eng = ENG_QUESTIONS;
    const q = (y: number, n: number) => eng.find((x) => x.year === y && x.number === n)!;

    expect(q(2012, 65).options).toContain('C. Family Relationships in Canada.');
    expect(q(2012, 65).answer).toBe('C');

    const q2013_19 = q(2013, 19);
    expect(q2013_19.options).toEqual(['A. there', 'B. which', 'C. what', 'D. that']);
    expect(q2013_19.answer).toBe('C');
    expect(gradeObjective(q2013_19, 'C').isCorrect).toBe(true);
    expect(gradeObjective(q2013_19, 'D').isCorrect).toBe(false);

    for (const item of eng.filter((x) => x.year === 2013 && x.passage)) {
      expect(item.passage).not.toContain('higher-pried');
    }
    expect(q(2013, 50).passage).toContain('higher-priced');
    expect(q(2015, 28).stem).toContain('The fire soon');
    expect(q(2015, 28).answer).toBe('A');
    expect(q(2015, 34).stem).toBe("She didn't want to go to Africa: probably _____ the weather is too hot.");
    expect(q(2015, 34).answer).toBe('B');
    expect(q(2016, 24).stem).toContain('too much stress');
    expect(q(2016, 24).answer).toBe('D');
    expect(q(2018, 32).stem).toContain('without serious');
    expect(q(2018, 32).answer).toBe('D');
    for (const item of eng.filter((x) => x.year === 2018 && x.passage)) {
      expect(item.passage).not.toContain('has along');
      expect(item.passage).not.toContain('for begin');
    }
    expect(q(2018, 50).passage).toContain('has a long and rich');
    expect(q(2018, 50).passage).toContain('for being outstanding');
    expect(q(2018, 78).options).toContain('A. They have positive correlation.');
    expect(q(2018, 78).options).toContain('B. They have negative correlation.');
    expect(q(2018, 78).answer).toBe('A');
    for (const item of eng.filter((x) => x.year === 2023 && x.passage)) {
      expect(item.passage).not.toContain('material arts');
    }
    expect(q(2023, 35).passage).toContain('martial arts');
    for (const item of eng.filter((x) => x.year === 2024 && x.passage)) {
      expect(item.passage).not.toContain('low-lost');
    }
    expect(q(2024, 1).passage).toContain('low-cost');

    const q70 = q(2026, 70);
    expect(q70.answer).toBe('D|deepened');
    expect(q70.options).toHaveLength(4);
    expect(parseErrorCorrSpans(q70.stem).filter((s) => s.isSpan).map((s) => s.letter)).toEqual(['A', 'B', 'C', 'D']);
    expect(gradeErrorCorrection(q70, 'D', 'deepened').scoreEarned).toBe(q70.score);
    expect(gradeErrorCorrection(q70, 'A', 'delete').scoreEarned).toBe(0);
    expect(q70.sourceAnomaly).toBeUndefined();

    // Unrelated documented source anomalies must remain preserved honestly.
    for (const id of ['eng_2015_q33', 'eng_2016_q93', 'eng_2026_q09', 'eng_2026_q10', 'eng_2026_q68']) {
      expect(eng.find((x) => x.id === id)?.sourceAnomaly?.length, id).toBeGreaterThan(0);
    }
  });

  it('cleans 2022 English OCR across all 71 questions without touching error-correction encoding or count', () => {
    const y22 = ENG_QUESTIONS.filter((q) => q.year === 2022);
    expect(y22).toHaveLength(71);
    const allText = y22
      .map((q) => {
        const stem = q.questionType === 'error_corr' ? '' : q.stem;
        const opts = q.questionType === 'error_corr' ? [] : (q.options || []);
        return [q.passage || '', stem, ...opts, q.analysis || ''].join('\n');
      })
      .join('\n');

    for (const bad of [
      'IO million', 'declined IO', '2. I ,', 'according Io', 'money and Lime', 'lel alone', 'bringmg',
      'Lhey', 'Lhe ', 'lhe ', '[he ', '[hat', 'frue', 'pardy', 'leason', 'primamily', 'wom out', 'Dr. Home',
      "' s", "don t", "didn t", "couldn ' t", 'Only 26 1 saw', 'material arts', 'low-lost',
    ]) {
      expect(allText.includes(bad), `2022 residual ${bad}`).toBe(false);
    }

    const q11passage = y22.find((q) => q.number === 11)!.passage!;
    expect(q11passage).toContain('declined to 1.3 percent');
    expect(q11passage).toContain('of 2.1,');
    expect(y22.find((q) => q.number === 41)!.passage).toContain('Dr. Horne');
    expect(y22.find((q) => q.number === 56)!.answer).toBe("Please pick up Professor Li at eight o'clock tomorrow morning.");

    const essay = y22.find((q) => q.number === 71)!.answer;
    expect(essay.startsWith('Failure Is the Mother of Success')).toBe(true);
    expect(essay).toContain('until they succeed.');
    expect(essay).not.toContain('白话译文');
    expect(essay).not.toContain('•');

    // Error correction items keep canonical A–D span + answer format untouched.
    for (const q of y22.filter((x) => x.questionType === 'error_corr')) {
      expect(q.answer).toMatch(/^[A-D]\|.+$/);
      expect(q.stem).toContain('(A)');
    }
  });

  it('removes pre-submit blind self-estimation and supports post-submit self-grading recalculation', () => {
    const subjSrc = fs.readFileSync('src/components/questions/SubjectiveQuestion.tsx', 'utf8');
    expect(subjSrc).not.toContain('预计全对');
    expect(subjSrc).not.toContain('预计半分');
    expect(subjSrc).not.toContain('预计0分');

    const mockSrc = fs.readFileSync('src/components/modes/MockExamMode.tsx', 'utf8');
    expect(mockSrc).toContain('handleSelfAssess');
    expect(mockSrc).toContain('mock-review-panel');
    expect(mockSrc).toContain('self-assess-');

    // Mathematical check of evaluateMockExam recalculation after self-assessment.
    const paper2010 = buildMockExamPaper('math', 2010, MATH_QUESTIONS);
    const calc = paper2010.find((q) => q.number === 41)!;
    const before = evaluateMockExam('math', 2010, paper2010, { [calc.id]: '我的解题过程草稿 x=2' });
    const afterFull = evaluateMockExam('math', 2010, paper2010, { [calc.id]: '__SELF__:mastered' });
    const afterHalf = evaluateMockExam('math', 2010, paper2010, { [calc.id]: '__SELF__:half' });
    expect(before.totalScore).toBe(0);
    expect(afterFull.totalScore).toBe(calc.score);
    expect(afterHalf.totalScore).toBe(Math.round(calc.score * 0.5 * 10) / 10);
  });

  it('uses App-level confirmation guards on all mock exit paths (header, mode switch, Android back)', () => {
    const appSrc = fs.readFileSync('src/App.tsx', 'utf8');
    const occurrences = appSrc.split("localStorage.getItem('zhidu.mock.running') === '1'").length - 1;
    expect(occurrences).toBeGreaterThanOrEqual(3); // backButton, handleLaunchMode, handleBackToDashboard
    expect(appSrc).toContain('confirmAction');
  });
});
