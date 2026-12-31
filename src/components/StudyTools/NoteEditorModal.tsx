import {SheetSelect} from "../Sheets"
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ImagePlus, Link2, Loader2, Pin, Sparkles, Trash2, X } from 'lucide-react';
import type { Subject } from '../../types/question';
import type { CustomStudyNote } from '../../types/storage';
import { ENG_CHEATSHEETS, MATH_CHEATSHEETS } from '../../data/cheatsheets';
import { SPRING_SHEET } from '../../lib/motion';
import { compressNoteImage, extractCleanUrl } from '../../lib/noteExport';
import { readPrefs } from '../../lib/coach';
import { polishStudyNote } from '../../lib/tutor';
import { bareFormula } from '../../lib/latex';
import { MathText } from '../MathText';

export interface NoteEditorModalProps {
  isOpen: boolean;
  defaultSubject: Subject;
  editingNote?: CustomStudyNote | null;
  onSave: (draft: Omit<CustomStudyNote, 'id' | 'createdAt' | 'updatedAt'>, existingId?: string) => void;
  onClose: () => void;
}

const QUICK_MATH_SNIPPETS: readonly { label: string; insert: string; cursorBack?: number }[] = [
  { label: '分数', insert: '\\frac{}{}', cursorBack: 3 },
  { label: '次方', insert: '^{}', cursorBack: 1 },
  { label: '下标', insert: '_{}', cursorBack: 1 },
  { label: '根号', insert: '\\sqrt{}', cursorBack: 1 },
  { label: '极限', insert: '\\lim_{x\\to 0}', cursorBack: 0 },
  { label: '积分', insert: '\\int ', cursorBack: 0 },
  { label: 'e^(1/x)', insert: 'e^{\\frac{1}{x}}', cursorBack: 0 },
  { label: '∞', insert: '\\infty', cursorBack: 0 },
  { label: '≠', insert: '\\neq ', cursorBack: 0 },
  { label: 'π', insert: '\\pi', cursorBack: 0 },
  { label: '换行', insert: ' \\\\\n', cursorBack: 0 },
];

