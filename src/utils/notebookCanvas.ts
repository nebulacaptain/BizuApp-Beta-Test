import {
  CASH_MOVEMENT_LABELS,
  type CashMovementRecord,
  type DailyCut,
  type DaySummary,
  type ExpenseRecord,
  type ShiftSummary,
} from '../types/bizu';
import {
  formatCurrency,
  formatDateShortEs,
  formatSignedCurrency,
  getWeekdayEs,
  roundMoney,
} from './calculations';

export type NotebookScope = '1' | '2' | 'ambos';
export type InkColor = 'azul' | 'negro' | 'verde' | 'vino' | 'morado';
export type PaperTone = 'crema' | 'blanco' | 'marfil' | 'menta' | 'rosa' | 'oscuro';
export type PaperPattern = 'cuadro_chico' | 'cuadro_grande' | 'rayas' | 'puntos' | 'liso';
export type GridColor = 'azul' | 'gris' | 'verde' | 'sepia';
export type NotebookFont = 'manuscrita' | 'caligrafia' | 'clasica' | 'editorial' | 'maquina';
export type CaptureBackdrop = 'oscuro' | 'madera' | 'claro';

export interface NotebookCustomization {
  paperTone: PaperTone;
  pattern: PaperPattern;
  gridColor: GridColor;
  inkColor: InkColor;
  fontStyle: NotebookFont;
  showSpiral: boolean;
  showMarginLine: boolean;
  showSignatureLine: boolean;
  customTitle: string;
  customFooter: string;
  captureBackdrop: CaptureBackdrop;
}

export const DEFAULT_NOTEBOOK_CUSTOMIZATION: NotebookCustomization = {
  paperTone: 'crema',
  pattern: 'cuadro_chico',
  gridColor: 'azul',
  inkColor: 'azul',
  fontStyle: 'manuscrita',
  showSpiral: true,
  showMarginLine: true,
  showSignatureLine: false,
  customTitle: 'POS & Data',
  customFooter: 'POS & Data',
  captureBackdrop: 'oscuro',
};

export const NOTEBOOK_STYLE_STORAGE_KEY = 'bizuapp_notebook_style_v1';

export function loadNotebookCustomization(): NotebookCustomization {
  try {
    const raw = localStorage.getItem(NOTEBOOK_STYLE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_NOTEBOOK_CUSTOMIZATION };
    const parsed = JSON.parse(raw) as Partial<NotebookCustomization>;
    return {
      paperTone:
        parsed.paperTone &&
        ['crema', 'blanco', 'marfil', 'menta', 'rosa', 'oscuro'].includes(parsed.paperTone)
          ? parsed.paperTone
          : DEFAULT_NOTEBOOK_CUSTOMIZATION.paperTone,
      pattern:
        parsed.pattern &&
        ['cuadro_chico', 'cuadro_grande', 'rayas', 'puntos', 'liso'].includes(parsed.pattern)
          ? parsed.pattern
          : DEFAULT_NOTEBOOK_CUSTOMIZATION.pattern,
      gridColor:
        parsed.gridColor && ['azul', 'gris', 'verde', 'sepia'].includes(parsed.gridColor)
          ? parsed.gridColor
          : DEFAULT_NOTEBOOK_CUSTOMIZATION.gridColor,
      inkColor:
        parsed.inkColor && ['azul', 'negro', 'verde', 'vino', 'morado'].includes(parsed.inkColor)
          ? parsed.inkColor
          : DEFAULT_NOTEBOOK_CUSTOMIZATION.inkColor,
      fontStyle:
        parsed.fontStyle &&
        ['manuscrita', 'caligrafia', 'clasica', 'editorial', 'maquina'].includes(parsed.fontStyle)
          ? parsed.fontStyle
          : DEFAULT_NOTEBOOK_CUSTOMIZATION.fontStyle,
      showSpiral:
        typeof parsed.showSpiral === 'boolean'
          ? parsed.showSpiral
          : DEFAULT_NOTEBOOK_CUSTOMIZATION.showSpiral,
      showMarginLine:
        typeof parsed.showMarginLine === 'boolean'
          ? parsed.showMarginLine
          : DEFAULT_NOTEBOOK_CUSTOMIZATION.showMarginLine,
      showSignatureLine:
        typeof parsed.showSignatureLine === 'boolean'
          ? parsed.showSignatureLine
          : DEFAULT_NOTEBOOK_CUSTOMIZATION.showSignatureLine,
      customTitle:
        typeof parsed.customTitle === 'string'
          ? (/^(caf[eé]\s*bi[sz][uú])$/i.test(parsed.customTitle.trim())
              ? DEFAULT_NOTEBOOK_CUSTOMIZATION.customTitle
              : parsed.customTitle.slice(0, 48))
          : DEFAULT_NOTEBOOK_CUSTOMIZATION.customTitle,
      customFooter:
        typeof parsed.customFooter === 'string'
          ? (/caf[eé]\s*bi[sz][uú]/i.test(parsed.customFooter)
              ? DEFAULT_NOTEBOOK_CUSTOMIZATION.customFooter
              : parsed.customFooter.slice(0, 64))
          : DEFAULT_NOTEBOOK_CUSTOMIZATION.customFooter,
      captureBackdrop:
        parsed.captureBackdrop && ['oscuro', 'madera', 'claro'].includes(parsed.captureBackdrop)
          ? parsed.captureBackdrop
          : DEFAULT_NOTEBOOK_CUSTOMIZATION.captureBackdrop,
    };
  } catch {
    return { ...DEFAULT_NOTEBOOK_CUSTOMIZATION };
  }
}

