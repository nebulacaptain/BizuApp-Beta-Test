import React, { memo, useMemo, useState } from 'react';
import {
  Award,
  Check,
  Gift,
  MessageCircle,
  Percent,
  Plus,
  RotateCcw,
  Search,
  Tag,
  Trash2,
  Users,
} from 'lucide-react';
import {
  parsePosOrderMetadata,
  parseRefundItems,
  PROMOTION_TYPE_LABELS,
  REFUND_METHOD_LABELS,
  type Branch,
  type CfdiInvoiceRecord,
  type CustomerRecord,
  type DailyCut,
  type DeliveryOrderRecord,
  type OperatorRole,
  type OrderRecord,
  type Product,
  type PromotionRecord,
  type PromotionType,
  type QuoteRecord,
  type ReceivableRecord,
  type RefundItemSnapshot,
  type RefundMethod,
  type RefundRecord,
} from '../types/bizu';
import type { AppPreferences } from '../utils/appPreferences';
import { formatCurrency, getCurrentHHMM, getTodayIsoDate, roundMoney } from '../utils/calculations';
import { computeOrderRefundableState } from '../utils/posCartCalculations';
import { buildWhatsAppUrl } from '../utils/whatsappShare';
import * as extService from '../services/bizuExtendedService';
import { CustomerCrmPanel } from './CustomerCrmPanel';

type HubTab = 'crm' | 'promos' | 'lealtad' | 'devoluciones';

interface LoyaltyPromosRefundsViewProps {
  uid: string;
  businessName?: string;
  activeBranch: Branch;
  branches?: Branch[];
  activeCut: DailyCut | null;
  orders: OrderRecord[];
  products: Product[];
  customers: CustomerRecord[];
  receivables?: ReceivableRecord[];
  quotes?: QuoteRecord[];
  cfdiInvoices?: CfdiInvoiceRecord[];
  deliveryOrders?: DeliveryOrderRecord[];
  promotions: PromotionRecord[];
  refunds: RefundRecord[];
  preferences: AppPreferences;
  operatorName: string;
  operatorRole: OperatorRole;
  onUpdatePreferences: (next: AppPreferences) => void;
  onNotify: (title: string, message: string, amount?: number) => void;
  onJumpToInvoice?: (customer: CustomerRecord) => void;
  onJumpToQuotes?: () => void;
  onJumpToReceivables?: () => void;
}

