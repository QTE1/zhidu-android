import {useState,useEffect} from 'react'
import {ChevronRight} from 'lucide-react'
import type {Question,Subject} from '../types/question'
import type {AppState} from '../types/storage'
import {dayParts,personalTasks,reviewList,ecStats} from '../lib/personalPlan'
import {type StudyPlan} from '../lib/studyPlan'
import {weekKey,readPersonalStudy} from '../lib/personalStudy'
import {echoStats} from '../lib/clozeEcho'
export const writingCount=()=>{
  const {essays}=readPersonalStudy()
  const week=weekKey()
  return [week,week+'#2'].filter(id=>essays[id]?.draft?.trim()).length
}
export function DailyBlocks({plan,study,bank,subject,launch,write,redbook,ode,surfaces}:{
 plan:StudyPlan;study:AppState;bank:Question[];subject:Subject
 launch:(sub:Subject,title:string,minutes:number,questions?:Question[])=>void
 write:()=>void;redbook:(s?:Subject)=>void;ode:()=>void;surfaces:()=>void
}){
 const p=plan.p,slots=dayParts(plan.minutes,p.mathShare)
 const tasks=personalTasks(bank,plan,study)
 const review=(s:Subject,n:number)=>{
   const list=reviewList(s,bank,study,plan).slice(0,Math.max(1,Math.floor(n/3)))
   return <button className="coach-line" key={s} onClick={()=>list.length?launch(s,'晚间复盘',n,list):redbook(s)}>{s==='math'?'高数':'英语'} {n} 分钟 · {list.length?'复习 '+list.length+' 道错题':'回看红宝书'}<ChevronRight/></button>
 }
 const task=(title:string,qs:Question[],minutes:number)=>{
   if(!qs.length)return null
   const incomplete=tasks.active(qs)
   return <button key={title} className="coach-line" onClick={()=>launch(qs[0].subject,title,minutes,incomplete.length?incomplete:qs)}>
     {title}<small>{qs.length-incomplete.length} / {qs.length}</small><ChevronRight/>
   </button>
 }
 return <section className="day-blocks">
   <div className="plan-start"><div className="coach-row"><b>全天安排</b><small>高数 {slots.math} 分 · 英语 {slots.eng} 分</small></div>
   <button className="coach-line" onClick={()=>launch('math','高数训练',slots.am)}>练高数 {slots.am} 分钟<ChevronRight/></button>
   <button className="coach-line" onClick={()=>launch('eng','英语训练',slots.pm)}>练英语 {slots.pm} 分钟<ChevronRight/></button></div>
   {!!slots.night&&<details><summary>晚上 · 复盘 {slots.night} 分钟</summary>{review('math',slots.mathReview)}{review('eng',slots.engReview)}</details>}
   <p>上课可折抵对应时段。短时段先做一部分，剩余任务下次接着练。</p>
   {plan.index===0&&<><h3>基础阶段 · 今天要练</h3>
    {task('微分方程计算',tasks.ode,10)}
    {task('完形一篇 · 12 分钟',tasks.cloze,12)}
    {task('改错一组 · 10 题',tasks.corrections,15)}
    {tasks.focus&&<small>两天一个重点 · {tasks.focus}，不足 10 题时用混合题补齐。</small>}
    {task('阅读两篇',tasks.reading,15)}
   </>}
   <div className="coach-row"><button className="coach-small" onClick={surfaces}>二次曲面识别</button><button className="coach-small" onClick={ode}>微分方程速判</button></div>
   <button className="coach-line" onClick={write}>每周作文 · 已写 {writingCount()} / 2 篇<ChevronRight/></button>
   {plan.index===3&&<button className="coach-line" onClick={()=>redbook()}>复习{subject==='math'?'高数':'英语'}红宝书<ChevronRight/></button>}
 </section>
}
export function ECReport({bank,state,launch}:{bank:Question[];state:AppState;launch:(tag:string)=>void}){
 const stats=ecStats(bank,state.attemptHistory||[])
 return <details className="module-score" data-testid="ec-report"><summary>短文改错 · 8 类错误率</summary>
   <p>最近保存的作答中，未完全答对的次数除以本类作答次数。点击考点可专项练习，未掌握题自动记入英语红宝书。</p>
   <table><thead><tr><th>考点</th><th>错 / 练</th><th>错误率</th></tr></thead>
   <tbody>{stats.map(s=><tr key={s.tag}><td><button onClick={()=>launch(s.tag)}>{s.tag} ›</button></td><td>{s.missed} / {s.count}</td><td>{s.rate===null?'未练':s.rate+'%'}</td></tr>)}</tbody></table>
 </details>
}
export function EchoReport({bank,state}:{bank:Question[];state:AppState}){
 const s=echoStats(bank,state.attemptHistory||[])
 return <details className="module-score" data-testid="echo-report"><summary>完形 · 复现空正确率</summary>
   <p>复现空指正确答案的原词在文章里出现过，做完题后会在解析里标出。这类空靠上下文定位，不靠凭空想词。</p>
   <table><thead><tr><th>类型</th><th>答对 / 练过</th><th>正确率</th></tr></thead>
     <tbody><tr><td>复现空</td><td>{s.correct} / {s.total}</td><td>{s.rate===null?'未练':s.rate+'%'}</td></tr></tbody>
   </table>
 </details>
}
export function ClozeTimer({start,since}:{start:number;since:number}){
 const [now,tick]=useState(Date.now)
 useEffect(()=>{const id=setInterval(()=>tick(Date.now()),500);return()=>clearInterval(id)},[])
 const left=Math.max(0,Math.ceil((start+720000-now)/1000))
 return <div className="timer-line"><b role="timer">完形 · {Math.floor(left/60)}:{String(left%60).padStart(2,'0')}</b>
 <p>{!left?'12 分钟到，先结束计时，剩余空可继续复盘。':now-since>=40000?'这空已用 40 秒，建议暂时跳过。':'先读首句，再看相邻三句中的原词和同义词。'}</p></div>
}
