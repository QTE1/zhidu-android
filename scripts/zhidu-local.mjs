import {execFile} from 'node:child_process'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {resolve,extname,sep} from 'node:path'
const root=fileURLToPath(new URL('../dist/',import.meta.url))
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.woff':'font/woff','.png':'image/png','.ttf':'font/ttf'}
const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('X-Frame-Options','DENY')
  try{
    if(!['localhost:4173','127.0.0.1:4173'].includes(req.headers.host))return res.writeHead(403).end()
    if(req.url==='/__zhidu/infer'){
      const {relay}=await import('./zhidu-relay.mjs')
      return await relay(req,res)
    }
    if(req.url==='/__zhidu/health')return res.writeHead(200,{'Content-Type':'text/plain'}).end('zhidu-local')
    if(!['GET','HEAD'].includes(req.method))return res.writeHead(405).end()
    const path=decodeURIComponent(new URL(req.url,'http://127.0.0.1:4173').pathname)
    const file=resolve(root,path==='/'?'index.html':'.'+path)
    if(!file.startsWith(resolve(root)+sep))return res.writeHead(403).end()
    let data=await readFile(file)
    if(file===resolve(root,'index.html'))data=Buffer.from(data.toString().replace('<head>','<head><meta name="zhidu-relay" content="local">'))
    res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream'}).end(data)
  }catch{if(!res.headersSent)res.writeHead(404);res.end()}
})
server.on('error',e=>{console.error(e.code==='EADDRINUSE'?'Port 4173 is in use.':e.code);process.exitCode=1})
server.listen(4173,'127.0.0.1',()=>{console.log('Zhidu  http://127.0.0.1:4173/');if(process.argv.includes('--open'))execFile('explorer.exe',['http://127.0.0.1:4173/'])})
