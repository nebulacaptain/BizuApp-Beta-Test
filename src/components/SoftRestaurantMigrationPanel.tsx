import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  Download,
  FileSpreadsheet,
  Lock,
  Package,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Truck,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  PAYMENT_METHOD_LABELS,
  PRODUCT_COLOR_SWATCHES,
  type Branch,
  type CustomerRecord,
  type Product,
  type SupplierRecord,
} from '../types/bizu';
import type { BatchUpsertProductInput } from '../services/bizuService';
import {
  importSoftRestaurantCustomersToFirestore,
  importSoftRestaurantExpensesToFirestore,
  importSoftRestaurantSalesToFirestore,
  importSoftRestaurantSuppliersToFirestore,
  type MigrationProgress,
} from '../services/softRestaurantMigrationService';
import { formatCurrency, roundMoney } from '../utils/calculations';
import type { ActiveOperatorSession } from '../utils/securityPermissions';
import {
  buildSoftRestaurantCustomersPreview,
  buildSoftRestaurantExpensesPreview,
  buildSoftRestaurantPreview,
  buildSoftRestaurantSalesPreview,
  buildSoftRestaurantSuppliersPreview,
  detectSoftRestaurantColumns,
  detectSoftRestaurantCustomerColumns,
  detectSoftRestaurantExpenseColumns,
  detectSoftRestaurantSalesColumns,
  detectSoftRestaurantSupplierColumns,
  downloadSoftRestaurantFullMigrationTemplateExcel,
  parseSoftRestaurantFile,
  type ParsedSpreadsheetTable,
  type SoftRestaurantColumnMapping,
  type SoftRestaurantCustomerMapping,
  type SoftRestaurantDatasetKind,
  type SoftRestaurantExpenseMapping,
  type SoftRestaurantSalesMapping,
  type SoftRestaurantSupplierMapping,
} from '../utils/softRestaurantImport';

interface Props {
  uid: string;
  activeBranch: Branch | null;
  defaultManagerName: string;
  products: Product[];
  customers: CustomerRecord[];
  suppliers: SupplierRecord[];
  cutsCount?: number;
  isAdmin?: boolean;
  activeOperatorSession?: ActiveOperatorSession;
  onRequestOwnerSwitch?: () => void;
  onBatchUpsertProducts: (items: BatchUpsertProductInput[]) => Promise<{ created: number; updated: number }>;
  onCreateProduct?: (params: {
    branchId: string;
    sku: string;
    name: string;
    category: string;
    price: number;
    cost?: number;
    stock?: number;
    minStock?: number;
    trackStock?: boolean;
    barcode?: string;
    color: string;
    active?: boolean;
  }) => Promise<void>;
  onUpdateProduct?: (
    product: Product,
    updates: Partial<{
      branchId: string;
      sku: string;
      name: string;
      category: string;
      price: number;
      cost: number;
      stock: number;
      minStock: number;
      trackStock: boolean;
      barcode: string;
      color: string;
      active: boolean;
    }>,
  ) => Promise<void>;
  onDeleteProduct?: (productId: string) => Promise<void>;
  onDeleteProductsByCategory?: (options?: {
    category?: string;
    branchId?: string;
  }) => Promise<number>;
  onCreateCustomer?: (params: {
    branchId: string;
    name: string;
    phone?: string;
    reference?: string;
    notes?: string;
  }) => Promise<void>;
  onDeleteCustomer?: (customerId: string) => Promise<void>;
  onDeleteCustomersBatch?: (options?: { branchId?: string }) => Promise<number>;
  onCreateSupplier?: (params: {
    branchId: string;
    name: string;
    contactName?: string;
    phone?: string;
    email?: string;
    category?: string;
    rfc?: string;
    notes?: string;
  }) => Promise<void>;
  onDeleteSupplier?: (supplierId: string) => Promise<void>;
  onDeleteSuppliersBatch?: (options?: {
    branchId?: string;
    category?: string;
  }) => Promise<number>;
  onDeleteSalesByScope?: (options?: {
    branchId?: string;
  }) => Promise<{ deletedOrders: number; affectedCuts: number }>;
  onDeleteExpensesByScope?: (options?: {
    branchId?: string;
    category?: string;
  }) => Promise<{ deletedExpenses: number; affectedCuts: number }>;
  onMigrationComplete?: (kind: SoftRestaurantDatasetKind, summary: string) => void;
}

const DATASET_MODES: {
  id: SoftRestaurantDatasetKind;
  label: string;
  shortLabel: string;
  shortDesc: string;
  srPath: string;
  icon: typeof Package;
}[] = [
  {
    id: 'products',
    label: 'Productos',
    shortLabel: 'Productos',
    shortDesc: 'Catálogo, categorías, precios en caja POS, costos y stock',
    srPath: 'Soft Restaurant 9–12 → Catálogos → Productos / Platillos → Exportar a Excel (.xlsx / .csv / .xml)',
    icon: Package,
  },
  {
    id: 'sales',
    label: 'Ventas y Cortes',
    shortLabel: 'Ventas',
    shortDesc: 'Tickets, Ventas por Producto (SR12), métodos de pago y cortes diarios',
    srPath: 'Soft Restaurant 9–12 → Reportes → Módulo de Ventas (Ventas Generales / Ventas por Producto / Cortes)',
    icon: Receipt,
  },
  {
    id: 'expenses',
    label: 'Gastos y Compras',
    shortLabel: 'Gastos',
    shortDesc: 'Egresos y compras históricas agrupadas por corte diario',
    srPath: 'Soft Restaurant 9–12 → Reportes → Compras / Retiros y Gastos de Caja → Exportar a Excel',
    icon: ShoppingBag,
  },
  {
    id: 'customers',
    label: 'Clientes',
    shortLabel: 'Clientes',
    shortDesc: 'Directorio de clientes, teléfonos, dirección y acumulado',
    srPath: 'Soft Restaurant 9–12 → Catálogos → Clientes → Exportar a Excel',
    icon: Users,
  },
  {
    id: 'suppliers',
    label: 'Proveedores',
    shortLabel: 'Proveedores',
    shortDesc: 'Catálogo de proveedores, contacto, teléfono, correo y RFC',
    srPath: 'Soft Restaurant 9–12 → Catálogos → Proveedores → Exportar a Excel',
    icon: Truck,
  },
];

