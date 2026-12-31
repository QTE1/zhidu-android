import React from 'react';
import { STORAGE_KEY } from '../types/storage';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): State {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : String(error),
    };
  }

  componentDidCatch(error: unknown) {
    console.error('[ErrorBoundary]', error);
  }

  private handleCopyBackup = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || '';
      if (raw && navigator.clipboard) {
        void navigator.clipboard.writeText(raw);
      }
    } catch {
      // Ignore storage/clipboard errors during crash recovery
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        className="flex min-h-dvh flex-col items-center justify-center bg-[var(--bg-app)] p-6 text-center text-[var(--text-primary)]"
      >
        <div className="w-full max-w-md space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-sm">
          <h1 className="text-lg font-bold">页面遇到意外错误</h1>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            学习记录保存在本地，不会因本次异常丢失。你可以刷新页面重试，或先复制本地存档备用。
          </p>
          {this.state.message && (
            <pre className="max-h-24 overflow-auto rounded-xl bg-[var(--bg-subtle)] p-2.5 text-left text-[11px] text-[var(--text-muted)]">
              {this.state.message}
            </pre>
          )}
          <div className="flex flex-wrap justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-white"
            >
              重新加载
            </button>
            <button
              type="button"
              onClick={this.handleCopyBackup}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-2 text-xs font-semibold"
            >
              复制本地存档
            </button>
          </div>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