export const NoteEditorModal: React.FC<NoteEditorModalProps> = ({
  isOpen,
  defaultSubject,
  editingNote,
  onSave,
  onClose,
}) => {
  const [subject, setSubject] = useState<Subject>(defaultSubject);
  const [moduleId, setModuleId] = useState<string>('');
  const [title, setTitle] = useState('');
  const [latex, setLatex] = useState('');
  const [mnemonic, setMnemonic] = useState('');
  const [note, setNote] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [pinned, setPinned] = useState(true);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [isPolishing, setIsPolishing] = useState(false);

  const latexRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const moduleOptions = useMemo(() => {
    const sheets = subject === 'math' ? MATH_CHEATSHEETS : ENG_CHEATSHEETS;
    return sheets.map((s) => ({ id: s.moduleId, label: s.shortName, fullName: s.moduleName }));
  }, [subject]);

  useEffect(() => {
    if (!isOpen) {
      abortRef.current?.abort();
      setIsPolishing(false);
      return;
    }
    setStatusMsg(null);
    if (editingNote) {
      setSubject(editingNote.subject);
      setModuleId(editingNote.moduleId);
      setTitle(editingNote.title);
      setLatex(editingNote.latex ?? '');
      setMnemonic(editingNote.mnemonic ?? '');
      setNote(editingNote.note);
      setImageDataUrl(editingNote.imageDataUrl ?? '');
      setSourceUrl(editingNote.sourceUrl ?? '');
      setPinned(editingNote.pinned);
    } else {
      setSubject(defaultSubject);
      setModuleId(defaultSubject === 'math' ? 'math_jiang_tricks' : 'eng_error');
      setTitle('');
      setLatex('');
      setMnemonic('');
      setNote('');
      setImageDataUrl('');
      setSourceUrl('');
      setPinned(true);
    }
  }, [isOpen, editingNote, defaultSubject]);

  useEffect(() => {
    if (!moduleOptions.some((m) => m.id === moduleId) && moduleOptions[0]) {
      setModuleId(moduleOptions[0].id);
    }
  }, [moduleOptions, moduleId]);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const handleInsertSnippet = (insert: string, cursorBack = 0) => {
    const el = latexRef.current;
    if (!el) {
      setLatex((prev) => prev + insert);
      return;
    }
    const start = el.selectionStart ?? latex.length;
    const end = el.selectionEnd ?? latex.length;
    const next = latex.slice(0, start) + insert + latex.slice(end);
    setLatex(next);
    window.requestAnimationFrame(() => {
      el.focus();
      const pos = start + insert.length - cursorBack;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleImageFile = async (file: File | undefined) => {
    if (!file) return;
    setStatusMsg(null);
    try {
      const compressed = await compressNoteImage(file);
      setImageDataUrl(compressed);
      const kb = Math.round((compressed.length * 0.75) / 1024);
      setStatusMsg(`配图已轻量化压缩（约 ${kb} KB），支持离线查看与备份`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : '读取图片失败，请换一张重试');
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const imgItem = items.find((it) => it.type.startsWith('image/'));
    if (imgItem) {
      const file = imgItem.getAsFile();
      if (file) {
        e.preventDefault();
        void handleImageFile(file);
      }
    }
  };

  const handleSourceUrlChange = (raw: string) => {
    // Auto-extract clean https:// URL if user pastes full Douyin/Bilibili share text
    if (raw.includes('http') && raw.length > 60 && /\s/.test(raw)) {
      const cleaned = extractCleanUrl(raw);
      if (cleaned) {
        setSourceUrl(cleaned);
        setStatusMsg('已自动从分享文案中提取干净的视频链接');
        return;
      }
    }
    setSourceUrl(raw);
  };

  const handleAiPolish = async () => {
    if (isPolishing) {
      abortRef.current?.abort();
      setIsPolishing(false);
      return;
    }
    const prefs = readPrefs();
    if (!prefs.api || !prefs.model) {
      setStatusMsg('尚未配置 AI 模型：请先在首页「备考设置」填写 API 与模型，也可以直接手动保存。');
      return;
    }
    if (!title.trim() && !latex.trim() && !mnemonic.trim() && !note.trim() && !imageDataUrl) {
      setStatusMsg('先输入一点草稿大白话，或上传一张板书/视频截图，再点 AI 一键整理。');
      return;
    }
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setIsPolishing(true);
    setStatusMsg('正在用 AI 规范公式排版并提炼口诀…');
    try {
      const res = await polishStudyNote(
        prefs,
        {
          subject,
          title: title.trim(),
          latex: latex.trim(),
          mnemonic: mnemonic.trim(),
          note: note.trim(),
          imageDataUrl: imageDataUrl || undefined,
        },
        ctrl.signal
      );
      if (res.title) setTitle(res.title);
      if (res.latex !== undefined && subject === 'math') setLatex(res.latex);
      if (res.mnemonic) setMnemonic(res.mnemonic);
      if (res.note) setNote(res.note);
      setStatusMsg('AI 已完成规范排版，核对后点击保存即可。');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'AI 整理失败，可继续手动编辑保存。');
    } finally {
      setIsPolishing(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedTitle = title.trim();
    if (!cleanedTitle) {
      setStatusMsg('请填写卡片标题（如：洛必达前先等价）');
      return;
    }
    const mod = moduleOptions.find((m) => m.id === moduleId) ?? moduleOptions[0];
    const cleanedUrl = sourceUrl.trim() ? extractCleanUrl(sourceUrl) || sourceUrl.trim() : '';

    onSave(
      {
        subject,
        moduleId: mod?.id ?? (subject === 'math' ? 'math_limit' : 'eng_error'),
        moduleName: mod?.label ?? (subject === 'math' ? '高等数学' : '公共英语'),
        title: cleanedTitle,
        latex: subject === 'math' && latex.trim() ? bareFormula(latex) : undefined,
        mnemonic: mnemonic.trim() || undefined,
        note: note.trim(),
        imageDataUrl: imageDataUrl || undefined,
        sourceUrl: cleanedUrl || undefined,
        pinned,
      },
      editingNote?.id
    );
    onClose();
  };

  const isMath = subject === 'math';
  const imageKb = imageDataUrl ? Math.round((imageDataUrl.length * 0.75) / 1024) : 0;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="note-editor-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-[105] flex items-end justify-center bg-black/35 p-0 backdrop-blur-[4px] sm:items-center sm:p-4"
        >
          <motion.div
            key="note-editor-sheet"
            data-testid="note-editor-modal"
            role="dialog"
            aria-modal="true"
            aria-label={editingNote ? '编辑我的笔记卡片' : '新建我的大招/口诀卡片'}
            initial={{ opacity: 0, y: 28, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.985 }}
            transition={SPRING_SHEET}
            onClick={(e) => e.stopPropagation()}
            onPaste={handlePaste}
            className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-[26px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] pb-[env(safe-area-inset-bottom,0px)] shadow-2xl sm:max-h-[88dvh] sm:rounded-[24px]"
          >
            <div
              aria-hidden="true"
              className="mx-auto mt-2.5 mb-1 h-1 w-9 shrink-0 rounded-full bg-[var(--border-strong)] sm:hidden"
            />

            <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3.5">
              <h2 className="text-[16px] font-semibold tracking-[-0.015em]">
                {editingNote ? '编辑个人笔记卡片' : '新建大招 / 口诀卡片'}
              </h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleAiPolish}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--tint)]"
                >
                  {isPolishing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  )}
                  {isPolishing ? '停止整理' : 'AI 一键排版'}
                </button>
                <button
                  type="button"
                  aria-label="关闭笔记编辑器"
                  onClick={onClose}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </header>

            <form
              onSubmit={handleSubmit}
              className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4"
            >
              {/* Subject + Module + Pin */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-full bg-[var(--bg-subtle)] p-0.5">
                  {(['math', 'eng'] as const).map((sub) => (
                    <button
                      key={sub}
                      type="button"
                      onClick={() => setSubject(sub)}
                      className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                        subject === sub
                          ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-2xs'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {sub === 'math' ? '高等数学' : '公共英语'}
                    </button>
                  ))}
                </div>

                <SheetSelect
                  aria-label="归属章节"
                  value={moduleId}
                  onChange={(e) => setModuleId(e.target.value)}
                  className="rounded-full bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] focus:outline-none"
                >
                  {moduleOptions.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </SheetSelect>

                <button
                  type="button"
                  onClick={() => setPinned((p) => !p)}
                  aria-pressed={pinned}
                  className={`ml-auto inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                    pinned
                      ? 'bg-[var(--ink)] text-[var(--bg-app)]'
                      : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  <Pin className="h-3 w-3" />
                  {pinned ? '已置顶' : '置顶'}
                </button>
              </div>

              {/* Title */}
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">
                  卡片标题（支持 $...$ 数学符号）
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    isMath
                      ? '例如：极限 $1^\\infty$ 必杀套路 / 某视频积分技巧'
                      : '例如：短文改错无被动五金刚'
                  }
                  className="w-full rounded-2xl bg-[var(--bg-subtle)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--border-strong)]"
                />
              </div>

              {/* Math Quick Formula Toolbar + Live Preview */}
              {isMath && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="text-xs font-medium text-[var(--text-muted)]">
                      核心公式（选填 · 点下方快捷按钮一键插入）
                    </label>
                  </div>
                  <div className="no-scrollbar mb-2 flex flex-nowrap gap-1.5 overflow-x-auto pb-0.5">
                    {QUICK_MATH_SNIPPETS.map((s) => (
                      <button
                        key={s.label}
                        type="button"
                        onClick={() => handleInsertSnippet(s.insert, s.cursorBack)}
                        className="shrink-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                  <textarea
                    ref={latexRef}
                    rows={2}
                    value={latex}
                    onChange={(e) => setLatex(e.target.value)}
                    placeholder="例如：\lim_{x\to 0} \frac{\sin x}{x} = 1"
                    className="w-full rounded-2xl bg-[var(--bg-subtle)] px-3.5 py-2.5 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--border-strong)]"
                  />
                  {latex.trim() && (
                    <div className="mt-2 overflow-x-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2.5 text-[13px]">
                      <div className="mb-1 text-[11px] text-[var(--text-muted)]">实时预览</div>
                      <MathText text={`$$${bareFormula(latex)}$$`} isMath={true} as="div" />
                    </div>
                  )}
                </div>
              )}

              {/* Mnemonic */}
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">
                  一句话巧记口诀（选填）
                </label>
                <input
                  type="text"
                  value={mnemonic}
                  onChange={(e) => setMnemonic(e.target.value)}
                  placeholder="例如：底减 1，乘指数，戴上 e 帽秒出数"
                  className="w-full rounded-2xl bg-[var(--bg-subtle)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--border-strong)]"
                />
              </div>

              {/* Detailed Note */}
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">
                  详细笔记 / 防坑备注
                </label>
                <textarea
                  rows={3}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="写下适用题型、易错坑或例题关键步骤（直接粘贴截图也会自动附上）"
                  className="w-full rounded-2xl bg-[var(--bg-subtle)] px-3.5 py-2.5 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--border-strong)]"
                />
              </div>

              {/* Screenshot / Board Photo Attachment */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--text-muted)]">
                    板书 / 视频截图配图（支持选图或直接 Ctrl+V 粘贴）
                  </span>
                  {imageDataUrl && (
                    <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                      约 {imageKb} KB
                    </span>
                  )}
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    void handleImageFile(f);
                  }}
                />

                {imageDataUrl ? (
                  <div className="relative overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-2">
                    <img
                      src={imageDataUrl}
                      alt="笔记配图预览"
                      className="mx-auto max-h-48 rounded-xl object-contain"
                    />
                    <div className="mt-2 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="rounded-full bg-[var(--bg-card)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)]"
                      >
                        换一张
                      </button>
                      <button
                        type="button"
                        onClick={() => setImageDataUrl('')}
                        className="inline-flex items-center gap-1 rounded-full bg-rose-600/10 px-3 py-1 text-xs font-medium text-rose-700 dark:text-rose-300"
                      >
                        <Trash2 className="h-3 w-3" />
                        移除配图
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)]/50 py-3.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                  >
                    <ImagePlus className="h-4 w-4" />
                    上传板书照片 / 抖音视频截图（自动压缩，离线可用）
                  </button>
                )}
              </div>

              {/* Source Video / Reference Link */}
              <div>
                <label className="mb-1.5 flex items-center gap-1 text-xs font-medium text-[var(--text-muted)]">
                  <Link2 className="h-3.5 w-3.5" />
                  原视频 / 参考链接（选填，可直接贴整段抖音分享文案）
                </label>
                <input
                  type="text"
                  value={sourceUrl}
                  onChange={(e) => handleSourceUrlChange(e.target.value)}
                  placeholder="https://v.douyin.com/... 或 B站链接"
                  className="w-full rounded-2xl bg-[var(--bg-subtle)] px-3.5 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--border-strong)]"
                />
              </div>

              {statusMsg && (
                <div className="rounded-xl bg-[var(--bg-subtle)] px-3.5 py-2 text-xs text-[var(--text-secondary)]">
                  {statusMsg}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-full px-4 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                >
                  取消
                </button>
                <button
                  type="submit"
                  data-testid="save-custom-note-btn"
                  className="rounded-full bg-[var(--ink)] px-5 py-2 text-xs font-semibold text-[var(--bg-app)] transition-opacity hover:opacity-90"
                >
                  {editingNote ? '保存修改' : '保存到我的红宝书'}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default NoteEditorModal;
