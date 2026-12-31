import {questionRef} from '../lib/questionSource'
import {confirmAction} from "./Sheets"
import {shareStep,updateDraft} from '../lib/liveLesson'
import {useCoach} from './Coach'
import {useEffect,useRef,useState} from 'react'
import {Camera,Check,ChevronDown,ImagePlus,Loader2,PenLine,Send,Sparkles,Trash2,X} from 'lucide-react'
import {draftFor,noteLimit,saveDraft} from '../lib/solutionNotes'
import type {Question} from '../types/question'
import type {AttemptRecord} from '../types/storage'
import {MathText} from './MathText'
import {review,photo} from '../lib/tutor'
import {putImage,getImage,getImages} from '../lib/imageStore'
import {getThoughtDraftImageIds,setThoughtDraftImageIds} from '../lib/thoughtDraft'
import {ImageViewer,type ViewerState} from './ImageViewer'
import './solutionNoteUpload.css'

function errMsg(e:unknown){return e instanceof Error?e.message:String(e)}

export function ThoughtBox({q,exam}:{q:Question;exam?:{value:string;change:(s:string)=>void}}){
 const c=useCoach()
 const [value,set]=useState(()=>exam?.value??draftFor(q.id))
 const [open,toggle]=useState(!!value)
 const [saved,mark]=useState(true)
 const [imgIds,setImgIds]=useState<string[]>(()=>exam?[]:getThoughtDraftImageIds(q.id))
 const [photos,setPhotos]=useState<{id:string;src:string}[]>([])
 const [picking,setPicking]=useState(false)
 const [viewer,setViewer]=useState<ViewerState|null>(null)
 const [reviewing,setReviewing]=useState(false)
 const [feedback,setFeedback]=useState('')
 const [reviewErr,setReviewErr]=useState('')
 const [followText,setFollowText]=useState('')
 const [history,setHistory]=useState<{q:string;a:string}[]>([])
 const cameraRef=useRef<HTMLInputElement>(null)
 const albumRef=useRef<HTMLInputElement>(null)
 const reviewAbort=useRef<AbortController|null>(null)

 useEffect(()=>{
   const changed=(event:Event)=>{
     const {id,value}=((event as CustomEvent).detail)||{}
     if(!exam&&q.id===id){set(value);toggle(true)}
   }
   window.addEventListener(updateDraft,changed)
   return ()=>{window.removeEventListener(updateDraft,changed);reviewAbort.current?.abort()}
 },[q.id,exam])

 useEffect(()=>{
   if(exam){setPhotos([]);return}
   let alive=true
   // Show all local drafts after a merge. An unavailable photo must not
   // shift the ID of the next visible thumbnail when the user removes it.
   Promise.all(imgIds.map(async id=>({id,src:await getImage(id)})))
     .then(rows=>{if(alive)setPhotos(rows.filter(row=>row.src))})
     .catch(()=>{if(alive)setPhotos([])})
   return ()=>{alive=false}
 },[imgIds,exam])

 const input=useRef<HTMLTextAreaElement>(null)
 const hasImages=imgIds.length>0

 async function addPhotos(files:FileList|null){
   if(exam||!files?.length||picking)return
   setPicking(true);setReviewErr('')
   try{
     const nextIds=[...imgIds]
     for(const file of Array.from(files).slice(0,Math.max(0,4-imgIds.length))){
       const data=await photo(file)
       const id=await putImage(data)
       if(!nextIds.includes(id))nextIds.push(id)
     }
     const savedIds=setThoughtDraftImageIds(q.id,nextIds)
     if(savedIds.length!==nextIds.length)throw Error('未写入草稿，原记录已保留。请检查本机空间。')
     setImgIds(savedIds)
   }catch(e){
     setReviewErr('图片读取失败：'+errMsg(e))
   }finally{
     setPicking(false)
     if(cameraRef.current)cameraRef.current.value=''
     if(albumRef.current)albumRef.current.value=''
   }
 }
 function removeImage(id:string){
   const next=imgIds.filter(item=>item!==id)
   const savedIds=setThoughtDraftImageIds(q.id,next)
   if(savedIds.length!==next.length){setReviewErr('未能更新草稿，原记录已保留。请检查本机空间。');return}
   setImgIds(savedIds)
 }

 async function runReview(extraQuestion?:string){
   if(exam||reviewing)return
   if(!value.trim()&&!hasImages){setReviewErr('先写两句你的想法，或者拍一张解题过程再发给老师。');return}
   reviewAbort.current?.abort()
   const ctrl=new AbortController()
   reviewAbort.current=ctrl
   setReviewing(true);setReviewErr('')
   try{
     const imgs=await getImages(imgIds)
     const stem=(q.stem||'').slice(0,2500)
     const passage=(q.passage||'').slice(0,3500)
     const system=[
       '你是河南专升本（目标公办 120 分）的一对一陪练老师。学生在做题前写下了自己的思路，或上传了手写作答过程的照片。',
       '请遵守：1. 先具体指出他做对的思考点或写对的步骤（哪怕只有一处，也要说出为什么对）。',
       '2. 如果附带了手写过程图片，请直接逐行看图，定位“最早出错或卡住的那一行/那一步”，说明错因属于哪一类：概念不清 / 选错方法 / 计算失误 / 审题漏条件。看不清的字就直说看不清，不要瞎编。',
       '3. 学生还没正式交卷前，不要直接报最终选项字母或完整最终答案；只给一个他马上就能动笔的最小下一步提示。',
       '4. 最后用一句话只问一个聚焦的小追问，引导他自己往下想。',
       '5. 控制在 230 字以内，短句口语，像老师在旁边指着纸面说话，不要长篇大论。数学算式写清楚。',
     ].join('\n')
     const historyText=history.length?'\n\n【之前的思路点评与追问】\n'+history.map((h,i)=>`学生追问${i+1}：${h.q}\n你的回答：${h.a}`).join('\n'):''
     const promptText=[
       `【题目】${questionRef(q)} · 题型 ${q.questionType}`,
       passage?'【材料/文章】\n'+passage:'',
       '【题干】\n'+stem,
       q.options.length?'【选项】\n'+q.options.slice(0,8).join('\n'):'',
       '【学生写下的思路】\n'+(value.trim()||'（学生只上传了手写过程图片，未写文字说明）'),
       imgs.length?`【附图】共 ${imgs.length} 张学生自己的手写作答过程图片，请务必结合图片内容逐行点评。`:'',
       historyText,
       extraQuestion?`【学生当前追问】\n${extraQuestion}`:'',
     ].filter(Boolean).join('\n\n')
     const out=(await review(c?.settings!,system,promptText,imgs.length?imgs:'',ctrl.signal)).trim()
     if(ctrl.signal.aborted)return
     setFeedback(out)
     if(extraQuestion)setHistory(h=>[...h.slice(-5),{q:extraQuestion,a:out}])
     setFollowText('')
   }catch(e){
     if(!ctrl.signal.aborted){
       const raw=errMsg(e)
       if(/HTTPS|密钥|连接模型|地址|401|403/.test(raw))setReviewErr('还没连好模型（'+raw+'）。请先在「模型与语音」里保存当前对话接口和密钥，再回来点思路点评。')
       else setReviewErr(raw)
     }
   }finally{
     if(reviewAbort.current===ctrl)setReviewing(false)
   }
 }

 return <div className="solution-note" data-testid="thought-box">
   <button type="button" aria-expanded={open} className="thought-toggle" onClick={()=>{
     toggle(!open)
     if(!open)requestAnimationFrame(()=>{
       input.current?.focus({preventScroll:true})
       input.current?.scrollIntoView({block:'center'})
     })
   }}><PenLine size={16}/>{value||hasImages?'我的思路':'写下思路'}{(value||hasImages)&&<Check size={14}/>}<ChevronDown size={14}/></button>
   {open&&<div className="thought-body">
    <textarea ref={input} rows={3} maxLength={noteLimit} value={value} aria-label="作答前的思路" placeholder={q.subject==='math'?'我先用了什么公式？算到哪一步卡住了？也可以直接拍照上传你的手写草稿':'我根据哪句话判断？为什么排除其他选项？也可以直接拍照上传作答草稿'} onChange={e=>{set(e.target.value);if(exam)exam.change(e.target.value);else mark(saveDraft(q.id,e.target.value))}}/>
    {!exam&&(
      <div className="thought-photo-tools" data-testid="thought-photo-tools">
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={e=>void addPhotos(e.target.files)}/>
        <input ref={albumRef} type="file" accept="image/*" multiple hidden onChange={e=>void addPhotos(e.target.files)}/>
        <button type="button" data-testid="thought-camera-btn" disabled={picking||imgIds.length>=4} onClick={()=>cameraRef.current?.click()}><Camera size={14}/>拍照上传过程</button>
        <button type="button" data-testid="thought-album-btn" disabled={picking||imgIds.length>=4} onClick={()=>albumRef.current?.click()}><ImagePlus size={14}/>从相册选</button>
      </div>
    )}
    {photos.length>0&&(
      <div className="thought-thumbs" data-testid="thought-thumbs">
        {photos.map(({id,src},i)=>(
          <div className="thought-thumb" key={id}>
            <button type="button" className="thought-thumb-view" aria-label={'查看第 '+(i+1)+' 张思路图片'} onClick={()=>setViewer({images:photos.map(row=>row.src),index:i})}>
              <img src={src} alt={'解题过程 '+(i+1)}/>
            </button>
            <button type="button" className="thought-thumb-remove" disabled={picking} aria-label={'移除第 '+(i+1)+' 张思路图片'} onClick={()=>removeImage(id)}><X size={12}/></button>
          </div>
        ))}
      </div>
    )}
    {!exam&&(
      <div className="thought-ai-row">
        {imgIds.length>6&&<small>本机保留全部图片，点评只发送前 6 张。</small>}
        <button type="button" className="thought-review-btn" data-testid="thought-review-btn" disabled={reviewing||picking||(!value.trim()&&!hasImages)} onClick={()=>void runReview()}>
          {reviewing?<Loader2 size={14} className="spin-icon"/>:<Sparkles size={14}/>}
          {reviewing?'老师正在看你的过程…':'让 AI 看我的思路并点评'}
        </button>
        {c?.voice&&<button type="button" className="share-step" disabled={!value.trim()} onClick={()=>window.dispatchEvent(new CustomEvent(shareStep,{detail:{id:q.id,text:value}}))}>发给通话老师</button>}
      </div>
    )}
    {reviewErr&&<p className="thought-review-error" data-testid="thought-review-error">{reviewErr} {c&&reviewErr.includes('模型与语音')&&<button type="button" style={{marginLeft:6,textDecoration:'underline',background:'none',border:'none',color:'#2563eb'}} onClick={()=>c.open('models')}>去连接模型</button>}</p>}
    {feedback&&(
      <div className="thought-feedback" data-testid="thought-feedback">
        <div className="thought-feedback-title"><Sparkles size={14}/>AI 思路点评</div>
        <MathText as="div" text={feedback} isMath={q.subject==='math'}/>
        <form className="thought-follow-form" onSubmit={e=>{e.preventDefault();if(followText.trim())void runReview(followText.trim())}}>
          <input aria-label="针对思路点评继续追问" placeholder="就这一步再追问老师一句…" value={followText} maxLength={300} onChange={e=>setFollowText(e.target.value)}/>
          <button type="submit" disabled={reviewing||!followText.trim()} aria-label="发送追问"><Send size={14}/></button>
        </form>
      </div>
    )}
    <div className="thought-foot"><small>{exam?'交卷后随作答保存，考试中不发送':saved?(hasImages?'图片存在本机草稿；点上方按钮把思路与图片发给当前模型点评':'思路保存在本机草稿，点上方按钮才发给当前模型点评'):'文字空间不足，图片已另存本机'} · {value.length}/{noteLimit}</small><button type="button" onClick={()=>toggle(false)}>收起</button></div>
   </div>}
   {viewer&&<ImageViewer state={viewer} onClose={()=>setViewer(null)} onChangeIndex={index=>setViewer(v=>v?{...v,index}:null)}/>}
 </div>
}
export function NoteView({a}:{a:AttemptRecord}){
 if(!a.thought&&!a.reflection)return null
 return <div className="note-view">
  {a.thought&&<div><b>作答时</b><MathText as="div" text={a.thought} isMath={a.subject==='math'}/></div>}
  {a.reflection&&<div><b>答后补充</b><MathText as="div" text={a.reflection} isMath={a.subject==='math'}/></div>}
 </div>
}
export function ReviewNote({a,save}:{a:AttemptRecord;save:(text:string,remove?:boolean)=>void}){
 const [text,set]=useState(a.reflection||'')
 const [edit,toggle]=useState(false)
 return <section className="review-note">
   <NoteView a={a}/>
   {!edit?<button type="button" className="thought-toggle" onClick={()=>{set(a.reflection||'');toggle(true)}}><PenLine size={15}/>{a.reflection?'编辑补充':'补充我的思路'}</button>:
     <div className="thought-body">
      <textarea rows={3} autoFocus aria-label="答后补充" placeholder="当时为什么这样选？看完解析后，哪里想通了？" maxLength={noteLimit} value={text} onChange={e=>set(e.target.value)}/>
      <div>
       {(a.thought||a.reflection)&&<button aria-label="删除这次思路" type="button" onClick={async()=>{if(await confirmAction('删除本次思路和补充？不会修改成绩或已经发送的对话。')){save('',true);set('');toggle(false)}}}><Trash2 size={16}/></button>}
       <button type="button" onClick={()=>toggle(false)}>取消</button>
       <button type="button" disabled={text.trim()===(a.reflection||'')} onClick={()=>{save(text);toggle(false)}}>保存补充</button>
      </div>
     </div>}
 </section>
}
