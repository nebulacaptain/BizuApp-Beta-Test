import {
  LIVE_EVENT_CATEGORY_LIST,
  PRIMARY_PAYMENT_METHODS,
  type ActivePaymentMethod,
  type BusinessSector,
  type CurrencyCode,
  type DeliveryIntegrationConfig,
  type DeliveryPlatform,
  type LiveEventCategory,
  type OperatorRole,
  type PacIntegrationConfig,
  type PaymentTerminalConfig,
  type PrinterAreaRole,
  type PrinterTransport,
  type SensitiveActionKey,
  type TerminalProvider,
  type ThermalPrinterConfig,
} from '../types/bizu';

export const APP_VERSION = '1.0.2';

export type UiDensity = 'comfortable' | 'compact';

export function detectDefaultLowRamMode(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { deviceMemory?: number };
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4) {
    return true;
  }
  if (typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 4) {
    return true;
  }
  return false;
}

export interface SectorVocabulary {
  id: BusinessSector;
  name: string;
  description: string;
  ordersLabel: string;
  orderSingular: string;
  openAccountsLabel: string;
  accountLabel: string;
  accountPlaceholder: string;
  customerRefLabel: string;
  customerRefPlaceholder: string;
  suggestedCategories: string[];
  expenseCategories: string[];
}

export const BUSINESS_SECTORS: SectorVocabulary[] = [
  {
    id: 'cafeteria',
    name: 'Cafetería / Restaurante',
    description: 'Comandas por mesa, modificadores de bebidas/platillos, precuenta y corte por turno.',
    ordersLabel: 'Comandas',
    orderSingular: 'Comanda',
    openAccountsLabel: 'Comandas Abiertas',
    accountLabel: 'Mesa / Comanda',
    accountPlaceholder: 'Ej. Mesa 4, Barra 2, Para llevar...',
    customerRefLabel: 'Preferencia / Mesa',
    customerRefPlaceholder: 'Ej. Leche deslactosada, mesa terraza...',
    suggestedCategories: [
      'Café Caliente',
      'Café Frío',
      'Alimentos',
      'Repostería',
      'Bebidas',
      'Extras',
    ],
    expenseCategories: [
      'Insumos Café / Leche',
      'Panadería / Alimentos',
      'Insumo de Bar',
      'Refrescos',
      'Hielo / Agua',
      'Desechables / Empaques',
      'Limpieza',
      'Proveedores',
      'Mantenimiento',
      'Otros Gastos',
    ],
  },
  {
    id: 'autolavado',
    name: 'Autolavado / Taller',
    description: 'Órdenes de servicio por placas/vehículo, paquetes de lavado y control de insumos.',
    ordersLabel: 'Órdenes de Servicio',
    orderSingular: 'Orden',
    openAccountsLabel: 'Órdenes en Proceso',
    accountLabel: 'Vehículo / Placas',
    accountPlaceholder: 'Ej. Placas ABC-123 · SUV Negra',
    customerRefLabel: 'Vehículo / Placas',
    customerRefPlaceholder: 'Ej. Nissan Versa Gris · XYZ-456',
    suggestedCategories: [
      'Lavado Exterior',
      'Lavado Completo',
      'Detallado / Encerado',
      'Interiores / Motor',
      'Accesorios',
      'Adicionales',
    ],
    expenseCategories: [
      'Químicos / Shampoo / Cera',
      'Microfibras y Herramienta',
      'Agua / Electricidad',
      'Refacciones / Insumos',
      'Limpieza',
      'Proveedores',
      'Mantenimiento',
      'Otros Gastos',
    ],
  },
  {
    id: 'tienda',
    name: 'Tienda / Comercio',
    description: 'Ventas de mostrador, código de barras, control de stock, apartados y descuentos.',
    ordersLabel: 'Ventas',
    orderSingular: 'Venta',
    openAccountsLabel: 'Cuentas / Apartados',
    accountLabel: 'Cuenta / Pedido',
    accountPlaceholder: 'Ej. Mostrador, Apartado Juan, Envío...',
    customerRefLabel: 'RFC / Referencia',
    customerRefPlaceholder: 'Ej. Cliente frecuente, dirección o RFC...',
    suggestedCategories: [
      'General',
      'Abarrotes',
      'Bebidas',
      'Electrónica',
      'Papelería',
      'Promociones',
    ],
    expenseCategories: [
      'Compra de Mercancía',
      'Proveedores',
      'Bolsas / Empaques',
      'Envíos / Paquetería',
      'Servicios / Renta',
      'Limpieza',
      'Mantenimiento',
      'Otros Gastos',
    ],
  },
  {
    id: 'servicios',
    name: 'Servicios / Negocio General',
    description: 'Cuentas por cliente o folio, cotizaciones rápidas, cobros mixtos y flujo de caja.',
    ordersLabel: 'Órdenes / Cobros',
    orderSingular: 'Orden',
    openAccountsLabel: 'Cuentas Abiertas',
    accountLabel: 'Cuenta / Folio',
    accountPlaceholder: 'Ej. Folio #14, Cliente Ana, Proyecto...',
    customerRefLabel: 'Empresa / Referencia',
    customerRefPlaceholder: 'Ej. Empresa, folio de contrato o nota...',
    suggestedCategories: [
      'Servicios Base',
      'Paquetes',
      'Consultas / Sesiones',
      'Materiales / Insumos',
      'Extras',
    ],
    expenseCategories: [
      'Materiales / Insumos',
      'Proveedores',
      'Servicios / Renta',
      'Papelería / Oficina',
      'Transporte / Envíos',
      'Limpieza',
      'Mantenimiento',
      'Otros Gastos',
    ],
  },
];

export function getSectorConfig(sector: BusinessSector): SectorVocabulary {
  return BUSINESS_SECTORS.find((s) => s.id === sector) ?? BUSINESS_SECTORS[0];
}

export const CURRENCY_OPTIONS: { code: CurrencyCode; label: string; locale: string; symbol: string }[] = [
  { code: 'MXN', label: 'Peso Mexicano (MXN $)', locale: 'es-MX', symbol: '$' },
  { code: 'USD', label: 'Dólar Estadounidense (USD $)', locale: 'en-US', symbol: '$' },
  { code: 'COP', label: 'Peso Colombiano (COP $)', locale: 'es-CO', symbol: '$' },
  { code: 'EUR', label: 'Euro (EUR €)', locale: 'es-ES', symbol: '€' },
  { code: 'ARS', label: 'Peso Argentino (ARS $)', locale: 'es-AR', symbol: '$' },
  { code: 'CLP', label: 'Peso Chileno (CLP $)', locale: 'es-CL', symbol: '$' },
  { code: 'PEN', label: 'Sol Peruano (PEN S/)', locale: 'es-PE', symbol: 'S/' },
];

