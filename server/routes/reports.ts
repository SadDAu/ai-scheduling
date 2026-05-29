import { Router } from 'express';
import { authMiddleware, roleMiddleware } from '../auth.js';
import { all, get } from '../db.js';
import * as XLSX from 'xlsx';

const router = Router();

// 月度工时统计
router.get('/monthly-hours', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  const { year, month, department_id } = req.query;
  const y = parseInt(year as string) || new Date().getFullYear();
  const m = parseInt(month as string) || (new Date().getMonth() + 1);
  const startDate = `${y}-${String(m).padStart(2, '0')}-01`;
  const endDate = `${y}-${String(m).padStart(2, '0')}-${new Date(y, m, 0).getDate()}`;

  const conditions: string[] = ['s.date >= ? AND s.date <= ? AND s.status != \'draft\''];
  const params: any[] = [startDate, endDate];

  if (department_id) {
    conditions.push('s.department_id = ?');
    params.push(department_id);
  }

  const where = conditions.join(' AND ');

  const stats = all<any>(
    `SELECT
       u.id as user_id,
       u.name as user_name,
       d.name as department_name,
       COUNT(s.id) as total_shifts,
       SUM(CASE WHEN sh.is_night_shift = 1 THEN 1 ELSE 0 END) as night_shifts,
       SUM(CASE WHEN CAST(strftime('%w', s.date) AS INTEGER) IN (0, 6) THEN 1 ELSE 0 END) as weekend_shifts,
       COUNT(s.id) * 8 as total_hours
     FROM schedules s
     JOIN users u ON s.user_id = u.id
     LEFT JOIN departments d ON u.department_id = d.id
     LEFT JOIN shifts sh ON s.shift_id = sh.id
     WHERE ${where}
     GROUP BY u.id
     ORDER BY u.name`,
    params
  );

  res.json({ code: 0, data: { year: y, month: m, list: stats } });
});

// 部门人力负荷
router.get('/department-load', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  const { year, month } = req.query;
  const y = parseInt(year as string) || new Date().getFullYear();
  const m = parseInt(month as string) || (new Date().getMonth() + 1);
  const startDate = `${y}-${String(m).padStart(2, '0')}-01`;
  const endDate = `${y}-${String(m).padStart(2, '0')}-${new Date(y, m, 0).getDate()}`;
  const totalDays = new Date(y, m, 0).getDate();

  const stats = all<any>(
    `SELECT
       d.id as department_id,
       d.name as department_name,
       COUNT(DISTINCT u.id) as employee_count,
       COUNT(s.id) as scheduled_count,
       COUNT(DISTINCT u.id) * ? as expected_count
     FROM departments d
     LEFT JOIN users u ON u.department_id = d.id AND u.status = 'active'
     LEFT JOIN schedules s ON s.user_id = u.id AND s.date >= ? AND s.date <= ? AND s.status != 'draft'
     GROUP BY d.id
     ORDER BY d.name`,
    [totalDays, startDate, endDate]
  );

  const result = stats.map((s: any) => ({
    ...s,
    coverage_rate: s.expected_count > 0 ? Math.round((s.scheduled_count / s.expected_count) * 100) : 0,
  }));

  res.json({ code: 0, data: { year: y, month: m, list: result } });
});

// 请假趋势分析
router.get('/leave-trend', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  const { year, department_id } = req.query;
  const y = parseInt(year as string) || new Date().getFullYear();

  const conditions: string[] = ['lr.start_date >= ? AND lr.start_date <= ? AND lr.status = \'approved\''];
  const params: any[] = [`${y}-01-01`, `${y}-12-31`];

  if (department_id) {
    conditions.push('u.department_id = ?');
    params.push(department_id);
  }

  const where = conditions.join(' AND ');

  const trend = all<any>(
    `SELECT
       CAST(strftime('%m', lr.start_date) AS INTEGER) as month,
       lr.type,
       COUNT(*) as count,
       SUM(CAST(julianday(lr.end_date) - julianday(lr.start_date) + 1 AS INTEGER)) as total_days
     FROM leave_requests lr
     LEFT JOIN users u ON lr.user_id = u.id
     WHERE ${where}
     GROUP BY month, lr.type
     ORDER BY month, lr.type`,
    params
  );

  // 按月汇总
  const monthly: Record<number, any> = {};
  for (let i = 1; i <= 12; i++) {
    monthly[i] = { month: i, annual: 0, sick: 0, personal: 0, other: 0, total: 0 };
  }
  for (const t of trend) {
    if (monthly[t.month]) {
      monthly[t.month][t.type] = t.count;
      monthly[t.month].total += t.count;
    }
  }

  res.json({ code: 0, data: { year: y, list: Object.values(monthly) } });
});

