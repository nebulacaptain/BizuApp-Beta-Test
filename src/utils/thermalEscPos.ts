import type { CustomerReceiptData } from '../components/CustomerSaleTicket';
import { PAYMENT_METHOD_LABELS, type TicketWidth } from '../types/bizu';
import { formatCurrency } from './calculations';

// Standard ESC/POS command sequences
const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

const CMD_INIT = [ESC, 0x40];
const CMD_ALIGN_LEFT = [ESC, 0x61, 0x00];
const CMD_ALIGN_CENTER = [ESC, 0x61, 0x01];
const CMD_BOLD_ON = [ESC, 0x45, 0x01];
const CMD_BOLD_OFF = [ESC, 0x45, 0x00];
const CMD_DOUBLE_ON = [GS, 0x21, 0x11];
const CMD_NORMAL_SIZE = [GS, 0x21, 0x00];
const CMD_CUT_PARTIAL = [GS, 0x56, 0x42, 0x00];
// Standard RJ11 Cash Drawer Kick pulse (pin 2, 50ms on, 500ms off)
export const CMD_CASH_DRAWER_KICK = new Uint8Array([ESC, 0x70, 0x00, 0x19, 0xfa]);

interface SerialPortLike {
  open: (options: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  writable: WritableStream<Uint8Array> | null;
}

interface NavigatorWithSerial {
  serial?: {
    requestPort: () => Promise<SerialPortLike>;
    getPorts: () => Promise<SerialPortLike[]>;
  };
}

let activeSerialPort: SerialPortLike | null = null;
let connectedPrinterLabel = '';

export function isDirectEscPosSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as unknown as NavigatorWithSerial;
  const bridge = getElectronDesktopBridge();
  return Boolean(nav.serial) || Boolean(bridge?.silentPrint || bridge?.printSilent);
}

interface ElectronDesktopBridge {
  silentPrint?: (deviceName?: string) => Promise<boolean>;
  printSilent?: (options?: { deviceName?: string }) => Promise<{ ok: boolean; error?: string }>;
  openCashDrawer?: () => Promise<{ ok: boolean; error?: string }>;
}

function getElectronDesktopBridge(): ElectronDesktopBridge | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as { bizuDesktop?: ElectronDesktopBridge };
  return win.bizuDesktop ?? null;
}

export function getConnectedEscPosPrinterStatus(): {
  connected: boolean;
  label: string;
  webSerialAvailable: boolean;
  desktopSilentAvailable: boolean;
} {
  const nav =
    typeof navigator !== 'undefined' ? (navigator as unknown as NavigatorWithSerial) : undefined;
  const bridge = getElectronDesktopBridge();
  return {
    connected: Boolean(activeSerialPort),
    label: connectedPrinterLabel,
    webSerialAvailable: Boolean(nav?.serial),
    desktopSilentAvailable: Boolean(bridge?.silentPrint || bridge?.printSilent),
  };
}

/**
 * Prompts the operator to connect a USB-Serial or Bluetooth SPP thermal printer (9600/115200 baud).
 */
export async function connectEscPosSerialPrinter(baudRate = 9600): Promise<string> {
  const nav = navigator as unknown as NavigatorWithSerial;
  if (!nav.serial) {
    throw new Error(
      'Tu navegador no soporta conexión serial directa (usa Google Chrome, Edge o la app de escritorio).',
    );
  }
  const port = await nav.serial.requestPort();
  try {
    await port.open({ baudRate });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (!msg.toLowerCase().includes('already open')) {
      throw err;
    }
  }
  activeSerialPort = port;
  connectedPrinterLabel = `Impresora térmica ESC/POS (${baudRate} baud)`;
  return connectedPrinterLabel;
}

export async function disconnectEscPosSerialPrinter(): Promise<void> {
  if (!activeSerialPort) return;
  try {
    await activeSerialPort.close();
  } catch {
    // ignore close error
  } finally {
    activeSerialPort = null;
    connectedPrinterLabel = '';
  }
}

async function writeBytesToSerial(bytes: Uint8Array): Promise<void> {
  if (!activeSerialPort || !activeSerialPort.writable) {
    throw new Error('No hay impresora térmica ESC/POS conectada.');
  }
  const writer = activeSerialPort.writable.getWriter();
  try {
    await writer.write(bytes);
  } finally {
    writer.releaseLock();
  }
}

/** Strips accents/diacritics to keep CP437 / ASCII thermal receipts 100% crisp without mojibake. */
function toThermalAscii(text: string): Uint8Array {
  const normalized = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, ' ');
  const out = new Uint8Array(normalized.length);
  for (let i = 0; i < normalized.length; i++) {
    out[i] = normalized.charCodeAt(i) & 0x7f;
  }
  return out;
}

function padColumns(left: string, right: string, width: number): string {
  const maxLeft = Math.max(4, width - right.length - 1);
  const cleanLeft = left.length > maxLeft ? left.slice(0, maxLeft) : left;
  const spaces = Math.max(1, width - cleanLeft.length - right.length);
  return `${cleanLeft}${' '.repeat(spaces)}${right}`;
}

