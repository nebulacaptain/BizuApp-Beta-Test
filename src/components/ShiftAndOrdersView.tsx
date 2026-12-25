import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Banknote,
  CreditCard,
  Edit2,
  Landmark,
  MoreHorizontal,
  Plus,
  Save,
  Search,
  Ticket,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  formatOrderPaymentLabel,
  LIMITS,
  normalizePaymentMethod,
  type ActivePaymentMethod,
  type DailyCut,
  type Employee,
  type OrderRecord,
  type ShiftId,
} from '../types/bizu';
import {
  formatCurrency,
  getCurrentHHMM,
  nextOrderFolio,
  roundMoney,
} from '../utils/calculations';

interface Props {
  cut: DailyCut;
  employees: Employee[];
  orders: OrderRecord[];
  activeShift: ShiftId;
  defaultPaymentMethod?: ActivePaymentMethod;
  onActiveShiftChange: (shift: ShiftId) => void;
  onUpdateManagers: (shift1Manager: string, shift2Manager: string) => Promise<void>;
  onUpdateOpeningFunds: (values: {
    shift1OpeningFund?: number;
    shift2OpeningFund?: number;
  }) => Promise<void>;
  onAddOrder: (params: {
    folio: string;
    shift: ShiftId;
    time: string;
    description: string;
    paymentMethod: ActivePaymentMethod;
    paymentDetail: string;
    amount: number;
  }) => Promise<void>;
  onUpdateOrder: (
    orderId: string,
    params: {
      shift: ShiftId;
      time: string;
      description: string;
      paymentMethod: ActivePaymentMethod;
      paymentDetail: string;
      amount: number;
    },
  ) => Promise<void>;
  onDeleteOrder: (orderId: string) => Promise<void>;
  onQuickAddEmployee: (name: string, role: string) => Promise<void>;
}

const PAYMENT_OPTIONS: { value: ActivePaymentMethod; label: string; icon: React.ReactNode }[] = [
  { value: 'efectivo', label: 'Efectivo', icon: <Banknote className="w-4 h-4" /> },
  { value: 'tarjeta', label: 'Tarjeta', icon: <CreditCard className="w-4 h-4" /> },
  { value: 'transferencia', label: 'Transferencia', icon: <Landmark className="w-4 h-4" /> },
  { value: 'cupon', label: 'Cupón', icon: <Ticket className="w-4 h-4" /> },
  { value: 'otro', label: 'Otros', icon: <MoreHorizontal className="w-4 h-4" /> },
];

