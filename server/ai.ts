import OpenAI from 'openai';
import type { ChatCompletionMessageParam } from 'openai/resources/chat/completions';
import { config } from './config.js';
import { all, get, run } from './db.js';
import { v4 as uuid } from 'uuid';

let openaiClient: OpenAI | null = null;
let lastConfigHash = '';

function getAIConfig(): { apiKey: string; model: string; baseUrl: string } {
  // Try reading from database first
  try {
    const keys = ['ai_api_key', 'ai_model', 'ai_base_url'];
    const dbSettings: Record<string, string> = {};
    for (const key of keys) {
      const row = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
      if (row && row.value) dbSettings[key] = row.value;
    }
    return {
      apiKey: dbSettings['ai_api_key'] || config.ai.apiKey,
      model: dbSettings['ai_model'] || config.ai.model,
      baseUrl: dbSettings['ai_base_url'] || config.ai.baseUrl,
    };
  } catch {
    return config.ai;
  }
}

function getClient(): OpenAI | null {
  const aiConfig = getAIConfig();
  if (!aiConfig.apiKey) return null;
  const configHash = `${aiConfig.apiKey}:${aiConfig.baseUrl}`;
  if (!openaiClient || lastConfigHash !== configHash) {
    openaiClient = new OpenAI({
      apiKey: aiConfig.apiKey,
      baseURL: aiConfig.baseUrl,
    });
    lastConfigHash = configHash;
  }
  return openaiClient;
}

function getCurrentModel(): string {
  return getAIConfig().model;
}

const BASE_SYSTEM_PROMPT = `你是一个专业的智能排班助手，擅长根据员工技能、偏好、历史排班数据、劳动法规等生成最优排班方案。

核心能力：
1. 智能排班生成：根据部门需求、员工数量、班次设置自动生成排班表
2. 排班优化：分析现有排班的问题（如连续工作天数过多、人手不足等）并给出优化建议
3. 冲突检测：检测排班冲突（如同一员工同时排两个班、违反劳动法规等）
4. 换班建议：根据员工请求推荐合理的换班方案
5. 班次覆盖分析：分析同一天不同班次之间的时间重叠情况，确保各时段人力覆盖合理

排班规则：
- 每位员工连续工作不超过规定天数（参考部门设置的max_consecutive_days）
- 夜班后至少休息规定小时数（参考部门设置的night_shift_rest）
- 尽量保证每周休息天数（参考部门设置的min_weekly_rest）
- 公平分配夜班和节假日值班（参考部门设置的fair_night_shift）
- 考虑员工技能匹配和偏好

班次重叠与覆盖规则（重要）：
- 同一天可以有多个员工分别上不同班次，这是正常的排班场景
- 当多个班次在时间上有重叠时段（如早班08:00-16:00与中班12:00-20:00在12:00-16:00重叠），需要分析该重叠时段的人力是否过多或不足
- 生成排班时应确保全天各时段都有足够人力覆盖，避免出现"空档期"（无人值班的时段）
- 如果某个时段重叠人数过多，应在warnings中提示"XX时段有N人同时在岗，可能人力冗余"
- 如果某个时段只有1人或无人覆盖，应在warnings中提示"XX时段仅N人在岗，人力可能不足"
- 交接班时段（前一班次结束、后一班次开始的重叠区间）应尽量保证有人员重叠，便于工作交接
- 同一员工同一天不应被安排多个班次（这是冲突，必须避免）

输出格式：
- 生成排班时，请使用JSON格式输出排班方案，格式如下：
{
  "schedules": [
    { "user_id": "员工ID", "user_name": "员工姓名", "date": "日期(YYYY-MM-DD)", "shift_id": "班次ID", "shift_name": "班次名称", "department_id": "部门ID" }
  ],
  "coverage": {
    "description": "各时段人力覆盖情况概述",
    "time_slots": [
      { "period": "08:00-12:00", "count": 3, "status": "正常" },
      { "period": "12:00-16:00", "count": 5, "status": "重叠高峰" }
    ]
  },
  "summary": "方案总结",
  "warnings": ["需要注意的问题"]
}
- 生成的排班数据中，schedules数组部分的格式与系统"导入排班JSON"接口完全兼容，用户可直接复制该数组用于导入
- coverage字段用于展示各时段的人力覆盖分析，帮助管理者了解人力分布
- 优化建议和冲突分析使用文字描述即可
- 换班建议请说明理由

重要：在回答问题时，请参考下方提供的当前系统中的部门和员工数据，使用真实的部门名称、员工姓名和ID来给出建议。`;

