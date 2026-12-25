import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  Check,
  Download,
  FileSpreadsheet,
  Layers,
  Package,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  LIMITS,
  PRODUCT_COLOR_SWATCHES,
  parseModifierOptions,
  type Branch,
  type BusinessSector,
  type ModifierGroup,
  type ModifierOption,
  type ModifierSelectionType,
  type Product,
} from '../types/bizu';
import { getSectorConfig } from '../utils/appPreferences';
import type { BatchUpsertProductInput } from '../services/bizuService';
import { formatCurrency } from '../utils/calculations';
import {
  buildSoftRestaurantPreview,
  detectSoftRestaurantColumns,
  downloadSoftRestaurantTemplateExcel,
  parseSoftRestaurantFile,
  type ParsedSpreadsheetTable,
  type SoftRestaurantColumnMapping,
} from '../utils/softRestaurantImport';

interface Props {
  activeBranch: Branch;
  products: Product[];
  modifierGroups: ModifierGroup[];
  businessSector?: BusinessSector;
  onCreateProduct: (params: {
    branchId: string;
    sku: string;
    name: string;
    category: string;
    price: number;
    color: string;
    modifierGroupIds: string[];
    active: boolean;
    cost?: number;
    stock?: number;
    minStock?: number;
    trackStock?: boolean;
    barcode?: string;
  }) => Promise<void>;
  onUpdateProduct: (
    product: Product,
    updates: Partial<{
      branchId: string;
      sku: string;
      name: string;
      category: string;
      price: number;
      color: string;
      modifierGroupIds: string[];
      active: boolean;
      cost?: number;
      stock?: number;
      minStock?: number;
      trackStock?: boolean;
      barcode?: string;
    }>,
  ) => Promise<void>;
  onDeleteProduct: (productId: string) => Promise<void>;
  onImportProductsBatch: (
    items: BatchUpsertProductInput[],
  ) => Promise<{ created: number; updated: number }>;
  onCreateModifierGroup: (params: {
    name: string;
    selectionType: ModifierSelectionType;
    required: boolean;
    options: ModifierOption[];
  }) => Promise<void>;
  onUpdateModifierGroup: (
    group: ModifierGroup,
    updates: Partial<{
      name: string;
      selectionType: ModifierSelectionType;
      required: boolean;
      options: ModifierOption[];
      active: boolean;
    }>,
  ) => Promise<void>;
  onDeleteModifierGroup: (groupId: string) => Promise<void>;
  onSeedCafeModifiers: () => Promise<number>;
}

type CatalogTab = 'productos' | 'modificadores' | 'importar';