export function saveNotebookCustomization(style: NotebookCustomization): void {
  try {
    localStorage.setItem(NOTEBOOK_STYLE_STORAGE_KEY, JSON.stringify(style));
  } catch {
    // ignore storage quota errors
  }
}

export interface ResolvedNotebookPalette {
  paperBg: string;
  paperBorder: string;
  stackBack1: string;
  stackBack2: string;
  spineFrom: string;
  spineVia: string;
  holeFill: string;
  gridStroke: string;
  marginLine: string;
  marginLineSoft: string;
  inkPrimary: string;
  inkMuted: string;
  inkRule: string;
  inkRed: string;
  inkGreen: string;
  inkAmber: string;
  fontFamily: string;
  isDarkPaper: boolean;
  backdropColor: string;
}

const PAPER_TONES: Record<
  PaperTone,
  {
    bg: string;
    border: string;
    stack1: string;
    stack2: string;
    spineFrom: string;
    spineVia: string;
    holeFill: string;
    isDark: boolean;
  }
> = {
  crema: {
    bg: '#FDFBF6',
    border: '#C8D9E6',
    stack1: '#EBE6DA',
    stack2: '#E2DCD0',
    spineFrom: '#E6E2D8',
    spineVia: '#F2EFE7',
    holeFill: 'rgba(36, 30, 48, 0.72)',
    isDark: false,
  },
  blanco: {
    bg: '#FFFFFF',
    border: '#CBD5E1',
    stack1: '#F1F5F9',
    stack2: '#E2E8F0',
    spineFrom: '#E2E8F0',
    spineVia: '#F1F5F9',
    holeFill: 'rgba(30, 41, 59, 0.72)',
    isDark: false,
  },
  marfil: {
    bg: '#F7EFE0',
    border: '#D6C4A3',
    stack1: '#EAE0CC',
    stack2: '#DFD2B8',
    spineFrom: '#DFD2B8',
    spineVia: '#EFE5D1',
    holeFill: 'rgba(46, 35, 24, 0.74)',
    isDark: false,
  },
  menta: {
    bg: '#F1F8F4',
    border: '#B8DAC7',
    stack1: '#E2F0E8',
    stack2: '#D4E6DC',
    spineFrom: '#D5E7DD',
    spineVia: '#E6F2EB',
    holeFill: 'rgba(20, 46, 36, 0.72)',
    isDark: false,
  },
  rosa: {
    bg: '#FDF4F6',
    border: '#E9C6D0',
    stack1: '#F5E5E9',
    stack2: '#ECD7DD',
    spineFrom: '#EAD4DB',
    spineVia: '#F6E7EB',
    holeFill: 'rgba(54, 24, 38, 0.72)',
    isDark: false,
  },
  oscuro: {
    bg: '#1A1F2B',
    border: '#334155',
    stack1: '#141822',
    stack2: '#0E1119',
    spineFrom: '#10141D',
    spineVia: '#161B26',
    holeFill: 'rgba(2, 6, 14, 0.92)',
    isDark: true,
  },
};

const LIGHT_INKS: Record<InkColor, { primary: string; muted: string; rule: string }> = {
  azul: { primary: '#1B3B82', muted: '#46619E', rule: 'rgba(27, 59, 130, 0.52)' },
  negro: { primary: '#1F242D', muted: '#525B6B', rule: 'rgba(31, 36, 45, 0.52)' },
  verde: { primary: '#14532D', muted: '#3F6E52', rule: 'rgba(20, 83, 45, 0.48)' },
  vino: { primary: '#7F1D2D', muted: '#9F4D5A', rule: 'rgba(127, 29, 45, 0.48)' },
  morado: { primary: '#4C1D95', muted: '#714BAE', rule: 'rgba(76, 29, 149, 0.48)' },
};

const DARK_INKS: Record<InkColor, { primary: string; muted: string; rule: string }> = {
  azul: { primary: '#93C5FD', muted: '#94A3B8', rule: 'rgba(147, 197, 253, 0.42)' },
  negro: { primary: '#F1F5F9', muted: '#94A3B8', rule: 'rgba(241, 245, 249, 0.36)' },
  verde: { primary: '#86EFAC', muted: '#94B8A3', rule: 'rgba(134, 239, 172, 0.4)' },
  vino: { primary: '#FDA4AF', muted: '#C4959C', rule: 'rgba(253, 164, 175, 0.4)' },
  morado: { primary: '#D8B4FE', muted: '#B099C9', rule: 'rgba(216, 180, 254, 0.4)' },
};

