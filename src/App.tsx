import React, { useEffect, useMemo, useRef, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from './lib/firebase';
import { DEFAULT_DEPARTMENT_ID, INITIAL_DEPARTMENTS, INITIAL_NINE_EMPLOYEES } from './data/seedData';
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
    effectiveRole === 'admin' || effectiveRole === 'manager'
      ? 'admin-dashboard'
      : 'employee-dashboard';

  const [activeSection, setActiveSection] = useState<AppSection>(defaultSection);
  const [editingRequest, setEditingRequest] = useState<LeaveRequest | null>(null);

  useEffect(() => {
    if (firebaseUser) {
      setActiveSection(
        effectiveRole === 'admin' || effectiveRole === 'manager'
          ? 'admin-dashboard'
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
        'الرئيس المباشر',
      role: effectiveRole,
    }),
    [firebaseUser, employee, effectiveRole]
  );

  const isAdmin = effectiveRole === 'admin' || effectiveRole === 'manager' || isBootstrappedAdmin;
  const isManagerOrAdmin = effectiveRole === 'manager' || isAdmin;

  const deptSyncedRef = useRef(false);
  useEffect(() => {
    if (!firebaseUser || !isAdmin || deptSyncedRef.current || data.departments.length === 0) return;
    const defaultDept = data.departments.find((d) => d.id === DEFAULT_DEPARTMENT_ID);
    const targetDept = INITIAL_DEPARTMENTS[0];
    if (defaultDept && defaultDept.nameAr !== targetDept.nameAr) {
      deptSyncedRef.current = true;
      updateDoc(doc(db, 'departments', DEFAULT_DEPARTMENT_ID), {
        nameAr: targetDept.nameAr,
        nameEn: targetDept.nameEn,
        code: targetDept.code,
        updatedAt: serverTimestamp(),
      }).catch((err) => {
        deptSyncedRef.current = false;
        console.warn('Department name sync note:', err);
      });
    }
  }, [firebaseUser, isAdmin, data.departments]);

  const groupSyncedRef = useRef(false);
  useEffect(() => {
    if (!firebaseUser || !isAdmin || groupSyncedRef.current || data.employees.length === 0) return;
    const missingGroupSpecs = INITIAL_NINE_EMPLOYEES.filter((spec) => {
      const emp = data.employees.find((e) => e.id === spec.id || e.employeeNumber === spec.employeeNumber);
      return emp && !emp.workGroup;
    });
    if (missingGroupSpecs.length > 0) {
      groupSyncedRef.current = true;
      Promise.all(
        missingGroupSpecs.map((spec) => {
          const emp = data.employees.find((e) => e.id === spec.id || e.employeeNumber === spec.employeeNumber)!;
          return updateDoc(doc(db, 'employees', emp.id), {
            workGroup: spec.workGroup,
            updatedAt: serverTimestamp(),
          });
        })
      ).catch((err) => {
        groupSyncedRef.current = false;
        console.warn('WorkGroup sync note:', err);
      });
    }
  }, [firebaseUser, isAdmin, data.employees]);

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

  const pendingApprovalsCount = data.teamRequests.filter((r) => r.status === 'pending').length;

  const userDisplayName =
    employee?.fullName || firebaseUser.displayName || firebaseUser.email || 'الرئيس المباشر';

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
      pendingPasswordResetsCount={data.passwordResetRequests.length}
      onSignOut={signOut}
    >
      {isAdmin && data.passwordResetRequests.length > 0 && activeSection !== 'employees' && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50/90 px-4 py-3 text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/35 dark:text-amber-100">
          <div className="text-xs sm:text-sm font-semibold">
            يوجد ({data.passwordResetRequests.length}) طلب إعادة تعيين كلمة مرور وارد من الموظفين بانتظار المراجعة.
          </div>
          <button
            type="button"
            onClick={() => handleSelectSection('employees')}
            className="rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-amber-700 transition-colors"
          >
            مراجعة الطلبات وتعيين كلمة المرور
          </button>
        </div>
      )}
      {activeSection === 'employee-dashboard' && !isAdmin && (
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
            setActiveSection(isAdmin ? 'manager-dashboard' : 'my-requests');
          }}
          onCancelEdit={() => {
            setEditingRequest(null);
            setActiveSection('my-requests');
          }}
        />
      )}

      {activeSection === 'my-requests' && !isAdmin && (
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
          departments={data.departments}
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
          passwordResetRequests={data.passwordResetRequests}
          settings={data.settings}
          actor={actor}
        />
      )}

      {activeSection === 'reports' && isManagerOrAdmin && (
        <ReportsView
          employees={data.teamEmployees}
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
