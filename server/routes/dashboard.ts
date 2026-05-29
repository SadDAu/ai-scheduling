import { Router } from 'express';
import { authMiddleware } from '../auth.js';
import { get, all } from '../db.js';

const router = Router();

router.get('/stats', authMiddleware, (_req, res) => {
  const totalEmployees = get<any>('SELECT COUNT(*) as count FROM users WHERE status = \'active\'')?.count || 0;
  const todaySchedules = get<any>('SELECT COUNT(*) as count FROM schedules WHERE date = date(\'now\')')?.count || 0;
  const pendingLeaves = get<any>('SELECT COUNT(*) as count FROM leave_requests WHERE status = \'pending\'')?.count || 0;
  const aiSchedulingCount = get<any>('SELECT COUNT(*) as count FROM ai_scheduling_logs')?.count || 0;
  const totalDepartments = get<any>('SELECT COUNT(*) as count FROM departments')?.count || 0;
  const totalShifts = get<any>('SELECT COUNT(*) as count FROM shifts')?.count || 0;
  const todayUniqueEmployees = get<any>('SELECT COUNT(DISTINCT user_id) as count FROM schedules WHERE date = date(\'now\')')?.count || 0;
  const draftSchedules = get<any>('SELECT COUNT(*) as count FROM schedules WHERE status = \'draft\'')?.count || 0;

  // P2 新增统计
  const pendingSwaps = get<any>('SELECT COUNT(*) as count FROM swap_requests WHERE status = \'pending\'')?.count || 0;
  const aiChatSessions = get<any>('SELECT COUNT(*) as count FROM ai_chat_sessions')?.count || 0;
  const preferencesSet = get<any>('SELECT COUNT(DISTINCT user_id) as count FROM employee_preferences')?.count || 0;
  const publishedSchedules = get<any>('SELECT COUNT(*) as count FROM schedules WHERE status = \'published\'')?.count || 0;
  const totalSchedules = get<any>('SELECT COUNT(*) as count FROM schedules')?.count || 0;

  res.json({
    code: 0,
    data: {
      totalEmployees,
      totalDepartments,
      totalShifts,
      todaySchedules,
      todayUniqueEmployees,
      totalSchedules,
      publishedSchedules,
      pendingLeaves,
      draftSchedules,
      pendingSwaps,
      aiSchedulingCount,
      aiChatSessions,
      preferencesSet,
    },
  });
});

router.get('/today', authMiddleware, (_req, res) => {
  const schedules = all(
    `SELECT s.*, u.name as user_name, u.avatar, sh.name as shift_name, sh.start_time, sh.end_time, sh.color as shift_color, d.name as department_name
     FROM schedules s
     LEFT JOIN users u ON s.user_id = u.id
     LEFT JOIN shifts sh ON s.shift_id = sh.id
     LEFT JOIN departments d ON s.department_id = d.id
     WHERE s.date = date('now')
     ORDER BY sh.start_time`
  );
  res.json({ code: 0, data: schedules });
});

router.get('/alerts', authMiddleware, (_req, res) => {
  const pendingLeaves = all('SELECT lr.*, u.name as user_name FROM leave_requests lr JOIN users u ON lr.user_id = u.id WHERE lr.status = \'pending\' ORDER BY lr.created_at DESC LIMIT 10');
  const draftSchedules = all(
    `SELECT s.date, COUNT(*) as count, d.name as department_name
     FROM schedules s
     LEFT JOIN departments d ON s.department_id = d.id
     WHERE s.status = 'draft'
     GROUP BY s.date, s.department_id
     ORDER BY s.date
     LIMIT 10`
  );
  // Detect conflicts: same user, same date, multiple shifts
  const conflicts = all(
    `SELECT s.user_id, u.name as user_name, s.date, COUNT(*) as shift_count
     FROM schedules s
     JOIN users u ON s.user_id = u.id
     GROUP BY s.user_id, s.date
     HAVING shift_count > 1
     ORDER BY s.date
     LIMIT 10`
  );
  // 待处理换班请求
  const pendingSwaps = all(
    `SELECT sr.*, u1.name as requester_name, u2.name as target_name
     FROM swap_requests sr
     JOIN users u1 ON sr.requester_id = u1.id
     JOIN users u2 ON sr.target_id = u2.id
     WHERE sr.status = 'pending'
     ORDER BY sr.created_at DESC
     LIMIT 5`
  );
  res.json({ code: 0, data: { pendingLeaves, draftSchedules, conflicts, pendingSwaps } });
});

