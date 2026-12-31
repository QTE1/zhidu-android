import {useEffect,useRef} from 'react'
import {Mic,Square,X,Loader2} from 'lucide-react'
import './voice-pill.css'

/** State animation only. The original voice gesture owns microphone capture. */
export function VoicePill({stage,seconds,cancelling}:{stage:string;seconds:number;cancelling:boolean}){
 const canvas=useRef<HTMLCanvasElement>(null)
 const current=cancelling?'cancel':stage
 const idle=current==='idle'
 useEffect(()=>{
  if(idle)return
  const c=canvas.current,ctx=c?.getContext('2d')
  if(!c||!ctx)return
  const reduce=matchMedia('(prefers-reduced-motion: reduce)')
  let timer=0
  function draw(){
   if(!ctx||!c)return
   const t=reduce.matches?0:performance.now()/210
   ctx.clearRect(0,0,c.width,c.height)
   ctx.lineCap='round';ctx.lineWidth=5;ctx.strokeStyle='#fff'
   for(let i=0;i<26;i++){
    const energy=.34+.24*Math.sin(i*.54+t)+.18*Math.sin(i*.25-t*1.7)+.18*Math.cos(i*2-t)
    const h=current==='cancel'?3:2+Math.abs(energy)*23*Math.sin((i+1)*Math.PI/27)
    ctx.globalAlpha=.36+.64*Math.sin((i+1)*Math.PI/27)
    ctx.beginPath();ctx.moveTo(i*8+5,28-h);ctx.lineTo(i*8+5,28+h);ctx.stroke()
   }
  }
  const start=()=>{clearInterval(timer);draw();if(!reduce.matches)timer=window.setInterval(draw,40)}
  start();reduce.addEventListener('change',start)
  return ()=>{clearInterval(timer);reduce.removeEventListener('change',start)}
 },[current,idle])
 return <span className="zd-voice-pill" aria-hidden="true" data-stage={current}>
  <canvas ref={canvas} width={210} height={56}/>
  <b>{cancelling?'取消':stage==='transcribing'?'识别中':Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')}</b>
  <i>{idle?<Mic/>:cancelling?<X/>:stage==='transcribing'||stage==='starting'?<Loader2 className="animate-spin"/>:<Square fill="currentColor"/>}</i>
 </span>
}
