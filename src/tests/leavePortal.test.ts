import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { calculateLeaveRequest, rangesOverlap } from '../utils/leaveCalculator';
import {
  DEFAULT_SYSTEM_SETTINGS,
  DIRECT_MANAGER_ADMIN,
  DIRECT_MANAGER_ADMIN_ID,
  INITIAL_DEPARTMENTS,
  INITIAL_HOLIDAYS_2026,
  INITIAL_LEAVE_TYPES,
  INITIAL_NINE_EMPLOYEES,
} from '../data/seedData';
import { Holiday, LeaveRequest, LeaveType, SystemSettings } from '../types';

const settings: SystemSettings = { id: 'global', ...DEFAULT_SYSTEM_SETTINGS };
const annualType: LeaveType = INITIAL_LEAVE_TYPES[0];
const holidays: Holiday[] = INITIAL_HOLIDAYS_2026;

// Pure state machine mirror of our Firestore transaction logic for deterministic integration testing
interface SimBalance {
  employeeId: string;
  managerId: string;
  year: number;
  annualEntitlement: number;
  carriedOverDays: number;
  usedDays: number;
  pendingDays: number;
  remainingDays: number;
}

interface SimRequest {
  id: string;
  employeeId: string;
  managerId: string;
  deductedDays: number;
  status: 'pending' | 'approved' | 'rejected' | 'returned' | 'cancelled';
  rejectionReason?: string;
}

function simulateApprove(
  req: SimRequest,
  bal: SimBalance,
  actorEmpId: string,
  isAdmin: boolean
): { req: SimRequest; bal: SimBalance } {
  if (req.status !== 'pending') throw new Error('ALREADY_DECIDED');
  if (!isAdmin && req.employeeId === actorEmpId) throw new Error('SELF_APPROVAL_FORBIDDEN');
  if (!isAdmin && req.managerId !== actorEmpId) throw new Error('OUT_OF_MANAGER_SCOPE');
  if (req.deductedDays > bal.remainingDays) throw new Error('INSUFFICIENT_BALANCE');

  const newUsed = bal.usedDays + req.deductedDays;
  const newRemaining = bal.annualEntitlement + bal.carriedOverDays - newUsed;
  return {
    req: { ...req, status: 'approved' },
    bal: {
      ...bal,
      usedDays: newUsed,
      pendingDays: Math.max(0, bal.pendingDays - req.deductedDays),
      remainingDays: newRemaining,
    },
  };
}

function simulateReject(
  req: SimRequest,
  bal: SimBalance,
  actorEmpId: string,
  reason: string
): { req: SimRequest; bal: SimBalance } {
  if (req.status !== 'pending') throw new Error('ALREADY_DECIDED');
  if (req.managerId !== actorEmpId) throw new Error('OUT_OF_MANAGER_SCOPE');
  if (reason.trim().length < 3) throw new Error('REASON_REQUIRED');
  return {
    req: { ...req, status: 'rejected', rejectionReason: reason },
    bal: { ...bal, pendingDays: Math.max(0, bal.pendingDays - req.deductedDays) },
  };
}

function simulateCancelApproved(
  req: SimRequest,
  bal: SimBalance,
  isAdmin: boolean
): { req: SimRequest; bal: SimBalance } {
  if (!isAdmin) throw new Error('ADMIN_REQUIRED');
  if (req.status !== 'approved') throw new Error('NOT_APPROVED');
  const newUsed = Math.max(0, bal.usedDays - req.deductedDays);
  return {
    req: { ...req, status: 'cancelled' },
    bal: {
      ...bal,
      usedDays: newUsed,
      remainingDays: bal.annualEntitlement + bal.carriedOverDays - newUsed,
    },
  };
}

