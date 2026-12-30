import type { CSSProperties } from 'react';
import type {
  CashMovementRecord,
  DailyCut,
  DaySummary,
  ExpenseRecord,
  ShiftId,
  ShiftSummary,
  TicketWidth,
} from '../types/bizu';
import {
  DEFAULT_TICKET_CUSTOMIZATION,
  type TicketCustomization,
  type TicketFontSize,
  type TicketSeparatorStyle,
} from '../utils/appPreferences';
import {
  formatCurrency,
  formatDateShortEs,
  formatSignedCurrency,
} from '../utils/calculations';

interface Props {
  cut: DailyCut;
  summary: DaySummary;
  expenses: ExpenseRecord[];
  movements?: CashMovementRecord[];
  width: TicketWidth;
  includeExpensesDetail: boolean;
  config?: TicketCustomization;
  scope?: 'day' | 'shift1';
  isPrintMount?: boolean;
}

export interface TicketOutflowItem {
  id: string;
  concept: string;
  kindLabel: string;
  code: string;
  shift: ShiftId;
  time: string;
  amount: number;
}

export function buildTicketOutflowItems(
  expenses: ExpenseRecord[],
  movements: CashMovementRecord[] = [],
): TicketOutflowItem[] {
  const expItems: TicketOutflowItem[] = expenses.map((exp) => ({
    id: `exp_${exp.id}`,
    concept: (exp.concept || 'Compra / Gasto').trim(),
    kindLabel: exp.category?.trim() ? `Compra (${exp.category.trim()})` : 'Compra',
    code: exp.folio,
    shift: exp.shift,
    time: exp.time,
    amount: exp.amount,
  }));

  const movItems: TicketOutflowItem[] = movements
    .filter((m) => m.type === 'retiro' || m.type === 'deposito')
    .map((m) => ({
      id: `mov_${m.id}`,
      concept: (m.concept || (m.type === 'deposito' ? 'Depósito de caja' : 'Retiro de caja')).trim(),
      kindLabel: m.type === 'deposito' ? 'Depósito' : 'Retiro',
      code: m.type === 'deposito' ? 'DEP' : 'RET',
      shift: m.shift,
      time: m.time,
      amount: m.amount,
    }));

  return [...expItems, ...movItems].sort((a, b) => {
    if (a.shift !== b.shift) return a.shift.localeCompare(b.shift);
    return a.time.localeCompare(b.time);
  });
}

const hasAmount = (v: number) => Math.abs(v) >= 0.005;

function getDividerClass(style: TicketSeparatorStyle): string {
  switch (style) {
    case 'solid':
      return 'border-b border-solid border-black';
    case 'dotted':
      return 'border-b border-dotted border-black';
    case 'double':
      return 'border-b-[3px] border-double border-black';
    case 'dashed':
    default:
      return 'border-b border-dashed border-black';
  }
}

function getCutFontClass(width: TicketWidth, size: TicketFontSize): string {
  const is58 = width === '58mm';
  if (size === 'compact') {
    return is58 ? 'text-[10.5px] leading-[1.3]' : 'text-[11.5px] leading-[1.32]';
  }
  if (size === 'large') {
    return is58 ? 'text-[12.5px] leading-[1.38]' : 'text-[13.5px] leading-[1.42]';
  }
  return is58 ? 'text-[11.5px] leading-[1.34]' : 'text-[12.5px] leading-[1.36]';
}

function TicketRow({
  label,
  value,
  bold = false,
}: {
  label: string;
  value: string;
  bold?: boolean;
}) {
  return (
    <div className={`flex justify-between gap-2 ${bold ? 'font-bold' : ''}`}>
      <span className="truncate">{label}</span>
      <span className="shrink-0 tabular-nums">{value}</span>
    </div>
  );
}

