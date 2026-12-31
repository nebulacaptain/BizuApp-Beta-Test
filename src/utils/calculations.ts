import {
  formatOrderPaymentLabel,
  normalizePaymentMethod,
  type CashMovementRecord,
  type CurrencyCode,
  type DailyCut,
  type DaySummary,
  type ExpenseRecord,
  type OrderRecord,
  type ShiftId,
  type ShiftSummary,
} from '../types/bizu';

const CURRENCY_LOCALES: Record<CurrencyCode, string> = {
  MXN: 'es-MX',
  USD: 'en-US',
  COP: 'es-CO',
  EUR: 'es-ES',
  ARS: 'es-AR',
  CLP: 'es-CL',
  PEN: 'es-PE',
};

let activeCurrencyCode: CurrencyCode = 'MXN';

export function setActiveCurrencyCode(code: CurrencyCode): void {
  activeCurrencyCode = code in CURRENCY_LOCALES ? code : 'MXN';
}

export function getActiveCurrencyCode(): CurrencyCode {
  return activeCurrencyCode;
}

export function roundMoney(val: number): number {
  if (!Number.isFinite(val)) return 0;
  const res = Math.round((val + Math.sign(val) * Number.EPSILON) * 100) / 100;
  return Object.is(res, -0) ? 0 : res;
}

export function splitAmountExactCents(total: number, parts: number): number[] {
  if (!Number.isFinite(total) || total <= 0 || !Number.isInteger(parts) || parts <= 0) {
    return [];
  }
  const totalCents = Math.round(roundMoney(total) * 100);
  const baseCents = Math.floor(totalCents / parts);
  const remainder = totalCents - baseCents * parts;
  return Array.from({ length: parts }, (_, idx) => (baseCents + (idx < remainder ? 1 : 0)) / 100);
}

const currencyFormatterCache = new Map<CurrencyCode, Intl.NumberFormat>();
const longDateFormatterEs = new Intl.DateTimeFormat('es-MX', {
  weekday: 'long',
  day: '2-digit',
  month: 'long',
  year: 'numeric',
});
const weekdayFormatterEs = new Intl.DateTimeFormat('es-MX', { weekday: 'long' });

function getCurrencyFormatter(code: CurrencyCode): Intl.NumberFormat {
  let fmt = currencyFormatterCache.get(code);
  if (!fmt) {
    const locale = CURRENCY_LOCALES[code] ?? 'es-MX';
    const zeroDecimals = code === 'CLP';
    fmt = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: code,
      minimumFractionDigits: zeroDecimals ? 0 : 2,
      maximumFractionDigits: zeroDecimals ? 0 : 2,
    });
    currencyFormatterCache.set(code, fmt);
  }
  return fmt;
}

export function formatCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return getCurrencyFormatter(activeCurrencyCode).format(safe);
}

