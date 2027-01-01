import type { Timestamp } from 'firebase/firestore';

export type ShiftId = '1' | '2';
export type BusinessSector = 'cafeteria' | 'autolavado' | 'tienda' | 'servicios';
export type CurrencyCode = 'MXN' | 'USD' | 'COP' | 'EUR' | 'ARS' | 'CLP' | 'PEN';
export type OperatorRole = 'dueno' | 'encargado' | 'cajero';
export type PosAccountStatus = 'abierta' | 'cerrada';
export type QuoteStatus = 'borrador' | 'enviada' | 'aceptada' | 'vencida';
export type AppNotificationKind = 'entrada' | 'salida' | 'pos' | 'cuenta' | 'alerta' | 'info';

export interface AppNotification {
  id: string;
  kind: AppNotificationKind;
  title: string;
  message: string;
  amount?: number;
  timestamp: string;
  read: boolean;
}

export type PaymentMethod =
  | 'efectivo'
  | 'tarjeta'
  | 'credito'
  | 'debito'
  | 'transferencia'
  | 'cupon'
  | 'otro';
export type ActivePaymentMethod = 'efectivo' | 'tarjeta' | 'transferencia' | 'cupon' | 'otro';
export type ReceiptType = 'ninguno' | 'foto' | 'documento' | 'nota';
export type CashMovementType = 'entrada' | 'retiro' | 'deposito';
export type CutStatus = 'abierto' | 'cerrado';
export type TicketWidth = '80mm' | '58mm';
export type ThemeId =
  | 'cyberpunk'
  | 'legacy'
  | 'neon-tokyo'
  | 'cobalto'
  | 'titanio'
  | 'espresso'
  | 'matcha'
  | 'violeta'
  | 'ambar';

export interface ThemePreset {
  id: ThemeId;
  name: string;
  description: string;
  swatches: [string, string, string, string];
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'cyberpunk',
    name: 'Cyberpunk Rojo Carmesí',
    description: 'HUD Cyberpunk con gradiente de rojo carmesí a negro profundo y acentos cian (predeterminado).',
    swatches: ['#570614', '#11070A', '#FF2E4C', '#38E8FF'],
  },
  {
    id: 'legacy',
    name: 'Skin Legacy (Fácil y Clara)',
    description: 'Diseño minimalista en fondo blanco, letras grandes, alto contraste y etiquetas simples ideal para cualquier edad y PCs básicas.',
    swatches: ['#F6F7F9', '#FFFFFF', '#1D4ED8', '#047857'],
  },
  {
    id: 'neon-tokyo',
    name: 'Neón Tokio',
    description: 'Gradiente nocturno de magenta neón a negro índigo con acentos cian eléctrico.',
    swatches: ['#3B0732', '#0D0819', '#F43F5E', '#22D3EE'],
  },
  {
    id: 'cobalto',
    name: 'Cobalto Lunar',
    description: 'Azul zafiro profundo hacia negro espacial con reflejos cobalto y hielo.',
    swatches: ['#0B2457', '#070F21', '#3B82F6', '#38BDF8'],
  },
  {
    id: 'titanio',
    name: 'Titanio Blanco',
    description: 'Modo claro futurista en blanco plata y gris grafito con acentos rojo táctico.',
    swatches: ['#E2E8F0', '#FFFFFF', '#0F172A', '#DC2626'],
  },
  {
    id: 'espresso',
    name: 'Espresso Clásico',
    description: 'Papel claro cálido con barra carbón y acento verde bosque.',
    swatches: ['#F7F6F3', '#FFFFFF', '#1B1917', '#1E4D3B'],
  },
  {
    id: 'matcha',
    name: 'Noche Matcha',
    description: 'Modo oscuro orgánico de barra de café con acento verde matcha.',
    swatches: ['#0D1210', '#141C19', '#D4B996', '#4ADE80'],
  },
  {
    id: 'violeta',
    name: 'Violeta Eléctrico',
    description: 'Superficie clara limpia con índigo profundo y violeta vivo.',
    swatches: ['#F5F3FF', '#FFFFFF', '#1E1038', '#7C3AED'],
  },
  {
    id: 'ambar',
    name: 'Ámbar Tostado',
    description: 'Oscuro cálido inspirado en granos de café, cobre y dorado ámbar.',
    swatches: ['#120E0C', '#1C1613', '#FB923C', '#F59E0B'],
  },
];

export type EmployeeSalaryType = 'diario' | 'hora' | 'semanal' | 'quincenal' | 'mensual';

export const EMPLOYEE_SALARY_TYPE_LABELS: Record<EmployeeSalaryType, string> = {
  diario: 'Por día',
  hora: 'Por hora',
  semanal: 'Semanal',
  quincenal: 'Quincenal',
  mensual: 'Mensual',
};

