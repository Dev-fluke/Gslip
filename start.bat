@echo off
title GenSlip - Accounting Bill OCR Server
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not found in PATH.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installing packages for the first time...
  call npm install
  if errorlevel 1 (
    echo [ERROR] npm install failed.
    pause
    exit /b 1
  )
)

if not exist "dist-server\index.js" (
  echo Building application...
  call npm run build
  if errorlevel 1 (
    echo [ERROR] Build failed.
    pause
    exit /b 1
  )
)

if not exist "dist\index.html" (
  echo Building frontend...
  call npm run build
  if errorlevel 1 (
    echo [ERROR] Build failed.
    pause
    exit /b 1
  )
)

powershell -NoProfile -Command "try { $r = Invoke-WebRequest -Uri 'http://localhost:3000/api/health' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>nul
if not errorlevel 1 (
  echo GenSlip is already running at http://localhost:3000
  echo Opening browser...
  start "" "http://localhost:3000"
  timeout /t 2 /nobreak >nul
  exit /b 0
)

echo.
echo Starting GenSlip Server...
echo Keep this black window open while using GenSlip.
echo Browser will open at http://localhost:3000 in 2 seconds...
echo.
start "" /b cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:3000"
node dist-server\index.js
echo.
echo Server stopped.
pause
