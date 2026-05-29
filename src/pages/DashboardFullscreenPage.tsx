import React, { useEffect, useState, useRef, useCallback } from 'react';
import type { WorkloadStats, EmployeeWorkloadSummary, DashboardStats, Schedule, ApiResponse } from '../types';
import { dashboardApi } from '../api';
import { useNavigate } from 'react-router-dom';
import {
  AreaChart, Area, BarChart, Bar, LineChart, Line,
  RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  Legend, ComposedChart, PieChart, Pie, Cell
} from 'recharts';
import './dashboard-fullscreen.css';

// ===== 类型定义 =====
interface HourlyPoint { hour: string; count: number; employees: string[]; }
interface WeeklyTrendPoint { date: string; day_of_week: string; shifts: Record<string, number>; total: number; }
interface DeptPoint { name: string; value: number; }
interface ActivityItem { type: string; user: string; target: string; time: string; detail?: string; }

// ===== 常量 =====
const CHART_COLORS = ['#4F6EF7', '#06B6D4', '#22C55E', '#F59E0B', '#EF4444', '#8B5CF6', '#F97316', '#EC4899'];
const HEATMAP_COLORS = ['#E8EDF5', '#C5D0F0', '#9EB3EB', '#7895E6', '#5278E1', '#4F6EF7', '#3B54D4', '#2E40A8'];
const STORAGE_THEME_KEY = 'dfs-theme';

// ===== Hooks =====
function useCountUp(target: number, duration: number = 800, enabled: boolean = true): number {
  const [count, setCount] = useState(0);
  const rafRef = useRef<number>(0);
  const startRef = useRef<number>(0);
  const startValRef = useRef(0);

  useEffect(() => {
    if (!enabled || target === undefined || target === null) { setCount(0); return; }
    const startVal = startValRef.current;
    const diff = target - startVal;
    if (Math.abs(diff) < 0.5) { setCount(target); return; }
    startRef.current = performance.now();

    const animate = (now: number) => {
      const elapsed = now - startRef.current;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setCount(Math.round(startVal + diff * eased));
      if (progress < 1) rafRef.current = requestAnimationFrame(animate);
    };

    rafRef.current = requestAnimationFrame(animate);
    return () => { cancelAnimationFrame(rafRef.current); startValRef.current = count; };
  }, [target, duration, enabled]);

  return count;
}

// ===== 实时时钟 =====
function LiveClock() {
  const [time, setTime] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    <div className="dfs-clock">
      {time.getFullYear()}-{pad(time.getMonth() + 1)}-{pad(time.getDate())}&nbsp;
      {pad(time.getHours())}:{pad(time.getMinutes())}:{pad(time.getSeconds())}
    </div>
  );
}

// ===== 统计卡片 =====
function StatCard({ icon, title, value, color, delay }: {
  icon: string; title: string; value: number; color: 'accent' | 'cyan' | 'warning' | 'purple'; delay: number;
}) {
  const [visible, setVisible] = useState(false);
  useEffect(() => { const t = setTimeout(() => setVisible(true), delay); return () => clearTimeout(t); }, [delay]);
  const count = useCountUp(visible ? value : 0, 600, visible);

  return (
    <div className="dfs-stat-card">
      <div className={`dfs-stat-icon ${color}`}>{icon}</div>
      <div className="dfs-stat-info">
        <div className="dfs-stat-value">{count}</div>
        <div className="dfs-stat-label">{title}</div>
      </div>
    </div>
  );
}

