import { expect, test } from '@playwright/test';
import {
  blurActiveElement,
  clickNextQuestion,
  createLocators,
  goToMode,
  installRuntimeGuards,
  openBankedClozeQuestion,
  openBlastModule,
  openSubjectiveQuestion,
  parseNumericScore,
  resetStorage,
  seedState,
  switchSubject,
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

test.describe('Tier 1 — F1: Dual-Subject Dashboard & RPG/ROI', () => {
  test('T1-F1-01 Initial Dashboard & 120-pt Goal Line', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await expect(loc.subjectMath).toBeVisible();
    await expect(loc.subjectEng).toBeVisible();
    await expect(loc.estimatedScore).toBeVisible();

    const score = await parseNumericScore(loc.estimatedScore);
    expect(score).toBe(0);

    await expect(page.getByText(/120\s*分|上岸目标线/).first()).toBeVisible();
    await expect(page.getByText(/Lv\.?1\s*专科萌新/).first()).toBeVisible();
  });

  test('T1-F1-02 Dual-Subject Switcher & Independent Rank Trees', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await switchSubject(page, 'eng');
    await expect(page.getByText(/Lv\.?1\s*词汇学徒/).first()).toBeVisible();
    await expect(page.getByText(/阅读理解/).first()).toBeVisible();
    await expect(page.getByText(/短文改错/).first()).toBeVisible();
    await expect(page.getByText(/完形填空/).first()).toBeVisible();
    await expect(page.getByText(/词汇与语法|经典词汇/).first()).toBeVisible();

    await switchSubject(page, 'math');
    await expect(page.getByText(/Lv\.?1\s*专科萌新/).first()).toBeVisible();
    await expect(page.getByText(/函数、极限与连续/).first()).toBeVisible();
    await expect(page.getByText(/中值定理证明题/).first()).toBeVisible();
    await expect(loc.subjectMath).toBeVisible();
  });

  test('T1-F1-03 Math 8 ROI Module Cards & Tier Badges', async ({ page }) => {
    await resetStorage(page);
    await switchSubject(page, 'math');

    const mathModules = [
      /函数、极限与连续/,
      /一元函数导数与微分/,
      /一元函数积分学/,
      /常微分方程/,
      /多元函数微积分/,
      /向量代数与空间解析几何/,
      /无穷级数/,
      /中值定理证明题/,
    ];
    for (const pattern of mathModules) {
      await expect(page.getByText(pattern).first()).toBeVisible();
    }

    await expect(page.getByText(/T0/).first()).toBeVisible();
    await expect(page.getByText(/T1/).first()).toBeVisible();
    await expect(page.getByText(/T2/).first()).toBeVisible();
    await expect(page.getByText(/T3/).first()).toBeVisible();
    await expect(page.getByText(/\d+(?:\.\d+)?\s*\/\s*\d+/).first()).toBeVisible();
  });

  test('T1-F1-04 Eng 6+1 ROI Module Cards & Tier Badges', async ({ page }) => {
    await resetStorage(page);
    await switchSubject(page, 'eng');

    const engModules = [
      /阅读理解/,
      /十选五|快速提分/,
      /短文改错/,
      /汉译英/,
      /作文/,
      /完形填空/,
      /词汇与语法|巩固池/,
    ];
    for (const pattern of engModules) {
      await expect(page.getByText(pattern).first()).toBeVisible();
    }

    await expect(page.getByText(/T0/).first()).toBeVisible();
    await expect(page.getByText(/T1/).first()).toBeVisible();
    await expect(page.getByText(/T2/).first()).toBeVisible();
  });

  test('T1-F1-05 RPG Rank Progression Lv.1–Lv.5', async ({ page }) => {
    const years = [
      2026, 2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018, 2017, 2016, 2015, 2014, 2013, 2012,
      2011, 2010,
    ];
    const buildMasteredPatch = (prefix: string, count: number): AppStatePatch => {
      const progress: Record<string, QuestionProgressPatch> = {};
      for (let i = 1; i <= count; i += 1) {
        const qNum = String(i).padStart(2, '0');
        for (const year of years) {
          progress[`${prefix}_${year}_q${qNum}`] = {
            mastery: 1,
            attempts: 1,
            correctCount: 1,
            streak: 1,
          };
        }
      }
      return { progress, replaceProgress: true };
    };

    // High mastery on Math reaches Lv.5 (120+)
    await seedState(page, {
      ...buildMasteredPatch('math', 53),
      activeSubject: 'math',
    });
    await expect(page.getByText(/Lv\.?5\s*120分上岸战神/).first()).toBeVisible();

    // Switch to Eng with zero mastery -> Lv.1, then high mastery (q01..q101 across 2010..2026) -> Lv.5
    await switchSubject(page, 'eng');
    await expect(page.getByText(/Lv\.?1\s*词汇学徒/).first()).toBeVisible();

    await seedState(page, {
      ...buildMasteredPatch('eng', 101),
      activeSubject: 'eng',
    });
    await expect(page.getByText(/Lv\.?5\s*120分上岸战神/).first()).toBeVisible();

    // Mid mastery on Math (q01..q24 with replaceProgress) checks intermediate rank Lv.2–4
    await seedState(page, {
      ...buildMasteredPatch('math', 24),
      activeSubject: 'math',
    });
    await expect(
      page.getByText(/Lv\.?[2-4]\s*(等价无穷小新星|洛必达剑客|微积分宗师)/).first(),
    ).toBeVisible();
  });

  test('T1-F1-06 Return to Dashboard Preserves Live Delta', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    // 2025 Q1 answer is D (key '4')
    await page.keyboard.press('4');
    await expect(loc.dynamicIsland).toBeVisible();

    await goToMode(page, 'dashboard');
    await expect(loc.estimatedScore).toBeVisible();
    const updatedScore = await parseNumericScore(loc.estimatedScore);
    expect(updatedScore).toBeGreaterThan(0);
  });
});

