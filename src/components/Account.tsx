import {appVersion,defaultRepo,getLatest,isNewerVersion,mirrorBase,mirrorRepo} from '../lib/githubRelease'
import {useEffect,useRef,useState,type Dispatch,type SetStateAction} from 'react'
import {createPortal} from 'react-dom'
import type {Session} from '@supabase/auth-js'
import type {Settings} from '../lib/coach'
import type {AppState} from '../types/storage'
import {auth,builtin,config,saves,session,snapshot,restore,currentFromSettings,mergeVaultProfiles,fetchModelVault,saveModelVault,saveDailyDigest,type Save,type ModelVaultCurrent} from '../lib/account'
import {createDailyDigestSync} from '../lib/dailyDigest'
import {mergeVaultEntries} from '../lib/keyVault'
import {reserveLegacyConnections} from '../lib/connectionScope'
import {hasPersonalPlan} from '../lib/studyPlan'
import {OWNER,VAULT_OWNER,LOGIN_PENDING,LOGOUT_PENDING,studyOwner,canSyncAccount,hasLocalStudy,chooseStudySpace,switchStudySpace,consumePendingStudy,recoverInterruptedSwitch} from '../lib/accountSpace'
import {confirmAction} from './Sheets'
import {saveTextDocument} from '../lib/documentExport'
import {listRetainedStudy,importRetainedStudy,exportRetainedStudy,pendingStudy,pendingCloudKey,type RetainedStudy} from '../lib/accountSpace'
import {errorText} from './Learning'
import {android,service,exportKeys,applyVaultEntries,exportVaultEntries,clearAccountKeysForLogout} from '../lib/tutor'
const autoKey='zhidu.account.auto',digestKey='zhidu.lastBackupDigest'
// Cheap fingerprint of a backup body so an unchanged state is not uploaded again after a restart.
function digest(text:string){
 let h=2166136261
 for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619)
 return (h>>>0).toString(16)+':'+text.length
}
export function useAccount(state:AppState,p:Settings,update:Dispatch<SetStateAction<AppState>>,change:(p:Partial<Settings>)=>void,ready:boolean,visible:boolean){
 const [cfg,configure]=useState(config),[user,login]=useState<Session|null>(null),[email,type]=useState(''),[code,enter]=useState('')
 const [way,setWay]=useState<'code'|'pwd'>('code'),[password,setPassword]=useState('')
 const [pwPanel,setPwPanel]=useState<''|'set'|'change'>(''),[pw1,setPw1]=useState(''),[pw2,setPw2]=useState(''),[pwCode,setPwCode]=useState('')
 const [list,setList]=useState<Save[]>([]),[message,note]=useState(''),[busy,wait]=useState(false)
 const [auto,toggle]=useState(()=>typeof localStorage==='undefined'?'':localStorage.getItem(autoKey)||'')
 const [chat,chats]=useState(()=>typeof localStorage!=='undefined'&&localStorage.getItem(autoKey+'.chat')==='1')
 const [vaultSynced,setVaultSynced]=useState(false),[vaultTick,bumpVault]=useState(0)
 const [retained,setRetained]=useState<RetainedStudy[]>([])
 const [refreshRetained,bumpRetained]=useState(0)
 const [localMessage,localNote]=useState('')
 const lastVault=useRef('')
 const vaultBusy=useRef(false),vaultDirty=useRef(false),vaultPulling=useRef(false)
 const signingOut=useRef(false),epoch=useRef(0),uid=useRef('')
 const applying=useRef<Promise<unknown>|null>(null)
 const active=!!user&&auto===user.user.id&&!signingOut.current&&canSyncAccount(user.user.id)
 function current(u:Session,run=epoch.current){
  return run===epoch.current&&!signingOut.current&&uid.current===u.user.id&&canSyncAccount(u.user.id)
 }
 function ensureCurrent(u:Session,run=epoch.current){
  if(!current(u,run))throw Error('账号已切换，已停止同步。')
 }
 const hasPassword=!!(user?.user.user_metadata as {has_password?:boolean}|undefined)?.has_password
 const dataBackups=list.filter(x=>x.attempts>0)
 useEffect(()=>{
  let live=true
  setRetained([]);localNote('')
  if(ready&&visible)void listRetainedStudy(user?.user.id||'').then(rows=>{if(live)setRetained(rows)})
   .catch(e=>{if(live)localNote('保留记录暂时无法读取。'+errorText(e))})
  return()=>{live=false}
 },[visible,ready,user?.user.id,refreshRetained])
 const lock=useRef(false),last=useRef(''),latest=useRef({state,p,chat})
 latest.current={state,p,chat}
 function setAuto(v:string){
  localStorage.setItem(autoKey,v);toggle(v);last.current=''
  try{window.dispatchEvent(new Event('zhidu-auto'))}catch{}
 }
 async function act(fn:()=>Promise<void>){
  if(lock.current)return
  lock.current=true;wait(true)
  try{await fn()}catch(e){note('未完成 · '+errorText(e))}finally{lock.current=false;wait(false)}
 }
 // 3.17.2 每日学习摘要：复用自动云存档节拍（10s 防抖 / 5 分钟 / 切后台 / 恢复联网），
 // 仅在已登录且自动备份开启时上传当天一行（zhidu_daily_digest）；失败静默入本地待传队列，联网重试，不弹窗不阻塞做题。
 const digestRef=useRef<{uid:string;ctrl:ReturnType<typeof createDailyDigestSync>}|null>(null)
 function pushDigest(u:Session){
  try{
   if(!ready||!active||localStorage.getItem(autoKey)!==u.user.id)return
   if(!current(u))return
   const run=epoch.current
   if(!digestRef.current||digestRef.current.uid!==u.user.id)
    digestRef.current={uid:u.user.id,ctrl:createDailyDigestSync({version:appVersion,storage:{getItem:k=>localStorage.getItem(k+'.'+u.user.id),setItem:(k,v)=>{if(current(u,run))localStorage.setItem(k+'.'+u.user.id,v)}},upload:async d=>{ensureCurrent(u,run);await saveDailyDigest(u,d)}})}
   void digestRef.current.ctrl.sync(latest.current.state,latest.current.p,{enabled:true,owner:u.user.id}).catch(()=>{})
  }catch{}
 }
 useEffect(()=>{
  if(!ready)return
  let dead=false
  const run=epoch.current
  void (async()=>{
   const s=await session()
   if(dead||epoch.current!==run)return
   reserveLegacyConnections()
   if(localStorage.getItem('zhidu.study.transfer.v1')){
    await recoverInterruptedSwitch()
    window.location.reload();return
   }
   if(localStorage.getItem(LOGOUT_PENDING)){
    await clearAccountKeysForLogout()
    if(s){const result=await auth().signOut({scope:'local'});if(result.error)throw result.error}
    localStorage.removeItem(LOGOUT_PENDING);setAuto('');return
   }
   if(!s)return
   const owner=studyOwner()
   if(localStorage.getItem(LOGIN_PENDING)||owner!==s.user.id||
     (!!localStorage.getItem(VAULT_OWNER)&&localStorage.getItem(VAULT_OWNER)!==s.user.id)){
    await act(()=>finishLogin(s));return
   }
   localStorage.setItem(OWNER,s.user.id)
   localStorage.setItem(VAULT_OWNER,s.user.id)
   uid.current=s.user.id
   login(s)
  })().catch(e=>{if(!dead)note(errorText(e))})
  return()=>{dead=true}
 },[ready])
 useEffect(()=>{if(user&&visible&&current(user))void act(async()=>{const rows=await saves(user);if(current(user))setList(rows)})},[user,visible])
 async function backup(u:Session,automatic:boolean){
  const run=epoch.current
  ensureCurrent(u,run)
  if(automatic&&localStorage.getItem(autoKey)!==u.user.id)return
  const body=snapshot(latest.current.state,latest.current.p,latest.current.chat)
  if(automatic){
   const {state:s}=latest.current
   const {payload}=JSON.parse(body)
   const hasStudy=!!(s.attemptHistory?.length||s.vocabBook?.length||s.customNotes?.length||s.savedCheatTips?.length||
     s.mockHistory?.length||s.pinnedFormulaIds?.length||s.diagnostics?.length||hasPersonalPlan(s.settings)||
     Object.keys(s.progressMap||{}).length||Object.values(payload.extra).some(v=>v&&v!=='[]'&&v!=='{}'&&v!=='null'))
   if(!localStorage.getItem(pendingCloudKey(u.user.id))&&(!hasStudy||body===last.current||digest(body)===localStorage.getItem(digestKey+'.'+u.user.id))){last.current=body;return}
  }
  await saves(u,'',body)
  ensureCurrent(u,run)
  last.current=body
  localStorage.removeItem(pendingCloudKey(u.user.id))
  try{localStorage.setItem(digestKey+'.'+u.user.id,digest(body))}catch{}
  localStorage.setItem('zhidu.lastBackup',String(Date.now()))
  note((automatic?'云端已自动备份 · ':'云端已保存 · ')+new Date().toLocaleString())
  if(!automatic)setList(await saves(u))
 }
 useEffect(()=>{
  if(!active||!ready||!user)return
  const run=()=>{if(!lock.current&&localStorage.getItem(autoKey)===user.user.id)void act(()=>backup(user,true));pushDigest(user)}
  // 每 5 分钟检查一次是否有变动；做题、切后台、恢复联网时另有即时补传。
  const timer=setInterval(run,300000)
  const first=setTimeout(run,15000)
  const leave=()=>{if(document.hidden)run()}
  document.addEventListener('visibilitychange',leave)
  window.addEventListener('online',run)
  return()=>{clearInterval(timer);clearTimeout(first);document.removeEventListener('visibilitychange',leave);window.removeEventListener('online',run)}
 },[active,ready,user])
 useEffect(()=>{
  if(!active||!ready||!user)return
  const id=setTimeout(()=>{void act(()=>backup(user,true));pushDigest(user)},10000)
  return()=>clearTimeout(id)
 },[user,active,ready,state,chat])
 // 登录后取回账号里的模型连接与密钥：按每个密钥的更新时间取最新，删除墓碑同步生效，绝不拿旧密钥盖新密钥。
 async function pullModelVault(u:Session){
  const run=epoch.current
  ensureCurrent(u,run)
  const remote=await fetchModelVault(u)
  ensureCurrent(u,run)
  if(!remote)return {restored:false,count:0}
  const cur=latest.current.p
  const localProfiles=Array.isArray(cur.profiles)?cur.profiles:[]
  const remoteKeys=remote.keys&&typeof remote.keys==='object'?remote.keys:{}
  const candidates=await exportVaultEntries()
  ensureCurrent(u,run)
  const mergedEntries=mergeVaultEntries(candidates,remoteKeys,0)
  const operation=applyVaultEntries(mergedEntries)
  applying.current=operation
  const mergedKeys=await operation.finally(()=>{if(applying.current===operation)applying.current=null})
  ensureCurrent(u,run)
  const mergedProfiles=(mergeVaultProfiles(localProfiles,remote.profiles)||[]) as NonNullable<Settings['profiles']>
  const rc=remote.current&&typeof remote.current==='object'?remote.current as ModelVaultCurrent:{}
  const localHas=!!(cur.api&&cur.model)
  change({
   profiles:mergedProfiles,
   ...(localHas?{}:{
    api:rc.api||'',model:rc.model||'',protocol:rc.protocol as Settings['protocol'],
    effort:rc.effort as Settings['effort'],visionModel:rc.visionModel||'',textOnly:!!rc.textOnly,
   }),
  })
  // Avoid writing an unchanged cloud snapshot back during login.
  if(JSON.stringify(mergedEntries)===JSON.stringify(remoteKeys)&&JSON.stringify(remote.profiles)===JSON.stringify(mergedProfiles))
   lastVault.current=JSON.stringify({profiles:mergedProfiles,current:localHas?currentFromSettings(cur):rc,keys:mergedEntries})
  return {restored:true,count:mergedProfiles.length+Object.keys(mergedKeys).length}
 }
 // 先合并最新存档。若新设备只上传了笔记等，再补入最近一次带作答的记录。
 async function finishLogin(u:Session){
  if(!ready)throw Error('正在读取本机存档，请稍后重试。')
  const id=u.user.id,run=++epoch.current
  const from=studyOwner()
  const previousVault=localStorage.getItem(VAULT_OWNER)
  const pending=pendingStudy(id)
  uid.current='';digestRef.current=null
  signingOut.current=true
  setAuto('');setVaultSynced(false)
  enter('');setPassword('')
  try{
   if(localStorage.getItem(LOGOUT_PENDING))throw Error('上次退出未完成，请重启应用后重试。')
   const foreign=!!from&&from!==id
   reserveLegacyConnections()
   const unclaimed=!from&&(hasLocalStudy(latest.current.state,latest.current.p)||Object.keys(await exportKeys()).length>0)
   if(foreign||unclaimed){
    const choice=await chooseStudySpace(!!from)
    if(choice==='cancel'){
     const out=await auth().signOut({scope:'local'})
     if(out.error)throw out.error
     note('已取消登录，本机学习记录未变。');return
    }
    await switchStudySpace(id,from,choice==='merge',latest.current.state,latest.current.p,clearAccountKeysForLogout)
    window.location.reload()
    return
   }
   if(previousVault&&previousVault!==id)await clearAccountKeysForLogout()
   localStorage.setItem(OWNER,id);localStorage.setItem(VAULT_OWNER,id)
  }catch(e){
   await auth().signOut({scope:'local'}).catch(()=>{})
   throw e
  }finally{signingOut.current=false}
  if(run!==epoch.current)return
  uid.current=id
  login(u);type('')
  setVaultSynced(false);lastVault.current=''
  let vaultNote=''
  vaultPulling.current=true
  try{
   const vault=await pullModelVault(u)
   if(vault.restored)vaultNote='，账号里的模型连接和密钥已恢复'
  }catch(e){
   vaultNote='；模型配置同步失败：'+errorText(e)
  }finally{vaultPulling.current=false}
  ensureCurrent(u,run)
  setVaultSynced(true)
  let problem='',restoredNote=''
  try{
   const rows=await saves(u)
   ensureCurrent(u,run)
   setList(rows)
   const recent=rows[0],answered=rows.find((r:Save)=>r.attempts>0)
   const picks:Save[]=recent?[recent]:[]
   if(answered&&answered.id!==recent?.id)picks.push(answered)
   const incoming=[]
   for(const pick of picks){
    const [record]=await saves(u,'?select=payload&id=eq.'+encodeURIComponent(pick.id))
    ensureCurrent(u,run)
    if(!record)throw Error('未找到该版本。')
    incoming.push(record.payload)
   }
   if(incoming.length){
    for(const payload of incoming)applyStudy(restore(payload,latest.current.state,latest.current.p))
    if(snapshot(latest.current.state,latest.current.p,latest.current.chat)!==JSON.stringify({attempts:recent.attempts,payload:incoming[0]}))
     localStorage.setItem(pendingCloudKey(id),'1')
    restoredNote='已恢复当前账号的云端记录。'
   }
  }catch(e){problem='云端存档未能完整读取。'+errorText(e)}
  ensureCurrent(u,run)
  if(pending){
   const addition=await consumePendingStudy(id,latest.current.state,latest.current.p,()=>ensureCurrent(u,run))
   if(addition){applyStudy(addition);restoredNote+='已并入本机学习记录。'}
   else if(!pending.merge)restoredNote+='已分开使用。可在「账号与备份」查看保留记录。'
   bumpRetained(v=>v+1)
  }
  if(problem){
   setAuto('')
   note('登录成功，'+restoredNote+problem+' 已暂停自动备份，请检查网络并重新登录后合并。'+vaultNote)
   return
  }
  setAuto(id)
  if(localStorage.getItem(pendingCloudKey(id))||(!restoredNote&&hasLocalStudy(latest.current.state,latest.current.p))){
   try{await backup(u,false);restoredNote+='已备份到当前账号。'}
   catch{localStorage.setItem(pendingCloudKey(id),'1');restoredNote+='已保存在本机，待联网补传。'}
  }
  if(current(u,run))note('登录成功，'+restoredNote+'自动备份已开启。'+vaultNote)
 }
 function applyStudy(result:{state:AppState;patch:Partial<Settings>}){
  latest.current={...latest.current,state:result.state,p:{...latest.current.p,...result.patch}}
  update(result.state);change(result.patch)
 }
 async function exportLocal(row:RetainedStudy){
  const json=await exportRetainedStudy(row.id,user?.user.id||'')
  const out=await saveTextDocument({filename:'Zhidu-local-'+row.at+'.json',content:json,mime:'application/json'})
  localNote(out.message)
 }
 async function recoverLocal(row:RetainedStudy){
  if(!user||row.merged)return
  const u=user,run=epoch.current
  if(!await confirmAction('确认将这份本机学习记录并入 '+(u.user.email||'当前账号')+'？将合并作答、生词、笔记、锦囊、红宝书与计划等，保留较新的内容和原始备份。不会导入密钥、模型连接或聊天。合并后会将学习存档备份到此账号。'))return
  ensureCurrent(u,run)
  const result=await importRetainedStudy(row.id,u.user.id,latest.current.state,latest.current.p,()=>ensureCurrent(u,run))
  if(!result)return
  applyStudy(result)
  bumpRetained(v=>v+1)
  try{
   await backup(u,false)
   note('已补并入并备份到当前账号，原备份仍保留。')
  }catch{note('已并入本机。云端备份未成功，请联网后点「立即备份」。')}
 }
 // 已有的登录会话启动应用时也拉取一次模型配置；本机没有才用云端。
 useEffect(()=>{
  if(!user||vaultSynced||vaultPulling.current||!current(user))return
  let alive=true
  vaultPulling.current=true
  void (async()=>{
   try{
    const vault=await pullModelVault(user)
    if(alive&&vault.restored)note('已恢复账号里的模型连接和密钥。')
   }catch(e){if(alive)note('模型配置读取失败：'+errorText(e))}
   finally{
    vaultPulling.current=false
    if(alive&&current(user))setVaultSynced(true)
   }
  })()
  return ()=>{alive=false}
 },[user,vaultSynced])
 // 本地模型配置或密钥有变化时，约 1.5 秒后自动同步到账号私有云表。
 useEffect(()=>{
  const f=()=>bumpVault(x=>x+1)
  window.addEventListener('zhidu-vault-changed',f)
  return ()=>window.removeEventListener('zhidu-vault-changed',f)
 },[])
 async function pushVault(u:Session){
  const run=epoch.current
  if(!current(u,run))return
  if(vaultBusy.current){vaultDirty.current=true;return}
  vaultBusy.current=true
  try{
   do{
    vaultDirty.current=false
    const cur=latest.current.p
    const keys=await exportVaultEntries()
    if(!current(u,run))return
    const payload={profiles:cur.profiles||[],current:currentFromSettings(cur),keys}
    const text=JSON.stringify(payload)
    if(text!==lastVault.current){
     const accepted=await saveModelVault(u,payload,()=>ensureCurrent(u,run))
     if(!current(u,run))return
     const now=await exportVaultEntries()
     if(!current(u,run))return
     const merged=mergeVaultEntries(now,accepted)
     const delta=Object.fromEntries(Object.entries(merged).filter(([k,v])=>JSON.stringify(v)!==JSON.stringify(now[k])))
     if(Object.keys(delta).length){
      const op=applyVaultEntries(delta)
      applying.current=op
      await op.finally(()=>{if(applying.current===op)applying.current=null})
     }
     if(current(u,run))lastVault.current=JSON.stringify({...payload,keys:accepted})
    }
   }while(vaultDirty.current&&current(u,run))
  }finally{if(run===epoch.current)vaultBusy.current=false}
 }
 useEffect(()=>{
  if(!user||!ready||!vaultSynced||!current(user))return
  const id=setTimeout(()=>{void pushVault(user).catch(e=>note('模型配置未同步：'+errorText(e)))},1500)
  return ()=>clearTimeout(id)
 },[user,ready,vaultSynced,vaultTick,p.profiles,p.api,p.model,p.protocol,p.effort,p.visionModel,p.textOnly])
 function checkNewPassword(){
  if(pw1.length<8)throw Error('密码至少 8 位。')
  if(pw1.length>72)throw Error('密码最多 72 位。')
  if(pw1!==pw2)throw Error('两次输入的密码不一样。')
 }
 async function updatePassword(u:Session){
  const {data,error}=await auth().updateUser({password:pw1,data:{has_password:true}})
  if(error)throw error
  const next=data.user?{...u,user:data.user}:{...u,user:{...u.user,user_metadata:{...u.user.user_metadata,has_password:true}}}
  login(next)
 }
 return {ui:<details className="z-deep">
 <summary>知渡账号与云存档 · {user?active?'自动备份中':'已登录':'邮箱登录'}</summary>
 {retained.length>0&&<section className="retained-study" data-testid="retained-study">
   <strong>本机保留的记录</strong>
   <small>这里显示曾选择分开使用的本机记录。旧版只并入了部分数据时，也可以在这里补并入一次。原件不会被删除。</small>
   {retained.map(row=><div className="retained-entry" key={row.id}>
    <b>{new Date(row.at).toLocaleString()}</b>
    <p>作答 {row.attempts} · 生词 {row.words} · 笔记 {row.notes} · 锦囊 {row.tips}</p>
    <p>红宝书 {row.redbook} · 个人专项 {row.plans} · 学习数据 {row.extras} 项</p>
    <div className="z-flex">
     {row.merged?<span>已并入当前账号</span>:user?<button type="button" className="primary" disabled={busy||!ready} onClick={()=>void act(()=>recoverLocal(row))}>补并入当前账号</button>:<small>请先登录要并入的账号</small>}
     <button type="button" disabled={busy||!ready} onClick={()=>void act(()=>exportLocal(row))}>导出 JSON</button>
    </div>
   </div>)}
 </section>}
 {localMessage&&<p role="status">{localMessage}</p>}
 {user?<><p>{user.user.email}</p><small>备份本机学情、学习习惯、笔记文字、诊断、练词、计算与作文。模型连接和密钥会按更新时间同步到你的账号（仅本人可读，删除的密钥留标记不复活），换机或卸载重装登录后自动恢复；照片留在本机。退出后会清除账号主密钥。分开使用的记录留在各自的存档中，原账号的记录需登录原账号查看。未归属备份可在「本机保留的记录」里找回。</small>
 <label className="coach-check"><input type="checkbox" checked={chat} onChange={e=>{chats(e.target.checked);localStorage.setItem(autoKey+'.chat',e.target.checked?'1':'0')}}/>同时备份已完成的老师文字对话</label>
 <div className="z-flex"><button disabled={busy||!ready} onClick={()=>void act(async()=>{
 if(active){setAuto('');note('已暂停自动备份。');return}
 if(!await confirmAction('开启后本机会定期把学习记录自动发至当前账号，确认开启吗？'))return
 await backup(user,false);setAuto(user.user.id)
 })}>{active?'暂停自动备份':'开启自动备份'}</button>
 <button disabled={busy||!ready} onClick={()=>void act(()=>backup(user,false))}>立即备份</button>
 <button disabled={busy} onClick={()=>void act(async()=>{setList(await saves(user));note('已刷新。')})}>刷新记录</button></div>
 <div className="z-flex"><button disabled={busy} onClick={()=>{setPwPanel(pwPanel?'':(hasPassword?'change':'set'));setPw1('');setPw2('');setPwCode('')}}>{hasPassword?'更改密码':'设置密码'}</button></div>
 {pwPanel==='set'&&<>
 <small>设置密码后可以直接用「邮箱 + 密码」登录，也可以继续用验证码登录。</small>
 <input type="password" aria-label="新密码" autoComplete="new-password" placeholder="新密码（至少 8 位）" value={pw1} onChange={e=>setPw1(e.target.value)}/>
 <input type="password" aria-label="确认新密码" autoComplete="new-password" placeholder="再输一遍新密码" value={pw2} onChange={e=>setPw2(e.target.value)}/>
 <button className="primary" disabled={busy||!pw1||!pw2} onClick={()=>void act(async()=>{
  checkNewPassword()
  await updatePassword(user)
  setPwPanel('');setPw1('');setPw2('')
  note('密码已设置，下次可以直接用邮箱和密码登录。')
 })}>确认设置密码</button></>}
 {pwPanel==='change'&&<>
 <small>更改密码要先收邮箱验证码，验证码会发到 {user.user.email}。</small>
 <button disabled={busy} onClick={()=>void act(async()=>{
  const {error}=await auth().signInWithOtp({email:user.user.email||''})
  if(error)throw error
  note('验证码已发送到邮箱。')
 })}>发送验证码</button>
 <input inputMode="numeric" aria-label="邮箱验证码" autoComplete="one-time-code" placeholder="邮箱验证码" value={pwCode} onChange={e=>setPwCode(e.target.value.trim())}/>
 <input type="password" aria-label="新密码" autoComplete="new-password" placeholder="新密码（至少 8 位）" value={pw1} onChange={e=>setPw1(e.target.value)}/>
 <input type="password" aria-label="确认新密码" autoComplete="new-password" placeholder="再输一遍新密码" value={pw2} onChange={e=>setPw2(e.target.value)}/>
 <button className="primary" disabled={busy||!pwCode||!pw1||!pw2} onClick={()=>void act(async()=>{
  checkNewPassword()
  const {data,error}=await auth().verifyOtp({email:user.user.email||'',token:pwCode,type:'email'})
  if(error||!data.session)throw error||Error('验证码不对或已过期。')
  await updatePassword(data.session)
  setPwPanel('');setPw1('');setPw2('');setPwCode('')
  note('密码已更改，下次可以直接用邮箱和密码登录。')
 })}>验证并更改密码</button></>}
 <small>打开应用时，数据有变动会自动上传（约每 5 分钟检查一次，做完题约 10 秒后也会上传）。登录新设备会自动恢复并合并云端存档。</small>
 {dataBackups.length>0&&<details>
  <summary>手动恢复其他存档（{dataBackups.length} 份）</summary>
  <div className="z-stack">
  {dataBackups.map(x=><button key={x.id} disabled={busy||!ready} onClick={()=>void act(async()=>{
   if(!await confirmAction('按更新时间合并学情、作答、练词和草稿（不会拿较旧的版本覆盖较新的），并恢复存档内的文字对话。恢复前会先备份本机当前记录到云端，继续吗？'))return
   const [record]=await saves(user,'?select=payload&id=eq.'+encodeURIComponent(x.id))
   if(!record)throw Error('未找到该版本。')
   await backup(user,false)
   const restored=restore(record.payload,latest.current.state,latest.current.p)
   update(restored.state);change(restored.patch)
   note('已恢复并合并学习记录。')
  })}>恢复 · {new Date(x.created_at).toLocaleString()} · {x.attempts} 次作答</button>)}
  </div>
 </details>}
 <button disabled={busy} onClick={()=>void act(async()=>{
  if(!await confirmAction('退出登录会清除本机当前生效的账号 API 密钥（防止下一个登录账号串用），本机学习记录保留。确认退出吗？'))return
  signingOut.current=true
  epoch.current++;uid.current=''
  localStorage.setItem(OWNER,user.user.id)
  localStorage.setItem(LOGOUT_PENDING,user.user.id)
  setAuto('');chats(false);localStorage.removeItem(autoKey+'.chat')
  digestRef.current=null
  setVaultSynced(false);lastVault.current='';vaultBusy.current=false;vaultDirty.current=false
  // Invalidate network reads first. Finish an already running native write before clearing its keys.
  if(applying.current)await applying.current.catch(()=>{})
  await clearAccountKeysForLogout()
  const result=await auth().signOut({scope:'local'})
  if(result.error)throw result.error
  localStorage.removeItem(LOGOUT_PENDING)
  login(null);setList([]);setPwPanel('');setPw1('');setPw2('');setPwCode('');setPassword('');note('已退出，账号主密钥已清除。分开保存的账号记录请登录对应账号查看。')
 })}>退出登录</button></>:<>
 <small>同一账号登录后合并作答、练词与草稿，并开启自动备份。发现其他账号的记录时，会先询问是否分开使用。</small>
 {!builtin.url&&<details open={!config().url}><summary>云服务配置</summary>
 <input aria-label="Supabase 网址" placeholder="https://项目编号.supabase.co" value={cfg.url} onChange={e=>configure({...cfg,url:e.target.value.trim().replace(/\/$/,'')})}/>
 <input aria-label="公开密钥" placeholder="sb_publishable_… 公开密钥" value={cfg.key} onChange={e=>configure({...cfg,key:e.target.value.trim()})}/></details>}
 <div className="z-flex" role="group" aria-label="登录方式">
 <button type="button" aria-pressed={way==='code'} onClick={()=>setWay('code')}>验证码登录</button>
 <button type="button" aria-pressed={way==='pwd'} onClick={()=>setWay('pwd')}>密码登录</button>
 </div>
 <input type="email" aria-label="知渡邮箱" placeholder="邮箱" autoComplete="email" value={email} onChange={e=>type(e.target.value)}/>
 {way==='code'?<>
 <button disabled={busy||!email.trim()} onClick={()=>void act(async()=>{
  const {error}=await auth(cfg).signInWithOtp({email:email.trim()})
  if(error)throw error
  note('请查收邮箱验证码。')
 })}>发送验证码</button>
 <input inputMode="numeric" aria-label="邮箱验证码" autoComplete="one-time-code" placeholder="邮箱验证码" value={code} onChange={e=>enter(e.target.value.trim())}/>
 <button className="primary" disabled={busy||!ready||!code} onClick={()=>void act(async()=>{
  const {data,error}=await auth(cfg).verifyOtp({email:email.trim(),token:code,type:'email'})
  if(error||!data.session)throw error||Error('未能验证邮箱。')
  await finishLogin(data.session)
 })}>注册或登录</button></>:<>
 <input type="password" aria-label="知渡密码" autoComplete="current-password" placeholder="密码" value={password} onChange={e=>setPassword(e.target.value)}/>
 <button className="primary" disabled={busy||!ready||!email.trim()||!password} onClick={()=>void act(async()=>{
  const {data,error}=await auth(cfg).signInWithPassword({email:email.trim(),password})
  if(error||!data.session)throw Error(/invalid login credentials/i.test(error?.message||'')?'邮箱或密码不对，请重新输入。':(error?.message||'登录未完成，请稍后再试。'))
  await finishLogin(data.session)
 })}>登录</button>
 <small>忘了密码或还没设过密码：切到「验证码登录」进来后，在账号里点「设置密码 / 更改密码」。</small></>}
 </>}
 <p role="status">{busy?'连接中…':message}</p>
 </details>,user,active}
}

