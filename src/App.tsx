import React, { useEffect, useMemo, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginScreen } from './components/LoginScreen';
import { ForcePasswordChangeModal } from './components/ForcePasswordChangeModal';
import { PortalLayout } from './components/PortalLayout';
import { EmployeeDashboard } from './components/EmployeeDashboard';
import { SubmitLeaveView } from './components/SubmitLeaveView';
import { MyRequestsView } from './components/MyRequestsView';
import { ProfileView } from './components/ProfileView';
import { ManagerDashboard } from './components/ManagerDashboard';
import { DepartmentCalendarView } from './components/DepartmentCalendarView';
import { AdminDashboard } from './components/AdminDashboard';
import { EmployeesManagementView } from './components/EmployeesManagementView';
import { ReportsView } from './components/ReportsView';
import { NotificationsView } from './components/NotificationsView';
import { AuditLogsView } from './components/AuditLogsView';
import { SystemSettingsView } from './components/SystemSettingsView';
import { usePortalData } from './hooks/usePortalData';
import { AppSection, LeaveRequest } from './types';
import { ActorMeta } from './services/firestoreService';

const AuthenticatedPortal: React.FC = () => {
  const {
    firebaseUser,
    employee,
    authReady,
    effectiveRole,
    isBootstrappedAdmin,
    mustChangePassword,
    signOut,
  } = useAuth();

  const data = usePortalData();

  const defaultSection: AppSection =
    effectiveRole === 'admin'
      ? 'admin-dashboard'
      : effectiveRole === 'manager'
      ? 'manager-dashboard'
      : 'employee-dashboard';

  const [activeSection, setActiveSection] = useState<AppSection>(defaultSection);
  const [editingRequest, setEditingRequest] = useState<LeaveRequest | null>(null);

  useEffect(() => {
    if (firebaseUser) {
      setActiveSection(
        effectiveRole === 'admin'
          ? 'admin-dashboard'
          : effectiveRole === 'manager'
          ? 'manager-dashboard'
          : 'employee-dashboard'
      );
    }
  }, [firebaseUser?.uid, effectiveRole, employee?.id]);

  const actor: ActorMeta = useMemo(
    () => ({
      uid: firebaseUser?.uid || 'unknown',
      employeeId: employee?.id,
      name:
        employee?.fullName ||
        firebaseUser?.displayName ||
        firebaseUser?.email ||
        'مسؤول النظام',
      role: effectiveRole,
    }),
    [firebaseUser, employee, effectiveRole]
  );

  if (!authReady) {
    return (
      <div
        dir="rtl"
        className="min-h-screen flex items-center justify-center bg-[#F5F8FC] dark:bg-[#040C1E]"
      >
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-4 border-[#0070F3]/30 border-t-[#0070F3] rounded-full animate-spin mx-auto" />
          <p className="text-sm font-semibold text-[#001F5E] dark:text-slate-200">
            جاري تحميل بوابة إجازاتي...
          </p>
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return <LoginScreen />;
  }

  if (mustChangePassword) {
    return <ForcePasswordChangeModal />;
  }

  const isAdmin = effectiveRole === 'admin' || isBootstrappedAdmin;
  const isManagerOrAdmin = effectiveRole === 'manager' || isAdmin;
  const pendingApprovalsCount = data.teamRequests.filter((r) => r.status === 'pending').length;

  const userDisplayName =
    employee?.fullName || firebaseUser.displayName || firebaseUser.email || 'مسؤول النظام';

  const handleSelectSection = (section: AppSection) => {
    if (section !== 'submit-leave') {
      setEditingRequest(null);
    }
    setActiveSection(section);
  };

  return (
    <PortalLayout
      activeSection={activeSection}
      onSelectSection={handleSelectSection}
      role={effectiveRole}
      userName={userDisplayName}
      employeeNumber={employee?.employeeNumber}
      organizationName={data.settings.organizationNameAr}
      unreadCount={data.unreadNotificationsCount}
      pendingApprovalsCount={pendingApprovalsCount}
      onSignOut={signOut}
    >
      {activeSection === 'employee-dashboard' && (
        <EmployeeDashboard
          employee={employee}
          userDisplayName={userDisplayName}
          balance={data.myBalance}
          requests={data.myRequests}
          notifications={data.notifications}
          holidays={data.holidays}
          departments={data.departments}
          settings={data.settings}
          isAdminWithoutProfile={isAdmin && !employee}
          onNavigate={handleSelectSection}
        />
      )}

      {activeSection === 'submit-leave' && (
        <SubmitLeaveView
          currentEmployee={employee}
          allEmployees={data.employees}
          isAdmin={isAdmin}
          balances={data.balances}
          leaveTypes={data.leaveTypes}
          holidays={data.holidays}
          settings={data.settings}
          allRequests={data.requests}
          editingRequest={editingRequest}
          actor={actor}
          onSubmitted={() => {
            setEditingRequest(null);
            setActiveSection(employee ? 'my-requests' : 'manager-dashboard');
          }}
          onCancelEdit={() => {
            setEditingRequest(null);
            setActiveSection('my-requests');
          }}
        />
      )}

      {activeSection === 'my-requests' && (
        <MyRequestsView
          requests={employee ? data.myRequests : data.requests}
          actor={actor}
          isAdmin={isAdmin}
          onEditReturned={(req) => {
            setEditingRequest(req);
            setActiveSection('submit-leave');
          }}
          onNewRequest={() => {
            setEditingRequest(null);
            setActiveSection('submit-leave');
          }}
        />
      )}

      {activeSection === 'profile' && (
        <ProfileView
          employee={employee}
          allEmployees={data.employees}
          departments={data.departments}
          actor={actor}
        />
      )}

      {activeSection === 'manager-dashboard' && isManagerOrAdmin && (
        <ManagerDashboard
          teamEmployees={data.teamEmployees}
          teamRequests={data.teamRequests}
          balances={data.balances}
          settings={data.settings}
          actor={actor}
          isAdmin={isAdmin}
          onNavigate={handleSelectSection}
        />
      )}

      {activeSection === 'department-calendar' && isManagerOrAdmin && (
        <DepartmentCalendarView
          employees={data.teamEmployees}
          requests={data.teamRequests}
          leaveTypes={data.leaveTypes}
          holidays={data.holidays}
          settings={data.settings}
        />
      )}

      {activeSection === 'admin-dashboard' && isAdmin && (
        <AdminDashboard
          employees={data.employees}
          balances={data.balances}
          requests={data.requests}
          settings={data.settings}
          actor={actor}
          onNavigate={handleSelectSection}
        />
      )}

      {activeSection === 'employees' && isAdmin && (
        <EmployeesManagementView
          employees={data.employees}
          departments={data.departments}
          balances={data.balances}
          requests={data.requests}
          settings={data.settings}
          actor={actor}
        />
      )}

      {activeSection === 'reports' && isManagerOrAdmin && (
        <ReportsView
          employees={isAdmin ? data.employees : data.teamEmployees}
          departments={data.departments}
          balances={data.balances}
          requests={isAdmin ? data.requests : data.teamRequests}
          settings={data.settings}
        />
      )}

      {activeSection === 'notifications' && (
        <NotificationsView notifications={data.notifications} />
      )}

      {activeSection === 'audit-logs' && isAdmin && (
        <AuditLogsView logs={data.auditLogs} />
      )}

      {activeSection === 'settings' && isAdmin && (
        <SystemSettingsView
          settings={data.settings}
          leaveTypes={data.leaveTypes}
          holidays={data.holidays}
          departments={data.departments}
          employees={data.employees}
          balances={data.balances}
          actor={actor}
        />
      )}
    </PortalLayout>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <AuthenticatedPortal />
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
