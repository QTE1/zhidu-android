import picksData from '../data/daily_picks.json';
import type { Question, Subject } from '../types/question';

export type DailyPickKind = 'mother' | 'good';
export type DailyPickStatus = 'draft' | 'published';

export interface DailyPickRecord {
  id: string;
  kind: DailyPickKind;
  subject: Subject;
  moduleId: string;
  title: string;
  year: number;
  number: number;
  questionType: string;
  note?: string;
  addedAt: string;
  status: DailyPickStatus;
}

export interface DailyPickItem {
  record: DailyPickRecord;
  question: Question;
}

export const DAILY_PICK_RECORDS = picksData as DailyPickRecord[];

/** 自动校验：每日好题/母题入库前必须引用已核验题库题目，且没有结构问题。 */
export function validateDailyPickRecords(records: DailyPickRecord[], bank: Question[]): string[] {
  const errors: string[] = [];
  const bankById = new Map(bank.filter(q => !q.simulated).map((q) => [q.id, q]));
  const seen = new Set<string>();
  for (const record of records) {
    if (seen.has(record.id)) errors.push(`${record.id}：重复入库`);
    seen.add(record.id);
    if (!['mother', 'good'].includes(record.kind)) errors.push(`${record.id}：kind 非母题/好题`);
    if (!['draft', 'published'].includes(record.status)) errors.push(`${record.id}：status 异常`);
    const q = bankById.get(record.id);
    if (!q) {
      errors.push(`${record.id}：题库中不存在`);
      continue;
    }
    if (q.subject !== record.subject || q.moduleId !== record.moduleId) errors.push(`${record.id}：学科或板块不一致`);
    if (q.hasVerifiedAnswer === false) errors.push(`${record.id}：答案尚未核验`);
    if (!q.stem?.trim() || !q.answer?.trim() || !q.analysis?.trim()) errors.push(`${record.id}：题干/答案/解析不完整`);
    if (Array.isArray(q.options) && q.questionType !== 'error_corr') {
      const letters = String(q.answer || '').replace(/[^A-Z]/g, '');
      if (!letters || letters.charCodeAt(0) - 65 >= q.options.length) errors.push(`${record.id}：答案不在选项内`);
    }
  }
  return errors;
}

function localDayIndex(now: Date): number {
  return Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
}

/** 按日期轮换：每天数学 2 题 + 英语 2 题，题库缺失的条目自动跳过。 */
export function getDailyPicks(now: Date, bank: Question[]): DailyPickItem[] {
  const bankById = new Map(bank.filter(q => !q.simulated).map((q) => [q.id, q]));
  const published = DAILY_PICK_RECORDS.filter(
    (record) => record.status === 'published' && bankById.has(record.id)
  );
  const day = localDayIndex(now);
  const out: DailyPickItem[] = [];
  for (const subject of ['math', 'eng'] as const) {
    const pool = published.filter((record) => record.subject === subject);
    if (!pool.length) continue;
    const start = (day * 2) % pool.length;
    const take = Math.min(2, pool.length);
    for (let i = 0; i < take; i++) {
      const record = pool[(start + i) % pool.length];
      const question = bankById.get(record.id);
      if (question) out.push({ record, question });
    }
  }
  return out;
}