/** Synthetic images in a fresh browser. No existing profile, backend or model. */
import {chromium,expect} from '@playwright/test'
import {createServer} from 'vite'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const cacheDir=await mkdtemp(join(tmpdir(),'zhidu-image-test-'))
const harness=`
import React from 'react'
import {createRoot} from 'react-dom/client'
import {ThoughtBox} from '/src/components/SolutionNote'
import {putImage,getImages} from '/src/lib/imageStore'
import {mergeExtraValue} from '/src/lib/extraMerge'
const key='zhidu.solution.draftImages.v1'
const canvas=document.createElement('canvas')
canvas.width=canvas.height=2
const pic=canvas.toDataURL()
const ids=Array.from({length:8},(_,i)=>'pic'+i)
const db=await new Promise((yes,no)=>{
 const req=indexedDB.open('zhidu-media-images',1)
 req.onupgradeneeded=()=>req.result.createObjectStore('images')
 req.onsuccess=()=>yes(req.result)
 req.onerror=no
})
if(!localStorage.getItem(key)){
 const tx=db.transaction('images','readwrite')
 const store=tx.objectStore('images')
 for(let i=0;i<240;i++)store.put(pic,'old-'+i)
 for(const id of ids)store.put(pic,id)
 await new Promise((yes,no)=>{tx.oncomplete=yes;tx.onabort=no})
 const local=JSON.stringify({q:[...ids.slice(0,4)]})
 const backup=JSON.stringify({q:['missing',...ids.slice(3)]})
 const merged=mergeExtraValue(key,local,backup)
 localStorage.setItem(key,mergeExtraValue(key,merged,backup))
}
await putImage(pic)
window.imageCheck=async()=>{
 const count=await new Promise(yes=>{
   const req=db.transaction('images').objectStore('images').count()
   req.onsuccess=()=>yes(req.result)
 })
 const add=IDBObjectStore.prototype.add
 let refused=false
 IDBObjectStore.prototype.add=function(...args){
   const req=add.apply(this,args)
   req.addEventListener('success',()=>this.transaction.abort())
   return req
 }
 try{await putImage(pic)}catch{refused=true}
 finally{IDBObjectStore.prototype.add=add}
 return {count,refused,sent:(await getImages(ids)).length,ids:JSON.parse(localStorage.getItem(key)).q}
}
createRoot(document.getElementById('root')).render(<ThoughtBox q={{id:'q',subject:'math'}}/>)
`
const server=await createServer({configFile:false,cacheDir,logLevel:'error',server:{host:'127.0.0.1',port:0,watch:null,hmr:false},
 optimizeDeps:{entries:['src/components/SolutionNote.tsx'],include:['react','react-dom/client','react-dom','framer-motion','lucide-react','katex','@capacitor/core','@capacitor/app','canvas-confetti']},
 plugins:[{name:'draft-image-test',enforce:'pre',
   resolveId(id){if(id==='/draft-image-test.tsx')return id},
   load(id){if(id==='/draft-image-test.tsx')return harness},
   configureServer(vite){vite.middlewares.use('/test-images',(_,res)=>{
     res.setHeader('Content-Type','text/html')
     res.end('<!doctype html><meta charset="UTF-8"><div id="root"></div><script type="module" src="/draft-image-test.tsx"></script>')
   })}
 }]})
let browser
try{
 await server.listen()
 const root=server.resolvedUrls.local[0]
 browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,headless:true})
 const page=await browser.newPage({viewport:{width:390,height:844}})
 page.setDefaultTimeout(7000)
 page.on('pageerror',e=>console.error(e.message))
 await page.route('**/*',r=>r.request().url().startsWith(root)?r.continue():r.abort())
 await page.goto(root+'test-images')
 const open=()=>page.locator('.thought-toggle').click()
 const thumbs=page.locator('.thought-thumb img')
 await open()
 await expect(thumbs.first()).toBeVisible()
 const state=await page.evaluate(()=>window.imageCheck())
 console.log('initial',state,'thumbs',await thumbs.count())
 expect(state.count).toBe(249)
 expect(state.sent).toBe(6)
 expect(state.refused).toBe(true)
 await expect(thumbs).toHaveCount(8)
 await page.locator('.thought-thumb-remove').last().click()
 await expect(thumbs).toHaveCount(7)
 await page.reload()
 await open()
 await expect(thumbs).toHaveCount(7)
 const next=await page.evaluate(()=>window.imageCheck())
 expect(next.ids).toEqual(state.ids.slice(0,-1))
 expect(next.count).toBe(250)
 console.log('PASS merged image drafts display all references, preserve missing IDs, limit model input, reject failed writes and keep old local images')
}finally{await browser?.close();await server.close();await rm(cacheDir,{recursive:true,force:true})}
