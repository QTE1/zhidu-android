// Only the loopback study page can submit a model request. Never log request payloads.
import {request as httpsRequest} from 'node:https'
import {lookup} from 'node:dns/promises'
import {BlockList,isIP} from 'node:net'

const reserved=new BlockList()
for(const [net,prefix] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',3]])reserved.addSubnet(net,prefix)
const limit=8_000_000
async function read(stream){
  const chunks=[]
  let size=0
  for await(const part of stream){
    if((size+=part.length)>limit)throw Error('size')
    chunks.push(part)
  }
  return Buffer.concat(chunks).toString('utf8')
}
async function target(raw,listing){
  const u=new URL(raw)
  const validPath=listing ? /\/models$/.test(u.pathname)&&[...u.searchParams.keys()].every(k=>['pageToken','after_id','after'].includes(k)) : !u.search&&/\/(?:chat\/completions|responses|messages|models\/[\w.-]+:generateContent)$/.test(u.pathname)
  if(u.protocol!=='https:'||u.username||u.password||u.hash||isIP(u.hostname)||u.hostname.includes(':')||!u.hostname.includes('.')||!validPath)throw Error('url')
  const candidates=await lookup(u.hostname,{all:true})
  const address=candidates.find(a=>a.family===4&&!reserved.check(a.address))||
    candidates.find(a=>a.family===6&&/^[23][a-f0-9]{3}:/i.test(a.address)&&!/^200[12]:/i.test(a.address))
  if(!address)throw Error('blocked')
  return {u,address}
}
export async function relay(req,res){
  const send=(status,body)=>{if(!res.destroyed&&!res.headersSent)res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}).end(JSON.stringify(body))}
  const host=req.headers.host
  if(!['127.0.0.1:4173','localhost:4173'].includes(host)||req.headers.origin!=='http://'+host||req.headers['x-zhidu-client']!=='1'||req.method!=='POST'||req.socket.remoteAddress!=='127.0.0.1')return send(403,{error:'origin'})
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),95000)
  res.once('close',()=>controller.abort())
  try{
    const {url,data,auth,protocol,method='POST'}=JSON.parse(await read(req))
    const listing=method==='GET'
    if((!listing&&(method!=='POST'||typeof data!=='string'))||typeof auth!=='string'||!/^[\x20-\x7e]+$/.test(auth)||!['chat','responses','anthropic','gemini'].includes(protocol))throw Error('url')
    const {u,address}=await target(url,listing)
    const headers={'Accept':'application/json, text/event-stream','Accept-Encoding':'identity'}
    if(!listing){headers['Content-Type']='application/json';headers['Content-Length']=Buffer.byteLength(data)}
    if(protocol==='anthropic'){headers['x-api-key']=auth;headers['anthropic-version']='2023-06-01'}
    else if(protocol==='gemini')headers['x-goog-api-key']=auth
    else headers.Authorization='Bearer '+auth
    const upstream=await new Promise((resolve,reject)=>{
      const stream=httpsRequest({method,hostname:address.address,servername:u.hostname,port:u.port||443,path:u.pathname+u.search,
        agent:false,headers:{...headers,Host:u.host},signal:controller.signal},resolve)
      stream.on('error',reject)
      stream.end(listing?undefined:data)
    })
    const body=await read(upstream)
    send(200,{status:upstream.statusCode,body,retryAfter:upstream.headers["retry-after"]})
  }catch(e){
    const reason=controller.signal.aborted?'timeout':['size','url','blocked'].includes(e.message)?e.message:
      ['ENOTFOUND','EAI_AGAIN'].includes(e.code)?'dns':/TLS|CERT|SSL|VERIFY/.test(e.code||'')?'tls':'network'
    send(502,{error:reason})
  }finally{clearTimeout(timer)}
}
