import { Router } from 'express';
import { authMiddleware, roleMiddleware } from '../auth.js';
import { all, get, run } from '../db.js';
import { v4 as uuid } from 'uuid';
import * as XLSX from 'xlsx';

const router = Router();

router.get('/', authMiddleware, (req, res) => {
  const { department_id } = req.query;
  const params: any[] = [];
  let sql = 'SELECT * FROM shifts WHERE 1=1';
  if (department_id) { sql += ' AND (department_id = ? OR department_id IS NULL)'; params.push(department_id); }
  sql += ' ORDER BY start_time';
  const shifts = all(sql, params);
  res.json({ code: 0, data: shifts });
});

router.get('/:id', authMiddleware, (req, res) => {
  const shift = get('SELECT * FROM shifts WHERE id = ?', [req.params.id]);
  if (!shift) return res.json({ code: 404, message: '班次不存在' });
  return res.json({ code: 0, data: shift });
});

router.post('/', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  const { name, start_time, end_time, color, is_night_shift, department_id } = req.body;
  if (!name || !start_time || !end_time) return res.json({ code: 400, message: '班次名称、开始时间和结束时间为必填' });
  const id = uuid();
  run('INSERT INTO shifts (id, name, start_time, end_time, color, is_night_shift, department_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, datetime(\'now\'))',
    [id, name, start_time, end_time, color || '#0052D9', is_night_shift ? 1 : 0, department_id || null]);
  return res.json({ code: 0, message: '创建成功', data: { id } });
});

router.put('/:id', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  const { name, start_time, end_time, color, is_night_shift, department_id } = req.body;
  run('UPDATE shifts SET name=COALESCE(?,name), start_time=COALESCE(?,start_time), end_time=COALESCE(?,end_time), color=COALESCE(?,color), is_night_shift=COALESCE(?,is_night_shift), department_id=COALESCE(?,department_id) WHERE id = ?',
    [name || null, start_time || null, end_time || null, color || null, is_night_shift !== undefined ? (is_night_shift ? 1 : 0) : null, department_id || null, req.params.id]);
  res.json({ code: 0, message: '更新成功' });
});

router.delete('/:id', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  const inUse = get<any>('SELECT COUNT(*) as count FROM schedules WHERE shift_id = ?', [req.params.id]);
  if (inUse?.count > 0) return res.json({ code: 400, message: '该班次正在使用中，无法删除' });
  run('DELETE FROM shifts WHERE id = ?', [req.params.id]);
  return res.json({ code: 0, message: '删除成功' });
});

// 导出班次为 Excel
router.get('/export/excel', authMiddleware, (_req, res) => {
  const shifts = all<any>('SELECT s.*, d.name as department_name FROM shifts s LEFT JOIN departments d ON s.department_id = d.id ORDER BY s.start_time');

  const rows = shifts.map((s: any) => ({
    '班次名称': s.name,
    '开始时间': s.start_time,
    '结束时间': s.end_time,
    '颜色': s.color || '#0052D9',
    '是否夜班': s.is_night_shift ? '是' : '否',
    '所属部门': s.department_name || '',
  }));

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [{ wch: 14 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, ws, '班次列表');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent('班次列表.xlsx')}`);
  res.send(buf);
});

// 导入班次
router.post('/import/excel', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  const { fileData } = req.body;
  if (!fileData) return res.json({ code: 400, message: '请选择文件' });

  try {
    const wb = XLSX.read(Buffer.from(fileData, 'base64'), { type: 'buffer' });
    const ws = wb.Sheets[wb.SheetNames.find((n: string) => !n.includes('说明')) || wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<any>(ws, { header: 1 });

    if (rows.length < 2) return res.json({ code: 400, message: '文件为空' });

    const headers = rows[0].map((h: string) => String(h || '').trim());
    const nameIdx = headers.findIndex((h: string) => h.includes('名称'));
    const startIdx = headers.findIndex((h: string) => h.includes('开始'));
    const endIdx = headers.findIndex((h: string) => h.includes('结束'));
    const colorIdx = headers.findIndex((h: string) => h.includes('颜色'));
    const nightIdx = headers.findIndex((h: string) => h.includes('夜班') || h.includes('晚班'));
    const deptIdx = headers.findIndex((h: string) => h.includes('部门'));

    let imported = 0, skipped = 0;
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (!row || row.every((c: any) => !c)) continue;
      const name = String(row[nameIdx] || '').trim();
      const startTime = String(row[startIdx] || '').trim();
      const endTime = String(row[endIdx] || '').trim();
      const color = colorIdx >= 0 ? String(row[colorIdx] || '').trim() || '#0052D9' : '#0052D9';
      const nightRaw = nightIdx >= 0 ? String(row[nightIdx] || '').trim() : '';
      const isNight = nightRaw === '是' || nightRaw === '1' || nightRaw === 'true';
      const deptName = deptIdx >= 0 ? String(row[deptIdx] || '').trim() : '';

      if (!name || !startTime || !endTime) { skipped++; continue; }

      let departmentId = null;
      if (deptName) {
        const dept = get<any>('SELECT id FROM departments WHERE name = ?', [deptName]);
        if (dept) departmentId = dept.id;
      }

      // 检查是否已存在同名班次
      const existing = get<any>('SELECT id FROM shifts WHERE name = ? AND start_time = ? AND end_time = ?', [name, startTime, endTime]);
      if (existing) { skipped++; continue; }

      const id = uuid();
      run(
        'INSERT INTO shifts (id, name, start_time, end_time, color, is_night_shift, department_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, datetime(\'now\'))',
        [id, name, startTime, endTime, color, isNight ? 1 : 0, departmentId]
      );
      imported++;
    }

    return res.json({ code: 0, message: `导入成功：${imported} 条，跳过 ${skipped} 条`, data: { imported, skipped } });
  } catch (e: any) {
    return res.json({ code: 500, message: '文件解析失败: ' + e.message });
  }
});

export default router;
