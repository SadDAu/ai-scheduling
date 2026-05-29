import React, { useEffect, useState, useRef, useCallback } from 'react';
import { Card, Tag, List, Button, Space, Spin, Tooltip, Message, Grid } from '@arco-design/web-react';
import type { WorkloadStats, EmployeeWorkloadSummary } from '../types';
import { IconUser, IconCalendar, IconFile, IconBulb, IconUp, IconRight, IconExclamationCircle, IconClockCircle, IconDown, IconApps, IconRefresh, IconSettings, IconFullscreen } from '@arco-design/web-react/icon';
import { useNavigate } from 'react-router-dom';
import { dashboardApi } from '../api';
import type { DashboardStats, Schedule, LeaveRequest, ApiResponse } from '../types';
import { LoginConfigPanel } from '../components/LoginConfigPanel';
import { SNOWADMIN_THEME } from '../types';

const { Row, Col } = Grid;
// ===== 布局配置 =====
export type WidgetId = 'stats' | 'dataBoard' | 'todaySchedule' | 'metrics' | 'quickActions' | 'alerts' | 'weeklyHeatmap' | 'deptRadar' | 'activityFeed' | 'hourlyCoverage' | 'weeklyLine' | 'workloadData';

interface WidgetConfig {
  id: WidgetId;
  label: string;
  row: 'full' | 'left' | 'right'; // full=独占一行, left/right=同行左右
}

export const WIDGET_MAP: Record<WidgetId, WidgetConfig> = {
  stats: { id: 'stats', label: '统计概览', row: 'full' },
  dataBoard: { id: 'dataBoard', label: '数据图表', row: 'full' },
  hourlyCoverage: { id: 'hourlyCoverage', label: '24h人力覆盖', row: 'left' },
  weeklyLine: { id: 'weeklyLine', label: '排班趋势', row: 'right' },
  todaySchedule: { id: 'todaySchedule', label: '今日排班', row: 'left' },
  metrics: { id: 'metrics', label: '关键指标', row: 'right' },
  weeklyHeatmap: { id: 'weeklyHeatmap', label: '本周趋势热力图', row: 'left' },
  deptRadar: { id: 'deptRadar', label: '部门人员雷达', row: 'right' },
  workloadData: { id: 'workloadData', label: '工作量数据', row: 'full' },
  quickActions: { id: 'quickActions', label: '快捷操作', row: 'full' },
  alerts: { id: 'alerts', label: '待处理事项', row: 'right' },
  activityFeed: { id: 'activityFeed', label: '最近动态', row: 'right' },
};

const DEFAULT_ORDER: WidgetId[] = ['stats', 'dataBoard', 'hourlyCoverage', 'weeklyLine', 'todaySchedule', 'metrics', 'workloadData', 'weeklyHeatmap', 'deptRadar', 'quickActions', 'alerts', 'activityFeed'];
const STORAGE_KEY = 'dashboard-widget-order';

function loadOrder(): WidgetId[] {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.every((id: string) => id in WIDGET_MAP)) {
        // 补充新增的 widget（兼容旧版本 localStorage）
        const missing = DEFAULT_ORDER.filter(id => !parsed.includes(id));
        if (missing.length > 0) {
          const updated = [...parsed, ...missing];
          saveOrder(updated);
          return updated;
        }
        return parsed;
      }
    }
  } catch {}
  return [...DEFAULT_ORDER];
}

function saveOrder(order: WidgetId[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(order));
}

// ===== 数字滚动动画 Hook =====
export function useCountUp(target: number, duration = 1200, enabled = true) {
  const [value, setValue] = useState(0);
  const ref = useRef({ start: 0, startTime: 0, raf: 0 });

  useEffect(() => {
    if (!enabled || target === 0) { setValue(target); return; }
    ref.current.start = value;
    ref.current.startTime = performance.now();

    function tick(now: number) {
      const elapsed = now - ref.current.startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);
      setValue(Math.round(ref.current.start + (target - ref.current.start) * eased));
      if (progress < 1) {
        ref.current.raf = requestAnimationFrame(tick);
      }
    }
    ref.current.raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(ref.current.raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, duration, enabled]);

  return value;
}

// ===== 环形进度条组件 =====
export function RingProgress({ percent, size = 80, strokeWidth = 6, color, trackColor, label, subLabel }: {
  percent: number; size?: number; strokeWidth?: number;
  color: string; trackColor?: string; label: string; subLabel?: string;
}) {
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - percent / 100);
  const [dashOffset, setDashOffset] = useState(c);

  useEffect(() => {
    const timer = setTimeout(() => setDashOffset(offset), 50);
    return () => clearTimeout(timer);
  }, [offset]);

  return (
    <div className="flex flex-col items-center gap-1">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="ring-progress-svg">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none"
          stroke={trackColor || '#E0E6ED'} strokeWidth={strokeWidth}
          className="ring-track-circle" />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={strokeWidth}
          strokeDasharray={c} strokeDashoffset={dashOffset}
          strokeLinecap="round" transform={`rotate(-90 ${size / 2} ${size / 2})`}
          className="ring-progress-value"
          style={{ transition: 'stroke-dashoffset 1.2s cubic-bezier(0.4,0,0.2,1)', filter: `drop-shadow(0 0 ${Math.max(strokeWidth*2,5)}px ${color}30)` }}
        />
        <text x={size / 2} y={size / 2 - 4} textAnchor="middle" fontSize={16} fontWeight={700} className="ring-value-text" fill="var(--td-text-color-primary)">
          {Math.round(percent)}%
        </text>
        <text x={size / 2} y={size / 2 + 12} textAnchor="middle" fontSize={10} className="ring-label-text" fill="var(--td-text-color-placeholder)">
          {label}
        </text>
      </svg>
      {subLabel && <span className="text-xs ring-sub-text" style={{ color: 'var(--td-text-color-secondary)' }}>{subLabel}</span>}
    </div>
  );
}

