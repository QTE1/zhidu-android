import {overloaded} from '../lib/studyFocus'
import {useEffect,useMemo,useRef,useState} from 'react'
import {ArrowRight,ChevronRight} from 'lucide-react'
import {analyze,autoMark,beliefs,causes,category,clozeGroups,errorGroups,follow,limit,makePaper,names,question,reminders,type Row,type Paper,type Report} from '../lib/deep'
import type {Question,Subject} from '../types/question'
import type {AppState} from '../types/storage'
import type {Settings} from '../lib/coach'
import {dateKey,dayMs} from '../lib/studyPlan'
import {Count,duration,errorText,Marking} from './Learning'
import {MathText} from './MathText'
import {RegionDiagram} from './questions/RegionDiagram'
import {renderPassageText} from './questions/SplitPassageLayout'
import {confirmAction} from './Sheets'
import {useOptionExclude} from '../lib/optionExclude'
type Draft={updatedAt?:number;rep:Report;i:number;grading:boolean;second:boolean}
const key=(s:Subject,p:Paper)=>'zhidu.deep.'+s+p
const stamp=(p:Paper)=>p==='A'||p==='B'?p+' 卷':p==='英语'?'英语整卷':'周日滚动小测'
const target=(p:Paper)=>p==='英语'?70:p==='周测'?15:50
export function readDeepDraft(s:Subject,p:Paper):Draft|undefined{
 try{
  const saved=JSON.parse(localStorage.getItem(key(s,p))||'null') as Draft|null
  if(!saved||saved.rep?.subject!==s||saved.rep.paper!==p||!Number.isInteger(saved.i)||!(saved.second?saved.rep.extra:saved.rep.rows)?.[saved.i]?.id)return
  return saved
 }catch{return}
}
type Props={subject:Subject;bank:Question[];state:AppState}
export function Schedule({state,subject,open}:{state:AppState;subject:Subject;open:()=>void}){
 const info=reminders(subject,state)
 return info.sunday||info.phase?<button className="coach-line" onClick={open}>{[info.sunday?'周日小测 · 10 题 / 15 分钟':'',info.phase].filter(Boolean).join(' · ')}<ChevronRight/></button>:null
}
export function DeepHome({state,subject,bank,start,history=false}:Props&{start:(paper:Paper)=>void;history?:boolean}){
 const [id,set]=useState('')
 const reports=state.diagnostics?.filter(r=>r.subject===subject)||[]
 const selected=reports.find(x=>x.id===id)||(history?reports[0]:undefined)
 const papers:Paper[]=subject==='math'?['A','B','周测']:['英语','周测']
 return <div className="z-deep">
 {!history&&<>
 <h2>{subject==='math'?'先做哪一半？':'留出 70 分钟，做一份完整诊断'}</h2>
 <p>先独立答完，再一次看答案。每题选把握度，错题标原因。离开自动暂停，返回接着做。</p>
 {papers.map(p=>{
  const draft=readDeepDraft(subject,p),done=reports.find(r=>r.paper===p)
  return <button className="z-row" key={p} onClick={()=>start(p)}>
   <span><b>{stamp(p)} · {p==='A'?'一元微积分':p==='B'?'方程、空间与多元':p==='英语'?'8 组任务':'客观题'}</b>
   <small>{p==='A'?'14 题':p==='B'?'12 题 + 1 道选做':p==='英语'?'53 项':'10 题'} · {target(p)} 分钟{done?' · 上次 '+dateKey(done.at):''}</small></span>
   {draft?'继续':done?'复测':'开始'}<ChevronRight size={16}/></button>
 })}
 <small>只抽 2017–2023 已核答案题，优先未做。{subject==='math'?'二阶非齐次计算取自 2018 第 27 题，改问通解。':'完形整篇 12 分钟，作文 25 分钟。'} 同类题稀缺时会复用。超时可继续。</small>
 </>}
 {reports.length>0&&<><h3>诊断记录</h3><div className="z-flex">{reports.map(r=><button key={r.id} aria-pressed={r.id===selected?.id} onClick={()=>set(r.id)}>{stamp(r.paper)} · {dateKey(r.at).slice(5)}</button>)}</div></>}
 {selected&&<ReportView bank={bank} rep={selected} state={state}/>}
 </div>
}
export function ReportView({rep,bank,state}:{rep:Report;bank:Question[];state:AppState}){
 const data=useMemo(()=>analyze(rep,bank),[rep,bank])
 const old=state.diagnostics?.find(r=>r.paper===rep.paper&&r.subject===rep.subject&&r.at<rep.at)
 const before=old&&analyze(old,bank)
 const {all,modules,types,top,quadrants,diagnosis}=data
 const unstable=all.filter(x=>x.state==='不稳')
 const table=(list:typeof modules)=>list.map(m=>{
 const prior=before?.modules.find(p=>p.id===m.id)
 return <div className="z-stat" key={m.id}><div><b>{m.name}</b><span>{Math.round(m.rate*100)}% · 约丢 {m.estimate.toFixed(1)} 分</span></div>
 <progress max={1} value={m.rate}/><small>{prior?prior.state+' → ':''}{m.state} · {m.rows.length} 题 · 用时 {duration(m.time)} / {duration(m.budget)} {m.time>m.budget?'超时':''}</small></div>
 })
 return <div className="z-deep">
 <small>{dateKey(rep.at)} · {stamp(rep.paper)}{old?' · 对比 '+dateKey(old.at):' · 首次记录'}</small>
 <h2>{unstable.length?'答对了，仍有 '+unstable.length+' 题没把握':modules.some(m=>m.lost)?'从丢分最多的地方补起':'这次作答很稳'}</h2>
 <div className="z-grid">{quadrants.map((g,i)=><div key={g.name}><b>{g.name}　{g.count}</b><small>{['确定且答对','犹豫或猜对','确定却失分','其余失分或不会'][i]}</small></div>)}</div>
 {unstable.length>0&&<p>{[...new Set(unstable.map(x=>x.q.moduleName))].join('、')}有 {unstable.reduce((s,x)=>s+x.q.score,0)} 分靠犹豫或猜对。{rep.subject==='math'?'这些分是排查 70–80 分波动的线索，需结合复测确认。':'下次换材料再做一次。'}</p>}
 {all.some(x=>x.state==='概念误区')&&<p>优先核对「确定却失分」的题，先区分概念误区和计算、审题失误。</p>}
 {diagnosis.map(x=><strong key={x}>{x}</strong>)}
 {!!top.length&&<h3>最值得补的 {top.length} 个点</h3>}
 {top.map((m,i)=><div key={m.id}>{i+1}. {m.name} · 约丢 {m.estimate.toFixed(1)} 分<small>{[...new Set(m.rows.map(x=>x.r.cause||x.state))].join('、')}</small></div>)}
 {!!top.length&&<details><summary>两周专项计划 · 已用于今日选题</summary>
 {Array.from({length:14},(_,i)=><p key={i}>{dateKey(rep.at+i*dayMs).slice(5)}　{top[i%top.length].name} · {i<5?'拆解首错，练 2 题':i<10?'换条件独立做 2 题':'限时复测并复盘'}</p>)}</details>}
 <small>用本卷失分比例乘 2021–2026 年均分值，再按错因估计可提升程度。样本少时仅作参考，板块与题型不能相加。选做题跳过不计。</small>
 <h3>板块得分率</h3>{table(modules)}
 <details><summary>各题型得分与用时</summary>{table(types)}</details>
 <p>超时题型 · {types.filter(t=>t.time>t.budget).map(t=>t.name).join('、')||'无'}</p>
 <h3>错因分布</h3><div className="z-flex">{causes.map(c=><span key={c}>{c} {all.filter(x=>x.r.cause===c).length}</span>)}</div>
 {rep.subject==='eng'&&[errorGroups,clozeGroups].map((tags,i)=><details key={i}><summary>{i?'完形空型 · 规则估计':'改错八类'}（错 / 测）</summary>{tags.map(t=>{
 const rows=all.filter(x=>category(x.q)===t)
 return <p key={t}>{t}　{rows.filter(x=>x.lost).length} / {rows.length}</p>
 })}</details>)}
 <details><summary>逐题回看 · 含追问</summary>{[...rep.rows,...rep.extra].map((r,i)=>{
 const base=bank.find(q=>q.id===r.id);if(!base)return null
 const q=question(base,r,rep.paper)
 return <details key={i}><summary>{i+1}. {names[q.questionType]} · {r.belief} · {r.skip?'跳过':r.mark+'/'+q.score} · {duration(r.seconds)} / {duration(limit(q))}</summary>
 <Prompt q={q}/>{q.options.map(opt=><MathText as="div" text={opt} key={opt} isMath={q.subject==='math'}/>)}<p>我的答案　{r.value} {r.fix}　{r.cause}</p><MathText as="div" text={q.answer+'\n'+q.analysis+'\n'+(r.feedback||'')} isMath={q.subject==='math'}/></details>
 })}</details>
 </div>
}
export function Prompt({q}:{q:Question}){
 return <>{q.passage&&<div className="z-passage" ref={node=>{
  if(!node||node.dataset.scrolled===q.id)return;node.dataset.scrolled=q.id
  const hit=node.querySelector('mark');if(hit)node.scrollTop=hit.getBoundingClientRect().top-node.getBoundingClientRect().top+node.scrollTop-node.clientHeight*.4
 }}>{['cloze','banked_cloze'].includes(q.questionType)?q.passage.split(/(_+\s*\d+\s*_+|\[\d+\])/g).map((part,i)=>i%2===1&&Number(part.replace(/\D/g,''))===q.number?<mark key={i}>{part}</mark>:renderPassageText(part)):renderPassageText(q.passage)}</div>}
 <MathText as="div" className="z-stem" text={q.stem} isMath={q.subject==='math'}/><RegionDiagram id={q.id}/></>
}
export function DeepRun({paper,subject,bank,state,p,finish,back}:Props&{paper:Paper;p:Settings;finish:(r:Report)=>void;back:()=>void}){
 const [draft,save]=useState<Draft>(()=>readDeepDraft(subject,paper)||{rep:{paper,subject,at:0,id:subject+Date.now(),rows:makePaper(paper,subject,bank,state),extra:[]},i:0,grading:false,second:false})
 const {rep,i,grading,second}=draft
 const rows=second?rep.extra:rep.rows,r=rows[i]
 const byId=useMemo(()=>new Map(bank.map(q=>[q.id,q])),[bank])
 const q=question(byId.get(r.id)!,r,paper)
 const optExclude=useOptionExclude(q.id)
 const [message,note]=useState(''),[image,setImage]=useState('')
 const top=useRef<HTMLDivElement>(null)
 const slot=key(subject,paper)
 const done=useRef(false)
 function revise(changes:Partial<Draft>,patch?:Partial<Row>){
  save(old=>{
   const field=old.second?'extra':'rows'
   return {...old,...changes,...patch?{rep:{...old.rep,[field]:old.rep[field].map((v,j)=>old.i===j?{...v,...patch}:v)}}:{}}
  })
 }
 const patch=(next:Partial<Row>)=>revise({},next.mark===q.score?{...next,cause:undefined}:next)
 useEffect(()=>{
  if(done.current)return
  try{localStorage.setItem(slot,JSON.stringify({...draft,updatedAt:Date.now()}))}catch{note('本机空间不足，请保持当前页面并尽快备份。')}
 },[draft,slot])
 useEffect(()=>{
  setImage('');top.current?.closest('.coach-body')?.scrollTo(0,0)
  if(grading)return
  let last=Date.now()
  const reset=()=>{last=Date.now()}
  document.addEventListener('visibilitychange',reset)
  const t=setInterval(()=>{
   if(document.hidden)return
   const delta=Math.floor((Date.now()-last)/1000)
   if(delta<1)return
   last+=delta*1000
   save(old=>{
    const field=second?'extra':'rows'
    if(old.i!==i||old.grading||old.second!==second)return old
    return {...old,rep:{...old.rep,[field]:old.rep[field].map((v,j)=>j===i?{...v,seconds:v.seconds+delta}:v)}}
   })
  },500)
  return()=>{clearInterval(t);document.removeEventListener('visibilitychange',reset)}
 },[i,second,grading])
 const elapsed=(list:Row[])=>list.reduce((a,v)=>a+v.seconds,0)
 const group=rows.filter(v=>byId.get(v.id)?.passageId===q.passageId)
 const optional=q.questionType==='proof'
 const needs=grading&&!r.skip&&!q.options.length
 const causeRequired=grading&&!optionalSkipped()&&r.mark!==undefined&&r.mark<q.score
 function optionalSkipped(){return optional&&r.skip}
 function complete(row:Row){
  const item=question(byId.get(row.id)!,row,paper)
  if(row.skip&&item.questionType==='proof')return true
  return grading?row.mark!==undefined&&(row.mark===item.score||row.cause):row.belief&&(row.skip||row.value.trim()&&(item.questionType!=='error_corr'||row.fix?.trim()))
 }
 async function next(){
  if(!grading&&!second&&i<rows.length-1){
   const completed=rows.filter(v=>complete(v))
   const known=completed.flatMap(v=>{
    const item=question(byId.get(v.id)!,v,paper)
    const n=autoMark(item,v)
    return n===undefined||item.questionType==='proof'&&v.skip?[]:[n===item.score]
   })
   if(overloaded(known)&&known.length>=3&&!sessionStorage.getItem('zhidu.continue.'+rep.id)){
    if(await confirmAction('这一组先学透再加量。只交已答的 '+completed.length+' 题并核分吗？点取消可继续本卷，未答题不会扣分。')){
     const scored=completed.map(v=>({...v,mark:autoMark(question(byId.get(v.id)!,v,paper),v)}))
     save({...draft,grading:true,i:0,rep:{...rep,rows:scored}})
     return
    }
    sessionStorage.setItem('zhidu.continue.'+rep.id,'1')
   }
  }
  if(i<rows.length-1){revise({i:i+1});return}
  const missed=rows.findIndex(v=>!complete(v))
  if(missed>=0){revise({i:missed});return}
  if(!grading){
   const scored=rows.map(v=>({...v,...v.skip?{value:'',fix:''}:{},mark:autoMark(question(byId.get(v.id)!,v,paper),v)}))
   save({...draft,grading:true,i:0,rep:{...rep,[second?'extra':'rows']:scored}})
   return
  }
  if(!second&&paper!=='周测'&&rep.rows.filter(v=>!(v.skip&&byId.get(v.id)?.questionType==='proof')&&(v.mark??0)<question(byId.get(v.id)!,v,paper).score).length<3){
   const extra=follow(rep,bank,state)
   if(extra.length){save({rep:{...rep,extra},grading:false,second:true,i:0});return}
  }
  done.current=true;finish({...rep,at:Date.now()});localStorage.removeItem(slot)
 }
 return <div ref={top} className="z-deep exam-run" key={String(second)+grading+i}>
 <div className="z-clock"><div className="z-flex"><strong>{second?'第二轮追问':stamp(paper)} · {grading?'核分':'作答'} {i+1} / {rows.length}</strong>
 {!grading&&!second&&<Count elapsed={elapsed(rows)} max={target(paper)*60}/>}</div>
 <progress value={i+1} max={rows.length}/>
 <div className="z-flex"><small>{q.year} · 第 {q.number} 题　{(r.scaffold||q.moduleId==='math_ode'&&q.id==='math_2018_q27'&&q.questionType!=='choice'||second&&q.moduleId==='math_ode')?'真题改问':names[q.questionType]}</small>
 <Count elapsed={r.seconds} max={limit(q)}/></div>
 </div>
 <section className="exam-content">
 {second&&<small>{(q.moduleId==='math_ode'?['认题型','写公式或特解形式','完整计算']:['基础','同等','换条件'])[r.step!]}</small>}
 {!second&&['cloze','reading'].includes(q.questionType)&&<div>本篇 <Count elapsed={elapsed(group)} max={q.questionType==='cloze'?720:480}/></div>}
 <Prompt q={q}/>
 {!grading&&q.options.length>0&&<div className="option-exclude-bar"><span>长按选项可排除干扰项，再长按恢复</span>{optExclude.excludedKeys.length>0&&<button type="button" onClick={()=>optExclude.clear()}>恢复已排除（{optExclude.excludedKeys.length}）</button>}</div>}
 {q.options.map((o,j)=>{
 const v=String.fromCharCode(65+j),ex=!grading&&optExclude.isExcluded(v)
 return <button className={'z-option'+(ex?' option-excluded':'')} data-excluded={ex?'true':'false'} {...(grading?{}:optExclude.bind(v))} key={v} aria-pressed={v===r.value} disabled={grading} onClick={()=>patch({value:v,skip:false})}><MathText text={o} isMath={subject==='math'}/>{ex&&<span className="exclude-badge">已排除</span>}</button>
 })}
 {!grading?<>{!q.options.length&&<>
 <textarea rows={q.questionType==='writing'?9:3} aria-label="我的答案" placeholder="在这里作答，或写在纸上，交卷后上传步骤" value={r.value} onChange={e=>patch({value:e.target.value,skip:false})}/>
 {q.questionType==='writing'&&<small>已写 {r.value.match(/[A-Za-z]+(?:['-][A-Za-z]+)*/g)?.length||0} 词</small>}
 <button aria-pressed={r.value==='已在纸上作答'} onClick={()=>patch({value:'已在纸上作答',skip:false})}>已在纸上作答</button>
 </>}
 {q.questionType==='error_corr'&&<input placeholder="正确写法，或填「删除」" value={r.fix||''} onChange={e=>patch({fix:e.target.value,skip:false})}/>}
 </>:<> <p>你的作答 · {r.skip?'跳过':r.value} {r.fix}　{r.belief}</p>
 <strong>参考答案 · {r.mark??'待评'} / {q.score}</strong>
 <MathText as="div" text={q.answer} isMath={subject==='math'}/>
 <details><summary>标准解析</summary><MathText as="div" text={q.analysis} isMath={subject==='math'}/></details>
 {needs&&<Marking {...{q,r,patch,p,image,setImage}}/>}
 {causeRequired&&<><strong>这道题丢分的原因</strong><div className="z-flex">{causes.map(c=><button key={c} aria-pressed={r.cause===c} onClick={()=>patch({cause:c})}>{c}</button>)}</div></>}
 </>}
 {message&&<small>{message}</small>}
 </section>
 <div className="exam-bar">{!grading&&<div className="belief-row">
 <button aria-pressed={!!r.skip} onClick={()=>patch({skip:!r.skip})}>{optional?'跳过选做，不计分':'不会'}</button>
 {!optionalSkipped()&&<div className="beliefs" role="group" aria-label="有多大把握？">{beliefs.map(b=><button key={b} aria-pressed={b===r.belief} onClick={()=>patch({belief:b})}>{b}</button>)}</div>}
</div>}
 <div className="z-flex">
 <button onClick={e=>e.currentTarget.closest(".exam-run")?.querySelector<HTMLDialogElement>(".exam-grid")?.showModal()}>答题卡 · {rows.filter(complete).length}/{rows.length}</button>
 {i>0&&<button onClick={()=>revise({i:i-1})}>上一题</button>}
 <button className="primary" disabled={!complete(r)} onClick={next}>{i<rows.length-1?'下一题':!grading?'交卷并核分':second||paper==='周测'?'生成报告':'完成核分，检查薄弱点'}<ArrowRight size={16}/></button>
 </div>
 </div>
 <dialog className="z-sheet exam-grid" aria-label="答题卡" onClick={e=>{if(e.target===e.currentTarget)e.currentTarget.close()}}><div><header>答题卡 · {rows.filter(complete).length} / {rows.length}<button onClick={e=>e.currentTarget.closest("dialog")?.close()}>完成</button></header><div className="z-deep"><div className="z-flex">{rows.map((v,j)=><button key={j} aria-pressed={!!complete(v)} aria-current={j===i?"step":undefined} onClick={e=>{e.currentTarget.closest("dialog")?.close();revise({i:j})}}>{j+1}</button>)}</div>
 <button onClick={back}>保存进度，稍后继续</button>
 <button onClick={async()=>{try{if(await confirmAction('放弃这次未完成的诊断？之前的报告会保留。')){done.current=true;localStorage.removeItem(slot);back()}}catch(e){note(errorText(e))}}}>放弃本次</button></div></div></dialog>
 </div>
}