test.describe('Tier 1 — F2: Objective Grading Engine', () => {
  test('T1-F2-01 Mouse Click Correct Objective Grading', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    // 2025 Q1: 奇函数, answer is D
    const optionD = page.getByRole('button', { name: /^\s*D[\.\s、]/ }).first();
    await expect(optionD).toBeVisible();
    await optionD.click();

    await expect(loc.dynamicIsland).toBeVisible();
    await expect(page.getByText(/解析|参考答案|答案：D/).first()).toBeVisible();
    await expect
      .poll(async () =>
        optionD.evaluate((el) => {
          const style = window.getComputedStyle(el);
          return `${style.borderColor} ${style.backgroundColor} ${style.boxShadow}`;
        }),
      )
      .toMatch(/52,\s*199,\s*89|16,\s*185,\s*129|34c759|10b981/i);
  });

  test('T1-F2-02 Keyboard 1–4 Shortcut Grading', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    // Press '4' -> maps to option D (correct for 2025 Q1)
    await page.keyboard.press('4');

    await expect(loc.dynamicIsland).toBeVisible();
    await expect(page.getByText(/解析|参考答案/).first()).toBeVisible();
  });

  test('T1-F2-03 Keyboard A–D Shortcut Grading', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'eng', /经典词汇|词汇与语法/, { year: 2020 });
    await page.keyboard.press('B');

    await expect(page.getByText(/解析|参考答案|精析|答案/).first()).toBeVisible();
    await expect(loc.modeBlast).toBeVisible();
  });

  test('T1-F2-04 Eng tf, trans_choice, cloze Objective Support', async ({ page }) => {
    await resetStorage(page);
    await openBlastModule(page, 'eng', /阅读理解/, { year: 2025 });

    // 1. Reading objective
    await page.keyboard.press('c');
    await expect(page.getByText(/解析|参考答案/).first()).toBeVisible();

    // 2. Advance in 2025 eng_reading (q01..q20 reading -> q41..q45 tf) until True/False buttons appear
    const trueBtn = page.getByRole('button', { name: /\bTrue\b/i }).first();
    const falseBtn = page.getByRole('button', { name: /\bFalse\b/i }).first();
    let foundTf = false;
    for (let step = 0; step < 25; step += 1) {
      if (
        (await trueBtn.isVisible().catch(() => false)) &&
        (await falseBtn.isVisible().catch(() => false))
      ) {
        foundTf = true;
        break;
      }
      const moved = await clickNextQuestion(page);
      if (!moved) break;
    }
    expect(foundTf, 'Expected to reach a True/False (tf) question in 2025 eng_reading').toBe(true);
    await expect(trueBtn).toBeVisible();
    await expect(falseBtn).toBeVisible();
    await expect(page.getByRole('button', { name: /^\s*C[\.\s、]/ })).toHaveCount(0);
    await page.keyboard.press('a');
    await expect(page.getByText(/解析|参考答案/).first()).toBeVisible();

    // 3. Fast Score starts with eng_2025_q46 (trans_choice, A..D)
    await openBlastModule(page, 'eng', /翻译选择与十选五|十选五|快速提分/, { year: 2025 });
    await expect(page.locator('button').filter({ hasText: /^\s*A[\.\s、]/ }).first()).toBeVisible();
    await page.keyboard.press('a');
    await expect(page.getByText(/解析|参考答案/).first()).toBeVisible();

    // 4. Cloze (q21..q40)
    await openBlastModule(page, 'eng', /完形填空/, { year: 2025 });
    await expect(page.locator('button').filter({ hasText: /^\s*B[\.\s、]/ }).first()).toBeVisible();
    await page.keyboard.press('b');
    await expect(page.getByText(/解析|参考答案/).first()).toBeVisible();
  });

  test('T1-F2-05 Wrong Objective Answer Feedback', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    // 2025 Q1 answer is D, so A is definitively wrong
    const optionA = page.getByRole('button', { name: /^\s*A[\.\s、]/ }).first();
    await optionA.click();

    await expect(page.getByText(/解析|参考答案/).first()).toBeVisible();
    await expect(loc.dynamicIsland).toBeHidden();
    await expect
      .poll(async () =>
        optionA.evaluate((el) => {
          const style = window.getComputedStyle(el);
          return `${style.borderColor} ${style.backgroundColor} ${style.boxShadow}`;
        }),
      )
      .toMatch(/255,\s*59,\s*48|244,\s*63,\s*94|ff3b30|f43f5e/i);
  });
});

