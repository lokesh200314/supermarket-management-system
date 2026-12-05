import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FolderPlus,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Category, formatINR, Product } from '../../../shared/types/supermarket';
import { DataTable, DataTableColumn, SelectInput, TextInput } from '../ui';

interface ProductsViewProps {
  onCatalogChanged: () => void;
}

const UNIT_OPTIONS = [
  { value: 'pcs', label: 'pcs' },
  { value: 'pack', label: 'pack' },
  { value: 'kg', label: 'kg' },
  { value: 'g', label: 'g' },
  { value: 'ltr', label: 'ltr' },
  { value: 'ml', label: 'ml' },
  { value: 'box', label: 'box' },
];

const GST_OPTIONS = [
  { value: '0', label: '0%' },
  { value: '5', label: '5%' },
  { value: '12', label: '12%' },
  { value: '18', label: '18%' },
  { value: '28', label: '28%' },
];

export const ProductsView: React.FC<ProductsViewProps> = ({
  onCatalogChanged,
}) => {
  const { apiFetch, hasPermission } = useAuth();
  const canManage = hasPermission('products:manage');

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [statusTab, setStatusTab] = useState<'active' | 'all'>('active');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  // Product modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: '',
    sku: '',
    barcode: '',
    categoryId: '',
    brand: '',
    unit: 'pack',
    hsnCode: '2106',
    gstRate: '5',
    costPrice: '',
    sellingPrice: '',
    mrp: '',
    openingStock: '20',
    reorderLevel: '10',
    batchNumber: '',
    expiryDate: '',
  });

  // Category modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catNameError, setCatNameError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [prods, cats] = await Promise.all([
        apiFetch<Product[]>('/products?includeInactive=true'),
        apiFetch<Category[]>('/categories'),
      ]);
      setProducts(prods);
      setCategories(cats);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load catalog.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (statusTab === 'active' && p.status !== 'active') return false;
      if (
        selectedCategory !== 'all' &&
        String(p.categoryId) !== selectedCategory
      )
        return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.hsnCode.toLowerCase().includes(q)
      );
    });
  }, [products, statusTab, selectedCategory, searchQuery]);

  const clearFieldError = (key: string) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const openCreateModal = () => {
    setEditing(null);
    setFormError(null);
    setFieldErrors({});
    setForm({
      name: '',
      sku: '',
      barcode: '',
      categoryId: categories[0] ? String(categories[0].id) : '',
      brand: '',
      unit: 'pack',
      hsnCode: '2106',
      gstRate: '5',
      costPrice: '',
      sellingPrice: '',
      mrp: '',
      openingStock: '20',
      reorderLevel: '10',
      batchNumber: '',
      expiryDate: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (prod: Product) => {
    setEditing(prod);
    setFormError(null);
    setFieldErrors({});
    setForm({
      name: prod.name,
      sku: prod.sku,
      barcode: prod.barcode,
      categoryId: String(prod.categoryId),
      brand: prod.brand,
      unit: prod.unit,
      hsnCode: prod.hsnCode,
      gstRate: String(prod.gstRate),
      costPrice: String(prod.costPrice),
      sellingPrice: String(prod.sellingPrice),
      mrp: String(prod.mrp),
      openingStock: String(prod.quantityOnHand),
      reorderLevel: String(prod.reorderLevel),
      batchNumber: '',
      expiryDate: prod.earliestExpiry || '',
    });
    setModalOpen(true);
  };

  const validateProductForm = () => {
    const errs: Record<string, string> = {};
    if (form.name.trim().length < 2) {
      errs.name = 'Product name is required (min 2 characters).';
    }
    if (!editing && form.sku.trim().length < 2) {
      errs.sku = 'SKU is required (min 2 characters).';
    }
    if (!editing && form.barcode.trim().length < 4) {
      errs.barcode = 'Barcode is required (min 4 characters).';
    }
    if (!form.categoryId) {
      errs.categoryId = 'Please select a category.';
    }
    if (form.hsnCode.trim().length < 2) {
      errs.hsnCode = 'HSN code is required (min 2 characters).';
    }
    if (
      form.costPrice.trim() === '' ||
      Number.isNaN(Number(form.costPrice)) ||
      Number(form.costPrice) <= 0
    ) {
      errs.costPrice = 'Cost price must be greater than ₹0.';
    }
    if (
      form.sellingPrice.trim() === '' ||
      Number.isNaN(Number(form.sellingPrice)) ||
      Number(form.sellingPrice) <= 0
    ) {
      errs.sellingPrice = 'Selling price must be greater than ₹0.';
    }
    if (
      form.mrp.trim() === '' ||
      Number.isNaN(Number(form.mrp)) ||
      Number(form.mrp) <= 0
    ) {
      errs.mrp = 'MRP must be greater than ₹0.';
    } else if (
      Number(form.sellingPrice) > 0 &&
      Number(form.sellingPrice) > Number(form.mrp)
    ) {
      errs.sellingPrice = 'Selling price cannot exceed MRP.';
    }
    if (!editing && (Number.isNaN(Number(form.openingStock)) || Number(form.openingStock) < 0)) {
      errs.openingStock = 'Opening stock cannot be negative.';
    }
    if (Number.isNaN(Number(form.reorderLevel)) || Number(form.reorderLevel) < 0) {
      errs.reorderLevel = 'Reorder level cannot be negative.';
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!validateProductForm()) return;

    setSaving(true);
    try {
      if (editing) {
        await apiFetch(`/products/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: form.name.trim(),
            categoryId: Number(form.categoryId),
            brand: form.brand.trim(),
            unit: form.unit,
            hsnCode: form.hsnCode.trim(),
            gstRate: Number(form.gstRate),
            costPrice: Number(form.costPrice),
            sellingPrice: Number(form.sellingPrice),
            mrp: Number(form.mrp),
            reorderLevel: Number(form.reorderLevel),
          }),
        });
      } else {
        await apiFetch('/products', {
          method: 'POST',
          body: JSON.stringify({
            name: form.name.trim(),
            sku: form.sku.trim(),
            barcode: form.barcode.trim(),
            categoryId: Number(form.categoryId),
            brand: form.brand.trim(),
            unit: form.unit,
            hsnCode: form.hsnCode.trim(),
            gstRate: Number(form.gstRate),
            costPrice: Number(form.costPrice),
            sellingPrice: Number(form.sellingPrice),
            mrp: Number(form.mrp),
            openingStock: Number(form.openingStock) || 0,
            reorderLevel: Number(form.reorderLevel) || 10,
            batchNumber: form.batchNumber || undefined,
            expiryDate: form.expiryDate || undefined,
          }),
        });
      }
      setModalOpen(false);
      await loadData();
      onCatalogChanged();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to save product.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeactivate = useCallback(
    async (prod: Product) => {
      try {
        await apiFetch(`/products/${prod.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            status: prod.status === 'active' ? 'inactive' : 'active',
          }),
        });
        await loadData();
        onCatalogChanged();
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to update product status.'
        );
      }
    },
    [apiFetch, loadData, onCatalogChanged]
  );

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (catName.trim().length < 2) {
      setCatNameError('Category name is required (min 2 characters).');
      return;
    }
    setCatNameError('');
    try {
      await apiFetch('/categories', {
        method: 'POST',
        body: JSON.stringify({ name: catName.trim(), description: catDesc.trim() }),
      });
      setCatName('');
      setCatDesc('');
      setCatModalOpen(false);
      await loadData();
    } catch (err) {
      setCatNameError(
        err instanceof Error ? err.message : 'Unable to create category.'
      );
    }
  };

  const productColumns = useMemo<DataTableColumn<Product>[]>(() => {
    const cols: DataTableColumn<Product>[] = [
      {
        key: 'name',
        header: 'Product / Brand',
        render: (p) => (
          <>
            <p className="font-semibold text-[#1D1F28]">{p.name}</p>
            <p className="text-[11px] text-slate-400">
              {p.brand} · Unit: {p.unit}
            </p>
          </>
        ),
      },
      {
        key: 'sku',
        header: 'SKU & Barcode',
        cellClassName: 'tabular-nums',
        render: (p) => (
          <>
            <p className="font-medium text-slate-700">{p.sku}</p>
            <p className="text-[11px] text-slate-400">{p.barcode}</p>
          </>
        ),
      },
      {
        key: 'category',
        header: 'Category',
        cellClassName: 'text-slate-600',
        render: (p) => p.categoryName,
      },
      {
        key: 'gst',
        header: 'HSN / GST',
        cellClassName: 'tabular-nums',
        render: (p) => (
          <>
            <p className="font-medium text-slate-700">{p.hsnCode}</p>
            <p className="text-[11px] text-[#4E6EF2]">GST {p.gstRate}%</p>
          </>
        ),
      },
      {
        key: 'cost',
        header: 'Cost',
        align: 'right',
        cellClassName: 'tabular-nums text-slate-600',
        render: (p) => formatINR(p.costPrice),
      },
      {
        key: 'price',
        header: 'Selling / MRP',
        align: 'right',
        cellClassName: 'tabular-nums',
        render: (p) => (
          <>
            <p className="font-semibold text-slate-900">
              {formatINR(p.sellingPrice)}
            </p>
            <p className="text-[11px] text-slate-400">
              MRP {formatINR(p.mrp)}
            </p>
          </>
        ),
      },
      {
        key: 'stock',
        header: 'Stock',
        align: 'right',
        cellClassName: 'tabular-nums',
        render: (p) => {
          const isLow = p.quantityOnHand <= p.reorderLevel;
          return (
            <span
              className={`inline-flex rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${
                isLow
                  ? 'bg-[#FDECEC] text-[#D93848]'
                  : 'bg-[#E9F9EE] text-[#1D8A43]'
              }`}
            >
              {p.quantityOnHand} {p.unit}
            </span>
          );
        },
      },
      {
        key: 'status',
        header: 'Status',
        render: (p) => (
          <span
            className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
              p.status === 'active'
                ? 'bg-[#CDE89B] text-[#3F6212]'
                : 'bg-slate-100 text-slate-500'
            }`}
          >
            {p.status}
          </span>
        ),
      },
    ];

    if (canManage) {
      cols.push({
        key: 'actions',
        header: 'Actions',
        align: 'right',
        render: (p) => (
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => openEditModal(p)}
              title="Edit product"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 text-slate-600 hover:bg-slate-100"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleDeactivate(p)}
              title={
                p.status === 'active'
                  ? 'Deactivate product'
                  : 'Reactivate product'
              }
              className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 text-slate-600 hover:bg-rose-50 hover:text-rose-600"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ),
      });
    }

    return cols;
  }, [canManage, handleDeactivate]);

  const categoryFilterOptions = useMemo(
    () => [
      { value: 'all', label: `All Categories (${categories.length})` },
      ...categories.map((c) => ({ value: String(c.id), label: c.name })),
    ],
    [categories]
  );

  const categoryOptions = useMemo(
    () => categories.map((c) => ({ value: String(c.id), label: c.name })),
    [categories]
  );

  return (
    <div className="flex flex-col gap-5">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
          <div className="grid grid-cols-2 rounded-full border border-slate-200/70 bg-[#F5F7FB] p-1 sm:inline-flex sm:items-center">
            <button
              type="button"
              onClick={() => setStatusTab('active')}
              className={`min-h-[36px] rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-all whitespace-nowrap sm:min-h-0 sm:px-4 ${
                statusTab === 'active'
                  ? 'bg-[#4E6EF2] text-white shadow-[0_3px_10px_rgba(78,110,242,0.3)]'
                  : 'text-[#525866] hover:text-[#1D1F28]'
              }`}
            >
              Active Products
            </button>
            <button
              type="button"
              onClick={() => setStatusTab('all')}
              className={`min-h-[36px] rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-all whitespace-nowrap sm:min-h-0 sm:px-4 ${
                statusTab === 'all'
                  ? 'bg-[#4E6EF2] text-white shadow-[0_3px_10px_rgba(78,110,242,0.3)]'
                  : 'text-[#525866] hover:text-[#1D1F28]'
              }`}
            >
              All Catalog
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:flex sm:items-center sm:gap-3">
            <TextInput
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search SKU, barcode, item"
              leftIcon={<Search className="h-4 w-4 text-[#C4A035]" />}
              containerClassName="w-full sm:w-[240px]"
              className="h-[40px] rounded-full sm:h-[38px]"
            />

            <SelectInput
              aria-label="Filter by category"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              options={categoryFilterOptions}
              containerClassName="w-full sm:w-auto"
              className="h-[40px] rounded-full sm:h-[38px]"
            />
          </div>
        </div>

        {canManage && (
          <div className="grid grid-cols-2 gap-2.5 sm:flex sm:items-center">
            <button
              type="button"
              onClick={() => setCatModalOpen(true)}
              className="inline-flex h-[40px] items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 text-[12.5px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap sm:h-[38px]"
            >
              <FolderPlus className="h-4 w-4 text-[#4E6EF2]" />
              Category
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex h-[40px] items-center justify-center gap-1.5 rounded-full bg-[#18181B] px-4 text-[12.5px] font-medium text-white shadow-sm hover:bg-[#27272A] whitespace-nowrap sm:h-[38px]"
            >
              <Plus className="h-4 w-4" />
              New Product
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-[12.5px] text-rose-700">
          {error}
        </div>
      )}

      {/* Products Data Table */}
      <DataTable
        columns={productColumns}
        data={filteredProducts}
        rowKey={(p) => p.id}
        loading={loading}
        emptyMessage="No matching products found."
        minWidthClassName="min-w-[920px]"
      />

      {/* Create / Edit Product Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="max-h-[92dvh] w-full max-w-[600px] overflow-y-auto rounded-t-[24px] bg-white p-5 shadow-2xl sm:rounded-[24px] sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EEF3FF] text-[#4E6EF2]">
                  <Package className="h-4.5 w-4.5" />
                </span>
                <h2 className="text-[16.5px] font-semibold text-[#1D1F28]">
                  {editing ? 'Edit Product' : 'Add New Product'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-500"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {formError && (
              <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-[12px] font-medium text-rose-700">
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveProduct} noValidate className="space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <TextInput
                  label="Product Name"
                  required
                  value={form.name}
                  onChange={(e) => {
                    setForm({ ...form, name: e.target.value });
                    clearFieldError('name');
                  }}
                  error={fieldErrors.name}
                  placeholder="e.g., Idhayam Gingelly Oil 1L"
                  containerClassName="sm:col-span-2"
                />
                <TextInput
                  label="SKU (Unique)"
                  required
                  disabled={Boolean(editing)}
                  value={form.sku}
                  onChange={(e) => {
                    setForm({ ...form, sku: e.target.value });
                    clearFieldError('sku');
                  }}
                  error={fieldErrors.sku}
                  placeholder="STP-009"
                />
                <TextInput
                  label="Barcode (Unique EAN/UPC)"
                  required
                  disabled={Boolean(editing)}
                  value={form.barcode}
                  onChange={(e) => {
                    setForm({ ...form, barcode: e.target.value });
                    clearFieldError('barcode');
                  }}
                  error={fieldErrors.barcode}
                  placeholder="8901234567890"
                  className="tabular-nums"
                />
                <SelectInput
                  label="Category"
                  required
                  value={form.categoryId}
                  onChange={(e) => {
                    setForm({ ...form, categoryId: e.target.value });
                    clearFieldError('categoryId');
                  }}
                  error={fieldErrors.categoryId}
                  placeholder="Select category"
                  options={categoryOptions}
                />
                <TextInput
                  label="Brand"
                  value={form.brand}
                  onChange={(e) => setForm({ ...form, brand: e.target.value })}
                  placeholder="Brand name"
                />
                <SelectInput
                  label="Unit"
                  required
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                  options={UNIT_OPTIONS}
                />
                <div className="grid grid-cols-2 gap-2">
                  <TextInput
                    label="HSN Code"
                    required
                    value={form.hsnCode}
                    onChange={(e) => {
                      setForm({ ...form, hsnCode: e.target.value });
                      clearFieldError('hsnCode');
                    }}
                    error={fieldErrors.hsnCode}
                    className="tabular-nums"
                  />
                  <SelectInput
                    label="GST %"
                    required
                    value={form.gstRate}
                    onChange={(e) =>
                      setForm({ ...form, gstRate: e.target.value })
                    }
                    options={GST_OPTIONS}
                    className="tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <TextInput
                  label="Cost Price (₹)"
                  type="number"
                  step="0.01"
                  required
                  value={form.costPrice}
                  onChange={(e) => {
                    setForm({ ...form, costPrice: e.target.value });
                    clearFieldError('costPrice');
                  }}
                  error={fieldErrors.costPrice}
                  className="tabular-nums"
                />
                <TextInput
                  label="Selling Price (₹)"
                  type="number"
                  step="0.01"
                  required
                  value={form.sellingPrice}
                  onChange={(e) => {
                    setForm({ ...form, sellingPrice: e.target.value });
                    clearFieldError('sellingPrice');
                  }}
                  error={fieldErrors.sellingPrice}
                  className="tabular-nums"
                />
                <TextInput
                  label="MRP (₹)"
                  type="number"
                  step="0.01"
                  required
                  value={form.mrp}
                  onChange={(e) => {
                    setForm({ ...form, mrp: e.target.value });
                    clearFieldError('mrp');
                  }}
                  error={fieldErrors.mrp}
                  className="tabular-nums"
                />
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {!editing && (
                  <TextInput
                    label="Opening Stock"
                    type="number"
                    step="0.001"
                    min="0"
                    value={form.openingStock}
                    onChange={(e) => {
                      setForm({ ...form, openingStock: e.target.value });
                      clearFieldError('openingStock');
                    }}
                    error={fieldErrors.openingStock}
                    className="tabular-nums"
                  />
                )}
                <TextInput
                  label="Reorder Level"
                  type="number"
                  step="0.001"
                  min="0"
                  value={form.reorderLevel}
                  onChange={(e) => {
                    setForm({ ...form, reorderLevel: e.target.value });
                    clearFieldError('reorderLevel');
                  }}
                  error={fieldErrors.reorderLevel}
                  className="tabular-nums"
                />
                {!editing && (
                  <TextInput
                    label="Batch Expiry (Opt)"
                    type="date"
                    value={form.expiryDate}
                    onChange={(e) =>
                      setForm({ ...form, expiryDate: e.target.value })
                    }
                    className="tabular-nums"
                  />
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-3 sm:flex sm:justify-end">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[42px] rounded-full border border-slate-200 px-4 py-2 text-[12.5px] font-medium text-slate-600 sm:min-h-0"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[42px] rounded-full bg-[#18181B] px-5 py-2 text-[12.5px] font-medium text-white disabled:opacity-50 sm:min-h-0"
                >
                  {saving
                    ? 'Saving...'
                    : editing
                      ? 'Save Changes'
                      : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Category Modal */}
      {catModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={() => {
            setCatModalOpen(false);
            setCatNameError('');
          }}
        >
          <div
            className="w-full max-w-[400px] rounded-t-[24px] bg-white p-5 shadow-2xl sm:rounded-[24px] sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-[16px] font-semibold text-[#1D1F28]">
              Create Product Category
            </h3>
            <form
              onSubmit={handleCreateCategory}
              noValidate
              className="mt-4 space-y-3"
            >
              <TextInput
                label="Category Name"
                required
                value={catName}
                onChange={(e) => {
                  setCatName(e.target.value);
                  if (catNameError) setCatNameError('');
                }}
                error={catNameError || undefined}
                placeholder="e.g., Fresh Produce"
              />
              <TextInput
                label="Description"
                value={catDesc}
                onChange={(e) => setCatDesc(e.target.value)}
                placeholder="Short description"
              />
              <div className="grid grid-cols-2 gap-2 pt-2 sm:flex sm:justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setCatModalOpen(false);
                    setCatNameError('');
                  }}
                  className="min-h-[42px] rounded-full border border-slate-200 px-4 py-2 text-[12.5px] font-medium text-slate-600 sm:min-h-0"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] rounded-full bg-[#18181B] px-5 py-2 text-[12.5px] font-medium text-white sm:min-h-0"
                >
                  Add Category
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