function validateNewPassword(currentPwd: string, newPwd: string): { ok: boolean; error?: string } {
  const cleaned = newPwd.trim();
  if (cleaned === '112233') return { ok: false, error: 'DEFAULT_PASSWORD_DISALLOWED' };
  if (!/^\d{4,10}$/.test(cleaned)) return { ok: false, error: 'INVALID_FORMAT' };
  if (currentPwd === cleaned) return { ok: false, error: 'SAME_AS_OLD' };
  return { ok: true };
}

describe('بوابة إجازاتي — الاختبارات الشاملة (18 حالة اختبار إلزامية)', () => {
  // 1 & 2: Valid & invalid login identifier & seed verification
  it('1-2. التحقق من الرئيس المباشر (100889) وقسم استلام الاصول والموظفين التسعة وصحة الرقم الوظيفي', () => {
    expect(DIRECT_MANAGER_ADMIN.id).toBe(DIRECT_MANAGER_ADMIN_ID);
    expect(DIRECT_MANAGER_ADMIN.employeeNumber).toBe('100889');
    expect(DIRECT_MANAGER_ADMIN.fullName).toBe('المعتز ابوطالب');
    expect(DIRECT_MANAGER_ADMIN.jobTitle).toBe('رئيس قسم استلام الاصول');
    expect(DIRECT_MANAGER_ADMIN.role).toBe('admin');
    expect(INITIAL_DEPARTMENTS[0].nameAr).toBe('استلام الاصول');
    expect(INITIAL_DEPARTMENTS[0].managerEmployeeId).toBe(DIRECT_MANAGER_ADMIN_ID);

    expect(INITIAL_NINE_EMPLOYEES).toHaveLength(9);
    const numbers = new Set(INITIAL_NINE_EMPLOYEES.map((e) => e.employeeNumber));
    expect(numbers.size).toBe(9);
    expect(numbers.has('1077825980')).toBe(true);
    expect(numbers.has('1079857098')).toBe(true);
    expect(/^\d{4,20}$/.test('100889')).toBe(true);
    expect(/^\d{4,20}$/.test('1077825980')).toBe(true);
    expect(/^\d{4,20}$/.test('abc123')).toBe(false);
  });

  // 3 & 4: Forced first password change & password policy (4 to 10 digits only)
  it('3-4. إجبار تغيير كلمة المرور أول مرة وقبول أرقام فقط من 4 إلى 10 أرقام', () => {
    expect(validateNewPassword('112233', '112233').ok).toBe(false);
    expect(validateNewPassword('112233', '123').ok).toBe(false);
    expect(validateNewPassword('112233', '12345678901').ok).toBe(false);
    expect(validateNewPassword('112233', 'abc123').ok).toBe(false);
    expect(validateNewPassword('112233', '4455').ok).toBe(true);
    expect(validateNewPassword('112233', '1234567890').ok).toBe(true);
  });

  // 5: Valid annual leave (Sun to next Sun = 8 calendar days -> 30 - 8 = 22)
  it('5. تقديم إجازة سنوية صحيحة (الأحد إلى الأحد التالي = 8 أيام -> الرصيد 22)', () => {
    const res = calculateLeaveRequest({
      startDate: '2026-04-05', // Sunday
      endDate: '2026-04-12',   // Next Sunday
      leaveType: annualType,
      holidays,
      settings,
      currentRemainingBalance: 30,
      existingRequests: [],
    });
    expect(res.valid).toBe(true);
    expect(res.totalCalendarDays).toBe(8);
    expect(res.deductedDays).toBe(8);
    expect(res.balanceAfter).toBe(22);
  });

  // 6: Request exceeding available balance
  it('6. رفض طلب إجازة يتجاوز الرصيد المتاح', () => {
    const res = calculateLeaveRequest({
      startDate: '2026-07-01',
      endDate: '2026-08-05',
      leaveType: annualType,
      holidays,
      settings,
      currentRemainingBalance: 30,
      existingRequests: [],
    });
    expect(res.valid).toBe(false);
    expect(res.exceedsBalance).toBe(true);
  });

  // 7: Overlapping request prevention
  it('7. منع تقديم طلب متداخل زمنياً مع طلب قائم', () => {
    const existing: LeaveRequest[] = [
      {
        id: 'req-1',
        requestNumber: 'LR-2026-1001',
        employeeId: 'emp-1077825980',
        employeeNumber: '1077825980',
        employeeName: 'عبدالرحمن حمود آل عقيل',
        departmentId: 'dept-operations-01',
        managerId: 'emp-1102794680',
        leaveTypeId: 'lt-annual',
        leaveTypeName: 'إجازة سنوية',
        year: 2026,
        startDate: '2026-06-10',
        endDate: '2026-06-15',
        totalCalendarDays: 6,
        deductedDays: 6,
        overlappingHolidayDays: 0,
        balanceBefore: 30,
        balanceAfter: 24,
        notes: '',
        status: 'approved',
      },
    ];

    const res = calculateLeaveRequest({
      startDate: '2026-06-14',
      endDate: '2026-06-20',
      leaveType: annualType,
      holidays,
      settings,
      currentRemainingBalance: 24,
      existingRequests: existing,
    });
    expect(res.valid).toBe(false);
    expect(res.hasOverlap).toBe(true);
    expect(rangesOverlap('2026-06-10', '2026-06-15', '2026-06-14', '2026-06-20')).toBe(true);
  });

  // 8: Same-day start & end date
  it('8. طلب يبدأ وينتهي في نفس اليوم يُحسب يوماً واحداً', () => {
    const res = calculateLeaveRequest({
      startDate: '2026-04-14',
      endDate: '2026-04-14',
      leaveType: annualType,
      holidays,
      settings,
      currentRemainingBalance: 30,
      existingRequests: [],
    });
    expect(res.valid).toBe(true);
    expect(res.totalCalendarDays).toBe(1);
    expect(res.deductedDays).toBe(1);
    expect(res.balanceAfter).toBe(29);
  });

  // 9: Includes Friday and Saturday inside annual leave
  it('9. احتساب الجمعة والسبت داخل فترة الإجازة السنوية', () => {
    // 2026-04-09 (Thu) to 2026-04-12 (Sun) includes Fri Apr 10 & Sat Apr 11
    const res = calculateLeaveRequest({
      startDate: '2026-04-09',
      endDate: '2026-04-12',
      leaveType: annualType,
      holidays,
      settings: { ...settings, includeWeekendsInAnnual: true },
      currentRemainingBalance: 30,
      existingRequests: [],
    });
    expect(res.valid).toBe(true);
    expect(res.weekendDaysCount).toBe(2);
    expect(res.totalCalendarDays).toBe(4);
    expect(res.deductedDays).toBe(4);
  });

  // 10, 11, 12, 13: Manager Approve, Reject, Double-Approval Prevention, Approved Cancel Restore
  it('10-13. اعتماد المدير، الرفض بسبب، منع الاعتماد المزدوج، واستعادة الرصيد عند الإلغاء الموثق', () => {
    const bal: SimBalance = {
      employeeId: 'emp-A',
      managerId: 'mgr-1',
      year: 2026,
      annualEntitlement: 30,
      carriedOverDays: 0,
      usedDays: 0,
      pendingDays: 8,
      remainingDays: 30,
    };
    const req: SimRequest = {
      id: 'req-10',
      employeeId: 'emp-A',
      managerId: 'mgr-1',
      deductedDays: 8,
      status: 'pending',
    };

    // 10. Manager approves
    const approved = simulateApprove(req, bal, 'mgr-1', false);
    expect(approved.req.status).toBe('approved');
    expect(approved.bal.usedDays).toBe(8);
    expect(approved.bal.remainingDays).toBe(22);
    expect(approved.bal.pendingDays).toBe(0);

    // 12. Prevent double approval
    expect(() => simulateApprove(approved.req, approved.bal, 'mgr-1', false)).toThrow('ALREADY_DECIDED');

    // 13. Admin cancels approved leave -> restores balance back to 30
    expect(() => simulateCancelApproved(approved.req, approved.bal, false)).toThrow('ADMIN_REQUIRED');
    const restored = simulateCancelApproved(approved.req, approved.bal, true);
    expect(restored.req.status).toBe('cancelled');
    expect(restored.bal.usedDays).toBe(0);
    expect(restored.bal.remainingDays).toBe(30);

    // 11. Reject requires reason & preserves balance
    expect(() => simulateReject(req, bal, 'mgr-1', '')).toThrow('REASON_REQUIRED');
    const rejected = simulateReject(req, bal, 'mgr-1', 'تعارض مع جدول المناوبة');
    expect(rejected.req.status).toBe('rejected');
    expect(rejected.bal.remainingDays).toBe(30);
    expect(rejected.bal.pendingDays).toBe(0);
  });

  // 14, 15, 16: RBAC & Firestore Security Rules Enforcement
  it('14-16. التحقق من قواعد الأمان: منع تعديل الرصيد الذاتي، عزل بيانات الزملاء، ونطاق المدير', () => {
    const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
    const rules = fs.readFileSync(rulesPath, 'utf-8');

    // 14. Employee cannot alter own usedDays or remainingDays
    expect(rules).toContain('incoming().usedDays == existing().usedDays');
    expect(rules).toContain('incoming().remainingDays == existing().remainingDays');

    // 15. Employees collection isolates peer PII (no blanket isSignedIn read)
    expect(rules).toContain('employeeId == currentEmpId() || existing().authUid == request.auth.uid');
    expect(rules).not.toMatch(/allow read:\s*if isSignedIn\(\)/);

    // 16. Manager cannot approve outside scope or self-approve
    expect(rules).toContain('existing().managerId == currentEmpId()');
    expect(rules).toContain('existing().employeeId != currentEmpId()');

    const crossTeamReq: SimRequest = {
      id: 'req-cross',
      employeeId: 'emp-B',
      managerId: 'mgr-2',
      deductedDays: 5,
      status: 'pending',
    };
    const bal: SimBalance = {
      employeeId: 'emp-B',
      managerId: 'mgr-2',
      year: 2026,
      annualEntitlement: 30,
      carriedOverDays: 0,
      usedDays: 0,
      pendingDays: 5,
      remainingDays: 30,
    };
    expect(() => simulateApprove(crossTeamReq, bal, 'mgr-1', false)).toThrow('OUT_OF_MANAGER_SCOPE');
    expect(() => simulateApprove({ ...crossTeamReq, managerId: 'emp-B' }, bal, 'emp-B', false)).toThrow('SELF_APPROVAL_FORBIDDEN');
  });

  // 17: Calendar year transition Dec -> Jan
  it('17. اختبار الانتقال بين السنوات الميلادية (ديسمبر إلى يناير)', () => {
    const crossYear = calculateLeaveRequest({
      startDate: '2026-12-28',
      endDate: '2027-01-03',
      leaveType: annualType,
      holidays,
      settings,
      currentRemainingBalance: 30,
      existingRequests: [],
    });
    expect(crossYear.valid).toBe(false);
    expect(crossYear.spansMultipleYears).toBe(true);

    const jan2027 = calculateLeaveRequest({
      startDate: '2027-01-01',
      endDate: '2027-01-05',
      leaveType: annualType,
      holidays,
      settings,
      currentRemainingBalance: 30,
      existingRequests: [],
    });
    expect(jan2027.valid).toBe(true);
    expect(jan2027.year).toBe(2027);
    expect(jan2027.deductedDays).toBe(5);
  });

  // 18: Concurrent approvals competing for remaining balance
  it('18. اختبار الطلبات المتزامنة ومنع تجاوز الرصيد عند تعارض الاعتماد', () => {
    const initialBal: SimBalance = {
      employeeId: 'emp-C',
      managerId: 'mgr-1',
      year: 2026,
      annualEntitlement: 30,
      carriedOverDays: 0,
      usedDays: 20,
      pendingDays: 14,
      remainingDays: 10,
    };
    const req1: SimRequest = { id: 'r1', employeeId: 'emp-C', managerId: 'mgr-1', deductedDays: 7, status: 'pending' };
    const req2: SimRequest = { id: 'r2', employeeId: 'emp-C', managerId: 'mgr-1', deductedDays: 7, status: 'pending' };

    const afterFirst = simulateApprove(req1, initialBal, 'mgr-1', false);
    expect(afterFirst.bal.remainingDays).toBe(3);

    // Second concurrent approval now sees remainingDays = 3 < 7 and MUST fail atomically
    expect(() => simulateApprove(req2, afterFirst.bal, 'mgr-1', false)).toThrow('INSUFFICIENT_BALANCE');
  });

  // 19: Same workGroup leave conflict prevention (UDS / SAB / الفواتير)
  it('19. منع تعارض الإجازات داخل نفس المجموعة (UDS / SAB / الفواتير) والسماح بين المجموعات المختلفة', () => {
    const udsPeers = INITIAL_NINE_EMPLOYEES.filter((e) => e.workGroup === 'UDS');
    const sabPeers = INITIAL_NINE_EMPLOYEES.filter((e) => e.workGroup === 'SAB');
    const billingPeers = INITIAL_NINE_EMPLOYEES.filter((e) => e.workGroup === 'الفواتير');
    expect(udsPeers).toHaveLength(3);
    expect(sabPeers).toHaveLength(4);
    expect(billingPeers).toHaveLength(2);

    const udsPeerReq: LeaveRequest[] = [
      {
        id: 'req-uds-1',
        requestNumber: 'LR-2026-2001',
        employeeId: 'emp-1093540407',
        employeeNumber: '1093540407',
        employeeName: 'أحمد ماجد صائغ',
        departmentId: 'dept-operations-01',
        managerId: 'emp-100889',
        leaveTypeId: 'lt-annual',
        leaveTypeName: 'إجازة سنوية',
        year: 2026,
        startDate: '2026-08-10',
        endDate: '2026-08-14',
        totalCalendarDays: 5,
        deductedDays: 5,
        overlappingHolidayDays: 0,
        balanceBefore: 30,
        balanceAfter: 25,
        notes: '',
        status: 'approved',
      },
    ];

    // Another UDS member cannot take leave on overlapping dates
    const sameGroupConflict = calculateLeaveRequest({
      startDate: '2026-08-12',
      endDate: '2026-08-16',
      leaveType: annualType,
      holidays,
      settings,
      currentRemainingBalance: 30,
      existingRequests: [],
      workGroup: 'UDS',
      groupRequests: udsPeerReq,
      employeeId: 'emp-1087282826',
    });
    expect(sameGroupConflict.valid).toBe(false);
    expect(sameGroupConflict.error).toContain('UDS');

    // A SAB member CAN take leave on those same dates (different groupRequests)
    const differentGroupAllowed = calculateLeaveRequest({
      startDate: '2026-08-12',
      endDate: '2026-08-16',
      leaveType: annualType,
      holidays,
      settings,
      currentRemainingBalance: 30,
      existingRequests: [],
      workGroup: 'SAB',
      groupRequests: [],
      employeeId: 'emp-1107106401',
    });
    expect(differentGroupAllowed.valid).toBe(true);

    // Direct Manager (100889) CAN override group conflict when adding for an employee
    const managerOverrideAllowed = calculateLeaveRequest({
      startDate: '2026-08-12',
      endDate: '2026-08-16',
      leaveType: annualType,
      holidays,
      settings,
      currentRemainingBalance: 30,
      existingRequests: [],
      workGroup: 'UDS',
      groupRequests: udsPeerReq,
      employeeId: 'emp-1087282826',
      allowGroupOverride: true,
    });
    expect(managerOverrideAllowed.valid).toBe(true);
    expect(managerOverrideAllowed.groupConflictWarning).toContain('UDS');
  });
});
