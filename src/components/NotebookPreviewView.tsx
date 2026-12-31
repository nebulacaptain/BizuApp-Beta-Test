import type { CSSProperties } from 'react';
import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Calculator,
  Camera,
  Check,
  Copy,
  Download,
  Eye,
  ListOrdered,
  Plus,
  Printer,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { CutHistoryCalendarPicker } from './CutHistoryCalendarPicker';
import {
  CASH_MOVEMENT_LABELS,
  formatOrderPaymentLabel,
  parsePosOrderMetadata,
  type BusinessSector,
  type CashMovementRecord,
  type DailyCut,
  type DaySummary,
  type ExpenseRecord,
  type OrderRecord,
  type ShiftId,
  type ShiftSummary,
} from '../types/bizu';
import { getSectorConfig } from '../utils/appPreferences';
import {
  computeDaySummary,
  formatCurrency,
  formatDateShortEs,
  formatSignedCurrency,
  getTodayIsoDate,
  getWeekdayEs,
  roundMoney,
} from '../utils/calculations';
import {
  buildUnifiedDayNotebookSummary,
  DEFAULT_NOTEBOOK_CUSTOMIZATION,
  loadNotebookCustomization,
  renderNotebookScreenshotBlob,
  resolveNotebookPalette,
  saveNotebookCustomization,
  type CaptureBackdrop,
  type GridColor,
  type InkColor,
  type NotebookCustomization,
  type NotebookFont,
  type NotebookScope,
  type PaperPattern,
  type PaperTone,
} from '../utils/notebookCanvas';

interface Props {
  cut: DailyCut | null;
  cuts?: DailyCut[];
  onSelectCut?: (cutId: string) => void;
  onReprintCutTicket?: () => void;
  summary: DaySummary | null;
  activeBranchName: string;
  businessName?: string;
  businessSector?: BusinessSector;
  orders: OrderRecord[];
  expenses: ExpenseRecord[];
  movements: CashMovementRecord[];
  activeShift: ShiftId;
  onActiveShiftChange: (shift: ShiftId) => void;
  onGoToShiftCut: (shift: ShiftId) => void;
  onCreateNewCut: () => void;
}

type NotebookPageMode = 'resumen' | 'comandas';

interface OutflowEntry {
  id: string;
  time: string;
  kind: string;
  concept: string;
  amount: number;
}

interface CapturedShot {
  dataUrl: string;
  fileName: string;
  blob: Blob;
}

type EmptyPreviewMode = 'blank' | 'sample';

const SPIRAL_RINGS = Array.from({ length: 16 }, (_, i) => i);

const PAPER_OPTIONS: { id: PaperTone; label: string; swatch: string; border: string }[] = [
  { id: 'crema', label: 'Crema', swatch: '#FDFBF6', border: '#C8D9E6' },
  { id: 'blanco', label: 'Blanco', swatch: '#FFFFFF', border: '#CBD5E1' },
  { id: 'marfil', label: 'Marfil', swatch: '#F7EFE0', border: '#D6C4A3' },
  { id: 'menta', label: 'Menta', swatch: '#F1F8F4', border: '#B8DAC7' },
  { id: 'rosa', label: 'Rosa', swatch: '#FDF4F6', border: '#E9C6D0' },
  { id: 'oscuro', label: 'Nocturno', swatch: '#1A1F2B', border: '#475569' },
];

const PATTERN_OPTIONS: { id: PaperPattern; label: string }[] = [
  { id: 'cuadro_chico', label: 'Cuadro chico' },
  { id: 'cuadro_grande', label: 'Cuadro grande' },
  { id: 'rayas', label: 'Rayado' },
  { id: 'puntos', label: 'Punteado' },
  { id: 'liso', label: 'Hoja lisa' },
];

const GRID_COLOR_OPTIONS: { id: GridColor; label: string; swatch: string }[] = [
  { id: 'azul', label: 'Azul', swatch: '#5A9ECE' },
  { id: 'gris', label: 'Gris', swatch: '#64748B' },
  { id: 'verde', label: 'Verde', swatch: '#2D946E' },
  { id: 'sepia', label: 'Sepia', swatch: '#9A7248' },
];

const INK_OPTIONS: { id: InkColor; label: string; swatch: string }[] = [
  { id: 'azul', label: 'Azul', swatch: '#1B3B82' },
  { id: 'negro', label: 'Negra', swatch: '#1F242D' },
  { id: 'verde', label: 'Verde', swatch: '#14532D' },
  { id: 'vino', label: 'Vino', swatch: '#7F1D2D' },
  { id: 'morado', label: 'Morada', swatch: '#4C1D95' },
];

const FONT_OPTIONS: { id: NotebookFont; label: string; previewFamily: string }[] = [
  { id: 'manuscrita', label: 'Manuscrita', previewFamily: '"Kalam", cursive' },
  { id: 'caligrafia', label: 'Caligrafía', previewFamily: '"Caveat", cursive' },
  { id: 'clasica', label: 'Clásica Serif', previewFamily: '"Lora", Georgia, serif' },
  { id: 'editorial', label: 'Editorial', previewFamily: '"Plus Jakarta Sans", sans-serif' },
  { id: 'maquina', label: 'Contable', previewFamily: '"IBM Plex Mono", monospace' },
];

const BACKDROP_OPTIONS: { id: CaptureBackdrop; label: string; swatch: string }[] = [
  { id: 'oscuro', label: 'Oscuro', swatch: '#181424' },
  { id: 'madera', label: 'Café', swatch: '#2C211B' },
  { id: 'claro', label: 'Claro', swatch: '#E8E5DF' },
];

