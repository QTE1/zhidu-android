import {android,service,exchangeOffer} from './tutor'
import type {Profile} from './modelApi'

type Recognizer={
 lang:string;interimResults:boolean;continuous:boolean
 start:()=>void;abort:()=>void
 onresult:(e:{results:ArrayLike<ArrayLike<{transcript:string}>&{isFinal?:boolean}>})=>void
 onspeechstart:()=>void
 onerror:(e:{error:string})=>void
 onend:()=>void
}

export async function hear(signal:AbortSignal,onStart:()=>void,partial:(s:string)=>void):Promise<string>{
 const id=Date.now()+'-'+Math.random()
 if(android){
   if(signal.aborted)return ''
   let done=false
   let timer:ReturnType<typeof setTimeout>|undefined
   let finish!:(error:Error)=>void
   const interrupted=new Promise<never>((_,reject)=>{finish=reject})
   const stop=(message:string)=>{
     if(done)return
     done=true
     finish(Error(message))
     void service.stopListening({id}).catch(()=>{})
   }
   const cancel=()=>stop('已暂停')
   const renew=()=>{
     clearTimeout(timer)
     timer=setTimeout(()=>stop('手机语音识别超时，请重试。'),45000)
   }
   const listener=await service.addListener('speechSignal',e=>{
     if(e.id!==id||signal.aborted||done)return
     renew()
     if(e.type==='start')onStart()
     else if(e.text)partial(e.text)
   })
   try{
    if(signal.aborted)return ''
    signal.addEventListener('abort',cancel)
    renew()
    return (await Promise.race([service.listen({id}),interrupted])).text
   }finally{
     done=true
     clearTimeout(timer)
     signal.removeEventListener('abort',cancel)
     void listener.remove().catch(()=>{})
   }
 }
 return new Promise((resolve,reject)=>{
   const w=window as unknown as Record<string,new()=>Recognizer>
   const Engine=w.SpeechRecognition||w.webkitSpeechRecognition
   if(!Engine){reject(Error('此浏览器没有系统语音识别，可切换到文字。'));return}
   const engine=new Engine()
   engine.lang='zh-CN';engine.interimResults=true;engine.continuous=false
   let done=false
   const finish=(value:string,error='')=>{
     if(done)return
     done=true;clearTimeout(timer);signal.removeEventListener('abort',cancel)
     try{engine.abort()}catch{}
     if(value)resolve(value);else reject(Error(error||'没听清，点麦克风再试一次。'))
   }
   const cancel=()=>finish('','已暂停')
   const timer=setTimeout(()=>finish(''),45000)
   signal.addEventListener('abort',cancel)
   engine.onspeechstart=()=>{if(!done)onStart()}
   engine.onresult=e=>{
     if(done)return
     const result=e.results[e.results.length-1],text=result?.[0]?.transcript.trim()||''
     if(result?.isFinal===false)partial(text)
     else finish(text)
   }
   engine.onerror=e=>finish('',e.error==='not-allowed'?'请在浏览器中允许麦克风权限。':e.error==='network'?'系统语音识别联网失败。':'')
   engine.onend=()=>finish('')
   try{engine.start()}catch{finish('','无法启用麦克风，请检查系统权限。')}
 })
}

export function isEcho(input:string,playing:string){
 const clean=(s:string)=>s.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
 const a=clean(input),b=clean(playing)
 if(a.length<4||!b)return false
 if(b.includes(a)||a.includes(b)&&b.length>7)return true
 let matches=0
 for(let i=0;i<a.length-2;i++)if(b.includes(a.slice(i,i+3)))matches++
 return matches/(a.length-2)>.72
}

export type LivePhase='ready'|'connecting'|'listen'|'wait'|'talk'|'pause'
export type AudioSession={
 setContext:(instructions:string)=>void
 interrupt:()=>void
 send:(text:string,image:string)=>void
}
type Events={
 phase:(value:LivePhase)=>void
 heard:(line:string)=>void
 reply:(line:string)=>void
 complete:(mine:string,reply:string)=>void
 fail:(e:Error)=>void
}
export function sessionUpdate(instructions:string){
 return {type:'session.update',session:{
  type:'realtime',instructions,
  audio:{input:{noise_reduction:{type:'near_field'},transcription:{model:'gpt-4o-mini-transcribe',language:'zh'},
    turn_detection:{type:'server_vad',threshold:.52,prefix_padding_ms:350,silence_duration_ms:670,create_response:true,interrupt_response:true}}}
 }}
}
export function inputItem(text:string,image:string){
 return {type:'conversation.item.create',item:{type:'message',role:'user',content:[
   {type:'input_text',text},...(image?[{type:'input_image',image_url:image}]:[])
 ]}}
}

