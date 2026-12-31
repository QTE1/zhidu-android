import {planFor} from './deep'
import type {Question, Subject} from '../types/question'
import type {AppState, AttemptRecord} from '../types/storage'
import {canRecommend,getModulesForSubject} from './roiEngine'
import {personalTasks} from './personalPlan'
import {getRoutineById} from '../data/routines'

import {dayMs, dateKey, daysLeft, studyPlan, inDaily, inPractice, stageBonus, type StudyPlan} from './studyPlan'
export {dayMs, dateKey, daysLeft, exam} from './studyPlan'
export const label=(s:Subject)=>s==='math'?'高数':'英语'
export const keyOf=(q:Question)=>q.routineId||q.moduleId
export const topic=(q:Question)=>getRoutineById(q.routineId)?.title||q.moduleName
export const objective=(q:Question)=>canRecommend(q)&&['choice','reading','tf','trans_choice','cloze'].includes(q.questionType)&&q.options.length>=2&&/^[A-D]$/.test(q.answer)&&q.answer.charCodeAt(0)-65<q.options.length
export type Measures=Record<string,{seconds:number;kind:'test'|'daily';guess?:boolean;assisted?:boolean;date:number}>
export type Settings={slot?:import('./modelApi').ConnectionSlot;petReport?:boolean;petModel?:boolean;feedback?:Record<string,{style:import('./path').Teaching;useful:boolean;sub:Subject}>;autoGuide?:boolean;teaching?:import('./path').Teaching;minutes:number;targets:[string,string];soundAuto:boolean;wordsAuto:boolean;remind:string;api:string;model:string;protocol?:import('./modelApi').Protocol;effort?:import('./modelApi').Effort;visionModel?:string;textOnly?:boolean;profiles?:import('./modelApi').SavedProfile[];cloud:string;notes:string;diagnosed:Partial<Record<Subject,number>>;metrics:Measures;causes:Record<string,string>;timerEnd:number;timerLeft:number}
export const defaults:Settings={petModel:false,minutes:20,targets:['',''],soundAuto:false,wordsAuto:false,remind:'',api:'',model:'',cloud:'',notes:'',diagnosed:{},metrics:{},causes:{},timerEnd:0,timerLeft:0}
export const prefKey='zhidu.coach.2'
export function readPrefs():Settings{try{return {...defaults,...JSON.parse(localStorage.getItem(prefKey)||'{}')}}catch{return defaults}}
export const historyOf=(state:AppState,sub:Subject)=>(state.attemptHistory||[]).filter(a=>a.subject===sub)
function hash(text:string){let h=2166136261;for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);return h>>>0}
export function priorities(sub:Subject,bank:Question[],state:AppState,now:number,plan?:StudyPlan){
 const groups=new Map<string,Question[]>()
 for(const q of bank){
   // Use all six papers for statistics without exposing reserved questions for practice.
   if(q.subject!==sub||q.year<2021||q.year>2026||!canRecommend(q)||q.moduleId==='eng_legacy_grammar'||q.simulated)continue
   if(plan && !inDaily(q,{...plan,reserved:false}))continue
   const k=keyOf(q);if(!groups.has(k))groups.set(k,[]);groups.get(k)!.push(q)
 }
 const ranked=Array.from(groups,([key,qs])=>{
   const q=qs[0],past=qs.flatMap(x=>state.progressMap[x.id]?[state.progressMap[x.id]]:[])
   const due=past.filter(p=>p.inKillPool&&p.nextReviewAt<=now).length
   const rate=past.length?past.reduce((sum,p)=>sum+p.mastery,0)/past.length:0
   const years=new Set(qs.map(x=>x.year)).size
   const points=qs.reduce((s,x)=>s+x.score,0)/6
   const latest=Math.max(0,...past.map(x=>x.lastAnsweredAt))
   const gap=latest?Math.floor((now-latest)/dayMs):0
   const boost=q.roiTier==='T0'?1.45:q.roiTier==='T1'?1.12:q.roiTier==='T3'?.48:.86
   const need=past.length?1.65-1.36*rate:1
   const access=sub==='math'&&qs.some(x=>x.questionType==='choice')?1.25:1
   const rank=(plan?.index===1 && q.roiTier==='T1' ? 6 : 0)+Math.sqrt(points)*(0.5+years/9)*boost*access*need+Math.min(3,due)*.65+Math.min(1,gap/18)
   return {key,name:topic(q),points,years,rate,gap,due,seen:past.length,rank,qs}
 }).sort((a,b)=>b.rank-a.rank)
 return {ranked,top:ranked.slice(0,Math.ceil(ranked.length*.2))}
}
export function diagnostic(sub:Subject,bank:Question[],state:AppState,now=Date.now()){
 const plan=studyPlan(state.settings.preparation,now)
 const pool=bank.filter(q=>q.subject===sub&&!q.simulated&&inPractice(q,plan)&&objective(q)&&!state.progressMap[q.id])
 const salt=String(now)
 pool.sort((a,b)=>Number(b.year>=2021)-Number(a.year>=2021)||hash(a.id+salt)-hash(b.id+salt))
 const out:Question[]=[]
 const add=(check:(q:Question)=>boolean)=>{const q=pool.find(x=>!out.includes(x)&&check(x));if(q)out.push(q)}
 if(sub==='math'){
   for(const id of ['math_limit','math_deriv','math_integral','math_ode','math_multi','math_vector'])add(x=>x.moduleId===id)
 }else{
   for(const kind of ['trans_choice','reading','tf','cloze']){
     add(x=>x.questionType===kind)
     const prev=out[out.length-1]
     if((kind==='reading'||kind==='cloze')&&prev?.questionType===kind)add(x=>x.questionType===kind&&x.passage===prev.passage)
   }
 }
 while(out.length<6&&out.length<pool.length)add(()=>true)
 return out
}
export type FocusKind='wrong'|'half'|'confusable'|'new'|'solid'
export interface FocusItem{key:string;name:string;kind:FocusKind;weight:number;reason:string;seen:number;misses:number}
export const FOCUS_REASON:Record<FocusKind,string>={
 wrong:'常错考点，优先攻克',
 half:'半生不熟，再练一次',
 confusable:'易混淆，换个条件对比',
 new:'新考点，先打基础',
 solid:'已掌握，少花时间',
}
const FOCUS_WEIGHT:Record<FocusKind,number>={wrong:100,half:82,confusable:72,new:45,solid:6}
const onOwn=(a:AttemptRecord,m:Measures)=>a.tier==='mastered'&&!m[a.id]?.guess&&!m[a.id]?.assisted

