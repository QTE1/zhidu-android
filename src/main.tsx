import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'katex/dist/katex.min.css';
import './index.css';
import './harbor.css';
import './study.css';
import App from './App';
import './mobile.css';
import './navigation.css';
import './glass.css';
import './photoGlass.css';
import './unified.css';
import './studySurfaces.css';
import { installGlass } from './lib/glass';
import { ErrorBoundary } from './components/ErrorBoundary';
import { loadAppState } from './lib/storage';
import { recoverInterruptedSwitch, switchInProgress } from './lib/accountSpace';

// A crash between replacing the local slice and replacing the active slot
// leaves data from two accounts in memory. Never mount App (and therefore
// hydrateBigState or the dialogue store) until that journal is resolved.
if (switchInProgress()) {
  void recoverInterruptedSwitch().then(() => window.location.reload()).catch(() => {
    const root = document.getElementById('root')!;
    root.textContent = '上次切换账号未完成。已暂停打开学习记录和同步，原备份仍在本机。请检查存储空间后重试。';
    const retry = document.createElement('button');
    retry.textContent = '重新读取本机备份';
    retry.onclick = () => window.location.reload();
    root.append(retry);
  });
} else {
  installGlass()
  const initialTheme = loadAppState().settings.theme;
  document.documentElement.setAttribute('data-theme', initialTheme);
  document.documentElement.classList.toggle('dark', initialTheme === 'dark');

  // Pre-warm KaTeX math fonts so symbols like \neq (U+E020) render immediately on first drawer open
  if (document.fonts && typeof document.fonts.load === 'function') {
    void Promise.allSettled([
      document.fonts.load('400 1em KaTeX_Main'),
      document.fonts.load('italic 400 1em KaTeX_Math'),
      document.fonts.load('400 1em KaTeX_Size1'),
    ]);
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>
  );
}
