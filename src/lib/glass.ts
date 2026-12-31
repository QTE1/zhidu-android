// A device preference only. It must not take part in ownership or cloud merges.
const pref='ui.zhidu.lowerTransparency'
const finishKey='ui.zhidu.glass.v2'
export const wallpaperNames={palace:'颐和园',dahlia:'大丽花',stars:'夜空',lights:'柔光',classic:'GPT 简洁',lake:'湖畔',coast:'海岸',catalina:'山海',mojave:'沙丘'}
export const scenic=['lake','coast','catalina','mojave'] as const
export const isScenic=(wall:string)=>scenic.some(v=>v===wall)
export const hasPhoto=(wall:string)=>wall!=='lights'&&wall!=='classic'
export type Wallpaper=keyof typeof wallpaperNames
export type Finish={wall:Wallpaper,alpha:number,blur:number,refract:boolean}
// Default appearance: 经典 · GPT 简洁 (solid light background, monochrome controls).
// Devices that already saved ui.zhidu.glass.v2 keep their own choice.
export const defaultWall:Wallpaper='classic'
export const originalFinish:Finish={wall:defaultWall,alpha:13,blur:7,refract:true}
export function readFinish():Finish{
  try{
    const saved=JSON.parse(localStorage.getItem(finishKey)||'{}')
    const value=(n:unknown,min:number,max:number,fallback:number)=>
      typeof n==='number'&&Number.isInteger(n)&&n>=min&&n<=max?n:fallback
    return {
      wall:typeof saved.wall==='string'&&Object.hasOwn(wallpaperNames,saved.wall)?saved.wall:defaultWall,
      alpha:value(saved.alpha,3,36,13),blur:value(saved.blur,0,26,7),
      refract:saved.refract!==false,
    }
  }catch{return originalFinish}
}
export function applyFinish(finish:Finish,save=true){
  const root=document.documentElement
  if(root.dataset.wall!==finish.wall){
    root.dataset.wall=finish.wall
    if(save&&!matchMedia('(prefers-reduced-motion: reduce)').matches)document.querySelector('.ambient-glass-bg')?.animate?.([{opacity:.48},{opacity:1}],{duration:390,easing:'ease-out'})
  }
  root.toggleAttribute('data-flat-glass',!finish.refract)
  root.style.setProperty('--wall-a',String(finish.alpha/100))
  root.style.setProperty('--wall-blur',finish.blur+'px')
  syncPhoto()
  if(save)try{localStorage.setItem(finishKey,JSON.stringify(finish))}catch{/* session only */}
}
export function lowerTransparency(){
 try{return localStorage.getItem(pref)==='1'}catch{return false}
}
export function setLowerTransparency(on:boolean){
 document.documentElement.toggleAttribute('data-opaque',on)
 syncPhoto()
 try{localStorage.setItem(pref,on?'1':'0')}catch{/* keep the current session usable */}
}
function syncPhoto(){
 const html=document.documentElement
 html.toggleAttribute('data-surface',isScenic(html.dataset.wall||''))
 html.toggleAttribute('data-photo',hasPhoto(html.dataset.wall||'')&&!html.hasAttribute('data-opaque')&&
   !matchMedia('(prefers-reduced-transparency: reduce)').matches)
}

const surfaces='.study-top,.study-routes>button,.study-chips,.study-composer,.home-plan .phase-link,.home-wordpack-card,.chat-write,.study-picker,.study-drawer,.study-results,.tool-menu,.glass-sheet,.z-sheet,.coach-screen>header,.daily-share-dialog,[data-testid=note-editor-modal],[data-testid=routine-overview-modal]'
export function installGlass(){
 const html=document.documentElement
 html.toggleAttribute('data-opaque',lowerTransparency())
 applyFinish(readFinish(),false)
 matchMedia('(prefers-reduced-transparency: reduce)').addEventListener('change',syncPhoto)
 const shadeHeader=()=>html.toggleAttribute('data-scrolled',window.scrollY>3)
 shadeHeader()
 window.addEventListener('scroll',shadeHeader,{passive:true})
 const motion=matchMedia('(prefers-reduced-motion: reduce)')
 const memory=(navigator as Navigator&{deviceMemory?:number}).deviceMemory
 html.toggleAttribute('data-low-gpu',(navigator.hardwareConcurrency||8)<=4||(memory??8)<=4)
 let active:HTMLElement|null=null,frame=0,x=0,y=0
 const reset=()=>{
   if(frame)cancelAnimationFrame(frame)
   frame=0
   active?.style.removeProperty('--mx')
   active?.style.removeProperty('--my')
   active=null
 }
 const move=(event:PointerEvent)=>{
   if(!event.isPrimary||motion.matches||html.hasAttribute('data-opaque'))return
   const el=(event.target as Element|null)?.closest<HTMLElement>(surfaces)??null
   if(el!==active){reset();active=el}
   if(!el)return
   x=event.clientX;y=event.clientY
   if(!frame)frame=requestAnimationFrame(()=>{
     frame=0
     const box=el.getBoundingClientRect()
     if(box.width&&box.height){
       el.style.setProperty('--mx',((x-box.left)/box.width*100).toFixed(1)+'%')
       el.style.setProperty('--my',((y-box.top)/box.height*100).toFixed(1)+'%')
     }
   })
 }
 for(const type of ['pointerdown','pointermove'] as const)document.addEventListener(type,move,{passive:true,capture:true})
 for(const type of ['pointerup','pointercancel','pointerleave'] as const)document.addEventListener(type,reset,{passive:true})
 motion.addEventListener('change',reset)
}
