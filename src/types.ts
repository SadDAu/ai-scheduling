// User
export interface User {
  id: string;
  username: string;
  name: string;
  role: 'admin' | 'manager' | 'employee';
  email?: string;
  phone?: string;
  department_id?: string;
  avatar?: string;
  status: 'active' | 'inactive';
  created_at: string;
  updated_at: string;
}

// Department
export interface Department {
  id: string;
  name: string;
  description?: string;
  manager_id?: string;
  parent_id?: string;
  max_consecutive_days?: number;
  min_rest_hours?: number;
  min_weekly_rest?: number;
  night_shift_rest?: number;
  fair_night_shift?: number;
  created_at: string;
  members?: User[];
  children?: Department[];
}

// Shift
export interface Shift {
  id: string;
  name: string;
  start_time: string;
  end_time: string;
  color: string;
  is_night_shift: number;
  department_id?: string;
  created_at: string;
}

// Schedule
export interface Schedule {
  id: string;
  user_id: string;
  date: string;
  shift_id: string;
  department_id?: string;
  status: 'draft' | 'published' | 'confirmed';
  note?: string;
  created_by?: string;
  created_at: string;
  updated_at: string;
  // Joined fields
  user_name?: string;
  avatar?: string;
  shift_name?: string;
  start_time?: string;
  end_time?: string;
  shift_color?: string;
  is_night_shift?: number;
  department_name?: string;
}

export interface ShiftDefinition {
  code: string;
  name?: string;
  workStart: string;
  workEnd: string;
  crossDay?: boolean;
  restPeriods: { start: string; end: string }[] | null;
}

export interface EmployeeScheduleExport {
  date: string;
  weekday?: string;
  type: 'work' | 'rest' | 'empty' | 'clear';
  shiftCode: string | null;
}

export interface EmployeeExport {
  department?: string;
  userId?: string;
  employeeNo?: string;
  name?: string;
  schedules: EmployeeScheduleExport[];
}

export interface ScheduleMeta {
  title: string;
  period: { startDate: string; endDate: string };
  generatedAt?: string;
  notice?: string;
}

export interface ScheduleExport {
  meta: ScheduleMeta;
  shiftDefinitions: ShiftDefinition[];
  employees: EmployeeExport[];
}

// Schedule Template
export interface ScheduleTemplate {
  id: string;
  name: string;
  description?: string;
  config: any;
  department_id?: string;
  created_by?: string;
  created_at: string;
  department_name?: string;
  creator_name?: string;
}

// Leave Request
export interface LeaveRequest {
  id: string;
  user_id: string;
  type: 'annual' | 'sick' | 'personal' | 'other';
  start_date: string;
  end_date: string;
  reason?: string;
  status: 'pending' | 'approved' | 'rejected';
  approver_id?: string;
  created_at: string;
  updated_at: string;
  user_name?: string;
  approver_name?: string;
}

// AI Scheduling Log
export interface AISchedulingLog {
  id: string;
  prompt: string;
  result?: string;
  model: string;
  tokens_used: number;
  created_by?: string;
  created_at: string;
}

// API Response
export interface ApiResponse<T = any> {
  code: number;
  message?: string;
  data?: T;
}

// Paginated Response
export interface PaginatedData<T = any> {
  list: T[];
  total: number;
  page: number;
  pageSize: number;
}

// Dashboard Stats
export interface DashboardStats {
  totalEmployees: number;
  totalDepartments: number;
  totalShifts: number;
  todaySchedules: number;
  todayUniqueEmployees: number;
  totalSchedules: number;
  publishedSchedules: number;
  pendingLeaves: number;
  draftSchedules: number;
  pendingSwaps: number;
  aiSchedulingCount: number;
  aiChatSessions: number;
  preferencesSet: number;
}

// Chat Message
export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp?: string;
  jsonBlocks?: string[];
}

// Swap Request
export interface SwapRequest {
  id: string;
  requester_id: string;
  target_id: string;
  schedule_id: string;
  target_schedule_id?: string;
  date: string;
  reason?: string;
  status: 'pending' | 'approved' | 'rejected';
  target_confirmed: number;
  approver_id?: string;
  created_at: string;
  updated_at: string;
  requester_name?: string;
  target_name?: string;
  approver_name?: string;
  shift_name?: string;
}

// Notification
export interface Notification {
  id: string;
  user_id: string;
  type: string;
  title: string;
  content?: string;
  is_read: number;
  link?: string;
  created_at: string;
}

// Leave Balance
export interface LeaveBalance {
  id: string;
  user_id: string;
  type: 'annual' | 'sick' | 'personal' | 'other';
  year: number;
  total_days: number;
  used_days: number;
  note?: string;
  created_at: string;
  updated_at: string;
  user_name?: string;
  department_name?: string;
}

// Workload Record
export interface BusySlot {
  start_time: string;
  end_time: string;
  level: 'high' | 'medium' | 'low';
}

export interface WorkloadRecord {
  id?: string;
  user_id: string;
  user_name?: string;
  department_id?: string;
  department_name?: string;
  date: string;
  case_count: number;
  busy_level: string;
  busy_slots: BusySlot[];
  notes: string;
}

export interface WorkloadStats {
  date: string;
  total_cases: number;
  total_employees: number;
  avg_cases_per_employee: number;
  busy_distribution: {
    high: number;
    medium: number;
    low: number;
  };
}

export interface EmployeeWorkloadSummary {
  user_id: string;
  user_name: string;
  total_records: number;
  total_cases: number;
  avg_cases_per_day: number;
  avg_busy_level: string;
}

// Operation Log
export interface OperationLog {
  id: string;
  user_id: string;
  action: string;
  target_type?: string;
  target_id?: string;
  detail?: string;
  ip?: string;
  created_at: string;
  user_name?: string;
}

// SnowAdmin 主题配置
export interface SnowAdminTheme {
  primary: string;
  primaryLight: string;
  secondary: string;
  background: string;
  textPrimary: string;
  textSecondary: string;
  textPlaceholder: string;
  border: string;
  borderColor: string;
  success: string;
  warning: string;
  error: string;
  info: string;
  cardBackground: string;
  cardShadow: string;
  hoverShadow: string;
}

// 全局主题配置
export const SNOWADMIN_THEME: SnowAdminTheme = {
  primary: '#0066CC',
  primaryLight: '#E6F0FF',
  secondary: '#F5F7FA',
  background: '#FFFFFF',
  textPrimary: '#1D2939',
  textSecondary: '#64748B',
  textPlaceholder: '#94A3B8',
  border: '#E0E6ED',
  borderColor: '#E0E6ED',
  success: '#2BA471',
  warning: '#F59E0B',
  error: '#E34D59',
  info: '#3B82F6',
  cardBackground: '#FFFFFF',
  cardShadow: '0 1px 3px rgba(0,0,0,0.05)',
  hoverShadow: '0 4px 12px rgba(0,0,0,0.08)'
};

// 全局状态类型
export interface GlobalState {
  user: User | null;
  theme: SnowAdminTheme;
  loading: boolean;
  error: string | null;
}
