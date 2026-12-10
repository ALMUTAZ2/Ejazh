import React, { useMemo, useRef, useState } from 'react';
import { FileSpreadsheet, FileDown, Printer, BarChart3 } from 'lucide-react';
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
  Department,
  Employee,
  LeaveBalance,
  LeaveRequest,
  SystemSettings,
} from '../types';
import { formatArabicDate, getTodayIsoDate } from '../utils/leaveCalculator';
import { exportElementToArabicPdf, exportReportToExcel } from '../utils/exportUtils';
import { STATUS_META } from './StatusText';
import { useToast } from '../context/ToastContext';

type ReportKind =
  | 'all_balances'
  | 'used_leaves'
  | 'remaining_balances'
  | 'monthly_leaves'
  | 'annual_leaves'
  | 'pending_requests'
  | 'rejected_requests'
  | 'currently_on_leave'
  | 'utilization_rate';

const REPORT_OPTIONS: { id: ReportKind; title: string; subtitle: string }[] = [
  { id: 'all_balances', title: '1. تقرير أرصدة جميع الموظفين', subtitle: 'ملخص الرصيد السنوي والمستخدم والمعلق والمتبقي' },
  { id: 'used_leaves', title: '2. تقرير الإجازات المستخدمة', subtitle: 'جميع الإجازات المعتمدة والأيام المخصومة فعلياً' },
  { id: 'remaining_balances', title: '3. تقرير الإجازات المتبقية', subtitle: 'الأرصدة المتبقية للموظفين مرتبة تنازلياً' },
  { id: 'monthly_leaves', title: '4. تقرير الإجازات الشهرية', subtitle: 'توزيع طلبات الإجازة حسب أشهر السنة الميلادية' },
  { id: 'annual_leaves', title: '5. تقرير الإجازات السنوية', subtitle: 'تقرير الإجازات السنوية المعتمدة خلال الفترة' },
  { id: 'pending_requests', title: '6. تقرير الطلبات المعلقة', subtitle: 'جميع الطلبات التي تنتظر قرار المدير المباشر' },
  { id: 'rejected_requests', title: '7. تقرير الطلبات المرفوضة', subtitle: 'سجل الطلبات المرفوضة وأسباب الرفض الموثقة' },
  { id: 'currently_on_leave', title: '8. تقرير الموظفين في إجازة', subtitle: 'الموظفون المتغيبون بإجازة معتمدة اليوم' },
  { id: 'utilization_rate', title: '9. تقرير معدل استخدام الإجازات', subtitle: 'نسبة استهلاك كل موظف من رصيده السنوي' },
];

const ARABIC_MONTHS = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
];

