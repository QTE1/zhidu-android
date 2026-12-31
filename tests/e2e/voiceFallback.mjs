// Run with node tests/e2e/voiceFallback.mjs (cwd = project root).
// Verifies: a call that hits HTTP 400 "Unsupported endpoint" falls back to on-device
// recognition and COMPLETES a full send round, without getting stuck on "正在接通"
// and without spamming the same error. Simulated Android bridge, no real services.
import { chromium, expect } from '@playwright/test'
import { createServer } from 'vite'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const cacheDir = await mkdtemp(join(tmpdir(), 'zhidu-voice-fallback-'))
const html = `<!doctype html><meta name="viewport" content="width=device-width"><div id="root"></div>
<script type="module">
import React from 'react'
import { createRoot } from 'react-dom/client'
import { VoiceRoom } from '/src/components/VoiceRoom.tsx'
import { defaults } from '/src/lib/coach.ts'
import '/src/components/coach.css'
import '/src/mobile.css'
import {createDefaultAppState} from '/src/lib/storage.ts'
const settings = { ...defaults, api: 'https://api.zhongzhuan.chat/v1', model: 'deepseek-v4-flash' }
createRoot(document.querySelector('#root')).render(React.createElement(VoiceRoom, {
  p: settings, name: '知渡', bank: [], state: createDefaultAppState(), patch() {}, summary: '', sub: 'math', close() {}, fold() {},
}))
</script>`
const server = await createServer({
  configFile: false, cacheDir, logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
  optimizeDeps: { entries: ['src/components/VoiceRoom.tsx'], include: ['react', 'react-dom/client'] },
  plugins: [{
    name: 'voice-fallback-test',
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
  page.setDefaultTimeout(12000)
  const errors = []
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message) })
  await page.route('**/*', route => route.request().url().startsWith(url) ? route.continue() : route.abort())
  await page.addInitScript(() => {
    const listeners = new Map()
    window.events = { streams: [], captures: [], stopped: [], listens: 0, played: [] }
    const counts = window.events
    window.emit = (key, event) => listeners.get(key)?.forEach(fn => fn(event))
    window.heard = wav => window.emit('voiceHeard', { id: counts.captures.at(-1), wav })
    const service = {
      hasKey: async () => ({ saved: true }),
      addListener: async (name, fn) => {
        if (!listeners.has(name)) listeners.set(name, new Set())
        listeners.get(name).add(fn)
        return { remove: async () => listeners.get(name).delete(fn) }
      },
      recordStart: async ({ id }) => { counts.captures.push(id); return { started: true } },
      callStop: async ({ id }) => { counts.stopped.push(id) },
      transcribe: async ({ wav }) => {
        if (wav === 'badroute') throw Error('语音识别失败（HTTP 400，Unsupported endpoint: /v1/audio/transcriptions）')
        return { text: wav }
      },
      listen: async () => { counts.listens++; return new Promise(r => { window.systemResult = text => r({ text }) }) },
      stopListening: async () => {},
      ttsAbort: async () => {}, stopSpeakCloud: async () => {}, speak: async () => {},
      stopHttp: async () => {}, speakHttp: async ({ id }) => { counts.played.push(id); return { started: true } },
      stop: async () => {},
      stream: async ({ id, data }) => {
        const n = counts.streams.push(data)
        const answer = '这是老师的第' + n + '条答复。'
        const chunk = JSON.stringify({ choices: [{ delta: { content: answer } }] })
        window.emit('streamChunk', { id, data: 'data: ' + chunk + '\n\n' })
        window.emit('streamEnd', { id, status: 200 })
        return { status: 200 }
      },
    }
    window.CapacitorPlatforms = { currentPlatform: { getPlatform: () => 'android', registerPlugin: () => service } }
  })
  await page.goto(url + 'voice-test')
  const control = name => page.getByRole('button', { name, exact: true })
  const room = page.locator('.voice-room')
  const status = async () => page.evaluate(() => ({
    phase: document.querySelector('.voice-room')?.dataset.phase,
    caption: document.querySelector('.voice-sub-caption')?.textContent,
    errorInline: document.querySelector('.voice-error-inline')?.textContent || '',
    listens: window.events.listens,
    streams: window.events.streams.length,
    cache: JSON.parse(localStorage.getItem('zhidu.voice.routes.v1') || '{}'),
  }))
  const problems = []
  await expect(page.locator('.voice-ready-tip')).toBeVisible()
  await control('接通').click()
  await expect(room).toHaveAttribute('data-phase', 'listen')
  // Cloud utterance hits an unsupported endpoint -> must fall back to on-device recognition.
  await page.evaluate(() => window.heard('badroute'))
  await page.waitForFunction(() => window.events.listens > 0)
  await page.waitForTimeout(400)
  const fellBack = await status()
  console.log('after 400 unsupported endpoint', fellBack)
  if (fellBack.phase === 'connecting') problems.push('Call stuck on connecting after unsupported endpoint')
  if (Object.values(fellBack.cache).some(c => c.asrOk === true)) problems.push('Unsupported endpoint cached as a working ASR model')
  if (/没听清|没有听清/.test(fellBack.caption || '')) problems.push('Unsupported endpoint reported as unclear audio')
  // Complete a full round through on-device recognition.
  await page.evaluate(() => window.systemResult('我听不懂，能再讲一遍吗'))
  await page.waitForFunction(() => window.events.streams.length > 0)
  await page.waitForTimeout(600)
  const round = await status()
  console.log('after on-device round', round)
  if (round.streams < 1) problems.push('On-device fallback never completed a send round')
  if (round.phase === 'connecting') problems.push('Call returned to connecting during a completed round')
  // Error must not be duplicated across caption + inline alert.
  const dup = round.errorInline && round.caption && round.errorInline === round.caption
  if (dup) problems.push('Same error shown twice (caption and inline alert)')
  expect(errors).toEqual([])
  expect(problems).toEqual([])
  console.log('PASS unsupported-endpoint call falls back and completes a round')
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await browser?.close()
  await server.close()
  await rm(cacheDir, { recursive: true, force: true })
}