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
  IconCorte,
  IconCotizaciones,
  IconCreditos,
  IconDelivery,
  IconEstadisticas,
  IconFacturacion,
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
  | 'corte'
  | 'notebook'
  | 'cierre'
  | 'base'
  | 'config';

interface MenuTileDef {
  id: WorkspaceSectionId | 'sucursal';
  title: string;
  legacyTitle: string;
  legacyHint: string;
  icon: React.ComponentType<{ className?: string }>;
  requiresCut?: boolean;
  counter?: number;
  shortcut?: string;
}

interface MenuGroupDef {
  id: string;
  title: string;
  legacyTitle: string;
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
      title: 'Operación y venta',
      legacyTitle: 'Ventas y cobro diario',
      tiles: [
        {
          id: 'caja',
          title: 'Entradas y salidas',
          legacyTitle: 'Dinero en caja',
          legacyHint: 'Entradas y retiros',
          icon: IconCaja,
          shortcut: 'Alt+1',
        },
        {
          id: 'pos',
          title: 'POS',
          legacyTitle: 'POS',
          legacyHint: 'Cobro rápido',
          icon: IconPos,
          counter: openAccountsCount > 0 ? openAccountsCount : undefined,
          shortcut: 'Alt+2',
        },
        {
          id: 'mesas',
          title: 'Mapa de mesas',
          legacyTitle: 'Plano de mesas',
          legacyHint: 'Salón y barra',
          icon: IconMesas,
          counter: occupiedTablesCount > 0 ? occupiedTablesCount : undefined,
          shortcut: 'Alt+3',
        },
        {
          id: 'delivery',
          title: 'Pedidos delivery',
          legacyTitle: 'Apps delivery',
          legacyHint: 'Uber Eats, Rappi y DiDi',
          icon: IconDelivery,
          counter: pendingDeliveryCount > 0 ? pendingDeliveryCount : undefined,
          shortcut: 'Alt+4',
        },
        {
          id: 'cotizaciones',
          title: 'Cotizaciones',
          legacyTitle: 'Cotizaciones',
          legacyHint: 'Presupuestos',
          icon: IconCotizaciones,
          counter: quotesCount > 0 ? quotesCount : undefined,
          shortcut: 'Alt+5',
        },
        {
          id: 'lealtad',
          title: 'Clientes CRM y promos',
          legacyTitle: 'Clientes y promos',
          legacyHint: 'CRM 360°, puntos y promos',
          icon: IconLealtad,
          counter: activePromosCount > 0 ? activePromosCount : undefined,
          shortcut: 'Alt+0',
        },
      ],
    },
    {
      id: 'control',
      title: 'Control de caja y reportes',
      legacyTitle: 'Caja y reportes',
      tiles: [
        {
          id: 'corte',
          title: 'Corte por turno',
          legacyTitle: 'Contar dinero',
          legacyHint: 'Turno 1 y 2',
          icon: IconCorte,
          requiresCut: true,
        },
        {
          id: 'cierre',
          title: 'Cierre y ticket',
          legacyTitle: 'Cerrar el día',
          legacyHint: 'Corte final',
          icon: IconCierre,
          requiresCut: true,
        },
        {
          id: 'notebook',
          title: 'Modo notebook',
          legacyTitle: 'Libreta del día',
          legacyHint: 'Hoja de cuaderno',
          icon: IconNotebook,
        },
        {
          id: 'estadisticas',
          title: 'Estadísticas',
          legacyTitle: 'Reportes y gráficas',
          legacyHint: 'Ventas y auditoría',
          icon: IconEstadisticas,
        },
        {
          id: 'preparacion',
          title: 'Cocina y recetas',
          legacyTitle: 'Cocina y recetas',
          legacyHint: 'Monitor y recetario',
          icon: IconPreparacion,
          counter: pendingPrepCount > 0 ? pendingPrepCount : undefined,
          shortcut: 'Alt+6',
        },
        {
          id: 'facturacion',
          title: 'Facturación SAT',
          legacyTitle: 'Facturas SAT',
          legacyHint: 'CFDI 4.0',
          icon: IconFacturacion,
          counter: pendingCfdiCount > 0 ? pendingCfdiCount : undefined,
          shortcut: 'Alt+7',
        },
      ],
    },
    {
      id: 'admin',
      title: 'Administración',
      legacyTitle: 'Inventario, personal y negocio',
      tiles: [
        {
          id: 'historial',
          title: 'Jornadas e historial',
          legacyTitle: 'Días anteriores',
          legacyHint: 'Fechas pasadas',
          icon: IconHistorial,
        },
        {
          id: 'creditos',
          title: 'Créditos y fiados',
          legacyTitle: 'Cuentas por cobrar',
          legacyHint: 'Saldos pendientes',
          icon: IconCreditos,
          counter: pendingReceivablesCount > 0 ? pendingReceivablesCount : undefined,
          shortcut: 'Alt+8',
        },
        {
          id: 'inventario',
          title: 'Inventario',
          legacyTitle: 'Inventario y compras',
          legacyHint: 'Stock y proveedores',
          icon: IconInventario,
          counter: lowStockCount > 0 ? lowStockCount : undefined,
          shortcut: 'Alt+9',
        },
        {
          id: 'personal',
          title: 'Personal y nómina',
          legacyTitle: 'Personal y nómina',
          legacyHint: 'Checador, expediente y nómina',
          icon: IconPersonal,
          counter: clockedInCount > 0 ? clockedInCount : undefined,
        },
        {
          id: 'multisucursal',
          title: 'Multi-sucursal',
          legacyTitle: 'Todas las tiendas',
          legacyHint: 'Resumen consolidado',
          icon: IconMultiSucursal,
          counter: branchesCount > 1 ? branchesCount : undefined,
        },
        {
          id: 'base',
          title: 'Base de datos',
          legacyTitle: 'Catálogo y datos',
          legacyHint: 'Productos y clientes',
          icon: IconBaseDatos,
        },
        {
          id: 'sucursal',
          title: 'Cambiar sucursal',
          legacyTitle: 'Cambiar de tienda',
          legacyHint: 'Elegir otra sucursal',
          icon: IconSucursal,
        },
      ],
    },
  ];

  return (
    <div className={isLegacy ? 'flex flex-col gap-5' : 'flex flex-col gap-4'}>
      {/* Slim contextual status bar right below top bar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pb-3 border-b ${
          isLegacy
            ? 'border-[#CBD5E1] bg-white px-4 py-3 rounded-xl border'
            : 'border-[var(--border-subtle)]'
        }`}
      >
        <div
          className={`flex flex-wrap items-center gap-x-4 gap-y-1 min-w-0 ${
            isLegacy ? 'text-sm sm:text-base' : 'text-xs sm:text-sm'
          }`}
        >
          <span className="font-display font-medium text-[var(--text-primary)] truncate max-w-[180px] sm:max-w-none">
            {activeBranch.name}
          </span>
          {activeCut ? (
            <>
              <span className="tabular-nums text-[var(--text-secondary)]">
                {formatDateShortEs(activeCut.date)}
              </span>
              <span
                className={
                  activeCut.status === 'cerrado'
                    ? 'text-[var(--status-danger)] font-medium'
                    : 'text-[var(--status-ok)] font-medium'
                }
              >
                {activeCut.status === 'cerrado'
                  ? isLegacy
                    ? 'Caja cerrada'
                    : 'Cerrada'
                  : isLegacy
                    ? 'Caja abierta'
                    : 'Abierta'}
              </span>
              {openAccountsCount > 0 && (
                <span className="tabular-nums font-medium text-[var(--accent-primary)]">
                  {openAccountsCount} {sector.openAccountsLabel.toLowerCase()}
                </span>
              )}
              {lowStockCount > 0 && (
                <span className="tabular-nums font-medium text-[var(--status-warn)]">
                  {lowStockCount} con stock bajo
                </span>
              )}
            </>
          ) : (
            <span className="text-[var(--text-muted)]">
              Sin jornada abierta
            </span>
          )}
        </div>

        {/* Compact Open / Close Shift controls */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenShift}
            title="Iniciar o abrir un nuevo turno / jornada"
            className={`bizu-hud-bevel inline-flex items-center gap-1.5 font-medium transition-colors whitespace-nowrap cursor-pointer ${
              isLegacy ? 'px-4 py-2 text-sm' : 'px-3 py-1.5 text-xs'
            } ${
              !isShiftOpen
                ? 'bizu-btn-primary'
                : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-strong)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <Unlock className={isLegacy ? 'w-4 h-4 shrink-0' : 'w-3.5 h-3.5 shrink-0'} />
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
            className={`bizu-hud-bevel inline-flex items-center gap-1.5 font-medium transition-colors whitespace-nowrap cursor-pointer ${
              isLegacy ? 'px-4 py-2 text-sm' : 'px-3 py-1.5 text-xs'
            } ${
              isShiftOpen
                ? 'bg-[var(--status-danger-bg)] text-[var(--status-danger)] border border-[var(--status-danger-border)] hover:brightness-95'
                : 'bg-[var(--bg-subtle)] text-[var(--text-muted)] border border-[var(--border-subtle)] hover:border-[var(--status-danger-border)] hover:text-[var(--status-danger)]'
            }`}
          >
            <Lock className={isLegacy ? 'w-4 h-4 shrink-0' : 'w-3.5 h-3.5 shrink-0'} />
            <span>{isLegacy ? 'Cerrar Caja' : 'Cerrar Turno'}</span>
          </button>
        </div>
      </div>

      {/* Grouped Modules — responsive 2-col mobile, 4-col tablet, full desktop grid with zero overlap */}
      <nav
        aria-label="Menú principal de módulos"
        className={`w-full mx-auto max-w-[1220px] ${
          isLegacy ? 'space-y-5' : 'space-y-6'
        }`}
      >
        {groups.map((group) => (
          <section key={group.id} className="space-y-3">
            <div className="px-0.5">
              <h2
                className={
                  isLegacy
                    ? 'font-display text-base font-semibold text-[#0F172A]'
                    : 'font-display text-xs sm:text-sm font-medium text-[var(--text-secondary)]'
                }
              >
                {isLegacy ? group.legacyTitle : group.title}
              </h2>
            </div>

            <div
              className={
                group.tiles.length > 6
                  ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-7 gap-3'
                  : 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3'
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
                    title={
                      !isAllowed
                        ? `Acceso restringido (${displayTitle})`
                        : tile.shortcut
                          ? `${displayTitle} (${tile.shortcut})`
                          : displayTitle
                    }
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
                    className={`bizu-menu-tile group w-full flex flex-col items-center justify-between text-center cursor-pointer min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)] ${
                      isLegacy
                        ? 'min-h-[124px] p-4 gap-2'
                        : 'min-h-[108px] sm:min-h-[116px] lg:min-h-[120px] p-3 gap-2'
                    } ${!isAllowed ? 'opacity-45 grayscale-[45%]' : ''}`}
                  >
                    {/* Desktop keycap shortcut (left) + Conditional Counter or Restricted Lock (right) */}
                    <div className="w-full flex items-center justify-between gap-1 min-h-[18px] shrink-0">
                      <span className="inline-flex items-center">
                        {!isLegacy && tile.shortcut ? (
                          <kbd className="bizu-keycap hidden sm:inline-flex">
                            {tile.shortcut}
                          </kbd>
                        ) : null}
                      </span>
                      <span className="inline-flex items-center">
                        {!isAllowed ? (
                          <Lock className="w-3.5 h-3.5 text-[var(--status-danger)]" />
                        ) : tile.counter !== undefined ? (
                          <span
                            className={
                              isLegacy
                                ? 'tabular-nums text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#1D4ED8] text-white leading-none'
                                : 'font-mono-num text-xs font-medium text-[var(--accent-primary)] leading-none'
                            }
                          >
                            {tile.counter}
                          </span>
                        ) : null}
                      </span>
                    </div>

                    {/* Icon */}
                    <div className="flex-1 w-full flex items-center justify-center py-0.5 shrink-0">
                      <Icon
                        className={
                          isLegacy
                            ? 'w-9 h-9 text-[#1D4ED8]'
                            : 'w-7 h-7 sm:w-8 sm:h-8 text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] transition-colors'
                        }
                      />
                    </div>

                    {/* Label */}
                    <div className="w-full shrink-0 px-0.5">
                      <span
                        className={
                          isLegacy
                            ? 'block font-display text-sm font-semibold text-[#0F172A] leading-snug break-words'
                            : 'block font-display text-xs font-medium text-[var(--text-primary)] leading-snug line-clamp-2 break-words'
                        }
                      >
                        {displayTitle}
                      </span>
                      {isLegacy && (
                        <span className="block text-[11px] text-[#475569] leading-snug mt-0.5">
                          {!isAllowed ? 'Sin permiso' : tile.legacyHint}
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
