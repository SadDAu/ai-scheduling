import { Router } from 'express';
import { authMiddleware } from '../auth.js';
import * as XLSX from 'xlsx';

const router = Router();

// 下载空白模板（用于用户填入数据后导入）
router.get('/:type', authMiddleware, (_req, res) => {
  const type = _req.params.type;

  // ⚠️ 列名必须与对应导入代码读取的 key 完全一致，不能加 * 等后缀
  const templates: Record<string, { sheetName: string; headers: string[]; sampleData: any[][] }> = {
    employees: {
      sheetName: '员工模板',
      headers: ['姓名', '用户名', '密码', '角色', '部门', '邮箱', '电话', '状态'],
      sampleData: [
        ['张三', 'zhangsan', '123456', 'employee', '技术部', 'zhang@example.com', '13800138000', 'active'],
        ['李四', 'lisi', '', 'employee', '', '', '', 'active'],
      ],
    },
    departments: {
      sheetName: '部门模板',
      headers: ['部门名称', '描述', '上级部门', '最大连续工作', '最少休息时间(h)', '每周最少休息', '夜班后休息(h)', '公平分配夜班'],
      sampleData: [
        ['技术部', '负责技术研发', '', '6', '12', '2', '12', '是'],
        ['前端组', '前端开发小组', '技术部', '', '', '', '', ''],
      ],
    },
    shifts: {
      sheetName: '班次模板',
      headers: ['班次名称', '开始时间', '结束时间', '颜色', '是否夜班', '部门名称'],
      sampleData: [
        ['早班', '08:00', '16:00', '#0052D9', '否', ''],
        ['中班', '16:00', '00:00', '#E37318', '否', ''],
        ['夜班', '00:00', '08:00', '#2BA471', '是', ''],
      ],
    },
    schedules: {
      sheetName: '排班模板',
      headers: ['员工姓名', '日期', '班次名称'],
      sampleData: [
        ['张三', '2025-06-01', '早班'],
        ['李四', '2025-06-01', '中班'],
      ],
    },
    templates: {
      sheetName: '排班模板',
      headers: ['模板名称', '描述', '部门名称'],
      sampleData: [
        ['周一至周五常规', '工作日标准排班', '技术部'],
      ],
    },
    leaves: {
      sheetName: '请假模板',
      headers: ['请假类型', '开始日期', '结束日期', '原因'],
      sampleData: [
        ['年假', '2025-06-01', '2025-06-03', '休假'],
        ['事假', '2025-06-05', '2025-06-05', '个人事务'],
      ],
    },
    'leave-balances': {
      sheetName: '假期余额模板',
      headers: ['员工姓名', '假期类型', '总额度(天)', '备注'],
      sampleData: [
        ['张三', '年假', '10', '年度初始化'],
        ['张三', '病假', '5', '年度初始化'],
      ],
    },
    workload: {
      sheetName: '工作量模板',
      headers: ['员工姓名', '日期', 'Case数量', '繁忙程度', '备注', '部门名称'],
      sampleData: [
        ['张三', '2025-06-01', '15', 'medium', '', ''],
      ],
    },
    settings: {
      sheetName: '系统配置模板',
      headers: ['设置键', '设置值', '说明'],
      sampleData: [
        ['system_title', '排班管理系统', '系统标题'],
        ['schedule_max_consecutive_days', '6', '最大连续工作天数'],
        ['schedule_min_rest_hours', '12', '最少休息时间(小时)'],
        ['ai_model', 'gpt-4o', 'AI模型名称'],
        ['ai_base_url', 'https://api.openai.com/v1', 'AI API地址'],
      ],
    },
  };

  const tmpl = templates[type];
  if (!tmpl) {
    return res.json({ code: 404, message: `未知模板类型: ${type}。支持: ${Object.keys(templates).join(', ')}` });
  }

  const wb = XLSX.utils.book_new();

  // Sheet 1: 填写说明（按模板类型定制）
  const typeGuides: Record<string, string[]> = {
    employees: [
      '📋 使用说明 — 员工导入模板',
      '',
      '🔴 必填列：姓名、用户名',
      '⚪ 可选列：密码、角色、部门、邮箱、电话、状态',
      '',
      '1. 第1行是列标题，请勿修改或删除',
      '2. 第2行是示例数据，导入时会被自动跳过',
      '3. 密码为空时，第3行之后的员工使用上传时的默认密码',
      '4. 角色可选值: admin(管理员), manager(经理), employee(员工)，默认为 employee',
      '5. 状态可选值: active(在职), inactive(离职)，默认为 active',
      '6. 部门列填写部门名称，系统自动匹配已有部门',
      '7. 邮箱、电话等选填，留空即可',
    ],
    departments: [
      '📋 使用说明 — 部门导入模板',
      '',
      '🔴 必填列：部门名称',
      '⚪ 可选列：描述、上级部门、排班规则参数（最大连续工作…公平夜班）',
      '',
      '1. 第1行是列标题，请勿修改或删除',
      '2. 排班规则参数不填时使用系统默认值',
      '3. 默认值：最大连续工作=6天, 最少休息=12h, 每周休息=2天, 夜班休息=12h',
      '4. 公平分配夜班：填"是"或"否"，默认为否',
      '5. 上级部门填写已存在的部门名称，支持两轮导入（先建父再建子）',
    ],
    shifts: [
      '📋 使用说明 — 班次导入模板',
      '',
      '🔴 必填列：班次名称、开始时间、结束时间',
      '⚪ 可选列：颜色、是否夜班、部门名称',
      '',
      '1. 时间格式为 HH:MM（24小时制），如 08:00、16:00',
      '2. 颜色格式为十六进制 #RRGGBB',
      '3. 是否夜班填"是"或"否"',
      '4. 部门名称可留空表示通用班次',
    ],
    schedules: [
      '📋 使用说明 — 排班导入模板',
      '',
      '🔴 必填列：员工姓名、日期、班次名称',
      '',
      '1. 日期格式为 YYYY-MM-DD，如 2025-06-01',
      '2. 员工姓名和班次名称请与系统中已有的一致',
      '3. 批量导入排班前建议先下载模板并在模板中填写',
    ],
    templates: [
      '📋 使用说明 — 排班模板导入',
      '',
      '🔴 必填列：模板名称',
      '⚪ 可选列：描述、部门名称',
      '',
      '1. 此模板适用于创建空的排班模板框架',
      '2. 详细条目（员工、日期、班次）请在系统内通过模板编辑页面添加',
      '3. 部门名称可留空表示通用模板',
    ],
    leaves: [
      '📋 使用说明 — 请假导入模板',
      '',
      '🔴 必填列：请假类型、开始日期、结束日期',
      '⚪ 可选列：原因',
      '',
      '1. 日期格式为 YYYY-MM-DD',
      '2. 请假类型可选值: 年假, 病假, 事假, 其他',
      '3. 导入的请假将自动提交至当前登录用户',
    ],
    'leave-balances': [
      '📋 使用说明 — 假期余额导入模板',
      '',
      '🔴 必填列：员工姓名、假期类型、总额度(天)',
      '⚪ 可选列：备注',
      '',
      '1. 假期类型可选值: 年假(annual), 病假(sick), 事假(personal), 其他(other)',
      '2. 总额度为数字，如 5、10、15',
      '3. 导入后额度将自动应用到当前年份',
      '4. 已存在的记录会被更新，不存在的会新建',
    ],
    workload: [
      '📋 使用说明 — 工作量导入模板',
      '',
      '🔴 必填列：员工姓名、日期、Case数量、繁忙程度',
      '⚪ 可选列：备注、部门名称',
      '',
      '1. 日期格式为 YYYY-MM-DD',
      '2. 繁忙程度可选值: high(繁忙), medium(中等), low(轻松)',
      '3. Case数量为数字，如 5、10、15',
      '4. 员工姓名填写真实姓名，系统自动匹配用户',
      '5. 部门名称可留空，系统自动从员工所属部门获取',
      '6. 每天每人仅一条记录，重复导入会更新已有数据',
    ],
    settings: [
      '📋 使用说明 — 系统配置导入模板',
      '',
      '🔴 必填列：设置键、设置值',
      '⚪ 可选列：说明',
      '',
      '1. 设置键请使用系统中已有的键名',
      '2. 修改设置值后导入即可批量更新系统设置',
      '3. 说明列仅用于参考，不会被导入',
      '',
      '⚠️ 常用配置项参考：',
      '• system_title — 系统标题',
      '• schedule_max_consecutive_days — 最大连续工作天数',
      '• schedule_min_rest_hours — 最少休息时间(小时)',
      '• ai_model — AI模型名称',
      '• ai_base_url — AI API地址',
    ],
  };

  const guideData = typeGuides[type] || [
    '📋 使用说明',
    '',
    '1. 请按照下方模板工作表的格式填写数据',
    '2. 第1行是列标题，请勿修改或删除',
    '3. 带 * 标记的列为必填项，其他列可留空',
    '4. 示例数据行导入时会被自动跳过',
    '5. 填写完成后保存文件，使用"导入Excel"按钮上传',
  ];
  const wsGuide = XLSX.utils.aoa_to_sheet(guideData);
  wsGuide['!cols'] = [{ wch: 60 }];
  XLSX.utils.book_append_sheet(wb, wsGuide, '使用说明');

  // Sheet 2: 模板数据
  const tmplData = [tmpl.headers, ...tmpl.sampleData];
  const wsTmpl = XLSX.utils.aoa_to_sheet(tmplData);
  wsTmpl['!cols'] = tmpl.headers.map(() => ({ wch: 18 }));
  XLSX.utils.book_append_sheet(wb, wsTmpl, tmpl.sheetName);

  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  const filename = encodeURIComponent(`${type}-导入模板.xlsx`);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${filename}`);
  res.send(buf);
});

export default router;
