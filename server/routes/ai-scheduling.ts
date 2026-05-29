import { Router } from 'express';
import { authMiddleware, roleMiddleware } from '../auth.js';
import { all, run, get } from '../db.js';
import { generateSchedule, optimizeSchedule, analyzeConflicts, chatWithAI } from '../ai.js';
import { v4 as uuid } from 'uuid';

const router = Router();

router.post('/generate', authMiddleware, roleMiddleware('admin', 'manager'), async (req, res) => {
  try {
    const { department_id, start_date, end_date } = req.body;
    if (!department_id || !start_date || !end_date) {
      return res.json({ code: 400, message: '请提供部门、开始和结束日期' });
    }
    const currentUser = (req as any).user;
    const result = await generateSchedule(department_id, start_date, end_date, currentUser.userId);
    return res.json({ code: 0, data: { result } });
  } catch (e: any) {
    return res.json({ code: 500, message: e.message || 'AI排班生成失败' });
  }
});

router.post('/optimize', authMiddleware, roleMiddleware('admin', 'manager'), async (req, res) => {
  try {
    const { schedule_ids } = req.body;
    if (!schedule_ids?.length) return res.json({ code: 400, message: '请选择要优化的排班' });
    const currentUser = (req as any).user;
    const result = await optimizeSchedule(schedule_ids, currentUser.userId);
    return res.json({ code: 0, data: { result } });
  } catch (e: any) {
    return res.json({ code: 500, message: e.message || 'AI排班优化失败' });
  }
});

router.post('/analyze', authMiddleware, roleMiddleware('admin', 'manager'), async (req, res) => {
  try {
    const { department_id, start_date, end_date } = req.body;
    if (!department_id || !start_date || !end_date) {
      return res.json({ code: 400, message: '请提供部门、开始和结束日期' });
    }
    const result = await analyzeConflicts(department_id, start_date, end_date);
    return res.json({ code: 0, data: { result } });
  } catch (e: any) {
    return res.json({ code: 500, message: e.message || 'AI分析失败' });
  }
});

router.post('/chat', authMiddleware, async (req, res) => {
  try {
    const { messages, department_id } = req.body;
    if (!messages?.length) return res.json({ code: 400, message: '消息不能为空' });

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    const fullContent = await chatWithAI(messages, (chunk) => {
      res.write(`data: ${JSON.stringify({ content: chunk })}\n\n`);
    }, department_id);

    const currentUser = (req as any).user;
    run(
      'INSERT INTO ai_scheduling_logs (id, prompt, result, model, tokens_used, created_by, created_at) VALUES (?, ?, ?, ?, 0, ?, datetime(\'now\'))',
      [uuid(), messages[messages.length - 1].content, fullContent, 'stream', currentUser.userId]
    );

    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
    return res.end();
  } catch (e: any) {
    res.write(`data: ${JSON.stringify({ error: e.message })}\n\n`);
    return res.end();
  }
});

router.get('/logs', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  const { page = '1', pageSize = '20' } = req.query;
  const total = get<any>('SELECT COUNT(*) as count FROM ai_scheduling_logs')?.count || 0;
  const offset = (parseInt(page as string) - 1) * parseInt(pageSize as string);
  const logs = all('SELECT * FROM ai_scheduling_logs ORDER BY created_at DESC LIMIT ? OFFSET ?', [parseInt(pageSize as string), offset]);
  res.json({ code: 0, data: { list: logs, total, page: parseInt(page as string), pageSize: parseInt(pageSize as string) } });
});

export default router;
