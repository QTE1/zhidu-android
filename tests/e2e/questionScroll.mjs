// Run with node tests/e2e/questionScroll.mjs (cwd = project root).
// 3.22.0 第7条：专项练习切题后自动回题目顶部；手机窄屏进入练题视图时筛选面板默认收起。
import { chromium, expect } from '@playwright/test'
import { createServer } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const cacheDir = await mkdtemp(join(tmpdir(), 'zhidu-scroll-'))
const html = `<!doctype html><meta name="viewport" content="width=device-width"><div id="root"></div>
<script type="module">
import React from 'react'
import { createRoot } from 'react-dom/client'
import { ModuleBlastMode } from '/src/components/modes/ModuleBlastMode.tsx'
import { MATH_MODULES } from '/src/lib/roiEngine.ts'
import { createDefaultAppState } from '/src/lib/storage.ts'
import mathQuestions from '/src/data/math_questions.json'
import '/src/index.css'
import '/src/study.css'
import '/src/mobile.css'
const noop = () => {}
createRoot(document.querySelector('#root')).render(React.createElement(ModuleBlastMode, {
  subject: 'math', questions: mathQuestions, allQuestions: mathQuestions,
  appState: createDefaultAppState(), activeModuleId: MATH_MODULES[0].id, startWithPicker: true,
  onSelectModule: noop, onUpdateAppState: noop, onTriggerIsland: noop,
  onQuestionChange: id=>{window.current=id}, onCaptureVocab: noop, onBackToDashboard: noop,
}))
</script>`
const server = await createServer({
  configFile: false, cacheDir, logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
  optimizeDeps: { entries: ['src/components/modes/ModuleBlastMode.tsx'], include: ['react', 'react-dom/client'] },
  plugins: [tailwindcss(), { name: 'scroll', configureServer(vite) {
    vite.middlewares.use('/scroll-test', async (_req, res) => { res.setHeader('Content-Type', 'text/html'); res.end(await vite.transformIndexHtml('/scroll-test.html', html)) })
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
  page.setDefaultTimeout(20000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.route('**/*', route => route.request().url().startsWith(url) ? route.continue() : route.abort())
  await page.goto(url + 'scroll-test')

  // 进入推荐专项 → 分层 → 练题视图
  await expect(page.getByTestId('blast-continue-unmastered')).toBeVisible()
  await page.getByTestId('blast-continue-unmastered').click()
  await expect(page.getByTestId('blast-tier-picker')).toBeVisible()
  await page.getByTestId('blast-tier-all').click()
  const top = page.locator('[data-testid="blast-question-top"]')
  await expect(top).toBeVisible()

  // 手机窄屏进入练题视图：筛选面板默认收起（aria-expanded=false）
  const filterBtn = page.getByRole('button', { name: /筛选/ }).first()
  check('手机端进入练题视图筛选面板默认收起', (await filterBtn.getAttribute('aria-expanded')) === 'false')

  // 滚到页面底部，再点「下一题」：新题题干首行必须回到视口内
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await page.waitForTimeout(120)
  const before = await page.evaluate(() => window.current)
  const nextBtn = page.getByRole('button', { name: '下一题', exact: false })
  await expect(nextBtn).toBeVisible()
  await nextBtn.click()
  await page.waitForTimeout(150)
  const after = await page.evaluate(() => window.current)
  check('点下一题后切换到了新题目', before !== after, `before=${before} after=${after}`)
  const rect = await top.evaluate(el => { const r = el.getBoundingClientRect(); return { top: r.top, h: r.height, vh: window.innerHeight } })
  const visible = rect.top >= -8 && rect.top < rect.vh
  check('切题后题目顶部回到视口内（题干首行可见）', visible, `top=${Math.round(rect.top)} vh=${rect.vh}`)

  // 上一题同样回顶：再次下一题后再上一题
  await nextBtn.click()
  await page.waitForTimeout(120)
  const rect2 = await top.evaluate(el => { const r = el.getBoundingClientRect(); return { top: r.top, vh: window.innerHeight } })
  check('再次切题后题目顶部仍在视口内', rect2.top >= -8 && rect2.top < rect2.vh, `top=${Math.round(rect2.top)}`)

  check('无控制台报错', errors.length === 0, errors.slice(0, 3).join(' | '))
} finally {
  await browser?.close()
  await server.close()
  await rm(cacheDir, { recursive: true, force: true })
}
const failed = results.filter(r => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
if (failed.length) { console.error('FAILED:', failed.map(f => f.name).join('; ')); process.exit(1) }
