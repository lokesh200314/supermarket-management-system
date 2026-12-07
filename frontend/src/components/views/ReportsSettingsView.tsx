import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Plus, Shield, UserPlus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  AuditLogRecord,
  ExpenseRecord,
  FinancialReport,
  formatINR,
  RoleKey,
  StaffUserRecord,
  StoreSettings,
} from '../../types/supermarket';
import {
  DataTable,
  DataTableColumn,
  SelectInput,
  TextareaInput,
  TextInput,
} from '../ui';

interface ReportsSettingsViewProps {
  onSettingsUpdated: () => void;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const EXPENSE_CATEGORIES = [
  { value: 'Utilities', label: 'Utilities' },
  { value: 'Rent', label: 'Rent' },
  { value: 'Packaging', label: 'Packaging' },
  { value: 'Maintenance', label: 'Maintenance' },
  { value: 'Staff Welfare', label: 'Staff Welfare' },
  { value: 'Misc', label: 'Misc' },
];

const ROLE_OPTIONS = [
  { value: 'owner', label: 'Owner' },
  { value: 'admin', label: 'Admin' },
  { value: 'cashier', label: 'Cashier' },
  { value: 'inventory_staff', label: 'Inventory Staff' },
];

export const ReportsSettingsView: React.FC<ReportsSettingsViewProps> = ({
  onSettingsUpdated,
}) => {
  const { apiFetch, hasPermission, user, store } = useAuth();

  const canReports = hasPermission('reports:financial');
  const canExpenses = hasPermission('expenses:manage');
  const canUsers = hasPermission('users:manage');
  const canSettings = hasPermission('settings:manage');
  const canAudit = hasPermission('audit:view');

  const defaultTab = canReports
    ? 'reports'
    : canExpenses
      ? 'expenses'
      : canUsers
        ? 'users'
        : canSettings
          ? 'settings'
          : 'audit';

  const [tab, setTab] = useState<
    'reports' | 'expenses' | 'users' | 'settings' | 'audit'
  >(defaultTab);

  const [report, setReport] = useState<FinancialReport | null>(null);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [staff, setStaff] = useState<StaffUserRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [settingsForm, setSettingsForm] = useState<StoreSettings | null>(store);
  const [notice, setNotice] = useState<{
    type: 'error' | 'success';
    text: string;
  } | null>(null);

  // Expense form
  const [expForm, setExpForm] = useState({
    category: 'Utilities',
    amount: '',
    description: '',
    referenceNo: '',
    expenseDate: new Date().toISOString().slice(0, 10),
  });
  const [expErrors, setExpErrors] = useState<{
    category?: string;
    amount?: string;
    description?: string;
    expenseDate?: string;
  }>({});

  // New Staff form
  const [staffForm, setStaffForm] = useState<{
    name: string;
    email: string;
    password: string;
    role: RoleKey;
  }>({ name: '', email: '', password: '', role: 'cashier' });
  const [staffErrors, setStaffErrors] = useState<{
    name?: string;
    email?: string;
    password?: string;
    role?: string;
  }>({});

  // Store settings validation
  const [settingsErrors, setSettingsErrors] = useState<{
    storeName?: string;
    legalName?: string;
    invoicePrefix?: string;
    stateName?: string;
    phone?: string;
    address?: string;
  }>({});

  const loadTab = useCallback(async () => {
    setNotice(null);
    try {
      if (tab === 'reports' && canReports) {
        setReport(await apiFetch<FinancialReport>('/reports/summary'));
      } else if (tab === 'expenses' && canExpenses) {
        setExpenses(await apiFetch<ExpenseRecord[]>('/expenses'));
      } else if (tab === 'users' && canUsers) {
        setStaff(await apiFetch<StaffUserRecord[]>('/users'));
      } else if (tab === 'settings' && canSettings) {
        setSettingsForm(await apiFetch<StoreSettings>('/settings'));
      } else if (tab === 'audit' && canAudit) {
        setAuditLogs(await apiFetch<AuditLogRecord[]>('/audit-logs'));
      }
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load section.',
      });
    }
  }, [tab, canReports, canExpenses, canUsers, canSettings, canAudit, apiFetch]);

  useEffect(() => {
    loadTab();
  }, [loadTab]);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: {
      category?: string;
      amount?: string;
      description?: string;
      expenseDate?: string;
    } = {};
    if (!expForm.category.trim()) {
      nextErrors.category = 'Category is required.';
    }
    const amtNum = Number(expForm.amount);
    if (!expForm.amount.trim() || Number.isNaN(amtNum) || amtNum <= 0) {
      nextErrors.amount = 'Enter an amount greater than 0.';
    }
    const trimmedDesc = expForm.description.trim();
    if (!trimmedDesc) {
      nextErrors.description = 'Description is required.';
    } else if (trimmedDesc.length < 3) {
      nextErrors.description = 'Description must be at least 3 characters.';
    }
    if (!expForm.expenseDate.trim()) {
      nextErrors.expenseDate = 'Expense date is required.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setExpErrors(nextErrors);
      return;
    }

    setExpErrors({});
    try {
      await apiFetch('/expenses', {
        method: 'POST',
        body: JSON.stringify({
          ...expForm,
          description: trimmedDesc,
          amount: amtNum,
        }),
      });
      setExpForm({
        category: 'Utilities',
        amount: '',
        description: '',
        referenceNo: '',
        expenseDate: new Date().toISOString().slice(0, 10),
      });
      setExpErrors({});
      await loadTab();
      setNotice({ type: 'success', text: 'Expense recorded.' });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to record expense.',
      });
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: {
      name?: string;
      email?: string;
      password?: string;
      role?: string;
    } = {};
    const trimmedName = staffForm.name.trim();
    const trimmedEmail = staffForm.email.trim();
    const trimmedPassword = staffForm.password.trim();

    if (!trimmedName) {
      nextErrors.name = 'Staff full name is required.';
    } else if (trimmedName.length < 2) {
      nextErrors.name = 'Name must be at least 2 characters.';
    }
    if (!trimmedEmail) {
      nextErrors.email = 'Email address is required.';
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (trimmedPassword && trimmedPassword.length < 6) {
      nextErrors.password = 'Password must be at least 6 characters.';
    }
    if (!staffForm.role) {
      nextErrors.role = 'Role is required.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setStaffErrors(nextErrors);
      return;
    }

    setStaffErrors({});
    try {
      await apiFetch('/users', {
        method: 'POST',
        body: JSON.stringify({
          name: trimmedName,
          email: trimmedEmail,
          role: staffForm.role,
          ...(trimmedPassword ? { password: trimmedPassword } : {}),
        }),
      });
      setStaffForm({ name: '', email: '', password: '', role: 'cashier' });
      setStaffErrors({});
      await loadTab();
      setNotice({
        type: 'success',
        text: trimmedPassword
          ? 'Staff member added. They can now sign in with Email/Password or Google.'
          : 'Staff member added. They will inherit this role on Google sign-in.',
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to add user.',
      });
    }
  };

  const handleUpdateStaff = useCallback(
    async (id: number, patch: { role?: RoleKey; status?: string }) => {
      try {
        await apiFetch(`/users/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(patch),
        });
        await loadTab();
        setNotice({ type: 'success', text: 'Staff permissions updated.' });
      } catch (err) {
        setNotice({
          type: 'error',
          text: err instanceof Error ? err.message : 'Failed to update user.',
        });
      }
    },
    [apiFetch, loadTab]
  );

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsForm) return;

    const nextErrors: {
      storeName?: string;
      legalName?: string;
      invoicePrefix?: string;
      stateName?: string;
      phone?: string;
      address?: string;
    } = {};

    const storeName = settingsForm.storeName.trim();
    const legalName = settingsForm.legalName.trim();
    const invoicePrefix = settingsForm.invoicePrefix.trim();
    const stateName = settingsForm.stateName.trim();
    const phone = settingsForm.phone.trim();
    const address = settingsForm.address.trim();

    if (!storeName) {
      nextErrors.storeName = 'Store display name is required.';
    } else if (storeName.length < 2) {
      nextErrors.storeName = 'Store name must be at least 2 characters.';
    }
    if (!legalName) {
      nextErrors.legalName = 'Legal business name is required.';
    } else if (legalName.length < 2) {
      nextErrors.legalName = 'Legal name must be at least 2 characters.';
    }
    if (!invoicePrefix) {
      nextErrors.invoicePrefix = 'Invoice prefix is required.';
    } else if (invoicePrefix.length < 2) {
      nextErrors.invoicePrefix = 'Invoice prefix must be at least 2 characters.';
    }
    if (!stateName) {
      nextErrors.stateName = 'State is required.';
    } else if (stateName.length < 2) {
      nextErrors.stateName = 'State must be at least 2 characters.';
    }
    if (!phone) {
      nextErrors.phone = 'Phone number is required.';
    } else if (phone.length < 7) {
      nextErrors.phone = 'Phone number must be at least 7 characters.';
    }
    if (!address) {
      nextErrors.address = 'Store address is required.';
    } else if (address.length < 5) {
      nextErrors.address = 'Store address must be at least 5 characters.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setSettingsErrors(nextErrors);
      return;
    }

    setSettingsErrors({});
    try {
      const updated = await apiFetch<StoreSettings>('/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          storeName,
          legalName,
          address,
          stateName,
          phone,
          gstin: settingsForm.gstin,
          invoicePrefix,
          receiptFooter: settingsForm.receiptFooter,
          blockExpiredSale: settingsForm.blockExpiredSale,
        }),
      });
      setSettingsForm(updated);
      setSettingsErrors({});
      onSettingsUpdated();
      setNotice({ type: 'success', text: 'Store & GST settings saved.' });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save settings.',
      });
    }
  };

  const assignableRoles = useMemo(
    () =>
      user?.role === 'owner'
        ? ROLE_OPTIONS
        : ROLE_OPTIONS.filter((r) => r.value !== 'owner'),
    [user?.role]
  );

  const expenseColumns = useMemo<DataTableColumn<ExpenseRecord>[]>(
    () => [
      {
        key: 'date',
        header: 'Date',
        cellClassName: 'tabular-nums text-slate-500',
        render: (ex) => ex.expenseDate,
      },
      {
        key: 'category',
        header: 'Category',
        cellClassName: 'font-medium text-slate-800',
        render: (ex) => ex.category,
      },
      {
        key: 'description',
        header: 'Description',
        cellClassName: 'text-slate-600',
        render: (ex) => ex.description,
      },
      {
        key: 'ref',
        header: 'Ref #',
        cellClassName: 'text-slate-400',
        render: (ex) => ex.referenceNo || '-',
      },
      {
        key: 'by',
        header: 'Recorded By',
        cellClassName: 'text-slate-600',
        render: (ex) => ex.createdByName,
      },
      {
        key: 'amount',
        header: 'Amount',
        align: 'right',
        cellClassName: 'font-semibold text-slate-900 tabular-nums',
        render: (ex) => formatINR(ex.amount),
      },
    ],
    []
  );

  const staffColumns = useMemo<DataTableColumn<StaffUserRecord>[]>(
    () => [
      {
        key: 'name',
        header: 'Staff Member',
        cellClassName: 'font-semibold text-slate-900',
        render: (u) => (
          <>
            {u.name}
            {u.id === user?.id && (
              <span className="ml-2 text-[11px] font-medium text-[#4E6EF2]">
                (You)
              </span>
            )}
          </>
        ),
      },
      {
        key: 'email',
        header: 'Email',
        cellClassName: 'text-slate-500',
        render: (u) => u.email,
      },
      {
        key: 'role',
        header: 'Assigned Role (RBAC)',
        render: (u) => (
          <div className="inline-flex items-center gap-1.5">
            <Shield className="h-3.5 w-3.5 text-[#4E6EF2]" />
            <SelectInput
              size="sm"
              aria-label={`Role for ${u.name}`}
              disabled={u.id === user?.id}
              value={u.role}
              onChange={(e) =>
                handleUpdateStaff(u.id, { role: e.target.value as RoleKey })
              }
              options={ROLE_OPTIONS}
              className="h-8 font-medium"
            />
          </div>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        render: (u) => (
          <span
            className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              u.status === 'active'
                ? 'bg-[#CDE89B] text-[#3F6212]'
                : 'bg-slate-100 text-slate-500'
            }`}
          >
            {u.status}
          </span>
        ),
      },
      {
        key: 'control',
        header: 'Access Control',
        align: 'right',
        render: (u) =>
          u.id !== user?.id ? (
            <button
              type="button"
              onClick={() =>
                handleUpdateStaff(u.id, {
                  status: u.status === 'active' ? 'inactive' : 'active',
                })
              }
              className="text-[12px] font-medium text-slate-600 hover:text-rose-600"
            >
              {u.status === 'active' ? 'Deactivate' : 'Activate'}
            </button>
          ) : null,
      },
    ],
    [user?.id, handleUpdateStaff]
  );

  const auditColumns = useMemo<DataTableColumn<AuditLogRecord>[]>(
    () => [
      {
        key: 'time',
        header: 'Time',
        cellClassName: 'text-slate-500 tabular-nums whitespace-nowrap',
        render: (log) =>
          new Date(log.createdAt).toLocaleString('en-IN', {
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          }),
      },
      {
        key: 'staff',
        header: 'Staff',
        cellClassName: 'font-medium text-slate-800',
        render: (log) => log.actorName,
      },
      {
        key: 'action',
        header: 'Action',
        cellClassName: 'font-mono text-[11.5px] font-semibold text-[#4E6EF2]',
        render: (log) => log.action,
      },
      {
        key: 'entity',
        header: 'Entity',
        cellClassName: 'text-slate-500',
        render: (log) => `${log.entity} #${log.entityId}`,
      },
      {
        key: 'details',
        header: 'Details',
        cellClassName: 'text-slate-600',
        render: (log) => log.details,
      },
    ],
    []
  );

  return (
    <div className="flex flex-col gap-5">
      {/* Sub-navigation Tabs */}
      <div className="flex items-center">
        <div className="no-scrollbar flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full border border-slate-200/70 bg-[#F5F7FB] p-1">
          {canReports && (
            <button
              type="button"
              onClick={() => setTab('reports')}
              className={`min-h-[36px] shrink-0 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-all whitespace-nowrap sm:min-h-0 sm:px-4 ${
                tab === 'reports'
                  ? 'bg-[#4E6EF2] text-white shadow-[0_3px_10px_rgba(78,110,242,0.3)]'
                  : 'text-[#525866] hover:text-[#1D1F28]'
              }`}
            >
              Financial Reports
            </button>
          )}
          {canExpenses && (
            <button
              type="button"
              onClick={() => setTab('expenses')}
              className={`min-h-[36px] shrink-0 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-all whitespace-nowrap sm:min-h-0 sm:px-4 ${
                tab === 'expenses'
                  ? 'bg-[#4E6EF2] text-white shadow-[0_3px_10px_rgba(78,110,242,0.3)]'
                  : 'text-[#525866] hover:text-[#1D1F28]'
              }`}
            >
              Expenses
            </button>
          )}
          {canUsers && (
            <button
              type="button"
              onClick={() => setTab('users')}
              className={`min-h-[36px] shrink-0 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-all whitespace-nowrap sm:min-h-0 sm:px-4 ${
                tab === 'users'
                  ? 'bg-[#4E6EF2] text-white shadow-[0_3px_10px_rgba(78,110,242,0.3)]'
                  : 'text-[#525866] hover:text-[#1D1F28]'
              }`}
            >
              Users & RBAC
            </button>
          )}
          {canSettings && (
            <button
              type="button"
              onClick={() => setTab('settings')}
              className={`min-h-[36px] shrink-0 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-all whitespace-nowrap sm:min-h-0 sm:px-4 ${
                tab === 'settings'
                  ? 'bg-[#4E6EF2] text-white shadow-[0_3px_10px_rgba(78,110,242,0.3)]'
                  : 'text-[#525866] hover:text-[#1D1F28]'
              }`}
            >
              Store & GST Settings
            </button>
          )}
          {canAudit && (
            <button
              type="button"
              onClick={() => setTab('audit')}
              className={`min-h-[36px] shrink-0 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-all whitespace-nowrap sm:min-h-0 sm:px-4 ${
                tab === 'audit'
                  ? 'bg-[#4E6EF2] text-white shadow-[0_3px_10px_rgba(78,110,242,0.3)]'
                  : 'text-[#525866] hover:text-[#1D1F28]'
              }`}
            >
              Audit Logs
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-[12.5px] font-medium ${
            notice.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-700'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* 1. Financial Reports */}
      {tab === 'reports' && report && (
        <div className="space-y-4 sm:space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <div className="rounded-[18px] border border-[#9AE6FA] bg-gradient-to-br from-[#F0FCFF] to-[#C2F1FE] p-3.5 tabular-nums sm:p-4">
              <p className="text-[11px] font-medium text-slate-600 sm:text-[11.5px]">
                Gross Sales (Incl. GST)
              </p>
              <p className="mt-1.5 truncate text-[17px] font-bold text-[#1D1F28] sm:text-[20px]">
                {formatINR(report.grossSales)}
              </p>
              <p className="mt-1 truncate text-[10.5px] text-slate-600 sm:text-[11px]">
                Taxable: {formatINR(report.taxableSales)}
              </p>
            </div>
            <div className="rounded-[18px] border border-[#8AE8AA] bg-gradient-to-br from-[#F0FFF5] to-[#B7F7CB] p-3.5 tabular-nums sm:p-4">
              <p className="text-[11px] font-medium text-slate-600 sm:text-[11.5px]">
                Est. Gross Margin
              </p>
              <p className="mt-1.5 truncate text-[17px] font-bold text-[#1D1F28] sm:text-[20px]">
                {formatINR(report.estimatedGrossMargin)}
              </p>
              <p className="mt-1 truncate text-[10.5px] text-emerald-800 sm:text-[11px]">
                Margin Rate: {report.marginPercent}%
              </p>
            </div>
            <div className="rounded-[18px] border border-[#F7D372] bg-gradient-to-br from-[#FFFDF2] to-[#FFE6A1] p-3.5 tabular-nums sm:p-4">
              <p className="text-[11px] font-medium text-slate-600 sm:text-[11.5px]">
                GST Collected
              </p>
              <p className="mt-1.5 truncate text-[17px] font-bold text-[#1D1F28] sm:text-[20px]">
                {formatINR(report.totalGstCollected)}
              </p>
              <p className="mt-1 truncate text-[10.5px] text-slate-600 sm:text-[11px]">
                {formatINR(report.cgstCollected)} +{' '}
                {formatINR(report.sgstCollected)}
              </p>
            </div>
            <div className="rounded-[18px] border border-[#FAA2AF] bg-gradient-to-br from-[#FFF4F5] to-[#FFC3CC] p-3.5 tabular-nums sm:p-4">
              <p className="text-[11px] font-medium text-slate-600 sm:text-[11.5px]">
                Expenses & Refunds
              </p>
              <p className="mt-1.5 truncate text-[17px] font-bold text-[#1D1F28] sm:text-[20px]">
                {formatINR(report.totalExpenses + report.totalReturns)}
              </p>
              <p className="mt-1 truncate text-[10.5px] text-slate-600 sm:text-[11px]">
                Exp {formatINR(report.totalExpenses)} · Ret{' '}
                {formatINR(report.totalReturns)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="rounded-[16px] border border-slate-200/80 bg-white p-5">
              <h3 className="mb-3 text-[14px] font-semibold text-[#1D1F28]">
                Payment Reconciliation Summary
              </h3>
              <div className="divide-y divide-slate-100 text-[13px] tabular-nums">
                {report.paymentBreakdown.map((p) => (
                  <div key={p.method} className="flex justify-between py-2.5">
                    <span className="font-medium text-slate-700">
                      {p.method}{' '}
                      <span className="text-[11.5px] text-slate-400">
                        ({p.count} txns)
                      </span>
                    </span>
                    <span className="font-semibold text-slate-900">
                      {formatINR(p.total)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-[16px] border border-slate-200/80 bg-white p-5">
              <h3 className="mb-3 text-[14px] font-semibold text-[#1D1F28]">
                Inventory & Operating Snapshot
              </h3>
              <div className="divide-y divide-slate-100 text-[13px] tabular-nums">
                <div className="flex justify-between py-2.5">
                  <span className="text-slate-600">Inventory Cost Value</span>
                  <span className="font-semibold text-slate-900">
                    {formatINR(report.inventoryCostValue)}
                  </span>
                </div>
                <div className="flex justify-between py-2.5">
                  <span className="text-slate-600">Inventory Retail Value</span>
                  <span className="font-semibold text-slate-900">
                    {formatINR(report.inventoryRetailValue)}
                  </span>
                </div>
                <div className="flex justify-between py-2.5">
                  <span className="text-slate-600">Received Purchases</span>
                  <span className="font-semibold text-slate-900">
                    {formatINR(report.totalPurchases)}
                  </span>
                </div>
                <div className="flex justify-between py-2.5">
                  <span className="font-semibold text-slate-800">
                    Est. Net Operating Profit
                  </span>
                  <span className="font-bold text-[#4E6EF2]">
                    {formatINR(report.netOperatingProfit)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. Expenses */}
      {tab === 'expenses' && (
        <div className="space-y-5">
          <form
            onSubmit={handleAddExpense}
            noValidate
            className="grid grid-cols-1 items-start gap-3 rounded-[16px] border border-slate-200/80 bg-[#FAFBFD] p-4 sm:grid-cols-2 lg:grid-cols-6"
          >
            <SelectInput
              label="Category"
              required
              value={expForm.category}
              onChange={(e) => {
                setExpForm({ ...expForm, category: e.target.value });
                if (expErrors.category) {
                  setExpErrors((prev) => ({ ...prev, category: undefined }));
                }
              }}
              error={expErrors.category}
              options={EXPENSE_CATEGORIES}
            />
            <TextInput
              label="Amount (₹)"
              type="number"
              step="0.01"
              min="1"
              required
              placeholder="Amount ₹"
              value={expForm.amount}
              onChange={(e) => {
                setExpForm({ ...expForm, amount: e.target.value });
                if (expErrors.amount) {
                  setExpErrors((prev) => ({ ...prev, amount: undefined }));
                }
              }}
              error={expErrors.amount}
              className="tabular-nums"
            />
            <TextInput
              label="Description"
              required
              placeholder="Description"
              value={expForm.description}
              onChange={(e) => {
                setExpForm({ ...expForm, description: e.target.value });
                if (expErrors.description) {
                  setExpErrors((prev) => ({ ...prev, description: undefined }));
                }
              }}
              error={expErrors.description}
              containerClassName="lg:col-span-2"
            />
            <TextInput
              label="Expense Date"
              type="date"
              required
              value={expForm.expenseDate}
              onChange={(e) => {
                setExpForm({ ...expForm, expenseDate: e.target.value });
                if (expErrors.expenseDate) {
                  setExpErrors((prev) => ({ ...prev, expenseDate: undefined }));
                }
              }}
              error={expErrors.expenseDate}
              className="tabular-nums"
            />
            <button
              type="submit"
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#18181B] px-4 py-2 text-[12.5px] font-medium text-white hover:bg-[#27272A] sm:mt-[22px] sm:h-[38px] sm:min-h-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Expense
            </button>
          </form>

          <DataTable
            columns={expenseColumns}
            data={expenses}
            rowKey={(ex) => ex.id}
            emptyMessage="No expenses recorded yet."
            minWidthClassName="min-w-[680px]"
          />
        </div>
      )}

      {/* 3. Users & RBAC */}
      {tab === 'users' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-[14px] border border-indigo-100 bg-[#F8FAFF] p-3.5">
              <p className="text-[12px] font-semibold text-[#4E6EF2]">
                Owner / Super Admin
              </p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-slate-600">
                Full access, business & GST settings, users & RBAC, financial
                reports, overrides & approvals.
              </p>
            </div>
            <div className="rounded-[14px] border border-slate-200/80 bg-white p-3.5">
              <p className="text-[12px] font-semibold text-slate-800">Admin</p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-slate-600">
                Products, categories, suppliers, purchases, inventory, sales,
                returns, expenses & reports.
              </p>
            </div>
            <div className="rounded-[14px] border border-slate-200/80 bg-white p-3.5">
              <p className="text-[12px] font-semibold text-slate-800">Cashier</p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-slate-600">
                Open/close register session, POS billing, accept payments,
                receipts & permitted returns.
              </p>
            </div>
            <div className="rounded-[14px] border border-slate-200/80 bg-white p-3.5">
              <p className="text-[12px] font-semibold text-slate-800">
                Inventory Staff
              </p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-slate-600">
                Receive stock, maintain quantities & batches, stock adjustments,
                monitor expiry & low stock.
              </p>
            </div>
          </div>

          <form
            onSubmit={handleAddStaff}
            noValidate
            className="grid grid-cols-1 items-start gap-3 rounded-[16px] border border-indigo-100 bg-[#F6F8FF] p-4 sm:grid-cols-5"
          >
            <TextInput
              label="Staff Full Name"
              required
              placeholder="Staff Full Name"
              value={staffForm.name}
              onChange={(e) => {
                setStaffForm({ ...staffForm, name: e.target.value });
                if (staffErrors.name) {
                  setStaffErrors((prev) => ({ ...prev, name: undefined }));
                }
              }}
              error={staffErrors.name}
            />
            <TextInput
              label="Email Address"
              type="email"
              required
              placeholder="staff@freshmart.in"
              value={staffForm.email}
              onChange={(e) => {
                setStaffForm({ ...staffForm, email: e.target.value });
                if (staffErrors.email) {
                  setStaffErrors((prev) => ({ ...prev, email: undefined }));
                }
              }}
              error={staffErrors.email}
            />
            <TextInput
              label="Password (Optional)"
              type="password"
              placeholder="Min 6 chars for email login"
              value={staffForm.password}
              onChange={(e) => {
                setStaffForm({ ...staffForm, password: e.target.value });
                if (staffErrors.password) {
                  setStaffErrors((prev) => ({ ...prev, password: undefined }));
                }
              }}
              error={staffErrors.password}
            />
            <SelectInput
              label="Role"
              required
              value={staffForm.role}
              onChange={(e) => {
                setStaffForm({ ...staffForm, role: e.target.value as RoleKey });
                if (staffErrors.role) {
                  setStaffErrors((prev) => ({ ...prev, role: undefined }));
                }
              }}
              error={staffErrors.role}
              options={assignableRoles}
            />
            <button
              type="submit"
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#18181B] px-4 py-2 text-[12.5px] font-medium text-white hover:bg-[#27272A] sm:mt-[22px] sm:h-[38px] sm:min-h-0"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Add Staff
            </button>
          </form>

          <DataTable
            columns={staffColumns}
            data={staff}
            rowKey={(u) => u.id}
            emptyMessage="No staff members found."
            minWidthClassName="min-w-[680px]"
          />
        </div>
      )}

      {/* 4. Store & GST Settings */}
      {tab === 'settings' && settingsForm && (
        <form
          onSubmit={handleSaveSettings}
          noValidate
          className="max-w-[720px] space-y-4 rounded-[18px] border border-slate-200/80 bg-white p-4 sm:p-6"
        >
          <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
            <TextInput
              label="Store Display Name"
              required
              disabled={!canSettings}
              value={settingsForm.storeName}
              onChange={(e) => {
                setSettingsForm({ ...settingsForm, storeName: e.target.value });
                if (settingsErrors.storeName) {
                  setSettingsErrors((prev) => ({
                    ...prev,
                    storeName: undefined,
                  }));
                }
              }}
              error={settingsErrors.storeName}
            />
            <TextInput
              label="Legal Business Name"
              required
              disabled={!canSettings}
              value={settingsForm.legalName}
              onChange={(e) => {
                setSettingsForm({ ...settingsForm, legalName: e.target.value });
                if (settingsErrors.legalName) {
                  setSettingsErrors((prev) => ({
                    ...prev,
                    legalName: undefined,
                  }));
                }
              }}
              error={settingsErrors.legalName}
            />
            <TextInput
              label="GSTIN"
              disabled={!canSettings}
              value={settingsForm.gstin}
              onChange={(e) =>
                setSettingsForm({ ...settingsForm, gstin: e.target.value })
              }
              className="font-mono"
            />
            <TextInput
              label="Invoice Prefix"
              required
              disabled={!canSettings}
              value={settingsForm.invoicePrefix}
              onChange={(e) => {
                setSettingsForm({
                  ...settingsForm,
                  invoicePrefix: e.target.value,
                });
                if (settingsErrors.invoicePrefix) {
                  setSettingsErrors((prev) => ({
                    ...prev,
                    invoicePrefix: undefined,
                  }));
                }
              }}
              error={settingsErrors.invoicePrefix}
            />
            <TextInput
              label="State"
              required
              disabled={!canSettings}
              value={settingsForm.stateName}
              onChange={(e) => {
                setSettingsForm({ ...settingsForm, stateName: e.target.value });
                if (settingsErrors.stateName) {
                  setSettingsErrors((prev) => ({
                    ...prev,
                    stateName: undefined,
                  }));
                }
              }}
              error={settingsErrors.stateName}
            />
            <TextInput
              label="Phone"
              required
              disabled={!canSettings}
              value={settingsForm.phone}
              onChange={(e) => {
                setSettingsForm({ ...settingsForm, phone: e.target.value });
                if (settingsErrors.phone) {
                  setSettingsErrors((prev) => ({ ...prev, phone: undefined }));
                }
              }}
              error={settingsErrors.phone}
            />
            <TextInput
              label="Store Address"
              required
              disabled={!canSettings}
              value={settingsForm.address}
              onChange={(e) => {
                setSettingsForm({ ...settingsForm, address: e.target.value });
                if (settingsErrors.address) {
                  setSettingsErrors((prev) => ({
                    ...prev,
                    address: undefined,
                  }));
                }
              }}
              error={settingsErrors.address}
              containerClassName="sm:col-span-2"
            />
            <TextareaInput
              label="Receipt Footer Note"
              rows={2}
              disabled={!canSettings}
              value={settingsForm.receiptFooter}
              onChange={(e) =>
                setSettingsForm({
                  ...settingsForm,
                  receiptFooter: e.target.value,
                })
              }
              containerClassName="sm:col-span-2"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl bg-slate-50 px-3.5 py-2.5 text-[12.5px]">
            <input
              type="checkbox"
              disabled={!canSettings}
              checked={settingsForm.blockExpiredSale}
              onChange={(e) =>
                setSettingsForm({
                  ...settingsForm,
                  blockExpiredSale: e.target.checked,
                })
              }
              className="h-4 w-4 accent-[#4E6EF2]"
            />
            <span className="font-medium text-slate-700">
              Block POS checkout if all remaining batches of a product are
              expired
            </span>
          </label>

          {canSettings && (
            <div className="flex justify-end pt-2">
              <button
                type="submit"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full bg-[#18181B] px-5 py-2.5 text-[12.5px] font-medium text-white hover:bg-[#27272A] sm:min-h-0 sm:w-auto"
              >
                <Check className="h-4 w-4" />
                Save Store Settings
              </button>
            </div>
          )}
        </form>
      )}

      {/* 5. Audit Logs */}
      {tab === 'audit' && (
        <DataTable
          columns={auditColumns}
          data={auditLogs}
          rowKey={(log) => log.id}
          emptyMessage="No audit entries recorded yet."
          minWidthClassName="min-w-[720px]"
        />
      )}
    </div>
  );
};
