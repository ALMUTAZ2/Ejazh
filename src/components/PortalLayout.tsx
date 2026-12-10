import React, { useState } from 'react';
import {
  LayoutDashboard,
  CalendarPlus,
  FileText,
  Users,
  CheckSquare,
  CalendarDays,
  BarChart3,
  Bell,
  ShieldAlert,
  Settings,
  UserCog,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
  ChevronRight,
  ChevronLeft,
  Building2,
} from 'lucide-react';
import { AppSection, UserRole } from '../types';
import { useTheme } from '../context/ThemeContext';
import { ROLE_LABELS } from './StatusText';

interface NavItem {
  id: AppSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
  badge?: number;
}

interface PortalLayoutProps {
  activeSection: AppSection;
  onSelectSection: (section: AppSection) => void;
  role: UserRole;
  userName: string;
  employeeNumber?: string;
  organizationName: string;
  unreadCount: number;
  pendingApprovalsCount: number;
  pendingPasswordResetsCount?: number;
  onSignOut: () => void;
  children: React.ReactNode;
}

export const PortalLayout: React.FC<PortalLayoutProps> = ({
  activeSection,
  onSelectSection,
  role,
  userName,
  employeeNumber,
  organizationName,
  unreadCount,
  pendingApprovalsCount,
  pendingPasswordResetsCount = 0,
  onSignOut,
  children,
}) => {
  const { theme, toggleTheme } = useTheme();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: NavItem[] = [
    {
      id: 'employee-dashboard',
      label: 'لوحة الموظف',
      icon: LayoutDashboard,
      roles: ['employee'],
    },
    {
      id: 'my-requests',
      label: 'سجل إجازاتي',
      icon: FileText,
      roles: ['employee'],
    },
    {
      id: 'manager-dashboard',
      label: 'لوحة المدير والموافقات',
      icon: CheckSquare,
      roles: ['manager', 'admin'],
      badge: pendingApprovalsCount > 0 ? pendingApprovalsCount : undefined,
    },
    {
      id: 'department-calendar',
      label: 'تقويم إجازات القسم',
      icon: CalendarDays,
      roles: ['manager', 'admin'],
    },
    {
      id: 'submit-leave',
      label: role === 'employee' ? 'تقديم طلب إجازة' : 'إضافة إجازة لموظف',
      icon: CalendarPlus,
      roles: ['employee', 'manager', 'admin'],
    },
    {
      id: 'admin-dashboard',
      label: 'لوحة الرئيس المباشر',
      icon: Building2,
      roles: ['manager', 'admin'],
    },
    {
      id: 'employees',
      label: 'إدارة الموظفين والأرصدة',
      icon: Users,
      roles: ['manager', 'admin'],
      badge: pendingPasswordResetsCount > 0 ? pendingPasswordResetsCount : undefined,
    },
    {
      id: 'reports',
      label: 'التقارير والتحليلات',
      icon: BarChart3,
      roles: ['manager', 'admin'],
    },
    {
      id: 'notifications',
      label: 'مركز الإشعارات',
      icon: Bell,
      roles: ['employee', 'manager', 'admin'],
      badge: unreadCount > 0 ? unreadCount : undefined,
    },
    {
      id: 'audit-logs',
      label: 'سجل التدقيق',
      icon: ShieldAlert,
      roles: ['manager', 'admin'],
    },
    {
      id: 'settings',
      label: 'إعدادات النظام',
      icon: Settings,
      roles: ['manager', 'admin'],
    },
    {
      id: 'profile',
      label: 'ملفي وكلمة المرور',
      icon: UserCog,
      roles: ['employee', 'manager', 'admin'],
    },
  ];

  const visibleNav = navItems.filter((item) => item.roles.includes(role));
  const currentItem = visibleNav.find((n) => n.id === activeSection) ?? visibleNav[0];

  const handleNavClick = (id: AppSection) => {
    onSelectSection(id);
    setMobileOpen(false);
  };

  return (
    <div
      dir="rtl"
      className="min-h-screen flex bg-[#F5F8FC] dark:bg-[#040C1E] text-[#001F5E] dark:text-slate-100"
    >
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#001133]/60 backdrop-blur-[1px] lg:hidden no-print"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Collapsible RTL Sidebar — Saudi Energy (se.com.sa) Midnight Architecture */}
      <aside
        className={`no-print fixed lg:sticky top-0 right-0 z-50 h-screen bg-[#001542] text-white flex flex-col border-l border-[#162C5E] transition-all duration-200 ${
          collapsed ? 'w-[76px]' : 'w-[268px]'
        } ${mobileOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'}`}
      >
        {/* Top Saudi Energy Flow Accent */}
        <div aria-hidden="true" className="h-1 w-full se-flow-bar shrink-0" />

        {/* Brand Header */}
        <div className="h-[62px] px-4 flex items-center justify-between border-b border-white/10 shrink-0">
          {!collapsed ? (
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-[#7EC4FF] truncate">
                {organizationName}
              </p>
              <span className="text-base font-bold tracking-tight text-white block truncate">
                بوابة إجازاتي
              </span>
            </div>
          ) : (
            <span className="text-base font-bold text-[#7EC4FF] mx-auto">إ</span>
          )}

          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'توسيع القائمة الجانبية' : 'طي القائمة الجانبية'}
            className="hidden lg:inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition-colors shrink-0"
          >
            {collapsed ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="إغلاق القائمة"
            className="lg:hidden inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-300 hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#0070F3] text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                } ${collapsed ? 'justify-center px-2' : ''}`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="flex-1 text-right truncate">{item.label}</span>}
                {!collapsed && item.badge !== undefined && (
                  <span
                    className={`text-xs font-mono tabular-nums font-semibold ${
                      isActive ? 'text-white' : 'text-[#5EEAD4]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom User Summary & Logout */}
        <div className="p-3 border-t border-white/10 space-y-2 shrink-0 bg-[#001136]/60">
          {!collapsed && (
            <div className="px-2 py-1.5">
              <p className="text-xs font-semibold text-white truncate">{userName}</p>
              <p className="text-[11px] text-slate-300/80 truncate mt-0.5">
                <span>{ROLE_LABELS[role]}</span>
                {employeeNumber && (
                  <>
                    <span className="mx-1.5">·</span>
                    <span className="font-mono tabular-nums text-[#7EC4FF]">{employeeNumber}</span>
                  </>
                )}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={onSignOut}
            title={collapsed ? 'تسجيل الخروج' : undefined}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-rose-500/20 hover:text-rose-200 transition-colors ${
              collapsed ? 'justify-center' : ''
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>تسجيل الخروج</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Contextual Top Bar with Signature Saudi Energy Flow Hairline */}
        <header className="no-print sticky top-0 z-30 bg-white/95 dark:bg-[#0A1736]/95 backdrop-blur border-b border-[#DCE5F2] dark:border-[#182B54]">
          <div aria-hidden="true" className="h-[3px] w-full se-flow-bar" />
          <div className="h-[61px] px-4 sm:px-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="فتح القائمة"
                className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#DCE5F2] dark:border-[#1E3566] text-[#001F5E] dark:text-slate-200"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-[#63769B] dark:text-slate-400">
                  <span className="truncate">السعودية للطاقة</span>
                  <span aria-hidden="true">/</span>
                  <span className="text-[#001F5E] dark:text-slate-100 font-semibold truncate">
                    {currentItem?.label}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onSelectSection('notifications')}
                aria-label="الإشعارات"
                title="الإشعارات"
                className="group relative inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#DCE5F2] dark:border-[#1E3566] text-[#526484] dark:text-slate-200 hover:bg-[#EDF3FC] dark:hover:bg-[#11234A] transition-colors"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -left-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-mono tabular-nums font-bold flex items-center justify-center">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
                <span
                  role="tooltip"
                  className="pointer-events-none absolute top-full mt-2 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-md bg-[#001542] text-white text-[11px] font-medium whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity shadow-md z-50"
                >
                  الإشعارات
                </span>
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'التبديل للوضع الفاتح' : 'التبديل للوضع الداكن'}
                title={theme === 'dark' ? 'الوضع الفاتح' : 'الوضع الداكن'}
                className="group relative inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#DCE5F2] dark:border-[#1E3566] text-[#526484] dark:text-slate-200 hover:bg-[#EDF3FC] dark:hover:bg-[#11234A] transition-colors"
              >
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4 text-amber-400" />
                ) : (
                  <Moon className="w-4 h-4 text-[#001F5E]" />
                )}
                <span
                  role="tooltip"
                  className="pointer-events-none absolute top-full mt-2 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-md bg-[#001542] text-white text-[11px] font-medium whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity shadow-md z-50"
                >
                  {theme === 'dark' ? 'الوضع الفاتح' : 'الوضع الداكن'}
                </span>
              </button>
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
