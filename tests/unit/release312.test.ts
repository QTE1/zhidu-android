import { describe, it, expect } from 'vitest';
import mathBank from '../../src/data/math_questions.json';
import engBank from '../../src/data/eng_questions.json';
import { questionSeconds } from '../../src/lib/deep';
import { normalizePreparation } from '../../src/lib/studyPlan';
import {
  DAILY_PICK_RECORDS,
  getDailyPicks,
  validateDailyPickRecords,
} from '../../src/lib/dailyPicks';
import type { Question } from '../../src/types/question';

const bank = [...mathBank, ...engBank] as unknown as Question[];

describe('3.12.0 计时与每日好题', () => {
  it('按官方时长与分值折算单题建议用时', () => {
    // 高数 120 分钟 / 150 分 = 48 秒每分；英语 150 分钟 / 150 分 = 60 秒每分。
    expect(questionSeconds({ subject: 'math', score: 5 } as Question)).toBe(240);
    expect(questionSeconds({ subject: 'math', score: 10 } as Question)).toBe(480);
    expect(questionSeconds({ subject: 'eng', score: 2 } as Question)).toBe(120);
    expect(questionSeconds({ subject: 'eng', score: 1 } as Question)).toBe(60);
    expect(questionSeconds({ subject: 'eng', score: 0.5 } as Question)).toBe(30);
  });

  it('每日好题/母题 22 条全部通过自动校验并引用真实题库', () => {
    expect(DAILY_PICK_RECORDS).toHaveLength(22);
    expect(DAILY_PICK_RECORDS.filter((r) => r.subject === 'math')).toHaveLength(14);
    expect(DAILY_PICK_RECORDS.filter((r) => r.subject === 'eng')).toHaveLength(8);
    expect(DAILY_PICK_RECORDS.every((r) => r.status === 'published')).toBe(true);
    expect(validateDailyPickRecords(DAILY_PICK_RECORDS, bank)).toEqual([]);
    // 同一个板块的母题/好题尽量来自不同年份，避免同卷撞题。
    const byModule = new Map<string, typeof DAILY_PICK_RECORDS>();
    for (const record of DAILY_PICK_RECORDS) {
      byModule.set(record.moduleId, [...(byModule.get(record.moduleId) || []), record]);
    }
    for (const [moduleId, list] of byModule) {
      const years = new Set(list.map((r) => bank.find((q) => q.id === r.id)?.year));
      expect(years.size, moduleId).toBeGreaterThanOrEqual(2);
    }
  });

  it('每天轮换数学 2 题 + 英语 2 题，跨天切换题目', () => {
    const monday = getDailyPicks(new Date(2026, 11, 21, 9), bank);
    const tuesday = getDailyPicks(new Date(2026, 11, 22, 9), bank);
    expect(monday).toHaveLength(4);
    expect(monday.filter((x) => x.record.subject === 'math')).toHaveLength(2);
    expect(monday.filter((x) => x.record.subject === 'eng')).toHaveLength(2);
    expect(new Set(monday.map((x) => x.record.id)).size).toBe(4);
    expect(monday.map((x) => x.record.id).join()).not.toBe(tuesday.map((x) => x.record.id).join());
    // 空题库时安全降级，不返回悬空条目。
    expect(getDailyPicks(new Date(2026, 11, 21, 9), [])).toEqual([]);
  });

  it('新用户备考计划留空，旧用户数据原样保留', () => {
    const fresh = normalizePreparation();
    expect(fresh.schools).toEqual([]);
    expect(fresh.safety).toBeUndefined();
    expect(fresh.mathShare).toBeUndefined();
    expect(fresh.major).toBe('');
    expect(fresh.destination).toBe('');
    expect(fresh.examDate).toBe('2027-03-20');

    const existing = normalizePreparation({
      major: '计算机科学与技术',
      destination: '新乡',
      safety: '180',
      mathShare: 60,
      schools: [{ name: '河南科技学院', cutoff: '205', target: '225' }],
      minutes: 120,
      examDate: '2027-03-27',
    });
    expect(existing.major).toBe('计算机科学与技术');
    expect(existing.destination).toBe('新乡');
    expect(existing.safety).toBe('180');
    expect(existing.mathShare).toBe(60);
    expect(existing.schools).toEqual([{ name: '河南科技学院', cutoff: '205', target: '225' }]);
    expect(existing.minutes).toBe(120);
    expect(existing.examDate).toBe('2027-03-27');

    // 旧版本未保存 schools 字段、但本地留有目标分时迁移保留；空目标分不生成假院校。
    const legacy = normalizePreparation({ minutes: 45 }, ['211', '230']);
    expect(legacy.schools.map((s) => s.target)).toEqual(['211', '230']);
    expect(normalizePreparation({ minutes: 45 }, ['', '']).schools).toEqual([]);
  });
});