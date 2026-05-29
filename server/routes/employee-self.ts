import { Router } from 'express';
import { authMiddleware } from '../auth.js';
import { all, get, run } from '../db.js';
import { v4 as uuid } from 'uuid';

const router = Router();

// 获取AI对话历史列表
router.get('/sessions', authMiddleware, (req, res) => {
  const user = (req as any).user;
  const sessions = all<any>(
    `SELECT id, title, message_count, created_at, updated_at
     FROM ai_chat_sessions
     WHERE user_id = ?
     ORDER BY updated_at DESC`,
    [user.userId]
  );
  res.json({ code: 0, data: sessions });
});

// 获取单个会话的消息
router.get('/sessions/:id', authMiddleware, (req, res) => {
  const user = (req as any).user;
  const session = get<any>(
    'SELECT * FROM ai_chat_sessions WHERE id = ? AND user_id = ?',
    [req.params.id, user.userId]
  );
  if (!session) return res.json({ code: 404, message: '会话不存在' });

  const messages = all<any>(
    'SELECT role, content, created_at FROM ai_chat_messages WHERE session_id = ? ORDER BY created_at ASC',
    [req.params.id]
  );
  return res.json({ code: 0, data: { ...session, messages } });
});

// 创建新会话
router.post('/sessions', authMiddleware, (req, res) => {
  const user = (req as any).user;
  const { title } = req.body;
  const id = uuid();
  run(
    `INSERT INTO ai_chat_sessions (id, user_id, title, message_count, created_at, updated_at)
     VALUES (?, ?, ?, 0, datetime('now'), datetime('now'))`,
    [id, user.userId, title || '新对话']
  );
  res.json({ code: 0, data: { id, title: title || '新对话' } });
});

// 保存消息到会话
router.post('/sessions/:id/messages', authMiddleware, (req, res) => {
  const user = (req as any).user;
  const session = get<any>(
    'SELECT * FROM ai_chat_sessions WHERE id = ? AND user_id = ?',
    [req.params.id, user.userId]
  );
  if (!session) return res.json({ code: 404, message: '会话不存在' });

  const { messages } = req.body;
  if (!messages || !Array.isArray(messages)) {
    return res.json({ code: 400, message: '消息格式错误' });
  }

  for (const msg of messages) {
    run(
      `INSERT INTO ai_chat_messages (id, session_id, role, content, created_at)
       VALUES (?, ?, ?, ?, datetime('now'))`,
      [uuid(), req.params.id, msg.role, msg.content]
    );
  }

  // 更新会话标题（用第一条用户消息）和消息数
  const count = get<any>('SELECT COUNT(*) as count FROM ai_chat_messages WHERE session_id = ?', [req.params.id])?.count || 0;
  const firstUserMsg = get<any>(
    'SELECT content FROM ai_chat_messages WHERE session_id = ? AND role = \'user\' ORDER BY created_at ASC LIMIT 1',
    [req.params.id]
  );
  const autoTitle = firstUserMsg?.content?.slice(0, 30) || session.title;
  run(
    'UPDATE ai_chat_sessions SET message_count = ?, title = ?, updated_at = datetime(\'now\') WHERE id = ?',
    [count, autoTitle, req.params.id]
  );

  return res.json({ code: 0, message: '保存成功' });
});

// 更新会话标题
router.put('/sessions/:id', authMiddleware, (req, res) => {
  const user = (req as any).user;
  const { title } = req.body;
  const session = get<any>(
    'SELECT * FROM ai_chat_sessions WHERE id = ? AND user_id = ?',
    [req.params.id, user.userId]
  );
  if (!session) return res.json({ code: 404, message: '会话不存在' });
  run('UPDATE ai_chat_sessions SET title = ?, updated_at = datetime(\'now\') WHERE id = ?', [title, req.params.id]);
  return res.json({ code: 0, message: '更新成功' });
});

// 删除会话
router.delete('/sessions/:id', authMiddleware, (req, res) => {
  const user = (req as any).user;
  const session = get<any>(
    'SELECT * FROM ai_chat_sessions WHERE id = ? AND user_id = ?',
    [req.params.id, user.userId]
  );
  if (!session) return res.json({ code: 404, message: '会话不存在' });
  run('DELETE FROM ai_chat_messages WHERE session_id = ?', [req.params.id]);
  run('DELETE FROM ai_chat_sessions WHERE id = ?', [req.params.id]);
  return res.json({ code: 0, message: '已删除' });
});

// 获取快捷指令模板
router.get('/quick-commands', authMiddleware, (req, res) => {
  const user = (req as any).user;
  // 系统默认 + 用户自定义
  const commands = all<any>(
    `SELECT * FROM ai_quick_commands
     WHERE user_id IS NULL OR user_id = ?
     ORDER BY sort_order ASC, created_at ASC`,
    [user.userId]
  );
  res.json({ code: 0, data: commands });
});

// 创建快捷指令
router.post('/quick-commands', authMiddleware, (req, res) => {
  const user = (req as any).user;
  const { label, prompt, icon } = req.body;
  if (!label || !prompt) return res.json({ code: 400, message: '请填写名称和指令内容' });
  const id = uuid();
  run(
    `INSERT INTO ai_quick_commands (id, user_id, label, prompt, icon, sort_order, created_at)
     VALUES (?, ?, ?, ?, ?, 99, datetime('now'))`,
    [id, user.userId, label, prompt, icon || null]
  );
  return res.json({ code: 0, data: { id }, message: '创建成功' });
});

// 删除快捷指令（只能删自己的）
router.delete('/quick-commands/:id', authMiddleware, (req, res) => {
  const user = (req as any).user;
  const cmd = get<any>('SELECT * FROM ai_quick_commands WHERE id = ? AND user_id = ?', [req.params.id, user.userId]);
  if (!cmd) return res.json({ code: 404, message: '指令不存在或无权删除' });
  run('DELETE FROM ai_quick_commands WHERE id = ?', [req.params.id]);
  return res.json({ code: 0, message: '已删除' });
});

// 获取员工偏好设置
router.get('/preferences', authMiddleware, (req, res) => {
  const user = (req as any).user;
  const prefs = get<any>('SELECT * FROM employee_preferences WHERE user_id = ?', [user.userId]);
  res.json({ code: 0, data: prefs || {} });
});

// 保存员工偏好设置
router.post('/preferences', authMiddleware, (req, res) => {
  const user = (req as any).user;
  const { prefer_no_night, prefer_rest_days, max_consecutive_days, notes } = req.body;
  const existing = get<any>('SELECT id FROM employee_preferences WHERE user_id = ?', [user.userId]);

  if (existing) {
    run(
      `UPDATE employee_preferences SET prefer_no_night = ?, prefer_rest_days = ?, max_consecutive_days = ?, notes = ?, updated_at = datetime('now') WHERE user_id = ?`,
      [prefer_no_night ? 1 : 0, prefer_rest_days || null, max_consecutive_days || null, notes || null, user.userId]
    );
  } else {
    run(
      `INSERT INTO employee_preferences (id, user_id, prefer_no_night, prefer_rest_days, max_consecutive_days, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
      [uuid(), user.userId, prefer_no_night ? 1 : 0, prefer_rest_days || null, max_consecutive_days || null, notes || null]
    );
  }
  res.json({ code: 0, message: '偏好已保存' });
});

export default router;
