import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RefreshCw,
  X,
} from 'lucide-react';
import type {
  Branch,
  DailyCut,
  Product,
  ReceivableRecord,
} from '../types/bizu';
import * as bizuService from '../services/bizuService';
import type { CutDataset } from '../services/bizuService';
import { formatCurrency, getTodayIsoDate, roundMoney } from '../utils/calculations';
import {
  clearPasscodeFailures,
  getPasscodeLockoutRemainingMs,
  recordPasscodeFailure,
  verifyBranchPasscode,
} from '../utils/crypto';

interface MultiBranchDashboardViewProps {
  uid: string;
  branches: Branch[];
  activeBranchId: string;
  dailyCuts: DailyCut[];
  liveActiveCutDataset?: CutDataset | null;
  products: Product[];
  receivables: ReceivableRecord[];
  onSwitchToBranch: (branch: Branch) => void;
}

export const MultiBranchDashboardView = memo(function MultiBranchDashboardView({
  uid,
  branches,
  activeBranchId,
  dailyCuts,
  liveActiveCutDataset = null,
  products,
  receivables,
  onSwitchToBranch,
}: MultiBranchDashboardViewProps) {
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayIsoDate());
  const [datasets, setDatasets] = useState<CutDataset[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingSwitchBranch, setPendingSwitchBranch] = useState<Branch | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  async function handleConfirmBranchPin(e: React.FormEvent) {
    e.preventDefault();
    if (!pendingSwitchBranch) return;
    setPinError(null);

    const hasPasscode = Boolean(
      pendingSwitchBranch.passcodeHash && pendingSwitchBranch.passcodeSalt,
    );
    if (!hasPasscode) {
      setPinError(
        `${pendingSwitchBranch.name} aún no tiene PIN configurado. Asigna su PIN en Base de Datos → Sucursales o en la pantalla de sucursales.`,
      );
      return;
    }

    const lockScope = `branch_unlock_${pendingSwitchBranch.id}`;
    const lockoutMs = getPasscodeLockoutRemainingMs(lockScope);
    if (lockoutMs > 0) {
      setPinError(
        `Demasiados intentos fallidos. Espera ${Math.max(1, Math.ceil(lockoutMs / 1000))}s para volver a intentar.`,
      );
      return;
    }

    if (!pinInput.trim()) {
      setPinError(`Digita el PIN de ${pendingSwitchBranch.name}.`);
      return;
    }

    setVerifyingPin(true);
    try {
      const ok = await verifyBranchPasscode(
        pinInput,
        pendingSwitchBranch.passcodeSalt ?? '',
        pendingSwitchBranch.passcodeHash ?? '',
      );
      if (!ok) {
        const failRes = recordPasscodeFailure(lockScope);
        setPinError(
          failRes.lockedMs > 0
            ? `Demasiados intentos fallidos. Sucursal bloqueada por ${Math.ceil(failRes.lockedMs / 1000)}s.`
            : `PIN incorrecto (te quedan ${failRes.remainingBeforeLock} intento${failRes.remainingBeforeLock === 1 ? '' : 's'}).`,
        );
        return;
      }
      clearPasscodeFailures(lockScope);
      const target = pendingSwitchBranch;
      setPendingSwitchBranch(null);
      setPinInput('');
      setShowPin(false);
      onSwitchToBranch(target);
    } finally {
      setVerifyingPin(false);
    }
  }

  const activeBranches = useMemo(
    () => branches.filter((b) => b.active).sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [branches],
  );

  const cutsForDate = useMemo(
    () => dailyCuts.filter((c) => c.date === selectedDate),
    [dailyCuts, selectedDate],
  );

  const loadExecutiveSummary = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      if (cutsForDate.length === 0) {
        setDatasets([]);
        return;
      }
      const res = await bizuService.fetchCutDatasets(uid, cutsForDate);
      setDatasets(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo cargar el resumen multi-sucursal.');
    } finally {
      setLoading(false);
    }
  }, [uid, cutsForDate]);

  useEffect(() => {
    void loadExecutiveSummary();
  }, [loadExecutiveSummary]);

  const effectiveDatasets = useMemo(
    () =>
      bizuService.mergeLiveCutDataset(
        datasets,
        liveActiveCutDataset,
        (ds) => ds.cut.date === selectedDate,
      ),
    [datasets, liveActiveCutDataset, selectedDate],
  );

  const branchRows = useMemo(() => {
    const datasetsByBranch = new Map<string, CutDataset[]>();
    for (const ds of effectiveDatasets) {
      const list = datasetsByBranch.get(ds.cut.branchId) ?? [];
      list.push(ds);
      datasetsByBranch.set(ds.cut.branchId, list);
    }
    return activeBranches.map((branch) => {
      const list = datasetsByBranch.get(branch.id) ?? [];
      const primaryCut =
        list.find((d) => d.cut.status === 'abierto')?.cut ??
        list[list.length - 1]?.cut ??
        null;
      const totalSales = roundMoney(list.reduce((s, d) => s + d.summary.totalSales, 0));
      const cashSales = roundMoney(list.reduce((s, d) => s + d.summary.totalCashSales, 0));
      const nonCashSales = roundMoney(list.reduce((s, d) => s + d.summary.totalNonCashSales, 0));
      const expenses = roundMoney(list.reduce((s, d) => s + d.summary.totalExpenses, 0));
      const expectedCash = roundMoney(list.reduce((s, d) => s + d.summary.totalExpectedCash, 0));
      const orderCount = list.reduce((s, d) => s + d.summary.totalOrderCount, 0);

      const lowStock = products.filter(
        (p) =>
          p.active &&
          p.trackStock &&
          (p.branchId === 'all' || p.branchId === branch.id) &&
          (p.minStock ?? 0) > 0 &&
          (p.stock ?? 0) <= (p.minStock ?? 0),
      ).length;
      const pendingReceivables = receivables
        .filter((r) => r.branchId === branch.id && r.status !== 'pagada')
        .reduce((sum, r) => sum + r.balance, 0);

      return {
        branch,
        cut: primaryCut,
        totalSales,
        cashSales,
        nonCashSales,
        expenses,
        expectedCash,
        orderCount,
        lowStock,
        pendingReceivables: roundMoney(pendingReceivables),
      };
    });
  }, [activeBranches, effectiveDatasets, products, receivables]);

  const globalTotals = useMemo(() => {
    let sales = 0;
    let cash = 0;
    let expenses = 0;
    let orders = 0;
    let openBranches = 0;
    let lowStockTotal = 0;
    let maxBranchSales = 1;
    for (const r of branchRows) {
      sales += r.totalSales;
      cash += r.expectedCash;
      expenses += r.expenses;
      orders += r.orderCount;
      if (r.cut?.status === 'abierto') openBranches += 1;
      lowStockTotal += r.lowStock;
      if (r.totalSales > maxBranchSales) maxBranchSales = r.totalSales;
    }
    return {
      sales: roundMoney(sales),
      cash: roundMoney(cash),
      expenses: roundMoney(expenses),
      orders,
      openBranches,
      lowStockTotal,
      maxBranchSales,
    };
  }, [branchRows]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bizu-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-lg sm:text-xl font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Building2 className="w-5 h-5 text-[var(--accent-primary)]" />
            <span>Panel Ejecutivo Multi-Sucursal</span>
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            Vista consolidada del dueño: compara ventas, efectivo en caja, gastos y alertas de todas tus sucursales juntas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="bizu-input px-3 py-1.5 rounded-lg text-sm font-mono-num"
          />
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadExecutiveSummary()}
            className="bizu-btn-secondary px-3 py-1.5 rounded-lg text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Actualizando...' : 'Actualizar'}</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg border bg-[var(--status-danger-bg)] border-[var(--status-danger-border)] text-[var(--status-danger)] text-sm">
          {errorMsg}
        </div>
      )}

      {/* 4 Consolidated Global KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bizu-card p-4">
          <p className="text-xs font-semibold text-[var(--text-muted)]">Ventas Globales ({selectedDate})</p>
          <p className="font-mono-num text-xl sm:text-2xl font-bold text-[var(--text-primary)] mt-1">
            {formatCurrency(globalTotals.sales)}
          </p>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5 font-mono-num">
            {globalTotals.orders} venta(s) en total
          </p>
        </div>

        <div className="bizu-card p-4">
          <p className="text-xs font-semibold text-[var(--text-muted)]">Efectivo Esperado Total</p>
          <p className="font-mono-num text-xl sm:text-2xl font-bold text-[var(--status-ok)] mt-1">
            {formatCurrency(globalTotals.cash)}
          </p>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Cajas abiertas: {globalTotals.openBranches} / {activeBranches.length}
          </p>
        </div>

        <div className="bizu-card p-4">
          <p className="text-xs font-semibold text-[var(--text-muted)]">Gastos Globales</p>
          <p className="font-mono-num text-xl sm:text-2xl font-bold text-[var(--status-danger)] mt-1">
            {formatCurrency(globalTotals.expenses)}
          </p>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Utilidad bruta día: {formatCurrency(roundMoney(globalTotals.sales - globalTotals.expenses))}
          </p>
        </div>

        <div className="bizu-card p-4">
          <p className="text-xs font-semibold text-[var(--text-muted)]">Alertas de Stock Bajo</p>
          <p className="font-mono-num text-xl sm:text-2xl font-bold text-[var(--status-warn)] mt-1">
            {globalTotals.lowStockTotal}
          </p>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            En {activeBranches.length} sucursal(es) activa(s)
          </p>
        </div>
      </div>

      {/* Comparative Pure-CSS Bar Chart */}
      <div className="bizu-card p-4 sm:p-5 space-y-3">
        <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
          Comparativo de Ventas por Sucursal
        </h2>
        <div className="space-y-3">
          {branchRows.map((r) => {
            const widthPct =
              r.totalSales > 0 ? Math.max(4, Math.round((r.totalSales / globalTotals.maxBranchSales) * 100)) : 0;
            return (
              <div key={r.branch.id} className="space-y-1">
                <div className="flex items-center justify-between text-xs sm:text-sm">
                  <span className="font-semibold text-[var(--text-primary)]">
                    {r.branch.name}{' '}
                    {r.branch.id === activeBranchId && (
                      <span className="text-xs text-[var(--accent-secondary)]">(Actual)</span>
                    )}
                  </span>
                  <span className="font-mono-num font-bold text-[var(--text-primary)]">
                    {formatCurrency(r.totalSales)}
                  </span>
                </div>
                <div className="w-full h-3 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                  <div
                    className="w-full h-full bg-[var(--accent-primary)] origin-left transition-transform duration-200"
                    style={{ transform: `scaleX(${Math.max(0, Math.min(1, widthPct / 100))})` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Detailed Branch Table */}
      <div className="bizu-card p-4 sm:p-5 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] text-left text-xs text-[var(--text-muted)]">
              <th className="py-2 pr-3">Sucursal</th>
              <th className="py-2 pr-3">Estado Caja</th>
              <th className="py-2 pr-3 text-right">Ventas</th>
              <th className="py-2 pr-3 text-right">Efectivo Esp.</th>
              <th className="py-2 pr-3 text-right">Gastos</th>
              <th className="py-2 pr-3 text-right">Por Cobrar</th>
              <th className="py-2 text-right">Acción</th>
            </tr>
          </thead>
          <tbody>
            {branchRows.map((r) => (
              <tr key={r.branch.id} className="border-b border-[var(--border-subtle)] last:border-b-0">
                <td className="py-3 pr-3">
                  <div className="font-bold text-[var(--text-primary)]">{r.branch.name}</div>
                  {r.lowStock > 0 && (
                    <div className="inline-flex items-center gap-1 text-xs text-[var(--status-warn)]">
                      <AlertTriangle className="w-3 h-3" />
                      <span>{r.lowStock} stock bajo</span>
                    </div>
                  )}
                </td>
                <td className="py-3 pr-3 font-semibold text-xs">
                  {!r.cut ? (
                    <span className="text-[var(--text-muted)]">Sin jornada</span>
                  ) : r.cut.status === 'abierto' ? (
                    <span className="text-[var(--status-ok)]">Abierta</span>
                  ) : (
                    <span className="text-red-500">Cerrada</span>
                  )}
                </td>
                <td className="py-3 pr-3 text-right font-mono-num font-bold text-[var(--text-primary)]">
                  {formatCurrency(r.totalSales)}
                </td>
                <td className="py-3 pr-3 text-right font-mono-num text-[var(--text-secondary)]">
                  {formatCurrency(r.expectedCash)}
                </td>
                <td className="py-3 pr-3 text-right font-mono-num text-[var(--status-danger)]">
                  {formatCurrency(r.expenses)}
                </td>
                <td className="py-3 pr-3 text-right font-mono-num text-[var(--text-secondary)]">
                  {formatCurrency(r.pendingReceivables)}
                </td>
                <td className="py-3 text-right">
                  {r.branch.id === activeBranchId ? (
                    <span className="text-xs font-semibold text-[var(--text-muted)]">Activa</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setPendingSwitchBranch(r.branch);
                        setPinInput('');
                        setShowPin(false);
                        setPinError(null);
                      }}
                      className="bizu-btn-secondary px-2.5 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Lock className="w-3 h-3" />
                      <span>Entrar</span>
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pendingSwitchBranch && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`PIN de ${pendingSwitchBranch.name}`}
        >
          <form
            onSubmit={(e) => void handleConfirmBranchPin(e)}
            className="w-full max-w-md bizu-card rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-primary)]">
                  <KeyRound className="w-4 h-4" />
                  <span>Verificación de sucursal</span>
                </div>
                <h3 className="font-display text-lg font-bold text-[var(--text-primary)] truncate">
                  {pendingSwitchBranch.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingSwitchBranch(null);
                  setPinInput('');
                  setPinError(null);
                }}
                className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="multibranch-pin-input"
                className="block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Digita el PIN o contraseña de esta sucursal
              </label>
              <div className="flex items-center bizu-input rounded-xl overflow-hidden focus-within:border-[var(--accent-primary)]">
                <input
                  id="multibranch-pin-input"
                  type={showPin ? 'text' : 'password'}
                  value={pinInput}
                  onChange={(e) => {
                    setPinInput(e.target.value);
                    setPinError(null);
                  }}
                  placeholder="PIN o contraseña"
                  autoComplete="off"
                  autoFocus
                  className="flex-1 min-w-0 bg-transparent px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  className="px-3 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  aria-label="Mostrar u ocultar PIN"
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {pinError && (
              <p role="alert" className="text-xs text-[var(--status-danger)]">
                {pinError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setPendingSwitchBranch(null);
                  setPinInput('');
                  setPinError(null);
                }}
                className="bizu-btn-secondary px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={verifyingPin}
                className="bizu-btn-primary px-4 py-2 text-xs font-bold rounded-lg disabled:opacity-60 cursor-pointer"
              >
                {verifyingPin ? 'Verificando...' : 'Desbloquear y entrar'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
});
