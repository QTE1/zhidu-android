import { expect, test } from '@playwright/test';
import {
  assertKatexHealthy,
  clickNextQuestion,
  createLocators,
  getPrimaryContentText,
  goToMockQuestion,
  installRuntimeGuards,
  openBankedClozeQuestion,
  openBlastModule,
  openMockExam,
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

test.describe('Tier 2 — F1 Boundaries: Score Floor, Rank Cuts, T3 Reminder, Cap & Legacy Pool', () => {
  test('T2-F1-01 Score Floor (0 pts) & Zero Division Guard', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    const score = await parseNumericScore(loc.estimatedScore);
    expect(score).toBe(0);

    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toMatch(/NaN|Infinity|undefined/);
    await expect(page.getByText(/120/).first()).toBeVisible();
  });

  test('T2-F1-02 Exact RPG Rank Boundaries (40/41, 70/71, 95/96, 119/120)', async ({ page }) => {
    // Full-year subsets across 2010..2026 are mathematically invariant across raw & module-weighted formulas:
    // 3 yrs (~26), 6 yrs (~53), 9 yrs (~79), 12 yrs (~106), 15 yrs (~132).
    const buildYearsPatch = (endYear: number): AppStatePatch => {
      const progress: Record<string, QuestionProgressPatch> = {};
      for (let year = 2010; year <= endYear; year += 1) {
        const maxQ = year === 2010 ? 52 : 53;
        for (let q = 1; q <= maxQ; q += 1) {
          progress[`math_${year}_q${String(q).padStart(2, '0')}`] = {
            mastery: 1,
            attempts: 1,
            correctCount: 1,
            streak: 1,
          };
        }
      }
      return { progress, replaceProgress: true, activeSubject: 'math' };
    };

    const loc = createLocators(page);
    const checkpoints: Array<{ endYear: number; expectedRank: RegExp; minScore: number; maxScore: number }> = [
      { endYear: 2012, expectedRank: /Lv\.?1\s*专科萌新/, minScore: 0, maxScore: 40 },
      { endYear: 2015, expectedRank: /Lv\.?2\s*等价无穷小新星/, minScore: 41, maxScore: 70 },
      { endYear: 2018, expectedRank: /Lv\.?3\s*洛必达剑客/, minScore: 71, maxScore: 95 },
      { endYear: 2021, expectedRank: /Lv\.?4\s*微积分宗师/, minScore: 96, maxScore: 119 },
      { endYear: 2024, expectedRank: /Lv\.?5\s*120分上岸战神/, minScore: 120, maxScore: 150 },
    ];

    for (const cp of checkpoints) {
      await seedState(page, buildYearsPatch(cp.endYear));
      const est = await parseNumericScore(loc.estimatedScore);
      expect(est).toBeGreaterThanOrEqual(cp.minScore);
      expect(est).toBeLessThanOrEqual(cp.maxScore);
      await expect(page.getByText(cp.expectedRank).first()).toBeVisible();
    }
  });

  test('T2-F1-03 T3 (math_proof_curve) Gentle Strategic Reminder', async ({ page }) => {
    await resetStorage(page);
    await openBlastModule(page, 'math', /中值定理证明题|曲线积分/, { year: 2025 });

    await page.getByRole('button', { name: /翻开解析/ }).first().click();
    await page.keyboard.press('c');

    await expect(
      page.getByText(/步骤分|战略|120|性价比|不恋战|稳住/).first(),
    ).toBeVisible();
  });

  test('T2-F1-04 Score Cap (<= 150 & est <= full)', async ({ page }) => {
    const progress: Record<string, QuestionProgressPatch> = {};
    for (let y = 2010; y <= 2026; y += 1) {
      const maxQ = y === 2010 ? 52 : 53;
      for (let q = 1; q <= maxQ; q += 1) {
        progress[`math_${y}_q${String(q).padStart(2, '0')}`] = {
          mastery: 1,
          attempts: 3,
          correctCount: 3,
          streak: 3,
        };
      }
    }
    await seedState(page, { progress, combo: 20, replaceProgress: true });
    const loc = createLocators(page);

    const score = await parseNumericScore(loc.estimatedScore);
    expect(score).toBeLessThanOrEqual(150);

    const ratios = await page.locator('body').evaluate((el) => {
      const matches = (el.textContent ?? '').matchAll(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/g);
      return Array.from(matches, (m) => [Number(m[1]), Number(m[2])]);
    });
    for (const [est, full] of ratios) {
      if (full > 0 && full <= 150) {
        expect(est).toBeLessThanOrEqual(full);
      }
    }
  });

  test('T2-F1-05 eng_legacy_grammar Bonus Pool Isolation', async ({ page }) => {
    const progress: Record<string, QuestionProgressPatch> = {};
    // 2010–2020 vocab_grammar are q01..q40 in Eng legacy years
    for (let y = 2010; y <= 2020; y += 1) {
      for (let q = 1; q <= 40; q += 1) {
        progress[`eng_${y}_q${String(q).padStart(2, '0')}`] = {
          mastery: 1,
          attempts: 1,
          correctCount: 1,
          streak: 1,
        };
      }
    }
    await seedState(page, { progress, replaceProgress: true });
    await switchSubject(page, 'eng');
    const loc = createLocators(page);

    const score = await parseNumericScore(loc.estimatedScore);
    expect(score).toBeLessThanOrEqual(150);
    await expect(page.getByText(/阅读理解/).first()).toBeVisible();
  });
});

