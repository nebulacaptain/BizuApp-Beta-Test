import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChefHat,
  Clock,
  Copy,
  Download,
  FileCheck2,
  Play,
  Plus,
  Printer,
  Trash2,
  X,
} from 'lucide-react';
import {
  CFDI_STATUS_LABELS,
  LIMITS,
  PREP_STATUS_LABELS,
  SAT_FORMA_PAGO_CATALOG,
  SAT_REGIMEN_CATALOG,
  SAT_USO_CFDI_CATALOG,
  parsePrepTicketItems,
  type Branch,
  type CfdiInvoiceRecord,
  type CfdiStatus,
  type OrderRecord,
  type PrepTicketItemSnapshot,
  type PrepTicketRecord,
  type PrepTicketStatus,
} from '../types/bizu';
import type { AppPreferences } from '../utils/appPreferences';
import {
  formatCurrency,
  formatDateShortEs,
  getCurrentHHMM,
  getTodayIsoDate,
  roundMoney,
} from '../utils/calculations';

interface KitchenAndCfdiViewProps {
  activeBranch: Branch;
  prepTickets: PrepTicketRecord[];
  cfdiInvoices: CfdiInvoiceRecord[];
  recentOrders: OrderRecord[];
  preferences: AppPreferences;
  onPreferencesChange: (next: AppPreferences) => void;
  onCreatePrepTicket: (params: {
    branchId: string;
    folio: string;
    accountName: string;
    customerName: string;
    station: string;
    items: PrepTicketItemSnapshot[];
    notes: string;
    createdTime: string;
  }) => Promise<void>;
  onUpdatePrepStatus: (ticketId: string, status: PrepTicketStatus) => Promise<void>;
  onDeletePrepTicket: (ticketId: string) => Promise<void>;
  onPrintPrepTicket: (ticket: PrepTicketRecord) => void;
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
    updates: Partial<{ status: CfdiStatus; uuidFiscal: string; notes: string }>,
  ) => Promise<void>;
  onDeleteCfdi: (invoiceId: string) => Promise<void>;
}

type MainSubTab = 'kds' | 'cfdi';

