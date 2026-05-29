import { Router } from 'express';
import { authMiddleware, roleMiddleware, hashPassword } from '../auth.js';
import { all, get, run } from '../db.js';
import { v4 as uuid } from 'uuid';
import * as XLSX from 'xlsx';

const router = Router();

router.get('/', authMiddleware, (req, res) => {
  const { department_id, role, status, keyword, page = '1', pageSize = '20' } = req.query;
  const conditions: string[] = ['1=1'];
  const params: any[] = [];

  if (department_id) { conditions.push('department_id = ?'); params.push(department_id); }
  if (role) { conditions.push('role = ?'); params.push(role); }
  if (status) { conditions.push('status = ?'); params.push(status); }
  if (keyword) { conditions.push('(name LIKE ? OR username LIKE ? OR email LIKE ?)'); params.push(`%${keyword}%`, `%${keyword}%`, `%${keyword}%`); }

  const where = conditions.join(' AND ');
  const total = get<any>(`SELECT COUNT(*) as count FROM users WHERE ${where}`, params)?.count || 0;

  const offset = (parseInt(page as string) - 1) * parseInt(pageSize as string);
  const users = all(
    `SELECT id, username, role, name, email, phone, department_id, avatar, status, created_at, updated_at FROM users WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    [...params, parseInt(pageSize as string), offset]
  );

  res.json({ code: 0, data: { list: users, total, page: parseInt(page as string), pageSize: parseInt(pageSize as string) } });
});

// 导出员工为 JSON（必须在 /:id 之前注册）
router.get('/export/json', authMiddleware, (req, res) => {
  const { department_id, role, status } = req.query;
  const conditions: string[] = ['1=1'];
  const params: any[] = [];

  if (department_id) { conditions.push('department_id = ?'); params.push(department_id); }
  if (role) { conditions.push('role = ?'); params.push(role); }
  if (status) { conditions.push('status = ?'); params.push(status); }

  const where = conditions.join(' AND ');
  const users = all<any>(
    `SELECT username, name, role, email, phone, department_id, status FROM users WHERE ${where} ORDER BY created_at`,
    params
  );
  res.json({ code: 0, data: users });
});

// 导入员工 JSON
router.post('/import/json', authMiddleware, roleMiddleware('admin', 'manager'), async (req, res) => {
  try {
    const { data, defaultPassword } = req.body;
    if (!Array.isArray(data)) return res.json({ code: 400, message: '数据格式错误，需要数组' });

    const password = defaultPassword || '123456';
    const existing = all<any>('SELECT username FROM users');
    const existingUsernames = new Set(existing.map((u: any) => u.username));

    let created = 0;
    let skipped = 0;

    for (const user of data) {
      if (!user.username || !user.name) { skipped++; continue; }
      if (existingUsernames.has(user.username)) { skipped++; continue; }

      const id = uuid();
      const passwordHash = await hashPassword(user.password || password);
      run(
        'INSERT INTO users (id, username, password_hash, role, name, email, phone, department_id, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime(\'now\'), datetime(\'now\'))',
        [id, user.username, passwordHash, user.role || 'employee', user.name, user.email || null, user.phone || null, user.department_id || null, user.status || 'active']
      );
      existingUsernames.add(user.username);
      created++;
    }

    return res.json({ code: 0, message: `导入完成：成功 ${created} 个，跳过 ${skipped} 个` });
  } catch (e: any) {
    return res.json({ code: 500, message: e.message });
  }
});

// 导出员工为 Excel
router.get('/export/excel', authMiddleware, (req, res) => {
  try {
    const { department_id, role, status } = req.query;
    const conditions: string[] = ['1=1'];
    const params: any[] = [];
    if (department_id) { conditions.push('department_id = ?'); params.push(department_id); }
    if (role) { conditions.push('role = ?'); params.push(role); }
    if (status) { conditions.push('status = ?'); params.push(status); }
    const where = conditions.join(' AND ');

    const users = all<any>(
      `SELECT u.username, u.name, u.role, u.email, u.phone, d.name as department_name, u.status
       FROM users u LEFT JOIN departments d ON u.department_id = d.id
       WHERE ${where} ORDER BY u.created_at`,
      params
    );

    const rows = users.map(u => ({
      '用户名': u.username,
      '姓名': u.name,
      '角色': u.role,
      '邮箱': u.email || '',
      '电话': u.phone || '',
      '部门': u.department_name || '',
      '状态': u.status,
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '员工列表');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent('员工列表.xlsx')}`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buf);
  } catch (e: any) {
    res.json({ code: 500, message: e.message });
  }
});

