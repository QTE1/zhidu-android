import { expect, test, type Page } from '@playwright/test';

async function freshHome(page: Page) {
  await page.goto('/');
  await page.evaluate(() => {
    window.localStorage.clear();
    window.localStorage.setItem('zhidu.welcome.v1', '1');
  });
  await page.reload();
  await expect(page.getByRole('button', { name: '真题模考', exact: true }).first()).toBeVisible();
}

async function openMockSetup(page: Page, year: number) {
  const yearBtn = page.getByRole('button', { name: `${year} 真题卷` }).first();
  if (!(await yearBtn.isVisible().catch(() => false))) {
    await page.getByRole('button', { name: '真题模考', exact: true }).first().click();
  }
  await page.getByRole('button', { name: `${year} 真题卷` }).first().click();
  await expect(page.getByRole('heading', { name: new RegExp(`${year}\\s*年`) }).first()).toBeVisible();
}

async function jumpToNumber(page: Page, n: number) {
  const expandBtn = page.getByRole('button', { name: '展开全部' }).first();
  if (await expandBtn.isVisible().catch(() => false)) {
    await expandBtn.click();
  }
  let numBtn = page.getByRole('button', { name: new RegExp(`^\\s*${n}\\s*$`) }).first();
  for (let i = 0; i < n && !(await numBtn.isVisible().catch(() => false)); i++) {
    const nextBtn = page.getByRole('button', { name: '下一题' }).first();
    if (!(await nextBtn.isVisible().catch(() => false))) break;
    await nextBtn.click();
  }
  if (!(await numBtn.isVisible().catch(() => false))) {
    numBtn = page.getByRole('button', { name: new RegExp(`^\\s*${n}\\s*$`) }).first();
  }
  await numBtn.click();
}

