import { Holiday, LeaveCalculationResult, LeaveRequest, LeaveType, SystemSettings } from '../types';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function parseIsoDateUtc(dateStr: string): Date | null {
  if (!DATE_PATTERN.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt;
}

export function formatIsoDateUtc(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function enumerateDateStrings(startDate: string, endDate: string): string[] {
  const start = parseIsoDateUtc(startDate);
  const end = parseIsoDateUtc(endDate);
  if (!start || !end || end < start) return [];
  const days: string[] = [];
  const cursor = new Date(start.getTime());
  while (cursor <= end) {
    days.push(formatIsoDateUtc(cursor));
    cursor.setTime(cursor.getTime() + MS_PER_DAY);
  }
  return days;
}

export function rangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

export interface CalculateLeaveInput {
  startDate: string;
  endDate: string;
  leaveType: LeaveType | null;
  holidays: Holiday[];
  settings: SystemSettings;
  currentRemainingBalance: number;
  existingRequests: LeaveRequest[];
  excludeRequestId?: string;
  workGroup?: string;
  groupRequests?: LeaveRequest[];
  employeeId?: string;
  allowGroupOverride?: boolean;
}

/**
 * Pure, deterministic HR leave calculator implementing Saudi Energy rules:
 * 1. Inclusive startDate..endDate counting (same day = 1 day, Sun..next Sun = 8 days).
 * 2. Friday & Saturday inside annual leave are included when includeWeekendsInAnnual is true.
 * 3. Official holidays overlap detection and optional exclusion per HR policy.
 * 4. Overlap check against employee's active requests (pending/approved/returned).
 * 5. Balance sufficiency check (deductedDays <= currentRemainingBalance).
 * 6. Cross-year awareness (December -> January boundary check).
 */
export function calculateLeaveRequest(input: CalculateLeaveInput): LeaveCalculationResult {
  const {
    startDate,
    endDate,
    leaveType,
    holidays,
    settings,
    currentRemainingBalance,
    existingRequests,
    excludeRequestId,
    workGroup,
    groupRequests = [],
    employeeId,
    allowGroupOverride = false,
  } = input;

  const baseEmpty: LeaveCalculationResult = {
    valid: false,
    startDate,
    endDate,
    year: settings.activeYear,
    spansMultipleYears: false,
    totalCalendarDays: 0,
    weekendDaysCount: 0,
    overlappingHolidays: [],
    overlappingHolidayDays: 0,
    deductedDays: 0,
    balanceBefore: currentRemainingBalance,
    balanceAfter: currentRemainingBalance,
    exceedsBalance: false,
    hasOverlap: false,
  };

  const start = parseIsoDateUtc(startDate);
  const end = parseIsoDateUtc(endDate);
  if (!start || !end) {
    return { ...baseEmpty, error: 'يرجى اختيار تاريخ بداية وتاريخ نهاية صحيحين.' };
  }
  if (end < start) {
    return { ...baseEmpty, error: 'تاريخ النهاية يجب أن يكون مساوياً أو لاحقاً لتاريخ البداية.' };
  }

  const startYear = start.getUTCFullYear();
  const endYear = end.getUTCFullYear();
  const spansMultipleYears = startYear !== endYear;

  const allDates = enumerateDateStrings(startDate, endDate);
  const totalCalendarDays = allDates.length;

  const weekendSet = new Set(settings.weekendDays ?? [5, 6]);
  let weekendDaysCount = 0;

  // Map each date to overlapping holiday(s)
  const holidayHits = new Map<string, { nameAr: string; days: number; excluded: boolean }>();
  const excludedDates = new Set<string>();
  const holidayOverlapDates = new Set<string>();

  for (const dStr of allDates) {
    const dt = parseIsoDateUtc(dStr)!;
    const dow = dt.getUTCDay(); // 0=Sun .. 5=Fri, 6=Sat
    if (weekendSet.has(dow)) {
      weekendDaysCount++;
    }

    for (const hol of holidays) {
      if (dStr >= hol.startDate && dStr <= hol.endDate) {
        holidayOverlapDates.add(dStr);
        const isExcluded = Boolean(settings.excludeOfficialHolidays && hol.excludeFromDeduction);
        if (isExcluded) {
          excludedDates.add(dStr);
        }
        const prev = holidayHits.get(hol.id) ?? {
          nameAr: hol.nameAr,
          days: 0,
          excluded: isExcluded,
        };
        prev.days += 1;
        holidayHits.set(hol.id, prev);
      }
    }
  }

  const overlappingHolidays = Array.from(holidayHits.values());
  const overlappingHolidayDays = holidayOverlapDates.size;

  const deductsFromAnnual = leaveType ? leaveType.deductsFromAnnual : true;
  let deductedDays = 0;

  if (deductsFromAnnual) {
    for (const dStr of allDates) {
      if (excludedDates.has(dStr)) continue;
      const dt = parseIsoDateUtc(dStr)!;
      const isWeekend = weekendSet.has(dt.getUTCDay());
      if (isWeekend && !settings.includeWeekendsInAnnual) continue;
      deductedDays += 1;
    }
  }

  // Overlap check against active requests of same employee
  const activeStatuses = new Set(['pending', 'approved', 'returned']);
  const overlappingReq = existingRequests.find(
    (req) =>
      req.id !== excludeRequestId &&
      activeStatuses.has(req.status) &&
      rangesOverlap(startDate, endDate, req.startDate, req.endDate)
  );

  // Group conflict check: employees in the same workGroup cannot take leave at the same time
  const groupConflictStatuses = new Set(['pending', 'approved']);
  const groupConflictReq =
    workGroup && groupRequests.length > 0
      ? groupRequests.find(
          (req) =>
            req.id !== excludeRequestId &&
            (!employeeId || req.employeeId !== employeeId) &&
            groupConflictStatuses.has(req.status) &&
            rangesOverlap(startDate, endDate, req.startDate, req.endDate)
        )
      : undefined;

  const hasOverlap = Boolean(overlappingReq);
  const exceedsBalance = deductsFromAnnual && deductedDays > currentRemainingBalance;
  const balanceAfter = deductsFromAnnual
    ? Math.max(0, Number((currentRemainingBalance - deductedDays).toFixed(2)))
    : currentRemainingBalance;

  const groupConflictWarning =
    groupConflictReq && allowGroupOverride
      ? `تنبيه: يوجد تعارض مع إجازة الموظف (${groupConflictReq.employeeName}) في مجموعة (${workGroup}) للفترة ${groupConflictReq.startDate} إلى ${groupConflictReq.endDate} (متاح التجاوز بصلاحية الرئيس المباشر).`
      : undefined;

  let error: string | undefined;
  if (spansMultipleYears) {
    error =
      'لا يمكن دمج طلب واحد عبر سنتين ميلاديتين (ديسمبر - يناير). يرجى تقديم طلب منفصل لكل سنة ميلادية لضمان دقة رصيد كل سنة.';
  } else if (hasOverlap) {
    error = `يوجد تداخل زمني مع طلب إجازة قائم رقم (${overlappingReq?.requestNumber}).`;
  } else if (groupConflictReq && !allowGroupOverride) {
    error = `لا يمكن أخذ إجازة في نفس الوقت مع الموظف (${groupConflictReq.employeeName}) في مجموعة (${workGroup}) للفترة ${groupConflictReq.startDate} إلى ${groupConflictReq.endDate}.`;
  } else if (leaveType && totalCalendarDays > leaveType.maxDaysPerRequest) {
    error = `الحد الأقصى لنوع الإجازة (${leaveType.nameAr}) هو ${leaveType.maxDaysPerRequest} يوماً للطلب الواحد.`;
  } else if (exceedsBalance) {
    error = `الرصيد المتاح (${currentRemainingBalance} يوماً) لا يكفي لخصم ${deductedDays} يوماً.`;
  }

  return {
    valid: !error,
    error,
    startDate,
    endDate,
    year: startYear,
    spansMultipleYears,
    totalCalendarDays,
    weekendDaysCount,
    overlappingHolidays,
    overlappingHolidayDays,
    deductedDays,
    balanceBefore: currentRemainingBalance,
    balanceAfter,
    exceedsBalance,
    hasOverlap,
    overlappingRequestNumber: overlappingReq?.requestNumber,
    groupConflictWarning,
  };
}

export function formatArabicDate(isoDate?: string): string {
  if (!isoDate) return '—';
  const dt = parseIsoDateUtc(isoDate);
  if (!dt) return isoDate;
  return new Intl.DateTimeFormat('ar-SA-u-ca-gregory', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export function formatArabicDateTime(date?: Date | null): string {
  if (!date) return '—';
  return new Intl.DateTimeFormat('ar-SA-u-ca-gregory', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function sanitizeString(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}