export function buildCustomerReceiptEscPosBytes(
  businessName: string,
  branchName: string,
  receipt: CustomerReceiptData,
  ticketWidth: TicketWidth = '80mm',
  openDrawer = false,
): Uint8Array {
  const cols = ticketWidth === '58mm' ? 32 : 42;
  const divider = '-'.repeat(cols);
  const chunks: number[] = [];

  const pushCmd = (arr: number[] | Uint8Array) => {
    for (let i = 0; i < arr.length; i++) chunks.push(arr[i]);
  };
  const pushLine = (text: string) => {
    pushCmd(toThermalAscii(text));
    chunks.push(LF);
  };

  pushCmd(CMD_INIT);
  if (openDrawer) {
    pushCmd(CMD_CASH_DRAWER_KICK);
  }

  const meta = receipt.metadata;

  pushCmd(CMD_ALIGN_CENTER);
  pushCmd(CMD_BOLD_ON);
  pushCmd(CMD_DOUBLE_ON);
  pushLine(businessName.toUpperCase().slice(0, cols));
  pushCmd(CMD_NORMAL_SIZE);
  pushCmd(CMD_BOLD_OFF);
  if (branchName) pushLine(branchName.slice(0, cols));
  pushLine(`TICKET ${receipt.folio}`);
  pushLine(`${receipt.date} ${receipt.time}`);
  if (meta.customerName) pushLine(`Cliente: ${meta.customerName}`);

  pushCmd(CMD_ALIGN_LEFT);
  pushLine(divider);
  for (const item of meta.items) {
    const qtyLabel = `${item.qty}x ${item.name}`;
    const totalLabel = formatCurrency(item.lineTotal);
    pushLine(padColumns(qtyLabel, totalLabel, cols));
  }
  pushLine(divider);

  if (meta.discountAmount > 0) {
    pushLine(padColumns('Descuento', `-${formatCurrency(meta.discountAmount)}`, cols));
  }
  if (meta.taxAmount && meta.taxAmount > 0) {
    pushLine(padColumns('Impuesto', formatCurrency(meta.taxAmount), cols));
  }

  pushCmd(CMD_BOLD_ON);
  pushLine(padColumns('TOTAL', formatCurrency(meta.total), cols));
  pushCmd(CMD_BOLD_OFF);

  for (const p of meta.paymentBreakdown) {
    const label = PAYMENT_METHOD_LABELS[p.method] ?? p.method;
    pushLine(padColumns(label, formatCurrency(p.amount), cols));
  }
  if (meta.cashTendered > 0) {
    pushLine(padColumns('Recibido', formatCurrency(meta.cashTendered), cols));
    pushLine(padColumns('Cambio', formatCurrency(meta.changeDue), cols));
  }

  pushLine(divider);
  pushCmd(CMD_ALIGN_CENTER);
  pushLine('Gracias por tu preferencia!');
  pushLine('');
  pushLine('');
  pushLine('');
  pushCmd(CMD_CUT_PARTIAL);

  return new Uint8Array(chunks);
}

/**
 * Triggers the RJ11 cash drawer kick pulse via connected ESC/POS serial printer or Electron bridge.
 */
export async function triggerCashDrawerOpen(): Promise<{ ok: boolean; method: string; message: string }> {
  if (activeSerialPort?.writable) {
    await writeBytesToSerial(CMD_CASH_DRAWER_KICK);
    return { ok: true, method: 'webserial', message: 'Pulso enviado al cajón de dinero.' };
  }
  const bridge = getElectronDesktopBridge();
  if (bridge?.openCashDrawer) {
    const res = await bridge.openCashDrawer();
    return {
      ok: res.ok,
      method: 'electron',
      message: res.ok ? 'Cajón de dinero abierto.' : res.error || 'No se pudo abrir el cajón.',
    };
  }
  return {
    ok: false,
    method: 'none',
    message: 'Conecta primero tu impresora térmica ESC/POS en Configuración → Tickets y Datos.',
  };
}

/**
 * Prints a receipt directly without OS dialog if WebSerial ESC/POS or Electron silent print is active.
 * Returns true if handled directly, false if caller should fall back to window.print().
 */
export async function printReceiptDirectOrSilent(
  businessName: string,
  branchName: string,
  receipt: CustomerReceiptData,
  ticketWidth: TicketWidth,
  options: { directEscPosEnabled: boolean; silentDesktopEnabled: boolean; openDrawer: boolean },
): Promise<boolean> {
  if (options.directEscPosEnabled && activeSerialPort?.writable) {
    const bytes = buildCustomerReceiptEscPosBytes(
      businessName,
      branchName,
      receipt,
      ticketWidth,
      options.openDrawer,
    );
    await writeBytesToSerial(bytes);
    return true;
  }

  const bridge = getElectronDesktopBridge();
  if (options.silentDesktopEnabled) {
    if (bridge?.silentPrint) {
      const ok = await bridge.silentPrint();
      if (ok) return true;
    } else if (bridge?.printSilent) {
      const res = await bridge.printSilent();
      if (res.ok) return true;
    }
  }

  return false;
}
