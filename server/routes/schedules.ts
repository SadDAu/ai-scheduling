import { Router } from 'express';
import { authMiddleware, roleMiddleware } from '../auth.js';
import { all, get, run, transaction } from '../db.js';
import { v4 as uuid } from 'uuid';
import * as XLSX from 'xlsx';

const router = Router();

const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function parseDateString(value: string): Date | null {
  const text = String(value).trim();
  const match = text.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatIsoDate(value: string): string | null {
  const date = parseDateString(value);
  if (!date) return null;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function formatExportDate(value: string): string {
  const date = parseDateString(value);
  if (!date) return String(value);
  return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`;
}

function formatWeekday(value: string): string {
  const date = parseDateString(value);
  if (!date) return '';
  return weekdays[date.getDay()];
}

function formatShiftCode(startTime: string): string {
  if (!startTime) return '';
  return `Y${String(startTime).replace(':', '')}`;
}

function inferRestPeriods(startTime: string, endTime: string): { start: string; end: string }[] | null {
  if (startTime === '05:30' && endTime === '14:30') return [{ start: '11:00', end: '12:00' }];
  if (startTime === '09:00' && endTime === '18:00') return [{ start: '12:00', end: '13:00' }];
  if (startTime === '12:00' && endTime === '21:00') return [{ start: '17:00', end: '18:00' }];
  if (startTime === '13:30' && endTime === '22:30') return [{ start: '17:00', end: '18:00' }];
  return null;
}

function buildDateRange(start: string, end: string): string[] {
  const startDate = parseDateString(start);
  const endDate = parseDateString(end);
  if (!startDate || !endDate || startDate > endDate) return [];
  const dates: string[] = [];
  for (let date = new Date(startDate); date <= endDate; date.setDate(date.getDate() + 1)) {
    dates.push(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`);
  }
  return dates;
}

// ====== 具体路径路由（必须在 /:id 之前） ======

router.get('/', authMiddleware, (req, res) => {
  const { department_id, user_id, start_date, end_date, status, page = '1', pageSize = '50' } = req.query;
  const conditions: string[] = ['1=1'];
  const params: any[] = [];
  if (department_id) { conditions.push('s.department_id = ?'); params.push(department_id); }
  if (user_id) { conditions.push('s.user_id = ?'); params.push(user_id); }
  if (start_date) { conditions.push('s.date >= ?'); params.push(start_date); }
  if (end_date) { conditions.push('s.date <= ?'); params.push(end_date); }
  if (status) { conditions.push('s.status = ?'); params.push(status); }
  const where = conditions.join(' AND ');
  const total = get<any>(`SELECT COUNT(*) as count FROM schedules s WHERE ${where}`, params)?.count || 0;
  const offset = (parseInt(page as string) - 1) * parseInt(pageSize as string);
  const schedules = all(
    `SELECT s.*, u.name as user_name, u.avatar, sh.name as shift_name, sh.start_time, sh.end_time, sh.color as shift_color, sh.is_night_shift, d.name as department_name
     FROM schedules s
     LEFT JOIN users u ON s.user_id = u.id
     LEFT JOIN shifts sh ON s.shift_id = sh.id
     LEFT JOIN departments d ON s.department_id = d.id
     WHERE ${where}
     ORDER BY s.date DESC, sh.start_time
     LIMIT ? OFFSET ?`,
    [...params, parseInt(pageSize as string), offset]
  );
  res.json({ code: 0, data: { list: schedules, total, page: parseInt(page as string), pageSize: parseInt(pageSize as string) } });
});

router.post('/', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  try {
    const entries = Array.isArray(req.body) ? req.body : [req.body];
    const currentUser = (req as any).user;
    const results: string[] = [];
    transaction(() => {
      for (const entry of entries) {
        const { user_id, date, shift_id, department_id, status = 'draft', note } = entry;
        if (!user_id || !date || !shift_id) continue;
        const id = uuid();
        run(
          'INSERT INTO schedules (id, user_id, date, shift_id, department_id, status, note, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime(\'now\'), datetime(\'now\'))',
          [id, user_id, date, shift_id, department_id || null, status, note || null, currentUser.userId]
        );
        results.push(id);
      }
    });
    res.json({ code: 0, message: `成功创建${results.length}条排班`, data: { ids: results } });
  } catch (e: any) {
    res.json({ code: 500, message: e.message });
  }
});

// 发布排班
router.post('/publish', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  const { ids } = req.body;
  if (!ids?.length) return res.json({ code: 400, message: '请选择要发布的排班' });
  run(`UPDATE schedules SET status = 'published', updated_at = datetime('now') WHERE id IN (${ids.map(() => '?').join(',')}) AND status = 'draft'`, ids);
  return res.json({ code: 0, message: '发布成功' });
});

// 确认排班
router.post('/confirm/:id', authMiddleware, (req, res) => {
  const user = (req as any).user;
  const schedule = get<any>('SELECT * FROM schedules WHERE id = ? AND user_id = ?', [req.params.id, user.userId]);
  if (!schedule) return res.json({ code: 404, message: '排班记录不存在' });
  if (schedule.status !== 'published') return res.json({ code: 400, message: '只能确认已发布的排班' });
  run('UPDATE schedules SET status = \'confirmed\', updated_at = datetime(\'now\') WHERE id = ?', [req.params.id]);
  return res.json({ code: 0, message: '确认成功' });
});

