@echo off
title Blue Cench
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Get the LTS version from https://nodejs.org, install it, then open this file again.
  pause
  exit /b 1
)
if not exist "node_modules\ws" (
  echo First start: getting the libraries. This needs the internet and takes about a minute.
  call npm install --omit=dev --no-audit --no-fund
)
if not exist "dist\index.html" (
  echo Building the app. This happens once.
  call npm install --no-audit --no-fund
  call npm run build
)
start "" http://localhost:3000
node server\index.js
echo.
echo Blue Cench has stopped.
pause
