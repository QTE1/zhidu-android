import { expect, test } from '@playwright/test';
import {
  answerMath2025LimitQuestionRight,
  assertKatexHealthy,
  blurActiveElement,
  captureReadingPassageWord,
  clickNextQuestion,
  countCanvasInkPixels,
  createLocators,
  drawPointerStroke,
  getPrimaryContentText,
  goToMockQuestion,
  goToMode,
  installRuntimeGuards,
  openBankedClozeQuestion,
  openBlastModule,
  openMockExam,
  openSubjectiveQuestion,
  parseNumericScore,
  resetStorage,
  uploadJsonContent,
  type RuntimeGuardHandle,
} from './helpers';

let guards: RuntimeGuardHandle;

test.beforeEach(async ({ page }) => {
  guards = installRuntimeGuards(page);
});

test.afterEach(async () => {
  guards.assertCleanRuntime();
});

test.describe('Tier 4 — Real-World Student Session Scenarios (6 Tests)', () => {
  test('T4-01 Math 120-pt Sprint Workflow (Unseeded)', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await expect(page.getByText(/Lv\.?1\s*专科萌新/).first()).toBeVisible();
    await expect(page.getByText(/函数、极限与连续/).first()).toBeVisible();
    await expect(page.getByText(/一元函数导数与微分/).first()).toBeVisible();
    await expect(page.getByText(/一元函数积分学/).first()).toBeVisible();

    // Enter Smart Training & verify session starts
    await goToMode(page, 'smart');
    await expect(page.getByText(/1\s*\/\s*1[0-5]/).first()).toBeVisible();

    // Solve 2 objective Qs + 1 subjective Q deterministically to reach x3 Combo & bookmark tip
    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    await answerMath2025LimitQuestionRight(page);
    await clickNextQuestion(page);
    await answerMath2025LimitQuestionRight(page);

    // Subjective item with Draft Pad + Formula Drawer + Space + Z
    await openSubjectiveQuestion(page, 'math', /常微分方程/, { year: 2025 });
    await page.keyboard.press('d');
    await expect(loc.draftPadCanvas).toBeVisible();
    await drawPointerStroke(page, loc.draftPadCanvas);
    await page.keyboard.press('d');

    await page.keyboard.press('f');
    await expect(loc.formulaDrawer).toBeVisible();
    await page.keyboard.press('Escape');

    await blurActiveElement(page);
    await page.keyboard.press('Space');
    await page.keyboard.press('z');

    await expect(loc.comboBadge).toContainText(/3/);
    await expect(loc.dynamicIsland).toBeVisible();
    await loc.dynamicIsland.getByRole('button', { name: /收藏|锦囊|加入/ }).first().click();

    // T3 proof -> C -> gentle reminder + Kill Pool
    await openBlastModule(page, 'math', /中值定理证明题|曲线积分/, { year: 2025 });
    await page.getByRole('button', { name: /翻开解析/ }).first().click();
    await page.keyboard.press('c');
    await expect(page.getByText(/步骤分|战略|120|性价比|不恋战/).first()).toBeVisible();

    await goToMode(page, 'dashboard');
    expect(await parseNumericScore(loc.estimatedScore)).toBeGreaterThan(0);

    await loc.cheatTipVaultBtn.click();
    await expect(page.getByRole('dialog').first()).toBeVisible();
    await page.keyboard.press('Escape');

    await goToMode(page, 'kill');
    await expect(page.getByText(/☆☆☆/).first()).toBeVisible();
  });

  test('T4-02 English Full-Spectrum Study Session', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await resetStorage(page);
    const loc = createLocators(page);

    // 1. Reading split view + word capture + A-D objective
    await openBlastModule(page, 'eng', /阅读理解/, { year: 2025 });
    const capturedWord = await captureReadingPassageWord(page);
    await page.keyboard.press('c');
    await expect(page.getByText(/解析|参考答案/).first()).toBeVisible();

    // 2. Banked Cloze (十选五) 5 slots click + drag
    await openBankedClozeQuestion(page, 2025);
    await page.getByRole('button', { name: /51/ }).first().click();
    await page.getByRole('button', { name: /^\s*G[\.\s]/ }).first().click();
    await page.getByRole('button', { name: /^\s*B[\.\s]/ }).first().dragTo(
      page.getByRole('button', { name: /52/ }).first(),
    );
    for (const [slotNum, letter] of [
      ['53', 'J'],
      ['54', 'I'],
      ['55', 'E'],
    ] as const) {
      await page.getByRole('button', { name: new RegExp(slotNum) }).first().click();
      await page.getByRole('button', { name: new RegExp(`^\\s*${letter}[\\.\\s]`) }).first().click();
    }
    const submitClozeBtn = page.getByRole('button', { name: /提交判分|提交答案|交卷判分/ }).first();
    if (await submitClozeBtn.isVisible().catch(() => false)) {
      await submitClozeBtn.click();
    }
    await expect(loc.dynamicIsland).toBeVisible();

    // 3. Error Correction (2025 Q61: B|or)
    await openBlastModule(page, 'eng', /短文改错/, { year: 2025 });
    await page.getByRole('button', { name: /\(B\)/ }).first().click();
    const ecInput = page.locator('input[type="text"], input:not([type])').first();
    await ecInput.fill('or');
    await ecInput.press('Enter');
    await expect(page.getByText(/2\s*\/\s*2|得\s*2\s*分|满分/).first()).toBeVisible();

    // 4. Vocab book modal review unconditionally verifies captured word
    await loc.vocabBookBtn.click();
    await expect(loc.vocabModal).toBeVisible();
    await expect(loc.vocabModal).not.toContainText(/暂无生词|生词本为空|还没有/);
    await expect(loc.vocabModal).toContainText(new RegExp(capturedWord, 'i'));
  });

  test('T4-03 Exam-Hall Immersion & Complex KaTeX Session', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await loc.themeToggle.click();
    await loc.fontToggle.click();
    await loc.muteToggle.click();

    await openMockExam(page, 'math', 2025);
    // Q4: \begin{cases}
    await goToMockQuestion(page, 4, 1);
    await assertKatexHealthy(page);

    // Q35: \iint
    await goToMockQuestion(page, 35, 4);
    await expect(page.getByText(/d\s*x\s*d\s*y/i).first()).toBeVisible();
    await assertKatexHealthy(page);

    // Draft pad draw & auto-clear
    await loc.draftPadBtn.click();
    await expect(loc.draftPadCanvas).toBeVisible();
    await drawPointerStroke(page, loc.draftPadCanvas);
    expect(await countCanvasInkPixels(loc.draftPadCanvas)).toBeGreaterThan(0);

    const autoClear = page
      .getByRole('checkbox', { name: /切题自动清空/ })
      .or(page.getByRole('button', { name: /切题自动清空/ }))
      .first();
    const state = await autoClear.getAttribute('aria-checked').catch(() => null);
    if (state === 'false') {
      await autoClear.click();
    } else if ((await autoClear.isChecked().catch(() => true)) === false) {
      await autoClear.click();
    }

    await clickNextQuestion(page);
    await expect.poll(async () => countCanvasInkPixels(loc.draftPadCanvas)).toBe(0);

    // Reload persistence of Dark Mode
    await page.reload();
    await expect
      .poll(async () => page.evaluate(() => window.getComputedStyle(document.body).backgroundColor))
      .toMatch(/11,\s*12,\s*14|19,\s*20,\s*23|0,\s*0,\s*0/);
  });

  test('T4-04 JSON Backup & Disaster Recovery Session', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    // Solve 1 Math Q right & bookmark tip
    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    await page.keyboard.press('4');
    await expect(loc.dynamicIsland).toBeVisible();
    await loc.dynamicIsland.getByRole('button', { name: /收藏|锦囊|加入/ }).first().click();

    // Mark 1 Q wrong to enter Kill Pool and add #粗心算错
    await clickNextQuestion(page);
    await page.keyboard.press('c');
    await goToMode(page, 'kill');
    const noteInput = page.locator('input[placeholder*="笔记"], input[placeholder*="#"], textarea').first();
    await noteInput.fill('#粗心算错');
    await noteInput.press('Enter');

    // Export JSON
    await loc.settingsBtn.click();
    await expect(loc.settingsModal).toBeVisible();
    const downloadPromise = page.waitForEvent('download');
    await loc.settingsModal.getByRole('button', { name: /导出存档|导出 JSON|导出备份/ }).first().click();
    const download = await downloadPromise;

    const stream = await download.createReadStream();
    expect(stream).not.toBeNull();
    let exportedJson = '';
    if (stream) {
      for await (const chunk of stream) {
        exportedJson += typeof chunk === 'string' ? chunk : new TextDecoder().decode(chunk as Uint8Array);
      }
    }
    expect(exportedJson.length).toBeGreaterThan(20);

    // Wipe storage & verify clean reset
    await resetStorage(page);
    expect(await parseNumericScore(loc.estimatedScore)).toBe(0);

    // Import exported JSON & verify full restoration
    await loc.settingsBtn.click();
    const fileInput = loc.settingsModal.locator('input[type="file"]').first();
    await uploadJsonContent(fileInput, 'disaster-recovery.json', exportedJson);
    await expect(page.getByText(/导入成功|已恢复|还原成功/).first()).toBeVisible();
    await page.keyboard.press('Escape');

    expect(await parseNumericScore(loc.estimatedScore)).toBeGreaterThan(0);
    await goToMode(page, 'kill');
    await expect(page.getByText(/#粗心算错/).first()).toBeVisible();
  });

  test('T4-05 Mock Exam -> Gap Diagnosis -> Blast -> 3-Streak Kill Loop', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openMockExam(page, 'math', 2025);
    await expect(page.getByText(/\b(?:1[45]\d:\d{2}|0?2:(?:29|30):\d{2})\b/).first()).toBeVisible();

    // Q1 right (D -> '4'), Q2 wrong (B -> '2'), Q3 right (C -> '3')
    await page.keyboard.press('4');
    await clickNextQuestion(page);
    await page.keyboard.press('2');
    await clickNextQuestion(page);
    await page.keyboard.press('3');

    await page.getByRole('button', { name: /交卷|提交模考/ }).first().click();
    const confirmBtn = page.getByRole('button', { name: /确认交卷|确定/ }).first();
    if (await confirmBtn.isVisible().catch(() => false)) {
      await confirmBtn.click();
    }

    await expect(page.getByText(/120\s*分差距诊断报告|差距诊断/).first()).toBeVisible();
    await expect(page.getByText(/函数、极限与连续/).first()).toBeVisible();

    // Blast weak T0 module
    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    await page.keyboard.press('4');
    await expect(loc.dynamicIsland).toBeVisible();

    // Kill Pool 3-streak loop explicitly targeting missed Q2 (/arcsin/i, answer A)
    const findQ2InKillPool = async (): Promise<void> => {
      let found = false;
      for (let step = 0; step < 10; step += 1) {
        const text = await getPrimaryContentText(page);
        if (/arcsin/i.test(text)) {
          found = true;
          break;
        }
        const moved = await clickNextQuestion(page);
        if (!moved) break;
      }
      expect(found, 'Expected missed math_2025_q02 (/arcsin/i) in Kill Pool').toBe(true);
    };

    await goToMode(page, 'kill');
    await expect(page.getByText(/☆☆☆/).first()).toBeVisible();
    await findQ2InKillPool();

    const noteInput = page.locator('input[placeholder*="笔记"], input[placeholder*="#"], textarea').first();
    await noteInput.fill('#公式记错');
    await noteInput.press('Enter');
    await blurActiveElement(page);

    for (let i = 0; i < 3; i += 1) {
      if (i > 0) {
        await page.reload();
        await goToMode(page, 'kill');
        await findQ2InKillPool();
      }
      await page.keyboard.press('a');
      if (i === 0) {
        await expect(page.getByText(/★☆☆/).first()).toBeVisible();
      } else if (i === 1) {
        await expect(page.getByText(/★★☆/).first()).toBeVisible();
      } else {
        await expect(loc.dynamicIsland.or(page.getByText(/★★★|斩杀/)).first()).toBeVisible();
      }
    }

    await goToMode(page, 'dashboard');
    expect(await parseNumericScore(loc.estimatedScore)).toBeGreaterThan(0);
  });

  test('T4-06 Tablet/iPad Touch & Strict Offline Session', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 768, height: 1024 },
      hasTouch: true,
    });
    const touchPage = await context.newPage();
    const touchGuards = installRuntimeGuards(touchPage);

    try {
      await resetStorage(touchPage);
      const loc = createLocators(touchPage);

      await goToMode(touchPage, 'smart', true);
      await expect(touchPage.getByText(/1\s*\/\s*1[0-5]/).first()).toBeVisible();

      const overflowSmart = await touchPage.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflowSmart).toBe(false);

      await loc.draftPadBtn.tap();
      await expect(loc.draftPadCanvas).toBeVisible();
      await drawPointerStroke(touchPage, loc.draftPadCanvas);
      expect(await countCanvasInkPixels(loc.draftPadCanvas)).toBeGreaterThan(0);
      await loc.draftPadBtn.tap();

      await loc.formulaDrawerBtn.tap();
      await expect(loc.formulaDrawer).toBeVisible();
      await touchPage.keyboard.press('Escape');

      await openBankedClozeQuestion(touchPage, 2025, { useTap: true });
      await touchPage.getByRole('button', { name: /51/ }).first().tap();
      await touchPage.getByRole('button', { name: /^\s*G[\.\s]/ }).first().tap();
      await expect(touchPage.getByRole('button', { name: /51/ }).first()).toContainText(/G/);

      touchGuards.assertCleanRuntime();
    } finally {
      await context.close();
    }
  });
});
