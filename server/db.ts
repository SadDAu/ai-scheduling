import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';
import { mkdirSync, existsSync } from 'fs';
import { dirname, resolve } from 'path';
import { v4 as uuid } from 'uuid';

let db: DatabaseSync;
const dbPath = resolve(config.db.path);

export async function initDatabase() {
  const dbDir = dirname(dbPath);
  mkdirSync(dbDir, { recursive: true });

  const isFirstRun = !existsSync(dbPath);

  db = new DatabaseSync(dbPath);

  if (isFirstRun) {
    console.log(`[初始化] 首次运行，正在创建数据库...`);
    console.log(`[初始化] 数据库路径: ${dbPath}`);
  } else {
    console.log(`Database loaded from: ${dbPath}`);
  }

  // 启用 WAL 模式提升并发性能
  db.exec('PRAGMA journal_mode=WAL');
  db.exec('PRAGMA foreign_keys=ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'employee',
      name TEXT NOT NULL,
      email TEXT,
      phone TEXT,
      department_id TEXT,
      avatar TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS departments (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      manager_id TEXT,
      parent_id TEXT,
      max_consecutive_days INTEGER DEFAULT 6,
      min_rest_hours INTEGER DEFAULT 12,
      min_weekly_rest INTEGER DEFAULT 2,
      night_shift_rest INTEGER DEFAULT 12,
      fair_night_shift INTEGER DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS shifts (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      color TEXT DEFAULT '#0052D9',
      is_night_shift INTEGER DEFAULT 0,
      department_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS schedules (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      date TEXT NOT NULL,
      shift_id TEXT NOT NULL,
      department_id TEXT,
      status TEXT NOT NULL DEFAULT 'draft',
      note TEXT,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS schedule_templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      config TEXT NOT NULL DEFAULT '{}',
      department_id TEXT,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS leave_requests (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'personal',
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      reason TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      approver_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_scheduling_logs (
      id TEXT PRIMARY KEY,
      prompt TEXT NOT NULL,
      result TEXT,
      model TEXT,
      tokens_used INTEGER DEFAULT 0,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS operation_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      action TEXT NOT NULL,
      target_type TEXT,
      target_id TEXT,
      detail TEXT,
      ip TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_config_history (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL DEFAULT 'custom',
      model TEXT NOT NULL,
      base_url TEXT NOT NULL,
      api_key TEXT NOT NULL,
      api_key_masked TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS swap_requests (
      id TEXT PRIMARY KEY,
      requester_id TEXT NOT NULL,
      target_id TEXT NOT NULL,
      schedule_id TEXT NOT NULL,
      target_schedule_id TEXT,
      reason TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      approved_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'info',
      title TEXT NOT NULL,
      content TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      related_type TEXT,
      related_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS leave_balances (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      year INTEGER NOT NULL,
      type TEXT NOT NULL,
      total REAL NOT NULL DEFAULT 0,
      used REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_chat_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '新对话',
      message_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_chat_messages (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_quick_commands (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      label TEXT NOT NULL,
      prompt TEXT NOT NULL,
      sort_order INTEGER DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS employee_preferences (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL,
      preferred_shifts TEXT DEFAULT '[]',
      unavailable_dates TEXT DEFAULT '[]',
      max_nights_per_week INTEGER DEFAULT 3,
      notes TEXT DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS workload_records (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      department_id TEXT,
      date TEXT NOT NULL,
      case_count INTEGER DEFAULT 0,
      busy_level TEXT DEFAULT '中等',
      busy_slots TEXT DEFAULT '[]',
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, date)
    );
  `);

  // 创建索引
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_users_department ON users(department_id);
    CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
    CREATE INDEX IF NOT EXISTS idx_schedules_user ON schedules(user_id);
    CREATE INDEX IF NOT EXISTS idx_schedules_date ON schedules(date);
    CREATE INDEX IF NOT EXISTS idx_schedules_department ON schedules(department_id);
    CREATE INDEX IF NOT EXISTS idx_schedules_status ON schedules(status);
    CREATE INDEX IF NOT EXISTS idx_leave_requests_user ON leave_requests(user_id);
    CREATE INDEX IF NOT EXISTS idx_leave_requests_status ON leave_requests(status);
    CREATE INDEX IF NOT EXISTS idx_operation_logs_user ON operation_logs(user_id);
    CREATE INDEX IF NOT EXISTS idx_operation_logs_action ON operation_logs(action);
    CREATE INDEX IF NOT EXISTS idx_shifts_department ON shifts(department_id);
    CREATE INDEX IF NOT EXISTS idx_swap_requests_requester ON swap_requests(requester_id);
    CREATE INDEX IF NOT EXISTS idx_swap_requests_target ON swap_requests(target_id);
    CREATE INDEX IF NOT EXISTS idx_swap_requests_status ON swap_requests(status);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_read ON notifications(is_read);
    CREATE INDEX IF NOT EXISTS idx_leave_balances_user_year ON leave_balances(user_id, year);
    CREATE INDEX IF NOT EXISTS idx_ai_chat_sessions_user ON ai_chat_sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_ai_chat_messages_session ON ai_chat_messages(session_id);
    CREATE INDEX IF NOT EXISTS idx_workload_user ON workload_records(user_id);
    CREATE INDEX IF NOT EXISTS idx_workload_date ON workload_records(date);
    CREATE INDEX IF NOT EXISTS idx_workload_dept ON workload_records(department_id);
  `);

  // Ensure department rule columns exist for older databases
  try {
    const info = db.prepare('PRAGMA table_info(departments)').all() as any[];
    const existingCols = new Set<string>(info.map((col: any) => col.name));
    const ensureColumn = (table: string, name: string, type: string) => {
      const info = db.prepare(`PRAGMA table_info(${table})`).all() as any[];
      const existingCols = new Set<string>(info.map((col: any) => col.name));
      if (!existingCols.has(name)) {
        db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
      }
    };
    ensureColumn('departments', 'max_consecutive_days', 'INTEGER DEFAULT 6');
    ensureColumn('departments', 'min_rest_hours', 'INTEGER DEFAULT 12');
    ensureColumn('departments', 'min_weekly_rest', 'INTEGER DEFAULT 2');
    ensureColumn('departments', 'night_shift_rest', 'INTEGER DEFAULT 12');
    ensureColumn('departments', 'fair_night_shift', 'INTEGER DEFAULT 0');
    ensureColumn('ai_chat_sessions', 'message_count', 'INTEGER DEFAULT 0');
    ensureColumn('leave_balances', 'note', "TEXT DEFAULT ''");
    ensureColumn('leave_balances', 'created_at', "TEXT NOT NULL DEFAULT (datetime('now'))");
    // swap_requests 表补充代码中使用的列（旧 schema 使用不同命名）
    ensureColumn('swap_requests', 'approver_id', 'TEXT');
    ensureColumn('swap_requests', 'target_confirmed', 'INTEGER DEFAULT 0');
    ensureColumn('swap_requests', 'date', 'TEXT');
    // 如果旧数据在 approved_by 有值，迁移到 approver_id
    try {
      const cols = db.prepare(`PRAGMA table_info(swap_requests)`).all() as any[];
      const hasApprovedBy = cols.some((c: any) => c.name === 'approved_by');
      if (hasApprovedBy) {
        db.exec(`UPDATE swap_requests SET approver_id = approved_by WHERE approver_id IS NULL AND approved_by IS NOT NULL`);
      }
    } catch { /* 忽略迁移错误 */ }
  } catch (e) {
    console.warn('检查列迁移失败：', e);
  }

  if (isFirstRun) {
    console.log(`[初始化] 数据库创建完成，已建立索引`);
    console.log(`[初始化] 数据将持久化存储在: ${dbPath}`);
  }
  console.log('Database initialized');
}

export function all<T = any>(sql: string, params?: any[]): T[] {
  const stmt = db.prepare(sql);
  if (params && params.length > 0) {
    return stmt.all(...params) as T[];
  }
  return stmt.all() as T[];
}

export function get<T = any>(sql: string, params?: any[]): T | undefined {
  const stmt = db.prepare(sql);
  let row: any;
  if (params && params.length > 0) {
    row = stmt.get(...params);
  } else {
    row = stmt.get();
  }
  return row as T | undefined;
}

export function run(sql: string, params?: any[]): void {
  const stmt = db.prepare(sql);
  if (params && params.length > 0) {
    stmt.run(...params);
  } else {
    stmt.run();
  }
}

export function transaction<T>(fn: () => T): T {
  db.exec('BEGIN TRANSACTION');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (e) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // 事务可能已自动回滚，忽略
    }
    throw e;
  }
}
