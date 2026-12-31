import {mergeDailyDigest,type DailyDigest} from './dailyDigest'
import {AuthClient,type Session} from '@supabase/auth-js'
import {android,service} from './tutor'
import {validateAppState} from './storage'
import type {AppState} from '../types/storage'
import type {Settings} from './coach'
import {absorb,completed,parseThread} from './dialogue'
import {mergeStudyState} from './transfer'
import {hasPersonalPlan} from './studyPlan'
import {mergeExtraValue} from './extraMerge'
import {mergeVaultEntries,type VaultKeyEntry} from './keyVault'

export type Config={url:string;key:string}
export type Save={id:string;attempts:number;created_at:string}
const configKey='zhidu.account.server'
// Configure your own project for cloud accounts, or use local practice without one.
export const builtin:Config={
 url:import.meta.env.VITE_SUPABASE_URL || '',
 key:import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || ''
}
export function config():Config{
 if(builtin.url&&builtin.key)return builtin
 try{return JSON.parse(localStorage.getItem(configKey)||'null')||{url:'',key:''}}catch{return {url:'',key:''}}
}
const storage={
 async getItem(slot:string){return android?(await service.accountSession({slot})).value||null:sessionStorage.getItem(slot)},
 async setItem(slot:string,value:string){if(android)await service.accountSession({slot,value});else sessionStorage.setItem(slot,value)},
 async removeItem(slot:string){if(android)await service.accountSession({slot,value:''});else sessionStorage.removeItem(slot)}
}
let instance:InstanceType<typeof AuthClient>|undefined
export function auth(cfg=config()){
 if(!/^https:\/\/[a-z0-9]{8,40}\.supabase\.co$/.test(cfg.url)||!/^sb_publishable_[\w-]{12,}$/.test(cfg.key))throw Error('请填写 Supabase 项目网址和 sb_publishable_ 开头的公开密钥。')
 if(!instance||cfg.url!==config().url||cfg.key!==config().key){
  instance=new AuthClient({url:cfg.url+'/auth/v1',headers:{apikey:cfg.key},storage,storageKey:'zhidu-'+new URL(cfg.url).hostname,autoRefreshToken:false,persistSession:true,detectSessionInUrl:false})
  localStorage.setItem(configKey,JSON.stringify(cfg))
 }
 return instance
}
export async function session(){
 if(!config().url)return null
 const {data,error}=await auth().getSession()
 if(error)throw error
 return data.session
}
export async function saves(user:Session,path='?select=id,attempts,created_at&order=created_at.desc&limit=28',body?:string){
 const current=await session()
 if(!current||current.user.id!==user.user.id)throw Error('请重新登录。')
 const cfg=config()
 const result=await fetch(cfg.url+'/rest/v1/zhidu_saves'+path,{method:body?'POST':'GET',headers:{apikey:cfg.key,Authorization:'Bearer '+current.access_token,'Content-Type':'application/json',Prefer:'return=minimal'},body,credentials:'omit',redirect:'error',signal:AbortSignal.timeout(45000)})
 if(!result.ok)throw Error('云存档未完成（'+result.status+'），请检查登录、建表脚本及网络。')
 if(!body)return result.json()
}
// 每日学习摘要（zhidu_daily_digest）：按 user_id + day 主键 upsert，仅登录用户、仅本人行（RLS）。
export async function saveDailyDigest(user:Session,digest:DailyDigest){
 const current=await session()
 if(!current||current.user.id!==user.user.id)throw Error('请重新登录。')
 const cfg=config(),uid=current.user.id
 const table=cfg.url+'/rest/v1/zhidu_daily_digest'
 const where='?user_id=eq.'+encodeURIComponent(uid)+'&day=eq.'+encodeURIComponent(digest.day)
 const base={apikey:cfg.key,Authorization:'Bearer '+current.access_token,'Content-Type':'application/json'}
 async function send(suffix:string,method:string,prefer:string,body?:unknown){
  const result=await fetch(table+suffix,{method,headers:{...base,Prefer:prefer},
   credentials:'omit',redirect:'error',signal:AbortSignal.timeout(45000),
   body:body===undefined?undefined:JSON.stringify(body)})
  if(!result.ok)throw Error('每日学习摘要未上传（'+result.status+'）')
  if(prefer.includes('return=minimal'))return []
  const rows=await result.json()
  if(!Array.isArray(rows))throw Error('摘要响应格式不正确。')
  return rows as {payload:DailyDigest;updated_at:string}[]
 }
 const row={user_id:uid,day:digest.day,payload:digest,updated_at:new Date().toISOString()}
 // Insert-only first. Empty devices may create a missing row, never replace one.
 const created=await send('?on_conflict=user_id,day','POST',
  digest.attempts?'resolution=ignore-duplicates,return=representation':'resolution=ignore-duplicates,return=minimal',[row])
 if(!digest.attempts||created.length)return
 // Only update the exact version read. A simultaneous writer makes PATCH
 // affect zero rows. Read again and merge instead of losing either device.
 for(let n=0;n<5;n++){
  const [prior]=await send(where+'&select=payload,updated_at&limit=1','GET','return=representation')
  if(!prior?.updated_at||!prior.payload||prior.payload.day!==digest.day)throw Error('摘要读取不完整，稍后重试。')
  const payload=mergeDailyDigest(prior.payload,digest)
  const updated_at=new Date(Math.max(Date.now(),Date.parse(prior.updated_at)+1)).toISOString()
  const changed=await send(where+'&updated_at=eq.'+encodeURIComponent(prior.updated_at),'PATCH','return=representation',{payload,updated_at})
  if(changed.length===1)return
 }
 throw Error('多台设备正在同时同步，稍后继续补传。')
}
export const extraKeys=['zhidu.personal-study.v1','wordpack.learning.v2.henan-zsb','zhidu.wordpack.henan.v1','zhidu.solution.drafts.1',...['calculation','writing'].flatMap(k=>['zhidu.studio.'+k,'zhidu.studio.'+k+'.draft','zhidu.studio.'+k+'.saved']),...['mathA','mathB','math周测','eng英语','eng周测'].map(k=>'zhidu.deep.'+k)]
const extraMetaKey='zhidu.extraMeta.v1'
type ExtraMeta=Record<string,{hash:string;at:number}>
function hashText(s:string){let h=5381;for(let i=0;i<s.length;i++)h=((h<<5)+h)^s.charCodeAt(i);return (h>>>0).toString(36)}
function readExtraMeta():ExtraMeta{try{return JSON.parse(localStorage.getItem(extraMetaKey)||'{}')||{}}catch{return {}}}
export function snapshot(state:AppState,p:Settings,chats:boolean){
 const {metrics,causes,diagnosed,teaching,minutes,targets,feedback,notes}=p
 const meta=readExtraMeta(),now=Date.now(),extraSavedAt:Record<string,number>={}
 const extra:Record<string,string|null>={}
 for(const k of extraKeys){
  const raw=localStorage.getItem(k)
  extra[k]=raw
  const hash=raw?hashText(raw):''
  const prev=meta[k]
  const at=prev&&prev.hash===hash?prev.at:(raw?now:0)
  meta[k]={hash,at}
  if(at)extraSavedAt[k]=at
 }
 try{localStorage.setItem(extraMetaKey,JSON.stringify(meta))}catch{}
 const settings=hasPersonalPlan(state.settings)?state.settings:{...state.settings,preparation:undefined,preparationEdited:undefined}
 const payload={format:'zhidu.1',state:{...state,settings,customNotes:state.customNotes?.map(n=>({...n,imageDataUrl:undefined}))},prefs:{metrics,causes,diagnosed,teaching,minutes,targets,feedback,notes},extra,extraSavedAt,chat:chats?{math:completed('math'),eng:completed('eng')}:undefined}
 return JSON.stringify({attempts:state.attemptHistory?.length||0,payload})
}
export function restore(payload:ReturnType<typeof JSON.parse>,current:AppState,p:Settings,options?:{overwriteExtras?:boolean}){
 if(payload?.format!=='zhidu.1'||!payload.extra||!payload.prefs)throw Error('云端存档格式无法识别。')
 const incoming=validateAppState(payload.state)
 const next=mergeStudyState(current,incoming)
 const pref=payload.prefs as Settings
 const patch:Partial<Settings>={diagnosed:{...pref.diagnosed,...p.diagnosed},metrics:{...pref.metrics,...p.metrics},causes:{...pref.causes,...p.causes},feedback:{...pref.feedback,...p.feedback}}
 if(!current.attemptHistory?.length){
  next.settings={...incoming.settings}
  patch.teaching=pref.teaching;patch.notes=pref.notes;patch.targets=pref.targets
 }
 const plan=hasPersonalPlan(current.settings)?current.settings:incoming.settings
 if(hasPersonalPlan(plan)){
  next.settings={...next.settings,preparation:plan.preparation,preparationEdited:plan.preparationEdited}
  patch.minutes=plan.preparation!.minutes
 }
 const threads=payload.chat&&{math:parseThread(payload.chat.math,true),eng:parseThread(payload.chat.eng,true)}
 const changed=new Map<string,string|null>()
 const meta=readExtraMeta(),now=Date.now()
 const remoteTimes=(payload.extraSavedAt&&typeof payload.extraSavedAt==='object'?payload.extraSavedAt:{}) as Record<string,number>
 try{
  for(const k of extraKeys){
   const value=payload.extra[k]
   const localRaw=localStorage.getItem(k)
   if(typeof value!=='string'||!value)continue
   const merged=options?.overwriteExtras?value:mergeExtraValue(k,localRaw,value,meta[k]?.at||0,typeof remoteTimes[k]==='number'?remoteTimes[k]:0)
   if(merged===null)continue
   JSON.parse(merged)
   changed.set(k,localRaw)
   if(merged!==localRaw)localStorage.setItem(k,merged)
   meta[k]={hash:merged?hashText(merged):'',at:Math.max(meta[k]?.at||0,typeof remoteTimes[k]==='number'?remoteTimes[k]:0,merged===localRaw?now:0)||now}
  }
  localStorage.setItem(extraMetaKey,JSON.stringify(meta))
 }catch{
  for(const [k,v] of changed)if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v)
  throw Error('本机空间不足或备份损坏，未恢复。')
 }
 if(threads){absorb('math',threads.math);absorb('eng',threads.eng)}
 return {state:next,patch}
}

