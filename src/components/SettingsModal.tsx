import React, { cloneElement, isValidElement, useEffect, useState } from 'react';
import {lowerTransparency,setLowerTransparency} from '../lib/glass'
import {WallOptions} from './WallOptions'
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bot,
  CheckCircle2,
  Copy,
  Download,
  Layers,
  Moon,
  RotateCcw,
  Sun,
  Type,
  Upload,
  Volume2,
  VolumeX,
  X,
  AlertCircle,
  Eraser,
} from 'lucide-react';
import type { AppSettings, AppState } from '../types/storage';
import { exportStateJson, importStateJson } from '../lib/storage';
import { hydrateBigState, replaceBigState, saveLocalSnapshot } from '../lib/bigState';
import { SPRING_SHEET } from '../lib/motion';
import { mergeStudyState } from '../lib/transfer';
import { android, service } from '../lib/tutor';
import { dateKey, dayMs } from '../lib/studyPlan';
import { Capacitor } from '@capacitor/core';
import { useCoach } from './Coach';

export interface SettingsModalProps {
  embedded?:'backup'|'appearance';
  isOpen: boolean;
  appState: AppState;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onImportState: (nextState: AppState) => void;
  onResetState: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,embedded,
  appState,
  onClose,
  onUpdateSettings,
  onImportState,
  onResetState,
}) => {
  const coach = useCoach();
  const accountNode =
    coach?.account && isValidElement(coach.account)
      ? cloneElement(coach.account as React.ReactElement<{ open?: boolean }>, { open: true })
      : coach?.account ?? null;
  const [lastExport,setLastExport] = useState(()=>{try{return Number(localStorage.getItem('zhidu.lastBackup')||0)}catch{return 0}});
  const [exporting,setExporting] = useState(false);
  const [opaque,changeOpaque] = useState(lowerTransparency);
  const markExport = () => {
    const now=Date.now();
    setLastExport(now);
    try{localStorage.setItem('zhidu.lastBackup',String(now))}catch{}
  };
  const [merge,setMerge] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (embedded || !isOpen || typeof window === 'undefined') {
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

  const handleExportDownload = async () => {
    try {
      // Read the full history from IndexedDB so an export never truncates it.
      const json = exportStateJson(await hydrateBigState(appState));
      const dateTag = dateKey();
      const filename = `henan-zsb-120-backup-${dateTag}.json`;

      if (android) {
        setExporting(true);
        try {
          const {saved}=await service.exportBackup({filename,data:json});
          if(saved)markExport();
          setStatusMessage({type:'success',text:saved?'存档已保存，请另存一份到手机之外。':'已取消导出，原存档未改动。'});
        } finally { setExporting(false); }
        return;
      }
      if (Capacitor.isNativePlatform()) {
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
          try {
            const file = new File([json], filename, { type: 'application/json' });
            await navigator.share({ title: '河南专升本学习存档', files: [file] });
            setStatusMessage({ type: 'success', text: '已调起系统分享导出备份文件。' });
            return;
          } catch {
            // Fall through to clipboard/paste box if share cancelled or file-share unsupported
          }
        }
        if (typeof navigator !== 'undefined' && navigator.clipboard) {
          try {
            await navigator.clipboard.writeText(json);
            setStatusMessage({
              type: 'success',
              text: '手机端已将存档 JSON 复制到剪贴板，可粘贴保存至微信收藏/备忘录。',
            });
            return;
          } catch {
            // Fall through to manual textarea when WebView clipboard rejects
          }
        }
        setPasteText(json);
        setStatusMessage({
          type: 'success',
          text: '存档已填入下方文本框，请全选复制保存。',
        });
        return;
      }

      if (typeof document !== 'undefined' && typeof URL !== 'undefined') {
        const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = filename;
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
        URL.revokeObjectURL(url);
        markExport();
      }
      setStatusMessage({
        type: 'success',
        text: '已导出 JSON 存档文件，可随时导入恢复进度。',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusMessage({
        type: 'error',
        text: `导出存档失败：${msg}`,
      });
    }
  };

  const handleCopyJson = async () => {
    try {
      const json = exportStateJson(await hydrateBigState(appState));
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        try {
          await navigator.clipboard.writeText(json);
          setStatusMessage({
            type: 'success',
            text: '存档 JSON 已复制到剪贴板。',
          });
          return;
        } catch {
          // Fall through to manual copy box when clipboard permission is unavailable
        }
      }
      setPasteText(json);
      setStatusMessage({
        type: 'success',
        text: '存档 JSON 已填充到下方文本框，可手动复制保存。',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusMessage({
        type: 'error',
        text: `复制失败：${msg}`,
      });
    }
  };

  const runImport = async (rawText: string) => {
    try {
      const parsed = importStateJson(rawText);
      const next = merge ? mergeStudyState(appState,parsed) : parsed;
      // The complete history goes to IndexedDB; localStorage keeps a small slice.
      await replaceBigState(next);
      saveLocalSnapshot(next);
      onImportState(next);
      setPasteText('');
      setStatusMessage({
        type: 'success',
        text: merge ? '已合并两台设备的记录，保留本机偏好。' : '导入成功！已恢复做题进度、错题本、生词本和偏好设置。',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusMessage({
        type: 'error',
        text: `导入失败，文件格式错误或校验无效（${msg}）。当前进度未被改动。`,
      });
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      await runImport(text);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusMessage({
        type: 'error',
        text: `读取文件失败：${msg}`,
      });
    }
  };

  const handleReset = () => {
    onResetState();
    setConfirmReset(false);
    setStatusMessage({
      type: 'success',
      text: '已重置全部本地学习进度。',
    });
  };

  const { settings } = appState;

  const body=(<div className="preferences mt-4 space-y-5">
              {embedded!=='appearance'&&accountNode && (
                <div className="space-y-2.5" data-testid="settings-account">
                  <h3 className="caption-micro font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    知渡账号 · 云备份
                  </h3>
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-1.5">
                    {accountNode}
                  </div>
                </div>
              )}

              {embedded!=='backup'&&(
              <div className="space-y-2.5">
                <h3 className="caption-micro font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  界面与训练偏好
                </h3>

                <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2.5">
                  <div className="flex items-center gap-2.5">
                    {settings.theme === 'dark' ? (
                      <Moon className="h-4 w-4 text-blue-500" />
                    ) : (
                      <Sun className="h-4 w-4 text-amber-500" />
                    )}
                    <div>
                      <div className="text-sm font-medium">外观主题</div>
                      <div className="caption-micro text-[var(--text-muted)]">
                        当前：{settings.theme === 'dark' ? '月夜' : '晨光'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        theme: settings.theme === 'dark' ? 'light' : 'dark',
                      })
                    }
                    className="pressable shrink-0 whitespace-nowrap rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-semibold"
                  >
                    切换为{settings.theme === 'dark' ? '浅色' : '深色'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <Type className="h-4 w-4 text-emerald-500" />
                    <div>
                      <div className="text-sm font-medium">考场仿真字体</div>
                      <div className="caption-micro text-[var(--text-muted)]">
                        宋体 + Times New Roman，17px 高清行距
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-label="考场仿真字体" aria-checked={settings.examFont}
                    onClick={() =>
                      onUpdateSettings({ examFont: !settings.examFont })
                    }
                    className={`pressable shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      settings.examFont
                        ? 'bg-emerald-500 text-white'
                        : 'border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {settings.examFont ? '已开启' : '已关闭'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2.5">
                  <div className="flex items-center gap-2.5">
                    {settings.muted ? (
                      <VolumeX className="h-4 w-4 text-rose-500" />
                    ) : (
                      <Volume2 className="h-4 w-4 text-blue-500" />
                    )}
                    <div>
                      <div className="text-sm font-medium">答题反馈音效</div>
                      <div className="caption-micro text-[var(--text-muted)]">
                        Web Audio 马林巴连击和弦
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-label="答题音效" aria-checked={!settings.muted}
                    onClick={() => onUpdateSettings({ muted: !settings.muted })}
                    className={`pressable shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      !settings.muted
                        ? 'bg-blue-600 text-white'
                        : 'border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {settings.muted ? '已静音' : '开启中'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <Eraser className="h-4 w-4 text-amber-500" />
                    <div>
                      <div className="text-sm font-medium">切题自动清空画板</div>
                      <div className="caption-micro text-[var(--text-muted)]">
                        切换下一题时自动重置草稿画板
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-label="自动清空草稿" aria-checked={settings.autoClearCanvas}
                    onClick={() =>
                      onUpdateSettings({
                        autoClearCanvas: !settings.autoClearCanvas,
                      })
                    }
                    className={`pressable shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      settings.autoClearCanvas
                        ? 'bg-emerald-500 text-white'
                        : 'border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {settings.autoClearCanvas ? '已开启' : '已关闭'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <Bot className="h-4 w-4 text-emerald-500" />
                    <div>
                      <div className="text-sm font-medium">学习小桌宠 · 渡渡</div>
                      <div className="caption-micro text-[var(--text-muted)]">
                        极简小刺猬伴学桌宠，陪你刷题并实时鼓励，可自由拖拽
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    data-testid="settings-toggle-deskpet"
                    aria-label="学习小桌宠"
                    aria-checked={settings.showDeskPet !== false}
                    onClick={() =>
                      onUpdateSettings({
                        showDeskPet: !(settings.showDeskPet !== false),
                      })
                    }
                    className={`pressable shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      settings.showDeskPet !== false
                        ? 'bg-emerald-500 text-white'
                        : 'border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {settings.showDeskPet !== false ? '陪伴中' : '已关闭'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <Layers className="h-4 w-4 text-blue-500" />
                    <div>
                      <div className="text-sm font-medium">降低透明度</div>
                      <div className="caption-micro text-[var(--text-muted)]">加深面板底色，减少背景干扰</div>
                    </div>
                  </div>
                  <button type="button" role="switch" className="pressable shrink-0" aria-label="降低透明度" aria-checked={opaque}
                    onClick={()=>{setLowerTransparency(!opaque);changeOpaque(!opaque)}} />
                </div>
                <WallOptions opaque={opaque}/>
              </div>

              )}
              {embedded!=='appearance'&&(
              <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
                <h3 className="caption-micro font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  存档与跨设备合并
                </h3>
                <p className="text-sm">
                  {lastExport?'上次导出于 '+dateKey(lastExport)+'。':'尚无本机导出记录。'}
                  {Date.now()-lastExport>=7*dayMs?'建议本周导出 JSON，保存在手机之外。':'换机或卸载前请再次导出。'}
                </p>
                <p className="text-xs text-[var(--text-secondary)]">包含主学习记录、错题、生词、红宝书和备考计划。老师对话、API 密钥、每周作文草稿与计算专项记录单独保存。</p>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={merge} onChange={e=>setMerge(e.target.checked)}/>
                  导入时合并本机记录
                </label>
                <p className="text-xs text-[var(--text-secondary)]">
                  {merge?'同题采用最近作答，合并双方笔记和答题记录，经验取较高值。':'默认导入会替换本机数据。跨设备使用时，请先分别导出备份，再勾选合并并导入另一台的存档。'}
                </p>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleExportDownload} disabled={exporting}
                    className="pressable inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold text-white"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {exporting?'正在导出…':'导出存档 (.json)'}
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyJson}
                    className="pressable inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2 text-xs font-semibold"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    复制存档 JSON
                  </button>

                  <label className="pressable inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2 text-xs font-semibold hover:border-[var(--border-strong)]">
                    <Upload className="h-3.5 w-3.5" />
                    <span>导入存档文件</span>
                    <input
                      type="file"
                      accept=".json,application/json"
                      aria-label="导入存档文件"
                      onChange={handleFileChange}
                      className="sr-only"
                    />
                  </label>
                </div>

                <div className="space-y-2">
                  <textarea
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    rows={3}
                    placeholder="也可在此粘贴备份 JSON 文本后点击「从文本导入」..."
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-2.5 text-xs focus:border-[var(--accent-primary)] focus:outline-none"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={pasteText.trim().length === 0}
                      onClick={() => { void runImport(pasteText); }}
                      className="pressable rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-semibold disabled:opacity-45"
                    >
                      从文本导入
                    </button>

                    {!confirmReset ? (
                      <button
                        type="button"
                        onClick={() => setConfirmReset(true)}
                        className="pressable inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-500/10 dark:text-rose-400"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        重置全部进度
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-rose-600 dark:text-rose-400">
                          确认清除？
                        </span>
                        <button
                          type="button"
                          onClick={handleReset}
                          className="pressable rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white"
                        >
                          确认重置
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmReset(false)}
                          className="pressable rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs"
                        >
                          取消
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {statusMessage && (
                  <div
                    role="alert"
                    className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                      statusMessage.type === 'success'
                        ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {statusMessage.type === 'success' ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    ) : (
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    )}
                    <span>{statusMessage.text}</span>
                  </div>
                )}
              </div>)}
            </div>)
  if(embedded)return body
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="settings-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 p-0 backdrop-blur-[6px] sm:items-center sm:p-4"
        >
          <motion.div
            key="settings-dialog"
            data-testid="settings-modal"
            role={isOpen ? 'dialog' : undefined}
            aria-modal={isOpen ? 'true' : undefined}
            aria-label="设置与存档"
            initial={{ opacity: 0, y: 36, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 28, scale: 0.98 }}
            transition={SPRING_SHEET}
            onClick={(e) => e.stopPropagation()}
            className="glass-sheet relative max-h-[88dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-[28px] px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:max-h-[86dvh] sm:rounded-[24px] sm:p-6"
          >
            <div
              aria-hidden="true"
              className="mx-auto mb-3 h-1 w-10 shrink-0 rounded-full bg-black/15 dark:bg-white/20 sm:hidden"
            />
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3.5">
              <div>
                <h2 className="display-heading text-lg font-bold">设置与存档</h2>
                <p className="caption-micro mt-0.5 text-[var(--text-muted)]">
                  进度保存在当前设备，可通过存档在设备间转移。
                </p>
              </div>
              <button
                type="button"
                aria-label="关闭设置弹窗"
                onClick={onClose}
                className="pressable rounded-full p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {body}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default SettingsModal;
