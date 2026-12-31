import {chromium,expect} from '@playwright/test'
import {preview} from 'vite'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
const dir=fileURLToPath(new URL('.',import.meta.url)),dist=resolve(process.env.ZHIDU_APP_DIST||'dist')
const server=await preview({root:dist,configFile:false,build:{outDir:dist},preview:{host:'127.0.0.1',port:0},logLevel:'silent'})
const b=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH})
const name=process.argv[2]||'after'
try{
 const p=await b.newPage({viewport:{width:360,height:800},isMobile:true,hasTouch:true})
 p.setDefaultTimeout(6500)
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 const url=server.resolvedUrls.local[0]
 await p.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort())
 await p.addInitScript(()=>localStorage.setItem('zhidu.welcome.v1','1'))
 await p.goto(url)
 const btn=text=>p.getByRole('button',{name:text,exact:typeof text==='string'}).first()
 await btn('真题模考').click()
 await btn(/2010 真题卷/).click()
 await btn('开始模考').click()
 const exit=p.getByTestId('mock-exit-btn')
 await expect(exit).toBeVisible()
 const bad=[]
 for(const [width,height,size,theme] of [[360,800,16,'light'],[320,568,16,'dark'],[390,844,20,'light'],[412,915,18,'dark'],[844,390,16,'light'],[1280,865,16,'light']]){
   await p.setViewportSize({width,height})
   await p.evaluate(([sz,t])=>{document.documentElement.style.fontSize=sz+'px';document.documentElement.dataset.theme=t;document.documentElement.classList.toggle('dark',t==='dark')},[size,theme])
   await p.waitForTimeout(300)
   const [a,c]=await Promise.all([exit.boundingBox(),btn('交卷判分').boundingBox()])
   const visual=await exit.evaluate(el=>{
    const [a,c]=el.parentElement.querySelectorAll('button')
    const style=getComputedStyle(a)
    return {distinct:style.backgroundColor!==getComputedStyle(c).backgroundColor,border:style.borderWidth,
      fits:[a,c].every(b=>b.offsetWidth>=70&&b.scrollWidth<=b.clientWidth+1&&b.scrollHeight<=b.clientHeight+1)}
   })
   const row=Math.abs(a.y+a.height/2-c.y-c.height/2)<3&&a.x+a.width<=c.x
   const pass=row&&visual.distinct&&visual.fits&&parseFloat(visual.border)>0&&c.x+c.width<=width
   console.log(width,theme,'same row',row,'styles',visual,'button height',a.height,c.height)
   if(!pass)bad.push(width)
   if(process.env.ZHIDU_SHOTS&&[320,360,390,844].includes(width))await p.screenshot({path:join(process.env.ZHIDU_SHOTS,name+'-exam-'+width+'.png')})
 }
 expect(bad).toEqual([])
 expect(errors).toEqual([])
 await btn('交卷判分').click()
 await expect(p.getByRole('button',{name:/确认交卷|确定交卷|继续作答|返回检查|取消/}).first()).toBeVisible()
 console.log('PASS exam header 6 layouts and submit confirmation')
}finally{await b.close();await server.close()}
