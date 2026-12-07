import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Outlet, useLocation, useOutletContext } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { DashboardData } from '../../types/supermarket';
import { MobileBottomNav } from './MobileBottomNav';
import { Sidebar } from './Sidebar';
import { TopHeaderTab } from './TopHeaderTab';

export interface WorkspaceOutletContext {
  dashboardData: DashboardData | null;
  dashboardLoading: boolean;
  dashboardError: string | null;
  refreshDashboard: () => Promise<void>;
}

export function useWorkspaceContext() {
  return useOutletContext<WorkspaceOutletContext>();
}

export const WorkspaceLayout: React.FC = () => {
  const { user, store, signOut, hasPermission, apiFetch } = useAuth();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const mainScrollRef = useRef<HTMLElement>(null);

  const canLoadDashboard = hasPermission('dashboard:view');

  const refreshDashboard = useCallback(async () => {
    if (!user || !canLoadDashboard) return;
    setDashboardLoading(true);
    try {
      const data = await apiFetch<DashboardData>('/dashboard');
      setDashboardData(data);
      setDashboardError(null);
    } catch (err) {
      setDashboardError(
        err instanceof Error ? err.message : 'Unable to load store metrics.'
      );
    } finally {
      setDashboardLoading(false);
    }
  }, [user, canLoadDashboard, apiFetch]);

  useEffect(() => {
    if (user && canLoadDashboard) {
      refreshDashboard();
    }
  }, [user, canLoadDashboard, refreshDashboard]);

  useEffect(() => {
    mainScrollRef.current?.scrollTo({ top: 0 });
    setMobileMenuOpen(false);
  }, [location.pathname]);

  const alerts = useMemo(() => {
    if (!dashboardData) return [];
    const low = dashboardData.lowStockItems.map((i) => ({
      id: `low-${i.productId}`,
      title: `Low Stock: ${i.name}`,
      subtitle: `${i.quantityOnHand} ${i.unit} left (Reorder at ${i.reorderLevel})`,
      kind: 'low_stock' as const,
    }));
    const exp = dashboardData.expiringBatches.map((b) => ({
      id: `exp-${b.id}`,
      title: `${b.isExpired ? 'Expired' : 'Expiring'}: ${b.productName}`,
      subtitle: `Batch ${b.batchNumber} · Exp ${b.expiryDate} (${b.quantityRemaining} units)`,
      kind: 'expiry' as const,
    }));
    return [...exp, ...low];
  }, [dashboardData]);

  if (!user) return null;

  const outletContext: WorkspaceOutletContext = {
    dashboardData,
    dashboardLoading,
    dashboardError,
    refreshDashboard,
  };

  return (
    <div className="h-dvh w-full overflow-hidden p-2 sm:p-3">
      <div className="flex h-full w-full gap-3 lg:gap-4">
        {/* Left Floating Sidebar (fixed inside viewport) */}
        <Sidebar
          storeName={store?.storeName || 'E.T.H.A.N Fresh Mart'}
          hasPermission={hasPermission}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />

        {/* Right Sculpted Folder-Tab Main Workspace (scrolls inside card only) */}
        <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
          <div className="shrink-0">
            <TopHeaderTab
              onOpenMobileMenu={() => setMobileMenuOpen(true)}
              currentUser={user}
              hasPermission={hasPermission}
              alerts={alerts}
              onSignOut={signOut}
            />
          </div>

          <main
            ref={mainScrollRef}
            className="relative -mt-[1px] min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-[20px] rounded-tl-none bg-white p-3.5 shadow-[0_12px_36px_rgba(91,115,171,0.09)] [scrollbar-gutter:stable] sm:rounded-[24px] sm:rounded-tl-none sm:p-6"
          >
            <Outlet context={outletContext} />
          </main>

          {/* Mobile & Tablet Thumb-Zone Bottom Navigation Bar */}
          <MobileBottomNav
            hasPermission={hasPermission}
            onOpenMoreMenu={() => setMobileMenuOpen(true)}
          />
        </div>
      </div>
    </div>
  );
};
