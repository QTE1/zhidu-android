import type { Question } from '../types/question';

const SYMBOLS: Array<[RegExp, string]> = [
  [/\\iint/g, '∬'], [/\\iiint/g, '∭'], [/\\int/g, '∫'], [/\\oint/g, '∮'],
  [/\\sum/g, '∑'], [/\\prod/g, '∏'], [/\\lim/g, 'lim'], [/\\infty/g, '∞'],
  [/\\le(?![a-zA-Z])/g, '≤'], [/\\ge(?![a-zA-Z])/g, '≥'], [/\\ne(?![a-zA-Z])/g, '≠'],
  [/\\approx/g, '≈'], [/\\equiv/g, '≡'], [/\\pm/g, '±'], [/\\mp/g, '∓'],
  [/\\times/g, '×'], [/\\div/g, '÷'], [/\\cdot/g, '·'], [/\\cdots/g, '…'],
  [/\\partial/g, '∂'], [/\\nabla/g, '∇'], [/\\in(?![a-zA-Z])/g, '∈'],
  [/\\subset/g, '⊂'], [/\\cup/g, '∪'], [/\\cap/g, '∩'], [/\\forall/g, '∀'], [/\\exists/g, '∃'],
  [/\\alpha/g, 'α'], [/\\beta/g, 'β'], [/\\gamma/g, 'γ'], [/\\delta/g, 'δ'],
  [/\\theta/g, 'θ'], [/\\lambda/g, 'λ'], [/\\mu/g, 'μ'], [/\\pi/g, 'π'],
  [/\\sigma/g, 'σ'], [/\\varphi/g, 'φ'], [/\\phi/g, 'φ'], [/\\omega/g, 'ω'],
  [/\\sin/g, 'sin'], [/\\cos/g, 'cos'], [/\\tan/g, 'tan'], [/\\ln/g, 'ln'], [/\\log/g, 'log'],
  [/\\mathrm\{([^}]*)\}/g, '$1'], [/\\text\{([^}]*)\}/g, '$1'], [/\\mathbf\{([^}]*)\}/g, '$1'],
  [/\\left/g, ''], [/\\right/g, ''], [/\\,/g, ' '], [/\\;/g, ' '], [/\\!/g, ''], [/\\quad/g, '  '],
  [/\\qquad/g, '    '], [/\\displaystyle/g, ''], [/\\mathrm/g, ''],
];

/** 打印版不渲染公式，去掉 TeX 标记并换成可读符号。 */
export function texToText(input: string): string {
  let out = input ?? '';
  out = out.replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)');
  out = out.replace(/\\sqrt\{([^{}]*)\}/g, '√($1)');
  out = out.replace(/\\sqrt\[([^\]]*)\]\{([^{}]*)\}/g, '$1次根号($2)');
  for (const [pattern, replacement] of SYMBOLS) out = out.replace(pattern, replacement);
  out = out.replace(/\^\{([^{}]*)\}/g, '^($1)').replace(/_\{([^{}]*)\}/g, '_$1');
  out = out.replace(/[{}]/g, '').replace(/\$/g, '');
  return out.replace(/[ \t]+/g, ' ').trim();
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildPrintablePaper(
  subject: 'math' | 'eng',
  year: number,
  questions: Question[],
  minutes: number,
  maxScore: number
): string {
  const name = subject === 'math' ? '高等数学' : '公共英语';
  const seenPassages = new Set<string>();
  const blocks = questions
    .map((q) => {
      const parts: string[] = [];
      if (q.passage && !seenPassages.has(q.passage)) {
        seenPassages.add(q.passage);
        parts.push(`<div class="passage">${escapeHtml(texToText(q.passage))}</div>`);
      }
      parts.push(`<div class="q"><b>${q.number}.</b> ${escapeHtml(texToText(q.stem || ''))}</div>`);
      if (q.options?.length) {
        parts.push(
          `<div class="opt">${q.options.map((o) => escapeHtml(texToText(o))).join('　')}</div>`
        );
      }
      const subjective = !q.options?.length;
      const lines = subjective ? 5 : 1;
      for (let i = 0; i < lines; i += 1) parts.push('<div class="ans"></div>');
      return parts.join('\n');
    })
    .join('\n');

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>河南专升本 ${year} 年 ${name}（打印版）</title>
<style>
@page { margin: 18mm; }
body { font-family: "SimSun", "Songti SC", serif; font-size: 12pt; line-height: 1.7; color: #000; }
h1 { font-size: 16pt; text-align: center; margin: 0 0 6px; }
.meta { text-align: center; color: #333; margin-bottom: 14px; }
.passage { white-space: pre-wrap; border: 1px solid #999; padding: 8px 10px; margin: 10px 0; }
.q { margin: 12px 0 4px; page-break-inside: avoid; }
.opt { margin-left: 1.6em; }
.ans { margin: 6px 0 0 1.6em; border-bottom: 1px solid #999; height: 1.9em; }
.tip { margin-top: 18px; color: #444; font-size: 10.5pt; border-top: 1px dashed #999; padding-top: 8px; }
</style>
</head>
<body>
<h1>河南专升本 · ${year} 年 · ${name}（打印版）</h1>
<div class="meta">共 ${questions.length} 题　·　满分 ${maxScore} 分　·　限时 ${minutes} 分钟　·　姓名 ____________</div>
${blocks}
<div class="tip">做完可拍照上传到「问老师」用读图模型批改主观题，或在 App 的整卷模考里自己评分。</div>
</body>
</html>`;
}