function ShiftTicketBlock({
  shift,
  divider,
}: {
  shift: ShiftSummary;
  divider: string;
}) {
  const hasActivity =
    hasAmount(shift.openingFund) ||
    hasAmount(shift.totalSales) ||
    hasAmount(shift.cashEntries) ||
    hasAmount(shift.totalOutflows) ||
    shift.counted;

  if (!hasActivity) {
    return null;
  }

  const diffLabel =
    Math.abs(shift.difference) < 0.005
      ? 'OK ($0.00)'
      : `${shift.difference > 0 ? 'SOB ' : 'FAL '}${formatSignedCurrency(shift.difference)}`;

  return (
    <div className={`space-y-0.5 py-1.5 ${divider}`}>
      <div className="font-bold">
        TURNO {shift.shift} {shift.shift === '1' ? '(MATUTINO)' : '(VESPERTINO)'}
      </div>
      <div>Resp: {shift.managerName || 'Sin asignar'}</div>
      {hasAmount(shift.openingFund) && (
        <TicketRow label="Fondo inicial" value={formatCurrency(shift.openingFund)} />
      )}
      {hasAmount(shift.cashSales) && (
        <TicketRow label="Vta Efectivo" value={formatCurrency(shift.cashSales)} />
      )}
      {hasAmount(shift.cardSales) && (
        <TicketRow label="Vta Tarjeta" value={formatCurrency(shift.cardSales)} />
      )}
      {hasAmount(shift.transferSales) && (
        <TicketRow label="Vta Transfer." value={formatCurrency(shift.transferSales)} />
      )}
      {hasAmount(shift.couponSales) && (
        <TicketRow label="Vta Cupon" value={formatCurrency(shift.couponSales)} />
      )}
      {hasAmount(shift.otherSales) && (
        <TicketRow label="Vta Otros" value={formatCurrency(shift.otherSales)} />
      )}
      {hasAmount(shift.totalSales) && (
        <TicketRow label={`Total Vtas T${shift.shift}`} value={formatCurrency(shift.totalSales)} bold />
      )}
      {hasAmount(shift.cashEntries) && (
        <TicketRow label="(+) Entradas/Rep" value={formatCurrency(shift.cashEntries)} />
      )}
      {hasAmount(shift.expenses) && (
        <TicketRow label="(-) Compras caja" value={formatCurrency(shift.expenses)} />
      )}
      {hasAmount(shift.withdrawals) && (
        <TicketRow label="(-) Retiros" value={formatCurrency(shift.withdrawals)} />
      )}
      {hasAmount(shift.deposits) && (
        <TicketRow label="(-) Depositos" value={formatCurrency(shift.deposits)} />
      )}
      {(hasAmount(shift.expectedCash) || shift.counted) && (
        <TicketRow label="Efvo Teorico" value={formatCurrency(shift.expectedCash)} bold />
      )}
      {shift.counted && (
        <>
          <TicketRow label="Caja Real" value={formatCurrency(shift.actualCash)} />
          <TicketRow label="Diferencia" value={diffLabel} bold />
        </>
      )}
    </div>
  );
}

