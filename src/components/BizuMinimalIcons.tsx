interface IconProps {
  className?: string;
}

/**
 * Logotipo minimalista y futurista de "POSData":
 * Monograma geométrico de alta precisión combinando la "P" de punto de venta
 * con nodos/barras de datos en acento primario y secundario.
 */
export function BizuBrandMark({ className = 'w-8 h-8' }: IconProps) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Marco octogonal técnico minimalista */}
      <path
        d="M11 4.5H29L35.5 11V29L29 35.5H11L4.5 29V11L11 4.5Z"
        stroke="currentColor"
        strokeOpacity="0.28"
        strokeWidth="1.4"
      />

      {/* Columna estructural de la "P" (POS) */}
      <path
        d="M12.5 10.5V29.5"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />

      {/* Arco superior geométrico "P" */}
      <path
        d="M12.5 11H21.2C24.5 11 26.8 13.1 26.8 16.2C26.8 19.3 24.5 21.4 21.2 21.4H12.5"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Barras vectoriales de datos ("Data") en acento primario */}
      <path
        d="M19.5 28.8H29.2"
        stroke="var(--accent-primary)"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M23.5 24.4H29.2"
        stroke="var(--accent-primary)"
        strokeWidth="2.4"
        strokeLinecap="round"
      />

      {/* Nodo de telemetría / pulso en acento secundario */}
      <circle cx="29.2" cy="11.8" r="2.3" fill="var(--accent-secondary)" />
      <circle cx="19.5" cy="16.2" r="1.6" fill="var(--accent-primary)" />
    </svg>
  );
}

export const PosDataBrandMark = BizuBrandMark;

/**
 * Logo provisional elegante para el establecimiento "Café Bisú"
 * (se muestra mientras el usuario no haya subido su propia imagen de logotipo).
 */
export function CafeBisuProvisionalLogo({ className = 'w-9 h-9' }: IconProps) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="2"
        y="2"
        width="36"
        height="36"
        rx="10"
        fill="var(--bg-subtle)"
        stroke="var(--border-strong)"
        strokeWidth="1.4"
      />
      {/* Taza artesanal minimalista */}
      <path
        d="M11 18.5H25.5V24C25.5 27.6 22.6 30.5 19 30.5H17.5C13.9 30.5 11 27.6 11 24V18.5Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        fill="var(--accent-primary-soft)"
      />
      {/* Asa de la taza */}
      <path
        d="M25.5 20H28C29.7 20 31 21.3 31 23C31 24.7 29.7 26 28 26H25.5"
        stroke="var(--accent-primary)"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* Vapor aromático */}
      <path
        d="M15.2 14.5C15.2 12.8 16.5 12.4 16.5 10.7"
        stroke="var(--accent-secondary)"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path
        d="M20.2 14.5C20.2 12.8 21.5 12.4 21.5 10.7"
        stroke="var(--accent-primary)"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      {/* Plato base */}
      <path
        d="M10.5 33H26.5"
        stroke="currentColor"
        strokeOpacity="0.65"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** 01. Entradas y Salidas — Flujo bidireccional de caja */
