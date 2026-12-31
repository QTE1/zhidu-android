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
  goToMode,
  installRuntimeGuards,
  openBlastModule,
  openMockExam,
  openSubjectiveQuestion,
  readStoredState,
  resetStorage,
  seedState,
  switchSubject,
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

test.describe('Tier 1 — F6: 4 Training Modes', () => {
  test('T1-F6-01 120分智能特训 Golden ROI Mix', async ({ page }) => {
    await resetStorage(page);
    await goToMode(page, 'smart');

    await expect(page.getByText(/1\s*\/\s*(1[0-5])/).first()).toBeVisible();
    await expect(page.getByText(/T0|T1|T2|T3/).first()).toBeVisible();
  });

  test('T1-F6-02 专项板块爆破 Module + Year + Unmastered Filters', async ({ page }) => {
    await seedState(page, {
      progress: {
        math_2025_q01: { mastery: 1, attempts: 1, correctCount: 1, streak: 1 },
        math_2025_q02: { mastery: 1, attempts: 1, correctCount: 1, streak: 1 },
      },
    });

    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    await expect(page.getByText(/下列函数中，奇函数是/).first()).toBeVisible();

    const unmasteredFilter = page
      .getByRole('button', { name: /仅看未掌握/ })
      .or(page.getByLabel(/仅看未掌握/))
      .first();
    await expect(unmasteredFilter).toBeVisible();
    await unmasteredFilter.click();

    await expect(page.getByText(/下列函数中，奇函数是/).first()).toBeHidden();
    await expect(page.getByText(/高阶无穷小|可去间断点|2\s*[−-]\s*x|渐近线/).first()).toBeVisible();
  });

  test('T1-F6-03 专项板块爆破 EC 8 Sub-Tag Filtering', async ({ page }) => {
    await resetStorage(page);
    await openBlastModule(page, 'eng', /短文改错/, { subTag: '定语从句' });

    const attrMarker =
      /their plan|a lot of books|nearly lose someone|we had class|what you did|plants to grow|my grandfather|interesting book|you live|is Taiwan|people drive|admirable|advanced learners|are intended/i;
    await expect(page.getByText(attrMarker).first()).toBeVisible();
    const beforeStem = await getPrimaryContentText(page);

    const subjFilter = page.getByRole('button', { name: /虚拟语气/ }).first();
    const subTagSelect = page.locator('select[aria-label*="考点"], select[name*="subTag"]').first();
    if (await subjFilter.isVisible().catch(() => false)) {
      await subjFilter.click();
    } else {
      await expect(subTagSelect).toBeVisible();
      await subTagSelect.selectOption('虚拟语气');
    }

    const subjMarker =
      /great losses|entered the room|her telephone|a new president|to my hometown|wasting much time|a butterfly|committee had better/i;
    await expect(page.getByText(subjMarker).first()).toBeVisible();
    const afterStem = await getPrimaryContentText(page);
    expect(afterStem).not.toBe(beforeStem);
  });

  test('T1-F6-04 历年真题模考 2010–2026 & 150m Countdown', async ({ page }) => {
    await resetStorage(page);
    await openMockExam(page, 'math', 2025);

    await expect(page.getByText(/53/).first()).toBeVisible();
    const timerLocator = page.getByText(/\b(?:1[45]\d:\d{2}|0?2:(?:29|30):\d{2})\b/).first();
    await expect(timerLocator).toBeVisible();
    const initialTimer = await timerLocator.innerText();

    await expect
      .poll(async () => timerLocator.innerText(), { timeout: 5000 })
      .not.toBe(initialTimer);
  });

  test('T1-F6-05 Mock Exam Submit & 120-pt Diagnostic Report', async ({ page }) => {
    await resetStorage(page);
    await openMockExam(page, 'math', 2025);

    // Answer Q1 right (D -> '4') and Q2 wrong (B -> '2' instead of A)
    await page.keyboard.press('4');
    await clickNextQuestion(page);
    await page.keyboard.press('2');

    const submitExamBtn = page.getByRole('button', { name: /交卷|提交模考/ }).first();
    await submitExamBtn.click();

    const confirmBtn = page.getByRole('button', { name: /确认交卷|确定/ }).first();
    if (await confirmBtn.isVisible().catch(() => false)) {
      await confirmBtn.click();
    }

    await expect(page.getByText(/120\s*分差距诊断报告|差距诊断/).first()).toBeVisible();
    await expect(page.getByText(/薄弱|差距|120/).first()).toBeVisible();

    await goToMode(page, 'kill');
    await expect(page.getByText(/☆☆☆/).first()).toBeVisible();
  });

  test('T1-F6-06 错题斩杀池 List & #tag Notes', async ({ page }) => {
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
    });

    await goToMode(page, 'kill');
    await expect(page.getByText(/☆☆☆/).first()).toBeVisible();

    const noteInput = page.locator('input[placeholder*="笔记"], input[placeholder*="#"], textarea').first();
    await expect(noteInput).toBeVisible();
    await noteInput.fill('#粗心算错');
    const saveNoteBtn = page.getByRole('button', { name: /保存笔记|添加标签|保存/ }).first();
    if (await saveNoteBtn.isVisible().catch(() => false)) {
      await saveNoteBtn.click();
    } else {
      await noteInput.press('Enter');
    }

    await expect(page.getByText(/#粗心算错/).first()).toBeVisible();
  });
});