export function SoftRestaurantMigrationPanel({
  uid,
  activeBranch,
  defaultManagerName,
  products,
  customers,
  suppliers,
  cutsCount = 0,
  isAdmin = false,
  activeOperatorSession,
  onRequestOwnerSwitch,
  onBatchUpsertProducts,
  onCreateProduct,
  onUpdateProduct,
  onDeleteProduct,
  onDeleteProductsByCategory,
  onCreateCustomer,
  onDeleteCustomer,
  onDeleteCustomersBatch,
  onCreateSupplier,
  onDeleteSupplier,
  onDeleteSuppliersBatch,
  onDeleteSalesByScope,
  onDeleteExpensesByScope,
  onMigrationComplete,
}: Props) {
  const canManageDatabase = Boolean(isAdmin || activeOperatorSession?.type === 'owner');

  const [kind, setKind] = useState<SoftRestaurantDatasetKind>('products');
  const [showGuide, setShowGuide] = useState(false);
  const [rawFile, setRawFile] = useState<File | null>(null);
  const [table, setTable] = useState<ParsedSpreadsheetTable | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);
  const [downloadingTpl, setDownloadingTpl] = useState(false);

  // Manage existing records state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProductCategory, setSelectedProductCategory] = useState<string>('all');
  const [selectedSupplierCategory, setSelectedSupplierCategory] = useState<string>('all');
  const [deleteBranchScope, setDeleteBranchScope] = useState<'branch' | 'all'>('all');
  const [deleteExpenseCategory, setDeleteExpenseCategory] = useState<string>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [manageBusy, setManageBusy] = useState(false);
  const [manageFeedback, setManageFeedback] = useState<string | null>(null);
  const [manageError, setManageError] = useState<string | null>(null);

  // Quick-add forms
  const [newProdName, setNewProdName] = useState('');
  const [newProdCategory, setNewProdCategory] = useState('General');
  const [newProdPrice, setNewProdPrice] = useState('');
  const [newProdCost, setNewProdCost] = useState('');
  const [newProdSku, setNewProdSku] = useState('');
  const [newProdBranch, setNewProdBranch] = useState<'all' | 'branch'>('all');

  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustRef, setNewCustRef] = useState('');

  const [newSupName, setNewSupName] = useState('');
  const [newSupCategory, setNewSupCategory] = useState('');
  const [newSupContact, setNewSupContact] = useState('');
  const [newSupPhone, setNewSupPhone] = useState('');
  const [newSupRfc, setNewSupRfc] = useState('');

  // Inline product price editing
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [editingPriceValue, setEditingPriceValue] = useState('');
  const [savingPriceId, setSavingPriceId] = useState<string | null>(null);

  // Per-dataset column mappings
  const [productMap, setProductMap] = useState<SoftRestaurantColumnMapping>({
    skuCol: -1,
    nameCol: 0,
    categoryCol: -1,
    priceCol: 1,
    activeCol: -1,
    costCol: -1,
    stockCol: -1,
    minStockCol: -1,
    barcodeCol: -1,
  });
  const [salesMap, setSalesMap] = useState<SoftRestaurantSalesMapping>({
    dateCol: 0,
    timeCol: -1,
    folioCol: -1,
    shiftCol: -1,
    paymentCol: -1,
    amountCol: 1,
    descriptionCol: -1,
    qtyCol: -1,
    accountCol: -1,
    statusCol: -1,
  });
  const [expenseMap, setExpenseMap] = useState<SoftRestaurantExpenseMapping>({
    dateCol: 0,
    timeCol: -1,
    folioCol: -1,
    shiftCol: -1,
    conceptCol: 1,
    categoryCol: -1,
    managerCol: -1,
    amountCol: 2,
    noteCol: -1,
  });
  const [customerMap, setCustomerMap] = useState<SoftRestaurantCustomerMapping>({
    nameCol: 0,
    phoneCol: -1,
    referenceCol: -1,
    notesCol: -1,
    visitsCol: -1,
    totalSpentCol: -1,
  });
  const [supplierMap, setSupplierMap] = useState<SoftRestaurantSupplierMapping>({
    nameCol: 0,
    contactCol: -1,
    phoneCol: -1,
    emailCol: -1,
    categoryCol: -1,
    rfcCol: -1,
    notesCol: -1,
  });

  // Import options
  const [updateExisting, setUpdateExisting] = useState(true);
  const [groupByFolio, setGroupByFolio] = useState(true);
  const [closeHistoricalCuts, setCloseHistoricalCuts] = useState(true);
  const [productScopeBranch, setProductScopeBranch] = useState<'all' | 'branch'>('all');
  const [fallbackReportDate, setFallbackReportDate] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });

  // Import execution state
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<MigrationProgress | null>(null);
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeModeMeta = DATASET_MODES.find((m) => m.id === kind) ?? DATASET_MODES[0];

  // Derived categories & filtered lists
  const productCategories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of products) {
      const cat = (p.category || 'General').trim() || 'General';
      counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0], 'es'));
  }, [products]);

  const supplierCategories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of suppliers) {
      const cat = (s.category || '').trim();
      if (!cat) continue;
      counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0], 'es'));
  }, [suppliers]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (
        selectedProductCategory !== 'all' &&
        (p.category || 'General').trim() !== selectedProductCategory
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, selectedProductCategory, searchQuery]);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.reference.toLowerCase().includes(q),
    );
  }, [customers, searchQuery]);

  const filteredSuppliers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return suppliers.filter((s) => {
      if (
        selectedSupplierCategory !== 'all' &&
        (s.category || '').trim() !== selectedSupplierCategory
      ) {
        return false;
      }
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.contactName.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q) ||
        s.rfc.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q)
      );
    });
  }, [suppliers, selectedSupplierCategory, searchQuery]);

  const datasetCounts: Record<SoftRestaurantDatasetKind, string> = {
    products: String(products.length),
    sales: `${cutsCount} corte${cutsCount === 1 ? '' : 's'}`,
    expenses: `${cutsCount} corte${cutsCount === 1 ? '' : 's'}`,
    customers: String(customers.length),
    suppliers: String(suppliers.length),
  };

  function applyAutoDetect(parsed: ParsedSpreadsheetTable, targetKind: SoftRestaurantDatasetKind) {
    if (targetKind === 'products') {
      setProductMap(detectSoftRestaurantColumns(parsed.headers, parsed.rows));
    } else if (targetKind === 'sales') {
      setSalesMap(detectSoftRestaurantSalesColumns(parsed.headers));
    } else if (targetKind === 'expenses') {
      setExpenseMap(detectSoftRestaurantExpenseColumns(parsed.headers));
    } else if (targetKind === 'customers') {
      setCustomerMap(detectSoftRestaurantCustomerColumns(parsed.headers));
    } else {
      setSupplierMap(detectSoftRestaurantSupplierColumns(parsed.headers));
    }
  }

  function handleSwitchKind(nextKind: SoftRestaurantDatasetKind) {
    setKind(nextKind);
    setResultMsg(null);
    setImportError(null);
    setManageFeedback(null);
    setManageError(null);
    setConfirmBulkDelete(false);
    setShowAddForm(false);
    setSearchQuery('');
    setEditingPriceId(null);
    if (table) {
      applyAutoDetect(table, nextKind);
    }
  }

  async function loadSpreadsheet(file: File, sheetName?: string) {
    if (!canManageDatabase) {
      setParseError('Solo el dueño de la cuenta o administrador puede importar a la base de datos.');
      return;
    }
    setLoadingFile(true);
    setParseError(null);
    setResultMsg(null);
    setImportError(null);
    try {
      const parsed = await parseSoftRestaurantFile(file, sheetName);
      setRawFile(file);
      setTable(parsed);
      if (parsed.detectedReportDate) {
        setFallbackReportDate(parsed.detectedReportDate);
      }
      applyAutoDetect(parsed, kind);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'No se pudo leer el archivo Excel o CSV.');
      setTable(null);
    } finally {
      setLoadingFile(false);
    }
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    await loadSpreadsheet(file);
    e.target.value = '';
  }

  async function handleChangeSheet(nextSheet: string) {
    if (!rawFile) return;
    await loadSpreadsheet(rawFile, nextSheet);
  }

  async function handleDownloadTemplate() {
    setDownloadingTpl(true);
    try {
      await downloadSoftRestaurantFullMigrationTemplateExcel();
    } finally {
      setDownloadingTpl(false);
    }
  }

  function clearLoadedFile() {
    setRawFile(null);
    setTable(null);
    setParseError(null);
    setResultMsg(null);
    setImportError(null);
    setProgress(null);
  }

  // Quick manual add handlers (Owner/Admin only)
  async function handleQuickAddProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!canManageDatabase || !onCreateProduct) return;
    const cleanName = newProdName.trim();
    const parsedPrice = Number(newProdPrice.replace(',', '.'));
    if (!cleanName) {
      setManageError('Escribe el nombre del producto.');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setManageError('Escribe un precio de venta válido (0 o mayor).');
      return;
    }
    const parsedCost = newProdCost.trim() ? Number(newProdCost.replace(',', '.')) : 0;
    const cleanCategory = newProdCategory.trim() || 'General';
    setManageBusy(true);
    setManageError(null);
    setManageFeedback(null);
    try {
      await onCreateProduct({
        branchId: newProdBranch === 'branch' && activeBranch ? activeBranch.id : 'all',
        sku: newProdSku.trim(),
        name: cleanName,
        category: cleanCategory,
        price: roundMoney(parsedPrice),
        cost: Number.isFinite(parsedCost) && parsedCost >= 0 ? roundMoney(parsedCost) : 0,
        color: PRODUCT_COLOR_SWATCHES[cleanCategory.length % PRODUCT_COLOR_SWATCHES.length],
        active: true,
      });
      setNewProdName('');
      setNewProdPrice('');
      setNewProdCost('');
      setNewProdSku('');
      setShowAddForm(false);
      setManageFeedback(
        `Producto "${cleanName}" agregado con precio ${formatCurrency(roundMoney(parsedPrice))} (ya visible en caja POS).`,
      );
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'No se pudo agregar el producto.');
    } finally {
      setManageBusy(false);
    }
  }

  async function handleQuickAddCustomer(e: React.FormEvent) {
    e.preventDefault();
    if (!canManageDatabase || !onCreateCustomer) return;
    const cleanName = newCustName.trim();
    if (!cleanName) {
      setManageError('Escribe el nombre del cliente.');
      return;
    }
    setManageBusy(true);
    setManageError(null);
    setManageFeedback(null);
    try {
      await onCreateCustomer({
        branchId: activeBranch?.id ?? 'all',
        name: cleanName,
        phone: newCustPhone.trim(),
        reference: newCustRef.trim(),
      });
      setNewCustName('');
      setNewCustPhone('');
      setNewCustRef('');
      setShowAddForm(false);
      setManageFeedback(`Cliente "${cleanName}" agregado a la base de datos.`);
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'No se pudo agregar el cliente.');
    } finally {
      setManageBusy(false);
    }
  }

  async function handleQuickAddSupplier(e: React.FormEvent) {
    e.preventDefault();
    if (!canManageDatabase || !onCreateSupplier) return;
    const cleanName = newSupName.trim();
    if (!cleanName) {
      setManageError('Escribe el nombre del proveedor.');
      return;
    }
    setManageBusy(true);
    setManageError(null);
    setManageFeedback(null);
    try {
      await onCreateSupplier({
        branchId: activeBranch?.id ?? 'all',
        name: cleanName,
        category: newSupCategory.trim(),
        contactName: newSupContact.trim(),
        phone: newSupPhone.trim(),
        rfc: newSupRfc.trim().toUpperCase(),
      });
      setNewSupName('');
      setNewSupCategory('');
      setNewSupContact('');
      setNewSupPhone('');
      setNewSupRfc('');
      setShowAddForm(false);
      setManageFeedback(`Proveedor "${cleanName}" agregado a la base de datos.`);
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'No se pudo agregar el proveedor.');
    } finally {
      setManageBusy(false);
    }
  }

  async function handleSaveInlinePrice(product: Product) {
    if (!canManageDatabase || !onUpdateProduct) return;
    const parsed = Number(editingPriceValue.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed < 0) {
      setManageError('Ingresa un precio válido.');
      return;
    }
    const cleanPrice = roundMoney(parsed);
    setSavingPriceId(product.id);
    setManageError(null);
    setManageFeedback(null);
    try {
      await onUpdateProduct(product, { price: cleanPrice });
      setEditingPriceId(null);
      setManageFeedback(
        `Precio de "${product.name}" actualizado a ${formatCurrency(cleanPrice)} en catálogo y caja POS.`,
      );
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'No se pudo actualizar el precio.');
    } finally {
      setSavingPriceId(null);
    }
  }

  async function handleDeleteSingleItem(id: string, label: string) {
    if (!canManageDatabase) return;
    setManageBusy(true);
    setManageError(null);
    setManageFeedback(null);
    try {
      if (kind === 'products' && onDeleteProduct) {
        await onDeleteProduct(id);
      } else if (kind === 'customers' && onDeleteCustomer) {
        await onDeleteCustomer(id);
      } else if (kind === 'suppliers' && onDeleteSupplier) {
        await onDeleteSupplier(id);
      }
      setManageFeedback(`"${label}" eliminado de la base de datos.`);
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'No se pudo eliminar el registro.');
    } finally {
      setManageBusy(false);
    }
  }

  async function handleConfirmBulkDelete() {
    if (!canManageDatabase) return;
    setManageBusy(true);
    setManageError(null);
    setManageFeedback(null);
    try {
      if (kind === 'products' && onDeleteProductsByCategory) {
        const cat = selectedProductCategory === 'all' ? undefined : selectedProductCategory;
        const count = await onDeleteProductsByCategory({ category: cat });
        if (cat) setSelectedProductCategory('all');
        setManageFeedback(
          count > 0
            ? `Se eliminaron ${count} producto(s)${cat ? ` de la categoría "${cat}"` : ' del catálogo'}.`
            : 'No se encontraron productos para eliminar en esa categoría.',
        );
      } else if (kind === 'customers' && onDeleteCustomersBatch) {
        const branchId = deleteBranchScope === 'branch' ? activeBranch?.id : undefined;
        const count = await onDeleteCustomersBatch({ branchId });
        setManageFeedback(
          count > 0
            ? `Se eliminaron ${count} cliente(s) de la base de datos.`
            : 'No se encontraron clientes para eliminar.',
        );
      } else if (kind === 'suppliers' && onDeleteSuppliersBatch) {
        const cat = selectedSupplierCategory === 'all' ? undefined : selectedSupplierCategory;
        const count = await onDeleteSuppliersBatch({ category: cat });
        if (cat) setSelectedSupplierCategory('all');
        setManageFeedback(
          count > 0
            ? `Se eliminaron ${count} proveedor(es)${cat ? ` de la categoría "${cat}"` : ''}.`
            : 'No se encontraron proveedores para eliminar.',
        );
      } else if (kind === 'sales' && onDeleteSalesByScope) {
        const branchId = deleteBranchScope === 'branch' ? activeBranch?.id : undefined;
        const res = await onDeleteSalesByScope({ branchId });
        setManageFeedback(
          res.deletedOrders > 0
            ? `Se eliminaron ${res.deletedOrders} venta(s) de ${res.affectedCuts} corte(s).`
            : 'No se encontraron ventas registradas en ese alcance.',
        );
      } else if (kind === 'expenses' && onDeleteExpensesByScope) {
        const branchId = deleteBranchScope === 'branch' ? activeBranch?.id : undefined;
        const category = deleteExpenseCategory === 'all' ? undefined : deleteExpenseCategory;
        const res = await onDeleteExpensesByScope({ branchId, category });
        setManageFeedback(
          res.deletedExpenses > 0
            ? `Se eliminaron ${res.deletedExpenses} gasto(s)${category ? ` (${category})` : ''} en ${res.affectedCuts} corte(s).`
            : 'No se encontraron gastos registrados con ese filtro.',
        );
      }
      setConfirmBulkDelete(false);
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'No se pudo completar el borrado.');
    } finally {
      setManageBusy(false);
    }
  }

  // Live Previews for Excel/CSV/XML import
  const productPreview = useMemo(() => {
    if (!table || kind !== 'products') return [];
    return buildSoftRestaurantPreview(table, productMap, products, updateExisting);
  }, [table, kind, productMap, products, updateExisting]);

  const salesPreview = useMemo(() => {
    if (!table || kind !== 'sales') return [];
    return buildSoftRestaurantSalesPreview(table, salesMap, products, {
      groupByFolio,
      fallbackDate: fallbackReportDate,
    });
  }, [table, kind, salesMap, products, groupByFolio, fallbackReportDate]);

  const expensesPreview = useMemo(() => {
    if (!table || kind !== 'expenses') return [];
    return buildSoftRestaurantExpensesPreview(table, expenseMap, defaultManagerName || 'Caja');
  }, [table, kind, expenseMap, defaultManagerName]);

  const customersPreview = useMemo(() => {
    if (!table || kind !== 'customers') return [];
    return buildSoftRestaurantCustomersPreview(table, customerMap, customers, updateExisting);
  }, [table, kind, customerMap, customers, updateExisting]);

  const suppliersPreview = useMemo(() => {
    if (!table || kind !== 'suppliers') return [];
    return buildSoftRestaurantSuppliersPreview(table, supplierMap, suppliers, updateExisting);
  }, [table, kind, supplierMap, suppliers, updateExisting]);

  const summary = useMemo(() => {
    if (kind === 'products') {
      const newCount = productPreview.filter((r) => r.status === 'new').length;
      const updateCount = productPreview.filter((r) => r.status === 'update').length;
      const skipCount = productPreview.filter((r) => r.status === 'skip').length;
      return { newCount, updateCount, skipCount, totalAmount: 0, daysCount: 0 };
    }
    if (kind === 'sales') {
      const valid = salesPreview.filter((r) => r.status === 'new');
      const skipCount = salesPreview.filter((r) => r.status === 'skip').length;
      const days = new Set(valid.map((r) => r.date));
      const totalAmount = roundMoney(valid.reduce((acc, r) => acc + r.amount, 0));
      return { newCount: valid.length, updateCount: 0, skipCount, totalAmount, daysCount: days.size };
    }
    if (kind === 'expenses') {
      const valid = expensesPreview.filter((r) => r.status === 'new');
      const skipCount = expensesPreview.filter((r) => r.status === 'skip').length;
      const days = new Set(valid.map((r) => r.date));
      const totalAmount = roundMoney(valid.reduce((acc, r) => acc + r.amount, 0));
      return { newCount: valid.length, updateCount: 0, skipCount, totalAmount, daysCount: days.size };
    }
    if (kind === 'customers') {
      const newCount = customersPreview.filter((r) => r.status === 'new').length;
      const updateCount = customersPreview.filter((r) => r.status === 'update').length;
      const skipCount = customersPreview.filter((r) => r.status === 'skip').length;
      return { newCount, updateCount, skipCount, totalAmount: 0, daysCount: 0 };
    }
    const newCount = suppliersPreview.filter((r) => r.status === 'new').length;
    const updateCount = suppliersPreview.filter((r) => r.status === 'update').length;
    const skipCount = suppliersPreview.filter((r) => r.status === 'skip').length;
    return { newCount, updateCount, skipCount, totalAmount: 0, daysCount: 0 };
  }, [kind, productPreview, salesPreview, expensesPreview, customersPreview, suppliersPreview]);

  const actionableCount = summary.newCount + summary.updateCount;

  async function handleRunImport() {
    if (!canManageDatabase) {
      setImportError('Solo el dueño de la cuenta o administrador puede importar datos.');
      return;
    }
    if (!activeBranch) {
      setImportError('Selecciona una sucursal activa antes de importar datos.');
      return;
    }
    if (actionableCount === 0) {
      setImportError('No hay registros válidos para importar con el mapeo actual.');
      return;
    }

    setImporting(true);
    setImportError(null);
    setResultMsg(null);
    setProgress({ done: 0, total: actionableCount, message: 'Iniciando importación...' });

    try {
      let msg = '';
      if (kind === 'products') {
        const items: BatchUpsertProductInput[] = productPreview
          .filter((r) => r.status === 'new' || r.status === 'update')
          .map((r) => ({
            existingProduct: r.status === 'update' ? r.matchedProduct : undefined,
            branchId: productScopeBranch === 'branch' ? activeBranch.id : 'all',
            sku: r.sku,
            name: r.name,
            category: r.category,
            price: r.price,
            cost: r.cost,
            stock: r.stock,
            minStock: r.minStock,
            trackStock: r.trackStock,
            barcode: r.barcode,
            color: r.color,
            active: r.active,
          }));
        const res = await onBatchUpsertProducts(items);
        msg = `Catálogo importado: ${res.created} producto(s) nuevos y ${res.updated} actualizado(s). Sus precios ya se reflejan en POS y Catálogo.`;
      } else if (kind === 'sales') {
        const res = await importSoftRestaurantSalesToFirestore({
          uid,
          branch: activeBranch,
          rows: salesPreview,
          defaultManager: defaultManagerName || 'Migración Soft Restaurant',
          closeHistoricalCuts,
          onProgress: setProgress,
        });
        msg = `Ventas importadas en ${activeBranch.name}: ${res.createdOrders} venta(s) por ${formatCurrency(res.totalAmount)} en ${res.createdCuts} corte(s) nuevo(s) y ${res.reusedCuts} existente(s)${res.skippedDuplicates > 0 ? ` (${res.skippedDuplicates} duplicado(s) omitidos)` : ''}.`;
      } else if (kind === 'expenses') {
        const res = await importSoftRestaurantExpensesToFirestore({
          uid,
          branch: activeBranch,
          rows: expensesPreview,
          defaultManager: defaultManagerName || 'Caja',
          closeHistoricalCuts,
          onProgress: setProgress,
        });
        msg = `Gastos importados en ${activeBranch.name}: ${res.createdExpenses} gasto(s) por ${formatCurrency(res.totalAmount)} en ${res.createdCuts} corte(s) nuevo(s) y ${res.reusedCuts} existente(s)${res.skippedDuplicates > 0 ? ` (${res.skippedDuplicates} duplicado(s) omitidos)` : ''}.`;
      } else if (kind === 'customers') {
        const res = await importSoftRestaurantCustomersToFirestore({
          uid,
          branchId: activeBranch.id,
          rows: customersPreview,
          onProgress: setProgress,
        });
        msg = `Clientes importados: ${res.created} nuevo(s) y ${res.updated} actualizado(s).`;
      } else {
        const res = await importSoftRestaurantSuppliersToFirestore({
          uid,
          branchId: activeBranch.id,
          rows: suppliersPreview,
          onProgress: setProgress,
        });
        msg = `Proveedores importados: ${res.created} nuevo(s) y ${res.updated} actualizado(s).`;
      }

      setResultMsg(msg);
      onMigrationComplete?.(kind, msg);
    } catch (err) {
      setImportError(
        err instanceof Error
          ? err.message
          : 'Ocurrió un error al guardar los datos en la base de datos.',
      );
    } finally {
      setImporting(false);
    }
  }

  const headerOptions = table
    ? table.headers.map((h, i) => ({ value: i, label: `${i + 1}. ${h}` }))
    : [];

  const bulkDeleteLabel = useMemo(() => {
    if (kind === 'products') {
      return selectedProductCategory === 'all'
        ? `Borrar todos los productos (${products.length})`
        : `Borrar categoría "${selectedProductCategory}" (${filteredProducts.length})`;
    }
    if (kind === 'customers') {
      return deleteBranchScope === 'branch'
        ? `Borrar clientes de ${activeBranch?.name ?? 'sucursal'}`
        : `Borrar todos los clientes (${customers.length})`;
    }
    if (kind === 'suppliers') {
      return selectedSupplierCategory === 'all'
        ? `Borrar todos los proveedores (${suppliers.length})`
        : `Borrar categoría "${selectedSupplierCategory}" (${filteredSuppliers.length})`;
    }
    if (kind === 'sales') {
      return deleteBranchScope === 'branch'
        ? `Borrar ventas de ${activeBranch?.name ?? 'sucursal'}`
        : 'Borrar todas las ventas';
    }
    const expCat = deleteExpenseCategory === 'all' ? '' : ` de "${deleteExpenseCategory}"`;
    return deleteBranchScope === 'branch'
      ? `Borrar gastos${expCat} de ${activeBranch?.name ?? 'sucursal'}`
      : `Borrar todos los gastos${expCat}`;
  }, [
    kind,
    selectedProductCategory,
    products.length,
    filteredProducts.length,
    deleteBranchScope,
    activeBranch?.name,
    customers.length,
    selectedSupplierCategory,
    suppliers.length,
    filteredSuppliers.length,
    deleteExpenseCategory,
  ]);

  const canBulkDeleteCurrent =
    canManageDatabase &&
    ((kind === 'products' && filteredProducts.length > 0 && Boolean(onDeleteProductsByCategory)) ||
      (kind === 'customers' && customers.length > 0 && Boolean(onDeleteCustomersBatch)) ||
      (kind === 'suppliers' && filteredSuppliers.length > 0 && Boolean(onDeleteSuppliersBatch)) ||
      (kind === 'sales' && cutsCount > 0 && Boolean(onDeleteSalesByScope)) ||
      (kind === 'expenses' && cutsCount > 0 && Boolean(onDeleteExpensesByScope)));

  return (
    <div className="space-y-4">
      {/* Barra superior compacta: Título + permisos + acciones + selector de categoría */}
      <section className="bizu-card rounded-2xl p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Database className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
              <h2 className="font-display text-base sm:text-lg font-bold text-[var(--text-primary)]">
                Base de Datos
              </h2>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
                Sucursal: {activeBranch?.name ?? 'Sin sucursal'}
              </span>
              {canManageDatabase ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[var(--status-ok-bg)] text-[var(--status-ok)] border border-[var(--status-ok-border)]">
                  <ShieldCheck className="w-3 h-3" />
                  {isAdmin ? 'Administrador' : 'Dueño autorizado'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[var(--status-warn-bg)] text-[var(--status-warn)] border border-[var(--status-warn-border)]">
                  <Lock className="w-3 h-3" />
                  Solo lectura
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Agrega, edita precios, borra por categoría o importa archivos de Soft Restaurant 9–12 / Excel (.xlsx, .csv, .xml).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              <span>Guía</span>
              {showGuide ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              disabled={downloadingTpl}
              onClick={() => void handleDownloadTemplate()}
              className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              <span>{downloadingTpl ? 'Generando...' : 'Plantilla Excel (.xlsx)'}</span>
            </button>
          </div>
        </div>

        {/* Banner de permiso exclusivo Dueño / Administrador */}
        {!canManageDatabase && (
          <div className="p-3 rounded-xl bg-[var(--status-warn-bg)] border border-[var(--status-warn-border)] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs text-[var(--text-primary)] min-w-0">
              <Lock className="w-4 h-4 text-[var(--status-warn)] shrink-0 mt-0.5" />
              <div>
                <strong>Permisos de Dueño o Administrador requeridos:</strong> actualmente estás en modo{' '}
                <strong>{activeOperatorSession?.name || 'operador'}</strong>. Solo el dueño de la cuenta o administrador puede agregar, editar precios, importar o borrar registros de la Base de Datos.
              </div>
            </div>
            {onRequestOwnerSwitch && (
              <button
                type="button"
                onClick={onRequestOwnerSwitch}
                className="bizu-btn-primary px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 cursor-pointer"
              >
                Cambiar a Dueño
              </button>
            )}
          </div>
        )}

        {/* Guía colapsable (cerrada por defecto en escritorio para aprovechar toda la pantalla) */}
        {showGuide && (
          <div className="p-3.5 rounded-xl bizu-subtle grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-[var(--text-secondary)]">
            <div className="space-y-1">
              <div className="font-bold text-[var(--text-primary)]">1. Agrega o edita directo</div>
              <p className="text-[11px] leading-relaxed">
                En el panel izquierdo puedes dar de alta productos, clientes o proveedores, corregir precios en vivo (se reflejan al instante en la caja POS) o borrar por categoría.
              </p>
            </div>
            <div className="space-y-1">
              <div className="font-bold text-[var(--text-primary)]">2. Importa desde Soft Restaurant / Excel</div>
              <p className="text-[11px] leading-relaxed">
                Sube archivos <strong>.xlsx, .xls, .csv o .xml</strong> en el panel derecho. Se detectan automáticamente precios de venta, categorías, folios y formas de pago.
              </p>
            </div>
            <div className="space-y-1">
              <div className="font-bold text-[var(--text-primary)]">3. Borrado selectivo seguro</div>
              <p className="text-[11px] leading-relaxed">
                Si un archivo no subió como esperabas, elimina solo la categoría afectada sin tocar tus sucursales, empleados ni las demás secciones.
              </p>
            </div>
          </div>
        )}

        {/* Selector horizontal de 5 categorías de la Base de Datos */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          {DATASET_MODES.map((m) => {
            const Icon = m.icon;
            const active = kind === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => handleSwitchKind(m.id)}
                className={`text-left px-3 py-2.5 rounded-xl border transition-colors cursor-pointer flex items-center gap-2.5 min-w-0 ${
                  active
                    ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)]'
                    : 'bg-[var(--bg-subtle)] border-[var(--border-subtle)] hover:border-[var(--accent-secondary)]'
                }`}
              >
                <span
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    active
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                      : 'bg-[var(--bg-surface)] text-[var(--accent-secondary)]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                    {m.shortLabel}
                  </div>
                  <div className="font-mono-num text-[11px] text-[var(--text-muted)] truncate">
                    {datasetCounts[m.id]}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Workspace principal de escritorio: 12 columnas sin pantalla muerta */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* COLUMNA IZQUIERDA (7 cols): Gestión actual por categoría (Ver, Agregar, Editar precio POS, Borrar por categoría) */}
        <section className="xl:col-span-7 bizu-card rounded-2xl p-4 space-y-3.5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)]">
            <div className="min-w-0">
              <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                Gestionar {activeModeMeta.label}
              </h3>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                {activeModeMeta.shortDesc}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {(kind === 'products' || kind === 'customers' || kind === 'suppliers') && (
                <button
                  type="button"
                  disabled={!canManageDatabase || manageBusy}
                  onClick={() => {
                    setShowAddForm((v) => !v);
                    setConfirmBulkDelete(false);
                    setManageError(null);
                  }}
                  className="bizu-btn-primary inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-45"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Agregar</span>
                </button>
              )}

              <button
                type="button"
                disabled={!canBulkDeleteCurrent || manageBusy}
                onClick={() => {
                  setConfirmBulkDelete((v) => !v);
                  setShowAddForm(false);
                  setManageError(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)] cursor-pointer disabled:opacity-40"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Borrar</span>
              </button>
            </div>
          </div>

          {manageFeedback && (
            <div className="p-2.5 rounded-xl bg-[var(--status-ok-bg)] border border-[var(--status-ok-border)] text-xs text-[var(--status-ok)] flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{manageFeedback}</span>
            </div>
          )}

          {manageError && (
            <div
              role="alert"
              className="p-2.5 rounded-xl bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-xs text-[var(--status-danger)] flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{manageError}</span>
            </div>
          )}

          {/* Confirmación inline de borrado por categoría */}
          {confirmBulkDelete && canManageDatabase && (
            <div className="p-3.5 rounded-xl bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] space-y-2.5">
              <div className="text-xs text-[var(--text-primary)] leading-relaxed">
                <strong>Confirmar borrado ({activeModeMeta.label}):</strong> se ejecutará{' '}
                <strong>{bulkDeleteLabel}</strong>. Esta acción es permanente y solo afecta a esta categoría.
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={manageBusy}
                  onClick={() => void handleConfirmBulkDelete()}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold bg-[var(--status-danger)] text-white cursor-pointer disabled:opacity-60"
                >
                  {manageBusy ? 'Borrando...' : `Sí, ${bulkDeleteLabel.toLowerCase()}`}
                </button>
                <button
                  type="button"
                  disabled={manageBusy}
                  onClick={() => setConfirmBulkDelete(false)}
                  className="bizu-btn-secondary px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {/* Formulario rápido de alta manual: PRODUCTOS */}
          {kind === 'products' && showAddForm && canManageDatabase && (
            <form
              onSubmit={(e) => void handleQuickAddProduct(e)}
              className="p-3.5 rounded-xl bizu-subtle border border-[var(--border-subtle)] space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--text-primary)]">
                  Nuevo producto (se sincroniza al instante con POS)
                </span>
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                <label className="block space-y-1 sm:col-span-2 lg:col-span-1">
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)]">Nombre *</span>
                  <input
                    type="text"
                    required
                    value={newProdName}
                    onChange={(e) => setNewProdName(e.target.value)}
                    placeholder="Ej. Americano Grande"
                    className="bizu-input w-full px-3 py-2 text-xs rounded-xl"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)]">Precio POS *</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={newProdPrice}
                    onChange={(e) => setNewProdPrice(e.target.value)}
                    placeholder="0.00"
                    className="bizu-input w-full px-3 py-2 text-xs font-mono-num rounded-xl"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)]">Categoría</span>
                  <input
                    type="text"
                    list="db-product-categories-list"
                    value={newProdCategory}
                    onChange={(e) => setNewProdCategory(e.target.value)}
                    placeholder="General"
                    className="bizu-input w-full px-3 py-2 text-xs rounded-xl"
                  />
                  <datalist id="db-product-categories-list">
                    {productCategories.map(([cat]) => (
                      <option key={cat} value={cat} />
                    ))}
                  </datalist>
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)]">Clave / SKU</span>
                  <input
                    type="text"
                    value={newProdSku}
                    onChange={(e) => setNewProdSku(e.target.value)}
                    placeholder="Opcional"
                    className="bizu-input w-full px-3 py-2 text-xs font-mono-num rounded-xl"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)]">Costo</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={newProdCost}
                    onChange={(e) => setNewProdCost(e.target.value)}
                    placeholder="0.00"
                    className="bizu-input w-full px-3 py-2 text-xs font-mono-num rounded-xl"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)]">Disponibilidad</span>
                  <select
                    value={newProdBranch}
                    onChange={(e) => setNewProdBranch(e.target.value as 'all' | 'branch')}
                    className="bizu-input w-full px-3 py-2 text-xs rounded-xl"
                  >
                    <option value="all">Todas las sucursales</option>
                    <option value="branch">Solo {activeBranch?.name ?? 'sucursal actual'}</option>
                  </select>
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="bizu-btn-secondary px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={manageBusy}
                  className="bizu-btn-primary px-4 py-1.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {manageBusy ? 'Guardando...' : 'Guardar producto'}
                </button>
              </div>
            </form>
          )}

          {/* Formulario rápido de alta manual: CLIENTES */}
          {kind === 'customers' && showAddForm && canManageDatabase && (
            <form
              onSubmit={(e) => void handleQuickAddCustomer(e)}
              className="p-3.5 rounded-xl bizu-subtle border border-[var(--border-subtle)] space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--text-primary)]">Nuevo cliente</span>
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)]">Nombre *</span>
                  <input
                    type="text"
                    required
                    value={newCustName}
                    onChange={(e) => setNewCustName(e.target.value)}
                    placeholder="Nombre del cliente"
                    className="bizu-input w-full px-3 py-2 text-xs rounded-xl"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)]">Teléfono</span>
                  <input
                    type="text"
                    value={newCustPhone}
                    onChange={(e) => setNewCustPhone(e.target.value)}
                    placeholder="10 dígitos"
                    className="bizu-input w-full px-3 py-2 text-xs font-mono-num rounded-xl"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)]">Referencia / Dirección</span>
                  <input
                    type="text"
                    value={newCustRef}
                    onChange={(e) => setNewCustRef(e.target.value)}
                    placeholder="Opcional"
                    className="bizu-input w-full px-3 py-2 text-xs rounded-xl"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="bizu-btn-secondary px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={manageBusy}
                  className="bizu-btn-primary px-4 py-1.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {manageBusy ? 'Guardando...' : 'Guardar cliente'}
                </button>
              </div>
            </form>
          )}

          {/* Formulario rápido de alta manual: PROVEEDORES */}
          {kind === 'suppliers' && showAddForm && canManageDatabase && (
            <form
              onSubmit={(e) => void handleQuickAddSupplier(e)}
              className="p-3.5 rounded-xl bizu-subtle border border-[var(--border-subtle)] space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--text-primary)]">Nuevo proveedor</span>
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)]">Proveedor *</span>
                  <input
                    type="text"
                    required
                    value={newSupName}
                    onChange={(e) => setNewSupName(e.target.value)}
                    placeholder="Razón social o nombre"
                    className="bizu-input w-full px-3 py-2 text-xs rounded-xl"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)]">Categoría</span>
                  <input
                    type="text"
                    value={newSupCategory}
                    onChange={(e) => setNewSupCategory(e.target.value)}
                    placeholder="Ej. Insumos, Abarrotes"
                    className="bizu-input w-full px-3 py-2 text-xs rounded-xl"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)]">Contacto</span>
                  <input
                    type="text"
                    value={newSupContact}
                    onChange={(e) => setNewSupContact(e.target.value)}
                    placeholder="Vendedor"
                    className="bizu-input w-full px-3 py-2 text-xs rounded-xl"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)]">Teléfono</span>
                  <input
                    type="text"
                    value={newSupPhone}
                    onChange={(e) => setNewSupPhone(e.target.value)}
                    placeholder="Teléfono"
                    className="bizu-input w-full px-3 py-2 text-xs font-mono-num rounded-xl"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)]">RFC</span>
                  <input
                    type="text"
                    value={newSupRfc}
                    onChange={(e) => setNewSupRfc(e.target.value)}
                    placeholder="Opcional"
                    className="bizu-input w-full px-3 py-2 text-xs font-mono-num uppercase rounded-xl"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="bizu-btn-secondary px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={manageBusy}
                  className="bizu-btn-primary px-4 py-1.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {manageBusy ? 'Guardando...' : 'Guardar proveedor'}
                </button>
              </div>
            </form>
          )}

          {/* CONTENIDO ACTIVO POR CATEGORÍA */}
          {kind === 'products' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar producto, SKU o categoría..."
                    className="bizu-input w-full pl-8 pr-3 py-2 text-xs rounded-xl"
                  />
                </div>
                <select
                  aria-label="Filtrar por categoría de producto"
                  value={selectedProductCategory}
                  onChange={(e) => {
                    setSelectedProductCategory(e.target.value);
                    setConfirmBulkDelete(false);
                  }}
                  className="bizu-input w-full px-3 py-2 text-xs rounded-xl"
                >
                  <option value="all">Todas las categorías ({products.length})</option>
                  {productCategories.map(([cat, count]) => (
                    <option key={cat} value={cat}>
                      {cat} ({count})
                    </option>
                  ))}
                </select>
              </div>

              {filteredProducts.length === 0 ? (
                <div className="p-6 text-center rounded-xl bizu-subtle text-xs text-[var(--text-muted)]">
                  No hay productos registrados en esta vista. Usa <strong>Agregar</strong> o importa un archivo Excel/CSV en el panel derecho.
                </div>
              ) : (
                <div className="rounded-xl border border-[var(--border-subtle)] overflow-auto max-h-[420px]">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                      <tr>
                        <th className="px-3 py-2">Producto</th>
                        <th className="px-3 py-2">Categoría</th>
                        <th className="px-3 py-2 text-right">Precio POS</th>
                        <th className="px-2.5 py-2 text-right w-16">Acción</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {filteredProducts.slice(0, 150).map((p) => {
                        const isEditing = editingPriceId === p.id;
                        const displayPrice = roundMoney(Number(p.price) || 0);
                        return (
                          <tr key={p.id} className="hover:bg-[var(--bg-subtle)]/60">
                            <td className="px-3 py-2 min-w-0">
                              <div className="font-semibold text-[var(--text-primary)] truncate max-w-[220px]">
                                {p.name}
                              </div>
                              {p.sku && (
                                <div className="font-mono-num text-[10px] text-[var(--text-muted)]">
                                  SKU: {p.sku}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2 text-[var(--text-secondary)] whitespace-nowrap">
                              {p.category || 'General'}
                            </td>
                            <td className="px-3 py-2 text-right whitespace-nowrap">
                              {isEditing && canManageDatabase ? (
                                <div className="inline-flex items-center justify-end gap-1">
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    autoFocus
                                    value={editingPriceValue}
                                    onChange={(e) => setEditingPriceValue(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') void handleSaveInlinePrice(p);
                                      if (e.key === 'Escape') setEditingPriceId(null);
                                    }}
                                    className="bizu-input w-20 px-2 py-1 text-xs font-mono-num text-right rounded-lg"
                                  />
                                  <button
                                    type="button"
                                    disabled={savingPriceId === p.id}
                                    onClick={() => void handleSaveInlinePrice(p)}
                                    title="Guardar precio"
                                    className="p-1 rounded-lg bg-[var(--status-ok-bg)] text-[var(--status-ok)] cursor-pointer"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingPriceId(null)}
                                    title="Cancelar"
                                    className="p-1 rounded-lg bg-[var(--bg-subtle)] text-[var(--text-muted)] cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={!canManageDatabase || !onUpdateProduct}
                                  onClick={() => {
                                    setEditingPriceId(p.id);
                                    setEditingPriceValue(String(displayPrice));
                                  }}
                                  title={
                                    canManageDatabase
                                      ? 'Clic para corregir precio en POS'
                                      : 'Solo Dueño o Administrador puede editar precios'
                                  }
                                  className={`inline-flex items-center gap-1 font-mono-num font-bold ${
                                    displayPrice === 0
                                      ? 'text-[var(--status-warn)]'
                                      : 'text-[var(--accent-primary)]'
                                  } ${canManageDatabase ? 'hover:underline cursor-pointer' : 'cursor-default'}`}
                                >
                                  <span>{formatCurrency(displayPrice)}</span>
                                  {canManageDatabase && onUpdateProduct && (
                                    <Pencil className="w-3 h-3 opacity-60" />
                                  )}
                                </button>
                              )}
                            </td>
                            <td className="px-2.5 py-2 text-right">
                              <button
                                type="button"
                                disabled={!canManageDatabase || !onDeleteProduct || manageBusy}
                                onClick={() => void handleDeleteSingleItem(p.id, p.name)}
                                title="Eliminar producto"
                                className="p-1.5 rounded-lg text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] disabled:opacity-30 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {filteredProducts.length > 150 && (
                <p className="text-[11px] text-[var(--text-muted)]">
                  Mostrando 150 de {filteredProducts.length} productos. Usa el buscador o el filtro de categoría para localizar cualquiera.
                </p>
              )}
            </div>
          )}

          {kind === 'customers' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar cliente, teléfono o referencia..."
                    className="bizu-input w-full pl-8 pr-3 py-2 text-xs rounded-xl"
                  />
                </div>
                <select
                  aria-label="Alcance de borrado de clientes"
                  value={deleteBranchScope}
                  onChange={(e) => setDeleteBranchScope(e.target.value as 'branch' | 'all')}
                  className="bizu-input w-full px-3 py-2 text-xs rounded-xl"
                >
                  <option value="all">Alcance borrado: Todos los clientes ({customers.length})</option>
                  <option value="branch">
                    Alcance borrado: Solo {activeBranch?.name ?? 'sucursal actual'}
                  </option>
                </select>
              </div>

              {filteredCustomers.length === 0 ? (
                <div className="p-6 text-center rounded-xl bizu-subtle text-xs text-[var(--text-muted)]">
                  No hay clientes registrados. Usa <strong>Agregar</strong> o sube un Excel/CSV en el panel derecho.
                </div>
              ) : (
                <div className="rounded-xl border border-[var(--border-subtle)] overflow-auto max-h-[420px]">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                      <tr>
                        <th className="px-3 py-2">Cliente</th>
                        <th className="px-3 py-2">Teléfono</th>
                        <th className="px-3 py-2 text-right">Acumulado</th>
                        <th className="px-2.5 py-2 text-right w-14">Borrar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {filteredCustomers.slice(0, 150).map((c) => (
                        <tr key={c.id} className="hover:bg-[var(--bg-subtle)]/60">
                          <td className="px-3 py-2">
                            <div className="font-semibold text-[var(--text-primary)]">{c.name}</div>
                            {c.reference && (
                              <div className="text-[10px] text-[var(--text-muted)] truncate max-w-[210px]">
                                {c.reference}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 font-mono-num text-[var(--text-secondary)]">
                            {c.phone || '—'}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-num">
                            {formatCurrency(c.totalSpent || 0)}
                          </td>
                          <td className="px-2.5 py-2 text-right">
                            <button
                              type="button"
                              disabled={!canManageDatabase || !onDeleteCustomer || manageBusy}
                              onClick={() => void handleDeleteSingleItem(c.id, c.name)}
                              title="Eliminar cliente"
                              className="p-1.5 rounded-lg text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] disabled:opacity-30 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {kind === 'suppliers' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar proveedor, contacto o RFC..."
                    className="bizu-input w-full pl-8 pr-3 py-2 text-xs rounded-xl"
                  />
                </div>
                <select
                  aria-label="Filtrar proveedores por categoría"
                  value={selectedSupplierCategory}
                  onChange={(e) => {
                    setSelectedSupplierCategory(e.target.value);
                    setConfirmBulkDelete(false);
                  }}
                  className="bizu-input w-full px-3 py-2 text-xs rounded-xl"
                >
                  <option value="all">Todas las categorías ({suppliers.length})</option>
                  {supplierCategories.map(([cat, count]) => (
                    <option key={cat} value={cat}>
                      {cat} ({count})
                    </option>
                  ))}
                </select>
              </div>

              {filteredSuppliers.length === 0 ? (
                <div className="p-6 text-center rounded-xl bizu-subtle text-xs text-[var(--text-muted)]">
                  No hay proveedores registrados. Usa <strong>Agregar</strong> o importa desde el panel derecho.
                </div>
              ) : (
                <div className="rounded-xl border border-[var(--border-subtle)] overflow-auto max-h-[420px]">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                      <tr>
                        <th className="px-3 py-2">Proveedor</th>
                        <th className="px-3 py-2">Categoría</th>
                        <th className="px-3 py-2">Teléfono / RFC</th>
                        <th className="px-2.5 py-2 text-right w-14">Borrar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {filteredSuppliers.slice(0, 150).map((s) => (
                        <tr key={s.id} className="hover:bg-[var(--bg-subtle)]/60">
                          <td className="px-3 py-2">
                            <div className="font-semibold text-[var(--text-primary)]">{s.name}</div>
                            {s.contactName && (
                              <div className="text-[10px] text-[var(--text-muted)]">{s.contactName}</div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-[var(--text-secondary)]">
                            {s.category || '—'}
                          </td>
                          <td className="px-3 py-2 font-mono-num text-[var(--text-secondary)]">
                            <div>{s.phone || '—'}</div>
                            {s.rfc && <div className="text-[10px] text-[var(--text-muted)]">{s.rfc}</div>}
                          </td>
                          <td className="px-2.5 py-2 text-right">
                            <button
                              type="button"
                              disabled={!canManageDatabase || !onDeleteSupplier || manageBusy}
                              onClick={() => void handleDeleteSingleItem(s.id, s.name)}
                              title="Eliminar proveedor"
                              className="p-1.5 rounded-lg text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] disabled:opacity-30 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {(kind === 'sales' || kind === 'expenses') && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="p-3.5 rounded-xl bizu-subtle">
                  <div className="text-[11px] text-[var(--text-muted)]">Cortes registrados</div>
                  <div className="font-mono-num text-xl font-bold text-[var(--text-primary)] mt-0.5">
                    {cutsCount}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    Sucursal activa: <strong>{activeBranch?.name ?? '—'}</strong>
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bizu-subtle space-y-2">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                      Alcance para borrar {kind === 'sales' ? 'ventas' : 'gastos'}
                    </span>
                    <select
                      value={deleteBranchScope}
                      onChange={(e) => {
                        setDeleteBranchScope(e.target.value as 'branch' | 'all');
                        setConfirmBulkDelete(false);
                      }}
                      className="bizu-input w-full px-2.5 py-1.5 text-xs rounded-lg"
                    >
                      <option value="branch">Solo {activeBranch?.name ?? 'sucursal actual'}</option>
                      <option value="all">Todas las sucursales</option>
                    </select>
                  </label>
                  {kind === 'expenses' && (
                    <label className="block space-y-1">
                      <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                        Categoría de gasto
                      </span>
                      <select
                        value={deleteExpenseCategory}
                        onChange={(e) => {
                          setDeleteExpenseCategory(e.target.value);
                          setConfirmBulkDelete(false);
                        }}
                        className="bizu-input w-full px-2.5 py-1.5 text-xs rounded-lg"
                      >
                        <option value="all">Todas las categorías de gasto</option>
                        {EXPENSE_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              </div>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                {kind === 'sales'
                  ? 'Para agregar ventas históricas, sube tu archivo Excel/CSV/XML en el panel derecho. Al borrar ventas aquí se limpian únicamente las comandas/ventas del alcance elegido sin borrar productos, clientes, gastos ni sucursales.'
                  : 'Para agregar gastos históricos, sube tu archivo Excel/CSV/XML en el panel derecho. Al borrar gastos aquí puedes elegir una categoría específica o todos los gastos sin afectar tus ventas ni catálogo.'}
              </p>
            </div>
          )}
        </section>

        {/* COLUMNA DERECHA (5 cols): Importador rápido Excel / CSV / XML (Soft Restaurant 9-12) */}
        <section className="xl:col-span-5 bizu-card rounded-2xl p-4 space-y-3.5 min-w-0">
          <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)]">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--accent-primary)]">
                <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                <span>Importar {activeModeMeta.label}</span>
              </div>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">
                {activeModeMeta.srPath}
              </p>
            </div>
            {table && (
              <button
                type="button"
                onClick={clearLoadedFile}
                className="bizu-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg shrink-0 cursor-pointer"
              >
                <X className="w-3 h-3" />
                Quitar
              </button>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv,.txt,.tsv,.xml"
            disabled={!canManageDatabase}
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />

          <button
            type="button"
            disabled={!canManageDatabase || loadingFile}
            onClick={() => fileInputRef.current?.click()}
            className="w-full p-5 rounded-xl border-2 border-dashed border-[var(--border-strong)] hover:border-[var(--accent-primary)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] transition-colors flex flex-col items-center justify-center gap-2 text-center cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <span className="w-10 h-10 rounded-xl bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center">
              <Upload className="w-5 h-5" />
            </span>
            <div className="text-xs font-bold text-[var(--text-primary)]">
              {loadingFile
                ? 'Leyendo archivo...'
                : table
                  ? `Cambiar archivo (${table.fileName})`
                  : `Subir Excel, CSV o XML de ${activeModeMeta.shortLabel}`}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              Soft Restaurant 9–12, Excel (.xlsx / .xls), CSV o XML
            </div>
          </button>

          {table && (
            <div className="p-3 rounded-xl bizu-subtle space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[var(--text-primary)] truncate">
                  {table.fileName}
                </span>
                <span className="font-mono-num text-[11px] text-[var(--accent-primary)] font-bold">
                  {table.rows.length} filas · {table.headers.length} cols
                </span>
              </div>
              {table.sheetNames && table.sheetNames.length > 1 && (
                <label className="flex items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                  <span className="shrink-0 font-semibold">Hoja:</span>
                  <select
                    value={table.sheetName}
                    onChange={(e) => void handleChangeSheet(e.target.value)}
                    className="bizu-input flex-1 px-2.5 py-1.5 text-xs rounded-lg"
                  >
                    {table.sheetNames.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="text-[11px] text-[var(--status-ok)] font-medium">
                Vista previa y mapeo de columnas listos abajo ({actionableCount} registro(s) válidos).
              </div>
            </div>
          )}

          {parseError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-xs text-[var(--status-danger)] flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{parseError}</span>
            </div>
          )}

          {!table && resultMsg && (
            <div className="p-3 rounded-xl bg-[var(--status-ok-bg)] border border-[var(--status-ok-border)] text-xs text-[var(--status-ok)] flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{resultMsg}</span>
            </div>
          )}
        </section>
      </div>

      {/* PANEL ANCHO COMPLETO: Mapeo de columnas y Vista Previa cuando hay un archivo cargado */}
      {table && (
        <section className="bizu-card rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)]">
            <div>
              <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                Mapeo de columnas y vista previa ({activeModeMeta.label})
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                Verifica que el precio de venta y columnas coincidan antes de confirmar la carga.
              </p>
            </div>
            <button
              type="button"
              onClick={() => applyAutoDetect(table, kind)}
              className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Auto-detectar
            </button>
          </div>

          {kind === 'products' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <ColumnSelect
                  label="Nombre / Descripción *"
                  value={productMap.nameCol}
                  options={headerOptions}
                  required
                  onChange={(v) => setProductMap((m) => ({ ...m, nameCol: v }))}
                />
                <ColumnSelect
                  label="Precio de Venta (POS) *"
                  value={productMap.priceCol}
                  options={headerOptions}
                  required
                  onChange={(v) => setProductMap((m) => ({ ...m, priceCol: v }))}
                />
                <ColumnSelect
                  label="Grupo / Categoría"
                  value={productMap.categoryCol}
                  options={headerOptions}
                  onChange={(v) => setProductMap((m) => ({ ...m, categoryCol: v }))}
                />
                <ColumnSelect
                  label="Clave / SKU"
                  value={productMap.skuCol}
                  options={headerOptions}
                  onChange={(v) => setProductMap((m) => ({ ...m, skuCol: v }))}
                />
                <ColumnSelect
                  label="Costo Unitario"
                  value={productMap.costCol ?? -1}
                  options={headerOptions}
                  onChange={(v) => setProductMap((m) => ({ ...m, costCol: v }))}
                />
                <ColumnSelect
                  label="Existencia / Stock"
                  value={productMap.stockCol ?? -1}
                  options={headerOptions}
                  onChange={(v) => setProductMap((m) => ({ ...m, stockCol: v }))}
                />
                <ColumnSelect
                  label="Stock Mínimo"
                  value={productMap.minStockCol ?? -1}
                  options={headerOptions}
                  onChange={(v) => setProductMap((m) => ({ ...m, minStockCol: v }))}
                />
                <ColumnSelect
                  label="Código de Barras"
                  value={productMap.barcodeCol ?? -1}
                  options={headerOptions}
                  onChange={(v) => setProductMap((m) => ({ ...m, barcodeCol: v }))}
                />
                <ColumnSelect
                  label="Estatus / Activo"
                  value={productMap.activeCol}
                  options={headerOptions}
                  onChange={(v) => setProductMap((m) => ({ ...m, activeCol: v }))}
                />
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={updateExisting}
                    onChange={(e) => setUpdateExisting(e.target.checked)}
                    className="rounded"
                  />
                  <span>Actualizar productos existentes (por Clave o Nombre)</span>
                </label>

                <div className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                  <span>Disponibilidad:</span>
                  <select
                    value={productScopeBranch}
                    onChange={(e) => setProductScopeBranch(e.target.value as 'all' | 'branch')}
                    className="bizu-input px-2.5 py-1 text-xs rounded-lg"
                  >
                    <option value="all">Todas las sucursales</option>
                    <option value="branch">Solo {activeBranch?.name ?? 'sucursal actual'}</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {kind === 'sales' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <ColumnSelect
                  label="Fecha (o usar fecha fija SR12)"
                  value={salesMap.dateCol}
                  options={headerOptions}
                  emptyLabel="— Sin columna de fecha (usar fecha fija) —"
                  onChange={(v) => setSalesMap((m) => ({ ...m, dateCol: v }))}
                />
                {salesMap.dateCol === -1 && (
                  <label className="block space-y-1">
                    <span className="block text-[11px] font-semibold text-[var(--accent-primary)]">
                      Fecha del reporte / corte *
                    </span>
                    <input
                      type="date"
                      value={fallbackReportDate}
                      onChange={(e) => setFallbackReportDate(e.target.value)}
                      className="bizu-input w-full px-3 py-2 min-h-[38px] text-xs font-mono-num rounded-xl"
                    />
                  </label>
                )}
                <ColumnSelect
                  label="Total / Importe *"
                  value={salesMap.amountCol}
                  options={headerOptions}
                  required
                  onChange={(v) => setSalesMap((m) => ({ ...m, amountCol: v }))}
                />
                <ColumnSelect
                  label="Folio / No. Ticket"
                  value={salesMap.folioCol}
                  options={headerOptions}
                  onChange={(v) => setSalesMap((m) => ({ ...m, folioCol: v }))}
                />
                <ColumnSelect
                  label="Forma de Pago"
                  value={salesMap.paymentCol}
                  options={headerOptions}
                  onChange={(v) => setSalesMap((m) => ({ ...m, paymentCol: v }))}
                />
                <ColumnSelect
                  label="Producto / Concepto"
                  value={salesMap.descriptionCol}
                  options={headerOptions}
                  onChange={(v) => setSalesMap((m) => ({ ...m, descriptionCol: v }))}
                />
                <ColumnSelect
                  label="Cantidad"
                  value={salesMap.qtyCol}
                  options={headerOptions}
                  onChange={(v) => setSalesMap((m) => ({ ...m, qtyCol: v }))}
                />
                <ColumnSelect
                  label="Hora (si está separada)"
                  value={salesMap.timeCol}
                  options={headerOptions}
                  onChange={(v) => setSalesMap((m) => ({ ...m, timeCol: v }))}
                />
                <ColumnSelect
                  label="Turno"
                  value={salesMap.shiftCol}
                  options={headerOptions}
                  onChange={(v) => setSalesMap((m) => ({ ...m, shiftCol: v }))}
                />
                <ColumnSelect
                  label="Mesa / Cuenta / Cliente"
                  value={salesMap.accountCol}
                  options={headerOptions}
                  onChange={(v) => setSalesMap((m) => ({ ...m, accountCol: v }))}
                />
                <ColumnSelect
                  label="Estatus (omite cancelados)"
                  value={salesMap.statusCol}
                  options={headerOptions}
                  onChange={(v) => setSalesMap((m) => ({ ...m, statusCol: v }))}
                />
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={groupByFolio}
                    onChange={(e) => setGroupByFolio(e.target.checked)}
                    className="rounded"
                  />
                  <span>Agrupar varias filas del mismo Folio + Fecha en un solo ticket</span>
                </label>

                <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={closeHistoricalCuts}
                    onChange={(e) => setCloseHistoricalCuts(e.target.checked)}
                    className="rounded"
                  />
                  <span>Marcar cortes pasados como cerrados automáticamente</span>
                </label>
              </div>
            </div>
          )}

          {kind === 'expenses' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <ColumnSelect
                  label="Fecha *"
                  value={expenseMap.dateCol}
                  options={headerOptions}
                  required
                  onChange={(v) => setExpenseMap((m) => ({ ...m, dateCol: v }))}
                />
                <ColumnSelect
                  label="Concepto / Descripción *"
                  value={expenseMap.conceptCol}
                  options={headerOptions}
                  required
                  onChange={(v) => setExpenseMap((m) => ({ ...m, conceptCol: v }))}
                />
                <ColumnSelect
                  label="Importe / Monto *"
                  value={expenseMap.amountCol}
                  options={headerOptions}
                  required
                  onChange={(v) => setExpenseMap((m) => ({ ...m, amountCol: v }))}
                />
                <ColumnSelect
                  label="Categoría"
                  value={expenseMap.categoryCol}
                  options={headerOptions}
                  onChange={(v) => setExpenseMap((m) => ({ ...m, categoryCol: v }))}
                />
                <ColumnSelect
                  label="Folio / Referencia"
                  value={expenseMap.folioCol}
                  options={headerOptions}
                  onChange={(v) => setExpenseMap((m) => ({ ...m, folioCol: v }))}
                />
                <ColumnSelect
                  label="Responsable"
                  value={expenseMap.managerCol}
                  options={headerOptions}
                  onChange={(v) => setExpenseMap((m) => ({ ...m, managerCol: v }))}
                />
                <ColumnSelect
                  label="Hora"
                  value={expenseMap.timeCol}
                  options={headerOptions}
                  onChange={(v) => setExpenseMap((m) => ({ ...m, timeCol: v }))}
                />
                <ColumnSelect
                  label="Turno"
                  value={expenseMap.shiftCol}
                  options={headerOptions}
                  onChange={(v) => setExpenseMap((m) => ({ ...m, shiftCol: v }))}
                />
                <ColumnSelect
                  label="Notas"
                  value={expenseMap.noteCol}
                  options={headerOptions}
                  onChange={(v) => setExpenseMap((m) => ({ ...m, noteCol: v }))}
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={closeHistoricalCuts}
                  onChange={(e) => setCloseHistoricalCuts(e.target.checked)}
                  className="rounded"
                />
                <span>Marcar cortes pasados como cerrados al terminar</span>
              </label>
            </div>
          )}

          {kind === 'customers' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                <ColumnSelect
                  label="Nombre / Razón Social *"
                  value={customerMap.nameCol}
                  options={headerOptions}
                  required
                  onChange={(v) => setCustomerMap((m) => ({ ...m, nameCol: v }))}
                />
                <ColumnSelect
                  label="Teléfono / WhatsApp"
                  value={customerMap.phoneCol}
                  options={headerOptions}
                  onChange={(v) => setCustomerMap((m) => ({ ...m, phoneCol: v }))}
                />
                <ColumnSelect
                  label="Dirección / Referencia / RFC"
                  value={customerMap.referenceCol}
                  options={headerOptions}
                  onChange={(v) => setCustomerMap((m) => ({ ...m, referenceCol: v }))}
                />
                <ColumnSelect
                  label="Visitas Acumuladas"
                  value={customerMap.visitsCol}
                  options={headerOptions}
                  onChange={(v) => setCustomerMap((m) => ({ ...m, visitsCol: v }))}
                />
                <ColumnSelect
                  label="Consumo Total Acumulado"
                  value={customerMap.totalSpentCol}
                  options={headerOptions}
                  onChange={(v) => setCustomerMap((m) => ({ ...m, totalSpentCol: v }))}
                />
                <ColumnSelect
                  label="Notas / Correo"
                  value={customerMap.notesCol}
                  options={headerOptions}
                  onChange={(v) => setCustomerMap((m) => ({ ...m, notesCol: v }))}
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={updateExisting}
                  onChange={(e) => setUpdateExisting(e.target.checked)}
                  className="rounded"
                />
                <span>Actualizar clientes existentes (coincidencia por teléfono o nombre)</span>
              </label>
            </div>
          )}

          {kind === 'suppliers' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <ColumnSelect
                  label="Nombre del Proveedor *"
                  value={supplierMap.nameCol}
                  options={headerOptions}
                  required
                  onChange={(v) => setSupplierMap((m) => ({ ...m, nameCol: v }))}
                />
                <ColumnSelect
                  label="Contacto / Vendedor"
                  value={supplierMap.contactCol}
                  options={headerOptions}
                  onChange={(v) => setSupplierMap((m) => ({ ...m, contactCol: v }))}
                />
                <ColumnSelect
                  label="Teléfono"
                  value={supplierMap.phoneCol}
                  options={headerOptions}
                  onChange={(v) => setSupplierMap((m) => ({ ...m, phoneCol: v }))}
                />
                <ColumnSelect
                  label="Correo Electrónico"
                  value={supplierMap.emailCol}
                  options={headerOptions}
                  onChange={(v) => setSupplierMap((m) => ({ ...m, emailCol: v }))}
                />
                <ColumnSelect
                  label="Categoría / Giro"
                  value={supplierMap.categoryCol}
                  options={headerOptions}
                  onChange={(v) => setSupplierMap((m) => ({ ...m, categoryCol: v }))}
                />
                <ColumnSelect
                  label="RFC"
                  value={supplierMap.rfcCol}
                  options={headerOptions}
                  onChange={(v) => setSupplierMap((m) => ({ ...m, rfcCol: v }))}
                />
                <ColumnSelect
                  label="Notas / Dirección"
                  value={supplierMap.notesCol}
                  options={headerOptions}
                  onChange={(v) => setSupplierMap((m) => ({ ...m, notesCol: v }))}
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={updateExisting}
                  onChange={(e) => setUpdateExisting(e.target.checked)}
                  className="rounded"
                />
                <span>Actualizar proveedores existentes (coincidencia por RFC o nombre)</span>
              </label>
            </div>
          )}

          {/* KPIs de vista previa */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
            <div className="p-2.5 rounded-xl bizu-subtle">
              <div className="text-[11px] text-[var(--text-muted)]">Nuevos</div>
              <div className="font-mono-num text-base font-bold text-[var(--status-ok)]">
                {summary.newCount}
              </div>
            </div>
            {kind === 'products' || kind === 'customers' || kind === 'suppliers' ? (
              <div className="p-2.5 rounded-xl bizu-subtle">
                <div className="text-[11px] text-[var(--text-muted)]">A actualizar</div>
                <div className="font-mono-num text-base font-bold text-[var(--accent-primary)]">
                  {summary.updateCount}
                </div>
              </div>
            ) : (
              <div className="p-2.5 rounded-xl bizu-subtle">
                <div className="text-[11px] text-[var(--text-muted)]">Días / Cortes</div>
                <div className="font-mono-num text-base font-bold text-[var(--accent-primary)]">
                  {summary.daysCount}
                </div>
              </div>
            )}
            <div className="p-2.5 rounded-xl bizu-subtle">
              <div className="text-[11px] text-[var(--text-muted)]">Omitidos</div>
              <div className="font-mono-num text-base font-bold text-[var(--text-muted)]">
                {summary.skipCount}
              </div>
            </div>
            {kind === 'sales' || kind === 'expenses' ? (
              <div className="p-2.5 rounded-xl bizu-subtle">
                <div className="text-[11px] text-[var(--text-muted)]">Monto detectado</div>
                <div className="font-mono-num text-base font-bold text-[var(--text-primary)] truncate">
                  {formatCurrency(summary.totalAmount)}
                </div>
              </div>
            ) : (
              <div className="p-2.5 rounded-xl bizu-subtle">
                <div className="text-[11px] text-[var(--text-muted)]">Total listos</div>
                <div className="font-mono-num text-base font-bold text-[var(--text-primary)]">
                  {actionableCount}
                </div>
              </div>
            )}
          </div>

          {/* Tabla de Vista Previa */}
          <div className="rounded-xl border border-[var(--border-subtle)] overflow-auto max-h-72">
            {kind === 'products' && (
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="sticky top-0 bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                  <tr>
                    <th className="px-3 py-2">Estado</th>
                    <th className="px-3 py-2">Clave</th>
                    <th className="px-3 py-2">Producto</th>
                    <th className="px-3 py-2">Grupo</th>
                    <th className="px-3 py-2 text-right">Precio POS</th>
                    <th className="px-3 py-2 text-right">Costo</th>
                    <th className="px-3 py-2 text-right">Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {productPreview.slice(0, 50).map((r) => (
                    <tr key={r.rowIndex} className={r.status === 'skip' ? 'opacity-55' : ''}>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <StatusBadge status={r.status} reason={r.reason} />
                      </td>
                      <td className="px-3 py-2 font-mono-num text-[var(--text-muted)]">{r.sku || '—'}</td>
                      <td className="px-3 py-2 font-semibold text-[var(--text-primary)]">{r.name}</td>
                      <td className="px-3 py-2 text-[var(--text-secondary)]">{r.category}</td>
                      <td className="px-3 py-2 text-right font-mono-num font-bold text-[var(--accent-primary)]">
                        {formatCurrency(r.price)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-num text-[var(--text-muted)]">
                        {r.cost !== undefined ? formatCurrency(r.cost) : '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-num text-[var(--text-muted)]">
                        {r.stock !== undefined ? r.stock : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {kind === 'sales' && (
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="sticky top-0 bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                  <tr>
                    <th className="px-3 py-2">Estado</th>
                    <th className="px-3 py-2">Fecha</th>
                    <th className="px-3 py-2">Folio</th>
                    <th className="px-3 py-2">Turno</th>
                    <th className="px-3 py-2">Pago</th>
                    <th className="px-3 py-2">Detalle / Productos</th>
                    <th className="px-3 py-2 text-right">Importe</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {salesPreview.slice(0, 50).map((r, idx) => (
                    <tr key={`${r.rowIndex}-${idx}`} className={r.status === 'skip' ? 'opacity-55' : ''}>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <StatusBadge status={r.status} reason={r.reason} />
                      </td>
                      <td className="px-3 py-2 font-mono-num whitespace-nowrap">
                        {r.date} <span className="text-[var(--text-muted)]">{r.time}</span>
                      </td>
                      <td className="px-3 py-2 font-mono-num font-semibold text-[var(--text-primary)]">
                        {r.folio || '—'}
                      </td>
                      <td className="px-3 py-2">T{r.shift}</td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {PAYMENT_METHOD_LABELS[r.paymentMethod]}
                        {r.paymentDetail ? ` (${r.paymentDetail})` : ''}
                      </td>
                      <td className="px-3 py-2 max-w-[260px] truncate text-[var(--text-secondary)]">
                        {r.description}
                        {r.sourceRowsCount > 1 && (
                          <span className="ml-1 text-[10px] text-[var(--accent-primary)] font-semibold">
                            ({r.sourceRowsCount} líneas)
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-num font-semibold">
                        {formatCurrency(r.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {kind === 'expenses' && (
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="sticky top-0 bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                  <tr>
                    <th className="px-3 py-2">Estado</th>
                    <th className="px-3 py-2">Fecha</th>
                    <th className="px-3 py-2">Folio</th>
                    <th className="px-3 py-2">Concepto</th>
                    <th className="px-3 py-2">Categoría</th>
                    <th className="px-3 py-2 text-right">Importe</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {expensesPreview.slice(0, 50).map((r) => (
                    <tr key={r.rowIndex} className={r.status === 'skip' ? 'opacity-55' : ''}>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <StatusBadge status={r.status} reason={r.reason} />
                      </td>
                      <td className="px-3 py-2 font-mono-num whitespace-nowrap">{r.date}</td>
                      <td className="px-3 py-2 font-mono-num">{r.folio}</td>
                      <td className="px-3 py-2 font-semibold text-[var(--text-primary)]">{r.concept}</td>
                      <td className="px-3 py-2 text-[var(--text-secondary)]">{r.category}</td>
                      <td className="px-3 py-2 text-right font-mono-num font-semibold">
                        {formatCurrency(r.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {kind === 'customers' && (
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead className="sticky top-0 bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                  <tr>
                    <th className="px-3 py-2">Estado</th>
                    <th className="px-3 py-2">Nombre</th>
                    <th className="px-3 py-2">Teléfono</th>
                    <th className="px-3 py-2">Referencia</th>
                    <th className="px-3 py-2 text-right">Visitas</th>
                    <th className="px-3 py-2 text-right">Acumulado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {customersPreview.slice(0, 50).map((r) => (
                    <tr key={r.rowIndex} className={r.status === 'skip' ? 'opacity-55' : ''}>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <StatusBadge status={r.status} reason={r.reason} />
                      </td>
                      <td className="px-3 py-2 font-semibold text-[var(--text-primary)]">{r.name}</td>
                      <td className="px-3 py-2 font-mono-num">{r.phone || '—'}</td>
                      <td className="px-3 py-2 text-[var(--text-secondary)] truncate max-w-[200px]">
                        {r.reference || '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-num">{r.visitsCount}</td>
                      <td className="px-3 py-2 text-right font-mono-num">{formatCurrency(r.totalSpent)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {kind === 'suppliers' && (
              <table className="w-full min-w-[620px] text-left text-xs">
                <thead className="sticky top-0 bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                  <tr>
                    <th className="px-3 py-2">Estado</th>
                    <th className="px-3 py-2">Proveedor</th>
                    <th className="px-3 py-2">Contacto</th>
                    <th className="px-3 py-2">Teléfono</th>
                    <th className="px-3 py-2">RFC</th>
                    <th className="px-3 py-2">Categoría</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {suppliersPreview.slice(0, 50).map((r) => (
                    <tr key={r.rowIndex} className={r.status === 'skip' ? 'opacity-55' : ''}>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <StatusBadge status={r.status} reason={r.reason} />
                      </td>
                      <td className="px-3 py-2 font-semibold text-[var(--text-primary)]">{r.name}</td>
                      <td className="px-3 py-2">{r.contactName || '—'}</td>
                      <td className="px-3 py-2 font-mono-num">{r.phone || '—'}</td>
                      <td className="px-3 py-2 font-mono-num">{r.rfc || '—'}</td>
                      <td className="px-3 py-2 text-[var(--text-secondary)]">{r.category || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {table.rows.length > 50 && (
            <p className="text-[11px] text-[var(--text-muted)]">
              Mostrando las primeras 50 filas de vista previa. Al confirmar se importarán los{' '}
              <strong>{actionableCount}</strong> registros válidos completos.
            </p>
          )}

          {importing && progress && (
            <div className="p-3 rounded-xl bizu-subtle space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-primary)]">
                <span>{progress.message}</span>
                <span className="font-mono-num">
                  {progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 0}%
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-[var(--border-subtle)] overflow-hidden">
                <div
                  className="w-full h-full bg-[var(--accent-primary)] origin-left transition-transform duration-200"
                  style={{
                    transform: `scaleX(${
                      progress.total > 0
                        ? Math.max(0, Math.min(1, progress.done / progress.total))
                        : 0.1
                    })`,
                  }}
                />
              </div>
            </div>
          )}

          {resultMsg && (
            <div className="p-3 rounded-xl bg-[var(--status-ok-bg)] border border-[var(--status-ok-border)] text-xs text-[var(--status-ok)] flex items-start gap-2 leading-relaxed">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{resultMsg}</span>
            </div>
          )}

          {importError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-xs text-[var(--status-danger)] flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{importError}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={importing}
              onClick={clearLoadedFile}
              className="bizu-btn-secondary px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              Limpiar
            </button>
            <button
              type="button"
              disabled={!canManageDatabase || importing || actionableCount === 0 || !activeBranch}
              onClick={() => void handleRunImport()}
              className="bizu-btn-primary inline-flex items-center justify-center gap-2 px-5 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span>
                {importing
                  ? 'Guardando en la base de datos...'
                  : `Cargar ${actionableCount} registro(s) en la base de datos`}
              </span>
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

function ColumnSelect({
  label,
  value,
  options,
  required,
  emptyLabel,
  onChange,
}: {
  label: string;
  value: number;
  options: { value: number; label: string }[];
  required?: boolean;
  emptyLabel?: string;
  onChange: (next: number) => void;
}) {
  return (
    <label className="block space-y-1">
      <span className="block text-[11px] font-semibold text-[var(--text-secondary)]">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="bizu-input w-full px-3 py-1.5 min-h-[38px] text-xs rounded-xl"
      >
        {!required && <option value={-1}>{emptyLabel ?? '— No usar esta columna —'}</option>}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function StatusBadge({ status, reason }: { status: 'new' | 'update' | 'skip'; reason?: string }) {
  if (status === 'new') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-[var(--status-ok-bg)] text-[var(--status-ok)]">
        Nuevo
      </span>
    );
  }
  if (status === 'update') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
        Actualizar
      </span>
    );
  }
  return (
    <span
      title={reason}
      className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[var(--bg-subtle)] text-[var(--text-muted)]"
    >
      {reason ? reason.slice(0, 28) : 'Omitido'}
    </span>
  );
}
