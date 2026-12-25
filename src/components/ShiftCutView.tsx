import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDownCircle,
  ArrowUpCircle,
  Calculator,
  CheckCircle2,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import {
  CASH_MOVEMENT_LABELS,
  LIMITS,
  type CashMovementRecord,
  type CashMovementType,
  type DailyCut,
  type DaySummary,
  type ShiftId,
} from '../types/bizu';
import {
  formatCurrency,
  formatSignedCurrency,
  getCurrentHHMM,
  roundMoney,
} from '../utils/calculations';

interface Props {
  cut: DailyCut;
  summary: DaySummary;
  movements: CashMovementRecord[];
  activeShift: ShiftId;
  onActiveShiftChange: (shift: ShiftId) => void;
  onUpdateCashValues: (
    values: Partial<
      Pick<
        DailyCut,
        | 'shift1OpeningFund'
        | 'shift2OpeningFund'
        | 'shift1ActualCash'
        | 'shift2ActualCash'
        | 'shift1Counted'
        | 'shift2Counted'
      >
    >,
  ) => Promise<void>;
  onAddMovement: (params: {
    shift: ShiftId;
    type: CashMovementType;
    time: string;
    concept: string;
    amount: number;
  }) => Promise<void>;
  onDeleteMovement: (movementId: string) => Promise<void>;
}

const DENOMINATIONS = [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5];
const hasAmount = (v: number) => Math.abs(v) >= 0.005;

