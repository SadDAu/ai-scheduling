import { useState, useEffect, useRef } from 'react';
import { Card, Table, Button, Select, Tag, Message, Space, DatePicker, Form, InputNumber, Pagination, Modal, Input } from '@arco-design/web-react';
import { IconPlus, IconDownload, IconRefresh, IconDriveFile, IconUser, IconFilter, IconDelete, IconUpload, IconFile } from '@arco-design/web-react/icon';
import { workloadApi, userApi, departmentApi, exportApi } from '../api';
import { SNOWADMIN_THEME } from '../types';
import type { WorkloadRecord as WorkloadRecordType, BusySlot } from '../types';


const busyLevelOptions = [
  { value: 'high', label: '繁忙' },
  { value: 'medium', label: '中等' },
  { value: 'low', label: '轻松' },
];

interface WorkloadRecord {
  id: string;
  user_id: string;
  user_name: string;
  department_name: string;
  date: string;
  case_count: number;
  busy_level: string;
  busy_slots: BusySlot[];
  notes: string;
}

export default function WorkloadPage() {
  const [allData, setAllData] = useState<WorkloadRecordType[]>([]);
  const [loading, setLoading] = useState(false);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [departments, setDepartments] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [departmentId, setDepartmentId] = useState('');
  const [userId, setUserId] = useState('');
  const [dateRange, setDateRange] = useState<string[]>([]);
  const [dialogVisible, setDialogVisible] = useState(false);
  const [editRecord, setEditRecord] = useState<WorkloadRecordType | null>(null);
  const [formData, setFormData] = useState<Record<string, any>>({});
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    userApi.list({ pageSize: '999' }).then(res => {
      if (res.code === 0) setUsers((res.data as any)?.list || []);
    });
    departmentApi.list().then(res => {
      if (res.code === 0) setDepartments(res.data || []);
    });
  }, []);

  useEffect(() => { fetchData(); }, [departmentId, userId, dateRange]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const params: Record<string, string> = {};
      if (departmentId) params.department_id = departmentId;
      if (userId) params.user_id = userId;
      if (dateRange.length === 2) {
        params.start_date = dateRange[0];
        params.end_date = dateRange[1];
      }
      const res = await workloadApi.getWorkloadData(params);
      if (res.code === 0) {
        const raw = res.data || [];
        const data = (Array.isArray(raw) ? raw : []).map((r: any) => ({
          ...r,
          busy_slots: typeof r.busy_slots === 'string' ? safeParseBusySlots(r.busy_slots) : (r.busy_slots || []),
        }));
        setAllData(data);
        setTotal(data.length);
      }
    } catch (e) {
      setAllData([]);
      setTotal(0);
    }
    setLoading(false);
  };

  // 前端分页
  const paginatedData = allData.slice((page - 1) * pageSize, page * pageSize);

  const handleSave = async () => {
    if (!formData.user_id || !formData.date) {
      Message.warning('请填写必要信息');
      return;
    }
    try {
      // 自动获取用户的部门ID
      const selectedUser = users.find(u => u.id === formData.user_id);
      const data: any = {
        user_id: formData.user_id,
        date: formData.date,
        case_count: formData.case_count || 0,
        busy_level: formData.busy_level || 'medium',
        busy_slots: formData.busy_slots || [],
        notes: formData.notes || '',
        department_id: selectedUser?.department_id || '',
      };
      if (editRecord) {
        const res = await workloadApi.updateWorkloadRecord(editRecord.id as string, data);
        if (res.code === 0) {
          Message.success('操作成功');
          setDialogVisible(false);
          fetchData();
        } else {
          Message.error(res.message || '操作失败');
        }
      } else {
        const res = await workloadApi.createWorkloadRecord(data);
        if (res.code === 0) {
          Message.success('操作成功');
          setDialogVisible(false);
          fetchData();
        } else {
          Message.error(res.message || '操作失败');
        }
      }
    } catch (e: any) {
      Message.error('操作失败: ' + (e.message || '网络错误'));
    }
  };

  const handleDelete = (id: string) => {
    Modal.confirm({
      title: '确认删除',
      content: '确定要删除该条工作量记录吗？',
      onOk: async () => {
        try {
          const res = await workloadApi.deleteWorkloadRecord(id);
          if (res.code === 0) {
            Message.success('删除成功');
            fetchData();
          } else {
            Message.error(res.message || '删除失败');
          }
        } catch (e: any) {
          Message.error('删除失败: ' + (e.message || '网络错误'));
        }
      },
    });
  };

  const handleExport = async () => {
    try {
      await exportApi.downloadBlob(workloadApi.exportWorkloadToExcel(), '工作量数据.xlsx');
      Message.success('导出成功');
    } catch (e: any) {
      Message.error('导出失败: ' + (e.message || '网络异常'));
    }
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
      const res = await workloadApi.importWorkloadFromExcel({ fileData: base64 });
      if (res.code === 0) {
        Message.success(res.message || '导入成功');
        fetchData();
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
    exportApi.downloadTemplate('workload');
    Message.success('模板下载中...');
  };

  const getBusyLevelTheme = (level: string) => {
    const opt = busyLevelOptions.find(o => o.value === level);
    return 'default';
  };

  const getBusyLevelLabel = (level: string) => {
    const opt = busyLevelOptions.find(o => o.value === level);
    return opt?.label || level;
  };

  const safeParseBusySlots = (raw: string): BusySlot[] => {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const getBusySlotsDisplay = (slots: BusySlot[] | string) => {
    const arr = typeof slots === 'string' ? safeParseBusySlots(slots) : slots;
    if (!arr || !Array.isArray(arr) || arr.length === 0) return '无';
    return arr.map(s => `${s.start_time}-${s.end_time}(${getBusyLevelLabel(s.level)})`).join(', ');
  };

  // 统计
  const totalCases = allData.reduce((sum, r) => sum + (r.case_count || 0), 0);
  const uniqueUsers = new Set(allData.map(r => r.user_id)).size;
  const avgCases = allData.length > 0 ? (totalCases / allData.length).toFixed(1) : '0';

  const columns = [
    { colKey: 'user_name', title: '员工', width: 100 },
    { colKey: 'department_name', title: '部门', width: 120 },
    { colKey: 'date', title: '日期', width: 110 },
    { colKey: 'case_count', title: 'Case数量', width: 100 },
    {
      colKey: 'busy_level', title: '繁忙程度', width: 100,
      render: (_v: any, row: any) => <Tag>{getBusyLevelLabel(row.busy_level)}</Tag>,
    },
    { colKey: 'busy_slots', title: '繁忙时段', ellipsis: true, render: (_v: any, row: any) => getBusySlotsDisplay(row.busy_slots) },
    { colKey: 'notes', title: '备注', ellipsis: true },
    {
      colKey: 'op', title: '操作', width: 150,
      render: (_v: any, row: any) => (
        <Space>
          <Button type="text" size="small" onClick={() => {
            setEditRecord(row);
            setFormData({ ...row });
            setDialogVisible(true);
          }}>编辑</Button>
          <Button type="text" size="small" status="danger" icon={<IconDelete />} onClick={() => handleDelete(row.id)}>删除</Button>
        </Space>
      ),
    },
  ];

  return (
    <div className="space-y-4">

      <div className="page-header-animate" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div>
          <h2 className="text-xl font-bold">工作量数据管理</h2>
          <p style={{ color: SNOWADMIN_THEME.textSecondary, fontSize: 13, margin: 0 }}>记录和管理员工每日工作量，用于排班参考和趋势分析</p>
        </div>
      </div>

      {/* 统计卡片 */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12 }}>
        <Card bordered className="card-animate" style={{ boxShadow: SNOWADMIN_THEME.cardShadow, border: `1px solid ${SNOWADMIN_THEME.border}` }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <div style={{ color: SNOWADMIN_THEME.textSecondary, fontSize: 13 }}>总记录数</div>
              <div style={{ fontSize: 28, fontWeight: 'bold', color: SNOWADMIN_THEME.textPrimary }}>{allData.length}</div>
            </div>
            <IconDriveFile style={{ color: SNOWADMIN_THEME.textSecondary }} />
          </div>
        </Card>
        <Card bordered className="card-animate" style={{ boxShadow: SNOWADMIN_THEME.cardShadow, border: `1px solid ${SNOWADMIN_THEME.border}`, animationDelay: '0.1s' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <div style={{ color: SNOWADMIN_THEME.textSecondary, fontSize: 13 }}>总Case量</div>
              <div style={{ fontSize: 28, fontWeight: 'bold', color: SNOWADMIN_THEME.primary }}>{totalCases}</div>
            </div>
            <IconDriveFile style={{ color: SNOWADMIN_THEME.textSecondary }} />
          </div>
        </Card>
        <Card bordered className="card-animate" style={{ boxShadow: SNOWADMIN_THEME.cardShadow, border: `1px solid ${SNOWADMIN_THEME.border}`, animationDelay: '0.15s' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <div style={{ color: SNOWADMIN_THEME.textSecondary, fontSize: 13 }}>涉及员工</div>
              <div style={{ fontSize: 28, fontWeight: 'bold', color: SNOWADMIN_THEME.success }}>{uniqueUsers}</div>
            </div>
            <IconUser style={{ color: SNOWADMIN_THEME.textSecondary }} />
          </div>
        </Card>
        <Card bordered className="card-animate" style={{ boxShadow: SNOWADMIN_THEME.cardShadow, border: `1px solid ${SNOWADMIN_THEME.border}`, animationDelay: '0.2s' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <div style={{ color: SNOWADMIN_THEME.textSecondary, fontSize: 13 }}>平均Case/记录</div>
              <div style={{ fontSize: 28, fontWeight: 'bold', color: SNOWADMIN_THEME.warning }}>{avgCases}</div>
            </div>
            <IconFilter style={{ color: SNOWADMIN_THEME.textSecondary }} />
          </div>
        </Card>
      </div>

      {/* 筛选和操作栏 */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <Select
          placeholder="全部部门"
          value={departmentId}
          onChange={(v) => { setDepartmentId((v as string) || ''); setPage(1); }}
          options={[{ value: '', label: '全部部门' }, ...departments.map(d => ({ label: d.name, value: d.id }))]}
          allowClear
          style={{ width: 150 }}
        />
        <Select
          placeholder="全部员工"
          value={userId}
          onChange={(v) => { setUserId((v as string) || ''); setPage(1); }}
          options={[{ value: '', label: '全部员工' }, ...users.filter(u => u.status !== 'inactive').map(u => ({ label: u.name, value: u.id }))]}
          allowClear
          showSearch
          style={{ width: 160 }}
        />
        <DatePicker
          placeholder="开始日期"
          value={dateRange[0] || ''}
          onChange={(v) => { setDateRange([v as string, dateRange[1] || '']); setPage(1); }}
          format="YYYY-MM-DD"
          style={{ width: 150 }}
        />
        <DatePicker
          placeholder="结束日期"
          value={dateRange[1] || ''}
          onChange={(v) => { setDateRange([dateRange[0] || '', v as string]); setPage(1); }}
          format="YYYY-MM-DD"
          style={{ width: 150 }}
        />
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <Button icon={<IconPlus />} type="primary" onClick={() => { setEditRecord(null); setFormData({}); setDialogVisible(true); }}>添加记录</Button>
          <Button icon={<IconDownload />} type="outline" onClick={handleExport}>导出Excel</Button>
          <Button icon={<IconFile />} type="outline" title="下载空白模板，填入数据后导入" onClick={handleDownloadTemplate}>下载模板</Button>
          <Button icon={<IconUpload />} type="outline" loading={importing} title="上传按模板填好的Excel文件" onClick={handleImportClick}>导入Excel</Button>
          <Button icon={<IconRefresh />} type="outline" onClick={fetchData}>刷新</Button>
        </div>
      </div>

      {/* 数据表格 */}
      <Card bordered className="card-animate" style={{ boxShadow: SNOWADMIN_THEME.cardShadow, border: `1px solid ${SNOWADMIN_THEME.border}` }}>
        <Table
          data={paginatedData}
          columns={columns}
          rowKey="id"
          loading={loading}
          size="small"
          border
          noDataElement={<div className="text-center py-4" style={{ color: SNOWADMIN_THEME.textPlaceholder }}>
            <div>暂无工作量数据</div>
            <div className="mt-2" style={{ fontSize: 12 }}>点击上方"下载模板" → 填入数据 → "导入Excel" 即可批量导入</div>
          </div>}
        />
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

      {/* 添加/编辑对话框 */}
      <Modal
        title={editRecord ? '编辑工作量记录' : '添加工作量记录'}
        visible={dialogVisible}
        onCancel={() => setDialogVisible(false)}
        onOk={handleSave}
        style={{ width: 520 }}
      >
        <Form>
          <Form.Item label="员工">
            <Select
              value={formData.user_id}
              onChange={(v) => setFormData(prev => ({ ...prev, user_id: v as string }))}
              options={users.filter(u => u.status !== 'inactive').map(u => ({ label: u.name, value: u.id }))}
              showSearch
              placeholder="选择员工"
            />
          </Form.Item>
          <Form.Item label="日期">
            <DatePicker
              value={formData.date}
              onChange={(v) => setFormData(prev => ({ ...prev, date: v as string }))}
              format="YYYY-MM-DD"
            />
          </Form.Item>
          <Form.Item label="Case数量">
            <InputNumber
              value={formData.case_count || 0}
              onChange={(v) => setFormData(prev => ({ ...prev, case_count: v as number }))}
              min={0}
              style={{ width: '100%' }}
            />
          </Form.Item>
          <Form.Item label="繁忙程度">
            <Select
              value={formData.busy_level || 'medium'}
              onChange={(v) => setFormData(prev => ({ ...prev, busy_level: v as string }))}
              options={busyLevelOptions.map(o => ({ label: o.label, value: o.value }))}
            />
          </Form.Item>
          <Form.Item label="备注">
            <Input.TextArea
              value={formData.notes || ''}
              onChange={(v) => setFormData(prev => ({ ...prev, notes: v }))}
              placeholder="额外说明（可选）"
              autoSize={{ minRows: 2, maxRows: 4 }}
            />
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
