import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeDailyDigest,
  createDailyDigestSync,
  digestSignature,
  enqueueDigest,
  loadPendingDigests,
  PENDING_DAYS,
  SENT_KEY,
  type DailyDigest,
  type DigestStorage,
} from '../../src/lib/dailyDigest';
import { createDefaultAppState } from '../../src/lib/storage';
import type { AppState, AttemptRecord, QuestionProgress } from '../../src/types/storage';
import type { Measures } from '../../src/lib/coach';

const ROOT = path.resolve(__dirname, '../..');
const NOW = new Date(2026, 11, 25, 16, 0, 0).getTime();
const DAY = 86400000;

function probe(id: string, mastery: 0 | 0.5 | 1, extra: Partial<QuestionProgress> = {}): QuestionProgress {
  return {
    questionId: id,
    mastery,
    attempts: 1,
    correctCount: mastery === 1 ? 1 : 0,
    streak: mastery === 1 ? 1 : 0,
    inKillPool: mastery < 1,
    lastAnsweredAt: NOW,
    nextReviewAt: NOW,
    notes: [],
    ...extra,
  };
}

function attempt(id: string, tier: AttemptRecord['tier'], daysAgo: number, moduleId = 'math_limit', moduleName = '极限'): AttemptRecord {
  return {
    id,
    questionId: 'q_' + id,
    subject: 'math',
    year: 2024,
    number: 1,
    moduleId,
    moduleName,
    questionType: 'choice',
    tier,
    expectedAnswer: 'A',
    knowledgePoints: [],
    answeredAt: NOW - daysAgo * DAY + 3600000,
    mode: 'normal',
  };
}

function stateWith(attempts: AttemptRecord[], extra: Partial<AppState> = {}): AppState {
  return { ...createDefaultAppState(), attemptHistory: attempts, ...extra };
}

function memoryStorage(): DigestStorage & { dump: () => Record<string, string> } {
  const map = new Map<string, string>();
  return {
    getItem: (k) => (map.has(k) ? (map.get(k) as string) : null),
    setItem: (k, v) => {
      map.set(k, v);
    },
    dump: () => Object.fromEntries(map),
  };
}

function digestOf(over: Partial<DailyDigest> = {}): DailyDigest {
  return { ...computeDailyDigest(stateWith([]), { metrics: {} }, NOW, '3.17.2'), ...over };
}

describe('3.17.2 每日学习摘要：计算口径（复用现有统计/掌握度）', () => {
  it('当日做题数、独立正确数/正确率、自评分布、各科/模块分布、用时', () => {
    const attempts = [
      attempt('a', 'mastered', 0),
      attempt('b', 'half', 0, 'math_limit', '极限'),
      attempt('c', 'mastered', 0, 'math_deriv', '导数'),
      attempt('d', 'forgot', 1),
    ];
    const metrics: Measures = {
      a: { seconds: 40, kind: 'daily', date: NOW },
      b: { seconds: 60, kind: 'daily', date: NOW },
      // c 是猜对的：自评会，但不算独立正确
      c: { seconds: 50, kind: 'daily', guess: true, date: NOW },
      d: { seconds: 30, kind: 'daily', date: NOW - DAY },
    };
    const state = stateWith(attempts, {
      progressMap: {
        q_a: probe('q_a', 1, { inKillPool: false }),
        q_b: probe('q_b', 0.5),
        q_c: probe('q_c', 1, { inKillPool: false }),
      },
      learnerMemory: {
        weakPoints: [{ id: 'w1' }, { id: 'w2' }] as unknown as NonNullable<AppState['learnerMemory']>['weakPoints'],
        habits: [],
        strengths: [],
        teachingStyle: '',
        recentInsights: [],
        updatedAt: NOW,
      },
    });
    const d = computeDailyDigest(state, { metrics }, NOW, '3.17.2');

    expect(d.day).toBe('2026-12-25');
    expect(d.attempts).toBe(3);
    expect(d.correct).toBe(1); // 仅 a 为独立正确（c 猜对不计）
    expect(d.accuracy).toBeCloseTo(1 / 3, 3);
    expect(d.mastered).toBe(2);
    expect(d.half).toBe(1);
    expect(d.forgot).toBe(0);
    expect(d.guessed).toBe(1);
    expect(d.wrong).toBe(1); // 半会 + 不会
    expect(d.seconds).toBe(150); // 当日 a+b+c，不含昨天 d
    expect(d.timed).toBe(3);
    expect(d.bySubject).toEqual([{ subject: 'math', attempts: 3, correct: 1, seconds: 150 }]);
    expect(d.byModule.map((m) => [m.moduleId, m.attempts, m.correct])).toEqual([
      ['math_limit', 2, 1],
      ['math_deriv', 1, 0],
    ]);
    // 当前掌握度视角（全量 progressMap，不限当日）
    expect(d.killPool).toBe(1);
    expect(d.unmastered).toBe(1);
    expect(d.weakTopics).toBe(2);
    // 连续学习：今天 + 昨天 = 2 天；距 2027-03-20 考试 85 天
    expect(d.streakDays).toBe(2);
    expect(d.examDate).toBe('2027-03-20');
    expect(d.daysToExam).toBe(85);
    expect(d.appVersion).toBe('3.17.2');
    expect(d.generatedAt).toBe(NOW);
  });

  it('当日零作答：计数全 0、正确率 0，不捏造数据；连续天数按最近有记录日保留', () => {
    const state = stateWith([
      { ...attempt('x', 'mastered', 1), subject: 'eng', moduleId: 'eng_read', moduleName: '阅读' },
    ]);
    const d = computeDailyDigest(state, { metrics: {} }, NOW, '3.17.2');
    expect(d.attempts).toBe(0);
    expect(d.correct).toBe(0);
    expect(d.accuracy).toBe(0);
    expect(d.bySubject).toEqual([]);
    expect(d.seconds).toBe(0);
    expect(d.streakDays).toBe(1); // 今天没做，但昨天做过，learnerMemory 同口径保留 1 天
  });

  it('未作答时没有用时数据（seconds=0, timed=0），不按 0 秒均摊', () => {
    const state = stateWith([attempt('n', 'mastered', 0)]);
    const d = computeDailyDigest(state, { metrics: {} }, NOW, '3.17.2');
    expect(d.seconds).toBe(0);
    expect(d.timed).toBe(0);
    expect(d.attempts).toBe(1);
  });

  it('去重指纹忽略 generatedAt：同一份摘要重复计算指纹一致', () => {
    const s = stateWith([attempt('a', 'mastered', 0)]);
    const d1 = computeDailyDigest(s, { metrics: {} }, NOW, '3.17.2');
    const d2 = computeDailyDigest(s, { metrics: {} }, NOW + 15000, '3.17.2');
    expect(d1.generatedAt).not.toBe(d2.generatedAt);
    expect(digestSignature(d1)).toBe(digestSignature(d2));
  });
});