export const OPERATOR_ROLES: { id: OperatorRole; label: string; description: string }[] = [
  {
    id: 'dueno',
    label: 'Dueño / Administrador',
    description: 'Acceso completo a ventas, costos, utilidades, configuración, borrados y respaldos.',
  },
  {
    id: 'encargado',
    label: 'Encargado de Turno',
    description: 'Opera POS, cuentas abiertas, reaperturas, gastos, cortes y estadísticas.',
  },
  {
    id: 'cajero',
    label: 'Cajero / Operador',
    description: 'Enfocado en cobro POS, comandas abiertas, entradas y salidas básicas.',
  },
];

export type DisplayResolutionPreset =
  | 'auto'
  | 'hd-720'
  | 'laptop-768'
  | 'hd-plus-900'
  | 'fhd-1080'
  | 'qhd-1440'
  | 'uhd-4k'
  | 'touch-pos';

export type TicketSeparatorStyle = 'dashed' | 'solid' | 'dotted' | 'double';
export type TicketFontSize = 'compact' | 'normal' | 'large';
export type TicketHeaderAlign = 'center' | 'left';
export type TicketLogoAlign = 'left' | 'center' | 'right';
export type TicketLogoPositionMode = 'header' | 'free';

export interface TicketCustomization {
  // Identidad y encabezado
  showLogo: boolean;
  logoDataUrl: string | null;
  logoHeightPx: number;
  logoAlign: TicketLogoAlign;
  logoOpacity?: number;
  logoPositionMode?: TicketLogoPositionMode;
  logoPosXPercent?: number;
  logoPosYPercent?: number;
  businessName: string;
  subtitle: string;
  customerTitle: string;
  cutTitle: string;
  showBranchName: boolean;
  showBranchAddress: boolean;
  customAddress: string;
  phone: string;
  rfcOrTaxId: string;
  headerExtraLine: string;

  // Contenido visible
  showDateTime: boolean;
  showFolioAndShift: boolean;
  showCashierName: boolean;
  showItemModifiers: boolean;
  showItemNotes: boolean;
  showPaymentBreakdown: boolean;
  showCashAndChange: boolean;
  showCutSignatureLine: boolean;
  cutSignatureLabel: string;

  // Pie, Wi-Fi y QR
  footerThankYou: string;
  footerMessage: string;
  wifiNetwork: string;
  wifiPassword: string;
  socialHandle: string;
  showQrCode: boolean;
  qrLabel: string;
  qrUrl: string;
  showAppBrandFooter: boolean;

  // Formato visual
  headerAlign: TicketHeaderAlign;
  separatorStyle: TicketSeparatorStyle;
  fontSize: TicketFontSize;
  uppercaseBusinessName: boolean;

  // Calibración física de impresora térmica (evita recortes a la derecha)
  printableWidthMm80?: number;
  printableWidthMm58?: number;
  printOffsetXMm?: number;
}

export const DEFAULT_TICKET_CUSTOMIZATION: TicketCustomization = {
  showLogo: false,
  logoDataUrl: null,
  logoHeightPx: 44,
  logoAlign: 'center',
  logoOpacity: 100,
  logoPositionMode: 'header',
  logoPosXPercent: 50,
  logoPosYPercent: 35,
  businessName: 'POS & Data',
  subtitle: '',
  customerTitle: 'TICKET DE COMPRA',
  cutTitle: 'CORTE DE CAJA DIARIO',
  showBranchName: true,
  showBranchAddress: true,
  customAddress: '',
  phone: '',
  rfcOrTaxId: '',
  headerExtraLine: '',

  showDateTime: true,
  showFolioAndShift: true,
  showCashierName: true,
  showItemModifiers: true,
  showItemNotes: true,
  showPaymentBreakdown: true,
  showCashAndChange: true,
  showCutSignatureLine: true,
  cutSignatureLabel: 'Firma de Conformidad · POS & Data',

  footerThankYou: '¡Gracias por tu preferencia!',
  footerMessage: '',
  wifiNetwork: '',
  wifiPassword: '',
  socialHandle: '',
  showQrCode: false,
  qrLabel: 'Escanea nuestro menú',
  qrUrl: '',
  showAppBrandFooter: true,

  headerAlign: 'center',
  separatorStyle: 'dashed',
  fontSize: 'normal',
  uppercaseBusinessName: true,

  printableWidthMm80: 70,
  printableWidthMm58: 48,
  printOffsetXMm: 0,
};

export type QuoteImageTheme =
  | 'ejecutivo-claro'
  | 'cyberpunk-oscuro'
  | 'esmeralda-pro'
  | 'azul-corporativo'
  | 'minimal-arena';

export interface QuoteImageThemePreset {
  id: QuoteImageTheme;
  name: string;
  description: string;
  swatches: [string, string, string];
}

export const QUOTE_IMAGE_THEMES: QuoteImageThemePreset[] = [
  {
    id: 'ejecutivo-claro',
    name: 'Ejecutivo Blanco',
    description: 'Fondo blanco ultra legible ideal para imprimir y WhatsApp corporativo.',
    swatches: ['#FFFFFF', '#111827', '#DC2626'],
  },
  {
    id: 'cyberpunk-oscuro',
    name: 'Cyberpunk Carmesí',
    description: 'Estilo oscuro premium con acentos rojo neón y cian característicos de POS & Data.',
    swatches: ['#14060A', '#FF2E4C', '#38E8FF'],
  },
  {
    id: 'esmeralda-pro',
    name: 'Esmeralda Moderno',
    description: 'Limpio con encabezado verde bosque y tipografía de alto contraste.',
    swatches: ['#F8FAF9', '#064E3B', '#10B981'],
  },
  {
    id: 'azul-corporativo',
    name: 'Azul Corporativo',
    description: 'Profesional en azul marino profundo con acento zafiro.',
    swatches: ['#F8FAFC', '#0F172A', '#2563EB'],
  },
  {
    id: 'minimal-arena',
    name: 'Editorial Arena',
    description: 'Cálido y elegante en tonos crema, espresso y cobre.',
    swatches: ['#FAF7F2', '#292524', '#B45309'],
  },
];

export interface QuoteImageCustomization {
  theme: QuoteImageTheme;
  accentColor: string;
  showLogo: boolean;
  logoDataUrl: string | null;
  businessName: string;
  tagline: string;
  phone: string;
  whatsapp: string;
  email: string;
  website: string;
  address: string;
  taxId: string;
  headerTitle: string;
  footerTitle: string;
  defaultTerms: string;
  footerMessage: string;
  showItemDescription: boolean;
  showUnitPrices: boolean;
  showValidityBadge: boolean;
  showSignatureBlock: boolean;
}

export const DEFAULT_QUOTE_IMAGE_CUSTOMIZATION: QuoteImageCustomization = {
  theme: 'ejecutivo-claro',
  accentColor: '#DC2626',
  showLogo: true,
  logoDataUrl: null,
  businessName: '',
  tagline: 'Cotización profesional de productos y servicios',
  phone: '',
  whatsapp: '',
  email: '',
  website: '',
  address: '',
  taxId: '',
  headerTitle: 'COTIZACIÓN',
  footerTitle: 'Condiciones y Vigencia',
  defaultTerms:
    'Precios sujetos a cambio sin previo aviso después de la fecha de vigencia. Para confirmar tu pedido responde este mensaje.',
  footerMessage: '¡Gracias por tu preferencia! Quedamos a tus órdenes.',
  showItemDescription: true,
  showUnitPrices: true,
  showValidityBadge: true,
  showSignatureBlock: false,
};

