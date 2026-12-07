export type RoleKey = 'owner' | 'admin' | 'cashier' | 'inventory_staff';

export type PermissionKey =
  | 'dashboard:view'
  | 'products:view'
  | 'products:manage'
  | 'inventory:view'
  | 'inventory:adjust'
  | 'suppliers:manage'
  | 'purchases:view'
  | 'purchases:manage'
  | 'purchases:receive'
  | 'pos:session'
  | 'pos:checkout'
  | 'pos:price_override'
  | 'sales:view'
  | 'returns:process'
  | 'customers:manage'
  | 'expenses:manage'
  | 'reports:financial'
  | 'users:manage'
  | 'settings:manage'
  | 'audit:view';

/**
 * Authoritative RBAC permission matrix aligned with Section 2 responsibilities:
 * - Owner / Super Admin: Full access; business settings; users & permissions; financial/operational reports; approvals & overrides.
 * - Admin: Products, categories, suppliers, purchases, inventory, sales, returns, expenses, reports, and audit view (no user/business settings changes).
 * - Cashier: Open/close register session; POS billing; accept payments; print/reprint receipts; permitted returns (no manual price overrides).
 * - Inventory Staff: Receive stock; maintain quantities & batches; record stock adjustments; monitor expiry & low stock.
 */
export const ROLE_PERMISSIONS: Record<RoleKey, PermissionKey[]> = {
  owner: [
    'dashboard:view',
    'products:view',
    'products:manage',
    'inventory:view',
    'inventory:adjust',
    'suppliers:manage',
    'purchases:view',
    'purchases:manage',
    'purchases:receive',
    'pos:session',
    'pos:checkout',
    'pos:price_override',
    'sales:view',
    'returns:process',
    'customers:manage',
    'expenses:manage',
    'reports:financial',
    'users:manage',
    'settings:manage',
    'audit:view',
  ],
  admin: [
    'dashboard:view',
    'products:view',
    'products:manage',
    'inventory:view',
    'inventory:adjust',
    'suppliers:manage',
    'purchases:view',
    'purchases:manage',
    'purchases:receive',
    'pos:session',
    'pos:checkout',
    'pos:price_override',
    'sales:view',
    'returns:process',
    'customers:manage',
    'expenses:manage',
    'reports:financial',
    'audit:view',
  ],
  cashier: [
    'dashboard:view',
    'products:view',
    'pos:session',
    'pos:checkout',
    'sales:view',
    'returns:process',
    'customers:manage',
  ],
  inventory_staff: [
    'dashboard:view',
    'products:view',
    'inventory:view',
    'inventory:adjust',
    'purchases:view',
    'purchases:receive',
  ],
};

export function isValidRole(value: string): value is RoleKey {
  return (
    value === 'owner' ||
    value === 'admin' ||
    value === 'cashier' ||
    value === 'inventory_staff'
  );
}

export function getPermissionsForRole(role: string): PermissionKey[] {
  if (isValidRole(role)) {
    return ROLE_PERMISSIONS[role];
  }
  return ROLE_PERMISSIONS.cashier;
}

export function hasPermission(role: string, permission: PermissionKey): boolean {
  return getPermissionsForRole(role).includes(permission);
}