test.describe('Tier 2 — F2 Boundaries: Spam Guard, Focus Isolation & Math Corpus Anomalies', () => {
  test('T2-F2-01 Rapid Double-Click / Shortcut Spam Guard', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    // 2025 Q1 correct key is D ('4')
    await page.keyboard.press('4');
    await page.keyboard.press('1');
    await page.keyboard.press('2');
    await page.keyboard.press('4');

    await expect(loc.comboBadge).toContainText(/1/);
  });

  test('T2-F2-02 Shortcut Isolation Inside Text Inputs', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2025 });
    const searchOrNoteInput = page.locator('input[type="text"], input[type="search"], textarea').first();

    if (await searchOrNoteInput.isVisible().catch(() => false)) {
      await searchOrNoteInput.focus();
      await page.keyboard.type('1abcd');
      await expect(searchOrNoteInput).toHaveValue(/1abcd/);
      await expect(loc.dynamicIsland).toBeHidden();
    } else {
      await loc.settingsBtn.click();
      await expect(loc.settingsModal).toBeVisible();
      await page.keyboard.press('4');
      await expect(loc.dynamicIsland).toBeHidden();
    }
  });

  test('T2-F2-03 2019 Math Missing Answers (Q5, Q15, Q25)', async ({ page }) => {
    await resetStorage(page);
    await openBlastModule(page, 'math', /函数、极限与连续/, { year: 2019 });

    let foundQ5 = false;
    for (let i = 0; i < 6; i += 1) {
      const stemText = await getPrimaryContentText(page);
      if (/3\s*\+\s*2\s*n|5\s*n\s*\+\s*4/.test(stemText)) {
        foundQ5 = true;
        break;
      }
      const moved = await clickNextQuestion(page);
      if (!moved) break;
    }

    expect(foundQ5, 'Expected to locate math_2019_q05 via KaTeX innerText').toBe(true);
    await page.keyboard.press('a');
    await expect(page.getByText(/缺失|暂无官方答案|未收录答案|待核验/).first()).toBeVisible();
  });

  test('T2-F2-04 2026 Math Q21 Source Anomaly', async ({ page }) => {
    await resetStorage(page);
    await openMockExam(page, 'math', 2026);
    await goToMockQuestion(page, 21, 1);

    await expect(page.locator('main, [role="main"]').first()).toBeVisible();
    await assertKatexHealthy(page);
  });

  test('T2-F2-05 [?] Blurry PDF Marker Rendering (math_2022 Q6-10)', async ({ page }) => {
    await resetStorage(page);
    await openMockExam(page, 'math', 2022);
    await goToMockQuestion(page, 7, 1);

    await expect(page.getByText(/\[\?\]|待补充|模糊/).first()).toBeVisible();
    await assertKatexHealthy(page);
  });
});

