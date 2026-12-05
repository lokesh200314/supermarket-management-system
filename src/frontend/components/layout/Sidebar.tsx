import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BarChart3,
  Boxes,
  LayoutGrid,
  Package,
  ReceiptText,
  ScanBarcode,
  Truck,
  X,
} from 'lucide-react';
import { NavSectionId } from '../../../shared/types/supermarket';
import { AppLogo } from '../common/AppLogo';

interface SidebarProps {
  storeName: string;
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId) => void;
  hasPermission: (permission: string) => boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: {
  id: NavSectionId;
  label: string;
  permissionsAny: string[];
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}[] = [
  { id: 'dashboard', label: 'Dashboard', permissionsAny: ['dashboard:view'], icon: LayoutGrid },
  { id: 'pos', label: 'POS Billing', permissionsAny: ['pos:checkout'], icon: ScanBarcode },
  { id: 'products', label: 'Products', permissionsAny: ['products:view'], icon: Package },
  { id: 'inventory', label: 'Inventory', permissionsAny: ['inventory:view'], icon: Boxes },
  { id: 'purchasing', label: 'Purchasing', permissionsAny: ['purchases:view'], icon: Truck },
  { id: 'sales', label: 'Sales & Returns', permissionsAny: ['sales:view'], icon: ReceiptText },
  {
    id: 'reports',
    label: 'Reports & Admin',
    permissionsAny: [
      'reports:financial',
      'expenses:manage',
      'users:manage',
      'settings:manage',
      'audit:view',
    ],
    icon: BarChart3,
  },
];

const INDICATOR_TRANSITION = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 34,
  mass: 0.8,
};

export const Sidebar: React.FC<SidebarProps> = ({
  storeName,
  activeSection,
  onSelectSection,
  hasPermission,
  mobileOpen,
  onCloseMobile,
}) => {
  const visibleItems = NAV_ITEMS.filter((item) =>
    item.permissionsAny.some((perm) => hasPermission(perm))
  );

  const renderAside = (variant: 'desktop' | 'mobile') => (
    <aside
      className={`flex h-full flex-col rounded-[24px] bg-white px-4 py-6 shadow-[0_10px_32px_rgba(91,115,171,0.08)] select-none sm:py-7 ${
        variant === 'mobile' ? 'w-[260px] max-w-[82vw]' : 'w-[228px]'
      }`}
    >
      {/* Brand Header */}
      <div className="mb-7 flex items-center justify-between px-1.5 sm:mb-9">
        <button
          type="button"
          onClick={() => {
            onSelectSection('dashboard');
            onCloseMobile();
          }}
          className="flex min-w-0 items-center gap-2.5 rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <AppLogo size={34} />
          <div className="min-w-0 leading-tight">
            <span className="block truncate text-[14px] font-bold tracking-[0.04em] text-[#1D1F28] whitespace-nowrap">
              FRESH MART
            </span>
            <span className="block truncate text-[10.5px] font-medium text-slate-400 whitespace-nowrap">
              Supermarket POS
            </span>
          </div>
        </button>

        {variant === 'mobile' && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation"
            className="flex h-10 w-10 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-800 lg:hidden"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        )}
      </div>

      {/* Navigation Links with fixed geometry & smooth spring pill */}
      <nav
        aria-label="Supermarket Navigation"
        className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-0.5"
      >
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                if (variant === 'mobile') onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`group relative flex min-h-[44px] w-full items-center gap-3 rounded-full p-1.5 pr-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                isActive ? '' : 'hover:bg-[#F4F6FC]'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId={`sidebar-pill-${variant}`}
                  transition={INDICATOR_TRANSITION}
                  className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-r from-[#5879FA] via-[#7A98FF] to-[#B0C6FF] shadow-[0_6px_18px_rgba(88,121,250,0.32)]"
                  aria-hidden="true"
                />
              )}

              <span className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center">
                {isActive && (
                  <motion.span
                    layoutId={`sidebar-icon-disc-${variant}`}
                    transition={INDICATOR_TRANSITION}
                    className="pointer-events-none absolute inset-0 rounded-full bg-white shadow-xs"
                    aria-hidden="true"
                  />
                )}
                <Icon
                  className={`relative z-10 h-[17px] w-[17px] transition-colors duration-150 ${
                    isActive
                      ? 'text-[#5879FA]'
                      : 'text-[#8C95A8] group-hover:text-[#4F6AF5]'
                  }`}
                  strokeWidth={isActive ? 2.1 : 1.85}
                />
              </span>

              <span
                className={`relative z-10 text-[13.5px] font-medium whitespace-nowrap transition-colors duration-150 ${
                  isActive
                    ? 'text-white'
                    : 'text-[#64748B] group-hover:text-[#1E293B]'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Quiet Store Footer Label */}
      <div className="mt-4 border-t border-slate-100 px-2 pt-4">
        <p className="truncate text-[12px] font-semibold text-slate-700">
          {storeName}
        </p>
        <p className="mt-0.5 text-[11px] text-slate-400">
          In-Store POS · India GST
        </p>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden h-full lg:block lg:shrink-0">
        <div className="h-full">{renderAside('desktop')}</div>
      </div>

      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 bg-slate-900/30 backdrop-blur-[2px]"
              onClick={onCloseMobile}
              aria-hidden="true"
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 420, damping: 38 }}
              className="relative z-10 h-full p-2.5 sm:p-3"
            >
              {renderAside('mobile')}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};
