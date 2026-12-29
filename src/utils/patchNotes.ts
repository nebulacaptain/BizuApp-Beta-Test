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
    version: '1.0.0',
    date: '2026-12-28',
    title: 'Lanzamiento oficial consolidado v1.0.0',
    changes: [
      {
        kind: 'added',
        text: 'POS completo multi-sucursal (Web, Windows y Android) con comandas, turnos, cierre de caja, tickets térmicos 58/80mm, Modo Notebook, inventario con Kardex y operación offline.',
      },
      {
        kind: 'added',
        text: 'Botón "Copiar imagen" en el preview de tickets térmicos (Cierre, Diseño de Tickets y POS) para pegar y enviar el ticket por WhatsApp, correo u otros medios.',
      },
      {
        kind: 'changed',
        text: 'Ticket de cierre con "Detalle de salidas" limpio (compras, retiros y depósitos) mostrando únicamente concepto y precio total, sin clave GTO ni fecha.',
      },
      {
        kind: 'added',
        text: 'Historial con ícono de calendario en Cierre y Modo Notebook para consultar o reimprimir resúmenes de días anteriores.',
      },
      {
        kind: 'added',
        text: 'Botón "Restockear todo a 100" en Inventario y Proveedores, y pantalla de inicio más limpia sin avisos de stock bajo.',
      },
      {
        kind: 'added',
        text: 'Actualización directa dentro de la app de Windows con barra de progreso, verificación del instalador y botón para cancelar sin abrir el navegador.',
      },
      {
        kind: 'added',
        text: 'Reinicio de auditoría antifraude (lista de sucursal o base completa) para dueño y administrador con confirmación por PIN.',
      },
      {
        kind: 'improved',
        text: 'Control total del POS para el dueño verificado de cada cuenta (reapertura y eliminación de sus propias jornadas cerradas, reembolsos y limpieza) con aislamiento total entre cuentas.',
      },
    ],
  },
];
