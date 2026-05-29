const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

// 支持 --out <dir> 指定输出目录
const args = process.argv.slice(2);
const outFlagIdx = args.indexOf('--out');
const DIST_DIR = outFlagIdx !== -1 && args[outFlagIdx + 1]
  ? path.resolve(__dirname, args[outFlagIdx + 1])
  : path.resolve(__dirname, 'release');

async function build() {
  console.log('=== 开始打包 ===\n');

  // 1. 清理输出目录
  if (fs.existsSync(DIST_DIR)) {
    try {
      fs.rmSync(DIST_DIR, { recursive: true });
    } catch (e) {
      // 目录被锁定时，逐个删除内容
      console.log('      目录被占用，尝试清理内容...');
      const entries = fs.readdirSync(DIST_DIR);
      for (const entry of entries) {
        const p = path.join(DIST_DIR, entry);
        try { fs.rmSync(p, { recursive: true }); } catch {}
      }
    }
  }
  fs.mkdirSync(DIST_DIR, { recursive: true });
  fs.mkdirSync(path.join(DIST_DIR, 'public'), { recursive: true });

  // 2. 构建前端
  console.log('[1/4] 构建前端...');
  const distExists = fs.existsSync(path.join(__dirname, 'dist', 'index.html'));
  if (!distExists || process.argv.includes('--rebuild-client')) {
    execSync('npx vite build', { cwd: __dirname, stdio: 'pipe', timeout: 120000 });
    console.log('      前端构建完成');
  } else {
    console.log('      使用已有前端构建 (dist/)，跳过构建。加 --rebuild-client 强制重建');
  }
  copyDir(path.join(__dirname, 'dist'), path.join(DIST_DIR, 'public'));
  console.log('      前端复制完成');

  // 3. 打包后端为单文件
  console.log('[2/4] 打包后端...');
  await esbuild.build({
    entryPoints: [path.join(__dirname, 'server/index.ts')],
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    outfile: path.join(DIST_DIR, 'server.js'),
    external: [],
    define: {
      'import.meta.url': '__import_meta_url',
    },
    banner: {
      js: `
const { createRequire } = require('module');
const require_esm = createRequire(__filename);
const __import_meta_url = require('url').pathToFileURL(__filename).href;
`.trim()
    },
  });
  console.log('      后端打包完成');

  // 4. node:sqlite 是 Node.js 内置模块，无需复制依赖
  console.log('[3/4] 检查运行时依赖...');
  console.log('      node:sqlite 为 Node.js 内置模块，无需额外依赖');

  // 4.5 生成 package.json 确保 CJS 模式
  fs.writeFileSync(path.join(DIST_DIR, 'package.json'), JSON.stringify({
    name: "ai-scheduling-system",
    version: "1.0.0",
    private: true,
    type: "commonjs"
  }, null, 2));

  // 5. 生成脚本
  console.log('[4/4] 生成脚本...');
  writeInstaller();
  writeMainApp();
  writeStartBat();
  writeStopBat();
  writeLinuxStart();
  writeLinuxStop();
  writeEnvExample();
  writeReadme();

  console.log('\n=== 打包完成 ===');
  console.log('输出目录: ' + DIST_DIR);
  console.log('');
  console.log('使用方式:');
  console.log('  1. 双击 "安装.bat" 一键安装');
  console.log('  2. 双击 "AI排班系统.bat" 启动并管理服务');
}

