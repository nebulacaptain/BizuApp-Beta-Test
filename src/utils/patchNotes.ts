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
    date: '2026-12-31',
    title: 'Pago dividido (multipago), blindaje contable/offline y ajustes de interfaz',
    changes: [
      {
        kind: 'improved',
        text: 'POS: el modo Mixto ahora aparece directo en la barra lateral y en el modal de cobro, permite combinar 2 o más métodos (Tarjeta, Efectivo, Transferencia, Cupón u Otros), calcula automáticamente el restante y también el cambio si una parte es en efectivo.',
      },
      {
        kind: 'added',
        text: 'Entradas y Salidas (Caja): nueva opción Mixto para dividir una venta en varios métodos de pago con guardado atómico en lote (o en cola offline) para evitar registros a medias.',
      },
      {
        kind: 'improved',
        text: 'Contabilidad y folios: el Total Día ya no duplica el efectivo arrastrado del checkpoint de Turno 1 a Turno 2, y el generador de folios ignora sufijos divididos (-A/-B/-P1) y folios offline para evitar repetidos.',
      },
      {
        kind: 'improved',
        text: 'Modo Offline POS: las ventas sin internet ahora sí disparan cajón de dinero y comanderas LAN al instante, y al reconectar descuentan automáticamente stock, recetas y Kardex.',
      },
      {
        kind: 'improved',
        text: 'Interfaz PC, Tablet y Móvil: corregido el carrito pegajoso del POS bajo la barra superior, botones de pago en Entradas y Salidas, barra superior en tablet, calendario sin desbordes en móvil, toasts sin traslape con actualizaciones y cierre de modales con Escape.',
      },
      {
        kind: 'improved',
        text: 'Seguridad de acceso: modales de PIN y cambio de operador ahora siempre quedan por encima de cualquier ventana activa, con bloqueo temporal tras 5 intentos fallidos también al cambiar de operador.',
      },
      {
        kind: 'added',
        text: 'Configuración → Sugerencias: nuevo buzón con formulario para reportar ideas o errores, bandeja central del creador en Firebase con seguimiento de estado/respuestas y soporte listo para enviar copia automática por correo.',
      },
    ],
  },
  {
    version: '1.0.2',
    date: '2026-12-30',
    title: 'Comanda persistente, calibración 80mm, checkpoint de Turno 1, Libreta unificada y calendario en Caja',
    changes: [
      {
        kind: 'improved',
        text: 'La comanda actual del POS se mantiene viva en memoria y por mesa al cambiar de pestaña, sin perder productos ni notas en curso.',
      },
      {
        kind: 'added',
        text: 'Calibración de impresora térmica 80mm/58mm en Diseño de Tickets (ancho imprimible en mm, desplazamiento horizontal y alineación a la izquierda sin recortes ni escalado).',
      },
      {
        kind: 'added',
        text: 'Checkpoint de Turno 1 en Corte de Caja: registra el conteo real, imprime ticket parcial de Turno 1 y pasa automáticamente a Turno 2 manteniendo la jornada abierta.',
      },
      {
        kind: 'changed',
        text: 'Libreta del Día en modo "Ambos" ahora consolida Turno 1 + Turno 2 en una sola cuenta y una sola hoja (cierre, comandas y captura PNG).',
      },
      {
        kind: 'changed',
        text: 'Entradas y Salidas ahora incluye selector de fecha por calendario interactivo en lugar de lista desplegable.',
      },
      {
        kind: 'improved',
        text: 'Consolidado del día (Turno 1 vs Turno 2) en Corte de Caja ahora desglosa las ventas por tipo de pago (Efectivo, Tarjeta, Transferencia y otros).',
      },
      {
        kind: 'added',
        text: 'Logo personalizable en el ticket del cliente: mayor tamaño (hasta 220 px), control de opacidad (5% a 100%) y modo de posición libre arrastrable tipo marca de agua en vista previa, impresión y copia de imagen.',
      },
    ],
  },
  {
    version: '1.0.1',
    date: '2026-12-29',
    title: 'Tickets sin QR XML/PDF, borrador persistente en POS e impresión térmica nítida',
    changes: [
      {
        kind: 'removed',
        text: 'Se eliminó por completo el código QR de Autofactura (XML/PDF) de los tickets y de su exportación como imagen.',
      },
      {
        kind: 'improved',
        text: 'La orden en curso del POS ahora se conserva automáticamente al cambiar a otras pestañas y solo se borra al cobrar, guardar cuenta o vaciar el carrito.',
      },
      {
        kind: 'improved',
        text: 'Impresión térmica optimizada en negro sólido 100% (sin tramado gris) y tipografía más legible y gruesa en encabezados, productos, extras y notas.',
      },
    ],
  },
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