export function ThermalTicket({
  cut,
  summary,
  expenses,
  movements = [],
  width,
  includeExpensesDetail,
  config = DEFAULT_TICKET_CUSTOMIZATION,
  scope = 'day',
  isPrintMount = false,
}: Props) {
  const isShift1Checkpoint = scope === 'shift1';
  const scopedExpenses = isShift1Checkpoint
    ? expenses.filter((e) => e.shift === '1')
    : expenses;
  const scopedMovements = isShift1Checkpoint
    ? movements.filter((m) => m.shift === '1')
    : movements;
  const outflowItems = buildTicketOutflowItems(scopedExpenses, scopedMovements);
  const widthClass =
    width === '80mm'
      ? isPrintMount
        ? 'ticket-80mm'
        : 'w-[302px]'
      : isPrintMount
        ? 'ticket-58mm'
        : 'w-[220px]';

  const divider = getDividerClass(config.separatorStyle);
  const fontClass = getCutFontClass(width, config.fontSize);
  const alignClass = config.headerAlign === 'left' ? 'text-left' : 'text-center';

  const businessName = config.businessName.trim() || 'POS & DATA';
  const cutTitle = isShift1Checkpoint
    ? 'CORTE PARCIAL · TURNO 1'
    : config.cutTitle.trim() || 'CORTE DE CAJA DIARIO';
  const signatureLabel = config.cutSignatureLabel.trim() || `Firma de Conformidad · ${businessName}`;

  const totalWithdrawalsAndDeposits = summary.totalWithdrawals + summary.totalDeposits;
  const anyCounted = summary.shift1.counted || summary.shift2.counted;
  const hasSummaryRows =
    summary.totalOrderCount > 0 ||
    hasAmount(summary.totalSales) ||
    hasAmount(summary.totalCashEntries) ||
    hasAmount(summary.totalExpenses) ||
    hasAmount(totalWithdrawalsAndDeposits) ||
    anyCounted;

  const printCalibrationStyle = isPrintMount
    ? ({
        '--ticket-print-width-80': `${config.printableWidthMm80 ?? 70}mm`,
        '--ticket-print-width-58': `${config.printableWidthMm58 ?? 48}mm`,
        '--ticket-print-offset-x': `${config.printOffsetXMm ?? 0}mm`,
      } as CSSProperties)
    : undefined;

  return (
    <div
      style={printCalibrationStyle}
      className={`${
        isPrintMount
          ? `hidden print-only-ticket ${widthClass}`
          : `mx-auto bg-white text-black border border-black/20 p-4 shadow-xs ${widthClass}`
      } ${fontClass} font-mono-num`}
    >
      {/* Header */}
      <div className={`${alignClass} pb-2 ${divider} space-y-0.5`}>
        {config.showLogo && config.logoDataUrl && (
          <div
            className={`pb-1.5 flex ${
              (config.logoAlign ?? (config.headerAlign === 'left' ? 'left' : 'center')) === 'left'
                ? 'justify-start'
                : config.logoAlign === 'right'
                  ? 'justify-end'
                  : 'justify-center'
            }`}
          >
            <img
              data-ticket-logo="true"
              src={config.logoDataUrl}
              alt={businessName}
              referrerPolicy="no-referrer"
              style={{
                height: `${Math.min(140, Math.max(24, config.logoHeightPx || 44))}px`,
                opacity: Math.min(100, Math.max(5, config.logoOpacity ?? 100)) / 100,
              }}
              className="w-auto max-w-[94%] object-contain grayscale contrast-125"
            />
          </div>
        )}
        <div
          className={`text-sm font-bold tracking-wider ${
            config.uppercaseBusinessName ? 'uppercase' : ''
          }`}
        >
          {businessName}
        </div>
        {config.subtitle.trim() && <div className="font-semibold text-black">{config.subtitle.trim()}</div>}
        <div className="font-bold text-black">{cutTitle}</div>
        {config.showBranchName && <div className="font-semibold text-black">Sucursal: {cut.branchName}</div>}
        {config.customAddress.trim() && (
          <div className="font-medium text-black whitespace-pre-line">{config.customAddress.trim()}</div>
        )}
        {config.phone.trim() && <div className="font-medium text-black">{config.phone.trim()}</div>}
        {config.rfcOrTaxId.trim() && <div className="font-medium text-black">{config.rfcOrTaxId.trim()}</div>}
        {config.showDateTime && <div className="font-medium text-black">Fecha: {formatDateShortEs(cut.date)}</div>}
        <div className="font-semibold text-black">
          Estado:{' '}
          {isShift1Checkpoint
            ? 'CHECKPOINT T1 · JORNADA ABIERTA'
            : cut.status === 'cerrado'
              ? 'CERRADO / VALIDADO'
              : 'ABIERTO (BORRADOR)'}
        </div>
      </div>

      {/* Turno 1 (se omite si no tiene conceptos registrados, excepto en ticket parcial T1) */}
      <ShiftTicketBlock shift={summary.shift1} divider={divider} />

      {cut.shift1CheckpointAt && (
        <div className={`py-1 ${divider} text-[10.5px] font-semibold text-black`}>
          <div>Checkpoint T1: {cut.shift1CheckpointAt}</div>
          {cut.shift1CheckpointBy && <div>Entrego T1: {cut.shift1CheckpointBy}</div>}
        </div>
      )}

      {/* Turno 2 (solo en corte del día completo) */}
      {!isShift1Checkpoint && <ShiftTicketBlock shift={summary.shift2} divider={divider} />}

      {/* Detalle de Salidas opcional (solo concepto y precio total) */}
      {includeExpensesDetail && outflowItems.length > 0 && (
        <div className={`py-1.5 ${divider} space-y-0.5`}>
          <div className="font-bold">DETALLE DE SALIDAS ({outflowItems.length})</div>
          {outflowItems.map((item) => (
            <div key={item.id} className="flex justify-between gap-2">
              <span className="truncate">{item.concept}</span>
              <span className="shrink-0 tabular-nums">{formatCurrency(item.amount)}</span>
            </div>
          ))}
        </div>
      )}

      {/* Resumen Consolidado Final (solo en corte completo del día) */}
      {!isShift1Checkpoint && (
        <div className={`py-2 ${divider} space-y-0.5`}>
          <div className="font-bold text-center mb-1">RESUMEN CONSOLIDADO DEL DIA</div>
          {!hasSummaryRows ? (
            <div className="text-center font-medium text-black py-1">Sin movimientos registrados</div>
          ) : (
            <>
              {summary.totalOrderCount > 0 && (
                <TicketRow label="Comandas totales" value={String(summary.totalOrderCount)} />
              )}
              {hasAmount(summary.totalCashSales) && (
                <TicketRow label="Efvo T1 + T2" value={formatCurrency(summary.totalCashSales)} bold />
              )}
              {hasAmount(summary.totalCardSales) && (
                <TicketRow label="Tarjeta T1 + T2" value={formatCurrency(summary.totalCardSales)} />
              )}
              {hasAmount(summary.totalTransferSales) && (
                <TicketRow
                  label="Transfer. T1 + T2"
                  value={formatCurrency(summary.totalTransferSales)}
                />
              )}
              {hasAmount(summary.totalCouponSales) && (
                <TicketRow label="Cupon T1 + T2" value={formatCurrency(summary.totalCouponSales)} />
              )}
              {hasAmount(summary.totalOtherSales) && (
                <TicketRow label="Otros T1 + T2" value={formatCurrency(summary.totalOtherSales)} />
              )}
              {hasAmount(summary.totalSales) && (
                <TicketRow label="VENTA TOTAL DIA" value={formatCurrency(summary.totalSales)} bold />
              )}
              {hasAmount(summary.totalCashEntries) && (
                <TicketRow
                  label="(+) Entradas/Rep"
                  value={formatCurrency(summary.totalCashEntries)}
                />
              )}
              {hasAmount(summary.totalExpenses) && (
                <TicketRow
                  label="COMPRAS TOTALES"
                  value={formatCurrency(summary.totalExpenses)}
                  bold
                />
              )}
              {hasAmount(totalWithdrawalsAndDeposits) && (
                <TicketRow
                  label="Retiros + Depos."
                  value={formatCurrency(totalWithdrawalsAndDeposits)}
                />
              )}
              {anyCounted && (
                <TicketRow
                  label="Dif. Neta Caja"
                  value={
                    Math.abs(summary.totalDifference) < 0.005
                      ? 'OK ($0.00)'
                      : formatSignedCurrency(summary.totalDifference)
                  }
                  bold
                />
              )}
            </>
          )}
        </div>
      )}

      {/* Observaciones */}
      {!isShift1Checkpoint && cut.observations.trim() && (
        <div className={`py-1.5 ${divider}`}>
          <div className="font-bold">OBSERVACIONES:</div>
          <div className="whitespace-pre-wrap break-words">{cut.observations.trim()}</div>
        </div>
      )}

      {/* Validación y Una Sola Firma */}
      <div className="pt-3 space-y-3 text-center">
        {!isShift1Checkpoint && cut.status === 'cerrado' && (
          <div className="text-left space-y-0.5">
            <div>Valido: {cut.closedBy}</div>
            <div>Cierre: {cut.closedAt}</div>
          </div>
        )}
        {isShift1Checkpoint && (
          <div className="text-center font-bold text-[10.5px] text-black">
            Jornada abierta · Continúa Turno 2
          </div>
        )}
        {config.showCutSignatureLine && (
          <>
            <div className="pt-8 border-b border-black" />
            <div className="text-[11px] font-semibold text-black">
              {isShift1Checkpoint ? 'Firma Entrega Turno 1' : signatureLabel}
            </div>
          </>
        )}

        {config.showAppBrandFooter && (
          <div className="pt-2 text-[10.5px] font-semibold text-black">
            {isShift1Checkpoint
              ? '*** CHECKPOINT TURNO 1 · POS & DATA ***'
              : '*** FIN DEL CORTE · POS & DATA ***'}
          </div>
        )}
      </div>
    </div>
  );
}

