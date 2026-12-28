import {
  LIMITS,
  PRODUCT_COLOR_SWATCHES,
  type ActivePaymentMethod,
  type CustomerRecord,
  type PosOrderItemSnapshot,
  type Product,
  type ShiftId,
  type SupplierRecord,
} from '../types/bizu';
import { roundMoney } from './calculations';

export type SoftRestaurantDatasetKind =
  | 'products'
  | 'sales'
  | 'expenses'
  | 'customers'
  | 'suppliers';

export interface ParsedSpreadsheetTable {
  fileName: string;
  sheetName: string;
  sheetNames?: string[];
  detectedReportDate?: string; // YYYY-MM-DD extracted from SoftRestaurant 9-12 report banner
  headers: string[];
  rows: string[][];
}

export interface SoftRestaurantColumnMapping {
  skuCol: number; // -1 if none
  nameCol: number; // required (>= 0)
  categoryCol: number; // -1 if none
  priceCol: number; // required (>= 0)
  activeCol: number; // -1 if none
  costCol?: number; // -1 if none
  stockCol?: number; // -1 if none
  minStockCol?: number; // -1 if none
  barcodeCol?: number; // -1 if none
}

export interface SoftRestaurantPreviewRow {
  rowIndex: number;
  sku: string;
  name: string;
  category: string;
  price: number;
  cost?: number;
  stock?: number;
  minStock?: number;
  trackStock?: boolean;
  barcode?: string;
  active: boolean;
  color: string;
  status: 'new' | 'update' | 'skip';
  reason?: string;
  matchedProduct?: Product;
}

export interface SoftRestaurantSalesMapping {
  dateCol: number; // required (>= 0)
  timeCol: number; // -1 if embedded in date or none
  folioCol: number; // -1 if none
  shiftCol: number; // -1 if none
  paymentCol: number; // -1 if none
  amountCol: number; // required (>= 0)
  descriptionCol: number; // -1 if none
  qtyCol: number; // -1 if none
  accountCol: number; // -1 if none
  statusCol: number; // -1 if none
}

export interface SoftRestaurantSalePreviewRow {
  rowIndex: number;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  folio: string;
  shift: ShiftId;
  paymentMethod: ActivePaymentMethod;
  paymentDetail: string;
  amount: number;
  description: string;
  accountName: string;
  items: PosOrderItemSnapshot[];
  sourceRowsCount: number;
  status: 'new' | 'skip';
  reason?: string;
}

export interface SoftRestaurantExpenseMapping {
  dateCol: number; // required (>= 0)
  timeCol: number; // -1 if none
  folioCol: number; // -1 if none
  shiftCol: number; // -1 if none
  conceptCol: number; // required (>= 0)
  categoryCol: number; // -1 if none
  managerCol: number; // -1 if none
  amountCol: number; // required (>= 0)
  noteCol: number; // -1 if none
}

export interface SoftRestaurantExpensePreviewRow {
  rowIndex: number;
  date: string;
  time: string;
  folio: string;
  shift: ShiftId;
  concept: string;
  category: string;
  managerName: string;
  amount: number;
  receiptNote: string;
  status: 'new' | 'skip';
  reason?: string;
}

export interface SoftRestaurantCustomerMapping {
  nameCol: number; // required (>= 0)
  phoneCol: number; // -1 if none
  referenceCol: number; // -1 if none
  notesCol: number; // -1 if none
  visitsCol: number; // -1 if none
  totalSpentCol: number; // -1 if none
}

export interface SoftRestaurantCustomerPreviewRow {
  rowIndex: number;
  name: string;
  phone: string;
  reference: string;
  notes: string;
  visitsCount: number;
  totalSpent: number;
  status: 'new' | 'update' | 'skip';
  reason?: string;
  matchedCustomer?: CustomerRecord;
}

export interface SoftRestaurantSupplierMapping {
  nameCol: number; // required (>= 0)
  contactCol: number; // -1 if none
  phoneCol: number; // -1 if none
  emailCol: number; // -1 if none
  categoryCol: number; // -1 if none
  rfcCol: number; // -1 if none
  notesCol: number; // -1 if none
}

export interface SoftRestaurantSupplierPreviewRow {
  rowIndex: number;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  category: string;
  rfc: string;
  notes: string;
  status: 'new' | 'update' | 'skip';
  reason?: string;
  matchedSupplier?: SupplierRecord;
}

function normalizeHeader(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function normalizeProductKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function findColumnMatch(
  normHeaders: string[],
  exactList: string[],
  partialList: string[],
  exclude: number[] = [],
): number {
  for (const exact of exactList) {
    const idx = normHeaders.findIndex((h, i) => !exclude.includes(i) && h === exact);
    if (idx !== -1) return idx;
  }
  for (const part of partialList) {
    const idx = normHeaders.findIndex((h, i) => !exclude.includes(i) && h.includes(part));
    if (idx !== -1) return idx;
  }
  return -1;
}

const KNOWN_HEADER_TOKENS = new Set([
  'clave', 'codigo', 'sku', 'idproducto', 'descripcion', 'producto', 'platillo', 'nombre',
  'grupo', 'categoria', 'familia', 'precio', 'precio 1', 'precio1', 'precioconimpuestos',
  'costo', 'costopromedio', 'existencia', 'stock', 'activo', 'estatus', 'estado',
  'fecha', 'cierre', 'apertura', 'fechacierre', 'hora', 'folio', 'foliocuenta', 'ticket',
  'cheque', 'orden', 'turno', 'caja', 'forma de pago', 'formadepago', 'total', 'importe',
  'venta neta', 'subtotal', 'cantidad', 'unidades vendidas', 'mesa', 'mesero', 'concepto',
  'cliente', 'proveedor', 'telefono', 'rfc', 'correo', 'email', 'contacto',
]);

function extractDateFromBannerRows(bannerRows: unknown[][]): string | undefined {
  for (const row of bannerRows) {
    for (const cell of row ?? []) {
      const text = String(cell ?? '').trim();
      if (!text) continue;
      // Look for dates inside text like "Del 01/03/2026 al 31/03/2026" or "Fecha: 2026-03-15"
      const matches = text.match(
        /(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}[-/\s][a-záéíóú]{3,12}[-/\s]\d{2,4})/gi,
      );
      if (matches && matches.length > 0) {
        // Prefer the last date in a range ("al DD/MM/YYYY") or the single date
        for (let i = matches.length - 1; i >= 0; i--) {
          const parsed = parseFlexibleDateAndTime(matches[i]);
          if (parsed.date) return parsed.date;
        }
      }
    }
  }
  return undefined;
}

function decodeTextBufferSafely(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  // Strip UTF-8 BOM if present
  const hasUtf8Bom = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    return decoder.decode(hasUtf8Bom ? bytes.subarray(3) : bytes);
  } catch {
    // Soft Restaurant 9-12 on Windows Mexico frequently exports CSV/TXT in Windows-1252 (Latin-1)
    try {
      return new TextDecoder('windows-1252').decode(bytes);
    } catch {
      return new TextDecoder('iso-8859-1').decode(bytes);
    }
  }
}