function getNextFolio(prefix: string, items: { folio: string }[]): string {
  let maxNum = 0;
  for (const it of items) {
    const m = it.folio.match(/(\d+)$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}-${String(maxNum + 1).padStart(3, '0')}`;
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

export function KitchenAndCfdiView({
  activeBranch,
  prepTickets,
  cfdiInvoices,
  recentOrders,
  preferences,
  onPreferencesChange,
  onCreatePrepTicket,
  onUpdatePrepStatus,
  onDeletePrepTicket,
  onPrintPrepTicket,
  onCreateCfdi,
  onUpdateCfdi,
  onDeleteCfdi,
}: KitchenAndCfdiViewProps) {
  const [subTab, setSubTab] = useState<MainSubTab>('kds');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // KDS state
  const [stationFilter, setStationFilter] = useState<string>('all');
  const [showDelivered, setShowDelivered] = useState(false);
  const [manualAccount, setManualAccount] = useState('');
  const [manualStation, setManualStation] = useState('Cocina');
  const [manualItemName, setManualItemName] = useState('');
  const [manualItemQty, setManualItemQty] = useState('1');
  const [manualNotes, setManualNotes] = useState('');
  const [kdsBusy, setKdsBusy] = useState(false);

  // CFDI state
  const [ticketFolio, setTicketFolio] = useState('');
  const [rfcReceptor, setRfcReceptor] = useState('');
  const [razonSocial, setRazonSocial] = useState('');
  const [regimenFiscal, setRegimenFiscal] = useState('616');
  const [codigoPostal, setCodigoPostal] = useState('');
  const [usoCfdi, setUsoCfdi] = useState('G03');
  const [formaPago, setFormaPago] = useState('01');
  const [metodoPago, setMetodoPago] = useState<'PUE' | 'PPD'>('PUE');
  const [totalInput, setTotalInput] = useState('');
  const [taxRatePct, setTaxRatePct] = useState(String(preferences.taxRatePercent || 16));
  const [cfdiNotes, setCfdiNotes] = useState('');
  const [cfdiBusy, setCfdiBusy] = useState(false);

  const [stampTargetId, setStampTargetId] = useState<string | null>(null);
  const [stampUuid, setStampUuid] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const showFeedback = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => setFeedback(null), 4500);
  };

  // KDS stations
  const stations = useMemo(() => {
    const set = new Set<string>(['Cocina', 'Barra', 'Taller', 'General']);
    prepTickets.forEach((t) => {
      if (t.station) set.add(t.station);
    });
    return Array.from(set);
  }, [prepTickets]);

  const visibleTickets = useMemo(() => {
    return prepTickets.filter((t) => {
      if (!showDelivered && t.status === 'entregado') return false;
      if (stationFilter !== 'all' && t.station !== stationFilter) return false;
      return true;
    });
  }, [prepTickets, stationFilter, showDelivered]);

  const activeKdsCount = useMemo(
    () => prepTickets.filter((t) => t.status !== 'entregado').length,
    [prepTickets],
  );

  // CFDI math (Total includes IVA 16% by default in Mexico retail)
  const cfdiAmounts = useMemo(() => {
    const total = Math.max(0, roundMoney(Number(totalInput) || 0));
    const rate = Math.max(0, Math.min(50, Number(taxRatePct) || 0));
    const subtotal = rate > 0 ? roundMoney(total / (1 + rate / 100)) : total;
    const taxAmount = roundMoney(total - subtotal);
    return { subtotal, taxAmount, total };
  }, [totalInput, taxRatePct]);

  const handleQuickCreatePrep = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualAccount.trim() || !manualItemName.trim()) {
      showFeedback('err', 'Indica mesa/orden y el concepto a preparar.');
      return;
    }
    setKdsBusy(true);
    try {
      await onCreatePrepTicket({
        branchId: activeBranch.id,
        folio: getNextFolio('KDS', prepTickets),
        accountName: manualAccount.trim(),
        customerName: '',
        station: manualStation.trim() || 'General',
        items: [
          {
            name: manualItemName.trim(),
            qty: Math.max(0.01, Number(manualItemQty) || 1),
          },
        ],
        notes: manualNotes.trim(),
        createdTime: getCurrentHHMM(),
      });
      setManualAccount('');
      setManualItemName('');
      setManualItemQty('1');
      setManualNotes('');
      showFeedback('ok', 'Comanda enviada a la pantalla de preparación.');
    } catch (err) {
      showFeedback('err', err instanceof Error ? err.message : 'No se pudo crear la comanda.');
    } finally {
      setKdsBusy(false);
    }
  };

  const handleLoadFromOrder = (orderId: string) => {
    const ord = recentOrders.find((o) => o.id === orderId);
    if (!ord) return;
    setTicketFolio(ord.folio);
    setTotalInput(String(ord.amount));
    setFormaPago(mapPaymentMethodToSatForma(ord.paymentMethod));
    setCfdiNotes(ord.description ? `Ticket ${ord.folio}: ${ord.description}` : '');
  };

  const handleCreateCfdi = async (e: React.FormEvent) => {
    e.preventDefault();
    setCfdiBusy(true);
    try {
      await onCreateCfdi({
        branchId: activeBranch.id,
        folio: getNextFolio('FAC', cfdiInvoices),
        ticketFolio: ticketFolio.trim().toUpperCase(),
        date: getTodayIsoDate(),
        rfcReceptor: rfcReceptor.trim().toUpperCase(),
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
      showFeedback('ok', 'Solicitud CFDI 4.0 guardada y lista para timbrar / exportar.');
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

  const columns: { status: PrepTicketStatus; title: string; accent: string }[] = [
    { status: 'pendiente', title: 'Pendiente', accent: 'text-[var(--status-warn)]' },
    { status: 'preparando', title: 'En Preparación', accent: 'text-[var(--accent-secondary)]' },
    { status: 'listo', title: 'Listo para Entregar', accent: 'text-[var(--status-ok)]' },
  ];

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0">
      {/* Header + Switcher */}
      <div className="bizu-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="font-display text-lg sm:text-xl font-bold text-[var(--text-primary)] flex items-center gap-2">
              {subTab === 'kds' ? (
                <ChefHat className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
              ) : (
                <FileCheck2 className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
              )}
              <span>
                {subTab === 'kds'
                  ? 'Pantalla de Preparación (Cocina / Barra / Taller KDS)'
                  : 'Facturación Electrónica CFDI 4.0 (SAT México)'}
              </span>
            </h1>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              {subTab === 'kds'
                ? 'Controla órdenes en vivo por estación e imprime comandas térmicas sin precios en 1 clic.'
                : 'Captura datos fiscales CFDI 4.0 desde tus ventas POS, exporta JSON listo para PAC y lleva control de UUID.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => setSubTab('kds')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-md border cursor-pointer ${
              subTab === 'kds'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-transparent'
                : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
            }`}
          >
            <ChefHat className="w-3.5 h-3.5" />
            <span>Preparación KDS ({activeKdsCount} activas)</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('cfdi')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-md border cursor-pointer ${
              subTab === 'cfdi'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-transparent'
                : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
            }`}
          >
            <FileCheck2 className="w-3.5 h-3.5" />
            <span>Facturación CFDI 4.0 ({cfdiInvoices.length})</span>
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

      {/* ================= TAB 1: KDS ================= */}
      {subTab === 'kds' && (
        <div className="space-y-4">
          {/* Quick manual prep ticket + filters */}
          <form onSubmit={(e) => void handleQuickCreatePrep(e)} className="bizu-card p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--accent-secondary)]">
                Enviar Comanda Rápida a Preparación
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={stationFilter}
                  onChange={(e) => setStationFilter(e.target.value)}
                  className="bizu-input px-2.5 py-1 text-xs rounded-md"
                >
                  <option value="all">Todas las estaciones</option>
                  {stations.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showDelivered}
                    onChange={(e) => setShowDelivered(e.target.checked)}
                    className="accent-[var(--accent-primary)]"
                  />
                  <span>Mostrar entregadas</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                value={manualAccount}
                maxLength={LIMITS.ACCOUNT_NAME_MAX}
                onChange={(e) => setManualAccount(e.target.value)}
                placeholder="Mesa / Orden / Placas *"
                required
                className="bizu-input sm:col-span-2 px-2.5 py-1.5 text-xs rounded-md"
              />
              <select
                value={manualStation}
                onChange={(e) => setManualStation(e.target.value)}
                className="bizu-input sm:col-span-2 px-2.5 py-1.5 text-xs rounded-md"
              >
                {stations.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={manualItemName}
                maxLength={80}
                onChange={(e) => setManualItemName(e.target.value)}
                placeholder="Producto / platillo / trabajo *"
                required
                className="bizu-input sm:col-span-3 px-2.5 py-1.5 text-xs rounded-md"
              />
              <input
                type="number"
                min="1"
                step="any"
                value={manualItemQty}
                onChange={(e) => setManualItemQty(e.target.value)}
                placeholder="Cant."
                className="bizu-input sm:col-span-1 px-2 py-1.5 text-xs font-mono-num rounded-md"
              />
              <input
                type="text"
                value={manualNotes}
                maxLength={140}
                onChange={(e) => setManualNotes(e.target.value)}
                placeholder="Notas (sin cebolla, urgente...)"
                className="bizu-input sm:col-span-2 px-2.5 py-1.5 text-xs rounded-md"
              />
              <button
                type="submit"
                disabled={kdsBusy}
                className="bizu-btn-primary sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-bold rounded-md cursor-pointer disabled:opacity-60"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Enviar</span>
              </button>
            </div>
          </form>

          {/* 3-Column KDS Board */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
            {columns.map((col) => {
              const colTickets = visibleTickets.filter((t) => t.status === col.status);
              return (
                <div key={col.status} className="bizu-card p-3 space-y-2.5 min-h-[280px]">
                  <div className="flex items-center justify-between pb-2 border-b border-[var(--border-subtle)]">
                    <h2 className={`font-display text-sm font-bold uppercase tracking-wider ${col.accent}`}>
                      {col.title}
                    </h2>
                    <span className="font-mono-num text-xs font-bold px-2 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-primary)]">
                      {colTickets.length}
                    </span>
                  </div>

                  {colTickets.length === 0 ? (
                    <div className="py-12 text-center text-xs text-[var(--text-muted)]">
                      Sin comandas en {col.title.toLowerCase()}.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {colTickets.map((t) => {
                        const items = parsePrepTicketItems(t.itemsJson);
                        return (
                          <div
                            key={t.id}
                            className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <span className="font-mono-num text-xs font-extrabold text-[var(--accent-secondary)]">
                                    {t.folio}
                                  </span>
                                  <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-[var(--bg-card)] text-[var(--text-secondary)]">
                                    {t.station}
                                  </span>
                                </div>
                                <div className="text-sm font-bold text-[var(--text-primary)] mt-0.5">
                                  {t.accountName}
                                </div>
                                {t.customerName && (
                                  <div className="text-[11px] text-[var(--text-muted)]">
                                    {t.customerName}
                                  </div>
                                )}
                              </div>
                              <div className="flex items-center gap-1 text-[11px] font-mono-num text-[var(--text-muted)] shrink-0">
                                <Clock className="w-3 h-3" />
                                <span>{t.createdTime}</span>
                              </div>
                            </div>

                            <ul className="space-y-1 pt-1.5 border-t border-[var(--border-subtle)] text-xs">
                              {items.map((it, idx) => (
                                <li key={idx} className="leading-snug">
                                  <span className="font-mono-num font-extrabold text-[var(--accent-primary)] mr-1.5">
                                    {it.qty}x
                                  </span>
                                  <span className="font-semibold text-[var(--text-primary)]">
                                    {it.name}
                                  </span>
                                  {it.modifiersSummary && (
                                    <div className="pl-5 text-[11px] text-[var(--accent-secondary)]">
                                      {it.modifiersSummary}
                                    </div>
                                  )}
                                  {it.note && (
                                    <div className="pl-5 text-[11px] italic text-[var(--text-muted)]">
                                      {it.note}
                                    </div>
                                  )}
                                </li>
                              ))}
                            </ul>

                            {t.notes && (
                              <p className="text-[11px] px-2 py-1 rounded bg-[var(--bg-card)] text-[var(--status-warn)]">
                                {t.notes}
                              </p>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-[var(--border-subtle)]">
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => onPrintPrepTicket(t)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-primary)] cursor-pointer"
                                  title="Imprimir comanda térmica sin precios"
                                >
                                  <Printer className="w-3 h-3" />
                                  <span>Imprimir</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void onDeletePrepTicket(t.id)}
                                  className="p-1 text-[var(--text-muted)] hover:text-[var(--status-danger)] cursor-pointer"
                                  aria-label={`Eliminar ${t.folio}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              {t.status === 'pendiente' && (
                                <button
                                  type="button"
                                  onClick={() => void onUpdatePrepStatus(t.id, 'preparando')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)] border border-[var(--accent-secondary-border)] cursor-pointer"
                                >
                                  <Play className="w-3 h-3" />
                                  <span>Iniciar</span>
                                </button>
                              )}
                              {t.status === 'preparando' && (
                                <button
                                  type="button"
                                  onClick={() => void onUpdatePrepStatus(t.id, 'listo')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded bg-[var(--status-ok-bg)] text-[var(--status-ok)] border border-[var(--status-ok-border)] cursor-pointer"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>Marcar Listo</span>
                                </button>
                              )}
                              {t.status === 'listo' && (
                                <button
                                  type="button"
                                  onClick={() => void onUpdatePrepStatus(t.id, 'entregado')}
                                  className="bizu-btn-primary inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded cursor-pointer"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>Entregado</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {showDelivered && (
            <div className="bizu-card p-3.5 space-y-2">
              <h3 className="text-xs font-bold uppercase text-[var(--text-muted)]">
                Entregadas Recientes
              </h3>
              <div className="flex flex-wrap gap-2">
                {prepTickets
                  .filter((t) => t.status === 'entregado')
                  .slice(0, 12)
                  .map((t) => (
                    <div
                      key={t.id}
                      className="px-2.5 py-1.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-xs flex items-center gap-2"
                    >
                      <span className="font-mono-num font-bold text-[var(--status-ok)]">
                        {t.folio}
                      </span>
                      <span>{t.accountName}</span>
                      <span className="text-[10px] text-[var(--text-muted)]">
                        {PREP_STATUS_LABELS[t.status]} {t.completedTime}
                      </span>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================= TAB 2: CFDI 4.0 ================= */}
      {subTab === 'cfdi' && (
        <div className="space-y-4">
          {/* Issuer Fiscal Profile (saved in preferences) */}
          <div className="bizu-card p-4 space-y-3">
            <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--accent-secondary)]">
              Datos Fiscales del Emisor (Tu Negocio)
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
                placeholder="Razón Social Emisor (sin S.A. de C.V.)"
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
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--accent-secondary)]">
                Nueva Solicitud de Factura CFDI 4.0
              </h2>
              {recentOrders.length > 0 && (
                <select
                  defaultValue=""
                  onChange={(e) => handleLoadFromOrder(e.target.value)}
                  className="bizu-input px-2.5 py-1.5 text-xs rounded-md max-w-[260px]"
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

          {/* CFDI Invoices List */}
          <div className="space-y-2.5">
            {cfdiInvoices.length === 0 ? (
              <div className="bizu-card p-8 text-center text-xs text-[var(--text-muted)]">
                Aún no hay solicitudes ni facturas CFDI 4.0 registradas.
              </div>
            ) : (
              cfdiInvoices.map((inv) => {
                const isStamping = stampTargetId === inv.id;
                return (
                  <div key={inv.id} className="bizu-card p-4 space-y-2.5">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-num text-sm font-extrabold text-[var(--accent-secondary)]">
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
                        <div className="font-mono-num text-base font-extrabold text-[var(--text-primary)] mr-1">
                          {formatCurrency(inv.total)}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setStampTargetId(isStamping ? null : inv.id);
                            setStampUuid(inv.uuidFiscal || '');
                          }}
                          className="bizu-btn-primary px-2.5 py-1.5 text-xs font-bold rounded-md cursor-pointer"
                        >
                          {inv.status === 'timbrada' ? 'Editar UUID' : 'Registrar UUID'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadCfdiJson(inv)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)] border border-[var(--accent-secondary-border)] cursor-pointer"
                          title="Descargar archivo JSON estructura SAT CFDI 4.0 listo para PAC"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>JSON 4.0</span>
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
      )}
    </div>
  );
}
