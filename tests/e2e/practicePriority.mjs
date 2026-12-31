// Real components, in-memory practice progress and a fresh Chromium context.
import {chromium,expect} from '@playwright/test'
import {createServer} from 'vite'
import tailwindcss from '@tailwindcss/vite'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const cacheDir=await mkdtemp(join(tmpdir(),'zhidu-practice-'))
const html='<!doctype html><meta name="viewport" content="width=device-width"><div id="root"></div><script type="module" src="/practice-harness.tsx"></script>'
const code=String.raw`
import React,{useState} from 'react'
import {createRoot} from 'react-dom/client'
import {ModuleBlastMode} from '/src/components/modes/ModuleBlastMode'
import {MockExamMode} from '/src/components/modes/MockExamMode'
import {createDefaultAppState} from '/src/lib/storage'
import bank from '/src/data/math_questions.json'
import '/src/index.css'
import '/src/harbor.css'
import '/src/study.css'
import '/src/mobile.css'
import '/src/navigation.css'
const noop=()=>{}
const base=bank.find(q=>q.subject==='math'&&q.questionType==='choice')
const list=['已会极限','函数定义域','新极限题','错误极限'].map((stem,n)=>({
  ...base,id:'question-'+n,subject:'math',questionType:'choice',moduleId:'math_limit',
  stem,number:n+1,year:2021+n,routineId:undefined
}))
const record=(q,mastery)=>({questionId:q.id,mastery,attempts:1,correctCount:mastery,streak:mastery,
 inKillPool:mastery===0,lastAnsweredAt:1,nextReviewAt:0,notes:[]})
function Harness(){
 const [state,change]=useState(()=>({...createDefaultAppState(),progressMap:{
   [list[0].id]:record(list[0],1),[list[3].id]:record(list[3],0)
 }}))
 const [exam,setExam]=useState(location.search==='?exam')
 const common={subject:'math',appState:state,onUpdateAppState:change,onTriggerIsland:noop,onCaptureVocab:noop,
   onQuestionChange:id=>{window.current=id},onBackToDashboard:()=>setExam(false)}
 window.markDone=()=>change(s=>({...s,progressMap:{...s.progressMap,[list[3].id]:record(list[3],1)}}))
 return exam?<MockExamMode {...common} questions={bank} allQuestions={bank} onLaunchMode={noop}/>:
  <ModuleBlastMode {...common} questions={list} allQuestions={list} activeModuleId="math_limit"
   startWithPicker={!location.search} focusQuestionId={location.search==='?focus'?list[2].id:undefined}
   onSelectModule={noop}/>
}
createRoot(document.getElementById('root')).render(<Harness/>)
`
const s=await createServer({configFile:false,cacheDir,logLevel:'error',server:{host:'127.0.0.1',port:0,watch:null,hmr:false},
 optimizeDeps:{entries:['src/components/modes/ModuleBlastMode.tsx','src/components/modes/MockExamMode.tsx'],include:['react','react-dom/client']},
 plugins:[tailwindcss(),{name:'practice-harness',enforce:'pre',
  resolveId(id){if(id==='/practice-harness.tsx')return id},
  load(id){if(id==='/practice-harness.tsx')return code},
  configureServer(vite){vite.middlewares.use('/practice-test',async(_req,res)=>{res.setHeader('Content-Type','text/html');res.end(await vite.transformIndexHtml('/practice.html',html))})}
 }]})
let b
try{
 await s.listen()
 const url=s.resolvedUrls.local[0]
 b=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH})
 const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
 await p.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort())
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 const test=p.getByTestId.bind(p)
 const btn=name=>p.getByRole('button',{name,exact:true})
 const pageUnmastered=p=>p.getByRole('button',{name:/仅看未掌握/}).first()
 await p.goto(url+'practice-test?exam')
 await expect(btn('开始模考')).toBeVisible()
 await p.evaluate(()=>document.fonts.ready)
 const gaps=[]
 for(const [width,height] of [[320,568],[360,800],[393,873],[844,390],[1280,800]]){
  await p.setViewportSize({width,height})
  const a=await btn('开始模考').boundingBox(), c=await btn('打印 / 存 PDF').boundingBox()
  const same=Math.abs(a.y-c.y)<1
  const gap=same?c.x-a.x-a.width:c.y-a.y-a.height
  console.log('exam',width,same?'horizontal':'vertical','gap',gap)
  gaps.push(gap)
  expect(c.x+c.width).toBeLessThanOrEqual(width+1)
  if(process.env.ZHIDU_SHOTS&&[320,393].includes(width))await p.screenshot({path:join(process.env.ZHIDU_SHOTS,'setup-'+width+'.png')})
 }
 expect(gaps).toEqual([8,8,8,8,8])
 await p.setViewportSize({width:393,height:873})
 await btn('开始模考').click()
 await p.locator('button[aria-pressed][data-excluded]').first().click()
 await expect.poll(()=>p.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem('zhidu.mock.session.v1')||'{}').answers||{}).length)).toBe(1)
 await p.reload()
 await test('mock-resume-btn').click()
 await expect(p.locator('button[aria-pressed][data-excluded]').first()).toHaveAttribute('aria-pressed','true')
 console.log('PASS mock answer survives reload')
 const current=()=>p.evaluate(()=>window.current)
 await p.goto(url+'practice-test')
 await test('blast-module-math_limit').click()
 await test('blast-tier-all').click()
 // 本用例验证选题/换序/焦点，不验证未掌握筛选；先展开筛选面板，再关闭默认的「仅看未掌握」以覆盖已掌握题。
 await p.getByRole('button',{name:/^筛选/}).click()
 const unmasteredBtn=pageUnmastered(p)
 if(await unmasteredBtn.getAttribute('aria-pressed')==='true') await unmasteredBtn.click()
 await expect.poll(current).toBe('question-3')
 await btn('下一题').click()
 await expect.poll(current).toBe('question-2')
 await test('blast-back-tier').click()
 await test('blast-topic-limit').click()
 await expect.poll(current).toBe('question-3')
 await p.evaluate(()=>window.markDone())
 await expect.poll(current).toBe('question-3')
 await test('blast-reshuffle').click()
 await expect.poll(current).toBe('question-2')
 await test('blast-order-toggle').click()
 await expect.poll(current).toBe('question-3')
 await btn('下一题').click()
 await expect.poll(current).toBe('question-2')
 await btn('下一题').click()
 // 年份倒序下队列随已掌握/未掌握口径动态变化，此处仅断言仍在本模块有效队列内
 expect(['question-0','question-2','question-3']).toContain(await current())
 await p.goto(url+'practice-test?focus')
 await expect.poll(current).toBe('question-2')
 expect(errors).toEqual([])
 console.log('PASS whole module, topic selection, stable review, reshuffle, explicit year order and focus')
}finally{await b?.close();await s.close();await rm(cacheDir,{recursive:true,force:true})}
