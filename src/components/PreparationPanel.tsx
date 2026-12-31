import {SheetSelect} from "./Sheets"
import { useState } from 'react'
import { ChevronRight, Plus, Trash2 } from 'lucide-react'
import { getModulesForSubject } from '../lib/roiEngine'
import { phaseNames, validExamDate, visibleModule, type StudyPlan, type Preparation, type School } from '../lib/studyPlan'
import type { Subject } from '../types/question'

const monthDay = (date:string) => date.slice(5).replace('-',' / ')
const stages = ['三大基础与微分方程 · 阅读、完形、改错','多元、向量与级数 · 翻译与写作','2017–2023 年整卷限时练习','近三年模考 · 错题与红宝书']

export function PhaseSummary({plan}:{plan:StudyPlan}) {
  return <details className="phase-summary">
    <summary>
      <span><b>{plan.phase}阶段</b> · {plan.passed ? '考试已结束' : plan.left ? '距考试 '+plan.left+' 天' : '考试日'}</span>
      <span>阶段安排 <ChevronRight size={15}/></span>
    </summary>

    <ol>{phaseNames.map((name,i)=><li key={name} aria-current={!plan.passed&&plan.index===i?'step':undefined}>
      <span>{name}</span><span>至 {monthDay(plan.ends[i])}</span><span>{stages[i]}</span>
    </li>)}</ol>
    <p>{plan.reserved ? plan.release+' 前，2024–2026 年试卷只用于整卷模考。' : '近三年试卷已开放日常练习。'}考试日期改动时，各阶段和开放日期同步平移。</p>
  </details>
}