export function resolveNotebookPalette(style: NotebookCustomization): ResolvedNotebookPalette {
  const paper = PAPER_TONES[style.paperTone] ?? PAPER_TONES.crema;
  const inkSet = paper.isDark
    ? DARK_INKS[style.inkColor] ?? DARK_INKS.azul
    : LIGHT_INKS[style.inkColor] ?? LIGHT_INKS.azul;

  const gridMapLight: Record<GridColor, string> = {
    azul: 'rgba(90, 158, 206, 0.34)',
    gris: 'rgba(100, 116, 139, 0.26)',
    verde: 'rgba(45, 148, 110, 0.28)',
    sepia: 'rgba(154, 114, 72, 0.28)',
  };

  const gridMapDark: Record<GridColor, string> = {
    azul: 'rgba(125, 185, 232, 0.16)',
    gris: 'rgba(148, 163, 184, 0.16)',
    verde: 'rgba(74, 222, 128, 0.14)',
    sepia: 'rgba(217, 174, 126, 0.16)',
  };

  const fontMap: Record<NotebookFont, string> = {
    manuscrita: '"Kalam", "Segoe Print", "Comic Sans MS", cursive',
    caligrafia: '"Caveat", "Kalam", "Segoe Script", cursive',
    clasica: '"Lora", Georgia, "Times New Roman", serif',
    editorial: '"Plus Jakarta Sans", "Public Sans", system-ui, sans-serif',
    maquina: '"IBM Plex Mono", ui-monospace, SFMono-Regular, monospace',
  };

  const backdropMap: Record<CaptureBackdrop, string> = {
    oscuro: '#181424',
    madera: '#2C211B',
    claro: '#E8E5DF',
  };

  return {
    paperBg: paper.bg,
    paperBorder: paper.border,
    stackBack1: paper.stack1,
    stackBack2: paper.stack2,
    spineFrom: paper.spineFrom,
    spineVia: paper.spineVia,
    holeFill: paper.holeFill,
    gridStroke: paper.isDark ? gridMapDark[style.gridColor] : gridMapLight[style.gridColor],
    marginLine: paper.isDark ? 'rgba(248, 113, 113, 0.45)' : 'rgba(217, 93, 93, 0.62)',
    marginLineSoft: paper.isDark ? 'rgba(248, 113, 113, 0.22)' : 'rgba(217, 93, 93, 0.34)',
    inkPrimary: inkSet.primary,
    inkMuted: inkSet.muted,
    inkRule: inkSet.rule,
    inkRed: paper.isDark ? '#FCA5A5' : '#B91C1C',
    inkGreen: paper.isDark ? '#6EE7B7' : '#15803D',
    inkAmber: paper.isDark ? '#FCD34D' : '#B45309',
    fontFamily: fontMap[style.fontStyle] ?? fontMap.manuscrita,
    isDarkPaper: paper.isDark,
    backdropColor: backdropMap[style.captureBackdrop] ?? '#181424',
  };
}

interface OutflowLine {
  time: string;
  kind: string;
  concept: string;
  amount: number;
}

interface SheetData {
  shiftSummary: ShiftSummary;
  isUnifiedDay?: boolean;
  outflows: OutflowLine[];
  outflowsTotal: number;
  entries: CashMovementRecord[];
}

export function buildUnifiedDayNotebookSummary(
  cut: DailyCut,
  summary: DaySummary,
): ShiftSummary {
  const managers = [cut.shift1Manager, cut.shift2Manager]
    .map((m) => m.trim())
    .filter((m, idx, arr) => Boolean(m) && arr.indexOf(m) === idx);
  return {
    shift: '1',
    managerName: managers.join(' / '),
    openingFund: roundMoney(summary.shift1.openingFund + summary.shift2.openingFund),
    cashSales: summary.totalCashSales,
    cardSales: summary.totalCardSales,
    transferSales: summary.totalTransferSales,
    couponSales: summary.totalCouponSales,
    otherSales: summary.totalOtherSales,
    nonCashSales: summary.totalNonCashSales,
    totalSales: summary.totalSales,
    orderCount: summary.totalOrderCount,
    cashEntries: summary.totalCashEntries,
    expenses: summary.totalExpenses,
    expenseCount: summary.totalExpenseCount,
    withdrawals: summary.totalWithdrawals,
    deposits: summary.totalDeposits,
    totalOutflows: summary.totalOutflows,
    expectedCash: summary.totalExpectedCash,
    actualCash: summary.totalActualCash,
    counted: summary.shift1.counted || summary.shift2.counted,
    difference: summary.totalDifference,
  };
}

function buildSheetData(
  shiftSummary: ShiftSummary,
  expenses: ExpenseRecord[],
  movements: CashMovementRecord[],
  isUnifiedDay = false,
): SheetData {
  const outflows: OutflowLine[] = [
    ...expenses.map((e) => ({
      time: e.time,
      kind: isUnifiedDay ? `T${e.shift} · ${e.category || 'Compra'}` : e.category || 'Compra',
      concept: e.concept,
      amount: e.amount,
    })),
    ...movements
      .filter((m) => m.type === 'retiro' || m.type === 'deposito')
      .map((m) => ({
        time: m.time,
        kind: isUnifiedDay
          ? `T${m.shift} · ${CASH_MOVEMENT_LABELS[m.type]}`
          : CASH_MOVEMENT_LABELS[m.type],
        concept: m.concept,
        amount: m.amount,
      })),
  ].sort((a, b) => a.time.localeCompare(b.time));

  const entries = movements
    .filter((m) => m.type === 'entrada')
    .sort((a, b) => a.time.localeCompare(b.time));

  const outflowsTotal = roundMoney(outflows.reduce((acc, item) => acc + item.amount, 0));

  return { shiftSummary, isUnifiedDay, outflows, outflowsTotal, entries };
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let end = text.length;
  while (end > 1 && ctx.measureText(`${text.slice(0, end)}…`).width > maxWidth) {
    end -= 1;
  }
  return `${text.slice(0, end)}…`;
}

