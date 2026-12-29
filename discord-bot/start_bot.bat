@echo off
setlocal
cd /d "%~dp0"
set "PATH=%ProgramFiles%\nodejs;%PATH%"
set "INSTALL_ONLY=0"
if /i "%~1"=="--install-only" set "INSTALL_ONLY=1"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not found. Please install Node.js 20+ LTS first:
  echo   winget install -e --id OpenJS.NodeJS.LTS
  if "%INSTALL_ONLY%"=="0" pause
  exit /b 1
)

if not exist "node_modules\discord.js\package.json" (
  echo Installing Discord bot dependencies...
  call npm install
  if errorlevel 1 (
    echo npm install failed.
    if "%INSTALL_ONLY%"=="0" pause
    exit /b 1
  )
)

if "%INSTALL_ONLY%"=="1" (
  echo Discord bot dependencies ready.
  exit /b 0
)

echo Starting Makima Discord Bot...
node bot.js
pause
