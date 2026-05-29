import React, { useState, useEffect } from 'react';
import { Card, Table, Select, Space, Tabs, Tag, Progress, DatePicker, Button, Message, Grid } from '@arco-design/web-react';
import { IconDownload } from '@arco-design/web-react/icon';
import { reportApi, departmentApi, exportApi } from '../api';


const { Row, Col } = Grid;

export default function ReportPage() {
  const [activeTab, setActiveTab] = useState('hours');
  const [year, setYear] = useState(new Date().getFullYear());
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [departmentId, setDepartmentId] = useState('');
  const [departments, setDepartments] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [hoursData, setHoursData] = useState<any[]>([]);
  const [deptLoadData, setDeptLoadData] = useState<any[]>([]);
  const [leaveTrendData, setLeaveTrendData] = useState<any[]>([]);
  const [coverageData, setCoverageData] = useState<any[]>([]);
  const [overview, setOverview] = useState<any>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    departmentApi.list().then(res => { if (res.code === 0) setDepartments(res.data || []); });
  }, []);

  useEffect(() => {
    fetchData();
  }, [activeTab, year, month, departmentId]);

  const handleExport = async () => {
    setExporting(true);
    try {
      const params: Record<string, string> = { type: activeTab, year: String(year), month: String(month) };
      if (departmentId) params.department_id = departmentId;
      await exportApi.downloadBlob(reportApi.exportExcel(params), `报表_${activeTab}.xlsx`);
      Message.success('导出成功');
    } catch (e: any) {
      Message.error('导出失败: ' + (e.message || '网络异常'));
    }
    setExporting(false);
  };

  const fetchData = async () => {
    setLoading(true);
    const params: Record<string, string> = { year: String(year), month: String(month) };
    if (departmentId) params.department_id = departmentId;

    try {
      if (activeTab === 'hours') {
        const res = await reportApi.monthlyHours(params);
        if (res.code === 0) setHoursData(res.data?.list || []);
      } else if (activeTab === 'dept-load') {
        const res = await reportApi.departmentLoad(params);
        if (res.code === 0) setDeptLoadData(res.data?.list || []);
      } else if (activeTab === 'leave-trend') {
        const res = await reportApi.leaveTrend({ year: String(year), ...(departmentId ? { department_id: departmentId } : {}) });
        if (res.code === 0) setLeaveTrendData(res.data?.list || []);
      } else if (activeTab === 'coverage') {
        const res = await reportApi.coverage(params);
        if (res.code === 0) setCoverageData(res.data?.list || []);
      } else if (activeTab === 'overview') {
        const res = await reportApi.overview(params);
        if (res.code === 0) setOverview(res.data);
      }
    } catch (e) {}
    setLoading(false);
  };

  const hoursColumns = [
    { colKey: 'user_name', title: '员工', width: 120 },
    { colKey: 'department_name', title: '部门', width: 120 },
    { colKey: 'total_shifts', title: '总班次', width: 80 },
    { colKey: 'total_hours', title: '总工时(h)', width: 100 },
    { colKey: 'night_shifts', title: '夜班次数', width: 90 },
    { colKey: 'weekend_shifts', title: '周末班次', width: 90 },
  ];

  const deptLoadColumns = [
    { colKey: 'department_name', title: '部门', width: 150 },
    { colKey: 'employee_count', title: '员工数', width: 80 },
    { colKey: 'scheduled_count', title: '已排班次', width: 100 },
    { colKey: 'expected_count', title: '应排班次', width: 100 },
    {
      colKey: 'coverage_rate', title: '覆盖率', width: 150,
      render: (_v: any, row: any) => (
        <Progress percent={row.coverage_rate} status={row.coverage_rate >= 80 ? 'success' : row.coverage_rate >= 50 ? 'warning' : 'error'} size="small" />
      ),
    },
  ];

  const leaveTrendColumns = [
    { colKey: 'month', title: '月份', width: 80, render: (_v: any, row: any) => `${row.month}月` },
    { colKey: 'annual', title: '年假', width: 80 },
    { colKey: 'sick', title: '病假', width: 80 },
    { colKey: 'personal', title: '事假', width: 80 },
    { colKey: 'other', title: '其他', width: 80 },
    { colKey: 'total', title: '合计', width: 80 },
  ];

  const coverageColumns = [
    { colKey: 'user_name', title: '员工', width: 120 },
    { colKey: 'department_name', title: '部门', width: 120 },
    { colKey: 'scheduled_days', title: '已排天数', width: 100 },
    { colKey: 'expected_days', title: '应排天数', width: 100 },
    {
      colKey: 'coverage_rate', title: '覆盖率', width: 150,
      render: (_v: any, row: any) => (
        <Progress percent={row.coverage_rate} status={row.coverage_rate >= 80 ? 'success' : row.coverage_rate >= 50 ? 'warning' : 'error'} size="small" />
      ),
    },
  ];

  const yearOptions = Array.from({ length: 5 }, (_, i) => {
    const v = new Date().getFullYear() - 2 + i;
    return { value: v, label: `${v}年` };
  });

  const monthOptions = Array.from({ length: 12 }, (_, i) => ({
    value: i + 1, label: `${i + 1}月`,
  }));

  return (
    <div>

      <Card title="报表中心" bordered={false}
        actions={[<Button type="outline" icon={<IconDownload />} loading={exporting} onClick={handleExport}>导出当前报表</Button>]}
      >
        <div id="onboarding-report-filters"><Space style={{ marginBottom: 16, flexWrap: 'wrap' }}>
          <Select value={year} onChange={(v) => setYear(v as number)} options={yearOptions} style={{ width: 100 }} />
          {activeTab !== 'leave-trend' && (
            <Select value={month} onChange={(v) => setMonth(v as number)} options={monthOptions} style={{ width: 90 }} />
          )}
          <Select
            value={departmentId}
            onChange={(v) => setDepartmentId(v as string)}
            options={[{ value: '', label: '全部部门' }, ...departments.map(d => ({ value: d.id, label: d.name }))]}
            style={{ width: 150 }}
            allowClear
          />
        </Space></div>

        <span id="onboarding-report-tabs"><Tabs activeTab={activeTab} onChange={(v) => setActiveTab(v as string)}>
          <Tabs.TabPane key="overview" title="综合概览" />
          <Tabs.TabPane key="hours" title="工时统计" />
          <Tabs.TabPane key="dept-load" title="部门负荷" />
          <Tabs.TabPane key="leave-trend" title="请假趋势" />
          <Tabs.TabPane key="coverage" title="排班覆盖率" />
        </Tabs></span>

        <div style={{ marginTop: 16 }}>
          {activeTab === 'overview' && overview && (
            <Row gutter={[16, 16]}>
              <Col span={4}>
                <Card bordered>
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: 28, fontWeight: 'bold', color: 'var(--td-brand-color)' }}>{overview.totalEmployees}</div>
                    <div style={{ color: 'var(--td-text-color-secondary)', marginTop: 4 }}>在职员工</div>
                  </div>
                </Card>
              </Col>
              <Col span={4}>
                <Card bordered>
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: 28, fontWeight: 'bold', color: 'var(--td-success-color)' }}>{overview.totalSchedules}</div>
                    <div style={{ color: 'var(--td-text-color-secondary)', marginTop: 4 }}>总排班数</div>
                  </div>
                </Card>
              </Col>
              <Col span={4}>
                <Card bordered>
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: 28, fontWeight: 'bold', color: 'var(--td-brand-color)' }}>{overview.publishedSchedules}</div>
                    <div style={{ color: 'var(--td-text-color-secondary)', marginTop: 4 }}>已发布</div>
                  </div>
                </Card>
              </Col>
              <Col span={4}>
                <Card bordered>
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: 28, fontWeight: 'bold', color: 'var(--td-warning-color)' }}>{overview.nightShifts}</div>
                    <div style={{ color: 'var(--td-text-color-secondary)', marginTop: 4 }}>夜班次数</div>
                  </div>
                </Card>
              </Col>
              <Col span={4}>
                <Card bordered>
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: 28, fontWeight: 'bold', color: 'var(--td-error-color)' }}>{overview.leaveCount}</div>
                    <div style={{ color: 'var(--td-text-color-secondary)', marginTop: 4 }}>请假次数</div>
                  </div>
                </Card>
              </Col>
              <Col span={4}>
                <Card bordered>
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: 28, fontWeight: 'bold', color: 'var(--td-success-color)' }}>{overview.swapCount}</div>
                    <div style={{ color: 'var(--td-text-color-secondary)', marginTop: 4 }}>换班次数</div>
                  </div>
                </Card>
              </Col>
            </Row>
          )}
          {activeTab === 'hours' && <Table data={hoursData} columns={hoursColumns} rowKey="user_id" loading={loading} size="small" border />}
          {activeTab === 'dept-load' && <Table data={deptLoadData} columns={deptLoadColumns} rowKey="department_id" loading={loading} size="small" border />}
          {activeTab === 'leave-trend' && <Table data={leaveTrendData} columns={leaveTrendColumns} rowKey="month" loading={loading} size="small" border />}
          {activeTab === 'coverage' && <Table data={coverageData} columns={coverageColumns} rowKey="user_id" loading={loading} size="small" border />}
        </div>
      </Card>
    </div>
  );
}
