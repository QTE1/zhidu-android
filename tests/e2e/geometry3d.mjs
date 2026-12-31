// Run with node tests/e2e/geometry3d.mjs (cwd = project root).
// 3.17.0 冒烟：首页「3D模型」入口 → 点击打开内嵌页 → canvas 正常渲染 → 无控制台报错 → 深/浅两主题都能出图。
import { chromium, expect } from '@playwright/test'
import { createServer } from 'vite'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const cacheDir = await mkdtemp(join(tmpdir(), 'zhidu-geo3d-'))
const html = `<!doctype html><meta name="viewport" content="width=device-width"><div id="root"></div>
<script type="module">
import React, { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Dashboard } from '/src/components/Dashboard.tsx'
import { Geometry3dScreen } from '/src/components/StudyTools/Geometry3dScreen.tsx'
import '/src/index.css'
import '/src/study.css'
import '/src/mobile.css'
function Harness(){
  const [open, setOpen] = useState(false)
  return React.createElement(React.Fragment, null,
    React.createElement(Dashboard, {
      subject: 'math', onSubjectChange(){}, questions: [], progressMap: {}, combo: 0, xp: 0,
      killPoolCount: 0, vocabCount: 0, savedTipsCount: 0, onLaunchMode(){},
      onTool: (t)=>{ if(t==='geo3d') setOpen(true) },
    }),
    open ? React.createElement(Geometry3dScreen, { onClose: ()=>setOpen(false) }) : null)
}
createRoot(document.querySelector('#root')).render(React.createElement(Harness))
</script>`
const server = await createServer({
  configFile: false, cacheDir, logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
  optimizeDeps: { entries: ['src/components/Dashboard.tsx'], include: ['react', 'react-dom/client'] },
  plugins: [{ name: 'geo3d', configureServer(vite) {
    vite.middlewares.use('/geo3d-test', async (_req, res) => { res.setHeader('Content-Type', 'text/html'); res.end(await vite.transformIndexHtml('/geo3d-test.html', html)) })
  } }],
})
let browser
const results = []
const check = (name, ok, extra='') => { results.push({ name, ok }); console.log(`${ok?'PASS':'FAIL'} ${name}${extra?' · '+extra:''}`) }
try {
  await server.listen()
  const url = server.resolvedUrls.local[0]
  browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  page.setDefaultTimeout(15000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type()==='error') errors.push(m.text()) })
  await page.route('**/*', route => route.request().url().startsWith(url) ? route.continue() : route.abort())
  await page.goto(url + 'geo3d-test')

  // 1. 首页入口存在且文字严格为「3D模型」，与真题模考同级（study-routes）
  const entry = page.getByTestId('mode-geo3d')
  await expect(entry).toBeVisible()
  const entryText = (await entry.textContent())?.trim()
  check('首页出现「3D模型」入口', entryText === '3D模型', `text=${entryText}`)
  const inRoutes = await entry.evaluate(el => !!el.closest('.study-routes'))
  check('入口与真题模考同级（study-routes）', inRoutes)

  // 2. 点击打开内嵌页
  await entry.click()
  await expect(page.getByTestId('geo3d-screen')).toBeVisible()
  const frameEl = page.getByTestId('geo3d-frame')
  await expect(frameEl).toBeVisible()
  const frame = await frameEl.elementHandle()
  const content = await frame.contentFrame()
  await content.waitForSelector('#stage canvas.gl', { timeout: 15000 })
  // 等待场景渲染完成（标题有文字 + 画布已按舞台尺寸缩放）
  await content.waitForFunction(() => {
    const gl = document.querySelector('#stage canvas.gl')
    const name = document.querySelector('#name')
    return gl && gl.width > 0 && gl.height > 0 && name && name.textContent.trim().length > 0
  }, { timeout: 15000 })
  check('点击后内嵌页与 canvas 出现', true)

  // 画布出图判定：主画布(WebGL)已按尺寸初始化 + 叠加层(2d)有非透明像素（轴线/标注/虚线）
  const painted = async () => content.evaluate(() => {
    const gl = document.querySelector('#stage canvas.gl')
    const ov = document.querySelector('#stage canvas.ov')
    if (!gl || !gl.width || !gl.height) return { ok:false, why:'gl no size' }
    if (!ov) return { ok:false, why:'no overlay' }
    const ctx = ov.getContext('2d')
    if (!ctx) return { ok:false, why:'no 2d ctx' }
    const data = ctx.getImageData(0, 0, ov.width, ov.height).data
    let ink = 0
    for (let i=3;i<data.length;i+=4*31){ if (data[i] > 8) ink++ }
    return { ok: ink > 20, ink, glw: gl.width, name: document.querySelector('#name')?.textContent }
  })
  const lightShot = await painted()
  check('浅色主题 canvas 出图', lightShot.ok, `ink=${lightShot.ink} glw=${lightShot.glw} scene=${lightShot.name}`)

  // 3. 换风格按钮已隐藏（去掉白纸/黑板切换）
  const skinHidden = await content.evaluate(() => {
    const b = document.querySelector('#skin'); return !b || getComputedStyle(b).display === 'none'
  })
  check('原「换风格」切换已隐藏', skinHidden)

  // 4. 深色主题：切换 App data-theme → iframe 跟随 board 且仍出图
  await page.evaluate(() => document.documentElement.setAttribute('data-theme','dark'))
  await page.waitForTimeout(400)
  const darkSkin = await content.evaluate(() => document.documentElement.dataset.skin)
  const darkShot = await painted()
  check('深色主题跟随（data-skin=board）', darkSkin === 'board', `skin=${darkSkin}`)
  check('深色主题 canvas 出图', darkShot.ok, `ink=${darkShot.ink}`)

  // 5. 切回浅色仍出图
  await page.evaluate(() => document.documentElement.setAttribute('data-theme','light'))
  await page.waitForTimeout(400)
  const lightSkin2 = await content.evaluate(() => document.documentElement.dataset.skin)
  const lightShot2 = await painted()
  check('切回浅色跟随（data-skin=paper）', lightSkin2 === 'paper', `skin=${lightSkin2}`)
  check('切回浅色 canvas 出图', lightShot2.ok, `ink=${lightShot2.ink}`)

  // 6. 交互控件存在（目录/上下切换/视角按钮/面板）
  const controls = await content.evaluate(() => ({
    prev: !!document.querySelector('#prev'), next: !!document.querySelector('#next'),
    title: !!document.querySelector('#title'), views: document.querySelectorAll('#views button').length,
  }))
  check('顶栏上一个/下一个/目录与视角按钮存在', controls.prev && controls.next && controls.title && controls.views>0, JSON.stringify(controls))

  // 7. 无控制台报错
  check('无控制台报错', errors.length === 0, errors.slice(0,3).join(' | '))

  // 8. 返回关闭
  await page.getByTestId('geo3d-back-btn').click()
  await expect(page.getByTestId('geo3d-screen')).toHaveCount(0)
  check('返回按钮关闭内嵌页', true)
} finally {
  await browser?.close()
  await server.close()
}
const failed = results.filter(r=>!r.ok)
console.log(`\n${results.length-failed.length}/${results.length} passed`)
if (failed.length) { console.error('FAILED:', failed.map(f=>f.name).join('; ')); process.exit(1) }