#!/bin/bash

cd "$(dirname "$0")"

echo "[信息] 正在停止服务..."

if [ -f .server.pid ]; then
    PID=$(cat .server.pid)
    if kill -0 "$PID" 2>/dev/null; then
        kill "$PID"
        echo "[信息] 已停止进程 PID: $PID"
    else
        echo "[信息] 进程已不存在"
    fi
    rm -f .server.pid
else
    # 尝试通过端口查找
    PID=$(lsof -ti:3000 2>/dev/null)
    if [ -n "$PID" ]; then
        kill "$PID"
        echo "[信息] 已停止进程 PID: $PID"
    else
        echo "[信息] 未发现运行中的服务"
    fi
fi

echo "[信息] 服务已停止"