// 日历视图
router.get('/calendar', authMiddleware, (req, res) => {
  const { department_id, user_id, start_date, end_date } = req.query;
  if (!start_date || !end_date) return res.json({ code: 400, message: '请提供日期范围' });
  const params: any[] = [start_date, end_date];
  let extraFilter = '';
  if (department_id) { extraFilter += ' AND s.department_id = ?'; params.push(department_id); }
  if (user_id) { extraFilter += ' AND s.user_id = ?'; params.push(user_id); }
  const schedules = all(
    `SELECT s.*, u.name as user_name, u.avatar, sh.name as shift_name, sh.start_time, sh.end_time, sh.color as shift_color, sh.is_night_shift, d.name as department_name
     FROM schedules s
     LEFT JOIN users u ON s.user_id = u.id
     LEFT JOIN shifts sh ON s.shift_id = sh.id
     LEFT JOIN departments d ON s.department_id = d.id
     WHERE s.date BETWEEN ? AND ?${extraFilter}
     ORDER BY s.date, sh.start_time`,
    params
  );
  return res.json({ code: 0, data: schedules });
});

// 模板导入排班
router.post('/import', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  try {
    const { template_id, start_date, department_id } = req.body;
    if (!template_id || !start_date) return res.json({ code: 400, message: '请提供模板和开始日期' });
    const template = get<any>('SELECT * FROM schedule_templates WHERE id = ?', [template_id]);
    if (!template) return res.json({ code: 404, message: '模板不存在' });
    const config = JSON.parse(template.config);
    const currentUser = (req as any).user;
    const results: string[] = [];
    transaction(() => {
      for (const entry of config.entries || []) {
        const id = uuid();
        run(
          'INSERT INTO schedules (id, user_id, date, shift_id, department_id, status, note, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, \'draft\', ?, ?, datetime(\'now\'), datetime(\'now\'))',
          [id, entry.user_id, entry.date, entry.shift_id, department_id || entry.department_id, entry.note || null, currentUser.userId]
        );
        results.push(id);
      }
    });
    return res.json({ code: 0, message: `导入${results.length}条排班`, data: { ids: results } });
  } catch (e: any) {
    return res.json({ code: 500, message: e.message });
  }
});

// 统计
router.get('/stats', authMiddleware, (req, res) => {
  const { department_id, start_date, end_date } = req.query;
  const params: any[] = [];
  let conditions = '1=1';
  if (department_id) { conditions += ' AND department_id = ?'; params.push(department_id); }
  if (start_date) { conditions += ' AND date >= ?'; params.push(start_date); }
  if (end_date) { conditions += ' AND date <= ?'; params.push(end_date); }

  const total = get<any>(`SELECT COUNT(*) as count FROM schedules WHERE ${conditions}`, params)?.count || 0;
  const byStatus = all(`SELECT status, COUNT(*) as count FROM schedules WHERE ${conditions} GROUP BY status`, [...params]);
  const byShift = all(
    `SELECT sh.name, sh.color, COUNT(*) as count FROM schedules s JOIN shifts sh ON s.shift_id = sh.id WHERE ${conditions} GROUP BY s.shift_id`,
    [...params]
  );
  res.json({ code: 0, data: { total, byStatus, byShift } });
});

// ====== Excel 编码转换工具函数 ======

/** JSON排班 → Excel单元格值（钉钉考勤格式） */
function scheduleToExcelCell(
  row: any,
  shiftMap: Map<string, any>
): string {
  if (!row) return '';
  const shift = shiftMap.get(row.shift_id);
  if (!shift) return '';
  const start = String(shift.start_time || '').replace(':', '');
  const end = String(shift.end_time || '').replace(':', '');
  if (!start || !end) return '';
  const restPeriods = inferRestPeriods(shift.start_time, shift.end_time);
  if (restPeriods && restPeriods.length > 0) {
    const r = restPeriods[0];
    return `Y${start}${end}休${r.start.replace(':', '')}${r.end.replace(':', '')}`;
  }
  return `Y${start}${end}无休`;
}

/** Excel单元格值 → 解析结果 */
function parseExcelCell(cell: any): { type: 'work' | 'rest' | 'empty' | 'clear'; startTime?: string; endTime?: string } {
  if (cell === null || cell === undefined) return { type: 'empty' };
  const v = String(cell).trim();
  if (!v) return { type: 'empty' };
  if (v === '休') return { type: 'rest' };
  if (v === '清空') return { type: 'clear' };

  // Y05301430休11001200
  const m1 = v.match(/^Y(\d{2})(\d{2})(\d{2})(\d{2})休\d{4}\d{4}$/);
  if (m1) {
    return { type: 'work', startTime: `${m1[1]}:${m1[2]}`, endTime: `${m1[3]}:${m1[4]}` };
  }

  // Y18000200无休
  const m2 = v.match(/^Y(\d{2})(\d{2})(\d{2})(\d{2})无休$/);
  if (m2) {
    return { type: 'work', startTime: `${m2[1]}:${m2[2]}`, endTime: `${m2[3]}:${m2[4]}` };
  }

  return { type: 'empty' };
}

