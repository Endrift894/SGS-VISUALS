@echo off
setlocal
title SGS VISUALS - Portfolio Server
cd /d "%~dp0"

echo.
echo  =============================================
echo   SGS VISUALS Portfolio
echo  =============================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo  [ERROR] Node.js was not found on PATH.
  echo  Please install Node.js LTS from https://nodejs.org/ and try again.
  echo.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo  Installing dependencies for first launch...
  call npm.cmd install
  if errorlevel 1 (
    echo.
    echo  [ERROR] Failed to install dependencies.
    pause
    exit /b 1
  )
)

set "PORT=3105"

netstat -ano | findstr /R /C:":3105 .*LISTENING" >nul 2>&1
if not errorlevel 1 (
  echo  Server is already running on http://localhost:3105/
  echo  Opening in your browser...
  start "" "http://localhost:3105/"
  timeout /t 2 >nul
  exit /b 0
)

echo  Starting SGS VISUALS on http://localhost:3105/ ...
echo  Keep this window open while using the site. Close it to stop the server.
echo.

start "" /b cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:3105/"
node --import tsx server.ts

if errorlevel 1 (
  echo.
  echo  [ERROR] Server stopped unexpectedly.
  pause
)
