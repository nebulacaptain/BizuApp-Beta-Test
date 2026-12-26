import { QUOTE_STATUS_LABELS, type QuoteItemSnapshot, type QuoteStatus } from '../types/bizu';
import {
  DEFAULT_QUOTE_IMAGE_CUSTOMIZATION,
  type QuoteImageCustomization,
  type QuoteImageTheme,
} from './appPreferences';
import { formatCurrency, formatDateShortEs } from './calculations';

export interface QuotePreviewPayload {
  folio: string;
  date: string; // YYYY-MM-DD
  validUntil: string; // YYYY-MM-DD
  status: QuoteStatus;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  customerReference: string;
  items: QuoteItemSnapshot[];
  subtotal: number;
  discountType: 'none' | 'percent' | 'amount';
  discountValue: number;
  discountAmount: number;
  taxEnabled: boolean;
  taxRate: number;
  taxIncluded: boolean;
  taxAmount: number;
  total: number;
  notes: string;
  branchName: string;
  branchAddress?: string;
}

export interface RenderedQuoteImage {
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
}

interface ThemePalette {
  pageBg: string;
  headerBg: string;
  headerText: string;
  headerSubtext: string;
  cardBg: string;
  cardBorder: string;
  tableHeaderBg: string;
  tableHeaderText: string;
  rowAltBg: string;
  textPrimary: string;
  textMuted: string;
  divider: string;
  totalBoxBg: string;
  totalBoxText: string;
  badgeBg: string;
  badgeText: string;
  isDark: boolean;
}

function getThemePalette(theme: QuoteImageTheme, accent: string): ThemePalette {
  switch (theme) {
    case 'cyberpunk-oscuro':
      return {
        pageBg: '#0E0609',
        headerBg: '#1D0910',
        headerText: '#FFFFFF',
        headerSubtext: '#F5C2CC',
        cardBg: '#180B10',
        cardBorder: 'rgba(255, 46, 76, 0.34)',
        tableHeaderBg: '#270B14',
        tableHeaderText: '#38E8FF',
        rowAltBg: 'rgba(255, 255, 255, 0.03)',
        textPrimary: '#F8FAFC',
        textMuted: '#CBD5E1',
        divider: 'rgba(255, 255, 255, 0.12)',
        totalBoxBg: accent,
        totalBoxText: '#FFFFFF',
        badgeBg: 'rgba(56, 232, 255, 0.14)',
        badgeText: '#38E8FF',
        isDark: true,
      };
    case 'esmeralda-pro':
      return {
        pageBg: '#F4F8F6',
        headerBg: '#064E3B',
        headerText: '#FFFFFF',
        headerSubtext: '#D1FAE5',
        cardBg: '#FFFFFF',
        cardBorder: '#D1E4DC',
        tableHeaderBg: '#ECFDF5',
        tableHeaderText: '#065F46',
        rowAltBg: '#F8FCFA',
        textPrimary: '#0F172A',
        textMuted: '#475569',
        divider: '#E2E8F0',
        totalBoxBg: '#064E3B',
        totalBoxText: '#FFFFFF',
        badgeBg: 'rgba(255,255,255,0.16)',
        badgeText: '#FFFFFF',
        isDark: false,
      };
    case 'azul-corporativo':
      return {
        pageBg: '#F5F7FB',
        headerBg: '#0F172A',
        headerText: '#FFFFFF',
        headerSubtext: '#CBD5E1',
        cardBg: '#FFFFFF',
        cardBorder: '#D7E0EE',
        tableHeaderBg: '#EFF6FF',
        tableHeaderText: '#1E3A8A',
        rowAltBg: '#F8FAFC',
        textPrimary: '#0F172A',
        textMuted: '#475569',
        divider: '#E2E8F0',
        totalBoxBg: '#0F172A',
        totalBoxText: '#FFFFFF',
        badgeBg: 'rgba(255,255,255,0.14)',
        badgeText: '#FFFFFF',
        isDark: false,
      };
    case 'minimal-arena':
      return {
        pageBg: '#FAF6F0',
        headerBg: '#292524',
        headerText: '#FAF7F2',
        headerSubtext: '#D6D3D1',
        cardBg: '#FFFFFF',
        cardBorder: '#E7DDD0',
        tableHeaderBg: '#F5EFE6',
        tableHeaderText: '#44403C',
        rowAltBg: '#FCFBF8',
        textPrimary: '#1C1917',
        textMuted: '#57534E',
        divider: '#E7E5E4',
        totalBoxBg: '#292524',
        totalBoxText: '#FAF7F2',
        badgeBg: 'rgba(255,255,255,0.14)',
        badgeText: '#FEF3C7',
        isDark: false,
      };
    case 'ejecutivo-claro':
    default:
      return {
        pageBg: '#FFFFFF',
        headerBg: '#111827',
        headerText: '#FFFFFF',
        headerSubtext: '#D1D5DB',
        cardBg: '#F9FAFB',
        cardBorder: '#E5E7EB',
        tableHeaderBg: '#F3F4F6',
        tableHeaderText: '#111827',
        rowAltBg: '#FAFAFB',
        textPrimary: '#111827',
        textMuted: '#4B5563',
        divider: '#E5E7EB',
        totalBoxBg: '#111827',
        totalBoxText: '#FFFFFF',
        badgeBg: 'rgba(255,255,255,0.16)',
        badgeText: '#FFFFFF',
        isDark: false,
      };
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 8,
): string[] {
  const clean = text.replace(/\r/g, '').trim();
  if (!clean) return [];
  const paragraphs = clean.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let current = '';

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) {
          lines.push(current);
          if (lines.length >= maxLines) return lines;
        }
        // Break overly long single token
        if (ctx.measureText(word).width > maxWidth) {
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width <= maxWidth) {
              chunk += ch;
            } else {
              if (chunk) lines.push(chunk);
              if (lines.length >= maxLines) return lines;
              chunk = ch;
            }
          }
          current = chunk;
        } else {
          current = word;
        }
      }
    }
    if (current && lines.length < maxLines) {
      lines.push(current);
    }
    if (lines.length >= maxLines) break;
  }

  return lines.slice(0, maxLines);
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function formatQty(qty: number): string {
  return Number.isInteger(qty) ? String(qty) : qty.toFixed(2).replace(/\.?0+$/, '');
}

