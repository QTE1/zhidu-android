import { expect, type Locator, type Page } from '@playwright/test';

export const STORAGE_KEY = 'henan_zsb_120_state_v1';

export type SubjectKey = 'math' | 'eng';
export type ModeKey = 'dashboard' | 'smart' | 'blast' | 'mock' | 'kill';

export type RuntimeGuardHandle = {
  externalRequests: string[];
  consoleErrors: string[];
  pageErrors: string[];
  assertCleanRuntime: () => void;
};

export type QuestionProgressPatch = {
  questionId?: string;
  mastery?: 0 | 0.5 | 1;
  attempts?: number;
  correctCount?: number;
  streak?: number;
  inKillPool?: boolean;
  killedAt?: number;
  lastAnsweredAt?: number;
  nextReviewAt?: number;
  userAnswer?: string;
  notes?: string[];
};

export type AppStatePatch = {
  version?: 1;
  activeSubject?: SubjectKey;
  replaceProgress?: boolean;
  progress?: Record<string, QuestionProgressPatch>;
  progressMap?: Record<string, QuestionProgressPatch>;
  combo?: number;
  bestCombo?: number;
  savedCheatTips?: Array<{
    questionId?: string;
    subject?: SubjectKey;
    moduleId?: string;
    moduleName?: string;
    cheatTip?: string;
    tip?: string;
    savedAt?: number;
  }>;
  vocabBook?: Array<{
    id?: string;
    word: string;
    meaning?: string;
    exampleSentence?: string;
    sentence?: string;
    sourceQuestionId?: string;
    year?: number;
    addedAt?: number;
    reviewCount?: number;
    mastered?: boolean;
  }>;
  mockHistory?: Array<Record<string, unknown>>;
  settings?: {
    theme?: 'light' | 'dark';
    examFont?: boolean;
    muted?: boolean;
    autoClearCanvas?: boolean;
  };
};

export type AppLocators = {
  subjectMath: Locator;
  subjectEng: Locator;
  modeDashboard: Locator;
  modeSmart: Locator;
  modeBlast: Locator;
  modeMock: Locator;
  modeKill: Locator;
  dynamicIsland: Locator;
  comboBadge: Locator;
  draftPadCanvas: Locator;
  formulaDrawer: Locator;
  vocabModal: Locator;
  settingsModal: Locator;
  estimatedScore: Locator;
  themeToggle: Locator;
  fontToggle: Locator;
  muteToggle: Locator;
  cheatTipVaultBtn: Locator;
  settingsBtn: Locator;
  draftPadBtn: Locator;
  formulaDrawerBtn: Locator;
  vocabBookBtn: Locator;
};

const ALLOWED_LOCAL_PREFIXES = [
  'http://127.0.0.1:4173',
  'http://localhost:4173',
  'data:',
  'blob:',
];

export function installRuntimeGuards(page: Page): RuntimeGuardHandle {
  const externalRequests: string[] = [];
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('request', (request) => {
    const url = request.url();
    const isAllowed = ALLOWED_LOCAL_PREFIXES.some((prefix) => url.startsWith(prefix));
    if (!isAllowed) {
      externalRequests.push(url);
    }
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });

  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  return {
    externalRequests,
    consoleErrors,
    pageErrors,
    assertCleanRuntime: () => {
      expect(
        externalRequests,
        `Unexpected external network requests: ${externalRequests.join(', ')}`,
      ).toEqual([]);
      expect(
        consoleErrors,
        `Unexpected console.error messages: ${consoleErrors.join(' | ')}`,
      ).toEqual([]);
      expect(
        pageErrors,
        `Unexpected uncaught pageerror exceptions: ${pageErrors.join(' | ')}`,
      ).toEqual([]);
    },
  };
}

