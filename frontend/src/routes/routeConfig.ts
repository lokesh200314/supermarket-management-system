import React from 'react';
import {
  BarChart3,
  Bot,
  Boxes,
  LayoutGrid,
  Package,
  ReceiptText,
  ScanBarcode,
  Truck,
} from 'lucide-react';
import { NavSectionId } from '../types/supermarket';

export interface AppRouteMeta {
  id: NavSectionId;
  path: string;
  title: string;
  shortLabel: string;
  permissionsAny: string[];
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

export const APP_ROUTES: AppRouteMeta[] = [
  {
    id: 'dashboard',
    path: '/dashboard',
    title: 'Dashboard',
    shortLabel: 'Home',
    permissionsAny: ['dashboard:view'],
    icon: LayoutGrid,
  },
  {
    id: 'pos',
    path: '/pos',
    title: 'POS Billing',
    shortLabel: 'POS',
    permissionsAny: ['pos:checkout'],
    icon: ScanBarcode,
  },
  {
    id: 'products',
    path: '/products',
    title: 'Products',
    shortLabel: 'Products',
    permissionsAny: ['products:view'],
    icon: Package,
  },
  {
    id: 'inventory',
    path: '/inventory',
    title: 'Inventory',
    shortLabel: 'Stock',
    permissionsAny: ['inventory:view'],
    icon: Boxes,
  },
  {
    id: 'purchasing',
    path: '/purchasing',
    title: 'Purchasing',
    shortLabel: 'Orders',
    permissionsAny: ['purchases:view'],
    icon: Truck,
  },
  {
    id: 'sales',
    path: '/sales',
    title: 'Sales & Returns',
    shortLabel: 'Sales',
    permissionsAny: ['sales:view'],
    icon: ReceiptText,
  },
  {
    id: 'reports',
    path: '/reports',
    title: 'Reports & Admin',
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
  {
    id: 'ai',
    path: '/ai',
    title: 'AI',
    shortLabel: 'AI',
    permissionsAny: [
      'dashboard:view',
      'pos:checkout',
      'products:view',
      'inventory:view',
      'sales:view',
      'purchases:view',
    ],
    icon: Bot,
  },
];

export function getRoutePath(id: NavSectionId): string {
  return APP_ROUTES.find((r) => r.id === id)?.path ?? '/dashboard';
}

export function getRouteMetaByPath(pathname: string): AppRouteMeta | undefined {
  return APP_ROUTES.find(
    (r) => pathname === r.path || pathname.startsWith(`${r.path}/`)
  );
}

export function getDefaultRoutePath(
  hasPermission: (permission: string) => boolean
): string {
  const firstAllowed = APP_ROUTES.find((route) =>
    route.permissionsAny.some((perm) => hasPermission(perm))
  );
  return firstAllowed?.path ?? '/dashboard';
}
