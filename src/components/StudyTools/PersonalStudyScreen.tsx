import {Studio,Mistakes} from '../Studio'
import {SheetSelect} from "../Sheets"
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Subject, Question } from '../../types/question'
import type { AttemptRecord } from '../../types/storage'
import { EssayReview } from '../EssayReview'
import { RegionDiagram } from '../questions/RegionDiagram'
import { MathText } from '../MathText'
import { useCoach } from '../Coach'
import {
  MATH_ERROR_TAGS,
  MATH_MODULE_OPTIONS,
  PERSONAL_STUDY_KEY,
  avoid,
  blankEssay,
  buildEssayReviewPrompt,
  checkSteps,
  daysUntilDate,
  drillFormula,
  drillModuleOf,
  examReply,
  expected,
  isManualMistake,
  isPhraseDue,
  makeDrill,
  mathValuesEqual,
  normalizeEnglishCompare,
  parseMathInput,
  readPersonalStudy,
  reviewRows,
  specificCheckAction,
  stepNames,
  variantOf,
  weekKey,
  type Drill,
  type DrillFamily,
  type ManualMistake,
  type PersonalEssay,
  type PersonalMistake,
  type PersonalStudySaved,
} from '../../lib/personalStudy'

type Mode = 'calculation' | 'writing' | 'exam'

const DRILL_TABS: { family: DrillFamily; label: string }[] = [
  { family: 'derivative', label: '多项式求导' },
  { family: 'integral', label: '基础定积分' },
  { family: 'integral_bounds', label: '负下限积分(符号坑)' },
  { family: 'chain_deriv', label: '复合求导(内层坑)' },
]

