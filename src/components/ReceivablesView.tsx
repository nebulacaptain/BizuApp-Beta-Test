import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  HandCoins,
  MessageCircle,
  Plus,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  LIMITS,
  PAYMENT_METHOD_LABELS,
  RECEIVABLE_STATUS_LABELS,
  parseReceivablePayments,
  type ActivePaymentMethod,
  type Branch,
  type CustomerRecord,
  type ReceivablePaymentEntry,
  type ReceivableRecord,
  type ReceivableStatus,
} from '../types/bizu';
import {
  formatCurrency,
  formatDateShortEs,
  getCurrentHHMM,
  getTodayIsoDate,
  roundMoney,
} from '../utils/calculations';
import { buildWhatsAppUrl, formatReceivableReminderWhatsApp } from '../utils/whatsappShare';

interface ReceivablesViewProps {
  activeBranch: Branch;
  receivables: ReceivableRecord[];
  customers: CustomerRecord[];
  businessName: string;
  operatorName: string;
  hasOpenCut: boolean;
  onCreateReceivable: (params: {
    branchId: string;
    folio: string;
    customerId?: string;
    customerName: string;
    customerPhone?: string;
    concept: string;
    totalAmount: number;
    initialPayment?: ReceivablePaymentEntry | null;
    dueDate?: string;
    notes?: string;
    registerInitialInCash: boolean;
  }) => Promise<void>;
  onAddPayment: (params: {
    receivable: ReceivableRecord;
    amount: number;
    method: ActivePaymentMethod;
    note: string;
    registerInCash: boolean;
  }) => Promise<void>;
  onDeleteReceivable: (receivableId: string) => Promise<void>;
}

