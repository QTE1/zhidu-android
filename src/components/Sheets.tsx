import {Children,isValidElement,useRef,useState,type ReactElement,type ReactNode,type SelectHTMLAttributes} from 'react'
import {createPortal} from 'react-dom'
import {Check,ChevronDown,X} from 'lucide-react'
import './deep.css'

type OptionElement=ReactElement<{value:string|number;disabled?:boolean;children:React.ReactNode}>
export function selectChoices(children:ReactNode):OptionElement[]{
 // 只保留真正的 React 元素（<option> 等），过滤掉空字符串、false、null、数字等文本节点，
 // 避免读取它们的 props 时触发 Cannot read properties of undefined (reading 'disabled')。
 return Children.toArray(children).filter((c):c is OptionElement=>isValidElement(c)&&!!c.props)
}

export function SheetSelect({value,disabled,children,onChange,className,...props}:SelectHTMLAttributes<HTMLSelectElement>){
 const list=useRef<HTMLDialogElement>(null)
 const [open,show]=useState(false)
 const choices=selectChoices(children)
 const selected=choices.find(c=>String(c.props.value)===String(value))
 const title=props['aria-label']||props.name||'请选择'
 return <>
  <button type="button" className={'z-picker '+(className||'')} disabled={disabled} aria-label={props['aria-label']} aria-haspopup="dialog" aria-expanded={open}
    onClick={()=>{show(true);requestAnimationFrame(()=>{list.current?.showModal();list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({block:'nearest'})})}}>
    <span>{selected?.props.children??'请选择'}</span><ChevronDown size={16}/></button>
  {open&&createPortal(<dialog className="z-sheet" aria-label={title} ref={list} onClose={()=>show(false)} onClick={e=>{e.stopPropagation();if(e.target===list.current)list.current.close()}}>
   <div><header>{title}<button type="button" aria-label="关闭选项" onClick={()=>list.current?.close()}><X size={19}/></button></header>
    <div role="listbox">{choices.map(c=><button type="button" key={c.props.value} role="option" aria-selected={selected===c} disabled={c.props.disabled} onClick={()=>{
      const target={value:String(c.props.value)}
      onChange?.({target,currentTarget:target} as React.ChangeEvent<HTMLSelectElement>);list.current?.close()
    }}><span>{c.props.children}</span>{selected===c&&<Check size={19}/>}</button>)}</div>
   </div>
  </dialog>,document.body)}
 </>
}
export function confirmAction(message:string){
 return new Promise<boolean>(resolve=>{
  const box=document.createElement('dialog')
  box.className='z-sheet z-confirm'
  box.setAttribute('aria-label','确认操作')
  const body=document.createElement('div'),line=document.createElement('p')
  line.textContent=message;body.append(line)
  for(const title of ['取消','继续']){
   const b=document.createElement('button')
   b.type='button';b.textContent=title;b.onclick=()=>box.close(title)
   body.append(b)
  }
  box.append(body);document.body.append(box)
  box.onclose=()=>{resolve(box.returnValue==='继续');box.remove()}
  box.onclick=e=>{if(e.target===box)box.close()}
  box.showModal()
 })
}