// ============================================================
// Windows 安装脚本
// ============================================================
function writeInstaller() {
  const lines = [
    '@echo off',
    'chcp 65001 >nul 2>&1',
    'setlocal enabledelayedexpansion',
    'title AI智能排班系统 - 安装',
    'cd /d "%~dp0"',
    '',
    'echo.',
    'echo ========================================',
    'echo   AI智能排班系统 - 一键安装',
    'echo ========================================',
    'echo.',
    '',
    ':: 检测 Node.js',
    'echo [1/3] 检测 Node.js...',
    'set "NODE_EXE="',
    'if exist "runtime\\node.exe" (',
    '    set "NODE_EXE=%~dp0runtime\\node.exe"',
    '    echo       已找到本地运行时',
    '    goto :node_ready',
    ')',
    'where node >nul 2>&1',
    'if errorlevel 1 goto :download_node',
    'for /f "tokens=*" %%v in (\'node -v\') do set "NODE_VER=%%v"',
    'for /f "tokens=1 delims=." %%a in ("!NODE_VER:~1!") do set "NODE_MAJOR=%%a"',
    'if !NODE_MAJOR! GEQ 23 (',
    '    echo       系统 Node.js !NODE_VER! 满足要求',
    '    goto :node_ready',
    ')',
    'echo       系统 Node.js 版本过低: !NODE_VER!',
    '',
    ':download_node',
    'echo       正在下载 Node.js 24...',
    'if "%PROCESSOR_ARCHITECTURE%"=="AMD64" (',
    '    set "NODE_URL=https://nodejs.org/dist/v24.0.0/node-v24.0.0-win-x64.zip"',
    '    set "NODE_DIR=node-v24.0.0-win-x64"',
    ') else (',
    '    set "NODE_URL=https://nodejs.org/dist/v24.0.0/node-v24.0.0-win-x86.zip"',
    '    set "NODE_DIR=node-v24.0.0-win-x86"',
    ')',
    'powershell -NoProfile -Command "Invoke-WebRequest -Uri \'!NODE_URL!\' -OutFile \'node.zip\' -UseBasicParsing"',
    'if errorlevel 1 (',
    '    echo [错误] 下载失败，请手动安装 Node.js 24+: https://nodejs.org',
    '    pause',
    '    exit /b 1',
    ')',
    'echo       正在解压...',
    'powershell -NoProfile -Command "Expand-Archive -Path \'node.zip\' -DestinationPath \'.\' -Force"',
    'if not exist "!NODE_DIR!" (',
    '    echo [错误] 解压失败',
    '    pause',
    '    exit /b 1',
    ')',
    'if exist "runtime" rmdir /s /q "runtime"',
    'rename "!NODE_DIR!" "runtime"',
    'del /f "node.zip" 2>nul',
    'set "NODE_EXE=%~dp0runtime\\node.exe"',
    'echo       Node.js 已安装到 runtime 目录',
    '',
    ':node_ready',
    'echo       [完成]',
    'echo.',
    '',
    ':: 初始化配置',
    'echo [2/3] 初始化配置...',
    'if not exist ".env" (',
    '    if exist ".env.example" copy /y ".env.example" ".env" >nul',
    ')',
    'echo       [完成]',
    'echo.',
    '',
    ':: 创建桌面快捷方式',
    'echo [3/3] 创建桌面快捷方式...',
    '>"%TEMP%\\_mklink.vbs" (',
    '    echo Set ws = CreateObject^("WScript.Shell"^)',
    '    echo Set lnk = ws.CreateShortcut^(ws.SpecialFolders^("Desktop"^) ^& "\\AI智能排班系统.lnk"^)',
    '    echo lnk.TargetPath = "%~dp0AI排班系统.bat"',
    '    echo lnk.WorkingDirectory = "%~dp0"',
    '    echo lnk.Description = "AI智能排班系统"',
    '    echo lnk.Save',
    ')',
    'wscript "%TEMP%\\_mklink.vbs"',
    'del /f "%TEMP%\\_mklink.vbs" 2>nul',
    'echo       [完成]',
    'echo.',
    '',
    'echo ========================================',
    'echo   安装完成！',
    'echo ========================================',
    'echo.',
    'echo   双击桌面"AI智能排班系统"或本目录"AI排班系统.bat"启动',
    'echo   默认账号: admin / admin123',
    'echo.',
    'set /p "RUN=是否立即启动？[Y/n]: "',
    'if /i "!RUN!"=="n" exit /b 0',
    'start "" "%~dp0AI排班系统.bat"',
    'exit /b 0',
  ];
  writeBat(path.join(DIST_DIR, '安装.bat'), lines);
}

