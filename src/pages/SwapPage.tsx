import { useEffect, useState } from 'react';
import { Card, Table, Button, Form, Select, Tag, Message, Space, Tabs, Input, Modal } from '@arco-design/web-react';
import { IconSwap, IconCheck, IconClose } from '@arco-design/web-react/icon';
import { swapApi, userApi, scheduleApi } from '../api';

import { useAuth } from '../contexts/AuthContext';
import type { SwapRequest, User, Schedule } from '../types';

export default function SwapPage() {
  const [swaps, setSwaps] = useState<SwapRequest[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [dialogVisible, setDialogVisible] = useState(false);
  const [employees, setEmployees] = useState<User[]>([]);
  const [mySchedules, setMySchedules] = useState<Schedule[]>([]);
  const [formData, setFormData] = useState<Record<string, any>>({});
  const { user } = useAuth();

  useEffect(() => { loadSwaps(); }, [page, statusFilter]);
  useEffect(() => {
    userApi.list({ pageSize: '500' }).then(res => {
      if (res.code === 0) setEmployees((res.data as any)?.list || []);
    });
  }, []);

  const loadSwaps = async () => {
    setLoading(true);
    const params: Record<string, string> = { page: String(page), pageSize: '20' };
    if (statusFilter) params.status = statusFilter;
    const res = await swapApi.list(params);
    if (res.code === 0) {
      setSwaps((res.data as any)?.list || []);
      setTotal((res.data as any)?.total || 0);
    }
    setLoading(false);
  };

  const loadMySchedules = async () => {
    if (!user?.id) return;
    const now = new Date();
    const start = now.toISOString().slice(0, 10);
    const end = new Date(now.getTime() + 30 * 86400000).toISOString().slice(0, 10);
    const res = await scheduleApi.calendar({ start_date: start, end_date: end, user_id: user.id });
    if (res.code === 0) setMySchedules(res.data || []);
  };

  const handleCreate = () => {
    setFormData({});
    loadMySchedules();
    setDialogVisible(true);
  };

  const handleSubmit = async () => {
    if (!formData.schedule_id || !formData.target_id) {
      Message.warning('请选择排班记录和换班目标');
      return;
    }
    const res = await swapApi.create({
      target_id: formData.target_id,
      schedule_id: formData.schedule_id,
      target_schedule_id: formData.target_schedule_id,
      reason: formData.reason,
    });
    if (res.code === 0) {
      Message.success(res.message || '换班申请已提交');
      setDialogVisible(false);
      loadSwaps();
    } else {
      Message.error(res.message || '提交失败');
    }
  };

  const handleConfirm = async (id: string, confirmed: boolean) => {
    const res = await swapApi.confirm(id, confirmed);
    if (res.code === 0) { Message.success(res.message || '操作成功'); loadSwaps(); }
    else Message.error(res.message || '操作失败');
  };

  const handleApprove = async (id: string, approved: boolean) => {
    const res = await swapApi.approve(id, approved);
    if (res.code === 0) { Message.success(res.message || '操作成功'); loadSwaps(); }
    else Message.error(res.message || '操作失败');
  };

  const statusMap: Record<string, { label: string; color: string }> = {
    pending: { label: '待处理', color: 'arcoblue' },
    approved: { label: '已通过', color: 'green' },
    rejected: { label: '已拒绝', color: 'red' },
  };

  const columns = [
    { colKey: 'requester_name', title: '申请人' },
    { colKey: 'target_name', title: '换班对象' },
    { colKey: 'date', title: '日期' },
    { colKey: 'shift_name', title: '班次', render: (_v: any, row: SwapRequest) => row.shift_name || '-' },
    { colKey: 'reason', title: '原因', ellipsis: true, render: (_v: any, row: SwapRequest) => row.reason || '-' },
    { colKey: 'target_confirmed', title: '对方确认', render: (_v: any, row: SwapRequest) => (
      row.target_confirmed ? <Tag>已确认</Tag> : <Tag>待确认</Tag>
    )},
    { colKey: 'status', title: '状态', render: (_v: any, row: SwapRequest) => {
      const s = statusMap[row.status] || statusMap.pending;
      return <Tag>{s.label}</Tag>;
    }},
    { colKey: 'op', title: '操作', width: 240, render: (_v: any, row: SwapRequest) => {
      if (row.status !== 'pending') return <span style={{ color: 'var(--td-text-color-placeholder)' }}>已处理</span>;
      return (
        <Space>
          {/* 目标员工确认 */}
          {row.target_id === user?.id && !row.target_confirmed && (
            <>
              <Button type="text" size="small" status="success" icon={<IconCheck />} onClick={() => handleConfirm(row.id, true)}>同意</Button>
              <Button type="text" size="small" status="danger" icon={<IconClose />} onClick={() => handleConfirm(row.id, false)}>拒绝</Button>
            </>
          )}
          {/* 管理员审批 */}
          {(user?.role === 'admin' || user?.role === 'manager') && row.target_confirmed === 1 && (
            <>
              <Button type="text" size="small" status="success" icon={<IconCheck />} onClick={() => handleApprove(row.id, true)}>批准</Button>
              <Button type="text" size="small" status="danger" icon={<IconClose />} onClick={() => handleApprove(row.id, false)}>驳回</Button>
            </>
          )}
          {/* 等待状态提示 */}
          {row.requester_id === user?.id && !row.target_confirmed && (
            <span style={{ color: 'var(--td-text-color-placeholder)', fontSize: 12 }}>等待对方确认</span>
          )}
        </Space>
      );
    }},
  ];

  return (
    <div className="space-y-4">

      <div className="flex items-center justify-between page-header-animate">
        <h2 className="text-xl font-bold">换班管理</h2>
        <Button type="primary" icon={<IconSwap />} onClick={handleCreate}>发起换班</Button>
      </div>

      <Card bordered className="card-animate" style={{ animationDelay: '0.1s' }}>
        <Tabs activeTab={statusFilter} onChange={(v) => { setStatusFilter(v as string); setPage(1); }}>
          <Tabs.TabPane key="" title="全部" />
          <Tabs.TabPane key="pending" title="待处理" />
          <Tabs.TabPane key="approved" title="已通过" />
          <Tabs.TabPane key="rejected" title="已拒绝" />
        </Tabs>
        <Table
          data={swaps}
          columns={columns}
          loading={loading}
          pagination={{ total, current: page, pageSize: 20, onChange: (p: any) => setPage(p.current) }}
          rowKey="id"
          noDataElement="暂无换班申请"
        />
      </Card>

      <Modal
        title="发起换班申请"
        visible={dialogVisible}
        onCancel={() => setDialogVisible(false)}
        onOk={handleSubmit}
        style={{ width: 500 }}
      >
        <Form>
          <Form.Item label="我的排班">
            <Select
              options={mySchedules.map(s => ({
                label: `${s.date} - ${s.shift_name || '未知班次'}`,
                value: s.id,
              }))}
              value={formData.schedule_id}
              onChange={(v: any) => setFormData(prev => ({ ...prev, schedule_id: v }))}
              placeholder="选择要换的排班"
            />
          </Form.Item>
          <Form.Item label="换班对象">
            <Select
              options={employees.filter(e => e.id !== user?.id && e.status === 'active').map(e => ({
                label: e.name,
                value: e.id,
              }))}
              value={formData.target_id}
              onChange={(v: any) => setFormData(prev => ({ ...prev, target_id: v }))}
              placeholder="选择换班目标员工"
              showSearch
            />
          </Form.Item>
          <Form.Item label="换班原因">
            <Input.TextArea
              value={formData.reason}
              onChange={(v: any) => setFormData(prev => ({ ...prev, reason: v }))}
              placeholder="请说明换班原因（可选）"
              autoSize={{ minRows: 2, maxRows: 4 }}
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
