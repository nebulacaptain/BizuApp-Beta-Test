import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChefHat,
  Clock,
  MapPin,
  Phone,
  Plus,
  Send,
  ShoppingBag,
  Sparkles,
  Trash2,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import {
  DELIVERY_PLATFORM_META,
  DELIVERY_STATUS_LABELS,
  parseDeliveryItems,
  type Branch,
  type DailyCut,
  type DeliveryOrderRecord,
  type DeliveryOrderStatus,
  type DeliveryPlatform,
  type Product,
} from '../types/bizu';
import { buildSimulatedDeliveryOrder } from '../services/deliveryService';
import type { AppPreferences } from '../utils/appPreferences';
import { formatCurrency, formatDateShortEs, roundMoney } from '../utils/calculations';

interface DeliveryHubViewProps {
  activeBranch: Branch;
  activeCut: DailyCut | null;
  deliveryOrders: DeliveryOrderRecord[];
  products: Product[];
  preferences: AppPreferences;
  onCreateDeliveryOrder: (params: {
    branchId: string;
    platform: DeliveryPlatform;
    externalFolio: string;
    customerName: string;
    customerPhone?: string;
    deliveryAddress?: string;
    items: { name: string; qty: number; unitPrice: number; notes?: string }[];
    commissionPercent: number;
    notes?: string;
  }) => Promise<void>;
  onAcceptAndChargeDelivery: (order: DeliveryOrderRecord) => Promise<void>;
  onUpdateDeliveryStatus: (orderId: string, status: DeliveryOrderStatus) => Promise<void>;
  onDeleteDeliveryOrder: (orderId: string) => Promise<void>;
}

const PLATFORMS: DeliveryPlatform[] = ['uber_eats', 'rappi', 'didi_food'];

