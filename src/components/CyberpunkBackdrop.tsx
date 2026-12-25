interface CyberpunkBackdropProps {
  liteMode?: boolean;
  isLegacy?: boolean;
}

/**
 * Fondo temático Cyberpunk a pantalla completa:
 * Gradiente dramático de rojo carmesí a negro profundo + patrones vectoriales
 * de circuitos PCB a 45°, malla hexagonal sutil, diagonales tácticas y scanlines HUD.
 * En Modo Ligero (PC 2-4 GB RAM) o Skin Legacy omite la malla SVG y scanlines para ahorrar VRAM/CPU.
 */
export function CyberpunkBackdrop({ liteMode = false, isLegacy = false }: CyberpunkBackdropProps) {
  if (isLegacy) {
    return (
      <div
        aria-hidden="true"
        className="no-print fixed inset-0 pointer-events-none z-0 bg-[#F3F5F8]"
      />
    );
  }

  return (
    <>
      {/* Capa 1: Gradiente de rojo a negro adaptado a cada tema */}
      <div
        aria-hidden="true"
        className="no-print fixed inset-0 pointer-events-none z-0 bizu-futuristic-canvas"
      />

      {!liteMode && (
        <>
          {/* Capa 2: Patrones geométricos temáticos Cyberpunk (circuitos + hexágonos + diagonales) */}
          <svg
            aria-hidden="true"
            className="no-print fixed inset-0 w-full h-full pointer-events-none z-0 opacity-90"
            viewBox="0 0 1440 900"
            preserveAspectRatio="xMidYMid slice"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
        <defs>
          {/* Patrón hexagonal micro-tech */}
          <pattern
            id="bizu-cyber-hex"
            width="56"
            height="48.5"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M14 0 L42 0 L56 24.25 L42 48.5 L14 48.5 L0 24.25 Z"
              stroke="var(--cyber-pattern-stroke)"
              strokeWidth="0.8"
              fill="none"
            />
          </pattern>

          {/* Patrón diagonal táctico Cyberpunk */}
          <pattern
            id="bizu-cyber-stripes"
            width="14"
            height="14"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="14"
              stroke="var(--accent-primary)"
              strokeWidth="3"
              strokeOpacity="0.16"
            />
          </pattern>

          {/* Máscara radial superior para que la malla hexagonal se difumine hacia el fondo negro */}
          <radialGradient id="bizu-hex-fade" cx="50%" cy="18%" r="72%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.85" />
            <stop offset="55%" stopColor="#FFFFFF" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </radialGradient>
          <mask id="bizu-hex-mask">
            <rect width="1440" height="900" fill="url(#bizu-hex-fade)" />
          </mask>
        </defs>

        {/* Malla hexagonal difuminada en la zona roja superior */}
        <rect
          width="1440"
          height="900"
          fill="url(#bizu-cyber-hex)"
          mask="url(#bizu-hex-mask)"
        />

        {/* Bandas diagonales tácticas en esquinas superiores */}
        <polygon points="0,70 190,70 140,118 0,118" fill="url(#bizu-cyber-stripes)" />
        <polygon points="1440,70 1250,70 1300,118 1440,118" fill="url(#bizu-cyber-stripes)" />

        {/* Trazos de circuito PCB a 45° — Flanco izquierdo */}
        <g stroke="var(--accent-primary)" strokeWidth="1.25" strokeOpacity="0.26">
          <path d="M0 165 H110 L156 211 H225" />
          <path d="M0 190 H88 L138 240 V390 L102 426 H0" />
          <path d="M0 540 H72 L116 584 V710 L164 758 H270" />
          <path d="M0 790 H130 L170 830 H320" strokeOpacity="0.18" />
        </g>

        {/* Trazos de circuito PCB a 45° — Flanco derecho */}
        <g stroke="var(--accent-primary)" strokeWidth="1.25" strokeOpacity="0.26">
          <path d="M1440 165 H1330 L1284 211 H1215" />
          <path d="M1440 190 H1352 L1302 240 V390 L1338 426 H1440" />
          <path d="M1440 540 H1368 L1324 584 V710 L1276 758 H1170" />
          <path d="M1440 790 H1310 L1270 830 H1120" strokeOpacity="0.18" />
        </g>

        {/* Nodos luminosos de circuito (rojo y cian sutil) */}
        <g fill="var(--accent-primary)" fillOpacity="0.55">
          <circle cx="225" cy="211" r="3" />
          <circle cx="270" cy="758" r="3" />
          <circle cx="1215" cy="211" r="3" />
          <circle cx="1170" cy="758" r="3" />
        </g>
        <g fill="var(--accent-secondary)" fillOpacity="0.45">
          <circle cx="156" cy="211" r="2.2" />
          <circle cx="138" cy="240" r="2.2" />
          <circle cx="1284" cy="211" r="2.2" />
          <circle cx="1302" cy="240" r="2.2" />
          <circle cx="320" cy="830" r="2.2" />
          <circle cx="1120" cy="830" r="2.2" />
        </g>

        {/* Líneas angulares de encuadre HUD inferiores */}
        <g stroke="var(--accent-secondary)" strokeWidth="1" strokeOpacity="0.16">
          <path d="M36 862 L70 862 L92 840 H260" />
          <path d="M1404 862 L1370 862 L1348 840 H1180" />
        </g>
      </svg>

          {/* Capa 3: Textura sutil de scanlines HUD */}
          <div
            aria-hidden="true"
            className="no-print fixed inset-0 pointer-events-none z-0 bizu-hud-scanlines"
          />
        </>
      )}
    </>
  );
}
