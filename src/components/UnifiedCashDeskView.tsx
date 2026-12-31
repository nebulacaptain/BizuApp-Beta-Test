import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  Calculator,
  Camera,
  Check,
  Lock,
  Plus,
  Search,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import {
  CASH_MOVEMENT_LABELS,
  EXPENSE_CATEGORIES,
  LIMITS,
  PAYMENT_METHOD_LABELS,
  PRIMARY_PAYMENT_METHODS,
  formatOrderPaymentLabel,
  type ActivePaymentMethod,
  type Branch,
  type CashMovementRecord,
  type CashMovementType,
  type DailyCut,
  type DaySummary,
  type Employee,
  type ExpenseRecord,
  type OrderRecord,
  type ReceiptType,
  type ShiftId,
} from '../types/bizu';
import {
  formatCurrency,
  formatDateLongEs,
  formatDateShortEs,
  getCurrentHHMM,
  getTodayIsoDate,
  nextExpenseFolio,
  nextOrderFolio,
  roundMoney,
} from '../utils/calculations';
import { compressImageFile, type ProcessedAttachment } from '../utils/media';
import { playActionChime, type AppPreferences } from '../utils/appPreferences';
import { CutHistoryCalendarPicker } from './CutHistoryCalendarPicker';

interface Props {
  cut: DailyCut | null;
  summary: DaySummary | null;
  cuts: DailyCut[];
  activeBranch: Branch;
  employees: Employee[];
  orders: OrderRecord[];
  expenses: ExpenseRecord[];
  movements: CashMovementRecord[];
  activeShift: ShiftId;
  preferences: AppPreferences;
  onActiveShiftChange: (shift: ShiftId) => void;
  onSelectCut: (cutId: string) => void;
  onCreateCut: (params: {
    date: string;
    branchId: string;
    branchName: string;
    shift1Manager: string;
    shift2Manager: string;
    shift1OpeningFund: number;
    shift2OpeningFund: number;
  }) => Promise<void>;
  onAddOrder: (params: {
    folio: string;
    shift: ShiftId;
    time: string;
    description: string;
    paymentMethod: ActivePaymentMethod;
    paymentDetail: string;
    amount: number;
  }) => Promise<void>;
  onAddSplitOrders?: (
    legs: {
      folio: string;
      shift: ShiftId;
      time: string;
      description: string;
      paymentMethod: ActivePaymentMethod;
      paymentDetail: string;
      amount: number;
    }[],
    baseFolio: string,
    totalAmount: number,
  ) => Promise<void>;
  onDeleteOrder: (orderId: string) => Promise<void>;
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
  onDeleteExpense: (expense: ExpenseRecord) => Promise<void>;
  onAddMovement: (params: {
    shift: ShiftId;
    type: CashMovementType;
    time: string;
    concept: string;
    amount: number;
  }) => Promise<void>;
  onDeleteMovement: (movementId: string) => Promise<void>;
  onGoToShiftCut: (shift: ShiftId) => void;
  onGoToNotebook: () => void;
  onGoToHistory: () => void;
  onReopenCut?: () => Promise<void>;
}

type DirectionMode = 'entrada' | 'salida';
type EntryKind = 'venta' | 'reposicion';
type ExitKind = 'compra' | 'retiro' | 'deposito';
type FeedFilter = 'all' | 'entrada' | 'salida';
type FeedScope = 'shift' | 'day';
type CashDeskPaymentChoice = ActivePaymentMethod | 'mixto';

interface CashDeskMixLeg {
  id: string;
  method: ActivePaymentMethod;
  amountStr: string;
  detail: string;
}

function buildDefaultCashDeskMixLegs(total: number): CashDeskMixLeg[] {
  const safe = Number.isFinite(total) && total > 0 ? roundMoney(total) : 0;
  const half = roundMoney(safe / 2);
  const rest = roundMoney(Math.max(0, safe - half));
  return [
    { id: 'cd_mix_1', method: 'tarjeta', amountStr: safe > 0 ? String(half) : '', detail: '' },
    { id: 'cd_mix_2', method: 'efectivo', amountStr: safe > 0 ? String(rest) : '', detail: '' },
  ];
}

interface UnifiedEntryItem {
  id: string;
  source: 'order' | 'expense' | 'movement';
  direction: DirectionMode;
  shift: ShiftId;
  time: string;
  createdAtMs: number;
  title: string;
  subtitle: string;
  amount: number;
  rawOrder?: OrderRecord;
  rawExpense?: ExpenseRecord;
  rawMovement?: CashMovementRecord;
}

