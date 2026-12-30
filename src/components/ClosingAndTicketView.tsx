import { useEffect, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  Lock,
  Printer,
  Save,
  Unlock,
} from 'lucide-react';
import {
  LIMITS,
  type CashMovementRecord,
  type DailyCut,
  type DaySummary,
  type ExpenseRecord,
  type OrderRecord,
  type TicketWidth,
} from '../types/bizu';
import {
  formatCurrency,
  formatSignedCurrency,
  roundMoney,
} from '../utils/calculations';
import { exportCutDatasetsToExcel } from '../utils/excelExport';
import type { TicketCustomization } from '../utils/appPreferences';
import {
  copyThermalTicketImageToClipboard,
  renderClosingThermalTicketPng,
} from '../utils/thermalTicketCanvas';
import { CutHistoryCalendarPicker } from './CutHistoryCalendarPicker';
import { buildPlainTextTicket, ThermalTicket } from './ThermalTicket';

interface Props {
  cut: DailyCut;
  cuts?: DailyCut[];
  onSelectCut?: (cutId: string) => void;
  onOpenNotebook?: () => void;
  summary: DaySummary;
  orders: OrderRecord[];
  expenses: ExpenseRecord[];
  movements: CashMovementRecord[];
  ticketWidth: TicketWidth;
  onTicketWidthChange: (w: TicketWidth) => void;
  includeExpensesOnTicket: boolean;
  onIncludeExpensesChange: (v: boolean) => void;
  ticketConfig: TicketCustomization;
  isAdmin: boolean;
  defaultValidatorName: string;
  onSaveObservations: (observations: string) => Promise<void>;
  onCloseCut: (closedBy: string, observations: string) => Promise<void>;
  onReopenCut: () => Promise<void>;
  onPrintTicket: () => void;
}

