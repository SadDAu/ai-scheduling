import { Router } from 'express';
import { authMiddleware, roleMiddleware } from '../auth.js';
import { all, get } from '../db.js';
import * as XLSX from 'xlsx';

const router = Router();

// 获取操作日志列表
router.get('/', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  const { user_id, action, target_type, start_date, end_date, page = '1', pageSize = '20' } = req.query;
  const conditions: string[] = ['1=1'];
  const params: any[] = [];

  if (user_id) { conditions.push('ol.user_id = ?'); params.push(user_id); }
  if (action) { conditions.push('ol.action = ?'); params.push(action); }
  if (target_type) { conditions.push('ol.target_type = ?'); params.push(target_type); }
  if (start_date) { conditions.push('ol.created_at >= ?'); params.push(start_date); }
  if (end_date) { conditions.push('ol.created_at <= ?'); params.push(end_date + ' 23:59:59'); }

  const where = conditions.join(' AND ');
  const total = get<any>(`SELECT COUNT(*) as count FROM operation_logs ol WHERE ${where}`, params)?.count || 0;
  const offset = (parseInt(page as string) - 1) * parseInt(pageSize as string);

  const logs = all<any>(
    `SELECT ol.*, u.name as user_name
     FROM operation_logs ol
     LEFT JOIN users u ON ol.user_id = u.id
     WHERE ${where}
     ORDER BY ol.created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, parseInt(pageSize as string), offset]
  );

  res.json({ code: 0, data: { list: logs, total, page: parseInt(page as string), pageSize: parseInt(pageSize as string) } });
});

// 获取操作类型列表（用于筛选下拉）
router.get('/actions', authMiddleware, roleMiddleware('admin', 'manager'), (_req, res) => {
  const actions = all<any>('SELECT DISTINCT action FROM operation_logs ORDER BY action');
  res.json({ code: 0, data: actions.map((a: any) => a.action) });
});

// 获取目标类型列表
router.get('/target-types', authMiddleware, roleMiddleware('admin', 'manager'), (_req, res) => {
  const types = all<any>('SELECT DISTINCT target_type FROM operation_logs WHERE target_type IS NOT NULL ORDER BY target_type');
  res.json({ code: 0, data: types.map((t: any) => t.target_type) });
});

const actionLabels: Record<string, string> = {
  create_schedule: '创建排班', update_schedule: '更新排班', delete_schedule: '删除排班',
  publish_schedule: '发布排班', batch_schedule: '批量排班',
  create_user: '创建用户', update_user: '更新用户', delete_user: '删除用户',
  create_leave: '提交请假', approve_leave: '审批请假', reject_leave: '拒绝请假',
  create_swap: '发起换班', approve_swap: '审批换班', confirm_swap: '确认换班',
  create_shift: '创建班次', update_shift: '更新班次', delete_shift: '删除班次',
  create_department: '创建部门', update_department: '更新部门', delete_department: '删除部门',
  update_settings: '更新设置', login: '用户登录', logout: '用户登出',
};

// 导出操作日志为 Excel
router.get('/export/excel', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  const { user_id, action, target_type, start_date, end_date } = req.query;
  const conditions: string[] = ['1=1'];
  const params: any[] = [];
  if (user_id) { conditions.push('ol.user_id = ?'); params.push(user_id); }
  if (action) { conditions.push('ol.action = ?'); params.push(action); }
  if (target_type) { conditions.push('ol.target_type = ?'); params.push(target_type); }
  if (start_date) { conditions.push('ol.created_at >= ?'); params.push(start_date); }
  if (end_date) { conditions.push('ol.created_at <= ?'); params.push(end_date + ' 23:59:59'); }

  const where = conditions.join(' AND ');
  const logs = all<any>(
    `SELECT ol.*, u.name as user_name FROM operation_logs ol LEFT JOIN users u ON ol.user_id = u.id WHERE ${where} ORDER BY ol.created_at DESC LIMIT 5000`,
    params
  );

  const rows = logs.map((l: any) => ({
    '时间': l.created_at,
    '操作人': l.user_name || '',
    '操作类型': actionLabels[l.action] || l.action,
    '目标类型': l.target_type || '',
    '详情': l.detail || '',
    'IP': l.ip || '',
  }));

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [{ wch: 20 }, { wch: 12 }, { wch: 14 }, { wch: 10 }, { wch: 40 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, ws, '操作日志');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent('操作日志.xlsx')}`);
  res.send(buf);
});

export default router;
