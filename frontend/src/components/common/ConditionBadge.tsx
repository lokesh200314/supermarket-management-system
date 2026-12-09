import React from 'react';
import { ConditionCode } from '../../types/supermarket';

const CONDITION_STYLES: Record<
  ConditionCode,
  { label: string; badgeClass: string; dotClass: string }
> = {
  GOOD: {
    label: 'Good Quality',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    dotClass: 'bg-emerald-500',
  },
  DAMAGED: {
    label: 'Damaged',
    badgeClass: 'border-rose-200 bg-rose-50 text-rose-700',
    dotClass: 'bg-rose-500',
  },
  EXPIRED: {
    label: 'Expired',
    badgeClass: 'border-red-300 bg-red-100/90 text-red-900',
    dotClass: 'bg-red-800',
  },
  NEAR_EXPIRY: {
    label: 'Near Expiry',
    badgeClass: 'border-orange-200 bg-orange-50 text-orange-700',
    dotClass: 'bg-orange-500',
  },
  QUARANTINE: {
    label: 'Quarantine',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    dotClass: 'bg-amber-500',
  },
  RETURNED: {
    label: 'Returned',
    badgeClass: 'border-sky-200 bg-sky-50 text-sky-700',
    dotClass: 'bg-sky-500',
  },
};

export const ConditionBadge: React.FC<{
  code: ConditionCode | string;
  label?: string;
  className?: string;
}> = ({ code, label, className = '' }) => {
  const style =
    CONDITION_STYLES[code as ConditionCode] ?? {
      label: label || code,
      badgeClass: 'border-slate-200 bg-slate-100 text-slate-700',
      dotClass: 'bg-slate-400',
    };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${style.badgeClass} ${className}`}
    >
      <span
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${style.dotClass}`}
        aria-hidden="true"
      />
      <span>{label || style.label}</span>
    </span>
  );
};
