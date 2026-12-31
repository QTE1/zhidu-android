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
  goToMode,
  installRuntimeGuards,
  openBankedClozeQuestion,
  openBlastModule,
  openMockExam,
  openSubjectiveQuestion,
  parseNumericScore,
  resetStorage,
  seedState,
  switchSubject,
  type RuntimeGuardHandle,
} from './helpers';

let guards: RuntimeGuardHandle;

test.beforeEach(async ({ page }) => {
  guards = installRuntimeGuards(page);
});

test.afterEach(async () => {
  guards.assertCleanRuntime();
});

test.describe('Tier 3 — Cross-Feature Pairwise Combinations (12 Tests)', () => {
  test('T3-01 F6(Smart) + F7(Island/Vault) + F10(Persist)', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await goToMode(page, 'smart');
    // Solve first question cleanly (either objective or reveal+Z if subjective)
    const revealBtn = page.getByRole('button', { name: /翻开解析/ }).first();
    if (await revealBtn.isVisible().catch(() => false)) {
      await revealBtn.click();
      await page.keyboard.press('z');
    } else {
      const options = page.locator('button').filter({ hasText: /^\s*[A-D][\.\s、]/ });
      if ((await options.count()) > 0) {
        await options.first().click();
      }
    }

    // Guarantee a bookmark via deterministic 2025 limit item if smart item happened to be wrong
    if (!(await loc.dynamicIsland.isVisible().catch(() => false))) {
      await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
      await page.keyboard.press('4');
    }

    await expect(loc.dynamicIsland).toBeVisible();
    await loc.dynamicIsland.getByRole('button', { name: /收藏|锦囊|加入/ }).first().click();

    await loc.cheatTipVaultBtn.click();
    await expect(page.getByRole('dialog').first()).toBeVisible();

    await page.reload();
    await loc.cheatTipVaultBtn.click();
    await expect(page.getByRole('dialog').first()).toBeVisible();
    await expect(page.getByRole('dialog').first()).not.toContainText(/暂无收藏|空/);
  });

  test('T3-02 F9(Split Reading + Vocab) + F2(Reading Obj)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'eng', /阅读理解/, { year: 2025 });
    const capturedWord = await captureReadingPassageWord(page);

    // Answer reading objective via A-D
    await page.keyboard.press('c');
    await expect(page.getByText(/解析|参考答案/).first()).toBeVisible();

    await loc.vocabBookBtn.click();
    await expect(loc.vocabModal).toBeVisible();
    await expect(loc.vocabModal).not.toContainText(/暂无生词|生词本为空|还没有/);
    await expect(loc.vocabModal).toContainText(new RegExp(capturedWord, 'i'));
  });

  test('T3-03 F9(Draft Pad Auto-Clear) + F8(Dark Theme)', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await loc.themeToggle.click();
    await openSubjectiveQuestion(page, 'math', /常微分方程/, { year: 2025 });
    await page.keyboard.press('d');
    await expect(loc.draftPadCanvas).toBeVisible();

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

    await drawPointerStroke(page, loc.draftPadCanvas);
    expect(await countCanvasInkPixels(loc.draftPadCanvas)).toBeGreaterThan(0);

    await clickNextQuestion(page);
    await expect.poll(async () => countCanvasInkPixels(loc.draftPadCanvas)).toBe(0);

    await expect
      .poll(async () => page.evaluate(() => window.getComputedStyle(document.body).backgroundColor))
      .toMatch(/11,\s*12,\s*14|19,\s*20,\s*23|0,\s*0,\s*0/);
  });

  test('T3-04 F6(Kill Pool 3-Streak + Notes) + F1(Dashboard) + F10', async ({ page }) => {
    await seedState(page, {
      progress: {
        math_2025_q01: { mastery: 0, attempts: 1, correctCount: 0, streak: 0, inKillPool: true },
      },
      replaceProgress: true,
    });
    const loc = createLocators(page);

    await goToMode(page, 'kill');
    const noteInput = page.locator('input[placeholder*="笔记"], input[placeholder*="#"], textarea').first();
    await noteInput.fill('#粗心算错');
    await noteInput.press('Enter');
    await blurActiveElement(page);

    for (let i = 0; i < 3; i += 1) {
      await page.keyboard.press('4');
      if (i === 0) {
        await expect(page.getByText(/★☆☆/).first()).toBeVisible();
      } else if (i === 1) {
        await expect(page.getByText(/★★☆/).first()).toBeVisible();
      } else {
        await expect(loc.dynamicIsland.or(page.getByText(/★★★|斩杀/)).first()).toBeVisible();
      }
      if (i < 2) {
        await page.reload();
        await goToMode(page, 'kill');
      }
    }

    await goToMode(page, 'dashboard');
    const score = await parseNumericScore(loc.estimatedScore);
    expect(score).toBeGreaterThan(0);

    await page.reload();
    expect(await parseNumericScore(loc.estimatedScore)).toBeGreaterThan(0);
  });

  test('T3-05 F6(Mock Exam + Gap Report) + F6(Kill Pool)', async ({ page }) => {
    await resetStorage(page);
    await openMockExam(page, 'math', 2025);

    const timerText = await page
      .getByText(/\b(?:1[45]\d:\d{2}|0?2:(?:29|30):\d{2})\b/)
      .first()
      .innerText();
    expect(timerText).toMatch(/(?:\d+:)?\d+:\d{2}/);

    // Q1 right (D -> '4'), Q2 wrong (C -> '3' instead of A)
    await page.keyboard.press('4');
    await clickNextQuestion(page);
    await page.keyboard.press('3');

    await page.getByRole('button', { name: /交卷|提交模考/ }).first().click();
    const confirmBtn = page.getByRole('button', { name: /确认交卷|确定/ }).first();
    if (await confirmBtn.isVisible().catch(() => false)) {
      await confirmBtn.click();
    }

    await expect(page.getByText(/120\s*分差距诊断报告|差距诊断/).first()).toBeVisible();
    await expect(page.getByText(/函数、极限与连续/).first()).toBeVisible();

    await goToMode(page, 'kill');
    await expect(page.getByText(/☆☆☆/).first()).toBeVisible();
  });

  test('T3-06 F6(Blast + EC SubTag) + F4(EC 1pt/2pt) + F9(Drawer)', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'eng', /短文改错/, { subTag: '定语从句' });
    await page.keyboard.press('f');
    await expect(loc.formulaDrawer).toBeVisible();
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: /\(C\)/ }).first().click();
    const input = page.locator('input[type="text"], input:not([type])').first();
    await input.fill('where');
    await input.press('Enter');
    await expect(page.getByText(/\/\s*2|解析/).first()).toBeVisible();

    await goToMode(page, 'dashboard');
    await expect(page.getByText(/短文改错/).first()).toBeVisible();
  });

  test('T3-07 F5(Subjective Z/X/C) + F9(Draft Pad + Formula Drawer)', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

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
    await assertKatexHealthy(page);

    await page.keyboard.press('x');
    await expect(loc.dynamicIsland).toBeHidden();
  });

  test('T3-08 F3(Banked Cloze) + F8(Exam Font + Dark Mode)', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await loc.themeToggle.click();
    await loc.fontToggle.click();

    await openBankedClozeQuestion(page, 2025);

    const keys: Array<[string, string]> = [
      ['51', 'G'],
      ['52', 'B'],
      ['53', 'J'],
      ['54', 'I'],
      ['55', 'E'],
    ];
    for (const [slotNum, letter] of keys) {
      await page.getByRole('button', { name: new RegExp(slotNum) }).first().click();
      await page.getByRole('button', { name: new RegExp(`^\\s*${letter}[\\.\\s]`) }).first().click();
    }

    const submitBtn = page.getByRole('button', { name: /提交判分|提交答案|交卷判分/ }).first();
    if (await submitBtn.isVisible().catch(() => false)) {
      await submitBtn.click();
    }
    await expect(loc.dynamicIsland).toBeVisible();
  });

  test('T3-09 F7(Combo x5) + F8(Sound Mute) + F10', async ({ page }) => {
    await seedState(page, { combo: 3 });
    const loc = createLocators(page);

    await loc.muteToggle.click();
    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    await page.keyboard.press('4');
    await expect(loc.comboBadge).toContainText(/4/);

    await loc.muteToggle.click();
    await clickNextQuestion(page);
    await answerMath2025LimitQuestionRight(page);
    await expect(loc.comboBadge).toContainText(/5/);
    await expect(loc.dynamicIsland).toBeVisible();

    await page.reload();
    await expect(loc.comboBadge).toContainText(/5/);
  });

  test('T3-10 F1(Dual Subject) + F7(Combo) + F10', async ({ page }) => {
    await seedState(page, { combo: 2 });
    const loc = createLocators(page);

    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    await page.keyboard.press('4');
    await goToMode(page, 'dashboard');
    const mathScore = await parseNumericScore(loc.estimatedScore);
    expect(mathScore).toBeGreaterThan(0);

    await switchSubject(page, 'eng');
    const engScoreBefore = await parseNumericScore(loc.estimatedScore);
    expect(engScoreBefore).toBe(0);

    await openBlastModule(page, 'eng', /阅读理解/, { year: 2025 });
    // 2025 Eng Reading Q1 answer is C
    await page.keyboard.press('c');

    await goToMode(page, 'dashboard');
    await switchSubject(page, 'math');
    expect(await parseNumericScore(loc.estimatedScore)).toBe(mathScore);
  });

  test('T3-11 F4(Error Corr) + F2/F9(Shortcut Isolation)', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'eng', /短文改错/, { year: 2025 });
    await page.getByRole('button', { name: /\(B\)/ }).first().click();

    const input = page.locator('input[type="text"], input:not([type])').first();
    await input.focus();
    await page.keyboard.type('failed');

    await expect(input).toHaveValue('failed');
    await expect(loc.formulaDrawer).toBeHidden();
    await expect(loc.draftPadCanvas).toBeHidden();

    await input.press('Enter');
    await expect(page.getByText(/1\s*\/\s*2|解析/).first()).toBeVisible();
  });

  test('T3-12 F1(T3 Reminder) + F5(C) + F6(Kill Pool)', async ({ page }) => {
    await resetStorage(page);
    await openBlastModule(page, 'math', /中值定理证明题|曲线积分/, { year: 2025 });

    await page.getByRole('button', { name: /翻开解析/ }).first().click();
    await page.keyboard.press('c');
    await expect(page.getByText(/步骤分|战略|120|性价比|不恋战/).first()).toBeVisible();

    await goToMode(page, 'kill');
    await expect(page.getByText(/☆☆☆/).first()).toBeVisible();
  });
});
