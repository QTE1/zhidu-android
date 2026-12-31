import { expect, test } from '@playwright/test';
import {
  answerMath2025LimitQuestionRight,
  assertKatexHealthy,
  captureReadingPassageWord,
  clickNextQuestion,
  countCanvasInkPixels,
  createLocators,
  drawPointerStroke,
  getPrimaryContentText,
  getReadingPassageLocator,
  goToMockQuestion,
  goToMode,
  installRuntimeGuards,
  openBlastModule,
  openMockExam,
  readStoredState,
  resetStorage,
  seedState,
  STORAGE_KEY,
  uploadJsonContent,
  type AppStatePatch,
  type QuestionProgressPatch,
  type RuntimeGuardHandle,
} from './helpers';

let guards: RuntimeGuardHandle;

test.beforeEach(async ({ page }) => {
  guards = installRuntimeGuards(page);
});

test.afterEach(async () => {
  guards.assertCleanRuntime();
});

test.describe('Tier 2 — F6 Boundaries: Training Mode Empty, Kill 3-Streak & Exhaustion', () => {
  test('T2-F6-01 Empty 专项板块爆破 Unmastered Filter', async ({ page }) => {
    const progress: Record<string, QuestionProgressPatch> = {};
    for (let y = 2010; y <= 2026; y += 1) {
      const maxQ = y === 2010 ? 52 : 53;
      for (let q = 1; q <= maxQ; q += 1) {
        progress[`math_${y}_q${String(q).padStart(2, '0')}`] = {
          mastery: 1,
          attempts: 1,
          correctCount: 1,
          streak: 1,
        };
      }
    }
    await seedState(page, { progress, replaceProgress: true });
    await openBlastModule(page, 'math', /向量代数与空间解析几何/);

    const unmasteredFilter = page
      .getByRole('button', { name: /仅看未掌握/ })
      .or(page.getByLabel(/仅看未掌握/))
      .first();
    await unmasteredFilter.click();

    await expect(page.getByText(/全部掌握|暂无未掌握|重置筛选|没有符合/).first()).toBeVisible();
  });

  test('T2-F6-02 Empty 错题斩杀池 State', async ({ page }) => {
    await resetStorage(page);
    await goToMode(page, 'kill');

    await expect(page.getByText(/暂无错题|错题池为空|还没有错题/).first()).toBeVisible();
  });

  test('T2-F6-03 Kill Pool Exact 3-Streak Boundary (2 Still In, 3 Archives)', async ({ page }) => {
    await seedState(page, {
      progress: {
        math_2025_q01: {
          mastery: 0,
          attempts: 1,
          correctCount: 0,
          streak: 0,
          inKillPool: true,
        },
      },
      replaceProgress: true,
    });
    const loc = createLocators(page);

    await goToMode(page, 'kill');
    await expect(page.getByText(/☆☆☆/).first()).toBeVisible();

    // 1st right -> ★☆☆
    await page.keyboard.press('4');
    await expect(page.getByText(/★☆☆/).first()).toBeVisible();

    // Reload to ensure persistence & re-practice 2nd right -> ★★☆ (STILL IN POOL)
    await page.reload();
    await goToMode(page, 'kill');
    await page.keyboard.press('4');
    await expect(page.getByText(/★★☆/).first()).toBeVisible();

    await page.reload();
    await goToMode(page, 'kill');
    await expect(page.getByText(/★★☆/).first()).toBeVisible();

    // 3rd right -> ★★★ kill & archive out of active pool
    await page.keyboard.press('4');
    await expect(loc.dynamicIsland.or(page.getByText(/斩杀|★★★/)).first()).toBeVisible();

    await page.reload();
    await goToMode(page, 'kill');
    await expect(page.getByText(/暂无错题|错题池为空|已全部斩杀/).first()).toBeVisible();
  });

  test('T2-F6-04 Kill Pool Streak Reset on Wrong at ★★☆', async ({ page }) => {
    await seedState(page, {
      progress: {
        math_2025_q01: {
          mastery: 0.5,
          attempts: 3,
          correctCount: 2,
          streak: 2,
          inKillPool: true,
        },
      },
      replaceProgress: true,
    });

    await goToMode(page, 'kill');
    await expect(page.getByText(/★★☆/).first()).toBeVisible();

    // Wrong option A (2025 Q1 key is D)
    await page.keyboard.press('a');
    await expect(page.getByText(/☆☆☆/).first()).toBeVisible();
  });

  test('T2-F6-05 Mock Exam Early 0-Answer Submit & 2010 Math 52-Q Paper', async ({ page }) => {
    await resetStorage(page);
    await openMockExam(page, 'math', 2010);

    await expect(page.getByText(/52/).first()).toBeVisible();

    await page.getByRole('button', { name: /交卷|提交模考/ }).first().click();
    const confirmBtn = page.getByRole('button', { name: /确认交卷|确定/ }).first();
    if (await confirmBtn.isVisible().catch(() => false)) {
      await confirmBtn.click();
    }

    const reportText = await page.locator('body').innerText();
    expect(reportText).not.toMatch(/NaN|Infinity|undefined/);
    await expect(page.getByText(/120\s*分差距诊断报告|差距诊断/).first()).toBeVisible();
    await expect(page.getByText(/150/).first()).toBeVisible();
  });

  test('T2-F6-06 Smart Training Exhaustion Boundary', async ({ page }) => {
    const progress: Record<string, QuestionProgressPatch> = {};
    for (let y = 2010; y <= 2026; y += 1) {
      const maxQ = y === 2010 ? 52 : 53;
      for (let q = 1; q <= maxQ; q += 1) {
        progress[`math_${y}_q${String(q).padStart(2, '0')}`] = {
          mastery: 1,
          attempts: 1,
          correctCount: 1,
          streak: 1,
        };
      }
    }
    await seedState(page, { progress, replaceProgress: true });
    await goToMode(page, 'smart');

    await expect(page.getByText(/1\s*\/|全部掌握|复习/).first()).toBeVisible();
  });
});