// Ranks where the student should spend time next: what keeps going wrong, what is only
// half known, and what is easily confused. Ground that is already solid goes last.
export function rankFocus(sub:Subject,bank:Question[],state:AppState,metrics:Measures={},now=Date.now()){
 const byId=new Map(bank.map(q=>[q.id,q]))
 const groups=new Map<string,{name:string;rows:AttemptRecord[]}>()
 for(const a of historyOf(state,sub).slice(0,60)){
  const q=byId.get(a.questionId)
  if(!q||(a.expectedAnswer&&a.expectedAnswer!==q.answer))continue
  const k=keyOf(q)
  const g=groups.get(k)??{name:topic(q),rows:[]}
  g.rows.push(a);groups.set(k,g)
 }
 const weak=new Set((state.learnerMemory?.weakPoints??[]).filter(w=>w.subject===sub&&w.severity!=='improving').map(w=>w.routineId||w.moduleId))
 const items:FocusItem[]=[]
 for(const [key,g] of groups){
  const wrong=g.rows.filter(a=>a.tier==='forgot').length
  const half=g.rows.filter(a=>a.tier==='half').length
  const own=g.rows.filter(a=>onOwn(a,metrics)).length
  const assisted=g.rows.filter(a=>a.tier==='mastered'&&!onOwn(a,metrics)).length
  const kind:FocusKind=wrong>=2||(wrong>=1&&own===0)?'wrong'
   :half>=1&&own===0?'half'
   :((wrong+half>=1&&own>=1)||assisted>=1)?'confusable'
   :own>=2?'solid':'half'
  let weight=FOCUS_WEIGHT[kind]
  if(weak.has(key)&&kind!=='solid')weight+=18
  if(kind!=='solid'&&g.rows.some(a=>{const p=state.progressMap[a.questionId];return !!p?.inKillPool&&p.nextReviewAt<=now}))weight+=12
  items.push({key,name:g.name,kind,weight,reason:FOCUS_REASON[kind],seen:g.rows.length,misses:wrong+half})
 }
 const names=new Map<string,string>()
 for(const q of bank)if(q.subject===sub)names.set(keyOf(q),topic(q))
 for(const [key,name] of names)if(!groups.has(key))items.push({key,name,kind:'new',weight:FOCUS_WEIGHT.new,reason:FOCUS_REASON.new,seen:0,misses:0})
 return items.sort((a,b)=>b.weight-a.weight||b.misses-a.misses||a.key.localeCompare(b.key))
}
export function todaySet(sub:Subject,bank:Question[],state:AppState,minutes:number,now=Date.now(),batch=0,metrics:Measures={},plan=studyPlan(state.settings.preparation,now)){
 const {top,ranked}=priorities(sub,bank,state,now,plan)
 const tasks=diagnosticWeights(sub,bank,state,now)
 const pool=bank.filter(q=>q.subject===sub&&!q.simulated&&canRecommend(q)&&(tasks.has(keyOf(q))&&inPractice(q,plan)&&q.year<=2023||inDaily(q,plan) &&
   (plan.index!==0 || (sub==='math'?q.roiTier==='T0':!['cloze','error_corr'].includes(q.questionType)))))
 const priority=new Set(top.map(t=>t.key)),rank=new Map(ranked.map((t,i)=>[t.key,i]))
 const focus=new Map(rankFocus(sub,bank,state,metrics,now).map(f=>[f.key,f]))
 const prior=state.progressMap
 const wrong=new Set(pool.filter(q=>prior[q.id]?.inKillPool).map(keyOf))
 const salt=dateKey(now)+':'+batch
 const recent=historyOf(state,sub).slice(0,10)
 const scaffold=sub==='math'?recent.length<5||recent.filter(a=>a.tier==='mastered').length/recent.length<.72:recent.length>=3&&recent.filter(a=>a.tier!=='mastered').length/recent.length>.5
 const out:Question[]=[],seen=new Set<string>()
 const repetitions = new Map<string,number>()
 const used = new Set<string>()
 const varied=new Map(pool.map(q=>[q.id,(hash(salt+q.id+'|'+salt)%10000)/1800]))
 const cost=(q:Question)=>(q.passage&&!seen.has(q.passage)?3:0)+(objective(q)||q.questionType==='banked_cloze'||q.questionType==='vocab_grammar'?2:q.questionType==='writing'?16:q.questionType==='fill'?3:5)
 let left=minutes
 if(plan.index===0 && minutes>0&&!tasks.size){
   const fixed=personalTasks(bank,plan,state)
   const scheduled=sub==='math' ? fixed.active(fixed.ode) : fixed.active([...fixed.cloze,...fixed.corrections,...fixed.reading])
   for(const q of scheduled){
     const amount=q.questionType==='cloze'?.6:q.questionType==='error_corr'?1.5:q.questionType==='reading'?1.5:Math.min(5,minutes/2)
     if(left+.0001<amount)break
     out.push(q);used.add(q.id);left-=amount
     if(q.passage)seen.add(q.passage)
   }
 }
 while(left>=2 && out.length<pool.length){
   const review=out.length%4===1
   const score=(q:Question)=>{
     const p=prior[q.id],k=keyOf(q),due=p?.inKillPool&&p.nextReviewAt<=now
     const core=priority.has(k)
     const repetition=repetitions.get(k)??0
     const stage=stageBonus(q,plan)+(plan.index===3&&p?.inKillPool?55:0)
     return stage+(tasks.get(k)||0)+(focus.get(k)?.weight??45)*.55+(core?18:0)+(due?(review?70:12):p?-38:0)+
       (wrong.has(k)&&!p?8:0)+(q.year>=2021?5:0)+(objective(q)&&scaffold?8:0)+
       (q.passage&&seen.has(q.passage)?6:0)-repetition*9-(rank.get(k)??30)*.32+
       varied.get(q.id)!
   }
   let best:Question|undefined,high=-Infinity
   for(const q of pool){
     const p=prior[q.id]
     if(used.has(q.id)||cost(q)>left||p && p.nextReviewAt>now && (p.inKillPool || dateKey(p.lastAnsweredAt)===plan.today))continue
     const points=score(q);if(points>high){best=q;high=points}
   }
   if(!best)break
   left-=cost(best);out.push(best);used.add(best.id)
   repetitions.set(keyOf(best),(repetitions.get(keyOf(best))??0)+1)
   if(best.passage)seen.add(best.passage)
 }
 // Keep a passage together so the learner only reads it once, as budgeted.
 if(sub==='eng'){
   const groups=new Map<string,Question[]>()
   for(const q of out){
     const key=q.passage||q.id
     if(!groups.has(key))groups.set(key,[])
     groups.get(key)!.push(q)
   }
   return [...groups.values()].flatMap(g=>g.sort((a,b)=>a.number-b.number))
 }
 return out
}
const clamp=(n:number)=>Math.round(Math.min(150,Math.max(0,n)))
export function estimate(sub:Subject,bank:Question[],state:AppState,metrics:Measures,now=Date.now()){
 const qs=new Map(bank.filter(q=>q.subject===sub&&objective(q)).map(q=>[q.id,q]))
 const rows=historyOf(state,sub).filter(a=>qs.has(a.questionId)&&(!a.expectedAnswer||a.expectedAnswer===qs.get(a.questionId)?.answer)&&a.mode==='normal'&&now-a.answeredAt<60*dayMs)
 const first=new Map<string,AttemptRecord>()
 for(const a of [...rows].reverse())if(!first.has(a.questionId))first.set(a.questionId,a)
 const sample=[...first.values()].filter(a=>{
   const p=state.progressMap[a.questionId]
   return !metrics[a.id]?.assisted&&p&&p.attempts<=(state.attemptHistory||[]).filter(r=>r.questionId===a.questionId&&r.answeredAt>=a.answeredAt).length
 })
 const scored=sample.map(a=>{
   const metric=metrics[a.id]
   const weight=Math.pow(.5,(now-a.answeredAt)/(dayMs*28))
   return {module:a.moduleId,w:weight,ok:(a.tier==='mastered'&&!metric?.guess?1:0),time:metric?.seconds}
 })
 const mods=getModulesForSubject(sub).filter(m=>m.fullScore>0)
 const n=scored.length
 const pct=(v:typeof scored)=>v.reduce((a,x)=>a+x.ok*x.w,0)/Math.max(.001,v.reduce((a,x)=>a+x.w,0))
 const global=pct(scored)
 let basis=0,coverage=0
 for(const m of mods){
   const group=scored.filter(a=>a.module===m.id)
   if(group.length)coverage+=m.fullScore
   basis+=m.fullScore*(pct(group)*group.length+global*2)/(group.length+2)
 }
 const mocks=state.mockHistory.filter(m=>m.subject===sub&&m.maxScore>0&&m.durationSec>=1200&&Object.keys(m.answers).length>=20&&now-m.completedAt<=dayMs*90)
 .sort((a,b)=>b.completedAt-a.completedAt).filter((m,i,all)=>all.findIndex(x=>x.year===m.year)===i)
 const last=mocks.slice(0,3).map(m=>m.totalScore/m.maxScore*150)
 const broad=n>=6&&new Set(scored.map(x=>x.module)).size>=3
 const available=broad||!!last.length
 const middle=last.length?last.reduce((a,x)=>a+x,0)/last.length*(n>=6?.75:1)+(n>=6?basis*.25:0):basis
 const half=last.length?Math.max(10,21/Math.sqrt(last.length),...last.map(s=>Math.abs(s-middle))):Math.max(15,69/Math.sqrt(n||1)+(150-coverage)*.17)
 const range=(d=0,w=0)=>[clamp(middle+d-half-w),clamp(middle+d+half+w)] as const
 let future:readonly [number,number]|null=null
 const remaining=daysLeft(now,state.settings.preparation?.examDate)
 if(mocks.length>=3&&remaining>0){
   const a=mocks[0],b=mocks[2],span=(a.completedAt-b.completedAt)/dayMs
   if(span>=14){const trend=(a.totalScore/a.maxScore-b.totalScore/b.maxScore)*150/span
   future=range(Math.max(-15,Math.min(15,trend*Math.min(28,remaining))),8)}
 }
 const times=scored.flatMap(x=>x.time?[x.time]:[])
 return {n,coverage,current:available?range():null,future,confidence:!available?'待测':last.length>=2&&n>=24?'中等':'低',correct:scored.filter(a=>a.ok).length,avg:times.length?Math.round(times.reduce((a,b)=>a+b,0)/times.length):null,mocks:mocks.length}
}
export function diagnosticWeights(sub:Subject,bank:Question[],state:AppState,now:number){
 const tasks=new Map<string,number>()
 for(const kind of (sub==='math'?['A','B','周测']:['英语','周测'])){
   const report=state.diagnostics?.find(r=>r.subject===sub&&r.paper===kind)
   if(report)for(const item of planFor(report,bank,now))tasks.set(item.id,Math.max(tasks.get(item.id)||0,item.weight))
 }
 return tasks
}
