import React, { useMemo } from 'react';
import {
  CalendarDays,
  Bell,
  ChevronLeft,
  Clock,
  CheckCircle2,
  Briefcase,
  AlertCircle,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  AppNotification,
  AppSection,
  Department,
  Employee,
  Holiday,
  LeaveBalance,
  LeaveRequest,
  SystemSettings,
} from '../types';
import { formatArabicDate, getTodayIsoDate } from '../utils/leaveCalculator';
import { markNotificationRead } from '../services/firestoreService';
import { StatusLabel } from './StatusText';

interface EmployeeDashboardProps {
  employee: Employee | null;
  userDisplayName: string;
  balance: LeaveBalance | null;
  requests: LeaveRequest[];
  notifications: AppNotification[];
  holidays: Holiday[];
  departments: Department[];
  settings: SystemSettings;
  isAdminWithoutProfile: boolean;
  onNavigate: (section: AppSection) => void;
}

const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

export const EmployeeDashboard: React.FC<EmployeeDashboardProps> = ({
  employee,
  userDisplayName,
  balance,
  requests,
  notifications,
  holidays,
  departments,
  settings,
  isAdminWithoutProfile,
  onNavigate,
}) => {
  const today = getTodayIsoDate();
  const activeYear = settings.activeYear;

  const totalEntitlement = (balance?.annualEntitlement ?? settings.defaultAnnualEntitlement) + (balance?.carriedOverDays ?? 0);
  const usedDays = balance?.usedDays ?? 0;
  const remainingDays = balance?.remainingDays ?? totalEntitlement;
  const pendingCount = requests.filter((r) => r.status === 'pending').length;
  const upcomingLeaves = useMemo(
    () =>
      requests
        .filter((r) => r.status === 'approved' && r.endDate >= today)
        .sort((a, b) => a.startDate.localeCompare(b.startDate)),
    [requests, today]
  );

  const consumptionPct =
    totalEntitlement > 0 ? Math.min(100, Math.round((usedDays / totalEntitlement) * 100)) : 0;

  // Monthly usage chart for active year
  const monthlyChartData = useMemo(() => {
    const counts = Array.from({ length: 12 }, (_, idx) => ({
      month: ARABIC_MONTHS[idx],
      approved: 0,
      pending: 0,
    }));
    requests.forEach((req) => {
      if (req.year !== activeYear) return;
      const mIdx = Number(req.startDate.slice(5, 7)) - 1;
      if (mIdx < 0 || mIdx > 11) return;
      if (req.status === 'approved') counts[mIdx].approved += req.deductedDays || req.totalCalendarDays;
      if (req.status === 'pending') counts[mIdx].pending += req.deductedDays || req.totalCalendarDays;
    });
    return counts;
  }, [requests, activeYear]);

  // Mini personal calendar for current month
  const currentMonthDate = new Date();
  const calYear = currentMonthDate.getFullYear();
  const calMonth = currentMonthDate.getMonth();
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const firstDayOfWeek = new Date(calYear, calMonth, 1).getDay(); // 0=Sun

  const calendarCells = useMemo(() => {
    const cells: { day: number | null; iso?: string; status?: 'approved' | 'pending' | 'holiday' }[] = [];
    for (let i = 0; i < firstDayOfWeek; i++) cells.push({ day: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const isApproved = requests.some((r) => r.status === 'approved' && iso >= r.startDate && iso <= r.endDate);
      const isPending = requests.some((r) => r.status === 'pending' && iso >= r.startDate && iso <= r.endDate);
      const isHoliday = holidays.some((h) => iso >= h.startDate && iso <= h.endDate);
      cells.push({
        day: d,
        iso,
        status: isApproved ? 'approved' : isPending ? 'pending' : isHoliday ? 'holiday' : undefined,
      });
    }
    return cells;
  }, [calYear, calMonth, daysInMonth, firstDayOfWeek, requests, holidays]);

  const unreadRejectedNotifs = useMemo(
    () =>
      notifications.filter(
        (n) => !n.isRead && (n.type === 'request_rejected' || n.type === 'request_returned')
      ),
    [notifications]
  );

  const deptName =
    departments.find((d) => d.id === employee?.departmentId)?.nameAr ?? 'الشركة السعودية للطاقة';

  return (
    <div className="space-y-6">
      {/* Welcome Banner — Saudi Energy Executive Surface */}
      <div className="relative overflow-hidden bg-gradient-to-l from-[#001542] via-[#001F5E] to-[#00338D] text-white rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 border border-[#162C5E]">
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none opacity-35"
          style={{
            backgroundImage:
              'radial-gradient(circle at 12% 30%, rgba(0,184,169,0.42) 0%, transparent 45%), radial-gradient(circle at 82% 80%, rgba(0,112,243,0.45) 0%, transparent 50%)',
          }}
        />
        <div className="relative z-10 space-y-1">
          <p className="text-xs font-medium text-[#7EC4FF]">
            <span>{deptName}</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>السنة الميلادية <span className="font-mono tabular-nums">{activeYear}</span></span>
          </p>
          <h1 className="text-2xl font-bold text-white">
            مرحباً، {employee?.fullName || userDisplayName}
          </h1>
          {employee ? (
            <p className="text-sm text-slate-200">
              <span>{employee.jobTitle}</span>
              <span className="mx-2 text-white/30">·</span>
              <span>الرقم الوظيفي: <strong className="font-mono tabular-nums text-[#7EC4FF]">{employee.employeeNumber}</strong></span>
            </p>
          ) : (
            <p className="text-sm text-slate-200">
              أنت مسجل الدخول بحساب الرئيس المباشر. يمكنك إدارة الموظفين والأرصدة والموافقات من لوحة الرئيس المباشر.
            </p>
          )}
        </div>

        {isAdminWithoutProfile && (
          <div className="relative z-10 flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('admin-dashboard')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-white/20 bg-white/10 text-sm font-semibold text-white hover:bg-white/15 transition-colors whitespace-nowrap"
            >
              <Briefcase className="w-4 h-4 text-[#5EEAD4]" />
              <span>الانتقال للوحة الرئيس المباشر</span>
            </button>
          </div>
        )}
      </div>

      {/* Unread Rejection / Return Alert Banner */}
      {unreadRejectedNotifs.length > 0 && (
        <div className="space-y-2.5">
          {unreadRejectedNotifs.map((n) => (
            <div
              key={n.id}
              className="rounded-xl border border-rose-300 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="text-sm font-bold text-rose-900 dark:text-rose-200">{n.title}</p>
                  <p className="text-xs text-rose-800/90 dark:text-rose-300 leading-relaxed">
                    {n.message}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigate('my-requests')}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors"
                >
                  عرض الطلب
                </button>
                <button
                  type="button"
                  onClick={() => markNotificationRead(n.id)}
                  className="px-3 py-1.5 rounded-lg border border-rose-300 dark:border-rose-700 text-xs font-semibold text-rose-800 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors"
                >
                  تم الاطلاع
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 5 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white dark:bg-[#0A1736] border border-[#DCE5F2] dark:border-[#182B54] rounded-xl p-5">
          <p className="text-xs font-medium text-[#526484] dark:text-slate-400">الرصيد السنوي الإجمالي</p>
          <p className="text-3xl font-bold font-mono tabular-nums text-[#001F5E] dark:text-white mt-2">
            {totalEntitlement}
          </p>
          <p className="text-xs text-[#63769B] dark:text-slate-400 mt-1">
            يوماً {balance?.carriedOverDays ? `(شاملاً ${balance.carriedOverDays} مرحّلة)` : `لعام ${activeYear}`}
          </p>
        </div>

        <div className="bg-white dark:bg-[#0A1736] border border-[#DCE5F2] dark:border-[#182B54] rounded-xl p-5">
          <p className="text-xs font-medium text-[#526484] dark:text-slate-400">الأيام المستخدمة</p>
          <p className="text-3xl font-bold font-mono tabular-nums text-[#005BC5] dark:text-[#4DA6FF] mt-2">
            {usedDays}
          </p>
          <p className="text-xs text-[#63769B] dark:text-slate-400 mt-1">أيام معتمدة ومخصومة</p>
        </div>

        <div className="bg-white dark:bg-[#0A1736] border border-[#DCE5F2] dark:border-[#182B54] rounded-xl p-5">
          <p className="text-xs font-medium text-[#526484] dark:text-slate-400">الرصيد المتبقي</p>
          <p className="text-3xl font-bold font-mono tabular-nums text-[#00897B] dark:text-[#2AD4C5] mt-2">
            {remainingDays}
          </p>
          <p className="text-xs text-[#63769B] dark:text-slate-400 mt-1">يوماً متاحاً للاستحقاق</p>
        </div>

        <div className="bg-white dark:bg-[#0A1736] border border-[#DCE5F2] dark:border-[#182B54] rounded-xl p-5">
          <p className="text-xs font-medium text-[#526484] dark:text-slate-400">الطلبات المعلقة</p>
          <p className="text-3xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-2">
            {pendingCount}
          </p>
          <p className="text-xs text-[#63769B] dark:text-slate-400 mt-1">
            {balance?.pendingDays ? `${balance.pendingDays} أيام بانتظار الاعتماد` : 'لا توجد طلبات معلقة'}
          </p>
        </div>

        <div className="bg-white dark:bg-[#0A1736] border border-[#DCE5F2] dark:border-[#182B54] rounded-xl p-5">
          <p className="text-xs font-medium text-[#526484] dark:text-slate-400">الإجازات القادمة</p>
          <p className="text-3xl font-bold font-mono tabular-nums text-[#001F5E] dark:text-white mt-2">
            {upcomingLeaves.length}
          </p>
          <p className="text-xs text-[#63769B] dark:text-slate-400 mt-1 truncate">
            {upcomingLeaves[0] ? `تبدأ ${formatArabicDate(upcomingLeaves[0].startDate)}` : 'لا توجد إجازات مجدولة'}
          </p>
        </div>
      </div>

      {/* Consumption Progress Bar */}
      <div className="bg-white dark:bg-[#0A1736] border border-[#DCE5F2] dark:border-[#182B54] rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between text-sm">
          <span className="font-semibold text-[#001F5E] dark:text-white">
            نسبة استهلاك الرصيد السنوي
          </span>
          <span className="font-mono tabular-nums font-bold text-[#005BC5] dark:text-[#4DA6FF]">
            {consumptionPct}% ({usedDays} / {totalEntitlement} يوماً)
          </span>
        </div>
        <div className="w-full h-3 rounded-full bg-[#E8EEF7] dark:bg-[#13254D] overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-l from-[#0070F3] to-[#00B8A9] transition-all duration-300"
            style={{ width: `${consumptionPct}%` }}
          />
        </div>
      </div>

      {/* Charts + Personal Mini Calendar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white dark:bg-[#0A1736] border border-[#DCE5F2] dark:border-[#182B54] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-[#001F5E] dark:text-white">
                مخطط استخدام الإجازات خلال عام <span className="font-mono tabular-nums">{activeYear}</span>
              </h2>
              <p className="text-xs text-[#63769B] dark:text-slate-400 mt-0.5">
                توزيع الأيام المعتمدة والمعلقة على أشهر السنة الميلادية
              </p>
            </div>
          </div>

          <div className="h-64 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyChartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#63769B' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#63769B' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#001542',
                    borderColor: '#182B54',
                    borderRadius: '10px',
                    color: '#fff',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="approved" name="أيام معتمدة" fill="#0070F3" radius={[4, 4, 0, 0]} />
                <Bar dataKey="pending" name="أيام معلقة" fill="#00B8A9" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Personal Calendar */}
        <div className="lg:col-span-4 bg-white dark:bg-[#0A1736] border border-[#DCE5F2] dark:border-[#182B54] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-[#001F5E] dark:text-white">
                التقويم الشخصي
              </h2>
              <p className="text-xs text-[#63769B] dark:text-slate-400 mt-0.5">
                {ARABIC_MONTHS[calMonth]} <span className="font-mono tabular-nums">{calYear}</span>
              </p>
            </div>
            <CalendarDays className="w-5 h-5 text-[#0070F3] dark:text-[#4DA6FF]" />
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-[#63769B] dark:text-slate-400">
            {['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'].map((d) => (
              <div key={d} className="py-1">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1 text-center">
            {calendarCells.map((cell, idx) => {
              if (!cell.day) return <div key={`empty-${idx}`} className="h-8" />;
              const isToday = cell.iso === today;
              let cls = 'text-[#001F5E] dark:text-slate-200 hover:bg-[#EDF3FC] dark:hover:bg-[#13254D]';
              if (cell.status === 'approved') {
                cls = 'bg-[#0070F3] text-white font-semibold';
              } else if (cell.status === 'pending') {
                cls = 'bg-amber-500/20 text-amber-800 dark:text-amber-300 font-semibold';
              } else if (cell.status === 'holiday') {
                cls = 'bg-[#00B8A9]/15 dark:bg-[#00B8A9]/25 text-[#00796B] dark:text-[#5EEAD4] font-semibold';
              }
              return (
                <div
                  key={cell.iso}
                  className={`h-8 rounded-md flex items-center justify-center text-xs font-mono tabular-nums ${cls} ${
                    isToday ? 'ring-2 ring-[#001F5E] dark:ring-[#7EC4FF]' : ''
                  }`}
                >
                  {cell.day}
                </div>
              );
            })}
          </div>

          <div className="pt-2 border-t border-[#E6EDF7] dark:border-[#182B54] flex flex-wrap items-center gap-3 text-[11px] text-[#63769B] dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#0070F3]" />
              معتمدة
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-500/40" />
              معلقة
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#00B8A9]/40" />
              عطلة رسمية
            </span>
          </div>
        </div>
      </div>

      {/* Recent Requests + Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white dark:bg-[#0A1736] border border-[#DCE5F2] dark:border-[#182B54] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#001F5E] dark:text-white">آخر طلبات الإجازة</h2>
            <button
              type="button"
              onClick={() => onNavigate('my-requests')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#005BC5] dark:text-[#4DA6FF] hover:underline"
            >
              <span>عرض السجل الكامل</span>
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          </div>

          {requests.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <p className="text-sm text-[#63769B] dark:text-slate-400">
                لم تقم بتقديم أي طلبات إجازة حتى الآن.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-sm">
                <thead>
                  <tr className="border-b border-[#E6EDF7] dark:border-[#182B54] text-xs text-[#63769B] dark:text-slate-400">
                    <th className="pb-2.5 font-medium">رقم الطلب</th>
                    <th className="pb-2.5 font-medium">النوع</th>
                    <th className="pb-2.5 font-medium">الفترة</th>
                    <th className="pb-2.5 font-medium">الأيام</th>
                    <th className="pb-2.5 font-medium">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF3FA] dark:divide-[#13254D]">
                  {requests.slice(0, 6).map((req) => (
                    <tr key={req.id} className="hover:bg-[#F5F8FC] dark:hover:bg-[#11234A]/60">
                      <td className="py-3 font-mono tabular-nums text-xs font-semibold text-[#001F5E] dark:text-slate-200">
                        {req.requestNumber}
                      </td>
                      <td className="py-3 text-xs text-slate-700 dark:text-slate-300">
                        {req.leaveTypeName}
                      </td>
                      <td className="py-3 text-xs text-[#526484] dark:text-slate-300 whitespace-nowrap">
                        {formatArabicDate(req.startDate)} — {formatArabicDate(req.endDate)}
                      </td>
                      <td className="py-3 font-mono tabular-nums text-xs font-semibold text-[#001F5E] dark:text-slate-200">
                        {req.totalCalendarDays}
                      </td>
                      <td className="py-3">
                        <StatusLabel status={req.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Recent Notifications */}
        <div className="lg:col-span-4 bg-white dark:bg-[#0A1736] border border-[#DCE5F2] dark:border-[#182B54] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#001F5E] dark:text-white">آخر الإشعارات</h2>
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="text-xs font-semibold text-[#005BC5] dark:text-[#4DA6FF] hover:underline"
            >
              عرض الكل
            </button>
          </div>

          {notifications.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#63769B] dark:text-slate-400 space-y-2">
              <Bell className="w-6 h-6 mx-auto text-[#9EB0CE] dark:text-slate-600" />
              <p>لا توجد إشعارات جديدة حالياً.</p>
            </div>
          ) : (
            <div className="divide-y divide-[#EEF3FA] dark:divide-[#13254D]">
              {notifications.slice(0, 5).map((n) => (
                <div key={n.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#001F5E] dark:text-white truncate">
                      {n.title}
                    </p>
                    {!n.isRead && (
                      <span className="text-[10px] font-semibold text-[#005BC5] dark:text-[#4DA6FF] shrink-0">
                        جديد
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#526484] dark:text-slate-400 leading-relaxed">
                    {n.message}
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* Quick Policy Summary */}
          <div className="pt-3 border-t border-[#E6EDF7] dark:border-[#182B54] text-[11px] text-[#63769B] dark:text-slate-400 space-y-1">
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#00B8A9] shrink-0" />
              <span>لا يُخصم الرصيد إلا بعد اعتماد المدير المباشر</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#0070F3] dark:text-[#4DA6FF] shrink-0" />
              <span>الجمعة والسبت داخل الإجازة السنوية مشمولان في المدة</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
