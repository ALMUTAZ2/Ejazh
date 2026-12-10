import React, { useMemo, useState } from 'react';
import { ChevronRight, ChevronLeft, Users, CalendarDays } from 'lucide-react';
import { Employee, Holiday, LeaveRequest, LeaveStatus, LeaveType, SystemSettings } from '../types';
import { formatArabicDate, getTodayIsoDate } from '../utils/leaveCalculator';
import { StatusLabel } from './StatusText';

interface DepartmentCalendarViewProps {
  employees: Employee[];
  requests: LeaveRequest[];
  leaveTypes: LeaveType[];
  holidays: Holiday[];
  settings: SystemSettings;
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

export const DepartmentCalendarView: React.FC<DepartmentCalendarViewProps> = ({
  employees,
  requests,
  leaveTypes,
  holidays,
  settings,
}) => {
  const now = new Date();
  const [year, setYear] = useState(settings.activeYear || now.getFullYear());
  const [month, setMonth] = useState(now.getMonth()); // 0..11
  const [employeeFilter, setEmployeeFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'active' | 'all' | LeaveStatus>('active');
  const [selectedIso, setSelectedIso] = useState<string>(getTodayIsoDate());

  const activeEmployees = useMemo(() => employees.filter((e) => e.isActive), [employees]);

  const filteredRequests = useMemo(() => {
    return requests.filter((r) => {
      if (employeeFilter !== 'all' && r.employeeId !== employeeFilter) return false;
      if (typeFilter !== 'all' && r.leaveTypeId !== typeFilter) return false;
      if (statusFilter === 'active') {
        return r.status === 'approved' || r.status === 'pending';
      }
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      return true;
    });
  }, [requests, employeeFilter, typeFilter, statusFilter]);

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDow = new Date(year, month, 1).getDay();

  const calendarDays = useMemo(() => {
    const list: {
      day: number | null;
      iso?: string;
      leaves: LeaveRequest[];
      holiday?: Holiday;
      availableCount: number;
      concurrentWarning: boolean;
    }[] = [];

    for (let i = 0; i < firstDow; i++) {
      list.push({ day: null, leaves: [], availableCount: activeEmployees.length, concurrentWarning: false });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const leaves = filteredRequests.filter((r) => iso >= r.startDate && iso <= r.endDate);
      const uniqueOnLeave = new Set(
        leaves.filter((l) => l.status === 'approved' || l.status === 'pending').map((l) => l.employeeId)
      );
      const holiday = holidays.find((h) => iso >= h.startDate && iso <= h.endDate);
      const availableCount = Math.max(0, activeEmployees.length - uniqueOnLeave.size);
      const concurrentWarning = uniqueOnLeave.size >= settings.maxConcurrentDepartmentLeaves;

      list.push({
        day: d,
        iso,
        leaves,
        holiday,
        availableCount,
        concurrentWarning,
      });
    }
    return list;
  }, [year, month, daysInMonth, firstDow, filteredRequests, holidays, activeEmployees.length, settings.maxConcurrentDepartmentLeaves]);

  const selectedDayInfo = useMemo(
    () => calendarDays.find((c) => c.iso === selectedIso) || null,
    [calendarDays, selectedIso]
  );

  const prevMonth = () => {
    if (month === 0) {
      setMonth(11);
      setYear((y) => y - 1);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (month === 11) {
      setMonth(0);
      setYear((y) => y + 1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#001F5E] dark:text-white">
            التقويم الشهري لإجازات القسم
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            متابعة الإجازات المتزامنة وعدد الموظفين المتاحين للعمل يومياً عبر القسم.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={prevMonth}
            aria-label="الشهر السابق"
            className="w-9 h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0A1736] flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <div className="min-w-[140px] text-center font-bold text-sm text-[#001F5E] dark:text-white">
            {ARABIC_MONTHS[month]} <span className="font-mono tabular-nums">{year}</span>
          </div>
          <button
            type="button"
            onClick={nextMonth}
            aria-label="الشهر التالي"
            className="w-9 h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0A1736] flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <select
          value={employeeFilter}
          onChange={(e) => setEmployeeFilter(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-xs text-[#001F5E] dark:text-white"
        >
          <option value="all">جميع الموظفين ({activeEmployees.length})</option>
          {activeEmployees.map((emp) => (
            <option key={emp.id} value={emp.id}>
              {emp.fullName}
            </option>
          ))}
        </select>

        <select
          value={month}
          onChange={(e) => setMonth(Number(e.target.value))}
          className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-xs text-[#001F5E] dark:text-white"
        >
          {ARABIC_MONTHS.map((m, idx) => (
            <option key={m} value={idx}>
              {m} {year}
            </option>
          ))}
        </select>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-xs text-[#001F5E] dark:text-white"
        >
          <option value="all">جميع أنواع الإجازات</option>
          {leaveTypes.map((lt) => (
            <option key={lt.id} value={lt.id}>
              {lt.nameAr}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'active' | 'all' | LeaveStatus)}
          className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-xs text-[#001F5E] dark:text-white"
        >
          <option value="active">المعتمدة والمعلقة</option>
          <option value="approved">المعتمدة فقط</option>
          <option value="pending">المعلقة فقط</option>
          <option value="all">جميع الحالات</option>
        </select>
      </div>

      {/* Calendar Grid + Selected Day Coverage Sidebar */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-4 overflow-x-auto">
          <div className="min-w-[640px]">
            <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-semibold text-slate-500 dark:text-slate-400 pb-2">
              {['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'].map((d) => (
                <div key={d} className="py-1.5">{d}</div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {calendarDays.map((cell, idx) => {
                if (!cell.day || !cell.iso) {
                  return <div key={`blank-${idx}`} className="min-h-[92px] rounded-lg bg-slate-50/40 dark:bg-slate-900/20" />;
                }
                const isSelected = cell.iso === selectedIso;
                const isToday = cell.iso === getTodayIsoDate();

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => setSelectedIso(cell.iso!)}
                    className={`min-h-[92px] p-2 rounded-lg border text-right flex flex-col justify-between transition-colors ${
                      isSelected
                        ? 'border-[#0070F3] bg-[#0070F3]/10 dark:bg-[#0070F3]/15'
                        : cell.concurrentWarning
                        ? 'border-rose-300 dark:border-rose-800 bg-rose-50/50 dark:bg-rose-950/20'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="w-full flex items-center justify-between gap-1">
                      <span
                        className={`text-xs font-mono tabular-nums font-bold ${
                          isToday
                            ? 'text-[#005BC5] dark:text-[#4DA6FF]'
                            : 'text-[#001F5E] dark:text-slate-200'
                        }`}
                      >
                        {cell.day}
                      </span>
                      <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        متاح {cell.availableCount}/{activeEmployees.length}
                      </span>
                    </div>

                    <div className="w-full space-y-1 mt-1">
                      {cell.holiday && (
                        <div className="text-[10px] font-semibold text-sky-700 dark:text-sky-300 truncate">
                          {cell.holiday.nameAr}
                        </div>
                      )}
                      {cell.leaves.slice(0, 2).map((l) => (
                        <div
                          key={l.id}
                          className={`text-[10px] px-1.5 py-0.5 rounded truncate font-medium ${
                            l.status === 'approved'
                              ? 'bg-[#0070F3]/20 text-[#006D75] dark:text-[#7EC4FF]'
                              : 'bg-amber-500/20 text-amber-800 dark:text-amber-300'
                          }`}
                        >
                          {l.employeeName.split(' ').slice(0, 2).join(' ')}
                        </div>
                      ))}
                      {cell.leaves.length > 2 && (
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          +{cell.leaves.length - 2} آخرون
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Selected Day Details */}
        <div className="xl:col-span-4 bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">تفاصيل التغطية اليومية</p>
              <h2 className="text-base font-bold text-[#001F5E] dark:text-white mt-0.5">
                {formatArabicDate(selectedIso)}
              </h2>
            </div>
            <CalendarDays className="w-5 h-5 text-[#0070F3]" />
          </div>

          <div className="grid grid-cols-2 gap-3 text-center">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#061129]">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">المتاحون للعمل</p>
              <p className="text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
                {selectedDayInfo?.availableCount ?? activeEmployees.length}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#061129]">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">في إجازة</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[#005BC5] dark:text-[#4DA6FF] mt-1">
                {selectedDayInfo?.leaves.length ?? 0}
              </p>
            </div>
          </div>

          {selectedDayInfo?.holiday && (
            <div className="p-3 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/30 text-xs text-sky-900 dark:text-sky-200 font-semibold">
              عطلة رسمية: {selectedDayInfo.holiday.nameAr}
            </div>
          )}

          {selectedDayInfo?.concurrentWarning && (
            <div className="p-3 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-200">
              تنبيه تزامن: بلغ عدد المجازين في هذا اليوم الحد المحدد ({settings.maxConcurrentDepartmentLeaves} موظفين).
            </div>
          )}

          <div className="space-y-2.5">
            <h3 className="text-xs font-bold text-[#001F5E] dark:text-slate-200 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-[#0070F3]" />
              <span>الموظفون في إجازة بهذا اليوم</span>
            </h3>

            {!selectedDayInfo || selectedDayInfo.leaves.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                جميع موظفي القسم متاحون للعمل في هذا اليوم.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {selectedDayInfo.leaves.map((l) => (
                  <div key={l.id} className="py-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#001F5E] dark:text-white">
                        {l.employeeName}
                      </span>
                      <StatusLabel status={l.status} />
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {l.leaveTypeName} · {formatArabicDate(l.startDate)} — {formatArabicDate(l.endDate)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
