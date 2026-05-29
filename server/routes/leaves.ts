import { Router } from 'express';
import { authMiddleware, roleMiddleware } from '../auth.js';
import { all, get, run } from '../db.js';
import { v4 as uuid } from 'uuid';
import * as XLSX from 'xlsx';

const router = Router();

router.get('/', authMiddleware, (req, res) => {
  const { user_id, status, type, start_date, end_date, page = '1', pageSize = '20' } = req.query;
  const conditions: string[] = ['1=1'];
  const params: any[] = [];
  if (user_id) { conditions.push('lr.user_id = ?'); params.push(user_id); }
  if (status) { conditions.push('lr.status = ?'); params.push(status); }
  if (type) { conditions.push('lr.type = ?'); params.push(type); }
  if (start_date) { conditions.push('lr.start_date >= ?'); params.push(start_date); }
  if (end_date) { conditions.push('lr.end_date <= ?'); params.push(end_date); }
  const where = conditions.join(' AND ');
  const total = get<any>(`SELECT COUNT(*) as count FROM leave_requests lr WHERE ${where}`, params)?.count || 0;
  const offset = (parseInt(page as string) - 1) * parseInt(pageSize as string);
  const leaves = all(
    `SELECT lr.*, u.name as user_name, a.name as approver_name
     FROM leave_requests lr
     LEFT JOIN users u ON lr.user_id = u.id
     LEFT JOIN users a ON lr.approver_id = a.id
     WHERE ${where}
     ORDER BY lr.created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, parseInt(pageSize as string), offset]
  );
  res.json({ code: 0, data: { list: leaves, total, page: parseInt(page as string), pageSize: parseInt(pageSize as string) } });
});

router.post('/', authMiddleware, (req, res) => {
  const { type, start_date, end_date, reason } = req.body;
  if (!type || !start_date || !end_date) return res.json({ code: 400, message: '请填写完整的请假信息' });
  const user = (req as any).user;
  const id = uuid();
  run(
    'INSERT INTO leave_requests (id, user_id, type, start_date, end_date, reason, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, \'pending\', datetime(\'now\'), datetime(\'now\'))',
    [id, user.userId, type, start_date, end_date, reason || null]
  );

  // 记录操作日志
  run('INSERT INTO operation_logs (id, user_id, action, target_type, target_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, datetime(\'now\'))',
    [uuid(), user.userId, 'create_leave', 'leave', id, `提交${type}请假: ${start_date} ~ ${end_date}`]);

  return res.json({ code: 0, message: '请假申请已提交', data: { id } });
});

router.put('/:id', authMiddleware, (req, res) => {
  const { type, start_date, end_date, reason } = req.body;
  const user = (req as any).user;
  const leave = get<any>('SELECT * FROM leave_requests WHERE id = ?', [req.params.id]);
  if (!leave) return res.json({ code: 404, message: '请假记录不存在' });
  if (leave.user_id !== user.userId && user.role === 'employee') return res.json({ code: 403, message: '无权修改' });
  if (leave.status !== 'pending') return res.json({ code: 400, message: '只能修改待审批的请假' });
  run('UPDATE leave_requests SET type=COALESCE(?,type), start_date=COALESCE(?,start_date), end_date=COALESCE(?,end_date), reason=COALESCE(?,reason), updated_at=datetime(\'now\') WHERE id = ?',
    [type || null, start_date || null, end_date || null, reason || null, req.params.id]);
  return res.json({ code: 0, message: '更新成功' });
});

router.put('/:id/approve', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  const user = (req as any).user;
  const leave = get<any>('SELECT * FROM leave_requests WHERE id = ? AND status = \'pending\'', [req.params.id]);
  if (!leave) return res.json({ code: 404, message: '请假记录不存在或已处理' });
  run('UPDATE leave_requests SET status = \'approved\', approver_id = ?, updated_at = datetime(\'now\') WHERE id = ?', [user.userId, req.params.id]);

  // 扣减假期余额
  const year = new Date(leave.start_date).getFullYear();
  const days = Math.ceil((new Date(leave.end_date).getTime() - new Date(leave.start_date).getTime()) / (1000 * 60 * 60 * 24)) + 1;
  const balance = get<any>('SELECT * FROM leave_balances WHERE user_id = ? AND type = ? AND year = ?', [leave.user_id, leave.type, year]);
  if (balance) {
    run('UPDATE leave_balances SET used_days = used_days + ?, updated_at = datetime(\'now\') WHERE id = ?', [days, balance.id]);
  }

  // 发送通知给申请人
  run('INSERT INTO notifications (id, user_id, type, title, content, created_at) VALUES (?, ?, ?, ?, ?, datetime(\'now\'))',
    [uuid(), leave.user_id, 'leave_approved', '请假已批准', `您的${leave.type === 'annual' ? '年假' : leave.type === 'sick' ? '病假' : leave.type === 'personal' ? '事假' : '其他'}申请已被批准`]);

  // 记录操作日志
  run('INSERT INTO operation_logs (id, user_id, action, target_type, target_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, datetime(\'now\'))',
    [uuid(), user.userId, 'approve_leave', 'leave', req.params.id, `批准请假: ${leave.start_date} ~ ${leave.end_date}`]);

  return res.json({ code: 0, message: '已批准' });
});

router.put('/:id/reject', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  const user = (req as any).user;
  const leave = get<any>('SELECT * FROM leave_requests WHERE id = ? AND status = \'pending\'', [req.params.id]);
  if (!leave) return res.json({ code: 404, message: '请假记录不存在或已处理' });
  run('UPDATE leave_requests SET status = \'rejected\', approver_id = ?, updated_at = datetime(\'now\') WHERE id = ?', [user.userId, req.params.id]);

  // 发送通知给申请人
  run('INSERT INTO notifications (id, user_id, type, title, content, created_at) VALUES (?, ?, ?, ?, ?, datetime(\'now\'))',
    [uuid(), leave.user_id, 'leave_rejected', '请假被拒绝', `您的请假申请（${leave.start_date} ~ ${leave.end_date}）已被拒绝`]);

  // 记录操作日志
  run('INSERT INTO operation_logs (id, user_id, action, target_type, target_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, datetime(\'now\'))',
    [uuid(), user.userId, 'reject_leave', 'leave', req.params.id, `拒绝请假: ${leave.start_date} ~ ${leave.end_date}`]);

  return res.json({ code: 0, message: '已拒绝' });
});

// 导出请假记录为 Excel
router.get('/export/excel', authMiddleware, roleMiddleware('admin', 'manager'), (_req, res) => {
  const leaves = all<any>(
    `SELECT lr.*, u.name as user_name, a.name as approver_name
     FROM leave_requests lr
     LEFT JOIN users u ON lr.user_id = u.id
     LEFT JOIN users a ON lr.approver_id = a.id
     ORDER BY lr.created_at DESC`
  );

  const typeMap: Record<string, string> = { annual: '年假', sick: '病假', personal: '事假', other: '其他' };
  const statusMap: Record<string, string> = { pending: '待审批', approved: '已批准', rejected: '已拒绝' };

  const rows = leaves.map((l: any) => ({
    '员工': l.user_name || '',
    '请假类型': typeMap[l.type] || l.type,
    '开始日期': l.start_date,
    '结束日期': l.end_date,
    '原因': l.reason || '',
    '状态': statusMap[l.status] || l.status,
    '审批人': l.approver_name || '',
    '提交时间': l.created_at,
  }));

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [{ wch: 12 }, { wch: 10 }, { wch: 12 }, { wch: 12 }, { wch: 24 }, { wch: 10 }, { wch: 12 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, ws, '请假记录');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent('请假记录.xlsx')}`);
  res.send(buf);
});

