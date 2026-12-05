import React from 'react';
import {
  BarChart3,
  Boxes,
  LayoutGrid,
  Menu,
  Package,
  ReceiptText,
  ScanBarcode,
  Truck,
} from 'lucide-react';
import { NavSectionId } from '../../../shared/types/supermarket';

interface MobileBottomNavProps {
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId) => void;
  hasPermission: (permission: string) => boolean;
  onOpenMoreMenu: () => void;
}

const MOBILE_NAV_ITEMS: {
  id: NavSectionId;
  shortLabel: string;
  permissionsAny: string[];
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}[] = [
  { id: 'dashboard', shortLabel: 'Home', permissionsAny: ['dashboard:view'], icon: LayoutGrid },
  { id: 'pos', shortLabel: 'POS', permissionsAny: ['pos:checkout'], icon: ScanBarcode },
  { id: 'products', shortLabel: 'Products', permissionsAny: ['products:view'], icon: Package },
  { id: 'inventory', shortLabel: 'Stock', permissionsAny: ['inventory:view'], icon: Boxes },
  { id: 'sales', shortLabel: 'Sales', permissionsAny: ['sales:view'], icon: ReceiptText },
  { id: 'purchasing', shortLabel: 'Orders', permissionsAny: ['purchases:view'], icon: Truck },
  {
    id: 'reports',
    shortLabel: 'Reports',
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

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeSection,
  onSelectSection,
  hasPermission,
  onOpenMoreMenu,
}) => {
  const allowed = MOBILE_NAV_ITEMS.filter((item) =>
    item.permissionsAny.some((perm) => hasPermission(perm))
  );

  // Show up to 4 direct tabs + "More" drawer trigger when there are more than 4 sections
  const hasOverflow = allowed.length > 4;
  const primaryTabs = hasOverflow ? allowed.slice(0, 4) : allowed;
  const overflowActive =
    hasOverflow && !primaryTabs.some((t) => t.id === activeSection);

  return (
    <nav
      aria-label="Mobile quick navigation"
      className="mt-2 shrink-0 rounded-[20px] bg-white/95 px-1.5 py-1 shadow-[0_8px_28px_rgba(91,115,171,0.14)] backdrop-blur-md lg:hidden"
      style={{ paddingBottom: 'max(0.25rem, env(safe-area-inset-bottom))' }}
    >
      <div
        className="grid items-center"
        style={{
          gridTemplateColumns: `repeat(${primaryTabs.length + (hasOverflow ? 1 : 0)}, minmax(0, 1fr))`,
        }}
      >
        {primaryTabs.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1 transition-colors active:scale-95 ${
                isActive
                  ? 'bg-[#EEF3FF] text-[#4E6EF2]'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon
                className="h-[18px] w-[18px] shrink-0"
                strokeWidth={isActive ? 2.2 : 1.85}
              />
              <span className="max-w-full truncate text-[10px] font-semibold leading-none tracking-tight whitespace-nowrap">
                {item.shortLabel}
              </span>
            </button>
          );
        })}

        {hasOverflow && (
          <button
            type="button"
            onClick={onOpenMoreMenu}
            aria-label="Open full navigation menu"
            className={`relative flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1 transition-colors active:scale-95 ${
              overflowActive
                ? 'bg-[#EEF3FF] text-[#4E6EF2]'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Menu
              className="h-[18px] w-[18px] shrink-0"
              strokeWidth={overflowActive ? 2.2 : 1.85}
            />
            <span className="max-w-full truncate text-[10px] font-semibold leading-none tracking-tight whitespace-nowrap">
              More
            </span>
          </button>
        )}
      </div>
    </nav>
  );
};
