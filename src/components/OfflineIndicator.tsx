import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudOff,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import {
  removeOfflineOp,
  retryOfflineOp,
  subscribeOfflineQueue,
  type OfflineOpKind,
  type OfflineQueuedOp,
} from '../services/offlineSyncQueue';
import { formatCurrency } from '../utils/calculations';

interface OfflineIndicatorProps {
  syncing?: boolean;
  lastSyncedCount?: number;
  onSyncNow?: () => Promise<void> | void;
}

const OP_KIND_LABEL: Record<OfflineOpKind, string> = {
  pos_sale: 'Cobro POS',
  order: 'Entrada / Comanda',
  split_orders: 'Entrada Dividida',
  expense: 'Compra / Gasto',
  cash_movement: 'Movimiento de Caja',
};

export function OfflineIndicator({
  syncing = false,
  lastSyncedCount = 0,
  onSyncNow,
}: OfflineIndicatorProps) {
  const isOnline = useOnlineStatus();
  const [ops, setOps] = useState<OfflineQueuedOp[]>([]);
  const [panelOpen, setPanelOpen] = useState(false);

  useEffect(() => {
    return subscribeOfflineQueue(setOps);
  }, []);

  const pendingCount = ops.filter((o) => o.status === 'pending' || o.status === 'syncing').length;
  const conflictCount = ops.filter((o) => o.status === 'conflict').length;
  const hasItems = ops.length > 0;

  // Keep UI completely clean when online with zero queued operations and no active sync toast
  if (isOnline && !hasItems && !syncing && lastSyncedCount <= 0) {
    return null;
  }

  return (
    <div className="no-print relative z-20 w-full">
      {/* Compact high-contrast status bar */}
      <div
        role="status"
        className={`w-full px-3 sm:px-6 py-2 border-b text-xs flex flex-wrap items-center justify-between gap-2 ${
          conflictCount > 0
            ? 'bg-[var(--status-danger-bg)] border-[var(--status-danger-border)] text-[var(--status-danger)]'
            : !isOnline
              ? 'bg-[var(--status-warn-bg)] border-[var(--status-warn-border)] text-[var(--status-warn)]'
              : hasItems || syncing
                ? 'bg-[var(--accent-secondary-soft)] border-[var(--accent-secondary-border)] text-[var(--accent-secondary)]'
                : 'bg-[var(--status-ok-bg)] border-[var(--status-ok-border)] text-[var(--status-ok)]'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 font-semibold">
          {conflictCount > 0 ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : !isOnline ? (
            <CloudOff className="w-4 h-4 shrink-0" />
          ) : syncing ? (
            <RefreshCw className="w-4 h-4 shrink-0 animate-spin" />
          ) : hasItems ? (
            <RefreshCw className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          )}

          <span className="truncate">
            {conflictCount > 0
              ? `${conflictCount} conflicto(s) de sincronización offline — revisa la cola local`
              : !isOnline
                ? pendingCount > 0
                  ? `Modo sin conexión · ${pendingCount} operación(es) guardadas en cola local con folio único`
                  : 'Modo sin conexión · Las ventas y movimientos se guardan localmente y se sincronizarán al volver internet'
                : syncing
                  ? `Sincronizando ${pendingCount || ops.length} operación(es) en cola...`
                  : hasItems
                    ? `${pendingCount} operación(es) locales listas para sincronizar con la nube`
                    : `Conexión restaurada · ${lastSyncedCount} operación(es) sincronizadas sin duplicados`}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isOnline && pendingCount > 0 && onSyncNow && (
            <button
              type="button"
              disabled={syncing}
              onClick={() => void onSyncNow()}
              className="px-2.5 py-1 rounded-lg bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
              Sincronizar ahora
            </button>
          )}

          {hasItems && (
            <button
              type="button"
              onClick={() => setPanelOpen((v) => !v)}
              className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)]/90 border border-current/25 font-semibold text-[11px] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <span>Ver cola ({ops.length})</span>
              {panelOpen ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Expandable IndexedDB Queue & Conflict Resolution Drawer */}
      {panelOpen && hasItems && (
        <div className="w-full bg-[var(--bg-surface)] border-b border-[var(--border-strong)] shadow-xl px-3 sm:px-6 py-3.5">
          <div className="max-w-5xl mx-auto space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                  Cola Local Offline (IndexedDB) y Resolución de Conflictos
                </h3>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Cada operación conserva su folio único sin colisión por sucursal y caja.
                </p>
              </div>
              {isOnline && onSyncNow && pendingCount > 0 && (
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void onSyncNow()}
                  className="bizu-btn-primary px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  Reintentar pendientes
                </button>
              )}
            </div>

            <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] max-h-[260px] overflow-y-auto">
              {ops.map((op) => {
                const isConflict = op.status === 'conflict';
                return (
                  <div
                    key={op.id}
                    className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-num font-bold text-[var(--accent-primary)]">
                          {op.folio}
                        </span>
                        <span className="font-semibold text-[var(--text-primary)]">
                          {OP_KIND_LABEL[op.kind]}
                        </span>
                        <span
                          className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                            isConflict
                              ? 'bg-[var(--status-danger-bg)] text-[var(--status-danger)]'
                              : op.status === 'syncing'
                                ? 'bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)]'
                                : 'bg-[var(--status-warn-bg)] text-[var(--status-warn)]'
                          }`}
                        >
                          {isConflict
                            ? 'Conflicto'
                            : op.status === 'syncing'
                              ? 'Sincronizando'
                              : 'Pendiente'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--text-secondary)] truncate">
                        {op.label} ·{' '}
                        <span className="font-mono-num font-bold text-[var(--text-primary)]">
                          {formatCurrency(op.amount)}
                        </span>{' '}
                        · Intentos: {op.attempts}
                      </p>
                      {op.lastError && (
                        <p className="text-[11px] text-[var(--status-danger)] leading-snug">
                          {op.lastError}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isConflict && (
                        <button
                          type="button"
                          onClick={async () => {
                            await retryOfflineOp(op.id);
                            if (isOnline && onSyncNow) void onSyncNow();
                          }}
                          className="bizu-btn-secondary px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3 text-[var(--accent-secondary)]" />
                          Reintentar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void removeOfflineOp(op.id)}
                        title="Descartar operación de la cola local"
                        className="px-2.5 py-1.5 rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        Descartar
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