function computeSheetHeight(sheet: SheetData, style: NotebookCustomization): number {
  const { shiftSummary, outflows, entries } = sheet;

  let salesRows = 2;
  if (shiftSummary.transferSales > 0) salesRows += 1;
  if (shiftSummary.couponSales > 0) salesRows += 1;
  if (shiftSummary.otherSales > 0) salesRows += 1;
  const salesBlockH = 44 + salesRows * 32 + 54 + 26;

  let cashRows = 2;
  if (shiftSummary.cashEntries > 0) cashRows += 1;
  if (shiftSummary.expenses > 0) cashRows += 1;
  if (shiftSummary.withdrawals > 0) cashRows += 1;
  if (shiftSummary.deposits > 0) cashRows += 1;
  const cashBlockH = 44 + cashRows * 32 + 120;

  const topColsH = Math.max(salesBlockH, cashBlockH);
  const outflowsH = outflows.length === 0 ? 78 : 48 + outflows.length * 32 + 56;
  const entriesH = entries.length > 0 ? 44 + entries.length * 28 : 0;
  const signatureH = style.showSignatureLine ? 66 : 0;

  return Math.max(540, 122 + topColsH + 34 + outflowsH + entriesH + signatureH + 54);
}

function drawPaperPattern(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  pattern: PaperPattern,
  strokeColor: string,
) {
  if (pattern === 'liso') return;

  if (pattern === 'puntos') {
    const step = 22;
    ctx.fillStyle = strokeColor;
    for (let x = step; x < width; x += step) {
      for (let y = step; y < height; y += step) {
        ctx.beginPath();
        ctx.arc(x, y, 1.25, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return;
  }

  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 1;
  ctx.beginPath();

  if (pattern === 'rayas') {
    const step = 28;
    for (let y = step; y < height; y += step) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(width, y + 0.5);
    }
    ctx.stroke();
    return;
  }

  const grid = pattern === 'cuadro_grande' ? 30 : 22;
  for (let x = grid; x < width; x += grid) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, height);
  }
  for (let y = grid; y < height; y += grid) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(width, y + 0.5);
  }
  ctx.stroke();
}

