import type { Row as WriteExcelRow } from 'write-excel-file/browser';
import {
  CASH_MOVEMENT_LABELS,
  formatOrderPaymentLabel,
  parsePosOrderMetadata,
  type DailyCut,
  type Product,
} from '../types/bizu';
import type { CutDataset } from '../services/bizuService';
import { formatDateShortEs, getWeekdayEs, roundMoney } from './calculations';

export type ExportPeriodKind = 'diario' | 'semanal' | 'mensual' | 'anual' | 'todo';

function parseIsoParts(isoDate: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return null;
  return {
    y: parseInt(match[1], 10),
    m: parseInt(match[2], 10),
    d: parseInt(match[3], 10),
  };
}

function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getWeekBoundsForDate(isoDate: string): { start: string; end: string; key: string; label: string } {
  const parts = parseIsoParts(isoDate);
  if (!parts) {
    return { start: isoDate, end: isoDate, key: isoDate, label: isoDate };
  }
  const dt = new Date(parts.y, parts.m - 1, parts.d);
  const day = dt.getDay();
  const diffToMon = day === 0 ? -6 : 1 - day;
  const mon = new Date(parts.y, parts.m - 1, parts.d + diffToMon);
  const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
  const start = toIsoDate(mon);
  const end = toIsoDate(sun);
  return {
    start,
    end,
    key: start,
    label: `Sem. ${formatDateShortEs(start)} – ${formatDateShortEs(end)}`,
  };
}

