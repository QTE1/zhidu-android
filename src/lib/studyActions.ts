import {parseModelJson} from './modelJson'
import {area,areas,canProbe,complexity,eligible,independent} from './path'
import {ALL_ROUTINES} from '../data/routines'
import type {Question,Subject} from '../types/question'
import type {AppState} from '../types/storage'
import type {Measures} from './coach'

export type StudyAction={kind:'practice'|'pulse';scope:string;count:number}
export const pulse:StudyAction={kind:'pulse',scope:'',count:4}
const named:Record<string,string>={...areas,direction:'方向导数',...Object.fromEntries(ALL_ROUTINES.map(r=>[r.id,r.title]))}
export const actionLabel=(a:StudyAction)=>a.kind==='pulse'?'学习状态短测':named[a.scope]
export function normalizeActions(raw:unknown):StudyAction[]{
 if(!Array.isArray(raw))return []
 const out:StudyAction[]=[]
 for(const a of raw){
   if(!a||typeof a!=='object'||out.length>=3)continue
   if(a.kind==='pulse'){if(!out.some(x=>x.kind==='pulse'))out.push(pulse);continue}
   if(a.kind!=='practice'||typeof a.scope!=='string'||!Object.hasOwn(named,a.scope)||out.some(x=>x.scope===a.scope))continue
   out.push({kind:'practice',scope:a.scope,count:Number.isInteger(a.count)?Math.max(1,Math.min(8,a.count)):5})
 }
 return out
}
const matches=(q:Question,scope:string)=>area(q)===scope||q.routineId===scope||(scope==='direction'&&q.stem.includes('方向导数'))
export function questionsFor(a:StudyAction,sub:Subject,bank:Question[],state:AppState,seed=Date.now()){
 const pool=bank.filter(q=>q.subject===sub&&eligible(q)&&(a.kind==='pulse'?canProbe(q)&&q.questionType!=='vocab_grammar':matches(q,a.scope)))
 const score=(q:Question)=>{
  const p=state.progressMap[q.id]
  return (p?.inKillPool&&p.nextReviewAt<=seed?0:!p?1:p.inKillPool?2:3)*1000+complexity(q)+(q.year<2021?14:0)+Math.random()*32
 }
 const list=pool.map(q=>({q,s:score(q)})).sort((a,b)=>a.s-b.s).map(x=>x.q)
 if(a.kind==='practice')return list.slice(0,a.count)
 const result:Question[]=[]
 const add=(candidates:Question[])=>{
   const found=candidates.find(q=>!result.some(x=>area(x)===area(q)))
   if(found)result.push(found)
 }
 // Use one familiar item, a weak area, then two new transfers if available.
 const brief=(q:Question)=>q.stem.length+q.options.join('').length<220&&q.passage.length<1200
 const fresh=list.filter(q=>!state.progressMap[q.id])
 add(list.filter(q=>brief(q)&&state.progressMap[q.id]?.mastery===1))
 if(!result.length)add(fresh.filter(q=>brief(q)&&(q.moduleId==='math_limit'||q.questionType==='trans_choice')))
 const weak=new Set((state.attemptHistory||[]).filter(x=>x.subject===sub&&x.tier!=='mastered').slice(0,10).map(x=>x.moduleId))
 add(fresh.filter(q=>weak.has(q.moduleId)&&brief(q)))
 for(const candidates of [fresh.filter(brief),fresh,list]){
   while(result.length<a.count){
     const old=result.length;add(candidates)
     if(old===result.length)break
   }
 }
 return [...result,...list.filter(q=>!result.includes(q))].slice(0,a.count)
}
const aliases:Record<string,RegExp>={
 direction:/方向导数/,math_deriv_tangent:/切线/,math_limit_equiv:/等价无穷小/,math_limit_asymptote:/渐近线/,
 math_series_power:/幂级数/,math_multi_double:/二重积分/,math_multi_partial:/偏导|全微分/,
 math_int_parts_trig:/分部积分/,math_limit_domain:/定义域/,math_limit:/极限|连续性/,math_deriv:/导数|求导|微分法/,
 math_ode:/微分方程/,math_multi:/多元/,math_integral:/积分/,math_vector:/向量|空间几何/,math_series:/级数/,
 math_proof_curve:/中值定理|证明题/,reading:/阅读/,cloze:/完形/,trans_choice:/英译汉选择|翻译选择/,trans_ec:/英译汉(?!选择)/,trans_ce:/汉译英/,tf:/判断题/,
 writing:/作文|写作/,vocab_grammar:/词汇|语法/,error_corr:/改错/,banked_cloze:/选词填空|十选五/
}
export function wantsPulse(text:string){
 const s=text.replace(/\s/g,'')
 return !/不想|不用|别测|不测|不要|取消|怎么测|如何测|什么是|为什么|先别/.test(s)&&
  /(?:测|评估|检测|看看|检查|了解).{0,16}(?:学习状态|学习水平|学习情况|专注度|状态怎么样|现在的状态|今天的状态|当前状态|我的状态)|(?:学习状态|当前状态|现在的状态|今天的状态|我的状态).{0,8}(?:测|评估|检测)|^(?:我想|帮我|给我)?(?:测一测|测测|测试|测一下|测下)状态/.test(s)
}
export function makeCatalog(sub:Subject,bank:Question[],state:AppState,metrics:Measures){
 const counts=new Map<string,number>(),stats=new Map<string,{n:number;miss:number}>()
 const questions=new Map<string,Question>()
 for(const q of bank){
   if(q.subject!==sub||!eligible(q))continue
   questions.set(q.id,q)
   for(const id of new Set([area(q),q.routineId,q.stem.includes('方向导数')?'direction':undefined])){
    if(id&&Object.hasOwn(named,id))counts.set(id,(counts.get(id)||0)+1)
   }
 }
 for(const a of (state.attemptHistory||[]).filter(a=>a.subject===sub).slice(0,45)){
   const q=questions.get(a.questionId)
   if(!q||q.answer!==a.expectedAnswer)continue
   for(const id of new Set([area(q),q.routineId,q.stem.includes('方向导数')?'direction':undefined])){
     if(!id)continue
     const v=stats.get(id)||{n:0,miss:0}
     v.n++;if(!independent(a,metrics))v.miss++
     stats.set(id,v)
   }
 }
 return [...counts].map(([scope,size])=>{
   const n=stats.get(scope)?.n||0,miss=stats.get(scope)?.miss||0
   const mem=state.learnerMemory?.weakPoints.some(w=>w.subject===sub&&(w.moduleId===scope||w.routineId===scope)&&w.severity!=='improving')
   const priority=(miss?10+miss/(n+1)*5:!n?2:0)+(mem?7:0)+(Object.hasOwn(areas,scope)?1:0)+(size>=5?1:0)
   return {scope,size,n,miss,priority,name:named[scope]}
 }).sort((a,b)=>b.priority-a.priority)
}
type Catalog=ReturnType<typeof makeCatalog>
export function actionPrompt(c:Catalog,call=false){
 return '本机题库可选训练（代码、题型、最近作答数/待巩固数）：'+c.map(v=>v.scope+' '+v.name+' '+v.n+'/'+v.miss).join('；')+
  '\n只有学生想规划下一步、刷题或测试时，'+(call?'不要列举练习，':'先用两三句话说明为什么练，再')+'在正文后、记忆标签前输出一行 [[STUDY:{"choices":[{"kind":"practice","scope":"题型代码","count":5}]}]]。推荐一到三种，只用上方真实代码，按优先顺序。学习状态短测用 {"kind":"pulse"}。不要声称已跳转。单纯问知识不附加练习。'
}
export function suggest(text:string,c:Catalog,raw=''){
 const marker=/\[\[STUDY:\s*([\s\S]*?)\]\]/gi
 const tag=marker.exec(raw)?.[1]
 let reply=raw.replace(marker,'').replace(/\[\[STUDY:[\s\S]*$/i,'').trim()
 let actions:StudyAction[]=[]
 const limit=(a:StudyAction)=>{
   if(a.kind==='pulse')return a
   const item=c.find(x=>x.scope===a.scope)
   return item?{...a,count:Math.min(item.size,a.count)}:null
 }
 if(tag)try{actions=normalizeActions(parseModelJson(tag).choices).map(limit).filter((a):a is StudyAction=>!!a)}catch{/* use local selections */}
 const direct=wantsPulse(text)
 const intent=text.replace(/\s/g,'')
 const negative=/不想练|不要出题|不刷题|不用规划|不想刷|不想做题|不要规划|别出题|先别练|不用出题/.test(intent)
 const request=/(?:^|[，。！？、,；]|请|帮我|给我|再|想|先|继续|需要|能不能|可以)(?:出|来|练|做|刷|推荐|生成)(?:[一二三四五六七八九十两几\d]+[道组个套]?|些|点|一批|一道|同类|相似|类似).{0,14}(?:题|练习)|(?:帮我|给我|请|^)(?:出题|刷题|推荐.{0,8}题|来几道)|(?:想练|要练|先练|再练|练什么|练哪|做哪些|专项训练|题型推荐|练习一下|练\d+道)|(?:规划|安排).{0,15}(?:练|题|学习|今天|明天|下一步)|下一步(?:练|刷|做哪些)/.test(intent)
 const reviewing=/算不出|看不出|做不出|刚练|练过|指出|这[道个]?题|那[道个]?题|解题|错在哪|下一步怎么/.test(intent)
 const wants=!negative&&request
 if(!direct&&(negative||!wants&&(reviewing||!/想做点不一样|换个练法/.test(intent))))actions=[]
 if(direct)actions=[pulse]
 else if(wants){
   const count=Math.min(8,Math.max(1,Number(text.match(/(\d+)\s*[道题]/)?.[1]||5)))
   const specific=Object.entries(aliases).find(([k,re])=>re.test(text)&&c.some(v=>v.scope===k))
   const mentioned=Object.entries(aliases).map(([id,re])=>({id,pos:reply.search(re)})).filter(x=>x.pos>=0).sort((a,b)=>a.pos-b.pos)
   const preferred=mentioned.flatMap(x=>c.filter(v=>v.scope===x.id))
   const selected=specific?c.filter(x=>x.scope===specific[0]):preferred.length?preferred:c.filter(x=>Object.hasOwn(areas,x.scope))
   if(specific||!actions.length)actions=selected.slice(0,3).map(x=>({kind:'practice',scope:x.scope,count:Math.min(x.size,count)}))
 }
 if(!reply&&actions.length){
   const first=c.find(x=>x.scope===actions[0].scope)
   reply=actions[0].kind==='pulse'?'用四道短题看看你现在的节奏。独立作答，拿不准就标记猜题。':
    (first?.miss?'最近「'+first.name+'」有 '+first.miss+' 次需要巩固。':'建议先从「'+first?.name+'」开始。')+'先做一小组，再根据结果调整。'
 }
 return {actions,reply,direct}
}
export function spokenChoice(text:string,actions:StudyAction[]){
 const s=text.trim().replace(/[，。！!、 ]/g,'')
 const index=['一','二','三'].findIndex((v,i)=>new RegExp('^(我选|选|就|开始|练|做)?第?('+v+'|'+(i+1)+')(个|项|组|种)?$').test(s))
 if(index>=0)return actions[index]
 return actions.find(x=>s===actionLabel(x)||s==='我选'+actionLabel(x))
}
