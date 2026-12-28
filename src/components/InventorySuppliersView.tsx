import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Building,
  Calculator,
  Check,
  ChefHat,
  ClipboardCheck,
  Edit2,
  History,
  MessageCircle,
  Package,
  Phone,
  Plus,
  ScanBarcode,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import {
  INVENTORY_MOVEMENT_LABELS,
  LIMITS,
  PURCHASE_ORDER_STATUS_LABELS,
  parseProductRecipe,
  parsePurchaseOrderItems,
  type Branch,
  type InventoryMovementRecord,
  type InventoryMovementType,
  type Product,
  type PurchaseOrderItemSnapshot,
  type PurchaseOrderRecord,
  type RecipeIngredientItem,
  type SupplierRecord,
} from '../types/bizu';
import { formatCurrency, formatDateShortEs, getCurrentHHMM, getTodayIsoDate, roundMoney } from '../utils/calculations';
import { buildWhatsAppUrl, formatPurchaseOrderWhatsApp } from '../utils/whatsappShare';
import * as extService from '../services/bizuExtendedService';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { CostingAndWastePanel } from './CostingAndWastePanel';

interface InventorySuppliersViewProps {
  uid?: string;
  businessName?: string;
  operatorName?: string;
  activeBranch: Branch;
  products: Product[];
  suppliers: SupplierRecord[];
  movements: InventoryMovementRecord[];
  purchaseOrders?: PurchaseOrderRecord[];
  hasOpenCut: boolean;
  onRecordMovement: (params: {
    product: Product;
    type: InventoryMovementType;
    quantityDelta: number;
    unitCost: number;
    updateProductCost: boolean;
    supplierId: string;
    supplierName: string;
    reason: string;
    registerPurchaseInCash: boolean;
  }) => Promise<void>;
  onCreateSupplier: (params: {
    branchId: string;
    name: string;
    contactName: string;
    phone: string;
    email: string;
    category: string;
    rfc: string;
    notes: string;
  }) => Promise<void>;
  onUpdateSupplier: (
    supplier: SupplierRecord,
    updates: Partial<{
      name: string;
      contactName: string;
      phone: string;
      email: string;
      category: string;
      rfc: string;
      notes: string;
      active: boolean;
    }>,
  ) => Promise<void>;
  onDeleteSupplier: (supplierId: string) => Promise<void>;
  onSyncProductCost?: (product: Product, computedCost: number) => Promise<void>;
  onBulkRestockTo100?: (targets: Product[]) => Promise<{ updatedCount: number; kardexLogged?: boolean }>;
}

type InvTab = 'movimientos' | 'costeo' | 'recetas' | 'ordenes' | 'kardex' | 'proveedores';

