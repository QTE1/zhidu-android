import {chromium,expect} from '@playwright/test'
import {createServer} from 'vite'
import tailwindcss from '@tailwindcss/vite'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const cacheDir=await mkdtemp(join(tmpdir(),'zhidu-dock-'))
const html=`<!doctype html><html data-theme="light" lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><body><div id="root"></div><script type="module">
import React from 'react'
import {createRoot} from 'react-dom/client'
import {VoiceRoom} from '/src/components/VoiceRoom.tsx'
import {Dashboard} from '/src/components/Dashboard.tsx'
import {defaults} from '/src/lib/coach.ts'
import {createDefaultAppState} from '/src/lib/storage.ts'
import '/src/index.css'
import '/src/study.css'
import '/src/components/assistant.css'
import '/src/components/coach.css'
import '/src/mobile.css'
import '/src/navigation.css'
const e=React.createElement,noop=()=>{}
function App(){
 const [closed,finish]=React.useState(false)
 return e(React.Fragment,null,
  e(Dashboard,{subject:'math',onSubjectChange:noop,questions:[],progressMap:{},combo:0,xp:0,killPoolCount:0,vocabCount:0,savedTipsCount:0,onLaunchMode:noop,onTool:noop}),
  closed?null:e(VoiceRoom,{sub:'math',name:'渡渡',bank:[],state:createDefaultAppState(),summary:'',p:{...defaults,api:'https://relay.example/v1',model:'sample'},patch:noop,fold:noop,close:()=>finish(true)}))
}
createRoot(document.getElementById('root')).render(e(App))
</script></body></html>`

const server=await createServer({configFile:false,cacheDir,logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false,watch:null},
 optimizeDeps:{entries:['src/components/VoiceRoom.tsx','src/components/Dashboard.tsx'],include:['react','react-dom/client']},
 plugins:[tailwindcss(),{name:'dock-harness',configureServer(v){v.middlewares.use('/dock',async(_,res)=>{res.setHeader('Content-Type','text/html');res.end(await v.transformIndexHtml('/dock.html',html))})}}]})
let b
try{
 await server.listen()
 const url=server.resolvedUrls.local[0]
 b=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH})
 const p=await b.newPage({viewport:{width:360,height:800},hasTouch:true,isMobile:true})
 p.setDefaultTimeout(8500)
 const errs=[]
 p.on('pageerror',e=>errs.push(e.message))
 await p.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort())
 await p.addInitScript(()=>{
  const events=new Map()
  window.emit=(k,v)=>events.get(k)?.forEach(fn=>fn(v))
  const service={
    hasKey:async()=>({saved:true}),
    addListener:async(k,fn)=>{if(!events.has(k))events.set(k,new Set());const set=events.get(k);set.add(fn);return {remove:async()=>set.delete(fn)}},
    recordStart:async({id})=>{window.capture=id;return {started:true}},
    ttsAbort:async()=>{},stopHttp:async()=>{},stopSpeakCloud:async()=>{},speak:async()=>{},
    stop:async()=>{},callStop:async()=>{},
    speakHttp:async({id})=>{window.tid=id;return {started:true}},
    stream:async({id})=>{
     const words='在呢，怎么了？\n今天想接着练点什么，还是想再看看这道题？我们从这个式子开始讲。'+String.raw`$\\frac{1}{x^2+1}$`+'继续练习，给我看一下你刚才写的思路。'
     window.emit('streamChunk',{id,data:'data: '+JSON.stringify({choices:[{delta:{content:words}}]})+'\n\n'})
     window.emit('streamEnd',{id,status:200})
     return {status:200}
    }
  }
  window.CapacitorPlatforms={currentPlatform:{getPlatform:()=> 'android',registerPlugin:()=>service}}
 })
 await p.goto(url+'dock')
 const button=name=>p.getByRole('button',{name,exact:true})
 await expect(p.locator('.voice-ready-tip')).toBeVisible()
 await button('接通').click()
 await p.waitForFunction(()=>window.capture)
 await p.evaluate(()=>window.emit('voiceHeard',{id:window.capture,text:'能帮我再讲一遍这一题吗'}))
 await p.waitForFunction(()=>window.tid)
 await button('收起通话').click()
 await p.waitForSelector('.live-expand small')
 const measure=()=>p.evaluate(()=>{
   const rect=e=>e.getBoundingClientRect()
   const dock=rect(document.querySelector('.live-dock')),input=rect(document.querySelector('.study-composer')),preview=document.querySelector('.live-expand small'),r=rect(preview)
   const controls=Array.from(document.querySelectorAll('.dock-row button')).map(rect)
   return {width:innerWidth,height:innerHeight,previewHeight:r.height,
    gap:Math.round(dock.top-input.bottom),fits:r.top>=dock.top&&r.bottom<=dock.bottom&&r.height<=24&&preview.scrollHeight<=preview.clientHeight+1,
    visible:controls.every((x,i)=>x.width>=35&&x.left>=0&&x.right<=innerWidth&&x.bottom<=innerHeight&&(!i||x.left>=controls[i-1].right-1)),
    page:document.documentElement.scrollWidth<=innerWidth+1}
 })
 const bad=[]
 for(const phase of ['talk','listen']){
   if(phase==='listen')await button('打断回答').click()
   for(const [width,height] of [[360,800],[320,568],[393,873],[412,915],[844,390],[768,1024],[1280,800]]){
    await p.setViewportSize({width,height})
    await p.evaluate((wide)=>{document.documentElement.style.fontSize=wide?'20px':'';document.documentElement.dataset.theme=wide?'dark':'light'},width===320||width===412)
    await p.waitForTimeout(180)
    const result=await measure()
    console.log(phase,JSON.stringify(result))
    if(result.gap<6||!result.fits||!result.visible||!result.page)bad.push({phase,...result})
    if(process.env.ZHIDU_SHOTS&&[360,320,844].includes(width))await p.screenshot({path:join(process.env.ZHIDU_SHOTS,'dock-'+phase+'-'+width+'.png')})
   }
 }
 await button('展开通话').click()
 await button('通话文字与记录').click()
 await expect(p.getByTestId('voice-text-sheet')).toContainText('继续练习')
 await button('挂断').click()
 await expect(p.locator('.live-dock')).toHaveCount(0)
 expect(errs).toEqual([])
 expect(bad).toEqual([])
 console.log('PASS long Chinese/math captions, talk/listen, 14 layouts, expand, transcript and hang-up')
}finally{await b?.close();await server.close();await rm(cacheDir,{recursive:true,force:true})}