export function createLocators(page: Page): AppLocators {
  return {
    subjectMath: page
      .getByTestId('subject-switch-math')
      .or(page.getByRole('button', { name: /高等数学/ }))
      .first(),
    subjectEng: page
      .getByTestId('subject-switch-eng')
      .or(page.getByRole('button', { name: /公共英语/ }))
      .first(),
    modeDashboard: page
      .getByTestId('mode-dashboard')
      .or(page.getByRole('tab', { name: /总览仪表盘|首页/ }))
      .or(page.getByRole('button', { name: /总览仪表盘|首页/ }))
      .first(),
    modeSmart: page
      .getByTestId('mode-smart')
      .or(page.getByRole('tab', { name: /120分智能特训/ }))
      .or(page.getByRole('button', { name: /120分智能特训/ }))
      .first(),
    modeBlast: page
      .getByTestId('mode-blast')
      .or(page.getByRole('tab', { name: /专项板块爆破/ }))
      .or(page.getByRole('button', { name: /专项板块爆破/ }))
      .first(),
    modeMock: page
      .getByTestId('mode-mock')
      .or(page.getByRole('tab', { name: /历年真题模考/ }))
      .or(page.getByRole('button', { name: /历年真题模考/ }))
      .first(),
    modeKill: page
      .getByTestId('mode-kill')
      .or(page.getByRole('tab', { name: /错题斩杀池/ }))
      .or(page.getByRole('button', { name: /错题斩杀池/ }))
      .first(),
    dynamicIsland: page
      .getByTestId('dynamic-island')
      .or(page.getByRole('status'))
      .first(),
    comboBadge: page
      .getByTestId('combo-badge')
      .or(page.getByText(/🔥\s*x\d+/))
      .first(),
    draftPadCanvas: page
      .getByTestId('draft-pad-canvas')
      .or(page.locator('canvas[aria-label*="草稿"], canvas[data-draft-pad]').first())
      .first(),
    formulaDrawer: page
      .getByTestId('formula-drawer')
      .or(page.getByRole('dialog', { name: /公式|语法|速查/ }))
      .first(),
    vocabModal: page
      .getByTestId('vocab-book-modal')
      .or(page.getByRole('dialog', { name: /生词本/ }))
      .first(),
    settingsModal: page
      .getByTestId('settings-modal')
      .or(page.getByRole('dialog', { name: /设置与存档|设置|存档/ }))
      .first(),
    estimatedScore: page.getByTestId('estimated-score-value').first(),
    themeToggle: page
      .getByLabel('切换主题')
      .or(page.getByRole('button', { name: /切换主题/ }))
      .first(),
    fontToggle: page
      .getByLabel('考场仿真字体')
      .or(page.getByRole('button', { name: /考场仿真字体/ }))
      .first(),
    muteToggle: page
      .getByLabel('音效开关')
      .or(page.getByRole('button', { name: /音效开关/ }))
      .first(),
    cheatTipVaultBtn: page.getByRole('button', { name: /锦囊库/ }).first(),
    settingsBtn: page
      .getByRole('button', { name: /设置与存档/ })
      .or(page.getByLabel('设置与存档'))
      .first(),
    draftPadBtn: page
      .getByRole('button', { name: /草稿画板/ })
      .or(page.getByLabel(/草稿画板/))
      .first(),
    formulaDrawerBtn: page
      .getByRole('button', { name: /公式速查|语法速查/ })
      .or(page.getByLabel(/公式速查|语法速查/))
      .first(),
    vocabBookBtn: page
      .getByRole('button', { name: /生词本/ })
      .or(page.getByLabel(/生词本/))
      .first(),
  };
}

export async function resetStorage(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate((key) => {
    window.localStorage.removeItem(key);
    window.localStorage.clear();
    window.localStorage.setItem('zhidu.welcome.v1', '1');
  }, STORAGE_KEY);
  await page.reload();
  const loc = createLocators(page);
  await expect(loc.subjectMath).toBeVisible();
}

export async function readStoredState(page: Page): Promise<Record<string, unknown> | null> {
  return page.evaluate((key) => {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return null;
    }
  }, STORAGE_KEY);
}

