import {practiceQuestion,practiceModules,parentModule,practiceCountLabel,practiceCountBreakdown,selfGradedEssay} from '../../lib/practiceBank'
import {useScrollQuestionTop} from '../../lib/questionScroll'
import {StudyStepper} from '../StudyStepper'
import {SheetSelect} from "../Sheets"
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  CheckCircle2,
  RotateCcw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import type { ErrorSubTag, Question, Subject } from '../../types/question';
import type { AppState, VocabEntry } from '../../types/storage';
import { useCoach } from '../Coach';
import { inPractice, visibleModule } from '../../lib/studyPlan';
import { buildModuleBlastQueue, getModulesForSubject, canRecommend } from '../../lib/roiEngine';
import { computeModuleStats, sortModuleStats, orderBlastModules, pickRecommendedUnmasteredModule, tierForQuestion, starString, type BlastTierId, type ModuleSortBy } from '../../lib/specialStats';
import { groupQuestionsForPractice } from '../../lib/practiceSession';
import { topicsFor,topicFor } from '../../lib/practiceTopics';
import './practiceTopics.css';
import type { IslandPayload } from '../DynamicIsland';
import { QuestionRenderer } from '../questions/QuestionRenderer';

export interface ModuleBlastModeProps {
  subject: Subject;
  questions: Question[];
  allQuestions: Question[];
  appState: AppState;
  activeModuleId: string;
  /** true：先展示专项列表；false：由首页板块卡片/记录等明确带模块进入，直接进题。 */
  startWithPicker?: boolean;
  /** 从首页「今日好题 · 母题」进入时，自动定位到对应题目。 */
  focusQuestionId?: string;
  onSelectModule: (moduleId: string) => void;
  onUpdateAppState: React.Dispatch<React.SetStateAction<AppState>>;
  onTriggerIsland: (payload: IslandPayload) => void;
  onQuestionChange: (questionId: string) => void;
  onCaptureVocab: (
    entry: Omit<VocabEntry, 'id' | 'addedAt' | 'reviewCount' | 'mastered'>
  ) => void;
  onBackToDashboard: () => void;
}

const EC_SUB_TAGS: readonly ErrorSubTag[] = [
  '非谓语动词',
  '定语从句',
  '主谓一致',
  '虚拟语气',
  '固定搭配',
  '时态语态',
  '代词与名词单复数',
  '连词与平行结构',
];

