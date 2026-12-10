import React from 'react';
import { CheckCircle2, Clock, XCircle, RotateCcw, Ban } from 'lucide-react';
import { LeaveStatus, UserRole } from '../types';

export const STATUS_META: Record<
  LeaveStatus,
  { label: string; textClass: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  pending: {
    label: 'قيد الانتظار',
    textClass: 'text-amber-700 dark:text-amber-400',
    Icon: Clock,
  },
  approved: {
    label: 'معتمد',
    textClass: 'text-emerald-700 dark:text-emerald-400',
    Icon: CheckCircle2,
  },
  rejected: {
    label: 'مرفوض',
    textClass: 'text-rose-700 dark:text-rose-400',
    Icon: XCircle,
  },
  returned: {
    label: 'معاد للتعديل',
    textClass: 'text-sky-700 dark:text-sky-400',
    Icon: RotateCcw,
  },
  cancelled: {
    label: 'ملغى',
    textClass: 'text-slate-500 dark:text-slate-400',
    Icon: Ban,
  },
};

export const ROLE_LABELS: Record<UserRole, string> = {
  employee: 'موظف',
  manager: 'مدير مباشر',
  admin: 'مسؤول النظام والمدير المباشر',
};

export const StatusLabel: React.FC<{ status: LeaveStatus }> = ({ status }) => {
  const meta = STATUS_META[status] ?? STATUS_META.pending;
  const Icon = meta.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${meta.textClass}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{meta.label}</span>
    </span>
  );
};