export async function seedState(page: Page, patch: AppStatePatch): Promise<void> {
  await page.goto('/');
  const loc = createLocators(page);
  await expect(loc.subjectMath).toBeVisible();

  await page.evaluate(
    ({ key, incoming }) => {
      const now = Date.now();
      const raw = window.localStorage.getItem(key);
      let base: Record<string, unknown> = {
        version: 1,
        progressMap: {},
        combo: 0,
        bestCombo: 0,
        vocabBook: [],
        savedCheatTips: [],
        mockHistory: [],
        settings: {
          theme: 'light',
          examFont: false,
          muted: false,
          autoClearCanvas: true,
        },
      };
      if (raw) {
        try {
          base = { ...base, ...(JSON.parse(raw) as Record<string, unknown>) };
        } catch {
          // Keep clean default base
        }
      }

      const rawProgress = incoming.progressMap ?? incoming.progress;
      if (rawProgress) {
        const existingMap = incoming.replaceProgress
          ? {}
          : ((base.progressMap as Record<string, Record<string, unknown>>) ?? {});
        const nextMap: Record<string, Record<string, unknown>> = { ...existingMap };
        for (const [qId, item] of Object.entries(rawProgress)) {
          nextMap[qId] = {
            questionId: item.questionId ?? qId,
            mastery: item.mastery ?? 0,
            attempts: item.attempts ?? 1,
            correctCount: item.correctCount ?? 0,
            streak: item.streak ?? 0,
            inKillPool: item.inKillPool ?? false,
            lastAnsweredAt: item.lastAnsweredAt ?? now,
            nextReviewAt: item.nextReviewAt ?? now,
            notes: item.notes ?? [],
            ...(item.killedAt !== undefined ? { killedAt: item.killedAt } : {}),
            ...(item.userAnswer !== undefined ? { userAnswer: item.userAnswer } : {}),
          };
        }
        base.progressMap = nextMap;
      }

      if (incoming.combo !== undefined) {
        base.combo = incoming.combo;
        base.bestCombo = Math.max(Number(base.bestCombo ?? 0), incoming.bestCombo ?? incoming.combo);
      }

      if (incoming.savedCheatTips) {
        base.savedCheatTips = incoming.savedCheatTips.map((tip, idx) => ({
          questionId: tip.questionId ?? `seed_tip_${idx}`,
          subject: tip.subject ?? 'math',
          moduleId: tip.moduleId ?? 'math_limit',
          moduleName: tip.moduleName ?? '函数、极限与连续',
          cheatTip: tip.cheatTip ?? tip.tip ?? '',
          savedAt: tip.savedAt ?? now,
        }));
      }

      if (incoming.vocabBook) {
        base.vocabBook = incoming.vocabBook.map((v, idx) => ({
          id: v.id ?? `vocab_${idx}_${v.word}`,
          word: v.word,
          meaning: v.meaning ?? '',
          exampleSentence: v.exampleSentence ?? v.sentence ?? '',
          sourceQuestionId: v.sourceQuestionId ?? 'eng_2025_q01',
          year: v.year ?? 2025,
          addedAt: v.addedAt ?? now,
          reviewCount: v.reviewCount ?? 0,
          mastered: v.mastered ?? false,
        }));
      }

      if (incoming.mockHistory) {
        base.mockHistory = incoming.mockHistory;
      }

      if (incoming.settings) {
        base.settings = {
          ...((base.settings as Record<string, unknown>) ?? {}),
          ...incoming.settings,
        };
      }

      base.version = 1;
      window.localStorage.setItem(key, JSON.stringify(base));
    },
    { key: STORAGE_KEY, incoming: patch },
  );

  await page.reload();
  await expect(loc.subjectMath).toBeVisible();
  if (patch.activeSubject) {
    await switchSubject(page, patch.activeSubject);
  }
}

export async function switchSubject(page: Page, subject: SubjectKey): Promise<void> {
  const loc = createLocators(page);
  const target = subject === 'math' ? loc.subjectMath : loc.subjectEng;
  await target.click();
}

