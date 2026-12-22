@echo off
title Blue Cench - share online
where cloudflared >nul 2>nul
if errorlevel 1 (
  echo This needs the free program cloudflared from Cloudflare. To install it, run:
  echo     winget install --id Cloudflare.cloudflared
  echo then open this file again.
  pause
  exit /b 1
)
echo Keep Blue Cench running in its own window. Share the https address that appears below.
echo Anyone with the address can create an account. Close this window to stop sharing.
cloudflared tunnel --url http://localhost:3000
pause