test.describe('Tier 2 — F7 & F8 Boundaries: Combo Reset, Rapid Interrupts & Reduced Motion', () => {
  test('T2-F7-01 Combo Break Reset (x4 -> 0)', async ({ page }) => {
    await seedState(page, { combo: 4 });
    const loc = createLocators(page);

    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    // Answer wrong (A instead of D)
    await page.keyboard.press('a');
    await expect(loc.comboBadge).toBeHidden();

    await clickNextQuestion(page);
    await answerMath2025LimitQuestionRight(page);
    await expect(loc.comboBadge).toContainText(/1/);
  });

  test('T2-F7-02 Rapid Interruptible Dynamic Island Updates', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    for (let i = 0; i < 3; i += 1) {
      await answerMath2025LimitQuestionRight(page);
      if (i < 2) {
        await clickNextQuestion(page);
      }
    }

    await expect(loc.dynamicIsland).toBeVisible();
    await expect(loc.comboBadge).toContainText(/3/);
  });

  test('T2-F7-03 Duplicate CheatTip Bookmark Deduplication', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    await page.keyboard.press('4');
    await expect(loc.dynamicIsland).toBeVisible();

    const saveTipBtn = loc.dynamicIsland.getByRole('button', { name: /收藏|锦囊|加入/ }).first();
    await expect(saveTipBtn).toBeVisible();
    await saveTipBtn.click();
    if (await saveTipBtn.isEnabled().catch(() => false)) {
      await saveTipBtn.click();
    }

    const saved = await readStoredState(page);
    const tips = (saved?.savedCheatTips as Array<{ cheatTip?: string }> | undefined) ?? [];
    expect(tips).toHaveLength(1);
    const tipSnippet = (tips[0]?.cheatTip ?? '').trim().slice(0, 12);
    expect(tipSnippet.length).toBeGreaterThan(3);

    await loc.cheatTipVaultBtn.click();
    const dialog = page.getByRole('dialog').first();
    await expect(dialog).toBeVisible();
    await expect(dialog).not.toContainText(/暂无收藏|还没有收藏|空/);
    await expect(dialog.getByText(tipSnippet)).toHaveCount(1);
  });

  test('T2-F7-04 x5/x10 Metallic Banner Under reduced-motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await seedState(page, { combo: 4 });
    const loc = createLocators(page);

    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    await page.keyboard.press('4');

    await expect(loc.dynamicIsland).toBeVisible();
    await expect(loc.comboBadge).toContainText(/5/);
  });

  test('T2-F8-01 Rapid Theme + Exam Font Toggling', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    for (let i = 0; i < 4; i += 1) {
      await loc.themeToggle.click();
      await loc.fontToggle.click();
    }

    await expect
      .poll(async () => page.evaluate(() => window.getComputedStyle(document.body).backgroundColor))
      .toMatch(/242,\s*242,\s*247|250,\s*250,\s*250|255,\s*255,\s*255/);
  });
});

