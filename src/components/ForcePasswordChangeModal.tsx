import React, { useState } from 'react';
import { Lock, Eye, EyeOff, CheckCircle2, AlertCircle, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { DEFAULT_TEMP_PASSWORD } from '../lib/firebase';

export const ForcePasswordChangeModal: React.FC = () => {
  const { employee, changeOwnPassword, signOut } = useAuth();
  const { showToast } = useToast();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const hasMinLen = newPassword.length >= 4 && newPassword.length <= 10;
  const isValidChars = /^\d+$/.test(newPassword);
  const notDefault = newPassword.trim() !== DEFAULT_TEMP_PASSWORD && newPassword.trim().length > 0;
  const matches = newPassword === confirmPassword && confirmPassword.length > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!hasMinLen || !isValidChars || !notDefault || !matches) {
      setError('يرجى استيفاء جميع شروط كلمة المرور الجديدة قبل المتابعة.');
      return;
    }
    setSaving(true);
    try {
      await changeOwnPassword(currentPassword, newPassword);
      showToast('تم تحديث كلمة المرور بنجاح', 'success', 'يمكنك الآن استخدام بوابة إجازاتي بأمان.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر تحديث كلمة المرور.';
      setError(
        msg.includes('invalid-credential') || msg.includes('wrong-password')
          ? 'كلمة المرور الحالية غير صحيحة.'
          : msg
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="min-h-screen flex items-center justify-center p-6 bg-[#F5F8FC] dark:bg-[#040C1E]"
    >
      <div className="max-w-md w-full bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-6">
        <div className="space-y-2">
          <div className="w-11 h-11 rounded-xl bg-[#0070F3]/15 text-[#005BC5] dark:text-[#4DA6FF] flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-bold text-[#001F5E] dark:text-white">
            تغيير كلمة المرور الإلزامي
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            مرحباً <strong>{employee?.fullName}</strong> (الرقم الوظيفي{' '}
            <span className="font-mono tabular-nums">{employee?.employeeNumber}</span>). لحماية
            حسابك، يجب استبدال كلمة المرور المؤقتة بكلمة مرور جديدة مكوّنة من أرقام فقط (من 4 إلى 10 أرقام).
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-[#001F5E] dark:text-slate-200">
              كلمة المرور الحالية (المؤقتة)
            </label>
            <div className="relative">
              <input
                type={showPwd ? 'text' : 'password'}
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="أدخل كلمة المرور الحالية"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm text-[#001F5E] dark:text-white focus:ring-2 focus:ring-[#0070F3] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPwd((p) => !p)}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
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
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value.replace(/\D/g, '').slice(0, 10))}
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
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value.replace(/\D/g, '').slice(0, 10))}
              placeholder="أعد إدخال كلمة المرور الجديدة"
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-sm font-mono tabular-nums text-[#001F5E] dark:text-white focus:ring-2 focus:ring-[#0070F3] focus:outline-none"
            />
          </div>

          <ul className="space-y-1.5 text-xs pt-1">
            <li className={`flex items-center gap-2 ${hasMinLen ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500'}`}>
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>من 4 إلى 10 أرقام</span>
            </li>
            <li className={`flex items-center gap-2 ${isValidChars ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500'}`}>
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>أرقام فقط بدون حروف أو مسافات</span>
            </li>
            <li className={`flex items-center gap-2 ${notDefault ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500'}`}>
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>مختلفة عن كلمة المرور المؤقتة ({DEFAULT_TEMP_PASSWORD})</span>
            </li>
            <li className={`flex items-center gap-2 ${matches ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500'}`}>
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>تطابق تأكيد كلمة المرور</span>
            </li>
          </ul>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 px-4 rounded-lg bg-[#001F5E] dark:bg-[#0070F3] text-white text-sm font-semibold hover:opacity-95 disabled:opacity-60"
            >
              {saving ? 'جاري التحديث...' : 'حفظ كلمة المرور والدخول'}
            </button>
            <button
              type="button"
              onClick={() => signOut()}
              className="px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm inline-flex items-center gap-1.5"
            >
              <LogOut className="w-4 h-4" />
              <span>خروج</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
