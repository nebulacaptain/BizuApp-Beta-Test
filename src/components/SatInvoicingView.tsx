import React, { useEffect, useMemo, useState } from 'react';
import {
  Copy,
  Download,
  FileCheck2,
  FileCode2,
  FileText,
  Plus,
  QrCode,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  CFDI_STATUS_LABELS,
  LIMITS,
  SAT_FORMA_PAGO_CATALOG,
  SAT_REGIMEN_CATALOG,
  SAT_USO_CFDI_CATALOG,
  type Branch,
  type CfdiInvoiceRecord,
  type CfdiStatus,
  type CustomerRecord,
  type OrderRecord,
} from '../types/bizu';
import type { AppPreferences } from '../utils/appPreferences';
import {
  formatCurrency,
  formatDateShortEs,
  getTodayIsoDate,
  roundMoney,
} from '../utils/calculations';
import { mapCustomerToSatAutofill } from '../utils/customerCrmExport';
import {
  buildCfdiPrintableHtml,
  buildXmlFromRecord,
  stampCfdiInvoice,
  triggerDownloadTextFile,
  validateCfdi40Data,
} from '../services/pacService';

interface SatInvoicingViewProps {
  activeBranch: Branch;
  cfdiInvoices: CfdiInvoiceRecord[];
  recentOrders: OrderRecord[];
  customers?: CustomerRecord[];
  preselectedCustomer?: CustomerRecord | null;
  onClearPreselectedCustomer?: () => void;
  preferences: AppPreferences;
  onPreferencesChange: (next: AppPreferences) => void;
  onCreateCfdi: (params: {
    branchId: string;
    folio: string;
    ticketFolio: string;
    date: string;
    rfcReceptor: string;
    razonSocial: string;
    regimenFiscal: string;
    codigoPostal: string;
    usoCfdi: string;
    formaPago: string;
    metodoPago: 'PUE' | 'PPD';
    subtotal: number;
    taxAmount: number;
    total: number;
    notes: string;
  }) => Promise<void>;
  onUpdateCfdi: (
    invoice: CfdiInvoiceRecord,
    updates: Partial<{ status: CfdiStatus; uuidFiscal: string; notes: string }>
  ) => Promise<void>;
  onDeleteCfdi: (invoiceId: string) => Promise<void>;
  onOpenSelfInvoicePortal?: () => void;
}