function buildPreviewFallbackData(branchName: string, mode: EmptyPreviewMode) {
  const today = getTodayIsoDate();
  if (mode === 'blank') {
    const blankCut: DailyCut = {
      id: 'preview_blank',
      ownerId: 'preview',
      date: today,
      branchId: 'preview_branch',
      branchName: branchName || 'POS & Data',
      shift1Manager: '',
      shift2Manager: '',
      shift1OpeningFund: 0,
      shift2OpeningFund: 0,
      shift1ActualCash: 0,
      shift2ActualCash: 0,
      shift1Counted: false,
      shift2Counted: false,
      observations: '',
      status: 'abierto',
      closedBy: '',
      closedAt: '',
    };
    const blankSummary = computeDaySummary(blankCut, [], [], []);
    return {
      cut: blankCut,
      summary: blankSummary,
      orders: [] as OrderRecord[],
      expenses: [] as ExpenseRecord[],
      movements: [] as CashMovementRecord[],
    };
  }

  const sampleCut: DailyCut = {
    id: 'preview_sample',
    ownerId: 'preview',
    date: today,
    branchId: 'preview_branch',
    branchName: branchName || 'Sucursal Matriz',
    shift1Manager: 'Sofía Martínez',
    shift2Manager: 'Diego Herrera',
    shift1OpeningFund: 1000,
    shift2OpeningFund: 1000,
    shift1ActualCash: 3425,
    shift2ActualCash: 2890,
    shift1Counted: true,
    shift2Counted: true,
    observations: 'Vista previa de ejemplo para diseñar tu cuaderno.',
    status: 'abierto',
    closedBy: '',
    closedAt: '',
  };

  const sampleOrders = [
    {
      id: 'ord_1',
      ownerId: 'preview',
      cutId: sampleCut.id,
      folio: 'CMD-001',
      shift: '1' as ShiftId,
      time: '08:45',
      description: 'Latte vainilla y panqué de plátano',
      paymentMethod: 'efectivo' as const,
      amount: 1650,
    },
    {
      id: 'ord_2',
      ownerId: 'preview',
      cutId: sampleCut.id,
      folio: 'CMD-002',
      shift: '1' as ShiftId,
      time: '10:30',
      description: 'Barra de espresso y repostería',
      paymentMethod: 'tarjeta' as const,
      amount: 1480,
    },
    {
      id: 'ord_3',
      ownerId: 'preview',
      cutId: sampleCut.id,
      folio: 'CMD-003',
      shift: '1' as ShiftId,
      time: '12:15',
      description: 'Pedidos de oficina',
      paymentMethod: 'efectivo' as const,
      amount: 1210,
    },
    {
      id: 'ord_4',
      ownerId: 'preview',
      cutId: sampleCut.id,
      folio: 'CMD-004',
      shift: '2' as ShiftId,
      time: '16:20',
      description: 'Frappés y cold brew',
      paymentMethod: 'efectivo' as const,
      amount: 2150,
    },
    {
      id: 'ord_5',
      ownerId: 'preview',
      cutId: sampleCut.id,
      folio: 'CMD-005',
      shift: '2' as ShiftId,
      time: '18:50',
      description: 'Cierre de barra vespertina',
      paymentMethod: 'tarjeta' as const,
      amount: 1640,
    },
  ];

  const sampleExpenses: ExpenseRecord[] = [
    {
      id: 'exp_1',
      ownerId: 'preview',
      cutId: sampleCut.id,
      folio: 'GTO-001',
      shift: '1',
      managerName: 'Sofía Martínez',
      time: '09:20',
      concept: 'Leche entera y deslactosada (12 pzas)',
      category: 'Leche / Insumos',
      amount: 315,
      receiptType: 'ninguno',
      receiptNote: '',
      receiptFileName: '',
      receiptMimeType: '',
      hasAttachment: false,
    },
    {
      id: 'exp_2',
      ownerId: 'preview',
      cutId: sampleCut.id,
      folio: 'GTO-002',
      shift: '1',
      managerName: 'Sofía Martínez',
      time: '11:40',
      concept: 'Bolsas de hielo purificado',
      category: 'Hielo / Agua',
      amount: 120,
      receiptType: 'ninguno',
      receiptNote: '',
      receiptFileName: '',
      receiptMimeType: '',
      hasAttachment: false,
    },
    {
      id: 'exp_3',
      ownerId: 'preview',
      cutId: sampleCut.id,
      folio: 'GTO-003',
      shift: '2',
      managerName: 'Diego Herrera',
      time: '17:10',
      concept: 'Vasos térmicos 12 oz y servilletas',
      category: 'Desechables',
      amount: 260,
      receiptType: 'ninguno',
      receiptNote: '',
      receiptFileName: '',
      receiptMimeType: '',
      hasAttachment: false,
    },
  ];

  const sampleMovements: CashMovementRecord[] = [];
  const sampleSummary = computeDaySummary(sampleCut, sampleOrders, sampleExpenses, sampleMovements);

  return {
    cut: sampleCut,
    summary: sampleSummary,
    orders: sampleOrders as OrderRecord[],
    expenses: sampleExpenses,
    movements: sampleMovements,
  };
}

function buildPatternStyles(pattern: PaperPattern, gridColor: string): CSSProperties {
  if (pattern === 'liso') {
    return { backgroundImage: 'none' };
  }
  if (pattern === 'rayas') {
    return {
      backgroundImage: `linear-gradient(to bottom, ${gridColor} 1px, transparent 1px)`,
      backgroundSize: '100% 28px',
    };
  }
  if (pattern === 'puntos') {
    return {
      backgroundImage: `radial-gradient(circle, ${gridColor} 1.25px, transparent 1.25px)`,
      backgroundSize: '20px 20px',
    };
  }
  const size = pattern === 'cuadro_grande' ? '28px 28px' : '20px 20px';
  return {
    backgroundImage: `linear-gradient(to right, ${gridColor} 1px, transparent 1px), linear-gradient(to bottom, ${gridColor} 1px, transparent 1px)`,
    backgroundSize: size,
  };
}

