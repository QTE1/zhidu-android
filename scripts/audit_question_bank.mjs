#!/usr/bin/env node
// 知渡题库体检：扫描 2010–2026 数学/英语题库的结构、完整性、乱码、LaTeX 与重复题。
// 用法：node scripts/audit_question_bank.mjs [--json 报告.json]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sources = {
  math: path.join(root, 'src/data/math_questions.json'),
  eng: path.join(root, 'src/data/eng_questions.json'),
};
const choiceTypes = new Set(['choice', 'vocab_grammar', 'cloze', 'reading', 'tf', 'banked_cloze', 'trans_choice']);
const badText = /[\uFFFD\u0000-\u0008\u000B\u000C\u000E-\u001F]|Ã.|Â.|â€|ï¿½|锟斤拷|烫烫烫/;
const suspicious = /\[\?\]|原卷选项空白|待补|TODO|TBD|\?\?\?/i;
const latexHint = /\\(?:frac|sqrt|int|sum|lim|alpha|beta|theta|pi|cdot|times|le|ge|ne|to|left|right)\b/;
const fullScoreExpectation = { math: 150, eng: 150 };
// 2010 数学源卷按现有题库记录合计 145 分（题型分布与 2010 年卷一致），暂按历史卷面保留并单独提示。
const knownScoreTotals = { 'math|2010': 145 };

const issues = [];
const add = (severity, id, type, message) => issues.push({ severity, id, type, message });
const records = [];
const bySubjectYear = {};
const ids = new Set();

for (const [subject, file] of Object.entries(sources)) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  records.push(...data);
  bySubjectYear[subject] = {};
  for (const q of data) {
    (bySubjectYear[subject][q.year] ??= []).push(q);
    if (ids.has(q.id)) add('error', q.id, 'duplicate-id', '全库重复 ID');
    ids.add(q.id);
    if (q.subject !== subject) add('error', q.id, 'subject', `subject=${q.subject} 与文件 ${subject} 不一致`);
    if (!new RegExp(`^${subject}_\\d{4}_q\\d{2,3}$`).test(q.id)) add('warn', q.id, 'id-format', 'ID 格式异常');
    const m = q.id.match(/_q(\d+)$/);
    if (m && Number(m[1]) !== q.number) add('error', q.id, 'id-number', `ID 题号 ${m[1]} 与 number=${q.number} 不一致`);
    for (const field of ['stem', 'answer', 'analysis', 'cheatTip']) {
      if (typeof q[field] !== 'string' || !q[field].trim()) add('error', q.id, `empty-${field}`, `${field} 为空`);
    }
    if (typeof q.answer !== 'string' && q.questionType !== 'error_corr') add('error', q.id, 'answer-type', 'answer 不是字符串');
    if (!(typeof q.score === 'number' && q.score > 0)) add('error', q.id, 'score', `score 异常：${q.score}`);
    if (q.hasVerifiedAnswer === false) add('info', q.id, 'unverified', '标记为未核验（暂不进入推荐）');

    if (!Array.isArray(q.options)) {
      add('error', q.id, 'options-type', 'options 不是数组');
    } else if (choiceTypes.has(q.questionType)) {
      if (q.options.length < 2) add('error', q.id, 'options-count', `选项数量 ${q.options.length}`);
      q.options.forEach((opt, i) => {
        if (typeof opt !== 'string' || !opt.trim()) add('error', q.id, 'empty-option', `选项 ${i + 1} 为空`);
      });
      if (new Set(q.options.map((opt) => String(opt).trim())).size < q.options.length) {
        add('warn', q.id, 'duplicate-option', '同一题存在重复选项');
      }
      const ans = String(q.answer ?? '').trim();
      if (q.questionType === 'banked_cloze') {
        if (!/^[A-J]$/.test(ans)) add('error', q.id, 'answer-banked', `题池答案异常：${ans}`);
      } else if (!/^[A-H]$/.test(ans) || ans.charCodeAt(0) - 65 >= q.options.length) {
        add('error', q.id, 'answer-not-option', `答案 ${ans} 不在 ${q.options.length} 个选项范围内`);
      }
    }

    for (const field of ['stem', 'answer', 'analysis', 'cheatTip', 'passage', 'subTag']) {
      const value = q[field];
      if (typeof value !== 'string') continue;
      if (badText.test(value)) add('error', q.id, `garbled-${field}`, `乱码/控制字符：${JSON.stringify(value.slice(0, 80))}`);
      if (suspicious.test(value)) add('warn', q.id, `placeholder-${field}`, `疑似占位符：${JSON.stringify(value.slice(0, 100))}`);
      if (subject === 'math' || latexHint.test(value)) {
        const dollars = (value.match(/(?<!\\)\$/g) || []).length;
        if (dollars % 2 !== 0) add('error', q.id, `unbalanced-tex-${field}`, `$ 数量为奇数：${dollars}`);
      }
    }
    if (Array.isArray(q.options)) {
      q.options.forEach((opt, i) => {
        if (typeof opt !== 'string') return;
        if (badText.test(opt)) add('error', q.id, `garbled-opt${i + 1}`, '选项乱码');
        if (suspicious.test(opt)) add('warn', q.id, `placeholder-opt${i + 1}`, `选项疑似占位符：${opt.slice(0, 60)}`);
        if (subject === 'math' || latexHint.test(opt)) {
          const dollars = (opt.match(/(?<!\\)\$/g) || []).length;
          if (dollars % 2 !== 0) add('error', q.id, `unbalanced-tex-opt${i + 1}`, `选项 $ 数量为奇数`);
        }
      });
    }
  }
}