test.describe('Tier 2 — F9 Boundaries: Input Shortcut Suppression, Esc, DraftPad & Vocab Dedupe', () => {
  test('T2-F9-01 D/F Shortcut Suppression Inside Text Inputs', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'eng', /短文改错/, { year: 2025 });
    await page.getByRole('button', { name: /\(B\)/ }).first().click();

    const input = page.locator('input[type="text"], input:not([type])').first();
    await input.focus();
    await page.keyboard.type('df');

    await expect(input).toHaveValue('df');
    await expect(loc.draftPadCanvas).toBeHidden();
    await expect(loc.formulaDrawer).toBeHidden();
  });

  test('T2-F9-02 Esc Closes Topmost Modal / Drawer Cleanly', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    await page.keyboard.press('f');
    await expect(loc.formulaDrawer).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(loc.formulaDrawer).toBeHidden();

    // Underlying practice card remains interactive
    await page.keyboard.press('4');
    await expect(loc.dynamicIsland).toBeVisible();
  });

  test('T2-F9-03 Empty Canvas Clear No-Op & autoClear=false Persistence', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    await loc.draftPadBtn.click();
    await expect(loc.draftPadCanvas).toBeVisible();

    await page.getByRole('button', { name: /清空/ }).first().click();
    expect(await countCanvasInkPixels(loc.draftPadCanvas)).toBe(0);

    const autoClearToggle = page
      .getByRole('checkbox', { name: /切题自动清空/ })
      .or(page.getByRole('button', { name: /切题自动清空/ }))
      .first();
    const isChecked = await autoClearToggle.getAttribute('aria-checked').catch(() => null);
    if (isChecked === 'true') {
      await autoClearToggle.click();
    } else if (await autoClearToggle.isChecked().catch(() => false)) {
      await autoClearToggle.click();
    }

    await drawPointerStroke(page, loc.draftPadCanvas);
    const pixelsBefore = await countCanvasInkPixels(loc.draftPadCanvas);
    expect(pixelsBefore).toBeGreaterThan(0);

    await clickNextQuestion(page);
    expect(await countCanvasInkPixels(loc.draftPadCanvas)).toBeGreaterThan(0);
  });

  test('T2-F9-04 Vocab Book Empty Quiz & Duplicate Word Dedupe', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await loc.vocabBookBtn.click();
    await expect(loc.vocabModal).toBeVisible();
    await expect(loc.vocabModal).toContainText(/暂无生词|生词本为空|还没有/);
    await page.keyboard.press('Escape');

    // Seed 'potential', then capture 'potential' again from eng_2025_q01 passage via real dblclick
    await seedState(page, {
      vocabBook: [{ word: 'potential', meaning: '潜力', sentence: 'Seeded without target word.' }],
    } as AppStatePatch);
    await openBlastModule(page, 'eng', /阅读理解/, { year: 2025 });
    const capturedWord = await captureReadingPassageWord(page, 'potential');
    expect(capturedWord.toLowerCase()).toBe('potential');

    await loc.vocabBookBtn.click();
    await expect(loc.vocabModal).toBeVisible();
    await expect(loc.vocabModal).not.toContainText(/暂无生词|生词本为空|还没有/);
    await expect(loc.vocabModal).toContainText(/\bpotential\b/i);

    const stored = await readStoredState(page);
    const potentialEntries = (
      (stored?.vocabBook as Array<{ word?: string }> | undefined) ?? []
    ).filter((v) => (v.word ?? '').toLowerCase() === 'potential');
    expect(potentialEntries).toHaveLength(1);
  });

  test('T2-F9-05 Split Reading Punctuation/Empty Selection Ignored', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'eng', /阅读理解/, { year: 2025 });
    const passagePane = await getReadingPassageLocator(page);
    await expect(passagePane).toBeVisible();
    await passagePane.evaluate((el) => {
      const sel = window.getSelection();
      sel?.removeAllRanges();
      const range = document.createRange();
      const textNode = document.createTextNode(' , . ');
      el.appendChild(textNode);
      range.selectNodeContents(textNode);
      sel?.addRange(range);
      el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });

    await loc.vocabBookBtn.click();
    await expect(loc.vocabModal).toContainText(/暂无生词|生词本为空|还没有/);
  });
});