// ============================================================
// 主程序：启动服务 + 控制面板（日志/停止/退出）
// ============================================================
function writeMainApp() {
  const lines = [
    '@echo off',
    'chcp 65001 >nul 2>&1',
    'setlocal enabledelayedexpansion',
    'title AI智能排班系统',
    'cd /d "%~dp0"',
    '',
    ':: ====== 检测 Node.js ======',
    'set "NODE_EXE="',
    'if exist "runtime\\node.exe" (',
    '    set "NODE_EXE=%~dp0runtime\\node.exe"',
    '    set "PATH=%~dp0runtime;!PATH!"',
    '    goto :node_ok',
    ')',
    'where node >nul 2>&1',
    'if errorlevel 1 goto :no_node',
    'for /f "tokens=*" %%p in (\'where node\') do (',
    '    if not defined NODE_EXE set "NODE_EXE=%%p"',
    ')',
    'goto :node_ok',
    '',
    ':no_node',
    'echo [错误] 未找到 Node.js，请先运行"安装.bat"',
    'pause',
    'exit /b 1',
    '',
    ':node_ok',
    'for /f "tokens=*" %%v in (\'"!NODE_EXE!" -v\') do set "NODE_VER=%%v"',
    'echo [信息] Node.js !NODE_VER!',
    '',
    ':: ====== 检查是否已在运行 ======',
    'set "SRV_PID="',
    'for /f "tokens=5" %%a in (\'netstat -ano ^| findstr ":3000.*LISTENING" 2^>nul\') do (',
    '    set "SRV_PID=%%a"',
    ')',
    'if defined SRV_PID (',
    '    echo [信息] 服务已在运行 ^(PID: !SRV_PID!^)',
    '    goto :menu',
    ')',
    '',
    ':: ====== 启动服务 ======',
    'echo [信息] 正在启动服务...',
    '>"%~dp0_run.vbs" (',
    '    echo Set ws = CreateObject^("WScript.Shell"^)',
    '    echo ws.CurrentDirectory = "%~dp0"',
    '    echo ws.Run """!NODE_EXE!"" server.js", 0, False',
    ')',
    'wscript "%~dp0_run.vbs"',
    'del /f "%~dp0_run.vbs" 2>nul',
    '',
    'timeout /t 3 /nobreak >nul',
    '',
    'set "SRV_PID="',
    'for /f "tokens=5" %%a in (\'netstat -ano ^| findstr ":3000.*LISTENING" 2^>nul\') do (',
    '    set "SRV_PID=%%a"',
    '    echo %%a> .pid',
    ')',
    'if not defined SRV_PID (',
    '    echo [错误] 启动失败',
    '    if exist "server.log" (',
    '        echo.',
    '        echo 错误日志:',
    '        powershell -NoProfile -Command "Get-Content \'server.log\' -Tail 10"',
    '    )',
    '    pause',
    '    exit /b 1',
    ')',
    '',
    'echo [成功] 服务已启动 ^(PID: !SRV_PID!^)',
    'echo.',
    'echo   访问地址: http://localhost:3000',
    'echo   默认账号: admin / admin123',
    'echo.',
    '',
    ':: ====== 控制面板菜单 ======',
    ':menu',
    'echo ========================================',
    'echo   [1] 查看实时日志',
    'echo   [2] 停止服务',
    'echo   [3] 重启服务',
    'echo   [4] 退出（服务继续运行）',
    'echo   [5] 停止服务并退出',
    'echo ========================================',
    'set /p "C=请选择 [1-5]: "',
    'if "!C!"=="1" goto :logs',
    'if "!C!"=="2" goto :stop',
    'if "!C!"=="3" goto :restart',
    'if "!C!"=="4" exit /b 0',
    'if "!C!"=="5" goto :stop_exit',
    'echo 无效选择',
    'goto :menu',
    '',
    ':logs',
    'echo.',
    'echo ---- 实时日志 (Ctrl+C 返回) ----',
    'if not exist "server.log" (',
    '    echo 暂无日志',
    '    echo.',
    '    goto :menu',
    ')',
    'powershell -NoProfile -Command "Get-Content \'server.log\' -Tail 30 -Wait -Encoding UTF8"',
    'echo.',
    'goto :menu',
    '',
    ':stop',
    'echo.',
    'call :kill_server',
    'echo.',
    'goto :menu',
    '',
    ':restart',
    'echo.',
    'call :kill_server',
    'timeout /t 2 /nobreak >nul',
    'echo [信息] 正在重新启动...',
    '>"%~dp0_run.vbs" (',
    '    echo Set ws = CreateObject^("WScript.Shell"^)',
    '    echo ws.CurrentDirectory = "%~dp0"',
    '    echo ws.Run """!NODE_EXE!"" server.js", 0, False',
    ')',
    'wscript "%~dp0_run.vbs"',
    'del /f "%~dp0_run.vbs" 2>nul',
    'timeout /t 3 /nobreak >nul',
    'set "SRV_PID="',
    'for /f "tokens=5" %%a in (\'netstat -ano ^| findstr ":3000.*LISTENING" 2^>nul\') do set "SRV_PID=%%a"',
    'if defined SRV_PID (',
    '    echo [成功] 服务已重启 ^(PID: !SRV_PID!^)',
    ') else (',
    '    echo [错误] 重启失败',
    ')',
    'echo.',
    'goto :menu',
    '',
    ':stop_exit',
    'call :kill_server',
    'exit /b 0',
    '',
    ':: ====== 子程序: 停止服务 ======',
    ':kill_server',
    'set "FOUND=0"',
    'for /f "tokens=5" %%a in (\'netstat -ano ^| findstr ":3000.*LISTENING" 2^>nul\') do (',
    '    taskkill /PID %%a /F >nul 2>&1',
    '    echo [信息] 已停止进程 PID: %%a',
    '    set "FOUND=1"',
    ')',
    'if "!FOUND!"=="0" echo [信息] 没有运行中的服务',
    'if exist .pid del .pid',
    'goto :eof',
  ];
  writeBat(path.join(DIST_DIR, 'AI排班系统.bat'), lines);
}

