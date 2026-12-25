import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  Check,
  ClipboardCheck,
  Download,
  Flame,
  RefreshCw,
  Scale,
  Search,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  parseProductRecipe,
  type InventoryMovementRecord,
  type InventoryMovementType,
  type Product,
} from '../types/bizu';
import { formatCurrency, formatDateShortEs, getTodayIsoDate, roundMoney } from '../utils/calculations';

interface CostingAndWastePanelProps {
  branchName: string;
  products: Product[];
  movements: InventoryMovementRecord[];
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
  onSyncProductCost?: (product: Product, computedCost: number) => Promise<void>;
  onFeedback: (type: 'ok' | 'err', text: string) => void;
}

type CostingSubTab = 'conteo' | 'rentabilidad' | 'mermas';
type WastePeriod = 'hoy' | '7d' | '30d' | 'todo';
type MarginSort = 'foodcost_desc' | 'profit_desc' | 'margin_asc' | 'name_asc';

const WASTE_REASONS = [
  'Caducidad / Vencimiento',
  'Error de preparación / Quemado',
  'Derrame / Caída accidental',
  'Producto dañado en recepción',
  'Cortesía / Degustación interna',
  'Merma por proceso / Limpieza de insumo',
  'Otro motivo',
];

function subtractDaysIso(baseIso: string, days: number): string {
  const parts = baseIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return baseIso;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  d.setDate(d.getDate() - days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function CostingAndWastePanel({
  branchName,
  products,
  movements,
  onRecordMovement,
  onSyncProductCost,
  onFeedback,
}: CostingAndWastePanelProps) {
  const [subTab, setSubTab] = useState<CostingSubTab>('conteo');

  // --- SUBTAB 1: Conteo físico vs Teórico ---
  const [countSearch, setCountSearch] = useState('');
  const [countCategory, setCountCategory] = useState('all');
  const [onlyDiffs, setOnlyDiffs] = useState(false);
  const [physicalDraft, setPhysicalDraft] = useState<Record<string, string>>({});
  const [negativeAsWaste, setNegativeAsWaste] = useState(true);
  const [countNote, setCountNote] = useState('Conteo físico real');
  const [applyingCount, setApplyingCount] = useState(false);

  // --- SUBTAB 2: Costeo y Utilidad Neta por Platillo ---
  const [marginSearch, setMarginSearch] = useState('');
  const [targetFoodCostPct, setTargetFoodCostPct] = useState(32);
  const [wasteFactorPct, setWasteFactorPct] = useState(0);
  const [marginSort, setMarginSort] = useState<MarginSort>('foodcost_desc');
  const [syncingCostId, setSyncingCostId] = useState<string | null>(null);
  const [syncingAllCosts, setSyncingAllCosts] = useState(false);

  // --- SUBTAB 3: Registro y Análisis de Mermas ---
  const [wastePeriod, setWastePeriod] = useState<WastePeriod>('30d');
  const [wasteProductId, setWasteProductId] = useState('');
  const [wasteQty, setWasteQty] = useState('1');
  const [wasteReasonSelect, setWasteReasonSelect] = useState(WASTE_REASONS[0]);
  const [wasteCustomNote, setWasteCustomNote] = useState('');
  const [wasteBusy, setWasteBusy] = useState(false);

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category.trim()) set.add(p.category.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [products]);

  // --- Physical vs Theoretical Audit rows ---
  const trackedProducts = useMemo(() => {
    const tracked = products.filter((p) => p.trackStock);
    return tracked.length > 0 ? tracked : products;
  }, [products]);

  const countRows = useMemo(() => {
    const q = countSearch.trim().toLowerCase();
    return trackedProducts
      .map((p) => {
        const theoretical = roundMoney(p.stock ?? 0);
        const rawInput = physicalDraft[p.id];
        const hasInput = rawInput !== undefined && rawInput.trim() !== '';
        const parsed = hasInput ? Number(rawInput.replace(',', '.')) : NaN;
        const physical = hasInput && Number.isFinite(parsed) && parsed >= 0 ? roundMoney(parsed) : null;
        const diff = physical !== null ? roundMoney(physical - theoretical) : 0;
        const unitCost = roundMoney(Math.max(0, p.cost ?? 0));
        const theoreticalValue = roundMoney(Math.max(0, theoretical) * unitCost);
        const physicalValue =
          physical !== null ? roundMoney(physical * unitCost) : theoreticalValue;
        const diffValue = physical !== null ? roundMoney(diff * unitCost) : 0;
        return {
          product: p,
          theoretical,
          physical,
          hasInput,
          diff,
          unitCost,
          theoreticalValue,
          physicalValue,
          diffValue,
        };
      })
      .filter((r) => {
        if (countCategory !== 'all' && r.product.category !== countCategory) return false;
        if (onlyDiffs && (r.physical === null || Math.abs(r.diff) < 0.001)) return false;
        if (!q) return true;
        return (
          r.product.name.toLowerCase().includes(q) ||
          r.product.sku.toLowerCase().includes(q) ||
          r.product.category.toLowerCase().includes(q)
        );
      });
  }, [trackedProducts, physicalDraft, countCategory, onlyDiffs, countSearch]);

  const countSummary = useMemo(() => {
    let totalTheoreticalValue = 0;
    let totalPhysicalValue = 0;
    let countedItems = 0;
    let shortageValue = 0;
    let overageValue = 0;
    let itemsWithDiff = 0;

    trackedProducts.forEach((p) => {
      const theoretical = roundMoney(p.stock ?? 0);
      const unitCost = roundMoney(Math.max(0, p.cost ?? 0));
      const theoVal = roundMoney(Math.max(0, theoretical) * unitCost);
      totalTheoreticalValue += theoVal;

      const raw = physicalDraft[p.id];
      if (raw !== undefined && raw.trim() !== '') {
        const parsed = Number(raw.replace(',', '.'));
        if (Number.isFinite(parsed) && parsed >= 0) {
          countedItems += 1;
          const phys = roundMoney(parsed);
          const diff = roundMoney(phys - theoretical);
          const diffVal = roundMoney(diff * unitCost);
          totalPhysicalValue += roundMoney(phys * unitCost);
          if (Math.abs(diff) >= 0.001) {
            itemsWithDiff += 1;
            if (diff < 0) shortageValue += Math.abs(diffVal);
            else overageValue += diffVal;
          }
          return;
        }
      }
      totalPhysicalValue += theoVal;
    });

    const netVariance = roundMoney(overageValue - shortageValue);
    const variancePct =
      totalTheoreticalValue > 0 ? roundMoney((netVariance / totalTheoreticalValue) * 100) : 0;

    return {
      totalTheoreticalValue: roundMoney(totalTheoreticalValue),
      totalPhysicalValue: roundMoney(totalPhysicalValue),
      countedItems,
      itemsWithDiff,
      shortageValue: roundMoney(shortageValue),
      overageValue: roundMoney(overageValue),
      netVariance,
      variancePct,
    };
  }, [trackedProducts, physicalDraft]);

  const handleApplyPhysicalCount = async () => {
    const changes = trackedProducts
      .map((p) => {
        const raw = physicalDraft[p.id];
        if (raw === undefined || raw.trim() === '') return null;
        const parsed = Number(raw.replace(',', '.'));
        if (!Number.isFinite(parsed) || parsed < 0) return null;
        const diff = roundMoney(parsed - roundMoney(p.stock ?? 0));
        if (Math.abs(diff) < 0.01) return null;
        return { product: p, diff, physical: roundMoney(parsed) };
      })
      .filter((x): x is { product: Product; diff: number; physical: number } => Boolean(x));

    if (changes.length === 0) {
      onFeedback('err', 'Captura al menos un conteo físico con diferencia respecto al stock teórico.');
      return;
    }

    setApplyingCount(true);
    let applied = 0;
    try {
      const baseNote = countNote.trim() || 'Conteo físico real';
      for (const ch of changes) {
        const movType: InventoryMovementType =
          ch.diff < 0 && negativeAsWaste ? 'merma' : 'ajuste';
        await onRecordMovement({
          product: ch.product,
          type: movType,
          quantityDelta: ch.diff,
          unitCost: roundMoney(Math.max(0, ch.product.cost ?? 0)),
          updateProductCost: false,
          supplierId: '',
          supplierName: '',
          reason: `${baseNote} (teórico ${roundMoney(ch.product.stock ?? 0)} → real ${ch.physical})`.slice(
            0,
            138,
          ),
          registerPurchaseInCash: false,
        });
        applied += 1;
      }
      setPhysicalDraft({});
      onFeedback(
        'ok',
        `Conteo físico aplicado a ${applied} producto(s). Kardex y existencias actualizados.`,
      );
    } catch (err) {
      onFeedback(
        'err',
        err instanceof Error
          ? `Se aplicaron ${applied} cambios antes del error: ${err.message}`
          : 'No se pudo completar el ajuste de inventario.',
      );
    } finally {
      setApplyingCount(false);
    }
  };

  const handleExportCountCsv = () => {
    const csvSafeText = (value: string) => {
      const trimmed = value.replace(/"/g, '""');
      const guarded = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
      return `"${guarded}"`;
    };
    const header = [
      'Producto',
      'Categoria',
      'Unidad',
      'Stock Teorico',
      'Conteo Fisico',
      'Diferencia',
      'Costo Unitario',
      'Impacto ($)',
    ];
    const lines = [header.join(',')];
    countRows.forEach((r) => {
      lines.push(
        [
          csvSafeText(r.product.name),
          csvSafeText(r.product.category),
          csvSafeText(r.product.unitLabel || 'pz'),
          r.theoretical,
          r.physical === null ? '' : r.physical,
          r.physical === null ? '' : r.diff,
          r.unitCost,
          r.physical === null ? '' : r.diffValue,
        ].join(','),
      );
    });
    const blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `auditoria_inventario_${getTodayIsoDate()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // --- Recipe Costing & Net Dish Profitability ---
  const dishCostRows = useMemo(() => {
    const q = marginSearch.trim().toLowerCase();
    const wasteMultiplier = 1 + Math.max(0, wasteFactorPct) / 100;
    const rows = products
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q)
        );
      })
      .map((p) => {
        const recipe = parseProductRecipe(p.recipeJson);
        const hasRecipe = recipe.length > 0;
        const computedRecipeCost = hasRecipe
          ? roundMoney(
              recipe.reduce((sum, ing) => {
                const ingProd = productMap.get(ing.ingredientId);
                const ingUnitCost = Math.max(0, ingProd?.cost ?? 0);
                return sum + ing.qty * ingUnitCost;
              }, 0),
            )
          : 0;
        const catalogCost = roundMoney(Math.max(0, p.cost ?? 0));
        const baseCost = hasRecipe ? computedRecipeCost : catalogCost;
        const effectiveCost = roundMoney(baseCost * wasteMultiplier);
        const price = roundMoney(Math.max(0, p.price ?? 0));
        const netProfit = roundMoney(price - effectiveCost);
        const foodCostPct = price > 0 ? roundMoney((effectiveCost / price) * 100) : 0;
        const marginPct = price > 0 ? roundMoney((netProfit / price) * 100) : 0;
        const suggestedPrice =
          effectiveCost > 0 && targetFoodCostPct > 0
            ? roundMoney(effectiveCost / (targetFoodCostPct / 100))
            : 0;
        const costDesynced = hasRecipe && Math.abs(computedRecipeCost - catalogCost) >= 0.05;
        const status: 'optimo' | 'alerta' | 'critico' =
          price <= 0
            ? 'alerta'
            : foodCostPct > Math.max(targetFoodCostPct + 12, 45) || netProfit <= 0
              ? 'critico'
              : foodCostPct > targetFoodCostPct
                ? 'alerta'
                : 'optimo';

        return {
          product: p,
          hasRecipe,
          ingredientCount: recipe.length,
          computedRecipeCost,
          catalogCost,
          effectiveCost,
          price,
          netProfit,
          foodCostPct,
          marginPct,
          suggestedPrice,
          costDesynced,
          status,
        };
      });

    rows.sort((a, b) => {
      if (marginSort === 'foodcost_desc') return b.foodCostPct - a.foodCostPct;
      if (marginSort === 'profit_desc') return b.netProfit - a.netProfit;
      if (marginSort === 'margin_asc') return a.marginPct - b.marginPct;
      return a.product.name.localeCompare(b.product.name, 'es');
    });

    return rows;
  }, [products, productMap, marginSearch, wasteFactorPct, targetFoodCostPct, marginSort]);

  const dishProfitSummary = useMemo(() => {
    const priced = dishCostRows.filter((r) => r.price > 0);
    const avgFoodCost =
      priced.length > 0
        ? roundMoney(priced.reduce((s, r) => s + r.foodCostPct, 0) / priced.length)
        : 0;
    const avgMargin =
      priced.length > 0
        ? roundMoney(priced.reduce((s, r) => s + r.marginPct, 0) / priced.length)
        : 0;
    const criticalCount = dishCostRows.filter((r) => r.status === 'critico').length;
    const desyncedCount = dishCostRows.filter((r) => r.costDesynced).length;
    const withRecipeCount = dishCostRows.filter((r) => r.hasRecipe).length;
    return { avgFoodCost, avgMargin, criticalCount, desyncedCount, withRecipeCount };
  }, [dishCostRows]);

  const handleSyncSingleRecipeCost = async (product: Product, computedCost: number) => {
    if (!onSyncProductCost) return;
    setSyncingCostId(product.id);
    try {
      await onSyncProductCost(product, computedCost);
      onFeedback(
        'ok',
        `Costo de "${product.name}" actualizado en catálogo a ${formatCurrency(computedCost)}.`,
      );
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'No se pudo actualizar el costo.');
    } finally {
      setSyncingCostId(null);
    }
  };

  const handleSyncAllDesyncedCosts = async () => {
    if (!onSyncProductCost) return;
    const targets = dishCostRows.filter((r) => r.costDesynced);
    if (targets.length === 0) return;
    setSyncingAllCosts(true);
    let synced = 0;
    try {
      for (const r of targets) {
        await onSyncProductCost(r.product, r.computedRecipeCost);
        synced += 1;
      }
      onFeedback(
        'ok',
        `Se sincronizó el costo real de receta en ${synced} producto(s) del catálogo.`,
      );
    } catch (err) {
      onFeedback(
        'err',
        err instanceof Error
          ? `Sincronizados ${synced} antes de error: ${err.message}`
          : 'No se pudieron sincronizar todos los costos.',
      );
    } finally {
      setSyncingAllCosts(false);
    }
  };

  // --- Waste / Shrinkage Analysis ---
  const todayIso = getTodayIsoDate();
  const wasteCutoff = useMemo(() => {
    if (wastePeriod === 'hoy') return todayIso;
    if (wastePeriod === '7d') return subtractDaysIso(todayIso, 6);
    if (wastePeriod === '30d') return subtractDaysIso(todayIso, 29);
    return '';
  }, [wastePeriod, todayIso]);

  const periodMovements = useMemo(() => {
    if (!wasteCutoff) return movements;
    return movements.filter((m) => (m.date || '') >= wasteCutoff);
  }, [movements, wasteCutoff]);

  const wasteMovements = useMemo(
    () => periodMovements.filter((m) => m.type === 'merma'),
    [periodMovements],
  );

  const wasteStats = useMemo(() => {
    let totalWasteCost = 0;
    let totalWasteUnits = 0;
    let totalPurchasesCost = 0;
    const byProduct = new Map<string, { name: string; cost: number; units: number; count: number }>();

    periodMovements.forEach((m) => {
      if (m.type === 'compra') {
        totalPurchasesCost += Math.max(0, m.totalCost || 0);
      }
      if (m.type === 'merma') {
        const units = Math.abs(m.quantityDelta || 0);
        const cost = Math.max(0, m.totalCost || roundMoney(units * (m.unitCost || 0)));
        totalWasteCost += cost;
        totalWasteUnits += units;
        const prev = byProduct.get(m.productId) ?? {
          name: m.productName,
          cost: 0,
          units: 0,
          count: 0,
        };
        prev.cost = roundMoney(prev.cost + cost);
        prev.units = roundMoney(prev.units + units);
        prev.count += 1;
        byProduct.set(m.productId, prev);
      }
    });

    const topProducts = Array.from(byProduct.values())
      .sort((a, b) => b.cost - a.cost)
      .slice(0, 6);
    const wasteVsPurchasesPct =
      totalPurchasesCost > 0 ? roundMoney((totalWasteCost / totalPurchasesCost) * 100) : 0;

    return {
      totalWasteCost: roundMoney(totalWasteCost),
      totalWasteUnits: roundMoney(totalWasteUnits),
      totalPurchasesCost: roundMoney(totalPurchasesCost),
      wasteVsPurchasesPct,
      topProducts,
    };
  }, [periodMovements]);

  const selectedWasteProduct = productMap.get(wasteProductId) ?? null;

  const handleQuickWasteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWasteProduct) {
      onFeedback('err', 'Selecciona el producto o insumo con merma.');
      return;
    }
    const qty = Number(wasteQty.replace(',', '.'));
    if (!Number.isFinite(qty) || qty <= 0) {
      onFeedback('err', 'Ingresa una cantidad de merma mayor a cero.');
      return;
    }
    const finalReason = [wasteReasonSelect, wasteCustomNote.trim()].filter(Boolean).join(' · ');
    setWasteBusy(true);
    try {
      await onRecordMovement({
        product: selectedWasteProduct,
        type: 'merma',
        quantityDelta: -roundMoney(qty),
        unitCost: roundMoney(Math.max(0, selectedWasteProduct.cost ?? 0)),
        updateProductCost: false,
        supplierId: '',
        supplierName: '',
        reason: finalReason.slice(0, 138),
        registerPurchaseInCash: false,
      });
      setWasteQty('1');
      setWasteCustomNote('');
      onFeedback(
        'ok',
        `Merma registrada: -${roundMoney(qty)} ${selectedWasteProduct.unitLabel || 'pz'} de ${selectedWasteProduct.name}.`,
      );
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'No se pudo registrar la merma.');
    } finally {
      setWasteBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation bar */}
      <div className="bizu-card p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-base sm:text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Calculator className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
            <span>Costeo Avanzado, Rentabilidad y Control de Mermas</span>
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            {branchName} · Compara inventario teórico vs. conteo físico real, revisa utilidad neta por platillo y controla mermas.
          </p>
        </div>

        <div className="grid grid-cols-3 sm:inline-flex gap-1 p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] shrink-0">
          <button
            type="button"
            onClick={() => setSubTab('conteo')}
            className={`px-3 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 ${
              subTab === 'conteo'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Scale className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Teórico vs Real</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('rentabilidad')}
            className={`px-3 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 ${
              subTab === 'rentabilidad'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Utilidad Platillos</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('mermas')}
            className={`px-3 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 ${
              subTab === 'mermas'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Flame className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Mermas ({wasteMovements.length})</span>
          </button>
        </div>
      </div>

      {/* SUBTAB 1: TEÓRICO VS CONTEO FÍSICO REAL */}
      {subTab === 'conteo' && (
        <div className="space-y-4">
          {/* Unboxed clean KPI summary strip */}
          <div className="bizu-card p-4 grid grid-cols-2 lg:grid-cols-4 gap-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-subtle)]">
            <div className="pt-1 sm:pt-0 sm:pr-3">
              <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                Valor Inventario Teórico
              </div>
              <div className="font-mono-num text-lg sm:text-xl font-bold text-[var(--text-primary)] mt-0.5">
                {formatCurrency(countSummary.totalTheoreticalValue)}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {trackedProducts.length} insumo(s) monitoreados
              </div>
            </div>

            <div className="pt-2 sm:pt-0 sm:px-3">
              <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                Valor Conteo Físico Real
              </div>
              <div className="font-mono-num text-lg sm:text-xl font-bold text-[var(--accent-secondary)] mt-0.5">
                {formatCurrency(countSummary.totalPhysicalValue)}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {countSummary.countedItems} contado(s) manualmente
              </div>
            </div>

            <div className="pt-2 lg:pt-0 sm:px-3">
              <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                Faltantes / Merma Oculta
              </div>
              <div className="font-mono-num text-lg sm:text-xl font-bold text-[var(--status-danger)] mt-0.5">
                -{formatCurrency(countSummary.shortageValue)}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Sobrantes: +{formatCurrency(countSummary.overageValue)}
              </div>
            </div>

            <div className="pt-2 lg:pt-0 sm:pl-3">
              <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                Variación Neta Detectada
              </div>
              <div
                className={`font-mono-num text-lg sm:text-xl font-bold mt-0.5 ${
                  countSummary.netVariance < 0
                    ? 'text-[var(--status-danger)]'
                    : countSummary.netVariance > 0
                      ? 'text-[var(--status-ok)]'
                      : 'text-[var(--text-primary)]'
                }`}
              >
                {countSummary.netVariance >= 0 ? '+' : ''}
                {formatCurrency(countSummary.netVariance)}
              </div>
              <div className="text-[11px] text-[var(--text-muted)] font-mono-num">
                {countSummary.variancePct >= 0 ? '+' : ''}
                {countSummary.variancePct.toFixed(1)}% · {countSummary.itemsWithDiff} con diferencia
              </div>
            </div>
          </div>

          {/* Controls + Action Bar */}
          <div className="bizu-card p-4 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={countSearch}
                  onChange={(e) => setCountSearch(e.target.value)}
                  placeholder="Buscar producto o insumo..."
                  className="bizu-input w-full pl-9 pr-3 py-2 text-xs rounded-lg"
                />
              </div>

              <select
                value={countCategory}
                onChange={(e) => setCountCategory(e.target.value)}
                className="bizu-input px-3 py-2 text-xs rounded-lg cursor-pointer"
              >
                <option value="all">Todas las categorías ({trackedProducts.length})</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={onlyDiffs}
                    onChange={(e) => setOnlyDiffs(e.target.checked)}
                    className="rounded accent-[var(--accent-primary)]"
                  />
                  <span>Solo diferencias</span>
                </label>

                <button
                  type="button"
                  onClick={handleExportCountCsv}
                  className="bizu-btn-secondary px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
                  CSV
                </button>
              </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
              <table className="w-full text-left text-xs min-w-[660px]">
                <thead className="bg-[var(--bg-subtle)] text-[var(--text-muted)] uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Producto / Insumo</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Teórico</th>
                    <th className="py-2.5 px-3 font-semibold text-right w-36">Conteo Real</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Diferencia</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Costo U.</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Impacto ($)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {countRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-[var(--text-muted)]">
                        No hay productos que coincidan con el filtro actual.
                      </td>
                    </tr>
                  ) : (
                    countRows.map((row) => {
                      const hasDiff = row.physical !== null && Math.abs(row.diff) >= 0.001;
                      return (
                        <tr
                          key={row.product.id}
                          className={
                            hasDiff
                              ? row.diff < 0
                                ? 'bg-[var(--status-danger-bg)]/40'
                                : 'bg-[var(--status-ok-bg)]/40'
                              : 'hover:bg-[var(--bg-subtle)]/50'
                          }
                        >
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-[var(--text-primary)]">
                              {row.product.name}
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)]">
                              {row.product.category} · {row.product.unitLabel || 'pz'}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num font-bold text-[var(--text-primary)]">
                            {row.theoretical}
                          </td>
                          <td className="py-2 px-3 text-right">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={physicalDraft[row.product.id] ?? ''}
                              onChange={(e) =>
                                setPhysicalDraft((prev) => ({
                                  ...prev,
                                  [row.product.id]: e.target.value,
                                }))
                              }
                              placeholder={String(row.theoretical)}
                              aria-label={`Conteo físico de ${row.product.name}`}
                              className="bizu-input w-28 px-2.5 py-1.5 text-right font-mono-num text-xs rounded-lg"
                            />
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono-num font-bold ${
                              !hasDiff
                                ? 'text-[var(--text-muted)]'
                                : row.diff < 0
                                  ? 'text-[var(--status-danger)]'
                                  : 'text-[var(--status-ok)]'
                            }`}
                          >
                            {row.physical === null
                              ? '—'
                              : `${row.diff > 0 ? '+' : ''}${row.diff}`}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-[var(--text-secondary)]">
                            {formatCurrency(row.unitCost)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono-num font-bold ${
                              !hasDiff
                                ? 'text-[var(--text-muted)]'
                                : row.diffValue < 0
                                  ? 'text-[var(--status-danger)]'
                                  : 'text-[var(--status-ok)]'
                            }`}
                          >
                            {row.physical === null
                              ? '—'
                              : `${row.diffValue > 0 ? '+' : ''}${formatCurrency(row.diffValue)}`}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Apply Reconciliation Footer */}
            <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1 min-w-0">
                <input
                  type="text"
                  maxLength={70}
                  value={countNote}
                  onChange={(e) => setCountNote(e.target.value)}
                  placeholder="Nota del conteo (ej. Auditoría cierre semanal)"
                  className="bizu-input px-3 py-2 text-xs rounded-lg w-full sm:max-w-xs"
                />
                <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={negativeAsWaste}
                    onChange={(e) => setNegativeAsWaste(e.target.checked)}
                    className="rounded accent-[var(--accent-primary)]"
                  />
                  <span>Registrar faltantes como Merma en Kardex</span>
                </label>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {Object.keys(physicalDraft).length > 0 && (
                  <button
                    type="button"
                    disabled={applyingCount}
                    onClick={() => setPhysicalDraft({})}
                    className="bizu-btn-secondary px-3 py-2 text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Limpiar borrador
                  </button>
                )}
                <button
                  type="button"
                  disabled={applyingCount || countSummary.itemsWithDiff === 0}
                  onClick={() => void handleApplyPhysicalCount()}
                  className="bizu-btn-primary px-4 py-2 text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <ClipboardCheck className="w-4 h-4" />
                  <span>
                    {applyingCount
                      ? 'Aplicando conteo...'
                      : `Aplicar ${countSummary.itemsWithDiff} diferencia(s) al Inventario`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 2: COSTEO Y UTILIDAD NETA POR PLATILLO */}
      {subTab === 'rentabilidad' && (
        <div className="space-y-4">
          <div className="bizu-card p-4 grid grid-cols-2 lg:grid-cols-4 gap-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-subtle)]">
            <div className="pt-1 sm:pt-0 sm:pr-3">
              <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                Food Cost Promedio
              </div>
              <div
                className={`font-mono-num text-lg sm:text-xl font-bold mt-0.5 ${
                  dishProfitSummary.avgFoodCost > targetFoodCostPct
                    ? 'text-[var(--status-warn)]'
                    : 'text-[var(--status-ok)]'
                }`}
              >
                {dishProfitSummary.avgFoodCost.toFixed(1)}%
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Meta objetivo: {targetFoodCostPct}%
              </div>
            </div>

            <div className="pt-2 sm:pt-0 sm:px-3">
              <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                Margen Bruto Promedio
              </div>
              <div className="font-mono-num text-lg sm:text-xl font-bold text-[var(--accent-secondary)] mt-0.5">
                {dishProfitSummary.avgMargin.toFixed(1)}%
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {dishProfitSummary.withRecipeCount} platillo(s) con receta
              </div>
            </div>

            <div className="pt-2 lg:pt-0 sm:px-3">
              <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                Platillos en Alerta Crítica
              </div>
              <div
                className={`font-mono-num text-lg sm:text-xl font-bold mt-0.5 ${
                  dishProfitSummary.criticalCount > 0
                    ? 'text-[var(--status-danger)]'
                    : 'text-[var(--status-ok)]'
                }`}
              >
                {dishProfitSummary.criticalCount}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Superan el límite saludable de costo
              </div>
            </div>

            <div className="pt-2 lg:pt-0 sm:pl-3 flex flex-col justify-between gap-1.5">
              <div>
                <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                  Costos de Receta por Sincronizar
                </div>
                <div className="font-mono-num text-lg font-bold text-[var(--text-primary)]">
                  {dishProfitSummary.desyncedCount}
                </div>
              </div>
              {onSyncProductCost && dishProfitSummary.desyncedCount > 0 && (
                <button
                  type="button"
                  disabled={syncingAllCosts}
                  onClick={() => void handleSyncAllDesyncedCosts()}
                  className="bizu-btn-primary px-2.5 py-1.5 text-[11px] font-bold rounded-lg inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${syncingAllCosts ? 'animate-spin' : ''}`} />
                  Sincronizar todos
                </button>
              )}
            </div>
          </div>

          {/* Costing Parameters + Search */}
          <div className="bizu-card p-4 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={marginSearch}
                  onChange={(e) => setMarginSearch(e.target.value)}
                  placeholder="Buscar platillo o bebida..."
                  className="bizu-input w-full pl-9 pr-3 py-2 text-xs rounded-lg"
                />
              </div>

              <label className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-xs">
                <span className="text-[var(--text-secondary)] whitespace-nowrap">Meta Food Cost %</span>
                <input
                  type="number"
                  min={10}
                  max={80}
                  value={targetFoodCostPct}
                  onChange={(e) =>
                    setTargetFoodCostPct(Math.max(10, Math.min(80, Number(e.target.value) || 32)))
                  }
                  className="bizu-input w-16 px-2 py-1 text-right font-mono-num font-bold text-xs rounded"
                />
              </label>

              <label className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-xs">
                <span className="text-[var(--text-secondary)] whitespace-nowrap">Colchón merma %</span>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={wasteFactorPct}
                  onChange={(e) =>
                    setWasteFactorPct(Math.max(0, Math.min(30, Number(e.target.value) || 0)))
                  }
                  className="bizu-input w-16 px-2 py-1 text-right font-mono-num font-bold text-xs rounded"
                />
              </label>

              <select
                value={marginSort}
                onChange={(e) => setMarginSort(e.target.value as MarginSort)}
                className="bizu-input px-3 py-2 text-xs rounded-lg cursor-pointer"
              >
                <option value="foodcost_desc">Mayor Food Cost % (riesgo primero)</option>
                <option value="profit_desc">Mayor Utilidad Neta ($)</option>
                <option value="margin_asc">Menor Margen %</option>
                <option value="name_asc">Orden Alfabético</option>
              </select>
            </div>

            <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
              <table className="w-full text-left text-xs min-w-[760px]">
                <thead className="bg-[var(--bg-subtle)] text-[var(--text-muted)] uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Platillo / Producto</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Precio Venta</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Costo Real</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Utilidad Neta</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Food Cost</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Margen</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Precio Sugerido</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {dishCostRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-[var(--text-muted)]">
                        Agrega productos o arma recetas en "Recetas e Insumos" para ver el análisis de utilidad.
                      </td>
                    </tr>
                  ) : (
                    dishCostRows.map((row) => (
                      <tr key={row.product.id} className="hover:bg-[var(--bg-subtle)]/50">
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-[var(--text-primary)] flex items-center gap-2">
                            <span>{row.product.name}</span>
                            {row.status === 'critico' && (
                              <AlertTriangle className="w-3.5 h-3.5 text-[var(--status-danger)] shrink-0" />
                            )}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] flex flex-wrap items-center gap-x-2">
                            <span>{row.product.category}</span>
                            <span>·</span>
                            <span>
                              {row.hasRecipe
                                ? `Receta (${row.ingredientCount} insumo${row.ingredientCount === 1 ? '' : 's'})`
                                : 'Costo directo de catálogo'}
                            </span>
                            {row.costDesynced && onSyncProductCost && (
                              <button
                                type="button"
                                disabled={syncingCostId === row.product.id}
                                onClick={() =>
                                  void handleSyncSingleRecipeCost(
                                    row.product,
                                    row.computedRecipeCost,
                                  )
                                }
                                className="text-[var(--accent-primary)] font-bold hover:underline cursor-pointer"
                              >
                                {syncingCostId === row.product.id
                                  ? 'Sincronizando...'
                                  : `Actualizar costo catálogo (${formatCurrency(row.computedRecipeCost)})`}
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num font-bold text-[var(--text-primary)]">
                          {formatCurrency(row.price)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num text-[var(--text-secondary)]">
                          {formatCurrency(row.effectiveCost)}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono-num font-bold ${
                            row.netProfit <= 0
                              ? 'text-[var(--status-danger)]'
                              : 'text-[var(--status-ok)]'
                          }`}
                        >
                          {formatCurrency(row.netProfit)}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono-num font-bold ${
                            row.status === 'critico'
                              ? 'text-[var(--status-danger)]'
                              : row.status === 'alerta'
                                ? 'text-[var(--status-warn)]'
                                : 'text-[var(--status-ok)]'
                          }`}
                        >
                          {row.foodCostPct.toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-[var(--text-primary)]">
                          {row.marginPct.toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num text-[var(--accent-secondary)]">
                          {row.suggestedPrice > 0 ? formatCurrency(row.suggestedPrice) : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 3: CONTROL Y REGISTRO RÁPIDO DE MERMAS */}
      {subTab === 'mermas' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Quick Waste Logger */}
          <form
            onSubmit={(e) => void handleQuickWasteSubmit(e)}
            className="lg:col-span-5 bizu-card p-4 sm:p-5 space-y-3.5"
          >
            <div>
              <h3 className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
                <TrendingDown className="w-4 h-4 text-[var(--status-danger)]" />
                <span>Registrar Merma / Desperdicio</span>
              </h3>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Descuenta automáticamente del inventario y registra el costo perdido en el Kardex.
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="waste-product-select"
                className="block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Producto o Insumo
              </label>
              <select
                id="waste-product-select"
                value={wasteProductId}
                onChange={(e) => setWasteProductId(e.target.value)}
                required
                className="bizu-input w-full px-3 py-2 text-xs rounded-lg cursor-pointer"
              >
                <option value="">Selecciona producto o insumo...</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — Stock: {roundMoney(p.stock ?? 0)} {p.unitLabel || 'pz'} (Costo{' '}
                    {formatCurrency(p.cost ?? 0)})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="waste-qty-input"
                  className="block text-xs font-semibold text-[var(--text-secondary)]"
                >
                  Cantidad ({selectedWasteProduct?.unitLabel || 'unidades'})
                </label>
                <input
                  id="waste-qty-input"
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={wasteQty}
                  onChange={(e) => setWasteQty(e.target.value)}
                  className="bizu-input w-full px-3 py-2 text-xs font-mono-num font-bold rounded-lg"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Costo Estimado de Merma
                </span>
                <div className="px-3 py-2 rounded-lg bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] font-mono-num text-xs font-bold text-[var(--status-danger)]">
                  {formatCurrency(
                    roundMoney(
                      Math.max(0, Number(wasteQty) || 0) *
                        Math.max(0, selectedWasteProduct?.cost ?? 0),
                    ),
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="waste-reason-select"
                className="block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Causa principal
              </label>
              <select
                id="waste-reason-select"
                value={wasteReasonSelect}
                onChange={(e) => setWasteReasonSelect(e.target.value)}
                className="bizu-input w-full px-3 py-2 text-xs rounded-lg cursor-pointer"
              >
                {WASTE_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="waste-note-input"
                className="block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Detalle adicional (opcional)
              </label>
              <input
                id="waste-note-input"
                type="text"
                maxLength={80}
                value={wasteCustomNote}
                onChange={(e) => setWasteCustomNote(e.target.value)}
                placeholder="Ej. Lote abierto el lunes / barra fría..."
                className="bizu-input w-full px-3 py-2 text-xs rounded-lg"
              />
            </div>

            <button
              type="submit"
              disabled={wasteBusy || !wasteProductId}
              className="bizu-btn-primary w-full py-2.5 text-xs font-bold rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              <span>{wasteBusy ? 'Registrando merma...' : 'Guardar Merma y Descontar Stock'}</span>
            </button>
          </form>

          {/* Waste Analytics + History */}
          <div className="lg:col-span-7 space-y-4">
            <div className="bizu-card p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                  Resumen de Mermas
                </h3>
                <div className="inline-flex gap-1 p-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
                  {(
                    [
                      ['hoy', 'Hoy'],
                      ['7d', '7 días'],
                      ['30d', '30 días'],
                      ['todo', 'Todo'],
                    ] as [WastePeriod, string][]
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setWastePeriod(id)}
                      className={`px-2.5 py-1 text-[11px] font-bold rounded-md cursor-pointer ${
                        wastePeriod === id
                          ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-1 border-t border-[var(--border-subtle)]">
                <div>
                  <div className="text-[11px] text-[var(--text-muted)]">Pérdida Total</div>
                  <div className="font-mono-num text-base sm:text-lg font-bold text-[var(--status-danger)]">
                    {formatCurrency(wasteStats.totalWasteCost)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[var(--text-muted)]">Unidades</div>
                  <div className="font-mono-num text-base sm:text-lg font-bold text-[var(--text-primary)]">
                    {wasteStats.totalWasteUnits}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[var(--text-muted)]">Merma vs Compras</div>
                  <div className="font-mono-num text-base sm:text-lg font-bold text-[var(--status-warn)]">
                    {wasteStats.wasteVsPurchasesPct.toFixed(1)}%
                  </div>
                </div>
              </div>

              {wasteStats.topProducts.length > 0 && (
                <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
                  <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                    Principales focos de merma
                  </div>
                  {wasteStats.topProducts.map((tp) => (
                    <div
                      key={tp.name}
                      className="flex items-center justify-between gap-2 text-xs py-1"
                    >
                      <span className="font-medium text-[var(--text-primary)] truncate">
                        {tp.name}{' '}
                        <span className="text-[var(--text-muted)] font-mono-num">
                          ({tp.units} u. · {tp.count} reg.)
                        </span>
                      </span>
                      <span className="font-mono-num font-bold text-[var(--status-danger)] shrink-0">
                        -{formatCurrency(tp.cost)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bizu-card p-4 space-y-2.5">
              <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                Bitácora de Mermas ({wasteMovements.length})
              </h3>
              {wasteMovements.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                  Sin mermas registradas en este periodo.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)] max-h-[340px] overflow-y-auto">
                  {wasteMovements.map((m) => (
                    <div
                      key={m.id}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--text-primary)]">
                          {m.productName}{' '}
                          <span className="font-mono-num text-[var(--status-danger)]">
                            {m.quantityDelta}
                          </span>
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate max-w-md">
                          {formatDateShortEs(m.date)} · {m.time} · {m.operatorName}
                          {m.reason ? ` · ${m.reason}` : ''}
                        </div>
                      </div>
                      <span className="font-mono-num font-bold text-[var(--status-danger)] shrink-0">
                        -{formatCurrency(m.totalCost)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
