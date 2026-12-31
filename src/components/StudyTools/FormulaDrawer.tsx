import {questionRef} from '../../lib/questionSource'
import {FormulaExample} from '../questions/ExamSolution'
import {QuickHelp} from '../Learning'
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BookMarked,
  ExternalLink,
  Pencil,
  Pin,
  Plus,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { Subject } from '../../types/question';
import type { CustomStudyNote, SavedCheatTip } from '../../types/storage';
import {
  ENG_CHEATSHEETS,
  ERROR_CORR_TRICKS,
  MATH_CHEATSHEETS,
  getCheatsheetByModule,
  type CheatsheetFormulaItem,
} from '../../data/cheatsheets';
import {
  makeErrorTrickPinKey,
  makeFormulaPinKey,
  resolvePinnedBuiltInItems,
  type QuestionNoteDigest,
} from '../../lib/noteExport';
import { bareFormula } from '../../lib/latex';
import { MathText } from '../MathText';
import { SurfaceAtlas } from '../SurfaceAtlas';
import { MathFunctionGraph } from './MathFunctionGraphs';
import { SPRING_SHEET } from '../../lib/motion';

export interface FormulaDrawerProps {
  isOpen: boolean;
  subject: Subject;
  activeModuleId: string;
  onSelectModule?: (moduleId: string) => void;
  onClose: () => void;
  customNotes?: CustomStudyNote[];
  pinnedFormulaIds?: string[];
  savedCheatTips?: SavedCheatTip[];
  questionNotes?: QuestionNoteDigest[];
  onTogglePinFormula?: (pinKey: string) => void;
  onCreateCustomNote?: () => void;
  onEditCustomNote?: (note: CustomStudyNote) => void;
  onDeleteCustomNote?: (id: string) => void;
  onTogglePinCustomNote?: (id: string) => void;
  onOpenRedBookVault?: () => void;
}

const VIRTUAL_SHEET_IDS = new Set([
  'my_redbook',
  'math_shortcuts',
  'math_graphs',
  'math_jiang_tricks',
]);

const BADGE_STYLE: Record<NonNullable<CheatsheetFormulaItem['badge']>, string> = {
  必背: 'bg-[var(--bg-subtle)] text-[var(--text-primary)]',
  巧记: 'bg-emerald-600/10 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300',
  二级结论: 'bg-[var(--ink)] text-[var(--bg-app)]',
  防坑: 'bg-rose-600/10 text-rose-800 dark:bg-rose-400/15 dark:text-rose-300',
  图像: 'bg-blue-600/10 text-blue-800 dark:bg-blue-400/15 dark:text-blue-300',
  大招: 'bg-[var(--ink)] text-[var(--bg-app)]',
};

function formatShortHost(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return '查看原链接';
  }
}