// 本周排班趋势（最近7天每天各班次人数）
router.get('/weekly-trend', authMiddleware, (_req, res) => {
  const trend = all(
    `SELECT s.date, sh.name as shift_name, sh.color as shift_color, COUNT(*) as count
     FROM schedules s
     LEFT JOIN shifts sh ON s.shift_id = sh.id
     WHERE s.date >= date('now', '-6 days')
     GROUP BY s.date, s.shift_id
     ORDER BY s.date, sh.start_time`
  );
  // 部门人数分布
  const deptDistribution = all(
    `SELECT d.name as department_name, COUNT(u.id) as member_count
     FROM departments d
     LEFT JOIN users u ON u.department_id = d.id AND u.status = 'active'
     GROUP BY d.id
     ORDER BY member_count DESC`
  );
  // 最近动态（请假+排班）
  const recentActivity = all(
    `SELECT 'leave' as type, lr.id, u.name as user_name, '提交了请假申请' as action,
            lr.type as detail, lr.created_at
     FROM leave_requests lr
     JOIN users u ON lr.user_id = u.id
     WHERE lr.created_at >= datetime('now', '-3 days')
     UNION ALL
     SELECT 'schedule' as type, s.id, u.name as user_name, '排班已更新' as action,
            sh.name as detail, s.updated_at as created_at
     FROM schedules s
     JOIN users u ON s.user_id = u.id
     LEFT JOIN shifts sh ON s.shift_id = sh.id
     WHERE s.updated_at >= datetime('now', '-3 days')
     ORDER BY created_at DESC
     LIMIT 8`
  );
  res.json({ code: 0, data: { trend, deptDistribution, recentActivity } });
});

// 班次时段覆盖度分析（某天各时段有多少人在岗）
router.get('/shift-coverage', authMiddleware, (req, res) => {
  const { date, department_id } = req.query;
  const targetDate = (date as string) || new Date().toISOString().slice(0, 10);

  const conditions = ['s.date = ?'];
  const params: any[] = [targetDate];
  if (department_id) {
    conditions.push('s.department_id = ?');
    params.push(department_id);
  }

  const daySchedules = all<any>(
    `SELECT s.user_id, u.name as user_name, sh.name as shift_name, sh.start_time, sh.end_time, sh.is_night_shift, sh.color as shift_color
     FROM schedules s
     LEFT JOIN users u ON s.user_id = u.id
     LEFT JOIN shifts sh ON s.shift_id = sh.id
     WHERE ${conditions.join(' AND ')}
     ORDER BY sh.start_time`,
    params
  );

  // 按小时统计各时段人数
  const hourlyCount: { hour: string; count: number; employees: string[] }[] = [];
  for (let h = 0; h < 24; h++) {
    const hourStr = `${String(h).padStart(2, '0')}:00`;
    const hourEnd = `${String(h + 1).padStart(2, '0')}:00`;
    const inSlot = daySchedules.filter((s: any) => {
      if (!s.start_time || !s.end_time) return false;
      // 处理跨天班次（end_time < start_time）
      if (s.end_time < s.start_time) {
        return hourStr >= s.start_time || hourStr < s.end_time;
      }
      return hourStr >= s.start_time && hourStr < s.end_time;
    });
    hourlyCount.push({
      hour: hourStr,
      count: inSlot.length,
      employees: inSlot.map((s: any) => s.user_name || '未知'),
    });
  }

  // 检测重叠高峰和空档
  const maxCount = Math.max(...hourlyCount.map(h => h.count), 0);
  const warnings: string[] = [];

  // 找出工作时段（有任何班次覆盖的时段范围）
  const workingHours = hourlyCount.filter(h => h.count > 0);
  if (workingHours.length > 0) {
    const gapHours = hourlyCount.filter(h => {
      const hNum = parseInt(h.hour);
      const firstWork = parseInt(workingHours[0].hour);
      const lastWork = parseInt(workingHours[workingHours.length - 1].hour);
      return hNum >= firstWork && hNum <= lastWork && h.count === 0;
    });
    if (gapHours.length > 0) {
      warnings.push(`存在空档时段（无人在岗）：${gapHours.map(h => h.hour).join(', ')}`);
    }

    const peakHours = hourlyCount.filter(h => h.count >= maxCount && maxCount > 1);
    if (peakHours.length > 0 && maxCount > daySchedules.length * 0.7) {
      warnings.push(`${peakHours[0].hour}-${peakHours[peakHours.length - 1].hour} 时段人力集中（${maxCount}人同时在岗）`);
    }
  }

  // 按班次分组统计
  const shiftGroups: Record<string, { shift_name: string; color: string; count: number; employees: string[]; start_time: string; end_time: string }> = {};
  daySchedules.forEach((s: any) => {
    const key = s.shift_name || '未知';
    if (!shiftGroups[key]) {
      shiftGroups[key] = { shift_name: key, color: s.shift_color || '#0052D9', count: 0, employees: [], start_time: s.start_time, end_time: s.end_time };
    }
    shiftGroups[key].count++;
    shiftGroups[key].employees.push(s.user_name || '未知');
  });

  res.json({
    code: 0,
    data: {
      date: targetDate,
      total_scheduled: daySchedules.length,
      hourly_coverage: hourlyCount,
      shift_groups: Object.values(shiftGroups),
      warnings,
    },
  });
});

