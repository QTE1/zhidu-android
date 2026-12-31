import {useState} from 'react'
import {Check} from 'lucide-react'
import {applyFinish,readFinish,wallpaperNames,scenic,hasPhoto,originalFinish,type Wallpaper,type Finish} from '../lib/glass'

export function WallOptions({opaque}:{opaque:boolean}){
  const [finish,setFinish]=useState(readFinish)
  function change(patch:Partial<Finish>){
    const next={...finish,...patch}
    setFinish(next)
    applyFinish(next)
  }
  const simple=typeof document!=='undefined'&&document.documentElement.hasAttribute('data-low-gpu')
  const disabled=opaque||!hasPhoto(finish.wall)
  const groups:[string,readonly Wallpaper[]][]=[['经典',['classic','lights']],['照片玻璃',['palace','dahlia','stars']],['Glass Surface · 液态玻璃面板',scenic]]
  return <section className="wall-options" aria-label="壁纸和玻璃">
    <div className="wall-title"><b>主题</b><button type="button" onClick={()=>change(originalFinish)}>恢复默认</button></div>
    {groups.map(([title,keys])=><div className="wall-category" key={title}><h4>{title}</h4>
    <div className="wall-picker">
      {keys.map(key=>
        <button type="button" key={key} aria-label={wallpaperNames[key]} aria-pressed={finish.wall===key}
          onClick={()=>change({wall:key})}>
          <span data-scene={key}>{finish.wall===key&&<Check size={18}/>}</span>
          {wallpaperNames[key]}
        </button>)}
    </div></div>)}
    {opaque?<p>已开启降低透明度，关闭后可看到壁纸和玻璃效果。</p>:
      finish.wall==='classic'?<p>纯色背景和简洁的黑白控件，跟随浅色或深色模式。</p>:finish.wall==='lights'?<p>使用四种柔光色。选择照片可调节模糊和折射。</p>:null}
    <label>玻璃浓度<input type="range" min="3" max="36" value={finish.alpha} aria-label="玻璃浓度"
        disabled={disabled} onChange={e=>change({alpha:e.currentTarget.valueAsNumber})}/><output>{finish.alpha}%</output></label>
    <label>背景模糊<input type="range" min="0" max="26" value={finish.blur} aria-label="背景模糊"
        disabled={disabled} onChange={e=>change({blur:e.currentTarget.valueAsNumber})}/><output>{finish.blur}px</output></label>
    <div className="wall-refraction"><span>边缘折射</span>
      <button type="button" role="switch" aria-label="边缘折射" aria-checked={!disabled&&!simple&&finish.refract}
        disabled={disabled||simple} onClick={()=>change({refract:!finish.refract})}/>
    </div>
    {simple&&<p>此设备自动使用轻量玻璃，保留高光并关闭卡片模糊与折射。</p>}
    <small>照片由 danielbuechele、vultilion 提供（CC BY 2.0），夜空由 SpaceX 提供（CC0）。Glass Surface 场景来自 React Bits（David Haz）。图标来自 Phosphor（MIT）。</small>
  </section>
}
