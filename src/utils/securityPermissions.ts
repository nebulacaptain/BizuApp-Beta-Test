import type { Employee, OperatorRole } from '../types/bizu';
import { OPERATOR_ROLE_LABELS } from '../types/bizu';

export type HomePermissionKey =
  | 'caja'
  | 'pos'
  | 'mesas'
  | 'delivery'
  | 'cotizaciones'
  | 'comandas'
  | 'gastos'
  | 'lealtad'
  | 'corte'
  | 'cierre'
  | 'notebook'
  | 'estadisticas'
  | 'kds'
  | 'preparacion'
  | 'facturacion'
  | 'multisucursal'
  | 'historial'
  | 'creditos'
  | 'inventario'
  | 'personal'
  | 'base'
  | 'sucursal'
  | 'open_close_shift'
  | 'config';

export interface HomePermissionMeta {
  id: HomePermissionKey;
  group: 'Operación y Venta' | 'Control de Caja y Reportes' | 'Administración' | 'Caja y Sistema';
  label: string;
  description: string;
}

export const HOME_PERMISSION_CATALOG: HomePermissionMeta[] = [
  // Operación y Venta
  {
    id: 'caja',
    group: 'Operación y Venta',
    label: '01 · Entradas y Salidas',
    description: 'Registrar entradas directas, reposiciones y movimientos de caja.',
  },
  {
    id: 'pos',
    group: 'Operación y Venta',
    label: '02 · POS',
    description: 'Cobro rápido y directo, cuentas abiertas e impresión de tickets.',
  },
  {
    id: 'mesas',
    group: 'Operación y Venta',
    label: '03 · Mapa de Mesas',
    description: 'Plano interactivo de salón, zonas, estados, dividir, juntar y transferir cuentas.',
  },
  {
    id: 'delivery',
    group: 'Operación y Venta',
    label: '04 · Pedidos Delivery',
    description: 'Recibir y cobrar pedidos de Uber Eats, Rappi y DiDi Food con cálculo de comisión.',
  },
  {
    id: 'cotizaciones',
    group: 'Operación y Venta',
    label: '03 · Cotizaciones',
    description: 'Crear presupuestos, enviar por WhatsApp y convertir a POS.',
  },
  {
    id: 'comandas',
    group: 'Operación y Venta',
    label: '04 · Lista de Ventas / Comandas',
    description: 'Consultar ventas del turno y gestionar devoluciones de tickets.',
  },
  {
    id: 'gastos',
    group: 'Operación y Venta',
    label: '05 · Compras y Gastos',
    description: 'Registrar salidas de efectivo, compras de insumos y comprobantes.',
  },
  {
    id: 'lealtad',
    group: 'Operación y Venta',
    label: '06 · Lealtad y Promos',
    description: 'Administrar puntos, promociones, descuentos y devoluciones.',
  },
  // Control de Caja y Reportes
  {
    id: 'corte',
    group: 'Control de Caja y Reportes',
    label: '07 · Corte por Turno',
    description: 'Contar efectivo, revisar arqueos y registrar retiros parciales.',
  },
  {
    id: 'cierre',
    group: 'Control de Caja y Reportes',
    label: '08 · Cierre y Ticket',
    description: 'Validar el cierre final del día e imprimir el ticket de corte.',
  },
  {
    id: 'notebook',
    group: 'Control de Caja y Reportes',
    label: '09 · Modo Notebook',
    description: 'Ver la libreta diaria de ventas y gastos lista para compartir.',
  },
  {
    id: 'estadisticas',
    group: 'Control de Caja y Reportes',
    label: '10 · Estadísticas',
    description: 'Ver gráficas de ventas, utilidades y rendimiento financiero.',
  },
  {
    id: 'kds',
    group: 'Control de Caja y Reportes',
    label: '11 · Monitor KDS Cocina/Barra',
    description: 'Pantalla horizontal en tiempo real con semáforo de tiempos y alertas al POS.',
  },
  {
    id: 'preparacion',
    group: 'Control de Caja y Reportes',
    label: '12 · Cocina y Recetas',
    description: 'Ver historial de comandas y recetario visual de platillos.',
  },
  {
    id: 'facturacion',
    group: 'Control de Caja y Reportes',
    label: '12 · Facturación SAT (CFDI 4.0)',
    description: 'Generar solicitudes de factura CFDI 4.0, exportar JSON y registrar UUID.',
  },
  // Administración
  {
    id: 'historial',
    group: 'Administración',
    label: '13 · Jornadas / Historial',
    description: 'Consultar días anteriores, exportar Excel o reabrir jornadas.',
  },
  {
    id: 'creditos',
    group: 'Administración',
    label: '14 · Créditos y Fiados',
    description: 'Ver cuentas por cobrar, registrar abonos y enviar recordatorios.',
  },
  {
    id: 'inventario',
    group: 'Administración',
    label: '15 · Inventario / Stock',
    description: 'Ajustar existencias, mermas y órdenes de compra a proveedores.',
  },
  {
    id: 'personal',
    group: 'Administración',
    label: '16 · Personal y Propinas',
    description: 'Checador de asistencia (PIN y huella USB) y reparto de propinas.',
  },
  {
    id: 'multisucursal',
    group: 'Administración',
    label: '17 · Multi-Sucursal',
    description: 'Ver resumen consolidado de todas las sucursales del negocio.',
  },
  {
    id: 'base',
    group: 'Administración',
    label: '18 · Base de Datos',
    description: 'Editar catálogo de productos, clientes, empleados y respaldos.',
  },
  {
    id: 'sucursal',
    group: 'Administración',
    label: '19 · Cambiar Sucursal',
    description: 'Bloquear la sucursal actual y cambiar a otra tienda.',
  },
  // Caja y Sistema
  {
    id: 'open_close_shift',
    group: 'Caja y Sistema',
    label: 'Abrir / Cerrar Caja del Día',
    description: 'Permite usar los botones superiores de abrir turno y cerrar caja.',
  },
  {
    id: 'config',
    group: 'Caja y Sistema',
    label: 'Configuración General',
    description: 'Acceder a apariencia, tickets e impresora (Seguridad siempre es solo Dueño).',
  },
];

