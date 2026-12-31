import {questionRef} from '../lib/questionSource'
import {Handoff} from './Connections'
import {focusFor,handoffText,overloaded} from '../lib/studyFocus'
import {appVersion} from '../lib/githubRelease'
import {useAccount,useRelease} from './Account'
import {DeepHome,DeepRun,Schedule,readDeepDraft} from './Deep'
import {QuickHelp} from './Learning'
import {diagnosticWeights} from '../lib/coach'
import {analyze,permitted,question,questionSeconds,type Paper,type Report} from '../lib/deep'
import {confirmAction} from "./Sheets"
import {DailyBlocks,ECReport,EchoReport,ClozeTimer,writingCount} from './DayTasks'
import {EquationSprint} from './EquationSprint'
import {SurfaceAtlas} from './SurfaceAtlas'
import {dayParts,personalTasks} from '../lib/personalPlan'
import {VoiceRoom} from './VoiceRoom'
import {Cloud,AudioLines,CalendarDays,Palette,Download,ListRestart} from 'lucide-react'
import {speech} from '../lib/tutor'
import {Moments} from './Moments'
import {PetButton} from './PetButton'
import {useOptionExclude} from '../lib/optionExclude'
import {actionLabel,questionsFor,type StudyAction} from '../lib/studyActions'
import {reportRound,recentAnswers,statusTip,cancelReports} from '../lib/companionReports'
import './assistant.css'
import {ThoughtBox,ReviewNote} from './SolutionNote'
import {amendNote,submitDraft} from '../lib/solutionNotes'
import type {AttemptRecord} from '../types/storage'
import {createContext,useContext,useEffect,useRef,useState,useMemo,type ReactNode,type Dispatch,type SetStateAction} from 'react'
import {AnimatePresence,motion,useReducedMotion} from 'framer-motion'
import {ArrowRight,ChartNoAxesCombined,ChevronLeft,ChevronRight,Clock3,GraduationCap,Settings2,Sparkles,Target,Timer,X} from 'lucide-react'
import type {Question,Subject} from '../types/question'
import type {AppState,GrowthMessage,GrowthStage,LearnerProfileMemory,VocabEntry} from '../types/storage'
import {applyDepthResult,applyReflectionResult,applyStageResults,depthLabel,evaluateRoundStages,markGrowthMessagesRead,pickQuestionsForType} from '../lib/growthCoach'
import {PhaseSummary,PreparationPanel,SchoolReport,ScoreTable} from './PreparationPanel'
import {inPractice,inDaily,studyPlan,minuteChoices,normalizePreparation,hasPersonalPlan,phaseHint,type StudyPlan,type Preparation} from '../lib/studyPlan'
import {dayMs,dateKey,defaults,estimate,historyOf,keyOf,label,prefKey,priorities,readPrefs,todaySet,topic,type Settings} from '../lib/coach'
import {buildAdaptiveDrillSet, refreshLearnerSignals, sameLearnerSignals} from '../lib/learnerMemory'
import {canRecommend} from '../lib/roiEngine'
import {applyQuestionOutcome} from '../lib/practiceSession'
import {gradeObjective} from '../lib/grading'
import {area,areas,areaLabel,canProbe,chooseProbeFollowup,eligible,independent,levels,nextPractice,sections,setupProbe,skill,scopeSize,summarizeProbe,styles,type Energy} from '../lib/path'
import {RegionDiagram} from './questions/RegionDiagram'
import {QuickSolution} from './questions/QuickSolution'
import {InPlaceTeacher,Pace,Rhythm,SmallStep} from './StudyGuide'
import './guide.css'
import {android,service,syncCloud,syncDialogue} from '../lib/tutor'
import {clearDialogue} from '../lib/dialogue'
import {applyMemoryPatch} from '../lib/learnerMemory'
import {createEmptyLearnerMemory} from '../lib/storage'
import {mergeStudyState} from '../lib/transfer'
import {QuestionRenderer} from './questions/QuestionRenderer'
import {renderPassageText} from './questions/SplitPassageLayout'
import {parseErrorCorrSpans} from '../lib/grading'
import {MathText} from './MathText'
import {Tutor} from './Tutor'
import {VoiceSettingsEntries} from './VoiceSelfTest'
import './coach.css'

function formatCoachAnswer(q:Question,raw?:string){
 const v=(raw||'').trim()
 if(!v)return '自评'
 if(q.questionType==='error_corr'&&v.includes('|')){
  const i=v.indexOf('|')
  return `(${v.slice(0,i).trim().toUpperCase()}) → ${v.slice(i+1).trim()}`
 }
 return v
}
function renderCoachStem(q:Question){
 if(q.questionType!=='error_corr')return <><MathText as="div" text={q.stem} isMath={q.subject==='math'}/><RegionDiagram id={q.id}/></>
 return <div>{parseErrorCorrSpans(q.stem).map((s,i)=>s.isSpan?<span key={i} className="underline decoration-dotted underline-offset-4">{s.text} ({s.letter})</span>:<span key={i}>{s.text}</span>)}</div>
}