export interface DisplayResolutionOption {
  id: DisplayResolutionPreset;
  label: string;
  dimensions: string;
  description: string;
  rootFontPx: number;
  maxWidthPx: number | null;
}

export const DISPLAY_RESOLUTION_PRESETS: DisplayResolutionOption[] = [
  {
    id: 'auto',
    label: 'Automática',
    dimensions: '100% · Fluida',
    description: 'Se adapta automáticamente al tamaño de tu pantalla o ventana.',
    rootFontPx: 16,
    maxWidthPx: 1440,
  },
  {
    id: 'hd-720',
    label: 'HD Compacta',
    dimensions: '1280 × 720 · 88%',
    description: 'Ideal para pantallas de caja chicas o monitores HD.',
    rootFontPx: 14,
    maxWidthPx: 1280,
  },
  {
    id: 'laptop-768',
    label: 'Laptop Estándar',
    dimensions: '1366 × 768 · 94%',
    description: 'Aprovecha mejor el alto en laptops estándar.',
    rootFontPx: 15,
    maxWidthPx: 1366,
  },
  {
    id: 'hd-plus-900',
    label: 'HD+ Escritorio',
    dimensions: '1600 × 900 · 97%',
    description: 'Ajuste intermedio equilibrado para monitores panorámicos HD+.',
    rootFontPx: 15.5,
    maxWidthPx: 1520,
  },
  {
    id: 'fhd-1080',
    label: 'Full HD',
    dimensions: '1920 × 1080 · 100%',
    description: 'Balance nítido para monitores Full HD de escritorio.',
    rootFontPx: 16,
    maxWidthPx: 1600,
  },
  {
    id: 'qhd-1440',
    label: 'Amplia 2K (QHD)',
    dimensions: '2560 × 1440 · 108%',
    description: 'Textos y paneles ampliados para monitores 2K de alta densidad.',
    rootFontPx: 17.5,
    maxWidthPx: 1840,
  },
  {
    id: 'uhd-4k',
    label: 'Ultra HD 4K',
    dimensions: '3840 × 2160 · 115%',
    description: 'Escala amplia para pantallas 4K o monitores de mostrador muy grandes.',
    rootFontPx: 18.5,
    maxWidthPx: 1960,
  },
  {
    id: 'touch-pos',
    label: 'POS Táctil Grande',
    dimensions: 'Escala 112%',
    description: 'Botones y textos más grandes para pantallas táctiles de mostrador.',
    rootFontPx: 18,
    maxWidthPx: 1600,
  },
];

export const AUTO_LOCK_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: 'Desactivado' },
  { value: 3, label: '3 min' },
  { value: 5, label: '5 min' },
  { value: 10, label: '10 min' },
  { value: 15, label: '15 min' },
  { value: 30, label: '30 min' },
];

export interface NotificationSettings {
  remoteDevicesEnabled: boolean;
  appUpdatesEnabled: boolean;
  categories: Record<LiveEventCategory, boolean>;
}

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  remoteDevicesEnabled: true,
  appUpdatesEnabled: true,
  categories: {
    pos_sale: true,
    cash_entry: true,
    cash_exit: true,
    open_account: true,
    shift_cut: true,
    quote_credit: true,
    inventory: true,
    kitchen_kds: true,
    staff_loyalty: true,
  },
};

export const DEFAULT_ANTIFRAUD_ACTIONS: Record<SensitiveActionKey, boolean> = {
  cancelar_producto_comandado: true,
  cancelar_venta_cerrada: true,
  reabrir_cuenta: true,
  descuento_manual: true,
  cambiar_precio: true,
  eliminar_pago: true,
  abrir_cajon_sin_venta: true,
};

export const DEFAULT_THERMAL_PRINTERS: ThermalPrinterConfig[] = [
  {
    id: 'prt_caja_main',
    name: 'Impresora Caja Principal',
    area: 'caja',
    transport: 'electron_usb',
    address: '',
    port: 9100,
    width: '80mm',
    active: true,
    categories: ['*'],
    openCashDrawer: true,
    copies: 1,
  },
];

export const DEFAULT_PAC_CONFIG: PacIntegrationConfig = {
  provider: 'facturapi',
  sandboxMode: true,
  apiKey: '',
  enableTicketSelfInvoiceQr: false,
  publicPortalBaseUrl: '',
  defaultProductKeySat: '90101501', // Servicios de restaurantes / cafeterías
  defaultUnitKeySat: 'E48', // Unidad de servicio
};

export const DEFAULT_PAYMENT_TERMINAL_CONFIG: PaymentTerminalConfig = {
  defaultProvider: 'none',
  sandboxMode: true,
  mercadoPagoEnabled: true,
  mercadoPagoAccessToken: '',
  mercadoPagoDeviceId: '',
  clipEnabled: true,
  clipApiKey: '',
  clipTerminalSerial: '',
};

export const DEFAULT_DELIVERY_CONFIG: DeliveryIntegrationConfig = {
  sandboxMode: true,
  autoRegisterInCutOnAccept: true,
  platforms: {
    uber_eats: { enabled: true, commissionPercent: 28, storeId: '', webhookSecret: '' },
    rappi: { enabled: true, commissionPercent: 25, storeId: '', webhookSecret: '' },
    didi_food: { enabled: true, commissionPercent: 22, storeId: '', webhookSecret: '' },
  },
};

export interface AppPreferences {
  // Multi-giro y Marca Blanca
  businessSector: BusinessSector;
  businessName: string;
  businessLogoDataUrl: string | null;
  currency: CurrencyCode;
  taxEnabled: boolean;
  taxRatePercent: number;
  taxIncludedInPrice: boolean;
  operatorRole: OperatorRole;
  activeOperatorId: string;
  activeOperatorName: string;
  requirePinForSensitiveActions: boolean;
  antifraudActions: Record<SensitiveActionKey, boolean>;
  silentPrintDesktopEnabled: boolean;
  directEscPosEnabled: boolean;
  autoOpenCashDrawer: boolean;
  autoOpenDrawerOnShiftOpen: boolean;
  autoRoutePrintsByCategory: boolean;
  printers: ThermalPrinterConfig[];
  autoSendToPrepOnPosSale: boolean;
  loyaltyEnabled: boolean;
  loyaltyPointsPercent: number;
  loyaltyStampGoal: number;
  cfdiIssuerRfc: string;
  cfdiIssuerName: string;
  cfdiIssuerRegimen: string;
  cfdiIssuerCp: string;
  pacConfig: PacIntegrationConfig;
  terminalConfig: PaymentTerminalConfig;
  deliveryConfig: DeliveryIntegrationConfig;

