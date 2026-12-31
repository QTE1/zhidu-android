import {chromium,expect} from '@playwright/test'
import {createServer} from 'vite'
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const cacheDir=await mkdtemp(join(tmpdir(),'zhidu-export-ui-'))
const html=`<!doctype html><meta name="viewport" content="width=device-width"><div id="root"></div>
<script type="module">
import React from 'react'
import {createRoot} from 'react-dom/client'
import {SettingsModal} from '/src/components/SettingsModal.tsx'
import {createDefaultAppState} from '/src/lib/storage'
import {putMany} from '/src/lib/bigStore'
import {saveTextDocument,printHtmlDocument} from '/src/lib/documentExport'
import '/src/index.css'
const state=createDefaultAppState()
const attempts=Array.from({length:380},(_,n)=>({id:'a'+n,questionId:'math_2011_q24',subject:'math',year:2011,number:24,moduleId:'math_multi',moduleName:'多元函数',questionType:'choice',tier:'mastered',userAnswer:'D',expectedAnswer:'D',knowledgePoints:[],answeredAt:Date.now()-n,mode:'normal'}))
await putMany('attempts',attempts)
state.attemptHistory=attempts.slice(0,300)
window.testSave=saveTextDocument;window.testPrint=printHtmlDocument
createRoot(document.getElementById('root')).render(React.createElement(SettingsModal,{embedded:'backup',isOpen:true,appState:state,onClose(){},onUpdateSettings(){},onImportState(){},onResetState(){}}))
</script>`

const server=await createServer({configFile:false,cacheDir,logLevel:'error',server:{host:'127.0.0.1',port:0,watch:null,hmr:false},optimizeDeps:{entries:['src/components/SettingsModal.tsx'],include:['react','react-dom/client']},plugins:[{name:'export',configureServer(v){v.middlewares.use('/export-qa',async(_,res)=>{res.setHeader('Content-Type','text/html');res.end(await v.transformIndexHtml('/export-qa.html',html))})}}]})
let browser
try{
 await server.listen()
 const url=server.resolvedUrls.local[0]
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH})
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
 page.setDefaultTimeout(9000)
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort())
 await page.addInitScript(()=>{
   window.sent=[]
   const bridge={
    exportBackup:async data=>{window.sent.push(data);return {saved:!!window.permit}},
    printHtml:async data=>{if(!window.canPrint)throw Error('no printer');window.job=data;return {started:true}}
   }
   window.CapacitorPlatforms={currentPlatform:{getPlatform:()=> 'android',registerPlugin:()=>bridge}}
 })
 await page.goto(url+'export-qa')
 const btn=page.getByRole('button',{name:/导出存档.*json/i})
 await btn.click()
 await expect(page.getByText('已取消导出，原存档未改动。')).toBeVisible()
 expect(await page.evaluate(()=>localStorage.getItem('zhidu.lastBackup'))).toBeNull()
 await page.evaluate(()=>{window.permit=true})
 await btn.click()
 await expect(page.getByText('存档已保存，请另存一份到手机之外。')).toBeVisible()
 const file=await page.evaluate(()=>window.sent[1])
 expect(file.filename).toMatch(/^henan-zsb-120-backup-\d{4}-\d{2}-\d{2}\.json$/)
 expect(file.data).not.toMatch(/access_token|refresh_token|apiKey/)
 const path=join(cacheDir,'export.json')
 await writeFile(path,file.data)
 const out=JSON.parse(await readFile(path,'utf8'))
 expect(out.attemptHistory).toHaveLength(380)
 const result=await page.evaluate(async()=>{
  const doc={title:'高数',filename:'模拟试卷',html:'<h1>试卷</h1>'}
  const one=await window.testPrint(doc)
  window.canPrint=true
  const two=await window.testPrint(doc)
  const text=await window.testSave({filename:'错题.md',content:'解法',mime:'text/markdown'})
  return [one.ok,two.mode,text.saved,window.sent[2].filename,window.sent[3].filename]
 })
 expect(result).toEqual([true,'print',true,'模拟试卷.html','错题.md'])
 expect(errors).toEqual([])
 console.log('PASS Android simulated export button, cancel/success, full 380 records, HTML fallback, print and Markdown')
}finally{await browser?.close();await server.close();await rm(cacheDir,{recursive:true,force:true})}