// 导出排班为 Excel（钉钉考勤格式）
router.get('/export/excel', authMiddleware, (req, res) => {
  try {
    const { department_id, start_date, end_date } = req.query;
    if (!start_date || !end_date) return res.json({ code: 400, message: '请提供日期范围' });

    const periodStart = formatIsoDate(String(start_date))!;
    const periodEnd = formatIsoDate(String(end_date))!;
    const dateList = buildDateRange(periodStart, periodEnd);

    // 查询排班数据
    const conditions: string[] = ['s.date >= ?', 's.date <= ?'];
    const params: any[] = [periodStart, periodEnd];
    if (department_id) { conditions.push('s.department_id = ?'); params.push(department_id); }
    const where = conditions.join(' AND ');

    const schedules = all(
      `SELECT s.*, u.name as user_name, u.username, u.department_id as user_dept_id,
              sh.name as shift_name, sh.start_time, sh.end_time, sh.is_night_shift,
              d.name as department_name
       FROM schedules s
       LEFT JOIN users u ON s.user_id = u.id
       LEFT JOIN shifts sh ON s.shift_id = sh.id
       LEFT JOIN departments d ON s.department_id = d.id
       WHERE ${where}
       ORDER BY u.name, s.date`,
      params
    );

    // 查询所有相关员工
    const userConditions: string[] = ['status = \'active\''];
    const userParams: any[] = [];
    if (department_id) { userConditions.push('department_id = ?'); userParams.push(department_id); }
    const users = all(
      `SELECT u.id, u.username, u.name, u.department_id, d.name as department_name
       FROM users u LEFT JOIN departments d ON u.department_id = d.id
       WHERE ${userConditions.join(' AND ')} ORDER BY u.name`,
      userParams
    );

    // 构建 user_id -> date -> schedule 索引
    const scheduleIndex = new Map<string, Map<string, any>>();
    for (const s of schedules as any[]) {
      if (!scheduleIndex.has(s.user_id)) scheduleIndex.set(s.user_id, new Map());
      scheduleIndex.get(s.user_id)!.set(s.date, s);
    }

    // 构建 shift_id -> shift 索引
    const allShifts = all('SELECT id, name, start_time, end_time, is_night_shift FROM shifts');
    const shiftMap = new Map<string, any>(allShifts.map((s: any) => [s.id, s]));

    // 获取部门名称
    const departmentName = department_id
      ? get<any>('SELECT name FROM departments WHERE id = ?', [department_id])?.name || '排班表'
      : '排班表';

    const title = `${departmentName} ${periodStart} ~ ${periodEnd}`;

    // 构建 Excel
    const wb = XLSX.utils.book_new();

    // 构建数据行（从第5行开始，前4行为标题/注意/班次说明/表头）
    const wsData: any[][] = [];

    // 第1行：标题
    wsData.push([title]);
    // 第2行：注意事项
    wsData.push(['注意：时间必须严格按照现有格式，否则无法识别到钉钉考勤后台']);
    // 第3行：班次说明
    const shiftDescriptions = allShifts.map((s: any) => {
      const code = formatShiftCode(s.start_time);
      const rest = inferRestPeriods(s.start_time, s.end_time);
      const restStr = rest ? `休${rest[0].start}-${rest[0].end}` : '无休';
      return `${code}=${s.name}(${s.start_time}-${s.end_time},${restStr})`;
    }).join('；');
    wsData.push([`班次说明：${shiftDescriptions}`]);

    // 第4行：表头
    const headerRow: string[] = ['部门', '用户ID', '工号', '姓名'];
    for (const date of dateList) {
      const d = parseDateString(date)!;
      const wd = weekdays[d.getDay()];
      headerRow.push(`${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}\n${wd}`);
    }
    wsData.push(headerRow);

    // 第5行起：数据行
    // 合并有排班记录的员工和用户列表
    const userSet = new Map<string, any>();
    for (const u of users as any[]) {
      userSet.set(u.id, u);
    }
    for (const s of schedules as any[]) {
      if (!userSet.has(s.user_id)) {
        userSet.set(s.user_id, { id: s.user_id, username: s.username || '', name: s.user_name || '未知', department_name: s.department_name || '' });
      }
    }

    for (const [userId, user] of userSet) {
      const row: (string | null)[] = [
        user.department_name || '',
        userId,
        user.username || '',
        user.name || '',
      ];
      const userSchedules = scheduleIndex.get(userId);
      for (const date of dateList) {
        const schedule = userSchedules?.get(date);
        if (schedule) {
          row.push(scheduleToExcelCell(schedule, shiftMap));
        } else {
          row.push('休');
        }
      }
      wsData.push(row);
    }

    const ws = XLSX.utils.aoa_to_sheet(wsData);

    // 设置列宽
    const colWidths: XLSX.ColInfo[] = [
      { wch: 14 }, { wch: 22 }, { wch: 10 }, { wch: 10 },
      ...dateList.map(() => ({ wch: 22 }))
    ];
    ws['!cols'] = colWidths;

    // 合并第1行标题单元格
    ws['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 3 + dateList.length } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 3 + dateList.length } },
      { s: { r: 2, c: 0 }, e: { r: 2, c: 3 + dateList.length } },
    ];

    XLSX.utils.book_append_sheet(wb, ws, '排班表');

    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent('排班表_' + periodStart + '_' + periodEnd + '.xlsx')}`);
    return res.send(buffer);
  } catch (e: any) {
    console.error('Export schedule excel error:', e);
    return res.json({ code: 500, message: e.message });
  }
});

// 从 Excel/CSV 导入排班（兼容钉钉、CSV 和 Excel 文件）
router.post('/import/excel', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  try {
    const { fileData, fileName, department_id } = req.body;
    if (!fileData) return res.json({ code: 400, message: '请提供文件数据' });

    const ext = String(fileName || '').trim().split('.').pop()?.toLowerCase() || 'xlsx';
    let wb: XLSX.WorkBook;
    if (ext === 'csv') {
      const text = Buffer.from(fileData, 'base64').toString('utf8');
      wb = XLSX.read(text, { type: 'string' });
    } else {
      const buffer = Buffer.from(fileData, 'base64');
      wb = XLSX.read(buffer, { type: 'buffer' });
    }

    const sheet = wb.Sheets[wb.SheetNames[0]];
    if (!sheet) return res.json({ code: 400, message: '文件中没有找到有效的数据表' });

    // 解析为二维数组
    const rawData: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null });

    // 找到表头行（包含"部门"或"姓名"的行）
    let headerRowIdx = -1;
    for (let i = 0; i < Math.min(rawData.length, 10); i++) {
      const row = rawData[i];
      if (row && row.some((cell: any) => String(cell || '').includes('姓名') || String(cell || '').includes('部门'))) {
        headerRowIdx = i;
        break;
      }
    }
    if (headerRowIdx === -1) {
      return res.json({ code: 400, message: '无法识别表头行，请确保表头包含"部门"或"姓名"列' });
    }

    const headerRow = rawData[headerRowIdx];

    // 识别固定列位置
    let nameColIdx = -1;
    let userIdColIdx = -1;
    let empNoColIdx = -1;
    let deptColIdx = -1;
    let firstDateColIdx = -1;

    for (let c = 0; c < headerRow.length; c++) {
      const h = String(headerRow[c] || '').trim();
      if (h === '姓名') nameColIdx = c;
      else if (h.includes('用户ID') || h.includes('userId')) userIdColIdx = c;
      else if (h === '工号') empNoColIdx = c;
      else if (h === '部门') deptColIdx = c;
      else if (firstDateColIdx === -1 && /\d{4}\/\d{1,2}\/\d{1,2}/.test(h)) {
        firstDateColIdx = c;
      }
    }

    if (firstDateColIdx === -1) {
      return res.json({ code: 400, message: '无法识别日期列，请确保表头日期格式为 YYYY/M/D' });
    }

    // 解析日期列表
    const dateCols: { colIdx: number; date: string }[] = [];
    for (let c = firstDateColIdx; c < headerRow.length; c++) {
      const h = String(headerRow[c] || '').trim();
      const dateMatch = h.match(/(\d{4}\/\d{1,2}\/\d{1,2})/);
      if (dateMatch) {
        const isoDate = formatIsoDate(dateMatch[1].replace(/\//g, '-'));
        if (isoDate) dateCols.push({ colIdx: c, date: isoDate });
      }
    }

    if (dateCols.length === 0) {
      return res.json({ code: 400, message: '未找到有效的日期列' });
    }

    // 加载用户和班次映射
    const users = all('SELECT id, name, username, department_id FROM users');
    const userByName = new Map(users.map((u: any) => [u.name, u]));
    const userById = new Map(users.map((u: any) => [u.id, u]));
    const userByUsername = new Map(users.map((u: any) => [u.username, u]));

    const shifts = all('SELECT id, name, start_time, end_time, is_night_shift FROM shifts');
    const shiftByStartTime = new Map(shifts.map((s: any) => [s.start_time, s]));

    const currentUser = (req as any).user;
    const results: string[] = [];
    const errors: string[] = [];

    const operations: Array<{ action: 'insert' | 'delete'; userId: string; date: string; shiftId?: string; deptId?: string }> = [];

    // 解析数据行
    for (let r = headerRowIdx + 1; r < rawData.length; r++) {
      const row = rawData[r];
      if (!row) continue;

      const name = nameColIdx >= 0 ? String(row[nameColIdx] || '').trim() : '';
      const userId = userIdColIdx >= 0 ? String(row[userIdColIdx] || '').trim() : '';
      const empNo = empNoColIdx >= 0 ? String(row[empNoColIdx] || '').trim() : '';
      const rowLabel = `第${r + 1}行(${name || userId || empNo || '未知'})`;

      // 匹配用户
      let user: any = null;
      if (userId) user = userById.get(userId);
      if (!user && name) user = userByName.get(name);
      if (!user && empNo) user = userByUsername.get(empNo);
      if (!user && userId) user = userByUsername.get(userId) || userByName.get(userId);

      if (!user) {
        if (name || userId || empNo) errors.push(`${rowLabel}: 找不到用户`);
        continue;
      }

      const userDeptId = department_id || user.department_id || null;

      // 解析每个日期单元格
      for (const { colIdx, date } of dateCols) {
        const cellValue = row[colIdx];
        const parsed = parseExcelCell(cellValue);

        if (parsed.type === 'work' && parsed.startTime) {
          const shift = shiftByStartTime.get(parsed.startTime);
          if (shift) {
            operations.push({ action: 'insert', userId: user.id, date, shiftId: shift.id, deptId: userDeptId });
          } else {
            errors.push(`${rowLabel} ${date}: 找不到开始时间为 ${parsed.startTime} 的班次`);
          }
        } else if (parsed.type === 'rest' || parsed.type === 'clear') {
          operations.push({ action: 'delete', userId: user.id, date, deptId: userDeptId });
        }
        // empty: 不做任何操作
      }
    }

    // 执行操作
    transaction(() => {
      for (const op of operations) {
        if (op.action === 'delete') {
          run('DELETE FROM schedules WHERE user_id = ? AND date = ?', [op.userId, op.date]);
        } else if (op.action === 'insert') {
          run('DELETE FROM schedules WHERE user_id = ? AND date = ?', [op.userId, op.date]);
          const id = uuid();
          run(
            'INSERT INTO schedules (id, user_id, date, shift_id, department_id, status, note, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime(\'now\'), datetime(\'now\'))',
            [id, op.userId, op.date, op.shiftId, op.deptId || null, 'draft', null, currentUser.userId]
          );
          results.push(id);
        }
      }
    });

    return res.json({
      code: 0,
      message: `成功导入${results.length}条排班${errors.length > 0 ? `，${errors.length}条异常` : ''}`,
      data: { ids: results, errors: errors.slice(0, 20) }
    });
  } catch (e: any) {
    console.error('Import schedule excel error:', e);
    return res.json({ code: 500, message: e.message });
  }
});

// 导出排班为 JSON
router.get('/export/json', authMiddleware, (req, res) => {
  try {
    const { department_id, start_date, end_date, status } = req.query;
    const conditions: string[] = ['1=1'];
    const params: any[] = [];
    if (department_id) { conditions.push('s.department_id = ?'); params.push(department_id); }
    if (start_date) { conditions.push('s.date >= ?'); params.push(start_date); }
    if (end_date) { conditions.push('s.date <= ?'); params.push(end_date); }
    if (status) { conditions.push('s.status = ?'); params.push(status); }
    const where = conditions.join(' AND ');

    const schedules = all(
      `SELECT s.user_id, u.name as user_name, u.username, u.department_id, d.name as department_name, s.date, s.shift_id, sh.name as shift_name, sh.start_time, sh.end_time, sh.is_night_shift
       FROM schedules s
       LEFT JOIN users u ON s.user_id = u.id
       LEFT JOIN shifts sh ON s.shift_id = sh.id
       LEFT JOIN departments d ON s.department_id = d.id
       WHERE ${where}
       ORDER BY u.name, s.date`,
      params
    );

    const userConditions: string[] = ['status = \'active\''];
    const userParams: any[] = [];
    if (department_id) { userConditions.push('department_id = ?'); userParams.push(department_id); }

    const users = all(
      `SELECT id, username, name, department_id, (SELECT name FROM departments WHERE id = users.department_id) AS department_name
       FROM users WHERE ${userConditions.join(' AND ')} ORDER BY name`,
      userParams
    );

    const userMap = new Map<string, any>(users.map((u: any) => [u.id, u]));
    for (const row of schedules) {
      if (row.user_id && !userMap.has(row.user_id)) {
        userMap.set(row.user_id, {
          id: row.user_id,
          username: row.username || '',
          name: row.user_name || '未知',
          department_id: row.department_id,
          department_name: row.department_name || '',
        });
      }
    }

    const scheduleMap = new Map<string, Map<string, any>>();
    for (const row of schedules) {
      if (!scheduleMap.has(row.user_id)) scheduleMap.set(row.user_id, new Map());
      scheduleMap.get(row.user_id)!.set(row.date, row);
    }

    const shiftMap = new Map<string, any>();
    for (const row of schedules) {
      if (row.shift_id && !shiftMap.has(row.shift_id) && row.start_time && row.end_time) {
        shiftMap.set(row.shift_id, row);
      }
    }

    const shiftDefinitions = Array.from(shiftMap.values()).map((row: any) => ({
      code: formatShiftCode(row.start_time),
      name: row.shift_name || undefined,
      workStart: row.start_time || '',
      workEnd: row.end_time || '',
      crossDay: !!row.is_night_shift,
      restPeriods: inferRestPeriods(row.start_time, row.end_time),
    }));

    const periodStart = formatIsoDate(String(start_date || '')) ||
      (schedules.length ? schedules.map((row: any) => row.date).sort()[0] : new Date().toISOString().slice(0, 10));
    const periodEnd = formatIsoDate(String(end_date || '')) ||
      (schedules.length ? schedules.map((row: any) => row.date).sort().slice(-1)[0] : new Date().toISOString().slice(0, 10));
    const dateList = buildDateRange(periodStart, periodEnd);

    const employees = Array.from(userMap.values()).map((user: any) => ({
      department: user.department_name || '',
      userId: user.id,
      employeeNo: user.username || '',
      name: user.name || '',
      schedules: dateList.map((date) => {
        const row = scheduleMap.get(user.id)?.get(date);
        if (!row) {
          return { date: formatExportDate(date), weekday: formatWeekday(date), type: 'empty' as const, shiftCode: null };
        }
        return {
          date: formatExportDate(date),
          weekday: formatWeekday(date),
          type: 'work' as const,
          shiftCode: formatShiftCode(row.start_time),
        };
      }),
    }));

    const departmentName = department_id
      ? get<any>('SELECT name FROM departments WHERE id = ?', [department_id])?.name || '指定部门'
      : '全部部门';

    const exportData = {
      meta: {
        title: `${departmentName} 排班表 ${periodStart} ~ ${periodEnd}`,
        period: { startDate: periodStart, endDate: periodEnd },
        generatedAt: new Date().toISOString(),
        notice: '时间必须严格按照现有格式，否则无法识别到钉钉考勤后台',
      },
      shiftDefinitions,
      employees,
    };

    res.json({ code: 0, data: exportData });
  } catch (e: any) {
    res.json({ code: 500, message: e.message });
  }
});

// 导入排班 JSON
router.post('/import/json', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  try {
    const { data } = req.body;
    if (data === undefined || data === null) {
      return res.json({ code: 400, message: '请提供排班数据' });
    }

    const currentUser = (req as any).user;
    const results: string[] = [];
    const errors: string[] = [];

    const users = all('SELECT id, name, username, department_id FROM users WHERE status = \'active\'');
    const userById = new Map(users.map((u: any) => [u.id, u]));
    const userByUsername = new Map(users.map((u: any) => [u.username, u]));
    const userByName = new Map(users.map((u: any) => [u.name, u]));

    const shifts = all('SELECT id, name, start_time, end_time FROM shifts');
    const shiftIdByCode = new Map<string, string>();
    const shiftIdByName = new Map<string, string>();
    for (const shift of shifts) {
      if (shift.start_time) {
        shiftIdByCode.set(formatShiftCode(shift.start_time), shift.id);
      }
      if (shift.name) {
        shiftIdByName.set(shift.name, shift.id);
      }
    }

    const createShiftFromDefinition = (def: any) => {
      if (!def || !def.code || !def.workStart || !def.workEnd) return null;
      if (shiftIdByCode.has(def.code)) return shiftIdByCode.get(def.code)!;
      const id = uuid();
      const name = def.name || def.code;
      const isNightShift = !!def.crossDay || String(def.workEnd).replace(':', '') <= String(def.workStart).replace(':', '');
      run(
        'INSERT INTO shifts (id, name, start_time, end_time, color, is_night_shift, department_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, datetime(\'now\'))',
        [id, name, def.workStart, def.workEnd, '#999999', isNightShift ? 1 : 0, null]
      );
      shiftIdByCode.set(def.code, id);
      if (name) shiftIdByName.set(name, id);
      return id;
    };

    const importShiftDefinitions = Array.isArray(data.shiftDefinitions) ? data.shiftDefinitions : [];
    const operations: Array<{ action: 'insert' | 'delete'; userId: string; date: string; shiftId?: string; department_id?: string; note?: string }> = [];

    if (Array.isArray(data)) {
      for (let i = 0; i < data.length; i++) {
        const entry = data[i];
        const date = formatIsoDate(entry.date || entry.Date || entry.date_str || entry.day);
        if (!date) {
          errors.push(`第${i + 1}条: 日期格式无效或缺失`);
          continue;
        }

        let user: any;
        if (entry.user_id) user = userById.get(entry.user_id);
        if (!user && entry.user_name) user = userByName.get(entry.user_name) || userByUsername.get(entry.user_name);
        if (!user && entry.username) user = userByUsername.get(entry.username) || userByName.get(entry.username);
        if (!user) {
          errors.push(`第${i + 1}条: 找不到用户 ${entry.user_id || entry.user_name || entry.username || ''}`);
          continue;
        }

        let shiftId = entry.shift_id || '';
        if (!shiftId && entry.shift_name) {
          shiftId = shiftIdByName.get(entry.shift_name) || '';
        }

        if (!shiftId) {
          errors.push(`第${i + 1}条: 找不到班次 ${entry.shift_name || entry.shift_id || ''}`);
          continue;
        }

        operations.push({ action: 'insert', userId: user.id, date, shiftId, department_id: entry.department_id || user.department_id || null, note: entry.note || null });
      }
    } else {
      if (!Array.isArray(data.employees)) {
        return res.json({ code: 400, message: '数据格式错误，employees 必须是数组' });
      }

      for (let i = 0; i < data.employees.length; i++) {
        const employee = data.employees[i];
        const employeeLabel = `员工${employee.name || employee.userId || employee.employeeNo || i + 1}`;
        let user: any;
        if (employee.userId) user = userById.get(employee.userId);
        if (!user && employee.userId) user = userByUsername.get(employee.userId) || userByName.get(employee.userId);
        if (!user && employee.username) user = userByUsername.get(employee.username);
        if (!user && employee.name) user = userByName.get(employee.name);
        if (!user && employee.employeeNo) user = userByUsername.get(employee.employeeNo) || userByName.get(employee.employeeNo);
        if (!user) {
          errors.push(`${employeeLabel}: 找不到用户`);
          continue;
        }
        if (!Array.isArray(employee.schedules)) {
          errors.push(`${employeeLabel}: schedules 必须为数组`);
          continue;
        }

        for (let j = 0; j < employee.schedules.length; j++) {
          const schedule = employee.schedules[j];
          const rowLabel = `${employeeLabel} 第${j + 1}条`;
          const date = formatIsoDate(schedule.date || schedule.dateString || schedule.day);
          if (!date) {
            errors.push(`${rowLabel}: 日期格式无效或缺失`);
            continue;
          }

          const type = String(schedule.type || '').toLowerCase();
          if (type === 'work') {
            const code = schedule.shiftCode || schedule.shift_code || schedule.shift || '';
            if (!code) {
              errors.push(`${rowLabel}: work 类型必须提供 shiftCode`);
              continue;
            }
            let shiftId = shiftIdByCode.get(code);
            if (!shiftId) {
              const def = importShiftDefinitions.find((d: any) => d.code === code);
              shiftId = createShiftFromDefinition(def) || undefined;
            }
            if (!shiftId) {
              errors.push(`${rowLabel}: 找不到班次代码 ${code}`);
              continue;
            }
            operations.push({ action: 'insert', userId: user.id, date, shiftId, department_id: user.department_id || null, note: schedule.note || null });
          } else if (type === 'rest' || type === 'empty' || type === 'clear') {
            operations.push({ action: 'delete', userId: user.id, date, department_id: user.department_id || null });
          } else {
            errors.push(`${rowLabel}: 非法 type 值 ${schedule.type}`);
          }
        }
      }
    }

    transaction(() => {
      for (const op of operations) {
        if (op.action === 'delete') {
          run('DELETE FROM schedules WHERE user_id = ? AND date = ?', [op.userId, op.date]);
          continue;
        }

        if (op.action === 'insert') {
          run('DELETE FROM schedules WHERE user_id = ? AND date = ?', [op.userId, op.date]);
          const id = uuid();
          run(
            'INSERT INTO schedules (id, user_id, date, shift_id, department_id, status, note, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime(\'now\'), datetime(\'now\'))',
            [id, op.userId, op.date, op.shiftId, op.department_id || null, 'draft', op.note || null, currentUser.userId]
          );
          results.push(id);
        }
      }
    });

    return res.json({
      code: 0,
      message: `成功导入${results.length}条排班${errors.length > 0 ? `，${errors.length}条异常` : ''}`,
      data: { ids: results, errors: errors.slice(0, 20) },
    });
  } catch (e: any) {
    return res.json({ code: 500, message: e.message });
  }
});

// ====== 参数路由（放在最后） ======

router.put('/:id', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  const { shift_id, status, note, date } = req.body;
  run(
    'UPDATE schedules SET shift_id=COALESCE(?,shift_id), status=COALESCE(?,status), note=COALESCE(?,note), date=COALESCE(?,date), updated_at=datetime(\'now\') WHERE id = ?',
    [shift_id || null, status || null, note || null, date || null, req.params.id]
  );
  res.json({ code: 0, message: '更新成功' });
});

router.delete('/:id', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  run('DELETE FROM schedules WHERE id = ?', [req.params.id]);
  res.json({ code: 0, message: '删除成功' });
});

// 一键清空排班
router.delete('/', authMiddleware, roleMiddleware('admin'), (req, res) => {
  const { department_id, start_date, end_date } = req.query as Record<string, string>;
  let sql = 'DELETE FROM schedules WHERE 1=1';
  const params: string[] = [];
  if (department_id) { sql += ' AND department_id = ?'; params.push(department_id); }
  if (start_date) { sql += ' AND date >= ?'; params.push(start_date); }
  if (end_date) { sql += ' AND date <= ?'; params.push(end_date); }
  run(sql, params);
  res.json({ code: 0, message: '清空成功' });
});

// ====== 批量排班 ======
router.post('/batch', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  const { user_ids, shift_id, start_date, end_date, department_id, skip_weekends, week_pattern } = req.body;
  // user_ids: string[], shift_id: string, start_date/end_date: YYYY-MM-DD
  // skip_weekends: boolean, week_pattern: number[] (0=Sun..6=Sat, which days to schedule)

  if (!user_ids?.length || !shift_id || !start_date || !end_date) {
    return res.json({ code: 400, message: '请选择员工、班次和日期范围' });
  }

  const dates = buildDateRange(start_date, end_date);
  if (dates.length === 0) return res.json({ code: 400, message: '日期范围无效' });
  if (dates.length > 62) return res.json({ code: 400, message: '日期范围不能超过两个月' });

  const user = (req as any).user;
  let created = 0;
  let skipped = 0;
  const conflicts: string[] = [];

  transaction(() => {
    for (const userId of user_ids) {
      for (const date of dates) {
        // 跳过周末
        if (skip_weekends) {
          const d = new Date(date);
          if (d.getDay() === 0 || d.getDay() === 6) { skipped++; continue; }
        }
        // 按周模式过滤
        if (week_pattern && week_pattern.length > 0) {
          const d = new Date(date);
          if (!week_pattern.includes(d.getDay())) { skipped++; continue; }
        }
        // 检查是否已有排班
        const existing = get<any>('SELECT id FROM schedules WHERE user_id = ? AND date = ?', [userId, date]);
        if (existing) { skipped++; continue; }

        const id = uuid();
        run(
          'INSERT INTO schedules (id, user_id, date, shift_id, department_id, status, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, datetime(\'now\'), datetime(\'now\'))',
          [id, userId, date, shift_id, department_id || null, 'draft', user.userId]
        );
        created++;
      }
    }
  });

  return res.json({ code: 0, message: `批量排班完成：新增 ${created} 条，跳过 ${skipped} 条`, data: { created, skipped } });
});

// ====== 排班冲突检测 ======
router.post('/check-conflicts', authMiddleware, (req, res) => {
  const { user_id, date, shift_id } = req.body;
  const warnings: string[] = [];

  if (!user_id || !date) {
    return res.json({ code: 0, data: { conflicts: [], warnings: [] } });
  }

  // 1. 同日重复排班
  const sameDay = get<any>(
    'SELECT s.*, sh.name as shift_name FROM schedules s LEFT JOIN shifts sh ON s.shift_id = sh.id WHERE s.user_id = ? AND s.date = ?',
    [user_id, date]
  );
  if (sameDay) {
    warnings.push(`该员工当天已有排班（${sameDay.shift_name || '未知班次'}）`);
  }

  // 2. 获取部门规则
  const userDept = get<any>(
    'SELECT d.* FROM users u LEFT JOIN departments d ON u.department_id = d.id WHERE u.id = ?',
    [user_id]
  );
  const maxConsecutive = userDept?.max_consecutive_days || 6;
  const minRestHours = userDept?.min_rest_hours || 12;
  const nightShiftRest = userDept?.night_shift_rest || 12;

  // 3. 连续工作天数检测
  const dateObj = new Date(date);
  const checkDates: string[] = [];
  for (let i = 1; i <= maxConsecutive; i++) {
    const d = new Date(dateObj);
    d.setDate(d.getDate() - i);
    checkDates.push(d.toISOString().slice(0, 10));
  }
  const consecutiveBefore = all<any>(
    `SELECT DISTINCT date FROM schedules WHERE user_id = ? AND date IN (${checkDates.map(() => '?').join(',')}) ORDER BY date DESC`,
    [user_id, ...checkDates]
  );
  if (consecutiveBefore.length >= maxConsecutive) {
    warnings.push(`该员工已连续工作 ${consecutiveBefore.length} 天，超过部门规则上限 ${maxConsecutive} 天`);
  }

  // 4. 班次间隔检测（前一天的班次结束时间 vs 当天班次开始时间）
  if (shift_id) {
    const currentShift = get<any>('SELECT * FROM shifts WHERE id = ?', [shift_id]);
    const prevDate = new Date(dateObj);
    prevDate.setDate(prevDate.getDate() - 1);
    const prevDateStr = prevDate.toISOString().slice(0, 10);
    const prevSchedule = get<any>(
      'SELECT sh.* FROM schedules s LEFT JOIN shifts sh ON s.shift_id = sh.id WHERE s.user_id = ? AND s.date = ?',
      [user_id, prevDateStr]
    );
    if (prevSchedule && currentShift) {
      const prevEnd = parseInt(prevSchedule.end_time?.replace(':', '') || '0');
      const currStart = parseInt(currentShift.start_time?.replace(':', '') || '0');
      // 简单计算：如果前一天班次结束较晚且当天开始较早
      if (prevSchedule.is_night_shift && currStart < 1200) {
        warnings.push(`前一天为夜班，当天班次开始较早，休息时间可能不足 ${nightShiftRest} 小时`);
      } else if (prevEnd > 2000 && currStart < 800) {
        warnings.push(`前一天班次结束较晚(${prevSchedule.end_time})，当天开始较早(${currentShift.start_time})，休息时间可能不足`);
      }
    }
  }

  // 5. 同一天该部门/全局的班次覆盖度分析
  const sameDaySchedules = all<any>(
    `SELECT s.user_id, u.name as user_name, sh.name as shift_name, sh.start_time, sh.end_time
     FROM schedules s
     LEFT JOIN users u ON s.user_id = u.id
     LEFT JOIN shifts sh ON s.shift_id = sh.id
     WHERE s.date = ? AND s.user_id != ?`,
    [date, user_id]
  );
  if (sameDaySchedules.length > 0 && shift_id) {
    const currentShift = get<any>('SELECT * FROM shifts WHERE id = ?', [shift_id]);
    if (currentShift) {
      // 检查与当天其他人班次的重叠
      const overlapping = sameDaySchedules.filter((s: any) => {
        if (!s.start_time || !s.end_time) return false;
        const overlapStart = currentShift.start_time > s.start_time ? currentShift.start_time : s.start_time;
        const overlapEnd = currentShift.end_time < s.end_time ? currentShift.end_time : s.end_time;
        return overlapStart < overlapEnd;
      });
      if (overlapping.length > 0) {
        const names = overlapping.map((s: any) => `${s.user_name}(${s.shift_name})`).join('、');
        warnings.push(`提示：当天同时段有 ${overlapping.length} 人在岗（${names}），请确认人力是否合理`);
      }
    }
  }

  return res.json({ code: 0, data: { warnings, hasConflict: warnings.length > 0 } });
});

export default router;