describe('3.17.2 每日摘要上传：防抖去重 / 补传 / 离线队列 / 未登录不上传', () => {
  it('未登录或未开自动备份：enabled=false 直接跳过，不上传、不写待传、不写指纹', async () => {
    const upload = vi.fn(async (_d: DailyDigest) => {});
    const storage = memoryStorage();
    const ctrl = createDailyDigestSync({ version: '3.17.2', storage, upload, now: () => NOW });
    const r = await ctrl.sync(stateWith([attempt('a', 'mastered', 0)]), { metrics: {} }, { enabled: false });
    expect(r).toBe('skipped');
    expect(upload).not.toHaveBeenCalled();
    expect(loadPendingDigests(storage)).toEqual([]);
    expect(storage.getItem(SENT_KEY)).toBeNull();
  });

  it('当天摘要没变化不重复上传（10s 防抖节拍多次触发也只传一次）', async () => {
    const upload = vi.fn(async (_d: DailyDigest) => {});
    const storage = memoryStorage();
    let clock = NOW;
    const ctrl = createDailyDigestSync({ version: '3.17.2', storage, upload, now: () => clock });
    const state = stateWith([attempt('a', 'mastered', 0)]);
    expect(await ctrl.sync(state, { metrics: {} }, { enabled: true, owner: 'u1' })).toBe('sent');
    clock = NOW + 10000;
    expect(await ctrl.sync(state, { metrics: {} }, { enabled: true, owner: 'u1' })).toBe('unchanged');
    clock = NOW + 300000;
    expect(await ctrl.sync(state, { metrics: {} }, { enabled: true, owner: 'u1' })).toBe('unchanged');
    expect(upload).toHaveBeenCalledTimes(1);
    expect(upload.mock.calls[0][0].day).toBe('2026-12-25');
  });

  it('当天摘要变化（新做题）即再次 upsert 当天行', async () => {
    const upload = vi.fn(async (_d: DailyDigest) => {});
    const storage = memoryStorage();
    let clock = NOW;
    const ctrl = createDailyDigestSync({ version: '3.17.2', storage, upload, now: () => clock });
    const first = stateWith([attempt('a', 'mastered', 0)]);
    await ctrl.sync(first, { metrics: {} }, { enabled: true, owner: 'u1' });
    clock = NOW + 10000;
    const second = stateWith([attempt('a', 'mastered', 0), attempt('b', 'half', 0)]);
    expect(await ctrl.sync(second, { metrics: {} }, { enabled: true, owner: 'u1' })).toBe('sent');
    expect(upload).toHaveBeenCalledTimes(2);
    expect(upload.mock.calls[1][0].attempts).toBe(2);
    expect(upload.mock.calls[1][0].day).toBe('2026-12-25');
  });

  it('离线：不硬等上传，直接进本地待传队列；恢复联网后自动补传并清空队列', async () => {
    let online = false;
    const upload = vi.fn(async (_d: DailyDigest) => {});
    const storage = memoryStorage();
    const ctrl = createDailyDigestSync({ version: '3.17.2', storage, upload, now: () => NOW, online: () => online });
    const state = stateWith([attempt('a', 'mastered', 0)]);
    expect(await ctrl.sync(state, { metrics: {} }, { enabled: true, owner: 'u1' })).toBe('queued');
    expect(upload).not.toHaveBeenCalled();
    expect(loadPendingDigests(storage).map((x) => x.day)).toEqual(['2026-12-25']);

    online = true;
    const r = await ctrl.sync(state, { metrics: {} }, { enabled: true, owner: 'u1' });
    expect(r).toBe('sent');
    expect(upload.mock.calls.some((c) => c[0].day === '2026-12-25')).toBe(true);
    expect(loadPendingDigests(storage)).toEqual([]);
  });

  it('上传失败静默入队不抛错；下一次节拍重试成功，队列出队', async () => {
    let fail = true;
    const upload = vi.fn(async (_d: DailyDigest) => {
      if (fail) throw new Error('network');
    });
    const storage = memoryStorage();
    const ctrl = createDailyDigestSync({ version: '3.17.2', storage, upload, now: () => NOW });
    const state = stateWith([attempt('a', 'mastered', 0)]);
    await expect(ctrl.sync(state, { metrics: {} }, { enabled: true, owner: 'u1' })).resolves.toBe('queued');
    expect(loadPendingDigests(storage)).toHaveLength(1);
    expect(storage.getItem(SENT_KEY)).toBeNull();

    fail = false;
    await expect(ctrl.sync(state, { metrics: {} }, { enabled: true, owner: 'u1' })).resolves.toBe('sent');
    expect(loadPendingDigests(storage)).toEqual([]);
    expect(storage.getItem(SENT_KEY)).toContain('u1|');
  });

  it('待传队列：同一天只留最新一份，最多保留 7 天（旧的先淘汰）', () => {
    let list: DailyDigest[] = [];
    for (let i = 1; i <= 9; i++) {
      const day = `2026-12-${String(i).padStart(2, '0')}`;
      list = enqueueDigest(list, digestOf({ day, attempts: i }));
    }
    expect(list).toHaveLength(PENDING_DAYS);
    expect(list[0].day).toBe('2026-12-03');
    expect(list[list.length - 1].day).toBe('2026-12-09');
    const updated = enqueueDigest(list, digestOf({ day: '2026-12-09', attempts: 99 }));
    expect(updated.filter((x) => x.day === '2026-12-09')).toHaveLength(1);
    expect(updated[updated.length - 1].attempts).toBe(99);
  });
});

