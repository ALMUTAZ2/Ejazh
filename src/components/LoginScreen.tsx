import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CalendarDays,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  HelpCircle,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { apiUrl, firebaseConfig } from '../lib/firebase';
import { submitForgotPasswordRequest } from '../services/firestoreService';

function LogoDots({ size = 44 }: { size?: number }) {
  const dots: [number, number, string][] = [];
  const colors = ['#2dd4bf', '#3b82f6', '#34d399'];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      if ((r === 0 || r === 3) && (c === 0 || c === 3)) continue;
      dots.push([c * 12 + 6, r * 12 + 6, colors[(r + c) % 3] ?? 'currentColor']);
    }
  }
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" className="shrink-0">
      {dots.map(([x, y, f], i) => (
        <circle key={i} cx={x} cy={y} r={4.2} fill={f} />
      ))}
    </svg>
  );
}

export const LoginScreen: React.FC = () => {
  const { signInWithEmployeeNumber, firestoreOnline } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [employeeNumber, setEmployeeNumber] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [providerDisabled, setProviderDisabled] = useState(false);

  const [showResetHelp, setShowResetHelp] = useState(false);
  const [resetEmpNumber, setResetEmpNumber] = useState('');
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const [resetSentMsg, setResetSentMsg] = useState('');
  const [resetErrorMsg, setResetErrorMsg] = useState('');
  const [managerOtpStage, setManagerOtpStage] = useState(false);
  const [managerOtpCode, setManagerOtpCode] = useState('');

  const handleEmployeeLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setProviderDisabled(false);
    setSubmitting(true);
    const res = await signInWithEmployeeNumber(employeeNumber, password, rememberMe);
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'تعذر تسجيل الدخول.');
      if (res.providerDisabled) setProviderDisabled(true);
    }
  };

  const handleForgotSubmit = async () => {
    setResetErrorMsg('');
    setResetSentMsg('');
    const targetEmp = (resetEmpNumber || employeeNumber).trim();
    if (!/^\d{4,20}$/.test(targetEmp)) {
      setResetErrorMsg('يرجى إدخال رقم وظيفي صحيح (أرقام فقط).');
      return;
    }
    setResetSubmitting(true);
    try {
      if (targetEmp === '100889') {
        const resp = await fetch(apiUrl('/api/manager/forgot-password'), { method: 'POST' });
        const rawText = await resp.text();
        let data: { ok?: boolean; message?: string; error?: string } = {};
        try {
          data = JSON.parse(rawText);
        } catch {
          throw new Error('تعذر الاتصال بخادم البريد على Vercel. تأكد من إعداد متغيرات البيئة (Environment Variables).');
        }
        if (!resp.ok || !data.ok) {
          throw new Error(data.error || 'تعذر إرسال كود التحقق إلى بريد الرئيس المباشر.');
        }
        setManagerOtpStage(true);
        setResetSentMsg(
          data.message || 'تم إرسال كود التحقق إلى بريد الرئيس المباشر (motazz2020@gmail.com).'
        );
      } else {
        await submitForgotPasswordRequest(targetEmp);
        setResetSentMsg(
          `تم إرسال طلب إعادة تعيين كلمة المرور للرقم الوظيفي (${targetEmp}) إلى الرئيس المباشر.`
        );
        setResetEmpNumber('');
      }
    } catch (err) {
      setResetErrorMsg(
        err instanceof Error ? err.message : 'تعذر إرسال الطلب. تأكد من الاتصال بالإنترنت.'
      );
    } finally {
      setResetSubmitting(false);
    }
  };

  const handleVerifyManagerOtp = async () => {
    setResetErrorMsg('');
    setResetSentMsg('');
    const code = managerOtpCode.trim();
    if (!/^\d{6}$/.test(code)) {
      setResetErrorMsg('يرجى إدخال كود التحقق المكوّن من 6 أرقام.');
      return;
    }
    setResetSubmitting(true);
    try {
      const resp = await fetch(apiUrl('/api/manager/verify-otp-reset'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const rawText = await resp.text();
      let data: { ok?: boolean; message?: string; error?: string } = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error('استجابة غير صالحة من الخادم. تأكد من إعداد متغيرات البيئة في Vercel.');
      }
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || 'كود التحقق غير صحيح.');
      }
      setManagerOtpStage(false);
      setManagerOtpCode('');
      setResetSentMsg(
        data.message ||
          'تم التحقق وإرسال كلمة المرور الجديدة إلى بريدك الإلكتروني (motazz2020@gmail.com).'
      );
    } catch (err) {
      setResetErrorMsg(err instanceof Error ? err.message : 'تعذر التحقق من الكود.');
    } finally {
      setResetSubmitting(false);
    }
  };

  const consoleAuthUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;
  const isDark = theme === 'dark';

  return (
    <div dir="rtl" className="min-h-screen bg-white dark:bg-[#060f24] text-[#0f172a] dark:text-slate-100">
      <div
        dir="ltr"
        className="grid min-h-screen sm:grid-cols-[1.15fr_0.85fr] lg:grid-cols-[1.3fr_1fr]"
      >
        {/* Form side */}
        <section
          dir="rtl"
          className="relative flex flex-col overflow-hidden"
          style={{
            background: isDark
              ? 'linear-gradient(160deg, #0b1630, #070e20)'
              : 'linear-gradient(160deg, #fafcff, #f0f5fc)',
          }}
        >
          <header className="flex items-center justify-between px-6 sm:px-8 py-6">
            <div className="flex items-center gap-3">
              <LogoDots />
              <div className="text-sm leading-6 text-slate-500 dark:text-slate-400">
                <div className="font-semibold text-[#001F5E] dark:text-white">
                  الشركة السعودية للطاقة
                </div>
                <div>بوابة الموظفين</div>
              </div>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              className="flex items-center gap-2 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0e1b38] px-5 py-2.5 text-sm font-medium text-[#001F5E] dark:text-slate-100 shadow-xs hover:bg-slate-50 dark:hover:bg-[#14254c] transition-colors"
            >
              <span>{isDark ? 'الوضع الفاتح' : 'الوضع الداكن'}</span>
              {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>
          </header>

          <div className="relative flex flex-1 items-center justify-center px-6 py-8">
            {/* Decorative floating calendar illustration */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-6 left-6 hidden xl:block select-none"
            >
              <div className="relative h-56 w-56 rotate-[-6deg] rounded-3xl border border-slate-200 dark:border-slate-700/70 bg-white dark:bg-[#0e1b38] p-5 shadow-lg">
                <div className="-mt-8 mb-4 flex justify-around">
                  {[0, 1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="h-8 w-3 rounded-full border-2 border-slate-400/40 bg-white dark:bg-[#0e1b38]"
                    />
                  ))}
                </div>
                <div className="grid grid-cols-4 gap-2.5">
                  {Array.from({ length: 12 }).map((_, i) => (
                    <div
                      key={i}
                      className={`h-8 rounded-md ${
                        i === 8 ? 'bg-[#34d399]' : 'bg-slate-100 dark:bg-slate-800'
                      }`}
                    />
                  ))}
                </div>
                <div className="absolute -bottom-5 -right-5 flex w-16 h-16 items-center justify-center rounded-full bg-[#34d399] text-3xl font-bold text-white shadow-lg">
                  ✓
                </div>
              </div>
            </div>

            <form
              onSubmit={handleEmployeeLogin}
              className="relative z-10 w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0e1b38] p-8 sm:p-9"
              style={{
                boxShadow: isDark
                  ? '0 20px 50px -20px rgba(0, 0, 0, 0.55)'
                  : '0 20px 50px -20px rgba(30, 64, 175, 0.22)',
              }}
            >
              <h1 className="text-2xl font-extrabold text-[#102b5b] dark:text-white">
                تسجيل الدخول إلى البوابة
              </h1>
              <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
                أدخل الرقم الوظيفي وكلمة المرور للوصول إلى لوحة التحكم الخاصة بك.
              </p>

              {!firestoreOnline && (
                <div className="mt-4 p-3 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>تعذر الوصول لخادم قاعدة البيانات حالياً. يرجى التحقق من اتصال الشبكة.</span>
                </div>
              )}

              {errorMsg && (
                <div className="mt-4 p-3 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 text-xs space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">{errorMsg}</span>
                  </div>
                  {providerDisabled && (
                    <div className="pt-2 border-t border-rose-200 dark:border-rose-800/60 space-y-1 text-[11px]">
                      <p className="font-semibold">لتفعيل دخول الموظفين:</p>
                      <a
                        href={consoleAuthUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold underline text-[#005BC5] dark:text-[#4DA6FF]"
                      >
                        <span>فتح إعدادات Firebase Authentication</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  )}
                </div>
              )}

              <label
                htmlFor="emp-number"
                className="mt-7 block text-sm font-bold text-[#0f172a] dark:text-slate-100"
              >
                الرقم الوظيفي
              </label>
              <div className="mt-2 flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f8fafc] dark:bg-[#070e20] px-4 py-3.5 focus-within:ring-2 focus-within:ring-[#0070F3]">
                <User className="w-5 h-5 shrink-0 text-slate-400" />
                <input
                  id="emp-number"
                  type="text"
                  inputMode="numeric"
                  autoComplete="username"
                  required
                  value={employeeNumber}
                  onChange={(e) => setEmployeeNumber(e.target.value.replace(/\D/g, '').slice(0, 20))}
                  placeholder="مثال: 1093540407"
                  className="w-full bg-transparent text-sm font-mono tabular-nums outline-none placeholder:text-slate-400 text-[#0f172a] dark:text-white"
                />
              </div>

              <label
                htmlFor="emp-password"
                className="mt-5 block text-sm font-bold text-[#0f172a] dark:text-slate-100"
              >
                كلمة المرور
              </label>
              <div className="mt-2 flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f8fafc] dark:bg-[#070e20] px-4 py-3.5 focus-within:ring-2 focus-within:ring-[#0070F3]">
                <Lock className="w-5 h-5 shrink-0 text-slate-400" />
                <input
                  id="emp-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="أدخل كلمة المرور"
                  className="w-full bg-transparent text-sm outline-none placeholder:text-slate-400 text-[#0f172a] dark:text-white"
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>

              <div className="mt-5 flex items-center justify-between text-sm">
                <label className="flex cursor-pointer items-center gap-2 text-slate-600 dark:text-slate-300 select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 accent-[#0070F3]"
                  />
                  <span>تذكر الجلسة</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setShowResetHelp((v) => !v);
                    if (!resetEmpNumber && employeeNumber) {
                      setResetEmpNumber(employeeNumber);
                    }
                    setResetSentMsg('');
                    setResetErrorMsg('');
                    setManagerOtpStage(false);
                    setManagerOtpCode('');
                  }}
                  className="flex items-center gap-1 text-[#0070F3] dark:text-[#4DA6FF] font-semibold hover:underline"
                >
                  <span>نسيت كلمة المرور؟</span>
                  <HelpCircle className="w-4 h-4" />
                </button>
              </div>

              {showResetHelp && (
                <div className="mt-4 p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070e20] text-xs text-slate-600 dark:text-slate-300 leading-relaxed space-y-2.5">
                  <p className="font-semibold text-[#102b5b] dark:text-white">
                    طلب إعادة تعيين كلمة المرور
                  </p>
                  <p>
                    أدخل رقمك الوظيفي (للموظفين يُرسل للرئيس المباشر، وللرئيس المباشر 100889 يُرسل كود
                    التحقق لبريده الإلكتروني):
                  </p>
                  {!managerOtpStage ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={resetEmpNumber}
                        onChange={(e) =>
                          setResetEmpNumber(e.target.value.replace(/\D/g, '').slice(0, 20))
                        }
                        placeholder="الرقم الوظيفي (مثال: 1093540407)"
                        className="flex-1 h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0e1b38] text-xs font-mono tabular-nums text-[#0f172a] dark:text-white outline-none focus:border-[#0070F3]"
                      />
                      <button
                        type="button"
                        disabled={resetSubmitting}
                        onClick={handleForgotSubmit}
                        className="h-10 px-3.5 rounded-lg bg-[#0070F3] hover:bg-[#005AD1] text-white text-xs font-semibold disabled:opacity-60 whitespace-nowrap shrink-0 transition-colors"
                      >
                        {resetSubmitting ? 'جاري الإرسال...' : 'إرسال الطلب'}
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={managerOtpCode}
                        onChange={(e) =>
                          setManagerOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                        }
                        placeholder="أدخل كود التحقق (6 أرقام)"
                        className="flex-1 h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0e1b38] text-xs font-mono tabular-nums text-[#0f172a] dark:text-white outline-none focus:border-[#0070F3]"
                      />
                      <button
                        type="button"
                        disabled={resetSubmitting}
                        onClick={handleVerifyManagerOtp}
                        className="h-10 px-3.5 rounded-lg bg-[#18b6a5] hover:bg-[#13998b] text-white text-xs font-semibold disabled:opacity-60 whitespace-nowrap shrink-0 transition-colors"
                      >
                        {resetSubmitting ? 'جاري التحقق...' : 'تأكيد وإرسال كلمة السر'}
                      </button>
                    </div>
                  )}
                  {resetErrorMsg && (
                    <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                      {resetErrorMsg}
                    </p>
                  )}
                  {resetSentMsg && (
                    <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      {resetSentMsg}
                    </p>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="mt-7 flex w-full items-center justify-center gap-3 rounded-xl bg-[#0070F3] hover:bg-[#005AD1] py-3.5 font-bold text-white shadow-md transition disabled:opacity-60"
              >
                <span>{submitting ? 'جاري التحقق من البيانات...' : 'تسجيل الدخول'}</span>
                {!submitting && <ArrowLeft className="w-5 h-5" />}
              </button>

              <p className="mt-5 text-center text-xs text-slate-500 dark:text-slate-400">
                للحسابات الجديدة، يُطلب تغيير كلمة المرور المؤقتة فور أول تسجيل دخول.
              </p>
            </form>
          </div>

          <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0e1b38] px-6 sm:px-8 py-5">
            <div className="text-base font-extrabold text-[#102b5b] dark:text-white">بوابة إجازاتي</div>
            <div className="text-sm text-slate-500 dark:text-slate-400">
              إدارة الإجازات والموافقات بوضوح وسهولة
            </div>
          </footer>
        </section>

        {/* Brand side */}
        <aside
          dir="rtl"
          className="relative hidden flex-col overflow-hidden px-5 py-8 text-white sm:flex lg:px-12 lg:py-10"
          style={{
            background: 'linear-gradient(170deg, #163a7a, #0b204d)',
          }}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(60% 50% at 90% 10%, rgba(45, 212, 191, 0.24), transparent 70%), radial-gradient(50% 40% at 10% 60%, rgba(59, 130, 246, 0.2), transparent 70%)',
            }}
          />

          <div className="relative flex items-center gap-3">
            <LogoDots size={56} />
            <div>
              <div className="text-sm font-extrabold lg:text-xl">الشركة السعودية للطاقة</div>
              <div className="text-right text-xs lg:text-lg text-slate-200">
                قسم استلام الاصول
              </div>
            </div>
          </div>

          <div className="relative mt-10 text-center lg:mt-16">
            <div className="text-xs text-[#2dd4bf] lg:text-base">منظومة الإجازات الرقمية</div>
            <h2 className="mt-6 text-3xl font-extrabold leading-tight lg:text-5xl">وقتك مهم..</h2>
            <h2 className="text-4xl font-extrabold leading-tight text-[#2dd4bf] lg:text-6xl">
              وإجازتك أسهل
            </h2>
            <p className="mx-auto mt-6 max-w-sm text-sm leading-7 text-slate-200/90 lg:text-lg lg:leading-9">
              خدمات إلكترونية متكاملة تختصر الإجراءات وتسهل متابعة الإجازات واعتمادها.
            </p>
          </div>

          <div className="relative mx-auto mt-8 grid w-full max-w-xl grid-cols-3 divide-x divide-x-reverse divide-white/15 rounded-2xl border border-white/15 bg-white/5 py-5 backdrop-blur-sm lg:mt-12 lg:py-8">
            {[
              { icon: CalendarDays, v: '30', t: 'يوماً', d: 'رصيد الإجازة السنوي' },
              { icon: Clock, v: '24/7', t: 'متاحة دائماً', d: 'تقديم ومتابعة الطلبات' },
              { icon: ShieldCheck, v: '100%', t: 'رقمية', d: 'توثيق وتتبع الإجراءات' },
            ].map(({ icon: I, v, t, d }) => (
              <div key={v} className="flex flex-col items-center gap-2 px-1.5 text-center lg:px-3">
                <I className="w-7 h-7 stroke-1 text-slate-200/85 lg:w-10 lg:h-10" />
                <div className="text-xl font-extrabold text-[#2dd4bf] lg:text-3xl" dir="ltr">
                  {v}
                </div>
                <div className="text-xs font-bold lg:text-lg">{t}</div>
                <div className="hidden text-sm text-slate-200/80 lg:block">{d}</div>
              </div>
            ))}
          </div>

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-40"
            style={{
              background:
                'radial-gradient(120% 80% at 50% 120%, rgba(45, 212, 191, 0.55), transparent 60%)',
            }}
          />
        </aside>
      </div>
    </div>
  );
};
