import {useEffect,useRef} from 'react'
import type {LivePhase} from '../lib/liveAudio'

// A moving sky clipped to a circle. All rendering is local. The canvas never
// opens an audio device. CSS also supplies a static sky if WebGL is unavailable.
const vertex = 'attribute vec2 xy; void main(){gl_Position=vec4(xy,0.,1.);}'
const fragment =  `
precision highp float;
uniform float t;
uniform float energy;
uniform float side;
float rand(vec2 p){
  vec3 v=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  v+=dot(v,v.yzx+33.33);
  return fract((v.x+v.y)*v.z);
}
float noise(vec2 p){
  vec2 c=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(rand(c),rand(c+vec2(1.,0.)),f.x),mix(rand(c+vec2(0.,1.)),rand(c+1.),f.x),f.y);
}
float cloud(vec2 p){
  float v=0.;
  float a=.52;
  for(int i=0;i<5;++i){
    v+=a*noise(p);
    p=mat2(1.63,1.23,-1.23,1.63)*p+vec2(7.6,1.3);
    a*=.49;
  }
  return v;
}
void main(){
  vec2 uv=gl_FragCoord.xy/side;
  vec2 p=2.*uv-1.;
  float depth=sqrt(max(0.,1.-dot(p,p)));
  vec2 q=p*(1.13-.25*depth);
  float x=q.x;float y=q.y;
  float a=t*.125;
  float swell=.075*sin(3.*x+a*1.9)+.06*sin(4.5*x-a*.8)+energy*.07*sin(5.*x+a*4.);
  float h=y-swell-.18*x;
  float n=cloud(vec2(x*1.55+a,h*2.7));
  float n2=cloud(vec2(x*2.7-a*.4+n*.65,h*4.+n+a*.34));
  float w=h+.45*(n-.50)+.29*(n2-.5);
  vec3 white=vec3(.985,.997,1.);
  vec3 pale=vec3(.65,.90,1.);
  vec3 sky=mix(white,pale,smoothstep(.04,.93,1.-uv.y+n*.12));
  sky=mix(sky,vec3(.29,.76,1.),smoothstep(.04,.83,.48-w)*.90);
  vec3 water=mix(vec3(.075,.58,.99),vec3(.015,.26,.82),smoothstep(.0,.87,-w+.12*sin(a+x*4.)));
  vec3 color=mix(sky,water,smoothstep(.06,.67,.25-w));
  float crest=w+.04*sin(8.*x+3.*a)+.16*(n2-.5);
  float fog=exp(-pow(abs(crest-.02)*3.8,2.))*(.48+.49*n2);
  color=mix(color,white,fog);
  float mist=h-.26+.18*sin(2.6*x-a*1.45)+.47*(n2-.5);
  color=mix(color,white,.43*exp(-pow(abs(mist)*5.7,2.)));
  float streak=h+.42+.31*(n-.5)+.18*sin(2.4*x+a);
  color=mix(color,vec3(.35,.82,1.),.55*exp(-pow(abs(streak)*5.4,2.)));
  color+=.042*(n2-.45)+.009*(rand(gl_FragCoord.xy)-.5);
  gl_FragColor=vec4(color,1.);
}
`

export function VoiceOrb({phase,muted,hidden}:{phase:LivePhase;muted:boolean;hidden:boolean}) {
  const ref=useRef<HTMLCanvasElement>(null)
  const power=useRef(0)
  power.current = muted ? 0 : phase==='talk' ? 1 : phase==='wait' ? 0.6 : phase==='listen' ? 0.33 : 0.12
  useEffect(()=>{
    const canvas=ref.current
    if(!canvas||hidden)return
    const gl=canvas.getContext('webgl',{alpha:false,antialias:false,powerPreference:'low-power',depth:false,stencil:false})
    if(!gl)return
    const program=gl.createProgram()
    if(!program)return
    const buffer=gl.createBuffer()
    function release(){
      gl?.deleteBuffer(buffer)
      gl?.deleteProgram(program)
      canvas?.classList.remove('is-painted')
    }
    for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]] as const){
      const shader=gl.createShader(type)
      if(!shader){release();return}
      gl.shaderSource(shader,source)
      gl.compileShader(shader)
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){gl.deleteShader(shader);release();return}
      gl.attachShader(program,shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(program)
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)){release();return}
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW)
    const pos=gl.getAttribLocation(program,'xy')
    gl.enableVertexAttribArray(pos)
    gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0)
    const time=gl.getUniformLocation(program,'t')
    const energy=gl.getUniformLocation(program,'energy')
    const side=gl.getUniformLocation(program,'side')
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)')
    let frame=0,previous=0,t=3.6,p=power.current
    function paint(now:number){
      if(!canvas||!gl||gl.isContextLost())return
      if(!reduced.matches)frame=requestAnimationFrame(paint)
      if(previous&&now-previous<1000/(power.current>.5?26:18))return
      const delta=previous?Math.min(.1,(now-previous)/1000):0
      previous=now
      p+=(power.current-p)*.14
      t+=delta*(.54+p*1.36)
      gl.uniform1f(time,t)
      gl.uniform1f(energy,p)
      gl.uniform1f(side,canvas.width)
      gl.viewport(0,0,canvas.width,canvas.height)
      gl.drawArrays(gl.TRIANGLES,0,3)
      canvas.classList.add('is-painted')
    }
    function update(){
      cancelAnimationFrame(frame)
      previous=0
      if(!document.hidden)paint(performance.now())
    }
    function lost(){cancelAnimationFrame(frame);canvas?.classList.remove('is-painted')}
    document.addEventListener('visibilitychange',update)
    reduced.addEventListener('change',update)
    canvas.addEventListener('webglcontextlost',lost)
    update()
    return ()=>{
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange',update)
      reduced.removeEventListener('change',update)
      canvas.removeEventListener('webglcontextlost',lost)
      release()
    }
  },[hidden])
  return <span data-testid="voice-cloud-orb" className="cloud-sphere" aria-hidden="true">
    <canvas ref={ref} width={400} height={400}/>
  </span>
}
