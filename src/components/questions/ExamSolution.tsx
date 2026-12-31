import {useEffect,useState} from 'react'
import {ALL_QUESTIONS_BY_ID,loadBank} from '../../lib/bank'
import {exampleFor,routineExampleFor,workedSteps,equationSteps,type ExampleLink} from '../../lib/formulaExamples'
import type {Question} from '../../types/question'
import {MathText} from '../MathText'
import {QuickHelp} from '../Learning'

function ExampleBody({example,note,subject}:{example:ExampleLink;note?:string;subject:'math'|'eng'}){
 const [ready,setReady]=useState(false)
 const [,force]=useState(0)
 useEffect(()=>{
  let live=true
  void loadBank().then(()=>{if(live){setReady(true);force(n=>n+1)}}).catch(()=>{if(live)setReady(false)})
  return ()=>{live=false}
 },[example.id])
 const q=ALL_QUESTIONS_BY_ID.get(example.id)
 return <div>
  <b>真题场景</b>
  <p>{example.condition}</p>
  {note?<MathText text={note} isMath as="div"/>:null}
  {q?<section data-example={q.id}>
    <b>{q.year} 年真题 · 第 {q.number} 题</b>
    <MathText text={q.stem} isMath as="div"/>
    {q.options.map((v,i)=><MathText key={i} isMath as="div" text={/^[ABCD][.、．]/.test(v)?v:String.fromCharCode(65+i)+'. '+v}/>)}
    {subject==='math'&&workedSteps(q).length>0&&<><b>分步解析</b>
      <ol>{workedSteps(q).map((line,i)=><li key={i}><MathText as="div" text={line} isMath/></li>)}</ol></>}
    <b>题库参考答案</b>
    <MathText as="div" text={q.answer} isMath/>
    <QuickHelp label="问这道真题" context={[q.stem,...q.options,q.answer,q.analysis].join('\n')}/>
  </section>:<p>{ready?'示例暂不可用':'正在加载真题…'}</p>}
 </div>
}

export function FormulaExample({title,note,subject='math'}:{title:string;note:string;subject?:'math'|'eng'}){
 const example=exampleFor(title)
 const [open,show]=useState(false)
 return <details className="extras formula-example" onToggle={e=>show(e.currentTarget.open)}>
  <summary>真题场景与例子</summary>
  {open&&example?<ExampleBody example={example} note={note} subject={subject}/>:<p>{open?'未配置该条真题示例。':'正在加载…'}</p>}
 </details>
}

export function RoutineExample({routineId}:{routineId:string}){
 const example=routineExampleFor(routineId)
 const subject: 'math'|'eng' = example?.id.startsWith('eng_') ? 'eng' : 'math'
 const [open,show]=useState(false)
 return <details className="extras routine-example" onToggle={e=>show(e.currentTarget.open)}>
  <summary>真题场景与套路</summary>
  {open&&example?<ExampleBody example={example} subject={subject}/>:<p>{open?'未配置该套路真题示例。':'正在加载…'}</p>}
 </details>
}

export function ExamSolution({q}:{q:Question}){
 const lines=equationSteps(q)
 if(!lines.length)return null
 const answer=/^[A-D]$/.test(q.answer.trim())?q.answer.trim():''
 const body=lines.filter(x=>x!==answer)
 if(!body.length)return null
 return <section className="equation-proof" data-testid="equation-proof">
  <div><b>{body.length>1?'真题公式推导':'真题公式要点'}{answer?' · '+answer:''}</b>
   <QuickHelp compact label="追问这段公式" context={['请结合这道题和推导回答。',q.stem,...q.options,'答案：'+q.answer,...body].join('\n')}/>
  </div>
  {body.map((v,i)=><MathText key={i} text={'$\\displaystyle '+v+'$'} as="div" isMath/>)}
 </section>
}
