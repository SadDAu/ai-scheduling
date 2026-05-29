import { Router } from 'express';
import { authMiddleware, roleMiddleware } from '../auth.js';
import { get, run, all } from '../db.js';
import { v4 as uuid } from 'uuid';
import * as XLSX from 'xlsx';

const router = Router();

// Get workload records for a specific date range
router.get('/', authMiddleware, async (req, res) => {
  const { start_date, end_date, user_id, department_id } = req.query;
  const whereClauses: string[] = [];
  const params: any[] = [];
  
  if (start_date) {
    whereClauses.push('w.date >= ?');
    params.push(start_date);
  }
  if (end_date) {
    whereClauses.push('w.date <= ?');
    params.push(end_date);
  }
  if (user_id) {
    whereClauses.push('w.user_id = ?');
    params.push(user_id);
  }
  if (department_id) {
    whereClauses.push('w.department_id = ?');
    params.push(department_id);
  }
  
  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
  
  const rows = all<any>(
    `SELECT 
      w.id, w.user_id, u.name as user_name, w.department_id, d.name as department_name, w.date, 
      w.case_count, w.busy_level, w.busy_slots, w.notes
     FROM workload_records w
     LEFT JOIN users u ON w.user_id = u.id
     LEFT JOIN departments d ON w.department_id = d.id
     ${whereSql} ORDER BY w.date DESC, w.user_id`,
    params
  );
  
  res.json({ code: 0, data: rows });
});

// Get workload statistics
router.get('/stats', authMiddleware, async (req, res) => {
  const { start_date, end_date, department_id } = req.query;
  const whereClauses = [];
  const params = [];
  
  if (start_date) {
    whereClauses.push('date >= ?');
    params.push(start_date);
  }
  if (end_date) {
    whereClauses.push('date <= ?');
    params.push(end_date);
  }
  if (department_id) {
    whereClauses.push('department_id = ?');
    params.push(department_id);
  }
  
  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
  
  const stats = all<any>(
    `SELECT 
      date,
      SUM(case_count) as total_cases,
      COUNT(DISTINCT user_id) as total_employees,
      AVG(case_count) as avg_cases_per_employee,
      SUM(CASE WHEN busy_level = 'high' THEN 1 ELSE 0 END) as high_count,
      SUM(CASE WHEN busy_level = 'medium' THEN 1 ELSE 0 END) as medium_count,
      SUM(CASE WHEN busy_level = 'low' THEN 1 ELSE 0 END) as low_count
     FROM workload_records ${whereSql}
     GROUP BY date
     ORDER BY date`,
    params
  );
  
  res.json({ code: 0, data: stats });
});

// Get employee workload summary
router.get('/summary', authMiddleware, async (req, res) => {
  const { start_date, end_date, department_id } = req.query;
  const whereClauses = [];
  const params = [];
  
  if (start_date) {
    whereClauses.push('date >= ?');
    params.push(start_date);
  }
  if (end_date) {
    whereClauses.push('date <= ?');
    params.push(end_date);
  }
  if (department_id) {
    whereClauses.push('department_id = ?');
    params.push(department_id);
  }
  
  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
  
  const summary = all<any>(
    `SELECT 
      w.user_id,
      u.name as user_name,
      COUNT(*) as total_records,
      SUM(w.case_count) as total_cases,
      AVG(w.case_count) as avg_cases_per_day,
      w.busy_level as avg_busy_level
     FROM workload_records w
     LEFT JOIN users u ON w.user_id = u.id
     ${whereSql}
     GROUP BY w.user_id, u.name, w.busy_level
     ORDER BY total_cases DESC`,
    params
  );
  
  res.json({ code: 0, data: summary });
});