export async function goToMode(page: Page, mode: ModeKey, useTap = false): Promise<void> {
  const loc = createLocators(page);
  const map: Record<ModeKey, Locator> = {
    dashboard: loc.modeDashboard,
    smart: loc.modeSmart,
    blast: loc.modeBlast,
    mock: loc.modeMock,
    kill: loc.modeKill,
  };
  if (useTap) {
    await map[mode].tap();
  } else {
    await map[mode].click();
  }
}

export async function openBlastModule(
  page: Page,
  subject: SubjectKey,
  moduleNamePattern: RegExp,
  options?: { year?: number; subTag?: string; allowMissingYear?: boolean; useTap?: boolean },
): Promise<void> {
  await switchSubject(page, subject);
  await goToMode(page, 'blast', options?.useTap);

  const moduleTrigger = page
    .getByRole('button', { name: moduleNamePattern })
    .or(page.getByRole('option', { name: moduleNamePattern }))
    .or(page.getByText(moduleNamePattern))
    .first();
  if (await moduleTrigger.isVisible().catch(() => false)) {
    if (options?.useTap) {
      await moduleTrigger.tap();
    } else {
      await moduleTrigger.click();
    }
  }

  const moduleSelect = page.locator('select[aria-label*="板块"], select[name*="module"]').first();
  if (await moduleSelect.isVisible().catch(() => false)) {
    const matchingOption = await moduleSelect.locator('option').evaluateAll((opts, pat) => {
      const rx = new RegExp(pat);
      const found = opts.find((o) => rx.test(o.textContent ?? ''));
      return found ? (found as HTMLOptionElement).value : null;
    }, moduleNamePattern.source);
    if (matchingOption) {
      await moduleSelect.selectOption(matchingOption);
    }
  }

  if (options?.year !== undefined) {
    const yearStr = String(options.year);
    const yearSelect = page.locator('select[aria-label*="年份"], select[name*="year"]').first();
    const yearBtn = page.getByRole('button', { name: new RegExp(yearStr) }).first();
    if (await yearSelect.isVisible().catch(() => false)) {
      const matchingYearValue = await yearSelect.locator('option').evaluateAll((opts, y) => {
        const found = opts.find(
          (o) => (o as HTMLOptionElement).value === y || (o.textContent ?? '').includes(y),
        );
        return found ? (found as HTMLOptionElement).value : null;
      }, yearStr);
      if (matchingYearValue !== null) {
        await yearSelect.selectOption(matchingYearValue);
      } else if (!options.allowMissingYear) {
        expect(matchingYearValue, `Year ${yearStr} option missing from blast year selector`).not.toBeNull();
      }
    } else if (await yearBtn.isVisible().catch(() => false)) {
      if (options?.useTap) {
        await yearBtn.tap();
      } else {
        await yearBtn.click();
      }
    } else if (!options.allowMissingYear) {
      await expect(yearSelect.or(yearBtn).first()).toBeVisible();
    }
  }

  if (options?.subTag) {
    const subTagBtn = page.getByRole('button', { name: new RegExp(options.subTag) }).first();
    const subTagSelect = page.locator('select[aria-label*="考点"], select[name*="subTag"]').first();
    if (await subTagBtn.isVisible().catch(() => false)) {
      if (options?.useTap) {
        await subTagBtn.tap();
      } else {
        await subTagBtn.click();
      }
    } else {
      await expect(subTagSelect).toBeVisible();
      await subTagSelect.selectOption(options.subTag);
    }
  }

  // 3.17.1：专项默认加权随机洗牌；既有 e2e 用例依赖确定的年份首题，统一切回年份顺序（幂等）。
  const orderToggle = page.getByTestId('blast-order-toggle');
  if (await orderToggle.isVisible().catch(() => false)) {
    if ((await orderToggle.getAttribute('aria-pressed')) === 'true') {
      await orderToggle.click();
    }
  }
}