export const LoyaltyPromosRefundsView = memo(function LoyaltyPromosRefundsView({
  uid,
  businessName = 'POS & Data',
  activeBranch,
  branches = [],
  activeCut,
  orders,
  products,
  customers,
  receivables = [],
  quotes = [],
  cfdiInvoices = [],
  deliveryOrders = [],
  promotions,
  refunds,
  preferences,
  operatorName,
  operatorRole,
  onUpdatePreferences,
  onNotify,
  onJumpToInvoice,
  onJumpToQuotes,
  onJumpToReceivables,
}: LoyaltyPromosRefundsViewProps) {
  const [tab, setTab] = useState<HubTab>('crm');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  // --- PROMOTION FORM STATE ---
  const [promoName, setPromoName] = useState('');
  const [promoType, setPromoType] = useState<PromotionType>('2x1');
  const [promoPercent, setPromoPercent] = useState('15');
  const [promoFixed, setPromoFixed] = useState('20');
  const [promoMinQty, setPromoMinQty] = useState('2');
  const [promoCategory, setPromoCategory] = useState('');
  const [promoStartHour, setPromoStartHour] = useState('16:00');
  const [promoEndHour, setPromoEndHour] = useState('19:00');
  const [promoNotes, setPromoNotes] = useState('');

  // --- LOYALTY STATE ---
  const [custSearch, setCustSearch] = useState('');
  const [bonusCustomerId, setBonusCustomerId] = useState('');
  const [bonusPoints, setBonusPoints] = useState('');
  const [bonusCredit, setBonusCredit] = useState('');

  // --- PARTIAL REFUND STATE ---
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [returnQtys, setReturnQtys] = useState<Record<number, number>>({});
  const [manualRefundAmount, setManualRefundAmount] = useState('');
  const [refundMethod, setRefundMethod] = useState<RefundMethod>('efectivo');
  const [refundCustomerId, setRefundCustomerId] = useState('');
  const [restoreStock, setRestoreStock] = useState(true);
  const [refundReason, setRefundReason] = useState('');

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.category) set.add(p.category);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [products]);

  const branchPromos = useMemo(
    () =>
      promotions
        .filter((p) => p.branchId === 'all' || p.branchId === activeBranch.id)
        .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'es')),
    [promotions, activeBranch.id],
  );

  const filteredCustomers = useMemo(() => {
    const q = custSearch.trim().toLowerCase();
    return customers
      .filter((c) => c.active && (c.branchId === 'all' || c.branchId === activeBranch.id))
      .filter(
        (c) =>
          !q ||
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.reference.toLowerCase().includes(q),
      )
      .sort((a, b) => (b.loyaltyPoints ?? 0) - (a.loyaltyPoints ?? 0) || b.visitsCount - a.visitsCount);
  }, [customers, activeBranch.id, custSearch]);

  const branchRefunds = useMemo(
    () =>
      refunds
        .filter((r) => r.branchId === 'all' || r.branchId === activeBranch.id)
        .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`)),
    [refunds, activeBranch.id],
  );

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) ?? null,
    [orders, selectedOrderId],
  );

  const selectedOrderMeta = useMemo(
    () => (selectedOrder ? parsePosOrderMetadata(selectedOrder.posItemsJson) : null),
    [selectedOrder],
  );

  const priorRefundsTotal = useMemo(() => {
    if (!selectedOrder) return 0;
    return roundMoney(
      refunds
        .filter((r) => r.orderId === selectedOrder.id)
        .reduce((sum, r) => sum + (Number.isFinite(r.amount) ? r.amount : 0), 0),
    );
  }, [refunds, selectedOrder]);

  const refundState = useMemo(
    () =>
      computeOrderRefundableState({
        orderAmount: selectedOrder?.amount ?? 0,
        posMeta: selectedOrderMeta,
        priorRefundsTotal,
        returnQtys,
        manualAmount: parseFloat(manualRefundAmount),
        fallbackDescription:
          selectedOrder?.description || (selectedOrder ? `Ticket ${selectedOrder.folio}` : ''),
      }),
    [selectedOrder, selectedOrderMeta, priorRefundsTotal, returnQtys, manualRefundAmount],
  );

  const computedRefundItems: RefundItemSnapshot[] = refundState.items;
  const computedRefundTotal = refundState.total;

  async function handleCreatePromo(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setOkMsg(null);
    setBusy(true);
    try {
      await extService.createPromotion(uid, {
        branchId: activeBranch.id,
        name: promoName,
        type: promoType,
        discountPercent: promoType === 'percent_discount' || promoType === 'happy_hour' ? Number(promoPercent) || 0 : 0,
        fixedAmount: promoType === 'fixed_combo' ? Number(promoFixed) || 0 : 0,
        minQty: promoType === '2x1' ? 2 : Math.max(1, parseInt(promoMinQty, 10) || 1),
        categoryFilter: promoCategory,
        startHour: promoType === 'happy_hour' ? promoStartHour : '',
        endHour: promoType === 'happy_hour' ? promoEndHour : '',
        active: true,
        notes: promoNotes,
      });
      setPromoName('');
      setPromoNotes('');
      setOkMsg('Promoción guardada y activa en Punto de Venta.');
      onNotify('Promoción creada', promoName.trim());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar la promoción.');
    } finally {
      setBusy(false);
    }
  }

  async function handleTogglePromo(promo: PromotionRecord) {
    setErrorMsg(null);
    try {
      await extService.updatePromotion(promo, { active: !promo.active });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al actualizar la promoción.');
    }
  }

  async function handleDeletePromo(promo: PromotionRecord) {
    setErrorMsg(null);
    try {
      await extService.deletePromotion(promo.id);
      setOkMsg(`Promoción "${promo.name}" eliminada.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo eliminar.');
    }
  }

  async function handleAdjustCustomerWallet(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setOkMsg(null);
    const cust = customers.find((c) => c.id === bonusCustomerId);
    if (!cust) {
      setErrorMsg('Selecciona un cliente.');
      return;
    }
    const pts = parseFloat(bonusPoints) || 0;
    const cred = parseFloat(bonusCredit) || 0;
    if (pts === 0 && cred === 0) {
      setErrorMsg('Ingresa puntos o saldo a favor a ajustar (puede ser positivo o negativo).');
      return;
    }
    setBusy(true);
    try {
      const res = await extService.adjustCustomerLoyaltyAndCredit(cust, {
        pointsDelta: pts,
        storeCreditDelta: cred,
      });
      setBonusPoints('');
      setBonusCredit('');
      setOkMsg(
        `Actualizado ${cust.name}: ${res.nextPoints} pts · Saldo a favor ${formatCurrency(res.nextStoreCredit)}.`,
      );
      onNotify('Monedero actualizado', cust.name);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo actualizar el monedero.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateRefund(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setOkMsg(null);
    if (!selectedOrder) {
      setErrorMsg('Selecciona la venta/ticket a devolver.');
      return;
    }
    if (refundState.remainingRefundable < 0.01) {
      setErrorMsg('Esta venta ya fue reembolsada en su totalidad.');
      return;
    }
    if (refundState.exceedsRemaining) {
      setErrorMsg(
        `El monto supera el saldo disponible para reembolsar (${formatCurrency(refundState.remainingRefundable)}).`,
      );
      return;
    }
    if (computedRefundItems.length === 0 || computedRefundTotal <= 0) {
      setErrorMsg('Marca al menos 1 pieza o un monto válido para devolver.');
      return;
    }
    if (refundMethod === 'saldo_favor' && !refundCustomerId) {
      setErrorMsg('Selecciona el cliente que recibirá el saldo a favor.');
      return;
    }
    setBusy(true);
    try {
      const nextNum = branchRefunds.length + 1;
      const folio = `DEV-${String(nextNum).padStart(4, '0')}`;
      const customer = customers.find((c) => c.id === refundCustomerId) ?? null;
      const res = await extService.createRefundWithEffects(uid, {
        branchId: activeBranch.id,
        cutId: activeCut?.id ?? '',
        cutIsOpen: Boolean(activeCut && activeCut.status === 'abierto'),
        shift: selectedOrder.shift,
        orderId: selectedOrder.id,
        orderFolio: selectedOrder.folio,
        folio,
        date: getTodayIsoDate(),
        time: getCurrentHHMM(),
        customer,
        customerName: customer?.name ?? selectedOrder.accountName ?? '',
        refundMethod,
        items: computedRefundItems,
        restoreStock,
        products,
        reason: refundReason,
        operatorName,
        operatorRole,
      });
      setSelectedOrderId('');
      setReturnQtys({});
      setManualRefundAmount('');
      setRefundReason('');
      setOkMsg(
        `Devolución ${folio} registrada por ${formatCurrency(res.amount)} (${REFUND_METHOD_LABELS[refundMethod]}).`,
      );
      onNotify('Devolución registrada', `${folio} · Ticket ${selectedOrder.folio}`, res.amount);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo registrar la devolución.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header & Tabs */}
      <div className="bizu-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-lg sm:text-xl font-bold text-[var(--text-primary)]">
            Clientes CRM, Lealtad y Promociones
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            Directorio unificado 360° con perfil fiscal SAT, reglas 2×1 / Happy Hour, monedero de puntos y devoluciones.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 bg-[var(--bg-subtle)] p-1 rounded-lg border border-[var(--border-subtle)]">
          {(
            [
              { id: 'crm', label: `Directorio CRM (${customers.length})`, icon: Users },
              { id: 'promos', label: 'Promociones', icon: Percent },
              { id: 'lealtad', label: 'Puntos y Sellos', icon: Award },
              { id: 'devoluciones', label: 'Devoluciones', icon: RotateCcw },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setErrorMsg(null);
                  setOkMsg(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bizu-btn-primary'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg border bg-[var(--status-danger-bg)] border-[var(--status-danger-border)] text-[var(--status-danger)] text-sm font-medium">
          {errorMsg}
        </div>
      )}
      {okMsg && (
        <div className="p-3 rounded-lg border bg-[var(--status-ok-bg)] border-[var(--status-ok-border)] text-[var(--status-ok)] text-sm font-medium flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{okMsg}</span>
        </div>
      )}

      {/* TAB 1: PROMOCIONES Y COMBOS */}
      {tab === 'promos' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form onSubmit={handleCreatePromo} className="bizu-card p-4 sm:p-5 lg:col-span-5 space-y-3.5">
            <h2 className="font-display text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Tag className="w-4 h-4 text-[var(--accent-primary)]" />
              Nueva Promoción Automática
            </h2>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Nombre de la promoción
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={promoName}
                onChange={(e) => setPromoName(e.target.value)}
                placeholder="Ej. 2×1 en Frappés, Happy Hour 16-19h"
                className="bizu-input w-full px-3 py-2 rounded-lg text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  Tipo de regla
                </label>
                <select
                  value={promoType}
                  onChange={(e) => setPromoType(e.target.value as PromotionType)}
                  className="bizu-input w-full px-3 py-2 rounded-lg text-sm"
                >
                  {(Object.keys(PROMOTION_TYPE_LABELS) as PromotionType[]).map((k) => (
                    <option key={k} value={k}>
                      {PROMOTION_TYPE_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  Categoría (opcional)
                </label>
                <select
                  value={promoCategory}
                  onChange={(e) => setPromoCategory(e.target.value)}
                  className="bizu-input w-full px-3 py-2 rounded-lg text-sm"
                >
                  <option value="">Todas las categorías</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {(promoType === 'percent_discount' || promoType === 'happy_hour') && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    % de descuento
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    step="0.5"
                    value={promoPercent}
                    onChange={(e) => setPromoPercent(e.target.value)}
                    className="bizu-input w-full px-3 py-2 rounded-lg text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    Piezas mínimas
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="50"
                    value={promoMinQty}
                    onChange={(e) => setPromoMinQty(e.target.value)}
                    className="bizu-input w-full px-3 py-2 rounded-lg text-sm font-mono-num"
                  />
                </div>
              </div>
            )}

            {promoType === 'fixed_combo' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    Descuento fijo ($)
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.5"
                    value={promoFixed}
                    onChange={(e) => setPromoFixed(e.target.value)}
                    className="bizu-input w-full px-3 py-2 rounded-lg text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    Piezas mínimas
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="50"
                    value={promoMinQty}
                    onChange={(e) => setPromoMinQty(e.target.value)}
                    className="bizu-input w-full px-3 py-2 rounded-lg text-sm font-mono-num"
                  />
                </div>
              </div>
            )}

            {promoType === 'happy_hour' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    Hora inicio
                  </label>
                  <input
                    type="time"
                    value={promoStartHour}
                    onChange={(e) => setPromoStartHour(e.target.value)}
                    className="bizu-input w-full px-3 py-2 rounded-lg text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    Hora fin
                  </label>
                  <input
                    type="time"
                    value={promoEndHour}
                    onChange={(e) => setPromoEndHour(e.target.value)}
                    className="bizu-input w-full px-3 py-2 rounded-lg text-sm font-mono-num"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Nota interna (opcional)
              </label>
              <input
                type="text"
                maxLength={200}
                value={promoNotes}
                onChange={(e) => setPromoNotes(e.target.value)}
                placeholder="Ej. Solo aplica en mostrador de lunes a viernes"
                className="bizu-input w-full px-3 py-2 rounded-lg text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="bizu-btn-primary w-full py-2.5 px-4 rounded-lg text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{busy ? 'Guardando...' : 'Guardar Promoción'}</span>
            </button>
          </form>

          <div className="bizu-card p-4 sm:p-5 lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                Promociones Configuradas ({branchPromos.length})
              </h2>
              <span className="text-xs text-[var(--text-muted)]">
                Se aplican automáticamente en el Punto de Venta
              </span>
            </div>

            {branchPromos.length === 0 ? (
              <div className="p-8 text-center text-sm text-[var(--text-muted)] bizu-subtle rounded-lg">
                Aún no tienes promociones creadas. Crea un 2×1 o Happy Hour a la izquierda.
              </div>
            ) : (
              <div className="space-y-2.5">
                {branchPromos.map((p) => (
                  <div
                    key={p.id}
                    className="bizu-subtle p-3.5 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display font-bold text-sm text-[var(--text-primary)]">
                          {p.name}
                        </span>
                        <span className="text-xs font-semibold text-[var(--accent-secondary)]">
                          {PROMOTION_TYPE_LABELS[p.type]}
                        </span>
                        <span
                          className={`text-xs font-bold ${
                            p.active ? 'text-[var(--status-ok)]' : 'text-[var(--text-muted)]'
                          }`}
                        >
                          · {p.active ? 'Activa' : 'Pausada'}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] mt-1">
                        {p.type === '2x1' && 'Regala la pieza más económica por cada par.'}
                        {(p.type === 'percent_discount' || p.type === 'happy_hour') &&
                          `${p.discountPercent}% de descuento desde ${p.minQty} pza(s)`}
                        {p.type === 'fixed_combo' &&
                          `-${formatCurrency(p.fixedAmount)} al llevar ${p.minQty}+ pza(s)`}
                        {p.categoryFilter ? ` · Categoría: ${p.categoryFilter}` : ' · Todo el catálogo'}
                        {p.startHour && p.endHour ? ` · Horario ${p.startHour}–${p.endHour}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleTogglePromo(p)}
                        className="bizu-btn-secondary px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                      >
                        {p.active ? 'Pausar' : 'Activar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeletePromo(p)}
                        className="p-2 rounded-lg text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] cursor-pointer"
                        title="Eliminar promoción"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: PROGRAMA DE LEALTAD Y PUNTOS */}
      {tab === 'lealtad' && (
        <div className="space-y-4">
          <div className="bizu-card p-4 sm:p-5 grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
            <label className="flex items-center gap-2.5 text-sm font-semibold text-[var(--text-primary)] cursor-pointer">
              <input
                type="checkbox"
                checked={preferences.loyaltyEnabled}
                onChange={(e) =>
                  onUpdatePreferences({ ...preferences, loyaltyEnabled: e.target.checked })
                }
                className="w-4 h-4 accent-[var(--accent-primary)]"
              />
              <span>Activar acumulación automática de puntos</span>
            </label>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                % que acumula el cliente en puntos ($1 = 1 pto)
              </label>
              <input
                type="number"
                min="0"
                max="50"
                step="0.5"
                value={preferences.loyaltyPointsPercent}
                onChange={(e) =>
                  onUpdatePreferences({
                    ...preferences,
                    loyaltyPointsPercent: Math.min(50, Math.max(0, Number(e.target.value) || 0)),
                  })
                }
                className="bizu-input w-full px-3 py-2 rounded-lg text-sm font-mono-num"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Meta de sellos / visitas para premio
              </label>
              <input
                type="number"
                min="2"
                max="100"
                value={preferences.loyaltyStampGoal}
                onChange={(e) =>
                  onUpdatePreferences({
                    ...preferences,
                    loyaltyStampGoal: Math.min(100, Math.max(2, parseInt(e.target.value, 10) || 10)),
                  })
                }
                className="bizu-input w-full px-3 py-2 rounded-lg text-sm font-mono-num"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <form onSubmit={handleAdjustCustomerWallet} className="bizu-card p-4 sm:p-5 lg:col-span-4 space-y-3">
              <h2 className="font-display text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Gift className="w-4 h-4 text-[var(--accent-primary)]" />
                Ajuste / Bonificación Manual
              </h2>
              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  Cliente
                </label>
                <select
                  value={bonusCustomerId}
                  onChange={(e) => setBonusCustomerId(e.target.value)}
                  className="bizu-input w-full px-3 py-2 rounded-lg text-sm"
                >
                  <option value="">Selecciona un cliente...</option>
                  {filteredCustomers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.loyaltyPoints ?? 0} pts · {formatCurrency(c.storeCreditBalance ?? 0)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    Puntos (+/-)
                  </label>
                  <input
                    type="number"
                    step="1"
                    value={bonusPoints}
                    onChange={(e) => setBonusPoints(e.target.value)}
                    placeholder="Ej. 50 o -20"
                    className="bizu-input w-full px-3 py-2 rounded-lg text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    Saldo a favor ($)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    value={bonusCredit}
                    onChange={(e) => setBonusCredit(e.target.value)}
                    placeholder="Ej. 100"
                    className="bizu-input w-full px-3 py-2 rounded-lg text-sm font-mono-num"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="bizu-btn-primary w-full py-2.5 rounded-lg text-sm font-bold cursor-pointer"
              >
                {busy ? 'Aplicando...' : 'Aplicar al Monedero'}
              </button>
            </form>

            <div className="bizu-card p-4 sm:p-5 lg:col-span-8 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                  Tarjetas de Sellos y Monederos ({filteredCustomers.length})
                </h2>
                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type="text"
                    value={custSearch}
                    onChange={(e) => setCustSearch(e.target.value)}
                    placeholder="Buscar cliente o teléfono..."
                    className="bizu-input w-full pl-9 pr-3 py-1.5 rounded-lg text-sm"
                  />
                </div>
              </div>

              {filteredCustomers.length === 0 ? (
                <div className="p-8 text-center text-sm text-[var(--text-muted)] bizu-subtle rounded-lg">
                  No hay clientes registrados todavía. Agrégalos desde Punto de Venta o Base de Datos.
                </div>
              ) : (
                <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                  {filteredCustomers.map((c) => {
                    const goal = Math.max(2, preferences.loyaltyStampGoal);
                    const stampsInCycle = c.visitsCount % goal;
                    const rewardsEarned = Math.floor(c.visitsCount / goal);
                    const pct = Math.min(100, Math.round((stampsInCycle / goal) * 100));
                    const waMessage = `Hola ${c.name}, en ${preferences.businessName} tienes ${c.loyaltyPoints ?? 0} puntos acumulados, ${formatCurrency(c.storeCreditBalance ?? 0)} en saldo a favor y ${stampsInCycle}/${goal} sellos para tu próximo premio. ¡Te esperamos!`;
                    return (
                      <div
                        key={c.id}
                        className="bizu-perf-list bizu-subtle p-3.5 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-display font-bold text-sm text-[var(--text-primary)]">
                              {c.name}
                            </span>
                            {c.phone && (
                              <span className="text-xs font-mono-num text-[var(--text-muted)]">
                                · {c.phone}
                              </span>
                            )}
                            {rewardsEarned > 0 && (
                              <span className="text-xs font-bold text-[var(--status-ok)]">
                                · {rewardsEarned} premio(s) completado(s)
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]">
                            <span className="font-mono-num font-bold text-[var(--accent-primary)]">
                              {roundMoney(c.loyaltyPoints ?? 0)} pts
                            </span>
                            <span>·</span>
                            <span className="font-mono-num font-bold text-[var(--status-ok)]">
                              Saldo a favor: {formatCurrency(c.storeCreditBalance ?? 0)}
                            </span>
                            <span>·</span>
                            <span className="font-mono-num">
                              Sellos: {stampsInCycle} / {goal}
                            </span>
                          </div>
                          <div className="w-full max-w-xs h-2 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                            <div
                              className="h-full bg-[var(--accent-primary)]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>

                        <a
                          href={buildWhatsAppUrl(c.phone, waMessage)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="bizu-btn-secondary px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                        >
                          <MessageCircle className="w-3.5 h-3.5 text-[#16A34A]" />
                          <span>Enviar Saldo WA</span>
                        </a>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: DEVOLUCIONES PARCIALES Y REEMBOLSOS */}
      {tab === 'devoluciones' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form onSubmit={handleCreateRefund} className="bizu-card p-4 sm:p-5 lg:col-span-6 space-y-3.5">
            <h2 className="font-display text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-[var(--accent-primary)]" />
              Registrar Devolución Parcial o Total
            </h2>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Selecciona la venta del turno actual
              </label>
              <select
                value={selectedOrderId}
                onChange={(e) => {
                  setSelectedOrderId(e.target.value);
                  setReturnQtys({});
                  setManualRefundAmount('');
                }}
                className="bizu-input w-full px-3 py-2 rounded-lg text-sm"
              >
                <option value="">-- Elegir ticket / comanda --</option>
                {orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.folio} · {o.time} · {formatCurrency(o.amount)} · {o.description.slice(0, 42)}
                  </option>
                ))}
              </select>
            </div>

            {selectedOrder && selectedOrderMeta && selectedOrderMeta.items.length > 0 && (
              <div className="bizu-subtle p-3 rounded-lg space-y-2">
                <p className="text-xs font-bold text-[var(--text-secondary)]">
                  Elige cuántas piezas devolver de cada producto:
                </p>
                {selectedOrderMeta.items.map((it, idx) => {
                  const chosen = returnQtys[idx] ?? 0;
                  return (
                    <div
                      key={`${it.productId}_${idx}`}
                      className="flex items-center justify-between gap-2 text-sm py-1 border-b border-[var(--border-subtle)] last:border-b-0"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--text-primary)] truncate">
                          {it.name}
                        </div>
                        <div className="text-xs text-[var(--text-muted)] font-mono-num">
                          Vendido: {it.qty} · Total línea: {formatCurrency(it.lineTotal)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setReturnQtys((prev) => ({
                              ...prev,
                              [idx]: Math.max(0, (prev[idx] ?? 0) - 1),
                            }))
                          }
                          className="bizu-btn-secondary w-8 h-8 rounded-md font-bold cursor-pointer"
                        >
                          -
                        </button>
                        <span className="w-8 text-center font-mono-num font-bold text-sm">
                          {chosen}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setReturnQtys((prev) => ({
                              ...prev,
                              [idx]: Math.min(it.qty, (prev[idx] ?? 0) + 1),
                            }))
                          }
                          className="bizu-btn-secondary w-8 h-8 rounded-md font-bold cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {selectedOrder && (!selectedOrderMeta || selectedOrderMeta.items.length === 0) && (
              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  Monto a reembolsar (máx. {formatCurrency(refundState.remainingRefundable)})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={refundState.remainingRefundable}
                  value={manualRefundAmount}
                  onChange={(e) => setManualRefundAmount(e.target.value)}
                  placeholder={String(refundState.remainingRefundable)}
                  className="bizu-input w-full px-3 py-2 rounded-lg text-sm font-mono-num"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  Forma de devolución
                </label>
                <select
                  value={refundMethod}
                  onChange={(e) => setRefundMethod(e.target.value as RefundMethod)}
                  className="bizu-input w-full px-3 py-2 rounded-lg text-sm"
                >
                  {(Object.keys(REFUND_METHOD_LABELS) as RefundMethod[]).map((m) => (
                    <option key={m} value={m}>
                      {REFUND_METHOD_LABELS[m]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  Cliente {refundMethod === 'saldo_favor' ? '(obligatorio)' : '(opcional)'}
                </label>
                <select
                  value={refundCustomerId}
                  onChange={(e) => setRefundCustomerId(e.target.value)}
                  className="bizu-input w-full px-3 py-2 rounded-lg text-sm"
                >
                  <option value="">Mostrador / Sin asignar</option>
                  {filteredCustomers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm text-[var(--text-primary)] cursor-pointer">
              <input
                type="checkbox"
                checked={restoreStock}
                onChange={(e) => setRestoreStock(e.target.checked)}
                className="w-4 h-4 accent-[var(--accent-primary)]"
              />
              <span>Regresar automáticamente las piezas al inventario (Kardex)</span>
            </label>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Motivo de la devolución
              </label>
              <input
                type="text"
                required
                maxLength={180}
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="Ej. Producto equivocado, cambio de talla, cliente canceló pieza..."
                className="bizu-input w-full px-3 py-2 rounded-lg text-sm"
              />
            </div>

            {selectedOrder && refundState.alreadyRefunded > 0 && (
              <div className="text-xs rounded-lg px-3 py-2 bg-[var(--status-warn-bg)] text-[var(--status-warn)] font-mono-num">
                Devoluciones previas: {formatCurrency(refundState.alreadyRefunded)} · Saldo disponible para devolver:{' '}
                {formatCurrency(refundState.remainingRefundable)}
              </div>
            )}

            {selectedOrder && refundState.exceedsRemaining && (
              <p className="text-xs font-semibold text-[var(--status-danger)]">
                El total seleccionado ({formatCurrency(computedRefundTotal)}) supera el saldo reembolsable restante ({formatCurrency(refundState.remainingRefundable)}).
              </p>
            )}

            <div className="flex items-center justify-between pt-1">
              <span className="text-sm font-semibold text-[var(--text-secondary)]">
                Total a devolver:
              </span>
              <span className="font-mono-num text-xl font-bold text-[var(--accent-primary)]">
                {formatCurrency(computedRefundTotal)}
              </span>
            </div>

            <button
              type="submit"
              disabled={
                busy ||
                computedRefundTotal <= 0 ||
                refundState.remainingRefundable < 0.01 ||
                refundState.exceedsRemaining
              }
              className="bizu-btn-primary w-full py-2.5 px-4 rounded-lg text-sm font-bold cursor-pointer disabled:opacity-50"
            >
              {busy ? 'Procesando devolución...' : 'Confirmar Devolución Formal'}
            </button>
          </form>

          <div className="bizu-card p-4 sm:p-5 lg:col-span-6 space-y-3">
            <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
              Historial de Devoluciones ({branchRefunds.length})
            </h2>

            {branchRefunds.length === 0 ? (
              <div className="p-8 text-center text-sm text-[var(--text-muted)] bizu-subtle rounded-lg">
                No se han registrado devoluciones en esta sucursal.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
                {branchRefunds.map((r) => {
                  const items = parseRefundItems(r.itemsJson);
                  return (
                    <div key={r.id} className="bizu-perf-list bizu-subtle p-3.5 rounded-lg space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-display font-bold text-sm text-[var(--text-primary)]">
                          {r.folio}{' '}
                          <span className="text-xs font-normal text-[var(--text-muted)]">
                            · Ticket {r.orderFolio} · {r.date} {r.time}
                          </span>
                        </div>
                        <span className="font-mono-num font-bold text-sm text-[var(--status-danger)]">
                          -{formatCurrency(r.amount)}
                        </span>
                      </div>
                      <div className="text-xs text-[var(--text-secondary)]">
                        {REFUND_METHOD_LABELS[r.refundMethod]}
                        {r.customerName ? ` · Cliente: ${r.customerName}` : ''}
                        {r.restoredStock ? ' · Stock restaurado' : ''}
                      </div>
                      <div className="text-xs text-[var(--text-muted)]">
                        {items.map((it) => `${it.qty}× ${it.name}`).join(', ')} — Motivo: {r.reason}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
      {/* TAB 0: DIRECTORIO UNIFICADO DE CLIENTES CRM */}
      {tab === 'crm' && (
        <CustomerCrmPanel
          uid={uid}
          businessName={businessName}
          activeBranch={activeBranch}
          branches={branches.length > 0 ? branches : [activeBranch]}
          customers={customers}
          orders={orders}
          receivables={receivables}
          quotes={quotes}
          cfdiInvoices={cfdiInvoices}
          deliveryOrders={deliveryOrders}
          onNotify={onNotify}
          onJumpToInvoice={onJumpToInvoice}
          onJumpToQuotes={onJumpToQuotes}
          onJumpToReceivables={onJumpToReceivables}
        />
      )}
    </div>
  );
});
