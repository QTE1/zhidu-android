// 自检原创模拟十选五：数量/分组/答案在选项内/答案互异/选项互异/空位/解析非空/不与真题重复。
// 运行：node scripts/check_sim_banked_cloze.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sim = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/eng_sim_banked_cloze.json'), 'utf-8'));
const real = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/eng_questions.json'), 'utf-8'));

const errors = [];
const groupMap = new Map();
for (const q of sim) {
  if (!groupMap.has(q.passageId)) groupMap.set(q.passageId, []);
  groupMap.get(q.passageId).push(q);
}

if (sim.length !== 50) errors.push(`模拟题总数应为 50，实际 ${sim.length}`);
if (groupMap.size !== 10) errors.push(`模拟组数应为 10，实际 ${groupMap.size}`);

for (const [pid, rows] of groupMap) {
  if (rows.length !== 5) errors.push(`${pid} 每组应为 5 空，实际 ${rows.length}`);
  const answers = rows.map((q) => q.answer);
  if (new Set(answers).size !== 5) errors.push(`${pid} 5 个答案未互异：${answers.join(',')}`);
  const optionSets = new Set(rows.map((q) => q.options.join('|')).join('||'));
  for (const q of rows) {
    const letters = q.options.map((o) => o.slice(0, 1));
    if (new Set(letters).size !== 10) errors.push(`${q.id} 选项未互异或不足 10 个`);
    if (!/^[A-J]$/.test(q.answer) || !letters.includes(q.answer)) errors.push(`${q.id} 答案 ${q.answer} 不在选项内`);
    if (!q.analysis || q.analysis.trim().length < 20) errors.push(`${q.id} 解析为空或过短`);
    for (const tag of ['【对应句意】', '【选词思路】', '【选项排雷】']) {
      if (!q.analysis.includes(tag)) errors.push(`${q.id} 解析缺少 ${tag}`);
    }
    if (!q.passage.includes(`[${q.number}]`)) errors.push(`${q.id} 空位 [${q.number}] 未出现在 passage`);
    if (q.year !== 0) errors.push(`${q.id} year 应为 0（模拟题不参与真题年份统计）`);
    if (q.simulated !== true) errors.push(`${q.id} 缺少 simulated:true 标记`);
  }
  const passageEn = rows[0].passage.split('【英文选词】')[1] ?? '';
  for (const r of rows) {
    const realEn = real.filter((x) => x.questionType === 'banked_cloze').map((x) => x.passage.split('【英文选词】')[1] ?? '');
    if (realEn.some((p) => p.trim() === passageEn.trim())) errors.push(`${r.id} 英文短文与真题重复`);
  }
}

// 真题 banked_cloze 保持 30 题，未被模拟题冒充年份
const realBanked = real.filter((q) => q.questionType === 'banked_cloze');
if (realBanked.length !== 30) errors.push(`真题十选五应为 30，实际 ${realBanked.length}`);
for (const q of realBanked) {
  if (q.year < 2021 || q.year > 2026) errors.push(`${q.id} 真题年份异常 ${q.year}`);
  if (q.simulated) errors.push(`${q.id} 真题被误标 simulated`);
}

if (errors.length) {
  console.error('FAIL:');
  errors.forEach((e) => console.error(' - ' + e));
  process.exit(1);
}
console.log(`PASS：10 组 / ${sim.length} 空；答案在选项内且互异；10 选项互异；空位齐全；解析非空；无真题重复原文。`);