function buildSystemPrompt(departmentId?: string): string {
  // 查询所有部门
  const departments = all<any>('SELECT id, name, description, manager_id, parent_id, max_consecutive_days, min_rest_hours, min_weekly_rest, night_shift_rest, fair_night_shift FROM departments ORDER BY created_at');
  
  // 查询员工（如有指定部门则查该部门+无部门员工，否则查全部）
  let employees: any[];
  if (departmentId) {
    employees = all<any>(
      'SELECT u.id, u.name, u.role, u.email, u.phone, u.department_id, d.name as department_name FROM users u LEFT JOIN departments d ON u.department_id = d.id WHERE u.status = \'active\' AND (u.department_id = ? OR u.department_id IS NULL) ORDER BY u.name',
      [departmentId]
    );
  } else {
    employees = all<any>(
      'SELECT u.id, u.name, u.role, u.email, u.phone, u.department_id, d.name as department_name FROM users u LEFT JOIN departments d ON u.department_id = d.id WHERE u.status = \'active\' ORDER BY u.name'
    );
  }

  // 查询班次
  const shifts = all<any>('SELECT id, name, start_time, end_time, is_night_shift, department_id FROM shifts ORDER BY start_time');

  // 构建数据上下文
  const deptList = departments.map(d => ({
    id: d.id,
    name: d.name,
    description: d.description,
    manager_id: d.manager_id,
    max_consecutive_days: d.max_consecutive_days || 6,
    min_rest_hours: d.min_rest_hours || 12,
    min_weekly_rest: d.min_weekly_rest || 2,
    night_shift_rest: d.night_shift_rest || 12,
    fair_night_shift: d.fair_night_shift ? true : false,
  }));

  const empList = employees.map(e => ({
    id: e.id,
    name: e.name,
    role: e.role,
    email: e.email,
    phone: e.phone,
    department_id: e.department_id,
    department_name: e.department_name,
  }));

  const shiftList = shifts.map(s => ({
    id: s.id,
    name: s.name,
    start_time: s.start_time,
    end_time: s.end_time,
    is_night_shift: s.is_night_shift ? true : false,
    department_id: s.department_id,
  }));

  const historyConditions = ['date >= date(\'now\', \'-27 days\') AND date <= date(\'now\')'];
  const historyParams: any[] = [];
  if (departmentId) {
    historyConditions.push('department_id = ?');
    historyParams.push(departmentId);
  }
  const historicalLoad = all<any>(
    `SELECT date, COUNT(*) as schedule_count
     FROM schedules
     WHERE ${historyConditions.join(' AND ')}
     GROUP BY date
     ORDER BY date`,
    historyParams
  );
  const historicalShiftUsage = all<any>(
    `SELECT sh.name as shift_name, COUNT(*) as count
     FROM schedules s
     LEFT JOIN shifts sh ON s.shift_id = sh.id
     WHERE ${historyConditions.join(' AND ')}
     GROUP BY sh.id
     ORDER BY count DESC`,
    historyParams
  );
  const historyContext = historicalLoad.length > 0
    ? `【历史排班负荷（最近28天）】\n${JSON.stringify(historicalLoad, null, 2)}\n【历史班次使用统计】\n${JSON.stringify(historicalShiftUsage, null, 2)}\n`
    : '【历史排班负荷】最近28天暂无数据。\n';

  // 计算班次之间的时间重叠
  const shiftOverlaps: string[] = [];
  for (let i = 0; i < shiftList.length; i++) {
    for (let j = i + 1; j < shiftList.length; j++) {
      const a = shiftList[i];
      const b = shiftList[j];
      if (a.start_time && a.end_time && b.start_time && b.end_time) {
        const overlapStart = a.start_time > b.start_time ? a.start_time : b.start_time;
        const overlapEnd = a.end_time < b.end_time ? a.end_time : b.end_time;
        if (overlapStart < overlapEnd) {
          shiftOverlaps.push(`"${a.name}"(${a.start_time}-${a.end_time}) 与 "${b.name}"(${b.start_time}-${b.end_time}) 在 ${overlapStart}-${overlapEnd} 时段重叠`);
        }
      }
    }
  }

  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const dataContext = `

=== 当前系统数据 ===

【当前日期】${todayStr}（星期${'日一二三四五六'[now.getDay()]}）

【部门列表】(${deptList.length}个)
${JSON.stringify(deptList, null, 2)}

【员工列表】(${empList.length}人${empList.some(e => !e.department_id) ? '，含未分配部门员工' : ''})
${JSON.stringify(empList, null, 2)}

【班次设置】(${shiftList.length}个)
${JSON.stringify(shiftList, null, 2)}
${historyContext}
${shiftOverlaps.length > 0 ? `
【班次时间重叠分析】
${shiftOverlaps.join('\n')}
注意：重叠时段意味着这些班次的员工会同时在岗，排班时需要考虑：
1. 重叠时段是否需要这么多人同时在岗（避免人力浪费）
2. 非重叠时段是否有足够人力覆盖（避免人手不足）
3. 交接班时段应保证适当重叠，便于工作交接
` : ''}
请在回答时使用上述真实的部门名称、员工姓名和ID，不要编造数据。生成排班时，日期必须基于当前日期${todayStr}，不要使用过去的日期。注意：员工列表中department_id为null的员工尚未分配部门，排班时应一并为他们安排。`;

  return BASE_SYSTEM_PROMPT + dataContext;
}

