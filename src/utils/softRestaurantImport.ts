import {
  LIMITS,
  PRODUCT_COLOR_SWATCHES,
  type Product,
} from '../types/bizu';
import { roundMoney } from './calculations';

export interface ParsedSpreadsheetTable {
  fileName: string;
  sheetName: string;
  headers: string[];
  rows: string[][];
}

export interface SoftRestaurantColumnMapping {
  skuCol: number; // -1 if none
  nameCol: number; // required (>= 0)
  categoryCol: number; // -1 if none
  priceCol: number; // required (>= 0)
  activeCol: number; // -1 if none
}

export interface SoftRestaurantPreviewRow {
  rowIndex: number;
  sku: string;
  name: string;
  category: string;
  price: number;
  active: boolean;
  color: string;
  status: 'new' | 'update' | 'skip';
  reason?: string;
  matchedProduct?: Product;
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

/**
 * Parses an uploaded Excel (.xlsx/.xls) or CSV file from SoftRestaurant into headers + rows.
 */
export async function parseSoftRestaurantFile(file: File): Promise<ParsedSpreadsheetTable> {
  const [XLSX, buffer] = await Promise.all([import('xlsx'), file.arrayBuffer()]);
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('El archivo no contiene ninguna hoja con datos.');
  }
  const sheet = workbook.Sheets[sheetName];
  const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });

  // Find the first non-empty header row (SoftRestaurant sometimes puts a title banner in row 1)
  let headerRowIndex = 0;
  let maxNonEmpty = 0;
  for (let i = 0; i < Math.min(rawMatrix.length, 10); i++) {
    const row = rawMatrix[i] ?? [];
    const filled = row.filter((cell) => String(cell ?? '').trim().length > 0).length;
    if (filled > maxNonEmpty && filled >= 2) {
      maxNonEmpty = filled;
      headerRowIndex = i;
    }
  }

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
    throw new Error('El archivo no contiene filas de productos debajo de los encabezados.');
  }

  return {
    fileName: file.name,
    sheetName,
    headers,
    rows,
  };
}

/**
 * Auto-detects typical SoftRestaurant Spanish/English column names.
 */
