export type PatchChangeKind = 'added' | 'changed' | 'improved' | 'removed';

export interface PatchChangeItem {
  kind: PatchChangeKind;
  text: string;
}

export interface PatchNoteRelease {
  version: string;
  date: string;
  title: string;
  changes: PatchChangeItem[];
}

export const MAX_PATCH_BEFORE_MINOR_BUMP = 15;

export const PATCH_CHANGE_LABELS: Record<PatchChangeKind, string> = {
  added: 'Añadido',
  changed: 'Cambiado',
  improved: 'Mejorado',
  removed: 'Eliminado',
};

/**
 * Rolling version cadence for POS & Data GitHub releases:
 * 1.0.0 -> 1.0.1 -> ... -> 1.0.15 -> 1.1.0 -> 1.1.1 -> ... -> 1.1.15 -> 1.2.0
 */
export function getNextPatchVersion(currentVersion: string): string {
  const clean = currentVersion.trim().replace(/^v/i, '').split('-')[0];
  const parts = clean.split('.').map((n) => Number.parseInt(n, 10));
  const major = Number.isFinite(parts[0]) && parts[0] >= 0 ? parts[0] : 1;
  const minor = Number.isFinite(parts[1]) && parts[1] >= 0 ? parts[1] : 0;
  const patch = Number.isFinite(parts[2]) && parts[2] >= 0 ? parts[2] : 0;

  if (patch >= MAX_PATCH_BEFORE_MINOR_BUMP) {
    return `${major}.${minor + 1}.0`;
  }
  return `${major}.${minor}.${patch + 1}`;
}

export const PATCH_NOTES: PatchNoteRelease[] = [
  {
    version: '1.0.3',
    date: '2026-12-28',
    title: 'Reinicio de auditoría antifraude para dueño y administrador',
    changes: [
      {
        kind: 'added',
        text: 'Botón "Reiniciar auditoría" en Estadísticas → Auditoría / Antifraude (exclusivo para Dueño o Administrador con confirmación de PIN).',
      },
      {
        kind: 'added',
        text: 'Opciones separadas para limpiar solo la lista de la sucursal actual o reiniciar toda la base de datos de auditoría.',
      },
    ],
  },
  {
    version: '1.0.2',
    date: '2026-12-28',
    title: 'Actualización directa en Windows sin abrir GitHub',
    changes: [
      {
        kind: 'added',
        text: 'Descarga directa del instalador dentro del programa en Windows con barra de progreso en vivo y botón para cancelar.',
      },
      {
        kind: 'improved',
        text: 'Al terminar la descarga, la app verifica el instalador, se cierra automáticamente y abre el asistente de actualización sin abrir el navegador.',
      },
    ],
  },
  {
    version: '1.0.1',
    date: '2026-12-27',
    title: 'Ticket de salidas, calendario de historial y restock masivo',
    changes: [
      {
        kind: 'changed',
        text: 'Ticket de cierre: "Detalle de compras" ahora es "Detalle de salidas" e incluye compras, retiros y depósitos.',
      },
      {
        kind: 'added',
        text: 'Historial con ícono de calendario en Cierre y Modo Notebook para consultar y reimprimir resúmenes de días anteriores.',
      },
      {
        kind: 'added',
        text: 'Botón "Restockear todo a 100" en Inventario y Proveedores para llevar todo el inventario con menos de 100 unidades a 100 de una sola vez.',
      },
      {
        kind: 'removed',
        text: 'Se eliminó el aviso y contador de stock bajo de la pantalla de inicio.',
      },
      {
        kind: 'added',
        text: 'Nueva pestaña "Notas del parche" en Configuración con control de versiones (1.0.1 a 1.0.15 y salto a 1.1.0).',
      },
    ],
  },
  {
    version: '1.0.0',
    date: '2026-12-26',
    title: 'Lanzamiento base multiplataforma',
    changes: [
      {
        kind: 'added',
        text: 'POS, comandas, turnos, cierre de caja, tickets térmicos 58/80mm, Modo Notebook e inventario con Kardex.',
      },
      {
        kind: 'added',
        text: 'Multi-sucursal con PIN por tienda, base de datos editable por categoría y sincronización Web, Windows y Android.',
      },
      {
        kind: 'improved',
        text: 'Auditoría de reglas Firestore, permisos por rol y cola offline para operación prolongada.',
      },
    ],
  },
];