test.describe('Tier 2 — F3 Boundaries: Banked Cloze Edge Cases', () => {
  test('T2-F3-01 Partial Fill (< 5 Slots Filled)', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);
    await openBankedClozeQuestion(page, 2025);

    await page.getByRole('button', { name: /51/ }).first().click();
    await page.getByRole('button', { name: /^\s*G[\.\s]/ }).first().click();
    await page.getByRole('button', { name: /52/ }).first().click();
    await page.getByRole('button', { name: /^\s*B[\.\s]/ }).first().click();

    await expect(page.getByRole('button', { name: /51/ }).first()).toContainText(/G/);
    await expect(page.getByRole('button', { name: /53/ }).first()).not.toContainText(/G|B/);

    const submitBtn = page.getByRole('button', { name: /提交判分|提交答案|交卷判分/ }).first();
    if (
      (await submitBtn.isVisible().catch(() => false)) &&
      (await submitBtn.isEnabled().catch(() => false))
    ) {
      await submitBtn.click();
      await expect(page.getByText(/2\s*\/\s*5|请填满|未填/).first()).toBeVisible();
    } else {
      await expect(loc.dynamicIsland).toBeHidden();
    }
  });

  test('T2-F3-02 Slot Overwrite Restores Previous Candidate', async ({ page }) => {
    await resetStorage(page);
    await openBankedClozeQuestion(page, 2025);

    const slot51 = page.getByRole('button', { name: /51/ }).first();
    const candA = page.getByRole('button', { name: /^\s*A[\.\s]/ }).first();
    const candD = page.getByRole('button', { name: /^\s*D[\.\s]/ }).first();

    await slot51.click();
    await candA.click();
    await expect(slot51).toContainText(/A/);

    await slot51.click();
    await candD.click();
    await expect(slot51).toContainText(/D/);

    await expect
      .poll(async () => candA.evaluate((el) => window.getComputedStyle(el).textDecorationLine))
      .not.toContain('line-through');
  });

  test('T2-F3-03 Explicit Slot Clear / Unassign', async ({ page }) => {
    await resetStorage(page);
    await openBankedClozeQuestion(page, 2025);

    const slot51 = page.getByRole('button', { name: /51/ }).first();
    const candA = page.getByRole('button', { name: /^\s*A[\.\s]/ }).first();
    await slot51.click();
    await candA.click();
    await expect(slot51).toContainText(/A/);

    const clearSlotBtn = page
      .getByRole('button', { name: /清除.*51|取消.*51|×/ })
      .first();
    if (await clearSlotBtn.isVisible().catch(() => false)) {
      await clearSlotBtn.click();
    } else {
      await slot51.dblclick();
    }

    await expect(slot51).not.toContainText(/\bA\b|A\./);
    await expect
      .poll(async () => candA.evaluate((el) => window.getComputedStyle(el).textDecorationLine))
      .not.toContain('line-through');
  });

  test('T2-F3-04 Prevent Duplicate Use of Dimmed Candidate', async ({ page }) => {
    await resetStorage(page);
    await openBankedClozeQuestion(page, 2025);

    const slot51 = page.getByRole('button', { name: /51/ }).first();
    const slot52 = page.getByRole('button', { name: /52/ }).first();
    const candA = page.getByRole('button', { name: /^\s*A[\.\s]/ }).first();

    await slot51.click();
    await candA.click();
    await slot52.click();
    await candA.click({ force: true });

    const text51 = await slot51.innerText();
    const text52 = await slot52.innerText();
    expect(/\bA\b/.test(text51) && /\bA\b/.test(text52)).toBe(false);
  });

  test('T2-F3-05 2026 (<u>51</u> + 51-56 typo) & 2025 (bare 51-55) Banked Cloze', async ({ page }) => {
    await resetStorage(page);
    for (const year of [2025, 2026]) {
      await openBankedClozeQuestion(page, year);

      for (const n of ['51', '52', '53', '54', '55']) {
        await expect(page.getByRole('button', { name: new RegExp(n) }).first()).toBeVisible();
      }
      await expect(page.getByRole('button', { name: /^56$/ })).toHaveCount(0);
    }
  });
});