export function formatSignedCurrency(amount: number): string {
  const rounded = roundMoney(amount);
  if (Math.abs(rounded) < 0.005) return formatCurrency(0);
  return `${rounded > 0 ? '+' : '-'}${formatCurrency(Math.abs(rounded))}`;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentHHMM(): string {
  const now = new Date();
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function sanitizeIsoDate(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim();
  return /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(trimmed)
    ? trimmed
    : getTodayIsoDate();
}

export function sanitizeHHMM(raw: string | undefined, fallback = '00:00'): string {
  const trimmed = (raw ?? '').trim();
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(trimmed) ? trimmed : fallback;
}

export function formatDateLongEs(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return longDateFormatterEs.format(dt);
}

export function formatDateShortEs(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

export function getWeekdayEs(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const raw = weekdayFormatterEs.format(dt);
  return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : '';
}

// Inverted-timestamp ceiling (year 2286) so newer IDs sort lexicographically FIRST
// under Firestore's default ascending __name__ index (zero composite indexes needed).
const MAX_INVERTED_TS_MS = 9_999_999_999_999;

export function generateSafeId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) || 'id';
  const invertedTs = Math.max(0, MAX_INVERTED_TS_MS - Date.now())
    .toString(36)
    .padStart(9, '0');
  const rand = Math.random().toString(36).slice(2, 8).padEnd(6, '0');
  return `${cleanPrefix}_0${invertedTs}_${rand}`;
}

export function nextOrderFolio(existingOrders: OrderRecord[]): string {
  let maxNum = 0;
  for (const o of existingOrders) {
    const raw = (o.folio || '').trim().toUpperCase();
    if (!raw) continue;
    // Ignore collision-free offline folios (e.g. POS-CB-C1-241706-01) so they don't distort sequential folios
    if (/^[A-Z]{2,4}-[A-Z0-9]{1,3}-[A-Z0-9]{1,5}-\d{6}-\d{2}(?:-[A-Z0-9]+)?$/.test(raw)) {
      continue;
    }
    // Strip split-payment suffixes (-A, -B, -P1, -P2, etc.) before reading the sequential counter
    const base = raw.replace(/-(?:[A-Z]|P\d+)$/, '');
    const match = base.match(/(\d+)$/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `CMD-${String(maxNum + 1).padStart(3, '0')}`;
}

export function nextExpenseFolio(dateIso: string, existingExpenses: ExpenseRecord[]): string {
  const compactDate = dateIso.replace(/-/g, '');
  let maxNum = 0;
  for (const e of existingExpenses) {
    const match = e.folio.match(/(\d+)$/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `GTO-${compactDate}-${String(maxNum + 1).padStart(3, '0')}`;
}

export function computeShiftSummary(
  shift: ShiftId,
  cut: DailyCut,
  orders: OrderRecord[],
  expenses: ExpenseRecord[],
  movements: CashMovementRecord[],
): ShiftSummary {
  const shiftOrders = orders.filter((o) => o.shift === shift);
  const shiftExpenses = expenses.filter((e) => e.shift === shift);
  const shiftMovements = movements.filter((m) => m.shift === shift);

  let cashSales = 0;
  let cardSales = 0;
  let transferSales = 0;
  let couponSales = 0;
  let otherSales = 0;

  for (const o of shiftOrders) {
    const method = normalizePaymentMethod(o.paymentMethod);
    if (method === 'efectivo') cashSales += o.amount;
    else if (method === 'tarjeta') cardSales += o.amount;
    else if (method === 'transferencia') transferSales += o.amount;
    else if (method === 'cupon') couponSales += o.amount;
    else if (method === 'otro') otherSales += o.amount;
  }

  cashSales = roundMoney(cashSales);
  cardSales = roundMoney(cardSales);
  transferSales = roundMoney(transferSales);
  couponSales = roundMoney(couponSales);
  otherSales = roundMoney(otherSales);

  const nonCashSales = roundMoney(cardSales + transferSales + couponSales + otherSales);
  const totalSales = roundMoney(cashSales + nonCashSales);

  const expensesTotal = roundMoney(shiftExpenses.reduce((acc, e) => acc + e.amount, 0));

  let cashEntries = 0;
  let withdrawals = 0;
  let deposits = 0;

  for (const m of shiftMovements) {
    if (m.type === 'entrada') cashEntries += m.amount;
    else if (m.type === 'retiro') withdrawals += m.amount;
    else if (m.type === 'deposito') deposits += m.amount;
  }

  cashEntries = roundMoney(cashEntries);
  withdrawals = roundMoney(withdrawals);
  deposits = roundMoney(deposits);

  const openingFund = roundMoney(shift === '1' ? cut.shift1OpeningFund : cut.shift2OpeningFund);
  const actualCash = roundMoney(shift === '1' ? cut.shift1ActualCash : cut.shift2ActualCash);
  const counted = shift === '1' ? cut.shift1Counted : cut.shift2Counted;
  const managerName = shift === '1' ? cut.shift1Manager : cut.shift2Manager;

  const totalOutflows = roundMoney(expensesTotal + withdrawals + deposits);
  // Efectivo esperado teórico = Fondo Inicial + Ventas en Efectivo + Entradas/Reposiciones - (Compras + Retiros + Depósitos)
  const expectedCash = roundMoney(openingFund + cashSales + cashEntries - totalOutflows);
  const difference = counted ? roundMoney(actualCash - expectedCash) : 0;

  return {
    shift,
    managerName,
    openingFund,
    cashSales,
    cardSales,
    transferSales,
    couponSales,
    otherSales,
    nonCashSales,
    totalSales,
    orderCount: shiftOrders.length,
    cashEntries,
    expenses: expensesTotal,
    expenseCount: shiftExpenses.length,
    withdrawals,
    deposits,
    totalOutflows,
    expectedCash,
    actualCash,
    counted,
    difference,
  };
}

export function computeDaySummary(
  cut: DailyCut,
  orders: OrderRecord[],
  expenses: ExpenseRecord[],
  movements: CashMovementRecord[],
): DaySummary {
  const shift1 = computeShiftSummary('1', cut, orders, expenses, movements);
  const shift2 = computeShiftSummary('2', cut, orders, expenses, movements);

  // When Turno 2 opens with Turno 1's counted cash (checkpoint/rollover), avoid double-counting the same drawer cash in day totals
  const isShiftCashRollover =
    shift1.counted &&
    shift1.actualCash > 0 &&
    shift2.openingFund > 0 &&
    Math.abs(shift2.openingFund - shift1.actualCash) < 0.01;

  const totalExpectedCash = isShiftCashRollover
    ? roundMoney(shift1.expectedCash + shift2.expectedCash - shift2.openingFund)
    : roundMoney(shift1.expectedCash + shift2.expectedCash);

  const totalActualCash = isShiftCashRollover
    ? shift2.counted
      ? shift2.actualCash
      : shift1.actualCash
    : roundMoney(shift1.actualCash + shift2.actualCash);

  return {
    shift1,
    shift2,
    totalCashSales: roundMoney(shift1.cashSales + shift2.cashSales),
    totalCardSales: roundMoney(shift1.cardSales + shift2.cardSales),
    totalTransferSales: roundMoney(shift1.transferSales + shift2.transferSales),
    totalCouponSales: roundMoney(shift1.couponSales + shift2.couponSales),
    totalOtherSales: roundMoney(shift1.otherSales + shift2.otherSales),
    totalNonCashSales: roundMoney(shift1.nonCashSales + shift2.nonCashSales),
    totalSales: roundMoney(shift1.totalSales + shift2.totalSales),
    totalOrderCount: shift1.orderCount + shift2.orderCount,
    totalCashEntries: roundMoney(shift1.cashEntries + shift2.cashEntries),
    totalExpenses: roundMoney(shift1.expenses + shift2.expenses),
    totalExpenseCount: shift1.expenseCount + shift2.expenseCount,
    totalWithdrawals: roundMoney(shift1.withdrawals + shift2.withdrawals),
    totalDeposits: roundMoney(shift1.deposits + shift2.deposits),
    totalOutflows: roundMoney(shift1.totalOutflows + shift2.totalOutflows),
    totalExpectedCash,
    totalActualCash,
    totalDifference: roundMoney(shift1.difference + shift2.difference),
  };
}

function escapeCsv(val: string | number): string {
  let s = String(val ?? '');
  const trimmed = s.trim();
  const ltrimmed = s.trimStart();
  if (
    typeof val === 'string' &&
    ltrimmed &&
    /^[=+\-@\t\r]/.test(ltrimmed) &&
    !/^[+-]?\d+(\.\d+)?$/.test(trimmed)
  ) {
    s = `'${s}`;
  }
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildDailyCutCsv(
  cut: DailyCut,
  summary: DaySummary,
  orders: OrderRecord[],
  expenses: ExpenseRecord[],
): string {
  const rows: (string | number)[][] = [
    ['POS & DATA - CORTE DE CAJA DIARIO'],
    ['Sucursal', cut.branchName, 'Fecha', cut.date, 'Estado', cut.status.toUpperCase()],
    ['Responsable Turno 1', cut.shift1Manager || 'Sin asignar', 'Responsable Turno 2', cut.shift2Manager || 'Sin asignar'],
    [],
    ['RESUMEN POR TURNO', 'Turno 1', 'Turno 2', 'Total Dia'],
    ['Fondo Inicial', summary.shift1.openingFund, summary.shift2.openingFund, ''],
    ['Ventas Efectivo', summary.shift1.cashSales, summary.shift2.cashSales, summary.totalCashSales],
    ['Ventas Tarjeta', summary.shift1.cardSales, summary.shift2.cardSales, summary.totalCardSales],
    ['Ventas Transferencia', summary.shift1.transferSales, summary.shift2.transferSales, summary.totalTransferSales],
    ['Ventas Cupon', summary.shift1.couponSales, summary.shift2.couponSales, summary.totalCouponSales],
    ['Ventas Otros', summary.shift1.otherSales, summary.shift2.otherSales, summary.totalOtherSales],
    ['Total Ventas', summary.shift1.totalSales, summary.shift2.totalSales, summary.totalSales],
    ['Entradas y Reposiciones', summary.shift1.cashEntries, summary.shift2.cashEntries, summary.totalCashEntries],
    ['Compras y Gastos', summary.shift1.expenses, summary.shift2.expenses, summary.totalExpenses],
    ['Retiros Parciales', summary.shift1.withdrawals, summary.shift2.withdrawals, summary.totalWithdrawals],
    ['Depositos', summary.shift1.deposits, summary.shift2.deposits, summary.totalDeposits],
    ['Efectivo Esperado Teorico', summary.shift1.expectedCash, summary.shift2.expectedCash, summary.totalExpectedCash],
    ['Caja Final Real', summary.shift1.actualCash, summary.shift2.actualCash, summary.totalActualCash],
    ['Diferencia', summary.shift1.difference, summary.shift2.difference, summary.totalDifference],
    [],
    ['COMANDAS DEL DIA'],
    ['Folio', 'Hora', 'Turno', 'Detalle', 'Metodo de Pago', 'Importe'],
    ...orders.map((o) => [
      o.folio,
      o.time,
      `Turno ${o.shift}`,
      o.description || 'Venta de mostrador',
      formatOrderPaymentLabel(o),
      o.amount,
    ]),
    [],
    ['COMPRAS Y GASTOS DE CAJA'],
    ['Folio', 'Hora', 'Turno', 'Responsable', 'Categoria', 'Concepto', 'Nota', 'Importe'],
    ...expenses.map((e) => [
      e.folio,
      e.time,
      `Turno ${e.shift}`,
      e.managerName,
      e.category,
      e.concept,
      e.receiptNote || '',
      e.amount,
    ]),
  ];

  if (cut.observations.trim()) {
    rows.push([], ['OBSERVACIONES', cut.observations.trim()]);
  }

  return '\uFEFF' + rows.map((r) => r.map(escapeCsv).join(',')).join('\r\n');
}
