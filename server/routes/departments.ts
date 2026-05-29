import { Router } from 'express';
import { authMiddleware, roleMiddleware } from '../auth.js';
import { all, get, run } from '../db.js';
import { v4 as uuid } from 'uuid';
import * as XLSX from 'xlsx';

const router = Router();

router.get('/', authMiddleware, (_req, res) => {
  const departments = all<any>('SELECT * FROM departments ORDER BY created_at');
  const users = all<any>('SELECT id, name, department_id FROM users WHERE status = \'active\'');
  const deptMap = new Map(departments.map((d: any) => [d.id, { ...d, members: [] as any[], children: [] as any[] }]));
  users.forEach((u: any) => { if (u.department_id && deptMap.has(u.department_id)) deptMap.get(u.department_id).members.push(u); });
  const tree: any[] = [];
  deptMap.forEach((d) => { if (d.parent_id && deptMap.has(d.parent_id)) { deptMap.get(d.parent_id).children.push(d); } else { tree.push(d); } });
  res.json({ code: 0, data: tree });
});

// 导出部门为 JSON（必须在 /:id 之前注册）
router.get('/export/json', authMiddleware, (_req, res) => {
  const departments = all<any>('SELECT id, name, description, manager_id, parent_id, max_consecutive_days, min_rest_hours, min_weekly_rest, night_shift_rest, fair_night_shift, created_at FROM departments ORDER BY created_at');
  res.json({ code: 0, data: departments });
});

// 导入部门 JSON
router.post('/import/json', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  try {
    const { data } = req.body;
    if (!Array.isArray(data)) return res.json({ code: 400, message: '数据格式错误，需要数组' });

    const existing = all<any>('SELECT name FROM departments');
    const existingNames = new Set(existing.map((d: any) => d.name));

    let created = 0;
    let skipped = 0;

    // 第一轮：创建所有部门（暂不关联 parent_id）
    const idMap = new Map<string, string>();
    for (const dept of data) {
      if (!dept.name || typeof dept.name !== 'string') { skipped++; continue; }
      if (existingNames.has(dept.name)) { skipped++; continue; }

      const newId = uuid();
      idMap.set(dept.id || dept.name, newId);
      run(
        'INSERT INTO departments (id, name, description, manager_id, parent_id, created_at) VALUES (?, ?, ?, ?, ?, datetime(\'now\'))',
        [newId, dept.name, dept.description || null, dept.manager_id || null, null]
      );
      existingNames.add(dept.name);
      created++;
    }

    // 第二轮：更新 parent_id
    for (const dept of data) {
      if (!dept.parent_id) continue;
      const newId = idMap.get(dept.id || dept.name);
      const newParentId = idMap.get(dept.parent_id);
      if (newId && newParentId) {
        run('UPDATE departments SET parent_id = ? WHERE id = ?', [newParentId, newId]);
      }
    }

    return res.json({ code: 0, message: `导入完成：成功 ${created} 个，跳过 ${skipped} 个` });
  } catch (e: any) {
    return res.json({ code: 500, message: e.message });
  }
});

