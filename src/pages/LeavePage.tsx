import React, { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, Table, Button, Form, Select, Tag, Message, Space, Tabs, DatePicker, Modal, Input } from '@arco-design/web-react';
import { IconPlus, IconCheck, IconClose, IconCalendar, IconDownload, IconUpload, IconFile } from '@arco-design/web-react/icon';
import { leaveApi, exportApi } from '../api';
import { useAuth } from '../contexts/AuthContext';
import type { LeaveRequest } from '../types';


export default function LeavePage() {
  const navigate = useNavigate();
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [dialogVisible, setDialogVisible] = useState(false);
  const [form] = Form.useForm();
  const [formData, setFormData] = useState<Record<string, any>>({});
  const { user } = useAuth();
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isEmployee = user?.role === 'employee';
  const isAdmin = user?.role === 'admin' || user?.role === 'manager';

  useEffect(() => { loadLeaves(); }, [page, statusFilter]);

  const loadLeaves = async () => {
    setLoading(true);
    const params: Record<string, string> = { page: String(page), pageSize: '20' };
    if (statusFilter) params.status = statusFilter;
    // 员工只看自己的请假记录
    if (isEmployee && user?.id) params.user_id = user.id;
    const res = await leaveApi.list(params);
    if (res.code === 0) {
      setLeaves((res.data as any)?.list || []);
      setTotal((res.data as any)?.total || 0);
    }
    setLoading(false);
  };

  const handleSubmit = async () => {
    const values = { ...formData };
    if (!values.type || !values.start_date || !values.end_date) {
      Message.warning('请填写完整请假信息');
      return;
    }
    const res = await leaveApi.create({
      type: values.type,
      start_date: values.start_date,
      end_date: values.end_date,
      reason: values.reason,
    });
    if (res.code === 0) {
      Message.success('请假申请已提交');
      setDialogVisible(false);
      form.resetFields();
      setFormData({});
      loadLeaves();
    } else {
      Message.error(res.message || '提交失败');
    }
  };

  const handleApprove = async (id: string) => {
    const res = await leaveApi.approve(id);
    if (res.code === 0) {
      Message.success('已批准');
      loadLeaves();
      // 提示是否需要调整排班
      const leave = leaves.find(l => l.id === id);
      if (leave) {
        Modal.confirm({
          title: '调整排班提醒',
          content: `已批准 ${leave.user_name || '该员工'} 的请假申请（${leave.start_date} ~ ${leave.end_date}），是否前往排班页面调整？`,
          okText: '前往排班',
          cancelText: '稍后处理',
          onOk: () => navigate('/schedules'),
        });
      }
    }
    else Message.error(res.message || '操作失败');
  };

  const handleReject = async (id: string) => {
    const res = await leaveApi.reject(id);
    if (res.code === 0) { Message.success('已拒绝'); loadLeaves(); }
    else Message.error(res.message || '操作失败');
  };

  const typeMap: Record<string, string> = { annual: '年假', sick: '病假', personal: '事假', other: '其他' };
  const statusMap: Record<string, { label: string }> = {
    pending: { label: '待审批',},
    approved: { label: '已批准',},
    rejected: { label: '已拒绝',},
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      await exportApi.downloadBlob(leaveApi.exportExcel(), '请假记录.xlsx');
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
      const res = await leaveApi.importExcel(base64);
      if (res.code === 0) {
        Message.success(res.message || '导入成功');
        loadLeaves();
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
    exportApi.downloadTemplate('leaves');
    Message.success('模板下载中...');
  };

  const columns = [
    ...(isEmployee ? [] : [{ colKey: 'user_name', title: '员工' }]),
    { colKey: 'type', title: '类型', render: (_v: any, row: LeaveRequest) => typeMap[row.type] || row.type },
    { colKey: 'start_date', title: '开始日期' },
    { colKey: 'end_date', title: '结束日期' },
    { colKey: 'reason', title: '原因', ellipsis: true },
    { colKey: 'status', title: '状态', render: (_v: any, row: LeaveRequest) => {
      const s = statusMap[row.status] || statusMap.pending;
      return <Tag>{s.label}</Tag>;
    }},
    { colKey: 'approver_name', title: '审批人' },
    ...(isEmployee ? [] : [{
      colKey: 'op', title: '操作', render: (_v: any, row: LeaveRequest) => (
        row.status === 'pending' && isAdmin ? (
          <Space>
            <Button type="text" size="small" status="success" icon={<IconCheck />} onClick={() => handleApprove(row.id)}>批准</Button>
            <Button type="text" size="small" status="danger" icon={<IconClose />} onClick={() => handleReject(row.id)}>拒绝</Button>
          </Space>
        ) : null
      ),
    }]),
  ];

  return (
    <div className="space-y-4">

      <div className="flex items-center justify-between page-header-animate" style={{ flexWrap: 'wrap', gap: 8 }}>
        <h2 className="text-xl font-bold">{isEmployee ? '我的请假' : '请假管理'}</h2>
        <Space style={{ flexWrap: 'wrap' }}>
          <Button type="outline" icon={<IconCalendar />} onClick={() => navigate('/schedules')}>查看排班</Button>
          <Button type="outline" icon={<IconDownload />} loading={exporting} onClick={handleExport}>导出Excel</Button>
          {!isEmployee && (
            <>
              <Button type="outline" icon={<IconFile />} title="下载空白模板，填入数据后导入" onClick={handleDownloadTemplate}>下载模板</Button>
              <Button type="outline" icon={<IconUpload />} loading={importing} onClick={handleImportClick}>导入Excel</Button>
            </>
          )}
          <Button type="primary" icon={<IconPlus />} onClick={() => { setFormData({}); setDialogVisible(true); }}>申请请假</Button>
        </Space>
      </div>

      <Card bordered className="card-animate" style={{ animationDelay: '0.1s' }}>
        <Tabs activeTab={statusFilter} onChange={(v) => { setStatusFilter(v as string); setPage(1); }}>
          <Tabs.TabPane key="" title="全部" />
          <Tabs.TabPane key="pending" title="待审批" />
          <Tabs.TabPane key="approved" title="已批准" />
          <Tabs.TabPane key="rejected" title="已拒绝" />
        </Tabs>
        <Table
          data={leaves}
          columns={columns}
          loading={loading}
          pagination={{ total, current: page, pageSize: 20, onChange: (p: any) => setPage(p.current) }}
          rowKey="id"
          noDataElement="暂无请假记录"
        />
      </Card>

      <Modal
        title="申请请假"
        visible={dialogVisible}
        onCancel={() => setDialogVisible(false)}
        onOk={handleSubmit}
      >
        <Form form={form}>
          <Form.Item label="请假类型" field="type">
            <Select options={[
              { label: '年假', value: 'annual' },
              { label: '病假', value: 'sick' },
              { label: '事假', value: 'personal' },
              { label: '其他', value: 'other' },
            ]} value={formData.type} onChange={(v: any) => setFormData(prev => ({ ...prev, type: v }))} />
          </Form.Item>
          <Form.Item label="开始日期" field="start_date"><DatePicker placeholder="请选择开始日期" value={formData.start_date} onChange={(v: any) => setFormData(prev => ({ ...prev, start_date: v }))} /></Form.Item>
          <Form.Item label="结束日期" field="end_date"><DatePicker placeholder="请选择结束日期" value={formData.end_date} onChange={(v: any) => setFormData(prev => ({ ...prev, end_date: v }))} /></Form.Item>
          <Form.Item label="请假原因" field="reason"><Input.TextArea placeholder="请说明请假原因" value={formData.reason} onChange={(v: any) => setFormData(prev => ({ ...prev, reason: v }))} /></Form.Item>
        </Form>
      </Modal>

      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />
    </div>
  );
}
