import {
  PAYMENT_METHOD_LABELS,
  type PurchaseOrderItemSnapshot,
  type PurchaseOrderRecord,
  type QuoteItemSnapshot,
  type QuoteRecord,
  type ReceivableRecord,
} from '../types/bizu';
import { formatCurrency } from './calculations';
import type { CustomerReceiptData } from '../components/CustomerSaleTicket';

/**
 * Normalizes a phone number for wa.me URLs (digits only).
 * If 10 digits (MX/US local), prepends country code 52 by default if none given.
 */
export function sanitizeWhatsAppPhone(rawPhone: string | undefined | null): string {
  const digits = String(rawPhone ?? '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `52${digits}`;
  return digits;
}

export function buildWhatsAppUrl(phone: string | undefined | null, message: string): string {
  const cleanPhone = sanitizeWhatsAppPhone(phone);
  const encoded = encodeURIComponent(message);
  return cleanPhone ? `https://wa.me/${cleanPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function formatSaleTicketWhatsApp(
  businessName: string,
  branchName: string,
  receipt: CustomerReceiptData,
): string {
  const meta = receipt.metadata;
  const lines: string[] = [
    `*${businessName.toUpperCase()}*`,
    branchName ? `Sucursal: ${branchName}` : '',
    `Ticket: *${receipt.folio}* · ${receipt.date} ${receipt.time}`,
    meta.customerName ? `Cliente: ${meta.customerName}` : '',
    '------------------------------',
    ...meta.items.map(
      (it) => `• ${it.qty}× ${it.name} — ${formatCurrency(it.lineTotal)}`,
    ),
    '------------------------------',
  ];
  if (meta.discountAmount > 0) {
    lines.push(`Descuento: -${formatCurrency(meta.discountAmount)}`);
  }
  if (meta.taxAmount && meta.taxAmount > 0) {
    lines.push(`Impuesto: ${formatCurrency(meta.taxAmount)}`);
  }
  lines.push(`*TOTAL: ${formatCurrency(meta.total)}*`);
  if (meta.paymentBreakdown.length > 0) {
    lines.push(
      `Pago: ${meta.paymentBreakdown
        .map((p) => `${PAYMENT_METHOD_LABELS[p.method] ?? p.method} ${formatCurrency(p.amount)}`)
        .join(' + ')}`,
    );
  }
  lines.push('', '¡Gracias por tu preferencia!');
  return lines.filter((l, i, arr) => l !== '' || arr[i - 1] !== '').join('\n');
}

export function formatQuoteWhatsApp(
  businessName: string,
  quote: QuoteRecord,
  items: QuoteItemSnapshot[],
): string {
  const lines: string[] = [
    `Hola *${quote.customerName}*, te compartimos tu cotización de *${businessName}*:`,
    `Folio: *${quote.folio}* · Fecha: ${quote.date}`,
    quote.validUntil ? `Vigencia hasta: ${quote.validUntil}` : '',
    '------------------------------',
    ...items.map((it) => `• ${it.qty}× ${it.name} — ${formatCurrency(it.lineTotal)}`),
    '------------------------------',
  ];
  if (quote.discountAmount > 0) {
    lines.push(`Descuento: -${formatCurrency(quote.discountAmount)}`);
  }
  if (quote.taxEnabled && quote.taxAmount > 0) {
    lines.push(`IVA (${quote.taxRate}%): ${formatCurrency(quote.taxAmount)}`);
  }
  lines.push(`*TOTAL COTIZADO: ${formatCurrency(quote.total)}*`);
  if (quote.notes) {
    lines.push(`Notas: ${quote.notes}`);
  }
  lines.push('', 'Quedamos atentos para confirmar tu pedido.');
  return lines.filter((l, i, arr) => l !== '' || arr[i - 1] !== '').join('\n');
}

export function formatReceivableReminderWhatsApp(
  businessName: string,
  rec: ReceivableRecord,
): string {
  const lines: string[] = [
    `Hola *${rec.customerName}*, te saludamos de *${businessName}*.`,
    `Te compartimos el estado de tu cuenta *${rec.folio}* (${rec.concept}):`,
    `• Monto original: ${formatCurrency(rec.totalAmount)}`,
    `• Abonado: ${formatCurrency(rec.paidAmount)}`,
    `• *Saldo pendiente: ${formatCurrency(rec.balance)}*`,
    rec.dueDate ? `• Fecha límite: ${rec.dueDate}` : '',
    '',
    '¡Muchas gracias por tu atención!',
  ];
  return lines.filter((l, i, arr) => l !== '' || arr[i - 1] !== '').join('\n');
}

export function formatPurchaseOrderWhatsApp(
  businessName: string,
  branchName: string,
  po: PurchaseOrderRecord,
  items: PurchaseOrderItemSnapshot[],
): string {
  const lines: string[] = [
    `Hola *${po.supplierName}*, te enviamos la Orden de Compra *${po.folio}* de *${businessName}* (${branchName}):`,
    `Fecha: ${po.date}`,
    '------------------------------',
    ...items.map(
      (it) =>
        `• ${it.qty} ${it.unit} × ${it.name}${it.unitCost > 0 ? ` (${formatCurrency(it.lineTotal)})` : ''}`,
    ),
    '------------------------------',
    po.totalCost > 0 ? `*Total estimado: ${formatCurrency(po.totalCost)}*` : '',
    po.notes ? `Notas: ${po.notes}` : '',
    '',
    'Por favor confírmanos disponibilidad y tiempo de entrega. ¡Gracias!',
  ];
  return lines.filter((l, i, arr) => l !== '' || arr[i - 1] !== '').join('\n');
}

export async function copyWhatsAppText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
