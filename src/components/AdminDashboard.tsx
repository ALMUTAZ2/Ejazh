import React, { useMemo, useState } from 'react';
import {
  Database,
  KeyRound,
  Users,
  BarChart3,
  Settings,
  ShieldAlert,
  ExternalLink,
  CheckCircle2,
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
  Legend,
} from 'recharts';
import {
  AppSection,
  Department,
  Employee,
  LeaveBalance,
  LeaveRequest,
  SystemSettings,
} from '../types';
import {
  ActorMeta,
  provisionAllMissingAuthAccounts,
  seedInitialDatabase,
} from '../services/firestoreService';
import { firebaseConfig, parseFirestoreErrorMessage } from '../lib/firebase';
import {
  DEFAULT_DEPARTMENT_ID,
  DIRECT_MANAGER_ADMIN,
  DIRECT_MANAGER_ADMIN_ID,
  INITIAL_DEPARTMENTS,
  INITIAL_NINE_EMPLOYEES,
} from '../data/seedData';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

interface AdminDashboardProps {
  employees: Employee[];
  departments: Department[];
  balances: LeaveBalance[];
  requests: LeaveRequest[];
  settings: SystemSettings;
  actor: ActorMeta;
  onNavigate: (section: AppSection) => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  employees,
  departments,
  balances,
  requests,
  settings,
  actor,
  onNavigate,
}) => {
  const { refreshEmployeeProfile } = useAuth();
  const { showToast } = useToast();
  const [seeding, setSeeding] = useState(false);
  const [provisioning, setProvisioning] = useState(false);
  const [providerDisabledNotice, setProviderDisabledNotice] = useState(false);

  const directManagerAdmin = useMemo(
    () =>
      employees.find(
        (e) =>
          e.id === DIRECT_MANAGER_ADMIN_ID ||
          e.employeeNumber === DIRECT_MANAGER_ADMIN.employeeNumber
      ),
    [employees]
  );

  const needsManagerSync = useMemo(() => {
    if (!directManagerAdmin) return true;
    if (directManagerAdmin.jobTitle !== DIRECT_MANAGER_ADMIN.jobTitle) return true;
    const defaultDept = departments.find((d) => d.id === DEFAULT_DEPARTMENT_ID);
    if (!defaultDept || defaultDept.nameAr !== INITIAL_DEPARTMENTS[0].nameAr) return true;
    return INITIAL_NINE_EMPLOYEES.some((spec) => {
      const found = employees.find(
        (e) => e.id === spec.id || e.employeeNumber === spec.employeeNumber
      );
      return !found || found.managerId !== DIRECT_MANAGER_ADMIN_ID || found.departmentId !== DEFAULT_DEPARTMENT_ID;
    });
  }, [directManagerAdmin, departments, employees]);

  const staffEmployees = useMemo(
    () => employees.filter((e) => e.role === 'employee'),
    [employees]
  );

  const staffIds = useMemo(
    () => new Set(staffEmployees.map((e) => e.id)),
    [staffEmployees]
  );

  const activeYearBalances = useMemo(
    () => balances.filter((b) => b.year === settings.activeYear && staffIds.has(b.employeeId)),
    [balances, settings.activeYear, staffIds]
  );

  const stats = useMemo(() => {
    const totalEmployees = staffEmployees.length;
    const activeAccounts = staffEmployees.filter((e) => e.isActive).length;
    const suspendedAccounts = totalEmployees - activeAccounts;
    const totalEntitlement = activeYearBalances.reduce(
      (sum, b) => sum + b.annualEntitlement + b.carriedOverDays,
      0
    );
    const totalUsed = activeYearBalances.reduce((sum, b) => sum + b.usedDays, 0);
    const totalRemaining = activeYearBalances.reduce((sum, b) => sum + b.remainingDays, 0);
    const pendingReqs = requests.filter((r) => r.status === 'pending').length;
    const approvedReqs = requests.filter((r) => r.status === 'approved').length;
    const rejectedReqs = requests.filter((r) => r.status === 'rejected').length;
    const missingAuthCount = staffEmployees.filter((e) => !e.authUid).length;

    return {
      totalEmployees,
      activeAccounts,
      suspendedAccounts,
      totalEntitlement,
      totalUsed,
      totalRemaining,
      pendingReqs,
      approvedReqs,
      rejectedReqs,
      missingAuthCount,
    };
  }, [staffEmployees, activeYearBalances, requests]);

  const balanceChartData = useMemo(() => {
    return staffEmployees.slice(0, 12).map((emp) => {
      const bal = activeYearBalances.find((b) => b.employeeId === emp.id);
      return {
        name: emp.fullName.split(' ').slice(0, 2).join(' '),
        used: bal?.usedDays ?? 0,
        remaining: bal?.remainingDays ?? 0,
      };
    });
  }, [staffEmployees, activeYearBalances]);

  const handleSeedDatabase = async () => {
    setSeeding(true);
    setProviderDisabledNotice(false);
    try {
      const report = await seedInitialDatabase(actor);
      await refreshEmployeeProfile();
      if (report.authProviderDisabled) {
        setProviderDisabledNotice(true);
        showToast(
          'تمت تهيئة وتحديث بيانات المدير المباشر والموظفين التسعة بنجاح',
          'info',
          'يرجى تفعيل مزود Email/Password في Firebase Console لتنشيط الدخول بالرقم الوظيفي.'
        );
      } else {
        showToast(
          'تمت تهيئة وتحديث قاعدة البيانات بنجاح',
          'success',
          `تم اعتماد المعتز ابوطالب (100889) رئيس قسم استلام الاصول كرئيس مباشر وربط الموظفين التسعة في قسم استلام الاصول (حسابات مفعّلة جديدة: ${report.authProvisioned}).`
        );
      }
    } catch (err) {
      showToast('تعذر تهيئة قاعدة البيانات', 'error', parseFirestoreErrorMessage(err));
    } finally {
      setSeeding(false);
    }
  };

  const handleProvisionAuth = async () => {
    setProvisioning(true);
    setProviderDisabledNotice(false);
    try {
      const res = await provisionAllMissingAuthAccounts(employees, actor);
      if (res.providerDisabled) {
        setProviderDisabledNotice(true);
        showToast(
          'مزود Email/Password غير مفعّل في Firebase Console',
          'error',
          'قم بتفعيله من رابط الإعدادات ثم أعد الضغط على زر التفعيل.'
        );
      } else {
        showToast(
          'اكتملت عملية تفعيل حسابات الدخول',
          'success',
          `تم تفعيل ${res.provisioned} حساباً في Firebase Authentication.`
        );
      }
    } catch (err) {
      showToast('تعذر تفعيل الحسابات', 'error', parseFirestoreErrorMessage(err));
    } finally {
      setProvisioning(false);
    }
  };

  const consoleAuthUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden bg-gradient-to-l from-[#001542] via-[#001F5E] to-[#00338D] text-white rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-[#162C5E]">
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none opacity-35"
          style={{
            backgroundImage:
              'radial-gradient(circle at 14% 25%, rgba(0,184,169,0.4) 0%, transparent 45%), radial-gradient(circle at 86% 80%, rgba(0,112,243,0.45) 0%, transparent 50%)',
          }}
        />
        <div className="relative z-10">
          <p className="text-xs font-medium text-[#7EC4FF]">
            السعودية للطاقة · إدارة النظام والموارد البشرية
          </p>
          <h1 className="text-xl sm:text-2xl font-bold text-white mt-0.5">
            لوحة الرئيس المباشر — رئيس قسم استلام الاصول
          </h1>
          <p className="text-xs text-slate-200/90 mt-1">
            نظرة شاملة على موظفي القسم، والأرصدة السنوية، وسير الموافقات، وإعدادات المنصة.
          </p>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('employees')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0070F3] hover:bg-[#005AD1] text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Users className="w-4 h-4" />
            <span>إدارة الموظفين</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/20 bg-white/10 text-xs font-semibold text-white hover:bg-white/15 transition-colors whitespace-nowrap"
          >
            <Settings className="w-4 h-4 text-[#5EEAD4]" />
            <span>الإعدادات واللوائح</span>
          </button>
        </div>
      </div>

      {/* Initial Seed / Manager Sync Banner */}
      {(employees.length === 0 || needsManagerSync) && (
        <div className="bg-white dark:bg-[#0A1736] border border-[#0070F3]/40 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-[#005BC5] dark:text-[#4DA6FF] font-bold text-sm">
              <Database className="w-5 h-5" />
              <span>
                {employees.length === 0
                  ? 'تهيئة قاعدة البيانات الأولية (المعتز ابوطالب 100889 + الموظفون التسعة)'
                  : 'تحديث الهيكل الإداري: اعتماد المعتز ابوطالب (100889) رئيس قسم استلام الاصول'}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
              {employees.length === 0
                ? 'قاعدة بيانات Firestore متصلة وجاهزة. اضغط الزر لإضافة الرئيس المباشر (المعتز ابوطالب — 100889، رئيس قسم استلام الاصول) وجميع الموظفين التسعة في قسم استلام الاصول مع رصيد 30 يوماً لعام 2026، وأنواع الإجازات، والعطلات الرسمية.'
                : 'اضغط الزر لتحديث قاعدة البيانات دون التأثير على الأرصدة أو الطلبات القائمة: سيتم اعتماد المعتز ابوطالب (100889) رئيس قسم استلام الاصول كرئيس مباشر، وإضافة وربط الموظفين التسعة في قسم استلام الاصول تحت إدارته المباشرة.'}
            </p>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={handleSeedDatabase}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#0070F3] text-white text-sm font-semibold hover:bg-[#005AD1] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Database className="w-4 h-4" />
            <span>
              {seeding
                ? 'جاري التنفيذ في Firebase...'
                : employees.length === 0
                ? 'تهيئة قاعدة البيانات الآن'
                : 'اعتماد المدير وربط الموظفين الآن'}
            </span>
          </button>
        </div>
      )}

      {/* Firebase Auth Email/Password Provisioning Banner */}
      {employees.length > 0 && stats.missingAuthCount > 0 && (
        <div className="bg-white dark:bg-[#0A1736] border border-amber-300 dark:border-amber-800/70 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-bold text-[#001F5E] dark:text-white flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-amber-600" />
              <span>
                يوجد <span className="font-mono tabular-nums">{stats.missingAuthCount}</span> موظف
                بانتظار تفعيل حساب الدخول بالرقم الوظيفي (Firebase Authentication)
              </span>
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              تأكد من تفعيل مزود <strong>Email/Password</strong> في Firebase Console ثم اضغط زر
              التفعيل لإنشاء حسابات الدخول بكلمة المرور المؤقتة (<span className="font-mono">1234</span>) مع إجبار التغيير عند أول دخول.
            </p>
            {providerDisabledNotice && (
              <a
                href={consoleAuthUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#005BC5] dark:text-[#4DA6FF] underline pt-1"
              >
                <span>فتح Firebase Console لتفعيل Email/Password</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
          <button
            type="button"
            disabled={provisioning}
            onClick={handleProvisionAuth}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#001F5E] dark:bg-[#0070F3] text-white text-xs font-semibold hover:opacity-95 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <KeyRound className="w-4 h-4" />
            <span>{provisioning ? 'جاري التفعيل...' : 'تفعيل حسابات الدخول الآن'}</span>
          </button>
        </div>
      )}

      {/* 9 Admin KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">إجمالي الموظفين</p>
            <p className="text-3xl font-bold font-mono tabular-nums text-[#001F5E] dark:text-white mt-1.5">
              {stats.totalEmployees}
            </p>
          </div>
          <div className="text-left text-xs space-y-1">
            <p className="text-emerald-700 dark:text-emerald-400 font-semibold font-mono tabular-nums">
              نشط: {stats.activeAccounts}
            </p>
            <p className="text-rose-600 dark:text-rose-400 font-mono tabular-nums">
              موقوف: {stats.suspendedAccounts}
            </p>
          </div>
        </div>

        <div className="bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">إجمالي أرصدة القسم ({settings.activeYear})</p>
            <p className="text-3xl font-bold font-mono tabular-nums text-[#001F5E] dark:text-white mt-1.5">
              {stats.totalEntitlement}
            </p>
          </div>
          <div className="text-left text-xs space-y-1">
            <p className="text-[#005BC5] dark:text-[#4DA6FF] font-semibold font-mono tabular-nums">
              مستخدم: {stats.totalUsed}
            </p>
            <p className="text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
              متبقي: {stats.totalRemaining}
            </p>
          </div>
        </div>

        <div className="bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">إجمالي طلبات الإجازات</p>
            <p className="text-3xl font-bold font-mono tabular-nums text-[#001F5E] dark:text-white mt-1.5">
              {requests.length}
            </p>
          </div>
          <div className="text-left text-xs space-y-0.5 font-mono tabular-nums">
            <p className="text-amber-600 dark:text-amber-400">معلقة: {stats.pendingReqs}</p>
            <p className="text-emerald-700 dark:text-emerald-400">معتمدة: {stats.approvedReqs}</p>
            <p className="text-rose-600 dark:text-rose-400">مرفوضة: {stats.rejectedReqs}</p>
          </div>
        </div>
      </div>

      {/* Balances Bar Chart + Quick Modules */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-base font-bold text-[#001F5E] dark:text-white">
              مقارنة الأرصدة المستخدمة والمتبقية لموظفي القسم
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              عرض مباشر للأرصدة السنوية لعام <span className="font-mono tabular-nums">{settings.activeYear}</span>
            </p>
          </div>

          {balanceChartData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-slate-400">
              ستظهر الرسوم البيانية فور تهيئة بيانات الموظفين.
            </div>
          ) : (
            <div className="h-72 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={balanceChartData} margin={{ top: 8, right: 8, left: -12, bottom: 12 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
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
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="remaining" name="الرصيد المتبقي" fill="#0070F3" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="used" name="الأيام المستخدمة" fill="#00B8A9" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Admin Governance Checklist */}
        <div className="lg:col-span-4 bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-bold text-[#001F5E] dark:text-white">
            حوكمة المنصة والوصول السريع
          </h2>
          <div className="space-y-3 text-xs">
            <div className="flex items-start gap-2.5">
              {directManagerAdmin || employees.some((e) => e.role === 'manager') ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              )}
              <div>
                <p className="font-semibold text-[#001F5E] dark:text-white">الرئيس المباشر (رئيس قسم استلام الاصول)</p>
                <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                  {directManagerAdmin
                    ? `${directManagerAdmin.fullName} (الرقم الوظيفي ${directManagerAdmin.employeeNumber}) — يتولى إدارة النظام واعتماد طلبات القسم.`
                    : employees.some((e) => e.role === 'manager')
                    ? 'تم تعيين مدير مباشر لمتابعة واعتماد طلبات القسم.'
                    : 'لم يتم تفعيل حساب المدير المباشر بعد — اضغط زر التهيئة/التحديث أعلاه.'}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[#001F5E] dark:text-white">السياسة السنوية الفعالة</p>
                <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                  الرصيد الافتراضي <span className="font-mono tabular-nums">{settings.defaultAnnualEntitlement}</span> يوماً ·
                  السنة <span className="font-mono tabular-nums">{settings.activeYear}</span> ·
                  الترحيل {settings.allowCarryOver ? `مفعّل (بحد ${settings.maxCarryOverDays} يوم)` : 'معطّل'}
                </p>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-[#001F5E] dark:text-white"
            >
              <span className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#0070F3]" />
                استخراج تقارير Excel و PDF
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('audit-logs')}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-[#001F5E] dark:text-white"
            >
              <span className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#0070F3]" />
                مراجعة سجل التدقيق الكامل
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
