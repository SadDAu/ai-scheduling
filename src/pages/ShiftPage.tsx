import React, { useEffect, useState, useMemo, useRef } from 'react';
import { Card, Button, Form, Input, Select, Switch, Tag, Message, Space, Modal } from '@arco-design/web-react';
import { IconPlus, IconMoon, IconDownload, IconUpload, IconFile } from '@arco-design/web-react/icon';
import { shiftApi, departmentApi, exportApi } from '../api';

import type { Shift, Department } from '../types';
import { SNOWADMIN_THEME } from '../types';

export default function ShiftPage() {
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [dialogVisible, setDialogVisible] = useState(false);
  const [editShift, setEditShift] = useState<Shift | null>(null);
  const [form] = Form.useForm();
  const [formData, setFormData] = useState<Record<string, any>>({});
  const [filterDept, setFilterDept] = useState<string>('');
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadShifts();
    departmentApi.list().then(res => { if (res.code === 0) setDepartments(res.data || []); });
  }, []);

  const loadShifts = async () => {
    const res = await shiftApi.list();
    if (res.code === 0) setShifts(res.data || []);
  };

  // 按部门分组
  const groupedShifts = useMemo(() => {
    const deptMap = new Map(departments.map(d => [d.id, d.name]));
    const groups: { deptId: string; deptName: string; shifts: Shift[] }[] = [];
    const grouped = new Map<string, Shift[]>();

    const filtered = filterDept ? shifts.filter(s => (s as any).department_id === filterDept) : shifts;

    for (const shift of filtered) {
      const deptId = (shift as any).department_id || '__none__';
      if (!grouped.has(deptId)) grouped.set(deptId, []);
      grouped.get(deptId)!.push(shift);
    }

    // 先显示有部门的，再显示无部门的
    for (const [deptId, deptShifts] of grouped) {
      if (deptId !== '__none__') {
        groups.push({ deptId, deptName: deptMap.get(deptId) || '未知部门', shifts: deptShifts });
      }
    }
    if (grouped.has('__none__')) {
      groups.push({ deptId: '__none__', deptName: '通用班次（未指定部门）', shifts: grouped.get('__none__')! });
    }

    return groups;
  }, [shifts, departments, filterDept]);

  const handleSubmit = async () => {
    const values = { ...formData };
    if (!values.name?.trim()) { Message.warning('请输入班次名称'); return; }
    const data = {
      ...values,
      start_time: Array.isArray(values.start_time) ? values.start_time.join(':') : values.start_time,
      end_time: Array.isArray(values.end_time) ? values.end_time.join(':') : values.end_time,
    };
    if (editShift) {
      const res = await shiftApi.update(editShift.id, data);
      if (res.code === 0) { Message.success('更新成功'); setDialogVisible(false); loadShifts(); }
    } else {
      const res = await shiftApi.create(data);
      if (res.code === 0) { Message.success('创建成功'); setDialogVisible(false); loadShifts(); }
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      await exportApi.downloadBlob(shiftApi.exportExcel(), '班次列表.xlsx');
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
      const res = await shiftApi.importExcel(base64);
      if (res.code === 0) {
        Message.success(res.message || '导入成功');
        loadShifts();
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
    exportApi.downloadTemplate('shifts');
    Message.success('模板下载中...');
  };

  const handleDelete = (id: string) => {
    Modal.confirm({
      title: '确认删除',
      content: '确定要删除该班次吗？',
      onOk: async () => {
        const res = await shiftApi.delete(id);
        if (res.code === 0) { Message.success('删除成功'); loadShifts(); }
        else Message.error(res.message || '删除失败');
      },
    });
  };

  const renderShiftCard = (shift: Shift, idx: number) => (
    <div key={shift.id} className="shift-card-wrapper" style={{ flex: '0 0 auto', width: 240 }}>
      <Card
        bordered
        className="hover:shadow-md transition-shadow card-animate"
        style={{ borderLeft: `4px solid ${shift.color}`, animationDelay: `${idx * 60 + 100}ms` }}
        actions={[
          <Space key="actions">
            <Button type="text" size="small" onClick={() => {
              setEditShift(shift);
              const editData = {
                name: shift.name,
                start_time: shift.start_time,
                end_time: shift.end_time,
                color: shift.color,
                is_night_shift: !!shift.is_night_shift,
                department_id: (shift as any).department_id || undefined,
              };
              form.setFieldsValue(editData);
              setFormData(editData);
              setDialogVisible(true);
            }}>编辑</Button>
            <Button type="text" size="small" status="danger" onClick={() => handleDelete(shift.id)}>删除</Button>
          </Space>
        ]}
      >
        <div className="flex items-center gap-2 mb-2">
          <div className="w-4 h-4 rounded" style={{ background: shift.color }} />
          <span className="font-bold text-lg">{shift.name}</span>
          {shift.is_night_shift && <Tag size="small" icon={<IconMoon />}>夜班</Tag>}
        </div>
        <div className="text-sm" style={{ color: 'var(--td-text-color-secondary)' }}>
          {shift.start_time} - {shift.end_time}
        </div>
      </Card>
    </div>
  );

  return (
    <div className="space-y-4">

      <div className="page-header-animate" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
        <h2 className="text-xl font-bold">班次管理</h2>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <Select
            placeholder="按部门筛选"
            value={filterDept}
            onChange={(v) => setFilterDept(v as string || '')}
            options={[
              { label: '全部部门', value: '' },
              ...departments.map(d => ({ label: d.name, value: d.id }))
            ]}
            style={{ width: 160 }}
          />
          <Button type="primary" icon={<IconPlus />} onClick={() => { setEditShift(null); form.resetFields(); setFormData({}); setDialogVisible(true); }}>添加班次</Button>
          <Button type="outline" icon={<IconDownload />} loading={exporting} onClick={handleExport}>导出Excel</Button>
          <Button type="outline" icon={<IconFile />} title="下载空白模板，填入数据后导入" onClick={handleDownloadTemplate}>下载模板</Button>
          <Button type="outline" icon={<IconUpload />} loading={importing} onClick={handleImportClick}>导入Excel</Button>
        </div>
      </div>

      {groupedShifts.length === 0 && (
        <div className="w-full text-center py-8" style={{ color: 'var(--td-text-color-placeholder)' }}>暂无班次数据</div>
      )}

      {groupedShifts.map((group, groupIdx) => {
        // 为每个部门分配不同的主题色
        const deptColors = [SNOWADMIN_THEME.primary, SNOWADMIN_THEME.success, SNOWADMIN_THEME.warning, SNOWADMIN_THEME.error, SNOWADMIN_THEME.info, '#0594FA', '#ED7B2F', '#029CD4'];
        const themeColor = group.deptId === '__none__' ? SNOWADMIN_THEME.textPlaceholder : deptColors[groupIdx % deptColors.length];

        return (
          <div key={group.deptId} className="card-animate" style={{
            background: 'var(--td-bg-color-container)',
            borderRadius: 8,
            padding: '16px 20px',
            border: `1px solid var(--td-component-stroke)`,
            borderTop: `3px solid ${themeColor}`,
            marginBottom: 4,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px' }}>
              <div style={{
                width: 32,
                height: 32,
                borderRadius: '50%',
                background: themeColor,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
                fontSize: 14,
                fontWeight: 600,
              }}>
                {group.deptName.charAt(0)}
              </div>
              <span className="font-bold" style={{ fontSize: 16 }}>{group.deptName}</span>
              <Tag size="small" color="arcoblue">{group.shifts.length} 个班次</Tag>
              {group.shifts.some(s => s.is_night_shift) && (
                <Tag size="small" icon={<IconMoon />}>含夜班</Tag>
              )}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
              {group.shifts.map((shift, idx) => renderShiftCard(shift, idx))}
            </div>
          </div>
        );
      })}

      <Modal
        title={editShift ? '编辑班次' : '添加班次'}
        visible={dialogVisible}
        onCancel={() => setDialogVisible(false)}
        onOk={handleSubmit}
      >
        <Form form={form}>
          <Form.Item label="班次名称" field="name"><Input placeholder="如: 早班" value={formData.name} onChange={(v: any) => setFormData(prev => ({ ...prev, name: v }))} /></Form.Item>
          <Form.Item label="开始时间" field="start_time">
            <input type="time" style={{ width: '100%', padding: '8px 12px', border: '1px solid var(--td-component-stroke)', borderRadius: 6, fontSize: 14, background: 'var(--td-bg-color-container)' }} value={formData.start_time || ''} onChange={(e) => setFormData(prev => ({ ...prev, start_time: e.target.value }))} />
          </Form.Item>
          <Form.Item label="结束时间" field="end_time">
            <input type="time" style={{ width: '100%', padding: '8px 12px', border: '1px solid var(--td-component-stroke)', borderRadius: 6, fontSize: 14, background: 'var(--td-bg-color-container)' }} value={formData.end_time || ''} onChange={(e) => setFormData(prev => ({ ...prev, end_time: e.target.value }))} />
          </Form.Item>
          <Form.Item label="颜色" field="color">
            <input type="color" style={{ width: 60, height: 36, border: '1px solid var(--td-component-stroke)', borderRadius: 6, cursor: 'pointer' }} value={formData.color || '#0052D9'} onChange={(e) => setFormData(prev => ({ ...prev, color: e.target.value }))} />
          </Form.Item>
          <Form.Item label="夜班" field="is_night_shift"><Switch checked={formData.is_night_shift} onChange={(v: any) => setFormData(prev => ({ ...prev, is_night_shift: v }))} /></Form.Item>
          <Form.Item label="部门" field="department_id">
            <Select options={departments.map(d => ({ label: d.name, value: d.id }))} allowClear placeholder="通用（不限部门）" value={formData.department_id} onChange={(v: any) => setFormData(prev => ({ ...prev, department_id: v }))} />
          </Form.Item>
        </Form>
      </Modal>

      <input ref={fileInputRef} type="file" accept=".xlsx,.xls" style={{ display: 'none' }} onChange={handleFileChange} />
    </div>
  );
}
