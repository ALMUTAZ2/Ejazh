import React, { useState, useEffect } from 'react';
import { Save, Plus, Trash2, CalendarSync, Building2, ListChecks, Calendar } from 'lucide-react';
import {
  Department,
  Employee,
  Holiday,
  LeaveBalance,
  LeaveType,
  SystemSettings,
} from '../types';
import {
  ActorMeta,
  initializeNewYearBalances,
  removeHoliday,
  saveDepartment,
  saveHoliday,
  saveLeaveType,
  saveSystemSettings,
} from '../services/firestoreService';
import { parseFirestoreErrorMessage } from '../lib/firebase';
import { useToast } from '../context/ToastContext';

interface SystemSettingsViewProps {
  settings: SystemSettings;
  leaveTypes: LeaveType[];
  holidays: Holiday[];
  departments: Department[];
  employees: Employee[];
  balances: LeaveBalance[];
  actor: ActorMeta;
}

const WEEKDAY_NAMES = [
  { id: 0, label: 'الأحد' },
  { id: 1, label: 'الإثنين' },
  { id: 2, label: 'الثلاثاء' },
  { id: 3, label: 'الأربعاء' },
  { id: 4, label: 'الخميس' },
  { id: 5, label: 'الجمعة' },
  { id: 6, label: 'السبت' },
];

