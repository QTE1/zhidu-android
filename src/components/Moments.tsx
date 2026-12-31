import {useEffect,useRef,useState} from 'react'
import {HedgehogAvatar} from './StudyTools/DeskPet'

export function Moments({streak,active}:{streak:number;active:boolean}){
 const before=useRef(streak)
 const [scene,show]=useState(0)
 useEffect(()=>{
   let n=0,then=0
   const touch=(e:MouseEvent)=>{
     const el=(e.target as Element)?.closest?.('.pet-sign,.home-plan h1')
     if(!el)return
     const t=Date.now()
     n=t-then>850?1:n+1;then=t
     if(n===4){show(el.matches('.pet-sign')?1:2);n=0}
   }
   document.addEventListener('click',touch)
   return ()=>document.removeEventListener('click',touch)
 },[])
 useEffect(()=>{
   if(active&&before.current!==streak&&streak>0&&streak%7===0)show(3)
   before.current=streak
 },[streak,active])
 useEffect(()=>{
   if(!scene)return
   const id=setTimeout(()=>show(0),5500)
   return ()=>clearTimeout(id)
 },[scene])
 if(!scene)return null
 return <button type="button" onClick={()=>show(0)} className={'night-post n'+scene} aria-label="收起">
   <svg viewBox="0 0 280 100" aria-hidden="true">
    <circle cx="235" cy="30" r="17" fill="#ffe8a1"/>
    <path d="M0 75 Q40 44 95 70 T188 67 T280 59 V100 H0" fill="#60d1bf" opacity=".35"/>
    <path d="M0 84 Q44 63 116 83 T280 78 V100 H0" fill="#82dec9" opacity=".68"/>
    {Array.from({length:18},(_,i)=><path key={i} transform={'translate('+(13+(i*47)%250)+' '+(8+(i*21)%53)+')'} d="M-3 0 Q0 0 0 -4 Q0 0 3 0 Q0 0 0 4 Q0 0 -3 0" fill="white" style={{animationDelay:-i*.3+'s'}}/>)}
    <g className="float-note"><path d="M98 63 L148 80 L193 48 L167 89 H118Z" fill="#fff3d5"/><path d="M151 80L110 61L158 48L193 48Z" fill="#ebbd83"/><g transform="translate(114 16)"><HedgehogAvatar blinking={false} mood={scene===1?'petted':'happy'}/></g></g>
   </svg>
   <strong>{['','好啦，刺都被你摸软了。','今天的小船，也往前走了一点。','七颗星星，换一次靠岸休息。'][scene]}</strong>
 </button>
}