export function UnifiedCashDeskView({
  cut,
  summary,
  cuts,
  activeBranch,
  employees,
  orders,
  expenses,
  movements,
  activeShift,
  preferences,
  onActiveShiftChange,
  onSelectCut,
  onCreateCut,
  onAddOrder,
  onAddSplitOrders,
  onDeleteOrder,
  onAddExpense,
  onDeleteExpense,
  onAddMovement,
  onDeleteMovement,
  onGoToShiftCut,
  onGoToNotebook,
  onGoToHistory,
  onReopenCut,
}: Props) {
  const isClosed = cut?.status === 'cerrado';
  const isCompact = preferences.density === 'compact';
  const activeEmployees = useMemo(() => employees.filter((e) => e.active), [employees]);

  // Inline quick-open daily cut form (when no cut exists yet)
  const [newDate, setNewDate] = useState(getTodayIsoDate);
  const [newMgr1, setNewMgr1] = useState('');
  const [newMgr2, setNewMgr2] = useState('');
  const [newFund1, setNewFund1] = useState(() => String(preferences.defaultOpeningFund1));
  const [newFund2, setNewFund2] = useState(() => String(preferences.defaultOpeningFund2));
  const [creatingCut, setCreatingCut] = useState(false);
  const [createCutError, setCreateCutError] = useState<string | null>(null);

  useEffect(() => {
    setNewFund1(String(preferences.defaultOpeningFund1));
    setNewFund2(String(preferences.defaultOpeningFund2));
  }, [preferences.defaultOpeningFund1, preferences.defaultOpeningFund2]);

  // Unified entry/exit form state
  const [direction, setDirection] = useState<DirectionMode>('entrada');
  const [entryKind, setEntryKind] = useState<EntryKind>('venta');
  const [exitKind, setExitKind] = useState<ExitKind>('compra');

  const [amountInput, setAmountInput] = useState('');
  const [receivedInput, setReceivedInput] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<CashDeskPaymentChoice>(
    preferences.defaultPaymentMethod,
  );
  const [paymentDetail, setPaymentDetail] = useState('');
  const [mixLegs, setMixLegs] = useState<CashDeskMixLeg[]>(() => buildDefaultCashDeskMixLegs(0));
  const [concept, setConcept] = useState('');
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [receiptNote, setReceiptNote] = useState('');
  const [photoAttachment, setPhotoAttachment] = useState<ProcessedAttachment | null>(null);
  const [processingPhoto, setProcessingPhoto] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Feed filters & delete state
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');
  const [feedScope, setFeedScope] = useState<FeedScope>('shift');
  const [search, setSearch] = useState('');
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  const amountRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  // Keep default payment method aligned with preferences when changed in Settings
  useEffect(() => {
    setPaymentMethod(preferences.defaultPaymentMethod);
  }, [preferences.defaultPaymentMethod]);

  // Reset transient inputs cleanly when switching cuts
  useEffect(() => {
    setAmountInput('');
    setReceivedInput('');
    setConcept('');
    setPaymentDetail('');
    setMixLegs(buildDefaultCashDeskMixLegs(0));
    setReceiptNote('');
    setPhotoAttachment(null);
    setFormError(null);
    setSuccessMsg(null);
    setConfirmDeleteKey(null);
  }, [cut?.id]);

  // Keyboard shortcuts: Alt+E (Entrada) and Alt+S (Salida)
  useEffect(() => {
    if (!preferences.keyboardShortcutsEnabled || !cut || isClosed) return;
    function onKeyDown(e: KeyboardEvent) {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      const key = e.key.toLowerCase();
      if (key === 'e') {
        e.preventDefault();
        setDirection('entrada');
        setFormError(null);
        amountRef.current?.focus();
      } else if (key === 's') {
        e.preventDefault();
        setDirection('salida');
        setFormError(null);
        amountRef.current?.focus();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [preferences.keyboardShortcutsEnabled, cut, isClosed]);

  const parsedAmount = useMemo(() => {
    const n = parseFloat(amountInput.replace(',', '.'));
    return Number.isFinite(n) ? roundMoney(n) : NaN;
  }, [amountInput]);

  const parsedReceived = useMemo(() => {
    const n = parseFloat(receivedInput.replace(',', '.'));
    return Number.isFinite(n) ? roundMoney(n) : NaN;
  }, [receivedInput]);

  const parsedMixLegs = useMemo(
    () =>
      mixLegs.map((leg) => {
        const parsed = parseFloat(leg.amountStr.replace(',', '.'));
        return {
          ...leg,
          amount: Number.isFinite(parsed) && parsed > 0 ? roundMoney(parsed) : 0,
        };
      }),
    [mixLegs],
  );

  const mixAssignedTotal = useMemo(
    () => roundMoney(parsedMixLegs.reduce((acc, leg) => acc + leg.amount, 0)),
    [parsedMixLegs],
  );

  const mixUnassigned = useMemo(() => {
    const target = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;
    return roundMoney(target - mixAssignedTotal);
  }, [parsedAmount, mixAssignedTotal]);

  const mixCashPortion = useMemo(
    () =>
      roundMoney(
        parsedMixLegs
          .filter((leg) => leg.method === 'efectivo')
          .reduce((acc, leg) => acc + leg.amount, 0),
      ),
    [parsedMixLegs],
  );

  const cashTargetForChange =
    paymentMethod === 'efectivo'
      ? parsedAmount
      : paymentMethod === 'mixto' && mixCashPortion > 0
        ? mixCashPortion
        : NaN;

  const changeDue = useMemo(() => {
    if (
      direction !== 'entrada' ||
      entryKind !== 'venta' ||
      !Number.isFinite(cashTargetForChange) ||
      cashTargetForChange <= 0 ||
      !Number.isFinite(parsedReceived)
    ) {
      return null;
    }
    return roundMoney(parsedReceived - cashTargetForChange);
  }, [direction, entryKind, cashTargetForChange, parsedReceived]);

  function handleSelectPaymentMethod(next: CashDeskPaymentChoice) {
    setPaymentMethod(next);
    setFormError(null);
    if (next === 'mixto') {
      const target = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;
      const sum = roundMoney(
        mixLegs.reduce((acc, l) => acc + Math.max(0, roundMoney(parseFloat(l.amountStr.replace(',', '.')) || 0)), 0),
      );
      if (mixLegs.length < 2 || (target > 0 && Math.abs(sum - target) > 0.01)) {
        setMixLegs(buildDefaultCashDeskMixLegs(target));
      }
    }
  }

  function handleMixLegMethod(legId: string, method: ActivePaymentMethod) {
    setMixLegs((prev) =>
      prev.map((leg) =>
        leg.id === legId ? { ...leg, method, detail: method === 'otro' ? leg.detail : '' } : leg,
      ),
    );
    setFormError(null);
  }

  function handleMixLegDetail(legId: string, detail: string) {
    setMixLegs((prev) => prev.map((leg) => (leg.id === legId ? { ...leg, detail } : leg)));
  }

  function handleMixLegAmount(legId: string, amountStr: string) {
    setMixLegs((prev) => {
      const idx = prev.findIndex((leg) => leg.id === legId);
      if (idx === -1) return prev;
      const next = prev.map((leg) => (leg.id === legId ? { ...leg, amountStr } : leg));
      const target = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;
      if (next.length === 2 && idx === 0 && target > 0) {
        const parsed = roundMoney(parseFloat(amountStr.replace(',', '.')) || 0);
        if (Number.isFinite(parsed) && parsed >= 0 && parsed <= target) {
          next[1] = { ...next[1], amountStr: String(roundMoney(Math.max(0, target - parsed))) };
        }
      }
      return next;
    });
    setFormError(null);
  }

  function handleAssignMixRemaining(legId: string) {
    const target = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;
    if (target <= 0) return;
    setMixLegs((prev) => {
      const othersSum = roundMoney(
        prev
          .filter((leg) => leg.id !== legId)
          .reduce((acc, leg) => acc + Math.max(0, roundMoney(parseFloat(leg.amountStr.replace(',', '.')) || 0)), 0),
      );
      const needed = roundMoney(Math.max(0, target - othersSum));
      return prev.map((leg) => (leg.id === legId ? { ...leg, amountStr: String(needed) } : leg));
    });
    setFormError(null);
  }

  function handleAddMixLeg() {
    setMixLegs((prev) => {
      if (prev.length >= 6) return prev;
      const candidateOrder: ActivePaymentMethod[] = [
        'transferencia',
        'efectivo',
        'tarjeta',
        'cupon',
        'otro',
      ];
      const used = new Set(prev.map((l) => l.method));
      const nextMethod = candidateOrder.find((m) => !used.has(m)) ?? 'tarjeta';
      return [
        ...prev,
        {
          id: `cd_mix_${Date.now()}_${prev.length + 1}`,
          method: nextMethod,
          amountStr: mixUnassigned > 0 ? String(mixUnassigned) : '',
          detail: '',
        },
      ];
    });
    setFormError(null);
  }

  function handleRemoveMixLeg(legId: string) {
    setMixLegs((prev) => (prev.length <= 2 ? prev : prev.filter((leg) => leg.id !== legId)));
    setFormError(null);
  }

  const activeShiftSummary = summary
    ? activeShift === '1'
      ? summary.shift1
      : summary.shift2
    : null;

  const shiftManagerName =
    cut && (activeShift === '1' ? cut.shift1Manager : cut.shift2Manager)
      ? activeShift === '1'
        ? cut.shift1Manager
        : cut.shift2Manager
      : 'Sin asignar';

  // Unified chronological ledger of ALL entries & exits
  const unifiedFeed = useMemo<UnifiedEntryItem[]>(() => {
    const list: UnifiedEntryItem[] = [];

    for (const o of orders) {
      list.push({
        id: `ord_${o.id}`,
        source: 'order',
        direction: 'entrada',
        shift: o.shift,
        time: o.time,
        createdAtMs: o.createdAt?.toMillis?.() ?? 0,
        title: o.description.trim() || 'Venta de mostrador',
        subtitle: `${o.folio} · ${formatOrderPaymentLabel(o)} · Turno ${o.shift} · ${o.time}`,
        amount: o.amount,
        rawOrder: o,
      });
    }

    for (const e of expenses) {
      list.push({
        id: `exp_${e.id}`,
        source: 'expense',
        direction: 'salida',
        shift: e.shift,
        time: e.time,
        createdAtMs: e.createdAt?.toMillis?.() ?? 0,
        title: e.concept,
        subtitle: `${e.folio} · ${e.category} · Turno ${e.shift} · ${e.time}`,
        amount: e.amount,
        rawExpense: e,
      });
    }

    for (const m of movements) {
      const isEntry = m.type === 'entrada';
      list.push({
        id: `mov_${m.id}`,
        source: 'movement',
        direction: isEntry ? 'entrada' : 'salida',
        shift: m.shift,
        time: m.time,
        createdAtMs: m.createdAt?.toMillis?.() ?? 0,
        title: m.concept,
        subtitle: `${CASH_MOVEMENT_LABELS[m.type]} · Turno ${m.shift} · ${m.time}`,
        amount: m.amount,
        rawMovement: m,
      });
    }

    return list.sort((a, b) => {
      if (b.createdAtMs !== a.createdAtMs) return b.createdAtMs - a.createdAtMs;
      return b.time.localeCompare(a.time);
    });
  }, [orders, expenses, movements]);

  const scopedFeed = useMemo(() => {
    if (feedScope === 'day') return unifiedFeed;
    return unifiedFeed.filter((item) => item.shift === activeShift);
  }, [unifiedFeed, feedScope, activeShift]);

  const filteredFeed = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedFeed.filter((item) => {
      if (feedFilter !== 'all' && item.direction !== feedFilter) return false;
      if (!q) return true;
      return `${item.title} ${item.subtitle} ${item.amount}`.toLowerCase().includes(q);
    });
  }, [scopedFeed, feedFilter, search]);

  const entradaCount = useMemo(
    () => scopedFeed.filter((i) => i.direction === 'entrada').length,
    [scopedFeed],
  );
  const salidaCount = useMemo(
    () => scopedFeed.filter((i) => i.direction === 'salida').length,
    [scopedFeed],
  );

  function handleQuickAmountAdd(delta: number) {
    const current = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;
    const next = roundMoney(Math.min(LIMITS.MAX_AMOUNT, current + delta));
    setAmountInput(String(next));
    setFormError(null);
    amountRef.current?.focus();
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    setProcessingPhoto(true);
    try {
      const processed = await compressImageFile(file);
      setPhotoAttachment(processed);
    } catch (err) {
      setPhotoAttachment(null);
      setFormError(err instanceof Error ? err.message : 'No se pudo procesar la foto del ticket.');
    } finally {
      setProcessingPhoto(false);
      e.target.value = '';
    }
  }

  async function handleOpenNewCut(e: React.FormEvent) {
    e.preventDefault();
    setCreateCutError(null);
    setCreatingCut(true);
    try {
      await onCreateCut({
        date: newDate,
        branchId: activeBranch.id,
        branchName: activeBranch.name,
        shift1Manager: newMgr1.trim(),
        shift2Manager: newMgr2.trim(),
        shift1OpeningFund: Math.max(0, parseFloat(newFund1) || 0),
        shift2OpeningFund: Math.max(0, parseFloat(newFund2) || 0),
      });
    } catch (err) {
      setCreateCutError(err instanceof Error ? err.message : 'No se pudo abrir la jornada.');
    } finally {
      setCreatingCut(false);
    }
  }

  async function handleSubmitMovement(e: React.FormEvent) {
    e.preventDefault();
    if (!cut || isClosed || submittingRef.current) return;
    setFormError(null);
    setSuccessMsg(null);

    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError('Ingresa un monto válido mayor a $0.00.');
      amountRef.current?.focus();
      return;
    }
    if (parsedAmount > LIMITS.MAX_AMOUNT) {
      setFormError(`El monto no puede superar ${formatCurrency(LIMITS.MAX_AMOUNT)}.`);
      return;
    }

    const nowTime = getCurrentHHMM();

    if (direction === 'entrada' && entryKind === 'venta') {
      if (paymentMethod === 'mixto') {
        const activeLegs = parsedMixLegs.filter((leg) => leg.amount >= 0.01);
        if (activeLegs.length < 2) {
          setFormError('En pago dividido captura al menos 2 métodos con monto mayor a $0.00.');
          return;
        }
        if (activeLegs.some((leg) => leg.method === 'otro' && !leg.detail.trim())) {
          setFormError('Especifica cuál fue el método de pago en "Otros".');
          return;
        }
        if (Math.abs(mixUnassigned) >= 0.01) {
          setFormError(
            mixUnassigned > 0
              ? `Faltan ${formatCurrency(mixUnassigned)} por asignar entre los métodos de pago.`
              : `La suma de los métodos excede el total por ${formatCurrency(Math.abs(mixUnassigned))}.`,
          );
          return;
        }
        submittingRef.current = true;
        setSubmitting(true);
        try {
          const baseFolio = nextOrderFolio(orders);
          const cleanConcept = concept.trim();
          const legsPayload = activeLegs.map((leg, i) => ({
            folio: `${baseFolio}-P${i + 1}`.slice(0, 32),
            shift: activeShift,
            time: nowTime,
            description: cleanConcept
              ? `${cleanConcept} (Pago ${i + 1}/${activeLegs.length})`.slice(0, LIMITS.DESCRIPTION_MAX)
              : `Pago dividido ${i + 1}/${activeLegs.length}`,
            paymentMethod: leg.method,
            paymentDetail: leg.method === 'otro' ? leg.detail.trim() : '',
            amount: leg.amount,
          }));
          if (onAddSplitOrders) {
            await onAddSplitOrders(legsPayload, baseFolio, parsedAmount);
          } else {
            for (const legPayload of legsPayload) {
              await onAddOrder(legPayload);
            }
          }
          if (preferences.soundEnabled) playActionChime('entrada');
          setAmountInput('');
          setReceivedInput('');
          setConcept('');
          setPaymentDetail('');
          setMixLegs(buildDefaultCashDeskMixLegs(0));
          setSuccessMsg(
            `Entrada dividida registrada (${baseFolio} · ${formatCurrency(parsedAmount)} en ${activeLegs.length} métodos)`,
          );
          amountRef.current?.focus();
        } catch (err) {
          setFormError(err instanceof Error ? err.message : 'No se pudo registrar la entrada dividida.');
        } finally {
          submittingRef.current = false;
          setSubmitting(false);
        }
        return;
      }

      if (paymentMethod === 'otro' && !paymentDetail.trim()) {
        setFormError('Especifica cuál fue el método de pago en "Otros".');
        return;
      }
      submittingRef.current = true;
      setSubmitting(true);
      try {
        const folio = nextOrderFolio(orders);
        await onAddOrder({
          folio,
          shift: activeShift,
          time: nowTime,
          description: concept.trim(),
          paymentMethod,
          paymentDetail: paymentMethod === 'otro' ? paymentDetail.trim() : '',
          amount: parsedAmount,
        });
        if (preferences.soundEnabled) playActionChime('entrada');
        setAmountInput('');
        setReceivedInput('');
        setConcept('');
        setPaymentDetail('');
        setSuccessMsg(`Entrada registrada (${folio} · ${formatCurrency(parsedAmount)})`);
        amountRef.current?.focus();
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'No se pudo registrar la entrada.');
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
      return;
    }

    if (direction === 'entrada' && entryKind === 'reposicion') {
      if (!concept.trim()) {
        setFormError('Escribe el motivo de la entrada o reposición a caja.');
        return;
      }
      submittingRef.current = true;
      setSubmitting(true);
      try {
        await onAddMovement({
          shift: activeShift,
          type: 'entrada',
          time: nowTime,
          concept: concept.trim(),
          amount: parsedAmount,
        });
        if (preferences.soundEnabled) playActionChime('entrada');
        setAmountInput('');
        setConcept('');
        setSuccessMsg(`Reposición registrada (+${formatCurrency(parsedAmount)})`);
        amountRef.current?.focus();
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'No se pudo registrar la reposición.');
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
      return;
    }

    if (direction === 'salida' && exitKind === 'compra') {
      if (!concept.trim()) {
        setFormError('Escribe qué se compró o el concepto del gasto.');
        return;
      }
      submittingRef.current = true;
      setSubmitting(true);
      try {
        const folio = nextExpenseFolio(cut.date, expenses);
        const receiptType: ReceiptType = photoAttachment
          ? 'foto'
          : receiptNote.trim()
            ? 'nota'
            : 'ninguno';
        await onAddExpense({
          folio,
          shift: activeShift,
          managerName: shiftManagerName,
          time: nowTime,
          concept: concept.trim(),
          category,
          amount: parsedAmount,
          receiptType,
          receiptNote: receiptNote.trim(),
          attachment: photoAttachment,
        });
        if (preferences.soundEnabled) playActionChime('salida');
        setAmountInput('');
        setConcept('');
        setReceiptNote('');
        setPhotoAttachment(null);
        setSuccessMsg(`Salida registrada (${folio} · −${formatCurrency(parsedAmount)})`);
        amountRef.current?.focus();
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'No se pudo registrar la compra.');
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
      return;
    }

    // Salida -> Retiro o Depósito
    if (!concept.trim()) {
      setFormError('Escribe el concepto del retiro o depósito.');
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const movType: CashMovementType = exitKind === 'deposito' ? 'deposito' : 'retiro';
      await onAddMovement({
        shift: activeShift,
        type: movType,
        time: nowTime,
        concept: concept.trim(),
        amount: parsedAmount,
      });
      if (preferences.soundEnabled) playActionChime('salida');
      setAmountInput('');
      setConcept('');
      setSuccessMsg(
        `${CASH_MOVEMENT_LABELS[movType]} registrado (−${formatCurrency(parsedAmount)})`,
      );
      amountRef.current?.focus();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo registrar la salida.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  async function handleConfirmDelete(item: UnifiedEntryItem) {
    setConfirmDeleteKey(null);
    if (item.source === 'order' && item.rawOrder) {
      await onDeleteOrder(item.rawOrder.id);
    } else if (item.source === 'expense' && item.rawExpense) {
      await onDeleteExpense(item.rawExpense);
    } else if (item.source === 'movement' && item.rawMovement) {
      await onDeleteMovement(item.rawMovement.id);
    }
  }

  // Empty state: allow opening today's cash register directly right here
  if (!cut || !summary || !activeShiftSummary) {
    return (
      <div className="max-w-3xl mx-auto py-4 space-y-6">
        <div className="bizu-card rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5 border-b border-[var(--border-subtle)] pb-5">
            <p className="text-xs font-medium text-[var(--accent-primary)]">
              {activeBranch.name} · {formatDateLongEs(getTodayIsoDate())}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
              Abre la caja para registrar entradas y salidas
            </h1>
            <p className="text-sm text-[var(--text-muted)]">
              Inicia la jornada de hoy en un paso para comenzar a registrar ventas, compras, retiros y reposiciones desde una sola pantalla.
            </p>
          </div>

          <form onSubmit={(e) => void handleOpenNewCut(e)} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="quick-open-date"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                >
                  Fecha de jornada
                </label>
                <input
                  id="quick-open-date"
                  type="date"
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  required
                  className="bizu-input w-full px-3.5 py-2.5 text-sm rounded-lg"
                />
              </div>

              <div>
                <label
                  htmlFor="quick-open-fund1"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                >
                  Fondo inicial Turno 1 ($)
                </label>
                <input
                  id="quick-open-fund1"
                  type="number"
                  min="0"
                  step="0.01"
                  value={newFund1}
                  onChange={(e) => setNewFund1(e.target.value)}
                  className="bizu-input font-mono-num w-full px-3.5 py-2.5 text-sm rounded-lg"
                />
              </div>

              <div>
                <label
                  htmlFor="quick-open-fund2"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                >
                  Fondo inicial Turno 2 ($)
                </label>
                <input
                  id="quick-open-fund2"
                  type="number"
                  min="0"
                  step="0.01"
                  value={newFund2}
                  onChange={(e) => setNewFund2(e.target.value)}
                  className="bizu-input font-mono-num w-full px-3.5 py-2.5 text-sm rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="quick-open-mgr1"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                >
                  Nombre Completo · Turno 1 (opcional)
                </label>
                <input
                  id="quick-open-mgr1"
                  type="text"
                  list="quick-emp-list"
                  value={newMgr1}
                  onChange={(e) => setNewMgr1(e.target.value)}
                  placeholder="Ej. Ana López"
                  maxLength={LIMITS.NAME_MAX}
                  className="bizu-input w-full px-3.5 py-2.5 text-sm rounded-lg"
                />
              </div>

              <div>
                <label
                  htmlFor="quick-open-mgr2"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                >
                  Nombre Completo · Turno 2 (opcional)
                </label>
                <input
                  id="quick-open-mgr2"
                  type="text"
                  list="quick-emp-list"
                  value={newMgr2}
                  onChange={(e) => setNewMgr2(e.target.value)}
                  placeholder="Ej. Carlos Ruiz"
                  maxLength={LIMITS.NAME_MAX}
                  className="bizu-input w-full px-3.5 py-2.5 text-sm rounded-lg"
                />
              </div>
            </div>

            <datalist id="quick-emp-list">
              {activeEmployees.map((emp) => (
                <option key={emp.id} value={emp.name} />
              ))}
            </datalist>

            {createCutError && (
              <p role="alert" className="text-xs text-[var(--status-danger)]">
                {createCutError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onGoToNotebook}
                  className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  Ver Notebook sin datos
                </button>
                {cuts.length > 0 && (
                  <button
                    type="button"
                    onClick={onGoToHistory}
                    className="bizu-btn-secondary px-3.5 py-2.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    Ver historial ({cuts.length})
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={creatingCut}
                className="bizu-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <Plus className="w-4 h-4" />
                {creatingCut ? 'Abriendo caja...' : 'Abrir Caja y Empezar'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  const totalShiftEntries = roundMoney(
    activeShiftSummary.totalSales + activeShiftSummary.cashEntries,
  );
  const totalShiftExits = activeShiftSummary.totalOutflows;

  return (
    <div className={isCompact ? 'space-y-4' : 'space-y-6'}>
      {/* Encabezado limpio con selector de turno y accesos directos */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
            <span>{cut.branchName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">{formatDateShortEs(cut.date)}</span>
            <span aria-hidden="true">·</span>
            <span
              className={
                isClosed ? 'text-red-500 font-semibold' : 'text-[var(--status-ok)] font-semibold'
              }
            >
              {isClosed ? 'Jornada cerrada' : 'Caja abierta'}
            </span>
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)] mt-0.5">
            Entradas y Salidas
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Selector de fecha por calendario */}
          {cuts.length > 0 && (
            <CutHistoryCalendarPicker
              cuts={cuts}
              selectedCutId={cut.id}
              onSelectCut={onSelectCut}
              label="Calendario"
            />
          )}

          {/* Selector de turno */}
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
              Turno 1 · Matutino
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
              Turno 2 · Vespertino
            </button>
          </div>

          <button
            type="button"
            onClick={() => onGoToShiftCut(activeShift)}
            className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
          >
            <Calculator className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
            Corte
          </button>

          <button
            type="button"
            onClick={onGoToNotebook}
            className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
            Notebook
          </button>
        </div>
      </div>

      {/* Tira compacta de 3 métricas principales del turno */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className={`bizu-card rounded-xl ${isCompact ? 'p-3.5' : 'p-4'}`}>
          <div className="text-xs text-[var(--text-muted)]">
            Entradas Turno {activeShift}
          </div>
          <div className="font-mono-num text-2xl font-bold text-[var(--status-ok)] mt-1">
            +{formatCurrency(totalShiftEntries)}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] mt-1 truncate">
            Efectivo {formatCurrency(activeShiftSummary.cashSales)} · Tarjeta{' '}
            {formatCurrency(activeShiftSummary.cardSales)}
            {activeShiftSummary.cashEntries > 0
              ? ` · Rep. ${formatCurrency(activeShiftSummary.cashEntries)}`
              : ''}
          </div>
        </div>

        <div className={`bizu-card rounded-xl ${isCompact ? 'p-3.5' : 'p-4'}`}>
          <div className="text-xs text-[var(--text-muted)]">
            Salidas Turno {activeShift}
          </div>
          <div className="font-mono-num text-2xl font-bold text-[var(--status-danger)] mt-1">
            −{formatCurrency(totalShiftExits)}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] mt-1 truncate">
            Compras {formatCurrency(activeShiftSummary.expenses)} · Retiros/Dep.{' '}
            {formatCurrency(roundMoney(activeShiftSummary.withdrawals + activeShiftSummary.deposits))}
          </div>
        </div>

        <div className={`bizu-card rounded-xl ${isCompact ? 'p-3.5' : 'p-4'}`}>
          <div className="text-xs text-[var(--text-muted)]">
            Efectivo esperado en caja · T{activeShift}
          </div>
          <div className="font-mono-num text-2xl font-bold text-[var(--accent-primary)] mt-1">
            {formatCurrency(activeShiftSummary.expectedCash)}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] mt-1 truncate">
            Fondo inicial {formatCurrency(activeShiftSummary.openingFund)} · Resp.{' '}
            {shiftManagerName}
          </div>
        </div>
      </div>

      {/* Área principal de 2 columnas: Registro Simple + Bitácora Unificada */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* IZQUIERDA (5 cols): Registro Unificado */}
        <section className="lg:col-span-5 bizu-card rounded-2xl p-5 sm:p-6 space-y-5">
          {isClosed && (
            <div className="p-3.5 rounded-xl bg-[var(--status-warn-bg)] border border-[var(--status-warn-border)] text-xs text-[var(--status-warn)] flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <Lock className="w-4 h-4 shrink-0" />
                <span>
                  Esta jornada está cerrada. Reábrela si necesitas registrar o corregir movimientos.
                </span>
              </div>
              {onReopenCut && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={async () => {
                    setSubmitting(true);
                    try {
                      await onReopenCut();
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                  className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <Unlock className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  {submitting ? 'Reabriendo...' : 'Reabrir jornada'}
                </button>
              )}
            </div>
          )}

          {/* Switch gigante Entrada vs Salida */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => {
                setDirection('entrada');
                setFormError(null);
                setSuccessMsg(null);
              }}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
                direction === 'entrada'
                  ? 'bg-[var(--status-ok)] text-[#062012]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <ArrowDownLeft className="w-4 h-4" />
              Entrada
            </button>
            <button
              type="button"
              onClick={() => {
                setDirection('salida');
                setFormError(null);
                setSuccessMsg(null);
              }}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
                direction === 'salida'
                  ? 'bg-[var(--status-danger)] text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <ArrowUpRight className="w-4 h-4" />
              Salida
            </button>
          </div>

          {/* Subtipo según Entrada o Salida */}
          {direction === 'entrada' ? (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setEntryKind('venta')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                  entryKind === 'venta'
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Venta / Comanda
              </button>
              <button
                type="button"
                onClick={() => setEntryKind('reposicion')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                  entryKind === 'reposicion'
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Reposición / Fondo
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'compra', label: 'Compra / Gasto' },
                  { id: 'retiro', label: 'Retiro caja' },
                  { id: 'deposito', label: 'Depósito' },
                ] as { id: ExitKind; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setExitKind(opt.id)}
                  className={`py-2 px-2.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                    exitKind === opt.id
                      ? 'border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={(e) => void handleSubmitMovement(e)} className="space-y-4">
            {/* Monto grande + botones de montos rápidos */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="unified-amount"
                  className="text-xs font-semibold text-[var(--text-secondary)]"
                >
                  Monto ($)
                </label>
                {amountInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setAmountInput('');
                      setReceivedInput('');
                    }}
                    className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Limpiar
                  </button>
                )}
              </div>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono-num text-xl font-bold text-[var(--text-muted)]">
                  $
                </span>
                <input
                  ref={amountRef}
                  id="unified-amount"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0.01"
                  disabled={isClosed || submitting}
                  value={amountInput}
                  onChange={(e) => {
                    setAmountInput(e.target.value);
                    setFormError(null);
                  }}
                  placeholder="0.00"
                  className="bizu-input font-mono-num w-full pl-9 pr-4 py-3 text-2xl font-bold rounded-xl"
                />
              </div>

              {/* Botones rápidos configurables */}
              <div className="flex flex-wrap gap-1.5">
                {preferences.quickAmounts.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    disabled={isClosed || submitting}
                    onClick={() => handleQuickAmountAdd(amt)}
                    className="px-2.5 py-1 text-xs font-mono-num font-semibold rounded-md bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-primary)] transition-colors cursor-pointer disabled:opacity-45"
                  >
                    +${amt}
                  </button>
                ))}
              </div>
            </div>

            {/* Campos específicos de VENTA */}
            {direction === 'entrada' && entryKind === 'venta' && (
              <>
                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-[var(--text-secondary)]">
                    Método de pago
                  </span>
                  <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-3 2xl:grid-cols-6 gap-1.5">
                    {PRIMARY_PAYMENT_METHODS.map((method) => {
                      const active = paymentMethod === method;
                      return (
                        <button
                          key={method}
                          type="button"
                          disabled={isClosed || submitting}
                          onClick={() => handleSelectPaymentMethod(method)}
                          className={`py-2 px-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap truncate ${
                            active
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {PAYMENT_METHOD_LABELS[method]}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      disabled={isClosed || submitting}
                      onClick={() => handleSelectPaymentMethod('mixto')}
                      className={`py-2 px-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap truncate ${
                        paymentMethod === 'mixto'
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Mixto
                    </button>
                  </div>
                </div>

                {paymentMethod === 'mixto' && (
                  <div className="p-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--accent-primary-border)] space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[var(--text-primary)]">
                        Pago dividido ({mixLegs.length} métodos)
                      </span>
                      <span
                        className={`font-mono-num font-bold ${
                          Number.isFinite(parsedAmount) && parsedAmount > 0 && Math.abs(mixUnassigned) < 0.01
                            ? 'text-[var(--status-ok)]'
                            : 'text-[var(--status-warn)]'
                        }`}
                      >
                        {!Number.isFinite(parsedAmount) || parsedAmount <= 0
                          ? 'Ingresa el monto total arriba'
                          : Math.abs(mixUnassigned) < 0.01
                            ? `Cuadrado (${formatCurrency(mixAssignedTotal)})`
                            : mixUnassigned > 0
                              ? `Falta ${formatCurrency(mixUnassigned)}`
                              : `Excede ${formatCurrency(Math.abs(mixUnassigned))}`}
                      </span>
                    </div>

                    <div className="space-y-2">
                      {mixLegs.map((leg, idx) => (
                        <div key={leg.id} className="space-y-1.5">
                          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
                            <select
                              aria-label={`Método de pago dividido ${idx + 1}`}
                              disabled={isClosed || submitting}
                              value={leg.method}
                              onChange={(e) =>
                                handleMixLegMethod(leg.id, e.target.value as ActivePaymentMethod)
                              }
                              className="bizu-input px-2.5 py-2 text-xs font-semibold rounded-lg flex-1 min-w-[110px]"
                            >
                              {PRIMARY_PAYMENT_METHODS.map((m) => (
                                <option key={m} value={m}>
                                  {PAYMENT_METHOD_LABELS[m]}
                                </option>
                              ))}
                            </select>
                            <input
                              type="number"
                              inputMode="decimal"
                              min="0"
                              step="0.01"
                              disabled={isClosed || submitting}
                              aria-label={`Monto dividido ${idx + 1}`}
                              value={leg.amountStr}
                              onChange={(e) => handleMixLegAmount(leg.id, e.target.value)}
                              placeholder="0.00"
                              className="bizu-input w-28 px-2.5 py-2 text-sm font-mono-num font-bold rounded-lg text-right"
                            />
                            {Number.isFinite(parsedAmount) &&
                              parsedAmount > 0 &&
                              Math.abs(mixUnassigned) >= 0.01 && (
                                <button
                                  type="button"
                                  disabled={isClosed || submitting}
                                  onClick={() => handleAssignMixRemaining(leg.id)}
                                  className="px-2 py-2 text-[11px] font-bold rounded-lg bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] hover:opacity-90 shrink-0 cursor-pointer"
                                >
                                  Resto
                                </button>
                              )}
                            {mixLegs.length > 2 && (
                              <button
                                type="button"
                                disabled={isClosed || submitting}
                                onClick={() => handleRemoveMixLeg(leg.id)}
                                aria-label="Quitar método dividido"
                                className="p-1.5 text-[var(--text-muted)] hover:text-[var(--status-danger)] cursor-pointer shrink-0"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                          {leg.method === 'otro' && (
                            <input
                              type="text"
                              maxLength={LIMITS.PAYMENT_DETAIL_MAX}
                              disabled={isClosed || submitting}
                              value={leg.detail}
                              onChange={(e) => handleMixLegDetail(leg.id, e.target.value)}
                              placeholder="Especificar método (ej. Vales, Uber Eats, Rappi)..."
                              className="bizu-input w-full px-3 py-1.5 text-xs rounded-lg"
                            />
                          )}
                        </div>
                      ))}
                    </div>

                    {mixLegs.length < 6 && (
                      <button
                        type="button"
                        disabled={isClosed || submitting}
                        onClick={handleAddMixLeg}
                        className="text-xs font-semibold text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Agregar otro método
                      </button>
                    )}
                  </div>
                )}

                {paymentMethod === 'otro' && (
                  <div>
                    <label
                      htmlFor="unified-pay-detail"
                      className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                    >
                      Especificar método
                    </label>
                    <input
                      id="unified-pay-detail"
                      type="text"
                      maxLength={LIMITS.PAYMENT_DETAIL_MAX}
                      disabled={isClosed || submitting}
                      value={paymentDetail}
                      onChange={(e) => setPaymentDetail(e.target.value)}
                      placeholder="Ej. Vales, Uber Eats, Rappi..."
                      className="bizu-input w-full px-3.5 py-2 text-sm rounded-lg"
                    />
                  </div>
                )}

                {(paymentMethod === 'efectivo' ||
                  (paymentMethod === 'mixto' && mixCashPortion > 0)) && (
                  <div className="grid grid-cols-2 gap-3 items-end">
                    <div>
                      <label
                        htmlFor="unified-received"
                        className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                      >
                        {paymentMethod === 'mixto'
                          ? `Pagó en efectivo (parte ${formatCurrency(mixCashPortion)})`
                          : 'Pagó con (opcional)'}
                      </label>
                      <input
                        id="unified-received"
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0"
                        disabled={isClosed || submitting}
                        value={receivedInput}
                        onChange={(e) => setReceivedInput(e.target.value)}
                        placeholder="$0.00"
                        className="bizu-input font-mono-num w-full px-3 py-2 text-sm rounded-lg"
                      />
                    </div>
                    <div className="py-2 px-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-right">
                      <div className="text-[11px] text-[var(--text-muted)]">Cambio</div>
                      <div
                        className={`font-mono-num text-sm font-bold ${
                          changeDue !== null && changeDue < 0
                            ? 'text-[var(--status-danger)]'
                            : 'text-[var(--accent-primary)]'
                        }`}
                      >
                        {changeDue === null
                          ? '—'
                          : changeDue < 0
                            ? `Falta ${formatCurrency(Math.abs(changeDue))}`
                            : formatCurrency(changeDue)}
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Categoría y foto rápida para COMPRA / GASTO */}
            {direction === 'salida' && exitKind === 'compra' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="unified-category"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    Categoría
                  </label>
                  <select
                    id="unified-category"
                    disabled={isClosed || submitting}
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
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
                  <span className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    Foto de nota (opcional)
                  </span>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handlePhotoUpload(e)}
                    className="hidden"
                  />
                  {photoAttachment ? (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--status-ok-bg)] border border-[var(--status-ok-border)] text-xs text-[var(--status-ok)]">
                      <span className="truncate">{photoAttachment.fileName}</span>
                      <button
                        type="button"
                        onClick={() => setPhotoAttachment(null)}
                        aria-label="Quitar foto"
                        className="cursor-pointer shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={isClosed || submitting || processingPhoto}
                      onClick={() => photoInputRef.current?.click()}
                      className="bizu-btn-secondary w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      <Camera className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                      {processingPhoto ? 'Procesando...' : 'Adjuntar foto'}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Concepto / Descripción */}
            <div>
              <label
                htmlFor="unified-concept"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                {direction === 'entrada' && entryKind === 'venta'
                  ? 'Detalle o nota (opcional)'
                  : 'Concepto (obligatorio)'}
              </label>
              <input
                id="unified-concept"
                type="text"
                maxLength={LIMITS.CONCEPT_MAX}
                disabled={isClosed || submitting}
                value={concept}
                onChange={(e) => setConcept(e.target.value)}
                placeholder={
                  direction === 'entrada'
                    ? entryKind === 'venta'
                      ? 'Ej. Latte y panqué, venta mostrador...'
                      : 'Ej. Cambio en monedas, refuerzo de caja...'
                    : exitKind === 'compra'
                      ? 'Ej. Leche entera, bolsas de hielo, vasos...'
                      : exitKind === 'deposito'
                        ? 'Ej. Depósito bancario del turno...'
                        : 'Ej. Retiro parcial a caja fuerte...'
                }
                className="bizu-input w-full px-3.5 py-2.5 text-sm rounded-lg"
              />
            </div>

            {direction === 'salida' && exitKind === 'compra' && !photoAttachment && (
              <div>
                <label
                  htmlFor="unified-receipt-note"
                  className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                >
                  Nota o folio de ticket del proveedor (opcional)
                </label>
                <input
                  id="unified-receipt-note"
                  type="text"
                  maxLength={LIMITS.RECEIPT_NOTE_MAX}
                  disabled={isClosed || submitting}
                  value={receiptNote}
                  onChange={(e) => setReceiptNote(e.target.value)}
                  placeholder="Ej. Ticket Oxxo #4821"
                  className="bizu-input w-full px-3.5 py-2 text-xs rounded-lg"
                />
              </div>
            )}

            {formError && (
              <p role="alert" className="text-xs text-[var(--status-danger)]">
                {formError}
              </p>
            )}

            {successMsg && (
              <div
                role="status"
                className="px-3 py-2 rounded-lg bg-[var(--status-ok-bg)] border border-[var(--status-ok-border)] text-xs text-[var(--status-ok)] flex items-center gap-2"
              >
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isClosed || submitting}
              className={`w-full py-3 px-4 rounded-xl text-sm font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                direction === 'entrada'
                  ? 'bizu-btn-primary'
                  : 'bg-[var(--status-danger)] hover:opacity-90 text-white'
              }`}
            >
              {submitting
                ? 'Guardando...'
                : direction === 'entrada'
                  ? entryKind === 'venta'
                    ? 'Registrar Entrada (Venta)'
                    : 'Registrar Entrada (Reposición)'
                  : exitKind === 'compra'
                    ? 'Registrar Salida (Compra / Gasto)'
                    : exitKind === 'deposito'
                      ? 'Registrar Salida (Depósito)'
                      : 'Registrar Salida (Retiro)'}
            </button>

            {preferences.keyboardShortcutsEnabled && !isClosed && (
              <p className="text-[11px] text-[var(--text-muted)] text-center">
                Atajos: Alt+E para Entrada · Alt+S para Salida
              </p>
            )}
          </form>
        </section>

        {/* DERECHA (7 cols): Bitácora Unificada de Entradas y Salidas */}
        <section className="lg:col-span-7 bizu-card rounded-2xl overflow-hidden flex flex-col">
          <div className="p-4 sm:p-5 border-b border-[var(--border-subtle)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                  Movimientos registrados
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  {feedScope === 'shift'
                    ? `Mostrando Turno ${activeShift} (${scopedFeed.length} movimientos)`
                    : `Mostrando todo el día (${scopedFeed.length} movimientos)`}
                </p>
              </div>

              <div className="inline-flex items-center p-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setFeedScope('shift')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                    feedScope === 'shift'
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Turno {activeShift}
                </button>
                <button
                  type="button"
                  onClick={() => setFeedScope('day')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                    feedScope === 'day'
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Todo el día
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex items-center p-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setFeedFilter('all')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                    feedFilter === 'all'
                      ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Todos ({scopedFeed.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFeedFilter('entrada')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                    feedFilter === 'entrada'
                      ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Entradas ({entradaCount})
                </button>
                <button
                  type="button"
                  onClick={() => setFeedFilter('salida')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                    feedFilter === 'salida'
                      ? 'bg-[var(--status-danger-bg)] text-[var(--status-danger)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Salidas ({salidaCount})
                </button>
              </div>

              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar concepto, folio o monto..."
                  className="bizu-input w-full pl-8 pr-3 py-1.5 text-xs rounded-lg"
                />
              </div>
            </div>
          </div>

          {filteredFeed.length === 0 ? (
            <div className="p-10 text-center space-y-1.5">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Sin movimientos registrados
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                Usa el formulario de la izquierda para registrar la primera entrada o salida de caja.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)] max-h-[620px] overflow-y-auto">
              {filteredFeed.map((item) => {
                const isEntry = item.direction === 'entrada';
                const confirming = confirmDeleteKey === item.id;
                return (
                  <li
                    key={item.id}
                    className={`px-4 sm:px-5 ${
                      isCompact ? 'py-2.5' : 'py-3.5'
                    } flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)] transition-colors`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          isEntry
                            ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok)]'
                            : 'bg-[var(--status-danger-bg)] text-[var(--status-danger)]'
                        }`}
                      >
                        {isEntry ? (
                          <ArrowDownLeft className="w-4 h-4" />
                        ) : (
                          <ArrowUpRight className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate">
                          {item.subtitle}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <span
                        className={`font-mono-num text-sm font-bold ${
                          isEntry ? 'text-[var(--status-ok)]' : 'text-[var(--status-danger)]'
                        }`}
                      >
                        {isEntry ? '+' : '−'}
                        {formatCurrency(item.amount)}
                      </span>

                      {!isClosed &&
                        (confirming ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleConfirmDelete(item)}
                              className="px-2 py-1 text-[11px] font-bold rounded bg-[var(--status-danger)] text-white cursor-pointer"
                            >
                              Borrar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(null)}
                              className="px-1.5 py-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteKey(item.id)}
                            title="Eliminar movimiento"
                            aria-label="Eliminar movimiento"
                            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--status-danger)] rounded-md transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