export const SystemSettingsView: React.FC<SystemSettingsViewProps> = ({
  settings,
  leaveTypes,
  holidays,
  departments,
  employees,
  balances,
  actor,
}) => {
  const { showToast } = useToast();
  const [tab, setTab] = useState<'policy' | 'types' | 'holidays' | 'departments'>('policy');

  // Policy form
  const [policy, setPolicy] = useState({
    organizationNameAr: settings.organizationNameAr,
    defaultAnnualEntitlement: settings.defaultAnnualEntitlement,
    activeYear: settings.activeYear,
    allowCarryOver: settings.allowCarryOver,
    maxCarryOverDays: settings.maxCarryOverDays,
    weekendDays: settings.weekendDays,
    includeWeekendsInAnnual: settings.includeWeekendsInAnnual,
    excludeOfficialHolidays: settings.excludeOfficialHolidays,
    allowOverlappingDepartmentLeaves: settings.allowOverlappingDepartmentLeaves,
    maxConcurrentDepartmentLeaves: settings.maxConcurrentDepartmentLeaves,
    notificationsEnabled: settings.notificationsEnabled,
    seeded: settings.seeded,
  });
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [rolloverYear, setRolloverYear] = useState(settings.activeYear + 1);
  const [rollingOver, setRollingOver] = useState(false);

  // Leave type form
  const [ltForm, setLtForm] = useState({
    nameAr: '',
    nameEn: '',
    code: '',
    deductsFromAnnual: false,
    requiresAttachment: false,
    maxDaysPerRequest: 5,
    isActive: true,
  });

  // Holiday form
  const [holForm, setHolForm] = useState({
    nameAr: '',
    startDate: `${settings.activeYear}-09-23`,
    endDate: `${settings.activeYear}-09-23`,
    excludeFromDeduction: true,
  });

  // Department form
  const [deptForm, setDeptForm] = useState({
    nameAr: '',
    nameEn: '',
    code: '',
    managerEmployeeId: '',
  });

  useEffect(() => {
    setPolicy({
      organizationNameAr: settings.organizationNameAr,
      defaultAnnualEntitlement: settings.defaultAnnualEntitlement,
      activeYear: settings.activeYear,
      allowCarryOver: settings.allowCarryOver,
      maxCarryOverDays: settings.maxCarryOverDays,
      weekendDays: settings.weekendDays,
      includeWeekendsInAnnual: settings.includeWeekendsInAnnual,
      excludeOfficialHolidays: settings.excludeOfficialHolidays,
      allowOverlappingDepartmentLeaves: settings.allowOverlappingDepartmentLeaves,
      maxConcurrentDepartmentLeaves: settings.maxConcurrentDepartmentLeaves,
      notificationsEnabled: settings.notificationsEnabled,
      seeded: settings.seeded,
    });
  }, [settings]);

  const toggleWeekendDay = (dayId: number) => {
    setPolicy((p) => {
      const exists = p.weekendDays.includes(dayId);
      const next = exists ? p.weekendDays.filter((d) => d !== dayId) : [...p.weekendDays, dayId].sort();
      return { ...p, weekendDays: next };
    });
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPolicy(true);
    try {
      await saveSystemSettings(policy, actor);
      showToast('تم حفظ إعدادات النظام وسياسة الإجازات بنجاح', 'success');
    } catch (err) {
      showToast('تعذر حفظ الإعدادات', 'error', parseFirestoreErrorMessage(err));
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleRolloverYear = async () => {
    setRollingOver(true);
    try {
      const prevBalances = balances.filter((b) => b.year === settings.activeYear);
      const res = await initializeNewYearBalances({
        employees,
        previousYearBalances: prevBalances,
        targetYear: rolloverYear,
        settings,
        actor,
      });
      showToast(
        `تم تجديد أرصدة السنة الميلادية ${rolloverYear}`,
        'success',
        `تم إنشاء ${res.createdCount} سجل رصيد سنوي جديد.`
      );
    } catch (err) {
      showToast('تعذر تجديد أرصدة السنة', 'error', parseFirestoreErrorMessage(err));
    } finally {
      setRollingOver(false);
    }
  };

  const handleAddLeaveType = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saveLeaveType(ltForm, null, actor);
      setLtForm({
        nameAr: '',
        nameEn: '',
        code: '',
        deductsFromAnnual: false,
        requiresAttachment: false,
        maxDaysPerRequest: 5,
        isActive: true,
      });
      showToast('تمت إضافة نوع الإجازة بنجاح', 'success');
    } catch (err) {
      showToast('تعذر إضافة نوع الإجازة', 'error', parseFirestoreErrorMessage(err));
    }
  };

  const handleToggleLeaveType = async (lt: LeaveType) => {
    try {
      await saveLeaveType({ ...lt, isActive: !lt.isActive }, lt.id, actor);
      showToast('تم تحديث حالة نوع الإجازة', 'success');
    } catch (err) {
      showToast('تعذر التحديث', 'error', parseFirestoreErrorMessage(err));
    }
  };

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const year = Number(holForm.startDate.slice(0, 4)) || settings.activeYear;
      await saveHoliday({ ...holForm, year }, null, actor);
      setHolForm({
        nameAr: '',
        startDate: `${settings.activeYear}-09-23`,
        endDate: `${settings.activeYear}-09-23`,
        excludeFromDeduction: true,
      });
      showToast('تمت إضافة العطلة الرسمية بنجاح', 'success');
    } catch (err) {
      showToast('تعذر إضافة العطلة', 'error', parseFirestoreErrorMessage(err));
    }
  };

  const handleAddDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saveDepartment({ ...deptForm, isActive: true }, null, actor);
      setDeptForm({ nameAr: '', nameEn: '', code: '', managerEmployeeId: '' });
      showToast('تمت إضافة القسم بنجاح', 'success');
    } catch (err) {
      showToast('تعذر إضافة القسم', 'error', parseFirestoreErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#001F5E] dark:text-white">
          إعدادات النظام واللوائح
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          ضبط الرصيد السنوي، وسياسة الترحيل، وأيام الراحة الأسبوعية، والعطلات الرسمية، وأنواع الإجازات، والأقسام.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 w-fit">
        {(
          [
            { id: 'policy', label: 'سياسة الإجازات والسنة', icon: CalendarSync },
            { id: 'types', label: 'أنواع الإجازات', icon: ListChecks },
            { id: 'holidays', label: 'العطلات الرسمية', icon: Calendar },
            { id: 'departments', label: 'الأقسام الإدارية', icon: Building2 },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium whitespace-nowrap ${
                tab === t.id
                  ? 'bg-white dark:bg-[#061129] text-[#001F5E] dark:text-white shadow-sm font-semibold'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Policy & Year Rollover */}
      {tab === 'policy' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSavePolicy}
            className="lg:col-span-8 bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1 sm:col-span-2">
                <label className="block text-xs font-semibold">اسم الجهة</label>
                <input
                  type="text"
                  required
                  value={policy.organizationNameAr}
                  onChange={(e) => setPolicy((p) => ({ ...p, organizationNameAr: e.target.value }))}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold">الرصيد السنوي الافتراضي (يوماً)</label>
                <input
                  type="number"
                  min={1}
                  max={120}
                  required
                  value={policy.defaultAnnualEntitlement}
                  onChange={(e) => setPolicy((p) => ({ ...p, defaultAnnualEntitlement: Number(e.target.value) }))}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm font-mono tabular-nums"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold">السنة الميلادية الفعالة</label>
                <input
                  type="number"
                  min={2020}
                  max={2100}
                  required
                  value={policy.activeYear}
                  onChange={(e) => setPolicy((p) => ({ ...p, activeYear: Number(e.target.value) }))}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm font-mono tabular-nums"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold">الحد الأقصى للترحيل السنوي (أيام)</label>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={policy.maxCarryOverDays}
                  onChange={(e) => setPolicy((p) => ({ ...p, maxCarryOverDays: Number(e.target.value) }))}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm font-mono tabular-nums"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold">حد التنبيه للإجازات المتزامنة بالقسم</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={policy.maxConcurrentDepartmentLeaves}
                  onChange={(e) => setPolicy((p) => ({ ...p, maxConcurrentDepartmentLeaves: Number(e.target.value) }))}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <p className="text-xs font-semibold">أيام الراحة الأسبوعية</p>
              <div className="flex flex-wrap gap-2">
                {WEEKDAY_NAMES.map((d) => {
                  const active = policy.weekendDays.includes(d.id);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => toggleWeekendDay(d.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        active
                          ? 'bg-[#001F5E] dark:bg-[#0070F3] text-white border-transparent'
                          : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={policy.includeWeekendsInAnnual}
                  onChange={(e) => setPolicy((p) => ({ ...p, includeWeekendsInAnnual: e.target.checked }))}
                  className="w-4 h-4 rounded text-[#0070F3]"
                />
                <span>احتساب الجمعة والسبت داخل فترة الإجازة السنوية (القاعدة الافتراضية المعتمدة)</span>
              </label>

              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={policy.excludeOfficialHolidays}
                  onChange={(e) => setPolicy((p) => ({ ...p, excludeOfficialHolidays: e.target.checked }))}
                  className="w-4 h-4 rounded text-[#0070F3]"
                />
                <span>استثناء أيام العطلات الرسمية المتداخلة من خصم الرصيد السنوي</span>
              </label>

              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={policy.allowCarryOver}
                  onChange={(e) => setPolicy((p) => ({ ...p, allowCarryOver: e.target.checked }))}
                  className="w-4 h-4 rounded text-[#0070F3]"
                />
                <span>السماح بترحيل الرصيد المتبقي عند تجديد السنة الميلادية</span>
              </label>

              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={policy.notificationsEnabled}
                  onChange={(e) => setPolicy((p) => ({ ...p, notificationsEnabled: e.target.checked }))}
                  className="w-4 h-4 rounded text-[#0070F3]"
                />
                <span>تفعيل إشعارات النظام الفورية للموظفين والمديرين</span>
              </label>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={savingPolicy}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#001F5E] dark:bg-[#0070F3] text-white text-xs font-semibold hover:opacity-95 disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                <span>{savingPolicy ? 'جاري الحفظ...' : 'حفظ الإعدادات المعتمدة'}</span>
              </button>
            </div>
          </form>

          {/* Year Renewal Panel */}
          <div className="lg:col-span-4 bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 h-fit">
            <h2 className="text-base font-bold text-[#001F5E] dark:text-white">
              تجديد الأرصدة لبداية سنة ميلادية
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              تتم عملية تجديد الأرصدة لبداية السنة الميلادية (1 يناير) بإجراء إداري معتمد وموثق في سجل التدقيق دون تجديد عشوائي تلقائي.
            </p>
            <div className="space-y-1">
              <label className="block text-xs font-semibold">السنة المستهدفة</label>
              <input
                type="number"
                min={2025}
                max={2050}
                value={rolloverYear}
                onChange={(e) => setRolloverYear(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm font-mono tabular-nums"
              />
            </div>
            <button
              type="button"
              disabled={rollingOver || employees.length === 0}
              onClick={handleRolloverYear}
              className="w-full py-2.5 px-4 rounded-lg bg-[#0070F3] text-white text-xs font-semibold hover:bg-[#005AD1] disabled:opacity-50"
            >
              {rollingOver ? 'جاري إنشاء الأرصدة...' : `إنشاء أرصدة عام ${rolloverYear} للموظفين النشطين`}
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: Leave Types */}
      {tab === 'types' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleAddLeaveType}
            className="lg:col-span-4 bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3.5 h-fit"
          >
            <h2 className="text-sm font-bold">إضافة نوع إجازة جديد</h2>
            <input
              type="text"
              required
              placeholder="الاسم بالعربية (مثال: إجازة أبوة)"
              value={ltForm.nameAr}
              onChange={(e) => setLtForm((f) => ({ ...f, nameAr: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-xs"
            />
            <input
              type="text"
              required
              placeholder="الاسم بالإنجليزية (Paternity Leave)"
              value={ltForm.nameEn}
              onChange={(e) => setLtForm((f) => ({ ...f, nameEn: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                placeholder="الرمز (PATERNITY)"
                value={ltForm.code}
                onChange={(e) => setLtForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-xs font-mono"
              />
              <input
                type="number"
                min={1}
                max={365}
                required
                value={ltForm.maxDaysPerRequest}
                onChange={(e) => setLtForm((f) => ({ ...f, maxDaysPerRequest: Number(e.target.value) }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-xs font-mono tabular-nums"
              />
            </div>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={ltForm.deductsFromAnnual}
                onChange={(e) => setLtForm((f) => ({ ...f, deductsFromAnnual: e.target.checked }))}
              />
              <span>تُخصم من الرصيد السنوي</span>
            </label>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={ltForm.requiresAttachment}
                onChange={(e) => setLtForm((f) => ({ ...f, requiresAttachment: e.target.checked }))}
              />
              <span>تتطلب إرفاق مستند رسمي</span>
            </label>
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-[#001F5E] dark:bg-[#0070F3] text-white text-xs font-semibold"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة النوع</span>
            </button>
          </form>

          <div className="lg:col-span-8 bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-[#061129] border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="px-4 py-3 font-medium">نوع الإجازة</th>
                  <th className="px-4 py-3 font-medium">الرمز</th>
                  <th className="px-4 py-3 font-medium">خصم من السنوي</th>
                  <th className="px-4 py-3 font-medium">الحد الأقصى</th>
                  <th className="px-4 py-3 font-medium">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {leaveTypes.map((lt) => (
                  <tr key={lt.id}>
                    <td className="px-4 py-3 font-semibold">{lt.nameAr}</td>
                    <td className="px-4 py-3 font-mono">{lt.code}</td>
                    <td className="px-4 py-3">{lt.deductsFromAnnual ? 'نعم' : 'لا'}</td>
                    <td className="px-4 py-3 font-mono tabular-nums">{lt.maxDaysPerRequest} يوم</td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleToggleLeaveType(lt)}
                        className={`text-xs font-semibold underline ${
                          lt.isActive ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400'
                        }`}
                      >
                        {lt.isActive ? 'مفعّل (إيقاف)' : 'موقوف (تفعيل)'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Holidays */}
      {tab === 'holidays' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleAddHoliday}
            className="lg:col-span-4 bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3.5 h-fit"
          >
            <h2 className="text-sm font-bold">إضافة عطلة رسمية</h2>
            <input
              type="text"
              required
              placeholder="اسم العطلة (مثال: اليوم الوطني)"
              value={holForm.nameAr}
              onChange={(e) => setHolForm((f) => ({ ...f, nameAr: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                required
                value={holForm.startDate}
                onChange={(e) => setHolForm((f) => ({ ...f, startDate: e.target.value, endDate: e.target.value > f.endDate ? e.target.value : f.endDate }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-xs font-mono"
              />
              <input
                type="date"
                required
                min={holForm.startDate}
                value={holForm.endDate}
                onChange={(e) => setHolForm((f) => ({ ...f, endDate: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-xs font-mono"
              />
            </div>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={holForm.excludeFromDeduction}
                onChange={(e) => setHolForm((f) => ({ ...f, excludeFromDeduction: e.target.checked }))}
              />
              <span>قابلة للاستثناء عند تفعيل سياسة استثناء العطلات</span>
            </label>
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-[#001F5E] dark:bg-[#0070F3] text-white text-xs font-semibold"
            >
              <Plus className="w-4 h-4" />
              <span>حفظ العطلة الرسمية</span>
            </button>
          </form>

          <div className="lg:col-span-8 bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-[#061129] border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="px-4 py-3 font-medium">العطلة الرسمية</th>
                  <th className="px-4 py-3 font-medium">تاريخ البداية</th>
                  <th className="px-4 py-3 font-medium">تاريخ النهاية</th>
                  <th className="px-4 py-3 font-medium">السنة</th>
                  <th className="px-4 py-3 font-medium">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {holidays.map((h) => (
                  <tr key={h.id}>
                    <td className="px-4 py-3 font-semibold">{h.nameAr}</td>
                    <td className="px-4 py-3 font-mono tabular-nums">{h.startDate}</td>
                    <td className="px-4 py-3 font-mono tabular-nums">{h.endDate}</td>
                    <td className="px-4 py-3 font-mono tabular-nums">{h.year}</td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => removeHoliday(h.id, h.nameAr, actor)}
                        className="text-rose-600 hover:text-rose-800 p-1"
                        title="حذف العطلة"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: Departments */}
      {tab === 'departments' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleAddDepartment}
            className="lg:col-span-4 bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3.5 h-fit"
          >
            <h2 className="text-sm font-bold">إضافة إدارة / قسم جديد</h2>
            <input
              type="text"
              required
              placeholder="اسم القسم بالعربية"
              value={deptForm.nameAr}
              onChange={(e) => setDeptForm((f) => ({ ...f, nameAr: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-xs"
            />
            <input
              type="text"
              required
              placeholder="Department English Name"
              value={deptForm.nameEn}
              onChange={(e) => setDeptForm((f) => ({ ...f, nameEn: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-xs"
            />
            <input
              type="text"
              required
              placeholder="الرمز (مثال: MAINT-02)"
              value={deptForm.code}
              onChange={(e) => setDeptForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-xs font-mono"
            />
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-[#001F5E] dark:bg-[#0070F3] text-white text-xs font-semibold"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة القسم</span>
            </button>
          </form>

          <div className="lg:col-span-8 bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-[#061129] border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="px-4 py-3 font-medium">اسم القسم</th>
                  <th className="px-4 py-3 font-medium">الاسم الإنجليزي</th>
                  <th className="px-4 py-3 font-medium">الرمز</th>
                  <th className="px-4 py-3 font-medium">عدد الموظفين</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {departments.map((d) => (
                  <tr key={d.id}>
                    <td className="px-4 py-3 font-semibold">{d.nameAr}</td>
                    <td className="px-4 py-3 text-slate-500">{d.nameEn}</td>
                    <td className="px-4 py-3 font-mono">{d.code}</td>
                    <td className="px-4 py-3 font-mono tabular-nums">
                      {employees.filter((e) => e.departmentId === d.id).length}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
