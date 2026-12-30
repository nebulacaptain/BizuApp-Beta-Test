import type {
  CashMovementRecord,
  DailyCut,
  DaySummary,
  ExpenseRecord,
  ShiftSummary,
  TicketWidth,
} from '../types/bizu';
import { PAYMENT_METHOD_LABELS } from '../types/bizu';
import {
  DEFAULT_TICKET_CUSTOMIZATION,
  type TicketCustomization,
  type TicketFontSize,
  type TicketSeparatorStyle,
} from './appPreferences';
import {
  formatCurrency,
  formatDateShortEs,
  formatSignedCurrency,
} from './calculations';
import { buildTicketOutflowItems } from '../components/ThermalTicket';
import type { CustomerReceiptData } from '../components/CustomerSaleTicket';

export interface RenderedTicketImage {
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
}

export interface CopyTicketImageResult {
  status: 'copied' | 'downloaded';
}

const MONO_FONT =
  '"JetBrains Mono", "Cascadia Mono", Consolas, "Courier New", ui-monospace, monospace';

const hasAmount = (v: number) => Math.abs(v) >= 0.005;

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function getMetrics(width: TicketWidth, size: TicketFontSize) {
  const is58 = width === '58mm';
  const paperW = is58 ? 256 : 336;
  const padX = is58 ? 14 : 18;
  const padY = 18;
  const baseFont =
    size === 'compact'
      ? is58
        ? 10.5
        : 11.5
      : size === 'large'
        ? is58
          ? 12.5
          : 13.5
        : is58
          ? 11.5
          : 12.5;
  const smallFont = Math.max(10, baseFont - 0.5);
  const titleFont = baseFont + 2.5;
  const totalFont = baseFont + 1.5;
  const lineH = Math.round(baseFont * 1.42);
  const smallLineH = Math.round(smallFont * 1.38);

  return {
    paperW,
    padX,
    padY,
    contentW: paperW - padX * 2,
    baseFont,
    smallFont,
    titleFont,
    totalFont,
    lineH,
    smallLineH,
  };
}

