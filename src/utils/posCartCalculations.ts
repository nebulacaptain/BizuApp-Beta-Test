/**
 * Pure POS cart, discount, tax, and split-payment calculation helpers.
 * Extracted from PointOfSaleView.tsx so financial math is directly unit-testable.
 */

import { roundMoney } from './calculations';
import type { PosOrderModifierSnapshot, ServiceCourse } from '../types/bizu';

export interface TaxCalculationPreferences {
  taxEnabled: boolean;
  taxRatePercent: number;
  taxIncludedInPrice: boolean;
}

export interface CartTotalsResult {
  discountAmount: number;
  afterDiscount: number;
  taxAmount: number;
  total: number;
}

export function computeCartLineTotal(
  unitPrice: number,
  qty: number,
  modifiers: Pick<PosOrderModifierSnapshot, 'priceDelta'>[] = [],
): number {
  const safeQty = Math.max(0, Number.isFinite(qty) ? qty : 0);
  const baseUnit = Number.isFinite(unitPrice) ? unitPrice : 0;
  const modDelta = modifiers.reduce(
    (sum, m) => sum + (Number.isFinite(m.priceDelta) ? m.priceDelta : 0),
    0,
  );
  return roundMoney(Math.max(0, baseUnit + modDelta) * safeQty);
}

export function computeCartSubtotal(lines: { lineTotal: number }[]): number {
  return roundMoney(
    lines.reduce((acc, line) => acc + (Number.isFinite(line.lineTotal) ? line.lineTotal : 0), 0),
  );
}

export function buildCartLineSignature(
  productId: string,
  modifiers: PosOrderModifierSnapshot[],
  note: string,
  course?: ServiceCourse,
  seatNumber?: number,
): string {
  const modKey = modifiers
    .map((m) => `${m.groupName}:${m.optionName}`)
    .sort()
    .join('|');
  return `${productId}__${modKey}__${note.trim().toLowerCase()}__${course ?? '1er_tiempo'}__s${seatNumber ?? 1}`;
}

export function calcCartTaxAndTotal(
  subtotal: number,
  discountType: 'none' | 'percent' | 'amount',
  discountVal: number,
  preferences: TaxCalculationPreferences,
): CartTotalsResult {
  const safeSubtotal = roundMoney(Math.max(0, Number.isFinite(subtotal) ? subtotal : 0));
  const safeDiscountVal = Number.isFinite(discountVal) ? discountVal : 0;

  let discountAmount = 0;
  if (discountType === 'percent' && safeSubtotal > 0) {
    discountAmount = roundMoney((safeSubtotal * Math.min(100, Math.max(0, safeDiscountVal))) / 100);
  } else if (discountType === 'amount' && safeSubtotal > 0) {
    discountAmount = roundMoney(Math.min(safeSubtotal, Math.max(0, safeDiscountVal)));
  }

  const afterDiscount = roundMoney(Math.max(0, safeSubtotal - discountAmount));
  let taxAmount = 0;
  let total = afterDiscount;

  if (preferences.taxEnabled && preferences.taxRatePercent > 0 && afterDiscount > 0) {
    const rate = preferences.taxRatePercent / 100;
    if (preferences.taxIncludedInPrice) {
      taxAmount = roundMoney(afterDiscount - afterDiscount / (1 + rate));
      total = afterDiscount;
    } else {
      taxAmount = roundMoney(afterDiscount * rate);
      total = roundMoney(afterDiscount + taxAmount);
    }
  }

  return { discountAmount, afterDiscount, taxAmount, total };
}

export function computeSplitPaymentBalance(params: {
  totalDue: number;
  cashTendered: number;
  otherPaid: number;
}): {
  paidTotal: number;
  remainingDue: number;
  changeDue: number;
} {
  const due = roundMoney(Math.max(0, Number.isFinite(params.totalDue) ? params.totalDue : 0));
  const cash = roundMoney(Math.max(0, Number.isFinite(params.cashTendered) ? params.cashTendered : 0));
  const other = roundMoney(Math.max(0, Number.isFinite(params.otherPaid) ? params.otherPaid : 0));
  const paidTotal = roundMoney(cash + other);
  const remainingDue = roundMoney(Math.max(0, due - paidTotal));
  const changeDue = roundMoney(Math.max(0, paidTotal - due));
  return { paidTotal, remainingDue, changeDue };
}

export interface RefundOrderItemLike {
  productId?: string;
  name: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
}

