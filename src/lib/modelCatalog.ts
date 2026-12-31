import {endpoint,statusError,isGlm,glmFlash,type Protocol,type Effort,effortNames} from './modelApi'
export type ModelChoice={
  id:string
  name:string
  vision?:boolean
  reasoning?:boolean
  levels?:Effort[]
  chat?:boolean
}
export const glmModels:ModelChoice[]=[
  {id:glmFlash.model,name:'',vision:false,reasoning:true,chat:true},
  {id:glmFlash.visionModel,name:'',vision:true,reasoning:true,chat:true}
]
export type CatalogSource={api:string;protocol:Protocol}
type Obj=Record<string,unknown>
const obj=(x:unknown):Obj=>typeof x==='object'&&x!==null&&!Array.isArray(x)?x as Obj:{}
const strs=(x:unknown)=>Array.isArray(x)?x.filter((s):s is string=>typeof s==='string'):[]
const yes=(x:unknown)=>typeof x==='boolean'?x:typeof obj(x).supported==='boolean'?obj(x).supported as boolean:undefined
const nameOf=(x:unknown)=>typeof x==='string'?x.trim():''
const media=(x:unknown)=>strs(x).map(s=>s.toLowerCase())
export const levels=(Object.keys(effortNames) as Effort[]).filter(k=>k!=='default')
export const visionLabel=(v?:boolean)=>v===true?'支持读图':v===false?'不支持读图':'读图能力未知'

/** 免费优先：Flash 系列排前面，读图模型里视觉 Flash 排最前。 */
export function sortModels(rows:ModelChoice[],visionFirst=false):ModelChoice[]{
  const flash=(m:ModelChoice)=>/flash/i.test(m.id)?0:1
  const vision=(m:ModelChoice)=>visionFirst?(m.vision===true?0:1):0
  return [...rows].sort((a,b)=>vision(a)-vision(b)||flash(a)-flash(b))
}

