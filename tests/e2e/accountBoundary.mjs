/** Real React hook and browser IndexedDB, with deterministic native, auth and REST doubles. */
import {chromium,expect} from '@playwright/test'
import {createServer} from 'vite'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {guestScenarios} from './guestScenarios.mjs'
const cacheDir=await mkdtemp(join(tmpdir(),'zhidu-account-test-'))
const html='<!doctype html><meta name="viewport" content="width=device-width"><div id="root"></div><script type="module" src="/account-harness.tsx"></script>'
const authJS=String.raw`
export class AuthClient {
  async getSession(){return {data:{session:JSON.parse(sessionStorage.getItem('fixture.session')||'null')}}}
  async signInWithPassword({email}){
    const id=email.split('@')[0],session={user:{id,email},access_token:id}
    sessionStorage.setItem('fixture.session',JSON.stringify(session))
    return {data:{session}}
  }
  async signOut(){
    const s=(await this.getSession()).data.session
    await new Promise(r=>setTimeout(r,180))
    sessionStorage.removeItem('fixture.session')
    return {error:null}
  }
}
`
const program=String.raw`
import React, {useEffect,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {useAccount} from '/src/components/Account'
import {defaults,readPrefs,prefKey} from '/src/lib/coach'
import {createDefaultAppState,loadAppState} from '/src/lib/storage'
import {hydrateBigState,initBigSync,scheduleBigSync,saveLocalSnapshot} from '/src/lib/bigState'
import {initDialogue,dialogue,logVoice} from '/src/lib/dialogue'
import {save,forget,exportKeys} from '/src/lib/tutor'
import {normalizePreparation} from '/src/lib/studyPlan'
import '/src/index.css'
import '/src/components/coach.css'
import '/src/components/deep.css'
const url='https://example.invalid/v1/chat/completions'
function Harness(){
  const [state,update]=useState(loadAppState),[p,set]=useState(readPrefs),[ready,done]=useState(false)
  useEffect(()=>{initDialogue();hydrateBigState(state).then(next=>{initBigSync(next);update(next);done(true)})},[])
  useEffect(()=>{if(ready){saveLocalSnapshot(state);scheduleBigSync(state)}},[state,ready])
  useEffect(()=>{localStorage.setItem(prefKey,JSON.stringify(p))},[p])
  const {ui,user,active}=useAccount(state,p,update,patch=>set(now=>({...now,...patch})),ready,true)
  window.inspectState=async()=>({uid:user?.user.id,active,ready,state,attempts:state.attemptHistory.map(a=>a.id),keys:await exportKeys(),p,chat:dialogue('math').rows.map(x=>x.text)})
  window.seedGuest=async()=>{
    await window.addWork()
    const at=Date.now()-5000
    localStorage.setItem('wordpack.learning.v2.henan-zsb',JSON.stringify({schema:1,updatedAt:at,entries:{word1:{id:'word1',state:'mastered',addedAt:at-100,masteredAt:at,count:3}},packs:['learn']}))
    localStorage.setItem('zhidu.personal-study.v1',JSON.stringify({mistakes:[{id:'m1',wrong:'初次练习',createdAt:at,resolved:false}],essays:{topic:{draft:'作文练习',updatedAt:at}},date:'2026-12-24'}))
    localStorage.setItem('zhidu.solution.drafts.1',JSON.stringify([['math_2011_q24','本机思路']]))
    localStorage.setItem('zhidu.studio.calculation',JSON.stringify([{id:'drill-1',updatedAt:at}]))
    localStorage.setItem('zhidu.studio.writing.draft',JSON.stringify({text:'早期草稿',updatedAt:at}))
    localStorage.setItem('zhidu.deep.mathA',JSON.stringify({ids:['one'],updatedAt:at}))
    update(v=>({...v,
      vocabBook:[{id:'v1',word:'orange',meaning:'橙子',exampleSentence:'an orange',sourceQuestionId:'eng_2016_q24',year:2016,addedAt:at,reviewCount:3,mastered:true}],
      customNotes:[{id:'n1',subject:'math',moduleId:'math_limit',moduleName:'极限',title:'例题',note:'求极限',pinned:true,createdAt:at,updatedAt:at}],
      savedCheatTips:[{questionId:'math_2011_q24',subject:'math',moduleId:'math_multi',moduleName:'多元函数',cheatTip:'锦囊内容',savedAt:at}],
      pinnedFormulaIds:['formula-1'],
      settings:{...v.settings,preparation:normalizePreparation({major:'软件工程',minutes:90,goalMath:26})}
    }))
  }
  window.addWork=async()=>{
    await save(url,'fixture-personal-key-A',true)
    localStorage.setItem('zhidu.studio.writing.draft',JSON.stringify({text:'A ONLY draft',updatedAt:Date.now()}))
    localStorage.setItem('wordpack.learning.v2.henan-zsb',JSON.stringify({book:{known:1,updatedAt:Date.now()}}))
    set(v=>({...v,api:'https://example.invalid/v1',model:'example',profiles:[{id:'account-A-url',api:'https://example.invalid/v1',model:'example',name:'account A'}]}))
    const a={id:'attempt-from-A',questionId:'math_2011_q24',subject:'math',year:2011,number:24,moduleId:'math_multi',moduleName:'多元函数',questionType:'choice',tier:'mastered',userAnswer:'D',expectedAnswer:'D',knowledgePoints:[],answeredAt:Date.now(),mode:'normal'}
    update(v=>({...v,attemptHistory:[a]}))
    logVoice('math','A ONLY chat','test reply')
  }
  window.deleteFixture=()=>forget(url)
  window.setPrep=fields=>update(s=>({...s,settings:{...s.settings,preparation:normalizePreparation(fields)}}))
  window.expandGuest=()=>update(s=>({...s,
    attemptHistory:Array.from({length:405},(_,i)=>({...s.attemptHistory[0],id:'old-attempt-'+i,answeredAt:Date.now()-i})),
    vocabBook:Array.from({length:342},(_,i)=>({...s.vocabBook[0],id:'old-word-'+i,word:'word-'+i})),
    customNotes:Array.from({length:85},(_,i)=>({...s.customNotes[0],id:'old-note-'+i}))
  }))
  window.changeProfile=()=>set(v=>({...v,model:'example-changed'}))
  return <div>{React.cloneElement(ui,{open:true})}<output data-auth={user?.user.id||'guest'}>{String(active)}</output></div>
}
createRoot(document.getElementById('root')).render(<Harness/>)
`

