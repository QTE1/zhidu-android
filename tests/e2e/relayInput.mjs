import {chromium,expect} from '@playwright/test'
import {resolve} from 'node:path'
import {preview} from 'vite'

const dist=resolve(process.env.ZHIDU_APP_DIST||'dist')
const server=await preview({root:dist,configFile:false,build:{outDir:dist},preview:{host:'127.0.0.1',port:0},logLevel:'silent'})
let browser
try{
  browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH})
  const url=server.resolvedUrls.local[0]
  for(const width of [390,1280]){
    const page=await browser.newPage({viewport:{width,height:844},isMobile:width<500,hasTouch:width<500})
    page.setDefaultTimeout(6000)
    const problems=[]
    page.on('pageerror',e=>problems.push(e.message))
    await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort())
    await page.goto(url)
    await page.evaluate(()=>{localStorage.clear();localStorage.setItem('zhidu.welcome.v1','1')})
    await page.reload()
    await page.getByRole('button',{name:'问老师',exact:true}).first().click()
    await page.getByRole('button',{name:'连接模型',exact:true}).first().click()
    const details=page.locator('.api-details')
    const addr=page.locator('input[placeholder="https://服务商地址/v1"]')
    const api='https://maas-api.antdigital.com/v1'
    await expect(details).toHaveCount(1)
    if(!(await addr.isVisible()))await details.locator('summary').click()
    await addr.focus()
    await addr.press('Control+a')
    await page.keyboard.type(api,{delay:9})
    const result=await page.locator('.api-details input[type=url]').evaluateAll(els=>els.map(el=>[el.value,document.activeElement===el]))
    console.log(width,'URL fields and focus',result)
    expect(result).toEqual([[api,true]])
    const provider=page.getByRole('button',{name:'选择模型服务商'})
    for(const name of ['DeepSeek','智谱 GLM','自定义服务']){
      await provider.click()
      await page.locator('.provider-list button').filter({hasText:name}).first().click()
      await expect(details).toHaveCount(1)
      await expect(page.locator('#provider-key')).toHaveCount(1)
      await expect(page.locator('.connect-group.api-details input[type=url]')).toHaveCount(1)
      await expect(page.locator('#provider-key')).toHaveValue('')
    }
    await addr.fill(api)
    await expect(addr).toHaveValue(api)
    await expect(addr).toBeFocused()
    expect(problems).toEqual([])
    await page.close()
    console.log('PASS editing from preset, switching and returning to custom',width)
  }
}finally{await browser?.close();await server.close()}
