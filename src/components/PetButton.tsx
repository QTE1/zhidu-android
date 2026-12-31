import {useEffect,useRef,useState} from 'react'
import {HedgehogAvatar,type PetMood} from './StudyTools/DeskPet'
export function PetButton({onClick,mood='idle'}:{onClick:()=>void;mood?:PetMood}){
 const ref=useRef<HTMLButtonElement>(null)
 const [blink,setBlink]=useState(false)
 useEffect(()=>{
   const node=ref.current
   if(!node||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return
   let timeout=0
   const timer=setInterval(()=>{setBlink(true);timeout=window.setTimeout(()=>setBlink(false),130)},4100)
   const look=(ev:PointerEvent)=>{
     const box=node.getBoundingClientRect()
     node.style.setProperty('--look-x',Math.tanh((ev.clientX-box.left-box.width/2)/130)*1.55+'px')
     node.style.setProperty('--look-y',Math.tanh((ev.clientY-box.top-box.height/2)/170)*1.45+'px')
   }
   window.addEventListener('pointermove',look,{passive:true})
   window.addEventListener('pointerdown',look,{passive:true})
   return ()=>{clearInterval(timer);clearTimeout(timeout);window.removeEventListener('pointermove',look);window.removeEventListener('pointerdown',look)}
 },[])
 return <button className="pet-dot" type="button" aria-label="和渡渡对话" ref={ref} onClick={onClick}>
  <HedgehogAvatar blinking={blink} mood={blink&&mood==='focus'?'idle':mood}/>
 </button>
}
