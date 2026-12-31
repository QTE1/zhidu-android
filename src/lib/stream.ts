import type {Protocol} from './modelApi'

export type StreamReader={
  push:(chunk:string)=>string
  flush:()=>string
  raw:string
  failure:string
}

type Event={
  type?:string;delta?:unknown;error?:unknown
  choices?:{delta?:{content?:string};finish_reason?:string|null}[]
  candidates?:{content?:{parts?:{text?:string;thought?:boolean}[]};finishReason?:string}[]
}

// Reads server-sent events for one protocol and returns only the visible answer text.
export function streamReader(protocol:Protocol):StreamReader{
  let buffer=''
  const reader:StreamReader={
    raw:'',
    failure:'',
    push(chunk){
      reader.raw+=chunk
      buffer+=chunk
      let out=''
      let cut=buffer.indexOf('\n')
      while(cut>=0){
        const line=buffer.slice(0,cut).replace(/\r$/,'')
        buffer=buffer.slice(cut+1)
        out+=take(line)
        cut=buffer.indexOf('\n')
      }
      return out
    },
    flush(){
      const rest=buffer.trim()?take(buffer):''
      buffer=''
      return rest
    },
  }
  function take(line:string){
    if(reader.failure)return ''
    if(!line.startsWith('data:'))return ''
    const value=line.slice(5).trim()
    if(!value||value==='[DONE]')return ''
    let event:Event
    try{event=JSON.parse(value) as Event}catch{return ''}
    if(!event||typeof event!=='object')return ''
    if(event.error||event.type==='error'||event.type==='response.failed'){
      reader.failure=JSON.stringify(event.error||event).slice(0,4096)
      return ''
    }
    switch(protocol){
      case 'responses':
        if(event.type==='response.output_text.delta')return typeof event.delta==='string'?event.delta:''
        return ''
      case 'anthropic':
        return event.type==='content_block_delta'&&typeof (event.delta as {text?:string})?.text==='string'
          ?(event.delta as {text:string}).text
          :''
      case 'gemini':{
        const parts=event.candidates?.[0]?.content?.parts
        return Array.isArray(parts)?parts.filter(p=>p&&!p.thought).map(p=>typeof p.text==='string'?p.text:'').join(''):''
      }
      default:{
        const content=event.choices?.[0]?.delta?.content
        return typeof content==='string'?content:''
      }
    }
  }
  return reader
}

const HARD='。！？!?；;\n'
const SOFT='，、,：:'
const CLOSERS='”’」』）)】"\''

// Cuts a growing answer into speakable pieces so the first sentence can be read
// aloud while the rest is still being generated.
export function splitSpeech(buffer:string,flush=false){
  const spoken:string[]=[]
  let start=0
  for(let i=0;i<buffer.length;i++){
    const c=buffer[i]
    const boundary=HARD.includes(c)||(c==='.'&&/\s/.test(buffer[i+1]||''))||(SOFT.includes(c)&&i-start>=60)
    if(!boundary)continue
    let end=i+1
    while(end<buffer.length&&CLOSERS.includes(buffer[end]))end++
    const piece=buffer.slice(start,end)
    if(piece.trim())spoken.push(piece)
    start=end
    i=end-1
  }
  const rest=buffer.slice(start)
  if(flush&&rest.trim()){spoken.push(rest);return {spoken,rest:''}}
  return {spoken,rest}
}