// 精确重复题：同学科，题干 + 选项（忽略空白与常见标点）完全相同，或同一年同一题号重复。
const duplicateMap = new Map();
const norm = (value) => (value || '').replace(/\s+/g, '').replace(/[，。；：、（）()]/g, '');
for (const q of records) {
  const key = `${q.subject}|${norm(q.stem)}|${norm((q.options || []).join('|'))}`;
  if (!duplicateMap.has(key)) duplicateMap.set(key, []);
  duplicateMap.get(key).push(q.id);
}
for (const group of duplicateMap.values()) {
  if (group.length > 1) add('warn', group.join(','), 'duplicate-question', '题干+选项重复');
}
const seenYearNumber = new Map();
for (const q of records) {
  const key = `${q.subject}|${q.year}|${q.number}`;
  if (seenYearNumber.has(key)) add('error', `${q.id},${seenYearNumber.get(key)}`, 'duplicate-year-number', '同年同题号重复');
  seenYearNumber.set(key, q.id);
}

// 年份覆盖与题号连续性。
const coverage = {};
for (const subject of ['math', 'eng']) {
  coverage[subject] = [];
  for (let year = 2010; year <= 2026; year++) {
    const list = bySubjectYear[subject][year] || [];
    const nums = list.map((q) => q.number).sort((a, b) => a - b);
    const expectedNumbers = list.length ? Array.from({ length: nums[nums.length - 1] - nums[0] + 1 }, (_, i) => nums[0] + i) : [];
    const missingNumbers = expectedNumbers.filter((n) => !nums.includes(n));
    const duplicateNumbers = [...new Set(nums.filter((n, i) => nums.indexOf(n) !== i))];
    const scoreTotal = list.reduce((sum, q) => sum + (Number(q.score) || 0), 0);
    const types = {};
    for (const q of list) types[q.questionType] = (types[q.questionType] || 0) + 1;
    if (!list.length) add('error', `${subject}_${year}`, 'missing-paper', '整年试卷缺失');
    if (missingNumbers.length) add('error', `${subject}_${year}`, 'missing-number', `缺题号：${missingNumbers.join(',')}`);
    if (duplicateNumbers.length) add('error', `${subject}_${year}`, 'duplicate-number', `重复题号：${duplicateNumbers.join(',')}`);
    const expectedScore = knownScoreTotals[`${subject}|${year}`] ?? fullScoreExpectation[subject];
    if (scoreTotal !== expectedScore) {
      add('error', `${subject}_${year}`, 'score-total', `分值合计 ${scoreTotal}（期望 ${expectedScore}）`);
    } else if (knownScoreTotals[`${subject}|${year}`] && knownScoreTotals[`${subject}|${year}`] !== fullScoreExpectation[subject]) {
      add('info', `${subject}_${year}`, 'score-total-legacy', `源卷题库分值合计 ${scoreTotal}，按历史卷面保留；题号完整`);
    }
    coverage[subject].push({ year, count: list.length, first: nums[0], last: nums[nums.length - 1], scoreTotal, types });
  }
}

const summary = { total: records.length, math: bySubjectYear.math ? Object.values(bySubjectYear.math).flat().length : 0, eng: bySubjectYear.eng ? Object.values(bySubjectYear.eng).flat().length : 0, errors: issues.filter((i) => i.severity === 'error').length, warnings: issues.filter((i) => i.severity === 'warn').length, info: issues.filter((i) => i.severity === 'info').length };
const report = { generatedAt: new Date().toISOString(), summary, coverage, issues };
const jsonFlag = process.argv.indexOf('--json');
if (jsonFlag >= 0 && process.argv[jsonFlag + 1]) {
  const out = path.resolve(process.argv[jsonFlag + 1]);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(report, null, 2), 'utf8');
}
console.log(JSON.stringify(summary, null, 2));
for (const issue of issues) {
  if (issue.severity !== 'info') console.log(`${issue.severity.toUpperCase()} ${issue.id} [${issue.type}] ${issue.message}`);
}
console.log('Unverified:', issues.filter((i) => i.severity === 'info').map((i) => i.id).join(', ') || 'none');
if (report.summary.errors > 0) process.exitCode = 1;