export function ShiftCutView({
  cut,
  summary,
  movements,
  activeShift,
  onActiveShiftChange,
  onUpdateCashValues,
  onAddMovement,
  onDeleteMovement,
}: Props) {
  const isClosed = cut.status === 'cerrado';
  const shiftSummary = activeShift === '1' ? summary.shift1 : summary.shift2;
  const shiftMovements = movements.filter((m) => m.shift === activeShift);

  const [openingInput, setOpeningInput] = useState(String(shiftSummary.openingFund));
  const [actualInput, setActualInput] = useState(
    shiftSummary.counted ? String(shiftSummary.actualCash) : '',
  );
  const [savingOpening, setSavingOpening] = useState(false);
  const [savingActual, setSavingActual] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);

  const [movType, setMovType] = useState<CashMovementType>('entrada');
  const [movConcept, setMovConcept] = useState('');
  const [movAmount, setMovAmount] = useState('');
  const [addingMov, setAddingMov] = useState(false);
  const [movError, setMovError] = useState<string | null>(null);

  const [showCounter, setShowCounter] = useState(false);
  const [denomCounts, setDenomCounts] = useState<Record<string, string>>({});

  useEffect(() => {
    setOpeningInput(String(shiftSummary.openingFund));
    setActualInput(shiftSummary.counted ? String(shiftSummary.actualCash) : '');
    setSavedFeedback(null);
    setShowCounter(false);
    setDenomCounts({});
  }, [activeShift, cut.id, shiftSummary.openingFund, shiftSummary.actualCash, shiftSummary.counted]);

  const counterTotal = roundMoney(
    DENOMINATIONS.reduce((acc, d) => {
      const qty = parseInt(denomCounts[String(d)] || '0', 10);
      return acc + (Number.isFinite(qty) && qty > 0 ? qty * d : 0);
    }, 0),
  );

  async function saveOpeningFund(valueOverride?: number) {
    if (isClosed) return;
    const val =
      valueOverride !== undefined
        ? valueOverride
        : parseFloat(openingInput.replace(',', '.')) || 0;
    const clamped = Math.max(0, Math.min(LIMITS.MAX_FUND, roundMoney(val)));
    setSavingOpening(true);
    try {
      if (activeShift === '1') {
        await onUpdateCashValues({ shift1OpeningFund: clamped });
      } else {
        await onUpdateCashValues({ shift2OpeningFund: clamped });
      }
      setOpeningInput(String(clamped));
      setSavedFeedback('Fondo inicial guardado');
    } finally {
      setSavingOpening(false);
    }
  }

  async function saveActualCash(valueOverride?: number) {
    if (isClosed) return;
    const raw =
      valueOverride !== undefined ? valueOverride : parseFloat(actualInput.replace(',', '.'));
    if (!Number.isFinite(raw) || raw < 0) return;
    const clamped = Math.max(0, Math.min(LIMITS.MAX_FUND, roundMoney(raw)));
    setSavingActual(true);
    try {
      if (activeShift === '1') {
        await onUpdateCashValues({ shift1ActualCash: clamped, shift1Counted: true });
      } else {
        await onUpdateCashValues({ shift2ActualCash: clamped, shift2Counted: true });
      }
      setActualInput(String(clamped));
      setSavedFeedback('Caja final real registrada');
    } finally {
      setSavingActual(false);
    }
  }

  async function handleAddMovement(e: React.FormEvent) {
    e.preventDefault();
    if (isClosed) return;
    setMovError(null);
    const parsed = parseFloat(movAmount.replace(',', '.'));
    if (!movConcept.trim()) {
      setMovError('Escribe el concepto del movimiento.');
      return;
    }
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setMovError('Ingresa un monto mayor a $0.00.');
      return;
    }
    setAddingMov(true);
    try {
      await onAddMovement({
        shift: activeShift,
        type: movType,
        time: getCurrentHHMM(),
        concept: movConcept.trim(),
        amount: parsed,
      });
      setMovConcept('');
      setMovAmount('');
    } catch (err) {
      setMovError(err instanceof Error ? err.message : 'No se pudo guardar el movimiento.');
    } finally {
      setAddingMov(false);
    }
  }

  const diffIsZero = shiftSummary.counted && Math.abs(shiftSummary.difference) < 0.005;
  const diffIsSurplus = shiftSummary.counted && shiftSummary.difference > 0.005;

  return (
    <div className="space-y-6">
      {/* Selector de Turno + Encabezado */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">
            Corte de Caja · Turno {activeShift}
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Responsable:{' '}
            <strong className="text-[var(--text-secondary)]">
              {shiftSummary.managerName || 'Sin asignar'}
            </strong>{' '}
            · {shiftSummary.orderCount} comanda(s) · {shiftSummary.expenseCount} compra(s)
            {savedFeedback ? ` · ${savedFeedback}` : ''}
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => onActiveShiftChange('1')}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeShift === '1'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Turno 1 (Matutino)
          </button>
          <button
            type="button"
            onClick={() => onActiveShiftChange('2')}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeShift === '2'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Turno 2 (Vespertino)
          </button>
        </div>
      </div>

      {/* Dos columnas directas: Controles de Caja (Izq) y Resumen + Arqueo Único (Der) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Izquierda (6 cols) */}
        <div className="xl:col-span-6 space-y-6">
          {/* 1. Fondo inicial de caja */}
          <section className="bizu-card rounded-xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  1. Fondo Inicial de Caja (Apertura Turno {activeShift})
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  Efectivo con el que abre la caja al iniciar el turno.
                </p>
              </div>
              {activeShift === '2' && !isClosed && summary.shift1.counted && (
                <button
                  type="button"
                  onClick={() => void saveOpeningFund(summary.shift1.actualCash)}
                  className="text-xs font-medium text-[var(--accent-primary)] hover:underline whitespace-nowrap cursor-pointer"
                >
                  Usar caja final T1 ({formatCurrency(summary.shift1.actualCash)})
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex-1 min-w-[200px] flex items-center bizu-input rounded-lg overflow-hidden focus-within:border-[var(--accent-primary)]">
                <span className="shrink-0 px-3.5 py-2.5 text-sm font-mono-num text-[var(--text-muted)] bg-[var(--bg-subtle)] border-r border-[var(--border-subtle)] select-none">
                  $
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max={LIMITS.MAX_FUND}
                  disabled={isClosed}
                  value={openingInput}
                  onChange={(e) => setOpeningInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void saveOpeningFund();
                    }
                  }}
                  className="flex-1 min-w-0 bg-transparent px-3 py-2.5 text-base font-mono-num font-semibold text-[var(--text-primary)] outline-none"
                />
              </div>
              {!isClosed && (
                <button
                  type="button"
                  disabled={savingOpening}
                  onClick={() => void saveOpeningFund()}
                  className="bizu-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingOpening ? 'Guardando...' : 'Guardar fondo'}
                </button>
              )}
            </div>
          </section>

          {/* 2. Entradas / Reposiciones, Retiros Parciales y Depósitos */}
          <section className="bizu-card rounded-xl p-6 space-y-5">
            <div>
              <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                2. Entradas, Retiros Parciales y Depósitos en Efectivo
              </h3>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Las entradas y reposiciones suman al fondo de caja; los retiros parciales, depósitos
                y compras del día restan al efectivo esperado.
              </p>
            </div>

            {!isClosed && (
              <form onSubmit={handleAddMovement} className="space-y-3 p-4 rounded-lg bizu-subtle">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(['entrada', 'retiro', 'deposito'] as CashMovementType[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setMovType(t)}
                      className={`px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                        movType === t
                          ? t === 'entrada'
                            ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-[var(--accent-primary)]'
                            : 'bg-[var(--accent-secondary)] text-white border-[var(--accent-secondary)]'
                          : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--accent-secondary)]'
                      }`}
                    >
                      {t === 'entrada' ? '+ ' : '− '}
                      {CASH_MOVEMENT_LABELS[t]}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                  <div className="sm:col-span-6">
                    <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                      Concepto
                    </label>
                    <input
                      type="text"
                      maxLength={LIMITS.CONCEPT_MAX}
                      value={movConcept}
                      onChange={(e) => setMovConcept(e.target.value)}
                      placeholder={
                        movType === 'entrada'
                          ? 'Ej. Reposición de cambio / morralla'
                          : movType === 'retiro'
                            ? 'Ej. Retiro parcial a caja fuerte'
                            : 'Ej. Depósito bancario efectivo'
                      }
                      className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
                      required
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                      Monto ($)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      max={LIMITS.MAX_AMOUNT}
                      value={movAmount}
                      onChange={(e) => setMovAmount(e.target.value)}
                      placeholder="0.00"
                      className="bizu-input w-full px-3 py-2 text-sm font-mono-num font-semibold rounded-lg"
                      required
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <button
                      type="submit"
                      disabled={addingMov}
                      className="bizu-btn-primary w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {addingMov ? 'Guardando...' : 'Registrar'}
                    </button>
                  </div>
                </div>
                {movError && <p className="text-xs text-[var(--status-danger)]">{movError}</p>}
              </form>
            )}

            {shiftMovements.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-2">
                Sin entradas, retiros parciales ni depósitos registrados en el Turno {activeShift}.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {shiftMovements.map((m) => {
                  const isIn = m.type === 'entrada';
                  return (
                    <div key={m.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-medium text-[var(--text-primary)] truncate">{m.concept}</p>
                        <p className="text-[var(--text-muted)]">
                          {CASH_MOVEMENT_LABELS[m.type]} ·{' '}
                          <span className="font-mono-num">{m.time}</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`font-mono-num text-sm font-semibold ${
                            isIn ? 'text-[var(--status-ok)]' : 'text-[var(--status-danger)]'
                          }`}
                        >
                          {isIn ? '+' : '-'}
                          {formatCurrency(m.amount)}
                        </span>
                        {!isClosed && (
                          <button
                            type="button"
                            onClick={() => void onDeleteMovement(m.id)}
                            aria-label="Eliminar movimiento"
                            className="p-1 text-[var(--text-muted)] hover:text-[var(--status-danger)] rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Derecha (6 cols): Resumen de Ventas + Arqueo Teórico vs Real (sin duplicar cifras) */}
        <div className="xl:col-span-6 space-y-6">
          <section className="bizu-card rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Arqueo de Efectivo · Turno {activeShift}
                </h3>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Ventas totales:{' '}
                  <strong className="font-mono-num text-[var(--accent-primary)]">
                    {formatCurrency(shiftSummary.totalSales)}
                  </strong>
                  {hasAmount(shiftSummary.nonCashSales)
                    ? ` (No efectivo: ${[
                        hasAmount(shiftSummary.cardSales)
                          ? `Tarj. ${formatCurrency(shiftSummary.cardSales)}`
                          : null,
                        hasAmount(shiftSummary.transferSales)
                          ? `Transf. ${formatCurrency(shiftSummary.transferSales)}`
                          : null,
                        hasAmount(shiftSummary.couponSales)
                          ? `Cupón ${formatCurrency(shiftSummary.couponSales)}`
                          : null,
                        hasAmount(shiftSummary.otherSales)
                          ? `Otros ${formatCurrency(shiftSummary.otherSales)}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')})`
                    : ''}
                </p>
              </div>
            </div>

            <div className="space-y-2 text-sm border-y border-[var(--border-subtle)] py-4">
              {hasAmount(shiftSummary.openingFund) && (
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">(+) Fondo inicial de caja</span>
                  <span className="font-mono-num text-[var(--text-primary)]">
                    {formatCurrency(shiftSummary.openingFund)}
                  </span>
                </div>
              )}
              {hasAmount(shiftSummary.cashSales) && (
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">(+) Ventas en efectivo</span>
                  <span className="font-mono-num text-[var(--text-primary)]">
                    {formatCurrency(shiftSummary.cashSales)}
                  </span>
                </div>
              )}
              {hasAmount(shiftSummary.cashEntries) && (
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">(+) Entradas y reposiciones</span>
                  <span className="font-mono-num text-[var(--status-ok)]">
                    +{formatCurrency(shiftSummary.cashEntries)}
                  </span>
                </div>
              )}
              {hasAmount(shiftSummary.expenses) && (
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">(−) Compras y gastos del turno</span>
                  <span className="font-mono-num text-[var(--status-danger)]">
                    -{formatCurrency(shiftSummary.expenses)}
                  </span>
                </div>
              )}
              {hasAmount(shiftSummary.withdrawals) && (
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">(−) Retiros parciales</span>
                  <span className="font-mono-num text-[var(--status-danger)]">
                    -{formatCurrency(shiftSummary.withdrawals)}
                  </span>
                </div>
              )}
              {hasAmount(shiftSummary.deposits) && (
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">(−) Depósitos</span>
                  <span className="font-mono-num text-[var(--status-danger)]">
                    -{formatCurrency(shiftSummary.deposits)}
                  </span>
                </div>
              )}
              {!hasAmount(shiftSummary.openingFund) &&
                !hasAmount(shiftSummary.cashSales) &&
                !hasAmount(shiftSummary.cashEntries) &&
                !hasAmount(shiftSummary.totalOutflows) && (
                  <p className="text-xs text-[var(--text-muted)]">
                    Sin movimientos de efectivo registrados en el Turno {activeShift}.
                  </p>
                )}
            </div>

            {/* Efectivo Esperado Teórico */}
            <div className="p-4 rounded-lg bizu-subtle flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Efectivo Esperado en Caja (Teórico)
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  Lo que debe haber físicamente en cajón
                </p>
              </div>
              <p className="font-mono-num text-xl font-bold text-[var(--accent-primary)]">
                {formatCurrency(shiftSummary.expectedCash)}
              </p>
            </div>

            {/* Caja Final Real */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="actual-cash-input"
                  className="text-xs font-semibold text-[var(--text-primary)]"
                >
                  Cantidad de Caja Final Real (Turno {activeShift})
                </label>
                {!isClosed && (
                  <button
                    type="button"
                    onClick={() => setShowCounter((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-primary)] hover:underline cursor-pointer"
                  >
                    <Calculator className="w-3.5 h-3.5" />
                    {showCounter ? 'Ocultar arqueo' : 'Contar billetes/monedas'}
                  </button>
                )}
              </div>

              {showCounter && !isClosed && (
                <div className="p-3.5 rounded-lg bizu-subtle space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    {DENOMINATIONS.map((d) => (
                      <div key={d} className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono-num text-[var(--text-secondary)] w-14">
                          ${d >= 1 ? d : d.toFixed(2)}
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={denomCounts[String(d)] || ''}
                          onChange={(e) =>
                            setDenomCounts((prev) => ({ ...prev, [String(d)]: e.target.value }))
                          }
                          placeholder="0"
                          className="bizu-input w-16 px-2 py-1 text-right font-mono-num rounded"
                        />
                      </div>
                    ))}
                  </div>
                  <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      Total contado:{' '}
                      <span className="font-mono-num text-[var(--accent-primary)]">
                        {formatCurrency(counterTotal)}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setActualInput(String(counterTotal));
                        void saveActualCash(counterTotal);
                        setShowCounter(false);
                      }}
                      className="bizu-btn-primary px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer"
                    >
                      Aplicar conteo
                    </button>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2.5">
                <div className="flex-1 flex items-center bizu-input rounded-lg overflow-hidden focus-within:border-[var(--accent-primary)]">
                  <span className="shrink-0 px-3.5 py-2.5 text-sm font-mono-num text-[var(--text-muted)] bg-[var(--bg-subtle)] border-r border-[var(--border-subtle)] select-none">
                    $
                  </span>
                  <input
                    id="actual-cash-input"
                    type="number"
                    step="0.01"
                    min="0"
                    max={LIMITS.MAX_FUND}
                    disabled={isClosed}
                    value={actualInput}
                    onChange={(e) => setActualInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void saveActualCash();
                      }
                    }}
                    placeholder="Ingresa el efectivo contado..."
                    className="flex-1 min-w-0 bg-transparent px-3 py-2.5 text-base font-mono-num font-bold text-[var(--text-primary)] outline-none"
                  />
                </div>
                {!isClosed && (
                  <button
                    type="button"
                    disabled={savingActual || actualInput === ''}
                    onClick={() => void saveActualCash()}
                    className="bizu-btn-primary px-4 py-2.5 text-xs font-semibold disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    {savingActual ? 'Guardando...' : 'Validar conteo'}
                  </button>
                )}
              </div>
            </div>

            {/* Diferencia de Caja */}
            <div
              className="p-4 rounded-xl border"
              style={
                !shiftSummary.counted
                  ? {
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }
                  : diffIsZero
                    ? {
                        backgroundColor: 'var(--status-ok-bg)',
                        borderColor: 'var(--status-ok-border)',
                        color: 'var(--status-ok)',
                      }
                    : diffIsSurplus
                      ? {
                          backgroundColor: 'var(--status-warn-bg)',
                          borderColor: 'var(--status-warn-border)',
                          color: 'var(--status-warn)',
                        }
                      : {
                          backgroundColor: 'var(--status-danger-bg)',
                          borderColor: 'var(--status-danger-border)',
                          color: 'var(--status-danger)',
                        }
              }
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  {!shiftSummary.counted ? (
                    <AlertCircle className="w-5 h-5 mt-0.5 shrink-0" />
                  ) : diffIsZero ? (
                    <CheckCircle2 className="w-5 h-5 mt-0.5 shrink-0" />
                  ) : diffIsSurplus ? (
                    <ArrowUpCircle className="w-5 h-5 mt-0.5 shrink-0" />
                  ) : (
                    <ArrowDownCircle className="w-5 h-5 mt-0.5 shrink-0" />
                  )}
                  <div>
                    <p className="text-xs font-bold">
                      {!shiftSummary.counted
                        ? 'Pendiente de conteo real'
                        : diffIsZero
                          ? 'Caja Cuadrada · Todo OK'
                          : diffIsSurplus
                            ? 'Diferencia: Sobrante en Caja'
                            : 'Diferencia: Faltante en Caja'}
                    </p>
                    <p className="text-xs opacity-90 mt-0.5">
                      {!shiftSummary.counted
                        ? 'Captura la cantidad final real para calcular sobrante o faltante.'
                        : diffIsZero
                          ? 'Diferencia en ceros ($0.00). El efectivo real coincide con el teórico.'
                          : diffIsSurplus
                            ? 'Hay más efectivo físico en caja que el esperado teóricamente.'
                            : 'Falta efectivo físico respecto al saldo teórico esperado.'}
                    </p>
                  </div>
                </div>
                <p className="font-mono-num text-xl font-bold whitespace-nowrap">
                  {shiftSummary.counted ? formatSignedCurrency(shiftSummary.difference) : '—'}
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Consolidado directo de ambos turnos sin filas redundantes */}
      <section className="bizu-card rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
            Consolidado del Día (Turno 1 vs Turno 2)
          </h3>
          <span className="text-xs text-[var(--text-muted)]">
            Fondo inicial: T1 {formatCurrency(summary.shift1.openingFund)} · T2{' '}
            {formatCurrency(summary.shift2.openingFund)}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-muted)]">
                <th className="py-2.5 px-5">Indicador</th>
                <th className="py-2.5 px-5 text-right">Turno 1</th>
                <th className="py-2.5 px-5 text-right">Turno 2</th>
                <th className="py-2.5 px-5 text-right">Total Día</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              <tr className="bg-[var(--bg-subtle)]/60 font-semibold">
                <td className="py-2.5 px-5 text-[var(--text-primary)]">Ventas Totales</td>
                <td className="py-2.5 px-5 text-right font-mono-num text-[var(--accent-primary)]">
                  {hasAmount(summary.shift1.totalSales)
                    ? formatCurrency(summary.shift1.totalSales)
                    : '—'}
                </td>
                <td className="py-2.5 px-5 text-right font-mono-num text-[var(--accent-primary)]">
                  {hasAmount(summary.shift2.totalSales)
                    ? formatCurrency(summary.shift2.totalSales)
                    : '—'}
                </td>
                <td className="py-2.5 px-5 text-right font-mono-num text-[var(--accent-primary)]">
                  {formatCurrency(summary.totalSales)}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 px-5 text-[var(--text-secondary)]">
                  Efectivo / Otros métodos
                </td>
                <td className="py-2.5 px-5 text-right font-mono-num text-xs">
                  {formatCurrency(summary.shift1.cashSales)} /{' '}
                  {formatCurrency(summary.shift1.totalSales - summary.shift1.cashSales)}
                </td>
                <td className="py-2.5 px-5 text-right font-mono-num text-xs">
                  {formatCurrency(summary.shift2.cashSales)} /{' '}
                  {formatCurrency(summary.shift2.totalSales - summary.shift2.cashSales)}
                </td>
                <td className="py-2.5 px-5 text-right font-mono-num text-xs font-semibold">
                  {formatCurrency(summary.totalCashSales)} /{' '}
                  {formatCurrency(summary.totalSales - summary.totalCashSales)}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 px-5 text-[var(--text-secondary)]">
                  Salidas de caja (gastos y retiros)
                </td>
                <td className="py-2.5 px-5 text-right font-mono-num text-[var(--status-danger)]">
                  {hasAmount(summary.shift1.totalOutflows)
                    ? `-${formatCurrency(summary.shift1.totalOutflows)}`
                    : '—'}
                </td>
                <td className="py-2.5 px-5 text-right font-mono-num text-[var(--status-danger)]">
                  {hasAmount(summary.shift2.totalOutflows)
                    ? `-${formatCurrency(summary.shift2.totalOutflows)}`
                    : '—'}
                </td>
                <td className="py-2.5 px-5 text-right font-mono-num font-semibold text-[var(--status-danger)]">
                  {hasAmount(summary.totalOutflows)
                    ? `-${formatCurrency(summary.totalOutflows)}`
                    : '$0.00'}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 px-5 text-[var(--text-primary)] font-medium">
                  Efectivo Esperado en Cajón
                </td>
                <td className="py-2.5 px-5 text-right font-mono-num font-semibold">
                  {formatCurrency(summary.shift1.expectedCash)}
                </td>
                <td className="py-2.5 px-5 text-right font-mono-num font-semibold">
                  {formatCurrency(summary.shift2.expectedCash)}
                </td>
                <td className="py-2.5 px-5 text-right font-mono-num font-semibold">
                  {formatCurrency(summary.totalExpectedCash)}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 px-5 text-[var(--text-primary)] font-semibold">
                  Contado Real · Diferencia
                </td>
                <td className="py-2.5 px-5 text-right font-mono-num text-xs">
                  {summary.shift1.counted ? (
                    <>
                      <span>{formatCurrency(summary.shift1.actualCash)}</span>
                      <span className="ml-1.5 font-semibold text-[var(--text-muted)]">
                        (
                        {Math.abs(summary.shift1.difference) < 0.005
                          ? 'OK'
                          : formatSignedCurrency(summary.shift1.difference)}
                        )
                      </span>
                    </>
                  ) : (
                    <span className="text-[var(--text-muted)]">Pendiente</span>
                  )}
                </td>
                <td className="py-2.5 px-5 text-right font-mono-num text-xs">
                  {summary.shift2.counted ? (
                    <>
                      <span>{formatCurrency(summary.shift2.actualCash)}</span>
                      <span className="ml-1.5 font-semibold text-[var(--text-muted)]">
                        (
                        {Math.abs(summary.shift2.difference) < 0.005
                          ? 'OK'
                          : formatSignedCurrency(summary.shift2.difference)}
                        )
                      </span>
                    </>
                  ) : (
                    <span className="text-[var(--text-muted)]">Pendiente</span>
                  )}
                </td>
                <td className="py-2.5 px-5 text-right font-mono-num font-bold text-xs">
                  {summary.shift1.counted || summary.shift2.counted ? (
                    <>
                      <span>{formatCurrency(summary.totalActualCash)}</span>
                      <span className="ml-1.5">
                        (
                        {Math.abs(summary.totalDifference) < 0.005
                          ? 'OK'
                          : formatSignedCurrency(summary.totalDifference)}
                        )
                      </span>
                    </>
                  ) : (
                    <span className="text-[var(--text-muted)]">Sin conteo</span>
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
