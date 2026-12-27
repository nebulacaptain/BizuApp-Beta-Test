import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  FileSpreadsheet,
  FolderOpen,
  Plus,
  Search,
  Trash2,
  Unlock,
} from 'lucide-react';
import { LIMITS, type Branch, type DailyCut, type Employee } from '../types/bizu';
import {
  fetchCutDatasets,
  mergeLiveCutDataset,
  type CutDataset,
} from '../services/bizuService';
import type { ExportPeriodKind } from '../utils/excelExport';
import {
  formatCurrency,
  formatDateLongEs,
  formatDateShortEs,
  getTodayIsoDate,
  getWeekdayEs,
  roundMoney,
} from '../utils/calculations';

interface Props {
  uid: string;
  cuts: DailyCut[];
  selectedCutId: string | null;
  liveActiveCutDataset?: CutDataset | null;
  activeBranch: Branch | null;
  branches: Branch[];
  employees: Employee[];
  isAdmin: boolean;
  defaultOpeningFund1?: number;
  defaultOpeningFund2?: number;
  onSwitchBranch: () => void;
  onSelectCut: (cutId: string) => void;
  onCreateCut: (params: {
    date: string;
    branchId: string;
    branchName: string;
    shift1Manager: string;
    shift2Manager: string;
    shift1OpeningFund: number;
    shift2OpeningFund: number;
  }) => Promise<void>;
  onFirstTimeSetup: (params: {
    branchName: string;
    shift1Manager: string;
    shift2Manager: string;
    openingFund1: number;
    openingFund2: number;
    date: string;
  }) => Promise<void>;
  onDeleteCut: (cutId: string) => Promise<void>;
  onReopenCut: (cutId: string) => Promise<void>;
  onPurgeAllNumericRecords: () => Promise<{ deletedCuts: number; deletedItems: number } | void>;
  onExportExcelPeriod: (period: ExportPeriodKind, anchorDate: string) => Promise<string | void>;
}

