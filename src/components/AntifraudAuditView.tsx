import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Filter,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  AUDIT_ACTION_LABELS,
  OPERATOR_ROLE_LABELS,
  type AuditActionType,
  type AuditLogRecord,
} from '../types/bizu';
import { formatCurrency, formatDateShortEs, roundMoney } from '../utils/calculations';

interface AntifraudAuditViewProps {
  auditLogs: AuditLogRecord[];
  branchName: string;
  totalAccountAuditCount?: number;
  canResetAuditLogs?: boolean;
  onResetAuditLogs?: (
    scope: 'branch' | 'all',
  ) => Promise<{ deletedCount: number; cancelled?: boolean }>;
}

const HIGH_RISK_ACTIONS: Set<AuditActionType> = new Set([
  'cancelar_producto_comandado',
  'cancelar_venta_cerrada',
  'reapertura_cuenta',
  'reapertura_jornada',
  'descuento_pos',
  'cambiar_precio',
  'eliminar_pago',
  'abrir_cajon_sin_venta',
  'eliminacion',
  'devolucion_parcial',
]);

interface AnomalyAlert {
  id: string;
  severity: 'alta' | 'media';
  title: string;
  description: string;
  actor: string;
  count: number;
  amount: number;
}

function escapeCsv(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function AntifraudAuditView({
  auditLogs,
  branchName,
  totalAccountAuditCount,
  canResetAuditLogs = false,
  onResetAuditLogs,
}: AntifraudAuditViewProps) {
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<'all' | 'high_risk' | AuditActionType>('all');
  const [actorFilter, setActorFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showResetPanel, setShowResetPanel] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetFeedback, setResetFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );

  const effectiveTotalAccountCount = totalAccountAuditCount ?? auditLogs.length;

  async function handleExecuteReset(scope: 'branch' | 'all') {
    if (!canResetAuditLogs || !onResetAuditLogs || resetBusy) return;
    setResetBusy(true);
    setResetFeedback(null);
    try {
      const res = await onResetAuditLogs(scope);
      if (res.cancelled) return;
      setShowResetPanel(false);
      setSearch('');
      setActionFilter('all');
      setActorFilter('all');
      setDateFrom('');
      setDateTo('');
      setResetFeedback({
        type: 'ok',
        text:
          res.deletedCount > 0
            ? scope === 'all'
              ? `Base de datos de auditoría reiniciada: ${res.deletedCount} registro(s) eliminados.`
              : `Lista de auditoría de ${branchName} reiniciada: ${res.deletedCount} registro(s) eliminados.`
            : 'No había registros de auditoría por eliminar en el alcance elegido.',
      });
    } catch (err) {
      setResetFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo reiniciar la base de datos de auditoría.',
      });
    } finally {
      setResetBusy(false);
    }
  }

  const actors = useMemo(() => {
    const set = new Set<string>();
    for (const log of auditLogs) {
      if (log.actorName) set.add(log.actorName);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [auditLogs]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (actionFilter === 'high_risk' && !HIGH_RISK_ACTIONS.has(log.action)) return false;
      if (actionFilter !== 'all' && actionFilter !== 'high_risk' && log.action !== actionFilter) {
        return false;
      }
      if (actorFilter !== 'all' && log.actorName !== actorFilter) return false;
      if (dateFrom && log.date < dateFrom) return false;
      if (dateTo && log.date > dateTo) return false;
      if (q) {
        const hay = [
          log.actorName,
          log.authorizedBy,
          log.detail,
          log.reason ?? '',
          log.referenceFolio ?? '',
          AUDIT_ACTION_LABELS[log.action] ?? log.action,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [auditLogs, search, actionFilter, actorFilter, dateFrom, dateTo]);

  // Automatic unusual pattern detection (Antifraud alerts)
  const anomalies = useMemo<AnomalyAlert[]>(() => {
    const alerts: AnomalyAlert[] = [];
    const byActorDate = new Map<
      string,
      {
        actor: string;
        date: string;
        cancellations: number;
        cancelAmount: number;
        drawerOpens: number;
        discounts: number;
        discountAmount: number;
        reopens: number;
      }
    >();

    for (const log of filteredLogs) {
      const key = `${log.actorName}__${log.date}`;
      const entry = byActorDate.get(key) ?? {
        actor: log.actorName,
        date: log.date,
        cancellations: 0,
        cancelAmount: 0,
        drawerOpens: 0,
        discounts: 0,
        discountAmount: 0,
        reopens: 0,
      };

      if (
        log.action === 'cancelar_producto_comandado' ||
        log.action === 'cancelar_venta_cerrada' ||
        log.action === 'eliminacion' ||
        log.action === 'eliminar_pago'
      ) {
        entry.cancellations += 1;
        entry.cancelAmount = roundMoney(entry.cancelAmount + (log.amount || 0));
      } else if (log.action === 'abrir_cajon_sin_venta') {
        entry.drawerOpens += 1;
      } else if (log.action === 'descuento_pos' || log.action === 'cambiar_precio') {
        entry.discounts += 1;
        entry.discountAmount = roundMoney(entry.discountAmount + (log.amount || 0));
      } else if (log.action === 'reapertura_cuenta' || log.action === 'reapertura_jornada') {
        entry.reopens += 1;
      }
      byActorDate.set(key, entry);
    }

    byActorDate.forEach((stats, key) => {
      if (stats.cancellations >= 3 || stats.cancelAmount >= 500) {
        alerts.push({
          id: `cancel_${key}`,
          severity: 'alta',
          title: `Cancelaciones inusuales (${stats.actor})`,
          description: `${stats.cancellations} cancelaciones/eliminaciones el ${formatDateShortEs(stats.date)} por ${formatCurrency(stats.cancelAmount)}.`,
          actor: stats.actor,
          count: stats.cancellations,
          amount: stats.cancelAmount,
        });
      }
      if (stats.drawerOpens >= 3) {
        alerts.push({
          id: `drawer_${key}`,
          severity: 'alta',
          title: `Aperturas de cajón sin venta (${stats.actor})`,
          description: `${stats.drawerOpens} aperturas manuales del cajón sin venta registrada el ${formatDateShortEs(stats.date)}.`,
          actor: stats.actor,
          count: stats.drawerOpens,
          amount: 0,
        });
      }
      if (stats.discounts >= 4 || stats.discountAmount >= 400) {
        alerts.push({
          id: `disc_${key}`,
          severity: 'media',
          title: `Descuentos o cambios de precio frecuentes (${stats.actor})`,
          description: `${stats.discounts} ajustes de descuento/precio el ${formatDateShortEs(stats.date)} sumando ${formatCurrency(stats.discountAmount)}.`,
          actor: stats.actor,
          count: stats.discounts,
          amount: stats.discountAmount,
        });
      }
      if (stats.reopens >= 2) {
        alerts.push({
          id: `reopen_${key}`,
          severity: 'media',
          title: `Reaperturas reiteradas (${stats.actor})`,
          description: `${stats.reopens} reaperturas de cuenta o jornada el ${formatDateShortEs(stats.date)}.`,
          actor: stats.actor,
          count: stats.reopens,
          amount: 0,
        });
      }
    });

    return alerts.sort((a, b) => (a.severity === b.severity ? b.count - a.count : a.severity === 'alta' ? -1 : 1));
  }, [filteredLogs]);

  const kpis = useMemo(() => {
    let sensitiveCount = 0;
    let totalAmount = 0;
    let cancellations = 0;
    let drawerOpens = 0;
    for (const log of filteredLogs) {
      if (HIGH_RISK_ACTIONS.has(log.action)) {
        sensitiveCount += 1;
        totalAmount = roundMoney(totalAmount + (log.amount || 0));
      }
      if (
        log.action === 'cancelar_producto_comandado' ||
        log.action === 'cancelar_venta_cerrada' ||
        log.action === 'eliminacion' ||
        log.action === 'eliminar_pago'
      ) {
        cancellations += 1;
      }
      if (log.action === 'abrir_cajon_sin_venta') {
        drawerOpens += 1;
      }
    }
    return { sensitiveCount, totalAmount, cancellations, drawerOpens };
  }, [filteredLogs]);

  function handleExportCsv() {
    const header = [
      'Fecha',
      'Hora',
      'Accion',
      'Solicitado Por',
      'Rol Solicitante',
      'Autorizado Por',
      'Rol Autorizador',
      'Motivo Obligatorio',
      'Folio',
      'Monto Afectado',
      'Detalle',
    ];
    const rows = filteredLogs.map((l) => [
      l.date,
      l.time,
      AUDIT_ACTION_LABELS[l.action] ?? l.action,
      l.actorName,
      OPERATOR_ROLE_LABELS[l.actorRole] ?? l.actorRole,
      l.authorizedBy || 'Directo',
      l.authorizerRole ? OPERATOR_ROLE_LABELS[l.authorizerRole] : '',
      l.reason || '',
      l.referenceFolio || '',
      l.amount.toFixed(2),
      l.detail,
    ]);
    const csv = [header, ...rows].map((r) => r.map(escapeCsv).join(',')).join('\r\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `POSData-Auditoria-Antifraude-${branchName.replace(/[^a-zA-Z0-9]/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
            Auditoría y Control Antifraude · {branchName}
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Bitácora protegida de cancelaciones, descuentos manuales, cambios de precio, reaperturas y aperturas de cajón sin venta.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredLogs.length === 0}
            className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl cursor-pointer disabled:opacity-45 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar CSV ({filteredLogs.length})
          </button>
          {canResetAuditLogs && onResetAuditLogs && (
            <button
              type="button"
              onClick={() => {
                setResetFeedback(null);
                setShowResetPanel((prev) => !prev);
              }}
              disabled={resetBusy || (auditLogs.length === 0 && effectiveTotalAccountCount === 0)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)] hover:brightness-95 cursor-pointer disabled:opacity-45 whitespace-nowrap"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${resetBusy ? 'animate-spin' : ''}`} />
              Reiniciar auditoría
            </button>
          )}
        </div>
      </div>

      {showResetPanel && canResetAuditLogs && onResetAuditLogs && (
        <div className="bizu-card rounded-2xl p-4 border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]/40 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1">
              <h3 className="text-xs sm:text-sm font-bold text-[var(--status-danger)] flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Reiniciar lista y base de datos de Auditoría (Solo Dueño / Administrador)</span>
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Esta acción borra permanentemente los registros seleccionados en Firestore y pedirá confirmación con PIN de Dueño/Administrador. Te recomendamos exportar CSV antes si deseas conservar respaldo.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowResetPanel(false)}
              disabled={resetBusy}
              className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer disabled:opacity-50"
              aria-label="Cerrar panel de reinicio de auditoría"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={resetBusy || auditLogs.length === 0}
              onClick={() => void handleExecuteReset('branch')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] text-[var(--status-warn)] hover:brightness-95 cursor-pointer disabled:opacity-45"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {resetBusy
                ? 'Reiniciando...'
                : `Reiniciar lista de ${branchName} (${auditLogs.length})`}
            </button>
            <button
              type="button"
              disabled={resetBusy || effectiveTotalAccountCount === 0}
              onClick={() => void handleExecuteReset('all')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl bg-[var(--status-danger)] text-white hover:opacity-95 cursor-pointer disabled:opacity-45"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {resetBusy
                ? 'Eliminando...'
                : `Reiniciar toda la base de datos de auditoría (${effectiveTotalAccountCount})`}
            </button>
            <button
              type="button"
              disabled={resetBusy}
              onClick={() => setShowResetPanel(false)}
              className="bizu-btn-secondary px-3 py-2 text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-50"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {resetFeedback && (
        <div
          role={resetFeedback.type === 'err' ? 'alert' : 'status'}
          className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            resetFeedback.type === 'ok'
              ? 'bg-[var(--status-ok-bg)] border-[var(--status-ok-border)] text-[var(--status-ok)]'
              : 'bg-[var(--status-danger-bg)] border-[var(--status-danger-border)] text-[var(--status-danger)]'
          }`}
        >
          <span>{resetFeedback.text}</span>
          <button
            type="button"
            onClick={() => setResetFeedback(null)}
            className="p-0.5 rounded hover:opacity-80 cursor-pointer"
            aria-label="Cerrar aviso"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bizu-card rounded-xl p-4 space-y-1">
          <div className="text-[11px] text-[var(--text-muted)]">Acciones Sensibles</div>
          <div className="font-mono-num text-2xl font-bold text-[var(--text-primary)]">
            {kpis.sensitiveCount}
          </div>
          <div className="text-[11px] text-[var(--text-muted)]">
            de {filteredLogs.length} eventos filtrados
          </div>
        </div>

        <div className="bizu-card rounded-xl p-4 space-y-1">
          <div className="text-[11px] text-[var(--text-muted)]">Monto Afectado</div>
          <div className="font-mono-num text-2xl font-bold text-[var(--status-warn)]">
            {formatCurrency(kpis.totalAmount)}
          </div>
          <div className="text-[11px] text-[var(--text-muted)]">
            Cancelaciones, descuentos y ajustes
          </div>
        </div>

        <div className="bizu-card rounded-xl p-4 space-y-1">
          <div className="text-[11px] text-[var(--text-muted)]">Cancelaciones / Borrados</div>
          <div className="font-mono-num text-2xl font-bold text-[var(--status-danger)]">
            {kpis.cancellations}
          </div>
          <div className="text-[11px] text-[var(--text-muted)]">
            Productos, ventas y pagos anulados
          </div>
        </div>

        <div className="bizu-card rounded-xl p-4 space-y-1">
          <div className="text-[11px] text-[var(--text-muted)]">Cajón sin Venta</div>
          <div className="font-mono-num text-2xl font-bold text-[var(--accent-primary)]">
            {kpis.drawerOpens}
          </div>
          <div className="text-[11px] text-[var(--text-muted)]">
            Pulsos RJ11 manuales registrados
          </div>
        </div>
      </div>

      {/* Unusual Pattern Alerts */}
      {anomalies.length > 0 ? (
        <section className="bizu-card rounded-2xl p-4 space-y-2.5 border border-[var(--status-danger-border)]">
          <div className="flex items-center gap-2 text-xs font-bold text-[var(--status-danger)]">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              Alertas de patrones inusuales detectadas ({anomalies.length})
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {anomalies.map((alert) => (
              <div
                key={alert.id}
                className="p-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-1 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[var(--text-primary)]">{alert.title}</span>
                  <span
                    className={`text-[10px] font-bold uppercase ${
                      alert.severity === 'alta'
                        ? 'text-[var(--status-danger)]'
                        : 'text-[var(--status-warn)]'
                    }`}
                  >
                    Prioridad {alert.severity}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)]">{alert.description}</p>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <div className="p-3.5 rounded-xl bg-[var(--status-ok-bg)] border border-[var(--status-ok-border)] flex items-center gap-2.5 text-xs text-[var(--status-ok)]">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>
            Sin patrones inusuales detectados en el periodo seleccionado. Todas las operaciones sensibles permanecen auditadas.
          </span>
        </div>
      )}

      {/* Filters */}
      <div className="bizu-card rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-center">
        <div className="relative lg:col-span-2">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar motivo, gerente, operador o folio..."
            className="bizu-input w-full pl-8 pr-3 py-2 text-xs rounded-xl"
          />
        </div>

        <div className="relative">
          <Filter className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value as typeof actionFilter)}
            className="bizu-input w-full pl-8 pr-2.5 py-2 text-xs rounded-xl"
          >
            <option value="all">Todas las acciones</option>
            <option value="high_risk">Solo acciones antifraude</option>
            {(Object.keys(AUDIT_ACTION_LABELS) as AuditActionType[]).map((key) => (
              <option key={key} value={key}>
                {AUDIT_ACTION_LABELS[key]}
              </option>
            ))}
          </select>
        </div>

        <select
          value={actorFilter}
          onChange={(e) => setActorFilter(e.target.value)}
          className="bizu-input w-full px-3 py-2 text-xs rounded-xl"
        >
          <option value="all">Todos los operadores</option>
          {actors.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1.5">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label="Desde fecha"
            className="bizu-input w-full px-2 py-2 text-[11px] rounded-xl"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label="Hasta fecha"
            className="bizu-input w-full px-2 py-2 text-[11px] rounded-xl"
          />
        </div>
      </div>

      {/* High-Density Audit Table */}
      <div className="bizu-card rounded-2xl overflow-hidden">
        {filteredLogs.length === 0 ? (
          <div className="p-10 text-center space-y-2 text-xs text-[var(--text-muted)]">
            <AlertTriangle className="w-6 h-6 mx-auto opacity-50" />
            <p className="font-semibold text-[var(--text-primary)]">
              No hay registros de auditoría que coincidan con el filtro.
            </p>
            <p>
              Cada cancelación, descuento manual, cambio de precio, reapertura o apertura de cajón quedará registrada aquí de forma permanente.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[11px] text-[var(--text-muted)]">
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Fecha / Hora</th>
                  <th className="py-2.5 px-3 font-semibold">Acción</th>
                  <th className="py-2.5 px-3 font-semibold">Solicitó</th>
                  <th className="py-2.5 px-3 font-semibold">Autorizó (PIN)</th>
                  <th className="py-2.5 px-3 font-semibold">Motivo y Detalle</th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Monto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filteredLogs.map((log) => {
                  const isHighRisk = HIGH_RISK_ACTIONS.has(log.action);
                  return (
                    <tr key={log.id} className="hover:bg-[var(--bg-hover)]/50 align-top">
                      <td className="py-2.5 px-3 font-mono-num whitespace-nowrap text-[var(--text-secondary)]">
                        <div>{formatDateShortEs(log.date)}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">{log.time}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div
                          className={`font-semibold ${
                            isHighRisk ? 'text-[var(--status-danger)]' : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {AUDIT_ACTION_LABELS[log.action] ?? log.action}
                        </div>
                        {log.referenceFolio && (
                          <div className="font-mono-num text-[11px] text-[var(--text-muted)]">
                            {log.referenceFolio}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-medium text-[var(--text-primary)]">{log.actorName}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {OPERATOR_ROLE_LABELS[log.actorRole] ?? log.actorRole}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-semibold text-[var(--status-ok)]">
                          {log.authorizedBy || 'Directo'}
                        </div>
                        {log.authorizerRole && (
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {OPERATOR_ROLE_LABELS[log.authorizerRole]}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 max-w-md">
                        {log.reason && (
                          <div className="font-semibold text-[var(--text-primary)] mb-0.5">
                            Motivo: {log.reason}
                          </div>
                        )}
                        <div className="text-[11px] text-[var(--text-secondary)] break-words">
                          {log.detail}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-bold whitespace-nowrap text-[var(--text-primary)]">
                        {log.amount > 0 ? formatCurrency(log.amount) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