  // Operación de caja
  registerCode: string;
  defaultOpeningFund1: number;
  defaultOpeningFund2: number;
  defaultPaymentMethod: ActivePaymentMethod;
  quickAmounts: number[];
  soundEnabled: boolean;
  density: UiDensity;
  keyboardShortcutsEnabled: boolean;
  displayPreset: DisplayResolutionPreset;
  autoLockMinutes: number;
  cashAlertEnabled: boolean;
  cashAlertThreshold: number;
  lowRamMode: boolean;
  notificationSettings: NotificationSettings;
  ticketConfig: TicketCustomization;
  quoteImageConfig: QuoteImageCustomization;
}

export const DEFAULT_APP_PREFERENCES: AppPreferences = {
  businessSector: 'cafeteria',
  businessName: 'POS & Data',
  businessLogoDataUrl: null,
  currency: 'MXN',
  taxEnabled: false,
  taxRatePercent: 16,
  taxIncludedInPrice: true,
  operatorRole: 'dueno',
  activeOperatorId: '',
  activeOperatorName: '',
  requirePinForSensitiveActions: true,
  antifraudActions: { ...DEFAULT_ANTIFRAUD_ACTIONS },
  silentPrintDesktopEnabled: false,
  directEscPosEnabled: false,
  autoOpenCashDrawer: true,
  autoOpenDrawerOnShiftOpen: true,
  autoRoutePrintsByCategory: true,
  printers: DEFAULT_THERMAL_PRINTERS.map((p) => ({ ...p, categories: [...p.categories] })),
  autoSendToPrepOnPosSale: false,
  loyaltyEnabled: true,
  loyaltyPointsPercent: 5,
  loyaltyStampGoal: 10,
  cfdiIssuerRfc: '',
  cfdiIssuerName: '',
  cfdiIssuerRegimen: '626',
  cfdiIssuerCp: '',
  pacConfig: { ...DEFAULT_PAC_CONFIG },
  terminalConfig: { ...DEFAULT_PAYMENT_TERMINAL_CONFIG },
  deliveryConfig: {
    ...DEFAULT_DELIVERY_CONFIG,
    platforms: {
      uber_eats: { ...DEFAULT_DELIVERY_CONFIG.platforms.uber_eats },
      rappi: { ...DEFAULT_DELIVERY_CONFIG.platforms.rappi },
      didi_food: { ...DEFAULT_DELIVERY_CONFIG.platforms.didi_food },
    },
  },

  registerCode: 'C1',
  defaultOpeningFund1: 1000,
  defaultOpeningFund2: 0,
  defaultPaymentMethod: 'efectivo',
  quickAmounts: [50, 100, 200, 500],
  soundEnabled: true,
  density: 'comfortable',
  keyboardShortcutsEnabled: true,
  displayPreset: 'auto',
  autoLockMinutes: 0,
  cashAlertEnabled: false,
  cashAlertThreshold: 5000,
  lowRamMode: false,
  notificationSettings: {
    ...DEFAULT_NOTIFICATION_SETTINGS,
    categories: { ...DEFAULT_NOTIFICATION_SETTINGS.categories },
  },
  ticketConfig: { ...DEFAULT_TICKET_CUSTOMIZATION },
  quoteImageConfig: { ...DEFAULT_QUOTE_IMAGE_CUSTOMIZATION },
};

const PREFS_STORAGE_KEY = 'bizuapp_preferences_v1';

const ALLOWED_METHODS: ActivePaymentMethod[] = PRIMARY_PAYMENT_METHODS;
const ALLOWED_PRINTER_AREAS: PrinterAreaRole[] = ['caja', 'cocina_caliente', 'cocina_fria', 'barra'];
const ALLOWED_PRINTER_TRANSPORTS: PrinterTransport[] = [
  'electron_usb',
  'lan_tcp',
  'bluetooth',
  'web_serial',
  'browser_fallback',
];

function sanitizeAntifraudActions(raw: unknown): Record<SensitiveActionKey, boolean> {
  const out = { ...DEFAULT_ANTIFRAUD_ACTIONS };
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    (Object.keys(DEFAULT_ANTIFRAUD_ACTIONS) as SensitiveActionKey[]).forEach((k) => {
      if (typeof obj[k] === 'boolean') out[k] = obj[k] as boolean;
    });
  }
  return out;
}

function sanitizePrinters(raw: unknown): ThermalPrinterConfig[] {
  if (!Array.isArray(raw)) {
    return DEFAULT_THERMAL_PRINTERS.map((p) => ({ ...p, categories: [...p.categories] }));
  }
  const out: ThermalPrinterConfig[] = [];
  for (const item of raw.slice(0, 16)) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    const id = typeof p.id === 'string' && p.id.trim() ? p.id.trim().slice(0, 64) : `prt_${out.length + 1}`;
    const name = typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 60) : 'Impresora';
    const area: PrinterAreaRole = ALLOWED_PRINTER_AREAS.includes(p.area as PrinterAreaRole)
      ? (p.area as PrinterAreaRole)
      : 'caja';
    const transport: PrinterTransport = ALLOWED_PRINTER_TRANSPORTS.includes(
      p.transport as PrinterTransport,
    )
      ? (p.transport as PrinterTransport)
      : 'electron_usb';
    const address = typeof p.address === 'string' ? p.address.trim().slice(0, 120) : '';
    const rawPort = Number(p.port);
    const port =
      Number.isFinite(rawPort) && rawPort >= 1 && rawPort <= 230400
        ? Math.round(rawPort)
        : transport === 'web_serial'
          ? 9600
          : 9100;
    const width = p.width === '58mm' ? '58mm' : '80mm';
    const categories = Array.isArray(p.categories)
      ? p.categories
          .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
          .map((c) => c.trim().slice(0, 48))
          .slice(0, 40)
      : area === 'caja'
        ? ['*']
        : [];
    const rawCopies = Number(p.copies);
    out.push({
      id,
      name,
      area,
      transport,
      address,
      port,
      width,
      active: typeof p.active === 'boolean' ? p.active : true,
      categories,
      openCashDrawer: typeof p.openCashDrawer === 'boolean' ? p.openCashDrawer : area === 'caja',
      copies: Number.isFinite(rawCopies) && rawCopies >= 1 && rawCopies <= 5 ? Math.round(rawCopies) : 1,
    });
  }
  return out;
}
const ALLOWED_PRESETS: DisplayResolutionPreset[] = DISPLAY_RESOLUTION_PRESETS.map((p) => p.id);
const ALLOWED_LOCK_MINUTES = new Set(AUTO_LOCK_OPTIONS.map((o) => o.value));
const ALLOWED_SEPARATORS: TicketSeparatorStyle[] = ['dashed', 'solid', 'dotted', 'double'];
const ALLOWED_FONT_SIZES: TicketFontSize[] = ['compact', 'normal', 'large'];
const ALLOWED_ALIGNS: TicketHeaderAlign[] = ['center', 'left'];
const ALLOWED_SECTORS: BusinessSector[] = ['cafeteria', 'autolavado', 'tienda', 'servicios'];
const ALLOWED_CURRENCIES: CurrencyCode[] = CURRENCY_OPTIONS.map((c) => c.code);
const ALLOWED_ROLES: OperatorRole[] = ['dueno', 'encargado', 'cajero'];
const ALLOWED_QUOTE_THEMES: QuoteImageTheme[] = QUOTE_IMAGE_THEMES.map((t) => t.id);
const ALLOWED_TERMINAL_PROVIDERS: TerminalProvider[] = ['none', 'mercado_pago_point', 'clip'];

