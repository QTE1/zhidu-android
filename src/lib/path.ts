import type {Question,Subject} from '../types/question'
import type {AppState,AttemptRecord} from '../types/storage'
import {keyOf,objective,rankFocus,type FocusItem,type Measures} from './coach'
import {englishToChinese} from './practiceBank'
import {canRecommend} from './roiEngine'

export const areas: Record<string,string>={
 math_limit:'函数与极限',math_deriv:'导数与微分',math_integral:'一元积分',math_ode:'微分方程',
 math_vector:'向量与空间几何',math_multi:'多元微积分',math_series:'级数',math_proof_curve:'中值定理与曲线积分',
 reading:'阅读理解',cloze:'完形填空',tf:'阅读判断',trans_choice:'英译汉选择',vocab_grammar:'词汇语法（旧题）',
 error_corr:'改错',trans_ce:'汉译英',trans_ec:'英译汉笔译',writing:'写作',banked_cloze:'选词填空'
}
export const area=(q:Question)=>q.subject==='math'?q.moduleId:englishToChinese(q)?'trans_ec':q.questionType
export const areaLabel=(q:Question)=>areas[area(q)]||q.moduleName
export const levels=['基础','巩固','进阶']
export const energy=['正常','有点累','想挑战'] as const
export type Energy=typeof energy[number]
export const styles=['先提示','先举例','直接列式','让我先说'] as const
export type Teaching=typeof styles[number]
export const skill=(q:Question)=>q.subject==='math'&&q.stem.includes('方向导数')?'direction':keyOf(q)
export const independent=(a:AttemptRecord,m:Measures)=>a.tier==='mastered'&&!m[a.id]?.guess&&!m[a.id]?.assisted
export function eligible(q:Question){
 return canRecommend(q)&&!q.id.startsWith('ai_')
}
export const canProbe=(q:Question)=>eligible(q)&&(objective(q)||q.questionType==='vocab_grammar'&&q.options.length===4&&/^[A-D]$/.test(q.answer))
export function sections(sub:Subject,bank:Question[]){
 const pool=bank.filter(q=>q.subject===sub&&eligible(q))
 return Object.entries(areas).map(([id,name])=>{
   const items=pool.filter(q=>area(q)===id)
   const auto=items.filter(canProbe).length
   return {id,name,count:auto||items.length,auto:!!auto}
 }).filter(x=>x.count>0)
}
// A relative order inside a single skill, not an empirically calibrated difficulty.
export function complexity(q:Question){
 const symbols=q.stem.match(/\\(?:frac|sqrt|lim|int|sum|begin|ln|sin|cos|tan)\b/g)?.length||0
 const task=canProbe(q)?0:q.questionType==='fill'?32:q.questionType==='proof'||q.questionType==='app'?140:75
 return task+symbols*9+Math.min(175,q.stem.length)*.42+Math.min(1800,q.analysis.length)*.055+
   (q.subject==='eng'?Math.min(300,q.options.join('').length)*.12:0)
}
function mix(id:string,seed:number){
 let n=seed|0
 for(const x of id)n=Math.imul(n^x.charCodeAt(0),16777619)
 n^=n>>>16;n=Math.imul(n,0x7feb352d);n^=n>>>15
 return (n>>>0)/4294967296
}
function choose(pool:Question[],level:number,state:AppState,seed:number){
 if(!pool.length)return
 const fresh=pool.filter(q=>!state.progressMap[q.id])
 const list=(fresh.length?fresh:pool).slice().sort((a,b)=>complexity(a)-complexity(b))
 const size=Math.max(1,Math.ceil(list.length*.43))
 const lo=Math.round((list.length-size)*level/2)
 return list.slice(lo,lo+size).sort((a,b)=>mix(a.id,seed)-mix(b.id,seed))[0]
}
export const scopeSize=(sub:Subject,scope:string)=>scope?6:sub==='math'?12:8
export function setupProbe(sub:Subject,bank:Question[],state:AppState,scope='',seed=Date.now()){
 const pool=bank.filter(q=>q.subject===sub&&canProbe(q)&&(scope?area(q)===scope:q.questionType!=='vocab_grammar'))
 const keys=[...new Set(pool.map(area))].sort((a,b)=>mix(a,seed)-mix(b,seed))
 const result:Question[]=[]
 if(!keys.length)return result
 const used=new Set<string>()
 for(let i=0;i<scopeSize(sub,scope);i++){
   const key=keys[i%keys.length]
   const remaining=pool.filter(q=>!used.has(q.id))
   const same=remaining.filter(q=>area(q)===key)
   const distinct=same.filter(q=>!result.some(t=>skill(t)===skill(q)))
   const q=choose(distinct.length?distinct:same.length?same:remaining,i<keys.length?0:1,state,seed+i)
   if(!q)break
   used.add(q.id);result.push(q)
 }
 return result
}
export function chooseProbeFollowup(bank:Question[],state:AppState,done:Question[],scope:string,m:Measures,seed:number){
 const last=done.at(-1)
 if(!last)return
 const pool=bank.filter(q=>q.subject===last.subject&&canProbe(q)&&(scope?scope===area(q):q.questionType!=='vocab_grammar')&&!done.some(r=>r.id===q.id))
 if(!pool.length)return
 const keys=[...new Set(pool.map(area))]
 const evidence=done.map(q=>({q,a:state.attemptHistory?.find(x=>x.questionId===q.id)}))
 const hits=(k:string)=>evidence.filter(t=>area(t.q)===k)
 const rank=(k:string)=>{
   const group=hits(k)
   if(!group.length)return 100+mix(k,seed)
   const misses=group.filter(t=>t.a&&!independent(t.a,m)).length
   return (misses?10:0)-group.length*12+mix(k,seed)
 }
 const k=keys.sort((a,b)=>rank(b)-rank(a))[0]
 const group=hits(k),prev=group.at(-1)
 const missed=prev?.a&&!independent(prev.a,m)
 const candidates=pool.filter(q=>area(q)===k)
 const targeted=candidates.filter(q=>prev&&skill(q)===skill(prev.q))
 const varied=candidates.filter(q=>!group.some(t=>skill(q)===skill(t.q)))
 const items=missed&&targeted.length?targeted:varied.length?varied:candidates
 return choose(items,missed||!prev?0:group.length>=2?2:1,state,seed+done.length)
}
export function levelFor(results:AttemptRecord[],metrics:Measures,mood:Energy){
 const recent=results.slice(0,3)
 if(mood==='有点累'||!recent.length||!independent(recent[0],metrics))return 0
 if(mood==='想挑战')return 2
 return recent.length>=2&&independent(recent[1],metrics)&&recent[0].questionId!==recent[1].questionId?2:1
}
// The questions of the single topic that most deserves time right now.
function topFocusPool(others:Question[],focus:Map<string,FocusItem>){
 const best=[...new Set(others.map(keyOf))]
  .sort((a,b)=>(focus.get(b)?.weight??45)-(focus.get(a)?.weight??45))[0]
 return best?others.filter(q=>keyOf(q)===best):undefined
}
export function nextPractice(bank:Question[],state:AppState,current:Question,covered:string[],metrics:Measures,mood:Energy,seed:number,scope='',now=Date.now()){
 const byId=new Map(bank.map(q=>[q.id,q]))
 const last=(state.attemptHistory||[]).filter(a=>a.subject===current.subject)
 const related=last.filter(a=>{const q=byId.get(a.questionId);return q&&a.expectedAnswer===q.answer&&skill(q)===skill(current)})
 const level=levelFor(related,metrics,mood)
 const options=bank.filter(q=>q.subject===current.subject&&eligible(q)&&!covered.includes(q.id)&&
  (scope?area(q)===scope||q.routineId===scope||scope==='direction'&&q.stem.includes('方向导数'):q.moduleId!=='eng_legacy_grammar'&&q.questionType!=='banked_cloze'&&q.questionType!=='writing'))
 const focus=new Map(rankFocus(current.subject,bank,state,metrics,now).map(f=>[f.key,f]))
 const narrow=options.filter(q=>skill(q)===skill(current))
 const same=options.filter(q=>area(q)===area(current))
 const past=covered.slice(-3).map(id=>byId.get(id))
 const rotate=!scope&&past.length===3&&past.every(q=>q&&skill(q)===skill(current))
 // A topic that is already solid stops taking time; move to what most needs it.
 const moveOn=!scope&&(rotate||focus.get(keyOf(current))?.kind==='solid')
 const others=options.filter(q=>keyOf(q)!==keyOf(current))
 const target=moveOn&&others.length?topFocusPool(others,focus):undefined
 const pool=target??(narrow.length?narrow:same.length?same:options)
 const picked=choose(pool,target?0:level,state,seed+covered.length)
 if(!picked)return
 const switched=area(picked)!==area(current)||skill(picked)!==skill(current)
 const reason=switched?(focus.get(keyOf(picked))?.reason??'换个考点，稍后再回看'):mood==='有点累'?'先做一步，降低负担':level===0?'同类基础题，再试一次':level===1?'换一个条件，独立验证':mood==='想挑战'?'按你选择的节奏加一点难度':'连续独立完成，试一道进阶题'
 return {picked,level:switched?0:level,reason}
}
export function summarizeProbe(done:Question[],attempts:AttemptRecord[],metrics:Measures){
 return [...new Set(done.map(area))].map(k=>{
   const ids=new Set(done.filter(q=>area(q)===k).map(q=>q.id))
   const group=attempts.filter(a=>ids.has(a.questionId))
   const n=group.filter(a=>independent(a,metrics)).length
   return {id:k,name:areas[k],n,count:group.length,verdict:n<group.length?'优先补':n>=2?'初步稳定':'再测确认'}
 })
}
