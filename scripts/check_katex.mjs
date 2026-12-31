import katex from 'katex';

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  input += chunk;
});
process.stdin.on('end', () => {
  const payload = JSON.parse(input || '[]');
  const mathSegRe = /(\$\$[\s\S]*?\$\$|\$(?:\\.|[^$\\])+\$)/g;
  const errors = [];

  for (const item of payload) {
    const id = item.id ?? 'unknown';
    for (const field of ['analysis', 'cheatTip']) {
      const text = item[field] ?? '';
      const cleaned = text.replace(/\\\$/g, '');
      const dd = cleaned.match(/\$\$/g) ?? [];
      if (dd.length % 2 !== 0) {
        errors.push({ id, field, error: 'Unbalanced $$ delimiter' });
        continue;
      }
      const noDd = cleaned.replace(/\$\$[\s\S]*?\$\$/g, '');
      const d = noDd.match(/\$/g) ?? [];
      if (d.length % 2 !== 0) {
        errors.push({ id, field, error: 'Unbalanced $ delimiter' });
        continue;
      }

      if (field === 'analysis') {
        const matches = text.match(mathSegRe) ?? [];
        for (const seg of matches) {
          const displayMode = seg.startsWith('$$') && seg.endsWith('$$');
          const inner = displayMode ? seg.slice(2, -2) : seg.slice(1, -1);
          try {
            katex.renderToString(inner, {
              displayMode,
              strict: false,
              throwOnError: true,
            });
          } catch (err) {
            errors.push({
              id,
              field,
              seg,
              error: err instanceof Error ? err.message : String(err),
            });
            break;
          }
        }
      }
    }
  }

  process.stdout.write(JSON.stringify(errors));
});