export const ALL_HOME_PERMISSION_KEYS: HomePermissionKey[] = HOME_PERMISSION_CATALOG.map((m) => m.id);

export type ModulePermissionsMap = Record<HomePermissionKey, boolean>;

export function buildAllPermissions(value: boolean): ModulePermissionsMap {
  const out = {} as ModulePermissionsMap;
  for (const key of ALL_HOME_PERMISSION_KEYS) {
    out[key] = value;
  }
  return out;
}

export const DEFAULT_ENCARGADO_PERMISSIONS: ModulePermissionsMap = {
  caja: true,
  pos: true,
  mesas: true,
  delivery: true,
  cotizaciones: true,
  comandas: true,
  gastos: true,
  lealtad: true,
  corte: true,
  cierre: true,
  notebook: true,
  estadisticas: true,
  kds: true,
  preparacion: true,
  facturacion: true,
  multisucursal: false,
  historial: true,
  creditos: true,
  inventario: true,
  personal: true,
  base: true,
  sucursal: true,
  open_close_shift: true,
  config: false,
};

export const DEFAULT_CAJERO_PERMISSIONS: ModulePermissionsMap = {
  caja: true,
  pos: true,
  mesas: true,
  delivery: true,
  cotizaciones: true,
  comandas: true,
  gastos: true,
  lealtad: true,
  corte: true,
  cierre: false,
  notebook: true,
  estadisticas: false,
  kds: true,
  preparacion: true,
  facturacion: false,
  multisucursal: false,
  historial: false,
  creditos: false,
  inventario: false,
  personal: true,
  base: false,
  sucursal: false,
  open_close_shift: true,
  config: false,
};

export interface CustomRoleDef {
  id: string;
  name: string;
  description: string;
  baseLevel: 'encargado' | 'cajero';
  permissions: ModulePermissionsMap;
}

export interface RolePermissionsMap {
  encargado: ModulePermissionsMap;
  cajero: ModulePermissionsMap;
}

export interface EmployeeCustomPermissions {
  useCustom: boolean;
  customRoleId?: string;
  modules: ModulePermissionsMap;
}

