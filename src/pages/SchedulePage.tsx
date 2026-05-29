import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Card, Button, Select, Form, Tag, Message, Radio, Spin, Modal, DatePicker, Input } from '@arco-design/web-react';
import { IconLeft, IconRight, IconPlus, IconSend, IconDownload, IconUpload, IconDelete, IconFile, IconClockCircle } from '@arco-design/web-react/icon';
import { scheduleApi, shiftApi, departmentApi, userApi, scheduleBatchApi, exportApi } from '../api';
import type { Schedule, Shift, Department, User } from '../types';
import { SNOWADMIN_THEME } from '../theme';


const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
const WEEKDAYS_SHORT = ['日', '一', '二', '三', '四', '五', '六'];

export default function SchedulePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [currentDate, setCurrentDate] = useState(new Date());
  const [viewMode, setViewMode] = useState<'calendar' | 'table'>('table');
  const [departmentId, setDepartmentId] = useState(searchParams.get('department_id') || '');
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [employees, setEmployees] = useState<User[]>([]);
  const [loading, setLoading] = useState(false);
  const [dialogVisible, setDialogVisible] = useState(false);
  const [selectedDate, setSelectedDate] = useState('');
  const [importing, setImporting] = useState(false);
  const [batchVisible, setBatchVisible] = useState(false);
  const [batchData, setBatchData] = useState<Record<string, any>>({});
  const [batchLoading, setBatchLoading] = useState(false);
  const [dragData, setDragData] = useState<{ scheduleId: string; fromUserId: string; fromDate: string; shiftId: string } | null>(null);
  const [dragOverCell, setDragOverCell] = useState('');
  const [form] = Form.useForm();
  const [formData, setFormData] = useState<Record<string, any>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);

  const flattenDepartments = (list: Department[]): Department[] => {
    return list.reduce<Department[]>((acc, dept) => {
      acc.push(dept);
      if (dept.children?.length) acc.push(...flattenDepartments(dept.children));
      return acc;
    }, []);
  };

  const allDepartments = React.useMemo(() => flattenDepartments(departments), [departments]);
  const selectedDepartment = React.useMemo(
    () => allDepartments.find(d => d.id === departmentId),
    [allDepartments, departmentId]
  );

  useEffect(() => {
    departmentApi.list().then(res => { if (res.code === 0) setDepartments(res.data || []); });
  }, []);

  useEffect(() => {
    if (departmentId) {
      userApi.list({ department_id: departmentId, pageSize: '100' }).then(res => {
        if (res.code === 0) setEmployees((res.data as any)?.list || []);
      });
      shiftApi.list({ department_id: departmentId }).then(res => {
        if (res.code === 0) setShifts(res.data || []);
      });
    } else {
      userApi.list({ pageSize: '500' }).then(res => {
        if (res.code === 0) setEmployees((res.data as any)?.list || []);
      });
      shiftApi.list().then(res => { if (res.code === 0) setShifts(res.data || []); });
    }
  }, [departmentId]);

  useEffect(() => {
    if (formData.shift_id && !shifts.some(s => s.id === formData.shift_id)) {
      setFormData(prev => ({ ...prev, shift_id: undefined }));
      form.setFieldsValue({ shift_id: undefined });
    }
  }, [shifts, formData.shift_id, form]);

  useEffect(() => {
    loadSchedules();
  }, [currentDate, departmentId]);

  const loadSchedules = async () => {
    setLoading(true);
    const { start, end } = getDateRange();
    const params: Record<string, string> = { start_date: start, end_date: end, pageSize: '500' };
    if (departmentId) params.department_id = departmentId;
    const res = await scheduleApi.calendar(params);
    if (res.code === 0) setSchedules(res.data || []);
    setLoading(false);
  };

  const getDateRange = () => {
    const y = currentDate.getFullYear();
    const m = currentDate.getMonth();
    return {
      start: `${y}-${String(m + 1).padStart(2, '0')}-01`,
      end: `${y}-${String(m + 1).padStart(2, '0')}-${new Date(y, m + 1, 0).getDate()}`,
    };
  };

  /** 本月天数列表 [1, 2, ..., 31] */
  const monthDays = useMemo(() => {
    const y = currentDate.getFullYear();
    const m = currentDate.getMonth();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    return Array.from({ length: daysInMonth }, (_, i) => i + 1);
  }, [currentDate]);

  /** 月历用的天数（含前面空位） */
  const calendarDays = useMemo(() => {
    const y = currentDate.getFullYear();
    const m = currentDate.getMonth();
    const firstDay = new Date(y, m, 1).getDay();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const days: (number | null)[] = [];
    for (let i = 0; i < firstDay; i++) days.push(null);
    for (let i = 1; i <= daysInMonth; i++) days.push(i);
    return days;
  }, [currentDate]);

  const getSchedulesForDate = (day: number) => {
    const y = currentDate.getFullYear();
    const m = currentDate.getMonth();
    const dateStr = `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return schedules.filter(s => s.date === dateStr);
  };

  const isToday = (day: number) => {
    const now = new Date();
    return day === now.getDate() && currentDate.getMonth() === now.getMonth() && currentDate.getFullYear() === now.getFullYear();
  };

  const handleAddSchedule = () => {
    const values = { ...formData };
    if (!values.user_id || !values.shift_id) {
      Message.warning('请选择员工和班次');
      return;
    }
    scheduleApi.create({
      user_id: values.user_id,
      date: selectedDate,
      shift_id: values.shift_id,
      department_id: departmentId || undefined,
      note: values.note,
    }).then(res => {
      if (res.code === 0) {
        Message.success('排班创建成功');
        setDialogVisible(false);
        form.resetFields();
        setFormData({});
        loadSchedules();
      } else {
        Message.error(res.message || '创建失败');
      }
    });
  };

  const handleDeleteSchedule = (id: string) => {
    const dialog = Modal.confirm({
      title: '确认删除',
      content: '确定要删除此排班吗？',
      onOk: () => {
        scheduleApi.delete(id).then(res => {
          if (res.code === 0) {
            Message.success('删除成功');
            loadSchedules();
          }
        });
        dialog.close();
      },
      onCancel: () => { dialog.close(); },
    });
  };

  // 拖拽排班到新位置
  const handleDrop = async (targetUserId: string, targetDate: string) => {
    if (!dragData) return;
    const { scheduleId, fromUserId, fromDate, shiftId } = dragData;
    if (fromUserId === targetUserId && fromDate === targetDate) return;
    try {
      const delRes = await scheduleApi.delete(scheduleId);
      if (delRes.code !== 0) { Message.error(delRes.message || '移动失败'); return; }
      const createRes = await scheduleApi.create({
        user_id: targetUserId,
        date: targetDate,
        shift_id: shiftId,
        department_id: departmentId || undefined,
      });
      if (createRes.code === 0) {
        Message.success('排班已移动');
        loadSchedules();
      } else {
        await scheduleApi.create({ user_id: fromUserId, date: fromDate, shift_id: shiftId, department_id: departmentId || undefined });
        Message.error(createRes.message || '移动失败，已恢复');
      }
    } catch (e: any) {
      Message.error('操作失败: ' + e.message);
    }
    setDragData(null);
  };

  const handlePublish = () => {
    const draftIds = schedules.filter(s => s.status === 'draft').map(s => s.id);
    if (draftIds.length === 0) {
      Message.info('没有待发布的排班');
      return;
    }
    const dialog = Modal.confirm({
      title: '发布排班',
      content: `确认发布 ${draftIds.length} 条排班？`,
      onOk: () => {
        scheduleApi.publish(draftIds).then(res => {
          if (res.code === 0) {
            Message.success('发布成功');
            loadSchedules();
          }
        });
        dialog.close();
      },
      onCancel: () => { dialog.close(); },
    });
  };

  const handleBatchSchedule = async () => {
    if (!batchData.user_ids?.length || !batchData.shift_id || !batchData.start_date || !batchData.end_date) {
      Message.warning('请填写完整的批量排班信息');
      return;
    }
    setBatchLoading(true);
    const res = await scheduleBatchApi.batch({
      user_ids: batchData.user_ids,
      shift_id: batchData.shift_id,
      start_date: batchData.start_date,
      end_date: batchData.end_date,
      department_id: departmentId || undefined,
      skip_weekends: batchData.skip_weekends,
      week_pattern: batchData.week_pattern,
    });
    setBatchLoading(false);
    if (res.code === 0) {
      Message.success(res.message || '批量排班完成');
      setBatchVisible(false);
      loadSchedules();
    } else {
      Message.error(res.message || '批量排班失败');
    }
  };

  const navigateMonth = (delta: number) => {
    const d = new Date(currentDate);
    d.setMonth(d.getMonth() + delta);
    setCurrentDate(d);
  };

  const handleExport = async () => {
    try {
      const { start, end } = getDateRange();
      const params: Record<string, string> = { start_date: start, end_date: end };
      if (departmentId) params.department_id = departmentId;

      const res = await scheduleApi.exportExcel(params);
      if (!res.ok) throw new Error('导出失败');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `排班表_${start}_${end}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
      Message.success('导出成功');
    } catch (e: any) {
      Message.error('导出失败: ' + e.message);
    }
  };

  const handleImportFile = () => {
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
      const res = await scheduleApi.importExcel(base64, file.name, departmentId || undefined);
      if (res.code === 0) {
        Message.success(res.message || '导入成功');
        if ((res.data as any)?.errors?.length) {
          Message.warning(`${(res.data as any).errors.length}条异常: ${(res.data as any).errors.slice(0, 3).join('; ')}`);
        }
        loadSchedules();
      } else {
        Message.error(res.message || '导入失败');
      }
    } catch (e: any) {
      Message.error('导入失败: ' + e.message);
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  const handleClearAll = () => {
    const { start, end } = getDateRange();
    const monthLabel = `${currentDate.getFullYear()}年${currentDate.getMonth() + 1}月`;
    const dialog = Modal.confirm({
      title: '一键清空排班',
      content: `确定要清空${monthLabel}${departmentId ? '当前部门' : '所有部门'}的全部排班数据吗？此操作不可恢复！`,
      onOk: () => {
        const params: Record<string, string> = { start_date: start, end_date: end };
        if (departmentId) params.department_id = departmentId;
        scheduleApi.clearAll(params).then(res => {
          if (res.code === 0) {
            Message.success('排班已清空');
            loadSchedules();
          } else {
            Message.error(res.message || '清空失败');
          }
        });
        dialog.close();
      },
      onCancel: () => { dialog.close(); },
    });
  };

  // ============ 表格视图：按员工×日期矩阵 ============
  const renderTableView = () => {
    const y = currentDate.getFullYear();
    const m = currentDate.getMonth();

    // 涉及排班的员工（按出现顺序），加上未排班员工
    const scheduleUserMap = new Map<string, string>();
    schedules.forEach(s => {
      if (!scheduleUserMap.has(s.user_id)) scheduleUserMap.set(s.user_id, s.user_name || '未知');
    });
    const scheduledUserIds = new Set(scheduleUserMap.keys());
    employees.forEach(e => {
      if (!scheduledUserIds.has(e.id)) scheduleUserMap.set(e.id, e.name);
    });

    // 构建 user_id -> date -> schedule[] 的索引
    const scheduleIndex = new Map<string, Map<string, Schedule[]>>();
    schedules.forEach(s => {
      if (!scheduleIndex.has(s.user_id)) scheduleIndex.set(s.user_id, new Map());
      const userMap = scheduleIndex.get(s.user_id)!;
      if (!userMap.has(s.date)) userMap.set(s.date, []);
      userMap.get(s.date)!.push(s);
    });

    const userList = Array.from(scheduleUserMap.entries());

    return (
      <div className="schedule-table-wrapper">
        <table className="schedule-table">
          <thead>
            <tr>
              <th className="schedule-table-name-col">员工</th>
              {monthDays.map(day => {
                const dateStr = `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                const wd = WEEKDAYS_SHORT[new Date(dateStr).getDay()];
                const today = isToday(day);
                const isWeekend = wd === '六' || wd === '日';
                return (
                  <th key={day} className={`schedule-table-date-col ${today ? 'is-today' : ''} ${isWeekend ? 'is-weekend' : ''}`}>
                    <div className="schedule-table-date-num">{day}</div>
                    <div className="schedule-table-date-wd">{wd}</div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {userList.length === 0 ? (
              <tr>
                <td colSpan={monthDays.length + 1} className="schedule-table-empty">
                  暂无员工数据
                </td>
              </tr>
            ) : (
              userList.map(([uid, uname]) => {
                const userSchedules = scheduleIndex.get(uid);
                return (
                  <tr key={uid}>
                    <td className="schedule-table-name-col">
                      <span className="schedule-table-name-text">{uname}</span>
                    </td>
                    {monthDays.map(day => {
                      const dateStr = `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                      const daySchedules = userSchedules?.get(dateStr) || [];
                      const wd = WEEKDAYS_SHORT[new Date(dateStr).getDay()];
                      const today = isToday(day);
                      const isWeekend = wd === '六' || wd === '日';
                      return (
                        <td
                          key={day}
                          className={`schedule-table-cell ${today ? 'is-today' : ''} ${isWeekend ? 'is-weekend' : ''} ${daySchedules.length > 0 ? 'has-schedule' : ''} ${dragOverCell === `${uid}_${dateStr}` ? 'drag-over' : ''}`}
                          onClick={() => {
                            if (daySchedules.length > 0) return;
                            setSelectedDate(dateStr);
                            setFormData({ user_id: uid });
                            setDialogVisible(true);
                          }}
                          onDragOver={(e) => {
                            e.preventDefault();
                            setDragOverCell(`${uid}_${dateStr}`);
                          }}
                          onDragLeave={() => setDragOverCell('')}
                          onDrop={(e) => {
                            e.preventDefault();
                            setDragOverCell('');
                            handleDrop(uid, dateStr);
                          }}
                        >
                          {daySchedules.length > 0 ? (
                            <div className="schedule-table-shifts">
                              {daySchedules.map(s => {
                                const color = s.shift_color || '#0052D9';
                                const isPublished = s.status === 'published';
                                return (
                                  <span
                                    key={s.id}
                                    className={`schedule-table-shift ${isPublished ? 'is-locked' : ''}`}
                                    style={{ backgroundColor: color, cursor: isPublished ? 'not-allowed' : 'grab' }}
                                    draggable={!isPublished}
                                    onDragStart={(e) => {
                                      if (isPublished) { e.preventDefault(); return; }
                                      setDragData({ scheduleId: s.id, fromUserId: uid, fromDate: dateStr, shiftId: s.shift_id });
                                    }}
                                    onDragEnd={() => { setDragData(null); setDragOverCell(''); }}
                                    onClick={(e) => { e.stopPropagation(); handleDeleteSchedule(s.id); }}
                                    title={`${s.shift_name || ''} (${s.start_time || '?'}-${s.end_time || '?'})${isPublished ? ' [已发布·锁定]' : ' · 可拖拽移动 · 点击删除'}`}
                                  >
                                    {s.shift_name || '未知'}
                                  </span>
                                );
                              })}
                            </div>
                          ) : (() => {
                            // 统计当天其他人在岗数
                            const othersOnDuty = schedules.filter(s => s.date === dateStr).length;
                            const shiftTypes = new Set(schedules.filter(s => s.date === dateStr).map(s => s.shift_id)).size;
                            return (
                              <span
                                className="schedule-table-cell-rest"
                                title={othersOnDuty > 0 ? `休息 · 当天${othersOnDuty}人在岗${shiftTypes > 1 ? `(${shiftTypes}个班次)` : ''}` : '休息'}
                                style={shiftTypes > 1 ? { borderBottom: '2px solid #e37318' } : undefined}
                              >
                                休
                              </span>
                            );
                          })()}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
          <tfoot>
            <tr className="schedule-table-coverage-row">
              <td className="schedule-table-name-col" style={{ fontSize: '12px', color: '#666', fontWeight: 500 }}>
                <span title="每日各班次在岗/休息人数统计">📊 覆盖</span>
              </td>
              {monthDays.map(day => {
                const dateStr = `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                // 统计该天各班次人数
                const dayCounts: Record<string, { count: number; color: string; name: string; startTime?: string; endTime?: string }> = {};
                let totalDay = 0;
                schedules.forEach(s => {
                  if (s.date === dateStr) {
                    totalDay++;
                    const key = s.shift_id;
                    if (!dayCounts[key]) {
                      dayCounts[key] = { count: 0, color: s.shift_color || '#0052D9', name: s.shift_name || '未知', startTime: (s as any).start_time, endTime: (s as any).end_time };
                    }
                    dayCounts[key].count++;
                  }
                });
                const entries = Object.values(dayCounts);
                const hasOverlap = entries.length > 1;
                const restCount = userList.length - totalDay;

                // 计算重叠时段描述
                let overlapDesc = '';
                if (hasOverlap && entries.length >= 2) {
                  const withTime = entries.filter(e => e.startTime && e.endTime);
                  if (withTime.length >= 2) {
                    for (let i = 0; i < withTime.length; i++) {
                      for (let j = i + 1; j < withTime.length; j++) {
                        const a = withTime[i], b = withTime[j];
                        const oStart = (a.startTime! > b.startTime!) ? a.startTime! : b.startTime!;
                        const oEnd = (a.endTime! < b.endTime!) ? a.endTime! : b.endTime!;
                        if (oStart < oEnd) {
                          overlapDesc += `${a.name}∩${b.name}: ${oStart}-${oEnd} `;
                        }
                      }
                    }
                  }
                }

                const tooltipText = entries.map(e => `${e.name}:${e.count}人`).join(' / ')
                  + ` | 休息:${restCount}人`
                  + (overlapDesc ? ` | 重叠:${overlapDesc.trim()}` : '');

                return (
                  <td key={day} className="schedule-table-cell" style={{ padding: '2px', verticalAlign: 'top' }}>
                    {totalDay > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', alignItems: 'center' }}>
                        <span style={{ fontSize: '10px', fontWeight: 600, color: hasOverlap ? '#e37318' : '#666' }} title={tooltipText}>
                          {totalDay}<span style={{ color: '#999', fontWeight: 400 }}>/{restCount}</span>
                        </span>
                        {hasOverlap && (
                          <div style={{ display: 'flex', gap: '1px', flexWrap: 'wrap', justifyContent: 'center' }}>
                            {entries.map((e, idx) => (
                              <span key={idx} style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: e.color, display: 'inline-block' }} title={`${e.name}: ${e.count}人`} />
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <span style={{ fontSize: '10px', color: '#ccc' }} title={`全员休息(${userList.length}人)`}>-</span>
                    )}
                  </td>
                );
              })}
            </tr>
          </tfoot>
        </table>
        <div className="schedule-table-legend">
          <span className="schedule-table-legend-mark">休</span>
          <span>当天未排班（休息）</span>
          <span style={{ margin: '0 8px', color: '#ddd' }}>|</span>
          <span style={{ fontSize: '10px', fontWeight: 600, color: '#666' }}>3</span><span style={{ fontSize: '10px', color: '#999' }}>/2</span>
          <span style={{ marginLeft: 4 }}>在岗/休息人数</span>
          <span style={{ margin: '0 8px', color: '#ddd' }}>|</span>
          <span style={{ fontSize: '10px', fontWeight: 600, color: '#e37318' }}>●●</span>
          <span style={{ marginLeft: 4 }}>多班次重叠（橙色表示有时段重叠）</span>
        </div>
      </div>
    );
  };

  // ============ 月历视图 ============
  const renderCalendarView = () => (
    <div className="calendar-grid">
      {WEEKDAYS.map(d => (
        <div key={d} className="calendar-header-cell">周{d}</div>
      ))}
      {calendarDays.map((day, i) => (
        <div
          key={i}
          className={`calendar-cell ${day && isToday(day) ? 'today' : ''}`}
          onClick={() => {
            if (day) {
              const y = currentDate.getFullYear();
              const m = currentDate.getMonth();
              setSelectedDate(`${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
              setFormData({});
              setDialogVisible(true);
            }
          }}
        >
          {day && (
            <>
              <div className="text-sm font-medium mb-1" style={{ color: isToday(day) ? SNOWADMIN_THEME.primary : undefined }}>
                {day}
              </div>
              {getSchedulesForDate(day).length > 0 && (
                <div className="schedule-tags">
                  {getSchedulesForDate(day).map(s => {
                    const color = s.shift_color || '#0052D9';
                    return (
                      <span
                        key={s.id}
                        className="schedule-tag"
                        style={{ backgroundColor: color }}
                        onClick={(e) => { e.stopPropagation(); handleDeleteSchedule(s.id); }}
                        title={`${s.user_name || '未知'} ${s.shift_name || ''} (${s.start_time || '?'}-${s.end_time || '?'}) · 点击删除`}
                      >
                        {s.user_name || '未知'}
                      </span>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      ))}
    </div>
  );

  return (
    <div className="space-y-4">

      <div className="page-header-animate" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
        <h2 className="text-xl font-bold" style={{ whiteSpace: 'nowrap', color: SNOWADMIN_THEME.textPrimary }}>排班管理</h2>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }} id="onboarding-schedule-actions">
          <Button type="outline" icon={<IconFile />} onClick={() => navigate('/templates')}>排班模板</Button>
          <Button type="outline" icon={<IconClockCircle />} onClick={() => navigate('/shifts')}>管理班次</Button>
          <Button status="warning" type="outline" icon={<IconPlus />} onClick={() => { setBatchData({}); setBatchVisible(true); }}>批量排班</Button>
          <Button type="outline" icon={<IconDownload />} onClick={handleExport} disabled={schedules.length === 0}>导出 Excel</Button>
          <Button type="outline" icon={<IconFile />} title="下载空白模板，填入数据后导入" onClick={() => { exportApi.downloadTemplate('schedules'); Message.success('模板下载中...'); }}>下载模板</Button>
          <Button type="outline" icon={<IconUpload />} onClick={handleImportFile} loading={importing}>导入 Excel</Button>
          <Button type="primary" icon={<IconSend />} onClick={handlePublish}>发布排班</Button>
          <Button status="danger" type="outline" icon={<IconDelete />} onClick={handleClearAll}>一键清空</Button>
          <Button icon={<IconPlus />} onClick={() => {
            const y = currentDate.getFullYear();
            const m = currentDate.getMonth();
            setSelectedDate(`${y}-${String(m + 1).padStart(2, '0')}-01`);
            setFormData({});
            setDialogVisible(true);
          }}>添加排班</Button>
        </div>
      </div>

      <div id="onboarding-schedule-filters">
      <Card bordered className="card-animate" style={{ 
        boxShadow: SNOWADMIN_THEME.cardShadow,
        border: `1px solid ${SNOWADMIN_THEME.borderColor}`
      }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center' }}>
          <Select
            placeholder="选择部门/分组"
            value={departmentId}
            onChange={(v) => setDepartmentId((v as string) || '')}
            options={allDepartments.map(d => ({ label: d.name, value: d.id }))}
            allowClear
            style={{ width: 200 }}
          />
          {selectedDepartment?.parent_id && (
            <span style={{ color: SNOWADMIN_THEME.textSecondary, fontSize: 12 }}>
              父分组：{allDepartments.find(d => d.id === selectedDepartment.parent_id)?.name || '未设置'}
            </span>
          )}
          {selectedDepartment && (
            <div className="flex flex-wrap items-center gap-2" style={{ fontSize: 12, color: SNOWADMIN_THEME.textSecondary }}>
              <Tag size="small">最大连续工作 {selectedDepartment.max_consecutive_days || 6} 天</Tag>
              <Tag size="small">最少休息 {selectedDepartment.min_rest_hours || 12} 小时</Tag>
              <Tag size="small">每周最少休息 {selectedDepartment.min_weekly_rest || 2} 天</Tag>
              <Tag size="small">夜班后休息 {selectedDepartment.night_shift_rest || 12} 小时</Tag>
              <Tag size="small">夜班公平{selectedDepartment.fair_night_shift ? '开启' : '关闭'}</Tag>
            </div>
          )}
          <Radio.Group value={viewMode} onChange={(v) => setViewMode(v as any)}>
            <Radio value="table">表格</Radio>
            <Radio value="calendar">月历</Radio>
          </Radio.Group>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Button shape="square" icon={<IconLeft />} onClick={() => navigateMonth(-1)} />
            <span className="font-medium" style={{ minWidth: 100, textAlign: 'center' }}>
              {currentDate.getFullYear()}年{currentDate.getMonth() + 1}月
            </span>
            <Button shape="square" icon={<IconRight />} onClick={() => navigateMonth(1)} />
            <Button type="text" onClick={() => setCurrentDate(new Date())}>今天</Button>
          </div>
        </div>
      </Card>
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-64"><Spin /></div>
      ) : (
        <>
          {schedules.length === 0 && (
            <Card bordered className="text-center py-8">
              <div style={{ color: SNOWADMIN_THEME.textPlaceholder }}>
                当前月份暂无排班数据
              </div>
              <div className="mt-4 flex justify-center gap-3">
                <Button type="outline" icon={<IconFile />} onClick={() => navigate('/templates')}>从模板创建</Button>
                <Button type="outline" onClick={() => navigate('/ai-assistant')}>使用AI生成</Button>
                {shifts.length === 0 && (
                  <Button type="outline" icon={<IconClockCircle />} onClick={() => navigate('/shifts')}>先创建班次</Button>
                )}
              </div>
            </Card>
          )}
          {viewMode === 'table' ? renderTableView() : renderCalendarView()}
        </>
      )}

      {/* 班次图例 */}
      {shifts.length > 0 && (
        <div className="flex flex-wrap items-center gap-4 mt-3 px-1">
          <span className="text-xs" style={{ color: SNOWADMIN_THEME.textPlaceholder }}>班次：</span>
          {shifts.filter(s => s.start_time && s.start_time !== '0').map(s => (
            <div key={s.id} className="flex items-center gap-1.5">
              <div className="w-4 h-3 rounded-sm" style={{ backgroundColor: s.color || '#0052D9' }} />
              <span className="text-xs" style={{ color: SNOWADMIN_THEME.textSecondary }}>
                {s.name} ({s.start_time}-{s.end_time})
              </span>
            </div>
          ))}
        </div>
      )}

      <Modal
        title={`添加排班 - ${selectedDate}`}
        visible={dialogVisible}
        onCancel={() => setDialogVisible(false)}
        onOk={handleAddSchedule}
        okText="创建"
        style={{ color: SNOWADMIN_THEME.textPrimary }}
      >
        <Form form={form}>
          <Form.Item label="员工" field="user_id">
            <Select
              placeholder="选择员工"
              options={employees.map(e => ({ label: e.name, value: e.id }))}
              showSearch
              value={formData.user_id}
              onChange={(v: any) => setFormData(prev => ({ ...prev, user_id: v }))}
            />
          </Form.Item>
          <Form.Item label="班次" field="shift_id">
            <Select
              placeholder="选择班次"
              options={shifts.map(s => ({
                label: `${s.name} (${s.start_time}-${s.end_time})`,
                value: s.id,
              }))}
              value={formData.shift_id}
              onChange={(v: any) => setFormData(prev => ({ ...prev, shift_id: v }))}
            />
          </Form.Item>
          <Form.Item label="备注" field="note">
            <Input.TextArea placeholder="可选备注" value={formData.note} onChange={(v: any) => setFormData(prev => ({ ...prev, note: v }))} />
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

      {/* 批量排班对话框 */}
      <Modal
        title="批量排班"
        visible={batchVisible}
        onCancel={() => setBatchVisible(false)}
        onOk={handleBatchSchedule}
        okText="确认排班"
        confirmLoading={batchLoading}
        style={{ width: 560 }}
      >
        <Form>
          <Form.Item label="选择员工">
            <Select
              mode="multiple"
              options={employees.map(e => ({ label: e.name, value: e.id }))}
              value={batchData.user_ids || []}
              onChange={(v: any) => setBatchData(prev => ({ ...prev, user_ids: v }))}
              placeholder="选择要排班的员工（可多选）"
              showSearch
            />
          </Form.Item>
          <Form.Item label="班次">
            <Select
              options={shifts.map(s => ({ label: `${s.name}（${s.start_time}-${s.end_time}）`, value: s.id }))}
              value={batchData.shift_id}
              onChange={(v: any) => setBatchData(prev => ({ ...prev, shift_id: v }))}
              placeholder="选择班次"
            />
          </Form.Item>
          <Form.Item label="开始日期">
            <DatePicker
              value={batchData.start_date || ''}
              onChange={(v: any) => setBatchData(prev => ({ ...prev, start_date: v }))}
              format="YYYY-MM-DD"
            />
          </Form.Item>
          <Form.Item label="结束日期">
            <DatePicker
              value={batchData.end_date || ''}
              onChange={(v: any) => setBatchData(prev => ({ ...prev, end_date: v }))}
              format="YYYY-MM-DD"
            />
          </Form.Item>
          <Form.Item label="跳过周末">
            <Radio.Group
              value={batchData.skip_weekends ? 'yes' : 'no'}
              onChange={(v: any) => setBatchData(prev => ({ ...prev, skip_weekends: v === 'yes' }))}
            >
              <Radio value="yes">是</Radio>
              <Radio value="no">否</Radio>
            </Radio.Group>
          </Form.Item>
        </Form>
        <div className="text-xs mt-2" style={{ color: 'var(--td-text-color-placeholder)' }}>
          已有排班的日期将自动跳过，不会重复创建
        </div>
      </Modal>
    </div>
  );
}
