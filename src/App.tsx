import {amendNote} from './lib/solutionNotes'
import {confirmAction} from './components/Sheets';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion, useDragControls } from 'framer-motion';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import {

  Camera,Bookmark,
  BookA,
  BookMarked,
  BookOpen,
  Bot,
  ClipboardList,

  Moon,
  PenTool,
  Settings,
  Sun,
  Type,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ALL_QUESTIONS, ALL_QUESTIONS_BY_ID, ENG_QUESTIONS, MATH_QUESTIONS, bankReady, loadBank } from './lib/bank';
import type { Question, Subject } from './types/question';
import type {
  AppSettings,
  AppState,
  CustomStudyNote,
  SavedCheatTip,
  TrainingMode,
  VocabEntry,
} from './types/storage';
import type { QuestionNoteDigest } from './lib/noteExport';
import {
  createDefaultAppState,
  loadAppState,
  saveAppState,
} from './lib/storage';
import {
  bigStateReady,
  flushBigSync,
  hydrateBigState,
  initBigSync,
  saveLocalSnapshot,
  scheduleBigSync,
} from './lib/bigState';
import { initDialogue } from './lib/dialogue';
import { dailyGoalCount, normalizePreparation } from './lib/studyPlan';
import { seedLearnerProfile } from './lib/profileSeed';
import {
  getKillPoolQuestions,
  getModulesForSubject,
} from './lib/roiEngine';
import {
  EASE_OUT_TUPLE,

  VIEW_TRANSITION,
} from './lib/motion';
import { DeskHeader, OverlayFocus, type HeaderLayer } from './components/DeskHeader';
import { DynamicIsland, type IslandPayload } from './components/DynamicIsland';
import { Coach } from './components/Coach';
import { Dashboard } from './components/Dashboard';
import { SettingsModal } from './components/SettingsModal';
import { WelcomeGate } from './components/WelcomeGate';
import { CheatTipVaultModal } from './components/CheatTipVaultModal';
import { RoutineModalContext } from './components/RoutineContext';
import { RoutineOverviewModal } from './components/RoutineOverviewModal';
import { StudyRecordModal } from './components/StudyRecordModal';
import { DeskPet } from './components/StudyTools/DeskPet';
import { DraftPad } from './components/StudyTools/DraftPad';
import { FormulaDrawer } from './components/StudyTools/FormulaDrawer';
import { NoteEditorModal } from './components/StudyTools/NoteEditorModal';
import { VocabBookModal } from './components/StudyTools/VocabBookModal';
import { WordpackScreen } from './components/StudyTools/WordpackScreen';
import { Geometry3dScreen } from './components/StudyTools/Geometry3dScreen';
import { PersonalStudyScreen } from './components/StudyTools/PersonalStudyScreen';
import { SmartTrainingMode } from './components/modes/SmartTrainingMode';
import { ModuleBlastMode } from './components/modes/ModuleBlastMode';
import { MockExamMode } from './components/modes/MockExamMode';
import { KillPoolMode } from './components/modes/KillPoolMode';
import { DailyPicksMode } from './components/modes/DailyPicksMode';

const studyBars=registerPlugin<{update:(options:{dark:boolean})=>Promise<void>}>('StudyBars');

export interface ModeCommonProps {
  subject: Subject;
  questions: Question[];
  appState: AppState;
  activeModuleId: string;
  onSelectModule: (moduleId: string) => void;
  onUpdateAppState: React.Dispatch<React.SetStateAction<AppState>>;
  onTriggerIsland: (payload: IslandPayload) => void;
  onQuestionChange: (questionId: string) => void;
  onCaptureVocab: (
    entry: Omit<VocabEntry, 'id' | 'addedAt' | 'reviewCount' | 'mastered'>
  ) => void;
  onBackToDashboard: () => void;
}