const titles={handoff:'学习交接',focus:'先学会这一点',deep:'深度诊断',paper:'独立作答',surfaces:'二次曲面识别',ode:'微分方程题型识别',pet:'渡渡',plan:'今日计划',report:'学情分析',placement:'摸底测试',test:'独立摸底',daily:'今日训练',adaptive:'随堂练习',teacher:'知渡',options:'设置',backup:'账号与备份',appearance:'外观与偏好',models:'模型与语音',prep:'备考计划',updates:'版本更新',resumes:'全部进度',finish:'本轮小结'}
type Page=keyof typeof titles
type Capture=(entry:Omit<VocabEntry,'id'|'addedAt'|'reviewCount'|'mastered'>)=>void
type Props={ready?:boolean;overlay?:boolean;settingsContent?:(part:'backup'|'appearance')=>ReactNode;setSubject:(s:Subject)=>void;openTool:(tool:'writing'|'calculation'|'redbook',s:Subject)=>void;openMock?:()=>void;mode?:import('../types/storage').TrainingMode;externalQuestionId?:string;children:ReactNode;subject:Subject;bank:Question[];state:AppState;update:Dispatch<SetStateAction<AppState>>;capture:Capture}
type Run={fixed?:boolean;clozeAt?:number;saved?:Run;pulse?:boolean;hinted?:string;scope?:string;stageId?:string;level?:number;reason?:string;mood?:Energy;kind:'test'|'daily'|'adaptive';subject:Subject;ids:string[];index:number;started:number;since:number;minutes:number;attempts:string[];batch:number;title?:string;rationale?:string;customQuestions?:Record<string,Question>;timerAccum?:number;timerStartedAt?:number}
type Frame={attachments?:boolean;page:Page;directConfig?:boolean;sendNow?:boolean;q?:Question;initial?:string;autoHandoff?:boolean;handoffAttemptIds?:string[];growthStageId?:string;growthAction?:'depth'|'reflect'}
const clock=(s:number)=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0')
const span=(a:readonly number[]|null)=>a?a.join('–')+' 分':'待测'
const runKey='zhidu.session.2'
function loadRun(subject:Subject):Run|null{try{const r=JSON.parse(localStorage.getItem(runKey+subject)||'null');return r&&Array.isArray(r.ids)&&r.index<r.ids.length&&(r.kind==='test'||r.kind==='adaptive'||dateKey(r.started)===dateKey())?r:null}catch{return null}}
// An unfinished 3.3 queue may contain reserved papers. Keep answered positions
// and the corresponding history intact, and filter only the unattempted tail.
function restrictRun(r:Run|null,practice:Set<string>,daily:Set<string>):Run|null {
 if(!r || r.customQuestions || r.index>=r.ids.length)return r
 const allowed=r.kind==='daily'?daily:practice
 const saved=r.saved?restrictRun(r.saved,practice,daily)??undefined:undefined
 const ids=r.ids.filter((id,i)=>i<r.index||!!r.attempts[i]||allowed.has(id))
 if(ids.length<=r.index)return saved??null
 return ids.length===r.ids.length && saved===r.saved?r:{...r,ids,saved}
}
function pauseRunSnapshot(r:Run):Run{
 if(!r.timerStartedAt)return r
 return {...r,timerAccum:(r.timerAccum??0)+Math.max(0,(Date.now()-r.timerStartedAt)/1000),timerStartedAt:undefined}
}
type Pending={name:string;at:number;go:()=>void}
type Context={focus?:string;pending:Pending[];assist:(q:Question)=>void;schedule:ReactNode;saveEssay:(id:string,title:string,text:string)=>void;taskLine:string;subject:Subject;plan:StudyPlan;voice:boolean;dial:(pet?:boolean,image?:string)=>void;petEnabled:boolean;pet:()=>void;ask:(text:string)=>void;inline:(q:Question)=>ReactNode;open:(page:Page,q?:Question,initial?:string)=>void;handoffRecent:(attemptIds?:string[])=>void;settings:Settings;start:()=>void;current:string;important:string;resume:boolean;needTest:boolean;remaining:number;dueWords:number;account:ReactNode;accountUser:import('@supabase/auth-js').Session|null;growthUnread?:GrowthMessage}
const CoachContext=createContext<Context|null>(null)
export const useCoach=()=>useContext(CoachContext)
export function HomePlan(){
 const c=useCoach()
 if(!c)return null
 const first=c.focus?undefined:c.pending[0]
 return <section className="home-plan">
  {c.schedule}
  <button type="button" className="phase-link" onClick={()=>c.open('plan')} data-testid="phase-link">
    <span>{c.plan.phase}阶段</span><span>{c.plan.passed?'更新考试日期':c.plan.left?'距考试 '+c.plan.left+' 天':'今天考试'}</span><ChevronRight size={14}/>
  </button>
  <h1>{c.focus?'先学会这一点':first?'接着上次练？':c.needTest?'今天想从哪儿开始？':'今天想练什么？'}</h1>
  <button className="daily-task-link" onClick={()=>c.open('plan')}>{c.taskLine}<ChevronRight size={14}/></button>
  <p className={c.focus?'focus-topic':'home-subline'}>{c.focus|| (first?'上次进度已保存':c.needTest?'先测测基础，我来安排下一题。':<MathText text={'建议先练 · '+c.important} isMath={c.subject==='math'}/> )}</p>
  {c.growthUnread&&<button type="button" className="home-growth-nudge mb-2 flex w-full items-center gap-2 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] px-3 py-2 text-left text-xs leading-relaxed text-[var(--text-primary)]" data-testid="growth-home-nudge" onClick={()=>c.open('teacher')}>
    <Sparkles size={15} className="shrink-0 text-emerald-600 dark:text-emerald-300"/>
    <span className="line-clamp-2">{c.growthUnread.text.split('\n')[0]}</span><ChevronRight size={14} className="ml-auto shrink-0"/>
  </button>}
  <button className="home-task" onClick={c.focus?()=>c.open('focus'):first?.go||c.start}>
    {c.focus?'复习一个考点':first?'继续'+first.name:c.needTest?'开始摸底':'开始今日训练'}<ArrowRight size={17}/>
  </button>
  <div className="z-shortcuts">
   {!!c.pending.length&&<button onClick={()=>c.open('resumes')}>全部进度 · {c.pending.length}</button>}
   <button onClick={()=>c.open('deep')}>深度诊断</button>
   {!c.pending.length&&<QuickHelp label="随手问 AI" subject={c.subject}/>}
   <button onClick={()=>c.open('options')}>设置</button>
  </div>
 </section>
}
export function HomeLinks(){
 const c=useCoach()
 if(!c)return null
 const {settings:p,open}=c
 return <section>
  <div className="plan-date">河南专升本 <i/> {c.plan.p.examDate}</div>
  <div className="home-links">
   <button onClick={()=>open('plan')}><Clock3/>{c.remaining?clock(c.remaining):p.minutes+' 分钟'}</button>
   <button onClick={()=>open('report')}><ChartNoAxesCombined/>学情分析</button>
   <button onClick={()=>open('options')}><Settings2/>设置</button>
  </div>
 </section>
}
export function AskTeacher({question:q}:{question:Question}){
 const c=useCoach()
 if(!c)return null
 return <QuickHelp key={q.id} context={[q.stem,...q.options,q.passage].join('\n')} subject={q.subject} onAsk={()=>c.assist(q)} label="问这题" teacher={()=>c.open('teacher',q)} voice={c.voice?undefined:()=>c.dial()}/>
}
export function Coach({ready=false,overlay=false,settingsContent,openTool,setSubject,openMock,mode='dashboard',externalQuestionId,children,subject,bank,state,update,capture}:Props){
 const [stack,setStack]=useState<Frame[]>([]),[message,setMessage]=useState('')
 const pageKey=stack.at(-1)?.page
 const [local,setP]=useState(readPrefs)
 const now=Date.now(),day=dateKey(now)
 const prep=useMemo(()=>state.settings.preparation??normalizePreparation({minutes:local.minutes},local.targets),[state.settings.preparation,local.minutes,local.targets])
 const planInfo=useMemo(()=>studyPlan(prep,now),[prep,day])
 const p=useMemo(()=>({...local,minutes:prep.minutes}),[local,prep.minutes])
 const changePrep=(patch:Partial<Preparation>)=>update(prev=>({...prev,settings:{...prev.settings,preparationEdited:true,preparation:{...(prev.settings.preparation??prep),...patch}}}))
 const practiceBank=useMemo(()=>bank.filter(x=>canRecommend(x)&&inPractice(x,planInfo)),[bank,planInfo])
 const weights=useMemo(()=>diagnosticWeights(subject,bank,state,now),[subject,bank,state.diagnostics,day])
 const dailyBank=useMemo(()=>practiceBank.filter(x=>!x.simulated&&(inDaily(x,planInfo)||x.year<=2023&&weights.has(keyOf(x)))),[practiceBank,planInfo,weights])
 const allowed=useMemo(()=>new Set(practiceBank.map(x=>x.id)),[practiceBank])
 const dailyAllowed=useMemo(()=>new Set(dailyBank.map(x=>x.id)),[dailyBank])
 const [call,setCall]=useState<{sub:Subject;name:string;image?:string}>()
 function dial(pet=false,image?:string){
   if(call){window.dispatchEvent(new Event('expand-call'));return}
   void speech('').catch(()=>{})
   setCall({sub:subject,name:pet?'渡渡':'知渡',image})
 }
 const [paper,choosePaper]=useState<Paper>('A')
 const exam=pageKey==='paper'||mode==='mock'||stack.at(-1)?.page==='test'
 useEffect(()=>{
   if(call&&(exam||call.sub!==subject)){
     setCall(undefined)
     if(pageKey==='test')setMessage('已挂断通话，独立测试期间不提供提示。')
   }
 },[exam,subject,call,pageKey])
 const [sessions,setSessions]=useState(()=>({math:loadRun('math'),eng:loadRun('eng')}))
 const run=useMemo(()=>restrictRun(sessions[subject],allowed,dailyAllowed),[sessions,subject,allowed,dailyAllowed])
 function setRun(next:Run|null){setSessions(prev=>({...prev,[subject]:next}))}
 const assisted=useRef(new Set<string>())

 const [tick,setTick]=useState(Date.now)
 const [review,setReview]=useState<number|null>(null)
 const [guess,setGuess]=useState(false)
 const [mood,setMood]=useState<Energy>('正常')
 const energy=useRef<Energy>(state.learnerMemory?.state?.energy??'正常')
 const chooseMood=(value:Energy)=>{setMood(value);energy.current=value}
 const [scope,pickScope]=useState('')
 const probeBank=useMemo(()=>practiceBank.filter(permitted),[practiceBank])
 const available=useMemo(()=>sections(subject,probeBank),[subject,probeBank])
 const selected=available.find(item=>item.id===scope)
 useEffect(()=>{pickScope('');setMood('正常')},[subject])
 const [cloudUser,setUser]=useState(''),[password,setPassword]=useState(''),[syncing,setSyncing]=useState(false)
 const [time,setTime]=useState(p.remind||'20:00')
 const reduce=useReducedMotion()
 const content=useRef<HTMLDivElement>(null)
 const coachQuestionRef=useRef<HTMLDivElement>(null)
 const latest=useRef(state);latest.current=state
 const change=(patch:Partial<Settings>)=>setP(v=>({...v,...patch}))
 const account=useAccount(state,p,update,change,ready,pageKey==='backup')
 const release=useRelease(ready&&!overlay&&!pageKey&&mode==='dashboard'&&!call)
 // The counted picture of how the student is doing is rebuilt from real answers
 // whenever a new attempt lands or the student picks a different energy.
 useEffect(()=>{
  const signals=refreshLearnerSignals(latest.current,p.metrics,energy.current,latest.current.learnerMemory)
  if(sameLearnerSignals(latest.current.learnerMemory,signals))return
  update(prev=>({...prev,learnerMemory:{...(prev.learnerMemory??createEmptyLearnerMemory()),state:signals.state,errorTypes:signals.errorTypes}}))
 },[state.attemptHistory?.length,state.attemptHistory?.[0]?.id,p.metrics,mood])
 const frame=stack[stack.length-1],page=frame?.page
 const sub=frame?.q?.subject??(run&&['test','daily','adaptive','finish'].includes(page)?run.subject:subject)
 const bankById=useMemo(()=>new Map(bank.map(q=>[q.id,q])),[bank])
 const getQuestion=(id?:string)=>id?(run?.customQuestions?.[id]??bankById.get(id)):undefined
 const q=run?getQuestion(run.ids[run.index]):undefined
 const optExclude=useOptionExclude(q?.id||'')
 const allQuestionsForRun=useMemo(()=>{
  const extras=run?.customQuestions?Object.values(run.customQuestions):[]
  return extras.length?[...bank,...extras]:bank
 },[bank,run?.customQuestions])
 const questionMapForRun=useMemo(()=>new Map(allQuestionsForRun.map(x=>[x.id,x])),[allQuestionsForRun])
 const sessionTotal=useMemo(()=>{
  if(!run)return 0
  const total=run.ids.reduce((sum,id)=>{const item=questionMapForRun.get(id);return sum+(item?questionSeconds(item):0)},0)
  return total||run.minutes*60
 },[run?.ids,questionMapForRun])
 useEffect(()=>{
   if(run && !run.clozeAt && q?.questionType==='cloze' && (page==='daily'||page==='adaptive'))setRun({...run,clozeAt:Date.now()})
 },[page,q?.id,run?.started])
 const dayBudget=dayParts(planInfo.minutes,prep.mathShare)
 const sessionBudget=sub==='math'?dayBudget.am:dayBudget.pm
 const result=useMemo(()=>({math:estimate('math',bank,state,p.metrics),eng:estimate('eng',bank,state,p.metrics)}),[bank,state,p.metrics,day])
 const stats=result[sub]
 const {top,ranked}=useMemo(()=>priorities(sub,bank,state,now,planInfo),[sub,bank,state,planInfo])
 const daily=useMemo(()=>page==='plan'?todaySet(sub,bank,state,sessionBudget,now,0,p.metrics,planInfo):[],[page,sub,bank,state,sessionBudget,p.metrics,planInfo])
 const history=historyOf(state,sub).filter(a=>!bankById.has(a.questionId)||bankById.get(a.questionId)?.answer===a.expectedAnswer)
 const week=history.filter(a=>now-a.answeredAt<7*dayMs)
 const correct=week.filter(a=>a.tier==='mastered').length
 const today=week.filter(a=>dateKey(a.answeredAt)===day)
 const weeklyDays=new Set(week.map(a=>dateKey(a.answeredAt))).size
 const dueWords=state.vocabBook.filter(w=>!w.mastered&&now-w.addedAt>=dayMs*Math.min(14,2**w.reviewCount)).length
 const reasons=week.map(a=>p.causes[a.id]).filter(Boolean)
 const reasonSummary=Array.from(new Set(reasons)).map(r=>r+' '+reasons.filter(x=>x===r).length+' 次').join('、')
 const focus=useMemo(()=>focusFor(state,practiceBank,subject,p.metrics,now),[state,practiceBank,subject,p.metrics,day])
 const digest=useMemo(()=>handoffText(state,bank,p.metrics,now),[state,bank,p.metrics,day])
 const summary=digest+'\n'+planInfo.phase+'阶段。'+phaseHint(planInfo,sub)+(reasonSummary?'本周自记错因：'+reasonSummary+'。':'')+label(sub)+'最近7天学习'+weeklyDays+'天，'+week.length+'次作答，独立或自评掌握'+correct+'次。'+(top.length?'优先练'+top.slice(0,3).map(t=>t.name).join('、')+'。':'')+'可用时间'+p.minutes+'分钟。'
 const score=stats.current
 const sum=result.math.current&&result.eng.current?[result.math.current[0]+result.eng.current[0],result.math.current[1]+result.eng.current[1]]:null
 const needTest=!focus&&!stats.current&&!p.diagnosed[sub]&&!state.diagnostics?.some(r=>r.subject===sub&&r.paper!=='周测')
 const inProgress=run&&run.index<run.ids.length&&(run.kind==='test'||run.kind==='adaptive'||dateKey(run.started)===day)
 const resume=!!inProgress&&run.subject===subject
 const left=p.timerEnd?Math.max(0,Math.ceil((p.timerEnd-tick)/1000)):p.timerLeft
 const plannedSeconds=(page==='daily'||page==='adaptive')&&run?run.minutes*60:p.minutes*60
 const timerLabel=p.timerEnd?clock(left):p.timerLeft?clock(p.timerLeft):clock(plannedSeconds)
 const sessionElapsed=run?Math.max(0,(run.timerAccum??0)+(run.timerStartedAt?Math.max(0,(tick-run.timerStartedAt)/1000):0)):0
 const sessionRemaining=run?Math.max(0,Math.ceil(sessionTotal-sessionElapsed)):0
 useEffect(()=>{
   // Migrate 3.3 goals to the study archive. API profiles stay in local preferences.
   if(!state.settings.preparation&&hasPersonalPlan({preparation:prep}))
     update(prev=>prev.settings.preparation?prev:{...prev,settings:{...prev.settings,preparation:prep}})
 },[state.settings.preparation,prep,update])
 useEffect(()=>{try{localStorage.setItem(prefKey,JSON.stringify(p))}catch{setMessage('存储空间不足，设置未保存')}},[p])
 useEffect(()=>{
  try{
   if(run&&run.index<run.ids.length)localStorage.setItem(runKey+subject,JSON.stringify(run))
   else if(run?.saved)localStorage.setItem(runKey+subject,JSON.stringify(run.saved))
   else localStorage.removeItem(runKey+subject)
  }catch{setMessage('存储空间不足，练习进度暂未写入本地')}
 },[run,subject])
 useEffect(()=>{
  if(!run)return
  const active=(page==='daily'||page==='adaptive')&&(run.kind==='daily'||run.kind==='adaptive')
  if(active){
    if(!run.timerStartedAt){const now=Date.now();setTick(now);setRun({...run,timerAccum:run.timerAccum??0,timerStartedAt:now})}
  }else if(run.timerStartedAt){
    setRun(pauseRunSnapshot(run))
  }
 },[page,subject,run?.kind,run?.started])
 useEffect(()=>{
   const timed=page==='daily'||page==='adaptive'
   const interval=window.setInterval(()=>setTick(Date.now()),p.timerEnd||timed?1000:30000)
   return ()=>clearInterval(interval)
 },[p.timerEnd,page])
 useEffect(()=>{if(p.timerEnd&&left===0){change({timerEnd:0,timerLeft:0});setMessage('专注结束，休息一下。');if(navigator.vibrate)navigator.vibrate(120)}},[left,p.timerEnd])
 useEffect(()=>{
  const navigate=(event:Event)=>{
   const target=(event as CustomEvent<string>).detail
   if(target==='photo')setStack(a=>[...a,{page:'teacher',attachments:true}])
   if(target==='options'||target==='backup')open(target)
  }
  window.addEventListener('zhidu-menu',navigate)
  return()=>window.removeEventListener('zhidu-menu',navigate)
 },[])
 function open(page:Page,q?:Question,initial?:string){if(page!=='pet'&&q&&run&&q.id===run.ids[run.index]&&!run.attempts[run.index]){assisted.current.add(q.id);setRun({...run,hinted:q.id})}else if(page!=='pet'&&q&&!state.progressMap[q.id])assisted.current.add(q.id);setMessage('');setStack(a=>[...a,{page,q,initial}])}
 function openStage(stageId?:string,action?:'depth'|'reflect'){if(!stageId||!action)return;setMessage('');setStack(a=>[...a,{page:'teacher',growthStageId:stageId,growthAction:action}])}
 function handoffRecent(attemptIds?:string[]){setMessage('');setStack(a=>[...a,{page:'teacher',autoHandoff:true,handoffAttemptIds:attemptIds}])}
 function close(){if(page==='finish'&&run?.saved)setRun(run.saved);setMessage('');setStack(a=>a.slice(0,-1))}
 function home(){if(page==='finish'&&run?.saved)setRun(run.saved);setMessage('');setStack([])}
 function show(page:Page){setMessage('');setStack([{page}])}
 async function launchAction(a:StudyAction){
   const activeBank=inProgress&&q?practiceBank.filter(x=>x.id!==q.id):practiceBank
   const fresh=questionsFor(a,subject,activeBank,state)
   const items=fresh.length?fresh:questionsFor(a,subject,practiceBank,state)
   if(!items.length){setMessage('当前科目没有可用题，换个题型试试。');return}
   if(inProgress&&run?.saved&&!await confirmAction('还有一组已暂停的练习，开始后将结束当前题组，保留已完成的记录。继续吗？'))return
   const start=Date.now(),isPulse=a.kind==='pulse'
   const saved=inProgress&&run?pauseRunSnapshot(run.saved||run):run?.saved?pauseRunSnapshot(run.saved):undefined
   setGuess(false);setReview(null);setMood('正常')
   setRun({subject,ids:items.map(x=>x.id),kind:isPulse?'test':'adaptive',pulse:isPulse,saved,
     index:0,started:start,since:start,attempts:[],minutes:Math.max(5,items.length*2),batch:0,
     title:actionLabel(a),scope:isPulse?undefined:a.scope})
   show(isPulse?'test':'adaptive')
 }
 function restore(){
   if(!run?.saved)return
   setRun({...pauseRunSnapshot(run.saved),since:Date.now(),timerStartedAt:undefined})
   setGuess(false);setReview(null);show(run.saved.kind)
 }
 async function launchAdaptiveDrill(questions:Question[],title:string,rationale:string,isCustomAi:boolean,minutes?:number,scopeId='',stageId?:string){
  if(inProgress&&!await confirmAction('开始新训练会替换未完成的题组，已答题记录保留。继续吗？'))return
  if(!isCustomAi)questions=questions.filter(x=>allowed.has(x.id))
  if(!questions.length){setMessage('该题型暂未开放或没有可用题，请检查备考设置。');return}
  const start=Date.now();setGuess(false);setReview(null)
  const customQuestions=isCustomAi?Object.fromEntries(questions.map(x=>[x.id,x])):undefined
  setRun({kind:'adaptive',subject:sub,saved:run?.saved?pauseRunSnapshot(run.saved):undefined,mood,scope:scopeId,stageId,ids:questions.map(x=>x.id),index:0,started:start,since:start,attempts:[],minutes:minutes??Math.max(5,questions.length*3),batch:0,title,rationale,customQuestions})
  show('adaptive')
 }
 function updateLearnerMemory(nextMem:LearnerProfileMemory){
  update(prev=>({...prev,learnerMemory:nextMem}))
 }
 async function startBlock(s:Subject,title:string,minutes:number,qs?:Question[]){
    const old=restrictRun(sessions[s],allowed,dailyAllowed)
    const items=qs??todaySet(s,bank,state,minutes,Date.now(),0,p.metrics,planInfo)
    if(!items.length){setMessage('该时段没有剩余的合适题目，可以选择专项或复习。');return}
    const current=old && old.index<old.ids.length && (old.kind!=='daily'||dateKey(old.started)===day)
    if(current&&old.title===title&&dateKey(old.started)===day&&old.minutes===minutes){
      if(subject!==s)setSubject(s)
      show(old.kind);return
    }
    if(current&&old.saved&&!await confirmAction('将替换当前小组并保留之前暂停的练习及作答记录，继续吗？'))return
    const start=Date.now()
    const next:Run={kind:qs?'adaptive':'daily',fixed:true,subject:s,title,minutes,ids:items.map(x=>x.id),index:0,started:start,since:start,attempts:[],batch:0,
       saved:current?(old.saved||pauseRunSnapshot(old)):undefined}
    setSessions(prev=>({...prev,[s]:next}))
    if(subject!==s)setSubject(s)
    setGuess(false);setReview(null);show(next.kind)
 }
 async function launch(kind:'test'|'daily',batch=0,scopeId=''){
   const scopeInfo=available.find(x=>x.id===scopeId)
   if(scopeInfo&&!scopeInfo.auto){
     const items=probeBank.filter(x=>x.subject===subject&&area(x)===scopeId&&eligible(x))
     const offset=Math.floor(Math.random()*items.length)
     const ordered=items.slice(offset).concat(items.slice(0,offset)).sort((a,b)=>Number(!!state.progressMap[a.id])-Number(!!state.progressMap[b.id]))
     launchAdaptiveDrill(ordered.slice(0,scopeId==='writing'?1:scopeId==='banked_cloze'?1:3),scopeInfo.name+' · 单项练习','此板块按实际作答或自评记录，单独练习，不并入独立摸底。',false,undefined,scopeId)
     return
   }
   if(inProgress&&run.subject===subject&&run.kind===kind&&batch===0&&kind!=='test'){show(kind);return}
   if(inProgress&&!await confirmAction('切换训练会结束当前题组，已答题的记录保留。继续吗？'))return
   const items=kind==='test'?setupProbe(subject,probeBank,state,scopeId):todaySet(subject,bank,state,sessionBudget,Date.now(),batch,p.metrics,planInfo)
   if(!items.length){show('plan');setMessage('本轮没有合适的新题，可以切换科目或复习错题。');return}
   if(kind==='daily' && subject==='math' && planInfo.index!==0){
     const need=observed.slice(0,18).find(a=>!independent(a,p.metrics)&&!observed.slice(0,observed.indexOf(a)).some(x=>x.moduleId===a.moduleId&&independent(x,p.metrics)))
     const anchor=need&&bankById.get(need.questionId)
     if(anchor){
       const suggestion=nextPractice(items,state,anchor,[anchor.id],p.metrics,mood,Date.now())
       if(suggestion&&canProbe(suggestion.picked)){
         const i=items.findIndex(t=>t.id===suggestion.picked.id)
         if(i>0)[items[0],items[i]]=[items[i],items[0]]
       }
     }
   }
   const start=Date.now();setGuess(false);setReview(null)
   setRun({kind,subject,fixed:kind==='daily'&&planInfo.index===0,scope:scopeId,mood,ids:items.map(x=>x.id),index:0,started:start,since:start,attempts:[],minutes:sessionBudget,batch})
   show(kind)
 }
 function similar(source:Question){
   const variants=run?.kind==='daily'?dailyBank:practiceBank
   const next=variants.find(x=>x.subject===sub&&x.id!==source.id&&x.year!==source.year&&keyOf(x)===keyOf(source)&&x.questionType===source.questionType&&x.passage!==source.passage&&!state.progressMap[x.id]&&canRecommend(x)&&!run?.ids.includes(x.id))
    ||variants.find(x=>x.subject===sub&&x.year!==source.year&&keyOf(x)===keyOf(source)&&x.questionType===source.questionType&&!state.progressMap[x.id]&&canRecommend(x)&&!run?.ids.includes(x.id))
   if(!next){setMessage('暂时没有同类新题，可让老师生成一道变式题。');return}
   const time=Date.now()
   if(inProgress){
     const ids=run.ids.slice();ids.splice(run.index+1,0,next.id)
     setRun({...run,ids,index:run.index+1,since:time})
   }else setRun({kind:'adaptive',subject:sub,index:0,attempts:[],ids:[next.id],minutes:5,since:time,started:time,batch:0})
   show(inProgress&&run?run.kind:'adaptive')
 }
 function start(){if(resume&&run){setRun({...run,since:Date.now()});show(run.kind);}else if(inProgress)show('plan');else if(needTest)open('placement');else launch('daily')}
 useEffect(()=>{
   if(!page)return
   const old=document.documentElement.style.overflow;document.documentElement.style.overflow='hidden'
   const root=document.querySelector<HTMLElement>('[data-modal-open]');if(root)root.inert=true
   const back=(e:Event)=>{e.preventDefault();close()}
   window.addEventListener('coach-back',back)
   return ()=>{if(root)root.inert=false;document.documentElement.style.overflow=old;window.removeEventListener('coach-back',back)}
 },[page])
 useEffect(()=>{
   const reset=()=>{setCall(undefined);clearDialogue('math');clearDialogue('eng');setP({...defaults,api:p.api,model:p.model,protocol:p.protocol,effort:p.effort,textOnly:p.textOnly,visionModel:p.visionModel,profiles:p.profiles,remind:p.remind});setSessions({math:null,eng:null});try{localStorage.removeItem(runKey+'math');localStorage.removeItem(runKey+'eng')}catch{}assisted.current.clear();home()}
   window.addEventListener('coach-reset',reset)
   window.addEventListener('coach-home',home)
   return ()=>{window.removeEventListener('coach-reset',reset);window.removeEventListener('coach-home',home)}
 },[p])
 useEffect(()=>{
  const c=content.current
  if(!c)return
  c.scrollTo(0,0)
  const el=coachQuestionRef.current ?? c.querySelector('[data-testid="coach-question-top"]')
  if(el){
    const top=el.getBoundingClientRect().top-c.getBoundingClientRect().top+c.scrollTop-8
    c.scrollTo({top:Math.max(0,top),behavior:'instant' as ScrollBehavior})
  }
 },[page,run?.index])
 const runRecords=run?.attempts.map(id=>state.attemptHistory?.find(a=>a.id===id&&a.expectedAnswer===getQuestion(a.questionId)?.answer))||[]
 const recorded=runRecords[run?.index||0]
 function logAttempt(next:AppState,uncertain=false){
   if(!run||!q)return
   const a=next.attemptHistory?.[0]
   if(!a||a.questionId!==q.id||a.id===state.attemptHistory?.[0]?.id)return
   const metrics={...p.metrics,[a.id]:{date:a.answeredAt,kind:(run.kind==='test'?'test':'daily') as 'test'|'daily',seconds:Math.max(1,Math.round((Date.now()-run.since)/1000)),guess:uncertain,assisted:run.kind!=='test'&&(run.hinted===q.id||assisted.current.has(q.id))}}
   change({metrics:Object.fromEntries(Object.entries(metrics).slice(-500))})
   return a.id
 }
 // Reorder the remaining daily items only. Redrawing from the entire bank
 // here would lose the time budget, phase weights and reading-passage grouping.
 function followupPool(r:Run){
   if(r.kind==='daily' || (!r.scope && r.title?.includes('分钟'))) {
     const tail=r.ids.slice(r.index+1).map(id=>bankById.get(id)).filter((x):x is Question=>!!x)
     const first=tail[0]
     if(first?.passage)return [first]
     return tail.filter(x=>x.questionType===first?.questionType)
   }
   return practiceBank
 }
 function advance(id?:string,nextState=state){
   if(!run)return
   setAutoNext(null)
   const attempts=run.attempts.slice()
   if(id)attempts[run.index]=id
   const index=run.index+1
   if(run.kind==='test'&&!run.pulse&&index<run.ids.length&&!run.title?.includes('已暂停过')){
     const recent=attempts.slice(0,index).map(k=>nextState.attemptHistory?.find(a=>a.id===k)).filter(a=>!!a)
     if(overloaded(recent.map(a=>a.tier==='mastered'))){
       setRun({...run,index,attempts,since:Date.now(),title:'已暂停过'});show('focus');return
     }
   }
   const ids=run.ids.slice()
   let level=run.level,reason=''
   if(index<ids.length&&q&&!run.customQuestions&&!run.fixed){
     const covered=ids.slice(0,index)
     if(run.kind==='test'&&!run.pulse){
       const probe=chooseProbeFollowup(probeBank,nextState,covered.map(x=>bankById.get(x)!).filter(Boolean),run.scope||'',p.metrics,run.started)
       if(probe)ids[index]=probe.id
     }else if(recorded){
       const next=nextPractice(followupPool(run),nextState,q,covered,p.metrics,run.mood||'正常',run.started,run.scope)
       if(next){ids[index]=next.picked.id;level=next.level;reason=next.reason}
     }
     // Keep the unattempted tail distinct, even if the chosen question was later in the old plan.
     const seen=new Set(ids.slice(0,index+1))
     for(let j=index+1;j<ids.length;j++){
       if(seen.has(ids[j])){
        const spare=run.ids.find(k=>!seen.has(k)&&!ids.slice(j+1).includes(k))
        if(spare)ids[j]=spare
       }
       seen.add(ids[j])
     }
   }
   setRun({...run,ids,index,attempts,since:Date.now(),level,reason,hinted:undefined});setGuess(false)
   if(index===run.ids.length){
     if(run.kind==='test'&&!run.scope&&attempts.length>=6)change({diagnosed:{...p.diagnosed,[sub]:Date.now()}})
     setReview(null);show('finish')
   }
 }
 const locked=useRef(false)
 const [autoNext,setAutoNext]=useState<{id:string;index:number;started:number}|null>(null)
 const autoHandedRun=useRef<number|null>(null)
 useEffect(()=>{locked.current=false;setAutoNext(null)},[run?.index,page,run?.started])
 useEffect(()=>{
   if(!autoNext||!run||!recorded||recorded.id!==autoNext.id||run.index!==autoNext.index||run.started!==autoNext.started)return
   if(page!=='daily'&&page!=='adaptive')return
   const timer=window.setTimeout(()=>{
     if(!run||!recorded||recorded.id!==autoNext.id)return
     advance()
   },800)
   return ()=>window.clearTimeout(timer)
 },[autoNext,page,run?.index,recorded?.id])
 function goTo(index:number){
   if(!run||index<0||index>=run.ids.length||index===run.index)return
   setAutoNext(null);setGuess(false);setReview(null)
   setRun({...run,index,since:Date.now(),hinted:undefined})
 }
 function testAnswer(value:string){
   if(!q||!run||locked.current)return
   locked.current=true
   const ok=gradeObjective(q,value).isCorrect&&!guess
   const {nextState}=applyQuestionOutcome(state,{question:q,tier:ok?'mastered':'forgot',mode:'normal',userAnswer:value,thought:submitDraft(q.id),allQuestions:bank,triggerIslandOnMastered:false})
   const id=logAttempt(nextState,guess);update(nextState);advance(id,nextState)
 }
 function mark(reason:string,id:string){change({causes:{...p.causes,[id]:reason}})}
 const causes=(id:string)=><div className="cause-row">{['概念没懂','方法不会','看懂不会做','计算失误','审题疏忽'].map(c=><button key={c} aria-pressed={p.causes[id]===c} onClick={()=>mark(c,id)}>{c}</button>)}</div>
 function toggleSessionTimer(){
  if(!run)return
  const now=Date.now();setTick(now)
  if(run.timerStartedAt)setRun({...run,timerAccum:(run.timerAccum??0)+Math.max(0,(now-run.timerStartedAt)/1000),timerStartedAt:undefined})
  else setRun({...run,timerStartedAt:now})
 }
 const timer=<div className="coach-row timer-line"><span><Timer size={18}/>专注 {timerLabel}</span><button onClick={()=>{setTick(Date.now());change(p.timerEnd?{timerEnd:0,timerLeft:left}:{timerEnd:Date.now()+(p.timerLeft||plannedSeconds)*1000,timerLeft:0})}}>{p.timerEnd?'暂停':p.timerLeft?'继续':'开始计时'}</button>{!!(p.timerEnd||p.timerLeft)&&<button onClick={()=>change({timerEnd:0,timerLeft:0})}>重置</button>}</div>
 function rate(id:string,useful:boolean){
   const style=p.teaching||'先提示'
   const feedback=Object.fromEntries(Object.entries({...p.feedback,[id]:{style,useful,sub}}).slice(-60))
   const options=styles.filter(x=>x!==style)
   const score=(s:string)=>Object.values(feedback).filter(v=>v.sub===sub&&v.style===s).reduce((n,v)=>n+(v.useful?1:-1),0)
   const next=options.sort((a,b)=>score(b)-score(a))[0]
   change({feedback,teaching:useful?style:next})
 }
 function reviewNode(a:AttemptRecord){
   return <ReviewNote key={a.id} a={a} save={(text,remove)=>update(prev=>({...prev,attemptHistory:prev.attemptHistory?.map(item=>item.id===a.id?amendNote(item,text,remove):item)}))}/>
 }
 function inline(question:Question){
   const a=state.attemptHistory?.[0]
   if(!a||a.questionId!==question.id||a.expectedAnswer!==question.answer||page==='test')return null
   return <>{reviewNode(a)}<InPlaceTeacher inCall={!!call} bank={practiceBank} launch={launchAction} key={a.id} q={question} state={state} p={p} attempt={a} mood={mood} rate={good=>rate(a.id,good)}
     open={()=>open('teacher',question)} onPatch={patch=>update(prev=>({...prev,learnerMemory:applyMemoryPatch(prev.learnerMemory,patch,question.subject).next}))}/></>
 }
 const ask=(text:string)=>{setMessage('');setStack(a=>[...a,{page:'teacher',initial:text,sendNow:true}])}
 function pet(){
   if(page==='test'||(!page&&mode==='mock'))return
   const source=(page==='daily'||page==='adaptive')?q:page==='finish'?undefined:getQuestion(externalQuestionId)
   open('pet',source?.subject===subject?source:undefined)
 }
 const tasks=useMemo(()=>personalTasks(bank,planInfo,state),[bank,planInfo,state])
 const remain=(qs:Question[])=>tasks.active(qs).length
 const taskLine=planInfo.passed?'调整考试日期':planInfo.left===0?'考前回看 · 红宝书与错题':planInfo.index===0 ?
   (subject==='math'?'今日 · 极限、导数、积分 · 微分方程 '+(tasks.ode.length-remain(tasks.ode))+'/2':'今日 · 阅读 '+(10-remain(tasks.reading))+'/10 · 完形 '+(20-remain(tasks.cloze))+'/20 · 改错 '+(10-remain(tasks.corrections))+'/10'):
   planInfo.index===1?(planInfo.light?'春节轻练 · 错题复习':'今日 · '+(subject==='math'?'多元、向量、级数':'改错与汉译英')+' · 本周作文 '+writingCount()+'/2'):
   planInfo.index===2?'今日 · 限时整卷与薄弱点复盘':'今日 · 近三年模考、错题与红宝书'
 function saveEssay(id:string,title:string,text:string){
   update(prev=>{
     if(prev.customNotes?.some(n=>n.id===id))return prev
     const time=Date.now()
     const note={id,subject:'eng' as const,moduleId:'eng_writing',moduleName:'英语作文',title,note:text,pinned:false,createdAt:time,updatedAt:time}
     return {...prev,customNotes:[note,...(prev.customNotes||[])]}
   })
 }
 const pending:Pending[]=[]
 if(bank.length)for(const s of [subject,subject==='math'?'eng':'math'] as const){
  const papers:Paper[]=s==='math'?['A','B','周测']:['英语','周测']
  for(const which of papers){
   const draft=readDeepDraft(s,which)
   if(!draft)continue
   const rows=draft.second?draft.rep.extra:draft.rep.rows
   if(!rows.every(item=>bankById.has(item.id)))continue
   const title=which==='英语'?'英语诊断':label(s)+(which==='周测'?'周测':which+' 卷')
   pending.push({name:title+(draft.second?'追问':'')+(draft.grading?'核分':'')+' · '+(draft.i+1)+'/'+rows.length,
    at:draft.updatedAt||Number(draft.rep.id.replace(/^\D+/,''))||0,
    go:()=>{if(subject!==s)setSubject(s);choosePaper(which);show('paper')}})
  }
  const training=s===subject?run:restrictRun(sessions[s],allowed,dailyAllowed)
  if(training&&training.index<training.ids.length)pending.push({name:label(s)+titles[training.kind]+' · '+(training.index+1)+'/'+training.ids.length,at:training.since||training.started,go:()=>{
   if(s!==subject)setSubject(s)
   setSessions(prev=>({...prev,[s]:{...training,since:Date.now()}}));setReview(null);show(training.kind)
  }})
  const tool=s==='math'?'calculation':'writing'
  try{
   const draft=JSON.parse(localStorage.getItem('zhidu.studio.'+tool+'.draft')||'null')
   if(draft?.q?.stem&&(draft.r?.value?.trim()||draft.r?.mark!==undefined||draft.prior))pending.push({
    at:draft.updatedAt||draft.at,name:s==='math'?'限时计算':'英语作文',go:()=>{home();openTool(tool,s)}
   })
  }catch{}
 }
 pending.sort((a,b)=>b.at-a.at)
 const growthUnread=(state.growthCoach?.messages??[]).filter(m=>m.subject===subject&&!m.read).sort((a,b)=>b.at-a.at)[0]
 const context={focus:focus?.title,pending,assist,schedule:<>{release.url&&(android?<button className="coach-line" disabled={!!release.progress} onClick={()=>void release.install()}>{release.progress||release.msg+' · 下载'}</button>:<a className="coach-line" href={release.url} target="_blank" rel="noreferrer">{release.msg} · 下载</a>)}{!focus&&<Schedule subject={subject} state={state} open={()=>open("deep")}/>}</>,saveEssay,taskLine,subject,plan:planInfo,voice:!!call,dial,petEnabled:state.settings.showDeskPet!==false,pet,ask,inline,open,handoffRecent,settings:p,start,current:span(score),important:top[0]?.name||'优先复习薄弱点',resume,needTest,remaining:left,dueWords,account:account.ui,accountUser:account.user,growthUnread}
 const liveAttempts=runRecords.filter(x=>!!x)
 const stageEvalRef=useRef('')
 const depthEvalRef=useRef('')
 useEffect(()=>{
   if(page!=='finish'||!run||run.stageId||run.customQuestions||!liveAttempts.length)return
   const key=`${run.subject}:${run.started}:${run.attempts.length}:${run.ids.length}`
   if(stageEvalRef.current===key)return
   stageEvalRef.current=key
   const now=Date.now()
   const evals=evaluateRoundStages(run.subject,liveAttempts,allQuestionsForRun,practiceBank,latest.current,p.metrics,now)
   if(!evals.length)return
   update(prev=>{
     const out=applyStageResults(prev,evals,now)
     return out.changed?out.state:prev
   })
 },[page,run?.started,run?.attempts?.length,run?.ids?.length,liveAttempts.length])
 useEffect(()=>{
   if(page!=='finish'||!run?.stageId||!liveAttempts.length)return
   const key=`${run.stageId}:${run.started}:${run.attempts.length}`
   if(depthEvalRef.current===key)return
   depthEvalRef.current=key
   const now=Date.now()
   const attemptIds=run.attempts.filter((id):id is string=>!!id)
   update(prev=>{
     const out=applyDepthResult(prev,run.stageId!,attemptIds,p.metrics,run.started,now)
     return out.changed?out.state:prev
   })
 },[page,run?.stageId,run?.started,run?.attempts?.length,liveAttempts.length])
 const assistantOn=state.settings.showDeskPet!==false
 const activeId=state.attemptHistory?.[0]?.id
 const seenAttempt=useRef(activeId)
 const lastSession=useRef('')
 const pile=useRef<AttemptRecord[]>([])
 const idle=useRef<number>(0)
 const observing=assistantOn&&p.petReport!==false
 useEffect(()=>{
   if(!observing||p.petModel===false)cancelReports()
   if(!observing) {pile.current=[];clearTimeout(idle.current)}
 },[observing,p.petModel,subject])
 useEffect(()=>{
   const flush=()=>{
     clearTimeout(idle.current)
     const group=pile.current
     pile.current=[]
     if(group.length&&observing)void reportRound(group,questionMapForRun,p,'自主练习')
   }
   const previous=seenAttempt.current
   seenAttempt.current=activeId
   if(!observing||!activeId)return
   if(page==='finish'&&run&&liveAttempts.length&&lastSession.current!==run.subject+run.started){
     lastSession.current=run.subject+run.started
     void reportRound(liveAttempts.slice().reverse(),questionMapForRun,p,run.pulse?'状态短测':run.kind==='test'?'独立摸底':'随堂练习')
     return
   }
   if(activeId===previous||page==='test')return
   if(page==='daily'||page==='adaptive'){
     if(run&&recorded&&run.index+1===run.ids.length){
       void reportRound(liveAttempts.slice().reverse(),questionMapForRun,p,'随堂练习')
     }
     return
   }
   const incoming=recentAnswers(state,previous).filter(a=>a.subject===subject)
   if(!incoming.length)return
   if(mode==='mock'){void reportRound(incoming,questionMapForRun,p,'整卷模考');return}
   if(!['smart','blast','kill'].includes(mode))return
   pile.current=[...incoming,...pile.current]
   clearTimeout(idle.current)
   if(pile.current.length>=5)flush()
   else idle.current=window.setTimeout(flush,20000)
 },[activeId,page,observing])
 useEffect(()=>{
   if(pile.current.length&&observing){
     clearTimeout(idle.current)
     void reportRound(pile.current,questionMapForRun,p,'自主练习')
     pile.current=[]
   }
 },[mode,subject,page])
 useEffect(()=>()=>clearTimeout(idle.current),[])
 useEffect(()=>{
   if(page!=='finish'||!run?.customQuestions||run.stageId||!liveAttempts.length)return
   if(autoHandedRun.current===run.started)return
   autoHandedRun.current=run.started
   handoffRecent(liveAttempts.map(a=>a.id))
 },[page,run?.started,run?.customQuestions,run?.stageId,liveAttempts.length])
 function begin(next:Paper){choosePaper(next);open('paper')}
 function saveReport(rep:Report){
  const {summary,top,all}=analyze(rep,bank)
  const metrics={...p.metrics},causes={...p.causes}
  let work=state
  for(const r of [...rep.rows,...rep.extra]){
   const base=bankById.get(r.id)!
   const item=question(base,r,rep.paper)
   if(item.questionType==='proof'&&r.skip||item.stem!==base.stem)continue
   const tier=r.mark===item.score?"mastered":r.mark?"half":"forgot"
   work=applyQuestionOutcome(work,{question:item,tier,mode:'normal',userAnswer:r.skip?'不会':r.value+(r.fix?'|'+r.fix:''),allQuestions:bank,triggerIslandOnMastered:false}).nextState
   const a=work.attemptHistory?.[0]
   if(!a)continue
   metrics[a.id]={kind:'test',date:a.answeredAt,seconds:r.seconds,guess:r.belief!=='确定'}
   if(r.cause)causes[a.id]=r.cause
  }
  const mem=work.learnerMemory||createEmptyLearnerMemory()
  const weak=top.map(g=>({id:rep.id+g.id,subject,moduleId:g.rows[0].q.moduleId,routineId:g.id,topic:g.name,rootCause:g.rows.find(x=>x.lost)?.r.cause||'答对但不稳',severity:'high' as const,updatedAt:rep.at}))
  update({...work,diagnostics:[rep,...work.diagnostics||[]],learnerMemory:{...mem,weakPoints:[...weak,...mem.weakPoints.filter(w=>!weak.some(t=>t.routineId===w.routineId)&&!all.some(x=>x.key===w.routineId&&x.state==="掌握"&&all.every(y=>y.key!==x.key||y.state==="掌握")))].slice(0,30),recentInsights:[{id:rep.id,subject,createdAt:rep.at,summary},...mem.recentInsights].slice(0,20),updatedAt:rep.at}})
  change({metrics,causes,diagnosed:rep.paper==='周测'?p.diagnosed:{...p.diagnosed,[subject]:rep.at}})
  show('report')
 }
 const placement=()=> <div className="coach-form placement">
   <div className="guide-kicker">{label(subject)} · 独立作答</div>
   {focus&&<button className="coach-solid" onClick={()=>open("focus")}>暂停摸底，先补 {focus.title}</button>}
   <h2>选择摸底方式</h2>
   <button className="probe-main deep-choice" onClick={()=>open("deep")}><b>深度诊断 {!focus&&<span>首次推荐</span>}</b><p>{subject==="math"?"A、B 分卷，各约 50 分钟":"完整题组与作文，约 70 分钟"} · 定位丢分原因，生成两周计划</p></button>
   <button className="probe-main" aria-pressed={!selected} onClick={()=>pickScope('')}>
     <b>综合随机测</b>
     <p>{subject==='math'?'8 个板块各抽 1 题，再用 4 题复测。':'阅读、判断、完形、英译汉各抽 1 题，再用 4 题复测。'}先测基础，再根据刚才的作答换题。</p>
   </button>
   <div className="guide-heading">分板块测 <small>每组 6 题</small></div>
   <div className="probe-grid">{available.filter(g=>g.auto).map(g=><button key={g.id} data-area={g.id} aria-pressed={scope===g.id} onClick={()=>pickScope(g.id)}>{g.name}</button>)}</div>
   {available.some(g=>!g.auto)&&<><small>专项练习 · 单独批改或自评，不推算客观题基础</small><div className="probe-grid">{available.filter(g=>!g.auto).map(g=><button key={g.id} aria-pressed={scope===g.id} onClick={()=>pickScope(g.id)}>{g.name}</button>)}</div></>}
   <button className="coach-solid" data-testid="start-probe" onClick={()=>launch('test',0,selected?.id)}>{selected&&!selected.auto?'开始专项练习':'开始'+(selected?.name||'综合摸底')+' · '+scopeSize(subject,selected?.id||'')+' 题'}<ArrowRight size={18}/></button>
   <p>优先抽没做过的题。猜的请勾选，没思路可以点「还不会」。测完再看答案，平时练习才会逐题指导。</p>
   <Rhythm p={p} change={change} mood={mood} setMood={chooseMood}/>
 </div>
 const coveredQuestions=run?.ids.slice(0,run.index).map(id=>getQuestion(id)).filter((x):x is Question=>!!x)||[]
 const evidence=summarizeProbe(coveredQuestions,liveAttempts,p.metrics)
 const gaps=available.filter(g=>g.auto&&!evidence.some(x=>x.id===g.id))
 function focusSet(id:string,count=5){
   const missed=liveAttempts.find(a=>{const q=getQuestion(a.questionId);return q&&!independent(a,p.metrics)&&area(q)===id})
   const anchor=getQuestion(missed?.questionId)||coveredQuestions.find(q=>area(q)===id)
   const selected=practiceBank.filter(x=>x.subject===sub&&area(x)===id&&eligible(x)&&!run?.ids.includes(x.id))
   const score=(x:Question)=>(anchor&&skill(x)===skill(anchor)?45:0)+(canProbe(x)?60:0)+(!state.progressMap[x.id]?20:0)+(x.year>=2021?6:0)-x.stem.length*.05
   const items=selected.sort((a,b)=>score(b)-score(a)).slice(0,mood==='有点累'?3:count)
   if(!items.length){setMessage('本板块暂时没有其他题，请回看下方解析。');return}
   launchAdaptiveDrill(items,areas[id]+' · 逐题陪练',missed?'先换一道同类基础题，再按作答调整难度。':'用新的例子检查能否独立迁移。',false,undefined,id)
 }
 const observed=history.filter(a=>{const x=bankById.get(a.questionId);return x&&canProbe(x)&&x.answer===a.expectedAnswer})
 const recentProbes=observed.filter((a,i)=>observed.findIndex(b=>b.questionId===a.questionId)===i).slice(0,40)
 const longerView=summarizeProbe(recentProbes.map(a=>bankById.get(a.questionId)!),recentProbes,p.metrics)
 const ratings=Object.values(p.feedback||{}).filter(x=>x.sub===sub)
 const firstNeed=evidence.filter(a=>a.count).sort((a,b)=>a.n/a.count-b.n/b.count||a.count-b.count)[0]
 const plan=()=>{
   const priority=new Set(top.map(t=>t.key))
   const count=daily.filter(x=>priority.has(keyOf(x))).length
   const reviews=daily.filter(x=>state.progressMap[x.id]?.inKillPool).length
   return <div className="coach-form">
    <small>{[prep.major,prep.destination].filter(Boolean).join(' → ')||'河南专升本'}</small>
    <button className="coach-line plan-edit" onClick={()=>open("prep")}><CalendarDays size={16}/>调整备考计划<ChevronRight/></button>
    <PhaseSummary plan={planInfo}/>{!focus&&<Schedule subject={subject} state={state} open={()=>open("deep")}/>}
    <p>{phaseHint(planInfo,sub)}</p>
    {planInfo.index>=2&&planInfo.left>0&&mode==='dashboard'&&openMock&&<button className="coach-line" onClick={()=>{home();openMock()}}>
      <Timer/>整卷模考 · 近 7 天已交 {state.mockHistory.filter(m=>m.subject===sub && m.completedAt<=now && m.completedAt>now-7*dayMs).length} 套{label(sub)}卷<ChevronRight/>
    </button>}
    {planInfo.light && p.minutes>90&&<button className="coach-line" onClick={()=>changePrep({minutes:90})}>切换到春节轻练 · 90 分钟<ChevronRight/></button>}
    <h2>今天有多少时间？</h2>
    <div className="minute-row">{minuteChoices.map(n=><button key={n} aria-pressed={p.minutes===n} onClick={()=>changePrep({minutes:n})}>{n} 分</button>)}</div>
    <DailyBlocks plan={planInfo} study={state} bank={bank} subject={subject} launch={startBlock} ode={()=>open('ode')} surfaces={()=>open('surfaces')}
     write={()=>{home();openTool('writing','eng')}} redbook={(s=subject)=>{home();openTool('redbook',s)}}/>
    <p>{label(sub)} · {daily.length} 道建议题，含 {count} 道重点、{reviews} 道错题。按阅读量和题型估时，随时可以中断。</p>
    {inProgress&&<button className="coach-line" onClick={()=>show(run.kind)}>继续{label(run.subject)}{titles[run.kind]} · {run.index+1}/{run.ids.length}<ChevronRight/></button>}
    {inProgress&&<button className="coach-small" onClick={()=>launch("daily",run.batch+1)}>另开一组{label(sub)}训练</button>}
    {timer}
    <button className="coach-line" onClick={()=>open('placement')}><GraduationCap/>{p.diagnosed[sub]?'再测一次':'快速摸底'} · {label(sub)}分板块或综合<ChevronRight/></button>
    <h3>优先攻克的 20%</h3>
    <p>结合 2021–2026 年的分值、出现频率、掌握程度和复习时间，优先练当前阶段前 {top.length} 个考点。预留试卷只参与统计。</p>
    {top.map((t,i)=><div key={t.key} className="coach-entry"><b>{i+1}. <MathText text={t.name} isMath={sub==='math'}/></b><p>近六年出现 {t.years} 年 · 年均 {t.points.toFixed(1)} 分 · {t.due?t.due+' 题待复习':t.seen?'已练 '+t.seen+' 题':'尚未练习'}</p></div>)}
    <button className="coach-line" onClick={()=>open('report')}>查看全部考点和估分<ChevronRight/></button>
   </div>
 }
 const report=()=> <div className="coach-form">
   <button className="coach-line" onClick={()=>open("handoff")}>学习交接 · 复制给 AI 或问豆包<ChevronRight/></button>
   {focus&&<button className="coach-solid" onClick={()=>open("focus")}>先补 {focus.title}</button>}
   <button className="coach-line" onClick={()=>open("deep")}>深度诊断与复测<ChevronRight/></button><DeepHome subject={subject} bank={bank} state={state} start={begin} history/>
   <small>{prep.examDate} · {planInfo.phase}阶段 · {planInfo.passed?'考试已结束':'距考试 '+planInfo.left+' 天'}</small><h2>如果今天考试</h2>
   <div className="estimate-grid">{(['math','eng'] as const).map(s=><div key={s}><p>{label(s)} · 150 分</p><b>{span(result[s].current)}</b><small>{result[s].n} 道首次作答 · 可信度{result[s].confidence}</small></div>)}</div>
   <p>两科参考总分　{span(sum)}</p>
   <div className="coach-entry"><b>到考试时 · {label(sub)}</b><p>{stats.future?'按近三套不同年份模考的短期趋势推演，参考 '+span(stats.future)+'。最多延续四周趋势，变化限于 ±15 分。':'趋势样本不足。近 90 天内至少完成 3 套不同年份模考，首尾相隔 14 天。每套至少 20 分钟、作答 20 题。'}</p></div>
   <SchoolReport p={prep} sum={sum}/>
   <button className="coach-line" onClick={()=>open('options')}>编辑院校与分数<ChevronRight/></button>
   <ScoreTable p={prep} sub={sub}/>
   <ECReport bank={bank} state={state} launch={tag=>startBlock('eng',tag+' · 改错专项',15,practiceBank.filter(x=>x.subTag===tag).slice(0,10))}/>
   <EchoReport bank={bank} state={state}/>
   <details><summary>估分依据与局限</summary><p>近 60 天内，取有记录的客观题首次独立作答，按模块分值加权，28 天半衰，少样本模块向总体正确率收缩。重复练习、连击、自评题不加分。摸底猜对也不算掌握。练习时先展开提示或问老师的题也不纳入估分。至少 6 道首答并覆盖 3 个计分模块，或有有效模考，才显示整科参考分。</p><p>有模考时取最近三套有效卷均分，占 75%，样本不足六题时仅用模考。区间随样本量、模块覆盖和卷间差异调整。客观题无法充分反映作文、证明等主观题，分数是练习参考，未经统考校准。院校数据由你填写，往年分数仅供参考。</p></details>
   <section className="path-result">
     <b>{label(sub)} · 每个板块练得怎么样</b>
     <small>最近 40 道不同客观题，每题取最近一次。点一下就能单独测。</small>
     {available.filter(g=>g.auto).map(g=>{
       const v=longerView.find(x=>x.id===g.id)
       return <button key={g.id} onClick={()=>{pickScope(g.id);open('placement')}}><span>{g.name}</span><b>{v?v.n+'/'+v.count:'—'}</b><em>{v?.verdict||'还没测'}</em><ChevronRight size={15}/></button>
     })}
     <small>目前的讲法 · {p.teaching||'先提示'}。{ratings.length?'你给过 '+ratings.length+' 次反馈。':'听完随堂讲解可告诉我懂没懂。'}</small>
     {styles.map(s=>{const r=ratings.filter(x=>x.style===s);return r.length?<small key={s}>{s} · {r.length} 次里听懂了 {r.filter(x=>x.useful).length} 次</small>:null})}
   </section>
   <h3>近七天 · {label(sub)}</h3>
   <p><MathText text={summary} isMath={sub==='math'}/> {stats.avg?'摸底与计划内首答平均 '+stats.avg+' 秒。':''}</p>
   <p>今日已练 {today.length} 题 · 建议复习 {dueWords} 个生词</p>
   <button className="coach-solid" onClick={()=>open('teacher',undefined,'请根据我的近七天学情做周报。指出最值得先练的 20% 和可暂缓的题，按每天 '+p.minutes+' 分钟安排练习。')}>让老师分析本周表现</button>
   <button className="coach-line" onClick={()=>open('placement')}>快速摸底 · {label(sub)}<ChevronRight/></button>
   <h3>考点掌握与复习</h3><p>按提分优先级排列。先练薄弱高频项，最后几项可暂缓。自评掌握按已练题统计。</p>
   {ranked.map((t,i)=><div className="coach-entry" key={t.key}><b>{i+1}. <MathText text={t.name} isMath={sub==='math'}/></b><p>{t.seen?Math.round(100*t.rate)+'% 掌握 · 上次练习距今 '+t.gap+' 天':'暂无记录'} · {t.due?t.due+' 题到期':t.gap>=7?'建议回顾':i<top.length?'优先练':i>=ranked.length-2?'可暂缓':'常规练习'}</p></div>)}
 </div>

 const practice=()=>{
   if(!run||!q)return <button className="coach-solid" onClick={home}>返回首页</button>
   const isTest=run.kind==='test'
   const isAdaptive=run.kind==='adaptive'
   const thisMood=run.mood||'正常'
   const setPace=(m:Energy)=>{setMood(m);setRun({...run,mood:m})}
   const secure=recorded&&independent(recorded,p.metrics)
   const recent=liveAttempts.slice(-2)
   const hard=recent.length===2&&recent.every(a=>!independent(a,p.metrics))
   const nextChoice=recorded&&!run.fixed&&!run.customQuestions&&run.index+1<run.ids.length?nextPractice(followupPool(run),state,q,run.ids.slice(0,run.index+1),p.metrics,thisMood,run.started,run.scope):undefined
   return <div className="coach-form coach-practice">
    <div className="coach-row run-head"><b>{label(run.subject)} · {run.index+1} / {run.ids.length}</b><small>{isTest?(run.pulse?'状态短测':run.scope?areas[run.scope]:'综合随机测'):isAdaptive?(run.title||'专属适配训练'):run.minutes+' 分钟计划'}</small></div>
    <progress value={run.index} max={run.ids.length}/>
    {q.questionType==='cloze'&&run.clozeAt&&<ClozeTimer start={run.clozeAt} since={run.since}/>}
    {isAdaptive&&!recorded&&run.index===0&&run.rationale&&<div data-testid="adaptive-drill-banner" className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] px-3.5 py-2 text-xs leading-relaxed text-[var(--text-primary)]"><span className="font-semibold text-emerald-700 dark:text-emerald-300">练习建议 · </span>{run.rationale}</div>}
    {run.pulse&&run.index===0&&<p>四道题感受一下现在的节奏。按平时速度做，不必抢时间。</p>}
    {isTest?<div className="test-block" key={q.id}>
     <p>{areaLabel(q)} · {questionRef(q)}</p>
     {q.passage&&<div className="diagnostic-passage">{renderPassageText(q.passage)}</div>}
     <MathText as="div" className="test-stem" text={q.stem} isMath={q.subject==='math'}/>
     <RegionDiagram id={q.id}/>
     <ThoughtBox key={q.id} q={q}/>
     <label className="coach-check"><input type="checkbox" checked={guess} onChange={e=>setGuess(e.target.checked)}/>我是猜的，答对也要复习</label>
     {isTest&&!recorded&&q.options.length>0&&<div className="option-exclude-bar"><span>长按选项可排除干扰项，松手不会误提交</span>{optExclude.excludedKeys.length>0&&<button type="button" onClick={()=>optExclude.clear()}>恢复已排除（{optExclude.excludedKeys.length}）</button>}</div>}
     {q.options.map((opt,i)=>{const key=String.fromCharCode(65+i),ex=optExclude.isExcluded(key);return <button className={'test-option'+(ex?' option-excluded':'')} data-excluded={ex?'true':'false'} {...optExclude.bind(key)} key={i} onClick={()=>testAnswer(key)}><MathText text={opt} isMath={q.subject==='math'}/>{ex&&<span className="exclude-badge">已排除</span>}</button>})}
     <button className="coach-line" onClick={()=>testAnswer('不会')}>还不会，记录为薄弱点<ArrowRight size={16}/></button>
     <p>点选即提交。思路可以留空，测完再看解析。</p>
    </div>:<>
     {!recorded&&<>
       <Pace key={q.id} q={q} level={run.level??0} mood={thisMood} setMood={setPace} done={run.index} since={run.since} method={p.teaching||'先提示'} onHelp={()=>{assisted.current.add(q.id);setRun({...run,hinted:q.id})}}/>
       {run.reason&&<small>{run.reason}</small>}
       <details className="focus-clock"><summary><Timer size={14}/> <span data-testid="session-total-timer">{clock(sessionRemaining)}</span></summary>
         <div className="coach-row timer-line"><span><Timer size={18}/>本组建议 {clock(sessionTotal)} · 剩余 {clock(sessionRemaining)}</span><button type="button" onClick={toggleSessionTimer}>{run.timerStartedAt?'暂停':'继续'}</button></div>
       </details>
     </>}
     {!recorded?<div ref={coachQuestionRef} data-testid="coach-question-top"><QuestionRenderer key={q.id} item={{kind:'single',key:q.id,question:q}} allQuestions={allQuestionsForRun} appState={state}
       practiceMode={state.progressMap[q.id]?.inKillPool?'kill_pool':'normal'} onCaptureVocab={capture} onTriggerIsland={()=>{}}
       onUpdateAppState={fn=>{
         const next=typeof fn==='function'?fn(latest.current):fn
         const id=logAttempt(next)
         if(id){
           const attempts=run.attempts.slice();attempts[run.index]=id;setRun({...run,attempts})
           setAutoNext({id,index:run.index,started:run.started})
         }
         update(next)
       }}/></div>:
      <div className="coach-entry feedback" data-testid="coach-question-top" data-thought={!!(recorded.thought||recorded.reflection)} key={recorded.id}>
        <div className="guide-kicker">{areaLabel(q)} · 本题 {p.metrics[recorded.id]?.seconds||0} 秒</div>
        <h3>{secure?(canProbe(q)?'这次独立做对了。':'已记录你的掌握情况。'):hard?'连续两题卡住了，换个小步骤。':recorded.tier==='mastered'?'借了提示，再独立试一次。':'先把这一步弄懂。'}</h3>
        <div className="answer-pair"><span>你的答案 <MathText text={formatCoachAnswer(q,recorded.userAnswer)} isMath={q.subject==='math'}/></span>
        {q.answer.length<95?<span>参考 <MathText text={formatCoachAnswer(q,q.answer)} isMath={q.subject==='math'}/></span>:<details><summary>参考答案</summary><MathText as="div" text={q.answer} isMath={q.subject==='math'}/></details>}</div>
        <details className="extras"><summary>回看本题与选项</summary>
        {q.passage&&<div className="diagnostic-passage">{renderPassageText(q.passage)}</div>}
        {renderCoachStem(q)}{q.questionType!=='error_corr'&&q.options.map((o,i)=><MathText as="div" key={i} text={o} isMath={q.subject==='math'}/>)}</details>
        {reviewNode(recorded)}
        <InPlaceTeacher inCall={!!call} bank={practiceBank} launch={launchAction} q={q} state={state} attempt={recorded} p={p} mood={thisMood} rate={good=>rate(recorded.id,good)} open={()=>open('teacher',q)}
          onPatch={patch=>update(prev=>({...prev,learnerMemory:applyMemoryPatch(prev.learnerMemory,patch,sub).next}))}/>
        <QuickSolution q={q}/>
        {!secure&&<SmallStep q={q}/>}
        {!secure&&<><small>你卡在哪？可以点一下告诉老师。</small>{causes(recorded.id)}</>}
        {nextChoice&&<div className="guide-next">下一题 · {areaLabel(nextChoice.picked)} · {levels[nextChoice.level]}<small>{nextChoice.reason}</small></div>}
        {hard&&<button className="coach-line" onClick={home}>先休息，保留进度<ChevronRight/></button>}
        {!run.fixed&&!run.customQuestions&&!run.scope&&<button className="coach-line" onClick={()=>similar(q)}>再加一道同类题<ArrowRight size={16}/></button>}
      </div>}
     <button className="coach-solid" onClick={()=>advance()}>{!recorded?'暂时跳过':run.index+1===run.ids.length?'查看小结':'下一题'}<ArrowRight size={18}/></button>
     <div className="practice-nav flex items-center justify-between gap-3 pt-1">
       <button type="button" data-testid="practice-prev-btn" aria-label="上一题" disabled={run.index===0} onClick={()=>goTo(run.index-1)} className="pressable inline-flex min-h-11 items-center gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-35">
         <ChevronLeft size={18}/>上一题
       </button>
       <span className="caption-micro text-[var(--text-muted)]">{autoNext?'已记录，自动进入下一题…':`${run.index+1} / ${run.ids.length}`}</span>
       <button type="button" data-testid="practice-next-btn" aria-label="下一题" disabled={run.index+1>=run.ids.length} onClick={()=>goTo(run.index+1)} className="pressable inline-flex min-h-11 items-center gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-35">
         下一题<ChevronRight size={18}/>
       </button>
     </div>
    </>}
   </div>
 }
 function startNextType(stage:GrowthStage){
   const next=stage.next
   if(!next)return
   const qs=pickQuestionsForType(practiceBank,state,stage.subject,next.key,4)
   if(!qs.length){setMessage('下一类暂时没有可练的新题，可以先去学情分析看看其他重点。');return}
   void launchAdaptiveDrill(qs,`${next.name} · 换类进阶`,`【${stage.name}】已经过关，下一类换【${next.name}】：${next.reason}。`,false,10)
 }
 function startSameType(stage:GrowthStage){
   const qs=pickQuestionsForType(practiceBank,state,stage.subject,stage.key,4)
   if(!qs.length){setMessage('这一类暂时没有没做过的新题，可以问老师生成变式题。');return}
   void launchAdaptiveDrill(qs,`${stage.name} · 再巩固一轮`,`【${stage.name}】再补一组同类题，把独立正确的手感稳住。`,false,10)
 }
 const finish=()=>{
  const growth=state.growthCoach
  const roundKeyCount=new Map<string,number>()
  for(const a of liveAttempts){const x=getQuestion(a.questionId);if(x){const k=keyOf(x);roundKeyCount.set(k,(roundKeyCount.get(k)||0)+1)}}
  const runStage=run?.stageId?growth?.stages[run.stageId]:undefined
  const readyStages=run&&!run.stageId?Object.values(growth?.stages??{}).filter(s=>s.subject===run.subject&&(s.status==='ready'||s.status==='reflected')&&s.reachedAt!==undefined&&s.reachedAt>=run.started):[]
  const learningStages=run&&!run.stageId?Object.values(growth?.stages??{}).filter(s=>s.subject===run.subject&&s.status==='learning'&&(roundKeyCount.get(s.key)||0)>=2):[]
  return <div className="coach-form">
   <small>{label(sub)} · 本轮作答 {liveAttempts.length} 题</small>
   <h2>{liveAttempts.length?'完成 '+liveAttempts.length+' 题，'+liveAttempts.filter(a=>!independent(a,p.metrics)).length+' 题待巩固':'这次先到这里'}</h2>
   {liveAttempts.length>0&&<p>{liveAttempts.every(a=>independent(a,p.metrics))?'这轮很稳，接下来换条件验证。':liveAttempts.some(a=>independent(a,p.metrics))?'独立完成了 '+liveAttempts.filter(a=>independent(a,p.metrics)).length+' 题。挑最卡的一类补就够了。':'这轮帮我们找到了起点。接下来先练一个动作，不用一口气补完。'}</p>}
   {run?.stageId&&runStage?.depth?.runStarted===run.started&&<section data-testid="growth-depth-result-card" className="space-y-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.07] p-3.5 text-left text-xs leading-relaxed text-[var(--text-primary)]">
     <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">深度检测结果 · {runStage.name}</div>
     <b>「{depthLabel(runStage.depth.level)}」 · 独立做对 {runStage.depth.correct}/{runStage.depth.total} 题</b>
     <p className="text-[var(--text-secondary)]">{runStage.depth.level==='transfer'?'换个条件也能独立做对，能迁移。':runStage.depth.level==='clear'?'关键步骤能讲清，但陷阱题还要更稳。':'方法有印象，碰到变式或陷阱还容易掉坑。'}</p>
     <button type="button" data-testid="growth-depth-reflect-btn" className="coach-solid" onClick={()=>openStage(runStage.id,'reflect')}>写 2–3 句复盘，让老师对照挑漏<ArrowRight size={16}/></button>
     {runStage.next&&<button type="button" className="coach-line" data-testid="growth-depth-next-btn" onClick={()=>startNextType(runStage)}>换下一类：{runStage.next.name}<ChevronRight size={16}/></button>}
   </section>}
   {readyStages.map(stage=><section key={stage.id} data-testid="growth-stage-card" className="space-y-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.07] p-3.5 text-left text-xs leading-relaxed text-[var(--text-primary)]">
     <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">阶段过关</div>
     <b>【{stage.name}】已经稳了</b>
     <p className="text-[var(--text-secondary)]">最近 {stage.sampleCount} 题独立做对 {stage.independentCount} 题，最近 3 题连续独立正确。</p>
     {stage.next?<p>下一类建议：<b>{stage.next.name}</b> · {stage.next.reason}</p>:<p>可以换个类型继续。</p>}
     {stage.next&&<button type="button" data-testid="growth-next-type-btn" className="coach-solid" onClick={()=>startNextType(stage)}>换下一类：{stage.next.name}<ArrowRight size={16}/></button>}
     <div className="grid grid-cols-2 gap-2">
       <button type="button" data-testid="growth-depth-btn" onClick={()=>openStage(stage.id,'depth')} className="pressable min-h-10 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">深挖 2 题测深度</button>
       <button type="button" data-testid="growth-reflect-btn" onClick={()=>openStage(stage.id,'reflect')} className="pressable min-h-10 rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)]">写复盘</button>
     </div>
     <button type="button" className="coach-line" data-testid="growth-practice-again-btn" onClick={()=>startSameType(stage)}>再练一轮这类<ChevronRight size={16}/></button>
   </section>)}
   {!!learningStages.length&&<div data-testid="growth-learning-tip" className="space-y-2 rounded-2xl border border-amber-500/30 bg-amber-500/[0.07] p-3.5 text-left text-xs leading-relaxed text-[var(--text-primary)]">
     {learningStages.map(stage=><div key={stage.id} className="space-y-1.5">
       <b>【{stage.name}】还差一点稳住</b>
       <p className="text-[var(--text-secondary)]">最近 {stage.sampleCount} 题独立做对 {stage.independentCount} 题。先别急着换类，再补 1–2 道同类，最近 3 题连续独立正确就过关。</p>
       <button type="button" data-testid="growth-practice-more-btn" className="coach-line" onClick={()=>startSameType(stage)}>再练一组【{stage.name}】<ChevronRight size={16}/></button>
     </div>)}
   </div>}
   {run?.pulse&&<div className="pulse-tip"><b>此刻的练习建议</b><p>独立答对 {liveAttempts.filter(a=>independent(a,p.metrics)).length} / {liveAttempts.length} · 猜题 {liveAttempts.filter(a=>p.metrics[a.id]?.guess).length} 次 · 用时约 {clock(liveAttempts.reduce((t,a)=>t+(p.metrics[a.id]?.seconds||0),0))}</p><p>{statusTip(liveAttempts,questionMapForRun,p)}</p><small>只参考这四道题的表现和猜题标记。</small></div>}
   {run?.saved&&<button className="coach-solid" onClick={restore}>接着做暂停的练习<ArrowRight size={16}/></button>}
   {observing&&liveAttempts.length>0&&<button className="pet-receipt" onClick={()=>open('teacher')}>渡渡已汇报本轮练习 · 去问老师看看<ChevronRight size={16}/></button>}
   {run?.kind==='test'&&<section className="path-result">
    <b>这次测到的基础</b>
    <small>独立答对数 / 作答数。猜对不算掌握，只有一次正确还需再测。点任一行可接着练。</small>
    {evidence.map(g=><button key={g.id} onClick={()=>focusSet(g.id)}><span>{g.name}</span><b>{g.n}/{g.count}</b><em>{g.verdict}</em><ChevronRight size={15}/></button>)}
    {!!gaps.length&&<small>本轮未测 · {gaps.map(x=>x.name).join('、')}</small>}
    {firstNeed&&<button data-testid="practice-gap" className="coach-solid" onClick={()=>focusSet(firstNeed.id)}>先练{firstNeed.name} · 老师陪你逐题过<ArrowRight size={17}/></button>}
   </section>}
   <p>{score?'近期整科参考 '+span(score)+' · 可信度'+stats.confidence:'样本还少，暂不推算整科分数'}。点开题目可以回看解法。</p>
   {runRecords.map((a,i)=>{
     if(!a)return null
     const x=getQuestion(a.questionId);if(!x)return null
     return <div className="coach-entry" key={a.id}>
       <button className="coach-line" onClick={()=>setReview(review===i?null:i)}>{i+1}. <MathText text={topic(x)} isMath={x.subject==='math'}/><small>{p.metrics[a.id]?.guess?'猜题':a.tier==='mastered'?'掌握':'复习'}</small><ChevronRight size={16}/></button>
       {review===i&&<>{x.passage&&<details><summary>查看原文</summary><div className="diagnostic-passage">{renderPassageText(x.passage)}</div></details>}{renderCoachStem(x)}{x.questionType!=='error_corr'&&x.options.map((o,k)=><MathText as="div" key={k} isMath={x.subject==='math'} text={o}/>)}<MathText as="div" isMath={x.subject==='math'} text={'作答：'+formatCoachAnswer(x,a.userAnswer)+'　参考：'+formatCoachAnswer(x,x.answer)}/>{reviewNode(a)}<QuickSolution q={x}/>{causes(a.id)}<button className="coach-small" onClick={()=>open('teacher',x)}>问老师</button><button className="coach-line" onClick={()=>similar(x)}>独立再练一道同类题<ArrowRight size={16}/></button></>}
     </div>
   })}
   <button className="coach-solid" disabled={!liveAttempts.length} data-testid="coach-finish-handoff-btn" onClick={()=>handoffRecent(liveAttempts.map(a=>a.id))}><Sparkles size={17}/>把本轮作答交给老师复盘诊断</button>
   <button className="coach-line" data-testid="coach-finish-adaptive-btn" onClick={()=>{
     const nextDrill=buildAdaptiveDrillSet(sub,practiceBank,state,state.learnerMemory,6)
     launchAdaptiveDrill(nextDrill.questions,'画像适配真题（6 题）',nextDrill.rationale,false)
   }}><Target size={17}/>按最新画像再练 6 道适配真题<ChevronRight/></button>
   <button className="coach-line" onClick={()=>show('plan')}>安排下一轮<ChevronRight/></button>
   <button className="coach-line" onClick={()=>show('report')}>查看学情分析<ChevronRight/></button>
 </div>
 }
 const options=()=> <div className="coach-form settings-hub">
  {([
   ['backup',Cloud,'账号与备份',account.user?(account.active?'自动备份已开启':'已登录 · 备份已暂停'):'登录、找回进度、导出存档'],
   ['models',AudioLines,'模型与语音',p.model||'连接模型、拍照批改与语音'],
   ['prep',CalendarDays,'备考计划','考试日期、院校与学习时间'],
   ['appearance',Palette,'外观与偏好','主题、字体、音效与桌宠'],
   ['updates',Download,'版本更新','当前版本 · '+appVersion]
  ] as const).map(([id,Icon,name,description])=><button key={id} className="settings-choice" onClick={()=>open(id)}>
    <Icon size={21}/><span><b>{name}</b><small>{description}</small></span><ChevronRight size={17}/>
  </button>)}
 </div>
 const settingsPage=()=>{
  if(page==='options')return options()
  if(page==='backup')return <div className="coach-form settings-detail">
    {settingsContent?.('backup')}
    <details><summary>其他同步方式 · WebDAV</summary><div className="coach-form">
   <h3>存档与 WebDAV 云同步</h3>
   <p>建议每周在「账号与备份」导出一次 JSON 并保存在手机之外。卸载、清除应用数据或换机前请先备份。</p>
   <p>手动合并并更新专用 JSON 文件。学习存档含作答、解题思路、笔记、学情画像、生词和备考设置（包括院校、分数）。对话需下方单独同步。API 密钥与照片不上传。请选择你信任的私有空间。</p>
   <p>可用坚果云：填 https://dav.jianguoyun.com/dav/ 下的文件地址和应用密码。</p>
   <label>专用文件地址<input type="url" placeholder="https://你的服务器/zhidu.json" value={p.cloud} onChange={e=>{change({cloud:e.target.value});setPassword('')}}/></label>
   <label>账号<input value={cloudUser} onChange={e=>setUser(e.target.value)}/></label>
   <label>应用密码<input type="password" autoComplete="off" value={password} onChange={e=>setPassword(e.target.value)}/></label>
   <button className="coach-solid" disabled={syncing} onClick={async()=>{
     if(!await confirmAction('现在将学习存档（含解题思路）与该 WebDAV 文件合并，并更新本地和云端。继续吗？'))return
     try{setSyncing(true);const merged=await syncCloud(p.cloud,cloudUser,password,state);update(local=>mergeStudyState(local,merged));try{localStorage.setItem('zhidu.lastBackup',String(Date.now()))}catch{};setMessage('同步完成');setPassword('')}
     catch(e){setMessage(e instanceof Error?e.message:'同步未完成')}finally{setSyncing(false)}
   }}>{syncing?'合并中…':'立即同步'}</button>
   <h3>问老师 · 跨设备接着聊</h3>
   <p>使用上面的账号，两台设备分别点一次。仅合并已完成的文字对话，单独保存在同目录的 .chat.json 文件中。对话可能包含个人信息和解题内容。清空某科后，下次同步也会清除云端该科此前的记录。</p>
   <button className="coach-line" disabled={syncing} onClick={async()=>{
     if(!await confirmAction('将高数和英语的对话文字与私人 WebDAV 合并？同步后，近期对话会用于向你选择的模型追问。'))return
     try{setSyncing(true);const count=await syncDialogue(p.cloud,cloudUser,password);setMessage('已同步 '+count+' 轮对话');setPassword('')}
     catch(e){setMessage(e instanceof Error?e.message:'对话同步未完成')}finally{setSyncing(false)}
   }}>同步老师对话<ChevronRight/></button>

    </div></details>
   </div>
  if(page==='appearance')return <div className="coach-form settings-detail">{settingsContent?.('appearance')}</div>
  if(page==='handoff')return <Handoff today={digest} week={handoffText(state,bank,p.metrics,now,7)} p={p}/>
  if(page==='focus')return <div className="coach-form">
   {focus?<><small>{label(subject)} · 最近一组有 {focus.count} 次未掌握</small>
   <h2>{focus.title}</h2><p>先看一道错题，理解第一处卡点，再独立做同类题。做对两道不同的题才算过关，使用提示或猜对不计。</p>
   <progress max={2} value={focus.solved}/><small>已独立掌握 {focus.solved} / 2</small>
   <MathText as="div" text={focus.source.stem} isMath={subject==='math'}/>
   <details><summary>回看错题解析</summary><MathText as="div" text={focus.source.analysis} isMath={subject==='math'}/></details>
   <button className="coach-solid" onClick={()=>{
    if(inProgress&&run?.title==='学会 · '+focus.title){show(run.kind);return}
    const t=Date.now()
    setRun({kind:'adaptive',subject,fixed:true,ids:focus.questions.map(x=>x.id),index:0,batch:0,attempts:[],since:t,started:t,minutes:6,title:'学会 · '+focus.title,saved:inProgress&&run?pauseRunSnapshot(run):undefined})
    setReview(null);setGuess(false);show('adaptive')
   }}>只练这一点 · {focus.questions.length} 题</button>
   <button className="coach-line" onClick={()=>open('teacher',focus.source,'从我最容易错的第一步开始讲，每次只问我一个问题。')}>让老师带我学<ChevronRight/></button></>:<p>先停一下，已保存测试进度。回看最近的错题，弄懂再继续。</p>}
   {!!pending.length&&<button className="coach-line" onClick={()=>open('resumes')}>查看已保存进度<ChevronRight/></button>}
  </div>
  if(page==='models')return <div className="coach-form settings-detail">
   <button className="coach-line" onClick={()=>setStack(a=>[...a,{page:'teacher',directConfig:true}])}><Settings2 size={18}/>答题与批改接口<ChevronRight/></button>
   <small>语音通话和聊天框发语音共用上面的答题接口，当前接口能用的模型都可以直接通话，无需单独配置语音接口。</small>
   {android&&<VoiceSettingsEntries p={p}/>}
   <button className="coach-line" onClick={()=>open('handoff')}>学习交接与豆包<ChevronRight/></button>
   <label>希望老师记住的学习习惯<textarea rows={2} maxLength={400} value={p.notes} placeholder="例如，先用直观例子讲，再让我自己推导。" onChange={e=>change({notes:e.target.value})}/></label>
   <label className="coach-check"><input type="checkbox" checked={p.soundAuto} onChange={e=>change({soundAuto:e.target.checked})}/>自动朗读模型讲解</label>
   <label className="coach-check"><input type="checkbox" checked={p.wordsAuto} onChange={e=>change({wordsAuto:e.target.checked})}/>英语阅读选词后自动加入生词本</label>
   <small>日常讲题可用文字模型控制费用。拍照识题请选支持图片的模型，连接后先测试读图。</small>
   <Rhythm p={p} change={change} mood={mood} setMood={chooseMood}/>
   <h3>渡渡的学习汇报</h3>
   <label className="coach-check"><input type="checkbox" checked={p.petReport!==false} onChange={e=>change({petReport:e.target.checked})}/>自动汇报到「问老师」</label>
   <label className="coach-check"><input type="checkbox" checked={p.petModel!==false} disabled={p.petReport===false} onChange={e=>change({petModel:e.target.checked})}/>用已连接的模型给出一句建议</label>
   <p>桌宠开启时生效。每轮结束后汇报，单独刷题每 5 题、停顿 20 秒或离开时汇总。自动建议只发送科目、题型、掌握数、提示与用时等统计，可能计费。关闭第二项仍保留本机汇报。</p>

   </div>
  if(page==='prep')return <div className="coach-form"><PreparationPanel plan={planInfo} change={changePrep}/>
   <h3>每日督学提醒</h3><p>{android?(p.remind?'每天约 '+p.remind+' 提醒，可能受系统省电影响。':'按本机时间提醒，首次开启需允许通知。'):'请在 Android 安装包内设置系统通知。'}</p>
   {android&&<div className="coach-row"><input type="time" value={time} onChange={e=>setTime(e.target.value)}/><button className="coach-small" disabled={!time} onClick={async()=>{try{await service.reminder({time});change({remind:time});setMessage('提醒已开启')}catch{setMessage('无法开启，请检查通知权限')}}}>开启</button>
   {p.remind&&<button onClick={async()=>{await service.reminder({time:''});change({remind:''});setMessage('已关闭')}}>关闭</button>}</div>}

   <a href="https://gaokao.haedu.cn/152/432/zsblb/2026/1027/156047.html" target="_blank" rel="noreferrer">默认考试日期参考 · 河南省阳光高考</a>
   </div>
  if(page==='updates')return <div className="coach-form settings-detail">{release.control}</div>
  if(page==='resumes')return <div className="coach-form">
    {pending.map((x,i)=><button className="coach-line" key={i} onClick={x.go}><ListRestart size={18}/>{x.name}<ChevronRight/></button>)}
    <button className="coach-solid" onClick={()=>open('plan')}>开始新训练</button>
    <button className="coach-line" onClick={()=>open('placement')}>选择摸底方式<ChevronRight/></button>
   </div>
  return null
 }
 useEffect(()=>{
   const a=state.attemptHistory?.[0]
   if(a&&assisted.current.delete(a.questionId)&&!p.metrics[a.id]){
     change({metrics:{...p.metrics,[a.id]:{kind:'daily',date:a.answeredAt,seconds:0,assisted:true}}})
   }
 },[state.attemptHistory])
 useEffect(()=>{if(recorded)content.current?.scrollTo(0,0)},[recorded?.id])
 const prev=frame?.q?history.find(a=>a.questionId===frame.q?.id&&a.expectedAnswer===frame.q.answer):undefined
 const inSession=page==='daily'||page==='adaptive'
 const source=inSession?q:frame?.q||(!page?getQuestion(externalQuestionId):undefined)
 const subjectQuestion=source?.subject===subject?source:undefined
 const externalStart=useRef({key:'',before:''})
 const voiceKey=subject+'-'+mode+'-'+(subjectQuestion?.id||'')
 const newest=state.attemptHistory?.[0]
 if(externalStart.current.key!==voiceKey)externalStart.current={key:voiceKey,before:newest?.id||''}
 const response=inSession?recorded:newest&&subjectQuestion&&newest.questionId===subjectQuestion.id&&newest.id!==externalStart.current.before?newest:undefined
 function assist(question:Question){
   if(run&&question.id===run.ids[run.index]&&!run.attempts[run.index]){
     assisted.current.add(question.id);setRun({...run,hinted:question.id})
   }else if(!response)assisted.current.add(question.id)
 }
 return <CoachContext.Provider value={context}>
  {call&&!exam&&call.sub===subject&&<VoiceRoom sub={subject} name={call.name} p={p} state={state} bank={practiceBank} summary={summary}
     question={subjectQuestion} attempt={response} initialImage={call.image} guide={assist}
     patch={patch=>update(prev=>({...prev,learnerMemory:applyMemoryPatch(prev.learnerMemory,patch,subject).next}))}
     launch={launchAction} close={()=>setCall(undefined)}
     fold={()=>{if(page==='teacher'||page==='pet')close()}}
     configure={()=>open('models')}/>}
  {children}
  {!exam&&!overlay&&!call&&(!page||page==='updates')&&release.prompt}
  <Moments streak={state.combo} active={!exam}/>
  <AnimatePresence>
   {page&&<motion.section className="coach-screen" data-page={page} role="dialog" aria-modal="true" aria-label={titles[page]} initial={{opacity:0,y:reduce?0:26}} animate={{opacity:1,y:0}} exit={{opacity:0,y:reduce?0:14}} transition={{duration:reduce?0:.2,ease:[.2,0,0,1]}}>
     <header><button aria-label="返回上一层" onClick={close}><ChevronLeft/></button><h2>{page==='test'&&run?.pulse?'学习状态':titles[page]}</h2>
       {(page==='daily'||page==='adaptive'||page==='finish')&&assistantOn&&<PetButton onClick={pet} mood={recorded?(recorded.tier==='mastered'?'happy':'comfort'):'focus'}/>}<button aria-label="关闭学习面板" onClick={home}><X/></button></header>
     {message&&<button className="coach-message" onClick={()=>setMessage('')}>{message}</button>}
     <div className="coach-body" ref={content} key={page}>
       {page==="deep"?<DeepHome {...{subject,bank,state}} start={begin}/>:page==="paper"?<DeepRun {...{subject,bank,state,p,paper}} finish={saveReport} back={close}/>:page==='ode'?<EquationSprint/>:page==='surfaces'?<div className="coach-form">
         <SurfaceAtlas/>
         <p>先认标准式，再用 9 道题验证。建议第一次用 1 小时，之后隔天复习 3 次。</p>
         <button className="coach-solid" onClick={()=>startBlock('math','二次曲面识别',60,tasks.surfaces)}>开始 {tasks.surfaces.length} 道曲面真题</button>
       </div>:page==='placement'?placement():page==='plan'?plan():page==='report'?report():page==='finish'?finish():['focus','handoff','options','models','backup','appearance','prep','updates','resumes'].includes(page)?settingsPage():(page==='teacher'||page==='pet')?
       <Tutor startAttachments={frame.attachments} directConfig={frame.directConfig}
         settings={p}
         pet={page==='pet'}
         dial={dial} inCall={!!call}
         onCite={source=>{
           if(run&&run.ids[run.index]===source.id&&!run.attempts[run.index]){
             assisted.current.add(source.id);setRun({...run,hinted:source.id})
           }else if(!state.progressMap[source.id])assisted.current.add(source.id)
         }}
         launchAction={launchAction}
         change={change}
         q={frame.q}
         subject={sub}
         bank={allQuestionsForRun}
         practiceBank={practiceBank}
         saveEssay={saveEssay}
         state={state}
         answer={prev?.userAnswer}
         initial={frame.initial}
         sendNow={frame.sendNow}
         autoHandoff={frame.autoHandoff}
         handoffAttemptIds={frame.handoffAttemptIds}
         learnerMemory={state.learnerMemory}
         onUpdateMemory={updateLearnerMemory}
         onPatch={patch=>update(prev=>({...prev,learnerMemory:applyMemoryPatch(prev.learnerMemory,patch,sub).next}))}
         onLaunchAdaptiveDrill={launchAdaptiveDrill}
         growthEnabled={page==='teacher'}
         growthFocus={frame.growthStageId?{stageId:frame.growthStageId,action:frame.growthAction}:undefined}
         onMarkGrowthRead={page==='teacher'?()=>update(prev=>markGrowthMessagesRead(prev)):undefined}
         onSaveStageReflection={page==='teacher'?(stageId,text,analysis)=>update(prev=>applyReflectionResult(prev,stageId,text,analysis,Date.now()).state):undefined}
         summary={summary+(prev&&p.causes[prev.id]?'本题卡点：'+p.causes[prev.id]:'')}
       />:practice()}
     </div>
   </motion.section>}
  </AnimatePresence>
 </CoachContext.Provider>
}
