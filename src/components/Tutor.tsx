import {questionRef} from '../lib/questionSource'
import {SheetSelect,confirmAction} from "./Sheets"
import { examIntent, examReply, readPersonalStudy } from '../lib/personalStudy'
import {StudyChoices} from './StudyChoices'
import {HedgehogAvatar} from './StudyTools/DeskPet'
import {actionPrompt,makeCatalog,spokenChoice,suggest,type StudyAction} from '../lib/studyActions'
import {Phone,ArrowUpRight,Eye,EyeOff,KeyRound,ChevronDown,Server,SlidersHorizontal,Globe,Check,ScanText,MessagesSquare} from 'lucide-react'
import {draftFor,explanationFor,guideByReason} from '../lib/solutionNotes'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import {
  ArrowUp, Plus,
  Brain,
  Camera,
  ChevronRight,
  FileText,
  ImagePlus,
  Loader2,
  RotateCcw,
  Settings2,
  Sparkles,
  Square,
  Target,
  Trash2,
  Volume2,
  X,
  Mic,
} from 'lucide-react'
import type { Question, Subject } from '../types/question'
import type { AppState, GrowthReflectionAnalysis, GrowthStage, LearnerProfileMemory } from '../types/storage'
import { MathText } from './MathText'
import { exam, todaySet, type Settings } from '../lib/coach'
import { glmFlash, isGlm, presets, protocols, detect, endpoint, profileKey, profileLabel, type Profile, type Protocol, type SavedProfile } from '../lib/modelApi'
import { ModelPicker, readOptions } from './ModelPicker'
import {
  probe,
  probeImage,
  android,
  service,
  ask,
  analyzeStageReflection,
  extractLearnerMemoryFromChat,
  forget,
  generateAdaptiveDrillQuestions,
  generateStageDepthQuestions,
  offline,
  planMinutes,
  onSpeechDone,
  photo,
  readFile,
  ready,
  save,
  speech,
  storedKeys,
} from '../lib/tutor'
import {hear} from '../lib/liveAudio'
import {isGlmSpeech, usesRecordedVoice, useOfflineVoice, speakVoice, cancelVoiceSpeech} from '../lib/voiceSpeech'
import { readCallVoice } from '../lib/edgeVoice'
import {createVoiceHold} from '../lib/voiceHold'
import {prepareVoicePack,voicePackNeeded} from './VoicePack'
import {useVoiceSelfTest,VoiceSelfTestPanel} from './VoiceSelfTest'
import {VoicePill} from './VoicePill'
import {cleanSpeech} from '../lib/callSpeech'
import {MessageImages,ImageViewer,type ViewerState} from './ImageViewer'
import {getImages,putImages} from '../lib/imageStore'
import {getThoughtDraftImageIds} from '../lib/thoughtDraft'
import { credentialMatches } from '../lib/modelCatalog'
import {
  applyMemoryPatch, type LearnerMemoryPatch,
  buildAdaptiveDrillSet,
  buildRecentPracticeBundle,
  extractMemoryPatchFromReply,
  formatLearnerMemoryForPrompt,
} from '../lib/learnerMemory'
import { createEmptyLearnerMemory } from '../lib/storage'
import {
  depthLabel,
  formatStageAttempts,
  growthContextForPrompt,
  localReflectionFallback,
  pickQuestionsForType,
} from '../lib/growthCoach'
import { plainReply } from '../lib/reply'

import {activeJob, beginQuestion, clearDialogue, dialogue, finishQuestion, historyFor, progress, stopQuestion, subscribeDialogue, unsaved, type Exchange} from '../lib/dialogue'
import './companion.css'

// Keeps the latest question/reply context for in-memory retry; durable images live in imageIds (IndexedDB).
const lastAttempt: Partial<Record<Subject,{id:string;picture:string;imageIds?:string[];text:string;context:string}>> = {}
if(typeof window!=='undefined') window.addEventListener('coach-reset',()=>{delete lastAttempt.math;delete lastAttempt.eng})

export type TutorProps = {
  q?: Question
  subject?: Subject
  bank?: Question[]
  directConfig?:boolean
  practiceBank?: Question[]
  saveEssay?: (id:string, title:string, text:string)=>void
  state?: AppState
  settings: Settings
  change: (x: Partial<Settings>) => void
  summary: string
  answer?: string
  startAttachments?:boolean
  initial?: string
  sendNow?: boolean
  pet?: boolean
  dial?:(pet?:boolean,image?:string)=>void
  inCall?:boolean
  onCite?:(source:Question)=>void
  launchAction?:(a:StudyAction)=>void
  autoHandoff?: boolean
  handoffAttemptIds?: string[]
  learnerMemory?: LearnerProfileMemory
  onPatch?: (patch:LearnerMemoryPatch)=>void
  onUpdateMemory?: (next: LearnerProfileMemory) => void
  onLaunchAdaptiveDrill?: (
    questions: Question[],
    title: string,
    rationale: string,
    isCustomAi: boolean,
    minutes?: number,
    scopeId?: string,
    stageId?: string
  ) => void
  growthEnabled?: boolean
  growthFocus?: { stageId?: string; action?: 'depth' | 'reflect' }
  onMarkGrowthRead?: () => void
  onSaveStageReflection?: (stageId: string, text: string, analysis: GrowthReflectionAnalysis) => void
}

const err = (e: unknown) => (e instanceof Error ? e.message : '操作失败，请重试')

const DIFFICULTY_LABEL: Record<'foundation' | 'standard' | 'challenge', string> = {
  foundation: '稳基起步',
  standard: '标准提分',
  challenge: '冲刺进阶',
}

const SEVERITY_STYLE: Record<'high' | 'medium' | 'improving', { label: string; cls: string }> = {
  high: {
    label: '重点攻克',
    cls: 'bg-rose-600/12 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300',
  },
  medium: {
    label: '需巩固',
    cls: 'bg-amber-600/12 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300',
  },
  improving: {
    label: '进步中',
    cls: 'bg-emerald-600/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300',
  },
}

const TREND_STYLE: Record<'worse' | 'steady' | 'better', { label: string; cls: string }> = {
  worse: {
    label: '在变差',
    cls: 'bg-rose-600/12 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300',
  },
  steady: {
    label: '持平',
    cls: 'bg-amber-600/12 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300',
  },
  better: {
    label: '在好转',
    cls: 'bg-emerald-600/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300',
  },
}

