import React, { useState } from 'react';
import { Card, Tabs, Table, Tag } from '@arco-design/web-react';
import { IconLock, IconUser, IconFolder, IconClockCircle, IconCalendar, IconBulb, IconFile, IconApps, IconSettings, IconRight } from '@arco-design/web-react/icon';
import { SNOWADMIN_THEME } from '../types';


const { TabPane } = Tabs;

interface ApiEndpoint {
  method: string;
  path: string;
  permission: string;
  description: string;
  params?: string;
}

const methodColors: Record<string, string> = {
  GET: SNOWADMIN_THEME.primary,
  POST: SNOWADMIN_THEME.success,
  PUT: SNOWADMIN_THEME.warning,
  DELETE: SNOWADMIN_THEME.error,
};

const moduleGroups: { key: string; label: string; icon: React.ReactNode; endpoints: ApiEndpoint[] }[] = [
  {
    key: 'auth',
    label: '认证模块',
    icon: <IconLock />,
    endpoints: [
      { method: 'POST', path: '/api/auth/login', permission: '公开', description: '用户登录', params: '{ username, password }' },
      { method: 'POST', path: '/api/auth/register', permission: 'admin', description: '注册新用户', params: '{ username, password, name, role?, email?, phone?, department_id? }' },
      { method: 'GET', path: '/api/auth/me', permission: '已登录', description: '获取当前用户信息' },
      { method: 'PUT', path: '/api/auth/password', permission: '已登录', description: '修改密码', params: '{ oldPassword, newPassword }' },
      { method: 'POST', path: '/api/auth/refresh', permission: '已登录', description: '刷新Token' },
    ],
  },
  {
    key: 'users',
    label: '用户管理',
    icon: <IconUser />,
    endpoints: [
      { method: 'GET', path: '/api/users', permission: '已登录', description: '用户列表（分页/筛选）', params: 'Query: department_id, role, status, keyword, page, pageSize' },
      { method: 'GET', path: '/api/users/:id', permission: '已登录', description: '获取单个用户' },
      { method: 'POST', path: '/api/users', permission: 'admin/manager', description: '创建用户', params: '{ username, password, name, role?, email?, phone?, department_id? }' },
      { method: 'PUT', path: '/api/users/:id', permission: 'admin/manager', description: '更新用户', params: '{ name?, email?, phone?, department_id?, role?, status?, avatar? }' },
      { method: 'DELETE', path: '/api/users/:id', permission: 'admin', description: '停用用户（软删除）' },
    ],
  },
  {
    key: 'departments',
    label: '部门管理',
    icon: <IconFolder />,
    endpoints: [
      { method: 'GET', path: '/api/departments', permission: '已登录', description: '部门树形列表' },
      { method: 'GET', path: '/api/departments/:id', permission: '已登录', description: '获取单个部门' },
      { method: 'POST', path: '/api/departments', permission: 'admin/manager', description: '创建部门', params: '{ name, description?, manager_id?, parent_id? }' },
      { method: 'PUT', path: '/api/departments/:id', permission: 'admin/manager', description: '更新部门', params: '{ name?, description?, manager_id?, parent_id? }' },
      { method: 'DELETE', path: '/api/departments/:id', permission: 'admin', description: '删除部门' },
      { method: 'GET', path: '/api/departments/:id/members', permission: '已登录', description: '获取部门成员' },
    ],
  },
  {
    key: 'shifts',
    label: '班次管理',
    icon: <IconClockCircle />,
    endpoints: [
      { method: 'GET', path: '/api/shifts', permission: '已登录', description: '班次列表', params: 'Query: department_id' },
      { method: 'GET', path: '/api/shifts/:id', permission: '已登录', description: '获取单个班次' },
      { method: 'POST', path: '/api/shifts', permission: 'admin/manager', description: '创建班次', params: '{ name, start_time, end_time, color?, is_night_shift?, department_id? }' },
      { method: 'PUT', path: '/api/shifts/:id', permission: 'admin/manager', description: '更新班次', params: '{ name?, start_time?, end_time?, color?, is_night_shift?, department_id? }' },
      { method: 'DELETE', path: '/api/shifts/:id', permission: 'admin/manager', description: '删除班次' },
    ],
  },
  {
    key: 'schedules',
    label: '排班管理',
    icon: <IconCalendar />,
    endpoints: [
      { method: 'GET', path: '/api/schedules', permission: '已登录', description: '排班列表（分页/筛选）', params: 'Query: department_id, user_id, start_date, end_date, status, page, pageSize' },
      { method: 'GET', path: '/api/schedules/calendar', permission: '已登录', description: '日历视图', params: 'Query: department_id, user_id, start_date, end_date' },
      { method: 'GET', path: '/api/schedules/stats', permission: '已登录', description: '排班统计', params: 'Query: department_id, start_date, end_date' },
      { method: 'GET', path: '/api/schedules/export/excel', permission: '已登录', description: '导出Excel（返回文件流）', params: 'Query: department_id, start_date, end_date, status' },
      { method: 'POST', path: '/api/schedules', permission: 'admin/manager', description: '创建排班（支持批量）', params: '{ user_id, date, shift_id, department_id?, status?, note? }' },
      { method: 'POST', path: '/api/schedules/publish', permission: 'admin/manager', description: '发布排班', params: '{ ids: string[] }' },
      { method: 'POST', path: '/api/schedules/confirm/:id', permission: '已登录', description: '员工确认排班' },
      { method: 'POST', path: '/api/schedules/import', permission: 'admin/manager', description: '从模板导入排班', params: '{ template_id, start_date, department_id? }' },
      { method: 'POST', path: '/api/schedules/import/excel', permission: 'admin/manager', description: '从Excel导入排班', params: '{ fileData(base64), department_id? }' },
      { method: 'PUT', path: '/api/schedules/:id', permission: 'admin/manager', description: '更新排班', params: '{ shift_id?, status?, note?, date? }' },
      { method: 'DELETE', path: '/api/schedules/:id', permission: 'admin/manager', description: '删除排班' },
    ],
  },
  {
    key: 'templates',
    label: '排班模板',
    icon: <IconFile />,
    endpoints: [
      { method: 'GET', path: '/api/templates', permission: '已登录', description: '模板列表', params: 'Query: department_id' },
      { method: 'GET', path: '/api/templates/export/excel', permission: '已登录', description: '导出模板Excel（返回文件流）', params: 'Query: department_id' },
      { method: 'GET', path: '/api/templates/:id', permission: '已登录', description: '获取单个模板' },
      { method: 'POST', path: '/api/templates', permission: 'admin/manager', description: '创建模板', params: '{ name, description?, config, department_id? }' },
      { method: 'POST', path: '/api/templates/import/excel', permission: 'admin/manager', description: '从Excel导入模板', params: '{ fileData(base64), fileName? }' },
      { method: 'PUT', path: '/api/templates/:id', permission: 'admin/manager', description: '更新模板', params: '{ name?, description?, config?, department_id? }' },
      { method: 'DELETE', path: '/api/templates/:id', permission: 'admin/manager', description: '删除模板' },
    ],
  },
  {
    key: 'leaves',
    label: '请假管理',
    icon: <IconFile />,
    endpoints: [
      { method: 'GET', path: '/api/leaves', permission: '已登录', description: '请假列表（分页/筛选）', params: 'Query: user_id, status, type, start_date, end_date, page, pageSize' },
      { method: 'POST', path: '/api/leaves', permission: '已登录', description: '提交请假申请', params: '{ type, start_date, end_date, reason? }' },
      { method: 'PUT', path: '/api/leaves/:id', permission: '已登录', description: '修改请假（仅待审批）', params: '{ type?, start_date?, end_date?, reason? }' },
      { method: 'PUT', path: '/api/leaves/:id/approve', permission: 'admin/manager', description: '批准请假' },
      { method: 'PUT', path: '/api/leaves/:id/reject', permission: 'admin/manager', description: '拒绝请假' },
    ],
  },
  {
    key: 'ai',
    label: 'AI排班',
    icon: <IconBulb />,
    endpoints: [
      { method: 'POST', path: '/api/ai/generate', permission: 'admin/manager', description: 'AI生成排班方案', params: '{ department_id, start_date, end_date }' },
      { method: 'POST', path: '/api/ai/optimize', permission: 'admin/manager', description: 'AI优化排班', params: '{ schedule_ids: string[] }' },
      { method: 'POST', path: '/api/ai/analyze', permission: 'admin/manager', description: 'AI冲突分析', params: '{ department_id, start_date, end_date }' },
      { method: 'POST', path: '/api/ai/chat', permission: '已登录', description: 'AI对话（SSE流式响应）', params: '{ messages: [{ role, content }] }' },
      { method: 'GET', path: '/api/ai/logs', permission: 'admin/manager', description: 'AI操作日志', params: 'Query: page, pageSize' },
    ],
  },
  {
    key: 'dashboard',
    label: '仪表盘',
    icon: <IconApps />,
    endpoints: [
      { method: 'GET', path: '/api/dashboard/stats', permission: '已登录', description: '统计概览' },
      { method: 'GET', path: '/api/dashboard/today', permission: '已登录', description: '今日排班' },
      { method: 'GET', path: '/api/dashboard/alerts', permission: '已登录', description: '告警信息' },
    ],
  },
  {
    key: 'settings',
    label: '系统设置',
    icon: <IconSettings />,
    endpoints: [
      { method: 'GET', path: '/api/settings/ai', permission: '已登录', description: '获取AI配置（密钥脱敏）' },
      { method: 'GET', path: '/api/settings/ai/history', permission: '已登录', description: 'AI配置历史列表' },
      { method: 'POST', path: '/api/settings/ai', permission: 'admin', description: '保存AI配置', params: '{ ai_api_key, ai_model, ai_base_url, provider? }' },
      { method: 'POST', path: '/api/settings/ai/history/:id/activate', permission: 'admin', description: '启用历史配置' },
      { method: 'DELETE', path: '/api/settings/ai/history/:id', permission: 'admin', description: '删除历史配置' },
      { method: 'DELETE', path: '/api/settings/ai/key', permission: 'admin', description: '删除当前API Key' },
      { method: 'GET', path: '/api/settings/:key', permission: '已登录', description: '获取单个设置值' },
    ],
  },
  {
    key: 'employee-self',
    label: '员工自助',
    icon: <IconUser />,
    endpoints: [
      { method: 'GET', path: '/api/employee/sessions', permission: '已登录', description: 'AI对话会话列表', params: 'Query: user_id' },
      { method: 'GET', path: '/api/employee/sessions/:id', permission: '已登录', description: '获取会话详情（含消息）' },
      { method: 'POST', path: '/api/employee/sessions', permission: '已登录', description: '创建新会话', params: '{ user_id, title? }' },
      { method: 'PUT', path: '/api/employee/sessions/:id', permission: '已登录', description: '更新会话标题', params: '{ title }' },
      { method: 'POST', path: '/api/employee/sessions/:id/messages', permission: '已登录', description: '保存会话消息', params: '{ messages: [{ role, content }] }' },
      { method: 'DELETE', path: '/api/employee/sessions/:id', permission: '已登录', description: '删除会话' },
      { method: 'GET', path: '/api/employee/quick-commands', permission: '已登录', description: '快捷指令列表', params: 'Query: user_id' },
      { method: 'POST', path: '/api/employee/quick-commands', permission: '已登录', description: '创建快捷指令', params: '{ user_id, label, prompt, sort_order? }' },
      { method: 'DELETE', path: '/api/employee/quick-commands/:id', permission: '已登录', description: '删除快捷指令' },
      { method: 'GET', path: '/api/employee/preferences', permission: '已登录', description: '获取员工偏好设置', params: 'Query: user_id' },
      { method: 'POST', path: '/api/employee/preferences', permission: '已登录', description: '保存员工偏好设置', params: '{ user_id, preferred_shifts?, unavailable_dates?, max_nights_per_week?, notes? }' },
    ],
  },
];