export function getMonthLabelEs(yyyyMm: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(yyyyMm);
  if (!match) return yyyyMm;
  const dt = new Date(parseInt(match[1], 10), parseInt(match[2], 10) - 1, 1);
  const raw = dt.toLocaleDateString('es-MX', { month: 'long', year: 'numeric' });
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function filterCutsForExcelPeriod(
  cuts: DailyCut[],
  period: ExportPeriodKind,
  anchorIsoDate: string,
): { matchedCuts: DailyCut[]; periodTitle: string; fileSlug: string } {
  if (period === 'todo') {
    return {
      matchedCuts: cuts,
      periodTitle: 'Historial Completo',
      fileSlug: 'Historial-Completo',
    };
  }
  if (period === 'diario') {
    const matched = cuts.filter((c) => c.date === anchorIsoDate);
    return {
      matchedCuts: matched,
      periodTitle: `Corte Diario · ${formatDateShortEs(anchorIsoDate)}`,
      fileSlug: `Diario-${anchorIsoDate}`,
    };
  }
  if (period === 'semanal') {
    const week = getWeekBoundsForDate(anchorIsoDate);
    const matched = cuts.filter((c) => c.date >= week.start && c.date <= week.end);
    return {
      matchedCuts: matched,
      periodTitle: `Corte Semanal · ${formatDateShortEs(week.start)} al ${formatDateShortEs(week.end)}`,
      fileSlug: `Semanal-${week.start}_al_${week.end}`,
    };
  }
  if (period === 'mensual') {
    const ym = anchorIsoDate.slice(0, 7);
    const matched = cuts.filter((c) => c.date.startsWith(ym));
    return {
      matchedCuts: matched,
      periodTitle: `Corte Mensual · ${getMonthLabelEs(ym)}`,
      fileSlug: `Mensual-${ym}`,
    };
  }
  const yr = anchorIsoDate.slice(0, 4);
  const matched = cuts.filter((c) => c.date.startsWith(yr));
  return {
    matchedCuts: matched,
    periodTitle: `Corte Anual · ${yr}`,
    fileSlug: `Anual-${yr}`,
  };
}

function autoSizeSheet(rows: (string | number)[][], minW = 10, maxW = 42): { width: number }[] {
  const widths: number[] = [];
  for (const row of rows) {
    row.forEach((cell, colIdx) => {
      const len = String(cell ?? '').length;
      widths[colIdx] = Math.max(widths[colIdx] ?? minW, Math.min(maxW, len + 3));
    });
  }
  return widths.map((width) => ({ width }));
}

function toWriteExcelRows(rows: (string | number)[][]): WriteExcelRow[] {
  return sanitizeAoaForExcel(rows).map((row, rowIdx) =>
    row.map((cell) => {
      if (cell === null || cell === undefined || cell === '') return null;
      if (typeof cell === 'number') {
        return {
          value: Number.isFinite(cell) ? cell : 0,
          type: Number as NumberConstructor,
          ...(rowIdx === 0 ? { fontWeight: 'bold' as const } : {}),
        };
      }
      return {
        value: String(cell),
        type: String as StringConstructor,
        ...(rowIdx === 0 ? { fontWeight: 'bold' as const } : {}),
      };
    }),
  );
}

function sanitizeFileSegment(text: string): string {
  return (
    text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'Negocio'
  );
}

function sanitizeAoaForExcel(rows: (string | number)[][]): (string | number)[][] {
  return rows.map((row) =>
    row.map((cell) => {
      if (typeof cell !== 'string') return cell;
      const trimmed = cell.trim();
      const ltrimmed = cell.trimStart();
      if (
        ltrimmed &&
        /^[=+\-@\t\r]/.test(ltrimmed) &&
        !/^[+-]?\d+(\.\d+)?$/.test(trimmed)
      ) {
        return `'${cell}`;
      }
      return cell;
    }),
  );
}

/**
 * Generates and downloads a multi-sheet Microsoft Excel (.xlsx) workbook
 * with business KPIs (gross/net sales, discounts, COGS/margin, hourly sales,
 * manager performance, reopened accounts), per-day cuts, orders, expenses,
 * cash movements, and POS products.
 */
export async function exportCutDatasetsToExcel(params: {
  datasets: CutDataset[];
  branchName: string;
  periodTitle: string;
  fileSlug: string;
  businessName?: string;
  products?: Product[];
}): Promise<string> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const { datasets, branchName, periodTitle, fileSlug, businessName = 'POS & Data', products = [] } = params;
  const ordered = [...datasets].sort((a, b) => a.cut.date.localeCompare(b.cut.date));

  const productCostLookup = new Map<string, number>();
  for (const p of products) {
    if (typeof p.cost === 'number' && p.cost > 0) {
      productCostLookup.set(p.id, p.cost);
      productCostLookup.set(p.name.toLowerCase(), p.cost);
    }
  }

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
  let totalEntries = 0;
  let totalWithdrawals = 0;
  let totalDeposits = 0;
  let totalExpectedCash = 0;
  let totalActualCash = 0;
  let totalDifference = 0;
  let shift1Sales = 0;
  let shift2Sales = 0;
  let reopenedOrdersCount = 0;
  let reopenedOrdersAmount = 0;

  const expenseByCategory = new Map<string, { count: number; total: number }>();
  const managerStats = new Map<string, { shifts: number; sales: number; orders: number }>();
  const hourlyStats = new Map<string, { orders: number; total: number }>();
  const productTotals = new Map<
    string,
    { sku: string; name: string; category: string; qty: number; revenue: number; cost: number }
  >();
  const categoryTotals = new Map<string, { qty: number; revenue: number; cost: number }>();
  let posRevenueSum = 0;

  for (const ds of ordered) {
    const s = ds.summary;
    totalNetSales = roundMoney(totalNetSales + s.totalSales);
    totalCash = roundMoney(totalCash + s.totalCashSales);
    totalCard = roundMoney(totalCard + s.totalCardSales);
    totalTransfer = roundMoney(totalTransfer + s.totalTransferSales);
    totalCoupon = roundMoney(totalCoupon + s.totalCouponSales);
    totalOther = roundMoney(totalOther + s.totalOtherSales);
    totalOrders += s.totalOrderCount;
    totalExpenses = roundMoney(totalExpenses + s.totalExpenses);
    totalEntries = roundMoney(totalEntries + s.totalCashEntries);
    totalWithdrawals = roundMoney(totalWithdrawals + s.totalWithdrawals);
    totalDeposits = roundMoney(totalDeposits + s.totalDeposits);
    totalExpectedCash = roundMoney(totalExpectedCash + s.totalExpectedCash);
    totalActualCash = roundMoney(totalActualCash + s.totalActualCash);
    totalDifference = roundMoney(totalDifference + s.totalDifference);
    shift1Sales = roundMoney(shift1Sales + s.shift1.totalSales);
    shift2Sales = roundMoney(shift2Sales + s.shift2.totalSales);

    // Manager stats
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

    for (const o of ds.orders) {
      const hr = o.time.slice(0, 2);
      if (/^\d{2}$/.test(hr)) {
        const prevH = hourlyStats.get(hr) ?? { orders: 0, total: 0 };
        hourlyStats.set(hr, {
          orders: prevH.orders + 1,
          total: roundMoney(prevH.total + o.amount),
        });
      }
      if (o.reopenedCount && o.reopenedCount > 0) {
        reopenedOrdersCount += 1;
        reopenedOrdersAmount = roundMoney(reopenedOrdersAmount + o.amount);
      }

      const meta = parsePosOrderMetadata(o.posItemsJson);
      if (!meta) continue;
      if (meta.discountAmount > 0) {
        totalDiscounts = roundMoney(totalDiscounts + meta.discountAmount);
      }
      for (const item of meta.items) {
        const key = item.productId || item.name.toLowerCase();
        const unitCost =
          typeof item.unitCost === 'number' && item.unitCost > 0
            ? item.unitCost
            : productCostLookup.get(item.productId) ??
              productCostLookup.get(item.name.toLowerCase()) ??
              0;
        const lineCost = roundMoney(unitCost * item.qty);
        totalCogs = roundMoney(totalCogs + lineCost);

        const prev = productTotals.get(key) ?? {
          sku: item.sku || '',
          name: item.name,
          category: item.category || 'General',
          qty: 0,
          revenue: 0,
          cost: 0,
        };
        productTotals.set(key, {
          ...prev,
          qty: prev.qty + item.qty,
          revenue: roundMoney(prev.revenue + item.lineTotal),
          cost: roundMoney(prev.cost + lineCost),
        });

        const cat = item.category || 'General';
        const prevCat = categoryTotals.get(cat) ?? { qty: 0, revenue: 0, cost: 0 };
        categoryTotals.set(cat, {
          qty: prevCat.qty + item.qty,
          revenue: roundMoney(prevCat.revenue + item.lineTotal),
          cost: roundMoney(prevCat.cost + lineCost),
        });
        posRevenueSum = roundMoney(posRevenueSum + item.lineTotal);
      }
    }

    for (const exp of ds.expenses) {
      const cat = exp.category || 'Otros Gastos';
      const prev = expenseByCategory.get(cat) ?? { count: 0, total: 0 };
      expenseByCategory.set(cat, {
        count: prev.count + 1,
        total: roundMoney(prev.total + exp.amount),
      });
    }
  }

  const grossSales = roundMoney(totalNetSales + totalDiscounts);
  const grossProfit = roundMoney(totalNetSales - totalCogs);
  const grossMarginPct = totalNetSales > 0 ? Math.round((grossProfit / totalNetSales) * 100) : 0;
  const netFlow = roundMoney(totalNetSales - totalExpenses);
  const avgTicket = totalOrders > 0 ? roundMoney(totalNetSales / totalOrders) : 0;
  const avgDailySales = ordered.length > 0 ? roundMoney(totalNetSales / ordered.length) : 0;

  const sheets: { sheet: string; data: WriteExcelRow[]; columns: { width: number }[] }[] = [];

  // --- SHEET 1: RESUMEN EJECUTIVO ---
  const summaryRows: (string | number)[][] = [
    [`${businessName.toUpperCase()} — REPORTE OPERATIVO Y FINANCIERO`],
    ['Sucursal', branchName],
    ['Periodo', periodTitle],
    ['Jornadas incluidas', ordered.length],
    ['Generado el', new Date().toLocaleString('es-MX')],
    [],
    ['INDICADOR DE NEGOCIO', 'MONTO / VALOR'],
    ['Ventas Brutas (antes de descuentos)', grossSales],
    ['Descuentos Otorgados (−)', totalDiscounts],
    ['Ventas Netas Totales', totalNetSales],
    ['Costo de lo Vendido (COGS estimado)', totalCogs],
    ['Utilidad Bruta Estimada', grossProfit],
    ['Margen Bruto Estimado (%)', `${grossMarginPct}%`],
    ['Total de Comandas / Cuentas', totalOrders],
    ['Ticket Promedio', avgTicket],
    ['Venta Promedio por Jornada', avgDailySales],
    ['Cuentas Reabiertas / Editadas', `${reopenedOrdersCount} (${reopenedOrdersAmount})`],
    [],
    ['MÉTODOS DE PAGO', 'MONTO'],
    ['Efectivo', totalCash],
    ['Tarjeta', totalCard],
    ['Transferencia', totalTransfer],
    ['Cupón', totalCoupon],
    ['Otros Métodos', totalOther],
    ['Ventas Turno 1 (Matutino)', shift1Sales],
    ['Ventas Turno 2 (Vespertino)', shift2Sales],
    [],
    ['FLUJO Y CAJA', 'MONTO'],
    ['Entradas / Reposiciones (+)', totalEntries],
    ['Compras y Gastos (−)', totalExpenses],
    ['Retiros Parciales (−)', totalWithdrawals],
    ['Depósitos Bancarios (−)', totalDeposits],
    ['Flujo Neto Operativo (Ventas Netas − Gastos)', netFlow],
    ['Efectivo Esperado Acumulado', totalExpectedCash],
    ['Efectivo Contado Real Acumulado', totalActualCash],
    ['Diferencia Acumulada', totalDifference],
    [],
    ['DESEMPEÑO POR ENCARGADO', 'TURNOS', 'COMANDAS', 'VENTAS ($)'],
    ...Array.from(managerStats.entries())
      .sort((a, b) => b[1].sales - a[1].sales)
      .map(([name, st]) => [name, st.shifts, st.orders, st.sales]),
    [],
    ['VENTAS POR HORA', 'COMANDAS', 'VENTAS ($)'],
    ...Array.from(hourlyStats.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([hr, v]) => [`${hr}:00 - ${hr}:59`, v.orders, v.total]),
    [],
    ['GASTOS POR CATEGORÍA', 'FOLIOS', 'TOTAL ($)'],
    ...Array.from(expenseByCategory.entries())
      .sort((a, b) => b[1].total - a[1].total)
      .map(([cat, info]) => [cat, info.count, info.total]),
  ];

  sheets.push({
    sheet: 'Resumen',
    data: toWriteExcelRows(summaryRows),
    columns: autoSizeSheet(summaryRows, 14, 48),
  });

  // --- SHEET 2: CORTES POR DIA ---
  const cutsHeader = [
    'Fecha',
    'Día',
    'Sucursal',
    'Estado',
    'Responsable T1',
    'Responsable T2',
    'Fondo T1',
    'Fondo T2',
    'Ventas T1',
    'Ventas T2',
    'Ventas Total',
    'Efectivo',
    'Tarjeta',
    'Transf./Cupón/Otros',
    'Comandas',
    'Compras y Gastos',
    'Retiros/Depósitos',
    'Flujo Neto',
    'Efectivo Esperado',
    'Efectivo Real',
    'Diferencia',
    'Observaciones',
  ];

  const cutsRows: (string | number)[][] = [
    cutsHeader,
    ...ordered.map((ds) => {
      const { cut, summary: s } = ds;
      const otherPay = roundMoney(s.totalTransferSales + s.totalCouponSales + s.totalOtherSales);
      const retDep = roundMoney(s.totalWithdrawals + s.totalDeposits);
      const dayNet = roundMoney(s.totalSales - s.totalExpenses);
      return [
        cut.date,
        getWeekdayEs(cut.date),
        cut.branchName,
        cut.status === 'cerrado' ? 'Cerrado' : 'Abierto',
        cut.shift1Manager || 'Sin asignar',
        cut.shift2Manager || 'Sin asignar',
        s.shift1.openingFund,
        s.shift2.openingFund,
        s.shift1.totalSales,
        s.shift2.totalSales,
        s.totalSales,
        s.totalCashSales,
        s.totalCardSales,
        otherPay,
        s.totalOrderCount,
        s.totalExpenses,
        retDep,
        dayNet,
        s.totalExpectedCash,
        s.totalActualCash,
        s.totalDifference,
        cut.observations || '',
      ];
    }),
    [
      'TOTALES',
      `${ordered.length} día(s)`,
      '',
      '',
      '',
      '',
      roundMoney(ordered.reduce((acc, d) => acc + d.summary.shift1.openingFund, 0)),
      roundMoney(ordered.reduce((acc, d) => acc + d.summary.shift2.openingFund, 0)),
      shift1Sales,
      shift2Sales,
      totalNetSales,
      totalCash,
      totalCard,
      roundMoney(totalTransfer + totalCoupon + totalOther),
      totalOrders,
      totalExpenses,
      roundMoney(totalWithdrawals + totalDeposits),
      netFlow,
      totalExpectedCash,
      totalActualCash,
      totalDifference,
      '',
    ],
  ];

  sheets.push({
    sheet: 'Cortes por Día',
    data: toWriteExcelRows(cutsRows),
    columns: autoSizeSheet(cutsRows, 11, 36),
  });

  // --- SHEET 3: COMANDAS ---
  const ordersRows: (string | number)[][] = [
    [
      'Fecha',
      'Sucursal',
      'Folio',
      'Turno',
      'Hora',
      'Cuenta / Ref.',
      'Descripción',
      'Método de Pago',
      'Reaperturas',
      'Monto ($)',
    ],
  ];
  for (const ds of ordered) {
    for (const o of ds.orders) {
      ordersRows.push([
        ds.cut.date,
        ds.cut.branchName,
        o.folio,
        `Turno ${o.shift}`,
        o.time,
        o.accountName || '',
        o.description || '',
        formatOrderPaymentLabel(o),
        o.reopenedCount || 0,
        o.amount,
      ]);
    }
  }
  sheets.push({
    sheet: 'Comandas',
    data: toWriteExcelRows(ordersRows),
    columns: autoSizeSheet(ordersRows, 10, 40),
  });

  // --- SHEET 4: COMPRAS Y GASTOS ---
  const expensesRows: (string | number)[][] = [
    [
      'Fecha',
      'Sucursal',
      'Folio',
      'Turno',
      'Hora',
      'Responsable',
      'Categoría',
      'Concepto',
      'Comprobante',
      'Monto ($)',
    ],
  ];
  for (const ds of ordered) {
    for (const e of ds.expenses) {
      expensesRows.push([
        ds.cut.date,
        ds.cut.branchName,
        e.folio,
        `Turno ${e.shift}`,
        e.time,
        e.managerName,
        e.category,
        e.concept,
        e.receiptType === 'ninguno' ? 'Sin comprobante' : e.receiptType,
        e.amount,
      ]);
    }
  }
  sheets.push({
    sheet: 'Compras y Gastos',
    data: toWriteExcelRows(expensesRows),
    columns: autoSizeSheet(expensesRows, 10, 40),
  });

  // --- SHEET 5: MOVIMIENTOS DE CAJA ---
  const movementsRows: (string | number)[][] = [
    ['Fecha', 'Sucursal', 'Turno', 'Hora', 'Tipo', 'Concepto', 'Monto ($)'],
  ];
  for (const ds of ordered) {
    for (const m of ds.movements) {
      movementsRows.push([
        ds.cut.date,
        ds.cut.branchName,
        `Turno ${m.shift}`,
        m.time,
        CASH_MOVEMENT_LABELS[m.type],
        m.concept,
        m.type === 'entrada' ? m.amount : -m.amount,
      ]);
    }
  }
  sheets.push({
    sheet: 'Movimientos Caja',
    data: toWriteExcelRows(movementsRows),
    columns: autoSizeSheet(movementsRows, 10, 40),
  });

  // --- SHEET 6: PRODUCTOS POS ---
  if (productTotals.size > 0) {
    const prodRows: (string | number)[][] = [
      [
        'Clave / SKU',
        'Producto',
        'Categoría',
        'Unidades Vendidas',
        'Ingreso Total ($)',
        'Costo Est. ($)',
        'Utilidad Est. ($)',
        'Precio Promedio ($)',
        '% Ventas POS',
      ],
      ...Array.from(productTotals.values())
        .sort((a, b) => b.revenue - a.revenue || b.qty - a.qty)
        .map((p) => [
          p.sku || '—',
          p.name,
          p.category,
          p.qty,
          p.revenue,
          p.cost,
          roundMoney(p.revenue - p.cost),
          p.qty > 0 ? roundMoney(p.revenue / p.qty) : 0,
          posRevenueSum > 0 ? `${Math.round((p.revenue / posRevenueSum) * 100)}%` : '0%',
        ]),
      [],
      ['VENTAS POR CATEGORÍA POS', 'UNIDADES', 'INGRESO ($)', 'COSTO ($)', 'UTILIDAD ($)', '%'],
      ...Array.from(categoryTotals.entries())
        .sort((a, b) => b[1].revenue - a[1].revenue)
        .map(([cat, v]) => [
          cat,
          v.qty,
          v.revenue,
          v.cost,
          roundMoney(v.revenue - v.cost),
          posRevenueSum > 0 ? `${Math.round((v.revenue / posRevenueSum) * 100)}%` : '0%',
        ]),
    ];
    sheets.push({
      sheet: 'Productos POS',
      data: toWriteExcelRows(prodRows),
      columns: autoSizeSheet(prodRows, 12, 36),
    });
  }

  const safeBiz = sanitizeFileSegment(businessName);
  const safeBranch = sanitizeFileSegment(branchName);
  const safeSlug = sanitizeFileSegment(fileSlug);
  const fileName = `${safeBiz}_Excel_${safeBranch}_${safeSlug}.xlsx`;
  await writeXlsxFile(sheets).toFile(fileName);
  return fileName;
}
