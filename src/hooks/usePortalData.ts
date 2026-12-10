import { useEffect, useState, useMemo } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { DEFAULT_SYSTEM_SETTINGS } from '../data/seedData';
import {
  AppNotification,
  AuditLog,
  Department,
  Employee,
  Holiday,
  LeaveBalance,
  LeaveRequest,
  LeaveType,
  PasswordResetRequest,
  SystemSettings,
} from '../types';

function toMillis(ts?: { toMillis?: () => number; seconds?: number }): number {
  if (!ts) return 0;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  return 0;
}

export interface PortalData {
  loading: boolean;
  settings: SystemSettings;
  departments: Department[];
  leaveTypes: LeaveType[];
  holidays: Holiday[];
  employees: Employee[];
  teamEmployees: Employee[];
  balances: LeaveBalance[];
  myBalance: LeaveBalance | null;
  requests: LeaveRequest[];
  myRequests: LeaveRequest[];
  teamRequests: LeaveRequest[];
  notifications: AppNotification[];
  unreadNotificationsCount: number;
  auditLogs: AuditLog[];
  passwordResetRequests: PasswordResetRequest[];
}

export function usePortalData(): PortalData {
  const { firebaseUser, employee, authReady, effectiveRole, isBootstrappedAdmin } = useAuth();
  const uid = firebaseUser?.uid;
  const empId = employee?.id;
  const isAdmin = effectiveRole === 'admin' || effectiveRole === 'manager' || isBootstrappedAdmin;
  const isManager = effectiveRole === 'manager';

  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<SystemSettings>({
    id: 'global',
    ...DEFAULT_SYSTEM_SETTINGS,
  });
  const [departments, setDepartments] = useState<Department[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<LeaveType[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [myBalances, setMyBalances] = useState<LeaveBalance[]>([]);
  const [teamBalances, setTeamBalances] = useState<LeaveBalance[]>([]);
  const [myRequestsRaw, setMyRequestsRaw] = useState<LeaveRequest[]>([]);
  const [teamRequestsRaw, setTeamRequestsRaw] = useState<LeaveRequest[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [passwordResetRequests, setPasswordResetRequests] = useState<PasswordResetRequest[]>([]);

  useEffect(() => {
    if (!authReady || !uid) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsubs: (() => void)[] = [];

    // 1. System Settings
    unsubs.push(
      onSnapshot(
        doc(db, 'systemSettings', 'global'),
        (snap) => {
          if (snap.exists()) {
            setSettings({ id: snap.id, ...(snap.data() as Omit<SystemSettings, 'id'>) });
          } else {
            setSettings({ id: 'global', ...DEFAULT_SYSTEM_SETTINGS });
          }
          setLoading(false);
        },
        (err) => {
          setLoading(false);
          handleFirestoreError(err, OperationType.GET, 'systemSettings/global');
        }
      )
    );

    // 2. Departments
    const deptQuery = isAdmin
      ? query(collection(db, 'departments'), limit(50))
      : query(collection(db, 'departments'), where('isActive', '==', true), limit(50));
    unsubs.push(
      onSnapshot(
        deptQuery,
        (snap) => {
          setDepartments(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Department, 'id'>) })));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'departments')
      )
    );

    // 3. Leave Types
    const ltQuery = isAdmin
      ? query(collection(db, 'leaveTypes'), limit(50))
      : query(collection(db, 'leaveTypes'), where('isActive', '==', true), limit(50));
    unsubs.push(
      onSnapshot(
        ltQuery,
        (snap) => {
          setLeaveTypes(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LeaveType, 'id'>) })));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'leaveTypes')
      )
    );

    // 4. Holidays
    const holQuery = query(collection(db, 'holidays'), where('year', '>=', 2020), limit(100));
    unsubs.push(
      onSnapshot(
        holQuery,
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Holiday, 'id'>) }))
            .sort((a, b) => a.startDate.localeCompare(b.startDate));
          setHolidays(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'holidays')
      )
    );

    // 5. Employees (Strictly RBAC-scoped)
    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'employees'), limit(200)),
          (snap) => {
            const list = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<Employee, 'id'>) }))
              .sort((a, b) => a.fullName.localeCompare(b.fullName, 'ar'));
            setEmployees(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'employees')
        )
      );
    } else if (isManager && empId) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'employees'), where('managerId', '==', empId), limit(100)),
          (snap) => {
            const list = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<Employee, 'id'>) }))
              .sort((a, b) => a.fullName.localeCompare(b.fullName, 'ar'));
            setEmployees(employee ? [employee, ...list.filter((e) => e.id !== employee.id)] : list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'employees')
        )
      );
    } else if (employee) {
      setEmployees([employee]);
    } else {
      setEmployees([]);
    }

    // 6. Leave Balances (Strictly RBAC-scoped)
    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'leaveBalances'), limit(300)),
          (snap) => {
            const all = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LeaveBalance, 'id'>) }));
            setTeamBalances(all);
            setMyBalances(empId ? all.filter((b) => b.employeeId === empId) : []);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'leaveBalances')
        )
      );
    } else if (empId) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'leaveBalances'), where('employeeId', '==', empId), limit(20)),
          (snap) => {
            setMyBalances(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LeaveBalance, 'id'>) })));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'leaveBalances')
        )
      );
      if (isManager) {
        unsubs.push(
          onSnapshot(
            query(collection(db, 'leaveBalances'), where('managerId', '==', empId), limit(150)),
            (snap) => {
              setTeamBalances(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LeaveBalance, 'id'>) })));
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'leaveBalances')
          )
        );
      } else {
        setTeamBalances([]);
      }
    }

    // 7. Leave Requests (Strictly RBAC-scoped)
    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'leaveRequests'), limit(300)),
          (snap) => {
            const all = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<LeaveRequest, 'id'>) }))
              .sort((a, b) => toMillis(b.submittedAt) - toMillis(a.submittedAt));
            setTeamRequestsRaw(all);
            setMyRequestsRaw(empId ? all.filter((r) => r.employeeId === empId) : []);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'leaveRequests')
        )
      );
    } else if (empId) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'leaveRequests'), where('employeeId', '==', empId), limit(100)),
          (snap) => {
            const list = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<LeaveRequest, 'id'>) }))
              .sort((a, b) => toMillis(b.submittedAt) - toMillis(a.submittedAt));
            setMyRequestsRaw(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'leaveRequests')
        )
      );
      if (isManager) {
        unsubs.push(
          onSnapshot(
            query(collection(db, 'leaveRequests'), where('managerId', '==', empId), limit(200)),
            (snap) => {
              const list = snap.docs
                .map((d) => ({ id: d.id, ...(d.data() as Omit<LeaveRequest, 'id'>) }))
                .sort((a, b) => toMillis(b.submittedAt) - toMillis(a.submittedAt));
              setTeamRequestsRaw(list);
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'leaveRequests')
          )
        );
      } else {
        setTeamRequestsRaw([]);
      }
    }

    // 8. Notifications
    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'notifications'), limit(100)),
          (snap) => {
            const list = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<AppNotification, 'id'>) }))
              .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
            setNotifications(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
        )
      );
    } else if (empId) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'notifications'), where('recipientEmployeeId', '==', empId), limit(50)),
          (snap) => {
            const list = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<AppNotification, 'id'>) }))
              .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
            setNotifications(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
        )
      );
    }

    // 9. Audit Logs & Password Reset Requests (Admin only)
    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'auditLogs'), limit(150)),
          (snap) => {
            const list = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) }))
              .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
            setAuditLogs(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'auditLogs')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'passwordResetRequests'), where('status', '==', 'pending'), limit(50)),
          (snap) => {
            const list = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<PasswordResetRequest, 'id'>) }))
              .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
            setPasswordResetRequests(list);
          },
          () => setPasswordResetRequests([])
        )
      );
    } else {
      setAuditLogs([]);
      setPasswordResetRequests([]);
    }

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, uid, empId, isAdmin, isManager, employee]);

  const balances = useMemo(() => {
    const map = new Map<string, LeaveBalance>();
    teamBalances.forEach((b) => map.set(b.id, b));
    myBalances.forEach((b) => map.set(b.id, b));
    return Array.from(map.values());
  }, [teamBalances, myBalances]);

  const myBalance = useMemo(() => {
    if (!empId) return null;
    return (
      myBalances.find((b) => b.year === settings.activeYear) ||
      myBalances[0] ||
      null
    );
  }, [myBalances, empId, settings.activeYear]);

  const requests = useMemo(() => {
    const map = new Map<string, LeaveRequest>();
    teamRequestsRaw.forEach((r) => map.set(r.id, r));
    myRequestsRaw.forEach((r) => map.set(r.id, r));
    return Array.from(map.values()).sort(
      (a, b) => toMillis(b.submittedAt) - toMillis(a.submittedAt)
    );
  }, [teamRequestsRaw, myRequestsRaw]);

  const teamEmployees = useMemo(() => {
    if (isAdmin) return employees.filter((e) => e.role === 'employee');
    if (isManager && empId) return employees.filter((e) => e.managerId === empId && e.role === 'employee');
    return employee ? [employee] : [];
  }, [employees, isAdmin, isManager, empId, employee]);

  const teamRequests = useMemo(() => {
    if (isAdmin) return teamRequestsRaw;
    if (isManager && empId) return teamRequestsRaw.filter((r) => r.managerId === empId);
    return [];
  }, [teamRequestsRaw, isAdmin, isManager, empId]);

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  return {
    loading,
    settings,
    departments,
    leaveTypes,
    holidays,
    employees,
    teamEmployees,
    balances,
    myBalance,
    requests,
    myRequests: myRequestsRaw,
    teamRequests,
    notifications,
    unreadNotificationsCount,
    auditLogs,
    passwordResetRequests,
  };
}