test.describe('Tier 2 — F4 Boundaries: Error Correction Edge Cases & Corpus Anomalies', () => {
  test('T2-F4-01 Case & Whitespace Normalization ("  OR  ")', async ({ page }) => {
    await resetStorage(page);
    await openBlastModule(page, 'eng', /短文改错/, { year: 2025 });

    await page.getByRole('button', { name: /\(B\)/ }).first().click();
    const input = page.locator('input[type="text"], input:not([type])').first();
    await input.fill('  OR  ');
    await input.press('Enter');

    await expect(page.getByText(/2\s*\/\s*2|得\s*2\s*分|满分/).first()).toBeVisible();
  });

  test('T2-F4-02 Wrong Location + Right Fix Word = 0/2', async ({ page }) => {
    await resetStorage(page);
    await openBlastModule(page, 'eng', /短文改错/, { year: 2025 });

    // Q61 key is B|or -> select wrong span A with right word "or"
    await page.getByRole('button', { name: /\(A\)/ }).first().click();
    const input = page.locator('input[type="text"], input:not([type])').first();
    await input.fill('or');
    await input.press('Enter');

    await expect(page.getByText(/0\s*\/\s*2|得\s*0\s*分|错误/).first()).toBeVisible();
  });

  test('T2-F4-03 Empty / Whitespace-Only EC Submission', async ({ page }) => {
    await resetStorage(page);
    await openBlastModule(page, 'eng', /短文改错/, { year: 2025 });

    await page.getByRole('button', { name: /\(B\)/ }).first().click();
    const input = page.locator('input[type="text"], input:not([type])').first();
    await input.fill('   ');
    await input.press('Enter');

    await expect(page.getByText(/0\s*\/\s*2|2\s*\/\s*2/)).toHaveCount(0);
  });

  test('T2-F4-04 2026 Q70 Missing (A) 3-Span Edge Case', async ({ page }) => {
    await resetStorage(page);
    await openBlastModule(page, 'eng', /短文改错/, { year: 2026 });

    let foundQ70 = false;
    for (let i = 0; i < 12; i += 1) {
      const hasQ70 = await page
        .getByText(/intellectual property protection/i)
        .isVisible()
        .catch(() => false);
      if (hasQ70) {
        foundQ70 = true;
        break;
      }
      const moved = await clickNextQuestion(page);
      if (!moved) break;
    }

    expect(foundQ70, 'Expected to locate eng_2026_q70').toBe(true);
    await expect(page.getByText(/intellectual property protection/i).first()).toBeVisible();
    await page.getByRole('button', { name: /\(D\)/ }).first().click();
    const input = page.locator('input[type="text"], input:not([type])').first();
    await input.fill('deepened');
    await input.press('Enter');

    await expect(page.getByText(/2\s*\/\s*2|得\s*2\s*分|满分/).first()).toBeVisible();
  });

  test('T2-F4-05 2010 Eng Has Zero Error Correction', async ({ page }) => {
    await resetStorage(page);
    await openBlastModule(page, 'eng', /短文改错/, { year: 2010, allowMissingYear: true });

    const yearSelect = page.locator('select[aria-label*="年份"], select[name*="year"]').first();
    const year2010Btn = page.getByRole('button', { name: /2010/ }).first();
    let selected2010 = false;

    if (await yearSelect.isVisible().catch(() => false)) {
      selected2010 = await yearSelect.locator('option').evaluateAll((opts) =>
        opts.some(
          (o) =>
            !(o as HTMLOptionElement).disabled &&
            ((o as HTMLOptionElement).value === '2010' || (o.textContent ?? '').includes('2010')),
        ),
      );
    } else if (await year2010Btn.isVisible().catch(() => false)) {
      selected2010 = await year2010Btn.isEnabled().catch(() => false);
    }

    if (selected2010) {
      await expect(
        page.getByText(/2010.*无|暂无|没有符合|未设.*改错|0\s*题|空/).first(),
      ).toBeVisible();
      await expect(page.getByRole('button', { name: /\(A\)/ })).toHaveCount(0);
    } else {
      // Confirm the year selector is present, offers a valid EC year (2025), and omits/disables 2010
      const year2025Btn = page.getByRole('button', { name: /2025/ }).first();
      await expect(yearSelect.or(year2025Btn).first()).toBeVisible();
      if (await yearSelect.isVisible().catch(() => false)) {
        const hasValid2025 = await yearSelect.locator('option').evaluateAll((opts) =>
          opts.some(
            (o) =>
              !(o as HTMLOptionElement).disabled &&
              ((o as HTMLOptionElement).value === '2025' || (o.textContent ?? '').includes('2025')),
          ),
        );
        expect(hasValid2025).toBe(true);
      } else {
        await expect(year2025Btn).toBeVisible();
        await expect(year2025Btn).toBeEnabled();
      }
      expect(selected2010).toBe(false);
    }

    await openMockExam(page, 'eng', 2010);
    await expect(page.getByText(/101|Part/).first()).toBeVisible();
  });

  test('T2-F4-06 Switching Active EC Span Moves Capsule Cleanly', async ({ page }) => {
    await resetStorage(page);
    await openBlastModule(page, 'eng', /短文改错/, { year: 2025 });

    await page.getByRole('button', { name: /\(A\)/ }).first().click();
    await page.getByRole('button', { name: /\(C\)/ }).first().click();

    const inputs = page.locator('input[type="text"], input:not([type])');
    await expect(inputs).toHaveCount(1);
    await expect(inputs.first()).toBeFocused();
  });
});

