import {questionSource} from './questionSource'
import katex from 'katex';
import type { Subject } from '../types/question';
import type { CustomStudyNote, SavedCheatTip } from '../types/storage';
import {
  ALL_CHEATSHEETS,
  ERROR_CORR_TRICKS,
  type CheatsheetFormulaItem,
  type ErrorCorrTrickItem,
} from '../data/cheatsheets';
import { bareFormula, splitMathSegments } from './latex';
import { localDateStr } from './localDate';

export interface QuestionNoteDigest {
  questionId: string;
  subject: Subject;
  year: number;
  number: number;
  moduleName: string;
  stemSnippet: string;
  notes: string[];
}

export interface PinnedBuiltInItem {
  pinKey: string;
  subject: Subject;
  moduleId: string;
  moduleName: string;
  item?: CheatsheetFormulaItem;
  errorTrick?: ErrorCorrTrickItem;
}

export function makeFormulaPinKey(moduleId: string, title: string): string {
  return `${moduleId}::${title}`;
}

export function makeErrorTrickPinKey(subTag: string): string {
  return `eng_error_trick::${subTag}`;
}

export function resolvePinnedBuiltInItems(
  pinnedFormulaIds: readonly string[],
  subjectFilter?: 'all' | Subject
): PinnedBuiltInItem[] {
  const pinSet = new Set(pinnedFormulaIds);
  const out: PinnedBuiltInItem[] = [];

  for (const sheet of ALL_CHEATSHEETS) {
    if (subjectFilter && subjectFilter !== 'all' && sheet.subject !== subjectFilter) {
      continue;
    }
    for (const item of sheet.items) {
      const pinKey = makeFormulaPinKey(sheet.moduleId, item.title);
      if (pinSet.has(pinKey)) {
        out.push({
          pinKey,
          subject: sheet.subject,
          moduleId: sheet.moduleId,
          moduleName: sheet.shortName,
          item,
        });
      }
    }
  }

  if (!subjectFilter || subjectFilter === 'all' || subjectFilter === 'eng') {
    for (const trick of ERROR_CORR_TRICKS) {
      const pinKey = makeErrorTrickPinKey(trick.subTag);
      if (pinSet.has(pinKey)) {
        out.push({
          pinKey,
          subject: 'eng',
          moduleId: 'eng_error',
          moduleName: '8大改错套路',
          errorTrick: trick,
        });
      }
    }
  }

  return out;
}

/**
 * Extracts a clean http(s) URL even when pasted inside a Douyin/Bilibili share snippet
 * like "8.46 05/12 ... https://v.douyin.com/xxx/ 复制此链接..."
 */
export function extractCleanUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/https?:\/\/[^\s\u4e00-\u9fa5"'<>]+/i);
  if (!match) return '';
  try {
    const parsed = new URL(match[0]);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.href;
  } catch {
    return '';
  }
}

/**
 * Compresses an uploaded/pasted screenshot into a compact JPEG data URL
 * so personal notes stay crisp (~45-95 KB) and work 100% offline in APK + JSON backup.
 */