function sanitizePacConfig(raw: unknown): PacIntegrationConfig {
  const d = DEFAULT_PAC_CONFIG;
  if (!raw || typeof raw !== 'object') return { ...d };
  const p = raw as Record<string, unknown>;
  return {
    provider: p.provider === 'finkok' ? 'finkok' : 'facturapi',
    sandboxMode: cleanBool(p.sandboxMode, d.sandboxMode),
    // Never persist or reload secret API keys from browser localStorage; configure FACTURAPI_SECRET_KEY on server.
    apiKey: '',
    enableTicketSelfInvoiceQr: cleanBool(p.enableTicketSelfInvoiceQr, d.enableTicketSelfInvoiceQr),
    publicPortalBaseUrl: cleanStr(p.publicPortalBaseUrl, d.publicPortalBaseUrl, 200).trim(),
    defaultProductKeySat:
      cleanStr(p.defaultProductKeySat, d.defaultProductKeySat, 12).replace(/[^0-9]/g, '') ||
      d.defaultProductKeySat,
    defaultUnitKeySat:
      cleanStr(p.defaultUnitKeySat, d.defaultUnitKeySat, 6).toUpperCase().replace(/[^A-Z0-9]/g, '') ||
      d.defaultUnitKeySat,
  };
}

function sanitizeTerminalConfig(raw: unknown): PaymentTerminalConfig {
  const d = DEFAULT_PAYMENT_TERMINAL_CONFIG;
  if (!raw || typeof raw !== 'object') return { ...d };
  const t = raw as Record<string, unknown>;
  return {
    defaultProvider: ALLOWED_TERMINAL_PROVIDERS.includes(t.defaultProvider as TerminalProvider)
      ? (t.defaultProvider as TerminalProvider)
      : d.defaultProvider,
    sandboxMode: cleanBool(t.sandboxMode, d.sandboxMode),
    mercadoPagoEnabled: cleanBool(t.mercadoPagoEnabled, d.mercadoPagoEnabled),
    // Secrets live strictly on the backend (MP_ACCESS_TOKEN).
    mercadoPagoAccessToken: '',
    mercadoPagoDeviceId: cleanStr(t.mercadoPagoDeviceId, d.mercadoPagoDeviceId, 80).trim(),
    clipEnabled: cleanBool(t.clipEnabled, d.clipEnabled),
    // Secrets live strictly on the backend (CLIP_API_KEY).
    clipApiKey: '',
    clipTerminalSerial: cleanStr(t.clipTerminalSerial, d.clipTerminalSerial, 80).trim(),
  };
}

function sanitizeDeliveryConfig(raw: unknown): DeliveryIntegrationConfig {
  const d = DEFAULT_DELIVERY_CONFIG;
  const clonePlatforms = (): DeliveryIntegrationConfig['platforms'] => ({
    uber_eats: { ...d.platforms.uber_eats },
    rappi: { ...d.platforms.rappi },
    didi_food: { ...d.platforms.didi_food },
  });
  if (!raw || typeof raw !== 'object') {
    return { ...d, platforms: clonePlatforms() };
  }
  const c = raw as Record<string, unknown>;
  const platforms = clonePlatforms();
  const rawPlats = c.platforms && typeof c.platforms === 'object' ? (c.platforms as Record<string, unknown>) : {};
  (['uber_eats', 'rappi', 'didi_food'] as DeliveryPlatform[]).forEach((plat) => {
    const entry = rawPlats[plat];
    if (!entry || typeof entry !== 'object') return;
    const obj = entry as Record<string, unknown>;
    const comm = Number(obj.commissionPercent);
    platforms[plat] = {
      enabled: cleanBool(obj.enabled, d.platforms[plat].enabled),
      commissionPercent:
        Number.isFinite(comm) && comm >= 0 && comm <= 60
          ? Math.round(comm * 100) / 100
          : d.platforms[plat].commissionPercent,
      storeId: cleanStr(obj.storeId, '', 80).trim(),
      // Secrets live strictly on the backend (DELIVERY_WEBHOOK_SECRET).
      webhookSecret: '',
    };
  });
  return {
    sandboxMode: cleanBool(c.sandboxMode, d.sandboxMode),
    autoRegisterInCutOnAccept: cleanBool(c.autoRegisterInCutOnAccept, d.autoRegisterInCutOnAccept),
    platforms,
  };
}

export function getDisplayResolutionOption(
  preset: DisplayResolutionPreset,
): DisplayResolutionOption {
  return (
    DISPLAY_RESOLUTION_PRESETS.find((p) => p.id === preset) ?? DISPLAY_RESOLUTION_PRESETS[0]
  );
}

export function sanitizeQuickAmounts(raw: number[]): number[] {
  const cleaned = raw
    .map((n) => Math.round(Number(n)))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 100000);
  const unique = Array.from(new Set(cleaned)).slice(0, 6);
  return unique.length > 0 ? unique : [...DEFAULT_APP_PREFERENCES.quickAmounts];
}

function cleanStr(value: unknown, fallback: string, maxLen: number): string {
  if (typeof value !== 'string') return fallback;
  return value.slice(0, maxLen);
}

function cleanBool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

