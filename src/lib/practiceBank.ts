import type {Question,Subject} from '../types/question'
import type {ModuleMeta} from './roiEngine'

// The old bank used trans_ce for both directions. The 2010 dialogue
// prefixes contain Chinese even on the English-to-Chinese paper.
export function englishToChinese(q:Question){
  if(q.questionType!=='trans_ce')return false
  if(q.year>=2010&&q.year<=2020&&/^eng_\d{4}_q\d+$/.test(q.id))
    return q.number>=86&&q.number<=90||q.year===2010&&q.number>=96&&q.number<=100
  return /英译汉/.test(q.stem)||(!/[一-龥]/.test(q.stem)&&/[a-z]/i.test(q.stem)&&/[一-龥]/.test(q.answer))
}
const split:Record<string,[string,string][]>={
 eng_reading:[['eng_reading','阅读理解'],['eng_tf','阅读判断']],
 eng_fast_score:[['eng_fast_score','英译汉选择'],['eng_banked','十选五']],
 eng_trans_ce:[['eng_trans_ce','汉译英'],['eng_trans_ec','英译汉 · 笔译']],
}
export const parentModule=(id:string)=>Object.keys(split).find(k=>split[k].some(([x])=>x===id))||id
export function practiceModules(source:readonly ModuleMeta[]){
 return source.flatMap(m=>split[m.id]?.map(([id,name])=>({...m,id,name}))??[m])
}
export function practiceQuestion(q:Question):Question{
 const pair=split[q.moduleId]
 if(!pair||q.subject!=='eng')return q
 const [moduleId,moduleName]=pair[Number(q.questionType==='tf'||q.questionType==='banked_cloze'||englishToChinese(q))]
 return {...q,moduleId,moduleName}
}
export function practiceCountLabel(id:string,rows:Question[],subject:Subject){
 const matches=rows.filter(q=>q.moduleId===id&&q.subject===subject)
 if(id==='eng_banked')return new Set(matches.map(q=>q.passageId||q.year)).size+' 组 / '+matches.length+' 空'
 return matches.length+(id==='eng_writing'?' 篇':' 题')
}
/** 专项计数按真题/原创模拟拆分，便于在列表上区分标注。 */
export function practiceCountBreakdown(id:string,rows:Question[],subject:Subject){
 const matches=rows.filter(q=>q.moduleId===id&&q.subject===subject)
 const real=matches.filter(q=>!q.simulated)
 const sim=matches.filter(q=>q.simulated)
 const banked=id==='eng_banked'
 const grp=(r:Question[])=>new Set(r.map(q=>q.passageId||q.year)).size
 const fmt=(r:Question[])=>banked?`${grp(r)} 组 / ${r.length} 空`:`${r.length}${id==='eng_writing'?' 篇':' 题'}`
 return {realLabel:fmt(real), simLabel: sim.length?fmt(sim):'', simCount:sim.length}
}
export const selfGradedEssay=(q:Question)=>q.subject==='eng'&&q.questionType==='writing'&&q.hasVerifiedAnswer===false&&!!q.stem.trim()
/** 原创模拟题：与历年真题严格区分，不进真题统计/模考/每日好题等链路。 */
export const isSimulated=(q:Question)=>q.simulated===true
