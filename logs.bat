@echo off
chcp 65001 >nul
title Server Logs

cd /d "%~dp0"

if not exist "server.log" (
    echo [INFO] No log file yet. Server may not be running.
    pause
    exit /b 0
)

echo ================================
echo   Live server logs (Ctrl+C to exit)
echo ================================
echo.

powershell -NoProfile -Command "Get-Content -Path 'server.log' -Tail 20 -Wait -Encoding UTF8"
