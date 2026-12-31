import {useLayoutEffect, useRef, type ReactNode, type PointerEvent} from 'react'

// The four tools keep their existing flex widths and scroll behavior. Only
// the painted lens moves. Its bounds follow the actual button, even after
// changing subjects, resizing, or receiving a longer reply-status label.
function select(el:HTMLDivElement, index:number){
  const target=el.querySelectorAll('button')[index]
  if(!target)return
  el.dataset.index=String(index)
  el.querySelectorAll('button').forEach((button,i)=>button.toggleAttribute('data-active',i===index))
  el.style.setProperty('--lens-x',target.offsetLeft+'px')
  el.style.setProperty('--lens-w',target.offsetWidth+'px')
  el.style.setProperty('--lens-h',target.offsetHeight+'px')
}
function cursor(e:PointerEvent<HTMLDivElement>){
  const el=e.currentTarget
  return e.clientX-el.getBoundingClientRect().left+el.scrollLeft
}
function nearest(el:HTMLDivElement,x:number){
  let index=0, distance=Infinity
  el.querySelectorAll('button').forEach((button,i)=>{
    const d=Math.abs(x-button.offsetLeft-button.offsetWidth/2)
    if(d<distance){index=i;distance=d}
  })
  return index
}

export function GlassRail({children}:{children:ReactNode}){
  const rail=useRef<HTMLDivElement>(null)
  const gesture=useRef<{id:number;x:number;y:number;drag:boolean;prior:number}|null>(null)
  const suppressClick=useRef(false)
  useLayoutEffect(()=>{
    const el=rail.current!
    function align(){
      if(!gesture.current?.drag)select(el,Number(el.dataset.index||0))
      el.toggleAttribute('data-scrollable',el.scrollWidth>el.clientWidth+1)
    }
    align()
    const observer=new ResizeObserver(align)
    observer.observe(el)
    el.querySelectorAll('button').forEach(b=>observer.observe(b))
    return ()=>observer.disconnect()
  },[])

  function end(e:PointerEvent<HTMLDivElement>,cancel=false){
    const g=gesture.current
    if(!g||g.id!==e.pointerId)return
    gesture.current=null
    if(!g.drag)return
    const el=e.currentTarget
    const index=cancel?g.prior:nearest(el,cursor(e))
    el.removeAttribute('data-dragging')
    select(el,index)
    if(cancel)return
    suppressClick.current=true
    el.querySelectorAll('button')[index]?.click()
  }
  return <div ref={rail} className="study-chips" role="group" aria-label="学习快捷工具"
    onPointerDown={e=>{
      if(!e.isPrimary||e.button!==0)return
      suppressClick.current=false
      const el=e.currentTarget
      // On overflowing rails, swiping outside the lens still scrolls natively.
      if(e.pointerType==='touch'&&el.hasAttribute('data-scrollable')&&
         nearest(el,cursor(e))!==Number(el.dataset.index))return
      gesture.current={id:e.pointerId,x:e.clientX,y:e.clientY,drag:false,prior:Number(el.dataset.index||0)}
    }}
    onPointerMove={e=>{
      const g=gesture.current
      if(!g||g.id!==e.pointerId)return
      const el=e.currentTarget
      if(!g.drag){
        if(Math.abs(e.clientX-g.x)<7)return
        if(Math.abs(e.clientY-g.y)>Math.abs(e.clientX-g.x)){gesture.current=null;return}
        g.drag=true
        el.setPointerCapture(e.pointerId)
        el.setAttribute('data-dragging','')
      }
      const x=cursor(e)
      const over=nearest(el,x)
      const width=el.querySelectorAll('button')[over].offsetWidth
      if(document.documentElement.hasAttribute('data-surface'))el.querySelectorAll('button').forEach((button,i)=>button.toggleAttribute('data-active',i===over))
      el.style.setProperty('--lens-w',width+'px')
      el.style.setProperty('--lens-x',Math.max(0,Math.min(el.scrollWidth-width,x-width/2))+'px')
    }}
    onPointerUp={e=>end(e)}
    onPointerCancel={e=>end(e,true)}
    onLostPointerCapture={e=>{if(e.currentTarget===e.target)end(e,true)}}
    onPointerLeave={()=>{if(!gesture.current?.drag)gesture.current=null}}
    onClickCapture={e=>{
      if(e.detail>0&&suppressClick.current){e.preventDefault();e.stopPropagation();return}
      const button=(e.target as Element).closest('button')
      if(button)select(e.currentTarget,Array.from(e.currentTarget.querySelectorAll('button')).indexOf(button))
    }}
    onFocus={e=>{
      const i=Array.from(e.currentTarget.querySelectorAll('button')).findIndex(button=>button.isSameNode(e.target))
      if(i>=0)select(e.currentTarget,i)
    }}>
    {children}
  </div>
}
