import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Lock, Unlock, X } from 'lucide-react';
import type { DailyCut } from '../types/bizu';
import { formatDateShortEs, getTodayIsoDate, getWeekdayEs } from '../utils/calculations';

interface CutHistoryCalendarPickerProps {
  cuts: DailyCut[];
  selectedCutId: string | null;
  onSelectCut: (cutId: string) => void;
  label?: string;
}

const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const WEEKDAYS_SHORT_ES = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

function parseIsoYearMonth(isoDate?: string): { year: number; month: number } {
  if (isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    const [y, m] = isoDate.split('-').map(Number);
    return { year: y, month: m - 1 };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

function toIsoDate(year: number, monthIndex: number, day: number): string {
  const mm = String(monthIndex + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

export function CutHistoryCalendarPicker({
  cuts,
  selectedCutId,
  onSelectCut,
  label = 'Historial',
}: CutHistoryCalendarPickerProps) {
  const [open, setOpen] = useState(false);
  const [desktopAlign, setDesktopAlign] = useState<'left' | 'right'>('left');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const todayIso = getTodayIsoDate();

  const selectedCut = useMemo(
    () => cuts.find((c) => c.id === selectedCutId) ?? null,
    [cuts, selectedCutId],
  );

  const [{ year, month }, setViewMonth] = useState(() =>
    parseIsoYearMonth(selectedCut?.date ?? cuts[0]?.date ?? todayIso),
  );

  useEffect(() => {
    if (selectedCut?.date) {
      setViewMonth(parseIsoYearMonth(selectedCut.date));
    }
  }, [selectedCut?.date]);

  useEffect(() => {
    if (!open) return;
    function handleOutside(evt: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(evt.target as Node)) {
        setOpen(false);
      }
    }
    function handleKey(evt: KeyboardEvent) {
      if (evt.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const cutsByDate = useMemo(() => {
    const map = new Map<string, DailyCut[]>();
    for (const c of cuts) {
      const existing = map.get(c.date);
      if (existing) existing.push(c);
      else map.set(c.date, [c]);
    }
    return map;
  }, [cuts]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(year, month, 1);
    // Monday = 0 ... Sunday = 6
    const startOffset = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: { day: number | null; iso: string | null }[] = [];
    for (let i = 0; i < startOffset; i += 1) {
      cells.push({ day: null, iso: null });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push({ day: d, iso: toIsoDate(year, month, d) });
    }
    return cells;
  }, [year, month]);

  const isHistoricalDay = Boolean(selectedCut && selectedCut.date !== todayIso);

  function goPrevMonth() {
    setViewMonth((prev) =>
      prev.month === 0 ? { year: prev.year - 1, month: 11 } : { year: prev.year, month: prev.month - 1 },
    );
  }

  function goNextMonth() {
    setViewMonth((prev) =>
      prev.month === 11 ? { year: prev.year + 1, month: 0 } : { year: prev.year, month: prev.month + 1 },
    );
  }

  function handlePickCut(cutId: string) {
    onSelectCut(cutId);
    setOpen(false);
  }

  function handleToggleOpen() {
    setOpen((prev) => {
      const next = !prev;
      if (next && containerRef.current && typeof window !== 'undefined') {
        const rect = containerRef.current.getBoundingClientRect();
        const fitsRightward = rect.left + 332 <= window.innerWidth;
        setDesktopAlign(fitsRightward ? 'left' : 'right');
      }
      return next;
    });
  }

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={handleToggleOpen}
        aria-expanded={open}
        aria-label="Abrir calendario de historial de jornadas anteriores"
        title="Elegir cualquier día anterior para visualizar o reimprimir su resumen"
        className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
          open || isHistoricalDay
            ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary-border)] text-[var(--accent-primary)]'
            : 'bg-[var(--bg-subtle)] border-[var(--border-strong)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
        }`}
      >
        <Calendar className="w-4 h-4 shrink-0" />
        <span>
          {selectedCut ? `${label} · ${formatDateShortEs(selectedCut.date)}` : label}
        </span>
        {isHistoricalDay && (
          <span className="text-[10px] font-bold uppercase tracking-wide opacity-90">
            (Anterior)
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Calendario de historial de jornadas"
          className={`fixed inset-x-3 top-[74px] mx-auto w-[min(340px,calc(100vw-24px))] max-h-[calc(100vh-92px)] overflow-y-auto sm:absolute sm:inset-x-auto sm:top-full sm:mt-2 sm:mx-0 sm:w-[320px] sm:max-h-none sm:overflow-visible z-50 bizu-card rounded-xl p-3.5 shadow-2xl border border-[var(--border-strong)] space-y-3 ${
            desktopAlign === 'right' ? 'sm:right-0' : 'sm:left-0'
          }`}
        >
          {/* Top header */}
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
              <Calendar className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              <span>Historial de días ({cuts.length})</span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Cerrar calendario"
              className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Month nav */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={goPrevMonth}
              aria-label="Mes anterior"
              className="p-1.5 rounded-md bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="text-xs font-bold text-[var(--text-primary)]">
              {MONTH_NAMES_ES[month]} {year}
            </span>
            <button
              type="button"
              onClick={goNextMonth}
              aria-label="Mes siguiente"
              className="p-1.5 rounded-md bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Calendar grid */}
          <div>
            <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-[var(--text-muted)] mb-1">
              {WEEKDAYS_SHORT_ES.map((d, idx) => (
                <div key={idx}>{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {calendarCells.map((cell, idx) => {
                if (!cell.day || !cell.iso) {
                  return <div key={`empty-${idx}`} className="h-8" />;
                }
                const dayCuts = cutsByDate.get(cell.iso) ?? [];
                const hasCut = dayCuts.length > 0;
                const isSelected = dayCuts.some((c) => c.id === selectedCutId);
                const hasOpen = dayCuts.some((c) => c.status === 'abierto');
                const isToday = cell.iso === todayIso;
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    disabled={!hasCut}
                    onClick={() => {
                      if (dayCuts[0]) handlePickCut(dayCuts[0].id);
                    }}
                    title={
                      hasCut
                        ? `${formatDateShortEs(cell.iso)} · ${dayCuts.length} jornada(s) registrada(s)`
                        : `${formatDateShortEs(cell.iso)} · Sin corte registrado`
                    }
                    className={`relative h-8 rounded-md text-xs font-mono-num flex flex-col items-center justify-center transition-colors ${
                      isSelected
                        ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] font-bold cursor-pointer'
                        : hasCut
                          ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)] font-semibold hover:bg-[var(--accent-primary-soft)] hover:text-[var(--accent-primary)] cursor-pointer border border-[var(--border-subtle)]'
                          : 'text-[var(--text-muted)] opacity-40 cursor-default'
                    } ${isToday && !isSelected ? 'ring-1 ring-[var(--accent-secondary)]' : ''}`}
                  >
                    <span>{cell.day}</span>
                    {hasCut && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full -mt-0.5 ${
                          isSelected
                            ? 'bg-current'
                            : hasOpen
                              ? 'bg-[var(--status-ok)]'
                              : 'bg-[var(--accent-primary)]'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Direct list of saved cuts for fast 1-click jump */}
          <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
            <div className="text-[11px] font-semibold text-[var(--text-muted)]">
              Jornadas guardadas (clic para abrir y reimprimir)
            </div>
            {cuts.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-3 text-center">
                Aún no hay jornadas guardadas en esta sucursal.
              </p>
            ) : (
              <div className="max-h-44 overflow-y-auto divide-y divide-[var(--border-subtle)] pr-0.5">
                {cuts.map((c) => {
                  const active = c.id === selectedCutId;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => handlePickCut(c.id)}
                      className={`w-full text-left px-2 py-1.5 rounded-md flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                          : 'hover:bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold font-mono-num truncate">
                          {formatDateShortEs(c.date)}{' '}
                          <span className="font-sans font-normal text-[11px] text-[var(--text-muted)]">
                            · {getWeekdayEs(c.date)}
                          </span>
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)] truncate">
                          {[c.shift1Manager, c.shift2Manager].filter(Boolean).join(' / ') || 'Sin responsable'}
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-bold shrink-0 ${
                          c.status === 'cerrado' ? 'text-[var(--text-muted)]' : 'text-[var(--status-ok)]'
                        }`}
                      >
                        {c.status === 'cerrado' ? (
                          <Lock className="w-3 h-3" />
                        ) : (
                          <Unlock className="w-3 h-3" />
                        )}
                        {c.status === 'cerrado' ? 'Cerrado' : 'Abierto'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