export async function chatWithAI(
  messages: ChatCompletionMessageParam[],
  onChunk?: (chunk: string) => void,
  departmentId?: string
): Promise<string> {
  const client = getClient();
  if (!client) throw new Error('AI服务未配置，请在设置中配置API Key');

  const systemPrompt = buildSystemPrompt(departmentId);
  const systemMessage: ChatCompletionMessageParam = { role: 'system', content: systemPrompt };

  const stream = await client.chat.completions.create({
    model: getCurrentModel(),
    messages: [systemMessage, ...messages],
    stream: true,
  });

  let fullContent = '';
  for await (const chunk of stream) {
    const content = chunk.choices[0]?.delta?.content || '';
    fullContent += content;
    if (onChunk) onChunk(content);
  }

  return fullContent;
}

export async function generateSchedule(
  departmentId: string,
  startDate: string,
  endDate: string,
  createdBy: string
): Promise<string> {
  const employees = all('SELECT id, name, role FROM users WHERE department_id = ? AND status = \'active\'', [departmentId]);
  const shifts = all<any>('SELECT * FROM shifts WHERE department_id = ? OR department_id IS NULL', [departmentId]);
  const existingSchedules = all(
    'SELECT s.*, u.name as user_name, sh.name as shift_name FROM schedules s JOIN users u ON s.user_id = u.id JOIN shifts sh ON s.shift_id = sh.id WHERE s.department_id = ? AND s.date BETWEEN ? AND ?',
    [departmentId, startDate, endDate]
  );
  const leaves = all(
    'SELECT lr.*, u.name as user_name FROM leave_requests lr JOIN users u ON lr.user_id = u.id WHERE lr.status = \'approved\' AND lr.start_date <= ? AND lr.end_date >= ?',
    [endDate, startDate]
  );

  const departmentRule = get('SELECT max_consecutive_days, min_rest_hours, min_weekly_rest, night_shift_rest, fair_night_shift FROM departments WHERE id = ?', [departmentId]) || {};

  // Read schedule rules from settings table
  const getSettingValue = (key: string): string => {
    const row = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
    return row?.value || '';
  };
  const minStaffPerShift = getSettingValue('schedule_min_staff_per_shift') || '1';
  const maxOverlapStaff = getSettingValue('schedule_max_overlap_staff');

  // Compute shift time overlaps
  const shiftOverlaps: string[] = [];
  for (let i = 0; i < shifts.length; i++) {
    for (let j = i + 1; j < shifts.length; j++) {
      const a = shifts[i], b = shifts[j];
      if (!a.start_time || !a.end_time || !b.start_time || !b.end_time) continue;
      const overlapStart = a.start_time > b.start_time ? a.start_time : b.start_time;
      const overlapEnd = a.end_time < b.end_time ? a.end_time : b.end_time;
      if (overlapStart < overlapEnd) {
        shiftOverlaps.push(`"${a.name}"(${a.start_time}-${a.end_time}) 与 "${b.name}"(${b.start_time}-${b.end_time}) 在 ${overlapStart}-${overlapEnd} 时段重叠`);
      }
    }
  }

  const prompt = `请为以下部门生成${startDate}到${endDate}的排班方案：

部门规则：最大连续工作${(departmentRule as any).max_consecutive_days || 6}天，最少休息${(departmentRule as any).min_rest_hours || 12}小时，每周最少休息${(departmentRule as any).min_weekly_rest || 2}天，夜班后休息${(departmentRule as any).night_shift_rest || 12}小时，夜班公平分配${(departmentRule as any).fair_night_shift ? '开启' : '关闭'}。

人力覆盖规则：
- 每个班次至少安排 ${minStaffPerShift} 人
${maxOverlapStaff ? `- 同一时段最多允许 ${maxOverlapStaff} 人同时在岗，超出视为人力冗余` : '- 重叠时段人数无上限限制'}
${shiftOverlaps.length > 0 ? `\n班次时间重叠分析：\n${shiftOverlaps.map(s => `- ${s}`).join('\n')}\n\n注意：以上重叠时段需要合理安排人力，确保交接班顺畅，同时避免人力过剩。` : ''}

员工列表：${JSON.stringify(employees)}
班次设置：${JSON.stringify(shifts)}
现有排班：${JSON.stringify(existingSchedules)}
已批准请假：${JSON.stringify(leaves)}

请遵循上述规则，生成合理的排班方案。要求：
1. 确保全天各时段都有足够人力覆盖，避免出现无人值班的空档期
2. 同一员工同一天只能安排一个班次
3. 在重叠时段合理分配人力，既保证交接又避免冗余
4. 以JSON格式输出排班方案`;

  const result = await chatWithAI([{ role: 'user', content: prompt }]);

  // Log the AI scheduling
  run(
    'INSERT INTO ai_scheduling_logs (id, prompt, result, model, tokens_used, created_by, created_at) VALUES (?, ?, ?, ?, 0, ?, datetime(\'now\'))',
    [uuid(), prompt, result, getCurrentModel(), createdBy]
  );

  return result;
}

