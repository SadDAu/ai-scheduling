import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { BrandProvider } from './contexts/BrandContext';
import { Spin } from '@arco-design/web-react';
import ErrorBoundary from './components/ErrorBoundary';
import MainLayout from './layouts/MainLayout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import SchedulePage from './pages/SchedulePage';
import EmployeePage from './pages/EmployeePage';
import DepartmentPage from './pages/DepartmentPage';
import ShiftPage from './pages/ShiftPage';
import AIAssistantPage from './pages/AIAssistantPage';
import LeavePage from './pages/LeavePage';
import TemplatePage from './pages/TemplatePage';
import SettingsPage from './pages/SettingsPage';
import ApiGuidePage from './pages/ApiGuidePage';
import SwapPage from './pages/SwapPage';
import NotificationPage from './pages/NotificationPage';
import ReportPage from './pages/ReportPage';
import LeaveBalancePage from './pages/LeaveBalancePage';
import OperationLogPage from './pages/OperationLogPage';
import MySchedulePage from './pages/MySchedulePage';
import WorkloadPage from './pages/WorkloadPage';
import DashboardFullscreenPage from './pages/DashboardFullscreenPage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { token, loading } = useAuth();
  if (loading) return <div className="flex items-center justify-center h-screen"><Spin size={40} /></div>;
  if (!token) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function AppRoutes() {
  const { token } = useAuth();

  return (
    <Routes>
      <Route path="/login" element={token ? <Navigate to="/" replace /> : <LoginPage />} />
      <Route path="/dashboard-fullscreen" element={<ProtectedRoute><ErrorBoundary><DashboardFullscreenPage /></ErrorBoundary></ProtectedRoute>} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <MainLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<ErrorBoundary><DashboardPage /></ErrorBoundary>} />
        <Route path="schedules" element={<ErrorBoundary><SchedulePage /></ErrorBoundary>} />
        <Route path="employees" element={<ErrorBoundary><EmployeePage /></ErrorBoundary>} />
        <Route path="departments" element={<ErrorBoundary><DepartmentPage /></ErrorBoundary>} />
        <Route path="shifts" element={<ErrorBoundary><ShiftPage /></ErrorBoundary>} />
        <Route path="ai-assistant" element={<ErrorBoundary><AIAssistantPage /></ErrorBoundary>} />
        <Route path="leaves" element={<ErrorBoundary><LeavePage /></ErrorBoundary>} />
        <Route path="templates" element={<ErrorBoundary><TemplatePage /></ErrorBoundary>} />
        <Route path="settings" element={<ErrorBoundary><SettingsPage /></ErrorBoundary>} />
        <Route path="api-guide" element={<ErrorBoundary><ApiGuidePage /></ErrorBoundary>} />
        <Route path="swaps" element={<ErrorBoundary><SwapPage /></ErrorBoundary>} />
        <Route path="notifications" element={<ErrorBoundary><NotificationPage /></ErrorBoundary>} />
        <Route path="reports" element={<ErrorBoundary><ReportPage /></ErrorBoundary>} />
        <Route path="leave-balances" element={<ErrorBoundary><LeaveBalancePage /></ErrorBoundary>} />
        <Route path="operation-logs" element={<ErrorBoundary><OperationLogPage /></ErrorBoundary>} />
        <Route path="workload" element={<ErrorBoundary><WorkloadPage /></ErrorBoundary>} />
        <Route path="my-schedule" element={<ErrorBoundary><MySchedulePage /></ErrorBoundary>} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrandProvider>
        <AppRoutes />
      </BrandProvider>
    </AuthProvider>
  );
}