export async function openSubjectiveQuestion(
  page: Page,
  subject: SubjectKey,
  moduleNamePattern: RegExp,
  options?: { year?: number; maxSteps?: number },
): Promise<void> {
  await openBlastModule(page, subject, moduleNamePattern, { year: options?.year });
  const revealBtn = page.getByRole('button', { name: /翻开解析|参考范文/ }).first();
  const objectiveOption = page.locator('button').filter({ hasText: /^\s*A[\.\s、]/ }).first();
  await expect(revealBtn.or(objectiveOption).first()).toBeVisible();

  const maxSteps = options?.maxSteps ?? 10;
  for (let step = 0; step < maxSteps; step += 1) {
    if (await revealBtn.isVisible().catch(() => false)) {
      return;
    }
    const moved = await clickNextQuestion(page);
    if (!moved) break;
  }
  await expect(revealBtn).toBeVisible();
}

export async function openBankedClozeQuestion(
  page: Page,
  year = 2025,
  options?: { maxSteps?: number; useTap?: boolean },
): Promise<void> {
  await openBlastModule(page, 'eng', /翻译选择与十选五|十选五|快速提分/, {
    year,
    useTap: options?.useTap,
  });
  const candJ = page.getByRole('button', { name: /^\s*J[\.\s]/ }).first();
  const slot51 = page.getByRole('button', { name: /51/ }).first();
  const optionA = page.getByRole('button', { name: /^\s*A[\.\s、]/ }).first();
  await expect(candJ.or(optionA).first()).toBeVisible();

  const maxSteps = options?.maxSteps ?? 10;
  for (let step = 0; step < maxSteps; step += 1) {
    const hasJ = await candJ.isVisible().catch(() => false);
    const has51 = await slot51.isVisible().catch(() => false);
    if (hasJ && has51) {
      return;
    }
    const moved = await clickNextQuestion(page, options?.useTap);
    if (!moved) break;
  }
  await expect(candJ).toBeVisible();
  await expect(slot51).toBeVisible();
}

export async function openMockExam(
  page: Page,
  subject: SubjectKey,
  year: number,
): Promise<void> {
  await switchSubject(page, subject);
  await goToMode(page, 'mock');

  const yearStr = String(year);
  const yearSelect = page.locator('select[aria-label*="年份"], select[name*="year"]').first();
  if (await yearSelect.isVisible().catch(() => false)) {
    await yearSelect.selectOption(yearStr);
  } else {
    const yearCardOrBtn = page.getByRole('button', { name: new RegExp(yearStr) }).first();
    await yearCardOrBtn.click();
  }

  const startBtn = page.getByRole('button', { name: /开始模考|进入考场|开始整卷/ }).first();
  if (await startBtn.isVisible().catch(() => false)) {
    await startBtn.click();
  }
}

export async function goToMockQuestion(
  page: Page,
  qNum: number,
  currentIndex = 1,
): Promise<void> {
  const paletteBtn = page.getByRole('button', { name: new RegExp(`^\\s*${qNum}\\s*$`) }).first();
  if (await paletteBtn.isVisible().catch(() => false)) {
    await paletteBtn.click();
    return;
  }

  const steps = qNum - currentIndex;
  expect(steps, `Cannot navigate backward without palette button (${currentIndex} -> ${qNum})`).toBeGreaterThanOrEqual(0);
  for (let i = 0; i < steps; i += 1) {
    const moved = await clickNextQuestion(page);
    expect(moved, `Failed to advance to mock question ${qNum} at step ${i + 1}`).toBe(true);
  }
}

export async function blurActiveElement(page: Page): Promise<void> {
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  });
}

export async function getPrimaryContentText(page: Page): Promise<string> {
  const mainArea = page.locator('main, [role="main"]').first();
  if (await mainArea.isVisible().catch(() => false)) {
    return mainArea.innerText();
  }
  return page.locator('body').innerText();
}