function NotebookPage({
  cut,
  shiftSummary,
  shiftExpenses,
  shiftMovements,
  style,
  businessName,
  hasRealData,
  isUnifiedDay = false,
  onGoToShiftCut,
}: {
  cut: DailyCut;
  shiftSummary: ShiftSummary;
  shiftExpenses: ExpenseRecord[];
  shiftMovements: CashMovementRecord[];
  style: NotebookCustomization;
  businessName: string;
  hasRealData: boolean;
  isUnifiedDay?: boolean;
  onGoToShiftCut: (shift: ShiftId) => void;
}) {
  const weekday = getWeekdayEs(cut.date);
  const formattedDate = formatDateShortEs(cut.date);
  const palette = useMemo(() => resolveNotebookPalette(style), [style]);
  const patternStyles = useMemo(
    () => buildPatternStyles(style.pattern, palette.gridStroke),
    [style.pattern, palette.gridStroke],
  );

  const brandTitle = style.customTitle.trim() || businessName || 'POS & Data';
  const footerText =
    style.customFooter.trim() ||
    (businessName && businessName !== 'POS & Data' ? `POS & Data · ${businessName}` : 'POS & Data');

  const outflows: OutflowEntry[] = useMemo(
    () =>
      [
        ...shiftExpenses.map((e) => ({
          id: `exp_${e.id}`,
          time: e.time,
          kind: isUnifiedDay ? `T${e.shift} · ${e.category || 'Compra'}` : e.category || 'Compra',
          concept: e.concept,
          amount: e.amount,
        })),
        ...shiftMovements
          .filter((m) => m.type === 'retiro' || m.type === 'deposito')
          .map((m) => ({
            id: `mov_${m.id}`,
            time: m.time,
            kind: isUnifiedDay
              ? `T${m.shift} · ${CASH_MOVEMENT_LABELS[m.type]}`
              : CASH_MOVEMENT_LABELS[m.type],
            concept: m.concept,
            amount: m.amount,
          })),
      ].sort((a, b) => a.time.localeCompare(b.time)),
    [shiftExpenses, shiftMovements, isUnifiedDay],
  );

  const entriesList = useMemo(
    () =>
      shiftMovements
        .filter((m) => m.type === 'entrada')
        .sort((a, b) => a.time.localeCompare(b.time)),
    [shiftMovements],
  );

  const outflowsTotal = useMemo(
    () => roundMoney(outflows.reduce((acc, item) => acc + item.amount, 0)),
    [outflows],
  );

  const diffIsZero = shiftSummary.counted && Math.abs(shiftSummary.difference) < 0.005;
  const diffIsSurplus = shiftSummary.counted && shiftSummary.difference > 0.005;

  const contentPaddingLeft = style.showSpiral
    ? style.showMarginLine
      ? 'pl-15 sm:pl-21'
      : 'pl-13 sm:pl-16'
    : style.showMarginLine
      ? 'pl-10 sm:pl-14'
      : 'pl-5 sm:pl-9';

  const marginLeftClass = style.showSpiral ? 'left-12 sm:left-16' : 'left-6 sm:left-9';
  const marginSecondLeftClass = style.showSpiral
    ? 'left-[51px] sm:left-[67px]'
    : 'left-[27px] sm:left-[39px]';

  return (
    <article
      className={`relative overflow-hidden w-full max-w-5xl mx-auto transition-colors duration-200 ${
        style.showSpiral ? 'rounded-r-xl rounded-l-sm' : 'rounded-xl'
      }`}
      style={{
        backgroundColor: palette.paperBg,
        border: `1px solid ${palette.paperBorder}`,
        color: palette.inkPrimary,
        fontFamily: palette.fontFamily,
        boxShadow: `0 12px 30px rgba(0, 0, 0, 0.24), 4px 4px 0 ${palette.stackBack1}, 5px 5px 0 rgba(0, 0, 0, 0.12), 8px 8px 0 ${palette.stackBack2}`,
        ...patternStyles,
      }}
    >
      {/* Espiral metálico lateral izquierdo opcional */}
      {style.showSpiral && (
        <div
          aria-hidden="true"
          className="absolute left-0 top-0 bottom-0 w-10 sm:w-12 flex flex-col justify-evenly items-center py-4 pointer-events-none select-none z-10"
          style={{
            background: `linear-gradient(to right, ${palette.spineFrom}, ${palette.spineVia} 65%, transparent)`,
          }}
        >
          {SPIRAL_RINGS.map((idx) => (
            <div key={idx} className="relative flex items-center w-full justify-center">
              <div className="absolute -left-1.5 w-6 sm:w-7 h-2 rounded-full bg-gradient-to-b from-[#94A3B8] via-[#475569] to-[#1E293B] shadow-xs" />
              <div
                className="w-3 h-3 rounded-full border border-black/25 ml-2.5 sm:ml-3 shadow-inner"
                style={{ backgroundColor: palette.holeFill }}
              />
            </div>
          ))}
        </div>
      )}

      {/* Línea vertical roja doble del margen escolar opcional */}
      {style.showMarginLine && (
        <>
          <div
            aria-hidden="true"
            className={`absolute top-0 bottom-0 ${marginLeftClass} w-[1.5px] pointer-events-none`}
            style={{ backgroundColor: palette.marginLine }}
          />
          <div
            aria-hidden="true"
            className={`absolute top-0 bottom-0 ${marginSecondLeftClass} w-[1px] pointer-events-none`}
            style={{ backgroundColor: palette.marginLineSoft }}
          />
        </>
      )}

      {/* Contenido de la hoja */}
      <div className={`relative ${contentPaddingLeft} pr-4 sm:pr-9 py-6 sm:py-7`}>
        {/* ENCABEZADO */}
        <header className="pb-3.5 mb-5 border-b-2" style={{ borderColor: palette.inkRule }}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1.5">
            <div>
              <h3
                className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight"
                style={{ fontFamily: palette.fontFamily }}
              >
                {isUnifiedDay ? (
                  <>
                    {brandTitle} · Jornada Completa{' '}
                    <span className="text-lg sm:text-xl font-normal" style={{ color: palette.inkMuted }}>
                      (T1 + T2)
                    </span>
                  </>
                ) : (
                  <>
                    {brandTitle} · Turno {shiftSummary.shift}{' '}
                    <span className="text-lg sm:text-xl font-normal" style={{ color: palette.inkMuted }}>
                      ({shiftSummary.shift === '1' ? 'Matutino' : 'Vespertino'})
                    </span>
                  </>
                )}
              </h3>
              <p className="text-sm sm:text-base" style={{ color: palette.inkMuted }}>
                Sucursal:{' '}
                <span className="font-bold" style={{ color: palette.inkPrimary }}>
                  {cut.branchName}
                </span>
              </p>
            </div>

            <div className="text-base sm:text-lg leading-snug sm:text-right">
              <div>
                <span style={{ color: palette.inkMuted }}>Fecha: </span>
                <span className="font-bold tabular-nums">{formattedDate}</span>
                <span className="mx-1.5" style={{ color: palette.inkMuted }}>
                  ·
                </span>
                <span style={{ color: palette.inkMuted }}>Día: </span>
                <span className="font-bold">{weekday}</span>
              </div>
              <div>
                <span style={{ color: palette.inkMuted }}>Responsable: </span>
                <span className="font-bold underline decoration-dotted underline-offset-4">
                  {shiftSummary.managerName || 'Sin asignar'}
                </span>
              </div>
            </div>
          </div>
        </header>

        {/* CUERPO PRINCIPAL */}
        <div
          className="grid grid-cols-1 md:grid-cols-12 gap-6 sm:gap-8 pb-5 mb-5 border-b border-dashed"
          style={{ borderColor: palette.inkRule }}
        >
          {/* IZQUIERDA (5 cols): Ventas */}
          <section className="md:col-span-5 space-y-2">
            <h4
              className="text-xl font-bold underline decoration-2 underline-offset-4 mb-2.5"
              style={{ textDecorationColor: palette.inkRule, fontFamily: palette.fontFamily }}
            >
              {isUnifiedDay ? 'Ventas del Día (T1 + T2)' : 'Ventas del Turno'}
            </h4>

            <div className="space-y-1 text-lg">
              <div className="flex items-baseline justify-between gap-3">
                <span>Ventas en efectivo</span>
                <span className="font-bold tabular-nums">
                  {formatCurrency(shiftSummary.cashSales)}
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-3">
                <span>Ventas con tarjeta</span>
                <span className="font-bold tabular-nums">
                  {formatCurrency(shiftSummary.cardSales)}
                </span>
              </div>

              {shiftSummary.transferSales > 0 && (
                <div className="flex items-baseline justify-between gap-3">
                  <span>Transferencia</span>
                  <span className="font-bold tabular-nums">
                    {formatCurrency(shiftSummary.transferSales)}
                  </span>
                </div>
              )}

              {shiftSummary.couponSales > 0 && (
                <div className="flex items-baseline justify-between gap-3">
                  <span>Cupón</span>
                  <span className="font-bold tabular-nums">
                    {formatCurrency(shiftSummary.couponSales)}
                  </span>
                </div>
              )}

              {shiftSummary.otherSales > 0 && (
                <div className="flex items-baseline justify-between gap-3">
                  <span>Otros métodos</span>
                  <span className="font-bold tabular-nums">
                    {formatCurrency(shiftSummary.otherSales)}
                  </span>
                </div>
              )}

              <div
                className="pt-2 mt-2 border-t-2 flex items-baseline justify-between gap-3"
                style={{ borderColor: palette.inkPrimary }}
              >
                <span className="text-xl font-bold">Total ventas</span>
                <span
                  className="text-2xl font-bold tabular-nums border-b-4 border-double pb-0.5"
                  style={{ borderColor: palette.inkPrimary }}
                >
                  {formatCurrency(shiftSummary.totalSales)}
                </span>
              </div>
            </div>

            <p className="text-sm pt-0.5" style={{ color: palette.inkMuted }}>
              {shiftSummary.orderCount}{' '}
              {shiftSummary.orderCount === 1 ? 'comanda registrada' : 'comandas registradas'}
            </p>
          </section>

          {/* DERECHA (7 cols): Cuenta de Caja */}
          <section
            className="md:col-span-7 md:pl-7 md:border-l border-dashed space-y-2"
            style={{ borderColor: palette.inkRule }}
          >
            <h4
              className="text-xl font-bold underline decoration-2 underline-offset-4 mb-2.5"
              style={{ textDecorationColor: palette.inkRule, fontFamily: palette.fontFamily }}
            >
              Cuenta de Caja (Efectivo)
            </h4>

            <div className="space-y-1 text-lg">
              <div className="flex items-baseline justify-between gap-3">
                <span>Caja inicial</span>
                <span className="font-bold tabular-nums">
                  {formatCurrency(shiftSummary.openingFund)}
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-3">
                <span>
                  <span className="font-bold mr-1" style={{ color: palette.inkGreen }}>
                    +
                  </span>
                  Ventas en efectivo
                </span>
                <span className="font-bold tabular-nums">
                  {formatCurrency(shiftSummary.cashSales)}
                </span>
              </div>

              {shiftSummary.cashEntries > 0 && (
                <div
                  className="flex items-baseline justify-between gap-3"
                  style={{ color: palette.inkGreen }}
                >
                  <span>
                    <span className="font-bold mr-1">+</span>
                    Reposiciones / entradas
                  </span>
                  <span className="font-bold tabular-nums">
                    +{formatCurrency(shiftSummary.cashEntries)}
                  </span>
                </div>
              )}

              {shiftSummary.expenses > 0 && (
                <div
                  className="flex items-baseline justify-between gap-3"
                  style={{ color: palette.inkRed }}
                >
                  <span>
                    <span className="font-bold mr-1">−</span>
                    Compras del turno
                  </span>
                  <span className="font-bold tabular-nums">
                    −{formatCurrency(shiftSummary.expenses)}
                  </span>
                </div>
              )}

              {shiftSummary.withdrawals > 0 && (
                <div
                  className="flex items-baseline justify-between gap-3"
                  style={{ color: palette.inkRed }}
                >
                  <span>
                    <span className="font-bold mr-1">−</span>
                    Retiros de caja
                  </span>
                  <span className="font-bold tabular-nums">
                    −{formatCurrency(shiftSummary.withdrawals)}
                  </span>
                </div>
              )}

              {shiftSummary.deposits > 0 && (
                <div
                  className="flex items-baseline justify-between gap-3"
                  style={{ color: palette.inkRed }}
                >
                  <span>
                    <span className="font-bold mr-1">−</span>
                    Depósitos
                  </span>
                  <span className="font-bold tabular-nums">
                    −{formatCurrency(shiftSummary.deposits)}
                  </span>
                </div>
              )}

              <div
                className="pt-2 mt-2 border-t-2 flex items-baseline justify-between gap-3"
                style={{ borderColor: palette.inkPrimary }}
              >
                <span className="text-xl font-bold">Resultado esperado</span>
                <span className="text-xl font-bold tabular-nums">
                  {formatCurrency(shiftSummary.expectedCash)}
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-3 pt-0.5">
                <span className="font-bold">Caja final (real contada)</span>
                <span className="text-xl font-bold tabular-nums">
                  {shiftSummary.counted ? formatCurrency(shiftSummary.actualCash) : 'Sin contar'}
                </span>
              </div>

              <div
                className="mt-1.5 pt-2 border-t border-dashed flex flex-wrap items-baseline justify-between gap-2"
                style={{ borderColor: palette.inkRule }}
              >
                {!shiftSummary.counted ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                    <span className="text-base italic" style={{ color: palette.inkMuted }}>
                      Aún no se captura la caja final real
                    </span>
                    {hasRealData && (
                      <button
                        type="button"
                        onClick={() => onGoToShiftCut(shiftSummary.shift)}
                        className="font-sans text-xs font-semibold px-2.5 py-1 rounded border transition-colors cursor-pointer whitespace-nowrap"
                        style={{
                          borderColor: palette.inkRule,
                          color: palette.inkPrimary,
                        }}
                      >
                        Capturar en Corte
                      </button>
                    )}
                  </div>
                ) : diffIsZero ? (
                  <>
                    <span className="text-lg font-bold" style={{ color: palette.inkGreen }}>
                      Comparación: Cuadra exacto (Todo OK)
                    </span>
                    <span
                      className="text-xl font-bold tabular-nums border-b-2"
                      style={{ color: palette.inkGreen, borderColor: palette.inkGreen }}
                    >
                      $0.00
                    </span>
                  </>
                ) : diffIsSurplus ? (
                  <>
                    <span className="text-lg font-bold" style={{ color: palette.inkAmber }}>
                      Comparación: Sobrante en caja
                    </span>
                    <span
                      className="text-xl font-bold tabular-nums border-b-2"
                      style={{ color: palette.inkAmber, borderColor: palette.inkAmber }}
                    >
                      {formatSignedCurrency(shiftSummary.difference)}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-lg font-bold" style={{ color: palette.inkRed }}>
                      Comparación: Faltante en caja
                    </span>
                    <span
                      className="text-xl font-bold tabular-nums border-b-2"
                      style={{ color: palette.inkRed, borderColor: palette.inkRed }}
                    >
                      {formatSignedCurrency(shiftSummary.difference)}
                    </span>
                  </>
                )}
              </div>
            </div>
          </section>
        </div>

        {/* PARTE INFERIOR: Lista de Compras y Retiros */}
        <section className="space-y-2.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h4
              className="text-xl font-bold underline decoration-2 underline-offset-4"
              style={{ textDecorationColor: palette.inkRule, fontFamily: palette.fontFamily }}
            >
              Lista de Compras y Retiros
            </h4>
            {outflows.length > 0 && (
              <span className="text-sm" style={{ color: palette.inkMuted }}>
                {outflows.length} {outflows.length === 1 ? 'concepto' : 'conceptos'}
              </span>
            )}
          </div>

          {outflows.length === 0 ? (
            <p className="text-lg italic py-1" style={{ color: palette.inkMuted }}>
              Sin compras ni retiros registrados en este turno.
            </p>
          ) : (
            <div className="space-y-1 text-lg">
              {outflows.map((item, idx) => (
                <div
                  key={item.id}
                  className="flex items-baseline justify-between gap-4 py-0.5 border-b border-dotted"
                  style={{ borderColor: palette.gridStroke }}
                >
                  <div className="min-w-0">
                    <span className="mr-2" style={{ color: palette.inkMuted }}>
                      {idx + 1}.
                    </span>
                    <span className="font-bold">{item.concept}</span>
                    <span className="text-sm ml-2" style={{ color: palette.inkMuted }}>
                      ({item.kind} · {item.time})
                    </span>
                  </div>
                  <span
                    className="font-bold tabular-nums shrink-0"
                    style={{ color: palette.inkRed }}
                  >
                    {formatCurrency(item.amount)}
                  </span>
                </div>
              ))}

              <div
                className="pt-2 mt-2 border-t-2 flex items-baseline justify-between gap-4"
                style={{ borderColor: palette.inkPrimary }}
              >
                <span className="text-xl font-bold">Suma total compras y retiros</span>
                <span
                  className="text-2xl font-bold tabular-nums border-b-4 border-double pb-0.5"
                  style={{ color: palette.inkRed, borderColor: palette.inkRed }}
                >
                  {formatCurrency(outflowsTotal)}
                </span>
              </div>
            </div>
          )}

          {entriesList.length > 0 && (
            <div
              className="pt-3.5 mt-3.5 border-t border-dashed space-y-1 text-base"
              style={{ borderColor: palette.inkRule }}
            >
              <div className="font-bold" style={{ color: palette.inkGreen }}>
                Reposiciones / entradas registradas:
              </div>
              {entriesList.map((e) => (
                <div key={e.id} className="flex items-baseline justify-between gap-4">
                  <span>
                    • {e.concept}{' '}
                    <span className="text-sm" style={{ color: palette.inkMuted }}>
                      ({e.time})
                    </span>
                  </span>
                  <span className="font-bold tabular-nums" style={{ color: palette.inkGreen }}>
                    +{formatCurrency(e.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Líneas de firma opcionales */}
        {style.showSignatureLine && (
          <div className="mt-10 pt-2 grid grid-cols-1 sm:grid-cols-2 gap-8 sm:gap-12">
            <div className="text-center">
              <div className="border-t pt-1.5 text-sm" style={{ borderColor: palette.inkRule, color: palette.inkMuted }}>
                Firma entrega turno
              </div>
            </div>
            <div className="text-center">
              <div className="border-t pt-1.5 text-sm" style={{ borderColor: palette.inkRule, color: palette.inkMuted }}>
                Firma recibe / administración
              </div>
            </div>
          </div>
        )}

        {/* Pie de página personalizable */}
        <div
          className="mt-5 text-right text-xs"
          style={{ color: palette.inkMuted }}
        >
          {footerText}
        </div>
      </div>
    </article>
  );
}

function NotebookOrdersPage({
  cut,
  shiftSummary,
  shiftOrders,
  style,
  businessName,
  ordersLabelPlural,
  isUnifiedDay = false,
}: {
  cut: DailyCut;
  shiftSummary: ShiftSummary;
  shiftOrders: OrderRecord[];
  style: NotebookCustomization;
  businessName: string;
  ordersLabelPlural: string;
  isUnifiedDay?: boolean;
}) {
  const weekday = getWeekdayEs(cut.date);
  const formattedDate = formatDateShortEs(cut.date);
  const palette = useMemo(() => resolveNotebookPalette(style), [style]);
  const patternStyles = useMemo(
    () => buildPatternStyles(style.pattern, palette.gridStroke),
    [style.pattern, palette.gridStroke],
  );

  const brandTitle = style.customTitle.trim() || businessName || 'POS & Data';
  const footerText =
    style.customFooter.trim() ||
    (businessName && businessName !== 'POS & Data' ? `POS & Data · ${businessName}` : 'POS & Data');

  const sortedOrders = useMemo(
    () => [...shiftOrders].sort((a, b) => a.time.localeCompare(b.time) || a.folio.localeCompare(b.folio)),
    [shiftOrders],
  );

  const totalAmount = useMemo(
    () => roundMoney(sortedOrders.reduce((acc, o) => acc + o.amount, 0)),
    [sortedOrders],
  );

  const contentPaddingLeft = style.showSpiral
    ? style.showMarginLine
      ? 'pl-15 sm:pl-21'
      : 'pl-13 sm:pl-16'
    : style.showMarginLine
      ? 'pl-10 sm:pl-14'
      : 'pl-5 sm:pl-9';

  const marginLeftClass = style.showSpiral ? 'left-12 sm:left-16' : 'left-6 sm:left-9';
  const marginSecondLeftClass = style.showSpiral
    ? 'left-[51px] sm:left-[67px]'
    : 'left-[27px] sm:left-[39px]';

  return (
    <article
      className={`relative overflow-hidden w-full max-w-5xl mx-auto transition-colors duration-200 ${
        style.showSpiral ? 'rounded-r-xl rounded-l-sm' : 'rounded-xl'
      }`}
      style={{
        backgroundColor: palette.paperBg,
        border: `1px solid ${palette.paperBorder}`,
        color: palette.inkPrimary,
        fontFamily: palette.fontFamily,
        boxShadow: `0 12px 30px rgba(0, 0, 0, 0.24), 4px 4px 0 ${palette.stackBack1}, 5px 5px 0 rgba(0, 0, 0, 0.12), 8px 8px 0 ${palette.stackBack2}`,
        ...patternStyles,
      }}
    >
      {style.showSpiral && (
        <div
          aria-hidden="true"
          className="absolute left-0 top-0 bottom-0 w-10 sm:w-12 flex flex-col justify-evenly items-center py-4 pointer-events-none select-none z-10"
          style={{
            background: `linear-gradient(to right, ${palette.spineFrom}, ${palette.spineVia} 65%, transparent)`,
          }}
        >
          {SPIRAL_RINGS.map((idx) => (
            <div key={idx} className="relative flex items-center w-full justify-center">
              <div className="absolute -left-1.5 w-6 sm:w-7 h-2 rounded-full bg-gradient-to-b from-[#94A3B8] via-[#475569] to-[#1E293B] shadow-xs" />
              <div
                className="w-3 h-3 rounded-full border border-black/25 ml-2.5 sm:ml-3 shadow-inner"
                style={{ backgroundColor: palette.holeFill }}
              />
            </div>
          ))}
        </div>
      )}

      {style.showMarginLine && (
        <>
          <div
            aria-hidden="true"
            className={`absolute top-0 bottom-0 ${marginLeftClass} w-[1.5px] pointer-events-none`}
            style={{ backgroundColor: palette.marginLine }}
          />
          <div
            aria-hidden="true"
            className={`absolute top-0 bottom-0 ${marginSecondLeftClass} w-[1px] pointer-events-none`}
            style={{ backgroundColor: palette.marginLineSoft }}
          />
        </>
      )}

      <div className={`relative ${contentPaddingLeft} pr-4 sm:pr-9 py-6 sm:py-7`}>
        <header className="pb-3.5 mb-5 border-b-2" style={{ borderColor: palette.inkRule }}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1.5">
            <div>
              <h3
                className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight"
                style={{ fontFamily: palette.fontFamily }}
              >
                {isUnifiedDay
                  ? `${ordersLabelPlural} Cerradas · Día Completo (T1 + T2)`
                  : `${ordersLabelPlural} Cerradas · Turno ${shiftSummary.shift}`}
              </h3>
              <p className="text-sm sm:text-base" style={{ color: palette.inkMuted }}>
                {brandTitle} · Sucursal:{' '}
                <span className="font-bold" style={{ color: palette.inkPrimary }}>
                  {cut.branchName}
                </span>
              </p>
            </div>
            <div className="text-base sm:text-lg leading-snug sm:text-right">
              <div>
                <span style={{ color: palette.inkMuted }}>Fecha: </span>
                <span className="font-bold tabular-nums">{formattedDate}</span>
                <span className="mx-1.5" style={{ color: palette.inkMuted }}>
                  ·
                </span>
                <span className="font-bold">{weekday}</span>
              </div>
              <div>
                <span style={{ color: palette.inkMuted }}>Responsable: </span>
                <span className="font-bold underline decoration-dotted underline-offset-4">
                  {shiftSummary.managerName || 'Sin asignar'}
                </span>
              </div>
            </div>
          </div>
        </header>

        {sortedOrders.length === 0 ? (
          <p className="text-lg italic py-8 text-center" style={{ color: palette.inkMuted }}>
            {isUnifiedDay
              ? `Sin ${ordersLabelPlural.toLowerCase()} cerradas en el día.`
              : `Sin ${ordersLabelPlural.toLowerCase()} cerradas en el Turno ${shiftSummary.shift}.`}
          </p>
        ) : (
          <div className="space-y-2">
            {/* Column labels */}
            <div
              className="hidden sm:grid grid-cols-12 gap-2 pb-1.5 border-b text-xs font-bold uppercase tracking-wider"
              style={{ borderColor: palette.inkRule, color: palette.inkMuted }}
            >
              <span className="col-span-2">Folio · Hora</span>
              <span className="col-span-6">Cuenta / Concepto / Productos</span>
              <span className="col-span-2">Pago</span>
              <span className="col-span-2 text-right">Total</span>
            </div>

            {sortedOrders.map((ord, idx) => {
              const meta = parsePosOrderMetadata(ord.posItemsJson);
              const itemsText = meta?.items?.length
                ? meta.items.map((it) => `${it.qty}× ${it.name}`).join(', ')
                : ord.description;
              return (
                <div
                  key={ord.id}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-2 py-2 border-b border-dotted items-baseline"
                  style={{ borderColor: palette.gridStroke }}
                >
                  <div className="sm:col-span-2 flex items-baseline justify-between sm:block">
                    <div>
                      <span className="text-xs mr-1.5" style={{ color: palette.inkMuted }}>
                        {idx + 1}.
                      </span>
                      <span className="font-bold tabular-nums text-base">{ord.folio}</span>
                    </div>
                    <span className="text-xs tabular-nums" style={{ color: palette.inkMuted }}>
                      {isUnifiedDay ? `T${ord.shift} · ${ord.time}` : ord.time}
                    </span>
                  </div>

                  <div className="sm:col-span-6 min-w-0">
                    {ord.accountName && (
                      <span className="font-bold mr-1.5">[{ord.accountName}]</span>
                    )}
                    <span className="text-base leading-snug break-words">
                      {itemsText || 'Venta registrada'}
                    </span>
                    {ord.reopenedCount && ord.reopenedCount > 0 ? (
                      <span
                        className="ml-2 text-xs font-bold"
                        style={{ color: palette.inkAmber }}
                      >
                        (Editada ×{ord.reopenedCount})
                      </span>
                    ) : null}
                  </div>

                  <div
                    className="sm:col-span-2 text-sm flex items-baseline justify-between sm:block"
                    style={{ color: palette.inkMuted }}
                  >
                    <span>{formatOrderPaymentLabel(ord)}</span>
                    <span
                      className="sm:hidden font-bold text-lg tabular-nums"
                      style={{ color: palette.inkPrimary }}
                    >
                      {formatCurrency(ord.amount)}
                    </span>
                  </div>

                  <div className="hidden sm:block sm:col-span-2 text-right font-bold text-lg tabular-nums">
                    {formatCurrency(ord.amount)}
                  </div>
                </div>
              );
            })}

            {/* Totales de la hoja de comandas */}
            <div
              className="pt-3 mt-3 border-t-2 flex flex-wrap items-baseline justify-between gap-4"
              style={{ borderColor: palette.inkPrimary }}
            >
              <div className="text-base" style={{ color: palette.inkMuted }}>
                Total:{' '}
                <strong style={{ color: palette.inkPrimary }}>
                  {sortedOrders.length}{' '}
                  {sortedOrders.length === 1 ? 'cuenta cerrada' : 'cuentas cerradas'}
                </strong>
                {' · '}Efectivo {formatCurrency(shiftSummary.cashSales)} · Tarjeta{' '}
                {formatCurrency(shiftSummary.cardSales)}
              </div>
              <div className="flex items-baseline gap-3">
                <span className="text-xl font-bold">Suma total</span>
                <span
                  className="text-2xl font-bold tabular-nums border-b-4 border-double pb-0.5"
                  style={{ borderColor: palette.inkPrimary }}
                >
                  {formatCurrency(totalAmount)}
                </span>
              </div>
            </div>
          </div>
        )}

        <div className="mt-5 text-right text-xs" style={{ color: palette.inkMuted }}>
          {footerText} · Hoja de {ordersLabelPlural}
        </div>
      </div>
    </article>
  );
}

export function NotebookPreviewView({
  cut,
  cuts = [],
  onSelectCut,
  onReprintCutTicket,
  summary,
  activeBranchName,
  businessName = 'POS & Data',
  businessSector = 'cafeteria',
  orders,
  expenses,
  movements,
  activeShift,
  onActiveShiftChange,
  onGoToShiftCut,
  onCreateNewCut,
}: Props) {
  const sectorCfg = useMemo(() => getSectorConfig(businessSector), [businessSector]);
  const hasRealData = Boolean(cut && summary);
  const [pageMode, setPageMode] = useState<NotebookPageMode>('resumen');
  const [scope, setScope] = useState<NotebookScope>(activeShift);
  const [emptyMode, setEmptyMode] = useState<EmptyPreviewMode>('blank');
  const [style, setStyle] = useState<NotebookCustomization>(loadNotebookCustomization);
  const [customizerOpen, setCustomizerOpen] = useState(false);

  const [capturing, setCapturing] = useState<'copy' | 'share' | 'download' | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'warn'; text: string } | null>(null);
  const [lastShot, setLastShot] = useState<CapturedShot | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  useEffect(() => {
    saveNotebookCustomization(style);
  }, [style]);

  const fallbackData = useMemo(
    () => buildPreviewFallbackData(activeBranchName, emptyMode),
    [activeBranchName, emptyMode],
  );

  const effectiveCut = cut ?? fallbackData.cut;
  const effectiveSummary = summary ?? fallbackData.summary;
  const effectiveOrders = hasRealData ? orders : fallbackData.orders;
  const effectiveExpenses = hasRealData ? expenses : fallbackData.expenses;
  const effectiveMovements = hasRealData ? movements : fallbackData.movements;

  const shift1Orders = useMemo(
    () => effectiveOrders.filter((o) => o.shift === '1'),
    [effectiveOrders],
  );
  const shift2Orders = useMemo(
    () => effectiveOrders.filter((o) => o.shift === '2'),
    [effectiveOrders],
  );
  const shift1Expenses = useMemo(
    () => effectiveExpenses.filter((e) => e.shift === '1'),
    [effectiveExpenses],
  );
  const shift2Expenses = useMemo(
    () => effectiveExpenses.filter((e) => e.shift === '2'),
    [effectiveExpenses],
  );
  const shift1Movements = useMemo(
    () => effectiveMovements.filter((m) => m.shift === '1'),
    [effectiveMovements],
  );
  const shift2Movements = useMemo(
    () => effectiveMovements.filter((m) => m.shift === '2'),
    [effectiveMovements],
  );
  const unifiedDaySummary = useMemo(
    () => buildUnifiedDayNotebookSummary(effectiveCut, effectiveSummary),
    [effectiveCut, effectiveSummary],
  );

  function updateStyle<K extends keyof NotebookCustomization>(
    key: K,
    value: NotebookCustomization[K],
  ) {
    setStyle((prev) => ({ ...prev, [key]: value }));
  }

  function handleResetStyle() {
    setStyle({ ...DEFAULT_NOTEBOOK_CUSTOMIZATION });
  }

  function handleScopeChange(next: NotebookScope) {
    setScope(next);
    setFeedback(null);
    if (next === '1' || next === '2') {
      onActiveShiftChange(next);
    }
  }

  function triggerBlobDownload(blob: Blob, fileName: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  async function tryCopyBlobToClipboard(blob: Blob): Promise<boolean> {
    if (
      typeof navigator === 'undefined' ||
      !navigator.clipboard?.write ||
      typeof ClipboardItem === 'undefined'
    ) {
      return false;
    }
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return true;
    } catch {
      return false;
    }
  }

  async function generateShot(): Promise<CapturedShot> {
    const res = await renderNotebookScreenshotBlob({
      cut: effectiveCut,
      summary: effectiveSummary,
      expenses: effectiveExpenses,
      movements: effectiveMovements,
      scope,
      style,
    });
    setLastShot(res);
    return res;
  }

  useEffect(() => {
    if (!previewOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setPreviewOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [previewOpen]);

  async function handleCopyScreenshot() {
    setCapturing('copy');
    setFeedback(null);
    try {
      const shot = await generateShot();
      const copied = await tryCopyBlobToClipboard(shot.blob);
      if (copied) {
        setFeedback({
          kind: 'ok',
          text: 'Captura HD copiada al portapapeles. Pégala con Ctrl+V en WhatsApp, correo o notas.',
        });
      } else {
        setPreviewOpen(true);
        setFeedback({
          kind: 'warn',
          text: 'Tu navegador restringió el copiado directo. Usa "Descargar PNG" o clic derecho sobre la vista previa para copiarla.',
        });
      }
    } catch (err) {
      setFeedback({
        kind: 'warn',
        text: err instanceof Error ? err.message : 'No se pudo tomar la captura del Notebook.',
      });
    } finally {
      setCapturing(null);
    }
  }

  async function handleShareScreenshot() {
    setCapturing('share');
    setFeedback(null);
    try {
      const shot = await generateShot();
      const file = new File([shot.blob], shot.fileName, { type: 'image/png' });
      const scopeLabel = scope === 'ambos' ? 'Turno 1 y 2' : `Turno ${scope}`;
      const shareData: ShareData = {
        title: `${style.customTitle.trim() || 'POS & Data'} · Corte ${formatDateShortEs(effectiveCut.date)} (${scopeLabel})`,
        text: `Corte de caja ${effectiveCut.branchName} · ${formatDateShortEs(effectiveCut.date)} (${scopeLabel})`,
        files: [file],
      };

      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        try {
          await navigator.share(shareData);
          setFeedback({ kind: 'ok', text: 'Captura compartida correctamente.' });
          return;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') {
            return;
          }
        }
      }

      const copied = await tryCopyBlobToClipboard(shot.blob);
      if (copied) {
        setFeedback({
          kind: 'ok',
          text: 'Captura copiada al portapapeles para compartir (pega directo en WhatsApp Web o descarga el PNG).',
        });
      } else {
        triggerBlobDownload(shot.blob, shot.fileName);
        setFeedback({
          kind: 'ok',
          text: 'Captura descargada en PNG lista para adjuntar y compartir.',
        });
      }
    } catch (err) {
      setFeedback({
        kind: 'warn',
        text: err instanceof Error ? err.message : 'No se pudo preparar la captura para compartir.',
      });
    } finally {
      setCapturing(null);
    }
  }

  async function handleDownloadScreenshot() {
    setCapturing('download');
    setFeedback(null);
    try {
      const shot = await generateShot();
      triggerBlobDownload(shot.blob, shot.fileName);
      setFeedback({ kind: 'ok', text: `Imagen guardada como ${shot.fileName}.` });
    } catch (err) {
      setFeedback({
        kind: 'warn',
        text: err instanceof Error ? err.message : 'No se pudo descargar la captura.',
      });
    } finally {
      setCapturing(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Aviso limpio cuando aún no hay jornadas registradas */}
      {!hasRealData && (
        <div className="bizu-card rounded-xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Vista previa libre sin jornada activa
            </p>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Personaliza tu hoja ahora mismo o alterna entre plantilla en blanco y datos de ejemplo. Cuando abras una jornada real, el cuaderno se llenará automáticamente.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex items-center p-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => setEmptyMode('blank')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  emptyMode === 'blank'
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Hoja en blanco
              </button>
              <button
                type="button"
                onClick={() => setEmptyMode('sample')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  emptyMode === 'sample'
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Ver ejemplo
              </button>
            </div>
            <button
              type="button"
              onClick={onCreateNewCut}
              className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              Abrir jornada
            </button>
          </div>
        </div>
      )}

      {/* Barra de herramientas principal */}
      <div className="bizu-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-[var(--text-primary)]">
                Preview en modo Notebook
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Visualiza o reimprime el resumen de hoy o de cualquier día anterior desde el calendario.
              </p>
            </div>
            {onSelectCut && cuts.length > 0 && (
              <CutHistoryCalendarPicker
                cuts={cuts}
                selectedCutId={cut?.id ?? null}
                onSelectCut={onSelectCut}
                label="Calendario"
              />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasRealData && onReprintCutTicket && (
              <button
                type="button"
                onClick={onReprintCutTicket}
                className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                <span>Reimprimir Ticket</span>
              </button>
            )}
            <button
              type="button"
              disabled={capturing !== null}
              onClick={() => void handleCopyScreenshot()}
              className="bizu-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              {capturing === 'copy' ? (
                <Camera className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{capturing === 'copy' ? 'Capturando...' : 'Capturar y Copiar'}</span>
            </button>

            <button
              type="button"
              disabled={capturing !== null}
              onClick={() => void handleShareScreenshot()}
              className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <Share2 className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              <span>{capturing === 'share' ? 'Preparando...' : 'Compartir'}</span>
            </button>

            <button
              type="button"
              disabled={capturing !== null}
              onClick={() => void handleDownloadScreenshot()}
              className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
              <span>{capturing === 'download' ? 'Guardando...' : 'PNG'}</span>
            </button>
          </div>
        </div>

        {/* Segunda fila: Páginas del Cuaderno, Turno y Personalizar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--border-subtle)]">
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Selector de Página: Resumen vs Lista Individual de Comandas */}
            <div className="inline-flex items-center p-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => setPageMode('resumen')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  pageMode === 'resumen'
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                Hoja 1 · Cierre
              </button>
              <button
                type="button"
                onClick={() => setPageMode('comandas')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  pageMode === 'comandas'
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <ListOrdered className="w-3.5 h-3.5" />
                Hoja 2 · {sectorCfg.ordersLabel} ({effectiveOrders.length})
              </button>
            </div>

            <div className="inline-flex items-center p-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
              {(
                [
                  { id: '1', label: 'Turno 1' },
                  { id: '2', label: 'Turno 2' },
                  { id: 'ambos', label: 'Ambos' },
                ] as { id: NotebookScope; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleScopeChange(opt.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    scope === opt.id
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setCustomizerOpen((prev) => !prev)}
              aria-expanded={customizerOpen}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                customizerOpen
                  ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary-border)] text-[var(--accent-primary)]'
                  : 'bg-[var(--bg-subtle)] border-[var(--border-strong)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{customizerOpen ? 'Ocultar diseño' : 'Personalizar hoja'}</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {lastShot && (
              <button
                type="button"
                onClick={() => setPreviewOpen(true)}
                className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                Ver captura
              </button>
            )}
            {hasRealData ? (
              <button
                type="button"
                onClick={() => onGoToShiftCut(scope === '2' ? '2' : '1')}
                className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Calculator className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                Ir a Corte
              </button>
            ) : (
              <button
                type="button"
                onClick={onCreateNewCut}
                className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                Nueva Jornada
              </button>
            )}
          </div>
        </div>

        {/* Panel de Personalización de la Página del Cuaderno */}
        {customizerOpen && (
          <div className="pt-4 border-t border-[var(--border-subtle)] space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Diseño de la hoja del cuaderno
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  Los cambios se guardan automáticamente y se aplican también en la captura HD.
                </p>
              </div>
              <button
                type="button"
                onClick={handleResetStyle}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] rounded-lg hover:bg-[var(--bg-hover)] transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restablecer clásico
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {/* 1. Tono del papel */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Color del papel
                </label>
                <div className="flex flex-wrap gap-2">
                  {PAPER_OPTIONS.map((opt) => {
                    const active = style.paperTone === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateStyle('paperTone', opt.id)}
                        className={`inline-flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-sm shrink-0 border"
                          style={{ backgroundColor: opt.swatch, borderColor: opt.border }}
                        />
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Patrón de hoja */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Patrón de la hoja
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {PATTERN_OPTIONS.map((opt) => {
                    const active = style.pattern === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateStyle('pattern', opt.id)}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. Color de cuadrícula / líneas */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Color de líneas / cuadrícula
                </label>
                <div className="flex flex-wrap gap-2">
                  {GRID_COLOR_OPTIONS.map((opt) => {
                    const active = style.gridColor === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={style.pattern === 'liso'}
                        onClick={() => updateStyle('gridColor', opt.id)}
                        className={`inline-flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed ${
                          active
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span
                          className="w-3 h-3 rounded-sm shrink-0"
                          style={{ backgroundColor: opt.swatch }}
                        />
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 4. Color de tinta */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Color de pluma / tinta
                </label>
                <div className="flex flex-wrap gap-2">
                  {INK_OPTIONS.map((opt) => {
                    const active = style.inkColor === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateStyle('inkColor', opt.id)}
                        className={`inline-flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span
                          className="w-3 h-3 rounded-sm shrink-0"
                          style={{ backgroundColor: opt.swatch }}
                        />
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 5. Tipografía */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Estilo de letra
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {FONT_OPTIONS.map((opt) => {
                    const active = style.fontStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateStyle('fontStyle', opt.id)}
                        style={{ fontFamily: opt.previewFamily }}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 6. Fondo al exportar PNG */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Fondo de escritorio (en captura PNG)
                </label>
                <div className="flex flex-wrap gap-2">
                  {BACKDROP_OPTIONS.map((opt) => {
                    const active = style.captureBackdrop === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateStyle('captureBackdrop', opt.id)}
                        className={`inline-flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span
                          className="w-3 h-3 rounded-sm shrink-0 border border-black/20"
                          style={{ backgroundColor: opt.swatch }}
                        />
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Elementos y textos editables */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3 border-t border-[var(--border-subtle)]">
              <div className="lg:col-span-5 flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-primary)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={style.showSpiral}
                    onChange={(e) => updateStyle('showSpiral', e.target.checked)}
                    className="w-4 h-4 accent-[var(--accent-primary)] cursor-pointer"
                  />
                  Espiral metálico
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-primary)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={style.showMarginLine}
                    onChange={(e) => updateStyle('showMarginLine', e.target.checked)}
                    className="w-4 h-4 accent-[var(--accent-primary)] cursor-pointer"
                  />
                  Margen rojo doble
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-primary)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={style.showSignatureLine}
                    onChange={(e) => updateStyle('showSignatureLine', e.target.checked)}
                    className="w-4 h-4 accent-[var(--accent-primary)] cursor-pointer"
                  />
                  Líneas de firma
                </label>
              </div>

              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="nb-custom-title"
                    className="block text-[11px] font-medium text-[var(--text-muted)] mb-1"
                  >
                    Título en encabezado
                  </label>
                  <input
                    id="nb-custom-title"
                    type="text"
                    maxLength={48}
                    value={style.customTitle}
                    onChange={(e) => updateStyle('customTitle', e.target.value)}
                    placeholder="POS & Data"
                    className="bizu-input w-full px-3 py-1.5 text-xs rounded-lg"
                  />
                </div>
                <div>
                  <label
                    htmlFor="nb-custom-footer"
                    className="block text-[11px] font-medium text-[var(--text-muted)] mb-1"
                  >
                    Texto al pie de página
                  </label>
                  <input
                    id="nb-custom-footer"
                    type="text"
                    maxLength={64}
                    value={style.customFooter}
                    onChange={(e) => updateStyle('customFooter', e.target.value)}
                    placeholder="POS & Data"
                    className="bizu-input w-full px-3 py-1.5 text-xs rounded-lg"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Aviso compacto de estado de captura */}
        {feedback && (
          <div
            role="status"
            className={`px-3.5 py-2.5 rounded-xl text-xs flex flex-wrap items-center justify-between gap-2 ${
              feedback.kind === 'ok'
                ? 'bg-[var(--status-ok-bg)] border border-[var(--status-ok-border)] text-[var(--status-ok)]'
                : 'bg-[var(--status-warn-bg)] border border-[var(--status-warn-border)] text-[var(--status-warn)]'
            }`}
          >
            <div className="flex items-center gap-2">
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="hover:underline shrink-0 cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        )}
      </div>

      {/* Hojas del Cuaderno (en "Ambos" se unifica todo el día en una sola hoja y cuenta) */}
      <div className="pb-4 space-y-6">
        {pageMode === 'resumen' ? (
          scope === 'ambos' ? (
            <NotebookPage
              cut={effectiveCut}
              shiftSummary={unifiedDaySummary}
              shiftExpenses={effectiveExpenses}
              shiftMovements={effectiveMovements}
              style={style}
              businessName={businessName}
              hasRealData={hasRealData}
              isUnifiedDay
              onGoToShiftCut={onGoToShiftCut}
            />
          ) : scope === '1' ? (
            <NotebookPage
              cut={effectiveCut}
              shiftSummary={effectiveSummary.shift1}
              shiftExpenses={shift1Expenses}
              shiftMovements={shift1Movements}
              style={style}
              businessName={businessName}
              hasRealData={hasRealData}
              onGoToShiftCut={onGoToShiftCut}
            />
          ) : (
            <NotebookPage
              cut={effectiveCut}
              shiftSummary={effectiveSummary.shift2}
              shiftExpenses={shift2Expenses}
              shiftMovements={shift2Movements}
              style={style}
              businessName={businessName}
              hasRealData={hasRealData}
              onGoToShiftCut={onGoToShiftCut}
            />
          )
        ) : scope === 'ambos' ? (
          <NotebookOrdersPage
            cut={effectiveCut}
            shiftSummary={unifiedDaySummary}
            shiftOrders={effectiveOrders}
            style={style}
            businessName={businessName}
            ordersLabelPlural={sectorCfg.ordersLabel}
            isUnifiedDay
          />
        ) : scope === '1' ? (
          <NotebookOrdersPage
            cut={effectiveCut}
            shiftSummary={effectiveSummary.shift1}
            shiftOrders={shift1Orders}
            style={style}
            businessName={businessName}
            ordersLabelPlural={sectorCfg.ordersLabel}
          />
        ) : (
          <NotebookOrdersPage
            cut={effectiveCut}
            shiftSummary={effectiveSummary.shift2}
            shiftOrders={shift2Orders}
            style={style}
            businessName={businessName}
            ordersLabelPlural={sectorCfg.ordersLabel}
          />
        )}
      </div>

      {/* Modal de vista previa de la captura generada */}
      {previewOpen && lastShot && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Vista previa de captura del modo Notebook"
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setPreviewOpen(false)}
        >
          <div
            className="w-full max-w-4xl max-h-[90vh] bizu-card rounded-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-display text-sm font-bold text-[var(--text-primary)] truncate">
                  Captura lista · {lastShot.fileName}
                </h3>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Puedes copiarla, compartirla o hacer clic derecho sobre la imagen.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg cursor-pointer"
                aria-label="Cerrar vista previa"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-auto p-4 bg-[#120E1C] flex items-start justify-center">
              <img
                src={lastShot.dataUrl}
                alt="Captura de pantalla del modo Notebook de POS & Data"
                className="max-w-full h-auto rounded-lg shadow-xl"
              />
            </div>

            <div className="px-5 py-3.5 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => void handleCopyScreenshot()}
                className="bizu-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                Copiar al portapapeles
              </button>
              <button
                type="button"
                onClick={() => void handleShareScreenshot()}
                className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                Compartir
              </button>
              <button
                type="button"
                onClick={() => triggerBlobDownload(lastShot.blob, lastShot.fileName)}
                className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
                Descargar PNG
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
