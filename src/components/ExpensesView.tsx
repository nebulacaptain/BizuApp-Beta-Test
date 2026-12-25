import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Download,
  Edit2,
  Eye,
  FileText,
  Paperclip,
  Plus,
  Receipt,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  LIMITS,
  type DailyCut,
  type ExpenseReceiptDoc,
  type ExpenseRecord,
  type ReceiptType,
  type ShiftId,
} from '../types/bizu';
import {
  formatCurrency,
  getCurrentHHMM,
  nextExpenseFolio,
} from '../utils/calculations';
import {
  compressImageFile,
  processDocumentFile,
  type ProcessedAttachment,
} from '../utils/media';

interface Props {
  cut: DailyCut;
  expenses: ExpenseRecord[];
  activeShift: ShiftId;
  onActiveShiftChange: (shift: ShiftId) => void;
  onAddExpense: (params: {
    folio: string;
    shift: ShiftId;
    managerName: string;
    time: string;
    concept: string;
    category: string;
    amount: number;
    receiptType: ReceiptType;
    receiptNote: string;
    attachment: ProcessedAttachment | null;
  }) => Promise<void>;
  onUpdateExpense: (
    expenseId: string,
    params: {
      shift: ShiftId;
      managerName: string;
      time: string;
      concept: string;
      category: string;
      amount: number;
      receiptType: ReceiptType;
      receiptNote: string;
    },
  ) => Promise<void>;
  onDeleteExpense: (expense: ExpenseRecord) => Promise<void>;
  onLoadReceipt: (expenseId: string) => Promise<ExpenseReceiptDoc | null>;
}

const RECEIPT_MODES: { value: 'foto' | 'documento' | 'ninguno'; label: string; icon: React.ReactNode }[] = [
  { value: 'foto', label: 'Foto comprobante', icon: <Camera className="w-3.5 h-3.5" /> },
  { value: 'documento', label: 'Adjuntar archivo', icon: <Paperclip className="w-3.5 h-3.5" /> },
  { value: 'ninguno', label: 'Sin comprobante', icon: <Receipt className="w-3.5 h-3.5" /> },
];

