// Run with node tests/e2e/voiceSettings.mjs (cwd = project root). Simulated Android bridge.
// Covers 设置 → 模型与语音 (android only):
// (1) 本机中文语音包 entry shows 未下载 -> opens the voice pack dialog -> status becomes 已就绪;
// (2) 语音自检 entry runs the shared panel in on-device mode: skipCloud=true, ③云端转写 跳过 (neutral, not red),
//     raw JSON collapsed by default, copied report marks 跳过（不适用）;
// (3) not in on-device mode with 403 model_not_allowed: FAIL + actionable hint + voice-pack button opens dialog;
// (4) non-android platform: the voice entries are not rendered.
import { chromium, expect } from '@playwright/test'
import { createServer } from 'vite'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const cacheDir = await mkdtemp(join(tmpdir(), 'zhidu-voicesettings-'))
const html = `<!doctype html><meta name="viewport" content="width=device-width"><div id="root"></div>
<script type="module">
import React from 'react'
import { createRoot } from 'react-dom/client'
import { VoiceSettingsEntries } from '/src/components/VoiceSelfTest.tsx'
import '/src/components/coach.css'
import '/src/mobile.css'
const p = { api: 'https://api.zhongzhuan.chat/v1', model: 'deepseek-v4-flash' }
createRoot(document.querySelector('#root')).render(React.createElement('div', { className: 'coach-form settings-detail' }, React.createElement(VoiceSettingsEntries, { p })))
</script>`
const server = await createServer({
  configFile: false, cacheDir, logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
  optimizeDeps: { entries: ['src/components/VoiceSelfTest.tsx'], include: ['react', 'react-dom/client'] },
  plugins: [{ name: 'voicesettings', configureServer(vite) {
    vite.middlewares.use('/voice-settings-test', async (_req, res) => { res.setHeader('Content-Type', 'text/html'); res.end(await vite.transformIndexHtml('/voice-settings-test.html', html)) })
  } }],
})
let browser
try {
  await server.listen()
  const url = server.resolvedUrls.local[0]
  browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message) })
  await page.route('**/*', route => route.request().url().startsWith(url) ? route.continue() : route.abort())
  await page.addInitScript(() => {
    window.packReady = false
    window.selfTestCalls = []
    window.cloudFail = 'none'
    const service = {
      addListener: async (event) => ({ remove: async () => {} }),
      voiceModelStatus: async () => ({ ready: window.packReady }),
      downloadVoiceModel: async () => { window.packReady = true; return { ready: true } },
      importVoiceModel: async () => ({ ready: true }),
      cancelVoiceModel: async () => ({ cancelled: true }),
      openPermissionSettings: async () => ({ opened: true }),
      voiceSelfTest: async (params) => {
        window.selfTestCalls.push(params)
        const cloud = params?.skipCloud
          ? { step: 'cloud', ok: true, skipped: true, detail: '当前使用本机中文识别，不走云端转写（未发起请求）', code: 0, ms: 0, raw: 'skipCloud=true; 未请求 /audio/transcriptions' }
          : window.cloudFail === 'denied'
            ? { step: 'cloud', ok: false, detail: 'HTTP 403，当前接口不支持云端转写模型 whisper-1（model_not_allowed）：可下载并启用本机中文语音包改用本机中文识别，或在设置更换支持转写的接口', code: 3, ms: 547, raw: 'HTTP 403\n{"error":{"message":"Model not allowed","type":"model_not_allowed","code":"model_not_allowed"}}' }
            : { step: 'cloud', ok: true, detail: 'HTTP 200，转写返回：（静音为空，端点可用）', code: 0, ms: 300, raw: 'HTTP 200' }
        return { steps: [
          { step: 'permission', ok: true, detail: '系统 RECORD_AUDIO=已授予；Capacitor alias=granted', code: 0, ms: 3, raw: 'checkSelfPermission(RECORD_AUDIO)=PERMISSION_GRANTED(0); alias=granted' },
          { step: 'record', ok: true, detail: '录音2秒，采集 64000 字节', code: 0, ms: 2004, raw: 'bytes=64000' },
          cloud,
          { step: 'recognizer', ok: true, detail: '识别服务可用=true；组件(5/5创建成功)', code: 0, ms: 8, raw: 'isRecognitionAvailable=true; components=5' },
          { step: 'tts', ok: true, detail: 'TTS初始化=SUCCESS；引擎 2 个；已试播「语音自检」', code: 0, ms: 320, raw: 'initStatus=0; awaited=true; engines=2' },
        ], meta: { appVersion: '3.22.0', device: 'Xiaomi 24117RK2CC', os: 'Android 15 (API 35)', endpoint: 'https://api.zhongzhuan.chat/v1/audio/transcriptions' } }
      },
    }
    window.CapacitorPlatforms = { currentPlatform: { getPlatform: () => 'android', registerPlugin: () => service } }
  })
  await page.goto(url + 'voice-settings-test', { waitUntil: 'domcontentloaded' })
  const section = page.getByTestId('settings-voice-section')
  await expect(section).toBeVisible()
  await expect(section).toContainText('语音')

  // (1) voice pack entry: status 未下载 -> dialog -> download -> 已就绪
  const packStatus = page.getByTestId('settings-voice-pack-status')
  await expect(packStatus).toHaveText('未下载 · 点击下载')
  await page.getByTestId('settings-voice-pack').click()
  const dialog = page.getByRole('dialog', { name: '本机中文语音包' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: '下载语音包' }).click()
  await expect(dialog).toContainText('已校验，可以离线识别中文')
  await dialog.getByRole('button', { name: '完成' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(packStatus).toHaveText('已就绪')
  console.log('PASS 设置→模型与语音 voice pack entry shows 未下载 / 已就绪 and opens the voice pack dialog')

  // (1b) voice tone entry: roster + preview + note, selection persists and syncs with the call menu
  const toneBtn = page.getByTestId('settings-voice-tone-btn')
  await expect(toneBtn).toBeVisible()
  await toneBtn.click()
  await expect(page.locator('[data-testid="voice-tone-rows"]')).toBeVisible()
  await expect(page.locator('[data-testid="voice-tone-rows"] [data-selected]')).toHaveCount(5)
  if (process.env.ZHIDU_SHOTS) await page.screenshot({ path: join(process.env.ZHIDU_SHOTS, 'voice-tone-settings.png') })
  await expect(page.getByTestId('settings-voice-tone-current')).toContainText('晓晓')
  await page.getByTestId('voice-tone-yunjian').click()
  await expect(page.getByTestId('settings-voice-tone-current')).toContainText('云健')
  await expect(page.locator('[data-testid="settings-voice-tone"]')).toContainText('断网或合成失败时自动改用系统朗读')
  expect(await page.evaluate(() => localStorage.getItem('ui.zhidu.callVoice'))).toBe('yunjian')
  console.log('PASS 设置→模型与语音 voice tone entry lists voices, previews and persists selection')

  // (2) self-test entry in on-device mode: skipCloud=true, ③ 跳过 (neutral), raw collapsed, report says 跳过（不适用）
  await page.evaluate(() => {
    localStorage.setItem('zhidu.voice.routes.v1', JSON.stringify({ 'https://api.zhongzhuan.chat/v1': { asrOk: false, asrCheckedAt: Date.now(), offlineAt: Date.now() } }))
  })
  await page.getByTestId('settings-voice-selftest').click()
  const panel = page.getByTestId('voice-selftest-panel')
  await expect(panel).toBeVisible()
  await expect.poll(() => page.evaluate(() => window.selfTestCalls.length)).toBe(1)
  expect(await page.evaluate(() => window.selfTestCalls[0].skipCloud)).toBe(true)
  const cloudStep = page.getByTestId('selftest-step-cloud')
  await expect(cloudStep).toHaveAttribute('data-status', 'skip')
  await expect(cloudStep).toContainText('跳过（不适用） ③云端转写')
  await expect(cloudStep).not.toContainText('FAIL')
  expect(await cloudStep.evaluate(el => getComputedStyle(el).color)).not.toBe('rgb(192, 57, 43)')
  await expect(page.getByTestId('selftest-raw-box-cloud')).not.toHaveAttribute('open', '')
  await expect(page.getByTestId('selftest-raw-cloud')).not.toBeVisible()
  await page.getByTestId('selftest-raw-toggle-cloud').click()
  await expect(page.getByTestId('selftest-raw-cloud')).toBeVisible()
  await page.getByTestId('voice-selftest-copy').click()
  await expect(page.getByTestId('voice-selftest-copy')).toContainText('已复制')
  const report = await page.evaluate(() => navigator.clipboard.readText())
  expect(report).toContain('③云端转写 跳过（不适用）（码0，0ms）')
  expect(report).not.toContain('③云端转写 PASS')
  expect(report).not.toContain('③云端转写 FAIL')
  expect(report).toContain('skipCloud=true; 未请求 /audio/transcriptions')
  console.log('PASS 设置→模型与语音 self-test: on-device mode skips cloud step (neutral) and report marks 跳过（不适用）')

  // (3) not on-device mode + 403 model_not_allowed: FAIL + actionable hint + voice-pack button opens dialog
  await page.evaluate(() => {
    localStorage.setItem('zhidu.voice.routes.v1', JSON.stringify({ 'https://api.zhongzhuan.chat/v1': { asrOk: false, asrCheckedAt: Date.now() } }))
    window.cloudFail = 'denied'
  })
  await page.getByTestId('settings-voice-selftest').click()
  await expect.poll(() => page.evaluate(() => window.selfTestCalls.length)).toBe(2)
  expect(await page.evaluate(() => window.selfTestCalls[1].skipCloud)).toBe(false)
  await expect(cloudStep).toHaveAttribute('data-status', 'fail')
  await expect(cloudStep).toContainText('FAIL ③云端转写')
  await expect(cloudStep).toContainText('model_not_allowed')
  await expect(cloudStep).toContainText('建议：当前接口未开放云端转写')
  const packBtn = page.getByTestId('selftest-cloud-pack-btn')
  await expect(packBtn).toHaveText('下载/使用本机中文语音包')
  await packBtn.click()
  await expect(page.getByRole('dialog', { name: '本机中文语音包' })).toBeVisible()
  await page.getByRole('dialog', { name: '本机中文语音包' }).getByRole('button', { name: '完成' }).click()
  console.log('PASS 403 model_not_allowed shows FAIL + actionable hint; 下载/使用本机中文语音包 opens the voice pack dialog')

  // (4) non-android platform: entries stay hidden
  const ios = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await ios.route('**/*', route => route.request().url().startsWith(url) ? route.continue() : route.abort())
  await ios.addInitScript(() => {
    window.CapacitorPlatforms = { currentPlatform: { getPlatform: () => 'ios', registerPlugin: () => ({ addListener: async () => ({ remove: async () => {} }) }) } }
  })
  await ios.goto(url + 'voice-settings-test', { waitUntil: 'domcontentloaded' })
  await ios.waitForTimeout(400)
  await expect(ios.getByTestId('settings-voice-section')).toHaveCount(0)
  console.log('PASS non-android platform does not render the voice entries')

  expect(errors).toEqual([])
  console.log('ALL PASS voice settings entries (模型与语音)')
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await browser?.close()
  await server.close()
  await rm(cacheDir, { recursive: true, force: true })
}