// 工作量统计数据
router.get('/workload-stats', authMiddleware, (_req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  
  const todayRecords = all<any>(
    `SELECT wr.*, u.name as user_name, d.name as department_name
     FROM workload_records wr
     LEFT JOIN users u ON wr.user_id = u.id
     LEFT JOIN departments d ON wr.department_id = d.id
     WHERE wr.date = ?`,
    [today]
  );

  const totalCases = todayRecords.reduce((sum: number, r: any) => sum + r.case_count, 0);
  const totalEmployees = new Set(todayRecords.map((r: any) => r.user_id)).size;
  const busyDistribution = todayRecords.reduce((acc: any, r: any) => {
    acc[r.busy_level] = (acc[r.busy_level] || 0) + 1;
    return acc;
  }, { high: 0, medium: 0, low: 0 });

  res.json({
    code: 0,
    data: {
      date: today,
      total_cases: totalCases,
      total_employees: totalEmployees,
      avg_cases_per_employee: totalEmployees > 0 ? (totalCases / totalEmployees).toFixed(1) : 0,
      busy_distribution: busyDistribution,
    },
  });
});

// 工作量趋势（最近7天）
router.get('/workload-trend', authMiddleware, (_req, res) => {
  const trend = all<any>(
    `SELECT wr.date, SUM(wr.case_count) as total_cases, COUNT(DISTINCT wr.user_id) as total_employees
     FROM workload_records wr
     WHERE wr.date >= date('now', '-6 days')
     GROUP BY wr.date
     ORDER BY wr.date`
  );

  res.json({ code: 0, data: trend });
});

// 员工工作量排名
router.get('/employee-workload', authMiddleware, (_req, res) => {
  const employeeWorkload = all<any>(
    `SELECT u.id as user_id, u.name as user_name, 
            COUNT(wr.id) as total_records, 
            SUM(wr.case_count) as total_cases,
            AVG(wr.case_count) as avg_cases_per_day,
            CASE 
              WHEN AVG(wr.case_count) >= 10 THEN 'high'
              WHEN AVG(wr.case_count) >= 5 THEN 'medium'
              ELSE 'low'
            END as avg_busy_level
     FROM workload_records wr
     LEFT JOIN users u ON wr.user_id = u.id
     GROUP BY u.id, u.name
     ORDER BY total_cases DESC
     LIMIT 10`
  );

  res.json({ code: 0, data: employeeWorkload });
});

export default router;