export function ExpensesView({
  cut,
  expenses,
  activeShift,
  onActiveShiftChange,
  onAddExpense,
  onUpdateExpense,
  onDeleteExpense,
  onLoadReceipt,
}: Props) {
  const isClosed = cut.status === 'cerrado';
  const defaultManager =
    activeShift === '1'
      ? cut.shift1Manager || 'Responsable Turno 1'
      : cut.shift2Manager || 'Responsable Turno 2';

  const [concept, setConcept] = useState('');
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [amountInput, setAmountInput] = useState('');
  const [timeInput, setTimeInput] = useState('');
  const [receiptType, setReceiptType] = useState<'foto' | 'documento' | 'ninguno'>('foto');
  const [receiptNote, setReceiptNote] = useState('');
  const [attachment, setAttachment] = useState<ProcessedAttachment | null>(null);
  const [processingFile, setProcessingFile] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [shiftFilter, setShiftFilter] = useState<'all' | ShiftId>('all');

  // Receipt viewer modal
  const [viewingExpense, setViewingExpense] = useState<ExpenseRecord | null>(null);
  const [loadedReceipt, setLoadedReceipt] = useState<ExpenseReceiptDoc | null>(null);
  const [loadingReceipt, setLoadingReceipt] = useState(false);

  // Edit expense modal
  const [editingExpense, setEditingExpense] = useState<ExpenseRecord | null>(null);
  const [editShift, setEditShift] = useState<ShiftId>('1');
  const [editManager, setEditManager] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editConcept, setEditConcept] = useState('');
  const [editCategory, setEditCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [editAmount, setEditAmount] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const photoInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);

  const nextFolio = useMemo(
    () => nextExpenseFolio(cut.date, expenses),
    [cut.date, expenses],
  );

  const filteredExpenses = useMemo(() => {
    if (shiftFilter === 'all') return expenses;
    return expenses.filter((e) => e.shift === shiftFilter);
  }, [expenses, shiftFilter]);

  const totalShift1 = useMemo(
    () => expenses.filter((e) => e.shift === '1').reduce((s, e) => s + e.amount, 0),
    [expenses],
  );
  const totalShift2 = useMemo(
    () => expenses.filter((e) => e.shift === '2').reduce((s, e) => s + e.amount, 0),
    [expenses],
  );
  const totalFiltered = useMemo(
    () => filteredExpenses.reduce((s, e) => s + e.amount, 0),
    [filteredExpenses],
  );

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>, mode: 'foto' | 'documento') {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    setProcessingFile(true);
    try {
      const processed =
        mode === 'foto' ? await compressImageFile(file) : await processDocumentFile(file);
      setAttachment(processed);
    } catch (err) {
      setAttachment(null);
      setFormError(err instanceof Error ? err.message : 'No se pudo procesar el comprobante.');
    } finally {
      setProcessingFile(false);
      e.target.value = '';
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isClosed) return;
    setFormError(null);

    const parsedAmount = parseFloat(amountInput.replace(',', '.'));
    if (!concept.trim()) {
      setFormError('Escribe el concepto de la compra o gasto.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError('Ingresa una cantidad gastada válida mayor a $0.00.');
      return;
    }
    if ((receiptType === 'foto' || receiptType === 'documento') && !attachment) {
      setFormError(
        receiptType === 'foto'
          ? 'Selecciona o toma una foto del comprobante, o elige "Sin comprobante".'
          : 'Adjunta el archivo del comprobante, o elige "Sin comprobante".',
      );
      return;
    }

    setSubmitting(true);
    try {
      const time = /^\d{2}:\d{2}$/.test(timeInput) ? timeInput : getCurrentHHMM();
      await onAddExpense({
        folio: nextFolio,
        shift: activeShift,
        managerName: defaultManager,
        time,
        concept: concept.trim(),
        category,
        amount: parsedAmount,
        receiptType,
        receiptNote: receiptNote.trim(),
        attachment: receiptType === 'foto' || receiptType === 'documento' ? attachment : null,
      });
      setConcept('');
      setAmountInput('');
      setTimeInput('');
      setReceiptNote('');
      setAttachment(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo registrar el gasto.');
    } finally {
      setSubmitting(false);
    }
  }

  function openEditModal(exp: ExpenseRecord) {
    setEditingExpense(exp);
    setEditShift(exp.shift);
    setEditManager(exp.managerName);
    setEditTime(exp.time);
    setEditConcept(exp.concept);
    setEditCategory(exp.category);
    setEditAmount(String(exp.amount));
    setEditNote(exp.receiptNote);
    setEditError(null);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingExpense) return;
    setEditError(null);
    const parsed = parseFloat(editAmount.replace(',', '.'));
    if (!editConcept.trim()) {
      setEditError('El concepto es obligatorio.');
      return;
    }
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setEditError('Ingresa una cantidad válida mayor a $0.00.');
      return;
    }
    setSavingEdit(true);
    try {
      await onUpdateExpense(editingExpense.id, {
        shift: editShift,
        managerName:
          editManager.trim() ||
          (editShift === '1'
            ? cut.shift1Manager || 'Responsable Turno 1'
            : cut.shift2Manager || 'Responsable Turno 2'),
        time: /^\d{2}:\d{2}$/.test(editTime) ? editTime : editingExpense.time,
        concept: editConcept.trim(),
        category: editCategory,
        amount: parsed,
        receiptType: editingExpense.receiptType,
        receiptNote: editNote.trim(),
      });
      setEditingExpense(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'No se pudo actualizar el gasto.');
    } finally {
      setSavingEdit(false);
    }
  }

  async function openReceiptModal(expense: ExpenseRecord) {
    setViewingExpense(expense);
    setLoadedReceipt(null);
    if (expense.hasAttachment) {
      setLoadingReceipt(true);
      try {
        const docData = await onLoadReceipt(expense.id);
        setLoadedReceipt(docData);
      } finally {
        setLoadingReceipt(false);
      }
    }
  }

  return (
    <div className="space-y-6">
      {/* Resumen rápido por turno */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bizu-card rounded-xl p-5">
          <p className="text-xs font-medium text-[var(--text-muted)]">Gastos Turno 1</p>
          <p className="font-mono-num text-2xl font-bold text-[var(--text-primary)] mt-1">
            {formatCurrency(totalShift1)}
          </p>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            {expenses.filter((e) => e.shift === '1').length} compra(s) · Restan a efectivo T1
          </p>
        </div>
        <div className="bizu-card rounded-xl p-5">
          <p className="text-xs font-medium text-[var(--text-muted)]">Gastos Turno 2</p>
          <p className="font-mono-num text-2xl font-bold text-[var(--text-primary)] mt-1">
            {formatCurrency(totalShift2)}
          </p>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            {expenses.filter((e) => e.shift === '2').length} compra(s) · Restan a efectivo T2
          </p>
        </div>
        <div className="bizu-card rounded-xl p-5">
          <p className="text-xs font-medium text-[var(--text-muted)]">Total Compras del Día</p>
          <p className="font-mono-num text-2xl font-bold text-[var(--status-danger)] mt-1">
            {formatCurrency(totalShift1 + totalShift2)}
          </p>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            {expenses.length} folio(s) pagados con caja
          </p>
        </div>
      </div>

      {/* Formulario de Nueva Compra / Gasto pagado con Caja */}
      <section className="bizu-card rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[var(--border-subtle)]">
          <div>
            <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              Registrar Compra o Gasto de Caja
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Folio automático:{' '}
              <span className="font-mono-num font-semibold text-[var(--accent-primary)]">
                {nextFolio}
              </span>{' '}
              · Responsable: <strong className="text-[var(--text-secondary)]">{defaultManager}</strong>
            </p>
          </div>

          <div className="inline-flex items-center p-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => onActiveShiftChange('1')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeShift === '1'
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Turno 1
            </button>
            <button
              type="button"
              onClick={() => onActiveShiftChange('2')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeShift === '2'
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Turno 2
            </button>
          </div>
        </div>

        {isClosed ? (
          <div className="mt-4 p-4 rounded-lg bizu-subtle text-sm text-[var(--text-secondary)]">
            La jornada está cerrada. No se pueden registrar nuevos gastos pagados con caja.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-5">
                <label
                  htmlFor="exp-concept"
                  className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                >
                  Concepto de compra / gasto
                </label>
                <input
                  id="exp-concept"
                  type="text"
                  maxLength={LIMITS.CONCEPT_MAX}
                  value={concept}
                  onChange={(e) => setConcept(e.target.value)}
                  placeholder="Ej. Cartón de cervezas, 6L leche, hielo, retiro administración..."
                  className="bizu-input w-full px-3.5 py-2.5 text-sm rounded-lg"
                  required
                />
              </div>

              <div className="md:col-span-3">
                <label
                  htmlFor="exp-category"
                  className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                >
                  Categoría
                </label>
                <select
                  id="exp-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="bizu-input w-full px-3 py-2.5 text-sm rounded-lg"
                >
                  {EXPENSE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label
                  htmlFor="exp-amount"
                  className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                >
                  Cantidad ($)
                </label>
                <div className="flex items-center bizu-input rounded-lg overflow-hidden focus-within:border-[var(--accent-primary)]">
                  <span className="shrink-0 px-3 py-2.5 text-sm font-mono-num text-[var(--text-muted)] bg-[var(--bg-subtle)] border-r border-[var(--border-subtle)] select-none">
                    $
                  </span>
                  <input
                    id="exp-amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={LIMITS.MAX_AMOUNT}
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    placeholder="0.00"
                    className="flex-1 min-w-0 bg-transparent px-3 py-2.5 text-sm font-mono-num font-semibold text-[var(--text-primary)] outline-none"
                    required
                  />
                </div>
              </div>

              <div className="md:col-span-2">
                <label
                  htmlFor="exp-time"
                  className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                >
                  Hora (auto)
                </label>
                <input
                  id="exp-time"
                  type="time"
                  value={timeInput}
                  onChange={(e) => setTimeInput(e.target.value)}
                  className="bizu-input w-full px-3 py-2.5 text-sm font-mono-num rounded-lg"
                />
              </div>
            </div>

            {/* Comprobante (Foto / Documento / Sin comprobante) */}
            <div className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
              <span className="block text-xs font-medium text-[var(--text-secondary)]">
                Comprobante de compra
              </span>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {RECEIPT_MODES.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => {
                      setReceiptType(m.value);
                      if (m.value === 'ninguno') {
                        setAttachment(null);
                      }
                    }}
                    className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      receiptType === m.value
                        ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-[var(--accent-primary)]'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--accent-secondary)]'
                    }`}
                  >
                    {m.icon}
                    {m.label}
                  </button>
                ))}
              </div>

              {receiptType === 'foto' && (
                <div className="flex flex-wrap items-center gap-4 p-4 rounded-lg bizu-subtle border-dashed">
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => void handleFileChange(e, 'foto')}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={processingFile}
                    onClick={() => photoInputRef.current?.click()}
                    className="bizu-btn-secondary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    <Camera className="w-4 h-4 text-[var(--accent-primary)]" />
                    {processingFile ? 'Procesando foto...' : 'Tomar o subir foto del ticket'}
                  </button>
                  {attachment ? (
                    <div className="flex items-center gap-3">
                      <img
                        src={attachment.dataUrl}
                        alt="Vista previa de comprobante"
                        className="w-12 h-12 rounded-md object-cover border border-[var(--border-subtle)]"
                      />
                      <div className="text-xs">
                        <p className="font-medium text-[var(--text-primary)] max-w-[200px] truncate">
                          {attachment.fileName}
                        </p>
                        <button
                          type="button"
                          onClick={() => setAttachment(null)}
                          className="text-[var(--status-danger)] hover:underline cursor-pointer"
                        >
                          Quitar foto
                        </button>
                      </div>
                    </div>
                  ) : (
                    <span className="text-xs text-[var(--text-muted)]">
                      Formatos JPG / PNG · Se comprime automáticamente para guardado rápido.
                    </span>
                  )}
                </div>
              )}

              {receiptType === 'documento' && (
                <div className="flex flex-wrap items-center gap-4 p-4 rounded-lg bizu-subtle border-dashed">
                  <input
                    ref={docInputRef}
                    type="file"
                    accept=".pdf,image/*,.txt"
                    onChange={(e) => void handleFileChange(e, 'documento')}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={processingFile}
                    onClick={() => docInputRef.current?.click()}
                    className="bizu-btn-secondary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    <FileText className="w-4 h-4 text-[var(--accent-primary)]" />
                    {processingFile ? 'Leyendo archivo...' : 'Seleccionar documento (PDF / Imagen)'}
                  </button>
                  {attachment ? (
                    <div className="flex items-center gap-3 text-xs">
                      <span className="font-medium text-[var(--text-primary)] max-w-[240px] truncate">
                        {attachment.fileName}
                      </span>
                      <button
                        type="button"
                        onClick={() => setAttachment(null)}
                        className="text-[var(--status-danger)] hover:underline cursor-pointer"
                      >
                        Quitar archivo
                      </button>
                    </div>
                  ) : (
                    <span className="text-xs text-[var(--text-muted)]">
                      PDF o factura digital ligera (máx. 320 KB).
                    </span>
                  )}
                </div>
              )}

              {/* Única nota adicional */}
              <div>
                <label
                  htmlFor="exp-note"
                  className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                >
                  Nota adicional / número de remisión o aclaración (opcional)
                </label>
                <input
                  id="exp-note"
                  type="text"
                  maxLength={LIMITS.RECEIPT_NOTE_MAX}
                  value={receiptNote}
                  onChange={(e) => setReceiptNote(e.target.value)}
                  placeholder="Ej. Comprado en distribuidora, autorizado por gerencia..."
                  className="bizu-input w-full px-3.5 py-2.5 text-sm rounded-lg"
                />
              </div>
            </div>

            {formError && (
              <p role="alert" className="text-xs text-[var(--status-danger)]">
                {formError}
              </p>
            )}

            {/* Botón Registrar Gasto ocupando todo el ancho horizontal inferior */}
            <button
              type="submit"
              disabled={submitting || processingFile}
              className="bizu-btn-primary w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {submitting ? 'Registrando folio...' : `Registrar gasto (${nextFolio})`}
            </button>
          </form>
        )}
      </section>

      {/* Tabla de Compras y Gastos Registrados */}
      <section className="bizu-card rounded-xl overflow-hidden">
        <div className="p-5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Folios de Compras y Gastos Pagados con Caja
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              {filteredExpenses.length} registro(s) · Subtotal:{' '}
              <span className="font-mono-num font-semibold text-[var(--status-danger)]">
                {formatCurrency(totalFiltered)}
              </span>
            </p>
          </div>

          <div className="inline-flex items-center p-0.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
            {(['all', '1', '2'] as const).map((sf) => (
              <button
                key={sf}
                type="button"
                onClick={() => setShiftFilter(sf)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  shiftFilter === sf
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {sf === 'all' ? 'Todos' : `Turno ${sf}`}
              </button>
            ))}
          </div>
        </div>

        {filteredExpenses.length === 0 ? (
          <div className="py-12 px-6 text-center">
            <p className="text-sm font-medium text-[var(--text-secondary)]">
              Sin compras ni gastos registrados en esta vista.
            </p>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              Cada compra pagada con efectivo de caja genera un folio con hora, turno y comprobante.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-muted)]">
                  <th className="py-2.5 px-4">Folio</th>
                  <th className="py-2.5 px-4">Hora / Turno</th>
                  <th className="py-2.5 px-4">Concepto y categoría</th>
                  <th className="py-2.5 px-4">Responsable</th>
                  <th className="py-2.5 px-4">Comprobante</th>
                  <th className="py-2.5 px-4 text-right">Importe</th>
                  {!isClosed && <th className="py-2.5 px-4 text-right w-24">Acciones</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                {filteredExpenses.map((exp) => (
                  <tr key={exp.id} className="hover:bg-[var(--bg-hover)] transition-colors">
                    <td className="py-3 px-4 font-mono-num text-xs font-semibold text-[var(--accent-primary)] whitespace-nowrap">
                      {exp.folio}
                    </td>
                    <td className="py-3 px-4 text-xs text-[var(--text-muted)] whitespace-nowrap">
                      <span className="font-mono-num text-[var(--text-primary)]">{exp.time}</span> ·
                      Turno {exp.shift}
                    </td>
                    <td className="py-3 px-4 max-w-xs">
                      <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                        {exp.concept}
                      </p>
                      <p className="text-xs text-[var(--text-muted)]">{exp.category}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-[var(--text-secondary)] whitespace-nowrap">
                      {exp.managerName}
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      {exp.hasAttachment || exp.receiptNote ? (
                        <button
                          type="button"
                          onClick={() => void openReceiptModal(exp)}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-primary)] hover:underline cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          {exp.hasAttachment
                            ? exp.receiptType === 'foto'
                              ? 'Ver foto'
                              : 'Ver archivo'
                            : 'Ver nota'}
                        </button>
                      ) : (
                        <span className="text-[var(--text-muted)]">Sin comprobante</span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono-num text-sm font-semibold text-[var(--status-danger)] text-right whitespace-nowrap">
                      -{formatCurrency(exp.amount)}
                    </td>
                    {!isClosed && (
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(exp)}
                            title="Editar gasto"
                            aria-label={`Editar gasto ${exp.folio}`}
                            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--accent-primary)] hover:bg-[var(--accent-primary-soft)] rounded-md transition-colors cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteExpense(exp)}
                            title="Eliminar gasto"
                            aria-label={`Eliminar gasto ${exp.folio}`}
                            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] rounded-md transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Modal Edición de Compra / Gasto */}
      {editingExpense && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
        >
          <div className="bizu-card rounded-xl max-w-lg w-full max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 shrink-0">
              <div>
                <h4 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Editar Gasto · {editingExpense.folio}
                </h4>
                <p className="text-xs text-[var(--text-muted)]">
                  Corrige turno, concepto, categoría, monto, responsable o nota.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingExpense(null)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-md cursor-pointer shrink-0"
                aria-label="Cerrar edición"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-5 space-y-4 overflow-y-auto">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Turno
                  </label>
                  <select
                    value={editShift}
                    onChange={(e) => setEditShift(e.target.value as ShiftId)}
                    className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
                  >
                    <option value="1">Turno 1 (Matutino)</option>
                    <option value="2">Turno 2 (Vespertino)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Hora
                  </label>
                  <input
                    type="time"
                    value={editTime}
                    onChange={(e) => setEditTime(e.target.value)}
                    className="bizu-input w-full px-3 py-2 text-sm font-mono-num rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Concepto de compra / gasto
                </label>
                <input
                  type="text"
                  maxLength={LIMITS.CONCEPT_MAX}
                  value={editConcept}
                  onChange={(e) => setEditConcept(e.target.value)}
                  className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Categoría
                  </label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
                  >
                    {EXPENSE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Cantidad ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={LIMITS.MAX_AMOUNT}
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                    className="bizu-input w-full px-3 py-2 text-sm font-mono-num font-semibold rounded-lg"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Responsable
                </label>
                <input
                  type="text"
                  maxLength={LIMITS.NAME_MAX}
                  value={editManager}
                  onChange={(e) => setEditManager(e.target.value)}
                  className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Nota adicional
                </label>
                <input
                  type="text"
                  maxLength={LIMITS.RECEIPT_NOTE_MAX}
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
                />
              </div>

              {editError && <p className="text-xs text-[var(--status-danger)]">{editError}</p>}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setEditingExpense(null)}
                  className="px-4 py-2 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="bizu-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingEdit ? 'Guardando...' : 'Guardar cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Visor de Comprobante */}
      {viewingExpense && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
        >
          <div className="bizu-card rounded-xl max-w-xl w-full max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h4 className="font-display text-base font-semibold text-[var(--text-primary)] truncate">
                  Comprobante · {viewingExpense.folio}
                </h4>
                <p className="text-xs text-[var(--text-muted)] truncate">
                  {viewingExpense.concept} · {formatCurrency(viewingExpense.amount)} ·{' '}
                  {viewingExpense.time} · Turno {viewingExpense.shift}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingExpense(null)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-md cursor-pointer shrink-0"
                aria-label="Cerrar visor"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              {viewingExpense.receiptNote && (
                <div className="p-3.5 rounded-lg bizu-subtle">
                  <p className="text-xs font-semibold text-[var(--text-muted)] mb-1">
                    Nota adicional
                  </p>
                  <p className="text-sm text-[var(--text-primary)] whitespace-pre-wrap">
                    {viewingExpense.receiptNote}
                  </p>
                </div>
              )}

              {viewingExpense.hasAttachment && (
                <div>
                  {loadingReceipt ? (
                    <div className="py-12 text-center text-xs text-[var(--text-muted)]">
                      Cargando comprobante adjunto...
                    </div>
                  ) : loadedReceipt ? (
                    <div className="space-y-3">
                      {loadedReceipt.mimeType.startsWith('image/') ? (
                        <img
                          src={loadedReceipt.dataUrl}
                          alt={`Comprobante ${viewingExpense.folio}`}
                          className="w-full max-h-[420px] object-contain rounded-lg border border-[var(--border-subtle)] bg-black/20"
                        />
                      ) : (
                        <div className="p-6 rounded-lg bizu-subtle text-center space-y-2">
                          <FileText className="w-8 h-8 text-[var(--accent-primary)] mx-auto" />
                          <p className="text-sm font-medium text-[var(--text-primary)]">
                            {loadedReceipt.fileName}
                          </p>
                          <p className="text-xs text-[var(--text-muted)]">{loadedReceipt.mimeType}</p>
                        </div>
                      )}
                      <div className="flex justify-end">
                        <a
                          href={loadedReceipt.dataUrl}
                          download={loadedReceipt.fileName}
                          className="bizu-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Descargar comprobante
                        </a>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--text-muted)]">
                      No se encontró el archivo adjunto en el servidor.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
