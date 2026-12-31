import {useLayoutEffect,useRef} from 'react'
import {Check} from 'lucide-react'

/** A persistent glider follows the active step. Animate just the body
 * siblings, never remount an answer component for a transition. */
export function StudyStepper({step,jump}:{step:number;jump:(index:number)=>void}){
 const last=useRef(step)
 const nav=useRef<HTMLElement>(null)
 useLayoutEffect(()=>{
  const el=nav.current
  if(!el||last.current===step)return
  const direction=step>last.current?1:-1
  last.current=step
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
  const anim=[...el.parentElement!.children].filter(n=>n!==el).map(n=>n.animate?.(
   [{opacity:.16,transform:'translateX('+direction*17+'px)'},{opacity:1,transform:'none'}],
   {duration:320,easing:'cubic-bezier(.22,1,.36,1)'}))
  return ()=>anim.forEach(a=>a?.cancel())
 },[step])
 return <nav ref={nav} className="study-stepper" aria-label="专项练习步骤">
  <i aria-hidden="true" style={{transform:'translateX('+step*100+'%)'}}/>
  {['选专项','选考点','练题'].map((label,n)=>
   <button type="button" key={label} disabled={n>=step} onClick={()=>jump(n)} aria-current={n===step?'step':undefined}>
    <span>{step>n?<Check size={13}/>:n+1}</span>{label}
   </button>)}
 </nav>
}