// 导入请假记录（批量提交）
router.post('/import/excel', authMiddleware, (req, res) => {
  const user = (req as any).user;
  const { fileData } = req.body;
  if (!fileData) return res.json({ code: 400, message: '请选择文件' });

  try {
    const wb = XLSX.read(Buffer.from(fileData, 'base64'), { type: 'buffer' });
    const ws = wb.Sheets[wb.SheetNames.find((n: string) => !n.includes('说明')) || wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<any>(ws, { header: 1 });

    if (rows.length < 2) return res.json({ code: 400, message: '文件为空或格式不正确' });

    const headers = rows[0].map((h: string) => String(h || '').trim());
    const typeIdx = headers.findIndex((h: string) => h.includes('类型'));
    const startIdx = headers.findIndex((h: string) => h.includes('开始'));
    const endIdx = headers.findIndex((h: string) => h.includes('结束'));
    const reasonIdx = headers.findIndex((h: string) => h.includes('原因'));

    const typeReverse: Record<string, string> = { '年假': 'annual', '病假': 'sick', '事假': 'personal', '其他': 'other' };

    let imported = 0, skipped = 0;
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (!row || row.every((c: any) => !c)) continue;
      const typeRaw = String(row[typeIdx] || '').trim();
      const type = typeReverse[typeRaw] || typeRaw;
      const startDate = String(row[startIdx] || '').trim();
      const endDate = String(row[endIdx] || '').trim();
      const reason = reasonIdx >= 0 ? String(row[reasonIdx] || '').trim() : '';

      if (!type || !startDate || !endDate) { skipped++; continue; }

      const id = uuid();
      run(
        'INSERT INTO leave_requests (id, user_id, type, start_date, end_date, reason, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, \'pending\', datetime(\'now\'), datetime(\'now\'))',
        [id, user.userId, type, startDate, endDate, reason || null]
      );
      imported++;
    }

    return res.json({ code: 0, message: `导入成功：${imported} 条，跳过 ${skipped} 条`, data: { imported, skipped } });
  } catch (e: any) {
    return res.json({ code: 500, message: '文件解析失败: ' + e.message });
  }
});

export default router;
