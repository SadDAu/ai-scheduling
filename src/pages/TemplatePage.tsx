import React, { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, Button, Form, Input, Select, Message, Space, Modal, Upload, Grid } from '@arco-design/web-react';
import { IconPlus, IconFile, IconDownload, IconUpload, IconCalendar } from '@arco-design/web-react/icon';
import { templateApi, departmentApi, shiftApi, exportApi } from '../api';

import type { ScheduleTemplate, Department, Shift } from '../types';


const { Row, Col } = Grid;
export default function TemplatePage() {
  const navigate = useNavigate();
  const [templates, setTemplates] = useState<ScheduleTemplate[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [dialogVisible, setDialogVisible] = useState(false);
  const [editTemplate, setEditTemplate] = useState<ScheduleTemplate | null>(null);
  const [importing, setImporting] = useState(false);
  const [form] = Form.useForm();
  const [formData, setFormData] = useState<Record<string, any>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadTemplates();
    departmentApi.list().then(res => { if (res.code === 0) setDepartments(res.data || []); });
    shiftApi.list().then(res => { if (res.code === 0) setShifts(res.data || []); });
  }, []);

  const loadTemplates = async () => {
    const res = await templateApi.list();
    if (res.code === 0) setTemplates(res.data || []);
  };

  const handleSubmit = async () => {
    const values = { ...formData };
    if (!values.name?.trim()) { Message.warning('请输入模板名称'); return; }
    if (editTemplate) {
      const res = await templateApi.update(editTemplate.id, values);
      if (res.code === 0) { Message.success('更新成功'); setDialogVisible(false); loadTemplates(); }
    } else {
      const res = await templateApi.create(values);
      if (res.code === 0) { Message.success('创建成功'); setDialogVisible(false); loadTemplates(); }
    }
  };

  const handleDelete = (id: string) => {
    Modal.confirm({
      title: '确认删除',
      content: '确定要删除该模板吗？',
      onOk: async () => {
        const res = await templateApi.delete(id);
        if (res.code === 0) { Message.success('删除成功'); loadTemplates(); }
      },
    });
  };

  // 导出 Excel
  const handleExportExcel = async () => {
    try {
      const res = await templateApi.exportExcel();
      if (!res.ok) throw new Error('导出失败');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const disposition = res.headers.get('Content-Disposition');
      const match = disposition?.match(/filename\*=UTF-8''(.+)/);
      a.download = match ? decodeURIComponent(match[1]) : '排班模板.xlsx';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
      Message.success('导出成功');
    } catch (e: any) {
      Message.error('导出失败: ' + e.message);
    }
  };

  // 导入 Excel
  const handleImportExcel = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.match(/\.(xlsx|xls)$/i)) {
      Message.warning('请选择 Excel 文件（.xlsx 或 .xls）');
      return;
    }

    setImporting(true);
    try {
      const reader = new FileReader();
      reader.onload = async (evt) => {
        const base64 = (evt.target?.result as string).split(',')[1];
        const res = await templateApi.importExcel(base64);
        if (res.code === 0) {
          Message.success(res.message || '导入成功');
          loadTemplates();
        } else {
          Message.error(res.message || '导入失败');
        }
        setImporting(false);
      };
      reader.readAsDataURL(file);
    } catch (e: any) {
      Message.error('读取文件失败: ' + e.message);
      setImporting(false);
    }
    e.target.value = '';
  };

  // 解析 config 显示简要信息
  const getConfigSummary = (config: any) => {
    try {
      const c = typeof config === 'string' ? JSON.parse(config) : config;
      const entries = c.entries || [];
      if (entries.length === 0) return '空模板';
      return `${entries.length} 条排班记录`;
    } catch {
      return '配置解析失败';
    }
  };

  return (
    <div className="space-y-4">

      <div className="flex items-center justify-between page-header-animate">
        <h2 className="text-xl font-bold">排班模板</h2>
        <Space>
          <Button
            type="outline"
            icon={<IconDownload />}
            onClick={handleExportExcel}
            disabled={templates.length === 0}
          >
            导出Excel
          </Button>
          <Button
            type="outline"
            icon={<IconFile />}
            title="下载空白模板，填入数据后导入"
            onClick={() => { exportApi.downloadTemplate('templates'); Message.success('模板下载中...'); }}
          >
            下载模板
          </Button>
          <Button
            type="outline"
            icon={<IconUpload />}
            onClick={handleImportExcel}
            loading={importing}
          >
            导入Excel
          </Button>
          <Button type="primary" icon={<IconPlus />} onClick={() => { setEditTemplate(null); form.resetFields(); setFormData({}); setDialogVisible(true); }}>创建模板</Button>
        </Space>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />

      <Row gutter={16}>
        {templates.map((tpl, idx) => (
          <Col span={3} key={tpl.id}>
            <Card
              bordered
              className="hover:shadow-md transition-shadow card-animate"
              style={{ animationDelay: `${idx * 60 + 100}ms` }}
              actions={[
                <Space key="actions">
                  <Button type="primary" size="small"  icon={<IconCalendar />} onClick={() => navigate(`/schedules?template_id=${tpl.id}`)}>应用到排班</Button>
                  <Button type="text" size="small" onClick={() => {
                    setEditTemplate(tpl);
                    const editData = { name: tpl.name, description: tpl.description, department_id: tpl.department_id, config: typeof tpl.config === 'string' ? tpl.config : JSON.stringify(tpl.config, null, 2) };
                    form.setFieldsValue(editData);
                    setFormData(editData);
                    setDialogVisible(true);
                  }}>编辑</Button>
                  <Button type="text" size="small" status="danger" onClick={() => handleDelete(tpl.id)}>删除</Button>
                </Space>
              ]}
            >
              <div className="flex items-center gap-2 mb-2">
                <IconFile style={{ color: 'var(--td-brand-color)' }} />
                <span className="font-bold">{tpl.name}</span>
              </div>
              <div className="text-sm" style={{ color: 'var(--td-text-color-secondary)' }}>
                {tpl.description || '暂无描述'}
              </div>
              <div className="mt-2 text-xs" style={{ color: 'var(--td-text-color-placeholder)' }}>
                {getConfigSummary(tpl.config)}
              </div>
              {tpl.department_name && (
                <div className="mt-2">
                  <span className="text-xs px-2 py-1 rounded" style={{ background: 'var(--td-bg-color-component)', color: 'var(--td-text-color-secondary)' }}>
                    {tpl.department_name}
                  </span>
                </div>
              )}
              <div className="mt-2 text-xs" style={{ color: 'var(--td-text-color-placeholder)' }}>
                创建者: {tpl.creator_name || '未知'} · {tpl.created_at?.slice(0, 10)}
              </div>
            </Card>
          </Col>
        ))}
        {templates.length === 0 && (
          <div className="w-full text-center py-8" style={{ color: 'var(--td-text-color-placeholder)' }}>
            暂无模板，可点击"创建模板"或"导入Excel"添加
          </div>
        )}
      </Row>

      <Modal
        title={editTemplate ? '编辑模板' : '创建模板'}
        visible={dialogVisible}
        onCancel={() => setDialogVisible(false)}
        onOk={handleSubmit}
        style={{ width: 600 }}
      >
        <Form form={form}>
          <Form.Item label="模板名称" field="name"><Input placeholder="如: 周一至周五常规排班" value={formData.name} onChange={(v: any) => setFormData(prev => ({ ...prev, name: v }))} /></Form.Item>
          <Form.Item label="描述" field="description"><Input.TextArea placeholder="模板说明" value={formData.description} onChange={(v: any) => setFormData(prev => ({ ...prev, description: v }))} /></Form.Item>
          <Form.Item label="部门" field="department_id">
            <Select options={departments.map(d => ({ label: d.name, value: d.id }))} allowClear placeholder="全部部门" value={formData.department_id} onChange={(v: any) => setFormData(prev => ({ ...prev, department_id: v }))} />
          </Form.Item>
          <Form.Item label="排班配置" field="config">
            <Input.TextArea
              placeholder='JSON格式，如: {"entries":[{"user_id":"","date":"","shift_id":""}]}'
              rows={6}
              value={formData.config}
              onChange={(v: any) => setFormData(prev => ({ ...prev, config: v }))}
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
