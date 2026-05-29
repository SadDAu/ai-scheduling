@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion
title Service

echo ================================
echo   Starting...
echo ================================
echo.

cd /d "%~dp0"

:: ====== Node.js Detection ======
where node >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] Node.js not found.
    echo [INFO] Please install Node.js 20+: https://nodejs.org
    pause
    exit /b 1
)

for /f "tokens=*" %%v in ('node -v 2^>nul') do set "NODE_VER=%%v"
echo [INFO] Node.js %NODE_VER%

:: ====== Install Dependencies ======
if not exist "node_modules" (
    echo [INFO] Installing dependencies...
    call npm install >nul 2>&1
    if %errorlevel% neq 0 (
        echo [ERROR] Dependency installation failed
        pause
        exit /b 1
    )
    echo [INFO] Dependencies installed
)

:: ====== Build Frontend ======
echo [INFO] Building frontend...
call npm run build >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] Frontend build failed
    pause
    exit /b 1
)
echo [INFO] Frontend build complete

:: ====== Port Check ======
set "PORT_BUSY=0"
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":3000.*LISTENING" 2^>nul') do (
    set "PORT_BUSY=1"
)
if "!PORT_BUSY!"=="1" (
    echo [WARN] Port 3000 is already in use. Run stop.bat first.
    pause
    exit /b 1
)

:: ====== Start Server (background) ======
echo [INFO] Starting server in background...
start /b cmd /c "npx tsx server/index.ts >> server.log 2>&1"
timeout /t 2 /nobreak >nul

:: Record PID
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":3000.*LISTENING" 2^>nul') do (
    echo %%a > .pid
    echo [INFO] Server started (PID: %%a^)
)

echo.
echo ================================
echo   Server is running in background
echo   URL: http://localhost:3000
echo   Default account: admin / admin123
echo.
echo   View logs: logs.bat
echo   Stop server: stop.bat
echo ================================
echo.
echo You can close this window safely.
echo The server will keep running.
echo.
pause
