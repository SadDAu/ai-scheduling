import React, { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, Button, Form, Input, Tag, Message, Space, Tree, Select, Modal, Switch } from '@arco-design/web-react';
import { IconPlus, IconDownload, IconUpload, IconUser, IconCalendar, IconFile } from '@arco-design/web-react/icon';
import { departmentApi, exportApi } from '../api';
import type { Department } from '../types';
import { SNOWADMIN_THEME } from '../theme';


export default function DepartmentPage() {
  const navigate = useNavigate();
  const [departments, setDepartments] = useState<Department[]>([]);
  const [dialogVisible, setDialogVisible] = useState(false);
  const [editDept, setEditDept] = useState<Department | null>(null);
  const [form] = Form.useForm();
  const [formData, setFormData] = useState<Record<string, any>>({});
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { loadDepts(); }, []);

  const loadDepts = async () => {
    const res = await departmentApi.list();
    if (res.code === 0) setDepartments(res.data || []);
  };

  // 导出 Excel
  const handleExport = async () => {
    try {
      const res = await departmentApi.exportExcel();
      if (!res.ok) throw new Error('导出失败');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `部门列表_${new Date().toISOString().slice(0, 10)}.xlsx`;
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
  const handleImport = () => {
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
      const res = await departmentApi.importExcel(base64);
      if (res.code === 0) {
        Message.success(res.message || '导入成功');
        loadDepts();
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

  const handleSubmit = async () => {
    const values = { ...formData };
    if (!values.name?.trim()) { Message.warning('请输入部门名称'); return; }
    if (editDept) {
      const res = await departmentApi.update(editDept.id, values);
      if (res.code === 0) { Message.success('更新成功'); setDialogVisible(false); loadDepts(); }
    } else {
      const res = await departmentApi.create(values);
      if (res.code === 0) { Message.success('创建成功'); setDialogVisible(false); loadDepts(); }
    }
  };

  const handleDelete = (id: string) => {
    Modal.confirm({
      title: '确认删除',
      content: '确定要删除该部门吗？',
      onOk: async () => {
        const res = await departmentApi.delete(id);
        if (res.code === 0) { Message.success('删除成功'); loadDepts(); }
        else Message.error(res.message || '删除失败');
      },
    });
  };

  const treeData = departments.map(d => ({
    label: (
      <div className="flex items-center justify-between w-full py-1">
        <span className="font-medium">{d.name}</span>
        <Space size="small" style={{ flexWrap: 'wrap' }}>
          <Tag size="small">{d.members?.length || 0} 人</Tag>
          <Button type="primary" size="small"  icon={<IconUser />} onClick={() => navigate(`/employees?department_id=${d.id}`)}>成员</Button>
          <Button type="primary" size="small"  icon={<IconCalendar />} onClick={() => navigate(`/schedules?department_id=${d.id}`)}>排班</Button>
          <Button type="text" size="small" onClick={() => {
            setEditDept(d);
            const editData = {
              name: d.name,
              description: d.description,
              parent_id: d.parent_id,
              max_consecutive_days: d.max_consecutive_days,
              min_rest_hours: d.min_rest_hours,
              min_weekly_rest: d.min_weekly_rest,
              night_shift_rest: d.night_shift_rest,
              fair_night_shift: d.fair_night_shift,
            };
            form.setFieldsValue(editData);
            setFormData(editData);
            setDialogVisible(true);
          }}>编辑</Button>
          <Button type="text" size="small" status="danger" onClick={() => handleDelete(d.id)}>删除</Button>
        </Space>
      </div>
    ),
    value: d.id,
    children: d.children?.map(c => ({
      label: (
        <div className="flex items-center justify-between w-full py-1">
          <span>{c.name}</span>
          <Space size="small">
            <Tag size="small">{c.members?.length || 0} 人</Tag>
            <Button type="primary" size="small"  icon={<IconUser />} onClick={() => navigate(`/employees?department_id=${c.id}`)}>成员</Button>
            <Button type="primary" size="small"  icon={<IconCalendar />} onClick={() => navigate(`/schedules?department_id=${c.id}`)}>排班</Button>
          </Space>
        </div>
      ),
      value: c.id,
    })),
  }));

  return (
    <div className="space-y-4">

      <div className="flex items-center justify-between page-header-animate">
        <h2 className="text-xl font-bold" style={{ color: SNOWADMIN_THEME.textPrimary }}>部门管理</h2>
        <Space>
          <Button type="outline" icon={<IconDownload />} onClick={handleExport}>导出 Excel</Button>
          <Button type="outline" icon={<IconFile />} title="下载空白模板，填入数据后导入" onClick={() => { exportApi.downloadTemplate('departments'); Message.success('模板下载中...'); }}>下载模板</Button>
          <Button type="outline" icon={<IconUpload />} onClick={handleImport} loading={importing}>导入 Excel</Button>
          <Button type="primary" icon={<IconPlus />} onClick={() => { setEditDept(null); form.resetFields(); setFormData({}); setDialogVisible(true); }}>添加部门</Button>
        </Space>
      </div>

      <Card bordered className="card-animate" style={{ 
        animationDelay: '0.1s',
        boxShadow: SNOWADMIN_THEME.cardShadow,
        border: `1px solid ${SNOWADMIN_THEME.borderColor}`
      }}>
        {treeData.length > 0 ? (
          <Tree treeData={treeData} fieldNames={{ key: 'value', title: 'label' }} />
        ) : (
          <div className="text-center py-8" style={{ color: SNOWADMIN_THEME.textPlaceholder }}>暂无部门数据</div>
        )}
      </Card>

      <Modal
        title={editDept ? '编辑部门' : '添加部门'}
        visible={dialogVisible}
        onCancel={() => setDialogVisible(false)}
        onOk={handleSubmit}
      >
        <Form form={form}>
          <Form.Item label="名称" field="name"><Input placeholder="请输入部门名称" value={formData.name} onChange={(v: any) => setFormData(prev => ({ ...prev, name: v }))} /></Form.Item>
          <Form.Item label="描述" field="description"><Input.TextArea placeholder="部门描述" value={formData.description} onChange={(v: any) => setFormData(prev => ({ ...prev, description: v }))} /></Form.Item>
          <Form.Item label="上级部门" field="parent_id">
            <Select options={departments.map(d => ({ label: d.name, value: d.id }))} allowClear placeholder="无" value={formData.parent_id} onChange={(v: any) => setFormData(prev => ({ ...prev, parent_id: v }))} />
          </Form.Item>
          <Form.Item label="最大连续工作" field="max_consecutive_days"><Input placeholder="6" value={formData.max_consecutive_days} onChange={(v: any) => setFormData(prev => ({ ...prev, max_consecutive_days: v }))} /></Form.Item>
          <Form.Item label="最少休息时间" field="min_rest_hours"><Input placeholder="12" value={formData.min_rest_hours} onChange={(v: any) => setFormData(prev => ({ ...prev, min_rest_hours: v }))} /></Form.Item>
          <Form.Item label="每周最少休息" field="min_weekly_rest"><Input placeholder="2" value={formData.min_weekly_rest} onChange={(v: any) => setFormData(prev => ({ ...prev, min_weekly_rest: v }))} /></Form.Item>
          <Form.Item label="夜班后休息" field="night_shift_rest"><Input placeholder="12" value={formData.night_shift_rest} onChange={(v: any) => setFormData(prev => ({ ...prev, night_shift_rest: v }))} /></Form.Item>
          <Form.Item label="公平分配夜班" field="fair_night_shift">
            <Switch checked={!!formData.fair_night_shift} onChange={(v: any) => setFormData(prev => ({ ...prev, fair_night_shift: v }))} />
          </Form.Item>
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