// Create or update workload record
router.post('/', authMiddleware, async (req, res) => {
  const { user_id, date, case_count, busy_level, busy_slots, notes, department_id } = req.body;
  
  if (!user_id || !date || case_count === undefined || !busy_level) {
    return res.json({ code: 400, message: '请提供完整的工作量数据' });
  }
  
  // 如果没有传 department_id，从用户表查找
  let deptId = department_id || null;
  if (!deptId) {
    const userRow = get<{ department_id: string }>(
      'SELECT department_id FROM users WHERE id = ?', [user_id]
    );
    deptId = userRow?.department_id || null;
  }
  
  const existing = get<{ id: string }>(
    'SELECT id FROM workload_records WHERE user_id = ? AND date = ?',
    [user_id, date]
  );
  
  const workloadData = {
    user_id,
    date,
    case_count,
    busy_level,
    busy_slots: busy_slots || [],
    notes: notes || '',
    department_id: deptId,
  };
  
  if (existing) {
    run(
      'UPDATE workload_records SET case_count = ?, busy_level = ?, busy_slots = ?, notes = ?, department_id = ?, updated_at = datetime(\'now\') WHERE id = ?',
      [workloadData.case_count, workloadData.busy_level, JSON.stringify(workloadData.busy_slots), workloadData.notes, workloadData.department_id, existing.id]
    );
  } else {
    run(
      'INSERT INTO workload_records (id, user_id, date, case_count, busy_level, busy_slots, notes, department_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime(\'now\'), datetime(\'now\'))',
      [uuid(), workloadData.user_id, workloadData.date, workloadData.case_count, workloadData.busy_level, JSON.stringify(workloadData.busy_slots), workloadData.notes, workloadData.department_id]
    );
  }
  
  return res.json({ code: 0, message: '工作量数据已保存' });
});

// Update workload record by ID
router.put('/:id', authMiddleware, async (req, res) => {
  const { id } = req.params;
  const { user_id, date, case_count, busy_level, busy_slots, notes, department_id } = req.body;
  
  const existing = get<{ id: string }>('SELECT id FROM workload_records WHERE id = ?', [id]);
  if (!existing) {
    return res.json({ code: 404, message: '记录不存在' });
  }
  
  const updates: string[] = [];
  const params: any[] = [];
  
  if (user_id !== undefined) { updates.push('user_id = ?'); params.push(user_id); }
  if (date !== undefined) { updates.push('date = ?'); params.push(date); }
  if (case_count !== undefined) { updates.push('case_count = ?'); params.push(case_count); }
  if (busy_level !== undefined) { updates.push('busy_level = ?'); params.push(busy_level); }
  if (busy_slots !== undefined) { updates.push('busy_slots = ?'); params.push(JSON.stringify(busy_slots)); }
  if (notes !== undefined) { updates.push('notes = ?'); params.push(notes); }
  if (department_id !== undefined) { updates.push('department_id = ?'); params.push(department_id); }
  
  if (updates.length > 0) {
    updates.push("updated_at = datetime('now')");
    params.push(id);
    run(`UPDATE workload_records SET ${updates.join(', ')} WHERE id = ?`, params);
  }
  
  return res.json({ code: 0, message: '工作量数据已更新' });
});

// Batch create/update workload records
router.post('/batch', authMiddleware, async (req, res) => {
  const records = req.body as any[];
  
  if (!records || records.length === 0) {
    return res.json({ code: 400, message: '请提供工作量数据' });
  }
  
  let saved = 0;
  for (const record of records) {
    const { user_id, date, case_count, busy_level, busy_slots, notes, department_id } = record;
    
    if (!user_id || !date || case_count === undefined || !busy_level) {
      continue;
    }
    
    const existing = get<{ id: string }>(
      'SELECT id FROM workload_records WHERE user_id = ? AND date = ?',
      [user_id, date]
    );
    
    const workloadData = {
      user_id,
      date,
      case_count,
      busy_level,
      busy_slots: busy_slots || [],
      notes: notes || '',
      department_id
    };
    
    if (existing) {
      run(
        'UPDATE workload_records SET case_count = ?, busy_level = ?, busy_slots = ?, notes = ?, department_id = ?, updated_at = datetime(\'now\') WHERE id = ?',
        [workloadData.case_count, workloadData.busy_level, JSON.stringify(workloadData.busy_slots), workloadData.notes, workloadData.department_id, existing.id]
      );
    } else {
      run(
        'INSERT INTO workload_records (id, user_id, date, case_count, busy_level, busy_slots, notes, department_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime(\'now\'), datetime(\'now\'))',
        [uuid(), workloadData.user_id, workloadData.date, workloadData.case_count, workloadData.busy_level, JSON.stringify(workloadData.busy_slots), workloadData.notes, workloadData.department_id]
      );
    }
    saved++;
  }
  
  return res.json({ code: 0, message: `已保存 ${saved} 条工作量数据` });
});

// Delete workload record
router.delete('/:id', authMiddleware, roleMiddleware('admin', 'manager'), async (req, res) => {
  const { id } = req.params;
  
  const record = get<{ id: string }>('SELECT id FROM workload_records WHERE id = ?', [id]);
  if (!record) {
    return res.json({ code: 404, message: '记录不存在' });
  }
  
  run('DELETE FROM workload_records WHERE id = ?', [id]);
  
  res.json({ code: 0, message: '工作量数据已删除' });
});

