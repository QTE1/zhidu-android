import {questionRef} from './questionSource'
import type {AppState,AttemptRecord} from '../types/storage'
import type {Question,Subject} from '../types/question'
import {canRecommend} from './roiEngine'
import {dateKey,dayMs} from './studyPlan'
import {getRoutineById} from '../data/routines'
import type {Measures} from './coach'

const concept=(q:Question)=>q.routineId||q.moduleId
const title=(q:Question)=>getRoutineById(q.routineId)?.title||q.moduleName
export const overloaded=(results:boolean[])=>results.slice(-5).filter(v=>!v).length>=3
export function focusFor(state:AppState,bank:Question[],subject:Subject,metrics:Measures,now=Date.now()){
 const byId=new Map(bank.filter(q=>q.subject===subject&&canRecommend(q)&&q.year<=2023).map(q=>[q.id,q]))
 const rows=(state.attemptHistory||[]).filter(a=>a.subject===subject&&a.answeredAt<=now&&now-a.answeredAt<14*dayMs&&byId.has(a.questionId)&&byId.get(a.questionId)?.answer===a.expectedAnswer)
 .sort((a,b)=>b.answeredAt-a.answeredAt).slice(0,60)
 const independent=(a:AttemptRecord)=>a.tier==='mastered'&&!metrics[a.id]?.guess&&!metrics[a.id]?.assisted
 // Keep an identified gap until two different examples have been solved independently.
 for(let i=0;i<rows.length;i++){
  const group=rows.slice(i,i+5)
  const misses=group.filter(a=>a.tier!=='mastered')
  if(misses.length<3)continue
  const keys=misses.map(a=>concept(byId.get(a.questionId)!))
  const k=keys.slice().sort((a,b)=>keys.filter(x=>x===b).length-keys.filter(x=>x===a).length)[0]
  const recent=rows.filter(a=>concept(byId.get(a.questionId)!)===k)
  const lastMiss=recent.findIndex(a=>!independent(a))
  const solved=new Set(recent.slice(0,lastMiss).map(a=>a.questionId))
  if(solved.size>=2)continue
  if(solved.size===1&&![...byId.values()].some(q=>concept(q)===k&&!solved.has(q.id)))continue
  const source=byId.get(recent.find(a=>a.tier!=='mastered')!.questionId)!
  const choices=[...byId.values()].filter(q=>concept(q)===k&&!solved.has(q.id))
  const cost=(q:Question)=>Number(!!state.progressMap[q.id])*100+q.score*5+q.number/10
  const alternative=choices.filter(x=>x.id!==source.id).sort((a,b)=>cost(a)-cost(b))[0]
  return {source,title:title(source),solved:solved.size,questions:[...solved.size?[]:[source],...alternative?[alternative]:solved.size?[source]:[]],count:misses.length}
 }
}
export function handoffText(state:AppState,bank:Question[],metrics:Measures,now=Date.now(),days=1){
 const byId=new Map(bank.map(q=>[q.id,q]))
 const min=dateKey(now-(days-1)*dayMs)
 const out=['知渡学习交接 · '+(days>1?min+' 至 ':'')+dateKey(now),'河南专升本。一次只教一个薄弱点，先让我解释思路，再做一道同类题验证。']
 for(const s of ['math','eng'] as const){
  const rows=(state.attemptHistory||[]).filter(a=>a.subject===s&&a.answeredAt<=now&&dateKey(a.answeredAt)>=min&&byId.has(a.questionId))
  const map=new Map<string,{ok:number;n:number}>()
  for(const a of rows){
   const t=title(byId.get(a.questionId)!)
   const count=map.get(t)||{n:0,ok:0};count.n++
   if(a.tier==='mastered'&&!metrics[a.id]?.assisted&&!metrics[a.id]?.guess)count.ok++
   map.set(t,count)
  }
  const focus=focusFor(state,bank,s,metrics,now)
  const names=[...map].sort((a,b)=>(b[1].n-b[1].ok)-(a[1].n-a[1].ok)).slice(0,6)
  out.push((s==='math'?'高数':'英语')+' · 题库作答 '+rows.length+' 次'+(names.length?'，独立答对或自评掌握 / 尝试次数':''))
  if(names.length)out.push(names.map(([k,v])=>k+' '+v.ok+'/'+v.n).join('、'))
  const gaps=rows.filter(a=>a.tier!=='mastered').slice(0,3)
  if(gaps.length)out.push('回看题号：'+gaps.map(a=>questionRef(byId.get(a.questionId)!)).join('、'))
  if(focus)out.push('近期先补：'+focus.title+'，独立过关 '+focus.solved+'/2。')
 }
 return out.join('\n')
}