type Props={plan:StudyPlan;change:(patch:Partial<Preparation>)=>void}
export function PreparationPanel({plan,change}:Props){
  const {p}=plan
  const [date,setDate]=useState(p.examDate)
  const edit=(index:number,patch:Partial<School>)=>change({schools:p.schools.map((s,i)=>i===index?{...s,...patch}:s)})
  const mark=(index:number,field:'cutoff'|'target',value:string)=>{
    if(!value || (Number(value)>=1 && Number(value)<=300 && /^\d{1,3}(\.\d)?$/.test(value))) edit(index,{[field]:value})
  }
  const goal=(field:'goalMath'|'goalReading'|'goalCloze'|'goalError',value:string,max:number)=>{
    const n=Number(value)
    if(value===''||(Number.isInteger(n)&&n>=0&&n<=max))change({[field]:value===''?0:n} as Partial<Preparation>)
  }
  const setEnd=(i:number,value:string)=>{
    const next=[...(p.phaseEnds??plan.ends.slice(0,3))]
    next[i]=value
    if(next.every(validExamDate)&&next[0]<next[1]&&next[1]<next[2])change({phaseEnds:next})
  }
  return <>
    <h2>我的备考计划</h2>
    <label>考试日期<input type="date" value={date} required onChange={e=>{
      const v=e.target.value
      setDate(v)
      if(validExamDate(v)) change({examDate:v, phaseEnds: undefined})
    }} onBlur={()=>setDate(p.examDate)}/></label>
    <small>当前为{plan.phase}阶段 · 近三年真题于 {plan.release} 开放日常练习。</small>
    <label>当前专业<input maxLength={60} list="zhidu-major-options" placeholder="输入或选择当前专业" value={p.major} onChange={e=>change({major:e.target.value})}/></label>
    <label>报考专业<input maxLength={60} list="zhidu-major-options" placeholder="输入或选择报考专业" value={p.destination} onChange={e=>change({destination:e.target.value})}/></label>
    <datalist id="zhidu-major-options">
      {['人工智能','计算机科学与技术','软件工程','电子信息工程','光电信息科学与工程','数据科学与大数据技术','网络工程','物联网工程','自动化','机械设计制造及其自动化','土木工程','会计学','财务管理','市场营销','英语','汉语言文学','小学教育','护理学','临床医学'].map(name=><option key={name} value={name}/>)}
    </datalist>
    <label>个人安全线（总分）<input type="number" min="1" max="300" placeholder="选填，如 180" value={p.safety??''} onChange={e=>{const v=e.target.value;if(!v||(/^\d+$/.test(v)&&+v<=300))change({safety:v})}}/></label>
    <label>全日时间分配<SheetSelect className="share-pick" value={p.mathShare?String(p.mathShare):''} onChange={e=>{if(e.target.value)change({mathShare:Number(e.target.value)})}}>
      <option value="" disabled>请选择高数 / 英语占比</option>
      {[50,60,70].map(n=><option key={n} value={n}>高数 {n}% · 英语 {100-n}%</option>)}
    </SheetSelect></label>
    <small>专业可以自由输入，也可以从常见专业里选；个人备考参考值不能预测录取，学校往年最低分请单独填写。</small>
    <h3>考试时段</h3>
    <div className="coach-row">
      <label>英语开考<input type="time" value={p.engStart} onChange={e=>change({engStart:e.target.value})}/></label>
      <label>高数开考<input type="time" value={p.mathStart} onChange={e=>change({mathStart:e.target.value})}/></label>
    </div>
    <small>英语默认 09:00–11:30，高数默认 15:00–17:00。整卷模考在接近真实时段时会提醒你按考场节奏做。</small>
    <h3>每日目标</h3>
    <div className="coach-row">
      <label>高数题数<input type="number" min="0" max="200" value={p.goalMath} onChange={e=>goal('goalMath',e.target.value,200)}/></label>
      <label>英语阅读（篇）<input type="number" min="0" max="20" value={p.goalReading} onChange={e=>goal('goalReading',e.target.value,20)}/></label>
      <label>完形（篇）<input type="number" min="0" max="10" value={p.goalCloze} onChange={e=>goal('goalCloze',e.target.value,10)}/></label>
      <label>改错（篇）<input type="number" min="0" max="10" value={p.goalError} onChange={e=>goal('goalError',e.target.value,10)}/></label>
    </div>
    <small>首页与桌宠的今日打卡按这组目标计算，不再写死题数。</small>
    <div className="coach-row"><h3>目标院校</h3>
      {p.schools.length<3&&<button type="button" className="coach-small" onClick={()=>change({schools:[...p.schools,{name:'',cutoff:'',target:''}]})}><Plus size={16}/>添加院校</button>}
    </div>
    {p.schools.length===0&&<small>还没有目标院校。可点“添加院校”填写；不填也能正常生成备考计划。</small>}
    {p.schools.map((s,i)=><fieldset key={i} className="school-editor">
      <div className="coach-row"><label>院校 {i+1}<input maxLength={60} placeholder="学校名称" value={s.name} onChange={e=>edit(i,{name:e.target.value})}/></label>
        <button type="button" aria-label={'移除院校 '+(i+1)} onClick={()=>change({schools:p.schools.filter((_,n)=>n!==i)})}><Trash2 size={18}/></button>
      </div>
      <div className="coach-row">
        <label>往年最低分<input type="number" min="1" max="300" step="0.1" inputMode="decimal" placeholder="选填" value={s.cutoff} onChange={e=>mark(i,'cutoff',e.target.value)}/></label>
        <label>个人总分目标<input type="number" min="1" max="300" step="0.1" inputMode="decimal" placeholder="选填" value={s.target} onChange={e=>mark(i,'target',e.target.value)}/></label>
      </div>
      <label>备注<input maxLength={40} placeholder="如：新增专业，无往年数据" value={s.note??''} onChange={e=>edit(i,{note:e.target.value})}/></label>
    </fieldset>)}
    <small>可填 1–300 分，最多一位小数。往年最低分请按对应专业的招生信息填写，学情分析会分别比较往年分数和个人目标。</small>
    <h3>阶段日期</h3>
    <div className="coach-row">
      <label>基础结束<input type="date" value={plan.ends[0]} onChange={e=>setEnd(0,e.target.value)}/></label>
      <label>强化结束<input type="date" value={plan.ends[1]} onChange={e=>setEnd(1,e.target.value)}/></label>
      <label>真题结束<input type="date" value={plan.ends[2]} onChange={e=>setEnd(2,e.target.value)}/></label>
    </div>
    <small>{p.phaseEnds?'已使用自定义边界。':'默认按考试日期推算。'}改考试日期会恢复默认边界。春节前后 3 天自动降为每天 90 分钟轻练。</small>
    {p.phaseEnds&&<button className="coach-small" onClick={()=>change({phaseEnds:undefined})}>恢复按考试日期推算</button>}
    <h3>练习范围与动效</h3>
    <label className="coach-check"><input type="checkbox" checked={p.reserveRecent} onChange={e=>change({reserveRecent:e.target.checked})}/>3 月 1 日前保留 2024–2026 年真题（只在整卷模考中可用）</label>
    <label className="coach-check"><input type="checkbox" checked={p.hideT3} onChange={e=>change({hideT3:e.target.checked})}/>隐藏高数 T3（中值定理证明、曲线积分）</label>
    <label className="coach-check"><input type="checkbox" checked={p.legacyGrammar} onChange={e=>change({legacyGrammar:e.target.checked})}/>启用英语旧题型（词汇与语法单选）</label>
    <small>影响专项和推荐练习。基础阶段另设微分方程、完形与改错任务。整卷模考与已有错题保留。</small>
    <label className="coach-check"><input type="checkbox" checked={p.wordpackEffects} onChange={e=>change({wordpackEffects:e.target.checked})}/>词卡页粒子背景（开启后更耗电）</label>
    <h3>学习偏好</h3>
    <p>高数从基础切入，重点补薄弱板块；英语从中等偏上起步，保持阅读优势。</p>
  </>
}

