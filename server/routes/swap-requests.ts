import { Router } from 'express';
import { authMiddleware, roleMiddleware } from '../auth.js';
import { all, get, run, transaction } from '../db.js';
import { v4 as uuid } from 'uuid';

const router = Router();

// 获取换班申请列表
router.get('/', authMiddleware, (req, res) => {
  const { status, page = '1', pageSize = '20' } = req.query;
  const user = (req as any).user;
  const conditions: string[] = ['1=1'];
  const params: any[] = [];

  if (user.role === 'employee') {
    conditions.push('(sr.requester_id = ? OR sr.target_id = ?)');
    params.push(user.userId, user.userId);
  }
  if (status) { conditions.push('sr.status = ?'); params.push(status); }

  const where = conditions.join(' AND ');
  const total = get<any>(`SELECT COUNT(*) as count FROM swap_requests sr WHERE ${where}`, params)?.count || 0;
  const offset = (parseInt(page as string) - 1) * parseInt(pageSize as string);
  const list = all(
    `SELECT sr.*, 
      r.name as requester_name, t.name as target_name, 
      a.name as approver_name,
      sh.name as shift_name
     FROM swap_requests sr
     LEFT JOIN users r ON sr.requester_id = r.id
     LEFT JOIN users t ON sr.target_id = t.id
     LEFT JOIN users a ON sr.approver_id = a.id
     LEFT JOIN schedules s ON sr.schedule_id = s.id
     LEFT JOIN shifts sh ON s.shift_id = sh.id
     WHERE ${where}
     ORDER BY sr.created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, parseInt(pageSize as string), offset]
  );
  res.json({ code: 0, data: { list, total, page: parseInt(page as string), pageSize: parseInt(pageSize as string) } });
});

// 创建换班申请
router.post('/', authMiddleware, (req, res) => {
  const { target_id, schedule_id, target_schedule_id, reason } = req.body;
  const user = (req as any).user;

  if (!target_id || !schedule_id) {
    return res.json({ code: 400, message: '请选择换班目标和排班记录' });
  }

  const schedule = get<any>('SELECT * FROM schedules WHERE id = ?', [schedule_id]);
  if (!schedule) return res.json({ code: 404, message: '排班记录不存在' });
  if (schedule.user_id !== user.userId) return res.json({ code: 403, message: '只能申请自己的排班换班' });

  const targetUser = get<any>('SELECT id FROM users WHERE id = ? AND status = ?', [target_id, 'active']);
  if (!targetUser) return res.json({ code: 404, message: '目标员工不存在或已停用' });

  const id = uuid();
  run(
    `INSERT INTO swap_requests (id, requester_id, target_id, schedule_id, target_schedule_id, date, reason, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', datetime('now'), datetime('now'))`,
    [id, user.userId, target_id, schedule_id, target_schedule_id || null, schedule.date, reason || null]
  );

  // 通知目标员工
  const notifId = uuid();
  const requesterName = get<any>('SELECT name FROM users WHERE id = ?', [user.userId])?.name || '某员工';
  run(
    `INSERT INTO notifications (id, user_id, type, title, content, link, created_at) VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`,
    [notifId, target_id, 'swap_request', '换班申请', `${requesterName} 向你发起了换班申请（${schedule.date}）`, '/swaps']
  );

  return res.json({ code: 0, data: { id }, message: '换班申请已提交' });
});

// 目标员工确认/拒绝
router.put('/:id/confirm', authMiddleware, (req, res) => {
  const { id } = req.params;
  const { confirmed } = req.body;
  const user = (req as any).user;

  const swap = get<any>('SELECT * FROM swap_requests WHERE id = ?', [id]);
  if (!swap) return res.json({ code: 404, message: '换班申请不存在' });
  if (swap.target_id !== user.userId) return res.json({ code: 403, message: '只有目标员工可以确认' });
  if (swap.status !== 'pending') return res.json({ code: 400, message: '该申请已处理' });

  if (!confirmed) {
    run('UPDATE swap_requests SET status = ?, updated_at = datetime(\'now\') WHERE id = ?', ['rejected', id]);
    const notifId = uuid();
    const targetName = get<any>('SELECT name FROM users WHERE id = ?', [user.userId])?.name || '对方';
    run(
      `INSERT INTO notifications (id, user_id, type, title, content, link, created_at) VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`,
      [notifId, swap.requester_id, 'swap_rejected', '换班被拒绝', `${targetName} 拒绝了你的换班申请`, '/swaps']
    );
    return res.json({ code: 0, message: '已拒绝换班' });
  }

  run('UPDATE swap_requests SET target_confirmed = 1, updated_at = datetime(\'now\') WHERE id = ?', [id]);

  const admins = all<any>('SELECT id FROM users WHERE role IN (?, ?) AND status = ?', ['admin', 'manager', 'active']);
  for (const admin of admins) {
    const notifId = uuid();
    run(
      `INSERT INTO notifications (id, user_id, type, title, content, link, created_at) VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`,
      [notifId, admin.id, 'swap_pending_approval', '换班待审批', '有一条换班申请等待审批', '/swaps']
    );
  }

  return res.json({ code: 0, message: '已确认，等待管理员审批' });
});

// 管理员审批
router.put('/:id/approve', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  const { id } = req.params;
  const { approved } = req.body;
  const user = (req as any).user;

  const swap = get<any>('SELECT * FROM swap_requests WHERE id = ?', [id]);
  if (!swap) return res.json({ code: 404, message: '换班申请不存在' });
  if (swap.status !== 'pending') return res.json({ code: 400, message: '该申请已处理' });
  if (!swap.target_confirmed) return res.json({ code: 400, message: '目标员工尚未确认' });

  if (!approved) {
    run('UPDATE swap_requests SET status = ?, approver_id = ?, updated_at = datetime(\'now\') WHERE id = ?', ['rejected', user.userId, id]);
    for (const uid of [swap.requester_id, swap.target_id]) {
      const notifId = uuid();
      run(
        `INSERT INTO notifications (id, user_id, type, title, content, link, created_at) VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`,
        [notifId, uid, 'swap_rejected', '换班被拒绝', '管理员拒绝了换班申请', '/swaps']
      );
    }
    return res.json({ code: 0, message: '已拒绝' });
  }

  // 执行换班
  transaction(() => {
    const schedule1 = get<any>('SELECT * FROM schedules WHERE id = ?', [swap.schedule_id]);
    if (!schedule1) throw new Error('排班记录不存在');

    if (swap.target_schedule_id) {
      // 双向换班：交换两人的班次
      const schedule2 = get<any>('SELECT * FROM schedules WHERE id = ?', [swap.target_schedule_id]);
      if (schedule2) {
        run('UPDATE schedules SET user_id = ?, updated_at = datetime(\'now\') WHERE id = ?', [swap.target_id, swap.schedule_id]);
        run('UPDATE schedules SET user_id = ?, updated_at = datetime(\'now\') WHERE id = ?', [swap.requester_id, swap.target_schedule_id]);
      }
    } else {
      // 单向换班：把申请人的班次转给目标
      run('UPDATE schedules SET user_id = ?, updated_at = datetime(\'now\') WHERE id = ?', [swap.target_id, swap.schedule_id]);
    }

    run('UPDATE swap_requests SET status = ?, approver_id = ?, updated_at = datetime(\'now\') WHERE id = ?', ['approved', user.userId, id]);
  });

  // 通知双方
  for (const uid of [swap.requester_id, swap.target_id]) {
    const notifId = uuid();
    run(
      `INSERT INTO notifications (id, user_id, type, title, content, link, created_at) VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`,
      [notifId, uid, 'swap_approved', '换班已通过', '换班申请已通过，排班已更新', '/schedules']
    );
  }

  return res.json({ code: 0, message: '换班已通过，排班已更新' });
});

export default router;
