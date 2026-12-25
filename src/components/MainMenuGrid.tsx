import React, { memo } from 'react';
import { Lock, Unlock } from 'lucide-react';
import type { Branch, BusinessSector, DailyCut, DaySummary } from '../types/bizu';
import { getSectorConfig } from '../utils/appPreferences';
import { formatDateShortEs } from '../utils/calculations';
import type { HomePermissionKey, ModulePermissionsMap } from '../utils/securityPermissions';
import {
  IconBaseDatos,
  IconCaja,
  IconCierre,
  IconComandas,
  IconCorte,
  IconCotizaciones,
  IconCreditos,
  IconDelivery,
  IconEstadisticas,
  IconFacturacion,
  IconGastos,
  IconHistorial,
  IconInventario,
  IconLealtad,
  IconMesas,
  IconMultiSucursal,
  IconNotebook,
  IconPersonal,
  IconPos,
  IconPreparacion,
  IconSucursal,
} from './BizuMinimalIcons';

export type WorkspaceSectionId =
  | 'caja'
  | 'pos'
  | 'mesas'
  | 'delivery'
  | 'cotizaciones'
  | 'lealtad'
  | 'kds'
  | 'preparacion'
  | 'facturacion'
  | 'creditos'
  | 'inventario'
  | 'personal'
  | 'multisucursal'
  | 'historial'
  | 'estadisticas'
  | 'comandas'
  | 'gastos'
  | 'corte'
  | 'notebook'
  | 'cierre'
  | 'base'
  | 'config';

interface MenuTileDef {
  id: WorkspaceSectionId | 'sucursal';
  index: string;
  title: string;
  legacyTitle: string;
  legacyHint: string;
  icon: React.ComponentType<{ className?: string }>;
  requiresCut?: boolean;
  counter?: number;
}

interface MenuGroupDef {
  id: string;
  title: string;
  legacyTitle: string;
  subtitle: string;
  tiles: MenuTileDef[];
}

interface MainMenuGridProps {
  activeBranch: Branch;
  activeCut: DailyCut | null;
  daySummary: DaySummary | null;
  productsCount: number;
  openAccountsCount?: number;
  occupiedTablesCount?: number;
  pendingDeliveryCount?: number;
  quotesCount?: number;
  pendingPrepCount?: number;
  pendingCfdiCount?: number;
  pendingReceivablesCount?: number;
  lowStockCount?: number;
  activePromosCount?: number;
  clockedInCount?: number;
  branchesCount?: number;
  businessSector?: BusinessSector;
  isLegacy?: boolean;
  hasOpenShift?: boolean;
  allowedModules?: ModulePermissionsMap;
  onSelectSection: (section: WorkspaceSectionId) => void;
  onRestrictedClick?: (key: HomePermissionKey, label: string) => void;
  onOpenShift: () => void;
  onCloseShift: () => void;
  onLockBranch: () => void;
}

