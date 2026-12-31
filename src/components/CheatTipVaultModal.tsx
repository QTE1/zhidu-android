import {questionSource} from '../lib/questionSource'
import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Download,
  ExternalLink,
  Pencil,
  Pin,
  Plus,
  Printer,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { Subject } from '../types/question';
import type { CustomStudyNote, SavedCheatTip } from '../types/storage';
import { SPRING_SHEET } from '../lib/motion';
import {
  buildRedBookMarkdown,
  buildRedBookPrintHtml,
  resolvePinnedBuiltInItems,
  type QuestionNoteDigest,
} from '../lib/noteExport';
import { saveTextDocument, printHtmlDocument } from '../lib/documentExport';
import { localDateStr } from '../lib/localDate';
import { bareFormula } from '../lib/latex';
import { MathText } from './MathText';
import { MathFunctionGraph } from './StudyTools/MathFunctionGraphs';

export interface CheatTipVaultModalProps {
  isOpen: boolean;
  savedCheatTips: SavedCheatTip[];
  onClose: () => void;
  onRemoveTip: (questionId: string) => void;
  customNotes?: CustomStudyNote[];
  pinnedFormulaIds?: string[];
  questionNotes?: QuestionNoteDigest[];
  onCreateCustomNote?: () => void;
  onEditCustomNote?: (note: CustomStudyNote) => void;
  onDeleteCustomNote?: (id: string) => void;
  onTogglePinCustomNote?: (id: string) => void;
  onTogglePinFormula?: (pinKey: string) => void;
  onRemoveQuestionNote?: (questionId: string, note: string) => void;
}

type RedBookCategory = 'all' | 'custom' | 'pinned' | 'mistakes' | 'tips';

function formatHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '打开原链接';
  }
}

