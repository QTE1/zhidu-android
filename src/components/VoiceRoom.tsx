import { MathText } from './MathText'
import {cleanSpeech,unspoken} from '../lib/callSpeech'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { ArrowUp, AudioLines, Camera, Captions, ChevronDown, ImagePlus, MessageSquareText, Mic, MicOff, SlidersHorizontal, Square, X } from 'lucide-react'
import { android, streamModel, cloudVoice, photo, ready, service } from '../lib/tutor'
import { endpoint } from '../lib/modelApi'
import { dialogue, historyFor, logVoice } from '../lib/dialogue'
import { hear, isEcho, type LivePhase } from '../lib/liveAudio'
import { splitSpeech } from '../lib/stream'
import { plainReply } from '../lib/reply'
import { currentMaterial, shareStep, speakingStyle, updateDraft } from '../lib/liveLesson'
import { draftFor, noteLimit, saveDraft } from '../lib/solutionNotes'
import { actionPrompt, makeCatalog, spokenChoice, suggest, type StudyAction } from '../lib/studyActions'
import { extractMemoryPatchFromReply, formatLearnerMemoryForPrompt, type LearnerMemoryPatch } from '../lib/learnerMemory'
import { label, type Settings } from '../lib/coach'
import type { Question, Subject } from '../types/question'
import type { AttemptRecord, AppState } from '../types/storage'
import { StudyChoices } from './StudyChoices'
import { MessageImages } from './ImageViewer'
import { putImages } from '../lib/imageStore'
import { say } from '../lib/readAloud'
import { cancelVoiceSpeech, CloudTtsSession, HttpTtsSession, isAsrUnavailable, preferOfflineVoice, useOfflineVoice, usesRecordedVoice, speakVoice, transcribeVoiceAuto } from '../lib/voiceSpeech'
import { EdgeTtsSession } from '../lib/edgeTts'
import { readCallVoice, writeCallVoice } from '../lib/edgeVoice'
import { VoiceToneRows, useTonePreview } from './VoiceTone'
import {VoiceOrb} from './VoiceOrb'
import './live.css'

type Props = {
  sub: Subject; name: string; p: Settings; state: AppState; summary: string; bank: Question[]
  question?: Question; attempt?: AttemptRecord; initialImage?: string
  patch: (value: LearnerMemoryPatch) => void; guide: (q: Question) => void
  launch: (a: StudyAction) => void; close: () => void; fold: () => void; configure: () => void
}
type Bubble = { id: string; role: 'user' | 'assistant'; text: string; streaming?: boolean; imageIds?: string[] }
const labels: Record<LivePhase, string> = { ready: '准备好聊聊了吗？', connecting: '正在接通…', listen: '正在听', wait: '在想…', talk: '正在说', pause: '通话已暂停' }
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms))
const explain = (e: unknown) => (e instanceof Error ? e.message : '语音服务暂时不可用。')

import {prepareVoicePack,voicePackNeeded,warmVoicePack} from './VoicePack'

