import React, { useState } from 'react';
import { Lock, User, Save, Eye, EyeOff, AlertCircle } from 'lucide-react';
import { Department, Employee } from '../types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ActorMeta, updateOwnProfile } from '../services/firestoreService';
import { parseFirestoreErrorMessage } from '../lib/firebase';
import { ROLE_LABELS } from './StatusText';

interface ProfileViewProps {
  employee: Employee | null;
  allEmployees: Employee[];
  departments: Department[];
  actor: ActorMeta;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  employee,
  allEmployees,
  departments,
  actor,
}) => {
  const { firebaseUser, changeOwnPassword, isBootstrappedAdmin, refreshEmployeeProfile } = useAuth();
  const { showToast } = useToast();

  const [phone, setPhone] = useState(employee?.phone ?? '');
  const [profileUpdateRequest, setProfileUpdateRequest] = useState(employee?.profileUpdateRequest ?? '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdError, setPwdError] = useState('');

  const deptName = departments.find((d) => d.id === employee?.departmentId)?.nameAr ?? '—';
  const managerName = allEmployees.find((e) => e.id === employee?.managerId)?.fullName ?? 'غير محدد';

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employee) return;
    setSavingProfile(true);
    try {
      await updateOwnProfile(employee, phone, profileUpdateRequest, actor);
      await refreshEmployeeProfile();
      showToast('تم حفظ بيانات التواصل وطلب التعديل بنجاح', 'success');
    } catch (err) {
      showToast('تعذر حفظ البيانات', 'error', parseFirestoreErrorMessage(err));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError('');
    if (newPwd !== confirmPwd) {
      setPwdError('تأكيد كلمة المرور غير مطابق.');
      return;
    }
    setSavingPwd(true);
    try {
      await changeOwnPassword(currentPwd, newPwd);
      setCurrentPwd('');
      setNewPwd('');
      setConfirmPwd('');
      showToast('تم تغيير كلمة المرور بنجاح', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر تغيير كلمة المرور.';
      setPwdError(
        msg.includes('invalid-credential') || msg.includes('wrong-password')
          ? 'كلمة المرور الحالية غير صحيحة.'
          : msg
      );
    } finally {
      setSavingPwd(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#001F5E] dark:text-white">ملفي الوظيفي وكلمة المرور</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          استعراض بياناتك الوظيفية المعتمدة، وطلب تعديل البيانات الشخصية، وإدارة كلمة المرور.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Profile Card */}
        <div className="lg:col-span-7 bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex items-center gap-2.5 border-b border-slate-100 dark:border-slate-800 pb-4">
            <User className="w-5 h-5 text-[#0070F3]" />
            <h2 className="text-base font-bold text-[#001F5E] dark:text-white">البيانات الوظيفية</h2>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">الاسم الكامل</dt>
              <dd className="font-semibold text-[#001F5E] dark:text-white mt-0.5">
                {employee?.fullName || firebaseUser?.displayName || firebaseUser?.email}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">الرقم الوظيفي</dt>
              <dd className="font-mono tabular-nums font-semibold text-[#001F5E] dark:text-white mt-0.5">
                {employee?.employeeNumber || 'حساب إداري موحد'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">القسم</dt>
              <dd className="font-medium text-slate-700 dark:text-slate-200 mt-0.5">{deptName}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">المسمى الوظيفي</dt>
              <dd className="font-medium text-slate-700 dark:text-slate-200 mt-0.5">
                {employee?.jobTitle || (isBootstrappedAdmin ? 'رئيس قسم استلام الاصول' : '—')}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">المدير المباشر</dt>
              <dd className="font-medium text-slate-700 dark:text-slate-200 mt-0.5">{managerName}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">الصلاحية المعتمدة</dt>
              <dd className="font-semibold text-[#005BC5] dark:text-[#4DA6FF] mt-0.5">
                {employee ? ROLE_LABELS[employee.role] : 'الرئيس المباشر'}
              </dd>
            </div>
          </dl>

          {employee && (
            <form onSubmit={handleSaveProfile} className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#001F5E] dark:text-slate-200">
                  رقم الجوال للتواصل
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.slice(0, 30))}
                  placeholder="05XXXXXXXX"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm font-mono tabular-nums text-[#001F5E] dark:text-white focus:ring-2 focus:ring-[#0070F3] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#001F5E] dark:text-slate-200">
                  طلب تعديل بيانات شخصية (يُرفع للرئيس المباشر)
                </label>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={profileUpdateRequest}
                  onChange={(e) => setProfileUpdateRequest(e.target.value)}
                  placeholder="مثال: يرجى تحديث المسمى الوظيفي أو تاريخ المباشرة..."
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm text-[#001F5E] dark:text-white focus:ring-2 focus:ring-[#0070F3] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#001F5E] dark:bg-[#0070F3] text-white text-xs font-semibold hover:opacity-95 disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                <span>{savingProfile ? 'جاري الحفظ...' : 'حفظ التحديثات'}</span>
              </button>
            </form>
          )}
        </div>

        {/* Password Change Card */}
        <div className="lg:col-span-5 bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex items-center gap-2.5 border-b border-slate-100 dark:border-slate-800 pb-4">
            <Lock className="w-5 h-5 text-[#0070F3]" />
            <h2 className="text-base font-bold text-[#001F5E] dark:text-white">تغيير كلمة المرور</h2>
          </div>

          {!employee ? (
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              أنت مسجل الدخول عبر مصادقة Google الإدارية الموحدة (SSO). تتم إدارة كلمة مرور هذا الحساب مباشرة من إعدادات حساب Google الخاص بك.
            </p>
          ) : (
            <form onSubmit={handleChangePassword} className="space-y-4">
              {pwdError && (
                <div className="p-3 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{pwdError}</span>
                </div>
              )}

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[#001F5E] dark:text-slate-200">
                  كلمة المرور الحالية
                </label>
                <div className="relative">
                  <input
                    type={showPwd ? 'text' : 'password'}
                    required
                    value={currentPwd}
                    onChange={(e) => setCurrentPwd(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm text-[#001F5E] dark:text-white focus:ring-2 focus:ring-[#0070F3] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((p) => !p)}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  >
                    {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[#001F5E] dark:text-slate-200">
                  كلمة المرور الجديدة
                </label>
                <input
                  type={showPwd ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={10}
                  required
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="أرقام فقط (من 4 إلى 10 أرقام)"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm font-mono tabular-nums text-[#001F5E] dark:text-white focus:ring-2 focus:ring-[#0070F3] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[#001F5E] dark:text-slate-200">
                  تأكيد كلمة المرور الجديدة
                </label>
                <input
                  type={showPwd ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={10}
                  required
                  value={confirmPwd}
                  onChange={(e) => setConfirmPwd(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm font-mono tabular-nums text-[#001F5E] dark:text-white focus:ring-2 focus:ring-[#0070F3] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={savingPwd}
                className="w-full py-2.5 px-4 rounded-lg bg-[#001F5E] dark:bg-[#0070F3] text-white text-xs font-semibold hover:opacity-95 disabled:opacity-60"
              >
                {savingPwd ? 'جاري التحديث...' : 'تحديث كلمة المرور'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