// ============================================================
// start.bat - 简单后台启动（无交互）
// ============================================================
function writeStartBat() {
  const lines = [
    '@echo off',
    'chcp 65001 >nul 2>&1',
    'setlocal enabledelayedexpansion',
    'cd /d "%~dp0"',
    '',
    'set "NODE_EXE="',
    'if exist "runtime\\node.exe" (',
    '    set "NODE_EXE=%~dp0runtime\\node.exe"',
    '    goto :start',
    ')',
    'where node >nul 2>&1',
    'if errorlevel 1 (',
    '    echo [错误] 未找到 Node.js',
    '    pause',
    '    exit /b 1',
    ')',
    'for /f "tokens=*" %%p in (\'where node\') do (',
    '    if not defined NODE_EXE set "NODE_EXE=%%p"',
    ')',
    '',
    ':start',
    'for /f "tokens=5" %%a in (\'netstat -ano ^| findstr ":3000.*LISTENING" 2^>nul\') do (',
    '    echo [警告] 端口3000已被占用 ^(PID: %%a^)',
    '    pause',
    '    exit /b 1',
    ')',
    '',
    'echo [信息] 正在后台启动服务...',
    '>"%~dp0_run.vbs" (',
    '    echo Set ws = CreateObject^("WScript.Shell"^)',
    '    echo ws.CurrentDirectory = "%~dp0"',
    '    echo ws.Run """!NODE_EXE!"" server.js", 0, False',
    ')',
    'wscript "%~dp0_run.vbs"',
    'del /f "%~dp0_run.vbs" 2>nul',
    '',
    'timeout /t 3 /nobreak >nul',
    'for /f "tokens=5" %%a in (\'netstat -ano ^| findstr ":3000.*LISTENING" 2^>nul\') do (',
    '    echo %%a> .pid',
    '    echo [成功] 服务已启动 ^(PID: %%a^)',
    '    echo   访问: http://localhost:3000',
    '    pause',
    '    exit /b 0',
    ')',
    'echo [错误] 启动失败，请查看 server.log',
    'pause',
    'exit /b 1',
  ];
  writeBat(path.join(DIST_DIR, 'start.bat'), lines);
}

// ============================================================
// stop.bat
// ============================================================
function writeStopBat() {
  const lines = [
    '@echo off',
    'chcp 65001 >nul 2>&1',
    'setlocal enabledelayedexpansion',
    'cd /d "%~dp0"',
    'echo [信息] 正在停止服务...',
    '',
    'set "FOUND=0"',
    'for /f "tokens=5" %%a in (\'netstat -ano ^| findstr ":3000.*LISTENING" 2^>nul\') do (',
    '    taskkill /PID %%a /F >nul 2>&1',
    '    echo [信息] 已停止进程 PID: %%a',
    '    set "FOUND=1"',
    ')',
    'if "!FOUND!"=="0" echo [信息] 没有运行中的服务',
    'if exist .pid del .pid',
    'echo [完成]',
    'pause',
  ];
  writeBat(path.join(DIST_DIR, 'stop.bat'), lines);
}

