import type { ApiResponse, PaginatedData, User, Department, Shift, Schedule, ScheduleExport, ScheduleTemplate, LeaveRequest, AISchedulingLog, DashboardStats, SwapRequest, Notification, LeaveBalance, OperationLog } from './types';

const BASE_URL = '/api';

function getToken(): string | null {
  return localStorage.getItem('token');
}

async function request<T>(url: string, options: RequestInit = {}): Promise<ApiResponse<T>> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> || {}),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  try {
    const res = await fetch(`${BASE_URL}${url}`, { ...options, headers });
    const text = await res.text();
    let data: any;
    try {
      data = text ? JSON.parse(text) : { code: 0, data: null };
    } catch {
      return {
        code: res.ok ? 0 : 500,
        message: text || '服务器返回了不可解析的数据',
      } as ApiResponse<T>;
    }

    if (data.code === 401 && !url.startsWith('/auth/login')) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.location.href = '/login';
    }
    return data;
  } catch (e: any) {
    return { code: 500, message: e?.message || '网络请求失败' } as ApiResponse<T>;
  }
}

// ============ Auth ============
export const authApi = {
  login: (username: string, password: string) =>
    request<{ token: string; user: User }>('/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }),
  register: (data: Partial<User> & { password: string }) =>
    request('/auth/register', { method: 'POST', body: JSON.stringify(data) }),
  getMe: () => request<User>('/auth/me'),
  changePassword: (oldPassword: string, newPassword: string) =>
    request('/auth/password', { method: 'PUT', body: JSON.stringify({ oldPassword, newPassword }) }),
  refresh: () => request<{ token: string }>('/auth/refresh', { method: 'POST' }),
};

// ============ Users ============
export const userApi = {
  list: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<PaginatedData<User>>(`/users${qs}`);
  },
  get: (id: string) => request<User>(`/users/${id}`),
  create: (data: Partial<User> & { password: string }) =>
    request('/users', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: Partial<User>) =>
    request(`/users/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) =>
    request(`/users/${id}`, { method: 'DELETE' }),
  permanentDelete: (id: string) =>
    request(`/users/${id}/permanent`, { method: 'DELETE' }),
  exportJson: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<User[]>(`/users/export/json${qs}`);
  },
  importJson: (data: Partial<User>[], defaultPassword?: string) =>
    request('/users/import/json', { method: 'POST', body: JSON.stringify({ data, defaultPassword }) }),
  // Excel 导出：返回 fetch Response 直接下载
  exportExcel: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    const token = getToken();
    return fetch(`${BASE_URL}/users/export/excel${qs}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  },
  // Excel 导入：传 base64 文件数据
  importExcel: (fileData: string, defaultPassword?: string) =>
    request('/users/import/excel', { method: 'POST', body: JSON.stringify({ fileData, defaultPassword }) }),
};

