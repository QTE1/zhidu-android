import {PetButton} from './PetButton'
import {useCoach} from './Coach'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import { CalendarDays, ChartNoAxesCombined, GraduationCap, BookOpen, BookOpenCheck, Check, ChevronDown, ChevronLeft, EllipsisVertical, History, House, LibraryBig, NotebookPen, PenLine, Settings, Timer, X } from 'lucide-react'
import type { Subject } from '../types/question'
import type { TrainingMode } from '../types/storage'
import { ComboBadge } from './DynamicIsland'


export type HeaderLayer = 'navigation'|'subjects'|null
const tabs = [
  { id: 'dashboard', icon: House, label: '学习首页' },
  { id: 'smart', icon: BookOpenCheck, label: '智能特训' },
  { id: 'blast', icon: LibraryBig, label: '专项练习' },
  { id: 'mock', icon: Timer, label: '真题模考' },
  { id: 'kill', icon: NotebookPen, label: '错题本' },
] as const
const labels = {math:'高等数学',eng:'公共英语'}

type HeaderProps = {
  subject:Subject
  mode:TrainingMode
  changeSubject:(s:Subject)=>void
  changeMode:(m:TrainingMode)=>void
  toolsOpen:boolean
  toggleTools:()=>void
  toggleDraft:()=>void
  openFormula:()=>void
  openRecords:()=>void
  openSettings:()=>void
  draftOpen:boolean
  combo:number
  bestCombo:number
  layer:HeaderLayer
  onLayer:(layer:HeaderLayer)=>void
}

export function StudyMark({size=48}:{size?:number}) {
  return <svg aria-hidden="true" viewBox="0 0 48 48" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinejoin="round" strokeLinecap="round">
    <path d="M24 39C20 34 12 32 4 32V10c10 0 16 3 20 8v21Zm0 0c4-5 12-7 20-7V18M11 18c2 .1 4 1 6 2.4M11 24.5c2 .1 4 1 6 2.4M31 27c2-1.6 4-2.4 6-2.5"/>
    <path fill="currentColor" strokeWidth="1.5" d="M35 3c.9 6.2 2.5 8.1 9 9-6.5 1-8.1 2.9-9 9-1-6.1-2.6-8-9-9 6.4-.9 8-2.8 9-9Z"/>
  </svg>
}

export function OverlayFocus({children,active=true}:{children:ReactNode;active?:boolean}) {
  const box=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    if(!active)return
    const prev=document.activeElement as HTMLElement|null
    box.current?.querySelector<HTMLElement>('button')?.focus({preventScroll:true})
    return ()=>{if(prev?.isConnected)prev.focus({preventScroll:true})}
  },[active])
  return <div ref={box} onKeyDown={ev=>{
    if(ev.key!=='Tab')return
    const btns=ev.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled)')
    if(ev.shiftKey&&document.activeElement===btns[0]){ev.preventDefault();btns[btns.length-1]?.focus()}
    else if(!ev.shiftKey&&document.activeElement===btns[btns.length-1]){ev.preventDefault();btns[0]?.focus()}
  }}>{children}</div>
}