function drawNotebookSheet(
  ctx: CanvasRenderingContext2D,
  cut: DailyCut,
  sheet: SheetData,
  style: NotebookCustomization,
  palette: ResolvedNotebookPalette,
  offsetY: number,
  width: number,
  height: number,
) {
  const { shiftSummary, outflows, outflowsTotal, entries } = sheet;
  const weekday = getWeekdayEs(cut.date);
  const formattedDate = formatDateShortEs(cut.date);
  const fontFamily = palette.fontFamily;
  const brandTitle = style.customTitle.trim() || 'POS & Data';
  const footerText = style.customFooter.trim() || 'POS & Data';

  ctx.save();
  ctx.translate(0, offsetY);

  // Rounded sheet clip
  const leftRadius = style.showSpiral ? 4 : 14;
  const rightRadius = 14;
  ctx.beginPath();
  ctx.roundRect(0, 0, width, height, [leftRadius, rightRadius, rightRadius, leftRadius]);
  ctx.fillStyle = palette.paperBg;
  ctx.fill();
  ctx.clip();

  // Pattern (small grid, big grid, ruled lines, dots, or blank)
  drawPaperPattern(ctx, width, height, style.pattern, palette.gridStroke);

  // Optional left metallic spiral spine
  if (style.showSpiral) {
    const spineGrad = ctx.createLinearGradient(0, 0, 56, 0);
    spineGrad.addColorStop(0, palette.spineFrom);
    spineGrad.addColorStop(0.65, palette.spineVia);
    spineGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = spineGrad;
    ctx.fillRect(0, 0, 56, height);

    const ringSpacing = 36;
    const ringCount = Math.max(8, Math.floor((height - 40) / ringSpacing));
    const actualStep = (height - 44) / Math.max(1, ringCount - 1);
    for (let i = 0; i < ringCount; i++) {
      const ry = 22 + i * actualStep;
      ctx.beginPath();
      ctx.arc(34, ry, 6.2, 0, Math.PI * 2);
      ctx.fillStyle = palette.holeFill;
      ctx.fill();

      const ringGrad = ctx.createLinearGradient(0, ry - 4, 0, ry + 4);
      ringGrad.addColorStop(0, '#94A3B8');
      ringGrad.addColorStop(0.5, '#475569');
      ringGrad.addColorStop(1, '#1E293B');
      ctx.fillStyle = ringGrad;
      ctx.beginPath();
      ctx.roundRect(0, ry - 3.6, 30, 7.2, 3.6);
      ctx.fill();
    }
  }

  // Optional double red vertical school margin lines
  if (style.showMarginLine) {
    const marginX = style.showSpiral ? 66 : 36;
    ctx.strokeStyle = palette.marginLine;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(marginX, 0);
    ctx.lineTo(marginX, height);
    ctx.stroke();

    ctx.strokeStyle = palette.marginLineSoft;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(marginX + 4.5, 0);
    ctx.lineTo(marginX + 4.5, height);
    ctx.stroke();
  }

  // Content box coordinates adapt smoothly when spiral or margin is toggled off
  const contentLeft = style.showSpiral
    ? style.showMarginLine
      ? 92
      : 74
    : style.showMarginLine
      ? 62
      : 42;
  const contentRight = width - 42;
  const contentWidth = contentRight - contentLeft;

  // --- HEADER ---
  let y = 46;
  ctx.textBaseline = 'alphabetic';

  ctx.font = `700 26px ${fontFamily}`;
  ctx.fillStyle = palette.inkPrimary;
  ctx.textAlign = 'left';
  const shiftTitle = sheet.isUnifiedDay
    ? `${brandTitle} · Jornada Completa`
    : `${brandTitle} · Turno ${shiftSummary.shift}`;
  const trimmedTitle = truncateText(ctx, shiftTitle, contentWidth * 0.56);
  ctx.fillText(trimmedTitle, contentLeft, y);

  const titleW = ctx.measureText(trimmedTitle).width;
  ctx.font = `400 18px ${fontFamily}`;
  ctx.fillStyle = palette.inkMuted;
  ctx.fillText(
    sheet.isUnifiedDay
      ? ' (T1 + T2)'
      : shiftSummary.shift === '1'
        ? ' (Matutino)'
        : ' (Vespertino)',
    contentLeft + titleW + 4,
    y,
  );

  // Right header: Date & Day
  ctx.textAlign = 'right';
  ctx.font = `700 17px ${fontFamily}`;
  ctx.fillStyle = palette.inkPrimary;
  ctx.fillText(`Fecha: ${formattedDate}  ·  ${weekday}`, contentRight, y - 4);

  // Sub-header row: Branch + Manager
  y += 28;
  ctx.textAlign = 'left';
  ctx.font = `400 15px ${fontFamily}`;
  ctx.fillStyle = palette.inkMuted;
  const branchLabel = 'Sucursal: ';
  ctx.fillText(branchLabel, contentLeft, y);
  ctx.font = `700 15px ${fontFamily}`;
  ctx.fillStyle = palette.inkPrimary;
  ctx.fillText(
    truncateText(ctx, cut.branchName, contentWidth * 0.45),
    contentLeft + ctx.measureText(branchLabel).width,
    y,
  );

  ctx.textAlign = 'right';
  const managerText = `Responsable: ${shiftSummary.managerName || 'Sin asignar'}`;
  ctx.font = `700 17px ${fontFamily}`;
  ctx.fillStyle = palette.inkPrimary;
  ctx.fillText(truncateText(ctx, managerText, contentWidth * 0.5), contentRight, y);

  // Header bottom rule
  y += 18;
  ctx.strokeStyle = palette.inkRule;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(contentLeft, y);
  ctx.lineTo(contentRight, y);
  ctx.stroke();

  // --- MAIN TWO COLUMNS ---
  const colTop = y + 32;
  const leftColWidth = Math.round(contentWidth * 0.41);
  const dividerX = contentLeft + leftColWidth + 24;
  const rightColLeft = dividerX + 24;
  const rightColWidth = contentRight - rightColLeft;

  // LEFT COLUMN: Ventas del Turno / Día
  let ly = colTop;
  const salesHeading = sheet.isUnifiedDay ? 'Ventas del Día (T1 + T2)' : 'Ventas del Turno';
  ctx.textAlign = 'left';
  ctx.font = `700 20px ${fontFamily}`;
  ctx.fillStyle = palette.inkPrimary;
  ctx.fillText(salesHeading, contentLeft, ly);
  ctx.strokeStyle = palette.inkRule;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(contentLeft, ly + 4);
  ctx.lineTo(contentLeft + ctx.measureText(salesHeading).width, ly + 4);
  ctx.stroke();

  ly += 36;
  const drawRow = (
    x: number,
    colW: number,
    rowY: number,
    label: string,
    value: string,
    color = palette.inkPrimary,
    boldLabel = false,
    fontSize = 17,
  ) => {
    ctx.font = `${boldLabel ? '700' : '400'} ${fontSize}px ${fontFamily}`;
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.fillText(truncateText(ctx, label, colW - 125), x, rowY);
    ctx.font = `700 ${fontSize}px ${fontFamily}`;
    ctx.textAlign = 'right';
    ctx.fillText(value, x + colW, rowY);
  };

  drawRow(contentLeft, leftColWidth, ly, 'Ventas en efectivo', formatCurrency(shiftSummary.cashSales));
  ly += 32;
  drawRow(contentLeft, leftColWidth, ly, 'Ventas con tarjeta', formatCurrency(shiftSummary.cardSales));
  ly += 32;
  if (shiftSummary.transferSales > 0) {
    drawRow(contentLeft, leftColWidth, ly, 'Transferencia', formatCurrency(shiftSummary.transferSales));
    ly += 32;
  }
  if (shiftSummary.couponSales > 0) {
    drawRow(contentLeft, leftColWidth, ly, 'Cupón', formatCurrency(shiftSummary.couponSales));
    ly += 32;
  }
  if (shiftSummary.otherSales > 0) {
    drawRow(contentLeft, leftColWidth, ly, 'Otros métodos', formatCurrency(shiftSummary.otherSales));
    ly += 32;
  }

  ly -= 10;
  ctx.strokeStyle = palette.inkPrimary;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(contentLeft, ly);
  ctx.lineTo(contentLeft + leftColWidth, ly);
  ctx.stroke();

  ly += 30;
  drawRow(
    contentLeft,
    leftColWidth,
    ly,
    'Total ventas',
    formatCurrency(shiftSummary.totalSales),
    palette.inkPrimary,
    true,
    21,
  );
  const totalSalesValW = ctx.measureText(formatCurrency(shiftSummary.totalSales)).width;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(contentLeft + leftColWidth - totalSalesValW, ly + 5);
  ctx.lineTo(contentLeft + leftColWidth, ly + 5);
  ctx.moveTo(contentLeft + leftColWidth - totalSalesValW, ly + 9);
  ctx.lineTo(contentLeft + leftColWidth, ly + 9);
  ctx.stroke();

  ly += 28;
  ctx.textAlign = 'left';
  ctx.font = `400 13.5px ${fontFamily}`;
  ctx.fillStyle = palette.inkMuted;
  ctx.fillText(
    `${shiftSummary.orderCount} ${shiftSummary.orderCount === 1 ? 'comanda registrada' : 'comandas registradas'}`,
    contentLeft,
    ly,
  );

  // RIGHT COLUMN: Cuenta de Caja (Efectivo)
  let ry = colTop;
  ctx.textAlign = 'left';
  ctx.font = `700 20px ${fontFamily}`;
  ctx.fillStyle = palette.inkPrimary;
  ctx.fillText('Cuenta de Caja (Efectivo)', rightColLeft, ry);
  ctx.strokeStyle = palette.inkRule;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(rightColLeft, ry + 4);
  ctx.lineTo(rightColLeft + ctx.measureText('Cuenta de Caja (Efectivo)').width, ry + 4);
  ctx.stroke();

  ry += 36;
  drawRow(rightColLeft, rightColWidth, ry, 'Caja inicial', formatCurrency(shiftSummary.openingFund));
  ry += 32;
  drawRow(
    rightColLeft,
    rightColWidth,
    ry,
    '+ Ventas en efectivo',
    formatCurrency(shiftSummary.cashSales),
  );
  ry += 32;
  if (shiftSummary.cashEntries > 0) {
    drawRow(
      rightColLeft,
      rightColWidth,
      ry,
      '+ Reposiciones / entradas',
      `+${formatCurrency(shiftSummary.cashEntries)}`,
      palette.inkGreen,
    );
    ry += 32;
  }
  if (shiftSummary.expenses > 0) {
    drawRow(
      rightColLeft,
      rightColWidth,
      ry,
      '− Compras del turno',
      `−${formatCurrency(shiftSummary.expenses)}`,
      palette.inkRed,
    );
    ry += 32;
  }
  if (shiftSummary.withdrawals > 0) {
    drawRow(
      rightColLeft,
      rightColWidth,
      ry,
      '− Retiros de caja',
      `−${formatCurrency(shiftSummary.withdrawals)}`,
      palette.inkRed,
    );
    ry += 32;
  }
  if (shiftSummary.deposits > 0) {
    drawRow(
      rightColLeft,
      rightColWidth,
      ry,
      '− Depósitos',
      `−${formatCurrency(shiftSummary.deposits)}`,
      palette.inkRed,
    );
    ry += 32;
  }

  ry -= 10;
  ctx.strokeStyle = palette.inkPrimary;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(rightColLeft, ry);
  ctx.lineTo(contentRight, ry);
  ctx.stroke();

  ry += 28;
  drawRow(
    rightColLeft,
    rightColWidth,
    ry,
    'Resultado esperado',
    formatCurrency(shiftSummary.expectedCash),
    palette.inkPrimary,
    true,
    19,
  );

  ry += 30;
  drawRow(
    rightColLeft,
    rightColWidth,
    ry,
    'Caja final (real contada)',
    shiftSummary.counted ? formatCurrency(shiftSummary.actualCash) : 'Sin contar',
    palette.inkPrimary,
    true,
    18,
  );

  ry += 14;
  ctx.save();
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = palette.inkRule;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(rightColLeft, ry);
  ctx.lineTo(contentRight, ry);
  ctx.stroke();
  ctx.restore();

  ry += 28;
  const diffIsZero = shiftSummary.counted && Math.abs(shiftSummary.difference) < 0.005;
  const diffIsSurplus = shiftSummary.counted && shiftSummary.difference > 0.005;

  if (!shiftSummary.counted) {
    ctx.textAlign = 'left';
    ctx.font = `italic 15px ${fontFamily}`;
    ctx.fillStyle = palette.inkMuted;
    ctx.fillText('Pendiente de capturar caja final real', rightColLeft, ry);
  } else if (diffIsZero) {
    drawRow(
      rightColLeft,
      rightColWidth,
      ry,
      'Comparación: Cuadra exacto (Todo OK)',
      '$0.00',
      palette.inkGreen,
      true,
      18,
    );
  } else if (diffIsSurplus) {
    drawRow(
      rightColLeft,
      rightColWidth,
      ry,
      'Comparación: Sobrante en caja',
      formatSignedCurrency(shiftSummary.difference),
      palette.inkAmber,
      true,
      18,
    );
  } else {
    drawRow(
      rightColLeft,
      rightColWidth,
      ry,
      'Comparación: Faltante en caja',
      formatSignedCurrency(shiftSummary.difference),
      palette.inkRed,
      true,
      18,
    );
  }

  // Dividers
  const colsBottom = Math.max(ly, ry) + 18;
  ctx.save();
  ctx.setLineDash([5, 5]);
  ctx.strokeStyle = palette.inkRule;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(dividerX, colTop - 16);
  ctx.lineTo(dividerX, colsBottom - 8);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(contentLeft, colsBottom);
  ctx.lineTo(contentRight, colsBottom);
  ctx.stroke();
  ctx.restore();

  // --- BOTTOM SECTION: Compras y Retiros ---
  let by = colsBottom + 34;
  ctx.textAlign = 'left';
  ctx.font = `700 20px ${fontFamily}`;
  ctx.fillStyle = palette.inkPrimary;
  ctx.fillText('Lista de Compras y Retiros', contentLeft, by);
  ctx.strokeStyle = palette.inkRule;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(contentLeft, by + 4);
  ctx.lineTo(contentLeft + ctx.measureText('Lista de Compras y Retiros').width, by + 4);
  ctx.stroke();

  if (outflows.length > 0) {
    ctx.textAlign = 'right';
    ctx.font = `400 13.5px ${fontFamily}`;
    ctx.fillStyle = palette.inkMuted;
    ctx.fillText(
      `${outflows.length} ${outflows.length === 1 ? 'concepto' : 'conceptos'}`,
      contentRight,
      by,
    );
  }

  by += 32;
  if (outflows.length === 0) {
    ctx.textAlign = 'left';
    ctx.font = `italic 16px ${fontFamily}`;
    ctx.fillStyle = palette.inkMuted;
    ctx.fillText('Sin compras ni retiros registrados en este turno.', contentLeft, by);
    by += 26;
  } else {
    outflows.forEach((item, idx) => {
      ctx.textAlign = 'left';
      ctx.font = `700 16px ${fontFamily}`;
      ctx.fillStyle = palette.inkPrimary;
      const mainLabel = `${idx + 1}. ${item.concept}`;
      const metaLabel = ` (${item.kind} · ${item.time})`;
      const fullMaxW = contentWidth - 135;

      const mainText = truncateText(ctx, mainLabel, fullMaxW * 0.65);
      ctx.fillText(mainText, contentLeft, by);
      const mainW = ctx.measureText(mainText).width;

      ctx.font = `400 13.5px ${fontFamily}`;
      ctx.fillStyle = palette.inkMuted;
      ctx.fillText(
        truncateText(ctx, metaLabel, Math.max(40, fullMaxW - mainW)),
        contentLeft + mainW,
        by,
      );

      ctx.textAlign = 'right';
      ctx.font = `700 16px ${fontFamily}`;
      ctx.fillStyle = palette.inkRed;
      ctx.fillText(formatCurrency(item.amount), contentRight, by);

      ctx.save();
      ctx.setLineDash([2, 3]);
      ctx.strokeStyle = palette.gridStroke;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(contentLeft, by + 7);
      ctx.lineTo(contentRight, by + 7);
      ctx.stroke();
      ctx.restore();

      by += 32;
    });

    by -= 6;
    ctx.strokeStyle = palette.inkPrimary;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(contentLeft, by);
    ctx.lineTo(contentRight, by);
    ctx.stroke();

    by += 30;
    drawRow(
      contentLeft,
      contentWidth,
      by,
      'Suma total compras y retiros',
      formatCurrency(outflowsTotal),
      palette.inkRed,
      true,
      20,
    );
    const totOutW = ctx.measureText(formatCurrency(outflowsTotal)).width;
    ctx.strokeStyle = palette.inkRed;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(contentRight - totOutW, by + 5);
    ctx.lineTo(contentRight, by + 5);
    ctx.moveTo(contentRight - totOutW, by + 9);
    ctx.lineTo(contentRight, by + 9);
    ctx.stroke();
    by += 20;
  }

  // Optional entries detail
  if (entries.length > 0) {
    by += 16;
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = palette.inkRule;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(contentLeft, by);
    ctx.lineTo(contentRight, by);
    ctx.stroke();
    ctx.restore();

    by += 26;
    ctx.textAlign = 'left';
    ctx.font = `700 15.5px ${fontFamily}`;
    ctx.fillStyle = palette.inkGreen;
    ctx.fillText('Reposiciones / entradas registradas:', contentLeft, by);
    by += 26;

    entries.forEach((ent) => {
      drawRow(
        contentLeft,
        contentWidth,
        by,
        `• ${ent.concept} (${ent.time})`,
        `+${formatCurrency(ent.amount)}`,
        palette.inkGreen,
        false,
        15.5,
      );
      by += 26;
    });
  }

  // Optional signature lines
  if (style.showSignatureLine) {
    const sigY = height - 54;
    const halfW = (contentWidth - 64) / 2;
    ctx.strokeStyle = palette.inkRule;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(contentLeft, sigY);
    ctx.lineTo(contentLeft + halfW, sigY);
    ctx.moveTo(contentRight - halfW, sigY);
    ctx.lineTo(contentRight, sigY);
    ctx.stroke();

    ctx.font = `400 13px ${fontFamily}`;
    ctx.fillStyle = palette.inkMuted;
    ctx.textAlign = 'center';
    ctx.fillText('Firma entrega turno', contentLeft + halfW / 2, sigY + 18);
    ctx.fillText('Firma recibe / administración', contentRight - halfW / 2, sigY + 18);
  }

  // Footer
  ctx.textAlign = 'right';
  ctx.font = `400 12px ${fontFamily}`;
  ctx.fillStyle = palette.inkMuted;
  ctx.fillText(footerText, contentRight, height - 14);

  // Outer border
  ctx.restore();
  ctx.save();
  ctx.translate(0, offsetY);
  ctx.strokeStyle = palette.paperBorder;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(0.75, 0.75, width - 1.5, height - 1.5, [
    leftRadius,
    rightRadius,
    rightRadius,
    leftRadius,
  ]);
  ctx.stroke();
  ctx.restore();
}

