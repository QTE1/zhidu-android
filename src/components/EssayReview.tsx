import {useEffect,useRef,useState} from 'react'
import {review} from '../lib/tutor'
import {essayRubric,parseEssayReview} from '../lib/essayRubric'
import {useCoach} from './Coach'
import type {PersonalEssay} from '../lib/personalStudy'
export function EssayReview({essay,week}:{essay:PersonalEssay;week:string}){
 const coach=useCoach()
 const [busy,wait]=useState(false),[text,set]=useState('')
 const abort=useRef<AbortController|null>(null)
 useEffect(()=>()=>abort.current?.abort(),[])
 useEffect(()=>{set('');abort.current?.abort();wait(false)},[essay.draft,essay.topic])
 const count=essay.draft.match(/[A-Za-z]+(?:['’-][a-zA-Z]+)*/g)?.length||0
 async function grade(){
   if(!coach||busy||!essay.draft.trim())return
   if(!coach.settings.api||!coach.settings.model){set('请先在备考设置里连接文字模型，草稿已留在本机。');return}
   const ctrl=new AbortController();abort.current=ctrl;wait(true);set('')
   try{
     const topic=essay.topic?.trim()||'写一件帮助你坚持学习的小事并解释原因'
     const input='题目与要求（无其他要求时至少 120 词）\n'+topic+'\n正文（约 '+count+' 词）\n'+essay.draft
     const result=parseEssayReview(await review(coach.settings,essayRubric,input,'',ctrl.signal))
     if(ctrl.signal.aborted)return
     coach.saveEssay('review-'+Date.now(),'作文批改 · '+week.replace('#2',' 第二篇')+' · '+result.score+'/20',result.note+'\n\n'+input)
     set(result.note+'\n\n已存入英语红宝书。')
   }catch(e){if(!ctrl.signal.aborted)set(e instanceof Error?e.message:'批改未完成，请重试。')}
   finally{if(!ctrl.signal.aborted)wait(false)}
 }
 return <>
  <small className="zd-muted">约 {count} 词 · 参考河南专升本公共英语写作要求模拟评分，非官方阅卷。发送题目和正文给已连接的模型，可能计费。批改将存入红宝书。</small>
  <button type="button" className="zd-primary" disabled={!count||busy} onClick={()=>void grade()}>{busy?'批改中…':'发送作文并批改 · 满分 20'}</button>
  {busy&&<button onClick={()=>{abort.current?.abort();wait(false)}}>停止批改</button>}
  {text&&<p role="status" style={{whiteSpace:'pre-line'}}>{text}</p>}
 </>
}
