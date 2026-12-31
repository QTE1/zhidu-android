import {beforeEach,describe,it,expect,vi} from 'vitest'
import {readFileSync} from 'node:fs'
import {gradeSubjective} from '../../src/lib/gradeSubjective'
import {parseReflectionAnalysis} from '../../src/lib/growthCoach'
import {parseGeneratedAdaptiveQuestions} from '../../src/lib/learnerMemory'
import {parseEssayReview} from '../../src/lib/essayRubric'
import type {Settings} from '../../src/lib/coach'
import type {Question} from '../../src/types/question'
const reply=vi.hoisted(()=>vi.fn())
vi.mock('../../src/lib/tutor',()=>({review:reply}))
const grade=()=>gradeSubjective({} as Settings,{subject:'math',questionType:'calc',stem:'题目',answer:'0',analysis:''} as Question,{text:'0'},new AbortController().signal)
describe('数学模型回复中的单反斜线',()=>{
 beforeEach(()=>reply.mockReset())
 it.each(['\\lim_{x\\to 0}\\sin x','\\frac{1}{2}\\times x','\\begin{aligned}a\\neq b\\end{aligned}','\\sqrt{1+\\tan x}','\\left(x\\right)','\\nabla f\\rightarrow 0','\\theta+\\beta','\\[\\sum_{i=1}^n a_i\\]'])('按原公式保留 %s',async formula=>{
   reply.mockResolvedValue('答题反馈\n' + JSON.stringify({tier:'half',summary:formula,firstIssue:'无',nextStep:'再试'}).replaceAll('\\\\','\\'))
   expect((await grade()).summary).toBe(formula)
 })
 it('正确双转义、换行、引号、Unicode 转义不破坏',async()=>{
   const raw='{"tier":"mastered","summary":"\\\\frac{3}{2}\\nnext\\titem\\u6570\\\"A\\\""}'
   reply.mockResolvedValue(raw)
   expect((await grade()).summary).toBe('\\frac{3}{2}\nnext\titem数"A"')
 })
 it('复盘、作文和题组使用相同规则',()=>{
   expect(parseReflectionAnalysis('{"correct":["\\frac{1}{2}"],"missing":["\\lim"]}').correct).toEqual(['\\frac{1}{2}'])
   expect(parseEssayReview('{"score":12,"deductions":"\\times","replacement":"yes","goal":"再试"}').deductions).toBe('\\times')
   const [q]=parseGeneratedAdaptiveQuestions('[{"questionType":"calc","stem":"求\\lim","answer":"\\frac{1}{2}","analysis":"\\sin x"}]','math')
   expect([q.stem,q.answer,q.analysis]).toEqual(['求\\lim','\\frac{1}{2}','\\sin x'])
 })
 it('结构损坏或错误枚举值仍不能算作正确判分',async()=>{
   reply.mockResolvedValue('{"tier":"mastered" "summary":"\\sin a"}')
   await expect(grade()).rejects.toThrow()
   reply.mockResolvedValue('{"tier":"other","summary":"\\sin a"}')
   await expect(grade()).rejects.toThrow(/缺少结论/)
 })
 it('批改、卡片、记忆、练习和复盘都走统一解析器，存档解析保持严格',()=>{
   for(const path of ['components/Learning.tsx','components/Studio.tsx','lib/tutor.ts','lib/gradeSubjective.ts','lib/growthCoach.ts','lib/dailyShare.ts','lib/learnerMemory.ts','lib/studyActions.ts','lib/essayRubric.ts']){
     expect(readFileSync('src/'+path,'utf8'),path).toContain('parseModelJson(')
   }
   for(const path of ['storage','account','modelApi','stream','modelCatalog'])expect(readFileSync('src/lib/'+path+'.ts','utf8')).not.toContain('parseModelJson(')
 })
})