test.describe('Tier 1 — F7: Dynamic Island & Combo', () => {
  test('T1-F7-01 Dynamic Island Capsule Expansion & Delta', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    await page.keyboard.press('4');

    await expect(loc.dynamicIsland).toBeVisible();
    await expect(loc.dynamicIsland).toContainText(/\+\d|120|预估/);
  });

  test('T1-F7-02 Confetti Trigger on Correct Answer', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    await page.keyboard.press('4');

    await expect(loc.dynamicIsland).toBeVisible();
    // canvas-confetti injects or draws on a non-draftpad canvas element with non-zero box
    await expect
      .poll(async () => {
        const canvases = page.locator(
          'canvas:not([data-testid="draft-pad-canvas"]):not([aria-label*="草稿"])',
        );
        const count = await canvases.count();
        for (let i = 0; i < count; i += 1) {
          const box = await canvases.nth(i).boundingBox();
          if (box && box.width > 0 && box.height > 0) {
            return true;
          }
        }
        return false;
      })
      .toBe(true);
  });

  test('T1-F7-03 CheatTip Drop & Bookmark to Vault', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    await page.keyboard.press('4');

    await expect(loc.dynamicIsland).toBeVisible();
    const saveTipBtn = loc.dynamicIsland
      .getByRole('button', { name: /收藏|锦囊|加入/ })
      .first();
    await expect(saveTipBtn).toBeVisible();
    await saveTipBtn.click();

    await loc.cheatTipVaultBtn.click();
    await expect(page.getByRole('dialog').first()).toBeVisible();
    await expect(page.getByRole('dialog').first()).toContainText(/函数、极限与连续|奇|偶|极限/);
  });

  test('T1-F7-04 Persistent Combo Badge 🔥 x3', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    for (let i = 0; i < 3; i += 1) {
      await answerMath2025LimitQuestionRight(page);
      if (i < 2) {
        await clickNextQuestion(page);
      }
    }

    await expect(loc.comboBadge).toBeVisible();
    await expect(loc.comboBadge).toContainText(/x\s*3|3/);
  });

  test('T1-F7-05 x5 and x10 Metallic Banner Milestone', async ({ page }) => {
    const loc = createLocators(page);

    await seedState(page, { combo: 4 });
    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    await page.keyboard.press('4');

    await expect(loc.dynamicIsland).toBeVisible();
    await expect(loc.dynamicIsland).toContainText(/x\s*5|5\s*连击|加成|Bonus/i);
    await expect(loc.comboBadge).toContainText(/5/);

    await seedState(page, { combo: 9 });
    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    await page.keyboard.press('4');

    await expect(loc.dynamicIsland).toBeVisible();
    await expect(loc.dynamicIsland).toContainText(/x\s*10|10\s*连击|加成|Bonus/i);
    await expect(loc.comboBadge).toContainText(/10/);
  });
});

