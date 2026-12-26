import type {
  Branch,
  CfdiInvoiceRecord,
  CustomerRecord,
  DeliveryOrderRecord,
  OrderRecord,
  QuoteRecord,
  ReceivableRecord,
} from '../types/bizu';
import { formatCurrency, roundMoney } from './calculations';
import { escapeHtml, serializeCsv } from './printHtmlFrame';

export interface CustomerCrmProfile {
  customer: CustomerRecord;
  branchName: string;
  tagsList: string[];
  hasFiscalProfile: boolean;
  linkedReceivables: ReceivableRecord[];
  pendingReceivableBalance: number;
  linkedQuotes: QuoteRecord[];
  linkedCfdi: CfdiInvoiceRecord[];
  linkedDelivery: DeliveryOrderRecord[];
  linkedOrders: OrderRecord[];
  totalCfdiAmount: number;
  totalDeliveryAmount: number;
}

export interface SatCustomerAutofill {
  rfcReceptor: string;
  razonSocial: string;
  codigoPostal: string;
  regimenFiscal: string;
  usoCfdi: string;
  noteHint: string;
}

export function mapCustomerToSatAutofill(customer: CustomerRecord): SatCustomerAutofill {
  const rfc = (customer.rfc || '').trim().toUpperCase();
  const razon = (customer.razonSocial || customer.name || '').trim().toUpperCase();
  const cp = (customer.codigoPostal || '').replace(/[^0-9]/g, '').slice(0, 5);
  const isGeneric = rfc === 'XAXX010101000' || rfc === 'XEXX010101000';
  return {
    rfcReceptor: rfc,
    razonSocial: razon,
    codigoPostal: cp,
    regimenFiscal: isGeneric ? '616' : customer.regimenFiscal || '616',
    usoCfdi: isGeneric ? 'S01' : customer.usoCfdi || 'G03',
    noteHint: [customer.email ? `Email: ${customer.email}` : '', customer.phone ? `Tel: ${customer.phone}` : '']
      .filter(Boolean)
      .join(' · '),
  };
}

