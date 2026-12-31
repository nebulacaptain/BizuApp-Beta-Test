import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Award,
  Barcode,
  Check,
  ClipboardList,
  Clock,
  Copy,
  CreditCard,
  Gift,
  GitMerge,
  History,
  KeyRound,
  LayoutGrid,
  Lock,
  MessageCircle,
  MessageSquare,
  Minus,
  Package,
  Pencil,
  Percent,
  Plus,
  Printer,
  RotateCcw,
  Save,
  ScanBarcode,
  Search,
  ShoppingCart,
  SlidersHorizontal,
  Split,
  Trash2,
  Unlock,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  LIMITS,
  PAYMENT_METHOD_LABELS,
  PRODUCT_COLOR_SWATCHES,
  parseModifierOptions,
  parsePosAccountItems,
  parsePosAccountPayments,
  parsePosOrderMetadata,
  type ActivePaymentMethod,
  type AuditActionType,
  type Branch,
  type CustomerRecord,
  type DailyCut,
  type Employee,
  type FloorTableRecord,
  type FloorTableStatus,
  type ModifierGroup,
  type ModifierOption,
  type ModifierSelectionType,
  type OperatorRole,
  type OrderRecord,
  type PosAccount,
  type PosAccountPaymentEntry,
  type PosOrderItemSnapshot,
  type PosOrderMetadata,
  type PosOrderModifierSnapshot,
  type PrepTicketItemSnapshot,
  type Product,
  type PromotionRecord,
  type SensitiveActionKey,
  type ServiceCourse,
  type ShiftId,
  type TerminalProvider,
} from '../types/bizu';
import {
  dispatchTerminalPayment,
  type TerminalStage,
} from '../services/paymentTerminalService';
import type { BatchUpsertProductInput } from '../services/bizuService';
import {
  getSectorConfig,
  playActionChime,
  type AppPreferences,
} from '../utils/appPreferences';
import {
  formatCurrency,
  generateSafeId,
  getCurrentHHMM,
  getTodayIsoDate,
  nextOrderFolio,
  roundMoney,
} from '../utils/calculations';
import { buildCartLineSignature, calcCartTaxAndTotal } from '../utils/posCartCalculations';
import { buildWhatsAppUrl, formatSaleTicketWhatsApp } from '../utils/whatsappShare';
import {
  copyThermalTicketImageToClipboard,
  renderCustomerSaleTicketPng,
} from '../utils/thermalTicketCanvas';
import { ProductCatalogView } from './ProductCatalogView';
import type { CustomerReceiptData } from './CustomerSaleTicket';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { SalonOperationsModal, type SalonOperationMode } from './SalonOperationsModal';
import type { PinAuthApproval } from './PinAuthModal';

interface Props {
  cut: DailyCut | null;
  activeBranch: Branch;
  activeShift: ShiftId;
  orders: OrderRecord[];
  products: Product[];
  modifierGroups: ModifierGroup[];
  posAccounts: PosAccount[];
  customers: CustomerRecord[];
  promotions?: PromotionRecord[];
  employees?: Employee[];
  preferences: AppPreferences;
  onGoToOpenCut: () => void;
  onReopenCut?: () => Promise<void>;
  onOpenCashDrawer?: () => Promise<void>;
  onCompletePosSale: (params: {
    baseFolio: string;
    shift: ShiftId;
    time: string;
    description: string;
    payments: { method: ActivePaymentMethod; amount: number; detail?: string }[];
    metadata: PosOrderMetadata;
    accountName?: string;
    reopenedCount?: number;
    soldItemsForStock?: { productId: string; qty: number }[];
    customer?: CustomerRecord | null;
    tipAmount?: number;
    sellerEmployeeId?: string;
    sellerEmployeeName?: string;
    redeemedStoreCredit?: number;
    redeemedPoints?: number;
  }) => Promise<string[]>;
  onCreatePosAccount: (params: {
    branchId: string;
    cutId: string;
    name: string;
    customerId?: string;
    customerName?: string;
    items: PosOrderItemSnapshot[];
    discountType: 'none' | 'percent' | 'amount';
    discountValue: number;
    notes?: string;
    openedAt: string;
    status?: 'abierta' | 'cerrada';
    paidAmount?: number;
    payments?: PosAccountPaymentEntry[];
    linkedOrderIds?: string[];
    reopenedCount?: number;
    closedAt?: string;
  }) => Promise<string>;
  onUpdatePosAccount: (
    accountId: string,
    updates: Partial<{
      name: string;
      customerId: string;
      customerName: string;
      status: 'abierta' | 'cerrada';
      items: PosOrderItemSnapshot[];
      discountType: 'none' | 'percent' | 'amount';
      discountValue: number;
      paidAmount: number;
      payments: PosAccountPaymentEntry[];
      linkedOrderIds: string[];
      reopenedCount: number;
      notes: string;
      closedAt: string;
    }>,
  ) => Promise<void>;
  onReopenPosAccount: (account: PosAccount, approval?: PinAuthApproval) => Promise<void>;
  onDeletePosAccount: (accountId: string) => Promise<void>;
  onPrintCustomerReceipt: (receipt: CustomerReceiptData) => void;
  onCreateProduct: (params: {
    branchId: string;
    sku: string;
    name: string;
    category: string;
    price: number;
    cost?: number;
    stock?: number;
    minStock?: number;
    trackStock?: boolean;
    barcode?: string;
    color: string;
    modifierGroupIds: string[];
    active: boolean;
  }) => Promise<void>;
  onUpdateProduct: (
    product: Product,
    updates: Partial<{
      branchId: string;
      sku: string;
      name: string;
      category: string;
      price: number;
      cost: number;
      stock: number;
      minStock: number;
      trackStock: boolean;
      barcode: string;
      color: string;
      modifierGroupIds: string[];
      active: boolean;
    }>,
  ) => Promise<void>;
  onDeleteProduct: (productId: string) => Promise<void>;
  onImportProductsBatch: (
    items: BatchUpsertProductInput[],
  ) => Promise<{ created: number; updated: number }>;
  onCreateModifierGroup: (params: {
    name: string;
    selectionType: ModifierSelectionType;
    required: boolean;
    options: ModifierOption[];
  }) => Promise<void>;
  onUpdateModifierGroup: (
    group: ModifierGroup,
    updates: Partial<{
      name: string;
      selectionType: ModifierSelectionType;
      required: boolean;
      options: ModifierOption[];
      active: boolean;
    }>,
  ) => Promise<void>;
  onDeleteModifierGroup: (groupId: string) => Promise<void>;
  onSeedCafeModifiers: () => Promise<number>;
  onSendToPrep?: (params: {
    accountName: string;
    customerName: string;
    items: PrepTicketItemSnapshot[];
    notes: string;
    station?: string;
  }) => Promise<void>;
  onRequestPinAuth?: (
    actionLabel: string,
    requiredMinRole: 'encargado' | 'dueno',
    meta?: {
      sensitiveKey?: SensitiveActionKey;
      affectedAmount?: number;
      referenceFolio?: string;
    },
  ) => Promise<PinAuthApproval | null>;
  onLogAudit?: (
    action: AuditActionType,
    detail: string,
    options?: {
      amount?: number;
      authorizedBy?: string;
      authorizerRole?: '' | OperatorRole;
      reason?: string;
      referenceFolio?: string;
    },
  ) => void;
  floorTables?: FloorTableRecord[];
  activeTableId?: string | null;
  onClearActiveTable?: () => void;
  onGoToFloorPlan?: () => void;
  onUpdateTableStatus?: (
    tableId: string,
    status: FloorTableStatus,
    extra?: {
      waiterName?: string;
      accountId?: string;
      openedAt?: string;
      activeCourse?: '' | ServiceCourse;
    },
  ) => Promise<void>;
  onMergeTables?: (
    targetTable: FloorTableRecord,
    sourceTables: FloorTableRecord[],
  ) => Promise<void>;
  onTransferTableOrItems?: (params: {
    sourceTable: FloorTableRecord;
    sourceAccount: PosAccount;
    targetTable: FloorTableRecord;
    transferMode: 'full' | 'items';
    selectedItemQtys: Record<number, number>;
  }) => Promise<void>;
}

interface CartLine {
  lineId: string;
  productId: string;
  sku: string;
  name: string;
  category: string;
  unitCost: number;
  qty: number;
  modifiers: PosOrderModifierSnapshot[];
  note: string;
  unitFinalPrice: number;
  course: ServiceCourse;
  seatNumber: number;
  sentToKitchen?: boolean;
  manualPriceOverride?: boolean;
}

export interface PosComposerDraft {
  cart: CartLine[];
  editingAccountId: string | null;
  activeTableId?: string | null;
  accountName: string;
  selectedCustomerId: string;
  accountNotes: string;
  discountType: 'none' | 'percent' | 'amount';
  discountInput: string;
  tipInput: string;
  sellerEmployeeId: string;
  activeSeatNumber: number;
  useStoreCredit: boolean;
  useLoyaltyPoints: boolean;
}

const POS_DRAFT_STORAGE_PREFIX = 'posdata_pos_draft_v1_';

export function getPosDraftStorageKey(branchId: string, tableId?: string | null): string {
  const base = `${POS_DRAFT_STORAGE_PREFIX}${branchId || 'default'}`;
  return tableId ? `${base}__tbl_${tableId}` : base;
}

export function loadPosComposerDraft(
  branchId: string,
  tableId?: string | null,
): PosComposerDraft | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(getPosDraftStorageKey(branchId, tableId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PosComposerDraft> | null;
    if (!parsed || typeof parsed !== 'object') return null;

    const validCart: CartLine[] = Array.isArray(parsed.cart)
      ? parsed.cart
          .filter(
            (l): l is CartLine =>
              Boolean(l) &&
              typeof l === 'object' &&
              typeof l.lineId === 'string' &&
              typeof l.productId === 'string' &&
              typeof l.name === 'string' &&
              typeof l.qty === 'number' &&
              Number.isFinite(l.qty) &&
              l.qty > 0 &&
              typeof l.unitFinalPrice === 'number' &&
              Number.isFinite(l.unitFinalPrice),
          )
          .map((l) => {
            const category = typeof l.category === 'string' ? l.category : 'General';
            const course: ServiceCourse =
              l.course === 'bebidas' ||
              l.course === '1er_tiempo' ||
              l.course === '2do_tiempo' ||
              l.course === 'postre'
                ? l.course
                : inferDefaultCourse(category);
            return {
              lineId: l.lineId,
              productId: l.productId,
              sku: typeof l.sku === 'string' ? l.sku : '',
              name: l.name,
              category,
              unitCost:
                typeof l.unitCost === 'number' && Number.isFinite(l.unitCost) ? l.unitCost : 0,
              qty: l.qty,
              modifiers: Array.isArray(l.modifiers) ? l.modifiers : [],
              note: typeof l.note === 'string' ? l.note : '',
              unitFinalPrice: l.unitFinalPrice,
              course,
              seatNumber:
                typeof l.seatNumber === 'number' &&
                Number.isFinite(l.seatNumber) &&
                l.seatNumber >= 1
                  ? Math.floor(l.seatNumber)
                  : 1,
              sentToKitchen: Boolean(l.sentToKitchen),
              ...(l.manualPriceOverride ? { manualPriceOverride: true } : {}),
            };
          })
      : [];

    const discountType =
      parsed.discountType === 'percent' || parsed.discountType === 'amount'
        ? parsed.discountType
        : 'none';

    return {
      cart: validCart,
      editingAccountId:
        typeof parsed.editingAccountId === 'string' && parsed.editingAccountId.trim()
          ? parsed.editingAccountId
          : null,
      activeTableId:
        typeof parsed.activeTableId === 'string' && parsed.activeTableId.trim()
          ? parsed.activeTableId
          : null,
      accountName: typeof parsed.accountName === 'string' ? parsed.accountName : '',
      selectedCustomerId:
        typeof parsed.selectedCustomerId === 'string' ? parsed.selectedCustomerId : '',
      accountNotes: typeof parsed.accountNotes === 'string' ? parsed.accountNotes : '',
      discountType,
      discountInput: typeof parsed.discountInput === 'string' ? parsed.discountInput : '',
      tipInput: typeof parsed.tipInput === 'string' ? parsed.tipInput : '',
      sellerEmployeeId:
        typeof parsed.sellerEmployeeId === 'string' ? parsed.sellerEmployeeId : '',
      activeSeatNumber:
        typeof parsed.activeSeatNumber === 'number' &&
        Number.isFinite(parsed.activeSeatNumber) &&
        parsed.activeSeatNumber >= 1
          ? Math.floor(parsed.activeSeatNumber)
          : 1,
      useStoreCredit: Boolean(parsed.useStoreCredit),
      useLoyaltyPoints: Boolean(parsed.useLoyaltyPoints),
    };
  } catch {
    return null;
  }
}

export function savePosComposerDraft(
  branchId: string,
  draft: PosComposerDraft,
  tableId?: string | null,
): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  const key = getPosDraftStorageKey(branchId, tableId);
  const isEmpty =
    draft.cart.length === 0 &&
    !draft.editingAccountId &&
    !draft.accountName.trim() &&
    !draft.selectedCustomerId &&
    !draft.accountNotes.trim() &&
    !draft.discountInput.trim() &&
    !draft.tipInput.trim();
  try {
    if (isEmpty) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(draft));
    }
  } catch {
    // ignore storage quota / private mode errors
  }
}

export function clearPosComposerDraft(branchId: string, tableId?: string | null): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(getPosDraftStorageKey(branchId, tableId));
    if (tableId) {
      window.localStorage.removeItem(getPosDraftStorageKey(branchId));
    }
  } catch {
    // ignore
  }
}

function inferDefaultCourse(category: string): ServiceCourse {
  const norm = category.toLowerCase();
  if (
    norm.includes('bebida') ||
    norm.includes('café') ||
    norm.includes('cafe') ||
    norm.includes('barra') ||
    norm.includes('jugo') ||
    norm.includes('refresco') ||
    norm.includes('coctel') ||
    norm.includes('cerveza') ||
    norm.includes('té')
  ) {
    return 'bebidas';
  }
  if (norm.includes('postre') || norm.includes('pastel') || norm.includes('pan') || norm.includes('dulce')) {
    return 'postre';
  }
  return '1er_tiempo';
}

type PosSubTab = 'pos' | 'abiertas' | 'historial' | 'catalogo';
type PosPaymentChoice = 'efectivo' | 'tarjeta' | 'transferencia' | 'cupon' | 'mixto';

interface PosMixPaymentLeg {
  id: string;
  method: ActivePaymentMethod;
  amountStr: string;
  detail: string;
}

function buildDefaultMixLegs(total: number): PosMixPaymentLeg[] {
  const safeTotal = roundMoney(Math.max(0, total));
  const firstHalf = roundMoney(safeTotal / 2);
  const secondHalf = roundMoney(Math.max(0, safeTotal - firstHalf));
  return [
    { id: 'mix_1', method: 'tarjeta', amountStr: safeTotal > 0 ? String(firstHalf) : '', detail: '' },
    { id: 'mix_2', method: 'efectivo', amountStr: safeTotal > 0 ? String(secondHalf) : '', detail: '' },
  ];
}

const QUICK_CASH_BILLS = [20, 50, 100, 200, 500];

function buildCartSignature(
  productId: string,
  modifiers: PosOrderModifierSnapshot[],
  note: string,
  course?: ServiceCourse,
  seatNumber?: number,
): string {
  return buildCartLineSignature(productId, modifiers, note, course, seatNumber);
}

function calcTaxAndTotal(
  subtotal: number,
  discountType: 'none' | 'percent' | 'amount',
  discountVal: number,
  preferences: AppPreferences,
) {
  const { discountAmount, taxAmount, total } = calcCartTaxAndTotal(
    subtotal,
    discountType,
    discountVal,
    preferences,
  );
  return { discountAmount, taxAmount, total };
}

