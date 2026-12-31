export type Protocol='chat'|'responses'|'anthropic'|'gemini'
export type Turn={role:'user'|'assistant';content:string}
export const effortNames={default:'默认',none:'关闭',minimal:'极低',low:'低',medium:'中',high:'高',xhigh:'超高',max:'最高'}
export type Effort=keyof typeof effortNames
export type ConnectionSlot='voice'|'handoff'
export type Profile={slot?:ConnectionSlot;api:string;model:string;protocol?:Protocol;effort?:Effort;visionModel?:string;textOnly?:boolean}
export type SavedProfile=Profile&{id:string;name:string}
export function profileKey(p:Profile){
 const api=p.api.trim().replace(/\/+$/,'')
 return (p.protocol||detect(api))+'|'+api
}
export function profileLabel(p:Profile){
 const api=p.api.trim().replace(/\/+$/,'')
 const preset=presets.find(x=>x[1]===api)
 if(preset)return preset[0]
 try{return new URL(api).host}catch{return api}
}
export function forImage(p:Profile):Profile{
 if(p.textOnly)throw Error('当前仅允许文字，请在连接设置中开启读图。')
 if(!p.visionModel||p.visionModel===p.model)return p
 return {...p,model:p.visionModel,effort:'default'}
}
function thinking(p:Profile):Record<string,unknown>{
 const e=p.effort
 if(!e||e==='default'||!Object.hasOwn(effortNames,e))return {}
 const {protocol,url,model}=endpoint(p)
 const host=new URL(url).hostname
 if(isGlm(p.api,protocol))return {thinking:{type:e==='none'?'disabled':'enabled'}}
 if(protocol==='responses'||host==='openrouter.ai')return {reasoning:{effort:e}}
 if(protocol==='anthropic')return {output_config:{effort:e}}
 if(protocol==='gemini'){
   const thinkingConfig=/^gemini-2\.5/i.test(model)
     ?{thinkingBudget:e==='low'?1024:e==='medium'?4096:8192}
     :{thinkingLevel:e.toUpperCase()}
   return {generationConfig:{thinkingConfig}}
 }
 if(host==='api.siliconflow.cn'||(host.endsWith('.aliyuncs.com')&&/^qwen3/i.test(model))){
   return e==='none'?{enable_thinking:false}:{enable_thinking:true,thinking_budget:e==='low'?1024:e==='medium'?4096:8192}
 }
 if(host==='ark.cn-beijing.volces.com')return e==='none'?{thinking:{type:'disabled'}}:{thinking:{type:'enabled'},reasoning_effort:e}
 if(host==='api.deepseek.com'&&e==='none')return {thinking:{type:'disabled'}}
 return {reasoning_effort:e}
}
export const protocols:Record<Protocol,string>={
  chat:'OpenAI 兼容 · Chat Completions',
  responses:'OpenAI · Responses',
  anthropic:'Claude · Messages',
  gemini:'Gemini · generateContent',
}
export const glmFlash={name:'智谱 GLM',api:'https://open.bigmodel.cn/api/paas/v4',protocol:'chat',model:'glm-4.7-flash',visionModel:'glm-4.6v-flash'} as const
export function isGlm(api:string,protocol:Protocol='chat'){
 return protocol==='chat' && api.trim().replace(/\/+$/,'').replace(/\/chat\/completions$/,'')===glmFlash.api
}
export const presets=[
 ['DeepSeek','https://api.deepseek.com/v1','chat'],
 ['通义千问 · 百炼','https://dashscope.aliyuncs.com/compatible-mode/v1','chat'],
 ['豆包 · 火山方舟','https://ark.cn-beijing.volces.com/api/v3','chat'],
 ['Kimi · 月之暗面','https://api.moonshot.cn/v1','chat'],
 [glmFlash.name,glmFlash.api,glmFlash.protocol],
 ['硅基流动','https://api.siliconflow.cn/v1','chat'],
 ['OpenRouter','https://openrouter.ai/api/v1','chat'],
 ['OpenAI · 对话','https://api.openai.com/v1','chat'],
 ['OpenAI · Responses','https://api.openai.com/v1','responses'],
 ['Anthropic Claude','https://api.anthropic.com/v1','anthropic'],
 ['Google Gemini','https://generativelanguage.googleapis.com/v1beta','gemini']
] as const
const full=/\/(chat\/completions|responses|messages|models\/[\w.-]+:generateContent)$/i
const gemPath=/\/models\/([\w.-]+):generateContent$/i
export function detect(raw:string):Protocol{
 const input=raw.trim().replace(/\/+$/,'')
 if(/\/responses$/i.test(input))return 'responses'
 if(/\/messages$/i.test(input))return 'anthropic'
 if(/\/chat\/completions$/i.test(input))return 'chat'
 if(gemPath.test(input)||/^https:\/\/generativelanguage\.googleapis\.com(?:\/|$)/i.test(input)&&!input.includes('/openai'))return 'gemini'
 if(/^https:\/\/api\.anthropic\.com(?:\/|$)/i.test(input)||/\/anthropic(?:\/v1)?$/i.test(input))return 'anthropic'
 return 'chat'
}
export function cleanKey(raw:string){
 const key=raw.trim().replace(/^(?:authorization:\s*)?bearer\s+/i,'').trim()
 if(!key||!/^([\x21-\x7e])+$/.test(key)||/["'<>]/.test(key))throw Error('请粘贴纯 API 密钥，去掉引号、空格和换行。')
 return key
}
export function endpoint(p:Profile){
 let url:URL
 const raw=p.api.trim()
 try{url=new URL(raw)}catch{throw Error('请输入完整的 HTTPS 地址，例如 https://api.openai.com/v1')}
 if(url.protocol!=='https:'||url.username||url.password||raw.includes('?')||raw.includes('#'))throw Error('请使用不含账号、密码或查询参数的 HTTPS 地址，密钥单独填写。')
 const protocol=p.protocol||detect(raw)
 if(!(protocol in protocols))throw Error('请重新选择接口协议')
 let path=url.pathname.replace(/\/+/g,'/').replace(/\/+$/,'')
 // Repair a complete endpoint that an older client treated as a base URL.
 path=path.replace(/(\/(?:messages|responses|chat\/completions|models\/[\w.-]+:generateContent))\/chat\/completions$/i,'$1')
 const model=p.model.trim().replace(protocol==='gemini'?/^models\//:/^$/,'')
 if(!model||/[\r\n]/.test(model))throw Error('请输入服务商控制台提供的模型 ID 或接入点 ID。')
 if(full.test(path)&&detect(url.origin+path)!==protocol)throw Error('接口地址与所选协议不匹配，请核对地址末尾或切换协议。')
 if(!path){
   const match=presets.find(x=>new URL(x[1]).origin===url.origin&&x[2]===protocol)
   path=match?new URL(match[1]).pathname:protocol==='gemini'?'/v1beta':'/v1'
 }
 if(protocol==='gemini'){
   if(!/^[\w.-]+$/.test(model))throw Error('请填写 Gemini 模型 ID，例如 gemini-2.5-flash。')
   if(gemPath.test(path)&&path.match(gemPath)?.[1]!==model)throw Error('地址中的 Gemini 模型和模型 ID 不一致。可把地址改成以 /v1beta 结尾。')
   if(!gemPath.test(path))path=path.replace(/\/models$/,'')+'/models/'+model+':generateContent'
 }else if(!full.test(path)){
   if(/\/models$/i.test(path))throw Error('这是模型列表地址，请移除末尾的 /models。')
   if(protocol==='anthropic'&&path.endsWith('/anthropic'))path+='/v1'
   path+=protocol==='anthropic'?'/messages':protocol==='responses'?'/responses':'/chat/completions'
 }
 url.pathname=path
 return {url:url.href,protocol,model}
}
export function payload(p:Profile,system:string,history:Turn[],text:string,image:string|string[]=''){
 const {protocol,model}=endpoint(p)
 const extra=thinking(p)
 const hist=history.slice(-10).map(({role,content})=>({role,content}))
 const list=(Array.isArray(image)?image:[image]).filter(Boolean).slice(0,6)
 const imgs=list.map(one=>{
  const m=one.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/)
  if(!m)throw Error('无法读取这张图片，请重新选择。')
  return {dataUrl:one,mime:m[1],b64:m[2]}
 })
 const has=imgs.length>0
 switch(protocol){
 case 'gemini':return {...extra,
   ...(system?{systemInstruction:{parts:[{text:system}]}}:{}),
   contents:[...hist.map(t=>({role:t.role==='assistant'?'model':'user',parts:[{text:t.content}]})),
     {role:'user',parts:[{text},...imgs.map(im=>({inlineData:{mimeType:im.mime,data:im.b64}}))]}]
 }
 case 'anthropic':return {...extra,model,max_tokens:4096,...(system?{system}:{}),
   messages:[...hist,{role:'user',content:has?[...imgs.map(im=>({type:'image',source:{type:'base64',media_type:im.mime,data:im.b64}})),{type:'text',text}]:text}]}
 case 'responses':return {...extra,model,store:false,...(system?{instructions:system}:{}),
   input:[...hist,{role:'user',content:has?[{type:'input_text',text},...imgs.map(im=>({type:'input_image',image_url:im.dataUrl}))]:text}]}
 default:return {...extra,model,messages:[...(system?[{role:'system',content:system}]:[]),...hist,
   {role:'user',content:has?[{type:'text',text},...imgs.map(im=>({type:'image_url',image_url:{url:im.dataUrl}}))]:text}],stream:false}
 }
}
export function streamEndpoint(p:Profile){
 const {url,protocol,model}=endpoint(p)
 if(protocol!=='gemini')return {url,protocol,model}
 return {url:url.replace(/:generateContent$/,':streamGenerateContent')+'?alt=sse',protocol,model}
}
export function streamPayload(p:Profile,system:string,history:Turn[],text:string,image:string|string[]=''){
 const {protocol}=endpoint(p)
 const body=payload(p,system,history,text,image) as Record<string,unknown>
 return protocol==='gemini'?body:{...body,stream:true}
}
export function statusError(status:number,info:string){
 const prefix=status>=400?'HTTP '+status+' · ':''
 // Provider messages sometimes echo credentials or private prompt data. Map them locally.
 if(/quota|balance|insufficient|欠费|余额|credit|billing/i.test(info)||status===402)return prefix+'额度不足或未开通计费，请检查服务商账户。'
 if(status===401||/invalid[_ ]?(api[_ ]?)?key|authentication|密钥无效/i.test(info))return prefix+'鉴权失败，请核对密钥、所属平台与所选协议。'
 if(/model[_ ]?not[_ ]?found|invalid[_ ]model|model.*(?:not exist|not available|unsupported)|模型不存在|endpointnotfound/i.test(info))return prefix+'模型不可用，请核对模型 ID、接入点和账号权限。'
 if(/reasoning_effort|thinking.level|thinking.budget|output_config|unsupported.*effort|thinkingConfig/i.test(info))return prefix+'模型不支持当前思考强度，请改为「默认」后重试。'
 if(/context_length|too many tokens|maximum context|too long/i.test(info))return prefix+'上下文太长，请清空对话或缩短材料。'
 if(/image|vision|multimodal/i.test(info))return prefix+'请确认该模型支持图片，或先发送纯文字。'
 const tips:Record<number,string>={400:'参数不兼容，请检查模型 ID 和请求协议。',403:'服务拒绝访问，请检查服务权限、地区或接入点。',404:'找不到接口或模型，请核对实际请求地址与模型 ID。',405:'该地址不接受对话请求，请使用 API 地址。',408:'服务响应超时。',413:'请求过大，请缩小图片或文字。',422:'请求格式不兼容，请检查所选协议。',429:'请求过频或额度不足，请稍后再试。'}
 if(status>=300&&status<400)return '服务要求跳转，请填写最终 HTTPS 接口，密钥未转发到跳转地址。'
 return prefix+(tips[status]||(status>=500?'服务商暂时不可用，请稍后再试。':'服务未接受请求，请检查接口协议和模型权限。'))
}
type Part={type?:string;text?:string;thought?:boolean;content?:Part[]}
type Data={
 choices?:{message?:{content?:string|Part[];refusal?:string;reasoning_content?:string};delta?:{content?:string;reasoning_content?:string};text?:string;finish_reason?:string}[]
 output?:Part[];output_text?:string;content?:Part[];candidates?:{content?:{parts?:Part[]};finishReason?:string}[]
 error?:unknown;status?:string;stop_reason?:string;type?:string;delta?:string|{text?:string};response?:Data;promptFeedback?:{blockReason?:string}
 data?:Data;result?:Data
}
function visible(parts?:Part[]){
 return Array.isArray(parts)?parts.filter(v=>v&&!v.thought&&!['thinking','reasoning','redacted_thinking'].includes(v.type||'')).map(v=>typeof v.text==='string'?v.text:'').join(''):''
}
function extract(d:Data):string{
 if(!d)return ''
 if(d.status==='incomplete'||d.stop_reason==='max_tokens'||d.type==='response.failed'||d.type==='response.incomplete'||d.choices?.[0]?.finish_reason==='length'||d.candidates?.[0]?.finishReason==='MAX_TOKENS')throw Error('回答被截断，请缩短问题或降低思考强度。')
 if(d.error||d.type==='error')throw Error(statusError(200,JSON.stringify(d.error||'')))
 if(d.promptFeedback?.blockReason||d.candidates?.[0]?.finishReason==='SAFETY'||d.choices?.[0]?.finish_reason==='content_filter')throw Error('模型未生成回答，请换一种问法。')
 const choice=d.choices?.[0],c=choice?.message?.content
 if(typeof c==='string'&&c.trim())return c
 if(d.type==='response.output_text.delta'&&typeof d.delta==='string')return d.delta
 if(d.type==='content_block_delta'&&typeof d.delta==='object')return d.delta?.text||''
 // A reasoning model behind a relay can leave content empty and put the text in
 // reasoning_content, which is still worth showing instead of failing.
 const reasoning=choice?.message?.reasoning_content||choice?.delta?.reasoning_content
 const text=visible(Array.isArray(c)?c:undefined)||choice?.message?.refusal||choice?.delta?.content||choice?.text||d.output_text||
  (Array.isArray(d.output)?d.output.filter(x=>x.type==='message').map(x=>visible(x.content)).join('\n'):'')||
  visible(d.content)||visible(d.candidates?.[0]?.content?.parts)||(typeof reasoning==='string'?reasoning:'')
 if(text.trim())return text
 // Some relays wrap the standard response in a data or result envelope.
 const inner=d.data??d.result
 return inner&&inner!==d?extract(inner):text
}
export function decodeReply(status:number,raw=''){
 if(status<200||status>=300)throw Error(statusError(status,raw.slice(0,4096)))
 const body=raw.trim()
 if(!body)throw Error('服务返回空响应，请确认模型与额度。')
 if(body.startsWith('<'))throw Error('收到网页内容，请填写模型 API 地址，检查是否误填官网或登录页。')
 let text=''
 if(/^(?:data:|event:|:)/m.test(body)&&!body.startsWith('{')){
   let finished=false, broken=false
   for(const line of body.split(/\r?\n/)){
     if(!line.startsWith('data:'))continue
     const v=line.slice(5).trim();if(!v)continue;if(v==='[DONE]'){finished=true;break}
     let event:Data
     try{event=JSON.parse(v)}catch{broken=true;continue}
     if(!event)continue
     if(event.type==='message_stop'||event.type==='response.completed'||event.choices?.[0]?.finish_reason||event.candidates?.[0]?.finishReason||event.choices?.[0]?.message?.content)finished=true
     if(event.type==='response.completed'&&event.response){if(!text)text=extract(event.response);continue}
     text+=extract(event)
   }
   if(broken||!finished)throw Error("回复传输中断，请重新发送。")
 }else{
   let data:Data
   try{data=JSON.parse(body)}catch{throw Error('服务返回了无法解析的内容，请核对接口协议。')}
   text=extract(data)
 }
 if(typeof text!=='string'||!text.trim()){
  const hint=body.replace(/sk-[A-Za-z0-9_-]{6,}/g,'sk-***').replace(/Bearer\s+\S+/gi,'Bearer ***').replace(/\s+/g,' ').slice(0,180)
  throw Error('未收到可显示的答案，请检查模型、输出限制或协议。接口返回：'+hint)
 }
 return text.trim()
}