// 导出部门为 Excel
router.get('/export/excel', authMiddleware, (_req, res) => {
  try {
    const depts = all<any>('SELECT d.name, d.description, p.name as parent_name, d.max_consecutive_days, d.min_rest_hours, d.min_weekly_rest, d.night_shift_rest, d.fair_night_shift FROM departments d LEFT JOIN departments p ON d.parent_id = p.id ORDER BY d.created_at');

    const rows = depts.map(d => ({
      '部门名称': d.name,
      '描述': d.description || '',
      '上级部门': d.parent_name || '',
      '最大连续工作': d.max_consecutive_days ?? 6,
      '最少休息时间(h)': d.min_rest_hours ?? 12,
      '每周最少休息': d.min_weekly_rest ?? 2,
      '夜班后休息(h)': d.night_shift_rest ?? 12,
      '公平分配夜班': d.fair_night_shift ? '是' : '否',
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '部门列表');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent('部门列表.xlsx')}`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buf);
  } catch (e: any) {
    res.json({ code: 500, message: e.message });
  }
});

// 导入部门 Excel
router.post('/import/excel', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  try {
    const { fileData } = req.body;
    if (!fileData) return res.json({ code: 400, message: '请上传Excel文件' });

    const buf = Buffer.from(fileData, 'base64');
    const wb = XLSX.read(buf, { type: 'buffer' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<any>(ws);

    if (!rows.length) return res.json({ code: 400, message: 'Excel文件为空' });

    const existing = all<any>('SELECT name FROM departments');
    const existingNames = new Set(existing.map((d: any) => d.name));

    let created = 0;
    let skipped = 0;
    const idMap = new Map<string, string>();

    // 第一轮：创建所有部门
    for (const row of rows) {
      const name = row['部门名称'] || row['name'];
      if (!name || typeof name !== 'string') { skipped++; continue; }
      if (existingNames.has(name)) { skipped++; continue; }

      const newId = uuid();
      idMap.set(name, newId);
      const desc = row['描述'] || row['description'] || null;
      const maxDays = row['最大连续工作'] ?? row['max_consecutive_days'] ?? 6;
      const minRest = row['最少休息时间(h)'] ?? row['min_rest_hours'] ?? 12;
      const minWeek = row['每周最少休息'] ?? row['min_weekly_rest'] ?? 2;
      const nightRest = row['夜班后休息(h)'] ?? row['night_shift_rest'] ?? 12;
      const fairNight = (row['公平分配夜班'] === '是' || row['fair_night_shift'] === 1 || row['fair_night_shift'] === '1') ? 1 : 0;

      run(
        `INSERT INTO departments (id, name, description, parent_id, max_consecutive_days, min_rest_hours, min_weekly_rest, night_shift_rest, fair_night_shift, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
        [newId, name, desc, null, maxDays, minRest, minWeek, nightRest, fairNight]
      );
      existingNames.add(name);
      created++;
    }

    // 第二轮：设置上级部门
    for (const row of rows) {
      const name = row['部门名称'] || row['name'];
      const parentName = row['上级部门'] || row['parent_name'];
      if (!parentName) continue;
      const newId = idMap.get(name);
      const parentId = idMap.get(parentName);
      if (newId && parentId) {
        run('UPDATE departments SET parent_id = ? WHERE id = ?', [parentId, newId]);
      }
    }

    return res.json({ code: 0, message: `导入完成：成功 ${created} 个，跳过 ${skipped} 个` });
  } catch (e: any) {
    return res.json({ code: 500, message: e.message });
  }
});

router.get('/:id', authMiddleware, (req, res) => {
  const dept = get('SELECT * FROM departments WHERE id = ?', [req.params.id]);
  if (!dept) return res.json({ code: 404, message: '部门不存在' });
  return res.json({ code: 0, data: dept });
});

router.post('/', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  const { name, description, manager_id, parent_id, max_consecutive_days, min_rest_hours, min_weekly_rest, night_shift_rest, fair_night_shift } = req.body;
  if (!name) return res.json({ code: 400, message: '部门名称不能为空' });
  const id = uuid();
  run(
    'INSERT INTO departments (id, name, description, manager_id, parent_id, max_consecutive_days, min_rest_hours, min_weekly_rest, night_shift_rest, fair_night_shift, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime(\'now\'))',
    [id, name, description || null, manager_id || null, parent_id || null, max_consecutive_days || 6, min_rest_hours || 12, min_weekly_rest || 2, night_shift_rest || 12, fair_night_shift ? 1 : 0]
  );
  return res.json({ code: 0, message: '创建成功', data: { id } });
});

router.put('/:id', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  const { name, description, manager_id, parent_id, max_consecutive_days, min_rest_hours, min_weekly_rest, night_shift_rest, fair_night_shift } = req.body;
  run(
    'UPDATE departments SET name=COALESCE(?,name), description=COALESCE(?,description), manager_id=COALESCE(?,manager_id), parent_id=COALESCE(?,parent_id), max_consecutive_days=COALESCE(?,max_consecutive_days), min_rest_hours=COALESCE(?,min_rest_hours), min_weekly_rest=COALESCE(?,min_weekly_rest), night_shift_rest=COALESCE(?,night_shift_rest), fair_night_shift=COALESCE(?,fair_night_shift) WHERE id = ?',
    [name || null, description || null, manager_id || null, parent_id || null, max_consecutive_days || null, min_rest_hours || null, min_weekly_rest || null, night_shift_rest || null, fair_night_shift !== undefined ? (fair_night_shift ? 1 : 0) : null, req.params.id]
  );
  res.json({ code: 0, message: '更新成功' });
});

router.delete('/:id', authMiddleware, roleMiddleware('admin'), (req, res) => {
  const members = get<any>('SELECT COUNT(*) as count FROM users WHERE department_id = ? AND status = \'active\'', [req.params.id]);
  if (members?.count > 0) return res.json({ code: 400, message: '该部门下还有员工，无法删除' });
  run('DELETE FROM departments WHERE id = ?', [req.params.id]);
  return res.json({ code: 0, message: '删除成功' });
});

router.get('/:id/members', authMiddleware, (req, res) => {
  const members = all('SELECT id, username, name, role, email, phone, avatar, status FROM users WHERE department_id = ? ORDER BY name', [req.params.id]);
  res.json({ code: 0, data: members });
});

export default router;