export function InventorySuppliersView({
  uid = '',
  businessName = 'POS & Data',
  operatorName = 'Operador',
  activeBranch,
  products,
  suppliers,
  movements,
  purchaseOrders = [],
  hasOpenCut,
  onRecordMovement,
  onCreateSupplier,
  onUpdateSupplier,
  onDeleteSupplier,
  onSyncProductCost,
  onBulkRestockTo100,
}: InventorySuppliersViewProps) {
  const [tab, setTab] = useState<InvTab>('movimientos');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [confirmRestock100, setConfirmRestock100] = useState(false);
  const [restock100Busy, setRestock100Busy] = useState(false);

  // Recipe / Ingredients state
  const [recipeProductId, setRecipeProductId] = useState('');
  const [recipeDraft, setRecipeDraft] = useState<RecipeIngredientItem[]>([]);
  const [addIngId, setAddIngId] = useState('');
  const [addIngQty, setAddIngQty] = useState('1');
  const [recipeBusy, setRecipeBusy] = useState(false);

  // Purchase Orders state
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poSupplierName, setPoSupplierName] = useState('');
  const [poSupplierPhone, setPoSupplierPhone] = useState('');
  const [poNotes, setPoNotes] = useState('');
  const [poDraftItems, setPoDraftItems] = useState<PurchaseOrderItemSnapshot[]>([]);
  const [poPickProdId, setPoPickProdId] = useState('');
  const [poPickQty, setPoPickQty] = useState('10');
  const [poBusy, setPoBusy] = useState(false);

  // Stock entry / adjustment form
  const [productSearch, setProductSearch] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [movType, setMovType] = useState<InventoryMovementType>('compra');
  const [qtyInput, setQtyInput] = useState('1');
  const [adjustDirection, setAdjustDirection] = useState<'add' | 'sub'>('add');
  const [unitCostInput, setUnitCostInput] = useState('');
  const [updateProductCost, setUpdateProductCost] = useState(true);
  const [supplierId, setSupplierId] = useState('');
  const [reason, setReason] = useState('');
  const [registerPurchaseInCash, setRegisterPurchaseInCash] = useState(false);
  const [movBusy, setMovBusy] = useState(false);

  // Kardex filters
  const [kardexSearch, setKardexSearch] = useState('');
  const [kardexTypeFilter, setKardexTypeFilter] = useState<InventoryMovementType | 'all'>('all');

  // Supplier form
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supEmail, setSupEmail] = useState('');
  const [supCategory, setSupCategory] = useState('');
  const [supRfc, setSupRfc] = useState('');
  const [supNotes, setSupNotes] = useState('');
  const [supBusy, setSupBusy] = useState(false);

  const [editingSupId, setEditingSupId] = useState<string | null>(null);
  const [editSupName, setEditSupName] = useState('');
  const [editSupContact, setEditSupContact] = useState('');
  const [editSupPhone, setEditSupPhone] = useState('');
  const [editSupCategory, setEditSupCategory] = useState('');
  const [confirmDeleteSupId, setConfirmDeleteSupId] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const showFeedback = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => setFeedback(null), 4500);
  };

  const branchProducts = useMemo(
    () =>
      products.filter(
        (p) => p.active && (p.branchId === 'all' || p.branchId === activeBranch.id),
      ),
    [products, activeBranch.id],
  );

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return branchProducts;
    return branchProducts.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode ?? '').toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q),
    );
  }, [branchProducts, productSearch]);

  const selectedProduct = useMemo(
    () => branchProducts.find((p) => p.id === selectedProductId) ?? null,
    [branchProducts, selectedProductId],
  );

  const lowStockProducts = useMemo(
    () =>
      branchProducts.filter((p) => p.trackStock && (p.stock ?? 0) <= (p.minStock ?? 0)),
    [branchProducts],
  );

  const productsBelow100 = useMemo(
    () => branchProducts.filter((p) => (p.stock ?? 0) < 100),
    [branchProducts],
  );

  const handleBulkRestockTo100 = async () => {
    if (!onBulkRestockTo100 || productsBelow100.length === 0) {
      setConfirmRestock100(false);
      return;
    }
    setRestock100Busy(true);
    try {
      const res = await onBulkRestockTo100(productsBelow100);
      setConfirmRestock100(false);
      showFeedback(
        'ok',
        `Inventario actualizado: ${res.updatedCount} producto(s) llevados a 100 unidades.`,
      );
    } catch (err) {
      showFeedback(
        'err',
        err instanceof Error ? err.message : 'No se pudo completar el restock masivo a 100.',
      );
    } finally {
      setRestock100Busy(false);
    }
  };

  const filteredMovements = useMemo(() => {
    const q = kardexSearch.trim().toLowerCase();
    return movements.filter((m) => {
      if (kardexTypeFilter !== 'all' && m.type !== kardexTypeFilter) return false;
      if (!q) return true;
      return (
        m.productName.toLowerCase().includes(q) ||
        m.supplierName.toLowerCase().includes(q) ||
        m.reason.toLowerCase().includes(q) ||
        m.operatorName.toLowerCase().includes(q) ||
        m.date.includes(q)
      );
    });
  }, [movements, kardexSearch, kardexTypeFilter]);

  const handleSelectProduct = (prod: Product) => {
    setSelectedProductId(prod.id);
    setUnitCostInput(prod.cost ? String(prod.cost) : '');
  };

  const handleBarcodeDetected = (code: string) => {
    const clean = code.trim().toLowerCase();
    const match = branchProducts.find(
      (p) =>
        (p.barcode && p.barcode.toLowerCase() === clean) ||
        (p.sku && p.sku.toLowerCase() === clean),
    );
    if (match) {
      handleSelectProduct(match);
      setProductSearch(match.name);
      showFeedback('ok', `Producto encontrado: ${match.name} (Stock actual: ${match.stock ?? 0})`);
    } else {
      setProductSearch(code);
      showFeedback('err', `No se encontró un producto con código "${code}".`);
    }
  };

  const handleSubmitMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) {
      showFeedback('err', 'Selecciona un producto del catálogo.');
      return;
    }
    const rawQty = Math.abs(roundMoney(Number(qtyInput) || 0));
    if (rawQty <= 0) {
      showFeedback('err', 'Ingresa una cantidad mayor a 0.');
      return;
    }
    const signedDelta =
      movType === 'merma'
        ? -rawQty
        : movType === 'ajuste'
          ? adjustDirection === 'sub'
            ? -rawQty
            : rawQty
          : rawQty;

    const unitCost = Math.max(0, roundMoney(Number(unitCostInput) || selectedProduct.cost || 0));
    const sup = suppliers.find((s) => s.id === supplierId);

    setMovBusy(true);
    try {
      await onRecordMovement({
        product: selectedProduct,
        type: movType,
        quantityDelta: signedDelta,
        unitCost,
        updateProductCost: movType === 'compra' && updateProductCost && unitCost > 0,
        supplierId: sup?.id ?? '',
        supplierName: sup?.name ?? '',
        reason: reason.trim() || INVENTORY_MOVEMENT_LABELS[movType],
        registerPurchaseInCash: movType === 'compra' && registerPurchaseInCash && hasOpenCut,
      });
      setQtyInput('1');
      setReason('');
      showFeedback(
        'ok',
        `Kardex actualizado: ${selectedProduct.name} (${signedDelta > 0 ? `+${signedDelta}` : signedDelta}).`,
      );
    } catch (err) {
      showFeedback('err', err instanceof Error ? err.message : 'No se pudo registrar el movimiento.');
    } finally {
      setMovBusy(false);
    }
  };

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supName.trim()) return;
    setSupBusy(true);
    try {
      await onCreateSupplier({
        branchId: activeBranch.id,
        name: supName.trim(),
        contactName: supContact.trim(),
        phone: supPhone.trim(),
        email: supEmail.trim(),
        category: supCategory.trim(),
        rfc: supRfc.trim().toUpperCase(),
        notes: supNotes.trim(),
      });
      setSupName('');
      setSupContact('');
      setSupPhone('');
      setSupEmail('');
      setSupCategory('');
      setSupRfc('');
      setSupNotes('');
      showFeedback('ok', 'Proveedor guardado correctamente.');
    } catch (err) {
      showFeedback('err', err instanceof Error ? err.message : 'No se pudo guardar el proveedor.');
    } finally {
      setSupBusy(false);
    }
  };

  const totalPurchasePreview = roundMoney(
    Math.abs(Number(qtyInput) || 0) * Math.max(0, Number(unitCostInput) || 0),
  );

  // Recipe helpers
  const selectedRecipeProduct = useMemo(
    () => branchProducts.find((p) => p.id === recipeProductId) ?? null,
    [branchProducts, recipeProductId],
  );

  const ingredientOptions = useMemo(
    () => branchProducts.filter((p) => p.id !== recipeProductId),
    [branchProducts, recipeProductId],
  );

  const recipeComputedCost = useMemo(() => {
    let total = 0;
    for (const item of recipeDraft) {
      const p = branchProducts.find((x) => x.id === item.ingredientId);
      if (p) total += (p.cost ?? 0) * item.qty;
    }
    return roundMoney(total);
  }, [recipeDraft, branchProducts]);

  const handleLoadProductRecipe = (prodId: string) => {
    setRecipeProductId(prodId);
    const found = branchProducts.find((p) => p.id === prodId);
    setRecipeDraft(found ? parseProductRecipe(found.recipeJson) : []);
  };

  const handleAddIngredientToRecipe = () => {
    const ing = branchProducts.find((p) => p.id === addIngId);
    const qty = Math.max(0.001, Number(addIngQty) || 0);
    if (!ing || qty <= 0) return;
    setRecipeDraft((prev) => {
      const idx = prev.findIndex((r) => r.ingredientId === ing.id);
      if (idx >= 0) {
        return prev.map((r, i) => (i === idx ? { ...r, qty: roundMoney(r.qty + qty) } : r));
      }
      return [
        ...prev,
        {
          ingredientId: ing.id,
          ingredientName: ing.name,
          qty,
          unit: ing.unitLabel || 'pz',
        },
      ];
    });
    setAddIngId('');
    setAddIngQty('1');
  };

  const handleSaveRecipe = async () => {
    if (!selectedRecipeProduct) return;
    setRecipeBusy(true);
    try {
      await extService.saveProductRecipe(selectedRecipeProduct.id, {
        recipeItems: recipeDraft,
        computedCost: recipeComputedCost > 0 ? recipeComputedCost : undefined,
      });
      showFeedback(
        'ok',
        `Receta de "${selectedRecipeProduct.name}" guardada. Al venderlo en POS se descontarán sus insumos automáticamente.`,
      );
    } catch (err) {
      showFeedback('err', err instanceof Error ? err.message : 'No se pudo guardar la receta.');
    } finally {
      setRecipeBusy(false);
    }
  };

  const handleToggleIngredientFlag = async (prod: Product, nextVal: boolean, unitLabel?: string) => {
    setRecipeBusy(true);
    try {
      await extService.saveProductRecipe(prod.id, {
        isIngredient: nextVal,
        unitLabel: unitLabel ?? prod.unitLabel ?? 'pz',
      });
      showFeedback('ok', `Actualizado "${prod.name}" (${nextVal ? 'Insumo' : 'Producto'}).`);
    } catch (err) {
      showFeedback('err', err instanceof Error ? err.message : 'Error al actualizar insumo.');
    } finally {
      setRecipeBusy(false);
    }
  };

  // Purchase Order helpers
  const nextPoFolio = useMemo(() => {
    let maxN = 0;
    for (const po of purchaseOrders) {
      const m = po.folio.match(/(\d+)$/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (Number.isFinite(n) && n > maxN) maxN = n;
      }
    }
    return `OC-${String(maxN + 1).padStart(3, '0')}`;
  }, [purchaseOrders]);

  const handleAutofillLowStockPo = () => {
    if (lowStockProducts.length === 0) {
      showFeedback('err', 'No hay productos con stock bajo en este momento.');
      return;
    }
    const items: PurchaseOrderItemSnapshot[] = lowStockProducts.map((p) => {
      const minS = Math.max(1, p.minStock ?? 5);
      const curS = Math.max(0, p.stock ?? 0);
      const orderQty = Math.max(1, Math.ceil(minS * 2 - curS));
      const unitCost = Math.max(0, roundMoney(p.cost ?? 0));
      return {
        productId: p.id,
        name: p.name,
        unit: p.unitLabel || 'pz',
        qty: orderQty,
        unitCost,
        lineTotal: roundMoney(orderQty * unitCost),
      };
    });
    setPoDraftItems(items);
    showFeedback('ok', `${items.length} producto(s) con stock bajo cargados en la orden de compra.`);
  };

  const handleAddPoItem = () => {
    const prod = branchProducts.find((p) => p.id === poPickProdId);
    const qty = Math.max(0.01, Number(poPickQty) || 1);
    if (!prod) return;
    const unitCost = Math.max(0, roundMoney(prod.cost ?? 0));
    setPoDraftItems((prev) => {
      const idx = prev.findIndex((i) => i.productId === prod.id);
      if (idx >= 0) {
        return prev.map((it, i) =>
          i === idx
            ? { ...it, qty: roundMoney(it.qty + qty), lineTotal: roundMoney((it.qty + qty) * it.unitCost) }
            : it,
        );
      }
      return [
        ...prev,
        {
          productId: prod.id,
          name: prod.name,
          unit: prod.unitLabel || 'pz',
          qty,
          unitCost,
          lineTotal: roundMoney(qty * unitCost),
        },
      ];
    });
    setPoPickProdId('');
    setPoPickQty('10');
  };

  const handleCreatePo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid) return;
    if (poDraftItems.length === 0) {
      showFeedback('err', 'Agrega al menos un producto a la orden de compra.');
      return;
    }
    const sup = suppliers.find((s) => s.id === poSupplierId);
    const finalSupName = (sup?.name || poSupplierName).trim();
    if (!finalSupName) {
      showFeedback('err', 'Selecciona o escribe el proveedor.');
      return;
    }
    setPoBusy(true);
    try {
      await extService.createPurchaseOrder(uid, {
        branchId: activeBranch.id,
        folio: nextPoFolio,
        date: getTodayIsoDate(),
        supplierId: sup?.id ?? '',
        supplierName: finalSupName,
        supplierPhone: (sup?.phone || poSupplierPhone).trim(),
        items: poDraftItems,
        notes: poNotes.trim(),
      });
      setPoDraftItems([]);
      setPoSupplierId('');
      setPoSupplierName('');
      setPoSupplierPhone('');
      setPoNotes('');
      showFeedback('ok', `Orden de Compra ${nextPoFolio} creada. Ya puedes enviarla por WhatsApp.`);
    } catch (err) {
      showFeedback('err', err instanceof Error ? err.message : 'No se pudo crear la orden de compra.');
    } finally {
      setPoBusy(false);
    }
  };

  const handleReceivePo = async (po: PurchaseOrderRecord) => {
    if (!uid) return;
    setPoBusy(true);
    try {
      const items = parsePurchaseOrderItems(po.itemsJson);
      const count = await extService.receivePurchaseOrderIntoStock(uid, po, items, products, {
        date: getTodayIsoDate(),
        time: getCurrentHHMM(),
        operatorName,
      });
      showFeedback('ok', `Orden ${po.folio} recibida: ${count} producto(s) sumados al inventario y Kardex.`);
    } catch (err) {
      showFeedback('err', err instanceof Error ? err.message : 'No se pudo recibir la orden.');
    } finally {
      setPoBusy(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0">
      <BarcodeScannerModal
        open={scannerOpen}
        title="Escanear Producto para Inventario"
        subtitle="Apunta al código de barras del producto para registrar compra, merma o ajuste."
        onDetected={handleBarcodeDetected}
        onClose={() => setScannerOpen(false)}
      />

      {/* Header + Sub-tabs */}
      <div className="bizu-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="font-display text-lg sm:text-xl font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Package className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
              <span>Inventario, Proveedores y Kardex</span>
            </h1>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Registra compras a proveedores, mermas y ajustes físicos con historial Kardex automático conectado al POS.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {lowStockProducts.length > 0 && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold bg-[var(--status-warn-bg)] text-[var(--status-warn)] border border-[var(--status-warn-border)]">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>{lowStockProducts.length} con stock bajo</span>
              </span>
            )}
            {onBulkRestockTo100 && (
              <button
                type="button"
                disabled={restock100Busy || productsBelow100.length === 0}
                onClick={() => setConfirmRestock100(true)}
                title={
                  productsBelow100.length > 0
                    ? `Llevar ${productsBelow100.length} producto(s) con menos de 100 unidades a stock = 100`
                    : 'Todos los productos activos ya tienen 100 o más unidades en stock'
                }
                className="bizu-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <ArrowUpCircle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {restock100Busy
                    ? 'Restockeando...'
                    : `Restockear todo a 100${productsBelow100.length > 0 ? ` (${productsBelow100.length})` : ''}`}
                </span>
              </button>
            )}
          </div>
        </div>

        {confirmRestock100 && productsBelow100.length > 0 && (
          <div className="rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-primary-soft)]/50 p-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="text-xs text-[var(--text-primary)]">
              <p className="font-bold">
                ¿Restockear todo el inventario a 100 unidades?
              </p>
              <p className="text-[var(--text-secondary)] mt-0.5">
                Se actualizarán <strong>{productsBelow100.length}</strong> producto(s) activo(s) con menos de 100 u. en{' '}
                <strong>{activeBranch.name}</strong> para dejar su existencia en 100. Los productos con 100 o más unidades no se modificarán.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={restock100Busy}
                onClick={handleBulkRestockTo100}
                className="bizu-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{restock100Busy ? 'Aplicando...' : 'Confirmar restock a 100'}</span>
              </button>
              <button
                type="button"
                disabled={restock100Busy}
                onClick={() => setConfirmRestock100(false)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancelar</span>
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => setTab('movimientos')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-md border cursor-pointer ${
              tab === 'movimientos'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-transparent'
                : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
            }`}
          >
            <ArrowUpCircle className="w-3.5 h-3.5" />
            <span>Compras, Mermas y Ajustes</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('costeo')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-md border cursor-pointer ${
              tab === 'costeo'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-transparent'
                : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
            }`}
          >
            <Calculator className="w-3.5 h-3.5" />
            <span>Costeo y Mermas</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('recetas')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-md border cursor-pointer ${
              tab === 'recetas'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-transparent'
                : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
            }`}
          >
            <ChefHat className="w-3.5 h-3.5" />
            <span>Recetas e Insumos</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('ordenes')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-md border cursor-pointer ${
              tab === 'ordenes'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-transparent'
                : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>Órdenes de Compra ({purchaseOrders.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('kardex')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-md border cursor-pointer ${
              tab === 'kardex'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-transparent'
                : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Kardex ({movements.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('proveedores')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-md border cursor-pointer ${
              tab === 'proveedores'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-transparent'
                : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
            }`}
          >
            <Building className="w-3.5 h-3.5" />
            <span>Proveedores ({suppliers.length})</span>
          </button>
        </div>

        {feedback && (
          <div
            className={`px-3 py-2 rounded-md border text-xs font-semibold flex items-center justify-between ${
              feedback.type === 'ok'
                ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok)] border-[var(--status-ok-border)]'
                : 'bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]'
            }`}
          >
            <span>{feedback.text}</span>
            <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* TAB 1: STOCK ENTRIES / ADJUSTMENTS */}
      {tab === 'movimientos' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Form */}
          <form onSubmit={(e) => void handleSubmitMovement(e)} className="lg:col-span-7 bizu-card p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                Registrar movimiento de inventario
              </h2>
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)] border border-[var(--accent-secondary-border)] cursor-pointer"
              >
                <ScanBarcode className="w-3.5 h-3.5" />
                <span>Escanear Código</span>
              </button>
            </div>

            {/* Product search + picker */}
            <div className="space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Filtrar producto por nombre, SKU o código de barras..."
                  className="bizu-input w-full pl-9 pr-3 py-2 text-xs rounded-md"
                />
              </div>
              <select
                value={selectedProductId}
                onChange={(e) => {
                  const found = branchProducts.find((p) => p.id === e.target.value);
                  if (found) handleSelectProduct(found);
                  else setSelectedProductId('');
                }}
                required
                className="bizu-input w-full px-3 py-2 text-xs font-semibold rounded-md"
              >
                <option value="">-- Selecciona un producto ({filteredProducts.length}) --</option>
                {filteredProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} {p.sku ? `[${p.sku}]` : ''} · Stock: {p.stock ?? 0} · Costo: {formatCurrency(p.cost ?? 0)}
                  </option>
                ))}
              </select>
            </div>

            {selectedProduct && (
              <div className="p-2.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-bold text-[var(--text-primary)]">{selectedProduct.name}</span>
                  <span className="text-[var(--text-muted)] ml-2">{selectedProduct.category}</span>
                </div>
                <div className="font-mono-num font-bold text-[var(--accent-secondary)]">
                  Stock actual: {selectedProduct.stock ?? 0} · Mín: {selectedProduct.minStock ?? 0}
                </div>
              </div>
            )}

            {/* Movement Type Selector */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  { id: 'compra', label: 'Compra / Entrada +' },
                  { id: 'merma', label: 'Merma / Daño -' },
                  { id: 'ajuste', label: 'Ajuste Físico' },
                  { id: 'devolucion', label: 'Devolución +' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMovType(opt.id)}
                  className={`px-2.5 py-2 text-xs font-bold rounded-md border cursor-pointer ${
                    movType === opt.id
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-transparent'
                      : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              {movType === 'ajuste' && (
                <select
                  value={adjustDirection}
                  onChange={(e) => setAdjustDirection(e.target.value as 'add' | 'sub')}
                  className="bizu-input sm:col-span-3 px-2.5 py-2 text-xs font-bold rounded-md"
                >
                  <option value="add">Sumar (+)</option>
                  <option value="sub">Restar (-)</option>
                </select>
              )}
              <div className={movType === 'ajuste' ? 'sm:col-span-3' : 'sm:col-span-4'}>
                <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                  Cantidad *
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="any"
                  value={qtyInput}
                  onChange={(e) => setQtyInput(e.target.value)}
                  required
                  className="bizu-input w-full px-3 py-2 text-xs font-mono-num rounded-md"
                />
              </div>
              <div className={movType === 'ajuste' ? 'sm:col-span-3' : 'sm:col-span-4'}>
                <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                  Costo Unitario $
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={unitCostInput}
                  onChange={(e) => setUnitCostInput(e.target.value)}
                  placeholder="0.00"
                  className="bizu-input w-full px-3 py-2 text-xs font-mono-num rounded-md"
                />
              </div>
              <div className={movType === 'ajuste' ? 'sm:col-span-3' : 'sm:col-span-4'}>
                <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                  Proveedor (opc.)
                </label>
                <select
                  value={supplierId}
                  onChange={(e) => setSupplierId(e.target.value)}
                  className="bizu-input w-full px-2.5 py-2 text-xs rounded-md"
                >
                  <option value="">-- Ninguno --</option>
                  {suppliers
                    .filter((s) => s.active)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <input
              type="text"
              value={reason}
              maxLength={LIMITS.CONCEPT_MAX}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Motivo, nota o folio de factura del proveedor..."
              className="bizu-input w-full px-3 py-2 text-xs rounded-md"
            />

            {movType === 'compra' && (
              <div className="space-y-1.5 text-xs text-[var(--text-secondary)]">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={updateProductCost}
                    onChange={(e) => setUpdateProductCost(e.target.checked)}
                    className="accent-[var(--accent-primary)]"
                  />
                  <span>Actualizar el costo unitario del producto en el catálogo</span>
                </label>
                {hasOpenCut && totalPurchasePreview > 0 && (
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={registerPurchaseInCash}
                      onChange={(e) => setRegisterPurchaseInCash(e.target.checked)}
                      className="accent-[var(--accent-primary)]"
                    />
                    <span>
                      Registrar esta compra ({formatCurrency(totalPurchasePreview)}) como gasto en la Caja activa
                    </span>
                  </label>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <div className="text-xs text-[var(--text-muted)]">
                Costo total movimiento:{' '}
                <strong className="font-mono-num text-[var(--text-primary)]">
                  {formatCurrency(totalPurchasePreview)}
                </strong>
              </div>
              <button
                type="submit"
                disabled={movBusy || !selectedProduct}
                className="bizu-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-md cursor-pointer disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                <span>{movBusy ? 'Guardando...' : 'Aplicar al Stock y Kardex'}</span>
              </button>
            </div>
          </form>

          {/* Low Stock Alert Panel */}
          <div className="lg:col-span-5 bizu-card p-4 space-y-3">
            <h2 className="font-display text-sm font-semibold text-[var(--status-warn)] flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4" />
              <span>Alertas de stock bajo ({lowStockProducts.length})</span>
            </h2>
            {lowStockProducts.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                Todos tus productos con control de inventario están por encima del stock mínimo.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)] max-h-[380px] overflow-y-auto">
                {lowStockProducts.map((p) => (
                  <div key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                        {p.name}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Mínimo: {p.minStock ?? 0} · Costo: {formatCurrency(p.cost ?? 0)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono-num text-xs font-bold text-[var(--status-danger)]">
                        {p.stock ?? 0} u.
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          handleSelectProduct(p);
                          setMovType('compra');
                        }}
                        className="px-2 py-1 text-[11px] font-bold rounded bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)] cursor-pointer"
                      >
                        Resurtir
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 1B: RECIPES & INGREDIENTS (BOM) */}
      {tab === 'recetas' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-7 bizu-card p-4 space-y-3.5">
            <div>
              <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                Armar receta por producto (Descuento automático en POS)
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Vincula los insumos que consume cada bebida o platillo (ej. 1 Latte descuenta 0.25 L de Leche y 0.02 kg de Café).
              </p>
            </div>

            <select
              value={recipeProductId}
              onChange={(e) => handleLoadProductRecipe(e.target.value)}
              className="bizu-input w-full px-3 py-2 text-xs font-semibold rounded-md"
            >
              <option value="">-- Elige un producto terminado del menú --</option>
              {branchProducts.map((p) => {
                const count = parseProductRecipe(p.recipeJson).length;
                return (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatCurrency(p.price)}) {count > 0 ? `· ${count} insumo(s)` : ''}
                  </option>
                );
              })}
            </select>

            {selectedRecipeProduct && (
              <div className="space-y-3 pt-1">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <select
                    value={addIngId}
                    onChange={(e) => setAddIngId(e.target.value)}
                    className="bizu-input sm:col-span-7 px-2.5 py-2 text-xs rounded-md"
                  >
                    <option value="">-- Selecciona insumo / ingrediente --</option>
                    {ingredientOptions.map((ing) => (
                      <option key={ing.id} value={ing.id}>
                        {ing.name} ({ing.unitLabel || 'pz'} · Stock: {ing.stock ?? 0} · Costo: {formatCurrency(ing.cost ?? 0)})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="0.001"
                    step="any"
                    value={addIngQty}
                    onChange={(e) => setAddIngQty(e.target.value)}
                    placeholder="Cant."
                    className="bizu-input sm:col-span-3 px-2.5 py-2 text-xs font-mono-num rounded-md"
                  />
                  <button
                    type="button"
                    onClick={handleAddIngredientToRecipe}
                    disabled={!addIngId}
                    className="bizu-btn-secondary sm:col-span-2 inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-bold rounded-md cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Añadir
                  </button>
                </div>

                {recipeDraft.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-4 text-center bg-[var(--bg-subtle)] rounded-lg">
                    Este producto aún no tiene insumos en su receta.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)] overflow-hidden">
                    {recipeDraft.map((item) => {
                      const ingProd = branchProducts.find((p) => p.id === item.ingredientId);
                      const lineCost = roundMoney((ingProd?.cost ?? 0) * item.qty);
                      return (
                        <div
                          key={item.ingredientId}
                          className="px-3 py-2 flex items-center justify-between gap-2 bg-[var(--bg-subtle)]/60 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-[var(--text-primary)]">
                              {item.ingredientName}
                            </span>
                            <span className="ml-2 font-mono-num text-[var(--accent-secondary)]">
                              {item.qty} {item.unit}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono-num text-[var(--text-muted)]">
                              {formatCurrency(lineCost)}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setRecipeDraft((prev) =>
                                  prev.filter((r) => r.ingredientId !== item.ingredientId),
                                )
                              }
                              className="p-1 text-[var(--status-danger)] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                  <div className="text-xs text-[var(--text-muted)]">
                    Costo estimado por unidad:{' '}
                    <strong className="font-mono-num text-[var(--text-primary)]">
                      {formatCurrency(recipeComputedCost)}
                    </strong>{' '}
                    · Margen:{' '}
                    <strong className="font-mono-num text-[var(--status-ok)]">
                      {formatCurrency(Math.max(0, selectedRecipeProduct.price - recipeComputedCost))}
                    </strong>
                  </div>
                  <button
                    type="button"
                    disabled={recipeBusy}
                    onClick={() => void handleSaveRecipe()}
                    className="bizu-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-md cursor-pointer disabled:opacity-50"
                  >
                    <Check className="w-4 h-4" />
                    <span>{recipeBusy ? 'Guardando...' : 'Guardar Receta'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 bizu-card p-4 space-y-3">
            <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
              Unidades e insumos del catálogo
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Marca materias primas (Leche, Café, Vasos, Carne) y define su unidad (kg, L, g, pz) para descontarlas con precisión.
            </p>
            <div className="divide-y divide-[var(--border-subtle)] max-h-[380px] overflow-y-auto bizu-perf-list">
              {branchProducts.map((p) => (
                <div key={p.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-[var(--text-primary)] truncate">{p.name}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Stock: {p.stock ?? 0} {p.unitLabel || 'pz'} · Costo: {formatCurrency(p.cost ?? 0)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <select
                      value={p.unitLabel || 'pz'}
                      onChange={(e) => void handleToggleIngredientFlag(p, Boolean(p.isIngredient), e.target.value)}
                      className="bizu-input px-1.5 py-1 text-[11px] rounded"
                      aria-label={`Unidad de ${p.name}`}
                    >
                      <option value="pz">pz</option>
                      <option value="kg">kg</option>
                      <option value="g">g</option>
                      <option value="L">L</option>
                      <option value="ml">ml</option>
                      <option value="caja">caja</option>
                    </select>
                    <button
                      type="button"
                      disabled={recipeBusy}
                      onClick={() => void handleToggleIngredientFlag(p, !p.isIngredient)}
                      className={`px-2 py-1 text-[11px] font-bold rounded border cursor-pointer ${
                        p.isIngredient
                          ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] border-[var(--accent-primary)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-muted)] border-[var(--border-subtle)]'
                      }`}
                    >
                      {p.isIngredient ? 'Insumo' : 'Producto'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 1C: PURCHASE ORDERS TO SUPPLIERS */}
      {tab === 'ordenes' && (
        <div className="space-y-4">
          <form onSubmit={(e) => void handleCreatePo(e)} className="bizu-card p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                  Nueva orden de compra ({nextPoFolio})
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Genera tu pedido en 1 clic desde stock bajo, envíalo por WhatsApp al proveedor y recíbelo en inventario al llegar.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAutofillLowStockPo}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md bg-[var(--status-warn-bg)] text-[var(--status-warn)] border border-[var(--status-warn-border)] cursor-pointer"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Cargar Stock Bajo ({lowStockProducts.length})</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <select
                value={poSupplierId}
                onChange={(e) => {
                  const id = e.target.value;
                  setPoSupplierId(id);
                  const found = suppliers.find((s) => s.id === id);
                  if (found) {
                    setPoSupplierName(found.name);
                    setPoSupplierPhone(found.phone);
                  }
                }}
                className="bizu-input sm:col-span-4 px-2.5 py-2 text-xs rounded-md"
              >
                <option value="">-- Elegir proveedor guardado --</option>
                {suppliers
                  .filter((s) => s.active)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} {s.phone ? `(${s.phone})` : ''}
                    </option>
                  ))}
              </select>
              <input
                type="text"
                value={poSupplierName}
                onChange={(e) => setPoSupplierName(e.target.value)}
                placeholder="O escribe el proveedor *"
                className="bizu-input sm:col-span-4 px-3 py-2 text-xs rounded-md"
              />
              <input
                type="text"
                value={poSupplierPhone}
                onChange={(e) => setPoSupplierPhone(e.target.value)}
                placeholder="WhatsApp del proveedor"
                className="bizu-input sm:col-span-4 px-3 py-2 text-xs rounded-md"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <select
                value={poPickProdId}
                onChange={(e) => setPoPickProdId(e.target.value)}
                className="bizu-input sm:col-span-7 px-2.5 py-2 text-xs rounded-md"
              >
                <option value="">-- Agregar producto o insumo a la orden --</option>
                {branchProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (Stock: {p.stock ?? 0} {p.unitLabel || 'pz'} · Costo: {formatCurrency(p.cost ?? 0)})
                  </option>
                ))}
              </select>
              <input
                type="number"
                min="0.01"
                step="any"
                value={poPickQty}
                onChange={(e) => setPoPickQty(e.target.value)}
                placeholder="Cantidad"
                className="bizu-input sm:col-span-3 px-2.5 py-2 text-xs font-mono-num rounded-md"
              />
              <button
                type="button"
                onClick={handleAddPoItem}
                disabled={!poPickProdId}
                className="bizu-btn-secondary sm:col-span-2 inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-bold rounded-md cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Agregar
              </button>
            </div>

            {poDraftItems.length > 0 && (
              <div className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)] overflow-hidden">
                {poDraftItems.map((it) => (
                  <div
                    key={it.productId}
                    className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-subtle)]/60 text-xs"
                  >
                    <span className="font-semibold text-[var(--text-primary)]">{it.name}</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="0.01"
                        step="any"
                        value={it.qty}
                        onChange={(e) => {
                          const q = Math.max(0.01, Number(e.target.value) || 0);
                          setPoDraftItems((prev) =>
                            prev.map((x) =>
                              x.productId === it.productId
                                ? { ...x, qty: q, lineTotal: roundMoney(q * x.unitCost) }
                                : x,
                            ),
                          );
                        }}
                        className="bizu-input w-16 px-2 py-1 text-xs font-mono-num text-right rounded"
                      />
                      <span className="text-[var(--text-muted)]">{it.unit}</span>
                      <span className="font-mono-num font-bold text-[var(--accent-secondary)]">
                        {formatCurrency(it.lineTotal)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPoDraftItems((prev) => prev.filter((x) => x.productId !== it.productId))
                        }
                        className="p-1 text-[var(--status-danger)] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <input
                type="text"
                value={poNotes}
                onChange={(e) => setPoNotes(e.target.value)}
                placeholder="Notas de entrega u horario..."
                className="bizu-input flex-1 min-w-[200px] px-3 py-2 text-xs rounded-md"
              />
              <button
                type="submit"
                disabled={poBusy || poDraftItems.length === 0}
                className="bizu-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-md cursor-pointer disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                <span>{poBusy ? 'Creando...' : `Guardar Orden (${formatCurrency(poDraftItems.reduce((s, i) => s + i.lineTotal, 0))})`}</span>
              </button>
            </div>
          </form>

          <div className="bizu-card divide-y divide-[var(--border-subtle)]">
            {purchaseOrders.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--text-muted)]">
                Aún no tienes órdenes de compra generadas.
              </div>
            ) : (
              purchaseOrders.map((po) => {
                const items = parsePurchaseOrderItems(po.itemsJson);
                const waText = formatPurchaseOrderWhatsApp(businessName, activeBranch.name, po, items);
                const waHref = buildWhatsAppUrl(po.supplierPhone, waText);
                const isReceived = po.status === 'recibida';
                return (
                  <div
                    key={po.id}
                    className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-num text-sm font-bold text-[var(--accent-secondary)]">
                          {po.folio}
                        </span>
                        <span className="font-bold text-sm text-[var(--text-primary)]">
                          {po.supplierName}
                        </span>
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded border ${
                            isReceived
                              ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok)] border-[var(--status-ok-border)]'
                              : 'bg-[var(--status-warn-bg)] text-[var(--status-warn)] border-[var(--status-warn-border)]'
                          }`}
                        >
                          {PURCHASE_ORDER_STATUS_LABELS[po.status]}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {items.map((i) => `${i.qty} ${i.unit} ${i.name}`).join(', ')}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Fecha: {formatDateShortEs(po.date)}
                        {po.totalCost > 0 ? ` · Total est.: ${formatCurrency(po.totalCost)}` : ''}
                        {po.notes ? ` · ${po.notes}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => {
                          if (po.status === 'borrador') {
                            void extService.updatePurchaseOrderStatus(po.id, 'enviada');
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md bg-[var(--status-ok-bg)] text-[var(--status-ok)] border border-[var(--status-ok-border)] hover:brightness-110"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>Enviar WhatsApp</span>
                      </a>

                      {!isReceived && (
                        <button
                          type="button"
                          disabled={poBusy}
                          onClick={() => void handleReceivePo(po)}
                          className="bizu-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md cursor-pointer disabled:opacity-50"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" />
                          <span>Recibir en Stock</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={async () => {
                          await extService.deletePurchaseOrder(po.id);
                          showFeedback('ok', `Orden ${po.folio} eliminada.`);
                        }}
                        className="p-1.5 text-[var(--text-muted)] hover:text-[var(--status-danger)] cursor-pointer"
                        aria-label={`Eliminar orden ${po.folio}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 2: KARDEX */}
      {tab === 'kardex' && (
        <div className="bizu-card overflow-hidden">
          <div className="p-4 border-b border-[var(--border-subtle)] flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={kardexSearch}
                onChange={(e) => setKardexSearch(e.target.value)}
                placeholder="Buscar por producto, proveedor, motivo u operador..."
                className="bizu-input w-full pl-9 pr-3 py-2 text-xs rounded-md"
              />
            </div>
            <select
              value={kardexTypeFilter}
              onChange={(e) => setKardexTypeFilter(e.target.value as InventoryMovementType | 'all')}
              className="bizu-input px-3 py-2 text-xs rounded-md"
            >
              <option value="all">Todos los movimientos ({movements.length})</option>
              {(Object.keys(INVENTORY_MOVEMENT_LABELS) as InventoryMovementType[]).map((t) => (
                <option key={t} value={t}>
                  {INVENTORY_MOVEMENT_LABELS[t]}
                </option>
              ))}
            </select>
          </div>

          <div className="divide-y divide-[var(--border-subtle)] max-h-[540px] overflow-y-auto">
            {filteredMovements.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--text-muted)]">
                Aún no hay movimientos registrados en el Kardex.
              </div>
            ) : (
              filteredMovements.map((m) => {
                const isPositive = m.quantityDelta >= 0;
                return (
                  <div
                    key={m.id}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 hover:bg-[var(--bg-hover)]"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {isPositive ? (
                          <ArrowUpCircle className="w-3.5 h-3.5 text-[var(--status-ok)] shrink-0" />
                        ) : (
                          <ArrowDownCircle className="w-3.5 h-3.5 text-[var(--status-danger)] shrink-0" />
                        )}
                        <span className="text-xs font-bold text-[var(--text-primary)]">
                          {m.productName}
                        </span>
                        <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--accent-secondary)]">
                          {INVENTORY_MOVEMENT_LABELS[m.type]}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {m.reason || 'Sin motivo'}
                        {m.supplierName ? ` · Prov: ${m.supplierName}` : ''} · Por: {m.operatorName}
                      </p>
                    </div>

                    <div className="text-right shrink-0 space-y-0.5">
                      <div className="flex items-center justify-end gap-2 font-mono-num text-xs">
                        <span className="text-[var(--text-muted)]">{m.previousStock}</span>
                        <span
                          className={`font-bold ${
                            isPositive ? 'text-[var(--status-ok)]' : 'text-[var(--status-danger)]'
                          }`}
                        >
                          {isPositive ? `+${m.quantityDelta}` : m.quantityDelta}
                        </span>
                        <span className="font-bold text-[var(--text-primary)]">→ {m.newStock}</span>
                      </div>
                      <div className="text-[10px] font-mono-num text-[var(--text-muted)]">
                        {m.totalCost > 0 ? `${formatCurrency(m.totalCost)} · ` : ''}
                        {formatDateShortEs(m.date)} {m.time}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 3: SUPPLIERS */}
      {tab === 'proveedores' && (
        <div className="space-y-4">
          <form onSubmit={(e) => void handleCreateSupplier(e)} className="bizu-card p-4 space-y-3">
            <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
              Alta de proveedor
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <input
                type="text"
                value={supName}
                maxLength={LIMITS.NAME_MAX}
                onChange={(e) => setSupName(e.target.value)}
                placeholder="Empresa / Nombre del proveedor *"
                required
                className="bizu-input sm:col-span-4 px-3 py-2 text-xs rounded-md"
              />
              <input
                type="text"
                value={supContact}
                maxLength={LIMITS.NAME_MAX}
                onChange={(e) => setSupContact(e.target.value)}
                placeholder="Persona de contacto"
                className="bizu-input sm:col-span-3 px-3 py-2 text-xs rounded-md"
              />
              <input
                type="text"
                value={supPhone}
                maxLength={LIMITS.PHONE_MAX}
                onChange={(e) => setSupPhone(e.target.value)}
                placeholder="Teléfono / WhatsApp"
                className="bizu-input sm:col-span-2 px-3 py-2 text-xs rounded-md"
              />
              <input
                type="text"
                value={supCategory}
                maxLength={LIMITS.CATEGORY_MAX}
                onChange={(e) => setSupCategory(e.target.value)}
                placeholder="Giro / Categoría"
                className="bizu-input sm:col-span-3 px-3 py-2 text-xs rounded-md"
              />
              <input
                type="email"
                value={supEmail}
                maxLength={LIMITS.QUOTE_EMAIL_MAX}
                onChange={(e) => setSupEmail(e.target.value)}
                placeholder="Correo electrónico"
                className="bizu-input sm:col-span-3 px-3 py-2 text-xs rounded-md"
              />
              <input
                type="text"
                value={supRfc}
                maxLength={LIMITS.RFC_MAX}
                onChange={(e) => setSupRfc(e.target.value.toUpperCase())}
                placeholder="RFC (opcional)"
                className="bizu-input sm:col-span-2 px-3 py-2 text-xs font-mono-num rounded-md"
              />
              <input
                type="text"
                value={supNotes}
                maxLength={LIMITS.CUSTOMER_NOTES_MAX}
                onChange={(e) => setSupNotes(e.target.value)}
                placeholder="Días de entrega, cuenta bancaria, notas..."
                className="bizu-input sm:col-span-5 px-3 py-2 text-xs rounded-md"
              />
              <button
                type="submit"
                disabled={supBusy}
                className="bizu-btn-primary sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-bold rounded-md cursor-pointer disabled:opacity-60"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Guardar</span>
              </button>
            </div>
          </form>

          <div className="bizu-card divide-y divide-[var(--border-subtle)]">
            {suppliers.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--text-muted)]">
                Aún no tienes proveedores registrados.
              </div>
            ) : (
              suppliers.map((s) => {
                const isEditing = editingSupId === s.id;
                return (
                  <div
                    key={s.id}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-[var(--bg-hover)]"
                  >
                    {isEditing ? (
                      <div className="flex-1 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                        <input
                          type="text"
                          value={editSupName}
                          onChange={(e) => setEditSupName(e.target.value)}
                          className="bizu-input sm:col-span-3 px-2.5 py-1.5 text-xs rounded-md"
                        />
                        <input
                          type="text"
                          value={editSupContact}
                          onChange={(e) => setEditSupContact(e.target.value)}
                          placeholder="Contacto"
                          className="bizu-input sm:col-span-3 px-2.5 py-1.5 text-xs rounded-md"
                        />
                        <input
                          type="text"
                          value={editSupPhone}
                          onChange={(e) => setEditSupPhone(e.target.value)}
                          placeholder="Teléfono"
                          className="bizu-input sm:col-span-2 px-2.5 py-1.5 text-xs rounded-md"
                        />
                        <input
                          type="text"
                          value={editSupCategory}
                          onChange={(e) => setEditSupCategory(e.target.value)}
                          placeholder="Categoría"
                          className="bizu-input sm:col-span-2 px-2.5 py-1.5 text-xs rounded-md"
                        />
                        <div className="sm:col-span-2 flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={async () => {
                              await onUpdateSupplier(s, {
                                name: editSupName.trim(),
                                contactName: editSupContact.trim(),
                                phone: editSupPhone.trim(),
                                category: editSupCategory.trim(),
                              });
                              setEditingSupId(null);
                              showFeedback('ok', 'Proveedor actualizado.');
                            }}
                            className="p-1.5 text-[var(--status-ok)] cursor-pointer"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingSupId(null)}
                            className="p-1.5 text-[var(--text-muted)] cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-[var(--text-primary)]">
                              {s.name}
                            </span>
                            {s.category && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--accent-secondary)]">
                                {s.category}
                              </span>
                            )}
                            {s.rfc && (
                              <span className="text-[11px] font-mono-num text-[var(--text-muted)]">
                                RFC: {s.rfc}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 text-xs text-[var(--text-muted)]">
                            {s.contactName && <span>Contacto: {s.contactName}</span>}
                            {s.phone && (
                              <span className="inline-flex items-center gap-1">
                                <Phone className="w-3 h-3" />
                                {s.phone}
                              </span>
                            )}
                            {s.notes && <span>{s.notes}</span>}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSupId(s.id);
                              setEditSupName(s.name);
                              setEditSupContact(s.contactName);
                              setEditSupPhone(s.phone);
                              setEditSupCategory(s.category);
                            }}
                            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--accent-primary)] cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          {confirmDeleteSupId === s.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={async () => {
                                  await onDeleteSupplier(s.id);
                                  setConfirmDeleteSupId(null);
                                  showFeedback('ok', 'Proveedor eliminado.');
                                }}
                                className="px-2 py-1 text-[11px] font-bold rounded bg-[var(--status-danger)] text-black cursor-pointer"
                              >
                                Borrar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSupId(null)}
                                className="px-2 py-1 text-[11px] rounded bg-[var(--bg-subtle)] text-[var(--text-muted)] cursor-pointer"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteSupId(s.id)}
                              className="p-1.5 text-[var(--text-muted)] hover:text-[var(--status-danger)] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
      {tab === 'costeo' && (
        <CostingAndWastePanel
          branchName={activeBranch.name}
          products={branchProducts}
          movements={movements}
          onRecordMovement={onRecordMovement}
          onSyncProductCost={onSyncProductCost}
          onFeedback={showFeedback}
        />
      )}
    </div>
  );
}