function getNextReceivableFolio(list: ReceivableRecord[]): string {
  let maxNum = 0;
  for (const r of list) {
    const m = r.folio.match(/(\d+)$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `CXC-${String(maxNum + 1).padStart(3, '0')}`;
}

function isOverdue(r: ReceivableRecord, todayIso: string): boolean {
  if (r.status === 'pagada' || r.balance <= 0.009) return false;
  if (r.status === 'vencida') return true;
  return Boolean(r.dueDate && r.dueDate < todayIso);
}

export function ReceivablesView({
  activeBranch,
  receivables,
  customers,
  businessName,
  operatorName,
  hasOpenCut,
  onCreateReceivable,
  onAddPayment,
  onDeleteReceivable,
}: ReceivablesViewProps) {
  const today = getTodayIsoDate();

  // Create form
  const [customerId, setCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [concept, setConcept] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [initialAmount, setInitialAmount] = useState('');
  const [initialMethod, setInitialMethod] = useState<ActivePaymentMethod>('efectivo');
  const [registerInitialInCash, setRegisterInitialInCash] = useState(true);
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'activas' | 'vencidas' | 'pagada'>('activas');

  // Inline abono drawer
  const [abonoTargetId, setAbonoTargetId] = useState<string | null>(null);
  const [abonoAmount, setAbonoAmount] = useState('');
  const [abonoMethod, setAbonoMethod] = useState<ActivePaymentMethod>('efectivo');
  const [abonoNote, setAbonoNote] = useState('');
  const [abonoInCash, setAbonoInCash] = useState(true);
  const [abonoBusy, setAbonoBusy] = useState(false);

  // Inline delete confirmation & feedback
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const showFeedback = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => setFeedback(null), 4500);
  };

  const kpis = useMemo(() => {
    let totalPending = 0;
    let totalOverdue = 0;
    let totalCollected = 0;
    let activeCount = 0;
    for (const r of receivables) {
      totalCollected = roundMoney(totalCollected + (r.paidAmount || 0));
      if (r.balance > 0.009 && r.status !== 'pagada') {
        totalPending = roundMoney(totalPending + r.balance);
        activeCount += 1;
        if (isOverdue(r, today)) {
          totalOverdue = roundMoney(totalOverdue + r.balance);
        }
      }
    }
    return { totalPending, totalOverdue, totalCollected, activeCount };
  }, [receivables, today]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return receivables.filter((r) => {
      const overdue = isOverdue(r, today);
      if (statusFilter === 'activas' && (r.status === 'pagada' || r.balance <= 0.009)) return false;
      if (statusFilter === 'vencidas' && !overdue) return false;
      if (statusFilter === 'pagada' && r.status !== 'pagada' && r.balance > 0.009) return false;
      if (!q) return true;
      return (
        r.folio.toLowerCase().includes(q) ||
        r.customerName.toLowerCase().includes(q) ||
        r.customerPhone.toLowerCase().includes(q) ||
        r.concept.toLowerCase().includes(q)
      );
    });
  }, [receivables, search, statusFilter, today]);

  const handleSelectCustomer = (id: string) => {
    setCustomerId(id);
    const found = customers.find((c) => c.id === id);
    if (found) {
      setCustomerName(found.name);
      setCustomerPhone(found.phone || '');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTotal = roundMoney(Number(totalAmount) || 0);
    const cleanInit = Math.min(cleanTotal, Math.max(0, roundMoney(Number(initialAmount) || 0)));
    if (!customerName.trim() || !concept.trim() || cleanTotal < 0.01) {
      showFeedback('err', 'Completa cliente, concepto y un monto total mayor a $0.00.');
      return;
    }
    setSaving(true);
    try {
      const initialPayment: ReceivablePaymentEntry | null =
        cleanInit >= 0.01
          ? {
              id: `abn_${Date.now().toString(36)}`,
              date: getTodayIsoDate(),
              time: getCurrentHHMM(),
              amount: cleanInit,
              method: initialMethod,
              note: 'Anticipo / Enganche inicial',
              operatorName,
            }
          : null;

      await onCreateReceivable({
        branchId: activeBranch.id,
        folio: getNextReceivableFolio(receivables),
        customerId,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        concept: concept.trim(),
        totalAmount: cleanTotal,
        initialPayment,
        dueDate,
        notes: notes.trim(),
        registerInitialInCash: Boolean(initialPayment && registerInitialInCash && hasOpenCut),
      });

      setCustomerId('');
      setCustomerName('');
      setCustomerPhone('');
      setConcept('');
      setTotalAmount('');
      setInitialAmount('');
      setDueDate('');
      setNotes('');
      showFeedback('ok', 'Cuenta por cobrar registrada correctamente.');
    } catch (err) {
      showFeedback('err', err instanceof Error ? err.message : 'No se pudo crear la cuenta.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmAbono = async (r: ReceivableRecord) => {
    const cleanAmt = roundMoney(Number(abonoAmount) || 0);
    if (cleanAmt < 0.01) {
      showFeedback('err', 'Ingresa un abono mayor a $0.00.');
      return;
    }
    if (cleanAmt > r.balance + 0.01) {
      showFeedback('err', `El abono no puede superar el saldo pendiente (${formatCurrency(r.balance)}).`);
      return;
    }
    setAbonoBusy(true);
    try {
      await onAddPayment({
        receivable: r,
        amount: Math.min(cleanAmt, r.balance),
        method: abonoMethod,
        note: abonoNote.trim(),
        registerInCash: abonoInCash && hasOpenCut,
      });
      setAbonoTargetId(null);
      setAbonoAmount('');
      setAbonoNote('');
      showFeedback('ok', `Abono de ${formatCurrency(Math.min(cleanAmt, r.balance))} aplicado a ${r.folio}.`);
    } catch (err) {
      showFeedback('err', err instanceof Error ? err.message : 'No se pudo registrar el abono.');
    } finally {
      setAbonoBusy(false);
    }
  };

  const handleCopyReminder = async (r: ReceivableRecord) => {
    const dueLine = r.dueDate ? `\nFecha límite acordada: ${formatDateShortEs(r.dueDate)}` : '';
    const msg = [
      `Hola ${r.customerName}, te saludamos de *${businessName}* (${activeBranch.name}).`,
      `Te compartimos el estado de tu cuenta *${r.folio}* (${r.concept}):`,
      `• Total original: ${formatCurrency(r.totalAmount)}`,
      `• Abonado: ${formatCurrency(r.paidAmount)}`,
      `• *Saldo pendiente: ${formatCurrency(r.balance)}*${dueLine}`,
      '',
      '¡Gracias por tu confianza! Quedamos a tus órdenes para cualquier duda o comprobante de pago.',
    ].join('\n');
    try {
      await navigator.clipboard.writeText(msg);
      showFeedback('ok', `Recordatorio de WhatsApp copiado para ${r.customerName}.`);
    } catch {
      showFeedback('err', 'No se pudo copiar el recordatorio al portapapeles.');
    }
  };

  const getBadgeStyle = (r: ReceivableRecord): { label: string; cls: string } => {
    if (r.status === 'pagada' || r.balance <= 0.009) {
      return {
        label: RECEIVABLE_STATUS_LABELS.pagada,
        cls: 'bg-[var(--status-ok-bg)] text-[var(--status-ok)] border-[var(--status-ok-border)]',
      };
    }
    if (isOverdue(r, today)) {
      return {
        label: 'Vencida',
        cls: 'bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]',
      };
    }
    const st: ReceivableStatus = r.status;
    if (st === 'parcial') {
      return {
        label: RECEIVABLE_STATUS_LABELS.parcial,
        cls: 'bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)] border-[var(--accent-secondary-border)]',
      };
    }
    return {
      label: RECEIVABLE_STATUS_LABELS.pendiente,
      cls: 'bg-[var(--status-warn-bg)] text-[var(--status-warn)] border-[var(--status-warn-border)]',
    };
  };

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0">
      {/* Header & KPIs */}
      <div className="bizu-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="font-display text-lg sm:text-xl font-bold text-[var(--text-primary)] flex items-center gap-2">
              <HandCoins className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
              <span>Cuentas por Cobrar · Créditos, Fiados y Apartados</span>
            </h1>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Controla saldos pendientes, registra abonos conectados a tu Caja del día y envía recordatorios por WhatsApp en 1 clic.
            </p>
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

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
            <div className="text-[11px] text-[var(--text-muted)]">Total por Cobrar</div>
            <div className="font-mono-num text-lg sm:text-xl font-extrabold text-[var(--accent-secondary)]">
              {formatCurrency(kpis.totalPending)}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
            <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
              <AlertTriangle className="w-3 h-3 text-[var(--status-danger)]" />
              <span>Saldo Vencido</span>
            </div>
            <div className="font-mono-num text-lg sm:text-xl font-extrabold text-[var(--status-danger)]">
              {formatCurrency(kpis.totalOverdue)}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
            <div className="text-[11px] text-[var(--text-muted)]">Abonos Cobrados</div>
            <div className="font-mono-num text-lg sm:text-xl font-extrabold text-[var(--status-ok)]">
              {formatCurrency(kpis.totalCollected)}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
            <div className="text-[11px] text-[var(--text-muted)]">Cuentas Activas</div>
            <div className="font-mono-num text-lg sm:text-xl font-extrabold text-[var(--text-primary)]">
              {kpis.activeCount}
            </div>
          </div>
        </div>
      </div>

      {/* New Receivable Form */}
      <form onSubmit={(e) => void handleCreate(e)} className="bizu-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--accent-secondary)]">
            Registrar Nuevo Crédito / Apartado
          </h2>
          {customers.length > 0 && (
            <select
              value={customerId}
              onChange={(e) => handleSelectCustomer(e.target.value)}
              className="bizu-input px-2.5 py-1.5 text-xs rounded-md max-w-[230px]"
            >
              <option value="">-- Cargar cliente --</option>
              {customers
                .filter((c) => c.active)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.phone ? `(${c.phone})` : ''}
                  </option>
                ))}
            </select>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <input
            type="text"
            value={customerName}
            maxLength={LIMITS.NAME_MAX}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="Nombre del cliente *"
            required
            className="bizu-input sm:col-span-3 px-3 py-2 text-xs rounded-md"
          />
          <input
            type="text"
            value={customerPhone}
            maxLength={LIMITS.PHONE_MAX}
            onChange={(e) => setCustomerPhone(e.target.value)}
            placeholder="Teléfono / WhatsApp"
            className="bizu-input sm:col-span-2 px-3 py-2 text-xs rounded-md"
          />
          <input
            type="text"
            value={concept}
            maxLength={LIMITS.CONCEPT_MAX}
            onChange={(e) => setConcept(e.target.value)}
            placeholder="Concepto / Productos o servicio *"
            required
            className="bizu-input sm:col-span-4 px-3 py-2 text-xs rounded-md"
          />
          <input
            type="number"
            min="0.01"
            step="0.01"
            value={totalAmount}
            onChange={(e) => setTotalAmount(e.target.value)}
            placeholder="Total $ *"
            required
            className="bizu-input sm:col-span-3 px-3 py-2 text-xs font-mono-num rounded-md"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
          <input
            type="number"
            min="0"
            step="0.01"
            value={initialAmount}
            onChange={(e) => setInitialAmount(e.target.value)}
            placeholder="Anticipo inicial $ (opc.)"
            className="bizu-input sm:col-span-2 px-3 py-2 text-xs font-mono-num rounded-md"
          />
          <select
            value={initialMethod}
            onChange={(e) => setInitialMethod(e.target.value as ActivePaymentMethod)}
            className="bizu-input sm:col-span-2 px-2.5 py-2 text-xs rounded-md"
          >
            <option value="efectivo">Efectivo</option>
            <option value="transferencia">Transferencia</option>
            <option value="tarjeta">Tarjeta</option>
            <option value="otro">Otro</option>
          </select>
          <div className="sm:col-span-2">
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              title="Fecha límite de pago"
              className="bizu-input w-full px-2.5 py-2 text-xs rounded-md"
            />
          </div>
          <input
            type="text"
            value={notes}
            maxLength={LIMITS.CUSTOMER_NOTES_MAX}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Notas / acuerdos (opcional)"
            className="bizu-input sm:col-span-4 px-3 py-2 text-xs rounded-md"
          />
          <button
            type="submit"
            disabled={saving}
            className="bizu-btn-primary sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold rounded-md cursor-pointer disabled:opacity-60"
          >
            <Plus className="w-4 h-4" />
            <span>{saving ? 'Guardando...' : 'Registrar'}</span>
          </button>
        </div>

        {Number(initialAmount) > 0 && hasOpenCut && (
          <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={registerInitialInCash}
              onChange={(e) => setRegisterInitialInCash(e.target.checked)}
              className="accent-[var(--accent-primary)]"
            />
            <span>Registrar este anticipo inicial en la Caja de la jornada activa</span>
          </label>
        )}
      </form>

      {/* Filters */}
      <div className="bizu-card p-3 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por folio, cliente, teléfono o concepto..."
            className="bizu-input w-full pl-9 pr-3 py-2 text-xs rounded-md"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'activas', label: 'Pendientes' },
              { id: 'vencidas', label: 'Vencidas' },
              { id: 'pagada', label: 'Liquidadas' },
              { id: 'all', label: 'Todas' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md border cursor-pointer ${
                statusFilter === f.id
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-transparent'
                  : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Receivables List */}
      {filtered.length === 0 ? (
        <div className="bizu-card p-10 text-center text-xs text-[var(--text-muted)]">
          No hay cuentas por cobrar en esta vista.
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((r) => {
            const badge = getBadgeStyle(r);
            const payments = parseReceivablePayments(r.paymentsJson);
            const isAbonoOpen = abonoTargetId === r.id;
            const isPaid = r.status === 'pagada' || r.balance <= 0.009;
            return (
              <div key={r.id} className="bizu-card p-4 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-num text-sm font-extrabold text-[var(--accent-secondary)]">
                        {r.folio}
                      </span>
                      <span className="font-bold text-sm text-[var(--text-primary)]">
                        {r.customerName}
                      </span>
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded border ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">{r.concept}</p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[var(--text-muted)]">
                      <span>Total: {formatCurrency(r.totalAmount)}</span>
                      <span className="text-[var(--status-ok)]">
                        Abonado: {formatCurrency(r.paidAmount)} ({payments.length})
                      </span>
                      {r.dueDate && <span>Vence: {formatDateShortEs(r.dueDate)}</span>}
                      {r.customerPhone && <span>WA: {r.customerPhone}</span>}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <div className="text-right mr-1">
                      <div className="text-[10px] uppercase text-[var(--text-muted)]">Saldo</div>
                      <div
                        className={`font-mono-num text-lg font-extrabold ${
                          isPaid ? 'text-[var(--status-ok)]' : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {formatCurrency(r.balance)}
                      </div>
                    </div>

                    {!isPaid && (
                      <button
                        type="button"
                        onClick={() => {
                          setAbonoTargetId(isAbonoOpen ? null : r.id);
                          setAbonoAmount(String(r.balance));
                          setAbonoNote('');
                        }}
                        className="bizu-btn-primary inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-md cursor-pointer"
                      >
                        <Wallet className="w-3.5 h-3.5" />
                        <span>Abonar</span>
                      </button>
                    )}

                    {!isPaid && (
                      <>
                        <a
                          href={buildWhatsAppUrl(
                            r.customerPhone,
                            formatReceivableReminderWhatsApp(businessName, r),
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-md bg-[var(--status-ok-bg)] text-[var(--status-ok)] border border-[var(--status-ok-border)]"
                          title="Abrir WhatsApp y enviar recordatorio de cobro en 1 clic"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>Enviar WA</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => void handleCopyReminder(r)}
                          className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold rounded-md bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)] border border-[var(--accent-secondary-border)] cursor-pointer"
                          title="Copiar texto del recordatorio"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}

                    {confirmDeleteId === r.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteReceivable(r.id);
                            setConfirmDeleteId(null);
                            showFeedback('ok', `Cuenta ${r.folio} eliminada.`);
                          }}
                          className="px-2 py-1 text-[11px] font-bold rounded bg-[var(--status-danger)] text-black cursor-pointer"
                        >
                          Confirmar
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
                        onClick={() => setConfirmDeleteId(r.id)}
                        className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--status-danger)] cursor-pointer"
                        aria-label={`Eliminar ${r.folio}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Inline Abono Panel */}
                {isAbonoOpen && !isPaid && (
                  <div className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--accent-secondary-border)] space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[var(--text-primary)]">
                        Registrar Abono para {r.folio} · {r.customerName}
                      </span>
                      <button
                        type="button"
                        onClick={() => setAbonoAmount(String(r.balance))}
                        className="text-[11px] font-semibold text-[var(--accent-secondary)] hover:underline cursor-pointer"
                      >
                        Liquidar total ({formatCurrency(r.balance)})
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <input
                        type="number"
                        min="0.01"
                        max={r.balance}
                        step="0.01"
                        value={abonoAmount}
                        onChange={(e) => setAbonoAmount(e.target.value)}
                        placeholder="Monto $"
                        className="bizu-input sm:col-span-3 px-2.5 py-1.5 text-xs font-mono-num rounded-md"
                      />
                      <select
                        value={abonoMethod}
                        onChange={(e) => setAbonoMethod(e.target.value as ActivePaymentMethod)}
                        className="bizu-input sm:col-span-3 px-2.5 py-1.5 text-xs rounded-md"
                      >
                        <option value="efectivo">Efectivo</option>
                        <option value="transferencia">Transferencia</option>
                        <option value="tarjeta">Tarjeta</option>
                        <option value="otro">Otro</option>
                      </select>
                      <input
                        type="text"
                        value={abonoNote}
                        maxLength={90}
                        onChange={(e) => setAbonoNote(e.target.value)}
                        placeholder="Nota / referencia (opcional)"
                        className="bizu-input sm:col-span-4 px-2.5 py-1.5 text-xs rounded-md"
                      />
                      <button
                        type="button"
                        disabled={abonoBusy}
                        onClick={() => void handleConfirmAbono(r)}
                        className="bizu-btn-primary sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-bold rounded-md cursor-pointer disabled:opacity-60"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Aplicar</span>
                      </button>
                    </div>
                    {hasOpenCut && (
                      <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={abonoInCash}
                          onChange={(e) => setAbonoInCash(e.target.checked)}
                          className="accent-[var(--accent-primary)]"
                        />
                        <span>Ingresar este abono a la Caja de la jornada activa</span>
                      </label>
                    )}
                  </div>
                )}

                {/* Payment History */}
                {payments.length > 0 && (
                  <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap gap-1.5">
                    {payments.map((p) => (
                      <span
                        key={p.id}
                        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)]"
                      >
                        <span className="font-mono-num font-bold text-[var(--status-ok)]">
                          +{formatCurrency(p.amount)}
                        </span>
                        <span>{PAYMENT_METHOD_LABELS[p.method]}</span>
                        <span className="text-[var(--text-muted)]">
                          {formatDateShortEs(p.date)} {p.time}
                        </span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
