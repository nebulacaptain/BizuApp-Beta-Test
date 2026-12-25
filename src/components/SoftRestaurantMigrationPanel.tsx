import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Package,
  Receipt,
  RefreshCw,
  ShoppingBag,
  Truck,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  PAYMENT_METHOD_LABELS,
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
  onBatchUpsertProducts: (items: BatchUpsertProductInput[]) => Promise<{ created: number; updated: number }>;
  onMigrationComplete?: (kind: SoftRestaurantDatasetKind, summary: string) => void;
}

const DATASET_MODES: {
  id: SoftRestaurantDatasetKind;
  label: string;
  shortDesc: string;
  srPath: string;
  icon: typeof Package;
}[] = [
  {
    id: 'products',
    label: 'Catálogo de Productos',
    shortDesc: 'Clave, nombre, grupo, precio, costo, stock y código de barras',
    srPath: 'Soft Restaurant 9–12 → Catálogos → Productos / Platillos → Exportar a Excel (.xlsx / .csv / .xml)',
    icon: Package,
  },
  {
    id: 'sales',
    label: 'Ventas Anteriores',
    shortDesc: 'Tickets, Ventas por Producto (SR12), métodos de pago y cortes diarios',
    srPath: 'Soft Restaurant 9–12 → Reportes → Módulo de Ventas (Ventas Generales / Ventas por Producto / Cortes) o Exportar Movimientos',
    icon: Receipt,
  },
  {
    id: 'expenses',
    label: 'Gastos y Compras',
    shortDesc: 'Egresos y compras históricas agrupadas por corte diario',
    srPath: 'Soft Restaurant 9–12 → Reportes → Compras / Retiros y Gastos de Caja → Exportar a Excel',
    icon: ShoppingBag,
  },
  {
    id: 'customers',
    label: 'Clientes',
    shortDesc: 'Directorio de clientes, teléfonos, dirección, visitas y acumulado',
    srPath: 'Soft Restaurant 9–12 → Catálogos → Clientes → Exportar a Excel',
    icon: Users,
  },
  {
    id: 'suppliers',
    label: 'Proveedores',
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
  onBatchUpsertProducts,
  onMigrationComplete,
}: Props) {
  const [kind, setKind] = useState<SoftRestaurantDatasetKind>('sales');
  const [showGuide, setShowGuide] = useState(true);
  const [rawFile, setRawFile] = useState<File | null>(null);
  const [table, setTable] = useState<ParsedSpreadsheetTable | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);
  const [downloadingTpl, setDownloadingTpl] = useState(false);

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

  // Options
  const [updateExisting, setUpdateExisting] = useState(true);
  const [groupByFolio, setGroupByFolio] = useState(true);
  const [closeHistoricalCuts, setCloseHistoricalCuts] = useState(true);
  const [productScopeBranch, setProductScopeBranch] = useState<'all' | 'branch'>('all');
  const [fallbackReportDate, setFallbackReportDate] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });

  // Execution state
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<MigrationProgress | null>(null);
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeModeMeta = DATASET_MODES.find((m) => m.id === kind) ?? DATASET_MODES[0];

  function applyAutoDetect(parsed: ParsedSpreadsheetTable, targetKind: SoftRestaurantDatasetKind) {
    if (targetKind === 'products') {
      setProductMap(detectSoftRestaurantColumns(parsed.headers));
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
    if (table) {
      applyAutoDetect(table, nextKind);
    }
  }

  async function loadSpreadsheet(file: File, sheetName?: string) {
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

  // Live Previews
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

  // Summary metrics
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
        msg = `Catálogo importado: ${res.created} producto(s) nuevos y ${res.updated} actualizado(s). Ya están visibles en POS, Catálogo e Inventario.`;
      } else if (kind === 'sales') {
        const res = await importSoftRestaurantSalesToFirestore({
          uid,
          branch: activeBranch,
          rows: salesPreview,
          defaultManager: defaultManagerName || 'Migración Soft Restaurant',
          closeHistoricalCuts,
          onProgress: setProgress,
        });
        msg = `Ventas importadas en ${activeBranch.name}: ${res.createdOrders} venta(s) por ${formatCurrency(res.totalAmount)} en ${res.createdCuts} corte(s) nuevo(s) y ${res.reusedCuts} existente(s)${res.skippedDuplicates > 0 ? ` (${res.skippedDuplicates} duplicado(s) omitidos)` : ''}. Ya aparecen en Historial de Cortes y Reportes.`;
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
        msg = `Clientes importados: ${res.created} nuevo(s) y ${res.updated} actualizado(s). Ya aparecen en Base de Datos → Clientes y en el POS.`;
      } else {
        const res = await importSoftRestaurantSuppliersToFirestore({
          uid,
          branchId: activeBranch.id,
          rows: suppliersPreview,
          onProgress: setProgress,
        });
        msg = `Proveedores importados: ${res.created} nuevo(s) y ${res.updated} actualizado(s). Ya aparecen en Inventario y Órdenes de Compra.`;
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

  return (
    <div className="space-y-5">
      {/* Encabezado principal */}
      <section className="bizu-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-bold text-[var(--accent-primary)]">
              <FileSpreadsheet className="w-4 h-4" />
              <span>Migración Directa · Soft Restaurant 9 / 10 / 11 / 12</span>
            </div>
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              Importar Catálogo, Ventas Anteriores, Gastos, Clientes y Proveedores
            </h2>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed max-w-2xl">
              Sube tus archivos exportados desde Soft Restaurant (incluyendo <strong className="text-[var(--text-primary)]">Soft Restaurant 12</strong>) en formato{' '}
              <strong className="text-[var(--text-primary)]">.xlsx, .xls, .csv o .xml</strong>. Todos los datos se cargan directo a tu base de datos en la nube (sucursal{' '}
              <strong className="text-[var(--text-primary)]">{activeBranch?.name ?? 'activa'}</strong>) y se reflejan de inmediato en POS, Historial de Cortes, Reportes, Gráficas e Inventario.
            </p>
          </div>

          <button
            type="button"
            disabled={downloadingTpl}
            onClick={() => void handleDownloadTemplate()}
            className="bizu-btn-secondary inline-flex items-center justify-center gap-2 px-3.5 py-2.5 min-h-[44px] rounded-xl text-xs font-bold shrink-0 cursor-pointer disabled:opacity-60"
          >
            <Download className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
            <span>{downloadingTpl ? 'Generando...' : 'Plantilla Excel Completa (.xlsx)'}</span>
          </button>
        </div>

        {/* Guía rápida paso a paso desde Soft Restaurant */}
        <div className="rounded-xl bizu-subtle overflow-hidden">
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[var(--bg-surface-hover)] transition-colors"
          >
            <span className="inline-flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
              <BookOpen className="w-4 h-4 text-[var(--accent-secondary)] shrink-0" />
              ¿Cómo exportar mis datos desde Soft Restaurant para subirlos aquí?
            </span>
            {showGuide ? (
              <ChevronUp className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            )}
          </button>
          {showGuide && (
            <div className="px-4 pb-4 pt-1 border-t border-[var(--border-subtle)] space-y-2.5 text-xs text-[var(--text-secondary)] leading-relaxed">
              <ol className="list-decimal list-inside space-y-1.5">
                <li>
                  <strong className="text-[var(--text-primary)]">Catálogo de Productos (SR 9–12):</strong> En Soft Restaurant entra a{' '}
                  <code>Catálogos → Productos / Platillos</code> y exporta a <strong>Excel (.xlsx / .csv)</strong> (reconoce Clave, Descripción, Grupo/Familia, Precio 1 / Precio con Impuestos, Costo Promedio y Existencia).
                </li>
                <li>
                  <strong className="text-[var(--text-primary)]">Ventas Anteriores (SR 12 Módulo de Ventas / Exportar Movimientos):</strong> Entra a{' '}
                  <code>Reportes → Módulo de Ventas</code> (<em>Ventas Generales</em>, <em>Detalle de Ventas</em>, <em>Cortes</em> o <em>Ventas por Producto</em>) o <code>Herramientas → Exportar Movimientos</code>, elige el rango de fechas y exporta a <strong>Excel (.xlsx/.xls), CSV o XML</strong>. Si el reporte <em>Ventas por Producto</em> de SR 12 no trae columna de Fecha, BizuApp detecta la fecha del encabezado o te deja elegirla.
                </li>
                <li>
                  <strong className="text-[var(--text-primary)]">Gastos, Clientes y Proveedores:</strong> Exporta sus listados desde <code>Catálogos</code> o <code>Reportes</code> y súbelos eligiendo la pestaña correspondiente abajo.
                </li>
              </ol>
              <p className="text-[11px] text-[var(--text-muted)]">
                <strong>¿Solo tienes un respaldo .bak de SQL Server?</strong> Restáuralo en Soft Restaurant o SQL Server Management Studio y exporta las tablas (<code>productos</code>, <code>cheques</code>/<code>cheqdet</code>, <code>clientes</code>) a CSV/Excel; esta app importa cualquier Excel o CSV con detección automática de columnas y protección contra duplicados.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Paso 1: Elegir qué información importar */}
      <section className="bizu-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
            1. Elige qué datos de Soft Restaurant vas a cargar
          </h3>
          <span className="text-[11px] text-[var(--text-muted)]">
            Sucursal destino: <strong className="text-[var(--text-primary)]">{activeBranch?.name ?? 'Sin sucursal'}</strong>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {DATASET_MODES.map((m) => {
            const Icon = m.icon;
            const active = kind === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => handleSwitchKind(m.id)}
                className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer min-h-[76px] flex flex-col justify-between gap-1.5 ${
                  active
                    ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary-border)] shadow-sm'
                    : 'bg-[var(--bg-surface-subtle)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'
                    }`}
                  />
                  <span className="text-xs font-bold text-[var(--text-primary)] leading-tight">
                    {m.label}
                  </span>
                </div>
                <span className="text-[11px] text-[var(--text-muted)] leading-snug">
                  {m.shortDesc}
                </span>
              </button>
            );
          })}
        </div>

        {/* Paso 2: Subir archivo Excel/CSV */}
        <div className="pt-2 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                2. Sube tu archivo Excel (.xlsx / .xls) o CSV de {activeModeMeta.label}
              </h3>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">{activeModeMeta.srPath}</p>
            </div>
            {table && (
              <button
                type="button"
                onClick={clearLoadedFile}
                className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Cambiar archivo
              </button>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv,.tsv,.txt,.xml"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />

          {!table ? (
            <button
              type="button"
              disabled={loadingFile}
              onClick={() => fileInputRef.current?.click()}
              className="w-full p-6 sm:p-8 rounded-2xl border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-surface-subtle)] hover:border-[var(--accent-primary)] hover:bg-[var(--accent-primary-soft)] transition-all flex flex-col items-center justify-center gap-2.5 cursor-pointer"
            >
              <Upload className="w-7 h-7 text-[var(--accent-primary)]" />
              <div className="text-sm font-bold text-[var(--text-primary)]">
                {loadingFile
                  ? 'Leyendo archivo de Soft Restaurant...'
                  : `Seleccionar archivo de ${activeModeMeta.label} (.xlsx, .xls, .csv, .xml)`}
              </div>
              <div className="text-xs text-[var(--text-muted)]">
                Compatible con Soft Restaurant 9, 10, 11 y 12 · Detecta acentos Windows, fechas mexicanas, hojas múltiples y XML
              </div>
            </button>
          ) : (
            <div className="p-3.5 rounded-xl bizu-subtle flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <FileSpreadsheet className="w-5 h-5 text-[var(--status-ok)] shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                    {table.fileName}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Hoja: <strong>{table.sheetName}</strong> · {table.rows.length} fila(s) · {table.headers.length} columna(s)
                  </div>
                </div>
              </div>

              {table.sheetNames && table.sheetNames.length > 1 && (
                <div className="flex items-center gap-2">
                  <label htmlFor="sr-sheet-select" className="text-[11px] font-semibold text-[var(--text-secondary)]">
                    Hoja del Excel:
                  </label>
                  <select
                    id="sr-sheet-select"
                    value={table.sheetName}
                    onChange={(e) => void handleChangeSheet(e.target.value)}
                    className="bizu-input px-2.5 py-1.5 text-xs rounded-lg"
                  >
                    {table.sheetNames.map((sn) => (
                      <option key={sn} value={sn}>
                        {sn}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {parseError && (
            <div className="p-3 rounded-xl bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-xs text-[var(--status-danger)] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{parseError}</span>
            </div>
          )}
        </div>
      </section>

      {/* Paso 3: Mapeo de columnas + Vista Previa + Importar */}
      {table && (
        <section className="bizu-card rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                3. Verifica el mapeo de columnas y opciones
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                BizuApp detectó las columnas automáticamente; ajústalas si tu reporte usa otros encabezados.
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

          {/* Selectores por tipo de dataset */}
          {kind === 'products' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <ColumnSelect
                  label="Nombre / Descripción *"
                  value={productMap.nameCol}
                  options={headerOptions}
                  required
                  onChange={(v) => setProductMap((m) => ({ ...m, nameCol: v }))}
                />
                <ColumnSelect
                  label="Precio de Venta *"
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
                  <span>Actualizar productos que ya existan (por Clave o Nombre)</span>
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
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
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
                      className="bizu-input w-full px-3 py-2 min-h-[40px] text-xs font-mono-num rounded-xl"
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
                  <span>Agrupar varias filas del mismo Folio + Fecha en un solo ticket (recomendado para Detalle por Producto)</span>
                </label>

                <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={closeHistoricalCuts}
                    onChange={(e) => setCloseHistoricalCuts(e.target.checked)}
                    className="rounded"
                  />
                  <span>Marcar cortes de días pasados como cerrados automáticamente</span>
                </label>
              </div>
            </div>
          )}

          {kind === 'expenses' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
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
                <span>Marcar cortes de días pasados como cerrados al terminar</span>
              </label>
            </div>
          )}

          {kind === 'customers' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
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
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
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
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
            <div className="p-3 rounded-xl bizu-subtle">
              <div className="text-[11px] text-[var(--text-muted)]">Nuevos</div>
              <div className="font-mono-num text-lg font-bold text-[var(--status-ok)]">
                {summary.newCount}
              </div>
            </div>
            {(kind === 'products' || kind === 'customers' || kind === 'suppliers') ? (
              <div className="p-3 rounded-xl bizu-subtle">
                <div className="text-[11px] text-[var(--text-muted)]">A actualizar</div>
                <div className="font-mono-num text-lg font-bold text-[var(--accent-primary)]">
                  {summary.updateCount}
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-xl bizu-subtle">
                <div className="text-[11px] text-[var(--text-muted)]">Días / Cortes</div>
                <div className="font-mono-num text-lg font-bold text-[var(--accent-primary)]">
                  {summary.daysCount}
                </div>
              </div>
            )}
            <div className="p-3 rounded-xl bizu-subtle">
              <div className="text-[11px] text-[var(--text-muted)]">Omitidos</div>
              <div className="font-mono-num text-lg font-bold text-[var(--text-muted)]">
                {summary.skipCount}
              </div>
            </div>
            {(kind === 'sales' || kind === 'expenses') ? (
              <div className="p-3 rounded-xl bizu-subtle">
                <div className="text-[11px] text-[var(--text-muted)]">Monto total detectado</div>
                <div className="font-mono-num text-base font-bold text-[var(--text-primary)] truncate">
                  {formatCurrency(summary.totalAmount)}
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-xl bizu-subtle">
                <div className="text-[11px] text-[var(--text-muted)]">Total listos</div>
                <div className="font-mono-num text-lg font-bold text-[var(--text-primary)]">
                  {actionableCount}
                </div>
              </div>
            )}
          </div>

          {/* Tabla de Vista Previa (primeras 50 filas) */}
          <div className="rounded-xl border border-[var(--border-subtle)] overflow-auto max-h-80">
            {kind === 'products' && (
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="sticky top-0 bg-[var(--bg-surface-subtle)] border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                  <tr>
                    <th className="px-3 py-2">Estado</th>
                    <th className="px-3 py-2">Clave</th>
                    <th className="px-3 py-2">Producto</th>
                    <th className="px-3 py-2">Grupo</th>
                    <th className="px-3 py-2 text-right">Precio</th>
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
                      <td className="px-3 py-2 text-right font-mono-num">{formatCurrency(r.price)}</td>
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
                <thead className="sticky top-0 bg-[var(--bg-surface-subtle)] border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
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
                <thead className="sticky top-0 bg-[var(--bg-surface-subtle)] border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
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
                <thead className="sticky top-0 bg-[var(--bg-surface-subtle)] border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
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
                <thead className="sticky top-0 bg-[var(--bg-surface-subtle)] border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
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

          {/* Barra de progreso */}
          {importing && progress && (
            <div className="p-3.5 rounded-xl bizu-subtle space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-primary)]">
                <span>{progress.message}</span>
                <span className="font-mono-num">
                  {progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 0}%
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-[var(--border-subtle)] overflow-hidden">
                <div
                  className="h-full bg-[var(--accent-primary)] transition-all duration-200"
                  style={{
                    width: `${
                      progress.total > 0
                        ? Math.min(100, Math.round((progress.done / progress.total) * 100))
                        : 10
                    }%`,
                  }}
                />
              </div>
            </div>
          )}

          {resultMsg && (
            <div className="p-3.5 rounded-xl bg-[var(--status-ok-bg)] border border-[var(--status-ok-border)] text-xs text-[var(--status-ok)] flex items-start gap-2.5 leading-relaxed">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{resultMsg}</span>
            </div>
          )}

          {importError && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-xs text-[var(--status-danger)] flex items-start gap-2.5"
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
              className="bizu-btn-secondary px-4 py-2.5 min-h-[44px] rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              Limpiar
            </button>
            <button
              type="button"
              disabled={importing || actionableCount === 0 || !activeBranch}
              onClick={() => void handleRunImport()}
              className="bizu-btn-primary inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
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
        className="bizu-input w-full px-3 py-2 min-h-[40px] text-xs rounded-xl"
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
      className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[var(--bg-surface-subtle)] text-[var(--text-muted)]"
    >
      {reason ? reason.slice(0, 28) : 'Omitido'}
    </span>
  );
}