export function IconCaja({ className = 'w-12 h-12' }: IconProps) {
  return (
    <svg viewBox="5.5 5.5 37 37" fill="none" className={className} aria-hidden="true">
      <rect
        x="7"
        y="9"
        width="34"
        height="30"
        rx="7"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeOpacity="0.88"
      />
      <path
        d="M14 20H32M27.5 15.5L32 20L27.5 24.5"
        stroke="var(--accent-primary)"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M34 29H16M20.5 24.5L16 29L20.5 33.5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** 02. Punto de Venta (POS) — Terminal táctil minimalista */
export function IconPos({ className = 'w-12 h-12' }: IconProps) {
  return (
    <svg viewBox="5.5 5.5 37 37" fill="none" className={className} aria-hidden="true">
      <rect
        x="8"
        y="8"
        width="32"
        height="24"
        rx="5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeOpacity="0.9"
      />
      <rect
        x="13"
        y="13"
        width="8.5"
        height="6.5"
        rx="1.8"
        stroke="var(--accent-primary)"
        strokeWidth="1.6"
        fill="var(--accent-primary-soft)"
      />
      <rect x="24.5" y="13" width="10.5" height="6.5" rx="1.8" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.7" />
      <path d="M13 25H23" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.7" />
      <circle cx="32.5" cy="25" r="2" fill="var(--accent-primary)" />
      <path
        d="M18 32L15.5 39H32.5L30 32"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** 03. Jornadas / Historial — Calendario y línea de tiempo */
export function IconHistorial({ className = 'w-12 h-12' }: IconProps) {
  return (
    <svg viewBox="5.5 5.5 37 37" fill="none" className={className} aria-hidden="true">
      <rect
        x="8"
        y="11"
        width="32"
        height="28"
        rx="6"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeOpacity="0.9"
      />
      <path d="M16 7.5V13.5M32 7.5V13.5" stroke="var(--accent-primary)" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M8 19H40" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.45" />
      <circle cx="17" cy="25.5" r="1.8" fill="var(--accent-primary)" />
      <circle cx="24" cy="25.5" r="1.5" fill="currentColor" fillOpacity="0.55" />
      <circle cx="31" cy="25.5" r="1.5" fill="currentColor" fillOpacity="0.55" />
      <path d="M15.5 32.5H28.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.75" />
    </svg>
  );
}

/** 04. Estadísticas — Barras geométricas y trayectoria */
export function IconEstadisticas({ className = 'w-12 h-12' }: IconProps) {
  return (
    <svg viewBox="5.5 5.5 37 37" fill="none" className={className} aria-hidden="true">
      <path d="M9 38H39" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.55" />
      <rect x="11.5" y="26" width="5.5" height="12" rx="2" stroke="currentColor" strokeWidth="1.6" />
      <rect x="21.25" y="20" width="5.5" height="18" rx="2" stroke="currentColor" strokeWidth="1.6" />
      <rect
        x="31"
        y="13"
        width="5.5"
        height="25"
        rx="2"
        stroke="var(--accent-primary)"
        strokeWidth="1.7"
        fill="var(--accent-primary-soft)"
      />
      <path
        d="M12 19L21 13.5L28 16L36 9"
        stroke="var(--accent-primary)"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** 05. Comandas Detalladas — Lista estructurada de folios */
export function IconComandas({ className = 'w-12 h-12' }: IconProps) {
  return (
    <svg viewBox="5.5 5.5 37 37" fill="none" className={className} aria-hidden="true">
      <rect
        x="11"
        y="7"
        width="26"
        height="34"
        rx="5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeOpacity="0.9"
      />
      <path d="M17 15H31" stroke="var(--accent-primary)" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M17 22H27" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.78" />
      <path d="M17 28.5H24" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.78" />
      <path
        d="M27.5 31.5L30.2 34L35 28.5"
        stroke="var(--accent-primary)"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** 06. Compras y Gastos — Recibo con muesca y egreso */
export function IconGastos({ className = 'w-12 h-12' }: IconProps) {
  return (
    <svg viewBox="5.5 5.5 37 37" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 9.5C12 8.11929 13.1193 7 14.5 7H33.5C34.8807 7 36 8.11929 36 9.5V39.5L31.5 36.2L27 39.5L24 37.2L21 39.5L16.5 36.2L12 39.5V9.5Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M18 16H30" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.75" />
      <path d="M18 22H26" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.55" />
      <path
        d="M24 25V32.5M20.5 29L24 32.5L27.5 29"
        stroke="var(--accent-primary)"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** 07. Corte por Turno — Arqueo y balanza de caja */
export function IconCorte({ className = 'w-12 h-12' }: IconProps) {
  return (
    <svg viewBox="5.5 5.5 37 37" fill="none" className={className} aria-hidden="true">
      <rect x="9" y="8" width="30" height="32" rx="6" stroke="currentColor" strokeWidth="1.6" />
      <rect
        x="14"
        y="13"
        width="20"
        height="7"
        rx="2.5"
        stroke="var(--accent-primary)"
        strokeWidth="1.6"
        fill="var(--accent-primary-soft)"
      />
      <circle cx="16.5" cy="26.5" r="1.6" fill="currentColor" />
      <circle cx="24" cy="26.5" r="1.6" fill="currentColor" />
      <circle cx="31.5" cy="26.5" r="1.6" fill="var(--accent-primary)" />
      <circle cx="16.5" cy="33" r="1.6" fill="currentColor" />
      <circle cx="24" cy="33" r="1.6" fill="currentColor" />
      <circle cx="31.5" cy="33" r="1.6" fill="var(--accent-primary)" />
    </svg>
  );
}

/** 08. Preview en modo Notebook — Cuaderno cuadriculado abierto */
export function IconNotebook({ className = 'w-12 h-12' }: IconProps) {
  return (
    <svg viewBox="5.5 5.5 37 37" fill="none" className={className} aria-hidden="true">
      <path
        d="M8 12.5C8 10.567 9.567 9 11.5 9H24V38H11.5C9.567 38 8 36.433 8 34.5V12.5Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M40 12.5C40 10.567 38.433 9 36.5 9H24V38H36.5C38.433 38 40 36.433 40 34.5V12.5Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M13 17H19.5M13 23H19.5M13 29H18" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.65" />
      <path d="M28.5 17H35M28.5 23H35M28.5 29H33" stroke="var(--accent-primary)" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

/** 09. Cierre y Ticket — Impresora térmica y validación */
export function IconCierre({ className = 'w-12 h-12' }: IconProps) {
  return (
    <svg viewBox="5.5 5.5 37 37" fill="none" className={className} aria-hidden="true">
      <path
        d="M14 15V9.5C14 8.67157 14.6716 8 15.5 8H32.5C33.3284 8 34 8.67157 34 9.5V15"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <rect
        x="8"
        y="15"
        width="32"
        height="15"
        rx="4"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path
        d="M15 26H33V38.5C33 39.3284 32.3284 40 31.5 40H16.5C15.6716 40 15 39.3284 15 38.5V26Z"
        stroke="var(--accent-primary)"
        strokeWidth="1.7"
        fill="var(--accent-primary-soft)"
      />
      <path
        d="M20.5 33L23 35.4L28 30.2"
        stroke="var(--accent-primary)"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** 10. Base de Datos — Capas sincronizadas */
export function IconBaseDatos({ className = 'w-12 h-12' }: IconProps) {
  return (
    <svg viewBox="5.5 5.5 37 37" fill="none" className={className} aria-hidden="true">
      <ellipse
        cx="24"
        cy="13.5"
        rx="14"
        ry="5"
        stroke="var(--accent-primary)"
        strokeWidth="1.7"
        fill="var(--accent-primary-soft)"
      />
      <path
        d="M10 13.5V24C10 26.7614 16.268 29 24 29C31.732 29 38 26.7614 38 24V13.5"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path
        d="M10 24V34.5C10 37.2614 16.268 39.5 24 39.5C31.732 39.5 38 37.2614 38 34.5V24"
        stroke="currentColor"
        strokeWidth="1.6"
      />
    </svg>
  );
}

/** 11. Configuración — Controles de precisión */
export function IconConfig({ className = 'w-12 h-12' }: IconProps) {
  return (
    <svg viewBox="5.5 5.5 37 37" fill="none" className={className} aria-hidden="true">
      <path d="M10 15H38" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.65" />
      <circle cx="19" cy="15" r="3.5" stroke="var(--accent-primary)" strokeWidth="1.7" fill="var(--bg-surface)" />
      <path d="M10 24H38" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.65" />
      <circle cx="30" cy="24" r="3.5" stroke="currentColor" strokeWidth="1.7" fill="var(--bg-surface)" />
      <path d="M10 33H38" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.65" />
      <circle cx="21" cy="33" r="3.5" stroke="var(--accent-primary)" strokeWidth="1.7" fill="var(--bg-surface)" />
    </svg>
  );
}

/** 12. Sucursal — Cambio o bloqueo de sucursal */
export function IconSucursal({ className = 'w-12 h-12' }: IconProps) {
  return (
    <svg viewBox="5.5 5.5 37 37" fill="none" className={className} aria-hidden="true">
      <path
        d="M10 21V37.5C10 38.3284 10.6716 39 11.5 39H36.5C37.3284 39 38 38.3284 38 37.5V21"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path
        d="M8 15L11.5 9H36.5L40 15V17.5C40 19.433 38.433 21 36.5 21H11.5C9.567 21 8 19.433 8 17.5V15Z"
        stroke="var(--accent-primary)"
        strokeWidth="1.7"
        fill="var(--accent-primary-soft)"
        strokeLinejoin="round"
      />
      <rect x="20" y="28" width="8" height="11" rx="2" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

/** 13. Cotizaciones — Documento de presupuesto con sello de valor */
export function IconCotizaciones({ className = 'w-12 h-12' }: IconProps) {
  return (
    <svg viewBox="5.5 5.5 37 37" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 9.5C12 8.11929 13.1193 7 14.5 7H28.5L36 14.5V38.5C36 39.8807 34.8807 41 33.5 41H14.5C13.1193 41 12 39.8807 12 38.5V9.5Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M28 7V14.5H35.5"
        stroke="var(--accent-primary)"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M17 19H28" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.82" />
      <path d="M17 24.5H24.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.6" />
      <circle
        cx="28.5"
        cy="31"
        r="5.5"
        stroke="var(--accent-primary)"
        strokeWidth="1.7"
        fill="var(--accent-primary-soft)"
      />
      <path
        d="M28.5 28V34M26.8 29.8C26.8 29.1 27.5 28.7 28.5 28.7C29.5 28.7 30.2 29.1 30.2 29.8C30.2 30.5 29.5 30.8 28.5 31C27.5 31.2 26.8 31.5 26.8 32.2C26.8 32.9 27.5 33.3 28.5 33.3C29.5 33.3 30.2 32.9 30.2 32.2"
        stroke="var(--accent-primary)"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** 14. Preparación y CFDI — Pantalla KDS / Campana de cocina + sello fiscal */
export function IconPreparacion({ className = 'w-12 h-12' }: IconProps) {
  return (
    <svg viewBox="5.5 5.5 37 37" fill="none" className={className} aria-hidden="true">
      <rect
        x="8.5"
        y="10"
        width="31"
        height="22"
        rx="3"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path d="M16 38H32M24 32V38" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path
        d="M14 25C14 19.5 18.5 15.5 24 15.5C29.5 15.5 34 19.5 34 25H14Z"
        stroke="var(--accent-primary)"
        strokeWidth="1.7"
        fill="var(--accent-primary-soft)"
        strokeLinejoin="round"
      />
      <path d="M24 12.5V15.5M12.5 25H35.5" stroke="var(--accent-primary)" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

/** 15. Créditos y Fiados — Libreta de abonos y saldo pendiente */
export function IconCreditos({ className = 'w-12 h-12' }: IconProps) {
  return (
    <svg viewBox="5.5 5.5 37 37" fill="none" className={className} aria-hidden="true">
      <rect
        x="9.5"
        y="11"
        width="29"
        height="21"
        rx="3.5"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path d="M9.5 18H38.5" stroke="currentColor" strokeWidth="1.6" />
      <path d="M14 25.5H22" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.7" />
      <circle
        cx="31.5"
        cy="30.5"
        r="6.5"
        stroke="var(--accent-primary)"
        strokeWidth="1.7"
        fill="var(--accent-primary-soft)"
      />
      <path
        d="M28.8 30.5L30.8 32.5L34.5 28.5"
        stroke="var(--accent-primary)"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** 16. Inventario y Proveedores — Caja de mercancía con flechas de Kardex */
export function IconInventario({ className = 'w-12 h-12' }: IconProps) {
  return (
    <svg viewBox="5.5 5.5 37 37" fill="none" className={className} aria-hidden="true">
      <path
        d="M24 8L37.5 15V33L24 40L10.5 33V15L24 8Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M24 8L37.5 15L24 22L10.5 15L24 8Z"
        stroke="var(--accent-primary)"
        strokeWidth="1.7"
        fill="var(--accent-primary-soft)"
        strokeLinejoin="round"
      />
      <path d="M24 22V40" stroke="currentColor" strokeWidth="1.6" />
      <path d="M17.2 11.5L30.8 18.5" stroke="var(--accent-primary)" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

/** 17. Lealtad y Promociones — Estrella de puntos y etiqueta de descuento */
export function IconLealtad({ className = 'w-12 h-12' }: IconProps) {
  return (
    <svg viewBox="5.5 5.5 37 37" fill="none" className={className} aria-hidden="true">
      <path
        d="M24 9.5L28.1 17.8L37.2 19.1L30.6 25.5L32.2 34.5L24 30.2L15.8 34.5L17.4 25.5L10.8 19.1L19.9 17.8L24 9.5Z"
        stroke="var(--accent-primary)"
        strokeWidth="1.7"
        fill="var(--accent-primary-soft)"
        strokeLinejoin="round"
      />
      <circle cx="24" cy="23.5" r="3.2" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

/** 18. Resumen Multi-Sucursal — Red de sucursales conectadas */
export function IconMultiSucursal({ className = 'w-12 h-12' }: IconProps) {
  return (
    <svg viewBox="5.5 5.5 37 37" fill="none" className={className} aria-hidden="true">
      <rect
        x="17"
        y="8.5"
        width="14"
        height="11"
        rx="2.5"
        stroke="var(--accent-primary)"
        strokeWidth="1.7"
        fill="var(--accent-primary-soft)"
      />
      <rect x="8.5" y="28.5" width="12" height="10" rx="2.5" stroke="currentColor" strokeWidth="1.6" />
      <rect x="27.5" y="28.5" width="12" height="10" rx="2.5" stroke="currentColor" strokeWidth="1.6" />
      <path d="M24 19.5V24M14.5 28.5V24H33.5V28.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** 19. Personal, Checador y Propinas — Reloj de asistencia y equipo */
export function IconPersonal({ className = 'w-12 h-12' }: IconProps) {
  return (
    <svg viewBox="5.5 5.5 37 37" fill="none" className={className} aria-hidden="true">
      <circle cx="19" cy="15.5" r="5.5" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M9.5 36C9.5 30.2 13.8 26 19 26C21.8 26 24.3 27.1 26 29"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle
        cx="31.5"
        cy="30"
        r="7.2"
        stroke="var(--accent-primary)"
        strokeWidth="1.7"
        fill="var(--accent-primary-soft)"
      />
      <path
        d="M31.5 26.2V30L34 31.8"
        stroke="var(--accent-primary)"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** 20. Facturación SAT (CFDI 4.0) — Comprobante fiscal timbrado */
export function IconFacturacion({ className = 'w-12 h-12' }: IconProps) {
  return (
    <svg viewBox="5.5 5.5 37 37" fill="none" className={className} aria-hidden="true">
      <path
        d="M11.5 9.5C11.5 8.11929 12.6193 7 14 7H29L36.5 14.5V38.5C36.5 39.8807 35.3807 41 34 41H14C12.6193 41 11.5 39.8807 11.5 38.5V9.5Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M28.5 7V14.5H36"
        stroke="var(--accent-primary)"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M16.5 18H25.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.82" />
      <path d="M16.5 23.5H28.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.6" />
      <rect
        x="16"
        y="28"
        width="16"
        height="7.5"
        rx="2"
        stroke="var(--accent-primary)"
        strokeWidth="1.6"
        fill="var(--accent-primary-soft)"
      />
      <path
        d="M20.5 31.7L22.5 33.6L27.5 29.7"
        stroke="var(--accent-primary)"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** 21. Mapa de Mesas — Plano de salón interactivo con mesa y comensales */
export function IconMesas({ className = 'w-12 h-12' }: IconProps) {
  return (
    <svg viewBox="5.5 5.5 37 37" fill="none" className={className} aria-hidden="true">
      <rect
        x="14.5"
        y="14.5"
        width="19"
        height="19"
        rx="4"
        stroke="var(--accent-primary)"
        strokeWidth="1.75"
        fill="var(--accent-primary-soft)"
      />
      <path d="M19 9.5H29" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
      <path d="M19 38.5H29" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
      <path d="M9.5 19V29" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
      <path d="M38.5 19V29" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
      <circle cx="24" cy="24" r="2.6" fill="var(--accent-primary)" />
    </svg>
  );
}

/** 22. Monitor KDS — Pantalla horizontal de cocina con tarjetas de comandas */
export function IconKds({ className = 'w-12 h-12' }: IconProps) {
  return (
    <svg viewBox="5.5 5.5 37 37" fill="none" className={className} aria-hidden="true">
      <rect
        x="7.5"
        y="9.5"
        width="33"
        height="23"
        rx="3.5"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path d="M16 38H32M24 32.5V38" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <rect
        x="11"
        y="13.5"
        width="7.5"
        height="14.5"
        rx="1.5"
        stroke="var(--accent-primary)"
        strokeWidth="1.5"
        fill="var(--accent-primary-soft)"
      />
      <rect
        x="20.5"
        y="13.5"
        width="7.5"
        height="14.5"
        rx="1.5"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeOpacity="0.82"
      />
      <rect
        x="30"
        y="13.5"
        width="7"
        height="14.5"
        rx="1.5"
        stroke="var(--accent-primary)"
        strokeWidth="1.4"
        strokeOpacity="0.85"
      />
      <path
        d="M13 17.5H16.5M22.5 17.5H26M32 17.5H35"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Delivery — Pedidos de plataformas (Uber Eats, Rappi, DiDi Food) */
export function IconDelivery({ className = 'w-12 h-12' }: IconProps) {
  return (
    <svg viewBox="5.5 5.5 37 37" fill="none" className={className} aria-hidden="true">
      <rect
        x="8.5"
        y="12.5"
        width="14.5"
        height="11.5"
        rx="2.5"
        stroke="var(--accent-primary)"
        strokeWidth="1.6"
        fill="var(--accent-primary-soft)"
      />
      <path d="M12.5 18H19" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path
        d="M23 18.5H29.5L34 24.5V29.5H26"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M8.5 28.5H26" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="14.5" cy="32" r="3.8" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="33" cy="32" r="3.8" stroke="var(--accent-primary)" strokeWidth="1.7" />
      <path d="M29.5 13.5H35.5" stroke="var(--accent-primary)" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}