function parseDelimitedTextToMatrix(text: string): string[][] {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const sampleLines = lines.filter((l) => l.trim().length > 0).slice(0, 12);
  const candidates = [',', ';', '\t', '|'];
  let bestDelim = ',';
  let bestScore = -1;
  for (const d of candidates) {
    const counts = sampleLines.map((l) => l.split(d).length - 1);
    const nonZero = counts.filter((c) => c > 0);
    const score = nonZero.length * 100 + counts.reduce((a, b) => a + b, 0);
    if (score > bestScore && nonZero.length > 0) {
      bestScore = score;
      bestDelim = d;
    }
  }

  const matrix: string[][] = [];
  for (const rawLine of lines) {
    if (!rawLine.trim()) continue;
    const row: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < rawLine.length; i++) {
      const ch = rawLine[i];
      if (ch === '"') {
        if (inQuotes && rawLine[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === bestDelim && !inQuotes) {
        row.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    row.push(current.trim());
    if (row.some((c) => c.length > 0)) {
      matrix.push(row);
    }
  }
  return matrix;
}

function parseSoftRestaurantXmlText(text: string, fileName: string): ParsedSpreadsheetTable {
  const parser = new DOMParser();
  const xml = parser.parseFromString(text, 'application/xml');
  if (xml.querySelector('parsererror')) {
    throw new Error('El archivo XML de Soft Restaurant está dañado o no tiene formato válido.');
  }

  // Find the repeating element tag that represents data records (e.g. Table, Producto, Cheque, Movimiento, Row)
  const countsByParentAndTag = new Map<string, Element[]>();
  const allElements = Array.from(xml.getElementsByTagName('*'));
  for (const el of allElements) {
    const parent = el.parentElement;
    if (!parent) continue;
    // Candidate record elements have child elements or >= 2 attributes
    const hasFields = el.children.length >= 2 || el.attributes.length >= 2;
    if (!hasFields) continue;
    const key = `${parent.tagName}::${el.tagName}`;
    const list = countsByParentAndTag.get(key);
    if (list) list.push(el);
    else countsByParentAndTag.set(key, [el]);
  }

  let bestRecords: Element[] = [];
  let bestSheetName = 'XML';
  for (const [key, list] of countsByParentAndTag.entries()) {
    if (list.length > bestRecords.length) {
      bestRecords = list;
      bestSheetName = key.split('::')[1] || 'XML';
    }
  }

  if (bestRecords.length === 0) {
    throw new Error('No se encontraron registros tabulares dentro del archivo XML.');
  }

  const headerSet = new Set<string>();
  for (const rec of bestRecords.slice(0, 200)) {
    for (const attr of Array.from(rec.attributes)) {
      headerSet.add(attr.name);
    }
    for (const child of Array.from(rec.children)) {
      if (child.children.length === 0) {
        headerSet.add(child.tagName);
      }
    }
  }

  const headers = Array.from(headerSet);
  if (headers.length === 0) {
    throw new Error('No se detectaron columnas en el archivo XML.');
  }

  const rows: string[][] = bestRecords.map((rec) => {
    const map = new Map<string, string>();
    for (const attr of Array.from(rec.attributes)) {
      map.set(attr.name, attr.value.trim());
    }
    for (const child of Array.from(rec.children)) {
      if (child.children.length === 0) {
        map.set(child.tagName, (child.textContent ?? '').trim());
      }
    }
    return headers.map((h) => map.get(h) ?? '');
  });

  return {
    fileName,
    sheetName: bestSheetName,
    sheetNames: [bestSheetName],
    headers,
    rows,
  };
}

/**
 * Parses an uploaded Excel (.xlsx/.xls), CSV/TSV/TXT (UTF-8 or Windows-1252), or XML file
 * from SoftRestaurant 9, 10, 11, or 12 into headers + rows.
 * Supports picking a specific sheet by name for multi-sheet workbooks.
 */
export const MAX_SPREADSHEET_IMPORT_BYTES = 10 * 1024 * 1024;

export async function parseSoftRestaurantFile(
  file: File,
  requestedSheetName?: string,
): Promise<ParsedSpreadsheetTable> {
  if (file.size > MAX_SPREADSHEET_IMPORT_BYTES) {
    throw new Error('El archivo excede el límite seguro de 10 MB para importación.');
  }
  const lowerName = file.name.toLowerCase();
  const buffer = await file.arrayBuffer();

  // 1. Direct XML support (Soft Restaurant 12 "Exportar Movimientos" / Catálogos XML)
  if (lowerName.endsWith('.xml')) {
    const text = decodeTextBufferSafely(buffer);
    return parseSoftRestaurantXmlText(text, file.name);
  }

  let rawMatrix: unknown[][];
  let sheetName = 'Datos';
  let sheetNames: string[] = ['Datos'];

  // 2. CSV / TSV / TXT with proper Windows-1252 / UTF-8 BOM + delimiter auto-detection
  if (lowerName.endsWith('.csv') || lowerName.endsWith('.tsv') || lowerName.endsWith('.txt')) {
    const text = decodeTextBufferSafely(buffer);
    rawMatrix = parseDelimitedTextToMatrix(text);
  } else if (lowerName.endsWith('.xls')) {
    throw new Error(
      'El formato antiguo .xls ya no se admite por seguridad. Guarda el archivo como .xlsx, .csv o .xml desde Excel o Soft Restaurant e inténtalo de nuevo.',
    );
  } else {
    // 3. Excel (.xlsx) con parser seguro read-excel-file (sin macros ni código legacy de .xls)
    const { default: readXlsxFile } = await import('read-excel-file/browser');
    const parsedSheets = await readXlsxFile(file);
    sheetNames = parsedSheets.map((s) => s.sheet);
    const chosenSheet =
      (requestedSheetName ? parsedSheets.find((s) => s.sheet === requestedSheetName) : undefined) ??
      parsedSheets[0];
    if (!chosenSheet) {
      throw new Error('El archivo no contiene ninguna hoja con datos.');
    }
    sheetName = chosenSheet.sheet;
    rawMatrix = (chosenSheet.data ?? []).slice(0, 10000).map((row) =>
      row.map((cell) => {
        if (cell === null || cell === undefined) return '';
        if (cell instanceof Date) {
          const y = cell.getUTCFullYear();
          const m = String(cell.getUTCMonth() + 1).padStart(2, '0');
          const d = String(cell.getUTCDate()).padStart(2, '0');
          return `${y}-${m}-${d}`;
        }
        return typeof cell === 'number' || typeof cell === 'string' || typeof cell === 'boolean'
          ? String(cell)
          : '';
      }),
    );
  }

  // Find the real header row (SoftRestaurant 12 reports can have 4-12 banner/filter rows above the table)
  let headerRowIndex = 0;
  let bestScore = -1;
  const scanLimit = Math.min(rawMatrix.length, 25);
  for (let i = 0; i < scanLimit; i++) {
    const row = rawMatrix[i] ?? [];
    const nonEmptyCells = row
      .map((cell) => String(cell ?? '').trim())
      .filter((s) => s.length > 0);
    if (nonEmptyCells.length < 2) continue;

    let keywordHits = 0;
    for (const c of nonEmptyCells) {
      const n = normalizeHeader(c);
      if (KNOWN_HEADER_TOKENS.has(n)) {
        keywordHits += 1;
      } else {
        for (const tok of KNOWN_HEADER_TOKENS) {
          if (tok.length >= 4 && n.includes(tok)) {
            keywordHits += 0.5;
            break;
          }
        }
      }
    }
    const score = keywordHits * 10 + nonEmptyCells.length;
    if (score > bestScore) {
      bestScore = score;
      headerRowIndex = i;
    }
  }

  const detectedReportDate = extractDateFromBannerRows(rawMatrix.slice(0, headerRowIndex));

  const rawHeaders = rawMatrix[headerRowIndex] ?? [];
  const headers = rawHeaders.map((h, idx) => {
    const text = String(h ?? '').trim();
    return text || `Columna ${idx + 1}`;
  });

  if (headers.length === 0) {
    throw new Error('No se encontraron encabezados válidos en el archivo.');
  }

  const rows: string[][] = [];
  for (let r = headerRowIndex + 1; r < rawMatrix.length; r++) {
    const rawRow = rawMatrix[r] ?? [];
    const cells = headers.map((_, colIdx) => String(rawRow[colIdx] ?? '').trim());
    if (cells.some((c) => c.length > 0)) {
      rows.push(cells);
    }
  }

  if (rows.length === 0) {
    throw new Error('El archivo no contiene filas de datos debajo de los encabezados.');
  }

  return {
    fileName: file.name,
    sheetName,
    sheetNames,
    detectedReportDate,
    headers,
    rows,
  };
}

function parseNumericValue(raw: string, allowNegative = false): number | null {
  if (!raw) return null;
  let cleaned = raw
    .replace(/\b(?:mxn|usd|eur|m\.?n\.?|pesos?|c\/u)\b/gi, '')
    .replace(/[$€£\s]/g, '')
    .replace(/\.+$/, '');
  if (cleaned.startsWith('(') && cleaned.endsWith(')')) {
    cleaned = '-' + cleaned.slice(1, -1);
  }
  if (cleaned.includes(',') && cleaned.includes('.')) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (cleaned.includes(',')) {
    if (/,\d{1,2}$/.test(cleaned)) {
      cleaned = cleaned.replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  }
  const num = parseFloat(cleaned);
  if (!Number.isFinite(num)) return null;
  if (!allowNegative && num < 0) return null;
  return roundMoney(num);
}

function parsePriceValue(raw: string): number | null {
  const num = parseNumericValue(raw, false);
  if (num === null) return null;
  return Math.min(LIMITS.MAX_PRODUCT_PRICE, num);
}

function parseActiveValue(raw: string, headerLabel: string): boolean {
  const normVal = normalizeHeader(raw);
  if (!normVal) return true;
  const isInvertedHeader =
    normalizeHeader(headerLabel).includes('suspend') ||
    normalizeHeader(headerLabel).includes('baja') ||
    normalizeHeader(headerLabel).includes('inactiv');

  const truthy = ['1', 'si', 's', 'yes', 'y', 'true', 'activo', 'activa', 'vigente', 'disponible', 'a'];
  const falsy = ['0', 'no', 'n', 'false', 'inactivo', 'inactiva', 'baja', 'suspendido', 'cancelado', 'i'];

  if (truthy.includes(normVal)) return !isInvertedHeader;
  if (falsy.includes(normVal)) return isInvertedHeader;
  return true;
}

function colorForCategory(category: string): string {
  let hash = 0;
  for (let i = 0; i < category.length; i++) {
    hash = (hash * 31 + category.charCodeAt(i)) >>> 0;
  }
  return PRODUCT_COLOR_SWATCHES[hash % PRODUCT_COLOR_SWATCHES.length];
}

const SPANISH_MONTHS: Record<string, number> = {
  ene: 1, enero: 1, jan: 1,
  feb: 2, febrero: 2,
  mar: 3, marzo: 3,
  abr: 4, abril: 4, apr: 4,
  may: 5, mayo: 5,
  jun: 6, junio: 6,
  jul: 7, julio: 7,
  ago: 8, agosto: 8, aug: 8,
  sep: 9, sept: 9, septiembre: 9,
  oct: 10, octubre: 10,
  nov: 11, noviembre: 11,
  dic: 12, diciembre: 12, dec: 12,
};

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

function buildValidIsoDate(year: number, month: number, day: number): string | null {
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function parseFlexibleTime(raw: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  // Match 12-hour or 24-hour time e.g. 14:35, 2:35 PM, 08:15:22 a.m.
  const match = /(\d{1,2}):(\d{2})(?::\d{2})?\s*(a\.?\s*m\.?|p\.?\s*m\.?)?/i.exec(trimmed);
  if (match) {
    let h = parseInt(match[1], 10);
    const m = parseInt(match[2], 10);
    const meridiem = (match[3] ?? '').replace(/[\s.]/g, '').toLowerCase();
    if (meridiem === 'pm' && h < 12) h += 12;
    if (meridiem === 'am' && h === 12) h = 0;
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${pad2(h)}:${pad2(m)}`;
    }
  }
  // Excel fractional day (0.0 .. < 1.0)
  const numeric = Number(trimmed);
  if (Number.isFinite(numeric) && numeric >= 0 && numeric < 1) {
    const totalMinutes = Math.round(numeric * 24 * 60) % (24 * 60);
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    return `${pad2(h)}:${pad2(m)}`;
  }
  return null;
}

/**
 * Parses SoftRestaurant dates in DD/MM/YYYY, YYYY-MM-DD, DD-MMM-YYYY, ISO timestamps, or Excel serial numbers.
 * Also extracts embedded HH:MM if present.
 */
export function parseFlexibleDateAndTime(raw: string): { date: string | null; embeddedTime: string | null } {
  const trimmed = raw.trim();
  if (!trimmed) return { date: null, embeddedTime: null };

  const embeddedTime = parseFlexibleTime(trimmed);

  // 1. ISO YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(trimmed);
  if (isoMatch) {
    const date = buildValidIsoDate(
      parseInt(isoMatch[1], 10),
      parseInt(isoMatch[2], 10),
      parseInt(isoMatch[3], 10),
    );
    return { date, embeddedTime };
  }

  // 2. DD/MM/YYYY or DD-MM-YYYY (Mexican SoftRestaurant standard) or MM/DD/YYYY fallback if first > 12 vs second > 12
  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/.exec(trimmed);
  if (dmyMatch) {
    const a = parseInt(dmyMatch[1], 10);
    const b = parseInt(dmyMatch[2], 10);
    let y = parseInt(dmyMatch[3], 10);
    if (y < 100) y += y >= 70 ? 1900 : 2000;
    // Prefer DD/MM/YYYY (Mexico), fall back to MM/DD/YYYY only if b > 12 and a <= 12
    const date =
      b > 12 && a <= 12
        ? buildValidIsoDate(y, a, b)
        : buildValidIsoDate(y, b, a);
    return { date, embeddedTime };
  }

  // 3. DD/MMM/YYYY or DD-MMM-YYYY (e.g. 15/Mar/2026)
  const monMatch = /^(\d{1,2})[-/\s]([a-záéíóú]{3,12})[-/\s](\d{2,4})/i.exec(trimmed);
  if (monMatch) {
    const d = parseInt(monMatch[1], 10);
    const monKey = normalizeHeader(monMatch[2]);
    const m = SPANISH_MONTHS[monKey];
    let y = parseInt(monMatch[3], 10);
    if (y < 100) y += y >= 70 ? 1900 : 2000;
    if (m) {
      return { date: buildValidIsoDate(y, m, d), embeddedTime };
    }
  }

  // 4. Excel serial number (e.g., 45731 or 45731.625)
  const serial = Number(trimmed);
  if (Number.isFinite(serial) && serial >= 30000 && serial <= 80000) {
    // Excel epoch starts 1899-12-30 UTC
    const wholeDays = Math.floor(serial);
    const frac = serial - wholeDays;
    const ms = Date.UTC(1899, 11, 30) + wholeDays * 86400 * 1000;
    const dt = new Date(ms);
    const date = buildValidIsoDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
    let serialTime = embeddedTime;
    if (!serialTime && frac > 0) {
      const totalMins = Math.round(frac * 24 * 60) % (24 * 60);
      serialTime = `${pad2(Math.floor(totalMins / 60))}:${pad2(totalMins % 60)}`;
    }
    return { date, embeddedTime: serialTime };
  }

  return { date: null, embeddedTime };
}

function isSummaryOrTotalRow(cells: string[]): boolean {
  const joined = cells
    .slice(0, 4)
    .map((c) => normalizeHeader(c))
    .join(' ');
  return (
    /^(total|totales|subtotal|gran total|resumen|suma|total general)\b/.test(joined) ||
    joined === 'total' ||
    joined === 'totales'
  );
}

function mapSoftRestaurantPaymentMethod(raw: string): {
  paymentMethod: ActivePaymentMethod;
  paymentDetail: string;
} {
  const clean = raw.trim();
  const norm = normalizeHeader(clean);
  if (!norm || norm.includes('efect') || norm.includes('cash') || norm === 'ef' || norm === 'contado') {
    return { paymentMethod: 'efectivo', paymentDetail: '' };
  }
  if (
    norm.includes('credit') ||
    norm === 'tc' ||
    norm.includes('visa') ||
    norm.includes('master') ||
    norm.includes('amex') ||
    norm.includes('debit') ||
    norm === 'td' ||
    norm.includes('tarj') ||
    norm.includes('card') ||
    norm.includes('clip') ||
    norm.includes('point') ||
    norm.includes('mercado pago') ||
    norm.includes('mercadopago') ||
    norm.includes('terminal') ||
    norm.includes('bbva') ||
    norm.includes('santander') ||
    norm.includes('banorte') ||
    norm.includes('banco') ||
    norm.includes('pos')
  ) {
    return { paymentMethod: 'tarjeta', paymentDetail: '' };
  }
  if (
    norm.includes('transfer') ||
    norm.includes('spei') ||
    norm.includes('codi') ||
    norm.includes('depos') ||
    norm.includes('clabe')
  ) {
    return { paymentMethod: 'transferencia', paymentDetail: '' };
  }
  if (
    norm.includes('cupon') ||
    norm.includes('vale') ||
    norm.includes('edenred') ||
    norm.includes('sodexo') ||
    norm.includes('cortesia')
  ) {
    return { paymentMethod: 'cupon', paymentDetail: '' };
  }
  return {
    paymentMethod: 'otro',
    paymentDetail: clean.slice(0, LIMITS.PAYMENT_DETAIL_MAX),
  };
}

function mapSoftRestaurantShift(raw: string, fallbackTime: string): ShiftId {
  const norm = normalizeHeader(raw);
  if (norm) {
    if (
      norm === '2' ||
      norm.includes('turno 2') ||
      norm.includes('vespert') ||
      norm.includes('tarde') ||
      norm.includes('noche') ||
      norm.includes('nocturn') ||
      norm === 't2'
    ) {
      return '2';
    }
    if (
      norm === '1' ||
      norm.includes('turno 1') ||
      norm.includes('matut') ||
      norm.includes('manana') ||
      norm.includes('dia') ||
      norm === 't1'
    ) {
      return '1';
    }
  }
  const hour = parseInt(fallbackTime.slice(0, 2), 10);
  return Number.isFinite(hour) && hour >= 15 ? '2' : '1';
}

function isCancelledStatusValue(raw: string): boolean {
  const norm = normalizeHeader(raw);
  if (!norm) return false;
  return (
    norm.includes('cancel') ||
    norm.includes('anul') ||
    norm.includes('void') ||
    norm.includes('devuelt') ||
    norm === 'c'
  );
}

export function sanitizeFolioCode(raw: string, fallbackPrefix: string, fallbackIndex: number): string {
  const clean = raw
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  if (clean.length >= 1) return clean;
  return `${fallbackPrefix}-${String(fallbackIndex).padStart(4, '0')}`.slice(0, 32);
}

// ============================================================================
// 1. PRODUCTS (CATÁLOGO DE PRODUCTOS SOFT RESTAURANT)
// ============================================================================

/**
 * Auto-detects typical SoftRestaurant Spanish/English product column names.
 * When sampleRows is provided, verifies that the chosen selling price column
 * actually contains non-zero numeric prices and avoids cost/purchase columns.
 */
export function detectSoftRestaurantColumns(
  headers: string[],
  sampleRows?: string[][],
): SoftRestaurantColumnMapping {
  const norm = headers.map(normalizeHeader);

  const skuCol = findColumnMatch(
    norm,
    ['clave', 'codigo', 'sku', 'idproducto', 'id producto', 'clave producto', 'cve', 'id del producto', 'clave del producto'],
    ['clave', 'sku', 'idprod'],
  );

  const barcodeCol = findColumnMatch(
    norm,
    ['codigo de barras', 'codigo barras', 'codigobarras', 'barcode', 'ean', 'upc'],
    ['barras', 'barcode', 'ean', 'upc'],
    skuCol >= 0 ? [skuCol] : [],
  );

  const usedInitial = [skuCol, barcodeCol].filter((i) => i >= 0);

  const nameCol = findColumnMatch(
    norm,
    ['descripcion', 'producto', 'nombre', 'nombrecorto', 'nombre corto', 'articulo', 'platillo', 'item', 'nombre producto'],
    ['descrip', 'product', 'nombr', 'articul', 'platill', 'concept'],
    usedInitial,
  );

  const usedSoFar = [...usedInitial, nameCol].filter((i) => i >= 0);

  const categoryCol = findColumnMatch(
    norm,
    ['grupo', 'idgrupo', 'categoria', 'familia', 'subfamilia', 'departamento', 'linea', 'subgrupo', 'clasificacion'],
    ['grupo', 'categ', 'famil', 'depto', 'depart', 'linea', 'clasif'],
    usedSoFar,
  );

  const usedWithCat = [...usedSoFar, categoryCol].filter((i) => i >= 0);

  // Exclude purchase/cost columns from selling price matching so "Precio Compra" is never chosen as POS price
  const costLikeCols = norm
    .map((h, i) =>
      /\b(compra|costo|cost)\b/.test(h) || h.includes('costo') || h.includes('compra') ? i : -1,
    )
    .filter((i) => i >= 0);

  const priceExactPriority = [
    'precio con impuestos',
    'precioconimpuestos',
    'precio con iva',
    'precio venta',
    'precioventa',
    'precio publico',
    'preciopublico',
    'precio al publico',
    'precio 1',
    'precio1',
    'precio unitario',
    'precio',
    'precio sin impuestos',
    'preciosinimpuestos',
    'precio sin iva',
    'pv',
    'price',
    'importe',
  ];
  const pricePartialPriority = ['precio', 'price', 'tarifa', 'venta', 'pv'];

  const priceExclude = [...usedWithCat, ...costLikeCols];
  let priceCol = findColumnMatch(norm, priceExactPriority, pricePartialPriority, priceExclude);

  if (sampleRows && sampleRows.length > 0) {
    const countPositivePrices = (colIdx: number): number => {
      if (colIdx < 0) return 0;
      let count = 0;
      const limitRows = Math.min(sampleRows.length, 60);
      for (let r = 0; r < limitRows; r++) {
        const val = parsePriceValue(sampleRows[r]?.[colIdx] ?? '');
        if (val !== null && val > 0) count += 1;
      }
      return count;
    };

    if (priceCol < 0 || countPositivePrices(priceCol) === 0) {
      // Collect all candidate selling-price columns in priority order and pick the first with positive prices
      const candidates: number[] = [];
      for (const exact of priceExactPriority) {
        norm.forEach((h, i) => {
          if (!priceExclude.includes(i) && h === exact && !candidates.includes(i)) {
            candidates.push(i);
          }
        });
      }
      for (const part of pricePartialPriority) {
        norm.forEach((h, i) => {
          if (!priceExclude.includes(i) && h.includes(part) && !candidates.includes(i)) {
            candidates.push(i);
          }
        });
      }
      let bestCol = priceCol;
      let bestHits = priceCol >= 0 ? countPositivePrices(priceCol) : 0;
      for (const cand of candidates) {
        const hits = countPositivePrices(cand);
        if (hits > bestHits) {
          bestHits = hits;
          bestCol = cand;
        }
      }
      priceCol = bestCol;
    }
  }

  const usedWithPrice = [...usedWithCat, priceCol].filter((i) => i >= 0);

  const costCol = findColumnMatch(
    norm,
    ['costo', 'costopromedio', 'costo promedio', 'ultimocosto', 'ultimo costo', 'costo unitario', 'cost', 'precio compra', 'precio de compra'],
    ['costo', 'cost', 'compra'],
    usedWithPrice,
  );

  const usedWithCost = [...usedWithPrice, costCol].filter((i) => i >= 0);

  const stockCol = findColumnMatch(
    norm,
    ['existencia', 'existencias', 'existenciaactual', 'existencia actual', 'stock', 'inventario', 'cantidad', 'saldo'],
    ['existen', 'stock', 'invent'],
    usedWithCost,
  );

  const usedWithStock = [...usedWithCost, stockCol].filter((i) => i >= 0);

  const minStockCol = findColumnMatch(
    norm,
    ['stock minimo', 'stockminimo', 'existencia minima', 'minimo', 'min stock'],
    ['minimo', 'minima', 'min stock'],
    usedWithStock,
  );

  const usedWithMinStock = [...usedWithStock, minStockCol].filter((i) => i >= 0);

  const activeCol = findColumnMatch(
    norm,
    ['activo', 'estatus', 'estado', 'disponible', 'vigente', 'suspendido', 'baja', 'active'],
    ['activ', 'estat', 'dispon', 'vigen', 'suspen', 'baja'],
    usedWithMinStock,
  );

  return {
    skuCol,
    nameCol: nameCol !== -1 ? nameCol : Math.min(1, headers.length - 1),
    categoryCol,
    priceCol: priceCol !== -1 ? priceCol : Math.min(2, headers.length - 1),
    activeCol,
    costCol,
    stockCol,
    minStockCol,
    barcodeCol,
  };
}

/**
 * Builds a live deduplicated preview against existing catalog products.
 */
export function buildSoftRestaurantPreview(
  table: ParsedSpreadsheetTable,
  mapping: SoftRestaurantColumnMapping,
  existingProducts: Product[],
  updateExisting: boolean,
): SoftRestaurantPreviewRow[] {
  const existingBySku = new Map<string, Product>();
  const existingByName = new Map<string, Product>();

  for (const p of existingProducts) {
    if (p.sku.trim()) {
      existingBySku.set(normalizeProductKey(p.sku), p);
    }
    existingByName.set(normalizeProductKey(p.name), p);
  }

  const seenInFile = new Set<string>();
  const activeHeader = mapping.activeCol >= 0 ? (table.headers[mapping.activeCol] ?? '') : '';
  const costCol = mapping.costCol ?? -1;
  const stockCol = mapping.stockCol ?? -1;
  const minStockCol = mapping.minStockCol ?? -1;
  const barcodeCol = mapping.barcodeCol ?? -1;

  return table.rows.map((row, idx) => {
    const sku = (mapping.skuCol >= 0 ? row[mapping.skuCol] ?? '' : '').trim().slice(0, LIMITS.SKU_MAX);
    const name = (mapping.nameCol >= 0 ? row[mapping.nameCol] ?? '' : '').trim().slice(0, LIMITS.PRODUCT_NAME_MAX);
    const rawCat = (mapping.categoryCol >= 0 ? row[mapping.categoryCol] ?? '' : '').trim();
    const category = (rawCat || 'General').slice(0, LIMITS.PRODUCT_CATEGORY_MAX);
    const rawPrice = mapping.priceCol >= 0 ? row[mapping.priceCol] ?? '' : '';
    const parsedPrice = parsePriceValue(rawPrice);
    const rawCost = costCol >= 0 ? row[costCol] ?? '' : '';
    const parsedCost = costCol >= 0 ? parsePriceValue(rawCost) : null;
    const rawStock = stockCol >= 0 ? row[stockCol] ?? '' : '';
    const parsedStock = stockCol >= 0 ? parseNumericValue(rawStock, true) : null;
    const rawMinStock = minStockCol >= 0 ? row[minStockCol] ?? '' : '';
    const parsedMinStock = minStockCol >= 0 ? parseNumericValue(rawMinStock, false) : null;
    const barcode = (barcodeCol >= 0 ? row[barcodeCol] ?? '' : '').trim().slice(0, LIMITS.BARCODE_MAX);
    const rawActive = mapping.activeCol >= 0 ? row[mapping.activeCol] ?? '' : '';
    const active = mapping.activeCol >= 0 ? parseActiveValue(rawActive, activeHeader) : true;
    const color = colorForCategory(category);

    if (isSummaryOrTotalRow(row)) {
      return {
        rowIndex: idx + 1,
        sku,
        name: name || '(Fila resumen)',
        category,
        price: 0,
        active,
        color,
        status: 'skip',
        reason: 'Fila de totales del reporte',
      };
    }

    if (!name) {
      return {
        rowIndex: idx + 1,
        sku,
        name: '(Sin nombre)',
        category,
        price: 0,
        active,
        color,
        status: 'skip',
        reason: 'Nombre vacío',
      };
    }

    if (parsedPrice === null) {
      return {
        rowIndex: idx + 1,
        sku,
        name,
        category,
        price: 0,
        active,
        color,
        status: 'skip',
        reason: `Precio inválido ("${rawPrice}")`,
      };
    }

    const dedupKey = sku ? `sku:${normalizeProductKey(sku)}` : `name:${normalizeProductKey(name)}`;
    if (seenInFile.has(dedupKey)) {
      return {
        rowIndex: idx + 1,
        sku,
        name,
        category,
        price: parsedPrice,
        active,
        color,
        status: 'skip',
        reason: 'Duplicado en el archivo',
      };
    }
    seenInFile.add(dedupKey);

    const extraFields = {
      ...(parsedCost !== null ? { cost: parsedCost } : {}),
      ...(parsedStock !== null
        ? {
            stock: Math.max(-100000, Math.min(LIMITS.MAX_STOCK, parsedStock)),
            trackStock: true,
          }
        : {}),
      ...(parsedMinStock !== null
        ? { minStock: Math.max(0, Math.min(LIMITS.MAX_STOCK, parsedMinStock)) }
        : {}),
      ...(barcode ? { barcode } : {}),
    };

    const matched =
      (sku ? existingBySku.get(normalizeProductKey(sku)) : undefined) ??
      existingByName.get(normalizeProductKey(name));

    if (matched) {
      if (!updateExisting) {
        return {
          rowIndex: idx + 1,
          sku,
          name,
          category,
          price: parsedPrice,
          ...extraFields,
          active,
          color: matched.color || color,
          status: 'skip',
          reason: 'Ya existe en catálogo',
          matchedProduct: matched,
        };
      }
      return {
        rowIndex: idx + 1,
        sku: sku || matched.sku,
        name,
        category,
        price: parsedPrice,
        ...extraFields,
        active,
        color: matched.color || color,
        status: 'update',
        matchedProduct: matched,
      };
    }

    return {
      rowIndex: idx + 1,
      sku,
      name,
      category,
      price: parsedPrice,
      ...extraFields,
      active,
      color,
      status: 'new',
    };
  });
}

// ============================================================================
// 2. HISTORICAL SALES (VENTAS ANTERIORES / TICKETS / DETALLE DE VENTAS)
// ============================================================================

export function detectSoftRestaurantSalesColumns(headers: string[]): SoftRestaurantSalesMapping {
  const norm = headers.map(normalizeHeader);

  const dateCol = findColumnMatch(
    norm,
    [
      'fecha',
      'fecha venta',
      'fec venta',
      'fechacierre',
      'fecha cierre',
      'cierre',
      'fechaapertura',
      'fecha apertura',
      'apertura',
      'fecha movimiento',
      'fecha ticket',
      'dia',
      'date',
    ],
    ['fecha', 'fec ', 'cierre', 'date'],
  );

  const used1 = dateCol >= 0 ? [dateCol] : [];

  const timeCol = findColumnMatch(
    norm,
    ['hora', 'horacierre', 'hora cierre', 'hora venta', 'horaapertura', 'hora apertura', 'time'],
    ['hora', 'time'],
    used1,
  );

  const used2 = [...used1, timeCol].filter((i) => i >= 0);

  const folioCol = findColumnMatch(
    norm,
    [
      'folio',
      'foliocuenta',
      'folio cuenta',
      'cheque',
      'numcheque',
      'no cheque',
      'ticket',
      'no ticket',
      'num ticket',
      'numero ticket',
      'orden',
      'comanda',
      'factura',
      'referencia',
    ],
    ['folio', 'cheque', 'ticket', 'comanda', 'orden', 'nota', 'ref'],
    used2,
  );

  const used3 = [...used2, folioCol].filter((i) => i >= 0);

  const amountCol = findColumnMatch(
    norm,
    [
      'total',
      'totalconimpuestos',
      'total con impuestos',
      'importe',
      'importeneto',
      'importe neto',
      'importe total',
      'venta neta',
      'total venta',
      'monto',
      'neto',
      'venta total',
      'total neto',
      'total con iva',
      'subtotal',
    ],
    ['total', 'importe', 'monto', 'neto', 'venta'],
    used3,
  );

  const used4 = [...used3, amountCol].filter((i) => i >= 0);

  const paymentCol = findColumnMatch(
    norm,
    [
      'forma de pago',
      'formadepago',
      'idformadepago',
      'forma pago',
      'metodo de pago',
      'metodo pago',
      'tipo pago',
      'tipodeventa',
      'pago',
      'medio pago',
    ],
    ['pago', 'forma', 'metodo'],
    used4,
  );

  const used5 = [...used4, paymentCol].filter((i) => i >= 0);

  const shiftCol = findColumnMatch(
    norm,
    ['turno', 'idturno', 'corte', 'caja', 'estacion', 'shift'],
    ['turno', 'shift'],
    used5,
  );

  const used6 = [...used5, shiftCol].filter((i) => i >= 0);

  const descriptionCol = findColumnMatch(
    norm,
    ['producto', 'platillo', 'descripcion', 'concepto', 'detalle', 'articulo', 'item'],
    ['product', 'platill', 'descrip', 'concept', 'detall', 'articul'],
    used6,
  );

  const used7 = [...used6, descriptionCol].filter((i) => i >= 0);

  const qtyCol = findColumnMatch(
    norm,
    ['cantidad', 'unidades vendidas', 'cant', 'piezas', 'unidades', 'qty'],
    ['cantid', 'cant', 'pieza', 'unid', 'qty'],
    used7,
  );

  const used8 = [...used7, qtyCol].filter((i) => i >= 0);

  const accountCol = findColumnMatch(
    norm,
    ['mesa', 'nummesa', 'cuenta', 'cliente', 'mesero', 'idmesero', 'comensal', 'area', 'canal', 'nombre cliente'],
    ['mesa', 'cuenta', 'client', 'meser', 'comens', 'canal'],
    used8,
  );

  const used9 = [...used8, accountCol].filter((i) => i >= 0);

  const statusCol = findColumnMatch(
    norm,
    ['estatus', 'estado', 'status', 'cancelado', 'cancelada'],
    ['estat', 'estad', 'status', 'cancel'],
    used9,
  );

  return {
    // Keep -1 if report has no per-row date column (e.g. SR12 "Ventas por Producto") so fallbackDate is used
    dateCol,
    timeCol,
    folioCol,
    shiftCol,
    paymentCol,
    amountCol: amountCol !== -1 ? amountCol : Math.min(headers.length - 1, 1),
    descriptionCol,
    qtyCol,
    accountCol,
    statusCol,
  };
}

export function buildSoftRestaurantSalesPreview(
  table: ParsedSpreadsheetTable,
  mapping: SoftRestaurantSalesMapping,
  existingProducts: Product[],
  options: {
    groupByFolio: boolean;
    fallbackDate?: string; // YYYY-MM-DD used when SR12 report has no per-row date column (e.g. Ventas por Producto)
    existingFolioKeys?: Set<string>; // `${date}::${folio}`
  },
): SoftRestaurantSalePreviewRow[] {
  const productByName = new Map<string, Product>();
  for (const p of existingProducts) {
    productByName.set(normalizeProductKey(p.name), p);
  }

  interface RawParsedSale {
    rowIndex: number;
    date: string;
    time: string;
    folio: string;
    hasExplicitFolio: boolean;
    shift: ShiftId;
    paymentMethod: ActivePaymentMethod;
    paymentDetail: string;
    amount: number;
    descText: string;
    qty: number;
    accountName: string;
  }

  const skippedRows: SoftRestaurantSalePreviewRow[] = [];
  const validRaw: RawParsedSale[] = [];

  table.rows.forEach((row, idx) => {
    const rowIndex = idx + 1;
    if (isSummaryOrTotalRow(row)) {
      skippedRows.push({
        rowIndex,
        date: '',
        time: '12:00',
        folio: '',
        shift: '1',
        paymentMethod: 'efectivo',
        paymentDetail: '',
        amount: 0,
        description: '(Fila resumen)',
        accountName: '',
        items: [],
        sourceRowsCount: 1,
        status: 'skip',
        reason: 'Fila de totales del reporte',
      });
      return;
    }

    const statusVal = mapping.statusCol >= 0 ? row[mapping.statusCol] ?? '' : '';
    if (statusVal && isCancelledStatusValue(statusVal)) {
      skippedRows.push({
        rowIndex,
        date: '',
        time: '12:00',
        folio: mapping.folioCol >= 0 ? row[mapping.folioCol] ?? '' : '',
        shift: '1',
        paymentMethod: 'efectivo',
        paymentDetail: '',
        amount: 0,
        description: mapping.descriptionCol >= 0 ? row[mapping.descriptionCol] ?? '' : 'Venta cancelada',
        accountName: '',
        items: [],
        sourceRowsCount: 1,
        status: 'skip',
        reason: `Ticket cancelado en SoftRestaurant ("${statusVal}")`,
      });
      return;
    }

    const rawDate = mapping.dateCol >= 0 ? row[mapping.dateCol] ?? '' : '';
    const parsedDT = mapping.dateCol >= 0 ? parseFlexibleDateAndTime(rawDate) : { date: null, embeddedTime: null };
    const date =
      parsedDT.date ??
      (mapping.dateCol === -1 && options.fallbackDate && /^\d{4}-\d{2}-\d{2}$/.test(options.fallbackDate)
        ? options.fallbackDate
        : null);
    const embeddedTime = parsedDT.embeddedTime;
    if (!date) {
      skippedRows.push({
        rowIndex,
        date: rawDate,
        time: '12:00',
        folio: mapping.folioCol >= 0 ? row[mapping.folioCol] ?? '' : '',
        shift: '1',
        paymentMethod: 'efectivo',
        paymentDetail: '',
        amount: 0,
        description: mapping.descriptionCol >= 0 ? row[mapping.descriptionCol] ?? '' : '',
        accountName: '',
        items: [],
        sourceRowsCount: 1,
        status: 'skip',
        reason: mapping.dateCol === -1 ? 'Selecciona una fecha fija del reporte' : `Fecha inválida ("${rawDate}")`,
      });
      return;
    }

    const rawAmount = mapping.amountCol >= 0 ? row[mapping.amountCol] ?? '' : '';
    const amount = parseNumericValue(rawAmount, false);
    if (amount === null || amount < 0.01 || amount > LIMITS.MAX_AMOUNT) {
      skippedRows.push({
        rowIndex,
        date,
        time: embeddedTime ?? '12:00',
        folio: mapping.folioCol >= 0 ? row[mapping.folioCol] ?? '' : '',
        shift: '1',
        paymentMethod: 'efectivo',
        paymentDetail: '',
        amount: 0,
        description: mapping.descriptionCol >= 0 ? row[mapping.descriptionCol] ?? '' : '',
        accountName: '',
        items: [],
        sourceRowsCount: 1,
        status: 'skip',
        reason: `Importe inválido o en $0 ("${rawAmount}")`,
      });
      return;
    }

    const rawTime = mapping.timeCol >= 0 ? row[mapping.timeCol] ?? '' : '';
    const time = parseFlexibleTime(rawTime) ?? embeddedTime ?? '12:00';
    const rawFolio = mapping.folioCol >= 0 ? (row[mapping.folioCol] ?? '').trim() : '';
    const hasExplicitFolio = rawFolio.length > 0;
    const folio = sanitizeFolioCode(rawFolio, `SR-${date.replace(/-/g, '')}`, rowIndex);
    const rawShift = mapping.shiftCol >= 0 ? row[mapping.shiftCol] ?? '' : '';
    const shift = mapSoftRestaurantShift(rawShift, time);
    const rawPay = mapping.paymentCol >= 0 ? row[mapping.paymentCol] ?? '' : '';
    const { paymentMethod, paymentDetail } = mapSoftRestaurantPaymentMethod(rawPay);
    const descText = (mapping.descriptionCol >= 0 ? row[mapping.descriptionCol] ?? '' : '').trim();
    const rawQty = mapping.qtyCol >= 0 ? row[mapping.qtyCol] ?? '' : '';
    const parsedQty = parseNumericValue(rawQty, false);
    const qty = parsedQty !== null && parsedQty > 0 ? Math.min(999, parsedQty) : 1;
    const accountName = (mapping.accountCol >= 0 ? row[mapping.accountCol] ?? '' : '')
      .trim()
      .slice(0, LIMITS.ACCOUNT_NAME_MAX);

    validRaw.push({
      rowIndex,
      date,
      time,
      folio,
      hasExplicitFolio,
      shift,
      paymentMethod,
      paymentDetail,
      amount,
      descText,
      qty,
      accountName,
    });
  });

  const existingFolioKeys = options.existingFolioKeys ?? new Set<string>();
  const built: SoftRestaurantSalePreviewRow[] = [];

  if (options.groupByFolio) {
    const grouped = new Map<string, RawParsedSale[]>();
    for (const item of validRaw) {
      const key = item.hasExplicitFolio
        ? `${item.date}::${item.folio}`
        : `${item.date}::ROW-${item.rowIndex}`;
      const list = grouped.get(key);
      if (list) list.push(item);
      else grouped.set(key, [item]);
    }

    for (const group of grouped.values()) {
      const first = group[0];
      const totalAmount = roundMoney(group.reduce((acc, g) => acc + g.amount, 0));
      const items: PosOrderItemSnapshot[] = [];
      for (const g of group) {
        if (!g.descText) continue;
        const matchedProd = productByName.get(normalizeProductKey(g.descText));
        const unitPrice = g.qty > 0 ? roundMoney(g.amount / g.qty) : g.amount;
        items.push({
          productId: matchedProd?.id ?? `sr_${normalizeProductKey(g.descText).replace(/[^a-z0-9]+/g, '_').slice(0, 24)}`,
          sku: matchedProd?.sku ?? '',
          name: g.descText.slice(0, LIMITS.PRODUCT_NAME_MAX),
          category: matchedProd?.category ?? 'General',
          qty: g.qty,
          unitPrice,
          ...(matchedProd?.cost !== undefined ? { unitCost: matchedProd.cost } : {}),
          lineTotal: g.amount,
        });
      }

      const description =
        items.length > 0
          ? items
              .map((it) => `${it.qty % 1 === 0 ? it.qty : it.qty.toFixed(1)}x ${it.name}`)
              .join(', ')
              .slice(0, LIMITS.DESCRIPTION_MAX)
          : (first.descText || `Venta SoftRestaurant ${first.folio}`).slice(0, LIMITS.DESCRIPTION_MAX);

      const dedupKey = `${first.date}::${first.folio}`;
      const isDuplicate = existingFolioKeys.has(dedupKey);

      built.push({
        rowIndex: first.rowIndex,
        date: first.date,
        time: first.time,
        folio: first.folio,
        shift: first.shift,
        paymentMethod: first.paymentMethod,
        paymentDetail: first.paymentDetail,
        amount: Math.min(LIMITS.MAX_AMOUNT, totalAmount),
        description,
        accountName: first.accountName,
        items,
        sourceRowsCount: group.length,
        status: isDuplicate ? 'skip' : 'new',
        reason: isDuplicate ? 'Folio ya existe en esa fecha' : undefined,
      });
    }
  } else {
    const seenKeys = new Set<string>();
    for (const g of validRaw) {
      let folio = g.folio;
      let key = `${g.date}::${folio}`;
      if (seenKeys.has(key)) {
        folio = sanitizeFolioCode(`${folio}-${g.rowIndex}`, 'SR', g.rowIndex);
        key = `${g.date}::${folio}`;
      }
      seenKeys.add(key);

      const matchedProd = g.descText ? productByName.get(normalizeProductKey(g.descText)) : undefined;
      const items: PosOrderItemSnapshot[] = g.descText
        ? [
            {
              productId:
                matchedProd?.id ??
                `sr_${normalizeProductKey(g.descText).replace(/[^a-z0-9]+/g, '_').slice(0, 24)}`,
              sku: matchedProd?.sku ?? '',
              name: g.descText.slice(0, LIMITS.PRODUCT_NAME_MAX),
              category: matchedProd?.category ?? 'General',
              qty: g.qty,
              unitPrice: g.qty > 0 ? roundMoney(g.amount / g.qty) : g.amount,
              ...(matchedProd?.cost !== undefined ? { unitCost: matchedProd.cost } : {}),
              lineTotal: g.amount,
            },
          ]
        : [];

      const isDuplicate = existingFolioKeys.has(key);
      built.push({
        rowIndex: g.rowIndex,
        date: g.date,
        time: g.time,
        folio,
        shift: g.shift,
        paymentMethod: g.paymentMethod,
        paymentDetail: g.paymentDetail,
        amount: g.amount,
        description: (g.descText || `Venta SoftRestaurant ${folio}`).slice(0, LIMITS.DESCRIPTION_MAX),
        accountName: g.accountName,
        items,
        sourceRowsCount: 1,
        status: isDuplicate ? 'skip' : 'new',
        reason: isDuplicate ? 'Folio ya existe en esa fecha' : undefined,
      });
    }
  }

  return [...built, ...skippedRows].sort((a, b) => a.rowIndex - b.rowIndex);
}

// ============================================================================
// 3. HISTORICAL EXPENSES / PURCHASES (GASTOS Y COMPRAS SOFT RESTAURANT)
// ============================================================================

export function detectSoftRestaurantExpenseColumns(headers: string[]): SoftRestaurantExpenseMapping {
  const norm = headers.map(normalizeHeader);

  const dateCol = findColumnMatch(
    norm,
    ['fecha', 'fecha gasto', 'fecha compra', 'fec movimiento', 'dia', 'date'],
    ['fecha', 'date'],
  );
  const used1 = dateCol >= 0 ? [dateCol] : [];

  const timeCol = findColumnMatch(norm, ['hora', 'time'], ['hora', 'time'], used1);
  const used2 = [...used1, timeCol].filter((i) => i >= 0);

  const folioCol = findColumnMatch(
    norm,
    ['folio', 'factura', 'referencia', 'nota', 'recibo', 'documento'],
    ['folio', 'factur', 'refer', 'recib'],
    used2,
  );
  const used3 = [...used2, folioCol].filter((i) => i >= 0);

  const conceptCol = findColumnMatch(
    norm,
    ['concepto', 'descripcion', 'detalle', 'gasto', 'compra', 'proveedor', 'motivo'],
    ['concept', 'descrip', 'gasto', 'compr', 'motiv', 'detall'],
    used3,
  );
  const used4 = [...used3, conceptCol].filter((i) => i >= 0);

  const amountCol = findColumnMatch(
    norm,
    ['importe', 'monto', 'total', 'cantidad', 'valor', 'egreso'],
    ['import', 'monto', 'total', 'egres'],
    used4,
  );
  const used5 = [...used4, amountCol].filter((i) => i >= 0);

  const categoryCol = findColumnMatch(
    norm,
    ['categoria', 'clasificacion', 'grupo', 'rubro', 'tipo'],
    ['categ', 'clasif', 'grupo', 'rubro', 'tipo'],
    used5,
  );
  const used6 = [...used5, categoryCol].filter((i) => i >= 0);

  const managerCol = findColumnMatch(
    norm,
    ['responsable', 'usuario', 'cajero', 'encargado', 'autorizo', 'empleado'],
    ['respon', 'usuar', 'cajer', 'encarg', 'emplead'],
    used6,
  );
  const used7 = [...used6, managerCol].filter((i) => i >= 0);

  const shiftCol = findColumnMatch(norm, ['turno', 'corte', 'caja'], ['turno'], used7);
  const used8 = [...used7, shiftCol].filter((i) => i >= 0);

  const noteCol = findColumnMatch(
    norm,
    ['nota', 'notas', 'observaciones', 'comentarios'],
    ['nota', 'observ', 'coment'],
    used8,
  );

  return {
    dateCol: dateCol !== -1 ? dateCol : 0,
    timeCol,
    folioCol,
    shiftCol,
    conceptCol: conceptCol !== -1 ? conceptCol : Math.min(1, headers.length - 1),
    categoryCol,
    managerCol,
    amountCol: amountCol !== -1 ? amountCol : Math.min(2, headers.length - 1),
    noteCol,
  };
}

export function buildSoftRestaurantExpensesPreview(
  table: ParsedSpreadsheetTable,
  mapping: SoftRestaurantExpenseMapping,
  defaultManagerName: string,
  existingExpenseKeys?: Set<string>, // `${date}::${folio}`
): SoftRestaurantExpensePreviewRow[] {
  const existingKeys = existingExpenseKeys ?? new Set<string>();
  const seenInFile = new Set<string>();

  return table.rows.map((row, idx) => {
    const rowIndex = idx + 1;
    if (isSummaryOrTotalRow(row)) {
      return {
        rowIndex,
        date: '',
        time: '12:00',
        folio: '',
        shift: '1',
        concept: '(Fila resumen)',
        category: 'Otros Gastos',
        managerName: defaultManagerName,
        amount: 0,
        receiptNote: '',
        status: 'skip',
        reason: 'Fila de totales del reporte',
      };
    }

    const rawDate = mapping.dateCol >= 0 ? row[mapping.dateCol] ?? '' : '';
    const { date, embeddedTime } = parseFlexibleDateAndTime(rawDate);
    const concept = (mapping.conceptCol >= 0 ? row[mapping.conceptCol] ?? '' : '')
      .trim()
      .slice(0, LIMITS.CONCEPT_MAX);
    const rawAmount = mapping.amountCol >= 0 ? row[mapping.amountCol] ?? '' : '';
    const amount = parseNumericValue(rawAmount, false);
    const rawTime = mapping.timeCol >= 0 ? row[mapping.timeCol] ?? '' : '';
    const time = parseFlexibleTime(rawTime) ?? embeddedTime ?? '12:00';
    const rawShift = mapping.shiftCol >= 0 ? row[mapping.shiftCol] ?? '' : '';
    const shift = mapSoftRestaurantShift(rawShift, time);
    const rawFolio = mapping.folioCol >= 0 ? row[mapping.folioCol] ?? '' : '';
    const folio = sanitizeFolioCode(rawFolio, `GSR-${(date ?? '').replace(/-/g, '') || '00'}`, rowIndex);
    const category = ((mapping.categoryCol >= 0 ? row[mapping.categoryCol] ?? '' : '').trim() || 'Insumos / Compras').slice(
      0,
      LIMITS.CATEGORY_MAX,
    );
    const managerName = ((mapping.managerCol >= 0 ? row[mapping.managerCol] ?? '' : '').trim() || defaultManagerName || 'Caja').slice(
      0,
      LIMITS.NAME_MAX,
    );
    const receiptNote = (mapping.noteCol >= 0 ? row[mapping.noteCol] ?? '' : '')
      .trim()
      .slice(0, LIMITS.RECEIPT_NOTE_MAX);

    if (!date) {
      return {
        rowIndex,
        date: rawDate,
        time,
        folio,
        shift,
        concept: concept || '(Sin concepto)',
        category,
        managerName,
        amount: 0,
        receiptNote,
        status: 'skip',
        reason: `Fecha inválida ("${rawDate}")`,
      };
    }

    if (!concept) {
      return {
        rowIndex,
        date,
        time,
        folio,
        shift,
        concept: '(Sin concepto)',
        category,
        managerName,
        amount: 0,
        receiptNote,
        status: 'skip',
        reason: 'Concepto vacío',
      };
    }

    if (amount === null || amount < 0.01 || amount > LIMITS.MAX_AMOUNT) {
      return {
        rowIndex,
        date,
        time,
        folio,
        shift,
        concept,
        category,
        managerName,
        amount: 0,
        receiptNote,
        status: 'skip',
        reason: `Importe inválido ("${rawAmount}")`,
      };
    }

    const dedupKey = `${date}::${folio}`;
    if (existingKeys.has(dedupKey) || seenInFile.has(dedupKey)) {
      return {
        rowIndex,
        date,
        time,
        folio,
        shift,
        concept,
        category,
        managerName,
        amount,
        receiptNote,
        status: 'skip',
        reason: 'Folio de gasto duplicado en esa fecha',
      };
    }
    seenInFile.add(dedupKey);

    return {
      rowIndex,
      date,
      time,
      folio,
      shift,
      concept,
      category,
      managerName,
      amount,
      receiptNote,
      status: 'new',
    };
  });
}

// ============================================================================
// 4. CUSTOMERS (CLIENTES SOFT RESTAURANT)
// ============================================================================

export function detectSoftRestaurantCustomerColumns(headers: string[]): SoftRestaurantCustomerMapping {
  const norm = headers.map(normalizeHeader);

  const nameCol = findColumnMatch(
    norm,
    ['nombre', 'cliente', 'razon social', 'nombre completo', 'nombre cliente'],
    ['nombr', 'client', 'razon'],
  );
  const used1 = nameCol >= 0 ? [nameCol] : [];

  const phoneCol = findColumnMatch(
    norm,
    ['telefono', 'tel', 'celular', 'whatsapp', 'movil', 'phone'],
    ['telef', 'tel', 'celul', 'whats', 'movil', 'phone'],
    used1,
  );
  const used2 = [...used1, phoneCol].filter((i) => i >= 0);

  const referenceCol = findColumnMatch(
    norm,
    ['direccion', 'domicilio', 'colonia', 'referencia', 'rfc', 'empresa', 'calle'],
    ['direc', 'domic', 'colon', 'refer', 'rfc', 'calle'],
    used2,
  );
  const used3 = [...used2, referenceCol].filter((i) => i >= 0);

  const notesCol = findColumnMatch(
    norm,
    ['notas', 'observaciones', 'comentarios', 'correo', 'email'],
    ['nota', 'observ', 'coment', 'email', 'correo'],
    used3,
  );
  const used4 = [...used3, notesCol].filter((i) => i >= 0);

  const visitsCol = findColumnMatch(
    norm,
    ['visitas', 'compras', 'pedidos', 'frecuencia'],
    ['visit', 'compr', 'pedid'],
    used4,
  );
  const used5 = [...used4, visitsCol].filter((i) => i >= 0);

  const totalSpentCol = findColumnMatch(
    norm,
    ['acumulado', 'total comprado', 'consumo', 'total', 'ventas'],
    ['acumul', 'consum', 'total'],
    used5,
  );

  return {
    nameCol: nameCol !== -1 ? nameCol : 0,
    phoneCol,
    referenceCol,
    notesCol,
    visitsCol,
    totalSpentCol,
  };
}

export function buildSoftRestaurantCustomersPreview(
  table: ParsedSpreadsheetTable,
  mapping: SoftRestaurantCustomerMapping,
  existingCustomers: CustomerRecord[],
  updateExisting: boolean,
): SoftRestaurantCustomerPreviewRow[] {
  const byPhone = new Map<string, CustomerRecord>();
  const byName = new Map<string, CustomerRecord>();

  for (const c of existingCustomers) {
    const cleanPhone = c.phone.replace(/\D/g, '');
    if (cleanPhone.length >= 7) byPhone.set(cleanPhone, c);
    byName.set(normalizeProductKey(c.name), c);
  }

  const seen = new Set<string>();

  return table.rows.map((row, idx) => {
    const rowIndex = idx + 1;
    const name = (mapping.nameCol >= 0 ? row[mapping.nameCol] ?? '' : '')
      .trim()
      .slice(0, LIMITS.NAME_MAX);
    const phone = (mapping.phoneCol >= 0 ? row[mapping.phoneCol] ?? '' : '')
      .trim()
      .slice(0, LIMITS.PHONE_MAX);
    const reference = (mapping.referenceCol >= 0 ? row[mapping.referenceCol] ?? '' : '')
      .trim()
      .slice(0, LIMITS.CUSTOMER_REF_MAX);
    const notes = (mapping.notesCol >= 0 ? row[mapping.notesCol] ?? '' : '')
      .trim()
      .slice(0, LIMITS.CUSTOMER_NOTES_MAX);
    const rawVisits = mapping.visitsCol >= 0 ? row[mapping.visitsCol] ?? '' : '';
    const parsedVisits = parseNumericValue(rawVisits, false);
    const visitsCount = parsedVisits !== null ? Math.min(1000000, Math.round(parsedVisits)) : 0;
    const rawSpent = mapping.totalSpentCol >= 0 ? row[mapping.totalSpentCol] ?? '' : '';
    const parsedSpent = parseNumericValue(rawSpent, false);
    const totalSpent = parsedSpent !== null ? Math.min(100000000, parsedSpent) : 0;

    if (!name || isSummaryOrTotalRow(row)) {
      return {
        rowIndex,
        name: name || '(Sin nombre)',
        phone,
        reference,
        notes,
        visitsCount,
        totalSpent,
        status: 'skip',
        reason: 'Nombre vacío o fila resumen',
      };
    }

    const cleanPhone = phone.replace(/\D/g, '');
    const key = cleanPhone.length >= 7 ? `tel:${cleanPhone}` : `name:${normalizeProductKey(name)}`;
    if (seen.has(key)) {
      return {
        rowIndex,
        name,
        phone,
        reference,
        notes,
        visitsCount,
        totalSpent,
        status: 'skip',
        reason: 'Cliente duplicado en archivo',
      };
    }
    seen.add(key);

    const matched =
      (cleanPhone.length >= 7 ? byPhone.get(cleanPhone) : undefined) ??
      byName.get(normalizeProductKey(name));

    if (matched) {
      if (!updateExisting) {
        return {
          rowIndex,
          name,
          phone,
          reference,
          notes,
          visitsCount,
          totalSpent,
          status: 'skip',
          reason: 'Ya existe en clientes',
          matchedCustomer: matched,
        };
      }
      return {
        rowIndex,
        name,
        phone: phone || matched.phone,
        reference: reference || matched.reference,
        notes: notes || matched.notes,
        visitsCount: Math.max(visitsCount, matched.visitsCount),
        totalSpent: Math.max(totalSpent, matched.totalSpent),
        status: 'update',
        matchedCustomer: matched,
      };
    }

    return {
      rowIndex,
      name,
      phone,
      reference,
      notes,
      visitsCount,
      totalSpent,
      status: 'new',
    };
  });
}

// ============================================================================
// 5. SUPPLIERS (PROVEEDORES SOFT RESTAURANT)
// ============================================================================

export function detectSoftRestaurantSupplierColumns(headers: string[]): SoftRestaurantSupplierMapping {
  const norm = headers.map(normalizeHeader);

  const nameCol = findColumnMatch(
    norm,
    ['proveedor', 'nombre', 'razon social', 'empresa', 'nombre proveedor'],
    ['proveed', 'nombr', 'razon', 'empres'],
  );
  const used1 = nameCol >= 0 ? [nameCol] : [];

  const contactCol = findColumnMatch(
    norm,
    ['contacto', 'vendedor', 'representante', 'atencion'],
    ['contact', 'vended', 'repres'],
    used1,
  );
  const used2 = [...used1, contactCol].filter((i) => i >= 0);

  const phoneCol = findColumnMatch(
    norm,
    ['telefono', 'tel', 'celular', 'whatsapp'],
    ['telef', 'tel', 'celul', 'whats'],
    used2,
  );
  const used3 = [...used2, phoneCol].filter((i) => i >= 0);

  const emailCol = findColumnMatch(
    norm,
    ['correo', 'email', 'e mail', 'mail'],
    ['correo', 'email', 'mail'],
    used3,
  );
  const used4 = [...used3, emailCol].filter((i) => i >= 0);

  const categoryCol = findColumnMatch(
    norm,
    ['giro', 'categoria', 'rubro', 'tipo', 'productos'],
    ['giro', 'categ', 'rubro', 'tipo'],
    used4,
  );
  const used5 = [...used4, categoryCol].filter((i) => i >= 0);

  const rfcCol = findColumnMatch(norm, ['rfc', 'tax id'], ['rfc'], used5);
  const used6 = [...used5, rfcCol].filter((i) => i >= 0);

  const notesCol = findColumnMatch(
    norm,
    ['notas', 'observaciones', 'direccion', 'comentarios'],
    ['nota', 'observ', 'direc', 'coment'],
    used6,
  );

  return {
    nameCol: nameCol !== -1 ? nameCol : 0,
    contactCol,
    phoneCol,
    emailCol,
    categoryCol,
    rfcCol,
    notesCol,
  };
}

export function buildSoftRestaurantSuppliersPreview(
  table: ParsedSpreadsheetTable,
  mapping: SoftRestaurantSupplierMapping,
  existingSuppliers: SupplierRecord[],
  updateExisting: boolean,
): SoftRestaurantSupplierPreviewRow[] {
  const byRfc = new Map<string, SupplierRecord>();
  const byName = new Map<string, SupplierRecord>();

  for (const s of existingSuppliers) {
    const r = s.rfc.trim().toUpperCase();
    if (r.length >= 10) byRfc.set(r, s);
    byName.set(normalizeProductKey(s.name), s);
  }

  const seen = new Set<string>();

  return table.rows.map((row, idx) => {
    const rowIndex = idx + 1;
    const name = (mapping.nameCol >= 0 ? row[mapping.nameCol] ?? '' : '')
      .trim()
      .slice(0, LIMITS.NAME_MAX);
    const contactName = (mapping.contactCol >= 0 ? row[mapping.contactCol] ?? '' : '')
      .trim()
      .slice(0, LIMITS.NAME_MAX);
    const phone = (mapping.phoneCol >= 0 ? row[mapping.phoneCol] ?? '' : '')
      .trim()
      .slice(0, LIMITS.PHONE_MAX);
    const email = (mapping.emailCol >= 0 ? row[mapping.emailCol] ?? '' : '')
      .trim()
      .slice(0, LIMITS.QUOTE_EMAIL_MAX);
    const category = (mapping.categoryCol >= 0 ? row[mapping.categoryCol] ?? '' : '')
      .trim()
      .slice(0, LIMITS.PRODUCT_CATEGORY_MAX);
    const rfc = (mapping.rfcCol >= 0 ? row[mapping.rfcCol] ?? '' : '')
      .trim()
      .toUpperCase()
      .slice(0, LIMITS.RFC_MAX);
    const notes = (mapping.notesCol >= 0 ? row[mapping.notesCol] ?? '' : '')
      .trim()
      .slice(0, LIMITS.CUSTOMER_NOTES_MAX);

    if (!name || isSummaryOrTotalRow(row)) {
      return {
        rowIndex,
        name: name || '(Sin nombre)',
        contactName,
        phone,
        email,
        category,
        rfc,
        notes,
        status: 'skip',
        reason: 'Nombre vacío o fila resumen',
      };
    }

    const key = rfc.length >= 10 ? `rfc:${rfc}` : `name:${normalizeProductKey(name)}`;
    if (seen.has(key)) {
      return {
        rowIndex,
        name,
        contactName,
        phone,
        email,
        category,
        rfc,
        notes,
        status: 'skip',
        reason: 'Proveedor duplicado en archivo',
      };
    }
    seen.add(key);

    const matched = (rfc.length >= 10 ? byRfc.get(rfc) : undefined) ?? byName.get(normalizeProductKey(name));
    if (matched) {
      if (!updateExisting) {
        return {
          rowIndex,
          name,
          contactName,
          phone,
          email,
          category,
          rfc,
          notes,
          status: 'skip',
          reason: 'Ya existe en proveedores',
          matchedSupplier: matched,
        };
      }
      return {
        rowIndex,
        name,
        contactName: contactName || matched.contactName,
        phone: phone || matched.phone,
        email: email || matched.email,
        category: category || matched.category,
        rfc: rfc || matched.rfc,
        notes: notes || matched.notes,
        status: 'update',
        matchedSupplier: matched,
      };
    }

    return {
      rowIndex,
      name,
      contactName,
      phone,
      email,
      category,
      rfc,
      notes,
      status: 'new',
    };
  });
}

// ============================================================================
// TEMPLATES DOWNLOAD
// ============================================================================

function aoaToTemplateRows(rows: (string | number)[][]) {
  return rows.map((row, rowIdx) =>
    row.map((cell) => {
      if (cell === null || cell === undefined || cell === '') return null;
      if (typeof cell === 'number') {
        return { value: cell, type: Number as NumberConstructor, ...(rowIdx === 0 ? { fontWeight: 'bold' as const } : {}) };
      }
      return { value: String(cell), type: String as StringConstructor, ...(rowIdx === 0 ? { fontWeight: 'bold' as const } : {}) };
    }),
  );
}

/**
 * Downloads a ready-to-use SoftRestaurant-compatible Excel template for products (kept for ProductCatalogView).
 */
export async function downloadSoftRestaurantTemplateExcel(): Promise<void> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const rows: (string | number)[][] = [
    ['Clave', 'Descripción', 'Grupo', 'Precio 1', 'Costo', 'Existencia', 'Stock Mínimo', 'Código de Barras', 'Activo'],
    ['CAF-001', 'Americano', 'Café Caliente', 42, 11, 100, 15, '750100000001', 'Si'],
    ['CAF-002', 'Latte', 'Café Caliente', 58, 16, 100, 15, '750100000002', 'Si'],
    ['CAF-003', 'Capuchino', 'Café Caliente', 56, 15, 80, 10, '', 'Si'],
    ['FRI-001', 'Iced Latte', 'Bebidas Frías', 64, 18, 80, 10, '', 'Si'],
    ['PAN-001', 'Croissant de Mantequilla', 'Panadería', 48, 19, 25, 6, '', 'Si'],
    ['ALI-001', 'Chilaquiles Verdes con Pollo', 'Alimentos', 115, 38, 40, 8, '', 'Si'],
  ];

  await writeXlsxFile(aoaToTemplateRows(rows), {
    sheet: 'Productos_SoftRestaurant',
    columns: [
      { width: 12 },
      { width: 30 },
      { width: 18 },
      { width: 12 },
      { width: 10 },
      { width: 12 },
      { width: 13 },
      { width: 18 },
      { width: 10 },
    ],
  }).toFile('Plantilla-SoftRestaurant-Productos.xlsx');
}

/**
 * Downloads a complete multi-sheet Excel migration template for SoftRestaurant (Products, Sales, Expenses, Customers, Suppliers).
 */
export async function downloadSoftRestaurantFullMigrationTemplateExcel(): Promise<void> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');

  const prodRows: (string | number)[][] = [
    ['Clave', 'Descripción', 'Grupo', 'Precio 1', 'Costo', 'Existencia', 'Stock Mínimo', 'Código de Barras', 'Activo'],
    ['CAF-001', 'Americano', 'Café Caliente', 42, 11, 100, 15, '750100000001', 'Si'],
    ['CAF-002', 'Latte', 'Café Caliente', 58, 16, 100, 15, '750100000002', 'Si'],
    ['ALI-001', 'Chilaquiles Verdes con Pollo', 'Alimentos', 115, 38, 40, 8, '', 'Si'],
  ];

  const salesRows: (string | number)[][] = [
    ['Fecha', 'Hora', 'Folio', 'Turno', 'Forma de Pago', 'Producto', 'Cantidad', 'Total', 'Mesa', 'Estatus'],
    ['15/03/2026', '09:15', 'SR-1001', 'Turno 1', 'Efectivo', 'Americano', 2, 84, 'Mesa 3', 'Pagado'],
    ['15/03/2026', '09:15', 'SR-1001', 'Turno 1', 'Efectivo', 'Chilaquiles Verdes con Pollo', 1, 115, 'Mesa 3', 'Pagado'],
    ['15/03/2026', '16:40', 'SR-1002', 'Turno 2', 'Tarjeta Crédito', 'Latte', 2, 116, 'Barra', 'Pagado'],
    ['16/03/2026', '11:20', 'SR-1003', 'Turno 1', 'Transferencia', 'Americano', 3, 126, 'Para Llevar', 'Pagado'],
  ];

  const expRows: (string | number)[][] = [
    ['Fecha', 'Hora', 'Folio', 'Turno', 'Concepto', 'Categoría', 'Responsable', 'Importe', 'Notas'],
    ['15/03/2026', '08:30', 'GTO-501', 'Turno 1', 'Compra leche y pan', 'Insumos / Compras', 'Encargado', 480, 'Ticket mercado'],
    ['16/03/2026', '17:00', 'GTO-502', 'Turno 2', 'Hielo purificado', 'Insumos / Compras', 'Caja', 120, ''],
  ];

  const custRows: (string | number)[][] = [
    ['Nombre', 'Teléfono', 'Dirección / Referencia', 'Visitas', 'Acumulado', 'Notas'],
    ['Ana López García', '5512345678', 'Col. Roma Norte · Factura frecuente', 12, 2450, 'Prefiere leche deslactosada'],
    ['Carlos Méndez', '5598765432', 'Oficina piso 4', 5, 890, ''],
  ];

  const supRows: (string | number)[][] = [
    ['Proveedor', 'Contacto', 'Teléfono', 'Correo', 'Categoría', 'RFC', 'Notas'],
    ['Tostadores del Valle', 'Roberto Ruiz', '5544332211', 'pedidos@tostadores.mx', 'Café en grano', 'TDV010203ABC', 'Entrega martes y viernes'],
  ];

  await writeXlsxFile([
    {
      sheet: 'Productos',
      data: aoaToTemplateRows(prodRows),
      columns: [{ width: 12 }, { width: 30 }, { width: 18 }, { width: 12 }, { width: 10 }, { width: 12 }, { width: 13 }, { width: 18 }, { width: 10 }],
    },
    {
      sheet: 'Ventas_Historicas',
      data: aoaToTemplateRows(salesRows),
      columns: [{ width: 13 }, { width: 8 }, { width: 12 }, { width: 10 }, { width: 16 }, { width: 28 }, { width: 10 }, { width: 12 }, { width: 14 }, { width: 12 }],
    },
    {
      sheet: 'Gastos_Compras',
      data: aoaToTemplateRows(expRows),
      columns: [{ width: 13 }, { width: 8 }, { width: 12 }, { width: 10 }, { width: 26 }, { width: 20 }, { width: 16 }, { width: 12 }, { width: 22 }],
    },
    {
      sheet: 'Clientes',
      data: aoaToTemplateRows(custRows),
      columns: [{ width: 24 }, { width: 15 }, { width: 32 }, { width: 10 }, { width: 12 }, { width: 26 }],
    },
    {
      sheet: 'Proveedores',
      data: aoaToTemplateRows(supRows),
      columns: [{ width: 24 }, { width: 18 }, { width: 15 }, { width: 24 }, { width: 18 }, { width: 15 }, { width: 26 }],
    },
  ]).toFile('Plantilla-Migracion-Completa-SoftRestaurant.xlsx');
}
