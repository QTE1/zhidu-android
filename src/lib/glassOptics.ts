// Displacement affects only the backdrop. Text, icons, and hit targets keep
// their original coordinates, including while the button itself is pressed.
const targets = '.study-routes>button,.home-wordpack-card,.phase-link,.home-task,.z-shortcuts button,.study-composer'
const svgNS = 'http://www.w3.org/2000/svg'
let serial = 0

function svg<K extends keyof SVGElementTagNameMap>(name:K, attributes:Record<string,string|number>) {
  const node = document.createElementNS(svgNS,name)
  for (const [key,value] of Object.entries(attributes)) node.setAttribute(key,String(value))
  return node
}

function makeLens(width:number,height:number,radius:number) {
  const rim = Math.max(1,Math.round(Math.min(24,Math.min(width,height)*.3)))
  const canvas = document.createElement('canvas')
  canvas.width=width
  canvas.height=height
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const image = ctx.createImageData(width,height)
  const pixels = image.data
  // Rounded-rectangle signed distance and inward normal at each pixel.
  // Neutral red/green in the center, quadratic bending near the rim.
  for (let y=0; y<height; y++) {
    const py = y+.5-height/2
    const dy = Math.abs(py)-height/2+radius
    for (let x=0; x<width; x++) {
      const px=x+.5-width/2
      const dx=Math.abs(px)-width/2+radius
      const corner=dx>0 && dy>0
      const distance=corner ? Math.hypot(dx,dy) : Math.max(dx,dy)
      const weight=127*Math.max(0,Math.min(1,1+(distance-radius)/rim))**2
      const nx=corner ? dx/distance : Number(dx>dy)
      const ny=corner ? dy/distance : Number(dx<=dy)
      const i=4*(y*width+x)
      pixels[i]=128-Math.sign(px)*nx*weight
      pixels[i+1]=128-Math.sign(py)*ny*weight
      pixels[i+2]=128
      pixels[i+3]=255
    }
  }
  ctx.putImageData(image,0,0)
  const box = {x:0,y:0,width,height}
  const filter=svg('filter',{
    ...box,id:'zhidu-lens-'+(++serial),filterUnits:'userSpaceOnUse',
    primitiveUnits:'userSpaceOnUse','color-interpolation-filters':'sRGB',
  })
  filter.append(
    svg('feImage',{...box,href:canvas.toDataURL(),preserveAspectRatio:'none',result:'offsets'}),
    svg('feDisplacementMap',{in:'SourceGraphic',in2:'offsets',scale:rim*2.1,xChannelSelector:'R',yChannelSelector:'G'}),
  )
  return filter
}

export function mountGlassOptics(root:HTMLElement):()=>void {
  if (!/Chrome\//.test(navigator.userAgent) || typeof ResizeObserver==='undefined' ||
      !window.CSS?.supports('backdrop-filter','url(#lens) blur(2.5px) saturate(180%)')) return ()=>{}
  const html=document.documentElement
  const reduced=matchMedia('(prefers-reduced-transparency: reduce)')
  const bank=svg('svg',{width:0,height:0,'aria-hidden':'true',focusable:'false'})
  bank.style.position='absolute'
  const defs=svg('defs',{})
  bank.append(defs)
  // One displacement texture per distinct size, retained only while in use.
  const filters=new Map<string,{filter:SVGFilterElement;uses:number}>()
  const controls=new Map<HTMLElement,string>()
  function release(el:HTMLElement) {
    const key=controls.get(el)
    if (!key) return
    const entry=filters.get(key)
    if (entry && --entry.uses===0) {
      entry.filter.remove()
      filters.delete(key)
    }
    el.style.removeProperty('--refraction')
    controls.set(el,'')
  }
  function resize(el:HTMLElement) {
    if (!controls.has(el)) return
    const w=el.offsetWidth,h=el.offsetHeight
    if (!w || !h || w*h>384000) return release(el)
    const raw=getComputedStyle(el).borderTopLeftRadius
    const r=(parseFloat(raw)||0)*(raw.endsWith('%')?Math.min(w,h)/100:1)
    const radius=Math.round(Math.min(w/2,h/2,r))
    const key=w+'x'+h+'-'+radius
    if (controls.get(el)===key) return
    release(el)
    let entry=filters.get(key)
    if (!entry) {
      const filter=makeLens(w,h,radius)
      if (!filter) return
      defs.append(filter)
      entry={filter,uses:0}
      filters.set(key,entry)
    }
    entry.uses++
    controls.set(el,key)
    el.style.setProperty('--refraction','url(#'+entry.filter.id+') '+(document.documentElement.hasAttribute('data-surface')?'blur(10px) saturate(140%)':'blur(2.5px) saturate(180%)'))
  }
  const sizes=new ResizeObserver(entries=>{
    for (const {target} of entries) {
      try { resize(target as HTMLElement) }
      catch { release(target as HTMLElement) } // Canvas unavailable: keep the CSS fallback.
    }
  })
  function syncControls() {
    for (const el of controls.keys()) {
      if (root.contains(el) && el.matches(targets)) continue
      sizes.unobserve(el)
      release(el)
      controls.delete(el)
    }
    for (const el of root.querySelectorAll<HTMLElement>(targets)) {
      if (controls.has(el)) continue
      controls.set(el,'')
      sizes.observe(el,{box:'border-box'})
    }
  }
  // React can replace just the composer or a subject's buttons. Ignore text
  // and style updates; only the dashboard's child list needs watching.
  const changes=new MutationObserver(records=>{
    if (records.some(r=>[...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===1))) syncControls()
  })
  function clear() {
    changes.disconnect()
    sizes.disconnect()
    for (const el of controls.keys()) release(el)
    controls.clear()
    bank.remove()
  }
  function apply() {
    if (reduced.matches || html.matches('[data-opaque],[data-low-gpu],[data-flat-glass]') ||
        !html.hasAttribute('data-photo')) return clear()
    if (bank.isConnected)clear()
    document.body.append(bank)
    changes.observe(root,{childList:true,subtree:true})
    syncControls()
  }
  const prefs=new MutationObserver(apply)
  prefs.observe(html,{attributeFilter:['data-surface','data-photo','data-wall','data-opaque','data-low-gpu','data-flat-glass']})
  reduced.addEventListener('change',apply)
  apply()
  return ()=>{
    prefs.disconnect()
    reduced.removeEventListener('change',apply)
    clear()
  }
}