export interface SecuritySettingsRecord {
  ownerId: string;
  ownerPasscodeSalt?: string;
  ownerPasscodeHash?: string;
  requireUserSelectOnUnlock: boolean;
  rolePermissions: RolePermissionsMap;
  customRoles: CustomRoleDef[];
  employeePermissions: Record<string, EmployeeCustomPermissions>;
}

export interface ActiveOperatorSession {
  type: 'owner' | 'employee';
  employeeId?: string;
  name: string;
  role: OperatorRole;
}

export function createDefaultSecuritySettings(ownerId: string): SecuritySettingsRecord {
  return {
    ownerId,
    requireUserSelectOnUnlock: false,
    rolePermissions: {
      encargado: { ...DEFAULT_ENCARGADO_PERMISSIONS },
      cajero: { ...DEFAULT_CAJERO_PERMISSIONS },
    },
    customRoles: [],
    employeePermissions: {},
  };
}

export function sanitizeModulePermissions(
  raw: unknown,
  fallback: ModulePermissionsMap,
): ModulePermissionsMap {
  const out: ModulePermissionsMap = { ...fallback };
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    for (const key of ALL_HOME_PERMISSION_KEYS) {
      if (typeof obj[key] === 'boolean') {
        out[key] = obj[key] as boolean;
      }
    }
  }
  return out;
}

export function serializeRolePermissionsPayload(settings: SecuritySettingsRecord): string {
  return JSON.stringify({
    encargado: settings.rolePermissions.encargado,
    cajero: settings.rolePermissions.cajero,
    customRoles: settings.customRoles,
  });
}

export function parseSecuritySettingsRaw(
  ownerId: string,
  data: Record<string, unknown> | undefined | null,
): SecuritySettingsRecord {
  const defaults = createDefaultSecuritySettings(ownerId);
  if (!data) return defaults;

  let rolePermissions: RolePermissionsMap = defaults.rolePermissions;
  const customRoles: CustomRoleDef[] = [];

  if (typeof data.rolePermissionsJson === 'string' && data.rolePermissionsJson.trim()) {
    try {
      const parsed = JSON.parse(data.rolePermissionsJson) as Record<string, unknown>;
      rolePermissions = {
        encargado: sanitizeModulePermissions(parsed?.encargado, DEFAULT_ENCARGADO_PERMISSIONS),
        cajero: sanitizeModulePermissions(parsed?.cajero, DEFAULT_CAJERO_PERMISSIONS),
      };
      if (Array.isArray(parsed?.customRoles)) {
        for (const item of parsed.customRoles) {
          if (!item || typeof item !== 'object') continue;
          const r = item as Record<string, unknown>;
          if (typeof r.id !== 'string' || !r.id.trim() || typeof r.name !== 'string' || !r.name.trim()) {
            continue;
          }
          const baseLevel: 'encargado' | 'cajero' =
            r.baseLevel === 'encargado' ? 'encargado' : 'cajero';
          customRoles.push({
            id: r.id.trim().slice(0, 48),
            name: r.name.trim().slice(0, 48),
            description: typeof r.description === 'string' ? r.description.trim().slice(0, 120) : '',
            baseLevel,
            permissions: sanitizeModulePermissions(
              r.permissions,
              baseLevel === 'encargado' ? DEFAULT_ENCARGADO_PERMISSIONS : DEFAULT_CAJERO_PERMISSIONS
            ),
          });
        }
      }
    } catch {
      // keep defaults
    }
  }

  const employeePermissions: Record<string, EmployeeCustomPermissions> = {};
  if (typeof data.employeePermissionsJson === 'string' && data.employeePermissionsJson.trim()) {
    try {
      const parsed = JSON.parse(data.employeePermissionsJson) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object') {
        for (const [empId, val] of Object.entries(parsed)) {
          if (!val || typeof val !== 'object') continue;
          const entry = val as Record<string, unknown>;
          const customRoleId =
            typeof entry.customRoleId === 'string' && entry.customRoleId.trim()
              ? entry.customRoleId.trim().slice(0, 48)
              : undefined;
          employeePermissions[empId] = {
            useCustom: Boolean(entry.useCustom),
            ...(customRoleId ? { customRoleId } : {}),
            modules: sanitizeModulePermissions(entry.modules, DEFAULT_CAJERO_PERMISSIONS),
          };
        }
      }
    } catch {
      // keep empty
    }
  }

  return {
    ownerId,
    ownerPasscodeSalt:
      typeof data.ownerPasscodeSalt === 'string' && data.ownerPasscodeSalt ? data.ownerPasscodeSalt : undefined,
    ownerPasscodeHash:
      typeof data.ownerPasscodeHash === 'string' && data.ownerPasscodeHash ? data.ownerPasscodeHash : undefined,
    requireUserSelectOnUnlock: Boolean(data.requireUserSelectOnUnlock),
    rolePermissions,
    customRoles,
    employeePermissions,
  };
}

