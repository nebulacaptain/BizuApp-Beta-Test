import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  Check,
  Clock,
  Edit3,
  GitMerge,
  Grid,
  LayoutGrid,
  List,
  Move,
  Plus,
  Receipt,
  Save,
  Sparkles,
  Trash2,
  User,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import {
  DEFAULT_FLOOR_ZONES,
  FLOOR_TABLE_STATUS_LABELS,
  SERVICE_COURSE_LABELS,
  parsePosAccountItems,
  type Branch,
  type DailyCut,
  type Employee,
  type FloorTableRecord,
  type FloorTableShape,
  type FloorTableStatus,
  type PosAccount,
} from '../types/bizu';
import { formatCurrency, roundMoney } from '../utils/calculations';
import { SalonOperationsModal, type SalonOperationMode } from './SalonOperationsModal';

interface FloorPlanViewProps {
  activeBranch: Branch;
  activeCut: DailyCut | null;
  tables: FloorTableRecord[];
  posAccounts: PosAccount[];
  employees: Employee[];
  operatorName: string;
  onCreateTable: (params: {
    name: string;
    zone: string;
    x: number;
    y: number;
    shape: FloorTableShape;
    capacity: number;
  }) => Promise<void>;
  onUpdateTableLayout: (
    tableId: string,
    updates: Partial<{
      name: string;
      zone: string;
      x: number;
      y: number;
      shape: FloorTableShape;
      capacity: number;
    }>,
  ) => Promise<void>;
  onSaveTablePositions: (entries: { id: string; x: number; y: number }[]) => Promise<void>;
  onDeleteTable: (tableId: string) => Promise<void>;
  onSeedDefaultTables: () => Promise<void>;
  onOpenTableInPos: (table: FloorTableRecord, waiterName: string) => Promise<void>;
  onUpdateTableStatus: (
    tableId: string,
    status: FloorTableStatus,
    extra?: { waiterName?: string; accountId?: string; openedAt?: string },
  ) => Promise<void>;
  onMergeTables: (
    targetTable: FloorTableRecord,
    sourceTables: FloorTableRecord[],
  ) => Promise<void>;
  onTransferTableOrItems: (params: {
    sourceTable: FloorTableRecord;
    sourceAccount: PosAccount;
    targetTable: FloorTableRecord;
    transferMode: 'full' | 'items';
    selectedItemQtys: Record<number, number>;
  }) => Promise<void>;
  onGoToOpenCut: () => void;
}

