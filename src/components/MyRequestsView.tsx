import React, { useMemo, useState } from 'react';
import { Search, Ban, Pencil, CalendarPlus } from 'lucide-react';
import { LeaveRequest, LeaveStatus } from '../types';
import { formatArabicDate, formatArabicDateTime } from '../utils/leaveCalculator';
import { StatusLabel } from './StatusText';
import { ActorMeta, cancelLeaveRequest } from '../services/firestoreService';
import { parseFirestoreErrorMessage } from '../lib/firebase';
import { useToast } from '../context/ToastContext';

interface MyRequestsViewProps {
  requests: LeaveRequest[];
  actor: ActorMeta;
  isAdmin: boolean;
  onEditReturned: (req: LeaveRequest) => void;
  onNewRequest: () => void;
}

const FILTER_TABS: { id: 'all' | LeaveStatus; label: string }[] = [
  { id: 'all', label: 'الكل' },
  { id: 'pending', label: 'قيد الانتظار' },
  { id: 'approved', label: 'معتمد' },
  { id: 'returned', label: 'معاد للتعديل' },
  { id: 'rejected', label: 'مرفوض' },
  { id: 'cancelled', label: 'ملغى' },
];

export const MyRequestsView: React.FC<MyRequestsViewProps> = ({
  requests,
  actor,
  isAdmin,
  onEditReturned,
  onNewRequest,
}) => {
  const { showToast } = useToast();
  const [statusFilter, setStatusFilter] = useState<'all' | LeaveStatus>('all');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return requests.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          r.requestNumber.toLowerCase().includes(q) ||
          r.leaveTypeName.toLowerCase().includes(q) ||
          r.startDate.includes(q) ||
          r.notes.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [requests, statusFilter, search]);

  const handleCancel = async (req: LeaveRequest) => {
    setBusyId(req.id);
    try {
      await cancelLeaveRequest({
        requestId: req.id,
        actor,
        isAdminActor: isAdmin,
      });
      showToast('تم إلغاء الطلب بنجاح', 'success', `تم إلغاء الطلب رقم ${req.requestNumber}`);
    } catch (err) {
      showToast('تعذر إلغاء الطلب', 'error', parseFirestoreErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#001F5E] dark:text-white">سجل إجازاتي</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            متابعة حالة جميع الطلبات المقدمة وإلغاء الطلبات المعلقة أو تعديل المعادة.
          </p>
        </div>
        <button
          type="button"
          onClick={onNewRequest}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#001F5E] dark:bg-[#0070F3] text-white text-xs font-semibold hover:opacity-95 whitespace-nowrap"
        >
          <CalendarPlus className="w-4 h-4" />
          <span>طلب إجازة جديد</span>
        </button>
      </div>

      {/* Filters Bar */}
      <div className="bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#061129]">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                statusFilter === tab.id
                  ? 'bg-white dark:bg-[#0A1736] text-[#001F5E] dark:text-white shadow-sm font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#001F5E] dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث برقم الطلب أو النوع..."
            className="w-full pr-9 pl-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#061129] text-xs text-[#001F5E] dark:text-white focus:ring-2 focus:ring-[#0070F3] focus:outline-none"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-[#0A1736] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500 dark:text-slate-400">
            لا توجد طلبات إجازة مطابقة لخيارات التصفية الحالية.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-[#061129] border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="px-4 py-3 font-medium">رقم الطلب</th>
                  <th className="px-4 py-3 font-medium">نوع الإجازة</th>
                  <th className="px-4 py-3 font-medium">من — إلى</th>
                  <th className="px-4 py-3 font-medium">الأيام (المخصومة)</th>
                  <th className="px-4 py-3 font-medium">الرصيد (قبل / بعد)</th>
                  <th className="px-4 py-3 font-medium">تاريخ التقديم</th>
                  <th className="px-4 py-3 font-medium">الحالة</th>
                  <th className="px-4 py-3 font-medium">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((req) => (
                  <tr key={req.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3.5 font-mono tabular-nums text-xs font-semibold text-[#001F5E] dark:text-white whitespace-nowrap">
                      {req.requestNumber}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-700 dark:text-slate-200">
                      <div>{req.leaveTypeName}</div>
                      {req.rejectionReason && (
                        <div className="text-[11px] text-rose-600 dark:text-rose-400 mt-0.5 max-w-xs">
                          السبب: {req.rejectionReason}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {formatArabicDate(req.startDate)} — {formatArabicDate(req.endDate)}
                    </td>
                    <td className="px-4 py-3.5 font-mono tabular-nums text-xs text-[#001F5E] dark:text-slate-200 whitespace-nowrap">
                      {req.totalCalendarDays} ({req.deductedDays})
                    </td>
                    <td className="px-4 py-3.5 font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {req.balanceBefore} / {req.balanceAfter}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatArabicDateTime(req.submittedAt?.toDate())}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusLabel status={req.status} />
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        {req.status === 'returned' && (
                          <button
                            type="button"
                            onClick={() => onEditReturned(req)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-sky-600 text-white text-xs font-medium hover:bg-sky-700"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>تعديل</span>
                          </button>
                        )}
                        {(req.status === 'pending' || req.status === 'returned') && (
                          <button
                            type="button"
                            disabled={busyId === req.id}
                            onClick={() => handleCancel(req)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400 text-xs font-medium hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50"
                          >
                            <Ban className="w-3 h-3" />
                            <span>{busyId === req.id ? 'جاري الإلغاء...' : 'إلغاء'}</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