export async function getReadingPassageLocator(page: Page): Promise<Locator> {
  const byTestId = page.getByTestId('reading-passage-pane').first();
  if (await byTestId.isVisible().catch(() => false)) {
    return byTestId;
  }
  const byDataPane = page.locator('[data-pane="passage"]').first();
  if (await byDataPane.isVisible().catch(() => false)) {
    return byDataPane;
  }
  const fallback = page
    .locator('article, section, [role="region"], div')
    .filter({ hasText: /artificial intelligence/i })
    .filter({ hasText: /potential/i })
    .last();
  return byTestId.or(byDataPane).or(fallback).first();
}

export async function captureReadingPassageWord(
  page: Page,
  preferredWord?: string,
): Promise<string> {
  const passagePane = await getReadingPassageLocator(page);
  await expect(passagePane).toBeVisible();
  await passagePane.scrollIntoViewIfNeeded();

  const target = await passagePane.evaluate((el, preferred) => {
    const collectEligibleTextNodes = (): Text[] => {
      const paragraphs = Array.from(el.querySelectorAll('p'));
      const roots: Element[] = paragraphs.length > 0 ? paragraphs : [el];
      const nodes: Text[] = [];
      for (const root of roots) {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let node = walker.nextNode();
        while (node) {
          const parentEl = node.parentElement;
          if (!parentEl || !parentEl.closest('h1, h2, h3, h4, h5, h6, button')) {
            nodes.push(node as Text);
          }
          node = walker.nextNode();
        }
      }
      return nodes;
    };

    const findMatch = (rx: RegExp): { word: string; cx: number; cy: number } | null => {
      for (const textNode of collectEligibleTextNodes()) {
        const content = textNode.textContent ?? '';
        const match = content.match(rx);
        if (match && match.index !== undefined) {
          const range = document.createRange();
          range.setStart(textNode, match.index);
          range.setEnd(textNode, match.index + match[1].length);
          const rect = range.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            return {
              word: match[1],
              cx: rect.left + rect.width / 2,
              cy: rect.top + rect.height / 2,
            };
          }
        }
      }
      return null;
    };

    if (preferred) {
      return findMatch(new RegExp(`\\b(${preferred})\\b`, 'i'));
    }
    return (
      findMatch(/\b(development|technologies|potential|companionship)\b/i) ??
      findMatch(/\b([A-Za-z]{5,})\b/)
    );
  }, preferredWord ?? null);

  expect(target, 'Expected a visible >=5-letter English word in the reading passage').not.toBeNull();
  if (!target) return '';

  await page.mouse.dblclick(target.cx, target.cy);

  const selectedText = await page.evaluate(() => (window.getSelection()?.toString() ?? '').trim());
  if (!selectedText) {
    await passagePane.evaluate(
      (el, payload) => {
        const paragraphs = Array.from(el.querySelectorAll('p'));
        const roots: Element[] = paragraphs.length > 0 ? paragraphs : [el];
        const rx = new RegExp(`\\b(${payload.word})\\b`, 'i');
        for (const root of roots) {
          const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
          let textNode = walker.nextNode();
          while (textNode) {
            const parentEl = textNode.parentElement;
            if (!parentEl || !parentEl.closest('h1, h2, h3, h4, h5, h6, button')) {
              const match = (textNode.textContent ?? '').match(rx);
              if (match && match.index !== undefined) {
                const range = document.createRange();
                range.setStart(textNode, match.index);
                range.setEnd(textNode, match.index + match[1].length);
                const sel = window.getSelection();
                sel?.removeAllRanges();
                sel?.addRange(range);
                const dispatchTarget = textNode.parentElement ?? el;
                dispatchTarget.dispatchEvent(
                  new MouseEvent('mouseup', { bubbles: true, clientX: payload.cx, clientY: payload.cy }),
                );
                dispatchTarget.dispatchEvent(
                  new MouseEvent('dblclick', { bubbles: true, clientX: payload.cx, clientY: payload.cy }),
                );
                return;
              }
            }
            textNode = walker.nextNode();
          }
        }
      },
      target,
    );
  }

  const addVocabBtn = page
    .getByRole('button', { name: /加入生词本|收藏生词|加入|确认添加/ })
    .first();
  await addVocabBtn
    .waitFor({ state: 'visible', timeout: 1000 })
    .then(async () => {
      await addVocabBtn.click();
    })
    .catch(() => {
      // Auto-captured on dblclick/mouseup without intermediate confirm popup
    });

  return target.word;
}

