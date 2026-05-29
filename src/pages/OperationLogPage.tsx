import React, { useState, useEffect } from 'react';
import { Card, Table, Select, Space, Input, DatePicker, Tag, Button, Pagination, Message } from '@arco-design/web-react';
import { IconDownload } from '@arco-design/web-react/icon';
import { operationLogApi, userApi, exportApi } from '../api';


const actionLabels: Record<string, string> = {
  create_schedule: '创建排班',
  update_schedule: '更新排班',
  delete_schedule: '删除排班',
  publish_schedule: '发布排班',
  batch_schedule: '批量排班',
  create_user: '创建用户',
  update_user: '更新用户',
  delete_user: '删除用户',
  create_leave: '提交请假',
  approve_leave: '审批请假',
  reject_leave: '拒绝请假',
  create_swap: '发起换班',
  approve_swap: '审批换班',
  confirm_swap: '确认换班',
  create_shift: '创建班次',
  update_shift: '更新班次',
  delete_shift: '删除班次',
  create_department: '创建部门',
  update_department: '更新部门',
  delete_department: '删除部门',
  update_settings: '更新设置',
  login: '用户登录',
  logout: '用户登出',
};

const targetTypeLabels: Record<string, string> = {
  schedule: '排班',
  user: '用户',
  leave: '请假',
  swap: '换班',
  shift: '班次',
  department: '部门',
  settings: '设置',
  template: '模板',
};

export default function OperationLogPage() {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [userId, setUserId] = useState('');
  const [action, setAction] = useState('');
  const [targetType, setTargetType] = useState('');
  const [dateRange, setDateRange] = useState<string[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [actions, setActions] = useState<string[]>([]);
  const [targetTypes, setTargetTypes] = useState<string[]>([]);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    userApi.list({ pageSize: '999' }).then(res => {
      if (res.code === 0) setUsers((res.data as any)?.list || []);
    });
    operationLogApi.actions().then(res => {
      if (res.code === 0) setActions(res.data || []);
    });
    operationLogApi.targetTypes().then(res => {
      if (res.code === 0) setTargetTypes(res.data || []);
    });
  }, []);

  useEffect(() => {
    fetchLogs();
  }, [page, pageSize, userId, action, targetType, dateRange]);

  const fetchLogs = async () => {
    setLoading(true);
    const params: Record<string, string> = { page: String(page), pageSize: String(pageSize) };
    if (userId) params.user_id = userId;
    if (action) params.action = action;
    if (targetType) params.target_type = targetType;
    if (dateRange.length === 2) {
      params.start_date = dateRange[0];
      params.end_date = dateRange[1];
    }
    const res = await operationLogApi.list(params);
    if (res.code === 0) {
      setLogs((res.data as any)?.list || []);
      setTotal((res.data as any)?.total || 0);
    }
    setLoading(false);
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const params: Record<string, string> = {};
      if (userId) params.user_id = userId;
      if (action) params.action = action;
      if (targetType) params.target_type = targetType;
      if (dateRange.length === 2) {
        params.start_date = dateRange[0];
        params.end_date = dateRange[1];
      }
      await exportApi.downloadBlob(operationLogApi.exportExcel(params), '操作日志.xlsx');
      Message.success('导出成功');
    } catch (e: any) {
      Message.error('导出失败: ' + (e.message || '网络异常'));
    }
    setExporting(false);
  };

  const columns = [
    {
      colKey: 'created_at', title: '时间', width: 170,
      render: (_v: any, row: any) => row.created_at?.replace('T', ' ').slice(0, 19),
    },
    { colKey: 'user_name', title: '操作人', width: 100 },
    {
      colKey: 'action', title: '操作类型', width: 120,
      render: (_v: any, row: any) => <Tag>{actionLabels[row.action] || row.action}</Tag>,
    },
    {
      colKey: 'target_type', title: '目标类型', width: 100,
      render: (_v: any, row: any) => targetTypeLabels[row.target_type] || row.target_type || '-',
    },
    {
      colKey: 'detail', title: '详情', ellipsis: true,
      render: (_v: any, row: any) => row.detail || '-',
    },
    { colKey: 'ip', title: 'IP', width: 130 },
  ];

  return (
    <div>

      <Card title="操作日志" bordered={false}
        actions={[<Button type="outline" icon={<IconDownload />} loading={exporting} onClick={handleExport}>导出Excel</Button>]}
      >
        <Space style={{ marginBottom: 16 }} wrap>
          <Select
            value={userId}
            onChange={(v) => { setUserId(v as string); setPage(1); }}
            options={[{ value: '', label: '全部操作人' }, ...users.map(u => ({ value: u.id, label: u.name }))]}
            style={{ width: 140 }}
            allowClear
            showSearch
          />
          <Select
            value={action}
            onChange={(v) => { setAction(v as string); setPage(1); }}
            options={[{ value: '', label: '全部操作' }, ...actions.map(a => ({ value: a, label: actionLabels[a] || a }))]}
            style={{ width: 140 }}
            allowClear
          />
          <Select
            value={targetType}
            onChange={(v) => { setTargetType(v as string); setPage(1); }}
            options={[{ value: '', label: '全部类型' }, ...targetTypes.map(t => ({ value: t, label: targetTypeLabels[t] || t }))]}
            style={{ width: 140 }}
            allowClear
          />
          <DatePicker.RangePicker
            value={dateRange as any}
            onChange={(v) => { setDateRange(v as string[]); setPage(1); }}
            allowClear
            placeholder={['开始日期', '结束日期']}
            style={{ width: 260 }}
          />
        </Space>
        <Table data={logs} columns={columns} rowKey="id" loading={loading} size="small" border noDataElement="暂无操作记录" />
        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end' }}>
          <Pagination
            current={page}
            total={total}
            pageSize={pageSize}
            onChange={(current, pageSize) => { setPage(current); setPageSize(pageSize); }}
            showJumper
          />
        </div>
      </Card>
    </div>
  );
}