export function sanitizeTicketCustomization(
  raw?: Partial<TicketCustomization> | null,
): TicketCustomization {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_TICKET_CUSTOMIZATION };
  }
  const d = DEFAULT_TICKET_CUSTOMIZATION;
  const rawLogo =
    typeof raw.logoDataUrl === 'string' && raw.logoDataUrl.startsWith('data:image/')
      ? raw.logoDataUrl.slice(0, 180_000)
      : null;
  const rawHeight = Number(raw.logoHeightPx);
  const rawOpacity = Number(raw.logoOpacity);
  const rawPosX = Number(raw.logoPosXPercent);
  const rawPosY = Number(raw.logoPosYPercent);
  const allowedLogoAligns: TicketLogoAlign[] = ['left', 'center', 'right'];
  const allowedLogoPositionModes: TicketLogoPositionMode[] = ['header', 'free'];

  return {
    showLogo: cleanBool(raw.showLogo, d.showLogo),
    logoDataUrl: rawLogo,
    logoHeightPx:
      Number.isFinite(rawHeight) && rawHeight >= 24 && rawHeight <= 220
        ? Math.round(rawHeight)
        : d.logoHeightPx,
    logoAlign:
      raw.logoAlign && allowedLogoAligns.includes(raw.logoAlign)
        ? raw.logoAlign
        : d.logoAlign,
    logoOpacity:
      Number.isFinite(rawOpacity) && rawOpacity >= 5 && rawOpacity <= 100
        ? Math.round(rawOpacity)
        : (d.logoOpacity ?? 100),
    logoPositionMode:
      raw.logoPositionMode && allowedLogoPositionModes.includes(raw.logoPositionMode)
        ? raw.logoPositionMode
        : (d.logoPositionMode ?? 'header'),
    logoPosXPercent:
      Number.isFinite(rawPosX) && rawPosX >= 0 && rawPosX <= 100
        ? Math.round(rawPosX)
        : (d.logoPosXPercent ?? 50),
    logoPosYPercent:
      Number.isFinite(rawPosY) && rawPosY >= 0 && rawPosY <= 100
        ? Math.round(rawPosY)
        : (d.logoPosYPercent ?? 35),
    businessName: (() => {
      const cleaned = cleanStr(raw.businessName, d.businessName, 60).trim();
      const lower = cleaned.toLowerCase();
      if (
        !cleaned ||
        lower === 'bizuapp' ||
        lower === 'bizu app' ||
        lower === 'cafe bizu' ||
        lower === 'café bizu' ||
        lower === 'cafe bisu' ||
        lower === 'café bisu' ||
        lower === 'café bisú'
      ) {
        return d.businessName;
      }
      return cleaned;
    })(),
    subtitle: cleanStr(raw.subtitle, d.subtitle, 80),
    customerTitle: cleanStr(raw.customerTitle, d.customerTitle, 50),
    cutTitle: cleanStr(raw.cutTitle, d.cutTitle, 50),
    showBranchName: cleanBool(raw.showBranchName, d.showBranchName),
    showBranchAddress: cleanBool(raw.showBranchAddress, d.showBranchAddress),
    customAddress: cleanStr(raw.customAddress, d.customAddress, 120),
    phone: cleanStr(raw.phone, d.phone, 40),
    rfcOrTaxId: cleanStr(raw.rfcOrTaxId, d.rfcOrTaxId, 40),
    headerExtraLine: cleanStr(raw.headerExtraLine, d.headerExtraLine, 90),

    showDateTime: cleanBool(raw.showDateTime, d.showDateTime),
    showFolioAndShift: cleanBool(raw.showFolioAndShift, d.showFolioAndShift),
    showCashierName: cleanBool(raw.showCashierName, d.showCashierName),
    showItemModifiers: cleanBool(raw.showItemModifiers, d.showItemModifiers),
    showItemNotes: cleanBool(raw.showItemNotes, d.showItemNotes),
    showPaymentBreakdown: cleanBool(raw.showPaymentBreakdown, d.showPaymentBreakdown),
    showCashAndChange: cleanBool(raw.showCashAndChange, d.showCashAndChange),
    showCutSignatureLine: cleanBool(raw.showCutSignatureLine, d.showCutSignatureLine),
    cutSignatureLabel: (() => {
      const sig = cleanStr(raw.cutSignatureLabel, d.cutSignatureLabel, 60);
      return /bis[úu]|cafe\s*bizu/i.test(sig) ? d.cutSignatureLabel : sig;
    })(),

    footerThankYou: cleanStr(raw.footerThankYou, d.footerThankYou, 80),
    footerMessage: cleanStr(raw.footerMessage, d.footerMessage, 160),
    wifiNetwork: cleanStr(raw.wifiNetwork, d.wifiNetwork, 48),
    wifiPassword: cleanStr(raw.wifiPassword, d.wifiPassword, 48),
    socialHandle: cleanStr(raw.socialHandle, d.socialHandle, 60),
    showQrCode: cleanBool(raw.showQrCode, d.showQrCode),
    qrLabel: cleanStr(raw.qrLabel, d.qrLabel, 60),
    qrUrl: cleanStr(raw.qrUrl, d.qrUrl, 240),
    showAppBrandFooter: cleanBool(raw.showAppBrandFooter, d.showAppBrandFooter),

    headerAlign:
      raw.headerAlign && ALLOWED_ALIGNS.includes(raw.headerAlign)
        ? raw.headerAlign
        : d.headerAlign,
    separatorStyle:
      raw.separatorStyle && ALLOWED_SEPARATORS.includes(raw.separatorStyle)
        ? raw.separatorStyle
        : d.separatorStyle,
    fontSize:
      raw.fontSize && ALLOWED_FONT_SIZES.includes(raw.fontSize) ? raw.fontSize : d.fontSize,
    uppercaseBusinessName: cleanBool(raw.uppercaseBusinessName, d.uppercaseBusinessName),
    printableWidthMm80: (() => {
      const n = Number(raw.printableWidthMm80);
      return Number.isFinite(n) && n >= 60 && n <= 76 ? Math.round(n * 2) / 2 : (d.printableWidthMm80 ?? 70);
    })(),
    printableWidthMm58: (() => {
      const n = Number(raw.printableWidthMm58);
      return Number.isFinite(n) && n >= 42 && n <= 54 ? Math.round(n * 2) / 2 : (d.printableWidthMm58 ?? 48);
    })(),
    printOffsetXMm: (() => {
      const n = Number(raw.printOffsetXMm);
      return Number.isFinite(n) && n >= -6 && n <= 8 ? Math.round(n * 2) / 2 : (d.printOffsetXMm ?? 0);
    })(),
  };
}

export function sanitizeNotificationSettings(
  raw?: Partial<NotificationSettings> | null,
): NotificationSettings {
  const categories = { ...DEFAULT_NOTIFICATION_SETTINGS.categories };
  if (raw && typeof raw === 'object' && raw.categories && typeof raw.categories === 'object') {
    for (const meta of LIVE_EVENT_CATEGORY_LIST) {
      const val = (raw.categories as Partial<Record<LiveEventCategory, unknown>>)[meta.id];
      if (typeof val === 'boolean') {
        categories[meta.id] = val;
      }
    }
  }
  return {
    remoteDevicesEnabled: cleanBool(
      raw?.remoteDevicesEnabled,
      DEFAULT_NOTIFICATION_SETTINGS.remoteDevicesEnabled,
    ),
    appUpdatesEnabled: cleanBool(
      raw?.appUpdatesEnabled,
      DEFAULT_NOTIFICATION_SETTINGS.appUpdatesEnabled,
    ),
    categories,
  };
}