function gap(value:string,sum:number[]|null) {
  if(!value) return '未填写'
  if(!sum) return value+' 分 · 两科有估分后显示差距'
  const round=(n:number)=>Math.round(n*10)/10
  const low=round(Number(value)-sum[1]), high=round(Number(value)-sum[0])
  if(high<=0)return value+' 分 · 估分下限已达到'
  if(low<=0)return value+' 分 · 在估分区间内，按下限还差 '+high+' 分'
  return value+' 分 · 还差 '+(low===high?low:low+'–'+high)+' 分'
}
export function SchoolReport({p,sum}:{p:Preparation;sum:number[]|null}) {
  const basis=sum || []
  return <>{!sum&&<p>两科样本不足，有实测估分后会自动显示与目标的差距；你可以先填写个人安全线。</p>}
    <div className="coach-entry"><b>个人安全线</b><p>{gap(p.safety||'',basis)}</p><small>不能低于现有水平</small></div>
    {p.schools.map((s,i)=><div className="coach-entry" key={i}>
    <b>{s.name.trim()||'院校 '+(i+1)}</b>
    <p>往年最低分　{gap(s.cutoff,basis)}</p>
    <p>个人目标　{gap(s.target,basis)}</p>
    {s.note&&<small>{s.note}</small>}
  </div>)}</>
}
export function ScoreTable({p,sub}:{p:Preparation;sub:Subject}) {
  const goals:Record<string,number>={math_integral:30,math_deriv:26,math_limit:22,math_ode:8,math_multi:10,math_vector:7,math_series:5,math_proof_curve:2,eng_reading:42,eng_fast_score:22,eng_error:14,eng_cloze:14,eng_writing:14,eng_trans_ce:10}
  const modules=getModulesForSubject(sub).filter(m=>!m.isBonusPool && visibleModule(m,p))
  return <details className="module-score">
    <summary>各板块分值与个人目标</summary>
    <p>取 2021–2026 年六套卷的年均分值，高数分项目标合计 110，英语合计 116，留出失误空间。120 分参照按年均分的 80% 分配。显示到小数点后一位，单卷分值会变化。{sub==='math'&&p.hideT3?'已隐藏 T3，估分仍按完整试卷计算。':''}</p>
    <table><thead><tr><th>板块</th><th>年均分值</th><th>个人</th><th>120 参照</th></tr></thead>
      <tbody>{modules.map(m=><tr key={m.id}><td>{m.name.split('（')[0]}</td><td>{m.fullScore.toFixed(1)}</td><td><b>{goals[m.id]}</b></td><td>{m.target120Score.toFixed(1)}</td></tr>)}</tbody>
    </table>
  </details>
}
