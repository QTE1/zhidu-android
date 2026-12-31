// Run with node tests/e2e/voiceCall.mjs. Exercises VoiceRoom with simulated Android bridge and touch events.
import { chromium, expect } from '@playwright/test'
import { createServer } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const cacheDir = await mkdtemp(join(tmpdir(), 'zhidu-voice-test-'))
const html = `<!doctype html><meta name="viewport" content="width=device-width"><div id="root"></div>
<script type="module">
import React from 'react'
import { createRoot } from 'react-dom/client'
import { VoiceRoom } from '/src/components/VoiceRoom.tsx'
import { defaults } from '/src/lib/coach.ts'
import '/src/index.css'
import '/src/study.css'
import '/src/components/assistant.css'
import '/src/components/coach.css'
import '/src/mobile.css'
import {createDefaultAppState} from '/src/lib/storage.ts'
const settings = { ...defaults, api: location.search ? 'https://maas-api.antdigital.com/v1' : 'https://asr.example.com/v1', model: 'test' }
createRoot(document.querySelector('#root')).render(React.createElement(VoiceRoom, {
  p: settings, name: '知渡', bank: [{subject:'math',moduleId:'math_limit',id:'q',stem:'测试',options:[],answer:'A',year:2023}], state: createDefaultAppState(), patch() {}, summary: '近期极限题两次出错', sub: 'math', close() { window.closedCall = true }, fold() {},
}))
</script>`
const server = await createServer({
  configFile: false, cacheDir, logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
  optimizeDeps: { entries: ['src/components/VoiceRoom.tsx'], include: ['react', 'react-dom/client'] },
  plugins: [tailwindcss(),{
    name: 'voice-test',
    configureServer(vite) {
      vite.middlewares.use('/voice-test', async (_req, res) => {
        res.setHeader('Content-Type', 'text/html')
        res.end(await vite.transformIndexHtml('/voice-test.html', html))
      })
    },
  }],
})
let browser
try {
  await server.listen()
  const url = server.resolvedUrls.local[0]
  browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message) })
  await page.route('**/*', route => route.request().url().startsWith(url) ? route.continue() : route.abort())
  await page.addInitScript(() => {
    const listeners = new Map()
    window.events = { streams: [], captures: [], stopped: [], listens: 0, played: [], silence: [] }
    const counts = window.events
    window.emit = (key, event) => listeners.get(key)?.forEach(fn => fn(event))
    window.heard = wav => window.emit('voiceHeard', { id: counts.captures.at(-1), wav })
    const service = {
      hasKey: async () => ({ saved: true }),
      ...(location.search==='?pack'?{
        voiceModelStatus:async()=>({ready:!!window.pack}),
        downloadVoiceModel:async()=>{
          window.emit('voiceModelProgress',{received:500,total:1000,percent:50})
          return new Promise(resolve=>{window.finishPack=()=>{window.pack=true;resolve({ready:true})}})
        },
      }:{}),
      addListener: async (name, fn) => {
        if (!listeners.has(name)) listeners.set(name, new Set())
        listeners.get(name).add(fn)
        return { remove: async () => listeners.get(name).delete(fn) }
      },
      recordStart: async ({id,keepPlayback}) => { counts.captures.push(id); counts.resumeKept=!!keepPlayback; return {started: true} },
      callStop: async ({id,keepPlayback}) => { counts.stopped.push(id); counts.muteKept=!!keepPlayback },
      transcribeLocal: async ({wav}) => {
        counts.local=(counts.local||0)+1
        if (wav==='late') return new Promise(r=>{window.finishLate=()=>r({text:'迟到的识别'})})
        return {text:wav}
      },
      transcribe: async ({wav}) => {
        counts.cloud=(counts.cloud||0)+1
        if (wav === 'pending') return new Promise(r => { window.finishOld = () => r({text:'不该发送'}) })
        if (wav === 'unsupported') throw Error('HTTP 404')
        return {text:wav}
      },
      listen: async () => {
        counts.listens++
        if (counts.listens <= 4) throw Error('CLIENT 5')
        return new Promise(r => {window.systemResult = text => r({ text })})
      },
      stopListening: async () => window.systemResult?.('取消时返回的旧内容'),
      ttsAbort: async () => {}, stopSpeakCloud: async () => {}, speak: async ({text}) => {
        if(text){
          (counts.lines??=[]).push(text)
          if(text.includes('练习放在屏幕上了'))counts.buttonsShown=!!document.querySelector('.voice-sheet .agent-list button')?.getClientRects().length
          counts.tts=text;setTimeout(()=>window.emit('ttsDone',{}),200)
        }
      },
      stopHttp: async ({id}) => { counts.silence.push(id) },
      speakHttp: async ({id}) => { counts.played.push(id); return {started:true} },
      stop: async () => {},
      stream: async ({id,data}) => {
        const n = counts.streams.push(data)
        if(JSON.parse(data).messages.at(-1).content.includes('先思考再回答'))await new Promise(resolve=>{window.resumeAnswer=resolve})
        const answer = '这是老师的第' + n + '条答复。'
        for(const content of window.replyChunks||[answer]){
          const chunk = JSON.stringify({choices:[{delta:{content}}]})
          window.emit('streamChunk', {id,data:'data: '+chunk+'\n\n'})
        }
        window.emit('streamEnd', {id,status:200})
        return {status:200}
      }
    }
    window.CapacitorPlatforms = { currentPlatform: {getPlatform:()=> 'android', registerPlugin:()=>service} }
  })
  await page.goto(url+'voice-test')
  const control = name => page.getByRole('button', {name,exact:true})
  const room = page.locator('.voice-room')
  const snapshot=async name=>{
    await page.waitForTimeout(260)
    if(process.env.ZHIDU_SHOTS)await page.screenshot({path:join(process.env.ZHIDU_SHOTS,name+'.png')})
  }
  const checkLayout=async()=>{
    const clipped=await page.evaluate(()=>Array.from(document.querySelectorAll('.voice-topbar button,.voice-controls button,.voice-orb,.voice-error-inline')).filter(el=>{
      const r=el.getBoundingClientRect()
      return r.width>0 && (r.left<0||r.right>innerWidth+1||r.top<0||r.bottom>innerHeight+1||r.width<42||r.height<40)
    }).map(el=>el.getAttribute('aria-label')||el.className))
    expect(clipped).toEqual([])
  }
  await expect(page.getByTestId('voice-cloud-orb')).toBeVisible()
  await expect(control('隐藏字幕')).toBeVisible()
  await control('隐藏字幕').click()
  await control('显示字幕').click()
  await control('通话选项').click()
  await expect(page.getByRole('menu')).toBeVisible()
  await expect(page.locator('[data-testid="voice-tone-rows"]')).toBeVisible()
  await expect(page.locator('[data-testid="voice-tone-rows"] [data-selected]')).toHaveCount(5)
  if (process.env.ZHIDU_SHOTS) await page.screenshot({ path: join(process.env.ZHIDU_SHOTS, 'voice-tone-menu.png') })
  const picked = await page.evaluate(() => {
    document.querySelector('[data-testid="voice-tone-yunxi"]')?.click()
    return localStorage.getItem('ui.zhidu.callVoice')
  })
  expect(picked).toBe('yunxi')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await page.evaluate(()=>document.activeElement?.blur())
  await checkLayout()
  await snapshot('call-ready')
  await control('通话文字与记录').click()
  await expect(page.getByTestId('voice-text-sheet')).toBeVisible()
  await expect(control('退出通话')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('voice-text-sheet')).toHaveCount(0)
  for(const [width,height] of [[320,568],[844,390],[412,915]]){
    await page.setViewportSize({width,height})
    await checkLayout()
  }
  await page.setViewportSize({width:390,height:844})
  const phase = value => expect(room).toHaveAttribute('data-phase',value)
  await expect(page.locator('.voice-ready-tip')).toBeVisible()
  await control('接通').click()
  await phase('listen')
  await page.evaluate(()=>window.heard('pending'))
  await page.waitForFunction(()=>!!window.finishOld)
  await control('静音').click()
  await page.evaluate(()=>window.finishOld())
  await control('取消静音').click()
  await page.waitForFunction(()=>window.events.captures.length===2)
  await page.evaluate(()=>window.heard('第一道题怎么解'))
  await page.waitForFunction(()=>window.events.played.length===1)
  await phase('talk')
  await snapshot('call-talking')
  const previousStops = await page.evaluate(()=>window.events.silence.length)
  await control('静音').click()
  await expect(room).toHaveAttribute('data-muted','true')
  await phase('talk')
  expect(await page.evaluate(()=>window.events.muteKept)).toBe(true)
  await control('取消静音').click()
  await phase('talk')
  expect(await page.evaluate(()=>window.events.resumeKept)).toBe(true)
  expect(await page.evaluate(()=>window.events.silence.length)).toBe(previousStops)
  await control('通话文字与记录').click()
  await expect(control('挂断')).toBeVisible()
  await snapshot('call-text')
  await control('关闭文字面板').click()
  await page.evaluate(()=>window.heard('第二道题换个思路'))
  await page.waitForFunction(()=>window.events.played.length===2)
  const state = await page.evaluate(()=>window.events)
  expect(state.streams).toHaveLength(2)
  expect(state.streams[0]).toContain('第一道题怎么解')
  expect(state.streams[1]).toContain('第二道题换个思路')
  expect(state.stopped).toContain(state.captures[0])
  expect(state.silence).toContain(state.played[0])
  await page.evaluate(()=>window.emit('httpTtsDone',{id:window.events.played.at(-1)}))
  await phase('listen')
  // Outside the short speaker echo window the student can repeat the teacher verbatim.
  await page.waitForTimeout(1400)
  await page.evaluate(()=>window.heard('这是老师的第2条答复。'))
  await page.waitForFunction(()=>window.events.played.length===3)
  await page.evaluate(()=>window.emit('httpTtsDone',{id:window.events.played.at(-1)}))
  await phase('listen')
  await page.evaluate(()=>window.emit('voiceHeardError',{id:window.events.captures.at(-1),message:'麦克风录音中断，请重新连接。'}))
  await phase('pause')
  await control('继续').click()
  await phase('listen')
  await page.evaluate(()=>window.heard('unsupported'))
  await expect(room).toHaveAttribute('data-phase','pause',{timeout:15000})
  await expect(room.getByRole('alert')).toContainText('CLIENT 5')
  await checkLayout()
  await snapshot('call-paused')
  await control('继续').click()
  await page.waitForFunction(()=>!!window.systemResult)
  await page.evaluate(()=>window.systemResult('第三次提问'))
  await page.waitForFunction(()=>window.events.played.length===4)
  await phase('talk')
  await page.getByTestId('voice-orb').click()
  await phase('listen')
  await control('挂断').click()
  expect(await page.evaluate(()=>window.closedCall)).toBe(true)
  expect(await page.evaluate(()=>window.events.streams.length)).toBe(4)
  await page.goto(url+'voice-test?ant')
  await expect(page.locator('.voice-ready-tip')).toBeVisible()
  await page.evaluate(()=>document.documentElement.setAttribute('data-theme','dark'))
  await control('接通').click()
  await phase('listen')
  await checkLayout()
  await snapshot('call-dark')
  await page.evaluate(()=>window.heard('这道高数题怎么解'))
  await page.waitForFunction(()=>window.events.tts)
  await phase('listen')
  const ant = await page.evaluate(()=>window.events)
  expect([ant.cloud||0,ant.listens,ant.local,ant.played.length,ant.streams.length]).toEqual([0,0,1,0,1])
  expect(ant.streams[0]).toContain('这道高数题怎么解')
  expect(ant.tts).toContain('老师的第1条答复')
  await page.evaluate(()=>window.heard('late'))
  await page.waitForFunction(()=>!!window.finishLate)
  await control('静音').click()
  await snapshot('call-muted')
  await page.evaluate(()=>window.finishLate())
  await control('取消静音').click()
  await page.waitForFunction(()=>window.events.captures.length===2)
  await page.evaluate(()=>window.heard('能再讲简单点吗'))
  await page.waitForFunction(()=>window.events.streams.length===2)
  await phase('listen')
  await page.evaluate(()=>window.heard('先思考再回答'))
  await page.waitForFunction(()=>!!window.resumeAnswer)
  await control('静音').click()
  await phase('wait')
  await page.evaluate(()=>window.resumeAnswer())
  await page.waitForFunction(()=>window.events.tts?.includes('第3条答复'))
  await phase('listen')
  await expect(room).toHaveAttribute('data-muted','true')
  console.log('PASS mute maintains current generation and speech, and blocks the late recognition')
  await control('挂断').click()
  expect((await page.evaluate(()=>window.events.streams)).join('')).not.toContain('迟到的识别')
  console.log('PASS Ant local ASR → text chat → system TTS, mute/restart, three turns')
  await page.goto(url+'voice-test?pack')
  await expect(page.locator('.voice-ready-tip')).toBeVisible()
  await control('接通').click()
  const pack=page.getByRole('dialog',{name:'本机中文语音包'})
  await pack.getByRole('button',{name:/下载/}).click()
  await expect(pack).toContainText('50%')
  if(process.env.ZHIDU_SHOTS)await page.screenshot({path:join(process.env.ZHIDU_SHOTS,'voice-pack.png')})
  await page.evaluate(()=>window.finishPack())
  await pack.getByRole('button',{name:'完成'}).click()
  expect(await page.evaluate(()=>window.events.captures.length)).toBe(0)
  await control('接通').click()
  await phase('listen')
  await control('挂断').click()
  console.log('PASS first-use voice pack progress, no recording until reconnect')
  await page.goto(url+'voice-test?words')
  await expect(page.locator('.voice-ready-tip')).toBeVisible()
  await control('接通').click();await phase('listen')
  const speakTest=async (question,chunks,want)=>{
    const n=await page.evaluate(([q,chunks])=>{
      window.events.lines=[]
      window.replyChunks=chunks
      window.heard(q)
      return window.events.streams.length
    },[question,chunks])
    await page.waitForFunction(n=>window.events.streams.length>n&&window.events.lines.length>0,n).catch(async e=>{
      console.log(question,await page.evaluate(()=>[window.events.local,window.events.streams.length,window.events.lines,document.querySelector('.voice-room')?.innerText]))
      throw e
    })
    await phase('listen')
    const got=await page.evaluate(()=>window.events.lines)
    console.log('TTS',got)
    expect(got.join('').replace(/\s/g,'')).toBe(want)
  }
  await speakTest('怎么求极限',['先看分母。\n','\n再看分子。','\n最后代入'],'先看分母。再看分子。最后代入')
  await speakTest('讲下一步',['**先化简。','**\n- **第一步**\n','- 代入数值'],'先化简。第一步代入数值')
  await speakTest('只说一句',['先求导。'],'先求导。')
  await speakTest('根号怎么读',['$\\sqrt{x^2}$。'],'根号下x的平方。')
  await speakTest('我算不出这道题',['先写出已知量。','再看要求什么'],'先写出已知量。再看要求什么')
  await speakTest('看不出这题考什么',['这一题考极限。'],'这一题考极限。')
  await speakTest('刚练的那道题错在哪',['先查定义域。','再代入。'],'先查定义域。再代入。')
  await expect(page.locator('.voice-sheet .agent-list button')).toHaveCount(0)
  await speakTest('推荐几道极限题',['先做一元极限。','再做一道\n[[STUDY:{"choices":[{"kind":"practice","scope":"math_limit","count":1}]}]]'],'先做一元极限。再做一道练习放在屏幕上了。')
  await expect(page.locator('.voice-sheet .agent-list button')).toBeVisible()
  expect(await page.evaluate(()=>window.events.buttonsShown)).toBe(true)
  expect(await page.evaluate(()=>window.events.lines)).toEqual(['先做一元极限。','再做一道','练习放在屏幕上了。'])
  const prompt=await page.evaluate(()=>window.events.streams[0])
  expect(prompt).toContain('近期极限题两次出错')
  expect(prompt).not.toMatch(/先结论|末总结|小动作/)
  console.log('PASS actual streamed utterances, spoken math, context, visible exercise button before audio')
  expect(errors).toEqual([])
  console.log('Passed: muted late ASR, speech interruption, capture failure, ASR fallback, retry exhaustion, reconnect, tap to stop, hang up')
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await browser?.close()
  await server.close()
  await rm(cacheDir, { recursive: true, force: true })
}
