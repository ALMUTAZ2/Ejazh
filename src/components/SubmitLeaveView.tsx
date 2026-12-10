import React, { useMemo, useState, useEffect } from 'react';
import {
  Calculator,
  CalendarPlus,
  Paperclip,
  AlertCircle,
  CheckCircle2,
  Send,
  Info,
} from 'lucide-react';
import {
  Employee,
  Holiday,
  LeaveBalance,
  LeaveRequest,
  LeaveType,
  SystemSettings,
} from '../types';
import { calculateLeaveRequest, formatArabicDate, getTodayIsoDate } from '../utils/leaveCalculator';
import { ActorMeta, decideLeaveRequest, resubmitReturnedRequest, submitLeaveRequest } from '../services/firestoreService';
import { parseFirestoreErrorMessage } from '../lib/firebase';
import { useToast } from '../context/ToastContext';

interface SubmitLeaveViewProps {
  currentEmployee: Employee | null;
  allEmployees: Employee[];
  isAdmin: boolean;
  balances: LeaveBalance[];
  leaveTypes: LeaveType[];
  holidays: Holiday[];
  settings: SystemSettings;
  allRequests: LeaveRequest[];
  editingRequest: LeaveRequest | null;
  actor: ActorMeta;
  onSubmitted: () => void;
  onCancelEdit: () => void;
}

