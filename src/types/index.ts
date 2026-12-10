import { Timestamp } from 'firebase/firestore';

export type UserRole = 'employee' | 'manager' | 'admin';

export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'returned' | 'cancelled';

export type NotificationType =
  | 'request_submitted'
  | 'request_approved'
  | 'request_rejected'
  | 'request_returned'
  | 'request_cancelled'
  | 'upcoming_leave'
  | 'system';

export interface Department {
  id: string;
  nameAr: string;
  nameEn: string;
  code: string;
  managerEmployeeId: string;
  isActive: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Employee {
  id: string;
  employeeNumber: string;
  fullName: string;
  departmentId: string;
  jobTitle: string;
  workGroup?: string;
  managerId: string;
  role: UserRole;
  hireDate?: string;
  authUid?: string;
  email?: string;
  phone?: string;
  profileUpdateRequest?: string;
  isActive: boolean;
  mustChangePassword: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserMapping {
  uid: string;
  employeeId: string;
  employeeNumber: string;
  departmentId: string;
  managerId: string;
  role: UserRole;
  isActive: boolean;
  updatedAt?: Timestamp;
}

export interface LeaveBalance {
  id: string; // `${employeeId}_${year}`
  employeeId: string;
  employeeNumber: string;
  departmentId: string;
  managerId: string;
  year: number;
  annualEntitlement: number;
  carriedOverDays: number;
  usedDays: number;
  pendingDays: number;
  remainingDays: number;
  updatedAt?: Timestamp;
}

export interface LeaveRequest {
  id: string;
  requestNumber: string;
  employeeId: string;
  employeeNumber: string;
  employeeName: string;
  departmentId: string;
  managerId: string;
  leaveTypeId: string;
  leaveTypeName: string;
  year: number;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  totalCalendarDays: number;
  deductedDays: number;
  overlappingHolidayDays: number;
  balanceBefore: number;
  balanceAfter: number;
  notes: string;
  attachmentName?: string;
  status: LeaveStatus;
  submittedAt?: Timestamp;
  updatedAt?: Timestamp;
  decidedBy?: string;
  decidedByName?: string;
  decidedAt?: Timestamp;
  rejectionReason?: string;
}

export interface LeaveType {
  id: string;
  nameAr: string;
  nameEn: string;
  code: string;
  deductsFromAnnual: boolean;
  requiresAttachment: boolean;
  maxDaysPerRequest: number;
  isActive: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Holiday {
  id: string;
  nameAr: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  year: number;
  excludeFromDeduction: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AppNotification {
  id: string;
  recipientEmployeeId: string;
  recipientAuthUid?: string;
  title: string;
  message: string;
  type: NotificationType;
  relatedRequestId: string;
  isRead: boolean;
  createdAt?: Timestamp;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
  previousValue: string;
  newValue: string;
  createdAt?: Timestamp;
}

export interface SystemSettings {
  id: string;
  organizationNameAr: string;
  defaultAnnualEntitlement: number;
  activeYear: number;
  allowCarryOver: boolean;
  maxCarryOverDays: number;
  weekendDays: number[]; // 0=Sun..6=Sat -> Saudi default [5, 6]
  includeWeekendsInAnnual: boolean;
  excludeOfficialHolidays: boolean;
  allowOverlappingDepartmentLeaves: boolean;
  maxConcurrentDepartmentLeaves: number;
  notificationsEnabled: boolean;
  seeded: boolean;
  updatedAt?: Timestamp;
}

export interface LeaveCalculationResult {
  valid: boolean;
  error?: string;
  startDate: string;
  endDate: string;
  year: number;
  spansMultipleYears: boolean;
  totalCalendarDays: number;
  weekendDaysCount: number;
  overlappingHolidays: { nameAr: string; days: number; excluded: boolean }[];
  overlappingHolidayDays: number;
  deductedDays: number;
  balanceBefore: number;
  balanceAfter: number;
  exceedsBalance: boolean;
  hasOverlap: boolean;
  overlappingRequestNumber?: string;
  groupConflictWarning?: string;
}

export interface PasswordResetRequest {
  id: string;
  employeeNumber: string;
  note?: string;
  status: 'pending' | 'completed' | 'dismissed';
  resolvedBy?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type AppSection =
  | 'employee-dashboard'
  | 'submit-leave'
  | 'my-requests'
  | 'profile'
  | 'manager-dashboard'
  | 'department-calendar'
  | 'admin-dashboard'
  | 'employees'
  | 'reports'
  | 'notifications'
  | 'audit-logs'
  | 'settings';
