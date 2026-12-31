#!/usr/bin/env node
// 从已核验题库中挑选“母题 / 好题”候选并自动校验后入库。
// 规则：2019–2023 年、已核验、非 T3、答案与解析齐全、同一板块优先来自不同年份/不同篇章。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const math = JSON.parse(fs.readFileSync(path.join(root, 'src/data/math_questions.json'), 'utf8'));
const eng = JSON.parse(fs.readFileSync(path.join(root, 'src/data/eng_questions.json'), 'utf8'));
const bank = [...math, ...eng];
const byId = new Map(bank.map((q) => [q.id, q]));
const addedAt = '2026-12-21';

const plan = [
  ['math_limit', 'choice'],
  ['math_deriv', 'choice'],
  ['math_integral', 'choice'],
  ['math_ode', 'choice'],
  ['math_multi', 'choice'],
  ['math_vector', 'choice'],
  ['math_series', 'choice'],
  ['eng_cloze', 'cloze'],
  ['eng_reading', 'reading,tf'],
  ['eng_error', 'error_corr'],
  ['eng_fast_score', 'trans_choice'],
];

const picks = [];
for (const [moduleId, typeList] of plan) {
  const allowed = new Set(typeList.split(','));
  const candidates = bank
    .filter(
      (q) =>
        q.moduleId === moduleId &&
        q.year >= 2019 &&
        q.year <= 2023 &&
        q.hasVerifiedAnswer !== false &&
        q.roiTier !== 'T3' &&
        allowed.has(q.questionType) &&
        typeof q.answer === 'string' &&
        q.answer.trim() &&
        typeof q.analysis === 'string' &&
        q.analysis.trim()
    )
    .sort((a, b) => b.year - a.year || a.number - b.number);
  const chosen = [];
  const usedPassage = new Set();
  const pushUnique = (group, kind, slot) => {
    for (const q of group) {
      const pkey = q.passageId || `q:${q.id}`;
      if (usedPassage.has(pkey)) continue;
      if (chosen.some((c) => c.id === q.id)) continue;
      chosen.push({ q, kind, slot });
      usedPassage.add(pkey);
      return true;
    }
    return false;
  };
  // 母题优先选阅读理解的阅读选择题（若有），好题再补判断题/其它年份，保证每日卡片不撞同一篇。
  if (moduleId === 'eng_reading') {
    pushUnique(candidates.filter((q) => q.questionType === 'reading'), 'mother', 0) ||
      pushUnique(candidates, 'mother', 0);
    const other = candidates.filter((q) => q.questionType !== chosen[0]?.q.questionType);
    const otherAltYear = other.filter((q) => q.year !== chosen[0]?.q.year);
    const allAltYear = candidates.filter((q) => q.year !== chosen[0]?.q.year);
    pushUnique(otherAltYear, 'good', 1) || pushUnique(other, 'good', 1) || pushUnique(allAltYear, 'good', 1) || pushUnique(candidates, 'good', 1);
  } else {
    pushUnique(candidates, 'mother', 0);
    const altYear = candidates.filter((q) => q.year !== chosen[0]?.q.year);
    pushUnique(altYear, 'good', 1) || pushUnique(candidates, 'good', 1);
  }
  for (const item of chosen) {
    const q = item.q;
    picks.push({
      id: q.id,
      kind: item.kind,
      subject: q.subject,
      moduleId: q.moduleId,
      title: q.moduleName,
      year: q.year,
      number: q.number,
      questionType: q.questionType,
      note: (q.cheatTip || '').replace(/\s+/g, ' ').slice(0, 44),
      addedAt,
      status: 'published',
    });
  }
}

// 发布前自动校验：任何一条不满足就中止写入。
const requiredText = ['answer', 'analysis'];
for (const entry of picks) {
  const q = byId.get(entry.id);
  if (!q) throw new Error(`picks: 引用了不存在的题目 ${entry.id}`);
  if (q.subject !== entry.subject || q.moduleId !== entry.moduleId) throw new Error(`picks: ${entry.id} 学科/板块不一致`);
  if (q.year >= 2024 && q.year <= 2026) throw new Error(`picks: ${entry.id} 属于保留年份`);
  if (q.roiTier === 'T3') throw new Error(`picks: ${entry.id} 属于 T3 隐藏模块`);
  if (q.hasVerifiedAnswer === false) throw new Error(`picks: ${entry.id} 未核验`);
  for (const field of requiredText) {
    if (typeof q[field] !== 'string' || !q[field].trim()) throw new Error(`picks: ${entry.id} 缺少 ${field}`);
  }
  if (Array.isArray(q.options) && q.questionType !== 'error_corr') {
    const letters = q.answer.replace(/[^A-Z]/g, '');
    if (!letters || letters.charCodeAt(0) - 65 >= q.options.length) throw new Error(`picks: ${entry.id} 答案不在选项内`);
  }
}
const seen = new Set();
for (const entry of picks) {
  if (seen.has(entry.id)) throw new Error(`picks: 重复入库 ${entry.id}`);
  seen.add(entry.id);
}

const out = path.join(root, 'src/data/daily_picks.json');
fs.writeFileSync(out, JSON.stringify(picks, null, 2) + '\n', 'utf8');
const groups = picks.reduce((acc, item) => {
  acc[item.subject] = (acc[item.subject] || 0) + 1;
  return acc;
}, {});
console.log(`入库 ${picks.length} 条`, groups);
for (const item of picks) console.log(`${item.subject} ${item.kind} ${item.moduleId} ${item.id}`);