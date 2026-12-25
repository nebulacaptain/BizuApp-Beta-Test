import { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Check,
  GitMerge,
  Minus,
  Plus,
  Users,
  X,
} from 'lucide-react';
import {
  FLOOR_TABLE_STATUS_LABELS,
  parsePosAccountItems,
  type FloorTableRecord,
  type PosAccount,
} from '../types/bizu';
import { formatCurrency, roundMoney } from '../utils/calculations';

export type SalonOperationMode = 'merge' | 'transfer';

interface SalonOperationsModalProps {
  mode: SalonOperationMode | null;
  sourceTable: FloorTableRecord | null;
  sourceAccount: PosAccount | null;
  allTables: FloorTableRecord[];
  posAccounts: PosAccount[];
  onClose: () => void;
  onConfirmMerge: (targetTable: FloorTableRecord, sourceTables: FloorTableRecord[]) => Promise<void>;
  onConfirmTransfer: (params: {
    targetTable: FloorTableRecord;
    transferMode: 'full' | 'items';
    selectedItemQtys: Record<number, number>;
  }) => Promise<void>;
}

export function SalonOperationsModal({
  mode,
  sourceTable,
  sourceAccount,
  allTables,
  posAccounts,
  onClose,
  onConfirmMerge,
  onConfirmTransfer,
}: SalonOperationsModalProps) {
  const [selectedMergeIds, setSelectedMergeIds] = useState<string[]>([]);
  const [transferSubMode, setTransferSubMode] = useState<'full' | 'items'>('full');
  const [targetTableId, setTargetTableId] = useState<string>('');
  const [selectedQtys, setSelectedQtys] = useState<Record<number, number>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const accountById = useMemo(
    () => new Map(posAccounts.map((a) => [a.id, a])),
    [posAccounts],
  );

  const sourceItems = useMemo(
    () => (sourceAccount ? parsePosAccountItems(sourceAccount.itemsJson) : []),
    [sourceAccount],
  );

  const mergeCandidates = useMemo(() => {
    if (!sourceTable) return [];
    return allTables.filter((t) => {
      if (t.id === sourceTable.id) return false;
      const linked = t.accountId ? accountById.get(t.accountId) : null;
      return (
        t.status === 'ocupada' ||
        t.status === 'cuenta_pedida' ||
        Boolean(linked && linked.status === 'abierta')
      );
    });
  }, [allTables, sourceTable, accountById]);

  const transferCandidates = useMemo(() => {
    return allTables.filter((t) => t.id !== sourceTable?.id);
  }, [allTables, sourceTable]);

  if (!mode) return null;

  const getTableSubtotal = (table: FloorTableRecord): number => {
    if (!table.accountId) return 0;
    const acc = accountById.get(table.accountId);
    if (!acc) return 0;
    const items = parsePosAccountItems(acc.itemsJson);
    return roundMoney(items.reduce((s, it) => s + it.lineTotal, 0));
  };

  const toggleMergeId = (id: string) => {
    setErr(null);
    setSelectedMergeIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const adjustTransferQty = (idx: number, maxQty: number, delta: number) => {
    setErr(null);
    setSelectedQtys((prev) => {
      const cur = prev[idx] || 0;
      const next = Math.min(maxQty, Math.max(0, cur + delta));
      return { ...prev, [idx]: next };
    });
  };

  const selectedTransferCount = Object.values(selectedQtys).reduce((s, q) => s + q, 0);
  const selectedTransferAmount = roundMoney(
    sourceItems.reduce((sum, item, idx) => {
      const q = selectedQtys[idx] || 0;
      if (q <= 0 || item.qty <= 0) return sum;
      return sum + (item.lineTotal / item.qty) * q;
    }, 0),
  );

  const handleSubmitMerge = async () => {
    if (!sourceTable) return;
    if (selectedMergeIds.length === 0) {
      setErr('Selecciona al menos una mesa abierta para juntar.');
      return;
    }
    const chosen = mergeCandidates.filter((t) => selectedMergeIds.includes(t.id));
    setBusy(true);
    setErr(null);
    try {
      await onConfirmMerge(sourceTable, chosen);
      onClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'No se pudieron juntar las mesas.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitTransfer = async () => {
    const dest = transferCandidates.find((t) => t.id === targetTableId);
    if (!dest) {
      setErr('Selecciona la mesa de destino.');
      return;
    }
    if (transferSubMode === 'items' && selectedTransferCount <= 0) {
      setErr('Selecciona al menos un producto para transferir.');
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      await onConfirmTransfer({
        targetTable: dest,
        transferMode: transferSubMode,
        selectedItemQtys: selectedQtys,
      });
      onClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'No se pudo completar la transferencia.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'merge' ? 'Juntar mesas' : 'Cambiar mesa o transferir productos'}
    >
      <div className="bizu-card w-full max-w-xl max-h-[90vh] flex flex-col rounded-2xl overflow-hidden border border-[var(--border-strong)] shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {mode === 'merge' ? (
              <GitMerge className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
            ) : (
              <ArrowRightLeft className="w-5 h-5 text-[var(--accent-secondary)] shrink-0" />
            )}
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-[var(--text-primary)] truncate">
                {mode === 'merge'
                  ? `Juntar mesas en ${sourceTable?.name ?? 'Mesa activa'}`
                  : `Cambiar mesa o transferir desde ${sourceTable?.name ?? sourceAccount?.name ?? 'Cuenta'}`}
              </h2>
              <p className="text-xs text-[var(--text-muted)] truncate">
                {mode === 'merge'
                  ? 'Consolida consumos y pagos de dos o más mesas en una sola cuenta.'
                  : 'Mueve la cuenta completa o transfiere platillos específicos a otra mesa.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {mode === 'merge' ? (
            <>
              {mergeCandidates.length === 0 ? (
                <div className="p-6 text-center rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
                  No hay otras mesas ocupadas disponibles para juntar en este momento.
                </div>
              ) : (
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold text-[var(--text-secondary)]">
                    Selecciona las mesas que deseas fusionar dentro de{' '}
                    <span className="text-[var(--text-primary)]">{sourceTable?.name}</span>:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {mergeCandidates.map((t) => {
                      const active = selectedMergeIds.includes(t.id);
                      const sub = getTableSubtotal(t);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => toggleMergeId(t.id)}
                          className={`min-h-[56px] p-3.5 rounded-xl border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                            active
                              ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)]'
                              : 'bg-[var(--bg-subtle)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                              {t.name}
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)] truncate">
                              {t.zone} · {t.waiterName || 'Sin mesero'}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-mono-num text-sm font-bold text-[var(--accent-primary)]">
                              {formatCurrency(sub)}
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)] flex items-center justify-end gap-1">
                              {active && <Check className="w-3.5 h-3.5 text-[var(--accent-primary)]" />}
                              <span>{active ? 'Seleccionada' : 'Tocar'}</span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              {/* Transfer mode switch */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => {
                    setTransferSubMode('full');
                    setErr(null);
                  }}
                  className={`min-h-[44px] px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    transferSubMode === 'full'
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Cambiar cuenta completa
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTransferSubMode('items');
                    setErr(null);
                  }}
                  className={`min-h-[44px] px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    transferSubMode === 'items'
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Transferir platillos ({selectedTransferCount})
                </button>
              </div>

              {/* Destination table picker */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[var(--text-secondary)]">
                  1. Elige la mesa de destino:
                </p>
                {transferCandidates.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] p-3 rounded-xl bg-[var(--bg-subtle)]">
                    Crea al menos otra mesa en el Mapa de Mesas para transferir consumos.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
                    {transferCandidates.map((t) => {
                      const selected = targetTableId === t.id;
                      const isFree = t.status === 'libre';
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setTargetTableId(t.id);
                            setErr(null);
                          }}
                          className={`min-h-[52px] p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                            selected
                              ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)]'
                              : 'bg-[var(--bg-subtle)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                            {t.name}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1 mt-0.5 truncate">
                            <span>{t.zone}</span>
                            <span>·</span>
                            <span
                              className={
                                isFree ? 'text-[var(--status-ok)] font-semibold' : 'text-[var(--status-warn)]'
                              }
                            >
                              {FLOOR_TABLE_STATUS_LABELS[t.status]}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Item picker when transferring specific products */}
              {transferSubMode === 'items' && (
                <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[var(--text-secondary)]">
                      2. Selecciona platillos a transferir:
                    </span>
                    <span className="font-mono-num font-bold text-[var(--accent-primary)]">
                      {formatCurrency(selectedTransferAmount)}
                    </span>
                  </div>
                  {sourceItems.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)]">
                      La cuenta actual no tiene productos guardados para transferir.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                      {sourceItems.map((item, idx) => {
                        const chosenQty = selectedQtys[idx] || 0;
                        return (
                          <div
                            key={`${item.productId}-${idx}`}
                            className="p-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                                {item.name}
                              </div>
                              <div className="text-[11px] text-[var(--text-muted)] font-mono-num">
                                En mesa: {item.qty} · {formatCurrency(item.lineTotal)}
                              </div>
                            </div>
                            <div className="inline-flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => adjustTransferQty(idx, item.qty, -1)}
                                disabled={chosenQty <= 0}
                                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] cursor-pointer disabled:opacity-35"
                                aria-label="Restar cantidad a transferir"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="font-mono-num text-sm font-bold w-6 text-center text-[var(--text-primary)]">
                                {chosenQty}
                              </span>
                              <button
                                type="button"
                                onClick={() => adjustTransferQty(idx, item.qty, 1)}
                                disabled={chosenQty >= item.qty}
                                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] cursor-pointer disabled:opacity-35"
                                aria-label="Sumar cantidad a transferir"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {err && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-xs text-[var(--status-danger)]"
            >
              {err}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[var(--border-subtle)] flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="bizu-btn-secondary min-h-[44px] px-4 text-xs font-semibold rounded-xl cursor-pointer"
          >
            Cancelar
          </button>
          {mode === 'merge' ? (
            <button
              type="button"
              disabled={busy || selectedMergeIds.length === 0}
              onClick={() => void handleSubmitMerge()}
              className="bizu-btn-primary min-h-[44px] px-5 text-xs font-bold rounded-xl inline-flex items-center gap-2 cursor-pointer disabled:opacity-45"
            >
              <Users className="w-4 h-4" />
              <span>
                {busy
                  ? 'Juntando mesas...'
                  : `Juntar ${selectedMergeIds.length} mesa(s)`}
              </span>
            </button>
          ) : (
            <button
              type="button"
              disabled={
                busy ||
                !targetTableId ||
                (transferSubMode === 'items' && selectedTransferCount <= 0)
              }
              onClick={() => void handleSubmitTransfer()}
              className="bizu-btn-primary min-h-[44px] px-5 text-xs font-bold rounded-xl inline-flex items-center gap-2 cursor-pointer disabled:opacity-45"
            >
              <ArrowRightLeft className="w-4 h-4" />
              <span>
                {busy
                  ? 'Transfiriendo...'
                  : transferSubMode === 'full'
                    ? 'Mover cuenta a mesa'
                    : `Transferir ${selectedTransferCount} producto(s)`}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
