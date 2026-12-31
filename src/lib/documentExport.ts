import { android, service } from './tutor';
import { triggerTextDownload } from './noteExport';

export interface SaveDocumentResult {
  ok: boolean;
  saved: boolean;
  message: string;
}

/** Save text/HTML/Markdown through the native SAF picker on Android (never relies on WebView <a download>). */
export async function saveTextDocument(opts: {
  filename: string;
  content: string;
  mime?: string;
}): Promise<SaveDocumentResult> {
  if (android && typeof service.exportBackup === 'function') {
    try {
      const res = await service.exportBackup({ filename: opts.filename, data: opts.content, mime: opts.mime });
      if (res && res.saved) {
        return { ok: true, saved: true, message: '已保存到你选择的位置（可在文件管理或 WPS 中打开）' };
      }
      return { ok: false, saved: false, message: '已取消保存，未生成文件' };
    } catch (e) {
      return {
        ok: false,
        saved: false,
        message: '保存失败：' + (e instanceof Error ? e.message : String(e)),
      };
    }
  }
  try {
    triggerTextDownload(opts.filename, opts.content, opts.mime || 'text/plain;charset=utf-8');
    return { ok: true, saved: true, message: '已开始下载：' + opts.filename };
  } catch (e) {
    return { ok: false, saved: false, message: '下载失败：' + (e instanceof Error ? e.message : String(e)) };
  }
}

export interface PrintDocumentResult {
  ok: boolean;
  mode: 'print' | 'file' | 'cancelled' | 'failed';
  message: string;
}

/** Open Android system print dialog (supports Save as PDF), with safe fallback to saving an HTML file. */
export async function printHtmlDocument(opts: {
  title: string;
  filename: string;
  html: string;
}): Promise<PrintDocumentResult> {
  if (android) {
    const printFn = service.printHtml;
    if (typeof printFn === 'function') {
      try {
        const res = await printFn({ title: opts.title, html: opts.html });
        if (res && res.started) {
          return {
            ok: true,
            mode: 'print',
            message: '已打开系统打印面板：可直接打印，或在打印机下拉框选「另存为 PDF」保存到手机',
          };
        }
      } catch {
        // Fall through to native file export below.
      }
    }
    const saved = await saveTextDocument({
      filename: opts.filename.endsWith('.html') ? opts.filename : `${opts.filename}.html`,
      content: opts.html,
      mime: 'text/html',
    });
    if (saved.saved) {
      return {
        ok: true,
        mode: 'file',
        message: '当前设备未拉起系统打印面板，已保存打印版 HTML 文件到所选位置（用浏览器或 WPS 打开即可打印/另存为 PDF）',
      };
    }
    return { ok: saved.ok, mode: saved.saved ? 'file' : 'cancelled', message: saved.message };
  }

  try {
    const win = window.open('', '_blank');
    if (win) {
      win.document.open();
      win.document.write(opts.html);
      win.document.close();
      return { ok: true, mode: 'print', message: '已在新标签页打开打印版，可在打印窗口另存为 PDF' };
    }
  } catch {
    // ignore and fallback to file download
  }
  const saved = await saveTextDocument({
    filename: opts.filename.endsWith('.html') ? opts.filename : `${opts.filename}.html`,
    content: opts.html,
    mime: 'text/html;charset=utf-8',
  });
  return {
    ok: saved.ok,
    mode: saved.saved ? 'file' : 'cancelled',
    message: saved.saved ? '已下载独立打印版 HTML 文件，用浏览器打开即可打印或存 PDF' : saved.message,
  };
}
