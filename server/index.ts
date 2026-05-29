import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { config } from './config.js';
import { initDatabase, get, run } from './db.js';
import { hashPassword } from './auth.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import departmentRoutes from './routes/departments.js';
import shiftRoutes from './routes/shifts.js';
import scheduleRoutes from './routes/schedules.js';
import aiRoutes from './routes/ai-scheduling.js';
import leaveRoutes from './routes/leaves.js';
import templateRoutes from './routes/templates.js';
import dashboardRoutes from './routes/dashboard.js';
import settingsRoutes from './routes/settings.js';
import swapRoutes from './routes/swap-requests.js';
import notificationRoutes from './routes/notifications.js';
import leaveBalanceRoutes from './routes/leave-balances.js';
import reportRoutes from './routes/reports.js';
import operationLogRoutes from './routes/operation-logs.js';
import employeeSelfRoutes from './routes/employee-self.js';
import workloadRoutes from './routes/workload.js';
import exportTemplateRoutes from './routes/export-templates.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();

app.use(cors({ origin: true, credentials: true }));
app.use(express.json());

// Request logging
const routeLabels: Record<string, string> = {
  'POST /api/auth/login': '用户登录',
  'POST /api/auth/logout': '用户登出',
  'GET /api/users': '查看用户列表',
  'POST /api/users': '创建用户',
  'GET /api/departments': '查看部门列表',
  'GET /api/shifts': '查看班次列表',
  'GET /api/schedules': '查看排班',
  'POST /api/schedules': '创建排班',
  'POST /api/ai/generate': 'AI自动排班',
  'GET /api/leaves': '查看请假列表',
  'POST /api/leaves': '提交请假申请',
  'GET /api/dashboard/stats': '查看仪表盘',
  'GET /api/dashboard/weekly-trend': '查看周趋势',
  'GET /api/settings/login': '获取登录配置',
  'POST /api/settings/login': '保存登录配置',
  'GET /api/templates': '查看排班模板',
};
app.use((req, _res, next) => {
  if (req.path.startsWith('/api')) {
    const key = `${req.method} ${req.path}`;
    const label = routeLabels[key] || '';
    const time = new Date().toLocaleString('zh-CN', { hour12: false });
    console.log(`[${time}] ${req.method} ${req.path}${label ? ' - ' + label : ''}`);
  }
  next();
});

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/departments', departmentRoutes);
app.use('/api/shifts', shiftRoutes);
app.use('/api/schedules', scheduleRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/leaves', leaveRoutes);
app.use('/api/templates', templateRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/swaps', swapRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/leave-balances', leaveBalanceRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/operation-logs', operationLogRoutes);
app.use('/api/employee', employeeSelfRoutes);
app.use('/api/workload', workloadRoutes);
app.use('/api/export/template', exportTemplateRoutes);

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ code: 0, message: 'ok', data: { uptime: process.uptime() } });
});

// 生产环境：托管前端静态文件
// 兼容多种目录结构：打包后(同级public)、Docker(dist/public)、开发(dist)
import fs from 'fs';
const publicCandidates = [
  path.resolve(__dirname, 'public'),              // 打包后: release/server.js + release/public/
  path.resolve(__dirname, '..', 'dist', 'public'), // Docker
  path.resolve(__dirname, '..', 'dist'),           // 本地开发 npm run build
];
const publicDir = publicCandidates.find(p => fs.existsSync(path.join(p, 'index.html'))) || publicCandidates[2];
app.use(express.static(publicDir));
// SPA fallback：非 API 路径返回 index.html
app.get('*', (_req, res, next) => {
  if (_req.path.startsWith('/api')) return next();
  const indexPath = path.join(publicDir, 'index.html');
  if (fs.existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    next();
  }
});

// Error handling
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Server error:', err);
  res.status(500).json({ code: 500, message: err.message || '服务器内部错误' });
});

// Initialize and start
async function start() {
  await initDatabase();

  // Seed admin user if none exists, or fix corrupted password
  const adminExists = get<any>('SELECT id, password_hash FROM users WHERE role = \'admin\'');
  if (!adminExists) {
    const { v4: uuid } = await import('uuid');
    const id = uuid();
    const passwordHash = await hashPassword('admin123');
    run(
      'INSERT INTO users (id, username, password_hash, role, name, email, status, created_at, updated_at) VALUES (?, ?, ?, \'admin\', \'系统管理员\', \'admin@system.com\', \'active\', datetime(\'now\'), datetime(\'now\'))',
      [id, 'admin', passwordHash]
    );
    console.log('Default admin user created: admin / admin123');
  } else if (!adminExists.password_hash || adminExists.password_hash === 'undefined' || !adminExists.password_hash.startsWith('$2')) {
    // Fix corrupted password hash (bcrypt hash always starts with $2)
    const passwordHash = await hashPassword('admin123');
    run('UPDATE users SET password_hash = ?, updated_at = datetime(\'now\') WHERE id = ?', [passwordHash, adminExists.id]);
    console.log('Admin password has been reset: admin / admin123');
  }

  // Seed sample data
  const deptCount = get<any>('SELECT COUNT(*) as count FROM departments');
  if (deptCount?.count === 0) {
    const { v4: uuid } = await import('uuid');
    // Sample departments
    const depts = [
      { id: uuid(), name: '技术部', description: '技术研发部门' },
      { id: uuid(), name: '运营部', description: '运营管理部门' },
      { id: uuid(), name: '客服部', description: '客户服务部门' },
      { id: uuid(), name: '市场部', description: '市场推广部门' },
    ];
    for (const d of depts) {
      run('INSERT INTO departments (id, name, description, created_at) VALUES (?, ?, ?, datetime(\'now\'))', [d.id, d.name, d.description]);
    }

    // Sample shifts
    const techDept = depts[0].id;
    const shifts = [
      { id: uuid(), name: '早班', start_time: '08:00', end_time: '16:00', color: '#0052D9', is_night: 0, dept_id: null },
      { id: uuid(), name: '中班', start_time: '12:00', end_time: '20:00', color: '#0594FA', is_night: 0, dept_id: null },
      { id: uuid(), name: '晚班', start_time: '16:00', end_time: '00:00', color: '#E37318', is_night: 0, dept_id: null },
      { id: uuid(), name: '夜班', start_time: '00:00', end_time: '08:00', color: '#8B5CF6', is_night: 1, dept_id: null },
    ];
    for (const s of shifts) {
      run('INSERT INTO shifts (id, name, start_time, end_time, color, is_night_shift, department_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, datetime(\'now\'))',
        [s.id, s.name, s.start_time, s.end_time, s.color, s.is_night, s.dept_id]);
    }

    console.log('Sample data seeded');
  }

  app.listen(config.server.port, () => {
    console.log(`Server running on http://localhost:${config.server.port}`);
  });
}

start().catch(console.error);