export const ModuleBlastMode: React.FC<ModuleBlastModeProps> = ({
  subject,
  questions: source,
  allQuestions,
  appState,
  activeModuleId,
  startWithPicker = true,
  focusQuestionId,
  onSelectModule,
  onUpdateAppState,
  onTriggerIsland,
  onQuestionChange,
  onCaptureVocab,

}) => {
  const plan=useCoach()?.plan
  const modules=useMemo(()=>practiceModules(getModulesForSubject(subject).filter(m=>!plan||visibleModule(m,plan.p))),[subject,plan])
  const practicePool=useMemo(()=>allQuestions.map(practiceQuestion),[allQuestions])
  // 专项练习默认包含全部年份（含 2024–2026 预留卷）；整卷模考与 studyPlan.reserved 预留逻辑保持不动。
  const questions=useMemo(()=>source.filter(q=>q.subject===subject&&(canRecommend(q)||selfGradedEssay(q))&&(!plan||inPractice(q,{...plan,reserved:false}))).map(practiceQuestion),[source,subject,plan])
  const [selectedYear, setSelectedYear] = useState<number | 'ALL'>('ALL');
  const [yearOrder, setYearOrder] = useState<'asc' | 'desc'>('desc');
  const [unmasteredOnly, setUnmasteredOnly] = useState(true);
  const [subTag, setSubTag] = useState<ErrorSubTag | 'ALL'>('ALL');
  const [keyword, setKeyword] = useState('');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [refreshTick, setRefreshTick] = useState(0);
  const [showModulePicker, setShowModulePicker] = useState(startWithPicker);
  const [pickedModuleId, setPickedModuleId] = useState(()=>questions.find(q=>q.id===focusQuestionId)?.moduleId??activeModuleId);
  const [sortBy, setSortBy] = useState<ModuleSortBy>('smart');
  const [orderMode, setOrderMode] = useState<'weighted' | 'year'>('weighted');
  const [shuffleTick, setShuffleTick] = useState(0);
  const [tierFilter, setTierFilter] = useState<BlastTierId | 'ALL'>('ALL');
  const [topicId, setTopicId] = useState('');
  const [showTierPicker, setShowTierPicker] = useState(false);
  const previousSubjectRef = useRef(subject);
  const [filtersOpen, setFiltersOpen] = useState(()=>typeof window!=='undefined' && window.innerWidth>=900);
  const progressMapRef = useRef(appState.progressMap);
  progressMapRef.current = appState.progressMap;

  const activeFilterCount =
    (selectedYear !== 'ALL' ? 1 : 0) +
    (keyword.trim() ? 1 : 0) +
    (yearOrder === 'asc' ? 1 : 0);

  const resolvedModuleId = useMemo(() => {
    if (modules.some((m) => m.id === pickedModuleId)) {
      return pickedModuleId;
    }
    if (modules.some((m) => m.id === activeModuleId)) {
      return activeModuleId;
    }
    return modules[0]?.id ?? '';
  }, [modules, activeModuleId, pickedModuleId]);
  const activeModule = modules.find((m) => m.id === resolvedModuleId);
  const topics = useMemo(()=>topicsFor(questions,resolvedModuleId),[questions,resolvedModuleId]);
  const topicCounts = useMemo(() => {
    const map = new Map<string, { total: number; unmastered: number }>();
    for (const q of questions) {
      if (q.moduleId !== resolvedModuleId) continue;
      const t = topicFor(q).id;
      const cur = map.get(t) ?? { total: 0, unmastered: 0 };
      cur.total += 1;
      const p = appState.progressMap[q.id];
      const mastered = p !== undefined && (p.killedAt !== undefined || (p.mastery >= 1 && !p.inKillPool));
      if (!mastered) cur.unmastered += 1;
      map.set(t, cur);
    }
    return map;
  }, [questions, resolvedModuleId, appState.progressMap]);
  const topic = topics.find(t=>t.id===topicId);
  const moduleQuestionCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const q of questions) {
      if (q.subject !== subject) continue;
      counts.set(q.moduleId, (counts.get(q.moduleId) ?? 0) + 1);
    }
    return counts;
  }, [questions, subject]);

  const statsResult = useMemo(() => computeModuleStats(modules, practicePool, questions, appState.progressMap, subject), [modules, practicePool, questions, appState.progressMap, subject]);
  const realPool = useMemo(() => practicePool.filter((q) => !q.simulated), [practicePool]);
  const sortedStats = useMemo(() => (sortBy === 'smart' ? orderBlastModules(statsResult.stats) : sortModuleStats(statsResult.stats, sortBy)), [statsResult.stats, sortBy, shuffleTick]);
  const recommendedModule = useMemo(() => pickRecommendedUnmasteredModule(statsResult.stats), [statsResult.stats]);
  const activeModuleStat = statsResult.stats.find((s) => s.id === resolvedModuleId);
  const currentTierInfo = activeModuleStat?.tiers.find((t) => t.id === tierFilter);
  useEffect(() => {
    if ((showModulePicker || showTierPicker) && window.scrollY > 0) window.scrollTo({top:0,behavior:'instant'});
  }, [showModulePicker,showTierPicker]);

  useEffect(() => {
    if (previousSubjectRef.current === subject) return;
    previousSubjectRef.current = subject;
    setTopicId('');
    setShowModulePicker(true);
    setShowTierPicker(false);
    setTierFilter('ALL');
    setPickedModuleId('');
    setOrderMode('weighted');
    setShuffleTick((t) => t + 1);
  }, [subject]);

  const chooseModule = (moduleId: string) => {
    setTopicId('');
    setSubTag('ALL');
    setPickedModuleId(moduleId);
    onSelectModule(parentModule(moduleId));
    setTierFilter('ALL');
    setSelectedYear('ALL');
    setKeyword('');
    setOrderMode('weighted');
    setShuffleTick((t) => t + 1);
    setShowModulePicker(false);
    setShowTierPicker(true);
    setCurrentIndex(0);
  };

  const availableYears = useMemo(() => {
    const yrs = new Set<number>();
    for (const q of questions) {
      if (q.subject === subject && q.moduleId === resolvedModuleId &&
          (!topicId || topicFor(q).id === topicId) && (tierFilter==='ALL' || tierForQuestion(q)===tierFilter)) {
        yrs.add(q.year);
      }
    }
    return [...yrs].sort((a, b) => b - a);
  }, [questions, subject, resolvedModuleId, topicId, tierFilter]);

  // Reset sub-filters cleanly when module or subject changes
  useEffect(() => {
    setSelectedYear('ALL');
    setSubTag('ALL');
    setKeyword('');
    setCurrentIndex(0);
  }, [subject, resolvedModuleId,plan]);

  const filteredDisplayItems = useMemo(() => {
    const base = buildModuleBlastQueue(
      subject,
      questions,
      unmasteredOnly ? progressMapRef.current : appState.progressMap,
      {
        moduleId: resolvedModuleId,
        topicId,
        yearOrder,
        unmasteredOnly,
        subTag: resolvedModuleId === 'eng_error' ? subTag : 'ALL',
        includeSelfGradedWriting:true,
        weighted: orderMode === 'weighted',
      }
    );

    const kw = keyword.trim().toLowerCase();
    const afterFilters = base.filter((q) => {
      if (tierFilter !== 'ALL' && tierForQuestion(q) !== tierFilter) return false;
      if (selectedYear !== 'ALL' && q.year !== selectedYear) return false;
      if (kw) {
        const hay = `${q.stem} ${q.analysis} ${q.cheatTip} ${q.subTag ?? ''}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });

    return groupQuestionsForPractice(afterFilters);
    // Snapshot unmastered list on filter/refresh changes so answering correctly does not unmount the card mid-review
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    subject,
    questions,
    resolvedModuleId,
    yearOrder,
    topicId,
    unmasteredOnly,
    subTag,
    selectedYear,
    keyword,
    refreshTick,
    tierFilter,
    orderMode,
    shuffleTick,
  ]);

  useEffect(() => {
    if (currentIndex >= filteredDisplayItems.length && filteredDisplayItems.length > 0) {
      setCurrentIndex(0);
    }
  }, [filteredDisplayItems.length, currentIndex]);

  const safeIndex = Math.min(currentIndex, Math.max(0, filteredDisplayItems.length - 1));
  const activeItem = filteredDisplayItems[safeIndex];

  const located = useRef('');
  useEffect(() => {
    if (!focusQuestionId) {located.current=''; return;}
    if (located.current === focusQuestionId) return;
    const idx = filteredDisplayItems.findIndex((item) =>
      item.kind === 'banked_cloze_group'
        ? item.questions.some((q) => q.id === focusQuestionId)
        : item.question.id === focusQuestionId
    );
    if (idx >= 0) {
      located.current=focusQuestionId;
      setCurrentIndex(idx);
      setShowModulePicker(false);
      setShowTierPicker(false);
      setTierFilter('ALL');
    }
  }, [focusQuestionId, filteredDisplayItems]);
  const activeQuestionId = (showModulePicker || showTierPicker)
    ? ''
    : activeItem
      ? activeItem.kind === 'banked_cloze_group'
        ? activeItem.questions[0]?.id ?? ''
        : activeItem.question.id
      : '';
  const questionTopRef = useRef<HTMLDivElement>(null);
  useScrollQuestionTop(questionTopRef, activeQuestionId, !showModulePicker && !showTierPicker && !!activeItem);

  useEffect(() => {
    if (!showModulePicker && !showTierPicker && activeQuestionId) {
      onQuestionChange(activeQuestionId);
    }
  }, [activeQuestionId, onQuestionChange, showModulePicker, showTierPicker]);

  const handleResetFilters = () => {
    setSelectedYear('ALL');
    setSubTag('ALL');
    setKeyword('');
    setCurrentIndex(0);
  };

  const openPractice = (id='',tier:BlastTierId|'ALL'='ALL') => {
    handleResetFilters();
    setTopicId(id);
    setTierFilter(tier);
    // 进入练题视图后收起筛选面板，手机首屏优先露出题干；宽屏保持展开习惯。
    setFiltersOpen(typeof window !== 'undefined' && window.innerWidth >= 900);
    setShowTierPicker(false);
    setShuffleTick(t=>t+1);
  };

  const hasSplitPassage = Boolean(
    !showModulePicker &&
      activeItem &&
      (activeItem.kind === 'banked_cloze_group' ||
        activeItem.question.passage.trim().length > 0)
  );

  const stepper=<StudyStepper step={showModulePicker?0:showTierPicker?1:2} jump={i=>{
    setShowModulePicker(i===0);setShowTierPicker(i===1);setTopicId('');setTierFilter('ALL');handleResetFilters()
  }}/>
  if (showModulePicker) {
    return (
      <div
        className="mx-auto w-full max-w-3xl space-y-4 px-3.5 py-4 sm:space-y-5 sm:px-6 sm:py-6"
        data-testid="blast-module-picker"
      >
        {stepper}
        <div className="module-header">
          <div className="session-row">
            <h2>专项练习</h2>
            <span className="counter">{modules.length} 个专项</span>
          </div>
          <p className="text-xs leading-relaxed text-[var(--text-muted)]">
            先选章节，再挑一个考点集中练习。也可以按难度练习整章。
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="专项排序方式">
            {([['smart','推荐优先'],['annual','年均占分最高'],['stars','难度由易到难']] as const).map(([id,label]) => (
              <button
                key={id}
                type="button"
                data-testid={`blast-sort-${id}`}
                aria-pressed={sortBy === id}
                onClick={() => setSortBy(id)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${sortBy === id ? 'bg-[var(--accent-primary)] text-white' : 'border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)]'}`}
              >
                {label}
              </button>
            ))}
          </div>
          {recommendedModule && (
            <button
              type="button"
              data-testid="blast-continue-unmastered"
              aria-label="继续未掌握专项"
              onClick={() => chooseModule(recommendedModule.id)}
              className="pressable mt-2 flex w-full items-center justify-between gap-2 rounded-2xl border border-emerald-500 bg-emerald-500/10 px-4 py-3 text-left transition-colors hover:bg-emerald-500/15"
            >
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-[var(--text-primary)]">继续未掌握专项 · {recommendedModule.name}</span>
                <span className="caption-micro text-[var(--text-muted)]">还有 {Math.max(0, recommendedModule.practiceCount - recommendedModule.masteredCount)} 题未掌握 · 打开即加权随机洗牌</span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </button>
          )}
          {statsResult.yearMin > 0 && (
            <p className="text-[11px] text-[var(--text-muted)]">
              占分统计区间：{statsResult.yearMin}–{statsResult.yearMax} 年（共 {statsResult.yearCount} 个年份真题，年均占分＝历年总分÷年份数，仅统计历年真题、不含原创模拟题）；难度星为题型估算（1–5 星）。
            </p>
          )}
        </div>

        {modules.length === 0 ? (
          <div className="surface-card rounded-2xl p-8 text-center text-sm text-[var(--text-muted)]">
            当前科目暂无可用专项。
          </div>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {sortedStats.map((st) => {
              const count = moduleQuestionCounts.get(st.id) ?? 0;
              const bAll = practiceCountBreakdown(st.id, questions, subject);
              const bReal = practiceCountBreakdown(st.id, realPool, subject);
              return (
                <button
                  key={st.id}
                  type="button"
                  data-testid={`blast-module-${st.id}`}
                  disabled={count === 0}
                  onClick={() => chooseModule(st.id)}
                  className="pressable flex flex-col gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3.5 text-left shadow-[var(--shadow-card)] transition-colors hover:border-[var(--border-strong)] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <span className="flex w-full items-start justify-between gap-2">
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-[var(--text-primary)]">{st.name}{st.id === recommendedModule?.id && <em className="ml-1.5 not-italic rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">推荐·未掌握</em>}</span>
                      <span className="caption-micro text-[var(--text-muted)]">{st.roiTier}{st.roiLabel ? ` · ${st.roiLabel}` : ''}</span>
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--accent-primary)]">
                      {count > 0 ? practiceCountLabel(st.id,questions,subject) : '暂无可用题'}
                      {bAll.simCount > 0 && (
                        <em className="not-italic rounded-full bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-violet-600 dark:text-violet-300">模拟</em>
                      )}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </span>

                  {subject==='eng'&&<span className="caption-micro">真题 {bReal.realLabel}{bAll.simLabel?` · 模拟 ${bAll.simLabel}`:''}{st.id==='eng_writing'?' · 含 7 篇无范文自评题':''}</span>}
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-[var(--text-primary)]">
                    <span data-testid={`blast-annual-${st.id}`} className="tabular-nums">年均占分 <b>{st.annualScore.toFixed(1)}</b> 分</span>
                    <span className="tabular-nums text-[var(--text-secondary)]">每题均分 {st.perQuestionScore.toFixed(1)} 分</span>
                  </span>

                  <span className="flex w-full flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5" title="题型估算难度，最多五星">
                      <span className="text-amber-400 tracking-tight" aria-label={`难度 ${st.stars} 星`}>{starString(st.stars)}</span>
                      <span className="text-[10px] text-[var(--text-muted)]">难度 {st.stars}/5</span>
                    </span>
                    {st.tags.length > 0 && (
                      <span className="inline-flex flex-wrap gap-1">
                        {st.tags.map((tag) => (
                          <em key={tag} className="not-italic rounded-full bg-[var(--accent-primary)]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-primary)]">{tag}</em>
                        ))}
                      </span>
                    )}
                  </span>

                  <span className="flex w-full items-center gap-2 text-[11px] text-[var(--text-muted)]">
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <span className="block h-full rounded-full bg-emerald-500" style={{ width: `${st.progressPct}%` }} />
                    </span>
                    <span className="tabular-nums">掌握 {st.masteredCount}/{st.practiceCount}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (showTierPicker) {
    const tiers = activeModuleStat?.tiers ?? [];
    return (
      <div className="mx-auto w-full max-w-3xl space-y-4 px-3.5 py-4 sm:space-y-5 sm:px-6 sm:py-6" data-testid="blast-tier-picker">
        {stepper}
        <div className="module-header space-y-2">
          <button
            type="button"
            data-testid="blast-back-modules"
            onClick={() => { setShowTierPicker(false); setShowModulePicker(true); }}
            className="pressable inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            全部专项
          </button>
          <h2 className="text-lg font-bold text-[var(--text-primary)]">{activeModule?.name ?? '专项'}</h2>
          {activeModuleStat && (
            <p className="text-xs text-[var(--text-muted)]">
              年均 {activeModuleStat.annualScore.toFixed(1)} 分 · 每题 {activeModuleStat.perQuestionScore.toFixed(1)} 分 · <span className="whitespace-nowrap">已掌握 {activeModuleStat.masteredCount}/{activeModuleStat.practiceCount} 题</span>
            </p>
          )}
        </div>

        <section className="practice-topics" aria-label="按考点练习">
          <h3>{subject==='math'?'按考点练':'按题型与考点练'}</h3>
          <div className="practice-topic-list">
            {topics.map(t=>{
              const tc = topicCounts.get(t.id) ?? { total: 0, unmastered: 0 };
              return <button type="button" key={t.id} data-testid={'blast-topic-'+t.id} onClick={()=>openPractice(t.id)}>
              <span>{t.name}</span>
              <small>{resolvedModuleId==='eng_banked'?practiceCountLabel(resolvedModuleId,questions,subject):`${t.count}${resolvedModuleId==='eng_writing'?' 篇':' 题'}`}{tc.total>0?` · 未掌握 ${tc.unmastered}/${tc.total}`:''}</small>
              <ArrowRight size={16} aria-hidden="true"/>
            </button>})}
          </div>
          <button type="button" className="practice-all" data-testid="blast-tier-all"
            disabled={!activeModuleStat?.practiceCount} onClick={()=>openPractice()}>
            练习整章 · {practiceCountLabel(resolvedModuleId,questions,subject)}
          </button>
          <h3>按难度练整章</h3>
        </section>
        <div className="space-y-2.5">
          {tiers.map((t) => {
            const pct = t.count ? Math.round((t.mastered / t.count) * 100) : 0;
            return (
              <button
                key={t.id}
                type="button"
                data-testid={`blast-tier-${t.id}`}
                disabled={t.count === 0}
                onClick={() => openPractice('',t.id)}
                className="pressable flex w-full flex-col gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 text-left transition-colors hover:border-[var(--border-strong)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <span className="flex w-full items-center justify-between">
                  <b className="text-[15px] font-bold text-[var(--text-primary)]">{t.title}</b>
                  <span className="text-xs font-semibold text-[var(--text-secondary)]">{t.count > 0 ? `${t.count} 题 ›` : '本专项暂无此类题'}</span>
                </span>
                <span className="text-xs text-[var(--text-secondary)]">{t.subtitle}</span>
                <span className="text-[11px] leading-relaxed text-[var(--text-muted)]">{t.reason}</span>
                {t.count > 0 && (
                  <span className="flex w-full items-center gap-2 text-[11px] text-[var(--text-muted)]">
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--bg-subtle)]"><span className="block h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} /></span>
                    <span className="tabular-nums">已掌握 {t.mastered}/{t.count}</span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`mx-auto w-full ${
        hasSplitPassage ? 'max-w-6xl' : 'max-w-3xl'
      } space-y-4 px-3.5 py-4 sm:space-y-5 sm:px-6 sm:py-6`}
      data-testid="blast-practice"
    >
      {stepper}
      <div className="module-header">
        <div className="session-row">
          <h2 data-testid={topic?'blast-active-topic':undefined}>{topic?.name||'专项练习'}</h2>
          <span className="counter">{filteredDisplayItems.length} {activeItem?.kind==='banked_cloze_group'?'组':'题'}</span>
          <button type="button" aria-expanded={filtersOpen} onClick={()=>setFiltersOpen(v=>!v)}>
            <SlidersHorizontal/>筛选{activeFilterCount>0?' ('+activeFilterCount+')':''}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="blast-switch-module"
            onClick={() => { setShowModulePicker(true); setShowTierPicker(false); setTierFilter('ALL'); }}
            className="pressable inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            切换专项
          </button>
          <button
            type="button"
            data-testid="blast-back-tier"
            onClick={() => { setShowTierPicker(true); setTierFilter('ALL'); setTopicId(''); handleResetFilters(); }}
            className="pressable inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]"
          >
            {tierFilter !== 'ALL' && currentTierInfo ? currentTierInfo.title : '切换考点'}
          </button>
          <button
            type="button"
            data-testid="blast-order-toggle"
            aria-pressed={orderMode === 'weighted'}
            onClick={() => { setOrderMode((m) => (m === 'weighted' ? 'year' : 'weighted')); setCurrentIndex(0); }}
            className={`pressable inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
              orderMode === 'weighted'
                ? 'border-emerald-500 bg-emerald-500 text-white'
                : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)]'
            }`}
          >
            <ArrowUpDown className="h-3.5 w-3.5" />
            {orderMode === 'weighted' ? '随机优先·未掌握优先' : '年份顺序'}
          </button>
          {orderMode === 'weighted' && (
            <button
              type="button"
              data-testid="blast-reshuffle"
              onClick={() => { setShuffleTick((t) => t + 1); setCurrentIndex(0); }}
              className="pressable inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              洗牌
            </button>
          )}
          <span className="text-xs text-[var(--text-muted)]">
            当前：
            <b className="font-semibold text-[var(--text-primary)]">
              {activeModule?.name ?? '未选择'}
            </b>
          </span>
        </div>

        {/* Filter Bar: Year Select, Order, Unmastered Toggle, Search */}
        <div
          className={`${
            filtersOpen ? 'flex' : 'hidden'
          } flex-wrap items-center gap-2.5 border-t border-[var(--border-subtle)] pt-3`}
        >
          <SheetSelect
            aria-label="年份筛选"
            name="year"
            value={selectedYear === 'ALL' ? 'ALL' : String(selectedYear)}
            onChange={(e) => {
              const val = e.target.value;
              setSelectedYear(val === 'ALL' ? 'ALL' : Number(val));
              setCurrentIndex(0);
            }}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          >
            <option value="ALL">全部年份</option>
            {availableYears.map((y) => (
              <option key={y} value={String(y)}>
                {y===0?'原创模拟':y+' 年'}
              </option>
            ))}
          </SheetSelect>

          {orderMode === 'year' && (
            <button
              type="button"
              onClick={() => {
                setYearOrder((o) => (o === 'desc' ? 'asc' : 'desc'));
                setCurrentIndex(0);
              }}
              className="pressable inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              {yearOrder === 'desc' ? '年份倒序（新→旧）' : '年份正序（旧→新）'}
            </button>
          )}

          <button
            type="button"
            aria-pressed={unmasteredOnly}
            onClick={() => {
              setUnmasteredOnly((v) => !v);
              setRefreshTick((t) => t + 1);
              setCurrentIndex(0);
            }}
            className={`pressable inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
              unmasteredOnly
                ? 'border-emerald-500 bg-emerald-500 text-white'
                : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            仅看未掌握
          </button>

          {unmasteredOnly && (
            <button
              type="button"
              onClick={() => {
                setRefreshTick((t) => t + 1);
                setCurrentIndex(0);
              }}
              className="pressable inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="h-3 w-3" />
              刷新列表
            </button>
          )}

          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="search"
              value={keyword}
              onChange={(e) => {
                setKeyword(e.target.value);
                setCurrentIndex(0);
              }}
              placeholder="搜索题干或考点关键词..."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>
        </div>

        {/* Error Correction 8 Sub-Tag Filter Bar */}
        {resolvedModuleId === 'eng_error' && !topicId && safeIndex===0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border-subtle)] pt-2.5 sm:flex-wrap sm:overflow-visible">
            <span className="caption-micro mr-1 shrink-0 font-semibold text-[var(--text-muted)]">
              改错8大套路：
            </span>
            <button
              type="button"
              onClick={() => {
                setSubTag('ALL');
                setCurrentIndex(0);
              }}
              className={`pressable shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium ${
                subTag === 'ALL'
                  ? 'bg-amber-500 text-white'
                  : 'border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
              }`}
            >
              全部考点
            </button>
            {EC_SUB_TAGS.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => {
                  setSubTag(tag);
                  setCurrentIndex(0);
                }}
                className={`pressable shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium ${
                  subTag === tag
                    ? 'bg-amber-500 text-white'
                    : 'border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tag}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Empty State or Active Question */}
      {filteredDisplayItems.length === 0 ? (
        <div className="surface-card rounded-2xl p-8 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h3 className="text-base font-bold">
            {unmasteredOnly
              ? '当前范围内没有未掌握的题目'
              : '没有符合当前筛选条件的题目'}
          </h3>
          <p className="text-xs text-[var(--text-muted)]">
            {unmasteredOnly
              ? '当前范围内的题目都已掌握，可以切换到「查看全部题目」复习已掌握题，或换个考点练习。'
              : '你可以重置筛选条件，或换个考点练习。'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {unmasteredOnly && (
              <button
                type="button"
                data-testid="blast-show-all"
                onClick={() => setUnmasteredOnly(false)}
                className="pressable inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-2.5 text-xs font-semibold text-[var(--text-primary)]"
              >
                查看全部题目
              </button>
            )}
            <button
              type="button"
              onClick={handleResetFilters}
              className="pressable inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-xs font-semibold text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              重置筛选
            </button>
          </div>
        </div>
      ) : (
        <>
          <div ref={questionTopRef} data-testid="blast-question-top">
          <QuestionRenderer
            item={activeItem}
            allQuestions={allQuestions}
            appState={appState}
            practiceMode="normal"
            onUpdateAppState={onUpdateAppState}
            onTriggerIsland={onTriggerIsland}
            onCaptureVocab={onCaptureVocab}
            headerExtra={
              <span className="caption-micro tabular-nums text-[var(--text-muted)]">
                第 {safeIndex + 1} / {filteredDisplayItems.length} 题
              </span>
            }
          />
          </div>

          <div className="next-controls">
            <button
              type="button"
              disabled={safeIndex === 0}
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              className="pressable inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-2.5 text-xs font-semibold disabled:opacity-40 sm:py-2"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              上一题
            </button>

            <button
              type="button"
              disabled={safeIndex >= filteredDisplayItems.length - 1}
              onClick={() =>
                setCurrentIndex((i) => Math.min(filteredDisplayItems.length - 1, i + 1))
              }
              className="pressable inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-40 sm:py-2"
            >
              下一题
              <ArrowRight className="h-3.5 w-3.5" />
            </button>

            <span className="caption-micro col-span-2 text-center tabular-nums text-[var(--text-muted)] sm:col-span-1 sm:text-left">
              {safeIndex + 1} / {filteredDisplayItems.length}
            </span>
          </div>
        </>
      )}
    </div>
  );
};

export default ModuleBlastMode;