// ===== 环形进度条 =====
function RingProgress({ percent, color, label, size = 64 }: {
  percent: number; color: string; label: string; size?: number;
}) {
  const stroke = 5;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const [visible, setVisible] = useState(false);
  useEffect(() => { const t = setTimeout(() => setVisible(true), 200); return () => clearTimeout(t); }, []);
  const offset = circumference - (visible ? Math.min(percent, 100) / 100 : 0) * circumference;

  return (
    <div className="dfs-ring">
      <div className="dfs-ring-outer" style={{ width: size, height: size }}>
        <svg className="dfs-ring-svg" viewBox={`0 0 ${size} ${size}`} width={size} height={size}>
          <circle className="dfs-ring-track" cx={size / 2} cy={size / 2} r={radius} />
          <circle className="dfs-ring-fill" cx={size / 2} cy={size / 2} r={radius}
            stroke={color}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
          />
        </svg>
        <div className="dfs-ring-center">
          <span className="dfs-ring-value" style={{ color }}>{percent}%</span>
          <span className="dfs-ring-label">{label}</span>
        </div>
      </div>
    </div>
  );
}

// ===== 24h人力覆盖 — AreaChart (Recharts) =====
function HourlyCoverageChart({ data }: { data: HourlyPoint[] }) {
  if (!data || data.length === 0) {
    return <div className="dfs-schedule-empty">暂无覆盖数据</div>;
  }
  const chartData = data.map(d => ({ hour: d.hour, count: Number(d.count) || 0 }));

  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
        <defs>
          <linearGradient id="coverGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={CHART_COLORS[0]} stopOpacity={0.3} />
            <stop offset="100%" stopColor={CHART_COLORS[0]} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="hour" tick={{ fontSize: 10 }} interval={2} />
        <YAxis tick={{ fontSize: 10 }} allowDecimals={false} width={28} />
        <Tooltip
          contentStyle={{ borderRadius: 8, border: '1px solid var(--dfs-panel-border)', fontSize: 12 }}
          formatter={(v: number) => [`${v} 人`, '在岗人数']}
        />
        <Area type="monotone" dataKey="count" stroke={CHART_COLORS[0]} strokeWidth={2}
          fill="url(#coverGrad)" animationDuration={1000} animationEasing="ease-out"
          dot={{ r: 3, fill: CHART_COLORS[0], strokeWidth: 0 }}
          activeDot={{ r: 5, stroke: CHART_COLORS[0], strokeWidth: 2, fill: '#fff' }}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

// ===== 排班趋势 — LineChart (Recharts) =====
function WeeklyLineChart({ data }: { data: WeeklyTrendPoint[] }) {
  if (!data || data.length === 0) {
    return <div className="dfs-schedule-empty">暂无趋势数据</div>;
  }
  const chartData = data.map(d => ({ ...d, total: Number(d.total) || 0 }));

  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={chartData} margin={{ top: 4, right: 4, left: -12, bottom: 0 }}>
        <defs>
          <linearGradient id="trendGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={CHART_COLORS[1]} stopOpacity={0.25} />
            <stop offset="100%" stopColor={CHART_COLORS[1]} stopOpacity={0.01} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="day_of_week" tick={{ fontSize: 10 }} />
        <YAxis tick={{ fontSize: 10 }} allowDecimals={false} width={24} />
        <Tooltip
          contentStyle={{ borderRadius: 8, border: '1px solid var(--dfs-panel-border)', fontSize: 12 }}
          formatter={(v: number) => [`${v}`, '排班数']}
        />
        <Area type="monotone" dataKey="total" stroke={CHART_COLORS[1]} strokeWidth={2}
          fill="url(#trendGrad)" animationDuration={1000}
          dot={{ r: 3, fill: CHART_COLORS[1], strokeWidth: 0 }}
          activeDot={{ r: 5, stroke: CHART_COLORS[1], strokeWidth: 2, fill: '#fff' }}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

// ===== 部门人员 — RadarChart (Recharts) =====
function DeptRadar({ data }: { data: DeptPoint[] }) {
  if (!data || data.length === 0) {
    return <div className="dfs-schedule-empty">暂无部门数据</div>;
  }
  const chartData = data.map(d => ({ name: d.name, value: Number(d.value) || 0 }));
  const maxVal = Math.max(...chartData.map(d => d.value), 1);

  return (
    <ResponsiveContainer width="100%" height={180}>
      <RadarChart data={chartData} margin={{ top: 4, right: 20, bottom: 4, left: 20 }}>
        <PolarGrid stroke="var(--dfs-chart-grid)" />
        <PolarAngleAxis dataKey="name" tick={{ fontSize: 10, fill: 'var(--dfs-text-tertiary)' }} />
        <PolarRadiusAxis angle={30} domain={[0, maxVal]} tick={{ fontSize: 9, fill: 'var(--dfs-text-tertiary)' }} axisLine={false} />
        <Radar name="人数" dataKey="value" stroke={CHART_COLORS[4]} fill={CHART_COLORS[4]} fillOpacity={0.15}
          strokeWidth={2} animationDuration={1000}
          dot={{ r: 3, fill: CHART_COLORS[4], strokeWidth: 0 }}
        />
      </RadarChart>
    </ResponsiveContainer>
  );
}

// ===== 工作量趋势 — AreaChart (Recharts) =====
function WorkloadTrendChart({ data }: { data: WorkloadStats[] }) {
  if (!data || data.length === 0) {
    return <div className="dfs-schedule-empty">暂无工作量趋势</div>;
  }
  const chartData = data.map(d => ({
    date: d.date?.slice(5) || d.date,
    cases: Number(d.total_cases) || 0,
    employees: Number(d.total_employees) || 0,
    avg: Number(d.avg_cases_per_employee) || 0,
  }));

  return (
    <ResponsiveContainer width="100%" height={110}>
      <ComposedChart data={chartData} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="date" tick={{ fontSize: 10 }} />
        <YAxis yAxisId="left" tick={{ fontSize: 10 }} width={28} allowDecimals={false} />
        <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10 }} width={28} allowDecimals={false} />
        <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid var(--dfs-panel-border)', fontSize: 12 }} />
        <Bar yAxisId="left" dataKey="cases" fill={CHART_COLORS[0]} fillOpacity={0.7} radius={[4, 4, 0, 0]}
          barSize={16} animationDuration={800} name="总量" />
        <Line yAxisId="right" type="monotone" dataKey="avg" stroke={CHART_COLORS[3]} strokeWidth={2}
          dot={{ r: 3 }} animationDuration={800} name="人均" />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

// ===== 员工工作量排名 — BarChart (Recharts) =====
function EmployeeWorkloadBar({ data }: { data: EmployeeWorkloadSummary[] }) {
  if (!data || data.length === 0) {
    return <div className="dfs-schedule-empty">暂无员工数据</div>;
  }
  const chartData = [...data].slice(0, 8).map(d => ({
    name: d.user_name?.length > 4 ? d.user_name.slice(0, 4) + '...' : d.user_name,
    cases: Number(d.total_cases) || 0,
    fullName: d.user_name,
  }));

  return (
    <ResponsiveContainer width="100%" height={140}>
      <BarChart data={chartData} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" horizontal={false} />
        <XAxis type="number" tick={{ fontSize: 10 }} allowDecimals={false} />
        <YAxis type="category" dataKey="name" tick={{ fontSize: 10 }} width={40} />
        <Tooltip
          contentStyle={{ borderRadius: 8, border: '1px solid var(--dfs-panel-border)', fontSize: 12 }}
          formatter={(v: number, _: string, props: any) => [`${v} cases`, props.payload.fullName]}
        />
        <Bar dataKey="cases" radius={[0, 4, 4, 0]} barSize={14} animationDuration={800}>
          {chartData.map((_, i) => (
            <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

// ===== 班次分布 — PieChart (Recharts) 动态饼图 =====
function ShiftPieChart({ schedules }: { schedules: Schedule[] }) {
  const dist: Record<string, number> = {};
  schedules.forEach(s => {
    const name = s.shift_name || '未知';
    dist[name] = (dist[name] || 0) + 1;
  });
  const chartData = Object.entries(dist).map(([name, value]) => ({ name, value }));
  if (chartData.length === 0) return null;

  return (
    <div style={{ height: 80, marginBottom: 6 }}>
      <ResponsiveContainer width="100%" height={80}>
        <PieChart>
          <Pie data={chartData} cx="50%" cy="50%" innerRadius={20} outerRadius={35}
            paddingAngle={2} dataKey="value" animationDuration={800}>
            {chartData.map((_, i) => (
              <Cell key={i} fill={schedules.find(s => s.shift_name === chartData[i].name)?.shift_color || CHART_COLORS[i % CHART_COLORS.length]} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={{ borderRadius: 8, border: '1px solid var(--dfs-panel-border)', fontSize: 12 }}
            formatter={(v: number, name: string) => [`${v} 人`, name]}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

// ===== 本周热力图 (自定义表格) =====
function WeeklyHeatmap({ data }: { data: WeeklyTrendPoint[] }) {
  if (!data || data.length === 0) {
    return <div className="dfs-schedule-empty">暂无热力图数据</div>;
  }

  const shiftNames = new Set<string>();
  data.forEach(d => Object.keys(d.shifts || {}).forEach(k => shiftNames.add(k)));
  const shifts = Array.from(shiftNames);
  const today = new Date();

  const getColor = (val: number, max: number): string => {
    if (val === 0) return '';
    const ratio = Math.min(val / Math.max(max, 1), 1);
    const idx = Math.floor(ratio * (HEATMAP_COLORS.length - 1));
    return HEATMAP_COLORS[Math.min(idx, HEATMAP_COLORS.length - 1)];
  };

  const maxVal = Math.max(1, ...data.flatMap(d => Object.values(d.shifts || {}).map(Number)));

  return (
    <table className="dfs-heatmap-table">
      <thead>
        <tr>
          <th></th>
          {data.map((d, i) => {
            const date = new Date(d.date);
            const isToday = date.toDateString() === today.toDateString();
            return (
              <th key={i} className={isToday ? 'dfs-heatmap-today' : ''}>
                <div style={{ fontWeight: isToday ? 700 : 400, color: isToday ? 'var(--dfs-accent)' : undefined }}>
                  {d.day_of_week}
                </div>
                <div style={{ fontSize: 9 }}>{d.date?.slice(5)}</div>
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody>
        {shifts.map((shift, si) => (
          <tr key={si}>
            <td className="dfs-heatmap-label"><span>{shift}</span></td>
            {data.map((d, di) => {
              const val = Number(d.shifts?.[shift]) || 0;
              const bg = getColor(val, maxVal);
              const isToday = new Date(d.date).toDateString() === today.toDateString();
              return (
                <td key={di}>
                  <div className={`dfs-heatmap-cell-inner ${val === 0 ? 'empty' : ''} ${isToday ? 'dfs-heatmap-today' : ''}`}
                    style={val > 0 ? { background: bg } : {}}
                    title={`${shift}: ${val}人`}>
                    {val > 0 ? val : ''}
                  </div>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ===== 活动时间线 =====
function ActivityFeed({ data }: { data: ActivityItem[] }) {
  if (!data || data.length === 0) {
    return <div className="dfs-schedule-empty">暂无动态</div>;
  }
  return (
    <div className="dfs-activity-list">
      {data.slice(0, 6).map((item, i) => (
        <div key={i} className="dfs-activity-item">
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span className="dfs-activity-user">{item.user}</span>
            <span className="dfs-activity-time">{item.time?.slice(11, 16) || item.time}</span>
          </div>
          <div className="dfs-activity-action">{item.target}</div>
          {item.detail && <div className="dfs-activity-detail">{item.detail}</div>}
        </div>
      ))}
    </div>
  );
}

// ===== 统计信息行 =====
function StatsRow({ stats }: { stats: DashboardStats | null }) {
  const cards = [
    { icon: '👥', title: '总员工数', value: stats?.totalEmployees || 0, color: 'accent' as const, delay: 0 },
    { icon: '📅', title: '今日排班', value: stats?.todaySchedules || 0, color: 'cyan' as const, delay: 80 },
    { icon: '⏳', title: '待审批', value: stats?.pendingLeaves || 0, color: 'warning' as const, delay: 160 },
    { icon: '🤖', title: 'AI排班次数', value: stats?.aiSchedulingCount || 0, color: 'purple' as const, delay: 240 },
  ];

  return (
    <div className="dfs-stats-grid">
      {cards.map((card, i) => (
        <StatCard key={i} {...card} />
      ))}
    </div>
  );
}

// ===== 待处理事项 =====
function AlertsCard({ alerts }: { alerts: Record<string, any> | null }) {
  if (!alerts) return null;
  const items: { icon: string; cls: string; text: string; count: number }[] = [];
  if (alerts.pending_leaves > 0) items.push({
    icon: '⚠️', cls: 'warning', text: '请假待审批', count: alerts.pending_leaves
  });
  if (alerts.pending_swaps > 0) items.push({
    icon: '🔄', cls: 'warning', text: '换班请求', count: alerts.pending_swaps
  });
  if (alerts.draft_schedules > 0) items.push({
    icon: '📝', cls: 'warning', text: '草稿排班', count: alerts.draft_schedules
  });
  if (alerts.conflicts > 0) items.push({
    icon: '🔴', cls: 'danger', text: '排班冲突', count: alerts.conflicts
  });

  if (items.length === 0) return <div className="dfs-alert-empty">✅ 暂无不正常的事项</div>;

  return (
    <div className="dfs-alert-list">
      {items.map((item, i) => (
        <div key={i} className="dfs-alert-item">
          <span className={`dfs-alert-icon ${item.cls}`}>{item.icon}</span>
          <div className="dfs-alert-content">
            <div className="dfs-alert-text">{item.text}</div>
            <div className="dfs-alert-count">{item.count} 条待处理</div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ===== 主组件 =====
export default function DashboardFullscreenPage() {
  const navigate = useNavigate();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [todaySchedules, setTodaySchedules] = useState<Schedule[]>([]);
  const [alerts, setAlerts] = useState<Record<string, any> | null>(null);
  const [weeklyTrend, setWeeklyTrend] = useState<{
    trend: WeeklyTrendPoint[]; deptDistribution: DeptPoint[]; recentActivity: ActivityItem[];
  } | null>(null);
  const [shiftCoverage, setShiftCoverage] = useState<{
    hourly_coverage: HourlyPoint[];
  } | null>(null);
  const [workloadStats, setWorkloadStats] = useState<WorkloadStats | null>(null);
  const [workloadTrend, setWorkloadTrend] = useState<WorkloadStats[]>([]);
  const [employeeWorkload, setEmployeeWorkload] = useState<EmployeeWorkloadSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try { return (localStorage.getItem(STORAGE_THEME_KEY) as 'light' | 'dark') || 'light'; }
    catch { return 'light'; }
  });

  // 主题切换
  const toggleTheme = useCallback(() => {
    setTheme(t => {
      const next = t === 'light' ? 'dark' : 'light';
      localStorage.setItem(STORAGE_THEME_KEY, next);
      return next;
    });
  }, []);

  // 自动全屏
  useEffect(() => {
    const enterFS = () => { document.documentElement.requestFullscreen().catch(() => {}); };
    const t = setTimeout(enterFS, 200);
    return () => clearTimeout(t);
  }, []);

  // 监听退出全屏
  useEffect(() => {
    const handler = () => { if (!document.fullscreenElement) navigate('/'); };
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, [navigate]);

  // 退出大屏
  const exitFullscreen = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => navigate('/'));
    else navigate('/');
  }, [navigate]);

  // 数据加载
  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [s, t, a, w, c, wlStats, wlTrend, wlEmployees] = await Promise.all([
        dashboardApi.stats().catch(() => ({ code: -1 } as ApiResponse<any>)),
        dashboardApi.today().catch(() => ({ code: -1 } as ApiResponse<any>)),
        dashboardApi.alerts().catch(() => ({ code: -1 } as ApiResponse<any>)),
        dashboardApi.weeklyTrend().catch(() => ({ code: -1 } as ApiResponse<any>)),
        dashboardApi.shiftCoverage?.().catch(() => ({ code: -1 } as ApiResponse<any>)) ?? Promise.resolve({ code: -1 } as ApiResponse<any>),
        dashboardApi.workloadStats?.().catch(() => ({ code: -1 } as ApiResponse<any>)) ?? Promise.resolve({ code: -1 } as ApiResponse<any>),
        dashboardApi.workloadTrend?.().catch(() => ({ code: -1 } as ApiResponse<any>)) ?? Promise.resolve({ code: -1 } as ApiResponse<any>),
        dashboardApi.employeeWorkload?.().catch(() => ({ code: -1 } as ApiResponse<any>)) ?? Promise.resolve({ code: -1 } as ApiResponse<any>),
      ]);

      if (s.code === 0 && s.data) setStats(s.data as DashboardStats);
      if (t.code === 0 && t.data) setTodaySchedules(t.data as Schedule[]);
      if (a.code === 0 && a.data) setAlerts(a.data as Record<string, any>);
      if (w.code === 0 && w.data) setWeeklyTrend(w.data as any);
      if (c.code === 0 && c.data) setShiftCoverage(c.data as any);
      if (wlStats.code === 0 && wlStats.data) setWorkloadStats(wlStats.data as WorkloadStats);
      if (wlTrend.code === 0 && wlTrend.data) setWorkloadTrend(wlTrend.data as WorkloadStats[]);
      if (wlEmployees.code === 0 && wlEmployees.data) setEmployeeWorkload(wlEmployees.data as EmployeeWorkloadSummary[]);
    } catch (error) {
      console.error('Dashboard fullscreen data loading error:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  // 摘要信息
  const summaryLines: string[] = [];
  if (stats) {
    const attendRate = stats.totalEmployees > 0 ? Math.round((stats.todaySchedules / stats.totalEmployees) * 100) : 0;
    summaryLines.push(`出勤率 ${attendRate}%`);
    if (stats.todayUniqueEmployees) summaryLines.push(`在岗 ${stats.todayUniqueEmployees} 人`);
    if (alerts?.pending_leaves) summaryLines.push(`待审批 ${alerts.pending_leaves} 项`);
    if (stats.aiSchedulingCount) summaryLines.push(`AI ${stats.aiSchedulingCount} 次`);
  }

  // 加载状态
  if (loading) {
    return (
      <div className={`dashboard-fullscreen-page ${theme === 'dark' ? 'theme-dark' : ''}`}>
        <div className="dfs-loading"><div className="dfs-spinner" /></div>
      </div>
    );
  }

  return (
    <div className={`dashboard-fullscreen-page ${theme === 'dark' ? 'theme-dark' : ''}`}>

      {/* ========== 顶部栏 ========== */}
      <header className="dfs-header">
        <div>
          <div className="dfs-header-title">
            <span className="accent-dot" />
            AI排班系统 · 数据中心
          </div>
          <div className="dfs-header-subtitle">{summaryLines.join(' ｜ ') || '数据加载中...'}</div>
        </div>
        <div className="dfs-header-actions">
          <LiveClock />
          <button className="dfs-theme-btn" onClick={toggleTheme} title={theme === 'light' ? '切换暗色模式' : '切换亮色模式'}>
            {theme === 'light' ? '🌙' : '☀️'}
          </button>
          <button className="dfs-action-btn" onClick={loadData}>🔄 刷新</button>
          <button className="dfs-action-btn" onClick={exitFullscreen}>✕ 退出</button>
        </div>
      </header>

      {/* ========== 三列网格 ========== */}
      <div className="dfs-grid">

        {/* 第一行：统计概览（全宽） */}
        <div className="dfs-area dfs-stats">
          <StatsRow stats={stats} />
        </div>

        {/* 第二行：左(24h覆盖) 中(工作量+趋势) 右(关键指标) */}
        <div className="dfs-area dfs-coverage">
          <div className="dfs-panel" style={{ flex: 1 }}>
            <div className="dfs-panel-header">
              <span className="dfs-panel-title">24小时人力覆盖</span>
              <span style={{ fontSize: 11, color: 'var(--dfs-text-tertiary)' }}>
                当日 {shiftCoverage?.hourly_coverage?.reduce((s, h) => s + (Number(h.count) || 0), 0) || 0} 人次
              </span>
            </div>
            <div className="dfs-panel-body">
              <HourlyCoverageChart data={shiftCoverage?.hourly_coverage || []} />
            </div>
          </div>
        </div>

        <div className="dfs-area dfs-databoard">
          <div className="dfs-panel" style={{ flex: 1 }}>
            <div className="dfs-panel-header">
              <span className="dfs-panel-title">工作量总览</span>
            </div>
            <div className="dfs-panel-body">
              <div className="dfs-workload-grid">
                {/* 关键数字 */}
                <div>
                  <div style={{ display: 'flex', gap: 20, marginBottom: 16 }}>
                    <div className="dfs-mini-stat">
                      <div className="dfs-mini-stat-value">{Number(workloadStats?.total_cases) || 0}</div>
                      <div className="dfs-mini-stat-label">总Case数</div>
                    </div>
                    <div className="dfs-mini-stat">
                      <div className="dfs-mini-stat-value">{Number(workloadStats?.total_employees) || 0}</div>
                      <div className="dfs-mini-stat-label">员工数</div>
                    </div>
                    <div className="dfs-mini-stat">
                      <div className="dfs-mini-stat-value">{Number(workloadStats?.avg_cases_per_employee)?.toFixed(1) || '0.0'}</div>
                      <div className="dfs-mini-stat-label">人均Case</div>
                    </div>
                  </div>
                  <WorkloadTrendChart data={workloadTrend} />
                </div>

                {/* 忙碌分布 */}
                {workloadStats?.busy_distribution && (
                  <div className="dfs-busy-bars">
                    <div className="dfs-busy-row">
                      <span className="dfs-busy-label">高</span>
                      <div className="dfs-busy-track">
                        <div className="dfs-busy-fill high"
                          style={{ width: `${Math.min((Number(workloadStats.busy_distribution.high) / Math.max(Number(workloadStats.total_employees), 1)) * 100, 100)}%` }} />
                      </div>
                      <span className="dfs-busy-count" style={{ color: 'var(--dfs-danger)' }}>
                        {Number(workloadStats.busy_distribution.high) || 0}
                      </span>
                    </div>
                    <div className="dfs-busy-row">
                      <span className="dfs-busy-label">中</span>
                      <div className="dfs-busy-track">
                        <div className="dfs-busy-fill medium"
                          style={{ width: `${Math.min((Number(workloadStats.busy_distribution.medium) / Math.max(Number(workloadStats.total_employees), 1)) * 100, 100)}%` }} />
                      </div>
                      <span className="dfs-busy-count" style={{ color: 'var(--dfs-warning)' }}>
                        {Number(workloadStats.busy_distribution.medium) || 0}
                      </span>
                    </div>
                    <div className="dfs-busy-row">
                      <span className="dfs-busy-label">低</span>
                      <div className="dfs-busy-track">
                        <div className="dfs-busy-fill low"
                          style={{ width: `${Math.min((Number(workloadStats.busy_distribution.low) / Math.max(Number(workloadStats.total_employees), 1)) * 100, 100)}%` }} />
                      </div>
                      <span className="dfs-busy-count" style={{ color: 'var(--dfs-success)' }}>
                        {Number(workloadStats.busy_distribution.low) || 0}
                      </span>
                    </div>
                  </div>
                )}

                {/* 员工排名 */}
                <div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--dfs-text-tertiary)', marginBottom: 4, textAlign: 'center' }}>
                    员工工作量 Top 8
                  </div>
                  <EmployeeWorkloadBar data={employeeWorkload} />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="dfs-area dfs-right-top" style={{ gap: 10 }}>
          <div className="dfs-panel">
            <div className="dfs-panel-header">
              <span className="dfs-panel-title">关键指标</span>
            </div>
            <div className="dfs-panel-body">
              <div className="dfs-metrics-row">
                <RingProgress
                  percent={stats?.totalEmployees ? Math.round((stats.todaySchedules / stats.totalEmployees) * 100) : 0}
                  color={CHART_COLORS[1]} label="出勤率" size={60} />
                <RingProgress
                  percent={stats?.totalSchedules ? Math.round((stats.publishedSchedules / stats.totalSchedules) * 100) : 0}
                  color={CHART_COLORS[2]} label="发布率" size={60} />
                <RingProgress
                  percent={stats?.totalSchedules ? Math.round((stats.aiSchedulingCount / Math.max(stats.totalSchedules, 1)) * 100) : 0}
                  color={CHART_COLORS[4]} label="AI占比" size={60} />
              </div>
            </div>
          </div>

          <div className="dfs-panel">
            <div className="dfs-panel-header">
              <span className="dfs-panel-title">排班趋势</span>
            </div>
            <div className="dfs-panel-body" style={{ height: 140 }}>
              <WeeklyLineChart data={weeklyTrend?.trend || []} />
            </div>
          </div>

          <div className="dfs-panel" style={{ flex: 1 }}>
            <div className="dfs-panel-header">
              <span className="dfs-panel-title">待处理事项</span>
            </div>
            <div className="dfs-panel-body">
              <AlertsCard alerts={alerts} />
            </div>
          </div>
        </div>

        {/* 第三行：左(今日排班) 中(热力图) 右(部门雷达+动态) */}
        <div className="dfs-area dfs-schedule">
          <div className="dfs-panel" style={{ flex: 1 }}>
            <div className="dfs-panel-header">
              <span className="dfs-panel-title">今日排班 {todaySchedules.length} 条</span>
            </div>
            <div className="dfs-panel-body no-padding" style={{ overflow: 'auto' }}>
              <div style={{ padding: '6px 12px' }}>
                <ShiftPieChart schedules={todaySchedules} />
              </div>
              {todaySchedules.length === 0 ? (
                <div className="dfs-schedule-empty">今日暂无排班数据</div>
              ) : (
                <div className="dfs-schedule-list">
                  {todaySchedules.slice(0, 8).map(s => (
                    <div key={s.id} className="dfs-schedule-item">
                      <div className="dfs-schedule-user">
                        <span className="dfs-schedule-dot" style={{ background: s.shift_color || CHART_COLORS[0] }} />
                        <span className="dfs-schedule-name">{s.user_name}</span>
                        <span className="dfs-schedule-tag">{s.shift_name}</span>
                      </div>
                      <span className="dfs-schedule-time">{s.start_time}-{s.end_time}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="dfs-area dfs-heatmap">
          <div className="dfs-panel" style={{ flex: 1 }}>
            <div className="dfs-panel-header">
              <span className="dfs-panel-title">本周排班热力图</span>
            </div>
            <div className="dfs-panel-body no-padding" style={{ overflow: 'auto' }}>
              <div style={{ padding: 8 }}>
                <WeeklyHeatmap data={weeklyTrend?.trend || []} />
              </div>
            </div>
          </div>
        </div>

        <div className="dfs-area dfs-right-bot" style={{ gap: 10 }}>
          <div className="dfs-panel">
            <div className="dfs-panel-header">
              <span className="dfs-panel-title">部门人员分布</span>
            </div>
            <div className="dfs-panel-body" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <DeptRadar data={weeklyTrend?.deptDistribution || []} />
            </div>
          </div>

          <div className="dfs-panel" style={{ flex: 1 }}>
            <div className="dfs-panel-header">
              <span className="dfs-panel-title">最近动态</span>
            </div>
            <div className="dfs-panel-body">
              <ActivityFeed data={weeklyTrend?.recentActivity || []} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