export async function renderQuoteToCanvas(
  quote: QuotePreviewPayload,
  rawConfig: QuoteImageCustomization = DEFAULT_QUOTE_IMAGE_CUSTOMIZATION,
  fallbackBusiness: { name: string; logoDataUrl: string | null; address?: string } = {
    name: 'POS & Data',
    logoDataUrl: null,
  },
): Promise<RenderedQuoteImage> {
  const config = { ...DEFAULT_QUOTE_IMAGE_CUSTOMIZATION, ...rawConfig };
  const accent = /^#[0-9a-fA-F]{6}$/.test(config.accentColor) ? config.accentColor : '#DC2626';
  const palette = getThemePalette(config.theme, accent);

  const width = 1080;
  const padX = 56;
  const contentW = width - padX * 2;
  const fontFamily =
    'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

  const resolvedBusinessName = (config.businessName.trim() || fallbackBusiness.name.trim() || 'POS & Data');
  const resolvedAddress = config.address.trim() || fallbackBusiness.address?.trim() || quote.branchAddress?.trim() || '';
  const resolvedLogoUrl = config.showLogo ? config.logoDataUrl || fallbackBusiness.logoDataUrl : null;
  const logoImg = resolvedLogoUrl ? await loadImage(resolvedLogoUrl) : null;

  // Measurement canvas to calculate dynamic exact height cleanly
  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = width;
  measureCanvas.height = 100;
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) {
    throw new Error('No fue posible inicializar el generador de imagen.');
  }

  // Contact lines in header
  const contactParts: string[] = [];
  if (config.phone.trim()) contactParts.push(`Tel: ${config.phone.trim()}`);
  if (config.whatsapp.trim()) contactParts.push(`WhatsApp: ${config.whatsapp.trim()}`);
  if (config.email.trim()) contactParts.push(config.email.trim());
  if (config.website.trim()) contactParts.push(config.website.trim());
  if (config.taxId.trim()) contactParts.push(`RFC/ID: ${config.taxId.trim()}`);

  const headerTextMaxW = logoImg ? 520 : 640;
  mCtx.font = `500 20px ${fontFamily}`;
  const taglineLines = config.tagline.trim() ? wrapText(mCtx, config.tagline.trim(), headerTextMaxW, 2) : [];
  mCtx.font = `400 18px ${fontFamily}`;
  const addressLines = resolvedAddress ? wrapText(mCtx, resolvedAddress, headerTextMaxW, 2) : [];
  const contactLines = contactParts.length
    ? wrapText(mCtx, contactParts.join('  ·  '), headerTextMaxW, 3)
    : [];

  const headerLeftH =
    54 +
    taglineLines.length * 26 +
    (addressLines.length > 0 ? 8 + addressLines.length * 24 : 0) +
    (contactLines.length > 0 ? 8 + contactLines.length * 24 : 0);
  const headerContentH = Math.max(logoImg ? 124 : 112, headerLeftH, 138);
  const headerH = headerContentH + 64;

  // Client card height
  const clientLines: string[] = [];
  if (quote.customerReference.trim()) clientLines.push(`Ref.: ${quote.customerReference.trim()}`);
  const clientContact: string[] = [];
  if (quote.customerPhone.trim()) clientContact.push(`Tel/WA: ${quote.customerPhone.trim()}`);
  if (quote.customerEmail.trim()) clientContact.push(quote.customerEmail.trim());
  if (clientContact.length) clientLines.push(clientContact.join('  ·  '));
  const clientCardH = Math.max(118, 86 + clientLines.length * 28);

  // Measure item rows
  const showUnit = config.showUnitPrices;
  const colQtyW = 92;
  const colUnitW = showUnit ? 170 : 0;
  const colTotalW = 190;
  const colConceptW = contentW - colQtyW - colUnitW - colTotalW - 44;

  interface MeasuredRow {
    item: QuoteItemSnapshot;
    nameLines: string[];
    descLines: string[];
    rowH: number;
  }

  const measuredRows: MeasuredRow[] = quote.items.map((item) => {
    mCtx.font = `600 22px ${fontFamily}`;
    const nameLines = wrapText(mCtx, item.name || 'Producto / Servicio', colConceptW, 3);
    mCtx.font = `400 18px ${fontFamily}`;
    const descLines =
      config.showItemDescription && item.description?.trim()
        ? wrapText(mCtx, item.description.trim(), colConceptW, 3)
        : [];
    const textBlockH = nameLines.length * 28 + (descLines.length > 0 ? 6 + descLines.length * 23 : 0);
    const rowH = Math.max(58, textBlockH + 26);
    return { item, nameLines, descLines, rowH };
  });

  const tableHeaderH = 52;
  const tableRowsH =
    measuredRows.length > 0 ? measuredRows.reduce((acc, r) => acc + r.rowH, 0) : 76;

  // Totals block height
  const totalSummaryLines =
    1 + // subtotal
    (quote.discountAmount > 0 ? 1 : 0) +
    (quote.taxEnabled && quote.taxAmount > 0 ? 1 : 0);
  const totalsSectionH = Math.max(128, totalSummaryLines * 34 + 78);

  // Notes / Terms height
  const effectiveNotes = [quote.notes.trim(), config.defaultTerms.trim()]
    .filter(Boolean)
    .join('\n');
  mCtx.font = `400 19px ${fontFamily}`;
  const noteLines = effectiveNotes ? wrapText(mCtx, effectiveNotes, contentW - 48, 8) : [];
  const notesCardH = noteLines.length > 0 ? 66 + noteLines.length * 26 : 0;

  const signatureH = config.showSignatureBlock ? 102 : 0;
  const footerH = 88;

  const totalHeight =
    headerH +
    32 +
    clientCardH +
    28 +
    tableHeaderH +
    tableRowsH +
    28 +
    totalsSectionH +
    (notesCardH > 0 ? 24 + notesCardH : 0) +
    (signatureH > 0 ? 24 + signatureH : 0) +
    28 +
    footerH;

  // Create final canvas
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.ceil(totalHeight);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No fue posible crear el lienzo para la imagen de cotización.');
  }

  // Page background
  ctx.fillStyle = palette.pageBg;
  ctx.fillRect(0, 0, width, canvas.height);

  // Top header banner
  ctx.fillStyle = palette.headerBg;
  ctx.fillRect(0, 0, width, headerH);

  // Accent bar at very top
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, width, 10);

  // Subtle decorative glow in cyberpunk theme
  if (config.theme === 'cyberpunk-oscuro') {
    const grad = ctx.createLinearGradient(0, 0, width, headerH);
    grad.addColorStop(0, 'rgba(255, 46, 76, 0.22)');
    grad.addColorStop(0.55, 'rgba(255, 46, 76, 0.04)');
    grad.addColorStop(1, 'rgba(56, 232, 255, 0.14)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 10, width, headerH - 10);
  }

  // Header left: Logo + Business info
  let leftX = padX;
  const headerTopY = 38;

  if (logoImg) {
    const boxSize = 108;
    drawRoundedRect(ctx, leftX, headerTopY, boxSize, boxSize, 18);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.fill();

    const ratio = Math.min((boxSize - 16) / logoImg.width, (boxSize - 16) / logoImg.height);
    const drawW = logoImg.width * ratio;
    const drawH = logoImg.height * ratio;
    ctx.drawImage(
      logoImg,
      leftX + (boxSize - drawW) / 2,
      headerTopY + (boxSize - drawH) / 2,
      drawW,
      drawH,
    );
    leftX += boxSize + 24;
  }

  let curY = headerTopY + 34;
  ctx.fillStyle = palette.headerText;
  ctx.font = `800 36px ${fontFamily}`;
  ctx.textAlign = 'left';
  ctx.fillText(resolvedBusinessName.slice(0, 34), leftX, curY);

  if (taglineLines.length > 0) {
    curY += 30;
    ctx.fillStyle = palette.headerSubtext;
    ctx.font = `500 20px ${fontFamily}`;
    for (const line of taglineLines) {
      ctx.fillText(line, leftX, curY);
      curY += 26;
    }
  }

  if (addressLines.length > 0) {
    curY += taglineLines.length > 0 ? 4 : 26;
    ctx.fillStyle = palette.headerSubtext;
    ctx.font = `400 18px ${fontFamily}`;
    for (const line of addressLines) {
      ctx.fillText(line, leftX, curY);
      curY += 24;
    }
  }

  if (contactLines.length > 0) {
    curY += 4;
    ctx.fillStyle = palette.headerSubtext;
    ctx.font = `400 18px ${fontFamily}`;
    for (const line of contactLines) {
      ctx.fillText(line, leftX, curY);
      curY += 24;
    }
  }

  // Header right: Quote title, Folio, Date, Validity badge
  const rightX = width - padX;
  ctx.textAlign = 'right';
  ctx.fillStyle = accent;
  ctx.font = `800 22px ${fontFamily}`;
  ctx.fillText((config.headerTitle.trim() || 'COTIZACIÓN').toUpperCase(), rightX, headerTopY + 26);

  ctx.fillStyle = palette.headerText;
  ctx.font = `800 34px ${fontFamily}`;
  ctx.fillText(quote.folio || 'COT-001', rightX, headerTopY + 66);

  ctx.fillStyle = palette.headerSubtext;
  ctx.font = `500 18px ${fontFamily}`;
  ctx.fillText(`Fecha: ${formatDateShortEs(quote.date)}`, rightX, headerTopY + 98);

  if (config.showValidityBadge && quote.validUntil) {
    const badgeLabel = `Vigente hasta ${formatDateShortEs(quote.validUntil)}`;
    ctx.font = `700 16px ${fontFamily}`;
    const tw = ctx.measureText(badgeLabel).width + 26;
    const bx = rightX - tw;
    const by = headerTopY + 112;
    drawRoundedRect(ctx, bx, by, tw, 32, 8);
    ctx.fillStyle = palette.badgeBg;
    ctx.fill();
    ctx.fillStyle = palette.badgeText;
    ctx.textAlign = 'center';
    ctx.fillText(badgeLabel, bx + tw / 2, by + 21);
  }

  // Move below header
  let y = headerH + 32;

  // Client Info Card
  drawRoundedRect(ctx, padX, y, contentW, clientCardH, 16);
  ctx.fillStyle = palette.cardBg;
  ctx.fill();
  ctx.strokeStyle = palette.cardBorder;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Accent left stripe on client card
  drawRoundedRect(ctx, padX, y, 7, clientCardH, 4);
  ctx.fillStyle = accent;
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.fillStyle = accent;
  ctx.font = `700 15px ${fontFamily}`;
  ctx.fillText('COTIZADO PARA', padX + 28, y + 30);

  ctx.fillStyle = palette.textPrimary;
  ctx.font = `700 26px ${fontFamily}`;
  ctx.fillText(
    (quote.customerName.trim() || 'Cliente General').slice(0, 56),
    padX + 28,
    y + 64,
  );

  // Branch & status pill on top right of client card
  ctx.textAlign = 'right';
  ctx.fillStyle = palette.textMuted;
  ctx.font = `600 16px ${fontFamily}`;
  const metaRight = [quote.branchName.trim(), QUOTE_STATUS_LABELS[quote.status]]
    .filter(Boolean)
    .join(' · ');
  ctx.fillText(metaRight, padX + contentW - 24, y + 32);

  ctx.textAlign = 'left';
  ctx.fillStyle = palette.textMuted;
  ctx.font = `500 19px ${fontFamily}`;
  let cy = y + 96;
  for (const cLine of clientLines) {
    ctx.fillText(cLine.slice(0, 82), padX + 28, cy);
    cy += 28;
  }

  y += clientCardH + 28;

  // Items Table Container
  const tableTotalH = tableHeaderH + tableRowsH;
  drawRoundedRect(ctx, padX, y, contentW, tableTotalH, 16);
  ctx.fillStyle = palette.cardBg;
  ctx.fill();
  ctx.strokeStyle = palette.cardBorder;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Table Header Bar
  ctx.save();
  drawRoundedRect(ctx, padX, y, contentW, tableHeaderH, 16);
  ctx.clip();
  ctx.fillStyle = palette.tableHeaderBg;
  ctx.fillRect(padX, y, contentW, tableHeaderH);
  ctx.restore();

  const colQtyX = padX + 22;
  const colConceptX = padX + colQtyW + 14;
  const colUnitRightX = padX + contentW - colTotalW - 22;
  const colTotalRightX = padX + contentW - 24;

  ctx.fillStyle = palette.tableHeaderText;
  ctx.font = `700 16px ${fontFamily}`;
  ctx.textAlign = 'left';
  ctx.fillText('CANT.', colQtyX, y + 32);
  ctx.fillText('PRODUCTO / SERVICIO', colConceptX, y + 32);
  ctx.textAlign = 'right';
  if (showUnit) {
    ctx.fillText('P. UNITARIO', colUnitRightX, y + 32);
  }
  ctx.fillText('IMPORTE', colTotalRightX, y + 32);

  let rowY = y + tableHeaderH;
  if (measuredRows.length === 0) {
    ctx.fillStyle = palette.textMuted;
    ctx.font = `500 20px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.fillText('Agrega productos o servicios para visualizar el desglose', width / 2, rowY + 46);
  } else {
    measuredRows.forEach((row, idx) => {
      if (idx % 2 === 1) {
        ctx.fillStyle = palette.rowAltBg;
        ctx.fillRect(padX + 1, rowY, contentW - 2, row.rowH);
      }

      if (idx > 0) {
        ctx.strokeStyle = palette.divider;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padX + 16, rowY);
        ctx.lineTo(padX + contentW - 16, rowY);
        ctx.stroke();
      }

      const baseTextY = rowY + 33;

      // Qty badge
      ctx.textAlign = 'left';
      ctx.fillStyle = accent;
      ctx.font = `700 21px ${fontFamily}`;
      ctx.fillText(formatQty(row.item.qty), colQtyX, baseTextY);

      // Name & description
      ctx.fillStyle = palette.textPrimary;
      ctx.font = `600 22px ${fontFamily}`;
      let ly = baseTextY;
      for (const line of row.nameLines) {
        ctx.fillText(line, colConceptX, ly);
        ly += 28;
      }

      if (row.descLines.length > 0) {
        ly += 2;
        ctx.fillStyle = palette.textMuted;
        ctx.font = `400 18px ${fontFamily}`;
        for (const dLine of row.descLines) {
          ctx.fillText(dLine, colConceptX, ly);
          ly += 23;
        }
      }

      // Unit price & total
      ctx.textAlign = 'right';
      if (showUnit) {
        ctx.fillStyle = palette.textMuted;
        ctx.font = `500 20px ${fontFamily}`;
        ctx.fillText(formatCurrency(row.item.unitPrice), colUnitRightX, baseTextY);
      }

      ctx.fillStyle = palette.textPrimary;
      ctx.font = `700 22px ${fontFamily}`;
      ctx.fillText(formatCurrency(row.item.lineTotal), colTotalRightX, baseTextY);

      rowY += row.rowH;
    });
  }

  y += tableTotalH + 28;

  // Totals Section (Right-aligned summary box)
  const totalsW = 470;
  const totalsX = padX + contentW - totalsW;

  // Left side quick item count summary
  ctx.textAlign = 'left';
  ctx.fillStyle = palette.textMuted;
  ctx.font = `600 18px ${fontFamily}`;
  const totalPieces = quote.items.reduce((acc, it) => acc + it.qty, 0);
  ctx.fillText(
    `${quote.items.length} ${quote.items.length === 1 ? 'concepto' : 'conceptos'} · ${formatQty(totalPieces)} ${
      totalPieces === 1 ? 'unidad' : 'unidades'
    }`,
    padX + 6,
    y + 34,
  );
  ctx.font = `400 16px ${fontFamily}`;
  ctx.fillText('Precios expresados en moneda local vigente.', padX + 6, y + 62);

  // Breakdown rows
  let ty = y + 26;
  ctx.font = `500 21px ${fontFamily}`;
  ctx.fillStyle = palette.textMuted;
  ctx.textAlign = 'left';
  ctx.fillText('Subtotal', totalsX + 18, ty);
  ctx.textAlign = 'right';
  ctx.fillStyle = palette.textPrimary;
  ctx.fillText(formatCurrency(quote.subtotal), totalsX + totalsW - 18, ty);
  ty += 34;

  if (quote.discountAmount > 0) {
    ctx.fillStyle = palette.textMuted;
    ctx.textAlign = 'left';
    const discLabel =
      quote.discountType === 'percent' ? `Descuento (${quote.discountValue}%)` : 'Descuento';
    ctx.fillText(discLabel, totalsX + 18, ty);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#EF4444';
    ctx.fillText(`-${formatCurrency(quote.discountAmount)}`, totalsX + totalsW - 18, ty);
    ty += 34;
  }

  if (quote.taxEnabled && quote.taxAmount > 0) {
    ctx.fillStyle = palette.textMuted;
    ctx.textAlign = 'left';
    ctx.fillText(
      `IVA (${quote.taxRate}%${quote.taxIncluded ? ' incl.' : ''})`,
      totalsX + 18,
      ty,
    );
    ctx.textAlign = 'right';
    ctx.fillStyle = palette.textPrimary;
    ctx.fillText(formatCurrency(quote.taxAmount), totalsX + totalsW - 18, ty);
    ty += 34;
  }

  // Grand Total Pill Box
  const grandBoxY = ty - 6;
  const grandBoxH = 68;
  drawRoundedRect(ctx, totalsX, grandBoxY, totalsW, grandBoxH, 14);
  ctx.fillStyle = palette.totalBoxBg;
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.fillStyle = palette.totalBoxText;
  ctx.font = `700 22px ${fontFamily}`;
  ctx.fillText('TOTAL COTIZADO', totalsX + 22, grandBoxY + 42);

  ctx.textAlign = 'right';
  ctx.font = `800 32px ${fontFamily}`;
  ctx.fillText(formatCurrency(quote.total), totalsX + totalsW - 22, grandBoxY + 44);

  y += totalsSectionH;

  // Notes & Terms Box
  if (notesCardH > 0) {
    y += 24;
    drawRoundedRect(ctx, padX, y, contentW, notesCardH, 14);
    ctx.fillStyle = palette.cardBg;
    ctx.fill();
    ctx.strokeStyle = palette.cardBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = accent;
    ctx.font = `700 16px ${fontFamily}`;
    ctx.fillText((config.footerTitle.trim() || 'CONDICIONES Y VIGENCIA').toUpperCase(), padX + 24, y + 32);

    ctx.fillStyle = palette.textMuted;
    ctx.font = `400 19px ${fontFamily}`;
    let ny = y + 60;
    for (const line of noteLines) {
      ctx.fillText(line, padX + 24, ny);
      ny += 26;
    }
    y += notesCardH;
  }

  // Optional Acceptance Signature Block
  if (signatureH > 0) {
    y += 24;
    const sigBoxW = (contentW - 40) / 2;
    ctx.strokeStyle = palette.divider;
    ctx.lineWidth = 1.5;

    ctx.beginPath();
    ctx.moveTo(padX + 20, y + 58);
    ctx.lineTo(padX + sigBoxW - 20, y + 58);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(padX + sigBoxW + 60, y + 58);
    ctx.lineTo(padX + contentW - 20, y + 58);
    ctx.stroke();

    ctx.fillStyle = palette.textMuted;
    ctx.font = `600 16px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.fillText(`Elaboró · ${resolvedBusinessName}`, padX + sigBoxW / 2, y + 84);
    ctx.fillText('Aceptación del Cliente (Nombre y Firma)', padX + sigBoxW + 40 + sigBoxW / 2, y + 84);
    y += signatureH;
  }

  // Footer
  y += 28;
  ctx.strokeStyle = palette.divider;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = palette.textPrimary;
  ctx.font = `700 20px ${fontFamily}`;
  ctx.fillText(
    config.footerMessage.trim() || '¡Gracias por tu preferencia! Quedamos a tus órdenes.',
    width / 2,
    y + 38,
  );

  ctx.fillStyle = palette.textMuted;
  ctx.font = `500 15px ${fontFamily}`;
  ctx.fillText(
    `${resolvedBusinessName} · Cotización ${quote.folio} · Documento informativo no fiscal`,
    width / 2,
    y + 66,
  );

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result) resolve(result);
      else reject(new Error('No se pudo exportar la imagen PNG.'));
    }, 'image/png');
  });

  return {
    blob,
    dataUrl,
    width: canvas.width,
    height: canvas.height,
  };
}

