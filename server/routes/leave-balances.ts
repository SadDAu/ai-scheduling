import { Router } from 'express';
import { authMiddleware, roleMiddleware } from '../auth.js';
import { all, get, run, transaction } from '../db.js';
import { v4 as uuid } from 'uuid';
import * as XLSX from 'xlsx';

const router = Router();

// 获取假期余额列表
router.get('/', authMiddleware, (req, res) => {
  const user = (req as any).user;
  const { user_id, year, department_id } = req.query;
  const conditions: string[] = ['1=1'];
  const params: any[] = [];

  // 普通员工只能看自己的
  if (user.role === 'employee') {
    conditions.push('lb.user_id = ?');
    params.push(user.userId);
  } else if (user_id) {
    conditions.push('lb.user_id = ?');
    params.push(user_id);
  }

  if (year) {
    conditions.push('lb.year = ?');
    params.push(parseInt(year as string));
  } else {
    conditions.push('lb.year = ?');
    params.push(new Date().getFullYear());
  }

  if (department_id) {
    conditions.push('u.department_id = ?');
    params.push(department_id);
  }

  const where = conditions.join(' AND ');
  const list = all<any>(
    `SELECT lb.*, u.name as user_name, u.department_id, d.name as department_name
     FROM leave_balances lb
     LEFT JOIN users u ON lb.user_id = u.id
     LEFT JOIN departments d ON u.department_id = d.id
     WHERE ${where}
     ORDER BY u.name, lb.type`,
    params
  );
  res.json({ code: 0, data: list });
});

// 获取单个员工的余额汇总
router.get('/summary/:userId', authMiddleware, (req, res) => {
  const user = (req as any).user;
  const targetUserId = req.params.userId;

  // 普通员工只能看自己的
  if (user.role === 'employee' && user.userId !== targetUserId) {
    return res.json({ code: 403, message: '无权查看' });
  }

  const year = parseInt(req.query.year as string) || new Date().getFullYear();
  const balances = all<any>(
    `SELECT * FROM leave_balances WHERE user_id = ? AND year = ?`,
    [targetUserId, year]
  );

  // 计算已使用天数（从请假记录中统计）
  const summary = balances.map((b: any) => {
    const used = get<any>(
      `SELECT COALESCE(SUM(
        CAST(julianday(end_date) - julianday(start_date) + 1 AS INTEGER)
      ), 0) as days
       FROM leave_requests
       WHERE user_id = ? AND type = ? AND status = 'approved'
       AND start_date >= ? AND end_date <= ?`,
      [targetUserId, b.type, `${year}-01-01`, `${year}-12-31`]
    );
    return {
      ...b,
      used_days: used?.days || 0,
      remaining_days: b.total_days - b.used_days,
    };
  });

  return res.json({ code: 0, data: summary });
});

// 初始化/设置员工假期余额
router.post('/', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  const { user_id, type, total_days, year, note } = req.body;
  if (!user_id || !type || total_days === undefined) {
    return res.json({ code: 400, message: '请填写完整信息' });
  }

  const targetYear = year || new Date().getFullYear();
  const existing = get<any>(
    'SELECT id FROM leave_balances WHERE user_id = ? AND type = ? AND year = ?',
    [user_id, type, targetYear]
  );

  if (existing) {
    run(
      'UPDATE leave_balances SET total_days = ?, note = ?, updated_at = datetime(\'now\') WHERE id = ?',
      [total_days, note || null, existing.id]
    );
    return res.json({ code: 0, message: '余额已更新' });
  } else {
    const id = uuid();
    run(
      `INSERT INTO leave_balances (id, user_id, type, year, total_days, used_days, note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 0, ?, datetime('now'), datetime('now'))`,
      [id, user_id, type, targetYear, total_days, note || null]
    );
    return res.json({ code: 0, message: '余额已设置', data: { id } });
  }
});

// 批量初始化（为所有员工设置默认余额）
router.post('/batch-init', authMiddleware, roleMiddleware('admin'), (req, res) => {
  const { year, defaults } = req.body;
  // defaults: [{ type: 'annual', total_days: 10 }, { type: 'sick', total_days: 5 }]
  if (!defaults || !Array.isArray(defaults)) {
    return res.json({ code: 400, message: '请提供默认余额配置' });
  }

  const targetYear = year || new Date().getFullYear();
  const users = all<any>('SELECT id FROM users WHERE status = \'active\' AND role != \'admin\'');

  let created = 0;
  transaction(() => {
    for (const u of users) {
      for (const d of defaults) {
        const existing = get<any>(
          'SELECT id FROM leave_balances WHERE user_id = ? AND type = ? AND year = ?',
          [u.id, d.type, targetYear]
        );
        if (!existing) {
          const id = uuid();
          run(
            `INSERT INTO leave_balances (id, user_id, type, year, total_days, used_days, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, 0, datetime('now'), datetime('now'))`,
            [id, u.id, d.type, targetYear, d.total_days]
          );
          created++;
        }
      }
    }
  });

  return res.json({ code: 0, message: `已初始化 ${created} 条余额记录` });
});

