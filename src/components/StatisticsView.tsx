import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  BarChart3,
  Clock,
  FileSpreadsheet,
  History,
  RefreshCw,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  fetchCutDatasets,
  mergeLiveCutDataset,
  type CutDataset,
} from '../services/bizuService';
import {
  parsePosOrderMetadata,
  type AuditLogRecord,
  type Branch,
  type BusinessSector,
  type DailyCut,
  type PosAccount,
  type Product,
} from '../types/bizu';
import { AntifraudAuditView } from './AntifraudAuditView';
import { getSectorConfig } from '../utils/appPreferences';
import {
  formatCurrency,
  formatDateShortEs,
  formatSignedCurrency,
  getWeekdayEs,
  roundMoney,
} from '../utils/calculations';
import {
  exportCutDatasetsToExcel,
  getMonthLabelEs,
  getWeekBoundsForDate,
} from '../utils/excelExport';

interface Props {
  uid: string;
  activeBranch: Branch;
  cuts: DailyCut[];
  liveActiveCutDataset?: CutDataset | null;
  products?: Product[];
  posAccounts?: PosAccount[];
  auditLogs?: AuditLogRecord[];
  totalAccountAuditCount?: number;
  canResetAuditLogs?: boolean;
  onResetAuditLogs?: (
    scope: 'branch' | 'all',
  ) => Promise<{ deletedCount: number; cancelled?: boolean }>;
  businessName?: string;
  businessSector?: BusinessSector;
  onGoToOpenCut: () => void;
}

type Granularity = 'dia' | 'semana' | 'mes' | 'anio';
type SortKey = 'date_desc' | 'date_asc' | 'sales_desc' | 'sales_asc' | 'expenses_desc' | 'net_desc';

interface PeriodBucket {
  key: string;
  label: string;
  shortLabel: string;
  datasets: CutDataset[];
  cutCount: number;
  sales: number;
  cashSales: number;
  cardSales: number;
  otherSales: number;
  orderCount: number;
  expenses: number;
  expenseCount: number;
  netFlow: number;
  difference: number;
  countedShifts: number;
  balancedShifts: number;
}

const GRANULARITY_TABS: { id: Granularity; label: string; excelLabel: string }[] = [
  { id: 'dia', label: 'Día', excelLabel: 'Diario' },
  { id: 'semana', label: 'Semana', excelLabel: 'Semanal' },
  { id: 'mes', label: 'Mes', excelLabel: 'Mensual' },
  { id: 'anio', label: 'Año', excelLabel: 'Anual' },
];

const WEEKDAY_ORDER = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

function getBucketMeta(isoDate: string, granularity: Granularity): {
  key: string;
  label: string;
  shortLabel: string;
} {
  if (granularity === 'dia') {
    const dayName = getWeekdayEs(isoDate);
    const shortDate = formatDateShortEs(isoDate);
    return {
      key: isoDate,
      label: `${dayName.charAt(0).toUpperCase() + dayName.slice(1)} · ${shortDate}`,
      shortLabel: shortDate.slice(0, 6),
    };
  }
  if (granularity === 'semana') {
    const wk = getWeekBoundsForDate(isoDate);
    return {
      key: wk.start,
      label: wk.label,
      shortLabel: formatDateShortEs(wk.start).slice(0, 6),
    };
  }
  if (granularity === 'mes') {
    const ym = isoDate.slice(0, 7);
    const label = getMonthLabelEs(ym);
    return {
      key: ym,
      label,
      shortLabel: label.slice(0, 3) + ' ' + ym.slice(2, 4),
    };
  }
  const yr = isoDate.slice(0, 4);
  return {
    key: yr,
    label: `Año ${yr}`,
    shortLabel: yr,
  };
}

function calcPctDelta(current: number, previous: number): number | null {
  if (previous <= 0) return current > 0 ? 100 : null;
  return Math.round(((current - previous) / previous) * 100);
}

