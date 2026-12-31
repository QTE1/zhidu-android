// Fresh Chromium contexts. No saved account, user data, external API or microphone.
import {chromium,expect} from '@playwright/test'
import {preview} from 'vite'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
const dir=process.env.ZHIDU_SHOTS||'test-results/glass'
await mkdir(dir,{recursive:true})
const mode=process.argv.includes('--before')?'before':'after'
const server=await preview({configFile:false,build:{outDir:process.env.ZHIDU_PREVIEW||'dist'},logLevel:'error',preview:{open:false,port:0,host:'127.0.0.1'}})
let browser
try{
 console.log('test server ready')
 const base=server.resolvedUrls.local[0]
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH})
 const page=await browser.newPage({viewport:{width:393,height:873},deviceScaleFactor:2,hasTouch:true,isMobile:true,locale:'zh-CN'})
 page.setDefaultTimeout(15000)
 const errors=[]
 page.on('pageerror',e=>{console.error(e.message);errors.push(e.message)})
 await page.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort())
 await page.addInitScript(()=>{
   localStorage.setItem('zhidu.welcome.v1','1')
   localStorage.setItem('zhidu.backupTipSeen',String(Date.now()))
   const bridge={hasKey:async()=>({saved:true}),keys:async()=>({urls:[]}),exportKeys:async()=>({keys:{}}),accountSession:async()=>({}),addListener:async()=>({remove:async()=>{}}),speak:async()=>{},stopListening:async()=>{},stopHttp:async()=>{},stopSpeakCloud:async()=>{},ttsAbort:async()=>{},request:async()=>({status:503}),stop:async()=>{}}
   window.CapacitorPlatforms={currentPlatform:{getPlatform:()=>'android',registerPlugin:()=>({
     ...bridge,update:async()=>{},show:async()=>{},hide:async()=>{},getInfo:async()=>({version:'3.20.0'}),
     recordStart:async()=>({started:true}),callStop:async()=>{}
   })}}
   localStorage.setItem('zhidu.coach.2',JSON.stringify({api:'https://example.invalid/v1',model:'test'}))
   Object.defineProperty(navigator,'hardwareConcurrency',{value:sessionStorage.getItem('qa-low')?2:8,configurable:true})
   Object.defineProperty(navigator,'deviceMemory',{value:8,configurable:true})
 })
 const shot=async name=>{
   await page.evaluate(()=>document.fonts.ready)
   await page.screenshot({path:join(dir,mode+'-'+name+'.png'),animations:'disabled',scale:'css'})
   if(['home','dark','dahlia','stars','appearance'].includes(name)||name.startsWith('call'))await page.screenshot({path:join(dir,mode+'-'+name+'-2x.png'),animations:'disabled'})
 }
 const frames=[[393,873],[320,568],[360,800],[412,915],[844,390],[1280,800]]
 const positions={}
 const record=async(key,selector)=>{
   positions[key]=await page.evaluate(selector=>[...document.querySelectorAll(selector)]
    .filter(e=>e.getClientRects().length&&e.getAttribute('aria-label')!=='降低透明度')
    .map(e=>{
      const r=e.getBoundingClientRect()
      return [e.getAttribute('data-testid')||e.getAttribute('aria-label')||e.textContent.trim().slice(0,16)||e.tagName,
        ...[r.x+scrollX,r.y+scrollY,r.width,r.height].map(x=>Math.round(x*10)/10)]
    }),selector)
 }
 const checkHome=async(sub)=>{
   await page.evaluate(()=>document.fonts.ready)
   for(const [width,height] of frames){
     await page.setViewportSize({width,height})
     await page.evaluate(()=>{window.scrollTo({top:0,behavior:'instant'});document.querySelector('.study-chips').scrollLeft=0})
     await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
     await record(sub+width,'.study-top button,.study-intro button,.study-intro h1,.study-chips button,.study-composer button,.study-composer textarea')
   }
   await page.setViewportSize({width:393,height:873})
 }
 const openPrefs=async()=>{
   await page.locator('.z-shortcuts').getByRole('button',{name:'设置',exact:true}).click()
   await page.locator('.settings-choice').filter({hasText:'外观与偏好'}).click()
   await expect(page.locator('.coach-screen[data-page=appearance]')).toBeVisible()
 }
 const home=async()=>{
   await page.goto(base,{waitUntil:'domcontentloaded'})
   await expect(page.getByTestId('daily-toggle')).toBeVisible({timeout:15000})
   await page.waitForLoadState('networkidle')
 }
 await page.goto(base,{timeout:60000,waitUntil:'domcontentloaded'})
 console.log('app loaded')
 await expect(page.getByTestId('mode-smart')).toBeVisible({timeout:20000})
 await page.waitForLoadState('networkidle')
 await expect(page.getByTestId('daily-toggle')).toBeVisible({timeout:15000})
 await page.locator('.study-routes button').last().evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)))
 if(mode==='after'){
   // 默认外观已改为「经典 · GPT 简洁」：无照片背景，环境玻璃层隐藏。
   await expect(page.locator('html')).toHaveAttribute('data-wall','classic')
   await expect.poll(()=>page.evaluate(()=>getComputedStyle(document.querySelector('.ambient-glass-bg')).display)).toBe('none')
   const routeIcons=await page.locator('.study-routes>button svg').evaluateAll(icons=>icons.map(svg=>svg.innerHTML))
   expect(routeIcons.length).toBe(11)
   expect(new Set(routeIcons).size).toBe(11)
 }
 await shot('home')
 console.log('home',await page.evaluate(()=>[...document.querySelectorAll('.study-top,.study-routes,.study-chips,.study-composer,.progress-actions')].map(x=>[x.className,Math.round(x.getBoundingClientRect().top),x.clientWidth,x.scrollWidth])))
 const theme=async dark=>page.evaluate(d=>{document.documentElement.dataset.theme=d?'dark':'light';document.documentElement.classList.toggle('dark',d)},dark)
 await theme(true);await shot('dark');await theme(false)
 await page.emulateMedia({reducedMotion:'reduce'})
 await checkHome('math')
 await page.locator('.study-subject').click()
 await page.getByTestId('subject-switch-eng').click()
 await expect(page.getByTestId('home-wordpack-entry')).toBeVisible()
 await page.waitForLoadState('networkidle')
 await checkHome('eng')
 await shot('english')
 await page.locator('.study-subject').click()
 await page.getByTestId('subject-switch-math').click()
 await expect(page.getByTestId('home-calc-entry')).toBeVisible()
 await openPrefs()
 await page.waitForLoadState('networkidle')
   await record('appearance','.coach-screen button:not(.wall-options button)')
 await page.getByRole('button',{name:'关闭学习面板'}).click()
 await expect(page.locator('.coach-screen')).toHaveCount(0)
 await page.getByTestId('open-more-menu').click()
 await expect(page.locator('.tool-menu')).toBeVisible()
 await page.waitForLoadState('networkidle')
 await record('tools','.tool-menu button')
 await page.getByRole('button',{name:'关闭工具'}).click()
 await expect(page.locator('.tool-menu')).toHaveCount(0)
 await writeFile(join(dir,mode+'-positions.json'),JSON.stringify(positions,null,2))
 if(mode==='after'){
   const prior=JSON.parse(await readFile(join(dir,'before-positions.json'),'utf8'))
   const diffs=Object.keys(prior).flatMap(k=>positions[k].map((row,i)=>JSON.stringify(row)===JSON.stringify(prior[k][i])?null:[k,i,prior[k][i],row]).filter(Boolean))
   console.log('positions compared',Object.values(positions).flat().length,'changes',diffs.length,JSON.stringify(diffs.slice(0,4)))
   if(diffs.length||Object.keys(prior).some(k=>positions[k].length!==prior[k].length))errors.push('Layout changed')
 }
 await home()
 await page.locator('.study-chips .coach-chip').click()
 await expect(page.locator('.companion .phone-button')).toBeVisible()
 await page.locator('.companion .phone-button').click()
 await expect(page.locator('.voice-ready-tip')).toBeVisible()
 await page.evaluate(()=>document.activeElement?.blur())
 await page.waitForLoadState('networkidle')
 await shot('call')
 const stats=await page.evaluate(()=>[...document.querySelectorAll('.voice-room,.voice-orb,.voice-topbar,.voice-controls button,.voice-state-action,.voice-ready-tip')].map(el=>{
    const {x,y,width,height}=el.getBoundingClientRect()
    const s=getComputedStyle(el)
    return [el.className,x,y,width,height,s.background,s.color,s.font,s.animation,s.backdropFilter]
 }))
 await writeFile(join(dir,mode+'-call.json'),JSON.stringify(stats,null,2))
 const callButton=name=>page.locator('.voice-room').getByRole('button',{name,exact:true})
 const callShot=async name=>{
   await page.mouse.move(5,200)
   await page.evaluate(()=>document.activeElement?.blur())
   await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
   await shot('call-'+name)
   if(mode==='before')return
   const files=await Promise.all(['before','after'].map(prefix=>readFile(join(dir,prefix+'-call-'+name+'-2x.png'))))
   console.log('call',name,'identical bytes',files[0].equals(files[1]))
   if(!files[0].equals(files[1]))errors.push('Call screenshot differs: '+name)
 }
 // Hold only the wall clock still to keep the elapsed-seconds label stable.
 await page.evaluate(()=>{const now=Date.now();Date.now=()=>now})
 await callButton('接通').click()
 await expect(page.locator('.voice-room')).toHaveAttribute('data-phase','listen')
 await callShot('listening')
 await callButton('静音').click()
 await expect(page.locator('.voice-room')).toHaveAttribute('data-muted','true')
 await callShot('muted')
 await callButton('通话文字与记录').click()
 await expect(page.getByTestId('voice-text-sheet')).toBeVisible()
 await callShot('transcript')
 await callButton('关闭文字面板').click()
 await expect(page.getByTestId('voice-text-sheet')).toHaveCount(0)
 await theme(true)
 await callShot('dark')
 await theme(false)
 await callButton('挂断').click()
 await expect(page.locator('.voice-room')).toHaveCount(0)
 if(mode==='after'){
   expect(stats).toEqual(JSON.parse(await readFile(join(dir,'before-call.json'),'utf8')))
   const a=await readFile(join(dir,'before-call.png')),b=await readFile(join(dir,'after-call.png'))
   console.log('call identical bytes',a.equals(b))
   if(!a.equals(b))errors.push('Call pixels differ from baseline')
   await home()
   // 默认外观是「经典 · GPT 简洁」；下面验证照片玻璃，先显式选回颐和园。
   await openPrefs()
   await page.locator('.wall-options').getByRole('button',{name:'颐和园',exact:true}).click()
   await home()
   const card=page.getByTestId('mode-smart'),rail=page.locator('.study-chips')
   const railFilter=()=>rail.evaluate(el=>getComputedStyle(el,'::after').backdropFilter)
   const css=(el,key)=>el.evaluate((node,key)=>getComputedStyle(node).getPropertyValue(key),key)
   expect(await css(page.locator('.ambient-glass-bg i').first(),'animation-name')).toBe('none')
   await page.emulateMedia({reducedMotion:'no-preference'})
   console.log('device',await page.evaluate(()=>[navigator.hardwareConcurrency,navigator.deviceMemory,document.documentElement.getAttributeNames(),getComputedStyle(document.documentElement).getPropertyValue('--lg-blur')]))
   console.log('card',await css(card,'backdrop-filter'),await css(card,'background-color'),await railFilter())
   await expect.poll(()=>css(card,'backdrop-filter')).toContain('url(')
   expect(await css(card,'backdrop-filter')).toContain('blur(2.5px)')
   const rect=await card.boundingBox()
   await page.mouse.move(rect.x+rect.width*.75,rect.y+rect.height*.5)
   await expect.poll(async()=>parseFloat(await css(card,'--mx'))).toBeGreaterThan(72)
   await page.mouse.down()
   await expect.poll(()=>css(card,'scale')).toBe('0.93')
   await page.mouse.move(2,rect.y)
   await page.mouse.up()
   await expect.poll(()=>css(card,'scale')).not.toBe('0.93')
   console.log('PASS motion preference and pointer highlight, press and release')
   await openPrefs()
   const toggle=page.getByRole('switch',{name:'降低透明度'})
   await expect(toggle).toBeVisible()
   const optics=page.getByRole('switch',{name:'边缘折射'})
   await expect(optics).toBeChecked()
   await shot('appearance')
   await optics.click()
   await expect.poll(()=>css(card,'backdrop-filter')).toContain('blur(14px)')
   await optics.click()
   await page.getByRole('slider',{name:'玻璃浓度'}).fill('21')
   await page.getByRole('slider',{name:'背景模糊'}).fill('12')
   for(const [label,value] of [['大丽花','dahlia'],['夜空','stars'],['柔光','lights'],['颐和园','palace']]){
     await page.locator('.wall-options').getByRole('button',{name:label,exact:true}).click()
     await home()
     await expect(page.locator('html')).toHaveAttribute('data-wall',value)
     if(value==='dahlia'){
       expect(await css(page.locator('html'),'--wall-blur')).toBe('12px')
       expect(await css(page.locator('html'),'--wall-a')).toBe('0.21')
       await openPrefs()
       await page.getByRole('slider',{name:'玻璃浓度'}).fill('13')
       await page.getByRole('slider',{name:'背景模糊'}).fill('7')
       await home()
     }
     if(value==='lights')await expect.poll(()=>css(card,'backdrop-filter')).toContain('blur(14px)')
     else await expect.poll(()=>css(card,'backdrop-filter')).toContain('url(')
     await shot(value)
     await openPrefs()
   }
   console.log('PASS wallpapers, local settings, adjustable refraction')
   await toggle.click()
   await expect(toggle).toHaveAttribute('aria-checked','true')
   await shot('settings')
   await home()
   expect(await css(card,'backdrop-filter')).toBe('none')
   expect(await railFilter()).toBe('none')
   await shot('opaque')
   await openPrefs()
   await toggle.click()
   await page.getByRole('button',{name:'切换为深色'}).click()
   await page.getByRole('button',{name:'关闭学习面板'}).click()
   await expect(page.locator('html')).toHaveAttribute('data-theme','dark')
   await expect(page.locator('.coach-screen')).toHaveCount(0)
   await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}))
   await shot('dark')
   console.log('PASS system settings and lower transparency persisted locally')
   await theme(false)
   const cdp=await page.context().newCDPSession(page)
   const touch=(type,p)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:p?[p]:[]})
   const position=async i=>{const r=await rail.locator('button').nth(i).boundingBox();return {x:r.x+r.width/2,y:r.y+r.height/2}}
   await page.evaluate(()=>{window.picks=[];document.querySelector('.study-chips').addEventListener('click',e=>window.picks.push(e.target.closest('button')?.innerText))})
   await touch('touchStart',await position(0))
   await touch('touchMove',await position(2))
   await expect(rail).toHaveAttribute('data-dragging','')
   await touch('touchCancel')
   await expect(rail).not.toHaveAttribute('data-dragging','')
   expect(await page.evaluate(()=>window.picks)).toEqual([])
   await touch('touchStart',await position(0))
   await touch('touchMove',await position(2))
   await expect(rail).toHaveAttribute('data-dragging','')
   await touch('touchMove',await position(1))
   await touch('touchEnd')
   const formula=page.getByTestId('formula-drawer')
   await expect(formula).toBeVisible()
   expect(await page.evaluate(()=>window.picks)).toEqual(['公式速查'])
   expect(await css(formula,'background-color')).toMatch(/^rgb\(/)
   await expect.poll(async()=>Math.abs((await formula.boundingBox()).x)).toBeLessThan(0.1)
   await shot('formula')
   console.log('PASS touch drag once and opaque formula surface')
   await home()
   await rail.locator('button').nth(1).tap()
   await expect(formula).toBeVisible()
   await expect.poll(async()=>Math.abs((await formula.boundingBox()).x)).toBeLessThan(0.1).catch(async err=>{
     console.log('drawer after tap',await formula.evaluate(n=>[n.getAttribute('role'),n.getBoundingClientRect().x,n.style.transform,n.getAnimations().map(a=>[a.playState,a.currentTime])]))
     await shot('tap-failure')
     throw err
   })
   await page.getByRole('button',{name:'关闭速查抽屉'}).click()
   await expect(formula).toHaveCount(0,{timeout:9000}).catch(async err=>{
     console.log('drawer after close',await formula.evaluate(n=>[n.getAttribute('role'),n.getBoundingClientRect().x,n.style.transform]))
     throw err
   })
   await expect(rail).toHaveAttribute('data-index','1')
   console.log('PASS tap once, canceled gesture does not trigger navigation')
   await page.locator('[data-testid="open-more-menu"]').click()
   await expect(page.locator('.tool-menu')).toBeVisible()
   await expect.poll(async()=>Math.abs((await page.locator('.tool-menu').boundingBox()).y+(await page.locator('.tool-menu').boundingBox()).height-873)).toBeLessThan(0.1)
   await shot('menu')
   await page.getByRole('button',{name:'关闭工具'}).click()
   await expect(page.locator('.tool-menu')).toHaveCount(0)
   await page.evaluate(()=>sessionStorage.setItem('qa-low','1'))
   await home()
   expect(await css(card,'backdrop-filter')).toBe('none')
   expect(await railFilter()).toContain('blur(14px)')
   for(const [width,height] of [[320,568],[360,800],[412,915],[844,390],[1280,800]]){
     await page.setViewportSize({width,height})
     await page.evaluate(()=>scrollTo(0,0))
     const clipped=await page.evaluate(()=>[...document.querySelectorAll('.study-routes button span,.study-chips button,.study-composer,.study-top')].filter(el=>el.scrollWidth>el.clientWidth+1||(!el.closest('.study-chips')&&el.getBoundingClientRect().right>innerWidth+1)).map(x=>x.textContent))
     expect(clipped).toEqual([])
     await page.locator('.progress-actions').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
     await expect.poll(async()=>page.evaluate(()=>document.querySelector('.progress-actions').getBoundingClientRect().bottom-document.querySelector('.study-chips').getBoundingClientRect().top)).toBeLessThanOrEqual(1)
     if(width===320)await shot('narrow')
   }
   console.log('PASS low-end card blur disabled, 5 viewport sizes including narrow phone')
   await card.click()
   await expect(page.locator('main[data-view="smart"]')).toBeVisible()
   expect(await css(page.locator('main[data-view="smart"]'),'background-color')).toMatch(/^rgb\(/)
   await page.waitForLoadState('networkidle')
   await shot('question')
   console.log('PASS solid reading surface')
 }
 expect(errors).toEqual([])
 console.log('PASS',mode)
}finally{await browser?.close();await server.close()}