export function ShiftAndOrdersView({
  cut,
  employees,
  orders,
  activeShift,
  defaultPaymentMethod = 'efectivo',
  onActiveShiftChange,
  onUpdateManagers,
  onUpdateOpeningFunds,
  onAddOrder,
  onUpdateOrder,
  onDeleteOrder,
  onQuickAddEmployee,
}: Props) {
  const isClosed = cut.status === 'cerrado';
  const activeEmployees = useMemo(() => employees.filter((e) => e.active), [employees]);

  // Opening funds quick inputs in Turno header
  const [fund1Input, setFund1Input] = useState(String(cut.shift1OpeningFund));
  const [fund2Input, setFund2Input] = useState(String(cut.shift2OpeningFund));
  const [savingFund, setSavingFund] = useState<ShiftId | null>(null);
  const [fundSavedMsg, setFundSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    setFund1Input(String(cut.shift1OpeningFund));
    setFund2Input(String(cut.shift2OpeningFund));
  }, [cut.id, cut.shift1OpeningFund, cut.shift2OpeningFund]);

  // New order form
  const [paymentMethod, setPaymentMethod] = useState<ActivePaymentMethod>(defaultPaymentMethod);
  useEffect(() => {
    setPaymentMethod(defaultPaymentMethod);
  }, [defaultPaymentMethod]);
  const [paymentDetail, setPaymentDetail] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [receivedInput, setReceivedInput] = useState('');
  const [description, setDescription] = useState('');
  const [timeInput, setTimeInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Filters
  const [shiftFilter, setShiftFilter] = useState<'all' | ShiftId>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | ActivePaymentMethod>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Quick add employee
  const [showQuickEmp, setShowQuickEmp] = useState(false);
  const [quickEmpName, setQuickEmpName] = useState('');
  const [quickEmpRole, setQuickEmpRole] = useState('Barista / Caja');
  const [savingEmp, setSavingEmp] = useState(false);

  // Edit order modal state
  const [editingOrder, setEditingOrder] = useState<OrderRecord | null>(null);
  const [editShift, setEditShift] = useState<ShiftId>('1');
  const [editTime, setEditTime] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editMethod, setEditMethod] = useState<ActivePaymentMethod>('efectivo');
  const [editDetail, setEditDetail] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const amountRef = useRef<HTMLInputElement>(null);

  const parsedAmountNum = parseFloat(amountInput.replace(',', '.'));
  const parsedReceivedNum = parseFloat(receivedInput.replace(',', '.'));
  const changeAmount =
    paymentMethod === 'efectivo' &&
    Number.isFinite(parsedAmountNum) &&
    parsedAmountNum > 0 &&
    Number.isFinite(parsedReceivedNum) &&
    parsedReceivedNum >= parsedAmountNum
      ? roundMoney(parsedReceivedNum - parsedAmountNum)
      : null;

  const filteredOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return orders.filter((o) => {
      if (shiftFilter !== 'all' && o.shift !== shiftFilter) return false;
      if (methodFilter !== 'all' && normalizePaymentMethod(o.paymentMethod) !== methodFilter) {
        return false;
      }
      if (q) {
        const hay = `${o.folio} ${o.description} ${formatOrderPaymentLabel(o)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, shiftFilter, methodFilter, searchTerm]);

  const filteredTotal = useMemo(
    () => filteredOrders.reduce((acc, o) => acc + o.amount, 0),
    [filteredOrders],
  );
  const shift1Total = useMemo(
    () => orders.filter((o) => o.shift === '1').reduce((acc, o) => acc + o.amount, 0),
    [orders],
  );
  const shift2Total = useMemo(
    () => orders.filter((o) => o.shift === '2').reduce((acc, o) => acc + o.amount, 0),
    [orders],
  );

  async function handleManagerChange(which: ShiftId, value: string) {
    if (isClosed) return;
    if (which === '1') {
      await onUpdateManagers(value, cut.shift2Manager);
    } else {
      await onUpdateManagers(cut.shift1Manager, value);
    }
  }

  async function handleSaveFund(which: ShiftId) {
    if (isClosed) return;
    const raw = parseFloat((which === '1' ? fund1Input : fund2Input).replace(',', '.'));
    const safe = Number.isFinite(raw) && raw >= 0 ? Math.min(LIMITS.MAX_FUND, roundMoney(raw)) : 0;
    setSavingFund(which);
    setFundSavedMsg(null);
    try {
      if (which === '1') {
        await onUpdateOpeningFunds({ shift1OpeningFund: safe });
        setFund1Input(String(safe));
        setFundSavedMsg('Fondo Turno 1 guardado');
      } else {
        await onUpdateOpeningFunds({ shift2OpeningFund: safe });
        setFund2Input(String(safe));
        setFundSavedMsg('Fondo Turno 2 guardado');
      }
    } finally {
      setSavingFund(null);
    }
  }

  async function handleOrderSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isClosed) return;
    setFormError(null);

    if (!Number.isFinite(parsedAmountNum) || parsedAmountNum <= 0) {
      setFormError('Ingresa un monto válido mayor a $0.00.');
      amountRef.current?.focus();
      return;
    }
    if (parsedAmountNum > LIMITS.MAX_AMOUNT) {
      setFormError(`El monto no puede superar ${formatCurrency(LIMITS.MAX_AMOUNT)}.`);
      return;
    }
    if (paymentMethod === 'otro' && !paymentDetail.trim()) {
      setFormError('Especifica cuál es el método de pago en "Otros".');
      return;
    }

    setSubmitting(true);
    try {
      const folio = nextOrderFolio(orders);
      const time = /^\d{2}:\d{2}$/.test(timeInput) ? timeInput : getCurrentHHMM();
      await onAddOrder({
        folio,
        shift: activeShift,
        time,
        description,
        paymentMethod,
        paymentDetail: paymentMethod === 'otro' ? paymentDetail.trim() : '',
        amount: parsedAmountNum,
      });
      setAmountInput('');
      setReceivedInput('');
      setDescription('');
      setPaymentDetail('');
      setTimeInput('');
      amountRef.current?.focus();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Error al registrar la comanda.');
    } finally {
      setSubmitting(false);
    }
  }

  function openEditModal(order: OrderRecord) {
    setEditingOrder(order);
    setEditShift(order.shift);
    setEditTime(order.time);
    setEditDesc(order.description);
    setEditMethod(normalizePaymentMethod(order.paymentMethod));
    setEditDetail(order.paymentDetail || '');
    setEditAmount(String(order.amount));
    setEditError(null);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingOrder) return;
    setEditError(null);
    const parsed = parseFloat(editAmount.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setEditError('Ingresa un monto válido mayor a $0.00.');
      return;
    }
    if (editMethod === 'otro' && !editDetail.trim()) {
      setEditError('Especifica el método de pago en "Otros".');
      return;
    }
    setSavingEdit(true);
    try {
      await onUpdateOrder(editingOrder.id, {
        shift: editShift,
        time: /^\d{2}:\d{2}$/.test(editTime) ? editTime : editingOrder.time,
        description: editDesc,
        paymentMethod: editMethod,
        paymentDetail: editMethod === 'otro' ? editDetail.trim() : '',
        amount: parsed,
      });
      setEditingOrder(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'No se pudo actualizar la comanda.');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleQuickEmpSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!quickEmpName.trim()) return;
    setSavingEmp(true);
    try {
      await onQuickAddEmployee(quickEmpName.trim(), quickEmpRole.trim());
      setQuickEmpName('');
      setShowQuickEmp(false);
    } finally {
      setSavingEmp(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Encabezado de Jornada: Sucursal, Responsables y Fondo Inicial por Turno */}
      <section className="bizu-card rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[var(--border-subtle)]">
          <div>
            <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              Control de Turnos y Fondo de Apertura
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Sucursal {cut.branchName} · Fecha {cut.date} ·{' '}
              <span className={isClosed ? 'text-red-500 font-semibold' : 'text-[var(--status-ok)] font-semibold'}>
                {isClosed ? 'Jornada cerrada y validada' : 'Jornada abierta'}
              </span>
              {fundSavedMsg ? ` · ${fundSavedMsg}` : ''}
            </p>
          </div>
          {!isClosed && (
            <button
              type="button"
              onClick={() => setShowQuickEmp((v) => !v)}
              className="bizu-btn-secondary inline-flex items-center gap-1.5 text-xs font-medium px-3 py-2 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              Añadir empleado
            </button>
          )}
        </div>

        {showQuickEmp && !isClosed && (
          <form
            onSubmit={handleQuickEmpSubmit}
            className="mt-4 p-4 rounded-lg bizu-subtle flex flex-wrap items-end gap-3"
          >
            <div className="flex-1 min-w-[200px]">
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Nombre del nuevo empleado
              </label>
              <input
                type="text"
                value={quickEmpName}
                onChange={(e) => setQuickEmpName(e.target.value)}
                maxLength={LIMITS.NAME_MAX}
                placeholder="Ej. María Fernanda López"
                className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
                required
              />
            </div>
            <div className="w-48">
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Puesto
              </label>
              <input
                type="text"
                value={quickEmpRole}
                onChange={(e) => setQuickEmpRole(e.target.value)}
                maxLength={LIMITS.ROLE_MAX}
                placeholder="Barista / Caja"
                className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={savingEmp}
                className="bizu-btn-primary px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
              >
                {savingEmp ? 'Guardando...' : 'Guardar empleado'}
              </button>
              <button
                type="button"
                onClick={() => setShowQuickEmp(false)}
                className="px-3 py-2 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-5">
          {/* Turno 1: Responsable + Fondo inicial */}
          <div className="p-4 rounded-xl bizu-subtle space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="select-shift1-manager"
                className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5"
              >
                <UserCheck className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                Turno 1 (Matutino)
              </label>
              <span className="font-mono-num text-xs text-[var(--text-muted)]">
                Ventas:{' '}
                <strong className="text-[var(--accent-primary)]">
                  {formatCurrency(shift1Total)}
                </strong>
              </span>
            </div>

            <select
              id="select-shift1-manager"
              value={cut.shift1Manager}
              disabled={isClosed}
              onChange={(e) => void handleManagerChange('1', e.target.value)}
              className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
            >
              <option value="">Seleccionar responsable del Turno 1...</option>
              {activeEmployees.map((emp) => (
                <option key={emp.id} value={emp.name}>
                  {emp.name} {emp.role ? `— ${emp.role}` : ''}
                </option>
              ))}
              {cut.shift1Manager &&
                !activeEmployees.some((e) => e.name === cut.shift1Manager) && (
                  <option value={cut.shift1Manager}>{cut.shift1Manager}</option>
                )}
            </select>

            <div className="flex items-center gap-2">
              <div className="flex-1 flex items-center bizu-input rounded-lg overflow-hidden focus-within:border-[var(--accent-primary)]">
                <span className="shrink-0 px-3 py-2 text-xs font-mono-num text-[var(--text-muted)] bg-[var(--bg-subtle)] border-r border-[var(--border-subtle)] select-none whitespace-nowrap">
                  Inicio $
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max={LIMITS.MAX_FUND}
                  disabled={isClosed}
                  value={fund1Input}
                  onChange={(e) => setFund1Input(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleSaveFund('1');
                    }
                  }}
                  aria-label="Cantidad con la que inicia Turno 1"
                  className="flex-1 min-w-0 bg-transparent px-3 py-2 text-sm font-mono-num font-semibold text-[var(--text-primary)] outline-none"
                />
              </div>
              {!isClosed && (
                <button
                  type="button"
                  disabled={savingFund === '1'}
                  onClick={() => void handleSaveFund('1')}
                  className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  {savingFund === '1' ? '...' : 'Guardar'}
                </button>
              )}
            </div>
          </div>

          {/* Turno 2: Responsable + Fondo inicial */}
          <div className="p-4 rounded-xl bizu-subtle space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="select-shift2-manager"
                className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5"
              >
                <UserCheck className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
                Turno 2 (Vespertino)
              </label>
              <span className="font-mono-num text-xs text-[var(--text-muted)]">
                Ventas:{' '}
                <strong className="text-[var(--accent-primary)]">
                  {formatCurrency(shift2Total)}
                </strong>
              </span>
            </div>

            <select
              id="select-shift2-manager"
              value={cut.shift2Manager}
              disabled={isClosed}
              onChange={(e) => void handleManagerChange('2', e.target.value)}
              className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
            >
              <option value="">Seleccionar responsable del Turno 2...</option>
              {activeEmployees.map((emp) => (
                <option key={emp.id} value={emp.name}>
                  {emp.name} {emp.role ? `— ${emp.role}` : ''}
                </option>
              ))}
              {cut.shift2Manager &&
                !activeEmployees.some((e) => e.name === cut.shift2Manager) && (
                  <option value={cut.shift2Manager}>{cut.shift2Manager}</option>
                )}
            </select>

            <div className="flex items-center gap-2">
              <div className="flex-1 flex items-center bizu-input rounded-lg overflow-hidden focus-within:border-[var(--accent-primary)]">
                <span className="shrink-0 px-3 py-2 text-xs font-mono-num text-[var(--text-muted)] bg-[var(--bg-subtle)] border-r border-[var(--border-subtle)] select-none whitespace-nowrap">
                  Inicio $
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max={LIMITS.MAX_FUND}
                  disabled={isClosed}
                  value={fund2Input}
                  onChange={(e) => setFund2Input(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleSaveFund('2');
                    }
                  }}
                  aria-label="Cantidad con la que inicia Turno 2"
                  className="flex-1 min-w-0 bg-transparent px-3 py-2 text-sm font-mono-num font-semibold text-[var(--text-primary)] outline-none"
                />
              </div>
              {!isClosed && (
                <button
                  type="button"
                  disabled={savingFund === '2'}
                  onClick={() => void handleSaveFund('2')}
                  className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  {savingFund === '2' ? '...' : 'Guardar'}
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Captura Rápida: Comanda por Comanda */}
      <section className="bizu-card rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              Registrar Venta (Comanda por Comanda)
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Siguiente folio:{' '}
              <span className="font-mono-num font-semibold text-[var(--accent-primary)]">
                {nextOrderFolio(orders)}
              </span>{' '}
              · Presiona Enter en el monto para capturar rápidamente.
            </p>
          </div>

          <div
            role="group"
            aria-label="Turno de captura"
            className="inline-flex items-center p-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]"
          >
            <button
              type="button"
              onClick={() => onActiveShiftChange('1')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeShift === '1'
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Turno 1 {cut.shift1Manager ? `· ${cut.shift1Manager.split(' ')[0]}` : ''}
            </button>
            <button
              type="button"
              onClick={() => onActiveShiftChange('2')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeShift === '2'
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Turno 2 {cut.shift2Manager ? `· ${cut.shift2Manager.split(' ')[0]}` : ''}
            </button>
          </div>
        </div>

        {isClosed ? (
          <div className="p-4 rounded-lg bizu-subtle text-sm text-[var(--text-secondary)]">
            Esta jornada ya fue cerrada y validada. Para agregar o editar comandas, un administrador
            debe reabrir el corte desde Cierre y Ticket.
          </div>
        ) : (
          <form onSubmit={handleOrderSubmit} className="space-y-4">
            {/* Método de pago (5 opciones: Efectivo, Tarjeta, Transferencia, Cupón, Otros) */}
            <div>
              <span className="block text-xs font-medium text-[var(--text-secondary)] mb-2">
                Método de pago
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {PAYMENT_OPTIONS.map((opt) => {
                  const selected = paymentMethod === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setPaymentMethod(opt.value)}
                      className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        selected
                          ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-[var(--accent-primary)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--accent-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {opt.icon}
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {paymentMethod === 'otro' && (
              <div>
                <label
                  htmlFor="order-payment-detail"
                  className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                >
                  Especificar método de pago (Otros)
                </label>
                <input
                  id="order-payment-detail"
                  type="text"
                  maxLength={LIMITS.PAYMENT_DETAIL_MAX}
                  value={paymentDetail}
                  onChange={(e) => setPaymentDetail(e.target.value)}
                  placeholder="Ej. Uber Eats, Rappi, Vales de despensa, Puntos Bizu..."
                  className="bizu-input w-full px-3.5 py-2.5 text-sm rounded-lg"
                  required
                />
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-3">
                <label
                  htmlFor="order-amount"
                  className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                >
                  Monto de comanda ($)
                </label>
                <div className="flex items-center bizu-input rounded-lg overflow-hidden focus-within:border-[var(--accent-primary)]">
                  <span className="shrink-0 px-3 py-2.5 text-sm font-mono-num text-[var(--text-muted)] bg-[var(--bg-subtle)] border-r border-[var(--border-subtle)] select-none">
                    $
                  </span>
                  <input
                    ref={amountRef}
                    id="order-amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={LIMITS.MAX_AMOUNT}
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    placeholder="0.00"
                    className="flex-1 min-w-0 bg-transparent px-3 py-2.5 text-base font-mono-num font-semibold text-[var(--text-primary)] outline-none"
                    required
                  />
                </div>
              </div>

              {paymentMethod === 'efectivo' && (
                <div className="md:col-span-2">
                  <label
                    htmlFor="order-received"
                    className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                  >
                    Recibido (cambio)
                  </label>
                  <div className="flex items-center bizu-input rounded-lg overflow-hidden focus-within:border-[var(--accent-primary)]">
                    <span className="shrink-0 px-2.5 py-2.5 text-xs font-mono-num text-[var(--text-muted)] bg-[var(--bg-subtle)] border-r border-[var(--border-subtle)] select-none">
                      $
                    </span>
                    <input
                      id="order-received"
                      type="number"
                      step="0.01"
                      min="0"
                      value={receivedInput}
                      onChange={(e) => setReceivedInput(e.target.value)}
                      placeholder="Opcional"
                      className="flex-1 min-w-0 bg-transparent px-2.5 py-2.5 text-sm font-mono-num text-[var(--text-primary)] outline-none"
                    />
                  </div>
                </div>
              )}

              <div className={paymentMethod === 'efectivo' ? 'md:col-span-3' : 'md:col-span-5'}>
                <label
                  htmlFor="order-desc"
                  className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                >
                  Detalle de comanda (opcional)
                </label>
                <input
                  id="order-desc"
                  type="text"
                  maxLength={LIMITS.DESCRIPTION_MAX}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ej. 2 Latte, 1 Pan · Mesa 4"
                  className="bizu-input w-full px-3.5 py-2.5 text-sm rounded-lg"
                />
              </div>

              <div className="md:col-span-2">
                <label
                  htmlFor="order-time"
                  className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                >
                  Hora (auto)
                </label>
                <input
                  id="order-time"
                  type="time"
                  value={timeInput}
                  onChange={(e) => setTimeInput(e.target.value)}
                  className="bizu-input w-full px-3 py-2.5 text-sm font-mono-num rounded-lg"
                />
              </div>

              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="bizu-btn-primary w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  {submitting ? 'Guardando...' : 'Agregar'}
                </button>
              </div>
            </div>

            {changeAmount !== null && (
              <div className="px-3.5 py-2 rounded-lg bg-[var(--status-ok-bg)] border border-[var(--status-ok-border)] text-xs text-[var(--status-ok)] flex items-center justify-between">
                <span>Cambio a entregar al cliente:</span>
                <strong className="font-mono-num text-sm">{formatCurrency(changeAmount)}</strong>
              </div>
            )}

            {formError && (
              <p role="alert" className="text-xs text-[var(--status-danger)]">
                {formError}
              </p>
            )}
          </form>
        )}
      </section>

      {/* Tabla de Comandas Registradas */}
      <section className="bizu-card rounded-xl overflow-hidden">
        <div className="p-5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Comandas del Día
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              {filteredOrders.length} comanda{filteredOrders.length === 1 ? '' : 's'} · Suma:{' '}
              <span className="font-mono-num font-semibold text-[var(--accent-primary)]">
                {formatCurrency(filteredTotal)}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-0.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
              {(['all', '1', '2'] as const).map((sf) => (
                <button
                  key={sf}
                  type="button"
                  onClick={() => setShiftFilter(sf)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    shiftFilter === sf
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {sf === 'all' ? 'Ambos' : `Turno ${sf}`}
                </button>
              ))}
            </div>

            <select
              aria-label="Filtrar por método de pago"
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value as 'all' | ActivePaymentMethod)}
              className="bizu-input px-2.5 py-1.5 text-xs rounded-lg"
            >
              <option value="all">Todos los métodos</option>
              <option value="efectivo">Efectivo</option>
              <option value="tarjeta">Tarjeta</option>
              <option value="transferencia">Transferencia</option>
              <option value="cupon">Cupón</option>
              <option value="otro">Otros</option>
            </select>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar folio o detalle..."
                className="bizu-input pl-8 pr-3 py-1.5 text-xs rounded-lg w-44"
              />
            </div>
          </div>
        </div>

        {filteredOrders.length === 0 ? (
          <div className="py-12 px-6 text-center">
            <p className="text-sm font-medium text-[var(--text-secondary)]">
              {orders.length === 0
                ? 'Aún no hay comandas registradas en esta jornada.'
                : 'No se encontraron comandas con los filtros aplicados.'}
            </p>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              Captura la primera comanda en el formulario superior eligiendo turno y método de pago.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-muted)]">
                  <th className="py-2.5 px-4">Folio</th>
                  <th className="py-2.5 px-4">Hora</th>
                  <th className="py-2.5 px-4">Turno</th>
                  <th className="py-2.5 px-4">Detalle</th>
                  <th className="py-2.5 px-4">Método de pago</th>
                  <th className="py-2.5 px-4 text-right">Importe</th>
                  {!isClosed && <th className="py-2.5 px-4 text-right w-24">Acciones</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                {filteredOrders.map((order) => (
                  <tr key={order.id} className="hover:bg-[var(--bg-hover)] transition-colors">
                    <td className="py-2.5 px-4 font-mono-num text-xs font-semibold text-[var(--accent-primary)] whitespace-nowrap">
                      {order.folio}
                    </td>
                    <td className="py-2.5 px-4 font-mono-num text-xs text-[var(--text-muted)] whitespace-nowrap">
                      {order.time}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[var(--text-secondary)] whitespace-nowrap">
                      Turno {order.shift}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[var(--text-primary)] max-w-xs truncate">
                      {order.description || 'Venta de mostrador'}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[var(--text-secondary)] whitespace-nowrap">
                      {formatOrderPaymentLabel(order)}
                    </td>
                    <td className="py-2.5 px-4 font-mono-num text-sm font-semibold text-[var(--text-primary)] text-right whitespace-nowrap">
                      {formatCurrency(order.amount)}
                    </td>
                    {!isClosed && (
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(order)}
                            title="Editar comanda"
                            aria-label={`Editar comanda ${order.folio}`}
                            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--accent-primary)] hover:bg-[var(--accent-primary-soft)] rounded-md transition-colors cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteOrder(order.id)}
                            title="Eliminar comanda"
                            aria-label={`Eliminar comanda ${order.folio}`}
                            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] rounded-md transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Modal de Edición de Comanda */}
      {editingOrder && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
        >
          <div className="bizu-card rounded-xl max-w-lg w-full max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 shrink-0">
              <div>
                <h4 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Editar Comanda · {editingOrder.folio}
                </h4>
                <p className="text-xs text-[var(--text-muted)]">
                  Corrige turno, detalle, método de pago, hora o monto.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingOrder(null)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-md cursor-pointer shrink-0"
                aria-label="Cerrar edición"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-5 space-y-4 overflow-y-auto">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Turno
                  </label>
                  <select
                    value={editShift}
                    onChange={(e) => setEditShift(e.target.value as ShiftId)}
                    className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
                  >
                    <option value="1">Turno 1 (Matutino)</option>
                    <option value="2">Turno 2 (Vespertino)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Hora
                  </label>
                  <input
                    type="time"
                    value={editTime}
                    onChange={(e) => setEditTime(e.target.value)}
                    className="bizu-input w-full px-3 py-2 text-sm font-mono-num rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Método de pago
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                  {PAYMENT_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setEditMethod(opt.value)}
                      className={`px-2 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        editMethod === opt.value
                          ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-[var(--accent-primary)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {editMethod === 'otro' && (
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Especificar método de pago (Otros)
                  </label>
                  <input
                    type="text"
                    maxLength={LIMITS.PAYMENT_DETAIL_MAX}
                    value={editDetail}
                    onChange={(e) => setEditDetail(e.target.value)}
                    placeholder="Ej. Vales, Uber Eats..."
                    className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
                    required
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-4">
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Monto ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={LIMITS.MAX_AMOUNT}
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                    className="bizu-input w-full px-3 py-2 text-sm font-mono-num font-semibold rounded-lg"
                    required
                  />
                </div>
                <div className="sm:col-span-8">
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Detalle
                  </label>
                  <input
                    type="text"
                    maxLength={LIMITS.DESCRIPTION_MAX}
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    placeholder="Detalle de la comanda"
                    className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
                  />
                </div>
              </div>

              {editError && <p className="text-xs text-[var(--status-danger)]">{editError}</p>}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setEditingOrder(null)}
                  className="px-4 py-2 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="bizu-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingEdit ? 'Guardando...' : 'Guardar cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