export async function assertKatexHealthy(page: Page, scope?: Locator): Promise<void> {
  const root = scope ?? page.locator('body');
  await expect
    .poll(async () => root.locator('.katex').count(), {
      message: 'Expected at least one rendered .katex element',
    })
    .toBeGreaterThan(0);

  const errorCount = await root.locator('.katex-error').count();
  expect(errorCount, 'Expected zero .katex-error DOM nodes').toBe(0);
}

export async function drawPointerStroke(page: Page, canvas: Locator): Promise<void> {
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box, 'Draft pad canvas must have a visible bounding box').not.toBeNull();
  if (!box) return;

  const startX = box.x + Math.max(16, box.width * 0.2);
  const startY = box.y + Math.max(16, box.height * 0.3);
  const endX = box.x + Math.min(box.width - 16, box.width * 0.75);
  const endY = box.y + Math.min(box.height - 16, box.height * 0.7);

  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(endX, endY, { steps: 12 });
  await page.mouse.up();
}

export async function countCanvasInkPixels(canvas: Locator): Promise<number> {
  return canvas.evaluate((node) => {
    const el = node as HTMLCanvasElement;
    const ctx = el.getContext('2d');
    if (!ctx || el.width === 0 || el.height === 0) return 0;
    const data = ctx.getImageData(0, 0, el.width, el.height).data;
    let nonEmpty = 0;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 0) {
        nonEmpty += 1;
      }
    }
    return nonEmpty;
  });
}

export async function uploadJsonContent(
  input: Locator,
  filename: string,
  rawContent: string,
): Promise<void> {
  const maybeBuffer = (
    globalThis as unknown as {
      Buffer?: { from(input: string, encoding: string): unknown };
    }
  ).Buffer;

  if (maybeBuffer) {
    await input.setInputFiles({
      name: filename,
      mimeType: 'application/json',
      buffer: maybeBuffer.from(rawContent, 'utf-8') as never,
    });
    return;
  }

  await input.evaluate(
    (node, payload) => {
      const target = node as HTMLInputElement;
      const dt = new DataTransfer();
      dt.items.add(new File([payload.rawContent], payload.filename, { type: 'application/json' }));
      target.files = dt.files;
      target.dispatchEvent(new Event('change', { bubbles: true }));
    },
    { filename, rawContent },
  );
}

export async function parseNumericScore(locator: Locator): Promise<number> {
  const raw = (await locator.innerText()).trim();
  const match = raw.match(/\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : 0;
}

export async function answerMath2025LimitQuestionRight(page: Page): Promise<void> {
  const stemText = await getPrimaryContentText(page);
  if (/奇函数/.test(stemText)) {
    await page.keyboard.press('4');
    return;
  }
  if (/arcsin/i.test(stemText)) {
    await page.keyboard.press('1');
    return;
  }
  if (/高阶无穷小/.test(stemText)) {
    await page.keyboard.press('3');
    return;
  }
  if (/可去间断点/.test(stemText)) {
    await page.keyboard.press('3');
    return;
  }
  if (/2\s*[−-]\s*x|sin\s*x|cos\s*x/i.test(stemText)) {
    await page.keyboard.press('4');
    return;
  }
  await page.keyboard.press('4');
}

export async function clickNextQuestion(page: Page, useTap = false): Promise<boolean> {
  const nextBtn = page
    .getByRole('button', { name: /下一题|继续下一题|Next/ })
    .first();
  if ((await nextBtn.isVisible().catch(() => false)) && (await nextBtn.isEnabled().catch(() => true))) {
    if (useTap) {
      await nextBtn.tap();
    } else {
      await nextBtn.click();
    }
    return true;
  }
  return false;
}
