import {questionSource} from './questionSource'
import {parseModelJson} from './modelJson'
import type { Question, Subject } from '../types/question'
import type { AppState, AttemptRecord } from '../types/storage'
import { review } from './tutor'

export interface DailySummaryData {
  dateLabel: string
  totalCount: number
  masteredCount: number
  halfCount: number
  forgotCount: number
  mathCount: number
  engCount: number
  modulesHit: Array<{ name: string; count: number; mastered: number; subject: Subject }>
  weakModules: string[]
  highlights: string[]
  rawItems: Array<{ subject: Subject; label: string; tier: string }>
}

export interface DailyPlanContent {
  summaryPoints: string[]
  biggestGap: string
  tomorrowPlan: string[]
  encouragement: string
  source: 'ai' | 'local'
}

export function startOfLocalDay(ts = Date.now()): number {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export function collectTodaySummary(state: AppState, bank: Question[], now = Date.now()): DailySummaryData {
  const start = startOfLocalDay(now)
  const end = start + 24 * 3600 * 1000
  const all = (state.attemptHistory || []).filter((a) => a.answeredAt >= start && a.answeredAt < end)
  // Deduplicate by questionId keeping the latest attempt so repeated reviews count as one question's latest status
  const byQ = new Map<string, AttemptRecord>()
  for (const a of [...all].sort((x, y) => x.answeredAt - y.answeredAt)) byQ.set(a.questionId, a)
  const latest = Array.from(byQ.values())
  const masteredCount = latest.filter((a) => a.tier === 'mastered').length
  const halfCount = latest.filter((a) => a.tier === 'half').length
  const forgotCount = latest.filter((a) => a.tier === 'forgot').length
  const mathCount = all.filter((a) => a.subject === 'math').length
  const engCount = all.filter((a) => a.subject === 'eng').length

  const modMap = new Map<string, { name: string; count: number; mastered: number; missed: number; subject: Subject }>()
  for (const a of all) {
    const cur = modMap.get(a.moduleId) || { name: a.moduleName, count: 0, mastered: 0, missed: 0, subject: a.subject }
    cur.count += 1
    if (a.tier === 'mastered') cur.mastered += 1
    else cur.missed += 1
    modMap.set(a.moduleId, cur)
  }
  const mods = Array.from(modMap.values()).sort((a, b) => b.count - a.count)
  const modulesHit = mods.map((m) => ({ name: m.name, count: m.count, mastered: m.mastered, subject: m.subject }))
  const weakModules = [...mods].filter((m) => m.missed > 0).sort((a, b) => b.missed - a.missed).slice(0, 3).map((m) => `${m.name}（错/卡 ${m.missed} 次）`)

  const nameMap = new Map(bank.map((q) => [q.id, q]))
  const rawItems = all.slice(-40).map((a) => {
    const q = nameMap.get(a.questionId)
    return {
      subject: a.subject,
      label: `${q ? questionSource(q,true) + '·第' + q.number + '题' : a.moduleName}${a.moduleName ? '·' + a.moduleName : ''}`,
      tier: a.tier === 'mastered' ? '掌握' : a.tier === 'half' ? '半会' : '未掌握',
    }
  })

  const highlights: string[] = []
  if (all.length) {
    const top = mods[0]
    highlights.push(`今天共作答 ${all.length} 题次（覆盖 ${byQ.size} 道不同题目），其中完全掌握 ${masteredCount} 题。`)
    highlights.push(`数学练了 ${mathCount} 题次、英语练了 ${engCount} 题次，重点投入在「${top.name}」（${top.count} 题次）。`)
  }
  const examDate = state.settings?.preparation?.examDate
  const daysLeft = examDate ? Math.max(0, Math.ceil((new Date(examDate).getTime() - now) / 86400000)) : undefined
  const d = new Date(now)
  const dateLabel = `${d.getMonth() + 1}月${d.getDate()}日` + (daysLeft !== undefined ? ` · 距考试约 ${daysLeft} 天` : '')

  return {
    dateLabel,
    totalCount: all.length,
    masteredCount,
    halfCount,
    forgotCount,
    mathCount,
    engCount,
    modulesHit: modulesHit.slice(0, 8),
    weakModules,
    highlights,
    rawItems,
  }
}

function safeJson(text: string): Partial<DailyPlanContent> | null {
  const m = text.match(/\{[\s\S]*\}/)
  if (!m) return null
  try {
    const parsed = parseModelJson(m[0])
    if (!parsed || typeof parsed !== 'object') return null
    return parsed as Partial<DailyPlanContent>
  } catch {
    return null
  }
}

export function buildLocalDailyContent(today: DailySummaryData): DailyPlanContent {
  if (!today.totalCount) {
    return {
      summaryPoints: ['今天还没有新的做题记录，先把最难启动的第一小步迈出去。', '可以从「专项练习」里性价比最高的小模块先刷 10 道题热身。'],
      biggestGap: '今天尚未产生作答数据，缺少定位薄弱点的依据。',
      tomorrowPlan: [
        '热身（15 分钟）：从最常考、好得分的专项先刷 10 道基础题进入状态。',
        '主攻（45 分钟）：选「重点突破」层一个模块做 12–15 道真题，错题当场写下错因。',
        '复盘（15 分钟）：回看今天的错题标记，合上解析口头讲一遍关键一步。',
      ],
      encouragement: '不求一口吃成胖子，明天先把第一组题做出来就是赢。',
      source: 'local',
    }
  }
  const topMods = today.modulesHit.slice(0, 2).map((m) => `${m.name}（${m.count} 题次，掌握 ${m.mastered}）`).join('、')
  const weak = today.weakModules.length ? today.weakModules.join('、') : '暂未发现明显高频失分板块'
  const weakName = today.modulesHit.length ? today.modulesHit.slice().sort((a, b) => (a.mastered / Math.max(1, a.count)) - (b.mastered / Math.max(1, b.count)))[0].name : '错题回看'
  return {
    summaryPoints: [
      `今日共作答 ${today.totalCount} 题次，覆盖 ${new Set(today.rawItems.map((r) => r.label)).size} 道左右题目，完全掌握 ${today.masteredCount} 题、半会 ${today.halfCount} 题、未掌握 ${today.forgotCount} 题。`,
      `精力主要投向：${topMods}。`,
      `当前最需要补的失分点：${weak}。`,
    ],
    biggestGap: today.forgotCount > 0
      ? `今天有 ${today.forgotCount} 题标记为未掌握，集中在「${weakName}」，属于优先要堵住的漏洞。`
      : `半会题有 ${today.halfCount} 题，说明思路还不完全稳，需要复讲巩固。`,
    tomorrowPlan: [
      `第一组（30 分钟）：针对「${weakName}」的「必须拿满分」层重刷 10–12 题，错题必须手写一步原因。`,
      `第二组（40 分钟）：在性价比最高的一个专项里做 12 道真题，限时完成，做完立刻核对解析。`,
      `第三组（20 分钟）：把今天标记为「半会 / 未掌握」的题目盖住答案重做一遍，卡住的写进思路框问老师。`,
      '睡前 5 分钟：口头复述今天最卡的 1 个公式或固定搭配。',
    ],
    encouragement: '把今天卡住的点弄懂一道是一道，稳步往公办 120 分靠拢！',
    source: 'local',
  }
}

export async function generateDailyContent(settings: Parameters<typeof review>[0], today: DailySummaryData, signal: AbortSignal): Promise<DailyPlanContent> {
  const fallback = buildLocalDailyContent(today)
  if (!settings?.api) return fallback
  const system = [
    '你是河南专升本备考规划师，学生目标公办院校、总分 120 分左右。',
    '请根据学生今天的真实做题数据，生成简明、具体、可执行的今日总结与明日规划。',
    '严格只输出一个 JSON 对象，不要 markdown 代码块，不要多余文字，字段为：',
    '{"summaryPoints":["3条到位的今日学习总结，每条不超过45字"],"biggestGap":"一句话指出明天最该补的漏洞(不超过50字)","tomorrowPlan":["4条具体的明日学习安排，每条写明时长与题量，不超过45字"],"encouragement":"一句真诚不鸡汤的鼓励，不超过28字"}',
  ].join('\n')
  const prompt = [
    `日期信息：${today.dateLabel}`,
    `今日作答总题次：${today.totalCount}；完全掌握 ${today.masteredCount} 题，半会 ${today.halfCount} 题，未掌握 ${today.forgotCount} 题。`,
    `数学作答 ${today.mathCount} 题次，英语作答 ${today.engCount} 题次。`,
    `各专项投入：${today.modulesHit.map((m) => `${m.name}${m.count}题次(掌握${m.mastered})`).join('；') || '无'}`,
    `薄弱失分专项：${today.weakModules.join('；') || '无明显集中失分'}`,
    `题目明细抽样：${today.rawItems.slice(-18).map((r) => `${r.subject === 'math' ? '数' : '英'}${r.label}(${r.tier})`).join('，')}`,
  ].join('\n')
  try {
    const out = await review(settings, system, prompt, '', signal)
    const parsed = safeJson(out)
    if (!parsed || !Array.isArray(parsed.summaryPoints) || !Array.isArray(parsed.tomorrowPlan)) return fallback
    return {
      summaryPoints: parsed.summaryPoints.map(String).filter(Boolean).slice(0, 4),
      biggestGap: String(parsed.biggestGap || fallback.biggestGap).slice(0, 120),
      tomorrowPlan: parsed.tomorrowPlan.map(String).filter(Boolean).slice(0, 5),
      encouragement: String(parsed.encouragement || fallback.encouragement).slice(0, 60),
      source: 'ai',
    }
  } catch {
    return fallback
  }
}

export function buildShareText(today: DailySummaryData, content: DailyPlanContent): string {
  const lines = [
    `【知渡 · 今日学习日报】${today.dateLabel}`,
    '',
    '📌 今日总结',
    ...content.summaryPoints.map((s, i) => `${i + 1}. ${s}`),
    '',
    `🎯 最该补的漏洞：${content.biggestGap}`,
    '',
    '📅 明日规划',
    ...content.tomorrowPlan.map((s, i) => `${i + 1}. ${s}`),
    '',
    `💪 ${content.encouragement}`,
  ]
  return lines.join('\n')
}

const NO_LINE_START = '，。！？；：、”’）】》」』…'
function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const out: string[] = []
  const paragraphs = String(text || '').split(/\r?\n/).filter((s) => s.trim().length > 0)
  for (const p of paragraphs.length ? paragraphs : ['']) {
    let line = ''
    for (const ch of Array.from(p.trim())) {
      const test = line + ch
      if (ctx.measureText(test).width > maxWidth && line) {
        if (NO_LINE_START.includes(ch)) {
          line = test
          continue
        }
        out.push(line)
        line = ch
      } else {
        line = test
      }
    }
    if (line) out.push(line)
  }
  return out.length ? out : ['']
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

const DS_BLUE = '#4D6BFE'
const DS_BLUE_SOFT = '#EEF3FF'
const INK = '#111827'
const BODY = '#374151'
const MUTED = '#6B7280'
const LINE = '#ECEEF3'
const CARD = '#F6F8FC'
const FONT = '"PingFang SC","Microsoft YaHei",sans-serif'

/** Minimal whale mark in DeepSeek brand blue, matching the clean DS identity. */
function drawWhaleMark(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  roundRect(ctx, x, y, s, s, s * 0.28)
  ctx.fillStyle = DS_BLUE
  ctx.fill()
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(s / 48, s / 48)
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.moveTo(9, 25)
  ctx.bezierCurveTo(10, 15, 23, 12, 32, 17)
  ctx.bezierCurveTo(35, 13, 39, 12, 41, 12)
  ctx.bezierCurveTo(40, 15, 39, 17, 40, 19)
  ctx.bezierCurveTo(41, 21, 41, 25, 38, 28)
  ctx.bezierCurveTo(32, 34, 17, 35, 11, 30)
  ctx.bezierCurveTo(9, 29, 8, 27, 9, 25)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = DS_BLUE
  ctx.beginPath()
  ctx.arc(19, 23, 1.8, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

/** DeepSeek-style clean white poster: black text, #4D6BFE accents, light gray cards, no neon gradients. */
export async function renderDailyPoster(today: DailySummaryData, content: DailyPlanContent): Promise<string> {
  const W = 1080
  const pad = 64
  const contentW = W - pad * 2
  const textX = pad + 48
  const textMaxW = contentW - 48
  const lineH = 58

  const layoutAndDraw = (target: HTMLCanvasElement, measureOnly: boolean): number => {
    target.width = W
    const ctx = target.getContext('2d')!
    if (!measureOnly) {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, W, target.height || 2000)
    }
    const txt = (s: string, x: number, y: number, font: string, color: string) => {
      ctx.font = font
      if (!measureOnly) { ctx.fillStyle = color; ctx.fillText(s, x, y) }
    }
    const rrect = (x: number, y: number, w: number, h: number, r: number, color: string) => {
      roundRect(ctx, x, y, w, h, r)
      if (!measureOnly) { ctx.fillStyle = color; ctx.fill() }
    }
    const hline = (y: number) => {
      if (!measureOnly) { ctx.fillStyle = LINE; ctx.fillRect(pad, y, contentW, 2) }
    }
    const sectionTitle = (title: string, bodyOffset = 88) => {
      rrect(pad, y, 8, 32, 4, DS_BLUE)
      txt(title, pad + 24, y + 28, `bold 36px ${FONT}`, INK)
      y += bodyOffset
    }

    ctx.font = `32px ${FONT}`
    const planLines = content.tomorrowPlan.map((t) => wrapLines(ctx, t, textMaxW))
    ctx.font = `32px ${FONT}`
    const sumLines = content.summaryPoints.map((t) => wrapLines(ctx, t, textMaxW))
    const gapLines = wrapLines(ctx, content.biggestGap, contentW - 68)
    const encourageLines = wrapLines(ctx, content.encouragement, contentW - 56).slice(0, 3)

    let y = 0
    // Brand row
    y = 92
    if (!measureOnly) drawWhaleMark(ctx, pad, y - 32, 44)
    txt('知渡', pad + 58, y + 2, `bold 32px ${FONT}`, INK)
    txt('今日学习日报', pad + 138, y + 2, `26px ${FONT}`, MUTED)
    txt('河南专升本', W - pad - 128, y + 2, `25px ${FONT}`, MUTED)

    // Main date title
    y += 78
    const datePart = (today.dateLabel || '').split('·')[0].trim() || `${new Date().getMonth() + 1}月${new Date().getDate()}日`
    txt(`${datePart} 学习复盘`, pad, y, `bold 60px ${FONT}`, INK)
    const subPart = (today.dateLabel || '').includes('·') ? today.dateLabel.split('·').slice(1).join('·').trim() : ''
    if (subPart) {
      y += 50
      txt(subPart, pad, y, `29px ${FONT}`, MUTED)
    }
    y += 42
    hline(y)
    y += 38

    // 4 light-gray stat tiles
    const tiles = [
      { label: '今日题次', value: String(today.totalCount), accent: false },
      { label: '完全掌握', value: String(today.masteredCount), accent: true },
      { label: '数学 / 英语', value: `${today.mathCount} / ${today.engCount}`, accent: false },
      { label: '待巩固', value: String(today.forgotCount), accent: false },
    ]
    const tw = (contentW - 36) / 4
    tiles.forEach((t, i) => {
      const x = pad + i * (tw + 12)
      rrect(x, y, tw, 152, 20, CARD)
      const fontSize = t.value.length > 4 ? 40 : 50
      txt(t.value, x + 22, y + 80, `bold ${fontSize}px ${FONT}`, t.accent ? DS_BLUE : INK)
      txt(t.label, x + 22, y + 124, `24px ${FONT}`, MUTED)
    })
    y += 152 + 26

    // Modules covered
    sectionTitle('今日练习专项', 58)
    if (today.modulesHit.length) {
      let x = pad
      const chipH = 58, chipGap = 14
      for (const m of today.modulesHit.slice(0, 6)) {
        ctx.font = `27px ${FONT}`
        const label = `${m.name} · ${m.count}题`
        const w = Math.min(contentW, ctx.measureText(label).width + 40)
        if (x > pad && x + w > W - pad) { x = pad; y += chipH + chipGap }
        rrect(x, y, w, chipH, 29, DS_BLUE_SOFT)
        txt(label, x + 20, y + 39, `27px ${FONT}`, DS_BLUE)
        x += w + chipGap
      }
      y += chipH + 8
    } else {
      txt('今天还没有刷题记录，明天从一道好题开始。', pad, y + 28, `29px ${FONT}`, MUTED)
      y += 76
    }
    y += 28

    // Summary points
    sectionTitle('今日总结')
    sumLines.forEach((arr) => {
      txt('•', pad + 6, y, `bold 32px ${FONT}`, DS_BLUE)
      arr.forEach((line) => {
        txt(line, textX, y, `32px ${FONT}`, BODY)
        y += lineH
      })
      y += 8
    })
    y += 24

    // Biggest gap card
    sectionTitle('最需要补的漏洞', 58)
    const cardTop = y
    const gapH = gapLines.length * lineH + 20
    rrect(pad, cardTop, contentW, gapH, 18, '#F4F7FF')
    rrect(pad, cardTop, 6, gapH, 3, DS_BLUE)
    gapLines.forEach((l, idx) => {
      txt(l, pad + 32, cardTop + 47 + idx * lineH, `31px ${FONT}`, BODY)
    })
    y = cardTop + gapH + 32

    // Tomorrow plan numbered circles
    sectionTitle('明日学习规划')
    planLines.forEach((arr, i) => {
      if (!measureOnly) {
        ctx.beginPath()
        ctx.arc(pad + 18, y - 12, 19, 0, Math.PI * 2)
        ctx.fillStyle = DS_BLUE_SOFT
        ctx.fill()
      }
      const numStr = String(i + 1)
      txt(numStr, pad + 18 - (numStr.length > 1 ? 10 : 6), y - 5, `bold 24px ${FONT}`, DS_BLUE)
      arr.forEach((line) => {
        txt(line, textX, y, `32px ${FONT}`, INK)
        y += lineH
      })
      y += 8
    })
    y += 28

    // Encouragement box
    const encH = encourageLines.length * 48 + 36
    rrect(pad, y, contentW, encH, 18, CARD)
    encourageLines.forEach((l, i) => {
      txt(l, pad + 28, y + 46 + i * 48, `28px ${FONT}`, BODY)
    })
    y += encH + 42
    hline(y)
    y += 58
    if (!measureOnly) drawWhaleMark(ctx, pad, y - 30, 36)
    txt('知渡 · 专升本刷题陪练', pad + 48, y - 2, `24px ${FONT}`, MUTED)
    txt('把每一天的错题，变成明天的分数', W - pad - 412, y - 2, `23px ${FONT}`, '#9CA3AF')
    return y + 64
  }

  const measureCanvas = document.createElement('canvas')
  const totalH = layoutAndDraw(measureCanvas, true)
  const c = document.createElement('canvas')
  c.width = W
  c.height = Math.ceil(totalH)
  layoutAndDraw(c, false)
  return c.toDataURL('image/png')
}
