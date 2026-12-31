type ImportedWord = {
  word: string;
  meaning: string;
  exampleSentence: string;
  sourceQuestionId: string;
  year: number;
};
const allowed = new Set(['known', 'shaky', 'unknown', 'unrated']);
export function parseWordpackImport(raw: string): ImportedWord[] {
  if (raw.length > 1_000_000) throw new Error('这个收藏文件太大。');
  let data: unknown;
  try { data = JSON.parse(raw.replace(/^\uFEFF/, '')); }
  catch { throw new Error('这不是有效的收藏 JSON 文件。'); }
  if (!data || typeof data !== 'object' || !('format' in data) || data.format !== 'zhidu-wordpack-v1' ||
      !('terms' in data) || !Array.isArray(data.terms) || data.terms.length > 1000) {
    throw new Error('请选择拆包练词导出的「知渡生词本-收藏.json」。');
  }
  const words: ImportedWord[] = [];
  const seen = new Set<string>();
  for (const item of data.terms) {
    if (!item || typeof item !== 'object' || typeof item.word !== 'string' || typeof item.meaning !== 'string' ||
        typeof item.collocation !== 'string' || typeof item.familiarity !== 'string' || !allowed.has(item.familiarity)) {
      throw new Error('收藏文件有词条缺少必要字段。没有导入任何词。');
    }
    const word = item.word.trim(), meaning = item.meaning.trim(), collocation = item.collocation.trim();
    if (!/^[a-z][a-z '’-]{0,69}$/i.test(word) || !meaning || meaning.length > 600 || collocation.length > 500) {
      throw new Error('收藏文件含无效词条。没有导入任何词。');
    }
    const key = word.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const status: Record<string, string> = {known:'认识',shaky:'不熟',unknown:'不认识',unrated:'未标记'};
    words.push({
      word, meaning: meaning+'｜导入时：'+status[item.familiarity],
      exampleSentence: collocation ? '常用搭配：'+collocation : '',
      sourceQuestionId:'wordpack', year:new Date().getFullYear(),
    });
  }
  return words;
}
