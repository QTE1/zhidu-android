// Run with node tests/e2e/blastShuffle.mjs (cwd = project root).
// 3.17.1 冒烟：专项训练入口可用 → 推荐未掌握专项 → 进入后默认加权随机洗牌 → 洗牌换序 → 可切回年份顺序 → 无控制台报错。
import { chromium, expect } from '@playwright/test'
import { createServer } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const cacheDir = await mkdtemp(join(tmpdir(), 'zhidu-blast-'))
const html = `<!doctype html><meta name="viewport" content="width=device-width"><div id="root"></div>
<script type="module">
import React from 'react'
import { createRoot } from 'react-dom/client'
import { ModuleBlastMode } from '/src/components/modes/ModuleBlastMode.tsx'
import { MATH_MODULES } from '/src/lib/roiEngine.ts'
import { createDefaultAppState } from '/src/lib/storage.ts'
import mathQuestions from '/src/data/math_questions.json'
import engQuestions from '/src/data/eng_questions.json'
import { topicFor } from '/src/lib/practiceTopics.ts'
import { practiceQuestion } from '/src/lib/practiceBank.ts'
import '/src/index.css'
import '/src/study.css'
import '/src/mobile.css'
const noop = () => {}
const english=location.search==='?eng'
const bank=english?engQuestions:mathQuestions
createRoot(document.querySelector('#root')).render(React.createElement(ModuleBlastMode, {
  subject: english?'eng':'math', questions: bank, allQuestions: bank,
  appState: createDefaultAppState(), activeModuleId: MATH_MODULES[0].id, startWithPicker: true,
  onSelectModule: noop, onUpdateAppState: noop, onTriggerIsland: noop,
  onQuestionChange: id=>{const q=bank.find(q=>q.id===id);window.current=[practiceQuestion(q).moduleId,topicFor(q).id]}, onCaptureVocab: noop, onBackToDashboard: noop,
}))
</script>`
const server = await createServer({
  configFile: false, cacheDir, logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
  optimizeDeps: { entries: ['src/components/modes/ModuleBlastMode.tsx'], include: ['react', 'react-dom/client'] },
  plugins: [tailwindcss(),{ name: 'blast', configureServer(vite) {
    vite.middlewares.use('/blast-test', async (_req, res) => { res.setHeader('Content-Type', 'text/html'); res.end(await vite.transformIndexHtml('/blast-test.html', html)) })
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
  page.on('console', m => { if (m.type()==='error') errors.push(m.text()) })
  await page.route('**/*', route => route.request().url().startsWith(url) ? route.continue() : route.abort())
  await page.goto(url + 'blast-test')

  // 1. 专项入口可用：专项列表渲染
  await expect(page.getByTestId('blast-module-picker')).toBeVisible()
  check('专项训练入口可用（专项列表渲染）', true)

  // 2. 推荐未掌握专项 CTA + 徽章（全新进度→存在未掌握）
  const cta = page.getByTestId('blast-continue-unmastered')
  await expect(cta).toBeVisible()
  check('打开即定位未掌握专项（推荐 CTA 出现）', true)
  const badgeCount = await page.getByText('推荐·未掌握').count()
  check('推荐专项标「推荐·未掌握」徽章', badgeCount >= 1, `badges=${badgeCount}`)

  // 3. 点 CTA 进入分层 → 不按层刷全部 → 题目视图
  await cta.click()
  await expect(page.getByTestId('blast-tier-picker')).toBeVisible()
  await page.getByTestId('blast-tier-all').click()
  const toggle = page.getByTestId('blast-order-toggle')
  await expect(toggle).toBeVisible()
  check('进入题目视图，默认随机优先（aria-pressed=true）', (await toggle.getAttribute('aria-pressed')) === 'true')
  await expect(page.getByTestId('blast-reshuffle')).toBeVisible()

  // 4. 洗牌换序：记录当前题干，点洗牌后题干变化
  const stemBefore = await page.locator('.question-stem, [data-testid="question-stem"]').first().textContent().catch(() => null)
  const bodyBefore = await page.locator('main, #root').first().innerText()
  await page.getByTestId('blast-reshuffle').click()
  await page.waitForTimeout(300)
  const bodyAfter = await page.locator('main, #root').first().innerText()
  check('洗牌后题目顺序变化', bodyBefore !== bodyAfter)

  // 5. 切回年份顺序：aria-pressed=false，年份倒序按钮出现
  await toggle.click()
  check('可切回年份顺序（aria-pressed=false）', (await toggle.getAttribute('aria-pressed')) === 'false')

  // 6. 无控制台报错
  for(const [query,mod,id] of [['','math_multi','double'],['?eng','eng_banked','banked_cloze'],['?eng','eng_tf','tf']]){
    await page.goto(url+'blast-test'+query)
    await page.getByTestId('blast-module-'+mod).click()
    const selected=page.getByTestId('blast-topic-'+id)
    await expect(selected).toBeVisible()
    await expect(page.getByTestId('blast-back-modules')).toBeInViewport()
    if(process.env.ZHIDU_SHOTS && mod==='math_multi') await page.screenshot({path:join(process.env.ZHIDU_SHOTS,'topics.png')})
    await selected.click()
    await expect.poll(()=>page.evaluate(()=>window.current)).toEqual([mod,id])
    await expect(page.getByTestId('blast-active-topic')).toBeVisible()
    for (const button of ['blast-reshuffle','blast-order-toggle']){
      await page.getByTestId(button).click()
      await expect.poll(()=>page.evaluate(()=>window.current)).toEqual([mod,id])
    }
    await page.getByTestId('blast-back-tier').click()
    await expect(selected).toBeVisible()
    await page.getByTestId('blast-tier-all').click()
    await expect(page.getByTestId('blast-active-topic')).toHaveCount(0)
    check(mod+' · '+id+' 专项→洗牌→顺序→返回全章',true)
  }
  check('无控制台报错', errors.length === 0, errors.slice(0,3).join(' | '))
} finally {
  await browser?.close()
  await server.close()
}
const failed = results.filter(r=>!r.ok)
console.log(`\n${results.length-failed.length}/${results.length} passed`)
if (failed.length) { console.error('FAILED:', failed.map(f=>f.name).join('; ')); process.exit(1) }
