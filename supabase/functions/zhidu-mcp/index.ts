// 知渡（河南专升本刷题 App）只读 MCP 服务器
// Supabase Edge Function · Streamable HTTP（无状态，JSON-RPC 2.0）
// 鉴权：Authorization: Bearer <ZHIDU_MCP_TOKEN>
// 只读：仅读取 zhidu_saves 中 ZHIDU_OWNER_USER_ID 用户的最新一条云存档；无任何写工具。
// 环境变量：SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 由平台自动注入；
//           ZHIDU_MCP_TOKEN（只读令牌，≥32 位随机串）、ZHIDU_OWNER_USER_ID（唯一可读用户）。

const SERVER_NAME = 'zhidu-mcp';
const SERVER_VERSION = '1.2.0';
const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const DEFAULT_PROTOCOL = '2025-03-26';
const EXAM_DEFAULT = '2027-03-20';
const MAX_TEXT = 1500;
const MAX_TEXT_LONG = 8000; // v1.2.0 新增记录类工具（分页/长文），旧 6 工具仍用 MAX_TEXT=1500 保持输出不变
const MAX_TEXT_SNAPSHOT = 14000;
const TZ_OFFSET = 8 * 3600 * 1000; // 北京时间
const DAY = 86400000;

const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, content-type, accept, mcp-protocol-version, mcp-session-id',
  'Access-Control-Expose-Headers': 'mcp-protocol-version',
};

function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS, ...extra },
  });
}

function rpcError(id: unknown, code: number, message: string) {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message } };
}

function safeEqual(a: string, b: string) {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  if (x.length !== y.length) return false;
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

// ---------- 时间工具（统一按北京时间显示） ----------
const pad = (n: number) => String(n).padStart(2, '0');
function bjParts(ms: number) {
  const d = new Date(ms + TZ_OFFSET);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), H: d.getUTCHours(), M: d.getUTCMinutes() };
}
function bjDateStr(ms: number) {
  const p = bjParts(ms);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}
function bjTimeStr(ms: number) {
  const p = bjParts(ms);
  return `${pad(p.H)}:${pad(p.M)}`;
}
function bjDateTimeStr(ms: number) {
  const p = bjParts(ms);
  return `${p.y}-${pad(p.m)}-${pad(p.d)} ${pad(p.H)}:${pad(p.M)}`;
}
const WEEKDAY = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
function weekdayOf(day: string) {
  const t = Date.parse(day + 'T00:00:00Z');
  return Number.isFinite(t) ? WEEKDAY[new Date(t).getUTCDay()] : '';
}
function pct(correct: number, total: number) {
  if (!total) return '0%';
  return `${Math.round((correct / total) * 1000) / 10}%`;
}
/** 某天（北京时间）00:00 毫秒下界 */
function bjDayStart(day: string) {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d) - TZ_OFFSET;
}
/** 从 day 开始往前 n 天的日期字符串（升序：最早 → 最晚） */
function dayList(from: string, to: string) {
  const out: string[] = [];
  const a = Date.parse(from + 'T00:00:00Z');
  const b = Date.parse(to + 'T00:00:00Z');
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return out;
  for (let t = a; t <= b && out.length < 40; t += DAY) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}
/** 北京时间「今天」往前 days-1 天的 00:00 对应的毫秒时间戳 */
function startOfBjDays(now: number, days: number) {
  const p = bjParts(now);
  const todayStart = Date.UTC(p.y, p.m - 1, p.d) - TZ_OFFSET;
  return todayStart - (days - 1) * DAY;
}
function fmtSecs(sec: number) {
  if (!sec || sec <= 0) return '未记录';
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} 分钟`;
  return `${Math.floor(m / 60)} 小时 ${m % 60} 分钟`;
}
function clip(s: string, max = MAX_TEXT) {
  return s.length > max ? s.slice(0, max - 10) + '\n…（已截断）' : s;
}
function oneLine(v: unknown, max = 60) {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max) + '…' : s;
}

// ---------- 每日学习摘要表（zhidu_daily_digest，3.17.2 起 App 自动上传，每天一行） ----------
type DigestSubject = { subject?: string; attempts?: number; correct?: number; seconds?: number };
type DigestModule = { moduleId?: string; moduleName?: string; subject?: string; attempts?: number; correct?: number };
type DigestPayload = {
  day?: string; attempts?: number; correct?: number; accuracy?: number;
  mastered?: number; half?: number; forgot?: number; guessed?: number; assisted?: number;
  bySubject?: DigestSubject[]; byModule?: DigestModule[];
  seconds?: number; timed?: number; wrong?: number; killPool?: number; unmastered?: number; weakTopics?: number;
  streakDays?: number; daysToExam?: number; examDate?: string; appVersion?: string; generatedAt?: number;
};
type DigestRow = { user_id: string; day: string; payload: DigestPayload | string; updated_at: string };

function serviceEnv() {
  const url = Deno.env.get('SUPABASE_URL') || '';
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const owner = (Deno.env.get('ZHIDU_OWNER_USER_ID') || '').trim();
  if (!url || !key) return { error: '服务端缺少 SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 注入' };
  if (!owner) return { error: '服务端未配置 ZHIDU_OWNER_USER_ID' };
  return { url, key, owner };
}

function digestPayloadOf(row: DigestRow): DigestPayload {
  if (typeof row.payload === 'string') {
    try { return JSON.parse(row.payload); } catch { return {}; }
  }
  return row.payload && typeof row.payload === 'object' ? row.payload : {};
}

/** 读取 [fromDay, toDay] 区间内属于 owner 的每日摘要行（按 day 升序，最多 14 天）。只读 service_role。 */
async function loadDigestRange(fromDay: string, toDay: string): Promise<{ rows: DigestRow[]; error?: string }> {
  const env = serviceEnv();
  if (env.error) return { rows: [], error: env.error };
  const endpoint =
    `${env.url}/rest/v1/zhidu_daily_digest?select=user_id,day,payload,updated_at&user_id=eq.${encodeURIComponent(env.owner!)}` +
    `&day=gte.${encodeURIComponent(fromDay)}&day=lte.${encodeURIComponent(toDay)}&order=day.asc&limit=31`;
  try {
    const res = await fetch(endpoint, {
      headers: { apikey: env.key!, Authorization: `Bearer ${env.key}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return { rows: [], error: `每日学习摘要表读取失败（HTTP ${res.status}）` };
    const rows = await res.json();
    return { rows: Array.isArray(rows) ? rows as DigestRow[] : [] };
  } catch (e) {
    return { rows: [], error: '每日学习摘要表读取超时或网络异常：' + oneLine(e instanceof Error ? e.message : e, 80) };
  }
}

const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

function digestSourceNote(row: DigestRow, extra = '') {
  const upd = Date.parse(row.updated_at);
  const when = Number.isFinite(upd) ? `；行更新时间 ${bjDateTimeStr(upd)} 北京时间` : '';
  return `\n\n> 数据来源：知渡每日学习摘要表 zhidu_daily_digest 的 ${row.day} 当天行（App 自动上传${extra}${when}）`;
}

/** 把一行每日摘要渲染成「今日学习摘要」文本；attempts=0 或无行时如实说今日暂无学习记录。 */
function renderDigestToday(row: DigestRow, now: number, isToday = true) {
  const p = digestPayloadOf(row);
  const attempts = num(p.attempts);
  const head = isToday ? `## 知渡今日学习摘要（${row.day}）` : `## 知渡每日学习摘要（${row.day}）`;
  const lines: string[] = [head, ''];
  if (!attempts) {
    lines.push(isToday ? `今日暂无学习记录（截至 ${bjTimeStr(now)}）。` : `${row.day} 当天没有做题记录。`);
    const ctx: string[] = [];
    if (typeof p.killPool === 'number') ctx.push(`当前错题池 ${num(p.killPool)} 题未清`);
    if (typeof p.unmastered === 'number') ctx.push(`做过但未掌握 ${num(p.unmastered)} 题`);
    if (typeof p.weakTopics === 'number') ctx.push(`学情画像薄弱点 ${num(p.weakTopics)} 条`);
    if (typeof p.streakDays === 'number') ctx.push(`已连续学习 ${num(p.streakDays)} 天`);
    if (typeof p.daysToExam === 'number') ctx.push(`距考试 ${num(p.daysToExam)} 天`);
    if (ctx.length) lines.push(`- 当前状态：${ctx.join('；')}`);
    if (typeof p.generatedAt === 'number' && p.generatedAt > 0) lines.push(`- 摘要生成：${bjDateTimeStr(p.generatedAt)}${p.appVersion ? `（知渡 App ${oneLine(p.appVersion, 12)}）` : ''}`);
    lines.push(digestSourceNote(row));
    return lines.join('\n');
  }
  const correct = num(p.correct);
  lines.push(`- 做题：${attempts} 题｜独立正确 ${correct} 题（${pct(correct, attempts)}）｜自评会 ${num(p.mastered)}、半会 ${num(p.half)}、不会 ${num(p.forgot)}｜其中猜题 ${num(p.guessed)}、借助提示 ${num(p.assisted)}`);
  const secs = num(p.seconds);
  const timed = num(p.timed);
  const timeNote = secs > 0
    ? `用时约 ${fmtSecs(secs)}${timed && timed < attempts ? `（${timed} 题有计时记录）` : ''}`
    : '用时未记录（App 未记录当天每题秒数）';
  lines.push(`- ${timeNote}`);
  const subs = Array.isArray(p.bySubject) ? p.bySubject : [];
  if (subs.length) {
    const st = subs.map((s) => `${subj(s.subject)} ${num(s.attempts)} 题（独立正确 ${num(s.correct)}，${pct(num(s.correct), num(s.attempts))}${num(s.seconds) > 0 ? `，用时 ${fmtSecs(num(s.seconds))}` : ''}）`).join('；');
    lines.push(`- 各科分布：${st}`);
  }
  const mods = Array.isArray(p.byModule) ? p.byModule.filter((m) => m && num(m.attempts) > 0) : [];
  if (mods.length) {
    const mt = mods.slice().sort((a, b) => num(b.attempts) - num(a.attempts)).slice(0, 8)
      .map((m) => `${oneLine(m.moduleName || m.moduleId || '未标模块', 20)}${m.subject ? `（${subj(m.subject)}）` : ''} ${num(m.attempts)}题`).join('、');
    lines.push(`- 模块分布：${mt}`);
  }
  lines.push(`- 当前错题池：${num(p.killPool)} 题未清；做过但未掌握：${num(p.unmastered)} 题；学情画像薄弱点：${num(p.weakTopics)} 条`);
  lines.push(`- 连续学习：${num(p.streakDays)} 天｜距考试：${num(p.daysToExam)} 天${p.examDate ? `（${p.examDate}）` : ''}`);
  if (typeof p.generatedAt === 'number' && p.generatedAt > 0) lines.push(`- 摘要生成：${bjDateTimeStr(p.generatedAt)}${p.appVersion ? `（知渡 App ${oneLine(p.appVersion, 12)}）` : ''}`);
  lines.push(digestSourceNote(row));
  return lines.join('\n');
}

// ---------- 数据读取（只读） ----------
type SaveRow = { id: string; owner: string; created_at: string; attempts: number; payload: any };