// ============ Departments ============
export const departmentApi = {
  list: () => request<Department[]>('/departments'),
  get: (id: string) => request<Department>(`/departments/${id}`),
  create: (data: Partial<Department>) =>
    request('/departments', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: Partial<Department>) =>
    request(`/departments/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) =>
    request(`/departments/${id}`, { method: 'DELETE' }),
  getMembers: (id: string) =>
    request<User[]>(`/departments/${id}/members`),
  exportJson: () => request<Department[]>('/departments/export/json'),
  importJson: (data: Partial<Department>[]) =>
    request('/departments/import/json', { method: 'POST', body: JSON.stringify({ data }) }),
  // Excel 导出/导入
  exportExcel: () => {
    const token = getToken();
    return fetch(`${BASE_URL}/departments/export/excel`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  },
  importExcel: (fileData: string) =>
    request('/departments/import/excel', { method: 'POST', body: JSON.stringify({ fileData }) }),
};

// ============ Shifts ============
export const shiftApi = {
  list: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<Shift[]>(`/shifts${qs}`);
  },
  get: (id: string) => request<Shift>(`/shifts/${id}`),
  create: (data: Partial<Shift>) =>
    request('/shifts', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: Partial<Shift>) =>
    request(`/shifts/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) =>
    request(`/shifts/${id}`, { method: 'DELETE' }),
  // 导出
  exportExcel: () => {
    const token = getToken();
    return fetch(`${BASE_URL}/shifts/export/excel`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  },
  // 导入
  importExcel: (fileData: string) =>
    request('/shifts/import/excel', { method: 'POST', body: JSON.stringify({ fileData }) }),
};

// ============ Schedules ============
export const scheduleApi = {
  list: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<PaginatedData<Schedule>>(`/schedules${qs}`);
  },
  create: (data: Partial<Schedule> | Partial<Schedule>[]) =>
    request('/schedules', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: Partial<Schedule>) =>
    request(`/schedules/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) =>
    request(`/schedules/${id}`, { method: 'DELETE' }),
  publish: (ids: string[]) =>
    request('/schedules/publish', { method: 'POST', body: JSON.stringify({ ids }) }),
  confirm: (id: string) =>
    request(`/schedules/confirm/${id}`, { method: 'POST' }),
  calendar: (params: Record<string, string>) =>
    request<Schedule[]>(`/schedules/calendar?${new URLSearchParams(params).toString()}`),
  importTemplate: (data: { template_id: string; start_date: string; department_id?: string }) =>
    request('/schedules/import', { method: 'POST', body: JSON.stringify(data) }),
  exportExcel: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    const token = getToken();
    return fetch(`${BASE_URL}/schedules/export/excel${qs}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  },
  importExcel: (fileData: string, fileName: string, department_id?: string) =>
    request('/schedules/import/excel', { method: 'POST', body: JSON.stringify({ fileData, fileName, department_id }) }),
  stats: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request(`/schedules/stats${qs}`);
  },
  exportJson: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<ScheduleExport>(`/schedules/export/json${qs}`);
  },
  importJson: (data: any) =>
    request('/schedules/import/json', { method: 'POST', body: JSON.stringify({ data }) }),
  clearAll: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request(`/schedules${qs}`, { method: 'DELETE' });
  },
};

