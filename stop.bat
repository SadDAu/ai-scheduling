@echo off
chcp 65001 >nul
title 停止服务

cd /d "%~dp0"

echo [信息] 正在停止服务...

:: 通过端口查找并杀掉进程
set found=0
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":3000.*LISTENING" 2^>nul') do (
    taskkill /PID %%a /F >nul 2>&1
    set found=1
    echo [信息] 已停止进程 PID: %%a
)

if %found%==0 (
    echo [信息] 未发现运行中的服务
)

:: 清理 PID 文件
if exist .server.pid del .server.pid

echo.
echo [信息] 服务已停止
echo.
pause
