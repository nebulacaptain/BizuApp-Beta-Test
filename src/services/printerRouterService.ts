import type { CustomerReceiptData } from '../components/CustomerSaleTicket';
import {
  PRINTER_AREA_LABELS,
  type PosOrderItemSnapshot,
  type ThermalPrinterConfig,
  type TicketWidth,
} from '../types/bizu';
import type { AppPreferences } from '../utils/appPreferences';
import {
  CMD_CASH_DRAWER_KICK,
  buildCustomerReceiptEscPosBytes,
  triggerCashDrawerOpen,
} from '../utils/thermalEscPos';
import {
  dispatchEscPosViaBridge,
  loadProductionBridgeConfig,
  openCashDrawerViaBridge,
} from '../utils/productionBridge';

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

interface ElectronPrintBridge {
  isDesktop?: boolean;
  silentPrint?: (deviceName?: string) => Promise<boolean>;
  listPrinters?: () => Promise<{ name: string; displayName: string; isDefault: boolean }[]>;
  printEscPosTcp?: (params: {
    host: string;
    port: number;
    bytesBase64: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  printEscPosRaw?: (params: {
    deviceName: string;
    bytesBase64: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  openCashDrawer?: (params?: {
    host?: string;
    port?: number;
    deviceName?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

interface BluetoothCharacteristicLike {
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
  writeValue?: (value: BufferSource) => Promise<void>;
}

interface BluetoothDeviceLike {
  name?: string;
  gatt?: {
    connected?: boolean;
    connect: () => Promise<{
      getPrimaryServices: () => Promise<
        { getCharacteristics: () => Promise<(BluetoothCharacteristicLike & { properties?: { write?: boolean; writeWithoutResponse?: boolean } })[]> }[]
      >;
    }>;
  };
}

const bluetoothCharacteristicsCache = new Map<string, BluetoothCharacteristicLike>();

function getElectronBridge(): ElectronPrintBridge | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    posdataDesktop?: ElectronPrintBridge;
    bizuDesktop?: ElectronPrintBridge;
  };
  return win.posdataDesktop ?? win.bizuDesktop ?? null;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function toAscii(text: string): Uint8Array {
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

export function buildProductionSlipEscPosBytes(params: {
  areaLabel: string;
  printerName: string;
  businessName: string;
  folio: string;
  accountName: string;
  time: string;
  items: PosOrderItemSnapshot[];
  width: TicketWidth;
}): Uint8Array {
  const cols = params.width === '58mm' ? 32 : 42;
  const divider = '='.repeat(cols);
  const subDivider = '-'.repeat(cols);
  const chunks: number[] = [];

  const push = (arr: number[] | Uint8Array) => {
    for (let i = 0; i < arr.length; i++) chunks.push(arr[i]);
  };
  const line = (txt: string) => {
    push(toAscii(txt));
    chunks.push(LF);
  };

  push([ESC, 0x40]); // INIT
  push([ESC, 0x61, 0x01]); // CENTER
  push([ESC, 0x45, 0x01]); // BOLD ON
  push([GS, 0x21, 0x11]); // DOUBLE SIZE
  line(params.areaLabel.toUpperCase().slice(0, Math.floor(cols / 2)));
  push([GS, 0x21, 0x00]); // NORMAL SIZE
  line(`${params.businessName.toUpperCase().slice(0, cols)}`);
  push([ESC, 0x45, 0x00]); // BOLD OFF
  line(`FOLIO ${params.folio}  |  ${params.time}`);
  if (params.accountName) {
    push([ESC, 0x45, 0x01]);
    line(`CUENTA: ${params.accountName.slice(0, cols - 8)}`);
    push([ESC, 0x45, 0x00]);
  }
  push([ESC, 0x61, 0x00]); // LEFT
  line(divider);

  for (const item of params.items) {
    push([ESC, 0x45, 0x01]);
    line(`${item.qty}x ${item.name}`);
    push([ESC, 0x45, 0x00]);
    if (item.modifiers && item.modifiers.length > 0) {
      line(`   + ${item.modifiers.map((m) => m.optionName).join(', ')}`);
    }
    if (item.note) {
      line(`   NOTA: ${item.note}`);
    }
  }

  line(subDivider);
  line(`Estacion: ${params.printerName}`);
  line('');
  line('');
  line('');
  push([GS, 0x56, 0x42, 0x00]); // PARTIAL CUT
  return new Uint8Array(chunks);
}

export function buildTestSlipEscPosBytes(
  printer: ThermalPrinterConfig,
  businessName: string,
  branchName: string,
): Uint8Array {
  const cols = printer.width === '58mm' ? 32 : 42;
  const chunks: number[] = [];
  const push = (arr: number[] | Uint8Array) => {
    for (let i = 0; i < arr.length; i++) chunks.push(arr[i]);
  };
  const line = (txt: string) => {
    push(toAscii(txt));
    chunks.push(LF);
  };

  push([ESC, 0x40]);
  if (printer.openCashDrawer) {
    push(CMD_CASH_DRAWER_KICK);
  }
  push([ESC, 0x61, 0x01]);
  push([ESC, 0x45, 0x01]);
  line('PRUEBA DE IMPRESORA ESC/POS');
  push([ESC, 0x45, 0x00]);
  line(businessName.toUpperCase().slice(0, cols));
  line(branchName.slice(0, cols));
  line('-'.repeat(cols));
  push([ESC, 0x61, 0x00]);
  line(`Impresora: ${printer.name}`);
  line(`Area: ${PRINTER_AREA_LABELS[printer.area]}`);
  line(`Transporte: ${printer.transport}`);
  if (printer.address) line(`Destino: ${printer.address}`);
  line(`Ancho: ${printer.width}`);
  line('-'.repeat(cols));
  push([ESC, 0x61, 0x01]);
  line('Conexion verificada OK');
  line('');
  line('');
  line('');
  push([GS, 0x56, 0x42, 0x00]);
  return new Uint8Array(chunks);
}

export async function listSystemPrinters(): Promise<
  { name: string; displayName: string; isDefault: boolean }[]
> {
  const bridge = getElectronBridge();
  if (!bridge?.listPrinters) return [];
  try {
    return await bridge.listPrinters();
  } catch {
    return [];
  }
}

export async function pairBluetoothThermalPrinter(printerId: string): Promise<string> {
  const nav = navigator as unknown as {
    bluetooth?: {
      requestDevice: (opts: {
        acceptAllDevices?: boolean;
        optionalServices?: (string | number)[];
      }) => Promise<BluetoothDeviceLike>;
    };
  };
  if (!nav.bluetooth) {
    throw new Error(
      'Tu navegador no soporta Web Bluetooth. Usa Chrome en Android/Windows o configura Red LAN TCP 9100.',
    );
  }
  const device = await nav.bluetooth.requestDevice({
    acceptAllDevices: true,
    optionalServices: [
      '000018f0-0000-1000-8000-00805f9b34fb',
      'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
      '49535343-fe7d-4ae5-8fa9-9fafd205e455',
    ],
  });
  const server = await device.gatt?.connect();
  if (server) {
    const services = await server.getPrimaryServices();
    for (const svc of services) {
      const chars = await svc.getCharacteristics();
      const writable = chars.find(
        (c) => c.properties?.writeWithoutResponse || c.properties?.write,
      );
      if (writable) {
        bluetoothCharacteristicsCache.set(printerId, writable);
        break;
      }
    }
  }
  return device.name || 'Impresora Bluetooth';
}

async function writeToBluetoothPrinter(printerId: string, bytes: Uint8Array): Promise<boolean> {
  const char = bluetoothCharacteristicsCache.get(printerId);
  if (!char) return false;
  // BLE MTU chunking (100 bytes per packet for broad thermal printer compatibility)
  const chunkSize = 100;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.slice(i, i + chunkSize);
    if (char.writeValueWithoutResponse) {
      await char.writeValueWithoutResponse(slice);
    } else if (char.writeValue) {
      await char.writeValue(slice);
    }
  }
  return true;
}

export interface PrinterDispatchResult {
  printerId: string;
  printerName: string;
  area: string;
  ok: boolean;
  mode: 'hardware' | 'sandbox';
  message: string;
}

async function sendBytesToPrinter(
  printer: ThermalPrinterConfig,
  bytes: Uint8Array,
): Promise<PrinterDispatchResult> {
  const bridge = getElectronBridge();
  const b64 = bytesToBase64(bytes);

  if (printer.transport === 'lan_tcp') {
    if (bridge?.printEscPosTcp && printer.address.trim()) {
      const res = await bridge.printEscPosTcp({
        host: printer.address.trim(),
        port: printer.port || 9100,
        bytesBase64: b64,
      });
      return {
        printerId: printer.id,
        printerName: printer.name,
        area: PRINTER_AREA_LABELS[printer.area],
        ok: res.ok,
        mode: 'hardware',
        message: res.ok
          ? `Enviado por LAN TCP (${printer.address}:${printer.port || 9100})`
          : res.error || 'Error enviando a impresora LAN.',
      };
    }
    const httpBridge = loadProductionBridgeConfig();
    if (httpBridge.enabled && printer.address.trim()) {
      const res = await dispatchEscPosViaBridge({
        host: printer.address.trim(),
        port: printer.port || 9100,
        bytesBase64: b64,
      });
      return {
        printerId: printer.id,
        printerName: printer.name,
        area: PRINTER_AREA_LABELS[printer.area],
        ok: res.ok,
        mode: 'hardware',
        message: res.ok
          ? `Enviado por Puente HTTP → LAN TCP (${printer.address}:${printer.port || 9100})`
          : res.error || 'Error enviando por Puente HTTP a impresora LAN.',
      };
    }
    return {
      printerId: printer.id,
      printerName: printer.name,
      area: PRINTER_AREA_LABELS[printer.area],
      ok: true,
      mode: 'sandbox',
      message: `Simulación LAN lista (${printer.address || 'sin IP'}:${printer.port || 9100}) · Activa el Puente HTTP o Windows .exe para envío TCP directo.`,
    };
  }

  if (printer.transport === 'electron_usb') {
    if (bridge?.printEscPosRaw) {
      const res = await bridge.printEscPosRaw({
        deviceName: printer.address.trim(),
        bytesBase64: b64,
      });
      if (res.ok) {
        return {
          printerId: printer.id,
          printerName: printer.name,
          area: PRINTER_AREA_LABELS[printer.area],
          ok: true,
          mode: 'hardware',
          message: `Impresión silenciosa enviada a ${printer.address || 'impresora predeterminada'}.`,
        };
      }
    }
    if (bridge?.silentPrint) {
      const ok = await bridge.silentPrint(printer.address.trim() || undefined);
      return {
        printerId: printer.id,
        printerName: printer.name,
        area: PRINTER_AREA_LABELS[printer.area],
        ok,
        mode: 'hardware',
        message: ok
          ? `Impresión silenciosa Electron OK (${printer.address || 'predeterminada'}).`
          : 'No se pudo imprimir en modo silencioso.',
      };
    }
    return {
      printerId: printer.id,
      printerName: printer.name,
      area: PRINTER_AREA_LABELS[printer.area],
      ok: true,
      mode: 'sandbox',
      message: `Modo Web/Sandbox: trabajo ESC/POS preparado para ${printer.name} (${bytes.length} bytes).`,
    };
  }

  if (printer.transport === 'bluetooth') {
    const sent = await writeToBluetoothPrinter(printer.id, bytes);
    if (sent) {
      return {
        printerId: printer.id,
        printerName: printer.name,
        area: PRINTER_AREA_LABELS[printer.area],
        ok: true,
        mode: 'hardware',
        message: `Enviado por Bluetooth a ${printer.address || printer.name}.`,
      };
    }
    return {
      printerId: printer.id,
      printerName: printer.name,
      area: PRINTER_AREA_LABELS[printer.area],
      ok: true,
      mode: 'sandbox',
      message: `Simulación Bluetooth (${printer.address || 'sin emparejar'}) · Empareja en Configuración para envío real.`,
    };
  }

  return {
    printerId: printer.id,
    printerName: printer.name,
    area: PRINTER_AREA_LABELS[printer.area],
    ok: true,
    mode: 'sandbox',
    message: `Trabajo listo para ${printer.name} (${bytes.length} bytes ESC/POS).`,
  };
}

export async function testPrinterDispatch(
  printer: ThermalPrinterConfig,
  businessName: string,
  branchName: string,
): Promise<PrinterDispatchResult> {
  const bytes = buildTestSlipEscPosBytes(printer, businessName, branchName);
  return sendBytesToPrinter(printer, bytes);
}

/**
 * Sends the RJ11 cash drawer pulse to the active Caja printer (LAN TCP, Electron USB, or WebSerial).
 */
export async function kickCashDrawer(
  preferences: AppPreferences,
): Promise<{ ok: boolean; message: string }> {
  const drawerPrinter = preferences.printers.find(
    (p) => p.active && (p.openCashDrawer || p.area === 'caja'),
  );
  const bridge = getElectronBridge();

  if (drawerPrinter?.transport === 'lan_tcp' && drawerPrinter.address.trim() && bridge?.printEscPosTcp) {
    const res = await bridge.printEscPosTcp({
      host: drawerPrinter.address.trim(),
      port: drawerPrinter.port || 9100,
      bytesBase64: bytesToBase64(CMD_CASH_DRAWER_KICK),
    });
    return {
      ok: res.ok,
      message: res.ok
        ? `Pulso RJ11 enviado a ${drawerPrinter.name} (${drawerPrinter.address}).`
        : res.error || 'No se pudo enviar pulso RJ11 por LAN.',
    };
  }

  if (bridge?.openCashDrawer) {
    const res = await bridge.openCashDrawer({
      deviceName: drawerPrinter?.address?.trim() || undefined,
      host: drawerPrinter?.transport === 'lan_tcp' ? drawerPrinter.address.trim() : undefined,
      port: drawerPrinter?.port || 9100,
    });
    if (res.ok) {
      return { ok: true, message: 'Cajón de dinero abierto (pulso RJ11 Electron).' };
    }
  }

  const httpBridge = loadProductionBridgeConfig();
  if (httpBridge.enabled && drawerPrinter?.transport === 'lan_tcp' && drawerPrinter.address.trim()) {
    const res = await openCashDrawerViaBridge({
      host: drawerPrinter.address.trim(),
      port: drawerPrinter.port || 9100,
    });
    if (res.ok) {
      return {
        ok: true,
        message: `Cajón abierto vía Puente HTTP (${drawerPrinter.address}:${drawerPrinter.port || 9100}).`,
      };
    }
  }

  const serialRes = await triggerCashDrawerOpen();
  if (serialRes.ok) {
    return { ok: true, message: serialRes.message };
  }

  return {
    ok: true,
    message: 'Pulso RJ11 simulado (conecta impresora USB Electron, LAN IP o Serial para apertura física).',
  };
}

/**
 * Splits items automatically across active area printers (Cocina Caliente, Cocina Fría, Barra)
 * based on each printer's assigned product categories and dispatches silent ESC/POS slips.
 */
export async function routeOrderItemsToAreaPrinters(params: {
  preferences: AppPreferences;
  businessName: string;
  folio: string;
  accountName: string;
  time: string;
  items: PosOrderItemSnapshot[];
}): Promise<PrinterDispatchResult[]> {
  if (!params.preferences.autoRoutePrintsByCategory || params.items.length === 0) {
    return [];
  }
  const areaPrinters = params.preferences.printers.filter(
    (p) => p.active && p.area !== 'caja' && p.categories.length > 0,
  );
  if (areaPrinters.length === 0) return [];

  const results: PrinterDispatchResult[] = [];
  for (const printer of areaPrinters) {
    const normalizedCats = new Set(printer.categories.map((c) => c.trim().toLowerCase()));
    const allowAll = normalizedCats.has('*');
    const matchedItems = params.items.filter(
      (it) => allowAll || normalizedCats.has((it.category || '').trim().toLowerCase()),
    );
    if (matchedItems.length === 0) continue;

    const bytes = buildProductionSlipEscPosBytes({
      areaLabel: PRINTER_AREA_LABELS[printer.area],
      printerName: printer.name,
      businessName: params.businessName,
      folio: params.folio,
      accountName: params.accountName,
      time: params.time,
      items: matchedItems,
      width: printer.width,
    });

    for (let copy = 0; copy < Math.max(1, printer.copies || 1); copy++) {
      const res = await sendBytesToPrinter(printer, bytes);
      if (copy === 0) results.push(res);
    }
  }
  return results;
}

/**
 * Prints the customer receipt to the active Caja printer via ESC/POS when configured for silent LAN/BT/USB.
 */
export async function printCustomerTicketViaRouter(params: {
  preferences: AppPreferences;
  businessName: string;
  branchName: string;
  receipt: CustomerReceiptData;
  ticketWidth: TicketWidth;
  openDrawer: boolean;
}): Promise<boolean> {
  const cajaPrinter = params.preferences.printers.find(
    (p) => p.active && p.area === 'caja',
  );
  if (!cajaPrinter) return false;

  const bytes = buildCustomerReceiptEscPosBytes(
    params.businessName,
    params.branchName,
    params.receipt,
    cajaPrinter.width || params.ticketWidth,
    params.openDrawer && cajaPrinter.openCashDrawer,
  );

  if (cajaPrinter.transport === 'lan_tcp' && cajaPrinter.address.trim()) {
    const res = await sendBytesToPrinter(cajaPrinter, bytes);
    return res.mode === 'hardware' && res.ok;
  }
  if (cajaPrinter.transport === 'electron_usb' && cajaPrinter.address.trim()) {
    const res = await sendBytesToPrinter(cajaPrinter, bytes);
    return res.mode === 'hardware' && res.ok;
  }
  if (cajaPrinter.transport === 'bluetooth') {
    const res = await sendBytesToPrinter(cajaPrinter, bytes);
    return res.mode === 'hardware' && res.ok;
  }
  return false;
}