test.describe('Tier 1 — F3: Banked Cloze / 十选五', () => {
  test('T1-F3-01 Banked Cloze Split Layout & 10 Candidates', async ({ page }) => {
    await resetStorage(page);
    await openBankedClozeQuestion(page, 2025);

    for (const slotNum of ['51', '52', '53', '54', '55']) {
      await expect(page.getByRole('button', { name: new RegExp(slotNum) }).first()).toBeVisible();
    }
    for (const letter of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']) {
      await expect(
        page.getByRole('button', { name: new RegExp(`^\\s*${letter}[\\.\\s]`) }).first(),
      ).toBeVisible();
    }
  });

  test('T1-F3-02 Click Slot + Click Candidate Fill & Dimming', async ({ page }) => {
    await resetStorage(page);
    await openBankedClozeQuestion(page, 2025);

    const slot51 = page.getByRole('button', { name: /51/ }).first();
    await slot51.click();

    const candidateG = page.getByRole('button', { name: /^\s*G[\.\s]/ }).first();
    await candidateG.click();

    await expect(slot51).toContainText(/G/);
    await expect
      .poll(async () =>
        candidateG.evaluate((el) => {
          const style = window.getComputedStyle(el);
          return `${style.textDecorationLine}|${style.opacity}`;
        }),
      )
      .toMatch(/line-through|0\.[0-6]/);
  });

  test('T1-F3-03 Drag-and-Drop Candidate into Slot', async ({ page }) => {
    await resetStorage(page);
    await openBankedClozeQuestion(page, 2025);

    const candidateB = page.getByRole('button', { name: /^\s*B[\.\s]/ }).first();
    const slot52 = page.getByRole('button', { name: /52/ }).first();
    await candidateB.dragTo(slot52);

    await expect(slot52).toContainText(/B/);
  });

  test('T1-F3-04 5-Slot Submission & Mixed Grading', async ({ page }) => {
    await resetStorage(page);
    await openBankedClozeQuestion(page, 2025);

    // 2025 keys: 51=G, 52=B, 53=J, 54=I, 55=E. Pick 3 right (G, B, J) + 2 wrong (A, C)
    const picks: Array<[string, string]> = [
      ['51', 'G'],
      ['52', 'B'],
      ['53', 'J'],
      ['54', 'A'],
      ['55', 'C'],
    ];
    for (const [slotNum, letter] of picks) {
      await page.getByRole('button', { name: new RegExp(slotNum) }).first().click();
      await page.getByRole('button', { name: new RegExp(`^\\s*${letter}[\\.\\s]`) }).first().click();
    }

    const submitBtn = page.getByRole('button', { name: /提交判分|提交答案|交卷判分/ }).first();
    if (await submitBtn.isVisible().catch(() => false)) {
      await submitBtn.click();
    }

    await expect(page.getByText(/3\s*\/\s*5|9\s*\/\s*15|解析/).first()).toBeVisible();
  });

  test('T1-F3-05 All-Correct 5/5 Banked Cloze Celebration', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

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
    await expect(page.getByText(/5\s*\/\s*5|15\s*\/\s*15|全对/).first()).toBeVisible();
  });
});

