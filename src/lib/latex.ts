export interface MathSegment {
  type: 'text' | 'inline' | 'display';
  content: string;
}

const UNICODE_TO_LATEX: Record<string, string> = {
  '∑': '\\sum',
  '∬': '\\iint',
  '∮': '\\oint',
  '∂': '\\partial',
  '∼': '\\sim',
  '⋯': '\\cdots',
  '…': '\\ldots',
  '×': '\\times',
  '∘': '\\circ',
  '∪': '\\cup',
  '⊂': '\\subset',
  '≈': '\\approx',
  '∇': '\\nabla',
  '∖': '\\setminus',
  '↦': '\\mapsto',
  '≡': '\\equiv',
  '∗': '\\ast',
  'ξ': '\\xi',
  'φ': '\\varphi',
  'σ': '\\sigma',
  'γ': '\\gamma',
  'Π': '\\Pi',
  '∞': '\\infty',
  '∫': '\\int',
  'π': '\\pi',
  'α': '\\alpha',
  'β': '\\beta',
  'θ': '\\theta',
  'λ': '\\lambda',
  'μ': '\\mu',
  'Δ': '\\Delta',
  '≤': '\\le',
  '≥': '\\ge',
  '≠': '\\ne',
  '±': '\\pm',
  '·': '\\cdot',
  '÷': '\\div',
  '→': '\\to',
  '⇒': '\\Rightarrow',
  '⇔': '\\Leftrightarrow',
  '∈': '\\in',
  '∉': '\\notin',
  '∅': '\\emptyset',
  '∀': '\\forall',
  '∃': '\\exists',
};

const MATH_SEGMENT_PATTERN = String.raw`(?<!\\)(\$\$[\s\S]+?\$\$|(?<!\$)\$(?!\$)(?:\\.|[^$\\])+\$)`;

export function normalizeMathExpr(expr: string): string {
  if (!expr) return expr;

  const replacedFuncs = expr
    .replace(/\\sgn(?![a-zA-Z])/g, '\\operatorname{sgn}')
    .replace(/\\arccot(?![a-zA-Z])/g, '\\operatorname{arccot}');

  let out = '';
  for (let i = 0; i < replacedFuncs.length; i++) {
    const ch = replacedFuncs[i];
    const cmd = UNICODE_TO_LATEX[ch];
    if (cmd !== undefined) {
      out += cmd;
      const next = replacedFuncs[i + 1];
      if (next !== undefined && /[a-zA-Z]/.test(next)) {
        out += ' ';
      }
    } else {
      out += ch;
    }
  }
  return out;
}

// Accept common model delimiters plus a single unwrapped expression pasted
// into a note. Leave natural language and dollar prices alone.
export function normalizeDelimiters(text:string):string {
  // Users also paste full aligned / cases environments without dollar signs.
  if (/^\s*\\begin\{(aligned|cases|matrix|pmatrix|bmatrix|array|gathered)\}[\s\S]*\\end\{\1\}\s*$/.test(text))return '$$'+text.trim()+'$$'
  const expanded = text
    .replace(/(?<!\\)\\\[([\s\S]+?)\\\]/g,(_,m)=>'$$'+m+'$$')
    .replace(/(?<!\\)\\\(([\s\S]+?)\\\)/g,(_,m)=>'$'+m+'$')
  return expanded.split(/(\$\$[\s\S]+?\$\$|\$[^\n$]+\$)/g).map((piece,i)=>{
    if(i%2 || !piece.includes('\\'))return piece
    return piece.replace(/[a-zA-Z0-9+\-*/=^_ {}().,|:]*\\(?:d?frac|sqrt|partial|i{1,3}nt|lim|sum|sin|cos|ln|pi|theta|alpha|beta|infty|vec|begin|left)(?![A-Za-z])[^$\n\u3400-\u9fff，。；？！「」：、]+|\\(?:pi|theta|alpha|beta|infty)\b/g,
      raw=>raw.replace(raw.trim(),()=>'$'+raw.trim()+'$'))
  }).join('')
}
export function bareFormula(raw:string){
  const s=raw.trim()
  if(s.startsWith('$$')&&s.endsWith('$$'))return s.slice(2,-2).trim()
  if(s.startsWith('$')&&s.endsWith('$'))return s.slice(1,-1).trim()
  if(s.startsWith('\\(')&&s.endsWith('\\)') || s.startsWith('\\[')&&s.endsWith('\\]'))return s.slice(2,-2).trim()
  return s
}

export function normalizeLatex(text: string): string {
  if (!text) return text;
  // Fix 2023 quirk where `= （ ）$` closed $ after the blank parentheses.
  const fixedQuirk = normalizeDelimiters(text).replace(/=\s*（\s*）\$/g, '$=（ ）');
  const re = new RegExp(MATH_SEGMENT_PATTERN, 'g');

  return fixedQuirk.replace(re, (segment: string) => {
    if (segment.startsWith('$$') && segment.endsWith('$$')) {
      const inner = segment.slice(2, -2);
      return `$$${normalizeMathExpr(inner)}$$`;
    }
    const inner = segment.slice(1, -1);
    return `$${normalizeMathExpr(inner)}$`;
  });
}

export function splitMathSegments(text: string, isMath: boolean = true): MathSegment[] {
  if (!text) return [];
  if (!isMath) {
    return [{ type: 'text', content: text }];
  }

  const normalized = normalizeLatex(text);
  const re = new RegExp(MATH_SEGMENT_PATTERN, 'g');
  const segments: MathSegment[] = [];
  let cursor = 0;

  for (const match of normalized.matchAll(re)) {
    const idx = match.index ?? 0;
    if (idx > cursor) {
      segments.push({ type: 'text', content: normalized.slice(cursor, idx) });
    }
    const rawSeg = match[0];
    if (rawSeg.startsWith('$$') && rawSeg.endsWith('$$')) {
      const content = rawSeg.slice(2, -2);
      if (content.length > 0) {
        segments.push({ type: 'display', content });
      }
    } else {
      const content = rawSeg.slice(1, -1);
      if (content.length > 0) {
        segments.push({ type: 'inline', content });
      }
    }
    cursor = idx + rawSeg.length;
  }

  if (cursor < normalized.length) {
    segments.push({ type: 'text', content: normalized.slice(cursor) });
  }

  return segments;
}

export function readableAnswer(raw:string){
  if(raw==='__SELF__:mastered')return '自评全对'
  if(raw==='__SELF__:half')return '自评半分'
  if(raw==='__SELF__:forgot')return '自评零分'
  return raw
}