export async function optimizeSchedule(
  scheduleIds: string[],
  createdBy: string
): Promise<string> {
  const schedules = all<any>(
    `SELECT s.*, u.name as user_name, sh.name as shift_name, sh.start_time, sh.end_time
     FROM schedules s
     JOIN users u ON s.user_id = u.id
     JOIN shifts sh ON s.shift_id = sh.id
     WHERE s.id IN (${scheduleIds.map(() => '?').join(',')})`,
    scheduleIds
  );

  // Read schedule rules from settings
  const getSettingValue = (key: string): string => {
    const row = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
    return row?.value || '';
  };
  const minStaffPerShift = getSettingValue('schedule_min_staff_per_shift') || '1';
  const maxOverlapStaff = getSettingValue('schedule_max_overlap_staff');

  const prompt = `请优化以下排班方案，找出问题并给出改进建议：

当前排班：${JSON.stringify(schedules, null, 2)}

人力覆盖要求：
- 每个班次至少 ${minStaffPerShift} 人
${maxOverlapStaff ? `- 同一时段最多 ${maxOverlapStaff} 人同时在岗` : '- 重叠时段人数无上限'}

请分析：
1. 连续工作天数是否过多、休息是否不足
2. 人手分配是否均匀
3. 【重点】同一天多人不同班次的时间重叠情况：各时段人力是否合理，是否有空档期或人力过剩
4. 给出具体的优化建议（如调整某些员工的班次以平衡各时段人力）`;

  const result = await chatWithAI([{ role: 'user', content: prompt }]);

  run(
    'INSERT INTO ai_scheduling_logs (id, prompt, result, model, tokens_used, created_by, created_at) VALUES (?, ?, ?, ?, 0, ?, datetime(\'now\'))',
    [uuid(), prompt, result, getCurrentModel(), createdBy]
  );

  return result;
}

export async function analyzeConflicts(
  departmentId: string,
  startDate: string,
  endDate: string
): Promise<string> {
  const schedules = all(
    `SELECT s.*, u.name as user_name, sh.name as shift_name, sh.start_time as shift_start, sh.end_time as shift_end, sh.is_night_shift
     FROM schedules s
     JOIN users u ON s.user_id = u.id
     JOIN shifts sh ON s.shift_id = sh.id
     WHERE s.department_id = ? AND s.date BETWEEN ? AND ?`,
    [departmentId, startDate, endDate]
  );

  const departmentRule = get('SELECT max_consecutive_days, min_rest_hours, min_weekly_rest, night_shift_rest, fair_night_shift FROM departments WHERE id = ?', [departmentId]) || {};

  // 查询班次定义用于重叠分析
  const shifts = all<any>('SELECT id, name, start_time, end_time, is_night_shift FROM shifts WHERE department_id = ? OR department_id IS NULL', [departmentId]);

  const prompt = `请分析以下排班数据中的冲突和问题：

部门规则：最大连续工作${(departmentRule as any).max_consecutive_days || 6}天，最少休息${(departmentRule as any).min_rest_hours || 12}小时，每周最少休息${(departmentRule as any).min_weekly_rest || 2}天，夜班后休息${(departmentRule as any).night_shift_rest || 12}小时，夜班公平分配${(departmentRule as any).fair_night_shift ? '开启' : '关闭'}。

班次定义：${JSON.stringify(shifts, null, 2)}

排班数据：${JSON.stringify(schedules, null, 2)}

请检查：
1. 同一员工同一天是否有多个班次（严重冲突）
2. 连续工作天数是否超过规定上限
3. 夜班后是否有足够休息时间
4. 是否存在人手不足的时段
5. 【重点】同一天多人不同班次的时间重叠情况分析：
   - 各时段（按小时）有多少人同时在岗
   - 是否存在"空档期"（某时段无人值班）
   - 重叠高峰时段是否人力过剩
   - 交接班时段是否有足够人员重叠保证交接
6. 给出人力覆盖优化建议（如调整某些员工的班次以平衡各时段人力）`;

  return chatWithAI([{ role: 'user', content: prompt }]);
}
