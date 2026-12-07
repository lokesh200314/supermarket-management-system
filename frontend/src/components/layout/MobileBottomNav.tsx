import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { APP_ROUTES, getRouteMetaByPath } from '../../routes/routeConfig';

interface MobileBottomNavProps {
  hasPermission: (permission: string) => boolean;
  onOpenMoreMenu: () => void;
}

const MOBILE_PRIORITY_IDS = [
  'dashboard',
  'pos',
  'products',
  'inventory',
  'sales',
  'purchasing',
  'reports',
] as const;

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  hasPermission,
  onOpenMoreMenu,
}) => {
  const location = useLocation();
  const activeRoute = getRouteMetaByPath(location.pathname);

  const allowed = MOBILE_PRIORITY_IDS.map((id) =>
    APP_ROUTES.find((r) => r.id === id)
  )
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .filter((item) => item.permissionsAny.some((perm) => hasPermission(perm)));

  // Show up to 4 direct tabs + "More" drawer trigger when there are more than 4 sections
  const hasOverflow = allowed.length > 4;
  const primaryTabs = hasOverflow ? allowed.slice(0, 4) : allowed;
  const overflowActive =
    hasOverflow &&
    Boolean(activeRoute) &&
    !primaryTabs.some((t) => t.id === activeRoute?.id);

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
          return (
            <NavLink
              key={item.id}
              to={item.path}
              className={({ isActive }) =>
                `relative flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1 transition-colors active:scale-95 ${
                  isActive
                    ? 'bg-[#EEF3FF] text-[#4E6EF2]'
                    : 'text-slate-500 hover:text-slate-800'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className="h-[18px] w-[18px] shrink-0"
                    strokeWidth={isActive ? 2.2 : 1.85}
                  />
                  <span className="max-w-full truncate text-[10px] font-semibold leading-none tracking-tight whitespace-nowrap">
                    {item.shortLabel}
                  </span>
                </>
              )}
            </NavLink>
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