export const CheatTipVaultModal: React.FC<CheatTipVaultModalProps> = ({
  isOpen,
  savedCheatTips,
  onClose,
  onRemoveTip,
  customNotes = [],
  pinnedFormulaIds = [],
  questionNotes = [],
  onCreateCustomNote,
  onEditCustomNote,
  onDeleteCustomNote,
  onTogglePinCustomNote,
  onTogglePinFormula,
  onRemoveQuestionNote,
}) => {
  const [subjectFilter, setSubjectFilter] = useState<'all' | Subject>('all');
  const [category, setCategory] = useState<RedBookCategory>('all');
  const [query, setQuery] = useState('');
  const [exportMsg, setExportMsg] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ src: string; title: string } | null>(null);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') {
      setLightboxImage(null);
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

  useEffect(() => {
    if (!exportMsg) return;
    const timer = window.setTimeout(() => setExportMsg(null), 2800);
    return () => window.clearTimeout(timer);
  }, [exportMsg]);

  const q = query.trim().toLowerCase();

  const filteredCustomNotes = useMemo(
    () =>
      [...customNotes]
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt)
        .filter((card) => {
          if (subjectFilter !== 'all' && card.subject !== subjectFilter) return false;
          if (!q) return true;
          return (
            card.title.toLowerCase().includes(q) ||
            card.moduleName.toLowerCase().includes(q) ||
            (card.mnemonic ?? '').toLowerCase().includes(q) ||
            card.note.toLowerCase().includes(q) ||
            (card.latex ?? '').toLowerCase().includes(q)
          );
        }),
    [customNotes, subjectFilter, q]
  );

  const filteredPinned = useMemo(
    () =>
      resolvePinnedBuiltInItems(pinnedFormulaIds, subjectFilter).filter((entry) => {
        if (!q) return true;
        if (entry.item) {
          return (
            entry.item.title.toLowerCase().includes(q) ||
            entry.moduleName.toLowerCase().includes(q) ||
            (entry.item.mnemonic ?? '').toLowerCase().includes(q) ||
            entry.item.note.toLowerCase().includes(q)
          );
        }
        if (entry.errorTrick) {
          return (
            entry.errorTrick.subTag.toLowerCase().includes(q) ||
            entry.errorTrick.coreRule.toLowerCase().includes(q)
          );
        }
        return false;
      }),
    [pinnedFormulaIds, subjectFilter, q]
  );

  const filteredQuestionNotes = useMemo(
    () =>
      questionNotes.filter((qn) => {
        if (subjectFilter !== 'all' && qn.subject !== subjectFilter) return false;
        if (!q) return true;
        return (
          qn.moduleName.toLowerCase().includes(q) ||
          qn.questionId.toLowerCase().includes(q) ||
          qn.stemSnippet.toLowerCase().includes(q) ||
          qn.notes.some((n) => n.toLowerCase().includes(q))
        );
      }),
    [questionNotes, subjectFilter, q]
  );

  const filteredTips = useMemo(
    () =>
      [...savedCheatTips]
        .sort((a, b) => b.savedAt - a.savedAt)
        .filter((tip) => {
          if (subjectFilter !== 'all' && tip.subject !== subjectFilter) return false;
          if (!q) return true;
          return (
            tip.cheatTip.toLowerCase().includes(q) ||
            tip.moduleName.toLowerCase().includes(q) ||
            tip.questionId.toLowerCase().includes(q)
          );
        }),
    [savedCheatTips, subjectFilter, q]
  );

  const allBuiltInPins = useMemo(
    () => resolvePinnedBuiltInItems(pinnedFormulaIds, 'all'),
    [pinnedFormulaIds]
  );

  const totalItemsCount =
    customNotes.length +
    allBuiltInPins.length +
    questionNotes.length +
    savedCheatTips.length;

  const filteredVisibleCount =
    (category === 'all' || category === 'custom' ? filteredCustomNotes.length : 0) +
    (category === 'all' || category === 'pinned' ? filteredPinned.length : 0) +
    (category === 'all' || category === 'mistakes' ? filteredQuestionNotes.length : 0) +
    (category === 'all' || category === 'tips' ? filteredTips.length : 0);

  const buildCurrentPayload = () => ({
    subjectFilter,
    customNotes: filteredCustomNotes,
    pinnedBuiltIns: filteredPinned,
    questionNotes: filteredQuestionNotes,
    savedCheatTips: filteredTips,
  });

  const handleExportMarkdown = async () => {
    const md = buildRedBookMarkdown(buildCurrentPayload());
    const res = await saveTextDocument({
      filename: `知渡-我的考前红宝书-${localDateStr()}.md`,
      content: md,
      mime: 'text/markdown',
    });
    setExportMsg(res.message);
  };

  const handleExportPrint = async () => {
    const res = await printHtmlDocument({
      title: '知渡 · 我的考前红宝书',
      filename: `知渡-我的考前红宝书-${localDateStr()}.html`,
      html: buildRedBookPrintHtml(buildCurrentPayload()),
    });
    setExportMsg(res.message);
  };

  const handleSavePrintHtml = async () => {
    const res = await saveTextDocument({
      filename: `知渡-我的考前红宝书-${localDateStr()}.html`,
      content: buildRedBookPrintHtml(buildCurrentPayload()),
      mime: 'text/html',
    });
    setExportMsg(res.message);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="vault-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 p-0 backdrop-blur-[4px] sm:items-center sm:p-4"
        >
          <motion.div
            key="vault-dialog"
            data-testid="cheattip-vault-modal"
            role={isOpen ? 'dialog' : undefined}
            aria-modal={isOpen ? 'true' : undefined}
            aria-label="我的红宝书笔记库"
            initial={{ opacity: 0, y: 32, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.985 }}
            transition={SPRING_SHEET}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90dvh] w-full max-w-2xl flex-col rounded-t-[26px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] pb-[env(safe-area-inset-bottom,0px)] shadow-2xl sm:max-h-[86dvh] sm:rounded-[24px]"
          >
            {/* Header */}
            <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3.5 sm:px-6">
              <div className="min-w-0">
                <h2 className="truncate text-[17px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                  我的红宝书 · 笔记库
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-muted)] tabular-nums">
                  自建 {customNotes.length} · 置顶 {allBuiltInPins.length} · 错题便签{' '}
                  {questionNotes.length} · 锦囊 {savedCheatTips.length}
                </p>
              </div>
              <button
                type="button"
                aria-label="关闭锦囊库"
                onClick={onClose}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </header>

            {/* Quick Action Bar: New Card + Export Markdown + Print/PDF */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-2.5 sm:px-6">
              <div className="flex flex-wrap items-center gap-2">
                {onCreateCustomNote && (
                  <button
                    type="button"
                    data-testid="vault-new-note-btn"
                    onClick={onCreateCustomNote}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)] px-3.5 py-1.5 text-xs font-medium text-[var(--bg-app)] transition-opacity hover:opacity-90"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>新建卡片</span>
                  </button>
                )}
                <button
                  type="button"
                  data-testid="vault-export-md-btn"
                  disabled={totalItemsCount === 0}
                  onClick={() => void handleExportMarkdown()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] disabled:opacity-45"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>导出 Markdown</span>
                </button>
                <button
                  type="button"
                  data-testid="vault-export-print-btn"
                  disabled={totalItemsCount === 0}
                  onClick={() => void handleExportPrint()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] disabled:opacity-45"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>打印 / 存 PDF</span>
                </button>
                <button
                  type="button"
                  data-testid="vault-export-html-btn"
                  disabled={totalItemsCount === 0}
                  onClick={() => void handleSavePrintHtml()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] disabled:opacity-45"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>存打印页文件</span>
                </button>
              </div>
              {exportMsg && (
                <span className={`text-xs font-medium ${exportMsg.includes('取消') || exportMsg.includes('失败') ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-400'}`}>
                  {exportMsg}
                </span>
              )}
            </div>

            {/* Filter Controls */}
            {totalItemsCount > 0 && (
              <div className="shrink-0 space-y-2.5 border-b border-[var(--border-subtle)] px-5 py-3 sm:px-6">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-full bg-[var(--bg-subtle)] p-0.5">
                    {(['all', 'math', 'eng'] as const).map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setSubjectFilter(key)}
                        className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                          subjectFilter === key
                            ? 'bg-[var(--ink)] text-[var(--bg-app)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {key === 'all' ? '全部' : key === 'math' ? '高等数学' : '公共英语'}
                      </button>
                    ))}
                  </div>

                  <div className="relative min-w-[160px] flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                    <input
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="按考点、口诀或关键词筛选..."
                      className="w-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Single-row category switcher */}
                <div className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto">
                  {(
                    [
                      { id: 'all', label: '全部', count: filteredCustomNotes.length + filteredPinned.length + filteredQuestionNotes.length + filteredTips.length },
                      { id: 'custom', label: '自建卡片', count: filteredCustomNotes.length },
                      { id: 'pinned', label: '置顶公式', count: filteredPinned.length },
                      { id: 'mistakes', label: '错题便签', count: filteredQuestionNotes.length },
                      { id: 'tips', label: '收藏锦囊', count: filteredTips.length },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setCategory(tab.id)}
                      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 py-1 text-xs transition-colors ${
                        category === tab.id
                          ? 'bg-[var(--ink)] font-medium text-[var(--bg-app)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span className="tabular-nums opacity-75">{tab.count}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Main Content */}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6">
              {totalItemsCount === 0 ? (
                <div className="rounded-2xl border border-dashed border-[var(--border-strong)] px-6 py-9 text-center">
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    暂无收藏锦囊与个人笔记
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                    点上方「新建卡片」沉淀你的个人大招与截图、在公式速查里点 ★ 置顶必背结论，或刷题时顺手记下踩坑便签与秒杀锦囊。
                  </p>
                </div>
              ) : filteredVisibleCount === 0 ? (
                <div className="rounded-2xl border border-dashed border-[var(--border-strong)] p-6 text-center text-xs text-[var(--text-muted)]">
                  未找到匹配的笔记条目
                </div>
              ) : (
                <div className="space-y-6">
                  {/* 1. Custom Cards */}
                  {(category === 'all' || category === 'custom') &&
                    filteredCustomNotes.length > 0 && (
                      <section>
                        <h3 className="text-xs font-semibold tracking-wide text-[var(--text-muted)]">
                          自建大招与口诀卡片（{filteredCustomNotes.length}）
                        </h3>
                        <div className="mt-1 divide-y divide-[var(--border-subtle)]">
                          {filteredCustomNotes.map((card) => {
                            const isMath = card.subject === 'math';
                            return (
                              <article key={card.id} className="py-4">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                      <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 font-medium text-[var(--text-primary)]">
                                        {isMath ? '高等数学' : '公共英语'}
                                      </span>
                                      <span className="text-[var(--text-muted)]">
                                        {card.moduleName}
                                      </span>
                                      {card.pinned && (
                                        <span className="rounded-full bg-[var(--ink)] px-2 py-0.5 text-[10px] font-medium text-[var(--bg-app)]">
                                          置顶
                                        </span>
                                      )}
                                    </div>
                                    <h4 className="mt-1.5 text-[15px] font-semibold text-[var(--text-primary)]">
                                      <MathText text={card.title} isMath={isMath} as="span" />
                                    </h4>
                                  </div>
                                  <div className="flex shrink-0 items-center gap-0.5">
                                    {onTogglePinCustomNote && (
                                      <button
                                        type="button"
                                        aria-label={card.pinned ? '取消置顶' : '置顶'}
                                        onClick={() => onTogglePinCustomNote(card.id)}
                                        className={`rounded-lg p-1.5 hover:bg-[var(--bg-subtle)] ${
                                          card.pinned
                                            ? 'text-amber-600 dark:text-amber-400'
                                            : 'text-[var(--text-muted)]'
                                        }`}
                                      >
                                        <Pin className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                    {onEditCustomNote && (
                                      <button
                                        type="button"
                                        aria-label={`编辑 ${card.title}`}
                                        onClick={() => onEditCustomNote(card)}
                                        className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                                      >
                                        <Pencil className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                    {onDeleteCustomNote && (
                                      <button
                                        type="button"
                                        aria-label={`删除 ${card.title}`}
                                        onClick={() => onDeleteCustomNote(card.id)}
                                        className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"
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
                                    className="mt-3 block w-full overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]"
                                  >
                                    <img
                                      src={card.imageDataUrl}
                                      alt={card.title}
                                      className="max-h-56 w-full object-contain"
                                    />
                                  </button>
                                )}

                                {card.latex && (
                                  <div className="mt-3 overflow-x-auto rounded-2xl bg-[var(--bg-subtle)] px-3 py-3 text-[13px] sm:px-4 sm:text-[15px]">
                                    <MathText text={`$$${bareFormula(card.latex)}$$`} isMath={true} as="div" />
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
                                      className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-subtle)] px-3 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                    >
                                      <ExternalLink className="h-3 w-3" />
                                      <span>原视频 · {formatHost(card.sourceUrl)}</span>
                                    </a>
                                  </div>
                                )}
                              </article>
                            );
                          })}
                        </div>
                      </section>
                    )}

                  {/* 2. Pinned Built-in Items */}
                  {(category === 'all' || category === 'pinned') &&
                    filteredPinned.length > 0 && (
                      <section className="border-t border-[var(--border-subtle)] pt-5 first:border-t-0 first:pt-0">
                        <h3 className="text-xs font-semibold tracking-wide text-[var(--text-muted)]">
                          置顶的内置公式 / 图像 / 大招（{filteredPinned.length}）
                        </h3>
                        <div className="mt-1 divide-y divide-[var(--border-subtle)]">
                          {filteredPinned.map((entry) => {
                            const isMath = entry.subject === 'math';
                            return (
                              <article key={entry.pinKey} className="py-4">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5 text-[11px]">
                                      <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 font-medium text-[var(--text-primary)]">
                                        {isMath ? '高等数学' : '公共英语'}
                                      </span>
                                      <span className="text-[var(--text-muted)]">
                                        {entry.moduleName}
                                      </span>
                                    </div>
                                    <h4 className="mt-1.5 text-[15px] font-semibold text-[var(--text-primary)]">
                                      {entry.item ? (
                                        <MathText text={entry.item.title} isMath={isMath} as="span" />
                                      ) : (
                                        entry.errorTrick?.subTag
                                      )}
                                    </h4>
                                  </div>
                                  {onTogglePinFormula && (
                                    <button
                                      type="button"
                                      aria-label="取消置顶"
                                      onClick={() => onTogglePinFormula(entry.pinKey)}
                                      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--bg-subtle)] px-2.5 py-1 text-xs text-amber-700 hover:bg-[var(--border-subtle)] dark:text-amber-300"
                                    >
                                      <Star className="h-3.5 w-3.5 fill-current" />
                                      <span>取消置顶</span>
                                    </button>
                                  )}
                                </div>

                                {entry.item?.graphId && (
                                  <div className="mt-3 rounded-2xl bg-[var(--bg-subtle)] p-3">
                                    <MathFunctionGraph graphId={entry.item.graphId} />
                                  </div>
                                )}

                                {entry.item?.latex && (
                                  <div className="mt-3 overflow-x-auto rounded-2xl bg-[var(--bg-subtle)] px-3 py-3 text-[13px] sm:px-4 sm:text-[15px]">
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
                                  <p className="mt-2 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                                    {entry.errorTrick.coreRule}（{entry.errorTrick.exampleWrong} →{' '}
                                    {entry.errorTrick.exampleRight}）
                                  </p>
                                )}
                              </article>
                            );
                          })}
                        </div>
                      </section>
                    )}

                  {/* 3. Per-Question Mistake Sticky Notes */}
                  {(category === 'all' || category === 'mistakes') &&
                    filteredQuestionNotes.length > 0 && (
                      <section className="border-t border-[var(--border-subtle)] pt-5 first:border-t-0 first:pt-0">
                        <h3 className="text-xs font-semibold tracking-wide text-[var(--text-muted)]">
                          错题踩坑便签（{filteredQuestionNotes.length} 题）
                        </h3>
                        <div className="mt-1 divide-y divide-[var(--border-subtle)]">
                          {filteredQuestionNotes.map((qn) => {
                            const isMath = qn.subject === 'math';
                            return (
                              <div key={qn.questionId} className="py-3.5">
                                <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-muted)]">
                                  <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 font-medium text-[var(--text-primary)]">
                                    {questionSource(qn)}{isMath ? '高数' : '英语'} 第 {qn.number} 题
                                  </span>
                                  <span>{qn.moduleName}</span>
                                </div>
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                  {qn.notes.map((n) => (
                                    <span
                                      key={n}
                                      className="inline-flex items-center gap-1 rounded-lg bg-rose-600/10 px-2.5 py-1 text-xs font-medium text-rose-800 dark:bg-rose-400/15 dark:text-rose-300"
                                    >
                                      <MathText text={n} isMath={isMath} as="span" />
                                      {onRemoveQuestionNote && (
                                        <button
                                          type="button"
                                          aria-label={`删除便签 ${n}`}
                                          onClick={() => onRemoveQuestionNote(qn.questionId, n)}
                                          className="ml-0.5 rounded-full p-0.5 hover:bg-black/10 dark:hover:bg-white/10"
                                        >
                                          <X className="h-3 w-3" />
                                        </button>
                                      )}
                                    </span>
                                  ))}
                                </div>
                                {qn.stemSnippet && (
                                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--text-muted)]">
                                    <MathText text={qn.stemSnippet} isMath={isMath} as="span" />
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </section>
                    )}

                  {/* 4. Saved Cheat Tips */}
                  {(category === 'all' || category === 'tips') &&
                    filteredTips.length > 0 && (
                      <section className="border-t border-[var(--border-subtle)] pt-5 first:border-t-0 first:pt-0">
                        <h3 className="text-xs font-semibold tracking-wide text-[var(--text-muted)]">
                          刷题收藏锦囊（{filteredTips.length}）
                        </h3>
                        <div className="mt-1 divide-y divide-[var(--border-subtle)]">
                          {filteredTips.map((tip) => (
                            <div key={tip.questionId} className="py-3.5">
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                  <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 font-medium text-[var(--text-primary)]">
                                    {tip.subject === 'math' ? '高等数学' : '公共英语'}
                                  </span>
                                  <span className="font-medium text-[var(--text-secondary)]">
                                    {tip.moduleName}
                                  </span>
                                  <span className="tabular-nums text-[var(--text-muted)]">
                                    #{tip.questionId}
                                  </span>
                                </div>

                                <button
                                  type="button"
                                  aria-label={`移除锦囊 ${tip.questionId}`}
                                  onClick={() => onRemoveTip(tip.questionId)}
                                  className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs text-[var(--text-muted)] transition-colors hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>移除</span>
                                </button>
                              </div>

                              <div className="mt-2 text-[13.5px] leading-relaxed text-[var(--text-primary)]">
                                <MathText
                                  text={tip.cheatTip}
                                  isMath={tip.subject === 'math'}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      </section>
                    )}
                </div>
              )}
            </div>
          </motion.div>

          {/* Image Lightbox */}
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

export default CheatTipVaultModal;
