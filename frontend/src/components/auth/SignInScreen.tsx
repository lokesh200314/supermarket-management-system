import React, { useState } from 'react';
import {
  BarChart3,
  Boxes,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ScanBarcode,
  ShieldCheck,
  Store,
} from 'lucide-react';
import storeShowcaseImg from '../../assets/fresh-mart-store.jpg';
import { useAuth } from '../../context/AuthContext';
import { AppLogo } from '../common/AppLogo';

export const SignInScreen: React.FC = () => {
  const {
    signInWithGoogle,
    signInWithEmail,
    authError,
    clearAuthError,
    loading,
    submitting,
  } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const busy = loading || submitting;
  const displayedError = formError || authError;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    clearAuthError();

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setFormError('Please enter your password.');
      return;
    }

    await signInWithEmail(trimmedEmail, password);
  };

  return (
    <div className="grid min-h-dvh w-full bg-white md:grid-cols-12">
      {/* Left Full-Height Store Showcase Panel */}
      <div className="relative flex min-h-[230px] flex-col justify-between overflow-hidden bg-[#DCE6FF] md:col-span-6 md:min-h-dvh lg:col-span-7">
        <img
          src={storeShowcaseImg}
          alt="Fresh Mart modern supermarket checkout counter and produce shelves"
          className="absolute inset-0 h-full w-full object-cover object-[50%_58%] md:object-center"
        />

        {/* Subtle top & bottom gradient scrims keeping the middle bright and crisp */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-[#111836]/45 via-[#111836]/15 to-transparent"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-60 bg-gradient-to-t from-[#111836]/90 via-[#192452]/55 to-transparent md:h-80"
          aria-hidden="true"
        />

        {/* Top Floating Glass Brand Pill */}
        <div className="relative z-10 flex items-center justify-between p-4 sm:p-6 lg:p-8">
          <div className="inline-flex items-center gap-3 rounded-2xl border border-white/35 bg-white/85 px-4 py-2.5 shadow-[0_8px_28px_rgba(15,23,42,0.12)] backdrop-blur-md">
            <AppLogo size={34} />
            <div className="leading-tight">
              <span className="block text-[14px] font-bold tracking-[0.08em] text-[#1D1F28]">
                FRESH MART
              </span>
              <span className="block text-[11px] font-medium text-slate-500">
                Supermarket POS
              </span>
            </div>
          </div>

          <div className="hidden items-center gap-2 rounded-full border border-white/30 bg-white/20 px-3.5 py-1.5 text-[11.5px] font-medium text-white backdrop-blur-md lg:inline-flex">
            <Store className="h-3.5 w-3.5" />
            <span>In-Store POS · India GST</span>
          </div>
        </div>

        {/* Bottom Frosted Feature Highlights */}
        <div className="relative z-10 hidden p-6 text-white md:block lg:p-10">
          <p className="inline-flex items-center rounded-full border border-white/25 bg-white/15 px-3.5 py-1 text-[11.5px] font-semibold tracking-wide text-white/95 backdrop-blur-md">
            Single-Store POS &amp; Inventory Suite
          </p>
          <h1 className="mt-3 max-w-[540px] text-[26px] font-bold leading-tight tracking-[-0.02em] text-white lg:text-[34px]">
            Smart Billing, Live Stock &amp; GST Control
          </h1>
          <p className="mt-2 max-w-[480px] text-[13.5px] leading-relaxed text-white/85">
            Fast USB barcode checkout, split tender payments, FIFO batch expiry
            tracking, and real-time store analytics in one unified workspace.
          </p>

          <div className="mt-5 grid max-w-[540px] grid-cols-3 gap-3 text-[12px]">
            <div className="flex items-center gap-2 rounded-xl border border-white/20 bg-white/14 px-3 py-2.5 text-white/95 backdrop-blur-md">
              <ScanBarcode className="h-4 w-4 shrink-0 text-[#93C5FD]" />
              <span className="truncate font-medium">Barcode POS</span>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-white/20 bg-white/14 px-3 py-2.5 text-white/95 backdrop-blur-md">
              <Boxes className="h-4 w-4 shrink-0 text-[#86EFAC]" />
              <span className="truncate font-medium">Batch &amp; Expiry</span>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-white/20 bg-white/14 px-3 py-2.5 text-white/95 backdrop-blur-md">
              <BarChart3 className="h-4 w-4 shrink-0 text-[#FDE68A]" />
              <span className="truncate font-medium">GST &amp; Reports</span>
            </div>
          </div>
        </div>
      </div>

      {/* Right Full-Height Sign-In Panel */}
      <div className="flex flex-col justify-between bg-white px-6 py-8 sm:px-12 sm:py-10 md:col-span-6 lg:col-span-5 lg:px-14">
        <div className="hidden items-center justify-end md:flex">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F4F6FC] px-3 py-1.5 text-[11.5px] font-medium text-slate-600">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            Store Portal Active
          </span>
        </div>

        <div className="mx-auto my-auto w-full max-w-[400px] py-4">
          <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EEF3FF] text-[#4E6EF2] shadow-xs">
            <ShieldCheck className="h-6 w-6" />
          </div>

          <h2 className="text-[24px] font-bold tracking-[-0.02em] text-[#1D1F28] sm:text-[26px]">
            Staff Sign In
          </h2>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-slate-500">
            Sign in with your email &amp; password or continue with your Google
            account.
          </p>

          {displayedError && (
            <div className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-[12.5px] font-medium text-rose-700">
              {displayedError}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
            <div>
              <label className="mb-1.5 block text-[12.5px] font-medium text-slate-700">
                Email Address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  autoComplete="email"
                  placeholder="staff@freshmart.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={busy}
                  className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-3.5 text-[14px] text-slate-800 outline-none transition focus:border-[#4E6EF2] focus:bg-white focus:ring-2 focus:ring-[#4E6EF2]/15 disabled:opacity-60"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-[12.5px] font-medium text-slate-700">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={busy}
                  className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-10 text-[14px] text-slate-800 outline-none transition focus:border-[#4E6EF2] focus:bg-white focus:ring-2 focus:ring-[#4E6EF2]/15 disabled:opacity-60"
                />
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="mt-1 flex h-12 w-full items-center justify-center rounded-full bg-gradient-to-r from-[#4E6EF2] to-[#6B8BFF] px-5 text-[14px] font-semibold text-white shadow-[0_8px_22px_rgba(78,110,242,0.3)] transition-all duration-150 hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-[12px] font-medium text-slate-400">
              or continue with
            </span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={signInWithGoogle}
            className="flex h-12 w-full items-center justify-center gap-3 rounded-full bg-[#18181B] px-5 text-[14px] font-medium text-white shadow-[0_6px_20px_rgba(24,24,27,0.16)] transition-all duration-150 hover:bg-[#27272A] active:scale-[0.99] disabled:opacity-60"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.29v3.09A12 12 0 0 0 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.29 14.29A7.2 7.2 0 0 1 4.91 12c0-.79.14-1.56.38-2.29V6.62H1.29a12 12 0 0 0 0 10.76l4-3.09z"
              />
              <path
                fill="#EA4335"
                d="M12 4.76c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.94 1.19 15.23 0 12 0A12 12 0 0 0 1.29 6.62l4 3.09C6.23 6.87 8.88 4.76 12 4.76z"
              />
            </svg>
            <span>
              {loading ? 'Checking session...' : 'Continue with Google'}
            </span>
          </button>
        </div>

        <p className="text-center text-[11.5px] text-slate-400">
          Protected by role-based access control · Owner, Admin, Cashier &amp;
          Inventory Staff
        </p>
      </div>
    </div>
  );
};
