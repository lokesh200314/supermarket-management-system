/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SignInScreen } from './components/auth/SignInScreen';
import { MobileBottomNav } from './components/layout/MobileBottomNav';
import { Sidebar } from './components/layout/Sidebar';
import { TopHeaderTab } from './components/layout/TopHeaderTab';
import { DashboardView } from './components/views/DashboardView';
import { InventoryView } from './components/views/InventoryView';
import { PosView } from './components/views/PosView';
import { ProductsView } from './components/views/ProductsView';
import { PurchasingView } from './components/views/PurchasingView';
import { ReportsSettingsView } from './components/views/ReportsSettingsView';
import { SalesReturnsView } from './components/views/SalesReturnsView';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DashboardData, NavSectionId } from '../shared/types/supermarket';

const SECTION_TITLES: Record<NavSectionId, string> = {
  dashboard: 'Dashboard',
  pos: 'POS Billing',
  products: 'Products',
  inventory: 'Inventory',
  purchasing: 'Purchasing',
  sales: 'Sales & Returns',
  reports: 'Reports & Admin',
};

function SupermarketWorkspace() {
  const {
    user,
    store,
    loading,
    signOut,
    refreshProfile,
    hasPermission,
    apiFetch,
  } = useAuth();

  const [activeSection, setActiveSection] = useState<NavSectionId>('dashboard');
  const [navHistory, setNavHistory] = useState<NavSectionId[]>([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [inspectedSaleId, setInspectedSaleId] = useState<number | null>(null);
  const mainScrollRef = useRef<HTMLElement>(null);

  const loadDashboard = useCallback(async () => {
    if (!user) return;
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
  }, [user, apiFetch]);

  useEffect(() => {
    if (user) {
      loadDashboard();
    }
  }, [user, loadDashboard]);

  const handleSelectSection = (next: NavSectionId) => {
    if (next === activeSection) return;
    setNavHistory((prev) => [...prev.slice(-10), activeSection]);
    setActiveSection(next);
  };

  useEffect(() => {
    mainScrollRef.current?.scrollTo({ top: 0 });
  }, [activeSection]);

  const handleGoBack = () => {
    if (navHistory.length > 0) {
      const prev = navHistory[navHistory.length - 1];
      setNavHistory((list) => list.slice(0, -1));
      setActiveSection(prev);
    } else if (activeSection !== 'dashboard') {
      setActiveSection('dashboard');
    }
  };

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

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="rounded-[24px] bg-white px-8 py-6 text-center shadow-[0_14px_40px_rgba(91,115,171,0.12)]">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-indigo-200 border-t-[#4E6EF2]" />
          <p className="mt-3 text-[13px] font-medium text-slate-600">
            Loading store workspace...
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <SignInScreen />;
  }

  return (
    <div className="h-dvh w-full overflow-hidden p-2 sm:p-4 lg:p-5">
      <div className="mx-auto flex h-full max-w-[1440px] gap-4 lg:gap-5">
        {/* Left Floating Sidebar (fixed inside viewport) */}
        <Sidebar
          storeName={store?.storeName || 'E.T.H.A.N Fresh Mart'}
          activeSection={activeSection}
          onSelectSection={handleSelectSection}
          hasPermission={hasPermission}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />

        {/* Right Sculpted Folder-Tab Main Workspace (scrolls inside card only) */}
        <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
          <div className="shrink-0">
            <TopHeaderTab
              title={SECTION_TITLES[activeSection]}
              canGoBack={navHistory.length > 0 || activeSection !== 'dashboard'}
              onGoBack={handleGoBack}
              onOpenMobileMenu={() => setMobileMenuOpen(true)}
              currentUser={user}
              alerts={alerts}
              onNavigate={handleSelectSection}
              onSignOut={signOut}
            />
          </div>

          <main
            ref={mainScrollRef}
            className="relative -mt-[1px] min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-[20px] rounded-tl-none bg-white p-3.5 shadow-[0_12px_36px_rgba(91,115,171,0.09)] [scrollbar-gutter:stable] sm:rounded-[24px] sm:rounded-tl-none sm:p-6"
          >
            {activeSection === 'dashboard' && (
              <DashboardView
                data={dashboardData}
                loading={dashboardLoading}
                error={dashboardError}
                onRefresh={loadDashboard}
                onNavigate={handleSelectSection}
                onInspectSale={(saleId) => {
                  setInspectedSaleId(saleId);
                  handleSelectSection('sales');
                }}
              />
            )}

            {activeSection === 'pos' && (
              <PosView onSaleCompleted={loadDashboard} />
            )}

            {activeSection === 'products' && (
              <ProductsView onCatalogChanged={loadDashboard} />
            )}

            {activeSection === 'inventory' && (
              <InventoryView onInventoryChanged={loadDashboard} />
            )}

            {activeSection === 'purchasing' && (
              <PurchasingView onStockReceived={loadDashboard} />
            )}

            {activeSection === 'sales' && (
              <SalesReturnsView
                initialSaleId={inspectedSaleId}
                onClearInitialSale={() => setInspectedSaleId(null)}
                onReturnProcessed={loadDashboard}
              />
            )}

            {activeSection === 'reports' && (
              <ReportsSettingsView onSettingsUpdated={refreshProfile} />
            )}
          </main>

          {/* Mobile & Tablet Thumb-Zone Bottom Navigation Bar */}
          <MobileBottomNav
            activeSection={activeSection}
            onSelectSection={handleSelectSection}
            hasPermission={hasPermission}
            onOpenMoreMenu={() => setMobileMenuOpen(true)}
          />
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <SupermarketWorkspace />
    </AuthProvider>
  );
}
