import {useMemo,useState} from 'react'
import {QuickHelp} from './Learning'
import {MathText} from './MathText'

const shapes=[
  ['柱面','x^2+y^2=1','缺 z 时，平面曲线沿 z 轴方向延伸。截面是圆就是圆柱，双曲线就是双曲柱。'],
  ['锥面','x^2+y^2-z^2=0','移项、配方后，三个平方项异号且常数为零。水平截面半径与高度的绝对值成正比。'],
  ['椭球面','x^2/4+y^2+z^2=1','三个平方项全正，右侧为 1。有界且封闭，三轴等长时就是球面。'],
  ['椭圆抛物面','z=x^2+2y^2','两个平方项同号，另一个变量是一次项。等高截面为椭圆，系数相等时为旋转抛物面。'],
  ['双曲抛物面','z=x^2-y^2','两个平方项异号，另一个变量是一次项。沿两个方向截出的抛物线开口相反，形似马鞍。'],
  ['单叶双曲面','x^2+y^2-z^2=1','右侧为 1，一个负号，腰部仍有截面，整张曲面连通。'],
  ['双叶双曲面','-x^2-y^2+z^2=1','右侧为 1，两个负号。中间没有截面，上下两叶分开。']
] as const

function mesh(i:number,angle:number) {
  const c=Math.cos(angle),s=Math.sin(angle)
  const project=(x:number,y:number,z:number)=>{
    const depth=x*s+y*c
    return [160+50*(x*c-y*s),106+50*(.39*depth-.92*z),depth*.92+z*.39]
  }
  const location=(u:number,v:number,sign:number)=>{
    const a=u*2*Math.PI, x=Math.cos(a),y=Math.sin(a),t=v*2-1
    if(i===0)return project(x,y,1.55*t)
    if(i===1)return project(1.15*x*t,1.15*y*t,1.55*t)
    if(i===2)return project(2*x*Math.cos(t*Math.PI/2),y*Math.cos(t*Math.PI/2),Math.sin(t*Math.PI/2))
    if(i===3)return project(1.5*x*v,1.5*y*v/Math.SQRT2,2.25*v*v-1.1)
    if(i===4){const a=2.2*u-1.1,b=1.1*t;return project(a,b,a*a-b*b)}
    if(i===5)return project(.78*x*Math.cosh(t*1.12),.78*y*Math.cosh(t*1.12),.78*Math.sinh(t*1.12))
    return project(.78*x*Math.sinh(v*1.12),.78*y*Math.sinh(v*1.12),sign*.78*Math.cosh(v*1.12))
  }
  const polys=[]
  for(const sign of i===6?[-1,1]:[1])for(let j=0;j<24;j++)for(let k=0;k<14;k++){
    const pts=[[0,0],[1,0],[1,1],[0,1]].map(([a,b])=>location((j+a)/24,(k+b)/14,sign))
    polys.push({depth:pts.reduce((z,p)=>z+p[2],0)/4,points:pts.map(([x,y])=>x.toFixed(1)+','+y.toFixed(1)).join(' '),light:48+12*Math.cos(j*Math.PI/12+angle)+k*.75})
  }
  return polys.sort((a,b)=>a.depth-b.depth)
}

export function SurfaceAtlas(){
  const [index,select]=useState(0)
  const [angle,rotate]=useState(31)
  const [name,equation,hint]=shapes[index]
  const faces=useMemo(()=>mesh(index,angle*Math.PI/180),[index,angle])
  const guide='先化为非退化标准式。缺变量看柱面，一次项看抛物面，异号等零看锥面。右边化为 1 后，全正椭球，一负单叶，两负双叶。出现两个同系数平方项的和时，看是否能绕第三轴旋转。例如 $z=y^2$ 绕 z 轴得到 $z=x^2+y^2$。全正平方和等于零只表示一个点。'
  const askContext=[
    `二次曲面识别 · ${name}`,
    `标准方程：$${equation}$`,
    hint,
    `记法与适用条件：${guide}`,
  ].join('\n')
  return <section className="surface-atlas" data-testid="surface-atlas">
    <b>二次曲面识别</b>
    <div className="atlas-tabs">{shapes.map(([n],i)=><button type="button" key={n} aria-pressed={index===i} onClick={()=>select(i)}>{n}</button>)}</div>
    <svg viewBox="0 0 320 212" role="img" aria-label={name+'空间示意图'}>
      <path d="M160 10V202" stroke="currentColor" strokeDasharray="3 4" opacity=".38"/>
      <text x="168" y="15" fill="currentColor" fontSize="13">z</text>
      {faces.map((f,i)=><polygon key={i} points={f.points} fill={'hsl(173 44% '+f.light+'%)'} fillOpacity=".79" stroke="#0d625e" strokeWidth=".43"/>)}
    </svg>
    <div><b>{name}</b>　<MathText text={'$'+equation+'$'}/></div>
    <input type="range" min="-180" max="180" value={angle} aria-label="旋转曲面观察角度" onChange={e=>rotate(+e.target.value)}/>
    <p>{hint}</p>
    <details><summary>记法与适用条件</summary>
      <p>先化为非退化标准式。缺变量看柱面，一次项看抛物面，异号等零看锥面。右边化为 1 后，全正椭球，一负单叶，两负双叶。</p>
      <p>出现两个同系数平方项的和时，看是否能绕第三轴旋转。例如 <MathText text={'$z=y^2$'}/> 绕 z 轴得到 <MathText text={'$z=x^2+y^2$'}/>。全正平方和等于零只表示一个点。</p>
    </details>
    <QuickHelp context={askContext} subject="math" label="随手问 AI"/>
  </section>
}
