import React, { useMemo, useState } from 'react';
import {
  UserPlus,
  Upload,
  Download,
  Search,
  Pencil,
  Wallet,
  KeyRound,
  History,
  CheckCircle2,
  AlertCircle,
  X,
  Eye,
  EyeOff,
} from 'lucide-react';
import {
  Department,
  Employee,
  LeaveBalance,
  LeaveRequest,
  PasswordResetRequest,
  SystemSettings,
  UserRole,
} from '../types';
import {
  ActorMeta,
  adminFlagPasswordReset,
  createEmployee,
  dismissPasswordResetRequest,
  provisionEmployeeAuthAccount,
  resolvePasswordResetRequest,
  updateEmployeeBalance,
  updateEmployeeRecord,
} from '../services/firestoreService';
import {
  downloadEmployeeImportTemplate,
  ExcelImportRow,
  parseEmployeeExcelFile,
} from '../utils/exportUtils';
import { parseFirestoreErrorMessage } from '../lib/firebase';
import { useToast } from '../context/ToastContext';
import { ROLE_LABELS, StatusLabel } from './StatusText';
import { formatArabicDate } from '../utils/leaveCalculator';
import { DIRECT_MANAGER_ADMIN_ID, WORK_GROUPS } from '../data/seedData';

interface EmployeesManagementViewProps {
  employees: Employee[];
  departments: Department[];
  balances: LeaveBalance[];
  requests: LeaveRequest[];
  passwordResetRequests?: PasswordResetRequest[];
  settings: SystemSettings;
  actor: ActorMeta;
}