export const MainMenuGrid = memo(function MainMenuGrid({
  activeBranch,
  activeCut,
  openAccountsCount = 0,
  occupiedTablesCount = 0,
  pendingDeliveryCount = 0,
  quotesCount = 0,
  pendingPrepCount = 0,
  pendingCfdiCount = 0,
  pendingReceivablesCount = 0,
  lowStockCount = 0,
  activePromosCount = 0,
  clockedInCount = 0,
  branchesCount = 1,
  businessSector = 'cafeteria',
  isLegacy = false,
  hasOpenShift,
  allowedModules,
  onSelectSection,
  onRestrictedClick,
  onOpenShift,
  onCloseShift,
  onLockBranch,
}: MainMenuGridProps) {
  const isShiftOpen =
    hasOpenShift !== undefined ? hasOpenShift : Boolean(activeCut && activeCut.status === 'abierto');
  const sector = getSectorConfig(businessSector);

  const groups: MenuGroupDef[] = [
    {
      id: 'operacion',
      title: 'Operación y Venta',
      legacyTitle: '1. Ventas y Cobro Diario',
      subtitle: 'Cobro diario, cuentas abiertas, promociones y devoluciones',
      tiles: [
        {
          id: 'caja',
          index: '01',
          title: 'Entradas y Salidas',
          legacyTitle: 'Dinero en Caja',
          legacyHint: 'Entradas y retiros',
          icon: IconCaja,
        },
        {
          id: 'pos',
          index: '02',
          title: 'POS',
          legacyTitle: 'POS',
          legacyHint: 'Cobro rápido y directo',
          icon: IconPos,
          counter: openAccountsCount > 0 ? openAccountsCount : undefined,
        },
        {
          id: 'mesas',
          index: '03',
          title: 'Mapa de Mesas',
          legacyTitle: 'Plano de Mesas',
          legacyHint: 'Salón, terraza y barra',
          icon: IconMesas,
          counter: occupiedTablesCount > 0 ? occupiedTablesCount : undefined,
        },
        {
          id: 'delivery',
          index: '04',
          title: 'Pedidos Delivery',
          legacyTitle: 'Apps Delivery',
          legacyHint: 'Uber Eats, Rappi y DiDi',
          icon: IconDelivery,
          counter: pendingDeliveryCount > 0 ? pendingDeliveryCount : undefined,
        },
        {
          id: 'cotizaciones',
          index: '05',
          title: 'Cotizaciones',
          legacyTitle: 'Cotizaciones',
          legacyHint: 'Presupuestos y WhatsApp',
          icon: IconCotizaciones,
          counter: quotesCount > 0 ? quotesCount : undefined,
        },
        {
          id: 'comandas',
          index: '06',
          title: sector.ordersLabel,
          legacyTitle: 'Lista de Ventas',
          legacyHint: 'Ver y devolver tickets',
          icon: IconComandas,
          requiresCut: true,
        },
        {
          id: 'gastos',
          index: '07',
          title: 'Compras y Gastos',
          legacyTitle: 'Anotar Gastos',
          legacyHint: 'Pagos con efectivo',
          icon: IconGastos,
          requiresCut: true,
        },
        {
          id: 'lealtad',
          index: '08',
          title: 'Lealtad y Promos',
          legacyTitle: 'Puntos y Promos',
          legacyHint: 'Descuentos y devoluciones',
          icon: IconLealtad,
          counter: activePromosCount > 0 ? activePromosCount : undefined,
        },
      ],
    },
    {
      id: 'control',
      title: 'Control de Caja y Reportes',
      legacyTitle: '2. Revisar Caja y Reportes',
      subtitle: 'Arqueo por turno, tickets, cuaderno, recetas y facturación',
      tiles: [
        {
          id: 'corte',
          index: '09',
          title: 'Corte por Turno',
          legacyTitle: 'Contar Dinero',
          legacyHint: 'Corte Turno 1 y 2',
          icon: IconCorte,
          requiresCut: true,
        },
        {
          id: 'cierre',
          index: '10',
          title: 'Cierre y Ticket',
          legacyTitle: 'Cerrar el Día',
          legacyHint: 'Imprimir corte final',
          icon: IconCierre,
          requiresCut: true,
        },
        {
          id: 'notebook',
          index: '11',
          title: 'Modo Notebook',
          legacyTitle: 'Libreta del Día',
          legacyHint: 'Vista tipo cuaderno',
          icon: IconNotebook,
        },
        {
          id: 'estadisticas',
          index: '12',
          title: 'Estadísticas',
          legacyTitle: 'Reportes y Gráficas',
          legacyHint: 'Ventas y auditoría',
          icon: IconEstadisticas,
        },
        {
          id: 'preparacion',
          index: '13',
          title: 'Cocina y Recetas',
          legacyTitle: 'Cocina y Recetas',
          legacyHint: 'Recetario de platillos',
          icon: IconPreparacion,
          counter: pendingPrepCount > 0 ? pendingPrepCount : undefined,
        },
        {
          id: 'facturacion',
          index: '14',
          title: 'Facturación SAT',
          legacyTitle: 'Facturas SAT',
          legacyHint: 'CFDI 4.0 y UUID',
          icon: IconFacturacion,
          counter: pendingCfdiCount > 0 ? pendingCfdiCount : undefined,
        },
      ],
    },
    {
      id: 'admin',
      title: 'Administración',
      legacyTitle: '3. Inventario, Personal y Negocio',
      subtitle: 'Jornadas, créditos, inventario, personal, sucursales y base de datos',
      tiles: [
        {
          id: 'historial',
          index: '15',
          title: 'Jornadas / Historial',
          legacyTitle: 'Días Anteriores',
          legacyHint: 'Buscar fechas pasadas',
          icon: IconHistorial,
        },
        {
          id: 'creditos',
          index: '16',
          title: 'Créditos y Fiados',
          legacyTitle: 'Cuentas por Cobrar',
          legacyHint: 'Fiados y recordatorios',
          icon: IconCreditos,
          counter: pendingReceivablesCount > 0 ? pendingReceivablesCount : undefined,
        },
        {
          id: 'inventario',
          index: '17',
          title: 'Inventario / Stock',
          legacyTitle: 'Inventario y Compras',
          legacyHint: 'Stock y proveedores',
          icon: IconInventario,
          counter: lowStockCount > 0 ? lowStockCount : undefined,
        },
        {
          id: 'personal',
          index: '18',
          title: 'Personal y Propinas',
          legacyTitle: 'Checador y Propinas',
          legacyHint: 'Huella, turno y pago',
          icon: IconPersonal,
          counter: clockedInCount > 0 ? clockedInCount : undefined,
        },
        {
          id: 'multisucursal',
          index: '19',
          title: 'Multi-Sucursal',
          legacyTitle: 'Todas las Tiendas',
          legacyHint: 'Resumen del dueño',
          icon: IconMultiSucursal,
          counter: branchesCount > 1 ? branchesCount : undefined,
        },
        {
          id: 'base',
          index: '20',
          title: 'Base de Datos',
          legacyTitle: 'Catálogo y Datos',
          legacyHint: 'Clientes, staff y copia',
          icon: IconBaseDatos,
        },
        {
          id: 'sucursal',
          index: '21',
          title: 'Cambiar Sucursal',
          legacyTitle: 'Cambiar de Tienda',
          legacyHint: 'Elegir otra sucursal',
          icon: IconSucursal,
        },
      ],
    },
  ];

  return (
    <div className={isLegacy ? 'flex flex-col gap-5' : 'flex flex-col gap-3 sm:gap-3.5'}>
      {/* Slim contextual status bar right below top bar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pb-2.5 border-b ${
          isLegacy
            ? 'border-[#CBD5E1] bg-white px-4 py-3 rounded-xl border'
            : 'border-[var(--border-subtle)]'
        }`}
      >
        <div
          className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0 ${
            isLegacy ? 'text-sm sm:text-base' : 'text-xs sm:text-sm'
          }`}
        >
          <span className="font-display font-bold tracking-wide text-[var(--text-primary)] truncate max-w-[180px] sm:max-w-none">
            {activeBranch.name}
          </span>
          <span className="text-[var(--accent-primary)]" aria-hidden="true">
            /
          </span>
          {activeCut ? (
            <>
              <span className="font-mono-num text-[var(--text-secondary)]">
                {formatDateShortEs(activeCut.date)}
              </span>
              <span className="text-[var(--text-muted)]" aria-hidden="true">
                ·
              </span>
              <span
                className={
                  activeCut.status === 'cerrado'
                    ? 'font-mono-num text-red-600 font-bold'
                    : 'font-mono-num text-[var(--status-ok)] font-bold'
                }
              >
                {activeCut.status === 'cerrado'
                  ? isLegacy
                    ? 'Caja Cerrada'
                    : 'Cerrada'
                  : isLegacy
                    ? 'Caja Abierta'
                    : 'Abierta'}
              </span>
              {openAccountsCount > 0 && (
                <>
                  <span className="text-[var(--text-muted)]" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono-num font-semibold text-[var(--accent-primary)]">
                    {openAccountsCount} {sector.openAccountsLabel.toLowerCase()}
                  </span>
                </>
              )}
              {lowStockCount > 0 && (
                <>
                  <span className="text-[var(--text-muted)]" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono-num font-semibold text-[var(--status-warn)]">
                    {lowStockCount} stock bajo
                  </span>
                </>
              )}
            </>
          ) : (
            <span className="text-[var(--text-muted)]">
              {isLegacy
                ? 'Todavía no abres la caja de hoy — presiona el botón azul "Abrir Caja del Día"'
                : 'Sin jornada abierta — presiona Abrir Turno para iniciar'}
            </span>
          )}
        </div>

        {/* Compact Open / Close Shift controls */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenShift}
            title="Iniciar o abrir un nuevo turno / jornada"
            className={`bizu-hud-bevel inline-flex items-center gap-1.5 font-bold tracking-wide transition-colors whitespace-nowrap cursor-pointer ${
              isLegacy ? 'px-4 py-2 text-sm' : 'px-2.5 py-1 text-[11px]'
            } ${
              !isShiftOpen
                ? 'bizu-btn-primary'
                : 'bg-[var(--bg-subtle)]/90 text-[var(--text-primary)] border border-[var(--border-strong)] hover:border-[var(--accent-secondary)] hover:text-[var(--accent-secondary)]'
            }`}
          >
            <Unlock className={isLegacy ? 'w-4 h-4 shrink-0' : 'w-3 h-3 shrink-0'} />
            <span>{isLegacy ? 'Abrir Caja del Día' : 'Abrir Turno'}</span>
          </button>

          <button
            type="button"
            onClick={onCloseShift}
            title={
              isShiftOpen
                ? 'Ir al cierre para cerrar el turno / jornada actual'
                : 'No hay un turno abierto para cerrar'
            }
            className={`bizu-hud-bevel inline-flex items-center gap-1.5 font-bold tracking-wide transition-colors whitespace-nowrap cursor-pointer ${
              isLegacy ? 'px-4 py-2 text-sm' : 'px-2.5 py-1 text-[11px]'
            } ${
              isShiftOpen
                ? 'bg-[var(--status-danger-bg)] text-[var(--status-danger)] border border-[var(--status-danger-border)] hover:brightness-95'
                : 'bg-[var(--bg-subtle)]/60 text-[var(--text-muted)] border border-[var(--border-subtle)] hover:border-[var(--status-danger-border)] hover:text-[var(--status-danger)]'
            }`}
          >
            <Lock className={isLegacy ? 'w-4 h-4 shrink-0' : 'w-3 h-3 shrink-0'} />
            <span>{isLegacy ? 'Cerrar Caja' : 'Cerrar Turno'}</span>
          </button>
        </div>
      </div>

      {/* Grouped Modules — responsive 2-col mobile, 4-col tablet, full desktop grid with zero overlap */}
      <nav
        aria-label="Menú principal de módulos"
        className={`w-full mx-auto ${
          isLegacy ? 'max-w-[1220px] space-y-5' : 'max-w-[1220px] space-y-4 sm:space-y-4'
        }`}
      >
        {groups.map((group) => (
          <section key={group.id} className={isLegacy ? 'space-y-2.5' : 'space-y-2'}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-0.5">
              <h2
                className={
                  isLegacy
                    ? 'font-display text-base sm:text-lg font-bold text-[#0F172A]'
                    : 'font-display text-[11px] sm:text-xs font-bold uppercase tracking-[0.14em] text-[var(--accent-secondary)]'
                }
              >
                {isLegacy ? group.legacyTitle : group.title}
              </h2>
              {!isLegacy && (
                <span className="hidden sm:inline text-[11px] text-[var(--text-muted)]">
                  {group.subtitle}
                </span>
              )}
            </div>

            <div
              className={
                isLegacy
                  ? group.tiles.length >= 8
                    ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3'
                    : group.tiles.length > 6
                      ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-7 gap-3'
                      : 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3'
                  : group.tiles.length >= 8
                    ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-8 gap-2.5'
                    : group.tiles.length > 6
                      ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-7 gap-2.5'
                      : 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5'
              }
            >
              {group.tiles.map((tile) => {
                const Icon = tile.icon;
                const isAllowed = !allowedModules || allowedModules[tile.id] !== false;
                const displayTitle = isLegacy ? tile.legacyTitle : tile.title;
                return (
                  <button
                    key={tile.id}
                    type="button"
                    aria-disabled={!isAllowed}
                    title={!isAllowed ? `Acceso restringido para tu usuario (${displayTitle})` : displayTitle}
                    onClick={() => {
                      if (!isAllowed) {
                        onRestrictedClick?.(tile.id, displayTitle);
                        return;
                      }
                      if (tile.id === 'sucursal') {
                        onLockBranch();
                      } else {
                        onSelectSection(tile.id);
                      }
                    }}
                    className={`bizu-menu-tile group w-full flex flex-col items-center justify-between text-center cursor-pointer min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-secondary)] ${
                      isLegacy
                        ? 'min-h-[126px] p-3.5 gap-2'
                        : 'min-h-[104px] sm:min-h-[116px] lg:min-h-[122px] p-2.5 gap-1.5'
                    } ${!isAllowed ? 'opacity-45 grayscale-[45%]' : ''}`}
                  >
                    {/* Top Slot Number / Counter / Lock */}
                    {isLegacy ? (
                      <div className="w-full flex items-center justify-end min-h-[18px] shrink-0">
                        {!isAllowed ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 leading-none">
                            <Lock className="w-3 h-3" />
                            Bloqueado
                          </span>
                        ) : tile.counter !== undefined ? (
                          <span className="font-mono-num text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#1D4ED8] text-white leading-none">
                            {tile.counter}
                          </span>
                        ) : null}
                      </div>
                    ) : (
                      <div className="w-full flex items-center justify-between gap-1 px-0.5 shrink-0">
                        <span className="font-mono-num text-[10px] font-semibold tracking-widest text-[var(--accent-primary)] group-hover:text-[var(--accent-secondary)] transition-colors leading-none">
                          {tile.index}
                        </span>
                        {!isAllowed ? (
                          <Lock className="w-3 h-3 text-[var(--status-danger)]" />
                        ) : tile.counter !== undefined ? (
                          <span className="font-mono-num text-[10px] font-bold px-1.5 py-0.5 rounded-sm bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] leading-none">
                            {tile.counter}
                          </span>
                        ) : (
                          <span
                            aria-hidden="true"
                            className="w-1.5 h-1.5 border-t border-r border-[var(--accent-primary)]/60 group-hover:border-[var(--accent-secondary)] transition-colors"
                          />
                        )}
                      </div>
                    )}

                    {/* Proportional Icon */}
                    <div className="flex-1 w-full flex items-center justify-center py-0.5 shrink-0">
                      <Icon
                        className={
                          isLegacy
                            ? 'w-10 h-10 text-[#1D4ED8]'
                            : 'w-[34px] h-[34px] sm:w-[40px] sm:h-[40px] lg:w-[42px] lg:h-[42px] text-[var(--text-primary)] transition-transform duration-200 ease-out group-hover:scale-105'
                        }
                      />
                    </div>

                    {/* Clear Module Label (+ Plain-Language Hint in Skin Legacy) */}
                    <div className="w-full shrink-0 px-0.5">
                      <span
                        className={
                          isLegacy
                            ? 'block font-display text-sm font-bold text-[#0F172A] leading-snug break-words'
                            : 'block font-display text-[11px] sm:text-xs font-bold tracking-wide text-[var(--text-primary)] group-hover:text-[var(--accent-secondary)] transition-colors leading-snug line-clamp-2 break-words'
                        }
                      >
                        {displayTitle}
                      </span>
                      {isLegacy && (
                        <span className="block text-[11px] text-[#475569] leading-snug mt-0.5">
                          {!isAllowed ? 'Sin permiso de acceso' : tile.legacyHint}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </nav>
    </div>
  );
});