// ============ AI ============
export const aiApi = {
  generate: (department_id: string, start_date: string, end_date: string) =>
    request('/ai/generate', { method: 'POST', body: JSON.stringify({ department_id, start_date, end_date }) }),
  optimize: (schedule_ids: string[]) =>
    request('/ai/optimize', { method: 'POST', body: JSON.stringify({ schedule_ids }) }),
  analyze: (department_id: string, start_date: string, end_date: string) =>
    request('/ai/analyze', { method: 'POST', body: JSON.stringify({ department_id, start_date, end_date }) }),
  chatStream: (messages: { role: string; content: string }[], department_id?: string) => {
    const token = getToken();
    return fetch(`${BASE_URL}/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ messages, department_id }),
    });
  },
  getLogs: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<PaginatedData<AISchedulingLog>>(`/ai/logs${qs}`);
  },
};

// ============ Leaves ============
export const leaveApi = {
  list: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<PaginatedData<LeaveRequest>>(`/leaves${qs}`);
  },
  create: (data: Partial<LeaveRequest>) =>
    request('/leaves', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: Partial<LeaveRequest>) =>
    request(`/leaves/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  approve: (id: string) =>
    request(`/leaves/${id}/approve`, { method: 'PUT' }),
  reject: (id: string) =>
    request(`/leaves/${id}/reject`, { method: 'PUT' }),
  // 导出
  exportExcel: () => {
    const token = getToken();
    return fetch(`${BASE_URL}/leaves/export/excel`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  },
  // 导入
  importExcel: (fileData: string) =>
    request('/leaves/import/excel', { method: 'POST', body: JSON.stringify({ fileData }) }),
};

// ============ Templates ============
export const templateApi = {
  list: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<ScheduleTemplate[]>(`/templates${qs}`);
  },
  get: (id: string) => request<ScheduleTemplate>(`/templates/${id}`),
  create: (data: Partial<ScheduleTemplate>) =>
    request('/templates', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: Partial<ScheduleTemplate>) =>
    request(`/templates/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) =>
    request(`/templates/${id}`, { method: 'DELETE' }),
  exportExcel: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    const token = getToken();
    return fetch(`${BASE_URL}/templates/export/excel${qs}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  },
  importExcel: (fileData: string) =>
    request('/templates/import/excel', { method: 'POST', body: JSON.stringify({ fileData }) }),
};

// ============ Dashboard ============
export const dashboardApi = {
  stats: () => request<DashboardStats>('/dashboard/stats'),
  today: () => request<Schedule[]>('/dashboard/today'),
  alerts: () => request('/dashboard/alerts'),
  weeklyTrend: () => request<{ trend: any[]; deptDistribution: any[]; recentActivity: any[] }>('/dashboard/weekly-trend'),
  shiftCoverage: (date?: string) => request<{ date: string; total_scheduled: number; hourly_coverage: { hour: string; count: number; employees: string[] }[]; shift_groups: any[]; warnings: string[] }>(`/dashboard/shift-coverage${date ? `?date=${date}` : ''}`),
  workloadStats: () => request<WorkloadStats>('/dashboard/workload-stats'),
  workloadTrend: () => request<WorkloadStats[]>('/dashboard/workload-trend'),
  employeeWorkload: () => request<EmployeeWorkloadSummary[]>('/dashboard/employee-workload'),
};

// ============ Settings ============
export const settingsApi = {
  getAISettings: () => request<Record<string, string>>('/settings/ai'),
  saveAISettings: (data: { ai_api_key?: string; ai_model?: string; ai_base_url?: string; provider?: string }) =>
    request('/settings/ai', { method: 'POST', body: JSON.stringify(data) }),
  getAIHistory: () => request<Array<{ id: string; provider: string; model: string; base_url: string; api_key_masked: string; created_at: string }>>('/settings/ai/history'),
  activateHistory: (id: string) =>
    request(`/settings/ai/history/${id}/activate`, { method: 'POST' }),
  deleteHistory: (id: string) =>
    request(`/settings/ai/history/${id}`, { method: 'DELETE' }),
  deleteAPIKey: () =>
    request('/settings/ai/key', { method: 'DELETE' }),
  resetAISettings: () =>
    request('/settings/ai/reset', { method: 'DELETE' }),
  // Test AI connection
  testAIConnection: () =>
    request('/settings/ai/test', { method: 'POST' }),
  // Login page settings
  getLoginSettings: () => request<Record<string, string>>('/settings/login'),
  saveLoginSettings: (data: Record<string, string>) =>
    request('/settings/login', { method: 'POST', body: JSON.stringify(data) }),
  // Upload image
  uploadImage: (image: string, filename?: string) =>
    request<{ url: string }>('/settings/upload', { method: 'POST', body: JSON.stringify({ image, filename }) }),
  // Schedule rules
  getScheduleRules: () => request<Record<string, string>>('/settings/schedule-rules'),
  saveScheduleRules: (data: Record<string, string>) =>
    request('/settings/schedule-rules', { method: 'POST', body: JSON.stringify(data) }),
  // Generic group settings
  getGroup: (group: string) => request<Record<string, string>>(`/settings/group/${group}`),
  saveGroup: (group: string, data: Record<string, string>) =>
    request(`/settings/group/${group}`, { method: 'POST', body: JSON.stringify(data) }),
  // 导出全部配置为 Excel
  exportExcel: () => {
    const token = getToken();
    return fetch(`${BASE_URL}/settings/export/excel`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  },
  // 从 Excel 导入配置
  importExcel: (fileData: string) =>
    request('/settings/import/excel', { method: 'POST', body: JSON.stringify({ fileData }) }),
};

// ============ Swap Requests ============
export const swapApi = {
  list: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<PaginatedData<SwapRequest>>(`/swaps${qs}`);
  },
  create: (data: { target_id: string; schedule_id: string; target_schedule_id?: string; reason?: string }) =>
    request('/swaps', { method: 'POST', body: JSON.stringify(data) }),
  confirm: (id: string, confirmed: boolean) =>
    request(`/swaps/${id}/confirm`, { method: 'PUT', body: JSON.stringify({ confirmed }) }),
  approve: (id: string, approved: boolean) =>
    request(`/swaps/${id}/approve`, { method: 'PUT', body: JSON.stringify({ approved }) }),
};

// ============ Notifications ============
export const notificationApi = {
  list: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<{ list: Notification[]; total: number; unread: number }>(`/notifications${qs}`);
  },
  unreadCount: () => request<{ count: number }>('/notifications/unread-count'),
  markRead: (id: string) => request(`/notifications/${id}/read`, { method: 'PUT' }),
  markAllRead: () => request('/notifications/read-all', { method: 'PUT' }),
  delete: (id: string) => request(`/notifications/${id}`, { method: 'DELETE' }),
};

// ============ Schedule Batch & Conflict ============
export const scheduleBatchApi = {
  batch: (data: { user_ids: string[]; shift_id: string; start_date: string; end_date: string; department_id?: string; skip_weekends?: boolean; week_pattern?: number[] }) =>
    request('/schedules/batch', { method: 'POST', body: JSON.stringify(data) }),
  checkConflicts: (data: { user_id: string; date: string; shift_id?: string }) =>
    request<{ warnings: string[]; hasConflict: boolean }>('/schedules/check-conflicts', { method: 'POST', body: JSON.stringify(data) }),
};

// ============ Leave Balances ============
export const leaveBalanceApi = {
  list: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<LeaveBalance[]>(`/leave-balances${qs}`);
  },
  summary: (userId: string, year?: number) => {
    const qs = year ? `?year=${year}` : '';
    return request<LeaveBalance[]>(`/leave-balances/summary/${userId}${qs}`);
  },
  set: (data: { user_id: string; type: string; total_days: number; year?: number; note?: string }) =>
    request('/leave-balances', { method: 'POST', body: JSON.stringify(data) }),
  batchInit: (data: { year: number; defaults: { type: string; total_days: number }[] }) =>
    request('/leave-balances/batch-init', { method: 'POST', body: JSON.stringify(data) }),
  adjust: (id: string, data: { total_days?: number; used_days?: number; note?: string }) =>
    request(`/leave-balances/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => request(`/leave-balances/${id}`, { method: 'DELETE' }),
  // 导出
  exportExcel: (year?: number) => {
    const token = getToken();
    const qs = year ? `?year=${year}` : '';
    return fetch(`${BASE_URL}/leave-balances/export/excel${qs}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  },
  // 导入
  importExcel: (fileData: string) =>
    request('/leave-balances/import/excel', { method: 'POST', body: JSON.stringify({ fileData }) }),
};