function formatElapsedTimer(openedAt: string, nowMs: number): string {
  if (!openedAt) return '';
  let startMs = Date.parse(openedAt);
  if (Number.isNaN(startMs) && /^\d{2}:\d{2}$/.test(openedAt)) {
    const [h, m] = openedAt.split(':').map(Number);
    const d = new Date(nowMs);
    d.setHours(h, m, 0, 0);
    startMs = d.getTime();
  }
  if (Number.isNaN(startMs)) return '';
  const diffMin = Math.max(0, Math.floor((nowMs - startMs) / 60000));
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

const STATUS_STYLE: Record<
  FloorTableStatus,
  { surface: string; border: string; labelColor: string }
> = {
  libre: {
    surface: 'bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)]',
    border: 'border-[var(--status-ok-border)]',
    labelColor: 'text-[var(--status-ok)]',
  },
  ocupada: {
    surface: 'bg-[var(--accent-primary-soft)]',
    border: 'border-[var(--accent-primary)]',
    labelColor: 'text-[var(--accent-primary)]',
  },
  cuenta_pedida: {
    surface: 'bg-[var(--status-warn-bg)]',
    border: 'border-[var(--status-warn)]',
    labelColor: 'text-[var(--status-warn)]',
  },
  sucia: {
    surface: 'bg-[var(--status-danger-bg)]',
    border: 'border-[var(--status-danger-border)]',
    labelColor: 'text-[var(--status-danger)]',
  },
};

export function FloorPlanView({
  activeBranch,
  activeCut,
  tables,
  posAccounts,
  employees,
  operatorName,
  onCreateTable,
  onUpdateTableLayout,
  onSaveTablePositions,
  onDeleteTable,
  onSeedDefaultTables,
  onOpenTableInPos,
  onUpdateTableStatus,
  onMergeTables,
  onTransferTableOrItems,
  onGoToOpenCut,
}: FloorPlanViewProps) {
  const [selectedZone, setSelectedZone] = useState<string>('Todas');
  const [layoutView, setLayoutView] = useState<'map' | 'grid'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'grid' : 'map',
  );
  const [editMode, setEditMode] = useState(false);
  const [draftPositions, setDraftPositions] = useState<Record<string, { x: number; y: number }>>({});
  const [savingPositions, setSavingPositions] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Dragging state (pointer capture for mouse & touch)
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const draggingIdRef = useRef<string | null>(null);
  const dragMovedRef = useRef<boolean>(false);

  // Selected table quick-action sheet
  const [activeTableId, setActiveTableId] = useState<string | null>(null);
  const [selectedWaiter, setSelectedWaiter] = useState<string>(operatorName || 'Mesero');
  const [actionBusy, setActionBusy] = useState(false);

  // Add / Edit Table Modal
  const [tableFormOpen, setTableFormOpen] = useState(false);
  const [editingTableMetaId, setEditingTableMetaId] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formZone, setFormZone] = useState('Salón');
  const [formCustomZone, setFormCustomZone] = useState('');
  const [formShape, setFormShape] = useState<FloorTableShape>('square');
  const [formCapacity, setFormCapacity] = useState('4');
  const [formBusy, setFormBusy] = useState(false);

  // Merge / Transfer modal
  const [salonOpMode, setSalonOpMode] = useState<SalonOperationMode | null>(null);

  const toastTimerRef = useRef<number | null>(null);

  // Update live elapsed timers every 30 seconds
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => {
      window.clearInterval(id);
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setFeedback(null);
      toastTimerRef.current = null;
    }, 4200);
  };

  const accountById = useMemo(
    () => new Map(posAccounts.map((a) => [a.id, a])),
    [posAccounts],
  );

  const zones = useMemo(() => {
    const set = new Set<string>(DEFAULT_FLOOR_ZONES);
    tables.forEach((t) => {
      if (t.zone.trim()) set.add(t.zone.trim());
    });
    return ['Todas', ...Array.from(set)];
  }, [tables]);

  const visibleTables = useMemo(() => {
    if (selectedZone === 'Todas') return tables;
    return tables.filter((t) => t.zone === selectedZone);
  }, [tables, selectedZone]);

  const getTableAccount = (table: FloorTableRecord): PosAccount | null => {
    if (!table.accountId) return null;
    const acc = accountById.get(table.accountId);
    return acc && acc.status === 'abierta' ? acc : null;
  };

  const getTableTotal = (table: FloorTableRecord): { total: number; itemCount: number } => {
    const acc = getTableAccount(table);
    if (!acc) return { total: 0, itemCount: 0 };
    const items = parsePosAccountItems(acc.itemsJson);
    const sub = roundMoney(items.reduce((s, it) => s + it.lineTotal, 0));
    const itemCount = items.reduce((s, it) => s + it.qty, 0);
    return { total: sub, itemCount };
  };

  const stats = useMemo(() => {
    let libres = 0;
    let ocupadas = 0;
    let cuentaPedida = 0;
    let sucias = 0;
    let totalSalon = 0;
    tables.forEach((t) => {
      if (t.status === 'libre') libres += 1;
      else if (t.status === 'ocupada') ocupadas += 1;
      else if (t.status === 'cuenta_pedida') cuentaPedida += 1;
      else if (t.status === 'sucia') sucias += 1;
      totalSalon = roundMoney(totalSalon + getTableTotal(t).total);
    });
    return { libres, ocupadas, cuentaPedida, sucias, totalSalon };
  }, [tables, accountById]);

  const activeTable = useMemo(
    () => tables.find((t) => t.id === activeTableId) ?? null,
    [tables, activeTableId],
  );

  const activeEmployees = useMemo(() => {
    const list = employees.filter((e) => e.active).map((e) => e.name);
    if (operatorName && !list.includes(operatorName)) list.unshift(operatorName);
    return list;
  }, [employees, operatorName]);

  const hasUnsavedPositions = Object.keys(draftPositions).length > 0;

  const openCreateTableModal = () => {
    setEditingTableMetaId(null);
    setFormName(`Mesa ${tables.length + 1}`);
    setFormZone(selectedZone === 'Todas' ? 'Salón' : selectedZone);
    setFormCustomZone('');
    setFormShape('square');
    setFormCapacity('4');
    setTableFormOpen(true);
  };

  const openEditTableMetaModal = (table: FloorTableRecord) => {
    setEditingTableMetaId(table.id);
    setFormName(table.name);
    if (zones.includes(table.zone)) {
      setFormZone(table.zone);
      setFormCustomZone('');
    } else {
      setFormZone('__custom__');
      setFormCustomZone(table.zone);
    }
    setFormShape(table.shape);
    setFormCapacity(String(table.capacity));
    setTableFormOpen(true);
  };

  const handleSaveTableMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalName = formName.trim();
    const finalZone = (formZone === '__custom__' ? formCustomZone : formZone).trim() || 'Salón';
    const cap = Math.min(30, Math.max(1, parseInt(formCapacity, 10) || 4));
    if (!finalName) return;

    setFormBusy(true);
    try {
      if (editingTableMetaId) {
        await onUpdateTableLayout(editingTableMetaId, {
          name: finalName,
          zone: finalZone,
          shape: formShape,
          capacity: cap,
        });
        showToast('ok', `Mesa "${finalName}" actualizada.`);
      } else {
        // Place nicely without colliding with existing tables in zone
        const inZone = tables.filter((t) => t.zone === finalZone);
        const col = inZone.length % 4;
        const row = Math.floor(inZone.length / 4);
        const x = 18 + col * 21;
        const y = Math.min(84, 22 + row * 24);
        await onCreateTable({
          name: finalName,
          zone: finalZone,
          x,
          y,
          shape: formShape,
          capacity: cap,
        });
        showToast('ok', `Mesa "${finalName}" agregada a ${finalZone}.`);
      }
      setTableFormOpen(false);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'No se pudo guardar la mesa.');
    } finally {
      setFormBusy(false);
    }
  };

  const handlePointerDownTable = (e: React.PointerEvent<HTMLButtonElement>, table: FloorTableRecord) => {
    if (!editMode || layoutView !== 'map') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingIdRef.current = table.id;
    dragMovedRef.current = false;
  };

  const handlePointerMoveTable = (e: React.PointerEvent<HTMLButtonElement>, table: FloorTableRecord) => {
    if (!editMode || draggingIdRef.current !== table.id || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const rawX = ((e.clientX - rect.left) / rect.width) * 100;
    const rawY = ((e.clientY - rect.top) / rect.height) * 100;
    const clampedX = Math.round(Math.min(91, Math.max(9, rawX)) * 10) / 10;
    const clampedY = Math.round(Math.min(88, Math.max(12, rawY)) * 10) / 10;
    dragMovedRef.current = true;
    setDraftPositions((prev) => ({ ...prev, [table.id]: { x: clampedX, y: clampedY } }));
  };

  const handlePointerUpTable = (e: React.PointerEvent<HTMLButtonElement>, table: FloorTableRecord) => {
    if (draggingIdRef.current === table.id) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      draggingIdRef.current = null;
    }
  };

  const handleClickTable = (table: FloorTableRecord) => {
    if (editMode) {
      if (dragMovedRef.current) {
        dragMovedRef.current = false;
        return;
      }
      openEditTableMetaModal(table);
      return;
    }
    setSelectedWaiter(table.waiterName || operatorName || activeEmployees[0] || 'Mesero');
    setActiveTableId(table.id);
  };

  const handleSaveLayoutPositions = async () => {
    const entries = Object.entries(draftPositions).map(([id, pos]) => ({
      id,
      x: pos.x,
      y: pos.y,
    }));
    if (entries.length === 0) {
      setEditMode(false);
      return;
    }
    setSavingPositions(true);
    try {
      await onSaveTablePositions(entries);
      setDraftPositions({});
      setEditMode(false);
      showToast('ok', 'Posiciones del plano guardadas.');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'No se pudieron guardar las posiciones.');
    } finally {
      setSavingPositions(false);
    }
  };

  const handleSeedClick = async () => {
    setSeeding(true);
    try {
      await onSeedDefaultTables();
      showToast('ok', 'Plano inicial creado con Salón, Terraza y Barra.');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'No se pudo crear el plano inicial.');
    } finally {
      setSeeding(false);
    }
  };

  const isShiftOpen = Boolean(activeCut && activeCut.status === 'abierto');

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 space-y-5">
      {/* Header + Live Unboxed Summary */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)] tracking-tight">
            Mapa Interactivo de Mesas
          </h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-muted)]">
            <span>{activeBranch.name}</span>
            <span aria-hidden="true">·</span>
            <span className="text-[var(--status-ok)] font-semibold font-mono-num">
              {stats.libres} libres
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-[var(--accent-primary)] font-semibold font-mono-num">
              {stats.ocupadas} ocupadas
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-[var(--status-warn)] font-semibold font-mono-num">
              {stats.cuentaPedida} cuenta pedida
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-[var(--status-danger)] font-semibold font-mono-num">
              {stats.sucias} por limpiar
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-[var(--text-primary)] font-bold font-mono-num">
              En salón: {formatCurrency(stats.totalSalon)}
            </span>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => setLayoutView('map')}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                layoutView === 'map'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Grid className="w-3.5 h-3.5" />
              <span>Plano 2D</span>
            </button>
            <button
              type="button"
              onClick={() => setLayoutView('grid')}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                layoutView === 'grid'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Tarjetas</span>
            </button>
          </div>

          {editMode ? (
            <>
              <button
                type="button"
                onClick={openCreateTableModal}
                className="bizu-btn-secondary min-h-[44px] px-3.5 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4 text-[var(--accent-primary)]" />
                <span>Nueva mesa</span>
              </button>
              <button
                type="button"
                disabled={savingPositions}
                onClick={() => void handleSaveLayoutPositions()}
                className="bizu-btn-primary min-h-[44px] px-4 text-xs font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>
                  {savingPositions
                    ? 'Guardando...'
                    : hasUnsavedPositions
                      ? 'Guardar posiciones'
                      : 'Listo'}
                </span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setEditMode(true);
                  setLayoutView('map');
                }}
                className="bizu-btn-secondary min-h-[44px] px-3.5 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Edit3 className="w-4 h-4" />
                <span>Editar plano</span>
              </button>
              <button
                type="button"
                onClick={openCreateTableModal}
                className="bizu-btn-primary min-h-[44px] px-4 text-xs font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Agregar mesa</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Shift closed notice */}
      {!isShiftOpen && (
        <div className="p-3.5 rounded-xl bg-[var(--status-warn-bg)] border border-[var(--status-warn-border)] flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--status-warn)]">
          <span>
            No hay caja abierta en este momento. Puedes editar el plano de mesas, y para abrir cuentas o cobrar inicia primero tu caja del día.
          </span>
          <button
            type="button"
            onClick={onGoToOpenCut}
            className="min-h-[38px] px-3.5 rounded-lg bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] font-bold cursor-pointer whitespace-nowrap"
          >
            Abrir caja del día
          </button>
        </div>
      )}

      {/* Feedback */}
      {feedback && (
        <div
          role="status"
          className={`p-3 rounded-xl border text-xs font-medium flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-[var(--status-ok-bg)] border-[var(--status-ok-border)] text-[var(--status-ok)]'
              : 'bg-[var(--status-danger-bg)] border-[var(--status-danger-border)] text-[var(--status-danger)]'
          }`}
        >
          <Check className="w-4 h-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Zone Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
          {zones.map((z) => {
            const count = z === 'Todas' ? tables.length : tables.filter((t) => t.zone === z).length;
            const active = selectedZone === z;
            return (
              <button
                key={z}
                type="button"
                onClick={() => setSelectedZone(z)}
                className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {z} ({count})
              </button>
            );
          })}
        </div>

        {editMode && (
          <div className="flex items-center gap-2 text-xs text-[var(--accent-secondary)] font-medium">
            <Move className="w-4 h-4 shrink-0" />
            <span>Arrastra cualquier mesa para moverla o tócala para editar nombre, zona y sillas.</span>
          </div>
        )}
      </div>

      {/* Empty state */}
      {tables.length === 0 ? (
        <div className="bizu-card p-10 rounded-2xl border border-[var(--border-subtle)] text-center space-y-4">
          <LayoutGrid className="w-10 h-10 mx-auto text-[var(--accent-primary)]" />
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              Aún no hay mesas configuradas en {activeBranch.name}
            </h2>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              Crea un plano sugerido con Salón, Terraza y Barra en 1 clic o agrega tus mesas manualmente con la capacidad y forma de tu local.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              disabled={seeding}
              onClick={() => void handleSeedClick()}
              className="bizu-btn-primary min-h-[46px] px-5 text-xs font-bold rounded-xl inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              <span>{seeding ? 'Creando plano...' : 'Crear plano sugerido (10 mesas)'}</span>
            </button>
            <button
              type="button"
              onClick={openCreateTableModal}
              className="bizu-btn-secondary min-h-[46px] px-5 text-xs font-semibold rounded-xl inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Agregar mesa manual</span>
            </button>
          </div>
        </div>
      ) : layoutView === 'map' ? (
        /* Interactive 2D Floor Plan Canvas (min-w-[760px] inside scroll wrapper prevents mobile/tablet table collisions) */
        <div className="w-full overflow-x-auto rounded-2xl">
          <div
            ref={canvasRef}
            className={`relative w-full min-w-[760px] min-h-[520px] sm:min-h-[580px] rounded-2xl border overflow-hidden select-none ${
              editMode
                ? 'touch-none border-[var(--accent-primary)] bg-[var(--bg-subtle)]'
                : 'touch-pan-x touch-pan-y border-[var(--border-subtle)] bg-[var(--bg-subtle)]'
            }`}
            style={
              editMode
                ? {
                    backgroundImage:
                      'radial-gradient(circle, var(--border-strong) 1px, transparent 1px)',
                    backgroundSize: '24px 24px',
                  }
                : undefined
            }
          >
          {visibleTables.length === 0 ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center gap-3">
              <p className="text-sm text-[var(--text-muted)]">
                No hay mesas en la zona <strong>{selectedZone}</strong>.
              </p>
              <button
                type="button"
                onClick={openCreateTableModal}
                className="bizu-btn-primary min-h-[44px] px-4 text-xs font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Agregar mesa en {selectedZone}</span>
              </button>
            </div>
          ) : (
            visibleTables.map((table) => {
              const pos = draftPositions[table.id] ?? { x: table.x, y: table.y };
              const { total, itemCount } = getTableTotal(table);
              const elapsed = formatElapsedTimer(table.openedAt, nowMs);
              const st = STATUS_STYLE[table.status];
              const shapeClass =
                table.shape === 'round'
                  ? 'rounded-full w-[128px] h-[128px] sm:w-[140px] sm:h-[140px]'
                  : table.shape === 'rect'
                    ? 'rounded-2xl w-[166px] min-h-[112px] sm:w-[186px]'
                    : 'rounded-2xl w-[134px] min-h-[118px] sm:w-[148px]';

              return (
                <button
                  key={table.id}
                  type="button"
                  onPointerDown={(e) => handlePointerDownTable(e, table)}
                  onPointerMove={(e) => handlePointerMoveTable(e, table)}
                  onPointerUp={(e) => handlePointerUpTable(e, table)}
                  onClick={() => handleClickTable(table)}
                  style={{
                    left: `${pos.x}%`,
                    top: `${pos.y}%`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className={`absolute p-3 border-2 ${st.surface} ${st.border} ${shapeClass} flex flex-col items-center justify-center text-center gap-1 transition-shadow hover:shadow-lg focus-visible:outline-2 focus-visible:outline-[var(--accent-primary)] ${
                    editMode ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                  }`}
                >
                  <div className="font-display text-sm font-bold text-[var(--text-primary)] leading-tight max-w-full truncate px-1">
                    {table.name}
                  </div>

                  <div className={`text-[11px] font-bold ${st.labelColor}`}>
                    {FLOOR_TABLE_STATUS_LABELS[table.status]}
                  </div>

                  {table.status === 'ocupada' || table.status === 'cuenta_pedida' ? (
                    <>
                      <div className="font-mono-num text-sm font-bold text-[var(--text-primary)]">
                        {formatCurrency(total)}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)] flex items-center justify-center gap-1.5 max-w-full truncate">
                        {elapsed && (
                          <span className="font-mono-num inline-flex items-center gap-0.5 text-[var(--text-secondary)]">
                            <Clock className="w-3 h-3 shrink-0" />
                            {elapsed}
                          </span>
                        )}
                        {table.waiterName && (
                          <span className="truncate">· {table.waiterName.split(' ')[0]}</span>
                        )}
                      </div>
                      {table.activeCourse && (
                        <div className="text-[10px] font-semibold text-[var(--accent-secondary)] truncate">
                          {SERVICE_COURSE_LABELS[table.activeCourse]}
                        </div>
                      )}
                      {itemCount > 0 && !table.activeCourse && (
                        <div className="text-[10px] text-[var(--text-muted)] font-mono-num">
                          {itemCount} art.
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="text-[11px] text-[var(--text-muted)] inline-flex items-center gap-1">
                      <Users className="w-3 h-3" />
                      <span className="font-mono-num">{table.capacity} pers.</span>
                    </div>
                  )}
                </button>
              );
            })
          )}
          </div>
        </div>
      ) : (
        /* Touch Card Grid View (great for phones / quick waiter scanning) */
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
          {visibleTables.map((table) => {
            const { total, itemCount } = getTableTotal(table);
            const elapsed = formatElapsedTimer(table.openedAt, nowMs);
            const st = STATUS_STYLE[table.status];
            return (
              <button
                key={table.id}
                type="button"
                onClick={() => handleClickTable(table)}
                className={`p-4 rounded-2xl border-2 text-left space-y-2 transition-shadow hover:shadow-md cursor-pointer ${st.surface} ${st.border}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-display text-base font-bold text-[var(--text-primary)] truncate">
                      {table.name}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {table.zone} · {table.capacity} pers.
                    </div>
                  </div>
                  <span className={`text-[11px] font-bold shrink-0 ${st.labelColor}`}>
                    {FLOOR_TABLE_STATUS_LABELS[table.status]}
                  </span>
                </div>

                {table.status === 'ocupada' || table.status === 'cuenta_pedida' ? (
                  <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1">
                    <div className="flex items-baseline justify-between">
                      <span className="font-mono-num text-lg font-bold text-[var(--text-primary)]">
                        {formatCurrency(total)}
                      </span>
                      {elapsed && (
                        <span className="font-mono-num text-xs text-[var(--text-secondary)] inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          {elapsed}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] flex items-center justify-between gap-2">
                      <span className="truncate">{table.waiterName || 'Sin mesero'}</span>
                      <span className="font-mono-num shrink-0">{itemCount} art.</span>
                    </div>
                  </div>
                ) : (
                  <div className="pt-2 border-t border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
                    {table.status === 'sucia'
                      ? 'Toca para marcar limpia'
                      : 'Toca para abrir mesa en POS'}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Quick Action Modal when tapping a Table */}
      {activeTable && !editMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm no-print"
          role="dialog"
          aria-modal="true"
          aria-label={`Opciones de ${activeTable.name}`}
        >
          <div className="bizu-card w-full max-w-md max-h-[92vh] flex flex-col rounded-2xl overflow-hidden border border-[var(--border-strong)] shadow-2xl">
            <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <h2 className="font-display text-lg font-bold text-[var(--text-primary)] truncate">
                  {activeTable.name}
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  {activeTable.zone} · {activeTable.capacity} personas ·{' '}
                  <span className={`font-bold ${STATUS_STYLE[activeTable.status].labelColor}`}>
                    {FLOOR_TABLE_STATUS_LABELS[activeTable.status]}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTableId(null)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                aria-label="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              {activeTable.status === 'libre' && (
                <>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5" />
                      <span>Mesero / Responsable asignado</span>
                    </label>
                    <select
                      value={selectedWaiter}
                      onChange={(e) => setSelectedWaiter(e.target.value)}
                      className="bizu-input w-full min-h-[44px] px-3 text-sm rounded-xl"
                    >
                      {activeEmployees.length === 0 ? (
                        <option value={operatorName || 'Mesero'}>
                          {operatorName || 'Mesero'}
                        </option>
                      ) : (
                        activeEmployees.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <button
                    type="button"
                    disabled={actionBusy || !isShiftOpen}
                    onClick={async () => {
                      setActionBusy(true);
                      try {
                        await onOpenTableInPos(activeTable, selectedWaiter);
                        setActiveTableId(null);
                      } catch (err) {
                        showToast(
                          'err',
                          err instanceof Error ? err.message : 'No se pudo abrir la mesa.',
                        );
                      } finally {
                        setActionBusy(false);
                      }
                    }}
                    className="bizu-btn-primary w-full min-h-[48px] text-sm font-bold rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45"
                  >
                    <Utensils className="w-4 h-4" />
                    <span>
                      {actionBusy
                        ? 'Abriendo mesa...'
                        : isShiftOpen
                          ? 'Abrir mesa y tomar orden en POS'
                          : 'Abre primero la caja del día'}
                    </span>
                  </button>
                </>
              )}

              {(activeTable.status === 'ocupada' || activeTable.status === 'cuenta_pedida') && (
                <>
                  {(() => {
                    const acc = getTableAccount(activeTable);
                    const { total, itemCount } = getTableTotal(activeTable);
                    const elapsed = formatElapsedTimer(activeTable.openedAt, nowMs);
                    const paid = acc?.paidAmount || 0;
                    const pending = roundMoney(Math.max(0, total - paid));
                    return (
                      <div className="p-3.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-1.5">
                        <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                          <span>Mesero: {activeTable.waiterName || operatorName}</span>
                          {elapsed && (
                            <span className="font-mono-num inline-flex items-center gap-1 text-[var(--text-primary)] font-semibold">
                              <Clock className="w-3.5 h-3.5" />
                              {elapsed}
                            </span>
                          )}
                        </div>
                        <div className="flex items-baseline justify-between pt-1">
                          <span className="text-xs text-[var(--text-secondary)]">
                            Consumo ({itemCount} artículos)
                          </span>
                          <span className="font-mono-num text-xl font-bold text-[var(--accent-primary)]">
                            {formatCurrency(total)}
                          </span>
                        </div>
                        {paid > 0 && (
                          <div className="flex items-center justify-between text-xs text-[var(--status-ok)]">
                            <span>Pagado parcial: {formatCurrency(paid)}</span>
                            <span className="font-mono-num font-bold">
                              Resta: {formatCurrency(pending)}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={async () => {
                      setActionBusy(true);
                      try {
                        await onOpenTableInPos(
                          activeTable,
                          activeTable.waiterName || operatorName,
                        );
                        setActiveTableId(null);
                      } finally {
                        setActionBusy(false);
                      }
                    }}
                    className="bizu-btn-primary w-full min-h-[48px] text-sm font-bold rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Utensils className="w-4 h-4" />
                    <span>Abrir cuenta / Cobrar en POS</span>
                  </button>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={async () => {
                        setActionBusy(true);
                        try {
                          const nextStatus: FloorTableStatus =
                            activeTable.status === 'cuenta_pedida' ? 'ocupada' : 'cuenta_pedida';
                          await onUpdateTableStatus(activeTable.id, nextStatus);
                          showToast(
                            'ok',
                            nextStatus === 'cuenta_pedida'
                              ? `${activeTable.name} marcada como Cuenta pedida.`
                              : `${activeTable.name} regresó a Ocupada.`,
                          );
                          setActiveTableId(null);
                        } finally {
                          setActionBusy(false);
                        }
                      }}
                      className="bizu-btn-secondary min-h-[44px] px-3 text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Receipt className="w-4 h-4 text-[var(--status-warn)]" />
                      <span>
                        {activeTable.status === 'cuenta_pedida'
                          ? 'Volver a ocupada'
                          : 'Pedir cuenta'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSalonOpMode('merge')}
                      className="bizu-btn-secondary min-h-[44px] px-3 text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <GitMerge className="w-4 h-4 text-[var(--accent-primary)]" />
                      <span>Juntar mesas</span>
                    </button>

                    <button
                      type="button"
                      disabled={!getTableAccount(activeTable)}
                      onClick={() => setSalonOpMode('transfer')}
                      className="bizu-btn-secondary min-h-[44px] px-3 text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                    >
                      <ArrowRightLeft className="w-4 h-4 text-[var(--accent-secondary)]" />
                      <span>Cambiar / Transferir</span>
                    </button>

                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={async () => {
                        setActionBusy(true);
                        try {
                          await onUpdateTableStatus(activeTable.id, 'sucia', {
                            accountId: '',
                            waiterName: '',
                            openedAt: '',
                          });
                          showToast('ok', `${activeTable.name} marcada Por limpiar.`);
                          setActiveTableId(null);
                        } finally {
                          setActionBusy(false);
                        }
                      }}
                      className="bizu-btn-secondary min-h-[44px] px-3 text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer text-[var(--status-danger)]"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Marcar por limpiar</span>
                    </button>
                  </div>
                </>
              )}

              {activeTable.status === 'sucia' && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={async () => {
                    setActionBusy(true);
                    try {
                      await onUpdateTableStatus(activeTable.id, 'libre', {
                        accountId: '',
                        waiterName: '',
                        openedAt: '',
                      });
                      showToast('ok', `${activeTable.name} quedó limpia y libre.`);
                      setActiveTableId(null);
                    } finally {
                      setActionBusy(false);
                    }
                  }}
                  className="bizu-btn-primary w-full min-h-[48px] text-sm font-bold rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>{actionBusy ? 'Actualizando...' : 'Marcar mesa limpia (Libre)'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Table Metadata Modal */}
      {tableFormOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm no-print"
          role="dialog"
          aria-modal="true"
          aria-label={editingTableMetaId ? 'Editar mesa' : 'Nueva mesa'}
        >
          <form
            onSubmit={(e) => void handleSaveTableMeta(e)}
            className="bizu-card w-full max-w-md max-h-[92vh] flex flex-col rounded-2xl overflow-hidden border border-[var(--border-strong)] shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between shrink-0">
              <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                {editingTableMetaId ? 'Editar configuración de mesa' : 'Agregar nueva mesa'}
              </h2>
              <button
                type="button"
                onClick={() => setTableFormOpen(false)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                aria-label="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[var(--text-secondary)]">
                  Nombre o número de mesa
                </label>
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Ej. Mesa 1, Terraza 4, Barra 2"
                  className="bizu-input w-full min-h-[44px] px-3 text-sm rounded-xl"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[var(--text-secondary)]">Zona</label>
                  <select
                    value={formZone}
                    onChange={(e) => setFormZone(e.target.value)}
                    className="bizu-input w-full min-h-[44px] px-3 text-sm rounded-xl"
                  >
                    {zones
                      .filter((z) => z !== 'Todas')
                      .map((z) => (
                        <option key={z} value={z}>
                          {z}
                        </option>
                      ))}
                    <option value="__custom__">+ Nueva zona...</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[var(--text-secondary)]">
                    Capacidad (sillas)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={formCapacity}
                    onChange={(e) => setFormCapacity(e.target.value)}
                    className="bizu-input w-full min-h-[44px] px-3 text-sm font-mono-num rounded-xl"
                  />
                </div>
              </div>

              {formZone === '__custom__' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[var(--text-secondary)]">
                    Nombre de la nueva zona
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={36}
                    value={formCustomZone}
                    onChange={(e) => setFormCustomZone(e.target.value)}
                    placeholder="Ej. Jardín, VIP, Planta Alta"
                    className="bizu-input w-full min-h-[44px] px-3 text-sm rounded-xl"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[var(--text-secondary)]">Forma</label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'square', label: 'Cuadrada' },
                      { id: 'round', label: 'Redonda' },
                      { id: 'rect', label: 'Rectangular' },
                    ] as const
                  ).map((sh) => (
                    <button
                      key={sh.id}
                      type="button"
                      onClick={() => setFormShape(sh.id)}
                      className={`min-h-[44px] rounded-xl border text-xs font-bold cursor-pointer ${
                        formShape === sh.id
                          ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)] text-[var(--accent-primary)]'
                          : 'bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {sh.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
              {editingTableMetaId ? (
                <button
                  type="button"
                  disabled={formBusy}
                  onClick={async () => {
                    const target = tables.find((t) => t.id === editingTableMetaId);
                    if (target && (target.status === 'ocupada' || target.status === 'cuenta_pedida')) {
                      showToast('err', 'Cobra o libera esta mesa antes de eliminarla.');
                      return;
                    }
                    setFormBusy(true);
                    try {
                      await onDeleteTable(editingTableMetaId);
                      setTableFormOpen(false);
                      showToast('ok', 'Mesa eliminada del plano.');
                    } finally {
                      setFormBusy(false);
                    }
                  }}
                  className="min-h-[44px] px-3 rounded-xl text-xs font-semibold text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Eliminar</span>
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTableFormOpen(false)}
                  className="bizu-btn-secondary min-h-[44px] px-4 text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={formBusy}
                  className="bizu-btn-primary min-h-[44px] px-5 text-xs font-bold rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {formBusy ? 'Guardando...' : 'Guardar mesa'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Merge / Transfer Modal */}
      {salonOpMode && activeTable && (
        <SalonOperationsModal
          mode={salonOpMode}
          sourceTable={activeTable}
          sourceAccount={getTableAccount(activeTable)}
          allTables={tables}
          posAccounts={posAccounts}
          onClose={() => {
            setSalonOpMode(null);
            setActiveTableId(null);
          }}
          onConfirmMerge={async (target, sources) => {
            await onMergeTables(target, sources);
            showToast('ok', `Mesas juntadas exitosamente en ${target.name}.`);
          }}
          onConfirmTransfer={async ({ targetTable, transferMode, selectedItemQtys }) => {
            const srcAcc = getTableAccount(activeTable);
            if (!srcAcc) throw new Error('Esta mesa no tiene una cuenta abierta.');
            await onTransferTableOrItems({
              sourceTable: activeTable,
              sourceAccount: srcAcc,
              targetTable,
              transferMode,
              selectedItemQtys,
            });
            showToast(
              'ok',
              transferMode === 'full'
                ? `Cuenta movida a ${targetTable.name}.`
                : `Productos transferidos a ${targetTable.name}.`,
            );
          }}
        />
      )}
    </div>
  );
}
