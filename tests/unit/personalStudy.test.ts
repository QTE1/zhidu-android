import { describe, expect, it } from 'vitest'
import {
  LOCAL_RULES,
  buildEssayReviewPrompt,
  checkSteps,
  examIntent,
  examReply,
  expected,
  isPhraseDue,
  makeDrill,
  normalizeEnglishCompare,
  parseMathInput,
  readPersonalStudy,
  stepNames,
  variantOf,
  type PersonalStudySaved,
} from '../../src/lib/personalStudy'
import { parseWordpackImport } from '../../src/lib/wordpackImport'
import { tutorSystem } from '../../src/lib/tutor'
import type { AttemptRecord } from '../../src/types/storage'
import type { Question } from '../../src/types/question'

describe('personalStudy & wordpackImport', () => {
  it('parses wordpack export JSON, deduplicates case-insensitively, and rejects malformed rows', () => {
    const raw = JSON.stringify({
      format: 'zhidu-wordpack-v1',
      terms: [
        { word: 'According', meaning: '根据', collocation: 'according to', familiarity: 'shaky' },
        { word: 'according', meaning: '重复', collocation: '', familiarity: 'known' },
        { word: 'benefit', meaning: '益处', collocation: 'benefit from', familiarity: 'unknown' },
      ],
    })
    const out = parseWordpackImport(raw)
    expect(out).toHaveLength(2)
    expect(out[0].word).toBe('According')
    expect(out[0].meaning).toContain('不熟')
    expect(out[0].exampleSentence).toContain('according to')
    expect(() => parseWordpackImport('{"format":"bad","terms":[]}')).toThrow()
    expect(() =>
      parseWordpackImport(
        JSON.stringify({ format: 'zhidu-wordpack-v1', terms: [{ word: 'bad123', meaning: 'x', collocation: '', familiarity: 'known' }] })
      )
    ).toThrow()
  })

  it('supports all 4 math drill families with exact steps, fractions, and non-identical variants', () => {
    for (const family of ['derivative', 'integral', 'integral_bounds', 'chain_deriv'] as const) {
      const d = makeDrill(family, 42)
      const exp = expected(d)
      expect(exp).toHaveLength(4)
      expect(stepNames(d)).toHaveLength(4)
      expect(checkSteps(d, exp.map(String))).toBe(-1)
      const v = variantOf(d)
      expect(v.family).toBe(family)
      expect(v.a !== d.a || v.b !== d.b || v.c !== d.c).toBe(true)
    }
    expect(parseMathInput('-3/2')).toBeCloseTo(-1.5, 9)
    expect(parseMathInput('  ')).toBeNull()
    expect(parseMathInput('abc')).toBeNull()
    const d = makeDrill('integral_bounds', 10)
    // Unsubmitted step stays at index 1 without fake grading
    expect(checkSteps(d, [String(expected(d)[0]), '', '0', '0'])).toBe(1)
  })

  it('reads legacy 3.2 personal-study JSON safely without dropping data', () => {
    const legacy = {
      mistakes: [{ id: 'derivative-12-1', drill: makeDrill('derivative', 12), index: 1, wrong: '99', resolved: false }],
      essays: { '2026-12-07': { view: '坚持小步走', example: '每天背五分钟', draft: 'I study five minutes.', phrases: [{ meaning: '五分钟', english: 'five minutes' }] } },
      date: '2027-04-10',
    }
    const mockStorage = { getItem: () => JSON.stringify(legacy) }
    const loaded = readPersonalStudy(mockStorage)
    expect(loaded.date).toBe('2027-04-10')
    expect(loaded.mistakes).toHaveLength(1)
    expect(loaded.essays['2026-12-07'].phrases[0]).toMatchObject({ meaning: '五分钟', english: 'five minutes', example: '' })
  })

  it('detects exam intent and builds honest, grounded examReply without fabricating history', () => {
    expect(examIntent('明天月考了怎么办')).toBe(true)
    expect(examIntent('12月25日考试提醒我')).toBe(true)
    expect(examIntent('考前复盘')).toBe(true)
    expect(examIntent('这道题是哪年考试的')).toBe(false)

    const emptySaved: PersonalStudySaved = { mistakes: [], essays: {}, date: '' }
    const emptyReply = examReply('math', [], [], emptySaved, '明天月考')
    expect(emptyReply).toContain('明天')
    expect(emptyReply).toContain('不会编造历史')

    const bank: Question[] = [
      {
        id: 'math_2024_q01',
        subject: 'math',
        year: 2024,
        number: 1,
        moduleId: 'math_integral',
        moduleName: '一元函数积分学',
        roiTier: 'T0',
        questionType: 'choice',
        passage: '',
        stem: '求 ∫₋₁¹ (3x² - 2x) dx',
        options: ['A. 0', 'B. 2'],
        answer: 'B',
        analysis: '',
        cheatTip: '',
        score: 2,
      },
    ]
    const historyNoStep: AttemptRecord[] = [
      {
        id: 'a1',
        questionId: 'math_2024_q01',
        subject: 'math',
        year: 2024,
        number: 1,
        moduleId: 'math_integral',
        moduleName: '一元函数积分学',
        questionType: 'choice',
        tier: 'forgot',
        userAnswer: 'A',
        expectedAnswer: 'B',
        knowledgePoints: [],
        answeredAt: Date.now(),
        mode: 'normal',
      },
    ]
    const savedWithManual: PersonalStudySaved = {
      date: '2026-12-20',
      essays: {},
      mistakes: [
        {
          id: 'manual-1',
          source: 'manual',
          questionRef: '2024 年第 8 题',
          moduleId: 'math_integral',
          moduleName: '一元函数积分学',
          stepLabel: '第 2 步 代下限',
          errorTag: '抄错符号',
          wrong: '1 - 1 = 0',
          correctStep: '1 - (-1) = 2',
          resolved: false,
          createdAt: Date.now(),
        },
      ],
    }
    const grounded = examReply('math', historyNoStep, bank, savedWithManual, '明天月考')
    expect(grounded).toContain('不猜测错因')
    expect(grounded).toContain('抄错符号')
    expect(grounded).toContain('负号')
    expect(grounded).toContain('2024 年第 8 题')
  })

  it('tracks phrase due dates, rewrite comparison, essay review prompt, and appends rules without removing tutor prompt', () => {
    const now = Date.now()
    expect(isPhraseDue({ meaning: 'a', english: 'b', createdAt: now }, '2026-12-14', '2026-12-14', now)).toBe(false)
    expect(isPhraseDue({ meaning: 'a', english: 'b', createdAt: now - 4 * 86400000 }, '2026-12-14', '2026-12-14', now)).toBe(true)
    expect(isPhraseDue({ meaning: 'a', english: 'b' }, '2026-12-07', '2026-12-14', now)).toBe(true)
    expect(normalizeEnglishCompare('Stay calm, and keep going!')).toBe('stay calm and keep going')
    const p = buildEssayReviewPrompt({ view: '小步坚持', example: '每天早起背5个词', draft: 'I keep going.', phrases: [] }, '2026-12-14')
    expect(p).toContain('不要套万能模板')
    expect(p).toContain('小步坚持')
    expect(p).toContain('每天早起背5个词')

    const sysMath = tutorSystem('math')
    expect(sysMath).toContain('你叫知渡')
    expect(sysMath).toContain('苏格拉底式诊断')
    expect(sysMath).toContain(LOCAL_RULES('math'))
    expect(sysMath).toContain('不凭最终答案反推')
    const sysEng = tutorSystem('eng')
    expect(sysEng).toContain('个人作文词库')
    expect(sysEng).toContain('不套万能模板')
  })
})
