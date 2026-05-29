#!/bin/bash
export LANG=en_US.UTF-8
export LC_ALL=en_US.UTF-8

cd "$(dirname "$0")"

echo "================================"
echo "  Starting..."
echo "================================"
echo ""

# ====== Node.js Detection ======
if ! command -v node &> /dev/null; then
    echo "[ERROR] Node.js not found."
    echo "[INFO] Please install Node.js 20+: https://nodejs.org"
    exit 1
fi

echo "[INFO] Node.js $(node -v)"

# ====== Install Dependencies ======
if [ ! -d "node_modules" ]; then
    echo "[INFO] Installing dependencies..."
    npm install > /dev/null 2>&1
    if [ $? -ne 0 ]; then
        echo "[ERROR] Dependency installation failed"
        exit 1
    fi
    echo "[INFO] Dependencies installed"
fi

# ====== Build Frontend ======
echo "[INFO] Building frontend..."
npm run build > /dev/null 2>&1
if [ $? -ne 0 ]; then
    echo "[ERROR] Frontend build failed"
    exit 1
fi
echo "[INFO] Frontend build complete"

# ====== Port Check ======
if command -v lsof &> /dev/null; then
    if lsof -i:3000 &> /dev/null; then
        echo "[WARN] Port 3000 is already in use. Run ./stop.sh first."
        exit 1
    fi
fi

# ====== Start Server (background) ======
echo "[INFO] Starting server in background..."
nohup npx tsx server/index.ts >> server.log 2>&1 &
echo $! > .pid
sleep 2

if kill -0 $(cat .pid) 2>/dev/null; then
    echo "[INFO] Server started (PID: $(cat .pid))"
else
    echo "[ERROR] Server failed to start. Check server.log"
    exit 1
fi

echo ""
echo "================================"
echo "  Server is running in background"
echo "  URL: http://localhost:3000"
echo "  Default account: admin / admin123"
echo ""
echo "  View logs: tail -f server.log"
echo "  Stop server: ./stop.sh"
echo "================================"
echo ""
echo "You can close this terminal safely."
echo "The server will keep running."