export function HistoryAndNewCutView({
  uid,
  cuts,
  selectedCutId,
  liveActiveCutDataset = null,
  activeBranch,
  branches,
  employees,
  isAdmin,
  defaultOpeningFund1 = 1000,
  defaultOpeningFund2 = 0,
  onSwitchBranch,
  onSelectCut,
  onCreateCut,
  onFirstTimeSetup,
  onDeleteCut,
  onReopenCut,
  onPurgeAllNumericRecords,
  onExportExcelPeriod,
}: Props) {
  const activeBranches = useMemo(() => branches.filter((b) => b.active), [branches]);
  const activeEmployees = useMemo(() => employees.filter((e) => e.active), [employees]);

  const todayIso = getTodayIsoDate();
  const todayLabel = `${getWeekdayEs(todayIso)} · ${formatDateLongEs(todayIso)}`;

  // First-time onboarding
  const [setupBranch, setSetupBranch] = useState('Sucursal Matriz');
  const [setupShift1, setSetupShift1] = useState('');
  const [setupShift2, setSetupShift2] = useState('');
  const [setupFund1, setSetupFund1] = useState(String(defaultOpeningFund1));
  const [setupFund2, setSetupFund2] = useState(String(defaultOpeningFund2));
  const [setupDate, setSetupDate] = useState(todayIso);
  const [setupBusy, setSetupBusy] = useState(false);

  // Standard new shift form
  const [date, setDate] = useState(todayIso);
  const [branchId, setBranchId] = useState(activeBranches[0]?.id || '');
  const [shift1Manager, setShift1Manager] = useState('');
  const [shift2Manager, setShift2Manager] = useState('');
  const [openingFund1, setOpeningFund1] = useState(String(defaultOpeningFund1));
  const [openingFund2, setOpeningFund2] = useState(String(defaultOpeningFund2));
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Search, Excel export & Cleanup state
  const [search, setSearch] = useState('');
  const [exportingExcel, setExportingExcel] = useState<ExportPeriodKind | null>(null);
  const [excelMsg, setExcelMsg] = useState<string | null>(null);
  const [excelErr, setExcelErr] = useState<string | null>(null);
  const [confirmPurge, setConfirmPurge] = useState(false);
  const [purging, setPurging] = useState(false);
  const [purgeDoneMsg, setPurgeDoneMsg] = useState<string | null>(null);
  const [deletingCutId, setDeletingCutId] = useState<string | null>(null);
  const [confirmDeleteCutId, setConfirmDeleteCutId] = useState<string | null>(null);
  const [deleteMsg, setDeleteMsg] = useState<string | null>(null);
  const [reopeningCutId, setReopeningCutId] = useState<string | null>(null);
  const [fetchedDatasets, setFetchedDatasets] = useState<CutDataset[]>([]);

  const historyCutsSignature = useMemo(
    () =>
      cuts
        .slice(0, 30)
        .map((c) => `${c.id}:${c.status}:${c.shift1ActualCash}:${c.shift2ActualCash}`)
        .join('|'),
    [cuts],
  );

  useEffect(() => {
    let cancelled = false;
    const recentCuts = cuts.slice(0, 30);
    if (!uid || recentCuts.length === 0) {
      setFetchedDatasets([]);
      return;
    }
    void fetchCutDatasets(uid, recentCuts)
      .then((loaded) => {
        if (!cancelled) setFetchedDatasets(loaded);
      })
      .catch(() => {
        // Non-blocking history summary enrichment
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, historyCutsSignature]);

  const datasetByCutId = useMemo(() => {
    const merged = mergeLiveCutDataset(fetchedDatasets, liveActiveCutDataset);
    const map = new Map<string, CutDataset>();
    for (const ds of merged) {
      map.set(ds.cut.id, ds);
    }
    return map;
  }, [fetchedDatasets, liveActiveCutDataset]);

  useEffect(() => {
    setOpeningFund1(String(defaultOpeningFund1));
    setOpeningFund2(String(defaultOpeningFund2));
    setSetupFund1(String(defaultOpeningFund1));
    setSetupFund2(String(defaultOpeningFund2));
  }, [defaultOpeningFund1, defaultOpeningFund2]);

  async function handleQuickExcelExport(period: ExportPeriodKind) {
    setExportingExcel(period);
    setExcelMsg(null);
    setExcelErr(null);
    try {
      const anchor = cuts.find((c) => c.id === selectedCutId)?.date ?? cuts[0]?.date ?? todayIso;
      const file = await onExportExcelPeriod(period, anchor);
      if (file) setExcelMsg(`Excel descargado: ${file}`);
    } catch (err) {
      setExcelErr(err instanceof Error ? err.message : 'No se pudo generar el archivo Excel.');
    } finally {
      setExportingExcel(null);
    }
  }

  const filteredCuts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return cuts;
    return cuts.filter((c) => {
      const hay = `${c.date} ${c.branchName} ${c.shift1Manager} ${c.shift2Manager} ${c.status}`.toLowerCase();
      return hay.includes(q);
    });
  }, [cuts, search]);

  async function handleFirstSetupSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!setupBranch.trim()) {
      setError('Escribe el nombre de la sucursal.');
      return;
    }
    setSetupBusy(true);
    try {
      await onFirstTimeSetup({
        branchName: setupBranch.trim(),
        shift1Manager: setupShift1.trim(),
        shift2Manager: setupShift2.trim(),
        openingFund1: parseFloat(setupFund1) || 0,
        openingFund2: parseFloat(setupFund2) || 0,
        date: setupDate,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo inicializar la jornada.');
    } finally {
      setSetupBusy(false);
    }
  }

  const openCutInBranch = useMemo(
    () => cuts.find((c) => c.status === 'abierto') ?? null,
    [cuts],
  );

  const existingCutForSelectedDate = useMemo(
    () => cuts.find((c) => c.date === date) ?? null,
    [cuts, date],
  );

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (openCutInBranch) {
      setError(
        `Ya existe un turno abierto (${formatDateShortEs(openCutInBranch.date)}). Debes cerrarlo antes de abrir un nuevo turno.`,
      );
      return;
    }
    if (existingCutForSelectedDate) {
      setError(
        `Ya existe un turno registrado para el ${formatDateShortEs(date)}. Solo se permite un turno por día.`,
      );
      return;
    }
    const resolvedBranchId = activeBranch?.id || branchId || activeBranches[0]?.id || '';
    const branchObj = activeBranch || branches.find((b) => b.id === resolvedBranchId);
    if (!branchObj) {
      setError('Selecciona una sucursal válida o crea una en Base de Datos.');
      return;
    }
    setCreating(true);
    try {
      await onCreateCut({
        date,
        branchId: branchObj.id,
        branchName: branchObj.name,
        shift1Manager,
        shift2Manager,
        shift1OpeningFund: parseFloat(openingFund1) || 0,
        shift2OpeningFund: parseFloat(openingFund2) || 0,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo abrir la nueva jornada.');
    } finally {
      setCreating(false);
    }
  }

  async function handlePurgeAll() {
    setPurging(true);
    setPurgeDoneMsg(null);
    try {
      const res = await onPurgeAllNumericRecords();
      setConfirmPurge(false);
      if (res) {
        setPurgeDoneMsg(
          `Limpieza completada: ${res.deletedCuts} jornada(s) y ${res.deletedItems} registro(s) numéricos eliminados. Empleados y sucursales intactos.`,
        );
      } else {
        setPurgeDoneMsg('Registros numéricos eliminados correctamente.');
      }
    } finally {
      setPurging(false);
    }
  }

  async function handleDeleteSingleCut(cutId: string, cutDate: string) {
    setDeletingCutId(cutId);
    setDeleteMsg(null);
    try {
      await onDeleteCut(cutId);
      setConfirmDeleteCutId(null);
      setDeleteMsg(`Corte del ${formatDateShortEs(cutDate)} eliminado del historial.`);
    } finally {
      setDeletingCutId(null);
    }
  }

  // First-time minimal luxury onboarding when no branches exist yet
  if (branches.length === 0) {
    return (
      <div className="min-h-[calc(100vh-8rem)] flex items-center justify-center py-6">
        <section className="w-full max-w-3xl bizu-card rounded-2xl p-8 sm:p-10 space-y-8">
          <header className="space-y-2 pb-6 border-b border-[var(--border-subtle)]">
            <p className="text-xs font-medium text-[var(--accent-primary)] capitalize">
              POS &amp; Data · {todayLabel}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[var(--text-primary)]">
              Abre tu primera jornada
            </h1>
            <p className="text-sm text-[var(--text-secondary)] max-w-xl leading-relaxed">
              Registra la sucursal, los responsables de ambos turnos y el efectivo inicial para comenzar el control de caja diario.
            </p>
          </header>

          <form onSubmit={handleFirstSetupSubmit} className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Sucursal
                </label>
                <input
                  type="text"
                  maxLength={LIMITS.NAME_MAX}
                  value={setupBranch}
                  onChange={(e) => setSetupBranch(e.target.value)}
                  placeholder="Ej. Sucursal Centro"
                  className="bizu-input w-full px-4 py-3 text-sm rounded-xl"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Fecha
                </label>
                <input
                  type="date"
                  value={setupDate}
                  onChange={(e) => setSetupDate(e.target.value)}
                  className="bizu-input w-full px-4 py-3 text-sm font-mono-num rounded-xl"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Responsable Turno 1 (Matutino)
                </label>
                <input
                  type="text"
                  maxLength={LIMITS.NAME_MAX}
                  value={setupShift1}
                  onChange={(e) => setSetupShift1(e.target.value)}
                  placeholder="Nombre completo"
                  className="bizu-input w-full px-4 py-3 text-sm rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Responsable Turno 2 (Vespertino)
                </label>
                <input
                  type="text"
                  maxLength={LIMITS.NAME_MAX}
                  value={setupShift2}
                  onChange={(e) => setSetupShift2(e.target.value)}
                  placeholder="Nombre completo"
                  className="bizu-input w-full px-4 py-3 text-sm rounded-xl"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Fondo inicial Turno 1
                </label>
                <div className="flex items-center bizu-input rounded-xl overflow-hidden focus-within:border-[var(--accent-primary)]">
                  <span className="shrink-0 px-3.5 py-3 text-xs font-mono-num text-[var(--text-muted)] bg-[var(--bg-subtle)] border-r border-[var(--border-subtle)] select-none">
                    MXN $
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={setupFund1}
                    onChange={(e) => setSetupFund1(e.target.value)}
                    className="flex-1 min-w-0 bg-transparent px-3.5 py-3 text-sm font-mono-num font-semibold text-[var(--text-primary)] outline-none"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Fondo inicial Turno 2
                </label>
                <div className="flex items-center bizu-input rounded-xl overflow-hidden focus-within:border-[var(--accent-primary)]">
                  <span className="shrink-0 px-3.5 py-3 text-xs font-mono-num text-[var(--text-muted)] bg-[var(--bg-subtle)] border-r border-[var(--border-subtle)] select-none">
                    MXN $
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={setupFund2}
                    onChange={(e) => setSetupFund2(e.target.value)}
                    className="flex-1 min-w-0 bg-transparent px-3.5 py-3 text-sm font-mono-num font-semibold text-[var(--text-primary)] outline-none"
                  />
                </div>
              </div>
            </div>

            {error && <p className="text-xs text-[var(--status-danger)]">{error}</p>}

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={setupBusy}
                className="bizu-btn-primary w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-7 py-3.5 text-sm font-bold disabled:opacity-60 rounded-xl whitespace-nowrap cursor-pointer"
              >
                {setupBusy ? 'Iniciando...' : 'Iniciar primera jornada'}
              </button>
            </div>
          </form>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* HERO MINIMALISTA FANCY PARA INICIAR TURNO */}
      <section className="bizu-card rounded-2xl p-6 sm:p-9 lg:p-10 space-y-8">
        {/* Cabecera editorial minimalista */}
        <header className="flex flex-wrap items-end justify-between gap-6 pb-7 border-b border-[var(--border-subtle)]">
          <div className="space-y-1">
            <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-[var(--text-primary)]">
              Iniciar nueva jornada
            </h1>
            <p className="text-xs text-[var(--text-muted)] capitalize">
              {todayLabel}
            </p>
          </div>

          <div className="flex items-center gap-6 text-xs text-[var(--text-muted)]">
            <div>
              <div className="font-mono-num text-xl font-bold text-[var(--text-primary)]">
                {activeBranches.length}
              </div>
              <div>{activeBranches.length === 1 ? 'Sucursal' : 'Sucursales'}</div>
            </div>
            <div className="h-8 w-px bg-[var(--border-subtle)]" aria-hidden="true" />
            <div>
              <div className="font-mono-num text-xl font-bold text-[var(--text-primary)]">
                {activeEmployees.length}
              </div>
              <div>{activeEmployees.length === 1 ? 'Empleado' : 'Empleados'}</div>
            </div>
          </div>
        </header>

        {openCutInBranch ? (
          <div className="p-5 rounded-xl bg-[var(--status-ok-bg)] border border-[var(--status-ok-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-sm font-bold text-[var(--status-ok)]">
                Ya existe un turno abierto ({formatDateShortEs(openCutInBranch.date)})
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Solo se permite <strong>un turno abierto por día</strong>. Este turno corre de forma continua hasta que decidas cerrar la caja.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectCut(openCutInBranch.id)}
              className="bizu-btn-primary inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-bold rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Ir a la caja abierta</span>
            </button>
          </div>
        ) : (
        /* Formulario arquitectónico amplio sin sobreposición de fuentes */
        <form onSubmit={handleCreateSubmit} className="space-y-6">
          {/* Fila 1: Fecha, Sucursal, Turno 1, Turno 2 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="space-y-1.5">
              <label
                htmlFor="new-cut-date"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Fecha de jornada
              </label>
              <input
                id="new-cut-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="bizu-input w-full px-3.5 py-3 text-sm font-mono-num rounded-xl"
                required
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="new-cut-branch"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Sucursal desbloqueada
                </label>
                {activeBranch && (
                  <button
                    type="button"
                    onClick={onSwitchBranch}
                    className="text-[11px] font-medium text-[var(--accent-primary)] hover:underline cursor-pointer"
                  >
                    Cambiar
                  </button>
                )}
              </div>
              {activeBranch ? (
                <div
                  id="new-cut-branch"
                  className="bizu-input w-full px-3.5 py-3 text-sm font-semibold rounded-xl truncate"
                >
                  {activeBranch.name}
                </div>
              ) : (
                <select
                  id="new-cut-branch"
                  value={branchId || activeBranches[0]?.id || ''}
                  onChange={(e) => setBranchId(e.target.value)}
                  className="bizu-input w-full px-3.5 py-3 text-sm rounded-xl"
                  required
                >
                  {activeBranches.map((br) => (
                    <option key={br.id} value={br.id}>
                      {br.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="new-cut-shift1"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Responsable Turno 1
              </label>
              <select
                id="new-cut-shift1"
                value={shift1Manager}
                onChange={(e) => setShift1Manager(e.target.value)}
                className="bizu-input w-full px-3.5 py-3 text-sm rounded-xl"
              >
                <option value="">Asignar luego...</option>
                {activeEmployees.map((emp) => (
                  <option key={emp.id} value={emp.name}>
                    {emp.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="new-cut-shift2"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Responsable Turno 2
              </label>
              <select
                id="new-cut-shift2"
                value={shift2Manager}
                onChange={(e) => setShift2Manager(e.target.value)}
                className="bizu-input w-full px-3.5 py-3 text-sm rounded-xl"
              >
                <option value="">Asignar luego...</option>
                {activeEmployees.map((emp) => (
                  <option key={emp.id} value={emp.name}>
                    {emp.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Fila 2: Fondos iniciales con prefijo flex (cero sobreposición) + CTA principal */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-5 items-end pt-1">
            <div className="lg:col-span-4 space-y-1.5">
              <label
                htmlFor="new-cut-fund1"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Caja inicial Turno 1 (Matutino)
              </label>
              <div className="flex items-center bizu-input rounded-xl overflow-hidden focus-within:border-[var(--accent-primary)]">
                <span className="shrink-0 px-3.5 py-3 text-xs font-mono-num text-[var(--text-muted)] bg-[var(--bg-subtle)] border-r border-[var(--border-subtle)] select-none">
                  MXN $
                </span>
                <input
                  id="new-cut-fund1"
                  type="number"
                  step="0.01"
                  min="0"
                  max={LIMITS.MAX_FUND}
                  value={openingFund1}
                  onChange={(e) => setOpeningFund1(e.target.value)}
                  placeholder="0.00"
                  className="flex-1 min-w-0 bg-transparent px-3.5 py-3 text-base font-mono-num font-semibold text-[var(--text-primary)] outline-none"
                />
              </div>
            </div>

            <div className="lg:col-span-4 space-y-1.5">
              <label
                htmlFor="new-cut-fund2"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Caja inicial Turno 2 (Vespertino)
              </label>
              <div className="flex items-center bizu-input rounded-xl overflow-hidden focus-within:border-[var(--accent-primary)]">
                <span className="shrink-0 px-3.5 py-3 text-xs font-mono-num text-[var(--text-muted)] bg-[var(--bg-subtle)] border-r border-[var(--border-subtle)] select-none">
                  MXN $
                </span>
                <input
                  id="new-cut-fund2"
                  type="number"
                  step="0.01"
                  min="0"
                  max={LIMITS.MAX_FUND}
                  value={openingFund2}
                  onChange={(e) => setOpeningFund2(e.target.value)}
                  placeholder="0.00"
                  className="flex-1 min-w-0 bg-transparent px-3.5 py-3 text-base font-mono-num font-semibold text-[var(--text-primary)] outline-none"
                />
              </div>
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <button
                type="submit"
                disabled={creating}
                className="bizu-btn-primary w-full inline-flex items-center justify-center gap-2.5 px-6 py-3.5 text-sm font-bold disabled:opacity-60 rounded-xl whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {creating ? 'Iniciando jornada...' : 'Iniciar Turno'}
              </button>
            </div>
          </div>

          {error && <p className="text-xs text-[var(--status-danger)]">{error}</p>}
        </form>
        )}
      </section>

      {/* HISTORIAL MINIMALISTA + LIMPIEZA DE REGISTROS NUMÉRICOS */}
      <section className="bizu-card rounded-2xl overflow-hidden">
        <div className="px-6 py-5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Jornadas recientes
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              {cuts.length === 0
                ? 'Base de datos limpia de registros numéricos.'
                : `${cuts.length} jornada(s) registradas en esta sucursal`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {cuts.length > 0 && (
              <>
                <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
                  <span className="px-2 text-[11px] font-medium text-[var(--text-muted)] inline-flex items-center gap-1">
                    <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                    Excel:
                  </span>
                  {(
                    [
                      { id: 'diario', label: 'Diario' },
                      { id: 'semanal', label: 'Semanal' },
                      { id: 'mensual', label: 'Mensual' },
                    ] as { id: ExportPeriodKind; label: string }[]
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      disabled={exportingExcel !== null}
                      onClick={() => void handleQuickExcelExport(p.id)}
                      className="px-2.5 py-1 text-[11px] font-semibold rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      {exportingExcel === p.id ? '...' : p.label}
                    </button>
                  ))}
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar fecha o sucursal..."
                    className="bizu-input pl-9 pr-3 py-2 text-xs rounded-lg w-52"
                  />
                </div>
              </>
            )}

            {isAdmin && cuts.length > 0 && !confirmPurge && (
              <button
                type="button"
                onClick={() => {
                  setConfirmPurge(true);
                  setPurgeDoneMsg(null);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)] hover:opacity-90 transition-opacity whitespace-nowrap cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Limpiar registros numéricos
              </button>
            )}
          </div>
        </div>

        {excelMsg && (
          <div className="px-6 py-2.5 bg-[var(--status-ok-bg)] border-b border-[var(--status-ok-border)] text-xs text-[var(--status-ok)] flex items-center justify-between gap-3">
            <span>{excelMsg}</span>
            <button
              type="button"
              onClick={() => setExcelMsg(null)}
              className="hover:underline cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        )}
        {excelErr && (
          <div
            role="alert"
            className="px-6 py-2.5 bg-[var(--status-danger-bg)] border-b border-[var(--status-danger-border)] text-xs text-[var(--status-danger)]"
          >
            {excelErr}
          </div>
        )}

        {/* Confirmación en línea de limpieza total de registros numéricos */}
        {confirmPurge && (
          <div className="px-6 py-4 bg-[var(--status-danger-bg)] border-b border-[var(--status-danger-border)] flex flex-wrap items-center justify-between gap-4">
            <p className="text-xs text-[var(--text-primary)] leading-relaxed max-w-2xl">
              <strong className="text-[var(--status-danger)]">¿Limpiar todos los registros numéricos?</strong>{' '}
              Se eliminarán por completo las <strong>{cuts.length} jornada(s)</strong> junto con todas sus comandas,
              compras y movimientos de efectivo. Tus <strong>empleados y sucursales</strong> permanecerán intactos.
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={purging}
                onClick={() => void handlePurgeAll()}
                className="px-4 py-2 text-xs font-bold rounded-lg bg-[var(--status-danger)] text-white disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                {purging ? 'Limpiando...' : 'Sí, limpiar todo ahora'}
              </button>
              <button
                type="button"
                disabled={purging}
                onClick={() => setConfirmPurge(false)}
                className="bizu-btn-secondary px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        {purgeDoneMsg && (
          <div className="px-6 py-3 bg-[var(--status-ok-bg)] border-b border-[var(--status-ok-border)] text-xs text-[var(--status-ok)] flex items-center justify-between gap-3">
            <span>{purgeDoneMsg}</span>
            <button
              type="button"
              onClick={() => setPurgeDoneMsg(null)}
              className="hover:underline cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        )}

        {deleteMsg && (
          <div className="mx-6 mt-3 px-3 py-2 rounded-lg bg-[var(--status-ok-bg)] border border-[var(--status-ok-border)] text-[var(--status-ok)] text-xs font-semibold flex items-center justify-between gap-2">
            <span>{deleteMsg}</span>
            <button
              type="button"
              onClick={() => setDeleteMsg(null)}
              className="text-[11px] underline cursor-pointer"
            >
              Ocultar
            </button>
          </div>
        )}
        {filteredCuts.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-1">
            <p className="text-sm font-medium text-[var(--text-secondary)]">
              {cuts.length === 0
                ? 'Sin jornadas registradas todavía'
                : 'No se encontraron jornadas con ese filtro'}
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              {cuts.length === 0
                ? 'Usa el panel superior para abrir tu próximo turno limpio desde cero.'
                : 'Prueba buscando otra fecha, sucursal o nombre de responsable.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-muted)]">
                  <th className="py-3 px-6">Fecha</th>
                  <th className="py-3 px-6">Sucursal</th>
                  <th className="py-3 px-6">Turno 1 · Inicio</th>
                  <th className="py-3 px-6">Turno 2 · Inicio</th>
                  <th className="py-3 px-6">Entradas / Salidas</th>
                  <th className="py-3 px-6">Estado</th>
                  <th className="py-3 px-6 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                {filteredCuts.map((c) => {
                  const isCurrent = c.id === selectedCutId;
                  const ds = datasetByCutId.get(c.id);
                  const totalEntries = ds
                    ? roundMoney(ds.summary.totalSales + ds.summary.totalCashEntries)
                    : 0;
                  const totalExits = ds
                    ? roundMoney(
                        ds.summary.totalExpenses +
                          ds.summary.totalWithdrawals +
                          ds.summary.totalDeposits,
                      )
                    : 0;
                  const totalMovCount = ds
                    ? ds.summary.totalOrderCount +
                      ds.summary.totalExpenseCount +
                      ds.movements.length
                    : 0;
                  return (
                    <tr
                      key={c.id}
                      className={`hover:bg-[var(--bg-hover)] transition-colors ${
                        isCurrent ? 'bg-[var(--accent-primary-soft)]' : ''
                      }`}
                    >
                      <td className="py-3.5 px-6 whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <Calendar className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                          <div>
                            <div className="font-mono-num text-xs font-semibold text-[var(--text-primary)]">
                              {formatDateShortEs(c.date)}
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)] capitalize">
                              {formatDateLongEs(c.date)}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-6 text-xs font-medium text-[var(--text-primary)] whitespace-nowrap">
                        {c.branchName}
                      </td>
                      <td className="py-3.5 px-6 text-xs text-[var(--text-secondary)] whitespace-nowrap">
                        <div>{c.shift1Manager || 'Sin asignar'}</div>
                        <div className="font-mono-num text-[11px] text-[var(--text-muted)]">
                          {formatCurrency(c.shift1OpeningFund)}
                        </div>
                      </td>
                      <td className="py-3.5 px-6 text-xs text-[var(--text-secondary)] whitespace-nowrap">
                        <div>{c.shift2Manager || 'Sin asignar'}</div>
                        <div className="font-mono-num text-[11px] text-[var(--text-muted)]">
                          {formatCurrency(c.shift2OpeningFund)}
                        </div>
                      </td>
                      <td className="py-3.5 px-6 text-xs whitespace-nowrap">
                        {ds ? (
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2 font-mono-num text-[11px]">
                              <span className="font-semibold text-[var(--status-ok)]">
                                +{formatCurrency(totalEntries)}
                              </span>
                              <span className="text-[var(--text-muted)]">/</span>
                              <span className="font-semibold text-[var(--status-danger)]">
                                -{formatCurrency(totalExits)}
                              </span>
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)] font-mono-num">
                              Caja {formatCurrency(ds.summary.totalExpectedCash)} · {totalMovCount} mov.
                            </div>
                          </div>
                        ) : (
                          <span className="text-[11px] text-[var(--text-muted)]">Cargando...</span>
                        )}
                      </td>
                      <td className="py-3.5 px-6 text-xs font-semibold whitespace-nowrap">
                        <span
                          className={
                            c.status === 'cerrado'
                              ? 'text-[var(--status-ok)]'
                              : 'text-[var(--status-warn)]'
                          }
                        >
                          {c.status === 'cerrado' ? 'Cerrado · Validado' : 'Abierto'}
                        </span>
                      </td>
                      <td className="py-3.5 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {c.status === 'cerrado' && (
                            <button
                              type="button"
                              disabled={reopeningCutId === c.id}
                              onClick={async () => {
                                setReopeningCutId(c.id);
                                try {
                                  await onReopenCut(c.id);
                                } finally {
                                  setReopeningCutId(null);
                                }
                              }}
                              title="Reabrir esta jornada cerrada para editar turnos y movimientos"
                              className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <Unlock className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                              {reopeningCutId === c.id ? 'Reabriendo...' : 'Reabrir'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onSelectCut(c.id)}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                              isCurrent ? 'bizu-btn-primary' : 'bizu-btn-secondary'
                            }`}
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                            {isCurrent ? 'Activa' : 'Abrir'}
                          </button>
                          {confirmDeleteCutId === c.id ? (
                            <div className="inline-flex items-center gap-1 bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] rounded-lg px-2 py-1">
                              <span className="text-[11px] font-bold text-[var(--status-danger)]">
                                ¿Eliminar corte?
                              </span>
                              <button
                                type="button"
                                disabled={deletingCutId === c.id}
                                onClick={() => void handleDeleteSingleCut(c.id, c.date)}
                                className="px-2 py-0.5 text-[11px] font-bold rounded bg-[var(--status-danger)] text-white cursor-pointer disabled:opacity-50"
                              >
                                {deletingCutId === c.id ? '...' : 'Sí'}
                              </button>
                              <button
                                type="button"
                                disabled={deletingCutId === c.id}
                                onClick={() => setConfirmDeleteCutId(null)}
                                className="px-2 py-0.5 text-[11px] font-semibold rounded bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] cursor-pointer"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={deletingCutId === c.id}
                              onClick={() => setConfirmDeleteCutId(c.id)}
                              title="Eliminar corte creado por error"
                              aria-label={`Eliminar jornada ${c.date}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[var(--status-danger)] bg-[var(--status-danger-bg)]/60 hover:bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] rounded-lg transition-colors disabled:opacity-40 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">Eliminar</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