export default function App() {
  const [appState, setAppState] = useState<AppState>(() => loadAppState());
  const [bigReady, setBigReady] = useState(false);
  // The question bank is fetched after the first paint; this counter re-renders once it lands.
  const [bankVersion, setBankVersion] = useState(0);
  const appStateRef = useRef<AppState>(appState);
  appStateRef.current = appState;

  useEffect(() => {
    if (bankReady()) return;
    void loadBank()
      .then(() => setBankVersion((v) => v + 1))
      .catch((err) => console.warn('[bank] 题库加载失败', err));
  }, []);

  const [subject, setSubject] = useState<Subject>('math');
  const [mode, setMode] = useState<TrainingMode>('dashboard');
  const [activeModuleId, setActiveModuleId] = useState<string>('math_limit');
  const [blastOpenWithPicker, setBlastOpenWithPicker] = useState<boolean>(true);
  const [blastFocusQuestionId, setBlastFocusQuestionId] = useState<string | undefined>(undefined);
  const [mockResetKey, setMockResetKey] = useState<number>(0);
  const [clearTrigger, setClearTrigger] = useState<string | number>(0);

  const [isDraftOpen, setIsDraftOpen] = useState(false);
  const [isFormulaOpen, setIsFormulaOpen] = useState(false);
  const [formulaTabOverride, setFormulaTabOverride] = useState<string | null>(null);
  const [isVocabOpen, setIsVocabOpen] = useState(false);
  const [extraStudy, setExtraStudy] = useState<'wordpack' | 'calculation' | 'writing' | 'exam' | 'geo3d' | null>(null);
  const [isVaultOpen, setIsVaultOpen] = useState(false);
  const [isNoteEditorOpen, setIsNoteEditorOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<CustomStudyNote | null>(null);
  const [isRoutineOpen, setIsRoutineOpen] = useState(false);
  const [focusRoutineId, setFocusRoutineId] = useState<string | null>(null);
  const [isRecordOpen, setIsRecordOpen] = useState(false);
  const [recordInitialTab, setRecordInitialTab] = useState<'gaps' | 'history'>('history');
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [layer,setLayer] = useState<HeaderLayer>(null);
  const [searching,setSearching] = useState(false);
  const reduce=useReducedMotion()
  const handleDrag=useDragControls()
  useEffect(()=>{
    if(!layer&&!isMoreOpen&&!searching)return
    // Lock the scrolling element. A hidden overflow on body creates a new
    // sticky container and moves the header off-screen by window.scrollY.
    const root=document.documentElement
    const old=root.style.overflow
    root.style.overflow='hidden'
    return ()=>{root.style.overflow=old}
  },[layer,isMoreOpen,searching])

  const [quickTools,setQuickTools]=useState(false)
  const navigateCoach=(detail:'options'|'photo'|'backup')=>window.dispatchEvent(new CustomEvent('zhidu-menu',{detail}))
  const [islandPayload, setIslandPayload] = useState<IslandPayload | null>(null);

  // The complete answer history, notes and vocabulary live in IndexedDB.
  // localStorage only keeps a small slice so the first paint stays instant.
  useEffect(() => {
    let cancelled = false;
    initDialogue();
    void hydrateBigState(appStateRef.current)
      .then((merged) => {
        if (cancelled) return;
        const seeded = seedLearnerProfile(merged);
        initBigSync(seeded);
        setAppState(seeded);
        setBigReady(true);
      })
      .catch(() => {
        if (!cancelled) setBigReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Synchronous LocalStorage persistence (zero debounce). The full state is kept
  // in localStorage until IndexedDB is proven healthy, so nothing is ever lost.
  useEffect(() => {
    if (!bigReady || !bigStateReady()) {
      saveAppState(appState);
      return;
    }
    saveLocalSnapshot(appState);
    scheduleBigSync(appState);
  }, [appState, bigReady]);

  // Never lose the last few answers when the app is backgrounded or closed.
  useEffect(() => {
    if (!bigReady) return;
    const flush = () => {
      void flushBigSync();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [bigReady]);

  // Synchronously reflect theme attribute & .dark class on <html>
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const theme = appState.settings.theme;
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.classList.toggle('dark', theme === 'dark');
    const bg = theme === 'dark' ? '#171717' : '#ffffff';
    if(Capacitor.getPlatform()==='android') void studyBars.update({dark:theme==='dark'}).catch(()=>{});
    const metaLightOrDark = document.querySelectorAll('meta[name="theme-color"]');
    metaLightOrDark.forEach((m) => m.setAttribute('content', bg));
  }, [appState.settings.theme]);

  useEffect(() => {
    setIslandPayload(null);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [mode,subject]);

  // Native Android (Capacitor) gesture/hardware back button support
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let handle: { remove: () => Promise<void> } | null = null;
    let cancelled=false;
    void CapApp.addListener('backButton', () => {
      const sheet=document.querySelector<HTMLDialogElement>('dialog.z-sheet[open]');if(sheet){sheet.close();return}
      if (extraStudy) { setExtraStudy(null); return; }
      if (isNoteEditorOpen) {
        setIsNoteEditorOpen(false);
        setEditingNote(null);
        return;
      }
      if (isRecordOpen) {
        setIsRecordOpen(false);
        return;
      }
      if (isRoutineOpen) {
        setIsRoutineOpen(false);
        return;
      }
      if(!window.dispatchEvent(new Event('coach-back',{cancelable:true})))return;
      if(layer){setLayer(null);return}
      if(searching){setSearching(false);(document.activeElement as HTMLElement)?.blur();return}
      if (isMoreOpen) {
        setIsMoreOpen(false);
      } else if (isVaultOpen) {
        setIsVaultOpen(false);
      } else if (isVocabOpen) {
        setIsVocabOpen(false);
      } else if (isFormulaOpen) {
        setIsFormulaOpen(false);
      } else if (isDraftOpen) {
        setIsDraftOpen(false);
      } else if (islandPayload) {
        setIslandPayload(null);
      } else if (mode !== 'dashboard') {
        if (mode === 'mock' && localStorage.getItem('zhidu.mock.running') === '1') {
          void confirmAction('模考进度已实时保存在本机（作答、草稿与思路都不会丢），下次进入模考点击「继续上次模考」即可接着作答。确认退出本次模考吗？').then((ok) => { if (ok) setMode('dashboard'); });
        } else {
          setMode('dashboard');
        }
      } else {
        void CapApp.exitApp();
      }
    }).then((listener) => {
      if(cancelled)void listener.remove();else handle = listener;
    });
    return () => {
      cancelled=true;
      if (handle) {
        void handle.remove();
      }
    };
  }, [
    extraStudy,layer,searching,isMoreOpen,
    isNoteEditorOpen,
    isRecordOpen,
    isRoutineOpen,
    isVaultOpen,
    isVocabOpen,
    isFormulaOpen,
    isDraftOpen,
    islandPayload,
    mode,
  ]);

  // Global keyboard shortcuts: D (DraftPad), F (FormulaDrawer), Escape (topmost overlay)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('dialog.z-sheet[open]'))return;
      if (extraStudy) { if(e.key==='Escape'){ e.preventDefault(); setExtraStudy(null); } return; }
      if (document.querySelector('.coach-screen')) {
        if (e.key === 'Escape') {
          if (isRecordOpen) {
            setIsRecordOpen(false);
            return;
          }
          if (isRoutineOpen) {
            setIsRoutineOpen(false);
            return;
          }
          window.dispatchEvent(new Event('coach-back',{cancelable:true}));
        }
        return;
      }

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      const isEditable =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target?.isContentEditable);

      if (e.key === 'Escape') {
        if (isNoteEditorOpen) {
          setIsNoteEditorOpen(false);
          setEditingNote(null);
          return;
        }
        if(layer){setLayer(null);return}
        if(searching){setSearching(false);(document.activeElement as HTMLElement)?.blur();return}
        if (isMoreOpen) {
          setIsMoreOpen(false);
          return;
        }
        if (isRecordOpen) {
          setIsRecordOpen(false);
          return;
        }
        if (isRoutineOpen) {
          setIsRoutineOpen(false);
          return;
        }
        if (isVaultOpen) {
          setIsVaultOpen(false);
          return;
        }
        if (isVocabOpen) {
          setIsVocabOpen(false);
          return;
        }
        if (isFormulaOpen) {
          setIsFormulaOpen(false);
          return;
        }
        if (isDraftOpen) {
          setIsDraftOpen(false);
          return;
        }
        if (islandPayload) {
          setIslandPayload(null);
        }
        return;
      }

      if (isEditable || layer || isMoreOpen) return;

      const lower = e.key.toLowerCase();
      if (lower === 'd') {
        // While answering a multiple choice question, plain D selects option D.
        if (!e.shiftKey && document.querySelector('[aria-label="题目选项"]')) return;
        e.preventDefault();
        setIsDraftOpen((prev) => !prev);
      } else if (lower === 'f') {
        e.preventDefault();
        setIsFormulaOpen((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    extraStudy,layer,searching,isMoreOpen,
    isNoteEditorOpen,
    isRecordOpen,
    isRoutineOpen,
    isVaultOpen,
    isVocabOpen,
    isFormulaOpen,
    isDraftOpen,
    islandPayload,
  ]);

  const subjectQuestions = useMemo(
    () => (subject === 'math' ? MATH_QUESTIONS : ENG_QUESTIONS),
    [subject, bankVersion]
  );

  const killPoolCount = useMemo(
    () =>
      getKillPoolQuestions(subject, subjectQuestions, appState.progressMap)
        .length,
    [subject, subjectQuestions, appState.progressMap]
  );

  const handleSubjectChange = useCallback((nextSubject: Subject) => {
    setSearching(false);setSubject(nextSubject);
    setBlastFocusQuestionId(undefined);
    const defaultMod = getModulesForSubject(nextSubject)[0]?.id;
    if (defaultMod) {
      setActiveModuleId(defaultMod);
    }
  }, []);

  const handleLaunchMode = useCallback(
    (nextMode: TrainingMode, preselectedModuleId?: string) => {
      const runLaunch = () => {
        if (preselectedModuleId) {
          setActiveModuleId(preselectedModuleId);
        }
        if (nextMode === 'blast') {
          setBlastOpenWithPicker(!preselectedModuleId);
          setBlastFocusQuestionId(undefined);
        }
        if (nextMode === 'mock') {
          setMockResetKey((k) => k + 1);
        }
        setSearching(false);setMode(nextMode);
      };
      if (mode === 'mock' && nextMode !== 'mock' && localStorage.getItem('zhidu.mock.running') === '1') {
        void confirmAction('模考进度已实时保存在本机（作答、草稿与思路都不会丢），下次进入模考点击「继续上次模考」即可接着作答。确认离开本次模考吗？').then((ok) => { if (ok) runLaunch(); });
        return;
      }
      runLaunch();
    },
    [mode]
  );

  const handleUpdateSettings = useCallback((patch: Partial<AppSettings>) => {
    setAppState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        ...patch,
      },
    }));
  }, []);

  const handleSaveTip = useCallback((payload: IslandPayload) => {
    if (!payload.cheatTip) return;
    const tipId = payload.questionId ?? payload.id;
    setAppState((prev) => {
      const exists = prev.savedCheatTips.some((t) => t.questionId === tipId);
      if (exists) return prev;
      const newTip: SavedCheatTip = {
        questionId: tipId,
        subject: payload.subject ?? subject,
        moduleId: payload.moduleId ?? activeModuleId,
        moduleName: payload.moduleName ?? '高频考点',
        cheatTip: payload.cheatTip!,
        savedAt: Date.now(),
      };
      return {
        ...prev,
        savedCheatTips: [newTip, ...prev.savedCheatTips],
      };
    });
  }, [subject, activeModuleId]);

  const handleRemoveTip = useCallback((questionId: string) => {
    setAppState((prev) => ({
      ...prev,
      savedCheatTips: prev.savedCheatTips.filter(
        (t) => t.questionId !== questionId
      ),
    }));
  }, []);

  const handleOpenCreateNote = useCallback(() => {
    setEditingNote(null);
    setIsNoteEditorOpen(true);
  }, []);

  const handleOpenEditNote = useCallback((note: CustomStudyNote) => {
    setEditingNote(note);
    setIsNoteEditorOpen(true);
  }, []);

  const handleSaveCustomNote = useCallback(
    (
      draft: Omit<CustomStudyNote, 'id' | 'createdAt' | 'updatedAt'>,
      existingId?: string
    ) => {
      const now = Date.now();
      setAppState((prev) => {
        const list = prev.customNotes ?? [];
        if (existingId) {
          return {
            ...prev,
            customNotes: list.map((item) =>
              item.id === existingId
                ? {
                    ...item,
                    ...draft,
                    updatedAt: now,
                  }
                : item
            ),
          };
        }
        const created: CustomStudyNote = {
          ...draft,
          id: `note_${now}_${Math.random().toString(36).slice(2, 7)}`,
          createdAt: now,
          updatedAt: now,
        };
        return {
          ...prev,
          customNotes: [created, ...list],
        };
      });
      setIsNoteEditorOpen(false);
      setEditingNote(null);
    },
    []
  );

  const handleDeleteCustomNote = useCallback((id: string) => {
    setAppState((prev) => ({
      ...prev,
      customNotes: (prev.customNotes ?? []).filter((n) => n.id !== id),
    }));
  }, []);

  const handleTogglePinCustomNote = useCallback((id: string) => {
    setAppState((prev) => ({
      ...prev,
      customNotes: (prev.customNotes ?? []).map((n) =>
        n.id === id ? { ...n, pinned: !n.pinned, updatedAt: Date.now() } : n
      ),
    }));
  }, []);

  const handleTogglePinFormula = useCallback((pinKey: string) => {
    setAppState((prev) => {
      const current = prev.pinnedFormulaIds ?? [];
      const exists = current.includes(pinKey);
      return {
        ...prev,
        pinnedFormulaIds: exists
          ? current.filter((k) => k !== pinKey)
          : [pinKey, ...current],
      };
    });
  }, []);

  const handleAddVocab = useCallback(
    (
      entry: Omit<VocabEntry, 'id' | 'addedAt' | 'reviewCount' | 'mastered'>
    ) => {
      const normalized = entry.word.trim().toLowerCase();
      if (!normalized) return;
      setAppState((prev) => {
        if (
          prev.vocabBook.some((v) => v.word.trim().toLowerCase() === normalized)
        ) {
          return prev;
        }
        const newEntry: VocabEntry = {
          ...entry,
          id: `vocab_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          addedAt: Date.now(),
          reviewCount: 0,
          mastered: false,
        };
        return {
          ...prev,
          vocabBook: [newEntry, ...prev.vocabBook],
        };
      });
    },
    []
  );

  const handleReviewVocab = useCallback((id: string, known: boolean) => {
    setAppState((prev) => ({
      ...prev,
      vocabBook: prev.vocabBook.map((v) =>
        v.id === id
          ? {
              ...v,
              reviewCount: v.reviewCount + 1,
              mastered: known,
            }
          : v
      ),
    }));
  }, []);

  const handleToggleVocabMastered = useCallback((id: string) => {
    setAppState((prev) => ({
      ...prev,
      vocabBook: prev.vocabBook.map((v) =>
        v.id === id ? { ...v, mastered: !v.mastered } : v
      ),
    }));
  }, []);

  const handleUpdateVocab = useCallback(
    (id: string, patch: { meaning: string; exampleSentence: string }) => {
      setAppState((prev) => ({
        ...prev,
        vocabBook: prev.vocabBook.map((v) =>
          v.id === id
            ? {
                ...v,
                meaning: patch.meaning,
                exampleSentence: patch.exampleSentence,
              }
            : v
        ),
      }));
    },
    []
  );

  const handleDeleteVocab = useCallback((id: string) => {
    setAppState((prev) => ({
      ...prev,
      vocabBook: prev.vocabBook.filter((v) => v.id !== id),
    }));
  }, []);

  const handleQuestionChange = useCallback((questionId: string) => {
    setClearTrigger(`${questionId}_${Date.now()}`);
    setIslandPayload(null);
    // Each practice view scrolls its question below the sticky header.
  }, []);

  const isTipSaved = useMemo(() => {
    if (!islandPayload) return false;
    const tipId = islandPayload.questionId ?? islandPayload.id;
    return appState.savedCheatTips.some((t) => t.questionId === tipId);
  }, [islandPayload, appState.savedCheatTips]);

  const handleBackToDashboard = useCallback(() => {
    if (mode === 'mock' && localStorage.getItem('zhidu.mock.running') === '1') {
      void confirmAction('模考进度已实时保存在本机（作答、草稿与思路都不会丢），下次进入模考点击「继续上次模考」即可接着作答。确认退出本次模考吗？').then((ok) => { if (ok) setMode('dashboard'); });
      return;
    }
    setMode('dashboard');
  }, [mode]);

  const updateAppStateSync = useCallback(
    (updater: React.SetStateAction<AppState>) => {
      const next =
        typeof updater === 'function'
          ? updater(appStateRef.current)
          : updater;
      appStateRef.current = next;
      setAppState(next);
    },
    []
  );

  const handleAddQuestionNote = useCallback((questionId: string, rawNote: string) => {
    const cleaned = rawNote.trim();
    if (!cleaned) return;
    const normalized = cleaned.startsWith('#') ? cleaned : `#${cleaned}`;
    setAppState((prev) => {
      const existing = prev.progressMap[questionId] ?? {
        questionId,
        mastery: 0 as const,
        attempts: 0,
        correctCount: 0,
        streak: 0,
        inKillPool: false,
        lastAnsweredAt: Date.now(),
        nextReviewAt: Date.now(),
        notes: [],
      };
      if (existing.notes.includes(normalized)) return prev;
      return {
        ...prev,
        progressMap: {
          ...prev.progressMap,
          [questionId]: {
            ...existing,
            notes: [...existing.notes, normalized],
          },
        },
      };
    });
  }, []);

  const handleRemoveQuestionNote = useCallback(
    (questionId: string, note: string) => {
      setAppState((prev) => {
        const existing = prev.progressMap[questionId];
        if (!existing || !existing.notes.includes(note)) return prev;
        return {
          ...prev,
          progressMap: {
            ...prev.progressMap,
            [questionId]: {
              ...existing,
              notes: existing.notes.filter((n) => n !== note),
            },
          },
        };
      });
    },
    []
  );

  const handleJumpToModuleFromRecord = useCallback(
    (targetSubject: Subject, targetModuleId: string) => {
      setSubject(targetSubject);
      setActiveModuleId(targetModuleId);
      setBlastOpenWithPicker(false);
      setBlastFocusQuestionId(undefined);
      setMode('blast');
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('coach-home'));
      }
    },
    []
  );

  const totalRecordedCount = useMemo(() => {
    const historyLen = appState.attemptHistory?.length ?? 0;
    const progressLen = Object.values(appState.progressMap).filter(
      (p) => p.attempts > 0
    ).length;
    return Math.max(historyLen, progressLen);
  }, [appState.attemptHistory, appState.progressMap]);

  const questionNotesDigest = useMemo<QuestionNoteDigest[]>(() => {
    const out: (QuestionNoteDigest & { sortTs: number })[] = [];
    for (const progress of Object.values(appState.progressMap)) {
      if (!progress.notes || progress.notes.length === 0) continue;
      const q = ALL_QUESTIONS_BY_ID.get(progress.questionId);
      if (!q) continue;
      out.push({
        questionId: q.id,
        subject: q.subject,
        year: q.year,
        number: q.number,
        moduleName: q.moduleName,
        stemSnippet: q.stem.replace(/\s+/g, ' ').trim().slice(0, 90),
        notes: progress.notes,
        sortTs: progress.lastAnsweredAt ?? 0,
      });
    }
    return out
      .sort((a, b) => b.sortTs - a.sortTs)
      .map(({ sortTs: _ts, ...rest }) => rest);
  }, [appState.progressMap, bankVersion]);

  const redBookTotalCount =
    (appState.customNotes?.length ?? 0) +
    (appState.pinnedFormulaIds?.length ?? 0) +
    questionNotesDigest.length +
    appState.savedCheatTips.length;

  const showDeskPet = appState.settings.showDeskPet !== false;

  const todayAttemptCount = useMemo(() => {
    const todayKey = new Date().toDateString();
    return (appState.attemptHistory ?? []).filter(
      (a) => new Date(a.answeredAt).toDateString() === todayKey
    ).length;
  }, [appState.attemptHistory]);

  const latestAttempt = appState.attemptHistory?.[0];

  // 超过 7 天没有导出存档或 WebDAV 同步时，首页提醒一次。
  const [backupDue, setBackupDue] = useState(false);
  const [cloudAuto, setCloudAuto] = useState(() => {
    try { return !!localStorage.getItem('zhidu.account.auto'); } catch { return false; }
  });
  useEffect(() => {
    const sync = () => {
      try { setCloudAuto(!!localStorage.getItem('zhidu.account.auto')); } catch { setCloudAuto(false); }
    };
    window.addEventListener('zhidu-auto', sync);
    window.addEventListener('storage', sync);
    return () => { window.removeEventListener('zhidu-auto', sync); window.removeEventListener('storage', sync); };
  }, []);
  useEffect(() => {
    try {
      if (localStorage.getItem('zhidu.account.auto')) { setBackupDue(false); return; }
      const last = Number(localStorage.getItem('zhidu.lastBackup') || 0);
      const seen = Number(localStorage.getItem('zhidu.backupTipSeen') || 0);
      const now = Date.now();
      if (now - last > 7 * 86400000 && now - seen > 7 * 86400000) setBackupDue(true);
    } catch {
      setBackupDue(false);
    }
  }, [cloudAuto]);

  const preparation = useMemo(
    () => normalizePreparation(appState.settings.preparation),
    [appState.settings.preparation]
  );
  const dailyGoal = useMemo(() => dailyGoalCount(preparation), [preparation]);

  const isOverlayOpen = extraStudy !== null || layer !== null || searching ||
    isMoreOpen ||
    isNoteEditorOpen ||
    isRecordOpen ||
    isRoutineOpen ||
    isVaultOpen ||
    isVocabOpen ||
    isFormulaOpen;

  const routineContextValue = useMemo(
    () => ({
      openRoutine: (routineId?: string) => {
        setFocusRoutineId(routineId ?? null);
        setIsRoutineOpen(true);
      },
      openStudyRecords: (initialTab: 'gaps' | 'history' = 'history') => {
        setRecordInitialTab(initialTab);
        setIsRecordOpen(true);
      },
      progressMap: appState.progressMap,
      attemptHistory: appState.attemptHistory ?? [],
      addQuestionNote: handleAddQuestionNote,
      removeQuestionNote: handleRemoveQuestionNote,
    }),
    [
      appState.progressMap,
      appState.attemptHistory,
      handleAddQuestionNote,
      handleRemoveQuestionNote,
    ]
  );

  return (
    <MotionConfig reducedMotion="user">
      <RoutineModalContext.Provider value={routineContextValue}>
      <Coach ready={bigReady} overlay={isOverlayOpen} settingsContent={section=><SettingsModal embedded={section} isOpen appState={appState}
          onClose={()=>window.dispatchEvent(new Event('coach-back',{cancelable:true}))}
          onUpdateSettings={handleUpdateSettings}
          onImportState={next=>setAppState(next)}
          onResetState={()=>{setAppState(createDefaultAppState());window.dispatchEvent(new Event('coach-reset'))}}/>} setSubject={handleSubjectChange} openTool={(tool,s)=>{
        if(s!==subject)handleSubjectChange(s)
        if(tool==='writing'||tool==='calculation')setExtraStudy(tool)
        else{setFormulaTabOverride('my_redbook');setIsFormulaOpen(true)}
      }} openMock={()=>handleLaunchMode('mock')} mode={mode} externalQuestionId={mode==='dashboard'||mode==='mock'?undefined:String(clearTrigger).replace(/_\d+$/,'')} subject={subject} bank={ALL_QUESTIONS} state={appState} update={updateAppStateSync} capture={handleAddVocab}>
      <div
        data-exam-font={appState.settings.examFont ? 'true' : 'false'}
        data-modal-open={isOverlayOpen ? 'true' : 'false'}
        className="relative isolate min-h-dvh flex flex-col bg-transparent text-[var(--text-primary)]"
      >
        <div aria-hidden="true" className="ambient-glass-bg"><i/><i/><i/><i/></div>
        <WelcomeGate />
        <DynamicIsland
          payload={islandPayload}
          muted={appState.settings.muted}
          isTipSaved={isTipSaved}
          onSaveTip={handleSaveTip}
          onDismiss={() => setIslandPayload(null)}
        />

        <DeskHeader layer={layer} onLayer={setLayer} subject={subject} mode={mode}
          changeSubject={handleSubjectChange}
          changeMode={m => {if(m!==mode) handleLaunchMode(m)}}
          combo={appState.combo} bestCombo={appState.bestCombo}
          toolsOpen={isMoreOpen} toggleTools={() => {setQuickTools(false);setIsMoreOpen(v=>!v)}}
          draftOpen={isDraftOpen} toggleDraft={() => setIsDraftOpen(v=>!v)}
          openFormula={() => setIsFormulaOpen(true)}
          openRecords={() => {setRecordInitialTab('history'); setIsRecordOpen(true)}}
          openSettings={() => navigateCoach('options')}
        />

        {/* Shared study tools */}
        <AnimatePresence>
          {isMoreOpen && (
            <>
              <motion.button
                key="more-backdrop"
                type="button"
                aria-label="关闭更多菜单"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                onClick={() => setIsMoreOpen(false)}
                className="fixed inset-0 z-40 cursor-default desk-curtain"
              />
              <motion.div
                key="more-panel" id="desk-tools"
                role="menu"
                data-testid="mobile-more-menu"
                initial={{ y: reduce?0:'102%', opacity:reduce?0:1 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ y:reduce?0:'102%', opacity:reduce?0:1,transition:{duration:reduce?0:.22,ease:EASE_OUT_TUPLE} }}
                transition={{duration:reduce?0:.3,ease:EASE_OUT_TUPLE}} drag={reduce?false:'y'} dragControls={handleDrag} dragListener={false} dragConstraints={{top:0,bottom:0}} dragElastic={{top:0,bottom:.5}} onDragEnd={(_,info)=>{if(info.offset.y>85||info.velocity.y>700)setIsMoreOpen(false)}}
                aria-label={quickTools?"学习工具":"更多功能"} className="tool-menu origin-top-right fixed z-50"
              >
                <OverlayFocus><div className="tools-grip" onPointerDown={event=>handleDrag.start(event)}/><h2>{quickTools?"学习工具":"记录与设置"} <button type="button" aria-label="关闭工具" onClick={()=>setIsMoreOpen(false)}>完成</button></h2>
                {[
                  {key:'photo',label:'拍照问老师',icon:<Camera size={17}/>,close:true,dividerAfter:false,run:()=>navigateCoach('photo')},
                  {
                    key: 'draft',
                    label: '草稿画板',
                    icon: <PenTool/>,
                    close: true,
                    run: () => setIsDraftOpen(v=>!v),
                  },
                  {
                    key: 'formula',
                    label: subject==='math'?'公式速查':'语法速查',
                    icon: <BookOpen/>,
                    close: true,
                    run: () => setIsFormulaOpen(true),
                  },
                  {
                    key: 'records',
                    label: `做题记录（${totalRecordedCount}）`,
                    icon: <ClipboardList className="h-4 w-4 text-sky-500" />,
                    dividerAfter: false,
                    close: true,
                    run: () => {
                      setRecordInitialTab('history');
                      setIsRecordOpen(true);
                    },
                  },
                  {
                    key: 'routine',
                    label: '题型套路总览',
                    icon: <BookMarked className="h-4 w-4 text-indigo-500" />,
                    dividerAfter: false,
                    close: true,
                    run: () => {
                      setFocusRoutineId(null);
                      setIsRoutineOpen(true);
                    },
                  },
                  {
                    key: 'vocab',
                    label: `生词本（${appState.vocabBook.length}）`,
                    icon: <BookA className="h-4 w-4 text-emerald-500" />,
                    dividerAfter: false,
                    close: true,
                    run: () => setIsVocabOpen(true),
                  },
                  {
                    key: 'vault',
                    label: `我的红宝书（${redBookTotalCount}）`,
                    icon: <Bookmark className="h-4 w-4 text-amber-500" />,
                    dividerAfter: true,
                    close: true,
                    run: () => setIsVaultOpen(true),
                  },
                  {
                    key: 'font',
                    label: `考场仿真字体 · ${appState.settings.examFont ? '已开' : '已关'}`,
                    icon: <Type className="h-4 w-4" />,
                    dividerAfter: false,
                    close: false,
                    run: () =>
                      handleUpdateSettings({ examFont: !appState.settings.examFont }),
                  },
                  {
                    key: 'sound',
                    label: `答题音效 · ${appState.settings.muted ? '已静音' : '已开'}`,
                    icon: appState.settings.muted ? (
                      <VolumeX className="h-4 w-4 text-rose-500" />
                    ) : (
                      <Volume2 className="h-4 w-4" />
                    ),
                    dividerAfter: false,
                    close: false,
                    run: () => handleUpdateSettings({ muted: !appState.settings.muted }),
                  },
                  {
                    key: 'deskpet',
                    label: `小桌宠渡渡 · ${showDeskPet ? '陪伴中' : '已关闭'}`,
                    icon: (
                      <Bot
                        className={`h-4 w-4 ${showDeskPet ? 'text-emerald-500' : 'text-[var(--text-muted)]'}`}
                      />
                    ),
                    dividerAfter: false,
                    close: false,
                    run: () => handleUpdateSettings({ showDeskPet: !showDeskPet }),
                  },
                  {
                    key: 'theme',
                    label: `外观主题 · ${appState.settings.theme === 'dark' ? '深色' : '浅色'}`,
                    icon:
                      appState.settings.theme === 'dark' ? (
                        <Sun className="h-4 w-4 text-amber-400" />
                      ) : (
                        <Moon className="h-4 w-4" />
                      ),
                    dividerAfter: true,
                    close: false,
                    run: () =>
                      handleUpdateSettings({
                        theme: appState.settings.theme === 'dark' ? 'light' : 'dark',
                      }),
                  },
                  {
                    key: 'settings',
                    label: '设置',
                    icon: <Settings className="h-4 w-4" />,
                    dividerAfter: false,
                    close: true,
                    run: () => navigateCoach('options'),
                  },
                ].filter(item=>quickTools===['photo','draft','formula','vocab','routine','vault'].includes(item.key)).map((item) => (
                  <React.Fragment key={item.key}>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        item.run();
                        if (item.close) setIsMoreOpen(false);
                      }}
                      className="pressable flex w-full items-center gap-3 rounded-[14px] px-3 py-2.5 text-left text-sm font-medium text-[var(--text-primary)] active:bg-[var(--bg-subtle)]"
                    >
                      <span className="text-[var(--text-secondary)]">{item.icon}</span>
                      <span>{item.label}</span>
                    </button>
                    {item.dividerAfter && (
                      <div className="my-1 mx-2 h-px bg-[var(--border-subtle)]" />
                    )}
                  </React.Fragment>
                ))}
              </OverlayFocus></motion.div>
            </>
          )}
        </AnimatePresence>

        {/* Main View Area */}
        <main className="flex-1" data-view={mode}>
          <motion.div
            key={mode === 'daily' ? 'daily' : `${mode}_${subject}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={VIEW_TRANSITION}
          >
            {mode !== 'dashboard' && bankVersion === 0 ? (
              <section className="flex min-h-[50dvh] items-center justify-center px-6 text-center text-sm text-[var(--text-muted)]">
                题库加载中，马上就好…
              </section>
            ) : mode === 'dashboard' ? (
              <>
              {backupDue && !cloudAuto && (
                <div className="backup-tip mx-auto mt-3 flex max-w-3xl flex-wrap items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 text-xs text-[var(--text-primary)]">
                  <span>建议备份最近的学习记录。</span>
                  <button type="button" className="pressable rounded-lg border border-[var(--border-subtle)] px-2 py-1 font-semibold" onClick={()=>navigateCoach("backup")}>去备份</button>
                  <button type="button" className="pressable rounded-lg px-2 py-1 text-[var(--text-muted)]" onClick={()=>{try{localStorage.setItem('zhidu.backupTipSeen',String(Date.now()))}catch{};setBackupDue(false)}}>稍后提醒</button>
                </div>
              )}
              <Dashboard appState={appState} openTools={()=>{setQuickTools(true);setIsMoreOpen(true)}} searching={searching} setSearching={setSearching} history={appState.attemptHistory}
                night={appState.settings.theme==='dark'}
                examFont={appState.settings.examFont} muted={appState.settings.muted}
                deskPetOn={showDeskPet}
                onSound={()=>handleUpdateSettings({muted:!appState.settings.muted})}
                onFont={()=>handleUpdateSettings({examFont:!appState.settings.examFont})}
                onToggleDeskPet={()=>handleUpdateSettings({showDeskPet:!showDeskPet})}
                onSwitchTheme={()=>handleUpdateSettings({theme:appState.settings.theme==='dark'?'light':'dark'})}
                onOpenGuide={()=>{setFocusRoutineId(null);setIsRoutineOpen(true)}}
                onTool={tool=>{
                  if(tool==='wordpack'||tool==='calculation'||tool==='writing'||tool==='exam'||tool==='geo3d'){setExtraStudy(tool);return;}
                  if(tool==='draft')setIsDraftOpen(v=>!v);
                  if(tool==='vocab')setIsVocabOpen(true);
                  if(tool==='vault')setIsVaultOpen(true);
                  if(tool==='formula'){setFormulaTabOverride(null);setIsFormulaOpen(true);}
                  if(tool==='graphs'){setFormulaTabOverride('math_graphs');setIsFormulaOpen(true);}
                  if(tool==='tricks'){setFormulaTabOverride('math_jiang_tricks');setIsFormulaOpen(true);}
                  if(tool==='shortcuts'){setFormulaTabOverride('math_shortcuts');setIsFormulaOpen(true);}
                  if(tool==='redbook'){setFormulaTabOverride('my_redbook');setIsFormulaOpen(true);}
                }}
                subject={subject}
                onSubjectChange={handleSubjectChange}
                questions={ALL_QUESTIONS}
                progressMap={appState.progressMap}
                combo={appState.combo}
                xp={appState.xp ?? 0}
                killPoolCount={killPoolCount}
                vocabCount={appState.vocabBook.length}
                savedTipsCount={redBookTotalCount}
                recordCount={totalRecordedCount}
                onOpenRecords={() => {
                  setRecordInitialTab('history');
                  setIsRecordOpen(true);
                }}
                onLaunchMode={handleLaunchMode}
              />
              </>
            ) : (
              <section data-testid={`mode-slot-${mode}`}>
                {mode === 'daily' && (
                  <DailyPicksMode
                    subject={subject}
                    allQuestions={ALL_QUESTIONS}
                    appState={appState}
                    onUpdateAppState={updateAppStateSync}
                    onTriggerIsland={setIslandPayload}
                    onQuestionChange={handleQuestionChange}
                    onSubjectChange={handleSubjectChange}
                    onCaptureVocab={handleAddVocab}
                    onBackToDashboard={handleBackToDashboard}
                  />
                )}
                {mode === 'smart' && (
                  <SmartTrainingMode
                    subject={subject}
                    questions={subjectQuestions}
                    allQuestions={ALL_QUESTIONS}
                    appState={appState}
                    onUpdateAppState={updateAppStateSync}
                    onTriggerIsland={setIslandPayload}
                    onQuestionChange={handleQuestionChange}
                    onCaptureVocab={handleAddVocab}
                    onBackToDashboard={handleBackToDashboard}
                  />
                )}
                {mode === 'blast' && (
                  <ModuleBlastMode
                    subject={subject}
                    questions={subjectQuestions}
                    allQuestions={ALL_QUESTIONS}
                    appState={appState}
                    activeModuleId={activeModuleId}
                    startWithPicker={blastOpenWithPicker}
                    focusQuestionId={blastFocusQuestionId}
                    onSelectModule={setActiveModuleId}
                    onUpdateAppState={updateAppStateSync}
                    onTriggerIsland={setIslandPayload}
                    onQuestionChange={handleQuestionChange}
                    onCaptureVocab={handleAddVocab}
                    onBackToDashboard={handleBackToDashboard}
                  />
                )}
                {mode === 'mock' && (
                  <MockExamMode
                    subject={subject}
                    questions={subjectQuestions}
                    allQuestions={ALL_QUESTIONS}
                    appState={appState}
                    resetKey={mockResetKey}
                    onUpdateAppState={updateAppStateSync}
                    onTriggerIsland={setIslandPayload}
                    onQuestionChange={handleQuestionChange}
                    onCaptureVocab={handleAddVocab}
                    onLaunchMode={handleLaunchMode}
                    onBackToDashboard={handleBackToDashboard}
                  />
                )}
                {mode === 'kill' && (
                  <KillPoolMode
                    subject={subject}
                    questions={subjectQuestions}
                    allQuestions={ALL_QUESTIONS}
                    appState={appState}
                    onUpdateAppState={updateAppStateSync}
                    onTriggerIsland={setIslandPayload}
                    onQuestionChange={handleQuestionChange}
                    onCaptureVocab={handleAddVocab}
                    onLaunchMode={handleLaunchMode}
                    onBackToDashboard={handleBackToDashboard}
                  />
                )}
              </section>
            )}
          </motion.div>
        </main>

        {/* Non-blocking & Modal Study Tools */}
        <DeskPet
          enabled={showDeskPet}
          subject={subject}
          mode={mode}
          combo={appState.combo}
          todayCount={todayAttemptCount}
          dailyGoal={dailyGoal}
          latestAttempt={latestAttempt}
          customNotesCount={appState.customNotes?.length ?? 0}
          suppressed={mode==='dashboard' || mode==='mock' || isDraftOpen || isOverlayOpen}
          onDisable={() => handleUpdateSettings({ showDeskPet: false })}
        />

        <DraftPad
          isOpen={isDraftOpen}
          theme={appState.settings.theme}
          autoClearCanvas={appState.settings.autoClearCanvas}
          clearTrigger={clearTrigger}
          onToggleAutoClear={() =>
            handleUpdateSettings({
              autoClearCanvas: !appState.settings.autoClearCanvas,
            })
          }
          onClose={() => setIsDraftOpen(false)}
        />

        <FormulaDrawer
          isOpen={isFormulaOpen}
          subject={subject}
          activeModuleId={formulaTabOverride ?? activeModuleId}
          onSelectModule={setActiveModuleId}
          customNotes={appState.customNotes ?? []}
          pinnedFormulaIds={appState.pinnedFormulaIds ?? []}
          savedCheatTips={appState.savedCheatTips}
          questionNotes={questionNotesDigest}
          onTogglePinFormula={handleTogglePinFormula}
          onCreateCustomNote={handleOpenCreateNote}
          onEditCustomNote={handleOpenEditNote}
          onDeleteCustomNote={handleDeleteCustomNote}
          onTogglePinCustomNote={handleTogglePinCustomNote}
          onOpenRedBookVault={() => {
            setIsFormulaOpen(false);
            setIsVaultOpen(true);
          }}
          onClose={() => {
            setIsFormulaOpen(false);
            setFormulaTabOverride(null);
          }}
        />

        {extraStudy === 'wordpack' && <WordpackScreen
          onClose={()=>setExtraStudy(null)} onAdd={handleAddVocab}
          known={appState.vocabBook.map(w=>w.word)} />}
        {extraStudy === 'geo3d' && <Geometry3dScreen onClose={()=>setExtraStudy(null)} />}
        {extraStudy && extraStudy !== 'wordpack' && extraStudy !== 'geo3d' && <PersonalStudyScreen
          key={extraStudy+subject} mode={extraStudy} subject={subject} bank={ALL_QUESTIONS}
          history={appState.attemptHistory ?? []} onClose={()=>setExtraStudy(null)} />}

        <VocabBookModal
          isOpen={isVocabOpen}
          vocabBook={appState.vocabBook}
          onClose={() => setIsVocabOpen(false)}
          onAddVocab={handleAddVocab}
          onReviewVocab={handleReviewVocab}
          onToggleMastered={handleToggleVocabMastered}
          onUpdateVocab={handleUpdateVocab}
          onDeleteVocab={handleDeleteVocab}
        />

        <CheatTipVaultModal
          isOpen={isVaultOpen}
          savedCheatTips={appState.savedCheatTips}
          customNotes={appState.customNotes ?? []}
          pinnedFormulaIds={appState.pinnedFormulaIds ?? []}
          questionNotes={questionNotesDigest}
          onCreateCustomNote={handleOpenCreateNote}
          onEditCustomNote={handleOpenEditNote}
          onDeleteCustomNote={handleDeleteCustomNote}
          onTogglePinCustomNote={handleTogglePinCustomNote}
          onTogglePinFormula={handleTogglePinFormula}
          onRemoveQuestionNote={handleRemoveQuestionNote}
          onClose={() => setIsVaultOpen(false)}
          onRemoveTip={handleRemoveTip}
        />

        <NoteEditorModal
          isOpen={isNoteEditorOpen}
          defaultSubject={subject}
          editingNote={editingNote}
          onSave={handleSaveCustomNote}
          onClose={() => {
            setIsNoteEditorOpen(false);
            setEditingNote(null);
          }}
        />


      </div>
      </Coach>

      {/* Modals accessible from both main views and inside Coach full-screen training */}
      <div className="text-[var(--text-primary)]">
        <StudyRecordModal
          onAmend={(id,text,remove)=>updateAppStateSync(prev=>({...prev,attemptHistory:prev.attemptHistory?.map(a=>a.id===id?amendNote(a,text,remove):a)}))}
          isOpen={isRecordOpen}
          subject={subject}
          initialTab={recordInitialTab}
          allQuestions={ALL_QUESTIONS}
          progressMap={appState.progressMap}
          attemptHistory={appState.attemptHistory ?? []}
          onClose={() => setIsRecordOpen(false)}
          onJumpToModule={handleJumpToModuleFromRecord}
        />

        <RoutineOverviewModal
          isOpen={isRoutineOpen}
          subject={subject}
          focusRoutineId={focusRoutineId}
          onSubjectChange={handleSubjectChange}
          onClose={() => setIsRoutineOpen(false)}
        />
      </div>
      </RoutineModalContext.Provider>
    </MotionConfig>
  );
}
