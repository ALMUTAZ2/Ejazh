import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, updatePassword } from 'firebase/auth';
import { httpsCallable } from 'firebase/functions';
import {
  db,
  auth,
  functions,
  BOOTSTRAPPED_ADMIN_EMAIL,
  getSecondaryAuth,
  employeeNumberToAuthEmail,
  deriveAuthPassword,
  DEFAULT_TEMP_PASSWORD,
  apiUrl,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  DEFAULT_DEPARTMENT_ID,
  DEFAULT_SYSTEM_SETTINGS,
  DIRECT_MANAGER_ADMIN,
  DIRECT_MANAGER_ADMIN_ID,
  INITIAL_DEPARTMENTS,
  INITIAL_HOLIDAYS_2026,
  INITIAL_LEAVE_TYPES,
  INITIAL_NINE_EMPLOYEES,
} from '../data/seedData';
import {
  Department,
  Employee,
  Holiday,
  LeaveBalance,
  LeaveRequest,
  LeaveType,
  NotificationType,
  SystemSettings,
  UserRole,
} from '../types';
import { calculateLeaveRequest, sanitizeString } from '../utils/leaveCalculator';

function genSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export interface ActorMeta {
  uid: string;
  employeeId?: string;
  name: string;
  role: string;
}

export async function writeAuditLog(params: {
  actor: ActorMeta;
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
  previousValue?: string;
  newValue?: string;
}): Promise<void> {
  const id = genSafeId('log');
  const path = `auditLogs/${id}`;
  try {
    await setDoc(doc(db, 'auditLogs', id), {
      actorId: sanitizeString(params.actor.uid, 128),
      actorName: sanitizeString(params.actor.name || 'مستخدم النظام', 120),
      actorRole: sanitizeString(params.actor.role || 'employee', 40),
      action: sanitizeString(params.action, 64),
      targetCollection: sanitizeString(params.targetCollection, 64),
      targetId: sanitizeString(params.targetId, 128),
      summary: sanitizeString(params.summary, 400),
      previousValue: sanitizeString(params.previousValue ?? '', 1000),
      newValue: sanitizeString(params.newValue ?? '', 1000),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    // Non-blocking audit failures still log structured error info
    console.error('Audit log error:', path, error);
  }
}

export async function createNotification(params: {
  recipientEmployeeId: string;
  recipientAuthUid?: string;
  title: string;
  message: string;
  type: NotificationType;
  relatedRequestId?: string;
}): Promise<void> {
  if (!params.recipientEmployeeId) return;
  const id = genSafeId('notif');
  try {
    const payload: Record<string, unknown> = {
      recipientEmployeeId: sanitizeString(params.recipientEmployeeId, 128),
      title: sanitizeString(params.title, 160),
      message: sanitizeString(params.message, 600),
      type: params.type,
      relatedRequestId: sanitizeString(params.relatedRequestId ?? '', 128),
      isRead: false,
      createdAt: serverTimestamp(),
    };
    if (params.recipientAuthUid) {
      payload.recipientAuthUid = sanitizeString(params.recipientAuthUid, 128);
    }
    await setDoc(doc(db, 'notifications', id), payload);
  } catch (error) {
    console.error('Notification create error:', error);
  }
}

export interface AuthProvisionResult {
  success: boolean;
  uid?: string;
  alreadyExists?: boolean;
  providerDisabled?: boolean;
  error?: string;
}

/**
 * Provisions a Firebase Authentication Email/Password account for an employee
 * using a secondary Firebase App instance so the Admin stays logged in.
 */
export async function provisionEmployeeAuthAccount(
  employee: Pick<Employee, 'id' | 'employeeNumber' | 'departmentId' | 'managerId' | 'role' | 'isActive'>,
  rawTempPassword: string = DEFAULT_TEMP_PASSWORD
): Promise<AuthProvisionResult> {
  try {
    const secondaryAuth = getSecondaryAuth();
    const email = employeeNumberToAuthEmail(employee.employeeNumber);
    const derivedPass = await deriveAuthPassword(employee.employeeNumber, rawTempPassword);
    const cred = await createUserWithEmailAndPassword(secondaryAuth, email, derivedPass);
    const newUid = cred.user.uid;
    await signOut(secondaryAuth);

    // Link authUid on employee doc & create authoritative userMappings/{uid}
    const batch = writeBatch(db);
    batch.update(doc(db, 'employees', employee.id), {
      authUid: newUid,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'userMappings', newUid), {
      employeeId: employee.id,
      employeeNumber: employee.employeeNumber,
      departmentId: employee.departmentId,
      managerId: employee.managerId || '',
      role: employee.role,
      isActive: employee.isActive,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    return { success: true, uid: newUid };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code ?? '';
    if (code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found') {
      return { success: false, providerDisabled: true, error: 'مزود Email/Password غير مفعّل في Firebase Console.' };
    }
    if (code === 'auth/email-already-in-use') {
      return { success: true, alreadyExists: true };
    }
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export interface SeedDatabaseReport {
  employeesSeeded: number;
  balancesSeeded: number;
  authProvisioned: number;
  authProviderDisabled: boolean;
}

/**
 * Guarded Admin-only database seeding & synchronization operation:
 * - Upserts the Direct Manager & System Admin (المعتز ابوطالب - 100889)
 * - Upserts the exact 9 Saudi Energy employees linked under managerId = emp-100889
 * - Preserves existing authUid, usedDays, pendingDays, and remainingDays when re-run
 * - Seeds default department, leave types, 2026 holidays, balances, and system settings
 */
export async function seedInitialDatabase(actor: ActorMeta): Promise<SeedDatabaseReport> {
  try {
    const activeYear = DEFAULT_SYSTEM_SETTINGS.activeYear;

    // Inspect existing collections so create vs update respects createdAt immutability & preserves live data
    const [
      existingDeptsSnap,
      existingLeaveTypesSnap,
      existingHolidaysSnap,
      existingEmployeesSnap,
      existingBalancesSnap,
    ] = await Promise.all([
      getDocs(collection(db, 'departments')),
      getDocs(collection(db, 'leaveTypes')),
      getDocs(collection(db, 'holidays')),
      getDocs(collection(db, 'employees')),
      getDocs(query(collection(db, 'leaveBalances'), where('year', '==', activeYear))),
    ]);

    const existingDeptIds = new Set(existingDeptsSnap.docs.map((d) => d.id));
    const existingLeaveTypeIds = new Set(existingLeaveTypesSnap.docs.map((d) => d.id));
    const existingHolidayIds = new Set(existingHolidaysSnap.docs.map((d) => d.id));

    const existingEmployeesMap = new Map<string, Employee>();
    existingEmployeesSnap.docs.forEach((d) => {
      existingEmployeesMap.set(d.id, { id: d.id, ...(d.data() as Omit<Employee, 'id'>) });
    });

    const existingBalancesMap = new Map<string, LeaveBalance>();
    existingBalancesSnap.docs.forEach((d) => {
      existingBalancesMap.set(d.id, { id: d.id, ...(d.data() as Omit<LeaveBalance, 'id'>) });
    });

    const batch = writeBatch(db);

    // 1. Departments (strictly without `id` key in document body)
    for (const dept of INITIAL_DEPARTMENTS) {
      const ref = doc(db, 'departments', dept.id);
      const deptPayload = {
        nameAr: dept.nameAr,
        nameEn: dept.nameEn,
        code: dept.code,
        managerEmployeeId: DIRECT_MANAGER_ADMIN_ID,
        isActive: dept.isActive,
        updatedAt: serverTimestamp(),
      };
      if (existingDeptIds.has(dept.id)) {
        batch.update(ref, deptPayload);
      } else {
        batch.set(ref, {
          ...deptPayload,
          createdAt: serverTimestamp(),
        });
      }
    }

    // 2. Leave Types (strictly without `id` key in document body)
    for (const lt of INITIAL_LEAVE_TYPES) {
      const ref = doc(db, 'leaveTypes', lt.id);
      const ltPayload = {
        nameAr: lt.nameAr,
        nameEn: lt.nameEn,
        code: lt.code,
        deductsFromAnnual: lt.deductsFromAnnual,
        requiresAttachment: lt.requiresAttachment,
        maxDaysPerRequest: lt.maxDaysPerRequest,
        isActive: lt.isActive,
        updatedAt: serverTimestamp(),
      };
      if (existingLeaveTypeIds.has(lt.id)) {
        batch.update(ref, ltPayload);
      } else {
        batch.set(ref, {
          ...ltPayload,
          createdAt: serverTimestamp(),
        });
      }
    }

    // 3. Holidays (strictly without `id` key in document body)
    for (const hol of INITIAL_HOLIDAYS_2026) {
      const ref = doc(db, 'holidays', hol.id);
      const holPayload = {
        nameAr: hol.nameAr,
        startDate: hol.startDate,
        endDate: hol.endDate,
        year: hol.year,
        excludeFromDeduction: hol.excludeFromDeduction,
        updatedAt: serverTimestamp(),
      };
      if (existingHolidayIds.has(hol.id)) {
        batch.update(ref, holPayload);
      } else {
        batch.set(ref, {
          ...holPayload,
          createdAt: serverTimestamp(),
        });
      }
    }

    // 4. Direct Manager & System Admin (المعتز ابوطالب — 100889)
    const existingAdmin = existingEmployeesMap.get(DIRECT_MANAGER_ADMIN_ID);
    const adminRef = doc(db, 'employees', DIRECT_MANAGER_ADMIN_ID);
    const adminPayload = {
      employeeNumber: DIRECT_MANAGER_ADMIN.employeeNumber,
      fullName: DIRECT_MANAGER_ADMIN.fullName,
      departmentId: DEFAULT_DEPARTMENT_ID,
      jobTitle: DIRECT_MANAGER_ADMIN.jobTitle,
      managerId: '',
      role: 'admin' as UserRole,
      hireDate: existingAdmin?.hireDate || '2020-01-01',
      authUid: existingAdmin?.authUid || '',
      email: existingAdmin?.email || BOOTSTRAPPED_ADMIN_EMAIL,
      phone: existingAdmin?.phone || '',
      profileUpdateRequest: existingAdmin?.profileUpdateRequest || '',
      isActive: true,
      mustChangePassword: existingAdmin ? existingAdmin.mustChangePassword : true,
      updatedAt: serverTimestamp(),
    };
    if (existingAdmin) {
      batch.update(adminRef, adminPayload);
    } else {
      batch.set(adminRef, {
        ...adminPayload,
        createdAt: serverTimestamp(),
      });
    }

    const adminBalId = `${DIRECT_MANAGER_ADMIN_ID}_${activeYear}`;
    if (!existingBalancesMap.has(adminBalId)) {
      batch.set(doc(db, 'leaveBalances', adminBalId), {
        employeeId: DIRECT_MANAGER_ADMIN_ID,
        employeeNumber: DIRECT_MANAGER_ADMIN.employeeNumber,
        departmentId: DEFAULT_DEPARTMENT_ID,
        managerId: '',
        year: activeYear,
        annualEntitlement: DEFAULT_SYSTEM_SETTINGS.defaultAnnualEntitlement,
        carriedOverDays: 0,
        usedDays: 0,
        pendingDays: 0,
        remainingDays: DEFAULT_SYSTEM_SETTINGS.defaultAnnualEntitlement,
        updatedAt: serverTimestamp(),
      });
    }

    // Link current Direct Manager UID (Google or 100889) -> emp-100889
    const isDirectManagerCurrentUser =
      (auth.currentUser?.email === BOOTSTRAPPED_ADMIN_EMAIL && auth.currentUser?.emailVerified) ||
      auth.currentUser?.email === employeeNumberToAuthEmail(DIRECT_MANAGER_ADMIN.employeeNumber);

    if (auth.currentUser && isDirectManagerCurrentUser) {
      batch.set(doc(db, 'userMappings', auth.currentUser.uid), {
        employeeId: DIRECT_MANAGER_ADMIN_ID,
        employeeNumber: DIRECT_MANAGER_ADMIN.employeeNumber,
        departmentId: DEFAULT_DEPARTMENT_ID,
        managerId: '',
        role: 'admin',
        isActive: true,
        updatedAt: serverTimestamp(),
      });
    }

    // 5. Nine Employees + 2026 Annual Balances — all reporting directly to المعتز ابوطالب (100889)
    for (const emp of INITIAL_NINE_EMPLOYEES) {
      const existingEmp = existingEmployeesMap.get(emp.id);
      const empRef = doc(db, 'employees', emp.id);
      const empPayload = {
        employeeNumber: emp.employeeNumber,
        fullName: emp.fullName,
        departmentId: DEFAULT_DEPARTMENT_ID,
        jobTitle: existingEmp?.jobTitle || emp.jobTitle,
        workGroup: existingEmp?.workGroup || emp.workGroup,
        managerId: DIRECT_MANAGER_ADMIN_ID,
        role: (existingEmp?.role || 'employee') as UserRole,
        hireDate: existingEmp?.hireDate || '2024-01-01',
        authUid: existingEmp?.authUid || '',
        email: existingEmp?.email || employeeNumberToAuthEmail(emp.employeeNumber),
        phone: existingEmp?.phone || '',
        profileUpdateRequest: existingEmp?.profileUpdateRequest || '',
        isActive: existingEmp ? existingEmp.isActive : true,
        mustChangePassword: existingEmp ? existingEmp.mustChangePassword : true,
        updatedAt: serverTimestamp(),
      };
      if (existingEmp) {
        batch.update(empRef, empPayload);
      } else {
        batch.set(empRef, {
          ...empPayload,
          createdAt: serverTimestamp(),
        });
      }

      if (existingEmp?.authUid) {
        batch.set(doc(db, 'userMappings', existingEmp.authUid), {
          employeeId: emp.id,
          employeeNumber: emp.employeeNumber,
          departmentId: DEFAULT_DEPARTMENT_ID,
          managerId: DIRECT_MANAGER_ADMIN_ID,
          role: existingEmp.role || 'employee',
          isActive: existingEmp.isActive,
          updatedAt: serverTimestamp(),
        });
      }

      const balId = `${emp.id}_${activeYear}`;
      if (existingBalancesMap.has(balId)) {
        batch.update(doc(db, 'leaveBalances', balId), {
          managerId: DIRECT_MANAGER_ADMIN_ID,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(doc(db, 'leaveBalances', balId), {
          employeeId: emp.id,
          employeeNumber: emp.employeeNumber,
          departmentId: DEFAULT_DEPARTMENT_ID,
          managerId: DIRECT_MANAGER_ADMIN_ID,
          year: activeYear,
          annualEntitlement: DEFAULT_SYSTEM_SETTINGS.defaultAnnualEntitlement,
          carriedOverDays: 0,
          usedDays: 0,
          pendingDays: 0,
          remainingDays: DEFAULT_SYSTEM_SETTINGS.defaultAnnualEntitlement,
          updatedAt: serverTimestamp(),
        });
      }
    }

    // 6. System Settings (exact allowed schema keys)
    batch.set(doc(db, 'systemSettings', 'global'), {
      organizationNameAr: DEFAULT_SYSTEM_SETTINGS.organizationNameAr,
      defaultAnnualEntitlement: DEFAULT_SYSTEM_SETTINGS.defaultAnnualEntitlement,
      activeYear: DEFAULT_SYSTEM_SETTINGS.activeYear,
      allowCarryOver: DEFAULT_SYSTEM_SETTINGS.allowCarryOver,
      maxCarryOverDays: DEFAULT_SYSTEM_SETTINGS.maxCarryOverDays,
      weekendDays: DEFAULT_SYSTEM_SETTINGS.weekendDays,
      includeWeekendsInAnnual: DEFAULT_SYSTEM_SETTINGS.includeWeekendsInAnnual,
      excludeOfficialHolidays: DEFAULT_SYSTEM_SETTINGS.excludeOfficialHolidays,
      allowOverlappingDepartmentLeaves: DEFAULT_SYSTEM_SETTINGS.allowOverlappingDepartmentLeaves,
      maxConcurrentDepartmentLeaves: DEFAULT_SYSTEM_SETTINGS.maxConcurrentDepartmentLeaves,
      notificationsEnabled: DEFAULT_SYSTEM_SETTINGS.notificationsEnabled,
      seeded: true,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    // 7. Provision Firebase Auth Email/Password accounts for Admin (100889) + the 9 employees (skip already provisioned)
    let authProvisioned = 0;
    let authProviderDisabled = false;
    const allSeedTargets = [
      {
        id: DIRECT_MANAGER_ADMIN_ID,
        employeeNumber: DIRECT_MANAGER_ADMIN.employeeNumber,
        departmentId: DEFAULT_DEPARTMENT_ID,
        managerId: '',
        role: 'admin' as UserRole,
        isActive: true,
      },
      ...INITIAL_NINE_EMPLOYEES.map((emp) => ({
        id: emp.id,
        employeeNumber: emp.employeeNumber,
        departmentId: DEFAULT_DEPARTMENT_ID,
        managerId: DIRECT_MANAGER_ADMIN_ID,
        role: 'employee' as UserRole,
        isActive: true,
      })),
    ];

    for (const target of allSeedTargets) {
      if (existingEmployeesMap.get(target.id)?.authUid) continue;
      const res = await provisionEmployeeAuthAccount(target);
      if (res.providerDisabled) {
        authProviderDisabled = true;
        break;
      }
      if (res.success) {
        authProvisioned++;
      }
    }

    await writeAuditLog({
      actor,
      action: 'seed_database',
      targetCollection: 'employees',
      targetId: 'initial-10-with-manager',
      summary: `تهيئة/تحديث قاعدة البيانات: اعتماد المعتز ابوطالب (100889) رئيس قسم استلام الاصول كرئيس مباشر وربط الموظفين التسعة في قسم استلام الاصول لعام ${activeYear}`,
      previousValue: existingEmployeesMap.size > 0 ? `existing:${existingEmployeesMap.size}` : 'empty',
      newValue: `employees: 10 (manager: 100889 + 9 staff), authProvisioned: ${authProvisioned}`,
    });

    return {
      employeesSeeded: allSeedTargets.length,
      balancesSeeded: allSeedTargets.length,
      authProvisioned,
      authProviderDisabled,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seedInitialDatabase');
  }
}

export async function provisionAllMissingAuthAccounts(
  employees: Employee[],
  actor: ActorMeta
): Promise<{ provisioned: number; providerDisabled: boolean; failed: number }> {
  let provisioned = 0;
  let failed = 0;
  let providerDisabled = false;

  for (const emp of employees) {
    if (emp.authUid) continue;
    const res = await provisionEmployeeAuthAccount(emp);
    if (res.providerDisabled) {
      providerDisabled = true;
      break;
    }
    if (res.success) {
      provisioned++;
    } else {
      failed++;
    }
  }

  if (provisioned > 0) {
    await writeAuditLog({
      actor,
      action: 'provision_auth_accounts',
      targetCollection: 'employees',
      targetId: 'batch',
      summary: `تفعيل حسابات Firebase Authentication لعدد ${provisioned} موظف`,
      previousValue: '',
      newValue: `provisioned=${provisioned}`,
    });
  }

  return { provisioned, providerDisabled, failed };
}

/**
 * Create a single employee with annual balance + optional Auth account provisioning.
 */
export async function createEmployee(
  data: {
    employeeNumber: string;
    fullName: string;
    departmentId: string;
    jobTitle: string;
    workGroup?: string;
    managerId: string;
    role: UserRole;
    hireDate?: string;
    phone?: string;
    annualEntitlement: number;
    activeYear: number;
  },
  actor: ActorMeta
): Promise<{ employeeId: string; authResult: AuthProvisionResult }> {
  const empNum = data.employeeNumber.trim().replace(/\D/g, '');
  if (empNum.length < 4 || empNum.length > 20) {
    throw new Error('الرقم الوظيفي يجب أن يتكون من 4 إلى 20 رقماً.');
  }
  const employeeId = `emp-${empNum}`;
  const empRef = doc(db, 'employees', employeeId);

  try {
    const existingSnap = await getDoc(empRef);
    if (existingSnap.exists()) {
      throw new Error(`الرقم الوظيفي (${empNum}) مسجل مسبقاً في النظام.`);
    }

    const batch = writeBatch(db);
    batch.set(empRef, {
      employeeNumber: empNum,
      fullName: sanitizeString(data.fullName, 120),
      departmentId: sanitizeString(data.departmentId || DEFAULT_DEPARTMENT_ID, 128),
      jobTitle: sanitizeString(data.jobTitle || 'موظف', 120),
      workGroup: sanitizeString(data.workGroup || '', 60),
      managerId: sanitizeString(data.managerId || '', 128),
      role: data.role,
      hireDate: sanitizeString(data.hireDate || '', 20),
      authUid: '',
      email: employeeNumberToAuthEmail(empNum),
      phone: sanitizeString(data.phone || '', 30),
      profileUpdateRequest: '',
      isActive: true,
      mustChangePassword: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const balId = `${employeeId}_${data.activeYear}`;
    batch.set(doc(db, 'leaveBalances', balId), {
      employeeId,
      employeeNumber: empNum,
      departmentId: sanitizeString(data.departmentId || DEFAULT_DEPARTMENT_ID, 128),
      managerId: sanitizeString(data.managerId || '', 128),
      year: data.activeYear,
      annualEntitlement: data.annualEntitlement,
      carriedOverDays: 0,
      usedDays: 0,
      pendingDays: 0,
      remainingDays: data.annualEntitlement,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    const authResult = await provisionEmployeeAuthAccount({
      id: employeeId,
      employeeNumber: empNum,
      departmentId: data.departmentId || DEFAULT_DEPARTMENT_ID,
      managerId: data.managerId || '',
      role: data.role,
      isActive: true,
    });

    await writeAuditLog({
      actor,
      action: 'create_employee',
      targetCollection: 'employees',
      targetId: employeeId,
      summary: `إضافة موظف جديد: ${data.fullName} (${empNum})`,
      previousValue: '',
      newValue: `role=${data.role}, entitlement=${data.annualEntitlement}`,
    });

    return { employeeId, authResult };
  } catch (error) {
    if (error instanceof Error && error.message.includes('مسجل مسبقاً')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, `employees/${employeeId}`);
  }
}

/**
 * Update employee profile, role, managerId, active status, and synchronize userMappings + balances.
 */
export async function updateEmployeeRecord(
  existing: Employee,
  updates: {
    fullName: string;
    departmentId: string;
    jobTitle: string;
    workGroup?: string;
    managerId: string;
    role: UserRole;
    hireDate?: string;
    phone?: string;
    isActive: boolean;
    mustChangePassword?: boolean;
  },
  activeYear: number,
  actor: ActorMeta
): Promise<void> {
  const path = `employees/${existing.id}`;
  if (updates.managerId === existing.id) {
    throw new Error('لا يمكن تعيين الموظف كمدير مباشر لنفسه.');
  }

  try {
    const batch = writeBatch(db);
    const empRef = doc(db, 'employees', existing.id);
    batch.update(empRef, {
      fullName: sanitizeString(updates.fullName, 120),
      departmentId: sanitizeString(updates.departmentId, 128),
      jobTitle: sanitizeString(updates.jobTitle, 120),
      workGroup: sanitizeString(updates.workGroup ?? existing.workGroup ?? '', 60),
      managerId: sanitizeString(updates.managerId, 128),
      role: updates.role,
      hireDate: sanitizeString(updates.hireDate ?? existing.hireDate ?? '', 20),
      phone: sanitizeString(updates.phone ?? existing.phone ?? '', 30),
      isActive: updates.isActive,
      mustChangePassword: updates.mustChangePassword ?? existing.mustChangePassword,
      updatedAt: serverTimestamp(),
    });

    if (existing.authUid) {
      batch.set(doc(db, 'userMappings', existing.authUid), {
        employeeId: existing.id,
        employeeNumber: existing.employeeNumber,
        departmentId: sanitizeString(updates.departmentId, 128),
        managerId: sanitizeString(updates.managerId, 128),
        role: updates.role,
        isActive: updates.isActive,
        updatedAt: serverTimestamp(),
      });
    }

    // Keep current year's balance managerId & departmentId synchronized for manager RBAC queries
    const balRef = doc(db, 'leaveBalances', `${existing.id}_${activeYear}`);
    const balSnap = await getDoc(balRef);
    if (balSnap.exists()) {
      batch.update(balRef, {
        departmentId: sanitizeString(updates.departmentId, 128),
        managerId: sanitizeString(updates.managerId, 128),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();

    const actionType = existing.role !== updates.role ? 'change_role' : 'update_employee';
    await writeAuditLog({
      actor,
      action: actionType,
      targetCollection: 'employees',
      targetId: existing.id,
      summary: `تحديث بيانات الموظف ${existing.fullName} (${existing.employeeNumber})`,
      previousValue: `role=${existing.role}, manager=${existing.managerId}, active=${existing.isActive}`,
      newValue: `role=${updates.role}, manager=${updates.managerId}, active=${updates.isActive}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Admin adjustment of an employee's annual leave balance for a specific calendar year.
 */
export async function updateEmployeeBalance(
  employee: Employee,
  year: number,
  annualEntitlement: number,
  carriedOverDays: number,
  actor: ActorMeta
): Promise<void> {
  const balanceId = `${employee.id}_${year}`;
  const balRef = doc(db, 'leaveBalances', balanceId);

  try {
    let prevSummary = 'new';
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(balRef);
      if (snap.exists()) {
        const cur = snap.data() as LeaveBalance;
        prevSummary = `entitlement=${cur.annualEntitlement}, carry=${cur.carriedOverDays}, remaining=${cur.remainingDays}`;
        const newRemaining = Math.max(0, annualEntitlement + carriedOverDays - cur.usedDays);
        if (annualEntitlement + carriedOverDays < cur.usedDays) {
          throw new Error('لا يمكن تقليل الرصيد الإجمالي لأقل من الأيام المستخدمة فعلياً.');
        }
        tx.update(balRef, {
          annualEntitlement,
          carriedOverDays,
          remainingDays: newRemaining,
          managerId: employee.managerId || '',
          departmentId: employee.departmentId,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(balRef, {
          employeeId: employee.id,
          employeeNumber: employee.employeeNumber,
          departmentId: employee.departmentId,
          managerId: employee.managerId || '',
          year,
          annualEntitlement,
          carriedOverDays,
          usedDays: 0,
          pendingDays: 0,
          remainingDays: annualEntitlement + carriedOverDays,
          updatedAt: serverTimestamp(),
        });
      }
    });

    await writeAuditLog({
      actor,
      action: 'update_balance',
      targetCollection: 'leaveBalances',
      targetId: balanceId,
      summary: `تعديل الرصيد السنوي للموظف ${employee.fullName} لعام ${year}`,
      previousValue: prevSummary,
      newValue: `entitlement=${annualEntitlement}, carry=${carriedOverDays}`,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('الأيام المستخدمة')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `leaveBalances/${balanceId}`);
  }
}

/**
 * Admin marks an employee account for mandatory password reset on next login + logs audit trail.
 * Also attempts to set the Firebase Auth password to DEFAULT_TEMP_PASSWORD ('123456') if the account
 * currently uses the legacy '1234' or current '123456' temporary password.
 */
export async function adminFlagPasswordReset(
  employee: Employee,
  actor: ActorMeta,
  newPassword: string = DEFAULT_TEMP_PASSWORD,
  resetRequestId?: string
): Promise<{ passwordUpdatedToDefault: boolean }> {
  const path = `employees/${employee.id}`;
  const targetTempPassword = newPassword.trim() || DEFAULT_TEMP_PASSWORD;
  let passwordUpdatedToDefault = false;
  let handledByServer = false;
  try {
    // 1. Primary path: local/hosted Express Admin API (/api/admin/reset-password)
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (idToken) {
        const resp = await fetch(apiUrl('/api/admin/reset-password'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            employeeId: employee.id,
            newPassword: targetTempPassword,
            requestId: resetRequestId,
          }),
        });
        if (resp.ok) {
          const data = (await resp.json()) as { ok?: boolean };
          if (data?.ok) {
            passwordUpdatedToDefault = true;
            handledByServer = true;
          }
        }
      }
    } catch {
      // Local/hosted Admin API not running — try Cloud Function fallback
    }

    // 2. Fallback: Cloud Function (if deployed on Blaze)
    if (!passwordUpdatedToDefault) {
      try {
        const resetFn = httpsCallable<{ employeeId: string; newPassword: string }, { ok: boolean }>(
          functions,
          'adminResetEmployeePassword'
        );
        const result = await resetFn({ employeeId: employee.id, newPassword: targetTempPassword });
        if (result.data?.ok) {
          passwordUpdatedToDefault = true;
        }
      } catch {
        // Cloud Function not deployed yet or unreachable — fall back to client-side check for known temp passwords
      }
    }

    // 2. Fallback: client-side update if current password is a known temporary password ('1234' or '123456')
    if (!passwordUpdatedToDefault && employee.authUid) {
      const secondaryAuth = getSecondaryAuth();
      const email = employeeNumberToAuthEmail(employee.employeeNumber);
      for (const candidate of ['1234', '123456', DEFAULT_TEMP_PASSWORD]) {
        try {
          const derivedCandidate = await deriveAuthPassword(employee.employeeNumber, candidate);
          const cred = await signInWithEmailAndPassword(secondaryAuth, email, derivedCandidate);
          const newDerived = await deriveAuthPassword(employee.employeeNumber, targetTempPassword);
          await updatePassword(cred.user, newDerived);
          await signOut(secondaryAuth);
          passwordUpdatedToDefault = true;
          break;
        } catch {
          // User already changed to a custom password; client SDK cannot overwrite without Admin SDK
        }
      }
    }

    if (!handledByServer) {
      await updateDoc(doc(db, 'employees', employee.id), {
        mustChangePassword: true,
        updatedAt: serverTimestamp(),
      });
    }

    await createNotification({
      recipientEmployeeId: employee.id,
      recipientAuthUid: employee.authUid,
      title: 'طلب إعادة تعيين كلمة المرور',
      message: passwordUpdatedToDefault
        ? `قام الرئيس المباشر بتعيين كلمة المرور المؤقتة إلى (${targetTempPassword})، ويُرجى تغييرها عند الدخول القادم.`
        : 'قام الرئيس المباشر بتفعيل إلزامية تغيير كلمة المرور لحسابك عند الدخول القادم.',
      type: 'system',
    });

    await writeAuditLog({
      actor,
      action: 'reset_password',
      targetCollection: 'employees',
      targetId: employee.id,
      summary: passwordUpdatedToDefault
        ? `تعيين كلمة المرور المؤقتة إلى ${targetTempPassword} وإلزام التغيير للموظف ${employee.fullName} (${employee.employeeNumber})`
        : `إعادة تفعيل تغيير كلمة المرور للموظف ${employee.fullName} (${employee.employeeNumber})`,
      previousValue: `mustChangePassword=${employee.mustChangePassword}`,
      newValue: passwordUpdatedToDefault
        ? `mustChangePassword=true; tempPassword=${targetTempPassword}`
        : 'mustChangePassword=true',
    });

    return { passwordUpdatedToDefault };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Unauthenticated employee submits a forgot-password request on the LoginScreen -> routed to Direct Manager.
 */
export async function submitForgotPasswordRequest(
  employeeNumber: string,
  note: string = ''
): Promise<void> {
  const cleaned = employeeNumber.trim().replace(/\s+/g, '');
  if (!/^\d{4,20}$/.test(cleaned)) {
    throw new Error('يرجى إدخال رقم وظيفي صحيح مكوّن من أرقام فقط.');
  }
  const reqId = genSafeId('pwd');
  const path = `passwordResetRequests/${reqId}`;
  try {
    try {
      const resp = await fetch(apiUrl('/api/forgot-password'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ employeeNumber: cleaned, note: sanitizeString(note, 300) }),
      });
      if (resp.ok) return;
    } catch {
      // Fallback to direct Firestore write when rules are published
    }

    await setDoc(doc(db, 'passwordResetRequests', reqId), {
      employeeNumber: cleaned,
      note: sanitizeString(note, 300),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Direct Manager resolves a forgot-password request by setting a new temporary password and marking completed.
 */
export async function resolvePasswordResetRequest(params: {
  requestId: string;
  employee: Employee;
  newPassword: string;
  actor: ActorMeta;
}): Promise<{ passwordUpdatedToDefault: boolean }> {
  const { requestId, employee, newPassword, actor } = params;
  const cleanedPwd = newPassword.trim();
  if (cleanedPwd.length < 4) {
    throw new Error('كلمة المرور الجديدة يجب أن تكون 4 أرقام أو أحرف على الأقل.');
  }
  const res = await adminFlagPasswordReset(employee, actor, cleanedPwd, requestId);
  if (!res.passwordUpdatedToDefault) {
    await updateDoc(doc(db, 'passwordResetRequests', requestId), {
      status: 'completed',
      resolvedBy: actor.name,
      updatedAt: serverTimestamp(),
    });
  }
  return res;
}

export async function dismissPasswordResetRequest(requestId: string): Promise<void> {
  await updateDoc(doc(db, 'passwordResetRequests', requestId), {
    status: 'dismissed',
    updatedAt: serverTimestamp(),
  });
}

/**
 * Employee updates allowed personal contact info / submits HR profile update request.
 */
export async function updateOwnProfile(
  employee: Employee,
  phone: string,
  profileUpdateRequest: string,
  actor: ActorMeta
): Promise<void> {
  const path = `employees/${employee.id}`;
  try {
    await updateDoc(doc(db, 'employees', employee.id), {
      phone: sanitizeString(phone, 30),
      profileUpdateRequest: sanitizeString(profileUpdateRequest, 500),
      updatedAt: serverTimestamp(),
    });

    await writeAuditLog({
      actor,
      action: 'update_own_profile',
      targetCollection: 'employees',
      targetId: employee.id,
      summary: `تحديث بيانات التواصل أو طلب تعديل بيانات للموظف ${employee.fullName}`,
      previousValue: `phone=${employee.phone ?? ''}`,
      newValue: `phone=${phone}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Atomic submission of a new leave request via Firestore Transaction:
 * - Re-validates dates, balance, and overlap against live Firestore data
 * - Creates pending leaveRequest with unique request number
 * - Increments pendingDays on leaveBalances (never deducts remainingDays until approved!)
 * - Sends notification to direct manager
 * - Records audit log
 */
export async function submitLeaveRequest(params: {
  employee: Employee;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  notes: string;
  attachmentName?: string;
  holidays: Holiday[];
  settings: SystemSettings;
  existingRequests: LeaveRequest[];
  groupRequests?: LeaveRequest[];
  actor: ActorMeta;
}): Promise<{ requestId: string; requestNumber: string }> {
  const {
    employee,
    leaveType,
    startDate,
    endDate,
    notes,
    attachmentName,
    holidays,
    settings,
    existingRequests,
    groupRequests = [],
    actor,
  } = params;

  const isManagerOverride = actor.role === 'admin' || actor.role === 'manager';

  // Authoritative server-side group conflict check (enforced for regular employees; Direct Manager 100889 can override)
  if (employee.workGroup && !isManagerOverride) {
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (idToken) {
        const resp = await fetch(apiUrl('/api/leave/check-group-conflict'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            employeeId: employee.id,
            startDate,
            endDate,
          }),
        });
        if (resp.ok) {
          const check = (await resp.json()) as {
            conflict?: boolean;
            workGroup?: string;
            employeeName?: string;
            startDate?: string;
            endDate?: string;
          };
          if (check.conflict) {
            throw new Error(
              `لا يمكن أخذ إجازة في نفس الوقت مع الموظف (${check.employeeName}) في مجموعة (${check.workGroup}) للفترة ${check.startDate} إلى ${check.endDate}.`
            );
          }
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('لا يمكن أخذ إجازة في نفس الوقت')) {
        throw err;
      }
    }
  }

  const year = Number(startDate.slice(0, 4));
  const balanceId = `${employee.id}_${year}`;
  const balRef = doc(db, 'leaveBalances', balanceId);
  const requestId = genSafeId('req');
  const reqRef = doc(db, 'leaveRequests', requestId);
  const requestNumber = `LR-${year}-${String(Math.floor(1000 + Math.random() * 9000))}`;

  try {
    let computedDeducted = 0;
    let computedCalendar = 0;

    await runTransaction(db, async (tx) => {
      const balSnap = await tx.get(balRef);
      if (!balSnap.exists()) {
        throw new Error(`لا يوجد رصيد إجازات مسجل لعام ${year}. يرجى التواصل مع الرئيس المباشر.`);
      }
      const balance = balSnap.data() as LeaveBalance;

      const calc = calculateLeaveRequest({
        startDate,
        endDate,
        leaveType,
        holidays,
        settings,
        currentRemainingBalance: balance.remainingDays,
        existingRequests,
        workGroup: employee.workGroup,
        groupRequests,
        employeeId: employee.id,
        allowGroupOverride: isManagerOverride,
      });

      if (!calc.valid) {
        throw new Error(calc.error || 'تعذر التحقق من بيانات الإجازة.');
      }

      if (leaveType.deductsFromAnnual && balance.pendingDays + calc.deductedDays > balance.remainingDays) {
        throw new Error(
          `إجمالي الأيام المعلقة (${balance.pendingDays}) مع الطلب الجديد (${calc.deductedDays}) يتجاوز الرصيد المتبقي (${balance.remainingDays} يوماً).`
        );
      }

      computedDeducted = calc.deductedDays;
      computedCalendar = calc.totalCalendarDays;

      const payload: Record<string, unknown> = {
        requestNumber,
        employeeId: employee.id,
        employeeNumber: employee.employeeNumber,
        employeeName: employee.fullName,
        departmentId: employee.departmentId,
        managerId: employee.managerId || '',
        leaveTypeId: leaveType.id,
        leaveTypeName: leaveType.nameAr,
        year,
        startDate,
        endDate,
        totalCalendarDays: calc.totalCalendarDays,
        deductedDays: calc.deductedDays,
        overlappingHolidayDays: calc.overlappingHolidayDays,
        balanceBefore: balance.remainingDays,
        balanceAfter: calc.balanceAfter,
        notes: sanitizeString(notes, 1000),
        status: 'pending',
        submittedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (attachmentName && attachmentName.trim()) {
        payload.attachmentName = sanitizeString(attachmentName, 200);
      }

      tx.set(reqRef, payload);

      if (leaveType.deductsFromAnnual && calc.deductedDays > 0) {
        tx.update(balRef, {
          pendingDays: balance.pendingDays + calc.deductedDays,
          updatedAt: serverTimestamp(),
        });
      }
    });

    // Notify direct manager (in-app + email to motazz2020@gmail.com)
    if (employee.managerId) {
      await createNotification({
        recipientEmployeeId: employee.managerId,
        title: `طلب إجازة جديد (${requestNumber})`,
        message: `قدّم الموظف ${employee.fullName} طلب ${leaveType.nameAr} من ${startDate} إلى ${endDate} (${computedCalendar} أيام).`,
        type: 'request_submitted',
        relatedRequestId: requestId,
      });
    }

    if (!isManagerOverride) {
      auth.currentUser?.getIdToken().then((idToken) => {
        if (!idToken) return;
        fetch(apiUrl('/api/notify/leave-submitted'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            employeeName: employee.fullName,
            employeeNumber: employee.employeeNumber,
            leaveTypeName: leaveType.nameAr,
            startDate,
            endDate,
            totalCalendarDays: computedCalendar,
            requestNumber,
          }),
        }).catch(() => {});
      }).catch(() => {});
    }

    await writeAuditLog({
      actor,
      action: 'submit_leave',
      targetCollection: 'leaveRequests',
      targetId: requestId,
      summary: `تقديم طلب إجازة ${requestNumber} للموظف ${employee.fullName} (${startDate} إلى ${endDate})`,
      previousValue: '',
      newValue: `status=pending, calendarDays=${computedCalendar}, deductedDays=${computedDeducted}`,
    });

    return { requestId, requestNumber };
  } catch (error) {
    if (
      error instanceof Error &&
      !error.message.includes('Missing or insufficient permissions') &&
      !error.message.includes('permission-denied')
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, `leaveRequests/${requestId}`);
  }
}

/**
 * Atomic Manager/Admin decision transaction:
 * - Prevents double approval (enforces status === 'pending')
 * - Prevents self-approval
 * - Re-checks live balance before atomic deduction on 'approved'
 * - Releases pendingDays on 'rejected' or 'returned'
 * - Requires rejectionReason on 'rejected' or 'returned'
 */
export async function decideLeaveRequest(params: {
  requestId: string;
  decision: 'approved' | 'rejected' | 'returned';
  reason?: string;
  actor: ActorMeta;
  isAdminActor: boolean;
}): Promise<void> {
  const { requestId, decision, reason = '', actor, isAdminActor } = params;
  const reqRef = doc(db, 'leaveRequests', requestId);

  if ((decision === 'rejected' || decision === 'returned') && reason.trim().length < 3) {
    throw new Error('يرجى كتابة سبب واضح (3 أحرف على الأقل) عند الرفض أو الإعادة للتعديل.');
  }

  let empIdForNotif = '';
  let reqNumber = '';
  let prevStatus = '';
  let deductedDaysVal = 0;

  try {
    await runTransaction(db, async (tx) => {
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists()) {
        throw new Error('طلب الإجازة غير موجود.');
      }
      const reqData = reqSnap.data() as LeaveRequest;
      prevStatus = reqData.status;
      empIdForNotif = reqData.employeeId;
      reqNumber = reqData.requestNumber;
      deductedDaysVal = reqData.deductedDays;

      if (reqData.status !== 'pending') {
        throw new Error('تم البت في هذا الطلب مسبقاً ولا يمكن اعتماده أو تعديله مرة أخرى.');
      }

      if (!isAdminActor && actor.employeeId && reqData.employeeId === actor.employeeId) {
        throw new Error('لا يمكن اعتماد أو رفض طلب الإجازة الشخصي بنفسك.');
      }

      if (!isAdminActor && actor.employeeId && reqData.managerId !== actor.employeeId) {
        throw new Error('هذا الطلب خارج نطاق صلاحياتك الإدارية.');
      }

      const balRef = doc(db, 'leaveBalances', `${reqData.employeeId}_${reqData.year}`);
      const balSnap = await tx.get(balRef);
      if (!balSnap.exists()) {
        throw new Error('سجل رصيد الموظف لهذه السنة غير موجود.');
      }
      const balance = balSnap.data() as LeaveBalance;

      const deciderId = actor.employeeId || actor.uid;
      const newPending = Math.max(0, balance.pendingDays - reqData.deductedDays);

      if (decision === 'approved') {
        if (reqData.deductedDays > balance.remainingDays) {
          throw new Error(
            `الرصيد المتاح حالياً (${balance.remainingDays} يوماً) غير كافٍ لاعتماد ${reqData.deductedDays} يوماً.`
          );
        }
        const newUsed = balance.usedDays + reqData.deductedDays;
        const newRemaining = balance.annualEntitlement + balance.carriedOverDays - newUsed;

        tx.update(balRef, {
          usedDays: newUsed,
          pendingDays: newPending,
          remainingDays: newRemaining,
          updatedAt: serverTimestamp(),
        });

        tx.update(reqRef, {
          status: 'approved',
          decidedBy: deciderId,
          decidedByName: sanitizeString(actor.name, 120),
          decidedAt: serverTimestamp(),
          balanceBefore: balance.remainingDays,
          balanceAfter: newRemaining,
          updatedAt: serverTimestamp(),
        });
      } else {
        // Rejected or Returned -> release pendingDays, keep remainingDays untouched
        if (reqData.deductedDays > 0) {
          tx.update(balRef, {
            usedDays: balance.usedDays,
            pendingDays: newPending,
            remainingDays: balance.remainingDays,
            updatedAt: serverTimestamp(),
          });
        }

        tx.update(reqRef, {
          status: decision,
          decidedBy: deciderId,
          decidedByName: sanitizeString(actor.name, 120),
          decidedAt: serverTimestamp(),
          rejectionReason: sanitizeString(reason, 600),
          updatedAt: serverTimestamp(),
        });
      }
    });

    const titleMap = {
      approved: `تم اعتماد طلب الإجازة (${reqNumber})`,
      rejected: `تم رفض طلب الإجازة (${reqNumber})`,
      returned: `تمت إعادة طلب الإجازة للتعديل (${reqNumber})`,
    };
    const msgMap = {
      approved: `وافق ${actor.name} على طلب إجازتك رقم ${reqNumber} وتم خصم ${deductedDaysVal} أيام من رصيدك.`,
      rejected: `رفض ${actor.name} طلب إجازتك رقم ${reqNumber}. السبب: ${reason}`,
      returned: `أعاد ${actor.name} طلب إجازتك رقم ${reqNumber} للتعديل. الملاحظة: ${reason}`,
    };
    const typeMap: Record<'approved' | 'rejected' | 'returned', NotificationType> = {
      approved: 'request_approved',
      rejected: 'request_rejected',
      returned: 'request_returned',
    };

    let recipientAuthUid: string | undefined;
    try {
      const empSnap = await getDoc(doc(db, 'employees', empIdForNotif));
      if (empSnap.exists()) {
        recipientAuthUid = (empSnap.data() as { authUid?: string })?.authUid || undefined;
      }
    } catch {
      // Non-blocking lookup
    }

    await createNotification({
      recipientEmployeeId: empIdForNotif,
      recipientAuthUid,
      title: titleMap[decision],
      message: msgMap[decision],
      type: typeMap[decision],
      relatedRequestId: requestId,
    });

    await writeAuditLog({
      actor,
      action: `${decision}_leave`,
      targetCollection: 'leaveRequests',
      targetId: requestId,
      summary: `${titleMap[decision]} بواسطة ${actor.name}`,
      previousValue: `status=${prevStatus}`,
      newValue: `status=${decision}${reason ? `, reason=${reason}` : ''}`,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      !error.message.includes('Missing or insufficient permissions') &&
      !error.message.includes('permission-denied')
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `leaveRequests/${requestId}`);
  }
}

/**
 * Atomic cancellation transaction:
 * - Employee cancels own 'pending' or 'returned' request (releases pendingDays)
 * - Admin can cancel an 'approved' leave with documented balance restoration!
 */
export async function cancelLeaveRequest(params: {
  requestId: string;
  actor: ActorMeta;
  isAdminActor: boolean;
  reason?: string;
}): Promise<void> {
  const { requestId, actor, isAdminActor, reason = '' } = params;
  const reqRef = doc(db, 'leaveRequests', requestId);

  let reqNumber = '';
  let empId = '';
  let managerId = '';
  let prevStatus = '';
  let restoredDays = 0;

  try {
    await runTransaction(db, async (tx) => {
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists()) throw new Error('الطلب غير موجود.');
      const reqData = reqSnap.data() as LeaveRequest;
      reqNumber = reqData.requestNumber;
      empId = reqData.employeeId;
      managerId = reqData.managerId;
      prevStatus = reqData.status;

      if (reqData.status === 'cancelled' || reqData.status === 'rejected') {
        throw new Error('الطلب ملغى أو مرفوض بالفعل.');
      }
      if (reqData.status === 'approved' && !isAdminActor) {
        throw new Error('إلغاء الإجازة المعتمدة واستعادة الرصيد يتطلب صلاحية الرئيس المباشر.');
      }

      const balRef = doc(db, 'leaveBalances', `${reqData.employeeId}_${reqData.year}`);
      const balSnap = await tx.get(balRef);
      if (balSnap.exists()) {
        const balance = balSnap.data() as LeaveBalance;
        if (reqData.status === 'pending' && reqData.deductedDays > 0) {
          tx.update(balRef, {
            pendingDays: Math.max(0, balance.pendingDays - reqData.deductedDays),
            updatedAt: serverTimestamp(),
          });
        } else if (reqData.status === 'approved' && reqData.deductedDays > 0) {
          restoredDays = reqData.deductedDays;
          const newUsed = Math.max(0, balance.usedDays - reqData.deductedDays);
          const newRemaining = balance.annualEntitlement + balance.carriedOverDays - newUsed;
          tx.update(balRef, {
            usedDays: newUsed,
            remainingDays: newRemaining,
            updatedAt: serverTimestamp(),
          });
        }
      }

      const updateFields: Record<string, unknown> = {
        status: 'cancelled',
        updatedAt: serverTimestamp(),
      };
      if (isAdminActor && reason.trim()) {
        updateFields.rejectionReason = sanitizeString(reason, 600);
      }
      tx.update(reqRef, updateFields);
    });

    if (prevStatus === 'approved') {
      await createNotification({
        recipientEmployeeId: empId,
        title: `إلغاء إجازة معتمدة واستعادة الرصيد (${reqNumber})`,
        message: `تم إلغاء الإجازة رقم ${reqNumber} وإعادة ${restoredDays} أيام إلى رصيدك السنوي.`,
        type: 'request_cancelled',
        relatedRequestId: requestId,
      });
    } else if (managerId) {
      await createNotification({
        recipientEmployeeId: managerId,
        title: `إلغاء طلب إجازة (${reqNumber})`,
        message: `قام الموظف بإلغاء طلب الإجازة المعلق رقم ${reqNumber}.`,
        type: 'request_cancelled',
        relatedRequestId: requestId,
      });
    }

    await writeAuditLog({
      actor,
      action: 'cancel_leave',
      targetCollection: 'leaveRequests',
      targetId: requestId,
      summary: `إلغاء طلب الإجازة ${reqNumber}${restoredDays > 0 ? ` واستعادة ${restoredDays} أيام للرصيد` : ''}`,
      previousValue: `status=${prevStatus}`,
      newValue: `status=cancelled, restoredDays=${restoredDays}`,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      !error.message.includes('Missing or insufficient permissions') &&
      !error.message.includes('permission-denied')
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `leaveRequests/${requestId}`);
  }
}

/**
 * Direct Manager / Admin permanently deletes an approved (or pending) leave request
 * and atomically restores deductedDays (or releases pendingDays) on leaveBalances.
 */
export async function deleteLeaveRequestAdmin(params: {
  requestId: string;
  actor: ActorMeta;
  reason?: string;
}): Promise<{ restoredDays: number }> {
  const { requestId, actor, reason = '' } = params;
  const reqRef = doc(db, 'leaveRequests', requestId);

  let empId = '';
  let reqNumber = '';
  let prevStatus = '';
  let restoredDays = 0;

  try {
    await runTransaction(db, async (tx) => {
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists()) {
        throw new Error('طلب الإجازة غير موجود.');
      }
      const reqData = reqSnap.data() as LeaveRequest;
      empId = reqData.employeeId;
      reqNumber = reqData.requestNumber;
      prevStatus = reqData.status;

      const balRef = doc(db, 'leaveBalances', `${reqData.employeeId}_${reqData.year}`);
      const balSnap = await tx.get(balRef);
      if (balSnap.exists()) {
        const balance = balSnap.data() as LeaveBalance;
        if (reqData.status === 'pending' && reqData.deductedDays > 0) {
          tx.update(balRef, {
            usedDays: balance.usedDays,
            pendingDays: Math.max(0, balance.pendingDays - reqData.deductedDays),
            remainingDays: balance.remainingDays,
            updatedAt: serverTimestamp(),
          });
        } else if (reqData.status === 'approved' && reqData.deductedDays > 0) {
          const newUsed = Math.max(0, balance.usedDays - reqData.deductedDays);
          const newRemaining = balance.annualEntitlement + balance.carriedOverDays - newUsed;
          restoredDays = reqData.deductedDays;
          tx.update(balRef, {
            usedDays: newUsed,
            pendingDays: balance.pendingDays,
            remainingDays: newRemaining,
            updatedAt: serverTimestamp(),
          });
        }
      }

      tx.delete(reqRef);
    });

    if (empId) {
      await createNotification({
        recipientEmployeeId: empId,
        title: `حذف إجازة معتمدة (${reqNumber})`,
        message: `قام الرئيس المباشر بحذف الإجازة رقم ${reqNumber}${restoredDays > 0 ? ` وإعادة ${restoredDays} أيام إلى رصيدك` : ''}.${reason.trim() ? ` السبب: ${reason.trim()}` : ''}`,
        type: 'request_cancelled',
        relatedRequestId: requestId,
      });
    }

    await writeAuditLog({
      actor,
      action: 'delete_leave',
      targetCollection: 'leaveRequests',
      targetId: requestId,
      summary: `حذف الإجازة ${reqNumber}${restoredDays > 0 ? ` واستعادة ${restoredDays} أيام للرصيد` : ''}`,
      previousValue: `status=${prevStatus}`,
      newValue: `deleted=true, restoredDays=${restoredDays}${reason.trim() ? `, reason=${reason.trim()}` : ''}`,
    });

    return { restoredDays };
  } catch (error) {
    if (
      error instanceof Error &&
      !error.message.includes('Missing or insufficient permissions') &&
      !error.message.includes('permission-denied')
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, `leaveRequests/${requestId}`);
  }
}

/**
 * Employee edits and resubmits a 'returned' leave request.
 */
export async function resubmitReturnedRequest(params: {
  request: LeaveRequest;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  notes: string;
  attachmentName?: string;
  holidays: Holiday[];
  settings: SystemSettings;
  existingRequests: LeaveRequest[];
  groupRequests?: LeaveRequest[];
  actor: ActorMeta;
}): Promise<void> {
  const { request, leaveType, startDate, endDate, notes, attachmentName, holidays, settings, existingRequests, groupRequests = [], actor } = params;
  const isManagerOverride = actor.role === 'admin' || actor.role === 'manager';
  const year = Number(startDate.slice(0, 4));
  const reqRef = doc(db, 'leaveRequests', request.id);
  const balRef = doc(db, 'leaveBalances', `${request.employeeId}_${year}`);

  try {
    // Authoritative server-side group conflict check (enforced for regular employees only)
    if (!isManagerOverride) {
      try {
        const idToken = await auth.currentUser?.getIdToken();
        if (idToken) {
          const resp = await fetch(apiUrl('/api/leave/check-group-conflict'), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              employeeId: request.employeeId,
              startDate,
              endDate,
              excludeRequestId: request.id,
            }),
          });
          if (resp.ok) {
            const check = (await resp.json()) as {
              conflict?: boolean;
              workGroup?: string;
              employeeName?: string;
              startDate?: string;
              endDate?: string;
            };
            if (check.conflict) {
              throw new Error(
                `لا يمكن أخذ إجازة في نفس الوقت مع الموظف (${check.employeeName}) في مجموعة (${check.workGroup}) للفترة ${check.startDate} إلى ${check.endDate}.`
              );
            }
          }
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('لا يمكن أخذ إجازة في نفس الوقت')) {
          throw err;
        }
      }
    }

    await runTransaction(db, async (tx) => {
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists()) throw new Error('الطلب غير موجود.');
      const curReq = reqSnap.data() as LeaveRequest;
      if (curReq.status !== 'returned') {
        throw new Error('يمكن تعديل وإعادة إرسال الطلبات المعادة للتعديل فقط.');
      }

      const balSnap = await tx.get(balRef);
      if (!balSnap.exists()) throw new Error(`لا يوجد رصيد مسجل لعام ${year}.`);
      const balance = balSnap.data() as LeaveBalance;

      const calc = calculateLeaveRequest({
        startDate,
        endDate,
        leaveType,
        holidays,
        settings,
        currentRemainingBalance: balance.remainingDays,
        existingRequests,
        excludeRequestId: request.id,
        groupRequests,
        employeeId: request.employeeId,
        allowGroupOverride: isManagerOverride,
      });

      if (!calc.valid) {
        throw new Error(calc.error || 'تعذر التحقق من التواريخ المعدلة.');
      }

      const updateObj: Record<string, unknown> = {
        leaveTypeId: leaveType.id,
        leaveTypeName: leaveType.nameAr,
        startDate,
        endDate,
        year,
        totalCalendarDays: calc.totalCalendarDays,
        deductedDays: calc.deductedDays,
        overlappingHolidayDays: calc.overlappingHolidayDays,
        balanceBefore: balance.remainingDays,
        balanceAfter: calc.balanceAfter,
        notes: sanitizeString(notes, 1000),
        status: 'pending',
        updatedAt: serverTimestamp(),
      };
      if (attachmentName !== undefined) {
        updateObj.attachmentName = sanitizeString(attachmentName, 200);
      }

      tx.update(reqRef, updateObj);

      if (leaveType.deductsFromAnnual && calc.deductedDays > 0) {
        tx.update(balRef, {
          pendingDays: balance.pendingDays + calc.deductedDays,
          updatedAt: serverTimestamp(),
        });
      }
    });

    if (request.managerId) {
      await createNotification({
        recipientEmployeeId: request.managerId,
        title: `إعادة إرسال طلب إجازة (${request.requestNumber})`,
        message: `قام الموظف ${request.employeeName} بتعديل وإعادة إرسال الطلب ${request.requestNumber}.`,
        type: 'request_submitted',
        relatedRequestId: request.id,
      });
    }

    await writeAuditLog({
      actor,
      action: 'resubmit_leave',
      targetCollection: 'leaveRequests',
      targetId: request.id,
      summary: `إعادة إرسال طلب الإجازة المعدل ${request.requestNumber}`,
      previousValue: 'status=returned',
      newValue: `status=pending, range=${startDate}..${endDate}`,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      !error.message.includes('Missing or insufficient permissions') &&
      !error.message.includes('permission-denied')
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `leaveRequests/${request.id}`);
  }
}

/**
 * Explicit Admin-triggered annual calendar-year balance rollover (Jan 1 policy).
 */
export async function initializeNewYearBalances(params: {
  employees: Employee[];
  previousYearBalances: LeaveBalance[];
  targetYear: number;
  settings: SystemSettings;
  actor: ActorMeta;
}): Promise<{ createdCount: number }> {
  const { employees, previousYearBalances, targetYear, settings, actor } = params;
  const prevByEmp = new Map(previousYearBalances.map((b) => [b.employeeId, b]));
  let createdCount = 0;

  try {
    const batch = writeBatch(db);
    for (const emp of employees) {
      if (!emp.isActive) continue;
      const balId = `${emp.id}_${targetYear}`;
      const balRef = doc(db, 'leaveBalances', balId);
      const existingSnap = await getDoc(balRef);
      if (existingSnap.exists()) continue;

      const prevBal = prevByEmp.get(emp.id);
      const carryOver =
        settings.allowCarryOver && prevBal
          ? Math.min(Math.max(0, prevBal.remainingDays), settings.maxCarryOverDays)
          : 0;
      const entitlement = settings.defaultAnnualEntitlement;

      batch.set(balRef, {
        employeeId: emp.id,
        employeeNumber: emp.employeeNumber,
        departmentId: emp.departmentId,
        managerId: emp.managerId || '',
        year: targetYear,
        annualEntitlement: entitlement,
        carriedOverDays: carryOver,
        usedDays: 0,
        pendingDays: 0,
        remainingDays: entitlement + carryOver,
        updatedAt: serverTimestamp(),
      });
      createdCount++;
    }

    if (createdCount > 0) {
      await batch.commit();
      await writeAuditLog({
        actor,
        action: 'rollover_year_balances',
        targetCollection: 'leaveBalances',
        targetId: String(targetYear),
        summary: `إنشاء وتجديد الأرصدة السنوية لعام ${targetYear} لعدد ${createdCount} موظف`,
        previousValue: `activeYear=${settings.activeYear}`,
        newValue: `targetYear=${targetYear}, created=${createdCount}, carryOver=${settings.allowCarryOver}`,
      });
    }

    return { createdCount };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `leaveBalances_${targetYear}`);
  }
}

export async function saveSystemSettings(
  settings: Omit<SystemSettings, 'id' | 'updatedAt'>,
  actor: ActorMeta
): Promise<void> {
  try {
    await setDoc(doc(db, 'systemSettings', 'global'), {
      organizationNameAr: sanitizeString(settings.organizationNameAr, 160),
      defaultAnnualEntitlement: Number(settings.defaultAnnualEntitlement),
      activeYear: Number(settings.activeYear),
      allowCarryOver: Boolean(settings.allowCarryOver),
      maxCarryOverDays: Number(settings.maxCarryOverDays),
      weekendDays: settings.weekendDays,
      includeWeekendsInAnnual: Boolean(settings.includeWeekendsInAnnual),
      excludeOfficialHolidays: Boolean(settings.excludeOfficialHolidays),
      allowOverlappingDepartmentLeaves: Boolean(settings.allowOverlappingDepartmentLeaves),
      maxConcurrentDepartmentLeaves: Number(settings.maxConcurrentDepartmentLeaves),
      notificationsEnabled: Boolean(settings.notificationsEnabled),
      seeded: Boolean(settings.seeded),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      actor,
      action: 'update_settings',
      targetCollection: 'systemSettings',
      targetId: 'global',
      summary: 'تحديث إعدادات النظام وسياسة الإجازات',
      previousValue: '',
      newValue: `year=${settings.activeYear}, entitlement=${settings.defaultAnnualEntitlement}, carryOver=${settings.allowCarryOver}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'systemSettings/global');
  }
}

export async function saveLeaveType(
  leaveType: Omit<LeaveType, 'id' | 'createdAt' | 'updatedAt'>,
  existingId: string | null,
  actor: ActorMeta
): Promise<void> {
  const id = existingId || genSafeId('lt');
  const ref = doc(db, 'leaveTypes', id);
  try {
    if (existingId) {
      await updateDoc(ref, {
        nameAr: sanitizeString(leaveType.nameAr, 100),
        nameEn: sanitizeString(leaveType.nameEn, 100),
        code: sanitizeString(leaveType.code.toUpperCase().replace(/[^A-Z0-9_-]/g, ''), 32),
        deductsFromAnnual: leaveType.deductsFromAnnual,
        requiresAttachment: leaveType.requiresAttachment,
        maxDaysPerRequest: leaveType.maxDaysPerRequest,
        isActive: leaveType.isActive,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        nameAr: sanitizeString(leaveType.nameAr, 100),
        nameEn: sanitizeString(leaveType.nameEn, 100),
        code: sanitizeString(leaveType.code.toUpperCase().replace(/[^A-Z0-9_-]/g, ''), 32),
        deductsFromAnnual: leaveType.deductsFromAnnual,
        requiresAttachment: leaveType.requiresAttachment,
        maxDaysPerRequest: leaveType.maxDaysPerRequest,
        isActive: leaveType.isActive,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await writeAuditLog({
      actor,
      action: existingId ? 'update_leave_type' : 'create_leave_type',
      targetCollection: 'leaveTypes',
      targetId: id,
      summary: `${existingId ? 'تحديث' : 'إضافة'} نوع إجازة: ${leaveType.nameAr}`,
      previousValue: '',
      newValue: `code=${leaveType.code}, deducts=${leaveType.deductsFromAnnual}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `leaveTypes/${id}`);
  }
}

export async function saveHoliday(
  holiday: Omit<Holiday, 'id' | 'createdAt' | 'updatedAt'>,
  existingId: string | null,
  actor: ActorMeta
): Promise<void> {
  const id = existingId || genSafeId('hol');
  const ref = doc(db, 'holidays', id);
  try {
    if (existingId) {
      await updateDoc(ref, {
        nameAr: sanitizeString(holiday.nameAr, 120),
        startDate: holiday.startDate,
        endDate: holiday.endDate,
        year: holiday.year,
        excludeFromDeduction: holiday.excludeFromDeduction,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        nameAr: sanitizeString(holiday.nameAr, 120),
        startDate: holiday.startDate,
        endDate: holiday.endDate,
        year: holiday.year,
        excludeFromDeduction: holiday.excludeFromDeduction,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await writeAuditLog({
      actor,
      action: existingId ? 'update_holiday' : 'create_holiday',
      targetCollection: 'holidays',
      targetId: id,
      summary: `${existingId ? 'تحديث' : 'إضافة'} عطلة رسمية: ${holiday.nameAr}`,
      previousValue: '',
      newValue: `${holiday.startDate}..${holiday.endDate}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `holidays/${id}`);
  }
}

export async function removeHoliday(holidayId: string, nameAr: string, actor: ActorMeta): Promise<void> {
  try {
    await deleteDoc(doc(db, 'holidays', holidayId));
    await writeAuditLog({
      actor,
      action: 'delete_holiday',
      targetCollection: 'holidays',
      targetId: holidayId,
      summary: `حذف العطلة الرسمية: ${nameAr}`,
      previousValue: nameAr,
      newValue: 'deleted',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `holidays/${holidayId}`);
  }
}

export async function saveDepartment(
  dept: Omit<Department, 'id' | 'createdAt' | 'updatedAt'>,
  existingId: string | null,
  actor: ActorMeta
): Promise<void> {
  const id = existingId || genSafeId('dept');
  const ref = doc(db, 'departments', id);
  try {
    if (existingId) {
      await updateDoc(ref, {
        nameAr: sanitizeString(dept.nameAr, 120),
        nameEn: sanitizeString(dept.nameEn, 120),
        code: sanitizeString(dept.code.toUpperCase().replace(/[^A-Z0-9_-]/g, ''), 32),
        managerEmployeeId: sanitizeString(dept.managerEmployeeId, 128),
        isActive: dept.isActive,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        nameAr: sanitizeString(dept.nameAr, 120),
        nameEn: sanitizeString(dept.nameEn, 120),
        code: sanitizeString(dept.code.toUpperCase().replace(/[^A-Z0-9_-]/g, ''), 32),
        managerEmployeeId: sanitizeString(dept.managerEmployeeId, 128),
        isActive: dept.isActive,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await writeAuditLog({
      actor,
      action: existingId ? 'update_department' : 'create_department',
      targetCollection: 'departments',
      targetId: id,
      summary: `${existingId ? 'تحديث' : 'إضافة'} قسم: ${dept.nameAr}`,
      previousValue: '',
      newValue: `code=${dept.code}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `departments/${id}`);
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), { isRead: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

export async function markAllNotificationsRead(notificationIds: string[]): Promise<void> {
  if (notificationIds.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const id of notificationIds.slice(0, 50)) {
      batch.update(doc(db, 'notifications', id), { isRead: true });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'notifications/batch');
  }
}

export async function fetchAuditLogs(maxCount = 100) {
  try {
    const q = query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(maxCount));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'auditLogs');
  }
}

export async function fetchEmployeeByAuthUid(uid: string): Promise<Employee | null> {
  try {
    const mapSnap = await getDoc(doc(db, 'userMappings', uid));
    if (mapSnap.exists()) {
      const mapping = mapSnap.data();
      const empSnap = await getDoc(doc(db, 'employees', mapping.employeeId));
      if (empSnap.exists()) {
        return { id: empSnap.id, ...(empSnap.data() as Omit<Employee, 'id'>) };
      }
    }
    const q = query(collection(db, 'employees'), where('authUid', '==', uid), limit(1));
    const res = await getDocs(q);
    if (!res.empty) {
      const d = res.docs[0];
      return { id: d.id, ...(d.data() as Omit<Employee, 'id'>) };
    }
    // Bootstrapped Admin fallback (Google or 100889): link automatically to Direct Manager & Head of Department (100889)
    const isDirectManagerAuth =
      auth.currentUser?.uid === uid &&
      ((auth.currentUser?.email === BOOTSTRAPPED_ADMIN_EMAIL && auth.currentUser?.emailVerified) ||
        auth.currentUser?.email === employeeNumberToAuthEmail(DIRECT_MANAGER_ADMIN.employeeNumber));

    if (isDirectManagerAuth) {
      const adminSnap = await getDoc(doc(db, 'employees', DIRECT_MANAGER_ADMIN_ID));
      if (adminSnap.exists()) {
        const empData = { id: adminSnap.id, ...(adminSnap.data() as Omit<Employee, 'id'>) };
        await setDoc(
          doc(db, 'userMappings', uid),
          {
            employeeId: empData.id,
            employeeNumber: empData.employeeNumber,
            departmentId: empData.departmentId,
            managerId: empData.managerId || '',
            role: 'admin',
            isActive: empData.isActive,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        return empData;
      }
    }
    return null;
  } catch (error) {
    // Expected when bootstrapped admin has no employee doc yet
    console.warn('fetchEmployeeByAuthUid note:', error);
    return null;
  }
}