export function loadAppPreferences(): AppPreferences {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_APP_PREFERENCES,
        lowRamMode: detectDefaultLowRamMode(),
        notificationSettings: sanitizeNotificationSettings(null),
        ticketConfig: { ...DEFAULT_TICKET_CUSTOMIZATION },
        quoteImageConfig: { ...DEFAULT_QUOTE_IMAGE_CUSTOMIZATION },
      };
    }
    const parsed = JSON.parse(raw) as Partial<AppPreferences>;

    const f1 = Number(parsed.defaultOpeningFund1);
    const f2 = Number(parsed.defaultOpeningFund2);
    const lockMin = Number(parsed.autoLockMinutes);
    const cashCap = Number(parsed.cashAlertThreshold);
    const taxRate = Number(parsed.taxRatePercent);
    const rawBrandLogo =
      typeof parsed.businessLogoDataUrl === 'string' &&
      parsed.businessLogoDataUrl.startsWith('data:image/')
        ? parsed.businessLogoDataUrl.slice(0, 180_000)
        : null;

    return {
      businessSector:
        parsed.businessSector && ALLOWED_SECTORS.includes(parsed.businessSector)
          ? parsed.businessSector
          : DEFAULT_APP_PREFERENCES.businessSector,
      businessName: (() => {
        const cleaned = cleanStr(
          parsed.businessName,
          DEFAULT_APP_PREFERENCES.businessName,
          60,
        ).trim();
        const lower = cleaned.toLowerCase();
        if (
          !cleaned ||
          lower === 'bizuapp' ||
          lower === 'bizu app' ||
          lower === 'cafe bizu' ||
          lower === 'café bizu' ||
          lower === 'cafe bisu' ||
          lower === 'café bisu' ||
          lower === 'café bisú'
        ) {
          return 'POS & Data';
        }
        return cleaned;
      })(),
      businessLogoDataUrl: rawBrandLogo,
      currency:
        parsed.currency && ALLOWED_CURRENCIES.includes(parsed.currency)
          ? parsed.currency
          : DEFAULT_APP_PREFERENCES.currency,
      taxEnabled: cleanBool(parsed.taxEnabled, DEFAULT_APP_PREFERENCES.taxEnabled),
      taxRatePercent:
        Number.isFinite(taxRate) && taxRate >= 0 && taxRate <= 50
          ? Math.round(taxRate * 100) / 100
          : DEFAULT_APP_PREFERENCES.taxRatePercent,
      taxIncludedInPrice: cleanBool(
        parsed.taxIncludedInPrice,
        DEFAULT_APP_PREFERENCES.taxIncludedInPrice,
      ),
      operatorRole:
        parsed.operatorRole && ALLOWED_ROLES.includes(parsed.operatorRole)
          ? parsed.operatorRole
          : DEFAULT_APP_PREFERENCES.operatorRole,
      activeOperatorId: cleanStr(parsed.activeOperatorId, '', 128),
      activeOperatorName: cleanStr(parsed.activeOperatorName, '', 80),
      requirePinForSensitiveActions: cleanBool(
        parsed.requirePinForSensitiveActions,
        DEFAULT_APP_PREFERENCES.requirePinForSensitiveActions,
      ),
      antifraudActions: sanitizeAntifraudActions(parsed.antifraudActions),
      silentPrintDesktopEnabled: cleanBool(
        parsed.silentPrintDesktopEnabled,
        DEFAULT_APP_PREFERENCES.silentPrintDesktopEnabled,
      ),
      directEscPosEnabled: cleanBool(
        parsed.directEscPosEnabled,
        DEFAULT_APP_PREFERENCES.directEscPosEnabled,
      ),
      autoOpenCashDrawer: cleanBool(
        parsed.autoOpenCashDrawer,
        DEFAULT_APP_PREFERENCES.autoOpenCashDrawer,
      ),
      autoOpenDrawerOnShiftOpen: cleanBool(
        parsed.autoOpenDrawerOnShiftOpen,
        DEFAULT_APP_PREFERENCES.autoOpenDrawerOnShiftOpen,
      ),
      autoRoutePrintsByCategory: cleanBool(
        parsed.autoRoutePrintsByCategory,
        DEFAULT_APP_PREFERENCES.autoRoutePrintsByCategory,
      ),
      printers: sanitizePrinters(parsed.printers),
      autoSendToPrepOnPosSale: cleanBool(
        parsed.autoSendToPrepOnPosSale,
        DEFAULT_APP_PREFERENCES.autoSendToPrepOnPosSale,
      ),
      loyaltyEnabled: cleanBool(parsed.loyaltyEnabled, DEFAULT_APP_PREFERENCES.loyaltyEnabled),
      loyaltyPointsPercent:
        typeof parsed.loyaltyPointsPercent === 'number' &&
        Number.isFinite(parsed.loyaltyPointsPercent) &&
        parsed.loyaltyPointsPercent >= 0 &&
        parsed.loyaltyPointsPercent <= 50
          ? Math.round(parsed.loyaltyPointsPercent * 100) / 100
          : DEFAULT_APP_PREFERENCES.loyaltyPointsPercent,
      loyaltyStampGoal:
        typeof parsed.loyaltyStampGoal === 'number' &&
        Number.isFinite(parsed.loyaltyStampGoal) &&
        parsed.loyaltyStampGoal >= 2 &&
        parsed.loyaltyStampGoal <= 100
          ? Math.round(parsed.loyaltyStampGoal)
          : DEFAULT_APP_PREFERENCES.loyaltyStampGoal,
      cfdiIssuerRfc: cleanStr(parsed.cfdiIssuerRfc, '', 16).toUpperCase(),
      cfdiIssuerName: cleanStr(parsed.cfdiIssuerName, '', 120),
      cfdiIssuerRegimen: cleanStr(parsed.cfdiIssuerRegimen, '626', 10) || '626',
      cfdiIssuerCp: cleanStr(parsed.cfdiIssuerCp, '', 10),
      pacConfig: sanitizePacConfig(parsed.pacConfig),
      terminalConfig: sanitizeTerminalConfig(parsed.terminalConfig),
      deliveryConfig: sanitizeDeliveryConfig(parsed.deliveryConfig),

      registerCode:
        cleanStr(parsed.registerCode, 'C1', 8)
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, '') || 'C1',
      defaultOpeningFund1:
        Number.isFinite(f1) && f1 >= 0 && f1 <= 10_000_000
          ? Math.round(f1 * 100) / 100
          : DEFAULT_APP_PREFERENCES.defaultOpeningFund1,
      defaultOpeningFund2:
        Number.isFinite(f2) && f2 >= 0 && f2 <= 10_000_000
          ? Math.round(f2 * 100) / 100
          : DEFAULT_APP_PREFERENCES.defaultOpeningFund2,
      defaultPaymentMethod:
        parsed.defaultPaymentMethod && ALLOWED_METHODS.includes(parsed.defaultPaymentMethod)
          ? parsed.defaultPaymentMethod
          : DEFAULT_APP_PREFERENCES.defaultPaymentMethod,
      quickAmounts: Array.isArray(parsed.quickAmounts)
        ? sanitizeQuickAmounts(parsed.quickAmounts)
        : [...DEFAULT_APP_PREFERENCES.quickAmounts],
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean'
          ? parsed.soundEnabled
          : DEFAULT_APP_PREFERENCES.soundEnabled,
      density:
        parsed.density === 'compact' || parsed.density === 'comfortable'
          ? parsed.density
          : DEFAULT_APP_PREFERENCES.density,
      keyboardShortcutsEnabled:
        typeof parsed.keyboardShortcutsEnabled === 'boolean'
          ? parsed.keyboardShortcutsEnabled
          : DEFAULT_APP_PREFERENCES.keyboardShortcutsEnabled,
      displayPreset:
        parsed.displayPreset && ALLOWED_PRESETS.includes(parsed.displayPreset)
          ? parsed.displayPreset
          : DEFAULT_APP_PREFERENCES.displayPreset,
      autoLockMinutes:
        Number.isFinite(lockMin) && ALLOWED_LOCK_MINUTES.has(lockMin)
          ? lockMin
          : DEFAULT_APP_PREFERENCES.autoLockMinutes,
      cashAlertEnabled:
        typeof parsed.cashAlertEnabled === 'boolean'
          ? parsed.cashAlertEnabled
          : DEFAULT_APP_PREFERENCES.cashAlertEnabled,
      cashAlertThreshold:
        Number.isFinite(cashCap) && cashCap >= 100 && cashCap <= 10_000_000
          ? Math.round(cashCap)
          : DEFAULT_APP_PREFERENCES.cashAlertThreshold,
      lowRamMode:
        typeof parsed.lowRamMode === 'boolean'
          ? parsed.lowRamMode
          : detectDefaultLowRamMode(),
      notificationSettings: sanitizeNotificationSettings(parsed.notificationSettings),
      ticketConfig: sanitizeTicketCustomization(parsed.ticketConfig),
      quoteImageConfig: sanitizeQuoteImageCustomization(parsed.quoteImageConfig),
    };
  } catch {
    return {
      ...DEFAULT_APP_PREFERENCES,
      lowRamMode: detectDefaultLowRamMode(),
      notificationSettings: sanitizeNotificationSettings(null),
      ticketConfig: { ...DEFAULT_TICKET_CUSTOMIZATION },
      quoteImageConfig: { ...DEFAULT_QUOTE_IMAGE_CUSTOMIZATION },
    };
  }
}

