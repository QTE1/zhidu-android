import {expect,it,describe} from 'vitest'
import {plainReply} from '../../src/lib/reply'

describe('plain replies',()=>{
 it('removes markdown markers the app does not render',()=>{
  expect(plainReply('这是**重点**，还有*强调*。')).toBe('这是重点，还有强调。')
  expect(plainReply('# 标题\n* 第一条\n- 第二条')).toBe('标题\n· 第一条\n· 第二条')
  expect(plainReply('用 `code` 写')).toBe('用 code 写')
 })
 it('leaves maths and multiplication alone',()=>{
  expect(plainReply('结果是 3*4*5，和 $\\frac{1}{2}$')).toBe('结果是 3*4*5，和 $\\frac{1}{2}$')
  expect(plainReply('a * b * c')).toBe('a * b * c')
 })
 it('collapses blank lines and trailing spaces',()=>{
  expect(plainReply('第一段   \n\n\n\n第二段  ')).toBe('第一段\n\n第二段')
 })
})