async function loadLatestSave(): Promise<{ row: SaveRow | null; error?: string }> {
  const url = Deno.env.get('SUPABASE_URL') || '';
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const owner = (Deno.env.get('ZHIDU_OWNER_USER_ID') || '').trim();
  if (!url || !key) return { row: null, error: '服务端缺少 SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 注入' };
  if (!owner) return { row: null, error: '服务端未配置 ZHIDU_OWNER_USER_ID' };
  const endpoint =
    `${url}/rest/v1/zhidu_saves?select=id,owner,created_at,attempts,payload&owner=eq.${encodeURIComponent(owner)}&order=created_at.desc&limit=1`;
  try {
    const res = await fetch(endpoint, {
      headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return { row: null, error: `云存档读取失败（HTTP ${res.status}）` };
    const rows = await res.json();
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row) return { row: null };
    if (typeof row.payload === 'string') {
      try { row.payload = JSON.parse(row.payload); } catch { /* 保持原样 */ }
    }
    return { row };
  } catch (e) {
    return { row: null, error: '云存档读取超时或网络异常：' + oneLine(e instanceof Error ? e.message : e, 80) };
  }
}

function saveMs(row: SaveRow) {
  const t = Date.parse(row.created_at);
  return Number.isFinite(t) ? t : 0;
}
function freshness(row: SaveRow) {
  const ms = saveMs(row);
  const ageH = (Date.now() - ms) / 3600000;
  let s = `\n\n> 数据来源：知渡云存档（最近一次保存 ${bjDateTimeStr(ms)} 北京时间）`;
  if (ageH > 24) s += `\n> ⚠️ 云存档最新一次是 ${bjDateTimeStr(ms)}，可能不是今天的。`;
  return s;
}

type Ctx = { state: any; prefs: any; extra: any; payload: any; row: SaveRow };
function ctxOf(row: SaveRow): Ctx {
  const payload = row.payload && typeof row.payload === 'object' ? row.payload : {};
  const state = payload.state && typeof payload.state === 'object' ? payload.state : {};
  const prefs = payload.prefs && typeof payload.prefs === 'object' ? payload.prefs : {};
  const extra = payload.extra && typeof payload.extra === 'object' ? payload.extra : {};
  return { state, prefs, extra, payload, row };
}
function attemptsOf(state: any): any[] {
  return Array.isArray(state?.attemptHistory)
    ? state.attemptHistory.filter((a: any) => a && typeof a.answeredAt === 'number')
    : [];
}
function parseExtraJson(extra: any, key: string): any | null {
  const raw = extra?.[key];
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

const SUBJ: Record<string, string> = { math: '高数', eng: '英语' };
const subj = (s: unknown) => SUBJ[String(s)] || String(s || '未知');
const TYPE: Record<string, string> = {
  choice: '选择题', fill: '填空题', calc: '计算题', app: '应用题', proof: '证明题',
  reading: '阅读理解', tf: '判断', cloze: '完形填空', trans_choice: '翻译选择', banked_cloze: '选词填空',
  trans_ce: '汉译英', error_corr: '短文改错', writing: '写作', vocab_grammar: '词汇语法',
};
const typeName = (t: unknown) => TYPE[String(t)] || String(t || '未知题型');
const TIER: Record<string, string> = { mastered: '会', half: '半会', forgot: '不会' };
const tierName = (t: unknown) => TIER[String(t)] || String(t || '未知');
const SEV: Record<string, string> = { high: '高', medium: '中', improving: '好转中' };

// ---------- 工具实现 ----------
// 回退路径：zhidu_daily_digest 没有当天/区间记录时，沿用旧逻辑从 zhidu_saves 最新云存档统计，并明确标注数据来源。
function getStudyDigestLegacy(row: SaveRow, days: number, fallbackNote: string) {
  const { state, prefs } = ctxOf(row);
  const now = Date.now();
  const start = startOfBjDays(now, days);
  const all = attemptsOf(state);
  const list = all.filter((a) => a.answeredAt >= start && a.answeredAt <= now + 60000);
  const metrics = prefs.metrics && typeof prefs.metrics === 'object' ? prefs.metrics : {};
  const lines: string[] = [];
  lines.push(`## 知渡学习摘要（最近 ${days} 天：${bjDateStr(start)} ~ ${bjDateStr(now)}）`);
  lines.push('');

  if (!list.length) {
    lines.push('⚠️ 这段时间**无作答记录**（云端没有可统计的做题数据）。');
  } else {
    const overall = { mastered: 0, half: 0, forgot: 0, secs: 0, timed: 0, guess: 0 };
    const mod = new Map<string, number>();
    const types = new Map<string, number>();
    for (const s of ['math', 'eng']) {
      const xs = list.filter((a) => a.subject === s);
      if (!xs.length) continue;
      const mastered = xs.filter((a) => a.tier === 'mastered').length;
      const half = xs.filter((a) => a.tier === 'half').length;
      const forgot = xs.filter((a) => a.tier === 'forgot').length;
      let secs = 0, timed = 0, guess = 0;
      for (const a of xs) {
        const m = metrics[a.id];
        if (m && typeof m.seconds === 'number' && m.seconds > 0) { secs += m.seconds; timed++; }
        if (m?.guess) guess++;
      }
      overall.mastered += mastered; overall.half += half; overall.forgot += forgot;
      overall.secs += secs; overall.timed += timed; overall.guess += guess;
      const n = xs.length;
      lines.push(`- **${subj(s)}**：${n} 题｜自评会 ${mastered}（${Math.round(mastered / n * 100)}%）、半会 ${half}、不会 ${forgot}｜用时 ${fmtSecs(secs)}${timed < n ? `（${timed} 题有计时记录）` : ''}${guess ? `｜标记猜题 ${guess} 题` : ''}`);
      const xsTypes = new Map<string, number>();
      for (const a of xs) {
        const k = typeName(a.questionType);
        xsTypes.set(k, (xsTypes.get(k) || 0) + 1);
      }
      const tl = [...xsTypes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k} ${v}`).join('、');
      if (tl) lines.push(`  - 题型：${tl}`);
    }
    for (const a of list) {
      const k = (a.moduleName || a.moduleId || '未知模块') + (a.subject ? `（${subj(a.subject)}）` : '');
      mod.set(k, (mod.get(k) || 0) + 1);
      const t = typeName(a.questionType);
      types.set(t, (types.get(t) || 0) + 1);
    }
    const n = list.length;
    lines.push(`- **合计**：${n} 题｜自评会 ${overall.mastered}（${Math.round(overall.mastered / n * 100)}%）、半会 ${overall.half}、不会 ${overall.forgot}｜用时 ${fmtSecs(overall.secs)}`);
    const topMod = [...mod.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} ${v}题`).join('、');
    lines.push(`- 涉及模块：${topMod}`);
  }

  const pm = state.progressMap && typeof state.progressMap === 'object' ? state.progressMap : {};
  let killCount = 0, unmasteredCount = 0;
  for (const p of Object.values(pm) as any[]) {
    if (!p) continue;
    if (p.inKillPool) killCount++;
    if (typeof p.attempts === 'number' && p.attempts > 0 && (p.mastery ?? 0) < 1) unmasteredCount++;
  }
  lines.push(`- 当前错题池：${killCount} 题未清；做过但未掌握：${unmasteredCount} 题；累计作答：${all.length} 次`);
  const todayStart = startOfBjDays(now, 1);
  const todayCount = all.filter((a) => a.answeredAt >= todayStart && a.answeredAt <= now + 60000).length;
  if (!todayCount) {
    lines.push(`- 今日暂无学习记录（截至 ${bjTimeStr(now)}）。`);
  }
  const saveAt = saveMs(row);
  let src = `\n\n> 数据来源：知渡云存档 zhidu_saves 回退（${fallbackNote}；最近一次保存 ${bjDateTimeStr(saveAt)} 北京时间）`;
  if ((now - saveAt) / 3600000 > 24) src += `\n> ⚠️ 云存档最新一次是 ${bjDateTimeStr(saveAt)}，可能不是今天的。`;
  lines.push(src);
  return clip(lines.join('\n'));
}

// 今日学习摘要：优先读 zhidu_daily_digest 当天行；缺当天行才回退 zhidu_saves 并标注来源。
async function getStudyDigest(args: any): Promise<{ text: string; isError?: boolean }> {
  const rawDays = Number(args?.days);
  const days = Number.isFinite(rawDays) ? Math.min(7, Math.max(1, Math.round(rawDays))) : 1;
  const now = Date.now();
  const today = bjDateStr(now);
  const from = days === 1 ? today : bjDateStr(startOfBjDays(now, days));

  const digest = await loadDigestRange(from, today);
  if (digest.error) {
    // 摘要表不可用（例如尚未建表）时也回退，但把原因写清楚。
    const { row, error } = await loadLatestSave();
    if (error) return { text: `读取知渡每日摘要与云存档失败：${digest.error}；${error}`, isError: true };
    if (!row) return { text: '知渡云存档里没有找到该用户的任何记录（无记录）。', isError: true };
    return { text: getStudyDigestLegacy(row, days, `读取 zhidu_daily_digest 失败：${digest.error}`) };
  }

  if (days === 1) {
    const row = digest.rows.find((r) => r.day === today) || digest.rows[0];
    if (row) return { text: clip(renderDigestToday(row, now, true)) };
    const { row: save, error } = await loadLatestSave();
    if (error) return { text: `读取知渡云存档失败：${error}`, isError: true };
    if (!save) return { text: '知渡云存档里没有找到该用户的任何记录（无记录）。', isError: true };
    return { text: getStudyDigestLegacy(save, 1, `zhidu_daily_digest 无 ${today} 当天行`) };
  }

  if (digest.rows.length) {
    // 近 N 天：优先用每日摘要表逐日聚合，缺行的日子显式标出。
    const all = dayList(from, today);
    const byDay = new Map(digest.rows.map((r) => [r.day, r]));
    let total = 0, correct = 0, mastered = 0, half = 0, forgot = 0, secs = 0, timed = 0, activeDays = 0;
    const subMap = new Map<string, { attempts: number; correct: number }>();
    const modMap = new Map<string, number>();
    const lines: string[] = [`## 知渡学习摘要（最近 ${days} 天：${all[0]} ~ ${today}；数据来自每日学习摘要）`, ''];
    const missing: string[] = [];
    for (const day of all) {
      const r = byDay.get(day);
      const p = r ? digestPayloadOf(r) : null;
      if (!r || !p || !num(p.attempts)) { missing.push(day); continue; }
      const n = num(p.attempts), c = num(p.correct);
      activeDays++; total += n; correct += c;
      mastered += num(p.mastered); half += num(p.half); forgot += num(p.forgot);
      secs += num(p.seconds); timed += num(p.timed);
      for (const s of Array.isArray(p.bySubject) ? p.bySubject : []) {
        const cur = subMap.get(String(s.subject || '?')) || { attempts: 0, correct: 0 };
        cur.attempts += num(s.attempts); cur.correct += num(s.correct);
        subMap.set(String(s.subject || '?'), cur);
      }
      for (const m of Array.isArray(p.byModule) ? p.byModule : []) {
        const k = `${oneLine(m.moduleName || m.moduleId || '未标模块', 20)}${m.subject ? `（${subj(m.subject)}）` : ''}`;
        modMap.set(k, (modMap.get(k) || 0) + num(m.attempts));
      }
      lines.push(`- ${day}：${n} 题｜独立正确 ${c}（${pct(c, n)}）｜自评会 ${num(p.mastered)}、半会 ${num(p.half)}、不会 ${num(p.forgot)}${num(p.seconds) > 0 ? `｜用时 ${fmtSecs(num(p.seconds))}` : ''}`);
    }
    for (const s of ['math', 'eng']) {
      const v = subMap.get(s);
      if (v && v.attempts) lines.push(`- ${subj(s)}小计：${v.attempts} 题｜独立正确 ${v.correct}（${pct(v.correct, v.attempts)}）`);
    }
    if (total) {
      lines.push(`- **合计**：${total} 题｜独立正确 ${correct}（${pct(correct, total)}）｜自评会 ${mastered}、半会 ${half}、不会 ${forgot}｜用时 ${secs > 0 ? fmtSecs(secs) : '未记录'}${timed && timed < total ? `（${timed} 题有计时）` : ''}`);
      const topMod = [...modMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} ${v}题`).join('、');
      if (topMod) lines.push(`- 涉及模块：${topMod}`);
    }
    if (missing.length) lines.push(`- ⛔ 无学习记录（当天没做题/无摘要）：${missing.join('、')}`);
    lines.push(`- 有记录 ${activeDays} 天，无记录 ${missing.length} 天`);
    const latestRow = digest.rows[digest.rows.length - 1];
    lines.push(digestSourceNote(latestRow, `；共 ${digest.rows.length} 行，展示最近 ${days} 天`));
    return { text: clip(lines.join('\n')) };
  }

  const { row: save, error } = await loadLatestSave();
  if (error) return { text: `读取知渡云存档失败：${error}`, isError: true };
  if (!save) return { text: '知渡云存档里没有找到该用户的任何记录（无记录）。', isError: true };
  return { text: getStudyDigestLegacy(save, days, `zhidu_daily_digest 在 ${from} ~ ${today} 无记录`) };
}

// 逐日学习记录（1~14 天）：优先读 zhidu_daily_digest 区间行，没学的日子显式标 ⛔；
// 区间内一行摘要都没有时回退 zhidu_saves 的作答记录按天统计，并标注数据来源。
async function getStudyHistory(args: any): Promise<{ text: string; isError?: boolean }> {
  const rawDays = Number(args?.days);
  const days = Number.isFinite(rawDays) ? Math.min(14, Math.max(1, Math.round(rawDays))) : 7;
  const now = Date.now();
  const today = bjDateStr(now);
  const from = bjDateStr(startOfBjDays(now, days));
  const all = dayList(from, today);
  const lines: string[] = [`## 知渡逐日学习记录（最近 ${days} 天：${from} ~ ${today}）`, ''];

  const digest = await loadDigestRange(from, today);
  if (!digest.error && digest.rows.length) {
    const byDay = new Map(digest.rows.map((r) => [r.day, r]));
    let activeDays = 0, total = 0, correct = 0;
    const missing: string[] = [];
    for (const day of all.slice().reverse()) {
      const r = byDay.get(day);
      const wd = weekdayOf(day);
      const tag = day === today ? '（今天）' : `（${wd}）`;
      if (!r) {
        missing.push(day);
        lines.push(`- ${day}${tag}：⛔ 无学习记录（当天没有做题，也没有上传每日摘要）`);
        continue;
      }
      const p = digestPayloadOf(r);
      const n = num(p.attempts);
      if (!n) {
        missing.push(day);
        lines.push(`- ${day}${tag}：⛔ 无学习记录（当天没有做题）`);
        continue;
      }
      activeDays++; total += n; correct += num(p.correct);
      const subs = (Array.isArray(p.bySubject) ? p.bySubject : []).filter((s) => num(s.attempts) > 0)
        .map((s) => `${subj(s.subject)} ${num(s.attempts)}`).join('、');
      const gen = typeof p.generatedAt === 'number' && p.generatedAt > 0 ? `｜摘要生成 ${bjTimeStr(p.generatedAt)}` : '';
      lines.push(`- ${day}${tag}：${n} 题｜独立正确 ${num(p.correct)}（${pct(num(p.correct), n)}）｜自评会 ${num(p.mastered)}、半会 ${num(p.half)}、不会 ${num(p.forgot)}｜错题 ${num(p.wrong)}${subs ? `｜${subs}` : ''}${num(p.seconds) > 0 ? `｜用时 ${fmtSecs(num(p.seconds))}` : ''}${gen}`);
    }
    lines.push('');
    if (total) lines.push(`- 合计：有记录 ${activeDays} 天、无记录 ${missing.length} 天；共 ${total} 题，独立正确 ${correct}（${pct(correct, total)}）`);
    else lines.push(`- 合计：最近 ${days} 天有记录 ${activeDays} 天、无记录 ${missing.length} 天（这 ${days} 天都没有做题记录）`);
    if (missing.length) lines.push(`- 需要提醒没学的日期（最近在前）：${missing.join('、')}`);
    const latest = digest.rows[digest.rows.length - 1];
    const streak = num(digestPayloadOf(latest).streakDays);
    if (streak) lines.push(`- 最新摘要记录的连续学习天数：${streak} 天`);
    lines.push(digestSourceNote(latest, `；区间共 ${digest.rows.length} 行`));
    return { text: clip(lines.join('\n')) };
  }

  // 回退：从最新云存档的 attemptHistory 按北京时间自然日统计
  const { row: save, error } = await loadLatestSave();
  if (error && digest.error) return { text: `读取知渡每日摘要与云存档失败：${digest.error}；${error}`, isError: true };
  if (error) return { text: `读取知渡云存档失败：${error}`, isError: true };
  if (!save) return { text: '知渡云存档里没有找到该用户的任何记录（无记录）。', isError: true };
  const { state, prefs } = ctxOf(save);
  const metrics = prefs.metrics && typeof prefs.metrics === 'object' ? prefs.metrics : {};
  const allAttempts = attemptsOf(state);
  const missing: string[] = [];
  let activeDays = 0, total = 0, correct = 0;
  for (const day of all.slice().reverse()) {
    const start = bjDayStart(day), end = start + DAY;
    const xs = allAttempts.filter((a) => a.answeredAt >= start && a.answeredAt < end);
    const wd = weekdayOf(day);
    const tag = day === today ? '（今天）' : `（${wd}）`;
    if (!xs.length) {
      missing.push(day);
      lines.push(`- ${day}${tag}：⛔ 无学习记录（当天云存档作答记录里没有做题）`);
      continue;
    }
    let c = 0, m = 0, h = 0, f = 0, secs = 0;
    for (const a of xs) {
      const mm = metrics[a.id];
      if (a.tier === 'mastered' && !mm?.guess && !mm?.assisted) c++;
      if (a.tier === 'mastered') m++; else if (a.tier === 'half') h++; else f++;
      if (mm && typeof mm.seconds === 'number' && mm.seconds > 0) secs += mm.seconds;
    }
    activeDays++; total += xs.length; correct += c;
    lines.push(`- ${day}${tag}：${xs.length} 题｜独立正确 ${c}（${pct(c, xs.length)}）｜自评会 ${m}、半会 ${h}、不会 ${f}｜错题 ${h + f}${secs > 0 ? `｜用时 ${fmtSecs(secs)}` : ''}`);
  }
  lines.push('');
  lines.push(`- 合计：有记录 ${activeDays} 天、无记录 ${missing.length} 天；共 ${total} 题，独立正确 ${correct}（${pct(correct, total)}）`);
  if (missing.length) lines.push(`- 需要提醒没学的日期（最近在前）：${missing.join('、')}`);
  const saveAt = saveMs(save);
  let note = `\n\n> 数据来源：知渡每日学习摘要表 zhidu_daily_digest 在 ${from} ~ ${today} 无记录${digest.error ? `（${digest.error}）` : ''}，已回退读取云存档 zhidu_saves 的作答记录按天统计（最近一次保存 ${bjDateTimeStr(saveAt)} 北京时间）`;
  if ((now - saveAt) / 3600000 > 24) note += `\n> ⚠️ 云存档最新一次是 ${bjDateTimeStr(saveAt)}，可能不是今天的。`;
  lines.push(note);
  return { text: clip(lines.join('\n')) };
}

function getWeakTopics(row: SaveRow) {
  const { state, prefs, extra } = ctxOf(row);
  const lines: string[] = ['## 知渡薄弱点与未掌握题型'];
  const all = attemptsOf(state);
  const modOf = new Map<string, string>();
  for (const a of all) {
    if (a.questionId) modOf.set(a.questionId, `${a.subject === 'math' ? '高数' : a.subject === 'eng' ? '英语' : '未知'}·${a.moduleName || a.moduleId || '未标模块'}`);
  }
  const pm = state.progressMap && typeof state.progressMap === 'object' ? state.progressMap : {};
  const stat = new Map<string, { weak: number; kill: number; total: number }>();
  for (const [qid, p] of Object.entries(pm) as [string, any][]) {
    if (!p || !(typeof p.attempts === 'number' && p.attempts > 0)) continue;
    const m = modOf.get(qid) || '未标模块（历史题）';
    const s = stat.get(m) || { weak: 0, kill: 0, total: 0 };
    s.total++;
    if ((p.mastery ?? 0) < 1) s.weak++;
    if (p.inKillPool) s.kill++;
    stat.set(m, s);
  }
  const ranked = [...stat.entries()].sort((a, b) => (b[1].weak + b[1].kill) - (a[1].weak + a[1].kill) || b[1].weak - a[1].weak).filter(([, s]) => s.weak > 0 || s.kill > 0).slice(0, 8);
  lines.push('');
  lines.push('### 未掌握 / 错题池（按模块）');
  if (!ranked.length) lines.push('- 暂无未掌握题或错题池记录。');
  else for (const [m, s] of ranked) lines.push(`- ${m}：未掌握 ${s.weak} 题、错题池 ${s.kill} 题（做过 ${s.total} 题）`);

  const lm = state.learnerMemory && typeof state.learnerMemory === 'object' ? state.learnerMemory : {};
  const wp = Array.isArray(lm.weakPoints) ? lm.weakPoints.slice() : [];
  wp.sort((a: any, b: any) => (b?.updatedAt || 0) - (a?.updatedAt || 0));
  lines.push('');
  lines.push('### 学情画像记录的薄弱点');
  if (!wp.length) lines.push('- 学情画像暂无薄弱点记录。');
  else for (const w of wp.slice(0, 6)) {
    const sev = SEV[String(w.severity)] || String(w.severity || '');
    lines.push(`- [${sev}] ${oneLine(w.topic, 40)}：${oneLine(w.rootCause || w.evidence || '未写原因', 50)}`);
  }

  const ps = parseExtraJson(extra, 'zhidu.personal-study.v1');
  const ms = Array.isArray(ps?.mistakes) ? ps.mistakes : [];
  const open = ms.filter((m: any) => m && !m.resolved);
  lines.push('');
  lines.push('### 错题本（个人学习记录）');
  if (!open.length) lines.push('- 错题本暂无未解决错题。');
  else {
    const byMod = new Map<string, number>();
    const byTag = new Map<string, number>();
    for (const m of open) {
      const k = oneLine(m.moduleName || m.moduleId || '未标模块', 24);
      byMod.set(k, (byMod.get(k) || 0) + 1);
      const tag = oneLine(m.errorTag || '未标错因', 16);
      byTag.set(tag, (byTag.get(tag) || 0) + 1);
    }
    lines.push(`- 未解决 ${open.length} 道`);
    lines.push(`  - 按模块：${[...byMod.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} ${v}`).join('、')}`);
    lines.push(`  - 按错因：${[...byTag.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} ${v}`).join('、')}`);
  }
  const et = Array.isArray(lm.errorTypes) ? lm.errorTypes.slice() : [];
  et.sort((a: any, b: any) => (b?.misses || 0) - (a?.misses || 0));
  const topEt = et.filter((x: any) => x && (x.misses || 0) > 0).slice(0, 4);
  if (topEt.length) {
    lines.push('');
    lines.push('### 高频失分题型（按错题统计）');
    for (const e of topEt) lines.push(`- ${subj(e.subject)}·${oneLine(e.label || e.questionType, 20)}：错 ${e.misses}/${e.attempts} 次，错误率 ${Math.round((e.rate || 0) * 100)}%${e.trend === 'worse' ? '（变差）' : e.trend === 'better' ? '（好转）' : ''}`);
  }
  lines.push(freshness(row));
  return clip(lines.join('\n'));
}

function getRecentMistakes(row: SaveRow, args: any, maxOut = MAX_TEXT) {
  const { state, prefs, extra } = ctxOf(row);
  const rawLimit = Number(args?.limit);
  const limit = Number.isFinite(rawLimit) ? Math.min(20, Math.max(1, Math.round(rawLimit))) : 8;
  const all = attemptsOf(state);
  const bad = all.filter((a) => a.tier === 'half' || a.tier === 'forgot').sort((a, b) => b.answeredAt - a.answeredAt);
  const causes = prefs.causes && typeof prefs.causes === 'object' ? prefs.causes : {};
  const metrics = prefs.metrics && typeof prefs.metrics === 'object' ? prefs.metrics : {};
  const lines: string[] = [`## 最近错题（自评半会/不会，最多 ${limit} 条）`, ''];
  if (!bad.length) lines.push('⚠️ 作答记录里暂无半会/不会的错题。');
  else {
    lines.push(`共找到 ${bad.length} 条半会/不会记录，以下为最近 ${Math.min(limit, bad.length)} 条：`);
    lines.push('');
    for (const a of bad.slice(0, limit)) {
      const meta: string[] = [];
      meta.push(bjDateTimeStr(a.answeredAt));
      meta.push(subj(a.subject));
      meta.push(oneLine(a.moduleName || a.moduleId || '未标模块', 24));
      meta.push(typeName(a.questionType));
      if (a.year) meta.push(`${a.year} 年第 ${a.number ?? '?'} 题`);
      meta.push(`自评：${tierName(a.tier)}`);
      let line = `- ${meta.join(' · ')}`;
      const kp = Array.isArray(a.knowledgePoints) && a.knowledgePoints.length ? `｜考点：${a.knowledgePoints.slice(0, 3).map((x: any) => oneLine(x, 16)).join('、')}` : '';
      line += kp;
      const cause = causes[a.id] ? `｜错因标记：${oneLine(causes[a.id], 16)}` : '';
      line += cause;
      if (Array.isArray(a.notes) && a.notes.length) line += `｜笔记：${oneLine(a.notes[a.notes.length - 1], 50)}`;
      if (a.reflection) line += `｜反思：${oneLine(a.reflection, 50)}`;
      if (a.thought) line += `｜思路：${oneLine(a.thought, 40)}`;
      if (a.userAnswer) line += `｜我的答案：${oneLine(a.userAnswer, 30)}`;
      if (metrics[a.id]?.guess) line += '｜标记为猜题';
      lines.push(line);
    }
  }

  const ps = parseExtraJson(extra, 'zhidu.personal-study.v1');
  const ms = (Array.isArray(ps?.mistakes) ? ps.mistakes : []).filter((m: any) => m && !m.resolved);
  if (ms.length) {
    ms.sort((a: any, b: any) => (b?.createdAt || 0) - (a?.createdAt || 0));
    lines.push('');
    lines.push(`### 错题本未解决（${ms.length} 道，取最近 ${Math.min(5, ms.length)} 道）`);
    for (const m of ms.slice(0, 5)) {
      if (m.source === 'manual') {
        lines.push(`- ${oneLine(m.moduleName || m.moduleId || '未标模块', 24)} · ${oneLine(m.stepLabel || '步骤', 20)}｜错因：${oneLine(m.errorTag || '未标', 16)}｜错在哪：${oneLine(m.wrong, 40)}${m.note ? `｜备注：${oneLine(m.note, 30)}` : ''}`);
      } else {
        lines.push(`- ${oneLine(m.moduleName || m.moduleId || '计算训练', 24)} · 计算练习第 ${m.index ?? '?'} 题｜错因：${oneLine(m.errorTag || '未标', 16)}｜作答：${oneLine(m.wrong, 30)}${m.note ? `｜备注：${oneLine(m.note, 30)}` : ''}`);
      }
    }
  }
  lines.push(freshness(row));
  return clip(lines.join('\n'), maxOut);
}

function getExamCountdown(row: SaveRow) {
  const { state } = ctxOf(row);
  const prep = (state.settings && state.settings.preparation && typeof state.settings.preparation === 'object') ? state.settings.preparation : {};
  const examDate = typeof prep.examDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(prep.examDate) ? prep.examDate : EXAM_DEFAULT;
  const now = Date.now();
  const p = bjParts(now);
  const todayUtc = Date.UTC(p.y, p.m - 1, p.d);
  const [ey, em, ed] = examDate.split('-').map(Number);
  const examUtc = Date.UTC(ey, em - 1, ed);
  const left = Math.max(0, Math.round((examUtc - todayUtc) / DAY));
  const todayStr = bjDateStr(now);
  let stage = '基础';
  const ends = Array.isArray(prep.phaseEnds) && prep.phaseEnds.length === 3 && prep.phaseEnds.every((x: any) => typeof x === 'string') ? prep.phaseEnds : null;
  if (ends) {
    stage = todayStr <= ends[0] ? '基础' : todayStr <= ends[1] ? '强化' : todayStr <= ends[2] ? '真题' : '冲刺';
  } else {
    stage = left >= 59 ? '基础' : left >= 28 ? '强化' : left >= 10 ? '真题' : '冲刺';
  }
  const light = todayStr >= '2027-02-03' && todayStr <= '2027-02-09';
  const lines: string[] = ['## 距 2027 河南专升本考试'];
  lines.push('');
  lines.push(`- 考试日期：**${examDate}**${examDate === EXAM_DEFAULT ? '（默认 2027-03-20）' : '（用户在备考计划里设置的日期）'}`);
  lines.push(`- 今天：${todayStr}（北京时间）`);
  lines.push(`- 距考试还有：**${left} 天**${left === 0 ? '（今天开考）' : ''}`);
  lines.push(`- 当前备考阶段：**${stage}阶段**（知渡备考计划阶段：${ends ? '按用户自定义阶段边界' : '距考试 ≥59 天为基础、≥28 天为强化、≥10 天为真题、其余为冲刺'}）`);
  if (light) lines.push('- 春节轻练期（2027-02-03 ~ 02-09）：每天降为 90 分钟轻量复习。');
  if (prep.major || prep.destination) lines.push(`- 报考方向：${oneLine(prep.destination || '未填专业', 30)}${prep.major ? `（${oneLine(prep.major, 20)}）` : ''}`);
  if (Array.isArray(prep.schools) && prep.schools.length) {
    const ss = prep.schools.filter((s: any) => s && s.name).slice(0, 3).map((s: any) => `${oneLine(s.name, 16)}${s.target ? `（目标 ${s.target} 分${s.cutoff ? `，参考线 ${s.cutoff} 分` : ''}）` : s.cutoff ? `（参考线 ${s.cutoff} 分）` : ''}`).join('；');
    if (ss) lines.push(`- 目标院校：${ss}`);
  }
  if (prep.minutes || prep.goalMath || prep.goalReading) {
    lines.push(`- 每日计划：约 ${prep.minutes || '未填'} 分钟${prep.goalMath ? `｜高数 ${prep.goalMath} 题` : ''}${prep.goalReading ? `｜阅读 ${prep.goalReading} 篇` : ''}${prep.goalCloze ? `｜完形 ${prep.goalCloze} 篇` : ''}${prep.goalError ? `｜改错 ${prep.goalError} 组` : ''}`);
  }
  lines.push(freshness(row));
  return clip(lines.join('\n'));
}

function getProfileOverview(row: SaveRow) {
  const { state, prefs, extra } = ctxOf(row);
  const prep = (state.settings && state.settings.preparation && typeof state.settings.preparation === 'object') ? state.settings.preparation : {};
  const lm = state.learnerMemory && typeof state.learnerMemory === 'object' ? state.learnerMemory : {};
  const lines: string[] = ['## 知渡学情画像与备考档案'];
  lines.push('');
  lines.push('### 目标与备考计划');
  if (prep.major || prep.destination) lines.push(`- 方向：${oneLine(prep.destination || '未填', 30)}${prep.major ? `（${oneLine(prep.major, 20)}）` : ''}`);
  if (Array.isArray(prep.schools) && prep.schools.length) {
    for (const s of prep.schools.slice(0, 3)) if (s && s.name) lines.push(`- 院校：${oneLine(s.name, 16)}${s.target ? `，目标 ${s.target} 分` : ''}${s.cutoff ? `，参考线 ${s.cutoff} 分` : ''}${s.note ? `（${oneLine(s.note, 20)}）` : ''}`);
  }
  if (prep.examDate) lines.push(`- 考试日期：${prep.examDate}`);
  if (prep.minutes) lines.push(`- 每日时长目标：${prep.minutes} 分钟${prep.safety ? `；保底分 ${prep.safety}` : ''}${prep.mathShare ? `；高数占比 ${prep.mathShare}%` : ''}`);
  if (prep.goalMath || prep.goalReading || prep.goalCloze || prep.goalError) lines.push(`- 每日题量目标：${[prep.goalMath ? `高数 ${prep.goalMath} 题` : '', prep.goalReading ? `阅读 ${prep.goalReading} 篇` : '', prep.goalCloze ? `完形 ${prep.goalCloze} 篇` : '', prep.goalError ? `改错 ${prep.goalError} 组` : ''].filter(Boolean).join('、')}`);
  const targets = Array.isArray(prefs.targets) ? prefs.targets.filter(Boolean) : [];
  if (targets.length) lines.push(`- 历史目标分：${targets.join(' / ')}`);
  if (prefs.notes) lines.push(`- 用户自述/备注：${oneLine(prefs.notes, 80)}`);

  lines.push('');
  lines.push('### 学习状态与画像');
  if (lm.state && typeof lm.state === 'object') {
    const st = lm.state;
    const bits: string[] = [];
    if (st.energy) bits.push(`精力：${st.energy}`);
    if (st.pace) bits.push(`节奏：${st.pace}`);
    if (typeof st.accuracy === 'number') bits.push(`最近正确率：${Math.round(st.accuracy * 100)}%`);
    if (typeof st.recentCount === 'number') bits.push(`最近 ${st.recentCount} 题`);
    if (typeof st.streakDays === 'number') bits.push(`连续学习 ${st.streakDays} 天`);
    if (typeof st.lastStudiedAt === 'number' && st.lastStudiedAt > 0) bits.push(`最近学习：${bjDateTimeStr(st.lastStudiedAt)}`);
    if (bits.length) lines.push(`- ${bits.join('｜')}`);
    if (st.summary) lines.push(`- 小结：${oneLine(st.summary, 80)}`);
  }
  if (lm.teachingStyle) lines.push(`- 偏好的讲解方式：${oneLine(lm.teachingStyle, 80)}`);
  const habits = Array.isArray(lm.habits) ? lm.habits.filter(Boolean) : [];
  if (habits.length) lines.push(`- 习惯/毛病（${habits.length} 条，取最近 4 条）：${habits.slice(-4).map((x: any) => oneLine(x, 28)).join('；')}`);
  const strengths = Array.isArray(lm.strengths) ? lm.strengths.filter(Boolean) : [];
  if (strengths.length) lines.push(`- 已表现出的优势（${strengths.length} 条，取最近 3 条）：${strengths.slice(-3).map((x: any) => oneLine(x, 28)).join('；')}`);
  const wp = Array.isArray(lm.weakPoints) ? lm.weakPoints : [];
  if (wp.length) {
    const high = wp.filter((x: any) => x?.severity === 'high').length;
    lines.push(`- 学情画像薄弱点：${wp.length} 条（其中高优先级 ${high} 条），最近：${oneLine(wp[wp.length - 1]?.topic || '—', 40)}`);
  }
  const ins = Array.isArray(lm.recentInsights) ? lm.recentInsights.slice(-2) : [];
  for (const x of ins) if (x?.summary) lines.push(`- 近期诊断：${oneLine(x.summary, 60)}`);

  const all = attemptsOf(state);
  const pm = state.progressMap && typeof state.progressMap === 'object' ? state.progressMap : {};
  let mastered = 0, kill = 0;
  for (const p of Object.values(pm) as any[]) {
    if (!p) continue;
    if (p.mastery >= 1) mastered++;
    if (p.inKillPool) kill++;
  }
  lines.push('');
  lines.push('### 学习数据概况');
  lines.push(`- 累计作答 ${all.length} 次；进度表 ${Object.keys(pm).length} 题，其中已掌握 ${mastered} 题，错题池 ${kill} 题。`);
  const stages = state.growthCoach?.stages && typeof state.growthCoach.stages === 'object' ? Object.values(state.growthCoach.stages) as any[] : [];
  if (stages.length) {
    const c = { learning: 0, ready: 0, reflected: 0 };
    for (const s of stages) { if (s?.status in c) c[s.status as keyof typeof c]++; }
    lines.push(`- 阶段成长教练：共 ${stages.length} 个阶段（学习中 ${c.learning}、可测 ${c.ready}、已复盘 ${c.reflected}）。`);
  }
  if (Array.isArray(state.vocabBook) && state.vocabBook.length) lines.push(`- 词汇本：${state.vocabBook.length} 词，已掌握 ${state.vocabBook.filter((v: any) => v?.mastered).length} 词。`);
  if (Array.isArray(state.mockHistory) && state.mockHistory.length) {
    const last = state.mockHistory[state.mockHistory.length - 1];
    lines.push(`- 模考记录：${state.mockHistory.length} 次，最近一次 ${subj(last.subject)} ${last.totalScore ?? '?'}/${last.maxScore ?? '?'} 分（${last.completedAt ? bjDateStr(last.completedAt) : '时间未知'}）。`);
  }
  const ps = parseExtraJson(extra, 'zhidu.personal-study.v1');
  if (ps) {
    const ms = Array.isArray(ps.mistakes) ? ps.mistakes : [];
    const open = ms.filter((m: any) => m && !m.resolved).length;
    const essays = ps.essays && typeof ps.essays === 'object' ? Object.keys(ps.essays).length : 0;
    lines.push(`- 个人学习记录：错题本 ${ms.length} 条（未解决 ${open} 条），作文草稿 ${essays} 篇。`);
  } else {
    lines.push('- 个人学习记录（错题本/作文）：无记录。');
  }
  lines.push(freshness(row));
  return clip(lines.join('\n'));
}

// ================= v1.2.0 新增 6 个只读工具 =================
// 全部采用白名单字段提取：只读最新云存档的 state / prefs / extra 指定字段，不整段 dump payload，
// 不输出 owner / user_id / 邮箱 / 令牌 / API Key，也不读取 zhidu_model_vault。
const NOT_SAVED = '该记录未保存';

function normSubject(v: unknown) {
  const s = String(v ?? '').trim().toLowerCase();
  if (!s || s === 'all' || s === '全部') return '';
  if (s === 'math' || s === '高数' || s === '数学') return 'math';
  if (s === 'eng' || s === 'english' || s === '英语') return 'eng';
  return s;
}
function savedText(v: unknown, max = 80) {
  if (v === undefined || v === null) return NOT_SAVED;
  const s = typeof v === 'string' ? v.trim() : String(v).trim();
  if (!s) return NOT_SAVED;
  return oneLine(s, max);
}
function savedFullText(v: unknown, max = 600) {
  if (typeof v !== 'string' || !v.trim()) return NOT_SAVED;
  return clip(v.trim(), max);
}
function fmtSpan(minutes: number) {
  if (!Number.isFinite(minutes) || minutes <= 0) return '不足 1 分钟';
  const m = Math.round(minutes);
  if (m < 60) return `${m} 分钟`;
  return `${Math.floor(m / 60)} 小时 ${m % 60} 分钟`;
}
function parseRubricNote(note: string): Record<string, string> {
  const out: Record<string, string> = {};
  const labels = ['模拟得分', '扣分点', '高分替换句', '改进目标', '批改意见', '评语'];
  const lines = note.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  let cur = '';
  for (const line of lines) {
    let hit = '';
    for (const lb of labels) if (line.startsWith(lb)) { hit = lb; break; }
    if (hit) {
      cur = hit;
      out[cur] = line.replace(new RegExp('^' + hit + '\\s*[·:：]?\\s*'), '').trim();
    } else if (cur) {
      out[cur] = (out[cur] ? out[cur] + '\n' : '') + line;
    }
  }
  return out;
}

// 1) 全部答题记录（分页 + 按 days / subject / module 筛选）
function getAnswerRecords(row: SaveRow, args: any) {
  const { state, prefs } = ctxOf(row);
  const metrics = prefs.metrics && typeof prefs.metrics === 'object' ? prefs.metrics : {};
  const causes = prefs.causes && typeof prefs.causes === 'object' ? prefs.causes : {};
  const pm = state.progressMap && typeof state.progressMap === 'object' ? state.progressMap : {};
  const all = attemptsOf(state).slice().sort((a, b) => b.answeredAt - a.answeredAt);
  const now = Date.now();

  const rawDays = args?.days;
  const hasDays = rawDays !== undefined && rawDays !== null && rawDays !== '';
  const daysNum = Number(rawDays);
  const days = hasDays && Number.isFinite(daysNum) ? Math.min(30, Math.max(1, Math.round(daysNum))) : 0;
  const fromMs = days > 0 ? startOfBjDays(now, days) : 0;
  const subject = normSubject(args?.subject);
  const moduleQ = typeof args?.module === 'string' ? args.module.trim().toLowerCase() : '';
  const rawLimit = Number(args?.limit);
  const limit = Number.isFinite(rawLimit) ? Math.min(50, Math.max(1, Math.round(rawLimit))) : 20;
  const rawOffset = Number(args?.offset);
  const offset = Number.isFinite(rawOffset) ? Math.max(0, Math.min(1000000, Math.round(rawOffset))) : 0;

  const filtered = all.filter((a) => {
    if (fromMs && (a.answeredAt < fromMs || a.answeredAt > now + 60000)) return false;
    if (subject && a.subject !== subject) return false;
    if (moduleQ) {
      const id = String(a.moduleId || '').toLowerCase();
      const nm = String(a.moduleName || '').toLowerCase();
      if (!id.includes(moduleQ) && !nm.includes(moduleQ)) return false;
    }
    return true;
  });
  const total = filtered.length;
  const page = filtered.slice(offset, offset + limit);
  const hasMore = offset + limit < total;

  const lines: string[] = ['## 知渡答题记录（全部答题记录 · 分页）', ''];
  const scope = days > 0 ? `最近 ${days} 天（${bjDateStr(fromMs)} ~ ${bjDateStr(now)}，北京时间）` : '全部时间（未传 days，不按时间筛选）';
  lines.push(`- 筛选：${scope}｜学科：${subject ? subj(subject) : '全部'}｜模块：${moduleQ ? oneLine(args.module, 24) : '全部'}`);
  if (!all.length) {
    lines.push('');
    lines.push('⚠️ 暂无记录：云存档 zhidu_saves 的作答历史 attemptHistory 为空。');
    lines.push(freshness(row));
    return clip(lines.join('\n'), MAX_TEXT_LONG);
  }
  lines.push(`- 命中 ${total} 条${total ? `；本页第 ${offset + 1}–${offset + page.length} 条（limit=${limit}，offset=${offset}）` : `；当前 offset=${offset} 已超出（limit=${limit}）`}`);
  lines.push(`- 总条数：${total}｜是否还有下一页：${hasMore ? `是（下一页 offset=${offset + page.length}）` : '否（已是最后一页）'}`);
  if (!total) {
    lines.push('');
    lines.push(`⚠️ 没有符合筛选条件的答题记录（云存档里共有 ${all.length} 条答题记录）。可去掉 days/subject/module 后重试。`);
    lines.push(freshness(row));
    return clip(lines.join('\n'), MAX_TEXT_LONG);
  }
  lines.push('');
  page.forEach((a, i) => {
    const m = metrics[a.id] && typeof metrics[a.id] === 'object' ? metrics[a.id] : null;
    const kp = Array.isArray(a.knowledgePoints) && a.knowledgePoints.length
      ? a.knowledgePoints.slice(0, 4).map((x: any) => oneLine(x, 20)).join('、')
      : NOT_SAVED;
    const noteParts: string[] = [];
    if (Array.isArray(a.notes) && a.notes.length) noteParts.push(`笔记：${oneLine(a.notes[a.notes.length - 1], 60)}`);
    if (a.reflection) noteParts.push(`反思：${oneLine(a.reflection, 60)}`);
    if (a.thought) noteParts.push(`思路：${oneLine(a.thought, 60)}`);
    const prog = a.questionId && pm[a.questionId] && typeof pm[a.questionId] === 'object' ? pm[a.questionId] : null;
    if (prog && Array.isArray(prog.notes) && prog.notes.length) noteParts.push(`题目笔记：${oneLine(prog.notes[prog.notes.length - 1], 60)}`);
    const meta = [bjDateTimeStr(a.answeredAt), subj(a.subject), oneLine(a.moduleName || a.moduleId || '未标模块', 24), typeName(a.questionType)];
    if (a.year) meta.push(`${a.year} 年第 ${a.number ?? '?'} 题`); else meta.push(`年份题号：${NOT_SAVED}`);
    if (a.mode === 'kill_pool') meta.push('错题池重做');
    lines.push(`### 记录 ${offset + i + 1} · ${meta.join(' · ')}`);
    lines.push(`- 我的答案：${savedText(a.userAnswer, 60)}｜正确答案：${savedText(a.expectedAnswer, 80)}`);
    lines.push(`- 自评：${tierName(a.tier)}`);
    lines.push(`- 是否猜题/用提示：${m ? `猜题：${m.guess === true ? '是' : '否'}；用提示：${m.assisted === true ? '是' : '否'}` : NOT_SAVED}`);
    lines.push(`- 用时秒数：${m && typeof m.seconds === 'number' && m.seconds > 0 ? `${Math.round(m.seconds)} 秒` : NOT_SAVED}`);
    lines.push(`- 考点：${kp}`);
    lines.push(`- 错因标记：${causes[a.id] ? oneLine(causes[a.id], 40) : '未标注（该题未记录错因）'}`);
    lines.push(`- 笔记/反思：${noteParts.length ? noteParts.join('｜') : NOT_SAVED}`);
    lines.push('');
  });
  lines.push('> 说明：用时秒数、是否猜题/用提示来自 prefs.metrics[id]（做题度量，旧记录可能未保存）；错因标记来自 prefs.causes[id]；笔记/反思取该条记录的反思/思路，其次取 progressMap 的题目笔记。「该记录未保存」= 该条记录没有此字段的值，未做推测。');
  lines.push(freshness(row));
  return clip(lines.join('\n'), MAX_TEXT_LONG);
}

// 2) 全部写作记录：Studio 练习记录 + 个人作文本 + 红宝书 AI 作文批改（customNotes）
function getWritingRecords(row: SaveRow, args: any) {
  const { state, extra } = ctxOf(row);
  type WRec = { at: number; title: string; content: string; score: string; feedback: string; deduction: string; highlight: string; goal: string; note: string; source: string };
  const recs: WRec[] = [];
  const seen = new Set<string>();
  const push = (r: WRec) => {
    const k = `${r.at}|${r.title}|${r.content.slice(0, 60)}|${r.score}`;
    if (seen.has(k)) return;
    seen.add(k);
    recs.push(r);
  };
  const asEntries = (raw: any): any[] => {
    if (Array.isArray(raw)) return raw;
    if (raw && typeof raw === 'object') {
      if (raw.q || raw.r) return [raw];
      if (Array.isArray(raw.entries)) return raw.entries;
    }
    return [];
  };

  for (const key of ['zhidu.studio.writing', 'zhidu.studio.writing.saved']) {
    const arr = asEntries(parseExtraJson(extra, key));
    for (const e of arr) {
      if (!e || typeof e !== 'object') continue;
      const q = e.q && typeof e.q === 'object' ? e.q : {};
      const r = e.r && typeof e.r === 'object' ? e.r : {};
      const at = num(e.updatedAt || e.at, 0);
      const score = typeof r.mark === 'number' && Number.isFinite(r.mark)
        ? `${r.mark}${typeof q.score === 'number' ? ` / ${q.score}` : ''} 分`
        : NOT_SAVED;
      push({
        at,
        title: savedText(q.stem || q.id, 120),
        content: savedFullText(r.value, 700),
        score,
        feedback: r.feedback ? clip(String(r.feedback).trim(), 500) : NOT_SAVED,
        deduction: savedText(r.cause, 120),
        highlight: NOT_SAVED,
        goal: '',
        note: r.fix ? `订正建议：${oneLine(r.fix, 120)}` : '',
        source: `Studio 写作练习（extra.${key}）`,
      });
    }
  }

  const ps = parseExtraJson(extra, 'zhidu.personal-study.v1');
  const essays = ps && ps.essays && typeof ps.essays === 'object' ? ps.essays : {};
  for (const [k, e] of Object.entries(essays) as [string, any][]) {
    if (!e || typeof e !== 'object') continue;
    let at = num(e.updatedAt, 0);
    const m = /^review-(\d{10,})$/.exec(k);
    if (!at && m) at = Number(m[1]);
    const ph = Array.isArray(e.phrases) ? e.phrases.filter((p: any) => p && typeof p === 'object' && (p.english || p.meaning)) : [];
    const highlight = ph.length
      ? ph.slice(0, 5).map((p: any) => `${oneLine(p.english || '', 50)}${p.meaning ? `（${oneLine(p.meaning, 24)}）` : ''}`).join('；')
      : NOT_SAVED;
    push({
      at,
      title: savedText(e.topic || k, 120),
      content: savedFullText(e.draft, 700),
      score: NOT_SAVED,
      feedback: NOT_SAVED,
      deduction: NOT_SAVED,
      highlight: highlight === NOT_SAVED ? NOT_SAVED : clip(highlight, 400),
      goal: '',
      note: '',
      source: `个人作文本（extra.zhidu.personal-study.v1 essays.${oneLine(k, 24)}）`,
    });
  }

  const notes = Array.isArray(state.customNotes) ? state.customNotes : [];
  for (const n of notes) {
    if (!n || typeof n !== 'object') continue;
    const note = typeof n.note === 'string' ? n.note : '';
    const id = String(n.id || '');
    const isEssay = n.moduleId === 'eng_writing' || /^review-/.test(id) || /(模拟得分|扣分点|高分替换句)/.test(note);
    if (!isEssay) continue;
    const sec = parseRubricNote(note);
    const hasRubric = !!(sec['模拟得分'] || sec['扣分点'] || sec['高分替换句'] || sec['改进目标']);
    const feedback = sec['批改意见'] || sec['评语'] || (hasRubric ? NOT_SAVED : (note.trim() ? clip(note.trim(), 400) : NOT_SAVED));
    push({
      at: num(n.createdAt || n.updatedAt, 0),
      title: savedText(n.title || id, 120),
      content: NOT_SAVED,
      score: sec['模拟得分'] || NOT_SAVED,
      feedback,
      deduction: sec['扣分点'] || NOT_SAVED,
      highlight: sec['高分替换句'] || NOT_SAVED,
      goal: sec['改进目标'] || '',
      note: '',
      source: `红宝书 AI 作文批改（state.customNotes.${oneLine(id, 24)}）`,
    });
  }

  recs.sort((a, b) => b.at - a.at);
  const rawLimit = Number(args?.limit);
  const limit = Number.isFinite(rawLimit) ? Math.min(50, Math.max(1, Math.round(rawLimit))) : 20;
  const rawOffset = Number(args?.offset);
  const offset = Number.isFinite(rawOffset) ? Math.max(0, Math.min(100000, Math.round(rawOffset))) : 0;
  const total = recs.length;
  const page = recs.slice(offset, offset + limit);
  const hasMore = offset + limit < total;

  const draft = parseExtraJson(extra, 'zhidu.studio.writing.draft');
  const hasDraft = !!(draft && typeof draft === 'object' && (draft.q || draft.r));
  let draftLine = '';
  if (hasDraft) {
    const dq = draft.q && typeof draft.q === 'object' ? draft.q : {};
    const dr = draft.r && typeof draft.r === 'object' ? draft.r : {};
    draftLine = `- 另有 1 篇未提交草稿（不计入写作记录）：${savedText(dq.stem || dq.id, 80)}｜正文${dr.value ? `已写 ${String(dr.value).length} 字` : '为空'}｜保存于 ${draft.updatedAt ? bjDateTimeStr(num(draft.updatedAt, 0)) : NOT_SAVED}`;
  }

  const lines: string[] = ['## 知渡写作记录（全部写作记录 · 新→旧）', ''];
  if (!total) {
    lines.push('暂无写作记录。');
    lines.push('');
    lines.push('- 已检查来源：Studio 写作练习（extra.zhidu.studio.writing / .saved）、个人作文本（extra.zhidu.personal-study.v1 essays）、红宝书 AI 作文批改（state.customNotes）。');
    if (draftLine) lines.push(draftLine);
    lines.push(freshness(row));
    return clip(lines.join('\n'), MAX_TEXT_LONG);
  }
  lines.push(`- 共 ${total} 条写作记录${total ? `；本页第 ${offset + 1}–${offset + page.length} 条（limit=${limit}，offset=${offset}）` : ''}；是否还有下一页：${hasMore ? `是（下一页 offset=${offset + page.length}）` : '否（已是最后一页）'}`);
  if (draftLine) lines.push(draftLine);
  lines.push('');
  page.forEach((r, i) => {
    lines.push(`### 写作记录 ${offset + i + 1} · ${r.at ? bjDateTimeStr(r.at) : '时间：' + NOT_SAVED} · ${r.source}`);
    lines.push(`- 题目：${r.title}`);
    lines.push(`- 我的全文：\n${r.content}`);
    lines.push(`- 得分：${r.score}`);
    lines.push(`- 批改意见：${r.feedback}`);
    lines.push(`- 扣分点：${r.deduction}`);
    lines.push(`- 高分句建议：${r.highlight}`);
    if (r.goal) lines.push(`- 改进目标：${r.goal}`);
    if (r.note) lines.push(`- 补充：${r.note}`);
    lines.push('');
  });
  lines.push('> 说明：写作记录来自云存档 extra（Studio 写作练习 / 个人作文本）与 state.customNotes（红宝书 AI 作文批改）；「该记录未保存」= 该条记录没有此字段，未做推测（如 Studio 记录无高分句字段，个人作文本无得分/批改字段）。');
  lines.push(freshness(row));
  return clip(lines.join('\n'), MAX_TEXT_LONG);
}

// 3) 词汇本进度：App 内置词汇本 state.vocabBook + 单词抽卡 wordpack.learning.v2.henan-zsb
function getVocabProgress(row: SaveRow, args: any) {
  const { state, extra } = ctxOf(row);
  const rawLimit = Number(args?.limit);
  const limit = Number.isFinite(rawLimit) ? Math.min(30, Math.max(1, Math.round(rawLimit))) : 10;
  const now = Date.now();
  const book = Array.isArray(state.vocabBook) ? state.vocabBook.filter((v: any) => v && typeof v === 'object') : [];
  const wp = parseExtraJson(extra, 'wordpack.learning.v2.henan-zsb');
  const wpEntries: any[] = wp && wp.entries && typeof wp.entries === 'object'
    ? Object.values(wp.entries).filter((v: any) => v && typeof v === 'object')
    : [];

  if (!book.length && !wpEntries.length) {
    const lines = ['## 知渡词汇本进度', '', '暂无词汇记录：App 内置词汇本 state.vocabBook 为空，单词抽卡 wordpack.learning.v2.henan-zsb 也无学习条目。'];
    lines.push(freshness(row));
    return clip(lines.join('\n'), MAX_TEXT_LONG);
  }

  const lines: string[] = ['## 知渡词汇本进度', ''];

  // A. App 内置词汇本
  lines.push('### 1. App 内置词汇本（state.vocabBook）');
  if (!book.length) {
    lines.push('- 暂无记录（0 词）。');
  } else {
    const mastered = book.filter((v: any) => v.mastered === true).length;
    const learning = book.length - mastered;
    let due = 0;
    for (const v of book) {
      if (v.mastered === true) continue;
      const added = typeof v.addedAt === 'number' ? v.addedAt : 0;
      const rc = typeof v.reviewCount === 'number' && v.reviewCount >= 0 ? Math.floor(v.reviewCount) : 0;
      const gap = Math.min(14, Math.pow(2, rc)) * DAY; // 与 App Coach 的到期公式一致
      if (added > 0 && now - added >= gap) due++;
    }
    lines.push(`- 词数：共 ${book.length} 词｜已掌握 ${mastered} 词｜学习中 ${learning} 词｜未学：${NOT_SAVED}（词汇本只保存已加入的词，无「未学」字段）`);
    lines.push(`- 到期复习数：${due} 词（口径同 App：未掌握且距加入已满 min(14, 2^复习次数) 天）`);
    lines.push(`- 遗忘率（估算）：${pct(learning, book.length)}（= 未掌握 ${learning} / 共 ${book.length}；App 未记录逐次遗忘次数，此为按未掌握占比估算）`);
    lines.push(`- 最近复习的词：${NOT_SAVED}（VocabEntry 没有 lastReviewedAt 字段，只保存复习次数 reviewCount 与加入时间 addedAt）；以下按最近加入列出：`);
    const recent = book.slice().sort((a: any, b: any) => num(b.addedAt) - num(a.addedAt)).slice(0, limit);
    for (const v of recent) {
      const rc = typeof v.reviewCount === 'number' ? v.reviewCount : 0;
      const added = typeof v.addedAt === 'number' && v.addedAt > 0 ? `加入 ${bjDateTimeStr(v.addedAt)}` : `加入时间：${NOT_SAVED}`;
      lines.push(`  - ${oneLine(v.word || '未填单词', 40)}（${oneLine(v.meaning || '未填释义', 30)}）｜${v.mastered === true ? '已掌握' : '学习中'}｜已复习 ${rc} 次｜${added}`);
    }
    const most = book.filter((v: any) => num(v.reviewCount) > 0).sort((a: any, b: any) => num(b.reviewCount) - num(a.reviewCount)).slice(0, 5);
    if (most.length) lines.push(`- 复习次数最多：${most.map((v: any) => `${oneLine(v.word || '?', 20)}（${num(v.reviewCount)} 次）`).join('、')}`);
  }
  lines.push('');

  // B. 单词抽卡（wordpack）
  lines.push('### 2. 单词抽卡（wordpack.learning.v2.henan-zsb）');
  if (!wpEntries.length) {
    lines.push('- 暂无记录（0 词）。');
  } else {
    const masteredE = wpEntries.filter((e: any) => e.state === 'mastered');
    const learningE = wpEntries.filter((e: any) => e.state !== 'mastered');
    const totalCount = wpEntries.reduce((s: number, e: any) => s + (typeof e.count === 'number' ? e.count : 0), 0);
    const maxMastered = Math.max(0, ...masteredE.map((e: any) => num(e.masteredAt)));
    const maxAdded = Math.max(0, ...wpEntries.map((e: any) => num(e.addedAt)));
    lines.push(`- 词数：共已学习 ${wpEntries.length} 词｜已掌握 ${masteredE.length} 词｜学习中 ${learningE.length} 词｜未学：${NOT_SAVED}（词库总词数不在云存档内，存档只有已练习词条）`);
    lines.push(`- 复习次数合计：${totalCount} 次｜最近加入：${maxAdded > 0 ? bjDateTimeStr(maxAdded) : NOT_SAVED}｜最近掌握：${maxMastered > 0 ? bjDateTimeStr(maxMastered) : NOT_SAVED}`);
    lines.push(`- 遗忘率（估算）：${pct(learningE.length, wpEntries.length)}（= 未掌握 ${learningE.length} / 已学习 ${wpEntries.length}）｜到期复习数：${NOT_SAVED}（抽卡学习无到期日期字段）`);
    lines.push(`- 最近掌握/学习的词（最多 ${limit} 个）：`);
    const recentE = wpEntries.slice().sort((a: any, b: any) => Math.max(num(b.masteredAt), num(b.addedAt)) - Math.max(num(a.masteredAt), num(a.addedAt))).slice(0, limit);
    for (const e of recentE) {
      const nm = String(e.id || '').replace(/^word-/, '');
      const when = e.state === 'mastered' && num(e.masteredAt) > 0 ? `掌握于 ${bjDateTimeStr(num(e.masteredAt))}` : `加入于 ${e.addedAt ? bjDateTimeStr(num(e.addedAt)) : NOT_SAVED}`;
      lines.push(`  - ${oneLine(nm || '未填单词', 30)}｜${e.state === 'mastered' ? '已掌握' : '学习中'}｜练习 ${typeof e.count === 'number' ? e.count : 0} 次｜${when}`);
    }
  }
  lines.push('');

  const legacy = parseExtraJson(extra, 'zhidu.wordpack.henan.v1');
  if (legacy && typeof legacy === 'object') {
    const fav = legacy.favorites && typeof legacy.favorites === 'object' ? Object.keys(legacy.favorites).length : 0;
    const daily = legacy.daily && typeof legacy.daily === 'object' ? legacy.daily : null;
    const bits = [`生词本收藏 ${fav} 个`];
    if (daily) bits.push(`每日单词 ${daily.date || '日期未存'}（${Array.isArray(daily.ids) ? daily.ids.length : 0} 个）`);
    if (typeof legacy.spelling === 'boolean') bits.push(`拼写练习：${legacy.spelling ? '开启' : '关闭'}`);
    lines.push(`- 补充（zhidu.wordpack.henan.v1）：${bits.join('；')}`);
  }
  lines.push('> 说明：已掌握/学习中按真实字段 mastered / entries[].state 统计；未学数量、逐次复习时间、真实遗忘曲线字段在云存档中不存在，已如实标「该记录未保存」，未编造。');
  lines.push(freshness(row));
  return clip(lines.join('\n'), MAX_TEXT_LONG);
}

// 4) 模考 / 整卷记录
function getMockExams(row: SaveRow, args: any) {
  const { state } = ctxOf(row);
  const rawLimit = Number(args?.limit);
  const limit = Number.isFinite(rawLimit) ? Math.min(20, Math.max(1, Math.round(rawLimit))) : 10;
  const subject = normSubject(args?.subject);
  let all = Array.isArray(state.mockHistory) ? state.mockHistory.filter((m: any) => m && typeof m === 'object') : [];
  all = all.slice().sort((a: any, b: any) => num(b.completedAt) - num(a.completedAt));
  if (subject) all = all.filter((m: any) => m.subject === subject);
  const lines: string[] = ['## 知渡模考 / 整卷记录（新→旧）', ''];
  if (!all.length) {
    lines.push('暂无模考记录。');
    lines.push('');
    lines.push(`- 已检查：state.mockHistory ${subject ? `中「${subj(subject)}」` : ''}暂无记录。`);
    lines.push(freshness(row));
    return clip(lines.join('\n'), MAX_TEXT_LONG);
  }
  const bySub = new Map<string, any>();
  for (const m of all) {
    const s = String(m.subject || 'unknown');
    if (!bySub.has(s)) bySub.set(s, m); // 已按时间倒序，第一条即最近一次
  }
  lines.push(`- 共 ${all.length} 次模考/整卷记录${subject ? `（学科：${subj(subject)}）` : ''}；最近 ${Math.min(limit, all.length)} 次见下。`);
  lines.push(`- 各科最近一次：${[...bySub.entries()].map(([s, m]) => `${subj(s)} ${num(m.totalScore)} / ${num(m.maxScore)} 分（${m.completedAt ? bjDateStr(m.completedAt) : '时间未知'}）`).join('；')}`);
  lines.push('- 说明：云存档按「单科整卷」分别保存模考记录，不同科目记录不合并成一个总分；每条记录的总分即该科得分。');
  lines.push('');
  all.slice(0, limit).forEach((m: any, i: number) => {
    const at = num(m.completedAt, 0);
    lines.push(`### 模考 ${i + 1} · ${at ? bjDateTimeStr(at) : '时间：' + NOT_SAVED} · ${subj(m.subject)}`);
    lines.push(`- 日期：${at ? bjDateTimeStr(at) : NOT_SAVED}`);
    lines.push(`- 科目分数：${subj(m.subject)} ${num(m.totalScore)} / ${num(m.maxScore)} 分`);
    lines.push(`- 总分：${num(m.totalScore)} / ${num(m.maxScore)} 分（单科整卷；不合并多科）`);
    const dur = num(m.durationSec, 0);
    lines.push(`- 用时：${dur > 0 ? `${fmtSecs(dur)}（${Math.round(dur)} 秒）` : NOT_SAVED}`);
    const mb = m.moduleBreakdown && typeof m.moduleBreakdown === 'object' ? m.moduleBreakdown : null;
    const mbEntries = mb ? Object.entries(mb).filter(([, v]: any) => v && typeof v === 'object') : [];
    if (mbEntries.length) {
      const txt = mbEntries.slice(0, 10).map(([k, v]: any) => `${oneLine(k, 24)} ${num(v.earned)}/${num(v.max)}（${pct(num(v.earned), num(v.max))}）`).join('、');
      lines.push(`- 各模块得分率：${txt}`);
    } else {
      lines.push(`- 各模块得分率：${NOT_SAVED}`);
    }
    lines.push(`- 各题型得分率：${NOT_SAVED}（MockExamRecord 只保存模块得分率 moduleBreakdown，没有题型维度）`);
    const weak = Array.isArray(m.weakModules) && m.weakModules.length ? m.weakModules.map((x: any) => oneLine(x, 20)).join('、') : '未标注';
    lines.push(`- 薄弱模块：${weak}`);
    const ansCount = m.answers && typeof m.answers === 'object' ? Object.keys(m.answers).length : 0;
    if (ansCount) lines.push(`- 作答明细：已保存 ${ansCount} 题答案（出于简洁不展开）`);
    lines.push('');
  });
  lines.push('> 说明：模考记录来自 state.mockHistory；各题型得分率在现有记录中未保存，已如实标注为「该记录未保存」。');
  lines.push(freshness(row));
  return clip(lines.join('\n'), MAX_TEXT_LONG);
}

// 5) 学习时段：由作答时间戳推导（知渡未保存显式学习时段）
function getStudySessions(row: SaveRow, args: any) {
  const { state, prefs } = ctxOf(row);
  const rawDays = Number(args?.days);
  const days = Number.isFinite(rawDays) ? Math.min(30, Math.max(1, Math.round(rawDays))) : 7;
  const now = Date.now();
  const start = startOfBjDays(now, days);
  const today = bjDateStr(now);
  const metrics = prefs.metrics && typeof prefs.metrics === 'object' ? prefs.metrics : {};
  const all = attemptsOf(state).filter((a) => a.answeredAt >= start && a.answeredAt <= now + 60000);
  const lines: string[] = [`## 知渡学习时段（最近 ${days} 天：${bjDateStr(start)} ~ ${today}，北京时间）`, ''];
  if (!all.length) {
    lines.push(`暂无记录：最近 ${days} 天没有作答时间戳，无法推导学习时段。`);
    lines.push(freshness(row));
    return clip(lines.join('\n'), MAX_TEXT_LONG);
  }
  const byDay = new Map<string, any[]>();
  for (const a of all) {
    const k = bjDateStr(a.answeredAt);
    const arr = byDay.get(k) || [];
    arr.push(a);
    byDay.set(k, arr);
  }
  const dayKeys = [...byDay.keys()].sort().reverse();
  const missing = dayList(bjDateStr(start), today).filter((d) => !byDay.has(d));
  lines.push(`- 有作答记录 ${dayKeys.length} 天，无记录 ${missing.length} 天${missing.length ? `（无记录日期：${missing.slice().reverse().join('、')}）` : ''}`);
  lines.push('- ⚠️ 知渡当前没有保存显式「学习时段/番茄钟」记录，以下由作答时间（attemptHistory.answeredAt）推导：每天最早/最晚一次作答、首末跨度、相邻作答间隔 ≤30 分钟合并的分段，以及有计时记录的题目秒数合计；仅供分析作息与专注时段，不等同于精确在线时长。');
  lines.push('');
  for (const day of dayKeys) {
    const xs = (byDay.get(day) || []).slice().sort((a, b) => a.answeredAt - b.answeredAt);
    const first = xs[0].answeredAt;
    const last = xs[xs.length - 1].answeredAt;
    const spanMin = (last - first) / 60000;
    const wd = weekdayOf(day);
    lines.push(`### ${day}（${day === today ? '今天 · ' : ''}${wd}）· 由作答时间推导`);
    lines.push(`- 开始 ${bjTimeStr(first)} → 结束 ${bjTimeStr(last)}；首末跨度约 ${fmtSpan(spanMin)}（首末差，含中间休息，非连续学习时长；专注时段看下方分段）；作答 ${xs.length} 题`);
    let secs = 0, timed = 0, correct = 0;
    const subMap = new Map<string, number>();
    const modMap = new Map<string, number>();
    for (const a of xs) {
      const m = metrics[a.id] && typeof metrics[a.id] === 'object' ? metrics[a.id] : null;
      if (m && typeof m.seconds === 'number' && m.seconds > 0) { secs += m.seconds; timed++; }
      if (a.tier === 'mastered' && !m?.guess && !m?.assisted) correct++;
      const sk = subj(a.subject);
      subMap.set(sk, (subMap.get(sk) || 0) + 1);
      const mk = `${sk}·${oneLine(a.moduleName || a.moduleId || '未标模块', 20)}`;
      modMap.set(mk, (modMap.get(mk) || 0) + 1);
    }
    lines.push(`- 计时合计：${secs > 0 ? `${fmtSecs(secs)}（${timed}/${xs.length} 题有秒数记录${timed < xs.length ? '，其余该记录未保存' : ''}）` : NOT_SAVED + '（当天作答均无用时秒数）'}`);
    lines.push(`- 做了什么：${[...subMap.entries()].map(([k, v]) => `${k} ${v} 题`).join('、')}；${[...modMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} ${v} 题`).join('、')}`);
    lines.push(`- 独立正确：${correct}/${xs.length}（${pct(correct, xs.length)}）`);
    const segs: { s: number; e: number; n: number }[] = [];
    for (const a of xs) {
      const cur = segs[segs.length - 1];
      if (cur && a.answeredAt - cur.e <= 30 * 60000) { cur.e = a.answeredAt; cur.n++; }
      else segs.push({ s: a.answeredAt, e: a.answeredAt, n: 1 });
    }
    lines.push(`- 分段（相邻作答间隔 ≤30 分钟合并，${segs.length} 段）：${segs.slice(0, 10).map((g) => `${bjTimeStr(g.s)}–${bjTimeStr(g.e)}（${fmtSpan((g.e - g.s) / 60000)}，${g.n} 题）`).join('；')}`);
    lines.push('');
  }
  lines.push('> 数据说明：以上时段全部「由作答时间推导」，不是 App 显式记录的学习会话。');
  lines.push(freshness(row));
  return clip(lines.join('\n'), MAX_TEXT_LONG);
}

// 6) 一键全量快照：汇总画像、薄弱点、最近 7 天摘要、最近 20 条错题、写作、词汇、模考
async function getFullSnapshot(row: SaveRow): Promise<{ text: string; isError?: boolean }> {
  const now = Date.now();
  const safePart = async (title: string, fn: () => string | Promise<string>): Promise<string> => {
    try {
      const t = await fn();
      return `### ${title}\n\n${t}`;
    } catch (e) {
      return `### ${title}\n\n（该部分生成失败：${oneLine(e instanceof Error ? e.message : e, 80)}）`;
    }
  };
  const digestFn = async () => {
    const d = await getStudyDigest({ days: 7 });
    return d.text;
  };
  const parts: string[] = [];
  parts.push(await safePart('1/7 学情画像与备考档案（来源：state.settings / state.learnerMemory / prefs / extra.personal-study）', () => getProfileOverview(row)));
  parts.push(await safePart('2/7 薄弱点与未掌握题型（来源：state.progressMap / learnerMemory.weakPoints / extra.personal-study）', () => getWeakTopics(row)));
  parts.push(await safePart('3/7 最近 7 天学习摘要（来源：zhidu_daily_digest，缺行回退 zhidu_saves）', digestFn));
  parts.push(await safePart('4/7 最近 20 条错题（来源：state.attemptHistory + prefs.causes + 错题本）', () => getRecentMistakes(row, { limit: 20 }, 4000)));
  parts.push(await safePart('5/7 写作记录（来源：extra.studio.writing / personal-study.essays / state.customNotes）', () => getWritingRecords(row, { limit: 20, offset: 0 })));
  parts.push(await safePart('6/7 词汇本进度（来源：state.vocabBook / extra.wordpack）', () => getVocabProgress(row, { limit: 10 })));
  parts.push(await safePart('7/7 模考/整卷记录（来源：state.mockHistory）', () => getMockExams(row, { limit: 20 })));
  const head = [
    `## 知渡全量学习快照（生成时间 ${bjDateTimeStr(now)} 北京时间）`,
    '',
    '> 本快照汇总 7 个部分，每个部分末尾均自带「数据来源 + 最近更新时间」；「该记录未保存」「暂无记录」均为真实缺失，未做编造。',
  ];
  const text = [head.join('\n'), ...parts].join('\n\n---\n\n');
  // 快照已对各部分分别截断，这里只做整体保护性截断
  return { text: clip(text, MAX_TEXT_SNAPSHOT) };
}

// ---------- 工具清单 ----------
const TOOLS = [
  {
    name: 'get_study_digest',
    description: '读取知渡最近 N 天（1-7，默认 1）的学习摘要。优先读 App 3.17.2 自动上传的「每日学习摘要」当天行（zhidu_daily_digest）：独立正确数/正确率、自评会/半会/不会、各科与模块分布、用时、错题池/未掌握/薄弱点、连续学习天数、距考试；缺当天摘要行时回退读云存档 zhidu_saves 并在末尾标注数据来源。当天没做题会如实输出「今日暂无学习记录（截至 HH:MM）」。适合每晚复盘、或用户问「我今天学了多少/今天学得怎么样」时调用。',
    inputSchema: {
      type: 'object',
      properties: { days: { type: 'integer', minimum: 1, maximum: 7, default: 1, description: '回看最近几天（含今天）；1 表示只看今天（读每日摘要当天行）' } },
      additionalProperties: false,
    },
  },
  {
    name: 'get_study_history',
    description: '逐日读取最近 N 天（1-14，默认 7）每天的学习摘要：每天做题数、独立正确数与正确率、自评分布、错题数、各科分布、用时、摘要生成时间；【没学的日子会显式标出「⛔ 无学习记录」】，并在末尾汇总「需要提醒没学的日期」，便于小豆每晚提醒用户补上缺口。优先读每日学习摘要表 zhidu_daily_digest 区间行，区间内一行都没有时回退云存档按天统计并标注来源。适合用户问「我这周学了几天/断更了几天/最近每天学得怎么样」或定时任务做跟进提醒时调用。',
    inputSchema: {
      type: 'object',
      properties: { days: { type: 'integer', minimum: 1, maximum: 14, default: 7, description: '回看最近几天（含今天），1-14，默认 7' } },
      additionalProperties: false,
    },
  },
  {
    name: 'get_weak_topics',
    description: '读取当前未掌握/薄弱的题型与考点：各模块未掌握题与错题池数量、学情画像里记录的薄弱点（topic + 根因）、错题本未解决错题按模块/错因统计、高频失分题型。适合用户问「我哪里薄弱/该补什么/下一步练什么」时调用。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_recent_mistakes',
    description: '读取最近做错（自评半会/不会）的题目记录：学科、模块、题型、年份题号、自评档位、考点、错因标记、笔记/反思/我的答案；并列出错题本里未解决的错题。适合用户问「最近错哪了/为什么错/复习错题」时调用。',
    inputSchema: {
      type: 'object',
      properties: { limit: { type: 'integer', minimum: 1, maximum: 20, default: 8, description: '返回最近多少条错题（1-20）' } },
      additionalProperties: false,
    },
  },
  {
    name: 'get_exam_countdown',
    description: '计算距 2027 河南专升本考试（默认 2027-03-20，用户备考计划里改过则以设置为准）还有多少天、当前备考阶段（基础/强化/真题/冲刺）、目标院校专业与每日计划。适合用户问「还剩多少天/现在该冲刺还是打基础/备考节奏」时调用。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_profile_overview',
    description: '读取学情画像与备考档案摘要：目标院校/专业/目标分、每日时长与题量目标、学习状态小结、讲解偏好、学习习惯与优势、薄弱点概览、阶段成长教练/词汇本/模考/错题本概况。适合需要了解用户整体情况、给个性化建议或安排计划时调用。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_answer_records',
    description: '【v1.2.0 新增】只读读取知渡「全部答题记录」（state.attemptHistory，新→旧，分页）。可按 days（最近 1-30 天，不传=全部时间）、subject（math=高数 / eng=英语，不传=全部）、module（moduleId 或模块名关键词，如 math_limit / 极限 / 阅读）筛选；limit（1-50，默认 20）+ offset（默认 0）分页，输出总条数、是否还有下一页和 nextOffset。每条含：北京时间、学科、模块、题型、年份题号、我的答案、正确答案、自评（会/半会/不会）、是否猜题/用提示、用时秒数、考点、错因标记、笔记/反思；记录里没有的字段如实写「该记录未保存」，不编造。适合需要逐题分析做题习惯、速度、猜题/提示依赖、错因的个性化诊断。',
    inputSchema: {
      type: 'object',
      properties: {
        days: { type: 'integer', minimum: 1, maximum: 30, description: '只看最近几天（含今天，1-30）；不传=全部时间，不按时间筛选' },
        subject: { type: 'string', enum: ['math', 'eng'], description: '按学科筛选：math=高数，eng=英语；不传=全部学科' },
        module: { type: 'string', description: '按模块筛选：可填 moduleId（如 math_limit、eng_writing）或模块名关键词（如 极限、积分、阅读）' },
        limit: { type: 'integer', minimum: 1, maximum: 50, default: 20, description: '每页条数 1-50，默认 20（上限 50 防爆）' },
        offset: { type: 'integer', minimum: 0, maximum: 1000000, default: 0, description: '跳过前多少条，默认 0；翻下一页时填上一页返回的 nextOffset' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_writing_records',
    description: '【v1.2.0 新增】只读读取知渡「全部写作记录」，合并三个真实来源：Studio 写作练习（extra.zhidu.studio.writing / .saved）、个人作文本（extra.zhidu.personal-study.v1 的 essays）、红宝书 AI 作文批改（state.customNotes，解析「模拟得分 / 扣分点 / 高分替换句 / 改进目标」）。每条含：时间（北京时间）、题目、我的全文、得分、批改意见、扣分点、高分句建议；记录里没有的字段如实写「该记录未保存」。一条都没有时输出「暂无写作记录」（并会提示是否存在未提交草稿）。支持 limit（1-50，默认 20）+ offset 分页。',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'integer', minimum: 1, maximum: 50, default: 20, description: '每页条数 1-50，默认 20' },
        offset: { type: 'integer', minimum: 0, maximum: 100000, default: 0, description: '跳过前多少条，默认 0；翻下一页时填上一页返回的 nextOffset' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_vocab_progress',
    description: '【v1.2.0 新增】只读读取知渡词汇本进度，合并两套词库：App 内置词汇本（state.vocabBook）与单词抽卡（extra.wordpack.learning.v2.henan-zsb），并补充生词本收藏/每日单词概况。输出已掌握、学习中、未学数量（未学在云存档中无字段，会如实标「该记录未保存」）、到期复习数（App 内置词汇本按 App 同款间隔公式计算）、遗忘率估算（按未掌握占比，非真实遗忘曲线）、最近复习/最近加入/最近掌握的词汇列表。适合分析词汇记忆进度与复习安排。',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'integer', minimum: 1, maximum: 30, default: 10, description: '每个词库列出的最近词条数 1-30，默认 10' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_mock_exams',
    description: '【v1.2.0 新增】只读读取知渡模考/整卷记录（state.mockHistory，新→旧）。每次输出：日期（北京时间）、科目、该科分数、总分（单科整卷，不合并多科）、用时、各模块得分率、薄弱模块；「各题型得分率」在现有记录中未保存（只有 moduleBreakdown 模块维度），会如实写「该记录未保存」。无记录时输出「暂无模考记录」。支持 limit（1-20，默认 10）和 subject（math/eng）筛选。',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'integer', minimum: 1, maximum: 20, default: 10, description: '返回最近多少次模考记录（1-20，默认 10）' },
        subject: { type: 'string', enum: ['math', 'eng'], description: '按学科筛选：math=高数，eng=英语；不传=全部' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_study_sessions',
    description: '【v1.2.0 新增】只读读取最近 N 天（1-30，默认 7）的学习时段，用于分析作息与专注时段。知渡没有保存显式学习时段/番茄钟记录，因此完全由作答时间戳（attemptHistory.answeredAt，北京时间）推导并在输出中注明「由作答时间推导」：每天几点开始/几点结束、首末跨度、计时合计（有秒数记录的题目）、做了什么（学科/模块/题量）、独立正确数、相邻作答间隔 ≤30 分钟合并的分段。区间内无作答时间戳时如实输出「暂无记录」。',
    inputSchema: {
      type: 'object',
      properties: {
        days: { type: 'integer', minimum: 1, maximum: 30, default: 7, description: '回看最近几天（含今天），1-30，默认 7' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_full_snapshot',
    description: '【v1.2.0 新增】一键全量学习快照：一次性汇总 7 个部分——学情画像与备考档案、薄弱点与未掌握题型、最近 7 天学习摘要、最近 20 条错题、写作记录、词汇本进度、模考/整卷记录；每个部分末尾都标注该部分的数据来源与最近更新时间，缺失数据如实写「暂无记录 / 该记录未保存」。适合外部 AI 首次接入或需要做全面个性化分析时先调用一次拿到全局上下文。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
];

async function callTool(name: string, args: any): Promise<{ text: string; isError?: boolean }> {
  try {
    // 每日摘要与逐日记录自带数据源（优先 zhidu_daily_digest，缺行回退 zhidu_saves），不需要先读云存档。
    if (name === 'get_study_digest') return await getStudyDigest(args);
    if (name === 'get_study_history') return await getStudyHistory(args);
    const { row, error } = await loadLatestSave();
    if (error) return { text: `读取知渡云存档失败：${error}`, isError: true };
    if (!row) return { text: '知渡云存档里没有找到该用户的任何记录（无记录）。', isError: true };
    switch (name) {
      case 'get_weak_topics': return { text: getWeakTopics(row) };
      case 'get_recent_mistakes': return { text: getRecentMistakes(row, args) };
      case 'get_exam_countdown': return { text: getExamCountdown(row) };
      case 'get_profile_overview': return { text: getProfileOverview(row) };
      case 'get_answer_records': return { text: getAnswerRecords(row, args) };
      case 'get_writing_records': return { text: getWritingRecords(row, args) };
      case 'get_vocab_progress': return { text: getVocabProgress(row, args) };
      case 'get_mock_exams': return { text: getMockExams(row, args) };
      case 'get_study_sessions': return { text: getStudySessions(row, args) };
      case 'get_full_snapshot': return await getFullSnapshot(row);
      default: return { text: `未知工具：${name}。可用工具：${TOOLS.map((t) => t.name).join('、')}`, isError: true };
    }
  } catch (e) {
    return { text: `工具执行出错：${oneLine(e instanceof Error ? e.message : e, 100)}`, isError: true };
  }
}

// ---------- JSON-RPC 分发 ----------
async function handleRpc(msg: any): Promise<{ body: any | null; status: number }> {
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return { body: rpcError(msg?.id, -32600, 'Invalid Request'), status: 400 };
  }
  const { id, method, params } = msg;
  const isNotification = id === undefined || id === null;
  if (method.startsWith('notifications/')) return { body: null, status: 202 };
  if (isNotification) return { body: null, status: 202 };

  if (method === 'initialize') {
    const asked = typeof params?.protocolVersion === 'string' ? params.protocolVersion : '';
    return {
      body: {
        jsonrpc: '2.0', id,
        result: {
          protocolVersion: PROTOCOLS.includes(asked) ? asked : DEFAULT_PROTOCOL,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
          instructions: '知渡（河南专升本刷题 App）只读学习数据，共 12 个只读工具（原 6 个 + v1.2.0 新增 6 个：get_answer_records、get_writing_records、get_vocab_progress、get_mock_exams、get_study_sessions、get_full_snapshot），不会修改任何数据。每日摘要（get_study_digest、get_study_history）优先读 App 3.17.2 起自动上传的 zhidu_daily_digest 表，缺行才回退 zhidu_saves 并在末尾标注数据来源；其余工具读最新云存档。学习时段由作答时间推导并在输出中注明。没学的日子会明确标出。无记录时请如实说「无记录 / 暂无记录 / 该记录未保存」，不要编造。',
        },
      },
      status: 200,
    };
  }
  if (method === 'ping') return { body: { jsonrpc: '2.0', id, result: {} }, status: 200 };
  if (method === 'tools/list') return { body: { jsonrpc: '2.0', id, result: { tools: TOOLS } }, status: 200 };
  if (method === 'tools/call') {
    const name = typeof params?.name === 'string' ? params.name : '';
    const args = params?.arguments && typeof params.arguments === 'object' ? params.arguments : {};
    if (!name) return { body: rpcError(id, -32602, '缺少工具名 name'), status: 200 };
    const out = await callTool(name, args);
    return {
      body: { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: out.text }], ...(out.isError ? { isError: true } : {}) } },
      status: 200,
    };
  }
  if (method === 'resources/list') return { body: { jsonrpc: '2.0', id, result: { resources: [] } }, status: 200 };
  if (method === 'prompts/list') return { body: { jsonrpc: '2.0', id, result: { prompts: [] } }, status: 200 };
  return { body: rpcError(id, -32601, `Method not found: ${method}`), status: 200 };
}

Deno.serve(async (req: Request) => {
  const method = req.method.toUpperCase();
  if (method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (method === 'GET' || method === 'HEAD') {
    return json({ error: 'Method Not Allowed：本端点仅支持 POST（无状态 Streamable HTTP，不提供 SSE 流）。鉴权方式：Authorization: Bearer <知渡只读令牌>' }, 405, { Allow: 'POST, OPTIONS' });
  }
  if (method !== 'POST') return json({ error: 'Method Not Allowed' }, 405, { Allow: 'POST, OPTIONS' });

  const expected = (Deno.env.get('ZHIDU_MCP_TOKEN') || '').trim();
  if (!expected) return json(rpcError(null, -32002, 'Server not configured: ZHIDU_MCP_TOKEN 未设置'), 503);
  const auth = req.headers.get('authorization') || '';
  const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
  if (!m || !safeEqual(m[1].trim(), expected)) {
    return json(rpcError(null, -32001, 'Unauthorized：需要 Authorization: Bearer <知渡只读令牌>'), 401, { 'WWW-Authenticate': 'Bearer realm="zhidu-mcp"' });
  }

  let body: any;
  try { body = await req.json(); } catch {
    return json(rpcError(null, -32700, 'Parse error：请求体不是合法 JSON'), 400);
  }
  if (Array.isArray(body)) {
    const outs = [];
    for (const one of body) {
      const r = await handleRpc(one);
      if (r.body) outs.push(r.body);
    }
    return outs.length ? json(outs, 200) : new Response(null, { status: 202, headers: CORS });
  }
  const out = await handleRpc(body);
  if (!out.body) return new Response(null, { status: 202, headers: CORS });
  return json(out.body, out.status);
});