// Only reuse an existing key on the original inference endpoint, its own
// discovery endpoint, or a sibling Gemini model under the same API prefix.
export function credentialMatches(saved:string,url:string){
  if(!saved||!url)return false
  if(saved===url)return true
  const prefix=saved.replace(/\/(?:chat\/completions|responses|messages|models\/[\w.-]+:generateContent)$/i,'')
  if(prefix===saved)return false
  if(url.split('?')[0]===prefix+'/models')return true
  return /\/models\/[\w.-]+:generateContent$/i.test(saved)&&
    url.replace(/\/models\/[\w.-]+:generateContent$/i,'')===prefix
}
export function catalogUrl(source:CatalogSource){
  const api=source.api.trim().replace(/\/+$/,'').replace(/\/models$/i,'')
  const embedded=api.match(/\/models\/([\w.-]+):generateContent$/i)?.[1]
  const {url}=endpoint({...source,api,model:embedded||'placeholder'})
  return url.replace(/\/(?:chat\/completions|responses|messages|models\/[\w.-]+:generateContent)$/i,'/models')
}
export function modelFrom(raw:unknown,protocol:Protocol):ModelChoice|null{
  const m=obj(raw),cap=obj(m.capabilities),arch=obj(m.architecture),reason=obj(m.reasoning)
  let id=nameOf(m.id)||nameOf(m.model)||nameOf(m.name)||nameOf(raw)
  if(protocol==='gemini')id=id.replace(/^models\//,'')
  if(!id||/[\u0000-\u001f]/.test(id))return null
  const name=nameOf(m.displayName)||nameOf(m.display_name)||nameOf(m.name)
  const inputs=media(m.input_modalities??m.inputModalities??arch.input_modalities??cap.input_modalities)
  const outputs=media(m.output_modalities??m.outputModalities??arch.output_modalities)
  const vision=yes(cap.image_input)??yes(cap.vision)??yes(m.supports_vision)??yes(m.vision)??(inputs.length?inputs.includes('image'):undefined)
  const methods=strs(m.supportedGenerationMethods??m.supportedActions)
  const chat=methods.length?methods.includes('generateContent'):outputs.length?outputs.includes('text'):undefined
  const effort=obj(cap.effort)
  const declared=strs(reason.supported_efforts??obj(m.effort).supported_levels??m.reasoning_efforts??m.supported_reasoning_efforts)
  const available=levels.filter(x=>declared.includes(x)||yes(effort[x])===true)
  const params=strs(m.supported_parameters)
  const reasoning=yes(cap.effort)??yes(m.thinking)??yes(m.supports_reasoning)??yes(cap.reasoning)??yes(m.reasoning)??
   (available.length?true:params.length?params.includes('reasoning')||params.includes('reasoning_effort'):undefined)
  return {id,name:name===id||name==='models/'+id?'':name,vision,reasoning,chat,levels:available.length?available:undefined}
}
export function effortOptions(source:CatalogSource,model:string,item?:ModelChoice):Effort[]{
  if(!model||item?.reasoning===false||item?.chat===false)return ['default']
  if(isGlm(source.api,source.protocol))return ['default','none']
  if(item?.levels?.length)return ['default',...item.levels]
  if(source.protocol==='chat'&&(/^https:\/\/(?:api\.siliconflow\.cn|ark\.cn-beijing\.volces\.com)(?:\/|$)/i.test(source.api)||/\.aliyuncs\.com\//.test(source.api)&&/^qwen3/i.test(model)))return ['default','none','low','medium','high']
  if(source.protocol==='gemini'){
    if(/^gemini-3-pro/i.test(model))return ['default','low','high']
    if(/^gemini-4-(neon|hydrogen)/i.test(model))return ['default','low','medium','high','xhigh']
  }
  if(source.protocol==='chat'&&/^https:\/\/api\.deepseek\.com(\/|$)/i.test(source.api))return ['default','none','low','high','max']
  return ['default','low','medium','high']
}
type CatalogReply={status:number;body?:string}
export async function collectModels(source:CatalogSource,read:(url:string)=>Promise<CatalogReply>,signal:AbortSignal){
  const base=catalogUrl(source),rows=new Map<string,ModelChoice>(),visited=new Set<string>()
  let url=base
  for(let page=0;page<100;page++){
    if(signal.aborted)throw Error('已取消')
    if(visited.has(url))throw Error('服务返回了重复的分页标记，请刷新或手动填写。')
    visited.add(url)
    const {status,body=''}=await read(url)
    if(signal.aborted)throw Error('已取消')
    if(status===404||status===405)throw Error('服务未提供模型列表，可以手动填写模型 ID。')
    if(status<200||status>=300)throw Error(statusError(status,body.slice(0,4096)))
    let parsed:unknown
    try{parsed=JSON.parse(body)}catch{throw Error('模型列表不是有效的 JSON，请检查 API 地址。')}
    const root=obj(parsed)
    if(root.error)throw Error(statusError(200,body.slice(0,4096)))
    const items=Array.isArray(parsed)?parsed:root.data??root.models??root.items
    if(!Array.isArray(items))throw Error('无法识别模型列表格式，请手动填写模型 ID。')
    for(const raw of items){
      const model=modelFrom(raw,source.protocol)
      if(model&&!rows.has(model.id))rows.set(model.id,model)
    }
    const token=nameOf(root.nextPageToken??root.next_page_token)
    const cursor=root.has_more===true?nameOf(root.last_id)||nameOf(obj(items.at(-1)).id):''
    if(!cursor&&!token){
      if(!rows.size)throw Error('服务未返回模型，请检查密钥权限或手动填写。')
      return [...rows.values()].sort((a,b)=>Number(a.chat===false)-Number(b.chat===false)||a.id.localeCompare(b.id,'en',{numeric:true}))
    }
    const next=new URL(base)
    if(token)next.searchParams.set('pageToken',token)
    else next.searchParams.set(source.protocol==='anthropic'?'after_id':'after',cursor)
    url=next.href
  }
  throw Error('模型分页过多，请缩小服务端列表或手动填写。')
}