export const EmployeesManagementView: React.FC<EmployeesManagementViewProps> = ({
  employees,
  departments,
  balances,
  requests,
  passwordResetRequests = [],
  settings,
  actor,
}) => {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [resetPasswords, setResetPasswords] = useState<Record<string, string>>({});
  const [resolvingReqId, setResolvingReqId] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');

  // Add / Edit modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [formState, setFormState] = useState({
    employeeNumber: '',
    fullName: '',
    departmentId: departments[0]?.id || 'dept-operations-01',
    jobTitle: '',
    workGroup: '',
    managerId: '',
    role: 'employee' as UserRole,
    hireDate: '',
    phone: '',
    annualEntitlement: settings.defaultAnnualEntitlement,
    isActive: true,
  });
  const [saving, setSaving] = useState(false);

  // Balance modal
  const [balanceEmp, setBalanceEmp] = useState<Employee | null>(null);
  const [balForm, setBalForm] = useState({ annualEntitlement: 30, carriedOverDays: 0 });

  // History modal
  const [historyEmp, setHistoryEmp] = useState<Employee | null>(null);

  // Password preview & change modal
  const [passwordModalEmp, setPasswordModalEmp] = useState<Employee | null>(null);
  const [newPasswordInput, setNewPasswordInput] = useState('112233');
  const [showModalPassword, setShowModalPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [tempPasswordsByEmp, setTempPasswordsByEmp] = useState<Record<string, string>>({});

  // Excel import modal
  const [showImportModal, setShowImportModal] = useState(false);
  const [importRows, setImportRows] = useState<ExcelImportRow[]>([]);
  const [importing, setImporting] = useState(false);

  const filteredEmployees = useMemo(() => {
    return employees.filter((e) => {
      if (roleFilter === 'employee' && e.role !== 'employee') return false;
      if (roleFilter === 'manager' && e.role !== 'manager' && e.role !== 'admin') return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          e.fullName.toLowerCase().includes(q) ||
          e.employeeNumber.includes(q) ||
          e.jobTitle.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [employees, roleFilter, search]);

  const managerCandidates = useMemo(
    () => employees.filter((e) => e.isActive && (e.role === 'manager' || e.role === 'admin')),
    [employees]
  );

  const openAdd = () => {
    setEditingEmp(null);
    const defaultManager = employees.some((e) => e.id === DIRECT_MANAGER_ADMIN_ID)
      ? DIRECT_MANAGER_ADMIN_ID
      : '';
    setFormState({
      employeeNumber: '',
      fullName: '',
      departmentId: departments[0]?.id || 'dept-operations-01',
      jobTitle: '',
      workGroup: 'UDS',
      managerId: defaultManager,
      role: 'employee',
      hireDate: '',
      phone: '',
      annualEntitlement: settings.defaultAnnualEntitlement,
      isActive: true,
    });
    setShowAddModal(true);
  };

  const openEdit = (emp: Employee) => {
    setEditingEmp(emp);
    setFormState({
      employeeNumber: emp.employeeNumber,
      fullName: emp.fullName,
      departmentId: emp.departmentId,
      jobTitle: emp.jobTitle,
      workGroup: emp.workGroup || '',
      managerId: emp.managerId || '',
      role: emp.role,
      hireDate: emp.hireDate || '',
      phone: emp.phone || '',
      annualEntitlement: settings.defaultAnnualEntitlement,
      isActive: emp.isActive,
    });
    setShowAddModal(true);
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingEmp) {
        await updateEmployeeRecord(
          editingEmp,
          {
            fullName: formState.fullName,
            departmentId: formState.departmentId,
            jobTitle: formState.jobTitle,
            workGroup: formState.workGroup,
            managerId: formState.managerId,
            role: formState.role,
            hireDate: formState.hireDate,
            phone: formState.phone,
            isActive: formState.isActive,
          },
          settings.activeYear,
          actor
        );
        showToast('تم تحديث بيانات الموظف بنجاح', 'success');
      } else {
        const res = await createEmployee(
          {
            employeeNumber: formState.employeeNumber,
            fullName: formState.fullName,
            departmentId: formState.departmentId,
            jobTitle: formState.jobTitle,
            workGroup: formState.workGroup,
            managerId: formState.managerId,
            role: formState.role,
            hireDate: formState.hireDate,
            phone: formState.phone,
            annualEntitlement: Number(formState.annualEntitlement),
            activeYear: settings.activeYear,
          },
          actor
        );
        showToast(
          'تمت إضافة الموظف والرصيد السنوي بنجاح',
          'success',
          res.authResult.providerDisabled
            ? 'ملاحظة: فعّل مزود Email/Password في Firebase Console لتفعيل حساب الدخول.'
            : 'تم إنشاء حساب الدخول بكلمة مرور مؤقتة (1234).'
        );
      }
      setShowAddModal(false);
    } catch (err) {
      showToast('تعذر حفظ بيانات الموظف', 'error', parseFirestoreErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const openBalanceModal = (emp: Employee) => {
    const bal = balances.find((b) => b.employeeId === emp.id && b.year === settings.activeYear);
    setBalanceEmp(emp);
    setBalForm({
      annualEntitlement: bal?.annualEntitlement ?? settings.defaultAnnualEntitlement,
      carriedOverDays: bal?.carriedOverDays ?? 0,
    });
  };

  const handleSaveBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!balanceEmp) return;
    setSaving(true);
    try {
      await updateEmployeeBalance(
        balanceEmp,
        settings.activeYear,
        Number(balForm.annualEntitlement),
        Number(balForm.carriedOverDays),
        actor
      );
      showToast('تم تحديث الرصيد السنوي بنجاح', 'success', `${balanceEmp.fullName}`);
      setBalanceEmp(null);
    } catch (err) {
      showToast('تعذر تحديث الرصيد', 'error', parseFirestoreErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleResolveResetRequest = async (req: PasswordResetRequest) => {
    const emp = employees.find((e) => e.employeeNumber === req.employeeNumber);
    if (!emp) {
      showToast('لم يتم العثور على موظف بهذا الرقم الوظيفي', 'error', req.employeeNumber);
      return;
    }
    const newPwd = (resetPasswords[req.id] ?? '112233').trim();
    if (newPwd.length < 4) {
      showToast('كلمة المرور يجب أن تكون 4 أرقام على الأقل', 'error');
      return;
    }
    setResolvingReqId(req.id);
    try {
      const res = await resolvePasswordResetRequest({
        requestId: req.id,
        employee: emp,
        newPassword: newPwd,
        actor,
      });
      if (res.passwordUpdatedToDefault) {
        showToast(
          `تم تعيين كلمة المرور الجديدة (${newPwd}) بنجاح`,
          'success',
          `يمكن للموظف ${emp.fullName} الدخول الآن بكلمة المرور الجديدة.`
        );
      } else {
        showToast(
          'تمت معالجة الطلب وتفعيل التغيير الإلزامي',
          'info',
          `تنبيه: الضبط القسري لكلمة مرور مخصصة من الخادم يتطلب نشر Cloud Functions.`
        );
      }
    } catch (err) {
      showToast('تعذر تنفيذ الطلب', 'error', parseFirestoreErrorMessage(err));
    } finally {
      setResolvingReqId(null);
    }
  };

  const handleDismissResetRequest = async (reqId: string) => {
    try {
      await dismissPasswordResetRequest(reqId);
      showToast('تم إغلاق الطلب', 'info');
    } catch (err) {
      showToast('تعذر إغلاق الطلب', 'error', parseFirestoreErrorMessage(err));
    }
  };

  const handleQuickGroupChange = async (emp: Employee, newGroup: string) => {
    try {
      await updateEmployeeRecord(
        emp,
        {
          fullName: emp.fullName,
          departmentId: emp.departmentId,
          jobTitle: emp.jobTitle,
          workGroup: newGroup,
          managerId: emp.managerId,
          role: emp.role,
          hireDate: emp.hireDate,
          phone: emp.phone,
          isActive: emp.isActive,
        },
        settings.activeYear,
        actor
      );
      showToast(
        'تم تحديث المجموعة بنجاح',
        'success',
        `${emp.fullName} ← ${newGroup || 'بدون مجموعة'}`
      );
    } catch (err) {
      showToast('تعذر تحديث المجموعة', 'error', parseFirestoreErrorMessage(err));
    }
  };

  const openPasswordModal = (emp: Employee) => {
    setPasswordModalEmp(emp);
    setNewPasswordInput(tempPasswordsByEmp[emp.id] || '112233');
    setShowModalPassword(false);
  };

  const handleSaveEmployeePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordModalEmp) return;
    const cleaned = newPasswordInput.trim();
    if (cleaned.length < 4) {
      showToast('كلمة المرور يجب أن تكون 4 أرقام على الأقل', 'error');
      return;
    }
    setSavingPassword(true);
    try {
      const res = await adminFlagPasswordReset(passwordModalEmp, actor, cleaned);
      setTempPasswordsByEmp((prev) => ({ ...prev, [passwordModalEmp.id]: cleaned }));
      if (res.passwordUpdatedToDefault) {
        showToast(
          `تم تغيير كلمة المرور إلى (${cleaned}) بنجاح`,
          'success',
          `يمكن للموظف ${passwordModalEmp.fullName} الدخول الآن بكلمة المرور الجديدة.`
        );
      } else {
        showToast(
          'تم تفعيل إلزامية تغيير كلمة المرور',
          'info',
          `الموظف ${passwordModalEmp.fullName} لديه كلمة مرور مخصصة مسبقاً؛ التغيير القسري يتطلب نشر Cloud Functions.`
        );
      }
      setPasswordModalEmp(null);
    } catch (err) {
      showToast('تعذر الإجراء', 'error', parseFirestoreErrorMessage(err));
    } finally {
      setSavingPassword(false);
    }
  };

  const handleProvisionSingleAuth = async (emp: Employee) => {
    const res = await provisionEmployeeAuthAccount(emp);
    if (res.providerDisabled) {
      showToast('مزود Email/Password غير مفعّل في Firebase Console', 'error');
    } else if (res.success) {
      showToast('تم تفعيل حساب الدخول بنجاح', 'success', `الرقم الوظيفي: ${emp.employeeNumber}`);
    } else {
      showToast('تعذر التفعيل', 'error', res.error);
    }
  };

  const handleExcelSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const existingNums = new Set(employees.map((emp) => emp.employeeNumber));
      const rows = await parseEmployeeExcelFile(file, existingNums, settings.defaultAnnualEntitlement);
      setImportRows(rows);
    } catch (err) {
      showToast('تعذر قراءة ملف Excel', 'error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleConfirmImport = async () => {
    const validRows = importRows.filter((r) => r.errors.length === 0);
    if (validRows.length === 0) {
      showToast('لا توجد صفوف صالحة للاستيراد', 'error');
      return;
    }
    setImporting(true);
    let created = 0;
    try {
      for (const row of validRows) {
        await createEmployee(
          {
            employeeNumber: row.employeeNumber,
            fullName: row.fullName,
            departmentId: departments[0]?.id || 'dept-operations-01',
            jobTitle: row.jobTitle,
            managerId: '',
            role: row.role,
            hireDate: row.hireDate,
            annualEntitlement: row.annualEntitlement,
            activeYear: settings.activeYear,
          },
          actor
        );
        created++;
      }
      showToast(`تم استيراد ${created} موظفاً بنجاح`, 'success');
      setShowImportModal(false);
      setImportRows([]);
    } catch (err) {
      showToast('حدث خطأ أثناء الاستيراد', 'error', parseFirestoreErrorMessage(err));
    } finally {
      setImporting(false);
    }
  };

  const empHistoryRequests = useMemo(() => {
    if (!historyEmp) return [];
    return requests.filter((r) => r.employeeId === historyEmp.id);
  }, [requests, historyEmp]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#001F5E] dark:text-white">
            إدارة الموظفين والأرصدة
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            إضافة وتعديل الموظفين، تعيين المدير المباشر والأدوار، ضبط الأرصدة السنوية، والاستيراد من Excel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setImportRows([]);
              setShowImportModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0A1736] text-xs font-semibold text-[#001F5E] dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Upload className="w-4 h-4 text-[#0070F3]" />
            <span>استيراد من Excel</span>
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#001F5E] dark:bg-[#0070F3] text-white text-xs font-semibold hover:opacity-95 whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" />
            <span>إضافة موظف</span>
          </button>
        </div>
      </div>

      {/* Pending Forgot-Password Requests from Employees */}
      {passwordResetRequests.length > 0 && (
        <div className="bg-amber-50/80 dark:bg-amber-950/25 border border-amber-300 dark:border-amber-800/60 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 font-bold text-sm">
              <KeyRound className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>طلبات إعادة تعيين كلمة المرور الواردة ({passwordResetRequests.length})</span>
            </div>
          </div>
          <div className="space-y-2.5">
            {passwordResetRequests.map((req) => {
              const matchedEmp = employees.find((e) => e.employeeNumber === req.employeeNumber);
              const pwdVal = resetPasswords[req.id] ?? '112233';
              return (
                <div
                  key={req.id}
                  className="bg-white dark:bg-[#0A1736] border border-amber-200 dark:border-amber-800/40 rounded-lg p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div className="text-xs space-y-0.5">
                    <p className="font-bold text-[#001F5E] dark:text-white">
                      {matchedEmp ? matchedEmp.fullName : 'رقم وظيفي غير مسجل'}
                      <span className="mx-1.5 text-slate-400">·</span>
                      <span className="font-mono tabular-nums text-[#005BC5] dark:text-[#4DA6FF]">
                        {req.employeeNumber}
                      </span>
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">
                      أدخل كلمة المرور المؤقتة الجديدة ليتمكن الموظف من تسجيل الدخول بها:
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <input
                      type="text"
                      value={pwdVal}
                      onChange={(e) =>
                        setResetPasswords((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      placeholder="112233"
                      className="w-36 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-xs font-mono tabular-nums text-[#001F5E] dark:text-white"
                    />
                    <button
                      type="button"
                      disabled={resolvingReqId === req.id || !matchedEmp}
                      onClick={() => handleResolveResetRequest(req)}
                      className="px-3.5 py-1.5 rounded-lg bg-[#0070F3] hover:bg-[#005AD1] text-white text-xs font-semibold disabled:opacity-50"
                    >
                      {resolvingReqId === req.id ? 'جاري التعيين...' : 'تعيين كلمة المرور'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDismissResetRequest(req.id)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      تجاهل
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#061129]">
          {(
            [
              { id: 'all', label: `الكل (${employees.length})` },
              { id: 'employee', label: 'موظفون' },
              { id: 'manager', label: 'الرئيس المباشر' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setRoleFilter(t.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                roleFilter === t.id
                  ? 'bg-white dark:bg-[#0A1736] text-[#001F5E] dark:text-white shadow-sm font-semibold'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث بالاسم أو الرقم الوظيفي..."
            className="w-full pr-9 pl-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-xs text-[#001F5E] dark:text-white"
          />
        </div>
      </div>

      {/* Employees Table */}
      <div className="bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead>
              <tr className="bg-slate-50 dark:bg-[#061129] border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <th className="px-4 py-3 font-medium">الموظف</th>
                <th className="px-4 py-3 font-medium">الرقم الوظيفي</th>
                <th className="px-4 py-3 font-medium">المجموعة</th>
                <th className="px-4 py-3 font-medium">الدور</th>
                <th className="px-4 py-3 font-medium">المدير المباشر</th>
                <th className="px-4 py-3 font-medium">الرصيد ({settings.activeYear})</th>
                <th className="px-4 py-3 font-medium">حالة الحساب</th>
                <th className="px-4 py-3 font-medium">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredEmployees.map((emp) => {
                const bal = balances.find(
                  (b) => b.employeeId === emp.id && b.year === settings.activeYear
                );
                const manager = employees.find((m) => m.id === emp.managerId);
                return (
                  <tr key={emp.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <p className="text-xs font-semibold text-[#001F5E] dark:text-white whitespace-nowrap">
                        {emp.fullName}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {emp.jobTitle}
                        {emp.profileUpdateRequest && (
                          <span className="text-amber-600 dark:text-amber-400 mr-2">· طلب تعديل بيانات</span>
                        )}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-700 dark:text-slate-200">
                      {emp.employeeNumber}
                    </td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap">
                      {emp.role === 'employee' ? (
                        <select
                          aria-label={`مجموعة ${emp.fullName}`}
                          value={emp.workGroup || ''}
                          onChange={(e) => handleQuickGroupChange(emp, e.target.value)}
                          className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#061129] text-xs font-semibold text-[#001F5E] dark:text-slate-200"
                        >
                          <option value="">— بدون —</option>
                          {WORK_GROUPS.map((g) => (
                            <option key={g} value={g}>
                              {g}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-[#001F5E] dark:text-slate-200 whitespace-nowrap">
                      {ROLE_LABELS[emp.role]}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {manager ? manager.fullName : 'غير معيّن'}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-xs whitespace-nowrap">
                      {emp.role === 'employee' ? (
                        <>
                          <span className="font-bold text-emerald-700 dark:text-emerald-400">
                            {bal?.remainingDays ?? 0}
                          </span>
                          <span className="text-slate-400 mx-1">/</span>
                          <span className="text-slate-600 dark:text-slate-300">
                            {(bal?.annualEntitlement ?? 0) + (bal?.carriedOverDays ?? 0)}
                          </span>
                          <span className="text-[10px] text-slate-400 mr-1.5">
                            (مستخدم {bal?.usedDays ?? 0})
                          </span>
                        </>
                      ) : (
                        <span className="text-slate-400 font-sans">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap">
                      <div className={emp.isActive ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-rose-600 dark:text-rose-400 font-semibold'}>
                        {emp.isActive ? 'نشط' : 'موقوف'}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {emp.authUid ? 'حساب دخول مفعّل' : 'بانتظار تفعيل Auth'}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(emp)}
                          title="تعديل البيانات والدور والمدير"
                          className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {emp.role === 'employee' && (
                          <>
                            <button
                              type="button"
                              onClick={() => openBalanceModal(emp)}
                              title="تعديل الرصيد السنوي"
                              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-[#005BC5] dark:text-[#4DA6FF] hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Wallet className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setHistoryEmp(emp)}
                              title="سجل إجازات الموظف"
                              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <History className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        {emp.authUid ? (
                          <button
                            type="button"
                            onClick={() => openPasswordModal(emp)}
                            title="معاينة وتغيير كلمة المرور"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40 text-[11px] font-semibold"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            <span>كلمة المرور</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleProvisionSingleAuth(emp)}
                            title="تفعيل حساب الدخول في Firebase Auth"
                            className="px-2 py-1 rounded-md bg-[#0070F3] text-white text-[11px] font-semibold hover:opacity-95"
                          >
                            تفعيل Auth
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Password Preview & Change Modal */}
      {passwordModalEmp && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEmployeePassword}
            className="max-w-md w-full bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-[#001F5E] dark:text-white">
                  معاينة وتغيير كلمة المرور
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {passwordModalEmp.fullName} ({passwordModalEmp.employeeNumber})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPasswordModalEmp(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#061129] space-y-1.5 text-xs">
              <p className="font-semibold text-[#001F5E] dark:text-slate-200">
                حالة كلمة المرور الحالية:
              </p>
              {passwordModalEmp.mustChangePassword ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-600 dark:text-slate-300">
                    كلمة المرور المؤقتة:{' '}
                    <strong className="font-mono tabular-nums text-[#005BC5] dark:text-[#4DA6FF]">
                      {showModalPassword
                        ? tempPasswordsByEmp[passwordModalEmp.id] || '112233'
                        : '••••••'}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowModalPassword((v) => !v)}
                    className="inline-flex items-center gap-1 text-[#005BC5] dark:text-[#4DA6FF] font-semibold hover:underline"
                  >
                    {showModalPassword ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>إخفاء</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>معاينة</span>
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
                  قام الموظف بتعيين كلمة مرور شخصية خاصة به (مشفّرة لدى Firebase ولا يمكن كشفها
                  أمنياً). يمكنك تعيين كلمة مرور مؤقتة جديدة له أدناه.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-[#001F5E] dark:text-slate-200">
                  تعيين كلمة مرور جديدة (4 أرقام على الأقل)
                </label>
                <button
                  type="button"
                  onClick={() => setNewPasswordInput('112233')}
                  className="text-[11px] font-semibold text-[#005BC5] dark:text-[#4DA6FF] hover:underline"
                >
                  تعبئة 112233
                </button>
              </div>
              <input
                type="text"
                required
                minLength={4}
                value={newPasswordInput}
                onChange={(e) => setNewPasswordInput(e.target.value)}
                placeholder="112233"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm font-mono tabular-nums text-[#001F5E] dark:text-white"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPasswordModalEmp(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingPassword}
                className="px-4 py-2 rounded-lg bg-[#0070F3] text-white text-xs font-semibold hover:opacity-95 disabled:opacity-60"
              >
                {savingPassword ? 'جاري الحفظ...' : 'حفظ وتعيين كلمة المرور'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Employee Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveEmployee}
            className="max-w-lg w-full bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 my-8"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-base font-bold text-[#001F5E] dark:text-white">
                {editingEmp ? `تعديل بيانات: ${editingEmp.fullName}` : 'إضافة موظف جديد'}
              </h3>
              <button type="button" onClick={() => setShowAddModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[#001F5E] dark:text-slate-200">
                  الرقم الوظيفي
                </label>
                <input
                  type="text"
                  required
                  disabled={Boolean(editingEmp)}
                  value={formState.employeeNumber}
                  onChange={(e) => setFormState((s) => ({ ...s, employeeNumber: e.target.value.replace(/\D/g, '').slice(0, 20) }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm font-mono tabular-nums disabled:opacity-60"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[#001F5E] dark:text-slate-200">
                  الاسم الكامل
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={formState.fullName}
                  onChange={(e) => setFormState((s) => ({ ...s, fullName: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[#001F5E] dark:text-slate-200">
                  المسمى الوظيفي
                </label>
                <input
                  type="text"
                  required
                  value={formState.jobTitle}
                  onChange={(e) => setFormState((s) => ({ ...s, jobTitle: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[#001F5E] dark:text-slate-200">
                  القسم
                </label>
                <select
                  value={formState.departmentId}
                  onChange={(e) => setFormState((s) => ({ ...s, departmentId: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm"
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.nameAr}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[#001F5E] dark:text-slate-200">
                  المجموعة (منع تعارض الإجازات)
                </label>
                <select
                  value={formState.workGroup}
                  onChange={(e) => setFormState((s) => ({ ...s, workGroup: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm"
                >
                  <option value="">— بدون مجموعة —</option>
                  {WORK_GROUPS.map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[#001F5E] dark:text-slate-200">
                  الدور والصلاحية
                </label>
                <select
                  value={formState.role}
                  onChange={(e) => setFormState((s) => ({ ...s, role: e.target.value as UserRole }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm"
                >
                  <option value="employee">موظف (Employee)</option>
                  <option value="manager">المدير المباشر (Manager)</option>
                  <option value="admin">الرئيس المباشر (صلاحية كاملة)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[#001F5E] dark:text-slate-200">
                  الرئيس المباشر
                </label>
                <select
                  value={formState.managerId}
                  onChange={(e) => setFormState((s) => ({ ...s, managerId: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm"
                >
                  <option value="">— غير محدد —</option>
                  {managerCandidates
                    .filter((m) => m.id !== editingEmp?.id)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.fullName} ({ROLE_LABELS[m.role]})
                      </option>
                    ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[#001F5E] dark:text-slate-200">
                  تاريخ المباشرة (اختياري)
                </label>
                <input
                  type="date"
                  value={formState.hireDate}
                  onChange={(e) => setFormState((s) => ({ ...s, hireDate: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm font-mono tabular-nums"
                />
              </div>

              {!editingEmp ? (
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#001F5E] dark:text-slate-200">
                    الرصيد السنوي ({settings.activeYear})
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    required
                    value={formState.annualEntitlement}
                    onChange={(e) => setFormState((s) => ({ ...s, annualEntitlement: Number(e.target.value) }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm font-mono tabular-nums"
                  />
                </div>
              ) : (
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formState.isActive}
                      onChange={(e) => setFormState((s) => ({ ...s, isActive: e.target.checked }))}
                      className="w-4 h-4 rounded text-[#0070F3]"
                    />
                    <span>الحساب الوظيفي نشط</span>
                  </label>
                </div>
              )}
            </div>

            {editingEmp?.profileUpdateRequest && (
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
                <p className="font-semibold">طلب تعديل مقدم من الموظف:</p>
                <p className="mt-0.5">{editingEmp.profileUpdateRequest}</p>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-[#001F5E] dark:bg-[#0070F3] text-white text-xs font-semibold disabled:opacity-60"
              >
                {saving ? 'جاري الحفظ...' : editingEmp ? 'حفظ التعديلات' : 'إضافة الموظف'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Adjust Balance Modal */}
      {balanceEmp && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveBalance}
            className="max-w-sm w-full bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-[#001F5E] dark:text-white">
              تعديل الرصيد السنوي ({settings.activeYear})
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {balanceEmp.fullName} · <span className="font-mono tabular-nums">{balanceEmp.employeeNumber}</span>
            </p>
            <div className="space-y-3">
              <div className="space-y-1">
                <label className="block text-xs font-semibold">الرصيد السنوي الأساسي (أيام)</label>
                <input
                  type="number"
                  min={0}
                  max={120}
                  required
                  value={balForm.annualEntitlement}
                  onChange={(e) => setBalForm((f) => ({ ...f, annualEntitlement: Number(e.target.value) }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm font-mono tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold">أيام مرحّلة من العام السابق</label>
                <input
                  type="number"
                  min={0}
                  max={120}
                  required
                  value={balForm.carriedOverDays}
                  onChange={(e) => setBalForm((f) => ({ ...f, carriedOverDays: Number(e.target.value) }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm font-mono tabular-nums"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBalanceEmp(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-[#001F5E] dark:bg-[#0070F3] text-white text-xs font-semibold"
              >
                {saving ? 'جاري التحديث...' : 'حفظ الرصيد'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Employee Leave History Modal */}
      {historyEmp && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="max-w-2xl w-full bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-[#001F5E] dark:text-white">
                  سجل إجازات الموظف: {historyEmp.fullName}
                </h3>
                <p className="text-xs font-mono tabular-nums text-slate-500">
                  {historyEmp.employeeNumber}
                </p>
              </div>
              <button type="button" onClick={() => setHistoryEmp(null)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              {empHistoryRequests.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500">لا توجد إجازات مسجلة لهذا الموظف.</p>
              ) : (
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 font-medium">رقم الطلب</th>
                      <th className="py-2 font-medium">النوع</th>
                      <th className="py-2 font-medium">الفترة</th>
                      <th className="py-2 font-medium">الأيام</th>
                      <th className="py-2 font-medium">الحالة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {empHistoryRequests.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2.5 font-mono tabular-nums font-semibold">{r.requestNumber}</td>
                        <td className="py-2.5">{r.leaveTypeName}</td>
                        <td className="py-2.5">{formatArabicDate(r.startDate)} — {formatArabicDate(r.endDate)}</td>
                        <td className="py-2.5 font-mono tabular-nums">{r.totalCalendarDays}</td>
                        <td className="py-2.5"><StatusLabel status={r.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Excel Bulk Import Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="max-w-3xl w-full bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-[#001F5E] dark:text-white">
                  استيراد الموظفين من ملف Excel
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  معاينة والتحقق التلقائي من تكرار الأرقام الوظيفية والحقول الناقصة قبل الحفظ.
                </p>
              </div>
              <button type="button" onClick={() => setShowImportModal(false)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#001F5E] dark:bg-[#0070F3] text-white text-xs font-semibold cursor-pointer hover:opacity-95">
                <Upload className="w-4 h-4" />
                <span>اختيار ملف Excel (.xlsx / .csv)</span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={handleExcelSelect}
                />
              </label>
              <button
                type="button"
                onClick={downloadEmployeeImportTemplate}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-[#001F5E] dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Download className="w-4 h-4 text-[#0070F3]" />
                <span>تحميل نموذج Excel الجاهز</span>
              </button>
            </div>

            {importRows.length > 0 && (
              <div className="flex-1 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-[#061129] border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="px-3 py-2 font-medium">الصف</th>
                      <th className="px-3 py-2 font-medium">الرقم الوظيفي</th>
                      <th className="px-3 py-2 font-medium">الاسم الكامل</th>
                      <th className="px-3 py-2 font-medium">المسمى</th>
                      <th className="px-3 py-2 font-medium">الرصيد</th>
                      <th className="px-3 py-2 font-medium">التحقق</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {importRows.map((row) => (
                      <tr key={row.rowIndex} className={row.errors.length > 0 ? 'bg-rose-50/60 dark:bg-rose-950/20' : ''}>
                        <td className="px-3 py-2 font-mono tabular-nums">{row.rowIndex}</td>
                        <td className="px-3 py-2 font-mono tabular-nums">{row.employeeNumber || '—'}</td>
                        <td className="px-3 py-2 font-semibold">{row.fullName || '—'}</td>
                        <td className="px-3 py-2">{row.jobTitle}</td>
                        <td className="px-3 py-2 font-mono tabular-nums">{row.annualEntitlement}</td>
                        <td className="px-3 py-2">
                          {row.errors.length === 0 ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              جاهز
                            </span>
                          ) : (
                            <span className="inline-flex items-start gap-1 text-rose-700 dark:text-rose-400">
                              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                              <span>{row.errors.join(' · ')}</span>
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="text-xs text-slate-600 dark:text-slate-300">
                صالح للاستيراد:{' '}
                <strong className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  {importRows.filter((r) => r.errors.length === 0).length}
                </strong>{' '}
                · مرفوض بسبب أخطاء أو تكرار:{' '}
                <strong className="font-mono tabular-nums text-rose-600 dark:text-rose-400">
                  {importRows.filter((r) => r.errors.length > 0).length}
                </strong>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                >
                  إغلاق
                </button>
                <button
                  type="button"
                  disabled={importing || importRows.filter((r) => r.errors.length === 0).length === 0}
                  onClick={handleConfirmImport}
                  className="px-4 py-2 rounded-lg bg-[#0070F3] text-white text-xs font-semibold disabled:opacity-50"
                >
                  {importing ? 'جاري الاستيراد...' : 'تأكيد استيراد الصفوف الصالحة'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