export type ModelVaultRow={profiles?:unknown;current?:unknown;keys?:Record<string,unknown>;updated_at?:string}
export type ModelVaultCurrent={api?:string;model?:string;protocol?:string;effort?:string;visionModel?:string;textOnly?:boolean}
export function currentFromSettings(p:Settings):ModelVaultCurrent{
 return {api:p.api||'',model:p.model||'',protocol:p.protocol,effort:p.effort,visionModel:p.visionModel,textOnly:p.textOnly}
}
export function mergeVaultProfiles(local:unknown,remote:unknown){
 const map=new Map<string,Record<string,unknown>>()
 for(const list of [remote,local])for(const raw of (Array.isArray(list)?list:[])){
  const item=raw&&typeof raw==='object'?raw as Record<string,unknown>:null
  if(item&&typeof item.id==='string'&&item.id)map.set(item.id,item)
 }
 return [...map.values()].slice(-24)
}
export function mergeVaultKeys(local:unknown,remote:unknown){
 const out:Record<string,string>={}
 for(const list of [remote,local])for(const [url,key] of Object.entries((list&&typeof list==='object'?list:{}) as Record<string,unknown>)){
  if(typeof key==='string'&&url.startsWith('https://')&&key.trim())out[url]=key.trim()
 }
 return out
}
export async function fetchModelVault(user:Session):Promise<ModelVaultRow|null>{
 const current=await session()
 if(!current||current.user.id!==user.user.id)throw Error('请重新登录。')
 const cfg=config()
 const result=await fetch(cfg.url+'/rest/v1/zhidu_model_vault?select=profiles,current,keys,updated_at&user_id=eq.'+encodeURIComponent(current.user.id),{
  headers:{apikey:cfg.key,Authorization:'Bearer '+current.access_token},
  credentials:'omit',redirect:'error',signal:AbortSignal.timeout(45000),
 })
 if(!result.ok)throw Error('模型配置读取失败（'+result.status+'），请检查登录或稍后重试。')
 const rows=await result.json()
 return Array.isArray(rows)&&rows[0]?rows[0] as ModelVaultRow:null
}
export async function saveModelVault(user:Session,data:{profiles:unknown[];current:ModelVaultCurrent;keys:Record<string,string|VaultKeyEntry>},check:()=>void){
 const cfg=config()
 // A stale device must merge a deletion made after its login, including a
 // deletion made between reading the remote row and sending this update.
 for(let tryNo=0;tryNo<4;tryNo++){
  check()
  const remote=await fetchModelVault(user)
  const current=await session()
  check()
  if(!current||current.user.id!==user.user.id)throw Error('请重新登录。')
  const keys=mergeVaultEntries(data.keys,remote?.keys||{})
  const profiles=mergeVaultProfiles(data.profiles,remote?.profiles)
  const previous=remote?.updated_at
  const row={user_id:current.user.id,profiles,current:data.current,keys,
   updated_at:new Date(Math.max(Date.now(),(Date.parse(previous||'')||0)+1)).toISOString()}
  const suffix=remote?'?user_id=eq.'+encodeURIComponent(user.user.id)+'&updated_at='+
   (previous?'eq.'+encodeURIComponent(previous):'is.null'):'?on_conflict=user_id'
  const result=await fetch(cfg.url+'/rest/v1/zhidu_model_vault'+suffix,{
   method:remote?'PATCH':'POST',
   headers:{apikey:cfg.key,Authorization:'Bearer '+current.access_token,'Content-Type':'application/json',
    Prefer:remote?'return=representation':'resolution=ignore-duplicates,return=representation'},
   body:JSON.stringify(remote?row:[row]),credentials:'omit',redirect:'error',signal:AbortSignal.timeout(45000),
  })
  if(!result.ok)throw Error('模型配置同步失败（'+result.status+'），请稍后重试。')
  const rows=await result.json()
  if(Array.isArray(rows)&&rows.length)return keys
 }
 throw Error('另一台设备正在更新模型连接，请稍后重试。')
}