type DrawOp =
  | {
      kind: 'text';
      text: string;
      fontSize: number;
      lineHeight: number;
      bold?: boolean;
      italic?: boolean;
      alpha?: number;
      align: 'left' | 'center' | 'right';
      indent?: number;
    }
  | {
      kind: 'row';
      left: string;
      right: string;
      fontSize: number;
      lineHeight: number;
      bold?: boolean;
      alpha?: number;
      indent?: number;
    }
  | {
      kind: 'divider';
      style: TicketSeparatorStyle;
    }
  | {
      kind: 'spacer';
      height: number;
    }
  | {
      kind: 'image';
      img: HTMLImageElement;
      height: number;
      align: 'left' | 'center' | 'right';
      grayscale?: boolean;
      opacity?: number;
      maxWidthRatio?: number;
    }
  | {
      kind: 'signature';
      label: string;
      fontSize: number;
    }
  | {
      kind: 'wifiBox';
      network: string;
      password: string;
      fontSize: number;
      lineHeight: number;
    };

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  font: string,
): string[] {
  ctx.font = font;
  const paragraphs = text.split('\n');
  const result: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;
    const words = trimmed.split(/\s+/);
    let current = '';

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) result.push(current);
        if (ctx.measureText(word).width <= maxWidth) {
          current = word;
        } else {
          // Hard-split very long unbroken tokens
          let piece = '';
          for (const ch of word) {
            if (ctx.measureText(piece + ch).width > maxWidth && piece) {
              result.push(piece);
              piece = ch;
            } else {
              piece += ch;
            }
          }
          current = piece;
        }
      }
    }
    if (current) result.push(current);
  }
  return result.length > 0 ? result : [''];
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  font: string,
): string {
  ctx.font = font;
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = '…';
  let out = text;
  while (out.length > 1 && ctx.measureText(out + ellipsis).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}${ellipsis}`;
}

function makeFont(size: number, bold = false, italic = false): string {
  const style = italic ? 'italic ' : '';
  const weight = bold ? '700 ' : '500 ';
  return `${style}${weight}${size}px ${MONO_FONT}`;
}

interface FreeLogoLayer {
  img: HTMLImageElement;
  height: number;
  opacity: number;
  xPercent: number;
  yPercent: number;
}

function renderOpsToPng(
  ops: DrawOp[],
  paperW: number,
  padX: number,
  padY: number,
  backgroundLogo?: FreeLogoLayer | null,
): Promise<RenderedTicketImage> {
  const contentW = paperW - padX * 2;
  const dpr = 2;

  // Measure total height using an offscreen measurement context
  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) {
    return Promise.reject(new Error('No se pudo inicializar el lienzo de imagen.'));
  }

  let totalH = padY * 2;
  for (const op of ops) {
    switch (op.kind) {
      case 'text': {
        const font = makeFont(op.fontSize, op.bold, op.italic);
        const lines = wrapTextLines(mctx, op.text, contentW - (op.indent ?? 0), font);
        totalH += lines.length * op.lineHeight;
        break;
      }
      case 'row': {
        totalH += op.lineHeight;
        break;
      }
      case 'divider': {
        totalH += 12;
        break;
      }
      case 'spacer': {
        totalH += op.height;
        break;
      }
      case 'image': {
        const maxW = contentW * (op.maxWidthRatio ?? 0.94);
        const ratio = op.img.naturalWidth > 0 ? op.img.naturalWidth / op.img.naturalHeight : 1;
        let drawH = op.height;
        const drawW = drawH * ratio;
        if (drawW > maxW) {
          drawH = maxW / ratio;
        }
        totalH += drawH + 8;
        break;
      }
      case 'signature': {
        totalH += 44 + Math.round(op.fontSize * 1.6);
        break;
      }
      case 'wifiBox': {
        const linesCount = op.password ? 3 : 2;
        totalH += linesCount * op.lineHeight + 18;
        break;
      }
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(paperW * dpr);
  canvas.height = Math.round(totalH * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return Promise.reject(new Error('No se pudo generar la imagen del ticket.'));
  }

  ctx.scale(dpr, dpr);

  // Crisp thermal white paper background + subtle outer edge
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, paperW, totalH);
  ctx.strokeStyle = 'rgba(0,0,0,0.16)';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, paperW - 1, totalH - 1);

  // Optional free-positioned / watermark logo behind ticket foreground content
  if (backgroundLogo) {
    const ratio =
      backgroundLogo.img.naturalWidth > 0 && backgroundLogo.img.naturalHeight > 0
        ? backgroundLogo.img.naturalWidth / backgroundLogo.img.naturalHeight
        : 1;
    const maxW = paperW * 0.96;
    let drawH = backgroundLogo.height;
    let drawW = drawH * ratio;
    if (drawW > maxW) {
      drawW = maxW;
      drawH = drawW / ratio;
    }
    const centerX = (paperW * Math.min(100, Math.max(0, backgroundLogo.xPercent))) / 100;
    const centerY = (totalH * Math.min(100, Math.max(0, backgroundLogo.yPercent))) / 100;
    ctx.save();
    ctx.beginPath();
    ctx.rect(1, 1, paperW - 2, totalH - 2);
    ctx.clip();
    ctx.globalAlpha = Math.min(1, Math.max(0.05, backgroundLogo.opacity));
    ctx.filter = 'grayscale(100%) contrast(125%)';
    ctx.drawImage(backgroundLogo.img, centerX - drawW / 2, centerY - drawH / 2, drawW, drawH);
    ctx.restore();
  }

  ctx.textBaseline = 'top';
  let y = padY;

  for (const op of ops) {
    switch (op.kind) {
      case 'text': {
        const font = makeFont(op.fontSize, op.bold, op.italic);
        const indent = op.indent ?? 0;
        const lines = wrapTextLines(ctx, op.text, contentW - indent, font);
        ctx.font = font;
        ctx.fillStyle = '#000000';
        ctx.textAlign = op.align;
        const x =
          op.align === 'center'
            ? paperW / 2
            : op.align === 'right'
              ? paperW - padX
              : padX + indent;
        for (const line of lines) {
          ctx.fillText(line, x, y);
          y += op.lineHeight;
        }
        break;
      }
      case 'row': {
        const font = makeFont(op.fontSize, op.bold, false);
        const indent = op.indent ?? 0;
        ctx.font = font;
        ctx.fillStyle = '#000000';

        const rightW = ctx.measureText(op.right).width;
        const gap = 8;
        const maxLeftW = Math.max(40, contentW - indent - rightW - gap);
        const leftTxt = truncateText(ctx, op.left, maxLeftW, font);

        ctx.textAlign = 'left';
        ctx.fillText(leftTxt, padX + indent, y);
        ctx.textAlign = 'right';
        ctx.fillText(op.right, paperW - padX, y);
        y += op.lineHeight;
        break;
      }
      case 'divider': {
        const lineY = Math.round(y + 6) + 0.5;
        ctx.save();
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 1;
        if (op.style === 'dashed') {
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(padX, lineY);
          ctx.lineTo(paperW - padX, lineY);
          ctx.stroke();
        } else if (op.style === 'dotted') {
          ctx.setLineDash([1.5, 2.5]);
          ctx.beginPath();
          ctx.moveTo(padX, lineY);
          ctx.lineTo(paperW - padX, lineY);
          ctx.stroke();
        } else if (op.style === 'double') {
          ctx.beginPath();
          ctx.moveTo(padX, lineY - 1.5);
          ctx.lineTo(paperW - padX, lineY - 1.5);
          ctx.moveTo(padX, lineY + 1.5);
          ctx.lineTo(paperW - padX, lineY + 1.5);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(padX, lineY);
          ctx.lineTo(paperW - padX, lineY);
          ctx.stroke();
        }
        ctx.restore();
        y += 12;
        break;
      }
      case 'spacer': {
        y += op.height;
        break;
      }
      case 'image': {
        const maxW = contentW * (op.maxWidthRatio ?? 0.94);
        const ratio = op.img.naturalWidth > 0 ? op.img.naturalWidth / op.img.naturalHeight : 1;
        let drawH = op.height;
        let drawW = drawH * ratio;
        if (drawW > maxW) {
          drawW = maxW;
          drawH = drawW / ratio;
        }
        const drawX =
          op.align === 'left'
            ? padX
            : op.align === 'right'
              ? paperW - padX - drawW
              : (paperW - drawW) / 2;
        ctx.save();
        if (typeof op.opacity === 'number') {
          ctx.globalAlpha = Math.min(1, Math.max(0.05, op.opacity));
        }
        if (op.grayscale) {
          ctx.filter = 'grayscale(100%) contrast(125%)';
        }
        ctx.drawImage(op.img, drawX, y, drawW, drawH);
        ctx.restore();
        y += drawH + 8;
        break;
      }
      case 'signature': {
        const lineY = Math.round(y + 34) + 0.5;
        ctx.save();
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padX, lineY);
        ctx.lineTo(paperW - padX, lineY);
        ctx.stroke();
        ctx.restore();

        ctx.font = makeFont(op.fontSize, false);
        ctx.fillStyle = 'rgba(0,0,0,0.9)';
        ctx.textAlign = 'center';
        ctx.fillText(op.label, paperW / 2, lineY + 6);
        y += 44 + Math.round(op.fontSize * 1.6);
        break;
      }
      case 'wifiBox': {
        const linesCount = op.password ? 3 : 2;
        const boxH = linesCount * op.lineHeight + 12;
        ctx.save();
        ctx.strokeStyle = 'rgba(0,0,0,0.75)';
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1;
        ctx.strokeRect(padX + 2.5, y + 2.5, contentW - 5, boxH);
        ctx.restore();

        let innerY = y + 8;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#000000';
        ctx.font = makeFont(op.fontSize, true);
        ctx.fillText('WI-FI GRATIS', paperW / 2, innerY);
        innerY += op.lineHeight;

        ctx.font = makeFont(op.fontSize, false);
        ctx.fillText(`Red: ${op.network}`, paperW / 2, innerY);
        innerY += op.lineHeight;
        if (op.password) {
          ctx.fillText(`Clave: ${op.password}`, paperW / 2, innerY);
        }
        y += boxH + 6;
        break;
      }
    }
  }

  const dataUrl = canvas.toDataURL('image/png');
  return new Promise<RenderedTicketImage>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('No se pudo exportar la imagen PNG del ticket.'));
        return;
      }
      resolve({
        blob,
        dataUrl,
        width: canvas.width,
        height: canvas.height,
      });
    }, 'image/png');
  });
}

function pushShiftOps(
  ops: DrawOp[],
  shift: ShiftSummary,
  divider: TicketSeparatorStyle,
  baseFont: number,
  lineH: number,
): void {
  const hasActivity =
    hasAmount(shift.openingFund) ||
    hasAmount(shift.totalSales) ||
    hasAmount(shift.cashEntries) ||
    hasAmount(shift.totalOutflows) ||
    shift.counted;

  if (!hasActivity) return;

  const diffLabel =
    Math.abs(shift.difference) < 0.005
      ? 'OK ($0.00)'
      : `${shift.difference > 0 ? 'SOB ' : 'FAL '}${formatSignedCurrency(shift.difference)}`;

  ops.push({
    kind: 'text',
    text: `TURNO ${shift.shift} ${shift.shift === '1' ? '(MATUTINO)' : '(VESPERTINO)'}`,
    fontSize: baseFont,
    lineHeight: lineH,
    bold: true,
    align: 'left',
  });
  ops.push({
    kind: 'text',
    text: `Resp: ${shift.managerName || 'Sin asignar'}`,
    fontSize: baseFont,
    lineHeight: lineH,
    align: 'left',
  });

  if (hasAmount(shift.openingFund)) {
    ops.push({ kind: 'row', left: 'Fondo inicial', right: formatCurrency(shift.openingFund), fontSize: baseFont, lineHeight: lineH });
  }
  if (hasAmount(shift.cashSales)) {
    ops.push({ kind: 'row', left: 'Vta Efectivo', right: formatCurrency(shift.cashSales), fontSize: baseFont, lineHeight: lineH });
  }
  if (hasAmount(shift.cardSales)) {
    ops.push({ kind: 'row', left: 'Vta Tarjeta', right: formatCurrency(shift.cardSales), fontSize: baseFont, lineHeight: lineH });
  }
  if (hasAmount(shift.transferSales)) {
    ops.push({ kind: 'row', left: 'Vta Transfer.', right: formatCurrency(shift.transferSales), fontSize: baseFont, lineHeight: lineH });
  }
  if (hasAmount(shift.couponSales)) {
    ops.push({ kind: 'row', left: 'Vta Cupon', right: formatCurrency(shift.couponSales), fontSize: baseFont, lineHeight: lineH });
  }
  if (hasAmount(shift.otherSales)) {
    ops.push({ kind: 'row', left: 'Vta Otros', right: formatCurrency(shift.otherSales), fontSize: baseFont, lineHeight: lineH });
  }
  if (hasAmount(shift.totalSales)) {
    ops.push({ kind: 'row', left: `Total Vtas T${shift.shift}`, right: formatCurrency(shift.totalSales), fontSize: baseFont, lineHeight: lineH, bold: true });
  }
  if (hasAmount(shift.cashEntries)) {
    ops.push({ kind: 'row', left: '(+) Entradas/Rep', right: formatCurrency(shift.cashEntries), fontSize: baseFont, lineHeight: lineH });
  }
  if (hasAmount(shift.expenses)) {
    ops.push({ kind: 'row', left: '(-) Compras caja', right: formatCurrency(shift.expenses), fontSize: baseFont, lineHeight: lineH });
  }
  if (hasAmount(shift.withdrawals)) {
    ops.push({ kind: 'row', left: '(-) Retiros', right: formatCurrency(shift.withdrawals), fontSize: baseFont, lineHeight: lineH });
  }
  if (hasAmount(shift.deposits)) {
    ops.push({ kind: 'row', left: '(-) Depositos', right: formatCurrency(shift.deposits), fontSize: baseFont, lineHeight: lineH });
  }
  if (hasAmount(shift.expectedCash) || shift.counted) {
    ops.push({ kind: 'row', left: 'Efvo Teorico', right: formatCurrency(shift.expectedCash), fontSize: baseFont, lineHeight: lineH, bold: true });
  }
  if (shift.counted) {
    ops.push({ kind: 'row', left: 'Caja Real', right: formatCurrency(shift.actualCash), fontSize: baseFont, lineHeight: lineH });
    ops.push({ kind: 'row', left: 'Diferencia', right: diffLabel, fontSize: baseFont, lineHeight: lineH, bold: true });
  }

  ops.push({ kind: 'divider', style: divider });
}

export async function renderClosingThermalTicketPng(params: {
  cut: DailyCut;
  summary: DaySummary;
  expenses: ExpenseRecord[];
  movements?: CashMovementRecord[];
  width: TicketWidth;
  includeExpensesDetail: boolean;
  config?: TicketCustomization;
}): Promise<RenderedTicketImage> {
  const {
    cut,
    summary,
    expenses,
    movements = [],
    width,
    includeExpensesDetail,
    config = DEFAULT_TICKET_CUSTOMIZATION,
  } = params;

  const m = getMetrics(width, config.fontSize);
  const align: 'left' | 'center' = config.headerAlign === 'left' ? 'left' : 'center';
  const logoAlign: 'left' | 'center' | 'right' =
    config.logoAlign ?? (config.headerAlign === 'left' ? 'left' : 'center');

  const businessName = config.businessName.trim() || 'POS & DATA';
  const displayBizName = config.uppercaseBusinessName ? businessName.toUpperCase() : businessName;
  const cutTitle = config.cutTitle.trim() || 'CORTE DE CAJA DIARIO';
  const signatureLabel =
    config.cutSignatureLabel.trim() || `Firma de Conformidad · ${businessName}`;

  const ops: DrawOp[] = [];

  if (config.showLogo && config.logoDataUrl) {
    const logoImg = await loadImageElement(config.logoDataUrl);
    if (logoImg) {
      ops.push({
        kind: 'image',
        img: logoImg,
        height: Math.min(140, Math.max(24, config.logoHeightPx || 44)),
        align: logoAlign,
        grayscale: true,
        opacity: Math.min(100, Math.max(5, config.logoOpacity ?? 100)) / 100,
      });
    }
  }

  ops.push({
    kind: 'text',
    text: displayBizName,
    fontSize: m.titleFont,
    lineHeight: Math.round(m.titleFont * 1.35),
    bold: true,
    align,
  });

  if (config.subtitle.trim()) {
    ops.push({ kind: 'text', text: config.subtitle.trim(), fontSize: m.baseFont, lineHeight: m.lineH, alpha: 0.85, align });
  }
  ops.push({ kind: 'text', text: cutTitle, fontSize: m.baseFont, lineHeight: m.lineH, bold: true, align });
  if (config.showBranchName) {
    ops.push({ kind: 'text', text: `Sucursal: ${cut.branchName}`, fontSize: m.baseFont, lineHeight: m.lineH, align });
  }
  if (config.customAddress.trim()) {
    ops.push({ kind: 'text', text: config.customAddress.trim(), fontSize: m.baseFont, lineHeight: m.lineH, alpha: 0.85, align });
  }
  if (config.phone.trim()) {
    ops.push({ kind: 'text', text: config.phone.trim(), fontSize: m.baseFont, lineHeight: m.lineH, alpha: 0.85, align });
  }
  if (config.rfcOrTaxId.trim()) {
    ops.push({ kind: 'text', text: config.rfcOrTaxId.trim(), fontSize: m.baseFont, lineHeight: m.lineH, alpha: 0.85, align });
  }
  if (config.showDateTime) {
    ops.push({ kind: 'text', text: `Fecha: ${formatDateShortEs(cut.date)}`, fontSize: m.baseFont, lineHeight: m.lineH, align });
  }
  ops.push({
    kind: 'text',
    text: `Estado: ${cut.status === 'cerrado' ? 'CERRADO / VALIDADO' : 'ABIERTO (BORRADOR)'}`,
    fontSize: m.baseFont,
    lineHeight: m.lineH,
    align,
  });
  ops.push({ kind: 'divider', style: config.separatorStyle });

  // Shifts
  pushShiftOps(ops, summary.shift1, config.separatorStyle, m.baseFont, m.lineH);
  pushShiftOps(ops, summary.shift2, config.separatorStyle, m.baseFont, m.lineH);

  // Detalle de salidas (solo concepto y precio total)
  const outflowItems = buildTicketOutflowItems(expenses, movements);
  if (includeExpensesDetail && outflowItems.length > 0) {
    ops.push({
      kind: 'text',
      text: `DETALLE DE SALIDAS (${outflowItems.length})`,
      fontSize: m.baseFont,
      lineHeight: m.lineH,
      bold: true,
      align: 'left',
    });
    for (const item of outflowItems) {
      ops.push({
        kind: 'row',
        left: item.concept,
        right: formatCurrency(item.amount),
        fontSize: m.baseFont,
        lineHeight: m.lineH,
      });
    }
    ops.push({ kind: 'divider', style: config.separatorStyle });
  }

  // Resumen consolidado
  const totalWithdrawalsAndDeposits = summary.totalWithdrawals + summary.totalDeposits;
  const anyCounted = summary.shift1.counted || summary.shift2.counted;
  const hasSummaryRows =
    summary.totalOrderCount > 0 ||
    hasAmount(summary.totalSales) ||
    hasAmount(summary.totalCashEntries) ||
    hasAmount(summary.totalExpenses) ||
    hasAmount(totalWithdrawalsAndDeposits) ||
    anyCounted;

  ops.push({
    kind: 'text',
    text: 'RESUMEN CONSOLIDADO DEL DIA',
    fontSize: m.baseFont,
    lineHeight: m.lineH + 2,
    bold: true,
    align: 'center',
  });

  if (!hasSummaryRows) {
    ops.push({
      kind: 'text',
      text: 'Sin movimientos registrados',
      fontSize: m.baseFont,
      lineHeight: m.lineH,
      alpha: 0.75,
      align: 'center',
    });
  } else {
    if (summary.totalOrderCount > 0) {
      ops.push({ kind: 'row', left: 'Comandas totales', right: String(summary.totalOrderCount), fontSize: m.baseFont, lineHeight: m.lineH });
    }
    if (hasAmount(summary.totalCashSales)) {
      ops.push({ kind: 'row', left: 'Efvo T1 + T2', right: formatCurrency(summary.totalCashSales), fontSize: m.baseFont, lineHeight: m.lineH, bold: true });
    }
    if (hasAmount(summary.totalCardSales)) {
      ops.push({ kind: 'row', left: 'Tarjeta T1 + T2', right: formatCurrency(summary.totalCardSales), fontSize: m.baseFont, lineHeight: m.lineH });
    }
    if (hasAmount(summary.totalTransferSales)) {
      ops.push({ kind: 'row', left: 'Transfer. T1 + T2', right: formatCurrency(summary.totalTransferSales), fontSize: m.baseFont, lineHeight: m.lineH });
    }
    if (hasAmount(summary.totalCouponSales)) {
      ops.push({ kind: 'row', left: 'Cupon T1 + T2', right: formatCurrency(summary.totalCouponSales), fontSize: m.baseFont, lineHeight: m.lineH });
    }
    if (hasAmount(summary.totalOtherSales)) {
      ops.push({ kind: 'row', left: 'Otros T1 + T2', right: formatCurrency(summary.totalOtherSales), fontSize: m.baseFont, lineHeight: m.lineH });
    }
    if (hasAmount(summary.totalSales)) {
      ops.push({ kind: 'row', left: 'VENTA TOTAL DIA', right: formatCurrency(summary.totalSales), fontSize: m.baseFont, lineHeight: m.lineH, bold: true });
    }
    if (hasAmount(summary.totalCashEntries)) {
      ops.push({ kind: 'row', left: '(+) Entradas/Rep', right: formatCurrency(summary.totalCashEntries), fontSize: m.baseFont, lineHeight: m.lineH });
    }
    if (hasAmount(summary.totalExpenses)) {
      ops.push({ kind: 'row', left: 'COMPRAS TOTALES', right: formatCurrency(summary.totalExpenses), fontSize: m.baseFont, lineHeight: m.lineH, bold: true });
    }
    if (hasAmount(totalWithdrawalsAndDeposits)) {
      ops.push({ kind: 'row', left: 'Retiros + Depos.', right: formatCurrency(totalWithdrawalsAndDeposits), fontSize: m.baseFont, lineHeight: m.lineH });
    }
    if (anyCounted) {
      ops.push({
        kind: 'row',
        left: 'Dif. Neta Caja',
        right:
          Math.abs(summary.totalDifference) < 0.005
            ? 'OK ($0.00)'
            : formatSignedCurrency(summary.totalDifference),
        fontSize: m.baseFont,
        lineHeight: m.lineH,
        bold: true,
      });
    }
  }
  ops.push({ kind: 'divider', style: config.separatorStyle });

  if (cut.observations.trim()) {
    ops.push({ kind: 'text', text: 'OBSERVACIONES:', fontSize: m.baseFont, lineHeight: m.lineH, bold: true, align: 'left' });
    ops.push({ kind: 'text', text: cut.observations.trim(), fontSize: m.baseFont, lineHeight: m.lineH, align: 'left' });
    ops.push({ kind: 'divider', style: config.separatorStyle });
  }

  if (cut.status === 'cerrado') {
    ops.push({ kind: 'text', text: `Valido: ${cut.closedBy}`, fontSize: m.baseFont, lineHeight: m.lineH, align: 'left' });
    ops.push({ kind: 'text', text: `Cierre: ${cut.closedAt}`, fontSize: m.baseFont, lineHeight: m.lineH, align: 'left' });
  }

  if (config.showCutSignatureLine) {
    ops.push({ kind: 'signature', label: signatureLabel, fontSize: m.smallFont });
  }

  if (config.showAppBrandFooter) {
    ops.push({ kind: 'spacer', height: 6 });
    ops.push({
      kind: 'text',
      text: '*** FIN DEL CORTE · POS & DATA ***',
      fontSize: m.smallFont,
      lineHeight: m.smallLineH,
      alpha: 0.8,
      align: 'center',
    });
  }

  return renderOpsToPng(ops, m.paperW, m.padX, m.padY);
}

export async function renderCustomerSaleTicketPng(params: {
  receipt: CustomerReceiptData;
  width: TicketWidth;
  config?: TicketCustomization;
  enableSelfInvoiceQr?: boolean;
  selfInvoiceBaseUrl?: string;
  issuerFiscal?: {
    rfc?: string;
    name?: string;
    regimen?: string;
    cp?: string;
  };
}): Promise<RenderedTicketImage> {
  const {
    receipt,
    width,
    config = DEFAULT_TICKET_CUSTOMIZATION,
  } = params;

  const m = getMetrics(width, config.fontSize);
  const align: 'left' | 'center' = config.headerAlign === 'left' ? 'left' : 'center';
  const logoAlign: 'left' | 'center' | 'right' =
    config.logoAlign ?? (config.headerAlign === 'left' ? 'left' : 'center');

  const { metadata } = receipt;
  const businessName = config.businessName.trim() || 'POS & DATA';
  const displayBizName = config.uppercaseBusinessName ? businessName.toUpperCase() : businessName;
  const resolvedAddress =
    config.customAddress.trim() ||
    (config.showBranchAddress ? receipt.branchAddress?.trim() || '' : '');

  const ops: DrawOp[] = [];
  let backgroundLogo: FreeLogoLayer | null = null;
  const resolvedLogoHeight = Math.min(220, Math.max(24, config.logoHeightPx || 44));
  const resolvedLogoOpacity = Math.min(100, Math.max(5, config.logoOpacity ?? 100)) / 100;

  if (config.showLogo && config.logoDataUrl) {
    const logoImg = await loadImageElement(config.logoDataUrl);
    if (logoImg) {
      if ((config.logoPositionMode ?? 'header') === 'free') {
        backgroundLogo = {
          img: logoImg,
          height: resolvedLogoHeight,
          opacity: resolvedLogoOpacity,
          xPercent: Math.min(100, Math.max(0, config.logoPosXPercent ?? 50)),
          yPercent: Math.min(100, Math.max(0, config.logoPosYPercent ?? 35)),
        };
      } else {
        ops.push({
          kind: 'image',
          img: logoImg,
          height: resolvedLogoHeight,
          align: logoAlign,
          grayscale: true,
          opacity: resolvedLogoOpacity,
          maxWidthRatio: 0.94,
        });
      }
    }
  }

  ops.push({
    kind: 'text',
    text: displayBizName,
    fontSize: m.titleFont,
    lineHeight: Math.round(m.titleFont * 1.35),
    bold: true,
    align,
  });

  if (config.subtitle.trim()) {
    ops.push({ kind: 'text', text: config.subtitle.trim(), fontSize: m.smallFont, lineHeight: m.smallLineH, alpha: 0.85, align });
  }
  if (config.showBranchName && receipt.branchName.trim()) {
    ops.push({ kind: 'text', text: receipt.branchName.trim(), fontSize: m.baseFont, lineHeight: m.lineH, bold: true, align });
  }
  if (resolvedAddress) {
    ops.push({ kind: 'text', text: resolvedAddress, fontSize: m.smallFont, lineHeight: m.smallLineH, alpha: 0.85, align });
  }
  if (config.phone.trim()) {
    ops.push({ kind: 'text', text: config.phone.trim(), fontSize: m.smallFont, lineHeight: m.smallLineH, alpha: 0.85, align });
  }
  if (config.rfcOrTaxId.trim()) {
    ops.push({ kind: 'text', text: config.rfcOrTaxId.trim(), fontSize: m.smallFont, lineHeight: m.smallLineH, alpha: 0.85, align });
  }
  if (config.headerExtraLine.trim()) {
    ops.push({ kind: 'text', text: config.headerExtraLine.trim(), fontSize: m.smallFont, lineHeight: m.smallLineH, alpha: 0.85, align });
  }
  if (receipt.isPrecheck) {
    ops.push({ kind: 'spacer', height: 4 });
    ops.push({
      kind: 'text',
      text: 'PRECUENTA · NO ES COMPROBANTE DE PAGO',
      fontSize: m.smallFont,
      lineHeight: m.smallLineH,
      bold: true,
      align,
    });
  } else if (config.customerTitle.trim()) {
    ops.push({
      kind: 'text',
      text: config.customerTitle.trim(),
      fontSize: m.smallFont,
      lineHeight: m.smallLineH,
      bold: true,
      align,
    });
  }

  ops.push({ kind: 'divider', style: config.separatorStyle });

  // Sale metadata
  const showMetaSection =
    config.showFolioAndShift ||
    config.showDateTime ||
    (config.showCashierName && Boolean(receipt.cashierName?.trim())) ||
    Boolean(metadata.accountName?.trim()) ||
    Boolean(metadata.customerName?.trim());

  if (showMetaSection) {
    if (config.showFolioAndShift) {
      ops.push({
        kind: 'row',
        left: `Folio: ${receipt.folio}`,
        right: `Turno ${receipt.shift}`,
        fontSize: m.smallFont,
        lineHeight: m.smallLineH,
      });
    }
    if (config.showDateTime) {
      ops.push({
        kind: 'row',
        left: `Fecha: ${formatDateShortEs(receipt.date)}`,
        right: `Hora: ${receipt.time}`,
        fontSize: m.smallFont,
        lineHeight: m.smallLineH,
      });
    }
    if (metadata.accountName?.trim()) {
      ops.push({
        kind: 'text',
        text: `Cuenta: ${metadata.accountName.trim()}`,
        fontSize: m.smallFont,
        lineHeight: m.smallLineH,
        bold: true,
        align: 'left',
      });
    }
    if (metadata.customerName?.trim()) {
      ops.push({
        kind: 'text',
        text: `Cliente: ${metadata.customerName.trim()}`,
        fontSize: m.smallFont,
        lineHeight: m.smallLineH,
        align: 'left',
      });
    }
    if (config.showCashierName && receipt.cashierName?.trim()) {
      ops.push({
        kind: 'text',
        text: `Atendió: ${receipt.cashierName.trim()}`,
        fontSize: m.smallFont,
        lineHeight: m.smallLineH,
        align: 'left',
      });
    }
    ops.push({ kind: 'divider', style: config.separatorStyle });
  }

  // Items
  ops.push({
    kind: 'row',
    left: 'CANT / PRODUCTO',
    right: 'IMPORTE',
    fontSize: m.smallFont,
    lineHeight: m.smallLineH + 2,
    bold: true,
  });

  for (const item of metadata.items) {
    ops.push({
      kind: 'row',
      left: `${item.qty}x ${item.name}`,
      right: formatCurrency(item.lineTotal),
      fontSize: m.baseFont,
      lineHeight: m.lineH,
      bold: true,
    });
    if (config.showItemModifiers && item.modifiers && item.modifiers.length > 0) {
      for (const mod of item.modifiers) {
        ops.push({
          kind: 'row',
          left: `+ ${mod.optionName}`,
          right: mod.priceDelta > 0 ? `+${formatCurrency(mod.priceDelta * item.qty)}` : '',
          fontSize: m.smallFont,
          lineHeight: m.smallLineH,
          alpha: 0.85,
          indent: 10,
        });
      }
    }
    if (config.showItemNotes && item.note?.trim()) {
      ops.push({
        kind: 'text',
        text: `Nota: ${item.note.trim()}`,
        fontSize: m.smallFont,
        lineHeight: m.smallLineH,
        italic: true,
        alpha: 0.8,
        align: 'left',
        indent: 10,
      });
    }
  }

  ops.push({ kind: 'divider', style: config.separatorStyle });

  // Totals
  if (metadata.discountAmount > 0 || (metadata.taxAmount && metadata.taxAmount > 0)) {
    ops.push({
      kind: 'row',
      left: 'Subtotal',
      right: formatCurrency(metadata.subtotal),
      fontSize: m.smallFont,
      lineHeight: m.smallLineH,
    });
  }
  if (metadata.discountAmount > 0) {
    const discLabel =
      metadata.discountType === 'percent'
        ? `Descuento (${metadata.discountValue}%)`
        : 'Descuento';
    ops.push({
      kind: 'row',
      left: discLabel,
      right: `-${formatCurrency(metadata.discountAmount)}`,
      fontSize: m.smallFont,
      lineHeight: m.smallLineH,
    });
  }
  if (typeof metadata.taxAmount === 'number' && metadata.taxAmount > 0) {
    ops.push({
      kind: 'row',
      left: `IVA (${metadata.taxRate ?? 16}%${metadata.taxIncluded ? ' incl.' : ''})`,
      right: formatCurrency(metadata.taxAmount),
      fontSize: m.smallFont,
      lineHeight: m.smallLineH,
    });
  }
  ops.push({
    kind: 'row',
    left: receipt.isPrecheck ? 'TOTAL ESTIMADO' : 'TOTAL',
    right: formatCurrency(metadata.total),
    fontSize: m.totalFont,
    lineHeight: Math.round(m.totalFont * 1.4),
    bold: true,
  });

  ops.push({ kind: 'divider', style: config.separatorStyle });

  // Payment breakdown
  if (!receipt.isPrecheck && (config.showPaymentBreakdown || config.showCashAndChange)) {
    if (config.showPaymentBreakdown) {
      for (const p of metadata.paymentBreakdown) {
        ops.push({
          kind: 'row',
          left: `Pago: ${PAYMENT_METHOD_LABELS[p.method]}${p.detail ? ` (${p.detail})` : ''}`,
          right: formatCurrency(p.amount),
          fontSize: m.smallFont,
          lineHeight: m.smallLineH,
        });
      }
    }
    if (config.showCashAndChange && metadata.cashTendered > 0) {
      ops.push({
        kind: 'row',
        left: 'Efectivo recibido',
        right: formatCurrency(metadata.cashTendered),
        fontSize: m.smallFont,
        lineHeight: m.smallLineH,
      });
    }
    if (config.showCashAndChange && metadata.changeDue > 0) {
      ops.push({
        kind: 'row',
        left: 'CAMBIO',
        right: formatCurrency(metadata.changeDue),
        fontSize: m.smallFont,
        lineHeight: m.smallLineH,
        bold: true,
      });
    }
    ops.push({ kind: 'divider', style: config.separatorStyle });
  }

  // Footer
  if (config.footerThankYou.trim()) {
    ops.push({
      kind: 'text',
      text: config.footerThankYou.trim(),
      fontSize: m.smallFont,
      lineHeight: m.smallLineH,
      bold: true,
      align: 'center',
    });
  }
  if (config.footerMessage.trim()) {
    ops.push({
      kind: 'text',
      text: config.footerMessage.trim(),
      fontSize: m.smallFont,
      lineHeight: m.smallLineH,
      alpha: 0.85,
      align: 'center',
    });
  }
  if (config.wifiNetwork.trim()) {
    ops.push({ kind: 'spacer', height: 4 });
    ops.push({
      kind: 'wifiBox',
      network: config.wifiNetwork.trim(),
      password: config.wifiPassword.trim(),
      fontSize: m.smallFont,
      lineHeight: m.smallLineH,
    });
  }
  if (config.socialHandle.trim()) {
    ops.push({
      kind: 'text',
      text: config.socialHandle.trim(),
      fontSize: m.smallFont,
      lineHeight: m.smallLineH,
      bold: true,
      align: 'center',
    });
  }

  // Optional custom QR code
  if (config.showQrCode && config.qrUrl.trim()) {
    try {
      const QRCode = await import('qrcode');
      const qrUrl = await QRCode.toDataURL(config.qrUrl.trim(), {
        width: 160,
        margin: 1,
        color: { dark: '#000000', light: '#FFFFFF' },
      });
      const qrImg = await loadImageElement(qrUrl);
      if (qrImg) {
        ops.push({ kind: 'spacer', height: 6 });
        ops.push({ kind: 'image', img: qrImg, height: 88, align: 'center' });
        if (config.qrLabel.trim()) {
          ops.push({
            kind: 'text',
            text: config.qrLabel.trim(),
            fontSize: m.smallFont,
            lineHeight: m.smallLineH,
            alpha: 0.85,
            align: 'center',
          });
        }
      }
    } catch {
      // ignore QR failure
    }
  }

  if (config.showAppBrandFooter) {
    ops.push({ kind: 'spacer', height: 4 });
    ops.push({
      kind: 'text',
      text: `${businessName} · POS & Data`,
      fontSize: m.smallFont,
      lineHeight: m.smallLineH,
      align: 'center',
    });
  }

  return renderOpsToPng(ops, m.paperW, m.padX, m.padY, backgroundLogo);
}

export async function copyThermalTicketImageToClipboard(
  blob: Blob,
  fallbackFilename: string,
): Promise<CopyTicketImageResult> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.write === 'function' &&
    typeof ClipboardItem !== 'undefined'
  ) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'image/png': blob,
        }),
      ]);
      return { status: 'copied' };
    } catch {
      // Fall through to PNG download fallback
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fallbackFilename.endsWith('.png') ? fallbackFilename : `${fallbackFilename}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  return { status: 'downloaded' };
}
