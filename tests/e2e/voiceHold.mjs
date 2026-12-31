// Run with node tests/e2e/voiceHold.mjs. Exercises Tutor with simulated Android bridge and touch events.
import { chromium, expect } from '@playwright/test'
import { createServer } from 'vite'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const cacheDir = await mkdtemp(join(tmpdir(), 'zhidu-voice-test-'))
const html = `<!doctype html><meta name="viewport" content="width=device-width"><div id="root"></div>
<script type="module">
import React from 'react'
import { createRoot } from 'react-dom/client'
import { Tutor } from '/src/components/Tutor.tsx'
import { defaults } from '/src/lib/coach.ts'
import '/src/components/coach.css'
import '/src/mobile.css'
const settings = { ...defaults, api: location.search ? 'https://maas-api.antdigital.com/v1' : 'https://asr.example.com/v1', model: 'test' }
createRoot(document.querySelector('#root')).render(React.createElement(Tutor, {
  settings, change() {}, summary: '', subject: 'math',
}))
</script>`
const server = await createServer({
  configFile: false, cacheDir, logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
  optimizeDeps: { entries: ['src/components/Tutor.tsx'], include: ['react', 'react-dom/client'] },
  plugins: [{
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
    window.counts = { cancel: 0, send: 0, system: 0 }
    const listeners = new Map()
    window.emit = (key, event) => listeners.get(key)?.forEach(fn => fn(event))
    const service = {
      hasKey: async () => ({ saved: true }),
      speak:async({text})=>{if(text){window.heardReading=text;setTimeout(()=>window.emit('ttsDone',{}),20)}},
      addListener: async (name, fn) => { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); return { remove: async () => listeners.get(name)?.delete(fn) } },
      recordStart: async () => {window.began=true;return { started: true }},
      ...(location.search==='?pack'?{
        voiceModelStatus:async()=>{window.checked=true;return {ready:!!window.pack}},
        downloadVoiceModel:async()=>{
          window.installAttempts=(window.installAttempts||0)+1
          if(window.installAttempts===1)throw Error('下载未完成，请重试')
          return new Promise(resolve=>{window.endInstall=()=>resolve({ready:false,cancelled:true})})
        },
        cancelVoiceModel:async()=>{window.endInstall();return {cancelled:true}},
        importVoiceModel:async()=>{window.pack=true;return {ready:true}},
      }:{}),
      recordStop: async () => ({ ms: 2100, bytes: 67200, wav: 'mock' }),
      recordCancel: async () => { window.counts.cancel++ },
      transcribeLocal: async ({wav}) => {
        if (wav !== 'mock') throw Error('Unexpected WAV')
        window.localCalls=(window.localCalls||0)+1
        return {text:'本机中文识别提问'}
      },
      transcribe: async () => {
        window.cloudCalls=(window.cloudCalls||0)+1
        if (window.missing) throw Error('语音识别端点不存在（HTTP 404）')
        return { text: '云端识别提问' }
      },
      listen: async () => { window.counts.system++; return { text: '手机识别提问' } },
      stopListening: async () => {},
      request: async () => {
        window.counts.send++
        return { status: 200, body: JSON.stringify({ choices: [{ message: { content: '测试回复 $x\\neq 2$，a well-known task' } }] }) }
      },
    }
    window.CapacitorPlatforms = {
      currentPlatform: { getPlatform: () => 'android', registerPlugin: () => service },
    }
  })
  await page.goto(url + 'voice-test', { waitUntil: 'domcontentloaded' })
  const mic = page.getByTestId('tutor-voice-btn')
  const status = page.getByTestId('tutor-voice-status')
  const session = await page.context().newCDPSession(page)
  async function touch(type, point) {
    await session.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] })
  }
  async function down(stage = '正在录音') {
    await expect(mic).toBeEnabled()
    await mic.scrollIntoViewIfNeeded()
    const box = await mic.boundingBox()
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    await touch('touchStart', point)
    await expect(status).toContainText(stage)
    return point
  }
  const point = await down()
  await touch('touchMove', { ...point, y: point.y - 90 })
  await expect(status).toContainText('松开取消')
  await touch('touchEnd')
  await expect(status).toHaveCount(0)
  expect(await page.evaluate(() => window.counts)).toEqual({ cancel: 1, send: 0, system: 0 })
  await down()
  await touch('touchEnd')
  await expect(page.locator('.turn.user')).toContainText('云端识别提问')
  await expect(page.locator('.voice-note-tag')).toContainText('语音 2')
  await page.getByRole('button',{name:'朗读',exact:true}).first().click()
  await expect.poll(()=>page.evaluate(()=>window.heardReading)).toBe('测试回复 x不等于2，a well-known task')
  console.log('PASS chat read-aloud uses math and preserves plain English')
  await page.evaluate(() => { window.missing = true })
  await down()
  await touch('touchEnd')
  await expect(status).toContainText('手机语音识别')
  await down('已识别')
  await expect(page.locator('.turn.user')).toHaveCount(1)
  await touch('touchEnd')
  await expect(page.locator('.turn.user')).toHaveCount(2)
  await expect(page.locator('.turn.user').last()).toContainText('手机识别提问')
  await expect.poll(() => page.evaluate(() => window.counts)).toEqual({ cancel: 1, send: 2, system: 1 })
  await page.goto(url + 'voice-test?ant')
  await expect(mic).toBeVisible()
  await down('本机中文识别')
  await touch('touchEnd')
  await expect(page.locator('.turn.user').last()).toContainText('本机中文识别提问')
  await expect(page.locator('.turn.user').filter({hasText:'本机中文识别提问'})).toHaveCount(1)
  await expect.poll(() => page.evaluate(() => [window.counts.send,window.counts.system,window.cloudCalls||0,window.localCalls])).toEqual([1,0,0,1])
  await page.goto(url+'voice-test?pack')
  await page.waitForFunction(()=>window.checked)
  await expect(page.getByRole('button',{name:'test',exact:true})).toBeVisible()
  await page.waitForLoadState('networkidle')
  await expect(mic).toBeEnabled()
  await mic.scrollIntoViewIfNeeded()
  // Reproduce a short viewport where the "later" button appears under the finger.
  const overlap=await page.addStyleTag({content:'.voice-talk-btn{position:fixed!important;top:593px!important;right:46px!important;z-index:5000!important}'})
  await mic.tap()
  await overlap.evaluate(el=>el.remove())
  const pack=page.getByRole('dialog',{name:'本机中文语音包'})
  await expect(pack).toBeVisible()
  expect(await page.evaluate(()=>!!(window.installAttempts||window.began))).toBe(false)
  await pack.getByRole('button',{name:/下载/}).click()
  await expect(pack).toContainText('下载未完成')
  await pack.getByRole('button',{name:/下载/}).click()
  await page.waitForFunction(()=>!!window.endInstall)
  await pack.getByRole('button',{name:'取消下载'}).click()
  await expect(pack.getByRole('button',{name:/导入/})).toBeEnabled()
  await pack.getByRole('button',{name:/导入/}).click()
  await pack.getByRole('button',{name:'完成'}).click()
  expect(await page.evaluate(()=>!!(window.began||window.counts.send))).toBe(false)
  await down('本机中文识别')
  await touch('touchEnd')
  await expect.poll(()=>page.evaluate(()=>window.counts.send)).toBe(1)
  console.log('PASS missing pack, retry, cancel, import and only record on new press')
  expect(errors).toEqual([])
  console.log('Passed: swipe cancellation, release to send, fallback to system ASR, no early or duplicate sends')
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await browser?.close()
  await server.close()
  await rm(cacheDir, { recursive: true, force: true })
}