// ============ Reports ============
export const reportApi = {
  overview: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<any>(`/reports/overview${qs}`);
  },
  monthlyHours: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<any>(`/reports/monthly-hours${qs}`);
  },
  departmentLoad: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<any>(`/reports/department-load${qs}`);
  },
  leaveTrend: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<any>(`/reports/leave-trend${qs}`);
  },
  coverage: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<any>(`/reports/coverage${qs}`);
  },
  // 导出
  exportExcel: (params: Record<string, string>) => {
    const qs = '?' + new URLSearchParams(params).toString();
    const token = getToken();
    return fetch(`${BASE_URL}/reports/export/excel${qs}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  },
};

// ============ Operation Logs ============
export const operationLogApi = {
  list: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<PaginatedData<OperationLog>>(`/operation-logs${qs}`);
  },
  actions: () => request<string[]>('/operation-logs/actions'),
  targetTypes: () => request<string[]>('/operation-logs/target-types'),
  // 导出
  exportExcel: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    const token = getToken();
    return fetch(`${BASE_URL}/operation-logs/export/excel${qs}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  },
};

// ============ Workload Data ============
export const workloadApi = {
  getWorkloadData: (params: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<WorkloadRecord[]>(`/workload${qs}`);
  },
  getWorkloadStats: (params: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<WorkloadStats[]>(`/workload/stats${qs}`);
  },
  getEmployeeWorkloadSummary: (params: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<EmployeeWorkloadSummary[]>(`/workload/summary${qs}`);
  },
  createWorkloadRecord: (data: Record<string, any>) =>
    request('/workload', { method: 'POST', body: JSON.stringify(data) }),
  updateWorkloadRecord: (id: string, data: Record<string, any>) =>
    request(`/workload/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteWorkloadRecord: (id: string) =>
    request(`/workload/${id}`, { method: 'DELETE' }),
  exportWorkloadToExcel: () => {
    const token = getToken();
    return fetch(`${BASE_URL}/workload/export/excel`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  },
  importWorkloadFromExcel: (data: { fileData: string }) =>
    request('/workload/import/excel', { method: 'POST', body: JSON.stringify(data) }),
};

// ============ 通用导出/模板工具 ============
export const exportApi = {
  // 下载导入模板
  downloadTemplate: (templateType: string) => {
    const token = getToken();
    const a = document.createElement('a');
    a.href = `${BASE_URL}/export/template/${templateType}`;
    // 通过 fetch + blob 方式下载（支持 Authorization header）
    fetch(`${BASE_URL}/export/template/${templateType}`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then(res => res.blob()).then(blob => {
      const url = URL.createObjectURL(blob);
      a.href = url;
      a.download = `${templateType}-导入模板.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    });
  },
  // 通用文件下载（处理 blob 响应）
  downloadBlob: (fetchPromise: Promise<Response>, defaultFilename: string) => {
    return fetchPromise.then(async (res) => {
      if (!res.ok) throw new Error('下载失败');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const disposition = res.headers.get('Content-Disposition');
      const match = disposition?.match(/filename\*=UTF-8''(.+)/);
      a.download = match ? decodeURIComponent(match[1]) : defaultFilename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    });
  },
  // 通用文件读取为 base64
  readFileAsBase64: (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve((reader.result as string).split(',')[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  },
};

// ============ Employee Self-Service ============
export const employeeApi = {
  getPreferences: () => request<any>('/employee/preferences'),
  savePreferences: (data: any) =>
    request('/employee/preferences', { method: 'POST', body: JSON.stringify(data) }),
};

// ============ AI Chat History ============
export const aiChatApi = {
  sessions: () => request<any[]>('/employee/sessions'),
  getSession: (id: string) => request<any>(`/employee/sessions/${id}`),
  createSession: (title?: string) =>
    request<{ id: string }>('/employee/sessions', { method: 'POST', body: JSON.stringify({ title }) }),
  saveMessages: (sessionId: string, messages: { role: string; content: string }[]) =>
    request(`/employee/sessions/${sessionId}/messages`, { method: 'POST', body: JSON.stringify({ messages }) }),
  updateSession: (id: string, title: string) =>
    request(`/employee/sessions/${id}`, { method: 'PUT', body: JSON.stringify({ title }) }),
  deleteSession: (id: string) =>
    request(`/employee/sessions/${id}`, { method: 'DELETE' }),
  quickCommands: () => request<any[]>('/employee/quick-commands'),
  createQuickCommand: (data: { label: string; prompt: string; icon?: string }) =>
    request('/employee/quick-commands', { method: 'POST', body: JSON.stringify(data) }),
  deleteQuickCommand: (id: string) =>
    request(`/employee/quick-commands/${id}`, { method: 'DELETE' }),
};
