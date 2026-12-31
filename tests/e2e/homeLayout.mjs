// Run with node tests/e2e/homeLayout.mjs (cwd = project root).
// 3.17.1 首页排版冒烟：功能入口统一两列网格、每行填满无空格、奇数末项跨整行、按钮不重叠不溢出屏宽、深浅色一致。
import { chromium, expect } from '@playwright/test'
import { createServer } from 'vite'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const cacheDir = await mkdtemp(join(tmpdir(), 'zhidu-homelayout-'))
const html = `<!doctype html><meta name="viewport" content="width=device-width"><div id="root"></div>
<script type="module">
import React from 'react'
import { createRoot } from 'react-dom/client'
import { Dashboard } from '/src/components/Dashboard.tsx'
import mathQuestions from '/src/data/math_questions.json'
import '/src/index.css'
import '/src/study.css'
import '/src/mobile.css'
import '/src/navigation.css'
const noop = () => {}
createRoot(document.querySelector('#root')).render(React.createElement(Dashboard, {
  subject: 'math', onSubjectChange: noop, questions: mathQuestions, progressMap: {}, combo: 0, xp: 0,
  killPoolCount: 0, vocabCount: 0, savedTipsCount: 0, onLaunchMode: noop, onTool: noop,
}))
</script>`
const server = await createServer({
  configFile: false, cacheDir, logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
  optimizeDeps: { entries: ['src/components/Dashboard.tsx'], include: ['react', 'react-dom/client'] },
  plugins: [{ name: 'homelayout', configureServer(vite) {
    vite.middlewares.use('/home-layout-test', async (_req, res) => { res.setHeader('Content-Type', 'text/html'); res.end(await vite.transformIndexHtml('/home-layout-test.html', html)) })
  } }],
})
let browser
const results = []
const check = (name, ok, extra='') => { results.push({ name, ok }); console.log(`${ok?'PASS':'FAIL'} ${name}${extra?' · '+extra:''}`) }

const layoutProbe = () => {
  const grid = document.querySelector('.study-home .study-routes')
  if (!grid) return { ok:false, why:'no grid' }
  const cs = getComputedStyle(grid)
  const cols = cs.gridTemplateColumns.split(' ').filter(Boolean).length
  const gridRect = grid.getBoundingClientRect()
  const buttons = Array.from(grid.querySelectorAll(':scope > button'))
  const rects = buttons.map(b => { const r = b.getBoundingClientRect(); return { left:r.left, right:r.right, top:r.top, bottom:r.bottom, w:r.width, h:r.height } })
  const vw = document.documentElement.clientWidth
  const overflow = rects.some(r => r.right > vw + 1 || r.left < -1 || r.w <= 0)
  // 按行分组（top 容差 2px）
  const rows = []
  for (const r of rects) {
    let row = rows.find(x => Math.abs(x.top - r.top) < 2)
    if (!row) { row = { top:r.top, items:[] }; rows.push(row) }
    row.items.push(r)
  }
  // 每行必须填满网格宽度（末行单项跨整行也算填满）
  const rowFill = rows.map(row => {
    const span = Math.max(...row.items.map(i=>i.right)) - Math.min(...row.items.map(i=>i.left))
    return { n:row.items.length, span, fill: span >= gridRect.width * 0.97 }
  })
  const allRowsFill = rowFill.every(r => r.fill)
  // 非末行必须 2 项；末行 2 项或 1 项(跨整行)
  const countsOk = rowFill.slice(0,-1).every(r => r.n === cols) && (rowFill[rowFill.length-1].n === cols || rowFill[rowFill.length-1].n === 1)
  // 不重叠
  let overlap = false
  for (let i=0;i<rects.length;i++) for (let j=i+1;j<rects.length;j++) {
    const a=rects[i], b=rects[j]
    const ix = Math.min(a.right,b.right) - Math.max(a.left,b.left)
    const iy = Math.min(a.bottom,b.bottom) - Math.max(a.top,b.top)
    if (ix > 1 && iy > 1) overlap = true
  }
  const heights = rects.map(r=>Math.round(r.h))
  const uniformHeight = new Set(heights).size <= 2
  return { ok:true, cols, count:buttons.length, rows:rowFill, allRowsFill, countsOk, overflow, overlap, uniformHeight, gridW:Math.round(gridRect.width), vw }
}

try {
  await server.listen()
  const url = server.resolvedUrls.local[0]
  browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  page.setDefaultTimeout(20000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type()==='error') errors.push(m.text()) })
  await page.route('**/*', route => route.request().url().startsWith(url) ? route.continue() : route.abort())
  await page.goto(url + 'home-layout-test')
  await expect(page.getByTestId('mode-geo3d')).toBeVisible()
  await page.waitForTimeout(700)

  const light = await page.evaluate(layoutProbe)
  check('浅色：统一两列网格', light.cols === 2, `cols=${light.cols} count=${light.count}`)
  check('浅色：每行填满无空格子', light.allRowsFill && light.countsOk, JSON.stringify(light.rows))
  check('浅色：按钮不溢出屏宽', !light.overflow, `vw=${light.vw}`)
  check('浅色：按钮不重叠', !light.overlap)
  check('浅色：按钮高度统一', light.uniformHeight)

  // 深色主题同样排版
  await page.evaluate(() => document.documentElement.setAttribute('data-theme','dark'))
  await page.waitForTimeout(200)
  const dark = await page.evaluate(layoutProbe)
  check('深色：两列且每行填满', dark.cols === 2 && dark.allRowsFill && dark.countsOk, JSON.stringify(dark.rows))
  check('深色：不溢出不重叠', !dark.overflow && !dark.overlap)

  // 3D模型入口存在且文字正确
  const geoText = (await page.getByTestId('mode-geo3d').textContent())?.trim()
  check('3D模型入口保留', geoText === '3D模型', `text=${geoText}`)

  check('无控制台报错', errors.length === 0, errors.slice(0,3).join(' | '))
} finally {
  await browser?.close()
  await server.close()
}
const failed = results.filter(r=>!r.ok)
console.log(`\n${results.length-failed.length}/${results.length} passed`)
if (failed.length) { console.error('FAILED:', failed.map(f=>f.name).join('; ')); process.exit(1) }