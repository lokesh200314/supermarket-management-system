import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  PowerOff,
  Trash2,
  X,
} from 'lucide-react';

export type ConfirmModalTone = 'danger' | 'warning' | 'primary';

export interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  warningNote?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmModalTone;
  icon?: 'trash' | 'deactivate' | 'warning' | 'approve';
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

const TONE_STYLES: Record<
  ConfirmModalTone,
  {
    iconBg: string;
    iconText: string;
    confirmBtn: string;
    noteBox: string;
  }
> = {
  danger: {
    iconBg: 'bg-rose-50 ring-1 ring-rose-100',
    iconText: 'text-rose-600',
    confirmBtn:
      'bg-rose-600 text-white hover:bg-rose-700 shadow-sm shadow-rose-200',
    noteBox: 'border-rose-100 bg-rose-50/70 text-rose-700',
  },
  warning: {
    iconBg: 'bg-amber-50 ring-1 ring-amber-100',
    iconText: 'text-amber-600',
    confirmBtn:
      'bg-amber-600 text-white hover:bg-amber-700 shadow-sm shadow-amber-200',
    noteBox: 'border-amber-100 bg-amber-50/70 text-amber-800',
  },
  primary: {
    iconBg: 'bg-indigo-50 ring-1 ring-indigo-100',
    iconText: 'text-[#4E60FA]',
    confirmBtn:
      'bg-[#1D1F28] text-white hover:bg-slate-800 shadow-sm shadow-slate-200',
    noteBox: 'border-indigo-100 bg-indigo-50/60 text-indigo-800',
  },
};

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  open,
  title,
  description,
  warningNote,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'primary',
  icon,
  loading = false,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, loading, onCancel]);

  if (!open || typeof document === 'undefined') return null;

  const style = TONE_STYLES[tone];
  const resolvedIcon =
    icon ??
    (tone === 'danger'
      ? 'trash'
      : tone === 'warning'
        ? 'warning'
        : 'approve');

  const IconComponent =
    resolvedIcon === 'trash'
      ? Trash2
      : resolvedIcon === 'deactivate'
        ? PowerOff
        : resolvedIcon === 'warning'
          ? AlertTriangle
          : CheckCircle2;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/40 p-0 backdrop-blur-[2px] transition-opacity sm:items-center sm:p-4"
      onClick={() => {
        if (!loading) onCancel();
      }}
    >
      <div
        className="w-full max-w-[430px] rounded-t-[26px] border border-slate-100 bg-white p-5 shadow-2xl sm:rounded-[26px] sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3.5">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${style.iconBg} ${style.iconText}`}
            >
              <IconComponent className="h-5 w-5" />
            </div>
            <div>
              <h3
                id="confirm-modal-title"
                className="text-[16px] font-bold leading-snug text-[#1D1F28]"
              >
                {title}
              </h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-slate-600">
                {description}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            aria-label="Close modal"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {warningNote && (
          <div
            className={`mt-4 rounded-2xl border px-3.5 py-2.5 text-[12px] font-medium leading-relaxed ${style.noteBox}`}
          >
            {warningNote}
          </div>
        )}

        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:flex sm:justify-end">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="min-h-[42px] rounded-full border border-slate-200 bg-white px-4 py-2 text-[12.5px] font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50 sm:min-h-0"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`min-h-[42px] rounded-full px-5 py-2 text-[12.5px] font-semibold transition disabled:opacity-60 sm:min-h-0 ${style.confirmBtn}`}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