// ===== 班次分布条形图组件 =====
export function ShiftDistribution({ schedules }: { schedules: Schedule[] }) {
  const shiftMap = new Map<string, { name: string; color: string; count: number }>();
  schedules.forEach(s => {
    const key = s.shift_id;
    if (!shiftMap.has(key)) {
      shiftMap.set(key, { name: s.shift_name || '未知', color: s.shift_color || '#0052D9', count: 0 });
    }
    shiftMap.get(key)!.count++;
  });
  const items = Array.from(shiftMap.values()).sort((a, b) => b.count - a.count);
  const total = items.reduce((s, i) => s + i.count, 0);

  return (
    <div className="shift-distribution">
      <div className="shift-dist-bar">
        {items.map((item, i) => (
          <Tooltip key={i} content={`${item.name}: ${item.count}人`}>
            <div
              className="shift-dist-segment"
              style={{ width: `${total ? (item.count / total * 100) : 0}%`, background: item.color }}
            />
          </Tooltip>
        ))}
      </div>
      <div className="shift-dist-legend">
        {items.map((item, i) => (
          <div key={i} className="shift-dist-legend-item">
            <span className="shift-dist-dot" style={{ background: item.color }} />
            <span className="shift-dist-label">{item.name}</span>
            <span className="shift-dist-count">{item.count}人</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ===== 统计卡片（带数字动画） =====
export function AnimatedStatsCard({ icon, title, value, color = SNOWADMIN_THEME.primary, trend, delay = 0 }: {
  icon: React.ReactNode; title: string; value: number; color?: string; trend?: string; delay?: number;
}) {
  const [visible, setVisible] = useState(false);
  const displayValue = useCountUp(value, 1200, visible);

  useEffect(() => {
    const t = setTimeout(() => setVisible(true), delay);
    return () => clearTimeout(t);
  }, [delay]);

  return (
    <Card
      bordered
      className="snow-card dashboard-animate-in animated-stats-card"
      style={{ 
        padding: '16px 20px', 
        animationDelay: `${delay}ms`,
        boxShadow: SNOWADMIN_THEME.cardShadow,
        border: `1px solid ${SNOWADMIN_THEME.border}`
      }}
    >
      <div className="flex items-center gap-3">
        <div
          className="flex items-center justify-center w-12 h-12 rounded-xl stat-icon-wrapper"
          style={{ 
            background: `${color}15`, 
            color,
            boxShadow: '0 2px 8px rgba(0,0,0,0.05)'
          }}
        >
          {icon}
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-sm" style={{ color: SNOWADMIN_THEME.textSecondary }}>{title}</div>
          <div className="text-2xl font-bold mt-1 stat-value" style={{ color: SNOWADMIN_THEME.textPrimary }}>{displayValue}</div>
          {trend && (
            <div className="text-xs mt-1" style={{ color: trend.startsWith('+') ? SNOWADMIN_THEME.success : SNOWADMIN_THEME.error }}>
              {trend.startsWith('+') ? <IconUp /> : null} {trend}
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}

export function DataBoard({ stats }: { stats: DashboardStats | null }) {
  const completionRate = stats?.totalSchedules ? Math.round((stats.publishedSchedules / stats.totalSchedules) * 100) : 0;
  const aiRate = stats?.totalSchedules ? Math.round((stats.aiSchedulingCount / stats.totalSchedules) * 100) : 0;
  const prefCoverage = stats?.totalEmployees ? Math.round((stats.preferencesSet / stats.totalEmployees) * 100) : 0;
  const attendRate = stats?.totalEmployees ? Math.round((stats.todayUniqueEmployees / stats.totalEmployees) * 100) : 0;

  const barData = [
    { label: '员工', value: stats?.totalEmployees ?? 0, color: SNOWADMIN_THEME.primary },
    { label: '部门', value: stats?.totalDepartments ?? 0, color: SNOWADMIN_THEME.info },
    { label: '班次', value: stats?.totalShifts ?? 0, color: SNOWADMIN_THEME.success },
    { label: '今日排班', value: stats?.todaySchedules ?? 0, color: SNOWADMIN_THEME.warning },
    { label: '待审批', value: stats?.pendingSwaps ?? 0, color: SNOWADMIN_THEME.error },
  ];
  const maxBar = Math.max(...barData.map(d => d.value), 1);

  return (
    <Card
      title="数据图表"
      bordered
      className="snow-card dashboard-animate-in"
      style={{ 
        animationDelay: '320ms',
        boxShadow: SNOWADMIN_THEME.cardShadow,
        border: `1px solid ${SNOWADMIN_THEME.border}`
      }}
    >
      <div className="dashboard-chart-panel">
        {/* 左侧：环形指标 */}
        <div className="dashboard-chart-rings">
          <RingProgress percent={Math.min(completionRate, 100)} size={72} strokeWidth={7} color={SNOWADMIN_THEME.success} label="发布率" subLabel={`${completionRate}%`} />
          <RingProgress percent={Math.min(aiRate, 100)} size={72} strokeWidth={7} color={SNOWADMIN_THEME.info} label="AI占比" subLabel={`${aiRate}%`} />
          <RingProgress percent={Math.min(attendRate, 100)} size={72} strokeWidth={7} color={SNOWADMIN_THEME.primary} label="出勤率" subLabel={`${attendRate}%`} />
          <RingProgress percent={Math.min(prefCoverage, 100)} size={72} strokeWidth={7} color={SNOWADMIN_THEME.info} label="偏好覆盖" subLabel={`${prefCoverage}%`} />
        </div>
        {/* 右侧：动态柱状图 */}
        <div className="dashboard-chart-bars">
          {barData.map((item, idx) => (
            <div key={idx} className="dashboard-chart-bar-row">
              <span className="dashboard-chart-bar-label" style={{ color: SNOWADMIN_THEME.textSecondary }}>{item.label}</span>
              <div className="dashboard-chart-bar-track">
                <div
                  className="dashboard-chart-bar-fill dashboard-bar-animate"
                  style={{
                    width: `${(item.value / maxBar) * 100}%`,
                    background: item.color,
                    animationDelay: `${400 + idx * 100}ms`,
                    boxShadow: '0 2px 4px rgba(0,0,0,0.05)'
                  }}
                />
              </div>
              <span className="dashboard-chart-bar-value" style={{ color: SNOWADMIN_THEME.textPrimary }}>{item.value}</span>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}

// ===== 实时时钟组件 =====
export function LiveClock() {
  const [time, setTime] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const weekDays = ['日', '一', '二', '三', '四', '五', '六'];
  const h = time.getHours().toString().padStart(2, '0');
  const m = time.getMinutes().toString().padStart(2, '0');
  const s = time.getSeconds().toString().padStart(2, '0');

  return (
    <div className="dashboard-clock">
      <IconClockCircle style={{ color: 'var(--td-brand-color)' }} />
      <span className="dashboard-clock-time">
        {h}<span className="clock-blink">:</span>{m}<span className="clock-blink">:</span>{s}
      </span>
      <span className="dashboard-clock-date">
        {time.getMonth() + 1}月{time.getDate()}日 周{weekDays[time.getDay()]}
      </span>
    </div>
  );
}

// ===== 本周排班热力图组件 =====
export function WeeklyHeatmap({ data }: { data: { date: string; shift_name: string; shift_color: string; count: number }[] }) {
  const weekDays = ['日', '一', '二', '三', '四', '五', '六'];
  const today = new Date();
  // 生成最近7天
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today);
    d.setDate(d.getDate() - 6 + i);
    return d.toISOString().slice(0, 10);
  });

  // 提取所有班次
  const shiftSet = new Map<string, { name: string; color: string }>();
  data.forEach(d => {
    if (!shiftSet.has(d.shift_name)) shiftSet.set(d.shift_name, { name: d.shift_name, color: d.shift_color });
  });
  const shifts = Array.from(shiftSet.values());

  // 构建数据矩阵
  const matrix = new Map<string, number>();
  data.forEach(d => { matrix.set(`${d.date}-${d.shift_name}`, d.count); });
  const maxCount = Math.max(1, ...data.map(d => d.count));

  const getColor = (count: number, baseColor: string) => {
    if (count === 0) return SNOWADMIN_THEME.background;
    const alpha = 0.2 + (count / maxCount) * 0.8;
    // 将 hex 转为 rgba
    const hex = baseColor.replace('#', '');
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  };

  return (
    <div className="weekly-heatmap">
      <table className="heatmap-table">
        <thead>
          <tr>
            <th className="heatmap-corner" />
            {days.map(d => {
              const dt = new Date(d + 'T00:00:00');
              const isToday = d === today.toISOString().slice(0, 10);
              return (
                <th key={d} className={`heatmap-day-header ${isToday ? 'is-today' : ''}`}>
                  <span className="heatmap-day-num">{dt.getDate()}</span>
                  <span className="heatmap-day-wd" style={{ color: SNOWADMIN_THEME.textSecondary }}>周{weekDays[dt.getDay()]}</span>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {shifts.map(shift => (
            <tr key={shift.name}>
              <td className="heatmap-shift-label">
                <span className="heatmap-shift-dot" style={{ background: shift.color }} />
                <span style={{ color: SNOWADMIN_THEME.textPrimary }}>{shift.name}</span>
              </td>
              {days.map(d => {
                const count = matrix.get(`${d}-${shift.name}`) || 0;
                return (
                  <Tooltip key={`${d}-${shift.name}`} content={count > 0 ? `${shift.name} ${count}人` : '无排班'}>
                    <td
                      className="heatmap-cell"
                      style={{ 
                        background: getColor(count, shift.color),
                        border: `1px solid ${SNOWADMIN_THEME.border}`
                      }}
                    >
                      {count > 0 && <span className="heatmap-cell-value">{count}</span>}
                    </td>
                  </Tooltip>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ===== 部门人员雷达图组件 =====
export function DeptRadar({ data }: { data: { department_name: string; member_count: number }[] }) {
  const items = data.filter(d => d.member_count > 0);
  if (items.length < 3) {
    return (
      <div className="text-center py-8" style={{ color: SNOWADMIN_THEME.textSecondary }}>
        部门数据不足3个，无法展示雷达图
      </div>
    );
  }

  const maxVal = Math.max(...items.map(d => d.member_count), 1);
  const n = items.length;
  const cx = 100, cy = 100, r = 72;

  // 生成多边形顶点
  const getPoint = (i: number, ratio: number) => {
    const angle = (Math.PI * 2 * i) / n - Math.PI / 2;
    return {
      x: cx + r * ratio * Math.cos(angle),
      y: cy + r * ratio * Math.sin(angle),
    };
  };

  // 网格线（3层）
  const gridRatios = [0.33, 0.66, 1];
  const gridPaths = gridRatios.map(ratio =>
    Array.from({ length: n }, (_, i) => {
      const p = getPoint(i, ratio);
      return `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`;
    }).join(' ') + ' Z'
  );

  // 数据多边形
  const dataPath = items.map((item, i) => {
    const p = getPoint(i, item.member_count / maxVal);
    return `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`;
  }).join(' ') + ' Z';

  // 轴线
  const axisLines = items.map((_, i) => {
    const p = getPoint(i, 1);
    return `M ${cx} ${cy} L ${p.x} ${p.y}`;
  });

  // 标签位置
  const labels = items.map((item, i) => {
    const p = getPoint(i, 1.2);
    return { ...p, name: item.department_name, count: item.member_count };
  });

  return (
    <div className="dept-radar-wrapper">
      <svg viewBox="0 0 200 200" className="dept-radar-svg">
        {/* 网格 */}
        {gridPaths.map((d, i) => (
          <path key={i} d={d} fill="none" stroke={SNOWADMIN_THEME.border} strokeWidth="0.5" />
        ))}
        {/* 轴线 */}
        {axisLines.map((d, i) => (
          <line key={i} x1={cx} y1={cy} x2={getPoint(i, 1).x} y2={getPoint(i, 1).y} stroke={SNOWADMIN_THEME.border} strokeWidth="0.5" />
        ))}
        {/* 数据区域 */}
        <path d={dataPath} fill="rgba(0,102,204,0.15)" stroke={SNOWADMIN_THEME.primary} strokeWidth="1.5" className="radar-data-path" />
        {/* 数据点 */}
        {items.map((item, i) => {
          const p = getPoint(i, item.member_count / maxVal);
          return <circle key={i} cx={p.x} cy={p.y} r="3" fill={SNOWADMIN_THEME.primary} className="radar-data-dot" />;
        })}
        {/* 标签 */}
        {labels.map((l, i) => (
          <text key={i} x={l.x} y={l.y} textAnchor="middle" dominantBaseline="middle" fontSize="8" fill={SNOWADMIN_THEME.textSecondary} fontWeight="500">
            {l.name} ({l.count})
          </text>
        ))}
      </svg>
    </div>
  );
}

// ===== 最近动态时间线组件 =====
export function ActivityFeed({ data }: { data: { type: string; user_name: string; action: string; detail: string; created_at: string }[] }) {
  const formatTime = (iso: string) => {
    const d = new Date(iso);
    const now = new Date();
    const diff = now.getTime() - d.getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return '刚刚';
    if (mins < 60) return `${mins}分钟前`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}小时前`;
    return `${Math.floor(hours / 24)}天前`;
  };

  const typeIcon: Record<string, { color: string; icon: string }> = {
    leave: { color: SNOWADMIN_THEME.warning, icon: '📋' },
    schedule: { color: SNOWADMIN_THEME.primary, icon: '📅' },
  };

  if (data.length === 0) {
    return (
      <div className="text-center py-8" style={{ color: SNOWADMIN_THEME.textSecondary }}>
        暂无最近动态
      </div>
    );
  }

  return (
    <div className="activity-feed">
      {data.map((item, i) => {
        const t = typeIcon[item.type] || { color: SNOWADMIN_THEME.info, icon: '📌' };
        return (
          <div key={i} className="activity-item dashboard-animate-in" style={{ animationDelay: `${i * 80}ms` }}>
            <div className="activity-dot" style={{ 
              background: t.color,
              boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
            }} />
            <div className="activity-content">
              <div className="activity-header">
                <span className="activity-user" style={{ color: SNOWADMIN_THEME.textPrimary }}>{item.user_name}</span>
                <span className="activity-action" style={{ color: SNOWADMIN_THEME.textSecondary }}>{item.action}</span>
              </div>
              <div className="activity-detail">
                <span className="activity-badge" style={{ 
                  background: `${t.color}15`, 
                  color: t.color,
                  border: `1px solid ${t.color}30`,
                  boxShadow: '0 2px 4px rgba(0,0,0,0.05)'
                }}>
                  {t.icon} {item.detail}
                </span>
              </div>
              <div className="activity-time" style={{ color: SNOWADMIN_THEME.textSecondary }}>{formatTime(item.created_at)}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ===== 快捷操作卡片 =====
export function QuickActionCard({ icon, title, desc, color, onClick, delay }: {
  icon: React.ReactNode; title: string; desc: string; color: string; onClick: () => void; delay: number;
}) {
  return (
    <div
      className="snow-card quick-action-card dashboard-animate-in"
      style={{ 
        animationDelay: `${delay}ms`,
        boxShadow: SNOWADMIN_THEME.cardShadow,
        border: `1px solid ${SNOWADMIN_THEME.border}`
      }}
      onClick={onClick}
    >
      <div className="quick-action-icon" style={{ 
        background: `${color}15`, 
        color,
        boxShadow: '0 2px 8px rgba(0,0,0,0.05)'
      }}>
        {icon}
      </div>
      <div className="quick-action-text">
        <div className="quick-action-title" style={{ color: SNOWADMIN_THEME.textPrimary }}>{title}</div>
        <div className="quick-action-desc" style={{ color: SNOWADMIN_THEME.textSecondary }}>{desc}</div>
      </div>
      <IconRight style={{ color: SNOWADMIN_THEME.textSecondary, flexShrink: 0 }} />
    </div>
  );
}

// ===== 排序控制面板 =====
function LayoutPanel({ order, onMove, onReset, onClose }: {
  order: WidgetId[];
  onMove: (id: WidgetId, dir: 'up' | 'down') => void;
  onReset: () => void;
  onClose: () => void;
}) {
  return (
    <div className="dashboard-layout-panel">
      <div className="dashboard-layout-panel-header">
        <span className="dashboard-layout-panel-title">调整模块顺序</span>
        <div className="dashboard-layout-panel-actions">
          <Button type="text" size="small" icon={<IconRefresh />} onClick={onReset}>恢复默认</Button>
          <Button type="primary" size="small" onClick={onClose}>完成</Button>
        </div>
      </div>
      <div className="dashboard-layout-panel-list">
        {order.map((id, idx) => {
          const config = WIDGET_MAP[id];
          return (
            <div key={id} className="dashboard-layout-panel-item">
              <span className="dashboard-layout-panel-item-name">{config.label}</span>
              <div className="dashboard-layout-panel-item-btns">
                <Button
                  type="text" size="small"
                  icon={<IconUp />}
                  disabled={idx === 0}
                  onClick={() => onMove(id, 'up')}
                />
                <Button
                  type="text" size="small"
                  icon={<IconDown />}
                  disabled={idx === order.length - 1}
                  onClick={() => onMove(id, 'down')}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}


// ===== 24小时人力覆盖曲线 =====
export function HourlyCoverageChart({ data }: { data: { hour: string; count: number; employees: string[] }[] }) {
  if (!data || data.length === 0) {
    return <div className="text-center py-8" style={{ color: SNOWADMIN_THEME.textSecondary }}>暂无今日覆盖数据</div>;
  }

  const maxCount = Math.max(...data.map(d => d.count), 1);
  const width = 600, height = 180, padX = 40, padY = 20;
  const chartW = width - padX * 2;
  const chartH = height - padY * 2;

  const points = data.map((d, i) => ({
    x: padX + (i / (data.length - 1)) * chartW,
    y: padY + chartH - (d.count / maxCount) * chartH,
    count: d.count,
    hour: d.hour,
    employees: d.employees,
  }));

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  const areaPath = linePath + ` L ${points[points.length - 1].x} ${padY + chartH} L ${points[0].x} ${padY + chartH} Z`;

  // 当前小时高亮
  const currentHour = new Date().getHours();

  return (
    <div className="hourly-coverage-chart">
      <svg viewBox={`0 0 ${width} ${height}`} className="coverage-svg" preserveAspectRatio="xMidYMid meet">
        <defs>
          <linearGradient id="coverageGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={SNOWADMIN_THEME.primary} stopOpacity="0.3" />
            <stop offset="100%" stopColor={SNOWADMIN_THEME.primary} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {/* 网格线 */}
        {[0, 0.25, 0.5, 0.75, 1].map((ratio, i) => (
          <line key={i} x1={padX} y1={padY + chartH * (1 - ratio)} x2={padX + chartW} y2={padY + chartH * (1 - ratio)}
            stroke={SNOWADMIN_THEME.border} strokeWidth="0.5" strokeDasharray="3,3" />
        ))}
        {/* Y轴标签 */}
        {[0, 0.5, 1].map((ratio, i) => (
          <text key={i} x={padX - 8} y={padY + chartH * (1 - ratio) + 4} textAnchor="end" fontSize="9" fill={SNOWADMIN_THEME.textSecondary}>
            {Math.round(maxCount * ratio)}
          </text>
        ))}
        {/* 面积 */}
        <path d={areaPath} fill="url(#coverageGrad)" className="coverage-area-animate" />
        {/* 线条 */}
        <path d={linePath} fill="none" stroke={SNOWADMIN_THEME.primary} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="coverage-line-animate" />
        {/* 数据点 */}
        {points.filter((_, i) => i % 3 === 0 || i === currentHour).map((p, i) => (
          <g key={i}>
            <circle cx={p.x} cy={p.y} r={p.hour === `${String(currentHour).padStart(2, '0')}:00` ? 5 : 3}
              fill={p.hour === `${String(currentHour).padStart(2, '0')}:00` ? SNOWADMIN_THEME.warning : SNOWADMIN_THEME.primary}
              className="coverage-dot-animate" style={{ animationDelay: `${i * 50}ms` }} />
            {p.hour === `${String(currentHour).padStart(2, '0')}:00` && (
              <circle cx={p.x} cy={p.y} r="8" fill="none" stroke={SNOWADMIN_THEME.warning} strokeWidth="1.5" className="coverage-pulse" />
            )}
          </g>
        ))}
        {/* X轴标签 */}
        {points.filter((_, i) => i % 4 === 0).map((p, i) => (
          <text key={i} x={p.x} y={height - 4} textAnchor="middle" fontSize="9" fill={SNOWADMIN_THEME.textSecondary}>
            {p.hour.slice(0, 2)}时
          </text>
        ))}
        {/* 当前时间指示线 */}
        {points[currentHour] && (
          <line className="coverage-current-line" x1={points[currentHour].x} y1={padY} x2={points[currentHour].x} y2={padY + chartH}
            stroke={SNOWADMIN_THEME.warning} strokeWidth="1.5" strokeDasharray="4,2" opacity="0.7" />
        )}
      </svg>
      <div className="coverage-legend">
        <span className="coverage-legend-item">
          <span className="coverage-legend-dot" style={{ background: SNOWADMIN_THEME.primary }} />
          在岗人数
        </span>
        <span className="coverage-legend-item">
          <span className="coverage-legend-dot" style={{ background: SNOWADMIN_THEME.warning }} />
          当前时段
        </span>
        <span className="coverage-legend-item" style={{ marginLeft: 'auto', color: SNOWADMIN_THEME.textSecondary }}>
          峰值 {maxCount} 人
        </span>
      </div>
    </div>
  );
}

// ===== 7天排班趋势折线图 =====
export function WeeklyLineChart({ data }: { data: { date: string; shift_name: string; count: number }[] }) {
  if (!data || data.length === 0) {
    return <div className="text-center py-8" style={{ color: SNOWADMIN_THEME.textSecondary }}>暂无趋势数据</div>;
  }

  // 按日期聚合总人数
  const dailyMap = new Map<string, number>();
  data.forEach(d => {
    dailyMap.set(d.date, (dailyMap.get(d.date) || 0) + d.count);
  });

  const today = new Date();
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today);
    d.setDate(d.getDate() - 6 + i);
    return d.toISOString().slice(0, 10);
  });

  const values = days.map(d => dailyMap.get(d) || 0);
  const maxVal = Math.max(...values, 1);
  const width = 400, height = 140, padX = 36, padY = 16;
  const chartW = width - padX * 2;
  const chartH = height - padY * 2;

  const points = values.map((v, i) => ({
    x: padX + (i / (values.length - 1)) * chartW,
    y: padY + chartH - (v / maxVal) * chartH,
    value: v,
    date: days[i],
  }));

  // 平滑曲线（贝塞尔）
  const smoothPath = points.map((p, i, arr) => {
    if (i === 0) return `M ${p.x} ${p.y}`;
    const prev = arr[i - 1];
    const cpx = (prev.x + p.x) / 2;
    return `C ${cpx} ${prev.y}, ${cpx} ${p.y}, ${p.x} ${p.y}`;
  }).join(' ');

  const areaPath = smoothPath + ` L ${points[points.length - 1].x} ${padY + chartH} L ${points[0].x} ${padY + chartH} Z`;

  const weekDays = ['日', '一', '二', '三', '四', '五', '六'];

  return (
    <div className="weekly-line-chart">
      <svg viewBox={`0 0 ${width} ${height}`} className="weekly-line-svg" preserveAspectRatio="xMidYMid meet">
        <defs>
          <linearGradient id="weeklyGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={SNOWADMIN_THEME.info} stopOpacity="0.25" />
            <stop offset="100%" stopColor={SNOWADMIN_THEME.info} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {/* 网格 */}
        {[0, 0.5, 1].map((ratio, i) => (
          <line key={i} x1={padX} y1={padY + chartH * (1 - ratio)} x2={padX + chartW} y2={padY + chartH * (1 - ratio)}
            stroke={SNOWADMIN_THEME.border} strokeWidth="0.5" strokeDasharray="2,4" />
        ))}
        {/* 面积 */}
        <path d={areaPath} fill="url(#weeklyGrad)" className="weekly-area-animate" />
        {/* 曲线 */}
        <path d={smoothPath} fill="none" stroke={SNOWADMIN_THEME.info} strokeWidth="2.5" strokeLinecap="round" className="weekly-line-animate" />
        {/* 数据点 */}
        {points.map((p, i) => (
          <g key={i}>
            <circle cx={p.x} cy={p.y} r="4" fill="#fff" stroke={SNOWADMIN_THEME.info} strokeWidth="2" className="weekly-dot-animate" style={{ animationDelay: `${i * 80}ms` }} />
            <text x={p.x} y={p.y - 10} textAnchor="middle" fontSize="9" fontWeight="600" fill={SNOWADMIN_THEME.info}>{p.value}</text>
          </g>
        ))}
        {/* X轴 */}
        {points.map((p, i) => (
          <text key={i} x={p.x} y={height - 2} textAnchor="middle" fontSize="9" fill={SNOWADMIN_THEME.textSecondary}>
            周{weekDays[new Date(p.date + 'T00:00:00').getDay()]}
          </text>
        ))}
      </svg>
    </div>
  );
}

// ===== 主页面 =====
export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [todaySchedules, setTodaySchedules] = useState<Schedule[]>([]);
  const [alerts, setAlerts] = useState<Record<string, any> | null>(null);
  const [weeklyTrend, setWeeklyTrend] = useState<{ trend: any[]; deptDistribution: any[]; recentActivity: any[] } | null>(null);
  const [shiftCoverage, setShiftCoverage] = useState<{ hourly_coverage: { hour: string; count: number; employees: string[] }[] } | null>(null);
  const [workloadStats, setWorkloadStats] = useState<WorkloadStats | null>(null);
  const [workloadTrend, setWorkloadTrend] = useState<WorkloadStats[]>([]);
  const [employeeWorkload, setEmployeeWorkload] = useState<EmployeeWorkloadSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  // 布局排序状态
  const [widgetOrder, setWidgetOrder] = useState<WidgetId[]>(loadOrder);
  const [showLayoutPanel, setShowLayoutPanel] = useState(false);
  const [showLoginConfig, setShowLoginConfig] = useState(false);

  const goFullscreen = useCallback(() => {
    navigate('/dashboard-fullscreen');
  }, [navigate]);

useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const [s, t, a, w, c, wlStats, wlTrend, wlEmployees] = await Promise.all([
          dashboardApi.stats().catch(() => ({ code: -1 })),
          dashboardApi.today().catch(() => ({ code: -1 })),
          dashboardApi.alerts().catch(() => ({ code: -1 })),
          dashboardApi.weeklyTrend().catch(() => ({ code: -1 })),
          dashboardApi.shiftCoverage().catch(() => ({ code: -1 })),
          dashboardApi.workloadStats().catch(() => ({ code: -1 })),
          dashboardApi.workloadTrend().catch(() => ({ code: -1 })),
          dashboardApi.employeeWorkload().catch(() => ({ code: -1 })),
        ]);
        
        // 安全地设置状态，确保data存在
        if (s.code === 0 && (s as ApiResponse<DashboardStats>).data) setStats((s as ApiResponse<DashboardStats>).data || null);
        if (t.code === 0 && (t as ApiResponse<Schedule[]>).data) setTodaySchedules((t as ApiResponse<Schedule[]>).data || []);
        if (a.code === 0 && (a as ApiResponse<Record<string, any>>).data) setAlerts((a as ApiResponse<Record<string, any>>).data || null);
        if (w.code === 0 && (w as ApiResponse<{ trend: any[]; deptDistribution: any[]; recentActivity: any[] }>).data) setWeeklyTrend((w as ApiResponse<{ trend: any[]; deptDistribution: any[]; recentActivity: any[] }>).data || null);
        if (c.code === 0 && (c as ApiResponse<any>).data) setShiftCoverage((c as ApiResponse<any>).data || null);
        if (wlStats.code === 0 && (wlStats as ApiResponse<WorkloadStats>).data) setWorkloadStats((wlStats as ApiResponse<WorkloadStats>).data || null);
        if (wlTrend.code === 0 && (wlTrend as ApiResponse<WorkloadStats[]>).data) setWorkloadTrend((wlTrend as ApiResponse<WorkloadStats[]>).data || []);
        if (wlEmployees.code === 0 && (wlEmployees as ApiResponse<EmployeeWorkloadSummary[]>).data) setEmployeeWorkload((wlEmployees as ApiResponse<EmployeeWorkloadSummary[]>).data || []);
      } catch (error) {
        console.error('Dashboard data loading error:', error);
        // 即使全部失败也不卡住
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const attendanceRate = stats ? (stats.totalEmployees ? Math.round((stats.todaySchedules / stats.totalEmployees) * 100) : 0) : 0;
  const approvalRate = stats ? (stats.pendingLeaves + stats.draftSchedules > 0
    ? Math.round(((stats.pendingLeaves + stats.draftSchedules - stats.pendingLeaves) / (stats.pendingLeaves + stats.draftSchedules)) * 100)
    : 100) : 0;

  const handleMove = useCallback((id: WidgetId, dir: 'up' | 'down') => {
    setWidgetOrder(prev => {
      const idx = prev.indexOf(id);
      if (idx === -1) return prev;
      const newIdx = dir === 'up' ? idx - 1 : idx + 1;
      if (newIdx < 0 || newIdx >= prev.length) return prev;
      const newOrder = [...prev];
      [newOrder[idx], newOrder[newIdx]] = [newOrder[newIdx], newOrder[idx]];
      saveOrder(newOrder);
      return newOrder;
    });
  }, []);

  const handleReset = useCallback(() => {
    setWidgetOrder([...DEFAULT_ORDER]);
    saveOrder(DEFAULT_ORDER);
    Message.success('已恢复默认布局');
  }, []);

  const handleClosePanel = useCallback(() => {
    setShowLayoutPanel(false);
    Message.success('布局已保存');
  }, []);

  // 渲染各个 widget 内容
  const renderWidget = (id: WidgetId) => {
    switch (id) {
      case 'stats':
        return (
          <div id="onboarding-dashboard-stats">
          <Row gutter={16}>
            <Col span={6}>
              <AnimatedStatsCard icon={<IconUser />} title="总员工数" value={stats?.totalEmployees || 0} color="#0052D9" delay={0} />
            </Col>
            <Col span={6}>
              <AnimatedStatsCard icon={<IconCalendar />} title="今日排班" value={stats?.todaySchedules || 0} color="#0594FA" delay={80} />
            </Col>
            <Col span={6}>
              <AnimatedStatsCard icon={<IconFile />} title="待审批" value={stats?.pendingLeaves || 0} color="#E37318" delay={160} />
            </Col>
            <Col span={6}>
              <AnimatedStatsCard icon={<IconBulb />} title="AI排班次数" value={stats?.aiSchedulingCount || 0} color="#8B5CF6" delay={240} />
            </Col>
          </Row>
          </div>
        );

      case 'dataBoard':
        return <div id="onboarding-dashboard-charts"><DataBoard stats={stats} /></div>;

      case 'hourlyCoverage':
        return (
          <Card
            title="24小时人力覆盖"
            bordered
            className="dashboard-animate-in"
            style={{ animationDelay: '340ms' }}
          >
            <HourlyCoverageChart data={shiftCoverage?.hourly_coverage || []} />
          </Card>
        );

      case 'weeklyLine':
        return (
          <Card
            title="排班趋势"
            bordered
            className="dashboard-animate-in"
            style={{ animationDelay: '360ms' }}
          >
            <WeeklyLineChart data={weeklyTrend?.trend || []} />
          </Card>
        );

      case 'todaySchedule':
        return (
          <Card
            title={`今日排班 · 共 ${stats?.totalSchedules ?? 0} 条 / ${stats?.todayUniqueEmployees ?? 0} 人`}
            bordered
            className="dashboard-animate-in"
            style={{ 
              animationDelay: '300ms',
              boxShadow: SNOWADMIN_THEME.cardShadow,
              border: `1px solid ${SNOWADMIN_THEME.border}`
            }}
            actions={[<Button type="text" onClick={() => navigate('/schedules')}>查看全部</Button>]}
          >
            {todaySchedules.length > 0 && (
              <div style={{ marginBottom: 12 }}>
                <ShiftDistribution schedules={todaySchedules} />
              </div>
            )}
            {todaySchedules.length === 0 ? (
              <div className="text-center py-8" style={{ color: SNOWADMIN_THEME.textSecondary }}>
                今日暂无排班
              </div>
            ) : (
              <List className="today-schedule-list">
                {todaySchedules.slice(0, 8).map((s, i) => (
                  <List.Item key={s.id} className="dashboard-animate-in today-schedule-list-item" style={{ animationDelay: `${350 + i * 50}ms` }}>
                    <div className="flex items-center justify-between w-full">
                      <div className="flex items-center gap-2">
                        <div className="w-3 h-3 rounded-full schedule-dot" style={{ background: s.shift_color || SNOWADMIN_THEME.primary }} />
                        <span className="font-medium" style={{ color: SNOWADMIN_THEME.textPrimary }}>{s.user_name}</span>
                        <Tag size="small" style={{ color: SNOWADMIN_THEME.textSecondary }}>{s.shift_name}</Tag>
                      </div>
                      <span className="text-xs" style={{ color: SNOWADMIN_THEME.textSecondary }}>
                        {s.start_time} - {s.end_time}
                      </span>
                    </div>
                  </List.Item>
                ))}
              </List>
            )}
          </Card>
        );

      case 'metrics':
        return (
          <Card
            title="关键指标"
            bordered
            className="dashboard-animate-in"
            style={{ 
              animationDelay: '350ms',
              boxShadow: SNOWADMIN_THEME.cardShadow,
              border: `1px solid ${SNOWADMIN_THEME.border}`
            }}
          >
            <div className="flex justify-around py-2">
              <RingProgress percent={Math.min(attendanceRate, 100)} color={SNOWADMIN_THEME.primary} label="出勤" subLabel="今日出勤率" />
              <RingProgress percent={approvalRate} color={SNOWADMIN_THEME.success} label="审批" subLabel="审批完成率" />
            </div>
          </Card>
        );

      case 'alerts':
        return (
          <Card
            title="待处理事项"
            bordered
            className="dashboard-animate-in"
            style={{ 
              animationDelay: '400ms',
              boxShadow: SNOWADMIN_THEME.cardShadow,
              border: `1px solid ${SNOWADMIN_THEME.border}`
            }}
          >
            <Space direction="vertical" className="w-full">
              {alerts && alerts.pendingLeaves?.length > 0 && (
                <div className="p-3 rounded-lg cursor-pointer hover:opacity-80 alert-card alert-card-warning" onClick={() => navigate('/leaves')}>
                  <div className="flex items-center gap-2 text-sm font-medium" style={{ color: SNOWADMIN_THEME.warning }}>
                    <IconExclamationCircle />
                    请假审批 ({alerts.pendingLeaves.length})
                  </div>
                  {alerts.pendingLeaves.slice(0, 3).map((l: LeaveRequest) => (
                    <div key={l.id} className="mt-1 text-xs" style={{ color: SNOWADMIN_THEME.textSecondary }}>
                      {l.user_name} - {l.type === 'annual' ? '年假' : l.type === 'sick' ? '病假' : '事假'}
                    </div>
                  ))}
                </div>
              )}
              {alerts && alerts.conflicts?.length > 0 && (
                <div className="p-3 rounded-lg cursor-pointer hover:opacity-80 alert-card alert-card-danger" onClick={() => navigate('/ai-assistant')}>
                  <div className="flex items-center gap-2 text-sm font-medium" style={{ color: SNOWADMIN_THEME.error }}>
                    <IconExclamationCircle />
                    排班冲突 ({alerts.conflicts.length})
                  </div>
                  {alerts.conflicts.slice(0, 3).map((c: any, i: number) => (
                    <div key={i} className="mt-1 text-xs" style={{ color: SNOWADMIN_THEME.textSecondary }}>
                      {c.user_name} {c.date} 有{c.shift_count}个班次
                    </div>
                  ))}
                </div>
              )}
              {alerts && alerts.pendingSwaps?.length > 0 && (
                <div className="p-3 rounded-lg cursor-pointer hover:opacity-80 alert-card alert-card-info" onClick={() => navigate('/schedules')}>
                  <div className="flex items-center gap-2 text-sm font-medium" style={{ color: SNOWADMIN_THEME.primary }}>
                    <IconCalendar />
                    换班请求 ({alerts.pendingSwaps.length})
                  </div>
                  {alerts.pendingSwaps.slice(0, 3).map((s: any, i: number) => (
                    <div key={i} className="mt-1 text-xs" style={{ color: SNOWADMIN_THEME.textSecondary }}>
                      {s.requester_name} → {s.target_name}
                    </div>
                  ))}
                </div>
              )}
              {(!alerts?.pendingLeaves?.length && !alerts?.conflicts?.length && !alerts?.pendingSwaps?.length) && (
                <div className="text-center py-4" style={{ color: SNOWADMIN_THEME.textSecondary }}>
                  暂无待处理事项
                </div>
              )}
            </Space>
          </Card>
        );

      case 'weeklyHeatmap':
        return (
          <Card
            title="本周趋势热力图"
            bordered
            className="dashboard-animate-in"
            style={{ 
              animationDelay: '400ms',
              boxShadow: SNOWADMIN_THEME.cardShadow,
              border: `1px solid ${SNOWADMIN_THEME.border}`
            }}
          >
            {weeklyTrend?.trend?.length ? (
              <WeeklyHeatmap data={weeklyTrend.trend} />
            ) : (
              <div className="text-center py-8" style={{ color: SNOWADMIN_THEME.textSecondary }}>
                暂无本周排班数据
              </div>
            )}
          </Card>
        );

      case 'deptRadar':
        return (
          <Card
            title="部门人员雷达"
            bordered
            className="dashboard-animate-in"
            style={{ 
              animationDelay: '420ms',
              boxShadow: SNOWADMIN_THEME.cardShadow,
              border: `1px solid ${SNOWADMIN_THEME.border}`
            }}
          >
            {weeklyTrend?.deptDistribution?.length ? (
              <DeptRadar data={weeklyTrend.deptDistribution} />
            ) : (
              <div className="text-center py-8" style={{ color: SNOWADMIN_THEME.textSecondary }}>
                暂无部门数据
              </div>
            )}
          </Card>
        );

      case 'activityFeed':
        return (
          <Card
            title="最近动态"
            bordered
            className="dashboard-animate-in"
            style={{ 
              animationDelay: '500ms',
              boxShadow: SNOWADMIN_THEME.cardShadow,
              border: `1px solid ${SNOWADMIN_THEME.border}`
            }}
          >
            {weeklyTrend?.recentActivity?.length ? (
              <ActivityFeed data={weeklyTrend.recentActivity} />
            ) : (
              <div className="text-center py-8" style={{ color: SNOWADMIN_THEME.textSecondary }}>
                暂无最近动态
              </div>
            )}
          </Card>
        );

      case 'workloadData':
        return (
          <Card
            title="工作量数据"
            bordered
            className="dashboard-animate-in"
            style={{ 
              animationDelay: '500ms',
              boxShadow: SNOWADMIN_THEME.cardShadow,
              border: `1px solid ${SNOWADMIN_THEME.border}`
            }}
          >
            <div className="space-y-6">
              {/* 工作量统计卡片 */}
              <div className="grid grid-cols-4 gap-4">
                <div className="bg-blue-50 p-4 rounded-lg workload-stat-card" style={{ boxShadow: '0 2px 8px rgba(0,0,0,0.05)' }}>
                  <div className="text-sm text-blue-600 mb-1">总Case数</div>
                  <div className="text-2xl font-bold text-blue-800">
                    {workloadStats?.total_cases || 0}
                  </div>
                </div>
                <div className="bg-green-50 p-4 rounded-lg workload-stat-card" style={{ boxShadow: '0 2px 8px rgba(0,0,0,0.05)' }}>
                  <div className="text-sm text-green-600 mb-1">平均/员工</div>
                  <div className="text-2xl font-bold text-green-800">
                    {Number(workloadStats?.avg_cases_per_employee)?.toFixed(1) || '0.0'}
                  </div>
                </div>
                <div className="bg-orange-50 p-4 rounded-lg workload-stat-card" style={{ boxShadow: '0 2px 8px rgba(0,0,0,0.05)' }}>
                  <div className="text-sm text-orange-600 mb-1">忙碌员工数</div>
                  <div className="text-2xl font-bold text-orange-800">
                    {workloadStats?.total_employees || 0}
                  </div>
                </div>
                <div className="bg-purple-50 p-4 rounded-lg workload-stat-card" style={{ boxShadow: '0 2px 8px rgba(0,0,0,0.05)' }}>
                  <div className="text-sm text-purple-600 mb-1">高负载占比</div>
                  <div className="text-2xl font-bold text-purple-800">
                    {workloadStats?.busy_distribution?.high 
                      ? Math.round((workloadStats.busy_distribution.high / workloadStats.total_employees) * 100) 
                      : 0}%
                  </div>
                </div>
              </div>

              {/* 趋势图表 */}
              <div className="bg-gray-50 p-4 rounded-lg" style={{ boxShadow: '0 2px 8px rgba(0,0,0,0.05)' }}>
                <div className="text-sm font-medium text-gray-700 mb-3">最近7天工作量趋势</div>
                <div className="h-32">
                  {workloadTrend?.length ? (
                    <svg viewBox="0 0 400 120" className="w-full h-full workload-trend-svg">
                      <defs>
                        <linearGradient id="workloadGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={SNOWADMIN_THEME.info} stopOpacity="0.3" />
                          <stop offset="100%" stopColor={SNOWADMIN_THEME.info} stopOpacity="0.02" />
                        </linearGradient>
                      </defs>
                      {/* 网格线 */}
                      {[0, 0.5, 1].map((ratio, i) => (
                        <line 
                          key={i} 
                          x1="40" y1={80 - ratio * 60} x2="380" y2={80 - ratio * 60}
                          stroke={SNOWADMIN_THEME.border} strokeWidth="1" strokeDasharray="2,2" 
                        />
                      ))}
                      {/* 面积 */}
                      <path 
                        className="workload-area"
                        d={workloadTrend.map((d, i) => {
                          const x = 40 + (i / Math.max(workloadTrend.length - 1, 1)) * 340;
                          const y = 80 - (d.total_cases / (Math.max(...workloadTrend.map(t => t.total_cases), 1)) * 60);
                          return `${i === 0 ? 'M' : 'L'} ${x} ${y}`;
                        }).join(' ') + ' L 380 80 L 40 80 Z'}
                        fill="url(#workloadGrad)" 
                      />
                      {/* 线条 */}
                      <path 
                        className="workload-line"
                        d={workloadTrend.map((d, i) => {
                          const x = 40 + (i / Math.max(workloadTrend.length - 1, 1)) * 340;
                          const y = 80 - (d.total_cases / (Math.max(...workloadTrend.map(t => t.total_cases), 1)) * 60);
                          return `${i === 0 ? 'M' : 'L'} ${x} ${y}`;
                        }).join(' ')}
                        fill="none" stroke={SNOWADMIN_THEME.info} strokeWidth="2" strokeLinecap="round" 
                      />
                      {/* 数据点 */}
                      {workloadTrend.map((d, i) => {
                        const x = 40 + (i / Math.max(workloadTrend.length - 1, 1)) * 340;
                        const y = 80 - (d.total_cases / (Math.max(...workloadTrend.map(t => t.total_cases), 1)) * 60);
                        return (
                          <circle key={i} className="workload-dot" cx={x} cy={y} r="3" fill={SNOWADMIN_THEME.info}
                            style={{ animationDelay: `${0.5 + i * 0.12}s` }} />
                        );
                      })}
                      {/* X轴标签 */}
                      {workloadTrend.map((d, i) => {
                        const x = 40 + (i / Math.max(workloadTrend.length - 1, 1)) * 340;
                        return (
                          <text key={i} x={x} y="100" textAnchor="middle" fontSize="10" fill={SNOWADMIN_THEME.textSecondary}>
                            {d.date.slice(5)}
                          </text>
                        );
                      })}
                    </svg>
                  ) : (
                    <div className="text-center text-gray-500">暂无工作量数据</div>
                  )}
                </div>
              </div>

              {/* 员工工作量排名 */}
              <div className="bg-gray-50 p-4 rounded-lg" style={{ boxShadow: '0 2px 8px rgba(0,0,0,0.05)' }}>
                <div className="text-sm font-medium text-gray-700 mb-3">员工工作量排名（Top 5）</div>
                <div className="space-y-2">
                  {employeeWorkload?.length ? (
                    employeeWorkload.slice(0, 5).map((employee, i) => (
                      <div key={i} className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium w-6">{i + 1}.</span>
                          <span className="text-sm">{employee.user_name}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium">{employee.total_cases} Cases</span>
                          <span className="text-xs px-2 py-1 bg-blue-100 text-blue-700 rounded">
                            {employee.avg_busy_level}
                          </span>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="text-center text-gray-500">暂无员工工作量数据</div>
                  )}
                </div>
              </div>
            </div>
          </Card>
        );

      case 'quickActions':
        return (
          <div id="onboarding-dashboard-actions">
          <Card
            title="快捷操作"
            bordered
            className="dashboard-animate-in"
            style={{ 
              animationDelay: '450ms',
              boxShadow: SNOWADMIN_THEME.cardShadow,
              border: `1px solid ${SNOWADMIN_THEME.border}`
            }}
          >
            <div className="quick-actions-grid">
              <QuickActionCard icon={<IconBulb />} title="AI智能排班" desc="自动生成最优排班方案" color={SNOWADMIN_THEME.info} onClick={() => navigate('/ai-assistant')} delay={500} />
              <QuickActionCard icon={<IconCalendar />} title="排班管理" desc="查看与编辑排班表" color={SNOWADMIN_THEME.primary} onClick={() => navigate('/schedules')} delay={550} />
              <QuickActionCard icon={<IconFile />} title="审批请假" desc="处理员工请假申请" color={SNOWADMIN_THEME.warning} onClick={() => navigate('/leaves')} delay={600} />
              <QuickActionCard icon={<IconUp />} title="排班模板" desc="管理与复用排班模板" color={SNOWADMIN_THEME.info} onClick={() => navigate('/templates')} delay={650} />
              <QuickActionCard icon={<IconUser />} title="员工管理" desc="管理员工信息与角色" color={SNOWADMIN_THEME.success} onClick={() => navigate('/employees')} delay={700} />
              <QuickActionCard icon={<IconClockCircle />} title="班次管理" desc="配置班次时间与规则" color={SNOWADMIN_THEME.error} onClick={() => navigate('/shifts')} delay={750} />
            </div>
          </Card>
          </div>
        );

      default:
        return null;
    }
  };

  // 根据 widgetOrder 按行分组渲染
  // 规则: row='full' 独占一行，row='left' 和下一个 row='right' 合并一行
  const renderLayout = () => {
    const rows: React.ReactNode[] = [];
    let i = 0;
    let rowIdx = 0;

    while (i < widgetOrder.length) {
      const id = widgetOrder[i];
      const config = WIDGET_MAP[id];

      if (!config) {
        i++;
        continue;
      }

      if (config.row === 'full') {
        rows.push(
          <div key={id} style={{ animationDelay: `${rowIdx * 80}ms` }} className="dashboard-animate-in">
            {renderWidget(id)}
          </div>
        );
        rowIdx++;
        i++;
      } else if (config.row === 'left') {
        // 找配对的 right
        const rightId = widgetOrder[i + 1];
        const rightConfig = rightId ? WIDGET_MAP[rightId] : null;

        rows.push(
          <Row key={`${id}-${rightId || 'solo'}`} gutter={16}>
            <Col span={16}>
              <div className="dashboard-animate-in" style={{ animationDelay: `${rowIdx * 80}ms` }}>
                {renderWidget(id)}
              </div>
            </Col>
            <Col span={8}>
              {rightConfig?.row === 'right' ? (
                <div className="space-y-4">
                  <div className="dashboard-animate-in" style={{ animationDelay: `${rowIdx * 80 + 40}ms` }}>
                    {renderWidget(rightId!)}
                  </div>
                  {/* 检查下一个是否也是 right */}
                  {widgetOrder[i + 2] && WIDGET_MAP[widgetOrder[i + 2]]?.row === 'right' && (
                    <div className="dashboard-animate-in" style={{ animationDelay: `${rowIdx * 80 + 80}ms` }}>
                      {renderWidget(widgetOrder[i + 2])}
                    </div>
                  )}
                </div>
              ) : null}
            </Col>
          </Row>
        );
        rowIdx++;
        // 跳过已渲染的 right
        if (rightConfig?.row === 'right') {
          i += 2;
          // 如果第3个也是right，跳过3个
          if (widgetOrder[i] && WIDGET_MAP[widgetOrder[i]]?.row === 'right') {
            i += 1;
          }
        } else {
          i += 1;
        }
      } else if (config.row === 'right') {
        // 孤立的 right — 收集连续的所有 right，渲染为全宽列
        const rightItems: WidgetId[] = [];
        while (i < widgetOrder.length) {
          const wId = widgetOrder[i];
          const wCfg = WIDGET_MAP[wId];
          if (!wCfg || wCfg.row !== 'right') break;
          rightItems.push(wId);
          i++;
        }
        if (rightItems.length > 0) {
          rows.push(
            <Row key={`rights-${rightItems.join('-')}`} gutter={16}>
              {rightItems.map((rid, ri) => (
                <Col key={rid} span={Math.floor(24 / rightItems.length)}>
                  <div className="dashboard-animate-in" style={{ animationDelay: `${rowIdx * 80 + ri * 40}ms` }}>
                    {renderWidget(rid)}
                  </div>
                </Col>
              ))}
            </Row>
          );
          rowIdx++;
        }
      }
    }

    return rows;
  };

  if (loading) return <div className="flex items-center justify-center h-64"><Spin size={60} /></div>;

  return (
    <div className="space-y-4 dashboard-page">
      {/* 头部 */}
      <div className="dashboard-header">
        <div>
          <h2 className="text-xl font-bold" style={{ color: SNOWADMIN_THEME.textPrimary }}>仪表盘</h2>
          <p className="text-sm mt-1" style={{ color: SNOWADMIN_THEME.textSecondary }}>
            欢迎回来，以下是你今天的排班概览
          </p>
        </div>
        <div className="dashboard-header-actions">
          <LiveClock />
          <Button
            type="outline"
            icon={<IconSettings />}
            onClick={() => { setShowLoginConfig(prev => !prev); setShowLayoutPanel(false); }}
            size="small"
            style={{ borderColor: SNOWADMIN_THEME.border, color: SNOWADMIN_THEME.textPrimary }}
          >
            登录页配置
          </Button>
          <Button
            type="outline"
            icon={<IconApps />}
            onClick={() => { setShowLayoutPanel(prev => !prev); setShowLoginConfig(false); }}
            size="small"
            style={{ borderColor: SNOWADMIN_THEME.border, color: SNOWADMIN_THEME.textPrimary }}
          >
            自定义布局
          </Button>
          <Button
            type="outline"
            icon={<IconFullscreen />}
            onClick={goFullscreen}
            size="small"
            style={{ borderColor: SNOWADMIN_THEME.border, color: SNOWADMIN_THEME.textPrimary }}
          >
            大屏模式
          </Button>
        </div>
      </div>

      {/* 排序面板 */}
      {showLayoutPanel && (
        <LayoutPanel
          order={widgetOrder}
          onMove={handleMove}
          onReset={handleReset}
          onClose={handleClosePanel}
        />
      )}

      {/* 登录页配置面板 */}
      {showLoginConfig && (
        <LoginConfigPanel onClose={() => setShowLoginConfig(false)} />
      )}

      {/* 按排序渲染内容 */}
      {renderLayout()}
    </div>
  );
}
