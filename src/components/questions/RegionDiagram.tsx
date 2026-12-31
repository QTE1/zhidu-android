import type { ReactNode } from 'react'

function point(x:number,y:number,label:string,dx=7,dy=-6) {
  return <g><circle cx={x} cy={y} r="2.6" fill="currentColor"/><text x={x+dx} y={y+dy}>{label}</text></g>
}

// Draw from the equations printed in the question. The trapezoid shows an
// arbitrary interior position of C, so the drawing doesn't reveal the optimum.
const regions:Record<string,{title:string;origin:number;drawing:ReactNode}>={
  math_2020_q20:{title:'两直线和 x = 1 围成的三角形',origin:55,drawing:<>
    <path className="region" d="M55 148 L162 34 V91 Z"/>
    <path className="curve" d="M55 148 L178 17 M55 148 L232 54 M162 34 V91"/>
    <path className="guide" d="M162 91 V148"/>
    {point(162,34,'(1, 2)',9,4)}{point(162,91,'(1, 1)',9,13)}
    <text x="83" y="64">y = 2x</text><text x="225" y="46">y = x</text><text x="159" y="166">1</text>
  </>},
  math_2020_q37:{title:'由 x 轴、y = x 和 x = 1 围成的积分区域 D',origin:58,drawing:<>
    <path className="region" d="M58 148 H176 V30 Z"/>
    <path className="curve" d="M58 148 L190 16 M176 30 V148 H58"/>
    <path className="guide" d="M58 30 H176"/>
    <text x="91" y="75">y = x</text><text x="190" y="90">x = 1</text><text x="135" y="117">D</text>
    {point(176,30,'(1, 1)',11,5)}{point(176,148,'1',-3,17)}<text x="39" y="35">1</text>
  </>},
  math_2020_q52:{title:'抛物线 y = 1 − x² 下方的等腰梯形 ABCD',origin:150,drawing:<>
    <path className="region" d="M40 148 L95 61 H205 L260 148 Z"/>
    <path className="curve" d="M40 148 Q150 -84 260 148 M40 148 L95 61 H205 L260 148"/>
    <path className="guide" d="M205 61 V148"/>
    {point(40,148,'A',-5,18)}{point(260,148,'B',-5,18)}{point(205,61,'C',9,-5)}{point(95,61,'D',-18,-5)}
    <text x="166" y="24">y = 1 − x²</text>
  </>},
  math_2023_q49:{title:'抛物线右支与 y 轴、y = 2 所围的积分区域 D',origin:55,drawing:<>
    <path className="region" d="M55 148 Q114 148 173 30 H55 Z"/>
    <path className="curve" d="M55 148 Q114 148 173 30 H55 V148"/>
    <path className="guide" d="M173 30 V148"/>
    {point(173,30,'(2, 2)',9,4)}<text x="36" y="35">2</text><text x="169" y="166">2</text>
    <text x="81" y="21">y = 2</text><text x="165" y="84">x = √(2y)</text><text x="91" y="88">D</text>
  </>},
}

export function RegionDiagram({id}:{id:string}){
  const info=regions[id]
  if(!info)return null
  const x=info.origin
  return <figure className="region-diagram">
    <svg role="img" aria-label={info.title} viewBox="0 0 300 176" width="300" style={{width:'100%',maxWidth:300,height:'auto',margin:'8px auto 0'}} fontSize="14" fontFamily="Georgia,serif" fill="currentColor">
      <path stroke="currentColor" strokeWidth="1.2" fill="none" d={`M14 148 H281 l-6 -3 m6 3 l-6 3 M${x} 157 V9 l-3 6 m3 -6 l3 6`}/>
      <text x={x-17} y="165">O</text><text x="286" y="152">x</text><text x={x-16} y="16">y</text>
      {info.drawing}
    </svg>
    <figcaption>按题意绘制的示意图</figcaption>
  </figure>
}