test.describe('Tier 1 — F8: Theme, Exam Font & Sound Controls', () => {
  test('T1-F8-01 Light (#FAFAFA) <-> Dark (#0B0C0E) Theme Toggle', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await expect
      .poll(async () =>
        page.evaluate(() => window.getComputedStyle(document.body).backgroundColor),
      )
      .toMatch(/242,\s*242,\s*247|250,\s*250,\s*250|255,\s*255,\s*255/);

    await loc.themeToggle.click();

    await expect
      .poll(async () =>
        page.evaluate(() => window.getComputedStyle(document.body).backgroundColor),
      )
      .toMatch(/11,\s*12,\s*14|19,\s*20,\s*23|0,\s*0,\s*0/);
  });

  test('T1-F8-02 Exam Simulation Font Toggle', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    await loc.fontToggle.click();

    const byTestId = page.getByTestId('question-stem').first();
    const stem = (await byTestId.isVisible().catch(() => false))
      ? byTestId
      : page.getByText(/下列函数中，奇函数是/).first();
    await expect(stem).toBeVisible();

    await expect
      .poll(async () =>
        stem.evaluate((el) => {
          const cs = window.getComputedStyle(el);
          const fontSize = parseFloat(cs.fontSize);
          const lineHeight = parseFloat(cs.lineHeight);
          const ratio = fontSize > 0 ? lineHeight / fontSize : 0;
          return (
            /SimSun|宋体|Times New Roman|serif/i.test(cs.fontFamily) &&
            fontSize >= 15.5 &&
            fontSize <= 19 &&
            ratio >= 1.7
          );
        }),
      )
      .toBe(true);
  });

  test('T1-F8-03 Sound Mute Toggle & Headless Audio Safety', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await loc.muteToggle.click();
    await page.reload();
    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    await page.keyboard.press('4');
    await expect(loc.dynamicIsland).toBeVisible();

    await loc.muteToggle.click();
    await clickNextQuestion(page);
    await answerMath2025LimitQuestionRight(page);
    await expect(loc.dynamicIsland).toBeVisible();
  });

  test('T1-F8-04 prefers-reduced-motion: reduce Support', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    await page.keyboard.press('f');
    await expect(loc.formulaDrawer).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(loc.formulaDrawer).toBeHidden();

    await page.keyboard.press('4');
    await expect(loc.dynamicIsland).toBeVisible();
  });

  test('T1-F8-05 Responsive Tablet/iPad Layout (768x1024)', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await resetStorage(page);
    const loc = createLocators(page);

    const overflowDashboard = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflowDashboard).toBe(false);

    await goToMode(page, 'smart');
    const overflowSmart = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflowSmart).toBe(false);
    await expect(loc.modeDashboard).toBeVisible();
  });
});

