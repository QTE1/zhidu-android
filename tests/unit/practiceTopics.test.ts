import { describe, expect, it } from 'vitest'
import math from '../../src/data/math_questions.json'
import eng from '../../src/data/eng_questions.json'
import {buildModuleBlastQueue, canRecommend, getModulesForSubject} from '../../src/lib/roiEngine'
import type {Question} from '../../src/types/question'
const bank = [...math,...eng] as Question[]
const byId = (id:string)=>bank.find(q=>q.id==='math_20'+id.slice(0,2)+'_q'+id.slice(2))!
const corrected: Record<string,string> = {
  limit:'1501 1502 1503 1712',
  deriv:'1407 1727 1751 1852 2311 2407 2552',
  integral:'1009 1016 1434',
  multi:'1026 1046 1123 1223 1230 1246 1324 1326 1327 1424 1425 1820 1846 2122 2123 2221 2227 2249 2317 2318 2337 2421 2622 2638',
  vector:'2334',
  proof_curve:'1149 1229 1328 1349 1428 1926',
  ode:'1445 1824 2030 2353'
}
describe('专项按主要考点和题型归类',()=>{
  it('按题目所求区分相似标签',async()=>{
    const {topicFor}=await import('../../src/lib/practiceTopics')
    for(const [topic,codes] of Object.entries({
      gradient:['1439','2025','2122'],partial:['1146'],infinitesimal:['1505','1607','2001'],
      definite:['1010','1918'],improper:['2434'],derivative:['2407'],curve:['1229']
    })) for(const code of codes)expect(topicFor(byId(code)).id,code).toBe(topic)
  })
  for(const [key,codes] of Object.entries(corrected)) it(key+' 下只用正确章节和分层',()=>{
    const meta=getModulesForSubject('math').find(m=>m.id==='math_'+key)!
    for(const code of codes.split(' ')){
      const q=byId(code)
      expect([q.moduleId,q.moduleName,q.roiTier],code).toEqual([meta.id,meta.name,meta.roiTier])
    }
  })
  it('英语选择翻译、选词填空、阅读、判断互不混排',()=>{
    for(const [moduleId,topics] of Object.entries({eng_fast_score:['trans_choice','banked_cloze'],eng_reading:['reading','tf']})){
      for(const topicId of topics){
        const rows=buildModuleBlastQueue('eng',bank,{}, {moduleId,topicId,weighted:true})
        expect(rows.length).toBeGreaterThan(0)
        expect([...new Set(rows.map(q=>q.questionType))]).toEqual([topicId])
      }
    }
  })
  it('二重积分、偏导数和曲线积分分池，选错章不放宽条件',()=>{
    const pick=(moduleId:string,topicId:string)=>buildModuleBlastQueue('math',bank,{}, {moduleId,topicId,weighted:true})
    expect(pick('math_multi','double').map(q=>q.id)).toContain('math_2022_q21')
    expect(pick('math_multi','double').map(q=>q.id)).not.toContain('math_2022_q49')
    expect(pick('math_proof_curve','curve').map(q=>q.id)).toContain('math_2011_q49')
    expect(pick('math_integral','double')).toEqual([])
  })
  it('每道可练题恰好归入一个考点，打乱、切年份和仅未掌握不越界',async()=>{
    const {topicsFor,topicFor}=await import('../../src/lib/practiceTopics')
    for (const sub of ['math','eng'] as const) {
      for (const mod of getModulesForSubject(sub)){
        const eligible=bank.filter(q=>q.subject===sub&&q.moduleId===mod.id&&canRecommend(q))
        const topics=topicsFor(eligible,mod.id)
        expect(topics.length).toBeGreaterThan(0)
        for (const weighted of [true,false]){
          const ids=topics.flatMap(t=>{
            const rows=buildModuleBlastQueue(sub,bank,{},{moduleId:mod.id,topicId:t.id,weighted,yearOrder:'desc',unmasteredOnly:true})
            expect(rows.length).toBe(t.count)
            expect(rows.every(q=>topicFor(q).id===t.id)).toBe(true)
            return rows.map(q=>q.id)
          })
          expect(ids.sort()).toEqual(eligible.map(q=>q.id).sort())
        }
      }
    }
  })
})
