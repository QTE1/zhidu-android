import type {Question as Q,QuestionType,Subject} from '../types/question'
import type {AppState} from '../types/storage'
import {gradeErrorCorrection,gradeObjective} from './grading'
import {getRoutineById} from '../data/routines'
import {dateKey,dayMs} from './studyPlan'
export type Paper='A'|'B'|'英语'|'周测'
export const names:Record<QuestionType,string>={choice:'选择',fill:'填空',calc:'计算',app:'应用',proof:'辅助函数',reading:'阅读',tf:'阅读判断',cloze:'完形',banked_cloze:'十选五',trans_choice:'翻译选择',trans_ce:'汉译英',error_corr:'改错',writing:'作文',vocab_grammar:'词汇语法'}
export const causes=['概念没懂','方法不会','思路对但算错','审题看错','时间不够']
export const beliefs=['确定','犹豫','猜的']
/* 河南专升本官方时间：英语 150 分钟、高数 120 分钟，单科满分 150。
   单题建议用时 = 分值 ÷ 150 × 本科总时长；不再叠加难度系数。 */
export const OFFICIAL_EXAM_MINUTES: Record<Subject, number> = { math: 120, eng: 150 };
export const OFFICIAL_FULL_SCORE = 150;
export function questionSeconds(q: Pick<Q, 'subject' | 'score'>) {
  const minutes = OFFICIAL_EXAM_MINUTES[q.subject] ?? 150;
  const score = Number.isFinite(q.score) && q.score > 0 ? q.score : 1;
  return Math.max(1, Math.round((score / OFFICIAL_FULL_SCORE) * minutes * 60));
}
export const limit=(q:Q)=>questionSeconds(q);
export type Row={id:string;value:string;fix?:string;belief?:string;skip?:boolean;seconds:number;mark?:number;checks?:number[];cause?:string;feedback?:string;step?:number;parent?:string;scaffold?:boolean}
export type Report={id:string;subject:Subject;paper:Paper;at:number;rows:Row[];extra:Row[]}
export const emptyRow=(q:Q):Row=>({id:q.id,value:'',seconds:0})
export function validReports(raw:unknown):Report[]{
 if(!Array.isArray(raw))return []
 const ok=(a:unknown)=>Array.isArray(a)&&a.length<=64&&a.every(r=>r&&typeof r.id==='string'&&typeof r.value==='string'&&Number.isFinite(r.seconds)&&Number.isFinite(r.mark)&&(!r.cause||causes.includes(r.cause))&&(!r.feedback||typeof r.feedback==='string')&&(!r.fix||typeof r.fix==='string'))
 return raw.filter(r=>r&&typeof r.id==='string'&&Number.isFinite(r.at)&&['math','eng'].includes(r.subject)&&['A','B','英语','周测'].includes(r.paper)&&ok(r.rows)&&ok(r.extra))
}
export const permitted=(q:Q)=>q.year>=2017&&q.year<=2023&&q.hasVerifiedAnswer===true&&!!q.answer.trim()
export function difficulty(bank:Q[],state:AppState){
 const byId=new Map(bank.map(q=>[q.id,q]))
 const sets=new Map<string,Q[]>(),observed=new Map<string,number[]>()
 const key=(q:Q)=>q.year+q.questionType
 for(const q of bank){const group=sets.get(key(q))??[];group.push(q);sets.set(key(q),group)}
 for(const group of sets.values())group.sort((a,b)=>a.number-b.number)
 if((state.attemptHistory?.length||0)>=200)for(const a of state.attemptHistory||[]){
  const q=byId.get(a.questionId)
  if(!q||a.expectedAnswer!==q.answer)continue
  for(const id of [q.id,q.routineId||q.moduleId]){
   const stat=observed.get(id)??[0,0];stat[0]++;stat[1]+=a.tier==='mastered'?0:a.tier==='half'?.5:1;observed.set(id,stat)
  }
 }
 return (q:Q)=>{
  const group=sets.get(key(q))||[q]
  const pos=group.length>1?Math.max(0,group.findIndex(x=>x.id===q.id))/(group.length-1):.5
  let d=.7*pos+.3*Math.min(1,(q.stem.length+q.analysis.length*.2)/250)
  for(const id of [q.routineId||q.moduleId,q.id]){
   const stat=observed.get(id)
   if(stat)d=(stat[1]+d*2)/(stat[0]+2)
  }
  return d
 }
}
export function makePaper(paper:Paper,sub:Subject,bank:Q[],state:AppState,now=Date.now()){
 const pool=bank.filter(q=>q.subject===sub&&permitted(q)),d=difficulty(pool,state)
 const last=state.diagnostics?.find(r=>r.subject===sub&&r.paper===paper)
 const seen=new Set(last?.rows.map(r=>r.id))
 const cost=(q:Q)=>Number(seen.has(q.id))*10+Number(!!state.progressMap[q.id])*3+Math.abs(d(q)-.43)
 const out:Q[]=[]
 function pick(module:string,type:QuestionType,n=1,test:(q:Q)=>boolean=()=>true){
  const items=pool.filter(q=>q.moduleId==='math_'+module&&q.questionType===type&&test(q)&&!out.includes(q)).sort((a,b)=>cost(a)-cost(b)).slice(0,n)
  if(items.length!==n)throw Error(names[type]+'可用题不足，未使用预留卷。')
  out.push(...items.sort((a,b)=>d(a)-d(b)))
 }
 if(paper==='A'){
  for(const m of ['limit','deriv','integral']){
   pick(m,'choice',2);pick(m,'fill');pick(m,'calc',m==='integral'?2:1)
  }
  pick('integral','app',1,q=>/围成|旋转体/.test(q.stem)&&!/小屋|操场/.test(q.stem))
 }else if(paper==='B'){
  pick('ode','choice',1,q=>/2021_q18|2023_q22/.test(q.id))
  pick('ode','fill')
  pick('ode','calc',1,q=>/2019_q48|2022_q44/.test(q.id))
  pick('ode','choice',1,q=>q.id==='math_2018_q27')
  pick('vector','choice',1,q=>/曲面/.test(q.stem)&&!/旋转/.test(q.stem))
  pick('vector','calc',1,q=>/直线方程/.test(q.stem))
  pick('vector','calc',1,q=>/切平面|times/.test(q.stem))
  pick('multi','choice',1,q=>q.routineId==='math_multi_partial'&&/partial|偏导|[xyz]'/.test(q.stem))
  pick('multi','fill',1,q=>/dz|全微分/.test(q.stem))
  pick('multi','calc',1,q=>q.routineId==='math_multi_double')
  pick('series','choice',1,q=>q.routineId==='math_series_conv')
  pick('series','calc',1,q=>q.stem.includes('收敛域'))
  pick('proof_curve','proof',1,q=>/202[23]_q51/.test(q.id))
 }else if(paper==='英语'){
  for(const type of ['reading','tf','cloze','error_corr','banked_cloze','trans_choice','trans_ce','writing'] as const){
   const rows=pool.filter(q=>q.questionType===type)
   if(type==='trans_ce'||type==='writing'){out.push(...rows.sort((a,b)=>cost(a)-cost(b)).slice(0,type==='writing'?1:2));continue}
   const groups=new Map<string,Q[]>()
   for(const q of rows){const id=q.passageId||String(q.year);groups.set(id,[...groups.get(id)??[],q])}
   const total=(qs:Q[])=>qs.reduce((s,q)=>s+cost(q),0)
   const best=[...groups.values()].filter(g=>g.length===(type==='cloze'?20:type==='error_corr'?10:5)&&new Set(g.map(q=>q.number)).size===g.length).sort((a,b)=>total(a)-total(b))[0]
   if(!best)throw Error(names[type]+'缺少完整题组')
   out.push(...best.sort((a,b)=>a.number-b.number))
  }
 }else{
  const recent=new Set(state.attemptHistory?.filter(a=>now-a.answeredAt<14*dayMs).map(a=>a.moduleId))
  const options=pool.filter(q=>q.options.length>=2&&/^[A-J]$/.test(q.answer)&&!['cloze','banked_cloze'].includes(q.questionType))
  while(out.length<10&&options.length){
   const weight=(q:Q)=>Number(recent.has(q.moduleId))*18+out.filter(o=>o.moduleId===q.moduleId).length*6+cost(q)
   options.sort((a,b)=>weight(a)-weight(b))
   out.push(options.shift()!)
  }
 }
 if(out.length!==({A:14,B:13,英语:53,周测:10})[paper])throw Error('缺少完整题组')
 return out.map(emptyRow)
}
export function question(q:Q,r:Row,paper:Paper):Q{
 if(r.scaffold){
  const correct=q.options[q.answer.charCodeAt(0)-65]
  return {...q,options:[],questionType:'fill',score:2,stem:q.stem+'\n写出判断文章出处所依据的一处原文线索。',answer:(correct||q.answer)+'。结合解析检查证据是否支持该出处。'}
 }
 if(r.step!==undefined&&q.moduleId==='math_ode'){
  const second=q.routineId==='math_ode_second'
  const expr=second?"$y''-3y'+2y=xe^{2x}$":"$xy'+y=\\cos x\\ (x>0)$"
  const answers=second?['二阶常系数非齐次线性方程','$y^*=x(Ax+B)e^{2x}$，指数 2 是单特征根。','$y=C_1e^x+C_2e^{2x}+(\\frac{x^2}2-x)e^{2x}$']:['一阶线性非齐次方程','$y=e^{-\\int P dx}(\\int Qe^{\\int P dx}dx+C)$，此题积分因子为 $x$。','$y=(\\sin x+C)/x$']
  return {...q,questionType:r.step===2?'calc':'fill',options:[],score:r.step===2?5:2,stem:expr+'。'+['判断方程类型。',second?'写出特解待定形式。':'写出通解公式与积分因子。','完整计算通解。'][r.step],answer:answers[r.step],analysis:r.step<2?answers[r.step]:second?"特征根为 1、2。令 $y=e^{2x}u$，得 $u''+u'=x$，取 $u'=x-1$。":"左侧是 $(xy)'$，积分得 $xy=\\sin x+C$。"}
 }
 if(paper==='B'&&r.step===undefined&&q.id==='math_2018_q27')return question(q,{...r,step:2},paper)
 if(q.questionType==='proof')return {...q,stem:q.stem+'\n选做，只需构造辅助函数。',score:2,answer:q.year===2022?'$f(x)=\\ln^2 x$，在 $[a,b]$ 上用中值定理。':q.year===2023?'$f(x)=\\ln(x^2+m)+m/(x^2+m)-1-\\ln m$':q.answer}
 return q
}
export function autoMark(q:Q,r:Row){
 if(r.skip)return 0
 if(q.questionType==='error_corr')return gradeErrorCorrection(q,r.value,r.fix||'').scoreEarned
 if(q.options.length)return gradeObjective(q,r.value).scoreEarned
 if(q.questionType==='fill'&&r.value.trim()&&r.value.replace(/[$\s]/g,'')===q.answer.replace(/[$\s]/g,''))return q.score
 return undefined
}
export function rubric(q:Q):[string,number][]{
 const n=q.score
 if(q.questionType==='writing')return [['内容切题，要点完整',6],['结构清楚，衔接自然',4],['语法准确，核对错误数',5],['词汇与拼写',3],['符合题目字数',2]]
 if(q.questionType==='proof')return [['构造合适的辅助函数',n]]
 if(q.questionType==='trans_ce')return [['主干和时态',1],['关键词与搭配',1],['修饰信息完整、表达通顺',n-2]].filter(x=>Number(x[1])>0) as [string,number][]
 if(q.questionType==='fill')return [['结果与参考答案等价',n]]
 const text=q.analysis.split('【白话破题】').at(-1)!.split('【易错提醒】')[0]
 const steps=text.split(/[①②③④⑤⑥⑦⑧⑨]|\n|(?<=。)/).map(s=>s.trim()).filter(Boolean)
 const first=Math.max(1,Math.floor(n*.4))
 return [[steps[0]||'选对方法并列式',first],[steps.slice(1).join('')||'代入、运算及中间步骤正确',n-first-1],['最终结果与条件正确 · '+q.answer,1]]
}

export const errorGroups=['非谓语动词','定语从句','主谓一致','虚拟语气','固定搭配','时态语态','代词与名词单复数','连词与平行结构']
export const clozeGroups=['原词复现','逻辑连词','固定搭配','词义辨析']
export function category(q:Q){
 if(q.questionType==='error_corr')return q.subTag||'未归类'
 if(q.questionType!=='cloze')return ''
 const key=q.options[q.answer.charCodeAt(0)-65]?.slice(2).trim().toLowerCase()||''
 if(/复现|原词重现/.test(q.analysis)||key.length>3&&q.passage.toLowerCase().split(/\W+/).includes(key))return clozeGroups[0]
 if(/^(yet|and|then|but|although|if|because|however|so|or|though|therefore|otherwise|while|since|until|unless|when|instead|thus)$/.test(key)||/逻辑连词|转折关系/.test(q.analysis))return clozeGroups[1]
 if(q.routineId==='eng_cloze_collocation'||/固定搭配|固定短语/.test(q.analysis))return clozeGroups[2]
 return clozeGroups[3]
}
export const status=(q:Q,r:Row)=>r.skip?'不会':r.mark===q.score?r.belief==='确定'?'掌握':'不稳':r.belief==='确定'?'概念误区':'不会'
export function analyze(rep:Report,bank:Q[]){
 const byId=new Map(bank.map(q=>[q.id,q]))
 function items(rows:Row[]){
  return rows.flatMap(r=>{
   const base=byId.get(r.id)
   if(!base||base.questionType==='proof'&&r.skip)return []
   const q=question(base,r,rep.paper)
   return [{r,q,state:status(q,r),lost:Math.max(0,q.score-(r.mark||0)),key:q.routineId||q.moduleId}]
  })
 }
 const all=items(rep.rows),extra=items(rep.extra)
 const reference=bank.filter(q=>q.subject===rep.subject&&q.year>=2021&&q.year<=2026)
 const sum=(rows:typeof all)=>rows.reduce((s,x)=>s+x.lost,0)
 function groups(field:'moduleId'|'questionType'|'routineId'){
  return Array.from(new Set(all.map(x=>x.q[field]!))).map(id=>{
   const rows=all.filter(x=>x.q[field]===id),q=rows[0].q
   const max=rows.reduce((s,x)=>s+x.q.score,0),lost=sum(rows),rate=1-lost/max
   const points=reference.filter(x=>x[field]===id).reduce((s,x)=>s+x.score,0)/6
   const time=rows.reduce((s,x)=>s+x.r.seconds,0),budget=rows.reduce((s,x)=>s+limit(x.q),0)
   const state=rows.every(x=>x.state==='掌握')?'掌握':rows.some(x=>x.state==='概念误区')?'概念误区':lost?'不会':'不稳'
   const name=field==='moduleId'?q.moduleName:field==='questionType'?names[q.questionType]:getRoutineById(id)?.title||q.moduleName
   const regain=rows.reduce((s,x)=>s+x.lost*([2,3,4].includes(causes.indexOf(x.r.cause||''))?.95:x.r.cause===causes[1]?.75:.6),0)/(lost||1)
   return {id,rows,name,rate,lost,time,budget,state,max,estimate:(1-rate)*points,priority:(1-rate)*points*regain}
  }).sort((a,b)=>b.lost-a.lost)
 }
 const modules=groups('moduleId'),types=groups('questionType')
 const top=groups('routineId').filter(g=>g.state!=='掌握').sort((a,b)=>b.priority-a.priority||b.lost-a.lost).slice(0,5)
 const diagnosis=modules.flatMap(m=>{
  const rows=extra.filter(x=>byId.get(x.r.parent||"")?.moduleId===m.id)
  if(!rows.length)return []
  const fail=rows.find(x=>x.lost>0)?.r.step
  const result=fail===0?'基础缺口':fail===1?'方法不熟':fail===2?'变式迁移不足':rows.length===3?'会但不稳':'基础与同等题通过，变式待测'
  return [m.name+' · '+result+(m.id==='math_ode'&&fail!==undefined?'（'+['认题型','写公式','完整计算'][fail]+'）':'')]
 })
 const quadrants=['掌握','不稳','概念误区','不会'].map(name=>({name,count:all.filter(x=>x.state===name).length}))
 const summary=quadrants.map(g=>g.name+g.count+'题').join('，')+'。'+diagnosis.join('。')+' 优先练习 '+top.map(t=>t.name).join('、')
 return {all,modules,types,top,diagnosis,quadrants,summary}
}
export function follow(rep:Report,bank:Q[],state:AppState){
 const missed=analyze(rep,bank).modules.filter(m=>m.lost>0).slice(0,3)
 const used=new Set(rep.rows.map(r=>r.id)),pool=bank.filter(permitted),d=difficulty(pool,state)
 const out:Row[]=[]
 missed.sort((a,b)=>Number(b.id==='math_ode')-Number(a.id==='math_ode'))
 for(const m of missed){
  const source=m.rows.slice().sort((a,b)=>b.lost-a.lost)[0].q
  const same=pool.filter(q=>q.routineId===source.routineId&&q.subject===source.subject)
  if(m.id==='math_ode'){
   const base=same.find(q=>q.id===(source.routineId==='math_ode_second'?'math_2018_q27':'math_2019_q48'))
   if(base)for(let step=0;step<3;step++)out.push({...emptyRow(base),parent:source.id,step})
   continue
  }
  const scarce=source.routineId==='eng_reading_attitude'&&same.filter(q=>!used.has(q.id)).length===1
  if(scarce)out.push({...emptyRow(source),parent:source.id,step:0,scaffold:true})
  let floor=0
  for(const step of (scarce?[1]:[0,1,2])){
   if(out.length>=8)break
   const aim=[Math.max(0,d(source)-.34),d(source),Math.min(1,d(source)+.19)][step]
   const choices=same.filter(q=>!used.has(q.id)&&(q.stem!==source.stem||!!q.passageId&&q.passageId!==source.passageId))
   const cost=(q:Q)=>Math.abs(d(q)-aim)+(step===1&&q.questionType!==source.questionType?.35:0)+(d(q)<floor?1:0)+(step===2&&q.year===source.year?.6:0)+(state.progressMap[q.id]?0.08:0)
   const q=choices.sort((a,b)=>cost(a)-cost(b))[0]
   if(!q)break
   floor=d(q);used.add(q.id);out.push({...emptyRow(q),step,parent:source.id})
  }
 }
 return out
}
export function reminders(sub:Subject,state:AppState,now=Date.now()){
 const recent=(state.diagnostics||[]).filter(r=>r.subject===sub),day=dateKey(now)
 const stage=[day.slice(0,4)+'-02-20',day.slice(0,4)+'-01-20'].find(v=>day>=v&&day.slice(5,7)<='03')
 const pending=(sub==='math'?['A','B']:['英语']).filter(p=>stage&&!recent.some(r=>r.paper===p&&dateKey(r.at)>=stage))
 return {sunday:new Date(now).getDay()===0&&!recent.some(r=>r.paper==='周测'&&dateKey(r.at)===day),phase:pending.length?stage?.slice(5)+' 阶段复测 · '+pending.join(' / '):''}
}
export function planFor(rep:Report,bank:Q[],now=Date.now()){
 const day=(Date.parse(dateKey(now))-Date.parse(dateKey(rep.at)))/dayMs
 if(day>=14||day<0)return []
 const {top}=analyze(rep,bank)
 return top.map((x,i)=>({id:x.id,name:x.name,weight:i===day%top.length?100:42-i*4}))
}
