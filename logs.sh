#!/bin/bash

cd "$(dirname "$0")"

if [ ! -f "server.log" ]; then
    echo "[信息] 暂无日志文件，服务可能尚未启动"
    exit 0
fi

echo "================================"
echo "  实时日志输出（按 Ctrl+C 退出）"
echo "================================"
echo ""

# 输出最近 20 行 + 实时跟踪
tail -n 20 -f server.log
