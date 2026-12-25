import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Flame,
  Maximize2,
  Minimize2,
  Printer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  PREP_STATUS_LABELS,
  SERVICE_COURSE_LABELS,
  SERVICE_COURSE_ORDER,
  parsePrepTicketItems,
  type Branch,
  type PrepItemStatus,
  type PrepTicketItemSnapshot,
  type PrepTicketRecord,
  type PrepTicketStatus,
  type ServiceCourse,
} from '../types/bizu';
import { playActionChime, type AppPreferences } from '../utils/appPreferences';
import { getCurrentHHMM } from '../utils/calculations';

interface KitchenDisplayViewProps {
  activeBranch: Branch;
  prepTickets: PrepTicketRecord[];
  preferences: AppPreferences;
  onUpdateTicketStatus: (
    ticket: PrepTicketRecord,
    status: PrepTicketStatus,
    completedTime?: string,
  ) => Promise<void>;
  onUpdateTicketItemsAndStatus: (
    ticket: PrepTicketRecord,
    items: PrepTicketItemSnapshot[],
    status: PrepTicketStatus,
    completedTime?: string,
  ) => Promise<void>;
  onPrintPrepTicket?: (ticket: PrepTicketRecord) => void;
  onGoToRecipes?: () => void;
}

function getTicketStartMs(ticket: PrepTicketRecord, nowMs: number): number {
  if (ticket.createdAt && typeof ticket.createdAt.toMillis === 'function') {
    return ticket.createdAt.toMillis();
  }
  if (/^\d{2}:\d{2}$/.test(ticket.createdTime)) {
    const [h, m] = ticket.createdTime.split(':').map(Number);
    const d = new Date(nowMs);
    d.setHours(h, m, 0, 0);
    return d.getTime();
  }
  return nowMs;
}