// ============================================================
// Linux start.sh
// ============================================================
function writeLinuxStart() {
  const content = `#!/bin/bash
cd "$(dirname "$0")"

# Node.js detection
NODE_CMD=""
if [ -x "./runtime/bin/node" ]; then
    NODE_CMD="./runtime/bin/node"
    export PATH="$(pwd)/runtime/bin:$PATH"
elif command -v node &>/dev/null; then
    VER=$(node -v | sed 's/v//' | cut -d. -f1)
    if [ "$VER" -ge 23 ]; then
        NODE_CMD="node"
    fi
fi

if [ -z "$NODE_CMD" ]; then
    echo "[错误] 未找到 Node.js 23+"
    exit 1
fi

echo "[信息] Node.js $($NODE_CMD -v)"

# Port check
if command -v lsof &>/dev/null && lsof -i:3000 &>/dev/null; then
    echo "[警告] 端口3000已被占用"
    exit 1
fi

# Start
echo "[信息] 正在启动..."
nohup $NODE_CMD server.js >> server.log 2>&1 &
echo $! > .pid
sleep 2

if kill -0 $(cat .pid) 2>/dev/null; then
    echo "[成功] 服务已启动 (PID: $(cat .pid))"
    echo "  访问: http://localhost:3000"
    echo "  日志: tail -f server.log"
    echo "  停止: ./stop.sh"
else
    echo "[错误] 启动失败，查看 server.log"
    exit 1
fi
`;
  fs.writeFileSync(path.join(DIST_DIR, 'start.sh'), content);
}

// ============================================================
// Linux stop.sh
// ============================================================
function writeLinuxStop() {
  const content = `#!/bin/bash
cd "$(dirname "$0")"
echo "[信息] 正在停止服务..."
PID=$(lsof -ti:3000 2>/dev/null)
if [ -n "$PID" ]; then
    kill "$PID"
    echo "[成功] 已停止进程 PID: $PID"
else
    echo "[信息] 没有运行中的服务"
fi
rm -f .pid
`;
  fs.writeFileSync(path.join(DIST_DIR, 'stop.sh'), content);
}

// ============================================================
// .env.example
// ============================================================
function writeEnvExample() {
  fs.writeFileSync(path.join(DIST_DIR, '.env.example'), `# 服务端口
PORT=3000

# 数据库路径（留空使用默认位置）
# DB_PATH=

# JWT 密钥（生产环境务必修改）
JWT_SECRET=change-me-in-production

# AI 配置
# AI_API_KEY=your-key
# AI_MODEL=gpt-4o
# AI_BASE_URL=https://api.openai.com/v1
`);
}

// ============================================================
// README.txt
// ============================================================
function writeReadme() {
  fs.writeFileSync(path.join(DIST_DIR, 'README.txt'), `============================
  AI智能排班系统 - 部署说明
============================

环境要求: Node.js 24+（安装脚本会自动下载）

Windows:
  1. 双击"安装.bat"一键安装
  2. 双击"AI排班系统.bat"启动并管理服务
  3. 或: start.bat 后台启动 / stop.bat 停止

Linux:
  1. chmod +x start.sh stop.sh
  2. ./start.sh
  3. ./stop.sh 停止

配置:
  - 复制 .env.example 为 .env 并编辑
  - 数据库默认存储在系统本地路径

默认账号: admin / admin123
访问地址: http://localhost:3000
`);
}

// ============================================================
// 工具函数
// ============================================================

// 写入 bat 文件（自动 CRLF + UTF-8 无 BOM）
function writeBat(filePath, lines) {
  const content = lines.join('\r\n') + '\r\n';
  fs.writeFileSync(filePath, content, 'utf8');
}

function copyDir(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

build().catch(err => {
  console.error('Build failed:', err);
  process.exit(1);
});