test.describe('v3.16.2 PDF bug report UI regressions (current UI)', () => {
  test('2010 mock full score 150; progress persists & resumes with timestamp countdown; leaving asks confirmation', async ({ page }) => {
    await freshHome(page);
    await openMockSetup(page, 2010);

    await expect(page.getByText(/满分\s*150\s*分/).first()).toBeVisible();
    await expect(page.getByText(/共\s*52\s*题/).first()).toBeVisible();

    await page.getByRole('button', { name: '开始模考', exact: true }).first().click();

    // Click option A on question 1 (aria-pressed + data-excluded identify choice buttons).
    const firstChoice = page.locator('button[aria-pressed][data-excluded]').first();
    await expect(firstChoice).toBeVisible();
    await firstChoice.click();

    await expect
      .poll(async () =>
        page.evaluate(() => {
          const raw = window.localStorage.getItem('zhidu.mock.session.v1');
          if (!raw) return null;
          const s = JSON.parse(raw) as { year: number; answers: Record<string, string>; deadlineAt: number };
          return { year: s.year, answered: Object.keys(s.answers || {}).length, future: s.deadlineAt > Date.now() };
        })
      )
      .toEqual({ year: 2010, answered: 1, future: true });

    // Patch Date.now with an adjustable offset to simulate spending 3 minutes in background.
    await page.evaluate(() => {
      const realNow = Date.now.bind(Date);
      (window as unknown as { __timeOffset: number }).__timeOffset = 0;
      Date.now = () => realNow() + (window as unknown as { __timeOffset: number }).__timeOffset;
    });
    await page.evaluate(() => {
      (window as unknown as { __timeOffset: number }).__timeOffset = 180_000;
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    // Timestamp-based countdown reflects 3 elapsed minutes (~117:xx) instead of ticking down one second at a time.
    await expect(page.getByText(/^11[67]:\d{2}$/).first()).toBeVisible({ timeout: 3000 });

    // Save & Exit -> confirmation dialog -> Cancel stays in exam.
    await page.getByTestId('mock-exit-btn').click();
    const dialog = page.locator('dialog.z-confirm[open]');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: /取消/ }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId('mock-exit-btn')).toBeVisible();

    // Exit again -> confirm -> returns to home.
    await page.getByTestId('mock-exit-btn').click();
    await page.locator('dialog.z-confirm[open]').getByRole('button', { name: /继续/ }).click();
    await expect(page.getByRole('button', { name: '真题模考', exact: true }).first()).toBeVisible();

    // Re-enter mock: resume card is offered with answer count and remaining time already accounting for elapsed minutes.
    await page.getByRole('button', { name: '真题模考', exact: true }).first().click();
    await expect(page.getByTestId('mock-resume-card')).toBeVisible();
    await expect(page.getByTestId('mock-resume-card')).toContainText('已答 1');
    await expect(page.getByTestId('mock-resume-card')).toContainText(/剩余\s*11[67]:/);
    await page.getByTestId('mock-resume-btn').click();

    // Resumed into active exam with answer preserved and ~3 minutes deducted by timestamp.
    await expect(page.getByTestId('mock-exit-btn')).toBeVisible();
    await expect(page.getByText(/已答\s*1\s*\/\s*52/)).toBeVisible();
    await expect(page.getByText(/^11[67]:\d{2}$/).first()).toBeVisible();

    const resumeCheck = await page.evaluate(() => {
      const raw = window.localStorage.getItem('zhidu.mock.session.v1');
      const s = JSON.parse(raw || '{}') as { answers: Record<string, string>; deadlineAt: number };
      return { keys: Object.keys(s.answers || {}).length, minsLeft: Math.round((s.deadlineAt - Date.now()) / 60000) };
    });
    expect(resumeCheck.keys).toBe(1);
    expect(resumeCheck.minsLeft).toBeLessThanOrEqual(117);
  });

  test('subjective questions have no pre-submit blind score buttons; post-submit self-assessment recalculates total score', async ({ page }) => {
    await freshHome(page);
    await openMockSetup(page, 2010);
    await page.getByRole('button', { name: '开始模考', exact: true }).first().click();

    await jumpToNumber(page, 41);

    await expect(page.getByRole('button', { name: '预计全对' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '预计半分' })).toHaveCount(0);
    await expect(page.getByText(/交卷后请到成绩单/).first()).toBeVisible();

    const draftText = '我的解题草稿：两边求导后整理得结果';
    await page.locator('textarea:visible').first().fill(draftText);
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const raw = window.localStorage.getItem('zhidu.mock.session.v1');
          const s = raw ? (JSON.parse(raw) as { thoughts?: Record<string, string>; subjectiveDrafts?: Record<string, string> }) : {};
          return [...Object.values(s.thoughts || {}), ...Object.values(s.subjectiveDrafts || {})].some((v) =>
            String(v).includes('两边求导后整理')
          );
        })
      )
      .toBe(true);

    await page.getByRole('button', { name: '交卷判分' }).first().click();
    await page.getByRole('button', { name: '确认交卷' }).first().click();

    await expect(page.getByText(/120\s*分差距诊断报告/).first()).toBeVisible();
    const panel = page.getByTestId('mock-review-panel');
    await expect(panel).toBeVisible();

    const card41 = panel.locator('[data-testid="mock-review-math_2010_q41"]');
    await expect(card41).toBeVisible();
    await expect(card41).toContainText('待自评');
    await expect(card41).toContainText('两边求导后整理得结果');
    await expect(panel).toContainText(/自评\s*0\s*\/\s*12/);

    await card41.locator('[data-testid="self-assess-math_2010_q41-mastered"]').click();
    await expect(card41).toContainText('得 5 分');
    await expect(panel).toContainText(/自评\s*1\s*\/\s*12/);

    await expect
      .poll(async () =>
        page.evaluate(() => {
          for (const key of Object.keys(window.localStorage)) {
            if (key.includes('henan_zsb_120_state')) {
              const raw = window.localStorage.getItem(key);
              const s = raw ? JSON.parse(raw) : {};
              const h = (s.mockHistory || []) as Array<{ year: number; subject: string; totalScore: number }>;
              const rec = h.find((r) => r.year === 2010 && r.subject === 'math');
              if (rec) return rec.totalScore;
            }
          }
          return -1;
        })
      )
      .toBe(5);

    await page.getByRole('button', { name: '返回重选年份' }).click();
    await expect(page.getByTestId('mock-resume-card')).toHaveCount(0);
  });

  test('2026 English #70 renders four clickable underlined spans including restored A (cooperation)', async ({ page }) => {
    await freshHome(page);
    await page.getByRole('button', { name: '切换科目' }).click();
    await page.getByTestId('subject-switch-eng').click();
    await expect(page.getByRole('button', { name: '真题模考', exact: true }).first()).toBeVisible();

    await openMockSetup(page, 2026);
    await page.getByRole('button', { name: '开始模考', exact: true }).first().click();

    await jumpToNumber(page, 70);

    const spans = page.locator('button.border-b-2', { has: page.locator('span.underline') });
    await expect(spans).toHaveCount(4);
    await expect(spans.nth(0)).toContainText('(A)');
    await expect(spans.nth(0)).toContainText('cooperation');
    await expect(spans.nth(1)).toContainText('(B)');
    await expect(spans.nth(2)).toContainText('(C)');
    await expect(spans.nth(3)).toContainText('(D)');

    // Click A span to select it (proves restored A is interactive, not dead text).
    await spans.nth(0).click();
    await expect(spans.nth(0)).toHaveClass(/ring-2/);
  });
});