export const SubmitLeaveView: React.FC<SubmitLeaveViewProps> = ({
  currentEmployee,
  allEmployees,
  isAdmin,
  balances,
  leaveTypes,
  holidays,
  settings,
  allRequests,
  editingRequest,
  actor,
  onSubmitted,
  onCancelEdit,
}) => {
  const { showToast } = useToast();
  const activeLeaveTypes = useMemo(() => leaveTypes.filter((lt) => lt.isActive), [leaveTypes]);

  const selectableEmployees = useMemo(() => {
    const filtered = allEmployees.filter((e) => e.id !== currentEmployee?.id && e.isActive);
    return filtered.length > 0 ? filtered : allEmployees;
  }, [allEmployees, currentEmployee]);

  const [selectedEmpId, setSelectedEmpId] = useState<string>(
    editingRequest?.employeeId || (isAdmin ? selectableEmployees[0]?.id : currentEmployee?.id) || allEmployees[0]?.id || ''
  );
  const [approveImmediately, setApproveImmediately] = useState<boolean>(true);
  const [leaveTypeId, setLeaveTypeId] = useState<string>(
    editingRequest?.leaveTypeId || activeLeaveTypes.find((lt) => lt.code === 'ANNUAL')?.id || activeLeaveTypes[0]?.id || ''
  );
  const [startDate, setStartDate] = useState<string>(editingRequest?.startDate || getTodayIsoDate());
  const [endDate, setEndDate] = useState<string>(editingRequest?.endDate || getTodayIsoDate());
  const [notes, setNotes] = useState<string>(editingRequest?.notes || '');
  const [attachmentName, setAttachmentName] = useState<string>(editingRequest?.attachmentName || '');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (isAdmin && !editingRequest) {
      if (!selectedEmpId || selectedEmpId === currentEmployee?.id) {
        if (selectableEmployees[0]?.id) {
          setSelectedEmpId(selectableEmployees[0].id);
        }
      }
    } else if (!selectedEmpId) {
      setSelectedEmpId(currentEmployee?.id || allEmployees[0]?.id || '');
    }
  }, [isAdmin, editingRequest, currentEmployee, allEmployees, selectableEmployees, selectedEmpId]);

  useEffect(() => {
    if (!leaveTypeId && activeLeaveTypes.length > 0) {
      const annual = activeLeaveTypes.find((lt) => lt.code === 'ANNUAL') || activeLeaveTypes[0];
      setLeaveTypeId(annual.id);
    }
  }, [activeLeaveTypes, leaveTypeId]);

  const targetEmployee = useMemo(() => {
    if (editingRequest) {
      return allEmployees.find((e) => e.id === editingRequest.employeeId) || currentEmployee;
    }
    if (currentEmployee && !isAdmin) return currentEmployee;
    return allEmployees.find((e) => e.id === selectedEmpId) || currentEmployee || null;
  }, [editingRequest, allEmployees, currentEmployee, isAdmin, selectedEmpId]);

  const selectedLeaveType = useMemo(
    () => activeLeaveTypes.find((lt) => lt.id === leaveTypeId) || null,
    [activeLeaveTypes, leaveTypeId]
  );

  const selectedYear = Number(startDate.slice(0, 4)) || settings.activeYear;

  const targetBalance = useMemo(() => {
    if (!targetEmployee) return null;
    return (
      balances.find((b) => b.employeeId === targetEmployee.id && b.year === selectedYear) ||
      balances.find((b) => b.employeeId === targetEmployee.id) ||
      null
    );
  }, [balances, targetEmployee, selectedYear]);

  const employeeRequests = useMemo(() => {
    if (!targetEmployee) return [];
    return allRequests.filter((r) => r.employeeId === targetEmployee.id);
  }, [allRequests, targetEmployee]);

  const groupRequests = useMemo(() => {
    if (!targetEmployee?.workGroup) return [];
    const peerIds = new Set(
      allEmployees
        .filter((e) => e.id !== targetEmployee.id && e.workGroup === targetEmployee.workGroup)
        .map((e) => e.id)
    );
    return allRequests.filter((r) => peerIds.has(r.employeeId));
  }, [allEmployees, allRequests, targetEmployee]);

  const calc = useMemo(
    () =>
      calculateLeaveRequest({
        startDate,
        endDate,
        leaveType: selectedLeaveType,
        holidays,
        settings,
        currentRemainingBalance: targetBalance?.remainingDays ?? 0,
        existingRequests: employeeRequests,
        excludeRequestId: editingRequest?.id,
        workGroup: targetEmployee?.workGroup,
        groupRequests,
        employeeId: targetEmployee?.id,
        allowGroupOverride: isAdmin,
      }),
    [
      startDate,
      endDate,
      selectedLeaveType,
      holidays,
      settings,
      targetBalance,
      employeeRequests,
      editingRequest,
      targetEmployee,
      groupRequests,
      isAdmin,
    ]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!targetEmployee) {
      setFormError('لا يوجد ملف موظف مرتبط لتقديم الطلب. يرجى تهيئة الموظفين أولاً.');
      return;
    }
    if (!selectedLeaveType) {
      setFormError('يرجى اختيار نوع الإجازة.');
      return;
    }
    if (selectedLeaveType.requiresAttachment && !attachmentName.trim()) {
      setFormError(`يتطلب نوع الإجازة (${selectedLeaveType.nameAr}) إرفاق مستند داعم.`);
      return;
    }
    if (!calc.valid) {
      setFormError(calc.error || 'يرجى التحقق من تواريخ ورصيد الإجازة.');
      return;
    }

    setSubmitting(true);
    try {
      if (editingRequest) {
        await resubmitReturnedRequest({
          request: editingRequest,
          leaveType: selectedLeaveType,
          startDate,
          endDate,
          notes,
          attachmentName,
          holidays,
          settings,
          existingRequests: employeeRequests,
          groupRequests,
          actor,
        });
        showToast('تم تعديل وإعادة إرسال الطلب بنجاح', 'success', `رقم الطلب: ${editingRequest.requestNumber}`);
      } else {
        const res = await submitLeaveRequest({
          employee: targetEmployee,
          leaveType: selectedLeaveType,
          startDate,
          endDate,
          notes,
          attachmentName,
          holidays,
          settings,
          existingRequests: employeeRequests,
          groupRequests,
          actor,
        });
        if (isAdmin && approveImmediately) {
          await decideLeaveRequest({
            requestId: res.requestId,
            decision: 'approved',
            actor,
            isAdminActor: true,
          });
          showToast(
            'تمت إضافة الإجازة واعتمادها بنجاح',
            'success',
            `رقم الطلب المرجعي: ${res.requestNumber} — ${targetEmployee.fullName}`
          );
        } else {
          showToast('تم إرسال طلب الإجازة بنجاح', 'success', `رقم الطلب المرجعي: ${res.requestNumber}`);
        }
      }
      onSubmitted();
    } catch (err) {
      const msg = parseFirestoreErrorMessage(err);
      setFormError(msg);
      showToast('تعذر إرسال الطلب', 'error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#001F5E] dark:text-white">
            {editingRequest
              ? `تعديل وإعادة إرسال الطلب (${editingRequest.requestNumber})`
              : isAdmin
              ? 'إضافة إجازة لموظف'
              : 'تقديم طلب إجازة جديد'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            تُحتسب الأيام تلقائياً وفق لائحة الشركة السعودية للطاقة مع التحقق الفوري من الرصيد والتداخل.
          </p>
        </div>
        {editingRequest && (
          <button
            type="button"
            onClick={onCancelEdit}
            className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            إلغاء التعديل
          </button>
        )}
      </div>

      {editingRequest?.rejectionReason && (
        <div className="p-4 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200 text-xs flex items-start gap-2.5">
          <Info className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">ملاحظة المدير المباشر عند الإعادة للتعديل:</p>
            <p className="mt-0.5">{editingRequest.rejectionReason}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form Column */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5"
        >
          {formError && (
            <div className="p-3.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {calc.groupConflictWarning && (
            <div className="p-3.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{calc.groupConflictWarning}</span>
            </div>
          )}

          {/* Employee Selection / Auto-filled Info */}
          {isAdmin && !editingRequest ? (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#001F5E] dark:text-slate-200">
                اختر الموظف لإضافة الإجازة (صلاحية الرئيس المباشر)
              </label>
              <select
                value={selectedEmpId}
                onChange={(e) => setSelectedEmpId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm text-[#001F5E] dark:text-white focus:ring-2 focus:ring-[#0070F3] focus:outline-none"
              >
                {selectableEmployees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.fullName} — {emp.employeeNumber}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400">
                الرقم الوظيفي
              </label>
              <input
                type="text"
                readOnly
                value={targetEmployee?.employeeNumber || '—'}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#061129]/70 text-sm font-mono tabular-nums text-slate-700 dark:text-slate-300"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400">
                اسم الموظف
              </label>
              <input
                type="text"
                readOnly
                value={targetEmployee?.fullName || '—'}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#061129]/70 text-sm text-slate-700 dark:text-slate-300"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="leave-type"
              className="block text-xs font-semibold text-[#001F5E] dark:text-slate-200"
            >
              نوع الإجازة
            </label>
            <select
              id="leave-type"
              required
              value={leaveTypeId}
              onChange={(e) => setLeaveTypeId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm text-[#001F5E] dark:text-white focus:ring-2 focus:ring-[#0070F3] focus:outline-none"
            >
              {activeLeaveTypes.map((lt) => (
                <option key={lt.id} value={lt.id}>
                  {lt.nameAr} {lt.deductsFromAnnual ? '(تُخصم من الرصيد السنوي)' : '(لا تُخصم من السنوي)'}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="start-date"
                className="block text-xs font-semibold text-[#001F5E] dark:text-slate-200"
              >
                تاريخ البداية
              </label>
              <input
                id="start-date"
                type="date"
                required
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  if (e.target.value > endDate) setEndDate(e.target.value);
                }}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm font-mono tabular-nums text-[#001F5E] dark:text-white focus:ring-2 focus:ring-[#0070F3] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="end-date"
                className="block text-xs font-semibold text-[#001F5E] dark:text-slate-200"
              >
                تاريخ النهاية
              </label>
              <input
                id="end-date"
                type="date"
                required
                min={startDate}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm font-mono tabular-nums text-[#001F5E] dark:text-white focus:ring-2 focus:ring-[#0070F3] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="leave-notes"
              className="block text-xs font-semibold text-[#001F5E] dark:text-slate-200"
            >
              ملاحظات إضافية (اختياري)
            </label>
            <textarea
              id="leave-notes"
              rows={3}
              maxLength={1000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="اكتب أي تفاصيل تتعلق بتسليم المهام أو البديل خلال فترة الإجازة..."
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm text-[#001F5E] dark:text-white focus:ring-2 focus:ring-[#0070F3] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[#001F5E] dark:text-slate-200">
              إرفاق مستند {selectedLeaveType?.requiresAttachment ? '(مطلوب لهذا النوع)' : '(اختياري)'}
            </label>
            <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-[#061129] cursor-pointer hover:border-[#0070F3] transition-colors">
              <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 truncate">
                <Paperclip className="w-4 h-4 text-[#0070F3] shrink-0" />
                <span className="truncate">
                  {attachmentName || 'اختر ملف PDF أو صورة مستند (تقرير طبي، خطاب رسمي...)'}
                </span>
              </div>
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  setAttachmentName(file ? `${file.name} (${Math.ceil(file.size / 1024)} KB)` : '');
                }}
              />
              <span className="text-xs font-semibold text-[#005BC5] dark:text-[#4DA6FF] shrink-0">
                استعراض
              </span>
            </label>
          </div>

          {isAdmin && !editingRequest && (
            <label className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg border border-[#0070F3]/30 bg-[#0070F3]/5 dark:bg-[#0070F3]/10 cursor-pointer">
              <input
                type="checkbox"
                checked={approveImmediately}
                onChange={(e) => setApproveImmediately(e.target.checked)}
                className="w-4 h-4 rounded accent-[#0070F3]"
              />
              <span className="text-xs font-semibold text-[#001F5E] dark:text-slate-200">
                اعتماد الإجازة مباشرة بعد الإضافة (خصم الرصيد وإشعار الموظف فوراً)
              </span>
            </label>
          )}

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="submit"
              disabled={submitting || !calc.valid || !targetEmployee}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#001F5E] dark:bg-[#0070F3] text-white text-sm font-semibold hover:opacity-95 disabled:opacity-50 transition-opacity"
            >
              <Send className="w-4 h-4" />
              <span>
                {submitting
                  ? 'جاري التحقق والحفظ...'
                  : editingRequest
                  ? 'حفظ وإعادة إرسال الطلب'
                  : isAdmin && approveImmediately
                  ? 'إضافة واعتماد الإجازة'
                  : isAdmin
                  ? 'إضافة الإجازة للمراجعة'
                  : 'إرسال طلب الإجازة للاعتماد'}
              </span>
            </button>
          </div>
        </form>

        {/* Live Leave Calculator Sidebar */}
        <div className="lg:col-span-5 bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-[#0070F3]/15 text-[#005BC5] dark:text-[#4DA6FF] flex items-center justify-center">
                <Calculator className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[#001F5E] dark:text-white">
                  حاسبة الإجازة الفورية
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  مطابقة للائحة الموارد البشرية المعتمدة
                </p>
              </div>
            </div>
            <CalendarPlus className="w-4 h-4 text-slate-400" />
          </div>

          <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
            <div className="py-2.5 flex items-center justify-between">
              <dt className="text-slate-500 dark:text-slate-400">تاريخ البداية</dt>
              <dd className="font-semibold text-[#001F5E] dark:text-white">
                {formatArabicDate(calc.startDate)}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between">
              <dt className="text-slate-500 dark:text-slate-400">تاريخ النهاية</dt>
              <dd className="font-semibold text-[#001F5E] dark:text-white">
                {formatArabicDate(calc.endDate)}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between">
              <dt className="text-slate-500 dark:text-slate-400">عدد الأيام التقويمية (شاملاً اليومين)</dt>
              <dd className="font-mono tabular-nums font-bold text-[#001F5E] dark:text-white">
                {calc.totalCalendarDays} يوماً
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between">
              <dt className="text-slate-500 dark:text-slate-400">أيام الجمعة والسبت ضمن الفترة</dt>
              <dd className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                {calc.weekendDaysCount} أيام ({settings.includeWeekendsInAnnual ? 'مشمولة' : 'مستثناة'})
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between">
              <dt className="text-slate-500 dark:text-slate-400">الأيام التي ستُخصم من الرصيد</dt>
              <dd className="font-mono tabular-nums font-bold text-[#005BC5] dark:text-[#4DA6FF]">
                {calc.deductedDays} يوماً
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between">
              <dt className="text-slate-500 dark:text-slate-400">الرصيد السابق المتاح</dt>
              <dd className="font-mono tabular-nums font-semibold text-[#001F5E] dark:text-white">
                {calc.balanceBefore} يوماً
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between">
              <dt className="text-slate-500 dark:text-slate-400">الرصيد المتوقع بعد الاعتماد</dt>
              <dd
                className={`font-mono tabular-nums font-bold ${
                  calc.exceedsBalance
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {calc.balanceAfter} يوماً
              </dd>
            </div>
          </dl>

          {/* Overlapping Official Holidays */}
          {calc.overlappingHolidays.length > 0 && (
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#061129] space-y-1.5">
              <p className="text-xs font-semibold text-[#001F5E] dark:text-white">
                العطلات الرسمية المتداخلة ({calc.overlappingHolidayDays} أيام):
              </p>
              <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                {calc.overlappingHolidays.map((h) => (
                  <li key={h.nameAr} className="flex items-center justify-between">
                    <span>{h.nameAr}</span>
                    <span className="font-mono tabular-nums">
                      {h.days} يوم · {h.excluded ? 'مستثناة من الخصم' : 'مشمولة باللائحة'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Validation Summary */}
          {calc.valid ? (
            <div className="p-3.5 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                الطلب مطابق للسياسة المعتمدة ولا يوجد تداخل زمني. الرصيد لا يُخصم فعلياً إلا بعد
                اعتماد المدير المباشر.
              </span>
            </div>
          ) : (
            <div className="p-3.5 rounded-lg border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{calc.error}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