const server=await createServer({configFile:false,cacheDir,logLevel:'error',server:{host:'127.0.0.1',port:0,watch:null,hmr:false},
 // REST and auth are intercepted below. Do not use a developer's cloud project.
 define:{
  'import.meta.env.VITE_SUPABASE_URL':JSON.stringify('https://zhidufixture.supabase.co'),
  'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY':JSON.stringify('sb_publishable_'+'fixture_only_0000')
 },
 optimizeDeps:{entries:['src/components/Account.tsx'],include:['react','react-dom/client','react-dom','framer-motion','lucide-react','katex','@capacitor/core','@capacitor/app','canvas-confetti']},
 plugins:[{name:'account-harness',enforce:'pre',
   resolveId(id){if(id==='@supabase/auth-js')return '\0fixture-auth';if(id==='/account-harness.tsx'||id==='/old-harness.tsx')return id},
   load(id){if(id==='\0fixture-auth')return authJS;if(id==='/account-harness.tsx')return program;if(id==='/old-harness.tsx')return program.replaceAll('/src/',process.env.ZHIDU_PRIOR_PATH+'/src/')},
   configureServer(vite){vite.middlewares.use('/account-test',async(req,res)=>{res.setHeader('Content-Type','text/html');res.end(await vite.transformIndexHtml('/account-test.html',req.url.includes('old=1')?html.replace('account-harness','old-harness'):html))})}
 }]})