export function Tutor({
  q,
  subject = 'math',
  bank = [],
  directConfig=false,
  practiceBank = bank,
  saveEssay,
  state,
  settings: p,
  change,
  summary,
  answer,
  startAttachments=false,initial,sendNow=false,pet=false,dial,inCall,launchAction,onCite,
  autoHandoff = false,
  handoffAttemptIds,
  learnerMemory,
  onUpdateMemory, onPatch,
  onLaunchAdaptiveDrill,
  growthEnabled,
  growthFocus,
  onMarkGrowthRead,
  onSaveStageReflection,
}: TutorProps) {
  const voiceActive=useRef(inCall);voiceActive.current=inCall
  const catalog=useMemo(()=>state?makeCatalog(subject,practiceBank,state,p.metrics):[],[subject,practiceBank,state,p.metrics])
  const { rows } = useSyncExternalStore(subscribeDialogue,()=>dialogue(subject),()=>dialogue(subject))
  const turns = useMemo(()=>historyFor(rows),[rows])
  const currentJob = activeJob(subject)
  const pending = !!currentJob
  const last = rows.at(-1)
  const [continued,setContinued]=useState<Question>()
  const currentQuestion = q || continued
  const mounted = useRef(false)
  const subjectName = subject==='math'?'高数':'英语'
  const [online,setOnline] = useState(typeof navigator==='undefined' || navigator.onLine!==false)
  useEffect(()=>{
    mounted.current=true
    const changeOnline=()=>setOnline(navigator.onLine)
    window.addEventListener('online',changeOnline)
    window.addEventListener('offline',changeOnline)
    return ()=>{mounted.current=false;window.removeEventListener('online',changeOnline);window.removeEventListener('offline',changeOnline)}
  },[])
  const sent=useRef(false)
  const [attachments,showAttachments]=useState(startAttachments)
  const [draft, setDraft] = useState(initial || '')
  const [config, setConfig] = useState(directConfig)
  const [revealKey,reveal]=useState(false)
  const [providers,showProviders]=useState(false)
  const [showMemory, setShowMemory] = useState(false)
  const [memoryBanner, setMemoryBanner] = useState<string | null>(null)
  const [extractingMemory, setExtractingMemory] = useState(false)
  const [generatingDrill, setGeneratingDrill] = useState(false)
  const [generatingChatDrill, setGeneratingChatDrill] = useState(false)
  const [styleDraft, setStyleDraft] = useState('')
  // 默认选中智谱 GLM：未配置任何服务时直接给出免费 Flash 系列的接口与模型。
  const [api, setApi] = useState(p.api || glmFlash.api),
    [model, setModel] = useState(p.model || (p.api ? '' : glmFlash.model)),
    [key, setKey] = useState('')
  const [store, setStore] = useState(true),
    [connected, setConnected] = useState(false)
  const [msg, note] = useState('')
  const [image, setImage] = useState(''),
    [pages, setPages] = useState<string[]>([]),
    [page, setPage] = useState(0)
  const [file, setFile] = useState(''),
    [excerpt, setExcerpt] = useState(''),
    [stage, setStage] = useState(0)
  const [cite, setCite] = useState(true),
    [speaking, setSpeaking] = useState(false)
  const [showDoc, setShowDoc] = useState(true)
  const [handoffAttached, setHandoffAttached] = useState(!!last?.batch && !q)
  type VoiceStage = 'idle' | 'starting' | 'recording' | 'captured' | 'transcribing' | 'listening'
  const [voiceState, setVoiceState] = useState<VoiceStage>('idle')
  const [voiceSeconds, setVoiceSeconds] = useState(0)
  const [voiceLive, setVoiceLive] = useState('')
  const [voiceError, setVoiceError] = useState('')
  const selfTestCtl = useVoiceSelfTest(p, { canStart: () => !inCall && voiceState === 'idle' })
  const { selfTesting } = selfTestCtl
  const [voiceCancelling, setVoiceCancelling] = useState(false)
  const holdToTalk = android
  const voicePress = useRef<ReturnType<typeof createVoiceHold> | null>(null)
  const voiceAbort = useRef<AbortController | null>(null)
  const [viewer, setViewer] = useState<ViewerState | null>(null)
  const retryFileRef = useRef<HTMLInputElement>(null)
  const retryRowRef = useRef<Exchange | null>(null)

  const input = useRef<HTMLTextAreaElement>(null)
  const ref = useRef<AbortController | null>(null),
    end = useRef<HTMLDivElement>(null),
    doc = useRef<HTMLDivElement>(null)
  const autoHandoffFiredRef = useRef(false)

  const [protocol, setProtocol] = useState<Protocol>(p.protocol || detect(p.api || glmFlash.api))
  const [testing, setTesting] = useState(false),
    [saving, setSaving] = useState(false)
  const [verified, setVerified] = useState(false)
  const [vendor, setVendor] = useState(
    () => presets.find((x) => (p.api || glmFlash.api) === x[1] && x[2] === protocol)?.[0] || ''
  )
    const [options, setOptions] = useState(() => (p.api ? readOptions(p) : readOptions(glmFlash)))

  const normalized = api
    .trim()
    .replace(/\/models\/?$/i, '')
    .replace(/\/models\/[\w.-]+:generateContent\/?$/i, '')
  const current = {
    api: normalized,
    model,
    protocol,
    effort: options.effort,
    visionModel: options.visionModel,
    textOnly: options.textOnly,
  }
  function resolveURL(input: Profile) {
    try {
      return endpoint(input).url
    } catch {
      return ''
    }
  }
  const [hasSaved, setHasSaved] = useState(false)
  const endpointUrl = resolveURL(current),
    activeUrl = resolveURL(p),
    saveUrl = endpointUrl || resolveURL({ ...current, model: current.model || 'placeholder' })
  const busy = testing || saving

  const memory = learnerMemory ?? state?.learnerMemory ?? createEmptyLearnerMemory()
  const subjectWeakPoints = useMemo(
    () => memory.weakPoints.filter((w) => w.subject === subject),
    [memory.weakPoints, subject]
  )
  const subjectInsights = useMemo(
    () => memory.recentInsights.filter((i) => i.subject === subject),
    [memory.recentInsights, subject]
  )
  const subjectErrorTypes = useMemo(
    () => (memory.errorTypes ?? []).filter((e) => e.subject === subject),
    [memory.errorTypes, subject]
  )
  const subjectFocus = memory.recommendedFocus?.[subject]
  const memoryCount =
    subjectWeakPoints.length + memory.habits.length + memory.strengths.length + subjectErrorTypes.length
  const growthState = growthEnabled ? state?.growthCoach : undefined
  const growthMessages = useMemo(
    () =>
      (growthState?.messages ?? [])
        .filter((m) => m.subject === subject)
        .slice()
        .sort((a, b) => a.at - b.at)
        .slice(-3),
    [growthState?.messages, subject]
  )
  const activeGrowthStage = useMemo(() => {
    const id = growthFocus?.stageId ?? growthMessages.at(-1)?.stageId
    return id ? growthState?.stages[id] : undefined
  }, [growthFocus?.stageId, growthMessages, growthState?.stages])
  const promptGrowthContext = useMemo(() => growthContextForPrompt(growthState, subject), [growthState, subject])
  const [generatingDepth, setGeneratingDepth] = useState(false)
  const [analyzingReflection, setAnalyzingReflection] = useState(false)
  const [reflectionDraft, setReflectionDraft] = useState('')
  const growthInputRef = useRef<HTMLTextAreaElement>(null)
  const growthActionRef = useRef('')
  const growthCtrl = useRef<AbortController | null>(null)

  const recentBundle = useMemo(() => {
    if (!state || bank.length === 0) {
      return {
        subject,
        entries: [],
        wrongCount: 0,
        halfCount: 0,
        masteredCount: 0,
        summaryLine: '',
        promptText: '',
      }
    }
    return buildRecentPracticeBundle(subject, bank, state, {
      limit: 8,
      specificAttemptIds: handoffAttemptIds,
    })
  }, [subject, bank, state, handoffAttemptIds])

  const missed=recentBundle.entries.find(e=>e.attempt.tier!=='mastered')
  const focusTopic=currentQuestion && cite ? currentQuestion.moduleName : subjectWeakPoints.find(w=>w.severity!=='improving')?.topic || (missed ? missed.question.moduleName : '')
  const lastQuestion=last?.question && !currentQuestion ? bank.find(x=>x.subject===subject && x.id===last.question) : undefined
  const plannedMinutes=last?.local && last.reply?.startsWith('今天留 ') ? Number(last.reply.match(/^今天留 (\d+) 分钟/)?.[1]) : 0
  const working =
    pending || generatingDrill || generatingChatDrill || generatingDepth || extractingMemory || analyzingReflection
  let latestTeacherId: string | undefined
  for (let idx = rows.length - 1; idx >= 0; idx -= 1) {
    const row = rows[idx]
    if (row.reply && !row.local && !row.via) {
      latestTeacherId = row.id
      break
    }
  }
  useEffect(() => {
    setStyleDraft(memory.teachingStyle || '')
  }, [memory.teachingStyle])

  useEffect(() => {
    if (growthEnabled) onMarkGrowthRead?.()
  }, [subject, growthFocus?.stageId, growthEnabled])

  useEffect(() => {
    let live = true
    void ready(activeUrl).then((value) => {
      if (live) setConnected(value)
    })
    return () => {
      live = false
    }
  }, [activeUrl])

  useEffect(() => {
    let live = true
    setHasSaved(false)
    void ready(endpointUrl).then((v) => {
      if (live) setHasSaved(v)
    })
    return () => {
      live = false
    }
  }, [endpointUrl, config])

  useEffect(() => onSpeechDone(() => setSpeaking(false)), [])
  useEffect(
    () => () => {
      ref.current?.abort()
      growthCtrl.current?.abort()
      if(!voiceActive.current)void speech('').catch(() => {})
    },
    []
  )
  useEffect(() => {
    const scroll=end.current?.parentElement
    if(!scroll)return
    if(!rows.length){scroll.scrollTop=0;return}
    const answer=scroll.querySelector<HTMLElement>('article:last-of-type .assistant')
    if(answer && answer.clientHeight>scroll.clientHeight*.9){
      scroll.scrollTop+=answer.getBoundingClientRect().top-scroll.getBoundingClientRect().top-8
    }else scroll.scrollTop=scroll.scrollHeight
  }, [rows, pending, config, showMemory])

  function edited() {
    note('')
    setVerified(false)
  }
  function choose(name: string) {
    edited()
    showProviders(false)
    reveal(false)
    if(name===vendor&&name)return
    setKey('')
    setVendor(name)
    const preset = presets.find((x) => x[0] === name)
    if (preset) {
      setOptions(readOptions())
      setApi(preset[1])
      setProtocol(preset[2])
      const flash=name===glmFlash.name
      setModel(flash?glmFlash.model:'')
      if(flash)setOptions(readOptions(glmFlash))
    }else{
      setApi('');setProtocol('chat');setModel('');setOptions(readOptions())
    }
  }
  function editUrl(value: string) {
    edited()
    setVendor('')
    setModel('')
    setOptions(readOptions())
    if (key && api.trim()) {
      try {
        if (new URL(value).origin !== new URL(api).origin) setKey('')
      } catch {
        if (!value.trim()) setKey('')
      }
    }
    setApi(value)
    const embedded = value.trim().match(/\/models\/([\w.-]+):generateContent\/?$/i)
    if (embedded) setModel(embedded[1])
    if (
      /(?:chat\/completions|messages|responses|:generateContent)\/?$/i.test(value.trim()) ||
      protocol === 'chat'
    )
      setProtocol(detect(value))
  }
  async function test(vision = false) {
    if (busy) return
    const ctrl = new AbortController()
    ref.current = ctrl
    setTesting(true)
    edited()
    try {
      if (vision && options.separate && !options.visionModel) throw Error('请先选择读图模型。')
      await (vision ? probeImage : probe)(current, key, ctrl.signal)
      if (!ctrl.signal.aborted) {
        if (key.trim() && store) {
          await save(endpointUrl, key, true)
          setSavedKeys(await storedKeys())
        }
        setVerified(true)
        note(
          vision
            ? '读图验证成功，模型正确识别了测试图中的数字。'
            : '连接成功，已收到模型回复。请保存这组设置。'
        )
      }
    } catch (e) {
      if (!ctrl.signal.aborted) note(err(e))
    } finally {
      if (ref.current === ctrl) {
        ref.current = null
        setTesting(false)
      }
    }
  }
  const profiles = p.profiles || []
  const [savedKeys, setSavedKeys] = useState<string[]>([])
  useEffect(() => {
    if (!config) return
    let live = true
    void storedKeys()
      .then((urls) => { if (live) setSavedKeys(urls) })
      .catch(() => { if (live) setSavedKeys([]) })
    return () => { live = false }
  }, [config, profiles.length])
  useEffect(() => {
    const refresh = () => { void storedKeys().then(setSavedKeys).catch(() => {}) }
    window.addEventListener('zhidu-vault-changed', refresh)
    return () => window.removeEventListener('zhidu-vault-changed', refresh)
  }, [])
  // 密钥只填一次：输入后自动按当前接口保存，切换接口再切回来不用重填。
  useEffect(() => {
    const value = key.trim()
    if (!value || !saveUrl || !store) return
    const id = setTimeout(() => {
      void save(saveUrl, value, true).then(() => storedKeys()).then(setSavedKeys).catch(() => {})
    }, 900)
    return () => clearTimeout(id)
  }, [key, saveUrl, store])
  // 登录账号恢复模型连接后，把设置里的当前连接同步到连接面板。
  const modelSig = `${p.api||''}|${p.model||''}|${p.protocol||''}|${p.effort||''}|${p.visionModel||''}|${p.textOnly?'1':'0'}`
  const lastModelSig = useRef(modelSig)
  useEffect(() => {
    if (lastModelSig.current === modelSig) return
    lastModelSig.current = modelSig
    const nextApi = p.api || glmFlash.api
    setApi(nextApi)
    setModel(p.model || (p.api ? '' : glmFlash.model))
    setProtocol(p.protocol || detect(nextApi))
    setOptions(readOptions(p))
    setVendor(presets.find((x) => x[1] === nextApi && x[2] === (p.protocol || detect(nextApi)))?.[0] || '')
    setKey('')
  }, [modelSig])
  const endpointHasSaved = (!!saveUrl && savedKeys.some((saved) => credentialMatches(saved, saveUrl))) || hasSaved
  const hasStoredKey = (item: SavedProfile) => {
    const url = resolveURL(item)
    return !!url && savedKeys.some((saved) => credentialMatches(saved, url))
  }
  function switchProfile(item: SavedProfile) {
    if (busy) return
    const next: Profile = { api: item.api, model: item.model, protocol: item.protocol, effort: item.effort, visionModel: item.visionModel, textOnly: item.textOnly }
    change(next)
    setApi(item.api)
    setModel(item.model)
    setProtocol(item.protocol || detect(item.api))
    setOptions(readOptions(item))
    setKey('')
    setVendor(presets.find((x) => x[1] === item.api && x[2] === (item.protocol || detect(item.api)))?.[0] || '')
    edited()
    note('已切换到「' + item.name + '」，对话记录保持不变。')
  }
  async function removeProfile(item: SavedProfile) {
    if (busy) return
    const url = resolveURL(item)
    if (!url) {
      note('这个接口地址无效，无法定位它保存的密钥。')
      return
    }
    try {
      await forget(url)
      change({ profiles: profiles.filter((x) => x.id !== item.id) })
      note('已删除「' + item.name + '」和它保存的密钥。')
    } catch (e) {
      note(err(e))
    }
  }
  async function configure() {
    if (busy) return
    setSaving(true)
    try {
      if (options.separate && !options.visionModel) throw Error('请先选择读图模型。')
      const { url } = endpoint(current)
      if (activeUrl && url !== activeUrl && rows.length && !await confirmAction("切换接口后，追问会把当前科目的最近对话和画像发往新服务。要继续吗？")) return
      if (key.trim()) await save(url, key, store)
      else if (!(await ready(url))) throw Error('请输入该地址对应的 API 密钥')
      const saved = { ...current, model: model.trim() }
      change({
        ...saved,
        profiles: [
          ...profiles.filter((x) => x.id !== profileKey(saved)),
          { ...saved, id: profileKey(saved), name: profileLabel(saved) },
        ].slice(-8),
      })
      setApi(current.api)
      setKey('')
      setConnected(true)
      setConfig(false)
      note(verified ? '连接已验证并保存。' : '已保存，尚未测试。点击上方模型名可测试连接。')
    } catch (e) {
      note(err(e))
    } finally {
      setSaving(false)
    }
  }
  async function read(t: string) {
    try {
      const line=cleanSpeech(t)
      if (!line) {
        await cancelVoiceSpeech()
        setSpeaking(false)
        return
      }
      setSpeaking(true)
      const ctrl = new AbortController()
      try {
        // Same Edge natural voice as the call; speakVoice falls back to cloud then system TTS.
        await speakVoice(p, line, ctrl.signal, readCallVoice())
      } finally {
        setSpeaking(false)
      }
    } catch (e) {
      setSpeaking(false)
      note(err(e))
    }
  }
  async function attach(f?: File) {
    if (!f) return
    try {
      if (f.type.startsWith('image/')) {
        if (p.textOnly) {
          note('当前仅允许文字。请在上方模型设置中开启读图。')
          return
        }
        setImage(await photo(f))
        note('已压缩图片。发送前请确认未包含私人信息。')
        return
      }
      note('正在本机提取文字…')
      const parts = await readFile(f)
      if (!parts.some((x) => x.trim())) throw Error('没有可读文字，请改用拍照识题')
      setPages(parts)
      setFile(f.name)
      setPage(0)
      setExcerpt('')
      setShowDoc(true)
      note('')
    } catch (e) {
      note(err(e))
    }
  }
  function stop() {
    stopQuestion(subject)
    ref.current?.abort()
    ref.current = null
    setExtractingMemory(false)
    setGeneratingDrill(false)
    setGeneratingChatDrill(false)
  }

  function remember(style: string) {
    const value = style.trim().slice(0,140)
    onUpdateMemory?.({...memory,teachingStyle:value,updatedAt:Date.now()})
    setMemoryBanner(value ? '记住了你的讲解偏好' : '已清除讲解偏好')
  }

  function cancelVoiceInput() {
    voicePress.current?.cancel()
    if (voiceAbort.current) {
      voiceAbort.current.abort()
      voiceAbort.current = null
      if (mounted.current) { setVoiceState('idle'); setVoiceLive('') }
    }
  }
  useEffect(() => {
    const onHide = () => { if (document.hidden) cancelVoiceInput() }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', cancelVoiceInput)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', cancelVoiceInput)
      cancelVoiceInput()
    }
  }, [subject, currentQuestion?.id, activeUrl, p.model, p.slot, inCall, config, working])

  function handleVoicePointerDown(e: Pick<React.PointerEvent<HTMLButtonElement>,'button'|'preventDefault'|'currentTarget'|'pointerId'|'clientY'>) {
    if (working || selfTesting || inCall || voicePress.current || e.button !== 0) return
    e.preventDefault()
    if (!holdToTalk && voiceState === 'listening') return cancelVoiceInput()
    if (voiceState !== 'idle') return
    if (holdToTalk && !connected) {
      setVoiceError('连接模型后即可按住发语音。')
      return
    }
    if (holdToTalk && useOfflineVoice(p) && voicePackNeeded()) return
    if (speaking) void read('')
    if (!holdToTalk) { void startSystemVoice(); return }
    try { e.currentTarget.setPointerCapture?.(e.pointerId) } catch { /* optional */ }
    setVoiceError('')
    setVoiceCancelling(false)
    setVoiceSeconds(0)
    const press = createVoiceHold(e.pointerId, e.clientY, p, usesRecordedVoice(p), {
      stage: setVoiceState,
      seconds: setVoiceSeconds,
      cancelling: setVoiceCancelling,
      finish: (result, error) => {
        if (voicePress.current !== press) return
        voicePress.current = null
        if (!mounted.current) return
        setVoiceCancelling(false)
        setVoiceState('idle')
        if (error) {
          setVoiceError(error)
          if (error.includes('本机中文语音包')) prepareVoicePack()
        }
        if (result && !voiceActive.current) {
          void submit(result.text, false, undefined, { voice: true, voiceSeconds: result.seconds })
            .catch(e => setVoiceError(err(e)))
        }
      },
    })
    voicePress.current = press
    void press.start()
  }
  function currentPress(e: React.PointerEvent<HTMLButtonElement>) {
    const press = voicePress.current
    return press?.pointerId === e.pointerId ? press : null
  }
  async function startSystemVoice() {
    if (voiceState !== 'idle' || working || inCall) return
    setVoiceError('')
    setVoiceLive('')
    const ctrl = new AbortController()
    voiceAbort.current = ctrl
    const started = Date.now()
    setVoiceState('listening')
    try {
      const text = await hear(ctrl.signal, () => {}, (partial) => setVoiceLive(partial))
      if (ctrl.signal.aborted) return
      const sec = Math.max(1, Math.round((Date.now() - started) / 1000))
      setVoiceState('idle')
      setVoiceLive('')
      if (text.trim()) await submit(text, false, undefined, { voice: true, voiceSeconds: sec })
    } catch (e) {
      if (!ctrl.signal.aborted) {
        setVoiceState('idle')
        setVoiceLive('')
        setVoiceError(err(e))
      }
    } finally {
      if (voiceAbort.current === ctrl) voiceAbort.current = null
    }
  }

  useEffect(() => {
    if (!voiceError || voiceState !== 'idle') return
    const timer = window.setTimeout(() => setVoiceError(''), 9000)
    return () => window.clearTimeout(timer)
  }, [voiceError, voiceState])

  async function submit(text: string, includeBatch = false, retry?: Exchange, voice?: { voice: boolean; voiceSeconds: number }, overrideImages?: string[]) {
    if (activeJob(subject) || generatingDrill || generatingChatDrill || extractingMemory) return
    setVoiceError('')
    const plain=!retry&&!includeBatch&&!image&&!overrideImages?.length&&!pages.length
    const wanted=suggest(text,catalog)
    const choice=plain&&last?.actions&&spokenChoice(text,last.actions)
    if(choice&&launchAction){setDraft('');launchAction(choice);return}
    const saved = retry && lastAttempt[subject]?.id === retry.id ? lastAttempt[subject] : undefined
    let restoredImages: string[] = overrideImages?.length ? overrideImages : []
    if (!restoredImages.length && retry?.imageIds?.length) {
      try { restoredImages = await getImages(retry.imageIds) } catch { restoredImages = [] }
    }
    if (retry?.attachment && !saved && !restoredImages.length) {
      const cleaned = retry.text.replace(/〔图片〕\s*/g,'').replace(/^(?:〔[^〕]+〕\s*)+/,'')
      setDraft(cleaned)
      note('旧记录没有原图数据，请点输入框左侧 + 重新选择图片后发送。')
      return
    }
    const source = retry ? bank.find(x => x.id === retry.question && x.subject === subject) : cite && !(plain&&wanted.actions.length) ? currentQuestion : undefined
    if (retry?.question && !source && !saved) {
      setDraft(retry.text.replace(/^(?:〔[^〕]+〕\s*)+/,''))
      note('原题不在本机，请补充题目后发送。')
      return
    }
    text = (retry ? retry.text.replace(/〔图片〕\s*/g,'').replace(/^(?:〔[^〕]+〕\s*)+/,'') : (saved?.text ?? text)).trim()
    if (!text && !restoredImages.length) text = '请帮我看看这张图片'
    if(source&&pet&&!wanted.actions.length)onCite?.(source)
    const picture = overrideImages?.length ? overrideImages[0] : saved?.picture ?? (retry ? (restoredImages[0] || '') : image)
    const pictureList = restoredImages.length ? restoredImages : picture ? [picture] : []
    const snippet = retry ? '' : (excerpt || pages[page] || '').slice(0,4200)
    let storedImageIds: string[] | undefined = retry?.imageIds
    if (!retry && pictureList.length) {
      try { storedImageIds = await putImages(pictureList) } catch { storedImageIds = undefined }
    }
    const prefix = [
      includeBatch ? '交卷复盘 · '+recentBundle.summaryLine : '',
      source ? (source.simulated?'原创模拟 · 第 '+source.number+' 题':source.year+' 年 · 第 '+source.number+' 题') : '',
      snippet ? '资料 '+(page+1) : '',
    ].filter(Boolean).map(x=>'〔'+x+'〕 ').join('')
    const job = beginQuestion(subject,{
      text:retry?.text ?? prefix+text, question:retry?.question ?? source?.id,
      via:retry?.via||(pet?'pet':undefined),attempt:retry?.attempt,batch:includeBatch, attachment:!!(pictureList.length || snippet),
      imageIds:storedImageIds?.length ? storedImageIds : undefined,
      voice:retry?.voice === true || voice?.voice === true,
      voiceDuration:retry?.voiceDuration ?? voice?.voiceSeconds,
    },retry?.id)
    if (!job) return
    const ctrl = job.controller
    if (!retry) { if (draft.trim()===text) setDraft(''); setImage(''); setShowDoc(false) }
    note('')
    setMemoryBanner(null)
    setShowMemory(false)
    const local = (reply:string,actions?:StudyAction[]) => finishQuestion(subject,job,{reply,local:true,actions})
    if (!pictureList.length && !snippet && examIntent(text)) {
      const personal=readPersonalStudy()
      local(examReply(subject,state?.attemptHistory ?? [],bank,{...personal,date:personal.date || state?.settings.preparation?.examDate || exam},text));
      delete lastAttempt[subject]; return;
    }
    if(plain&&wanted.direct&&launchAction&&mounted.current){
      local(wanted.reply,wanted.actions)
      launchAction(wanted.actions[0]);return
    }
    const style = text.match(/^(?:请)?记住[：:]\s*(.{1,140})$/s)
    if (!retry && !pictureList.length && !snippet && !includeBatch) {
      if (style) {
        remember(style[1])
        local('好，以后我会记得「'+style[1]+'」。想换个讲法，随时告诉我。')
        return
      }
      if (source && text === '本地提示') {
        local(offline(source,stage))
        setStage(x=>x+1)
        return
      }
      const minutes = pet||(wanted.actions.length&&connected)?0:planMinutes(text,p.minutes)
      if (minutes) {
        const warm = Math.max(1,Math.round(minutes*.2))
        const focus = source || missed?.question || recentBundle.entries[0]?.question
        const start = focus ? '先回看 '+questionRef(focus)+'，试着说出第一步。' : '先挑一道基础题，写下你确定的条件。'
        local('今天留 '+minutes+' 分钟给'+subjectName+'。'+(focusTopic?'我们从「'+focusTopic+'」开始。':'')+
          '\n\n'+warm+' 分钟 · '+start+'\n'+(minutes-warm*2)+' 分钟 · 做一组真题，卡住就标记，先继续。\n'+warm+' 分钟 · 合上解析，复述最难的那一步。')
        return
      }
    }
    const matched=source && state?.attemptHistory?.find(a=>a.questionId===source.id&&a.expectedAnswer===source.answer&&(!retry?.attempt||retry.attempt===a.id))
    const writing=source&&!retry?draftFor(source.id).trim():''
    const thought=writing?explanationFor({thought:writing}):explanationFor(matched)
    const previousAnswer = !writing && source && (matched?.userAnswer ?? (source.id===q?.id && !retry?.attempt ? answer : undefined))
    const detail = source ? [source.passage,source.stem,...source.options,'我的作答：'+(previousAnswer||'还未作答'),
      source.hasVerifiedAnswer===false?'题库答案未核验，请独立检查':'题库参考：'+source.answer+' '+source.analysis].join('\n').slice(0,7500) : ''
    const memoryContext = formatLearnerMemoryForPrompt(memory,subject)
    const thoughtImgIds = source ? getThoughtDraftImageIds(source.id).slice(0, 3) : []
    let thoughtImgs: string[] = []
    if (thoughtImgIds.length) {
      try { thoughtImgs = (await getImages(thoughtImgIds)).filter(Boolean).slice(0, 3) } catch { thoughtImgs = [] }
    }
    const thoughtImgNote = thoughtImgs.length
      ? `学生上传了 ${thoughtImgs.length} 张自己的手写作答过程图片（见附图）。请直接看图逐行核对他的手写步骤，指出最早出错的那一行或空白没写到的地方，并给出针对他当前步骤的下一步提示，不要脱离他的过程泛泛讲题。`
      : ''
    const context = saved?.context ?? [
      '近期学情：'+summary,
      p.teaching?'当前陪练方式：'+p.teaching:'',
      memoryContext ? '学生学情记录\n'+memoryContext.slice(0,2200) : '',
      promptGrowthContext ? '阶段成长记录\n'+promptGrowthContext.slice(0,1800) : '',
      p.notes ? '教学偏好：'+p.notes : '',
      (includeBatch || handoffAttached) && recentBundle.promptText ? recentBundle.promptText.slice(0,5200) : '',
      detail,
      thought || includeBatch || handoffAttached ? guideByReason : '',thought,thoughtImgNote,
      snippet ? '资料第 '+(page+1)+' 页或段：'+snippet : '',
    ].filter(Boolean).join('\n\n')
    const askImages = Array.from(new Set([...pictureList, ...thoughtImgs].filter(Boolean))).slice(0, 6)
    lastAttempt[subject]={id:job.id,picture,imageIds:storedImageIds,context,text}
    try {
      const hasKey = connected || await ready(activeUrl)
      if (ctrl.signal.aborted) return
      if ((!hasKey||!online)&&plain&&wanted.actions.length){
        local(wanted.reply,wanted.actions)
        delete lastAttempt[subject];return
      }
      if (!hasKey) {
        if (includeBatch && recentBundle.entries.length && !picture && !snippet) {
          const list=recentBundle.entries.filter(e=>e.attempt.tier!=='mastered').slice(0,4)
          local(recentBundle.summaryLine+'。\n\n'+(list.length ? list.map(e=>questionRef(e.question)+' · '+e.question.moduleName).join('\n')+'\n\n先看第一题。是没找到切入点，还是知道方法却算错了？' : '这批题都掌握了。下次试试不看提示，自己讲一遍解法。'))
          setHandoffAttached(true)
          delete lastAttempt[subject]
          return
        }
        throw Error('还没连接模型。保存连接后，点这里重新发送。')
      }
      if (navigator.onLine===false) throw Error('网络已断开，联网后可重发。')
      const instructions=[
        actionPrompt(catalog),
        pet?'这次你是知渡的随堂搭档小刺猬渡渡。能看到的只有应用提供的题目、记录和学生主动分享的思路。简短、温暖，说清当下能做的一个动作。未作答时优先给线索。':'',
      ].filter(Boolean).join('\n')
      const raw = await ask(p,turns,text,context,askImages.length ? askImages : '',ctrl.signal,subject,status=>progress(subject,job,status),instructions)
      if (ctrl.signal.aborted) return
      const action=suggest(text,catalog,raw)
      const {cleanText,patch} = extractMemoryPatchFromReply(action.reply)
      const actions=action.actions
      if (!cleanText || cleanText.length>100000) throw Error('没有收到合适长度的正文，请让老师简短回答。')
      if (!finishQuestion(subject,job,{reply:plainReply(cleanText),actions})) return
      delete lastAttempt[subject]
      if (includeBatch && mounted.current) setHandoffAttached(true)
      if (patch && (onPatch || onUpdateMemory)) {
        if(onPatch) onPatch(patch)
        else onUpdateMemory?.(applyMemoryPatch(memory,patch,subject).next)
        setMemoryBanner('已更新学情记录')
      }
      if (!voiceActive.current && p.soundAuto && mounted.current) void read(cleanText)
    } catch (e) {
      if(!ctrl.signal.aborted){
        if(plain&&wanted.actions.length)local('模型暂时未回复。'+wanted.reply,wanted.actions)
        else finishQuestion(subject,job,{error:err(e)})
      }
    }
  }
  useEffect(()=>{
    if(!sendNow || !initial || sent.current)return
    sent.current=true
    // If another message is running, the composer keeps this draft for review.
    if(!activeJob(subject))void submit(initial)
  },[sendNow,initial,subject])
  async function handleStartDepth(stage: GrowthStage) {
    if (working || !onLaunchAdaptiveDrill) return
    setGeneratingDepth(true)
    note('')
    const ctrl = new AbortController()
    growthCtrl.current?.abort()
    growthCtrl.current = ctrl
    try {
      const hasKey = connected || (await ready(activeUrl))
      if (!hasKey) throw Error('还没连接模型。连上后就能做深挖题；也可以先写复盘。')
      if (navigator.onLine === false) throw Error('网络已断开，联网后再做深挖题。')
      const qs = await generateStageDepthQuestions(
        p,
        subject,
        memory,
        stage,
        state ? formatStageAttempts(stage, state, bank) : '',
        2,
        ctrl.signal
      )
      if (ctrl.signal.aborted) return
      if (!qs.length) throw Error('没有生成出深挖题，请再试一次。')
      onLaunchAdaptiveDrill(
        qs,
        `「${stage.name}」深度检测（${qs.length} 题）`,
        `先做变式迁移题，再做易错陷阱题：检验「${stage.name}」是只会套方法，还是能讲清、能迁移。`,
        true,
        6,
        '',
        stage.id
      )
    } catch (e) {
      if (!ctrl.signal.aborted) note(err(e))
    } finally {
      if (growthCtrl.current === ctrl) growthCtrl.current = null
      setGeneratingDepth(false)
    }
  }

  async function handleReflectionSubmit(stage: GrowthStage, reanalyze = false) {
    const text = (reanalyze ? stage.reflection?.text ?? '' : reflectionDraft).trim()
    if (!text) {
      note('先用 2–3 句话写下你的复盘，再让老师对照分析。')
      return
    }
    if (working) return
    setAnalyzingReflection(true)
    note('')
    const ctrl = new AbortController()
    growthCtrl.current?.abort()
    growthCtrl.current = ctrl
    try {
      const hasKey = connected || (await ready(activeUrl))
      if (!hasKey) throw Error('MODEL_NOT_READY')
      if (navigator.onLine === false) throw Error('网络已断开，联网后再让老师分析。')
      const analysis = await analyzeStageReflection(
        p,
        subject,
        memory,
        stage,
        text,
        state ? formatStageAttempts(stage, state, bank) : '',
        ctrl.signal
      )
      if (ctrl.signal.aborted) return
      onSaveStageReflection?.(stage.id, text, { ...analysis, source: 'ai' })
      if (!reanalyze) setReflectionDraft('')
      setMemoryBanner('已更新学情记录')
      note('复盘分析好了，已写进学情画像。')
    } catch (e) {
      if (ctrl.signal.aborted) return
      if (reanalyze) {
        const message = e instanceof Error && e.message === 'MODEL_NOT_READY' ? '还没连接模型，连上后再点“让老师重新分析”。' : err(e)
        note(message)
      } else {
        onSaveStageReflection?.(stage.id, text, localReflectionFallback(stage, text))
        setReflectionDraft('')
        setMemoryBanner('已记录复盘 · 连上模型后可重新分析')
        note('已先保存你的复盘；连上模型后可以点“让老师重新分析”，逐条对照解析。')
      }
    } finally {
      if (growthCtrl.current === ctrl) growthCtrl.current = null
      setAnalyzingReflection(false)
    }
  }

  function handleLaunchNextType(stage: GrowthStage) {
    const next = stage.next
    if (!next || !state || !onLaunchAdaptiveDrill || working) return
    const pool = practiceBank.length ? practiceBank : bank
    const qs = pickQuestionsForType(pool, state, subject, next.key, 4)
    if (!qs.length) {
      note('这个类型暂时没有可练的新题，先去学情分析看看其他重点。')
      return
    }
    onLaunchAdaptiveDrill(
      qs,
      `${next.name} · 换类进阶`,
      `【${stage.name}】已经过关，下一类换【${next.name}】：${next.reason}。`,
      false,
      10
    )
  }

  function handleBatchHandoff() {
    if (working || recentBundle.entries.length === 0) return
    void submit(
      '陪我复盘一下，先找最值得补的一步。',
      true
    )
  }

  useEffect(() => {
    const stage = activeGrowthStage
    if (!growthFocus || !stage) return
    const key = `${growthFocus.stageId}:${growthFocus.action || ''}`
    if (growthActionRef.current === key) return
    if (growthFocus.action === 'depth' && !stage.depth) {
      growthActionRef.current = key
      void handleStartDepth(stage)
    } else if (growthFocus.action === 'reflect') {
      growthActionRef.current = key
      const timer = window.setTimeout(() => growthInputRef.current?.focus(), 350)
      return () => window.clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [growthFocus?.stageId, growthFocus?.action, activeGrowthStage?.id])

  // Trigger automatic handoff smoothly when navigated from Finish/Analysis/Mock Report
  useEffect(() => {
    if (working || !autoHandoff || autoHandoffFiredRef.current || recentBundle.entries.length === 0) return
    const timer = window.setTimeout(() => {
      autoHandoffFiredRef.current = true
      handleBatchHandoff()
    }, 180)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoHandoff, recentBundle.entries.length,working])

  async function handleExtractMemoryManual() {
    if (working || turns.length === 0) return
    if (!connected) {
      setConfig(true)
      note('沉淀对话到学情画像需要先连接你的模型服务。')
      return
    }
    const ctrl = new AbortController()
    ref.current = ctrl
    setExtractingMemory(true)
    note('')
    try {
      const patch = await extractLearnerMemoryFromChat(
        p,
        subject,
        turns,
        recentBundle.promptText || summary,
        memory,
        ctrl.signal
      )
      if (ctrl.signal.aborted) return
      if (onUpdateMemory) {
        const { next, addedCount } = applyMemoryPatch(memory, patch, subject)
        onUpdateMemory(next)
        setMemoryBanner(`已沉淀本轮复盘到「我的画像」（更新 ${Math.max(1, addedCount)} 项）`)
        setShowMemory(true)
      }
    } catch (e) {
      if (!ctrl.signal.aborted) note(err(e))
    } finally {
      if (ref.current === ctrl) ref.current = null
      setExtractingMemory(false)
    }
  }

  function launchPlan() {
    if (!state || !onLaunchAdaptiveDrill) return
    if (!(plannedMinutes>=5 && plannedMinutes<=450)) return
    const questions = todaySet(subject,bank,state,plannedMinutes-2*Math.round(plannedMinutes*.2),Date.now(),0,p.metrics)
    if (!questions.length) {note('今天的题已练完，可以先复习错题。');return}
    onLaunchAdaptiveDrill(questions,subjectName+' · '+plannedMinutes+' 分钟','按近期错题、到期复习和考点优先级选出 '+questions.length+' 道真题。',false,plannedMinutes)
  }

  function handleLaunchAdaptiveBank() {
    if (!state || bank.length === 0 || !onLaunchAdaptiveDrill) return
    const result = buildAdaptiveDrillSet(subject, practiceBank, state, memory, 6)
    if (result.questions.length === 0) {
      note('当前科目暂无可匹配的适配真题，可切换科目或尝试 AI 现场出题。')
      return
    }
    onLaunchAdaptiveDrill(
      result.questions,
      `画像适配真题 · ${DIFFICULTY_LABEL[result.difficulty]}`,
      result.rationale,
      false
    )
  }

  async function handleLaunchAdaptiveAi() {
    if (working || !onLaunchAdaptiveDrill) return
    if (!connected) {
      setConfig(true)
      note('AI 现场定制专属变式题需要先连接你的模型服务；也可以直接点「练 6 道适配真题」离线开练！')
      return
    }
    const ctrl = new AbortController()
    ref.current = ctrl
    setGeneratingDrill(true)
    note('老师正在结合你的学情画像与刚讨论的卡点定制 3 道专属变式题…')
    try {
      const generated = await generateAdaptiveDrillQuestions(
        p,
        subject,
        memory,
        recentBundle.promptText || summary,
        turns,
        3,
        ctrl.signal
      )
      if (ctrl.signal.aborted) return
      note('')
      const rationale =
        subjectFocus?.rationale ||
        (subjectWeakPoints[0]
          ? `专门针对「${subjectWeakPoints[0].topic}」定制的 3 道变式检验题`
          : '根据你与老师的对话现场定制的 3 道专属变式题')
      onLaunchAdaptiveDrill(generated, 'AI 定制专属变式题（3 题）', rationale, true)
    } catch (e) {
      if (!ctrl.signal.aborted) note(err(e))
    } finally {
      if (ref.current === ctrl) ref.current = null
      setGeneratingDrill(false)
    }
  }

  async function handleLaunchChatQuestion() {
    if (working || !onLaunchAdaptiveDrill) return
    if (!connected) {
      setConfig(true)
      note('把老师刚出的题放进随堂练习需要先连接你的模型服务。')
      return
    }
    const sourceReply = [...rows].reverse().find(
      (row) => !!row.reply && !row.local && !row.via
    )?.reply
    if (!sourceReply) {
      note('先让老师讲解或布置一道题，再进入随堂练习。')
      return
    }
    const task = sourceReply
      .replace(/\[\[MEMORY_UPDATE:[\s\S]*?\]\]/g, '')
      .trim()
      .slice(0, 1800)
    if (!task) {
      note('老师这条回复没有可整理成练习的题目，先让老师出一道题。')
      return
    }
    const ctrl = new AbortController()
    ref.current = ctrl
    setGeneratingChatDrill(true)
    note('老师正在把刚才布置的题整理成 1 道随堂练习…')
    try {
      const generated = await generateAdaptiveDrillQuestions(
        p,
        subject,
        memory,
        recentBundle.promptText || summary,
        turns,
        1,
        ctrl.signal,
        task
      )
      if (ctrl.signal.aborted) return
      note('')
      const one = generated.slice(0, 1)
      if (!one.length) throw Error('没有生成可用的随堂练习，请再试一次。')
      onLaunchAdaptiveDrill(
        one,
        'AI 出的随堂练习（1 题）',
        '把老师刚才布置的题整理成同款随堂练习；提交后会自动交给老师复盘并更新学情。',
        true,
        5
      )
    } catch (e) {
      if (!ctrl.signal.aborted) note(err(e))
    } finally {
      if (ref.current === ctrl) ref.current = null
      setGeneratingChatDrill(false)
    }
  }

  function handleDeleteWeakPoint(id: string) {
    if (!onUpdateMemory) return
    onUpdateMemory({
      ...memory,
      weakPoints: memory.weakPoints.filter((w) => w.id !== id),
      updatedAt: Date.now(),
    })
  }

  function handleDeleteHabit(item: string) {
    if (!onUpdateMemory) return
    onUpdateMemory({
      ...memory,
      habits: memory.habits.filter((h) => h !== item),
      updatedAt: Date.now(),
    })
  }

  function handleDeleteStrength(item: string) {
    if (!onUpdateMemory) return
    onUpdateMemory({
      ...memory,
      strengths: memory.strengths.filter((s) => s !== item),
      updatedAt: Date.now(),
    })
  }

  function handleSaveTeachingStyle() { remember(styleDraft) }

  const glm=isGlm(api,protocol)
  if (config)
    return (
      <div className="coach-form connection gpt-connect">
        <div className="connect-heading"><div><h2>连接模型</h2><p>选择服务商，配置讲题和读图模型。</p></div>
          <button className="connect-back" aria-label="回到老师对话" disabled={busy} onClick={()=>{setConfig(false);setKey('');reveal(false)}}><MessagesSquare size={20}/></button>
        </div>
        {profiles.length > 0 && (
          <div className="profile-list">
            <b>已保存的接口</b>
            {profiles.map((item) => (
              <div className="coach-row" key={item.id}>
                <button
                  className="coach-line"
                  aria-pressed={item.id === profileKey(current)}
                  disabled={busy}
                  onClick={() => switchProfile(item)}
                >
                  {item.name}
                  <small>{item.model}{hasStoredKey(item) ? '' : ' · 未保存密钥'}</small>
                </button>
                <button
                  aria-label={'删除 ' + item.name}
                  disabled={busy}
                  onClick={() => void removeProfile(item)}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
            <small>切换后对话记录保留；追问会把最近对话和画像发往新服务。</small>
          </div>
        )}
        <fieldset disabled={busy}>
          <section className="connect-group">
            <button type="button" className="provider-current" aria-label="选择模型服务商" aria-expanded={providers} onClick={()=>showProviders(!providers)}>
              <Server size={19}/><span>服务商</span><b>{vendor||'自定义服务'}</b><ChevronDown size={16}/>
            </button>
            {providers&&<div className="provider-list">
              {[...presets.map(x=>x[0]),''].map(name=><button type="button" key={name} aria-pressed={name===vendor} onClick={()=>choose(name)}>{name||'自定义服务'}{name===vendor&&<Check size={17}/>}</button>)}
            </div>}
            {!glm&&!providers&&<button type="button" className="glm-quick" onClick={()=>choose(glmFlash.name)}><span><b>智谱 GLM</b><small>一键配置 Flash 文字和读图模型</small></span><ChevronRight size={17}/></button>}
            {glm&&<div className="glm-info">
              <div><b>Flash 双模型</b><a href="https://bigmodel.cn/usercenter/proj-mgmt/apikeys" target="_blank" rel="noreferrer">获取密钥 <ArrowUpRight size={14}/></a></div>
              <p>使用智谱「模型标准 API」密钥。官方列有免费 Flash 模型，额度、限速与活动按账户实际显示为准。</p>
              {(model!==glmFlash.model||options.visionModel!==glmFlash.visionModel||options.textOnly)&&<button type="button" onClick={()=>{edited();setModel(glmFlash.model);setOptions(readOptions(glmFlash))}}>恢复 Flash 双模型</button>}
            </div>}
          </section>
          {/* Keep this input mounted when editing a preset turns it into a custom URL. */}
          <details className="connect-group api-details" open={!vendor}>
            <summary><SlidersHorizontal size={18}/>接口地址与协议<ChevronDown size={16}/></summary>
          <label>
            接口协议
            <SheetSelect
              value={protocol}
              onChange={(e) => {
                edited()
                setVendor('')
                setModel('')
                setOptions(readOptions())
                setProtocol(e.target.value as Protocol)
              }}
            >
              {Object.entries(protocols).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </SheetSelect>
          </label>
          <label>
            API 地址
            <input
              type="url"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="https://服务商地址/v1"
              value={api}
              onChange={(e) => editUrl(e.target.value)}
            />
          </label>
          {endpointUrl && <div className="endpoint"><b>实际请求地址</b><code>{endpointUrl}</code></div>}
          </details>
          <section className="connect-group key-field">
            <label htmlFor="provider-key"><KeyRound size={18}/>API 密钥</label>
            <div><input id="provider-key"
              type={revealKey?'text':'password'}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder={endpointHasSaved ? '已保存密钥，留空直接使用' : '仅在本机填写'}
              value={key}
              onChange={(e) => {
                edited()
                setKey(e.target.value)
              }}
            />
            <button type="button" aria-label={revealKey?'隐藏密钥':'显示密钥'} onClick={()=>reveal(!revealKey)}>{revealKey?<EyeOff size={18}/>:<Eye size={18}/>}</button></div>
            {endpointHasSaved && <small>这个接口的密钥已经保存在本机并同步到你的账号，留空即可直接用，换接口再切回来也不用重填。</small>}
          </section>
          <ModelPicker key={'models-'+(vendor||'custom')}
            api={api}
            protocol={protocol}
            secret={key}
            model={model}
            options={options}
            setModel={(v) => {
              edited()
              setModel(v)
            }}
            setOptions={(v) => {
              edited()
              setOptions(v)
            }}
          />
          {android && (
            <label className="coach-check">
              <input
                type="checkbox"
                checked={store}
                onChange={(e) => setStore(e.target.checked)}
              />
              用 Android 密钥库加密保存新密钥
            </label>
          )}
        </fieldset>
        <p className="connect-cost">测试只发送短文本或数字测试图，请求可能计费。{android?'未勾选保存时，密钥仅本次有效。':'网页版密钥仅在当前页面有效。'}</p>
        <div className="connection-result">
          {msg && (
            <div role="status" className={verified ? 'connection-ok' : 'connection-note'}>
              {msg}
            </div>
          )}
          <div className="connection-actions">
            <button
              className="coach-line"
              disabled={saving}
              onClick={
                testing
                  ? () => {
                      ref.current?.abort()
                      setTesting(false)
                      ref.current = null
                      note('已停止测试')
                    }
                  : () => test()
              }
            >
              <Globe size={16}/>{testing ? '停止测试' : '测试连接'}
            </button>
            {!options.textOnly && (
              <button className="coach-line" disabled={busy || !model} onClick={() => test(true)}>
                <ScanText size={16}/>测试读图
              </button>
            )}
            <button className="coach-solid" disabled={busy} onClick={configure}>
              {saving ? '保存中…' : '保存连接'}
            </button>
          </div>
        </div>
        <details>
          <summary>使用时会发送什么？</summary>
          <p>
            对话时会向你选择的服务发送提问、当前题目或复盘题目及思路、学情画像、选中的图片或资料和当前科目最近五轮对话。批量复盘最多选 8 题，优先看写有思路的题，长思路会节选。每科在本机保留最近 100 轮，内容过长会提前移除最早记录。拍照需要视觉模型。密钥不写入学习存档。
          </p>
        </details>
        <div className="coach-row">
          <button
            className="coach-small"
            disabled={busy}
            onClick={() => {
              setConfig(false)
              setKey('')
              setApi(p.api)
              setModel(p.model)
              setOptions(readOptions(p))
              setProtocol(p.protocol || detect(p.api))
              setVendor(
                presets.find((x) => x[1] === p.api && x[2] === (p.protocol || detect(p.api)))?.[0] ||
                  ''
              )
              edited()
            }}
          >
            返回对话
          </button>
          {connected && (
            <button
              disabled={busy}
              onClick={async () => {
                try {
                  await forget(activeUrl)
                  setKey('')
                  setConnected(false)
                  setHasSaved(false)
                  setVerified(false)
                  note('已清除本机密钥')
                } catch (e) {
                  note(err(e))
                }
              }}
            >
              清除密钥
            </button>
          )}
        </div>
      </div>
    )

  return (
    <div className="coach-chat companion">
      {/* Top Toolbar: Model + Learner Profile Memory + Clear */}
      <div className="coach-row">
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            className="coach-small"
            disabled={working}
            onClick={() => {
              setConfig(true)
              edited()
            }}
          >
            <span className="truncate">{connected ? p.model : '连接模型'}</span><ChevronDown size={15}/>
          </button>
          <button
            type="button"
            data-testid="tutor-memory-btn"
            aria-pressed={showMemory}
            onClick={() => setShowMemory((v) => !v)}
            style={
              showMemory
                ? { background: 'var(--ink)', color: 'var(--bg-app)' }
                : undefined
            }
            className="coach-small shrink-0"
          >
            <Brain size={15} />
            <span>我的画像{memoryCount > 0 ? ` (${memoryCount})` : ''}</span>
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button type="button" title="和老师语音通话" className="phone-button" aria-label="语音通话" disabled={working || selfTesting} onClick={()=>{
            if(pages.length){note('请先移除文档，通话支持题目与照片。');return}
            if(!connected){setConfig(true);note('连接模型后即可通话。');return}
            cancelVoiceInput()
            void speech('').catch(()=>{});setSpeaking(false);dial?.(pet,image);setImage('')
          }}><Phone size={18}/></button>
          <button
            className="whitespace-nowrap px-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            onClick={async() => {
              if(!await confirmAction('清空'+subjectName+'对话？学情画像保留。下次同步对话时也会清除云端该科旧记录。'))return
              clearDialogue(subject)
              delete lastAttempt[subject]
              setContinued(undefined)
              setDraft('')
              setStage(0)
              setHandoffAttached(false)
              setMemoryBanner(null)
              note('')
            }}
            aria-label="清空对话" title="清空对话" disabled={working || !rows.length || voiceState !== 'idle'}
          >
            <Trash2 size={17}/>
          </button>
          {speaking && <button onClick={() => read('')}>停止朗读</button>}
        </div>
      </div>

      {connected && p.visionModel && image && <small>本次读图 · {p.visionModel}</small>}

      {/* Collapsible Transparent Learner Profile Memory Panel */}
      {showMemory && (
        <section
          data-testid="tutor-memory-panel"
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 text-xs space-y-3 shadow-sm max-h-[48dvh] overflow-y-auto"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
            <div>
              <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                老师对我的了解 · {subject === 'math' ? '高等数学' : '公共英语'}专属画像
              </h3>
              <p className="mt-0.5 text-[11.5px] text-[var(--text-muted)]">
                老师会根据复盘和对话补充记录。你可以删除不准确的内容。
              </p>
            </div>
            <button
              type="button"
              aria-label="收起我的画像"
              onClick={() => setShowMemory(false)}
              className="rounded-full p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
            >
              <X size={15} />
            </button>
          </div>

          {/* Weak Points */}
          <div>
            <div className="mb-1.5 font-semibold text-[var(--text-secondary)]">
              已识别薄弱卡点（{subjectWeakPoints.length}）
            </div>
            {subjectWeakPoints.length === 0 ? (
              <p className="text-[var(--text-muted)]">
                做完几道题后点「把刚做完的题交给老师复盘」，老师会通过提问帮你精准定位卡点并记录在这里。
              </p>
            ) : (
              <div className="space-y-1.5">
                {subjectWeakPoints.map((wp) => (
                  <div
                    key={wp.id}
                    className="flex items-start justify-between gap-2 rounded-xl bg-[var(--bg-subtle)] px-3 py-2"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-[var(--text-primary)]">
                          <MathText text={wp.topic} isMath={subject === 'math'} as="span" />
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10.5px] font-medium ${SEVERITY_STYLE[wp.severity].cls}`}
                        >
                          {SEVERITY_STYLE[wp.severity].label}
                        </span>
                      </div>
                      <p className="text-[var(--text-secondary)] leading-relaxed">
                        <MathText text={wp.rootCause} isMath={subject === 'math'} as="span" />
                      </p>
                    </div>
                    {onUpdateMemory && (
                      <button
                        type="button"
                        aria-label={`移除薄弱点 ${wp.topic}`}
                        onClick={() => handleDeleteWeakPoint(wp.id)}
                        className="shrink-0 rounded-lg p-1 text-[var(--text-muted)] hover:bg-rose-500/10 hover:text-rose-600"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Study State */}
          {memory.state && (
            <div>
              <div className="mb-1.5 font-semibold text-[var(--text-secondary)]">
                当前学习状态
              </div>
              <div className="space-y-1.5 rounded-xl bg-[var(--bg-subtle)] px-3 py-2">
                <p className="leading-relaxed text-[var(--text-secondary)]">
                  {memory.state.summary}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <span className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-[10.5px] text-[var(--text-muted)]">
                    精力 {memory.state.energy}
                  </span>
                  <span className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-[10.5px] text-[var(--text-muted)]">
                    节奏 {memory.state.pace}
                  </span>
                  {memory.state.streakDays > 0 && (
                    <span className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-[10.5px] text-[var(--text-muted)]">
                      连续 {memory.state.streakDays} 天
                    </span>
                  )}
                </div>
                {memory.state.note && (
                  <p className="leading-relaxed text-[var(--text-muted)]">
                    老师补充：<MathText text={memory.state.note} isMath={subject==='math'}/>
                  </p>
                )}
              </div>
              <p className="mt-1 text-[10.5px] text-[var(--text-muted)]">
                由本机作答记录自动统计，不依赖模型。
              </p>
            </div>
          )}

          {/* Error-prone Question Types */}
          {subjectErrorTypes.length > 0 && (
            <div>
              <div className="mb-1.5 font-semibold text-[var(--text-secondary)]">
                易错题型（{subjectErrorTypes.length}）
              </div>
              <div className="space-y-1.5">
                {subjectErrorTypes.map((e) => (
                  <div
                    key={e.subject + e.questionType}
                    className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-subtle)] px-3 py-2"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-[var(--text-primary)]">{e.label}</span>
                      <span className="ml-1.5 text-[var(--text-muted)]">
                        近 {e.attempts} 题失 {e.misses}（{Math.round(e.rate * 100)}%）
                      </span>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium ${TREND_STYLE[e.trend].cls}`}
                    >
                      {TREND_STYLE[e.trend].label}
                    </span>
                  </div>
                ))}
              </div>
              <p className="mt-1 text-[10.5px] text-[var(--text-muted)]">
                按本机作答记录统计，只列失分率较高的题型。
              </p>
            </div>
          )}

          {/* Habits & Strengths */}
          {(memory.habits.length > 0 || memory.strengths.length > 0) && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {memory.habits.length > 0 && (
                <div>
                  <div className="mb-1 font-semibold text-[var(--text-secondary)]">
                    易踩坑 / 解题习惯
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {memory.habits.map((h) => (
                      <span
                        key={h}
                        className="inline-flex items-center gap-1 rounded-full bg-rose-600/10 px-2.5 py-0.5 text-[11px] text-rose-800 dark:bg-rose-400/15 dark:text-rose-300"
                      >
                        <MathText text={h} isMath={subject==='math'}/>
                        {onUpdateMemory && (
                          <button
                            type="button"
                            aria-label={`删除习惯 ${h}`}
                            onClick={() => handleDeleteHabit(h)}
                          >
                            <X size={11} />
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {memory.strengths.length > 0 && (
                <div>
                  <div className="mb-1 font-semibold text-[var(--text-secondary)]">
                    已掌握优势
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {memory.strengths.map((s) => (
                      <span
                        key={s}
                        className="inline-flex items-center gap-1 rounded-full bg-emerald-600/10 px-2.5 py-0.5 text-[11px] text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300"
                      >
                        <MathText text={s} isMath={subject==='math'}/>
                        {onUpdateMemory && (
                          <button
                            type="button"
                            aria-label={`删除优势 ${s}`}
                            onClick={() => handleDeleteStrength(s)}
                          >
                            <X size={11} />
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Preferred Teaching Style */}
          <div className="space-y-1">
            <div className="font-semibold text-[var(--text-secondary)]">
              老师记住的讲解偏好
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                maxLength={140}
                value={styleDraft}
                onChange={(e) => setStyleDraft(e.target.value)}
                placeholder="如：先举简单例子和画图，再总结 3 步套路..."
                className="min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none"
              />
              {onUpdateMemory && (
                <button
                  type="button"
                  onClick={handleSaveTeachingStyle}
                  className="shrink-0 rounded-xl bg-[var(--ink)] px-3 py-1.5 text-xs font-medium text-[var(--bg-app)]"
                >
                  保存
                </button>
              )}
            </div>
          </div>

          {/* Next Adaptive Focus + Direct Drill Launch */}
          {subjectFocus && (subjectFocus.rationale || subjectFocus.moduleIds.length > 0) && (
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-3 py-2.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                  下一轮专属适配建议
                </span>
                <span className="rounded-full bg-[var(--bg-card)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--text-secondary)]">
                  {DIFFICULTY_LABEL[subjectFocus.difficulty]}
                </span>
              </div>
              {subjectFocus.rationale && (
                <p className="text-[var(--text-primary)] leading-relaxed">
                  {subjectFocus.rationale}
                </p>
              )}
            </div>
          )}

          {subjectInsights.length > 0 && (
            <div>
              <div className="mb-1 font-semibold text-[var(--text-secondary)]">近期复盘纪要</div>
              <ul className="list-disc space-y-1 pl-4 text-[var(--text-secondary)]">
                {subjectInsights.slice(0, 4).map((ins) => (
                  <li key={ins.id}><MathText text={ins.summary} isMath={subject==='math'}/></li>
                ))}
              </ul>
            </div>
          )}

          {onLaunchAdaptiveDrill && (
            <div className="flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-2.5">
              <button
                type="button"
                disabled={working} onClick={handleLaunchAdaptiveBank}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)] px-3.5 py-1.5 text-xs font-medium text-[var(--bg-app)]"
              >
                <Target size={13} />
                <span>立刻练 6 道适配真题</span>
              </button>
              <button
                type="button"
                disabled={working}
                onClick={() => void handleLaunchAdaptiveAi()}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)]"
              >
                {generatingDrill ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Sparkles size={13} className="text-emerald-600 dark:text-emerald-400" />
                )}
                <span>{generatingDrill ? 'AI 定制出题中…' : 'AI 出 3 道变式题 · 去随堂练习'}</span>
              </button>
            </div>
          )}
        </section>
      )}

      {pet&&<div className="pet-intro">
        <button className="pet-sign" aria-label="渡渡"><HedgehogAvatar mood={working?'focus':'happy'} blinking={false}/></button>
        <div><b>{currentQuestion?(currentQuestion.simulated?'原创模拟 · 第 '+currentQuestion.number+' 题':currentQuestion.year+' 年 · 第 '+currentQuestion.number+' 题'):'我在这儿，陪你一起练。'}</b><small>和知渡共享对话与学情</small></div>
      </div>}
      <div className="chat-scroll" role="log" aria-label={subjectName+'对话'} onClick={e=>{const el=e.target as HTMLElement;if(el.tagName==='IMG'){const src=(el as HTMLImageElement).src;if(src)setViewer({images:[src],index:0})}}}>
        {!rows.length && (
          <section className="companion-hello" data-testid={!currentQuestion && recentBundle.entries.length ? "tutor-handoff-card" : undefined}>
            <div className="companion-kicker">{subjectName} · {new Date().getHours()<6?'夜深了':new Date().getHours()<12?'早上好':new Date().getHours()<18?'下午好':'晚上好'}</div>
            <h2>{pet?'我在，想聊点什么？':currentQuestion ? '你是怎么想的？' : missed ? '上次那道题，再试一次？' : focusTopic ? '我们接着上次的进度。' : '有什么可以帮你的？'}</h2>
            <p>{currentQuestion ? '告诉我你先做了哪一步，我从那里接着讲。'
              : missed ? '你在 '+questionRef(missed.question)+'停了一下。我们先看看「'+missed.question.moduleName+'」的第一步。'
              : focusTopic ? '上次聊到了「'+focusTopic+'」。你想先看个例子，还是直接练一题？'
              : recentBundle.entries.length ? '最近的 '+recentBundle.entries.length+' 道题都标记为已掌握。今天试试把解法讲给我听？'
              : '发一道题，或告诉我今天有多少时间。'}</p>
            <div className="hello-actions">
              {!currentQuestion && recentBundle.entries.length>0 &&
                <button data-testid="tutor-handoff-batch-btn" disabled={working} onClick={handleBatchHandoff}><Sparkles/>一起复盘最近 {recentBundle.entries.length} 题<ChevronRight/></button>}
              {!connected && <button onClick={()=>{edited();setConfig(true)}}><Settings2/>连接模型，开始对话<ChevronRight/></button>}
              <button disabled={working} onClick={()=>void submit('请为我规划下一步练哪些题型')}><Sparkles/>帮我选下一组题<ChevronRight/></button>
              {currentQuestion
                ? <button onClick={()=>void submit('本地提示')}><Target/>先给我一点提示<ChevronRight/></button>
                : <button onClick={()=>void submit('今天怎么学？')}><Target/>帮我安排今天的 {p.minutes} 分钟<ChevronRight/></button>}
              <button onClick={()=>{setDraft('记住：');input.current?.focus()}}><Brain/>{memory.teachingStyle?'换一种讲解方式':'告诉你我的讲解偏好'}<ChevronRight/></button>
            </div>
          </section>
        )}
        {rows.map((item,i) => (
          <article key={item.id}>
            {(i===0 || item.at - rows[i-1].at > 1800000) && <div className="talk-date">{new Date(item.at).toLocaleString('zh-CN',{month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})}</div>}
            {item.via!=='report'&&(()=>{const cleanText=item.text.replace(/〔图片〕\s*/g,'').trim();const legacy=!item.imageIds?.length&&item.text.includes('〔图片〕');return <div className="turn user">{item.voice&&<span className="voice-note-tag"><Mic size={11}/>语音 {Math.max(1,Math.round(item.voiceDuration||1))}″</span>}<MessageImages imageIds={item.imageIds} legacyTag={legacy} onReupload={(urls)=>void submit(cleanText,!!item.batch,undefined,undefined,urls)}/>{cleanText&&<MathText as="div" text={cleanText} isMath={subject==='math'}/>}</div>})()}
            {item.reply ? (
              <div className="turn assistant">
                {(item.via||item.local)&&<div className="byline">{item.via==='report'?'渡渡 · 练习汇报':item.via==='pet'?'渡渡':item.via==='voice'?'语音通话':'本机讲解'}{item.via&&item.local?' · 本机':''}</div>}
                <MathText as="div" text={item.reply} isMath={subject==='math'}/>
                <StudyChoices actions={item.actions} launch={launchAction}/>
                {item.id===latestTeacherId && onLaunchAdaptiveDrill && (
                  <div data-testid="tutor-chat-ai-practice-card" className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--mist)] p-3 text-left">
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-[var(--water)]">AI 出题 · 去随堂练习</div>
                      <div className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">把老师刚布置的题整理成 1 道练习，界面与随堂练习一致；做完自动交给老师更新学情。</div>
                    </div>
                    <button type="button" data-testid="tutor-chat-ai-practice-btn" disabled={working} onClick={()=>void handleLaunchChatQuestion()} className="pressable inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[var(--water)] px-3 py-2 text-xs font-semibold text-[var(--bg-app)] disabled:opacity-50">
                      {generatingChatDrill ? <Loader2 className="animate-spin" size={14}/> : <Sparkles size={14}/>}
                      {generatingChatDrill ? 'AI 整理中…' : '去随堂练习'}
                    </button>
                  </div>
                )}
                {subject==='eng' && saveEssay && !item.local && item.text.includes('请写两档参考范文') && (state?.customNotes?.some(n=>n.id==='essay-'+item.id)
                  ? <small className="byline">已存入英语红宝书</small>
                  : <button className="speak" onClick={()=>saveEssay('essay-'+item.id,(item.text.match(/\d{4} 年英语作文/)?.[0]||'英语作文')+' · 两档参考范文',item.reply!)}>存入英语红宝书</button>)} 
                <button className="speak" disabled={inCall || voiceState !== 'idle'} onClick={()=>read(item.reply!)}><Volume2 size={15}/>朗读</button>
              </div>
            ) : currentJob?.id===item.id ? (
              <div className="byline waiting" role="status"><i/>{currentJob.status}</div>
            ) : (
              <div className="resubmit">
                <span>{item.error || '上次请求未完成，问题已保留。'}</span>
                {!connected && <button disabled={working} onClick={()=>{edited();setConfig(true)}}>连接模型</button>}
                <button disabled={working} onClick={()=>{if(item.attachment&&!item.imageIds?.length&&lastAttempt[subject]?.id!==item.id){retryRowRef.current=item;retryFileRef.current?.click()}else void submit(item.text,!!item.batch,item)}}><RotateCcw size={14}/>{item.attachment&&!item.imageIds?.length&&lastAttempt[subject]?.id!==item.id?'补图重发':'重新发送'}</button>
              </div>
            )}
          </article>
        ))}
        {growthMessages.map(msg => (
          <article key={msg.id} data-testid="growth-message-card" data-kind={msg.kind}>
            <div className="talk-date">{new Date(msg.at).toLocaleString('zh-CN',{month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})}</div>
            <div className="turn assistant">
              <div className="byline">知渡老师 · 阶段提醒{!msg.read ? ' · 新' : ''}</div>
              <MathText as="div" text={msg.text} isMath={subject==='math'}/>
            </div>
          </article>
        ))}
        {activeGrowthStage && (
          <article data-testid="growth-stage-panel-card">
            <div className="turn assistant">
              <div className="byline">阶段成长 · {activeGrowthStage.name}</div>
              <div data-testid="growth-stage-panel" className="mt-3 space-y-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.05] p-3.5 text-left text-xs leading-relaxed text-[var(--text-primary)]">
                <div>
                  <div className="font-semibold text-emerald-700 dark:text-emerald-300">
                    {activeGrowthStage.status === 'reflected' ? '这一阶段已完成复盘' : activeGrowthStage.status === 'ready' ? '这一阶段已过关，测测深度' : '这一阶段还在积累'}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                    最近 {activeGrowthStage.sampleCount} 题独立做对 {activeGrowthStage.independentCount} 题 · 最近 3 题连续独立正确即过关
                  </div>
                </div>
                {activeGrowthStage.depth && (
                  <div data-testid="growth-depth-summary" className="rounded-xl bg-[var(--mist)] px-3 py-2">
                    <b>深挖水平：{depthLabel(activeGrowthStage.depth.level)}</b>
                    <span className="ml-1 text-[var(--text-secondary)]">独立做对 {activeGrowthStage.depth.correct}/{activeGrowthStage.depth.total}</span>
                  </div>
                )}
                {!activeGrowthStage.reflection && (
                  <>
                    {!activeGrowthStage.depth && (
                      <button type="button" data-testid="growth-tutor-depth-btn" disabled={working} onClick={()=>void handleStartDepth(activeGrowthStage)} className="pressable inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--water)] px-3 py-2.5 text-sm font-semibold text-[var(--bg-app)] disabled:opacity-50">
                        {generatingDepth ? <Loader2 className="animate-spin" size={15}/> : <Target size={15}/>}
                        {generatingDepth ? 'AI 出深挖题中…' : '开始深挖 2 题（1 变式 + 1 陷阱）'}
                      </button>
                    )}
                    <div className="space-y-2">
                      <label className="block text-[11px] font-semibold text-[var(--text-secondary)]" htmlFor={`growth-reflection-${activeGrowthStage.id}`}>用你自己的话复盘 3 件事</label>
                      <textarea
                        id={`growth-reflection-${activeGrowthStage.id}`}
                        ref={growthInputRef}
                        data-testid="growth-reflection-input"
                        value={reflectionDraft}
                        onChange={e=>setReflectionDraft(e.target.value)}
                        rows={3}
                        placeholder="① 这类题的识别信号是什么？ ② 关键步骤是什么？ ③ 最容易错在哪？"
                        className="w-full resize-y rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-2.5 text-sm leading-relaxed text-[var(--text-primary)] outline-none focus:border-emerald-500/60"
                      />
                      <button type="button" data-testid="growth-reflection-submit" disabled={working || !reflectionDraft.trim()} onClick={()=>void handleReflectionSubmit(activeGrowthStage)} className="pressable inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-700 disabled:opacity-40 dark:text-emerald-300">
                        {analyzingReflection ? <Loader2 className="animate-spin" size={14}/> : <Sparkles size={14}/>}
                        {analyzingReflection ? '老师对照分析中…' : '提交复盘，让老师对照分析'}
                      </button>
                    </div>
                  </>
                )}
                {activeGrowthStage.reflection && (
                  <div data-testid="growth-analysis-card" className="space-y-2.5">
                    <div className="rounded-xl bg-[var(--mist)] px-3 py-2">
                      <b>你的复盘</b>
                      <p className="mt-1 whitespace-pre-wrap text-[var(--text-secondary)]">{activeGrowthStage.reflection.text}</p>
                    </div>
                    {activeGrowthStage.reflection.analysis.personalized && (
                      <p data-testid="growth-analysis-personalized" className="rounded-xl border border-emerald-500/20 px-3 py-2 text-emerald-700 dark:text-emerald-300">
                        {activeGrowthStage.reflection.analysis.personalized}
                      </p>
                    )}
                    {activeGrowthStage.reflection.analysis.source === 'local' && (
                      <button type="button" data-testid="growth-reflection-reanalyze" disabled={working} onClick={()=>void handleReflectionSubmit(activeGrowthStage, true)} className="pressable inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] disabled:opacity-50">
                        {analyzingReflection ? <Loader2 className="animate-spin" size={12}/> : <Sparkles size={12}/>}
                        {analyzingReflection ? '分析中…' : '让老师重新分析'}
                      </button>
                    )}
                    <div data-testid="growth-analysis-correct">
                      <b className="text-emerald-700 dark:text-emerald-300">说对了什么</b>
                      {activeGrowthStage.reflection.analysis.correct.length ? (
                        <ul className="mt-1 list-disc space-y-1 pl-4 text-[var(--text-secondary)]">
                          {activeGrowthStage.reflection.analysis.correct.map((x,i)=><li key={i}>{x}</li>)}
                        </ul>
                      ) : <p className="mt-1 text-[var(--text-secondary)]">这次没有明确指出说对的点，先看下面漏掉的部分。</p>}
                    </div>
                    <div data-testid="growth-analysis-missing">
                      <b className="text-amber-700 dark:text-amber-300">漏掉了什么</b>
                      {activeGrowthStage.reflection.analysis.missing.length ? (
                        <ul className="mt-1 list-disc space-y-1 pl-4 text-[var(--text-secondary)]">
                          {activeGrowthStage.reflection.analysis.missing.map((x,i)=><li key={i}>{x}</li>)}
                        </ul>
                      ) : <p className="mt-1 text-[var(--text-secondary)]">关键点基本都提到了，暂时没有明显漏项。</p>}
                    </div>
                    <div data-testid="growth-analysis-wrong">
                      <b className="text-rose-700 dark:text-rose-300">哪里总结错了</b>
                      {activeGrowthStage.reflection.analysis.wrong.length ? (
                        <ul className="mt-1 space-y-1.5 text-[var(--text-secondary)]">
                          {activeGrowthStage.reflection.analysis.wrong.map((w,i)=>(
                            <li key={i} className="rounded-lg bg-rose-500/[0.06] px-2.5 py-1.5">
                              <span className="line-through opacity-70">「{w.said}」</span>
                              <span className="mx-1">→</span>
                              <span className="text-[var(--text-primary)]">{w.correction}</span>
                            </li>
                          ))}
                        </ul>
                      ) : <p className="mt-1 text-[var(--text-secondary)]">暂时没发现总结错的地方，可以按下一步再验证一次。</p>}
                    </div>
                    <div data-testid="growth-analysis-next" className="rounded-xl bg-[var(--mist)] px-3 py-2">
                      <b>下一步</b>
                      <p className="mt-1 text-[var(--text-secondary)]">{activeGrowthStage.reflection.analysis.nextAction}</p>
                    </div>
                  </div>
                )}
                {activeGrowthStage.next && onLaunchAdaptiveDrill && (
                  <button type="button" data-testid="growth-tutor-next-btn" disabled={working} onClick={()=>handleLaunchNextType(activeGrowthStage)} className="pressable inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--water)] px-3 py-2.5 text-sm font-semibold text-[var(--bg-app)] disabled:opacity-50">
                    换下一类：{activeGrowthStage.next.name}<ChevronRight size={15}/>
                  </button>
                )}
                {activeGrowthStage.next && <div className="text-[11px] text-[var(--text-secondary)]">下一类建议理由：{activeGrowthStage.next.reason}</div>}
              </div>
            </div>
          </article>
        )}
        {memoryBanner && (
          <button type="button" className="byline memory-note" data-testid="tutor-memory-updated-pill" onClick={()=>setShowMemory(true)}>
            <Brain size={14}/> {memoryBanner}<ChevronRight size={14}/>
          </button>
        )}
        {plannedMinutes>=5 && plannedMinutes<=450 && onLaunchAdaptiveDrill && (
          <button className="next-step" disabled={working} onClick={launchPlan}><Target size={16}/>开始今天的真题练习 · {plannedMinutes} 分钟<ChevronRight size={16}/></button>
        )}
        {last?.reply && !pending && !currentQuestion && (missed || subjectInsights[0] || memory.teachingStyle) && (
          <button className="next-step" onClick={()=>setShowMemory(true)}>
            <Brain size={16}/>
            <MathText isMath={subject==='math'} text={subjectInsights[0]?.summary || (missed?'待回顾 · '+questionRef(missed.question):memory.teachingStyle)||''}/>
            <ChevronRight size={16}/>
          </button>
        )}
        <div ref={end}/>
      </div>

      {currentQuestion && cite && (
        <div className="tutor-ref">
          <button aria-label="移除题目" onClick={()=>{setCite(false);setContinued(undefined)}}><X size={16}/></button>
          <b>{currentQuestion.simulated?'原创模拟':currentQuestion.year+' 年'} · 第 {currentQuestion.number} 题</b>
          <MathText as="div" text={currentQuestion.stem} isMath={currentQuestion.subject==='math'}/>
        </div>
      )}
      {unsaved(subject) && <p role="status">本机存储不足，最新对话暂未保存。</p>}
      {!online && <p role="status">网络已断开 · 本机计划、提示和真题仍可用</p>}
      {file && (
        <div className="tutor-doc">
          <div className="coach-row">
            <button className="clip" onClick={() => setShowDoc(!showDoc)}>
              {file} · {page + 1}/{pages.length}
            </button>
            <button
              onClick={() => {
                setPages([])
                setFile('')
                setExcerpt('')
              }}
            >
              <X size={16} />
            </button>
          </div>
          {showDoc && (
            <>
              <div
                className="doc-page"
                key={page}
                ref={doc}
                onPointerUp={() =>
                  setTimeout(() => {
                    const s = getSelection()
                    if (s?.anchorNode && doc.current?.contains(s.anchorNode))
                      setExcerpt(s.toString().slice(0, 4200))
                  }, 100)
                }
              >
                {pages[page] || '本页无文字'}
              </div>
              <div className="coach-row">
                <button
                  disabled={!page}
                  onClick={() => {
                    setPage(page - 1)
                    setExcerpt('')
                  }}
                >
                  上一页
                </button>
                <small>{excerpt ? '已选 ' + excerpt.length + ' 字' : '引用本页前 4200 字'}</small>
                <button
                  disabled={page === pages.length - 1}
                  onClick={() => {
                    setPage(page + 1)
                    setExcerpt('')
                  }}
                >
                  下一页
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {image && (
        <button className="tutor-photo" aria-label="移除图片" onClick={() => setImage('')}>
          <img src={image} alt="待识别图片" />
          <X />
        </button>
      )}
      {msg && <p role="status">{msg}</p>}

      <div className="quick-ask">
        {onLaunchAdaptiveDrill && <>
          <button data-testid="tutor-launch-adaptive-ai" disabled={working} onClick={()=>void handleLaunchAdaptiveAi()}>
            {generatingDrill?<Loader2 className="animate-spin" size={14}/>:<Sparkles size={14}/>}AI 出 3 道变式题
          </button>
          <button data-testid="tutor-launch-adaptive-bank" disabled={working} onClick={handleLaunchAdaptiveBank}><Target size={14}/>练 6 道适配真题</button>
        </>}
        <button disabled={working} onClick={()=>void submit('请为我规划下一步练哪些题型')}>下一步练什么</button>
        <button disabled={working} onClick={()=>void submit('测测我现在的学习状态')}>测学习状态</button>
        {missed && !currentQuestion && <button disabled={working} onClick={()=>{setContinued(missed.question);setCite(true);setStage(0)}}>回看错题 · {questionRef(missed.question)}</button>}
        {lastQuestion && lastQuestion.id!==missed?.question.id && <button disabled={working} onClick={()=>{setContinued(lastQuestion);setCite(true);setStage(0)}}>带上上次的题</button>}
        {currentQuestion && cite && <button disabled={working} onClick={()=>void submit('本地提示')}>本地提示 · {Math.min(stage+1,4)}/4</button>}
        {rows.length>0 && <button disabled={working} onClick={()=>void submit('今天怎么学？')}>今天怎么学</button>}
        {recentBundle.entries.length>0 && <button disabled={working} onClick={handleBatchHandoff}>复盘最近作答</button>}
        {turns.length>=2 && onUpdateMemory && <button data-testid="tutor-sync-memory-btn" disabled={working} onClick={()=>void handleExtractMemoryManual()}>{extractingMemory?'整理中…':'整理本次对话到画像'}</button>}
        {(currentQuestion && cite ? ['只提示第一步','检查我的手写步骤','这道题容易错在哪？'] : ['记住：','用例子再讲一次','帮我批改这篇英语作文：']).map(x=>
          <button key={x} disabled={working} onClick={()=>{setDraft(x);input.current?.focus()}}>{x}</button>)}
      </div>

      {selfTesting && <div className="voice-input-bar" role="status">{useOfflineVoice(p)?'自检开始时，请说一句「今天练习高数」。当前使用本机中文识别，云端转写已跳过。':'自检开始时，请说一句「今天练习高数」。录音仅在本机识别，云端用静音测试。'}</div>}
      {(voiceState !== 'idle' || voiceError) && (
        <div
          className={`voice-input-bar ${voiceState}${voiceError && voiceState === 'idle' ? ' error' : ''}`}
          role="status"
          data-testid="tutor-voice-status"
        >
          {voiceCancelling ? (
            <span>松开取消 · 下滑可恢复发送</span>
          ) : voiceState === 'starting' ? (
            <span>正在启动麦克风，请保持按住…</span>
          ) : voiceState === 'captured' ? (
            <span>已识别 · 松开发送，上滑取消</span>
          ) : voiceState === 'recording' ? (
            <>
              <i className="voice-rec-dot" />
              <span>{voiceSeconds >= 60 && usesRecordedVoice(p) ? '已录满 60 秒' : (useOfflineVoice(p)||(voiceSeconds>=30&&isGlmSpeech(p.api)&&usesRecordedVoice(p))?'本机中文识别 ':'正在录音 ') + Math.floor(voiceSeconds / 60) + ':' + String(voiceSeconds % 60).padStart(2, '0')} · 松开发送，上滑取消</span>
            </>
          ) : voiceState === 'transcribing' ? (
            <>
              <Loader2 size={13} className="animate-spin" />
              <span>正在识别语音…</span>
            </>
          ) : voiceState === 'listening' ? (
            <>
              <i className="voice-rec-dot" />
              <span>{voiceLive || '正在听，请说话…（再点麦克风可停止）'}</span>
            </>
          ) : (
            <>
              <span>{voiceError}</span>
              {android && /麦克风权限|permission/i.test(voiceError) && (
                <button type="button" className="voice-perm-btn" style={{ marginLeft: 8, padding: '2px 10px', borderRadius: 999, border: '1px solid currentColor', background: 'transparent', color: 'inherit', fontSize: 12, whiteSpace: 'nowrap' }} onClick={() => { void service.openPermissionSettings?.() }}>去系统设置开启</button>
              )}
              {android && (
                <button type="button" data-testid="voice-selftest-btn" disabled={selfTesting} style={{ marginLeft: 8, padding: '2px 10px', borderRadius: 999, border: '1px solid currentColor', background: 'transparent', color: 'inherit', fontSize: 12, whiteSpace: 'nowrap' }} onClick={() => void selfTestCtl.run()}>{selfTesting ? '自检中…' : '语音自检'}</button>
              )}
            </>
          )}
        </div>
      )}

      <VoiceSelfTestPanel p={p} ctl={selfTestCtl} />

      <form
        className="chat-write"
        onSubmit={(e) => {
          e.preventDefault()
          if (pending || generatingDrill || generatingChatDrill || extractingMemory) stop()
          else
            void submit(
              draft || (image ? '识别题目并分步骤讲解' : file ? '讲解本页重点' : '')
            )
        }}
      >
        <button className="attach-toggle" type="button" aria-label="添加附件" aria-expanded={attachments} onClick={()=>showAttachments(!attachments)}>{attachments?<X size={21}/>:<Plus size={23}/>}</button>
        <textarea
          ref={input}
          aria-label="向老师提问"
          onKeyDown={e=>{
            if(e.key==='Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !working && window.matchMedia('(pointer:fine)').matches){
              e.preventDefault()
              e.currentTarget.form?.requestSubmit()
            }
          }}
          rows={1}
          maxLength={9000}
          placeholder={pending?'可以先写下一句…':pet?'和渡渡聊聊…':'跟知渡说说…'}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <div className="coach-row send-row">
          <div className="attachment-menu" hidden={!attachments}>
          {(['相机', '图片', '资料'] as const).map((name, i) => (
            <label key={name} title={name}>
              {i === 0 ? <Camera /> : i === 1 ? <ImagePlus /> : <FileText />}
              {name}
              <input
                hidden
                type="file"
                disabled={pending}
                accept={i === 2 ? '.pdf,.txt,.md' : 'image/*'}
                capture={i === 0 ? 'environment' : undefined}
                onChange={(e) => {
                  showAttachments(false)
                  void attach(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
            </label>
          ))}
          </div>
          <button
            type="button"
            data-testid="tutor-voice-btn"
            className={`voice-talk-btn ${voiceState}`}
            aria-label={
              voiceCancelling ? '松开取消语音' :
              voiceState === 'starting' ? '正在启动麦克风' :
              voiceState === 'recording' || voiceState === 'captured'
                ? '松开发送语音，上滑取消'
                : voiceState === 'transcribing'
                  ? '正在识别语音'
                  : voiceState === 'listening'
                    ? '停止听写'
                    : holdToTalk
                      ? '按住说话，松开发送'
                      : '点一下说话'
            }
            title={holdToTalk ? '按住说话，松开发送；上滑取消' : '点一下说话，说完自动发送'}
            disabled={working || inCall || voiceState === 'transcribing'}
            onPointerDown={handleVoicePointerDown}
            onKeyDown={e=>{
              if(e.key==='Escape'){voicePress.current?.cancel();return}
              if(e.key!==' '&&e.key!=='Enter')return
              e.preventDefault()
              if(!e.repeat)handleVoicePointerDown({button:0,pointerId:-1,clientY:0,currentTarget:e.currentTarget,preventDefault:()=>{}})
            }}
            onKeyUp={e=>{if((e.key===' '||e.key==='Enter')&&voicePress.current?.pointerId===-1)voicePress.current.release(0)}}
            onBlur={()=>{if(voicePress.current?.pointerId===-1)voicePress.current.cancel()}}
            onPointerMove={e => currentPress(e)?.move(e.clientY)}
            onPointerUp={e => currentPress(e)?.release(e.clientY)}
            onPointerCancel={e => currentPress(e)?.cancel()}
            onLostPointerCapture={e => currentPress(e)?.lostCapture()}
            onContextMenu={(e) => e.preventDefault()}
          >
            <VoicePill stage={voiceState} seconds={voiceSeconds} cancelling={voiceCancelling} />
          </button>
          <button
            type="submit"
            aria-label={working ? '停止' : '发送'}
            disabled={!draft.trim() && !image && !file && !working}
          >
            {working ? <Square fill="currentColor" size={16} /> : <ArrowUp />}
          </button>
        </div>
      </form>
      <input ref={retryFileRef} type="file" accept="image/*" hidden onChange={async e=>{const f=e.target.files?.[0];const target=retryRowRef.current;e.target.value='';retryRowRef.current=null;if(f&&target){try{const pic=await photo(f);await submit(target.text.replace(/〔图片〕\s*/g,'').replace(/^(?:〔[^〕]+〕\s*)+/,'').trim()||'请帮我看看这道题',!!target.batch,undefined,undefined,[pic])}catch(ex){note('图片读取失败：'+String(ex))}}}} />
      {viewer&&<ImageViewer state={viewer} onClose={()=>setViewer(null)} onChangeIndex={index=>setViewer(v=>v?{...v,index}:null)}/>}
    </div>
  )
}
