import {useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {android,service} from '../lib/tutor'
import './voice-pack.css'

let installed=false
let checking:Promise<boolean>|undefined
export function warmVoicePack(){
  if(!android||typeof service.voiceModelStatus!=='function')return Promise.resolve(true)
  if(!checking)checking=service.voiceModelStatus().then(r=>installed=r.ready,()=>false).finally(()=>{checking=undefined})
  return checking
}
// A press ends at the setup dialog. Never resume a recording without a new gesture.
export function voicePackNeeded(){
  if(!android||installed||typeof service.voiceModelStatus!=='function')return false
  prepareVoicePack()
  return true
}

export function prepareVoicePack(){
  if(!android||document.getElementById('zhidu-voice-pack'))return
  const host=document.createElement('div')
  host.id='zhidu-voice-pack'
  document.body.append(host)
  const root=createRoot(host)
  root.render(<VoicePack dismiss={()=>{root.unmount();host.remove();window.dispatchEvent(new Event('zhidu-voice-pack-changed'))}}/>)
}
function packChanged(){try{window.dispatchEvent(new Event('zhidu-voice-pack-changed'))}catch{}}
type Phase='check'|'ready'|'offer'|'import'|'download'|'stopping'
function VoicePack({dismiss}:{dismiss:()=>void}){
  // A touch that opened the modal may end over a newly rendered button.
  // Only accept pointer clicks that actually started inside this dialog.
  const pressed=useRef(false)
  const dialog=useRef<HTMLDialogElement>(null)
  const [phase,setPhase]=useState<Phase>('check')
  const [percent,progress]=useState(0)
  const [error,report]=useState('')
  const busy=['download','import','stopping'].includes(phase)
  useEffect(()=>{
    dialog.current?.showModal()
    let live=true
    void warmVoicePack().then(ok=>{if(live)setPhase(ok?'ready':'offer')})
    return()=>{live=false}
  },[])
  async function run(fromFile:boolean){
    if(phase!=='offer')return
    report('');progress(0);setPhase(fromFile?'import':'download')
    let listener:{remove:()=>Promise<void>}|undefined
    try{
      listener=await service.addListener('voiceModelProgress',e=>progress(e.percent))
      const result=await (fromFile?service.importVoiceModel():service.downloadVoiceModel())
      installed=result.ready
      packChanged()
      setPhase(result.ready?'ready':'offer')
      if(!result.ready&&!result.cancelled)report('语音包未就绪，请重试。')
    }catch(e){
      report((e instanceof Error?e.message:'语音包准备失败，请重试。').slice(0,140))
      setPhase('offer')
    }finally{void listener?.remove().catch(()=>{})}
  }
  function cancel(){
    if(phase!=='download')return
    setPhase('stopping')
    void service.cancelVoiceModel().then(({cancelled})=>{
      if(!cancelled)setPhase(current=>current==='stopping'?'download':current)
    },()=>setPhase(current=>current==='stopping'?'download':current))
  }
  return <dialog className="voice-pack" aria-label="本机中文语音包" ref={dialog}
    onPointerDownCapture={()=>{pressed.current=true}}
    onPointerCancelCapture={()=>{pressed.current=false}}
    onClickCapture={e=>{
      if(e.detail>0&&!pressed.current){ e.preventDefault();e.stopPropagation() }
      pressed.current=false
    }}
    onCancel={e=>{e.preventDefault();if(busy)cancel();else dismiss()}}>
    <h2>本机中文语音包</h2>
    <div role="status" aria-live="polite">
      {phase==='check'&&'正在检查本机文件…'}
      {phase==='ready'&&'已校验，可以离线识别中文。请重新按住说话或点击接通。'}
      {phase==='offer'&&'首次使用需下载约 22.9 MB，建议连接无线网络。识别在本机完成，提问文字仍会发给所选模型。'}
      {phase==='import'&&'正在导入并校验模型文件…'}
      {phase==='stopping'&&'正在取消下载…'}
      {phase==='download'&&<>{percent>=99?'正在校验语音包…':'正在下载 · '+percent+'%'}<progress value={percent} max={100}/></>}
    </div>
    {error&&<p role="alert">{error}</p>}
    {phase==='offer'&&<>
      <button className="vp-main" onClick={()=>void run(false)}>{error?'重新下载':'下载语音包'}</button>
      <button onClick={()=>void run(true)}>从旧 APK 或 ZIP 导入</button>
      <small>下载困难时可选知渡 3.19.0 至 3.19.3 完整安装包或官方中文语音包。只读取模型文件，无需安装旧版。</small>
    </>}
    {phase==='download'&&<button onClick={cancel}>取消下载</button>}
    {!busy&&<button onClick={dismiss} className={phase==='ready'?'vp-main':'vp-later'}>{phase==='ready'?'完成':'稍后再说'}</button>}
  </dialog>
}
