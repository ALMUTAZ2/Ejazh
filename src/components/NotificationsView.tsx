import React, { useState } from 'react';
import { Bell, CheckCheck, Check } from 'lucide-react';
import { AppNotification } from '../types';
import { markAllNotificationsRead, markNotificationRead } from '../services/firestoreService';
import { formatArabicDateTime } from '../utils/leaveCalculator';
import { useToast } from '../context/ToastContext';

interface NotificationsViewProps {
  notifications: AppNotification[];
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({ notifications }) => {
  const { showToast } = useToast();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [busy, setBusy] = useState(false);

  const unreadIds = notifications.filter((n) => !n.isRead).map((n) => n.id);
  const displayed = filter === 'unread' ? notifications.filter((n) => !n.isRead) : notifications;

  const handleMarkAll = async () => {
    setBusy(true);
    try {
      await markAllNotificationsRead(unreadIds);
      showToast('تم تحديد جميع الإشعارات كمقروءة', 'success');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#001F5E] dark:text-white">مركز الإشعارات</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            متابعة إشعارات الطلبات والموافقات والرفض وإعادة التعديل والتنبيهات الإدارية.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                filter === 'all'
                  ? 'bg-white dark:bg-[#061129] text-[#001F5E] dark:text-white shadow-sm font-semibold'
                  : 'text-slate-500'
              }`}
            >
              الكل ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('unread')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                filter === 'unread'
                  ? 'bg-white dark:bg-[#061129] text-[#001F5E] dark:text-white shadow-sm font-semibold'
                  : 'text-slate-500'
              }`}
            >
              غير مقروء ({unreadIds.length})
            </button>
          </div>

          {unreadIds.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={handleMarkAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#001F5E] dark:bg-[#0070F3] text-white text-xs font-semibold disabled:opacity-60 whitespace-nowrap"
            >
              <CheckCheck className="w-4 h-4" />
              <span>قراءة الكل</span>
            </button>
          )}
        </div>
      </div>

      <div className="bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
        {displayed.length === 0 ? (
          <div className="p-12 text-center space-y-2 text-slate-500 dark:text-slate-400">
            <Bell className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
            <p className="text-sm">لا توجد إشعارات في هذه القائمة حالياً.</p>
          </div>
        ) : (
          displayed.map((n) => (
            <div
              key={n.id}
              className={`p-4 sm:p-5 flex items-start justify-between gap-4 ${
                !n.isRead ? 'bg-[#0070F3]/[0.04] dark:bg-[#0070F3]/[0.08]' : ''
              }`}
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-[#001F5E] dark:text-white">{n.title}</h3>
                  {!n.isRead && (
                    <span className="text-[11px] font-semibold text-[#005BC5] dark:text-[#4DA6FF]">
                      · غير مقروء
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {n.message}
                </p>
                <p className="text-[11px] text-slate-400">
                  {formatArabicDateTime(n.createdAt?.toDate())}
                </p>
              </div>
              {!n.isRead && (
                <button
                  type="button"
                  onClick={() => markNotificationRead(n.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>تمت القراءة</span>
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
