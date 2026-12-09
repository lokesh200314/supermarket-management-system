import React, { useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
} from 'lucide-react';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: string;
  variant: ToastVariant;
  message: string;
  duration: number;
  createdAt: number;
}

type Listener = () => void;

const MAX_TOASTS = 4;
const DEDUP_WINDOW_MS = 800;

let toasts: ToastItem[] = [];
const listeners = new Set<Listener>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();

function emit() {
  listeners.forEach((fn) => fn());
}

function dismissToast(id?: string) {
  if (!id) {
    timers.forEach((t) => clearTimeout(t));
    timers.clear();
    if (toasts.length > 0) {
      toasts = [];
      emit();
    }
    return;
  }

  const timer = timers.get(id);
  if (timer) {
    clearTimeout(timer);
    timers.delete(id);
  }
  const next = toasts.filter((t) => t.id !== id);
  if (next.length !== toasts.length) {
    toasts = next;
    emit();
  }
}

function scheduleDismiss(item: ToastItem) {
  const existing = timers.get(item.id);
  if (existing) clearTimeout(existing);
  if (item.duration <= 0) return;
  const timer = setTimeout(() => {
    dismissToast(item.id);
  }, item.duration);
  timers.set(item.id, timer);
}

function pauseDismiss(id: string) {
  const timer = timers.get(id);
  if (timer) {
    clearTimeout(timer);
    timers.delete(id);
  }
}

function resumeDismiss(item: ToastItem) {
  if (toasts.some((t) => t.id === item.id)) {
    scheduleDismiss({ ...item, duration: Math.min(item.duration, 2500) });
  }
}

function pushToast(
  variant: ToastVariant,
  rawMessage: string,
  duration?: number
): string {
  const message = rawMessage.trim();
  if (!message) return '';

  const now = Date.now();
  const duplicate = toasts.find(
    (t) =>
      t.variant === variant &&
      t.message === message &&
      now - t.createdAt < DEDUP_WINDOW_MS
  );
  if (duplicate) {
    return duplicate.id;
  }

  const resolvedDuration =
    duration ?? (variant === 'error' || variant === 'warning' ? 5200 : 3800);
  const id = `toast-${now}-${Math.random().toString(36).slice(2, 7)}`;
  const item: ToastItem = {
    id,
    variant,
    message,
    duration: resolvedDuration,
    createdAt: now,
  };

  const trimmed = [...toasts, item];
  if (trimmed.length > MAX_TOASTS) {
    const dropped = trimmed.slice(0, trimmed.length - MAX_TOASTS);
    dropped.forEach((d) => {
      const t = timers.get(d.id);
      if (t) clearTimeout(t);
      timers.delete(d.id);
    });
    toasts = trimmed.slice(-MAX_TOASTS);
  } else {
    toasts = trimmed;
  }

  emit();
  scheduleDismiss(item);
  return id;
}

export const toast = {
  success: (message: string, duration?: number) =>
    pushToast('success', message, duration),
  error: (message: string, duration?: number) =>
    pushToast('error', message, duration),
  warning: (message: string, duration?: number) =>
    pushToast('warning', message, duration),
  info: (message: string, duration?: number) =>
    pushToast('info', message, duration),
  dismiss: (id?: string) => dismissToast(id),
};

function subscribe(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return toasts;
}

const VARIANT_META: Record<
  ToastVariant,
  {
    title: string;
    cardClass: string;
    titleClass: string;
    iconBoxClass: string;
    barClass: string;
    Icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  }
