import { memo, useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowLeft,
  Bell,
  Camera,
  ChevronRight,
  KeyRound,
  LayoutGrid,
  Lock,
  LogOut,
  Menu,
  Play,
  Printer,
  Settings,
  X,
} from 'lucide-react';
import type { Branch, DailyCut } from '../types/bizu';
import { BizuBrandMark, BusinessProvisionalLogo } from './BizuMinimalIcons';
import { PWAInstallButton } from './PWAInstallButton';

interface TopCommandBarProps {
  activeBranch: Branch;
  activeCut: DailyCut | null;
  businessName: string;
  businessLogoDataUrl?: string | null;
  operatorRoleLabel?: string;
  activeOperatorName?: string;
  unreadNotificationsCount: number;
  isMenuHome: boolean;
  isConfigActive: boolean;
  currentNavLabel: string;
  isLegacy?: boolean;
  onGoToMenu: () => void;
  onGoToConfig: () => void;
  onGoToOpenCaja: () => void;
  onOpenNotifications: () => void;
  onOpenOperatorSwitcher?: () => void;
  onUploadBusinessLogo?: (dataUrl: string) => void;
  onPrintTicket: () => void;
  onLockBranch: () => void;
  onSignOut: () => void;
}

const CLOCK_FORMAT_KEY = 'bizu_clock_24h_v1';

interface ClockDisplayParts {
  hours: string;
  minutes: string;
  formatBadge: string;
  use24Hour: boolean;
  weekday: string;
  dateLine: string;
  fullLabel: string;
}

const WEEKDAY_FMT = new Intl.DateTimeFormat('es-MX', { weekday: 'long' });
const MONTH_FMT = new Intl.DateTimeFormat('es-MX', { month: 'short' });

function capitalizeEs(s: string): string {
  const clean = s.replace(/\./g, '').trim();
  return clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : '';
}

function formatClockParts(now: Date, use24Hour: boolean): ClockDisplayParts {
  const rawHour = now.getHours();
  const displayHour = use24Hour ? rawHour : rawHour % 12 === 0 ? 12 : rawHour % 12;
  const hours = use24Hour ? String(displayHour).padStart(2, '0') : String(displayHour);
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const formatBadge = use24Hour ? '24H' : rawHour >= 12 ? 'PM' : 'AM';

  const weekday = capitalizeEs(WEEKDAY_FMT.format(now));
  const dayNum = now.getDate();
  const monthShort = capitalizeEs(MONTH_FMT.format(now));
  const year = now.getFullYear();
  const dateLine = `${dayNum} ${monthShort} ${year}`;

  return {
    hours,
    minutes,
    formatBadge,
    use24Hour,
    weekday,
    dateLine,
    fullLabel: `${weekday}, ${dateLine}, ${hours}:${minutes} ${formatBadge}`,
  };
}

interface ChronometerClockWidgetProps {
  parts: ClockDisplayParts;
  onToggleFormat: () => void;
  compact?: boolean;
}

function ChronometerClockWidget({
  parts,
  onToggleFormat,
  compact = false,
}: ChronometerClockWidgetProps) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggleFormat();
      }}
      aria-pressed={!parts.use24Hour}
      title={
        parts.use24Hour
          ? 'Formato 24 horas — Clic para cambiar a 12h (AM/PM)'
          : 'Formato 12 horas (AM/PM) — Clic para cambiar a 24h'
      }
      aria-label={`Fecha y hora actual: ${parts.fullLabel}. Clic para cambiar entre 24h y 12h`}
      className={`bizu-hud-clock-frame relative z-10 group text-left cursor-pointer select-none active:scale-[0.98] transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-secondary)] ${
        compact
          ? 'w-full flex items-center justify-between gap-3 px-3.5 py-2.5'
          : 'hidden xl:flex items-center gap-3.5 px-4 py-2 whitespace-nowrap shrink-0'
      }`}
    >
      <div className="flex items-center gap-2 shrink-0">
        <span className="font-mono-num text-[20px] lg:text-[22px] font-medium tracking-tight leading-none text-[var(--text-primary)]">
          {parts.hours}
          <span className="text-[var(--accent-primary)] mx-[1px]">:</span>
          {parts.minutes}
        </span>
        <span
          className={`bizu-keycap ${
            parts.use24Hour
              ? ''
              : '!text-[var(--text-primary)] !border-[var(--border-strong)]'
          }`}
        >
          {parts.formatBadge}
        </span>
      </div>

      <span
        aria-hidden="true"
        className="h-7 w-px bg-[var(--border-subtle)] shrink-0"
      />

      <div className="flex flex-col justify-center leading-none min-w-0">
        <span className="font-display text-[11px] font-medium text-[var(--text-muted)] truncate">
          {parts.weekday}
        </span>
        <span className="font-display tabular-nums text-[12px] lg:text-[13px] font-medium text-[var(--text-primary)] truncate mt-1">
          {parts.dateLine}
        </span>
      </div>
    </button>
  );
}