// 导入员工 Excel
router.post('/import/excel', authMiddleware, roleMiddleware('admin', 'manager'), async (req, res) => {
  try {
    const { fileData, defaultPassword } = req.body;
    if (!fileData) return res.json({ code: 400, message: '请上传Excel文件' });

    const buf = Buffer.from(fileData, 'base64');
    const wb = XLSX.read(buf, { type: 'buffer' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<any>(ws);

    if (!rows.length) return res.json({ code: 400, message: 'Excel文件为空' });

    const defaultPwd = defaultPassword || '123456';
    const existing = all<any>('SELECT username FROM users');
    const existingUsernames = new Set(existing.map((u: any) => u.username));

    let created = 0;
    let skipped = 0;

    for (const row of rows) {
      const username = row['用户名'] || row['username'];
      const name = row['姓名'] || row['name'];
      if (!username || !name) { skipped++; continue; }
      if (existingUsernames.has(username)) { skipped++; continue; }

      const id = uuid();
      // 优先使用行内密码，否则使用上传时的默认密码
      const rowPwd = row['密码'] || row['password'];
      const pwdHash = await hashPassword(rowPwd || defaultPwd);
      const role = row['角色'] || row['role'] || 'employee';
      const email = row['邮箱'] || row['email'] || null;
      const phone = row['电话'] || row['phone'] || null;
      // 兼容模板列名"部门"和"部门名称"
      const deptName = row['部门'] || row['部门名称'] || row['department_name'] || null;
      let deptId = null;
      if (deptName) {
        const dept = get<{ id: string }>('SELECT id FROM departments WHERE name = ?', [deptName]);
        if (dept) deptId = dept.id;
      }
      const status = row['状态'] || row['status'] || 'active';

      run(
        `INSERT INTO users (id, username, password_hash, role, name, email, phone, department_id, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
        [id, username, pwdHash, role, name, email, phone, deptId, status]
      );
      existingUsernames.add(username);
      created++;
    }

    return res.json({ code: 0, message: `导入完成：成功 ${created} 个，跳过 ${skipped} 个` });
  } catch (e: any) {
    return res.json({ code: 500, message: e.message });
  }
});

router.get('/:id', authMiddleware, (req, res) => {
  const user = get<any>('SELECT id, username, role, name, email, phone, department_id, avatar, status, created_at, updated_at FROM users WHERE id = ?', [req.params.id]);
  if (!user) return res.json({ code: 404, message: '用户不存在' });
  return res.json({ code: 0, data: user });
});

router.post('/', authMiddleware, roleMiddleware('admin', 'manager'), async (req, res) => {
  try {
    const { username, password, name, role = 'employee', email, phone, department_id } = req.body;
    if (!username || !password || !name) {
      return res.json({ code: 400, message: '用户名、密码和姓名为必填项' });
    }
    const existing = get('SELECT id FROM users WHERE username = ?', [username]);
    if (existing) return res.json({ code: 400, message: '用户名已存在' });
    const id = uuid();
    const passwordHash = await hashPassword(password);
    run(
      'INSERT INTO users (id, username, password_hash, role, name, email, phone, department_id, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, \'active\', datetime(\'now\'), datetime(\'now\'))',
      [id, username, passwordHash, role, name, email || null, phone || null, department_id || null]
    );
    return res.json({ code: 0, message: '创建成功', data: { id } });
  } catch (e: any) {
    return res.json({ code: 500, message: e.message });
  }
});

router.put('/:id', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  const { name, email, phone, department_id, role, status, avatar } = req.body;
  const existing = get('SELECT id FROM users WHERE id = ?', [req.params.id]);
  if (!existing) return res.json({ code: 404, message: '用户不存在' });
  run(
    'UPDATE users SET name=COALESCE(?,name), email=COALESCE(?,email), phone=COALESCE(?,phone), department_id=COALESCE(?,department_id), role=COALESCE(?,role), status=COALESCE(?,status), avatar=COALESCE(?,avatar), updated_at=datetime(\'now\') WHERE id = ?',
    [name || null, email || null, phone || null, department_id || null, role || null, status || null, avatar || null, req.params.id]
  );
  return res.json({ code: 0, message: '更新成功' });
});

router.delete('/:id', authMiddleware, roleMiddleware('admin'), (req, res) => {
  run('UPDATE users SET status = \'inactive\', updated_at = datetime(\'now\') WHERE id = ?', [req.params.id]);
  res.json({ code: 0, message: '已停用该用户' });
});

// 永久删除用户
router.delete('/:id/permanent', authMiddleware, roleMiddleware('admin'), (req, res) => {
  const user = get<any>('SELECT id, username FROM users WHERE id = ?', [req.params.id]);
  if (!user) {
    res.json({ code: 1, message: '用户不存在' });
    return;
  }
  if (user.username === 'admin') {
    res.json({ code: 1, message: '不能删除管理员账户' });
    return;
  }
  run('DELETE FROM schedules WHERE user_id = ?', [req.params.id]);
  run('DELETE FROM leave_requests WHERE user_id = ?', [req.params.id]);
  run('DELETE FROM users WHERE id = ?', [req.params.id]);
  res.json({ code: 0, message: '已永久删除该用户' });
});

export default router;