function normalizeMatchKey(val: string | undefined): string {
  return String(val ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function normalizePhoneDigits(val: string | undefined): string {
  return String(val ?? '').replace(/\D+/g, '');
}

export function buildCustomerCrmProfiles(params: {
  customers: CustomerRecord[];
  branches: Branch[];
  receivables: ReceivableRecord[];
  quotes: QuoteRecord[];
  cfdiInvoices: CfdiInvoiceRecord[];
  deliveryOrders: DeliveryOrderRecord[];
  orders?: OrderRecord[];
}): CustomerCrmProfile[] {
  const { customers, branches, receivables, quotes, cfdiInvoices, deliveryOrders, orders = [] } = params;
  const branchMap = new Map<string, string>(branches.map((b) => [b.id, b.name]));

  return customers
    .slice()
    .sort((a, b) => Number(b.active) - Number(a.active) || b.totalSpent - a.totalSpent || a.name.localeCompare(b.name, 'es'))
    .map((customer) => {
      const nameKey = normalizeMatchKey(customer.name);
      const phoneKey = normalizePhoneDigits(customer.phone);
      const rfcKey = normalizeMatchKey(customer.rfc);
      const razonKey = normalizeMatchKey(customer.razonSocial);

      const linkedReceivables = receivables.filter(
        (r) =>
          r.customerId === customer.id ||
          (nameKey && normalizeMatchKey(r.customerName) === nameKey) ||
          (phoneKey.length >= 7 && normalizePhoneDigits(r.customerPhone) === phoneKey),
      );

      const pendingReceivableBalance = roundMoney(
        linkedReceivables
          .filter((r) => r.status !== 'pagada')
          .reduce((sum, r) => sum + (r.balance || 0), 0),
      );

      const linkedQuotes = quotes.filter(
        (q) =>
          q.customerId === customer.id ||
          (nameKey && normalizeMatchKey(q.customerName) === nameKey) ||
          (phoneKey.length >= 7 && normalizePhoneDigits(q.customerPhone) === phoneKey),
      );

      const linkedCfdi = cfdiInvoices.filter(
        (c) =>
          (rfcKey.length >= 12 && normalizeMatchKey(c.rfcReceptor) === rfcKey) ||
          (razonKey && normalizeMatchKey(c.razonSocial) === razonKey) ||
          (nameKey && normalizeMatchKey(c.razonSocial) === nameKey),
      );

      const linkedDelivery = deliveryOrders.filter(
        (d) =>
          (phoneKey.length >= 7 && normalizePhoneDigits(d.customerPhone) === phoneKey) ||
          (nameKey && normalizeMatchKey(d.customerName) === nameKey),
      );

      const linkedOrders =
        nameKey.length >= 3
          ? orders.filter(
              (o) =>
                normalizeMatchKey(o.accountName).includes(nameKey) ||
                normalizeMatchKey(o.description).includes(nameKey),
            )
          : [];

      const tagsList = String(customer.tags ?? '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      const hasFiscalProfile = Boolean(customer.rfc && customer.rfc.trim().length >= 12);

      return {
        customer,
        branchName:
          customer.branchId && customer.branchId !== 'all'
            ? branchMap.get(customer.branchId) ?? 'Sucursal'
            : 'Todas las sucursales',
        tagsList,
        hasFiscalProfile,
        linkedReceivables,
        pendingReceivableBalance,
        linkedQuotes,
        linkedCfdi,
        linkedDelivery,
        linkedOrders,
        totalCfdiAmount: roundMoney(
          linkedCfdi.filter((c) => c.status !== 'cancelada').reduce((s, c) => s + (c.total || 0), 0),
        ),
        totalDeliveryAmount: roundMoney(
          linkedDelivery.filter((d) => d.status !== 'cancelado').reduce((s, d) => s + (d.subtotal || 0), 0),
        ),
      };
    });
}

export function buildCustomerCrmCsv(profiles: CustomerCrmProfile[]): string {
  const headers = [
    'ID',
    'Nombre',
    'Estado',
    'Sucursal',
    'Teléfono',
    'Correo',
    'Cumpleaños',
    'Etiquetas',
    'Referencia / Domicilio',
    'Visitas',
    'Total Gastado',
    'Puntos Lealtad',
    'Saldo a Favor',
    'Saldo Crédito Pendiente',
    'Cotizaciones',
    'Facturas SAT',
    'Pedidos Delivery',
    'RFC',
    'Razón Social',
    'C.P.',
    'Régimen Fiscal',
    'Uso CFDI',
    'Notas',
  ];

  const rows = profiles.map((p) => {
    const c = p.customer;
    return [
      c.id,
      c.name,
      c.active ? 'ACTIVO' : 'INACTIVO',
      p.branchName,
      c.phone || '',
      c.email ?? '',
      c.birthday ?? '',
      c.tags ?? '',
      c.reference || '',
      c.visitsCount || 0,
      roundMoney(c.totalSpent || 0),
      roundMoney(c.loyaltyPoints ?? 0),
      roundMoney(c.storeCreditBalance ?? 0),
      p.pendingReceivableBalance,
      p.linkedQuotes.length,
      p.linkedCfdi.length,
      p.linkedDelivery.length,
      c.rfc ?? '',
      c.razonSocial ?? '',
      c.codigoPostal ?? '',
      c.regimenFiscal ?? '',
      c.usoCfdi ?? '',
      c.notes || '',
    ];
  });

  return serializeCsv(headers, rows);
}

const CRM_PRINT_CSS = `
  @page { size: letter; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #111827; margin: 0; font-size: 10.5px; line-height: 1.45; }
  .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #111827; padding-bottom: 10px; margin-bottom: 14px; }
  .brand { font-size: 17px; font-weight: 800; }
  .sub { color: #4B5563; font-size: 10.5px; }
  .meta { text-align: right; font-size: 9.5px; color: #4B5563; }
  h2 { font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #374151; border-bottom: 1px solid #D1D5DB; padding-bottom: 4px; margin: 14px 0 8px; }
  .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px 16px; }
  .field { border-bottom: 1px dotted #E5E7EB; padding-bottom: 4px; }
  .label { font-size: 9px; text-transform: uppercase; color: #6B7280; display: block; }
  .value { font-size: 11px; font-weight: 600; color: #111827; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th, td { border: 1px solid #D1D5DB; padding: 5px 6px; text-align: left; font-size: 9.5px; }
  th { background: #F3F4F6; font-weight: 700; text-transform: uppercase; font-size: 8.5px; color: #374151; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .footer { margin-top: 18px; font-size: 9px; color: #6B7280; text-align: center; }
`;

export function buildCustomerCrmDirectoryPrintHtml(params: {
  businessName: string;
  branchName: string;
  profiles: CustomerCrmProfile[];
}): string {
  const { businessName, branchName, profiles } = params;
  const generatedAt = new Date().toLocaleString('es-MX');
  const rowsHtml = profiles
    .map(
      (p, idx) => `<tr>
        <td>${idx + 1}</td>
        <td><strong>${escapeHtml(p.customer.name)}</strong><br/><span style="color:#6B7280;">${escapeHtml(p.customer.email || p.customer.reference || '')}</span></td>
        <td>${escapeHtml(p.customer.phone || '—')}</td>
        <td>${escapeHtml(p.customer.rfc || '—')}</td>
        <td class="num">${p.customer.visitsCount}</td>
        <td class="num">${escapeHtml(formatCurrency(p.customer.totalSpent || 0))}</td>
        <td class="num">${roundMoney(p.customer.loyaltyPoints ?? 0)}</td>
        <td class="num">${escapeHtml(formatCurrency(p.pendingReceivableBalance))}</td>
      </tr>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Directorio CRM de Clientes · ${escapeHtml(businessName)}</title>
  <style>${CRM_PRINT_CSS}</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">${escapeHtml(businessName)}</div>
      <div class="sub">Directorio Unificado de Clientes (CRM) · Sucursal ${escapeHtml(branchName)}</div>
    </div>
    <div class="meta">
      <div><strong>Total clientes:</strong> ${profiles.length}</div>
      <div>Emitido: ${escapeHtml(generatedAt)}</div>
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th>#</th>
        <th>Cliente</th>
        <th>Teléfono</th>
        <th>RFC</th>
        <th class="num">Visitas</th>
        <th class="num">Total gastado</th>
        <th class="num">Puntos</th>
        <th class="num">Saldo crédito</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="footer">POS &amp; Data · Directorio Unificado de Clientes (CRM)</div>
</body>
</html>`;
}

export function buildCustomerDossierPrintHtml(params: {
  businessName: string;
  branchName: string;
  profile: CustomerCrmProfile;
}): string {
  const { businessName, branchName, profile } = params;
  const c = profile.customer;
  const generatedAt = new Date().toLocaleString('es-MX');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Ficha de Cliente · ${escapeHtml(c.name)}</title>
  <style>${CRM_PRINT_CSS}</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">${escapeHtml(businessName)}</div>
      <div class="sub">Ficha CRM de Cliente · Sucursal ${escapeHtml(branchName)}</div>
    </div>
    <div class="meta">
      <div><strong>ID:</strong> ${escapeHtml(c.id)}</div>
      <div>Emitido: ${escapeHtml(generatedAt)}</div>
    </div>
  </div>

  <h2>1. Contacto y Perfil</h2>
  <div class="grid">
    <div class="field"><span class="label">Nombre</span><span class="value">${escapeHtml(c.name)}</span></div>
    <div class="field"><span class="label">Teléfono</span><span class="value">${escapeHtml(c.phone || '—')}</span></div>
    <div class="field"><span class="label">Correo electrónico</span><span class="value">${escapeHtml(c.email || '—')}</span></div>
    <div class="field"><span class="label">Cumpleaños</span><span class="value">${escapeHtml(c.birthday || '—')}</span></div>
    <div class="field"><span class="label">Referencia / Dirección</span><span class="value">${escapeHtml(c.reference || '—')}</span></div>
    <div class="field"><span class="label">Etiquetas</span><span class="value">${escapeHtml(c.tags || '—')}</span></div>
  </div>

  <h2>2. Datos Fiscales SAT (CFDI 4.0)</h2>
  <div class="grid">
    <div class="field"><span class="label">RFC</span><span class="value">${escapeHtml(c.rfc || '—')}</span></div>
    <div class="field"><span class="label">Razón Social</span><span class="value">${escapeHtml(c.razonSocial || '—')}</span></div>
    <div class="field"><span class="label">Código Postal</span><span class="value">${escapeHtml(c.codigoPostal || '—')}</span></div>
    <div class="field"><span class="label">Régimen / Uso CFDI</span><span class="value">${escapeHtml(c.regimenFiscal || '—')} / ${escapeHtml(c.usoCfdi || '—')}</span></div>
  </div>

  <h2>3. Resumen 360° de Consumo</h2>
  <div class="grid">
    <div class="field"><span class="label">Visitas acumuladas</span><span class="value">${c.visitsCount}</span></div>
    <div class="field"><span class="label">Total gastado</span><span class="value">${escapeHtml(formatCurrency(c.totalSpent || 0))}</span></div>
    <div class="field"><span class="label">Puntos de lealtad</span><span class="value">${roundMoney(c.loyaltyPoints ?? 0)} pts</span></div>
    <div class="field"><span class="label">Saldo a favor</span><span class="value">${escapeHtml(formatCurrency(c.storeCreditBalance ?? 0))}</span></div>
    <div class="field"><span class="label">Crédito / fiado pendiente</span><span class="value">${escapeHtml(formatCurrency(profile.pendingReceivableBalance))} (${profile.linkedReceivables.length} cuentas)</span></div>
    <div class="field"><span class="label">Cotizaciones / CFDI / Delivery</span><span class="value">${profile.linkedQuotes.length} cot. · ${profile.linkedCfdi.length} CFDI · ${profile.linkedDelivery.length} delivery</span></div>
  </div>

  <div class="field" style="margin-top:10px;">
    <span class="label">Notas</span>
    <span class="value">${escapeHtml(c.notes || 'Sin observaciones.')}</span>
  </div>
  <div class="footer">POS &amp; Data · Ficha 360° de Cliente</div>
</body>
</html>`;
}