> = {
  success: {
    title: 'Success',
    cardClass:
      'border-emerald-200/80 bg-gradient-to-br from-emerald-50/90 via-white/95 to-white',
    titleClass: 'text-emerald-700',
    iconBoxClass:
      'bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-[0_6px_14px_-3px_rgba(16,185,129,0.5)]',
    barClass: 'bg-gradient-to-r from-emerald-500 to-teal-400',
    Icon: CheckCircle2,
  },
  error: {
    title: 'Action Failed',
    cardClass:
      'border-rose-200/80 bg-gradient-to-br from-rose-50/90 via-white/95 to-white',
    titleClass: 'text-rose-700',
    iconBoxClass:
      'bg-gradient-to-br from-rose-500 to-red-600 text-white shadow-[0_6px_14px_-3px_rgba(244,63,94,0.5)]',
    barClass: 'bg-gradient-to-r from-rose-500 to-red-400',
    Icon: AlertCircle,
  },
  warning: {
    title: 'Attention',
    cardClass:
      'border-amber-200/80 bg-gradient-to-br from-amber-50/90 via-white/95 to-white',
    titleClass: 'text-amber-700',
    iconBoxClass:
      'bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-[0_6px_14px_-3px_rgba(245,158,11,0.5)]',
    barClass: 'bg-gradient-to-r from-amber-500 to-orange-400',
    Icon: AlertTriangle,
  },
  info: {
    title: 'Update',
    cardClass:
      'border-slate-200/90 bg-gradient-to-br from-slate-50/95 via-white/95 to-white',
    titleClass: 'text-slate-700',
    iconBoxClass:
      'bg-gradient-to-br from-[#2B2B2B] to-slate-800 text-white shadow-[0_6px_14px_-3px_rgba(15,23,42,0.4)]',
    barClass: 'bg-gradient-to-r from-slate-700 to-slate-500',
    Icon: Info,
  },
};

export const Toaster: React.FC = () => {
  const items = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      aria-live="polite"
      aria-relevant="additions removals"
      className="pointer-events-none fixed inset-x-3 top-3 z-[10000] flex flex-col gap-2.5 sm:inset-x-auto sm:top-4 sm:right-4 sm:w-[376px]"
    >
      <AnimatePresence initial={false}>
        {items.map((item) => {
          const { title, cardClass, titleClass, iconBoxClass, barClass, Icon } =
            VARIANT_META[item.variant];
          const isPaused = hoveredId === item.id;
          return (
            <motion.div
              key={item.id}
              layout
              role={item.variant === 'error' ? 'alert' : 'status'}
              initial={{ opacity: 0, y: -16, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24, scale: 0.95 }}
              transition={{
                type: 'spring',
                stiffness: 420,
                damping: 30,
                mass: 0.8,
              }}
              onMouseEnter={() => {
                setHoveredId(item.id);
                pauseDismiss(item.id);
              }}
              onMouseLeave={() => {
                setHoveredId((prev) => (prev === item.id ? null : prev));
                resumeDismiss(item);
              }}
              className={`pointer-events-auto relative overflow-hidden rounded-[18px] border px-3.5 py-3 shadow-[0_18px_40px_-12px_rgba(15,23,42,0.22),0_4px_12px_-2px_rgba(15,23,42,0.06)] ring-1 ring-slate-900/5 backdrop-blur-xl ${cardClass}`}
            >
              <div className="flex items-start gap-3">
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${iconBoxClass}`}
                >
                  <Icon className="h-[18px] w-[18px]" strokeWidth={2.2} />
                </span>

                <div className="min-w-0 flex-1 pt-0.5">
                  <p
                    className={`text-[11px] font-bold tracking-wide uppercase ${titleClass}`}
                  >
                    {title}
                  </p>
                  <p className="mt-0.5 text-[12.5px] leading-snug font-medium text-slate-700">
                    {item.message}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => toast.dismiss(item.id)}
                  aria-label="Close notification"
                  className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-900/5 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {item.duration > 0 && (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-slate-900/[0.04]">
                  <div
                    className={`h-full w-full origin-left ${barClass}`}
                    style={{
                      animation: `toast-progress ${item.duration}ms linear forwards`,
                      animationPlayState: isPaused ? 'paused' : 'running',
                    }}
                  />
                </div>
              )}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>,
    document.body
  );
};
