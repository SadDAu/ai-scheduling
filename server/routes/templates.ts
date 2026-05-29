import { Router } from 'express';
import { authMiddleware, roleMiddleware } from '../auth.js';
import { all, get, run } from '../db.js';
import { v4 as uuid } from 'uuid';
import * as XLSX from 'xlsx';

const router = Router();

router.get('/', authMiddleware, (req, res) => {
  const { department_id } = req.query;
  const params: any[] = [];
  let sql = 'SELECT t.*, d.name as department_name, u.name as creator_name FROM schedule_templates t LEFT JOIN departments d ON t.department_id = d.id LEFT JOIN users u ON t.created_by = u.id WHERE 1=1';
  if (department_id) { sql += ' AND t.department_id = ?'; params.push(department_id); }
  sql += ' ORDER BY t.created_at DESC';
  const templates = all(sql, params);
  res.json({ code: 0, data: templates });
});

// 导出模板为 Excel
router.get('/export/excel', authMiddleware, (req, res) => {
  try {
    const { department_id } = req.query;
    const params: any[] = [];
    let sql = `SELECT t.name, t.description, t.config, d.name as department_name, u.name as creator_name, t.created_at
               FROM schedule_templates t
               LEFT JOIN departments d ON t.department_id = d.id
               LEFT JOIN users u ON t.created_by = u.id WHERE 1=1`;
    if (department_id) { sql += ' AND t.department_id = ?'; params.push(department_id); }
    sql += ' ORDER BY t.created_at DESC';
    const templates = all(sql, params);

    // 获取所有班次信息用于映射
    const shifts = all('SELECT id, name, start_time, end_time, color, is_night_shift FROM shifts');
    const shiftMap = new Map(shifts.map((s: any) => [s.id, s]));

    // 获取所有员工信息用于映射
    const users = all('SELECT id, name, username FROM users');
    const userMap = new Map(users.map((u: any) => [u.id, u]));

    const wb = XLSX.utils.book_new();

    // Sheet 1: 模板概览
    const overviewData = templates.map((t: any) => {
      let entryCount = 0;
      try {
        const config = typeof t.config === 'string' ? JSON.parse(t.config) : t.config;
        entryCount = (config.entries || []).length;
      } catch { /* ignore */ }
      return {
        '模板名称': t.name,
        '描述': t.description || '',
        '所属部门': t.department_name || '通用',
        '创建者': t.creator_name || '未知',
        '排班条目数': entryCount,
        '创建时间': t.created_at?.slice(0, 10) || '',
      };
    });
    const ws1 = XLSX.utils.json_to_sheet(overviewData);
    // 设置列宽
    ws1['!cols'] = [
      { wch: 20 }, { wch: 30 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 14 }
    ];
    XLSX.utils.book_append_sheet(wb, ws1, '模板概览');

    // Sheet 2: 每个模板一个区块的排班明细
    const detailRows: any[] = [];
    for (const t of templates) {
      // 添加模板标题行
      detailRows.push({
        '模板名称': `【${t.name}】`,
        '描述': t.description || '',
        '所属部门': t.department_name || '通用',
        '员工姓名': '',
        '日期': '',
        '班次': '',
        '班次时间': '',
        '备注': '',
      });
      try {
        const config = typeof t.config === 'string' ? JSON.parse(t.config) : t.config;
        const entries = config.entries || [];
        for (const entry of entries) {
          const userInfo = userMap.get(entry.user_id);
          const shiftInfo = shiftMap.get(entry.shift_id);
          detailRows.push({
            '模板名称': '',
            '描述': '',
            '所属部门': '',
            '员工姓名': userInfo?.name || entry.user_id || '',
            '日期': entry.date || '',
            '班次': shiftInfo?.name || entry.shift_id || '',
            '班次时间': shiftInfo ? `${shiftInfo.start_time}-${shiftInfo.end_time}` : '',
            '备注': entry.note || '',
          });
        }
      } catch { /* ignore */ }
      // 空行分隔
      detailRows.push({});
    }
    const ws2 = XLSX.utils.json_to_sheet(detailRows);
    ws2['!cols'] = [
      { wch: 20 }, { wch: 30 }, { wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 10 }, { wch: 18 }, { wch: 20 }
    ];
    XLSX.utils.book_append_sheet(wb, ws2, '排班明细');

    // Sheet 3: 班次参考表
    const shiftData = shifts.map((s: any) => ({
      '班次名称': s.name,
      '开始时间': s.start_time,
      '结束时间': s.end_time,
      '颜色': s.color,
      '是否夜班': s.is_night_shift ? '是' : '否',
    }));
    const ws3 = XLSX.utils.json_to_sheet(shiftData);
    ws3['!cols'] = [
      { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 10 }, { wch: 10 }
    ];
    XLSX.utils.book_append_sheet(wb, ws3, '班次参考');

    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent('排班模板_' + new Date().toISOString().slice(0, 10) + '.xlsx')}`);
    res.send(buffer);
  } catch (e: any) {
    console.error('Export excel error:', e);
    res.json({ code: 500, message: e.message });
  }
});

// 导入模板从 Excel
router.post('/import/excel', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  try {
    const { fileData, fileName } = req.body; // base64 编码的文件数据
    if (!fileData) return res.json({ code: 400, message: '请提供Excel文件数据' });

    const buffer = Buffer.from(fileData, 'base64');
    const wb = XLSX.read(buffer, { type: 'buffer' });

    // 获取班次和员工映射
    const shifts = all('SELECT id, name FROM shifts');
    const shiftNameMap = new Map(shifts.map((s: any) => [s.name, s.id]));

    const users = all('SELECT id, name, username FROM users');
    const userNameMap = new Map(users.map((u: any) => [u.name, u.id]));

    const departments = all('SELECT id, name FROM departments');
    const deptNameMap = new Map(departments.map((d: any) => [d.name, d.id]));

    const currentUser = (req as any).user;
    const results: string[] = [];

    // 尝试从"排班明细"sheet读取
    let detailSheet = wb.Sheets['排班明细'];
    if (!detailSheet) {
      // 如果没有排班明细sheet，尝试第二个sheet
      const sheetNames = wb.SheetNames;
      if (sheetNames.length >= 2) detailSheet = wb.Sheets[sheetNames[1]];
    }

    if (detailSheet) {
      const detailData = XLSX.utils.sheet_to_json(detailSheet);
      let currentTemplate: { name: string; description: string; department_id: string | null; entries: any[] } | null = null;

      for (const row of detailData as any[]) {
        const tplName = row['模板名称'] || '';
        // 检测模板标题行（以【】包裹的名称）
        if (tplName.startsWith('【') && tplName.endsWith('】')) {
          // 保存前一个模板
          if (currentTemplate && currentTemplate.entries.length > 0) {
            const id = uuid();
            run(
              'INSERT INTO schedule_templates (id, name, description, config, department_id, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, datetime(\'now\'))',
              [id, currentTemplate.name, currentTemplate.description || null, JSON.stringify({ entries: currentTemplate.entries }), currentTemplate.department_id, currentUser.userId]
            );
            results.push(id);
          }
          currentTemplate = {
            name: tplName.slice(1, -1),
            description: row['描述'] || '',
            department_id: deptNameMap.get(row['所属部门']) || null,
            entries: [],
          };
        } else if (currentTemplate && row['员工姓名']) {
          // 排班条目行
          const userName = String(row['员工姓名']);
          const shiftName = String(row['班次']);
          const userId = userNameMap.get(userName) || '';
          const shiftId = shiftNameMap.get(shiftName) || '';
          if (userId && shiftId) {
            currentTemplate.entries.push({
              user_id: userId,
              date: row['日期'] || '',
              shift_id: shiftId,
              note: row['备注'] || '',
            });
          }
        }
      }
      // 保存最后一个模板
      if (currentTemplate && currentTemplate.entries.length > 0) {
        const id = uuid();
        run(
          'INSERT INTO schedule_templates (id, name, description, config, department_id, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, datetime(\'now\'))',
          [id, currentTemplate.name, currentTemplate.description || null, JSON.stringify({ entries: currentTemplate.entries }), currentTemplate.department_id, currentUser.userId]
        );
        results.push(id);
      }
    }

    // 如果没有排班明细sheet，尝试从概览sheet读取（只导入基本信息）
    if (results.length === 0) {
      const overviewSheet = wb.Sheets['模板概览'] || wb.Sheets[wb.SheetNames[0]];
      if (overviewSheet) {
        const overviewData = XLSX.utils.sheet_to_json(overviewSheet);
        for (const row of overviewData as any[]) {
          const name = row['模板名称'];
          if (!name) continue;
          const id = uuid();
          const deptName = row['所属部门'];
          run(
            'INSERT INTO schedule_templates (id, name, description, config, department_id, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, datetime(\'now\'))',
            [id, name, row['描述'] || null, JSON.stringify({ entries: [] }), deptNameMap.get(deptName) || null, currentUser.userId]
          );
          results.push(id);
        }
      }
    }

    return res.json({ code: 0, message: `成功导入${results.length}个模板`, data: { ids: results } });
  } catch (e: any) {
    console.error('Import excel error:', e);
    return res.json({ code: 500, message: e.message });
  }
});

router.get('/:id', authMiddleware, (req, res) => {
  const template = get('SELECT t.*, d.name as department_name FROM schedule_templates t LEFT JOIN departments d ON t.department_id = d.id WHERE t.id = ?', [req.params.id]);
  if (!template) return res.json({ code: 404, message: '模板不存在' });
  return res.json({ code: 0, data: template });
});

router.post('/', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  const { name, description, config, department_id } = req.body;
  if (!name) return res.json({ code: 400, message: '模板名称不能为空' });
  const user = (req as any).user;
  const id = uuid();
  run('INSERT INTO schedule_templates (id, name, description, config, department_id, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, datetime(\'now\'))',
    [id, name, description || null, JSON.stringify(config || {}), department_id || null, user.userId]);
  return res.json({ code: 0, message: '创建成功', data: { id } });
});

router.put('/:id', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  const { name, description, config, department_id } = req.body;
  run('UPDATE schedule_templates SET name=COALESCE(?,name), description=COALESCE(?,description), config=COALESCE(?,config), department_id=COALESCE(?,department_id) WHERE id = ?',
    [name || null, description || null, config ? JSON.stringify(config) : null, department_id || null, req.params.id]);
  res.json({ code: 0, message: '更新成功' });
});

router.delete('/:id', authMiddleware, roleMiddleware('admin', 'manager'), (req, res) => {
  run('DELETE FROM schedule_templates WHERE id = ?', [req.params.id]);
  res.json({ code: 0, message: '删除成功' });
});

export default router;
