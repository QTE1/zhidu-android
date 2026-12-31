import { describe, expect, it } from 'vitest'
import { computeModuleStats, questionDifficultyStars, sortModuleStats, starString, tierForQuestion, moduleTierForQuestions } from '../../src/lib/specialStats'
import { toggleOptionExcluded, isOptionExcluded, clearOptionExcluded, excludedCount, LONG_PRESS_MS } from '../../src/lib/optionExclude'
import type { ModuleMeta } from '../../src/lib/roiEngine'
import type { Question } from '../../src/types/question'
import type { QuestionProgress } from '../../src/types/storage'

function q(partial: Partial<Question> & { id: string; moduleId: string; year: number; score: number }): Question {
  return {
    subject: 'math',
    number: 1,
    questionType: 'choice',
    moduleName: partial.moduleId,
    roiTier: 'T0',
    passage: '',
    stem: 'test stem',
    options: ['A. 1', 'B. 2', 'C. 3', 'D. 4'],
    answer: 'A',
    analysis: '解析内容',
    cheatTip: '',
    ...partial,
  } as Question
}

describe('专项统计：年均占分、每题均分、星级与三维交集排序', () => {
  const modules: ModuleMeta[] = [
    { id: 'm_high', subject: 'math', name: '高频高分好得分', roiTier: 'T0', roiLabel: '重点', fullScore: 30, target120Score: 25 },
    { id: 'm_mid', subject: 'math', name: '中频中分', roiTier: 'T1', roiLabel: '次重点', fullScore: 20, target120Score: 16 },
    { id: 'm_hard', subject: 'math', name: '低频偏难', roiTier: 'T3', roiLabel: '低频', fullScore: 10, target120Score: 4 },
  ] as ModuleMeta[]

  const allQuestions: Question[] = []
  for (let year = 2018; year <= 2022; year++) {
    allQuestions.push(q({ id: `h_${year}`, moduleId: 'm_high', year, score: 10, questionType: 'choice', roiTier: 'T0' }))
    if (year <= 2019) allQuestions.push(q({ id: `m_${year}`, moduleId: 'm_mid', year, score: 10, questionType: 'calc', roiTier: 'T1' }))
    if (year === 2020) allQuestions.push(q({ id: `hard_${year}`, moduleId: 'm_hard', year, score: 10, questionType: 'proof', roiTier: 'T3' }))
  }
  const progressMap: Record<string, QuestionProgress> = {}

  it('年均占分以本科目真题年份数为分母，每题均分为总分/题数', () => {
    const { stats, yearCount, yearMin, yearMax } = computeModuleStats(modules, allQuestions, allQuestions, progressMap, 'math')
    expect(yearCount).toBe(5)
    expect(yearMin).toBe(2018)
    expect(yearMax).toBe(2022)
    const high = stats.find((s) => s.id === 'm_high')!
    expect(high.annualScore).toBeCloseTo(10, 5)
    expect(high.perQuestionScore).toBeCloseTo(10, 5)
    const mid = stats.find((s) => s.id === 'm_mid')!
    expect(mid.annualScore).toBeCloseTo(4, 5) // 20 分 / 5 年
    expect(mid.perQuestionScore).toBeCloseTo(10, 5)
  })

  it('三维交集（最常考∧分值多∧好得分）排最前，依次类推；支持分值和难度切换排序', () => {
    const { stats } = computeModuleStats(modules, allQuestions, allQuestions, progressMap, 'math')
    expect(stats[0].id).toBe('m_high')
    expect(stats[0].strengthCount).toBe(3)
    expect(stats[0].tags).toEqual(['最常考', '分值多', '好得分'])
    expect(sortModuleStats(stats, 'stars')[0].stars).toBeLessThanOrEqual(sortModuleStats(stats, 'stars')[1].stars)
  })

  it('难度星在 1-5 整数内，字符串正好 5 个符号', () => {
    for (const type of ['choice', 'fill', 'calc', 'app', 'proof', 'writing'] as const) {
      const s = questionDifficultyStars(q({ id: 'x', moduleId: 'm', year: 2020, score: 2, questionType: type, roiTier: 'T3' }))
      expect(s).toBeGreaterThanOrEqual(1)
      expect(s).toBeLessThanOrEqual(5)
      expect(Number.isInteger(s)).toBe(true)
    }
    expect(starString(3)).toBe('★★★☆☆')
    expect(starString(5)).toBe('★★★★★')
  })

  it('3 层分类互斥且完备，题数之和等于总题数并统计个人已掌握数', () => {
    const qs = [
      q({ id: 'a', moduleId: 'm_high', year: 2021, score: 2, questionType: 'choice', roiTier: 'T0' }), // must
      q({ id: 'b', moduleId: 'm_high', year: 2021, score: 8, questionType: 'calc', roiTier: 'T1' }), // push
      q({ id: 'c', moduleId: 'm_high', year: 2021, score: 10, questionType: 'proof', roiTier: 'T3' }), // tolerate
      q({ id: 'd', moduleId: 'm_high', year: 2021, score: 10, questionType: 'app', roiTier: 'T3' }), // tolerate
    ]
    expect(tierForQuestion(qs[0])).toBe('must')
    expect(tierForQuestion(qs[2])).toBe('tolerate')
    const { stats } = computeModuleStats([modules[0]], qs, qs, { a: { mastery: 1 } as QuestionProgress }, 'math')
    const tiers = stats[0].tiers
    expect(tiers.reduce((s, t) => s + t.count, 0)).toBe(qs.length)
    expect(moduleTierForQuestions(qs, 'must').length).toBe(tiers[0].count)
    expect(tiers[0].mastered).toBe(1)
  })
})

describe('长按排除干扰项纯逻辑', () => {
  it('切换排除、查询、清空互不影响其它题', () => {
    clearOptionExcluded('q1')
    clearOptionExcluded('q2')
    expect(LONG_PRESS_MS).toBeGreaterThanOrEqual(400)
    expect(toggleOptionExcluded('q1', 'B')).toBe(true)
    expect(isOptionExcluded('q1', 'B')).toBe(true)
    expect(isOptionExcluded('q2', 'B')).toBe(false)
    expect(excludedCount('q1')).toBe(1)
    expect(toggleOptionExcluded('q1', 'B')).toBe(false)
    expect(isOptionExcluded('q1', 'B')).toBe(false)
    toggleOptionExcluded('q1', 'C')
    toggleOptionExcluded('q1', 'D')
    clearOptionExcluded('q1')
    expect(excludedCount('q1')).toBe(0)
  })
})
