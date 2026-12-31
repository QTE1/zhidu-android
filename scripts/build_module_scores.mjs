// Regenerates src/data/moduleScores.json from the 2021–2026 question bank.
// Run with: node scripts/build_module_scores.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const math = JSON.parse(readFileSync(resolve(root, 'src/data/math_questions.json'), 'utf8'));
const eng = JSON.parse(readFileSync(resolve(root, 'src/data/eng_questions.json'), 'utf8'));

const totals = {};
for (const q of [...math, ...eng]) {
  if (q.year >= 2021 && q.year <= 2026) {
    totals[q.moduleId] = (totals[q.moduleId] ?? 0) + q.score;
  }
}
const sorted = Object.fromEntries(Object.entries(totals).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(resolve(root, 'src/data/moduleScores.json'), JSON.stringify(sorted, null, 2) + '\n');
console.log('moduleScores.json updated:', Object.keys(sorted).length, 'modules');