export function PointOfSaleView({
  cut,
  activeBranch,
  activeShift,
  orders,
  products,
  modifierGroups,
  posAccounts,
  customers,
  promotions = [],
  employees = [],
  preferences,
  onGoToOpenCut,
  onReopenCut,
  onOpenCashDrawer,
  onCompletePosSale,
  onCreatePosAccount,
  onUpdatePosAccount,
  onReopenPosAccount,
  onDeletePosAccount,
  onPrintCustomerReceipt,
  onCreateProduct,
  onUpdateProduct,
  onDeleteProduct,
  onImportProductsBatch,
  onCreateModifierGroup,
  onUpdateModifierGroup,
  onDeleteModifierGroup,
  onSeedCafeModifiers,
  onSendToPrep,
  onRequestPinAuth,
  onLogAudit,
  floorTables = [],
  activeTableId = null,
  onClearActiveTable,
  onGoToFloorPlan,
  onUpdateTableStatus,
  onMergeTables,
  onTransferTableOrItems,
}: Props) {
  const sector = getSectorConfig(preferences.businessSector);

  const [viewMode, setViewMode] = useState<PosSubTab>('pos');
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Restore any in-progress POS order draft for this branch (including active table drafts)
  const initialDraftRef = useRef<PosComposerDraft | null | undefined>(undefined);
  if (initialDraftRef.current === undefined) {
    initialDraftRef.current = loadPosComposerDraft(activeBranch.id, activeTableId);
  }
  const initialDraft = initialDraftRef.current;

  // Active Account / Tab state
  const [editingAccountId, setEditingAccountId] = useState<string | null>(
    () => initialDraft?.editingAccountId ?? null,
  );
  const [accountName, setAccountName] = useState(() => initialDraft?.accountName ?? '');
  const [selectedCustomerId, setSelectedCustomerId] = useState(
    () => initialDraft?.selectedCustomerId ?? '',
  );
  const [accountNotes, setAccountNotes] = useState(() => initialDraft?.accountNotes ?? '');
  const [savingAccount, setSavingAccount] = useState(false);
  const [accountFeedback, setAccountFeedback] = useState<string | null>(null);

  // Cart & Discount
  const [cart, setCart] = useState<CartLine[]>(() => initialDraft?.cart ?? []);
  const [discountType, setDiscountType] = useState<'none' | 'percent' | 'amount'>(
    () => initialDraft?.discountType ?? 'none',
  );
  const [discountInput, setDiscountInput] = useState(() => initialDraft?.discountInput ?? '');
  const [editingNoteLineId, setEditingNoteLineId] = useState<string | null>(null);
  const [editingPriceLineId, setEditingPriceLineId] = useState<string | null>(null);
  const [editingPriceInput, setEditingPriceInput] = useState('');
  const [activeSeatNumber, setActiveSeatNumber] = useState<number>(
    () => initialDraft?.activeSeatNumber ?? 1,
  );
  const [salonOpMode, setSalonOpMode] = useState<SalonOperationMode | null>(null);

  // Modifier selector modal
  const [modModalProduct, setModModalProduct] = useState<Product | null>(null);
  const [modSelections, setModSelections] = useState<Record<string, string[]>>({});
  const [modNote, setModNote] = useState('');
  const [modErr, setModErr] = useState<string | null>(null);

  // Checkout modal
  const [showCheckout, setShowCheckout] = useState(false);
  const [paymentChoice, setPaymentChoice] = useState<PosPaymentChoice>(
    preferences.defaultPaymentMethod === 'otro' ? 'efectivo' : preferences.defaultPaymentMethod,
  );
  const [cashTenderedStr, setCashTenderedStr] = useState('');
  const [mixLegs, setMixLegs] = useState<PosMixPaymentLeg[]>(() => buildDefaultMixLegs(0));
  const [mixCashTenderedStr, setMixCashTenderedStr] = useState('');
  const [selectedTerminal, setSelectedTerminal] = useState<TerminalProvider>(
    preferences.terminalConfig?.defaultProvider ?? 'none',
  );
  const [terminalStage, setTerminalStage] = useState<TerminalStage>('idle');
  const [terminalStatusMsg, setTerminalStatusMsg] = useState<string | null>(null);
  const [submittingSale, setSubmittingSale] = useState(false);
  const submittingSaleRef = useRef(false);
  const [checkoutErr, setCheckoutErr] = useState<string | null>(null);

  // Split Bill Modal (By Items, By Seat/Guest, OR By Amount / Equal Parts)
  const [showSplitModal, setShowSplitModal] = useState(false);
  const [splitMode, setSplitMode] = useState<'items' | 'seat' | 'amount'>('items');
  const [splitItemQtys, setSplitItemQtys] = useState<Record<string, number>>({});
  const [splitSelectedSeat, setSplitSelectedSeat] = useState<number>(1);
  const [splitPartsCount, setSplitPartsCount] = useState<number>(2);
  const [splitCustomAmountStr, setSplitCustomAmountStr] = useState('');
  const [splitPaymentMethod, setSplitPaymentMethod] = useState<ActivePaymentMethod>('efectivo');
  const [splitBusy, setSplitBusy] = useState(false);
  const splitBusyRef = useRef(false);
  const [splitErr, setSplitErr] = useState<string | null>(null);

  // Post-sale feedback & Reopen states
  const [lastReceipt, setLastReceipt] = useState<CustomerReceiptData | null>(null);
  const [lastSalePhone, setLastSalePhone] = useState('');
  const [copyingLastReceiptImg, setCopyingLastReceiptImg] = useState(false);
  const [copiedLastReceiptImg, setCopiedLastReceiptImg] = useState(false);
  const [reopening, setReopening] = useState(false);
  const [reopeningAccountId, setReopeningAccountId] = useState<string | null>(null);
  const [historySearch, setHistorySearch] = useState('');
  const [showScanner, setShowScanner] = useState(false);

  const activeTable = useMemo(
    () =>
      floorTables.find(
        (t) =>
          (activeTableId && t.id === activeTableId) ||
          (editingAccountId && t.accountId === editingAccountId),
      ) ?? null,
    [floorTables, activeTableId, editingAccountId],
  );
  const lastLoadedTableRef = useRef<string | null>(null);

  // Promotions, Loyalty Wallet, Tips & Seller Assignment
  const [promoDismissed, setPromoDismissed] = useState(false);
  const [useStoreCredit, setUseStoreCredit] = useState(() => initialDraft?.useStoreCredit ?? false);
  const [useLoyaltyPoints, setUseLoyaltyPoints] = useState(
    () => initialDraft?.useLoyaltyPoints ?? false,
  );
  const [tipInput, setTipInput] = useState(() => initialDraft?.tipInput ?? '');
  const [sellerEmployeeId, setSellerEmployeeId] = useState(
    () => initialDraft?.sellerEmployeeId ?? '',
  );

  // Persist POS order draft automatically (for both counter and active table) so switching tabs never loses typed order items
  const prevBranchIdRef = useRef(activeBranch.id);
  useEffect(() => {
    if (prevBranchIdRef.current !== activeBranch.id) {
      prevBranchIdRef.current = activeBranch.id;
      const nextDraft = loadPosComposerDraft(activeBranch.id, activeTableId);
      setEditingAccountId(nextDraft?.editingAccountId ?? null);
      setAccountName(nextDraft?.accountName ?? '');
      setSelectedCustomerId(nextDraft?.selectedCustomerId ?? '');
      setAccountNotes(nextDraft?.accountNotes ?? '');
      setCart(nextDraft?.cart ?? []);
      setDiscountType(nextDraft?.discountType ?? 'none');
      setDiscountInput(nextDraft?.discountInput ?? '');
      setTipInput(nextDraft?.tipInput ?? '');
      setSellerEmployeeId(nextDraft?.sellerEmployeeId ?? '');
      setActiveSeatNumber(nextDraft?.activeSeatNumber ?? 1);
      setUseStoreCredit(nextDraft?.useStoreCredit ?? false);
      setUseLoyaltyPoints(nextDraft?.useLoyaltyPoints ?? false);
      return;
    }

    savePosComposerDraft(
      activeBranch.id,
      {
        cart,
        editingAccountId,
        activeTableId,
        accountName,
        selectedCustomerId,
        accountNotes,
        discountType,
        discountInput,
        tipInput,
        sellerEmployeeId,
        activeSeatNumber,
        useStoreCredit,
        useLoyaltyPoints,
      },
      activeTableId,
    );
  }, [
    activeBranch.id,
    activeTableId,
    cart,
    editingAccountId,
    accountName,
    selectedCustomerId,
    accountNotes,
    discountType,
    discountInput,
    tipInput,
    sellerEmployeeId,
    activeSeatNumber,
    useStoreCredit,
    useLoyaltyPoints,
  ]);
  const [drawerBusy, setDrawerBusy] = useState(false);

  const isClosed = cut?.status === 'cerrado';
  const canSell = Boolean(cut && !isClosed);

  const branchCustomers = useMemo(
    () =>
      customers
        .filter((c) => c.active && (c.branchId === 'all' || c.branchId === activeBranch.id))
        .sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [customers, activeBranch.id],
  );

  const cutAccounts = useMemo(
    () => (cut ? posAccounts.filter((a) => a.cutId === cut.id) : []),
    [posAccounts, cut],
  );

  const openAccounts = useMemo(
    () => cutAccounts.filter((a) => a.status === 'abierta'),
    [cutAccounts],
  );

  const closedAccounts = useMemo(
    () => cutAccounts.filter((a) => a.status === 'cerrada'),
    [cutAccounts],
  );

  const editingAccount = useMemo(
    () => (editingAccountId ? cutAccounts.find((a) => a.id === editingAccountId) ?? null : null),
    [cutAccounts, editingAccountId],
  );

  const activeProducts = useMemo(
    () =>
      products
        .filter((p) => p.active && (p.branchId === 'all' || p.branchId === activeBranch.id))
        .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name)),
    [products, activeBranch.id],
  );

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );

  // Keep unsent, non-overridden cart line prices & names synchronized with registered catalog prices
  useEffect(() => {
    setCart((prev) => {
      if (prev.length === 0) return prev;
      let changed = false;
      const next = prev.map((line) => {
        if (line.sentToKitchen || line.manualPriceOverride) return line;
        const catalogProduct = productMap.get(line.productId);
        if (!catalogProduct) return line;
        const basePrice = roundMoney(Number(catalogProduct.price) || 0);
        const modExtra = line.modifiers.reduce((sum, m) => sum + (Number(m.priceDelta) || 0), 0);
        const expectedPrice = roundMoney(basePrice + modExtra);
        const expectedCost =
          typeof catalogProduct.cost === 'number' && Number.isFinite(catalogProduct.cost)
            ? roundMoney(catalogProduct.cost)
            : 0;
        if (
          line.unitFinalPrice !== expectedPrice ||
          line.name !== catalogProduct.name ||
          line.category !== catalogProduct.category ||
          line.unitCost !== expectedCost
        ) {
          changed = true;
          return {
            ...line,
            name: catalogProduct.name,
            category: catalogProduct.category,
            sku: catalogProduct.sku,
            unitCost: expectedCost,
            unitFinalPrice: expectedPrice,
          };
        }
        return line;
      });
      return changed ? next : prev;
    });
  }, [productMap]);

  // Close open POS modals cleanly with Escape so global shortcut never navigates away to Main Menu
  useEffect(() => {
    if (!showCheckout && !showSplitModal && !modModalProduct) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      if (showCheckout) {
        if (!submittingSale) setShowCheckout(false);
      } else if (showSplitModal) {
        if (!splitBusy) setShowSplitModal(false);
      } else if (modModalProduct) {
        setModModalProduct(null);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [showCheckout, submittingSale, showSplitModal, splitBusy, modModalProduct]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of activeProducts) set.add(p.category);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [activeProducts]);

  const modifierGroupMap = useMemo(
    () => new Map(modifierGroups.filter((g) => g.active).map((g) => [g.id, g])),
    [modifierGroups],
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (selectedCategory !== 'all' && p.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode ?? '').toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [activeProducts, selectedCategory, search]);

  // Cart math + Auto-Promotions + Customer Loyalty / Store Credit
  const subtotal = useMemo(
    () => roundMoney(cart.reduce((acc, line) => acc + line.unitFinalPrice * line.qty, 0)),
    [cart],
  );

  const selectedCustomer = useMemo(
    () => branchCustomers.find((c) => c.id === selectedCustomerId) ?? null,
    [branchCustomers, selectedCustomerId],
  );

  const activeEmployeesList = useMemo(
    () => employees.filter((e) => e.active),
    [employees],
  );

  const bestAutoPromo = useMemo(() => {
    if (cart.length === 0 || promotions.length === 0) return null;
    const nowHHMM = getCurrentHHMM();
    let best: { promo: PromotionRecord; savings: number } | null = null;

    for (const p of promotions) {
      if (!p.active) continue;
      if (p.branchId !== 'all' && p.branchId !== activeBranch.id) continue;
      if (p.startHour && p.endHour) {
        if (p.startHour <= p.endHour) {
          if (nowHHMM < p.startHour || nowHHMM > p.endHour) continue;
        } else {
          if (nowHHMM < p.startHour && nowHHMM > p.endHour) continue;
        }
      }
      const catFilter = (p.categoryFilter ?? '').trim().toLowerCase();
      const matchingLines = catFilter
        ? cart.filter((l) => l.category.trim().toLowerCase() === catFilter)
        : cart;
      const matchingQty = matchingLines.reduce((sum, l) => sum + l.qty, 0);
      const matchingSub = roundMoney(
        matchingLines.reduce((sum, l) => sum + l.unitFinalPrice * l.qty, 0),
      );
      if (matchingQty < Math.max(1, p.minQty || 1) || matchingSub <= 0) continue;

      let savings = 0;
      if (p.type === 'percent_discount') {
        savings = roundMoney((matchingSub * Math.min(100, Math.max(0, p.discountPercent))) / 100);
      } else if (p.type === '2x1') {
        const groupSize = Math.max(2, p.minQty || 2);
        for (const line of matchingLines) {
          const freeCount = Math.floor(line.qty / groupSize);
          if (freeCount > 0) {
            savings = roundMoney(savings + freeCount * line.unitFinalPrice);
          }
        }
      } else if (p.type === 'fixed_combo') {
        if (p.fixedAmount > 0) {
          savings = roundMoney(Math.min(matchingSub, p.fixedAmount));
        } else if (p.discountPercent > 0) {
          savings = roundMoney((matchingSub * Math.min(100, p.discountPercent)) / 100);
        }
      } else if (p.type === 'happy_hour') {
        if (p.discountPercent > 0) {
          savings = roundMoney((matchingSub * Math.min(100, p.discountPercent)) / 100);
        } else if (p.fixedAmount > 0) {
          savings = roundMoney(Math.min(matchingSub, p.fixedAmount));
        }
      }

      if (savings > 0 && (!best || savings > best.savings)) {
        best = { promo: p, savings: roundMoney(Math.min(subtotal, savings)) };
      }
    }
    return best;
  }, [cart, promotions, activeBranch.id, subtotal]);

  const promoAppliedSavings =
    discountType === 'none' && !promoDismissed && bestAutoPromo ? bestAutoPromo.savings : 0;

  const discountVal = Math.max(0, parseFloat(discountInput) || 0);
  const manualOrPromoCalc = useMemo(() => {
    if (discountType !== 'none') {
      return calcTaxAndTotal(subtotal, discountType, discountVal, preferences);
    }
    if (promoAppliedSavings > 0) {
      return calcTaxAndTotal(subtotal, 'amount', promoAppliedSavings, preferences);
    }
    return calcTaxAndTotal(subtotal, 'none', 0, preferences);
  }, [subtotal, discountType, discountVal, promoAppliedSavings, preferences]);

  const availableStoreCredit = Math.max(0, roundMoney(selectedCustomer?.storeCreditBalance ?? 0));
  const availableLoyaltyPoints = Math.max(0, Math.floor(selectedCustomer?.loyaltyPoints ?? 0));

  const redeemedStoreCredit =
    useStoreCredit && availableStoreCredit > 0
      ? roundMoney(Math.min(availableStoreCredit, manualOrPromoCalc.total))
      : 0;
  const remainingAfterStoreCredit = roundMoney(
    Math.max(0, manualOrPromoCalc.total - redeemedStoreCredit),
  );
  const redeemedPoints =
    useLoyaltyPoints && availableLoyaltyPoints > 0 && remainingAfterStoreCredit > 0
      ? Math.min(availableLoyaltyPoints, Math.floor(remainingAfterStoreCredit))
      : 0;

  const discountAmount = roundMoney(
    manualOrPromoCalc.discountAmount + redeemedStoreCredit + redeemedPoints,
  );
  const taxAmount = manualOrPromoCalc.taxAmount;
  const total = roundMoney(Math.max(0, manualOrPromoCalc.total - redeemedStoreCredit - redeemedPoints));

  const alreadyPaidAmount = editingAccount ? roundMoney(editingAccount.paidAmount || 0) : 0;
  const remainingDue = roundMoney(Math.max(0, total - alreadyPaidAmount));
  const isFullCreditRedemption =
    cart.length > 0 && remainingDue === 0 && (redeemedStoreCredit > 0 || redeemedPoints > 0);
  const totalItemsCount = useMemo(() => cart.reduce((acc, l) => acc + l.qty, 0), [cart]);

  // Legacy POS orders from cut that are not tied to a PosAccount (for backward compatibility)
  const linkedOrderIdSet = useMemo(() => {
    const set = new Set<string>();
    for (const acc of cutAccounts) {
      for (const oid of acc.linkedOrderIds ?? []) set.add(oid);
    }
    return set;
  }, [cutAccounts]);

  const legacyPosOrders = useMemo(() => {
    if (!cut) return [];
    return orders.filter((o) => Boolean(o.posItemsJson) && !linkedOrderIdSet.has(o.id));
  }, [orders, cut, linkedOrderIdSet]);

  function getProductModifierGroups(product: Product): ModifierGroup[] {
    return (product.modifierGroupIds ?? [])
      .map((id) => modifierGroupMap.get(id))
      .filter((g): g is ModifierGroup => Boolean(g));
  }

  function resetCurrentWorkspace() {
    setEditingAccountId(null);
    setAccountName('');
    setSelectedCustomerId('');
    setAccountNotes('');
    setCart([]);
    setDiscountType('none');
    setDiscountInput('');
    setEditingNoteLineId(null);
    setAccountFeedback(null);
    setPromoDismissed(false);
    setUseStoreCredit(false);
    setUseLoyaltyPoints(false);
    setTipInput('');
    setActiveSeatNumber(1);
    lastLoadedTableRef.current = null;
    clearPosComposerDraft(activeBranch.id, activeTableId);
    if (onClearActiveTable) onClearActiveTable();
  }

  function loadAccountIntoEditor(account: PosAccount) {
    const items = parsePosAccountItems(account.itemsJson);
    const lines: CartLine[] = items.map((it) => {
      const course = it.course ?? inferDefaultCourse(it.category);
      const seatNumber = it.seatNumber && it.seatNumber >= 1 ? it.seatNumber : 1;
      return {
        lineId: buildCartSignature(it.productId, it.modifiers ?? [], it.note ?? '', course, seatNumber),
        productId: it.productId,
        sku: it.sku,
        name: it.name,
        category: it.category,
        unitCost: typeof it.unitCost === 'number' ? it.unitCost : (productMap.get(it.productId)?.cost ?? 0),
        qty: it.qty,
        modifiers: it.modifiers ?? [],
        note: it.note ?? '',
        unitFinalPrice: it.unitPrice,
        course,
        seatNumber,
        sentToKitchen: Boolean(it.sentToKitchen),
      };
    });
    setEditingAccountId(account.id);
    setAccountName(account.name);
    setSelectedCustomerId(account.customerId || '');
    setAccountNotes(account.notes || '');
    setCart(lines);
    setDiscountType(account.discountType);
    setDiscountInput(account.discountValue > 0 ? String(account.discountValue) : '');
    setAccountFeedback(null);
    setLastReceipt(null);
    setViewMode('pos');
  }

  useEffect(() => {
    if (!activeTableId) return;
    const table = floorTables.find((t) => t.id === activeTableId);
    if (!table) return;
    const loadKey = `${table.id}::${table.accountId}`;
    if (lastLoadedTableRef.current === loadKey) return;
    lastLoadedTableRef.current = loadKey;

    // Preserve any unsaved draft items already typed for this table before falling back to stored account / blank cart
    const savedTableDraft = loadPosComposerDraft(activeBranch.id, table.id);
    const hasUnsavedTableWork =
      Boolean(savedTableDraft) &&
      (savedTableDraft!.cart.length > 0 ||
        Boolean(savedTableDraft!.accountNotes.trim()) ||
        Boolean(savedTableDraft!.discountInput.trim()) ||
        Boolean(savedTableDraft!.tipInput.trim()));
    if (hasUnsavedTableWork && savedTableDraft) {
      setEditingAccountId(table.accountId || savedTableDraft.editingAccountId || null);
      setAccountName(savedTableDraft.accountName.trim() || table.name);
      setSelectedCustomerId(savedTableDraft.selectedCustomerId);
      setAccountNotes(savedTableDraft.accountNotes);
      setCart(savedTableDraft.cart);
      setDiscountType(savedTableDraft.discountType);
      setDiscountInput(savedTableDraft.discountInput);
      setTipInput(savedTableDraft.tipInput);
      setSellerEmployeeId(savedTableDraft.sellerEmployeeId);
      setActiveSeatNumber(savedTableDraft.activeSeatNumber);
      setUseStoreCredit(savedTableDraft.useStoreCredit);
      setUseLoyaltyPoints(savedTableDraft.useLoyaltyPoints);
      setViewMode('pos');
      return;
    }

    if (table.accountId) {
      const linkedAcc = posAccounts.find((a) => a.id === table.accountId && a.status === 'abierta');
      if (linkedAcc) {
        loadAccountIntoEditor(linkedAcc);
        return;
      }
    }
    setEditingAccountId(null);
    setAccountName(table.name);
    setSelectedCustomerId('');
    setAccountNotes('');
    setCart([]);
    setDiscountType('none');
    setDiscountInput('');
    setViewMode('pos');
  }, [activeBranch.id, activeTableId, floorTables, posAccounts]);

  function buildItemSnapshotsFromLines(lines: CartLine[]): PosOrderItemSnapshot[] {
    return lines.map((l) => ({
      productId: l.productId,
      sku: l.sku,
      name: l.name,
      category: l.category,
      qty: l.qty,
      unitPrice: l.unitFinalPrice,
      ...(l.unitCost > 0 ? { unitCost: l.unitCost } : {}),
      ...(l.modifiers.length > 0 ? { modifiers: l.modifiers } : {}),
      ...(l.note.trim() ? { note: l.note.trim() } : {}),
      lineTotal: roundMoney(l.unitFinalPrice * l.qty),
      course: l.course,
      seatNumber: l.seatNumber,
      ...(l.sentToKitchen ? { sentToKitchen: true } : {}),
    }));
  }

  function addLineToCart(
    product: Product,
    modifiers: PosOrderModifierSnapshot[],
    note: string,
  ) {
    const basePrice = roundMoney(Number(product.price) || 0);
    const extra = modifiers.reduce((sum, m) => sum + (Number(m.priceDelta) || 0), 0);
    const unitFinalPrice = roundMoney(basePrice + extra);
    const course = inferDefaultCourse(product.category);
    const seatNumber = activeSeatNumber;
    const sig = buildCartSignature(product.id, modifiers, note, course, seatNumber);

    setCart((prev) => {
      const idx = prev.findIndex(
        (l) =>
          !l.sentToKitchen &&
          !l.manualPriceOverride &&
          (l.lineId === sig || l.lineId.startsWith(`${sig}_`)),
      );
      if (idx !== -1) {
        return prev.map((l, i) =>
          i === idx
            ? {
                ...l,
                qty: l.qty + 1,
                unitFinalPrice,
                name: product.name,
                category: product.category,
              }
            : l,
        );
      }
      return [
        ...prev,
        {
          lineId: `${sig}_${Date.now().toString(36).slice(-4)}`,
          productId: product.id,
          sku: product.sku,
          name: product.name,
          category: product.category,
          unitCost:
            typeof product.cost === 'number' && Number.isFinite(product.cost)
              ? roundMoney(product.cost)
              : 0,
          qty: 1,
          modifiers,
          note: note.trim(),
          unitFinalPrice,
          course,
          seatNumber,
          sentToKitchen: false,
          manualPriceOverride: false,
        },
      ];
    });
    setLastReceipt(null);
    setAccountFeedback(null);
  }

  function handleProductTap(product: Product) {
    const attachedGroups = getProductModifierGroups(product);
    if (attachedGroups.length === 0) {
      addLineToCart(product, [], '');
      return;
    }

    const initial: Record<string, string[]> = {};
    for (const g of attachedGroups) {
      const opts = parseModifierOptions(g.optionsJson);
      if (g.required && g.selectionType === 'single' && opts.length > 0) {
        initial[g.id] = [opts[0].id];
      } else {
        initial[g.id] = [];
      }
    }
    setModModalProduct(product);
    setModSelections(initial);
    setModNote('');
    setModErr(null);
  }

  function handleToggleModOption(group: ModifierGroup, optionId: string) {
    setModSelections((prev) => {
      const current = prev[group.id] ?? [];
      if (group.selectionType === 'single') {
        if (current.includes(optionId) && !group.required) {
          return { ...prev, [group.id]: [] };
        }
        return { ...prev, [group.id]: [optionId] };
      }
      if (current.includes(optionId)) {
        return { ...prev, [group.id]: current.filter((id) => id !== optionId) };
      }
      return { ...prev, [group.id]: [...current, optionId] };
    });
  }

  function handleConfirmModifiers() {
    if (!modModalProduct) return;
    const attachedGroups = getProductModifierGroups(modModalProduct);
    const chosen: PosOrderModifierSnapshot[] = [];

    for (const g of attachedGroups) {
      const selectedIds = modSelections[g.id] ?? [];
      if (g.required && selectedIds.length === 0) {
        setModErr(`Selecciona al menos una opción en "${g.name}".`);
        return;
      }
      const opts = parseModifierOptions(g.optionsJson);
      for (const optId of selectedIds) {
        const found = opts.find((o) => o.id === optId);
        if (found) {
          chosen.push({
            groupName: g.name,
            optionName: found.name,
            priceDelta: found.priceDelta,
          });
        }
      }
    }

    addLineToCart(modModalProduct, chosen, modNote);
    setModModalProduct(null);
  }

  async function updateQty(lineId: string, delta: number) {
    const target = cart.find((l) => l.lineId === lineId);
    if (!target) return;
    if (delta < 0 && (editingAccount || target.sentToKitchen) && onRequestPinAuth) {
      const removedQty = Math.min(target.qty, Math.abs(delta));
      const affectedAmount = roundMoney(target.unitFinalPrice * removedQty);
      const approval = await onRequestPinAuth(
        `Cancelar ${removedQty}x "${target.name}" de cuenta "${editingAccount?.name || accountName || 'Actual'}"`,
        'encargado',
        {
          sensitiveKey: 'cancelar_producto_comandado',
          affectedAmount,
          referenceFolio: editingAccount?.name || accountName || undefined,
        },
      );
      if (!approval) return;
      onLogAudit?.(
        'cancelar_producto_comandado',
        `Cancelado ${removedQty}x ${target.name} en ${editingAccount?.name || accountName || 'POS'}`,
        {
          amount: affectedAmount,
          authorizedBy: approval.name,
          authorizerRole: approval.role,
          reason: approval.reason,
          referenceFolio: editingAccount?.name || accountName || undefined,
        },
      );
    }
    setCart((prev) =>
      prev
        .map((line) => (line.lineId === lineId ? { ...line, qty: line.qty + delta } : line))
        .filter((line) => line.qty > 0),
    );
  }

  async function handleConfirmPriceOverride(line: CartLine) {
    const nextPrice = roundMoney(parseFloat(editingPriceInput));
    if (!Number.isFinite(nextPrice) || nextPrice < 0) {
      setEditingPriceLineId(null);
      return;
    }
    if (Math.abs(nextPrice - line.unitFinalPrice) < 0.005) {
      setEditingPriceLineId(null);
      return;
    }
    const diffAmount = roundMoney(Math.abs(line.unitFinalPrice - nextPrice) * line.qty);
    let approval: PinAuthApproval | null = null;
    if (onRequestPinAuth) {
      approval = await onRequestPinAuth(
        `Cambiar precio de "${line.name}" de ${formatCurrency(line.unitFinalPrice)} a ${formatCurrency(nextPrice)}`,
        'encargado',
        {
          sensitiveKey: 'cambiar_precio',
          affectedAmount: diffAmount,
          referenceFolio: editingAccount?.name || accountName || undefined,
        },
      );
      if (!approval) {
        setEditingPriceLineId(null);
        return;
      }
    }
    setCart((prev) =>
      prev.map((l) =>
        l.lineId === line.lineId
          ? { ...l, unitFinalPrice: nextPrice, manualPriceOverride: true }
          : l,
      ),
    );
    onLogAudit?.(
      'cambiar_precio',
      `Precio manual "${line.name}": ${formatCurrency(line.unitFinalPrice)} → ${formatCurrency(nextPrice)} (${line.qty}x)`,
      {
        amount: diffAmount,
        authorizedBy: approval?.name,
        authorizerRole: approval?.role,
        reason: approval?.reason,
        referenceFolio: editingAccount?.name || accountName || undefined,
      },
    );
    setEditingPriceLineId(null);
    setAccountFeedback(`Precio de "${line.name}" actualizado a ${formatCurrency(nextPrice)}.`);
  }

  function updateLineNote(lineId: string, newNote: string) {
    setCart((prev) =>
      prev.map((line) => (line.lineId === lineId ? { ...line, note: newNote } : line)),
    );
  }

  function buildReceiptForCart(opts: {
    folio: string;
    isPrecheck?: boolean;
    payments?: { method: ActivePaymentMethod; amount: number; detail?: string }[];
    cashTendered?: number;
    changeDue?: number;
    linesOverride?: CartLine[];
    totalOverride?: number;
    subtotalOverride?: number;
    discountOverride?: number;
    taxOverride?: number;
    reopened?: boolean;
  }): CustomerReceiptData {
    const usedLines = opts.linesOverride ?? cart;
    const itemSnapshots = buildItemSnapshotsFromLines(usedLines);
    const customer = branchCustomers.find((c) => c.id === selectedCustomerId);
    const resolvedAccountName =
      accountName.trim() || (editingAccount ? editingAccount.name : '');
    const metadata: PosOrderMetadata = {
      items: itemSnapshots,
      subtotal: opts.subtotalOverride ?? subtotal,
      discountType,
      discountValue: discountVal,
      discountAmount: opts.discountOverride ?? discountAmount,
      ...(preferences.taxEnabled && (opts.taxOverride ?? taxAmount) > 0
        ? {
            taxAmount: opts.taxOverride ?? taxAmount,
            taxRate: preferences.taxRatePercent,
            taxIncluded: preferences.taxIncludedInPrice,
          }
        : {}),
      total: opts.totalOverride ?? total,
      paymentBreakdown: opts.payments ?? [],
      cashTendered: opts.cashTendered ?? 0,
      changeDue: opts.changeDue ?? 0,
      ...(resolvedAccountName ? { accountName: resolvedAccountName } : {}),
      ...(customer?.name ? { customerName: customer.name } : {}),
      ...(opts.reopened ? { reopened: true } : {}),
    };

    return {
      branchName: cut?.branchName || activeBranch.name,
      branchAddress: activeBranch.address,
      folio: opts.folio,
      date: cut?.date || getTodayIsoDate(),
      time: getCurrentHHMM(),
      shift: activeShift,
      cashierName: cut ? (activeShift === '1' ? cut.shift1Manager : cut.shift2Manager) : '',
      isPrecheck: opts.isPrecheck,
      metadata,
    };
  }

  function handlePrintPrecheck(targetAccount?: PosAccount) {
    if (targetAccount) {
      const items = parsePosAccountItems(targetAccount.itemsJson);
      const sub = roundMoney(items.reduce((s, i) => s + i.lineTotal, 0));
      const calc = calcTaxAndTotal(sub, targetAccount.discountType, targetAccount.discountValue, preferences);
      onPrintCustomerReceipt({
        branchName: cut?.branchName || activeBranch.name,
        branchAddress: activeBranch.address,
        folio: `PRE-${targetAccount.name.slice(0, 10).toUpperCase().replace(/[^A-Z0-9]/g, '') || 'CTA'}`,
        date: cut?.date || getTodayIsoDate(),
        time: getCurrentHHMM(),
        shift: activeShift,
        cashierName: cut ? (activeShift === '1' ? cut.shift1Manager : cut.shift2Manager) : '',
        isPrecheck: true,
        metadata: {
          items,
          subtotal: sub,
          discountType: targetAccount.discountType,
          discountValue: targetAccount.discountValue,
          discountAmount: calc.discountAmount,
          ...(preferences.taxEnabled && calc.taxAmount > 0
            ? {
                taxAmount: calc.taxAmount,
                taxRate: preferences.taxRatePercent,
                taxIncluded: preferences.taxIncludedInPrice,
              }
            : {}),
          total: calc.total,
          paymentBreakdown: [],
          cashTendered: 0,
          changeDue: 0,
          accountName: targetAccount.name,
          customerName: targetAccount.customerName || undefined,
        },
      });
      return;
    }

    if (cart.length === 0) return;
    const preReceipt = buildReceiptForCart({
      folio: `PRE-${getCurrentHHMM().replace(':', '')}`,
      isPrecheck: true,
    });
    onPrintCustomerReceipt(preReceipt);
  }

  async function handleSaveOpenAccount() {
    if (!cut || isClosed || cart.length === 0) return;
    const customer = branchCustomers.find((c) => c.id === selectedCustomerId);
    const defaultLabel = `${sector.orderSingular} #${openAccounts.length + 1}`;
    const finalName = accountName.trim() || (customer ? customer.name : defaultLabel);
    const itemSnapshots = buildItemSnapshotsFromLines(cart);

    setSavingAccount(true);
    setAccountFeedback(null);
    try {
      if (editingAccount) {
        await onUpdatePosAccount(editingAccount.id, {
          name: finalName,
          customerId: customer?.id ?? '',
          customerName: customer?.name ?? '',
          items: itemSnapshots,
          discountType,
          discountValue: discountVal,
          notes: accountNotes,
          status: 'abierta',
        });
        setAccountFeedback(`Cuenta "${finalName}" actualizada y guardada abierta.`);
      } else {
        const newId = await onCreatePosAccount({
          branchId: activeBranch.id,
          cutId: cut.id,
          name: finalName,
          customerId: customer?.id ?? '',
          customerName: customer?.name ?? '',
          items: itemSnapshots,
          discountType,
          discountValue: discountVal,
          notes: accountNotes,
          openedAt: getCurrentHHMM(),
          status: 'abierta',
        });
        setEditingAccountId(newId);
        setAccountName(finalName);
        if (activeTable && onUpdateTableStatus) {
          await onUpdateTableStatus(activeTable.id, 'ocupada', {
            accountId: newId,
            openedAt: activeTable.openedAt || new Date().toISOString(),
          });
        }
        setAccountFeedback(`Cuenta "${finalName}" guardada en ${sector.openAccountsLabel}.`);
      }
      if (preferences.soundEnabled) playActionChime('cuenta');
    } finally {
      setSavingAccount(false);
    }
  }

  function selectPaymentChoice(choice: PosPaymentChoice) {
    setPaymentChoice(choice);
    setCheckoutErr(null);
    if (choice === 'mixto') {
      const currentSum = roundMoney(
        mixLegs.reduce((acc, leg) => acc + Math.max(0, roundMoney(parseFloat(leg.amountStr) || 0)), 0),
      );
      if (mixLegs.length < 2 || Math.abs(currentSum - remainingDue) > 0.01) {
        setMixLegs(buildDefaultMixLegs(remainingDue));
        setMixCashTenderedStr('');
      }
    }
  }

  function updateMixLegMethod(legId: string, method: ActivePaymentMethod) {
    setMixLegs((prev) =>
      prev.map((leg) =>
        leg.id === legId ? { ...leg, method, detail: method === 'otro' ? leg.detail : '' } : leg,
      ),
    );
    setCheckoutErr(null);
  }

  function updateMixLegDetail(legId: string, detail: string) {
    setMixLegs((prev) => prev.map((leg) => (leg.id === legId ? { ...leg, detail } : leg)));
  }

  function updateMixLegAmount(legId: string, amountStr: string) {
    setMixLegs((prev) => {
      const idx = prev.findIndex((leg) => leg.id === legId);
      if (idx === -1) return prev;
      const next = prev.map((leg) => (leg.id === legId ? { ...leg, amountStr } : leg));
      // When splitting across 2 methods, editing the first line auto-computes the exact remainder on the second line
      if (next.length === 2 && idx === 0) {
        const parsed = roundMoney(parseFloat(amountStr) || 0);
        if (Number.isFinite(parsed) && parsed >= 0 && parsed <= remainingDue) {
          const rest = roundMoney(Math.max(0, remainingDue - parsed));
          next[1] = { ...next[1], amountStr: String(rest) };
        }
      }
      return next;
    });
    setCheckoutErr(null);
  }

  function assignRemainingToMixLeg(legId: string) {
    setMixLegs((prev) => {
      const othersSum = roundMoney(
        prev
          .filter((leg) => leg.id !== legId)
          .reduce((acc, leg) => acc + Math.max(0, roundMoney(parseFloat(leg.amountStr) || 0)), 0),
      );
      const needed = roundMoney(Math.max(0, remainingDue - othersSum));
      return prev.map((leg) => (leg.id === legId ? { ...leg, amountStr: String(needed) } : leg));
    });
    setCheckoutErr(null);
  }

  function addMixLeg() {
    setMixLegs((prev) => {
      if (prev.length >= 6) return prev;
      const currentSum = roundMoney(
        prev.reduce((acc, leg) => acc + Math.max(0, roundMoney(parseFloat(leg.amountStr) || 0)), 0),
      );
      const unassigned = roundMoney(Math.max(0, remainingDue - currentSum));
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
          id: `mix_${Date.now()}_${prev.length + 1}`,
          method: nextMethod,
          amountStr: unassigned > 0 ? String(unassigned) : '',
          detail: '',
        },
      ];
    });
    setCheckoutErr(null);
  }

  function removeMixLeg(legId: string) {
    setMixLegs((prev) => (prev.length <= 2 ? prev : prev.filter((leg) => leg.id !== legId)));
    setCheckoutErr(null);
  }

  function openCheckoutModal(preserveChoice = true) {
    if (!canSell || cart.length === 0 || (remainingDue <= 0 && !isFullCreditRedemption)) return;
    setCheckoutErr(null);
    const nextChoice: PosPaymentChoice = preserveChoice
      ? paymentChoice
      : preferences.defaultPaymentMethod === 'otro'
        ? 'efectivo'
        : preferences.defaultPaymentMethod;
    setPaymentChoice(nextChoice);
    setCashTenderedStr(String(remainingDue));
    const currentMixSum = roundMoney(
      mixLegs.reduce((acc, leg) => acc + Math.max(0, roundMoney(parseFloat(leg.amountStr) || 0)), 0),
    );
    if (mixLegs.length < 2 || Math.abs(currentMixSum - remainingDue) > 0.01) {
      setMixLegs(buildDefaultMixLegs(remainingDue));
    }
    setMixCashTenderedStr('');
    setShowCheckout(true);
  }

  function openSplitModal() {
    if (!canSell || cart.length === 0 || remainingDue <= 0) return;
    setSplitErr(null);
    setSplitMode('items');
    const initialQtys: Record<string, number> = {};
    cart.forEach((l) => {
      initialQtys[l.lineId] = 0;
    });
    setSplitItemQtys(initialQtys);
    setSplitPartsCount(2);
    setSplitCustomAmountStr(String(roundMoney(remainingDue / 2)));
    setSplitPaymentMethod('efectivo');
    setShowSplitModal(true);
  }

  const cashTendered = Math.max(0, roundMoney(parseFloat(cashTenderedStr) || 0));
  const cashChangeDue =
    paymentChoice === 'efectivo' ? roundMoney(Math.max(0, cashTendered - remainingDue)) : 0;

  const parsedMixLegs = mixLegs.map((leg) => ({
    ...leg,
    amount: Math.max(0, roundMoney(parseFloat(leg.amountStr) || 0)),
  }));
  const mixAssignedTotal = roundMoney(parsedMixLegs.reduce((acc, leg) => acc + leg.amount, 0));
  const mixUnassigned = roundMoney(remainingDue - mixAssignedTotal);
  const mixCashPortion = roundMoney(
    parsedMixLegs
      .filter((leg) => leg.method === 'efectivo')
      .reduce((acc, leg) => acc + leg.amount, 0),
  );
  const mixHasCardLeg = parsedMixLegs.some((leg) => leg.method === 'tarjeta' && leg.amount > 0);
  const mixCashTendered = Math.max(0, roundMoney(parseFloat(mixCashTenderedStr) || 0));
  const mixCashChangeDue =
    paymentChoice === 'mixto' && mixCashPortion > 0 && mixCashTendered > 0
      ? roundMoney(Math.max(0, mixCashTendered - mixCashPortion))
      : 0;

  async function handleConfirmSale(printAfter: boolean, directExactCharge = false) {
    if (
      !cut ||
      isClosed ||
      cart.length === 0 ||
      (remainingDue <= 0 && !isFullCreditRedemption) ||
      submittingSaleRef.current
    ) {
      return;
    }
    setCheckoutErr(null);

    let payments: { method: ActivePaymentMethod; amount: number; detail?: string }[] = [];
    let finalCashTendered = 0;
    let finalChangeDue = 0;

    if (isFullCreditRedemption) {
      payments = [];
      finalCashTendered = 0;
      finalChangeDue = 0;
    } else if (paymentChoice === 'efectivo') {
      const tendered = directExactCharge
        ? remainingDue
        : cashTendered > 0
          ? cashTendered
          : remainingDue;
      if (tendered + 0.005 < remainingDue) {
        setCheckoutErr(`El efectivo recibido es menor al saldo (${formatCurrency(remainingDue)}).`);
        return;
      }
      payments = [{ method: 'efectivo', amount: remainingDue }];
      finalCashTendered = tendered;
      finalChangeDue = roundMoney(Math.max(0, tendered - remainingDue));
    } else if (paymentChoice === 'mixto') {
      const activeLegs = parsedMixLegs.filter((leg) => leg.amount >= 0.01);
      if (activeLegs.length < 2) {
        setCheckoutErr('En pago dividido captura al menos 2 métodos con monto mayor a $0.00.');
        if (directExactCharge) openCheckoutModal(true);
        return;
      }
      const missingOtherDetail = activeLegs.find(
        (leg) => leg.method === 'otro' && !leg.detail.trim(),
      );
      if (missingOtherDetail) {
        setCheckoutErr('Especifica el detalle para el método "Otros".');
        if (directExactCharge) openCheckoutModal(true);
        return;
      }
      if (Math.abs(mixUnassigned) >= 0.01) {
        setCheckoutErr(
          mixUnassigned > 0
            ? `Faltan ${formatCurrency(mixUnassigned)} por asignar entre los métodos de pago.`
            : `Los montos exceden el total por ${formatCurrency(Math.abs(mixUnassigned))}.`,
        );
        if (directExactCharge) openCheckoutModal(true);
        return;
      }
      if (mixCashPortion > 0) {
        const tendered =
          directExactCharge || mixCashTendered <= 0 ? mixCashPortion : mixCashTendered;
        if (tendered + 0.005 < mixCashPortion) {
          setCheckoutErr(
            `El efectivo recibido es menor a la parte en efectivo (${formatCurrency(mixCashPortion)}).`,
          );
          return;
        }
        finalCashTendered = tendered;
        finalChangeDue = roundMoney(Math.max(0, tendered - mixCashPortion));
      } else {
        finalCashTendered = 0;
        finalChangeDue = 0;
      }
      payments = activeLegs.map((leg) => ({
        method: leg.method,
        amount: leg.amount,
        ...(leg.method === 'otro' && leg.detail.trim() ? { detail: leg.detail.trim() } : {}),
      }));
    } else {
      payments = [{ method: paymentChoice, amount: remainingDue }];
    }

    const baseFolio = nextOrderFolio(orders).replace(/^CMD-/, 'POS-');
    const time = getCurrentHHMM();
    const customer = branchCustomers.find((c) => c.id === selectedCustomerId) ?? null;
    const resolvedAccountName =
      accountName.trim() ||
      (editingAccount ? editingAccount.name : customer ? customer.name : `Mostrador ${baseFolio}`);

    const itemSnapshots = buildItemSnapshotsFromLines(cart);
    const itemsText = itemSnapshots
      .map((it) => {
        const modTxt =
          it.modifiers && it.modifiers.length > 0
            ? ` (${it.modifiers.map((m) => m.optionName).join(', ')})`
            : '';
        return `${it.qty}x ${it.name}${modTxt}`;
      })
      .join(', ');
    const description =
      resolvedAccountName && !resolvedAccountName.startsWith('Mostrador ')
        ? `[${resolvedAccountName}] ${itemsText}`
        : itemsText;

    const parsedTip = Math.max(0, roundMoney(parseFloat(tipInput) || 0));
    const chosenSeller = activeEmployeesList.find((e) => e.id === sellerEmployeeId) ?? null;

    submittingSaleRef.current = true;
    setSubmittingSale(true);
    setTerminalStatusMsg(null);
    try {
      // If card payment uses a linked bank terminal (Mercado Pago Point or Clip), dispatch exact amount first
      const cardPaymentEntry = payments.find((p) => p.method === 'tarjeta');
      if (cardPaymentEntry && selectedTerminal !== 'none') {
        const termResult = await dispatchTerminalPayment(
          {
            provider: selectedTerminal,
            amount: cardPaymentEntry.amount,
            folio: baseFolio,
            description,
          },
          preferences.terminalConfig,
          (stage, statusText) => {
            setTerminalStage(stage);
            setTerminalStatusMsg(statusText);
          },
        );
        if (!termResult.approved) {
          setCheckoutErr(termResult.message || 'Pago rechazado por la terminal bancaria.');
          return;
        }
        cardPaymentEntry.detail = termResult.detailLabel;
      }

      const receipt = buildReceiptForCart({
        folio: baseFolio,
        payments,
        cashTendered: finalCashTendered,
        changeDue: finalChangeDue,
        reopened: Boolean(editingAccount && editingAccount.reopenedCount > 0),
      });

      const createdOrderIds = await onCompletePosSale({
        baseFolio,
        shift: activeShift,
        time,
        description,
        payments,
        metadata: receipt.metadata,
        accountName: resolvedAccountName,
        reopenedCount: editingAccount?.reopenedCount ?? 0,
        soldItemsForStock:
          !editingAccount || editingAccount.reopenedCount === 0
            ? cart.map((l) => ({ productId: l.productId, qty: l.qty }))
            : [],
        customer,
        ...(parsedTip > 0 ? { tipAmount: parsedTip } : {}),
        ...(chosenSeller
          ? { sellerEmployeeId: chosenSeller.id, sellerEmployeeName: chosenSeller.name }
          : {}),
        ...(redeemedStoreCredit > 0 ? { redeemedStoreCredit } : {}),
        ...(redeemedPoints > 0 ? { redeemedPoints } : {}),
      });

      const prevPayments = editingAccount ? parsePosAccountPayments(editingAccount.paymentsJson) : [];
      const newPaymentEntries: PosAccountPaymentEntry[] = payments.map((p, idx) => ({
        id: generateSafeId('pay'),
        time,
        method: p.method,
        amount: p.amount,
        detail: p.detail,
        orderId: createdOrderIds[idx] ?? createdOrderIds[0],
      }));
      const allPayments = [...prevPayments, ...newPaymentEntries];
      const allLinkedOrderIds = [
        ...(editingAccount?.linkedOrderIds ?? []),
        ...createdOrderIds,
      ];

      const totalPaidFromPayments = roundMoney(
        allPayments.reduce((sum, entry) => sum + entry.amount, 0),
      );

      if (editingAccount) {
        await onUpdatePosAccount(editingAccount.id, {
          name: resolvedAccountName,
          customerId: customer?.id ?? '',
          customerName: customer?.name ?? '',
          status: 'cerrada',
          items: itemSnapshots,
          discountType,
          discountValue: discountVal,
          paidAmount: Math.max(total, totalPaidFromPayments),
          payments: allPayments,
          linkedOrderIds: allLinkedOrderIds,
          notes: accountNotes,
          closedAt: time,
        });
      } else {
        await onCreatePosAccount({
          branchId: activeBranch.id,
          cutId: cut.id,
          name: resolvedAccountName,
          customerId: customer?.id ?? '',
          customerName: customer?.name ?? '',
          status: 'cerrada',
          items: itemSnapshots,
          discountType,
          discountValue: discountVal,
          paidAmount: total,
          payments: allPayments,
          linkedOrderIds: allLinkedOrderIds,
          reopenedCount: 0,
          notes: accountNotes,
          openedAt: time,
          closedAt: time,
        });
      }

      if (activeTable && onUpdateTableStatus) {
        await onUpdateTableStatus(activeTable.id, 'libre', {
          accountId: '',
          waiterName: '',
          openedAt: '',
          activeCourse: '',
        });
      }

      if (preferences.soundEnabled) {
        playActionChime('entrada');
      }

      setLastReceipt(receipt);
      setLastSalePhone(customer?.phone ?? '');
      resetCurrentWorkspace();
      setMixLegs(buildDefaultMixLegs(0));
      setMixCashTenderedStr('');
      setShowCheckout(false);

      if (printAfter) {
        onPrintCustomerReceipt(receipt);
      }
    } catch (err) {
      setCheckoutErr(err instanceof Error ? err.message : 'No se pudo registrar el cobro.');
    } finally {
      submittingSaleRef.current = false;
      setSubmittingSale(false);
    }
  }

  // Split Bill selected subtotal calculation (supports Items, Seat/Guest, and Amount/Equal Parts)
  const availableSeats = useMemo(() => {
    const set = new Set<number>();
    cart.forEach((l) => set.add(l.seatNumber || 1));
    return Array.from(set).sort((a, b) => a - b);
  }, [cart]);

  const splitSelectedLines = useMemo(() => {
    if (splitMode === 'seat') {
      return cart.filter((line) => (line.seatNumber || 1) === splitSelectedSeat);
    }
    return cart
      .map((line) => ({
        ...line,
        qty: Math.min(line.qty, Math.max(0, splitItemQtys[line.lineId] ?? 0)),
      }))
      .filter((line) => line.qty > 0);
  }, [cart, splitMode, splitSelectedSeat, splitItemQtys]);

  const splitSelectedItemsAmount = useMemo(() => {
    const rawSub = roundMoney(
      splitSelectedLines.reduce((sum, l) => sum + l.unitFinalPrice * l.qty, 0),
    );
    if (subtotal <= 0 || rawSub <= 0) return 0;
    const ratio = Math.min(1, rawSub / subtotal);
    return roundMoney(Math.min(remainingDue, roundMoney(total * ratio)));
  }, [splitSelectedLines, subtotal, total, remainingDue]);

  const splitChargeAmount =
    splitMode === 'items' || splitMode === 'seat'
      ? splitSelectedItemsAmount
      : roundMoney(Math.min(remainingDue, Math.max(0, parseFloat(splitCustomAmountStr) || 0)));

  async function handleConfirmSplitCharge(printPart: boolean) {
    if (!cut || isClosed || cart.length === 0 || splitBusyRef.current) return;
    setSplitErr(null);

    if (splitChargeAmount < 0.01) {
      setSplitErr(
        splitMode === 'seat'
          ? 'El comensal seleccionado no tiene productos pendientes.'
          : splitMode === 'items'
            ? 'Selecciona al menos 1 producto para cobrar esta parte.'
            : 'Ingresa un monto válido mayor a $0.00.',
      );
      return;
    }

    const time = getCurrentHHMM();
    const baseFolio = nextOrderFolio(orders).replace(/^CMD-/, 'POS-');
    const customer = branchCustomers.find((c) => c.id === selectedCustomerId) ?? null;
    const resolvedName =
      accountName.trim() ||
      (editingAccount ? editingAccount.name : `${sector.orderSingular} Dividida #${openAccounts.length + 1}`);

    const isItemSplit = splitMode === 'items' || splitMode === 'seat';
    const partLines = isItemSplit ? splitSelectedLines : cart;
    const partNote =
      splitMode === 'seat'
        ? `División por comensal (Asiento ${splitSelectedSeat}: ${partLines
            .map((l) => `${l.qty}x ${l.name}`)
            .join(', ')})`
        : isItemSplit
          ? `División por productos (${partLines.map((l) => `${l.qty}x ${l.name}`).join(', ')})`
          : `División por monto (${formatCurrency(splitChargeAmount)} de ${formatCurrency(total)})`;

    const receipt = buildReceiptForCart({
      folio: baseFolio,
      payments: [{ method: splitPaymentMethod, amount: splitChargeAmount }],
      cashTendered: splitPaymentMethod === 'efectivo' ? splitChargeAmount : 0,
      changeDue: 0,
      linesOverride: partLines,
      subtotalOverride: isItemSplit
        ? roundMoney(partLines.reduce((s, l) => s + l.unitFinalPrice * l.qty, 0))
        : splitChargeAmount,
      discountOverride: 0,
      taxOverride: 0,
      totalOverride: splitChargeAmount,
    });

    const willSettleAmountSplit =
      !isItemSplit && roundMoney(alreadyPaidAmount + splitChargeAmount) + 0.01 >= total;

    splitBusyRef.current = true;
    setSplitBusy(true);
    try {
      const createdOrderIds = await onCompletePosSale({
        baseFolio,
        shift: activeShift,
        time,
        description: `[${resolvedName}] ${partNote}`,
        payments: [{ method: splitPaymentMethod, amount: splitChargeAmount }],
        metadata: receipt.metadata,
        accountName: resolvedName,
        soldItemsForStock: isItemSplit
          ? partLines.map((l) => ({ productId: l.productId, qty: l.qty }))
          : willSettleAmountSplit && (!editingAccount || editingAccount.reopenedCount === 0)
            ? cart.map((l) => ({ productId: l.productId, qty: l.qty }))
            : [],
        customer,
      });

      const prevPayments = editingAccount ? parsePosAccountPayments(editingAccount.paymentsJson) : [];
      const newEntry: PosAccountPaymentEntry = {
        id: generateSafeId('pay'),
        time,
        method: splitPaymentMethod,
        amount: splitChargeAmount,
        note: partNote,
        orderId: createdOrderIds[0],
      };
      const nextPayments = [...prevPayments, newEntry];
      const nextLinkedOrders = [...(editingAccount?.linkedOrderIds ?? []), ...createdOrderIds];
      const totalPaidAcrossPayments = roundMoney(
        nextPayments.reduce((sum, entry) => sum + entry.amount, 0),
      );

      if (isItemSplit) {
        // Remove paid quantities from active cart; if nothing remains, close account
        const paidRawSub = roundMoney(
          partLines.reduce((sum, l) => sum + l.unitFinalPrice * l.qty, 0),
        );
        const paidRatio = subtotal > 0 ? Math.min(1, paidRawSub / subtotal) : 1;
        const remainingDiscountVal =
          discountType === 'amount'
            ? roundMoney(Math.max(0, discountVal * (1 - paidRatio)))
            : discountVal;

        const remainingCart = cart
          .map((line) => {
            const paidQ =
              splitMode === 'seat'
                ? (line.seatNumber || 1) === splitSelectedSeat
                  ? line.qty
                  : 0
                : (splitItemQtys[line.lineId] ?? 0);
            return { ...line, qty: line.qty - paidQ };
          })
          .filter((line) => line.qty > 0);

        const allItemsSnapshots = buildItemSnapshotsFromLines(
          remainingCart.length > 0 ? remainingCart : cart,
        );
        const fullySettled = remainingCart.length === 0;

        if (editingAccount) {
          await onUpdatePosAccount(editingAccount.id, {
            name: resolvedName,
            customerId: customer?.id ?? '',
            customerName: customer?.name ?? '',
            items: allItemsSnapshots,
            discountType: fullySettled ? discountType : remainingDiscountVal > 0 ? discountType : 'none',
            discountValue: fullySettled ? discountVal : remainingDiscountVal,
            status: fullySettled ? 'cerrada' : 'abierta',
            paidAmount: fullySettled
              ? totalPaidAcrossPayments
              : roundMoney(Math.max(0, alreadyPaidAmount * (1 - paidRatio))),
            payments: nextPayments,
            linkedOrderIds: nextLinkedOrders,
            closedAt: fullySettled ? time : '',
          });
        } else {
          const newId = await onCreatePosAccount({
            branchId: activeBranch.id,
            cutId: cut.id,
            name: resolvedName,
            customerId: customer?.id ?? '',
            customerName: customer?.name ?? '',
            items: allItemsSnapshots,
            discountType: fullySettled ? discountType : remainingDiscountVal > 0 ? discountType : 'none',
            discountValue: fullySettled ? discountVal : remainingDiscountVal,
            status: fullySettled ? 'cerrada' : 'abierta',
            paidAmount: fullySettled
              ? totalPaidAcrossPayments
              : roundMoney(Math.max(0, alreadyPaidAmount * (1 - paidRatio))),
            payments: nextPayments,
            linkedOrderIds: nextLinkedOrders,
            openedAt: time,
            closedAt: fullySettled ? time : '',
          });
          if (!fullySettled) {
            setEditingAccountId(newId);
            setAccountName(resolvedName);
          }
        }

        if (fullySettled) {
          if (activeTable && onUpdateTableStatus) {
            await onUpdateTableStatus(activeTable.id, 'libre', {
              accountId: '',
              waiterName: '',
              openedAt: '',
              activeCourse: '',
            });
          }
          resetCurrentWorkspace();
          setAccountFeedback(`Cuenta "${resolvedName}" liquidada y cerrada por completo.`);
        } else {
          setCart(remainingCart);
          if (discountType === 'amount') {
            setDiscountInput(remainingDiscountVal > 0 ? String(remainingDiscountVal) : '');
            if (remainingDiscountVal <= 0) setDiscountType('none');
          }
          setAccountFeedback(
            `Cobro parcial de ${formatCurrency(splitChargeAmount)} registrado. Quedan ${remainingCart.reduce((s, l) => s + l.qty, 0)} artículo(s) pendientes.`,
          );
        }
      } else {
        // Split by amount: track cumulative paidAmount on the account
        const nextPaid = roundMoney(alreadyPaidAmount + splitChargeAmount);
        const fullySettled = nextPaid + 0.01 >= total;
        const itemSnapshots = buildItemSnapshotsFromLines(cart);

        if (editingAccount) {
          await onUpdatePosAccount(editingAccount.id, {
            name: resolvedName,
            customerId: customer?.id ?? '',
            customerName: customer?.name ?? '',
            items: itemSnapshots,
            discountType,
            discountValue: discountVal,
            status: fullySettled ? 'cerrada' : 'abierta',
            paidAmount: nextPaid,
            payments: nextPayments,
            linkedOrderIds: nextLinkedOrders,
            closedAt: fullySettled ? time : '',
          });
        } else {
          const newId = await onCreatePosAccount({
            branchId: activeBranch.id,
            cutId: cut.id,
            name: resolvedName,
            customerId: customer?.id ?? '',
            customerName: customer?.name ?? '',
            items: itemSnapshots,
            discountType,
            discountValue: discountVal,
            status: fullySettled ? 'cerrada' : 'abierta',
            paidAmount: nextPaid,
            payments: nextPayments,
            linkedOrderIds: nextLinkedOrders,
            openedAt: time,
            closedAt: fullySettled ? time : '',
          });
          if (!fullySettled) {
            setEditingAccountId(newId);
            setAccountName(resolvedName);
          }
        }

        if (fullySettled) {
          if (activeTable && onUpdateTableStatus) {
            await onUpdateTableStatus(activeTable.id, 'libre', {
              accountId: '',
              waiterName: '',
              openedAt: '',
              activeCourse: '',
            });
          }
          resetCurrentWorkspace();
          setAccountFeedback(`Cuenta "${resolvedName}" liquidada y cerrada por completo.`);
        } else {
          setAccountFeedback(
            `Abono de ${formatCurrency(splitChargeAmount)} registrado. Saldo restante: ${formatCurrency(roundMoney(total - nextPaid))}.`,
          );
        }
      }

      if (preferences.soundEnabled) playActionChime('entrada');
      setLastReceipt(receipt);
      setShowSplitModal(false);
      if (printPart) onPrintCustomerReceipt(receipt);
    } catch (err) {
      setSplitErr(err instanceof Error ? err.message : 'No se pudo cobrar la división.');
    } finally {
      splitBusyRef.current = false;
      setSplitBusy(false);
    }
  }

  async function handleReopenClosedAccount(account: PosAccount) {
    if (!canSell) return;
    let approval: PinAuthApproval | undefined;
    if (onRequestPinAuth) {
      const res = await onRequestPinAuth(
        `Reabrir cuenta cerrada "${account.name}"`,
        'encargado',
        {
          sensitiveKey: 'reabrir_cuenta',
          affectedAmount: account.paidAmount || 0,
          referenceFolio: account.name,
        },
      );
      if (!res) return;
      approval = res;
    }
    setReopeningAccountId(account.id);
    try {
      await onReopenPosAccount(account, approval);
      loadAccountIntoEditor({
        ...account,
        status: 'abierta',
        paidAmount: 0,
        paymentsJson: '[]',
        linkedOrderIds: [],
        reopenedCount: (account.reopenedCount || 0) + 1,
      });
      setAccountFeedback(
        `Cuenta "${account.name}" reabierta para edición. Al volver a cobrar se actualizará automáticamente en Caja y Corte.`,
      );
      if (preferences.soundEnabled) playActionChime('cuenta');
    } finally {
      setReopeningAccountId(null);
    }
  }

  function handleBarcodeDetected(rawCode: string) {
    const clean = rawCode.trim().toLowerCase();
    if (!clean) return;
    const match = activeProducts.find(
      (p) =>
        (p.barcode && p.barcode.toLowerCase() === clean) ||
        (p.sku && p.sku.toLowerCase() === clean),
    );
    if (match) {
      handleProductTap(match);
      if (preferences.soundEnabled) playActionChime('entrada');
      setAccountFeedback(`Agregado por escáner: ${match.name}`);
      setSearch('');
    } else {
      setSearch(rawCode.trim());
      setAccountFeedback(`Código "${rawCode.trim()}" no coincide exactamente; se muestra en el buscador.`);
    }
  }

  async function handleSelectDiscountType(nextType: 'none' | 'percent' | 'amount') {
    if (nextType !== 'none' && discountType === 'none' && onRequestPinAuth) {
      const approval = await onRequestPinAuth(
        'Aplicar descuento manual en POS',
        'encargado',
        {
          sensitiveKey: 'descuento_manual',
          affectedAmount: subtotal,
          referenceFolio: editingAccount?.name || accountName || undefined,
        },
      );
      if (!approval) return;
      onLogAudit?.(
        'descuento_pos',
        `Autorización de descuento manual (${nextType === 'percent' ? '%' : '$'}) en ${editingAccount?.name || accountName || 'POS'}`,
        {
          amount: subtotal,
          authorizedBy: approval.name,
          authorizerRole: approval.role,
          reason: approval.reason,
          referenceFolio: editingAccount?.name || accountName || undefined,
        },
      );
    }
    setDiscountType(nextType);
    if (nextType === 'none') setDiscountInput('');
  }

  const filteredClosedAccounts = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return closedAccounts;
    return closedAccounts.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.customerName.toLowerCase().includes(q) ||
        a.itemsJson.toLowerCase().includes(q),
    );
  }, [closedAccounts, historySearch]);

  return (
    <div className="space-y-3 min-w-0">
      {/* Top Toolbar (NO shift selector — POS auto-uses activeShift) */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2">
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setViewMode('pos')}
            className={`inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2.5 sm:py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              viewMode === 'pos'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
            POS
          </button>

          <button
            type="button"
            onClick={() => setViewMode('abiertas')}
            className={`inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2.5 sm:py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer min-w-0 ${
              viewMode === 'abiertas'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{sector.openAccountsLabel}</span>
            <span className="font-mono-num text-[11px] px-1.5 py-0.5 rounded bg-black/20 shrink-0">
              {openAccounts.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('historial')}
            className={`inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2.5 sm:py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              viewMode === 'historial'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <History className="w-3.5 h-3.5 shrink-0" />
            <span>Historial ({closedAccounts.length + legacyPosOrders.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('catalogo')}
            className={`inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2.5 sm:py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              viewMode === 'catalogo'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Package className="w-3.5 h-3.5 shrink-0" />
            <span>Catálogo</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onGoToFloorPlan && (
            <button
              type="button"
              onClick={onGoToFloorPlan}
              className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer"
            >
              <LayoutGrid className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
              <span>Mapa Mesas</span>
            </button>
          )}
          {onOpenCashDrawer && (
            <button
              type="button"
              disabled={drawerBusy}
              onClick={async () => {
                setDrawerBusy(true);
                try {
                  await onOpenCashDrawer();
                } finally {
                  setDrawerBusy(false);
                }
              }}
              title="Enviar pulso RJ11 para abrir el cajón de dinero"
              className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <KeyRound className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              {drawerBusy ? 'Abriendo...' : 'Abrir Cajón'}
            </button>
          )}
          {cut && (
            <div className="text-[11px] font-mono-num text-[var(--text-muted)]">
              Jornada {cut.date} · Cobrando en Turno {activeShift}
            </div>
          )}
        </div>
      </div>

      {/* Active Salon Table Operation Ribbon (when working on a Floor Plan table) */}
      {viewMode === 'pos' && activeTable && (
        <div className="p-3 rounded-xl bg-[var(--accent-primary-soft)] border border-[var(--accent-primary-border)] flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <LayoutGrid className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
            <span className="font-display font-bold text-[var(--text-primary)]">
              {activeTable.name}
            </span>
            <span className="text-[var(--text-muted)]">
              {activeTable.zone} · {activeTable.waiterName || 'Mesero asignado'}
            </span>
            <div className="inline-flex items-center gap-1 ml-1">
              <span className="text-[11px] text-[var(--text-muted)]">Comensal actual:</span>
              <select
                value={activeSeatNumber}
                onChange={(e) => setActiveSeatNumber(Number(e.target.value) || 1)}
                className="bizu-input px-2 py-1 text-xs font-mono-num font-bold rounded-lg"
                aria-label="Comensal o asiento actual"
              >
                {Array.from({ length: Math.max(6, activeTable.capacity) }, (_, i) => i + 1).map(
                  (seat) => (
                    <option key={seat} value={seat}>
                      Asiento {seat}
                    </option>
                  ),
                )}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {onMergeTables && (
              <button
                type="button"
                onClick={() => setSalonOpMode('merge')}
                className="bizu-btn-secondary px-2.5 py-1.5 text-[11px] font-bold rounded-lg inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <GitMerge className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                <span>Juntar mesas</span>
              </button>
            )}
            {onTransferTableOrItems && editingAccount && (
              <button
                type="button"
                onClick={() => setSalonOpMode('transfer')}
                className="bizu-btn-secondary px-2.5 py-1.5 text-[11px] font-bold rounded-lg inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <ArrowRightLeft className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
                <span>Cambiar / Transferir</span>
              </button>
            )}
            {onUpdateTableStatus && (
              <button
                type="button"
                onClick={async () => {
                  const nextStatus: FloorTableStatus =
                    activeTable.status === 'cuenta_pedida' ? 'ocupada' : 'cuenta_pedida';
                  await onUpdateTableStatus(activeTable.id, nextStatus);
                  setAccountFeedback(
                    nextStatus === 'cuenta_pedida'
                      ? `${activeTable.name} marcada como Cuenta pedida en el plano.`
                      : `${activeTable.name} regresó a estado Ocupada.`,
                  );
                }}
                className="bizu-btn-secondary px-2.5 py-1.5 text-[11px] font-bold rounded-lg cursor-pointer whitespace-nowrap"
              >
                {activeTable.status === 'cuenta_pedida' ? 'Quitar cuenta pedida' : 'Pedir cuenta'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Gate notice if no open daily cut */}
      {viewMode !== 'catalogo' && !cut && (
        <div className="p-4 rounded-xl bg-[var(--status-warn-bg)] border border-[var(--status-warn-border)] flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-[var(--status-warn)]">
            <strong className="font-bold">Sin jornada abierta hoy.</strong> Abre la jornada en Entradas y Salidas para cobrar y administrar cuentas abiertas.
          </div>
          <button
            type="button"
            onClick={onGoToOpenCut}
            className="bizu-btn-primary px-4 py-2 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer"
          >
            Abrir Jornada Ahora
          </button>
        </div>
      )}

      {viewMode !== 'catalogo' && cut && isClosed && (
        <div className="p-4 rounded-xl bg-[var(--status-warn-bg)] border border-[var(--status-warn-border)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-[var(--status-warn)]">
            <Lock className="w-4 h-4 shrink-0" />
            <span>
              La jornada del <strong>{cut.date}</strong> está cerrada. Reábrela para operar cuentas y cobros.
            </span>
          </div>
          {onReopenCut && (
            <button
              type="button"
              disabled={reopening}
              onClick={async () => {
                setReopening(true);
                try {
                  await onReopenCut();
                } finally {
                  setReopening(false);
                }
              }}
              className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <Unlock className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              {reopening ? 'Reabriendo...' : 'Reabrir jornada'}
            </button>
          )}
        </div>
      )}

      {/* MODE: CATÁLOGO */}
      {viewMode === 'catalogo' ? (
        <ProductCatalogView
          activeBranch={activeBranch}
          products={products}
          modifierGroups={modifierGroups}
          businessSector={preferences.businessSector}
          onCreateProduct={onCreateProduct}
          onUpdateProduct={onUpdateProduct}
          onDeleteProduct={onDeleteProduct}
          onImportProductsBatch={onImportProductsBatch}
          onCreateModifierGroup={onCreateModifierGroup}
          onUpdateModifierGroup={onUpdateModifierGroup}
          onDeleteModifierGroup={onDeleteModifierGroup}
          onSeedCafeModifiers={onSeedCafeModifiers}
        />
      ) : viewMode === 'abiertas' ? (
        /* MODE: LISTA DE COMANDAS / CUENTAS ABIERTAS */
        <section className="bizu-card rounded-2xl p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
            <div>
              <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                {sector.openAccountsLabel} ({openAccounts.length})
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Retoma cualquier cuenta abierta en 1 clic para agregar productos, imprimir precuenta, dividir o cobrar.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                resetCurrentWorkspace();
                setViewMode('pos');
              }}
              className="bizu-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Nueva Cuenta
            </button>
          </div>

          {openAccounts.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <ClipboardList className="w-9 h-9 text-[var(--text-muted)] mx-auto opacity-45" />
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                No hay cuentas abiertas en este momento
              </p>
              <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">
                En Caja POS agrega productos, ponle nombre o referencia ({sector.accountPlaceholder}) y toca "Guardar Abierta".
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {openAccounts.map((acc) => {
                const items = parsePosAccountItems(acc.itemsJson);
                const sub = roundMoney(items.reduce((s, i) => s + i.lineTotal, 0));
                const calc = calcTaxAndTotal(sub, acc.discountType, acc.discountValue, preferences);
                const pending = roundMoney(Math.max(0, calc.total - (acc.paidAmount || 0)));
                const qtySum = items.reduce((s, i) => s + i.qty, 0);

                return (
                  <div
                    key={acc.id}
                    className="p-4 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] hover:border-[var(--accent-secondary)] transition-colors flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="font-display text-sm font-bold text-[var(--text-primary)] truncate">
                            {acc.name}
                          </h3>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--text-muted)] mt-0.5">
                            <span className="inline-flex items-center gap-1 font-mono-num">
                              <Clock className="w-3 h-3" />
                              {acc.openedAt || '--:--'}
                            </span>
                            <span>· {qtySum} art.</span>
                            {acc.customerName && (
                              <span className="truncate">· {acc.customerName}</span>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-mono-num text-base font-bold text-[var(--accent-primary)]">
                            {formatCurrency(pending)}
                          </div>
                          {acc.paidAmount > 0 && (
                            <div className="font-mono-num text-[10px] text-[var(--status-ok)]">
                              Pagado {formatCurrency(acc.paidAmount)}
                            </div>
                          )}
                        </div>
                      </div>

                      <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2">
                        {items.map((i) => `${i.qty}x ${i.name}`).join(', ')}
                      </p>

                      {acc.reopenedCount > 0 && (
                        <p className="text-[10px] font-semibold text-[var(--status-warn)]">
                          Reabierta {acc.reopenedCount} vez{acc.reopenedCount > 1 ? 'es' : ''} para edición
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-[var(--border-subtle)]">
                      <button
                        type="button"
                        onClick={() => loadAccountIntoEditor(acc)}
                        className="bizu-btn-primary py-2 px-2 text-[11px] font-bold rounded-lg cursor-pointer"
                      >
                        Retomar
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePrintPrecheck(acc)}
                        className="bizu-btn-secondary py-2 px-2 text-[11px] font-semibold rounded-lg inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Printer className="w-3 h-3" />
                        Precuenta
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeletePosAccount(acc.id)}
                        disabled={!canSell || acc.paidAmount > 0}
                        title={
                          acc.paidAmount > 0
                            ? 'Tiene cobros parciales registrados; retómala para liquidarla.'
                            : 'Cancelar cuenta abierta'
                        }
                        className="py-2 px-2 text-[11px] font-semibold rounded-lg border border-[var(--border-subtle)] text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] disabled:opacity-35 cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : viewMode === 'historial' ? (
        /* MODE: HISTORIAL DE CUENTAS CERRADAS CON REAPERTURA Y EDICIÓN */
        <section className="bizu-card rounded-2xl p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
            <div>
              <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                Historial de Cuentas Cerradas
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Reimprime tickets o reabre cualquier cuenta cerrada si hubo una equivocación; al volver a cobrar se actualiza en Caja y Corte automáticamente.
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Buscar cuenta, cliente o producto..."
                className="bizu-input w-full pl-8 pr-3 py-2 text-xs rounded-lg"
              />
            </div>
          </div>

          {filteredClosedAccounts.length === 0 && legacyPosOrders.length === 0 ? (
            <div className="py-12 text-center text-xs text-[var(--text-muted)]">
              Aún no hay cuentas cerradas en esta jornada.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {filteredClosedAccounts.map((acc) => {
                const items = parsePosAccountItems(acc.itemsJson);
                const pays = parsePosAccountPayments(acc.paymentsJson);
                const sub = roundMoney(items.reduce((s, i) => s + i.lineTotal, 0));
                const calc = calcTaxAndTotal(sub, acc.discountType, acc.discountValue, preferences);
                const receipt: CustomerReceiptData = {
                  branchName: cut?.branchName || activeBranch.name,
                  branchAddress: activeBranch.address,
                  folio: acc.name.slice(0, 14).toUpperCase().replace(/[^A-Z0-9-]/g, '') || 'POS',
                  date: cut?.date || '',
                  time: acc.closedAt || acc.openedAt || '--:--',
                  shift: activeShift,
                  cashierName: cut ? (activeShift === '1' ? cut.shift1Manager : cut.shift2Manager) : '',
                  metadata: {
                    items,
                    subtotal: sub,
                    discountType: acc.discountType,
                    discountValue: acc.discountValue,
                    discountAmount: calc.discountAmount,
                    ...(preferences.taxEnabled && calc.taxAmount > 0
                      ? {
                          taxAmount: calc.taxAmount,
                          taxRate: preferences.taxRatePercent,
                          taxIncluded: preferences.taxIncludedInPrice,
                        }
                      : {}),
                    total: calc.total,
                    paymentBreakdown: pays.map((p) => ({
                      method: p.method,
                      amount: p.amount,
                      detail: p.detail,
                    })),
                    cashTendered: 0,
                    changeDue: 0,
                    accountName: acc.name,
                    customerName: acc.customerName || undefined,
                    reopened: acc.reopenedCount > 0,
                  },
                };

                return (
                  <div
                    key={acc.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-display font-bold text-[var(--text-primary)]">
                          {acc.name}
                        </span>
                        <span className="font-mono-num text-[var(--text-muted)]">
                          {acc.closedAt || acc.openedAt}
                        </span>
                        {acc.customerName && (
                          <span className="text-[11px] text-[var(--accent-secondary)]">
                            · {acc.customerName}
                          </span>
                        )}
                        {acc.reopenedCount > 0 && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--status-warn-bg)] text-[var(--status-warn)]">
                            Editada ({acc.reopenedCount}x)
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[var(--text-secondary)] truncate max-w-xl">
                        {items.map((i) => `${i.qty}x ${i.name}`).join(', ')}
                      </p>
                      <p className="text-[10px] text-[var(--text-muted)]">
                        Pago:{' '}
                        {pays
                          .map((p) => `${PAYMENT_METHOD_LABELS[p.method]} ${formatCurrency(p.amount)}`)
                          .join(' + ') || 'Registrado'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <span className="font-mono-num text-sm font-bold text-[var(--accent-primary)] mr-1">
                        {formatCurrency(acc.paidAmount || calc.total)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onPrintCustomerReceipt(receipt)}
                        className="bizu-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                        Ticket
                      </button>
                      <button
                        type="button"
                        disabled={!canSell || reopeningAccountId === acc.id}
                        onClick={() => void handleReopenClosedAccount(acc)}
                        className="bizu-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg text-[var(--status-warn)] cursor-pointer disabled:opacity-45"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        {reopeningAccountId === acc.id ? 'Reabriendo...' : 'Reabrir y Editar'}
                      </button>
                    </div>
                  </div>
                );
              })}

              {legacyPosOrders.map((ord) => {
                const meta = parsePosOrderMetadata(ord.posItemsJson);
                if (!meta) return null;
                const rec: CustomerReceiptData = {
                  branchName: cut?.branchName || activeBranch.name,
                  branchAddress: activeBranch.address,
                  folio: ord.folio,
                  date: cut?.date || '',
                  time: ord.time,
                  shift: ord.shift,
                  cashierName: cut ? (ord.shift === '1' ? cut.shift1Manager : cut.shift2Manager) : '',
                  metadata: meta,
                };
                return (
                  <div
                    key={ord.id}
                    className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[var(--text-primary)] flex items-center gap-2">
                        <span className="font-mono-num">{ord.folio}</span>
                        <span className="text-[var(--text-muted)] font-normal">{ord.time}</span>
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] truncate max-w-md">
                        {meta.items.map((i) => `${i.qty}x ${i.name}`).join(', ')}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono-num font-bold text-[var(--text-primary)]">
                        {formatCurrency(meta.total)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onPrintCustomerReceipt(rec)}
                        className="bizu-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                        Reimprimir
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        /* MODE: CAJA POS */
        <div className="space-y-4">
          {accountFeedback && (
            <div className="p-3.5 rounded-xl bg-[var(--status-ok-bg)] border border-[var(--status-ok-border)] flex items-center justify-between gap-3 text-xs text-[var(--status-ok)]">
              <span>{accountFeedback}</span>
              <button
                type="button"
                onClick={() => setAccountFeedback(null)}
                className="p-1 cursor-pointer"
                aria-label="Cerrar mensaje"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Post-sale confirmation banner */}
          {lastReceipt && (
            <div className="p-3.5 rounded-xl bg-[var(--status-ok-bg)] border border-[var(--status-ok-border)] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-[var(--status-ok)]">
                <Check className="w-4 h-4 shrink-0" />
                <span>
                  Cobro <strong>{lastReceipt.folio}</strong> por{' '}
                  <strong className="font-mono-num">{formatCurrency(lastReceipt.metadata.total)}</strong>
                  {lastReceipt.metadata.changeDue > 0 && (
                    <>
                      {' '}
                      · Cambio:{' '}
                      <strong className="font-mono-num">
                        {formatCurrency(lastReceipt.metadata.changeDue)}
                      </strong>
                    </>
                  )}
                  . Registrado automáticamente en Caja.
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={buildWhatsAppUrl(
                    lastSalePhone,
                    formatSaleTicketWhatsApp(
                      preferences.businessName || 'POS & Data',
                      activeBranch.name,
                      lastReceipt,
                    ),
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg whitespace-nowrap bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp
                </a>
                <button
                  type="button"
                  disabled={copyingLastReceiptImg}
                  onClick={async () => {
                    if (!lastReceipt) return;
                    setCopyingLastReceiptImg(true);
                    setCopiedLastReceiptImg(false);
                    try {
                      const cajaWidth =
                        preferences.printers?.find((p) => p.active && p.area === 'caja')?.width ??
                        '80mm';
                      const rendered = await renderCustomerSaleTicketPng({
                        receipt: lastReceipt,
                        width: cajaWidth,
                        config: preferences.ticketConfig,
                      });
                      const res = await copyThermalTicketImageToClipboard(
                        rendered.blob,
                        `Ticket_${lastReceipt.folio}.png`,
                      );
                      if (res.status === 'copied') {
                        setCopiedLastReceiptImg(true);
                        setAccountFeedback('Imagen del ticket copiada al portapapeles. Pégala con Ctrl+V.');
                      } else {
                        setAccountFeedback('Se descargó la imagen PNG del ticket para enviarla.');
                      }
                    } catch {
                      setAccountFeedback('No se pudo generar la imagen del ticket.');
                    } finally {
                      setCopyingLastReceiptImg(false);
                    }
                  }}
                  className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  {copiedLastReceiptImg ? (
                    <Check className="w-3.5 h-3.5 text-[var(--status-ok)]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  )}
                  {copyingLastReceiptImg ? 'Copiando...' : 'Copiar imagen'}
                </button>
                <button
                  type="button"
                  onClick={() => onPrintCustomerReceipt(lastReceipt)}
                  className="bizu-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Imprimir Ticket
                </button>
                <button
                  type="button"
                  onClick={() => setLastReceipt(null)}
                  className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  aria-label="Ocultar aviso"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Quick Open Accounts Ribbon when there are open tabs */}
          {openAccounts.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <span className="text-[11px] font-semibold text-[var(--text-muted)] whitespace-nowrap shrink-0">
                Abiertas:
              </span>
              {openAccounts.map((acc) => {
                const active = editingAccountId === acc.id;
                const items = parsePosAccountItems(acc.itemsJson);
                const sub = roundMoney(items.reduce((s, i) => s + i.lineTotal, 0));
                const calc = calcTaxAndTotal(sub, acc.discountType, acc.discountValue, preferences);
                const pending = roundMoney(Math.max(0, calc.total - (acc.paidAmount || 0)));
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => loadAccountIntoEditor(acc)}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] font-bold'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:border-[var(--accent-secondary)]'
                    }`}
                  >
                    <span>{acc.name}</span>
                    <span className="font-mono-num text-[11px] opacity-85">
                      {formatCurrency(pending)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Main 2-column POS Workspace — optimized 8/4 desktop split without dead space */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 lg:gap-4 items-start">
            {/* LEFT (8 cols): Fast Product Search, Barcode, Categories & Dense Touch/PC Grid */}
            <section className="lg:col-span-8 bizu-card rounded-2xl p-3 sm:p-4 space-y-3 min-w-0">
              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const q = search.trim().toLowerCase();
                        const exactBarcode = activeProducts.find(
                          (p) =>
                            (p.barcode && p.barcode.toLowerCase() === q) ||
                            (p.sku && p.sku.toLowerCase() === q),
                        );
                        const picked =
                          exactBarcode ?? (filteredProducts.length === 1 ? filteredProducts[0] : null);
                        if (picked) {
                          e.preventDefault();
                          handleProductTap(picked);
                          setSearch('');
                        }
                      }
                    }}
                    placeholder="Buscar producto, SKU o escanear código de barras (Enter)..."
                    className="bizu-input w-full pl-10 pr-10 py-2.5 text-sm rounded-xl"
                  />
                  {search ? (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                      aria-label="Limpiar búsqueda"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <Barcode className="w-4 h-4 text-[var(--text-muted)] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none opacity-60" />
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setShowScanner(true)}
                  title="Abrir escáner de código de barras con cámara o lector USB"
                  className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-bold rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ScanBarcode className="w-4 h-4 text-[var(--accent-secondary)]" />
                  <span className="hidden sm:inline">Escanear</span>
                </button>
              </div>

              {categories.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pb-1">
                  <button
                    type="button"
                    onClick={() => setSelectedCategory('all')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
                      selectedCategory === 'all'
                        ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Todos ({activeProducts.length})
                  </button>
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
                        selectedCategory === cat
                          ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              )}

              {activeProducts.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-3">
                  <Package className="w-8 h-8 text-[var(--accent-primary)] mx-auto opacity-80" />
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    Tu catálogo está vacío
                  </p>
                  <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">
                    Importa tu catálogo desde SoftRestaurant/Excel o agrega productos y servicios con precio, costo y stock.
                  </p>
                  <button
                    type="button"
                    onClick={() => setViewMode('catalogo')}
                    className="bizu-btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold rounded-xl cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Ir al Catálogo
                  </button>
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                  Sin coincidencias para "{search}".
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-2 lg:max-h-[calc(100vh-225px)] lg:overflow-y-auto lg:pr-1">
                  {filteredProducts.map((product) => {
                    const hasMods = getProductModifierGroups(product).length > 0;
                    const inCartQty = cart
                      .filter((l) => l.productId === product.id)
                      .reduce((sum, l) => sum + l.qty, 0);
                    const isLowStock =
                      Boolean(product.trackStock) &&
                      (product.stock ?? 0) <= (product.minStock ?? 0);

                    return (
                      <button
                        key={product.id}
                        type="button"
                        onClick={() => handleProductTap(product)}
                        className="group relative text-left p-2.5 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)] transition-colors min-h-[82px] flex flex-col justify-between gap-1.5 cursor-pointer active:scale-[0.98] min-w-0"
                      >
                        <div className="flex items-start justify-between gap-1.5 w-full">
                          <span
                            className="w-2.5 h-2.5 rounded-sm mt-0.5 shrink-0"
                            style={{ backgroundColor: product.color || PRODUCT_COLOR_SWATCHES[0] }}
                          />
                          <div className="flex items-center gap-1 text-[10px] text-[var(--text-muted)] shrink-0">
                            {hasMods && <SlidersHorizontal className="w-3 h-3" />}
                            {isLowStock && (
                              <span
                                title={`Stock bajo: ${product.stock ?? 0}`}
                                className="text-[var(--status-warn)] font-mono-num font-bold inline-flex items-center gap-0.5"
                              >
                                <AlertTriangle className="w-3 h-3" />
                                {product.stock ?? 0}
                              </span>
                            )}
                            {inCartQty > 0 && (
                              <span className="font-mono-num font-bold text-[var(--accent-primary)]">
                                {inCartQty}×
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[var(--text-primary)] leading-snug line-clamp-2 break-words">
                            {product.name}
                          </div>
                          <div className="text-[10px] text-[var(--text-muted)] truncate mt-0.5">
                            {product.sku ? `${product.sku} · ` : ''}
                            {product.category}
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono-num text-sm font-bold text-[var(--accent-primary)] inline-flex items-baseline gap-1">
                            <span>{formatCurrency(roundMoney(Number(product.price) || 0))}</span>
                            {preferences.taxEnabled && !preferences.taxIncludedInPrice && (
                              <span className="text-[9px] font-semibold text-[var(--text-muted)]">
                                +IVA
                              </span>
                            )}
                          </span>
                          {product.trackStock && !isLowStock && (
                            <span className="font-mono-num text-[10px] text-[var(--text-muted)]">
                              Stock {product.stock ?? 0}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* RIGHT (4 cols): Active Account / Comanda + Open Tab + Split + Checkout */}
            <section className="lg:col-span-4 bizu-card rounded-2xl p-3 sm:p-4 flex flex-col gap-2.5 lg:sticky lg:top-[84px] min-w-0">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
                <div className="min-w-0">
                  <h2 className="font-display text-base font-bold text-[var(--text-primary)] truncate">
                    {editingAccount ? `Editando: ${editingAccount.name}` : `${sector.orderSingular} Actual`}
                  </h2>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {totalItemsCount === 0
                      ? 'Toca productos para armar la cuenta'
                      : `${totalItemsCount} artículo${totalItemsCount === 1 ? '' : 's'}`}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {editingAccount && (
                    <button
                      type="button"
                      onClick={resetCurrentWorkspace}
                      className="text-xs font-semibold text-[var(--accent-secondary)] hover:underline cursor-pointer"
                    >
                      + Nueva
                    </button>
                  )}
                  {cart.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setCart([]);
                        setDiscountType('none');
                        setDiscountInput('');
                      }}
                      className="text-xs text-[var(--text-muted)] hover:text-[var(--status-danger)] cursor-pointer"
                    >
                      Vaciar
                    </button>
                  )}
                </div>
              </div>

              {/* Account Name / Reference + Customer Selector */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  maxLength={60}
                  value={accountName}
                  onChange={(e) => setAccountName(e.target.value)}
                  placeholder={sector.accountPlaceholder}
                  aria-label={sector.accountLabel}
                  className="bizu-input w-full px-3 py-2 text-xs rounded-lg"
                />
                <div className="relative">
                  <User className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => {
                      setSelectedCustomerId(e.target.value);
                      setUseStoreCredit(false);
                      setUseLoyaltyPoints(false);
                    }}
                    aria-label="Seleccionar cliente"
                    className="bizu-input w-full pl-8 pr-2.5 py-2 text-xs rounded-lg"
                  >
                    <option value="">Cliente mostrador (opcional)</option>
                    {branchCustomers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {c.reference ? ` (${c.reference})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Customer Loyalty Points & Store Credit Strip */}
              {selectedCustomer && (availableStoreCredit > 0 || availableLoyaltyPoints > 0) && (
                <div className="p-2.5 rounded-xl bg-[var(--accent-primary-soft)] border border-[var(--accent-primary)]/40 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2.5">
                    {availableStoreCredit > 0 && (
                      <span className="inline-flex items-center gap-1 font-semibold text-[var(--text-primary)]">
                        <Wallet className="w-3.5 h-3.5 text-[var(--status-ok)]" />
                        Saldo: <strong className="font-mono-num">{formatCurrency(availableStoreCredit)}</strong>
                      </span>
                    )}
                    {availableLoyaltyPoints > 0 && (
                      <span className="inline-flex items-center gap-1 font-semibold text-[var(--text-primary)]">
                        <Award className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                        <strong className="font-mono-num">{availableLoyaltyPoints}</strong> pts
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {availableStoreCredit > 0 && (
                      <button
                        type="button"
                        onClick={() => setUseStoreCredit((prev) => !prev)}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border cursor-pointer ${
                          useStoreCredit
                            ? 'bg-[var(--status-ok)] text-white border-[var(--status-ok)]'
                            : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-subtle)]'
                        }`}
                      >
                        {useStoreCredit ? (
                          <>
                            <Check className="w-3 h-3 shrink-0" />
                            <span>Saldo aplicado</span>
                          </>
                        ) : (
                          'Usar saldo'
                        )}
                      </button>
                    )}
                    {availableLoyaltyPoints > 0 && (
                      <button
                        type="button"
                        onClick={() => setUseLoyaltyPoints((prev) => !prev)}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border cursor-pointer ${
                          useLoyaltyPoints
                            ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-[var(--accent-primary)]'
                            : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-subtle)]'
                        }`}
                      >
                        {useLoyaltyPoints ? (
                          <>
                            <Check className="w-3 h-3 shrink-0" />
                            <span>Puntos canjeados</span>
                          </>
                        ) : (
                          'Canjear pts'
                        )}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Cart Lines */}
              {cart.length === 0 ? (
                <div className="py-8 text-center text-xs text-[var(--text-muted)]">
                  Tu cuenta está vacía. Selecciona productos o servicios del catálogo.
                </div>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)] max-h-[340px] lg:max-h-[calc(100vh-430px)] min-h-[120px] overflow-y-auto pr-1">
                  {cart.map((line) => (
                    <div key={line.lineId} className="py-2.5 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-[var(--text-primary)] break-words">
                            {line.name}
                          </div>
                          {line.modifiers.length > 0 && (
                            <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                              {line.modifiers
                                .map((m) =>
                                  m.priceDelta > 0
                                    ? `${m.optionName} (+${formatCurrency(m.priceDelta)})`
                                    : m.optionName,
                                )
                                .join(' · ')}
                            </div>
                          )}
                          {line.note && editingNoteLineId !== line.lineId && (
                            <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                              Nota: {line.note}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPriceLineId(line.lineId);
                            setEditingPriceInput(String(line.unitFinalPrice));
                          }}
                          title="Cambiar precio unitario (requiere autorización)"
                          className="inline-flex items-center gap-1 font-mono-num text-xs font-bold text-[var(--text-primary)] hover:text-[var(--accent-primary)] shrink-0 cursor-pointer"
                        >
                          <span>{formatCurrency(roundMoney(line.unitFinalPrice * line.qty))}</span>
                          <Pencil className="w-3 h-3 opacity-55" />
                        </button>
                      </div>

                      {editingPriceLineId === line.lineId && (
                        <div className="flex items-center gap-1.5 pt-1">
                          <span className="text-[11px] text-[var(--text-muted)]">Precio unit.:</span>
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            autoFocus
                            value={editingPriceInput}
                            onChange={(e) => setEditingPriceInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleConfirmPriceOverride(line);
                              if (e.key === 'Escape') setEditingPriceLineId(null);
                            }}
                            className="bizu-input w-24 px-2 py-1 text-xs font-mono-num rounded-lg"
                          />
                          <button
                            type="button"
                            onClick={() => void handleConfirmPriceOverride(line)}
                            className="bizu-btn-primary px-2.5 py-1 text-[11px] font-bold rounded-lg cursor-pointer"
                          >
                            Aplicar
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingPriceLineId(null)}
                            className="bizu-btn-secondary px-2 py-1 text-[11px] rounded-lg cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-1 bg-[var(--bg-subtle)] rounded-lg p-0.5 border border-[var(--border-subtle)]">
                          <button
                            type="button"
                            onClick={() => void updateQty(line.lineId, -1)}
                            className="w-7 h-7 flex items-center justify-center rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] cursor-pointer"
                            aria-label="Restar uno"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="font-mono-num text-xs font-bold w-6 text-center text-[var(--text-primary)]">
                            {line.qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => void updateQty(line.lineId, 1)}
                            className="w-7 h-7 flex items-center justify-center rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] cursor-pointer"
                            aria-label="Sumar uno"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setEditingNoteLineId((prev) =>
                                prev === line.lineId ? null : line.lineId,
                              )
                            }
                            title="Agregar nota"
                            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg cursor-pointer"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void updateQty(line.lineId, -line.qty)}
                            title="Quitar artículo"
                            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--status-danger)] rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {editingNoteLineId === line.lineId && (
                        <input
                          type="text"
                          maxLength={60}
                          autoFocus
                          value={line.note}
                          onChange={(e) => updateLineNote(line.lineId, e.target.value)}
                          onBlur={() => setEditingNoteLineId(null)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') setEditingNoteLineId(null);
                          }}
                          placeholder="Ej. Sin azúcar, para llevar..."
                          className="bizu-input w-full px-2.5 py-1.5 text-xs rounded-lg"
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Auto-Promotion Banner + Discount + Tax + Totals */}
              {cart.length > 0 && (
                <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-2">
                  {bestAutoPromo && bestAutoPromo.savings > 0 && discountType === 'none' && (
                    <div className="p-2.5 rounded-xl bg-[var(--status-ok-bg)] border border-[var(--status-ok-border)] flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 min-w-0 text-[var(--status-ok)]">
                        <span className="truncate font-semibold">
                          Promo: {bestAutoPromo.promo.name} (-{formatCurrency(bestAutoPromo.savings)})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPromoDismissed((prev) => !prev)}
                        className="text-[11px] font-bold underline shrink-0 cursor-pointer text-[var(--text-primary)]"
                      >
                        {promoDismissed ? 'Aplicar' : 'Quitar'}
                      </button>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-[var(--text-muted)] inline-flex items-center gap-1">
                      <Percent className="w-3 h-3" />
                      Descuento
                    </span>
                    <div className="flex items-center gap-1.5">
                      <div className="inline-flex items-center rounded-lg bg-[var(--bg-subtle)] p-0.5 border border-[var(--border-subtle)] text-[11px]">
                        {(['none', 'percent', 'amount'] as const).map((dt) => (
                          <button
                            key={dt}
                            type="button"
                            onClick={() => void handleSelectDiscountType(dt)}
                            className={`px-2 py-1 rounded-md font-semibold cursor-pointer ${
                              discountType === dt
                                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                                : 'text-[var(--text-muted)]'
                            }`}
                          >
                            {dt === 'none' ? 'Sin' : dt === 'percent' ? '%' : '$'}
                          </button>
                        ))}
                      </div>
                      {discountType !== 'none' && (
                        <input
                          type="number"
                          min="0"
                          max={discountType === 'percent' ? 100 : subtotal}
                          step="0.5"
                          value={discountInput}
                          onChange={(e) => setDiscountInput(e.target.value)}
                          placeholder="0"
                          className="bizu-input w-20 px-2.5 py-1 text-xs font-mono-num rounded-lg text-right"
                        />
                      )}
                    </div>
                  </div>

                  <div className="space-y-1 pt-1">
                    {(discountAmount > 0 || taxAmount > 0 || alreadyPaidAmount > 0) && (
                      <div className="flex justify-between text-xs text-[var(--text-muted)]">
                        <span>Subtotal</span>
                        <span className="font-mono-num">{formatCurrency(subtotal)}</span>
                      </div>
                    )}
                    {discountAmount > 0 && (
                      <div className="flex justify-between text-xs text-[var(--status-danger)]">
                        <span>Descuento</span>
                        <span className="font-mono-num">-{formatCurrency(discountAmount)}</span>
                      </div>
                    )}
                    {taxAmount > 0 && (
                      <div className="flex justify-between text-xs text-[var(--text-muted)]">
                        <span>
                          IVA ({preferences.taxRatePercent}%
                          {preferences.taxIncludedInPrice ? ' incl.' : ''})
                        </span>
                        <span className="font-mono-num">{formatCurrency(taxAmount)}</span>
                      </div>
                    )}
                    {alreadyPaidAmount > 0 && (
                      <div className="flex justify-between text-xs text-[var(--status-ok)]">
                        <span>Pagos parciales registrados</span>
                        <span className="font-mono-num">-{formatCurrency(alreadyPaidAmount)}</span>
                      </div>
                    )}
                    <div className="flex items-baseline justify-between pt-1">
                      <span className="font-display text-sm font-bold text-[var(--text-primary)]">
                        {alreadyPaidAmount > 0 ? 'Saldo Pendiente' : 'Total a Cobrar'}
                      </span>
                      <span className="font-mono-num text-2xl font-bold text-[var(--accent-primary)]">
                        {formatCurrency(remainingDue)}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Clean Action Strip: Guardar Abierta, Precuenta, Dividir */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={!canSell || cart.length === 0 || savingAccount}
                  onClick={() => void handleSaveOpenAccount()}
                  className="bizu-btn-secondary py-2 px-2 text-[11px] font-bold rounded-xl inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <Save className="w-3.5 h-3.5 text-[var(--accent-secondary)] shrink-0" />
                  <span className="truncate">{savingAccount ? '...' : 'Abierta'}</span>
                </button>
                <button
                  type="button"
                  disabled={cart.length === 0}
                  onClick={() => handlePrintPrecheck()}
                  className="bizu-btn-secondary py-2 px-2 text-[11px] font-bold rounded-xl inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <Printer className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                  <span className="truncate">Precuenta</span>
                </button>
                <button
                  type="button"
                  disabled={!canSell || cart.length === 0 || remainingDue <= 0}
                  onClick={openSplitModal}
                  className="bizu-btn-secondary py-2 px-2 text-[11px] font-bold rounded-xl inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <Split className="w-3.5 h-3.5 text-[var(--status-warn)] shrink-0" />
                  <span className="truncate">Dividir</span>
                </button>
              </div>

              {/* Direct 1-Tap Payment Selector & Instant Checkout */}
              <div className="space-y-2 pt-1 border-t border-[var(--border-subtle)]">
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: 'efectivo', label: 'Efectivo' },
                      { id: 'tarjeta', label: 'Tarjeta' },
                      { id: 'transferencia', label: 'Transfer' },
                      { id: 'mixto', label: 'Mixto' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => selectPaymentChoice(opt.id)}
                      className={`py-2 px-1.5 text-[11px] font-bold rounded-lg border transition-colors cursor-pointer ${
                        paymentChoice === opt.id
                          ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)] text-[var(--accent-primary)]'
                          : 'bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {paymentChoice === 'mixto' && remainingDue > 0 && (
                  <div className="p-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--accent-primary-border)] space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold text-[var(--text-primary)]">
                        Dividir pago ({mixLegs.length} métodos)
                      </span>
                      <span
                        className={`font-mono-num font-bold ${
                          Math.abs(mixUnassigned) < 0.01
                            ? 'text-[var(--status-ok)]'
                            : 'text-[var(--status-warn)]'
                        }`}
                      >
                        {Math.abs(mixUnassigned) < 0.01
                          ? 'Cuadrado'
                          : mixUnassigned > 0
                            ? `Falta ${formatCurrency(mixUnassigned)}`
                            : `Sobra ${formatCurrency(Math.abs(mixUnassigned))}`}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      {mixLegs.map((leg, idx) => (
                        <div key={leg.id} className="space-y-1">
                          <div className="flex items-center gap-1.5">
                            <select
                              aria-label={`Método de pago ${idx + 1}`}
                              value={leg.method}
                              onChange={(e) =>
                                updateMixLegMethod(leg.id, e.target.value as ActivePaymentMethod)
                              }
                              className="bizu-input px-2 py-1.5 text-[11px] font-semibold rounded-lg min-w-0 flex-1"
                            >
                              <option value="efectivo">Efectivo</option>
                              <option value="tarjeta">Tarjeta</option>
                              <option value="transferencia">Transferencia</option>
                              <option value="cupon">Cupón</option>
                              <option value="otro">Otros</option>
                            </select>
                            <input
                              type="number"
                              inputMode="decimal"
                              min="0"
                              step="0.5"
                              aria-label={`Monto parte ${idx + 1}`}
                              value={leg.amountStr}
                              onChange={(e) => updateMixLegAmount(leg.id, e.target.value)}
                              placeholder="0.00"
                              className="bizu-input w-24 px-2 py-1.5 text-xs font-mono-num font-bold rounded-lg text-right"
                            />
                            {Math.abs(mixUnassigned) >= 0.01 && (
                              <button
                                type="button"
                                onClick={() => assignRemainingToMixLeg(leg.id)}
                                title="Asignar restante a este método"
                                className="px-1.5 py-1.5 text-[10px] font-bold rounded-lg bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] hover:opacity-90 shrink-0 cursor-pointer"
                              >
                                Resto
                              </button>
                            )}
                            {mixLegs.length > 2 && (
                              <button
                                type="button"
                                onClick={() => removeMixLeg(leg.id)}
                                aria-label="Quitar método"
                                className="p-1 text-[var(--text-muted)] hover:text-[var(--status-danger)] cursor-pointer shrink-0"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          {leg.method === 'otro' && (
                            <input
                              type="text"
                              maxLength={LIMITS.PAYMENT_DETAIL_MAX}
                              value={leg.detail}
                              onChange={(e) => updateMixLegDetail(leg.id, e.target.value)}
                              placeholder="Especificar método (ej. Vales, Rappi)..."
                              className="bizu-input w-full px-2.5 py-1 text-[11px] rounded-lg"
                            />
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      {mixLegs.length < 6 ? (
                        <button
                          type="button"
                          onClick={addMixLeg}
                          className="text-[11px] font-semibold text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          Agregar otro método
                        </button>
                      ) : (
                        <span />
                      )}
                      <button
                        type="button"
                        onClick={() => openCheckoutModal(true)}
                        className="text-[10px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline cursor-pointer"
                      >
                        Cambio / propina
                      </button>
                    </div>
                  </div>
                )}

                {(paymentChoice === 'tarjeta' ||
                  (paymentChoice === 'mixto' && mixHasCardLeg)) && (
                  <div className="p-2 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] font-semibold text-[var(--text-muted)]">
                      <span>Terminal bancaria</span>
                      <span>
                        {preferences.terminalConfig?.sandboxMode ? 'Sandbox' : 'Producción'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'none', label: 'Manual' },
                          { id: 'mercado_pago_point', label: 'MP Point' },
                          { id: 'clip', label: 'Clip' },
                        ] as const
                      ).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setSelectedTerminal(t.id);
                            setTerminalStatusMsg(null);
                          }}
                          className={`py-1.5 px-1 text-[10px] font-bold rounded border cursor-pointer transition-colors ${
                            selectedTerminal === t.id
                              ? 'bg-[var(--accent-secondary-soft)] border-[var(--accent-secondary)] text-[var(--accent-secondary)]'
                              : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                    {terminalStatusMsg && !showCheckout && (
                      <div
                        className={`text-[10px] font-semibold px-2 py-1 rounded ${
                          terminalStage === 'approved'
                            ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok)]'
                            : 'bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)]'
                        }`}
                      >
                        {terminalStatusMsg}
                      </div>
                    )}
                  </div>
                )}

                {checkoutErr && !showCheckout && (
                  <p className="text-[11px] text-[var(--status-danger)] font-medium">{checkoutErr}</p>
                )}

                <button
                  type="button"
                  disabled={
                    !canSell ||
                    cart.length === 0 ||
                    (remainingDue <= 0 && !isFullCreditRedemption) ||
                    submittingSale
                  }
                  onClick={() => void handleConfirmSale(false, true)}
                  className="bizu-btn-primary w-full py-3.5 px-5 text-sm font-bold rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45"
                >
                  <CreditCard className="w-4 h-4" />
                  {submittingSale
                    ? 'Cobrando...'
                    : cart.length === 0
                      ? 'Cobrar Directo'
                      : isFullCreditRedemption
                        ? 'Liquidar con Saldo / Puntos ($0.00)'
                        : `Cobrar ${formatCurrency(remainingDue)} (${
                            paymentChoice === 'efectivo'
                              ? 'Efectivo'
                              : paymentChoice === 'tarjeta'
                                ? 'Tarjeta'
                                : paymentChoice === 'transferencia'
                                  ? 'Transfer'
                                  : 'Mixto'
                          })`}
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={
                      !canSell ||
                      cart.length === 0 ||
                      (remainingDue <= 0 && !isFullCreditRedemption) ||
                      submittingSale
                    }
                    onClick={() => void handleConfirmSale(true, true)}
                    className="bizu-btn-secondary py-2 px-2.5 text-[11px] font-bold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Printer className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                    Cobrar e Imprimir
                  </button>
                  <button
                    type="button"
                    disabled={!canSell || cart.length === 0 || remainingDue <= 0}
                    onClick={() => openCheckoutModal(true)}
                    className="bizu-btn-secondary py-2 px-2.5 text-[11px] font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Wallet className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
                    Cambio / Propina
                  </button>
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* MODAL: MODIFIER PICKER */}
      {modModalProduct && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Personalizar ${modModalProduct.name}`}
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
        >
          <div className="bizu-card w-full max-w-md rounded-2xl p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
              <div className="min-w-0">
                <h3 className="font-display text-base font-bold text-[var(--text-primary)] truncate">
                  {modModalProduct.name}
                </h3>
                <p className="text-xs text-[var(--text-muted)] font-mono-num">
                  Precio base: {formatCurrency(modModalProduct.price)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModModalProduct(null)}
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              {getProductModifierGroups(modModalProduct).map((group) => {
                const opts = parseModifierOptions(group.optionsJson);
                const selectedIds = modSelections[group.id] ?? [];
                return (
                  <div key={group.id} className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--text-primary)]">{group.name}</span>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {group.required ? 'Obligatorio' : 'Opcional'} ·{' '}
                        {group.selectionType === 'single' ? 'Elige 1' : 'Varios'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {opts.map((opt) => {
                        const isPicked = selectedIds.includes(opt.id);
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleToggleModOption(group, opt.id)}
                            className={`px-3 py-2.5 rounded-xl border text-left text-xs transition-colors cursor-pointer flex items-center justify-between gap-1.5 ${
                              isPicked
                                ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)] text-[var(--accent-primary)] font-semibold'
                                : 'bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                            }`}
                          >
                            <span className="truncate">{opt.name}</span>
                            {opt.priceDelta > 0 && (
                              <span className="font-mono-num text-[11px] shrink-0">
                                +{formatCurrency(opt.priceDelta)}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Nota adicional (opcional)
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={modNote}
                  onChange={(e) => setModNote(e.target.value)}
                  placeholder="Ej. Sin hielo, extra caliente, cuidado especial..."
                  className="bizu-input w-full px-3 py-2 text-xs rounded-lg"
                />
              </div>
            </div>

            {modErr && <p className="text-xs text-[var(--status-danger)]">{modErr}</p>}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => setModModalProduct(null)}
                className="bizu-btn-secondary px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmModifiers}
                className="bizu-btn-primary px-5 py-2.5 text-xs font-bold rounded-xl cursor-pointer"
              >
                Agregar a Cuenta
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: DIVIDIR CUENTA (POR PRODUCTOS O POR MONTO / PARTES IGUALES) */}
      {showSplitModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Dividir cuenta"
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
        >
          <div className="bizu-card w-full max-w-lg rounded-2xl p-5 sm:p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
              <div>
                <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">
                  Dividir Cuenta
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  Saldo pendiente actual: <strong className="font-mono-num">{formatCurrency(remainingDue)}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSplitModal(false)}
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => {
                  setSplitMode('items');
                  setSplitErr(null);
                }}
                className={`py-2 px-2 text-xs font-bold rounded-lg cursor-pointer whitespace-nowrap ${
                  splitMode === 'items'
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                Por Productos
              </button>
              <button
                type="button"
                onClick={() => {
                  setSplitMode('seat');
                  setSplitSelectedSeat(availableSeats[0] ?? 1);
                  setSplitErr(null);
                }}
                className={`py-2 px-2 text-xs font-bold rounded-lg cursor-pointer whitespace-nowrap inline-flex items-center justify-center gap-1 ${
                  splitMode === 'seat'
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Por Comensal</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSplitMode('amount');
                  setSplitErr(null);
                }}
                className={`py-2 px-2 text-xs font-bold rounded-lg cursor-pointer whitespace-nowrap ${
                  splitMode === 'amount'
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                Partes / Monto
              </button>
            </div>

            {splitMode === 'seat' ? (
              <div className="space-y-3 p-3.5 rounded-xl bizu-subtle">
                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-[var(--text-secondary)]">
                    Selecciona el asiento / comensal a cobrar:
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {availableSeats.map((seat) => {
                      const seatItems = cart.filter((l) => (l.seatNumber || 1) === seat);
                      const seatSub = roundMoney(
                        seatItems.reduce((s, l) => s + l.unitFinalPrice * l.qty, 0),
                      );
                      const active = splitSelectedSeat === seat;
                      return (
                        <button
                          key={seat}
                          type="button"
                          onClick={() => setSplitSelectedSeat(seat)}
                          className={`min-h-[46px] px-3.5 py-2 rounded-xl border text-left cursor-pointer ${
                            active
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--text-primary)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                          }`}
                        >
                          <div className="text-xs font-bold">Asiento {seat}</div>
                          <div className="text-[11px] font-mono-num text-[var(--accent-primary)]">
                            {formatCurrency(seatSub)} ({seatItems.reduce((s, l) => s + l.qty, 0)} art.)
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="divide-y divide-[var(--border-subtle)] max-h-40 overflow-y-auto">
                  {splitSelectedLines.map((line) => (
                    <div key={line.lineId} className="py-1.5 flex items-center justify-between text-xs">
                      <span className="text-[var(--text-primary)] truncate">
                        {line.qty}× {line.name}
                      </span>
                      <span className="font-mono-num font-semibold text-[var(--text-secondary)]">
                        {formatCurrency(line.unitFinalPrice * line.qty)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : splitMode === 'items' ? (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1 divide-y divide-[var(--border-subtle)]">
                {cart.map((line) => {
                  const picked = splitItemQtys[line.lineId] ?? 0;
                  return (
                    <div key={line.lineId} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--text-primary)] truncate">
                          {line.name}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] font-mono-num">
                          {formatCurrency(line.unitFinalPrice)} c/u · Asiento {line.seatNumber} · Disp.: {line.qty}
                        </div>
                      </div>
                      <div className="inline-flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setSplitItemQtys((prev) => ({
                              ...prev,
                              [line.lineId]: Math.max(0, (prev[line.lineId] ?? 0) - 1),
                            }))
                          }
                          className="w-7 h-7 rounded-md bg-[var(--bg-subtle)] border border-[var(--border-subtle)] flex items-center justify-center cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="font-mono-num font-bold w-6 text-center">{picked}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setSplitItemQtys((prev) => ({
                              ...prev,
                              [line.lineId]: Math.min(line.qty, (prev[line.lineId] ?? 0) + 1),
                            }))
                          }
                          className="w-7 h-7 rounded-md bg-[var(--bg-subtle)] border border-[var(--border-subtle)] flex items-center justify-center cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-3 p-3.5 rounded-xl bizu-subtle">
                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-[var(--text-secondary)]">
                    Dividir en partes iguales
                  </span>
                  <div className="grid grid-cols-4 gap-2">
                    {[2, 3, 4, 5].map((parts) => (
                      <button
                        key={parts}
                        type="button"
                        onClick={() => {
                          setSplitPartsCount(parts);
                          setSplitCustomAmountStr(String(roundMoney(remainingDue / parts)));
                        }}
                        className={`py-2 rounded-lg text-xs font-bold border cursor-pointer ${
                          splitPartsCount === parts
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                        }`}
                      >
                        ÷ {parts}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    Monto exacto de esta parte ($)
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    max={remainingDue}
                    step="0.5"
                    value={splitCustomAmountStr}
                    onChange={(e) => setSplitCustomAmountStr(e.target.value)}
                    className="bizu-input w-full px-3.5 py-2.5 text-lg font-mono-num font-bold rounded-xl"
                  />
                </div>
              </div>
            )}

            <div className="space-y-2">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                Método de pago para esta parte
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(['efectivo', 'tarjeta', 'transferencia', 'cupon'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setSplitPaymentMethod(m)}
                    className={`py-2 px-2 rounded-lg text-xs font-bold border cursor-pointer ${
                      splitPaymentMethod === m
                        ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-[var(--accent-primary)]'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                    }`}
                  >
                    {PAYMENT_METHOD_LABELS[m]}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-3 rounded-xl bizu-subtle flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                Cobro de esta parte
              </span>
              <span className="font-mono-num text-2xl font-bold text-[var(--accent-primary)]">
                {formatCurrency(splitChargeAmount)}
              </span>
            </div>

            {splitErr && <p className="text-xs text-[var(--status-danger)]">{splitErr}</p>}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                disabled={splitBusy || splitChargeAmount < 0.01}
                onClick={() => void handleConfirmSplitCharge(false)}
                className="bizu-btn-secondary py-2.5 px-4 text-xs font-bold rounded-xl cursor-pointer disabled:opacity-45"
              >
                {splitBusy ? 'Cobrando...' : 'Cobrar Esta Parte'}
              </button>
              <button
                type="button"
                disabled={splitBusy || splitChargeAmount < 0.01}
                onClick={() => void handleConfirmSplitCharge(true)}
                className="bizu-btn-primary py-2.5 px-4 text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
              >
                <Printer className="w-3.5 h-3.5" />
                {splitBusy ? 'Cobrando...' : 'Cobrar e Imprimir'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: FAST CHECKOUT */}
      {showCheckout && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Cobrar y cerrar cuenta"
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
        >
          <div className="bizu-card w-full max-w-lg rounded-2xl p-5 sm:p-6 space-y-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
              <div>
                <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">
                  Cobrar y Cerrar Cuenta
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  {totalItemsCount} artículo(s) · Se registrará automáticamente en Caja (Turno {activeShift})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCheckout(false)}
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 rounded-xl bizu-subtle flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                {alreadyPaidAmount > 0 ? 'Saldo a liquidar' : 'Total a pagar'}
              </span>
              <span className="font-mono-num text-3xl font-bold text-[var(--accent-primary)]">
                {formatCurrency(remainingDue)}
              </span>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-[var(--text-secondary)]">
                Método de pago
              </span>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {(
                  [
                    ['efectivo', 'Efectivo'],
                    ['tarjeta', 'Tarjeta'],
                    ['transferencia', 'Transfer.'],
                    ['cupon', 'Cupón'],
                    ['mixto', 'Mixto'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => selectPaymentChoice(id)}
                    className={`py-2.5 px-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      paymentChoice === id
                        ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-[var(--accent-primary)]'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {paymentChoice === 'efectivo' && (
              <div className="space-y-3 p-4 rounded-xl bizu-subtle">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[var(--text-primary)]">
                    Efectivo recibido ($)
                  </label>
                  <button
                    type="button"
                    onClick={() => setCashTenderedStr(String(remainingDue))}
                    className="text-xs font-semibold text-[var(--accent-primary)] hover:underline cursor-pointer"
                  >
                    Exacto ({formatCurrency(remainingDue)})
                  </button>
                </div>

                <input
                  type="number"
                  min={remainingDue}
                  step="0.5"
                  value={cashTenderedStr}
                  onChange={(e) => setCashTenderedStr(e.target.value)}
                  className="bizu-input w-full px-4 py-3 text-xl font-mono-num font-bold rounded-xl"
                />

                <div className="grid grid-cols-5 gap-1.5">
                  {QUICK_CASH_BILLS.map((bill) => (
                    <button
                      key={bill}
                      type="button"
                      onClick={() => setCashTenderedStr(String(bill))}
                      className="bizu-btn-secondary py-2 text-xs font-mono-num font-bold rounded-lg cursor-pointer"
                    >
                      ${bill}
                    </button>
                  ))}
                </div>

                <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-secondary)]">
                    Cambio a entregar
                  </span>
                  <span className="font-mono-num text-2xl font-bold text-[var(--status-ok)]">
                    {formatCurrency(cashChangeDue)}
                  </span>
                </div>
              </div>
            )}

            {(paymentChoice === 'tarjeta' ||
              (paymentChoice === 'mixto' && mixHasCardLeg)) && (
              <div className="space-y-2 p-3.5 rounded-xl bizu-subtle">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--text-primary)]">
                    Terminal Bancaria (envío de monto exacto)
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
                    {preferences.terminalConfig?.sandboxMode ? 'Modo Sandbox' : 'Producción'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'none', label: 'Sin terminal (Manual)' },
                      { id: 'mercado_pago_point', label: 'Mercado Pago Point' },
                      { id: 'clip', label: 'Clip Terminal' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setSelectedTerminal(t.id);
                        setTerminalStatusMsg(null);
                      }}
                      className={`py-2 px-2 text-[11px] font-bold rounded-lg border cursor-pointer transition-colors ${
                        selectedTerminal === t.id
                          ? 'bg-[var(--accent-secondary-soft)] border-[var(--accent-secondary)] text-[var(--accent-secondary)]'
                          : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                {terminalStatusMsg && (
                  <div
                    className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg ${
                      terminalStage === 'approved'
                        ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok)]'
                        : 'bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)]'
                    }`}
                  >
                    {terminalStatusMsg}
                  </div>
                )}
              </div>
            )}

            {paymentChoice === 'mixto' && (
              <div className="space-y-3 p-4 rounded-xl bizu-subtle">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Combina 2 o más métodos (ej. $400 Tarjeta + $100 Efectivo). Cada monto se suma exacto a su columna en el corte.
                  </p>
                  <span
                    className={`text-xs font-mono-num font-bold px-2 py-0.5 rounded-md ${
                      Math.abs(mixUnassigned) < 0.01
                        ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok)]'
                        : 'bg-[var(--status-warn-bg)] text-[var(--status-warn)]'
                    }`}
                  >
                    {Math.abs(mixUnassigned) < 0.01
                      ? `Total cubierto (${formatCurrency(mixAssignedTotal)})`
                      : mixUnassigned > 0
                        ? `Falta asignar: ${formatCurrency(mixUnassigned)}`
                        : `Excede por: ${formatCurrency(Math.abs(mixUnassigned))}`}
                  </span>
                </div>

                <div className="space-y-2">
                  {mixLegs.map((leg, idx) => (
                    <div
                      key={leg.id}
                      className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-2"
                    >
                      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                        <span className="text-[11px] font-bold text-[var(--text-muted)] w-5 text-center shrink-0">
                          #{idx + 1}
                        </span>
                        <select
                          value={leg.method}
                          onChange={(e) =>
                            updateMixLegMethod(leg.id, e.target.value as ActivePaymentMethod)
                          }
                          className="bizu-input px-2.5 py-2 text-xs font-semibold rounded-lg flex-1 min-w-[120px]"
                        >
                          <option value="efectivo">Efectivo</option>
                          <option value="tarjeta">Tarjeta</option>
                          <option value="transferencia">Transferencia</option>
                          <option value="cupon">Cupón / Vale</option>
                          <option value="otro">Otros</option>
                        </select>
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.5"
                          value={leg.amountStr}
                          onChange={(e) => updateMixLegAmount(leg.id, e.target.value)}
                          placeholder="0.00"
                          className="bizu-input w-28 sm:w-32 px-3 py-2 text-sm font-mono-num font-bold rounded-lg text-right"
                        />
                        {Math.abs(mixUnassigned) >= 0.01 && (
                          <button
                            type="button"
                            onClick={() => assignRemainingToMixLeg(leg.id)}
                            className="bizu-btn-secondary px-2.5 py-2 text-[11px] font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                          >
                            Completar
                          </button>
                        )}
                        {mixLegs.length > 2 && (
                          <button
                            type="button"
                            onClick={() => removeMixLeg(leg.id)}
                            aria-label="Quitar método de pago"
                            className="p-2 text-[var(--text-muted)] hover:text-[var(--status-danger)] cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                      {leg.method === 'otro' && (
                        <input
                          type="text"
                          maxLength={LIMITS.PAYMENT_DETAIL_MAX}
                          value={leg.detail}
                          onChange={(e) => updateMixLegDetail(leg.id, e.target.value)}
                          placeholder="Especificar método (ej. Vales, Rappi, Uber Eats)..."
                          className="bizu-input w-full px-3 py-1.5 text-xs rounded-lg"
                        />
                      )}
                    </div>
                  ))}
                </div>

                {mixLegs.length < 6 && (
                  <button
                    type="button"
                    onClick={addMixLeg}
                    className="bizu-btn-secondary w-full py-2 text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                    Agregar otro método de pago
                  </button>
                )}

                {mixCashPortion > 0 && (
                  <div className="pt-2.5 border-t border-[var(--border-subtle)] grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label className="text-xs font-medium text-[var(--text-secondary)]">
                          Efectivo recibido (parte {formatCurrency(mixCashPortion)})
                        </label>
                        <button
                          type="button"
                          onClick={() => setMixCashTenderedStr(String(mixCashPortion))}
                          className="text-[11px] font-semibold text-[var(--accent-primary)] hover:underline cursor-pointer"
                        >
                          Exacto
                        </button>
                      </div>
                      <input
                        type="number"
                        inputMode="decimal"
                        min={mixCashPortion}
                        step="0.5"
                        value={mixCashTenderedStr}
                        onChange={(e) => setMixCashTenderedStr(e.target.value)}
                        placeholder={String(mixCashPortion)}
                        className="bizu-input w-full px-3 py-2 text-sm font-mono-num font-bold rounded-lg"
                      />
                    </div>
                    <div className="py-2 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-between">
                      <span className="text-xs font-medium text-[var(--text-secondary)]">
                        Cambio a entregar
                      </span>
                      <span className="font-mono-num text-base font-bold text-[var(--status-ok)]">
                        {formatCurrency(mixCashChangeDue)}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Optional Tip + Seller Commission Assignment */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bizu-subtle">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1 inline-flex items-center gap-1">
                  <Gift className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  Propina opcional ($)
                </label>
                <input
                  type="number"
                  min="0"
                  step="5"
                  value={tipInput}
                  onChange={(e) => setTipInput(e.target.value)}
                  placeholder="0.00"
                  className="bizu-input w-full px-3 py-2 text-xs font-mono-num rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1 inline-flex items-center gap-1">
                  <User className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
                  Atendió / Vendedor
                </label>
                <select
                  value={sellerEmployeeId}
                  onChange={(e) => setSellerEmployeeId(e.target.value)}
                  className="bizu-input w-full px-3 py-2 text-xs rounded-lg"
                >
                  <option value="">Sin asignar (turno general)</option>
                  {activeEmployeesList.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name}
                      {emp.commissionPercent ? ` (${emp.commissionPercent}% com.)` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {checkoutErr && (
              <p className="text-xs text-[var(--status-danger)]">{checkoutErr}</p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                disabled={submittingSale}
                onClick={() => void handleConfirmSale(false)}
                className="bizu-btn-secondary py-3 px-4 text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Check className="w-4 h-4 text-[var(--status-ok)]" />
                {submittingSale ? 'Registrando...' : 'Confirmar Cobro'}
              </button>
              <button
                type="button"
                disabled={submittingSale}
                onClick={() => void handleConfirmSale(true)}
                className="bizu-btn-primary py-3 px-4 text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Printer className="w-4 h-4" />
                {submittingSale ? 'Registrando...' : 'Cobrar e Imprimir Ticket'}
              </button>
            </div>
          </div>
        </div>
      )}

      <BarcodeScannerModal
        open={showScanner}
        onClose={() => setShowScanner(false)}
        onDetected={handleBarcodeDetected}
      />

      {salonOpMode && activeTable && onMergeTables && onTransferTableOrItems && (
        <SalonOperationsModal
          mode={salonOpMode}
          sourceTable={activeTable}
          sourceAccount={editingAccount}
          allTables={floorTables}
          posAccounts={posAccounts}
          onClose={() => setSalonOpMode(null)}
          onConfirmMerge={async (target, sources) => {
            await onMergeTables(target, sources);
            lastLoadedTableRef.current = null;
            setAccountFeedback(`Mesas juntadas en ${target.name}.`);
          }}
          onConfirmTransfer={async ({ targetTable, transferMode, selectedItemQtys }) => {
            if (!editingAccount) throw new Error('Guarda primero la cuenta abierta antes de transferir.');
            await onTransferTableOrItems({
              sourceTable: activeTable,
              sourceAccount: editingAccount,
              targetTable,
              transferMode,
              selectedItemQtys,
            });
            lastLoadedTableRef.current = null;
            setAccountFeedback(
              transferMode === 'full'
                ? `Cuenta movida a ${targetTable.name}.`
                : `Productos transferidos a ${targetTable.name}.`,
            );
            if (transferMode === 'full') {
              resetCurrentWorkspace();
            }
          }}
        />
      )}
    </div>
  );
}
