import {useEffect,useRef,useState} from 'react'
import {MathText} from './MathText'

export const families=['可分离','齐次','一阶线性','二阶齐次','二阶非齐次']
const trials=['Ae^{\\lambda x}','Axe^{\\lambda x}','Ax^2e^{\\lambda x}']
// Use unambiguous examples for y'=F(y/x) versus linear and separable forms.
export const drillCards:[string,number,string,number?][]=[
  ["y'=x(1+y^2)",0,'右边可以拆成 x 的函数与 y 的函数相乘。'],
  ["y''-3y'+2y=e^x",4,'特征根为 1 和 2，指数 1 是单根。',1],
  ["y'+2xy=x^2",2,'呈一阶线性标准型，y 的系数为 2x。'],
  ["y'=1+(y/x)^2",1,'右边只含 y/x，令 u=y/x。'],
  ["y''-2y'+y=0",3,'二阶线性，右边为零，特征根 1 为重根。'],
  ["y''+4y=e^{2x}",4,'特征根是正负 2i，2 不是特征根。',0],
  ["y'=e^x\\sin y",0,'移项后可将两个变量分置等号两侧，另检验常数解。'],
  ["xy'+y=\\sin x",2,'除以 x 后符合一阶线性形式。'],
  ["y''+4y'+4y=e^{-2x}",4,'特征根 −2 为二重根。',2],
  ["y'=\\frac{x+y}{x-y}",1,'分子分母同除以 x，结果只依赖 y/x。'],
  ["y''+9y=0",3,'无外加项，特征根为一对共轭纯虚根。'],
  ["y'=x^2\\sqrt{1+y^2}",0,'两因子可拆开，根式总为正。'],
  ["y''-4y=e^{-2x}",4,'特征根为 2 与 −2，指数 −2 是单根。',1],
  ["y'+y\\cos x=x",2,'系数是 cos x，右端为 x，均只依赖自变量。'],
  ["y'=\\sin(y/x)+y/x",1,'右边是 y/x 的函数。'],
  ["y''-5y'+6y=0",3,'二阶齐次线性方程，特征根为 2 和 3。'],
  ["y''-6y'+9y=e^{3x}",4,'指数 3 对应二重根，试探项要乘 x 的平方。',2],
  ["(1+x^2)y'=1+y^2",0,'分离后两边都可用反正切积分。'],
  ["y'=\\frac{x^2+xy+y^2}{x^2}",1,'化为 1 加 y/x 再加其平方。'],
  ["y'+y=e^{2x}",2,'最高阶导数为一阶，左边是线性组合。']
]
function shuffle(){
  const list=[...drillCards]
  for(let i=list.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[list[i],list[j]]=[list[j],list[i]]}
  return list
}

export function EquationSprint(){
  const [list,reset]=useState(shuffle)
  const [index,setIndex]=useState(-1)
  const [score,mark]=useState(0)
  const [trial,second]=useState(false)
  const [feedback,show]=useState('')
  const [deadline,setDeadline]=useState(0)
  const [left,tick]=useState(10)
  const card=list[index]
  const cardTopRef=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    if(!card)return
    const c=cardTopRef.current?.closest('.coach-body') as HTMLElement|null
    const el=cardTopRef.current
    if(c&&el){
      const top=el.getBoundingClientRect().top-c.getBoundingClientRect().top+c.scrollTop-8
      c.scrollTo({top:Math.max(0,top),behavior:'instant' as ScrollBehavior})
    }
  },[index,card])
  useEffect(()=>{
    if(!card||feedback)return
    const update=()=>{const remaining=Math.max(0,Math.ceil((deadline-Date.now())/1000));tick(remaining);if(!remaining)show('时间到')}
    update()
    const timer=setInterval(update,120)
    return ()=>clearInterval(timer)
  },[deadline,feedback,card])
  function advance(){
    if(!card){reset(shuffle());mark(0)}
    setIndex(card?index+1:0);tick(10);second(false);show('');setDeadline(Date.now()+10000)
  }
  function choose(n:number){
    if(feedback||!card)return
    if(Date.now()>=deadline){show('时间到');return}
    if(n!==(trial?card[3]:card[1])){show('再看一眼');return}
    if(!trial && card[1]===4){second(true);return}
    mark(v=>v+1);show('答对了')
  }
  return <section className="coach-form ode-sprint" data-testid="ode-sprint">
    {!card?<><h2>{index<0?'认题型，不计算':'本轮答对 '+score+' / '+list.length}</h2>
      <p>20 道识别练习，每道 10 秒。这里的「齐次」指一阶方程 <MathText text={"$y'=F(y/x)$"}/>。二阶非齐次题还需在同一倒计时内选择特解形式。</p>
      <button className="coach-solid" onClick={advance}>{index<0?'开始 20 题':'再练一轮'}</button>
      <details><summary>一阶通解与二阶特征根</summary>
        <MathText as="div" text={"$y'+Py=Q$，令 $I=e^{\\int P dx}$，则 $y=(\\int IQ\\,dx+C)/I$。\\n两个不同实根各给一个指数项。重根时通解为 $(C_1+C_2x)e^{rx}$。共轭根 $a\\pm bi$ 时通解为 $e^{ax}(C_1\\cos bx+C_2\\sin bx)$。".replace('\\n','\n')}/>
        <p>右端为指数函数时，看指数是特征根的几重，特解就额外乘 x 的几次方。</p>
      </details></>:<>
      <div ref={cardTopRef}>
      <div className="coach-row"><b>{index+1} / 20</b><span role="timer">{left} 秒</span></div>
      <div className="ode-track" aria-hidden="true"><div style={{width:left*10+'%'}}/></div>
      <MathText text={'$$'+card[0]+'$$'} as="div" className="ode-question"/>
      {trial&&<p>指数记为 <MathText text={'$\\lambda$'}/>，特解怎么设？</p>}
      <div className="ode-options">{(trial?trials:families).map((label,n)=><button className="coach-small" disabled={!!feedback} key={label} onClick={()=>choose(n)}>{trial?<MathText text={'$'+label+'$'}/>:label}</button>)}</div>
      {feedback&&<section className="coach-entry" role="status">
        <b>{feedback} · {families[card[1]]}</b>{card[3]!==undefined&&<MathText as="div" text={'特解设为 $'+trials[card[3]]+'$'}/>}
        <p>{card[2]}</p><button className="coach-solid" onClick={advance}>{index===19?'查看成绩':'下一题'}</button>
      </section>}
      </div>
    </>}
  </section>
}
