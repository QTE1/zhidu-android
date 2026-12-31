import {chromium,expect} from '@playwright/test'
import {pathToFileURL} from 'node:url'
import {join} from 'node:path'
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH})
try{
 const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.setDefaultTimeout(5000)
 await p.goto(pathToFileURL('public/geometry3d/index.html').href)
 await p.waitForFunction(()=>document.querySelector('#name')?.textContent?.trim())
 const titles=new Set()
 const initial=parseInt(await p.locator('#pos').innerText(),10)
 for(let i=1;i<initial;i++)await p.locator('#prev').click()
 const texts=[]
 for(let i=0;i<15;i++){
  await p.waitForFunction(idx=>document.querySelector('#pos').textContent.startsWith(idx+'/15'),i+1)
  const name=(await p.locator('#name').innerText()).trim()
  titles.add(name)
  const summary=await p.locator('#result').innerText()
  await p.locator('#more').click()
  const body=await p.locator('#live').innerText()
  expect(summary.trim().length).toBeGreaterThan(0)
  expect(body.length).toBeGreaterThan(8)
  expect(summary+body).not.toMatch(/NaN|undefined|Infinity|null/)
  console.log(name,summary.replace(/\s+/g,' '),body.replace(/\s+/g,' ').slice(0,124))
  texts.push((summary+' '+body).replace(/\s+/g,'').replaceAll('−','-'))
  await p.locator('#more').click()
  await p.locator('#next').click()
 }
 expect(titles.size).toBe(15)
 const expected=['模长√22','a·b=4θ≈67.6°','a×b=(2,-1,3)面积√14','2x+3y+2z-6=0',
   '距离d=103','两平面相交夹角60°','t=1M=(2,1,2)','斜交线面角60°','距离d=√2305',
   '异面夹角60°距离√3','圆锥面z²=x²+y²','z=(x²-y²)/4截痕：双曲线','(x-1)²+(y+2)²+(z-1)²=4',
   '切平面2x+4y-z-5=0','投影：x²+y²=1']
 expected.forEach((value,i)=>expect(texts[i]).toContain(value))
 for(let i=0;i<13;i++)await p.locator('#next').click()
 await expect(p.locator('#name')).toHaveText('切平面法线')
 for(const id of ['#r-x0','#r-y0'])await p.locator(id).evaluate(el=>{el.value='0';el.dispatchEvent(new Event('input',{bubbles:true}))})
 await p.waitForTimeout(200)
 const zero=await p.locator('#result').innerText()
 console.log('zero:',zero)
 await p.locator('#more').click()
 const info=await p.locator('#live').innerText()
 console.log('detail:',info.replace(/\s+/g,' '))
 if(process.env.ZHIDU_SHOTS)await p.screenshot({path:join(process.env.ZHIDU_SHOTS,'plane-zero.png')})
 expect(zero.replace(/\s/g,'')).toBe('切平面z=0')
 expect(info.replace(/\s/g,'')).toContain('切平面z=0')
 expect(info.replace(/\s/g,'')).toContain('n=(0,0,−1)')
 await p.locator('#more').click()
 await p.locator('#r-x0').evaluate(el=>{el.value='-1';el.dispatchEvent(new Event('input',{bubbles:true}))})
 await expect(p.locator('#result')).toContainText('−2x − z − 1 = 0')
 expect(errors).toEqual([])
 console.log('PASS all 15 and tangent plane at the origin')
}finally{await browser.close()}
