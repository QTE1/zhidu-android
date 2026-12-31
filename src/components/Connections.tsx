import {useEffect,useRef,useState} from 'react'
import type {Settings} from '../lib/coach'
import type {ConnectionSlot,Profile} from '../lib/modelApi'
import {endpoint} from '../lib/modelApi'
import {android,ready,review,saveIsolated} from '../lib/tutor'
import {errorText} from './Learning'
import {MathText} from './MathText'

export const ark='https://ark.cn-beijing.volces.com/api/v3'
const api='https://api.openai.com/v1'
const lite='doubao-seed-2-0-lite-260428'
export type Channel={api:string;model:string;realtime:boolean}
import {connectionScope} from '../lib/connectionScope'
const key=(slot:ConnectionSlot)=>'zhidu.connection.'+connectionScope(slot)
export function loadChannel(slot:ConnectionSlot):Channel|undefined{
 try{
  const v=JSON.parse(localStorage.getItem(key(slot))||'null')
  if(!v?.api||!v.model||slot==='handoff'&&v.api!==ark)return
  endpoint({...v,protocol:'chat'})
  return {api:v.api,model:v.model,realtime:slot==='voice'&&!!v.realtime}
 }catch{return}
}
export const channelProfile=(slot:ConnectionSlot,v:Channel):Profile=>({slot,api:v.api,model:v.model,protocol:'chat',effort:'default'})
export function forCall(p:Settings,v?:Channel):Settings{
 return v?{...p,...channelProfile('voice',v),visionModel:undefined,textOnly:false}:p
}
export function ConnectionForm({slot,changed}:{slot:ConnectionSlot;changed?:()=>void}){
 const voice=slot==='voice'
 const [saved,commit]=useState(()=>loadChannel(slot))
 const [v,edit]=useState<Channel>(()=>saved||(voice?{api,model:'gpt-realtime-2.1',realtime:true}:{api:ark,model:lite,realtime:false}))
 const [secret,type]=useState(''),[message,note]=useState(''),[busy,wait]=useState(false)
 const pick=(value:Channel)=>{edit(value);if(value.api!==v.api)type('');note('')}
 async function persist(remove=false){
  wait(true)
  try{
   if(remove){
    if(saved)await saveIsolated(slot,channelProfile(slot,saved),'')
    localStorage.removeItem(key(slot));commit(undefined);type('');note(voice?'已恢复跟随答题接口。':'已移除本机豆包连接。');changed?.();return
   }
   const normal={...v,model:v.model.trim(),api:v.api.trim().replace(/\/+$/,'').replace(/\/realtime\/calls$/,'')}
   if(!normal.model||!normal.api)throw Error('请填写地址和模型 ID。')
   const profile=channelProfile(slot,normal)
   const url=endpoint(profile).url
   if(secret.trim())await saveIsolated(slot,profile,secret)
   else if(!await ready(url,slot))throw Error('请填写此接口专用的密钥。不会借用答题密钥。')
   localStorage.setItem(key(slot),JSON.stringify(normal));commit(normal);edit(normal);type('');changed?.()
   note(voice?'已保存，下次通话生效。':'已保存，可在学情交接中使用。')
   if(saved&&endpoint(channelProfile(slot,saved)).url!==url)await saveIsolated(slot,channelProfile(slot,saved),'')
  }catch(e){note(errorText(e))}finally{wait(false)}
 }
 return <details className="z-deep channel" open={!saved&&!voice}>
 <summary>{voice?'独立语音接口':'豆包 · 火山方舟'} · {saved?saved.model:voice?'跟随答题接口':'未连接'}</summary>
 {voice&&<><div className="z-flex">{['gpt-realtime-2.1','gpt-realtime-2','gpt-realtime-mini'].map(m=><button key={m} aria-pressed={v.realtime&&v.model===m} onClick={()=>pick({api,model:m,realtime:true})}>{m}</button>)}
 <button onClick={()=>pick({api:ark,model:lite,realtime:false})}>豆包兼容通话</button></div>
 <div className="z-flex">{[true,false].map(x=><button key={String(x)} aria-pressed={v.realtime===x} onClick={()=>pick({...v,realtime:x,model:x?'gpt-realtime-2.1':''})}>{x?'实时语音':'兼容通话'}</button>)}</div>
 <small>{v.realtime?'需支持 WebRTC 的 /realtime/calls 接口，填写 API 基址。':'使用聊天接口、手机语音识别和朗读，不支持豆包原生 WebSocket。'}</small>
 <input type="url" aria-label="语音 API 地址" placeholder="https://api.openai.com/v1" value={v.api} onChange={e=>pick({...v,api:e.target.value})}/></>}
 <input aria-label={voice?'语音模型 ID':'豆包模型 ID'} placeholder="模型或接入点 ID" value={v.model} onChange={e=>pick({...v,model:e.target.value})}/>
 <input type="password" autoComplete="off" aria-label={voice?'语音专用密钥':'豆包交接密钥'} value={secret} onChange={e=>type(e.target.value)} placeholder={saved?'留空沿用此连接密钥':'在此设备填写专用密钥'}/>
 <small>{android?'密钥由 Android 密钥库加密保存':'网页版密钥仅本次会话有效'}，不会同步至答题密钥库。保存不发起模型请求。{voice?'独立通话会发送当前题目和学情摘要。':'仅主动发送时将下方摘要和问题交给火山方舟。'}</small>
 <div className="z-flex"><button className="primary" disabled={busy} onClick={()=>void persist()}>{voice?'保存语音接口':'保存豆包连接'}</button>{saved&&<button disabled={busy} onClick={()=>void persist(true)}>{voice?'改回跟随答题':'移除连接'}</button>}</div>
 <small role="status">{message}</small>
 </details>
}
export function Handoff({today,week,p}:{today:string;week:string;p:Settings}){
 const [long,setLong]=useState(false),[memo,set]=useState(today),[msg,note]=useState(''),[ask,type]=useState('今天最该先补哪一点？请从一个小例子开始。')
 const [busy,wait]=useState(false),[answer,reply]=useState('')
 const ref=useRef<AbortController|null>(null)
 useEffect(()=>()=>ref.current?.abort(),[])
 async function send(){
  const v=loadChannel('handoff')
  if(!v){note('请先在上方配置豆包连接。');return}
  wait(true);note('')
  const c=ref.current=new AbortController()
  try{reply(await review({...p,...channelProfile('handoff',v),visionModel:undefined},'你是河南专升本学习教练。只根据交接摘要说明薄弱点，不虚构学习经历。先确认一个知识点，再讲一个例子，最后只留一道练习等学生回答。',memo+'\n问题：'+ask,'',c.signal))}
  catch(e){note(errorText(e))}finally{wait(false)}
 }
 return <div className="z-deep"><h2>接着上次的进度学</h2>
 <small>以下摘要从已保存的题库记录生成，不含姓名、密钥、照片、原始对话或笔记。可编辑后复制到 ChatGPT、Codex 或豆包。不会自动发送到外部聊天。</small>
 <div className="z-flex">{['今天','近七天'].map((label,i)=><button key={label} aria-pressed={long===!!i} onClick={()=>{setLong(!!i);set(i?week:today);note('');reply('')}}>{label}</button>)}</div>
 <textarea rows={9} aria-label="学习摘要" value={memo} onChange={e=>set(e.target.value)}/>
 <button onClick={async()=>{try{await navigator.clipboard.writeText(memo);note('已复制，可粘贴到另一段聊天。')}catch{note('请长按摘要全选复制。')}}}>复制学习摘要</button>
 <ConnectionForm slot="handoff"/>
 <textarea rows={2} aria-label="给豆包的问题" value={ask} onChange={e=>type(e.target.value)}/>
 <button disabled={busy||!memo.trim()||!ask.trim()} className="primary" onClick={()=>void send()}>{busy?'正在分析…':'发送摘要给豆包 · 可能计费'}</button>
 <small role="status">{msg}</small>{answer&&<MathText as="div" text={answer} isMath/>}
 </div>
}