export interface Employee {
  id: string;
  ownerId: string;
  name: string;
  role: string;
  accessRole?: OperatorRole;
  commissionPercent?: number;
  pinSalt?: string;
  pinHash?: string;
  branchId?: string;
  phone?: string;
  email?: string;
  curp?: string;
  rfc?: string;
  nss?: string;
  hireDate?: string; // YYYY-MM-DD
  salaryType?: EmployeeSalaryType;
  baseSalary?: number;
  shiftSchedule?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  address?: string;
  notes?: string;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Branch {
  id: string;
  ownerId: string;
  name: string;
  address: string;
  active: boolean;
  passcodeSalt?: string;
  passcodeHash?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserProfile {
  uid: string;
  fullName: string;
  email: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CustomerRecord {
  id: string;
  ownerId: string;
  branchId: string;
  name: string;
  phone: string;
  email?: string;
  rfc?: string;
  razonSocial?: string;
  codigoPostal?: string;
  regimenFiscal?: string;
  usoCfdi?: string;
  birthday?: string; // YYYY-MM-DD
  tags?: string;
  reference: string;
  notes: string;
  visitsCount: number;
  totalSpent: number;
  loyaltyPoints?: number;
  storeCreditBalance?: number;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DailyCut {
  id: string;
  ownerId: string;
  date: string; // YYYY-MM-DD
  branchId: string;
  branchName: string;
  shift1Manager: string;
  shift2Manager: string;
  shift1OpeningFund: number;
  shift2OpeningFund: number;
  shift1ActualCash: number;
  shift2ActualCash: number;
  shift1Counted: boolean;
  shift2Counted: boolean;
  shift1CheckpointAt?: string;
  shift1CheckpointBy?: string;
  observations: string;
  status: CutStatus;
  closedBy: string;
  closedAt: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface OrderRecord {
  id: string;
  ownerId: string;
  cutId: string;
  folio: string;
  shift: ShiftId;
  time: string; // HH:MM
  description: string;
  paymentMethod: PaymentMethod;
  paymentDetail?: string;
  amount: number;
  posItemsJson?: string;
  reopenedCount?: number;
  accountName?: string;
  createdAt?: Timestamp;
}

export interface RecipeIngredientItem {
  ingredientId: string;
  ingredientName: string;
  qty: number;
  unit: string;
}

export interface Product {
  id: string;
  ownerId: string;
  branchId: string; // 'all' (compartido en sucursales) o ID de sucursal específica
  sku: string;
  name: string;
  category: string;
  price: number;
  cost?: number;
  stock?: number;
  minStock?: number;
  trackStock?: boolean;
  barcode?: string;
  isIngredient?: boolean;
  unitLabel?: string;
  recipeJson?: string;
  color: string;
  modifierGroupIds: string[];
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export function parseProductRecipe(recipeJson: string | undefined): RecipeIngredientItem[] {
  if (!recipeJson) return [];
  try {
    const parsed = JSON.parse(recipeJson);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (r): r is RecipeIngredientItem =>
          Boolean(r) &&
          typeof r === 'object' &&
          typeof r.ingredientId === 'string' &&
          typeof r.ingredientName === 'string' &&
          typeof r.qty === 'number' &&
          Number.isFinite(r.qty) &&
          r.qty > 0,
      )
      .map((r) => ({
        ingredientId: r.ingredientId.slice(0, 128),
        ingredientName: r.ingredientName.slice(0, 90),
        qty: Math.round(r.qty * 1000) / 1000,
        unit: typeof r.unit === 'string' ? r.unit.slice(0, 20) : 'pz',
      }));
  } catch {
    return [];
  }
}

export interface ModifierOption {
  id: string;
  name: string;
  priceDelta: number;
}

export type ModifierSelectionType = 'single' | 'multiple';

export interface ModifierGroup {
  id: string;
  ownerId: string;
  name: string;
  selectionType: ModifierSelectionType;
  required: boolean;
  optionsJson: string;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PosOrderModifierSnapshot {
  groupName: string;
  optionName: string;
  priceDelta: number;
}

export type ServiceCourse = 'bebidas' | '1er_tiempo' | '2do_tiempo' | 'postre';

export const SERVICE_COURSE_ORDER: ServiceCourse[] = [
  'bebidas',
  '1er_tiempo',
  '2do_tiempo',
  'postre',
];

export const SERVICE_COURSE_LABELS: Record<ServiceCourse, string> = {
  bebidas: 'Bebidas',
  '1er_tiempo': '1er Tiempo',
  '2do_tiempo': '2do Tiempo',
  postre: 'Postre',
};

export interface PosOrderItemSnapshot {
  productId: string;
  sku: string;
  name: string;
  category: string;
  qty: number;
  unitPrice: number;
  unitCost?: number;
  modifiers?: PosOrderModifierSnapshot[];
  note?: string;
  lineTotal: number;
  course?: ServiceCourse;
  seatNumber?: number;
  sentToKitchen?: boolean;
}

export interface PosOrderMetadata {
  items: PosOrderItemSnapshot[];
  subtotal: number;
  discountType: 'none' | 'percent' | 'amount';
  discountValue: number;
  discountAmount: number;
  taxAmount?: number;
  taxRate?: number;
  taxIncluded?: boolean;
  total: number;
  paymentBreakdown: {
    method: ActivePaymentMethod;
    amount: number;
    detail?: string;
  }[];
  cashTendered: number;
  changeDue: number;
  accountName?: string;
  customerName?: string;
  reopened?: boolean;
}

export interface PosAccountPaymentEntry {
  id: string;
  time: string;
  method: ActivePaymentMethod;
  amount: number;
  detail?: string;
  note?: string;
  orderId?: string;
}

export interface PosAccount {
  id: string;
  ownerId: string;
  branchId: string;
  cutId: string;
  name: string;
  customerId: string;
  customerName: string;
  status: PosAccountStatus;
  itemsJson: string;
  discountType: 'none' | 'percent' | 'amount';
  discountValue: number;
  paidAmount: number;
  paymentsJson: string;
  linkedOrderIds: string[];
  reopenedCount: number;
  notes: string;
  openedAt: string;
  closedAt: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface QuoteItemSnapshot {
  id: string;
  productId?: string;
  name: string;
  description?: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
}

export interface QuoteRecord {
  id: string;
  ownerId: string;
  branchId: string;
  folio: string;
  date: string; // YYYY-MM-DD
  validUntil: string; // YYYY-MM-DD
  status: QuoteStatus;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  customerReference: string;
  itemsJson: string;
  subtotal: number;
  discountType: 'none' | 'percent' | 'amount';
  discountValue: number;
  discountAmount: number;
  taxEnabled: boolean;
  taxRate: number;
  taxIncluded: boolean;
  taxAmount: number;
  total: number;
  depositAmount?: number;
  convertedAccountId?: string;
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export const QUOTE_STATUS_LABELS: Record<QuoteStatus, string> = {
  borrador: 'Borrador',
  enviada: 'Enviada',
  aceptada: 'Aceptada',
  vencida: 'Vencida',
};

export type ReceivableStatus = 'pendiente' | 'parcial' | 'pagada' | 'vencida';

export interface ReceivablePaymentEntry {
  id: string;
  date: string;
  time: string;
  method: ActivePaymentMethod;
  amount: number;
  note?: string;
  orderId?: string;
  operatorName?: string;
}

export interface ReceivableRecord {
  id: string;
  ownerId: string;
  branchId: string;
  folio: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  concept: string;
  totalAmount: number;
  paidAmount: number;
  balance: number;
  dueDate: string; // YYYY-MM-DD or ''
  status: ReceivableStatus;
  paymentsJson: string;
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export const RECEIVABLE_STATUS_LABELS: Record<ReceivableStatus, string> = {
  pendiente: 'Pendiente',
  parcial: 'Abono Parcial',
  pagada: 'Liquidada',
  vencida: 'Vencida',
};

export function parseReceivablePayments(paymentsJson: string | undefined): ReceivablePaymentEntry[] {
  if (!paymentsJson) return [];
  try {
    const parsed = JSON.parse(paymentsJson);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is ReceivablePaymentEntry =>
        Boolean(p) && typeof p === 'object' && typeof p.amount === 'number' && typeof p.method === 'string',
    );
  } catch {
    return [];
  }
}

export interface SupplierRecord {
  id: string;
  ownerId: string;
  branchId: string;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  category: string;
  rfc: string;
  notes: string;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type InventoryMovementType = 'compra' | 'venta' | 'merma' | 'ajuste' | 'devolucion';

export interface InventoryMovementRecord {
  id: string;
  ownerId: string;
  branchId: string;
  productId: string;
  productName: string;
  type: InventoryMovementType;
  quantityDelta: number;
  previousStock: number;
  newStock: number;
  unitCost: number;
  totalCost: number;
  supplierId: string;
  supplierName: string;
  reason: string;
  operatorName: string;
  date: string;
  time: string;
  createdAt?: Timestamp;
}

export const INVENTORY_MOVEMENT_LABELS: Record<InventoryMovementType, string> = {
  compra: 'Compra / Entrada',
  venta: 'Venta POS',
  merma: 'Merma / Daño',
  ajuste: 'Ajuste Físico',
  devolucion: 'Devolución',
};

export type PrepTicketStatus = 'pendiente' | 'preparando' | 'listo' | 'entregado';

export type PrepItemStatus = 'pendiente' | 'preparando' | 'listo';

export interface PrepTicketItem {
  name: string;
  qty: number;
  modifiers?: string;
  modifiersSummary?: string;
  note?: string;
  course?: ServiceCourse;
  seatNumber?: number;
  itemStatus?: PrepItemStatus;
}

export type PrepTicketItemSnapshot = PrepTicketItem;

export interface PrepTicketRecord {
  id: string;
  ownerId: string;
  branchId: string;
  cutId: string;
  folio: string;
  accountName: string;
  customerName: string;
  station: string;
  status: PrepTicketStatus;
  itemsJson: string;
  notes: string;
  createdTime: string;
  completedTime: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export const PREP_STATUS_LABELS: Record<PrepTicketStatus, string> = {
  pendiente: 'Pendiente',
  preparando: 'En Preparación',
  listo: 'Listo',
  entregado: 'Entregado',
};

export function parsePrepTicketItems(itemsJson: string | undefined): PrepTicketItem[] {
  if (!itemsJson) return [];
  try {
    const parsed = JSON.parse(itemsJson);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (i): i is PrepTicketItem =>
        Boolean(i) && typeof i === 'object' && typeof i.name === 'string' && typeof i.qty === 'number',
    );
  } catch {
    return [];
  }
}

export type AuditActionType =
  | 'reapertura_cuenta'
  | 'descuento_pos'
  | 'eliminacion'
  | 'cierre_jornada'
  | 'reapertura_jornada'
  | 'ajuste_inventario'
  | 'cotizacion_a_pos'
  | 'abono_credito'
  | 'cfdi_registro'
  | 'cambio_operador'
  | 'devolucion_parcial'
  | 'canje_lealtad'
  | 'checador_asistencia'
  | 'orden_compra'
  | 'cancelar_producto_comandado'
  | 'cancelar_venta_cerrada'
  | 'cambiar_precio'
  | 'eliminar_pago'
  | 'abrir_cajon_sin_venta';

export interface AuditLogRecord {
  id: string;
  ownerId: string;
  branchId: string;
  date: string;
  time: string;
  actorName: string;
  actorRole: OperatorRole;
  authorizedBy: string;
  authorizerRole?: OperatorRole | '';
  action: AuditActionType;
  detail: string;
  reason?: string;
  referenceFolio?: string;
  amount: number;
  createdAt?: Timestamp;
}

export const AUDIT_ACTION_LABELS: Record<AuditActionType, string> = {
  reapertura_cuenta: 'Reapertura de Cuenta',
  descuento_pos: 'Descuento Manual POS',
  eliminacion: 'Eliminación / Cancelación',
  cierre_jornada: 'Cierre de Jornada',
  reapertura_jornada: 'Reapertura de Jornada',
  ajuste_inventario: 'Movimiento de Inventario',
  cotizacion_a_pos: 'Cotización a Venta POS',
  abono_credito: 'Abono Cuenta por Cobrar',
  cfdi_registro: 'Solicitud / Registro CFDI',
  cambio_operador: 'Cambio de Operador',
  devolucion_parcial: 'Devolución / Reembolso',
  canje_lealtad: 'Canje de Puntos / Saldo',
  checador_asistencia: 'Registro de Asistencia',
  orden_compra: 'Orden de Compra Proveedor',
  cancelar_producto_comandado: 'Cancelación de Producto Comandado',
  cancelar_venta_cerrada: 'Cancelación de Venta Cerrada',
  cambiar_precio: 'Cambio Manual de Precio',
  eliminar_pago: 'Eliminación de Pago / Movimiento',
  abrir_cajon_sin_venta: 'Apertura de Cajón sin Venta',
};

export type SensitiveActionKey =
  | 'cancelar_producto_comandado'
  | 'cancelar_venta_cerrada'
  | 'reabrir_cuenta'
  | 'descuento_manual'
  | 'cambiar_precio'
  | 'eliminar_pago'
  | 'abrir_cajon_sin_venta';

export const SENSITIVE_ACTION_META: {
  id: SensitiveActionKey;
  label: string;
  description: string;
  minRole: 'encargado' | 'dueno';
}[] = [
  {
    id: 'cancelar_producto_comandado',
    label: 'Cancelar producto ya comandado',
    description: 'Quitar o reducir artículos guardados en una cuenta abierta.',
    minRole: 'encargado',
  },
  {
    id: 'cancelar_venta_cerrada',
    label: 'Cancelar venta cerrada',
    description: 'Anular o eliminar una venta ya cobrada en el turno.',
    minRole: 'encargado',
  },
  {
    id: 'reabrir_cuenta',
    label: 'Reabrir cuenta cerrada o jornada',
    description: 'Revertir el cierre de una cuenta o de la caja del día.',
    minRole: 'encargado',
  },
  {
    id: 'descuento_manual',
    label: 'Aplicar descuento manual en POS',
    description: 'Descuentos en porcentaje o monto directo sobre el carrito.',
    minRole: 'encargado',
  },
  {
    id: 'cambiar_precio',
    label: 'Cambiar precio manual en POS',
    description: 'Modificar el precio unitario de un artículo durante el cobro.',
    minRole: 'encargado',
  },
  {
    id: 'eliminar_pago',
    label: 'Eliminar pago o movimiento de caja',
    description: 'Borrar pagos parciales, entradas o salidas registradas.',
    minRole: 'encargado',
  },
  {
    id: 'abrir_cajon_sin_venta',
    label: 'Abrir cajón de dinero sin venta',
    description: 'Enviar pulso RJ11 al cajón fuera de un cobro en efectivo.',
    minRole: 'encargado',
  },
];

export type PrinterAreaRole = 'caja' | 'cocina_caliente' | 'cocina_fria' | 'barra';

export type PrinterTransport =
  | 'electron_usb'
  | 'lan_tcp'
  | 'bluetooth'
  | 'web_serial'
  | 'browser_fallback';

export interface ThermalPrinterConfig {
  id: string;
  name: string;
  area: PrinterAreaRole;
  transport: PrinterTransport;
  /** Windows printer name (electron_usb), IP address (lan_tcp), or BT device name/MAC */
  address: string;
  /** TCP port for LAN printers (default 9100) or baudRate for web_serial (default 9600) */
  port: number;
  width: TicketWidth;
  active: boolean;
  /** Product categories routed to this printer (empty = all items for Caja, none for area printers unless wildcard '*') */
  categories: string[];
  openCashDrawer: boolean;
  copies: number;
}

export const PRINTER_AREA_LABELS: Record<PrinterAreaRole, string> = {
  caja: 'Caja / Tickets',
  cocina_caliente: 'Cocina Caliente',
  cocina_fria: 'Cocina Fría',
  barra: 'Barra / Bebidas',
};

export const PRINTER_TRANSPORT_LABELS: Record<PrinterTransport, string> = {
  electron_usb: 'USB Windows (Silenciosa Electron)',
  lan_tcp: 'Red LAN por IP (TCP 9100)',
  bluetooth: 'Bluetooth (Android / Tablet)',
  web_serial: 'USB Serial Directo (Chrome/Edge)',
  browser_fallback: 'Impresión del Navegador (Fallback)',
};

// --- PROMOCIONES Y COMBOS ---
export type PromotionType = '2x1' | 'percent_discount' | 'fixed_combo' | 'happy_hour';

export interface PromotionRecord {
  id: string;
  ownerId: string;
  branchId: string;
  name: string;
  type: PromotionType;
  discountPercent: number;
  fixedAmount: number;
  minQty: number;
  categoryFilter: string;
  startHour: string; // '' or HH:MM
  endHour: string; // '' or HH:MM
  active: boolean;
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export const PROMOTION_TYPE_LABELS: Record<PromotionType, string> = {
  '2x1': '2×1 (Lleva 2 paga 1)',
  percent_discount: 'Descuento %',
  fixed_combo: 'Combo / Monto fijo',
  happy_hour: 'Happy Hour (por horario)',
};

// --- DEVOLUCIONES PARCIALES Y NOTAS DE CRÉDITO ---
export type RefundMethod = 'efectivo' | 'tarjeta' | 'transferencia' | 'saldo_favor';

export interface RefundItemSnapshot {
  productId?: string;
  name: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
}

export interface RefundRecord {
  id: string;
  ownerId: string;
  branchId: string;
  cutId: string;
  orderId: string;
  orderFolio: string;
  folio: string;
  date: string;
  time: string;
  customerId: string;
  customerName: string;
  refundMethod: RefundMethod;
  amount: number;
  itemsJson: string;
  restoredStock: boolean;
  reason: string;
  operatorName: string;
  createdAt?: Timestamp;
}

export const REFUND_METHOD_LABELS: Record<RefundMethod, string> = {
  efectivo: 'Reembolso en Efectivo',
  tarjeta: 'Reembolso a Tarjeta',
  transferencia: 'Reembolso por Transferencia',
  saldo_favor: 'Saldo a Favor del Cliente',
};

export function parseRefundItems(itemsJson: string | undefined): RefundItemSnapshot[] {
  if (!itemsJson) return [];
  try {
    const parsed = JSON.parse(itemsJson);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (i): i is RefundItemSnapshot =>
        Boolean(i) && typeof i === 'object' && typeof i.name === 'string' && typeof i.qty === 'number',
    );
  } catch {
    return [];
  }
}

// --- CHECADOR DE EMPLEADOS (ASISTENCIA) ---
export type AttendanceStatus = 'en_turno' | 'completado';

export interface AttendanceRecord {
  id: string;
  ownerId: string;
  branchId: string;
  employeeId: string;
  employeeName: string;
  date: string; // YYYY-MM-DD
  clockInTime: string; // HH:MM
  clockOutTime: string; // '' or HH:MM
  workedMinutes: number;
  status: AttendanceStatus;
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

// --- PROPINAS Y COMISIONES ---
export type TipCommissionType = 'propina' | 'comision';

export interface TipCommissionRecord {
  id: string;
  ownerId: string;
  branchId: string;
  cutId: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  employeeId: string;
  employeeName: string;
  type: TipCommissionType;
  amount: number;
  sourceFolio: string;
  notes: string;
  createdAt?: Timestamp;
}

// --- ÓRDENES DE COMPRA A PROVEEDORES ---
export type PurchaseOrderStatus = 'borrador' | 'enviada' | 'recibida' | 'cancelada';

export interface PurchaseOrderItemSnapshot {
  productId: string;
  name: string;
  unit: string;
  qty: number;
  unitCost: number;
  lineTotal: number;
}

export interface PurchaseOrderRecord {
  id: string;
  ownerId: string;
  branchId: string;
  folio: string;
  date: string; // YYYY-MM-DD
  supplierId: string;
  supplierName: string;
  supplierPhone: string;
  status: PurchaseOrderStatus;
  itemsJson: string;
  totalCost: number;
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export const PURCHASE_ORDER_STATUS_LABELS: Record<PurchaseOrderStatus, string> = {
  borrador: 'Borrador',
  enviada: 'Enviada al Proveedor',
  recibida: 'Recibida en Stock',
  cancelada: 'Cancelada',
};

export function parsePurchaseOrderItems(itemsJson: string | undefined): PurchaseOrderItemSnapshot[] {
  if (!itemsJson) return [];
  try {
    const parsed = JSON.parse(itemsJson);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (i): i is PurchaseOrderItemSnapshot =>
        Boolean(i) && typeof i === 'object' && typeof i.name === 'string' && typeof i.qty === 'number',
    );
  } catch {
    return [];
  }
}

export type CfdiStatus = 'pendiente' | 'timbrada' | 'cancelada';

export interface CfdiInvoiceRecord {
  id: string;
  ownerId: string;
  branchId: string;
  folio: string;
  ticketFolio: string;
  date: string;
  rfcReceptor: string;
  razonSocial: string;
  regimenFiscal: string;
  codigoPostal: string;
  usoCfdi: string;
  formaPago: string;
  metodoPago: 'PUE' | 'PPD';
  subtotal: number;
  taxAmount: number;
  total: number;
  status: CfdiStatus;
  uuidFiscal: string;
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export const CFDI_STATUS_LABELS: Record<CfdiStatus, string> = {
  pendiente: 'Pendiente de Timbrar',
  timbrada: 'Timbrada (UUID)',
  cancelada: 'Cancelada',
};

export const SAT_REGIMENES_FISCALES = [
  { code: '601', label: '601 - General de Ley Personas Morales' },
  { code: '605', label: '605 - Sueldos y Salarios' },
  { code: '606', label: '606 - Arrendamiento' },
  { code: '612', label: '612 - Personas Físicas con Actividades Empresariales' },
  { code: '616', label: '616 - Sin obligaciones fiscales' },
  { code: '621', label: '621 - Incorporación Fiscal' },
  { code: '626', label: '626 - Régimen Simplificado de Confianza (RESICO)' },
] as const;

export const SAT_USOS_CFDI = [
  { code: 'G03', label: 'G03 - Gastos en general' },
  { code: 'G01', label: 'G01 - Adquisición de mercancías' },
  { code: 'S01', label: 'S01 - Sin efectos fiscales' },
  { code: 'CP01', label: 'CP01 - Pagos' },
  { code: 'I04', label: 'I04 - Equipo de cómputo y accesorios' },
  { code: 'I08', label: 'I08 - Otra maquinaria y equipo' },
] as const;

export const SAT_FORMAS_PAGO = [
  { code: '01', label: '01 - Efectivo' },
  { code: '03', label: '03 - Transferencia electrónica de fondos' },
  { code: '04', label: '04 - Tarjeta de crédito' },
  { code: '28', label: '28 - Tarjeta de débito' },
  { code: '99', label: '99 - Por definir' },
] as const;

export const SAT_REGIMEN_CATALOG = SAT_REGIMENES_FISCALES;
export const SAT_USO_CFDI_CATALOG = SAT_USOS_CFDI;
export const SAT_FORMA_PAGO_CATALOG = SAT_FORMAS_PAGO;

export const OPERATOR_ROLE_LABELS: Record<OperatorRole, string> = {
  dueno: 'Dueño',
  encargado: 'Encargado',
  cajero: 'Cajero',
};

export function parseQuoteItems(itemsJson: string | undefined): QuoteItemSnapshot[] {
  if (!itemsJson) return [];
  try {
    const parsed = JSON.parse(itemsJson);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is QuoteItemSnapshot =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof item.name === 'string' &&
          typeof item.qty === 'number' &&
          typeof item.unitPrice === 'number',
      )
      .map((item, idx) => ({
        id: typeof item.id === 'string' && item.id ? item.id : `qi_${idx + 1}`,
        ...(typeof item.productId === 'string' && item.productId ? { productId: item.productId } : {}),
        name: item.name.trim(),
        ...(typeof item.description === 'string' && item.description.trim()
          ? { description: item.description.trim() }
          : {}),
        qty: Math.max(0.01, Math.round(item.qty * 100) / 100),
        unitPrice: Math.max(0, Math.round(item.unitPrice * 100) / 100),
        lineTotal: Math.max(
          0,
          Math.round((typeof item.lineTotal === 'number' ? item.lineTotal : item.qty * item.unitPrice) * 100) /
            100,
        ),
      }));
  } catch {
    return [];
  }
}

export const PRODUCT_COLOR_SWATCHES = [
  '#A855F7',
  '#10B981',
  '#F59E0B',
  '#3B82F6',
  '#EC4899',
  '#14B8A6',
  '#EF4444',
  '#8B5CF6',
  '#84CC16',
  '#64748B',
] as const;

export const EMPLOYEE_ROLE_PRESETS = [
  'Dueño',
  'Encargado',
  'Cajero',
  'Barista',
  'Mesero',
  'Técnico / Operador',
] as const;

export function parseModifierOptions(optionsJson: string | undefined): ModifierOption[] {
  if (!optionsJson) return [];
  try {
    const parsed = JSON.parse(optionsJson);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ModifierOption =>
          item &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          typeof item.priceDelta === 'number' &&
          Number.isFinite(item.priceDelta),
      )
      .map((item) => ({
        id: item.id,
        name: item.name.trim(),
        priceDelta: Math.max(0, Math.round(item.priceDelta * 100) / 100),
      }))
      .filter((item) => item.name.length > 0);
  } catch {
    return [];
  }
}

export function parsePosOrderMetadata(posItemsJson: string | undefined): PosOrderMetadata | null {
  if (!posItemsJson) return null;
  try {
    const parsed = JSON.parse(posItemsJson) as Partial<PosOrderMetadata>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.items)) return null;
    return {
      items: parsed.items,
      subtotal: typeof parsed.subtotal === 'number' ? parsed.subtotal : 0,
      discountType:
        parsed.discountType === 'percent' || parsed.discountType === 'amount'
          ? parsed.discountType
          : 'none',
      discountValue: typeof parsed.discountValue === 'number' ? parsed.discountValue : 0,
      discountAmount: typeof parsed.discountAmount === 'number' ? parsed.discountAmount : 0,
      taxAmount: typeof parsed.taxAmount === 'number' ? parsed.taxAmount : undefined,
      taxRate: typeof parsed.taxRate === 'number' ? parsed.taxRate : undefined,
      taxIncluded: typeof parsed.taxIncluded === 'boolean' ? parsed.taxIncluded : undefined,
      total: typeof parsed.total === 'number' ? parsed.total : 0,
      paymentBreakdown: Array.isArray(parsed.paymentBreakdown) ? parsed.paymentBreakdown : [],
      cashTendered: typeof parsed.cashTendered === 'number' ? parsed.cashTendered : 0,
      changeDue: typeof parsed.changeDue === 'number' ? parsed.changeDue : 0,
      accountName: typeof parsed.accountName === 'string' ? parsed.accountName : undefined,
      customerName: typeof parsed.customerName === 'string' ? parsed.customerName : undefined,
      reopened: typeof parsed.reopened === 'boolean' ? parsed.reopened : undefined,
    };
  } catch {
    return null;
  }
}

export function parsePosAccountItems(itemsJson: string | undefined): PosOrderItemSnapshot[] {
  if (!itemsJson) return [];
  try {
    const parsed = JSON.parse(itemsJson);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (i): i is PosOrderItemSnapshot =>
        i && typeof i === 'object' && typeof i.name === 'string' && typeof i.qty === 'number',
    );
  } catch {
    return [];
  }
}

export function parsePosAccountPayments(paymentsJson: string | undefined): PosAccountPaymentEntry[] {
  if (!paymentsJson) return [];
  try {
    const parsed = JSON.parse(paymentsJson);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is PosAccountPaymentEntry =>
        p && typeof p === 'object' && typeof p.method === 'string' && typeof p.amount === 'number',
    );
  } catch {
    return [];
  }
}

export interface ExpenseRecord {
  id: string;
  ownerId: string;
  cutId: string;
  folio: string;
  shift: ShiftId;
  managerName: string;
  time: string; // HH:MM
  concept: string;
  category: string;
  amount: number;
  receiptType: ReceiptType;
  receiptNote: string;
  receiptFileName: string;
  receiptMimeType: string;
  hasAttachment: boolean;
  createdAt?: Timestamp;
}

export interface ExpenseReceiptDoc {
  ownerId: string;
  cutId: string;
  expenseId: string;
  fileName: string;
  mimeType: string;
  dataUrl: string;
  createdAt?: Timestamp;
}

export interface CashMovementRecord {
  id: string;
  ownerId: string;
  cutId: string;
  shift: ShiftId;
  type: CashMovementType;
  time: string; // HH:MM
  concept: string;
  amount: number;
  createdAt?: Timestamp;
}

export interface ShiftSummary {
  shift: ShiftId;
  managerName: string;
  openingFund: number;
  cashSales: number;
  cardSales: number;
  transferSales: number;
  couponSales: number;
  otherSales: number;
  nonCashSales: number;
  totalSales: number;
  orderCount: number;
  cashEntries: number;
  expenses: number;
  expenseCount: number;
  withdrawals: number;
  deposits: number;
  totalOutflows: number;
  expectedCash: number;
  actualCash: number;
  counted: boolean;
  difference: number; // actualCash - expectedCash (+ sobrante, - faltante, 0 OK)
}

export interface DaySummary {
  shift1: ShiftSummary;
  shift2: ShiftSummary;
  totalCashSales: number;
  totalCardSales: number;
  totalTransferSales: number;
  totalCouponSales: number;
  totalOtherSales: number;
  totalNonCashSales: number;
  totalSales: number;
  totalOrderCount: number;
  totalCashEntries: number;
  totalExpenses: number;
  totalExpenseCount: number;
  totalWithdrawals: number;
  totalDeposits: number;
  totalOutflows: number;
  totalExpectedCash: number;
  totalActualCash: number;
  totalDifference: number;
}

// Blueprint-synchronized validation limits (verbatim from firebase-blueprint.json)
export const LIMITS = {
  NAME_MAX: 80,
  ROLE_MAX: 50,
  ADDRESS_MAX: 160,
  DESCRIPTION_MAX: 140,
  PAYMENT_DETAIL_MAX: 80,
  CONCEPT_MAX: 140,
  CATEGORY_MAX: 40,
  RECEIPT_NOTE_MAX: 500,
  FILE_NAME_MAX: 120,
  MIME_MAX: 80,
  OBSERVATIONS_MAX: 1500,
  DATA_URL_MAX: 450000,
  MAX_AMOUNT: 1000000,
  MAX_FUND: 10000000,
  SKU_MAX: 40,
  BARCODE_MAX: 64,
  PRODUCT_NAME_MAX: 90,
  PRODUCT_CATEGORY_MAX: 50,
  PRODUCT_COLOR_MAX: 16,
  MODIFIER_GROUP_NAME_MAX: 60,
  MODIFIER_OPTIONS_JSON_MAX: 3000,
  POS_ITEMS_JSON_MAX: 6000,
  POS_ACCOUNT_ITEMS_JSON_MAX: 12000,
  POS_ACCOUNT_PAYMENTS_JSON_MAX: 4000,
  ACCOUNT_NAME_MAX: 60,
  ACCOUNT_NOTES_MAX: 300,
  PHONE_MAX: 32,
  CUSTOMER_REF_MAX: 80,
  CUSTOMER_NOTES_MAX: 300,
  QUOTE_ITEMS_JSON_MAX: 12000,
  QUOTE_NOTES_MAX: 600,
  QUOTE_EMAIL_MAX: 120,
  RECEIVABLE_PAYMENTS_JSON_MAX: 6000,
  PREP_ITEMS_JSON_MAX: 6000,
  AUDIT_DETAIL_MAX: 260,
  RFC_MAX: 16,
  UUID_FISCAL_MAX: 64,
  MAX_MODIFIER_GROUPS_PER_PRODUCT: 10,
  MAX_PRODUCT_PRICE: 100000,
  MAX_STOCK: 1000000,
} as const;

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  efectivo: 'Efectivo',
  tarjeta: 'Tarjeta',
  credito: 'Tarjeta',
  debito: 'Tarjeta',
  transferencia: 'Transferencia',
  cupon: 'Cupón',
  otro: 'Otros',
};

export const PRIMARY_PAYMENT_METHODS: ActivePaymentMethod[] = [
  'efectivo',
  'tarjeta',
  'transferencia',
  'cupon',
  'otro',
];

export function normalizePaymentMethod(method: PaymentMethod): ActivePaymentMethod {
  if (method === 'credito' || method === 'debito') return 'tarjeta';
  return method;
}

export function formatOrderPaymentLabel(order: Pick<OrderRecord, 'paymentMethod' | 'paymentDetail'>): string {
  const normalized = normalizePaymentMethod(order.paymentMethod);
  if (normalized === 'otro' && order.paymentDetail?.trim()) {
    return `Otros (${order.paymentDetail.trim()})`;
  }
  return PAYMENT_METHOD_LABELS[normalized];
}

export const EXPENSE_CATEGORIES = [
  'Insumo de Bar',
  'Insumos Café / Leche',
  'Refrescos',
  'Cervezas',
  'Panadería / Alimentos',
  'Hielo / Agua',
  'Desechables / Empaques',
  'Limpieza',
  'Proveedores',
  'Retiros por Administración',
  'Mantenimiento',
  'Otros Gastos',
] as const;

export const CASH_MOVEMENT_LABELS: Record<CashMovementType, string> = {
  entrada: 'Entrada / Reposición',
  retiro: 'Retiro Parcial',
  deposito: 'Depósito Bancario',
};

export type LiveEventCategory =
  | 'pos_sale'
  | 'cash_entry'
  | 'cash_exit'
  | 'open_account'
  | 'shift_cut'
  | 'quote_credit'
  | 'inventory'
  | 'kitchen_kds'
  | 'staff_loyalty';

export type LiveEventKind = 'entrada' | 'salida' | 'cuenta' | 'alerta';

export interface LiveEventCategoryMeta {
  id: LiveEventCategory;
  label: string;
  description: string;
}

export const LIVE_EVENT_CATEGORY_LIST: LiveEventCategoryMeta[] = [
  {
    id: 'pos_sale',
    label: 'Cobros en Punto de Venta (POS)',
    description: 'Avisa a otros dispositivos cada vez que se cobra una venta en el POS.',
  },
  {
    id: 'cash_entry',
    label: 'Entradas y comandas manuales',
    description: 'Avisa cuando se registra una comanda directa o una reposición de efectivo.',
  },
  {
    id: 'cash_exit',
    label: 'Gastos, compras y retiros de caja',
    description: 'Avisa cuando se registra una compra de caja, retiro parcial o depósito bancario.',
  },
  {
    id: 'open_account',
    label: 'Cuentas abiertas y reaperturas',
    description: 'Avisa al abrir, cobrar o reabrir una mesa, comanda u orden de servicio.',
  },
  {
    id: 'shift_cut',
    label: 'Jornadas y cortes de caja',
    description: 'Avisa al abrir una nueva jornada, validar/cerrar un corte o reabrirlo.',
  },
  {
    id: 'quote_credit',
    label: 'Cotizaciones, créditos y abonos',
    description: 'Avisa al crear cotizaciones, convertirlas a POS o registrar abonos de fiado/crédito.',
  },
  {
    id: 'inventory',
    label: 'Inventario, Kardex y órdenes de compra',
    description: 'Avisa por entradas/salidas de stock, mermas, compras recibidas o stock bajo.',
  },
  {
    id: 'kitchen_kds',
    label: 'Cocina / Barra / Preparación (KDS)',
    description: 'Avisa al enviar comandas a preparación o cambiar su estado (preparando/listo).',
  },
  {
    id: 'staff_loyalty',
    label: 'Devoluciones, lealtad y personal',
    description: 'Avisa por devoluciones, canjes de puntos, checador de asistencia y propinas.',
  },
];

export interface LiveEventRecord {
  id: string;
  ownerId: string;
  branchId: string;
  sourceDeviceId: string;
  sourceDeviceLabel: string;
  actorName: string;
  category: LiveEventCategory;
  kind: LiveEventKind;
  title: string;
  message: string;
  amount: number;
  time: string; // HH:MM
  createdAtMs: number;
  createdAt?: Timestamp;
}

// --- MAPA INTERACTIVO DE MESAS Y OPERACIÓN DE SALÓN (FASE 1) ---
export type FloorTableStatus = 'libre' | 'ocupada' | 'cuenta_pedida' | 'sucia';
export type FloorTableShape = 'square' | 'round' | 'rect';

export const DEFAULT_FLOOR_ZONES = ['Salón', 'Terraza', 'Barra'] as const;

export const FLOOR_TABLE_STATUS_LABELS: Record<FloorTableStatus, string> = {
  libre: 'Libre',
  ocupada: 'Ocupada',
  cuenta_pedida: 'Cuenta pedida',
  sucia: 'Por limpiar',
};

export interface FloorTableRecord {
  id: string;
  ownerId: string;
  branchId: string;
  name: string;
  zone: string;
  x: number; // 0..100 percentage coordinate
  y: number; // 0..100 percentage coordinate
  shape: FloorTableShape;
  capacity: number; // 1..30
  status: FloorTableStatus;
  waiterName: string;
  accountId: string;
  openedAt: string; // ISO string when occupied, or ''
  activeCourse: '' | ServiceCourse;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

// --- FASE 3: PAC SAT CFDI 4.0, TERMINALES BANCARIAS Y DELIVERY HUB ---
export type PacProvider = 'facturapi' | 'finkok';

export interface PacIntegrationConfig {
  provider: PacProvider;
  sandboxMode: boolean;
  apiKey: string;
  enableTicketSelfInvoiceQr: boolean;
  publicPortalBaseUrl: string;
  defaultProductKeySat: string;
  defaultUnitKeySat: string;
}

export type TerminalProvider = 'none' | 'mercado_pago_point' | 'clip';

export interface PaymentTerminalConfig {
  defaultProvider: TerminalProvider;
  sandboxMode: boolean;
  mercadoPagoEnabled: boolean;
  mercadoPagoAccessToken: string;
  mercadoPagoDeviceId: string;
  clipEnabled: boolean;
  clipApiKey: string;
  clipTerminalSerial: string;
}

export const TERMINAL_PROVIDER_LABELS: Record<TerminalProvider, string> = {
  none: 'Cobro manual (sin terminal vinculada)',
  mercado_pago_point: 'Mercado Pago Point',
  clip: 'Clip Terminal',
};

export type DeliveryPlatform = 'uber_eats' | 'rappi' | 'didi_food';
export type DeliveryOrderStatus = 'entrante' | 'aceptado' | 'preparando' | 'enviado' | 'cancelado';

export interface DeliveryOrderItemSnapshot {
  name: string;
  qty: number;
  unitPrice: number;
  notes?: string;
}

export interface DeliveryOrderRecord {
  id: string;
  ownerId: string;
  branchId: string;
  platform: DeliveryPlatform;
  externalFolio: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  itemsJson: string;
  subtotal: number;
  commissionPercent: number;
  commissionAmount: number;
  netAmount: number;
  status: DeliveryOrderStatus;
  linkedCutId: string;
  linkedOrderId: string;
  notes: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DeliveryPlatformSetting {
  enabled: boolean;
  commissionPercent: number;
  storeId: string;
  webhookSecret: string;
}

export interface DeliveryIntegrationConfig {
  sandboxMode: boolean;
  autoRegisterInCutOnAccept: boolean;
  platforms: Record<DeliveryPlatform, DeliveryPlatformSetting>;
}

export const DELIVERY_PLATFORM_META: Record<
  DeliveryPlatform,
  { id: DeliveryPlatform; label: string; shortLabel: string; accentColor: string; defaultCommission: number }
> = {
  uber_eats: {
    id: 'uber_eats',
    label: 'Uber Eats',
    shortLabel: 'Uber',
    accentColor: '#06C167',
    defaultCommission: 28,
  },
  rappi: {
    id: 'rappi',
    label: 'Rappi',
    shortLabel: 'Rappi',
    accentColor: '#FF441F',
    defaultCommission: 25,
  },
  didi_food: {
    id: 'didi_food',
    label: 'DiDi Food',
    shortLabel: 'DiDi',
    accentColor: '#FF7D00',
    defaultCommission: 22,
  },
};

export const DELIVERY_STATUS_LABELS: Record<DeliveryOrderStatus, string> = {
  entrante: 'Entrante',
  aceptado: 'Aceptado en POS',
  preparando: 'En preparación',
  enviado: 'Enviado / Entregado',
  cancelado: 'Cancelado',
};

export function parseDeliveryItems(itemsJson: string | undefined): DeliveryOrderItemSnapshot[] {
  if (!itemsJson) return [];
  try {
    const parsed = JSON.parse(itemsJson);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is DeliveryOrderItemSnapshot =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof item.name === 'string' &&
          typeof item.qty === 'number' &&
          typeof item.unitPrice === 'number',
      )
      .map((item) => ({
        name: item.name.trim(),
        qty: Math.max(1, Math.round(item.qty)),
        unitPrice: Math.max(0, Math.round(item.unitPrice * 100) / 100),
        ...(typeof item.notes === 'string' && item.notes.trim() ? { notes: item.notes.trim() } : {}),
      }));
  } catch {
    return [];
  }
}

export type SuggestionCategory = 'nueva_funcion' | 'mejora' | 'error' | 'diseno' | 'otro';
export type SuggestionStatus = 'recibida' | 'en_revision' | 'implementada' | 'descartada';

export interface AppSuggestionRecord {
  id: string;
  ownerId: string;
  senderName: string;
  senderEmail: string;
  branchName: string;
  category: SuggestionCategory;
  subject: string;
  message: string;
  appVersion: string;
  platformInfo: string;
  status: SuggestionStatus;
  adminNote: string;
  emailDispatched: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export const SUGGESTION_LIMITS = {
  SENDER_NAME_MAX: 80,
  SENDER_EMAIL_MAX: 120,
  BRANCH_NAME_MAX: 80,
  SUBJECT_MIN: 3,
  SUBJECT_MAX: 100,
  MESSAGE_MIN: 5,
  MESSAGE_MAX: 1500,
  APP_VERSION_MAX: 24,
  PLATFORM_INFO_MAX: 120,
  ADMIN_NOTE_MAX: 600,
} as const;

export const SUGGESTION_CATEGORY_META: Record<
  SuggestionCategory,
  { id: SuggestionCategory; label: string; shortLabel: string; hint: string }
> = {
  nueva_funcion: {
    id: 'nueva_funcion',
    label: 'Nueva función',
    shortLabel: 'Función',
    hint: 'Algo nuevo que te gustaría agregar al POS',
  },
  mejora: {
    id: 'mejora',
    label: 'Mejora',
    shortLabel: 'Mejora',
    hint: 'Hacer más rápido o claro algo que ya existe',
  },
  error: {
    id: 'error',
    label: 'Reportar error',
    shortLabel: 'Error',
    hint: 'Algo que falló, se trabó o no cuadra bien',
  },
  diseno: {
    id: 'diseno',
    label: 'Diseño / Interfaz',
    shortLabel: 'Diseño',
    hint: 'Botones, textos, pantallas o tickets',
  },
  otro: {
    id: 'otro',
    label: 'Otro comentario',
    shortLabel: 'Otro',
    hint: 'Dudas, comentarios generales o soporte',
  },
};

export const SUGGESTION_STATUS_META: Record<
  SuggestionStatus,
  { id: SuggestionStatus; label: string; tone: 'info' | 'warn' | 'ok' | 'muted' }
> = {
  recibida: { id: 'recibida', label: 'Recibida', tone: 'info' },
  en_revision: { id: 'en_revision', label: 'En revisión', tone: 'warn' },
  implementada: { id: 'implementada', label: 'Implementada', tone: 'ok' },
  descartada: { id: 'descartada', label: 'Archivada', tone: 'muted' },
};