export function getEmployeeCustomRole(
  employeeId: string | undefined,
  settings: SecuritySettingsRecord
): CustomRoleDef | null {
  if (!employeeId) return null;
  const customRoleId = settings.employeePermissions[employeeId]?.customRoleId;
  if (!customRoleId) return null;
  return settings.customRoles.find((r) => r.id === customRoleId) ?? null;
}

export function getEmployeeRoleDisplayName(
  emp: Employee,
  settings: SecuritySettingsRecord
): string {
  if (emp.accessRole === 'dueno') return OPERATOR_ROLE_LABELS.dueno;
  const customRole = getEmployeeCustomRole(emp.id, settings);
  if (customRole) return customRole.name;
  return OPERATOR_ROLE_LABELS[emp.accessRole ?? 'cajero'];
}

export function getSessionRoleDisplayName(
  session: ActiveOperatorSession,
  settings: SecuritySettingsRecord,
  employees: Employee[]
): string {
  if (session.type === 'owner' || session.role === 'dueno') {
    return OPERATOR_ROLE_LABELS.dueno;
  }
  if (session.employeeId) {
    const customRole = getEmployeeCustomRole(session.employeeId, settings);
    if (customRole) return customRole.name;
    const emp = employees.find((e) => e.id === session.employeeId);
    if (emp) return OPERATOR_ROLE_LABELS[emp.accessRole ?? 'cajero'];
  }
  return OPERATOR_ROLE_LABELS[session.role];
}

export function getEmployeeEffectiveRolePermissions(
  emp: Employee,
  settings: SecuritySettingsRecord
): ModulePermissionsMap {
  if (emp.accessRole === 'dueno') return buildAllPermissions(true);
  const customRole = getEmployeeCustomRole(emp.id, settings);
  if (customRole) return { ...customRole.permissions };
  return emp.accessRole === 'encargado'
    ? { ...settings.rolePermissions.encargado }
    : { ...settings.rolePermissions.cajero };
}

/**
 * Resolves the effective Home Screen & module permissions for the currently active operator.
 * Owner / Dueño ALWAYS retains 100% access so the business owner can never lock themselves out.
 */
export function resolveOperatorPermissions(
  session: ActiveOperatorSession,
  settings: SecuritySettingsRecord,
  employees: Employee[],
): ModulePermissionsMap {
  if (session.type === 'owner' || session.role === 'dueno') {
    return buildAllPermissions(true);
  }

  const matchedEmployee = session.employeeId
    ? employees.find((e) => e.id === session.employeeId)
    : undefined;
  const effectiveRole: OperatorRole = matchedEmployee?.accessRole ?? session.role;

  if (effectiveRole === 'dueno') {
    return buildAllPermissions(true);
  }

  const customRole = getEmployeeCustomRole(session.employeeId, settings);
  const baseRolePerms = customRole
    ? customRole.permissions
    : effectiveRole === 'encargado'
      ? settings.rolePermissions.encargado
      : settings.rolePermissions.cajero;

  if (session.employeeId) {
    const custom = settings.employeePermissions[session.employeeId];
    if (custom?.useCustom) {
      return sanitizeModulePermissions(custom.modules, baseRolePerms);
    }
  }

  return { ...baseRolePerms };
}

export function getHomePermissionLabel(key: HomePermissionKey): string {
  return HOME_PERMISSION_CATALOG.find((m) => m.id === key)?.label ?? key;
}
