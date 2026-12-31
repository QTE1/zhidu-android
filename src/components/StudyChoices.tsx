import {ChevronRight} from 'lucide-react'
import {actionLabel,type StudyAction} from '../lib/studyActions'

export function StudyChoices({actions,launch}:{actions?:StudyAction[];launch?:(a:StudyAction)=>void}){
 if(!launch||!actions?.length)return null
 return <div className="agent-list">{actions.map((a,i)=>
   <button type="button" key={a.kind+a.scope} onClick={()=>launch(a)}>
    <span>{i+1}</span><b>{actionLabel(a)}</b><small>{a.count} 题</small><ChevronRight size={16}/>
   </button>)}</div>
}
