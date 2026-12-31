import type { Question } from '../types/question';
import type { AttemptRecord } from '../types/storage';

/** 完形填空正确选项里的单词，如 "C. English" → "English"。 */
export function answerWord(q: Question): string {
  const letter = (q.answer || '').trim().toUpperCase();
  if (!/^[A-Z]$/.test(letter)) return '';
  const option = q.options.find((o) => o.trim().toUpperCase().startsWith(letter + '.'));
  if (!option) return '';
  return option.replace(/^[A-Za-z]\.\s*/, '').trim();
}

/**
 * 复现空：正确答案的原词在文章里出现过。这类空考的是上下文定位，
 * 不需要凭空想词，做完题后单独标出来并统计正确率。
 */
export function isEchoBlank(q: Question): boolean {
  if (q.questionType !== 'cloze') return false;
  const word = answerWord(q);
  if (!word || !/^[a-z][a-z' -]*$/i.test(word)) return false;
  const passage = (q.passage || '').toLowerCase();
  if (!passage) return false;
  const escaped = word.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}\\b`).test(passage);
}

export function echoStats(bank: Question[], history: AttemptRecord[]) {
  const byId = new Map(bank.filter((q) => q.questionType === 'cloze').map((q) => [q.id, q]));
  let total = 0;
  let correct = 0;
  for (const a of history) {
    const q = byId.get(a.questionId);
    if (!q || a.expectedAnswer !== q.answer || !isEchoBlank(q)) continue;
    total += 1;
    if (a.tier === 'mastered') correct += 1;
  }
  return { total, correct, rate: total ? Math.round((100 * correct) / total) : null };
}
