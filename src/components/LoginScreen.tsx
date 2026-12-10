import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  Lock,
  UserCheck,
  ShieldCheck,
  Moon,
  Sun,
  AlertCircle,
  HelpCircle,
  ArrowLeft,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { firebaseConfig } from '../lib/firebase';

const SAUDI_ENERGY_FLOW_IMAGE = '/src/assets/images/saudi_energy_flow_hero_1796922129010.jpg';

export const LoginScreen: React.FC = () => {
  const { signInWithEmployeeNumber, signInWithGoogleAdmin, firestoreOnline } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [employeeNumber, setEmployeeNumber] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [providerDisabled, setProviderDisabled] = useState(false);
  const [showResetHelp, setShowResetHelp] = useState(false);
  const [heroImgError, setHeroImgError] = useState(false);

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

  const handleGoogleLogin = async () => {
    setErrorMsg('');
    setProviderDisabled(false);
    setGoogleSubmitting(true);
    const res = await signInWithGoogleAdmin(rememberMe);
    setGoogleSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'تعذر تسجيل الدخول عبر حساب Google.');
    }
  };

  const consoleAuthUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

  return (
    <div
      dir="rtl"
      className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#F5F8FC] dark:bg-[#040C1E] text-[#001F5E] dark:text-slate-100"
    >
      {/* Right Corporate Identity Panel — Saudi Energy (se.com.sa) Fluid Energy Aesthetic */}
      <div className="lg:col-span-5 xl:col-span-5 bg-[#001542] text-white p-8 lg:p-12 flex flex-col justify-between relative overflow-hidden">
        {/* Top Saudi Energy Flow Spectrum Hairline */}
        <div aria-hidden="true" className="absolute top-0 inset-x-0 h-1 se-flow-bar z-20" />

        {/* Architectural Saudi Energy Flow Backdrop with Measured Contrast Scrim */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 20% 20%, rgba(0,112,243,0.32) 0%, transparent 50%), radial-gradient(circle at 80% 80%, rgba(0,184,169,0.22) 0%, transparent 48%), linear-gradient(155deg, #001542 0%, #001F5E 55%, #001133 100%)',
          }}
        />
        {!heroImgError && (
          <img
            src={SAUDI_ENERGY_FLOW_IMAGE}
            alt="موجة الطاقة المستدامة — السعودية للطاقة"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgError(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-45 mix-blend-screen pointer-events-none select-none"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#001133]/95 via-[#001542]/65 to-[#001542]/85 pointer-events-none"
        />

        <div className="relative z-10 space-y-6">
          {/* Official Wordmark Header (no fabricated unofficial logo) */}
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-[#7EC4FF] tracking-normal">
                السعودية للطاقة · Saudi Energy
              </p>
              <h1 className="text-2xl font-bold tracking-tight text-white mt-1">
                بوابة إجازاتي
              </h1>
            </div>
            <a
              href="https://www.se.com.sa/"
              target="_blank"
              rel="noreferrer"
              className="text-xs font-mono text-slate-300 hover:text-white transition-colors underline-offset-4 hover:underline whitespace-nowrap shrink-0"
            >
              se.com.sa
            </a>
          </div>

          <div className="pt-8 lg:pt-16 space-y-4 max-w-md">
            <p className="text-xs font-medium text-[#5EEAD4]">
              منظومة الموارد البشرية الرقمية
            </p>
            <h2 className="text-3xl lg:text-[2.35rem] font-bold leading-[1.25] text-white text-balance">
              إدارة الإجازات والأرصدة والموافقات بهوية رقمية موحدة
            </h2>
            <p className="text-sm lg:text-base text-slate-200/90 leading-relaxed">
              منصة معتمدة لإدارة الأرصدة السنوية، وتقديم طلبات الإجازات، وموافقات المدير المباشر،
              ومتابعة التغطية التشغيلية للقسم بدقة وسرعة وموثوقية.
            </p>
          </div>
        </div>

        <div className="relative z-10 mt-10 pt-7 border-t border-white/15 grid grid-cols-3 gap-4 text-right">
          <div>
            <p className="text-xl font-bold font-mono tabular-nums text-[#7EC4FF]">30</p>
            <p className="text-xs text-slate-200/85 mt-1">يوماً رصيداً سنوياً</p>
          </div>
          <div>
            <p className="text-xl font-bold font-mono tabular-nums text-[#5EEAD4]">RBAC</p>
            <p className="text-xs text-slate-200/85 mt-1">صلاحيات ثلاثية محكمة</p>
          </div>
          <div>
            <p className="text-xl font-bold font-mono tabular-nums text-[#7EC4FF]">100%</p>
            <p className="text-xs text-slate-200/85 mt-1">توثيق وسجل تدقيق</p>
          </div>
        </div>
      </div>

      {/* Left Login Form Column */}
      <div className="lg:col-span-7 xl:col-span-7 flex flex-col justify-between p-6 sm:p-10 lg:p-14">
        <div className="flex items-center justify-between gap-4">
          <p className="text-xs text-[#526484] dark:text-slate-400">
            الشركة السعودية للطاقة · بوابة الموظفين
          </p>
          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[#DCE5F2] dark:border-[#1B2F59] bg-white dark:bg-[#0A1736] text-xs font-medium text-[#001F5E] dark:text-slate-200 hover:bg-[#EDF3FC] dark:hover:bg-[#11234A] transition-colors whitespace-nowrap shrink-0"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-[#001F5E]" />
            )}
            <span>{theme === 'dark' ? 'الوضع الفاتح' : 'الوضع الداكن'}</span>
          </button>
        </div>

        <div className="w-full max-w-md mx-auto my-8 bg-white dark:bg-[#0A1736] border border-[#DCE5F2] dark:border-[#182B54] rounded-2xl p-7 sm:p-8 space-y-6">
          <div className="space-y-1.5">
            <h2 className="text-2xl font-bold text-[#001F5E] dark:text-white">
              تسجيل الدخول إلى البوابة
            </h2>
            <p className="text-sm text-[#526484] dark:text-slate-400">
              أدخل الرقم الوظيفي وكلمة المرور للوصول إلى لوحة التحكم الخاصة بك.
            </p>
          </div>

          {!firestoreOnline && (
            <div className="p-3.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>تعذر الوصول لخادم قاعدة البيانات حالياً. يرجى التحقق من اتصال الشبكة.</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3.5 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 text-xs space-y-2">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{errorMsg}</span>
              </div>
              {providerDisabled && (
                <div className="pt-2 border-t border-rose-200 dark:border-rose-800/60 space-y-1.5 text-[11px]">
                  <p className="font-semibold">لتفعيل دخول الموظفين بالرقم الوظيفي وكلمة المرور:</p>
                  <p>
                    افتح لوحة Firebase Authentication وفعّل خيار <strong>Email/Password</strong> ثم
                    استخدم زر الدخول الإداري أدناه لتفعيل حسابات الموظفين.
                  </p>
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

          <form onSubmit={handleEmployeeLogin} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="emp-number"
                className="block text-sm font-semibold text-[#001F5E] dark:text-slate-200"
              >
                الرقم الوظيفي
              </label>
              <div className="relative">
                <UserCheck className="w-4 h-4 text-[#63769B] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="emp-number"
                  type="text"
                  inputMode="numeric"
                  autoComplete="username"
                  required
                  value={employeeNumber}
                  onChange={(e) => setEmployeeNumber(e.target.value.replace(/\D/g, '').slice(0, 20))}
                  placeholder="مثال: 100889 أو 1077825980"
                  className="w-full pr-10 pl-4 py-2.5 rounded-xl border border-[#CBD7E8] dark:border-[#1E3566] bg-[#F8FAFD] dark:bg-[#061129] text-sm font-mono tabular-nums text-[#001F5E] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0070F3] focus:border-transparent focus:bg-white dark:focus:bg-[#061129] transition-colors"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="emp-password"
                className="block text-sm font-semibold text-[#001F5E] dark:text-slate-200"
              >
                كلمة المرور
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#63769B] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="emp-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="أدخل كلمة المرور"
                  className="w-full pr-10 pl-11 py-2.5 rounded-xl border border-[#CBD7E8] dark:border-[#1E3566] bg-[#F8FAFD] dark:bg-[#061129] text-sm text-[#001F5E] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0070F3] focus:border-transparent focus:bg-white dark:focus:bg-[#061129] transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-[#63769B] hover:text-[#001F5E] dark:hover:text-slate-200 p-1"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-[#526484] dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded border-[#CBD7E8] text-[#0070F3] focus:ring-[#0070F3]"
                />
                <span>تذكر الجلسة بأمان</span>
              </label>

              <button
                type="button"
                onClick={() => setShowResetHelp((prev) => !prev)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#005BC5] dark:text-[#4DA6FF] hover:underline"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                <span>نسيت كلمة المرور؟</span>
              </button>
            </div>

            {showResetHelp && (
              <div className="p-3.5 rounded-xl border border-[#DCE5F2] dark:border-[#1B2F59] bg-[#F5F8FC] dark:bg-[#061129] text-xs text-[#526484] dark:text-slate-300 leading-relaxed space-y-1">
                <p className="font-semibold text-[#001F5E] dark:text-white">
                  استعادة كلمة المرور عبر مسؤول النظام
                </p>
                <p>
                  وفق سياسة أمن المعلومات في المنصة، تتم إعادة تعيين كلمات المرور حصراً عبر مسؤول
                  النظام من لوحة إدارة الموظفين، ثم يُطلب منك تعيين كلمة مرور شخصية جديدة فور
                  الدخول.
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || googleSubmitting}
              className="w-full py-2.5 px-4 rounded-xl bg-[#0070F3] hover:bg-[#005AD1] text-white text-sm font-semibold transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
            >
              <span>{submitting ? 'جاري التحقق من البيانات...' : 'تسجيل الدخول'}</span>
              {!submitting && <ArrowLeft className="w-4 h-4" />}
            </button>
          </form>

          <div className="relative py-1">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-[#E1E8F2] dark:border-[#182B54]" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="px-3 bg-white dark:bg-[#0A1736] text-[#63769B] dark:text-slate-400">
                أو الدخول الإداري الموحد
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={submitting || googleSubmitting}
            className="w-full py-2.5 px-4 rounded-xl border border-[#CBD7E8] dark:border-[#1E3566] bg-[#F8FAFD] dark:bg-[#061129] text-[#001F5E] dark:text-slate-100 text-sm font-semibold hover:bg-[#EDF3FC] dark:hover:bg-[#11234A] transition-colors disabled:opacity-60 flex items-center justify-center gap-2.5"
          >
            <ShieldCheck className="w-4 h-4 text-[#0070F3] dark:text-[#4DA6FF]" />
            <span>
              {googleSubmitting
                ? 'جاري فتح نافذة المصادقة...'
                : 'دخول مسؤول النظام عبر حساب Google المعتمد'}
            </span>
          </button>

          <p className="text-[11px] text-[#63769B] dark:text-slate-400 text-center leading-relaxed">
            للحسابات الجديدة: يُطلب تغيير كلمة المرور المؤقتة فور أول تسجيل دخول وفق معايير أمن المعلومات.
          </p>
        </div>

        <footer className="text-center text-xs text-[#63769B] dark:text-slate-400">
          بوابة إجازاتي · السعودية للطاقة (se.com.sa) · جميع العمليات محمية وموثقة في سجل التدقيق
        </footer>
      </div>
    </div>
  );
};
