import {ExamSolution} from './ExamSolution'
import type {Question} from '../../types/question'
import {shortWork} from '../../lib/methods'
import {MathText} from '../MathText'
import {StructuredAnalysisView} from './StructuredAnalysisView'

export function QuickSolution({q,examFont=false}:{q:Question;examFont?:boolean}){
 const brief=shortWork(q)
 return <section className="solve-mini" data-testid="quick-solution">
   <b>{q.subject==='math'?'关键一步':'记这一点'}</b>
   <MathText text={brief} isMath={q.subject==='math'} as="div"/>
   <details>
    <summary>展开完整解析</summary>
    <StructuredAnalysisView text={q.analysis} isMath={q.subject==='math'} examFont={examFont}/>
    {q.sourceAnomaly&&<small><MathText text={q.sourceAnomaly} isMath={q.subject==='math'}/></small>}
   </details>
   <ExamSolution q={q}/>
 </section>
}