interface ReportsViewProps {
  employees: Employee[];
  departments: Department[];
  balances: LeaveBalance[];
  requests: LeaveRequest[];
  settings: SystemSettings;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  employees,
  departments,
  balances,
  requests,
  settings,
}) => {
  const { showToast } = useToast();
  const printAreaRef = useRef<HTMLDivElement>(null);

  const [reportKind, setReportKind] = useState<ReportKind>('all_balances');
  const [employeeFilter, setEmployeeFilter] = useState('all');
  const [fromDate, setFromDate] = useState(`${settings.activeYear}-01-01`);
  const [toDate, setToDate] = useState(`${settings.activeYear}-12-31`);
  const [exportingPdf, setExportingPdf] = useState(false);

  const today = getTodayIsoDate();
  const activeOption = REPORT_OPTIONS.find((r) => r.id === reportKind) ?? REPORT_OPTIONS[0];

  const scopedEmployees = useMemo(
    () => (employeeFilter === 'all' ? employees : employees.filter((e) => e.id === employeeFilter)),
    [employees, employeeFilter]
  );

  const scopedRequests = useMemo(() => {
    return requests.filter((r) => {
      if (employeeFilter !== 'all' && r.employeeId !== employeeFilter) return false;
      if (fromDate && r.endDate < fromDate) return false;
      if (toDate && r.startDate > toDate) return false;
      return true;
    });
  }, [requests, employeeFilter, fromDate, toDate]);

  const deptName = (deptId: string) =>
    departments.find((d) => d.id === deptId)?.nameAr ?? 'استلام الاصول';

  const reportData = useMemo((): {
    columns: string[];
    rows: Record<string, string | number>[];
    chartData: { label: string; value: number }[];
  } => {
    const getBal = (empId: string) =>
      balances.find((b) => b.employeeId === empId && b.year === settings.activeYear);

    switch (reportKind) {
      case 'all_balances': {
        const sumApprovedByType = (empId: string, typeId: string, fallbackName: string) =>
          scopedRequests
            .filter(
              (r) =>
                r.employeeId === empId &&
                r.status === 'approved' &&
                (r.leaveTypeId === typeId || r.leaveTypeName.includes(fallbackName))
            )
            .reduce((sum, r) => sum + (r.totalCalendarDays || 0), 0);

        const rows = scopedEmployees.map((emp) => {
          const b = getBal(emp.id);
          const total = (b?.annualEntitlement ?? 0) + (b?.carriedOverDays ?? 0);
          return {
            'الرقم الوظيفي': emp.employeeNumber,
            'اسم الموظف': emp.fullName,
            'القسم': deptName(emp.departmentId),
            'الرصيد السنوي': total,
            'المستخدم (سنوية)': b?.usedDays ?? 0,
            'المعلق': b?.pendingDays ?? 0,
            'المتبقي': b?.remainingDays ?? 0,
            'مرضية': sumApprovedByType(emp.id, 'lt-sick', 'مرضية'),
            'اضطرارية': sumApprovedByType(emp.id, 'lt-emergency', 'اضطرارية'),
            'زواج': sumApprovedByType(emp.id, 'lt-marriage', 'زواج'),
            'وفاة': sumApprovedByType(emp.id, 'lt-bereavement', 'وفاة'),
            'حج': sumApprovedByType(emp.id, 'lt-hajj', 'حج'),
          };
        });
        return {
          columns: [
            'الرقم الوظيفي',
            'اسم الموظف',
            'القسم',
            'الرصيد السنوي',
            'المستخدم (سنوية)',
            'المعلق',
            'المتبقي',
            'مرضية',
            'اضطرارية',
            'زواج',
            'وفاة',
            'حج',
          ],
          rows,
          chartData: rows.map((r) => ({ label: String(r['اسم الموظف']).split(' ')[0], value: Number(r['المتبقي']) })),
        };
      }

      case 'used_leaves': {
        const list = scopedRequests.filter((r) => r.status === 'approved');
        const rows = list.map((r) => ({
          'رقم الطلب': r.requestNumber,
          'الرقم الوظيفي': r.employeeNumber,
          'اسم الموظف': r.employeeName,
          'نوع الإجازة': r.leaveTypeName,
          'تاريخ البداية': r.startDate,
          'تاريخ النهاية': r.endDate,
          'الأيام المخصومة': r.deductedDays,
          'المعتمد بواسطة': r.decidedByName || '—',
        }));
        return {
          columns: ['رقم الطلب', 'الرقم الوظيفي', 'اسم الموظف', 'نوع الإجازة', 'تاريخ البداية', 'تاريخ النهاية', 'الأيام المخصومة', 'المعتمد بواسطة'],
          rows,
          chartData: scopedEmployees.map((e) => ({
            label: e.fullName.split(' ')[0],
            value: list.filter((r) => r.employeeId === e.id).reduce((s, r) => s + r.deductedDays, 0),
          })),
        };
      }

      case 'remaining_balances': {
        const rows = scopedEmployees
          .map((emp) => {
            const b = getBal(emp.id);
            return {
              'الرقم الوظيفي': emp.employeeNumber,
              'اسم الموظف': emp.fullName,
              'المسمى الوظيفي': emp.jobTitle,
              'الرصيد المتبقي': b?.remainingDays ?? 0,
              'الأيام المعلقة': b?.pendingDays ?? 0,
            };
          })
          .sort((a, b) => Number(b['الرصيد المتبقي']) - Number(a['الرصيد المتبقي']));
        return {
          columns: ['الرقم الوظيفي', 'اسم الموظف', 'المسمى الوظيفي', 'الرصيد المتبقي', 'الأيام المعلقة'],
          rows,
          chartData: rows.map((r) => ({ label: String(r['اسم الموظف']).split(' ')[0], value: Number(r['الرصيد المتبقي']) })),
        };
      }

      case 'monthly_leaves': {
        const rows = ARABIC_MONTHS.map((mName, idx) => {
          const monthReqs = scopedRequests.filter(
            (r) => Number(r.startDate.slice(5, 7)) - 1 === idx
          );
          const approvedDays = monthReqs
            .filter((r) => r.status === 'approved')
            .reduce((s, r) => s + r.totalCalendarDays, 0);
          const pendingDays = monthReqs
            .filter((r) => r.status === 'pending')
            .reduce((s, r) => s + r.totalCalendarDays, 0);
          return {
            'الشهر': mName,
            'عدد الطلبات': monthReqs.length,
            'الأيام المعتمدة': approvedDays,
            'الأيام المعلقة': pendingDays,
          };
        });
        return {
          columns: ['الشهر', 'عدد الطلبات', 'الأيام المعتمدة', 'الأيام المعلقة'],
          rows,
          chartData: rows.map((r) => ({ label: String(r['الشهر']), value: Number(r['الأيام المعتمدة']) })),
        };
      }

      case 'annual_leaves': {
        const list = scopedRequests.filter(
          (r) => r.status === 'approved' && (r.leaveTypeId === 'lt-annual' || r.leaveTypeName.includes('سنوية'))
        );
        const rows = list.map((r) => ({
          'رقم الطلب': r.requestNumber,
          'اسم الموظف': r.employeeName,
          'الرقم الوظيفي': r.employeeNumber,
          'من': r.startDate,
          'إلى': r.endDate,
          'الأيام التقويمية': r.totalCalendarDays,
          'الخصم الفعلي': r.deductedDays,
          'الرصيد بعد الاعتماد': r.balanceAfter,
        }));
        return {
          columns: ['رقم الطلب', 'اسم الموظف', 'الرقم الوظيفي', 'من', 'إلى', 'الأيام التقويمية', 'الخصم الفعلي', 'الرصيد بعد الاعتماد'],
          rows,
          chartData: scopedEmployees.map((e) => ({
            label: e.fullName.split(' ')[0],
            value: list.filter((r) => r.employeeId === e.id).reduce((s, r) => s + r.deductedDays, 0),
          })),
        };
      }

      case 'pending_requests': {
        const list = scopedRequests.filter((r) => r.status === 'pending');
        const rows = list.map((r) => ({
          'رقم الطلب': r.requestNumber,
          'اسم الموظف': r.employeeName,
          'الرقم الوظيفي': r.employeeNumber,
          'نوع الإجازة': r.leaveTypeName,
          'من': r.startDate,
          'إلى': r.endDate,
          'الأيام': r.totalCalendarDays,
          'الحالة': STATUS_META[r.status].label,
        }));
        return {
          columns: ['رقم الطلب', 'اسم الموظف', 'الرقم الوظيفي', 'نوع الإجازة', 'من', 'إلى', 'الأيام', 'الحالة'],
          rows,
          chartData: scopedEmployees.map((e) => ({
            label: e.fullName.split(' ')[0],
            value: list.filter((r) => r.employeeId === e.id).length,
          })),
        };
      }

      case 'rejected_requests': {
        const list = scopedRequests.filter((r) => r.status === 'rejected');
        const rows = list.map((r) => ({
          'رقم الطلب': r.requestNumber,
          'اسم الموظف': r.employeeName,
          'نوع الإجازة': r.leaveTypeName,
          'الفترة': `${r.startDate} إلى ${r.endDate}`,
          'المسؤول': r.decidedByName || '—',
          'سبب الرفض': r.rejectionReason || '—',
        }));
        return {
          columns: ['رقم الطلب', 'اسم الموظف', 'نوع الإجازة', 'الفترة', 'المسؤول', 'سبب الرفض'],
          rows,
          chartData: scopedEmployees.map((e) => ({
            label: e.fullName.split(' ')[0],
            value: list.filter((r) => r.employeeId === e.id).length,
          })),
        };
      }

      case 'currently_on_leave': {
        const list = requests.filter(
          (r) => r.status === 'approved' && today >= r.startDate && today <= r.endDate
        );
        const rows = list.map((r) => ({
          'الرقم الوظيفي': r.employeeNumber,
          'اسم الموظف': r.employeeName,
          'نوع الإجازة': r.leaveTypeName,
          'تاريخ البداية': r.startDate,
          'تاريخ العودة المتوقع': r.endDate,
          'مدة الإجازة': r.totalCalendarDays,
        }));
        return {
          columns: ['الرقم الوظيفي', 'اسم الموظف', 'نوع الإجازة', 'تاريخ البداية', 'تاريخ العودة المتوقع', 'مدة الإجازة'],
          rows,
          chartData: rows.map((r) => ({ label: String(r['اسم الموظف']).split(' ')[0], value: Number(r['مدة الإجازة']) })),
        };
      }

      case 'utilization_rate': {
        const rows = scopedEmployees.map((emp) => {
          const b = getBal(emp.id);
          const total = (b?.annualEntitlement ?? 0) + (b?.carriedOverDays ?? 0);
          const used = b?.usedDays ?? 0;
          const pct = total > 0 ? Math.round((used / total) * 100) : 0;
          return {
            'الرقم الوظيفي': emp.employeeNumber,
            'اسم الموظف': emp.fullName,
            'إجمالي الرصيد': total,
            'الأيام المستخدمة': used,
            'الأيام المتبقية': b?.remainingDays ?? 0,
            'معدل الاستخدام (%)': pct,
          };
        });
        return {
          columns: ['الرقم الوظيفي', 'اسم الموظف', 'إجمالي الرصيد', 'الأيام المستخدمة', 'الأيام المتبقية', 'معدل الاستخدام (%)'],
          rows,
          chartData: rows.map((r) => ({ label: String(r['اسم الموظف']).split(' ')[0], value: Number(r['معدل الاستخدام (%)']) })),
        };
      }
    }
  }, [reportKind, scopedEmployees, scopedRequests, balances, requests, settings.activeYear, today, departments]);

  const handleExportExcel = () => {
    exportReportToExcel(
      reportData.rows,
      activeOption.title.replace(/^\d+\.\s*/, ''),
      `تقرير_إجازاتي_${reportKind}_${settings.activeYear}`
    );
    showToast('تم تصدير ملف Excel بنجاح', 'success');
  };

  const handleExportPdf = async () => {
    if (!printAreaRef.current) return;
    setExportingPdf(true);
    try {
      await exportElementToArabicPdf(
        printAreaRef.current,
        `تقرير_إجازاتي_${reportKind}_${settings.activeYear}`
      );
      showToast('تم تصدير ملف PDF العربي بنجاح', 'success');
    } catch (err) {
      showToast('تعذر إنشاء ملف PDF', 'error', err instanceof Error ? err.message : String(err));
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 no-print">
        <div>
          <h1 className="text-xl font-bold text-[#001F5E] dark:text-white">
            التقارير والتحليلات المؤسسية
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            استعراض 9 تقارير معتمدة مع التصفية والتصدير الفوري بصيغ Excel و PDF والطباعة.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>تصدير Excel</span>
          </button>
          <button
            type="button"
            disabled={exportingPdf}
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#001F5E] dark:bg-[#0070F3] text-white text-xs font-semibold hover:opacity-95 disabled:opacity-60 whitespace-nowrap"
          >
            <FileDown className="w-4 h-4" />
            <span>{exportingPdf ? 'جاري تجهيز PDF...' : 'تصدير PDF'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0A1736] text-xs font-semibold text-[#001F5E] dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>طباعة</span>
          </button>
        </div>
      </div>

      {/* Report Selector & Date/Employee Filters */}
      <div className="bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 no-print">
        <div className="space-y-1">
          <label className="block text-[11px] font-semibold text-slate-500">نوع التقرير</label>
          <select
            value={reportKind}
            onChange={(e) => setReportKind(e.target.value as ReportKind)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-xs font-semibold text-[#001F5E] dark:text-white"
          >
            {REPORT_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.title}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label className="block text-[11px] font-semibold text-slate-500">الموظف</label>
          <select
            value={employeeFilter}
            onChange={(e) => setEmployeeFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-xs text-[#001F5E] dark:text-white"
          >
            <option value="all">جميع الموظفين ({employees.length})</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.fullName}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label className="block text-[11px] font-semibold text-slate-500">من تاريخ</label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-xs font-mono tabular-nums text-[#001F5E] dark:text-white"
          />
        </div>

        <div className="space-y-1">
          <label className="block text-[11px] font-semibold text-slate-500">إلى تاريخ</label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-xs font-mono tabular-nums text-[#001F5E] dark:text-white"
          />
        </div>
      </div>

      {/* Interactive Chart */}
      <div className="bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3 no-print">
        <div className="flex items-center gap-2 text-sm font-bold text-[#001F5E] dark:text-white">
          <BarChart3 className="w-4 h-4 text-[#0070F3]" />
          <span>التمثيل البياني — {activeOption.title}</span>
        </div>
        <div className="h-60 w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={reportData.chartData} margin={{ top: 8, right: 8, left: -16, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#001F5E',
                  borderColor: '#1e293b',
                  borderRadius: '8px',
                  color: '#fff',
                  fontSize: '12px',
                }}
              />
              <Bar dataKey="value" name="القيمة" fill="#0070F3" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Printable / PDF Exportable Report Table */}
      <div
        ref={printAreaRef}
        className="bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
      >
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-[#005BC5] dark:text-[#4DA6FF]">
              {settings.organizationNameAr} · بوابة إجازاتي
            </p>
            <h2 className="text-base font-bold text-[#001F5E] dark:text-white mt-0.5">
              {activeOption.title}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{activeOption.subtitle}</p>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 text-left">
            <p>تاريخ الاستخراج: {formatArabicDate(today)}</p>
            <p className="font-mono tabular-nums mt-0.5">
              الفترة: {fromDate} — {toDate} · السجلات: {reportData.rows.length}
            </p>
          </div>
        </div>

        {reportData.rows.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            لا توجد سجلات مطابقة لمعايير التقرير المحددة.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-[#061129] border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  {reportData.columns.map((col) => (
                    <th key={col} className="px-4 py-3 font-medium whitespace-nowrap">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {reportData.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    {reportData.columns.map((col) => {
                      const val = row[col];
                      const isNumeric = typeof val === 'number' || /^\d{4}-\d{2}-\d{2}$/.test(String(val)) || /^\d{6,}$/.test(String(val));
                      return (
                        <td
                          key={col}
                          className={`px-4 py-3 text-xs text-[#001F5E] dark:text-slate-200 whitespace-nowrap ${
                            isNumeric ? 'font-mono tabular-nums' : ''
                          }`}
                        >
                          {val}
                        </td>
                      );
                    })}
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
