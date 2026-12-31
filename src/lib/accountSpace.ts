import type {AppState} from '../types/storage'
import {STORAGE_KEY} from '../types/storage'
import type {Settings} from './coach'
import {bigStateReady,flushBigSync,saveLocalSnapshot} from './bigState'
import {persistStudyUnion,readRetainedCollections} from './bigStore'
import {extraKeys} from './account'
import {mergeExtraValue} from './extraMerge'
import {refreshSolutionDrafts} from './solutionNotes'
import {createDefaultAppState,validateAppState} from './storage'
import {mergeStudyState} from './transfer'
import {hasPersonalPlan} from './studyPlan'

// The vault owner is cleared on logout. The study owner must survive it.
export const OWNER='zhidu.study.owner.v1'
export const VAULT_OWNER='zhidu.vault.activeUid'
export const LOGIN_PENDING='zhidu.study.loginPending.v1'
export const LOGOUT_PENDING='zhidu.study.logoutPending.v1'
const SLOT='zhidu.study.slot.v1'
const TRANSFER='zhidu.study.transfer.v1'
const AUTO='zhidu.account.auto'
const OLD_LOCAL='@unclaimed'
const guestId=(id:string)=>id===OLD_LOCAL||id.startsWith(OLD_LOCAL+':')
const appliedKey=(id:string)=>'zhidu.study.applied.v2.'+id
const reservedKey=(id:string)=>'zhidu.study.reserved.v2.'+id
export const pendingCloudKey=(uid:string)=>'zhidu.study.needsBackup.v2.'+uid
const shared=/^zhidu\.(?:account\.server$|welcome\.|updates\.|repo$|study\.|vault\.|account\.auto$|connection\.|dailyDigest\.(?:pending|sent)\.)/
const personal=(k:string)=>k===STORAGE_KEY||k==='wordpack.learning.v2.henan-zsb'||(k.startsWith('zhidu.')&&!shared.test(k))
export function studyOwner(){
  return localStorage.getItem(OWNER)||localStorage.getItem(VAULT_OWNER)||localStorage.getItem(AUTO)||''
}
export function switchInProgress(){
  return !!localStorage.getItem(TRANSFER)
}
export function canSyncAccount(uid:string){
  return !!uid && studyOwner()===uid && localStorage.getItem(VAULT_OWNER)===uid &&
    !localStorage.getItem(LOGOUT_PENDING)&&!localStorage.getItem(TRANSFER)
}
export function hasLocalStudy(s:AppState,p:Settings){
  return !!(s.attemptHistory?.length||s.customNotes?.length||s.vocabBook?.length||s.mockHistory?.length||
    s.savedCheatTips?.length||hasPersonalPlan(s.settings)||s.pinnedFormulaIds?.length||s.diagnostics?.length||
    Object.keys(s.progressMap||{}).length||p.profiles?.length||p.api||p.notes||
    Object.keys(localStorage).some(k=>/^zhidu\.(studio\.|deep\.|session\.2|solution\.draft|mock\.session|personal-study|wordpack\.|keyMeta)/.test(k)||k==='wordpack.learning.v2.henan-zsb'))
}
type Parked = {id:string; slot:string; keys:Record<string,string>; state:AppState; at:number}
type Pending = {uid:string; from:string; merge:boolean}
function parked(id:string,save?:Parked):Promise<Parked|undefined>{
  return new Promise((resolve,reject)=>{
    const fail=()=>reject(Error('无法安全保存本机学习记录，已暂停切换账号。请检查存储空间后重试。'))
    const req=indexedDB.open('zhidu_account_spaces',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('study',{keyPath:'id'})
    req.onerror=req.onblocked=fail
    req.onsuccess=()=>{
      const db=req.result
      try{
        const tx=db.transaction('study',save?'readwrite':'readonly')
        const store=tx.objectStore('study')
        // Guest snapshots are append-only, including the original v3.19.0 record.
        const read=save?(guestId(id)?store.add(save):store.put(save)):store.get(id)
        tx.oncomplete=()=>{db.close();resolve(save||read.result)}
        tx.onabort=tx.onerror=()=>{db.close();fail()}
      }catch{db.close();fail()}
    }
  })
}
function readPersonal(){
  return Object.fromEntries(Object.keys(localStorage).filter(personal).map(k=>[k,localStorage.getItem(k)!]))
}
function install(keys:Record<string,string>){
  // Only detach keys already parked in a committed local snapshot. Never
  // clear the whole origin, IndexedDB, or another app's storage.
  for(const k of Object.keys(localStorage))if(personal(k)&&!Object.hasOwn(keys,k))localStorage.removeItem(k)
  for(const [k,v] of Object.entries(keys))if(personal(k))localStorage.setItem(k,v)
}
export type SwitchChoice='separate'|'merge'|'cancel'
export function chooseStudySpace(known:boolean):Promise<SwitchChoice>{
  return new Promise(resolve=>{
    const box=document.createElement('dialog')
    box.className='z-sheet z-confirm account-space-choice'
    box.setAttribute('aria-label','本机学习记录归属')
    const body=document.createElement('div')
    const title=document.createElement('strong')
    title.textContent=known?'这台设备有其他账号的记录':'要把本机学习记录并入你的账号吗？'
    const msg=document.createElement('p')
    msg.textContent=known
     ?'建议分开使用。原记录保存在本机，登录原账号可继续使用。只有确认两边记录都属于你时，才选择并入学习记录。不会转移原账号的密钥、聊天或模型连接。'
     :'并入后，作答、生词、笔记、红宝书、计划与草稿会合并，本机已填的主模型密钥也会同步到该账号。聊天和模型配置不会并入。选择分开使用会清除未归属的本机密钥，学习记录保存在本机，可从「账号与备份 → 本机保留的记录」找回或导出。'
    body.append(title,msg)
    const actions=known
     ? [['separate','先备份，分开使用'],['merge','仅并入学习记录'],['cancel','取消登录']]
     : [['merge','并入我的账号'],['separate','先备份，分开使用'],['cancel','取消登录']]
    for(const [key,label] of actions){
      const b=document.createElement('button')
      b.type='button';b.textContent=label;b.onclick=()=>box.close(key);body.append(b)
    }
    box.append(body)
    document.body.append(box)
    box.onclose=()=>{const v=box.returnValue;box.remove();resolve(v==='separate'||v==='merge'?v:'cancel')}
    box.showModal()
  })
}

// Switch the whole workspace before reloading. The old IndexedDB remains intact,
// including full answer history, vocab, notes, and dialogue beyond the small local slice.
export async function switchStudySpace(uid:string,from:string,merge:boolean,state:AppState,p:Settings,clearKeys:()=>Promise<void>){
  await flushBigSync()
  if(!bigStateReady())throw Error('本机完整存档尚未就绪，未切换账号。请重启后重试。')
  // An upgrade can go straight to a different login without opening Backup.
  // Bind the old guest copy while the outgoing workspace is still active.
  if(from&&from===studyOwner()&&!localStorage.getItem(reservedKey(OLD_LOCAL))&&await parked(OLD_LOCAL))
    reserveLegacyGuest()
  const source=from||((await parked(OLD_LOCAL))?OLD_LOCAL+':'+Date.now():OLD_LOCAL)
  const current=readPersonal()
  const slot=localStorage.getItem(SLOT)||''
  const outgoing:Parked={id:source,slot,keys:{...current,'zhidu.coach.2':JSON.stringify(p)},state,at:Date.now()}
  await parked(source,outgoing)
  const target=await parked(uid)
  const nextSlot=target?.slot??('space_'+uid)
  if(nextSlot===slot)throw Error('无法区分本机存档，已停止同步。')
  const next={...target?.keys}
  const keepGuestKeys=!from&&merge&&!studyOwner()&&!localStorage.getItem(VAULT_OWNER)
  if(keepGuestKeys){
    // Secrets remain in the Android keystore. Only their per-URL timestamps
    // are preserved in web storage; the active chat connection is not copied.
    if(current['zhidu.keyMeta.v1'])next['zhidu.keyMeta.v1']=current['zhidu.keyMeta.v1']
  }else await clearKeys()
  // The journal blocks all network writes if the app closes during the swap.
  localStorage.setItem(TRANSFER,JSON.stringify({uid,from:source,merge}))
  try{
    install(next)
    localStorage.setItem(SLOT,nextSlot)
    localStorage.setItem(OWNER,uid)
    localStorage.setItem(VAULT_OWNER,uid)
    localStorage.setItem(LOGIN_PENDING,JSON.stringify({uid,from:source,merge}))
    if(guestId(source))localStorage.setItem(reservedKey(source),uid)
    localStorage.removeItem(TRANSFER)
  }catch(e){
    install(current)
    localStorage.setItem(SLOT,slot)
    localStorage.setItem(OWNER,from)
    localStorage.removeItem(VAULT_OWNER)
    localStorage.removeItem(LOGIN_PENDING)
    localStorage.removeItem(TRANSFER)
    throw e
  }
}
export async function recoverInterruptedSwitch(){
  const raw=localStorage.getItem(TRANSFER)
  if(!raw)return
  const {from}=JSON.parse(raw) as Pending
  const prev=await parked(from)
  if(!prev)throw Error('无法读取切换前的本机备份，已停止同步。')
  install(prev.keys)
  localStorage.setItem(SLOT,prev.slot)
  localStorage.setItem(OWNER,guestId(from)?'':from)
  localStorage.removeItem(VAULT_OWNER)
  localStorage.removeItem(LOGIN_PENDING)
  localStorage.removeItem(TRANSFER)
}

export type RetainedStudy = {
  id:string;at:number;merged:boolean;attempts:number;notes:number;words:number;tips:number
  redbook:number;plans:number;extras:number
}
const localOnlyKeys=['zhidu.solution.draftImages.v1','zhidu.session.2math','zhidu.session.2eng','zhidu.mock.session.v1']
const studyKeys=[...extraKeys,...localOnlyKeys]
function parseObject(raw?:string|null):Record<string,any>{
  try{const obj=JSON.parse(raw||'{}');return obj&&typeof obj==='object'&&!Array.isArray(obj)?obj:{}}
  catch{return {}}
}
// 3.19.0 did not persist who separated the guest snapshot. Use the existing
// workspace owner, never an incoming login or a caller-supplied user ID.
// Keep the original IndexedDB record byte-for-byte intact.
function reserveLegacyGuest(){
  const owner=studyOwner()
  if(owner&&!switchInProgress()&&!localStorage.getItem(appliedKey(OLD_LOCAL))&&!localStorage.getItem(reservedKey(OLD_LOCAL)))
    localStorage.setItem(reservedKey(OLD_LOCAL),owner)
}
function mayReadGuest(id:string,uid:string){
  if(!guestId(id)||!canSyncAccount(uid))return false
  if(id===OLD_LOCAL)reserveLegacyGuest()
  const owner=localStorage.getItem(appliedKey(id))||localStorage.getItem(reservedKey(id))
  return owner===uid
}
async function guestNames(){
  if(typeof indexedDB==='undefined')return []
  if(typeof indexedDB.databases==='function'){
    const list=await indexedDB.databases()
    if(!list.some(row=>row.name==='zhidu_account_spaces'))return []
  }
  return new Promise<string[]>((resolve,reject)=>{
    const req=indexedDB.open('zhidu_account_spaces')
    let missing=false
    req.onupgradeneeded=()=>{missing=true;req.transaction?.abort()}
    req.onerror=()=>missing?resolve([]):reject(Error('无法读取本机保留的记录。'))
    req.onsuccess=()=>{
      const db=req.result
      if(!db.objectStoreNames.contains('study')){db.close();resolve([]);return}
      const tx=db.transaction('study','readonly')
      const keys=tx.objectStore('study').getAllKeys()
      tx.oncomplete=()=>{db.close();resolve(keys.result.filter((k):k is string=>typeof k==='string'&&guestId(k)))}
      tx.onabort=()=>{db.close();reject(Error('读取备份目录失败。'))}
    }
  })
}

// A backup is data, never a list of localStorage instructions. Only known
// learning keys are admitted. Do not copy a profile, connection, chat, token,
// key metadata, login marker or any pending upload into a different account.
async function readSource(id:string){
  const source=await parked(id)
  if(!source||source.id!==id)throw Error('本机没有找到对应的保留记录。')
  let state=validateAppState(source.state)
  if(guestId(id)&&source.slot===''&&localStorage.getItem(SLOT)){
    const legacy=await readRetainedCollections()
    if(legacy)state=mergeStudyState(state,{...createDefaultAppState(),...legacy})
  }
  const keys:Record<string,string>={}
  for(const k of studyKeys){
    const value=source.keys?.[k]
    if(typeof value==='string'&&value)keys[k]=value
  }
  const prefs=parseObject(source.keys?.['zhidu.coach.2'])
  const {metrics,causes,diagnosed,teaching,minutes,targets,feedback,notes}=prefs
  return {state,keys,prefs:{metrics,causes,diagnosed,teaching,minutes,targets,feedback,notes},
    times:parseObject(source.keys?.['zhidu.extraMeta.v1']),at:source.at}
}

export async function listRetainedStudy(uid:string):Promise<RetainedStudy[]>{
  const rows:RetainedStudy[]=[]
  for(const id of await guestNames()){
    if(!mayReadGuest(id,uid))continue
    const {state:s,keys,at}=await readSource(id)
    const personal=parseObject(keys['zhidu.personal-study.v1'])
    rows.push({id,at,merged:!!localStorage.getItem(appliedKey(id)),attempts:s.attemptHistory?.length||0,
     notes:s.customNotes?.length||0,words:s.vocabBook.length,tips:s.savedCheatTips.length,
     redbook:Object.keys(parseObject(keys['wordpack.learning.v2.henan-zsb']).entries||{}).length,
     plans:(personal.mistakes?.length||0)+Object.keys(personal.essays||{}).length,
     extras:Object.keys(keys).length})
  }
  return rows.sort((a,b)=>b.at-a.at)
}

export async function exportRetainedStudy(id:string,uid:string){
  if(!mayReadGuest(id,uid))throw Error('请使用原账号查看这份记录。')
  const {state,keys,prefs,at}=await readSource(id)
  if(!mayReadGuest(id,uid))throw Error('账号已改变。')
  // Root fields are valid AppState so the standard JSON importer can read
  // the main collections. Additional items are explicitly namespaced.
  return JSON.stringify({...state,retainedStudy:{version:1,at,keys,prefs}},null,2)
}

export function pendingStudy(uid:string):Pending|undefined{
  const raw=localStorage.getItem(LOGIN_PENDING)
  if(!raw)return
  const job=JSON.parse(raw) as Pending
  if(job.uid!==uid||!job.from||typeof job.from!=='string'||typeof job.merge!=='boolean')
    throw Error('待恢复存档与当前账号不一致，已停止同步。')
  return job
}

function buildLearningPatch(p:Settings,source:ReturnType<typeof parseObject>){
  const patch:Partial<Settings>={
    metrics:{...source.metrics,...p.metrics},diagnosed:{...source.diagnosed,...p.diagnosed},
    causes:{...source.causes,...p.causes},feedback:{...source.feedback,...p.feedback},
  }
  if(!p.notes&&typeof source.notes==='string')patch.notes=source.notes
  if(!p.teaching&&source.teaching)patch.teaching=source.teaching
  if(!p.targets.some(Boolean)&&Array.isArray(source.targets)&&source.targets.length===2)patch.targets=source.targets as [string,string]
  if(p.minutes===20&&Number.isFinite(source.minutes))patch.minutes=source.minutes
  return patch
}

async function combineSource(id:string,uid:string,local:AppState,p:Settings,guard:()=>void){
  guard()
  if(guestId(id)&&!mayReadGuest(id,uid))throw Error('这份保留记录属于其他账号。')
  if(guestId(id)&&localStorage.getItem(appliedKey(id)))return null
  await flushBigSync()
  if(!bigStateReady())throw Error('记录库暂不可用。原备份未变，请重启后再试。')
  const source=await readSource(id)
  guard()
  const state=mergeStudyState(local,source.state)
  if(!hasPersonalPlan(local.settings)&&hasPersonalPlan(source.state.settings))
    state.settings={...state.settings,preparation:source.state.settings.preparation,preparationEdited:source.state.settings.preparationEdited}
  const patch=buildLearningPatch(p,source.prefs)
  const staged:Record<string,string>={}
  const meta=parseObject(localStorage.getItem('zhidu.extraMeta.v1'))
  for(const [k,raw] of Object.entries(source.keys)){
    const current=localStorage.getItem(k)
    try{JSON.parse(raw);if(current)JSON.parse(current)}
    catch{throw Error('一项学习记录无法解析，未覆盖现有存档。可先导出原备份。')}
    // When neither side records a timestamp, keep the target's existing value.
    const theirs=Number(source.times[k]?.at)||0
    const own=Number(meta[k]?.at)||0
    const merged=mergeExtraValue(k,current,raw,own,own?theirs:0)
    if(merged!=null&&merged!==current)staged[k]=merged
  }
  staged['zhidu.coach.2']=JSON.stringify({...p,...patch})
  saveLocalSnapshot(state,{getItem:()=>null,setItem:(key,value)=>{staged[key]=value}})
  if(!staged[STORAGE_KEY])throw Error('本机存储空间不足，未写入。')
  // Persist first, with upsert only. Never call replaceBigState or clear/delete
  // a collection. A failed or interrupted merge can be retried by stable ids.
  guard()
  await persistStudyUnion(state)
  guard()
  const prior=new Map<string,string|null>()
  try{
    localStorage.setItem(pendingCloudKey(uid),'1')
    for(const [key,value] of Object.entries(staged)){
      prior.set(key,localStorage.getItem(key))
      localStorage.setItem(key,value)
    }
    if(guestId(id))localStorage.setItem(appliedKey(id),uid)
  }catch{
    for(const [key,value] of [...prior].reverse()){
      if(value===null)localStorage.removeItem(key)
      else localStorage.setItem(key,value)
    }
    throw Error('本机无法写入，原备份仍保留。请腾出空间后重试。')
  }
  refreshSolutionDrafts()
  return {state,patch}
}

export async function importRetainedStudy(id:string,uid:string,local:AppState,p:Settings,guard:()=>void){
  if(!guestId(id)||!canSyncAccount(uid))throw Error('请先登录目标账号。')
  return combineSource(id,uid,local,p,guard)
}
export async function consumePendingStudy(uid:string,local:AppState,p:Settings,guard:()=>void){
  const job=pendingStudy(uid)
  if(!job)return null
  const result=job.merge?await combineSource(job.from,uid,local,p,guard):null
  guard()
  localStorage.removeItem(LOGIN_PENDING)
  return result
}
