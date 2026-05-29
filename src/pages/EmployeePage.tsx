import React, { useEffect, useState, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Card, Table, Button, Form, Input, Select, Tag, Message, Space, Avatar, Badge, Modal } from '@arco-design/web-react';
import { IconPlus, IconSearch, IconDownload, IconUpload, IconCalendar, IconFile } from '@arco-design/web-react/icon';
import { userApi, departmentApi, exportApi } from '../api';
import type { User, Department } from '../types';
import { SNOWADMIN_THEME } from '../theme';


export default function EmployeePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [users, setUsers] = useState<User[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState('');
  const [deptFilter, setDeptFilter] = useState<string>(searchParams.get('department_id') || '');
  const [loading, setLoading] = useState(false);
  const [dialogVisible, setDialogVisible] = useState(false);
  const [editUser, setEditUser] = useState<User | null>(null);
  const [form] = Form.useForm();
  const [formData, setFormData] = useState<Record<string, any>>({});
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    departmentApi.list().then(res => { if (res.code === 0) setDepartments(res.data || []); });
  }, []);

  useEffect(() => { loadUsers(); }, [page, keyword, deptFilter]);

  const loadUsers = async () => {
    setLoading(true);
    const params: Record<string, string> = { page: String(page), pageSize: '20' };
    if (keyword) params.keyword = keyword;
    if (deptFilter) params.department_id = deptFilter;
    const res = await userApi.list(params);
    if (res.code === 0) {
      setUsers((res.data as any)?.list || []);
      setTotal((res.data as any)?.total || 0);
    }
    setLoading(false);
  };

  const handleSubmit = async () => {
    // 直接从 formData 读取值，绕过 form.getFieldsValue 的同步问题
    const values = { ...formData };
    if (editUser) {
      const res = await userApi.update(editUser.id, values);
      if (res.code === 0) { Message.success('更新成功'); setDialogVisible(false); loadUsers(); }
      else Message.error(res.message || '更新失败');
    } else {
      if (!values.name?.trim()) { Message.warning('请输入姓名'); return; }
      if (!values.username?.trim()) { Message.warning('请输入用户名'); return; }
      if (!values.password?.trim()) { Message.warning('请输入密码'); return; }
      const res = await userApi.create(values as any);
      if (res.code === 0) { Message.success('创建成功'); setDialogVisible(false); loadUsers(); }
      else Message.error(res.message || '创建失败');
    }
  };

  const handleEdit = (user: User) => {
    setEditUser(user);
    const editData = { name: user.name, email: user.email, phone: user.phone, department_id: user.department_id, role: user.role };
    form.setFieldsValue(editData);
    setFormData(editData);
    setDialogVisible(true);
  };

  const handleDelete = (user: User) => {
    Modal.confirm({
      title: '确认停用',
      content: `确定要停用用户 "${user.name}" 吗？`,
      onOk: () => {
        userApi.delete(user.id).then(res => {
          if (res.code === 0) { Message.success('已停用'); loadUsers(); }
        });
      },
    });
  };

  const handlePermanentDelete = (user: User) => {
    Modal.confirm({
      title: '确认删除',
      content: `确定要永久删除用户 "${user.name}" 吗？此操作不可恢复！`,
      onOk: () => {
        userApi.permanentDelete(user.id).then(res => {
          if (res.code === 0) { Message.success('已删除'); loadUsers(); }
          else Message.error(res.message || '删除失败');
        });
      },
    });
  };

  // 导出 Excel
  const handleExport = async () => {
    try {
      const res = await userApi.exportExcel();
      if (!res.ok) throw new Error('导出失败');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `员工列表_${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      Message.success('导出成功');
    } catch (e: any) {
      Message.error('导出失败: ' + (e.message || '网络异常'));
    }
  };

  // 导入 Excel - 直接弹出文件选择器
  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      const base64 = dataUrl.split(',')[1];
      const res = await userApi.importExcel(base64, '123456');
      if (res.code === 0) {
        Message.success(res.message || '导入成功');
        loadUsers();
      } else {
        Message.error(res.message || '导入失败');
      }
    } catch (err: any) {
      Message.error('导入失败: ' + (err.message || '文件读取错误'));
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  const roleMap: Record<string, { label: string }> = {
    admin: { label: '管理员',},
    manager: { label: '经理',},
    employee: { label: '员工',},
  };

  const columns = [
    { colKey: 'name', title: '姓名', render: (_v: any, row: User) => (
      <div className="flex items-center gap-2">
        <Avatar size={28}>{row.name?.[0] || '?'}</Avatar>
        <span>{row.name}</span>
      </div>
    )},
    { colKey: 'username', title: '用户名' },
    { colKey: 'role', title: '角色', render: (_v: any, row: User) => {
      const r = roleMap[row.role] || roleMap.employee;
      return <Tag>{r.label}</Tag>;
    }},
    { colKey: 'department_id', title: '部门', render: (_v: any, row: User) => {
      const dept = departments.find(d => d.id === row.department_id);
      return dept?.name || '-';
    }},
    { colKey: 'email', title: '邮箱' },
    { colKey: 'phone', title: '电话' },
    { colKey: 'status', title: '状态', render: (_v: any, row: User) => (
      <Badge color={row.status === 'active' ? SNOWADMIN_THEME.success : SNOWADMIN_THEME.error} />
    )},
    { colKey: 'op', title: '操作', render: (_v: any, row: User) => (
      <Space>
        <Button type="text" size="small" onClick={() => handleEdit(row)}>编辑</Button>
        <Button type="primary" size="small"  icon={<IconCalendar />} onClick={() => navigate(`/schedules?user_id=${row.id}`)}>排班</Button>
        {row.status === 'active' && (
          <Button type="text" size="small" status="danger" onClick={() => handleDelete(row)}>停用</Button>
        )}
        <Button type="text" size="small" status="danger" onClick={() => handlePermanentDelete(row)}>删除</Button>
      </Space>
    )},
  ];

  return (
    <div className="space-y-4">

      <div className="flex items-center justify-between page-header-animate" style={{ flexWrap: 'wrap', gap: 8 }}>
        <h2 className="text-xl font-bold" style={{ color: SNOWADMIN_THEME.textPrimary }}>员工管理</h2>
        <Space style={{ flexWrap: 'wrap' }}>
          <Button type="outline" icon={<IconDownload />} onClick={handleExport}>导出 Excel</Button>
          <Button type="outline" icon={<IconFile />} title="下载空白模板，填入数据后导入" onClick={() => { exportApi.downloadTemplate('employees'); Message.success('模板下载中...'); }}>下载模板</Button>
          <Button type="outline" icon={<IconUpload />} onClick={handleImportClick} loading={importing}>导入 Excel</Button>
          <Button type="primary" icon={<IconPlus />} onClick={() => {
          setEditUser(null);
          form.resetFields();
          setFormData({});
          setDialogVisible(true);
        }}>添加员工</Button>
        </Space>
      </div>

      <Card bordered className="card-animate" style={{ 
        animationDelay: '0.1s',
        boxShadow: SNOWADMIN_THEME.cardShadow,
        border: `1px solid ${SNOWADMIN_THEME.borderColor}`
      }}>
        <div className="mb-4 flex gap-4" style={{ flexWrap: 'wrap' }}>
          <Input placeholder="搜索姓名/用户名" prefix={<IconSearch />} value={keyword}
            onChange={setKeyword} style={{ width: 300, minWidth: 180 }} />
          <Select
            options={[{ label: '全部部门', value: '' }, ...departments.map(d => ({ label: d.name, value: d.id }))]}
            value={deptFilter}
            onChange={(v: any) => { setDeptFilter(v || ''); setPage(1); }}
            style={{ width: 180 }}
            allowClear
            placeholder="筛选部门"
          />
        </div>
        <Table
          data={users}
          columns={columns}
          loading={loading}
          pagination={{ total, current: page, pageSize: 20, onChange: (p: any) => setPage(p.current) }}
          rowKey="id"
          noDataElement="暂无员工数据，点击上方按钮添加"
        />
      </Card>

      <Modal
        title={editUser ? '编辑员工' : '添加员工'}
        visible={dialogVisible}
        onCancel={() => setDialogVisible(false)}
        onOk={handleSubmit}
        style={{ color: SNOWADMIN_THEME.textPrimary }}
      >
        <Form form={form}>
          <Form.Item label="姓名" field="name"><Input placeholder="请输入姓名" value={formData.name} onChange={(v: any) => setFormData(prev => ({ ...prev, name: v }))} /></Form.Item>
          {!editUser && <Form.Item label="用户名" field="username"><Input placeholder="请输入用户名" value={formData.username} onChange={(v: any) => setFormData(prev => ({ ...prev, username: v }))} /></Form.Item>}
          {!editUser && <Form.Item label="密码" field="password"><Input type="password" placeholder="请输入密码" value={formData.password} onChange={(v: any) => setFormData(prev => ({ ...prev, password: v }))} /></Form.Item>}
          <Form.Item label="角色" field="role">
            <Select options={[
              { label: '员工', value: 'employee' },
              { label: '经理', value: 'manager' },
              { label: '管理员', value: 'admin' },
            ]} value={formData.role} onChange={(v: any) => setFormData(prev => ({ ...prev, role: v }))} />
          </Form.Item>
          <Form.Item label="部门" field="department_id">
            <Select options={departments.map(d => ({ label: d.name, value: d.id }))} allowClear value={formData.department_id} onChange={(v: any) => setFormData(prev => ({ ...prev, department_id: v }))} />
          </Form.Item>
          <Form.Item label="邮箱" field="email"><Input placeholder="请输入邮箱" value={formData.email} onChange={(v: any) => setFormData(prev => ({ ...prev, email: v }))} /></Form.Item>
          <Form.Item label="电话" field="phone"><Input placeholder="请输入电话" value={formData.phone} onChange={(v: any) => setFormData(prev => ({ ...prev, phone: v }))} /></Form.Item>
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