export function ClosingAndTicketView({
  cut,
  cuts = [],
  onSelectCut,
  onOpenNotebook,
  summary,
  orders,
  expenses,
  movements,
  ticketWidth,
  onTicketWidthChange,
  includeExpensesOnTicket,
  onIncludeExpensesChange,
  ticketConfig,
  defaultValidatorName,
  onSaveObservations,
  onCloseCut,
  onReopenCut,
  onPrintTicket,
}: Props) {
  const isClosed = cut.status === 'cerrado';
  const [observations, setObservations] = useState(cut.observations);
  const [validatorName, setValidatorName] = useState(
    cut.shift2Manager || cut.shift1Manager || defaultValidatorName,
  );
  const [savingObs, setSavingObs] = useState(false);
  const [obsSaved, setObsSaved] = useState(false);
  const [confirmingClose, setConfirmingClose] = useState(false);
  const [closing, setClosing] = useState(false);
  const [reopening, setReopening] = useState(false);
  const [copyingImage, setCopyingImage] = useState(false);
  const [copyImageNotice, setCopyImageNotice] = useState<{
    kind: 'ok' | 'warn';
    text: string;
  } | null>(null);

  useEffect(() => {
    setObservations(cut.observations);
    setValidatorName(cut.shift2Manager || cut.shift1Manager || defaultValidatorName);
    setConfirmingClose(false);
    setCopyImageNotice(null);
  }, [cut.id, cut.observations, cut.shift1Manager, cut.shift2Manager, defaultValidatorName]);

  async function handleSaveObs() {
    if (isClosed) return;
    setSavingObs(true);
    setObsSaved(false);
    try {
      await onSaveObservations(observations);
      setObsSaved(true);
    } finally {
      setSavingObs(false);
    }
  }

  async function handleConfirmClose() {
    setClosing(true);
    try {
      await onCloseCut(validatorName.trim() || 'Responsable de Caja', observations);
      setConfirmingClose(false);
    } finally {
      setClosing(false);
    }
  }

  async function handleReopen() {
    setReopening(true);
    try {
      await onReopenCut();
    } finally {
      setReopening(false);
    }
  }

  function triggerDownload(content: string, filename: string, mime: string) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function handleDownloadTxt() {
    const content = buildPlainTextTicket(
      cut,
      summary,
      expenses,
      includeExpensesOnTicket,
      ticketConfig,
      movements,
    );
    triggerDownload(
      content,
      `Corte_POSData_${cut.branchName.replace(/\s+/g, '_')}_${cut.date}.txt`,
      'text/plain;charset=utf-8',
    );
  }

  async function handleDownloadExcel() {
    await exportCutDatasetsToExcel({
      datasets: [{ cut, orders, expenses, movements, summary }],
      branchName: cut.branchName,
      periodTitle: `Corte Diario · ${cut.date}`,
      fileSlug: `Diario-${cut.date}`,
    });
  }

  async function handleCopyTicketImage() {
    setCopyingImage(true);
    setCopyImageNotice(null);
    try {
      const rendered = await renderClosingThermalTicketPng({
        cut,
        summary,
        expenses,
        movements,
        width: ticketWidth,
        includeExpensesDetail: includeExpensesOnTicket,
        config: ticketConfig,
      });
      const safeBranch = cut.branchName.replace(/[^a-zA-Z0-9_-]+/g, '_');
      const res = await copyThermalTicketImageToClipboard(
        rendered.blob,
        `Ticket_Cierre_${safeBranch}_${cut.date}.png`,
      );
      if (res.status === 'copied') {
        setCopyImageNotice({
          kind: 'ok',
          text: 'Imagen del ticket copiada al portapapeles. Pégala con Ctrl+V para enviarla.',
        });
      } else {
        setCopyImageNotice({
          kind: 'warn',
          text: 'Tu navegador bloqueó el portapapeles de imágenes; se descargó el PNG del ticket.',
        });
      }
    } catch {
      setCopyImageNotice({
        kind: 'warn',
        text: 'No se pudo generar la imagen del ticket.',
      });
    } finally {
      setCopyingImage(false);
    }
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Izquierda: Resumen Final, Observaciones y Validación */}
      <div className="xl:col-span-7 space-y-6">
        <section className="bizu-card rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                Resumen Final y Cierre del Día
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Consolidado de Turno 1 y Turno 2 · Sucursal {cut.branchName} · {cut.date}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onSelectCut && cuts.length > 0 && (
                <CutHistoryCalendarPicker
                  cuts={cuts}
                  selectedCutId={cut.id}
                  onSelectCut={onSelectCut}
                  label="Calendario"
                />
              )}
              <span
                className={`text-xs font-semibold ${
                  isClosed ? 'text-red-500' : 'text-[var(--status-ok)]'
                }`}
              >
                {isClosed ? 'Jornada Cerrada y Validada' : 'Jornada Abierta'}
              </span>
            </div>
          </div>

          {/* Resumen directo del día (3 indicadores únicos, sin cajas redundantes) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div
              className="p-4 rounded-xl border"
              style={{
                backgroundColor: 'var(--accent-primary-soft)',
                borderColor: 'var(--accent-primary-border)',
              }}
            >
              <p className="text-xs font-semibold text-[var(--accent-primary)]">Venta total del día</p>
              <p className="font-mono-num text-2xl font-bold text-[var(--accent-primary)] mt-1">
                {formatCurrency(summary.totalSales)}
              </p>
              <p className="font-mono-num text-[11px] text-[var(--text-secondary)] mt-1">
                Efec. {formatCurrency(summary.totalCashSales)} · Otros {formatCurrency(summary.totalNonCashSales)}
              </p>
            </div>

            <div className="p-4 rounded-xl bizu-subtle">
              <p className="text-xs font-medium text-[var(--text-muted)]">Salidas de caja</p>
              <p className="font-mono-num text-2xl font-bold text-[var(--status-danger)] mt-1">
                {formatCurrency(summary.totalOutflows)}
              </p>
              <p className="font-mono-num text-[11px] text-[var(--text-muted)] mt-1">
                Compras {formatCurrency(summary.totalExpenses)}
                {summary.totalWithdrawals + summary.totalDeposits > 0
                  ? ` · Ret/Dep ${formatCurrency(roundMoney(summary.totalWithdrawals + summary.totalDeposits))}`
                  : ''}
              </p>
            </div>

            <div className="p-4 rounded-xl bizu-subtle">
              <p className="text-xs font-medium text-[var(--text-muted)]">Flujo neto del día</p>
              <p className="font-mono-num text-2xl font-bold text-[var(--status-ok)] mt-1">
                {formatCurrency(roundMoney(summary.totalSales - summary.totalExpenses))}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] mt-1">
                {summary.totalOrderCount} comandas · {summary.totalExpenseCount} gastos
              </p>
            </div>
          </div>

          {/* Estado de cuadre */}
          <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] text-xs">
            <div className="py-3 flex items-center justify-between gap-2">
              <span className="text-[var(--text-secondary)]">
                <strong className="text-[var(--text-primary)]">Turno 1</strong> ·{' '}
                {cut.shift1Manager || 'Sin responsable'}
                {cut.shift1CheckpointAt && (
                  <span className="ml-1.5 text-[11px] font-semibold text-[var(--status-ok)]">
                    · Checkpoint {cut.shift1CheckpointAt}
                  </span>
                )}
              </span>
              <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                {summary.shift1.counted
                  ? Math.abs(summary.shift1.difference) < 0.005
                    ? 'Cuadrado · Todo OK ($0.00)'
                    : `${summary.shift1.difference > 0 ? 'Sobrante' : 'Faltante'} ${formatSignedCurrency(summary.shift1.difference)}`
                  : 'Arqueo pendiente'}
              </span>
            </div>
            <div className="py-3 flex items-center justify-between gap-2">
              <span className="text-[var(--text-secondary)]">
                <strong className="text-[var(--text-primary)]">Turno 2</strong> ·{' '}
                {cut.shift2Manager || 'Sin responsable'}
              </span>
              <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                {summary.shift2.counted
                  ? Math.abs(summary.shift2.difference) < 0.005
                    ? 'Cuadrado · Todo OK ($0.00)'
                    : `${summary.shift2.difference > 0 ? 'Sobrante' : 'Faltante'} ${formatSignedCurrency(summary.shift2.difference)}`
                  : 'Arqueo pendiente'}
              </span>
            </div>
          </div>
        </section>

        {/* Observaciones y Validación */}
        <section className="bizu-card rounded-xl p-6 space-y-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="daily-obs"
                className="font-display text-base font-semibold text-[var(--text-primary)]"
              >
                Observaciones del Día
              </label>
              {obsSaved && (
                <span className="text-xs text-[var(--status-ok)]">Observaciones guardadas</span>
              )}
            </div>
            <textarea
              id="daily-obs"
              rows={4}
              maxLength={LIMITS.OBSERVATIONS_MAX}
              disabled={isClosed}
              value={observations}
              onChange={(e) => {
                setObservations(e.target.value);
                setObsSaved(false);
              }}
              placeholder="Anota incidencias de caja, aclaraciones de faltantes/sobrantes, billetes pendientes, entrega a gerencia..."
              className="bizu-input w-full px-3.5 py-2.5 text-sm rounded-lg"
            />
            {!isClosed && (
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={savingObs}
                  onClick={() => void handleSaveObs()}
                  className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  {savingObs ? 'Guardando...' : 'Guardar observaciones'}
                </button>
              </div>
            )}
          </div>

          <div className="pt-5 border-t border-[var(--border-subtle)]">
            {isClosed ? (
              <div
                className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-lg border"
                style={{
                  backgroundColor: 'var(--status-ok-bg)',
                  borderColor: 'var(--status-ok-border)',
                }}
              >
                <div className="flex items-start gap-2.5 text-[var(--status-ok)]">
                  <CheckCircle2 className="w-5 h-5 mt-0.5 shrink-0" />
                  <div className="text-xs">
                    <p className="font-bold">Corte validado y cerrado</p>
                    <p className="mt-0.5 text-[var(--text-primary)]">
                      Validado por <strong>{cut.closedBy}</strong> · {cut.closedAt}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={reopening}
                  onClick={() => void handleReopen()}
                  className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <Unlock className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  {reopening ? 'Reabriendo...' : 'Reabrir jornada'}
                </button>
              </div>
            ) : !confirmingClose ? (
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="flex-1 min-w-[220px]">
                  <label
                    htmlFor="validator-name"
                    className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                  >
                    Nombre de quien valida y cierra la jornada
                  </label>
                  <input
                    id="validator-name"
                    type="text"
                    maxLength={LIMITS.NAME_MAX}
                    value={validatorName}
                    onChange={(e) => setValidatorName(e.target.value)}
                    placeholder="Nombre del encargado o gerente"
                    className="bizu-input w-full px-3.5 py-2.5 text-sm rounded-lg"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmingClose(true)}
                  className="bizu-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <Lock className="w-4 h-4" />
                  Validar y Cerrar Jornada
                </button>
              </div>
            ) : (
              <div
                className="p-4 rounded-lg border space-y-3"
                style={{
                  backgroundColor: 'var(--status-warn-bg)',
                  borderColor: 'var(--status-warn-border)',
                }}
              >
                <p className="text-xs text-[var(--text-primary)] leading-relaxed">
                  <strong>Confirmar cierre diario:</strong> Al cerrar y validar esta jornada de{' '}
                  <strong>{cut.branchName}</strong>, las comandas, gastos y montos
                  quedarán bloqueados para proteger la integridad del corte. ¿Deseas continuar?
                </p>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    disabled={closing}
                    onClick={() => void handleConfirmClose()}
                    className="bizu-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    {closing ? 'Cerrando...' : 'Sí, validar y cerrar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingClose(false)}
                    className="px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Derecha: Impresora de Tickets Térmica + Exportación Excel/CSV */}
      <div className="xl:col-span-5 space-y-4">
        <section className="bizu-card rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Impresora de Tickets Térmica
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                Formato optimizado para impresoras térmicas de Windows
              </p>
            </div>
            <div className="inline-flex items-center p-0.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
              {(['80mm', '58mm'] as TicketWidth[]).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => onTicketWidthChange(w)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    ticketWidth === w
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeExpensesOnTicket}
              onChange={(e) => onIncludeExpensesChange(e.target.checked)}
              className="rounded accent-[var(--accent-primary)]"
            />
            Incluir detalle de salidas (compras, retiros y depósitos) en el ticket
          </label>

          <div className="space-y-2">
            <button
              type="button"
              onClick={onPrintTicket}
              className="bizu-btn-primary w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              {isClosed ? `Reimprimir Ticket (${ticketWidth})` : `Imprimir Ticket (${ticketWidth})`}
            </button>

            <button
              type="button"
              disabled={copyingImage}
              onClick={() => void handleCopyTicketImage()}
              className="bizu-btn-secondary w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              {copyImageNotice?.kind === 'ok' ? (
                <Check className="w-3.5 h-3.5 text-[var(--status-ok)]" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              )}
              {copyingImage ? 'Generando imagen...' : 'Copiar imagen del ticket'}
            </button>

            {copyImageNotice && (
              <div
                className={`px-3 py-2 rounded-lg text-[11px] border ${
                  copyImageNotice.kind === 'ok'
                    ? 'bg-[var(--status-ok-bg)] border-[var(--status-ok-border)] text-[var(--status-ok)]'
                    : 'bg-[var(--status-warn-bg)] border-[var(--status-warn-border)] text-[var(--status-warn)]'
                }`}
              >
                {copyImageNotice.text}
              </div>
            )}

            {onOpenNotebook && (
              <button
                type="button"
                onClick={onOpenNotebook}
                className="bizu-btn-secondary w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                Visualizar este resumen en Modo Notebook
              </button>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleDownloadExcel}
                className="bizu-btn-secondary inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                Exportar Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={handleDownloadTxt}
                className="bizu-btn-secondary inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
                Respaldo .txt
              </button>
            </div>
          </div>

          <div className="pt-2 pb-1 overflow-x-auto bizu-subtle rounded-lg p-4">
            <ThermalTicket
              cut={cut}
              summary={summary}
              expenses={expenses}
              movements={movements}
              width={ticketWidth}
              includeExpensesDetail={includeExpensesOnTicket}
              config={ticketConfig}
            />
          </div>
        </section>
      </div>
    </div>
  );
}