const notes = [
  { title: '认证方式', content: '除登录和健康检查外，所有接口需在请求头携带 Authorization: Bearer <token>' },
  { title: '响应格式', content: '统一返回 { code: 0, message: "...", data: ... }，code=0 表示成功' },
  { title: '分页参数', content: 'page 从 1 开始，pageSize 默认 20' },
  { title: 'SSE流式', content: 'AI对话接口使用 Server-Sent Events，格式: data: {"content":"..."}\\n\\n，结束时 data: {"done":true}' },
  { title: 'Excel导入', content: '文件以 base64 编码传输，排班需包含列：日期、员工姓名/用户名、班次；模板以【名称】标记分区' },
  { title: 'Excel导出', content: '直接返回 .xlsx 文件流（Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet）' },
  { title: '软删除', content: '用户删除为软删除（status→inactive），排班删除为硬删除' },
  { title: '角色权限', content: 'admin=全部权限，manager=部门/排班/审批，employee=查看/申请/确认' },
  { title: '数据库', content: '使用 Node.js 内置 node:sqlite（需 Node 22+），WAL 模式，零外部依赖，自动持久化' },
];

export default function ApiGuidePage() {
  const [activeModule, setActiveModule] = useState('auth');

  const columns = [
    {
      colKey: 'method',
      title: '方法',
      width: 90,
      render: (_v: any, row: ApiEndpoint) => (
        <Tag color="arcoblue"
          style={{
            backgroundColor: methodColors[row.method] || '#999',
            color: '#fff',
            border: 'none',
            fontWeight: 600,
            fontSize: 12,
            minWidth: 56,
            textAlign: 'center',
          }}
        >
          {row.method}
        </Tag>
      ),
    },
    { colKey: 'path', title: '路径', width: 320, render: (_v: any, row: ApiEndpoint) => (
      <code style={{ fontSize: 13, color: 'var(--td-text-color-primary)', fontFamily: 'monospace' }}>{row.path}</code>
    )},
    { colKey: 'description', title: '说明', width: 200 },
    { colKey: 'permission', title: '权限', width: 120, render: (_v: any, row: ApiEndpoint) => {
      const permColors: Record<string, string> = { '公开': 'success', '已登录': 'primary', 'admin': 'danger', 'admin/manager': 'warning' };
      return <Tag size="small">{row.permission}</Tag>;
    }},
    { colKey: 'params', title: '参数', render: (_v: any, row: ApiEndpoint) => row.params ? (
      <code style={{ fontSize: 12, color: 'var(--td-text-color-secondary)', wordBreak: 'break-all' }}>{row.params}</code>
    ) : <span style={{ color: 'var(--td-text-color-disabled)' }}>—</span> },
  ];

  const currentGroup = moduleGroups.find(g => g.key === activeModule);

  return (
    <div className="space-y-4">

      <div className="flex items-center gap-3 mb-2 page-header-animate">
        <IconApps style={{ fontSize: 24, color: 'var(--td-brand-color)' }} />
        <div>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>API 接口指引</h2>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--td-text-color-secondary)' }}>
            系统所有 REST API 接口文档，共 {moduleGroups.reduce((sum, g) => sum + g.endpoints.length, 0)} 个接口
          </p>
        </div>
      </div>

      {/* 通用说明 */}
      <Card bordered style={{ background: 'var(--td-brand-color-light)' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 12 }}>
          {notes.map((note, idx) => (
            <div key={idx} style={{ display: 'flex', gap: 8, fontSize: 13 }}>
              <IconRight style={{ color: 'var(--td-brand-color)', flexShrink: 0, marginTop: 2 }} />
              <div>
                <span style={{ fontWeight: 600 }}>{note.title}：</span>
                <span style={{ color: 'var(--td-text-color-secondary)' }}>{note.content}</span>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* 模块选项卡 + 接口表格 */}
      <Card bordered>
        <Tabs activeTab={activeModule} onChange={(v: any) => setActiveModule(v as string)}>
          {moduleGroups.map(group => (
            <TabPane key={group.key}
              title={
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {group.icon}
                  <span>{group.label}</span>
                  <Tag size="small" style={{ marginLeft: 4 }}>{group.endpoints.length}</Tag>
                </div>
              }
            >
              <Table
                data={group.endpoints}
                columns={columns}
                rowKey={(record) => `${record.method}-${record.path}`}
                size="small"
                border
                scroll={{ y: 600 }}
                style={{ marginTop: 12 }}
              />
            </TabPane>
          ))}
        </Tabs>
      </Card>

      {/* 快速参考 */}
      <Card bordered title="快速参考">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16 }}>
          <div>
            <h4 style={{ margin: '0 0 8px' }}>请求示例（登录）</h4>
            <pre style={{
              background: 'var(--td-bg-color-secondarycontainer)',
              padding: 12, borderRadius: 6, fontSize: 12, overflow: 'auto',
              margin: 0, fontFamily: 'monospace'
            }}>
{`POST /api/auth/login
Content-Type: application/json

{
  "username": "admin",
  "password": "admin123"
}

// 响应
{
  "code": 0,
  "data": {
    "token": "eyJhbG...",
    "user": { ... }
  }
}`}
            </pre>
          </div>
          <div>
            <h4 style={{ margin: '0 0 8px' }}>请求示例（带Token）</h4>
            <pre style={{
              background: 'var(--td-bg-color-secondarycontainer)',
              padding: 12, borderRadius: 6, fontSize: 12, overflow: 'auto',
              margin: 0, fontFamily: 'monospace'
            }}>
{`GET /api/schedules?page=1&pageSize=10
Authorization: Bearer eyJhbG...

// 响应
{
  "code": 0,
  "data": {
    "list": [...],
    "total": 100,
    "page": 1,
    "pageSize": 10
  }
}`}
            </pre>
          </div>
          <div>
            <h4 style={{ margin: '0 0 8px' }}>SSE 流式响应示例</h4>
            <pre style={{
              background: 'var(--td-bg-color-secondarycontainer)',
              padding: 12, borderRadius: 6, fontSize: 12, overflow: 'auto',
              margin: 0, fontFamily: 'monospace'
            }}>
{`POST /api/ai/chat
Authorization: Bearer <token>

{ "messages": [
    { "role": "user",
      "content": "帮我排下周的班" }
]}

// SSE 响应流
data: {"content":"好的"}
data: {"content":"，我来帮您"}
data: {"content":"分析排班需求..."}
data: {"content":"分析排班需求..."}
data: {"done":true}`}
            </pre>
          </div>
        </div>
      </Card>

      {/* 数据库存储策略 */}
      <Card bordered title="数据库存储策略">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 16 }}>
          <div>
            <p style={{ margin: '0 0 12px', color: 'var(--td-text-color-secondary)', fontSize: 13 }}>
              系统采用 Node.js 内置 <code>node:sqlite</code> 模块（DatabaseSync），启用 WAL 模式提升并发性能。首次启动时自动初始化并存储到本机固定路径，确保数据不会因项目文件夹移动或删除而丢失。
            </p>
            <h4 style={{ margin: '0 0 8px' }}>存储路径</h4>
            <Table
              data={[
                { os: 'Windows', path: 'C:\\ProgramData\\AIScheduling\\data\\scheduling.db' },
                { os: 'macOS', path: '~/Library/Application Support/AIScheduling/data/scheduling.db' },
                { os: 'Linux', path: '/var/lib/ai-scheduling/data/scheduling.db' },
              ]}
              columns={[
                { colKey: 'os', title: '操作系统', width: 120 },
                { colKey: 'path', title: '数据库路径', render: (_v: any, row: any) => (
                  <code style={{ fontSize: 12, fontFamily: 'monospace', wordBreak: 'break-all' }}>{row.path}</code>
                )},
              ]}
              rowKey="os"
              size="small"
              border
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16 }}>
            <div>
              <h4 style={{ margin: '0 0 8px' }}>首次运行行为</h4>
              <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13, color: 'var(--td-text-color-secondary)', lineHeight: 2 }}>
                <li>自动检测数据库文件是否存在</li>
                <li>不存在则创建目录并初始化表结构</li>
                <li>启用 WAL 模式和外键约束</li>
                <li>自动建立查询索引（用户、排班、请假等）</li>
                <li>创建默认管理员账号 admin / admin123</li>
                <li>写入示例部门和班次数据</li>
              </ul>
            </div>
            <div>
              <h4 style={{ margin: '0 0 8px' }}>自定义路径</h4>
              <p style={{ margin: '0 0 8px', fontSize: 13, color: 'var(--td-text-color-secondary)' }}>
                如需自定义存储位置，在项目根目录 <code>.env</code> 文件中设置：
              </p>
              <pre style={{
                background: 'var(--td-bg-color-secondarycontainer)',
                padding: 12, borderRadius: 6, fontSize: 12, overflow: 'auto',
                margin: 0, fontFamily: 'monospace'
              }}>
{`# .env
DB_PATH=D:\\MyData\\scheduling.db`}
              </pre>
            </div>
            <div>
              <h4 style={{ margin: '0 0 8px' }}>索引列表</h4>
              <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13, color: 'var(--td-text-color-secondary)', lineHeight: 2 }}>
                <li>schedules(user_id, date) — 排班查询</li>
                <li>schedules(date) — 按日期查询</li>
                <li>schedules(department_id) — 按部门查询</li>
                <li>leave_requests(user_id) — 请假记录</li>
                <li>leave_requests(status) — 审批状态</li>
                <li>users(department_id) — 部门成员</li>
                <li>users(role) — 角色筛选</li>
                <li>operation_logs(user_id, created_at) — 操作日志</li>
                <li>ai_chat_sessions(user_id) — AI对话会话</li>
                <li>ai_chat_messages(session_id) — 会话消息</li>
                <li>ai_quick_commands(user_id) — 快捷指令</li>
                <li>employee_preferences(user_id) — 员工偏好</li>
              </ul>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
