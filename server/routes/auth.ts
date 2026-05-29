import { Router } from 'express';
import { hashPassword, comparePassword, generateToken, authMiddleware, verifyToken } from '../auth.js';
import { get, run } from '../db.js';
import { v4 as uuid } from 'uuid';

const router = Router();

router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.json({ code: 400, message: '用户名和密码不能为空' });
    }
    const user = get<any>('SELECT * FROM users WHERE username = ? AND status = \'active\'', [username]);
    if (!user) {
      return res.json({ code: 401, message: '用户名或密码错误' });
    }
    const valid = await comparePassword(password, user.password_hash);
    if (!valid) {
      return res.json({ code: 401, message: '用户名或密码错误' });
    }
    const token = generateToken({ userId: user.id, username: user.username, role: user.role });
    return res.json({
      code: 0,
      message: '登录成功',
      data: {
        token,
        user: { id: user.id, username: user.username, name: user.name, role: user.role, email: user.email, phone: user.phone, department_id: user.department_id, avatar: user.avatar },
      },
    });
  } catch (e: any) {
    return res.json({ code: 500, message: e.message });
  }
});

router.post('/register', authMiddleware, async (req, res) => {
  try {
    const user = (req as any).user;
    if (user.role !== 'admin') {
      return res.json({ code: 403, message: '仅管理员可创建用户' });
    }
    const { username, password, name, role = 'employee', email, phone, department_id } = req.body;
    if (!username || !password || !name) {
      return res.json({ code: 400, message: '用户名、密码和姓名为必填项' });
    }
    const existing = get('SELECT id FROM users WHERE username = ?', [username]);
    if (existing) {
      return res.json({ code: 400, message: '用户名已存在' });
    }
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

router.get('/me', authMiddleware, (req, res) => {
  const user = (req as any).user;
  const dbUser = get<any>('SELECT id, username, name, role, email, phone, department_id, avatar, status FROM users WHERE id = ?', [user.userId]);
  if (!dbUser) {
    return res.json({ code: 404, message: '用户不存在' });
  }
  return res.json({ code: 0, data: dbUser });
});

router.put('/password', authMiddleware, async (req, res) => {
  try {
    const user = (req as any).user;
    const { oldPassword, newPassword } = req.body;
    if (!oldPassword || !newPassword) {
      return res.json({ code: 400, message: '请输入旧密码和新密码' });
    }
    const dbUser = get<any>('SELECT password_hash FROM users WHERE id = ?', [user.userId]);
    if (!dbUser) return res.json({ code: 404, message: '用户不存在' });
    const valid = await comparePassword(oldPassword, dbUser.password_hash);
    if (!valid) return res.json({ code: 400, message: '旧密码错误' });
    const hash = await hashPassword(newPassword);
    run('UPDATE users SET password_hash = ?, updated_at = datetime(\'now\') WHERE id = ?', [hash, user.userId]);
    return res.json({ code: 0, message: '密码修改成功' });
  } catch (e: any) {
    return res.json({ code: 500, message: e.message });
  }
});

router.post('/refresh', authMiddleware, (req, res) => {
  const user = (req as any).user;
  const token = generateToken({ userId: user.userId, username: user.username, role: user.role });
  res.json({ code: 0, data: { token } });
});

export default router;