test.describe('Tier 2 — F5 Boundaries: Subjective Guards, Writing 略 & 2022–2023 Swap', () => {
  test('T2-F5-01 Z/X/C Guard Before Flip (Space)', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openSubjectiveQuestion(page, 'math', /常微分方程/, { year: 2025 });
    await page.keyboard.press('z');

    await expect(loc.dynamicIsland).toBeHidden();
    await expect(page.getByRole('button', { name: /翻开解析/ }).first()).toBeVisible();
  });

  test('T2-F5-02 Space Inside Optional Subjective Textarea', async ({ page }) => {
    await resetStorage(page);
    await openSubjectiveQuestion(page, 'math', /常微分方程/, { year: 2025 });

    const scratchInput = page.locator('textarea, input[type="text"]').first();
    await scratchInput.focus();
    await page.keyboard.type('y = C e^x');

    await expect(scratchInput).toHaveValue('y = C e^x');
    await expect(page.getByRole('button', { name: /完全掌握/ })).toBeHidden();
  });

  test('T2-F5-03 Idempotent Z/X/C After Grading', async ({ page }) => {
    await resetStorage(page);
    const loc = createLocators(page);

    await openSubjectiveQuestion(page, 'math', /常微分方程/, { year: 2025 });
    await page.getByRole('button', { name: /翻开解析/ }).first().click();
    await page.keyboard.press('z');
    await page.keyboard.press('z');

    await expect(loc.comboBadge).toContainText(/1/);
  });

  test('T2-F5-04 eng_writing 略 Essay Fallback (2010–2018)', async ({ page }) => {
    await resetStorage(page);
    await openBlastModule(page, 'eng', /作文|Writing/, { year: 2012 });

    await page.getByRole('button', { name: /翻开解析|参考范文/ }).first().click();
    await expect(page.getByText(/略|暂无官方范文|要点|模板/).first()).toBeVisible();
  });

  test('T2-F5-05 2022–2023 Math Swapped Q51 (proof) & Q52-53 (app)', async ({ page }) => {
    await resetStorage(page);
    await openMockExam(page, 'math', 2022);

    await goToMockQuestion(page, 51, 1);
    await expect(page.getByText(/证明题|T3/).first()).toBeVisible();

    await goToMockQuestion(page, 52, 51);
    await expect(page.getByText(/应用题/).first()).toBeVisible();
  });
});