export function DeskHeader(props:HeaderProps) {
  const {subject,mode,changeSubject,changeMode,layer,onLayer} = props
  const home=mode==='dashboard'
  const coach=useCoach()
  const [lastLayer,setLastLayer]=useState<HeaderLayer>('navigation')
  useEffect(()=>{if(layer)setLastLayer(layer)},[layer])
  const drawer=(layer??lastLayer)==='navigation'
  const anchor=useRef<HTMLButtonElement>(null)
  const overlay=useRef<HTMLDivElement>(null)
  const selectSubject=()=>{
    if(layer==='subjects'){dismiss();return}
    const box=anchor.current?.getBoundingClientRect()
    if(box&&overlay.current){
      overlay.current.style.setProperty('--picker-y',box.bottom+8+'px')
      overlay.current.style.setProperty('--picker-x',Math.max(10,Math.min(box.left,window.innerWidth-260))+'px')
    }
    onLayer('subjects')
  }
  const dismiss=()=>onLayer(null)
  const go=(fn:()=>void)=>{dismiss();fn()}
  const formula=subject==='math'?'公式速查':'语法速查'
  return <>
    <header className="study-top">
      <button className="study-icon" aria-label="学习导航" aria-expanded={layer==='navigation'} onClick={()=>onLayer('navigation')}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M3 8h18M3 16h12"/></svg>
      </button>
      {!home&&<button className="study-icon" data-testid="mode-dashboard" aria-label="返回首页" onClick={()=>changeMode('dashboard')}><ChevronLeft/></button>}
      <button ref={anchor} className="study-subject" aria-label="切换科目" aria-expanded={layer==='subjects'} onClick={selectSubject}>
        <motion.span key={subject} initial={{opacity:0,y:4}} animate={{opacity:1,y:0}} transition={{duration:.17}}>{labels[subject]}</motion.span><ChevronDown size={16}/>
      </button>
      <div className="study-spacer"/>
      {home&&coach?.petEnabled&&<PetButton onClick={()=>coach.pet()}/>}
      <ComboBadge className="study-combo" combo={props.combo} bestCombo={props.bestCombo}/>
      {home?<button className="study-icon" data-testid="open-record-modal" aria-label="做题记录与查漏补缺" onClick={props.openRecords}><History/></button>:<>
        <button className="study-icon" aria-label="草稿画板" aria-pressed={props.draftOpen} onClick={props.toggleDraft}><PenLine/></button>
        <button className="study-icon" aria-label={formula} onClick={props.openFormula}><BookOpen/></button>
      </>}
      <button className="study-icon" data-testid="open-more-menu" aria-expanded={props.toolsOpen} aria-label="更多功能" onClick={props.toggleTools}><EllipsisVertical/></button>
    </header>
    <div ref={overlay} className="study-layer" data-open={!!layer} data-drawer={drawer} inert={!layer} aria-hidden={!layer} onClick={e=>{if(e.target===e.currentTarget)dismiss()}}>
        <div role={layer?"dialog":undefined} aria-modal={layer?"true":undefined} aria-label={drawer?'学习导航':'选择科目'} className={drawer?'study-drawer':'study-picker'}>
          <OverlayFocus active={!!layer}>
            {drawer&&<>
              <div className="drawer-head"><StudyMark size={29}/>知渡<span>河南专升本</span><button className="study-icon" aria-label="关闭导航" onClick={dismiss}><X/></button></div>
              {coach&&<nav aria-label="我的学习">
                <button className="study-item" onClick={()=>go(()=>coach.open('plan'))}><CalendarDays/>今日计划</button>
                <button className="study-item" onClick={()=>go(()=>coach.open('placement'))}><GraduationCap/>摸底测试</button>
                <button className="study-item" onClick={()=>go(()=>coach.open('report'))}><ChartNoAxesCombined/>学情分析</button>
              <button className="study-item" aria-label="设置与存档" onClick={()=>go(props.openSettings)}><Settings/>设置</button>
              </nav>}
              <hr/>
              <nav aria-label="训练模式">{tabs.map(({id,label,icon:Icon})=>
                <button key={id} data-testid={home&&id==='dashboard'?'mode-dashboard':undefined} className="study-item" aria-current={mode===id?'page':undefined} onClick={()=>go(()=>changeMode(id))}><Icon/>{label}</button>)}</nav>
              <hr/>
            </>}
            <p className="drawer-caption">切换科目</p>
            {(['math','eng'] as const).map(s=><button className="study-item" data-testid={'subject-switch-'+s} key={s} aria-pressed={subject===s}
              onClick={()=>go(()=>{if(s!==subject)changeSubject(s)})}>{labels[s]}{subject===s&&<Check/>}</button>)}
            {drawer&&<>
              <hr/><button className="study-item" onClick={()=>go(props.openRecords)}><History/>做题记录</button>
            </>}
          </OverlayFocus>
        </div>
    </div>
  </>
}