export const TopCommandBar = memo(function TopCommandBar({
  activeBranch,
  activeCut,
  businessName,
  businessLogoDataUrl,
  operatorRoleLabel,
  activeOperatorName,
  unreadNotificationsCount,
  isMenuHome,
  isConfigActive,
  currentNavLabel,
  isLegacy = false,
  onGoToMenu,
  onGoToConfig,
  onGoToOpenCaja,
  onOpenNotifications,
  onOpenOperatorSwitcher,
  onUploadBusinessLogo,
  onPrintTicket,
  onLockBranch,
  onSignOut,
}: TopCommandBarProps) {
  const [now, setNow] = useState<Date>(() => new Date());
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [operatorPopoverOpen, setOperatorPopoverOpen] = useState(false);
  const operatorPopoverRef = useRef<HTMLDivElement>(null);
  const mobileOperatorBtnRef = useRef<HTMLButtonElement>(null);
  const mobileOperatorPopoverRef = useRef<HTMLDivElement>(null);
  const logoFileInputRef = useRef<HTMLInputElement>(null);

  const [use24Hour, setUse24Hour] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(CLOCK_FORMAT_KEY);
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(new Date());
    }, 15000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!operatorPopoverOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      const inDesktop = operatorPopoverRef.current?.contains(target) ?? false;
      const inMobileBtn = mobileOperatorBtnRef.current?.contains(target) ?? false;
      const inMobilePanel = mobileOperatorPopoverRef.current?.contains(target) ?? false;
      if (!inDesktop && !inMobileBtn && !inMobilePanel) {
        setOperatorPopoverOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOperatorPopoverOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [operatorPopoverOpen]);

  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileDrawerOpen]);

  function toggleClockFormat() {
    setNow(new Date());
    setUse24Hour((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(CLOCK_FORMAT_KEY, next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

  const clockParts = formatClockParts(now, use24Hour);
  const rawBrand = businessName.trim();
  const normalizedBrandLower = rawBrand.toLowerCase();
  const displayBrand =
    !rawBrand ||
    normalizedBrandLower === 'bizuapp' ||
    normalizedBrandLower === 'bizu app' ||
    normalizedBrandLower === 'cafe bizu' ||
    normalizedBrandLower === 'café bizu' ||
    normalizedBrandLower === 'cafe bisu' ||
    normalizedBrandLower === 'café bisu' ||
    normalizedBrandLower === 'café bisú'
      ? 'POS & Data'
      : rawBrand;
  const resolvedUserName = (activeOperatorName || '').trim() || 'Dueño';
  const resolvedRoleLabel = (operatorRoleLabel || '').trim() || 'Dueño / Administrador';

  function handleLogoFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onUploadBusinessLogo) return;
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 180;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        try {
          const dataUrl = canvas.toDataURL('image/png');
          onUploadBusinessLogo(dataUrl);
        } catch {
          // ignore canvas export errors
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  }

  function runDrawerAction(action: () => void) {
    setMobileDrawerOpen(false);
    action();
  }

  return (
    <>
      {onUploadBusinessLogo && (
        <input
          ref={logoFileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={handleLogoFileChange}
          aria-label="Subir logo del establecimiento"
          className="hidden"
        />
      )}

      <header className="bizu-topbar-glass w-full sticky top-0 z-30">
        <div className="w-full h-[60px] sm:h-[68px] md:h-[72px] px-3 sm:px-5 lg:px-8 grid grid-cols-[minmax(0,1fr)_auto] xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2.5 sm:gap-4">
          {/* Zone 1: POS & Data Brand Mark + Uploadable Business Logo + Custom Name & Branch */}
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            {!isMenuHome && (
              <button
                type="button"
                onClick={onGoToMenu}
                title="Volver al menú principal (Backspace)"
                aria-label="Volver al menú principal"
                className="md:hidden bizu-hud-bevel inline-flex items-center justify-center w-10 h-10 text-[var(--text-primary)] bg-[var(--bg-subtle)]/90 border border-[var(--border-strong)] hover:border-[var(--accent-secondary)] shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 text-[var(--accent-secondary)]" />
              </button>
            )}

            {/* POS & Data Platform Logo at the very beginning */}
            <button
              type="button"
              onClick={onGoToMenu}
              title="POS & Data — Ir al menú principal"
              aria-label="POS & Data — Ir al menú principal"
              className="group inline-flex items-center gap-1.5 shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-secondary)]"
            >
              <BizuBrandMark className="w-8 h-8 sm:w-9 sm:h-9 text-[var(--text-primary)] shrink-0" />
              <span className="hidden 2xl:inline font-display text-xs font-semibold text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] transition-colors">
                POS &amp; Data
              </span>
            </button>

            <span
              className="h-6 w-px bg-[var(--border-strong)] shrink-0"
              aria-hidden="true"
            />

            {/* Uploadable Establishment Logo (borderless clean image; neutral provisional logo by default) */}
            <button
              type="button"
              onClick={() => {
                if (onUploadBusinessLogo) {
                  logoFileInputRef.current?.click();
                } else {
                  onGoToMenu();
                }
              }}
              title={
                onUploadBusinessLogo
                  ? `Subir o cambiar logo de ${displayBrand}`
                  : displayBrand
              }
              aria-label={
                onUploadBusinessLogo
                  ? `Subir o cambiar logo de ${displayBrand}`
                  : displayBrand
              }
              className="group relative inline-flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)]"
            >
              {businessLogoDataUrl ? (
                <img
                  src={businessLogoDataUrl}
                  alt={displayBrand}
                  className="h-9 sm:h-10 w-auto max-w-[72px] lg:max-w-[112px] object-contain block"
                />
              ) : (
                <BusinessProvisionalLogo className="w-9 h-9 sm:w-10 sm:h-10" />
              )}
              {onUploadBusinessLogo && (
                <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-black/75 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <Camera className="w-2.5 h-2.5 text-white" />
                </span>
              )}
            </button>

            {/* Custom Business Name + Active Branch */}
            <button
              type="button"
              onClick={onGoToMenu}
              title="Ir al menú principal"
              className="group flex flex-col leading-none text-left min-w-0 shrink cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)]"
            >
              <span className="font-brand-cyber text-[15px] sm:text-[17px] lg:text-[18px] text-[var(--text-primary)] truncate leading-tight">
                {displayBrand}
              </span>
              <span className="text-[11px] sm:text-xs font-medium text-[var(--text-muted)] mt-0.5 truncate">
                {activeBranch.name}
              </span>
            </button>

            {!isMenuHome && (
              <>
                <span
                  className="hidden md:block h-6 w-px bg-[var(--border-strong)] shrink-0"
                  aria-hidden="true"
                />
                <button
                  type="button"
                  onClick={onGoToMenu}
                  title="Volver al menú principal (Backspace)"
                  className="hidden md:inline-flex bizu-hud-bevel items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] bg-[var(--bg-subtle)]/80 hover:bg-[var(--accent-primary-soft)] border border-[var(--border-strong)] hover:border-[var(--accent-secondary)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  <span>{isLegacy ? 'Inicio' : 'Menú'}</span>
                </button>
                <span className="hidden lg:inline font-display text-sm font-bold tracking-wide text-[var(--accent-primary)] truncate max-w-[180px] xl:max-w-[220px]">
                  {currentNavLabel}
                </span>
              </>
            )}
          </div>

          {/* Zone 2: High-Legibility Clock & Date Widget (xl+ centered so tablet md/lg never collides) */}
          <ChronometerClockWidget
            parts={clockParts}
            onToggleFormat={toggleClockFormat}
          />

          {/* Zone 3: Mobile Drawer (< md) + Tablet/Desktop Action Cluster (md+) */}
          <div className="flex items-center justify-end gap-1.5 sm:gap-2 shrink-0">
            {/* Compact Mobile Operator Icon Popover Trigger (< md) so user name also pops cleanly on mobile */}
            {onOpenOperatorSwitcher && (
              <button
                ref={mobileOperatorBtnRef}
                type="button"
                onClick={() => setOperatorPopoverOpen((v) => !v)}
                aria-label="Ver usuario activo o cambiar contraseña"
                aria-expanded={operatorPopoverOpen}
                className="md:hidden relative bizu-hud-bevel inline-flex items-center justify-center w-11 h-11 bg-[var(--bg-subtle)]/90 border border-[var(--border-strong)] hover:border-[var(--accent-secondary)] text-[var(--text-primary)] transition-colors cursor-pointer shrink-0"
              >
                <KeyRound className="w-4 h-4 text-[var(--accent-primary)]" />
              </button>
            )}

            {/* Mobile drawer trigger (44x44px hitbox) */}
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Abrir panel de herramientas y opciones"
              aria-expanded={mobileDrawerOpen}
              aria-controls="bizu-mobile-tools-drawer"
              className="md:hidden relative bizu-hud-bevel inline-flex items-center justify-center w-11 h-11 bg-[var(--bg-subtle)]/90 border border-[var(--border-strong)] hover:border-[var(--accent-secondary)] text-[var(--text-primary)] transition-colors cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5 text-[var(--accent-secondary)]" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute top-0.5 right-0.5 min-w-[16px] h-4 px-1 bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] font-mono-num text-[10px] font-bold flex items-center justify-center leading-none">
                  {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                </span>
              )}
            </button>

            {/* Tablet/Desktop grouped action controls (md+) */}
            <div className="hidden md:flex items-center justify-end gap-1 lg:gap-2 shrink-0">
              {/* Compact tablet clock pill (md..xl) so time is always visible with zero collisions */}
              <button
                type="button"
                onClick={toggleClockFormat}
                title="Clic para cambiar entre formato 24h y 12h"
                className="inline-flex xl:hidden items-center gap-1 px-2 lg:px-2.5 h-9 rounded-lg bg-[var(--bg-subtle)]/90 border border-[var(--border-subtle)] hover:border-[var(--accent-secondary)] text-xs font-mono-num font-bold text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>
                  {clockParts.hours}:{clockParts.minutes}
                </span>
                <span className="text-[10px] text-[var(--accent-secondary)]">
                  {clockParts.formatBadge}
                </span>
              </button>

              <div className="hidden lg:inline-flex">
                <PWAInstallButton compact />
              </div>

              {activeCut ? (
                <button
                  type="button"
                  onClick={onPrintTicket}
                  title="Imprimir ticket de corte"
                  aria-label="Imprimir ticket de corte"
                  className="bizu-btn-primary bizu-hud-bevel inline-flex items-center justify-center w-9 h-9 shrink-0 cursor-pointer"
                >
                  <Printer className="w-4 h-4 shrink-0" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onGoToOpenCaja}
                  className="bizu-btn-primary bizu-hud-bevel inline-flex items-center justify-center gap-1.5 px-2.5 lg:px-3 h-9 text-xs font-bold tracking-wide whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>
                    <span className="hidden lg:inline">Abrir </span>Caja
                  </span>
                </button>
              )}

              {/* Operator Key Icon — User's name ONLY emerges from this icon popover */}
              {onOpenOperatorSwitcher && (
                <div ref={operatorPopoverRef} className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setOperatorPopoverOpen((prev) => !prev)}
                    aria-label="Usuario activo y gestor de contraseñas"
                    aria-expanded={operatorPopoverOpen}
                    title="Usuario activo"
                    className={`inline-flex items-center justify-center w-9 h-9 rounded-lg border transition-colors cursor-pointer shrink-0 ${
                      operatorPopoverOpen
                        ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)] text-[var(--accent-primary)]'
                        : 'text-[var(--text-primary)] bg-[var(--bg-subtle)]/80 hover:bg-[var(--accent-primary-soft)] border-[var(--border-strong)] hover:border-[var(--accent-secondary)]'
                    }`}
                  >
                    <KeyRound className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                  </button>

                  {operatorPopoverOpen && (
                    <div
                      role="dialog"
                      aria-label="Sesión de usuario activa"
                      className="absolute right-0 top-[calc(100%+8px)] w-64 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-2xl p-3.5 space-y-3 z-50"
                    >
                      <div className="pb-2.5 border-b border-[var(--border-subtle)] min-w-0">
                        <p className="text-[11px] font-medium text-[var(--text-muted)] leading-none">
                          Usuario activo
                        </p>
                        <p className="text-sm font-semibold text-[var(--text-primary)] truncate mt-1.5 leading-tight">
                          {resolvedUserName}
                        </p>
                        <p className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                          {resolvedRoleLabel}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setOperatorPopoverOpen(false);
                          onOpenOperatorSwitcher();
                        }}
                        className="bizu-btn-primary w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-bold rounded-lg cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        Cambiar usuario / Contraseña
                      </button>
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={onOpenNotifications}
                title="Notificaciones del turno"
                aria-label="Notificaciones del turno"
                className="relative inline-flex items-center justify-center w-9 h-9 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent-secondary)] hover:bg-[var(--bg-hover)]/80 border border-[var(--border-subtle)] hover:border-[var(--accent-secondary)]/60 transition-colors cursor-pointer shrink-0"
              >
                <Bell className="w-4 h-4" />
                {unreadNotificationsCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] font-mono-num text-[10px] font-bold flex items-center justify-center leading-none">
                    {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={onGoToConfig}
                title="Configuración"
                aria-label="Configuración"
                className={`inline-flex items-center justify-center gap-1.5 h-9 px-2.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                  isConfigActive
                    ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-secondary)] text-[var(--accent-secondary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--accent-secondary)] hover:bg-[var(--bg-hover)]/80 border-[var(--border-subtle)] hover:border-[var(--accent-secondary)]/60'
                }`}
              >
                <Settings className="w-4 h-4 shrink-0" />
                <span className="hidden 2xl:inline">Configuración</span>
              </button>

              <button
                type="button"
                onClick={onLockBranch}
                title="Cambiar o bloquear sucursal"
                aria-label="Cambiar o bloquear sucursal"
                className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent-secondary)] hover:bg-[var(--bg-hover)]/80 border border-[var(--border-subtle)] hover:border-[var(--accent-secondary)]/60 transition-colors cursor-pointer shrink-0"
              >
                <Lock className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onSignOut}
                title="Cerrar sesión"
                aria-label="Cerrar sesión"
                className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent-primary)] hover:bg-[var(--bg-hover)]/80 border border-[var(--border-subtle)] hover:border-[var(--accent-primary)]/70 transition-colors cursor-pointer shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Operator Popover (rendered below header bar cleanly on < md) */}
        {operatorPopoverOpen && onOpenOperatorSwitcher && (
          <div
            ref={mobileOperatorPopoverRef}
            className="md:hidden px-3 pb-3 pt-1 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[var(--text-primary)] truncate leading-tight">
                  {resolvedUserName}
                </p>
                <p className="text-xs text-[var(--text-secondary)] truncate">
                  {resolvedRoleLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setOperatorPopoverOpen(false);
                  onOpenOperatorSwitcher();
                }}
                className="bizu-btn-primary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                Cambiar
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Mobile Slide-Out Side Drawer (sibling of <header> so fixed positioning is never clipped by backdrop-filter) */}
      {mobileDrawerOpen && (
        <div
          id="bizu-mobile-tools-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Panel de opciones y herramientas"
          className="md:hidden fixed inset-0 z-50 flex justify-end"
        >
          {/* Backdrop */}
          <div
            onClick={() => setMobileDrawerOpen(false)}
            className="bizu-drawer-backdrop fixed inset-0 bg-black/70 backdrop-blur-[3px]"
            aria-hidden="true"
          />

          {/* Slide-out panel */}
          <aside className="bizu-drawer-panel relative z-10 w-[min(86vw,330px)] h-full bg-[var(--bg-surface)] border-l border-[var(--border-strong)] shadow-2xl flex flex-col overflow-hidden">

            {/* Drawer Header: Brand + Live Clock + Close */}
            <div className="px-4 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/80 space-y-3 shrink-0">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <BizuBrandMark className="w-7 h-7 text-[var(--text-primary)] shrink-0" />
                  <span className="h-5 w-px bg-[var(--border-strong)] shrink-0" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={() => logoFileInputRef.current?.click()}
                    title={`Subir o cambiar logo de ${displayBrand}`}
                    className="relative inline-flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    {businessLogoDataUrl ? (
                      <img
                        src={businessLogoDataUrl}
                        alt={displayBrand}
                        className="h-8 w-auto max-w-[88px] object-contain block"
                      />
                    ) : (
                      <BusinessProvisionalLogo className="w-8 h-8" />
                    )}
                  </button>
                  <div className="min-w-0">
                    <div className="font-brand-cyber text-sm text-[var(--text-primary)] truncate leading-none">
                      {displayBrand}
                    </div>
                    <div className="font-mono-num text-[11px] text-[var(--accent-secondary)] truncate mt-1">
                      {activeBranch.name}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  aria-label="Cerrar panel de opciones"
                  className="bizu-hud-bevel inline-flex items-center justify-center w-11 h-11 bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--accent-primary)] hover:border-[var(--accent-primary)] transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Clean High-Legibility Clock & Date strip inside mobile drawer */}
              <ChronometerClockWidget
                parts={clockParts}
                onToggleFormat={toggleClockFormat}
                compact
              />
            </div>

            {/* Vertical Action List */}
            <nav className="flex-1 overflow-y-auto p-3 space-y-1.5">
              {!isMenuHome && (
                <button
                  type="button"
                  onClick={() => runDrawerAction(onGoToMenu)}
                  className="w-full min-h-[50px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 hover:bg-[var(--bg-hover)] hover:border-[var(--accent-secondary)] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <LayoutGrid className="w-4 h-4 text-[var(--accent-secondary)] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[var(--text-primary)] leading-tight">
                        Menú Principal
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                        Actual: {currentNavLabel}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                </button>
              )}

              {/* Primary action: Imprimir Ticket or Abrir Caja */}
              {activeCut ? (
                <button
                  type="button"
                  onClick={() => runDrawerAction(onPrintTicket)}
                  className="w-full min-h-[48px] px-3.5 py-2.5 bizu-btn-primary bizu-hud-bevel flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Printer className="w-4 h-4 shrink-0" />
                    <span className="text-sm font-semibold leading-tight">Imprimir ticket</span>
                  </div>
                  <ChevronRight className="w-4 h-4 shrink-0 opacity-80" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => runDrawerAction(onGoToOpenCaja)}
                  className="w-full min-h-[48px] px-3.5 py-2.5 bizu-btn-primary bizu-hud-bevel flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Play className="w-4 h-4 shrink-0" />
                    <span className="text-sm font-semibold leading-tight">Abrir caja</span>
                  </div>
                  <ChevronRight className="w-4 h-4 shrink-0 opacity-80" />
                </button>
              )}

              {onOpenOperatorSwitcher && (
                <button
                  type="button"
                  onClick={() => runDrawerAction(onOpenOperatorSwitcher)}
                  className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <KeyRound className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[var(--text-primary)] leading-tight truncate">
                        {activeOperatorName || 'Dueño'}
                      </div>
                      {operatorRoleLabel && (
                        <div className="text-xs text-[var(--text-muted)] truncate mt-0.5">
                          {operatorRoleLabel}
                        </div>
                      )}
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                </button>
              )}

              {/* Notificaciones */}
              <button
                type="button"
                onClick={() => runDrawerAction(onOpenNotifications)}
                className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Bell className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                  <span className="text-sm font-semibold text-[var(--text-primary)] leading-tight">
                    Notificaciones
                  </span>
                </div>
                {unreadNotificationsCount > 0 ? (
                  <span className="min-w-[22px] h-5 px-1.5 rounded bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] tabular-nums text-[11px] font-semibold flex items-center justify-center leading-none shrink-0">
                    {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                  </span>
                ) : (
                  <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                )}
              </button>

              {/* Configuración */}
              <button
                type="button"
                onClick={() => runDrawerAction(onGoToConfig)}
                className={`w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left rounded-lg border transition-colors cursor-pointer ${
                  isConfigActive
                    ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)] text-[var(--accent-primary)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Settings
                    className={`w-4 h-4 shrink-0 ${
                      isConfigActive ? 'text-[var(--accent-primary)]' : 'text-[var(--text-secondary)]'
                    }`}
                  />
                  <span className="text-sm font-semibold text-[var(--text-primary)] leading-tight">
                    Configuración
                  </span>
                </div>
                <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
              </button>

              {/* Cambiar / Bloquear sucursal */}
              <button
                type="button"
                onClick={() => runDrawerAction(onLockBranch)}
                className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Lock className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                  <span className="text-sm font-semibold text-[var(--text-primary)] leading-tight">
                    Cambiar sucursal
                  </span>
                </div>
                <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
              </button>

              {/* Instalar App (PWA) if available */}
              <div className="pt-1">
                <PWAInstallButton />
              </div>
            </nav>

            {/* Drawer Footer: Sign Out */}
            <div className="p-3 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 shrink-0">
              <button
                type="button"
                onClick={() => runDrawerAction(onSignOut)}
                className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)] hover:opacity-90 transition-opacity cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <LogOut className="w-4 h-4 shrink-0" />
                  <span className="text-sm font-bold">Cerrar sesión</span>
                </div>
                <ChevronRight className="w-4 h-4 shrink-0" />
              </button>
            </div>
          </aside>
        </div>
      )}
    </>
  );
});