test.describe('Tier 1 — F9: Study Tools (Draft Pad, Drawer, Vocab Book)', () => {
  test('T1-F9-01 Draft Pad (D) Open & Pointer Drawing', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openSubjectiveQuestion(page, 'math', /常微分方程/, { year: 2025 });
    await page.keyboard.press('d');
    await expect(loc.draftPadCanvas).toBeVisible();

    expect(await countCanvasInkPixels(loc.draftPadCanvas)).toBe(0);
    await drawPointerStroke(page, loc.draftPadCanvas);
    expect(await countCanvasInkPixels(loc.draftPadCanvas)).toBeGreaterThan(0);
  });

  test('T1-F9-02 Draft Pad 3 Ink Colors, Eraser & Clear', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    await loc.draftPadBtn.click();
    await expect(loc.draftPadCanvas).toBeVisible();

    const colorButtons = page.locator('button[aria-label*="色"], button[data-color], button[title*="色"]');
    expect(await colorButtons.count()).toBeGreaterThanOrEqual(2);
    await colorButtons.nth(1).click();

    await drawPointerStroke(page, loc.draftPadCanvas);
    const pixelsAfterDraw = await countCanvasInkPixels(loc.draftPadCanvas);
    expect(pixelsAfterDraw).toBeGreaterThan(0);

    const eraserBtn = page.getByRole('button', { name: /橡皮擦/ }).first();
    await expect(eraserBtn).toBeVisible();
    await eraserBtn.click();
    await drawPointerStroke(page, loc.draftPadCanvas);
    const pixelsAfterErase = await countCanvasInkPixels(loc.draftPadCanvas);
    expect(pixelsAfterErase).toBeLessThan(pixelsAfterDraw);

    const clearBtn = page.getByRole('button', { name: /清空/ }).first();
    await clearBtn.click();
    expect(await countCanvasInkPixels(loc.draftPadCanvas)).toBe(0);
  });

  test('T1-F9-03 Draft Pad Auto-Clear on Next Question', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    await loc.draftPadBtn.click();
    await expect(loc.draftPadCanvas).toBeVisible();

    const autoClearToggle = page
      .getByRole('checkbox', { name: /切题自动清空/ })
      .or(page.getByRole('button', { name: /切题自动清空/ }))
      .first();
    const isChecked = await autoClearToggle.getAttribute('aria-checked').catch(() => null);
    if (isChecked === 'false') {
      await autoClearToggle.click();
    } else if ((await autoClearToggle.isChecked().catch(() => true)) === false) {
      await autoClearToggle.click();
    }

    await drawPointerStroke(page, loc.draftPadCanvas);
    expect(await countCanvasInkPixels(loc.draftPadCanvas)).toBeGreaterThan(0);

    await clickNextQuestion(page);
    await expect
      .poll(async () => countCanvasInkPixels(loc.draftPadCanvas))
      .toBe(0);
  });

  test('T1-F9-04 Formula/Grammar Drawer (F) Module Scoped', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    await page.keyboard.press('f');
    await expect(loc.formulaDrawer).toBeVisible();
    await expect(loc.formulaDrawer).toContainText(/极限|等价无穷小|洛必达/);
    await page.keyboard.press('f');
    await expect(loc.formulaDrawer).toBeHidden();

    await openBlastModule(page, 'eng', /短文改错/, { year: 2025 });
    await page.keyboard.press('f');
    await expect(loc.formulaDrawer).toBeVisible();
    await expect(loc.formulaDrawer).toContainText(/非谓语|定语从句|主谓一致|改错/);
  });

  test('T1-F9-05 English Split Reading Dual Independent Panes', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await resetStorage(page);
    await openBlastModule(page, 'eng', /阅读理解/, { year: 2025 });

    const leftPane = await getReadingPassageLocator(page);
    const byTestIdRight = page.getByTestId('reading-question-pane').first();
    const byDataPaneRight = page.locator('[data-pane="question"]').first();
    const rightPane = (await byTestIdRight.isVisible().catch(() => false))
      ? byTestIdRight
      : (await byDataPaneRight.isVisible().catch(() => false))
        ? byDataPaneRight
        : page.getByRole('button', { name: /^\s*A[\.\s、]/ }).first();

    await expect(leftPane).toBeVisible();
    await expect(rightPane).toBeVisible();

    const leftBox = await leftPane.boundingBox();
    const rightBox = await rightPane.boundingBox();
    expect(leftBox).not.toBeNull();
    expect(rightBox).not.toBeNull();
    expect(leftBox!.x).toBeLessThan(rightBox!.x);
  });

  test('T1-F9-06 Word Capture to Vocab Book & Quiz Review', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'eng', /阅读理解/, { year: 2025 });
    const capturedWord = await captureReadingPassageWord(page);

    await loc.vocabBookBtn.click();
    await expect(loc.vocabModal).toBeVisible();
    await expect(loc.vocabModal).not.toContainText(/暂无生词|生词本为空|还没有/);
    await expect(loc.vocabModal).toContainText(new RegExp(capturedWord, 'i'));

    const quizStartBtn = loc.vocabModal
      .getByRole('button', { name: /抽查背诵|开始抽查|卡片复习|背诵模式/ })
      .first();
    await expect(quizStartBtn).toBeVisible();
    await quizStartBtn.click();
    await expect(
      loc.vocabModal
        .getByText(new RegExp(`显示释义|查看释义|认识|不认识|已掌握|翻转|下一个|${capturedWord}`, 'i'))
        .first(),
    ).toBeVisible();
  });
});

