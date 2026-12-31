import React, { useEffect, useState } from 'react'
import { ArrowUp, ArrowUpRight, BookA, Bookmark, BookOpen, Bot, Check, ChevronDown, ChevronRight, Moon, PackageOpen, PenLine, Plus, Sun, Type, Volume2, VolumeX, Timer, NotebookPen, Search, X } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {GlassRail} from './GlassRail'
import {GlassIcon} from './GlassIcon'
import {mountGlassOptics} from '../lib/glassOptics'
import {activeJob, dialogue, subscribeDialogue} from '../lib/dialogue'
import { inPractice, visibleModule } from '../lib/studyPlan'
import { HomePlan, HomeLinks, useCoach } from './Coach'
import type { Question, Subject } from '../types/question'
import type { AttemptRecord, QuestionProgress, TrainingMode } from '../types/storage'
import { canRecommend, calculateSubjectEstimate, getModulesForSubject, getRankInfo } from '../lib/roiEngine'
import { getDailyPicks } from '../lib/dailyPicks'
import { DailyShareModal } from './DailyShareModal'
import type { AppState } from '../types/storage'

export interface DashboardProps {
  appState?: AppState
  openTools?:()=>void
  searching?:boolean
  setSearching?:(v:boolean)=>void
  history?: AttemptRecord[]
  subject: Subject
  onSubjectChange: (subject: Subject) => void
  questions: Question[]
  progressMap: Record<string, QuestionProgress>
  combo: number
  xp: number
  killPoolCount: number
  vocabCount: number
  savedTipsCount: number
  recordCount?: number
  night?: boolean
  onSwitchTheme?: () => void
  onOpenRecords?: () => void
  onOpenGuide?: () => void
  muted?: boolean
  examFont?: boolean
  deskPetOn?: boolean
  onSound?: () => void
  onFont?: () => void
  onToggleDeskPet?: () => void
  onTool?: (tool:'formula'|'graphs'|'tricks'|'shortcuts'|'redbook'|'vocab'|'vault'|'draft'|'wordpack'|'calculation'|'writing'|'exam'|'geo3d') => void
  onLaunchMode: (mode: TrainingMode, preselectedModuleId?: string) => void
}

const weekdays = '日一二三四五六'
const dailyGoal = 12