// 排班覆盖率
router.get('/coverage', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  const { year, month, department_id } = req.query;
  const y = parseInt(year as string) || new Date().getFullYear();
  const m = parseInt(month as string) || (new Date().getMonth() + 1);
  const startDate = `${y}-${String(m).padStart(2, '0')}-01`;
  const endDate = `${y}-${String(m).padStart(2, '0')}-${new Date(y, m, 0).getDate()}`;
  const totalDays = new Date(y, m, 0).getDate();

  const conditions: string[] = ['u.status = \'active\' AND u.role != \'admin\''];
  const params: any[] = [];

  if (department_id) {
    conditions.push('u.department_id = ?');
    params.push(department_id);
  }

  const where = conditions.join(' AND ');

  const employees = all<any>(`SELECT u.id, u.name, d.name as department_name FROM users u LEFT JOIN departments d ON u.department_id = d.id WHERE ${where}`, params);

  const result = employees.map((emp: any) => {
    const scheduled = get<any>(
      `SELECT COUNT(*) as count FROM schedules WHERE user_id = ? AND date >= ? AND date <= ? AND status != 'draft'`,
      [emp.id, startDate, endDate]
    );
    const workDays = totalDays; // 简化：应排天数 = 月总天数（可根据需求调整为工作日）
    return {
      user_id: emp.id,
      user_name: emp.name,
      department_name: emp.department_name,
      scheduled_days: scheduled?.count || 0,
      expected_days: workDays,
      coverage_rate: workDays > 0 ? Math.round(((scheduled?.count || 0) / workDays) * 100) : 0,
    };
  });

  res.json({ code: 0, data: { year: y, month: m, list: result } });
});

// 综合报表概览
router.get('/overview', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  const { year, month } = req.query;
  const y = parseInt(year as string) || new Date().getFullYear();
  const m = parseInt(month as string) || (new Date().getMonth() + 1);
  const startDate = `${y}-${String(m).padStart(2, '0')}-01`;
  const endDate = `${y}-${String(m).padStart(2, '0')}-${new Date(y, m, 0).getDate()}`;

  const totalEmployees = get<any>('SELECT COUNT(*) as count FROM users WHERE status = \'active\' AND role != \'admin\'')?.count || 0;
  const totalSchedules = get<any>('SELECT COUNT(*) as count FROM schedules WHERE date >= ? AND date <= ?', [startDate, endDate])?.count || 0;
  const publishedSchedules = get<any>('SELECT COUNT(*) as count FROM schedules WHERE date >= ? AND date <= ? AND status = \'published\'', [startDate, endDate])?.count || 0;
  const nightShifts = get<any>(
    `SELECT COUNT(*) as count FROM schedules s JOIN shifts sh ON s.shift_id = sh.id WHERE s.date >= ? AND s.date <= ? AND sh.is_night_shift = 1`,
    [startDate, endDate]
  )?.count || 0;
  const leaveCount = get<any>(
    'SELECT COUNT(*) as count FROM leave_requests WHERE start_date >= ? AND end_date <= ? AND status = \'approved\'',
    [startDate, endDate]
  )?.count || 0;
  const swapCount = get<any>(
    'SELECT COUNT(*) as count FROM swap_requests WHERE created_at >= ? AND created_at <= ?',
    [startDate, endDate + ' 23:59:59']
  )?.count || 0;

  res.json({
    code: 0,
    data: {
      year: y,
      month: m,
      totalEmployees,
      totalSchedules,
      publishedSchedules,
      nightShifts,
      leaveCount,
      swapCount,
    },
  });
});