function getNextCfdiFolio(items: { folio: string }[]): string {
  let maxNum = 0;
  for (const it of items) {
    const m = it.folio.match(/(\d+)$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `FAC-${String(maxNum + 1).padStart(3, '0')}`;
}

function mapPaymentMethodToSatForma(method: string): string {
  switch (method) {
    case 'efectivo':
      return '01';
    case 'transferencia':
      return '03';
    case 'tarjeta':
      return '04';
    default:
      return '99';
  }
}

export function SatInvoicingView({
  activeBranch,
  cfdiInvoices,
  recentOrders,
  customers = [],
  preselectedCustomer = null,
  onClearPreselectedCustomer,
  preferences,
  onPreferencesChange,
  onCreateCfdi,
  onUpdateCfdi,
  onDeleteCfdi,
  onOpenSelfInvoicePortal,
}: SatInvoicingViewProps) {
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [ticketFolio, setTicketFolio] = useState('');
  const [rfcReceptor, setRfcReceptor] = useState('');
  const [razonSocial, setRazonSocial] = useState('');
  const [regimenFiscal, setRegimenFiscal] = useState('616');
  const [codigoPostal, setCodigoPostal] = useState('');
  const [usoCfdi, setUsoCfdi] = useState('G03');
  const [formaPago, setFormaPago] = useState('01');
  const [metodoPago, setMetodoPago] = useState<'PUE' | 'PPD'>('PUE');
  const [totalInput, setTotalInput] = useState('');
  const [taxRatePct, setTaxRatePct] = useState('16');
  const [cfdiNotes, setCfdiNotes] = useState('');
  const [cfdiBusy, setCfdiBusy] = useState(false);

  const [statusFilter, setStatusFilter] = useState<'all' | CfdiStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [stampTargetId, setStampTargetId] = useState<string | null>(null);
  const [stampUuid, setStampUuid] = useState('');
  const [pacStampingId, setPacStampingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const showFeedback = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const cfdiAmounts = useMemo(() => {
    const total = roundMoney(Math.max(0, parseFloat(totalInput) || 0));
    const rate = Math.max(0, Math.min(50, parseFloat(taxRatePct) || 0)) / 100;
    const subtotal = rate > 0 ? roundMoney(total / (1 + rate)) : total;
    const taxAmount = roundMoney(total - subtotal);
    return { subtotal, taxAmount, total };
  }, [totalInput, taxRatePct]);

  const stats = useMemo(() => {
    const pending = cfdiInvoices.filter((i) => i.status === 'pendiente').length;
    const stamped = cfdiInvoices.filter((i) => i.status === 'timbrada').length;
    const totalBilled = roundMoney(
      cfdiInvoices
        .filter((i) => i.status !== 'cancelada')
        .reduce((acc, i) => acc + i.total, 0)
    );
    return { total: cfdiInvoices.length, pending, stamped, totalBilled };
  }, [cfdiInvoices]);

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cfdiInvoices.filter((inv) => {
      if (statusFilter !== 'all' && inv.status !== statusFilter) return false;
      if (q) {
        const hay = `${inv.folio} ${inv.rfcReceptor} ${inv.razonSocial} ${inv.ticketFolio} ${inv.uuidFiscal}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [cfdiInvoices, statusFilter, searchQuery]);

  const applyCustomerToForm = (customer: CustomerRecord) => {
    const mapped = mapCustomerToSatAutofill(customer);
    if (mapped.rfcReceptor) setRfcReceptor(mapped.rfcReceptor);
    if (mapped.razonSocial) setRazonSocial(mapped.razonSocial);
    if (mapped.codigoPostal) setCodigoPostal(mapped.codigoPostal);
    setRegimenFiscal(mapped.regimenFiscal);
    setUsoCfdi(mapped.usoCfdi);
    if (mapped.noteHint) setCfdiNotes(mapped.noteHint);
    showFeedback(
      'ok',
      `Datos fiscales cargados desde CRM (${customer.name}${mapped.rfcReceptor ? ` · ${mapped.rfcReceptor}` : ''}).`,
    );
  };

  useEffect(() => {
    if (!preselectedCustomer) return;
    applyCustomerToForm(preselectedCustomer);
    onClearPreselectedCustomer?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectedCustomer?.id]);

  const handleLoadFromCustomer = (customerId: string) => {
    const customer = customers.find((c) => c.id === customerId);
    if (!customer) return;
    applyCustomerToForm(customer);
  };

  const handleLoadFromOrder = (orderId: string) => {
    const order = recentOrders.find((o) => o.id === orderId);
    if (!order) return;
    setTicketFolio(order.folio);
    setTotalInput(String(order.amount));
    setFormaPago(mapPaymentMethodToSatForma(order.paymentMethod));
    showFeedback('ok', `Datos de venta ${order.folio} (${formatCurrency(order.amount)}) cargados.`);
  };

  const handleCreateCfdi = async (e: React.FormEvent) => {
    e.preventDefault();
    const rfc = rfcReceptor.trim().toUpperCase();
    const validation = validateCfdi40Data({
      rfcReceptor: rfc,
      razonSocial,
      codigoPostal,
      regimenFiscal,
      usoCfdi,
      formaPago,
      total: cfdiAmounts.total,
    });
    if (!validation.valid) {
      showFeedback('err', validation.errors[0]);
      return;
    }
    setCfdiBusy(true);
    try {
      await onCreateCfdi({
        branchId: activeBranch.id,
        folio: getNextCfdiFolio(cfdiInvoices),
        ticketFolio: ticketFolio.trim().toUpperCase(),
        date: getTodayIsoDate(),
        rfcReceptor: rfc,
        razonSocial: razonSocial.trim().toUpperCase(),
        regimenFiscal,
        codigoPostal: codigoPostal.trim(),
        usoCfdi,
        formaPago,
        metodoPago,
        subtotal: cfdiAmounts.subtotal,
        taxAmount: cfdiAmounts.taxAmount,
        total: cfdiAmounts.total,
        notes: cfdiNotes.trim(),
      });
      setTicketFolio('');
      setRfcReceptor('');
      setRazonSocial('');
      setCodigoPostal('');
      setTotalInput('');
      setCfdiNotes('');
      showFeedback('ok', 'Solicitud CFDI 4.0 guardada y lista para timbrar o exportar.');
    } catch (err) {
      showFeedback('err', err instanceof Error ? err.message : 'Error al registrar CFDI 4.0.');
    } finally {
      setCfdiBusy(false);
    }
  };

  const handleDownloadCfdiJson = (inv: CfdiInvoiceRecord) => {
    const payload = {
      Version: '4.0',
      Serie: 'BIZU',
      Folio: inv.folio,
      Fecha: `${inv.date}T12:00:00`,
      FormaPago: inv.formaPago,
      MetodoPago: inv.metodoPago,
      Moneda: 'MXN',
      TipoDeComprobante: 'I',
      Exportacion: '01',
      LugarExpedicion: preferences.cfdiIssuerCp || '00000',
      Emisor: {
        Rfc: preferences.cfdiIssuerRfc || 'XAXX010101000',
        Nombre: (preferences.cfdiIssuerName || preferences.businessName).toUpperCase(),
        RegimenFiscal: preferences.cfdiIssuerRegimen || '612',
      },
      Receptor: {
        Rfc: inv.rfcReceptor,
        Nombre: inv.razonSocial,
        DomicilioFiscalReceptor: inv.codigoPostal,
        RegimenFiscalReceptor: inv.regimenFiscal,
        UsoCFDI: inv.usoCfdi,
      },
      SubTotal: inv.subtotal,
      Impuestos: { TotalImpuestosTrasladados: inv.taxAmount },
      Total: inv.total,
      ReferenciaTicket: inv.ticketFolio,
      UUID: inv.uuidFiscal || null,
      Notas: inv.notes,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `CFDI40_${inv.folio}_${inv.rfcReceptor}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showFeedback('ok', `Archivo JSON CFDI 4.0 descargado (${inv.folio}).`);
  };

  const handleStampWithPac = async (inv: CfdiInvoiceRecord) => {
    setPacStampingId(inv.id);
    try {
      const taxRate =
        inv.subtotal > 0 ? Math.round((inv.taxAmount / inv.subtotal) * 10000) / 100 : 16;
      const res = await stampCfdiInvoice(
        {
          folio: inv.folio,
          ticketFolio: inv.ticketFolio,
          date: inv.date,
          issuer: {
            rfc: preferences.cfdiIssuerRfc || 'XAXX010101000',
            name: (preferences.cfdiIssuerName || preferences.businessName).toUpperCase(),
            regimen: preferences.cfdiIssuerRegimen || '626',
            cp: preferences.cfdiIssuerCp || '06600',
          },
          receiver: {
            rfc: inv.rfcReceptor,
            razonSocial: inv.razonSocial,
            regimenFiscal: inv.regimenFiscal,
            codigoPostal: inv.codigoPostal,
            usoCfdi: inv.usoCfdi,
          },
          payment: {
            formaPago: inv.formaPago,
            metodoPago: inv.metodoPago,
          },
          amounts: {
            subtotal: inv.subtotal,
            taxAmount: inv.taxAmount,
            total: inv.total,
            taxRatePercent: taxRate,
          },
        },
        preferences.pacConfig,
      );
      await onUpdateCfdi(inv, {
        status: 'timbrada',
        uuidFiscal: res.uuid,
      });
      showFeedback('ok', res.message);
    } catch (err) {
      showFeedback('err', err instanceof Error ? err.message : 'No se pudo timbrar el CFDI.');
    } finally {
      setPacStampingId(null);
    }
  };

  const handleDownloadXml = (inv: CfdiInvoiceRecord) => {
    const xml = buildXmlFromRecord(
      inv,
      {
        rfc: preferences.cfdiIssuerRfc || 'XAXX010101000',
        name: (preferences.cfdiIssuerName || preferences.businessName).toUpperCase(),
        regimen: preferences.cfdiIssuerRegimen || '626',
        cp: preferences.cfdiIssuerCp || '06600',
      },
      preferences.pacConfig,
    );
    triggerDownloadTextFile(xml, `CFDI40_${inv.folio}_${inv.rfcReceptor}.xml`, 'application/xml;charset=utf-8');
    showFeedback('ok', `XML CFDI 4.0 descargado (${inv.folio}).`);
  };

  const handleDownloadPdfHtml = (inv: CfdiInvoiceRecord) => {
    const html = buildCfdiPrintableHtml({
      folio: inv.folio,
      ticketFolio: inv.ticketFolio,
      date: inv.date,
      uuid: inv.uuidFiscal || 'PENDIENTE-DE-TIMBRADO',
      isSandbox: preferences.pacConfig.sandboxMode,
      issuer: {
        rfc: preferences.cfdiIssuerRfc || 'XAXX010101000',
        name: (preferences.cfdiIssuerName || preferences.businessName).toUpperCase(),
        regimen: preferences.cfdiIssuerRegimen || '626',
        cp: preferences.cfdiIssuerCp || '06600',
      },
      receiver: {
        rfc: inv.rfcReceptor,
        razonSocial: inv.razonSocial,
        regimenFiscal: inv.regimenFiscal,
        codigoPostal: inv.codigoPostal,
        usoCfdi: inv.usoCfdi,
      },
      formaPago: inv.formaPago,
      metodoPago: inv.metodoPago,
      subtotal: inv.subtotal,
      taxAmount: inv.taxAmount,
      total: inv.total,
    });
    triggerDownloadTextFile(html, `CFDI40_${inv.folio}_${inv.rfcReceptor}.html`, 'text/html;charset=utf-8');
    showFeedback('ok', `Comprobante imprimible PDF/HTML descargado (${inv.folio}).`);
  };

  const handleCopyCfdiSummary = async (inv: CfdiInvoiceRecord) => {
    const text = [
      `*FACTURACIÓN CFDI 4.0 · ${inv.folio}*`,
      `Estado: ${CFDI_STATUS_LABELS[inv.status]}`,
      `Emisor: ${preferences.cfdiIssuerName || preferences.businessName} (${preferences.cfdiIssuerRfc || 'Sin RFC'})`,
      `Receptor: ${inv.razonSocial}`,
      `RFC: ${inv.rfcReceptor} · CP: ${inv.codigoPostal}`,
      `Régimen: ${inv.regimenFiscal} · Uso CFDI: ${inv.usoCfdi}`,
      `Pago: ${inv.formaPago} (${inv.metodoPago})`,
      `Subtotal: ${formatCurrency(inv.subtotal)} · IVA: ${formatCurrency(inv.taxAmount)} · *Total: ${formatCurrency(inv.total)}*`,
      inv.uuidFiscal ? `UUID SAT: ${inv.uuidFiscal}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      showFeedback('ok', 'Datos fiscales CFDI 4.0 copiados al portapapeles.');
    } catch {
      showFeedback('err', 'No se pudo copiar al portapapeles.');
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0">
      {/* Header */}
      <div className="bizu-card p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-lg sm:text-xl font-bold text-[var(--text-primary)] flex items-center gap-2">
              <FileCheck2 className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
              <span>Facturación Electrónica SAT (CFDI 4.0)</span>
            </h1>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Timbrado con {preferences.pacConfig.provider === 'facturapi' ? 'Facturapi' : 'Finkok'} (
              {preferences.pacConfig.sandboxMode ? 'Modo Sandbox activo' : 'Producción SAT'}), descarga de XML/PDF y portal público /autofactura por QR.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onPreferencesChange({
                  ...preferences,
                  pacConfig: {
                    ...preferences.pacConfig,
                    sandboxMode: !preferences.pacConfig.sandboxMode,
                  },
                })
              }
              className={`px-2.5 py-1.5 text-xs font-bold rounded-md border cursor-pointer ${
                preferences.pacConfig.sandboxMode
                  ? 'bg-[var(--status-warn-bg)] text-[var(--status-warn)] border-[var(--status-warn-border)]'
                  : 'bg-[var(--status-ok-bg)] text-[var(--status-ok)] border-[var(--status-ok-border)]'
              }`}
              title="Cambiar entre modo Sandbox (pruebas) y Producción Facturapi"
            >
              {preferences.pacConfig.sandboxMode ? 'PAC: Sandbox' : 'PAC: Producción'}
            </button>
            {onOpenSelfInvoicePortal && (
              <button
                type="button"
                onClick={onOpenSelfInvoicePortal}
                className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
                <span>Abrir Portal /autofactura</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
          <div className="p-2.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
            <div className="text-[11px] text-[var(--text-muted)] font-semibold">Total Registros</div>
            <div className="font-mono-num text-lg font-bold text-[var(--text-primary)]">
              {stats.total}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
            <div className="text-[11px] text-[var(--text-muted)] font-semibold">Pendientes</div>
            <div className="font-mono-num text-lg font-bold text-[var(--status-warn)]">
              {stats.pending}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
            <div className="text-[11px] text-[var(--text-muted)] font-semibold">Timbradas</div>
            <div className="font-mono-num text-lg font-bold text-[var(--status-ok)]">
              {stats.stamped}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
            <div className="text-[11px] text-[var(--text-muted)] font-semibold">Monto Activo</div>
            <div className="font-mono-num text-lg font-bold text-[var(--accent-secondary)]">
              {formatCurrency(stats.totalBilled)}
            </div>
          </div>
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

      {/* Issuer Fiscal Profile */}
      <div className="bizu-card p-4 space-y-3">
        <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
          Datos fiscales del emisor (Tu negocio)
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <input
            type="text"
            value={preferences.cfdiIssuerRfc}
            maxLength={13}
            onChange={(e) =>
              onPreferencesChange({
                ...preferences,
                cfdiIssuerRfc: e.target.value.toUpperCase().replace(/[^A-Z0-9&Ñ]/g, ''),
              })
            }
            placeholder="RFC Emisor (ej. XAXX010101000)"
            className="bizu-input sm:col-span-3 px-2.5 py-1.5 text-xs font-mono-num rounded-md"
          />
          <input
            type="text"
            value={preferences.cfdiIssuerName}
            maxLength={100}
            onChange={(e) =>
              onPreferencesChange({
                ...preferences,
                cfdiIssuerName: e.target.value.toUpperCase(),
              })
            }
            placeholder="Razón Social Emisor (Constancia SAT)"
            className="bizu-input sm:col-span-4 px-2.5 py-1.5 text-xs rounded-md"
          />
          <select
            value={preferences.cfdiIssuerRegimen}
            onChange={(e) =>
              onPreferencesChange({ ...preferences, cfdiIssuerRegimen: e.target.value })
            }
            className="bizu-input sm:col-span-3 px-2.5 py-1.5 text-xs rounded-md"
          >
            {SAT_REGIMEN_CATALOG.map((r) => (
              <option key={r.code} value={r.code}>
                {r.code} - {r.label}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={preferences.cfdiIssuerCp}
            maxLength={5}
            onChange={(e) =>
              onPreferencesChange({
                ...preferences,
                cfdiIssuerCp: e.target.value.replace(/[^0-9]/g, ''),
              })
            }
            placeholder="CP Expedición"
            className="bizu-input sm:col-span-2 px-2.5 py-1.5 text-xs font-mono-num rounded-md"
          />
        </div>
      </div>

      {/* New CFDI 4.0 Request Form */}
      <form onSubmit={(e) => void handleCreateCfdi(e)} className="bizu-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
            Nueva solicitud de factura CFDI 4.0
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {customers.length > 0 && (
              <select
                defaultValue=""
                onChange={(e) => {
                  handleLoadFromCustomer(e.target.value);
                  e.target.value = '';
                }}
                className="bizu-input px-2.5 py-1.5 text-xs rounded-md max-w-[240px]"
              >
                <option value="">-- Cargar cliente CRM --</option>
                {customers
                  .filter((c) => c.active)
                  .slice(0, 60)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.rfc ? `(${c.rfc})` : ''}
                    </option>
                  ))}
              </select>
            )}
            {recentOrders.length > 0 && (
              <select
                defaultValue=""
                onChange={(e) => handleLoadFromOrder(e.target.value)}
                className="bizu-input px-2.5 py-1.5 text-xs rounded-md max-w-[240px]"
              >
                <option value="">-- Cargar desde venta del día --</option>
                {recentOrders.slice(0, 30).map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.folio} · {formatCurrency(o.amount)} · {o.time}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <input
            type="text"
            value={rfcReceptor}
            maxLength={13}
            onChange={(e) =>
              setRfcReceptor(e.target.value.toUpperCase().replace(/[^A-Z0-9&Ñ]/g, ''))
            }
            placeholder="RFC Receptor (12 o 13 chars) *"
            required
            className="bizu-input sm:col-span-3 px-2.5 py-2 text-xs font-mono-num rounded-md"
          />
          <input
            type="text"
            value={razonSocial}
            maxLength={120}
            onChange={(e) => setRazonSocial(e.target.value.toUpperCase())}
            placeholder="Nombre / Razón Social Receptor (Constancia SAT) *"
            required
            className="bizu-input sm:col-span-5 px-2.5 py-2 text-xs rounded-md"
          />
          <input
            type="text"
            value={codigoPostal}
            maxLength={5}
            onChange={(e) => setCodigoPostal(e.target.value.replace(/[^0-9]/g, ''))}
            placeholder="CP Fiscal (5 dígitos) *"
            required
            className="bizu-input sm:col-span-2 px-2.5 py-2 text-xs font-mono-num rounded-md"
          />
          <input
            type="text"
            value={ticketFolio}
            maxLength={32}
            onChange={(e) => setTicketFolio(e.target.value.toUpperCase())}
            placeholder="Ticket Ref."
            className="bizu-input sm:col-span-2 px-2.5 py-2 text-xs font-mono-num rounded-md"
          />

          <select
            value={regimenFiscal}
            onChange={(e) => setRegimenFiscal(e.target.value)}
            className="bizu-input sm:col-span-4 px-2.5 py-2 text-xs rounded-md"
          >
            {SAT_REGIMEN_CATALOG.map((r) => (
              <option key={r.code} value={r.code}>
                Régimen {r.code} - {r.label}
              </option>
            ))}
          </select>
          <select
            value={usoCfdi}
            onChange={(e) => setUsoCfdi(e.target.value)}
            className="bizu-input sm:col-span-4 px-2.5 py-2 text-xs rounded-md"
          >
            {SAT_USO_CFDI_CATALOG.map((u) => (
              <option key={u.code} value={u.code}>
                Uso {u.code} - {u.label}
              </option>
            ))}
          </select>
          <select
            value={formaPago}
            onChange={(e) => setFormaPago(e.target.value)}
            className="bizu-input sm:col-span-2 px-2.5 py-2 text-xs rounded-md"
          >
            {SAT_FORMA_PAGO_CATALOG.map((f) => (
              <option key={f.code} value={f.code}>
                {f.code} - {f.label}
              </option>
            ))}
          </select>
          <select
            value={metodoPago}
            onChange={(e) => setMetodoPago(e.target.value as 'PUE' | 'PPD')}
            className="bizu-input sm:col-span-2 px-2.5 py-2 text-xs font-bold rounded-md"
          >
            <option value="PUE">PUE (Una exhibición)</option>
            <option value="PPD">PPD (Parcialidades)</option>
          </select>

          <input
            type="number"
            min="0.01"
            step="0.01"
            value={totalInput}
            onChange={(e) => setTotalInput(e.target.value)}
            placeholder="Total con IVA $ *"
            required
            className="bizu-input sm:col-span-3 px-2.5 py-2 text-xs font-mono-num font-bold rounded-md"
          />
          <input
            type="number"
            min="0"
            max="50"
            step="0.5"
            value={taxRatePct}
            onChange={(e) => setTaxRatePct(e.target.value)}
            placeholder="IVA %"
            className="bizu-input sm:col-span-2 px-2.5 py-2 text-xs font-mono-num rounded-md"
          />
          <input
            type="text"
            value={cfdiNotes}
            maxLength={LIMITS.CUSTOMER_NOTES_MAX}
            onChange={(e) => setCfdiNotes(e.target.value)}
            placeholder="Correo del cliente o notas..."
            className="bizu-input sm:col-span-5 px-2.5 py-2 text-xs rounded-md"
          />
          <button
            type="submit"
            disabled={cfdiBusy}
            className="bizu-btn-primary sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-bold rounded-md cursor-pointer disabled:opacity-60"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Guardar CFDI</span>
          </button>
        </div>

        {cfdiAmounts.total > 0 && (
          <div className="text-xs font-mono-num text-[var(--text-muted)] flex flex-wrap gap-4">
            <span>Subtotal: {formatCurrency(cfdiAmounts.subtotal)}</span>
            <span>IVA ({taxRatePct}%): {formatCurrency(cfdiAmounts.taxAmount)}</span>
            <strong className="text-[var(--accent-secondary)]">
              Total: {formatCurrency(cfdiAmounts.total)}
            </strong>
          </div>
        )}
      </form>

      {/* Filter bar + CFDI List */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'pendiente', 'timbrada', 'cancelada'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 text-xs font-bold rounded-md border cursor-pointer ${
                  statusFilter === st
                    ? 'bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)] border-[var(--accent-secondary-border)]'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                }`}
              >
                {st === 'all' ? 'Todas' : CFDI_STATUS_LABELS[st]}
              </button>
            ))}
          </div>

          <div className="relative min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar RFC, cliente o folio..."
              className="bizu-input w-full pl-8 pr-3 py-1.5 text-xs rounded-md"
            />
          </div>
        </div>

        {filteredInvoices.length === 0 ? (
          <div className="bizu-card p-8 text-center text-xs text-[var(--text-muted)]">
            No hay solicitudes ni facturas CFDI 4.0 que coincidan con este filtro.
          </div>
        ) : (
          filteredInvoices.map((inv) => {
            const isStamping = stampTargetId === inv.id;
            return (
              <div key={inv.id} className="bizu-card p-4 space-y-2.5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-num text-sm font-bold text-[var(--accent-secondary)]">
                        {inv.folio}
                      </span>
                      <span className="font-bold text-sm text-[var(--text-primary)]">
                        {inv.razonSocial}
                      </span>
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded border ${
                          inv.status === 'timbrada'
                            ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok)] border-[var(--status-ok-border)]'
                            : inv.status === 'cancelada'
                              ? 'bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]'
                              : 'bg-[var(--status-warn-bg)] text-[var(--status-warn)] border-[var(--status-warn-border)]'
                        }`}
                      >
                        {CFDI_STATUS_LABELS[inv.status]}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[var(--text-muted)]">
                      <span className="font-mono-num">RFC: {inv.rfcReceptor}</span>
                      <span>CP: {inv.codigoPostal}</span>
                      <span>Régimen: {inv.regimenFiscal}</span>
                      <span>Uso: {inv.usoCfdi}</span>
                      <span>
                        {inv.formaPago}/{inv.metodoPago}
                      </span>
                      <span>{formatDateShortEs(inv.date)}</span>
                      {inv.ticketFolio && <span>Ticket: {inv.ticketFolio}</span>}
                    </div>
                    {inv.uuidFiscal && (
                      <div className="text-[11px] font-mono-num text-[var(--status-ok)] break-all">
                        UUID SAT: {inv.uuidFiscal}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <div className="font-mono-num text-base font-bold text-[var(--text-primary)] mr-1">
                      {formatCurrency(inv.total)}
                    </div>
                    {inv.status === 'pendiente' && (
                      <button
                        type="button"
                        disabled={pacStampingId === inv.id}
                        onClick={() => void handleStampWithPac(inv)}
                        className="bizu-btn-primary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-md cursor-pointer disabled:opacity-60"
                        title="Timbrar CFDI 4.0 con Facturapi / Sandbox"
                      >
                        <span>
                          {pacStampingId === inv.id
                            ? 'Timbrando...'
                            : preferences.pacConfig.sandboxMode
                              ? 'Timbrar Sandbox'
                              : 'Timbrar PAC'}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setStampTargetId(isStamping ? null : inv.id);
                        setStampUuid(inv.uuidFiscal || '');
                      }}
                      className="bizu-btn-secondary px-2.5 py-1.5 text-xs font-bold rounded-md cursor-pointer"
                    >
                      {inv.status === 'timbrada' ? 'Editar UUID' : 'UUID Manual'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadXml(inv)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md bg-[var(--status-ok-bg)] text-[var(--status-ok)] border border-[var(--status-ok-border)] cursor-pointer"
                      title="Descargar XML CFDI 4.0"
                    >
                      <FileCode2 className="w-3.5 h-3.5" />
                      <span>XML</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadPdfHtml(inv)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer"
                      title="Descargar representación impresa PDF/HTML"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadCfdiJson(inv)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)] border border-[var(--accent-secondary-border)] cursor-pointer"
                      title="Descargar archivo JSON estructura SAT CFDI 4.0 listo para PAC"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>JSON</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyCfdiSummary(inv)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar</span>
                    </button>
                    {confirmDeleteId === inv.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteCfdi(inv.id);
                            setConfirmDeleteId(null);
                            showFeedback('ok', `Registro ${inv.folio} eliminado.`);
                          }}
                          className="px-2 py-1 text-[11px] font-bold rounded bg-[var(--status-danger)] text-black cursor-pointer"
                        >
                          Borrar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 text-[11px] rounded bg-[var(--bg-subtle)] text-[var(--text-muted)] cursor-pointer"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(inv.id)}
                        className="p-1.5 text-[var(--text-muted)] hover:text-[var(--status-danger)] cursor-pointer"
                        aria-label={`Eliminar ${inv.folio}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {isStamping && (
                  <div className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--accent-secondary-border)] flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                    <input
                      type="text"
                      value={stampUuid}
                      maxLength={LIMITS.UUID_FISCAL_MAX}
                      onChange={(e) => setStampUuid(e.target.value.toUpperCase())}
                      placeholder="Pega aquí el Folio Fiscal UUID timbrado por el SAT/PAC..."
                      className="bizu-input flex-1 px-2.5 py-1.5 text-xs font-mono-num rounded-md"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await onUpdateCfdi(inv, {
                          status: 'timbrada',
                          uuidFiscal: stampUuid.trim(),
                        });
                        setStampTargetId(null);
                        showFeedback('ok', `Factura ${inv.folio} marcada como Timbrada.`);
                      }}
                      className="bizu-btn-primary px-3 py-1.5 text-xs font-bold rounded-md cursor-pointer"
                    >
                      Marcar Timbrada
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await onUpdateCfdi(inv, { status: 'cancelada' });
                        setStampTargetId(null);
                        showFeedback('ok', `Factura ${inv.folio} marcada como Cancelada.`);
                      }}
                      className="px-3 py-1.5 text-xs font-bold rounded-md bg-[var(--status-danger-bg)] text-[var(--status-danger)] border border-[var(--status-danger-border)] cursor-pointer"
                    >
                      Cancelar CFDI
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
