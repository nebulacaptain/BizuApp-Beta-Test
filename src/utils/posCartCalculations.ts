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