// 导出报表为 Excel（根据 type 参数选择报表类型）
router.get('/export/excel', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  const { type, year, month, department_id } = req.query;
  const y = parseInt(year as string) || new Date().getFullYear();
  const m = parseInt(month as string) || (new Date().getMonth() + 1);
  const startDate = `${y}-${String(m).padStart(2, '0')}-01`;
  const endDate = `${y}-${String(m).padStart(2, '0')}-${new Date(y, m, 0).getDate()}`;

  let title = '报表';
  let rows: any[] = [];

  if (type === 'hours') {
    title = `${y}年${m}月工时统计`;
    const stats = all<any>(
      `SELECT u.id as user_id, u.name as user_name, d.name as department_name,
         COUNT(s.id) as total_shifts,
         SUM(CASE WHEN sh.is_night_shift = 1 THEN 1 ELSE 0 END) as night_shifts,
         SUM(CASE WHEN CAST(strftime('%w', s.date) AS INTEGER) IN (0, 6) THEN 1 ELSE 0 END) as weekend_shifts,
         COUNT(s.id) * 8 as total_hours
       FROM schedules s JOIN users u ON s.user_id = u.id
       LEFT JOIN departments d ON u.department_id = d.id
       LEFT JOIN shifts sh ON s.shift_id = sh.id
       WHERE s.date >= ? AND s.date <= ? AND s.status != 'draft'
       ${department_id ? 'AND s.department_id = ?' : ''}
       GROUP BY u.id ORDER BY u.name`,
      department_id ? [startDate, endDate, department_id] : [startDate, endDate]
    );
    rows = stats.map((s: any) => ({ '员工': s.user_name, '部门': s.department_name, '总班次': s.total_shifts, '总工时(h)': s.total_hours, '夜班次数': s.night_shifts, '周末班次': s.weekend_shifts }));
  } else if (type === 'coverage') {
    title = `${y}年${m}月排班覆盖率`;
    const employees = all<any>(`SELECT u.id, u.name, d.name as department_name FROM users u LEFT JOIN departments d ON u.department_id = d.id WHERE u.status = 'active' AND u.role != 'admin'${department_id ? ' AND u.department_id = ?' : ''}`, department_id ? [department_id] : []);
    const totalDays = new Date(y, m, 0).getDate();
    rows = employees.map((emp: any) => {
      const sched = get<any>('SELECT COUNT(*) as count FROM schedules WHERE user_id = ? AND date >= ? AND date <= ? AND status != \'draft\'', [emp.id, startDate, endDate]);
      const schedDays = sched?.count || 0;
      return { '员工': emp.name, '部门': emp.department_name, '已排天数': schedDays, '应排天数': totalDays, '覆盖率': totalDays > 0 ? Math.round(schedDays / totalDays * 100) + '%' : '0%' };
    });
  } else if (type === 'dept-load') {
    title = `${y}年${m}月部门负荷`;
    const stats = all<any>(`SELECT d.id as department_id, d.name as department_name, COUNT(DISTINCT u.id) as employee_count, COUNT(s.id) as scheduled_count FROM departments d LEFT JOIN users u ON u.department_id = d.id AND u.status = 'active' LEFT JOIN schedules s ON s.user_id = u.id AND s.date >= ? AND s.date <= ? AND s.status != 'draft' GROUP BY d.id ORDER BY d.name`, [startDate, endDate]);
    const totalDays = new Date(y, m, 0).getDate();
    rows = stats.map((s: any) => ({ '部门': s.department_name, '员工数': s.employee_count, '已排班次': s.scheduled_count, '应排班次': s.employee_count * totalDays, '覆盖率': s.employee_count > 0 ? Math.round(s.scheduled_count / (s.employee_count * totalDays) * 100) + '%' : '0%' }));
  } else if (type === 'leave-trend') {
    title = `${y}年请假趋势`;
    const trend = all<any>(`SELECT CAST(strftime('%m', lr.start_date) AS INTEGER) as month, lr.type, COUNT(*) as count FROM leave_requests lr WHERE lr.start_date >= ? AND lr.start_date <= ? AND lr.status = 'approved' GROUP BY month, lr.type ORDER BY month`, [`${y}-01-01`, `${y}-12-31`]);
    const typeMap: Record<string, string> = { annual: '年假', sick: '病假', personal: '事假', other: '其他' };
    const monthly: Record<number, any> = {};
    for (let i = 1; i <= 12; i++) monthly[i] = { '月份': `${i}月`, '年假': 0, '病假': 0, '事假': 0, '其他': 0, '合计': 0 };
    for (const t of trend) {
      if (monthly[t.month]) {
        monthly[t.month][typeMap[t.type] || t.type] = t.count;
        monthly[t.month].合计 += t.count;
      }
    }
    rows = Object.values(monthly);
  }

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = Object.keys(rows[0] || {}).map(() => ({ wch: 14 }));
  XLSX.utils.book_append_sheet(wb, ws, title);
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(title + '.xlsx')}`);
  res.send(buf);
});

export default router;