test.describe('Tier 1 — F4: Error Correction / 短文改错', () => {
  test('T1-F4-01 Normalized Clickable Spans Across EC Formats', async ({ page }) => {
    await resetStorage(page);
    for (const year of [2021, 2014, 2018, 2011]) {
      await openBlastModule(page, 'eng', /短文改错/, { year });
      for (const letter of ['A', 'B', 'C', 'D']) {
        await expect(
          page.getByRole('button', { name: new RegExp(`\\(${letter}\\)`) }).first(),
        ).toBeVisible();
      }
    }
  });

  test('T1-F4-02 Anchored Capsule Input & Enter Submit', async ({ page }) => {
    await resetStorage(page);
    await openBlastModule(page, 'eng', /短文改错/, { year: 2025 });

    const spanB = page.getByRole('button', { name: /\(B\)/ }).first();
    await spanB.click();

    const capsuleInput = page.locator('input[type="text"], input:not([type])').first();
    await expect(capsuleInput).toBeVisible();
    await expect(capsuleInput).toBeFocused();
    await capsuleInput.fill('or');
    await capsuleInput.press('Enter');

    await expect(page.getByText(/解析|得分|2\s*\/\s*2|满分/).first()).toBeVisible();
  });

  test('T1-F4-03 Full 2-Point Grading (location + fix)', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'eng', /短文改错/, { year: 2025 });
    // 2025 Q61: B|or
    await page.getByRole('button', { name: /\(B\)/ }).first().click();
    const capsuleInput = page.locator('input[type="text"], input:not([type])').first();
    await capsuleInput.fill('or');
    await capsuleInput.press('Enter');

    await expect(page.getByText(/2\s*\/\s*2|得\s*2\s*分|满分/).first()).toBeVisible();
    await expect(loc.dynamicIsland).toBeVisible();
  });

  test('T1-F4-04 Partial 1-Point Grading (location only)', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'eng', /短文改错/, { year: 2025 });
    // 2025 Q61: B|or -> right location B, wrong word
    await page.getByRole('button', { name: /\(B\)/ }).first().click();
    const capsuleInput = page.locator('input[type="text"], input:not([type])').first();
    await capsuleInput.fill('wrongword');
    await capsuleInput.press('Enter');

    await expect(page.getByText(/1\s*\/\s*2|选对位置得\s*1\s*分|得\s*1\s*分/).first()).toBeVisible();
    await expect(page.getByText(/or/).first()).toBeVisible();
    await expect(loc.dynamicIsland).toBeHidden();
  });

  test('T1-F4-05 8 Sub-Tag Highlighting on Grade', async ({ page }) => {
    await resetStorage(page);
    await openBlastModule(page, 'eng', /短文改错/, { year: 2025 });

    await page.getByRole('button', { name: /\(B\)/ }).first().click();
    const capsuleInput = page.locator('input[type="text"], input:not([type])').first();
    await capsuleInput.fill('or');
    await capsuleInput.press('Enter');

    await expect(
      page
        .getByText(
          /非谓语动词|定语从句|主谓一致|虚拟语气|固定搭配|时态语态|代词与名词单复数|连词与平行结构/,
        )
        .first(),
    ).toBeVisible();
  });

  test('T1-F4-06 Deletion Answer (删掉) Full Credit', async ({ page }) => {
    await resetStorage(page);
    await openBlastModule(page, 'eng', /短文改错/, { year: 2012 });

    // Advance until Q97 ("Although he is [considered] (A) a great writer, [but] (B)...")
    let foundTarget = false;
    for (let step = 0; step < 12; step += 1) {
      const hasTarget = await page
        .getByText(/a great writer/i)
        .isVisible()
        .catch(() => false);
      if (hasTarget) {
        foundTarget = true;
        break;
      }
      const moved = await clickNextQuestion(page);
      if (!moved) break;
    }

    expect(foundTarget, 'Expected to locate eng_2012_q97 ("a great writer")').toBe(true);
    await expect(page.getByText(/a great writer/i).first()).toBeVisible();
    await page.getByRole('button', { name: /\(B\)/ }).first().click();
    const capsuleInput = page.locator('input[type="text"], input:not([type])').first();
    await capsuleInput.fill('删掉');
    await capsuleInput.press('Enter');

    await expect(page.getByText(/2\s*\/\s*2|得\s*2\s*分|满分/).first()).toBeVisible();
  });
});

