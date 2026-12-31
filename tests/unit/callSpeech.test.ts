import {expect,it} from 'vitest'
import {cleanSpeech} from '../../src/lib/voiceSpeech'
import {speakingStyle} from '../../src/lib/liveLesson'
import {unspoken} from '../../src/lib/callSpeech'
it('does not restart the reply when the stream differs only by markdown or spacing',()=>{
 expect(unspoken('第一句。\n\n第二句。末行','**第一句。** 第二句。')).toBe('末行')
 expect(unspoken('第一句。','')).toBe('第一句。')
 expect(unspoken('已经修订过的回答。','先前内容。')).toBe('')
})
it('reads comparisons, limits, powers, functions and bounded integrals',()=>{
 const s=(v:string)=>cleanSpeech(v).replace(/\s/g,'')
 expect(s('a ≥ b ≤ c ≠ d → ∞')).toBe('a大于等于b小于等于c不等于d趋于无穷大')
 expect(s('\\geq \\le \\neq \\to \\infty')).toBe('大于等于小于等于不等于趋于无穷大')
 expect(s('\\lim_{x\\to 0}\\frac{\\sin x}{x}')).toContain('当x趋于0时的极限')
 expect(s('x^2+y^{n}+z^{3}')).toBe('x的平方加y的n次方加z的立方')
 expect(s('\\int_{0}^{1} x^2 dx')).toBe('从0到1的定积分x的平方，积分变量是x')
 expect(s('\\sin x，\\cos x，\\ln x')).toBe('正弦x，余弦x，自然对数x')
 expect(s('\\sqrt{\\frac{a^{2}}{\\sqrt{b}}}')).toContain('根号下根号下b分之a的平方')
 expect(s('\\frac{1}{\\frac{2}{3}}')).toContain('3分之2')
 expect(s('看这里 $\\unknown{a}$。')).toContain('公式看屏幕')
 expect(s('已知 $\\frac{1}{2}$，下一步呢？')).toBe('已知2分之1，下一步呢？')
})
it('uses conversational turn taking',()=>{
 expect(speakingStyle).toMatch(/两三句/)
 expect(speakingStyle).toContain('不寒暄')
 expect(speakingStyle).not.toMatch(/先结论|末总结|小动作|拆包装/)
})
it('keeps English prose intact and recognizes ranges outside math',()=>{
 for(const line of ['a well-known, ten-minute task','The word sin means an offense.','sin','an x-ray uses X-rays','keep a well-known, ten-minute task in mind.']){
   expect(cleanSpeech(line)).toBe(line)
 }
 expect(cleanSpeech('请用 3-5分钟，复习第2-3题。')).toBe('请用 3到5分钟，复习第2到3题。')
 expect(cleanSpeech('第 2 – 3 题需要 3—5 分钟。')).toBe('第 2到3 题需要 3到5 分钟。')
 expect(cleanSpeech('3-5分钟，$3-5$ 也可以算。')).toBe('3到5分钟，3减5 也可以算。')
 expect(cleanSpeech('sin 和 $\\sin x$，a well-known task，\\(x\\neq 2\\)')).toBe('sin 和 正弦x，a well-known task，x不等于2')
 expect(cleanSpeech('这题是 \\[\\frac{1}{\\sqrt{x^2}}\\]。')).toBe('这题是 根号下x的平方分之1。')
 expect(cleanSpeech('在 $$\\lim_{x\\to 0}\\frac{\\sin x}{x}$$ 里')).toBe('在 当x趋于0时的极限x分之正弦x 里')
 expect(cleanSpeech('a well-known task ≠ a ten-minute task')).toBe('a well-known task 不等于 a ten-minute task')
})
it('handles additional math functions, vector notation, Greek letters and set operations',()=>{
 expect(cleanSpeech('$\\arcsin x+\\arccos y+\\arctan z+\\cot x+\\sec x+\\csc x$')).toBe('反正弦x加反余弦y加反正切z加余切x加正割x加余割x')
 expect(cleanSpeech('$\\vec{AB}\\perp\\vec v$')).toBe('向量AB垂直于向量v')
 expect(cleanSpeech('$\\lambda\\mu\\xi\\phi\\epsilon\\sigma$')).toBe(cleanSpeech('λμξφεσ'))
 expect(cleanSpeech('$\\lambda\\mu\\xi\\phi\\epsilon\\sigma$')).not.toMatch(/[λμξφεσ]|公式看屏幕/)
 expect(cleanSpeech('$a\\in A\\cup B\\cap C\\Rightarrow a\\parallel b$')).toBe('a属于A并B交C推出a平行于b')
 expect(cleanSpeech('a∈A∪B∩C⇒a∥b⊥c')).toBe('a属于A并B交C推出a平行于b垂直于c')
 expect(cleanSpeech('$\\iint_D xy\\,dx\\,dy$')).toContain('二重积分')
 expect(cleanSpeech('$\\iiint_{\\Omega}f(x,y,z)\\,dV$')).toContain('三重积分')
 expect(cleanSpeech('∬∭…')).toBe('二重积分三重积分省略号')
 expect(cleanSpeech('$1+2+\\cdots+n$')).toBe('1加2加省略号加n')
})