// Export workload data to Excel
router.get('/export/excel', authMiddleware, async (req, res) => {
  try {
    const rows = all<{ 
      id: string;
      user_id: string;
      user_name: string;
      department_id: string;
      department_name: string;
      date: string;
      case_count: number;
      busy_level: string;
      busy_slots: string;
      notes: string;
    }>(`SELECT w.id, w.user_id, u.name as user_name, w.department_id, d.name as department_name, 
        w.date, w.case_count, w.busy_level, w.busy_slots, w.notes
        FROM workload_records w
        LEFT JOIN users u ON w.user_id = u.id
        LEFT JOIN departments d ON w.department_id = d.id
        ORDER BY w.date DESC, w.user_id`);
    
    const data = rows.map(r => ({
      '员工ID': r.user_id,
      '员工姓名': r.user_name,
      '部门ID': r.department_id,
      '部门名称': r.department_name,
      '日期': r.date,
      'Case数量': r.case_count,
      '繁忙程度': r.busy_level,
      '繁忙时间段': r.busy_slots,
      '备注': r.notes
    }));
    
    const ws = XLSX.utils.json_to_sheet(data);
    ws['!cols'] = [{ wch: 12 }, { wch: 15 }, { wch: 12 }, { wch: 15 }, { wch: 12 }, { wch: 10 }, { wch: 10 }, { wch: 30 }, { wch: 30 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '工作量数据');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent('工作量数据.xlsx')}`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buf);
  } catch (e: any) {
    res.json({ code: 500, message: e.message });
  }
});

// Import workload data from Excel
router.post('/import/excel', authMiddleware, async (req, res) => {
  try {
    const { fileData } = req.body;
    if (!fileData) return res.json({ code: 400, message: '请上传Excel文件' });
    
    const buf = Buffer.from(fileData, 'base64');
    const wb = XLSX.read(buf, { type: 'buffer' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<any>(ws);
    
    let saved = 0;
    for (const row of rows) {
      // 支持员工姓名（自动查找ID）
      let user_id = row['员工ID'] || row['userId'];
      const userName = row['员工姓名'] || row['userName'] || row['员工'] || row['姓名'];
      if (!user_id && userName) {
        const user = get<any>('SELECT id FROM users WHERE name = ?', [String(userName).trim()]);
        if (user) user_id = user.id;
      }

      const date = row['日期'] || row['date'];
      const case_count = row['Case数量'] || row['caseCount'] || row['case_count'];
      const busy_level = row['繁忙程度'] || row['busyLevel'] || row['busy_level'];
      
      if (!user_id || !date || case_count === undefined || !busy_level) {
        continue;
      }
      
      const busy_slots: string[] = [];
      const notes = row['备注'] || row['notes'] || '';

      // 支持部门名称（自动查找ID）
      let department_id = row['部门ID'] || row['departmentId'] || row['department_id'];
      const deptName = row['部门名称'] || row['deptName'];
      if (!department_id && deptName) {
        const dept = get<any>('SELECT id FROM departments WHERE name = ?', [String(deptName).trim()]);
        if (dept) department_id = dept.id;
      }
      
      const existing = get<{ id: string }>(
        'SELECT id FROM workload_records WHERE user_id = ? AND date = ?',
        [user_id, date]
      );
      
      const workloadData = {
        user_id,
        date,
        case_count,
        busy_level,
        busy_slots,
        notes,
        department_id,
      };
      
      if (existing) {
        run(
          'UPDATE workload_records SET case_count = ?, busy_level = ?, busy_slots = ?, notes = ?, department_id = ?, updated_at = datetime(\'now\') WHERE id = ?',
          [workloadData.case_count, workloadData.busy_level, JSON.stringify(workloadData.busy_slots), workloadData.notes, workloadData.department_id, existing.id]
        );
      } else {
        run(
          'INSERT INTO workload_records (id, user_id, date, case_count, busy_level, busy_slots, notes, department_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime(\'now\'), datetime(\'now\'))',
          [uuid(), workloadData.user_id, workloadData.date, workloadData.case_count, workloadData.busy_level, JSON.stringify(workloadData.busy_slots), workloadData.notes, workloadData.department_id]
        );
      }
      saved++;
    }
    
    return res.json({ code: 0, message: `导入完成：共保存 ${saved} 条工作量数据` });
  } catch (e: any) {
    return res.json({ code: 500, message: e.message });
  }
});

export default router;