export async function openAudio(profile:Profile,model:string,signal:AbortSignal,context:()=>string,events:Events):Promise<AudioSession>{
 if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection)throw Error('此设备没有可用的 WebRTC，请选兼容通话。')
 const peer=new RTCPeerConnection()
 const dc=peer.createDataChannel('oai-events')
 const output=document.createElement('audio')
 output.autoplay=true
 let stream:MediaStream|undefined,ready=false,playing=false,thinking=false,turn='',transcript='',inputId='',responseId=''
 let lastContext=''
 const dismissed=new Set<string>()
 const timeout=window.setTimeout(()=>fail(Error('实时音频接通超时，请检查网络或切换兼容通话。')),30000)
 let disconnectTimer=0,disposed=false
 const dispose=()=>{
   if(disposed)return
   disposed=true;clearTimeout(timeout);clearTimeout(disconnectTimer)
   stream?.getTracks().forEach(t=>t.stop())
   output.pause();output.srcObject=null
   dc.close();peer.close()
 }
 function fail(error:Error){
   if(disposed||signal.aborted)return
   dispose();events.fail(error)
 }
 signal.addEventListener('abort',dispose,{once:true})
 function emit(data:unknown){
   if(disposed||dc.readyState!=='open')throw Error('实时通道已关闭，请重新接通。')
   const payload=JSON.stringify(data)
   if(new TextEncoder().encode(payload).length>(peer.sctp?.maxMessageSize||262144))throw Error('照片太大，请裁小后再发。')
   dc.send(payload)
 }
 function reset(){
   if(responseId)dismissed.add(responseId)
   thinking=false;playing=false;turn='';transcript='';inputId='';responseId=''
 }
 function interrupt(){
   if(!ready||disposed)return
   if(thinking)emit({type:'response.cancel'})
   if(playing||thinking)emit({type:'output_audio_buffer.clear'})
   reset()
   events.phase('listen')
 }
 function setContext(instructions:string){
   if(!ready||disposed||lastContext===instructions)return
   lastContext=instructions
   emit({type:'session.update',session:{type:'realtime',instructions}})
 }
 function send(text:string,image:string){
   interrupt()
   emit(inputItem(text,image));turn=text;events.heard(text)
   emit({type:'response.create'});events.phase('wait')
 }
 peer.ontrack=e=>{
   if(disposed)return
   output.srcObject=e.streams[0]||new MediaStream([e.track])
   void output.play().catch(()=>{if(!disposed)fail(Error('无法播放实时语音，请检查音频输出。'))})
 }
 peer.onconnectionstatechange=()=>{
   clearTimeout(disconnectTimer)
   if(peer.connectionState==='failed')fail(Error('音频连接失败，请换网络或使用兼容通话。'))
   if(peer.connectionState==='disconnected')disconnectTimer=window.setTimeout(()=>fail(Error('音频连接已断开。')),7000)
 }
 dc.onclose=()=>fail(Error('实时音频通道已关闭。'))
 dc.onopen=()=>{
   if(disposed)return
   lastContext=context()
   emit(sessionUpdate(lastContext))
 }
 dc.onmessage=e=>{
   if(disposed)return
   let data
   try{data=JSON.parse(e.data)}catch{return}
   if(!data||typeof data.type!=='string'||dismissed.has(data.response_id||data.response?.id))return
   switch(data.type){
    case 'session.updated':
     if(!ready){
      clearTimeout(timeout);ready=true
      setContext(context())
      stream?.getAudioTracks().forEach(t=>t.enabled=true)
      events.phase('listen')
     }
     break
    case 'input_audio_buffer.speech_started':
     reset();inputId=data.item_id;events.heard('');events.reply('');events.phase('listen');break
    case 'input_audio_buffer.speech_stopped':
     inputId=data.item_id||inputId;events.phase('wait');break
    case 'conversation.item.input_audio_transcription.completed':
     if(inputId&&data.item_id!==inputId)break
     turn=data.transcript||'';events.heard(turn);break
    case 'response.created':
     responseId=data.response?.id||'';transcript='';thinking=true;events.phase('wait');break
    case 'output_audio_buffer.started':playing=true;events.phase('talk');break
    case 'output_audio_buffer.stopped':
    case 'output_audio_buffer.cleared':
     playing=false;if(!thinking)events.phase('listen');break
    case 'response.output_audio_transcript.delta':
     transcript+=data.delta||'';events.reply(transcript);break
    case 'response.output_audio_transcript.done':
     transcript=data.transcript||transcript;events.reply(transcript);break
    case 'response.done':
     thinking=false
     if(data.response?.status==='failed'){fail(Error('实时模型未能回答，请检查权限和余额。'));return}
     if(transcript&&data.response?.status!=='cancelled')events.complete(turn||'〔语音提问〕',transcript)
     if(!playing)events.phase('listen')
     break
    case 'error':
     if(!['response_cancel_not_active','conversation_already_has_active_response','output_audio_buffer_clear_not_active'].includes(data.error?.code))
       fail(Error('实时接口未接受请求，请检查模型、转写和读图权限，或切换兼容通话。'))
   }
 }
 try{
   stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false})
   if(disposed||signal.aborted){stream.getTracks().forEach(t=>t.stop());throw Error('未启用麦克风')}
   const mic=stream.getAudioTracks()[0]
   mic.enabled=false;mic.onended=()=>fail(Error('麦克风不可用，已暂停。'))
   peer.addTrack(mic,stream)
   const offer=await peer.createOffer()
   await peer.setLocalDescription(offer)
   const answer=await exchangeOffer(profile,model,offer.sdp||'',signal)
   if(!disposed)await peer.setRemoteDescription({type:'answer',sdp:answer})
   return {send,interrupt,setContext}
 }catch(e){
   dispose()
   if(e instanceof Error&&e.name==='NotAllowedError')throw Error('请在系统中允许麦克风权限。')
   throw e
 }
}
