# AI智能排班系统

一个功能完整的AI驱动智能排班管理系统，集成用户管理、排班管理、AI智能排班助手、请假审批、排班模板、Excel导入导出等核心功能。

---

## 目录

- [功能特性](#功能特性)
- [技术栈](#技术栈)
- [项目结构](#项目结构)
- [快速开始](#快速开始)
- [部署指南](#部署指南)
  - [方式一：本地开发部署](#方式一本地开发部署)
  - [方式二：生产环境部署（Nginx + Node）](#方式二生产环境部署nginx--node)
  - [方式三：Docker 容器化部署](#方式三docker-容器化部署)
  - [方式四：云平台部署](#方式四云平台部署)
- [环境变量配置](#环境变量配置)
- [AI模型配置](#ai模型配置)
- [数据库说明](#数据库说明)
- [API 接口文档](#api-接口文档)
  - [认证模块](#认证模块-auth)
  - [用户管理](#用户管理-users)
  - [部门管理](#部门管理-departments)
  - [班次管理](#班次管理-shifts)
  - [排班管理](#排班管理-schedules)
  - [排班模板](#排班模板-templates)
  - [请假管理](#请假管理-leaves)
  - [AI排班](#ai排班-ai)
  - [仪表盘](#仪表盘-dashboard)
  - [系统设置](#系统设置-settings)
- [角色权限](#角色权限)
- [数据备份与恢复](#数据备份与恢复)
- [扩展性说明](#扩展性说明)

---

## 功能特性

### 核心功能
- **仪表盘** — 数据概览、今日排班、待处理事项、冲突检测、快捷操作
- **排班管理** — 日历视图/列表视图、批量排班、发布排班、排班统计、Excel导入导出
- **员工管理** — 员工CRUD、角色权限、部门分配、状态管理
- **部门管理** — 树形结构、部门成员管理、层级关系
- **班次管理** — 自定义班次、颜色标记、夜班标识、部门绑定
- **AI智能排班** — 自然语言生成排班方案、优化排班、冲突分析、换班建议（SSE流式响应）
- **请假管理** — 请假申请、审批流程（批准/拒绝）、状态追踪
- **排班模板** — 创建/复用排班模板、模板导入排班、Excel模板导入导出
- **系统设置** — AI模型配置（支持多供应商）、配置历史回滚、密码修改
- **API接口指引** — 系统内嵌完整API文档，随时查阅

### 技术亮点
- 前后端分离架构，高可扩展
- AI模型可切换（支持 OpenAI、DeepSeek、通义千问、豆包、Ollama等兼容API）
- SQLite 轻量级数据库（sql.js 纯JS/WASM实现，无需编译原生模块）
- JWT 认证 + 三级角色权限控制（admin/manager/employee）
- SSE 流式AI对话响应
- Excel 导入导出（排班 + 模板，三Sheet结构含统计汇总）
- 响应式 UI 设计，支持深色模式（TDesign）
- 生产环境可直接部署

---

## 技术栈

| 层级 | 技术 | 版本 |
|------|------|------|
| 前端框架 | React + TypeScript | 18.2 |
| UI组件库 | TDesign React | 1.12 |
| 样式方案 | Tailwind CSS + Less | 3.4 |
| 前端路由 | React Router DOM | 7.13 |
| 后端框架 | Express + TypeScript | 4.18 |
| 数据库 | SQLite (sql.js WASM) | 1.11 |
| 认证 | JWT (jsonwebtoken) + bcryptjs | 9.0 |
| AI集成 | OpenAI SDK (兼容多模型) | 4.77 |
| Excel处理 | SheetJS (xlsx) | 0.18.5 |
| 构建工具 | Vite + tsx | 5.0 |

---

## 项目结构

```
ai-scheduling-system/
├── server/                        # 后端服务
│   ├── index.ts                   # 服务入口（初始化DB、种子数据、路由注册）
│   ├── config.ts                  # 配置管理（环境变量读取）
│   ├── db.ts                      # 数据库层（sql.js封装、CRUD工具方法）
│   ├── auth.ts                    # 认证授权（JWT生成/验证、密码哈希、中间件）
│   ├── ai.ts                      # AI集成（OpenAI兼容调用、排班生成/优化/分析）
│   └── routes/                    # API路由模块
│       ├── auth.ts                # 认证路由（登录/注册/刷新Token/修改密码）
│       ├── users.ts               # 用户管理路由（CRUD + 分页/筛选）
│       ├── departments.ts         # 部门管理路由（树形结构 + 成员查询）
│       ├── shifts.ts              # 班次管理路由（CRUD + 部门绑定）
│       ├── schedules.ts           # 排班管理路由（CRUD + 日历/统计/发布/确认/Excel）
│       ├── ai-scheduling.ts       # AI排班路由（生成/优化/分析/聊天/日志）
│       ├── leaves.ts              # 请假管理路由（申请/审批/拒绝）
│       ├── templates.ts           # 排班模板路由（CRUD + Excel导入导出）
│       ├── dashboard.ts           # 仪表盘路由（统计/今日排班/告警）
│       └── settings.ts            # 系统设置路由（AI配置/历史回滚）
├── src/                           # 前端应用
│   ├── main.tsx                   # React入口
│   ├── App.tsx                    # 路由配置
│   ├── api.ts                     # API客户端（统一封装所有后端接口）
│   ├── types.ts                   # TypeScript类型定义
│   ├── index.css                  # 全局样式 + Tailwind
│   ├── contexts/
│   │   └── AuthContext.tsx         # 认证上下文（Token管理、用户状态）
│   ├── layouts/
│   │   └── MainLayout.tsx         # 主布局（侧边栏 + 顶栏 + 内容区）
│   ├── pages/                     # 页面组件
│   │   ├── LoginPage.tsx          # 登录页
│   │   ├── DashboardPage.tsx      # 仪表盘
│   │   ├── SchedulePage.tsx       # 排班管理（含Excel导入导出）
│   │   ├── EmployeePage.tsx       # 员工管理
│   │   ├── DepartmentPage.tsx     # 部门管理
│   │   ├── ShiftPage.tsx          # 班次管理
│   │   ├── AIAssistantPage.tsx    # AI助手
│   │   ├── LeavePage.tsx          # 请假管理
│   │   ├── TemplatePage.tsx       # 排班模板（含Excel导入导出）
│   │   ├── SettingsPage.tsx       # 系统设置
│   │   └── ApiGuidePage.tsx       # API接口指引
│   └── components/                # 公共组件
│       ├── AIChatPanel.tsx        # AI对话面板（SSE流式）
│       ├── ErrorBoundary.tsx      # 错误边界
│       ├── ScheduleCalendar.tsx   # 排班日历组件
│       ├── ScheduleCard.tsx       # 排班卡片组件
│       └── StatsCard.tsx          # 统计卡片组件
├── data/                          # SQLite数据库文件目录
│   └── scheduling.db
├── dist/                          # 前端构建产物
├── public/                        # 静态资源
├── .env                           # 环境变量（实际配置，不入版本控制）
├── .env.example                   # 环境变量模板
├── package.json
├── tsconfig.json
├── vite.config.ts                 # Vite配置（端口5180、API代理）
├── tailwind.config.js
└── postcss.config.js
```

---

## 快速开始

### 前置条件

- **Node.js** >= 18.0
- **npm** >= 9.0

### 1. 安装依赖

```bash
npm install
```

### 2. 配置环境变量

复制 `.env.example` 为 `.env`，修改必要配置：

```bash
cp .env.example .env
```

### 3. 启动开发服务器

```bash
npm run dev
```

启动后：
- 前端开发服务器：http://localhost:5180
- 后端API服务：http://localhost:3000

### 4. 登录系统

默认管理员账号：
- 用户名：`admin`
- 密码：`admin123`

> 首次登录后请尽快修改默认密码。

---

## 部署指南

### 方式一：本地开发部署

适合本地调试和开发。

```bash
# 安装依赖
npm install

# 启动开发模式（前后端热更新）
npm run dev
```

### 方式二：生产环境部署（Nginx + Node）

适合正式生产环境，性能最优。

```bash
# 1. 构建前端
npm run build

# 2. 启动后端服务（使用 pm2 守护进程）
npm install -g pm2
pm2 start "npm run server" --name scheduling-system

# 3. 配置 Nginx 反向代理
```

Nginx 配置示例：

```nginx
server {
    listen 80;
    server_name your-domain.com;

    # 前端静态资源
    location / {
        root /path/to/ai-scheduling-system/dist;
        try_files $uri $uri/ /index.html;
    }

    # API 反向代理
    location /api {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }

    # SSE 流式响应支持
    location /api/ai/chat {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Connection '';
        proxy_http_version 1.1;
        proxy_buffering off;
        proxy_cache off;
        chunked_transfer_encoding off;
    }
}
```

### 方式三：Docker 容器化部署

适合云服务器、Kubernetes 环境部署。

**1. 创建 Dockerfile：**

```dockerfile
FROM node:20-alpine

WORKDIR /app

# 安装依赖
COPY package*.json ./
RUN npm ci --production

# 复制源码
COPY . .

# 构建前端
RUN npm run build

# 创建数据目录
RUN mkdir -p /app/data

# 暴露端口
EXPOSE 3000

# 健康检查
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://localhost:3000/api/health || exit 1

# 启动服务
CMD ["npm", "run", "server"]
```

**2. 创建 docker-compose.yml：**

```yaml
version: '3.8'
services:
  scheduling:
    build: .
    ports:
      - "3000:3000"
    volumes:
      - ./data:/app/data        # 持久化数据库
      - ./.env:/app/.env:ro     # 环境变量（只读）
    restart: unless-stopped
    environment:
      - NODE_ENV=production
```

**3. 启动：**

```bash
docker-compose up -d
```

### 方式四：云平台部署

支持各类云平台部署，以下为常见方案：

#### 腾讯云轻量应用服务器 / 阿里云ECS

```bash
# SSH 登录服务器后
git clone <your-repo-url>
cd ai-scheduling-system
npm install
npm run build

# 使用 pm2 守护进程
pm2 start npm --name "scheduling" -- run server
pm2 save
pm2 startup
```

#### Vercel / Netlify（仅前端）

> 注意：纯前端部署需要后端另行部署，不支持 SQLite 持久化。

```bash
# 仅构建前端
npm run build
# 将 dist/ 目录部署到 Vercel/Netlify
# 需配置 API 代理指向独立后端服务
```

#### CloudBase（腾讯云开发）

适合微信生态应用，支持云函数 + 云数据库。

---

## 环境变量配置

| 变量名 | 默认值 | 说明 |
|--------|--------|------|
| `PORT` | `3000` | 后端服务端口 |
| `NODE_ENV` | `development` | 运行环境 |
| `DB_PATH` | `./data/scheduling.db` | SQLite数据库文件路径 |
| `JWT_SECRET` | — | JWT签名密钥（**生产环境必须修改**） |
| `JWT_EXPIRES_IN` | `7d` | Token过期时间 |
| `OPENAI_API_KEY` | — | OpenAI API密钥（也可在系统设置中配置） |
| `AI_MODEL` | `gpt-4` | AI模型名称 |
| `AI_BASE_URL` | `https://api.openai.com/v1` | AI API基础URL |
| `AI_TEMPERATURE` | `0.7` | AI温度参数 |
| `AI_MAX_TOKENS` | `2000` | AI最大Token数 |
| `CORS_ORIGINS` | `http://localhost:5173,http://localhost:3000` | 允许的跨域来源（逗号分隔） |

---

## AI模型配置

支持任何 OpenAI 兼容的 API，可在系统设置页面动态切换：

| 供应商 | AI_BASE_URL | 模型示例 |
|--------|-------------|----------|
| OpenAI | `https://api.openai.com/v1` | gpt-4o, gpt-4o-mini |
| DeepSeek | `https://api.deepseek.com/v1` | deepseek-chat, deepseek-reasoner |
| 通义千问 | `https://dashscope.aliyuncs.com/compatible-mode/v1` | qwen-plus, qwen-turbo |
| 豆包 | `https://ark.cn-beijing.volces.com/api/v3` | doubao-pro-32k |
| 智谱GLM | `https://open.bigmodel.cn/api/paas/v4` | glm-4 |
| Moonshot | `https://api.moonshot.cn/v1` | moonshot-v1-8k |
| 本地 Ollama | `http://localhost:11434/v1` | llama3, qwen2 |
| 自定义 | 任意兼容端点 | — |

---

## 数据库说明

使用 SQLite（sql.js WASM实现），无需安装数据库服务。

### 数据表结构

| 表名 | 说明 | 主要字段 |
|------|------|----------|
| `users` | 用户表 | id, username, password_hash, role, name, email, phone, department_id, status |
| `departments` | 部门表 | id, name, description, manager_id, parent_id |
| `shifts` | 班次表 | id, name, start_time, end_time, color, is_night_shift, department_id |
| `schedules` | 排班表 | id, user_id, date, shift_id, department_id, status, note, created_by |
| `schedule_templates` | 排班模板表 | id, name, description, config(JSON), department_id, created_by |
| `leave_requests` | 请假表 | id, user_id, type, start_date, end_date, reason, status, approver_id |
| `ai_scheduling_logs` | AI排班日志表 | id, prompt, result, model, tokens_used, created_by |
| `settings` | 系统设置表 | key, value |
| `ai_config_history` | AI配置历史表 | id, provider, model, base_url, api_key, api_key_masked |

### 种子数据

首次启动自动创建：
- 默认管理员：`admin / admin123`
- 4个示例部门：技术部、运营部、客服部、市场部
- 4个示例班次：早班(08:00-16:00)、中班(16:00-00:00)、晚班(00:00-08:00)、夜班(22:00-06:00)

---

## API 接口文档

> 所有API路径前缀为 `/api`，需在请求头中携带 `Authorization: Bearer <token>`（登录接口除外）。
> 响应格式统一为 `{ code: 0, message: "...", data: ... }`，code=0 表示成功。

---

### 认证模块 (Auth)

| 方法 | 路径 | 权限 | 说明 | 请求参数 |
|------|------|------|------|----------|
| POST | `/api/auth/login` | 公开 | 登录 | `{ username, password }` |
| POST | `/api/auth/register` | admin | 注册新用户 | `{ username, password, name, role?, email?, phone?, department_id? }` |
| GET | `/api/auth/me` | 已登录 | 获取当前用户信息 | — |
| PUT | `/api/auth/password` | 已登录 | 修改密码 | `{ oldPassword, newPassword }` |
| POST | `/api/auth/refresh` | 已登录 | 刷新Token | — |

---

### 用户管理 (Users)

| 方法 | 路径 | 权限 | 说明 | 请求参数 |
|------|------|------|------|----------|
| GET | `/api/users` | 已登录 | 用户列表（分页/筛选） | Query: `department_id, role, status, keyword, page, pageSize` |
| GET | `/api/users/:id` | 已登录 | 获取单个用户 | — |
| POST | `/api/users` | admin/manager | 创建用户 | `{ username, password, name, role?, email?, phone?, department_id? }` |
| PUT | `/api/users/:id` | admin/manager | 更新用户 | `{ name?, email?, phone?, department_id?, role?, status?, avatar? }` |
| DELETE | `/api/users/:id` | admin | 停用用户（软删除） | — |

---

### 部门管理 (Departments)

| 方法 | 路径 | 权限 | 说明 | 请求参数 |
|------|------|------|------|----------|
| GET | `/api/departments` | 已登录 | 部门树形列表 | — |
| GET | `/api/departments/:id` | 已登录 | 获取单个部门 | — |
| POST | `/api/departments` | admin/manager | 创建部门 | `{ name, description?, manager_id?, parent_id? }` |
| PUT | `/api/departments/:id` | admin/manager | 更新部门 | `{ name?, description?, manager_id?, parent_id? }` |
| DELETE | `/api/departments/:id` | admin | 删除部门 | — |
| GET | `/api/departments/:id/members` | 已登录 | 获取部门成员 | — |

---

### 班次管理 (Shifts)

| 方法 | 路径 | 权限 | 说明 | 请求参数 |
|------|------|------|------|----------|
| GET | `/api/shifts` | 已登录 | 班次列表 | Query: `department_id` |
| GET | `/api/shifts/:id` | 已登录 | 获取单个班次 | — |
| POST | `/api/shifts` | admin/manager | 创建班次 | `{ name, start_time, end_time, color?, is_night_shift?, department_id? }` |
| PUT | `/api/shifts/:id` | admin/manager | 更新班次 | `{ name?, start_time?, end_time?, color?, is_night_shift?, department_id? }` |
| DELETE | `/api/shifts/:id` | admin/manager | 删除班次 | — |

---

### 排班管理 (Schedules)

| 方法 | 路径 | 权限 | 说明 | 请求参数 |
|------|------|------|------|----------|
| GET | `/api/schedules` | 已登录 | 排班列表（分页/筛选） | Query: `department_id, user_id, start_date, end_date, status, page, pageSize` |
| GET | `/api/schedules/calendar` | 已登录 | 日历视图 | Query: `department_id, start_date, end_date`（日期范围必填） |
| GET | `/api/schedules/stats` | 已登录 | 排班统计 | Query: `department_id, start_date, end_date` |
| GET | `/api/schedules/export/excel` | 已登录 | 导出Excel | Query: `department_id, start_date, end_date, status`（返回.xlsx文件流） |
| POST | `/api/schedules` | admin/manager | 创建排班（支持批量） | `{ user_id, date, shift_id, department_id?, status?, note? }` 或数组 |
| POST | `/api/schedules/publish` | admin/manager | 发布排班 | `{ ids: string[] }` |
| POST | `/api/schedules/confirm/:id` | 已登录 | 员工确认排班 | — |
| POST | `/api/schedules/import` | admin/manager | 从模板导入排班 | `{ template_id, start_date, department_id? }` |
| POST | `/api/schedules/import/excel` | admin/manager | 从Excel导入排班 | `{ fileData(base64), department_id? }` |
| PUT | `/api/schedules/:id` | admin/manager | 更新排班 | `{ shift_id?, status?, note?, date? }` |
| DELETE | `/api/schedules/:id` | admin/manager | 删除排班 | — |

**Excel导入说明：**
- 文件需包含列：`日期`、`员工姓名`（或`用户名`）、`班次`
- 可选列：`备注`
- 系统通过员工姓名/用户名 + 班次名称自动匹配系统ID
- 导入的排班默认为"草稿"状态

**Excel导出说明：**
- Sheet 1「排班明细」：日期、员工、班次、时间、状态等完整信息
- Sheet 2「统计汇总」：按日期统计各班次人数
- Sheet 3「班次参考」：所有班次的时间、颜色等信息

---

### 排班模板 (Templates)

| 方法 | 路径 | 权限 | 说明 | 请求参数 |
|------|------|------|------|----------|
| GET | `/api/templates` | 已登录 | 模板列表 | Query: `department_id` |
| GET | `/api/templates/export/excel` | 已登录 | 导出模板Excel | Query: `department_id`（返回.xlsx文件流） |
| GET | `/api/templates/:id` | 已登录 | 获取单个模板 | — |
| POST | `/api/templates` | admin/manager | 创建模板 | `{ name, description?, config, department_id? }` |
| POST | `/api/templates/import/excel` | admin/manager | 从Excel导入模板 | `{ fileData(base64), fileName? }` |
| PUT | `/api/templates/:id` | admin/manager | 更新模板 | `{ name?, description?, config?, department_id? }` |
| DELETE | `/api/templates/:id` | admin/manager | 删除模板 | — |

**模板config格式：**
```json
{
  "entries": [
    {
      "user_id": "uuid",
      "date": "2026-05-10",
      "shift_id": "uuid",
      "note": "备注"
    }
  ]
}
```

**Excel导入模板说明：**
- 优先读取「排班明细」Sheet
- 模板标题行以【模板名称】格式标记
- 系统自动识别模板分区并创建对应模板
- 如果没有明细Sheet，则从「模板概览」Sheet导入基本信息

---

### 请假管理 (Leaves)

| 方法 | 路径 | 权限 | 说明 | 请求参数 |
|------|------|------|------|----------|
| GET | `/api/leaves` | 已登录 | 请假列表（分页/筛选） | Query: `user_id, status, type, start_date, end_date, page, pageSize` |
| POST | `/api/leaves` | 已登录 | 提交请假申请 | `{ type, start_date, end_date, reason? }` |
| PUT | `/api/leaves/:id` | 已登录 | 修改请假（仅待审批） | `{ type?, start_date?, end_date?, reason? }` |
| PUT | `/api/leaves/:id/approve` | admin/manager | 批准请假 | — |
| PUT | `/api/leaves/:id/reject` | admin/manager | 拒绝请假 | — |

**请假类型(type)：** `annual`(年假)、`sick`(病假)、`personal`(事假)、`maternity`(产假)、`other`(其他)

**请假状态(status)：** `pending`(待审批)、`approved`(已批准)、`rejected`(已拒绝)

---

### AI排班 (AI)

| 方法 | 路径 | 权限 | 说明 | 请求参数 |
|------|------|------|------|----------|
| POST | `/api/ai/generate` | admin/manager | AI生成排班方案 | `{ department_id, start_date, end_date }` |
| POST | `/api/ai/optimize` | admin/manager | AI优化排班 | `{ schedule_ids: string[] }` |
| POST | `/api/ai/analyze` | admin/manager | AI冲突分析 | `{ department_id, start_date, end_date }` |
| POST | `/api/ai/chat` | 已登录 | AI对话（SSE流式） | `{ messages: [{ role, content }] }` |
| GET | `/api/ai/logs` | admin/manager | AI操作日志 | Query: `page, pageSize` |

**SSE流式响应格式：**
```
data: {"content": "部分回复内容"}
data: {"content": "更多内容"}
data: {"done": true}
```

---

### 仪表盘 (Dashboard)

| 方法 | 路径 | 权限 | 说明 | 请求参数 |
|------|------|------|------|----------|
| GET | `/api/dashboard/stats` | 已登录 | 统计概览 | — |
| GET | `/api/dashboard/today` | 已登录 | 今日排班 | — |
| GET | `/api/dashboard/alerts` | 已登录 | 告警信息（待审批请假、草稿排班、冲突） | — |

---

### 系统设置 (Settings)

| 方法 | 路径 | 权限 | 说明 | 请求参数 |
|------|------|------|------|----------|
| GET | `/api/settings/ai` | 已登录 | 获取AI配置（密钥脱敏） | — |
| GET | `/api/settings/ai/history` | 已登录 | AI配置历史列表 | — |
| POST | `/api/settings/ai` | admin | 保存AI配置 | `{ ai_api_key, ai_model, ai_base_url, provider? }` |
| POST | `/api/settings/ai/history/:id/activate` | admin | 启用历史配置 | — |
| DELETE | `/api/settings/ai/history/:id` | admin | 删除历史配置 | — |
| DELETE | `/api/settings/ai/key` | admin | 删除当前API Key | — |
| GET | `/api/settings/:key` | 已登录 | 获取单个设置值 | — |

---

### 健康检查

| 方法 | 路径 | 权限 | 说明 |
|------|------|------|------|
| GET | `/api/health` | 公开 | 服务健康检查 |

---

## 角色权限

| 角色 | 权限范围 |
|------|----------|
| **admin** (管理员) | 全部权限：用户管理、部门管理、排班管理、AI排班、审批请假、系统设置 |
| **manager** (经理) | 部门管理、排班管理、AI排班、审批请假（不可管理用户和系统设置） |
| **employee** (员工) | 查看排班、申请请假、确认排班、AI对话 |

---

## 数据备份与恢复

### 方式一：直接复制数据库文件

```bash
# 备份
cp ./data/scheduling.db ./data/scheduling_backup_$(date +%Y%m%d).db

# 恢复
cp ./data/scheduling_backup_20260510.db ./data/scheduling.db
```

### 方式二：项目完整备份

```bash
# 排除 node_modules（可随时 npm install 恢复）
robocopy . ./backup_20260510 /E /XD node_modules
```

### 方式三：Git 版本管理

```bash
git init
echo "node_modules/\ndata/*.db\ndist/\n.env" > .gitignore
git add .
git commit -m "初始提交"
```

> 数据库文件(`.db`)建议排除在版本控制外，单独做定期备份。

---

## 扩展性说明

### 1. 数据库扩展

当前使用 SQLite（sql.js），适合中小规模（单文件、约10万条记录内）。如需扩展：
- **迁移到 PostgreSQL/MySQL**：修改 `server/db.ts` 中的数据库驱动即可，SQL语句需做少量适配
- **添加新表**：在 `server/db.ts` 的 `initDatabase()` 函数中添加 `CREATE TABLE IF NOT EXISTS` 语句

### 2. 新增API模块

1. 在 `server/routes/` 下创建新路由文件
2. 在 `server/index.ts` 中注册路由：`app.use('/api/your-module', yourRouter)`
3. 在 `src/api.ts` 中添加前端调用方法
4. 在 `src/pages/` 下创建页面组件
5. 在 `src/App.tsx` 和 `src/layouts/MainLayout.tsx` 中注册路由和菜单

### 3. AI模型扩展

系统通过 OpenAI SDK 兼容层调用AI，任何兼容 OpenAI API 的服务均可接入：
- 在 `server/ai.ts` 中可自定义 System Prompt、温度、最大Token等参数
- 支持添加自定义工具函数供AI调用（Function Calling）

### 4. 认证扩展

- **OAuth2/SSO 集成**：在 `server/auth.ts` 中添加 OAuth2 验证逻辑
- **RBAC 细化**：当前为三级角色，可在 `roleMiddleware` 中添加更细粒度的权限判断

### 5. 通知扩展

- **WebSocket 实时通知**：项目已引入 `ws` 库，可在 `server/index.ts` 中启用 WebSocket 服务
- **邮件/短信通知**：在排班发布、请假审批等节点添加通知逻辑
- **钉钉/企业微信**：通过 Webhook 接入企业通讯平台

### 6. 前端扩展

- **国际化(i18n)**：引入 react-i18next，提取中文字符串
- **移动端适配**：TDesign 支持响应式布局，可添加 PWA 支持
- **报表导出**：基于现有 Excel 导出能力，扩展 PDF 报表生成

### 7. 部署扩展

- **Kubernetes**：基于 Dockerfile 创建 K8s Deployment + Service
- **CI/CD**：配置 GitHub Actions / GitLab CI 自动构建部署
- **监控**：集成 PM2 Plus / Prometheus 监控服务状态

---

## License

MIT