test.describe('Tier 1 — F5: Subjective Grading / Z-X-C', () => {
  test('T1-F5-01 Subjective Card Layout & Optional Input', async ({ page }) => {
    await resetStorage(page);
    await openSubjectiveQuestion(page, 'math', /常微分方程/, { year: 2025 });

    const revealBtn = page.getByRole('button', { name: /翻开解析/ }).first();
    await expect(revealBtn).toBeVisible();
    await expect(page.locator('textarea, input[type="text"]').first()).toBeVisible();
    await expect(page.getByRole('button', { name: /完全掌握/ })).toBeHidden();
  });

  test('T1-F5-02 Space Key / Button Reveals Analysis', async ({ page }) => {
    await resetStorage(page);
    await openSubjectiveQuestion(page, 'math', /常微分方程/, { year: 2025 });

    await blurActiveElement(page);
    await page.keyboard.press('Space');

    await expect(page.getByRole('button', { name: /完全掌握|\bZ\b/ }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /半对|\bX\b/ }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /没思路|\bC\b/ }).first()).toBeVisible();
  });

  test('T1-F5-03 Z Key Records 100% Mastery + Celebration', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openSubjectiveQuestion(page, 'math', /常微分方程/, { year: 2025 });
    await page.getByRole('button', { name: /翻开解析/ }).first().click();
    await page.keyboard.press('z');

    await expect(loc.dynamicIsland).toBeVisible();
    await goToMode(page, 'dashboard');
    const score = await parseNumericScore(loc.estimatedScore);
    expect(score).toBeGreaterThan(0);
  });

  test('T1-F5-04 X Key Records 50% Half-Right Review', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openSubjectiveQuestion(page, 'math', /常微分方程/, { year: 2025 });
    await page.getByRole('button', { name: /翻开解析/ }).first().click();
    await page.keyboard.press('x');

    await expect(loc.dynamicIsland).toBeHidden();
    await goToMode(page, 'dashboard');
    const score = await parseNumericScore(loc.estimatedScore);
    expect(score).toBeGreaterThan(0);
  });

  test('T1-F5-05 C Key Records 0% & Populates Kill Pool', async ({ page }) => {
    await resetStorage(page);
    await openSubjectiveQuestion(page, 'math', /常微分方程/, { year: 2025 });
    await page.getByRole('button', { name: /翻开解析/ }).first().click();
    await page.keyboard.press('c');

    await goToMode(page, 'kill');
    await expect(page.getByText(/☆☆☆/).first()).toBeVisible();
  });
});
