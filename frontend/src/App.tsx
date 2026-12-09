/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { SignInScreen } from './components/auth/SignInScreen';
import {
  useWorkspaceContext,
  WorkspaceLayout,
} from './components/layout/WorkspaceLayout';
import { Toaster } from './components/ui/Toaster';
import { AiAssistantView } from './components/views/AiAssistantView';
import { DashboardView } from './components/views/DashboardView';
import { InventoryView } from './components/views/InventoryView';
import { PosView } from './components/views/PosView';
import { ProductsView } from './components/views/ProductsView';
import { PurchasingView } from './components/views/PurchasingView';
import { ReportsSettingsView } from './components/views/ReportsSettingsView';
import { SalesReturnsView } from './components/views/SalesReturnsView';
import { AuthProvider, useAuth } from './context/AuthContext';
import {
  APP_ROUTES,
  getDefaultRoutePath,
  getRoutePath,
} from './routes/routeConfig';
import {
  NotFoundView,
  PublicOnlyRoute,
  RequireAuth,
  RequirePermission,
} from './routes/RouteGuards';
import { NavSectionId } from './types/supermarket';

const routePermissions = (id: NavSectionId) =>
  APP_ROUTES.find((r) => r.id === id)?.permissionsAny ?? [];

function DefaultWorkspaceRedirect() {
  const { hasPermission } = useAuth();
  return <Navigate to={getDefaultRoutePath(hasPermission)} replace />;
}

function DashboardRoute() {
  const navigate = useNavigate();
  const { dashboardData, dashboardLoading, dashboardError, refreshDashboard } =
    useWorkspaceContext();

  return (
    <DashboardView
      data={dashboardData}
      loading={dashboardLoading}
      error={dashboardError}
      onRefresh={refreshDashboard}
      onNavigate={(section) => navigate(getRoutePath(section))}
      onInspectSale={(saleId) => navigate(`/sales/${saleId}`)}
    />
  );
}

function PosRoute() {
  const { refreshDashboard } = useWorkspaceContext();
  return <PosView onSaleCompleted={refreshDashboard} />;
}

function ProductsRoute() {
  const { refreshDashboard } = useWorkspaceContext();
  return <ProductsView onCatalogChanged={refreshDashboard} />;
}

function InventoryRoute() {
  const { refreshDashboard } = useWorkspaceContext();
  return <InventoryView onInventoryChanged={refreshDashboard} />;
}

function PurchasingRoute() {
  const { refreshDashboard } = useWorkspaceContext();
  return <PurchasingView onStockReceived={refreshDashboard} />;
}

function SalesRoute() {
  const { refreshDashboard } = useWorkspaceContext();
  return <SalesReturnsView onReturnProcessed={refreshDashboard} />;
}

function ReportsRoute() {
  const { refreshProfile } = useAuth();
  return <ReportsSettingsView onSettingsUpdated={refreshProfile} />;
}

function AppRoutes() {
  return (
    <Routes>
      {/* Public Auth Route */}
      <Route element={<PublicOnlyRoute />}>
        <Route path="/login" element={<SignInScreen />} />
      </Route>

      {/* Protected Workspace Routes */}
      <Route element={<RequireAuth />}>
        <Route element={<WorkspaceLayout />}>
          <Route index element={<DefaultWorkspaceRedirect />} />

          <Route
            path="/dashboard"
            element={
              <RequirePermission permissionsAny={routePermissions('dashboard')}>
                <DashboardRoute />
              </RequirePermission>
            }
          />

          <Route
            path="/pos"
            element={
              <RequirePermission permissionsAny={routePermissions('pos')}>
                <PosRoute />
              </RequirePermission>
            }
          />

          <Route
            path="/products"
            element={
              <RequirePermission permissionsAny={routePermissions('products')}>
                <ProductsRoute />
              </RequirePermission>
            }
          />

          <Route
            path="/inventory"
            element={
              <RequirePermission permissionsAny={routePermissions('inventory')}>
                <InventoryRoute />
              </RequirePermission>
            }
          />

          <Route
            path="/purchasing"
            element={
              <RequirePermission
                permissionsAny={routePermissions('purchasing')}
              >
                <PurchasingRoute />
              </RequirePermission>
            }
          />

          <Route
            path="/sales"
            element={
              <RequirePermission permissionsAny={routePermissions('sales')}>
                <SalesRoute />
              </RequirePermission>
            }
          />

          <Route
            path="/sales/:saleId"
            element={
              <RequirePermission permissionsAny={routePermissions('sales')}>
                <SalesRoute />
              </RequirePermission>
            }
          />

          <Route
            path="/reports"
            element={
              <RequirePermission permissionsAny={routePermissions('reports')}>
                <ReportsRoute />
              </RequirePermission>
            }
          />

          <Route
            path="/ai"
            element={
              <RequirePermission permissionsAny={routePermissions('ai')}>
                <AiAssistantView />
              </RequirePermission>
            }
          />

          <Route path="*" element={<NotFoundView />} />
        </Route>
      </Route>

      {/* Catch-all redirect to workspace (which redirects unauthenticated users to /login) */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppRoutes />
      <Toaster />
    </AuthProvider>
  );
}