export function StatisticsView({
  uid,
  activeBranch,
  cuts,
  liveActiveCutDataset = null,
  products = [],
  posAccounts = [],
  auditLogs = [],
  totalAccountAuditCount,
  canResetAuditLogs = false,
  onResetAuditLogs,
  businessName = 'POS & Data',
  businessSector = 'cafeteria',
  onGoToOpenCut,
}: Props) {
  const sectorCfg = useMemo(() => getSectorConfig(businessSector), [businessSector]);
  const [activeReportTab, setActiveReportTab] = useState<'reportes' | 'antifraude'>('reportes');
  const [datasets, setDatasets] = useState<CutDataset[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [granularity, setGranularity] = useState<Granularity>('dia');
  const [selectedPeriodKey, setSelectedPeriodKey] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortKey>('date_desc');
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const cutIdsSignature = useMemo(
    () => cuts.map((c) => `${c.id}:${c.status}:${c.shift1ActualCash}:${c.shift2ActualCash}`).join('|'),
    [cuts],
  );

  const loadStats = useCallback(async () => {
    if (!uid || cuts.length === 0) {
      setDatasets([]);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const loaded = await fetchCutDatasets(uid, cuts);
      setDatasets(loaded);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudieron cargar las estadísticas históricas.',
      );
    } finally {
      setLoading(false);
    }
  }, [uid, cuts]);

  useEffect(() => {
    void loadStats();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, cutIdsSignature]);

  useEffect(() => {
    setSelectedPeriodKey('all');
    setExportMsg(null);
  }, [granularity]);

  const effectiveDatasets = useMemo(
    () =>
      mergeLiveCutDataset(
        datasets,
        liveActiveCutDataset,
        (ds) => ds.cut.branchId === activeBranch.id,
      ),
    [datasets, liveActiveCutDataset, activeBranch.id],
  );

  const allBuckets = useMemo<PeriodBucket[]>(() => {
    const map = new Map<string, PeriodBucket>();

    for (const ds of effectiveDatasets) {
      const meta = getBucketMeta(ds.cut.date, granularity);
      let b = map.get(meta.key);
      if (!b) {
        b = {
          key: meta.key,
          label: meta.label,
          shortLabel: meta.shortLabel,
          datasets: [],
          cutCount: 0,
          sales: 0,
          cashSales: 0,
          cardSales: 0,
          otherSales: 0,
          orderCount: 0,
          expenses: 0,
          expenseCount: 0,
          netFlow: 0,
          difference: 0,
          countedShifts: 0,
          balancedShifts: 0,
        };
        map.set(meta.key, b);
      }
      const s = ds.summary;
      b.datasets.push(ds);
      b.cutCount += 1;
      b.sales = roundMoney(b.sales + s.totalSales);
      b.cashSales = roundMoney(b.cashSales + s.totalCashSales);
      b.cardSales = roundMoney(b.cardSales + s.totalCardSales);
      b.otherSales = roundMoney(
        b.otherSales + s.totalTransferSales + s.totalCouponSales + s.totalOtherSales,
      );
      b.orderCount += s.totalOrderCount;
      b.expenses = roundMoney(b.expenses + s.totalExpenses);
      b.expenseCount += s.totalExpenseCount;
      b.netFlow = roundMoney(b.sales - b.expenses);
      b.difference = roundMoney(b.difference + s.totalDifference);
      if (s.shift1.counted) {
        b.countedShifts += 1;
        if (Math.abs(s.shift1.difference) < 0.005) b.balancedShifts += 1;
      }
      if (s.shift2.counted) {
        b.countedShifts += 1;
        if (Math.abs(s.shift2.difference) < 0.005) b.balancedShifts += 1;
      }
    }

    return Array.from(map.values()).sort((a, b) => b.key.localeCompare(a.key));
  }, [effectiveDatasets, granularity]);

  const scopedDatasets = useMemo(() => {
    if (selectedPeriodKey === 'all') return effectiveDatasets;
    const found = allBuckets.find((b) => b.key === selectedPeriodKey);
    return found ? found.datasets : effectiveDatasets;
  }, [allBuckets, effectiveDatasets, selectedPeriodKey]);

  // Period-over-period comparison: if specific bucket is selected, compare with previous bucket.
  // If 'all' is selected and we have >= 2 buckets, compare latest bucket vs previous bucket.
  const periodComparison = useMemo(() => {
    if (allBuckets.length < 2) return null;
    const idx =
      selectedPeriodKey === 'all'
        ? 0
        : allBuckets.findIndex((b) => b.key === selectedPeriodKey);
    if (idx < 0 || idx + 1 >= allBuckets.length) return null;
    const curr = allBuckets[idx];
    const prev = allBuckets[idx + 1];
    const currTicket = curr.orderCount > 0 ? curr.sales / curr.orderCount : 0;
    const prevTicket = prev.orderCount > 0 ? prev.sales / prev.orderCount : 0;
    return {
      currLabel: curr.shortLabel,
      prevLabel: prev.shortLabel,
      salesDelta: calcPctDelta(curr.sales, prev.sales),
      netDelta: calcPctDelta(curr.netFlow, prev.netFlow),
      ordersDelta: calcPctDelta(curr.orderCount, prev.orderCount),
      ticketDelta: calcPctDelta(currTicket, prevTicket),
    };
  }, [allBuckets, selectedPeriodKey]);

  const sortedBuckets = useMemo(() => {
    const copy = [...allBuckets];
    copy.sort((a, b) => {
      switch (sortBy) {
        case 'date_asc':
          return a.key.localeCompare(b.key);
        case 'sales_desc':
          return b.sales - a.sales;
        case 'sales_asc':
          return a.sales - b.sales;
        case 'expenses_desc':
          return b.expenses - a.expenses;
        case 'net_desc':
          return b.netFlow - a.netFlow;
        case 'date_desc':
        default:
          return b.key.localeCompare(a.key);
      }
    });
    return copy;
  }, [allBuckets, sortBy]);

  const chartBuckets = useMemo(() => {
    return [...allBuckets].slice(0, 14).reverse();
  }, [allBuckets]);

  const maxChartVal = useMemo(() => {
    let max = 0;
    for (const b of chartBuckets) {
      if (b.sales > max) max = b.sales;
      if (b.expenses > max) max = b.expenses;
    }
    return max > 0 ? max : 1;
  }, [chartBuckets]);

  const productCostLookup = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      if (typeof p.cost === 'number' && p.cost > 0) {
        map.set(p.id, p.cost);
        map.set(p.name.toLowerCase(), p.cost);
      }
    }
    return map;
  }, [products]);

  const insights = useMemo(() => {
    let totalNetSales = 0;
    let totalDiscounts = 0;
    let totalCogs = 0;
    let totalCash = 0;
    let totalCard = 0;
    let totalTransfer = 0;
    let totalCoupon = 0;
    let totalOther = 0;
    let totalOrders = 0;
    let totalExpenses = 0;
    let totalExpenseCount = 0;
    let totalCashEntries = 0;
    let totalCashExits = 0;
    let totalDiff = 0;
    let countedShifts = 0;
    let balancedShifts = 0;
    let s1Sales = 0;
    let s1Orders = 0;
    let s2Sales = 0;
    let s2Orders = 0;

    const expenseCategories = new Map<string, { count: number; total: number }>();
    const weekdayStats = new Map<string, { days: number; total: number }>();
    const hourStats = new Map<string, { orders: number; total: number }>();
    const managerStats = new Map<string, { shifts: number; sales: number; orders: number }>();
    const productStats = new Map<
      string,
      { id: string; name: string; sku: string; category: string; qty: number; revenue: number; cost: number }
    >();
    const productCatStats = new Map<string, { qty: number; revenue: number; cost: number }>();
    const reopenedOrders: { date: string; folio: string; accountName: string; count: number; amount: number }[] = [];

    let posUnitsTotal = 0;
    let posRevenueTotal = 0;
    let posSalesCount = 0;

    for (const ds of scopedDatasets) {
      const s = ds.summary;
      totalNetSales = roundMoney(totalNetSales + s.totalSales);
      totalCash = roundMoney(totalCash + s.totalCashSales);
      totalCard = roundMoney(totalCard + s.totalCardSales);
      totalTransfer = roundMoney(totalTransfer + s.totalTransferSales);
      totalCoupon = roundMoney(totalCoupon + s.totalCouponSales);
      totalOther = roundMoney(totalOther + s.totalOtherSales);
      totalOrders += s.totalOrderCount;
      totalExpenses = roundMoney(totalExpenses + s.totalExpenses);
      totalExpenseCount += s.totalExpenseCount;
      totalCashEntries = roundMoney(totalCashEntries + s.totalCashEntries);
      totalCashExits = roundMoney(totalCashExits + s.totalWithdrawals + s.totalDeposits);
      totalDiff = roundMoney(totalDiff + s.totalDifference);

      s1Sales = roundMoney(s1Sales + s.shift1.totalSales);
      s1Orders += s.shift1.orderCount;
      s2Sales = roundMoney(s2Sales + s.shift2.totalSales);
      s2Orders += s.shift2.orderCount;

      if (s.shift1.totalSales > 0 || s.shift1.orderCount > 0) {
        const m1 = ds.cut.shift1Manager || 'Sin asignar';
        const prev = managerStats.get(m1) ?? { shifts: 0, sales: 0, orders: 0 };
        managerStats.set(m1, {
          shifts: prev.shifts + 1,
          sales: roundMoney(prev.sales + s.shift1.totalSales),
          orders: prev.orders + s.shift1.orderCount,
        });
      }
      if (s.shift2.totalSales > 0 || s.shift2.orderCount > 0) {
        const m2 = ds.cut.shift2Manager || 'Sin asignar';
        const prev = managerStats.get(m2) ?? { shifts: 0, sales: 0, orders: 0 };
        managerStats.set(m2, {
          shifts: prev.shifts + 1,
          sales: roundMoney(prev.sales + s.shift2.totalSales),
          orders: prev.orders + s.shift2.orderCount,
        });
      }

      if (s.shift1.counted) {
        countedShifts += 1;
        if (Math.abs(s.shift1.difference) < 0.005) balancedShifts += 1;
      }
      if (s.shift2.counted) {
        countedShifts += 1;
        if (Math.abs(s.shift2.difference) < 0.005) balancedShifts += 1;
      }

      const wd = getWeekdayEs(ds.cut.date).toLowerCase();
      const prevWd = weekdayStats.get(wd) ?? { days: 0, total: 0 };
      weekdayStats.set(wd, {
        days: prevWd.days + 1,
        total: roundMoney(prevWd.total + s.totalSales),
      });

      for (const ord of ds.orders) {
        const hour = ord.time.slice(0, 2);
        if (/^\d{2}$/.test(hour)) {
          const prevH = hourStats.get(hour) ?? { orders: 0, total: 0 };
          hourStats.set(hour, {
            orders: prevH.orders + 1,
            total: roundMoney(prevH.total + ord.amount),
          });
        }

        if (ord.reopenedCount && ord.reopenedCount > 0) {
          reopenedOrders.push({
            date: ds.cut.date,
            folio: ord.folio,
            accountName: ord.accountName || ord.description,
            count: ord.reopenedCount,
            amount: ord.amount,
          });
        }

        const posMeta = parsePosOrderMetadata(ord.posItemsJson);
        if (posMeta && posMeta.items.length > 0) {
          posSalesCount += 1;
          if (posMeta.discountAmount > 0) {
            totalDiscounts = roundMoney(totalDiscounts + posMeta.discountAmount);
          }
          for (const item of posMeta.items) {
            const pKey = item.productId || item.name.toLowerCase();
            const unitCost =
              typeof item.unitCost === 'number' && item.unitCost > 0
                ? item.unitCost
                : productCostLookup.get(item.productId) ??
                  productCostLookup.get(item.name.toLowerCase()) ??
                  0;
            const lineCost = roundMoney(unitCost * item.qty);
            totalCogs = roundMoney(totalCogs + lineCost);

            const prevP = productStats.get(pKey) ?? {
              id: item.productId,
              name: item.name,
              sku: item.sku || '',
              category: item.category || 'General',
              qty: 0,
              revenue: 0,
              cost: 0,
            };
            productStats.set(pKey, {
              ...prevP,
              qty: prevP.qty + item.qty,
              revenue: roundMoney(prevP.revenue + item.lineTotal),
              cost: roundMoney(prevP.cost + lineCost),
            });

            const catName = item.category || 'General';
            const prevCat = productCatStats.get(catName) ?? { qty: 0, revenue: 0, cost: 0 };
            productCatStats.set(catName, {
              qty: prevCat.qty + item.qty,
              revenue: roundMoney(prevCat.revenue + item.lineTotal),
              cost: roundMoney(prevCat.cost + lineCost),
            });

            posUnitsTotal += item.qty;
            posRevenueTotal = roundMoney(posRevenueTotal + item.lineTotal);
          }
        }
      }

      for (const exp of ds.expenses) {
        const cat = exp.category || 'Otros Gastos';
        const prevC = expenseCategories.get(cat) ?? { count: 0, total: 0 };
        expenseCategories.set(cat, {
          count: prevC.count + 1,
          total: roundMoney(prevC.total + exp.amount),
        });
      }
    }

    const grossSales = roundMoney(totalNetSales + totalDiscounts);
    const grossProfit = roundMoney(totalNetSales - totalCogs);
    const grossMarginPct = totalNetSales > 0 ? Math.round((grossProfit / totalNetSales) * 100) : 0;
    const netFlow = roundMoney(totalNetSales - totalExpenses);
    const expenseRatioPct = totalNetSales > 0 ? Math.round((totalExpenses / totalNetSales) * 100) : 0;
    const avgTicket = totalOrders > 0 ? roundMoney(totalNetSales / totalOrders) : 0;
    const avgPerCut = scopedDatasets.length > 0 ? roundMoney(totalNetSales / scopedDatasets.length) : 0;

    const paymentBreakdown = [
      { label: 'Efectivo', amount: totalCash, color: 'var(--status-ok)' },
      { label: 'Tarjeta', amount: totalCard, color: 'var(--accent-primary)' },
      { label: 'Transferencia', amount: totalTransfer, color: 'var(--accent-secondary)' },
      { label: 'Cupón', amount: totalCoupon, color: 'var(--status-warn)' },
      { label: 'Otros', amount: totalOther, color: 'var(--text-muted)' },
    ].filter((p) => p.amount > 0);

    const topCategories = Array.from(expenseCategories.entries())
      .map(([name, val]) => ({ name, ...val }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);

    const allSoldProducts = Array.from(productStats.values());
    const topProducts = [...allSoldProducts]
      .sort((a, b) => b.revenue - a.revenue || b.qty - a.qty)
      .slice(0, 8);

    // Least sold: active catalog items with 0 sales first, then lowest qty sold
    const branchActiveProducts = products.filter(
      (p) => p.active && (p.branchId === 'all' || p.branchId === activeBranch.id),
    );
    const soldKeys = new Set(allSoldProducts.map((p) => p.id || p.name.toLowerCase()));
    const zeroSaleCatalog = branchActiveProducts
      .filter((p) => !soldKeys.has(p.id) && !soldKeys.has(p.name.toLowerCase()))
      .map((p) => ({
        id: p.id,
        name: p.name,
        category: p.category,
        qty: 0,
        revenue: 0,
      }));
    const leastProducts = [
      ...zeroSaleCatalog,
      ...[...allSoldProducts]
        .sort((a, b) => a.qty - b.qty || a.revenue - b.revenue)
        .map((p) => ({ id: p.id, name: p.name, category: p.category, qty: p.qty, revenue: p.revenue })),
    ].slice(0, 6);

    const productCategoryBreakdown = Array.from(productCatStats.entries())
      .map(([name, val]) => ({ name, ...val }))
      .sort((a, b) => b.revenue - a.revenue);

    const managerRanking = Array.from(managerStats.entries())
      .map(([name, val]) => ({ name, ...val }))
      .sort((a, b) => b.sales - a.sales)
      .slice(0, 6);

    const weekdayRanking = WEEKDAY_ORDER.map((wd) => {
      const entry = weekdayStats.get(wd);
      const avg = entry && entry.days > 0 ? roundMoney(entry.total / entry.days) : 0;
      return {
        label: wd.charAt(0).toUpperCase() + wd.slice(1),
        days: entry?.days ?? 0,
        avg,
      };
    }).filter((w) => w.days > 0);

    const bestWeekday = [...weekdayRanking].sort((a, b) => b.avg - a.avg)[0] ?? null;

    const hourlySeries = Array.from(hourStats.entries())
      .map(([hour, v]) => ({ hour, ...v }))
      .sort((a, b) => a.hour.localeCompare(b.hour));
    const peakHour = [...hourlySeries].sort((a, b) => b.total - a.total)[0] ?? null;

    const reopenedPosAccountsCount = posAccounts.filter(
      (a) => a.branchId === activeBranch.id && a.reopenedCount > 0,
    ).length;

    return {
      grossSales,
      totalDiscounts,
      totalNetSales,
      totalCogs,
      grossProfit,
      grossMarginPct,
      totalOrders,
      totalExpenses,
      totalExpenseCount,
      totalCashEntries,
      totalCashExits,
      netFlow,
      expenseRatioPct,
      avgTicket,
      avgPerCut,
      totalDiff,
      countedShifts,
      balancedShifts,
      s1Sales,
      s1Orders,
      s2Sales,
      s2Orders,
      paymentBreakdown,
      topCategories,
      topProducts,
      leastProducts,
      productCategoryBreakdown,
      managerRanking,
      hourlySeries,
      posUnitsTotal,
      posRevenueTotal,
      posSalesCount,
      bestWeekday,
      peakHour,
      reopenedOrders,
      reopenedPosAccountsCount,
    };
  }, [scopedDatasets, products, activeBranch.id, productCostLookup, posAccounts]);

  async function handleExportCurrentScope() {
    if (scopedDatasets.length === 0) return;
    const activeBucket =
      selectedPeriodKey !== 'all'
        ? allBuckets.find((b) => b.key === selectedPeriodKey)
        : null;
    const granMeta = GRANULARITY_TABS.find((t) => t.id === granularity);
    const periodTitle = activeBucket
      ? `${granMeta?.excelLabel ?? 'Reporte'} · ${activeBucket.label}`
      : `Resumen ${granMeta?.excelLabel ?? ''} (${scopedDatasets.length} jornadas)`;
    const fileSlug = activeBucket
      ? `${granMeta?.excelLabel ?? 'Reporte'}-${activeBucket.key}`
      : `${granMeta?.excelLabel ?? 'Reporte'}-Completo`;

    const fileName = await exportCutDatasetsToExcel({
      datasets: scopedDatasets,
      branchName: activeBranch.name,
      periodTitle,
      fileSlug,
      businessName,
      products,
    });
    setExportMsg(`Archivo Excel descargado: ${fileName}`);
  }

  async function handleExportSingleBucket(bucket: PeriodBucket) {
    const granMeta = GRANULARITY_TABS.find((t) => t.id === granularity);
    const fileName = await exportCutDatasetsToExcel({
      datasets: bucket.datasets,
      branchName: activeBranch.name,
      periodTitle: `${granMeta?.excelLabel ?? 'Corte'} · ${bucket.label}`,
      fileSlug: `${granMeta?.excelLabel ?? 'Corte'}-${bucket.key}`,
      businessName,
      products,
    });
    setExportMsg(`Archivo Excel descargado: ${fileName}`);
  }

  if (cuts.length === 0) {
    return (
      <div className="bizu-card rounded-2xl p-8 sm:p-10 text-center max-w-xl mx-auto space-y-4">
        <div className="w-12 h-12 rounded-xl bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center mx-auto">
          <BarChart3 className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">
            Sin datos suficientes para estadísticas
          </h2>
          <p className="text-xs text-[var(--text-muted)] leading-relaxed">
            En cuanto abras tu primera jornada y registres ventas o compras en{' '}
            <strong className="text-[var(--text-primary)]">{activeBranch.name}</strong>, aquí podrás
            analizar utilidad, márgenes, horarios pico, productos líderes y exportar todo a Excel.
          </p>
        </div>
        <button
          type="button"
          onClick={onGoToOpenCut}
          className="bizu-btn-primary px-5 py-2.5 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer"
        >
          Ir a Entradas y Salidas
        </button>
      </div>
    );
  }

  const activeBucketLabel =
    selectedPeriodKey === 'all'
      ? `Todo el historial (${scopedDatasets.length} ${scopedDatasets.length === 1 ? 'jornada' : 'jornadas'})`
      : allBuckets.find((b) => b.key === selectedPeriodKey)?.label ?? '';

  const hoveredBucket = hoveredKey ? chartBuckets.find((b) => b.key === hoveredKey) : null;
  const maxHourTotal = Math.max(1, ...insights.hourlySeries.map((h) => h.total));

  const renderDeltaBadge = (delta: number | null, prevLabel?: string) => {
    if (delta === null) return null;
    const positive = delta >= 0;
    return (
      <span
        className={`inline-flex items-center gap-0.5 text-[10px] font-mono-num font-bold ${
          positive ? 'text-[var(--status-ok)]' : 'text-[var(--status-danger)]'
        }`}
      >
        {positive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
        {positive ? `+${delta}%` : `${delta}%`}
        {prevLabel ? ` vs ${prevLabel}` : ''}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Encabezado + Selector Reportes vs Auditoría / Antifraude */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <div>
            <p className="text-xs text-[var(--text-muted)] truncate">
              {businessName} · {activeBranch.name} ·{' '}
              {activeReportTab === 'antifraude' ? 'Bitácora de Auditoría' : activeBucketLabel}
            </p>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)] mt-0.5">
              {activeReportTab === 'antifraude'
                ? 'Auditoría y Control Antifraude'
                : 'Estadísticas y Reportes de Negocio'}
            </h1>
          </div>

          <div className="inline-flex items-center p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => setActiveReportTab('reportes')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                activeReportTab === 'reportes'
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              Reportes y Gráficas
            </button>
            <button
              type="button"
              onClick={() => setActiveReportTab('antifraude')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                activeReportTab === 'antifraude'
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              Auditoría / Antifraude
              {auditLogs.length > 0 && (
                <span className="font-mono-num text-[10px] px-1.5 py-0.5 rounded bg-black/20">
                  {auditLogs.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {activeReportTab === 'reportes' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
              {GRANULARITY_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setGranularity(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    granularity === tab.id
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <select
              aria-label="Filtrar periodo"
              value={selectedPeriodKey}
              onChange={(e) => setSelectedPeriodKey(e.target.value)}
              className="bizu-input px-3 py-2 text-xs font-medium rounded-lg cursor-pointer max-w-[210px]"
            >
              <option value="all">Todos ({allBuckets.length})</option>
              {allBuckets.map((b) => (
                <option key={b.key} value={b.key}>
                  {b.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={loading}
              onClick={() => void loadStats()}
              title="Actualizar estadísticas"
              aria-label="Actualizar estadísticas"
              className="bizu-btn-secondary p-2 rounded-lg cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              disabled={loading || scopedDatasets.length === 0}
              onClick={handleExportCurrentScope}
              className="bizu-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Exportar Excel
            </button>
          </div>
        )}
      </div>

      {activeReportTab === 'antifraude' ? (
        <AntifraudAuditView
          auditLogs={auditLogs}
          branchName={activeBranch.name}
          totalAccountAuditCount={totalAccountAuditCount}
          canResetAuditLogs={canResetAuditLogs}
          onResetAuditLogs={onResetAuditLogs}
        />
      ) : (
        <>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-xs text-[var(--status-danger)]"
        >
          {error}
        </div>
      )}

      {exportMsg && (
        <div className="p-3 rounded-xl bg-[var(--status-ok-bg)] border border-[var(--status-ok-border)] text-xs text-[var(--status-ok)] flex items-center justify-between gap-3">
          <span>{exportMsg}</span>
          <button
            type="button"
            onClick={() => setExportMsg(null)}
            className="hover:underline cursor-pointer shrink-0"
          >
            Cerrar
          </button>
        </div>
      )}

      {loading && datasets.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="bizu-card rounded-xl p-5 h-24 animate-pulse bg-[var(--bg-subtle)]" />
          ))}
        </div>
      ) : (
        <>
          {/* 6 Indicadores Clave de Negocio (sin duplicación) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            <div className="bizu-card rounded-xl p-4 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[var(--text-muted)]">Ventas Netas</span>
                {periodComparison &&
                  renderDeltaBadge(periodComparison.salesDelta, periodComparison.prevLabel)}
              </div>
              <div className="font-mono-num text-2xl font-bold text-[var(--accent-primary)]">
                {formatCurrency(insights.totalNetSales)}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Brutas {formatCurrency(insights.grossSales)} · Descuentos{' '}
                {formatCurrency(insights.totalDiscounts)}
              </div>
            </div>

            <div className="bizu-card rounded-xl p-4 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[var(--text-muted)]">
                  Utilidad Bruta y Margen (COGS)
                </span>
                <span className="text-[11px] font-mono-num font-bold text-[var(--status-ok)]">
                  {insights.grossMarginPct}%
                </span>
              </div>
              <div className="font-mono-num text-2xl font-bold text-[var(--status-ok)]">
                {formatCurrency(insights.grossProfit)}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Costo vendido: {formatCurrency(insights.totalCogs)}
                {insights.totalCogs === 0 ? ' (captura costo en Catálogo)' : ''}
              </div>
            </div>

            <div className="bizu-card rounded-xl p-4 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[var(--text-muted)]">Flujo Neto (Ventas − Gastos)</span>
                {periodComparison &&
                  renderDeltaBadge(periodComparison.netDelta, periodComparison.prevLabel)}
              </div>
              <div
                className={`font-mono-num text-2xl font-bold ${
                  insights.netFlow >= 0 ? 'text-[var(--status-ok)]' : 'text-[var(--status-danger)]'
                }`}
              >
                {formatCurrency(insights.netFlow)}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Gastos {formatCurrency(insights.totalExpenses)} ({insights.expenseRatioPct}% de ventas)
                {(insights.totalCashEntries > 0 || insights.totalCashExits > 0) && (
                  <>
                    {' '}· Mov. caja +{formatCurrency(insights.totalCashEntries)} / -{formatCurrency(insights.totalCashExits)}
                  </>
                )}
              </div>
            </div>

            <div className="bizu-card rounded-xl p-4 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[var(--text-muted)]">Ticket Promedio</span>
                {periodComparison &&
                  renderDeltaBadge(periodComparison.ticketDelta, periodComparison.prevLabel)}
              </div>
              <div className="font-mono-num text-2xl font-bold text-[var(--text-primary)]">
                {formatCurrency(insights.avgTicket)}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {insights.totalOrders} {sectorCfg.ordersLabel.toLowerCase()} · Prom.{' '}
                {formatCurrency(insights.avgPerCut)}/jornada
              </div>
            </div>

            <div className="bizu-card rounded-xl p-4 space-y-1">
              <div className="text-xs text-[var(--text-muted)]">Diferencia acumulada de caja</div>
              <div
                className={`font-mono-num text-2xl font-bold ${
                  Math.abs(insights.totalDiff) < 0.005
                    ? 'text-[var(--status-ok)]'
                    : insights.totalDiff > 0
                      ? 'text-[var(--status-warn)]'
                      : 'text-[var(--status-danger)]'
                }`}
              >
                {insights.countedShifts > 0 ? formatSignedCurrency(insights.totalDiff) : '—'}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {insights.countedShifts > 0
                  ? `${insights.balancedShifts}/${insights.countedShifts} turnos cuadrados exactos`
                  : 'Sin arqueos capturados aún'}
              </div>
            </div>

            <div className="bizu-card rounded-xl p-4 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[var(--text-muted)]">Cuentas Reabiertas / Editadas</span>
                <History className="w-3.5 h-3.5 text-[var(--status-warn)]" />
              </div>
              <div className="font-mono-num text-2xl font-bold text-[var(--text-primary)]">
                {Math.max(insights.reopenedOrders.length, insights.reopenedPosAccountsCount)}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {insights.reopenedOrders.length > 0
                  ? `${insights.reopenedOrders.length} ajuste(s) en periodo seleccionado`
                  : 'Sin cuentas reabiertas en este periodo'}
              </div>
            </div>
          </div>

          {/* Gráfica Comparativa Ventas vs Gastos */}
          <section className="bizu-card rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Tendencia de Ventas vs Gastos por{' '}
                  {GRANULARITY_TABS.find((t) => t.id === granularity)?.label}
                </h2>
                {hoveredBucket && (
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    {hoveredBucket.label} — Ventas {formatCurrency(hoveredBucket.sales)} · Gastos {formatCurrency(hoveredBucket.expenses)} · Neto {formatCurrency(hoveredBucket.netFlow)}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-4 text-xs text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[var(--accent-primary)] inline-block" />
                  Ventas
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[var(--status-danger)] inline-block" />
                  Gastos
                </span>
              </div>
            </div>

            {chartBuckets.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-8 text-center">
                No hay registros numéricos para graficar.
              </p>
            ) : (
              <div className="overflow-x-auto pb-1">
                <div className="min-w-[480px] h-48 flex items-end gap-2 pt-4 px-2 border-b border-[var(--border-subtle)]">
                  {chartBuckets.map((b) => {
                    const salesH = Math.max(4, Math.round((b.sales / maxChartVal) * 148));
                    const expH =
                      b.expenses > 0 ? Math.max(4, Math.round((b.expenses / maxChartVal) * 148)) : 0;
                    const isSelected = selectedPeriodKey === b.key;
                    return (
                      <button
                        key={b.key}
                        type="button"
                        onMouseEnter={() => setHoveredKey(b.key)}
                        onMouseLeave={() => setHoveredKey(null)}
                        onFocus={() => setHoveredKey(b.key)}
                        onBlur={() => setHoveredKey(null)}
                        onClick={() =>
                          setSelectedPeriodKey((prev) => (prev === b.key ? 'all' : b.key))
                        }
                        className={`flex-1 min-w-[34px] flex flex-col items-center justify-end gap-1.5 pb-2 pt-1 rounded-t-lg transition-colors cursor-pointer ${
                          isSelected ? 'bg-[var(--accent-primary-soft)]' : 'hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        <div className="w-full flex items-end justify-center gap-1 h-[152px]">
                          <div
                            style={{ height: `${salesH}px` }}
                            className="w-3.5 sm:w-5 bg-[var(--accent-primary)] rounded-t-[2px]"
                          />
                          {expH > 0 && (
                            <div
                              style={{ height: `${expH}px` }}
                              className="w-2.5 sm:w-3.5 bg-[var(--status-danger)] opacity-85 rounded-t-[2px]"
                            />
                          )}
                        </div>
                        <span
                          className={`text-[10px] font-mono-num truncate max-w-full px-0.5 ${
                            isSelected
                              ? 'text-[var(--accent-primary)] font-bold'
                              : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {b.shortLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Ventas por Hora + Días Pico */}
          <section className="bizu-card rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Curva de Ventas por Hora y Días Pico
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                {insights.bestWeekday && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bizu-subtle">
                    <TrendingUp className="w-3.5 h-3.5 text-[var(--status-ok)]" />
                    Día pico: <strong>{insights.bestWeekday.label}</strong> (
                    {formatCurrency(insights.bestWeekday.avg)}/día)
                  </span>
                )}
                {insights.peakHour && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bizu-subtle">
                    <Clock className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                    Hora pico: <strong className="font-mono-num">{insights.peakHour.hour}:00h</strong> (
                    {formatCurrency(insights.peakHour.total)})
                  </span>
                )}
              </div>
            </div>

            {insights.hourlySeries.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-4 text-center">
                Sin distribución horaria registrada en este periodo.
              </p>
            ) : (
              <div className="overflow-x-auto pb-1">
                <div className="min-w-[420px] h-32 flex items-end gap-1.5 pt-2 px-1 border-b border-[var(--border-subtle)]">
                  {insights.hourlySeries.map((h) => {
                    const barH = Math.max(6, Math.round((h.total / maxHourTotal) * 96));
                    const isPeak = insights.peakHour?.hour === h.hour;
                    return (
                      <div
                        key={h.hour}
                        title={`${h.hour}:00 — ${formatCurrency(h.total)} (${h.orders} cmd.)`}
                        className="flex-1 min-w-[28px] flex flex-col items-center justify-end gap-1"
                      >
                        <span className="text-[9px] font-mono-num text-[var(--text-muted)]">
                          {h.orders}
                        </span>
                        <div
                          style={{ height: `${barH}px` }}
                          className={`w-full max-w-[26px] ${
                            isPeak ? 'bg-[var(--accent-primary)]' : 'bg-[var(--accent-secondary)] opacity-75'
                          }`}
                        />
                        <span className="text-[10px] font-mono-num text-[var(--text-muted)] pb-1">
                          {h.hour}h
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Dos Columnas: Métodos de Pago + Turnos/Encargados | Gastos + Cuentas Reabiertas */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-6 space-y-6">
              <section className="bizu-card rounded-2xl p-5 sm:p-6 space-y-4">
                <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                  Desglose por método de pago
                </h3>
                {insights.paymentBreakdown.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">Sin ventas registradas.</p>
                ) : (
                  <div className="space-y-3">
                    {insights.paymentBreakdown.map((pm) => {
                      const pct =
                        insights.totalNetSales > 0
                          ? Math.round((pm.amount / insights.totalNetSales) * 100)
                          : 0;
                      return (
                        <div key={pm.label} className="space-y-1">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="font-medium text-[var(--text-primary)]">{pm.label}</span>
                            <span className="font-mono-num text-[var(--text-secondary)]">
                              <strong className="text-[var(--text-primary)]">
                                {formatCurrency(pm.amount)}
                              </strong>{' '}
                              ({pct}%)
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${pct}%`, backgroundColor: pm.color }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="bizu-card rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-[var(--accent-primary)]" />
                  <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                    Desempeño por turno y encargado
                  </h3>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl bizu-subtle space-y-0.5">
                    <div className="text-xs text-[var(--text-muted)]">Turno 1 · Matutino</div>
                    <div className="font-mono-num text-base font-bold text-[var(--text-primary)]">
                      {formatCurrency(insights.s1Sales)}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {insights.totalNetSales > 0
                        ? `${Math.round((insights.s1Sales / insights.totalNetSales) * 100)}%`
                        : '0%'}{' '}
                      · {insights.s1Orders} cmd.
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bizu-subtle space-y-0.5">
                    <div className="text-xs text-[var(--text-muted)]">Turno 2 · Vespertino</div>
                    <div className="font-mono-num text-base font-bold text-[var(--text-primary)]">
                      {formatCurrency(insights.s2Sales)}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {insights.totalNetSales > 0
                        ? `${Math.round((insights.s2Sales / insights.totalNetSales) * 100)}%`
                        : '0%'}{' '}
                      · {insights.s2Orders} cmd.
                    </div>
                  </div>
                </div>

                {insights.managerRanking.length > 0 && (
                  <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
                    <div className="text-xs font-semibold text-[var(--text-muted)]">
                      Ranking por encargado
                    </div>
                    {insights.managerRanking.map((m) => (
                      <div key={m.name} className="flex items-center justify-between text-xs gap-2">
                        <span className="text-[var(--text-primary)] font-medium truncate">
                          {m.name}{' '}
                          <span className="text-[var(--text-muted)] font-normal">
                            ({m.shifts} t. · {m.orders} cmd.)
                          </span>
                        </span>
                        <span className="font-mono-num font-bold text-[var(--accent-primary)] shrink-0">
                          {formatCurrency(m.sales)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            <div className="lg:col-span-6 space-y-6">
              <section className="bizu-card rounded-2xl p-5 sm:p-6 space-y-4">
                <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                  Principales categorías de gasto
                </h3>
                {insights.topCategories.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">Sin gastos registrados.</p>
                ) : (
                  <div className="space-y-3">
                    {insights.topCategories.map((cat) => {
                      const pct =
                        insights.totalExpenses > 0
                          ? Math.round((cat.total / insights.totalExpenses) * 100)
                          : 0;
                      return (
                        <div key={cat.name} className="space-y-1">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="font-medium text-[var(--text-primary)] truncate">
                              {cat.name}{' '}
                              <span className="text-[var(--text-muted)] font-normal">
                                ({cat.count})
                              </span>
                            </span>
                            <span className="font-mono-num shrink-0 text-[var(--text-secondary)]">
                              <strong className="text-[var(--status-danger)]">
                                {formatCurrency(cat.total)}
                              </strong>{' '}
                              ({pct}%)
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[var(--status-danger)] opacity-85"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="bizu-card rounded-2xl p-5 sm:p-6 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                    Auditoría: Cuentas Reabiertas / Editadas
                  </h3>
                  <span className="text-xs font-mono-num text-[var(--text-muted)]">
                    {insights.reopenedOrders.length} registro(s)
                  </span>
                </div>
                {insights.reopenedOrders.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    No hubo cuentas reabiertas ni corregidas en el periodo analizado.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border-subtle)] max-h-44 overflow-y-auto">
                    {insights.reopenedOrders.slice(0, 8).map((ro, i) => (
                      <div
                        key={`${ro.folio}_${i}`}
                        className="py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-mono-num font-bold text-[var(--text-primary)] mr-1.5">
                            {ro.folio}
                          </span>
                          <span className="text-[var(--text-secondary)] truncate">{ro.accountName}</span>
                          <span className="ml-1.5 text-[10px] font-semibold text-[var(--status-warn)]">
                            ×{ro.count}
                          </span>
                        </div>
                        <span className="font-mono-num font-semibold text-[var(--text-primary)] shrink-0">
                          {formatCurrency(ro.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>

          {/* Analítica de Productos: Más Vendidos, Menos Vendidos y Ventas por Categoría */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <section className="lg:col-span-5 bizu-card rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                  Productos más vendidos
                </h3>
                {insights.posUnitsTotal > 0 && (
                  <span className="text-xs font-mono-num text-[var(--text-muted)]">
                    {insights.posUnitsTotal} uds
                  </span>
                )}
              </div>
              {insights.topProducts.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  Sin ventas desglosadas del Punto de Venta en este periodo.
                </p>
              ) : (
                <div className="space-y-3">
                  {insights.topProducts.map((prod, idx) => {
                    const maxRev = insights.topProducts[0]?.revenue || 1;
                    const barPct = Math.max(6, Math.round((prod.revenue / maxRev) * 100));
                    return (
                      <div key={`${prod.name}_${idx}`} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-[var(--text-primary)] truncate">
                            {idx + 1}. {prod.name}
                          </span>
                          <span className="font-mono-num text-[var(--text-secondary)] shrink-0">
                            <strong className="text-[var(--text-primary)]">
                              {formatCurrency(prod.revenue)}
                            </strong>{' '}
                            ({prod.qty} u.)
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[var(--accent-primary)]"
                            style={{ width: `${barPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="lg:col-span-3 bizu-card rounded-2xl p-5 sm:p-6 space-y-4">
              <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                Menos vendidos / Sin rotación
              </h3>
              {insights.leastProducts.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  Agrega productos al catálogo para identificar artículos de baja rotación.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)]">
                  {insights.leastProducts.map((prod, idx) => (
                    <div
                      key={`${prod.id || prod.name}_${idx}`}
                      className="py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-[var(--text-primary)] truncate">
                          {prod.name}
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)] truncate">
                          {prod.category}
                        </div>
                      </div>
                      <span
                        className={`font-mono-num font-semibold shrink-0 ${
                          prod.qty === 0 ? 'text-[var(--status-warn)]' : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {prod.qty} u.
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="lg:col-span-4 bizu-card rounded-2xl p-5 sm:p-6 space-y-4">
              <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                Ventas por categoría
              </h3>
              {insights.productCategoryBreakdown.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  Sin ventas por categoría en este periodo.
                </p>
              ) : (
                <div className="space-y-3">
                  {insights.productCategoryBreakdown.map((cat) => {
                    const sharePct =
                      insights.posRevenueTotal > 0
                        ? Math.round((cat.revenue / insights.posRevenueTotal) * 100)
                        : 0;
                    return (
                      <div key={cat.name} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-[var(--text-primary)] truncate">
                            {cat.name}
                          </span>
                          <span className="font-mono-num text-[var(--text-secondary)] shrink-0">
                            <strong className="text-[var(--text-primary)]">
                              {formatCurrency(cat.revenue)}
                            </strong>{' '}
                            ({sharePct}%)
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[var(--accent-secondary)]"
                            style={{ width: `${Math.max(4, sharePct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Tabla Detallada Ordenable por Día / Semana / Mes / Año con Excel 1-Clic */}
          <section className="bizu-card rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Desglose por {GRANULARITY_TABS.find((t) => t.id === granularity)?.label}
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Ordena los periodos y descarga cualquier fila directo en Excel (.xlsx).
                </p>
              </div>

              <div className="flex items-center gap-2">
                <ArrowDownUp className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                <select
                  aria-label="Ordenar periodos"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortKey)}
                  className="bizu-input px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer"
                >
                  <option value="date_desc">Más reciente primero</option>
                  <option value="date_asc">Más antiguo primero</option>
                  <option value="sales_desc">Mayor venta</option>
                  <option value="sales_asc">Menor venta</option>
                  <option value="expenses_desc">Mayor gasto</option>
                  <option value="net_desc">Mayor flujo neto</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] font-semibold text-[var(--text-muted)]">
                    <th className="py-3 px-4">Periodo</th>
                    <th className="py-3 px-3 text-right">Jornadas</th>
                    <th className="py-3 px-3 text-right">Ventas</th>
                    <th className="py-3 px-3 text-right">Cmd.</th>
                    <th className="py-3 px-3 text-right">Gastos</th>
                    <th className="py-3 px-3 text-right">Flujo neto</th>
                    <th className="py-3 px-3 text-right">Diferencia</th>
                    <th className="py-3 px-4 text-right">Excel</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {sortedBuckets.map((b) => {
                    const isActive = selectedPeriodKey === b.key;
                    return (
                      <tr
                        key={b.key}
                        className={`hover:bg-[var(--bg-hover)] transition-colors ${
                          isActive ? 'bg-[var(--accent-primary-soft)]' : ''
                        }`}
                      >
                        <td className="py-3 px-4 font-medium text-[var(--text-primary)] whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedPeriodKey((prev) => (prev === b.key ? 'all' : b.key))
                            }
                            className="hover:underline text-left cursor-pointer"
                          >
                            {b.label}
                          </button>
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num text-[var(--text-secondary)]">
                          {b.cutCount}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num font-semibold text-[var(--accent-primary)]">
                          {formatCurrency(b.sales)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num text-[var(--text-secondary)]">
                          {b.orderCount}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num text-[var(--status-danger)]">
                          {b.expenses > 0 ? formatCurrency(b.expenses) : '—'}
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-mono-num font-semibold ${
                            b.netFlow >= 0 ? 'text-[var(--status-ok)]' : 'text-[var(--status-danger)]'
                          }`}
                        >
                          {formatCurrency(b.netFlow)}
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-mono-num ${
                            b.countedShifts === 0
                              ? 'text-[var(--text-muted)]'
                              : Math.abs(b.difference) < 0.005
                                ? 'text-[var(--status-ok)]'
                                : b.difference > 0
                                  ? 'text-[var(--status-warn)]'
                                  : 'text-[var(--status-danger)]'
                          }`}
                        >
                          {b.countedShifts > 0 ? formatSignedCurrency(b.difference) : '—'}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleExportSingleBucket(b)}
                            className="bizu-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer"
                          >
                            <FileSpreadsheet className="w-3 h-3 text-[var(--accent-primary)]" />
                            .xlsx
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
        </>
      )}
    </div>
  );
}