export const FormulaDrawer: React.FC<FormulaDrawerProps> = ({
  isOpen,
  subject,
  activeModuleId,
  onSelectModule,
  onClose,
  customNotes = [],
  pinnedFormulaIds = [],
  savedCheatTips = [],
  questionNotes = [],
  onTogglePinFormula,
  onCreateCustomNote,
  onEditCustomNote,
  onDeleteCustomNote,
  onTogglePinCustomNote,
  onOpenRedBookVault,
}) => {
  const sheets = useMemo(() => {
    if (subject !== 'math') return ENG_CHEATSHEETS;
    // Place the 3 power reference tabs (常考图像 / 高分大招 / 必记二级结论) right after 极限与连续 for 1-tap mobile discovery
    const first = MATH_CHEATSHEETS[0];
    const specials = ['math_graphs', 'math_jiang_tricks', 'math_shortcuts']
      .map((id) => MATH_CHEATSHEETS.find((s) => s.moduleId === id))
      .filter((s): s is (typeof MATH_CHEATSHEETS)[number] => Boolean(s));
    const rest = MATH_CHEATSHEETS.slice(1).filter((s) => !VIRTUAL_SHEET_IDS.has(s.moduleId));
    return [first, ...specials, ...rest];
  }, [subject]);

  const resolvedDefaultId = useMemo(() => {
    if (activeModuleId === 'my_redbook') return 'my_redbook';
    const matched = sheets.find((s) => s.moduleId === activeModuleId);
    return matched ? matched.moduleId : sheets[0].moduleId;
  }, [sheets, activeModuleId]);

  const [selectedId, setSelectedId] = useState<string>(resolvedDefaultId);
  const [showErrorTricks, setShowErrorTricks] = useState(
    activeModuleId === 'eng_error'
  );
  const [lightboxImage, setLightboxImage] = useState<{ src: string; title: string } | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const activeTabRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setSelectedId(resolvedDefaultId);
    setShowErrorTricks(resolvedDefaultId === 'eng_error');
  }, [resolvedDefaultId]);

  useEffect(() => {
    if (!isOpen) {
      setLightboxImage(null);
      return;
    }
    activeTabRef.current?.scrollIntoView({
      inline: 'nearest',
      block: 'nearest',
      behavior: 'smooth',
    });
  }, [isOpen, selectedId, showErrorTricks]);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') {
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lightboxImage) {
          e.stopPropagation();
          setLightboxImage(null);
          return;
        }
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, lightboxImage]);

  const isRedBookActive = selectedId === 'my_redbook';
  const activeSheet = useMemo(
    () => getCheatsheetByModule(selectedId) ?? sheets[0],
    [selectedId, sheets]
  );

  const pinnedSet = useMemo(() => new Set(pinnedFormulaIds), [pinnedFormulaIds]);

  const subjectCustomNotes = useMemo(
    () =>
      customNotes
        .filter((n) => n.subject === subject)
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt),
    [customNotes, subject]
  );

  const subjectPinnedBuiltIns = useMemo(
    () => resolvePinnedBuiltInItems(pinnedFormulaIds, subject),
    [pinnedFormulaIds, subject]
  );

  const subjectQuestionNotes = useMemo(
    () => questionNotes.filter((qn) => qn.subject === subject),
    [questionNotes, subject]
  );

  const subjectSavedTips = useMemo(
    () =>
      savedCheatTips
        .filter((t) => t.subject === subject)
        .sort((a, b) => b.savedAt - a.savedAt),
    [savedCheatTips, subject]
  );

  const redBookCount =
    subjectCustomNotes.length +
    subjectPinnedBuiltIns.length +
    subjectQuestionNotes.length +
    subjectSavedTips.length;

  const handleChooseModule = (moduleId: string) => {
    setSelectedId(moduleId);
    setShowErrorTricks(moduleId === 'eng_error');
    if (!VIRTUAL_SHEET_IDS.has(moduleId)) {
      onSelectModule?.(moduleId);
    }
    scrollAreaRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleErrorTricks = () => {
    setShowErrorTricks(true);
    setSelectedId('eng_error');
    scrollAreaRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const isMath = subject === 'math';

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="formula-drawer-root"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex justify-end bg-black/30 backdrop-blur-[4px]"
        >
          <motion.aside
            key="formula-drawer-panel"
            data-testid="formula-drawer"
            role={isOpen ? 'dialog' : undefined}
            aria-modal={isOpen ? 'true' : undefined}
            aria-label={isMath ? '公式速查抽屉' : '语法速查抽屉'}
            initial={{ x: '100%', opacity: 0.96 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: '100%', opacity: 0.96 }}
            transition={SPRING_SHEET}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-xl flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] shadow-2xl sm:rounded-l-[24px]"
          >
            {/* Compact ChatGPT-style Header */}
            <header className="flex shrink-0 items-center justify-between gap-2 px-5 py-3.5 sm:px-6">
              <div className="flex min-w-0 items-baseline gap-2.5">
                <h2 className="truncate text-[17px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                  {isMath ? '公式速查' : '语法与模板速查'}
                </h2>
                <span className="hidden shrink-0 text-xs text-[var(--text-muted)] sm:inline">
                  {isMath ? '高等数学 · 公式速查' : '公共英语 · 语法速查'}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {onCreateCustomNote && (
                  <button
                    type="button"
                    data-testid="drawer-header-new-note-btn"
                    onClick={onCreateCustomNote}
                    className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--border-subtle)]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>记卡片</span>
                  </button>
                )}
                <button
                  type="button"
                  aria-label="关闭速查抽屉"
                  onClick={onClose}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4.5 w-4.5" />
                </button>
              </div>
            </header>

            {/* Single-row horizontal tab strip — never wraps over formula space */}
            <nav
              aria-label="章节速查切换"
              className="no-scrollbar flex shrink-0 flex-nowrap items-center gap-1.5 overflow-x-auto border-b border-[var(--border-subtle)] px-5 pb-3 sm:px-6"
            >
              {/* Personal Red Book Virtual Tab */}
              <button
                type="button"
                ref={isRedBookActive ? activeTabRef : undefined}
                data-testid="formula-tab-my-redbook"
                onClick={() => handleChooseModule('my_redbook')}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] transition-colors ${
                  isRedBookActive
                    ? 'bg-[var(--ink)] font-medium text-[var(--bg-app)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Star
                  className={`h-3.5 w-3.5 ${
                    isRedBookActive
                      ? 'fill-current'
                      : redBookCount > 0
                        ? 'fill-amber-500 text-amber-500'
                        : 'text-[var(--text-muted)]'
                  }`}
                />
                <span>我的红宝书</span>
                {redBookCount > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0 text-[11px] tabular-nums ${
                      isRedBookActive
                        ? 'bg-white/20 text-[var(--bg-app)]'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {redBookCount}
                  </span>
                )}
              </button>

              {sheets.map((sheet) => {
                const isSelected =
                  !isRedBookActive &&
                  ((!showErrorTricks && sheet.moduleId === activeSheet.moduleId) ||
                    (showErrorTricks && sheet.moduleId === 'eng_error'));
                const isSpecialTab = VIRTUAL_SHEET_IDS.has(sheet.moduleId);
                return (
                  <button
                    key={sheet.moduleId}
                    ref={isSelected ? activeTabRef : undefined}
                    type="button"
                    onClick={() => handleChooseModule(sheet.moduleId)}
                    className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] transition-colors ${
                      isSelected
                        ? 'bg-[var(--ink)] font-medium text-[var(--bg-app)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {isSpecialTab && !isSelected && (
                      <span
                        aria-hidden="true"
                        className={`h-1.5 w-1.5 rounded-full ${
                          sheet.moduleId === 'math_graphs'
                            ? 'bg-blue-600 dark:bg-blue-400'
                            : 'bg-emerald-600 dark:bg-emerald-400'
                        }`}
                      />
                    )}
                    {sheet.shortName}
                  </button>
                );
              })}

              {subject === 'eng' && (
                <button
                  type="button"
                  onClick={handleToggleErrorTricks}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] transition-colors ${
                    !isRedBookActive && showErrorTricks
                      ? 'bg-[var(--ink)] font-medium text-[var(--bg-app)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  8大改错套路
                </button>
              )}
            </nav>

            {/* Spacious ChatGPT-style Editorial Reading Flow */}
            <div
              ref={scrollAreaRef}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-10 sm:px-6"
            >
              {isRedBookActive ? (
                <div data-testid="drawer-my-redbook-view">
                  {/* Personal Red Book Quiet Intro + Actions */}
                  <div className="border-b border-[var(--border-subtle)] py-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-[15.5px] font-semibold text-[var(--text-primary)]">
                          我的红宝书 · {isMath ? '高等数学' : '公共英语'}
                        </h3>
                        <p className="mt-1 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                          自建大招卡片、置顶必背公式与错题踩坑便签，离线自动保存并支持考前导出。
                        </p>
                      </div>
                    </div>

                    <div className="mt-3.5 flex flex-wrap items-center gap-2">
                      {onCreateCustomNote && (
                        <button
                          type="button"
                          data-testid="drawer-new-note-btn"
                          onClick={onCreateCustomNote}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)] px-4 py-2 text-xs font-medium text-[var(--bg-app)] transition-opacity hover:opacity-90"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>新建大招 / 笔记卡片</span>
                        </button>
                      )}
                      {onOpenRedBookVault && (
                        <button
                          type="button"
                          data-testid="drawer-open-vault-btn"
                          onClick={onOpenRedBookVault}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
                        >
                          <BookMarked className="h-3.5 w-3.5" />
                          <span>打开笔记库 / 导出打印</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {redBookCount === 0 ? (
                    <div className="mt-6 rounded-2xl border border-dashed border-[var(--border-strong)] px-5 py-8 text-center">
                      <p className="text-[14.5px] font-medium text-[var(--text-primary)]">
                        你的{isMath ? '高数' : '英语'}红宝书还是空的
                      </p>
                      <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                        点上方「新建大招 / 笔记卡片」记录刷视频学到的方法与板书截图，或在任意公式卡片右上角点 ★ 置顶到这里。
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-6 pt-5">
                      {/* 1. User's Custom Cards */}
                      {subjectCustomNotes.length > 0 && (
                        <section>
                          <h4 className="text-xs font-semibold tracking-wide text-[var(--text-muted)]">
                            自建大招与口诀卡片（{subjectCustomNotes.length}）
                          </h4>
                          <div className="mt-1 divide-y divide-[var(--border-subtle)]">
                            {subjectCustomNotes.map((card) => (
                              <article
                                key={card.id}
                                data-testid={`custom-note-card-${card.id}`}
                                className="py-4"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      {card.pinned && (
                                        <span className="inline-flex items-center gap-0.5 rounded-full bg-[var(--ink)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--bg-app)]">
                                          <Pin className="h-2.5 w-2.5" />
                                          置顶
                                        </span>
                                      )}
                                      <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]">
                                        {card.moduleName}
                                      </span>
                                    </div>
                                    <h5 className="mt-1.5 text-[15px] font-semibold leading-snug text-[var(--text-primary)]">
                                      <MathText text={card.title} isMath={isMath} as="span" />
                                    </h5>
                                  </div>

                                  <div className="flex shrink-0 items-center gap-0.5">
                                    {onTogglePinCustomNote && (
                                      <button
                                        type="button"
                                        aria-label={card.pinned ? '取消置顶卡片' : '置顶卡片'}
                                        onClick={() => onTogglePinCustomNote(card.id)}
                                        className={`rounded-lg p-1.5 transition-colors hover:bg-[var(--bg-subtle)] ${
                                          card.pinned
                                            ? 'text-amber-600 dark:text-amber-400'
                                            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                        }`}
                                      >
                                        <Pin className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                    {onEditCustomNote && (
                                      <button
                                        type="button"
                                        aria-label={`编辑卡片 ${card.title}`}
                                        onClick={() => onEditCustomNote(card)}
                                        className="rounded-lg p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                                      >
                                        <Pencil className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                    {onDeleteCustomNote && (
                                      <button
                                        type="button"
                                        aria-label={`删除卡片 ${card.title}`}
                                        onClick={() => onDeleteCustomNote(card.id)}
                                        className="rounded-lg p-1.5 text-[var(--text-muted)] transition-colors hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </div>

                                {card.imageDataUrl && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setLightboxImage({
                                        src: card.imageDataUrl!,
                                        title: card.title,
                                      })
                                    }
                                    className="mt-3 block w-full overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-left"
                                  >
                                    <img
                                      src={card.imageDataUrl}
                                      alt={card.title}
                                      className="max-h-56 w-full object-contain"
                                    />
                                  </button>
                                )}

                                {card.latex && (
                                  <div className="mt-3 overflow-x-auto rounded-2xl bg-[var(--bg-subtle)] px-3 py-3 text-[13px] sm:px-4 sm:py-3.5 sm:text-[15px]">
                                    <MathText
                                      text={`$$${bareFormula(card.latex)}$$`}
                                      isMath={true}
                                      as="div"
                                    />
                                  </div>
                                )}

                                {card.mnemonic && (
                                  <div className="mt-3 border-l-2 border-emerald-600/80 pl-3 text-[13.5px] leading-[1.7] text-[var(--text-primary)] dark:border-emerald-400/80">
                                    <MathText text={card.mnemonic} isMath={isMath} as="span" />
                                  </div>
                                )}

                                {card.note && (
                                  <p className="mt-2 whitespace-pre-wrap text-[13px] leading-[1.7] text-[var(--text-secondary)]">
                                    <MathText text={card.note} isMath={isMath} as="span" />
                                  </p>
                                )}

                                {card.sourceUrl && (
                                  <div className="mt-2.5">
                                    <a
                                      href={card.sourceUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-subtle)] px-3 py-1 text-[12px] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
                                    >
                                      <ExternalLink className="h-3 w-3" />
                                      <span>原视频 · {formatShortHost(card.sourceUrl)}</span>
                                    </a>
                                  </div>
                                )}
                              <QuickHelp subject={subject} label="讲解这一条"/></article>
                            ))}
                          </div>
                        </section>
                      )}

                      {/* 2. Pinned Built-in Formulas / Graphs / Tricks */}
                      {subjectPinnedBuiltIns.length > 0 && (
                        <section className="border-t border-[var(--border-subtle)] pt-5">
                          <h4 className="text-xs font-semibold tracking-wide text-[var(--text-muted)]">
                            置顶的内置公式 / 图像 / 大招（{subjectPinnedBuiltIns.length}）
                          </h4>
                          <div className="mt-1 divide-y divide-[var(--border-subtle)]">
                            {subjectPinnedBuiltIns.map((entry) => (
                              <article key={entry.pinKey} className="py-4">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0 flex-1">
                                    <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]">
                                      {entry.moduleName}
                                    </span>
                                    <h5 className="mt-1.5 text-[15px] font-semibold leading-snug text-[var(--text-primary)]">
                                      {entry.item ? (
                                        <MathText text={entry.item.title} isMath={isMath} as="span" />
                                      ) : (
                                        entry.errorTrick?.subTag
                                      )}
                                    </h5>
                                  </div>
                                  {onTogglePinFormula && (
                                    <button
                                      type="button"
                                      aria-label="取消置顶到红宝书"
                                      onClick={() => onTogglePinFormula(entry.pinKey)}
                                      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--bg-subtle)] px-2.5 py-1 text-[11.5px] font-medium text-amber-700 transition-colors hover:bg-[var(--border-subtle)] dark:text-amber-300"
                                    >
                                      <Star className="h-3.5 w-3.5 fill-current" />
                                      <span>已置顶</span>
                                    </button>
                                  )}
                                </div>

                                {entry.item?.graphId && (
                                  <div className="mt-3 rounded-2xl bg-[var(--bg-subtle)] p-3 sm:p-4">
                                    <MathFunctionGraph graphId={entry.item.graphId} />
                                  </div>
                                )}

                                {entry.item?.latex && (
                                  <div className="mt-3 overflow-x-auto rounded-2xl bg-[var(--bg-subtle)] px-3 py-3 text-[13px] sm:px-4 sm:py-3.5 sm:text-[15px]">
                                    <MathText
                                      text={
                                        entry.item.displayMode
                                          ? `$$${entry.item.latex}$$`
                                          : `$${entry.item.latex}$`
                                      }
                                      isMath={true}
                                      as="div"
                                    />
                                  </div>
                                )}

                                {entry.item?.mnemonic && (
                                  <div className="mt-3 border-l-2 border-emerald-600/80 pl-3 text-[13.5px] leading-[1.7] text-[var(--text-primary)] dark:border-emerald-400/80">
                                    <MathText text={entry.item.mnemonic} isMath={isMath} as="span" />
                                  </div>
                                )}

                                {entry.item?.note && (
                                  <p className="mt-2 text-[13px] leading-[1.7] text-[var(--text-secondary)]">
                                    <MathText text={entry.item.note} isMath={isMath} as="span" />
                                  </p>
                                )}

                                {entry.errorTrick && (
                                  <div className="mt-2 space-y-2 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                                    <p className="text-[var(--text-primary)]">
                                      {entry.errorTrick.coreRule}
                                    </p>
                                    <div className="rounded-xl bg-[var(--bg-subtle)] px-3 py-2 text-xs">
                                      <span className="font-mono">{entry.errorTrick.exampleWrong}</span>
                                      <span className="ml-2 font-medium text-emerald-700 dark:text-emerald-400">
                                        → {entry.errorTrick.exampleRight}
                                      </span>
                                    </div>
                                  </div>
                                )}
                              <QuickHelp subject={subject} label="讲解这一条"/></article>
                            ))}
                          </div>
                        </section>
                      )}

                      {/* 3. Per-Question Mistake Sticky Notes */}
                      {subjectQuestionNotes.length > 0 && (
                        <section className="border-t border-[var(--border-subtle)] pt-5">
                          <h4 className="text-xs font-semibold tracking-wide text-[var(--text-muted)]">
                            错题踩坑便签（{subjectQuestionNotes.length} 题）
                          </h4>
                          <div className="mt-1 divide-y divide-[var(--border-subtle)]">
                            {subjectQuestionNotes.map((qn) => (
                              <div key={qn.questionId} className="py-3.5">
                                <div className="text-xs text-[var(--text-muted)]">
                                  {questionRef(qn)} · {qn.moduleName}
                                </div>
                                <div className="mt-1.5 flex flex-wrap gap-1.5">
                                  {qn.notes.map((n) => (
                                    <span
                                      key={n}
                                      className="rounded-lg bg-rose-600/10 px-2.5 py-1 text-xs font-medium text-rose-800 dark:bg-rose-400/15 dark:text-rose-300"
                                    >
                                      <MathText text={n} isMath={isMath} as="span" />
                                    </span>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        </section>
                      )}

                      {/* 4. Saved Cheat Tips */}
                      {subjectSavedTips.length > 0 && (
                        <section className="border-t border-[var(--border-subtle)] pt-5">
                          <h4 className="text-xs font-semibold tracking-wide text-[var(--text-muted)]">
                            刷题收藏锦囊（{subjectSavedTips.length}）
                          </h4>
                          <div className="mt-1 divide-y divide-[var(--border-subtle)]">
                            {subjectSavedTips.map((tip) => (
                              <div key={tip.questionId} className="py-3.5">
                                <div className="text-xs text-[var(--text-muted)]">
                                  {tip.moduleName} · #{tip.questionId}
                                </div>
                                <div className="mt-1 text-[13.5px] leading-relaxed text-[var(--text-primary)]">
                                  <MathText text={tip.cheatTip} isMath={isMath} as="span" />
                                </div>
                              </div>
                            ))}
                          </div>
                        </section>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {activeSheet.moduleId==='math_graphs'&&<SurfaceAtlas/>}
                  {/* Chapter Intro (quiet typography, no cluttered box) */}
                  <div className="border-b border-[var(--border-subtle)] py-5">
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-semibold tracking-wide text-[var(--text-secondary)]">
                        {activeSheet.roiTier}
                      </span>
                      <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                        {activeSheet.moduleName}
                      </h3>
                    </div>
                    <p className="mt-2 text-[13.5px] leading-[1.7] text-[var(--text-secondary)]">
                      <MathText text={activeSheet.summary} isMath={isMath} as="span" />
                    </p>
                  </div>

                  {/* Formula / Grammar Items */}
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {activeSheet.items.map((item) => {
                      const pinKey = makeFormulaPinKey(activeSheet.moduleId, item.title);
                      const isPinned = pinnedSet.has(pinKey);
                      return (
                        <article key={item.title} className="py-5">
                          <div className="flex items-start justify-between gap-2.5">
                            <h4 className="min-w-0 flex-1 text-[15px] font-semibold leading-snug text-[var(--text-primary)]">
                              <MathText text={item.title} isMath={isMath} as="span" />
                            </h4>
                            <div className="flex shrink-0 items-center gap-1.5">
                              {item.badge && (
                                <span
                                  className={`mt-0.5 shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${BADGE_STYLE[item.badge]}`}
                                >
                                  {item.badge}
                                </span>
                              )}
                              {onTogglePinFormula && (
                                <button
                                  type="button"
                                  data-testid="pin-formula-btn"
                                  aria-label={isPinned ? '取消置顶到红宝书' : '置顶到红宝书'}
                                  aria-pressed={isPinned}
                                  title={isPinned ? '已置顶到我的红宝书' : '置顶到我的红宝书'}
                                  onClick={() => onTogglePinFormula(pinKey)}
                                  className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
                                    isPinned
                                      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                      : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                                  }`}
                                >
                                  <Star
                                    className={`h-3.5 w-3.5 ${isPinned ? 'fill-current' : ''}`}
                                  />
                                </button>
                              )}
                            </div>
                          </div>

                          {item.graphId && (
                            <div className="mt-3.5 rounded-2xl bg-[var(--bg-subtle)] p-3 sm:p-4">
                              <MathFunctionGraph graphId={item.graphId} />
                            </div>
                          )}

                          {item.latex && (
                            <div className="mt-3.5 overflow-x-auto rounded-2xl bg-[var(--bg-subtle)] px-3 py-3 text-[13px] sm:px-4 sm:py-3.5 sm:text-[15px]">
                              <MathText
                                text={item.displayMode ? `$$${item.latex}$$` : `$${item.latex}$`}
                                isMath={true}
                                as="div"
                              />
                            </div>
                          )}

                          {item.mnemonic && (
                            <div className="mt-3.5 border-l-2 border-emerald-600/80 pl-3 text-[13.5px] leading-[1.7] text-[var(--text-primary)] dark:border-emerald-400/80">
                              <MathText text={item.mnemonic} isMath={isMath} as="span" />
                            </div>
                          )}

                          <FormulaExample title={item.title} note={item.note} subject={isMath?'math':'eng'}/>
                          {!isMath&&!item.mnemonic?<MathText text={item.note} isMath={isMath} as="div" className="method-path"/>:null}
                        <QuickHelp context={[item.title,item.latex,item.mnemonic,item.note].filter(Boolean).join("\n")} subject={subject} label="讲解这一条"/></article>
                      );
                    })}
                  </div>

                  {/* English 8 Error Correction Patterns */}
                  {subject === 'eng' && (showErrorTricks || activeSheet.moduleId === 'eng_error') && (
                    <section className="mt-2 border-t border-[var(--border-strong)] pt-6">
                      <div className="mb-2">
                        <h3 className="text-[16px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                          短文改错 · 8 大高频语法套路
                        </h3>
                        <p className="mt-1 text-xs text-[var(--text-muted)]">
                          按河南专升本历年真题考频从高到低排列
                        </p>
                      </div>

                      <div className="divide-y divide-[var(--border-subtle)]">
                        {ERROR_CORR_TRICKS.map((trick, index) => {
                          const pinKey = makeErrorTrickPinKey(trick.subTag);
                          const isPinned = pinnedSet.has(pinKey);
                          return (
                            <article key={trick.subTag} className="py-5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <h4 className="text-[15px] font-semibold text-[var(--text-primary)]">
                                  <span className="mr-2 tabular-nums text-[var(--text-muted)]">
                                    0{index + 1}
                                  </span>
                                  {trick.subTag}
                                </h4>
                                <div className="flex items-center gap-2">
                                  <span className="text-xs text-[var(--text-muted)]">
                                    {trick.frequencyHint}
                                  </span>
                                  {onTogglePinFormula && (
                                    <button
                                      type="button"
                                      aria-label={isPinned ? '取消置顶到红宝书' : '置顶到红宝书'}
                                      aria-pressed={isPinned}
                                      onClick={() => onTogglePinFormula(pinKey)}
                                      className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
                                        isPinned
                                          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                          : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                                      }`}
                                    >
                                      <Star
                                        className={`h-3.5 w-3.5 ${isPinned ? 'fill-current' : ''}`}
                                      />
                                    </button>
                                  )}
                                </div>
                              </div>

                              <p className="mt-2 text-[13.5px] leading-[1.7] text-[var(--text-primary)]">
                                {trick.coreRule}
                              </p>

                              <ul className="mt-2.5 list-disc space-y-1.5 pl-4 text-[13px] leading-[1.65] text-[var(--text-secondary)]">
                                {trick.traps.map((trap) => (
                                  <li key={trap}>{trap}</li>
                                ))}
                              </ul>

                              <div className="mt-3 rounded-xl bg-[var(--bg-subtle)] px-3.5 py-2.5 text-[13px] leading-relaxed">
                                <span className="mr-1.5 text-xs text-[var(--text-muted)]">
                                  真题例：
                                </span>
                                <span className="font-mono text-[var(--text-secondary)]">
                                  {trick.exampleWrong}
                                </span>
                                <span className="ml-2 font-medium text-emerald-700 dark:text-emerald-400">
                                  → {trick.exampleRight}
                                </span>
                              </div>
                            <QuickHelp subject={subject} label="讲解这一条"/></article>
                          );
                        })}
                      </div>
                    </section>
                  )}
                </>
              )}
            </div>
          </motion.aside>

          {/* Click-to-zoom Image Lightbox */}
          {lightboxImage && (
            <div
              onClick={(e) => {
                e.stopPropagation();
                setLightboxImage(null);
              }}
              className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
            >
              <button
                type="button"
                aria-label="关闭大图预览"
                onClick={() => setLightboxImage(null)}
                className="fixed right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
              >
                <X className="h-5 w-5" />
              </button>
              <img
                src={lightboxImage.src}
                alt={lightboxImage.title}
                onClick={(e) => e.stopPropagation()}
                className="max-h-[86dvh] max-w-[94vw] rounded-2xl object-contain shadow-2xl"
              />
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default FormulaDrawer;
