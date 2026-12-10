import React, { useMemo, useState } from 'react';
import { Search, ShieldAlert, FileSpreadsheet } from 'lucide-react';
import { AuditLog } from '../types';
import { formatArabicDateTime } from '../utils/leaveCalculator';
import { exportReportToExcel } from '../utils/exportUtils';

const ACTION_LABELS: Record<string, string> = {
  login: 'تسجيل دخول',
  submit_leave: 'تقديم طلب إجازة',
  resubmit_leave: 'إعادة إرسال طلب',
  approved_leave: 'اعتماد إجازة',
  rejected_leave: 'رفض إجازة',
  returned_leave: 'إعادة للتعديل',
  cancel_leave: 'إلغاء إجازة',
  update_balance: 'تعديل رصيد',
  create_employee: 'إضافة موظف',
  update_employee: 'تعديل بيانات موظف',
  change_role: 'تغيير صلاحية',
  reset_password: 'إعادة تعيين كلمة مرور',
  change_password: 'تغيير كلمة المرور',
  update_settings: 'تحديث الإعدادات',
  seed_database: 'تهيئة قاعدة البيانات',
  rollover_year_balances: 'تجديد أرصدة السنة',
};

interface AuditLogsViewProps {
  logs: AuditLog[];
}

export const AuditLogsView: React.FC<AuditLogsViewProps> = ({ logs }) => {
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('all');

  const filtered = useMemo(() => {
    return logs.filter((l) => {
      if (actionFilter !== 'all' && l.action !== actionFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          l.actorName.toLowerCase().includes(q) ||
          l.summary.toLowerCase().includes(q) ||
          l.targetId.toLowerCase().includes(q) ||
          l.action.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [logs, actionFilter, search]);

  const handleExport = () => {
    exportReportToExcel(
      filtered.map((l) => ({
        'التاريخ والوقت': formatArabicDateTime(l.createdAt?.toDate()),
        'المنفذ': l.actorName,
        'الدور': l.actorRole,
        'العملية': ACTION_LABELS[l.action] || l.action,
        'المجموعة': l.targetCollection,
        'الوصف': l.summary,
        'القيمة السابقة': l.previousValue || '—',
        'القيمة الجديدة': l.newValue || '—',
      })),
      'سجل_التدقيق',
      'سجل_التدقيق_إجازاتي'
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#001F5E] dark:text-white flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-[#0070F3]" />
            <span>سجل التدقيق والعمليات (Audit Log)</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            سجل غير قابل للتعديل أو الحذف يوثق جميع العمليات الحساسة داخل النظام بدقة.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 whitespace-nowrap"
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>تصدير سجل التدقيق (Excel)</span>
        </button>
      </div>

      <div className="bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث باسم المستخدم أو تفاصيل العملية..."
            className="w-full pr-9 pl-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-xs"
          />
        </div>

        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-xs"
        >
          <option value="all">جميع العمليات</option>
          {Object.entries(ACTION_LABELS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">لا توجد سجلات تدقيق مطابقة.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-[#061129] border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="px-4 py-3 font-medium">التاريخ والوقت</th>
                  <th className="px-4 py-3 font-medium">المستخدم المنفذ</th>
                  <th className="px-4 py-3 font-medium">نوع العملية</th>
                  <th className="px-4 py-3 font-medium">تفاصيل العملية</th>
                  <th className="px-4 py-3 font-medium">القيمة السابقة</th>
                  <th className="px-4 py-3 font-medium">القيمة الجديدة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {formatArabicDateTime(l.createdAt?.toDate())}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#001F5E] dark:text-white whitespace-nowrap">
                      {l.actorName}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#005BC5] dark:text-[#4DA6FF] whitespace-nowrap">
                      {ACTION_LABELS[l.action] || l.action}
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300 max-w-xs">
                      {l.summary}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-500 max-w-[180px] truncate" title={l.previousValue}>
                      {l.previousValue || '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-700 dark:text-slate-300 max-w-[180px] truncate" title={l.newValue}>
                      {l.newValue || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
