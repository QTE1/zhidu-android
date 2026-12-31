// Real Tutor on isolated touch devices. All microphone, key and model calls use fixtures.
import {chromium,expect} from '@playwright/test'
import {createServer} from 'vite'
import tailwindcss from '@tailwindcss/vite'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtemp,rm} from 'node:fs/promises'

const cacheDir=await mkdtemp(join(tmpdir(),'zhidu-pill-'))
const prefix=process.env.ZHIDU_PILL_SRC||'/src'
const html=`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div>
<script type="module">
import React from 'react'
import {createRoot} from 'react-dom/client'
import {Tutor} from '${prefix}/components/Tutor.tsx'
import {defaults} from '${prefix}/lib/coach.ts'
import '${prefix}/index.css'
import '${prefix}/harbor.css'
import '${prefix}/study.css'
import '${prefix}/components/coach.css'
import '${prefix}/mobile.css'
import '${prefix}/navigation.css'
import '${prefix}/glass.css'
import '${prefix}/photoGlass.css'
const settings={...defaults,api:'https://example.invalid/v1',model:'fixture'}
createRoot(document.getElementById('root')).render(React.createElement('section',{className:'coach-screen','data-page':'teacher'},React.createElement('div',{className:'coach-body'},React.createElement(Tutor,{settings,change(){},summary:'',subject:'math'}))))
</script>`
const server=await createServer({configFile:false,cacheDir,logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false,watch:null},
 optimizeDeps:{entries:[prefix.slice(1)+'/components/Tutor.tsx'],include:['react','react-dom/client']},
 plugins:[tailwindcss(),{name:'pill-fixture',configureServer(vite){vite.middlewares.use('/pill-test',async(_req,res)=>{
   res.setHeader('Content-Type','text/html')
   res.end(await vite.transformIndexHtml('/pill-test.html',html))
 })}}]})
let browser
try{
 await server.listen()
 const url=server.resolvedUrls.local[0]
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH})
 const page=await browser.newPage({viewport:{width:393,height:873},isMobile:true,hasTouch:true,locale:'zh-CN'})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort())
 await page.addInitScript(()=>{
   window.probe={started:0,canceled:0,sent:0,captured:0}
   const stub={hasKey:async()=>({saved:true}),addListener:async()=>({remove:async()=>{}}),
     recordStart:async()=>{window.probe.started++;return {started:true}},
     recordCancel:async()=>{window.probe.canceled++},
     recordStop:async()=>({ms:window.short?150:1700,bytes:4000,wav:'mock'}),
     transcribe:async()=>{window.probe.captured++;return new Promise(r=>window.finish=()=>r({text:'我在复习积分'}))},
     request:async()=>{window.probe.sent++;return {status:200,body:JSON.stringify({choices:[{message:{content:'测试回答'}}]})}}}
   window.CapacitorPlatforms={currentPlatform:{getPlatform:()=>'android',registerPlugin:()=>stub}}
 })
 const mic=page.getByTestId('tutor-voice-btn'),status=page.getByTestId('tutor-voice-status')
 const capsule=mic.locator('.zd-voice-pill')
 const cdp=await page.context().newCDPSession(page)
 const touch=(type,p)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:p?[p]:[]})
 const down=async()=>{
   await mic.scrollIntoViewIfNeeded()
   const box=await mic.boundingBox(),p={x:box.x+box.width/2,y:box.y+box.height/2}
   await touch('touchStart',p)
   await expect(status).toContainText('正在录音')
   return p
 }
 const shot=async label=>{if(process.env.ZHIDU_SHOTS)await page.screenshot({path:join(process.env.ZHIDU_SHOTS,label+'.png')})}
 await page.goto(url+'pill-test')
 await expect(page.getByRole('button',{name:'fixture',exact:true})).toBeVisible()
 await page.waitForLoadState('networkidle')
 for(const [width,height,theme] of [[393,873,'photo'],[320,568,'light'],[360,800,'dark'],[844,390,'light']]){
   await page.setViewportSize({width,height})
   await page.evaluate(theme=>{
     const root=document.documentElement
     root.dataset.theme=theme==='dark'?'dark':'light'
     root.toggleAttribute('data-photo',theme==='photo')
     root.dataset.wall='palace'
   },theme)
   const point=await down()
   await shot('start-'+width)
   await expect(capsule).toHaveAttribute('data-stage','recording',{timeout:1800})
   await expect.poll(async()=>(await capsule.boundingBox()).width).toBeGreaterThan(130)
   await expect(capsule).toHaveAttribute('aria-hidden','true')
   const wave=()=>capsule.locator('canvas').evaluate(el=>el.toDataURL())
   const first=await wave()
   await expect.poll(wave).not.toEqual(first)
   await expect(capsule).toContainText('0:01')
   const fits=await mic.evaluate(el=>{
      const pill=el.querySelector('.zd-voice-pill').getBoundingClientRect(),form=el.closest('form')
      const attach=form.querySelector('.attach-toggle').getBoundingClientRect(),send=form.querySelector('button[type=submit]').getBoundingClientRect()
      return pill.left>=attach.right&&pill.right<=send.left&&pill.top>=0&&pill.bottom<=innerHeight
   })
   expect(fits).toBe(true)
   await shot('wave-'+width)
   await touch('touchMove',{...point,y:point.y-76})
   await expect(capsule).toHaveAttribute('data-stage','cancel')
   await expect(status).toContainText('松开取消')
   await touch('touchMove',point)
   await expect(capsule).toHaveAttribute('data-stage','recording')
   await touch('touchMove',{...point,y:point.y-76})
   await touch('touchEnd')
   await expect(status).toHaveCount(0)
   await expect(capsule).toHaveAttribute('data-stage','idle')
   console.log('PASS',width,theme,'clock, moving wave, fit, cancel and recover')
 }
 expect(await page.evaluate(()=>window.probe)).toEqual({started:4,canceled:4,sent:0,captured:0})
 await page.emulateMedia({reducedMotion:'reduce'})
 await page.setViewportSize({width:360,height:800})
 await page.evaluate(()=>{window.short=true})
 await down();await touch('touchEnd')
 await expect(status).toContainText('录音时间太短')
 expect(await page.evaluate(()=>window.probe.captured)).toBe(0)
 await page.evaluate(()=>{window.short=false})
 await down()
 await expect(capsule).toHaveCSS('transition-duration','0s')
 const staticWave=await capsule.locator('canvas').evaluate(async el=>{
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
   const data=el.toDataURL()
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
   return el.toDataURL()===data
 })
 expect(staticWave).toBe(true)
 await touch('touchEnd')
 await expect(capsule).toHaveAttribute('data-stage','transcribing')
 await page.evaluate(()=>window.finish())
 await expect(page.locator('.turn.user')).toHaveCount(1)
 await expect.poll(()=>page.evaluate(()=>window.probe.sent)).toBe(1)
 await expect(capsule).toHaveAttribute('data-stage','idle')
 expect(await page.evaluate(()=>window.probe)).toEqual({started:6,canceled:4,sent:1,captured:1})
 expect(errors).toEqual([])
 console.log('PASS short input, static reduced motion, pending transcript, single send')
}finally{await browser?.close();await server.close();await rm(cacheDir,{recursive:true,force:true})}