export function DeliveryHubView({
  activeBranch,
  activeCut,
  deliveryOrders,
  products,
  preferences,
  onCreateDeliveryOrder,
  onAcceptAndChargeDelivery,
  onUpdateDeliveryStatus,
  onDeleteDeliveryOrder,
}: DeliveryHubViewProps) {
  const [platformFilter, setPlatformFilter] = useState<'all' | DeliveryPlatform>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | DeliveryOrderStatus>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [simulating, setSimulating] = useState<DeliveryPlatform | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showManualForm, setShowManualForm] = useState(false);

  // Manual order entry state
  const [manualPlatform, setManualPlatform] = useState<DeliveryPlatform>('uber_eats');
  const [manualFolio, setManualFolio] = useState('');
  const [manualCustomer, setManualCustomer] = useState('');
  const [manualPhone, setManualPhone] = useState('');
  const [manualAddress, setManualAddress] = useState('');
  const [manualDesc, setManualDesc] = useState('');
  const [manualTotal, setManualTotal] = useState('');
  const [manualNotes, setManualNotes] = useState('');
  const [savingManual, setSavingManual] = useState(false);

  const showMsg = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const filteredOrders = useMemo(() => {
    return deliveryOrders.filter((o) => {
      if (platformFilter !== 'all' && o.platform !== platformFilter) return false;
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      return true;
    });
  }, [deliveryOrders, platformFilter, statusFilter]);

  const kpis = useMemo(() => {
    const active = deliveryOrders.filter((o) => o.status !== 'cancelado');
    const incoming = deliveryOrders.filter((o) => o.status === 'entrante').length;
    const gross = roundMoney(active.reduce((s, o) => s + o.subtotal, 0));
    const commissions = roundMoney(active.reduce((s, o) => s + o.commissionAmount, 0));
    const net = roundMoney(active.reduce((s, o) => s + o.netAmount, 0));
    const byPlatform = PLATFORMS.map((p) => {
      const list = active.filter((o) => o.platform === p);
      return {
        platform: p,
        count: list.length,
        gross: roundMoney(list.reduce((s, o) => s + o.subtotal, 0)),
        commissions: roundMoney(list.reduce((s, o) => s + o.commissionAmount, 0)),
        net: roundMoney(list.reduce((s, o) => s + o.netAmount, 0)),
      };
    });
    return { incoming, count: active.length, gross, commissions, net, byPlatform };
  }, [deliveryOrders]);

  async function handleSimulateOrder(platform: DeliveryPlatform) {
    setSimulating(platform);
    try {
      const sim = buildSimulatedDeliveryOrder(platform, products, preferences.deliveryConfig);
      await onCreateDeliveryOrder({
        branchId: activeBranch.id,
        ...sim,
      });
      showMsg(
        'ok',
        `Pedido simulado ${sim.externalFolio} recibido desde ${DELIVERY_PLATFORM_META[platform].label}.`,
      );
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'No se pudo simular el pedido.');
    } finally {
      setSimulating(null);
    }
  }

  async function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    const amount = parseFloat(manualTotal) || 0;
    if (!manualFolio.trim() || !manualCustomer.trim() || amount <= 0) {
      showMsg('err', 'Captura folio de la app, nombre del cliente y total mayor a $0.');
      return;
    }
    setSavingManual(true);
    try {
      const comm =
        preferences.deliveryConfig.platforms[manualPlatform]?.commissionPercent ??
        DELIVERY_PLATFORM_META[manualPlatform].defaultCommission;
      await onCreateDeliveryOrder({
        branchId: activeBranch.id,
        platform: manualPlatform,
        externalFolio: manualFolio.trim().toUpperCase(),
        customerName: manualCustomer.trim(),
        customerPhone: manualPhone.trim(),
        deliveryAddress: manualAddress.trim(),
        items: [
          {
            name: manualDesc.trim() || `Pedido ${DELIVERY_PLATFORM_META[manualPlatform].label}`,
            qty: 1,
            unitPrice: roundMoney(amount),
          },
        ],
        commissionPercent: comm,
        notes: manualNotes.trim(),
      });
      setManualFolio('');
      setManualCustomer('');
      setManualPhone('');
      setManualAddress('');
      setManualDesc('');
      setManualTotal('');
      setManualNotes('');
      setShowManualForm(false);
      showMsg('ok', 'Pedido de delivery registrado en la cola entrante.');
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'No se pudo guardar el pedido.');
    } finally {
      setSavingManual(false);
    }
  }

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0">
      {/* Header + Sandbox Order Simulator */}
      <div className="bizu-card p-4 space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-lg sm:text-xl font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Truck className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
              <span>Hub de Pedidos Delivery (Uber Eats · Rappi · DiDi Food)</span>
            </h1>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Acepta pedidos externos en 1 clic, regístralos automáticamente en tu corte del día y controla comisiones por plataforma.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowManualForm((v) => !v)}
              className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showManualForm ? 'Cerrar Captura' : 'Capturar Manual'}</span>
            </button>
          </div>
        </div>

        {/* Sandbox Simulator Strip */}
        <div className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 text-xs">
            <Sparkles className="w-4 h-4 text-[var(--accent-secondary)] shrink-0" />
            <span className="font-semibold text-[var(--text-primary)]">
              Simulador de Pedidos Entrantes ({preferences.deliveryConfig.sandboxMode ? 'Modo Sandbox' : 'Prueba Webhook'}):
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {PLATFORMS.map((p) => {
              const meta = DELIVERY_PLATFORM_META[p];
              return (
                <button
                  key={p}
                  type="button"
                  disabled={simulating !== null}
                  onClick={() => void handleSimulateOrder(p)}
                  className="px-3 py-1.5 text-xs font-bold rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:border-[var(--accent-secondary)] text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: meta.accentColor }}
                  />
                  <span>{simulating === p ? 'Recibiendo...' : `+ ${meta.label}`}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* KPI Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
            <div className="text-[11px] font-semibold text-[var(--text-muted)]">Pedidos Entrantes</div>
            <div className="font-mono-num text-xl font-extrabold text-[var(--status-warn)]">
              {kpis.incoming}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
            <div className="text-[11px] font-semibold text-[var(--text-muted)]">Venta Bruta Apps</div>
            <div className="font-mono-num text-xl font-extrabold text-[var(--text-primary)]">
              {formatCurrency(kpis.gross)}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
            <div className="text-[11px] font-semibold text-[var(--text-muted)]">Comisiones Plataformas</div>
            <div className="font-mono-num text-xl font-extrabold text-[var(--status-danger)]">
              -{formatCurrency(kpis.commissions)}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
            <div className="text-[11px] font-semibold text-[var(--text-muted)]">Ingreso Neto Estimado</div>
            <div className="font-mono-num text-xl font-extrabold text-[var(--status-ok)]">
              {formatCurrency(kpis.net)}
            </div>
          </div>
        </div>

        {/* Per-Platform Breakdown */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {kpis.byPlatform.map((row) => {
            const meta = DELIVERY_PLATFORM_META[row.platform];
            const commPct = preferences.deliveryConfig.platforms[row.platform]?.commissionPercent ?? meta.defaultCommission;
            return (
              <div
                key={row.platform}
                className="px-3 py-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: meta.accentColor }}
                  />
                  <div className="min-w-0">
                    <div className="font-bold text-[var(--text-primary)] truncate">
                      {meta.label} ({row.count})
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Comisión {commPct}% · -{formatCurrency(row.commissions)}
                    </div>
                  </div>
                </div>
                <div className="text-right font-mono-num shrink-0">
                  <div className="font-bold text-[var(--status-ok)]">{formatCurrency(row.net)}</div>
                  <div className="text-[10px] text-[var(--text-muted)]">Bruto {formatCurrency(row.gross)}</div>
                </div>
              </div>
            );
          })}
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

      {/* Optional Manual Delivery Entry Form */}
      {showManualForm && (
        <form onSubmit={(e) => void handleManualSubmit(e)} className="bizu-card p-4 space-y-3">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--accent-secondary)]">
            Registrar Pedido Externo Manualmente
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <select
              value={manualPlatform}
              onChange={(e) => setManualPlatform(e.target.value as DeliveryPlatform)}
              className="bizu-input sm:col-span-3 px-2.5 py-2 text-xs rounded-md font-bold"
            >
              {PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {DELIVERY_PLATFORM_META[p].label} ({preferences.deliveryConfig.platforms[p]?.commissionPercent}% com.)
                </option>
              ))}
            </select>
            <input
              type="text"
              value={manualFolio}
              onChange={(e) => setManualFolio(e.target.value.toUpperCase())}
              placeholder="Folio App (ej. UE-4821) *"
              required
              className="bizu-input sm:col-span-3 px-2.5 py-2 text-xs font-mono-num rounded-md"
            />
            <input
              type="text"
              value={manualCustomer}
              onChange={(e) => setManualCustomer(e.target.value)}
              placeholder="Nombre del cliente *"
              required
              className="bizu-input sm:col-span-4 px-2.5 py-2 text-xs rounded-md"
            />
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={manualTotal}
              onChange={(e) => setManualTotal(e.target.value)}
              placeholder="Total $ *"
              required
              className="bizu-input sm:col-span-2 px-2.5 py-2 text-xs font-mono-num font-bold rounded-md"
            />
            <input
              type="text"
              value={manualDesc}
              onChange={(e) => setManualDesc(e.target.value)}
              placeholder="Productos del pedido (ej. 2x Latte, 1x Baguette)"
              className="bizu-input sm:col-span-5 px-2.5 py-2 text-xs rounded-md"
            />
            <input
              type="text"
              value={manualAddress}
              onChange={(e) => setManualAddress(e.target.value)}
              placeholder="Dirección / Referencia"
              className="bizu-input sm:col-span-4 px-2.5 py-2 text-xs rounded-md"
            />
            <input
              type="text"
              value={manualPhone}
              onChange={(e) => setManualPhone(e.target.value)}
              placeholder="Teléfono"
              className="bizu-input sm:col-span-3 px-2.5 py-2 text-xs rounded-md"
            />
            <input
              type="text"
              value={manualNotes}
              onChange={(e) => setManualNotes(e.target.value)}
              placeholder="Notas del repartidor o cliente..."
              className="bizu-input sm:col-span-9 px-2.5 py-2 text-xs rounded-md"
            />
            <button
              type="submit"
              disabled={savingManual}
              className="bizu-btn-primary sm:col-span-3 px-3 py-2 text-xs font-bold rounded-md cursor-pointer disabled:opacity-60"
            >
              {savingManual ? 'Guardando...' : 'Agregar a Cola Delivery'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', ...PLATFORMS] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPlatformFilter(p)}
              className={`px-2.5 py-1 text-xs font-bold rounded-md border cursor-pointer ${
                platformFilter === p
                  ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] border-[var(--accent-primary)]'
                  : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
              }`}
            >
              {p === 'all' ? 'Todas las Apps' : DELIVERY_PLATFORM_META[p].label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'entrante', 'aceptado', 'preparando', 'enviado', 'cancelado'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md border cursor-pointer ${
                statusFilter === st
                  ? 'bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)] border-[var(--accent-secondary-border)]'
                  : 'bg-[var(--bg-subtle)] text-[var(--text-muted)] border-[var(--border-subtle)]'
              }`}
            >
              {st === 'all' ? 'Todos' : DELIVERY_STATUS_LABELS[st]}
            </button>
          ))}
        </div>
      </div>

      {/* Orders Grid */}
      {filteredOrders.length === 0 ? (
        <div className="bizu-card p-10 text-center space-y-2">
          <ShoppingBag className="w-8 h-8 mx-auto text-[var(--text-muted)]" />
          <p className="text-sm font-semibold text-[var(--text-secondary)]">
            No hay pedidos de Delivery en esta vista
          </p>
          <p className="text-xs text-[var(--text-muted)]">
            Usa los botones de simulador arriba (+ Uber Eats / + Rappi / + DiDi Food) o captura un pedido manual para probar el flujo completo.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {filteredOrders.map((order) => {
            const meta = DELIVERY_PLATFORM_META[order.platform];
            const items = parseDeliveryItems(order.itemsJson);
            const isBusy = busyId === order.id;

            return (
              <article
                key={order.id}
                className="bizu-card p-4 space-y-3 border-l-4"
                style={{ borderLeftColor: meta.accentColor }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="text-[11px] font-extrabold px-2 py-0.5 rounded text-white"
                        style={{ backgroundColor: meta.accentColor }}
                      >
                        {meta.label}
                      </span>
                      <span className="font-mono-num text-sm font-extrabold text-[var(--text-primary)]">
                        {order.externalFolio}
                      </span>
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded border ${
                          order.status === 'entrante'
                            ? 'bg-[var(--status-warn-bg)] text-[var(--status-warn)] border-[var(--status-warn-border)]'
                            : order.status === 'cancelado'
                              ? 'bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]'
                              : 'bg-[var(--status-ok-bg)] text-[var(--status-ok)] border-[var(--status-ok-border)]'
                        }`}
                      >
                        {DELIVERY_STATUS_LABELS[order.status]}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-[var(--text-primary)] pt-0.5">
                      {order.customerName}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[var(--text-muted)]">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatDateShortEs(order.date)} · {order.time}
                      </span>
                      {order.customerPhone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3 h-3" />
                          {order.customerPhone}
                        </span>
                      )}
                    </div>
                    {order.deliveryAddress && (
                      <div className="text-[11px] text-[var(--text-muted)] inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">{order.deliveryAddress}</span>
                      </div>
                    )}
                  </div>

                  <div className="text-right font-mono-num shrink-0">
                    <div className="text-base font-extrabold text-[var(--text-primary)]">
                      {formatCurrency(order.subtotal)}
                    </div>
                    <div className="text-[10px] text-[var(--status-danger)]">
                      Com. {order.commissionPercent}% (-{formatCurrency(order.commissionAmount)})
                    </div>
                    <div className="text-[11px] font-bold text-[var(--status-ok)]">
                      Neto {formatCurrency(order.netAmount)}
                    </div>
                  </div>
                </div>

                {/* Items */}
                <div className="p-2.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-1 text-xs">
                  {items.map((it, idx) => (
                    <div key={idx} className="flex justify-between gap-2">
                      <span className="text-[var(--text-primary)] font-medium">
                        {it.qty}× {it.name}
                      </span>
                      <span className="font-mono-num text-[var(--text-secondary)]">
                        {formatCurrency(it.qty * it.unitPrice)}
                      </span>
                    </div>
                  ))}
                  {order.notes && (
                    <div className="pt-1 border-t border-[var(--border-subtle)] text-[11px] italic text-[var(--text-muted)]">
                      {order.notes}
                    </div>
                  )}
                </div>

                {/* Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {order.status === 'entrante' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          if (!activeCut || activeCut.status !== 'abierto') {
                            showMsg(
                              'err',
                              'Abre la caja del día primero para aceptar y registrar el pedido en tu corte.',
                            );
                            return;
                          }
                          setBusyId(order.id);
                          try {
                            await onAcceptAndChargeDelivery(order);
                            showMsg(
                              'ok',
                              `Pedido ${order.externalFolio} aceptado y registrado en el corte del día.`,
                            );
                          } catch (err) {
                            showMsg(
                              'err',
                              err instanceof Error ? err.message : 'No se pudo aceptar el pedido.',
                            );
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="bizu-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{isBusy ? 'Aceptando...' : 'Aceptar y Registrar en Corte'}</span>
                      </button>
                    )}

                    {order.status === 'aceptado' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setBusyId(order.id);
                          try {
                            await onUpdateDeliveryStatus(order.id, 'preparando');
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="bizu-btn-secondary inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-md cursor-pointer"
                      >
                        <ChefHat className="w-3.5 h-3.5 text-[var(--status-warn)]" />
                        <span>En Preparación</span>
                      </button>
                    )}

                    {(order.status === 'aceptado' || order.status === 'preparando') && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setBusyId(order.id);
                          try {
                            await onUpdateDeliveryStatus(order.id, 'enviado');
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="bizu-btn-primary inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-md cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Marcar Enviado</span>
                      </button>
                    )}

                    {order.status !== 'cancelado' && order.status !== 'enviado' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setBusyId(order.id);
                          try {
                            await onUpdateDeliveryStatus(order.id, 'cancelado');
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md bg-[var(--status-danger-bg)] text-[var(--status-danger)] border border-[var(--status-danger-border)] cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Rechazar</span>
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={async () => {
                      setBusyId(order.id);
                      try {
                        await onDeleteDeliveryOrder(order.id);
                      } finally {
                        setBusyId(null);
                      }
                    }}
                    title="Eliminar registro de pedido"
                    aria-label={`Eliminar pedido ${order.externalFolio}`}
                    className="p-1.5 text-[var(--text-muted)] hover:text-[var(--status-danger)] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
