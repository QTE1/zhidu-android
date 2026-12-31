import type { Question, ErrorSubTag, Subject } from '../types/question'
import type { AppState, AttemptRecord, CustomStudyNote } from '../types/storage'
import { dateKey, dayMs, inPractice, type StudyPlan } from './studyPlan'
import {canRecommend} from './roiEngine'

export const surfaceIds = ['2010_q23','2012_q22','2013_q23','2014_q23','2018_q17','2019_q30','2020_q23','2021_q15','2022_q17'].map(id=>'math_'+id)
export const tags:ErrorSubTag[]=['非谓语动词','代词与名词单复数','连词与平行结构','时态语态','定语从句','主谓一致','虚拟语气','固定搭配']
export function dayParts(total:number,share=60){
  const math=Math.round(total*share/100),eng=total-math
  const am=total<240?math:Math.round(math*2/3)
  const pm=total<240?eng:Math.round(eng*5/6)
  return {am,pm,math,eng,night:total-am-pm,mathReview:math-am,engReview:eng-pm}
}
export function ecStats(bank:Question[],history:AttemptRecord[]){
  const byId=new Map(bank.filter(q=>q.questionType==='error_corr').map(q=>[q.id,q]))
  return tags.map(tag=>{
    const rows=history.filter(a=>{const q=byId.get(a.questionId);return q?.subTag===tag&&q.answer===a.expectedAnswer})
    const missed=rows.filter(a=>a.tier!=='mastered').length
    return {tag,count:rows.length,missed,rate:rows.length?Math.round(100*missed/rows.length):null}
  })
}
export function ecNote(q:Question,a:AttemptRecord):CustomStudyNote {
  const [letter,fix]=q.answer.split('|')
  const [mine,word]=a.userAnswer?.split('|')??[]
  const why=mine!==letter?'错误位置判断有误':'找对位置，但修改不完整或不准确'
  const title=(q.subTag||'改错')+' · '+q.year+' 年第 '+q.number+' 题'
  return {id:'ec-'+q.id,subject:'eng',moduleId:'eng_error',moduleName:'短文改错',title,
    note:[q.stem,'错因 · '+why,'当时作答 · '+[mine,word].filter(Boolean).join(' → '),'参考改法 · '+letter+' → '+fix,'规则 · '+q.cheatTip].join('\n'),
    createdAt:a.answeredAt,updatedAt:a.answeredAt,pinned:false}
}
export function addECNote(notes:CustomStudyNote[]=[],q:Question,a:AttemptRecord){
  const next=ecNote(q,a)
  const old=notes.find(n=>n.id===next.id)
  if(!old)return [next,...notes]
  // Preserve edited notes, pins and annotations, even after another miss.
  if(old.updatedAt!==old.createdAt)return notes
  return notes.map(n=>n===old?{...next,pinned:old.pinned}:n)
}
export function personalTasks(bank:Question[],plan:StudyPlan,state:AppState) {
  const pool=bank.filter(q=>!q.simulated&&inPractice(q,plan)&&canRecommend(q))
  const day=Math.floor(Date.parse(plan.today)/dayMs)
  const step=Math.max(0,91-plan.left)
  const rotate=(list:Question[],offset:number,n:number)=>list.length?Array.from({length:Math.min(list.length,n)},(_,i)=>list[(offset+i)%list.length]):[]
  const passages=(type:'reading'|'cloze',size:number,amount:number)=>{
    const groups=new Map<string,Question[]>()
    for(const q of pool)if(q.questionType===type){
      const k=q.passageId||q.passage
      if(!groups.has(k))groups.set(k,[])
      groups.get(k)!.push(q)
    }
    const list=[...groups.values()].filter(g=>g.length===size)
    return Array.from({length:Math.min(list.length,amount)},(_,i)=>list[(day*amount+i)%list.length])
  }
  const equations=pool.filter(q=>q.moduleId==='math_ode'&&['calc','fill'].includes(q.questionType))
  const ec=pool.filter(q=>q.questionType==='error_corr')
  const focus=step<16?tags[Math.floor(step/2)]:null
  const focusPool=focus?ec.filter(q=>q.subTag===focus):[]
  const selected=rotate(focusPool,(step%2)*10,10)
  const mixed=rotate(ec,day*10,ec.length).filter(q=>!selected.includes(q))
  const done=new Set((state.attemptHistory||[]).filter(a=>dateKey(a.answeredAt)===plan.today).map(a=>a.questionId))
  const active=(qs:Question[])=>qs.filter(q=>!done.has(q.id))
  const cloze=passages('cloze',20,1)[0]||[]
  const corrections=[...selected,...mixed].slice(0,10)
  const reading=passages('reading',5,2).flat()
  const ode=rotate(equations,day*2,2)
  return {cloze,corrections,reading,ode,active,focus,done,surfaces:pool.filter(q=>surfaceIds.includes(q.id))}
}
export function reviewList(sub:Subject,bank:Question[],state:AppState,plan:StudyPlan){
  return bank.filter(q=>q.subject===sub&&!q.simulated&&inPractice(q,plan)&&canRecommend(q)&&state.progressMap[q.id]?.inKillPool)
    .sort((a,b)=>state.progressMap[a.id].nextReviewAt-state.progressMap[b.id].nextReviewAt)
}
