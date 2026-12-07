import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  ChevronDown,
  ChevronLeft,
  Clock,
  LogOut,
  Menu,
  Settings,
  Shield,
} from 'lucide-react';
import { AuthUser } from '../../types/supermarket';
import {
  getDefaultRoutePath,
  getRouteMetaByPath,
} from '../../routes/routeConfig';

interface AlertItem {
  id: string;
  title: string;
  subtitle: string;
  kind: 'low_stock' | 'expiry';
}

interface TopHeaderTabProps {
  onOpenMobileMenu: () => void;
  currentUser: AuthUser;
  hasPermission: (permission: string) => boolean;
  alerts: AlertItem[];
  onSignOut: () => void;
}

const ROLE_LABELS: Record<string, string> = {
  owner: 'Owner / Super Admin',
  admin: 'Store Admin',
  cashier: 'Cashier',
  inventory_staff: 'Inventory Staff',
};

export const TopHeaderTab: React.FC<TopHeaderTabProps> = ({
  onOpenMobileMenu,
  currentUser,
  hasPermission,
  alerts,
  onSignOut,
}) => {
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const location = useLocation();
  const navigate = useNavigate();

  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const defaultPath = getDefaultRoutePath(hasPermission);
  const matchedRoute = getRouteMetaByPath(location.pathname);
  const title = matchedRoute?.title ?? 'Fresh Mart POS';
  const canGoBack = location.pathname !== defaultPath;

  const handleGoBack = () => {
    if (location.key !== 'default' && canGoBack) {
      navigate(-1);
    } else {
      navigate(defaultPath);
    }
  };

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    setNotifOpen(false);
    setProfileOpen(false);
  }, [location.pathname]);

  const initial = (currentUser.name || currentUser.email || 'U')
    .trim()
    .charAt(0)
    .toUpperCase();

  return (
    <div className="relative flex items-end justify-between gap-2">
      {/* Left: Signature Raised Folder-Tab Header seamlessly joined to the white panel */}
      <div className="relative flex min-w-0 items-end">
        <div className="relative z-10 flex h-[52px] min-w-0 items-center gap-2 rounded-t-[20px] bg-white pl-3 pr-4 pt-0.5 sm:h-[60px] sm:min-w-[204px] sm:gap-3 sm:rounded-t-[24px] sm:pl-5 sm:pr-7 sm:pt-1">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-700 hover:bg-slate-200 active:scale-95 lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={handleGoBack}
            title={canGoBack ? 'Go back' : 'Back to workspace'}
            aria-label={canGoBack ? 'Go back' : 'Back to workspace'}
            className={`${
              canGoBack ? 'flex' : 'hidden sm:flex'
            } h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1C1D22] text-white transition-transform duration-150 hover:scale-105 hover:bg-[#2C2E36] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500`}
          >
            <ChevronLeft
              className="h-4 w-4 -translate-x-[0.5px]"
              strokeWidth={2.2}
            />
          </button>

          <h1 className="truncate text-[14px] font-semibold tracking-[-0.01em] text-[#1D1F28] whitespace-nowrap sm:text-[15.5px]">
            {title}
          </h1>
        </div>

        {/* Smooth Concave Fillet Connector */}
        <svg
          width="38"
          height="38"
          viewBox="0 0 38 38"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="relative -ml-[1px] h-6 w-6 shrink-0 select-none sm:h-[38px] sm:w-[38px]"
          aria-hidden="true"
        >
          <path d="M0 0 C0 24 14 38 38 38 L0 38 Z" fill="#FFFFFF" />
        </svg>
      </div>

      {/* Right: Floating Alerts Bell & Account Selector */}
      <div className="mb-2 flex shrink-0 items-center gap-2 pr-0.5 sm:mb-3 sm:gap-3 sm:pr-1">
        {/* Low Stock & Expiry Alerts Bell */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => {
              setNotifOpen((prev) => !prev);
              setProfileOpen(false);
            }}
            aria-label="Store alerts"
            aria-expanded={notifOpen}
            className="relative flex h-9 w-9 items-center justify-center rounded-full bg-white shadow-[0_4px_14px_rgba(91,115,171,0.12)] transition-all duration-150 hover:shadow-[0_6px_18px_rgba(91,115,171,0.2)] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:h-10 sm:w-10"
          >
            <Bell
              className="h-[17px] w-[17px] fill-[#F59E0B] text-[#F59E0B] sm:h-[18px] sm:w-[18px]"
              strokeWidth={1.8}
            />
            {alerts.length > 0 && (
              <span className="absolute right-1.5 top-1.5 flex h-2 w-2 rounded-full bg-[#EF4444] ring-2 ring-white sm:right-2 sm:top-2" />
            )}
          </button>

          {notifOpen && (
            <div className="fixed inset-x-3 top-[64px] z-40 rounded-[20px] border border-slate-200/80 bg-white p-3.5 shadow-[0_16px_40px_rgba(30,41,59,0.16)] sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-[330px]">
              <div className="mb-2.5 flex items-center justify-between px-1">
                <span className="text-[13px] font-semibold text-slate-800">
                  Store Alerts ({alerts.length})
                </span>
                {hasPermission('inventory:view') && (
                  <Link
                    to="/inventory"
                    onClick={() => setNotifOpen(false)}
                    className="text-[11.5px] font-medium text-[#4A6CF7] hover:text-indigo-700"
                  >
                    Open Inventory
                  </Link>
                )}
              </div>

              {alerts.length === 0 ? (
                <p className="py-6 text-center text-[12.5px] text-slate-400">
                  All stock levels and batch expiries look healthy.
                </p>
              ) : (
                <div className="flex max-h-[55vh] flex-col divide-y divide-slate-100 overflow-y-auto sm:max-h-[280px]">
                  {alerts.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-start gap-2.5 rounded-xl px-2 py-2.5 hover:bg-slate-50"
                    >
                      <span
                        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                          item.kind === 'expiry'
                            ? 'bg-rose-50 text-rose-600'
                            : 'bg-amber-50 text-amber-600'
                        }`}
                      >
                        {item.kind === 'expiry' ? (
                          <Clock className="h-3.5 w-3.5" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[12.5px] font-semibold text-slate-800">
                          {item.title}
                        </p>
                        <p className="mt-0.5 text-[11.5px] text-slate-500">
                          {item.subtitle}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* User Profile Pill */}
        <div className="relative" ref={profileRef}>
          <button
            type="button"
            onClick={() => {
              setProfileOpen((prev) => !prev);
              setNotifOpen(false);
            }}
            aria-label="Account menu"
            aria-expanded={profileOpen}
            className="flex h-9 items-center gap-1 rounded-full bg-white px-3 shadow-[0_4px_14px_rgba(91,115,171,0.12)] transition-all duration-150 hover:shadow-[0_6px_18px_rgba(91,115,171,0.2)] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:h-10 sm:gap-1.5 sm:px-4"
          >
            <span className="text-[13px] font-semibold text-[#1D1F28] sm:text-[13.5px]">
              {initial}
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 text-slate-500 transition-transform duration-150 ${
                profileOpen ? 'rotate-180' : ''
              }`}
              strokeWidth={2.2}
            />
          </button>

          {profileOpen && (
            <div className="absolute right-0 top-11 z-40 w-[min(250px,calc(100vw-24px))] rounded-[20px] border border-slate-200/80 bg-white p-2 shadow-[0_16px_40px_rgba(30,41,59,0.16)] sm:top-12">
              <div className="border-b border-slate-100 px-3 py-2.5">
                <p className="truncate text-[13px] font-semibold text-slate-800">
                  {currentUser.name}
                </p>
                <p className="truncate text-[11.5px] text-slate-500">
                  {currentUser.email}
                </p>
                <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[#4E6EF2]">
                  <Shield className="h-3 w-3" />
                  {ROLE_LABELS[currentUser.role] || currentUser.role}
                </p>
              </div>
              <div className="mt-1 flex flex-col gap-0.5">
                {(hasPermission('settings:manage') ||
                  hasPermission('users:manage') ||
                  hasPermission('reports:financial')) && (
                  <Link
                    to="/reports"
                    onClick={() => setProfileOpen(false)}
                    className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[12.5px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Settings className="h-3.5 w-3.5 text-slate-400" />
                    {hasPermission('settings:manage')
                      ? 'Store Settings & Staff'
                      : 'Reports & Expenses'}
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen(false);
                    onSignOut();
                  }}
                  className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[12.5px] font-medium text-rose-600 hover:bg-rose-50"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