function formatWaitClock(elapsedSec: number): string {
  const safe = Math.max(0, Math.floor(elapsedSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getTrafficLight(elapsedMinutes: number): {
  level: 'green' | 'amber' | 'red';
  label: string;
  headerBg: string;
  borderClass: string;
  textClass: string;
} {
  if (elapsedMinutes >= 15) {
    return {
      level: 'red',
      label: 'Retrasado (>15m)',
      headerBg: 'bg-[var(--status-danger-bg)]',
      borderClass: 'border-[var(--status-danger)]',
      textClass: 'text-[var(--status-danger)]',
    };
  }
  if (elapsedMinutes >= 10) {
    return {
      level: 'amber',
      label: 'Atención (10–15m)',
      headerBg: 'bg-[var(--status-warn-bg)]',
      borderClass: 'border-[var(--status-warn)]',
      textClass: 'text-[var(--status-warn)]',
    };
  }
  return {
    level: 'green',
    label: 'En tiempo (<10m)',
    headerBg: 'bg-[var(--status-ok-bg)]',
    borderClass: 'border-[var(--status-ok-border)]',
    textClass: 'text-[var(--status-ok)]',
  };
}

export function KitchenDisplayView({
  activeBranch,
  prepTickets,
  preferences,
  onUpdateTicketStatus,
  onUpdateTicketItemsAndStatus,
  onPrintPrepTicket,
  onGoToRecipes,
}: KitchenDisplayViewProps) {
  const [stationFilter, setStationFilter] = useState<string>('Todo');
  const [courseFilter, setCourseFilter] = useState<'all' | ServiceCourse>('all');
  const [showReadyColumn, setShowReadyColumn] = useState<boolean>(true);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(preferences.soundEnabled);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [busyTicketId, setBusyTicketId] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const knownTicketIdsRef = useRef<Set<string>>(new Set(prepTickets.map((t) => t.id)));
  const hasHydratedRef = useRef<boolean>(prepTickets.length > 0);
  const bannerTimerRef = useRef<number | null>(null);

  // Live 1-second timer for accurate KDS traffic lights & wait chronometer
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
    };
  }, []);

  // Optional audio chime when a new incoming ticket arrives from POS/Salon
  useEffect(() => {
    const currentKnown = knownTicketIdsRef.current;
    if (!hasHydratedRef.current) {
      if (prepTickets.length > 0) {
        prepTickets.forEach((t) => currentKnown.add(t.id));
        hasHydratedRef.current = true;
      }
      return;
    }

    let hasNewPending = false;
    prepTickets.forEach((t) => {
      if (!currentKnown.has(t.id)) {
        currentKnown.add(t.id);
        if (t.status === 'pendiente') {
          hasNewPending = true;
        }
      }
    });
    if (hasNewPending) {
      if (soundEnabled) {
        playActionChime('alerta');
      }
      setBannerMsg('Nueva comanda recibida en Monitor KDS.');
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
      bannerTimerRef.current = window.setTimeout(() => {
        setBannerMsg(null);
        bannerTimerRef.current = null;
      }, 4000);
    }
  }, [prepTickets, soundEnabled]);

  const stations = useMemo<string[]>(() => {
    const set = new Set<string>(['Todo', 'Cocina', 'Barra', 'Repostería', 'Empaque']);
    prepTickets.forEach((t) => {
      if (t.station && t.station.trim()) set.add(t.station.trim());
    });
    return Array.from(set);
  }, [prepTickets]);

  // Active KDS tickets sorted strictly oldest-first (arrival order)
  const visibleTickets = useMemo(() => {
    return prepTickets
      .filter((t) => {
        if (t.status === 'entregado') return false;
        if (!showReadyColumn && t.status === 'listo') return false;
        if (stationFilter !== 'Todo' && t.station.toLowerCase() !== stationFilter.toLowerCase()) {
          return false;
        }
        if (courseFilter !== 'all') {
          const items = parsePrepTicketItems(t.itemsJson);
          const hasCourse = items.some((it) => it.course === courseFilter);
          if (!hasCourse) return false;
        }
        return true;
      })
      .sort((a, b) => getTicketStartMs(a, nowMs) - getTicketStartMs(b, nowMs));
  }, [prepTickets, showReadyColumn, stationFilter, courseFilter, nowMs]);

  const kdsStats = useMemo(() => {
    const active = prepTickets.filter((t) => t.status === 'pendiente' || t.status === 'preparando');
    const ready = prepTickets.filter((t) => t.status === 'listo');
    const delayed = active.filter((t) => {
      const mins = (nowMs - getTicketStartMs(t, nowMs)) / 60000;
      return mins >= 15;
    });
    return { activeCount: active.length, readyCount: ready.length, delayedCount: delayed.length };
  }, [prepTickets, nowMs]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current) {
        await containerRef.current.requestFullscreen();
        setIsFullscreen(true);
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // Ignore fullscreen denial on restricted iframes
    }
  };

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleToggleItemStatus = async (ticket: PrepTicketRecord, itemIndex: number) => {
    if (busyTicketId === ticket.id) return;
    const items = parsePrepTicketItems(ticket.itemsJson);
    const current = items[itemIndex];
    if (!current) return;

    const currentStatus: PrepItemStatus = current.itemStatus ?? 'pendiente';
    const nextItemStatus: PrepItemStatus =
      currentStatus === 'pendiente'
        ? 'preparando'
        : currentStatus === 'preparando'
          ? 'listo'
          : 'pendiente';

    const updatedItems: PrepTicketItemSnapshot[] = items.map((it, idx) =>
      idx === itemIndex ? { ...it, itemStatus: nextItemStatus } : it,
    );

    const allReady = updatedItems.length > 0 && updatedItems.every((it) => it.itemStatus === 'listo');
    const anyActive = updatedItems.some(
      (it) => it.itemStatus === 'preparando' || it.itemStatus === 'listo',
    );
    const nextTicketStatus: PrepTicketStatus = allReady
      ? 'listo'
      : anyActive
        ? 'preparando'
        : 'pendiente';

    setBusyTicketId(ticket.id);
    try {
      await onUpdateTicketItemsAndStatus(
        ticket,
        updatedItems,
        nextTicketStatus,
        nextTicketStatus === 'listo' ? getCurrentHHMM() : '',
      );
      if (nextTicketStatus === 'listo' && soundEnabled) {
        playActionChime('entrada');
      }
    } finally {
      setBusyTicketId(null);
    }
  };

  const handleAdvanceTicket = async (ticket: PrepTicketRecord, nextStatus: PrepTicketStatus) => {
    if (busyTicketId === ticket.id) return;
    setBusyTicketId(ticket.id);
    try {
      if (nextStatus === 'listo' || nextStatus === 'preparando') {
        const items = parsePrepTicketItems(ticket.itemsJson).map((it) => ({
          ...it,
          itemStatus: (nextStatus === 'listo' ? 'listo' : 'preparando') as PrepItemStatus,
        }));
        await onUpdateTicketItemsAndStatus(
          ticket,
          items,
          nextStatus,
          nextStatus === 'listo' ? getCurrentHHMM() : '',
        );
      } else {
        await onUpdateTicketStatus(
          ticket,
          nextStatus,
          nextStatus === 'entregado' ? getCurrentHHMM() : '',
        );
      }
      if (nextStatus === 'listo' && soundEnabled) {
        playActionChime('entrada');
      }
    } finally {
      setBusyTicketId(null);
    }
  };

  return (
    <div
      ref={containerRef}
      className={`min-h-[calc(100vh-4.5rem)] bg-[var(--bg-canvas)] ${
        isFullscreen ? 'p-5 overflow-y-auto' : 'max-w-[1600px] mx-auto px-4 sm:px-6 py-4'
      } space-y-4`}
    >
      {/* Top KDS Control Bar (Horizontal tablet optimized) */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <ChefHat className="w-6 h-6 text-[var(--accent-primary)] shrink-0" />
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[var(--text-primary)] tracking-tight">
              Monitor KDS en Tiempo Real
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-muted)]">
            <span>{activeBranch.name}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num font-semibold text-[var(--text-primary)]">
              {kdsStats.activeCount} en cocina
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num font-semibold text-[var(--status-ok)]">
              {kdsStats.readyCount} listas para recoger
            </span>
            {kdsStats.delayedCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num font-bold text-[var(--status-danger)]">
                  {kdsStats.delayedCount} retrasadas (&gt;15 min)
                </span>
              </>
            )}
          </div>
        </div>

        {/* Station Filter Tabs + Sound + Fullscreen */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
            {stations.map((st) => {
              const active = stationFilter === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStationFilter(st)}
                  className={`min-h-[42px] px-3.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {st}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setShowReadyColumn((prev) => !prev)}
            className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap ${
              showReadyColumn
                ? 'bg-[var(--status-ok-bg)] border-[var(--status-ok-border)] text-[var(--status-ok)]'
                : 'bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--text-muted)]'
            }`}
          >
            {showReadyColumn ? 'Mostrando Listas' : 'Listas ocultas'}
          </button>

          <button
            type="button"
            onClick={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              if (next) playActionChime('alerta');
            }}
            className="bizu-btn-secondary min-h-[44px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4 text-[var(--status-ok)]" />
            ) : (
              <VolumeX className="w-4 h-4 text-[var(--text-muted)]" />
            )}
            <span>{soundEnabled ? 'Timbre activo' : 'Silencio'}</span>
          </button>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="bizu-btn-secondary min-h-[44px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span>{isFullscreen ? 'Salir' : 'Pantalla completa'}</span>
          </button>

          {onGoToRecipes && !isFullscreen && (
            <button
              type="button"
              onClick={onGoToRecipes}
              className="bizu-btn-secondary min-h-[44px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Recetario
            </button>
          )}
        </div>
      </div>

      {/* Course Filter Strip + Traffic Light Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCourseFilter('all')}
            className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap border ${
              courseFilter === 'all'
                ? 'bg-[var(--bg-surface)] border-[var(--accent-secondary)] text-[var(--text-primary)]'
                : 'bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--text-muted)]'
            }`}
          >
            Todos los tiempos
          </button>
          {SERVICE_COURSE_ORDER.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCourseFilter(c)}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap border ${
                courseFilter === c
                  ? 'bg-[var(--bg-surface)] border-[var(--accent-secondary)] text-[var(--text-primary)]'
                  : 'bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--text-muted)]'
              }`}
            >
              {SERVICE_COURSE_LABELS[c]}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-muted)]">
          <span className="font-semibold text-[var(--status-ok)]">Verde &lt; 10 min</span>
          <span aria-hidden="true">·</span>
          <span className="font-semibold text-[var(--status-warn)]">Amarillo 10–15 min</span>
          <span aria-hidden="true">·</span>
          <span className="font-semibold text-[var(--status-danger)]">Rojo &gt; 15 min</span>
        </div>
      </div>

      {bannerMsg && (
        <div
          role="status"
          className="p-3 rounded-xl bg-[var(--accent-primary-soft)] border border-[var(--accent-primary)] text-xs font-bold text-[var(--text-primary)] flex items-center gap-2"
        >
          <Bell className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
          <span>{bannerMsg}</span>
        </div>
      )}

      {/* Horizontal Landscape KDS Card Wall */}
      {visibleTickets.length === 0 ? (
        <div className="bizu-card p-12 rounded-2xl border border-[var(--border-subtle)] text-center space-y-2">
          <CheckCircle2 className="w-10 h-10 mx-auto text-[var(--status-ok)]" />
          <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
            Sin comandas pendientes en {stationFilter}
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Las órdenes enviadas desde el Punto de Venta o el Mapa de Mesas aparecerán aquí automáticamente al instante.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 items-start">
          {visibleTickets.map((ticket) => {
            const startMs = getTicketStartMs(ticket, nowMs);
            const elapsedSec = Math.max(0, (nowMs - startMs) / 1000);
            const elapsedMin = elapsedSec / 60;
            const traffic =
              ticket.status === 'listo'
                ? {
                    level: 'green' as const,
                    label: 'Listo para recoger',
                    headerBg: 'bg-[var(--status-ok-bg)]',
                    borderClass: 'border-[var(--status-ok)]',
                    textClass: 'text-[var(--status-ok)]',
                  }
                : getTrafficLight(elapsedMin);

            const items = parsePrepTicketItems(ticket.itemsJson);
            const readyItemsCount = items.filter((i) => i.itemStatus === 'listo').length;
            const isBusy = busyTicketId === ticket.id;

            return (
              <article
                key={ticket.id}
                className={`bizu-card rounded-2xl border-2 overflow-hidden flex flex-col ${traffic.borderClass}`}
              >
                {/* Ticket Header with Traffic Light & Live Timer */}
                <div className={`px-4 py-3 border-b border-[var(--border-subtle)] ${traffic.headerBg}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="font-display text-lg font-bold text-[var(--text-primary)] leading-tight truncate">
                        {ticket.accountName}
                      </h2>
                      <div className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1.5 mt-0.5 truncate">
                        <span className="font-mono-num font-semibold">{ticket.folio}</span>
                        <span>·</span>
                        <span>{ticket.station}</span>
                        <span>·</span>
                        <span className="font-mono-num">{ticket.createdTime}</span>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div
                        className={`font-mono-num text-lg font-extrabold leading-none flex items-center justify-end gap-1 ${traffic.textClass}`}
                      >
                        <Clock className="w-4 h-4 shrink-0" />
                        <span>{formatWaitClock(elapsedSec)}</span>
                      </div>
                      <div className={`text-[11px] font-bold mt-1 ${traffic.textClass}`}>
                        {traffic.label}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Items Checklist (tap individual dishes to cycle Pendiente -> Preparando -> Listo) */}
                <div className="p-3.5 space-y-2 flex-1">
                  <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                    <span>{PREP_STATUS_LABELS[ticket.status]}</span>
                    <span className="font-mono-num">
                      {readyItemsCount}/{items.length} listos
                    </span>
                  </div>

                  <div className="divide-y divide-[var(--border-subtle)]">
                    {items.map((item, idx) => {
                      const st: PrepItemStatus = item.itemStatus ?? 'pendiente';
                      const isDone = st === 'listo';
                      const isPrep = st === 'preparando';
                      return (
                        <button
                          key={`${ticket.id}-${idx}`}
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleItemStatus(ticket, idx)}
                          className={`w-full min-h-[48px] py-2.5 px-2 text-left flex items-start justify-between gap-2.5 rounded-lg transition-colors cursor-pointer hover:bg-[var(--bg-subtle)] ${
                            isDone ? 'opacity-65' : ''
                          }`}
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span className="font-mono-num text-base font-extrabold text-[var(--accent-primary)] shrink-0 min-w-[26px]">
                              {item.qty}×
                            </span>
                            <div className="min-w-0">
                              <div
                                className={`text-sm font-bold text-[var(--text-primary)] leading-snug ${
                                  isDone ? 'line-through' : ''
                                }`}
                              >
                                {item.name}
                              </div>
                              {(item.course || item.seatNumber) && (
                                <div className="text-[11px] text-[var(--accent-secondary)] font-semibold mt-0.5">
                                  {item.course ? SERVICE_COURSE_LABELS[item.course] : ''}
                                  {item.course && item.seatNumber ? ' · ' : ''}
                                  {item.seatNumber ? `Comensal ${item.seatNumber}` : ''}
                                </div>
                              )}
                              {(item.modifiersSummary || item.modifiers) && (
                                <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                                  {item.modifiersSummary || item.modifiers}
                                </div>
                              )}
                              {item.note && (
                                <div className="text-xs font-semibold text-[var(--status-warn)] mt-0.5">
                                  Nota: {item.note}
                                </div>
                              )}
                            </div>
                          </div>

                          <span
                            className={`text-[11px] font-bold shrink-0 mt-0.5 ${
                              isDone
                                ? 'text-[var(--status-ok)]'
                                : isPrep
                                  ? 'text-[var(--status-warn)]'
                                  : 'text-[var(--text-muted)]'
                            }`}
                          >
                            {isDone ? 'Listo' : isPrep ? 'Fuego' : 'Pend.'}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {ticket.notes && (
                    <div className="p-2.5 rounded-lg bg-[var(--status-warn-bg)] border border-[var(--status-warn-border)] text-xs font-semibold text-[var(--status-warn)]">
                      Indicaciones: {ticket.notes}
                    </div>
                  )}
                </div>

                {/* Bottom Touch Actions (>= 46px height) */}
                <div className="p-3 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex items-center gap-2">
                  {onPrintPrepTicket && (
                    <button
                      type="button"
                      onClick={() => onPrintPrepTicket(ticket)}
                      title="Imprimir comanda"
                      className="bizu-btn-secondary min-w-[46px] min-h-[46px] flex items-center justify-center rounded-xl cursor-pointer shrink-0"
                      aria-label="Imprimir comanda"
                    >
                      <Printer className="w-4 h-4" />
                    </button>
                  )}

                  {ticket.status === 'pendiente' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleAdvanceTicket(ticket, 'preparando')}
                      className="bizu-btn-secondary flex-1 min-h-[46px] px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Flame className="w-4 h-4 text-[var(--status-warn)]" />
                      <span>Preparando</span>
                    </button>
                  )}

                  {ticket.status !== 'listo' ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleAdvanceTicket(ticket, 'listo')}
                      className="bizu-btn-primary flex-1 min-h-[46px] px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Check className="w-4 h-4" />
                      <span>Marcar Listo</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleAdvanceTicket(ticket, 'entregado')}
                      className="flex-1 min-h-[46px] px-3 rounded-xl bg-[var(--status-ok)] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Entregado al mesero</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
