import {expect,it,vi} from 'vitest'
const m=vi.hoisted(()=>({request:vi.fn(),stop:vi.fn(async(_p?:unknown)=>{})}))
vi.mock('../../src/lib/tutor',()=>({android:true,service:{request:(p:unknown)=>m.request(p),stop:(p:unknown)=>m.stop(p)}}))
import {appVersion,getLatest,mirrorBase} from '../../src/lib/githubRelease'
const repo='QTE1/zhidu-android'
const nextParts=appVersion.split('.').map(Number);nextParts[2]+=1
const nextVersion=nextParts.join('.'),nextTag='v'+nextVersion
const afterTag='v'+[nextParts[0],nextParts[1],nextParts[2]+1].join('.')
const mirrorApk=mirrorBase+'Zhidu-'+nextVersion+'.apk'
const mirror={version:nextVersion,apk:mirrorApk}
const apk='https://github.com/'+repo+'/releases/download/'+nextTag+'/Zhidu-'+nextVersion+'.apk'
const atom='<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom"><entry><id>tag:github.com,2008:Repository/1503888494/'+nextTag+'</id><title>'+nextTag+'</title></entry></feed>'
const rest={ok:true,status:200,json:async()=>({tag_name:nextTag,assets:[{name:'Zhidu-'+nextVersion+'.apk',browser_download_url:apk}]})}
const fail={ok:false,status:404,json:async()=>({})}
it('uses the domestic Supabase mirror first without touching native GitHub or the REST API',async()=>{
 const f=vi.fn().mockResolvedValue({ok:true,status:200,json:async()=>mirror}); vi.stubGlobal('fetch',f)
 m.request.mockReset()
 const r=await getLatest(repo,new AbortController().signal)
 expect(r).toEqual({tag:nextTag,url:mirrorApk})
 expect(f).toHaveBeenCalledTimes(1)
 const u=new URL(f.mock.calls[0][0])
 expect(u.origin+u.pathname).toBe(mirrorBase+'latest.json')
 expect(u.searchParams.has('t')).toBe(true)
 expect(m.request).not.toHaveBeenCalled()
 vi.unstubAllGlobals()
})
it('falls back to the native Atom feed when the mirror cannot be read',async()=>{
 const f=vi.fn().mockResolvedValue(fail); vi.stubGlobal('fetch',f)
 m.request.mockReset(); m.request.mockResolvedValueOnce({status:200,body:atom})
 const r=await getLatest(repo,new AbortController().signal)
 expect(r).toEqual({tag:nextTag,url:apk})
 expect(f).toHaveBeenCalledTimes(1)
 expect(m.request.mock.calls[0][0]).toMatchObject({url:'https://github.com/'+repo+'/releases.atom',method:'GET',auth:''})
 vi.unstubAllGlobals()
})
it('falls back to the REST API when both the mirror and the feed fail',async()=>{
 const f=vi.fn().mockResolvedValueOnce(fail).mockResolvedValueOnce(rest); vi.stubGlobal('fetch',f)
 m.request.mockReset(); m.request.mockResolvedValueOnce({status:502,body:'bad gateway'})
 const r=await getLatest(repo,new AbortController().signal)
 expect(r.url).toBe(apk)
 expect(f).toHaveBeenCalledTimes(2)
 expect(m.request).toHaveBeenCalledTimes(1)
 vi.unstubAllGlobals()
})
it('skips the mirror for a custom repository',async()=>{
 const f=vi.fn(); vi.stubGlobal('fetch',f)
 const custom='other/zhidu-android',customAtom=atom.replace(new RegExp(nextTag.replace(/\./g,'\\.'),'g'),afterTag)
 m.request.mockReset(); m.request.mockResolvedValueOnce({status:200,body:customAtom})
 const r=await getLatest(custom,new AbortController().signal)
 expect(r.tag).toBe(afterTag)
 expect(f).not.toHaveBeenCalled()
 vi.unstubAllGlobals()
})
it('surfaces the rate-limit message only when all paths fail',async()=>{
 const f=vi.fn().mockResolvedValueOnce(fail).mockResolvedValueOnce({ok:false,status:403}); vi.stubGlobal('fetch',f)
 m.request.mockReset(); m.request.mockRejectedValueOnce(new Error('请求中断，请检查手机网络或更换服务地址。'))
 await expect(getLatest(repo,new AbortController().signal)).rejects.toThrow('GitHub 暂时限制了访问频率')
 vi.unstubAllGlobals()
})
it('stops without falling back when the signal is aborted',async()=>{
 const c=new AbortController(),f=vi.fn().mockResolvedValue(fail); vi.stubGlobal('fetch',f)
 m.request.mockReset(); m.request.mockImplementationOnce(async()=>{c.abort();return {status:200,body:atom}})
 await expect(getLatest(repo,c.signal)).rejects.toThrow('已停止')
 expect(m.request).toHaveBeenCalledTimes(1)
 vi.unstubAllGlobals()
})