let browser
try{
 await server.listen()
 const root=server.resolvedUrls.local[0]
 browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,headless:true})
 const allErrors=[]
 const makePage=async(shared,legacy=false)=>{
   const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
   page.setDefaultTimeout(8500)
   page.setDefaultNavigationTimeout(45000)
   page.on('pageerror',e=>{allErrors.push(e.message);console.error('page error',e.message.slice(0,190))})
   page.on('console',m=>{if(m.type()==='error')console.warn(m.text().slice(0,200))})
   const db=shared||{A:{saves:[],vault:null},B:{saves:[],vault:null}},requests=[]
   const native={}
   let delay=0,failSaves=false,readDelay=0
   await page.exposeFunction('fixtureKey',async({url,key,method})=>{
     if(method==='read')return {keys:{...native}}
     if(method==='list')return {urls:Object.keys(native)}
     if(key)native[url]=key;else delete native[url]
   })
   await page.addInitScript(()=>{
     const bridge={exportKeys:()=>window.fixtureKey({method:'read'}),keys:()=>window.fixtureKey({method:'list'}),saveKey:p=>window.fixtureKey(p),
       hasKey:async({url})=>({saved:!!(await window.fixtureKey({method:'read'})).keys[url]}),
       exportBackup:async file=>{window.recoveredExport=file;return {saved:true}}}
     window.CapacitorPlatforms={currentPlatform:{getPlatform:()=>'android',registerPlugin:()=>bridge}}
   })
   await page.route('**/*',async r=>{
     const req=r.request(),u=new URL(req.url())
     if(req.url().startsWith(root))return r.continue()
     if(!u.pathname.startsWith('/rest/v1/'))return r.abort()
     const head={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET, POST, PATCH, OPTIONS'}
     if(req.method()==='OPTIONS')return r.fulfill({status:204,headers:head})
     const id=req.headers().authorization.split(' ')[1],d=db[id],table=u.pathname.split('/').pop()
     const body=req.postDataJSON()
     requests.push({id,table,method:req.method(),body})
     let rows=[]
     if(table==='zhidu_model_vault'){
       if(req.method()==='POST'){
         if(!d.vault){d.vault=body[0];rows=[d.vault]}
       }else if(req.method()==='PATCH'){
         if(d.vault&&u.searchParams.get('updated_at')==='eq.'+d.vault.updated_at){d.vault=body;rows=[d.vault]}
       }
       else {rows=d.vault?[structuredClone(d.vault)]:[];if(delay)await new Promise(res=>setTimeout(res,delay))}
     }else if(table==='zhidu_saves'){
       if(req.method()==='GET'&&readDelay)await new Promise(res=>setTimeout(res,readDelay))
       if(failSaves&&req.method()==='POST')return r.fulfill({status:503,headers:head,json:{}})
       if(req.method()==='POST')d.saves.unshift({...body,id:'s'+d.saves.length,created_at:new Date().toISOString()})
       else rows=d.saves.filter(v=>!u.searchParams.get('id')||'eq.'+v.id===u.searchParams.get('id'))
     }
     await r.fulfill({status:200,headers:head,json:rows}).catch(()=>{})
   })
   await page.goto(root+'account-test'+(legacy?'?old=1':''))
   await page.waitForFunction(async()=>window.inspectState&&(await window.inspectState()).ready)
   await page.waitForLoadState('networkidle')
   const btn=name=>page.getByRole('button',{name,exact:true})
   const enter=async id=>{
     await btn('密码登录').click()
     await page.getByLabel('知渡邮箱').fill(id+'@example.invalid')
     await page.getByLabel('知渡密码').fill('simulation-only')
     await btn('登录').click()
   }
   const signed=async id=>{await expect(page.locator('output')).toHaveAttribute('data-auth',id,{timeout:9000});await expect(btn('立即备份')).toBeEnabled()}
   const logout=async()=>{await btn('退出登录').click();await btn('继续').click();await expect(page.getByLabel('知渡邮箱')).toBeVisible();await expect(btn('密码登录')).toBeEnabled()}
   return {page,db,native,requests,btn,enter,signed,logout,delay:v=>delay=v,offline:v=>failSaves=v,readDelay:v=>readDelay=v}
 }
 if(process.argv.includes('--preparation')){
   const a=await makePage()
   await a.enter('A');await a.signed('A')
   const fields={major:'计算机',destination:'郑州',minutes:90,examDate:'2027-04-08',goalMath:46,schools:[{name:'测试大学',target:'265',cutoff:'219'}]}
   await a.page.evaluate(v=>window.setPrep(v),fields)
   await a.btn('立即备份').click()
   await expect.poll(()=>a.db.A.saves[0]?.payload.state.settings.preparation).toMatchObject(fields)
   const actual=a.db.A.saves[0].payload.state.settings.preparation
   const b=await makePage(a.db)
   b.readDelay(500)
   await b.page.evaluate(()=>window.setPrep({})) // 3.20.0 自动生成的默认值
   await b.enter('A')
   const prompt=b.page.locator('.account-space-choice')
   await b.page.waitForFunction(()=>!!document.querySelector('.account-space-choice,output[data-auth="A"]'))
   console.log('fresh B ownership prompt',await prompt.isVisible())
   await expect(prompt).toHaveCount(0)
   await b.page.evaluate(()=>window.dispatchEvent(new Event('online')))
   expect(b.requests.filter(r=>r.table==='zhidu_saves'&&r.method==='POST')).toHaveLength(0)
   await b.signed('A')
   const current=()=>b.page.evaluate(async()=>(await window.inspectState()).state.settings.preparation)
   expect(await current()).toEqual(actual)
   await b.page.evaluate(()=>window.dispatchEvent(new Event('online')))
   await b.page.waitForLoadState('networkidle')
   expect(a.db.A.saves.every(s=>JSON.stringify(s.payload.state.settings.preparation)===JSON.stringify(actual))).toBe(true)
   const posts=b.requests.filter(r=>r.table==='zhidu_saves'&&r.method==='POST')
   for(const post of posts)expect(post.body.payload.state.settings.preparation).toEqual(actual)
   await b.page.reload();await b.signed('A')
   expect(await current()).toEqual(actual)
   const c=await makePage(a.db)
   await c.enter('A');await c.signed('A')
   expect(await c.page.evaluate(async()=>(await window.inspectState()).state.settings.preparation)).toEqual(actual)
   console.log('PASS A settings only → B auto defaults, no ownership prompt, no default uploads, restart and clean reinstall')
 }else if(process.argv.includes('--study-only')){
   const a=await makePage()
   await a.enter('A');await a.signed('A')
   await a.page.evaluate(()=>window.addWork())
   await a.btn('立即备份').click()
   await expect.poll(()=>a.db.A.saves.length).toBe(1)
   const work=a.db.A.saves[0]
   const recent=structuredClone(work)
   recent.id='no-answers';recent.attempts=0
   recent.payload.state.attemptHistory=[]
   recent.payload.extra['zhidu.personal-study.v1']=JSON.stringify({date:'2026-12-25',mistakes:[{id:'newer-mistake',createdAt:601}]})
   a.db.A.saves.unshift(recent)
   const peer=await makePage(a.db)
   await peer.enter('A');await peer.signed('A')
   await expect.poll(()=>peer.page.evaluate(()=>localStorage.getItem('zhidu.personal-study.v1'))).toContain('newer-mistake')
   await expect.poll(()=>a.db.A.saves[0].attempts).toBe(1)
   expect(a.db.A.saves[0].payload.extra['zhidu.personal-study.v1']).toContain('newer-mistake')
   const b=await makePage()
   await b.enter('B');await b.signed('B')
   await b.page.evaluate(()=>{
     localStorage.setItem('zhidu.solution.drafts.1',JSON.stringify([['q3','only-draft']]))
     window.dispatchEvent(new Event('online'))
   })
   await expect.poll(()=>b.db.B.saves[0]?.payload?.extra?.['zhidu.solution.drafts.1']).toContain('only-draft')
   console.log('PASS newest cloud notes plus older answers, immediate merged backup, automatic draft-only sync')
 }else if(process.argv.includes('--retained')){
   await guestScenarios({root,makePage,allErrors})
 }else{
 const a=await makePage()
 await a.enter('A');await a.signed('A')
 await a.page.evaluate(()=>window.addWork())
 await a.page.evaluate(()=>{
   const old=JSON.stringify([{day:'2026-12-19',attempts:3,moduleName:'A ONLY offline'}])
   localStorage.setItem('zhidu.dailyDigest.pending.A',old)
   localStorage.setItem('zhidu.dailyDigest.pending',old)
 })
 await a.btn('立即备份').click()
 await expect.poll(()=>a.db.A.saves.length).toBe(1)
 await expect.poll(()=>JSON.stringify(a.db.A.vault)).toContain('fixture-personal-key-A')
 const before=a.requests.length
 await a.logout()
 const pulls=a.requests.slice(before).filter(r=>r.table==='zhidu_model_vault'&&r.method==='GET').length
 console.log('logout, unexpected vault reads',pulls,'active keys',Object.keys(a.native).length)
 await a.enter('B')
 await a.page.waitForTimeout(2100)
 const prompt=a.page.getByRole('dialog',{name:'本机学习记录归属'})
 const shown=await prompt.isVisible()
 console.log('switch prompt',shown,'B requests before choice',a.requests.filter(r=>r.id==='B').length,'B has A key or work',/fixture-personal-key-A|attempt-from-A/.test(JSON.stringify(a.db.B)))
 expect([pulls,Object.keys(a.native).length,shown,a.requests.filter(r=>r.id==='B').length]).toEqual([0,0,true,0])
 await a.btn('取消登录').click()
 await expect(a.page.getByLabel('知渡邮箱')).toBeVisible()
 expect((await a.page.evaluate(()=>window.inspectState())).attempts).toEqual(['attempt-from-A'])
 await a.enter('B')
 await a.btn('先备份，分开使用').click()
 await a.signed('B')
 await a.btn('立即备份').click()
 await expect.poll(()=>a.db.B.saves.length).toBeGreaterThan(0)
 await a.page.evaluate(()=>window.dispatchEvent(new Event('online')))
 await expect.poll(()=>a.requests.some(r=>r.id==='B'&&r.table==='zhidu_daily_digest')).toBe(true)
 await a.page.waitForTimeout(1750)
 const after=await a.page.evaluate(()=>window.inspectState())
 expect([after.attempts,after.chat,after.keys]).toEqual([[],[],{}])
 expect(JSON.stringify(a.requests.filter(r=>r.id==='B'))).not.toMatch(/fixture-personal-key-A|attempt-from-A|A ONLY|account-A-url/)
 await a.page.reload();await a.signed('B')
 expect((await a.page.evaluate(()=>window.inspectState())).attempts).toEqual([])
 await a.logout();await a.enter('A');await a.btn('先备份，分开使用').click()
 await a.signed('A')
 const back=await a.page.evaluate(()=>window.inspectState())
 expect(back.attempts).toEqual(['attempt-from-A'])
 expect(back.chat).toContain('A ONLY chat')
 expect(Object.values(back.keys)).toContain('fixture-personal-key-A')
 expect(await a.page.evaluate(()=>localStorage.getItem('zhidu.studio.writing.draft'))).toContain('A ONLY')
 console.log('PASS switch/cancel, scoped vault, offline queue, attempts, dialogue, drafts, reload and return')
 a.delay(650)
 await a.page.reload();await a.page.waitForFunction(async()=>window.inspectState&&(await window.inspectState()).uid==='A')
 await a.logout()
 await a.page.waitForTimeout(810)
 expect(a.native).toEqual({})
 console.log('PASS slow startup vault result cannot survive logout')
 const m=await makePage()
 await m.enter('A');await m.signed('A')
 await m.page.evaluate(()=>window.addWork())
 await expect.poll(()=>JSON.stringify(m.db.A.vault)).toContain('fixture-personal-key-A')
 await m.logout();await m.enter('B')
 await m.btn('仅并入学习记录').click()
 await m.signed('B')
 await expect.poll(()=>m.db.B.saves.some(v=>v.payload?.state?.attemptHistory?.length===1)).toBeTruthy()
 await m.page.waitForTimeout(1650)
 expect(JSON.stringify(m.db.B)).not.toMatch(/fixture-personal-key-A|account-A-url|A ONLY chat/)
 console.log('PASS explicit study import without keys, connections or dialogue')
 const second=await makePage(m.db)
 await second.enter('A');await second.signed('A')
 expect(Object.values(second.native)).toContain('fixture-personal-key-A')
 await second.page.evaluate(()=>window.deleteFixture())
 await expect.poll(()=>Object.values(m.db.A.vault.keys)[0]?.deleted).toBe(true)
 await second.logout()
 await second.enter('A');await second.signed('A')
 expect(second.native).toEqual({})
 console.log('PASS cloud deletion survives same-owner logout and recovery')
 const stale=await makePage()
 await stale.enter('A');await stale.signed('A')
 await stale.page.evaluate(()=>window.addWork())
 await expect.poll(()=>JSON.stringify(stale.db.A.vault)).toContain('fixture-personal-key-A')
 const peer=await makePage(stale.db)
 await peer.enter('A');await peer.signed('A')
 await peer.page.evaluate(()=>window.deleteFixture())
 await expect.poll(()=>Object.values(stale.db.A.vault.keys)[0]?.deleted).toBe(true)
 await stale.page.evaluate(()=>window.changeProfile())
 await expect.poll(()=>stale.db.A.vault.current.model).toBe('example-changed')
 expect(Object.values(stale.db.A.vault.keys)[0]?.deleted).toBe(true)
 console.log('PASS stale second-device profile push cannot resurrect a deleted key')
 }
 expect(allErrors).toEqual([])
}finally{await browser?.close();await server.close();await rm(cacheDir,{recursive:true,force:true})}
