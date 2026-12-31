import {SheetSelect} from "./Sheets"
import {useEffect,useState} from 'react'
import { RefreshCw } from 'lucide-react'
import {isGlm,effortNames,type Effort,type Profile,type Protocol} from '../lib/modelApi'
import {glmModels,catalogUrl,effortOptions,sortModels,visionLabel,type ModelChoice} from '../lib/modelCatalog'
import {listModels,ready} from '../lib/tutor'

export type Options={effort:Effort;visionModel:string;textOnly:boolean;separate:boolean}
export const readOptions=(p?:Profile):Options=>({effort:p?.effort||'default',visionModel:p?.visionModel||'',textOnly:p?.textOnly||false,separate:!!p?.visionModel})

type Props={
 api:string;protocol:Protocol;secret:string;model:string;options:Options
 setModel:(model:string)=>void;setOptions:(value:Options)=>void
}
function description(m:ModelChoice){
 const features=[m.chat===false?'非对话':'',m.vision===true?'读图':'',m.reasoning===true?'思考':''].filter(Boolean)
 return (m.name?m.name+' · ':'')+m.id+(features.length?'  ('+features.join(' / ')+')':'')
}
function match(m:ModelChoice,q:string){return (m.name+' '+m.id).toLowerCase().includes(q.trim().toLowerCase())}
export function ModelPicker({api,protocol,secret,model,options,setModel,setOptions}:Props){
 const glm=isGlm(api,protocol)
 const [rows,setRows]=useState<ModelChoice[]>([])
 const [phase,setPhase]=useState<'empty'|'loading'|'done'|'error'>('empty')
 const [error,setError]=useState('')
 const [refresh,setRefresh]=useState(0)
 const [manual,setManual]=useState(false)
 const [filter,setFilter]=useState('')
 const [imageFilter,setImageFilter]=useState(false)
 const customVision=options.separate
 const selected=rows.find(m=>m.id===model)
 const allowed=effortOptions({api,protocol},model,selected)
 const filtered=rows.filter(m=>match(m,filter)&&(!imageFilter||m.vision===true))
 const alternatives=sortModels(rows.filter(m=>m.vision!==false&&m.chat!==false),true)
 const vision=customVision?rows.find(m=>m.id===options.visionModel):selected
 const isManual=manual||(phase==='error'&&!glm)
 useEffect(()=>{
   setFilter('');setImageFilter(false);setRows(sortModels(glm?glmModels:[]));setPhase('empty');setError('')
   if(glm && !refresh)return
   const ctrl=new AbortController()
   const signal=ctrl.signal
   const run=async()=>{
     if(!api.trim())return
     try{
       const base=catalogUrl({api,protocol})
       if(!secret.trim()&&!await ready(base))return
       if(signal.aborted)return
       setPhase('loading')
       const items=await listModels({api,protocol},secret,signal)
       if(signal.aborted)return
       setRows(sortModels(glm?[...glmModels,...items.filter(m=>!glmModels.some(g=>g.id===m.id))]:items));setPhase('done')
     }catch(e){
       if(!signal.aborted){setError(e instanceof Error?e.message:'无法获取模型，请刷新或手动填写。');setPhase('error')}
     }
   }
   const timer=setTimeout(run,600)
   return ()=>{clearTimeout(timer);ctrl.abort()}
 },[api,protocol,secret,refresh])
 useEffect(()=>{
    if(selected&&!allowed.includes(options.effort))setOptions({...options,effort:'default'})
 },[selected,options.effort])
 function pick(id:string){
   setModel(id);setFilter('');setOptions({...options,effort:'default'})
 }
 function imageMode(mode:string){
   
   setOptions({...options,separate:mode==='separate',textOnly:mode==='off',visionModel:mode==='separate'?(options.visionModel||alternatives.find(m=>m.vision)?.id||''):''})
 }
 return <div className="model-picker">
   <div className="model-title"><b>对话模型</b>
    <button type="button" onClick={()=>{setManual(!isManual);if(phase==='error'){setManual(false);setRefresh(n=>n+1)}}}>{isManual?'返回列表':'手动填写'}</button>
    <button type="button" disabled={phase==='loading'||!api} onClick={()=>{setManual(false);setRefresh(n=>n+1)}}><RefreshCw size={14}/>刷新</button>
   </div>
   {isManual?<input aria-label="手动填写模型 ID" spellCheck={false} autoCapitalize="none" placeholder="模型 ID 或接入点 ID" value={model} onChange={e=>pick(e.target.value)}/>:<>
     {rows.length>8&&<input type="search" aria-label="搜索模型" value={filter} onChange={e=>setFilter(e.target.value)} placeholder="按名称或 ID 搜索"/>}
     <SheetSelect aria-label="对话模型" disabled={!rows.length&&!model} value={model} onChange={e=>pick(e.target.value)}>
       <option value="">{phase==='loading'?'正在获取模型…':rows.length?'请选择模型':'填写地址和密钥后自动获取'}</option>
       {!!model&&!filtered.some(m=>m.id===model)&&<option value={model}>{model}{!selected&&rows.length?'（未在列表中）':''}</option>}
       {filtered.map(m=><option key={m.id} value={m.id} disabled={m.chat===false}>{description(m)}</option>)}
     </SheetSelect>
   </>}
   <div className="model-summary" aria-live="polite">
     {phase==='error'?(glm?'无法刷新，仍可使用内置的 Flash 模型。':error):phase==='done'?<><span>{filter||imageFilter?'匹配 '+filtered.length+' / ': '服务返回 '}{rows.length} 个模型</span>{rows.some(m=>m.vision)&&<button type="button" aria-pressed={imageFilter} onClick={()=>setImageFilter(x=>!x)}>只看可读图</button>}</>:phase==='loading'?'正在向该服务查询模型…':glm?'内置 2 个 Flash 模型，可手动输入其他模型 ID。':'仅向填写的服务查询列表，不发送问题或学习记录。'}
   {glm&&<div>免费模型以智谱平台当前说明为准。</div>}
   </div>
   <div className="model-options">
    <label>{glm?'思考模式':'思考强度'}<SheetSelect aria-label="思考强度" disabled={allowed.length<2} value={options.effort} onChange={e=>setOptions({...options,effort:e.target.value as Effort})}>
      {allowed.map(k=><option key={k} value={k}>{effortNames[k]}</option>)}
    </SheetSelect></label>
    <label>读图方式<SheetSelect aria-label="读图方式" value={options.textOnly?'off':customVision?'separate':'same'} onChange={e=>imageMode(e.target.value)}>
      <option value="same">跟随对话模型</option><option value="separate">单独选择模型</option><option value="off">仅文字</option>
    </SheetSelect></label>
   </div>
   {customVision&&!options.textOnly&&<label>读图模型
    {rows.length&&!isManual?<SheetSelect aria-label="读图模型" value={options.visionModel} onChange={e=>setOptions({...options,visionModel:e.target.value})}>
      <option value="" disabled>请选择读图模型</option>
      {!!options.visionModel&&!alternatives.some(x=>x.id===options.visionModel)&&<option value={options.visionModel}>{options.visionModel}（未在列表中）</option>}
      {alternatives.map(m=><option key={m.id} value={m.id}>{description(m)}</option>)}
    </SheetSelect>:<input aria-label="读图模型 ID" value={options.visionModel} onChange={e=>setOptions({...options,visionModel:e.target.value.trim()})}/>}
   </label>}
   {model&&!glm&&<div className="model-hints">
    <div>{selected?.reasoning===false?'当前模型未开放思考调节。':selected?.reasoning===true?'默认沿用模型设置，提高强度可能耗时更长。':'服务未声明思考档位，建议保留默认。'}</div>
    {!options.textOnly&&<div>{visionLabel(vision?.vision)}。{vision?.vision===false?'请单独选择支持图片的模型。':customVision?'发送图片时使用读图模型的默认强度。':'可用测试图验证。'}</div>}
   </div>}
 </div>
}
