// Local voice-activity detection on the page microphone. It runs only while the
// tutor is talking, so the system recogniser stays free for the listening phase.
// Android's acoustic echo canceller removes the tutor's own voice from this stream.
export type VoiceActivity={
  start:()=>Promise<boolean>
  stop:()=>void
  active:()=>boolean
}

const WINDOW_MS=50
const SUSTAINED=7
const COOLDOWN_MS=1500

export function createVad(onSpeech:()=>void):VoiceActivity{
  let ctx:AudioContext|null=null
  let stream:MediaStream|null=null
  let timer=0
  let running=false
  const stop=()=>{
    running=false
    window.clearInterval(timer)
    stream?.getTracks().forEach(t=>t.stop())
    stream=null
    if(ctx){void ctx.close().catch(()=>{});ctx=null}
  }
  const start=async()=>{
    if(running)return true
    if(!navigator.mediaDevices?.getUserMedia)return false
    const Ctor=window.AudioContext||(window as unknown as {webkitAudioContext?:typeof AudioContext}).webkitAudioContext
    if(!Ctor)return false
    try{
      stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:false},video:false})
      ctx=new Ctor()
      if(ctx.state==='suspended')await ctx.resume()
      const analyser=ctx.createAnalyser()
      analyser.fftSize=512
      ctx.createMediaStreamSource(stream).connect(analyser)
      const samples=new Uint8Array(analyser.fftSize)
      let floor=0.008,loud=0,quietUntil=0
      running=true
      timer=window.setInterval(()=>{
        if(!running||!ctx)return
        analyser.getByteTimeDomainData(samples)
        let sum=0
        for(let i=0;i<samples.length;i++){const v=(samples[i]-128)/128;sum+=v*v}
        const level=Math.sqrt(sum/samples.length)
        floor=Math.min(0.04,Math.max(0.004,floor*.94+level*.06))
        loud=level>Math.max(0.04,floor*3.4)?loud+1:0
        const now=Date.now()
        if(loud>=SUSTAINED&&now>quietUntil){
          loud=0;quietUntil=now+COOLDOWN_MS
          onSpeech()
        }
      },WINDOW_MS)
      return true
    }catch{
      stop()
      return false
    }
  }
  return {start,stop,active:()=>running}
}