export interface OrderRefundableState {
  items: {
    productId?: string;
    name: string;
    qty: number;
    unitPrice: number;
    lineTotal: number;
  }[];
  total: number;
  orderPaidTotal: number;
  alreadyRefunded: number;
  remainingRefundable: number;
  exceedsRemaining: boolean;
}

export function computeOrderRefundableState(params: {
  orderAmount: number;
  posMeta: { subtotal: number; total: number; items: RefundOrderItemLike[] } | null;
  priorRefundsTotal: number;
  returnQtys: Record<number, number>;
  manualAmount?: number;
  fallbackDescription: string;
}): OrderRefundableState {
  const cleanOrderAmt = roundMoney(Math.max(0, Number(params.orderAmount) || 0));
  const metaTotal =
    params.posMeta && Number.isFinite(params.posMeta.total) && params.posMeta.total > 0
      ? roundMoney(params.posMeta.total)
      : 0;
  const orderPaidTotal = metaTotal > 0 ? roundMoney(Math.max(cleanOrderAmt, metaTotal)) : cleanOrderAmt;
  const alreadyRefunded = roundMoney(Math.max(0, Number(params.priorRefundsTotal) || 0));
  const remainingRefundable = roundMoney(Math.max(0, orderPaidTotal - alreadyRefunded));

  if (params.posMeta && params.posMeta.items.length > 0) {
    const metaSub =
      Number.isFinite(params.posMeta.subtotal) && params.posMeta.subtotal > 0
        ? roundMoney(params.posMeta.subtotal)
        : roundMoney(params.posMeta.items.reduce((sum, it) => sum + (it.lineTotal || 0), 0));
    const effectiveRatio = metaSub > 0 && orderPaidTotal > 0 ? orderPaidTotal / metaSub : 1;

    const items: OrderRefundableState['items'] = [];
    params.posMeta.items.forEach((it, idx) => {
      const requested = params.returnQtys[idx] ?? 0;
      if (requested <= 0 || it.qty <= 0) return;
      const safeQty = Math.min(it.qty, requested);
      const rawSubtotalPortion = (it.lineTotal * safeQty) / it.qty;
      const scaledLineTotal = roundMoney(Math.max(0, rawSubtotalPortion * effectiveRatio));
      const scaledUnitPrice = roundMoney(scaledLineTotal / safeQty);
      items.push({
        ...(it.productId ? { productId: it.productId } : {}),
        name: it.name,
        qty: safeQty,
        unitPrice: scaledUnitPrice,
        lineTotal: scaledLineTotal,
      });
    });

    const rawTotal = roundMoney(items.reduce((sum, it) => sum + it.lineTotal, 0));
    const diff = roundMoney(rawTotal - remainingRefundable);
    const exceedsRemaining = rawTotal > remainingRefundable + 0.02;
    let total = rawTotal;
    if (!exceedsRemaining && diff > 0 && diff <= 0.02 && items.length > 0) {
      // Absorb 1-2 cent rounding drift into the last refunded item so total stays <= remainingRefundable
      const last = items[items.length - 1];
      last.lineTotal = roundMoney(Math.max(0, last.lineTotal - diff));
      last.unitPrice = roundMoney(last.lineTotal / last.qty);
      total = roundMoney(items.reduce((sum, it) => sum + it.lineTotal, 0));
    }

    return {
      items,
      total,
      orderPaidTotal,
      alreadyRefunded,
      remainingRefundable,
      exceedsRemaining,
    };
  }

  const parsedManual = Number(params.manualAmount ?? 0);
  if (Number.isFinite(parsedManual) && parsedManual > 0) {
    const requestedTotal = roundMoney(parsedManual);
    const exceedsRemaining = requestedTotal > remainingRefundable + 0.01;
    const bounded = Math.min(remainingRefundable, requestedTotal);
    const items =
      bounded >= 0.01
        ? [
            {
              name: params.fallbackDescription || 'Devolución parcial',
              qty: 1,
              unitPrice: bounded,
              lineTotal: bounded,
            },
          ]
        : [];
    return {
      items,
      total: bounded,
      orderPaidTotal,
      alreadyRefunded,
      remainingRefundable,
      exceedsRemaining,
    };
  }

  return {
    items: [],
    total: 0,
    orderPaidTotal,
    alreadyRefunded,
    remainingRefundable,
    exceedsRemaining: false,
  };
}