export function sanitizeQuoteImageCustomization(
  raw: Partial<QuoteImageCustomization> | undefined | null,
): QuoteImageCustomization {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_QUOTE_IMAGE_CUSTOMIZATION };
  }
  const d = DEFAULT_QUOTE_IMAGE_CUSTOMIZATION;
  const rawLogo =
    typeof raw.logoDataUrl === 'string' && raw.logoDataUrl.startsWith('data:image/')
      ? raw.logoDataUrl.slice(0, 220_000)
      : null;
  const rawAccent =
    typeof raw.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.accentColor.trim())
      ? raw.accentColor.trim()
      : d.accentColor;

  return {
    theme: raw.theme && ALLOWED_QUOTE_THEMES.includes(raw.theme) ? raw.theme : d.theme,
    accentColor: rawAccent,
    showLogo: cleanBool(raw.showLogo, d.showLogo),
    logoDataUrl: rawLogo,
    businessName: cleanStr(raw.businessName, d.businessName, 70),
    tagline: cleanStr(raw.tagline, d.tagline, 100),
    phone: cleanStr(raw.phone, d.phone, 40),
    whatsapp: cleanStr(raw.whatsapp, d.whatsapp, 40),
    email: cleanStr(raw.email, d.email, 100),
    website: cleanStr(raw.website, d.website, 100),
    address: cleanStr(raw.address, d.address, 140),
    taxId: cleanStr(raw.taxId, d.taxId, 40),
    headerTitle: cleanStr(raw.headerTitle, d.headerTitle, 40) || d.headerTitle,
    footerTitle: cleanStr(raw.footerTitle, d.footerTitle, 50) || d.footerTitle,
    defaultTerms: cleanStr(raw.defaultTerms, d.defaultTerms, 400),
    footerMessage: cleanStr(raw.footerMessage, d.footerMessage, 160),
    showItemDescription: cleanBool(raw.showItemDescription, d.showItemDescription),
    showUnitPrices: cleanBool(raw.showUnitPrices, d.showUnitPrices),
    showValidityBadge: cleanBool(raw.showValidityBadge, d.showValidityBadge),
    showSignatureBlock: cleanBool(raw.showSignatureBlock, d.showSignatureBlock),
  };
}

export function saveAppPreferences(prefs: AppPreferences): void {
  try {
    const safePrefs: AppPreferences = {
      ...prefs,
      pacConfig: { ...prefs.pacConfig, apiKey: '' },
      terminalConfig: {
        ...prefs.terminalConfig,
        mercadoPagoAccessToken: '',
        clipApiKey: '',
      },
      deliveryConfig: {
        ...prefs.deliveryConfig,
        platforms: {
          uber_eats: { ...prefs.deliveryConfig.platforms.uber_eats, webhookSecret: '' },
          rappi: { ...prefs.deliveryConfig.platforms.rappi, webhookSecret: '' },
          didi_food: { ...prefs.deliveryConfig.platforms.didi_food, webhookSecret: '' },
        },
      },
    };
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(safePrefs));
  } catch {
    // ignore storage errors
  }
}

let sharedAudioCtx: AudioContext | null = null;

/**
 * Plays a crisp, distinct Web Audio confirmation chime depending on the event type:
 * - 'entrada': bright ascending cash-register double chime (ventas, entradas, abonos, checador entrada)
 * - 'salida': warm descending two-tone exit confirmation (gastos, compras, retiros, devoluciones, checador salida)
 * - 'cuenta': upbeat mid-range notification tone (cuentas abiertas, cocina, cotizaciones)
 * - 'alerta': attention double pulse (alertas o bloqueos)
 * Never throws or blocks if the browser disallows audio.
 */
export function playActionChime(kind: 'entrada' | 'salida' | 'cuenta' | 'alerta'): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    const ctx = sharedAudioCtx;

    const trigger = () => {
      try {
        const now = ctx.currentTime;

        const playTone = (
          freq: number,
          startOffset: number,
          duration: number,
          type: OscillatorType,
          peakGain: number
        ) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = type;
          osc.frequency.setValueAtTime(freq, now + startOffset);
          gain.gain.setValueAtTime(0.0001, now + startOffset);
          gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.014);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + startOffset);
          osc.stop(now + startOffset + duration + 0.015);
        };

        if (kind === 'entrada') {
          // Bright ascending cash-register chime (E5 -> B5 + gentle E6 sparkle)
          playTone(659.25, 0, 0.13, 'sine', 0.09);
          playTone(987.77, 0.075, 0.19, 'sine', 0.095);
          playTone(1318.51, 0.11, 0.16, 'triangle', 0.045);
        } else if (kind === 'salida') {
          // Warm descending exit/expense confirmation (E5 -> C5 -> A4)
          playTone(587.33, 0, 0.11, 'triangle', 0.085);
          playTone(440.0, 0.085, 0.19, 'sine', 0.09);
        } else if (kind === 'cuenta') {
          // Crisp kitchen / tab chime (C5 -> G5)
          playTone(523.25, 0, 0.11, 'sine', 0.075);
          playTone(783.99, 0.08, 0.16, 'sine', 0.08);
        } else {
          // Alert double-pulse
          playTone(740, 0, 0.09, 'triangle', 0.08);
          playTone(554.37, 0.1, 0.14, 'triangle', 0.085);
        }
      } catch {
        // ignore audio scheduling errors
      }
    };

    if (ctx.state === 'suspended') {
      void ctx.resume().then(trigger).catch(() => {});
    } else {
      trigger();
    }
  } catch {
    // ignore audio errors
  }
}

