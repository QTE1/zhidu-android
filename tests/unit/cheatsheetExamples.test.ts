import { describe, it, expect } from 'vitest'
import math from '../../src/data/math_questions.json'
import eng from '../../src/data/eng_questions.json'
import { MATH_CHEATSHEETS, ENG_CHEATSHEETS } from '../../src/data/cheatsheets'
import { ALL_ROUTINES } from '../../src/data/routines'
import { cardExamples, routineExamples } from '../../src/lib/formulaExamples'
import type { Question } from '../../src/types/question'

const bank = new Map<string, Question>()
for (const q of [...math, ...eng] as Question[]) bank.set(q.id, q)

const totalCards =
  MATH_CHEATSHEETS.reduce((n, s) => n + s.items.length, 0) +
  ENG_CHEATSHEETS.reduce((n, s) => n + s.items.length, 0)

describe('公式/语法卡与套路真题例子校验', () => {
  it('每张数学/英语卡都配了一条真题例子', () => {
    const cards = cardExamples()
    expect(cards.length).toBe(totalCards)
    const titles = new Set(cards.map(c => c.title))
    expect(titles.size).toBe(totalCards)
  })

  it('每条套路都配了一条真题例子', () => {
    const routines = routineExamples()
    expect(routines.length).toBe(ALL_ROUTINES.length)
    const ids = new Set(routines.map(r => r.routineId))
    for (const r of ALL_ROUTINES) expect(ids.has(r.id)).toBe(true)
  })

  it('每条卡例子指向的真题在题库中存在，年份/题号一致，且已核验', () => {
    for (const c of cardExamples()) {
      const q = bank.get(c.id)
      expect(q, `缺真题：${c.moduleId} / ${c.title} -> ${c.id}`).toBeTruthy()
      const m = c.id.match(/^(math|eng)_(\d{4})_q(\d+)$/)!
      expect(Number(m[2])).toBe(q!.year)
      expect(Number(m[3])).toBe(q!.number)
      // 作文范文题原卷未附答案，豁免已核验标记，其余必须已核验
      if (q!.questionType !== 'writing') expect(q!.hasVerifiedAnswer, `${c.id} 未核验答案`).toBe(true)
    }
  })

  it('每条套路例子指向的真题在题库中存在且年份/题号一致', () => {
    for (const r of routineExamples()) {
      const q = bank.get(r.id)
      expect(q, `套路缺真题：${r.routineId} -> ${r.id}`).toBeTruthy()
      const m = r.id.match(/^(math|eng)_(\d{4})_q(\d+)$/)!
      expect(Number(m[2])).toBe(q!.year)
      expect(Number(m[3])).toBe(q!.number)
      if (q!.questionType !== 'writing') expect(q!.hasVerifiedAnswer, `${r.id} 未核验答案`).toBe(true)
    }
  })

  it('卡文案已瘦身：口诀 ≤90 字，说明 ≤120 字', () => {
    for (const s of [...MATH_CHEATSHEETS, ...ENG_CHEATSHEETS]) {
      for (const item of s.items) {
        expect((item.mnemonic ?? '').length).toBeLessThanOrEqual(90)
        expect(item.note.length,item.title).toBeLessThanOrEqual(120)
      }
    }
  })

  it('套路文案已瘦身：每条信号/步骤/易错点 ≤120 字，口诀 ≤120 字', () => {
    for (const r of ALL_ROUTINES) {
      expect(r.cheatTip.length).toBeLessThanOrEqual(120)
      for (const arr of [r.signals, r.steps, r.traps]) {
        for (const v of arr) expect(v.length).toBeLessThanOrEqual(120)
      }
    }
  })
})
