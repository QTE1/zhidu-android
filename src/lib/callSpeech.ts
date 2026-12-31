// Keep the original characters in the unspoken suffix, even if the renderer
// removed markdown or line breaks from an already queued sentence.
const skip = (c:string) => /[\s*_#`·>]/.test(c)
const bare = (s:string) => s.split('').filter(c=>!skip(c)).join('')
export function unspoken(text:string, spoken:string) {
  const prefix=bare(spoken)
  if(!prefix)return text
  let i=0,n=0
  while(i<text.length && n<prefix.length)if(!skip(text[i++]))n++
  return bare(text.slice(0,i))===prefix?text.slice(i):''
}

const greek:Record<string,string>={
 alpha:'阿尔法',beta:'贝塔',gamma:'伽马',delta:'德尔塔',epsilon:'艾普西隆',zeta:'泽塔',eta:'伊塔',theta:'西塔',iota:'约塔',kappa:'卡帕',lambda:'兰姆达',mu:'缪',nu:'纽',xi:'克西',omicron:'奥密克戎',pi:'派',rho:'柔',sigma:'西格玛',tau:'陶',upsilon:'宇普西隆',phi:'斐',chi:'凯',psi:'普赛',omega:'欧米伽'
}
const commands:Record<string,string>={
  ...greek,arcsin:'反正弦',arccos:'反余弦',arctan:'反正切',cot:'余切',sec:'正割',csc:'余割',vec:'向量',overrightarrow:'向量',
  in:'属于',notin:'不属于',cup:'并',cap:'交',implies:'推出',Rightarrow:'推出',Longrightarrow:'推出',parallel:'平行于',perp:'垂直于',ldots:'省略号',cdots:'省略号',dots:'省略号',vdots:'省略号',ddots:'省略号',cdotp:'乘',colon:'比',infty:'无穷大',sqrt:'根号下',nabla:'纳布拉',forall:'任意',exists:'存在',subset:'包含于',subseteq:'包含于或等于',emptyset:'空集',lVert:'范数',rVert:'',lvert:'绝对值',rvert:'',max:'最大值',min:'最小值',exp:'指数',oint:'闭合曲线积分',prod:'连乘',arccot:'反余切',
  ge:'大于等于',geq:'大于等于',geqslant:'大于等于',le:'小于等于',leq:'小于等于',leqslant:'小于等于',
  ne:'不等于',neq:'不等于',to:'趋于',rightarrow:'趋于',longrightarrow:'趋于',
  sin:'正弦',cos:'余弦',tan:'正切',ln:'自然对数',log:'对数',pi:'派',alpha:'阿尔法',beta:'贝塔',theta:'西塔',
  times:'乘',cdot:'乘',div:'除以',pm:'正负',approx:'约等于',sum:'求和',partial:'偏导',Delta:'德尔塔',
  left:'',right:'',limits:'',displaystyle:'',quad:' ',qquad:' ',mathrm:'',text:'',operatorname:'',
}
for(const [key,v] of Object.entries(greek)){commands[key[0].toUpperCase()+key.slice(1)]=v;commands['var'+key]=v}
const symbols:Record<string,string>={
  '∈':'属于','∉':'不属于','∪':'并','∩':'交','⇒':'推出','⊥':'垂直于','∥':'平行于','…':'省略号','⋯':'省略号','∬':'二重积分','∭':'三重积分','∫':'积分','∑':'求和','≈':'约等于','∂':'偏导','ϕ':'斐','ϵ':'艾普西隆',
  '≥':'大于等于','≤':'小于等于','≠':'不等于','→':'趋于','∞':'无穷大','√':'根号下','×':'乘','÷':'除以',
  '+':'加','−':'减','-':'减','=':'等于','>':'大于','<':'小于','²':'的平方','³':'的立方','ⁿ':'的n次方','π':'派','±':'正负'
}
Array.from('αβγδεζηθικλμνξοπρστυφχψω').forEach((ch,i)=>{symbols[ch]=symbols[ch.toUpperCase()]=Object.values(greek)[i]})
const see='公式看屏幕'
function readMath(input:string){
  const tokens=input.match(/\\[a-zA-Z]+|\\.|[0-9]+(?:\.[0-9]+)?|[^\s]/gu)||[]
  let i=0
  const take=(s:string)=>tokens[i]===s&&!!++i
  function group(depth:number,stop=''):string{
    let out=''
    while(i<tokens.length){
      if(stop&&take(stop))return out
      out+=atom(depth)
    }
    return stop?see:out
  }
  function atom(depth:number):string{
    if(depth>40){i=tokens.length;return see}
    const t=tokens[i++]
    if(!t)return see
    const next=()=>atom(depth+1)
    if(t==='{')return group(depth+1,'}')
    if(t==='^'){
      const power=next()
      return power==='2'?'的平方':power==='3'?'的立方':'的'+power+'次方'
    }
    if(t==='_')return '下标'+next()
    if(/^\\[dt]?frac$/.test(t)){
      const top=next(),bottom=next()
      if(!top||!bottom||[top,bottom].includes(see))return see
      const wrap=(s:string)=>s.includes('分之')?'括号'+s+'括号结束':s
      return wrap(bottom)+'分之'+wrap(top)
    }
    if(t==='\\sqrt'){
      const root=take('[')?group(depth+1,']'):''
      return root?next()+'的'+root+'次方根':'根号下'+next()
    }
    if(t==='\\lim'||/^\\i{1,3}nt$/.test(t)||'∫∬∭'.includes(t)){
      take('\\limits')
      let lower='',upper=''
      for(let n=0;n<2;n++){
        if(take('_'))lower=next()
        else if(take('^'))upper=next()
        else break
      }
      if(t==='\\lim')return lower?'当'+lower+'时的极限':'极限'
      const kind=t==='\\iint'||t==='∬'?'二重积分':t==='\\iiint'||t==='∭'?'三重积分':'积分'
      if(lower&&!upper)return '在'+lower+'上的'+kind
      return (lower?'从'+lower:'')+(upper?'到'+upper:'')+(lower||upper?'的定':'')+kind
    }
    if(/^\\[a-zA-Z]+$/.test(t)){
      const key=t.slice(1)
      if(Object.hasOwn(commands,key))return commands[key]
      while(take('{'))group(depth+1,'}')
      return see
    }
    if(/^\\[,;:! ]$/.test(t))return ''
    return symbols[t]??t
  }
  return group(0)
}

function formula(s:string){
  return readMath(s.replace(/\.\.\./g,'…').replace(/>=/g,'≥').replace(/<=/g,'≤').replace(/!=/g,'≠').replace(/->/g,'→')
    .replace(/(?:\\int|∫)([^，。；\n]*?)\s*d\s*([a-zA-Z])\b/g,(_,expr:string,x:string)=>'\\int'+expr+'，积分变量是'+x)
    .replace(/(^|[^\\a-zA-Z])(arcsin|arccos|arctan|sin|cos|tan|cot|sec|csc|ln|lim)\b/g,'$1\\$2'))
}
function prose(s:string){
  const line=s.replace(/(\d+)\s*[-–—~～]\s*(\d+)(?=\s*(?:分钟|秒|小时|天|道|题|页|年|分|次|章|个))/g,'$1到$2')
  // Unwrapped TeX and explicit powers can also arrive from a model.
  // Leave the surrounding prose, English words, and punctuation untouched.
  return line.replace(/\\[A-Za-z]+(?:\{[^\n]*?\})?|[α-ωΑ-Ω∈∉∪∩⇒⊥∥…⋯∬∭∫∑≈∂ϕϵ≥≤≠→∞√×÷²³ⁿπ±−]|[A-Za-z0-9]\^(?:\{[^}]+\}|\w)/g,t=>formula(t))
}
export function cleanSpeech(line:string){
  const text=line.replace(/```[\s\S]*?```/g,'（代码略）').replace(/^\s*(?:[-+*·>]\s+|#{1,6}\s*|\d+[.)、]\s+)/gm,'')
    .replace(/\*\*|__|`/g,'')
  const block=/\$\$([\s\S]*?)\$\$|\$([^$\n]+?)\$|\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]/g
  let at=0,out=''
  const ordinary=(s:string)=>s.split(/([，。；！？\n])/).map(t=>{
    if(!/[一-龥]/.test(t)&&(/^(?:\s*\\[A-Za-z]+|\s*[\w]+\^)/.test(t))&&!/\b[A-Za-z]{3,}\s+[A-Za-z]{3,}\b/.test(t))return formula(t)
    return prose(t)
  }).join('')
  for(const m of text.matchAll(block)){
    out+=ordinary(text.slice(at,m.index))+formula(m.slice(1).find(v=>v!==undefined)||'')
    at=m.index!+m[0].length
  }
  return (out+ordinary(text.slice(at))).replace(/公式看屏幕(?:公式看屏幕)+/g,'公式看屏幕').trim()
}