export function PersonalStudyScreen({
  mode,
  subject,
  bank,
  history,
  onClose,
}: {
  mode: Mode
  subject: Subject
  bank: Question[]
  history: AttemptRecord[]
  onClose: () => void
}) {
  const [classic,toggleClassic]=useState(false)
  const coach = useCoach()
  const [data, setData] = useState<PersonalStudySaved>(() => readPersonalStudy())
  const dataRef = useRef<PersonalStudySaved>(data)
  dataRef.current = data

  const [notice, setNotice] = useState('')
  const [drill, setDrill] = useState<Drill>(() => makeDrill('derivative', Date.now() % 100000))
  const [answers, setAnswers] = useState<string[]>(['', '', '', ''])
  const [selectedTag, setSelectedTag] = useState<string>('运算粗心')
  const [lastWrongId, setLastWrongId] = useState<string | null>(null)
  const [replay, setReplay] = useState<{ id: string; phase: 'step' | 'variant' } | null>(null)
  const [manualInput, setManualInput] = useState('')
  const [showManualForm, setShowManualForm] = useState(false)
  const [mRef, setMRef] = useState('')
  const [mMod, setMMod] = useState<string>(MATH_MODULE_OPTIONS[0].id)
  const [mStep, setMStep] = useState('')
  const [mTag, setMTag] = useState<string>(MATH_ERROR_TAGS[0])
  const [mWrong, setMWrong] = useState('')
  const [mCorrect, setMCorrect] = useState('')
  const [mVarQ, setMVarQ] = useState('')
  const [mVarA, setMVarA] = useState('')

  const currentWeek = weekKey()
  const [activeWeek, setActiveWeek] = useState(currentWeek)
  const samples = useMemo(()=>bank.filter(q=>q.subject==='eng' && q.questionType==='writing' && q.hasVerifiedAnswer===false).sort((a,b)=>b.year-a.year),[bank])
  const [sampleIndex,selectSample]=useState(0)
  const sample=samples[sampleIndex]
  const [phraseFilter, setPhraseFilter] = useState<'due' | 'all'>('all')
  const [recallOpen, setRecallOpen] = useState<Record<string, boolean>>({})
  const [recallDraft, setRecallDraft] = useState<Record<string, string>>({})
  const [recallChecked, setRecallChecked] = useState<Record<string, { attempt: string; match: boolean }>>({})

  const backRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    backRef.current?.focus()
  }, [])

  const change = (fn: (s: PersonalStudySaved) => PersonalStudySaved) => {
    const next = fn(dataRef.current)
    dataRef.current = next
    setData(next)
    try {
      localStorage.setItem(PERSONAL_STUDY_KEY, JSON.stringify(next))
    } catch {
      setNotice('当前设备未能保存这条记录，请不要关闭页面。')
    }
  }

  const essay: PersonalEssay = data.essays[activeWeek] || blankEssay()
  const essayPatch = (patch: Partial<PersonalEssay>) =>
    change((s) => {
      const existing = s.essays[activeWeek] || blankEssay()
      return {
        ...s,
        essays: {
          ...s.essays,
          [activeWeek]: { ...existing, ...patch, updatedAt: Date.now() },
        },
      }
    })

  const practice = replay ? data.mistakes.find((m) => m.id === replay.id) : undefined
  const names = stepNames(drill)
  const formula = drillFormula(drill)

  function newDrill(f: DrillFamily, seed = Date.now() % 100000) {
    setDrill(makeDrill(f, seed))
    setAnswers(['', '', '', ''])
    setLastWrongId(null)
    setNotice('')
  }

  function submitDrill() {
    if (practice && !isManualMistake(practice) && replay?.phase === 'step') {
      const n = practice.index
      const parsed = parseMathInput(answers[n] || '')
      if (parsed === null) {
        setNotice(`先填写第 ${n + 1} 步「${stepNames(practice.drill)[n]}」，未填写不会判错。`)
        return
      }
      if (!mathValuesEqual(parsed, expected(practice.drill)[n])) {
        setNotice(`这一步还需要再算一次。${avoid(practice.drill, n)}`)
        return
      }
      const nextVariant = variantOf(practice.drill)
      setDrill(nextVariant)
      setAnswers(['', '', '', ''])
      setReplay({ id: practice.id, phase: 'variant' })
      setNotice('原错步已重做正确！现在用一道同类变式验收。')
      return
    }

    const i = checkSteps(drill, answers)
    if (i < 0) {
      if (practice && replay?.phase === 'variant') {
        change((s) => ({
          ...s,
          mistakes: s.mistakes.map((m) =>
            m.id === practice.id ? { ...m, resolved: true, resolvedAt: Date.now() } : m
          ),
        }))
        setReplay(null)
        setNotice('同类变式通过，原错步已标记为「已改正」。')
      } else {
        setNotice('四步都算对了，节奏很稳。')
      }
      return
    }
    if (!answers[i]?.trim()) {
      setNotice(`先填写第 ${i + 1} 步「${names[i]}」，不会把未提交的步骤判成错题。`)
      return
    }
    if (!replay) {
      const id = `${drill.id}-${i}`
      const mod = drillModuleOf(drill.family)
      const mistake: PersonalMistake = {
        id,
        source: 'drill',
        drill,
        index: i,
        wrong: answers[i].trim(),
        resolved: false,
        errorTag: selectedTag,
        moduleId: mod.id,
        moduleName: mod.name,
        createdAt: Date.now(),
      }
      change((s) => ({
        ...s,
        mistakes: [mistake, ...s.mistakes.filter((m) => m.id !== id)].slice(0, 200),
      }))
      setLastWrongId(id)
    }
    setNotice(`错在第 ${i + 1} 步「${names[i]}」。正确值是 ${expected(drill)[i]}。${avoid(drill, i)}`)
  }

  function submitManualReplay() {
    if (!practice || !isManualMistake(practice) || !replay) return
    if (replay.phase === 'step') {
      const got = manualInput.trim()
      if (!got) {
        setNotice('先填写你重做这一步的结果。')
        return
      }
      if (normalizeEnglishCompare(got) !== normalizeEnglishCompare(practice.correctStep)) {
        setNotice(`和正确写法「${practice.correctStep}」还不一致，对照错因再核对一次。`)
        return
      }
      setManualInput('')
      if (practice.variantPrompt && practice.variantAnswer) {
        setReplay({ id: practice.id, phase: 'variant' })
        setNotice('原错步已重做正确！再做一道同类变式验证。')
      } else {
        change((s) => ({
          ...s,
          mistakes: s.mistakes.map((m) =>
            m.id === practice.id ? { ...m, resolved: true, resolvedAt: Date.now() } : m
          ),
        }))
        setReplay(null)
        setNotice('原错步已重做正确，标记为「已改正」。')
      }
      return
    }
    if (replay.phase === 'variant') {
      const got = manualInput.trim()
      if (!got) {
        setNotice('先填写同类变式结果。')
        return
      }
      const pGot = parseMathInput(got)
      const pExp = parseMathInput(practice.variantAnswer || '')
      const ok =
        pGot !== null && pExp !== null
          ? mathValuesEqual(pGot, pExp)
          : normalizeEnglishCompare(got) === normalizeEnglishCompare(practice.variantAnswer || '')
      if (!ok) {
        setNotice(`变式结果还不对，检查这一步：${specificCheckAction('math', { errorTag: practice.errorTag, moduleId: practice.moduleId, hasStep: true })}`)
        return
      }
      setManualInput('')
      change((s) => ({
        ...s,
        mistakes: s.mistakes.map((m) =>
          m.id === practice.id ? { ...m, resolved: true, resolvedAt: Date.now() } : m
        ),
      }))
      setReplay(null)
      setNotice('同类变式通过，原错步已标记为「已改正」。')
    }
  }

  function addManualMistake(e: React.FormEvent) {
    e.preventDefault()
    if (!mRef.trim() || !mStep.trim() || !mWrong.trim() || !mCorrect.trim()) {
      setNotice('请填全题目来源、错在第几步、当时错的写法和正确写法。')
      return
    }
    const mod = MATH_MODULE_OPTIONS.find((x) => x.id === mMod) || MATH_MODULE_OPTIONS[0]
    const entry: ManualMistake = {
      id: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      source: 'manual',
      questionRef: mRef.trim(),
      moduleId: mod.id,
      moduleName: mod.name,
      stepLabel: mStep.trim(),
      errorTag: mTag,
      wrong: mWrong.trim(),
      correctStep: mCorrect.trim(),
      ...(mVarQ.trim() ? { variantPrompt: mVarQ.trim() } : {}),
      ...(mVarA.trim() ? { variantAnswer: mVarA.trim() } : {}),
      resolved: false,
      createdAt: Date.now(),
    }
    change((s) => ({ ...s, mistakes: [entry, ...s.mistakes].slice(0, 200) }))
    setMRef('')
    setMStep('')
    setMWrong('')
    setMCorrect('')
    setMVarQ('')
    setMVarA('')
    setShowManualForm(false)
    setNotice('已记下首刷错步，可随时在下方「重做这一步」。')
  }

  function tagMistake(id: string, tag: string) {
    change((s) => ({
      ...s,
      mistakes: s.mistakes.map((m) => (m.id === id ? { ...m, errorTag: tag } : m)),
    }))
  }

  // Calc summary stats
  const calcStats = useMemo(() => {
    const unresolved = data.mistakes.filter((m) => !m.resolved)
    const resolved = data.mistakes.length - unresolved.length
    const byTag = new Map<string, number>()
    const byMod = new Map<string, number>()
    for (const m of unresolved) {
      if (m.errorTag) byTag.set(m.errorTag, (byTag.get(m.errorTag) || 0) + 1)
      const name = isManualMistake(m) ? m.moduleName : m.moduleName || drillModuleOf(m.drill.family).name
      byMod.set(name, (byMod.get(name) || 0) + 1)
    }
    for (const h of history) {
      if (h.subject === 'math' && h.tier !== 'mastered') {
        byMod.set(h.moduleName, (byMod.get(h.moduleName) || 0) + 1)
      }
    }
    const topTag = [...byTag.entries()].sort((a, b) => b[1] - a[1])[0]
    const topMod = [...byMod.entries()].sort((a, b) => b[1] - a[1])[0]
    return { unresolved: unresolved.length, resolved, topTag, topMod }
  }, [data.mistakes, history])

  // Essay weeks & phrase bank
  const weekOptions = useMemo(() => {
    return [...new Set([currentWeek,currentWeek+'#2', ...Object.keys(data.essays)])].sort((a, b) => b.localeCompare(a))
  }, [currentWeek, data.essays])

  const allPhrases = useMemo(() => {
    return Object.entries(data.essays)
      .sort(([a], [b]) => b.localeCompare(a))
      .flatMap(([wk, e]) =>
        (e.phrases || [])
          .map((v, i) => ({
            ...v,
            uid: `${wk}-${i}`,
            week: wk,
            due: isPhraseDue(v, wk.split('#')[0], currentWeek),
            fallbackExample: v.example?.trim() || e.example?.trim() || '',
          }))
          .filter((v) => v.meaning.trim() && v.english.trim())
      )
  }, [data.essays, currentWeek])

  const visiblePhrases = phraseFilter === 'due' ? allPhrases.filter((p) => p.due) : allPhrases

  function checkRecall(uid: string, wk: string, english: string) {
    const attempt = (recallDraft[uid] || '').trim()
    if (!attempt) {
      setNotice('先试着写出英文，再点核对。')
      return
    }
    const match = normalizeEnglishCompare(attempt) === normalizeEnglishCompare(english)
    setRecallChecked((prev) => ({ ...prev, [uid]: { attempt, match } }))
    setRecallOpen((prev) => ({ ...prev, [uid]: true }))
    const idx = Number(uid.split('-').pop())
    change((s) => {
      const target = s.essays[wk]
      if (!target || !target.phrases[idx]) return s
      const nextPhrases = target.phrases.map((p, j) =>
        j === idx
          ? {
              ...p,
              lastReviewedAt: Date.now(),
              lastAttempt: attempt,
              reviewCount: (p.reviewCount || 0) + 1,
            }
          : p
      )
      return { ...s, essays: { ...s.essays, [wk]: { ...target, phrases: nextPhrases } } }
    })
  }

  function prepareExamples() {
    if(!coach || !sample) return
    const prompt = [
      '请写两档参考范文 · '+sample.year+' 年英语作文',
      sample.stem,
      '按原题要求，写一篇保底版和一篇冲高版，分别标明字数。保底版用常见词与短句，冲高版用自然衔接和多样句式。两篇都要切题、满足最低字数，标明是练习示例，最后对比三处表达。',
      '结合我的英语学情选择难度。可以使用注明为虚构的示例，不能把虚构经历说成我的真实经历。'
    ].join('\n')
    onClose()
    coach.open('teacher',undefined,prompt)
  }

  function askTeacherAboutEssay() {
    if (!essay.view.trim() || !essay.example.trim() || !essay.draft.trim()) {
      setNotice('先写好你自己的观点、真实例子和英文稿，再请老师改表达。')
      return
    }
    if (!coach) {
      setNotice('当前未接入老师对话。')
      return
    }
    const prompt = buildEssayReviewPrompt(essay, activeWeek)
    onClose()
    coach.open('teacher', undefined, prompt)
  }

  const realRows = reviewRows(subject, history, bank)
  const unresolvedCalc = subject === 'math' ? data.mistakes.filter((m) => !m.resolved) : []
  const examDate = data.date || coach?.plan.p.examDate || ''
  const examDays = examDate ? daysUntilDate(examDate) : null
  const previewReply = examReply(subject, history, bank, {...data, date:examDate})
  const math = (text: string) => <MathText text={text} isMath={subject === 'math'} />

  const title =
    mode === 'calculation'
      ? '高数 · 计算准确训练'
      : mode === 'writing'
        ? '英语 · 每周作文'
        : '考前回放 · 真实作答记录'

  return createPortal(
    <section role="dialog" aria-modal="true" aria-label={title} className="zd-personal" data-testid={`personal-screen-${mode}`}>
      <style>{`
        .zd-personal{position:fixed;inset:0;z-index:1390;overflow:auto;background:var(--bg-app,#fff);color:var(--text-primary,#181818);padding:calc(.9rem + env(safe-area-inset-top)) max(1rem,env(safe-area-inset-right)) calc(1.8rem + env(safe-area-inset-bottom)) max(1rem,env(safe-area-inset-left))}
        .zd-personal main{max-width:46rem;margin:0 auto;display:grid;gap:.85rem}
        .zd-personal header{display:flex;align-items:center;gap:.75rem}
        .zd-personal article,.zd-personal fieldset{display:grid;gap:.55rem;padding:.9rem;border:1px solid var(--border-strong,#00000024);border-radius:16px;background:var(--bg-elevated,var(--bg-card,#fff));margin:0}
        .zd-personal .zd-stat-strip{display:flex;flex-wrap:wrap;gap:.45rem;font-size:.82rem}
        .zd-personal .zd-chip{padding:.28rem .65rem;border-radius:999px;border:1px solid var(--border-subtle,#0000001a);background:var(--bg-subtle,#f4f4f4);color:var(--text-secondary,#444)}
        .zd-personal .zd-chip.is-on{background:var(--ink,#181818);color:var(--bg-app,#fff);border-color:transparent;font-weight:600}
        .zd-personal label{display:grid;min-width:0;grid-template-columns:minmax(0,1fr);gap:.28rem;font-size:.88rem;color:var(--text-secondary,#444)}
        .zd-personal textarea,.zd-personal input,.zd-personal select{min-width:0;max-width:100%;padding:.55rem .65rem;border:1px solid var(--border-strong,#00000024);background:var(--bg-app,#fff);color:var(--text-primary,#181818);border-radius:10px;font:inherit;font-size:.96rem}
        .zd-personal button{width:fit-content;background:var(--bg-subtle,#f4f4f4);color:var(--text-primary,#181818);border:1px solid var(--border-strong,#00000020);border-radius:999px;padding:.4rem .82rem;font:inherit;font-size:.88rem;cursor:pointer}
        .zd-personal button.zd-primary{background:var(--ink,#181818);color:var(--bg-app,#fff);border-color:transparent;font-weight:600}
        .zd-personal button.zd-tab[aria-pressed=true]{background:var(--ink,#181818);color:var(--bg-app,#fff);border-color:transparent;font-weight:600}
        .zd-personal .row{display:flex;gap:.45rem;flex-wrap:wrap;align-items:center}
        .zd-personal .zd-step-label{color:var(--text-primary,#181818);font-weight:500}
        .zd-personal .zd-muted{color:var(--text-secondary,#666);font-size:.82rem}
        .zd-personal .zd-warn{color:#b45309;font-size:.84rem;font-weight:500}
        [data-theme=dark] .zd-personal .zd-warn{color:#fbbf24}
        .zd-personal .zd-ok{color:#15803d;font-size:.84rem;font-weight:500}
        [data-theme=dark] .zd-personal .zd-ok{color:#4ade80}
        .zd-personal h2,.zd-personal h3,.zd-personal p{margin:0}
        .zd-personal h2{font-size:1.15rem}
        .zd-personal h3{font-size:1rem;margin-top:.2rem}
        .zd-personal main,.zd-personal article{grid-template-columns:minmax(0,1fr);overflow-wrap:anywhere}
        .zd-personal article>*{min-width:0}
        .zd-personal .inline-math{display:inline-block;max-width:100%;overflow-x:auto;overflow-y:hidden;vertical-align:middle;padding:.15em 0;overflow-wrap:normal}
        .zd-personal .katex{font-size:1.15em}
        .zd-personal .zd-review-label{display:block;color:var(--text-secondary);font-size:.86rem;font-weight:550;margin-bottom:4px}
        .zd-personal .zd-review-stem{line-height:1.8;word-break:normal;overflow-wrap:normal}
        .zd-personal .zd-review-stem .whitespace-pre-wrap{white-space:normal}
        .zd-personal .zd-review-stem .inline-math{font-size:1.04em}
        .zd-personal .zd-plain{margin:0;white-space:pre-wrap;font:inherit;line-height:1.6;font-size:.9rem}
        .zd-personal [role=status]:empty{display:none}
      `}</style>
      <main>
        <header>
          <button ref={backRef} type="button" onClick={onClose} data-testid="personal-back-btn">‹ 返回</button>
          <h2>{title}</h2>
        </header>

        {mode==='exam'?<Mistakes/>:<>
         {!classic&&<Studio kind={mode} bank={bank} onEssay={(draft,topic)=>change(s=>{
          const slots=[currentWeek,currentWeek+'#2']
          const id=slots.find(k=>s.essays[k]?.topic===topic)||slots.find(k=>!s.essays[k]?.draft)||currentWeek+'#'+Date.now()
          return {...s,essays:{...s.essays,[id]:{...(s.essays[id]||blankEssay()),draft,topic,updatedAt:Date.now()}}}
         })}/>}
         <button onClick={()=>toggleClassic(!classic)}>{classic?'返回限时练习':mode==='writing'?'范文、旧稿与作文词库':'更多 · 分步练习与旧错步'}</button>
        </>}
        {classic&&mode === 'calculation' && (
          <>
            <div className="zd-stat-strip" aria-label="计算训练统计">
              <span className="zd-chip">待回放错步 {calcStats.unresolved}</span>
              <span className="zd-chip">已改正 {calcStats.resolved}</span>
              {calcStats.topTag && <span className="zd-chip">常犯：{calcStats.topTag[0]}（{calcStats.topTag[1]} 次）</span>}
              {calcStats.topMod && <span className="zd-chip">需留意板块：{calcStats.topMod[0]}</span>}
            </div>

            <div className="row" role="group" aria-label="切换计算训练题型">
              {DRILL_TABS.map((tab) => (
                <button
                  key={tab.family}
                  type="button"
                  className="zd-tab"
                  aria-pressed={!replay && drill.family === tab.family}
                  onClick={() => {
                    setReplay(null)
                    newDrill(tab.family)
                  }}
                >
                  {tab.label}
                </button>
              ))}
              <button type="button" onClick={() => setShowManualForm((v) => !v)}>
                {showManualForm ? '收起登记' : '+ 记首刷错步'}
              </button>
            </div>

            {showManualForm && (
              <article>
                <form onSubmit={addManualMistake} style={{ display: 'grid', gap: '.55rem' }}>
                  <b>登记真题首刷错步</b>
                  <p className="zd-muted">只记你真正提交或写下来的步骤，不凭最终答案反推。</p>
                  <label>
                    题源（如：2024 年第 8 题）
                    <input value={mRef} onChange={(e) => setMRef(e.target.value)} placeholder="例：2024 年第 8 题" />
                  </label>
                  <label>
                    所属板块
                    <SheetSelect value={mMod} onChange={(e) => setMMod(e.target.value)}>
                      {MATH_MODULE_OPTIONS.map((m) => (
                        <option key={m.id} value={m.id}>{m.name}</option>
                      ))}
                    </SheetSelect>
                  </label>
                  <label>
                    实际错在第几步
                    <input value={mStep} onChange={(e) => setMStep(e.target.value)} placeholder="例：第 2 步 代入下限 -1" />
                  </label>
                  <div className="row" role="group" aria-label="选择错误类型">
                    {MATH_ERROR_TAGS.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        className={`zd-chip ${mTag === tag ? 'is-on' : ''}`}
                        onClick={() => setMTag(tag)}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                  <label>
                    当时错的写法
                    <input value={mWrong} onChange={(e) => setMWrong(e.target.value)} placeholder="例：1 - (-1) 写成 0" />
                  </label>
                  <label>
                    正确写法（用于错步回放核对）
                    <input value={mCorrect} onChange={(e) => setMCorrect(e.target.value)} placeholder="例：2" />
                  </label>
                  <label>
                    同类变式题（选填）
                    <input value={mVarQ} onChange={(e) => setMVarQ(e.target.value)} placeholder="例：求 ∫₋₁¹ 3x² dx" />
                  </label>
                  <label>
                    同类变式答案（选填）
                    <input value={mVarA} onChange={(e) => setMVarA(e.target.value)} placeholder="例：2" />
                  </label>
                  <button type="submit" className="zd-primary">保存这条错步</button>
                </form>
              </article>
            )}

            {practice && isManualMistake(practice) && replay ? (
              <article data-testid="manual-replay-card">
                <b>{replay.phase === 'step' ? '错步回放 · 只重做原题错的那一步' : '同类变式验证'}</b>
                <p>
                  {math(replay.phase === 'step'
                    ? `${practice.moduleName} · ${practice.questionRef}｜${practice.stepLabel}`
                    : practice.variantPrompt || '')}
                </p>
                {replay.phase === 'step' && (
                  <p className="zd-muted">上次错写：{math(practice.wrong)}（{practice.errorTag}）。{specificCheckAction('math', { errorTag: practice.errorTag, moduleId: practice.moduleId, hasStep: true })}</p>
                )}
                <label>
                  {replay.phase === 'step' ? '重做这一步的结果' : '填写变式结果'}
                  <input value={manualInput} onChange={(e) => setManualInput(e.target.value)} placeholder="输入数值或表达式" />
                </label>
                <div className="row">
                  <button type="button" className="zd-primary" onClick={submitManualReplay}>
                    {replay.phase === 'step' ? '核对这一步' : '验证变式'}
                  </button>
                  <button type="button" onClick={() => { setReplay(null); setManualInput(''); setNotice('') }}>
                    先返回列表
                  </button>
                </div>
              </article>
            ) : (
              <article data-testid="drill-card">
                <b>
                  {practice && !isManualMistake(practice) && replay?.phase === 'step'
                    ? `错步回放 · 只重做第 ${practice.index + 1} 步`
                    : replay?.phase === 'variant'
                      ? '同类变式验收（通过后标为已改正）'
                      : '首刷：分步算准，不猜未填步骤'}
                </b>
                <p style={{ fontSize: '1.05rem', fontWeight: 600 }}>{formula}</p>
                {practice && !isManualMistake(practice) && replay?.phase === 'step' && (
                  <p className="zd-muted">
                    上次错写：{math(practice.wrong)}{practice.errorTag ? `（${practice.errorTag}）` : ''}。{avoid(practice.drill, practice.index)}
                  </p>
                )}
                {!replay && (
                  <div className="row" role="group" aria-label="记录错因标签">
                    <span className="zd-muted">易错类型：</span>
                    {MATH_ERROR_TAGS.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        className={`zd-chip ${selectedTag === tag ? 'is-on' : ''}`}
                        onClick={() => {
                          setSelectedTag(tag)
                          if (lastWrongId) tagMistake(lastWrongId, tag)
                        }}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                )}
                {names.map((name, i) =>
                  (!practice || isManualMistake(practice) || replay?.phase !== 'step' || i === practice.index) && (
                    <label key={`${drill.id}-${i}`} className="zd-step-label">
                      第 {i + 1} 步 · {name}
                      <input
                        inputMode="text"
                        value={answers[i]}
                        placeholder="支持整数、小数或分数如 -3/2"
                        onChange={(e) => setAnswers(answers.map((a, j) => (j === i ? e.target.value : a)))}
                      />
                    </label>
                  )
                )}
                <div className="row">
                  <button type="button" className="zd-primary" onClick={submitDrill}>
                    {practice && replay?.phase === 'step' ? '核对这一步' : '检查已填步骤'}
                  </button>
                  {replay && (
                    <button type="button" onClick={() => { setReplay(null); setNotice('') }}>
                      先不做变式，返回列表
                    </button>
                  )}
                  {!replay && (
                    <button type="button" onClick={() => newDrill(drill.family)}>
                      换一道
                    </button>
                  )}
                </div>
              </article>
            )}

            <h3>错步回放清单</h3>
            {data.mistakes.length === 0 && (
              <p className="zd-muted">目前没有计算错步。算错某一步或点「+ 记首刷错步」后，会保留原输入、错因和错在第几步。</p>
            )}
            {data.mistakes.slice(0, 20).map((m) => (
              <article key={m.id}>
                {isManualMistake(m) ? (
                  <>
                    <b>{m.moduleName} · {math(m.questionRef)} · {math(m.stepLabel)} · {m.resolved ? '已完成' : '待回放'}</b>
                    <p className="zd-muted">错因：{m.errorTag}｜上次写：{math(m.wrong)}</p>
                    <div className="row">
                      <button
                        type="button"
                        onClick={() => {
                          setManualInput('')
                          setNotice('')
                          setReplay({ id: m.id, phase: 'step' })
                        }}
                      >
                        重做这一步
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <b>
                      第 {m.index + 1} 步 · {stepNames(m.drill)[m.index]} · {m.resolved ? '已完成变式' : '待回放'}
                    </b>
                    <p className="zd-muted">
                      题式：{drillFormula(m.drill)}｜上次写：{math(m.wrong)}{m.errorTag ? `｜${m.errorTag}` : ''}
                    </p>
                    <div className="row">
                      <button
                        type="button"
                        onClick={() => {
                          setDrill(m.drill)
                          setAnswers(['', '', '', ''])
                          setNotice('')
                          setReplay({ id: m.id, phase: 'step' })
                        }}
                      >
                        重做这一小步
                      </button>
                      <SheetSelect
                        aria-label="修改错因标签"
                        value={m.errorTag || ''}
                        onChange={(e) => tagMistake(m.id, e.target.value)}
                      >
                        <option value="">标错因…</option>
                        {MATH_ERROR_TAGS.map((tag) => (
                          <option key={tag} value={tag}>{tag}</option>
                        ))}
                      </SheetSelect>
                    </div>
                  </>
                )}
              </article>
            ))}
          </>
        )}

        {classic&&mode === 'writing' && (
          <>
            <div className="row" role="group" aria-label="切换周次">
              <span className="zd-muted">作文周次：</span>
              {weekOptions.map((wk) => (
                <button
                  key={wk}
                  type="button"
                  className="zd-tab"
                  aria-pressed={activeWeek === wk}
                  onClick={() => setActiveWeek(wk)}
                >
                  {wk === currentWeek ? '本周第一篇' : wk===currentWeek+'#2'?'本周第二篇':wk.replace('#2',' 第二篇')}
                </button>
              ))}
            </div>

            <article><details><summary>三段式写法与 5 类素材</summary>
              <p>第一段写现象和观点。第二段说清原因或做法，配一个具体例子。第三段回扣观点，提出行动。</p>
              <p>One challenge we face is … I believe …</p><p>One practical step is to … For example, …</p><p>With these small changes, we can …</p>
              <p>学习 · spaced practice，隔天重做一道错题。<br/>科技 · verify AI-generated claims，先独立思考再查证。<br/>文化 · preserve local traditions，采访一位手艺人。<br/>压力 · break a task into smaller steps，把大目标拆成今天的一步。<br/>消费 · distinguish needs from wants，购买前先列预算。</p>
            </details></article>
            {sample && <article>
              <details>
                <summary>历年作文 · 保底与冲高范文</summary>
                <div style={{display:'grid',gap:10,marginTop:12,minWidth:0}}>
                  <label>选择原卷缺少范文的题目
                    <SheetSelect value={sampleIndex} onChange={e=>selectSample(Number(e.target.value))}>
                      {samples.map((q,i)=><option value={i} key={q.id}>{q.year} 年第 {q.number} 题</option>)}
                    </SheetSelect>
                  </label>
                  <p style={{whiteSpace:'pre-line'}}>{sample.stem}</p>
                  <button type="button" onClick={prepareExamples}>准备两档范文请求</button>
                  <small className="zd-muted">只填入老师对话框。发送后会调用已连接的文字模型，可能计费。回复可保存到英语红宝书。</small>
                </div>
              </details>
            </article>}

            <article>
              <b>第一步：先写自己的观点和真实例子（不套模板、不替你编）</b>
              <label>
                本周题目（可改成你自己的题目）
                <input
                  maxLength={180}
                  value={essay.topic || ''}
                  placeholder="默认：写一件帮助你坚持学习的小事，并解释为什么有效"
                  onChange={(e) => essayPatch({ topic: e.target.value })}
                />
              </label>
              <label>
                我的观点
                <input
                  maxLength={350}
                  value={essay.view}
                  placeholder="用中文或英文写出你真正想表达的观点"
                  onChange={(e) => essayPatch({ view: e.target.value })}
                />
              </label>
              <label>
                我的真实例子
                <input
                  maxLength={700}
                  value={essay.example}
                  placeholder="写一件你自己经历过的小事"
                  onChange={(e) => essayPatch({ example: e.target.value })}
                />
              </label>
            </article>

            <article>
              <b>第二步：写英文稿，再改表达</b>
              <label>
                我的英文稿
                <textarea
                  rows={7}
                  maxLength={6000}
                  value={essay.draft}
                  placeholder="先按自己的观点和例子写出来，再挑出没写好的句子修改"
                  onChange={(e) => essayPatch({ draft: e.target.value })}
                />
              </label>
              <EssayReview key={activeWeek} essay={essay} week={activeWeek}/>
              <div className="row">
                <button type="button" onClick={askTeacherAboutEssay}>
                  请知渡老师只改表达（不自动发送）
                </button>
                <small className="zd-muted">只改表达会先填入老师输入框，由你确认发送。</small>
              </div>
            </article>

            <article>
              <b>第三步：提炼 2–3 条进「个人作文词库」</b>
              <p className="zd-muted">只收你真正想表达但没写好的地方，保留原意和自己的例子，不背万能模板。</p>
              {essay.phrases.map((v, i) => (
                <fieldset key={`${activeWeek}-${i}`}>
                  <legend>表达 {i + 1}</legend>
                  <label>
                    我想表达的原意
                    <input
                      maxLength={220}
                      value={v.meaning}
                      placeholder="例：每次想放弃时，先做五分钟就能稳住状态"
                      onChange={(e) =>
                        essayPatch({
                          phrases: essay.phrases.map((q, j) =>
                            i === j ? { ...q, meaning: e.target.value, createdAt: q.createdAt || Date.now() } : q
                          ),
                        })
                      }
                    />
                  </label>
                  <label>
                    我的例子（留空则沿用本篇真实例子）
                    <input
                      maxLength={320}
                      value={v.example || ''}
                      placeholder={essay.example || '写上对应的真实场景'}
                      onChange={(e) =>
                        essayPatch({
                          phrases: essay.phrases.map((q, j) =>
                            i === j ? { ...q, example: e.target.value, createdAt: q.createdAt || Date.now() } : q
                          ),
                        })
                      }
                    />
                  </label>
                  <label>
                    复练的英文表达
                    <input
                      maxLength={280}
                      value={v.english}
                      placeholder="写下改好后的自然英文"
                      onChange={(e) =>
                        essayPatch({
                          phrases: essay.phrases.map((q, j) =>
                            i === j ? { ...q, english: e.target.value, createdAt: q.createdAt || Date.now() } : q
                          ),
                        })
                      }
                    />
                  </label>
                </fieldset>
              ))}
            </article>

            <div className="row" style={{ justifyContent: 'space-between' }}>
              <h3>个人作文词库 · 遮住英文重写</h3>
              <div className="row">
                <button
                  type="button"
                  className="zd-tab"
                  aria-pressed={phraseFilter === 'all'}
                  onClick={() => setPhraseFilter('all')}
                >
                  全部（{allPhrases.length}）
                </button>
                <button
                  type="button"
                  className="zd-tab"
                  aria-pressed={phraseFilter === 'due'}
                  onClick={() => setPhraseFilter('due')}
                >
                  满 3 天/往周（{allPhrases.filter((p) => p.due).length}）
                </button>
              </div>
            </div>

            {!visiblePhrases.length && (
              <p className="zd-muted">
                {phraseFilter === 'due'
                  ? '暂无满 3 天或往周的表达；切到「全部」可提前遮住英文练。'
                  : '在上面填好原意和英文后，这里就会生成遮词重写卡。'}
              </p>
            )}

            {visiblePhrases.map((v) => {
              const checked = recallChecked[v.uid]
              const revealed = Boolean(recallOpen[v.uid])
              return (
                <article key={v.uid} data-testid={`phrase-card-${v.uid}`}>
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <b>{v.meaning}</b>
                    <span className="zd-muted">
                      {v.week}{v.due ? ' · 可复练' : ' · 本周新存'}{v.reviewCount ? ` · 已练 ${v.reviewCount} 次` : ''}
                    </span>
                  </div>
                  {v.fallbackExample && <p className="zd-muted">我的例子：{v.fallbackExample}</p>}
                  <label>
                    遮住英文，凭原意和例子重写：
                    <input
                      value={recallDraft[v.uid] ?? ''}
                      placeholder="在这里重新写出英文表达"
                      onChange={(e) => setRecallDraft((prev) => ({ ...prev, [v.uid]: e.target.value }))}
                    />
                  </label>
                  <div className="row">
                    <button type="button" className="zd-primary" onClick={() => checkRecall(v.uid, v.week, v.english)}>
                      核对重写
                    </button>
                    <button
                      type="button"
                      onClick={() => setRecallOpen((prev) => ({ ...prev, [v.uid]: !prev[v.uid] }))}
                    >
                      {revealed ? '重新遮住英文' : '直接看英文'}
                    </button>
                  </div>
                  {revealed && (
                    <p className={checked ? (checked.match ? 'zd-ok' : 'zd-warn') : 'zd-muted'}>
                      参考英文：{v.english}
                      {checked && (checked.match ? '（完全一致！）' : '（对照一下差异，可遮住再写一遍）')}
                    </p>
                  )}
                </article>
              )
            })}
          </>
        )}

        {mode === 'exam' && (
          <>
            <article>
              <label>
                回放日期（留空时跟随备考设置，可单独设月考）
                <input
                  type="date"
                  value={data.date}
                  onChange={(e) => change((s) => ({ ...s, date: e.target.value }))}
                />
              </label>
              {examDays !== null && (
                <p className="zd-muted">
                  {examDays > 0 ? `距 ${examDate} 还有 ${examDays} 天。` : examDays === 0 ? `今天就是 ${examDate}。` : `所选日期：${examDate}。`}
                </p>
              )}
              <p className="zd-muted">按真实做过的未掌握题、反复出错记录和未改正的计算错步生成；没有记录就直说，不编历史或套话。</p>
            </article>

            {!realRows.length && !unresolvedCalc.length && (
              <article>
                <p>目前这科还没有可引用的未掌握记录或未改正错步，我不会编造历史。</p>
              </article>
            )}

            {realRows.map((r) => (
              <article key={r.id}>
                <b>{r.source}{r.repeat > 1 ? ` · 多次未掌握（${r.repeat} 次）` : ''}</b>
                {r.sample && <p className="zd-review-stem" data-testid="review-stem"><span className="zd-review-label">题目情境</span>{math(r.sample)}</p>}
                <RegionDiagram id={r.id}/>
                <p>
                  我怎么错的：
                  {math(r.step
                    ? `当时写下「${r.step}」${r.answer ? `（作答：${r.answer}）` : ''}`
                    : r.answer
                      ? `当时作答「${r.answer}」，没有保存解题步骤，不猜测错因。`
                      : '没有保存作答步骤，不猜测错因。')}
                </p>
                <p>考场检查动作：{math(r.action)}</p>
              </article>
            ))}

            {unresolvedCalc.slice(0, 5).map((m) => (
              <article key={m.id}>
                {isManualMistake(m) ? (
                  <>
                    <b>计算专项 · {m.moduleName} · {math(m.questionRef)}（{math(m.stepLabel)}）</b>
                    <p>我怎么错的：{m.errorTag ? `[${m.errorTag}] ` : ''}上次写「{math(m.wrong)}」，正确应为「{math(m.correctStep)}」</p>
                    <p>考场检查动作：{specificCheckAction('math', { errorTag: m.errorTag, moduleId: m.moduleId, hasStep: true })}</p>
                  </>
                ) : (
                  <>
                    <b>计算专项 · {drillModuleOf(m.drill.family).name} · 第 {m.index + 1} 步（{stepNames(m.drill)[m.index]}）</b>
                    <p>题目情境：{drillFormula(m.drill)}</p>
                    <p>我怎么错的：{m.errorTag ? `[${m.errorTag}] ` : ''}上次输入「{math(m.wrong)}」</p>
                    <p>考场检查动作：{specificCheckAction('math', { errorTag: m.errorTag, moduleId: drillModuleOf(m.drill.family).id, hasStep: true })}</p>
                  </>
                )}
              </article>
            ))}

            {(realRows.length > 0 || unresolvedCalc.length > 0) && (
              <article>
                <b>给老师时的本地考前提醒预览</b>
                <MathText as="div" className="zd-plain" isMath={subject === 'math'} text={previewReply} />
              </article>
            )}
          </>
        )}

        <p role="status">{math(notice)}</p>
      </main>
    </section>,
    document.body
  )
}