export const Dashboard: React.FC<DashboardProps> = ({
  appState, subject, questions, openTools=()=>{}, searching=false, setSearching=()=>{}, progressMap, combo, xp, history = [], onOpenRecords, onLaunchMode,
  night, onSwitchTheme, onOpenGuide, onTool, examFont, muted, deskPetOn = true, onFont, onSound, onToggleDeskPet, killPoolCount, vocabCount, savedTipsCount
}) => {
  const coach=useCoach()
  const thread=React.useSyncExternalStore(subscribeDialogue,()=>dialogue(subject),()=>dialogue(subject))
  const lastMessage=thread.rows.at(-1)
  const asking=!!activeJob(subject)
  const math = subject === 'math'
  const [query,setQuery] = useState('')
  const [message,setMessage]=useState('')
  const [details,setDetails]=useState(false)
  const [dailyShareOpen,setDailyShareOpen]=useState(false)
  const modules = getModulesForSubject(subject).filter(m=>!coach || visibleModule(m,coach.plan.p))
  const bank = questions.filter(q => q.subject === subject && canRecommend(q))
  const score = calculateSubjectEstimate(subject, questions, progressMap, combo).totalEstimated
  const rank = getRankInfo(subject, score)
  const [now,setNow] = useState(()=>new Date())
  useEffect(()=>{
    const tick=()=>setNow(new Date())
    const id=window.setInterval(tick,60000)
    document.addEventListener('visibilitychange',tick)
    return ()=>{window.clearInterval(id); document.removeEventListener('visibilitychange',tick)}
  },[])
  const days = Array.from({length:7},(_,i)=>{
    const day = new Date(now)
    day.setDate(day.getDate()-6+i)
    return day
  })
  const attempts = history.filter(a=>a.subject===subject)
  const active = new Map<string,number>()
  for (const a of attempts) {
    const key=new Date(a.answeredAt).toDateString()
    active.set(key,(active.get(key)??0)+1)
  }
  const done = active.get(now.toDateString())??0
  const due = bank.filter(q=>progressMap[q.id]?.inKillPool && progressMap[q.id].nextReviewAt<=+now).length
  const recent = [...attempts].sort((a,b)=>b.answeredAt-a.answeredAt).slice(0,30)
  const weak = modules.map(m=>{
    const group = recent.filter(a=>a.moduleId===m.id)
    return {m,count:group.length,misses:group.filter(a=>a.tier!=='mastered').length}
  }).filter(x=>x.misses>=2).sort((a,b)=>b.misses-a.misses)[0]

  const reduceMotion=useReducedMotion()
  const homeRef=React.useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const root=homeRef.current
    if(root)return mountGlassOptics(root)
  },[])
  const entries = [
    {id:'smart',label:'智能特训',hint:done?'继续练习':'综合练习'},
    {id:'blast',label:'专项练习',hint:weak&&!due?'今日推荐':modules.length+' 个考点板块'},
    {id:'mock',label:'真题模考',hint:'历年试卷'},
    {id:'kill',label:'错题本',hint:due?`${due} 题到期`:`${killPoolCount} 道待复习`},
    {id:'geo3d',label:'3D模型',hint:'空间几何可转动'},
  ] as const
  const tools = [
    {id:'formula',label:math?'公式速查':'语法速查',Icon:BookOpen},
    {id:'draft',label:'草稿画板',Icon:PenLine},
    {id:'vocab',label:'生词本',count:vocabCount,Icon:BookA},
    {id:'vault',label:'锦囊库',count:savedTipsCount,Icon:Bookmark},
    ...(math ? [{id:'calculation',label:'计算准确训练',Icon:PenLine} as const]
      : [{id:'wordpack',label:'每日拆包练词',Icon:BookA} as const,
         {id:'writing',label:'每周作文',Icon:NotebookPen} as const]),
    {id:'exam',label:'考前回放',Icon:Timer},
  ] as const
  const weekly = days.filter(d=>active.has(d.toDateString())).length
  const dailyPicks = React.useMemo(() => getDailyPicks(now, questions), [now, questions])


  const matches = query.trim().toLowerCase()
  const choices=[
    ...([
      ['handoff','学习交接','豆包 学习摘要 交接 ChatGPT'],
      ['deep','深度诊断','诊断 复测 深度 周测 滚动小测'],
      ['placement','摸底测试','综合随机测 分板块测'],
      ['updates','版本更新','更新 升级 下载 安装 检查更新 GitHub'],
      ['models','模型与语音','模型 配置 API 密钥 读图 语音'],
      ['backup','账号与备份','云存档 云同步 登录 密码 备份 恢复 导入 导出 账号'],
      ['prep','备考计划','备考设置 院校 专业 考试日期 提醒'],
      ['appearance','外观与偏好','主题 外观 字体 音效 深色 浅色'],
      ['resumes','全部进度','继续 续做']
    ] as const).map(([page,name,alias])=>({name,alias,kind:'直达',run:()=>coach?.open(page)})),
    ...(["plan","report","teacher","options"] as const).map((page,i)=>({name:["每日计划与摸底","学情估分与周报","AI 老师与拍照批改","设置"][i],kind:"备考",run:()=>coach?.open(page)})),
    ...entries.map(e=>({name:e.label,kind:'训练',run:()=> e.id==='geo3d' ? onTool?.('geo3d') : onLaunchMode(e.id)})),
    ...(dailyPicks.length?[{name:'今日好题（2 道高数 + 2 道英语）',kind:'训练',run:()=>onLaunchMode('daily')}]:[]),
    ...modules.map(m=>({name:m.name,kind:'专项',run:()=>onLaunchMode('blast',m.id)})),
    ...tools.map(t=>({name:t.label,kind:'工具',run:()=>onTool?.(t.id)})),
    ...(math?[
      {name:'常考函数图像大全（反三角人鱼尾/三角六边形/间断点/偏心圆）',kind:'图像',run:()=>onTool?.('graphs')},
      {name:'高分大招通法（泰勒扇形/六边形/赊还求挡代/表格积分）',kind:'大招',run:()=>onTool?.('tricks')},
      {name:'必记二级结论（华里士/反常积分/增长排位）',kind:'结论',run:()=>onTool?.('shortcuts')},
    ]:[]),
    {name:'我的红宝书（自建卡片 / 置顶公式 / 错题便签 / 考前导出）',kind:'红宝书',run:()=>onTool?.('vault')},
    {name:'红宝书速查抽屉（随时新建大招卡片）',kind:'红宝书',run:()=>onTool?.('redbook')},
    {name:`小桌宠陪伴 · 渡渡（${deskPetOn?'已开启，点击关闭':'已关闭，点击开启'}）`,kind:'工具',run:()=>onToggleDeskPet?.()},
    {name:'做题记录',kind:'记录',run:()=>onOpenRecords?.()},
    {name:'题型套路总览',kind:'工具',run:()=>onOpenGuide?.()},
  ].filter(x=>matches?(x.name+('alias' in x?' '+x.alias:'')).toLowerCase().includes(matches):x.kind==='专项')
  const send=()=>{if(!message.trim()||!coach)return;coach.ask(message.trim());setMessage('')}
  const run=(fn:()=>void)=>{setSearching(false);setQuery('');fn()}
  return <div ref={homeRef} className="study-home mobile-desk">
    <section className="study-intro" aria-label="今日推荐">
      <HomePlan/>
      {!math && (
        <motion.button
          type="button"
          className="home-wordpack-card"
          data-testid="home-wordpack-entry"
          aria-label="每日拆包练词：撕开真题词包，区分阅读认义与作文会写搭配"
          initial={reduceMotion?false:{opacity:0,y:6}}
          animate={{opacity:1,y:0}}
          transition={{duration:.18}}
          onClick={()=>onTool?.('wordpack')}
        >
          <span className="home-wp-icon" aria-hidden="true"><PackageOpen size={20}/></span>
          <span className="home-wp-copy">
            <strong>每日拆包练词</strong>
            <small>2011–2026 题库词 · 认义/拼写 · 搭配</small>
          </span>
          <ChevronRight size={18} className="home-wp-arrow" aria-hidden="true"/>
        </motion.button>
      )}
      <div className="study-routes" role="group" aria-label="功能入口">
        {entries.map(({id,label,hint},idx)=><motion.button key={id} type="button" data-testid={'mode-'+id} title={['120分智能特训','专项板块爆破','历年真题模考','错题斩杀池','空间几何3D模型'][idx]}
          initial={reduceMotion?false:{opacity:0,y:6}} animate={{opacity:1,y:0}} transition={{duration:.18,delay:idx*.03}}
          onClick={()=> id==='geo3d' ? onTool?.('geo3d') : onLaunchMode(id)} aria-description={hint}><GlassIcon name={id}/><span>{label}</span></motion.button>)}
        {math
          ? <button type="button" data-testid="home-calc-entry" onClick={()=>onTool?.('calculation')}><GlassIcon name="calc"/><span>计算准确训练</span></button>
          : <button type="button" data-testid="home-writing-entry" onClick={()=>onTool?.('writing')}><GlassIcon name="writing"/><span>每周作文</span></button>}
        {dailyPicks.length>0&&<button type="button" data-testid="daily-toggle" onClick={()=>onLaunchMode('daily')}><GlassIcon name="daily"/><span>今日好题</span></button>}
        <button type="button" data-testid="home-exam-entry" onClick={()=>onTool?.('exam')}><GlassIcon name="exam"/><span>考前回放</span></button>
        <button type="button" data-testid="daily-share-entry" onClick={()=>setDailyShareOpen(true)}><GlassIcon name="share"/><span>分享今日</span></button>
        {math&&coach&&<button type="button" data-testid="home-surfaces-entry" onClick={()=>coach.open('surfaces')}><GlassIcon name="cone"/><span>二次曲面识别</span></button>}
        {math&&coach&&<button type="button" data-testid="home-ode-entry" onClick={()=>coach.open('ode')}><GlassIcon name="steps"/><span>微分方程速判</span></button>}
      </div>
      <div className="progress-actions"><button className="progress-summary" aria-label="学习进度" aria-expanded={details} onClick={()=>{if(!details)window.setTimeout(()=>document.querySelector(".study-details")?.scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth",block:"start"}),250);setDetails(v=>!v)}}>
        <svg viewBox="0 0 22 22" width="18" height="18" fill="none" strokeWidth="2.6"><circle cx="11" cy="11" r="8" stroke="var(--border-strong)"/><circle cx="11" cy="11" r="8" pathLength="100" stroke="currentColor" strokeDasharray={Math.min(100,done/12*100)+' 100'} transform="rotate(-90 11 11)"/></svg>
        今天已练 {done} 题 <span>·</span> 学习进度 <strong data-testid="estimated-score-value">{coach?.current||"待测"}</strong> <ChevronDown size={15}/>
      </button>
      <button className="report-direct" onClick={()=>coach?.open("report")}>学情分析<ChevronRight size={14}/></button></div>
    </section>
    <motion.div className="study-details" inert={!details} initial={false} animate={details?{height:"auto",opacity:1}:{height:0,opacity:0}} transition={{duration:.24,ease:[.2,0,0,1]}}>
    <HomeLinks/>
    <div className="study-grid">
      <div className="journal">
        <section className="log panel">
          <div className="section-head">
            <h2>学习足迹</h2>
            <button onClick={onOpenRecords}>做题记录<ChevronRight size={15}/></button>
          </div>
          <div className="stats">
            <div><strong>{done}</strong><span> / 12</span><small>今日练习</small></div>
            <div><strong>{weekly}</strong><span> 天</span><small>近 7 天学习</small></div>
            <div title="旧版进度指标，按已掌握题目加权">
              <strong >{score}</strong><span> 分</span><small>题库进度分</small>
            </div>
          </div>
          <div className="week">
            {days.map((day,i)=>{
              const n=active.get(day.toDateString())??0
              return <div key={day.toDateString()} title={day.toLocaleDateString()+' · '+n+' 次作答'} aria-label={day.toLocaleDateString()+' 已练 '+n+' 题'}>
                <small>{i===6?'今天':weekdays[day.getDay()]}</small>
                <b className={n?'active-day':''} style={{'--arc':Math.min(1,n/dailyGoal)*360+'deg'} as React.CSSProperties}>
                  {n>=dailyGoal?<Check size={17}/>:day.getDate()}
                </b>
              </div>
            })}
          </div>
          <div className="level">
            <span>Lv.{rank.level} {rank.title}</span><span>{xp} XP</span>
            <span title="120分上岸目标线">目标 120 分</span>
          </div>
        </section>
        <section className="kit panel">
          <div className="section-head"><h2>随身工具</h2>
            <div className="kit-toggles"><button aria-label="切换主题" onClick={onSwitchTheme}>{night?<Sun size={17}/>:<Moon size={17}/>}</button>
              <button aria-label="考场仿真字体" title="考场仿真字体" aria-pressed={examFont} onClick={onFont}><Type size={17}/></button>
              <button aria-label="音效开关" title={muted?'打开音效':'关闭音效'} aria-pressed={!muted} onClick={onSound}>{muted?<VolumeX size={17}/>:<Volume2 size={17}/>}</button>
              {onToggleDeskPet&&<button aria-label="学习小桌宠" title={deskPetOn?'关闭小桌宠渡渡':'开启小桌宠渡渡'} aria-pressed={deskPetOn} onClick={onToggleDeskPet}><Bot size={17}/></button>}
            </div>
          </div>
          <div>{tools.map(t=>
            <button key={t.id} aria-label={t.label} onClick={()=>onTool?.(t.id)}>
              <t.Icon size={18}/>{t.label}{'count' in t&&t.count>0&&<small>{t.count}</small>}
            </button>)}</div>
        </section>
      </div>
      <section className="syllabus panel">
        <div className="section-head"><h2>考点进度</h2><button onClick={onOpenGuide} aria-label="题型套路总览">题型套路<ChevronRight size={15}/></button></div>
        <div className="topic-list">
          {modules.map((m,index)=>{
            const qs=bank.filter(q=>q.moduleId===m.id && (!coach||inPractice(q,coach.plan)))
            const mastered=qs.filter(q=>progressMap[q.id]?.mastery===1&&!progressMap[q.id]?.inKillPool).length
            const percent=Math.round(100*mastered/Math.max(1,qs.length))
            return <button className="chapter" key={m.id} title={m.name} data-testid={'module-card-'+m.id} onClick={()=>onLaunchMode('blast',m.id)}>
              <b aria-hidden="true">{(math?['lim','∂','∫','y′','∇','π','Σ','ƒ']:['Aa','⇄','✓','文','✎','…','Ab'])[index]}</b>
              <span>{m.name.split('（')[0]}<em title={m.roiLabel}>{m.roiTier}</em></span>
              <small aria-label={'已掌握'+mastered+'题，共'+qs.length+'题'}>{mastered} / {qs.length}</small>
              <i aria-hidden="true"><i style={{width:percent+'%'}}/></i>
              <ChevronRight size={16}/>
            </button>
          })}
        </div>
      </section>
    </div>
    </motion.div>
    {searching&&<div className="search-curtain" onPointerDown={e=>{e.preventDefault();setSearching(false);(document.activeElement as HTMLElement)?.blur()}}/>}
    <div className="study-bottom">
      <AnimatePresence>{searching&&<motion.div className="study-results" initial={{opacity:0,y:9}} animate={{opacity:1,y:0}} exit={{opacity:0,y:7}} transition={{duration:.16}}>
        <div><span>{matches?'搜索结果':'选择考点'}</span><button type="button" aria-label="关闭搜索" onClick={()=>setSearching(false)}><X size={19}/></button></div>
        {choices.map(c=><button type="button" key={c.name} onClick={()=>run(c.run)}><Search size={17}/>{c.name}<small>{c.kind}</small><ArrowUpRight size={16}/></button>)}
        {!choices.length&&<p>当前科目没有匹配项，试试「{math?'极限':'阅读'}」或「模考」。</p>}
      </motion.div>}</AnimatePresence>
      {!searching&&<GlassRail>
        <button className="coach-chip" onClick={()=>coach?.open("teacher")}><GlassIcon name="ask"/>问老师{asking ? ' · 回复中' : lastMessage && !lastMessage.reply ? ' · 待重发' : ''}</button>
        <button onClick={()=>onTool?.('formula')}><GlassIcon name="formula"/>{math?'公式速查':'语法速查'}</button>
        {math
          ?<button data-testid="open-graphs-chip" onClick={()=>onTool?.('graphs')}><GlassIcon name="graph"/>函数图像</button>
          :<button data-testid="open-redbook-chip" onClick={()=>onTool?.('vault')}><GlassIcon name="book"/>红宝书</button>}
        <button data-testid="open-routine-modal" onClick={onOpenGuide}><GlassIcon name="routines"/>题型套路</button>
      </GlassRail>}
      {searching?<form key="search" className="study-composer" onSubmit={e=>{e.preventDefault();if(choices[0])run(choices[0].run)}}>
        <button type="button" aria-label="取消搜索" onClick={()=>run(()=>{})}><X size={22}/></button>
        <input autoFocus type="search" value={query} aria-label="搜索考点或工具" placeholder="搜索考点或工具" onChange={e=>setQuery(e.target.value)}/>
        <button type="submit" className="composer-send" aria-label="打开首条结果" disabled={!choices.length}><Search size={18}/></button>
      </form>:<form key="message" className="study-composer landing-write" onSubmit={e=>{e.preventDefault();send()}}>
        <button type="button" aria-label="学习工具" onClick={openTools}><Plus size={24}/></button>
        <textarea rows={1} maxLength={9000} aria-label="给知渡发消息" placeholder="给知渡发消息" value={message} onChange={e=>setMessage(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&window.matchMedia('(pointer:fine)').matches){e.preventDefault();send()}}}/>
        {!message.trim()&&<button type="button" className="find-tools" aria-label="搜索考点或工具" onClick={e=>{e.preventDefault();setSearching(true)}}><Search size={20}/></button>}
        <button type="submit" className="composer-send" data-testid="hero-start-focus" aria-label="发送给知渡" disabled={!message.trim()}><ArrowUp size={21}/></button>
      </form>}
    </div>
    {appState&&<DailyShareModal open={dailyShareOpen} onClose={()=>setDailyShareOpen(false)} appState={appState} bank={questions} settings={coach?.settings as Parameters<typeof DailyShareModal>[0]['settings']}/>}
  </div>
}

export default Dashboard
