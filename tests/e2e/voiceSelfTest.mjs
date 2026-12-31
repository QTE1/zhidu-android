// Run with node tests/e2e/voiceSelfTest.mjs (cwd = project root). Simulated Android bridge.
// Covers: (1) on-screen voice self-diagnostic shows each real step + error code;
// (2) empty recognizer components -> explicit message, not silent failure;
// (3) OS granted after an in-session denial -> a fresh press re-queries and succeeds.
import { chromium, expect } from '@playwright/test'
import { createServer } from 'vite'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const cacheDir = await mkdtemp(join(tmpdir(), 'zhidu-selftest-'))
const html = `<!doctype html><meta name="viewport" content="width=device-width"><div id="root"></div>
<script type="module">
import React from 'react'
import { createRoot } from 'react-dom/client'
import { Tutor } from '/src/components/Tutor.tsx'
import { defaults } from '/src/lib/coach.ts'
import '/src/components/coach.css'
import '/src/mobile.css'
const settings = { ...defaults, api: 'https://api.zhongzhuan.chat/v1', model: 'deepseek-v4-flash' }
createRoot(document.querySelector('#root')).render(React.createElement(Tutor, { settings, change() {}, summary: '', subject: 'math' }))
</script>`
const server = await createServer({
  configFile: false, cacheDir, logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
  optimizeDeps: { entries: ['src/components/Tutor.tsx'], include: ['react', 'react-dom/client'] },
  plugins: [{ name: 'selftest', configureServer(vite) {
    vite.middlewares.use('/voice-test', async (_req, res) => { res.setHeader('Content-Type', 'text/html'); res.end(await vite.transformIndexHtml('/voice-test.html', html)) })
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
    window.counts = { send: 0, system: 0 }
    window.listenMode = 'ok'
    window.missing = true // cloud endpoint unavailable -> presses fall to on-device recognition
    const service = {
      hasKey: async () => ({ saved: true }),
      addListener: async () => ({ remove: async () => {} }),
      recordStart: async () => ({ started: true }),
      recordStop: async () => ({ ms: 2100, bytes: 67200, wav: 'mock' }),
      recordCancel: async () => {},
      transcribe: async () => { throw Error('语音识别端点不存在（HTTP 404）') },
      listen: async () => {
        window.counts.system++
        if (window.listenMode === 'empty') throw Error('当前手机没有可用的语音识别服务，请改用打字。')
        if (window.listenMode === 'denied') throw Error('没有麦克风权限（权限检查·系统未授予），请在系统设置中允许知渡使用麦克风。')
        if (window.listenMode === 'svc9') throw Error('系统识别服务拒绝访问麦克风（系统识别·错误码9，系统权限已授予）：已尝试多个识别组件仍失败，请重试、改用打字或在设置切换接口。')
        return { text: '手机识别提问' }
      },
      stopListening: async () => {},
      openPermissionSettings: async () => ({ opened: true }),
      voiceSelfTest: async (params) => {
        window.selfTestCalls = window.selfTestCalls || []
        window.selfTestCalls.push(params)
        // Mirrors StudyServices.voiceSelfTest: skipCloud=true -> no cloud request, step reported as skipped.
        const cloud = params?.skipCloud
          ? { step: 'cloud', ok: true, skipped: true, detail: '当前使用本机中文识别，不走云端转写（未发起请求）', code: 0, ms: 0, raw: 'skipCloud=true; 未请求 /audio/transcriptions' }
          : window.cloudFail === 'denied'
            ? { step: 'cloud', ok: false, detail: 'HTTP 403，当前接口不支持云端转写模型 whisper-1（model_not_allowed）：可下载并启用本机中文语音包改用本机中文识别，或在设置更换支持转写的接口', code: 3, ms: 547, raw: 'HTTP 403\n{"error":{"message":"Model not allowed","type":"model_not_allowed","code":"model_not_allowed"}}' }
            : { step: 'cloud', ok: false, detail: 'HTTP 400，端点不可用', code: 3, ms: 512, raw: 'HTTP 400\n{"error":{"message":"Unsupported endpoint: /v1/audio/transcriptions"}}' }
        return { steps: [
          { step: 'permission', ok: true, detail: '系统 RECORD_AUDIO=已授予；Capacitor alias=granted', code: 0, ms: 3, raw: 'checkSelfPermission(RECORD_AUDIO)=PERMISSION_GRANTED(0); alias=granted' },
          { step: 'record', ok: true, detail: '录音2秒，采集 64000 字节', code: 0, ms: 2004, raw: 'bytes=64000' },
          cloud,
          { step: 'recognizer', ok: !!window.recognizerOk, detail: window.recognizerOk ? '识别服务可用=true；组件(5/5创建成功)：com.xiaomi.mibrain.speech/.asr.AsrService[创建OK]；' : '识别服务可用=false；组件(0/0创建成功)：', code: window.recognizerOk ? 0 : 4, ms: 8, raw: window.recognizerOk ? 'isRecognitionAvailable=true; components=5; com.xiaomi.mibrain.speech/.asr.AsrService[创建OK]；' : 'isRecognitionAvailable=false; components=0; ' },
          { step: 'tts', ok: true, detail: 'TTS初始化=SUCCESS；引擎 2 个；已试播「语音自检」', code: 0, ms: 320, raw: 'initStatus=0; awaited=true; engines=2' },
        ], meta: { appVersion: '3.16.6', device: 'Xiaomi 24117RK2CC', os: 'Android 15 (API 35)', endpoint: 'https://api.zhongzhuan.chat/v1/audio/transcriptions' } }
      },
      request: async () => { window.counts.send++; return { status: 200, body: JSON.stringify({ choices: [{ message: { content: '测试回复' } }] }) } },
    }
    window.CapacitorPlatforms = { currentPlatform: { getPlatform: () => 'android', registerPlugin: () => service } }
  })
  await page.goto(url + 'voice-test', { waitUntil: 'domcontentloaded' })
  const mic = page.getByTestId('tutor-voice-btn')
  const status = page.getByTestId('tutor-voice-status')
  const session = await page.context().newCDPSession(page)
  const touch = (type, point) => session.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] })
  async function press() {
    await expect(mic).toBeEnabled()
    await mic.scrollIntoViewIfNeeded()
    const box = await mic.boundingBox()
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    await touch('touchStart', point)
    await page.waitForTimeout(120)
    await touch('touchEnd')
    await page.waitForTimeout(200)
  }
  const problems = []

  // First press writes the cloud-unavailable negative cache (hand-over to system) and surfaces the error bar.
  await press()
  await expect(status).toContainText('手机语音识别')

  // (0) The "+" attachment menu only offers 相机/图片/资料 — voice entries moved to 设置 → 模型与语音.
  await page.locator('.attach-toggle').click()
  const menu = page.locator('.attachment-menu')
  await expect(menu).toBeVisible()
  await expect(menu.locator('label')).toHaveCount(3)
  await expect(menu.locator('label')).toHaveText(['相机', '图片', '资料'])
  await expect(menu.locator('button')).toHaveCount(0)
  await expect(menu).not.toContainText('语音自检')
  await expect(menu).not.toContainText('本机中文语音包')
  await page.locator('.attach-toggle').click()
  await expect(menu).toBeHidden()
  console.log('PASS + attachment menu only has 相机/图片/资料 (no voice self-test / voice pack buttons)')

  // (1) Self-diagnostic panel renders every step with its real code/detail (entry sits beside the voice error bar).
  //     Simulate the real device state after a cloud rejection: 本机中文识别 is active (offlineAt in the route cache).
  //     The probe must pass skipCloud=true and step ③ shows a neutral 跳过（不适用） instead of red FAIL.
  await page.evaluate(() => {
    localStorage.setItem('zhidu.voice.routes.v1', JSON.stringify({ 'https://api.zhongzhuan.chat/v1': { asrOk: false, asrCheckedAt: Date.now(), offlineAt: Date.now() } }))
  })
  await page.getByTestId('voice-selftest-btn').click()
  const panel = page.getByTestId('voice-selftest-panel')
  await expect(panel).toBeVisible()
  await expect.poll(() => page.evaluate(() => window.selfTestCalls?.length)).toBe(1)
  expect(await page.evaluate(() => window.selfTestCalls[0].skipCloud)).toBe(true)
  await expect(page.getByTestId('selftest-step-permission')).toContainText('已授予')
  const cloudStep = page.getByTestId('selftest-step-cloud')
  await expect(cloudStep).toHaveAttribute('data-status', 'skip')
  await expect(cloudStep).toContainText('跳过（不适用） ③云端转写')
  await expect(cloudStep).toContainText('不走云端转写')
  await expect(cloudStep).not.toContainText('FAIL')
  await expect(cloudStep).not.toContainText('PASS')
  expect(await cloudStep.evaluate(el => getComputedStyle(el).color)).not.toBe('rgb(192, 57, 43)')
  await expect(page.getByTestId('selftest-step-recognizer')).toContainText('识别服务可用=false')
  await expect(page.getByTestId('selftest-step-recognizer')).toContainText('码 4')
  await expect(page.getByTestId('selftest-step-tts')).toContainText('SUCCESS')
  // Raw JSON is collapsed by default ("查看原始") so the panel stays compact; expanding reveals the original text.
  await expect(page.getByTestId('selftest-raw-box-cloud')).not.toHaveAttribute('open', '')
  await expect(page.getByTestId('selftest-raw-cloud')).not.toBeVisible()
  await page.getByTestId('selftest-raw-toggle-cloud').click()
  await expect(page.getByTestId('selftest-raw-box-cloud')).toHaveAttribute('open', '')
  await expect(page.getByTestId('selftest-raw-cloud')).toBeVisible()
  await expect(page.getByTestId('selftest-raw-cloud')).toContainText('skipCloud=true')
  console.log('PASS self-diagnostic panel shows real steps + codes; on-device mode skips cloud step (neutral, not red)')

  // (1b) One-click copy yields a full plain-text report: version/device/OS/interface + per-step ms + original codes.
  //      The skipped cloud step is written as 跳过（不适用）, never PASS or FAIL.
  await page.getByTestId('voice-selftest-copy').click()
  await expect(page.getByTestId('voice-selftest-copy')).toContainText('已复制')
  const report = await page.evaluate(() => navigator.clipboard.readText())
  expect(report).toContain('应用版本: 3.16.6')
  expect(report).toContain('设备型号: Xiaomi 24117RK2CC')
  expect(report).toContain('系统版本: Android 15 (API 35)')
  expect(report).toContain('当前接口: chat')
  expect(report).toContain('③云端转写 跳过（不适用）（码0，0ms）')
  expect(report).not.toContain('③云端转写 PASS')
  expect(report).not.toContain('③云端转写 FAIL')
  expect(report).toContain('skipCloud=true; 未请求 /audio/transcriptions')
  expect(report).toContain('④系统识别组件 FAIL（码4，8ms）')
  expect(report).toContain('建议: 系统识别组件不可用时，可用本机中文识别')
  console.log('PASS one-click copy report carries original codes + device meta; skipped cloud step marked 跳过（不适用）')

  // (1c) Not in on-device mode, cloud step returns 403 model_not_allowed -> red FAIL stays truthful, hint is
  //      actionable and offers the on-device voice pack button (never hides raw JSON).
  await page.evaluate(() => {
    // Cloud route known-unavailable but on-device mode NOT active: keep asrOk=false without offlineAt.
    localStorage.setItem('zhidu.voice.routes.v1', JSON.stringify({ 'https://api.zhongzhuan.chat/v1': { asrOk: false, asrCheckedAt: Date.now() } }))
    window.cloudFail = 'denied'
  })
  await page.getByTestId('voice-selftest-btn').click()
  await expect.poll(() => page.evaluate(() => window.selfTestCalls?.length)).toBe(2)
  expect(await page.evaluate(() => window.selfTestCalls[1].skipCloud)).toBe(false)
  await expect(cloudStep).toHaveAttribute('data-status', 'fail')
  await expect(cloudStep).toContainText('FAIL ③云端转写')
  await expect(cloudStep).toContainText('model_not_allowed')
  await expect(cloudStep).toContainText('建议：当前接口未开放云端转写')
  await expect(page.getByTestId('selftest-cloud-pack-btn')).toHaveText('下载/使用本机中文语音包')
  await page.getByTestId('voice-selftest-copy').click()
  const deniedReport = await page.evaluate(() => navigator.clipboard.readText())
  expect(deniedReport).toContain('③云端转写 FAIL（码3，547ms）')
  expect(deniedReport).toContain('Model not allowed')
  expect(deniedReport).toContain('建议: 当前接口未开放云端转写')
  await expect(page.getByTestId('selftest-raw-box-cloud')).not.toHaveAttribute('open', '')
  await page.getByTestId('selftest-raw-toggle-cloud').click()
  await expect(page.getByTestId('selftest-raw-cloud')).toContainText('HTTP 403')
  console.log('PASS 403 model_not_allowed stays FAIL with actionable hint + voice-pack button and verbatim raw JSON')

  // (2) Empty recognizer components -> explicit message, not a silent failure.
  await page.evaluate(() => { window.listenMode = 'empty' })
  await press()
  await expect(status).toContainText('没有可用的语音识别服务')
  console.log('PASS empty components gives an explicit message')

  // (3) OS granted after an in-session denial -> a fresh press re-queries and succeeds.
  await page.evaluate(() => { window.listenMode = 'denied' })
  await press()
  await expect(status).toContainText('没有麦克风权限')
  const sendsBefore = await page.evaluate(() => window.counts.send)
  await page.evaluate(() => { window.listenMode = 'ok' }) // user granted mic in system settings
  await press()
  await expect(page.locator('.turn.user').last()).toContainText('手机识别提问')
  await expect.poll(() => page.evaluate(() => window.counts.send)).toBeGreaterThan(sendsBefore)
  console.log('PASS OS-granted re-query succeeds after a prior in-session denial')

  // (4) Recognizer error 9 with OS granted -> accurate message, no misleading permission button.
  await page.evaluate(() => { window.listenMode = 'svc9' })
  await press()
  await expect(status).toContainText('错误码9，系统权限已授予')
  await expect(page.getByRole('button', { name: '去系统设置开启' })).toHaveCount(0)
  console.log('PASS recognizer error 9 with OS granted is accurate, not a permission dead-end')

  // (5) Recognizer components created OK on the main thread -> self-test PASS and system recognition fallback usable.
  await page.evaluate(() => { window.recognizerOk = true })
  await page.getByTestId('voice-selftest-btn').click()
  await expect(page.getByTestId('selftest-step-recognizer')).toContainText('PASS')
  await expect(page.getByTestId('selftest-step-recognizer')).toContainText('创建OK')
  await expect(page.getByTestId('selftest-step-recognizer')).not.toContainText('main thread')
  await page.evaluate(() => { window.listenMode = 'ok' })
  const sendsBefore5 = await page.evaluate(() => window.counts.send)
  await press()
  await expect(page.locator('.turn.user').last()).toContainText('手机识别提问')
  await expect.poll(() => page.evaluate(() => window.counts.send)).toBeGreaterThan(sendsBefore5)
  console.log('PASS recognizer created OK -> self-test PASS and system recognition fallback completes a send')

  expect(errors).toEqual([])
  expect(problems).toEqual([])
  console.log('ALL PASS voice self-test + fallback regressions')
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await browser?.close()
  await server.close()
  await rm(cacheDir, { recursive: true, force: true })
}