test.describe('Tier 2 — F10 Boundaries: Invalid JSON, Corrupt Storage & Complex KaTeX', () => {
  test('T2-F10-01 Invalid JSON Syntax Import Rejected', async ({ page }) => {
    await seedState(page, { combo: 2 });
    const before = await readStoredState(page);
    const loc = createLocators(page);

    await loc.settingsBtn.click();
    const fileInput = loc.settingsModal.locator('input[type="file"]').first();
    await uploadJsonContent(fileInput, 'broken.json', '{bad json');

    await expect(page.getByText(/格式错误|无效|解析失败|错误/).first()).toBeVisible();
    const after = await readStoredState(page);
    expect(after).toEqual(before);
  });

  test('T2-F10-02 Valid JSON Wrong Schema Import Rejected', async ({ page }) => {
    await seedState(page, { combo: 2 });
    const before = await readStoredState(page);
    const loc = createLocators(page);

    await loc.settingsBtn.click();
    const fileInput = loc.settingsModal.locator('input[type="file"]').first();
    await uploadJsonContent(fileInput, 'wrong-schema.json', JSON.stringify({ wrongSchema: 123 }));

    await expect(page.getByText(/格式|结构|校验失败|无效|错误/).first()).toBeVisible();
    const after = await readStoredState(page);
    expect(after).toEqual(before);
  });

  test('T2-F10-03 Corrupted LocalStorage Recovery on Boot', async ({ page }) => {
    await page.goto('/');
    await page.evaluate((key) => {
      window.localStorage.setItem(key, '{corrupt');
    }, STORAGE_KEY);

    await page.reload();
    const loc = createLocators(page);
    await expect(loc.subjectMath).toBeVisible();
    await expect(page.getByText(/Lv\.?1/).first()).toBeVisible();
  });

  test('T2-F10-04 KaTeX Piecewise \\begin{cases} (math_2025 Q4/Q46)', async ({ page }) => {
    await resetStorage(page);
    await openMockExam(page, 'math', 2025);

    await goToMockQuestion(page, 4, 1);
    await assertKatexHealthy(page);

    await goToMockQuestion(page, 46, 4);
    await expect(page.getByText(/4\s*[−-]\s*x|x\s*\+\s*2/).first()).toBeVisible();
    await assertKatexHealthy(page);
  });

  test('T2-F10-05 KaTeX Double Integral & Unicode ∬/∑/∂ (math_2025 Q35, math_2024 Q49)', async ({ page }) => {
    await resetStorage(page);
    await openMockExam(page, 'math', 2025);
    await goToMockQuestion(page, 35, 1);
    await assertKatexHealthy(page);

    await openMockExam(page, 'math', 2024);
    await goToMockQuestion(page, 49, 1);
    await assertKatexHealthy(page);
  });

  test('T2-F10-06 KaTeX \\lim, \\frac, \\begin{aligned} (math_2014 Q41, math_2016 Q49)', async ({ page }) => {
    await resetStorage(page);
    await openMockExam(page, 'math', 2016);
    await goToMockQuestion(page, 49, 1);
    await assertKatexHealthy(page);

    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2014 });
    let foundQ41 = false;
    for (let step = 0; step < 15; step += 1) {
      const text = await getPrimaryContentText(page);
      if (/求极限/.test(text)) {
        foundQ41 = true;
        break;
      }
      const moved = await clickNextQuestion(page);
      if (!moved) break;
    }
    expect(foundQ41, 'Expected math_2014_q41 (求极限) in 2014 函数、极限与连续 blast').toBe(true);

    const revealBtn = page.getByRole('button', { name: /翻开解析/ }).first();
    await expect(revealBtn).toBeVisible();
    await revealBtn.click();
    await assertKatexHealthy(page);
  });

  test('T2-F10-07 KaTeX Determinant \\begin{vmatrix} (math_2019 Q45)', async ({ page }) => {
    await resetStorage(page);
    await openBlastModule(page, 'math', /向量代数与空间解析几何/, { year: 2019 });
    let foundQ45 = false;
    for (let step = 0; step < 10; step += 1) {
      const text = await getPrimaryContentText(page);
      if (/直线方程/.test(text)) {
        foundQ45 = true;
        break;
      }
      const moved = await clickNextQuestion(page);
      if (!moved) break;
    }
    expect(foundQ45, 'Expected math_2019_q45 (直线方程) in 2019 向量代数与空间解析几何 blast').toBe(true);

    await expect(page.getByText(/平行/).first()).toBeVisible();
    const revealBtn = page.getByRole('button', { name: /翻开解析/ }).first();
    await expect(revealBtn).toBeVisible();
    await revealBtn.click();
    await assertKatexHealthy(page);
  });
});