export function buildPlainTextTicket(
  cut: DailyCut,
  summary: DaySummary,
  expenses: ExpenseRecord[],
  includeExpensesDetail: boolean,
  config: TicketCustomization = DEFAULT_TICKET_CUSTOMIZATION,
  movements: CashMovementRecord[] = [],
): string {
  const line =
    config.separatorStyle === 'double'
      ? '=========================================='
      : config.separatorStyle === 'dotted'
        ? '..........................................'
        : config.separatorStyle === 'solid'
          ? '__________________________________________'
          : '------------------------------------------';

  const row = (l: string, r: string) => {
    const pad = Math.max(1, 42 - l.length - r.length);
    return `${l}${' '.repeat(pad)}${r}`;
  };

  const centerText = (txt: string) => {
    const trimmed = txt.trim();
    if (!trimmed) return '';
    if (config.headerAlign === 'left' || trimmed.length >= 42) return trimmed;
    const pad = Math.floor((42 - trimmed.length) / 2);
    return `${' '.repeat(pad)}${trimmed}`;
  };

  const businessName = (config.businessName.trim() || 'POS & DATA');
  const displayBizName = config.uppercaseBusinessName ? businessName.toUpperCase() : businessName;
  const cutTitle = config.cutTitle.trim() || 'Corte de Caja Diario';
  const signatureLabel = config.cutSignatureLabel.trim() || `Firma de Conformidad - ${businessName}`;

  const shiftLines = (s: ShiftSummary): string[] => {
    const hasActivity =
      hasAmount(s.openingFund) ||
      hasAmount(s.totalSales) ||
      hasAmount(s.cashEntries) ||
      hasAmount(s.totalOutflows) ||
      s.counted;

    if (!hasActivity) return [];

    const lines = [
      `TURNO ${s.shift} (${s.shift === '1' ? 'MATUTINO' : 'VESPERTINO'})`,
      `Responsable: ${s.managerName || 'Sin asignar'}`,
    ];
    if (hasAmount(s.openingFund)) lines.push(row('Fondo inicial', formatCurrency(s.openingFund)));
    if (hasAmount(s.cashSales)) lines.push(row('Ventas Efectivo', formatCurrency(s.cashSales)));
    if (hasAmount(s.cardSales)) lines.push(row('Ventas Tarjeta', formatCurrency(s.cardSales)));
    if (hasAmount(s.transferSales)) {
      lines.push(row('Ventas Transferencia', formatCurrency(s.transferSales)));
    }
    if (hasAmount(s.couponSales)) lines.push(row('Ventas Cupon', formatCurrency(s.couponSales)));
    if (hasAmount(s.otherSales)) lines.push(row('Ventas Otros', formatCurrency(s.otherSales)));
    if (hasAmount(s.totalSales)) {
      lines.push(row(`Total Ventas T${s.shift}`, formatCurrency(s.totalSales)));
    }
    if (hasAmount(s.cashEntries)) {
      lines.push(row('(+) Entradas/Reposiciones', formatCurrency(s.cashEntries)));
    }
    if (hasAmount(s.expenses)) {
      lines.push(row('(-) Compras de caja', formatCurrency(s.expenses)));
    }
    if (hasAmount(s.withdrawals)) {
      lines.push(row('(-) Retiros parciales', formatCurrency(s.withdrawals)));
    }
    if (hasAmount(s.deposits)) {
      lines.push(row('(-) Depositos', formatCurrency(s.deposits)));
    }
    if (hasAmount(s.expectedCash) || s.counted) {
      lines.push(row('Efectivo Esperado Teorico', formatCurrency(s.expectedCash)));
    }
    if (s.counted) {
      lines.push(
        row('Caja Final Real', formatCurrency(s.actualCash)),
        row(
          'Diferencia',
          Math.abs(s.difference) < 0.005 ? 'OK ($0.00)' : formatSignedCurrency(s.difference),
        ),
      );
    }
    lines.push(line);
    return lines;
  };

  const out: string[] = [centerText(displayBizName)];
  if (config.subtitle.trim()) out.push(centerText(config.subtitle.trim()));
  out.push(centerText(cutTitle));
  if (config.customAddress.trim()) out.push(centerText(config.customAddress.trim()));
  if (config.phone.trim()) out.push(centerText(config.phone.trim()));
  if (config.rfcOrTaxId.trim()) out.push(centerText(config.rfcOrTaxId.trim()));
  out.push(line);
  if (config.showBranchName) out.push(`Sucursal: ${cut.branchName}`);
  if (config.showDateTime) out.push(`Fecha:    ${formatDateShortEs(cut.date)}`);
  out.push(`Estado:   ${cut.status.toUpperCase()}`, line);
  out.push(...shiftLines(summary.shift1), ...shiftLines(summary.shift2));

  const outflowItems = buildTicketOutflowItems(expenses, movements);
  if (includeExpensesDetail && outflowItems.length > 0) {
    out.push(`DETALLE DE SALIDAS (${outflowItems.length})`);
    for (const item of outflowItems) {
      const conceptLabel = item.concept;
      const amtStr = formatCurrency(item.amount);
      const maxConceptWidth = Math.max(12, 42 - amtStr.length - 1);
      const shortConcept =
        conceptLabel.length > maxConceptWidth
          ? `${conceptLabel.slice(0, Math.max(1, maxConceptWidth - 1))}…`
          : conceptLabel;
      out.push(row(shortConcept, amtStr));
    }
    out.push(line);
  }

  out.push('        RESUMEN CONSOLIDADO DEL DIA');
  const totalWithdrawalsAndDeposits = summary.totalWithdrawals + summary.totalDeposits;
  const anyCounted = summary.shift1.counted || summary.shift2.counted;

  if (summary.totalOrderCount > 0) {
    out.push(row('Comandas totales', String(summary.totalOrderCount)));
  }
  if (hasAmount(summary.totalCashSales)) {
    out.push(row('Venta Efectivo T1 + T2', formatCurrency(summary.totalCashSales)));
  }
  if (hasAmount(summary.totalCardSales)) {
    out.push(row('Venta Tarjeta T1 + T2', formatCurrency(summary.totalCardSales)));
  }
  if (hasAmount(summary.totalTransferSales)) {
    out.push(row('Venta Transfer. T1 + T2', formatCurrency(summary.totalTransferSales)));
  }
  if (hasAmount(summary.totalCouponSales)) {
    out.push(row('Venta Cupon T1 + T2', formatCurrency(summary.totalCouponSales)));
  }
  if (hasAmount(summary.totalOtherSales)) {
    out.push(row('Venta Otros T1 + T2', formatCurrency(summary.totalOtherSales)));
  }
  if (hasAmount(summary.totalSales)) {
    out.push(row('VENTA TOTAL DEL DIA', formatCurrency(summary.totalSales)));
  }
  if (hasAmount(summary.totalCashEntries)) {
    out.push(row('(+) Entradas/Reposiciones', formatCurrency(summary.totalCashEntries)));
  }
  if (hasAmount(summary.totalExpenses)) {
    out.push(row('COMPRAS TOTALES DEL DIA', formatCurrency(summary.totalExpenses)));
  }
  if (hasAmount(totalWithdrawalsAndDeposits)) {
    out.push(row('Retiros + Depositos', formatCurrency(totalWithdrawalsAndDeposits)));
  }
  if (anyCounted) {
    out.push(
      row(
        'Diferencia Neta Caja',
        Math.abs(summary.totalDifference) < 0.005
          ? 'OK ($0.00)'
          : formatSignedCurrency(summary.totalDifference),
      ),
    );
  }
  out.push(line);

  if (cut.observations.trim()) {
    out.push('OBSERVACIONES:', cut.observations.trim(), line);
  }
  if (cut.status === 'cerrado') {
    out.push(`Validado por: ${cut.closedBy}`, `Fecha cierre: ${cut.closedAt}`, line);
  }
  if (config.showCutSignatureLine) {
    out.push('', '__________________________________________', centerText(signatureLabel));
  }
  if (config.showAppBrandFooter) {
    out.push('', '*** FIN DEL CORTE - POS & DATA ***');
  }
  return out.join('\n');
}