describe('3.17.2 源码级布线检查（复用自动云存档节拍，不新增设置、不改 zhidu_saves）', () => {
  const accountTsx = fs.readFileSync(path.join(ROOT, 'src/components/Account.tsx'), 'utf-8');
  const accountTs = fs.readFileSync(path.join(ROOT, 'src/lib/account.ts'), 'utf-8');

  it('Account.tsx：10s 防抖、5 分钟/切后台/联网 run 均调用 pushDigest；仅登录且自动备份开启才上传', () => {
    expect(accountTsx).toContain("import {createDailyDigestSync} from '../lib/dailyDigest'");
    expect(accountTsx).toContain('const run=()=>{if(!lock.current&&localStorage.getItem(autoKey)===user.user.id)void act(()=>backup(user,true));pushDigest(user)}');
    expect(accountTsx).toContain('const id=setTimeout(()=>{void act(()=>backup(user,true));pushDigest(user)},10000)');
    expect(accountTsx).toMatch(/if\(!ready\|\|!active\|\|localStorage\.getItem\(autoKey\)!==u\.user\.id\)return/);
    expect(accountTsx).toContain('void digestRef.current.ctrl.sync(latest.current.state,latest.current.p,{enabled:true,owner:u.user.id}).catch(()=>{})');
  });

  it('account.ts：复用账号和日期主键，插入不覆盖并按版本合并；存档表不受影响', () => {
    expect(accountTs).toContain("'/rest/v1/zhidu_daily_digest'");
    expect(accountTs).toContain("'?on_conflict=user_id,day'");
    expect(accountTs).toContain('resolution=ignore-duplicates,return=minimal');
    expect(accountTs).toContain('user_id:uid,day:digest.day,payload:digest');
    expect(accountTs).toContain('mergeDailyDigest(prior.payload,digest)');
    expect(accountTs).toContain("where+'&updated_at=eq.'");
    expect(accountTs).toContain("'/rest/v1/zhidu_saves'+path");
    expect(accountTs).toContain('if(!result.ok)throw Error(\'每日学习摘要未上传');
  });

  it('未登录用户零行为变化：摘要上传函数在 autoKey!==user.id 时直接 return，不排队不写本地', () => {
    const idx = accountTsx.indexOf('function pushDigest(u:Session){');
    const body = accountTsx.slice(idx, idx + 520);
    expect(body).toContain("if(!ready||!active||localStorage.getItem(autoKey)!==u.user.id)return");
    expect(body.indexOf('return')).toBeLessThan(body.indexOf('createDailyDigestSync'));
  });
});
