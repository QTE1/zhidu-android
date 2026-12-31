// Run against the source tree, without building dist or connecting real accounts.
import {chromium,expect} from '@playwright/test'
import {createServer} from 'vite'
import tailwindcss from '@tailwindcss/vite'
import {join} from 'node:path'
import {mkdir} from 'node:fs/promises'

const out=process.env.ZHIDU_SHOTS || 'test-results/simulation-sources'
const priority='未掌握优先/',scroll='切题滚动/'
for(const folder of [priority,scroll])await mkdir(join(out,folder),{recursive:true})
const server=await createServer({logLevel:'error',configFile:false,plugins:[tailwindcss()],optimizeDeps:{noDiscovery:true,include:['react','react-dom/client','react-dom','react/jsx-runtime','react/jsx-dev-runtime','@capacitor/app','@capacitor/core','@supabase/auth-js','canvas-confetti','framer-motion','katex','lucide-react']},cacheDir:join(out,'vite-source'),server:{host:'127.0.0.1',port:0,watch:null,hmr:false}})
let browser
try{
 await server.listen()
 const base=server.resolvedUrls.local[0]
 console.log('Source server ready')
 browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,headless:true})
 const compact=process.argv.includes('--compact')
 const viewport=compact?{width:320,height:568}:{width:390,height:844}
 const p=await browser.newPage({viewport,deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'zh-CN',reducedMotion:compact?'no-preference':'reduce'})
 p.setDefaultTimeout(15000)
 const errors=[]
 p.on('pageerror',e=>{errors.push(e.message); console.error(e.message)})
 await p.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort())
 await p.routeWebSocket('**/*',ws=>ws.close())
 await p.addInitScript(()=>{
  localStorage.setItem('zhidu.welcome.v1','1')
  localStorage.setItem('zhidu.backupTipSeen',String(Date.now()))
  localStorage.setItem('zhidu.updates.off','1')
  localStorage.setItem('zhidu.coach.2',JSON.stringify({api:'https://example.invalid/v1',model:'test'}))
  const mock={hasKey:async()=>({saved:true}),keys:async()=>({urls:[]}),exportKeys:async()=>({keys:{}}),accountSession:async()=>({}),addListener:async()=>({remove:async()=>{}}),speak:async()=>{},stopListening:async()=>{},stopHttp:async()=>{},stopSpeakCloud:async()=>{},ttsAbort:async()=>{},request:async()=>({status:503}),stop:async()=>{},update:async()=>{},show:async()=>{},hide:async()=>{},getInfo:async()=>({version:'3.22.0'}),callStop:async()=>{}}
  window.CapacitorPlatforms={currentPlatform:{getPlatform:()=>'android',registerPlugin:()=>mock}}
 })
 p.on('requestfailed',r=>{if(r.url().startsWith(base))console.log('Request failed',r.url().slice(0,120))})
 const sync=()=>p.evaluate(async()=>{await document.fonts.ready;
  await Promise.allSettled(document.getAnimations().filter(a=>Number(a.effect?.getComputedTiming().endTime)<700).map(a=>a.finished))
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r))))})
 const shot=async(name,el=p)=>{
  await sync()
  await el.screenshot({path:join(out,name+'.png'),animations:'disabled'})
  expect(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true)
 }
 const test=id=>p.getByTestId(id)
 const button=name=>p.getByRole('button',{name,exact:true}).first()
 const noZero=async el=>expect(await el.innerText()).not.toMatch(/(^|[^\d])0\s*年/)
 const top=test('blast-question-top')
 const checkTop=async label=>{
   await sync()
   const r=await top.evaluate(el=>({y:el.getBoundingClientRect().top,header:document.querySelector('.study-top')?.getBoundingClientRect().bottom||0,h:innerHeight,scroll:scrollY}))
   console.log(label,r)
   expect(r.y).toBeGreaterThanOrEqual(r.header-1)
   if(label!=='first')expect(r.y).toBeLessThanOrEqual(r.header+16)
   else expect(r.y).toBeLessThan(r.h*.5)
 }
 console.log('opening app')
 await p.goto(base,{waitUntil:'domcontentloaded',timeout:90000})
 console.log('Page loaded')
 await test('daily-toggle').waitFor({timeout:60000})
 await expect(p.locator('html')).toHaveAttribute('data-wall','classic')
 await shot('默认首页')
 await p.locator('.study-subject').click()
 await test('subject-switch-eng').click()
 await test('home-wordpack-entry').waitFor()
 await test('mode-blast').click()
 const card=test('blast-module-eng_banked')
 await expect(card).toContainText('6 组 / 30 空')
 await expect(card).toContainText('10 组 / 50 空')
 await expect(test('blast-module-eng_writing')).toContainText('17 篇')
 await card.evaluate(el=>el.scrollIntoView({block:'center'}))
 await shot(priority+'专项列表-十选五真题模拟拆分',card)
 await card.click()
 await expect(test('blast-topic-banked_cloze')).toContainText(/未掌握\s*80\s*\/\s*80/)
 await shot(priority+'专项考点-未掌握计数')
 await test('blast-tier-all').click()
 await top.waitFor()
 const toggle=p.getByRole('button',{name:/^筛选/}).first()
 await expect(toggle).toHaveAttribute('aria-expanded','false')
 await expect(p.getByRole('button',{name:'仅看未掌握'})).toBeHidden()
 await checkTop('first')
 await shot(scroll+'手机练题-首屏题干可见')
 await p.evaluate(()=>scrollTo(0,0))
 await sync()
 await toggle.click()
 await expect(button('仅看未掌握')).toHaveAttribute('aria-pressed','true')
 await p.evaluate(()=>scrollTo(0,0))
 await shot(priority+'专项练题-仅看未掌握默认开启')
 await button('年份筛选').click()
 const options=p.getByRole('listbox')
 await expect(options).toBeVisible()
 await noZero(options)
 await expect(options.getByRole('option')).toHaveCount(8)
 await shot(priority+'年份筛选')
 await options.getByRole('option',{name:'原创模拟',exact:true}).click()
 await p.evaluate(()=>scrollTo(0,0))
 await sync()
 await toggle.click()
 await expect(top.locator('.simulation-badge')).toContainText('原创模拟 · 非历年真题')
 await expect(top.locator('.simulation-badge')).toHaveCSS('color','rgb(102, 49, 175)')
 await expect(top).toContainText(/原创模拟\s*·\s*短文原文/)
 await noZero(top)
 await shot(priority+'原创模拟题-徽标题头',top)
 const prev=await top.innerText()
 await p.evaluate(()=>scrollTo(0,document.body.scrollHeight))
 await sync()
 await shot(scroll+'底部-下一题可点击')
 await button('下一题').tap()
 await expect.poll(()=>top.innerText()).not.toBe(prev)
 await noZero(top)
 await shot(scroll+'切题后-题干回到顶部')
 await checkTop('next')
 await p.evaluate(()=>scrollTo(0,document.body.scrollHeight))
 await button('上一题').tap()
 await expect.poll(()=>top.innerText()).toBe(prev)
 await checkTop('previous')
 await button('问这题').click()
 await button('转到老师对话').click()
 const teacher=p.locator('.coach-screen[data-page=teacher]')
 await expect(teacher).toContainText('原创模拟')
 await noZero(teacher)
 await shot(priority+'问老师-模拟题')
 await teacher.locator('.phone-button').click()
 await expect(test('voice-call-title')).toContainText('原创模拟')
 await noZero(p.locator('.voice-room'))
 await shot(priority+'通话-模拟题')
 expect(errors).toEqual([])
 console.log('PASS source app, 6+10 groups, unmastered filter, switch both ways, question, passage, teacher and voice labels')
}catch(e){
 const p=browser?.contexts()[0]?.pages()[0]
 if(p){console.log((await p.locator('body').innerText()).slice(0,300));await p.screenshot({path:join(out,'diagnostic.png'),scale:'css'})}
 throw e
}finally{await browser?.close();await server.close()}
