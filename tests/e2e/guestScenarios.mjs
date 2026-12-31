import {expect} from '@playwright/test'
import {join} from 'node:path'

async function readOriginal(page){
 return page.evaluate(async()=>{
  async function read(name,table,key){
   return new Promise((resolve,reject)=>{
    const open=indexedDB.open(name)
    open.onerror=()=>reject(open.error)
    open.onsuccess=()=>{
     const db=open.result
     const txn=db.transaction(table,'readonly')
     const store=txn.objectStore(table)
     const query=key?store.get(key):store.getAll()
     txn.oncomplete=()=>{db.close();resolve(query.result)}
    }
   })
  }
  const backup=await read('zhidu_account_spaces','study','@unclaimed')
  const original={}
  for(const table of ['vocab','notes','attempts'])original[table]=await read('zhidu_bigstore',table)
  return {backup,original}
 })
}
async function view(page){
 return page.evaluate(async()=>{
  const {state,chat,keys}=await window.inspectState()
  const pack=JSON.parse(localStorage.getItem('wordpack.learning.v2.henan-zsb')||'{}')
  const personal=JSON.parse(localStorage.getItem('zhidu.personal-study.v1')||'{}')
  return {attempts:state.attemptHistory.length,vocab:state.vocabBook.length,notes:state.customNotes.length,
    tips:state.savedCheatTips.length,pinned:state.pinnedFormulaIds.length,major:state.settings.preparation?.major||'',
    words:Object.keys(pack.entries||{}).length,mistakes:personal.mistakes?.length||0,essays:Object.keys(personal.essays||{}).length,
    drafts:JSON.parse(localStorage.getItem('zhidu.solution.drafts.1')||'[]').length,
    drill:JSON.parse(localStorage.getItem('zhidu.studio.calculation')||'[]').length,keys:Object.keys(keys).length,chat:chat.length}
 })
}
const counts={attempts:1,vocab:1,notes:1,tips:1,pinned:1,major:'软件工程',words:1,mistakes:1,essays:1,drafts:1,drill:1,chat:0}
async function acceptMerge(c){
 await c.page.getByRole('button',{name:/^补并入当前账号$|^并入当前账号$/}).first().click()
 await c.btn('继续').click()
 await expect(c.page.getByText('已并入当前账号',{exact:true})).toBeVisible()
}
async function accountIsolationCases(root,makePage,prior){
 const failures=[]
 async function test(name,run){
  try{await run();console.log('PASS',name)}
  catch(error){console.error('FAIL',name,error.message.slice(0,600));failures.push(name)}
 }
 await test('startup rolls back an interrupted switch before the first IndexedDB migration',async()=>{
  const {page}=await makePage()
  await page.evaluate(()=>window.seedGuest())
  await expect.poll(async()=> (await view(page)).notes).toBe(1)
  await page.evaluate(async()=>{
   // Crash immediately after installing the incoming slice, before changing the slot.
   const slot='space_clean'
   await new Promise((resolve,reject)=>{
    const req=indexedDB.open('zhidu_account_spaces',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('study',{keyPath:'id'})
    req.onsuccess=()=>{
     const db=req.result,tx=db.transaction('study','readwrite')
     tx.objectStore('study').add({id:'clean',slot,keys:{},state:{},at:Date.now()})
     tx.oncomplete=()=>{db.close();resolve()}
     tx.onabort=()=>reject(tx.error)
    }
   })
   localStorage.setItem('zhidu.study.slot.v1',slot)
   localStorage.setItem('zhidu.study.owner.v1','clean')
   localStorage.setItem('zhidu.study.transfer.v1',JSON.stringify({from:'clean',uid:'A',merge:false}))
  })
  // Run the complete app as a browser. The account-only native double does
  // not implement Android status bars, updater, permissions or notifications.
  await page.route(root,async route=>{
   const response=await route.fetch()
   await route.fulfill({response,body:(await response.text()).replace('<head>','<head><script>delete window.CapacitorPlatforms</script>')})
  })
  await page.goto(root)
  await page.waitForFunction(()=>!localStorage.getItem('zhidu.study.transfer.v1'),undefined,{timeout:30000})
  await page.waitForLoadState('networkidle')
  const counts=await page.evaluate(async()=>{
   if(!(await indexedDB.databases()).some(d=>d.name==='zhidu_bigstore_space_clean'))return [0,0,0]
   return new Promise((resolve,reject)=>{
    const req=indexedDB.open('zhidu_bigstore_space_clean')
    req.onsuccess=()=>{
     const db=req.result,names=['attempts','notes','vocab'],tx=db.transaction(names,'readonly')
     const counts=names.map(name=>tx.objectStore(name).count())
     tx.oncomplete=()=>{db.close();resolve(counts.map(r=>r.result))}
     tx.onabort=()=>reject(tx.error)
    }
   })
  })
  expect(counts).toEqual([0,0,0])
  await page.close()
 })
 if(prior)await test('legacy guest snapshot remains with A before any recovery or export',async()=>{
  const c=await makePage(undefined,true)
  await c.page.evaluate(()=>window.seedGuest())
  await expect.poll(async()=> (await view(c.page)).notes).toBe(1)
  await c.enter('A');await c.btn('先备份，分开使用').click();await c.signed('A')
  const original=await readOriginal(c.page)
  await c.page.goto(root+'account-test');await c.signed('A')
  await expect(c.page.getByTestId('retained-study')).toContainText('笔记 1')
  await c.logout();await c.enter('B');await c.btn('先备份，分开使用').click();await c.signed('B')
  const denied=await c.page.evaluate(async()=>{
   const {listRetainedStudy,exportRetainedStudy}=await import('/src/lib/accountSpace.ts')
   return [(await listRetainedStudy('B')).length,await exportRetainedStudy('@unclaimed','B').then(()=>false,()=>true)]
  })
  expect(denied).toEqual([0,true])
  await c.logout();await c.enter('A');await c.btn('先备份，分开使用').click();await c.signed('A')
  await acceptMerge(c)
  expect((await view(c.page)).notes).toBe(1)
  expect(await readOriginal(c.page)).toEqual(original)
  await c.page.close()
 })
 await test('isolated connection of A is inaccessible after logout and B login',async()=>{
  const c=await makePage()
  await c.enter('A');await c.signed('A')
  await c.page.evaluate(async()=>{
   const {ark,channelProfile}=await import('/src/components/Connections.tsx')
   const {saveIsolated}=await import('/src/lib/tutor.ts')
   const channel={api:ark,model:'fixture-a',realtime:false}
   await saveIsolated('handoff',channelProfile('handoff',channel),'only-A')
   localStorage.setItem('zhidu.connection.handoff',JSON.stringify(channel))
  })
  const channel=()=>c.page.evaluate(async()=>{
   const {loadChannel}=await import('/src/components/Connections.tsx')
   return loadChannel('handoff')?.model||null
  })
  expect(await channel()).toBe('fixture-a')
  await c.logout()
  const guest=await channel()
  await c.enter('B');await c.btn('先备份，分开使用').click();await c.signed('B')
  expect([guest,await channel()]).toEqual([null,null])
  const accessible=()=>c.page.evaluate(async()=>{
   const {ark,channelProfile}=await import('/src/components/Connections.tsx')
   const {ready}=await import('/src/lib/tutor.ts')
   const {endpoint}=await import('/src/lib/modelApi.ts')
   const p=channelProfile('handoff',{api:ark,model:'fixture-b',realtime:false})
   return ready(endpoint(p).url,'handoff')
  })
  expect(await accessible()).toBe(false)
  await c.page.evaluate(async()=>{
   const {saveIsolated}=await import('/src/lib/tutor.ts')
   const {ark,channelProfile}=await import('/src/components/Connections.tsx')
   await saveIsolated('handoff',channelProfile('handoff',{api:ark,model:'fixture-b',realtime:false}),'only-B')
  })
  expect(await accessible()).toBe(true)
  expect(Object.values(c.native).sort()).toEqual(['only-A','only-B'])
  expect(JSON.stringify(c.db.B)).not.toContain('only-A')
  await c.logout();await c.enter('A');await c.btn('先备份，分开使用').click();await c.signed('A')
  expect(await channel()).toBe('fixture-a')
  expect(await accessible()).toBe(true)
  await c.page.close()
 })
 expect(failures).toEqual([])
}
export async function guestScenarios({root,makePage}){
 const probe=process.argv.includes('--probe')
 const prior=!!process.env.ZHIDU_PRIOR_PATH
 if(!probe)await accountIsolationCases(root,makePage,prior)
 if(process.argv.includes('--boundaries'))return
 for(const legacy of prior?[true,false]:[false]){
  for(const merge of [false,true]){
   const c=await makePage(undefined,legacy)
   const {page,db,enter,signed,btn}=c
   await page.evaluate(()=>window.seedGuest())
   await page.waitForTimeout(350)
   console.log('pre-login seeded',legacy,merge,await view(page))
   await expect.poll(async()=> (await view(page)).notes).toBe(1)
   await enter('A')
   const dialog=page.getByRole('dialog',{name:'本机学习记录归属'})
   await expect(dialog).toBeVisible()
   if(process.env.ZHIDU_SHOTS&&!legacy&&!merge){await page.waitForTimeout(320);await page.screenshot({path:join(process.env.ZHIDU_SHOTS,'first-login.png')})}
   if(!probe&&!legacy){
    await expect(dialog.getByRole('button').first()).toHaveText(/并入/)
    await expect(dialog).toContainText('账号与备份')
    await expect(dialog).toContainText('密钥')
   }
   const action=merge?dialog.getByRole('button',{name:/并入/}):btn('先备份，分开使用')
   await action.click()
   if(!legacy&&!merge&&await page.getByRole('dialog',{name:'确认操作'}).isVisible())await btn('继续').click()
   await signed('A')
   const original=await readOriginal(page)
   expect(original.backup.state.customNotes).toHaveLength(1)
   expect(original.original.notes).toHaveLength(1)
   const initial=await view(page)
   console.log(legacy?'3.19.0':'current',merge?'merge':'separate',initial)
   if(probe){
    console.log('recovery panel:',await page.getByText('本机保留的记录',{exact:true}).count())
    await page.close();continue
   }
   if(legacy&&merge)expect(initial).toMatchObject({attempts:1,notes:0,vocab:0,keys:0})
   if(!merge)expect(initial).toMatchObject({attempts:0,vocab:0,notes:0,keys:0})
   if(!legacy&&merge){
    expect(initial).toEqual({...counts,keys:1})
    await expect.poll(()=>JSON.stringify(db.A.vault)).toContain('fixture-personal-key-A')
   }
   await page.goto(root+'account-test')
   await signed('A')
   const panel=page.getByTestId('retained-study')
   await expect(panel).toContainText('本机保留的记录')
   await expect(panel).toContainText('生词 1')
   await expect(panel).toContainText('笔记 1')
   await btn('导出 JSON').click()
   await page.waitForFunction(()=>!!window.recoveredExport)
   const archive=await page.evaluate(()=>window.recoveredExport)
   const written=JSON.parse(archive.data)
   expect(written.vocabBook).toHaveLength(1)
   expect(written.customNotes).toHaveLength(1)
   expect(archive.data).toContain('wordpack.learning.v2.henan-zsb')
   expect(archive.data).not.toMatch(/fixture-personal-key-A|A ONLY chat|account-A-url|example\.invalid|zhidu\.connection|zhidu\.keyMeta|access_token/)
   if(legacy||!merge){
     await page.evaluate(()=>{
      localStorage.setItem('zhidu.studio.writing.draft',JSON.stringify({text:'更新的目标草稿',updatedAt:Date.now()}))
     })
     if(process.env.ZHIDU_SHOTS&&legacy&&!merge)await page.screenshot({path:join(process.env.ZHIDU_SHOTS,'retained-records.png'),fullPage:true})
     await acceptMerge(c)
     expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('zhidu.studio.writing.draft')).text)).toBe('更新的目标草稿')
   }
   await expect.poll(async()=>await view(page)).toEqual({...counts,keys:!legacy&&merge?1:0})
   await expect.poll(()=>db.A.saves[0]?.payload?.state?.customNotes?.length).toBe(1)
   const cloud=db.A.saves[0].payload
   expect(cloud.state.vocabBook).toHaveLength(1)
   expect(cloud.state.savedCheatTips).toHaveLength(1)
   expect(cloud.state.settings.preparation.major).toBe('软件工程')
   expect(cloud.extra['wordpack.learning.v2.henan-zsb']).toContain('word1')
   expect(cloud.extra['zhidu.personal-study.v1']).toContain('作文练习')
   expect(JSON.stringify(cloud)).not.toMatch(/fixture-personal-key-A|A ONLY chat|example\.invalid|account-A-url/)
   await page.reload();await signed('A')
   expect(await view(page)).toEqual({...counts,keys:!legacy&&merge?1:0})
   await expect(page.getByText('已并入当前账号',{exact:true})).toBeVisible()
   expect(await readOriginal(page)).toEqual(original)
   await c.logout()
   await c.enter('B')
   await c.btn('先备份，分开使用').click()
   await c.signed('B')
   expect((await view(page)).attempts).toBe(0)
   expect(JSON.stringify(db.B)).not.toMatch(/word1|attempt-from-A|fixture-personal-key-A|软件工程/)
   await expect(page.getByTestId('retained-study')).toHaveCount(0)
   console.log('PASS',legacy?'upgrade from 3.19.0':'first login',merge?'merge':'separate then recover','export, counts, cloud, reboot, A→B, original databases unchanged')
   await page.close()
  }
 }
 if(probe)return
 const item=await makePage(undefined,prior)
 await item.page.evaluate(async()=>{await window.seedGuest();window.expandGuest()})
 await expect.poll(async()=> (await view(item.page)).notes).toBe(85)
 await item.enter('A')
 await item.btn('先备份，分开使用').click()
 await item.signed('A')
 const before=await readOriginal(item.page)
 await item.page.goto(root+'account-test')
 await item.signed('A')
 await expect(item.page.getByTestId('retained-study')).toContainText('生词 342')
 item.offline(true)
 await acceptMerge(item)
 await expect.poll(async()=> (await view(item.page))).toMatchObject({attempts:405,vocab:342,notes:85})
 await expect(item.page.getByText(/云端备份未成功/)).toBeVisible()
 await item.page.reload()
 await item.signed('A')
 expect(await view(item.page)).toMatchObject({attempts:405,vocab:342,notes:85})
 item.offline(false)
 await item.page.evaluate(()=>window.dispatchEvent(new Event('online')))
 await expect.poll(()=>item.db.A.saves[0]?.payload?.state?.attemptHistory.length).toBe(405)
 expect(item.db.A.saves[0].payload.state.vocabBook.length).toBe(342)
 expect(item.db.A.saves[0].payload.state.customNotes.length).toBe(85)
 expect(await readOriginal(item.page)).toEqual(before)
 console.log('PASS 405 attempts, 342 words, 85 notes, upload interrupted and retried on network recovery')
 await item.page.close()
}