export function VoiceRoom(props: Props) {
  const { sub, name, p, question: q, attempt } = props
  const latest = useRef(props); latest.current = props
  useEffect(()=>{if(useOfflineVoice(props.p))void warmVoicePack()},[props.p.api])
  const [phase, display] = useState<LivePhase>('ready')
  const stage = useRef<LivePhase>('ready')
  function setPhase(v: LivePhase) {
    if (v === 'listen' && active.current && !start.current) start.current = Date.now()
    stage.current = v
    display(v)
  }
  const [small, fold] = useState(false)
  const [turns, setTurns] = useState<Bubble[]>([])
  const [error, setError] = useState('')
  const [actions, setActions] = useState<StudyAction[]>([])
  const choices = useRef<StudyAction[]>([])
  function options(a: StudyAction[]) { choices.current = a; setActions(a) }
  const [elapsed, tick] = useState(0)
  const [typed, write] = useState('')
  const [auto, coach] = useState(true)
  const [img, preview] = useState(props.initialImage || '')
  const [busy, processing] = useState(false)
  const [thinking, setThinking] = useState(false)
  const [tip, hint] = useState('')
  const [panelOpen, setPanelOpen] = useState(false)
  const [optsOpen, setOptsOpen] = useState(false)
  const [muted, setMuted] = useState(false)
  const mutedRef = useRef(false)
  const [voiceChoice, setVoiceChoice] = useState<string>(()=>readCallVoice())
  const { previewId: tonePreviewId, onPreview: onTonePreview } = useTonePreview()
  const [showCaption, setShowCaption] = useState(true)
  const [connected, verified] = useState(false)
  const cloud = cloudVoice(p)
  const [cloudMode, setCloudMode] = useState(android)
  const cloudModeRef = useRef(android)
  const isCloudCall = android && cloudMode
  const active = useRef<AbortController | null>(null)
  const generation = useRef<AbortController | null>(null)
  const activeSession = useRef<{ feed: (line: string) => void; finish: () => Promise<{ played: boolean; skipped?: number }>; abort: () => Promise<void> } | null>(null)
  const listenEpoch = useRef(0)
  const asrChain = useRef<Promise<void>>(Promise.resolve())
  const sysRunning = useRef<AbortSignal | null>(null)
  const hearing = useRef<AbortController | null>(null)
  const lastSent = useRef({ text: '', at: 0 })
  const callId = useRef('')
  const callListeners = useRef<Array<{ remove: () => Promise<void> }>>([])
  const speaking = useRef({ line: '', until: 0 })
  const shared = useRef('')
  const start = useRef(0)
  const accumulated = useRef(0)
  const micStart = useRef(0)
  const lastHeard = useRef(0)
  const savedInput = useRef('')
  const previousId = useRef(q?.id)
  const previousAnswer = useRef(attempt?.id)
  const autoTimer = useRef<number>(0)
  const connectWatch = useRef<number>(0)
  const lastErrHint = useRef({ msg: '', at: 0 })
  const picker = useRef(0)
  const content = useRef<HTMLDivElement>(null)
  const camera = useRef<HTMLInputElement>(null), gallery = useRef<HTMLInputElement>(null)
  const alive = !!active.current
  const heading = q ? (q.simulated ? '原创模拟 · 第 ' + q.number + ' 题' : q.year + ' 年 · 第 ' + q.number + ' 题') : label(sub) + ' · 自由问答'
  const prompt = () => {
    const x = latest.current
    return ['你是河南专升本' + label(sub) + '一对一老师' + name + '。', x.summary, x.p.notes, x.p.teaching,
      formatLearnerMemoryForPrompt(x.state.learnerMemory, sub).slice(0, 1200),
      currentMaterial(x.question, x.attempt, shared.current)].filter(Boolean).join('\n')
  }
  function upsert(id: string, text: string, streaming: boolean) {
    setTurns((prev) => {
      const i = prev.findIndex((x) => x.id === id)
      if (i < 0) return [...prev, { id, role: 'assistant', text, streaming }]
      const next = prev.slice(); next[i] = { ...next[i], text, streaming }; return next
    })
  }
  function silenceSystemMic() {
    listenEpoch.current++
    hearing.current?.abort()
    hearing.current = null
  }
  // Suppress identical error hints repeating within a short window so a failing endpoint never spams the screen.
  function errHint(text: string) {
    const now = Date.now()
    if (text && text === lastErrHint.current.msg && now - lastErrHint.current.at < 4000) return
    lastErrHint.current = { msg: text, at: now }
    hint(text)
  }
  function hearOnce(onStart: () => void, partial: (text: string) => void) {
    const mic = new AbortController()
    hearing.current = mic
    return hear(mic.signal, onStart, partial).finally(() => {
      if (hearing.current === mic) hearing.current = null
    })
  }
  function cut() {
    clearTimeout(autoTimer.current)
    silenceSystemMic()
    speaking.current.until = 0
    const s = activeSession.current; activeSession.current = null
    if (s) void s.abort()
    const g = generation.current
    if (g) { g.abort(); generation.current = null }
    void cancelVoiceSpeech()
    setThinking(false)
    if (active.current && stage.current !== 'connecting') setPhase('listen')
  }
  function stop() {
    if (start.current) {
      accumulated.current += Date.now() - start.current
      start.current = 0
    }
    clearTimeout(autoTimer.current)
    clearTimeout(connectWatch.current)
    asrChain.current = Promise.resolve()
    lastSent.current = { text: '', at: 0 }
    speaking.current = { line: '', until: 0 }
    const c = active.current
    active.current = null
    c?.abort()
    const s = activeSession.current; activeSession.current = null
    if (s) void s.abort()
    generation.current?.abort(); generation.current = null
    const id = callId.current
    if (id) { callId.current = ''; void service.callStop({ id }).catch(() => {}) }
    silenceSystemMic()
    for (const h of callListeners.current.splice(0)) void h.remove().catch(() => {})
    void cancelVoiceSpeech()
    if (mutedRef.current) { mutedRef.current = false; setMuted(false) }
  }
  function pause(reason = '') {
    stop(); setPhase('pause'); setError(reason); setThinking(false)
  }
  function leave() { stop(); latest.current.close() }
  function minimize() { if (!small) { setPanelOpen(false); setOptsOpen(false); fold(true); latest.current.fold() } }
  function launch(a: StudyAction) {
    if (a.kind === 'pulse') leave()
    else minimize()
    latest.current.launch(a)
  }
  function mark() {
    const x = latest.current
    if (x.question && !x.attempt) x.guide(x.question)
  }
  function storeInput(text: string) { savedInput.current = text }

  async function send(text: string, image = '') {
    if (!text.trim() && !image) return
    const x = latest.current
    const picked = !image && spokenChoice(text, choices.current)
    if (picked) { launch(picked); return }
    if (!active.current) return
    if (stage.current === 'connecting') { setError('正在接通，请稍等一秒再发。'); return }
    const catalog = makeCatalog(sub, x.bank, x.state, x.p.metrics)
    // “下一步怎么算” is usually a request for another hint, not an exercise set.
    const intent=text.replace(/下一步(?!练|做哪些题|刷)/g,'接着')
    const wanted = suggest(intent, catalog)
    if (wanted.direct && !image) { logVoice(sub, text, wanted.reply, x.question?.id, wanted.actions, false); launch(wanted.actions[0]); return }
    cut()
    const ctrl = new AbortController(); generation.current = ctrl
    const current = () => generation.current === ctrl && !ctrl.signal.aborted
    setPhase('wait')
    options([]); setError(''); hint(''); setThinking(true)

    let imageIds: string[] | undefined
    if (image) {
      try { imageIds = await putImages([image]) } catch { imageIds = undefined }
      if (!current()) return
    }
    setTurns((prev) => [...prev, { id: 'u-' + Date.now() + '-' + Math.random().toString(36).slice(2), role: 'user', text: text || '看看这道题/这段草稿', imageIds }])
    lastHeard.current = Date.now()
    if (!wanted.actions.length) mark()
    storeInput(text)
    write('')
    if (image) preview('')
    const streamId = 'a-' + Date.now() + '-' + Math.random().toString(36).slice(2)
    let raw = '', queuedAll = ''
    const spokenLines:string[]=[]
    const pendingPieces: string[] = []
    let pumping = false
    let localSpeechBroken = false
    let sessionReady: Promise<{ feed: (line: string) => void; finish: () => Promise<{ played: boolean; skipped?: number }>; abort: () => Promise<void> } | null> | null = null
    let sessionFailed = false
    let cloudTtsIssue = ''
    const sessionReadyPromise = () => {
      if (!sessionReady) {
        sessionReady = (async () => {
          if (!android) return null
          // Offline ASR endpoints have no cloud TTS; leave the inner session absent so the fallback
          // path (Edge first, then system TTS) speaks. Edge is not blocked by the offline state.
          let inner: CloudTtsSession | HttpTtsSession | null = null
          if (!useOfflineVoice(x.p)) {
            if (cloud) {
              const sess = new CloudTtsSession(cloud, ctrl.signal, 'stella', x.p.slot)
              try {
                await sess.open()
                if (!current()) { await sess.abort(); return null }
                inner = sess
              } catch (e) {
                sessionFailed = true
                void sess.abort()
                cloudTtsIssue = explain(e)
                return null
              }
            } else {
              const httpSess = new HttpTtsSession(x.p, ctrl.signal, voiceChoice, reason => {
                if (current() && reason === '系统朗读中断') setError('朗读中断，请点文字按钮查看完整回答。')
              })
              try {
                await httpSess.open()
                if (!current()) { await httpSess.abort(); return null }
                inner = httpSess
              } catch (e) {
                sessionFailed = true
                void httpSess.abort()
                cloudTtsIssue = explain(e)
                return null
              }
            }
          }
          if (!inner) return null
          const edge = new EdgeTtsSession(voiceChoice, ctrl.signal, inner, reason => {
            if (current() && !/系统朗读/.test(reason)) hint('在线自然朗读暂不可用，改用其他朗读')
          })
          activeSession.current = edge
          return edge
        })()
      }
      return sessionReady
    }
    const fallbackReadAll = async (fullText: string) => {
      const clean = cleanSpeech(fullText)
      if (!clean || !current()) return
      try { await say(clean, ctrl.signal) } catch (e) {
        if (current()) setError('语音未出声（' + explain(e) + '），回答文字已显示。')
      }
    }
    const pump = async () => {
      if (pumping) return
      pumping = true
      try {
        while (pendingPieces.length && current()) {
          const piece = pendingPieces.shift()!
          const sess = sessionFailed ? null : await sessionReadyPromise()
          if (!current()) break
          if (sess) {
            speaking.current = { line: raw || piece, until: Date.now() + 10000 }
            setPhase('talk')
            sess.feed(piece)
          } else {
            if (cloudTtsIssue && !localSpeechBroken) {
              cloudTtsIssue = ''
              hint('云端语音暂不可用，本次改用系统朗读')
            }
            if (localSpeechBroken) continue
            setPhase('talk')
            speaking.current = { line: piece, until: Infinity }
            try {
              await speakVoice(x.p, piece, ctrl.signal, voiceChoice, (reason) => {
                if (current() && !/系统朗读/.test(reason)) hint('语音提示：' + reason)
              })
            } catch (e) {
              if (ctrl.signal.aborted) break
              localSpeechBroken = true
              if (current()) setError('语音朗读未出声（' + explain(e) + '）。回答文字已显示，可点文字按钮查看。')
            }
          }
        }
      } finally {
        pumping = false
      }
    }
    const enqueue = (piece: string) => {
      if (!piece.trim()) return
      queuedAll += piece
      if(!cleanSpeech(piece))return
      spokenLines.push(piece)
      pendingPieces.push(piece)
      void pump()
    }
    const modelText = image ? (text || '请结合图片讲一讲') + '\n（学生发来一张图片，请先看清图片里的式子或步骤再回应。）' : text
    try {
      const body = await streamModel(x.p, historyFor(dialogue(sub).rows), speakingStyle+'\n'+actionPrompt(catalog,true), prompt()+'\n学生说：'+modelText, image, ctrl.signal, (delta) => {
        if (!current()) return
        raw += delta
        const tag = raw.indexOf('[[')
        const shown = plainReply(tag < 0 ? raw : raw.slice(0, tag))
        upsert(streamId, shown, true)
        splitSpeech(unspoken(shown,queuedAll)).spoken.forEach(enqueue)
      })
      if (!current()) return
      const selected = suggest(intent, catalog, body)
      const { cleanText, patch } = extractMemoryPatchFromReply(selected.reply)
      if (!cleanText || cleanText.length > 12000) throw Error('没有收到可朗读的回答。')
      if (patch) x.patch(patch)
      const answer = plainReply(cleanText)
      logVoice(sub, text || '发来一张图片', answer, x.question?.id, selected.actions, !!imageIds?.length, imageIds)
      splitSpeech(unspoken(answer,queuedAll),true).spoken.forEach(enqueue)
      if(selected.actions.length){
        // Reuse the existing transcript and let React mount its actionable buttons first.
        flushSync(()=>{options(selected.actions);upsert(streamId,answer,false);setPanelOpen(true)})
        const button=content.current?.querySelector<HTMLButtonElement>('.agent-list button')
        if(button?.getClientRects().length)enqueue('练习放在屏幕上了。')
      }else{
        upsert(streamId, answer, false)
      }
      while ((pendingPieces.length || pumping) && current()) await delay(50)
      const sess = activeSession.current
      if (sess && current()) {
        activeSession.current = null
        let playResult: { played: boolean; skipped?: number; playedLines?:number } | null = null
        try {
          playResult = await sess.finish()
        } catch (e) {
          if (current()) cloudTtsIssue = explain(e)
        }
        if (current() && (!playResult || !playResult.played || playResult.skipped)) {
          if (playResult?.skipped) cloudTtsIssue = '有句子未能播放'
          if (cloudTtsIssue) hint('云端朗读未成功（' + cloudTtsIssue + '），改用系统朗读')
          else hint('云端未生成这段语音，改用系统朗读')
          const done=playResult?.playedLines??(playResult?.played?spokenLines.length:0)
          for(const line of spokenLines.slice(done))if(current())await fallbackReadAll(line)
        }
      }
      if (current()) speaking.current = { line: answer, until: Date.now() + 1200 }
    } catch (e) {
      const sess = current() ? activeSession.current : null
      if (sess) activeSession.current = null
      if (sess) void sess.abort()
      if (ctrl.signal.aborted) {
        setTurns((prev) => prev.filter((t) => t.id !== streamId))
      } else if (current()) {
        setError(explain(e))
        setTurns((prev) => {
          const hit = prev.find((t) => t.id === streamId)
          if (!hit || !hit.text) return prev.filter((t) => t.id !== streamId)
          return prev.map((t) => (t.id === streamId ? { ...t, streaming: false } : t))
        })
        ctrl.abort()
      }
    } finally {
      if (generation.current === ctrl) {
        generation.current = null
        setThinking(false)
        speaking.current.until = Date.now() + 1000
        setPhase(active.current ? 'listen' : 'pause')
      }
    }
  }
  const sendRef = useRef(send); sendRef.current = send
  function cutForBargeIn() {
    silenceSystemMic()
    const s = activeSession.current; activeSession.current = null
    if (s) void s.abort()
    if (generation.current) { generation.current.abort(); generation.current = null }
    void cancelVoiceSpeech()
    setThinking(false)
    setPhase('listen')
    hint('')
  }
  async function onCloudHeard(id: string, text: string) {
    if (!active.current || mutedRef.current || id !== callId.current) return
    const words = (text || '').trim()
    if (!words) return
    lastHeard.current = Date.now()
    if (speaking.current.until > Date.now() && isEcho(words, speaking.current.line)) return
    if (generation.current) cutForBargeIn()
    hint('')
    await sendRef.current(words)
  }
  async function listenLoop(signal: AbortSignal) {
    let silence = 0, retries = 0
    while (!signal.aborted && active.current) {
      if (mutedRef.current || generation.current || speaking.current.until > Date.now()) {
        await delay(300); continue
      }
      try {
        const epoch = listenEpoch.current
        await delay(250)
        if (signal.aborted || epoch !== listenEpoch.current || mutedRef.current || generation.current) continue
        const onStart = () => {
          if (signal.aborted || epoch !== listenEpoch.current) return
          micStart.current = Date.now()
        }
        const text = await hearOnce(onStart, (words) => {
          if (!signal.aborted && epoch === listenEpoch.current && !isEcho(words, speaking.current.line)) hint('听到：' + words)
        })
        if (signal.aborted || epoch !== listenEpoch.current || mutedRef.current || generation.current) continue
        silence = 0; retries = 0; hint('')
        if (text.trim() && !(speaking.current.until > Date.now() && isEcho(text, speaking.current.line))) {
          storeInput(text)
          await sendRef.current(text)
        }
      } catch (e) {
        if (signal.aborted) return
        const msg = explain(e)
        if (/已停止|已暂停|已切换/.test(msg)) { await delay(350); continue }
        if (/正忙|BUSY|CLIENT|被占用|冲突|AUDIO|录音失败|服务出错|太频繁|暂时不可用|SERVER/.test(msg) && ++retries <= 6) {
          hint('正在重新连接麦克风…')
          await delay(Math.min(2400, 500 * retries))
          continue
        }
        if (/没听清|没有听清|没有收到语音/.test(msg)) {
          if (++silence === 3) hint('没听到声音，靠近麦克风说，或直接点文字按钮打字。')
          await delay(550); continue
        }
        pause(msg); return
      }
      await delay(120)
    }
  }
  // Half-duplex on-device recognition fallback: never listens while the teacher is thinking or speaking.
  async function systemListenLoop(signal: AbortSignal) {
    if (sysRunning.current === signal || !android || signal.aborted) return
    sysRunning.current = signal
    let fails = 0
    try {
      while (!signal.aborted && active.current && !cloudModeRef.current) {
        if (mutedRef.current || generation.current || speaking.current.until > Date.now()) {
          await delay(250)
          continue
        }
        const epoch = listenEpoch.current
        await delay(180)
        if (signal.aborted || epoch !== listenEpoch.current || mutedRef.current || generation.current) continue
        hint('正在听，请说话…')
        try {
          const text = await hearOnce(() => {
            if (!signal.aborted) micStart.current = Date.now()
          }, (words) => {
            if (!signal.aborted && epoch === listenEpoch.current && !generation.current) hint('听到：' + words)
          })
          if (signal.aborted || epoch !== listenEpoch.current || generation.current || mutedRef.current) continue
          fails = 0
          hint('')
          const clean = (text || '').trim()
          if (clean && !(speaking.current.until > Date.now() && isEcho(clean, speaking.current.line))) {
            const now = Date.now()
            if (clean !== lastSent.current.text || now - lastSent.current.at >= 3000) {
              lastSent.current = { text: clean, at: now }
              storeInput(clean)
              await sendRef.current(clean)
            }
          } else {
            await delay(300)
          }
        } catch (e) {
          if (signal.aborted || epoch !== listenEpoch.current || generation.current || mutedRef.current) continue
          const msg = explain(e)
          if (/已停止|已取消|已关闭|已切换|已暂停/.test(msg)) { await delay(1100); continue }
          if (/没听清|没有听清|没有收到语音/.test(msg)) {
            hint('没听清，靠近麦克风再试一次，或点文字按钮打字。')
            await delay(1600)
            continue
          }
          fails++
          if (/权限|permission/i.test(msg)) { pause(msg); return }
          if (/错误(?:码)?\s*5\b|ERROR_CLIENT/i.test(msg) && !useOfflineVoice(latest.current.p)) {
            preferOfflineVoice(latest.current.p)
            stop()
            await connect()
            return
          }
          if (fails >= 4) {
            pause('手机语音识别暂时连不上（' + msg + '）。点「继续」重试，或点文字按钮打字。')
            return
          }
          hint('正在恢复麦克风（' + fails + '/4）…')
          await delay(Math.min(4500, 900 * Math.pow(2, fails - 1)))
        }
      }
    } finally {
      if (sysRunning.current === signal) sysRunning.current = null
    }
  }

  async function fallbackToSystemMode() {
    if (!active.current || !cloudModeRef.current) return
    const owner = active.current
    cloudModeRef.current = false
    setCloudMode(false)
    const id = callId.current
    callId.current = ''
    if (id) { try { await service.callStop({ id }) } catch { /* already stopped */ } }
    if (active.current !== owner || cloudModeRef.current) return
    if (!generation.current) setPhase('listen')
    hint('当前接口无法转写，请用手机语音识别再说一次。')
    void systemListenLoop(owner.signal)
  }

  async function startCloudCapture(keepPlayback = false) {
    const id = 'call-' + Date.now() + '-' + Math.random().toString(36).slice(2)
    callId.current = id
    asrChain.current = Promise.resolve()
    // asrUrl '' tells native to run AudioRecord+VAD locally and pass each utterance WAV to JS for routed transcription.
    const { started } = await service.recordStart({ mode: 'call', id, asrUrl: '', keyUrl: '', slot: latest.current.p.slot, keepPlayback })
    if (callId.current !== id) {
      if (started) void service.callStop({ id, keepPlayback:true }).catch(() => {})
      return
    }
    if (!started) throw Error('麦克风启动失败，请重试。')
  }

  async function connect() {
    if (!connected) { setError('还没有保存当前答题接口的密钥，点下方「查看模型连接」填写。'); return }
    if (active.current) return
    if (useOfflineVoice(latest.current.p) && voicePackNeeded()) {
      if (stage.current!=='ready') pause('准备好本机中文语音包后，点继续接通。')
      return
    }
    stop(); setError(''); hint(''); setPhase('connecting')
    const c = new AbortController(); active.current = c
    // Watchdog: a stalled connect must never leave the UI stuck on "正在接通" forever.
    clearTimeout(connectWatch.current)
    connectWatch.current = window.setTimeout(() => {
      if (active.current === c && stage.current === 'connecting') pause('接通超时，请检查网络或麦克风权限后点「继续」重试，或点文字按钮打字。')
    }, 20000)
    if (android) {
      if (usesRecordedVoice(latest.current.p)) {
        const owns = (id: string) => !!id && active.current === c && id === callId.current && !mutedRef.current
        const observe = async (promise: Promise<{ remove: () => Promise<void> }>) => {
          const h = await promise
          if (active.current !== c || !cloudModeRef.current) void h.remove().catch(() => {})
          else callListeners.current.push(h)
        }
        cloudModeRef.current = true
        try {
          await Promise.all([
            service.addListener('voiceSignal', (e) => {
              if (!owns(e.id)) return
              if (e.type === 'speech-start') { lastHeard.current = Date.now(); clearTimeout(autoTimer.current) }
              if (e.type === 'transcribing' && !generation.current) hint('正在识别…')
            }),
            service.addListener('voiceHeard', (e) => {
              if (!owns(e.id)) return
              if (e.wav) {
                const wav = e.wav
                const sid = e.id
                const questionId = latest.current.question?.id
                const valid = () => owns(sid) && cloudModeRef.current && questionId === latest.current.question?.id
                const echo = speaking.current.until > Date.now() || generation.current ? speaking.current.line : ''
                asrChain.current = asrChain.current.then(async () => {
                  if (!valid()) return
                  try {
                    if (!generation.current) hint('正在识别…')
                    const text = (await transcribeVoiceAuto(latest.current.p, wav)).trim()
                    if (!valid() || !text) return
                    if (!generation.current) hint('')
                    if (echo && isEcho(text, echo)) return
                    const now = Date.now()
                    if (text === lastSent.current.text && now - lastSent.current.at < 3000) return
                    lastSent.current = { text, at: now }
                    // Serialize transcription only. A new utterance must be able to interrupt playback.
                    void onCloudHeard(sid, text).catch(err => { if (valid()) setError(explain(err)) })
                  } catch (err) {
                    if (!valid()) return
                    if (isAsrUnavailable(err)) { await fallbackToSystemMode(); return }
                    const msg = explain(err)
                    if (msg.includes('本机中文语音包')) {
                      pause('请先准备语音包，再点继续接通。')
                      prepareVoicePack()
                      return
                    }
                    errHint(/没听清|没有听清/.test(msg) ? '没听清，请再靠近一点说。' : msg.slice(0, 32))
                    window.setTimeout(() => { if (valid() && !generation.current) hint('') }, 3200)
                  }
                }).catch(() => {})
              } else if (e.text) {
                void onCloudHeard(e.id, e.text)
              }
            }),
            service.addListener('voiceHeardError', (e) => {
              if (!owns(e.id)) return
              if (/录音中断/.test(e.message)) { pause(e.message); return }
              if (!/没听清|没有听清/.test(e.message || '')) errHint((e.message || '识别暂时不可用').slice(0, 32))
            }),
          ].map(observe))
          if (c.signal.aborted) return
          await startCloudCapture()
          if (c.signal.aborted) return
          cloudModeRef.current = true; setCloudMode(true)
          lastHeard.current = 0
          setPhase('listen')
          hint(useOfflineVoice(latest.current.p) ? '本机中文识别已开启，请说话。' : '直接说话就行，我会自动听；轻触语音球可打断。')
          return
        } catch (e) {
          if (active.current !== c) return
          const msg = explain(e)
          if (/权限|permission/i.test(msg) || useOfflineVoice(latest.current.p)) { pause(msg); return }
          await fallbackToSystemMode()
          return
        }
      }
      cloudModeRef.current = false; setCloudMode(false)
      setPhase('listen')
      hint('正在听，请说话…')
      void systemListenLoop(c.signal)
      return
    }
    setPhase('listen')
    hint('正在听，请说话…')
    void listenLoop(c.signal)
  }

  useEffect(() => {
    let ok = true
    verified(false)
    if (active.current) pause('模型连接已切换，请重新接通。')
    try { void ready(endpoint(p).url, p.slot).then((v) => { if (ok) verified(v) }) } catch { verified(false) }
    return () => { ok = false }
  }, [p.api, p.model, p.protocol, p.slot])
  useLayoutEffect(() => {
    const changed = q?.id !== previousId.current
    const answered = !!attempt && attempt.id !== previousAnswer.current
    previousId.current = q?.id; previousAnswer.current = attempt?.id
    if (changed) {
      cut(); shared.current = ''; savedInput.current = ''; lastHeard.current = 0
      setTurns([]); options([]); write(''); preview(''); hint(''); setError('')
      picker.current++
    }
    if (!changed && answered && auto && active.current && stage.current === 'listen' && !generation.current) {
      const stamp = Date.now()
      autoTimer.current = window.setTimeout(() => {
        const quiet = isCloudCall ? lastHeard.current : micStart.current
        if (active.current && !generation.current && stage.current === 'listen' && quiet < stamp && latest.current.attempt?.id === attempt?.id) {
          void sendRef.current('我刚交了这道题，按我的实际作答只提醒最关键的一步。')
        }
      }, 900)
    }
  }, [q?.id, attempt?.id, attempt?.noteUpdatedAt])
  useEffect(() => {
    const timer = setInterval(() => {
      if (start.current) tick(Math.floor((accumulated.current + Date.now() - start.current) / 1000))
    }, 1000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    const hide = () => { if (document.hidden && active.current) pause('通话已暂停，回到前台后点继续。') }
    const back = (e: Event) => {
      if (document.querySelector('dialog.voice-pack[open]')) return
      if (small) return
      e.preventDefault(); e.stopImmediatePropagation()
      if (optsOpen) setOptsOpen(false)
      else if (panelOpen) setPanelOpen(false)
      else if (stage.current === 'ready') leave()
      else minimize()
    }
    const step = (e: Event) => {
      const d = (e as CustomEvent<{ id: string; text: string }>).detail
      if (!d.text.trim() || d.id !== latest.current.question?.id) return
      if (!active.current || stage.current === 'connecting') { fold(false); setError('请先接通再分享思路。'); return }
      shared.current = d.text
      void sendRef.current('沿着我刚写的思路帮我看下一步，先不要直接给答案。')
    }
    const escape = (e: KeyboardEvent) => { if(e.key === 'Escape') back(e) }
    window.addEventListener('keydown',escape)
    const expand = () => fold(false)
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('coach-back', back, true)
    window.addEventListener('expand-call', expand)
    window.addEventListener(shareStep, step)
    return () => { window.removeEventListener('keydown',escape); window.removeEventListener('coach-back', back, true); window.removeEventListener('expand-call', expand); window.removeEventListener(shareStep, step); document.removeEventListener('visibilitychange', hide) }
  }, [small, panelOpen, optsOpen])
  useLayoutEffect(() => () => { stop(); picker.current++ }, [])
  useLayoutEffect(() => {
    if (!small) return
    document.body.classList.add('voice-docked')
    return ()=>document.body.classList.remove('voice-docked')
  },[small])
  useLayoutEffect(() => {
    const el = content.current
    if (el) el.scrollTop = el.scrollHeight
  }, [turns, thinking, phase, panelOpen])
  useEffect(() => {
    if (small) return
    const old = document.body.style.overflow; document.body.style.overflow = 'hidden'
    const prior = document.activeElement as HTMLElement | null
    const root = document.getElementById('root')
    if (root) root.inert = true
    return () => { if (root) root.inert = false; document.body.style.overflow = old; if (prior?.isConnected) prior.focus({ preventScroll: true }) }
  }, [small])
  function keep() {
    if (!q || !savedInput.current || attempt) return
    const old = draftFor(q.id), more = savedInput.current
    if ((old + '\n' + more).trim().length > noteLimit) { setError('思路超过 800 字，先精简一下。'); return }
    const value = (old + '\n' + more).trim()
    saveDraft(q.id, value); window.dispatchEvent(new CustomEvent(updateDraft, { detail: { id: q.id, value } }))
    savedInput.current = ''; hint('已填入本题思路，可在题目旁修改。')
  }
  function pick(ref: HTMLInputElement | null) {
    if (!ref) return
    if (p.textOnly) { setError('当前模型设置为仅文字，请先在模型设置中开启读图。'); return }
    ref.click()
  }
  async function attach(file?: File) {
    if (!file) return
    const id = ++picker.current; processing(true)
    try {
      const data = await photo(file, 0)
      if (id === picker.current) { preview(data); hint('图片已选好，点发送即可提问。') }
    } catch (e) { if (id === picker.current) setError(explain(e)) }
    finally { if (id === picker.current) processing(false) }
  }
  function toggleMic() {
    if (!active.current || phase === 'connecting') {
      if (!connected) { setError('请先保存当前接口密钥再接通。'); return }
      void connect()
      return
    }
    const nextMuted = !mutedRef.current
    mutedRef.current = nextMuted
    setMuted(nextMuted)
    if (nextMuted) {
      // Invalidate only audio input. The reply controller and TTS session
      // belong to the current answer and survive mute/unmute.
      silenceSystemMic()
      hint('')
      if (isCloudCall) {
        const id = callId.current
        callId.current = ''
        if (id) void service.callStop({ id, keepPlayback:true }).catch(() => {})
      }
    } else {
      if (isCloudCall) {
        setError('')
        const capture = startCloudCapture(true)
        const id = callId.current
        void capture.then(() => {
          if (id === callId.current) hint('麦克风已开启，直接说话')
        }).catch(e => {
          if (id === callId.current) pause(explain(e))
        })
      } else {
        if (active.current) void systemListenLoop(active.current.signal)
        hint('正在听，请说话…')
      }
    }
  }
  async function submitTyped() {
    const command = typed.trim() || (img ? '帮我看这张题目或草稿，先说哪一步需要检查。' : '')
    if (!command || busy || thinking || phase === 'connecting') return
    if (!active.current) {
      if (!connected) { setError('请先在模型连接中保存当前接口密钥。'); return }
      await connect()
      if (!active.current) return
    }
    void send(command, img)
  }

  const command = typed.trim() || (img ? '帮我看这张题目或草稿，先说哪一步需要检查。' : '')
  const lastAssistant = turns.filter((t) => t.role === 'assistant').at(-1)?.text || ''
  const lastUser = turns.filter((t) => t.role === 'user').at(-1)?.text || ''
  const partial = tip.startsWith('听到：') ? tip.slice(3) : ''
  const clock = new Date(elapsed * 1000).toISOString().slice(elapsed>=3600?11:14, 19)
  const starting = phase === 'ready' || phase === 'pause'
  const callTitle = heading
  const callState = phase === 'ready' ? '语音模式' : phase === 'connecting' ? '正在接通' : phase === 'pause' ? '已暂停' : clock
  const pillText = phase === 'ready' ? '开始语音对话' : phase === 'connecting' ? '正在接通…' : phase === 'pause' ? '继续通话'
    : phase === 'wait' ? '正在思考' : phase === 'talk' ? '正在回答' : muted ? '已静音' : tip.includes('正在识别') ? '正在识别' : '正在听'
  const orbLabel = starting ? '接通通话' : phase === 'talk' || phase === 'wait' ? '打断回答' : muted ? '恢复收音' : '暂停收音'
  const captionLine = phase === 'pause' ? '轻点麦克风继续'
    : phase === 'connecting' ? '正在准备麦克风'
    : muted && phase==='listen' ? '轻点麦克风恢复收音'
    : phase === 'wait' ? lastUser
    : phase === 'talk' ? (lastAssistant || '正在回答…').replace(/\s+/g,' ').slice(-68)
    : partial || (/没听清|没听到|正在恢复|正在重新|识别失败|暂时|重试|超时|请用手机|打断|已填入/.test(tip) ? tip : lastAssistant.replace(/\s+/g,' ').slice(-60) || lastUser || '请直接说话')
  const localInput = useOfflineVoice(p)
  // Full math and multiline replies belong in the transcript. In the narrow
  // dock a rendered display equation can be taller than its entire container.
  const dockLabel = error ? '查看提示' : muted ? '已静音' : starting ? phase==='ready'?'待接通':'已暂停' : labels[phase]
  const dockPreview = (error || (showCaption ? partial || lastAssistant || lastUser || heading : heading))
    .replace(/\$\$[^$]*\$\$|\$[^$]+\$/g,'〔公式〕').replace(/\s+/g,' ').trim()
  const openPanel = () => {setOptsOpen(false);setPanelOpen(true)}
  const toggleCaption = () => {setOptsOpen(false);setShowCaption(v=>!v)}
  function tapOrb() {
    if (optsOpen) {setOptsOpen(false);return}
    if (phase === 'listen') {toggleMic();return}
    if (phase === 'talk' || phase === 'wait') { cut(); hint('已打断，直接说就行。'); return }
    if (starting) {
      if (!connected) { setError('还没有保存当前接口密钥，点下方「查看模型连接」填写。'); return }
      void connect()
    }
  }
  function tapPill() {
    if (phase === 'talk' || phase === 'wait') { cut(); hint('已打断，直接说就行。'); return }
    if (starting) { if (connected) void connect(); else setError('请先保存当前接口密钥。'); return }
    if (phase === 'listen') toggleMic()
  }
  function primaryAction() {
    if (phase === 'connecting') { leave(); return }
    if (starting) {
      if (!connected) { setError('请先在模型连接中保存当前答题接口的密钥。'); return }
      void connect()
    } else leave()
  }

  return createPortal(
    <div role={small ? 'region' : 'dialog'} aria-modal={small ? undefined : true} aria-label="语音通话" className={small ? 'live-dock' : 'live-full voice-room'} data-phase={phase} data-muted={muted} data-panel={panelOpen ? 'open' : 'closed'}>
      <input hidden type="file" accept="image/*" capture="environment" ref={camera} aria-label="拍照识题" onChange={(e) => { void attach(e.target.files?.[0]); e.target.value = '' }} />
      <input hidden type="file" accept="image/*" ref={gallery} aria-label="相册选图" onChange={(e) => { void attach(e.target.files?.[0]); e.target.value = '' }} />
      {small ? <div className="dock-row">
        <button className="live-expand" onClick={() => fold(false)} aria-label="展开通话" aria-describedby="voice-dock-preview">
          <i aria-hidden="true"/><span>{dockLabel}</span><ChevronDown size={14} aria-hidden="true"/>
          <small id="voice-dock-preview">{dockPreview}</small>
        </button>
        <button aria-label="通话拍照" onClick={() => pick(camera.current)}><Camera /></button>
        {phase === 'talk' || phase === 'wait' ? <button aria-label="打断回答" onClick={cut}><Square /></button> : null}
        <button aria-label={alive ? muted ? '取消静音' : '静音' : '继续通话'} aria-pressed={muted} disabled={phase==='connecting'} onClick={toggleMic}>{alive&&!muted ? <Mic /> : <MicOff />}</button>
        <button className="live-end" aria-label="挂断" onClick={leave}><X /></button>
      </div> : <>
        <header className="voice-topbar">
          <div className="voice-topactions">
            <button type="button" className="voice-icon-btn" aria-label="收起通话" onClick={minimize}><ChevronDown size={25}/></button>
          </div>
          <div className="voice-topcopy">
            <b data-testid="voice-call-title">{callTitle}</b>
            <span data-testid="voice-call-timer">{callState}</span>
          </div>
          <div className="voice-topactions">
            <button type="button" className="voice-icon-btn voice-cc" aria-label={showCaption?'隐藏字幕':'显示字幕'} aria-pressed={showCaption} onClick={toggleCaption}><Captions size={23}/></button>
            <button type="button" className="voice-icon-btn voice-sliders" aria-label="通话选项" aria-expanded={optsOpen} onClick={() => setOptsOpen((v) => !v)}><SlidersHorizontal size={21}/></button>
          </div>
          {optsOpen && <>
            <div className="voice-scrim" onClick={()=>setOptsOpen(false)} />
            <div className="voice-opts" role="menu" aria-label="通话选项">
              <div className="voice-route"><strong>{p.model || '当前模型'}</strong><small>{localInput?'本机中文识别 · 在线自然朗读': isCloudCall?'语音转写 · 在线自然朗读':'系统识别与朗读'}</small></div>
              <button type="button" role="menuitem" onClick={openPanel}><MessageSquareText/>打开文字对话</button>
              <button type="button" role="menuitem" onClick={toggleCaption}><Captions/>{showCaption ? '隐藏字幕' : '显示字幕'}</button>
              {android && (
                <div className="voice-tone-menu" style={{ display: 'grid', gap: 6 }}>
                  <VoiceToneRows value={voiceChoice} onPick={(id) => { setVoiceChoice(writeCallVoice(id)) }} onPreview={onTonePreview} previewId={tonePreviewId} />
                </div>
              )}
              <button type="button" role="menuitem" onClick={() => { leave(); props.configure() }}><SlidersHorizontal/>查看模型连接</button>
            </div>
          </>}
        </header>

        <div className="voice-body" hidden={panelOpen}>
          <div className="voice-center">
            <button type="button" className="voice-orb" onClick={tapOrb} aria-label={orbLabel} data-testid="voice-orb" disabled={phase==='connecting'}>
              <VoiceOrb phase={phase} muted={muted} hidden={panelOpen}/>
            </button>
            <div className="voice-status">
              <button type="button" className="voice-state-action" onClick={tapPill} data-testid="voice-status-pill" disabled={phase==='connecting'}>
                {phase==='talk'||phase==='wait'?<span className="voice-eq" aria-hidden="true"><i/><i/><i/><i/></span>:null}
                {pillText}
              </button>
              {phase === 'ready' && connected && <p className="voice-ready-tip">轻点语音球或下方声波开始</p>}
              {phase !== 'ready' && showCaption && !error && <p className="voice-sub-caption" aria-live="polite" data-testid="voice-caption-line">{captionLine}</p>}
              {(phase === 'talk'||phase==='wait') && !error && <span className="voice-interrupt">轻点语音球打断</span>}
              {error && <p className="voice-error-inline" role="alert">{error}</p>}
              {starting && !connected && <button type="button" className="voice-config-btn" onClick={() => { leave(); props.configure() }}>查看模型连接</button>}
              {error && android && /麦克风权限|permission/i.test(error) &&
                <button type="button" className="voice-config-btn" onClick={() => { void service.openPermissionSettings?.() }}>去系统设置开启麦克风</button>}
            </div>
          </div>
        </div>

        {panelOpen && <section className="voice-sheet" role="region" aria-label="通话文字与记录" data-testid="voice-text-sheet">
          <div className="voice-sheet-head">
            <div className="voice-sheet-title">
              <b>通话记录</b>
              <small>{p.model} · 回答同步保存在「问老师」</small>
            </div>
            <button type="button" aria-label="关闭文字面板" onClick={() => setPanelOpen(false)}><X size={20} /></button>
          </div>
          <div className="voice-sheet-body" ref={content}>
            {turns.length > 0 || thinking ? <div className="voice-transcript" aria-label="通话文字">
              {turns.map((t) => <div key={t.id} className={'voice-bubble ' + t.role}>
                {t.imageIds && <MessageImages imageIds={t.imageIds} />}
                {(t.text || t.role === 'assistant') && <MathText as="div" text={t.role === 'user' ? t.text : (t.text || '…')} isMath={sub === 'math'} />}
              </div>)}
              {thinking && !turns.some((t) => t.streaming) && <div className="voice-bubble assistant voice-typing"><i /><i /><i /></div>}
            </div> : <p className="voice-sheet-empty">{alive ? '直接说话，或在这里打字、发图片，老师回答会同步显示在这里。' : '接通后可直接说话；也可以现在打字或发图片，发送时会自动接通。'}</p>}
            {alive && q && !attempt && savedInput.current && <button type="button" className="voice-keep-btn" onClick={keep}>把刚才的话记入本题思路</button>}
            {alive && <StudyChoices actions={actions} launch={launch} />}
            <label className="live-guide"><input type="checkbox" checked={auto} onChange={(e) => { coach(e.target.checked); clearTimeout(autoTimer.current) }} />交题后自动提示一步</label>
          </div>
          {error && <p className="voice-error-inline" role="alert">{error}</p>}
          {img && <div className="voice-preview-bar"><div className="live-preview"><img src={img} alt="待发送照片" /><span>确认后发送</span><button type="button" aria-label="移除照片" onClick={() => { preview(''); hint('') }}><X size={16} /></button></div></div>}
          <form className="voice-text-form" onSubmit={(e) => { e.preventDefault(); void submitTyped() }}>
            <div className="voice-text">
              <button type="button" aria-label="拍照" onClick={() => pick(camera.current)}><Camera /></button>
              <button type="button" aria-label="相册" onClick={() => pick(gallery.current)}><ImagePlus /></button>
              <input aria-label="通话文字输入" maxLength={1200} value={typed} placeholder={busy ? '处理中…' : thinking ? '老师正在回答，可直接插话…' : '发消息…'} onChange={(e) => write(e.target.value)} />
              <button type="submit" disabled={!command || busy || thinking || phase === 'connecting'} aria-label="发送给通话老师"><ArrowUp /></button>
            </div>
          </form>
          {!connected && phase !== 'connecting' && <div className="voice-panel-config"><button type="button" className="voice-config-btn" onClick={() => { leave(); props.configure() }}>查看模型连接</button></div>}
        </section>}

        <div className="voice-controls" role="group" aria-label="通话控制">
          <button type="button" className="voice-ctrl voice-ctrl-camera" aria-label="拍照提问" onClick={() => { openPanel(); pick(camera.current) }}><Camera/></button>
          <button type="button" className="voice-ctrl voice-ctrl-text" onClick={() => {setOptsOpen(false); setPanelOpen(v=>!v)}} aria-expanded={panelOpen} aria-label="通话文字与记录"><MessageSquareText/></button>
          <button type="button" className={'voice-ctrl voice-ctrl-mic' + (muted ? ' is-muted' : '') + (starting ? ' is-start':'')} disabled={phase === 'connecting'} onClick={starting?primaryAction:toggleMic}
            aria-label={starting ? (phase === 'ready' ? '接通' : '继续') : muted ? '取消静音' : '静音'}>
            {phase === 'connecting' ? <span className="voice-spinner"/> : phase==='ready'?<AudioLines/>:muted?<MicOff/>:<Mic/>}
          </button>
          <button type="button" className="voice-ctrl voice-ctrl-end" onClick={leave} aria-label={phase==='ready'?'退出通话':'挂断'}><X/></button>
        </div>
        <p className="voice-disclaimer">{localInput?'本机中文识别 · ':''}AI 回答仅供参考</p>
      </>}
    </div>,
    document.body
  )
}