export async function renderNotebookScreenshotBlob(params: {
  cut: DailyCut;
  summary: DaySummary;
  expenses: ExpenseRecord[];
  movements: CashMovementRecord[];
  scope: NotebookScope;
  style: NotebookCustomization;
}): Promise<{ blob: Blob; dataUrl: string; fileName: string }> {
  const { cut, summary, expenses, movements, scope, style } = params;

  const palette = resolveNotebookPalette(style);

  try {
    if (document.fonts) {
      const fontLoadPromises: Promise<unknown>[] = [document.fonts.ready];
      if (typeof document.fonts.load === 'function') {
        fontLoadPromises.push(document.fonts.load(`400 18px ${palette.fontFamily}`));
        fontLoadPromises.push(document.fonts.load(`700 22px ${palette.fontFamily}`));
      }
      await Promise.race([
        Promise.all(fontLoadPromises),
        new Promise((resolve) => setTimeout(resolve, 1400)),
      ]);
    }
  } catch {
    // fallback safely
  }

  const sheets: SheetData[] = [];
  if (scope === 'ambos') {
    sheets.push(
      buildSheetData(
        buildUnifiedDayNotebookSummary(cut, summary),
        expenses,
        movements,
        true,
      ),
    );
  } else if (scope === '1') {
    sheets.push(
      buildSheetData(
        summary.shift1,
        expenses.filter((e) => e.shift === '1'),
        movements.filter((m) => m.shift === '1'),
      ),
    );
  } else {
    sheets.push(
      buildSheetData(
        summary.shift2,
        expenses.filter((e) => e.shift === '2'),
        movements.filter((m) => m.shift === '2'),
      ),
    );
  }

  const pad = 28;
  const sheetWidth = 980;
  const sheetGap = 28;
  const sheetHeights = sheets.map((s) => computeSheetHeight(s, style));
  const totalHeight =
    pad * 2 +
    sheetHeights.reduce((acc, h) => acc + h, 0) +
    Math.max(0, sheets.length - 1) * sheetGap;
  const totalWidth = sheetWidth + pad * 2;

  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = totalWidth * dpr;
  canvas.height = totalHeight * dpr;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo de captura.');
  }
  ctx.scale(dpr, dpr);

  ctx.fillStyle = palette.backdropColor;
  ctx.fillRect(0, 0, totalWidth, totalHeight);

  const leftRadius = style.showSpiral ? 4 : 14;
  const rightRadius = 14;
  let cursorY = pad;
  sheets.forEach((sheet, idx) => {
    const h = sheetHeights[idx];

    ctx.fillStyle = palette.stackBack2;
    ctx.beginPath();
    ctx.roundRect(pad + 6, cursorY + 6, sheetWidth, h, [
      leftRadius,
      rightRadius,
      rightRadius,
      leftRadius,
    ]);
    ctx.fill();

    ctx.fillStyle = palette.stackBack1;
    ctx.beginPath();
    ctx.roundRect(pad + 3, cursorY + 3, sheetWidth, h, [
      leftRadius,
      rightRadius,
      rightRadius,
      leftRadius,
    ]);
    ctx.fill();

    ctx.save();
    ctx.translate(pad, 0);
    drawNotebookSheet(ctx, cut, sheet, style, palette, cursorY, sheetWidth, h);
    ctx.restore();

    cursorY += h + sheetGap;
  });

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('No se pudo generar la imagen PNG de la captura.'));
      },
      'image/png',
      1,
    );
  });

  const dataUrl = canvas.toDataURL('image/png');
  const scopeTag = scope === 'ambos' ? 'T1-T2' : `T${scope}`;
  const safeBranch =
    cut.branchName
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 24) || 'POSandData';

  const fileName = `Notebook-${safeBranch}-${cut.date}-${scopeTag}.png`;
  return { blob, dataUrl, fileName };
}
