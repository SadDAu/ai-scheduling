import { Router } from 'express';
import { authMiddleware } from '../auth.js';
import { all, get, run } from '../db.js';

const router = Router();

// 获取当前用户通知列表
router.get('/', authMiddleware, (req, res) => {
  const user = (req as any).user;
  const { is_read, page = '1', pageSize = '50' } = req.query;
  const conditions: string[] = ['n.user_id = ?'];
  const params: any[] = [user.userId];

  if (is_read !== undefined) {
    conditions.push('n.is_read = ?');
    params.push(is_read === '1' ? 1 : 0);
  }

  const where = conditions.join(' AND ');
  const total = get<any>(`SELECT COUNT(*) as count FROM notifications n WHERE ${where}`, params)?.count || 0;
  const unread = get<any>('SELECT COUNT(*) as count FROM notifications WHERE user_id = ? AND is_read = 0', [user.userId])?.count || 0;
  const offset = (parseInt(page as string) - 1) * parseInt(pageSize as string);
  const list = all(
    `SELECT * FROM notifications n WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    [...params, parseInt(pageSize as string), offset]
  );
  res.json({ code: 0, data: { list, total, unread, page: parseInt(page as string), pageSize: parseInt(pageSize as string) } });
});

// 获取未读数量
router.get('/unread-count', authMiddleware, (req, res) => {
  const user = (req as any).user;
  const count = get<any>('SELECT COUNT(*) as count FROM notifications WHERE user_id = ? AND is_read = 0', [user.userId])?.count || 0;
  res.json({ code: 0, data: { count } });
});

// 标记已读
router.put('/:id/read', authMiddleware, (req, res) => {
  const { id } = req.params;
  const user = (req as any).user;
  run('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', [id, user.userId]);
  res.json({ code: 0, message: '已标记已读' });
});

// 全部标记已读
router.put('/read-all', authMiddleware, (req, res) => {
  const user = (req as any).user;
  run('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0', [user.userId]);
  res.json({ code: 0, message: '全部已读' });
});

// 删除通知
router.delete('/:id', authMiddleware, (req, res) => {
  const { id } = req.params;
  const user = (req as any).user;
  run('DELETE FROM notifications WHERE id = ? AND user_id = ?', [id, user.userId]);
  res.json({ code: 0, message: '已删除' });
});

export default router;
