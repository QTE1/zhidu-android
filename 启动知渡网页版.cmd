@echo off
setlocal
cd /d "%~dp0"
node.exe --version >nul 2>nul || (echo Node.js is required. & pause & exit /b 1)
node -e "fetch('http://127.0.0.1:4173/__zhidu/health').then(r=>r.text()).then(s=>process.exit(s==='zhidu-local'?0:1)).catch(()=>process.exit(1))"
if not errorlevel 1 (
  start "" "http://127.0.0.1:4173/"
  exit /b
)
echo Keep this window open while using Zhidu. Press Ctrl+C to stop.
node scripts/zhidu-local.mjs --open
if errorlevel 1 pause
