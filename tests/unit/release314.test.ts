import { describe, it, expect } from 'vitest';
import { cloudVoice } from '../../src/lib/tutor';
import { parseThread } from '../../src/lib/dialogue';
import { defaults } from '../../src/lib/coach';
import mathBank from '../../src/data/math_questions.json';
import engBank from '../../src/data/eng_questions.json';
import { getDailyPicks } from '../../src/lib/dailyPicks';
import type { Question } from '../../src/types/question';

const bank = [...mathBank, ...engBank] as unknown as Question[];

describe('3.14.0 合并语音与每日好题整页', () => {
  it('当前答题接口是官方 DeepSeek 时复用同一密钥，其它接口返回 null', () => {
    const deepseek = cloudVoice({ ...defaults, api: 'https://api.deepseek.com/v1', model: 'deepseek-chat' });
    expect(deepseek).toEqual({
      asr: 'https://api.deepseek.com/v1/tools/asr',
      tts: 'https://api.deepseek.com/v1/tools/tts',
      keyUrl: 'https://api.deepseek.com/v1/chat/completions',
    });

    const custom = cloudVoice({ ...defaults, api: 'https://api.deepseek.com/v1', model: 'deepseek-chat', protocol: 'responses' });
    expect(custom?.keyUrl).toBe('https://api.deepseek.com/v1/responses');

    expect(cloudVoice({ ...defaults, api: 'https://api.openai.com/v1', model: 'gpt-4o-mini' })).toBeNull();
    expect(cloudVoice({ ...defaults, api: 'https://proxy.example.com/v1', model: 'deepseek-chat' })).toBeNull();
    expect(
      cloudVoice({ ...defaults, api: 'https://api.deepseek.com.evil.example/v1', model: 'deepseek-chat' })
    ).toBeNull();
  });

  it('对话记录保留语音标记与时长，并在 1–120 秒范围内取整', () => {
    const thread = parseThread({
      cleared: 0,
      rows: [
        { id: 'a', at: 1, text: '第一题怎么做', voice: true, voiceDuration: 12.6 },
        { id: 'b', at: 2, text: '普通文字提问' },
        { id: 'c', at: 3, text: '超长语音', voice: true, voiceDuration: 999 },
        { id: 'd', at: 4, text: '标记但无时长', voice: true },
        { id: 'e', at: 5, text: '非语音却有时长', voiceDuration: 15 },
      ],
    });
    expect(thread.rows[0].voice).toBe(true);
    expect(thread.rows[0].voiceDuration).toBe(13);
    expect(thread.rows[1].voice).toBe(false);
    expect(thread.rows[1].voiceDuration).toBeUndefined();
    expect(thread.rows[2].voiceDuration).toBe(120);
    expect(thread.rows[3].voice).toBe(true);
    expect(thread.rows[3].voiceDuration).toBeUndefined();
    expect(thread.rows[4].voice).toBe(false);
    expect(thread.rows[4].voiceDuration).toBeUndefined();
  });

  it('今日好题整页数据固定为当天 2 道高数 + 2 道英语', () => {
    const picks = getDailyPicks(new Date(2026, 11, 22, 8), bank);
    expect(picks).toHaveLength(4);
    expect(picks.filter((p) => p.record.subject === 'math')).toHaveLength(2);
    expect(picks.filter((p) => p.record.subject === 'eng')).toHaveLength(2);
    expect(picks.every((p) => p.question.id === p.record.id)).toBe(true);
  });
});