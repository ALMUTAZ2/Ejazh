import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  RotateCcw,
  Users,
  UserCheck,
  UserMinus,
  Clock,
  CalendarDays,
  Ban,
  Search,
  X,
  Trash2,
} from 'lucide-react';
import {
  AppSection,
  Employee,
  LeaveBalance,
  LeaveRequest,
  LeaveStatus,
  SystemSettings,
} from '../types';
import { formatArabicDate, formatArabicDateTime, getTodayIsoDate } from '../utils/leaveCalculator';
import { StatusLabel } from './StatusText';
import { ActorMeta, cancelLeaveRequest, decideLeaveRequest, deleteLeaveRequestAdmin } from '../services/firestoreService';
import { parseFirestoreErrorMessage } from '../lib/firebase';
import { useToast } from '../context/ToastContext';

interface ManagerDashboardProps {
  teamEmployees: Employee[];
  teamRequests: LeaveRequest[];
  balances: LeaveBalance[];
  settings: SystemSettings;
  actor: ActorMeta;
  isAdmin: boolean;
  onNavigate: (section: AppSection) => void;
}

export const ManagerDashboard: React.FC<ManagerDashboardProps> = ({
  teamEmployees,
  teamRequests,
  balances,
  settings,
  actor,
  isAdmin,
  onNavigate,
}) => {
  const { showToast } = useToast();
  const today = getTodayIsoDate();

  const [statusFilter, setStatusFilter] = useState<'all' | LeaveStatus>('pending');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [activeCardModal, setActiveCardModal] = useState<
    'team' | 'available' | 'on_leave_today' | 'pending' | 'approved' | 'upcoming' | null
  >(null);

  // Reason modal state for Reject / Return / Admin Cancel Approved
  const [modalAction, setModalAction] = useState<{
    req: LeaveRequest;
    type: 'rejected' | 'returned' | 'cancel_approved' | 'delete_approved';
  } | null>(null);
  const [reasonText, setReasonText] = useState('');

  const activeTeam = useMemo(() => teamEmployees.filter((e) => e.isActive), [teamEmployees]);

  const onLeaveTodayIds = useMemo(() => {
    const set = new Set<string>();
    teamRequests.forEach((r) => {
      if (r.status === 'approved' && today >= r.startDate && today <= r.endDate) {
        set.add(r.employeeId);
      }
    });
    return set;
  }, [teamRequests, today]);

  const pendingCount = teamRequests.filter((r) => r.status === 'pending').length;
  const approvedCount = teamRequests.filter((r) => r.status === 'approved').length;
  const upcomingCount = teamRequests.filter(
    (r) => r.status === 'approved' && r.startDate > today
  ).length;
  const availableCount = Math.max(0, activeTeam.length - onLeaveTodayIds.size);

  const filteredRequests = useMemo(() => {
    return teamRequests.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          r.employeeName.toLowerCase().includes(q) ||
          r.employeeNumber.includes(q) ||
          r.requestNumber.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [teamRequests, statusFilter, search]);

  const handleApprove = async (req: LeaveRequest) => {
    setBusyId(req.id);
    try {
      await decideLeaveRequest({
        requestId: req.id,
        decision: 'approved',
        actor,
        isAdminActor: isAdmin,
      });
      showToast(
        'تم اعتماد الإجازة وخصم الرصيد بنجاح',
        'success',
        `الطلب ${req.requestNumber} للموظف ${req.employeeName}`
      );
    } catch (err) {
      showToast('تعذر اعتماد الطلب', 'error', parseFirestoreErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalAction) return;
    if (reasonText.trim().length < 3) {
      showToast('السبب مطلوب', 'error', 'يرجى إدخال سبب واضح لا يقل عن 3 أحرف.');
      return;
    }

    setBusyId(modalAction.req.id);
    try {
      if (modalAction.type === 'delete_approved') {
        const res = await deleteLeaveRequestAdmin({
          requestId: modalAction.req.id,
          actor,
          reason: reasonText.trim(),
        });
        showToast(
          'تم حذف الإجازة المعتمدة نهائياً',
          'success',
          res.restoredDays > 0
            ? `أُعيدت ${res.restoredDays} أيام إلى رصيد ${modalAction.req.employeeName}`
            : `الطلب: ${modalAction.req.requestNumber}`
        );
      } else if (modalAction.type === 'cancel_approved') {
        await cancelLeaveRequest({
          requestId: modalAction.req.id,
          actor,
          isAdminActor: isAdmin,
          reason: reasonText.trim(),
        });
        showToast(
          'تم إلغاء الإجازة المعتمدة واستعادة الرصيد',
          'success',
          `أُعيدت ${modalAction.req.deductedDays} أيام إلى رصيد ${modalAction.req.employeeName}`
        );
      } else {
        await decideLeaveRequest({
          requestId: modalAction.req.id,
          decision: modalAction.type,
          reason: reasonText.trim(),
          actor,
          isAdminActor: isAdmin,
        });
        showToast(
          modalAction.type === 'rejected' ? 'تم رفض الطلب وتوثيق السبب' : 'تمت إعادة الطلب للموظف للتعديل',
          'success',
          `رقم الطلب: ${modalAction.req.requestNumber}`
        );
      }
      setModalAction(null);
      setReasonText('');
    } catch (err) {
      showToast('تعذر تنفيذ الإجراء', 'error', parseFirestoreErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#001F5E] dark:text-white">
            لوحة المدير والموافقات
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            متابعة طلبات موظفي القسم، وتغطية العمل اليومية، واعتماد أو رفض الطلبات بعملية ذرية موثقة.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('department-calendar')}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0A1736] text-xs font-semibold text-[#001F5E] dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
        >
          <CalendarDays className="w-4 h-4 text-[#0070F3]" />
          <span>فتح تقويم إجازات الفريق</span>
        </button>
      </div>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        <button
          type="button"
          onClick={() => setActiveCardModal('team')}
          className="text-right bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 hover:border-[#0070F3]/60 rounded-xl p-4 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>إجمالي الفريق</span>
            <Users className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#001F5E] dark:text-white mt-2">
            {activeTeam.length}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveCardModal('available')}
          className="text-right bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 hover:border-emerald-500/60 rounded-xl p-4 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>متاحون اليوم</span>
            <UserCheck className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-2">
            {availableCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveCardModal('on_leave_today')}
          className="text-right bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 hover:border-[#0070F3]/60 rounded-xl p-4 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>في إجازة اليوم</span>
            <UserMinus className="w-4 h-4 text-[#0070F3]" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#005BC5] dark:text-[#4DA6FF] mt-2">
            {onLeaveTodayIds.size}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveCardModal('pending')}
          className="text-right bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 hover:border-amber-500/60 rounded-xl p-4 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>طلبات معلقة</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-2">
            {pendingCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveCardModal('approved')}
          className="text-right bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 hover:border-emerald-500/60 rounded-xl p-4 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>طلبات معتمدة</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#001F5E] dark:text-white mt-2">
            {approvedCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveCardModal('upcoming')}
          className="text-right bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 hover:border-[#0070F3]/60 rounded-xl p-4 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>إجازات قادمة</span>
            <CalendarDays className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#001F5E] dark:text-white mt-2">
            {upcomingCount}
          </p>
        </button>
      </div>

      {/* Approvals Table Section */}
      <div className="bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#061129]">
            {(
              [
                { id: 'pending', label: `المعلقة (${pendingCount})` },
                { id: 'all', label: 'الكل' },
                { id: 'approved', label: 'المعتمدة' },
                { id: 'returned', label: 'المعادة للتعديل' },
                { id: 'rejected', label: 'المرفوضة' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setStatusFilter(t.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  statusFilter === t.id
                    ? 'bg-white dark:bg-[#0A1736] text-[#001F5E] dark:text-white shadow-sm font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#001F5E] dark:hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث باسم الموظف أو الرقم الوظيفي..."
              className="w-full pr-9 pl-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-xs text-[#001F5E] dark:text-white focus:ring-2 focus:ring-[#0070F3] focus:outline-none"
            />
          </div>
        </div>

        {filteredRequests.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            لا توجد طلبات مطابقة للتصفية المحددة.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-[#061129] border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="px-4 py-3 font-medium">رقم الطلب</th>
                  <th className="px-4 py-3 font-medium">الموظف</th>
                  <th className="px-4 py-3 font-medium">نوع الإجازة</th>
                  <th className="px-4 py-3 font-medium">الفترة</th>
                  <th className="px-4 py-3 font-medium">الأيام</th>
                  <th className="px-4 py-3 font-medium">الرصيد قبل / بعد</th>
                  <th className="px-4 py-3 font-medium">التقديم</th>
                  <th className="px-4 py-3 font-medium">الحالة</th>
                  <th className="px-4 py-3 font-medium">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredRequests.map((req) => {
                  const isOwnRequest = !isAdmin && actor.employeeId === req.employeeId;
                  return (
                    <tr key={req.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="px-4 py-3 font-mono tabular-nums text-xs font-semibold text-[#001F5E] dark:text-white whitespace-nowrap">
                        {req.requestNumber}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-xs font-semibold text-[#001F5E] dark:text-white whitespace-nowrap">
                          {req.employeeName}
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {req.employeeNumber}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
                        <div>{req.leaveTypeName}</div>
                        {req.notes && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 max-w-[180px] truncate" title={req.notes}>
                            {req.notes}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatArabicDate(req.startDate)} — {formatArabicDate(req.endDate)}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-xs font-semibold text-[#001F5E] dark:text-white whitespace-nowrap">
                        {req.totalCalendarDays} ({req.deductedDays} خصم)
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {req.balanceBefore} → {req.balanceAfter}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatArabicDateTime(req.submittedAt?.toDate())}
                      </td>
                      <td className="px-4 py-3">
                        <StatusLabel status={req.status} />
                        {req.decidedByName && (
                          <div className="text-[10px] text-slate-400 mt-0.5 whitespace-nowrap">
                            بواسطة: {req.decidedByName}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {req.status === 'pending' && !isOwnRequest && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === req.id}
                              onClick={() => handleApprove(req)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>اعتماد</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyId === req.id}
                              onClick={() => {
                                setModalAction({ req, type: 'returned' });
                                setReasonText('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-sky-300 dark:border-sky-800 text-sky-700 dark:text-sky-400 text-xs font-medium hover:bg-sky-50 dark:hover:bg-sky-950/40"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>إعادة</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyId === req.id}
                              onClick={() => {
                                setModalAction({ req, type: 'rejected' });
                                setReasonText('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 text-xs font-medium hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>رفض</span>
                            </button>
                          </div>
                        )}
                        {req.status === 'approved' && isAdmin && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === req.id}
                              onClick={() => {
                                setModalAction({ req, type: 'cancel_approved' });
                                setReasonText('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400 text-xs font-medium hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>إلغاء واستعادة الرصيد</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyId === req.id}
                              onClick={() => {
                                setModalAction({ req, type: 'delete_approved' });
                                setReasonText('');
                              }}
                              title="حذف الإجازة المعتمدة نهائياً واستعادة الرصيد"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>حذف</span>
                            </button>
                          </div>
                        )}
                        {req.status === 'pending' && isOwnRequest && (
                          <span className="text-[11px] text-slate-400">لا يمكن الاعتماد الذاتي</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Team Balances & Coverage Table */}
      <div className="bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-bold text-[#001F5E] dark:text-white">
            أرصدة موظفي القسم وتغطية العمل لعام <span className="font-mono tabular-nums">{settings.activeYear}</span>
          </h2>
        </div>

        {teamEmployees.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            لا يوجد موظفون مرتبطون بك كمدير مباشر حالياً.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-[#061129] border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="px-4 py-3 font-medium">الموظف</th>
                  <th className="px-4 py-3 font-medium">الرقم الوظيفي</th>
                  <th className="px-4 py-3 font-medium">المسمى الوظيفي</th>
                  <th className="px-4 py-3 font-medium">الرصيد السنوي</th>
                  <th className="px-4 py-3 font-medium">المستخدم</th>
                  <th className="px-4 py-3 font-medium">المعلق</th>
                  <th className="px-4 py-3 font-medium">المتبقي</th>
                  <th className="px-4 py-3 font-medium">التواجد اليوم</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {teamEmployees.map((emp) => {
                  const bal = balances.find(
                    (b) => b.employeeId === emp.id && b.year === settings.activeYear
                  );
                  const onLeave = onLeaveTodayIds.has(emp.id);
                  return (
                    <tr key={emp.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="px-4 py-3 text-xs font-semibold text-[#001F5E] dark:text-white whitespace-nowrap">
                        {emp.fullName}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300">
                        {emp.employeeNumber}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                        {emp.jobTitle}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-xs text-[#001F5E] dark:text-white">
                        {(bal?.annualEntitlement ?? 0) + (bal?.carriedOverDays ?? 0)}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-xs text-[#005BC5] dark:text-[#4DA6FF]">
                        {bal?.usedDays ?? 0}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-xs text-amber-600 dark:text-amber-400">
                        {bal?.pendingDays ?? 0}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-xs font-bold text-emerald-700 dark:text-emerald-400">
                        {bal?.remainingDays ?? 0}
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold">
                        {onLeave ? (
                          <span className="text-amber-700 dark:text-amber-400">في إجازة</span>
                        ) : (
                          <span className="text-emerald-700 dark:text-emerald-400">متاح للعمل</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Decision Reason Modal */}
      {modalAction && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmModal}
            className="max-w-md w-full bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-[#001F5E] dark:text-white">
              {modalAction.type === 'rejected'
                ? `رفض طلب الإجازة (${modalAction.req.requestNumber})`
                : modalAction.type === 'returned'
                ? `إعادة الطلب للتعديل (${modalAction.req.requestNumber})`
                : modalAction.type === 'delete_approved'
                ? `حذف الإجازة المعتمدة نهائياً (${modalAction.req.requestNumber})`
                : `إلغاء إجازة معتمدة واستعادة الرصيد (${modalAction.req.requestNumber})`}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              الموظف: <strong>{modalAction.req.employeeName}</strong> · الفترة:{' '}
              {formatArabicDate(modalAction.req.startDate)} إلى{' '}
              {formatArabicDate(modalAction.req.endDate)}
            </p>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#001F5E] dark:text-slate-200">
                السبب / الملاحظة (إلزامي للتوثيق)
              </label>
              <textarea
                required
                rows={3}
                minLength={3}
                maxLength={600}
                value={reasonText}
                onChange={(e) => setReasonText(e.target.value)}
                placeholder="اكتب السبب بوضوح لتوثيقه في سجل الطلب وإشعار الموظف..."
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm text-[#001F5E] dark:text-white focus:ring-2 focus:ring-[#0070F3] focus:outline-none"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalAction(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                تراجع
              </button>
              <button
                type="submit"
                disabled={busyId === modalAction.req.id}
                className={`px-4 py-2 rounded-lg text-white text-xs font-semibold disabled:opacity-60 ${
                  modalAction.type === 'returned'
                    ? 'bg-sky-600 hover:bg-sky-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {busyId === modalAction.req.id ? 'جاري التنفيذ...' : 'تأكيد الإجراء'}
              </button>
            </div>
          </form>
        </div>
      )}
      {/* KPI Card Details Modal */}
      {activeCardModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          onClick={() => setActiveCardModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-2xl w-full max-h-[85vh] flex flex-col bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-bold text-[#001F5E] dark:text-white">
                {activeCardModal === 'team' && `تفاصيل إجمالي الفريق (${activeTeam.length})`}
                {activeCardModal === 'available' && `المتاحون للعمل اليوم (${availableCount})`}
                {activeCardModal === 'on_leave_today' && `في إجازة اليوم (${onLeaveTodayIds.size})`}
                {activeCardModal === 'pending' && `الطلبات المعلقة (${pendingCount})`}
                {activeCardModal === 'approved' && `الطلبات المعتمدة (${approvedCount})`}
                {activeCardModal === 'upcoming' && `الإجازات القادمة (${upcomingCount})`}
              </h3>
              <button
                type="button"
                onClick={() => setActiveCardModal(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-2.5 text-xs">
              {(activeCardModal === 'team' || activeCardModal === 'available') &&
                (() => {
                  const list =
                    activeCardModal === 'team'
                      ? activeTeam
                      : activeTeam.filter((e) => !onLeaveTodayIds.has(e.id));
                  if (list.length === 0) {
                    return <p className="text-center text-slate-500 py-6">لا توجد بيانات للعرض.</p>;
                  }
                  return list.map((emp) => {
                    const bal = balances.find(
                      (b) => b.employeeId === emp.id && b.year === settings.activeYear
                    );
                    return (
                      <div
                        key={emp.id}
                        className="flex items-center justify-between gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#061129]"
                      >
                        <div>
                          <p className="font-bold text-[#001F5E] dark:text-white">
                            {emp.fullName}
                            {emp.workGroup && (
                              <span className="mr-2 px-2 py-0.5 rounded bg-[#0070F3]/10 text-[#005BC5] dark:text-[#4DA6FF] text-[10px]">
                                {emp.workGroup}
                              </span>
                            )}
                          </p>
                          <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                            {emp.jobTitle} ·{' '}
                            <span className="font-mono tabular-nums">{emp.employeeNumber}</span>
                          </p>
                        </div>
                        <div className="text-left shrink-0">
                          <span className="text-slate-400">الرصيد المتبقي: </span>
                          <strong className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                            {bal?.remainingDays ?? 0} يوم
                          </strong>
                        </div>
                      </div>
                    );
                  });
                })()}

              {(activeCardModal === 'on_leave_today' ||
                activeCardModal === 'pending' ||
                activeCardModal === 'approved' ||
                activeCardModal === 'upcoming') &&
                (() => {
                  const reqs = teamRequests
                    .filter((r) => {
                      if (activeCardModal === 'on_leave_today') {
                        return r.status === 'approved' && today >= r.startDate && today <= r.endDate;
                      }
                      if (activeCardModal === 'pending') return r.status === 'pending';
                      if (activeCardModal === 'approved') return r.status === 'approved';
                      return r.status === 'approved' && r.startDate > today;
                    })
                    .sort((a, b) => a.startDate.localeCompare(b.startDate));

                  if (reqs.length === 0) {
                    return <p className="text-center text-slate-500 py-6">لا توجد طلبات مطابقة حالياً.</p>;
                  }
                  return reqs.map((req) => (
                    <div
                      key={req.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#061129]"
                    >
                      <div>
                        <p className="font-bold text-[#001F5E] dark:text-white">
                          {req.employeeName}{' '}
                          <span className="font-mono tabular-nums text-slate-400 font-normal">
                            ({req.employeeNumber})
                          </span>
                        </p>
                        <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                          {req.leaveTypeName} · من {formatArabicDate(req.startDate)} إلى{' '}
                          {formatArabicDate(req.endDate)} ({req.totalCalendarDays} أيام)
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono tabular-nums text-[11px] text-slate-400">
                          {req.requestNumber}
                        </span>
                        <StatusLabel status={req.status} />
                      </div>
                    </div>
                  ));
                })()}
            </div>

            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end">
              <button
                type="button"
                onClick={() => setActiveCardModal(null)}
                className="px-4 py-1.5 rounded-lg bg-[#001F5E] dark:bg-[#0070F3] text-white text-xs font-semibold"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
