import {questionSource} from '../../lib/questionSource'
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BookA,
  Check,
  Eye,
  Pencil,
  Plus,
  RotateCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { VocabEntry } from '../../types/storage';
import { SPRING_SHEET } from '../../lib/motion';
import { parseWordpackImport } from '../../lib/wordpackImport';

export interface VocabBookModalProps {
  isOpen: boolean;
  vocabBook: VocabEntry[];
  onClose: () => void;
  onAddVocab: (
    entry: Omit<VocabEntry, 'id' | 'addedAt' | 'reviewCount' | 'mastered'>
  ) => void;
  onReviewVocab: (id: string, known: boolean) => void;
  onToggleMastered: (id: string) => void;
  onUpdateVocab?: (
    id: string,
    patch: { meaning: string; exampleSentence: string }
  ) => void;
  onDeleteVocab: (id: string) => void;
}

export const VocabBookModal: React.FC<VocabBookModalProps> = ({
  isOpen,
  vocabBook,
  onClose,
  onAddVocab,
  onReviewVocab,
  onToggleMastered,
  onUpdateVocab,
  onDeleteVocab,
}) => {
  const [activeTab, setActiveTab] = useState<'list' | 'quiz'>('list');
  const [filterMode, setFilterMode] = useState<'all' | 'unmastered' | 'mastered'>(() =>
    vocabBook.some((v) => !v.mastered) ? 'unmastered' : 'all'
  );
  const [query, setQuery] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newWord, setNewWord] = useState('');
  const [newMeaning, setNewMeaning] = useState('');
  const [newSentence, setNewSentence] = useState('');

  const [quizIndex, setQuizIndex] = useState(0);
  const [meaningRevealed, setMeaningRevealed] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editMeaning, setEditMeaning] = useState('');
  const [editSentence, setEditSentence] = useState('');
  const [importNotice, setImportNotice] = useState('');
  const importInputRef = useRef<HTMLInputElement>(null);

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseWordpackImport(text);
      const existing = new Set(vocabBook.map((v) => v.word.trim().toLowerCase()));
      let added = 0;
      for (const item of parsed) {
        const key = item.word.trim().toLowerCase();
        if (existing.has(key)) continue;
        existing.add(key);
        onAddVocab(item);
        added++;
      }
      const skipped = parsed.length - added;
      setImportNotice(
        added
          ? `已导入 ${added} 个新词，跳过 ${skipped} 个已有词（旧记录未覆盖）。`
          : `没有新词要导入，${skipped} 个已有词均保留原记录。`
      );
    } catch (err) {
      setImportNotice(err instanceof Error ? err.message : '导入失败，请确认是拆包练词导出的 JSON。');
    }
  };

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') {
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const filteredWords = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...vocabBook]
      .sort((a, b) => b.addedAt - a.addedAt)
      .filter((item) => {
        if (filterMode === 'unmastered' && item.mastered) return false;
        if (filterMode === 'mastered' && !item.mastered) return false;
        if (!q) return true;
        return (
          item.word.toLowerCase().includes(q) ||
          item.meaning.toLowerCase().includes(q) ||
          item.exampleSentence.toLowerCase().includes(q)
        );
      });
  }, [vocabBook, filterMode, query]);

  const quizDeck = useMemo(() => {
    const unmastered = vocabBook.filter((v) => !v.mastered);
    return unmastered.length > 0 ? unmastered : vocabBook;
  }, [vocabBook]);

  const safeQuizIdx =
    quizDeck.length > 0 ? quizIndex % quizDeck.length : 0;
  const currentCard = quizDeck[safeQuizIdx];

  const handleManualAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const word = newWord.trim();
    if (!word) return;
    onAddVocab({
      word,
      meaning: newMeaning.trim() || '待补充词义',
      exampleSentence: newSentence.trim() || '手动添加至个人生词本',
      sourceQuestionId: 'manual',
      year: 2026,
    });
    setNewWord('');
    setNewMeaning('');
    setNewSentence('');
    setShowAddForm(false);
  };

  const handleQuizAnswer = (known: boolean) => {
    if (!currentCard) return;
    const willRemoveFromDeck =
      known && !currentCard.mastered && quizDeck.length > 1;
    onReviewVocab(currentCard.id, known);
    setMeaningRevealed(false);
    if (willRemoveFromDeck) {
      // Removing currentCard shifts the next unmastered card into safeQuizIdx
      const nextLen = quizDeck.length - 1;
      setQuizIndex(safeQuizIdx >= nextLen ? 0 : safeQuizIdx);
    } else {
      setQuizIndex((prev) => prev + 1);
    }
  };

  const handleStartEdit = (entry: VocabEntry) => {
    setEditingId(entry.id);
    setEditMeaning(entry.meaning);
    setEditSentence(entry.exampleSentence);
  };

  const handleSaveEdit = (e: React.FormEvent, id: string) => {
    e.preventDefault();
    onUpdateVocab?.(id, {
      meaning: editMeaning.trim() || '待补充词义',
      exampleSentence: editSentence.trim(),
    });
    setEditingId(null);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="vocab-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 p-0 backdrop-blur-[6px] sm:items-center sm:p-4"
        >
          <motion.div
            key="vocab-dialog"
            data-testid="vocab-book-modal"
            role={isOpen ? 'dialog' : undefined}
            aria-modal={isOpen ? 'true' : undefined}
            aria-label="个人生词本"
            initial={{ opacity: 0, y: 36, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 28, scale: 0.98 }}
            transition={SPRING_SHEET}
            onClick={(e) => e.stopPropagation()}
            className="glass-sheet flex max-h-[88dvh] w-full max-w-2xl flex-col rounded-t-[28px] px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:max-h-[86dvh] sm:rounded-[24px] sm:p-6"
          >
            <div
              aria-hidden="true"
              className="mx-auto mb-3 h-1 w-10 shrink-0 rounded-full bg-black/15 dark:bg-white/20 sm:hidden"
            />
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
                  <BookA className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="display-heading text-lg font-bold">个人高频生词本</h2>
                  <p className="caption-micro text-[var(--text-muted)] tabular-nums">
                    共收录 {vocabBook.length} 个单词 · 已掌握{' '}
                    {vocabBook.filter((v) => v.mastered).length} 个
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  ref={importInputRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={handleImportJson}
                  aria-label="导入拆包收藏 JSON"
                />
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className="pressable inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs font-semibold"
                >
                  <Upload className="h-3.5 w-3.5" />
                  导入 JSON
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddForm((v) => !v)}
                  className="pressable inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs font-semibold"
                >
                  <Plus className="h-3.5 w-3.5" />
                  添加生词
                </button>
                <button
                  type="button"
                  aria-label="关闭生词本"
                  onClick={onClose}
                  className="pressable rounded-full p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Tab Switcher */}
            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('list');
                    setMeaningRevealed(false);
                  }}
                  className={`pressable rounded-lg px-3 py-1 text-xs font-semibold ${
                    activeTab === 'list'
                      ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  生词列表
                </button>
                <button
                  type="button"
                  disabled={vocabBook.length === 0}
                  onClick={() => {
                    setActiveTab('quiz');
                    setQuizIndex(0);
                    setMeaningRevealed(false);
                  }}
                  className={`pressable rounded-lg px-3 py-1 text-xs font-semibold disabled:opacity-45 ${
                    activeTab === 'quiz'
                      ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  抽查背诵
                </button>
              </div>

              {activeTab === 'list' && vocabBook.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1">
                    {(
                      [
                        ['all', '全部'],
                        ['unmastered', '未掌握'],
                        ['mastered', '已掌握'],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setFilterMode(key)}
                        className={`pressable rounded-lg px-2 py-0.5 text-xs font-medium ${
                          filterMode === key
                            ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                    <input
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="搜索单词..."
                      className="w-36 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] py-1 pl-8 pr-2.5 text-xs focus:border-[var(--accent-primary)] focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Optional Add Form */}
            {showAddForm && (
              <form
                onSubmit={handleManualAdd}
                className="mt-3 space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3"
              >
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    value={newWord}
                    onChange={(e) => setNewWord(e.target.value)}
                    placeholder="英文单词（如 sustainable）"
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-xs focus:border-[var(--accent-primary)] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={newMeaning}
                    onChange={(e) => setNewMeaning(e.target.value)}
                    placeholder="中文释义（如 adj. 可持续的）"
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-xs focus:border-[var(--accent-primary)] focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newSentence}
                    onChange={(e) => setNewSentence(e.target.value)}
                    placeholder="真题例句（选填）"
                    className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-xs focus:border-[var(--accent-primary)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="pressable rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    保存单词
                  </button>
                </div>
              </form>
            )}

            {/* Main Content */}
            {importNotice && (
              <p role="status" className="mt-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                {importNotice}
              </p>
            )}
            <div className="mt-4 flex-1 overflow-y-auto pr-1">
              {vocabBook.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[var(--border-strong)] p-8 text-center">
                  <p className="text-sm font-medium text-[var(--text-secondary)]">
                    暂无生词记录
                  </p>
                  <p className="caption-micro mt-1 text-[var(--text-muted)]">
                    在英语阅读、判断或完形短文中双击/划选任意单词，即可自动抓取真题例句收入生词本。
                  </p>
                </div>
              ) : activeTab === 'quiz' && currentCard ? (
                <div className="flex flex-col items-center justify-center space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-6 text-center">
                  <div className="caption-micro flex w-full items-center justify-between text-[var(--text-muted)] tabular-nums">
                    <span>
                      抽查卡片 {safeQuizIdx + 1} / {quizDeck.length}
                    </span>
                    <span>已复习 {currentCard.reviewCount} 次</span>
                  </div>

                  <div className="py-4">
                    <div className="display-heading text-3xl font-bold tracking-tight">
                      {currentCard.word}
                    </div>
                    <p className="mt-3 max-w-md text-xs sm:text-sm leading-relaxed text-[var(--text-secondary)]">
                      {currentCard.exampleSentence}
                    </p>
                  </div>

                  {!meaningRevealed ? (
                    <button
                      type="button"
                      onClick={() => setMeaningRevealed(true)}
                      className="pressable inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-5 py-2.5 text-xs font-semibold text-white"
                    >
                      <Eye className="h-4 w-4" />
                      查看释义
                    </button>
                  ) : (
                    <div className="w-full space-y-4">
                      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 text-sm font-medium text-[var(--text-primary)]">
                        {currentCard.meaning}
                      </div>

                      <div className="flex items-center justify-center gap-3">
                        <button
                          type="button"
                          onClick={() => handleQuizAnswer(false)}
                          className="pressable inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300"
                        >
                          <RotateCw className="h-3.5 w-3.5" />
                          不认识
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuizAnswer(true)}
                          className="pressable inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white"
                        >
                          <Check className="h-3.5 w-3.5" />
                          认识
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : filteredWords.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[var(--border-strong)] p-6 text-center text-xs text-[var(--text-muted)]">
                  未匹配到相关词汇
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredWords.map((entry) => (
                    <div
                      key={entry.id}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-wrap items-baseline gap-2">
                          <span className="text-base font-bold text-[var(--text-primary)]">
                            {entry.word}
                          </span>
                          <span className="text-xs font-medium text-[var(--text-secondary)]">
                            {entry.meaning}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span className="caption-micro tabular-nums text-[var(--text-muted)]">
                            {questionSource(entry,true)} · 复习{entry.reviewCount}次
                          </span>
                          <button
                            type="button"
                            onClick={() => onToggleMastered(entry.id)}
                            className={`pressable rounded-lg px-2 py-1 text-xs font-medium ${
                              entry.mastered
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border border-[var(--border-subtle)]'
                            }`}
                          >
                            {entry.mastered ? '已掌握' : '待巩固'}
                          </button>
                          {onUpdateVocab && (
                            <button
                              type="button"
                              aria-label={`编辑单词 ${entry.word}`}
                              onClick={() =>
                                editingId === entry.id
                                  ? setEditingId(null)
                                  : handleStartEdit(entry)
                              }
                              className="pressable rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={`删除单词 ${entry.word}`}
                            onClick={() => onDeleteVocab(entry.id)}
                            className="pressable rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {editingId === entry.id ? (
                        <form
                          onSubmit={(e) => handleSaveEdit(e, entry.id)}
                          className="mt-2.5 space-y-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5"
                        >
                          <input
                            type="text"
                            value={editMeaning}
                            onChange={(e) => setEditMeaning(e.target.value)}
                            placeholder="中文释义"
                            aria-label="编辑中文释义"
                            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs focus:border-[var(--accent-primary)] focus:outline-none"
                          />
                          <input
                            type="text"
                            value={editSentence}
                            onChange={(e) => setEditSentence(e.target.value)}
                            placeholder="真题例句（选填）"
                            aria-label="编辑例句"
                            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs focus:border-[var(--accent-primary)] focus:outline-none"
                          />
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="pressable rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs"
                            >
                              取消
                            </button>
                            <button
                              type="submit"
                              className="pressable rounded-lg bg-[var(--accent-primary)] px-3 py-1 text-xs font-semibold text-white"
                            >
                              保存修改
                            </button>
                          </div>
                        </form>
                      ) : (
                        entry.exampleSentence && (
                          <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                            例句：{entry.exampleSentence}
                          </p>
                        )
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default VocabBookModal;
