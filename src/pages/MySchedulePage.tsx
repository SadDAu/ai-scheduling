import React, { useState, useEffect } from 'react';
import { Card, Tabs, Tag, Button, Switch, InputNumber, Message, Input } from '@arco-design/web-react';
import { IconLeft, IconRight } from '@arco-design/web-react/icon';
import { scheduleApi, leaveBalanceApi, employeeApi } from '../api';
import { useAuth } from '../contexts/AuthContext';
import type { Schedule } from '../types';
import { SNOWADMIN_THEME } from '../types';


const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

export default function MySchedulePage() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('schedule');
  const [currentDate, setCurrentDate] = useState(new Date());
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [loading, setLoading] = useState(false);
  const [balances, setBalances] = useState<any[]>([]);
  const [preferences, setPreferences] = useState<any>({});
  const [prefLoading, setPrefLoading] = useState(false);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  useEffect(() => {
    if (activeTab === 'schedule') loadSchedules();
    if (activeTab === 'attendance') loadBalances();
    if (activeTab === 'preferences') loadPreferences();
  }, [activeTab, currentDate]);

  const loadSchedules = async () => {
    if (!user) return;
    setLoading(true);
    const startDate = `${year}-${String(month + 1).padStart(2, '0')}-01`;
    const endDate = `${year}-${String(month + 1).padStart(2, '0')}-${new Date(year, month + 1, 0).getDate()}`;
    const res = await scheduleApi.calendar({ user_id: user.id, start_date: startDate, end_date: endDate, pageSize: '500' });
    if (res.code === 0) setSchedules(res.data || []);
    setLoading(false);
  };

  const loadBalances = async () => {
    if (!user) return;
    const res = await leaveBalanceApi.summary(user.id, year);
    if (res.code === 0) setBalances(res.data || []);
  };

  const loadPreferences = async () => {
    const res = await employeeApi.getPreferences();
    if (res.code === 0) setPreferences(res.data || {});
  };

  const savePreferences = async () => {
    setPrefLoading(true);
    const res = await employeeApi.savePreferences(preferences);
    if (res.code === 0) {
      Message.success('偏好已保存');
    } else {
      Message.error(res.message || '保存失败');
    }
    setPrefLoading(false);
  };

  const prevMonth = () => setCurrentDate(new Date(year, month - 1, 1));
  const nextMonth = () => setCurrentDate(new Date(year, month + 1, 1));

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDayOfWeek = new Date(year, month, 1).getDay();
  const calendarCells: (number | null)[] = [];
  for (let i = 0; i < firstDayOfWeek; i++) calendarCells.push(null);
  for (let i = 1; i <= daysInMonth; i++) calendarCells.push(i);

  const getScheduleForDay = (day: number) => {
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return schedules.filter(s => s.date === dateStr);
  };

  const isToday = (day: number) => {
    const now = new Date();
    return day === now.getDate() && month === now.getMonth() && year === now.getFullYear();
  };

  const leaveTypeMap: Record<string, string> = { annual: '年假', sick: '病假', personal: '事假', other: '其他' };
  const totalShifts = schedules.length;
  const nightShifts = schedules.filter(s => s.is_night_shift === 1).length;
  const weekendShifts = schedules.filter(s => { const d = new Date(s.date).getDay(); return d === 0 || d === 6; }).length;

  return (
    <div>

      <Card title="我的工作台" bordered={false}>
        <Tabs activeTab={activeTab} onChange={(v) => setActiveTab(v as string)}>
          <Tabs.TabPane key="schedule" title="我的排班" />
          <Tabs.TabPane key="attendance" title="我的考勤" />
          <Tabs.TabPane key="preferences" title="偏好设置" />
        </Tabs>

        <div style={{ marginTop: 16 }}>
          {/* 我的排班 Tab */}
          {activeTab === 'schedule' && (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', marginBottom: 16 }}>
                <Button shape="square" icon={<IconLeft />} onClick={prevMonth} />
                <span style={{ fontSize: 16, fontWeight: 'bold', minWidth: 100, textAlign: 'center' }}>{year}年{month + 1}月</span>
                <Button shape="square" icon={<IconRight />} onClick={nextMonth} />
                <Button type="text" onClick={() => setCurrentDate(new Date())}>今天</Button>
              </div>
              <div style={{ display: 'flex', gap: 16, marginBottom: 16, flexWrap: 'wrap' }}>
                <Tag color="arcoblue" size="large">本月班次: {totalShifts}</Tag>
                <Tag size="large">夜班: {nightShifts}</Tag>
                <Tag size="large">周末班: {weekendShifts}</Tag>
                <Tag size="large">工时: {totalShifts * 8}h</Tag>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6 }}>
                {WEEKDAYS.map(d => (
                  <div key={d} style={{ textAlign: 'center', padding: '8px 0', fontWeight: 'bold', fontSize: 12, color: 'var(--td-text-color-secondary)' }}>周{d}</div>
                ))}
                {calendarCells.map((day, i) => {
                  const daySchedules = day ? getScheduleForDay(day) : [];
                  return (
                    <div key={i} style={{
                      minHeight: 70, padding: 4,
                      border: '1px solid var(--color-border-3)', borderRadius: 4,
                      background: day && isToday(day) ? 'var(--td-brand-color-light)' : 'var(--td-bg-color-container)',
                      opacity: day ? 1 : 0.3,
                    }}>
                      {day && (
                        <>
                          <div style={{ fontSize: 12, fontWeight: isToday(day) ? 'bold' : 'normal', color: isToday(day) ? 'var(--td-brand-color)' : undefined }}>{day}</div>
                          {daySchedules.length > 0 ? daySchedules.map(s => (
                            <div key={s.id} style={{
                              fontSize: 11, padding: '2px 4px', marginTop: 2, borderRadius: 3,
                              backgroundColor: s.shift_color || SNOWADMIN_THEME.primary, color: '#fff',
                              whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                            }} title={`${s.shift_name} (${s.start_time}-${s.end_time})`}>
                              {s.shift_name}
                            </div>
                          )) : (
                            <div style={{ fontSize: 11, color: 'var(--td-text-color-placeholder)', marginTop: 4 }}>休</div>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 我的考勤 Tab */}
          {activeTab === 'attendance' && (
            <div>
              <h3 style={{ marginBottom: 16 }}>{year}年假期余额</h3>
              {balances.length === 0 ? (
                <div style={{ color: 'var(--td-text-color-placeholder)', textAlign: 'center', padding: 40 }}>暂无假期余额数据，请联系管理员初始化</div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 16 }}>
                  {balances.map((b: any) => {
                    const remaining = b.total_days - b.used_days;
                    return (
                      <Card key={b.id} bordered style={{ textAlign: 'center' }}>
                        <div style={{ fontSize: 14, color: 'var(--td-text-color-secondary)', marginBottom: 8 }}>{leaveTypeMap[b.type] || b.type}</div>
                        <div style={{ fontSize: 28, fontWeight: 'bold', color: remaining <= 0 ? 'var(--td-error-color)' : 'var(--td-brand-color)' }}>{remaining}</div>
                        <div style={{ fontSize: 12, color: 'var(--td-text-color-placeholder)', marginTop: 4 }}>剩余 / 总额 {b.total_days} 天</div>
                        <div style={{ fontSize: 12, color: 'var(--td-text-color-placeholder)' }}>已用 {b.used_days} 天</div>
                      </Card>
                    );
                  })}
                </div>
              )}
              <h3 style={{ marginTop: 24, marginBottom: 16 }}>本月出勤概览</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 16 }}>
                <Card bordered style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 24, fontWeight: 'bold', color: 'var(--td-brand-color)' }}>{totalShifts}</div>
                  <div style={{ fontSize: 12, color: 'var(--td-text-color-secondary)' }}>出勤天数</div>
                </Card>
                <Card bordered style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 24, fontWeight: 'bold', color: 'var(--td-warning-color)' }}>{nightShifts}</div>
                  <div style={{ fontSize: 12, color: 'var(--td-text-color-secondary)' }}>夜班次数</div>
                </Card>
                <Card bordered style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 24, fontWeight: 'bold', color: 'var(--td-success-color)' }}>{weekendShifts}</div>
                  <div style={{ fontSize: 12, color: 'var(--td-text-color-secondary)' }}>周末班次</div>
                </Card>
                <Card bordered style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 24, fontWeight: 'bold' }}>{totalShifts * 8}</div>
                  <div style={{ fontSize: 12, color: 'var(--td-text-color-secondary)' }}>总工时(h)</div>
                </Card>
              </div>
            </div>
          )}

          {/* 偏好设置 Tab */}
          {activeTab === 'preferences' && (
            <div style={{ maxWidth: 500 }}>
              <div style={{ marginBottom: 20 }}>
                <label style={{ display: 'block', marginBottom: 8, fontWeight: 500 }}>不希望排夜班</label>
                <Switch checked={!!preferences.prefer_no_night} onChange={(v) => setPreferences({ ...preferences, prefer_no_night: v })} />
                <div style={{ fontSize: 12, color: 'var(--td-text-color-placeholder)', marginTop: 4 }}>开启后，AI排班会尽量避免为您安排夜班</div>
              </div>
              <div style={{ marginBottom: 20 }}>
                <label style={{ display: 'block', marginBottom: 8, fontWeight: 500 }}>偏好休息日（如：周六,周日）</label>
                <Input.TextArea 
                  value={preferences.prefer_rest_days || ''}
                  onChange={(v) => setPreferences({ ...preferences, prefer_rest_days: v })}
                  placeholder="输入偏好的休息日，如：周六,周日"
                  autoSize={{ minRows: 2 }}
                />
              </div>
              <div style={{ marginBottom: 20 }}>
                <label style={{ display: 'block', marginBottom: 8, fontWeight: 500 }}>最大连续工作天数</label>
                <InputNumber
                  value={preferences.max_consecutive_days || 6}
                  onChange={(v) => setPreferences({ ...preferences, max_consecutive_days: v })}
                  min={1} max={14}
                />
              </div>
              <div style={{ marginBottom: 20 }}>
                <label style={{ display: 'block', marginBottom: 8, fontWeight: 500 }}>其他备注</label>
                <Input.TextArea
                  value={preferences.notes || ''}
                  onChange={(v) => setPreferences({ ...preferences, notes: v })}
                  placeholder="其他排班偏好说明"
                  autoSize={{ minRows: 3 }}
                />
              </div>
              <Button type="primary" onClick={savePreferences} loading={prefLoading}>保存偏好</Button>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