const checkKey='zhidu.updates.checkedAt',offerKey='zhidu.updates.offer',snoozeKey='zhidu.updates.snooze',day=86400000,checkEvery=10*60*1000,checkPoll=30*60*1000
type Offer={tag:string;url:string}
function readChecked(){try{return Number(localStorage.getItem(checkKey)||0)||0}catch{return 0}}
function readOffer():Offer|null{
 try{
  const o=JSON.parse(localStorage.getItem(offerKey)||'null') as Offer|null
  return o&&typeof o.tag==='string'&&typeof o.url==='string'&&/^https:\/\//.test(o.url)&&isNewerVersion(o.tag)?{tag:o.tag,url:o.url}:null
 }catch{return null}
}
function snoozed(tag:string){
 try{const [t,u]=(localStorage.getItem(snoozeKey)||'').split('|');return t===tag&&Date.now()<Number(u)}catch{return false}
}
function UpdatePrompt({tag,progress,problem,onLater,onInstall}:{tag:string;progress:string;problem:string;onLater:()=>void;onInstall:()=>void}){
 const ref=useRef<HTMLDialogElement>(null)
 useEffect(()=>{const d=ref.current;if(d&&!d.open)d.showModal()},[])
 return createPortal(<dialog ref={ref} className="z-sheet z-confirm z-update" aria-label={'发现新版本 '+tag} onClose={onLater}
  onCancel={e=>{if(progress)e.preventDefault()}}
  onClick={e=>{if(e.target===ref.current)ref.current?.close()}}>
  <div>
   <h3>发现新版本 {tag}</h3>
   <p>新版已准备好。点「立即更新」会在应用内下载，下载完成后自动打开系统安装页，旧版数据会保留。</p>
   {(progress||problem)&&<p className="z-update-status" role="status">{progress||problem}</p>}
   <div className="z-update-actions">
    <button type="button" disabled={!!progress} onClick={()=>ref.current?.close()}>稍后更新</button>
    <button type="button" disabled={!!progress} onClick={onInstall}>{progress||'立即更新'}</button>
   </div>
  </div>
 </dialog>,document.body)
}
export function useRelease(allowAutomatic=false){
 const [autoWifi,wifi]=useState(()=>typeof localStorage!=='undefined'&&localStorage.getItem('zhidu.updates.wifi')!=='off')
 const tried=useRef('')
 const [repo,set]=useState(()=>typeof localStorage==='undefined'?defaultRepo:localStorage.getItem('zhidu.repo')||defaultRepo)
 const [active,enable]=useState(()=>typeof localStorage!=='undefined'&&localStorage.getItem('zhidu.updates.off')!=='1'&&!!repo)
 const [url,link]=useState(''),[msg,note]=useState(''),[checking,busy]=useState(false)
 const [progress,setProgress]=useState(''),[problem,setProblem]=useState('')
 const [offer,setOffer]=useState<Offer|null>(()=>readOffer())
 const [lastCheck,setLastCheck]=useState(()=>readChecked())
 const request=useRef<AbortController|null>(null),failed=useRef(false),installing=useRef(false)
 const selected=useRef(repo)
 function saveOffer(v:Offer|null){
  setOffer(v)
  try{if(v)localStorage.setItem(offerKey,JSON.stringify(v));else localStorage.removeItem(offerKey)}catch{}
 }
 function stop(){
  request.current?.abort();request.current=null;busy(false);link('');note('')
 }
 async function check(value:string,remember=false){
  stop()
  const c=request.current=new AbortController()
  const timer=setTimeout(()=>c.abort(),15000)
  installing.current=false;setProblem('');busy(true)
  try{
   const release=await getLatest(value,c.signal)
   if(request.current!==c)return
   const now=Date.now()
   failed.current=false
   try{localStorage.setItem(checkKey,String(now))}catch{}
   setLastCheck(now)
   if(remember){
    localStorage.setItem('zhidu.repo',value)
    localStorage.removeItem('zhidu.updates.off')
    selected.current=value;enable(true)
   }
   link(release.url)
   if(release.url){saveOffer({tag:release.tag,url:release.url});note('可更新到 '+release.tag)}
   else{saveOffer(null);note('当前已是最新版本。')}
  }catch(e){
   if(request.current===c){
    failed.current=true;link('');saveOffer(null)
    note(c.signal.aborted||e instanceof TypeError?'未能连接更新服务，联网后会自动重试。':errorText(e))
   }
  }finally{
   clearTimeout(timer)
   if(request.current===c){request.current=null;busy(false)}
  }
 }
 useEffect(()=>{
  if(!active)return
  const run=()=>{if(!request.current&&(failed.current||Date.now()-readChecked()>=checkEvery))void check(selected.current)}
  const visible=()=>{if(!document.hidden)run()}
  const online=()=>run()
  run()
  const poll=setInterval(()=>{if(!document.hidden)run()},checkPoll)
  document.addEventListener('visibilitychange',visible);window.addEventListener('online',online)
  return ()=>{clearInterval(poll);document.removeEventListener('visibilitychange',visible);window.removeEventListener('online',online);request.current?.abort();request.current=null}
 },[active])
 async function install(fromPrompt=false,automatic=false){
  const downloadUrl=fromPrompt?offer?.url:url
  if(!downloadUrl||progress||installing.current)return
  setProblem('')
  if(!android){
   try{window.open(downloadUrl,'_blank','noreferrer')}catch{}
   if(fromPrompt)saveOffer(null)
   return
  }
  installing.current=true
  let listener:{remove:()=>Promise<void>}|null=null
  try{
   setProgress('正在连接更新服务器…')
   listener=await service.addListener('apkProgress',e=>{
    setProgress(e.percent>=0?'正在下载 '+e.percent+'%':'正在下载 '+(e.received/1048576).toFixed(1)+' MB')
   })
   const result=await service.downloadApk({url:downloadUrl,automatic,version:offer?.tag.replace(/^v/,'')})
   if(result.deferred||result.ready){
    installing.current=false
    setProblem(result.ready?'已自动下载并核对签名。点「立即更新」继续安装。':'当前网络不适合自动下载，可选择手动更新。')
    return
   }
   if(fromPrompt)saveOffer(null)
   if(result.install)note('下载完成，正在打开系统安装页…')
   else note('已下载完成。请在系统里允许「安装未知应用」，返回后会自动弹出安装页。')
  }catch(e){
   installing.current=false
   const text=errorText(e);setProblem(text);note(text)
  }finally{
   if(listener)await listener.remove().catch(()=>{})
   installing.current=false
   setProgress('')
  }
 }
 const eligible=active&&offer&&!snoozed(offer.tag)
 useEffect(()=>{
  if(!eligible||!offer||!android||!autoWifi||!allowAutomatic||checking||progress||tried.current===offer.tag)return
  if(selected.current.toLowerCase()!==mirrorRepo.toLowerCase()||offer.url!==mirrorBase+'Zhidu-'+offer.tag.slice(1)+'.apk')return
  const timer=setTimeout(()=>{
    if(document.hidden||installing.current)return
    tried.current=offer.tag
    void install(true,true)
  },5000)
  return()=>clearTimeout(timer)
 },[eligible,offer,allowAutomatic,checking,progress,autoWifi])
 const prompt=eligible&&offer?<UpdatePrompt tag={offer.tag} progress={progress} problem={problem||(android&&autoWifi&&allowAutomatic&&offer.url.startsWith(mirrorBase)&&tried.current!==offer.tag?'非计费 Wi-Fi 下 5 秒后自动下载，也可以选择稍后更新。':'')}
  onLater={()=>{
   if(installing.current)return
   try{localStorage.setItem(snoozeKey,offer.tag+'|'+(Date.now()+day))}catch{}
   setOffer(null);note('已选择稍后更新，24 小时内不再提醒。')
  }}
  onInstall={()=>void install(true)}/>:null
 return {url,msg,progress,install,prompt,control:<details open className="z-deep"><summary>版本更新 · {appVersion} · {active?'自动检查已开启':'自动检查已关闭'}</summary>
 <small>{active?'自动检查已开启：打开应用、回到前台或网络恢复时都会检查（约每 30 分钟检查一次）；发现新版会立刻弹窗让你选「立即更新」或「稍后更新」，不用手动检查。':'关闭后仍可以手动检查。'}下载完成后在安卓安装页选择更新，请保留旧版数据。</small>
 {android&&<label className="coach-check"><input type="checkbox" checked={autoWifi} onChange={e=>{wifi(e.target.checked);localStorage.setItem("zhidu.updates.wifi",e.target.checked?"on":"off")}}/>首页使用非计费 Wi-Fi 时自动下载官方更新，安装由系统确认</label>}
 <small>当前来源　{selected.current||'未配置'}</small>
 <div className="z-flex"><button disabled={checking} onClick={()=>check(selected.current||repo)}>{checking?'检查中…':'立即检查'}</button>
 {active?<button onClick={()=>{stop();localStorage.setItem('zhidu.updates.off','1');enable(false);saveOffer(null);note('已关闭自动检查。')}}>关闭检查</button>:
 <button disabled={!repo||checking} onClick={()=>check(repo,true)}>开启自动检查</button>}</div>
 <p role="status">{msg||(active&&lastCheck?'自动检查已开启 · 上次检查 '+new Date(lastCheck).toLocaleString():'')}</p>{url&&(android?<button disabled={!!progress} onClick={()=>void install()}>{progress||'下载并安装更新'}</button>:<a href={url} target="_blank" rel="noreferrer">下载新版 APK</a>)}
 <details open={!defaultRepo}><summary>更改更新来源</summary>
 <input aria-label="发布仓库" placeholder="用户名/仓库名" value={repo} onChange={e=>set(e.target.value.trim())}/>
 <div className="z-flex"><button disabled={checking} onClick={()=>check(repo,true)}>检查并保存</button>{defaultRepo&&<button onClick={()=>{set(defaultRepo);void check(defaultRepo,true)}}>恢复内置仓库</button>}</div>
 </details></details>}
}
