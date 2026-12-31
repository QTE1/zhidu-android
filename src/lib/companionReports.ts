import type {AppState,AttemptRecord} from '../types/storage'
import type {Question,Subject} from '../types/question'
import {area,areaLabel,independent} from './path'
import {addReport,completeReport,dialogue} from './dialogue'
import {ready,ask} from './tutor'
import {endpoint} from './modelApi'
import {extractMemoryPatchFromReply} from './learnerMemory'
import {label,type Settings} from './coach'
import type {StudyAction} from './studyActions'

export function snapshot(attempts:AttemptRecord[],byId:Map<string,Question>,p:Settings){
 const groups=new Map<string,{name:string;miss:number;count:number}>()
 let good=0,guess=0,help=0,seconds=0,timed=0
 for(const a of attempts){
   const q=byId.get(a.questionId)
   const m=p.metrics[a.id]
   if(m?.guess)guess++
   if(m?.assisted)help++
   if(m?.seconds){seconds+=m.seconds;timed++}
   const ok=independent(a,p.metrics)
   if(ok)good++
   if(!q)continue
   const k=area(q)
   const group=groups.get(k)||{name:areaLabel(q),miss:0,count:0}
   group.count++
   if(!ok)group.miss++
   groups.set(k,group)
 }
 const weak=[...groups.entries()].sort((a,b)=>b[1].miss-a[1].miss)[0]
 const summary=[label(attempts[0].subject)+' · 完成 '+attempts.length+' 题','独立答对或自评掌握 '+good+' 题',
   guess?'猜题 '+guess+' 次':'',help?'借助提示 '+help+' 次':'',timed?'平均约 '+Math.round(seconds/timed)+' 秒':'',
   weak?.[1].miss?'先补「'+weak[1].name+'」':''].filter(Boolean).join('，')+'。'
 const actions:StudyAction[]=weak?[{kind:'practice',scope:weak[0],count:3}]:[]
 return {summary,actions,good,guess,help}
}
export function statusTip(attempts:AttemptRecord[],byId:Map<string,Question>,p:Settings){
 if(!attempts.length)return ''
 const {good,guess}=snapshot(attempts,byId,p)
 if(guess>=2)return '有几题你拿不准。先看一遍自己的思路，再用一道同类题确认。'
 if(good>=3)return '这组答得比较稳。可以继续练 10 分钟，换一道条件不同的题。'
 if(good>=2)return '有些步骤还不稳。先挑一个卡点，练三道同类基础题。'
 return '先放慢一点。休息两分钟，回来只做一个基础步骤。'
}

const pending:Partial<Record<Subject,AbortController>>={}
export function cancelReports(){
 for(const c of Object.values(pending))c?.abort()
}
if(typeof window!=='undefined')window.addEventListener('coach-reset',cancelReports)
export async function reportRound(attempts:AttemptRecord[],byId:Map<string,Question>,p:Settings,kind:string,withModel=true){
 if(!attempts.length||p.petReport===false)return
 const sub=attempts[0].subject
 const {summary,actions}=snapshot(attempts,byId,p)
 const main=kind+' · '+summary
 const local=kind==='状态短测'?statusTip(attempts,byId,p):'已记入本次学习记录，下一步可以从这里接着练。'
 const key=kind+'-'+attempts[0].id
 const id=addReport(sub,key,main+'\n'+local,actions)
 if(!id||!withModel||p.petModel===false||!p.api||!p.model)return
 pending[sub]?.abort()
 const ctrl=new AbortController()
 pending[sub]=ctrl
 try{
   if(!await ready(endpoint(p).url)||ctrl.signal.aborted||!dialogue(sub).rows.some(x=>x.id===id))return
   const answer=await ask(p,[],'请给我一句具体的鼓励和一个可执行的下一步。',main,'',ctrl.signal,sub,undefined,
     '你是小刺猬渡渡，正在向知渡同步本轮学习。仅依据给出的练习统计，直接对学生说话。限 65 字。不要重复数字，不猜情绪，不要新增题目或输出标签。')
   const {cleanText}=extractMemoryPatchFromReply(answer)
   if(!ctrl.signal.aborted&&cleanText&&cleanText.length<500)completeReport(sub,id,main+'\n'+cleanText,actions)
 }catch{/* The local report is already saved. */}
 finally{if(pending[sub]===ctrl)delete pending[sub]}
}
export function recentAnswers(state:AppState,previous:string|undefined){
 const list=state.attemptHistory||[]
 const i=previous?list.findIndex(a=>a.id===previous):-1
 return list.slice(0,i<0?list.length:i).filter(a=>Math.abs(Date.now()-a.answeredAt)<60000)
}
