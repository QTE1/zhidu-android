import {android,service} from './tutor'
export const appVersion=import.meta.env.VITE_ZHIDU_ANDROID_VERSION || '3.22.1'
export const defaultRepo:string=import.meta.env.VITE_ZHIDU_RELEASE_REPO || 'QTE1/zhidu-android'
export const mirrorRepo='QTE1/zhidu-android'
export const mirrorBase='https://rzrkqyxjftbeuhwhrrmw.supabase.co/storage/v1/object/public/zhidu-releases/'
export function validRepo(repo:string){
 return /^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_][\w.-]{0,99}$/i.test(repo)
}
function version(input:string){
 const m=/^v?(\d{1,6})\.(\d{1,6})(?:\.(\d{1,6}))?$/.exec(input)
 if(!m)throw Error('发行标签应为 v主版本.次版本.修订号。')
 return [+m[1],+m[2],Number(m[3]||0)]
}
export function isNewerVersion(tag:string,current=appVersion){
 try{
  const next=version(tag),local=version(current)
  return (next.map((v,i)=>v-local[i]).find(n=>n!==0)||0)>0
 }catch{return false}
}
type Published={tag_name:string;draft?:boolean;prerelease?:boolean;assets?:Array<{name:string;browser_download_url:string;state?:string}>}
export function parseRelease(repo:string,release:Published,current=appVersion){
 if(!validRepo(repo)||!release||release.draft||release.prerelease)throw Error('未找到有效的正式发行版。')
 const next=version(release.tag_name),local=version(current)
 const newer=(next.map((v,i)=>v-local[i]).find(n=>n!==0)||0)>0
 const assets=release.assets?.filter(a=>typeof a.name==='string'&&/\.apk$/i.test(a.name)&&(!a.state||a.state==='uploaded'))||[]
 const file=assets.find(a=>a.name==='Zhidu-'+next.join('.')+'.apk')||(assets.length===1?assets[0]:null)
 if(!file||typeof file.browser_download_url!=='string')throw Error('没有找到唯一的正式 APK。')
 const url=new URL(file.browser_download_url)
 const prefix='/'+repo+'/releases/download/'+release.tag_name+'/'
 if(url.origin!=='https://github.com'||url.username||url.password||url.search||url.hash||
   url.pathname.slice(0,prefix.length).toLowerCase()!==prefix.toLowerCase()||
   /[\\/]/.test(file.name)||decodeURIComponent(url.pathname.slice(prefix.length))!==file.name)
   throw Error('下载地址与仓库或版本不匹配。')
 return {tag:release.tag_name,url:newer?url.href:''}
}
// The Atom feed is served like an ordinary page and is not subject to the REST API's
// hourly quota, which mobile carriers exhaust quickly because whole networks share one IP.
export function feedRelease(repo:string,xml:string):Published{
 const entries=xml.match(/<entry>[\s\S]*?<\/entry>/g)||[]
 for(const entry of entries){
  const id=/<id>tag:github\.com,2008:Repository\/\d+\/([^<]+)<\/id>/.exec(entry)
  const tag=id?id[1]:''
  const m=/^v?(\d{1,6})\.(\d{1,6})(?:\.(\d{1,6}))?$/.exec(tag)
  if(!m)continue
  const name='Zhidu-'+[+m[1],+m[2],Number(m[3]||0)].join('.')+'.apk'
  return {tag_name:tag,assets:[{name,browser_download_url:'https://github.com/'+repo+'/releases/download/'+tag+'/'+name}]}
 }
 throw Error('未找到有效的正式发行版。')
}
async function fromFeed(repo:string,signal:AbortSignal){
 const id='release-'+Date.now()+'-'+Math.random()
 const cancel=()=>{void service.stop({id}).catch(()=>{})}
 signal.addEventListener('abort',cancel)
 try{
  const reply=await service.request({url:'https://github.com/'+repo+'/releases.atom',method:'GET',auth:'',id})
  if(signal.aborted)throw Error('已停止')
  if(reply.status!==200||!reply.body)throw Error('订阅源暂时无法读取。')
  return parseRelease(repo,feedRelease(repo,reply.body))
 }finally{signal.removeEventListener('abort',cancel)}
}
type MirrorDoc={version?:unknown;apk?:unknown}
// The built-in release is mirrored in the project's own Supabase Storage, which is
// reachable on mainland mobile networks without a proxy or GitHub API quota.
export function mirrorRelease(repo:string,doc:unknown,current=appVersion){
 if(!validRepo(repo)||repo.toLowerCase()!==mirrorRepo.toLowerCase())throw Error('更新镜像仅用于内置仓库。')
 if(!doc||typeof doc!=='object'||Array.isArray(doc))throw Error('更新镜像内容无效。')
 const raw=doc as MirrorDoc
 if(typeof raw.version!=='string'||typeof raw.apk!=='string')throw Error('更新镜像缺少版本信息。')
 const next=version(raw.version),tag='v'+next.join('.')
 const expected=mirrorBase+'Zhidu-'+next.join('.')+'.apk'
 if(raw.apk!==expected)throw Error('下载地址与版本不匹配。')
 return {tag,url:isNewerVersion(tag,current)?expected:''}
}
async function fromMirror(repo:string,signal:AbortSignal){
 const response=await fetch(mirrorBase+'latest.json?t='+Date.now(),{
  signal,credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store'
 })
 if(!response.ok)throw Error('更新镜像暂时无法读取。')
 return mirrorRelease(repo,await response.json())
}
export async function getLatest(repo:string,signal:AbortSignal){
 if(!validRepo(repo))throw Error('请填写 GitHub 用户名/仓库名。')
 if(repo.toLowerCase()===mirrorRepo.toLowerCase()){
  try{return await fromMirror(repo,signal)}
  catch(e){
   if(signal.aborted)throw Error('已停止')
  }
 }
 if(android){
  try{return await fromFeed(repo,signal)}
  catch(e){
   if(signal.aborted)throw Error('已停止')
  }
 }
 const response=await fetch('https://api.github.com/repos/'+repo+'/releases/latest',{
  signal,credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',headers:{Accept:'application/vnd.github+json'}
 })
 if(response.status===404)throw Error('没有找到公开发行版，请稍后重试。')
 if([403,429].includes(response.status))throw Error('GitHub 暂时限制了访问频率，请稍后再试。')
 if(!response.ok)throw Error('检查未完成，请检查网络。')
 return parseRelease(repo,await response.json())
}