export async function compressNoteImage(file: File): Promise<string> {
  if (file.size > 20 * 1024 * 1024) {
    throw new Error('图片超过 20 MB，请先裁剪后再上传。');
  }
  const src = await createImageBitmap(file);
  try {
    const maxDim = 960;
    const scale = Math.min(1, maxDim / Math.max(src.width, src.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(src.width * scale));
    canvas.height = Math.max(1, Math.round(src.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('当前环境不支持图片压缩。');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.76);
  } finally {
    src.close();
  }
}

export interface RedBookExportPayload {
  subjectFilter: 'all' | Subject;
  customNotes: readonly CustomStudyNote[];
  pinnedBuiltIns: readonly PinnedBuiltInItem[];
  questionNotes: readonly QuestionNoteDigest[];
  savedCheatTips: readonly SavedCheatTip[];
}

export function buildRedBookMarkdown(payload: RedBookExportPayload): string {
  const dateStr = localDateStr();
  const scopeLabel =
    payload.subjectFilter === 'math'
      ? '高等数学'
      : payload.subjectFilter === 'eng'
        ? '公共英语'
        : '高数 + 英语';

  const lines: string[] = [
    `# 知渡 · 我的河南专升本考前红宝书（${scopeLabel}）`,
    `> 导出日期：${dateStr} ｜ 自建卡片 ${payload.customNotes.length} · 置顶公式 ${payload.pinnedBuiltIns.length} · 错题便签 ${payload.questionNotes.length} · 收藏锦囊 ${payload.savedCheatTips.length}`,
    '',
  ];

  if (payload.customNotes.length > 0) {
    lines.push('## 一、我的自建大招与口诀卡片', '');
    for (const card of payload.customNotes) {
      lines.push(`### ${card.pinned ? '★ ' : ''}${card.title}（${card.moduleName}）`);
      if (card.latex) {
        lines.push('', '$$', card.latex, '$$');
      }
      if (card.mnemonic) {
        lines.push('', `> **巧记口诀**：${card.mnemonic}`);
      }
      if (card.note) {
        lines.push('', card.note);
      }
      if (card.sourceUrl) {
        lines.push('', `- 原视频/参考链接：${card.sourceUrl}`);
      }
      lines.push('');
    }
  }

  if (payload.pinnedBuiltIns.length > 0) {
    lines.push('## 二、我置顶的必背公式 / 图像 / 大招', '');
    for (const entry of payload.pinnedBuiltIns) {
      if (entry.item) {
        lines.push(`### ${entry.item.title}（${entry.moduleName}）`);
        if (entry.item.latex) {
          lines.push('', '$$', entry.item.latex, '$$');
        }
        if (entry.item.mnemonic) {
          lines.push('', `> ${entry.item.mnemonic}`);
        }
        if (entry.item.note) {
          lines.push('', entry.item.note);
        }
        lines.push('');
      } else if (entry.errorTrick) {
        lines.push(`### 短文改错 · ${entry.errorTrick.subTag}（${entry.errorTrick.frequencyHint}）`);
        lines.push('', entry.errorTrick.coreRule);
        for (const t of entry.errorTrick.traps) {
          lines.push(`- ${t}`);
        }
        lines.push(`- 真题例：\`${entry.errorTrick.exampleWrong}\` → **${entry.errorTrick.exampleRight}**`, '');
      }
    }
  }

  if (payload.questionNotes.length > 0) {
    lines.push('## 三、我的错题踩坑便签', '');
    for (const qn of payload.questionNotes) {
      const subLabel = qn.subject === 'math' ? '高数' : '英语';
      lines.push(`- **${questionSource(qn)}${subLabel} 第 ${qn.number} 题（${qn.moduleName}）**：${qn.notes.join(' ｜ ')}`);
      if (qn.stemSnippet) {
        lines.push(`  - 题干速览：${qn.stemSnippet}`);
      }
    }
    lines.push('');
  }

  if (payload.savedCheatTips.length > 0) {
    lines.push('## 四、刷题收藏的秒杀锦囊', '');
    for (const tip of payload.savedCheatTips) {
      lines.push(`- **${tip.moduleName}**：${tip.cheatTip}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderInlineMathHtml(text: string, isMath: boolean): string {
  const segments = splitMathSegments(text, isMath);
  return segments
    .map((seg) => {
      if (seg.type === 'text') return escapeHtml(seg.content);
      try {
        return katex.renderToString(seg.content, {
          displayMode: seg.type === 'display',
          strict: false,
          throwOnError: true,
        });
      } catch {
        return escapeHtml(seg.type === 'display' ? `$$${seg.content}$$` : `$${seg.content}$`);
      }
    })
    .join('');
}

function renderDisplayLatexHtml(latex: string): string {
  try {
    return katex.renderToString(bareFormula(latex), {
      displayMode: true,
      strict: false,
      throwOnError: true,
    });
  } catch {
    return `<code>${escapeHtml(latex)}</code>`;
  }
}

export function buildRedBookPrintHtml(payload: RedBookExportPayload): string {
  const dateStr = localDateStr();
  const katexStyleHref =
    typeof document !== 'undefined'
      ? Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'))
          .map((el) => el.href)
          .filter(Boolean)
      : [];

  const blocks: string[] = [];

  if (payload.customNotes.length > 0) {
    blocks.push('<h2>一、我的自建大招与口诀卡片</h2>');
    for (const card of payload.customNotes) {
      const isMath = card.subject === 'math';
      blocks.push(`<section class="card">
        <div class="meta">${card.pinned ? '★ 置顶 · ' : ''}${escapeHtml(card.moduleName)}</div>
        <h3>${renderInlineMathHtml(card.title, isMath)}</h3>
        ${card.imageDataUrl ? `<img class="board-img" src="${card.imageDataUrl}" alt="${escapeHtml(card.title)}" />` : ''}
        ${card.latex ? `<div class="math-box">${renderDisplayLatexHtml(card.latex)}</div>` : ''}
        ${card.mnemonic ? `<div class="mnemonic">${renderInlineMathHtml(card.mnemonic, isMath)}</div>` : ''}
        ${card.note ? `<p class="note">${renderInlineMathHtml(card.note, isMath)}</p>` : ''}
        ${card.sourceUrl ? `<div class="url">来源：${escapeHtml(card.sourceUrl)}</div>` : ''}
      </section>`);
    }
  }

  if (payload.pinnedBuiltIns.length > 0) {
    blocks.push('<h2>二、我置顶的必背公式与大招</h2>');
    for (const entry of payload.pinnedBuiltIns) {
      const isMath = entry.subject === 'math';
      if (entry.item) {
        blocks.push(`<section class="card">
          <div class="meta">${escapeHtml(entry.moduleName)}</div>
          <h3>${renderInlineMathHtml(entry.item.title, isMath)}</h3>
          ${entry.item.latex ? `<div class="math-box">${renderDisplayLatexHtml(entry.item.latex)}</div>` : ''}
          ${entry.item.mnemonic ? `<div class="mnemonic">${renderInlineMathHtml(entry.item.mnemonic, isMath)}</div>` : ''}
          <p class="note">${renderInlineMathHtml(entry.item.note, isMath)}</p>
        </section>`);
      } else if (entry.errorTrick) {
        blocks.push(`<section class="card">
          <div class="meta">短文改错 · ${escapeHtml(entry.errorTrick.frequencyHint)}</div>
          <h3>${escapeHtml(entry.errorTrick.subTag)}</h3>
          <p class="note">${escapeHtml(entry.errorTrick.coreRule)}</p>
          <p class="note"><strong>真题例：</strong>${escapeHtml(entry.errorTrick.exampleWrong)} → ${escapeHtml(entry.errorTrick.exampleRight)}</p>
        </section>`);
      }
    }
  }

  if (payload.questionNotes.length > 0) {
    blocks.push('<h2>三、我的错题踩坑便签</h2>');
    for (const qn of payload.questionNotes) {
      const isMath = qn.subject === 'math';
      blocks.push(`<section class="card compact">
        <div class="meta">${questionSource(qn)}${isMath ? '高数' : '英语'} 第 ${qn.number} 题 · ${escapeHtml(qn.moduleName)}</div>
        <div class="mnemonic">${qn.notes.map((n) => renderInlineMathHtml(n, isMath)).join('　｜　')}</div>
        ${qn.stemSnippet ? `<p class="note">${renderInlineMathHtml(qn.stemSnippet, isMath)}</p>` : ''}
      </section>`);
    }
  }

  if (payload.savedCheatTips.length > 0) {
    blocks.push('<h2>四、刷题收藏的秒杀锦囊</h2>');
    for (const tip of payload.savedCheatTips) {
      blocks.push(`<section class="card compact">
        <div class="meta">${escapeHtml(tip.moduleName)}</div>
        <p class="note">${renderInlineMathHtml(tip.cheatTip, tip.subject === 'math')}</p>
      </section>`);
    }
  }

  const linkTags = katexStyleHref
    .map((href) => `<link rel="stylesheet" href="${escapeHtml(href)}" />`)
    .join('\n');

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>知渡 · 河南专升本考前红宝书 (${dateStr})</title>
${linkTags}
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif; color: #181818; background: #fff; margin: 0; padding: 24px; max-width: 820px; margin-inline: auto; line-height: 1.65; }
  header { border-bottom: 1.5px solid #181818; padding-bottom: 12px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
  header h1 { font-size: 20px; margin: 0; }
  header span { font-size: 12px; color: #666; }
  h2 { font-size: 15px; margin: 22px 0 10px; padding-bottom: 4px; border-bottom: 1px solid #e5e5e5; }
  .card { break-inside: avoid; padding: 12px 0; border-bottom: 1px solid #eee; }
  .card.compact { padding: 9px 0; }
  .meta { font-size: 11px; color: #666; margin-bottom: 4px; }
  h3 { font-size: 14.5px; margin: 0 0 8px; }
  .math-box { background: #f6f6f6; border-radius: 10px; padding: 10px 14px; margin: 8px 0; overflow-x: auto; }
  .mnemonic { border-left: 2.5px solid #0d7a5f; padding-left: 10px; margin: 8px 0; font-size: 13px; color: #181818; }
  .note { font-size: 12.5px; color: #444; margin: 6px 0 0; }
  .url { font-size: 11px; color: #666; margin-top: 6px; word-break: break-all; }
  .board-img { max-width: 100%; max-height: 260px; object-fit: contain; border-radius: 10px; border: 1px solid #e5e5e5; margin: 8px 0; display: block; }
  .toolbar { position: sticky; top: 0; background: #fff; padding: 10px 0 14px; display: flex; gap: 10px; border-bottom: 1px solid #eee; margin-bottom: 16px; }
  .toolbar button { border: 0; border-radius: 99px; padding: 8px 18px; font-size: 13px; font-weight: 600; cursor: pointer; background: #181818; color: #fff; }
  @media print { .toolbar { display: none !important; } body { padding: 0; } }
</style>
</head>
<body>
  <div class="toolbar">
    <button onclick="window.print()">打印 / 另存为 PDF</button>
  </div>
  <header>
    <h1>知渡 · 我的河南专升本考前红宝书</h1>
    <span>导出日期 ${dateStr}</span>
  </header>
  ${blocks.join('\n') || '<p>还没有收藏或自建笔记，先去添加几张大招卡片吧！</p>'}
</body>
</html>`;
}

export function triggerTextDownload(filename: string, content: string, mime = 'text/markdown;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function openRedBookPrintSheet(payload: RedBookExportPayload): boolean {
  const html = buildRedBookPrintHtml(payload);
  const win = window.open('', '_blank');
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
    return true;
  }
  // Fallback in mobile WebView where window.open may be blocked: download standalone printable HTML file
  triggerTextDownload(
    `知渡-考前红宝书-${localDateStr()}.html`,
    html,
    'text/html;charset=utf-8'
  );
  return false;
}
