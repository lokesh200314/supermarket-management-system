import React from 'react';
import { BarChart3, Boxes, ScanBarcode, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { AppLogo } from '../common/AppLogo';

export const SignInScreen: React.FC = () => {
  const { signInWithGoogle, authError, loading } = useAuth();

  return (
    <div className="flex min-h-dvh w-full items-center justify-center overflow-y-auto p-3 sm:p-6">
      <div className="grid w-full max-w-[960px] overflow-hidden rounded-[24px] bg-white shadow-[0_20px_60px_rgba(91,115,171,0.16)] sm:rounded-[28px] md:grid-cols-12">
        {/* Left Brand Panel */}
        <div className="flex flex-col justify-between bg-gradient-to-br from-[#5879FA] via-[#6C8AF8] to-[#98B4FF] p-6 text-white sm:p-10 md:col-span-5">
          <div>
            <div className="flex items-center gap-3">
              <AppLogo size={36} variant="light" />
              <div className="leading-tight">
                <span className="block text-[15px] font-bold tracking-[0.08em]">
                  FRESH MART
                </span>
                <span className="block text-[11px] font-medium text-white/80">
                  Supermarket POS
                </span>
              </div>
            </div>

            <h1 className="mt-5 text-[22px] font-bold leading-tight tracking-[-0.02em] text-balance sm:mt-8 sm:text-[28px]">
              Single-Store Supermarket POS & Inventory Suite
            </h1>
            <p className="mt-2.5 text-[13px] leading-relaxed text-white/85 sm:mt-3 sm:text-[13.5px]">
              Fast barcode billing, Indian GST tax invoices, live stock ledger with batch expiry tracking, purchasing, and role-based store control.
            </p>
          </div>

          <div className="mt-6 hidden space-y-3 text-[12.5px] text-white/90 sm:block md:mt-10">
            <div className="flex items-center gap-2.5">
              <ScanBarcode className="h-4 w-4 shrink-0" />
              <span>USB barcode checkout with Cash, UPI & Card split tender</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Boxes className="h-4 w-4 shrink-0" />
              <span>Real-time stock ledger, low-stock & expiry alerts</span>
            </div>
            <div className="flex items-center gap-2.5">
              <BarChart3 className="h-4 w-4 shrink-0" />
              <span>CGST/SGST summaries, returns, expenses & gross margin</span>
            </div>
          </div>
        </div>

        {/* Right Sign-In Panel */}
        <div className="flex flex-col justify-center p-6 sm:p-12 md:col-span-7">
          <div className="mx-auto w-full max-w-[360px]">
            <div className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EEF3FF] text-[#4E6EF2]">
              <ShieldCheck className="h-5 w-5" />
            </div>

            <h2 className="text-[20px] font-bold tracking-[-0.02em] text-[#1D1F28] sm:text-[22px]">
              Staff Sign In
            </h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500">
              Sign in with your Google account to access POS billing, inventory operations, and store reports according to your assigned role.
            </p>

            {authError && (
              <div className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-[12.5px] font-medium text-rose-700">
                {authError}
              </div>
            )}

            <button
              type="button"
              disabled={loading}
              onClick={signInWithGoogle}
              className="mt-6 flex h-12 w-full items-center justify-center gap-3 rounded-full bg-[#18181B] px-5 text-[14px] font-medium text-white shadow-[0_6px_20px_rgba(24,24,27,0.18)] transition-all duration-150 hover:bg-[#27272A] active:scale-[0.99] disabled:opacity-60 sm:mt-7 sm:text-[13.5px]"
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
              <span>{loading ? 'Signing in...' : 'Continue with Google'}</span>
            </button>

            <p className="mt-5 text-center text-[11.5px] text-slate-400 sm:mt-6">
              Protected by role-based access control · Owner, Admin, Cashier & Inventory Staff
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
