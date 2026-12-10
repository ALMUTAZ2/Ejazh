import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  Lock,
  UserCheck,
  Moon,
  Sun,
  AlertCircle,
  HelpCircle,
  ArrowLeft,
  ExternalLink,
  CalendarDays,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { firebaseConfig } from '../lib/firebase';
import { submitForgotPasswordRequest } from '../services/firestoreService';

const BrandDots: React.FC<{ size?: 'sm' | 'md' }> = ({ size = 'sm' }) => {
  const dim = size === 'md' ? 'w-[45px] h-[45px]' : 'w-[38px] h-[38px]';
  const dot = size === 'md' ? 'w-2.5 h-2.5' : 'w-2 h-2';
  const centerDot = size === 'md' ? 'w-3 h-3' : 'w-2.5 h-2.5';
  return (
    <span
      aria-hidden="true"
      className={`${dim} grid grid-cols-3 gap-1 place-items-center shrink-0`}
    >
      <i className={`${dot} rounded-full bg-[#1c78cb] block`} />
      <i className={`${dot} rounded-full bg-[#20b6a5] block`} />
      <i className={`${dot} rounded-full bg-[#1c78cb] block`} />
      <i className={`${dot} rounded-full bg-[#20b6a5] block`} />
      <i className={`${centerDot} rounded-full bg-[#1c78cb] block`} />
      <i className={`${dot} rounded-full bg-[#20b6a5] block`} />
      <i className={`${dot} rounded-full bg-[#1c78cb] block`} />
      <i className={`${dot} rounded-full bg-[#20b6a5] block`} />
      <i className={`${dot} rounded-full bg-[#1c78cb] block`} />
    </span>
  );
};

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
        const resp = await fetch('/api/manager/forgot-password', { method: 'POST' });
        const data = (await resp.json()) as { ok?: boolean; message?: string; error?: string };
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
      const resp = await fetch('/api/manager/verify-otp-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = (await resp.json()) as { ok?: boolean; message?: string; error?: string };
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

  return (
    <div
      dir="rtl"
      className="min-h-screen grid grid-cols-1 lg:grid-cols-[44%_56%] bg-[#f4f8fd] dark:bg-[#0c1e3d] text-[#102b5b] dark:text-[#e7efff]"
    >
      {/* Right Hero Panel */}
      <aside
        className="relative overflow-hidden min-h-[auto] lg:min-h-screen px-[6vw] lg:px-[5vw] py-7 lg:py-[42px] text-white flex flex-col justify-between"
        style={{
          background:
            'radial-gradient(ellipse at 50% 48%, rgba(14,65,131,0.42), transparent 48%), linear-gradient(145deg, #061a43, #06285d 65%, #04183c)',
        }}
      >
        {/* Decorative Rings */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-[10%] -inset-x-[12%] h-[42%] rounded-[50%] border border-[#00beca]/25 -rotate-10"
          style={{
            boxShadow:
              '0 -18px 0 -1px rgba(0,190,202,0.08), 0 -38px 0 -1px rgba(0,190,202,0.07), 0 -58px 0 -1px rgba(0,190,202,0.05)',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-[20%] -right-[25%] w-[80%] h-[75%] rounded-[50%] border border-[#3583d5]/15 rotate-[35deg]"
          style={{
            boxShadow: '0 0 0 18px rgba(53,131,213,0.025), 0 0 0 38px rgba(53,131,213,0.025)',
          }}
        />
        {/* Bottom Energy Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 left-0 w-full h-[22%] opacity-65"
          style={{
            background:
              'linear-gradient(160deg, transparent 30%, rgba(0,192,197,0.28) 31%, transparent 33%, transparent 44%, rgba(0,127,199,0.3) 45%, transparent 47%), linear-gradient(0deg, rgba(0,164,190,0.12), transparent)',
          }}
        />

        <div className="relative z-10 max-w-[650px] w-full mx-auto lg:mr-auto lg:ml-0">
          <div className="flex items-center gap-3.5 text-[15px] sm:text-[17px] font-bold leading-snug">
            <BrandDots size="md" />
            <div>
              <div>الشركة السعودية للطاقة</div>
              <small className="block text-xs text-[#a9c6e8] font-medium">
                قسم استلام الاصول
              </small>
            </div>
          </div>

          <p className="text-[#36d5c2] text-sm font-semibold mt-8 lg:mt-[82px] mb-4 lg:mb-5">
            منظومة الإجازات الرقمية
          </p>

          <h2 className="text-[29px] sm:text-[34px] lg:text-[clamp(34px,3.4vw,50px)] font-extrabold leading-[1.4] mb-4 max-w-[590px]">
            وقتك مهم..
            <span className="block text-[#29c5b2]">وإجازتك أسهل</span>
          </h2>

          <p className="text-sm sm:text-[17px] leading-[1.9] text-[#c5d4e9] max-w-[540px]">
            خدمات إلكترونية متكاملة تختصر الإجراءات، وتسهل متابعة الإجازات واعتمادها.
          </p>

          <div className="mt-7 lg:mt-[52px] grid grid-cols-3 rounded-[20px] border border-[#b3d0f1]/20 bg-white/[0.045] backdrop-blur-md py-5 sm:py-6 px-2 sm:px-2.5">
            <div className="text-center px-1 sm:px-2.5 border-l border-[#b3d0f1]/15">
              <CalendarDays className="w-6 h-6 text-[#b9d3f2] mx-auto mb-2" />
              <strong className="block text-[26px] sm:text-[34px] leading-tight text-[#32c8b5] font-extrabold font-mono tabular-nums">
                30
              </strong>
              <b className="block text-sm sm:text-[17px] my-1 text-white">يوماً</b>
              <small className="text-[10px] sm:text-xs text-[#b9cbe3]">رصيد الإجازة السنوي</small>
            </div>
            <div className="text-center px-1 sm:px-2.5 border-l border-[#b3d0f1]/15">
              <Clock className="w-6 h-6 text-[#b9d3f2] mx-auto mb-2" />
              <strong className="block text-[26px] sm:text-[34px] leading-tight text-[#32c8b5] font-extrabold font-mono tabular-nums">
                24/7
              </strong>
              <b className="block text-sm sm:text-[17px] my-1 text-white">متاحة دائماً</b>
              <small className="text-[10px] sm:text-xs text-[#b9cbe3]">تقديم ومتابعة الطلبات</small>
            </div>
            <div className="text-center px-1 sm:px-2.5">
              <ShieldCheck className="w-6 h-6 text-[#b9d3f2] mx-auto mb-2" />
              <strong className="block text-[26px] sm:text-[34px] leading-tight text-[#4ba6e9] font-extrabold font-mono tabular-nums">
                100%
              </strong>
              <b className="block text-sm sm:text-[17px] my-1 text-white">رقمية</b>
              <small className="text-[10px] sm:text-xs text-[#b9cbe3]">توثيق وتتبع الإجراءات</small>
            </div>
          </div>
        </div>

        <div className="hidden lg:flex relative z-10 justify-between items-center text-[11px] text-white/90 pt-6">
          <span>بوابة إجازاتي</span>
          <span>إدارة الإجازات والموافقات بوضوح وسهولة</span>
        </div>
      </aside>

      {/* Left Login Form Column */}
      <main
        className="relative flex flex-col justify-between min-h-[80vh] lg:min-h-screen px-[6vw] lg:px-[4.5vw] pt-6 pb-5"
        style={
          theme === 'dark'
            ? { background: 'linear-gradient(145deg, #0c1e3d, #122b50)' }
            : {
                background:
                  'radial-gradient(ellipse at 15% 85%, #e4effb 0, transparent 36%), linear-gradient(145deg, #f9fbff, #eef4fb)',
              }
        }
      >
        {/* Topbar */}
        <header className="flex items-center justify-between gap-4 text-xs sm:text-sm text-[#607698] dark:text-[#a9bddb]">
          <div className="flex items-center gap-3 font-semibold text-[#102b5b] dark:text-[#e7efff]">
            <BrandDots size="sm" />
            <span>
              الشركة السعودية للطاقة
              <br />
              <span className="font-normal text-[#607698] dark:text-[#a9bddb]">بوابة الموظفين</span>
            </span>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex items-center gap-2 rounded-full border border-[#dce6f4] dark:border-[#385276] bg-white dark:bg-[#10264a] text-[#38547d] dark:text-[#eaf2ff] px-4 py-2 text-xs sm:text-sm font-medium hover:bg-[#f0f5fc] dark:hover:bg-[#163362] transition-colors whitespace-nowrap shrink-0"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-[#38547d]" />
            )}
            <span>{theme === 'dark' ? 'الوضع الفاتح' : 'الوضع الداكن'}</span>
          </button>
        </header>

        {/* Centered Login Card */}
        <section className="flex-1 flex items-center justify-center py-9 lg:py-12">
          <form
            onSubmit={handleEmployeeLogin}
            className="w-full max-w-[470px] bg-white/90 dark:bg-[#10264a] border border-[#e0e9f5] dark:border-[#29436b] rounded-[24px] p-7 sm:p-[38px_34px] shadow-[0_18px_55px_rgba(20,55,100,0.08)]"
          >
            <h1 className="text-2xl sm:text-[28px] font-extrabold leading-snug text-[#09275a] dark:text-[#f0f5ff] mb-2">
              تسجيل الدخول إلى البوابة
            </h1>
            <p className="text-sm leading-[1.9] text-[#7184a7] dark:text-[#a9bddb] mb-7">
              أدخل الرقم الوظيفي وكلمة المرور للوصول إلى لوحة التحكم الخاصة بك.
            </p>

            {!firestoreOnline && (
              <div className="mb-4 p-3.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>تعذر الوصول لخادم قاعدة البيانات حالياً. يرجى التحقق من اتصال الشبكة.</span>
              </div>
            )}

            {errorMsg && (
              <div className="mb-4 p-3.5 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 text-xs space-y-2">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{errorMsg}</span>
                </div>
                {providerDisabled && (
                  <div className="pt-2 border-t border-rose-200 dark:border-rose-800/60 space-y-1.5 text-[11px]">
                    <p className="font-semibold">لتفعيل دخول الموظفين بالرقم الوظيفي وكلمة المرور:</p>
                    <p>
                      افتح لوحة Firebase Authentication وفعّل خيار <strong>Email/Password</strong>.
                    </p>
                    <a
                      href={consoleAuthUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold underline text-[#1265d8] dark:text-[#4DA6FF]"
                    >
                      <span>فتح إعدادات Firebase Authentication</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}
              </div>
            )}

            <div className="mb-5">
              <label
                htmlFor="emp-number"
                className="block text-sm font-semibold text-[#102b5b] dark:text-[#f0f5ff] mb-2"
              >
                الرقم الوظيفي
              </label>
              <div className="relative">
                <UserCheck className="w-4 h-4 text-[#6c83aa] absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="emp-number"
                  type="text"
                  inputMode="numeric"
                  autoComplete="username"
                  required
                  value={employeeNumber}
                  onChange={(e) => setEmployeeNumber(e.target.value.replace(/\D/g, '').slice(0, 20))}
                  placeholder="مثال: 1093540407"
                  className="w-full h-[54px] pr-11 pl-11 rounded-[14px] border border-[#d3dfef] dark:border-[#385276] bg-[#f9fbfe] dark:bg-[#0b1d3b] text-sm font-mono tabular-nums text-[#102b5b] dark:text-white placeholder:text-slate-400 outline-none focus:border-[#5d94e8] focus:shadow-[0_0_0_4px_rgba(23,104,223,0.09)] transition-all"
                />
              </div>
            </div>

            <div className="mb-4">
              <label
                htmlFor="emp-password"
                className="block text-sm font-semibold text-[#102b5b] dark:text-[#f0f5ff] mb-2"
              >
                كلمة المرور
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#6c83aa] absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="emp-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="أدخل كلمة المرور"
                  className="w-full h-[54px] pr-11 pl-11 rounded-[14px] border border-[#d3dfef] dark:border-[#385276] bg-[#f9fbfe] dark:bg-[#0b1d3b] text-sm text-[#102b5b] dark:text-white placeholder:text-slate-400 outline-none focus:border-[#5d94e8] focus:shadow-[0_0_0_4px_rgba(23,104,223,0.09)] transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6c83aa] hover:text-[#102b5b] dark:hover:text-white p-1"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 text-[13px] mb-6">
              <label className="inline-flex items-center gap-2 text-[#617797] dark:text-[#a9bddb] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-[17px] h-[17px] accent-[#1768df] rounded"
                />
                <span>تذكر الجلسة بأمان</span>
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
                className="inline-flex items-center gap-1 text-[#1265d8] dark:text-[#4DA6FF] font-semibold hover:underline"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                <span>نسيت كلمة المرور؟</span>
              </button>
            </div>

            {showResetHelp && (
              <div className="mb-5 p-4 rounded-xl border border-[#dce6f4] dark:border-[#385276] bg-[#f4f8fd] dark:bg-[#0b1d3b] text-xs text-[#617797] dark:text-[#a9bddb] leading-relaxed space-y-2.5">
                <p className="font-semibold text-[#102b5b] dark:text-white">
                  طلب إعادة تعيين كلمة المرور من الرئيس المباشر
                </p>
                <p>
                  أدخل رقمك الوظيفي لإرسال طلب إلى الرئيس المباشر لتعيين كلمة مرور مؤقتة جديدة لك:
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
                      className="flex-1 h-10 px-3 rounded-lg border border-[#d3dfef] dark:border-[#385276] bg-white dark:bg-[#10264a] text-xs font-mono tabular-nums text-[#102b5b] dark:text-white outline-none focus:border-[#5d94e8]"
                    />
                    <button
                      type="button"
                      disabled={resetSubmitting}
                      onClick={handleForgotSubmit}
                      className="h-10 px-3.5 rounded-lg bg-[#1768df] hover:bg-[#1255ba] text-white text-xs font-semibold disabled:opacity-60 whitespace-nowrap shrink-0 transition-colors"
                    >
                      {resetSubmitting ? 'جاري الإرسال...' : 'إرسال الطلب'}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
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
                        className="flex-1 h-10 px-3 rounded-lg border border-[#d3dfef] dark:border-[#385276] bg-white dark:bg-[#10264a] text-xs font-mono tabular-nums text-[#102b5b] dark:text-white outline-none focus:border-[#5d94e8]"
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
              className="w-full h-[54px] rounded-[14px] text-white text-base font-bold shadow-[0_9px_18px_rgba(23,104,223,0.18)] hover:-translate-y-0.5 hover:brightness-105 disabled:opacity-60 transition-all flex items-center justify-center gap-2"
              style={{ background: 'linear-gradient(100deg, #1768df, #2877ec)' }}
            >
              <span>{submitting ? 'جاري التحقق من البيانات...' : 'تسجيل الدخول'}</span>
              {!submitting && <ArrowLeft className="w-4 h-4" />}
            </button>

            <p className="text-center text-xs text-[#8192ae] dark:text-[#a9bddb] leading-[1.8] mt-5">
              للحسابات الجديدة: يُطلب تغيير كلمة المرور المؤقتة فور أول تسجيل دخول.
            </p>
          </form>
        </section>

        {/* Footer */}
        <footer className="border-t border-[#e4ebf5] dark:border-[#29436b]/60 pt-4 pb-0.5 text-center text-[11px] text-[#8192ae] dark:text-[#a9bddb]">
          جميع الحقوق محفوظة © الشركة السعودية للطاقة · بوابة إجازاتي
        </footer>
      </main>
    </div>
  );
};