export function detectSoftRestaurantColumns(headers: string[]): SoftRestaurantColumnMapping {
  const norm = headers.map(normalizeHeader);

  const findMatch = (exactList: string[], partialList: string[], exclude: number[] = []): number => {
    for (const exact of exactList) {
      const idx = norm.findIndex((h, i) => !exclude.includes(i) && h === exact);
      if (idx !== -1) return idx;
    }
    for (const part of partialList) {
      const idx = norm.findIndex((h, i) => !exclude.includes(i) && h.includes(part));
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const skuCol = findMatch(
    ['clave', 'codigo', 'sku', 'idproducto', 'id producto', 'clave producto', 'cve'],
    ['clave', 'codigo', 'sku', 'idprod'],
  );

  const nameCol = findMatch(
    ['descripcion', 'producto', 'nombre', 'articulo', 'platillo', 'item', 'nombre producto'],
    ['descrip', 'product', 'nombr', 'articul', 'platill', 'concept'],
    skuCol >= 0 ? [skuCol] : [],
  );

  const usedSoFar = [skuCol, nameCol].filter((i) => i >= 0);

  const categoryCol = findMatch(
    ['grupo', 'categoria', 'familia', 'departamento', 'linea', 'subgrupo', 'clasificacion'],
    ['grupo', 'categ', 'famil', 'depto', 'depart', 'linea', 'clasif'],
    usedSoFar,
  );

  const usedWithCat = [...usedSoFar, categoryCol].filter((i) => i >= 0);

  const priceCol = findMatch(
    [
      'precio',
      'precio 1',
      'precio1',
      'precio venta',
      'precio publico',
      'precio con iva',
      'precio sin iva',
      'pv',
      'price',
      'importe',
    ],
    ['precio', 'price', 'tarifa', 'venta', 'costo', 'pv'],
    usedWithCat,
  );

  const usedWithPrice = [...usedWithCat, priceCol].filter((i) => i >= 0);

  const activeCol = findMatch(
    ['activo', 'estatus', 'estado', 'disponible', 'vigente', 'suspendido', 'baja', 'active'],
    ['activ', 'estat', 'dispon', 'vigen', 'suspen', 'baja'],
    usedWithPrice,
  );

  return {
    skuCol,
    nameCol: nameCol !== -1 ? nameCol : Math.min(1, headers.length - 1),
    categoryCol,
    priceCol: priceCol !== -1 ? priceCol : Math.min(2, headers.length - 1),
    activeCol,
  };
}

function parsePriceValue(raw: string): number | null {
  if (!raw) return null;
  // Clean currency symbols, spaces, and thousands commas
  let cleaned = raw.replace(/[$€£MXN\s]/gi, '');
  // If both comma and dot exist, assume comma is thousands separator unless comma is last (European decimal)
  if (cleaned.includes(',') && cleaned.includes('.')) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (cleaned.includes(',')) {
    // Check if comma looks like decimal (2 digits after comma)
    if (/,\d{1,2}$/.test(cleaned)) {
      cleaned = cleaned.replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  }
  const num = parseFloat(cleaned);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.min(LIMITS.MAX_PRODUCT_PRICE, roundMoney(num));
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

  return table.rows.map((row, idx) => {
    const sku = (mapping.skuCol >= 0 ? row[mapping.skuCol] ?? '' : '').trim().slice(0, LIMITS.SKU_MAX);
    const name = (mapping.nameCol >= 0 ? row[mapping.nameCol] ?? '' : '').trim().slice(0, LIMITS.PRODUCT_NAME_MAX);
    const rawCat = (mapping.categoryCol >= 0 ? row[mapping.categoryCol] ?? '' : '').trim();
    const category = (rawCat || 'General').slice(0, LIMITS.PRODUCT_CATEGORY_MAX);
    const rawPrice = mapping.priceCol >= 0 ? row[mapping.priceCol] ?? '' : '';
    const parsedPrice = parsePriceValue(rawPrice);
    const rawActive = mapping.activeCol >= 0 ? row[mapping.activeCol] ?? '' : '';
    const active = mapping.activeCol >= 0 ? parseActiveValue(rawActive, activeHeader) : true;
    const color = colorForCategory(category);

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
      active,
      color,
      status: 'new',
    };
  });
}

/**
 * Downloads a ready-to-use SoftRestaurant-compatible Excel template for Cafe Bizu.
 */
export async function downloadSoftRestaurantTemplateExcel(): Promise<void> {
  const XLSX = await import('xlsx');
  const rows: (string | number)[][] = [
    ['Clave', 'Descripción', 'Grupo', 'Precio 1', 'Activo'],
    ['CAF-001', 'Americano', 'Café Caliente', 42, 'Si'],
    ['CAF-002', 'Latte', 'Café Caliente', 58, 'Si'],
    ['CAF-003', 'Capuchino', 'Café Caliente', 56, 'Si'],
    ['CAF-004', 'Flat White', 'Café Caliente', 60, 'Si'],
    ['CAF-005', 'Espresso Doble', 'Café Caliente', 45, 'Si'],
    ['FRI-001', 'Iced Latte', 'Bebidas Frías', 64, 'Si'],
    ['FRI-002', 'Cold Brew', 'Bebidas Frías', 62, 'Si'],
    ['FRI-003', 'Frappé Mocha', 'Bebidas Frías', 74, 'Si'],
    ['FRI-004', 'Matcha Latte Frío', 'Bebidas Frías', 72, 'Si'],
    ['PAN-001', 'Croissant de Mantequilla', 'Panadería', 48, 'Si'],
    ['PAN-002', 'Rol de Canela', 'Panadería', 52, 'Si'],
    ['PAN-003', 'Panqué de Plátano', 'Panadería', 46, 'Si'],
    ['ALI-001', 'Bagel de Queso Crema y Jamón', 'Alimentos', 85, 'Si'],
    ['ALI-002', 'Sándwich de Pollo Pesto', 'Alimentos', 95, 'Si'],
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 12 }, { wch: 32 }, { wch: 18 }, { wch: 12 }, { wch: 10 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Productos_SoftRestaurant');
  XLSX.writeFile(wb, 'Plantilla-SoftRestaurant-CafeBizu.xlsx');
}