export async function copyQuoteImageToClipboard(blob: Blob): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof navigator.clipboard.write !== 'function' ||
    typeof ClipboardItem === 'undefined'
  ) {
    return false;
  }
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        'image/png': blob,
      }),
    ]);
    return true;
  } catch {
    return false;
  }
}

export function downloadQuoteImage(blob: Blob, folio: string): void {
  const safeName = (folio || 'cotizacion').replace(/[^a-zA-Z0-9_-]/g, '_');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Cotizacion_${safeName}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function buildQuoteWhatsAppText(
  quote: QuotePreviewPayload,
  businessName: string,
  footerMessage?: string,
): string {
  const lines: string[] = [];
  lines.push(`*COTIZACIÓN ${quote.folio}* — ${businessName}`);
  lines.push(`Fecha: ${formatDateShortEs(quote.date)} | Vigencia: ${formatDateShortEs(quote.validUntil)}`);
  if (quote.customerName.trim()) {
    lines.push(`Cliente: *${quote.customerName.trim()}*`);
  }
  if (quote.customerReference.trim()) {
    lines.push(`Referencia: ${quote.customerReference.trim()}`);
  }
  lines.push('');
  lines.push('*Detalle:*');
  quote.items.forEach((item) => {
    const qtyStr = formatQty(item.qty);
    lines.push(`• ${qtyStr}x ${item.name} — ${formatCurrency(item.lineTotal)}`);
    if (item.description?.trim()) {
      lines.push(`   _${item.description.trim()}_`);
    }
  });
  lines.push('');
  if (quote.discountAmount > 0 || (quote.taxEnabled && quote.taxAmount > 0)) {
    lines.push(`Subtotal: ${formatCurrency(quote.subtotal)}`);
  }
  if (quote.discountAmount > 0) {
    lines.push(`Descuento: -${formatCurrency(quote.discountAmount)}`);
  }
  if (quote.taxEnabled && quote.taxAmount > 0) {
    lines.push(`IVA (${quote.taxRate}%${quote.taxIncluded ? ' incl.' : ''}): ${formatCurrency(quote.taxAmount)}`);
  }
  lines.push(`*TOTAL COTIZADO: ${formatCurrency(quote.total)}*`);
  if (quote.notes.trim()) {
    lines.push('');
    lines.push(`Notas: ${quote.notes.trim()}`);
  }
  if (footerMessage?.trim()) {
    lines.push('');
    lines.push(footerMessage.trim());
  }
  return lines.join('\n');
}

export async function resizeLogoFileToDataUrl(file: File, maxDim = 340): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagen no compatible.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No se pudo procesar el logotipo.'));
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const pngUrl = canvas.toDataURL('image/png');
        if (pngUrl.length <= 210_000) {
          resolve(pngUrl);
        } else {
          resolve(canvas.toDataURL('image/jpeg', 0.86));
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