test.describe('Tier 1 — F10: Persistence, Backup, Offline & KaTeX', () => {
  test('T1-F10-01 LocalStorage henan_zsb_120_state_v1 Reload Persistence', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await loc.themeToggle.click();
    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    await page.keyboard.press('4');
    await expect(loc.dynamicIsland).toBeVisible();

    const saveTipBtn = loc.dynamicIsland.getByRole('button', { name: /收藏|锦囊|加入/ }).first();
    await saveTipBtn.click();

    await clickNextQuestion(page);
    await answerMath2025LimitQuestionRight(page);

    const savedBefore = await readStoredState(page);
    expect(savedBefore).not.toBeNull();

    await page.reload();
    await expect(loc.comboBadge).toContainText(/2/);
    await expect
      .poll(async () =>
        page.evaluate(() => window.getComputedStyle(document.body).backgroundColor),
      )
      .toMatch(/11,\s*12,\s*14|19,\s*20,\s*23|0,\s*0,\s*0/);

    await loc.cheatTipVaultBtn.click();
    await expect(page.getByRole('dialog').first()).toBeVisible();
  });

  test('T1-F10-02 Settings JSON Export', async ({ page }) => {
    await seedState(page, {
      combo: 3,
      vocabBook: [{ word: 'persistence', meaning: '坚持', sentence: 'Persistence pays off.' }],
    });
    const loc = createLocators(page);

    await loc.settingsBtn.click();
    await expect(loc.settingsModal).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await loc.settingsModal.getByRole('button', { name: /导出存档|导出 JSON|导出备份/ }).first().click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.json$/i);
  });

  test('T1-F10-03 Settings JSON Import Restores State', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await loc.settingsBtn.click();
    await expect(loc.settingsModal).toBeVisible();

    const now = Date.now();
    const backupPayload = JSON.stringify({
      version: 1,
      combo: 6,
      bestCombo: 6,
      progressMap: {
        math_2025_q01: {
          questionId: 'math_2025_q01',
          mastery: 1,
          attempts: 1,
          correctCount: 1,
          streak: 1,
          inKillPool: false,
          lastAnsweredAt: now,
          nextReviewAt: now,
          notes: [],
        },
      },
      savedCheatTips: [
        {
          questionId: 'math_2025_q02',
          subject: 'math',
          moduleId: 'math_limit',
          moduleName: '函数、极限与连续',
          cheatTip: '等价无穷小仅限乘除',
          savedAt: now,
        },
      ],
      vocabBook: [
        {
          id: 'vocab_integral',
          word: 'integral',
          meaning: '积分',
          exampleSentence: 'Compute the integral.',
          sourceQuestionId: 'eng_2025_q01',
          year: 2025,
          addedAt: now,
          reviewCount: 0,
          mastered: false,
        },
      ],
      mockHistory: [],
      settings: { theme: 'dark', examFont: true, muted: true, autoClearCanvas: true },
    });

    const fileInput = loc.settingsModal.locator('input[type="file"]').first();
    await uploadJsonContent(fileInput, 'zsb-backup.json', backupPayload);

    await expect(page.getByText(/导入成功|已恢复|还原成功/).first()).toBeVisible();
    const restored = await readStoredState(page);
    expect(restored).not.toBeNull();
    expect(restored?.combo).toBe(6);
  });

  test('T1-F10-04 Strict Zero-CDN Offline Network Guard', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await goToMode(page, 'smart');
    await page.keyboard.press('f');
    await expect(loc.formulaDrawer).toBeVisible();
    await page.keyboard.press('Escape');

    await switchSubject(page, 'eng');
    await goToMode(page, 'blast');
    await loc.settingsBtn.click();
    await expect(loc.settingsModal).toBeVisible();

    expect(guards.externalRequests).toEqual([]);
  });

  test('T1-F10-05 KaTeX Baseline Zero-Error Render', async ({ page }) => {
    await resetStorage(page);
    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    await assertKatexHealthy(page);
  });

  test('T1-F11-01 Plain-Language Analysis & Routine Overview Linkage', async ({ page }) => {
    await resetStorage(page);

    // 1. Open RoutineOverviewModal from top header and verify subject switching + search
    const routineBtn = page.getByTestId('open-routine-modal').first();
    await routineBtn.click();
    const routineModal = page.getByTestId('routine-overview-modal');
    await expect(routineModal).toBeVisible();
    await expect(routineModal).toContainText('高等数学 (26)');
    await expect(routineModal).toContainText('公共英语 (22)');

    await routineModal.getByRole('button', { name: /公共英语/ }).click();
    const searchInput = routineModal.getByPlaceholder(/搜索套路关键词/);
    await searchInput.fill('十选五');
    await expect(routineModal).toContainText('选词填空（十选五）');
    await page.keyboard.press('Escape');
    await expect(routineModal).toHaveCount(0);

    // 2. Solve a 2014 Math item that previously lacked explanation & verify plain analysis + routine jump
    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2014 });
    await page.getByRole('group', { name: '题目选项' }).locator('button').first().click();
    await expect(page.getByText('一句话题意')).toBeVisible();
    await expect(page.getByText('白话破题')).toBeVisible();
    await expect(page.getByText('易错提醒')).toBeVisible();

    const routineCard = page.getByTestId('question-routine-card');
    await expect(routineCard).toBeVisible();
    await expect(routineCard).toContainText('这类题怎么做套路');
    await assertKatexHealthy(page);

    await routineCard.getByRole('button', { name: /套路总览/ }).click();
    await expect(page.getByTestId('routine-overview-modal')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('routine-overview-modal')).toHaveCount(0);
  });

  test('T1-F11-02 Examiner Perspective Analysis & Per-Question Study Records', async ({ page }) => {
    await resetStorage(page);

    // 1. Answer a question wrong -> verify examiner perspective card & recorded pill appear
    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    const optionA = page.getByRole('button', { name: /^\s*A[\.\s、]/ }).first();
    await optionA.click();

    const examinerCard = page.getByTestId('examiner-perspective-card');
    await expect(examinerCard).toBeVisible();
    await expect(examinerCard).toContainText('出题人视角');
    await expect(examinerCard).toContainText('命题意图');
    await expect(examinerCard).toContainText('出题人埋的坑');
    await expect(examinerCard).toContainText('查漏补缺建议');

    const recordedPill = page.getByTestId('question-recorded-pill');
    await expect(recordedPill).toBeVisible();
    await expect(recordedPill).toContainText('已记录 · 第 1 次');

    // 2. Switch to inline Per-Question Record tab & save a gap-check note
    await page.getByTestId('question-record-tab').click();
    const recordPanel = page.getByTestId('question-record-panel');
    await expect(recordPanel).toBeVisible();
    await expect(recordPanel).toContainText('答错待补');
    await recordPanel.getByPlaceholder(/记一条查漏补缺笔记/).fill('奇偶定义域对称');
    await recordPanel.getByRole('button', { name: '记录' }).click();
    await expect(recordPanel).toContainText('#奇偶定义域对称');

    // 3. Open global StudyRecordModal and verify chronological record + knowledge-point gap diagnosis
    await page.getByTestId('open-record-modal').first().click();
    const recordModal = page.getByTestId('study-record-modal');
    await expect(recordModal).toBeVisible();
    await expect(recordModal).toContainText('2025年 · 第 1 题');
    await recordModal.getByRole('button', { name: /知识点查漏/ }).click();
    await expect(recordModal).toContainText('失分/待补 1 次');
    await page.keyboard.press('Escape');
    await expect(recordModal).toHaveCount(0);
  });
});
