import React from 'react';
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { ShieldAlert, Compass } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getDefaultRoutePath } from './routeConfig';

export const FullPageLoader: React.FC = () => (
  <div className="flex min-h-dvh items-center justify-center p-6">
    <div className="rounded-[24px] bg-white px-8 py-6 text-center shadow-[0_14px_40px_rgba(91,115,171,0.12)]">
      <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-indigo-200 border-t-[#4E6EF2]" />
      <p className="mt-3 text-[13px] font-medium text-slate-600">
        Loading store workspace...
      </p>
    </div>
  </div>
);

/** Protects workspace routes; redirects unauthenticated visitors to /login. */
export const RequireAuth: React.FC = () => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <FullPageLoader />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <Outlet />;
};

/** Prevents signed-in users from staying on /login. */
export const PublicOnlyRoute: React.FC = () => {
  const { user, loading, hasPermission } = useAuth();
  const location = useLocation();

  if (loading) {
    return <FullPageLoader />;
  }

  if (user) {
    const state = location.state as { from?: { pathname?: string } } | null;
    const target = state?.from?.pathname;
    const safeTarget =
      target && target !== '/login'
        ? target
        : getDefaultRoutePath(hasPermission);
    return <Navigate to={safeTarget} replace />;
  }

  return <Outlet />;
};

interface RequirePermissionProps {
  permissionsAny: string[];
  children: React.ReactNode;
}

/** Guards a route by role permissions and renders a 403 card if unauthorized. */
export const RequirePermission: React.FC<RequirePermissionProps> = ({
  permissionsAny,
  children,
}) => {
  const { hasPermission } = useAuth();
  const allowed = permissionsAny.some((perm) => hasPermission(perm));

  if (!allowed) {
    const fallbackPath = getDefaultRoutePath(hasPermission);
    return (
      <div className="flex min-h-[360px] items-center justify-center p-6">
        <div className="max-w-[400px] rounded-[22px] border border-amber-200 bg-amber-50/70 p-6 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <h2 className="mt-3 text-[16px] font-bold text-slate-800">
            Access Restricted
          </h2>
          <p className="mt-1.5 text-[13px] text-slate-600">
            Your assigned store role does not have permission to open this page.
          </p>
          <Link
            to={fallbackPath}
            className="mt-5 inline-flex items-center justify-center rounded-full bg-[#18181B] px-5 py-2.5 text-[12.5px] font-semibold text-white hover:bg-[#27272A]"
          >
            Go to Allowed Workspace
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};

/** Fallback 404 view for unknown routes inside the workspace. */
export const NotFoundView: React.FC = () => {
  const { hasPermission } = useAuth();
  const homePath = getDefaultRoutePath(hasPermission);

  return (
    <div className="flex min-h-[360px] items-center justify-center p-6">
      <div className="max-w-[400px] rounded-[22px] border border-slate-200 bg-slate-50/70 p-6 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EEF3FF] text-[#4E6EF2]">
          <Compass className="h-5 w-5" />
        </div>
        <h2 className="mt-3 text-[16px] font-bold text-slate-800">
          Page Not Found
        </h2>
        <p className="mt-1.5 text-[13px] text-slate-600">
          The route you opened does not exist in Fresh Mart POS.
        </p>
        <Link
          to={homePath}
          className="mt-5 inline-flex items-center justify-center rounded-full bg-[#4E6EF2] px-5 py-2.5 text-[12.5px] font-semibold text-white hover:bg-[#3F5EE0]"
        >
          Back to Workspace
        </Link>
      </div>
    </div>
  );
};