// 手动调整余额
router.put('/:id', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  const { total_days, used_days, note } = req.body;
  const balance = get<any>('SELECT * FROM leave_balances WHERE id = ?', [req.params.id]);
  if (!balance) return res.json({ code: 404, message: '记录不存在' });
  const updates: string[] = [];
  const params: any[] = [];
  if (total_days !== undefined) { updates.push('total_days = ?'); params.push(total_days); }
  if (used_days !== undefined) { updates.push('used_days = ?'); params.push(used_days); }
  if (note !== undefined) { updates.push('note = ?'); params.push(note); }
  updates.push('updated_at = datetime(\'now\')');
  params.push(req.params.id);
  run(`UPDATE leave_balances SET ${updates.join(', ')} WHERE id = ?`, params);
  return res.json({ code: 0, message: '调整成功' });
});

// 删除余额记录
router.delete('/:id', authMiddleware, roleMiddleware('admin'), (req, res) => {
  const balance = get<any>('SELECT * FROM leave_balances WHERE id = ?', [req.params.id]);
  if (!balance) return res.json({ code: 404, message: '记录不存在' });
  run('DELETE FROM leave_balances WHERE id = ?', [req.params.id]);
  return res.json({ code: 0, message: '已删除' });
});

// 导出假期余额为 Excel
router.get('/export/excel', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  const { year } = req.query;
  const y = parseInt(year as string) || new Date().getFullYear();

  const list = all<any>(
    `SELECT lb.*, u.name as user_name, d.name as department_name
     FROM leave_balances lb
     LEFT JOIN users u ON lb.user_id = u.id
     LEFT JOIN departments d ON u.department_id = d.id
     WHERE lb.year = ?
     ORDER BY u.name, lb.type`,
    [y]
  );

  const typeMap: Record<string, string> = { annual: '年假', sick: '病假', personal: '事假', other: '其他' };
  const rows = list.map((b: any) => ({
    '员工': b.user_name || '',
    '部门': b.department_name || '',
    '假期类型': typeMap[b.type] || b.type,
    '年份': b.year,
    '总额度(天)': b.total_days,
    '已使用(天)': b.used_days,
    '剩余(天)': b.total_days - b.used_days,
    '备注': b.note || '',
  }));

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [{ wch: 12 }, { wch: 12 }, { wch: 10 }, { wch: 8 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, ws, '假期余额');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent('假期余额.xlsx')}`);
  res.send(buf);
});

// 导入假期余额
router.post('/import/excel', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  const { fileData } = req.body;
  if (!fileData) return res.json({ code: 400, message: '请选择文件' });

  try {
    const wb = XLSX.read(Buffer.from(fileData, 'base64'), { type: 'buffer' });
    const ws = wb.Sheets[wb.SheetNames.find((n: string) => !n.includes('说明')) || wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<any>(ws, { header: 1 });

    if (rows.length < 2) return res.json({ code: 400, message: '文件为空' });

    const headers = rows[0].map((h: string) => String(h || '').trim());
    const userIdx = headers.findIndex((h: string) => h === '员工' || h.includes('姓名') || h.includes('员工'));
    const typeIdx = headers.findIndex((h: string) => h.includes('类型'));
    const totalIdx = headers.findIndex((h: string) => h.includes('总额') || h.includes('额度'));
    const noteIdx = headers.findIndex((h: string) => h.includes('备注'));

    const typeReverse: Record<string, string> = { '年假': 'annual', '病假': 'sick', '事假': 'personal', '其他': 'other' };
    const y = new Date().getFullYear();

    let imported = 0, skipped = 0;
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (!row || row.every((c: any) => !c)) continue;
      const userName = String(row[userIdx] || '').trim();
      const typeRaw = String(row[typeIdx] || '').trim();
      const type = typeReverse[typeRaw] || typeRaw;
      const totalDays = parseInt(String(row[totalIdx] || '0').trim()) || 0;
      const note = noteIdx >= 0 ? String(row[noteIdx] || '').trim() : '';

      if (!userName || !type || !totalDays) { skipped++; continue; }

      const user = get<any>('SELECT id FROM users WHERE name = ?', [userName]);
      if (!user) { skipped++; continue; }

      const existing = get<any>('SELECT id FROM leave_balances WHERE user_id = ? AND type = ? AND year = ?', [user.id, type, y]);
      if (existing) {
        run('UPDATE leave_balances SET total_days = ?, note = ?, updated_at = datetime(\'now\') WHERE id = ?', [totalDays, note || null, existing.id]);
      } else {
        const id = uuid();
        run('INSERT INTO leave_balances (id, user_id, type, year, total_days, used_days, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, datetime(\'now\'), datetime(\'now\'))',
          [id, user.id, type, y, totalDays, note || null]);
      }
      imported++;
    }

    return res.json({ code: 0, message: `导入成功：${imported} 条，跳过 ${skipped} 条`, data: { imported, skipped } });
  } catch (e: any) {
    return res.json({ code: 500, message: '文件解析失败: ' + e.message });
  }
});

export default router;
