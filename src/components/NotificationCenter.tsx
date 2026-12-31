import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Bell,
  CheckCheck,
  ClipboardList,
  Info,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import type { AppNotification, AppNotificationKind } from '../types/bizu';
import { formatCurrency } from '../utils/calculations';

interface ToastStackProps {
  toasts: AppNotification[];
  onDismissToast: (id: string) => void;
}

function getKindVisual(kind: AppNotificationKind): {
  icon: typeof Bell;
  accent: string;
  bg: string;
  border: string;
} {
  switch (kind) {
    case 'entrada':
      return {
        icon: ArrowUpCircle,
        accent: 'var(--status-ok)',
        bg: 'var(--status-ok-bg)',
        border: 'var(--status-ok-border)',
      };
    case 'salida':
      return {
        icon: ArrowDownCircle,
        accent: 'var(--status-danger)',
        bg: 'var(--status-danger-bg)',
        border: 'var(--status-danger-border)',
      };
    case 'pos':
      return {
        icon: ShoppingBag,
        accent: 'var(--accent-primary)',
        bg: 'var(--accent-primary-soft)',
        border: 'var(--accent-primary)',
      };
    case 'cuenta':
      return {
        icon: ClipboardList,
        accent: 'var(--accent-secondary)',
        bg: 'var(--accent-secondary-soft)',
        border: 'var(--accent-secondary)',
      };
    case 'alerta':
      return {
        icon: AlertTriangle,
        accent: 'var(--status-warn)',
        bg: 'var(--status-warn-bg)',
        border: 'var(--status-warn-border)',
      };
    default:
      return {
        icon: Info,
        accent: 'var(--text-secondary)',
        bg: 'var(--bg-subtle)',
        border: 'var(--border-subtle)',
      };
  }
}

export function NotificationToastStack({ toasts, onDismissToast }: ToastStackProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="no-print fixed top-[68px] sm:top-[76px] right-3 lg:top-auto lg:bottom-4 lg:right-5 z-50 flex flex-col gap-2 w-[calc(100vw-1.5rem)] max-w-sm pointer-events-none"
    >
      {toasts.map((item) => {
        const vis = getKindVisual(item.kind);
        const Icon = vis.icon;
        return (
          <div
            key={item.id}
            role="status"
            className="pointer-events-auto rounded-xl border p-3 shadow-2xl backdrop-blur-md flex items-start gap-2.5 animate-in fade-in slide-in-from-bottom-2 duration-200"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: vis.border,
              boxShadow: '0 10px 28px rgba(0,0,0,0.35)',
            }}
          >
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border"
              style={{
                backgroundColor: vis.bg,
                borderColor: vis.border,
                color: vis.accent,
              }}
            >
              <Icon className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                  {item.title}
                </p>
                {typeof item.amount === 'number' && (
                  <span
                    className="font-mono-num text-xs font-bold shrink-0"
                    style={{ color: vis.accent }}
                  >
                    {formatCurrency(item.amount)}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 line-clamp-2">
                {item.message}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onDismissToast(item.id)}
              aria-label="Cerrar notificación"
              className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

interface DrawerProps {
  open: boolean;
  notifications: AppNotification[];
  onClose: () => void;
  onMarkAllRead: () => void;
  onClearAll: () => void;
}

export function NotificationCenterDrawer({
  open,
  notifications,
  onClose,
  onMarkAllRead,
  onClearAll,
}: DrawerProps) {
  if (!open) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <aside
        className="w-full max-w-md h-full border-l border-[var(--border-subtle)] flex flex-col shadow-2xl"
        style={{ backgroundColor: 'var(--bg-surface)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Bell className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold text-[var(--text-primary)] truncate">
                Notificaciones del Turno
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                Entradas, salidas, cobros POS, cuentas y alertas
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel de notificaciones"
            className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-2 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 bg-[var(--bg-subtle)]">
          <span className="text-[11px] font-mono-num text-[var(--text-muted)]">
            {notifications.length} evento(s) recientes
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onMarkAllRead}
              disabled={notifications.every((n) => n.read)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent-secondary)] hover:underline disabled:opacity-40 cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Leídas
            </button>
            <button
              type="button"
              onClick={onClearAll}
              disabled={notifications.length === 0}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--status-danger)] hover:underline disabled:opacity-40 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Limpiar
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {notifications.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Bell className="w-8 h-8 text-[var(--text-muted)] mx-auto opacity-40" />
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                Aún no hay notificaciones en esta sesión.
              </p>
              <p className="text-[11px] text-[var(--text-muted)] max-w-xs mx-auto">
                Cada entrada, salida, cobro POS, apertura/reapertura de cuenta o alerta de stock aparecerá aquí en tiempo real.
              </p>
            </div>
          ) : (
            notifications.map((item) => {
              const vis = getKindVisual(item.kind);
              const Icon = vis.icon;
              return (
                <div
                  key={item.id}
                  className={`p-3 rounded-xl border transition-colors ${
                    item.read ? 'opacity-80' : ''
                  }`}
                  style={{
                    backgroundColor: item.read ? 'var(--bg-subtle)' : 'var(--bg-elevated)',
                    borderColor: item.read ? 'var(--border-subtle)' : vis.border,
                  }}
                >
                  <div className="flex items-start gap-2.5">
                    <div
                      className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border"
                      style={{
                        backgroundColor: vis.bg,
                        borderColor: vis.border,
                        color: vis.accent,
                      }}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[var(--text-primary)] truncate">
                          {item.title}
                        </span>
                        <span className="font-mono-num text-[10px] text-[var(--text-muted)] shrink-0">
                          {item.timestamp}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 break-words">
                        {item.message}
                      </p>
                      {typeof item.amount === 'number' && (
                        <p
                          className="font-mono-num text-xs font-bold mt-1"
                          style={{ color: vis.accent }}
                        >
                          {formatCurrency(item.amount)}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
