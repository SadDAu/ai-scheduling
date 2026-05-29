import React, { useState, useEffect, useRef } from 'react';
import { Table, Card, Button, Select, Form, InputNumber, Message, Space, Tag, Divider, Modal } from '@arco-design/web-react';
import { IconDownload, IconUpload, IconFile } from '@arco-design/web-react/icon';
import { leaveBalanceApi, userApi, departmentApi, exportApi } from '../api';
import { useAuth } from '../contexts/AuthContext';


const leaveTypes = [
  { value: 'annual', label: '年假' },
  { value: 'sick', label: '病假' },
  { value: 'personal', label: '事假' },
  { value: 'other', label: '其他' },
];

const leaveTypeMap: Record<string, string> = { annual: '年假', sick: '病假', personal: '事假', other: '其他' };
const leaveTypeColor: Record<string, string> = { annual: 'primary', sick: 'warning', personal: 'default', other: 'success' };

export default function LeaveBalancePage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin' || user?.role === 'manager';
  const [balances, setBalances] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [year, setYear] = useState(new Date().getFullYear());
  const [departmentId, setDepartmentId] = useState('');
  const [departments, setDepartments] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [dialogVisible, setDialogVisible] = useState(false);
  const [batchDialogVisible, setBatchDialogVisible] = useState(false);
  const [form, setForm] = useState({ user_id: '', type: 'annual', total_days: 10, note: '' });
  const [batchForm, setBatchForm] = useState<{ defaults: { type: string; total_days: number }[] }>({
    defaults: [
      { type: 'annual', total_days: 10 },
      { type: 'sick', total_days: 5 },
      { type: 'personal', total_days: 3 },
    ],
  });
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchBalances = async () => {
    setLoading(true);
    const params: Record<string, string> = { year: String(year) };
    if (departmentId) params.department_id = departmentId;
    const res = await leaveBalanceApi.list(params);
    if (res.code === 0) setBalances(res.data || []);
    setLoading(false);
  };

  useEffect(() => {
    fetchBalances();
  }, [year, departmentId]);

  useEffect(() => {
    if (isAdmin) {
      departmentApi.list().then(res => { if (res.code === 0) setDepartments(res.data || []); });
      userApi.list({ pageSize: '999' }).then(res => { if (res.code === 0) setUsers((res.data as any)?.list || []); });
    }
  }, []);

  const handleSave = async () => {
    if (!form.user_id || !form.type) {
      Message.warning('请选择员工和假期类型');
      return;
    }
    const res = await leaveBalanceApi.set({ ...form, year });
    if (res.code === 0) {
      Message.success(res.message || '保存成功');
      setDialogVisible(false);
      fetchBalances();
    } else {
      Message.error(res.message || '操作失败');
    }
  };

  const handleBatchInit = async () => {
    const res = await leaveBalanceApi.batchInit({ year, defaults: batchForm.defaults });
    if (res.code === 0) {
      Message.success(res.message || '批量初始化成功');
      setBatchDialogVisible(false);
      fetchBalances();
    } else {
      Message.error(res.message || '操作失败');
    }
  };

  const handleAdjust = async (record: any) => {
    setForm({ user_id: record.user_id, type: record.type, total_days: record.total_days, note: record.note || '' });
    setDialogVisible(true);
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      await exportApi.downloadBlob(leaveBalanceApi.exportExcel(year), '假期余额.xlsx');
      Message.success('导出成功');
    } catch (e: any) {
      Message.error('导出失败: ' + (e.message || '网络异常'));
    }
    setExporting(false);
  };

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const base64 = await exportApi.readFileAsBase64(file);
      const res = await leaveBalanceApi.importExcel(base64);
      if (res.code === 0) {
        Message.success(res.message || '导入成功');
        fetchBalances();
      } else {
        Message.error(res.message || '导入失败');
      }
    } catch (ex: any) {
      Message.error('导入失败: ' + (ex.message || '文件读取错误'));
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  const handleDownloadTemplate = () => {
    exportApi.downloadTemplate('leave-balances');
    Message.success('模板下载中...');
  };

  const columns = [
    { colKey: 'user_name', title: '员工', width: 120 },
    { colKey: 'department_name', title: '部门', width: 120 },
    {
      colKey: 'type', title: '假期类型', width: 100,
      render: (_v: any, row: any) => <Tag>{leaveTypeMap[row.type] || row.type}</Tag>,
    },
    { colKey: 'total_days', title: '总额度(天)', width: 100 },
    { colKey: 'used_days', title: '已使用(天)', width: 100 },
    {
      colKey: 'remaining', title: '剩余(天)', width: 100,
      render: (_v: any, row: any) => {
        const remaining = row.total_days - row.used_days;
        return <span style={{ color: remaining <= 0 ? 'var(--td-error-color)' : 'inherit' }}>{remaining}</span>;
      },
    },
    { colKey: 'note', title: '备注', width: 150 },
    ...(isAdmin ? [{
      colKey: 'op', title: '操作', width: 100,
      render: (_v: any, row: any) => (
        <Button type="primary" size="small" onClick={() => handleAdjust(row)}>调整</Button>
      ),
    }] : []),
  ];

  const yearOptions = Array.from({ length: 5 }, (_, i) => {
    const v = new Date().getFullYear() - 2 + i;
    return { value: v, label: `${v}年` };
  });

  return (
    <div>

      <Card title="假期余额管理"
        actions={isAdmin ? [
          <Space>
            <Button type="primary" onClick={() => { setForm({ user_id: '', type: 'annual', total_days: 10, note: '' }); setDialogVisible(true); }}>设置余额</Button>
            <Button type="outline" onClick={() => setBatchDialogVisible(true)}>批量初始化</Button>
            <Button type="outline" icon={<IconDownload />} loading={exporting} onClick={handleExport}>导出Excel</Button>
            <Button type="outline" icon={<IconFile />} title="下载空白模板，填入数据后导入" onClick={handleDownloadTemplate}>下载模板</Button>
            <Button type="outline" icon={<IconUpload />} loading={importing} onClick={handleImportClick}>导入Excel</Button>
          </Space>
        ] : undefined}
      >
        <Space style={{ marginBottom: 16 }}>
          <Select value={year} onChange={(v) => setYear(v as number)} options={yearOptions} style={{ width: 120 }} />
          {isAdmin && (
            <Select
              value={departmentId}
              onChange={(v) => setDepartmentId(v as string)}
              options={[{ value: '', label: '全部部门' }, ...departments.map(d => ({ value: d.id, label: d.name }))]}
              style={{ width: 150 }}
              allowClear
            />
          )}
        </Space>
        <Table data={balances} columns={columns} rowKey="id" loading={loading} size="small" border noDataElement="暂无假期余额数据" />
      </Card>

      {/* 设置/调整余额对话框 */}
      <Modal title="设置假期余额" visible={dialogVisible} onCancel={() => setDialogVisible(false)} onOk={handleSave} style={{ width: 480 }}>
        <Form>
          <Form.Item label="员工">
            <Select
              value={form.user_id}
              onChange={(v) => setForm({ ...form, user_id: v as string })}
              options={users.filter(u => u.role !== 'admin').map(u => ({ value: u.id, label: u.name }))}
              showSearch
              placeholder="选择员工"
            />
          </Form.Item>
          <Form.Item label="假期类型">
            <Select value={form.type} onChange={(v) => setForm({ ...form, type: v as string })} options={leaveTypes} />
          </Form.Item>
          <Form.Item label="总额度(天)">
            <InputNumber value={form.total_days} onChange={(v) => setForm({ ...form, total_days: v as number })} min={0} max={365} />
          </Form.Item>
          <Form.Item label="备注">
            <Select
              value={form.note}
              onChange={(v) => setForm({ ...form, note: v as string })}
              options={[{ value: '', label: '无' }, { value: '年度初始化', label: '年度初始化' }, { value: '手动调整', label: '手动调整' }]}
              allowClear
            />
          </Form.Item>
        </Form>
      </Modal>

      {/* 批量初始化对话框 */}
      <Modal title="批量初始化假期余额" visible={batchDialogVisible} onCancel={() => setBatchDialogVisible(false)} onOk={handleBatchInit} style={{ width: 520 }}>
        <p style={{ marginBottom: 16, color: 'var(--td-text-color-secondary)' }}>
          将为所有在职员工（{year}年）初始化以下假期额度，已有记录不会被覆盖。
        </p>
        {batchForm.defaults.map((d, idx) => (
          <div key={idx} style={{ display: 'flex', gap: 12, marginBottom: 12, alignItems: 'center' }}>
            <Select
              value={d.type}
              onChange={(v) => {
                const newDefaults = [...batchForm.defaults];
                newDefaults[idx].type = v as string;
                setBatchForm({ defaults: newDefaults });
              }}
              options={leaveTypes}
              style={{ width: 120 }}
            />
            <InputNumber
              value={d.total_days}
              onChange={(v) => {
                const newDefaults = [...batchForm.defaults];
                newDefaults[idx].total_days = v as number;
                setBatchForm({ defaults: newDefaults });
              }}
              min={0}
              max={365}
              suffix="天"
              style={{ width: 140 }}
            />
            <Button status="danger" type="text" size="small" onClick={() => {
              const newDefaults = batchForm.defaults.filter((_, i) => i !== idx);
              setBatchForm({ defaults: newDefaults });
            }}>删除</Button>
          </div>
        ))}
        <Button onClick={() => setBatchForm({ defaults: [...batchForm.defaults, { type: 'other', total_days: 5 }] })}>
          + 添加类型
        </Button>
      </Modal>
      <input ref={fileInputRef} type="file" accept=".xlsx,.xls" style={{ display: 'none' }} onChange={handleFileChange} />
    </div>
  );
}