export function ProductCatalogView({
  activeBranch,
  products,
  modifierGroups,
  businessSector = 'cafeteria',
  onCreateProduct,
  onUpdateProduct,
  onDeleteProduct,
  onImportProductsBatch,
  onCreateModifierGroup,
  onUpdateModifierGroup,
  onDeleteModifierGroup,
  onSeedCafeModifiers,
}: Props) {
  const sectorCfg = useMemo(() => getSectorConfig(businessSector), [businessSector]);
  const [subTab, setSubTab] = useState<CatalogTab>('productos');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [showInactive, setShowInactive] = useState(true);

  // Product form state
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [showProductForm, setShowProductForm] = useState(false);
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState(sectorCfg.suggestedCategories[0] || 'General');
  const [price, setPrice] = useState('');
  const [cost, setCost] = useState('');
  const [trackStock, setTrackStock] = useState(false);
  const [stock, setStock] = useState('0');
  const [minStock, setMinStock] = useState('5');
  const [color, setColor] = useState<string>(PRODUCT_COLOR_SWATCHES[0]);
  const [branchScope, setBranchScope] = useState<'all' | 'branch'>('all');
  const [selectedModIds, setSelectedModIds] = useState<string[]>([]);
  const [savingProduct, setSavingProduct] = useState(false);
  const [productErr, setProductErr] = useState<string | null>(null);

  // Modifier group form state
  const [editingGroup, setEditingGroup] = useState<ModifierGroup | null>(null);
  const [showGroupForm, setShowGroupForm] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupSelType, setGroupSelType] = useState<ModifierSelectionType>('single');
  const [groupRequired, setGroupRequired] = useState(false);
  const [groupOptions, setGroupOptions] = useState<{ id: string; name: string; price: string }[]>([
    { id: 'opt_1', name: '', price: '0' },
  ]);
  const [savingGroup, setSavingGroup] = useState(false);
  const [seedingMods, setSeedingMods] = useState(false);
  const [groupMsg, setGroupMsg] = useState<string | null>(null);
  const [groupErr, setGroupErr] = useState<string | null>(null);

  // SoftRestaurant importer state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [parsedTable, setParsedTable] = useState<ParsedSpreadsheetTable | null>(null);
  const [mapping, setMapping] = useState<SoftRestaurantColumnMapping>({
    skuCol: -1,
    nameCol: 0,
    categoryCol: -1,
    priceCol: 1,
    activeCol: -1,
  });
  const [updateExisting, setUpdateExisting] = useState(true);
  const [importBranchScope, setImportBranchScope] = useState<'all' | 'branch'>('all');
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [importErr, setImportErr] = useState<string | null>(null);

  const branchProducts = useMemo(
    () =>
      products
        .filter((p) => p.branchId === 'all' || p.branchId === activeBranch.id)
        .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name)),
    [products, activeBranch.id],
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of branchProducts) set.add(p.category);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [branchProducts]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return branchProducts.filter((p) => {
      if (!showInactive && !p.active) return false;
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode ?? '').toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [branchProducts, search, categoryFilter, showInactive]);

  const importPreview = useMemo(() => {
    if (!parsedTable) return [];
    return buildSoftRestaurantPreview(parsedTable, mapping, branchProducts, updateExisting);
  }, [parsedTable, mapping, branchProducts, updateExisting]);

  const importCounts = useMemo(() => {
    let created = 0;
    let updated = 0;
    let skipped = 0;
    for (const row of importPreview) {
      if (row.status === 'new') created += 1;
      else if (row.status === 'update') updated += 1;
      else skipped += 1;
    }
    return { created, updated, skipped };
  }, [importPreview]);

  function openNewProductForm() {
    setEditingProduct(null);
    setSku('');
    setBarcode('');
    setName('');
    setCategory(categories[0] || sectorCfg.suggestedCategories[0] || 'General');
    setPrice('');
    setCost('');
    setTrackStock(false);
    setStock('0');
    setMinStock('5');
    setColor(PRODUCT_COLOR_SWATCHES[0]);
    setBranchScope('all');
    setSelectedModIds([]);
    setProductErr(null);
    setShowProductForm(true);
  }

  function openEditProductForm(p: Product) {
    setEditingProduct(p);
    setSku(p.sku);
    setBarcode(p.barcode ?? '');
    setName(p.name);
    setCategory(p.category);
    setPrice(String(p.price));
    setCost(typeof p.cost === 'number' && p.cost > 0 ? String(p.cost) : '');
    setTrackStock(Boolean(p.trackStock));
    setStock(String(p.stock ?? 0));
    setMinStock(String(p.minStock ?? 5));
    setColor(p.color || PRODUCT_COLOR_SWATCHES[0]);
    setBranchScope(p.branchId === 'all' ? 'all' : 'branch');
    setSelectedModIds(p.modifierGroupIds ?? []);
    setProductErr(null);
    setShowProductForm(true);
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    setProductErr(null);
    const cleanName = name.trim();
    const numPrice = parseFloat(price);
    const numCost = cost.trim() === '' ? 0 : parseFloat(cost);
    const numStock = trackStock ? Math.max(0, parseInt(stock, 10) || 0) : 0;
    const numMinStock = trackStock ? Math.max(0, parseInt(minStock, 10) || 0) : 0;

    if (!cleanName) {
      setProductErr('Escribe el nombre del producto o servicio.');
      return;
    }
    if (!Number.isFinite(numPrice) || numPrice < 0 || numPrice > LIMITS.MAX_PRODUCT_PRICE) {
      setProductErr('Ingresa un precio válido ($0.00 o mayor).');
      return;
    }
    if (!Number.isFinite(numCost) || numCost < 0 || numCost > LIMITS.MAX_PRODUCT_PRICE) {
      setProductErr('Ingresa un costo válido ($0.00 o mayor).');
      return;
    }

    setSavingProduct(true);
    try {
      const payload = {
        branchId: branchScope === 'all' ? 'all' : activeBranch.id,
        sku: sku.trim(),
        barcode: barcode.trim(),
        name: cleanName,
        category: category.trim() || 'General',
        price: numPrice,
        cost: numCost,
        trackStock,
        stock: numStock,
        minStock: numMinStock,
        color,
        modifierGroupIds: selectedModIds,
      };
      if (editingProduct) {
        await onUpdateProduct(editingProduct, payload);
      } else {
        await onCreateProduct({ ...payload, active: true });
      }
      setShowProductForm(false);
      setEditingProduct(null);
    } catch (err) {
      setProductErr(err instanceof Error ? err.message : 'No se pudo guardar el producto.');
    } finally {
      setSavingProduct(false);
    }
  }

  function openNewGroupForm() {
    setEditingGroup(null);
    setGroupName('');
    setGroupSelType('single');
    setGroupRequired(false);
    setGroupOptions([
      { id: 'opt_1', name: '', price: '0' },
      { id: 'opt_2', name: '', price: '0' },
    ]);
    setGroupErr(null);
    setShowGroupForm(true);
  }

  function openEditGroupForm(g: ModifierGroup) {
    setEditingGroup(g);
    setGroupName(g.name);
    setGroupSelType(g.selectionType);
    setGroupRequired(g.required);
    const parsed = parseModifierOptions(g.optionsJson);
    setGroupOptions(
      parsed.length > 0
        ? parsed.map((o) => ({ id: o.id, name: o.name, price: String(o.priceDelta) }))
        : [{ id: 'opt_1', name: '', price: '0' }],
    );
    setGroupErr(null);
    setShowGroupForm(true);
  }

  async function handleSaveGroup(e: React.FormEvent) {
    e.preventDefault();
    setGroupErr(null);
    setGroupMsg(null);
    const cleanName = groupName.trim();
    if (!cleanName) {
      setGroupErr('Escribe el nombre del grupo (ej. Tipo de Leche).');
      return;
    }
    const cleanOptions: ModifierOption[] = groupOptions
      .map((o, idx) => ({
        id: o.id || `opt_${idx + 1}`,
        name: o.name.trim(),
        priceDelta: Math.max(0, parseFloat(o.price) || 0),
      }))
      .filter((o) => o.name.length > 0);
    if (cleanOptions.length === 0) {
      setGroupErr('Agrega al menos una opción con nombre.');
      return;
    }

    setSavingGroup(true);
    try {
      if (editingGroup) {
        await onUpdateModifierGroup(editingGroup, {
          name: cleanName,
          selectionType: groupSelType,
          required: groupRequired,
          options: cleanOptions,
        });
      } else {
        await onCreateModifierGroup({
          name: cleanName,
          selectionType: groupSelType,
          required: groupRequired,
          options: cleanOptions,
        });
      }
      setShowGroupForm(false);
      setEditingGroup(null);
    } catch (err) {
      setGroupErr(err instanceof Error ? err.message : 'No se pudo guardar el grupo.');
    } finally {
      setSavingGroup(false);
    }
  }

  async function handleSeedStarters() {
    setSeedingMods(true);
    setGroupErr(null);
    setGroupMsg(null);
    try {
      const added = await onSeedCafeModifiers();
      setGroupMsg(
        added > 0
          ? `Se cargaron ${added} grupos base de cafetería (Tamaño, Tipo de Leche, Extras).`
          : 'Los grupos base de cafetería ya estaban creados.',
      );
    } catch (err) {
      setGroupErr(err instanceof Error ? err.message : 'No se pudieron crear los modificadores.');
    } finally {
      setSeedingMods(false);
    }
  }

  async function handleSelectFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportErr(null);
    setImportMsg(null);
    try {
      const table = await parseSoftRestaurantFile(file);
      const detected = detectSoftRestaurantColumns(table.headers);
      setParsedTable(table);
      setMapping(detected);
    } catch (err) {
      setImportErr(err instanceof Error ? err.message : 'No se pudo leer el archivo seleccionado.');
      setParsedTable(null);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleCommitImport() {
    const actionable = importPreview.filter((r) => r.status === 'new' || r.status === 'update');
    if (actionable.length === 0) {
      setImportErr('No hay filas nuevas o actualizables para importar.');
      return;
    }
    setImporting(true);
    setImportErr(null);
    setImportMsg(null);
    try {
      const targetBranchId = importBranchScope === 'all' ? 'all' : activeBranch.id;
      const items: BatchUpsertProductInput[] = actionable.map((row) => ({
        existingProduct: row.status === 'update' ? row.matchedProduct : undefined,
        branchId: targetBranchId,
        sku: row.sku,
        name: row.name,
        category: row.category,
        price: row.price,
        cost: row.cost,
        stock: row.stock,
        minStock: row.minStock,
        trackStock: row.trackStock,
        barcode: row.barcode,
        color: row.color,
        active: row.active,
      }));
      const res = await onImportProductsBatch(items);
      setImportMsg(
        `Importación lista: ${res.created} productos nuevos y ${res.updated} actualizados sin duplicados.`,
      );
      setParsedTable(null);
    } catch (err) {
      setImportErr(err instanceof Error ? err.message : 'Ocurrió un error durante la importación.');
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Sub-navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => setSubTab('productos')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'productos'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Productos ({branchProducts.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('modificadores')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'modificadores'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Modificadores ({modifierGroups.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('importar')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'importar'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Importar SoftRestaurant
          </button>
        </div>

        {subTab === 'productos' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSubTab('importar')}
              className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              Importar Excel / CSV
            </button>
            <button
              type="button"
              onClick={openNewProductForm}
              className="bizu-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Nuevo Producto
            </button>
          </div>
        )}

        {subTab === 'modificadores' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={seedingMods}
              onClick={() => void handleSeedStarters()}
              className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              {seedingMods ? 'Cargando...' : 'Cargar base cafetería'}
            </button>
            <button
              type="button"
              onClick={openNewGroupForm}
              className="bizu-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Nuevo Grupo
            </button>
          </div>
        )}
      </div>

      {/* TAB 1: PRODUCTOS */}
      {subTab === 'productos' && (
        <div className="space-y-5">
          {showProductForm && (
            <form
              onSubmit={handleSaveProduct}
              className="bizu-card rounded-2xl p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  {editingProduct ? `Editar: ${editingProduct.name}` : `Nuevo Producto · ${sectorCfg.name}`}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowProductForm(false)}
                  className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg cursor-pointer"
                  aria-label="Cerrar formulario"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Nombre del producto / servicio *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.PRODUCT_NAME_MAX}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ej. Latte Caliente / Lavado Completo"
                    className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Categoría *
                  </label>
                  <input
                    type="text"
                    list="bizu-product-categories"
                    required
                    maxLength={LIMITS.PRODUCT_CATEGORY_MAX}
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder={sectorCfg.suggestedCategories[0] || 'General'}
                    className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
                  />
                  <datalist id="bizu-product-categories">
                    {Array.from(
                      new Set([...sectorCfg.suggestedCategories, ...categories]),
                    ).map((cat) => (
                      <option key={cat} value={cat} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Precio de venta ($) *
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    max={LIMITS.MAX_PRODUCT_PRICE}
                    step="0.01"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder="0.00"
                    className="bizu-input w-full px-3 py-2 text-sm font-mono-num rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Costo de compra ($) <span className="text-[var(--text-muted)]">(opcional)</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={LIMITS.MAX_PRODUCT_PRICE}
                    step="0.01"
                    value={cost}
                    onChange={(e) => setCost(e.target.value)}
                    placeholder="0.00"
                    className="bizu-input w-full px-3 py-2 text-sm font-mono-num rounded-lg"
                  />
                  {parseFloat(price) > 0 && parseFloat(cost) > 0 && (
                    <p className="text-[10px] font-mono-num text-[var(--status-ok)] mt-1">
                      Margen est.:{' '}
                      {Math.round(
                        ((parseFloat(price) - parseFloat(cost)) / parseFloat(price)) * 100,
                      )}
                      % ({formatCurrency(parseFloat(price) - parseFloat(cost))})
                    </p>
                  )}
                </div>
              </div>

              {/* SKU, Código de barras e Inventario */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-1">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Clave / SKU
                  </label>
                  <input
                    type="text"
                    maxLength={LIMITS.SKU_MAX}
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder="Ej. PROD-001"
                    className="bizu-input w-full px-3 py-2 text-sm font-mono-num rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1 flex items-center gap-1">
                    <Barcode className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                    Código de barras
                  </label>
                  <input
                    type="text"
                    maxLength={LIMITS.BARCODE_MAX}
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    placeholder="Escanear o escribir..."
                    className="bizu-input w-full px-3 py-2 text-sm font-mono-num rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2 p-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-2.5">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={trackStock}
                      onChange={(e) => setTrackStock(e.target.checked)}
                      className="w-4 h-4 accent-[var(--accent-primary)] cursor-pointer"
                    />
                    <Package className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                    Controlar stock (descuenta automáticamente al cobrar en POS)
                  </label>
                  {trackStock && (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                          Stock actual (uds)
                        </label>
                        <input
                          type="number"
                          min="0"
                          max={LIMITS.MAX_STOCK}
                          step="1"
                          value={stock}
                          onChange={(e) => setStock(e.target.value)}
                          className="bizu-input w-full px-2.5 py-1.5 text-xs font-mono-num rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                          Alerta stock mínimo
                        </label>
                        <input
                          type="number"
                          min="0"
                          max={LIMITS.MAX_STOCK}
                          step="1"
                          value={minStock}
                          onChange={(e) => setMinStock(e.target.value)}
                          className="bizu-input w-full px-2.5 py-1.5 text-xs font-mono-num rounded-lg"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
                <div>
                  <span className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                    Color identificador en cuadrícula POS
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {PRODUCT_COLOR_SWATCHES.map((swatch) => (
                      <button
                        key={swatch}
                        type="button"
                        onClick={() => setColor(swatch)}
                        aria-label={`Color ${swatch}`}
                        className={`w-7 h-7 rounded-lg flex items-center justify-center transition-transform cursor-pointer ${
                          color === swatch ? 'ring-2 ring-[var(--text-primary)] scale-105' : 'opacity-80 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: swatch }}
                      >
                        {color === swatch && <Check className="w-3.5 h-3.5 text-white" />}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                    Disponibilidad por sucursal
                  </span>
                  <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
                    <button
                      type="button"
                      onClick={() => setBranchScope('all')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                        branchScope === 'all'
                          ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      Todas mis sucursales
                    </button>
                    <button
                      type="button"
                      onClick={() => setBranchScope('branch')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                        branchScope === 'branch'
                          ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      Solo {activeBranch.name}
                    </button>
                  </div>
                </div>
              </div>

              {modifierGroups.length > 0 && (
                <div>
                  <span className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                    Grupos de modificadores aplicables (tamaño, leche, extras)
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {modifierGroups.map((g) => {
                      const active = selectedModIds.includes(g.id);
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() =>
                            setSelectedModIds((prev) =>
                              prev.includes(g.id)
                                ? prev.filter((id) => id !== g.id)
                                : prev.length < LIMITS.MAX_MODIFIER_GROUPS_PER_PRODUCT
                                  ? [...prev, g.id]
                                  : prev,
                            )
                          }
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)] text-[var(--accent-primary)]'
                              : 'bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {active && <Check className="w-3.5 h-3.5" />}
                          {g.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {productErr && (
                <p className="text-xs text-[var(--status-danger)]">{productErr}</p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setShowProductForm(false)}
                  className="bizu-btn-secondary px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingProduct}
                  className="bizu-btn-primary px-5 py-2 text-xs font-bold rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {savingProduct ? 'Guardando...' : editingProduct ? 'Guardar Cambios' : 'Agregar Producto'}
                </button>
              </div>
            </form>
          )}

          {/* Filters & Table */}
          <section className="bizu-card rounded-2xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por nombre, clave o categoría..."
                  className="bizu-input w-full pl-9 pr-3 py-2 text-xs rounded-lg"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="bizu-input px-3 py-2 text-xs rounded-lg"
                >
                  <option value="all">Todas las categorías ({branchProducts.length})</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer px-2">
                  <input
                    type="checkbox"
                    checked={showInactive}
                    onChange={(e) => setShowInactive(e.target.checked)}
                    className="rounded"
                  />
                  Ver inactivos
                </label>
              </div>
            </div>

            {filteredProducts.length === 0 ? (
              <div className="py-12 px-6 text-center space-y-3">
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  {branchProducts.length === 0
                    ? 'Aún no tienes productos en tu catálogo'
                    : 'No se encontraron productos con ese filtro'}
                </p>
                <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                  {branchProducts.length === 0
                    ? 'Agrega tus bebidas y alimentos manualmente o sube tu archivo Excel / CSV exportado de SoftRestaurant en un clic.'
                    : 'Intenta cambiar el término de búsqueda o la categoría seleccionada.'}
                </p>
                {branchProducts.length === 0 && (
                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setSubTab('importar')}
                      className="bizu-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      Importar desde SoftRestaurant
                    </button>
                    <button
                      type="button"
                      onClick={openNewProductForm}
                      className="bizu-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Crear producto manual
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-muted)] font-semibold">
                      <th className="py-3 px-4">Producto</th>
                      <th className="py-3 px-3">Clave / Cód.</th>
                      <th className="py-3 px-3">Categoría</th>
                      <th className="py-3 px-3 text-right">Precio</th>
                      <th className="py-3 px-3 text-right hidden md:table-cell">Costo / Margen</th>
                      <th className="py-3 px-3 text-right">Stock</th>
                      <th className="py-3 px-3">Estado</th>
                      <th className="py-3 px-4 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {filteredProducts.map((p) => {
                      const lowStock = p.trackStock && (p.stock ?? 0) <= (p.minStock ?? 0);
                      const hasCost = typeof p.cost === 'number' && p.cost > 0;
                      const marginPct =
                        hasCost && p.price > 0
                          ? Math.round(((p.price - (p.cost ?? 0)) / p.price) * 100)
                          : null;
                      return (
                        <tr key={p.id} className="hover:bg-[var(--bg-hover)] transition-colors">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              <span
                                className="w-2.5 h-2.5 rounded-sm shrink-0"
                                style={{ backgroundColor: p.color || PRODUCT_COLOR_SWATCHES[0] }}
                              />
                              <div className="min-w-0">
                                <div className="font-semibold text-[var(--text-primary)] truncate max-w-[200px]">
                                  {p.name}
                                </div>
                                {p.modifierGroupIds?.length > 0 && (
                                  <div className="text-[11px] text-[var(--text-muted)]">
                                    {p.modifierGroupIds.length} grupo(s) de modificadores
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 font-mono-num text-[var(--text-secondary)]">
                            <div>{p.sku || '—'}</div>
                            {p.barcode && (
                              <div className="text-[10px] text-[var(--text-muted)]">{p.barcode}</div>
                            )}
                          </td>
                          <td className="py-3 px-3 text-[var(--text-secondary)]">{p.category}</td>
                          <td className="py-3 px-3 text-right font-mono-num font-semibold text-[var(--text-primary)]">
                            {formatCurrency(p.price)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono-num hidden md:table-cell">
                            {hasCost ? (
                              <div>
                                <div className="text-[var(--text-secondary)]">
                                  {formatCurrency(p.cost ?? 0)}
                                </div>
                                {marginPct !== null && (
                                  <div className="text-[10px] text-[var(--status-ok)]">
                                    {marginPct}% margen
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-[var(--text-muted)]">—</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-mono-num whitespace-nowrap">
                            {p.trackStock ? (
                              <span
                                className={`inline-flex items-center gap-1 font-semibold ${
                                  lowStock ? 'text-[var(--status-danger)]' : 'text-[var(--text-primary)]'
                                }`}
                              >
                                {lowStock && <AlertTriangle className="w-3 h-3" />}
                                {p.stock ?? 0}
                              </span>
                            ) : (
                              <span className="text-[var(--text-muted)]">Libre</span>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            <button
                              type="button"
                              onClick={() => void onUpdateProduct(p, { active: !p.active })}
                              className={`text-xs font-semibold cursor-pointer hover:underline ${
                                p.active ? 'text-[var(--status-ok)]' : 'text-[var(--text-muted)]'
                              }`}
                            >
                              {p.active ? 'Activo' : 'Inactivo'}
                            </button>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditProductForm(p)}
                                title="Editar producto"
                                className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] rounded-lg cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void onDeleteProduct(p.id)}
                                title="Eliminar producto"
                                className="p-1.5 text-[var(--text-muted)] hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] rounded-lg cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: MODIFICADORES */}
      {subTab === 'modificadores' && (
        <div className="space-y-5">
          {groupMsg && (
            <div className="p-3.5 rounded-xl bg-[var(--status-ok-bg)] border border-[var(--status-ok-border)] text-xs text-[var(--status-ok)]">
              {groupMsg}
            </div>
          )}

          {showGroupForm && (
            <form onSubmit={handleSaveGroup} className="bizu-card rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  {editingGroup ? `Editar grupo: ${editingGroup.name}` : 'Nuevo Grupo de Modificadores'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGroupForm(false)}
                  className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Nombre del grupo *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.MODIFIER_GROUP_NAME_MAX}
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    placeholder="Ej. Tipo de Leche"
                    className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Tipo de selección
                  </label>
                  <select
                    value={groupSelType}
                    onChange={(e) => setGroupSelType(e.target.value as ModifierSelectionType)}
                    className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
                  >
                    <option value="single">Una sola opción (ej. Tamaño o Leche)</option>
                    <option value="multiple">Múltiples opciones (ej. Extras)</option>
                  </select>
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={groupRequired}
                      onChange={(e) => setGroupRequired(e.target.checked)}
                    />
                    Selección obligatoria al agregar
                  </label>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    Opciones y costo adicional (+$)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setGroupOptions((prev) => [
                        ...prev,
                        { id: `opt_${Date.now()}_${prev.length}`, name: '', price: '0' },
                      ])
                    }
                    className="text-xs font-semibold text-[var(--accent-primary)] hover:underline cursor-pointer"
                  >
                    + Agregar opción
                  </button>
                </div>

                <div className="space-y-2">
                  {groupOptions.map((opt, idx) => (
                    <div key={opt.id} className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={48}
                        value={opt.name}
                        onChange={(e) =>
                          setGroupOptions((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row)),
                          )
                        }
                        placeholder={`Opción ${idx + 1} (ej. Leche de Almendra)`}
                        className="bizu-input flex-1 px-3 py-2 text-xs rounded-lg"
                      />
                      <div className="relative w-28">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-[var(--text-muted)]">
                          +$
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          value={opt.price}
                          onChange={(e) =>
                            setGroupOptions((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, price: e.target.value } : row)),
                            )
                          }
                          className="bizu-input w-full pl-7 pr-2.5 py-2 text-xs font-mono-num rounded-lg"
                        />
                      </div>
                      {groupOptions.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setGroupOptions((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="p-2 text-[var(--text-muted)] hover:text-[var(--status-danger)] cursor-pointer"
                          aria-label="Quitar opción"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {groupErr && <p className="text-xs text-[var(--status-danger)]">{groupErr}</p>}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setShowGroupForm(false)}
                  className="bizu-btn-secondary px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingGroup}
                  className="bizu-btn-primary px-5 py-2 text-xs font-bold rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {savingGroup ? 'Guardando...' : 'Guardar Grupo'}
                </button>
              </div>
            </form>
          )}

          {modifierGroups.length === 0 ? (
            <div className="bizu-card rounded-2xl py-12 px-6 text-center space-y-3">
              <Layers className="w-7 h-7 text-[var(--accent-primary)] mx-auto opacity-80" />
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Sin grupos de modificadores todavía
              </p>
              <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                Crea grupos reutilizables como Tamaño, Tipo de Leche o Extras y asígnalos a tus bebidas en el catálogo.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={seedingMods}
                  onClick={() => void handleSeedStarters()}
                  className="bizu-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Cargar modificadores de cafetería
                </button>
                <button
                  type="button"
                  onClick={openNewGroupForm}
                  className="bizu-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Crear personalizado
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {modifierGroups.map((g) => {
                const opts = parseModifierOptions(g.optionsJson);
                return (
                  <div key={g.id} className="bizu-card rounded-2xl p-5 flex flex-col justify-between gap-4">
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h4 className="font-display text-sm font-bold text-[var(--text-primary)]">
                            {g.name}
                          </h4>
                          <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                            {g.selectionType === 'single' ? 'Selección única' : 'Selección múltiple'} ·{' '}
                            {g.required ? 'Obligatorio' : 'Opcional'}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditGroupForm(g)}
                            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg cursor-pointer"
                            title="Editar grupo"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteModifierGroup(g.id)}
                            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--status-danger)] rounded-lg cursor-pointer"
                            title="Eliminar grupo"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
                        {opts.map((opt) => (
                          <div key={opt.id} className="py-2 flex items-center justify-between text-xs">
                            <span className="text-[var(--text-secondary)]">{opt.name}</span>
                            <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                              {opt.priceDelta > 0 ? `+${formatCurrency(opt.priceDelta)}` : 'Sin cargo'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: IMPORTADOR SOFTRESTAURANT */}
      {subTab === 'importar' && (
        <div className="space-y-5">
          <section className="bizu-card rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
              <div>
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Importador de Catálogo Soft Restaurant 9–12 (Excel / CSV / XML)
                </h3>
                <p className="text-xs text-[var(--text-muted)] mt-1 max-w-2xl">
                  Sube tu listado de productos exportado desde Soft Restaurant 9, 10, 11 o 12 (.xlsx, .xls, .csv o .xml). Detectamos automáticamente Clave, Producto, Categoría/Grupo, Precio, Costo, Existencia y Estado sin duplicar.
                </p>
              </div>
              <button
                type="button"
                onClick={downloadSoftRestaurantTemplateExcel}
                className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                Descargar plantilla Excel
              </button>
            </div>

            {importMsg && (
              <div className="p-3.5 rounded-xl bg-[var(--status-ok-bg)] border border-[var(--status-ok-border)] text-xs text-[var(--status-ok)] flex items-center justify-between gap-3">
                <span>{importMsg}</span>
                <button
                  type="button"
                  onClick={() => setSubTab('productos')}
                  className="font-bold underline cursor-pointer shrink-0"
                >
                  Ver catálogo
                </button>
              </div>
            )}

            {importErr && (
              <div className="p-3.5 rounded-xl bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-xs text-[var(--status-danger)]">
                {importErr}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv,.tsv,.txt,.xml"
                onChange={handleSelectFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="bizu-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold rounded-xl cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                {parsedTable ? 'Elegir otro archivo (.xlsx / .csv / .xml)' : 'Seleccionar archivo de Soft Restaurant 9–12'}
              </button>
              {parsedTable && (
                <span className="text-xs text-[var(--text-secondary)]">
                  Archivo: <strong className="text-[var(--text-primary)]">{parsedTable.fileName}</strong> ·{' '}
                  {parsedTable.rows.length} filas detectadas
                </span>
              )}
            </div>

            {parsedTable && (
              <div className="space-y-5 pt-2">
                {/* Column Mapping Controls */}
                <div className="p-4 rounded-xl bizu-subtle space-y-4">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Mapeo de columnas (detectado automáticamente, puedes ajustarlo):
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    <div>
                      <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                        Clave / SKU
                      </label>
                      <select
                        value={mapping.skuCol}
                        onChange={(e) =>
                          setMapping((m) => ({ ...m, skuCol: parseInt(e.target.value, 10) }))
                        }
                        className="bizu-input w-full px-2.5 py-2 text-xs rounded-lg"
                      >
                        <option value={-1}>— Sin clave —</option>
                        {parsedTable.headers.map((h, i) => (
                          <option key={i} value={i}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                        Producto / Descripción *
                      </label>
                      <select
                        value={mapping.nameCol}
                        onChange={(e) =>
                          setMapping((m) => ({ ...m, nameCol: parseInt(e.target.value, 10) }))
                        }
                        className="bizu-input w-full px-2.5 py-2 text-xs rounded-lg"
                      >
                        {parsedTable.headers.map((h, i) => (
                          <option key={i} value={i}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                        Grupo / Categoría
                      </label>
                      <select
                        value={mapping.categoryCol}
                        onChange={(e) =>
                          setMapping((m) => ({ ...m, categoryCol: parseInt(e.target.value, 10) }))
                        }
                        className="bizu-input w-full px-2.5 py-2 text-xs rounded-lg"
                      >
                        <option value={-1}>— Usar "General" —</option>
                        {parsedTable.headers.map((h, i) => (
                          <option key={i} value={i}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                        Precio de venta *
                      </label>
                      <select
                        value={mapping.priceCol}
                        onChange={(e) =>
                          setMapping((m) => ({ ...m, priceCol: parseInt(e.target.value, 10) }))
                        }
                        className="bizu-input w-full px-2.5 py-2 text-xs rounded-lg"
                      >
                        {parsedTable.headers.map((h, i) => (
                          <option key={i} value={i}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                        Activo / Estatus
                      </label>
                      <select
                        value={mapping.activeCol}
                        onChange={(e) =>
                          setMapping((m) => ({ ...m, activeCol: parseInt(e.target.value, 10) }))
                        }
                        className="bizu-input w-full px-2.5 py-2 text-xs rounded-lg"
                      >
                        <option value={-1}>— Todos activos —</option>
                        {parsedTable.headers.map((h, i) => (
                          <option key={i} value={i}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border-subtle)]">
                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      <label className="inline-flex items-center gap-2 text-[var(--text-secondary)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={updateExisting}
                          onChange={(e) => setUpdateExisting(e.target.checked)}
                        />
                        Actualizar productos existentes (por clave o nombre) sin duplicar
                      </label>
                      <select
                        value={importBranchScope}
                        onChange={(e) => setImportBranchScope(e.target.value as 'all' | 'branch')}
                        className="bizu-input px-2.5 py-1.5 text-xs rounded-lg"
                      >
                        <option value="all">Disponible en todas mis sucursales</option>
                        <option value="branch">Solo en {activeBranch.name}</option>
                      </select>
                    </div>

                    <div className="flex items-center gap-3 text-xs font-mono-num">
                      <span className="text-[var(--status-ok)] font-semibold">
                        +{importCounts.created} nuevos
                      </span>
                      <span className="text-[var(--accent-primary)] font-semibold">
                        ↻ {importCounts.updated} actualizar
                      </span>
                      {importCounts.skipped > 0 && (
                        <span className="text-[var(--text-muted)]">
                          {importCounts.skipped} omitidos
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Live Preview Table */}
                <div className="rounded-xl border border-[var(--border-subtle)] overflow-hidden">
                  <div className="max-h-72 overflow-auto">
                    <table className="w-full min-w-[540px] text-left border-collapse text-xs">
                      <thead className="sticky top-0 bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                        <tr>
                          <th className="py-2.5 px-3">Acción</th>
                          <th className="py-2.5 px-3">Clave</th>
                          <th className="py-2.5 px-3">Producto</th>
                          <th className="py-2.5 px-3">Categoría</th>
                          <th className="py-2.5 px-3 text-right">Precio</th>
                          <th className="py-2.5 px-3">Estado</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {importPreview.slice(0, 120).map((row) => (
                          <tr key={row.rowIndex} className={row.status === 'skip' ? 'opacity-55' : ''}>
                            <td className="py-2 px-3 font-semibold whitespace-nowrap">
                              {row.status === 'new' && (
                                <span className="text-[var(--status-ok)]">Nuevo</span>
                              )}
                              {row.status === 'update' && (
                                <span className="text-[var(--accent-primary)]">Actualizar</span>
                              )}
                              {row.status === 'skip' && (
                                <span className="text-[var(--text-muted)]">
                                  Omitir{row.reason ? ` (${row.reason})` : ''}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 font-mono-num text-[var(--text-secondary)]">
                              {row.sku || '—'}
                            </td>
                            <td className="py-2 px-3 font-medium text-[var(--text-primary)]">
                              {row.name}
                            </td>
                            <td className="py-2 px-3 text-[var(--text-secondary)]">{row.category}</td>
                            <td className="py-2 px-3 text-right font-mono-num font-semibold">
                              {formatCurrency(row.price)}
                            </td>
                            <td className="py-2 px-3 text-[var(--text-muted)]">
                              {row.active ? 'Activo' : 'Inactivo'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {importPreview.length > 120 && (
                    <div className="px-4 py-2 bg-[var(--bg-subtle)] text-[11px] text-[var(--text-muted)] border-t border-[var(--border-subtle)]">
                      Mostrando las primeras 120 filas de {importPreview.length}. Todas las filas válidas serán importadas.
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setParsedTable(null)}
                    className="bizu-btn-secondary px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={importing || importCounts.created + importCounts.updated === 0}
                    onClick={() => void handleCommitImport()}
                    className="bizu-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold rounded-xl cursor-pointer disabled:opacity-50"
                  >
                    <Check className="w-4 h-4" />
                    {importing
                      ? 'Importando catálogo...'
                      : `Confirmar e Importar (${importCounts.created + importCounts.updated} productos)`}
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
