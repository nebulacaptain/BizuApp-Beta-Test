import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, updateProfile, type User } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import { AlertTriangle, Lock } from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  DELIVERY_PLATFORM_META,
  THEME_PRESETS,
  parseDeliveryItems,
  type AppNotification,
  type AppNotificationKind,
  type AttendanceRecord,
  type AuditActionType,
  type AuditLogRecord,
  type Branch,
  type CashMovementRecord,
  type CfdiInvoiceRecord,
  type CustomerRecord,
  type DailyCut,
  type DeliveryOrderRecord,
  type Employee,
  type ExpenseRecord,
  type FloorTableRecord,
  type InventoryMovementRecord,
  type LiveEventCategory,
  type LiveEventKind,
  type LiveEventRecord,
  type ModifierGroup,
  type OperatorRole,
  type OrderRecord,
  type PosAccount,
  type PosAccountPaymentEntry,
  type PosOrderItemSnapshot,
  type PrepTicketRecord,
  type Product,
  type PromotionRecord,
  type PurchaseOrderRecord,
  type QuoteRecord,
  type ReceivableRecord,
  type RefundRecord,
  type SensitiveActionKey,
  type ShiftId,
  type SupplierRecord,
  type ThemeId,
  type TicketWidth,
  type TipCommissionRecord,
  type UserProfile,
} from './types/bizu';
import {
  computeDaySummary,
  formatCurrency,
  formatDateShortEs,
  generateSafeId,
  getCurrentHHMM,
  getTodayIsoDate,
  nextExpenseFolio,
  nextOrderFolio,
  roundMoney,
  setActiveCurrencyCode,
} from './utils/calculations';
import { verifyBranchPasscode } from './utils/crypto';
import {
  createDefaultSecuritySettings,
  getHomePermissionLabel,
  getSessionRoleDisplayName,
  parseSecuritySettingsRaw,
  resolveOperatorPermissions,
  type ActiveOperatorSession,
  type HomePermissionKey,
  type SecuritySettingsRecord,
} from './utils/securityPermissions';
import * as bizuService from './services/bizuService';
import * as extService from './services/bizuExtendedService';
import * as floorTableService from './services/floorTableService';
import * as deliveryService from './services/deliveryService';
import * as printerRouterService from './services/printerRouterService';
import {
  enqueueOfflineOp,
  flushOfflineQueue,
  generateCollisionFreeFolio,
  isLikelyNetworkError,
  type OfflineQueuedOp,
} from './services/offlineSyncQueue';
import { printReceiptDirectOrSilent } from './utils/thermalEscPos';
import { serializeDatabaseToTxt } from './utils/txtDatabase';
import {
  exportCutDatasetsToExcel,
  filterCutsForExcelPeriod,
  type ExportPeriodKind,
} from './utils/excelExport';
import {
  getDisplayResolutionOption,
  loadAppPreferences,
  playActionChime,
  saveAppPreferences,
  type AppPreferences,
} from './utils/appPreferences';
import {
  applyAppUpdate,
  CURRENT_APP_VERSION,
} from './utils/appUpdater';
import { buildPayrollCashExpensePayload } from './utils/staffPayrollExport';
import type { CustomerReceiptData } from './components/CustomerSaleTicket';
import type { QuotePreviewPayload } from './utils/quoteCanvas';
import { OfflineIndicator } from './components/OfflineIndicator';
import { TopCommandBar } from './components/TopCommandBar';
import {
  PinAuthModal,
  type PinAuthApproval,
  type PinAuthRequest,
} from './components/PinAuthModal';
import { MainMenuGrid, type WorkspaceSectionId } from './components/MainMenuGrid';
import { CyberpunkBackdrop } from './components/CyberpunkBackdrop';
import { BizuBrandMark } from './components/BizuMinimalIcons';
import {
  NotificationCenterDrawer,
  NotificationToastStack,
} from './components/NotificationCenter';
import { AppUpdatePrompt } from './components/AppUpdatePrompt';
import { OperatorSessionModal } from './components/OperatorSessionModal';
import { useGlobalKeyboardShortcuts } from './hooks/useGlobalKeyboardShortcuts';
import { useBranchInactivityLock } from './hooks/useBranchInactivityLock';
import { useAppVersionUpdater } from './hooks/useAppVersionUpdater';

// Code-split views & screens so initial bundle and RAM footprint stay ultra-light on 4 GB PCs
const WelcomeHomeScreen = lazy(() =>
  import('./components/WelcomeHomeScreen').then((m) => ({ default: m.WelcomeHomeScreen })),
);
const LoginScreen = lazy(() =>
  import('./components/LoginScreen').then((m) => ({ default: m.LoginScreen })),
);
const EmailVerificationScreen = lazy(() =>
  import('./components/EmailVerificationScreen').then((m) => ({
    default: m.EmailVerificationScreen,
  })),
);
const BranchGateScreen = lazy(() =>
  import('./components/BranchGateScreen').then((m) => ({ default: m.BranchGateScreen })),
);
const UnifiedCashDeskView = lazy(() =>
  import('./components/UnifiedCashDeskView').then((m) => ({ default: m.UnifiedCashDeskView })),
);
const ShiftCutView = lazy(() =>
  import('./components/ShiftCutView').then((m) => ({ default: m.ShiftCutView })),
);
const ClosingAndTicketView = lazy(() =>
  import('./components/ClosingAndTicketView').then((m) => ({ default: m.ClosingAndTicketView })),
);
const HistoryAndNewCutView = lazy(() =>
  import('./components/HistoryAndNewCutView').then((m) => ({ default: m.HistoryAndNewCutView })),
);
const StatisticsView = lazy(() =>
  import('./components/StatisticsView').then((m) => ({ default: m.StatisticsView })),
);
const PointOfSaleView = lazy(() =>
  import('./components/PointOfSaleView').then((m) => ({ default: m.PointOfSaleView })),
);
const DatabaseView = lazy(() =>
  import('./components/DatabaseView').then((m) => ({ default: m.DatabaseView })),
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView })),
);
const NotebookPreviewView = lazy(() =>
  import('./components/NotebookPreviewView').then((m) => ({ default: m.NotebookPreviewView })),
);
const QuotesView = lazy(() =>
  import('./components/QuotesView').then((m) => ({ default: m.QuotesView })),
);
const ReceivablesView = lazy(() =>
  import('./components/ReceivablesView').then((m) => ({ default: m.ReceivablesView })),
);
const InventorySuppliersView = lazy(() =>
  import('./components/InventorySuppliersView').then((m) => ({
    default: m.InventorySuppliersView,
  })),
);
const KitchenRecipesView = lazy(() =>
  import('./components/KitchenRecipesView').then((m) => ({ default: m.KitchenRecipesView })),
);
const FloorPlanView = lazy(() =>
  import('./components/FloorPlanView').then((m) => ({ default: m.FloorPlanView })),
);
const DeliveryHubView = lazy(() =>
  import('./components/DeliveryHubView').then((m) => ({ default: m.DeliveryHubView })),
);
const SelfInvoicePortalView = lazy(() =>
  import('./components/SelfInvoicePortalView').then((m) => ({ default: m.SelfInvoicePortalView })),
);
const SatInvoicingView = lazy(() =>
  import('./components/SatInvoicingView').then((m) => ({ default: m.SatInvoicingView })),
);
const LoyaltyPromosRefundsView = lazy(() =>
  import('./components/LoyaltyPromosRefundsView').then((m) => ({
    default: m.LoyaltyPromosRefundsView,
  })),
);
const StaffAttendanceTipsView = lazy(() =>
  import('./components/StaffAttendanceTipsView').then((m) => ({
    default: m.StaffAttendanceTipsView,
  })),
);
const MultiBranchDashboardView = lazy(() =>
  import('./components/MultiBranchDashboardView').then((m) => ({
    default: m.MultiBranchDashboardView,
  })),
);
const ThermalTicket = lazy(() =>
  import('./components/ThermalTicket').then((m) => ({ default: m.ThermalTicket })),
);
const CustomerSaleTicket = lazy(() =>
  import('./components/CustomerSaleTicket').then((m) => ({ default: m.CustomerSaleTicket })),
);
const QuoteThermalTicket = lazy(() =>
  import('./components/QuoteThermalTicket').then((m) => ({ default: m.QuoteThermalTicket })),
);
const KitchenPrepTicket = lazy(() =>
  import('./components/KitchenPrepTicket').then((m) => ({ default: m.KitchenPrepTicket })),
);

function ViewLoadingFallback({ label = 'Cargando módulo...' }: { label?: string }) {
  return (
    <div className="min-h-[42vh] flex items-center justify-center p-6">
      <div className="text-center space-y-2.5">
        <div className="w-10 h-10 flex items-center justify-center mx-auto">
          <BizuBrandMark className="w-9 h-9" />
        </div>
        <p className="font-brand-cyber text-xs text-[var(--text-secondary)]">{label}</p>
      </div>
    </div>
  );
}

type NavTab = 'menu' | WorkspaceSectionId;

const NAV_ITEMS: { id: WorkspaceSectionId; label: string }[] = [
  { id: 'caja', label: 'Entradas y Salidas' },
  { id: 'pos', label: 'POS' },
  { id: 'mesas', label: 'Mapa de Mesas' },
  { id: 'delivery', label: 'Pedidos Delivery' },
  { id: 'cotizaciones', label: 'Cotizaciones' },
  { id: 'preparacion', label: 'Cocina y Recetas' },
  { id: 'facturacion', label: 'Facturación SAT (CFDI 4.0)' },
  { id: 'creditos', label: 'Créditos y Fiados' },
  { id: 'inventario', label: 'Inventario y Proveedores' },
  { id: 'lealtad', label: 'Lealtad, Promos y Devoluciones' },
  { id: 'personal', label: 'Checador y Propinas' },
  { id: 'multisucursal', label: 'Panel Multi-Sucursal' },
  { id: 'historial', label: 'Jornadas / Historial' },
  { id: 'estadisticas', label: 'Estadísticas' },
  { id: 'corte', label: 'Corte por Turno' },
  { id: 'notebook', label: 'Modo Notebook' },
  { id: 'cierre', label: 'Cierre y Ticket' },
  { id: 'base', label: 'Base de Datos' },
  { id: 'config', label: 'Configuración' },
];

import {
  BG_IMAGE_KEY,
  BG_OPACITY_KEY,
  THEME_STORAGE_KEY,
  TICKET_EXPENSES_KEY,
  TICKET_WIDTH_KEY,
  UNLOCKED_BRANCH_PREFIX,
  readStoredBoolean,
  readStoredClampedNumber,
  readStoredTheme,
} from './utils/appBootstrapHelpers';

function readInitialLinkedBranchId(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('branch')?.trim() ?? '';
    if (/^[a-zA-Z0-9_-]{1,128}$/.test(raw)) return raw;
  } catch {
    // ignore
  }
  return null;
}

const VALID_THEME_IDS: ThemeId[] = THEME_PRESETS.map((p) => p.id);

function loadInitialTheme(): ThemeId {
  return readStoredTheme(VALID_THEME_IDS, 'cyberpunk');
}

function loadInitialBgImage(): string | null {
  try {
    return localStorage.getItem(BG_IMAGE_KEY);
  } catch {
    return null;
  }
}

function loadInitialBgOpacity(): number {
  return readStoredClampedNumber(BG_OPACITY_KEY, 0.05, 0.65, 0.22);
}

function loadInitialTicketWidth(): TicketWidth {
  try {
    const saved = localStorage.getItem(TICKET_WIDTH_KEY);
    if (saved === '58mm' || saved === '80mm') return saved;
  } catch {
    // ignore
  }
  return '80mm';
}

function loadInitialIncludeExpenses(): boolean {
  return readStoredBoolean(TICKET_EXPENSES_KEY, true);
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [verificationTick, setVerificationTick] = useState(0);
  const [verifiedTokenReady, setVerifiedTokenReady] = useState(false);
  const [tokenChecking, setTokenChecking] = useState(false);
  const [listenerRetryTick, setListenerRetryTick] = useState(0);
  const [offlineSyncing, setOfflineSyncing] = useState(false);
  const [offlineLastSyncedCount, setOfflineLastSyncedCount] = useState(0);
  const tokenRetryAttemptedRef = useRef<string | null>(null);
  const tokenRetryingRef = useRef(false);

  const [showLoginScreen, setShowLoginScreen] = useState(false);
  const [linkedBranchId, setLinkedBranchId] = useState<string | null>(readInitialLinkedBranchId);
  const [unlockedBranchId, setUnlockedBranchId] = useState<string | null>(null);
  const [returnableBranchId, setReturnableBranchId] = useState<string | null>(null);

  const [theme, setTheme] = useState<ThemeId>(loadInitialTheme);
  const [bgImage, setBgImage] = useState<string | null>(loadInitialBgImage);
  const [bgOpacity, setBgOpacity] = useState<number>(loadInitialBgOpacity);
  const [ticketWidth, setTicketWidth] = useState<TicketWidth>(loadInitialTicketWidth);
  const [includeExpensesOnTicket, setIncludeExpensesOnTicket] = useState<boolean>(
    loadInitialIncludeExpenses,
  );

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [cuts, setCuts] = useState<DailyCut[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [modifierGroups, setModifierGroups] = useState<ModifierGroup[]>([]);
  const [posAccounts, setPosAccounts] = useState<PosAccount[]>([]);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [quotes, setQuotes] = useState<QuoteRecord[]>([]);
  const [receivables, setReceivables] = useState<ReceivableRecord[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [inventoryMovements, setInventoryMovements] = useState<InventoryMovementRecord[]>([]);
  const [prepTickets, setPrepTickets] = useState<PrepTicketRecord[]>([]);
  const [floorTables, setFloorTables] = useState<FloorTableRecord[]>([]);
  const [deliveryOrders, setDeliveryOrders] = useState<DeliveryOrderRecord[]>([]);
  const [selfInvoicePortalOpen, setSelfInvoicePortalOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const p = window.location.pathname.toLowerCase();
    const sp = new URLSearchParams(window.location.search);
    return p.endsWith('/autofactura') || sp.get('autofactura') === '1';
  });
  const [activeFloorTableId, setActiveFloorTableId] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [cfdiInvoices, setCfdiInvoices] = useState<CfdiInvoiceRecord[]>([]);
  const [promotions, setPromotions] = useState<PromotionRecord[]>([]);
  const [refunds, setRefunds] = useState<RefundRecord[]>([]);
  const [attendanceLogs, setAttendanceLogs] = useState<AttendanceRecord[]>([]);
  const [tipCommissions, setTipCommissions] = useState<TipCommissionRecord[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderRecord[]>([]);
  const [registeredUsers, setRegisteredUsers] = useState<UserProfile[]>([]);
  const [dataLoaded, setDataLoaded] = useState(false);

  const isLegacyTheme = theme === 'legacy';

  const [selectedCutId, setSelectedCutId] = useState<string | null>(null);
  const [posHasVisited, setPosHasVisited] = useState(false);
  const [cutTicketScopeToPrint, setCutTicketScopeToPrint] = useState<'day' | 'shift1'>('day');
  const pendingCreatedCutIdRef = useRef<string | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [movements, setMovements] = useState<CashMovementRecord[]>([]);
  const [customerReceiptToPrint, setCustomerReceiptToPrint] =
    useState<CustomerReceiptData | null>(null);
  const [quoteToPrint, setQuoteToPrint] = useState<QuotePreviewPayload | null>(null);
  const [prepTicketToPrint, setPrepTicketToPrint] = useState<PrepTicketRecord | null>(null);
  const [pinAuthState, setPinAuthState] = useState<{
    request: PinAuthRequest;
    resolve: (approval: PinAuthApproval | null) => void;
  } | null>(null);

  const [preferences, setPreferences] = useState<AppPreferences>(() => {
    const loaded = loadAppPreferences();
    setActiveCurrencyCode(loaded.currency);
    return loaded;
  });
  const [securitySettings, setSecuritySettings] = useState<SecuritySettingsRecord>(() =>
    createDefaultSecuritySettings(''),
  );
  const [activeOperatorSession, setActiveOperatorSession] = useState<ActiveOperatorSession>(() => ({
    type: 'owner',
    name: 'Dueño',
    role: 'dueno',
  }));
  const [operatorModalState, setOperatorModalState] = useState<{
    open: boolean;
    mandatory?: boolean;
    defaultTarget?: 'owner' | string | null;
  }>({ open: false });
  const resolvedPermissions = useMemo(
    () => resolveOperatorPermissions(activeOperatorSession, securitySettings, employees),
    [activeOperatorSession, securitySettings, employees],
  );
  const [activeTab, setActiveTab] = useState<NavTab>('menu');
  useEffect(() => {
    if (activeTab === 'pos') {
      setPosHasVisited(true);
    }
  }, [activeTab]);
  const [activeShift, setActiveShift] = useState<ShiftId>('1');
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [branchLockNotice, setBranchLockNotice] = useState<string | null>(null);
  const [autoLockSecondsLeft, setAutoLockSecondsLeft] = useState<number | null>(null);
  const [dismissedCashAlertAt, setDismissedCashAlertAt] = useState<{
    key: string;
    amount: number;
  } | null>(null);

  // Interlocked real-time notifications state
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [activeToasts, setActiveToasts] = useState<AppNotification[]>([]);
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);
  const lastCashAlertNotifKeyRef = useRef<string>('');
  const initialShiftGateHandledRef = useRef<string | null>(null);
  const preferencesRef = useRef<AppPreferences>(preferences);
  preferencesRef.current = preferences;

  // Cross-device live events deduplication & session baseline (only alert on NEW events from OTHER devices)
  const liveEventsSessionStartRef = useRef<number>(Date.now());
  const liveEventsPrimedRef = useRef<boolean>(false);
  const seenLiveEventIdsRef = useRef<Set<string>>(new Set());

  // App update detector (Web, Android APK & Windows EXE) + cross-module CRM -> SAT handoff
  const {
    runtimePlatform,
    appUpdateInfo,
    dismissedUpdateBuildId,
    setDismissedUpdateBuildId,
    checkingUpdates,
    updateCheckFeedback,
    handleCheckForUpdates,
  } = useAppVersionUpdater(preferences.notificationSettings.appUpdatesEnabled);
  const [satPreselectedCustomer, setSatPreselectedCustomer] = useState<CustomerRecord | null>(null);

  function pushNotification(
    kind: AppNotificationKind,
    title: string,
    message: string,
    options?: { amount?: number; playSound?: boolean },
  ) {
    const item: AppNotification = {
      id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      kind,
      title,
      message,
      amount: options?.amount,
      timestamp: getCurrentHHMM(),
      read: false,
    };
    setNotifications((prev) => [item, ...prev].slice(0, 60));
    setActiveToasts((prev) => [...prev.slice(-3), item]);
    if (options?.playSound && preferencesRef.current.soundEnabled) {
      const soundKind =
        kind === 'entrada' || kind === 'pos'
          ? 'entrada'
          : kind === 'salida'
            ? 'salida'
            : kind === 'cuenta'
              ? 'cuenta'
              : 'alerta';
      playActionChime(soundKind);
    }
    window.setTimeout(() => {
      setActiveToasts((prev) => prev.filter((t) => t.id !== item.id));
    }, 5200);
  }

  /**
   * Publishes a real-time movement event to Firestore so OTHER open devices
   * (Windows .exe, Android .apk, or Web logged into the same account & branch)
   * receive a live notification — WITHOUT notifying the originating device.
   */
  function notifyOtherDevices(
    category: LiveEventCategory,
    kind: AppNotificationKind,
    title: string,
    message: string,
    options?: { amount?: number; branchId?: string },
  ) {
    if (!uid) return;
    const targetBranchId = options?.branchId || unlockedBranchId;
    if (!targetBranchId) return;
    const liveKind: LiveEventKind =
      kind === 'pos' ? 'entrada' : kind === 'info' ? 'alerta' : kind;

    // Local distinct confirmation sound on every entry (income/sale) or exit (expense/withdrawal)
    if (
      preferencesRef.current.soundEnabled &&
      (liveKind === 'entrada' || liveKind === 'salida')
    ) {
      playActionChime(liveKind);
    }

    const actor =
      preferencesRef.current.activeOperatorName.trim() ||
      user?.displayName?.trim() ||
      user?.email?.split('@')[0] ||
      'Operador';
    void extService.publishLiveEvent(uid, {
      branchId: targetBranchId,
      actorName: actor,
      category,
      kind: liveKind,
      title,
      message,
      amount: options?.amount,
    });
  }

  async function handleSendTestRemoteNotification(): Promise<boolean> {
    if (!uid || !unlockedBranchId) return false;
    const actor =
      preferencesRef.current.activeOperatorName.trim() ||
      user?.displayName?.trim() ||
      user?.email?.split('@')[0] ||
      'Operador';
    const id = await extService.publishLiveEvent(uid, {
      branchId: unlockedBranchId,
      actorName: actor,
      category: 'pos_sale',
      kind: 'cuenta',
      title: 'Prueba de notificación en vivo',
      message: 'Sincronización activa entre tus dispositivos abiertos.',
      amount: 0,
    });
    return Boolean(id);
  }

  // Sync theme to <html data-theme="..."> and localStorage
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // Sync custom background photo & opacity to localStorage and html class
  useEffect(() => {
    document.documentElement.classList.toggle('has-custom-bg', Boolean(bgImage));
    try {
      if (bgImage) {
        localStorage.setItem(BG_IMAGE_KEY, bgImage);
      } else {
        localStorage.removeItem(BG_IMAGE_KEY);
      }
    } catch {
      setBannerError(
        'La foto seleccionada es demasiado pesada para guardarse en este navegador. Prueba con una imagen más ligera.',
      );
    }
  }, [bgImage]);

  useEffect(() => {
    try {
      localStorage.setItem(BG_OPACITY_KEY, String(bgOpacity));
    } catch {
      // ignore
    }
  }, [bgOpacity]);

  useEffect(() => {
    try {
      localStorage.setItem(TICKET_WIDTH_KEY, ticketWidth);
    } catch {
      // ignore
    }
  }, [ticketWidth]);

  useEffect(() => {
    try {
      localStorage.setItem(TICKET_EXPENSES_KEY, String(includeExpensesOnTicket));
    } catch {
      // ignore
    }
  }, [includeExpensesOnTicket]);

  const activeDisplayPreset = useMemo(
    () => getDisplayResolutionOption(preferences.displayPreset),
    [preferences.displayPreset],
  );

  useEffect(() => {
    saveAppPreferences(preferences);
    setActiveCurrencyCode(preferences.currency);
    document.documentElement.classList.toggle('bizu-lite-mode', preferences.lowRamMode);
    const bizTitle = preferences.businessName?.trim() || 'POS & Data';
    document.title = bizTitle === 'POS & Data' ? 'POS & Data' : `POS & Data · ${bizTitle}`;
  }, [preferences]);

  useEffect(() => {
    document.documentElement.style.fontSize = `${activeDisplayPreset.rootFontPx}px`;
    return () => {
      document.documentElement.style.fontSize = '';
    };
  }, [activeDisplayPreset.rootFontPx]);

  // Global Escape / Backspace (Menú Inicio) and Alt+M / Alt+1..9 / Alt+0 tab keyboard shortcuts
  useGlobalKeyboardShortcuts({
    enabled: preferences.keyboardShortcutsEnabled,
    isBranchUnlocked: Boolean(unlockedBranchId),
    activeTab,
    isOverlayOpen: Boolean(notifDrawerOpen || pinAuthState),
    navItems: NAV_ITEMS,
    onGoToMenu: () => setActiveTab('menu'),
    onSelectSection: handleSelectSectionGuarded,
  });

  // Auto-lock branch after configured inactivity minutes (with 20s warning countdown)
  useBranchInactivityLock({
    unlockedBranchId,
    autoLockMinutes: preferences.autoLockMinutes,
    onCountdownChange: (secs) =>
      setAutoLockSecondsLeft((prev) => (prev === secs ? prev : secs)),
    onTriggerLock: (minutes) => {
      setBranchLockNotice(
        `Sucursal bloqueada automáticamente tras ${minutes} min de inactividad. Ingresa la contraseña para continuar.`,
      );
      pendingCreatedCutIdRef.current = null;
      setReturnableBranchId(null);
      setUnlockedBranchId(null);
      setSelectedCutId(null);
      setOrders([]);
      setExpenses([]);
      setMovements([]);
      setActiveTab('menu');
      if (user?.uid) {
        try {
          sessionStorage.removeItem(`${UNLOCKED_BRANCH_PREFIX}${user.uid}`);
        } catch {
          // ignore
        }
      }
    },
  });

  // 1. Auth readiness gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
      setVerifiedTokenReady(false);
      tokenRetryAttemptedRef.current = null;
      tokenRetryingRef.current = false;
      if (!u) {
        pendingCreatedCutIdRef.current = null;
        setReturnableBranchId(null);
        setUnlockedBranchId(null);
        setSelectedCutId(null);
        setOrders([]);
        setExpenses([]);
        setMovements([]);
        setBannerError(null);
        setActiveTab('menu');
      } else {
        try {
          const savedBranch = sessionStorage.getItem(`${UNLOCKED_BRANCH_PREFIX}${u.uid}`);
          if (savedBranch && !linkedBranchId) {
            setUnlockedBranchId(savedBranch);
          }
        } catch {
          // ignore
        }
      }
    });
    return unsub;
  }, [linkedBranchId]);

  // 1b. Verify active JWT actually carries email_verified: true before touching Firestore
  useEffect(() => {
    if (!authReady || !user) {
      setVerifiedTokenReady(false);
      setTokenChecking(false);
      return;
    }

    let cancelled = false;
    setTokenChecking(true);

    async function ensureVerifiedToken() {
      const current = auth.currentUser ?? user;
      if (!current) {
        if (!cancelled) {
          setVerifiedTokenReady(false);
          setTokenChecking(false);
        }
        return;
      }

      try {
        // Silently reload once if unverified locally (handles returning after clicking email link)
        if (!current.emailVerified) {
          try {
            await current.reload();
          } catch {
            // Offline or transient reload failure
          }
        }

        const refreshedUser = auth.currentUser ?? current;
        if (!refreshedUser.emailVerified) {
          if (!cancelled) {
            setVerifiedTokenReady(false);
            setTokenChecking(false);
          }
          return;
        }

        let tokenResult = await refreshedUser.getIdTokenResult(false);
        if (tokenResult.claims.email_verified !== true) {
          tokenResult = await refreshedUser.getIdTokenResult(true);
          // Allow Firestore's credentials provider to apply the newly minted JWT
          await new Promise((resolve) => setTimeout(resolve, 350));
        }

        if (!cancelled) {
          setVerifiedTokenReady(tokenResult.claims.email_verified === true);
          setTokenChecking(false);
        }
      } catch {
        // If offline and already verified locally, allow cached Firestore access
        if (!cancelled) {
          setVerifiedTokenReady(Boolean((auth.currentUser ?? current).emailVerified));
          setTokenChecking(false);
        }
      }
    }

    void ensureVerifiedToken();
    return () => {
      cancelled = true;
    };
  }, [authReady, user, verificationTick]);

  const uid = user?.uid ?? null;
  const isEmailVerified = Boolean(auth.currentUser?.emailVerified ?? user?.emailVerified);
  // Depend on verificationTick so reload() / updateProfile() updates re-evaluate state
  void verificationTick;
  const resolvedDisplayName = auth.currentUser?.displayName || user?.displayName || '';
  const isAdmin =
    isEmailVerified &&
    verifiedTokenReady &&
    user?.email?.toLowerCase() === 'hypnofloyd@gmail.com';

  // Sync current verified user into /users/{uid} directory
  useEffect(() => {
    if (!authReady || !uid || !isEmailVerified || !verifiedTokenReady || !user?.email) return;
    void bizuService
      .syncUserProfile(uid, resolvedDisplayName, user.email)
      .catch(() => {
        // Non-blocking profile sync
      });
  }, [
    authReady,
    uid,
    isEmailVerified,
    verifiedTokenReady,
    listenerRetryTick,
    resolvedDisplayName,
    user?.email,
  ]);

  // Admin-only live list of registered users in /users
  useEffect(() => {
    if (!authReady || !uid || !isAdmin || !verifiedTokenReady) {
      setRegisteredUsers([]);
      return;
    }
    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), limit(200)),
      (snap) => {
        setRegisteredUsers(snap.docs.map((d) => d.data() as UserProfile));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'users'),
    );
    return unsubUsers;
  }, [authReady, uid, isAdmin, verifiedTokenReady]);

  // Shared Firestore listener error handler with one-time JWT refresh retry
  const handleCollectionErrorRef = useRef<(err: unknown, path: string) => void>(() => {});
  handleCollectionErrorRef.current = (err: unknown, path: string) => {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : '';
    const msg = err instanceof Error ? err.message : String(err);
    const isPermDenied =
      code === 'permission-denied' || msg.includes('Missing or insufficient permissions');

    if (isPermDenied && tokenRetryingRef.current) {
      return;
    }

    if (isPermDenied && uid && tokenRetryAttemptedRef.current !== uid) {
      tokenRetryAttemptedRef.current = uid;
      tokenRetryingRef.current = true;
      const current = auth.currentUser;
      if (current) {
        void current
          .getIdToken(true)
          .then(() => new Promise((resolve) => setTimeout(resolve, 500)))
          .then(() => {
            tokenRetryingRef.current = false;
            setListenerRetryTick((t) => t + 1);
          })
          .catch(() => {
            tokenRetryingRef.current = false;
            handleFirestoreError(err, OperationType.LIST, path);
          });
        return;
      }
      tokenRetryingRef.current = false;
    }

    handleFirestoreError(err, OperationType.LIST, path);
  };

  // 2A. Tier A (Core): employees, branches & dailyCuts — needed right after verified login
  useEffect(() => {
    if (!authReady || !uid || !isEmailVerified || !verifiedTokenReady) {
      setEmployees([]);
      setBranches([]);
      setCuts([]);
      setProducts([]);
      setModifierGroups([]);
      setPosAccounts([]);
      setCustomers([]);
      setQuotes([]);
      setReceivables([]);
      setSuppliers([]);
      setInventoryMovements([]);
      setPrepTickets([]);
      setAuditLogs([]);
      setCfdiInvoices([]);
      setPromotions([]);
      setRefunds([]);
      setAttendanceLogs([]);
      setTipCommissions([]);
      setPurchaseOrders([]);
      setSelectedCutId(null);
      pendingCreatedCutIdRef.current = null;
      setDataLoaded(false);
      return;
    }

    let empReady = false;
    let brReady = false;
    let cutReady = false;
    const checkLoaded = () => {
      if (empReady && brReady && cutReady) setDataLoaded(true);
    };

    const unsubEmp = onSnapshot(
      query(collection(db, 'employees'), where('ownerId', '==', uid), limit(150)),
      (snap) => {
        const list: Employee[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Employee, 'id'>) }))
          .sort((a, b) => a.name.localeCompare(b.name, 'es'));
        setEmployees(list);
        empReady = true;
        checkLoaded();
      },
      (err) => handleCollectionErrorRef.current(err, 'employees'),
    );

    const unsubBr = onSnapshot(
      query(collection(db, 'branches'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        const list: Branch[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Branch, 'id'>) }))
          .sort((a, b) => a.name.localeCompare(b.name, 'es'));
        setBranches(list);
        brReady = true;
        checkLoaded();
      },
      (err) => handleCollectionErrorRef.current(err, 'branches'),
    );

    const unsubCuts = onSnapshot(
      query(collection(db, 'dailyCuts'), where('ownerId', '==', uid), limit(500)),
      (snap) => {
        const list: DailyCut[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<DailyCut, 'id'>) }))
          .sort((a, b) => {
            if (b.date !== a.date) return b.date.localeCompare(a.date);
            const at = a.createdAt?.toMillis?.() ?? 0;
            const bt = b.createdAt?.toMillis?.() ?? 0;
            return bt - at;
          });
        setCuts(list);
        cutReady = true;
        checkLoaded();
      },
      (err) => handleCollectionErrorRef.current(err, 'dailyCuts'),
    );

    return () => {
      unsubEmp();
      unsubBr();
      unsubCuts();
    };
  }, [authReady, uid, isEmailVerified, verifiedTokenReady, listenerRetryTick]);

  // 2B. Tier B (Branch active): operational collections shown on Main Menu & POS
  useEffect(() => {
    if (!authReady || !uid || !isEmailVerified || !verifiedTokenReady || !unlockedBranchId) {
      setProducts([]);
      setPosAccounts([]);
      setQuotes([]);
      setReceivables([]);
      setPrepTickets([]);
      return;
    }

    const unsubProducts = onSnapshot(
      query(collection(db, 'products'), where('ownerId', '==', uid), limit(1500)),
      (snap) => {
        const list: Product[] = snap.docs
          .map((d) => {
            const raw = d.data() as Omit<Product, 'id'>;
            return {
              id: d.id,
              ...raw,
              price: roundMoney(Number(raw.price) || 0),
              cost:
                raw.cost !== undefined && raw.cost !== null
                  ? roundMoney(Number(raw.cost) || 0)
                  : undefined,
            };
          })
          .sort((a, b) => a.category.localeCompare(b.category, 'es') || a.name.localeCompare(b.name, 'es'));
        setProducts(list);
      },
      (err) => handleCollectionErrorRef.current(err, 'products'),
    );

    const unsubPosAccounts = onSnapshot(
      query(collection(db, 'posAccounts'), where('ownerId', '==', uid), limit(300)),
      (snap) => {
        const list: PosAccount[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<PosAccount, 'id'>) }))
          .sort((a, b) => {
            const at = a.updatedAt?.toMillis?.() ?? a.createdAt?.toMillis?.() ?? 0;
            const bt = b.updatedAt?.toMillis?.() ?? b.createdAt?.toMillis?.() ?? 0;
            return bt - at;
          });
        setPosAccounts(list);
      },
      (err) => handleCollectionErrorRef.current(err, 'posAccounts'),
    );

    const unsubQuotes = onSnapshot(
      query(collection(db, 'quotes'), where('ownerId', '==', uid), limit(150)),
      (snap) => {
        const list: QuoteRecord[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<QuoteRecord, 'id'>) }))
          .sort((a, b) => {
            if (b.date !== a.date) return b.date.localeCompare(a.date);
            const at = a.updatedAt?.toMillis?.() ?? a.createdAt?.toMillis?.() ?? 0;
            const bt = b.updatedAt?.toMillis?.() ?? b.createdAt?.toMillis?.() ?? 0;
            return bt - at;
          });
        setQuotes(list);
      },
      (err) => handleCollectionErrorRef.current(err, 'quotes'),
    );

    const unsubReceivables = onSnapshot(
      query(collection(db, 'receivables'), where('ownerId', '==', uid), limit(200)),
      (snap) => {
        const list: ReceivableRecord[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ReceivableRecord, 'id'>) }))
          .sort((a, b) => {
            const at = a.updatedAt?.toMillis?.() ?? a.createdAt?.toMillis?.() ?? 0;
            const bt = b.updatedAt?.toMillis?.() ?? b.createdAt?.toMillis?.() ?? 0;
            return bt - at;
          });
        setReceivables(list);
      },
      (err) => handleCollectionErrorRef.current(err, 'receivables'),
    );

    const unsubPrep = onSnapshot(
      query(collection(db, 'prepTickets'), where('ownerId', '==', uid), limit(150)),
      (snap) => {
        const list: PrepTicketRecord[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<PrepTicketRecord, 'id'>) }))
          .sort((a, b) => {
            const at = a.createdAt?.toMillis?.() ?? 0;
            const bt = b.createdAt?.toMillis?.() ?? 0;
            return bt - at;
          });
        setPrepTickets(list);
      },
      (err) => handleCollectionErrorRef.current(err, 'prepTickets'),
    );

    const unsubFloorTables = onSnapshot(
      query(collection(db, 'floorTables'), where('ownerId', '==', uid), limit(120)),
      (snap) => {
        const list: FloorTableRecord[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<FloorTableRecord, 'id'>) }))
          .sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }));
        setFloorTables(list);
      },
      (err) => handleCollectionErrorRef.current(err, 'floorTables'),
    );

    const unsubDeliveryOrders = onSnapshot(
      query(collection(db, 'deliveryOrders'), where('ownerId', '==', uid), limit(120)),
      (snap) => {
        const list: DeliveryOrderRecord[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<DeliveryOrderRecord, 'id'>) }))
          .sort((a, b) => {
            const at = a.createdAt?.toMillis?.() ?? 0;
            const bt = b.createdAt?.toMillis?.() ?? 0;
            return bt - at;
          });
        setDeliveryOrders(list);
      },
      (err) => handleCollectionErrorRef.current(err, 'deliveryOrders'),
    );

    return () => {
      unsubProducts();
      unsubPosAccounts();
      unsubQuotes();
      unsubReceivables();
      unsubPrep();
      unsubFloorTables();
      unsubDeliveryOrders();
    };
  }, [authReady, uid, isEmailVerified, verifiedTokenReady, unlockedBranchId, listenerRetryTick]);

  // 2C. Tier C (On-demand per module): reduces active listeners & RAM footprint by ~50% on 2–4 GB PCs
  const needsCatalogExtras =
    activeTab === 'pos' ||
    activeTab === 'cotizaciones' ||
    activeTab === 'creditos' ||
    activeTab === 'lealtad' ||
    activeTab === 'base';
  const needsInventoryCollections = activeTab === 'inventario';
  const needsAuditLogs = activeTab === 'base' || activeTab === 'estadisticas';
  const needsCfdiInvoices = activeTab === 'facturacion' || activeTab === 'preparacion';
  const needsPromotions = activeTab === 'pos' || activeTab === 'lealtad';
  const needsRefunds = activeTab === 'lealtad';
  const needsStaffAttendance = activeTab === 'personal';

  useEffect(() => {
    if (
      !authReady ||
      !uid ||
      !isEmailVerified ||
      !verifiedTokenReady ||
      !unlockedBranchId ||
      !needsCatalogExtras
    ) {
      return;
    }

    const unsubModGroups = onSnapshot(
      query(collection(db, 'modifierGroups'), where('ownerId', '==', uid), limit(60)),
      (snap) => {
        const list: ModifierGroup[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ModifierGroup, 'id'>) }))
          .sort((a, b) => a.name.localeCompare(b.name, 'es'));
        setModifierGroups(list);
      },
      (err) => handleCollectionErrorRef.current(err, 'modifierGroups'),
    );

    const unsubCustomers = onSnapshot(
      query(collection(db, 'customers'), where('ownerId', '==', uid), limit(500)),
      (snap) => {
        const list: CustomerRecord[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CustomerRecord, 'id'>) }))
          .sort((a, b) => a.name.localeCompare(b.name, 'es'));
        setCustomers(list);
      },
      (err) => handleCollectionErrorRef.current(err, 'customers'),
    );

    return () => {
      unsubModGroups();
      unsubCustomers();
    };
  }, [
    authReady,
    uid,
    isEmailVerified,
    verifiedTokenReady,
    unlockedBranchId,
    needsCatalogExtras,
    listenerRetryTick,
  ]);

  useEffect(() => {
    if (
      !authReady ||
      !uid ||
      !isEmailVerified ||
      !verifiedTokenReady ||
      !unlockedBranchId ||
      !needsInventoryCollections
    ) {
      return;
    }

    const unsubSuppliers = onSnapshot(
      query(collection(db, 'suppliers'), where('ownerId', '==', uid), limit(150)),
      (snap) => {
        const list: SupplierRecord[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<SupplierRecord, 'id'>) }))
          .sort((a, b) => a.name.localeCompare(b.name, 'es'));
        setSuppliers(list);
      },
      (err) => handleCollectionErrorRef.current(err, 'suppliers'),
    );

    const unsubInvMov = onSnapshot(
      query(collection(db, 'inventoryMovements'), where('ownerId', '==', uid), limit(300)),
      (snap) => {
        const list: InventoryMovementRecord[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<InventoryMovementRecord, 'id'>) }))
          .sort((a, b) => {
            const at = a.createdAt?.toMillis?.() ?? 0;
            const bt = b.createdAt?.toMillis?.() ?? 0;
            return bt - at;
          });
        setInventoryMovements(list);
      },
      (err) => handleCollectionErrorRef.current(err, 'inventoryMovements'),
    );

    const unsubPurchaseOrders = onSnapshot(
      query(collection(db, 'purchaseOrders'), where('ownerId', '==', uid), limit(60)),
      (snap) => {
        const list: PurchaseOrderRecord[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<PurchaseOrderRecord, 'id'>) }))
          .sort((a, b) => {
            if (b.date !== a.date) return b.date.localeCompare(a.date);
            const at = a.createdAt?.toMillis?.() ?? 0;
            const bt = b.createdAt?.toMillis?.() ?? 0;
            return bt - at;
          });
        setPurchaseOrders(list);
      },
      (err) => handleCollectionErrorRef.current(err, 'purchaseOrders'),
    );

    return () => {
      unsubSuppliers();
      unsubInvMov();
      unsubPurchaseOrders();
    };
  }, [
    authReady,
    uid,
    isEmailVerified,
    verifiedTokenReady,
    unlockedBranchId,
    needsInventoryCollections,
    listenerRetryTick,
  ]);

  useEffect(() => {
    if (
      !authReady ||
      !uid ||
      !isEmailVerified ||
      !verifiedTokenReady ||
      !unlockedBranchId ||
      !needsAuditLogs
    ) {
      return;
    }

    const unsubAudit = onSnapshot(
      query(collection(db, 'auditLogs'), where('ownerId', '==', uid), limit(200)),
      (snap) => {
        const list: AuditLogRecord[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLogRecord, 'id'>) }))
          .sort((a, b) => {
            const at = a.createdAt?.toMillis?.() ?? 0;
            const bt = b.createdAt?.toMillis?.() ?? 0;
            return bt - at;
          });
        setAuditLogs(list);
      },
      (err) => handleCollectionErrorRef.current(err, 'auditLogs'),
    );

    return () => unsubAudit();
  }, [
    authReady,
    uid,
    isEmailVerified,
    verifiedTokenReady,
    unlockedBranchId,
    needsAuditLogs,
    listenerRetryTick,
  ]);

  useEffect(() => {
    if (
      !authReady ||
      !uid ||
      !isEmailVerified ||
      !verifiedTokenReady ||
      !unlockedBranchId ||
      !needsCfdiInvoices
    ) {
      return;
    }

    const unsubCfdi = onSnapshot(
      query(collection(db, 'cfdiInvoices'), where('ownerId', '==', uid), limit(150)),
      (snap) => {
        const list: CfdiInvoiceRecord[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CfdiInvoiceRecord, 'id'>) }))
          .sort((a, b) => {
            if (b.date !== a.date) return b.date.localeCompare(a.date);
            const at = a.createdAt?.toMillis?.() ?? 0;
            const bt = b.createdAt?.toMillis?.() ?? 0;
            return bt - at;
          });
        setCfdiInvoices(list);
      },
      (err) => handleCollectionErrorRef.current(err, 'cfdiInvoices'),
    );

    return () => unsubCfdi();
  }, [
    authReady,
    uid,
    isEmailVerified,
    verifiedTokenReady,
    unlockedBranchId,
    needsCfdiInvoices,
    listenerRetryTick,
  ]);

  // 2D. Extended Tier C listeners (Promotions, Refunds, Attendance & Tips) — mounted ONLY when needed
  useEffect(() => {
    if (
      !authReady ||
      !uid ||
      !isEmailVerified ||
      !verifiedTokenReady ||
      !unlockedBranchId ||
      !needsPromotions
    ) {
      return;
    }
    const unsubPromos = onSnapshot(
      query(collection(db, 'promotions'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        const list: PromotionRecord[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<PromotionRecord, 'id'>) }))
          .sort((a, b) => a.name.localeCompare(b.name, 'es'));
        setPromotions(list);
      },
      (err) => handleCollectionErrorRef.current(err, 'promotions'),
    );
    return () => unsubPromos();
  }, [
    authReady,
    uid,
    isEmailVerified,
    verifiedTokenReady,
    unlockedBranchId,
    needsPromotions,
    listenerRetryTick,
  ]);

  useEffect(() => {
    if (
      !authReady ||
      !uid ||
      !isEmailVerified ||
      !verifiedTokenReady ||
      !unlockedBranchId ||
      !needsRefunds
    ) {
      return;
    }
    const unsubRefunds = onSnapshot(
      query(collection(db, 'refunds'), where('ownerId', '==', uid), limit(60)),
      (snap) => {
        const list: RefundRecord[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<RefundRecord, 'id'>) }))
          .sort((a, b) => {
            if (b.date !== a.date) return b.date.localeCompare(a.date);
            const at = a.createdAt?.toMillis?.() ?? 0;
            const bt = b.createdAt?.toMillis?.() ?? 0;
            return bt - at;
          });
        setRefunds(list);
      },
      (err) => handleCollectionErrorRef.current(err, 'refunds'),
    );
    return () => unsubRefunds();
  }, [
    authReady,
    uid,
    isEmailVerified,
    verifiedTokenReady,
    unlockedBranchId,
    needsRefunds,
    listenerRetryTick,
  ]);

  useEffect(() => {
    if (
      !authReady ||
      !uid ||
      !isEmailVerified ||
      !verifiedTokenReady ||
      !unlockedBranchId ||
      !needsStaffAttendance
    ) {
      return;
    }
    const unsubAtt = onSnapshot(
      query(collection(db, 'attendanceLogs'), where('ownerId', '==', uid), limit(200)),
      (snap) => {
        const list: AttendanceRecord[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<AttendanceRecord, 'id'>) }))
          .sort((a, b) => {
            if (b.date !== a.date) return b.date.localeCompare(a.date);
            const at = a.createdAt?.toMillis?.() ?? 0;
            const bt = b.createdAt?.toMillis?.() ?? 0;
            return bt - at;
          });
        setAttendanceLogs(list);
      },
      (err) => handleCollectionErrorRef.current(err, 'attendanceLogs'),
    );

    const unsubTips = onSnapshot(
      query(collection(db, 'tipCommissions'), where('ownerId', '==', uid), limit(100)),
      (snap) => {
        const list: TipCommissionRecord[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<TipCommissionRecord, 'id'>) }))
          .sort((a, b) => {
            if (b.date !== a.date) return b.date.localeCompare(a.date);
            const at = a.createdAt?.toMillis?.() ?? 0;
            const bt = b.createdAt?.toMillis?.() ?? 0;
            return bt - at;
          });
        setTipCommissions(list);
      },
      (err) => handleCollectionErrorRef.current(err, 'tipCommissions'),
    );

    return () => {
      unsubAtt();
      unsubTips();
    };
  }, [
    authReady,
    uid,
    isEmailVerified,
    verifiedTokenReady,
    unlockedBranchId,
    needsStaffAttendance,
    listenerRetryTick,
  ]);

  // 2E. Cross-device live movement notifications listener (receives events ONLY from OTHER open devices)
  useEffect(() => {
    if (
      !authReady ||
      !uid ||
      !isEmailVerified ||
      !verifiedTokenReady ||
      !unlockedBranchId ||
      !preferences.notificationSettings.remoteDevicesEnabled
    ) {
      liveEventsPrimedRef.current = false;
      return;
    }

    liveEventsPrimedRef.current = false;
    liveEventsSessionStartRef.current = Date.now();
    const myDeviceId = extService.getCurrentDeviceId();

    const unsubLive = onSnapshot(
      query(collection(db, 'liveEvents'), where('ownerId', '==', uid), limit(30)),
      (snap) => {
        if (!liveEventsPrimedRef.current) {
          for (const d of snap.docs) {
            seenLiveEventIdsRef.current.add(d.id);
          }
          liveEventsPrimedRef.current = true;
          return;
        }

        const notifSettings = preferencesRef.current.notificationSettings;
        if (!notifSettings.remoteDevicesEnabled) return;

        for (const change of snap.docChanges()) {
          if (change.type !== 'added') continue;
          const docId = change.doc.id;
          if (seenLiveEventIdsRef.current.has(docId)) continue;
          seenLiveEventIdsRef.current.add(docId);

          const evt = change.doc.data() as Omit<LiveEventRecord, 'id'>;
          // Never notify on the same device that originated the movement
          if (evt.sourceDeviceId === myDeviceId) continue;
          // Scope strictly to the active branch
          if (evt.branchId !== unlockedBranchId && evt.branchId !== 'all') continue;
          // Ignore stale events created before this session opened
          if (
            typeof evt.createdAtMs === 'number' &&
            evt.createdAtMs < liveEventsSessionStartRef.current - 5000
          ) {
            continue;
          }
          // Honor individual category toggle in Settings
          if (notifSettings.categories[evt.category] === false) continue;

          const toastKind: AppNotificationKind =
            evt.category === 'pos_sale' ? 'pos' : evt.kind;
          const originTag = evt.sourceDeviceLabel
            ? `${evt.actorName} · ${evt.sourceDeviceLabel}`
            : evt.actorName;
          pushNotification(toastKind, evt.title, `${evt.message} (${originTag})`, {
            amount: evt.amount > 0 ? evt.amount : undefined,
            playSound: true,
          });
        }

        // Keep seen IDs set bounded for low-RAM PCs
        if (seenLiveEventIdsRef.current.size > 160) {
          const recent = Array.from(seenLiveEventIdsRef.current).slice(-80);
          seenLiveEventIdsRef.current = new Set(recent);
        }
      },
      (err) => handleCollectionErrorRef.current(err, 'liveEvents'),
    );

    return () => {
      unsubLive();
      liveEventsPrimedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    authReady,
    uid,
    isEmailVerified,
    verifiedTokenReady,
    unlockedBranchId,
    preferences.notificationSettings.remoteDevicesEnabled,
    listenerRetryTick,
  ]);


  // 2F. Real-time SecuritySettings sync (owner master password & per-role/per-employee tile permissions)
  useEffect(() => {
    if (!authReady || !uid || !isEmailVerified || !verifiedTokenReady) {
      setSecuritySettings(createDefaultSecuritySettings(''));
      return;
    }

    const unsubSec = onSnapshot(
      doc(db, 'securitySettings', uid),
      (snap) => {
        if (snap.exists()) {
          setSecuritySettings(
            parseSecuritySettingsRaw(uid, snap.data() as Record<string, unknown>),
          );
        } else {
          setSecuritySettings(createDefaultSecuritySettings(uid));
        }
      },
      (err) => handleCollectionErrorRef.current(err, `securitySettings/${uid}`),
    );

    return () => unsubSec();
  }, [authReady, uid, isEmailVerified, verifiedTokenReady, listenerRetryTick]);

  // Restore saved active operator session per account and keep synced with live employee records
  useEffect(() => {
    if (!uid) return;
    try {
      const raw = sessionStorage.getItem(`bizu_active_operator_v1_${uid}`);
      if (raw) {
        const parsed = JSON.parse(raw) as ActiveOperatorSession;
        if (parsed && (parsed.type === 'owner' || parsed.type === 'employee')) {
          setActiveOperatorSession(parsed);
          return;
        }
      }
    } catch {
      // ignore storage errors
    }
    const fallbackOwnerName =
      user?.displayName?.trim() || user?.email?.split('@')[0] || 'Dueño';
    setActiveOperatorSession({
      type: 'owner',
      name: fallbackOwnerName,
      role: 'dueno',
    });
  }, [uid, user?.displayName, user?.email]);

  // Keep active employee session role/name updated if owner changes them in real time
  useEffect(() => {
    if (activeOperatorSession.type !== 'employee' || !activeOperatorSession.employeeId) return;
    const match = employees.find((e) => e.id === activeOperatorSession.employeeId);
    if (!match) return;
    const nextRole: OperatorRole = match.accessRole ?? 'cajero';
    if (!match.active) {
      // Deactivated employee -> return to owner login prompt
      setOperatorModalState({ open: true, mandatory: true, defaultTarget: 'owner' });
      return;
    }
    if (match.name !== activeOperatorSession.name || nextRole !== activeOperatorSession.role) {
      const updated: ActiveOperatorSession = {
        type: 'employee',
        employeeId: match.id,
        name: match.name,
        role: nextRole,
      };
      setActiveOperatorSession(updated);
      if (uid) {
        try {
          sessionStorage.setItem(`bizu_active_operator_v1_${uid}`, JSON.stringify(updated));
        } catch {
          // ignore
        }
      }
    }
  }, [employees, activeOperatorSession, uid]);

  function handleRestrictedAccess(key: HomePermissionKey, customLabel?: string) {
    const label = customLabel || getHomePermissionLabel(key);
    pushNotification(
      'alerta',
      'Acceso restringido',
      `${activeOperatorSession.name} no tiene permiso para abrir "${label}". Cambia de usuario o solicita acceso al Dueño.`,
      { playSound: true },
    );
  }

  function handleSelectSectionGuarded(section: WorkspaceSectionId) {
    if (resolvedPermissions[section] === false) {
      handleRestrictedAccess(section);
      return;
    }
    setActiveTab(section);
  }

  function handleSelectOperatorSession(session: ActiveOperatorSession) {
    setActiveOperatorSession(session);
    if (uid) {
      try {
        sessionStorage.setItem(`bizu_active_operator_v1_${uid}`, JSON.stringify(session));
      } catch {
        // ignore
      }
    }
    setPreferences((prev) => ({
      ...prev,
      operatorRole: session.role,
      activeOperatorName: session.name,
    }));
    const nextPerms = resolveOperatorPermissions(session, securitySettings, employees);
    if (activeTab !== 'menu' && nextPerms[activeTab as HomePermissionKey] === false) {
      setActiveTab('menu');
    }
    pushNotification(
      'info',
      'Usuario activo actualizado',
      `Operando ahora como ${session.name}.`,
    );
  }

  async function handleChangeOwnPassword(params: {
    target: 'owner' | 'employee';
    employee?: Employee;
    currentPassword: string;
    newPassword: string;
  }) {
    if (!uid) throw new Error('Sesión no autenticada.');
    if (params.target === 'owner') {
      if (securitySettings.ownerPasscodeSalt && securitySettings.ownerPasscodeHash) {
        const ok = await verifyBranchPasscode(
          params.currentPassword,
          securitySettings.ownerPasscodeSalt,
          securitySettings.ownerPasscodeHash,
        );
        if (!ok) {
          throw new Error('La contraseña actual del Dueño es incorrecta.');
        }
      }
      await extService.saveSecuritySettings(uid, securitySettings, {
        newOwnerPasscode: params.newPassword,
      });
      return;
    }

    const emp = params.employee;
    if (!emp) throw new Error('No se encontró el perfil del empleado.');
    if (emp.pinSalt && emp.pinHash) {
      const ok = await verifyBranchPasscode(params.currentPassword, emp.pinSalt, emp.pinHash);
      if (!ok) {
        throw new Error('La contraseña actual es incorrecta.');
      }
    }
    await bizuService.updateEmployee(emp, { pin: params.newPassword });
  }

  const activeBranch = useMemo(
    () => branches.find((b) => b.id === unlockedBranchId && b.active) ?? null,
    [branches, unlockedBranchId],
  );

  // Scope cuts to the currently unlocked branch
  const branchCuts = useMemo(() => {
    if (!activeBranch) return [];
    return cuts.filter((c) => c.branchId === activeBranch.id);
  }, [cuts, activeBranch]);

  // Single active open shift for the unlocked branch (strictly 1 open shift at a time)
  const openBranchCut = useMemo(
    () => branchCuts.find((c) => c.status === 'abierto') ?? null,
    [branchCuts],
  );

  async function createValidatedDailyCut(params: {
    date: string;
    branchId: string;
    branchName: string;
    shift1Manager: string;
    shift2Manager: string;
    shift1OpeningFund: number;
    shift2OpeningFund: number;
  }): Promise<string> {
    if (!uid) throw new Error('Sesión no autenticada.');
    const existingOpen = branchCuts.find((c) => c.status === 'abierto');
    if (existingOpen) {
      const msg = `Ya existe un turno abierto (${formatDateShortEs(existingOpen.date)}). Debes cerrar la caja actual antes de abrir un nuevo turno.`;
      pushNotification('alerta', 'Ya existe un turno abierto', msg, { playSound: true });
      throw new Error(msg);
    }
    const existingSameDate = branchCuts.find((c) => c.date === params.date);
    if (existingSameDate) {
      const msg = `Ya existe un turno registrado para el ${formatDateShortEs(params.date)}. Solo se permite un turno por día.`;
      pushNotification('alerta', 'Solo un turno por día', msg, { playSound: true });
      throw new Error(msg);
    }
    const newCutId = await bizuService.createDailyCut(uid, params);
    pendingCreatedCutIdRef.current = newCutId;
    setSelectedCutId(newCutId);
    if (preferences.autoOpenDrawerOnShiftOpen) {
      void printerRouterService.kickCashDrawer(preferences).catch(() => {
        // Non-blocking RJ11 pulse on shift open
      });
    }
    notifyOtherDevices(
      'shift_cut',
      'cuenta',
      'Caja del día abierta',
      `${params.branchName} · ${params.date}`,
    );
    return newCutId;
  }

  function ensureCanReopenCut(cutId: string): boolean {
    const otherOpen = branchCuts.find((c) => c.status === 'abierto' && c.id !== cutId);
    if (otherOpen) {
      pushNotification(
        'alerta',
        'Ya existe un turno abierto',
        `La caja del ${formatDateShortEs(otherOpen.date)} sigue abierta. Ciérrala antes de reabrir otra jornada.`,
        { playSound: true },
      );
      return false;
    }
    return true;
  }

  function handleHomeOpenShift() {
    if (resolvedPermissions.open_close_shift === false) {
      handleRestrictedAccess('open_close_shift', 'Abrir Caja del Día');
      return;
    }
    if (openBranchCut) {
      pushNotification(
        'alerta',
        'Ya existe un turno abierto',
        `La caja del ${formatDateShortEs(openBranchCut.date)} sigue abierta. Solo se permite un turno abierto por día; ciérrala primero si deseas abrir otro.`,
        { playSound: true },
      );
      return;
    }
    const todayIso = getTodayIsoDate();
    const todayClosed = branchCuts.find((c) => c.date === todayIso);
    if (todayClosed) {
      pushNotification(
        'alerta',
        'Turno del día ya registrado',
        `El turno de hoy (${formatDateShortEs(todayIso)}) ya fue cerrado. Solo se permite un turno por día.`,
        { playSound: true },
      );
      if (resolvedPermissions.historial !== false) {
        setActiveTab('historial');
      }
      return;
    }
    setActiveTab('historial');
  }

  function handleHomeCloseShift() {
    if (resolvedPermissions.open_close_shift === false) {
      handleRestrictedAccess('open_close_shift', 'Cerrar Caja');
      return;
    }
    if (!openBranchCut) {
      pushNotification(
        'alerta',
        'No hay ningún turno abierto',
        'Actualmente no hay ninguna caja abierta para cerrar. Abre primero la caja del día.',
        { playSound: true },
      );
      return;
    }
    pendingCreatedCutIdRef.current = null;
    setSelectedCutId(openBranchCut.id);
    setActiveTab('cierre');
  }

  // Keep selectedCutId synchronized with the unlocked branch's cuts (prefer open cut first)
  useEffect(() => {
    setSelectedCutId((prev) => {
      if (prev && branchCuts.some((c) => c.id === prev)) {
        if (pendingCreatedCutIdRef.current === prev) {
          pendingCreatedCutIdRef.current = null;
        }
        return prev;
      }
      if (prev && pendingCreatedCutIdRef.current === prev) {
        return prev;
      }
      const openCut = branchCuts.find((c) => c.status === 'abierto');
      return openCut?.id ?? branchCuts[0]?.id ?? null;
    });
  }, [branchCuts]);

  // Show "Iniciar Jornada" (historial) first on app launch / branch entry if no open jornada exists
  useEffect(() => {
    if (!dataLoaded || !activeBranch) return;
    if (initialShiftGateHandledRef.current === activeBranch.id) return;
    initialShiftGateHandledRef.current = activeBranch.id;
    const hasOpenJornada = branchCuts.some((c) => c.status === 'abierto');
    if (!hasOpenJornada && resolvedPermissions.open_close_shift !== false) {
      setActiveTab('historial');
    }
  }, [dataLoaded, activeBranch, branchCuts, resolvedPermissions.open_close_shift]);

  // 3. Selected DailyCut subcollections live sync
  useEffect(() => {
    // Always clear previous cut's subcollections immediately so stale data never flashes on cut switch
    setOrders([]);
    setExpenses([]);
    setMovements([]);

    if (
      !authReady ||
      !uid ||
      !isEmailVerified ||
      !verifiedTokenReady ||
      !activeBranch ||
      !selectedCutId
    ) {
      return;
    }

    const ordersPath = `dailyCuts/${selectedCutId}/orders`;
    const expensesPath = `dailyCuts/${selectedCutId}/expenses`;
    const movementsPath = `dailyCuts/${selectedCutId}/cashMovements`;

    const unsubOrders = onSnapshot(
      query(collection(db, 'dailyCuts', selectedCutId, 'orders'), where('ownerId', '==', uid), limit(1000)),
      (snap) => {
        const list: OrderRecord[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<OrderRecord, 'id'>) }))
          .sort((a, b) => {
            const at = a.createdAt?.toMillis?.() ?? 0;
            const bt = b.createdAt?.toMillis?.() ?? 0;
            return bt - at;
          });
        setOrders(list);
      },
      (err) => handleCollectionErrorRef.current(err, ordersPath),
    );

    const unsubExpenses = onSnapshot(
      query(collection(db, 'dailyCuts', selectedCutId, 'expenses'), where('ownerId', '==', uid), limit(250)),
      (snap) => {
        const list: ExpenseRecord[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ExpenseRecord, 'id'>) }))
          .sort((a, b) => {
            const at = a.createdAt?.toMillis?.() ?? 0;
            const bt = b.createdAt?.toMillis?.() ?? 0;
            return bt - at;
          });
        setExpenses(list);
      },
      (err) => handleCollectionErrorRef.current(err, expensesPath),
    );

    const unsubMovements = onSnapshot(
      query(
        collection(db, 'dailyCuts', selectedCutId, 'cashMovements'),
        where('ownerId', '==', uid),
        limit(250),
      ),
      (snap) => {
        const list: CashMovementRecord[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CashMovementRecord, 'id'>) }))
          .sort((a, b) => {
            const at = a.createdAt?.toMillis?.() ?? 0;
            const bt = b.createdAt?.toMillis?.() ?? 0;
            return bt - at;
          });
        setMovements(list);
      },
      (err) => handleCollectionErrorRef.current(err, movementsPath),
    );

    return () => {
      unsubOrders();
      unsubExpenses();
      unsubMovements();
    };
  }, [authReady, uid, isEmailVerified, verifiedTokenReady, activeBranch, selectedCutId]);

  // Auto-sync editable BizuApp-BaseDeDatos.txt in Electron using in-memory state (0 extra Firestore reads!)
  useEffect(() => {
    if (
      !window.bizuDesktop?.isDesktop ||
      !dataLoaded ||
      !uid ||
      !isEmailVerified ||
      !verifiedTokenReady
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      try {
        const txt = serializeDatabaseToTxt({
          accountEmail: user?.email ?? '',
          exportedAt: new Date().toLocaleString('es-MX'),
          branches,
          employees,
          products,
          customers,
          dailyCuts: cuts.map((c) =>
            c.id === selectedCutId
              ? { ...c, orders, expenses, cashMovements: movements }
              : c,
          ),
        });
        void window.bizuDesktop?.writeTxtDb(txt).catch(() => {
          // Non-blocking background sync
        });
      } catch {
        // Non-blocking background sync
      }
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [
    dataLoaded,
    uid,
    isEmailVerified,
    verifiedTokenReady,
    user?.email,
    branches,
    employees,
    products,
    customers,
    cuts,
    selectedCutId,
    orders,
    expenses,
    movements,
  ]);

  const activeCut = useMemo(
    () => branchCuts.find((c) => c.id === selectedCutId) ?? null,
    [branchCuts, selectedCutId],
  );

  const daySummary = useMemo(() => {
    if (!activeCut) return null;
    return computeDaySummary(activeCut, orders, expenses, movements);
  }, [activeCut, orders, expenses, movements]);

  const liveActiveCutDataset = useMemo<bizuService.CutDataset | null>(() => {
    if (!activeCut || !daySummary) return null;
    return {
      cut: activeCut,
      orders,
      expenses,
      movements,
      summary: daySummary,
    };
  }, [activeCut, orders, expenses, movements, daySummary]);

  const branchPosAccounts = useMemo(() => {
    if (!activeBranch) return [];
    return posAccounts.filter((a) => a.branchId === activeBranch.id);
  }, [posAccounts, activeBranch]);

  const branchQuotes = useMemo(() => {
    if (!activeBranch) return [];
    return quotes.filter((q) => q.branchId === activeBranch.id || q.branchId === 'all');
  }, [quotes, activeBranch]);

  const branchReceivables = useMemo(() => {
    if (!activeBranch) return [];
    return receivables.filter((r) => r.branchId === activeBranch.id || r.branchId === 'all');
  }, [receivables, activeBranch]);

  const branchSuppliers = useMemo(() => {
    if (!activeBranch) return [];
    return suppliers.filter((s) => s.branchId === activeBranch.id || s.branchId === 'all');
  }, [suppliers, activeBranch]);

  const branchInventoryMovements = useMemo(() => {
    if (!activeBranch) return [];
    return inventoryMovements.filter((m) => m.branchId === activeBranch.id || m.branchId === 'all');
  }, [inventoryMovements, activeBranch]);

  const branchPrepTickets = useMemo(() => {
    if (!activeBranch) return [];
    return prepTickets.filter((t) => t.branchId === activeBranch.id || t.branchId === 'all');
  }, [prepTickets, activeBranch]);

  const branchFloorTables = useMemo(() => {
    if (!activeBranch) return [];
    return floorTables.filter((t) => t.branchId === activeBranch.id || t.branchId === 'all');
  }, [floorTables, activeBranch]);

  const occupiedTablesCount = useMemo(
    () =>
      branchFloorTables.filter((t) => t.status === 'ocupada' || t.status === 'cuenta_pedida')
        .length,
    [branchFloorTables],
  );

  const branchDeliveryOrders = useMemo(() => {
    if (!activeBranch) return [];
    return deliveryOrders.filter((d) => d.branchId === activeBranch.id || d.branchId === 'all');
  }, [deliveryOrders, activeBranch]);

  const pendingDeliveryCount = useMemo(
    () => branchDeliveryOrders.filter((d) => d.status === 'entrante').length,
    [branchDeliveryOrders],
  );

  const branchAuditLogs = useMemo(() => {
    if (!activeBranch) return [];
    return auditLogs.filter((a) => a.branchId === activeBranch.id || a.branchId === 'all');
  }, [auditLogs, activeBranch]);

  const branchCfdiInvoices = useMemo(() => {
    if (!activeBranch) return [];
    return cfdiInvoices.filter((c) => c.branchId === activeBranch.id || c.branchId === 'all');
  }, [cfdiInvoices, activeBranch]);

  const openAccountsCount = useMemo(
    () => branchPosAccounts.filter((a) => a.status === 'abierta').length,
    [branchPosAccounts],
  );

  const pendingPrepCount = useMemo(
    () =>
      branchPrepTickets.filter((t) => t.status === 'pendiente' || t.status === 'preparando').length,
    [branchPrepTickets],
  );

  const pendingCfdiCount = useMemo(
    () => branchCfdiInvoices.filter((inv) => inv.status === 'pendiente').length,
    [branchCfdiInvoices],
  );

  const pendingReceivablesCount = useMemo(
    () =>
      branchReceivables.filter((r) => r.status === 'pendiente' || r.status === 'parcial').length,
    [branchReceivables],
  );

  const lowStockCount = useMemo(() => {
    if (!activeBranch) return 0;
    return products.filter(
      (p) =>
        p.active &&
        p.trackStock &&
        (p.branchId === 'all' || p.branchId === activeBranch.id) &&
        (p.stock ?? 0) <= (p.minStock ?? 0),
    ).length;
  }, [products, activeBranch]);

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const activeOperatorName = useMemo(
    () => preferences.activeOperatorName?.trim() || resolvedDisplayName || 'Operador',
    [preferences.activeOperatorName, resolvedDisplayName],
  );

  const operatorRoleLabel = useMemo(
    () => getSessionRoleDisplayName(activeOperatorSession, securitySettings, employees),
    [activeOperatorSession, securitySettings, employees],
  );

  function logAudit(
    action: AuditActionType,
    detail: string,
    options?: {
      amount?: number;
      authorizedBy?: string;
      authorizerRole?: '' | OperatorRole;
      reason?: string;
      referenceFolio?: string;
    },
  ) {
    if (!uid || !activeBranch) return;
    void bizuService
      .createAuditLog(uid, {
        branchId: activeBranch.id,
        date: activeCut?.date || getTodayIsoDate(),
        time: getCurrentHHMM(),
        actorName: activeOperatorName,
        actorRole: activeOperatorSession.role || preferences.operatorRole,
        authorizedBy: options?.authorizedBy ?? '',
        authorizerRole: options?.authorizerRole ?? '',
        reason: options?.reason ?? '',
        referenceFolio: options?.referenceFolio ?? '',
        action,
        detail,
        amount: options?.amount ?? 0,
      })
      .catch(() => {
        // Non-blocking audit record
      });
  }

  function requestPinAuthorization(
    actionLabel: string,
    requiredMinRole: 'encargado' | 'dueno',
    meta?: {
      sensitiveKey?: SensitiveActionKey;
      affectedAmount?: number;
      referenceFolio?: string;
    },
  ): Promise<PinAuthApproval | null> {
    const autoApproval: PinAuthApproval = {
      id: activeOperatorSession.employeeId || 'owner',
      name: activeOperatorName,
      role: activeOperatorSession.role || preferences.operatorRole,
      reason: 'Autorización directa',
    };
    if (!preferences.requirePinForSensitiveActions) {
      return Promise.resolve(autoApproval);
    }
    if (meta?.sensitiveKey && preferences.antifraudActions[meta.sensitiveKey] === false) {
      return Promise.resolve(autoApproval);
    }
    const roleWeight: Record<OperatorRole, number> = { cajero: 1, encargado: 2, dueno: 3 };
    const hasConfiguredEligible =
      Boolean(securitySettings.ownerPasscodeHash && securitySettings.ownerPasscodeSalt) ||
      employees.some(
        (e) =>
          e.active &&
          Boolean(e.pinHash && e.pinSalt) &&
          roleWeight[e.accessRole ?? 'cajero'] >= roleWeight[requiredMinRole],
      );
    if (!hasConfiguredEligible) {
      return Promise.resolve(autoApproval);
    }
    return new Promise<PinAuthApproval | null>((resolve) => {
      setPinAuthState({
        request: {
          actionLabel,
          requiredMinRole,
          sensitiveKey: meta?.sensitiveKey,
          requireReason: true,
          affectedAmount: meta?.affectedAmount,
          referenceFolio: meta?.referenceFolio,
        },
        resolve,
      });
    });
  }

  // Trigger a one-time notification when active shift crosses the configured cash cap
  useEffect(() => {
    if (!activeCut || activeCut.status !== 'abierto' || !daySummary) return;
    if (!preferences.cashAlertEnabled || preferences.cashAlertThreshold <= 0) return;
    const expected =
      activeShift === '1' ? daySummary.shift1.expectedCash : daySummary.shift2.expectedCash;
    const key = `${activeCut.id}_${activeShift}_${preferences.cashAlertThreshold}`;
    if (expected >= preferences.cashAlertThreshold) {
      if (lastCashAlertNotifKeyRef.current !== key) {
        lastCashAlertNotifKeyRef.current = key;
        pushNotification(
          'alerta',
          `Tope de efectivo alcanzado (Turno ${activeShift})`,
          `Hay ${formatCurrency(expected)} en caja (límite ${formatCurrency(preferences.cashAlertThreshold)}). Conviene hacer un retiro parcial.`,
          { amount: expected, playSound: true },
        );
      }
    } else if (lastCashAlertNotifKeyRef.current === key) {
      lastCashAlertNotifKeyRef.current = '';
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeCut?.id,
    activeCut?.status,
    activeShift,
    daySummary?.shift1.expectedCash,
    daySummary?.shift2.expectedCash,
    preferences.cashAlertEnabled,
    preferences.cashAlertThreshold,
  ]);

  function triggerThermalPrint(onAfterPrint?: () => void) {
    const runDesktopSilent =
      preferences.silentPrintDesktopEnabled &&
      Boolean(window.bizuDesktop?.isDesktop && window.bizuDesktop.silentPrint);

    if (runDesktopSilent && window.bizuDesktop?.silentPrint) {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          void window.bizuDesktop!
            .silentPrint!()
            .catch(() => {
              window.print();
            })
            .finally(() => {
              onAfterPrint?.();
            });
        });
      });
      return;
    }

    if (onAfterPrint) {
      const cleanup = () => {
        onAfterPrint();
        window.removeEventListener('afterprint', cleanup);
      };
      window.addEventListener('afterprint', cleanup);
    }
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        window.print();
      });
    });
  }

  function handlePrintTicket() {
    setPrepTicketToPrint(null);
    setQuoteToPrint(null);
    setCustomerReceiptToPrint(null);
    setCutTicketScopeToPrint('day');
    triggerThermalPrint();
  }

  function handlePrintShift1CheckpointTicket() {
    setPrepTicketToPrint(null);
    setQuoteToPrint(null);
    setCustomerReceiptToPrint(null);
    setCutTicketScopeToPrint('shift1');
    triggerThermalPrint(() => setCutTicketScopeToPrint('day'));
  }

  function handlePrintCustomerReceipt(receipt: CustomerReceiptData) {
    setPrepTicketToPrint(null);
    setQuoteToPrint(null);
    const openDrawerFlag = preferences.autoOpenCashDrawer && !receipt.isPrecheck;
    void printerRouterService
      .printCustomerTicketViaRouter({
        preferences,
        businessName: preferences.businessName || 'POS & Data',
        branchName: activeBranch?.name ?? receipt.branchName,
        receipt,
        ticketWidth,
        openDrawer: openDrawerFlag,
      })
      .then((handledByRouter) => {
        if (handledByRouter) return;
        if (preferences.directEscPosEnabled) {
          return printReceiptDirectOrSilent(
            preferences.businessName || 'POS & Data',
            activeBranch?.name ?? receipt.branchName,
            receipt,
            ticketWidth,
            {
              directEscPosEnabled: preferences.directEscPosEnabled,
              silentDesktopEnabled: preferences.silentPrintDesktopEnabled,
              openDrawer: openDrawerFlag,
            },
          ).then((handledDirect) => {
            if (!handledDirect) {
              setCustomerReceiptToPrint(receipt);
              triggerThermalPrint(() => setCustomerReceiptToPrint(null));
            }
          });
        }
        setCustomerReceiptToPrint(receipt);
        triggerThermalPrint(() => setCustomerReceiptToPrint(null));
      })
      .catch(() => {
        setCustomerReceiptToPrint(receipt);
        triggerThermalPrint(() => setCustomerReceiptToPrint(null));
      });
  }

  async function handleOpenCashDrawer() {
    const approval = await requestPinAuthorization(
      'Abrir cajón de dinero sin venta',
      'encargado',
      { sensitiveKey: 'abrir_cajon_sin_venta' },
    );
    if (!approval) return;
    const res = await printerRouterService.kickCashDrawer(preferences);
    logAudit('abrir_cajon_sin_venta', 'Apertura manual de cajón de dinero sin venta', {
      authorizedBy: approval.name,
      authorizerRole: approval.role,
      reason: approval.reason,
    });
    pushNotification(
      res.ok ? 'cuenta' : 'alerta',
      res.ok ? 'Cajón de dinero abierto' : 'Cajón no conectado',
      res.message,
      { playSound: res.ok },
    );
  }

  function handlePrintQuoteTicket(quote: QuotePreviewPayload) {
    setPrepTicketToPrint(null);
    setCustomerReceiptToPrint(null);
    setQuoteToPrint(quote);
    triggerThermalPrint(() => setQuoteToPrint(null));
  }

  function handlePrintPrepTicket(ticket: PrepTicketRecord) {
    setQuoteToPrint(null);
    setCustomerReceiptToPrint(null);
    setPrepTicketToPrint(ticket);
    triggerThermalPrint(() => setPrepTicketToPrint(null));
  }

  function handleUnlockBranch(branchId: string, options?: { stayOnCurrentTab?: boolean }) {
    const isChangingBranch = branchId !== unlockedBranchId;
    setBranchLockNotice(null);
    setAutoLockSecondsLeft(null);
    setReturnableBranchId(null);
    setLinkedBranchId(null);
    pendingCreatedCutIdRef.current = null;
    if (isChangingBranch) {
      setSelectedCutId(null);
      setOrders([]);
      setExpenses([]);
      setMovements([]);
    }
    initialShiftGateHandledRef.current = options?.stayOnCurrentTab ? branchId : null;
    setUnlockedBranchId(branchId);
    if (!options?.stayOnCurrentTab) {
      setActiveTab('menu');
    }
    if (uid) {
      try {
        sessionStorage.setItem(`${UNLOCKED_BRANCH_PREFIX}${uid}`, branchId);
      } catch {
        // ignore
      }
    }
    // Remove ?branch= query parameter from URL cleanly after unlocking
    try {
      if (window.location.search.includes('branch=')) {
        window.history.replaceState({}, '', window.location.pathname);
      }
    } catch {
      // ignore
    }
    if (!options?.stayOnCurrentTab && securitySettings.requireUserSelectOnUnlock) {
      setOperatorModalState({ open: true, mandatory: true, defaultTarget: null });
    }
  }

  function handleLockBranch() {
    setBranchLockNotice(null);
    setAutoLockSecondsLeft(null);
    setReturnableBranchId(unlockedBranchId);
    setLinkedBranchId(null);
    initialShiftGateHandledRef.current = null;
    pendingCreatedCutIdRef.current = null;
    setUnlockedBranchId(null);
    setSelectedCutId(null);
    setOrders([]);
    setExpenses([]);
    setMovements([]);
    setActiveTab('menu');
    if (uid) {
      try {
        sessionStorage.removeItem(`${UNLOCKED_BRANCH_PREFIX}${uid}`);
      } catch {
        // ignore
      }
    }
  }

  async function handleSignOut() {
    if (uid) {
      try {
        sessionStorage.removeItem(`${UNLOCKED_BRANCH_PREFIX}${uid}`);
      } catch {
        // ignore
      }
    }
    initialShiftGateHandledRef.current = null;
    pendingCreatedCutIdRef.current = null;
    setReturnableBranchId(null);
    setUnlockedBranchId(null);
    setSelectedCutId(null);
    setOrders([]);
    setExpenses([]);
    setMovements([]);
    setBannerError(null);
    setActiveTab('menu');
    setShowLoginScreen(false);
    await signOut(auth);
  }

  async function handleUpdateDisplayName(newName: string) {
    const current = auth.currentUser;
    if (!current || !uid || !user?.email) {
      throw new Error('No hay una sesión activa para actualizar tu nombre.');
    }
    await updateProfile(current, { displayName: newName });
    await bizuService.syncUserProfile(uid, newName, user.email);
    setVerificationTick((t) => t + 1);
  }

  async function handleExportLocalBackup() {
    if (!uid) return;
    await safeRun(async () => {
      const jsonText = await bizuService.exportLocalDatabaseSnapshot(uid);
      const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `POSData-Respaldo-Local-${getTodayIsoDate()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, true);
  }

  async function handleExportExcelPeriod(
    period: ExportPeriodKind,
    anchorDate: string,
  ): Promise<string | void> {
    if (!uid || !activeBranch) return;
    const { matchedCuts, periodTitle, fileSlug } = filterCutsForExcelPeriod(
      branchCuts,
      period,
      anchorDate,
    );
    if (matchedCuts.length === 0) {
      throw new Error(
        `No hay jornadas registradas en ${activeBranch.name} para el periodo "${periodTitle}".`,
      );
    }
    let filename: string | undefined;
    await safeRun(async () => {
      const datasets = await bizuService.fetchCutDatasets(uid, matchedCuts);
      filename = await exportCutDatasetsToExcel({
        datasets,
        branchName: activeBranch.name,
        periodTitle,
        fileSlug,
        businessName: preferences.businessName || 'POS & Data',
        products,
      });
    }, true);
    return filename;
  }

  async function handleBuildEditableTxt(): Promise<string> {
    if (!uid) return '';
    return bizuService.buildEditableTxtDatabaseSnapshot(uid, user?.email ?? '');
  }

  async function handleImportEditableTxt(
    txtContent: string,
  ): Promise<bizuService.TxtImportResult | void> {
    if (!uid) return;
    let result: bizuService.TxtImportResult | undefined;
    await safeRun(
      async () => {
        result = await bizuService.applyEditableTxtDatabaseChanges(
          uid,
          txtContent,
          branches,
          employees,
          cuts,
        );
      },
      true,
    );
    return result;
  }

  async function handleDownloadInstallerZip(appUrlOverride?: string): Promise<void> {
    await safeRun(async () => {
      let initialTxtContent: string | undefined;
      if (uid) {
        try {
          initialTxtContent = await bizuService.buildEditableTxtDatabaseSnapshot(
            uid,
            user?.email ?? '',
          );
        } catch {
          // Fallback to default template if offline
        }
      }
      const { buildAndDownloadInstallerZip } = await import('./utils/installerKit');
      buildAndDownloadInstallerZip({
        appUrl: appUrlOverride?.trim() || window.location.origin,
        branchId: activeBranch?.id ?? null,
        branchName: activeBranch?.name ?? null,
        businessName: preferences.businessName || null,
        accountEmail: user?.email ?? null,
        initialTxtContent,
      });
    }, true);
  }

  async function handleFullDatabaseReset() {
    let result: bizuService.FullResetResult | undefined;
    await safeRun(async () => {
      result = await bizuService.wipeEntireDatabaseForAdmin();
      pendingCreatedCutIdRef.current = null;
      setSelectedCutId(null);
      setReturnableBranchId(null);
      setUnlockedBranchId(null);
      if (uid) {
        try {
          sessionStorage.removeItem(`${UNLOCKED_BRANCH_PREFIX}${uid}`);
        } catch {
          // ignore
        }
      }
    });
    return result;
  }

  async function executeOfflineQueuedOp(op: OfflineQueuedOp): Promise<void> {
    if (!uid) throw new Error('Inicia sesión para sincronizar operaciones pendientes.');
    const payload = op.payload;
    if (op.kind === 'pos_sale') {
      const salePayload = payload as Parameters<typeof bizuService.createPosSaleOrders>[2] & {
        soldItemsForStock?: { productId: string; qty: number }[];
        kardexMeta?: { branchId: string; operatorName: string; date: string; time: string };
      };
      await bizuService.createPosSaleOrders(uid, op.cutId, salePayload);
      if (Array.isArray(salePayload.soldItemsForStock) && salePayload.soldItemsForStock.length > 0) {
        const kardexCtx = {
          uid,
          branchId: salePayload.kardexMeta?.branchId || op.branchId,
          reference: salePayload.baseFolio || op.folio,
          operatorName: salePayload.kardexMeta?.operatorName || activeOperatorName,
          date: salePayload.kardexMeta?.date || getTodayIsoDate(),
          time: salePayload.kardexMeta?.time || salePayload.time || getCurrentHHMM(),
        };
        try {
          const { lowStockAlerts } = await bizuService.decrementProductsStockBatch(
            products,
            salePayload.soldItemsForStock,
            kardexCtx,
          );
          const { lowStockAlerts: recipeLowAlerts } = await extService.deductRecipeIngredientsOnSale(
            products,
            salePayload.soldItemsForStock,
            kardexCtx,
          );
          for (const low of [...lowStockAlerts, ...recipeLowAlerts]) {
            notifyOtherDevices(
              'inventory',
              'alerta',
              `Stock bajo: ${low.name}`,
              `Quedan ${low.stock} unidad(es) en inventario (mínimo ${low.minStock}).`,
            );
          }
        } catch {
          // Non-blocking stock sync after order commit so financial ledger is never re-duplicated
        }
      }
      return;
    }
    if (op.kind === 'order') {
      await bizuService.createOrder(
        uid,
        op.cutId,
        payload as Parameters<typeof bizuService.createOrder>[2],
      );
      return;
    }
    if (op.kind === 'split_orders') {
      const splitPayload = payload as {
        legs?: Parameters<typeof bizuService.createSplitOrders>[2];
      };
      if (Array.isArray(splitPayload.legs) && splitPayload.legs.length > 0) {
        await bizuService.createSplitOrders(uid, op.cutId, splitPayload.legs);
      }
      return;
    }
    if (op.kind === 'expense') {
      await bizuService.createExpenseWithReceipt(
        uid,
        op.cutId,
        payload as Parameters<typeof bizuService.createExpenseWithReceipt>[2],
      );
      return;
    }
    if (op.kind === 'cash_movement') {
      await bizuService.createCashMovement(
        uid,
        op.cutId,
        payload as Parameters<typeof bizuService.createCashMovement>[2],
      );
    }
  }

  async function handleSyncOfflineQueue(): Promise<void> {
    if (!uid || !verifiedTokenReady || !navigator.onLine) return;
    setOfflineSyncing(true);
    try {
      const res = await flushOfflineQueue(executeOfflineQueuedOp);
      if (res.synced > 0) {
        setOfflineLastSyncedCount(res.synced);
        pushNotification(
          'entrada',
          `Sincronización offline completada (${res.synced})`,
          `${res.synced} operación(es) locales se guardaron en la nube con folio único.`,
        );
        window.setTimeout(() => setOfflineLastSyncedCount(0), 6000);
      }
      if (res.conflicts > 0) {
        pushNotification(
          'alerta',
          `${res.conflicts} conflicto(s) de sincronización`,
          'Abre la barra superior "Ver cola" para revisar, reintentar o descartar el registro.',
        );
      }
    } finally {
      setOfflineSyncing(false);
    }
  }

  useEffect(() => {
    if (!uid || !verifiedTokenReady) return;
    const onOnline = () => {
      void handleSyncOfflineQueue();
    };
    window.addEventListener('online', onOnline);
    if (navigator.onLine) {
      void handleSyncOfflineQueue();
    }
    return () => {
      window.removeEventListener('online', onOnline);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, verifiedTokenReady]);

  async function safeRun(fn: () => Promise<void>, rethrow = false) {
    setBannerError(null);
    try {
      await fn();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Ocurrió un error al guardar.');
      if (rethrow) {
        throw err;
      }
    }
  }

  const showAppUpdateBanner =
    preferences.notificationSettings.appUpdatesEnabled &&
    Boolean(appUpdateInfo?.available) &&
    appUpdateInfo?.remoteBuildId !== dismissedUpdateBuildId;

  const updatePromptElement = showAppUpdateBanner ? (
    <AppUpdatePrompt
      updateInfo={appUpdateInfo}
      platform={runtimePlatform}
      onConfirmUpdate={() => applyAppUpdate(appUpdateInfo)}
      onDismiss={() => {
        if (appUpdateInfo?.remoteBuildId) {
          setDismissedUpdateBuildId(appUpdateInfo.remoteBuildId);
        }
      }}
    />
  ) : null;

  const cornerVersionBadge = (
    <div
      className="no-print hidden md:block fixed bottom-2 right-3 z-20 pointer-events-none select-none text-[10px] font-mono-num tracking-wide text-[var(--text-muted)] opacity-75"
      aria-label={`Versión de POS & Data ${CURRENT_APP_VERSION}`}
    >
      POS &amp; Data v{CURRENT_APP_VERSION} · {runtimePlatform}
    </div>
  );

  if (selfInvoicePortalOpen) {
    return (
      <Suspense fallback={<ViewLoadingFallback label="Cargando portal de autofactura..." />}>
        <SelfInvoicePortalView
          pacConfig={preferences.pacConfig}
          defaultIssuer={{
            rfc: preferences.cfdiIssuerRfc,
            name: preferences.cfdiIssuerName,
            regimen: preferences.cfdiIssuerRegimen,
            cp: preferences.cfdiIssuerCp,
            businessName: preferences.businessName,
          }}
          onExitPortal={() => {
            setSelfInvoicePortalOpen(false);
            if (typeof window !== 'undefined' && window.location.pathname.endsWith('/autofactura')) {
              window.history.replaceState({}, '', '/');
            }
          }}
        />
      </Suspense>
    );
  }

  if (!authReady) {
    return (
      <>
        <CyberpunkBackdrop liteMode={preferences.lowRamMode} isLegacy={isLegacyTheme} />
        <div className="min-h-screen bg-transparent relative z-10 flex items-center justify-center">
          <div className="text-center space-y-2.5">
            <div className="w-11 h-11 flex items-center justify-center mx-auto">
              <BizuBrandMark className="w-10 h-10" />
            </div>
            <p className="font-brand-cyber text-xs text-[var(--text-secondary)]">
              Iniciando POS &amp; Data...
            </p>
          </div>
        </div>
        {cornerVersionBadge}
        {updatePromptElement}
      </>
    );
  }

  if (!user || !uid) {
    if (!showLoginScreen) {
      return (
        <>
          <CyberpunkBackdrop liteMode={preferences.lowRamMode} isLegacy={isLegacyTheme} />
          <Suspense fallback={<ViewLoadingFallback label="Iniciando POS & Data..." />}>
            <WelcomeHomeScreen
              linkedBranchHint={linkedBranchId}
              onContinueToLogin={() => setShowLoginScreen(true)}
            />
          </Suspense>
          {cornerVersionBadge}
          {updatePromptElement}
        </>
      );
    }
    return (
      <>
        <CyberpunkBackdrop liteMode={preferences.lowRamMode} isLegacy={isLegacyTheme} />
        <Suspense fallback={<ViewLoadingFallback label="Cargando acceso..." />}>
          <LoginScreen
            linkedBranchHint={linkedBranchId}
            onBackToHome={() => setShowLoginScreen(false)}
            onProfileUpdated={() => setVerificationTick((t) => t + 1)}
          />
        </Suspense>
        {cornerVersionBadge}
        {updatePromptElement}
      </>
    );
  }

  if (tokenChecking) {
    return (
      <>
        <CyberpunkBackdrop liteMode={preferences.lowRamMode} isLegacy={isLegacyTheme} />
        <div className="min-h-screen bg-transparent relative z-10 flex items-center justify-center">
          <div className="text-center space-y-2.5">
            <div className="w-11 h-11 flex items-center justify-center mx-auto">
              <BizuBrandMark className="w-10 h-10" />
            </div>
            <p className="font-brand-cyber text-xs text-[var(--text-secondary)]">
              Verificando sesión...
            </p>
          </div>
        </div>
        {cornerVersionBadge}
        {updatePromptElement}
      </>
    );
  }

  if (!isEmailVerified || !verifiedTokenReady) {
    return (
      <>
        <CyberpunkBackdrop liteMode={preferences.lowRamMode} isLegacy={isLegacyTheme} />
        <Suspense fallback={<ViewLoadingFallback label="Verificando correo..." />}>
          <EmailVerificationScreen
            user={user}
            onVerified={() => setVerificationTick((t) => t + 1)}
          />
        </Suspense>
        {cornerVersionBadge}
        {updatePromptElement}
      </>
    );
  }

  if (!dataLoaded) {
    return (
      <>
        <CyberpunkBackdrop liteMode={preferences.lowRamMode} isLegacy={isLegacyTheme} />
        <div className="min-h-screen bg-transparent relative z-10 flex items-center justify-center">
          <div className="text-center space-y-2.5">
            <div className="w-11 h-11 flex items-center justify-center mx-auto">
              <BizuBrandMark className="w-10 h-10" />
            </div>
            <p className="font-brand-cyber text-xs text-[var(--text-secondary)]">
              Cargando base de datos local y sucursales...
            </p>
          </div>
        </div>
        {cornerVersionBadge}
        {updatePromptElement}
      </>
    );
  }

  // Per-branch selection / creation / password gate
  if (!activeBranch) {
    const returnableBranch = returnableBranchId
      ? (branches.find((b) => b.id === returnableBranchId && b.active) ?? null)
      : null;

    return (
      <>
        <CyberpunkBackdrop liteMode={preferences.lowRamMode} isLegacy={isLegacyTheme} />
        <Suspense fallback={<ViewLoadingFallback label="Cargando sucursales..." />}>
          <BranchGateScreen
            userEmail={user.email ?? ''}
            userDisplayName={resolvedDisplayName}
            businessName={preferences.businessName}
            businessLogoDataUrl={preferences.businessLogoDataUrl}
            branches={branches}
            isAdmin={isAdmin}
            preselectedBranchId={linkedBranchId ?? returnableBranch?.id ?? null}
            lockNotice={branchLockNotice}
            canReturnToBranch={Boolean(returnableBranch)}
            previousBranchName={returnableBranch?.name ?? null}
            onGoBack={() => {
              if (returnableBranch) {
                handleUnlockBranch(returnableBranch.id);
              } else {
                void handleSignOut();
              }
            }}
            onUnlockBranch={handleUnlockBranch}
            onCreateBranchWithPasscode={async ({ name, address, passcode }) => {
              return bizuService.createBranch(uid, name, address, passcode);
            }}
            onSetLegacyBranchPasscode={async (br, passcode) => {
              await bizuService.updateBranch(br, { passcode });
            }}
            onFullDatabaseReset={handleFullDatabaseReset}
            onSignOut={handleSignOut}
          />
        </Suspense>
        {cornerVersionBadge}
        {updatePromptElement}
      </>
    );
  }

  const requiresCut = activeTab === 'corte' || activeTab === 'cierre';
  const effectiveTab: NavTab = requiresCut && (!activeCut || !daySummary) ? 'historial' : activeTab;
  const currentNavLabel =
    effectiveTab === 'menu'
      ? 'Menú Principal'
      : (NAV_ITEMS.find((item) => item.id === effectiveTab)?.label ?? 'POS & Data');
  const isMenuHome = effectiveTab === 'menu';

  const activeShiftExpectedCash =
    activeCut && activeCut.status === 'abierto' && daySummary
      ? activeShift === '1'
        ? daySummary.shift1.expectedCash
        : daySummary.shift2.expectedCash
      : 0;
  const cashAlertKey = activeCut ? `${activeCut.id}_${activeShift}` : '';
  const showCashCapAlert =
    Boolean(activeCut && activeCut.status === 'abierto' && daySummary) &&
    preferences.cashAlertEnabled &&
    preferences.cashAlertThreshold > 0 &&
    activeShiftExpectedCash >= preferences.cashAlertThreshold &&
    !(
      dismissedCashAlertAt &&
      dismissedCashAlertAt.key === cashAlertKey &&
      activeShiftExpectedCash < dismissedCashAlertAt.amount + 500
    );

  return (
    <>
      <CyberpunkBackdrop liteMode={preferences.lowRamMode} isLegacy={isLegacyTheme} />

      {/* Imagen de fondo personalizada con opacidad */}
      {bgImage && !isLegacyTheme && (
        <div
          aria-hidden="true"
          className="no-print fixed inset-0 pointer-events-none z-0 bg-cover bg-center bg-no-repeat transition-opacity duration-200"
          style={{
            backgroundImage: `url(${bgImage})`,
            opacity: bgOpacity,
          }}
        />
      )}

      <div className="no-print min-h-screen text-[var(--text-primary)] flex flex-col relative z-10 bg-transparent">
        <OfflineIndicator
          syncing={offlineSyncing}
          lastSyncedCount={offlineLastSyncedCount}
          onSyncNow={handleSyncOfflineQueue}
        />

        <TopCommandBar
          activeBranch={activeBranch}
          activeCut={activeCut}
          isMenuHome={isMenuHome}
          isConfigActive={effectiveTab === 'config'}
          isLegacy={isLegacyTheme}
          currentNavLabel={currentNavLabel}
          businessName={preferences.businessName || 'POS & Data'}
          businessLogoDataUrl={preferences.businessLogoDataUrl}
          operatorRoleLabel={operatorRoleLabel}
          activeOperatorName={activeOperatorSession.name}
          unreadNotificationsCount={unreadNotificationsCount}
          onOpenNotifications={() => {
            setNotifDrawerOpen(true);
            setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
          }}
          onOpenOperatorSwitcher={() =>
            setOperatorModalState({ open: true, mandatory: false, defaultTarget: null })
          }
          onUploadBusinessLogo={(dataUrl) => {
            setPreferences((prev) => ({ ...prev, businessLogoDataUrl: dataUrl }));
          }}
          onGoToMenu={() => setActiveTab('menu')}
          onGoToConfig={() => handleSelectSectionGuarded('config')}
          onGoToOpenCaja={handleHomeOpenShift}
          onPrintTicket={handlePrintTicket}
          onLockBranch={() => {
            if (resolvedPermissions.sucursal === false) {
              handleRestrictedAccess('sucursal', 'Cambiar Sucursal');
              return;
            }
            handleLockBranch();
          }}
          onSignOut={() => void handleSignOut()}
        />

        {/* Main Content Viewport */}
        <main
          className={`flex-1 w-full mx-auto ${
            effectiveTab === 'pos'
              ? 'px-3 sm:px-4 lg:px-5 py-2.5 sm:py-3.5'
              : 'px-4 sm:px-6 lg:px-8 py-3.5 sm:py-5'
          }`}
          style={{
            maxWidth:
              effectiveTab === 'pos'
                ? `${Math.max(activeDisplayPreset.maxWidthPx ?? 1440, 1760)}px`
                : `${activeDisplayPreset.maxWidthPx ?? 1440}px`,
          }}
        >
          {autoLockSecondsLeft !== null && (
            <div
              role="status"
              className="mb-4 p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs"
              style={{
                backgroundColor: 'var(--status-warn-bg)',
                borderColor: 'var(--status-warn-border)',
              }}
            >
              <div className="flex items-center gap-2.5 text-[var(--text-primary)]">
                <Lock className="w-4 h-4 text-[var(--status-warn)] shrink-0" />
                <span>
                  Bloqueo automático por inactividad en{' '}
                  <strong className="font-mono-num text-[var(--status-warn)]">
                    {autoLockSecondsLeft}s
                  </strong>
                  . Mueve el cursor o presiona el botón para continuar.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setAutoLockSecondsLeft(null)}
                className="bizu-btn-primary px-3 py-1.5 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer"
              >
                Seguir trabajando
              </button>
            </div>
          )}

          {showCashCapAlert && (
            <div
              role="alert"
              className="mb-4 p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs"
              style={{
                backgroundColor: 'var(--status-warn-bg)',
                borderColor: 'var(--status-warn-border)',
              }}
            >
              <div className="flex items-center gap-2.5 text-[var(--text-primary)]">
                <AlertTriangle className="w-4 h-4 text-[var(--status-warn)] shrink-0" />
                <span>
                  <strong>Tope de efectivo alcanzado (Turno {activeShift}):</strong> hay{' '}
                  <strong className="font-mono-num text-[var(--status-warn)]">
                    {formatCurrency(activeShiftExpectedCash)}
                  </strong>{' '}
                  en caja (límite {formatCurrency(preferences.cashAlertThreshold)}). Conviene hacer un retiro parcial.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('corte')}
                  className="bizu-btn-primary px-3 py-1.5 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer"
                >
                  Registrar retiro
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDismissedCashAlertAt({
                      key: cashAlertKey,
                      amount: activeShiftExpectedCash,
                    })
                  }
                  className="bizu-btn-secondary px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                >
                  Posponer
                </button>
              </div>
            </div>
          )}

          {bannerError && (
            <div
              role="alert"
              className="mb-5 p-3.5 rounded-lg bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-xs text-[var(--status-danger)] flex items-center justify-between gap-3"
            >
              <span>{bannerError}</span>
              <button
                type="button"
                onClick={() => setBannerError(null)}
                className="hover:underline shrink-0 cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          )}

          <Suspense fallback={<ViewLoadingFallback />}>
          {/* Keep PointOfSaleView mounted once visited so active comanda state never clears when switching tabs */}
          {(effectiveTab === 'pos' || posHasVisited) && (
            <div
              className={effectiveTab === 'pos' ? '' : 'hidden'}
              aria-hidden={effectiveTab !== 'pos'}
            >
              <PointOfSaleView
                cut={activeCut}
                activeBranch={activeBranch}
                activeShift={activeShift}
                orders={orders}
                products={products}
                modifierGroups={modifierGroups}
                posAccounts={branchPosAccounts}
                customers={customers}
                promotions={promotions}
                employees={employees}
                preferences={preferences}
                onGoToOpenCut={() => setActiveTab('caja')}
                onOpenCashDrawer={handleOpenCashDrawer}
                onReopenCut={async () => {
                  if (!activeCut) return;
                  if (!ensureCanReopenCut(activeCut.id)) return;
                  const approval = await requestPinAuthorization(
                    `Reabrir jornada cerrada (${activeCut.date})`,
                    'encargado',
                    { sensitiveKey: 'reabrir_cuenta', referenceFolio: activeCut.date },
                  );
                  if (!approval) return;
                  await safeRun(async () => {
                    await bizuService.reopenDailyCut(activeCut.id);
                    logAudit('reapertura_jornada', `Jornada ${activeCut.date} reabierta desde POS`, {
                      authorizedBy: approval.name,
                      authorizerRole: approval.role,
                      reason: approval.reason,
                      referenceFolio: activeCut.date,
                    });
                    notifyOtherDevices(
                      'shift_cut',
                      'cuenta',
                      'Jornada reabierta desde POS',
                      `${activeBranch.name} · ${activeCut.date}`,
                    );
                  });
                }}
                onCompletePosSale={async (params) => {
                  if (!activeCut) return [];
                  let createdIds: string[] = [];
                  await safeRun(async () => {
                    const totalPaid = params.payments.reduce((acc, p) => acc + p.amount, 0);
                    const offlineNow = !navigator.onLine;
                    const resolvedBaseFolio = offlineNow
                      ? generateCollisionFreeFolio({
                          prefix: 'POS',
                          branchName: activeBranch.name,
                          branchId: activeBranch.id,
                          registerCode: preferences.registerCode,
                        })
                      : params.baseFolio;

                    const salePayload = {
                      baseFolio: resolvedBaseFolio,
                      shift: params.shift,
                      time: params.time,
                      description: params.description,
                      payments: params.payments,
                      metadata: params.metadata,
                      accountName: params.accountName,
                      reopenedCount: params.reopenedCount,
                    };

                    const triggerLocalHardwareForSale = (folioForArea: string) => {
                      // Auto-open RJ11 cash drawer on cash sales when enabled (works offline via local bridge/USB)
                      if (
                        preferences.autoOpenCashDrawer &&
                        params.payments.some((p) => p.method === 'efectivo')
                      ) {
                        void printerRouterService.kickCashDrawer(preferences).catch(() => {
                          // Non-blocking hardware pulse
                        });
                      }
                      // Silent multi-area ESC/POS ticket routing by product category (works on local LAN without internet)
                      if (preferences.autoRoutePrintsByCategory && params.metadata.items.length > 0) {
                        void printerRouterService
                          .routeOrderItemsToAreaPrinters({
                            preferences,
                            businessName: preferences.businessName || 'POS & Data',
                            folio: folioForArea,
                            accountName: params.accountName || folioForArea,
                            time: params.time,
                            items: params.metadata.items,
                          })
                          .catch(() => {
                            // Non-blocking background area print
                          });
                      }
                    };

                    const offlineStockSnapshot =
                      params.soldItemsForStock && params.soldItemsForStock.length > 0
                        ? {
                            soldItemsForStock: params.soldItemsForStock,
                            kardexMeta: {
                              branchId: activeBranch.id,
                              operatorName: activeOperatorName,
                              date: activeCut.date,
                              time: params.time,
                            },
                          }
                        : {};

                    if (params.payments.length === 0) {
                      createdIds = [];
                      notifyOtherDevices(
                        'pos_sale',
                        'pos',
                        `Cobro POS ${params.baseFolio}`,
                        `${params.accountName ? `[${params.accountName}] ` : ''}${params.description} (Saldo/Puntos)`,
                        { amount: 0 },
                      );
                    } else if (offlineNow) {
                      const queued = await enqueueOfflineOp({
                        kind: 'pos_sale',
                        label: `${params.accountName ? `[${params.accountName}] ` : ''}${params.description}`,
                        amount: totalPaid,
                        branchId: activeBranch.id,
                        cutId: activeCut.id,
                        folio: resolvedBaseFolio,
                        payload: {
                          ...salePayload,
                          ...offlineStockSnapshot,
                        } as unknown as Record<string, unknown>,
                      });
                      createdIds = [queued.id];
                      triggerLocalHardwareForSale(resolvedBaseFolio);
                      pushNotification(
                        'pos',
                        `Cobro POS offline (${resolvedBaseFolio})`,
                        'Guardado en cola local IndexedDB; inventario y venta se sincronizarán al reconectar.',
                        { amount: totalPaid },
                      );
                      return;
                    } else {
                      try {
                        createdIds = await bizuService.createPosSaleOrders(uid, activeCut.id, salePayload);
                      } catch (err) {
                        if (!isLikelyNetworkError(err)) throw err;
                        const safeFolio = generateCollisionFreeFolio({
                          prefix: 'POS',
                          branchName: activeBranch.name,
                          branchId: activeBranch.id,
                          registerCode: preferences.registerCode,
                        });
                        const queued = await enqueueOfflineOp({
                          kind: 'pos_sale',
                          label: `${params.accountName ? `[${params.accountName}] ` : ''}${params.description}`,
                          amount: totalPaid,
                          branchId: activeBranch.id,
                          cutId: activeCut.id,
                          folio: safeFolio,
                          payload: {
                            ...salePayload,
                            baseFolio: safeFolio,
                            ...offlineStockSnapshot,
                          } as unknown as Record<string, unknown>,
                        });
                        createdIds = [queued.id];
                        triggerLocalHardwareForSale(safeFolio);
                        pushNotification(
                          'pos',
                          `Cobro protegido offline (${safeFolio})`,
                          'Se detectó caída de red; venta e inventario se sincronizarán automáticamente al reconectar.',
                          { amount: totalPaid },
                        );
                        return;
                      }

                      notifyOtherDevices(
                        'pos_sale',
                        'pos',
                        `Cobro POS ${params.baseFolio}`,
                        `${params.accountName ? `[${params.accountName}] ` : ''}${params.description}`,
                        { amount: totalPaid },
                      );
                    }

                    triggerLocalHardwareForSale(params.baseFolio);

                    if (params.metadata.discountAmount > 0) {
                      logAudit(
                        'descuento_pos',
                        `Descuento en ${params.baseFolio} (${params.accountName || 'Mostrador'})`,
                        {
                          amount: params.metadata.discountAmount,
                          referenceFolio: params.baseFolio,
                        },
                      );
                    }

                    // Auto-decrement inventory stock + composite recipe ingredients & emit low-stock notifications
                    if (params.soldItemsForStock && params.soldItemsForStock.length > 0) {
                      const kardexCtx = {
                        uid,
                        branchId: activeBranch.id,
                        reference: params.baseFolio,
                        operatorName: activeOperatorName,
                        date: activeCut.date,
                        time: params.time,
                      };
                      const { lowStockAlerts } = await bizuService.decrementProductsStockBatch(
                        products,
                        params.soldItemsForStock,
                        kardexCtx,
                      );
                      const directSoldQty = new Map<string, number>();
                      for (const it of params.soldItemsForStock) {
                        if (!it.productId || !Number.isFinite(it.qty) || it.qty <= 0) continue;
                        directSoldQty.set(it.productId, (directSoldQty.get(it.productId) ?? 0) + it.qty);
                      }
                      const productsForRecipes = products.map((p) => {
                        const rawSold = directSoldQty.get(p.id);
                        if (!p.trackStock || !rawSold) return p;
                        const cleanDelta = roundMoney(-rawSold);
                        if (Math.abs(cleanDelta) < 0.01) return p;
                        const cur =
                          typeof p.stock === 'number' && Number.isFinite(p.stock)
                            ? roundMoney(p.stock)
                            : 0;
                        return {
                          ...p,
                          stock: Math.max(-100000, Math.min(1000000, roundMoney(cur + cleanDelta))),
                        };
                      });
                      const { lowStockAlerts: recipeLowAlerts } =
                        await extService.deductRecipeIngredientsOnSale(
                          productsForRecipes,
                          params.soldItemsForStock,
                          kardexCtx,
                        );
                      for (const low of [...lowStockAlerts, ...recipeLowAlerts]) {
                        notifyOtherDevices(
                          'inventory',
                          'alerta',
                          `Stock bajo: ${low.name}`,
                          `Quedan ${low.stock} unidad(es) en inventario (mínimo ${low.minStock}).`,
                        );
                      }
                    }

                    // Update customer history, loyalty points & store credit wallet if linked
                    if (params.customer) {
                      await bizuService.recordCustomerPurchase(params.customer, totalPaid);
                      const earnedPoints =
                        preferences.loyaltyEnabled && preferences.loyaltyPointsPercent > 0
                          ? Math.floor((totalPaid * preferences.loyaltyPointsPercent) / 100)
                          : 0;
                      const pointsDelta = earnedPoints - (params.redeemedPoints ?? 0);
                      const storeCreditDelta = -(params.redeemedStoreCredit ?? 0);
                      if (pointsDelta !== 0 || storeCreditDelta !== 0) {
                        const hasRedemption =
                          (params.redeemedStoreCredit ?? 0) > 0 ||
                          (params.redeemedPoints ?? 0) > 0;
                        if (hasRedemption) {
                          await extService.adjustCustomerLoyaltyAndCredit(params.customer, {
                            pointsDelta,
                            storeCreditDelta,
                          });
                        } else {
                          void extService
                            .adjustCustomerLoyaltyAndCredit(params.customer, {
                              pointsDelta,
                              storeCreditDelta,
                            })
                            .catch(() => {
                              // Non-blocking loyalty update
                            });
                        }
                      }
                    }

                    // Log optional tip and/or seller commission
                    if (params.tipAmount && params.tipAmount >= 0.01) {
                      void extService
                        .createTipCommission(uid, {
                          branchId: activeBranch.id,
                          cutId: activeCut.id,
                          date: activeCut.date,
                          time: params.time,
                          employeeId: params.sellerEmployeeId ?? '',
                          employeeName: params.sellerEmployeeName || activeOperatorName,
                          type: 'propina',
                          amount: params.tipAmount,
                          sourceFolio: params.baseFolio,
                          notes: `Propina POS ${params.baseFolio}`,
                        })
                        .catch(() => {});
                    }
                    if (params.sellerEmployeeId) {
                      const seller = employees.find((e) => e.id === params.sellerEmployeeId);
                      const commPct = seller?.commissionPercent ?? 0;
                      const commAmount = roundMoney((totalPaid * commPct) / 100);
                      if (seller && commAmount >= 0.01) {
                        void extService
                          .createTipCommission(uid, {
                            branchId: activeBranch.id,
                            cutId: activeCut.id,
                            date: activeCut.date,
                            time: params.time,
                            employeeId: seller.id,
                            employeeName: seller.name,
                            type: 'comision',
                            amount: commAmount,
                            sourceFolio: params.baseFolio,
                            notes: `Comisión ${commPct}% en ${params.baseFolio}`,
                          })
                          .catch(() => {});
                      }
                    }
                  }, true);
                  return createdIds;
                }}
                onCreatePosAccount={async (params) => {
                  let newId = '';
                  await safeRun(async () => {
                    newId = await bizuService.createPosAccount(uid, params);
                    if ((params.status ?? 'abierta') === 'abierta') {
                      notifyOtherDevices(
                        'open_account',
                        'cuenta',
                        `Cuenta abierta: ${params.name}`,
                        `${params.items.reduce((a, i) => a + i.qty, 0)} artículo(s) guardados en comanda.`,
                      );
                    }
                  }, true);
                  return newId;
                }}
                onUpdatePosAccount={async (accountId, updates) => {
                  await safeRun(async () => {
                    await bizuService.updatePosAccount(accountId, updates);
                  }, true);
                }}
                onReopenPosAccount={async (account, approval) => {
                  await safeRun(async () => {
                    await bizuService.reopenClosedPosAccount(account);
                    logAudit(
                      'reapertura_cuenta',
                      `Cuenta POS "${account.name}" reabierta para edición (#${(account.reopenedCount || 0) + 1})`,
                      {
                        amount: account.paidAmount,
                        authorizedBy: approval?.name,
                        authorizerRole: approval?.role,
                        reason: approval?.reason,
                        referenceFolio: account.name,
                      },
                    );
                    notifyOtherDevices(
                      'open_account',
                      'cuenta',
                      `Cuenta reabierta: ${account.name}`,
                      `Se revirtió el cobro en caja para editar la cuenta (edición #${(account.reopenedCount || 0) + 1}).`,
                      { amount: account.paidAmount },
                    );
                  }, true);
                }}
                onDeletePosAccount={async (accountId) => {
                  await safeRun(async () => {
                    await bizuService.deletePosAccount(accountId);
                  });
                }}
                onPrintCustomerReceipt={handlePrintCustomerReceipt}
                onRequestPinAuth={requestPinAuthorization}
                onLogAudit={logAudit}
                floorTables={branchFloorTables}
                activeTableId={activeFloorTableId}
                onClearActiveTable={() => setActiveFloorTableId(null)}
                onGoToFloorPlan={() => setActiveTab('mesas')}
                onUpdateTableStatus={async (tableId, status, extra) => {
                  await safeRun(async () => {
                    await floorTableService.updateFloorTableOperation(tableId, {
                      status,
                      ...(extra?.waiterName !== undefined ? { waiterName: extra.waiterName } : {}),
                      ...(extra?.accountId !== undefined ? { accountId: extra.accountId } : {}),
                      ...(extra?.openedAt !== undefined ? { openedAt: extra.openedAt } : {}),
                      ...(extra?.activeCourse !== undefined
                        ? { activeCourse: extra.activeCourse }
                        : {}),
                    });
                  });
                }}
                onMergeTables={async (targetTable, sourceTables) => {
                  if (!activeCut) return;
                  await safeRun(async () => {
                    const targetAccount =
                      (targetTable.accountId
                        ? branchPosAccounts.find((a) => a.id === targetTable.accountId)
                        : null) ?? null;
                    const res = await floorTableService.mergeFloorTablesAndAccounts({
                      uid,
                      branchId: activeBranch.id,
                      cutId: activeCut.id,
                      targetTable,
                      targetAccount,
                      sourceTables,
                      posAccounts: branchPosAccounts,
                      waiterName: activeOperatorName,
                    });
                    setActiveFloorTableId(targetTable.id);
                    notifyOtherDevices(
                      'open_account',
                      'cuenta',
                      `Mesas fusionadas en ${targetTable.name}`,
                      `Se combinaron ${res.mergedCount} mesa(s) en una sola cuenta.`,
                    );
                  }, true);
                }}
                onTransferTableOrItems={async (params) => {
                  if (!activeCut) return;
                  await safeRun(async () => {
                    const targetAccount =
                      (params.targetTable.accountId
                        ? branchPosAccounts.find((a) => a.id === params.targetTable.accountId)
                        : null) ?? null;
                    const res = await floorTableService.transferTableAccountOrItems({
                      uid,
                      branchId: activeBranch.id,
                      cutId: activeCut.id,
                      sourceTable: params.sourceTable,
                      sourceAccount: params.sourceAccount,
                      targetTable: params.targetTable,
                      targetAccount,
                      mode: params.transferMode,
                      selectedItemQtys: params.selectedItemQtys,
                      waiterName: activeOperatorName,
                    });
                    if (res.movedFullAccount) {
                      setActiveFloorTableId(params.targetTable.id);
                    }
                    notifyOtherDevices(
                      'open_account',
                      'cuenta',
                      params.transferMode === 'full'
                        ? `Cambio de mesa: ${params.sourceTable.name} → ${params.targetTable.name}`
                        : `Productos transferidos a ${params.targetTable.name}`,
                      `Cuenta actualizada en salón.`,
                    );
                  }, true);
                }}
                onCreateProduct={async (params) => {
                  await safeRun(async () => {
                    await bizuService.createProduct(uid, params);
                  }, true);
                }}
                onUpdateProduct={async (product, updates) => {
                  await safeRun(async () => {
                    await bizuService.updateProduct(product, updates);
                  }, true);
                }}
                onDeleteProduct={async (productId) => {
                  await safeRun(async () => {
                    await bizuService.deleteProduct(productId);
                  });
                }}
                onImportProductsBatch={async (items) => {
                  let res = { created: 0, updated: 0 };
                  await safeRun(async () => {
                    res = await bizuService.upsertProductsBatch(uid, items);
                  }, true);
                  return res;
                }}
                onCreateModifierGroup={async (params) => {
                  await safeRun(async () => {
                    await bizuService.createModifierGroup(uid, params);
                  }, true);
                }}
                onUpdateModifierGroup={async (group, updates) => {
                  await safeRun(async () => {
                    await bizuService.updateModifierGroup(group, updates);
                  }, true);
                }}
                onDeleteModifierGroup={async (groupId) => {
                  await safeRun(async () => {
                    await bizuService.deleteModifierGroup(groupId);
                  });
                }}
                onSeedCafeModifiers={async () => {
                  let count = 0;
                  await safeRun(async () => {
                    count = await bizuService.seedDefaultCafeModifiers(uid, modifierGroups);
                  }, true);
                  return count;
                }}
              />
            </div>
          )}
          {effectiveTab === 'pos' ? null : effectiveTab === 'menu' ? (
            <MainMenuGrid
              activeBranch={activeBranch}
              activeCut={activeCut}
              daySummary={daySummary}
              productsCount={products.filter((p) => p.active).length}
              openAccountsCount={openAccountsCount}
              occupiedTablesCount={occupiedTablesCount}
              pendingDeliveryCount={pendingDeliveryCount}
              quotesCount={branchQuotes.length}
              pendingPrepCount={pendingPrepCount}
              pendingCfdiCount={pendingCfdiCount}
              pendingReceivablesCount={pendingReceivablesCount}
              lowStockCount={lowStockCount}
              businessSector={preferences.businessSector}
              isLegacy={isLegacyTheme}
              hasOpenShift={Boolean(openBranchCut)}
              allowedModules={resolvedPermissions}
              onSelectSection={handleSelectSectionGuarded}
              onRestrictedClick={(key, label) => handleRestrictedAccess(key, label)}
              onOpenShift={handleHomeOpenShift}
              onCloseShift={handleHomeCloseShift}
              onLockBranch={() => {
                if (resolvedPermissions.sucursal === false) {
                  handleRestrictedAccess('sucursal', 'Cambiar Sucursal');
                  return;
                }
                handleLockBranch();
              }}
            />
          ) : effectiveTab === 'caja' ? (
            <UnifiedCashDeskView
                cut={activeCut}
                summary={daySummary}
                cuts={branchCuts}
                activeBranch={activeBranch}
                employees={employees}
                orders={orders}
                expenses={expenses}
                movements={movements}
                activeShift={activeShift}
                preferences={preferences}
                onActiveShiftChange={setActiveShift}
                onSelectCut={(cutId) => {
                  pendingCreatedCutIdRef.current = null;
                  setSelectedCutId(cutId);
                }}
                onCreateCut={async (params) => {
                  await safeRun(async () => {
                    await createValidatedDailyCut(params);
                    setActiveTab('caja');
                  }, true);
                }}
                onAddOrder={async (params) => {
                  if (!activeCut) return;
                  await safeRun(async () => {
                    const useOfflineFolio = !navigator.onLine;
                    const resolvedFolio = useOfflineFolio
                      ? generateCollisionFreeFolio({
                          prefix: 'COM',
                          branchName: activeBranch.name,
                          branchId: activeBranch.id,
                          registerCode: preferences.registerCode,
                        })
                      : params.folio;
                    const orderPayload = { ...params, folio: resolvedFolio };
                    if (useOfflineFolio) {
                      await enqueueOfflineOp({
                        kind: 'order',
                        label: orderPayload.description || `Comanda ${resolvedFolio}`,
                        amount: orderPayload.amount,
                        branchId: activeBranch.id,
                        cutId: activeCut.id,
                        folio: resolvedFolio,
                        payload: orderPayload as unknown as Record<string, unknown>,
                      });
                      pushNotification(
                        'entrada',
                        `Guardado offline (${resolvedFolio})`,
                        'Sin internet: se sincronizará automáticamente al reconectar.',
                        { amount: orderPayload.amount },
                      );
                      return;
                    }
                    try {
                      await bizuService.createOrder(uid, activeCut.id, orderPayload);
                    } catch (err) {
                      if (!isLikelyNetworkError(err)) throw err;
                      const safeFolio = generateCollisionFreeFolio({
                        prefix: 'COM',
                        branchName: activeBranch.name,
                        branchId: activeBranch.id,
                        registerCode: preferences.registerCode,
                      });
                      await enqueueOfflineOp({
                        kind: 'order',
                        label: orderPayload.description || `Comanda ${safeFolio}`,
                        amount: orderPayload.amount,
                        branchId: activeBranch.id,
                        cutId: activeCut.id,
                        folio: safeFolio,
                        payload: { ...orderPayload, folio: safeFolio } as unknown as Record<string, unknown>,
                      });
                      pushNotification(
                        'entrada',
                        `Encolado offline (${safeFolio})`,
                        'Red inestable: operación protegida en cola local IndexedDB.',
                        { amount: orderPayload.amount },
                      );
                      return;
                    }
                      notifyOtherDevices(
                      'cash_entry',
                      'entrada',
                      `Entrada ${resolvedFolio}`,
                      `${params.description || 'Venta registrada'} · Turno ${params.shift}`,
                      { amount: params.amount },
                    );
                  }, true);
                }}
                onAddSplitOrders={async (legs, baseFolio, totalAmount) => {
                  if (!activeCut || legs.length === 0) return;
                  await safeRun(async () => {
                    const useOffline = !navigator.onLine;
                    const resolvedBase = useOffline
                      ? generateCollisionFreeFolio({
                          prefix: 'COM',
                          branchName: activeBranch.name,
                          branchId: activeBranch.id,
                          registerCode: preferences.registerCode,
                        })
                      : baseFolio;
                    const preparedLegs = legs.map((leg, i) => ({
                      ...leg,
                      folio: useOffline
                        ? `${resolvedBase}-P${i + 1}`.slice(0, 32)
                        : leg.folio,
                    }));
                    if (useOffline) {
                      await enqueueOfflineOp({
                        kind: 'split_orders',
                        label: `Entrada dividida ${resolvedBase} (${preparedLegs.length} métodos)`,
                        amount: totalAmount,
                        branchId: activeBranch.id,
                        cutId: activeCut.id,
                        folio: resolvedBase,
                        payload: { legs: preparedLegs } as unknown as Record<string, unknown>,
                      });
                      pushNotification(
                        'entrada',
                        `Entrada dividida offline (${resolvedBase})`,
                        'Sin internet: se sincronizará completa en un solo lote al reconectar.',
                        { amount: totalAmount },
                      );
                      return;
                    }
                    try {
                      await bizuService.createSplitOrders(uid, activeCut.id, preparedLegs);
                    } catch (err) {
                      if (!isLikelyNetworkError(err)) throw err;
                      const safeBase = generateCollisionFreeFolio({
                        prefix: 'COM',
                        branchName: activeBranch.name,
                        branchId: activeBranch.id,
                        registerCode: preferences.registerCode,
                      });
                      const fallbackLegs = legs.map((leg, i) => ({
                        ...leg,
                        folio: `${safeBase}-P${i + 1}`.slice(0, 32),
                      }));
                      await enqueueOfflineOp({
                        kind: 'split_orders',
                        label: `Entrada dividida ${safeBase} (${fallbackLegs.length} métodos)`,
                        amount: totalAmount,
                        branchId: activeBranch.id,
                        cutId: activeCut.id,
                        folio: safeBase,
                        payload: { legs: fallbackLegs } as unknown as Record<string, unknown>,
                      });
                      pushNotification(
                        'entrada',
                        `Entrada dividida encolada (${safeBase})`,
                        'Red inestable: todas las partes se sincronizarán juntas al reconectar.',
                        { amount: totalAmount },
                      );
                      return;
                    }
                    notifyOtherDevices(
                      'cash_entry',
                      'entrada',
                      `Entrada dividida ${resolvedBase}`,
                      `${preparedLegs.length} métodos de pago · Turno ${legs[0].shift}`,
                      { amount: totalAmount },
                    );
                  }, true);
                }}
                onDeleteOrder={async (orderId) => {
                  if (!activeCut) return;
                  const targetOrder = orders.find((o) => o.id === orderId);
                  const approval = await requestPinAuthorization(
                    `Cancelar venta cerrada ${targetOrder?.folio || orderId}`,
                    'encargado',
                    {
                      sensitiveKey: 'cancelar_venta_cerrada',
                      affectedAmount: targetOrder?.amount,
                      referenceFolio: targetOrder?.folio,
                    },
                  );
                  if (!approval) return;
                  await safeRun(async () => {
                    await bizuService.deleteOrder(activeCut.id, orderId);
                    logAudit(
                      'cancelar_venta_cerrada',
                      `Venta ${targetOrder?.folio || orderId} cancelada (${targetOrder?.description || 'Caja'})`,
                      {
                        amount: targetOrder?.amount ?? 0,
                        authorizedBy: approval.name,
                        authorizerRole: approval.role,
                        reason: approval.reason,
                        referenceFolio: targetOrder?.folio,
                      },
                    );
                  });
                }}
                onAddExpense={async (params) => {
                  if (!activeCut) return;
                  await safeRun(async () => {
                    if (!navigator.onLine) {
                      const safeFolio = generateCollisionFreeFolio({
                        prefix: 'GAS',
                        branchName: activeBranch.name,
                        branchId: activeBranch.id,
                        registerCode: preferences.registerCode,
                      });
                      await enqueueOfflineOp({
                        kind: 'expense',
                        label: `${params.concept} (${params.category})`,
                        amount: params.amount,
                        branchId: activeBranch.id,
                        cutId: activeCut.id,
                        folio: safeFolio,
                        payload: {
                          ...params,
                          folio: safeFolio,
                          attachment: null,
                        } as unknown as Record<string, unknown>,
                      });
                      pushNotification(
                        'salida',
                        `Gasto guardado offline (${safeFolio})`,
                        'Se sincronizará automáticamente al volver internet.',
                        { amount: params.amount },
                      );
                      return;
                    }
                    await bizuService.createExpenseWithReceipt(uid, activeCut.id, params);
                    notifyOtherDevices(
                      'cash_exit',
                      'salida',
                      `Salida ${params.folio}`,
                      `${params.concept} (${params.category}) · Turno ${params.shift}`,
                      { amount: params.amount },
                    );
                  }, true);
                }}
                onDeleteExpense={async (expense) => {
                  if (!activeCut) return;
                  await safeRun(async () => {
                    await bizuService.deleteExpense(activeCut.id, expense.id, expense.hasAttachment);
                  });
                }}
                onAddMovement={async (params) => {
                  if (!activeCut) return;
                  await safeRun(async () => {
                    if (!navigator.onLine) {
                      const safeFolio = generateCollisionFreeFolio({
                        prefix: 'MOV',
                        branchName: activeBranch.name,
                        branchId: activeBranch.id,
                        registerCode: preferences.registerCode,
                      });
                      await enqueueOfflineOp({
                        kind: 'cash_movement',
                        label: `${params.concept} (${params.type})`,
                        amount: params.amount,
                        branchId: activeBranch.id,
                        cutId: activeCut.id,
                        folio: safeFolio,
                        payload: params as unknown as Record<string, unknown>,
                      });
                      pushNotification(
                        params.type === 'entrada' ? 'entrada' : 'salida',
                        `Movimiento guardado offline (${safeFolio})`,
                        'Se sincronizará automáticamente al volver internet.',
                        { amount: params.amount },
                      );
                      return;
                    }
                    await bizuService.createCashMovement(uid, activeCut.id, params);
                    notifyOtherDevices(
                      params.type === 'entrada' ? 'cash_entry' : 'cash_exit',
                      params.type === 'entrada' ? 'entrada' : 'salida',
                      params.type === 'entrada'
                        ? 'Reposición de efectivo'
                        : params.type === 'retiro'
                          ? 'Retiro de caja'
                          : 'Depósito registrado',
                      `${params.concept} · Turno ${params.shift}`,
                      { amount: params.amount },
                    );
                  }, true);
                }}
                onDeleteMovement={async (movementId) => {
                  if (!activeCut) return;
                  const targetMov = movements.find((m) => m.id === movementId);
                  const approval = await requestPinAuthorization(
                    `Eliminar movimiento de caja (${targetMov?.concept || movementId})`,
                    'encargado',
                    {
                      sensitiveKey: 'eliminar_pago',
                      affectedAmount: targetMov?.amount,
                    },
                  );
                  if (!approval) return;
                  await safeRun(async () => {
                    await bizuService.deleteCashMovement(activeCut.id, movementId);
                    logAudit(
                      'eliminar_pago',
                      `Movimiento eliminado: ${targetMov?.concept || movementId}`,
                      {
                        amount: targetMov?.amount ?? 0,
                        authorizedBy: approval.name,
                        authorizerRole: approval.role,
                        reason: approval.reason,
                      },
                    );
                  });
                }}
                onGoToShiftCut={(shift) => {
                  setActiveShift(shift);
                  setActiveTab('corte');
                }}
                onGoToNotebook={() => setActiveTab('notebook')}
                onGoToHistory={() => setActiveTab('historial')}
                onReopenCut={async () => {
                  if (!activeCut) return;
                  if (!ensureCanReopenCut(activeCut.id)) return;
                  const approval = await requestPinAuthorization(
                    `Reabrir jornada cerrada (${activeCut.date})`,
                    'encargado',
                    { sensitiveKey: 'reabrir_cuenta', referenceFolio: activeCut.date },
                  );
                  if (!approval) return;
                  await safeRun(async () => {
                    await bizuService.reopenDailyCut(activeCut.id);
                    logAudit('reapertura_jornada', `Jornada ${activeCut.date} reabierta desde Caja`, {
                      authorizedBy: approval.name,
                      authorizerRole: approval.role,
                      reason: approval.reason,
                      referenceFolio: activeCut.date,
                    });
                    notifyOtherDevices(
                      'shift_cut',
                      'cuenta',
                      'Jornada reabierta',
                      `${activeBranch.name} · ${activeCut.date}`,
                    );
                  });
                }}
              />
            ) : effectiveTab === 'mesas' ? (
              <FloorPlanView
                activeBranch={activeBranch}
                activeCut={activeCut}
                tables={branchFloorTables}
                posAccounts={branchPosAccounts}
                employees={employees}
                operatorName={activeOperatorName}
                onGoToOpenCut={() => setActiveTab('caja')}
                onCreateTable={async (params) => {
                  await safeRun(async () => {
                    await floorTableService.createFloorTable(uid, {
                      branchId: activeBranch.id,
                      ...params,
                    });
                  }, true);
                }}
                onUpdateTableLayout={async (tableId, updates) => {
                  await safeRun(async () => {
                    await floorTableService.updateFloorTableLayout(tableId, updates);
                  }, true);
                }}
                onSaveTablePositions={async (entries) => {
                  await safeRun(async () => {
                    await floorTableService.saveFloorTablePositionsBatch(entries);
                  }, true);
                }}
                onDeleteTable={async (tableId) => {
                  await safeRun(async () => {
                    await floorTableService.deleteFloorTable(tableId);
                    if (activeFloorTableId === tableId) setActiveFloorTableId(null);
                  });
                }}
                onSeedDefaultTables={async () => {
                  await safeRun(async () => {
                    await floorTableService.seedDefaultFloorTables(uid, activeBranch.id);
                  }, true);
                }}
                onOpenTableInPos={async (table, waiterName) => {
                  if (!activeCut || activeCut.status !== 'abierto') {
                    pushNotification(
                      'alerta',
                      'Abre la caja primero',
                      'Inicia la jornada de hoy antes de abrir cuentas en mesas.',
                    );
                    return;
                  }
                  await safeRun(async () => {
                    const existingAcc = table.accountId
                      ? branchPosAccounts.find(
                          (a) => a.id === table.accountId && a.status === 'abierta',
                        )
                      : null;
                    if (!existingAcc) {
                      const newAccId = await bizuService.createPosAccount(uid, {
                        branchId: activeBranch.id,
                        cutId: activeCut.id,
                        name: table.name,
                        items: [],
                        discountType: 'none',
                        discountValue: 0,
                        openedAt: getCurrentHHMM(),
                        status: 'abierta',
                      });
                      await floorTableService.updateFloorTableOperation(table.id, {
                        status: 'ocupada',
                        accountId: newAccId,
                        waiterName: waiterName || activeOperatorName,
                        openedAt: new Date().toISOString(),
                        activeCourse: '',
                      });
                      notifyOtherDevices(
                        'open_account',
                        'cuenta',
                        `Mesa abierta: ${table.name}`,
                        `Atiende ${waiterName || activeOperatorName} (${table.zone})`,
                      );
                    } else if (table.status === 'libre' || table.status === 'sucia') {
                      await floorTableService.updateFloorTableOperation(table.id, {
                        status: 'ocupada',
                        waiterName: waiterName || table.waiterName || activeOperatorName,
                      });
                    }
                    setActiveFloorTableId(table.id);
                    setActiveTab('pos');
                  }, true);
                }}
                onUpdateTableStatus={async (tableId, status, extra) => {
                  await safeRun(async () => {
                    await floorTableService.updateFloorTableOperation(tableId, {
                      status,
                      ...(extra?.waiterName !== undefined ? { waiterName: extra.waiterName } : {}),
                      ...(extra?.accountId !== undefined ? { accountId: extra.accountId } : {}),
                      ...(extra?.openedAt !== undefined ? { openedAt: extra.openedAt } : {}),
                    });
                  });
                }}
                onMergeTables={async (targetTable, sourceTables) => {
                  if (!activeCut) return;
                  await safeRun(async () => {
                    const targetAccount =
                      (targetTable.accountId
                        ? branchPosAccounts.find((a) => a.id === targetTable.accountId)
                        : null) ?? null;
                    const res = await floorTableService.mergeFloorTablesAndAccounts({
                      uid,
                      branchId: activeBranch.id,
                      cutId: activeCut.id,
                      targetTable,
                      targetAccount,
                      sourceTables,
                      posAccounts: branchPosAccounts,
                      waiterName: activeOperatorName,
                    });
                    notifyOtherDevices(
                      'open_account',
                      'cuenta',
                      `Mesas juntas: ${targetTable.name}`,
                      `Se fusionaron ${res.mergedCount} mesa(s) en ${targetTable.name}.`,
                    );
                  }, true);
                }}
                onTransferTableOrItems={async (params) => {
                  if (!activeCut) return;
                  await safeRun(async () => {
                    const targetAccount =
                      (params.targetTable.accountId
                        ? branchPosAccounts.find((a) => a.id === params.targetTable.accountId)
                        : null) ?? null;
                    await floorTableService.transferTableAccountOrItems({
                      uid,
                      branchId: activeBranch.id,
                      cutId: activeCut.id,
                      sourceTable: params.sourceTable,
                      sourceAccount: params.sourceAccount,
                      targetTable: params.targetTable,
                      targetAccount,
                      mode: params.transferMode,
                      selectedItemQtys: params.selectedItemQtys,
                      waiterName: activeOperatorName,
                    });
                    notifyOtherDevices(
                      'open_account',
                      'cuenta',
                      params.transferMode === 'full'
                        ? `Cambio de mesa: ${params.sourceTable.name} → ${params.targetTable.name}`
                        : `Transferencia a ${params.targetTable.name}`,
                      `Cuenta de salón actualizada.`,
                    );
                  }, true);
                }}
              />
            ) : effectiveTab === 'delivery' ? (
              <DeliveryHubView
                activeBranch={activeBranch}
                activeCut={activeCut}
                deliveryOrders={branchDeliveryOrders}
                products={products}
                preferences={preferences}
                onCreateDeliveryOrder={async (params) => {
                  await safeRun(async () => {
                    await deliveryService.createDeliveryOrder(uid, params);
                    if (preferences.soundEnabled) playActionChime('cuenta');
                  }, true);
                }}
                onAcceptAndChargeDelivery={async (order) => {
                  if (!activeCut || activeCut.status !== 'abierto') return;
                  await safeRun(async () => {
                    const meta = DELIVERY_PLATFORM_META[order.platform];
                    const items = parseDeliveryItems(order.itemsJson);
                    const itemsSummary = items.map((i) => `${i.qty}x ${i.name}`).join(', ');
                    const nextFolio = nextOrderFolio(orders);
                    let createdOrderId = '';
                    if (preferences.deliveryConfig.autoRegisterInCutOnAccept) {
                      createdOrderId = await bizuService.createOrder(uid, activeCut.id, {
                        folio: nextFolio,
                        shift: activeShift,
                        time: getCurrentHHMM(),
                        description: `[${meta.label} ${order.externalFolio}] ${order.customerName} · ${itemsSummary}`,
                        paymentMethod: 'transferencia',
                        paymentDetail: `${meta.label} · Com ${order.commissionPercent}% (-${formatCurrency(order.commissionAmount)}) · Neto ${formatCurrency(order.netAmount)}`,
                        amount: order.subtotal,
                      });
                    }
                    await deliveryService.updateDeliveryOrderStatus(order.id, {
                      status: 'aceptado',
                      linkedCutId: activeCut.id,
                      linkedOrderId: createdOrderId,
                    });
                    if (preferences.soundEnabled) playActionChime('entrada');
                    notifyOtherDevices(
                      'pos_sale',
                      'entrada',
                      `Delivery ${meta.label} ${order.externalFolio}`,
                      `${order.customerName} · ${formatCurrency(order.subtotal)} (Neto ${formatCurrency(order.netAmount)})`,
                      { amount: order.subtotal },
                    );
                  }, true);
                }}
                onUpdateDeliveryStatus={async (orderId, status) => {
                  await safeRun(async () => {
                    await deliveryService.updateDeliveryOrderStatus(orderId, { status });
                  }, true);
                }}
                onDeleteDeliveryOrder={async (orderId) => {
                  await safeRun(async () => {
                    await deliveryService.deleteDeliveryOrder(orderId);
                  });
                }}
              />
            ) : effectiveTab === 'cotizaciones' ? (
              <QuotesView
                activeBranch={activeBranch}
                quotes={branchQuotes}
                products={products}
                customers={customers}
                preferences={preferences}
                ticketWidth={ticketWidth}
                hasOpenCut={Boolean(activeCut && activeCut.status === 'abierto')}
                onTicketWidthChange={setTicketWidth}
                onPreferencesChange={setPreferences}
                onCreateQuote={async (params) => {
                  let createdId = '';
                  await safeRun(async () => {
                    createdId = await bizuService.createQuote(uid, params);
                    notifyOtherDevices(
                      'quote_credit',
                      'cuenta',
                      `Cotización ${params.folio}`,
                      `${params.customerName} · ${params.items.length} concepto(s)`,
                      { amount: params.total },
                    );
                  }, true);
                  return createdId;
                }}
                onUpdateQuote={async (quote, updates) => {
                  await safeRun(async () => {
                    await bizuService.updateQuote(quote, updates);
                  }, true);
                }}
                onDeleteQuote={async (quoteId) => {
                  await safeRun(async () => {
                    await bizuService.deleteQuote(quoteId);
                  });
                }}
                onPrintQuoteTicket={handlePrintQuoteTicket}
                onConvertQuoteToPos={async ({ quoteRecord, payload, depositAmount, depositMethod }) => {
                  if (!activeCut || activeCut.status !== 'abierto') {
                    throw new Error(
                      'Abre una jornada primero en Entradas y Salidas para pasar la cotización al POS.',
                    );
                  }
                  await safeRun(async () => {
                    const time = getCurrentHHMM();
                    const cleanDeposit = roundMoney(Math.max(0, Math.min(payload.total, depositAmount)));
                    const posItems: PosOrderItemSnapshot[] = payload.items.map((it, idx) => ({
                      productId: it.productId || `quote_item_${idx + 1}`,
                      sku: '',
                      name: it.name,
                      category: 'Cotización',
                      qty: it.qty,
                      unitPrice: it.unitPrice,
                      ...(it.description ? { note: it.description } : {}),
                      lineTotal: roundMoney(it.qty * it.unitPrice),
                    }));

                    const linkedOrderIds: string[] = [];
                    const accountPayments: PosAccountPaymentEntry[] = [];

                    if (cleanDeposit > 0) {
                      const orderId = await bizuService.createOrder(uid, activeCut.id, {
                        folio: nextOrderFolio(orders),
                        shift: activeShift,
                        time,
                        description: `Anticipo cotización ${payload.folio} (${payload.customerName})`,
                        amount: cleanDeposit,
                        paymentMethod: depositMethod,
                        paymentDetail: `Anticipo ${payload.folio}`,
                      });
                      linkedOrderIds.push(orderId);
                      accountPayments.push({
                        id: generateSafeId('pay'),
                        time,
                        method: depositMethod,
                        amount: cleanDeposit,
                        note: `Anticipo cotización ${payload.folio}`,
                        orderId,
                      });
                    }

                    const newAccountId = await bizuService.createPosAccount(uid, {
                      branchId: activeBranch.id,
                      cutId: activeCut.id,
                      name: `${payload.folio} · ${payload.customerName}`,
                      customerId: payload.customerId ?? '',
                      customerName: payload.customerName,
                      items: posItems,
                      discountType: payload.discountType,
                      discountValue: payload.discountValue,
                      paidAmount: cleanDeposit,
                      payments: accountPayments,
                      linkedOrderIds,
                      notes: payload.notes ?? '',
                      openedAt: time,
                      status: 'abierta',
                    });

                    if (quoteRecord) {
                      await bizuService.updateQuote(quoteRecord, {
                        ...payload,
                        status: 'aceptada',
                        depositAmount: cleanDeposit,
                        convertedAccountId: newAccountId,
                      });
                    } else {
                      await bizuService.createQuote(uid, {
                        ...payload,
                        status: 'aceptada',
                        depositAmount: cleanDeposit,
                        convertedAccountId: newAccountId,
                      });
                    }

                    logAudit(
                      'cotizacion_a_pos',
                      `Cotización ${payload.folio} (${payload.customerName}) convertida a cuenta POS${
                        cleanDeposit > 0 ? ` con anticipo de ${formatCurrency(cleanDeposit)}` : ''
                      }`,
                      { amount: payload.total },
                    );
                    notifyOtherDevices(
                      'quote_credit',
                      'pos',
                      `Cotización ${payload.folio} enviada al POS`,
                      cleanDeposit > 0
                        ? `Cuenta abierta con anticipo de ${formatCurrency(cleanDeposit)} registrado en Caja.`
                        : `Cuenta abierta lista para cobrar en Punto de Venta.`,
                      { amount: payload.total },
                    );
                    setActiveTab('pos');
                  }, true);
                }}
              />
            ) : effectiveTab === 'creditos' ? (
              <ReceivablesView
                activeBranch={activeBranch}
                receivables={branchReceivables}
                customers={customers}
                businessName={preferences.businessName || 'POS & Data'}
                operatorName={activeOperatorName}
                hasOpenCut={Boolean(activeCut && activeCut.status === 'abierto')}
                onCreateReceivable={async (params) => {
                  await safeRun(async () => {
                    await bizuService.createReceivable(uid, {
                      branchId: params.branchId,
                      folio: params.folio,
                      customerId: params.customerId,
                      customerName: params.customerName,
                      customerPhone: params.customerPhone,
                      concept: params.concept,
                      totalAmount: params.totalAmount,
                      initialPayment: params.initialPayment,
                      dueDate: params.dueDate,
                      notes: params.notes,
                    });

                    if (
                      params.registerInitialInCash &&
                      params.initialPayment &&
                      params.initialPayment.amount > 0 &&
                      activeCut &&
                      activeCut.status === 'abierto'
                    ) {
                      await bizuService.createOrder(uid, activeCut.id, {
                        folio: nextOrderFolio(orders),
                        shift: activeShift,
                        time: params.initialPayment.time || getCurrentHHMM(),
                        description: `Anticipo ${params.folio} · ${params.customerName} (${params.concept})`,
                        amount: params.initialPayment.amount,
                        paymentMethod: params.initialPayment.method,
                        paymentDetail: params.folio,
                      });
                    }

                    notifyOtherDevices(
                      'quote_credit',
                      'cuenta',
                      `Crédito ${params.folio} registrado`,
                      `${params.customerName} · Total ${formatCurrency(params.totalAmount)}`,
                      { amount: params.totalAmount },
                    );
                  }, true);
                }}
                onAddPayment={async ({ receivable, amount, method, note, registerInCash }) => {
                  await safeRun(async () => {
                    const time = getCurrentHHMM();
                    const date = activeCut?.date || getTodayIsoDate();
                    await bizuService.addReceivablePayment(receivable, {
                      date,
                      time,
                      amount,
                      method,
                      note,
                      operatorName: activeOperatorName,
                    });

                    if (registerInCash && activeCut && activeCut.status === 'abierto') {
                      await bizuService.createOrder(uid, activeCut.id, {
                        folio: nextOrderFolio(orders),
                        shift: activeShift,
                        time,
                        description: `Abono ${receivable.folio} · ${receivable.customerName}${note ? ` (${note})` : ''}`,
                        amount,
                        paymentMethod: method,
                        paymentDetail: receivable.folio,
                      });
                    }

                    logAudit(
                      'abono_credito',
                      `Abono a ${receivable.folio} (${receivable.customerName})${registerInCash ? ' ingresado a Caja' : ''}`,
                      { amount },
                    );
                    notifyOtherDevices(
                      'quote_credit',
                      'entrada',
                      `Abono recibido (${receivable.folio})`,
                      `${receivable.customerName} · ${formatCurrency(amount)}`,
                      { amount },
                    );
                  }, true);
                }}
                onDeleteReceivable={async (receivableId) => {
                  const approval = await requestPinAuthorization(
                    'Eliminar cuenta por cobrar',
                    'encargado',
                    { sensitiveKey: 'eliminar_pago', referenceFolio: receivableId },
                  );
                  if (!approval) return;
                  await safeRun(async () => {
                    await bizuService.deleteReceivable(receivableId);
                    logAudit('eliminacion', `Cuenta por cobrar eliminada (${receivableId})`, {
                      authorizedBy: approval.name,
                      authorizerRole: approval.role,
                      reason: approval.reason,
                      referenceFolio: receivableId,
                    });
                  });
                }}
              />
            ) : effectiveTab === 'inventario' ? (
              <InventorySuppliersView
                uid={uid}
                activeBranch={activeBranch}
                products={products}
                suppliers={branchSuppliers}
                movements={branchInventoryMovements}
                purchaseOrders={purchaseOrders}
                businessName={preferences.businessName || 'POS & Data'}
                operatorName={activeOperatorName}
                hasOpenCut={Boolean(activeCut && activeCut.status === 'abierto')}
                onRecordMovement={async (params) => {
                  await safeRun(async () => {
                    const date = activeCut?.date || getTodayIsoDate();
                    const time = getCurrentHHMM();
                    const res = await bizuService.recordInventoryMovementAndAdjustStock(uid, {
                      branchId: activeBranch.id,
                      product: params.product,
                      type: params.type,
                      quantityDelta: params.quantityDelta,
                      unitCost: params.unitCost,
                      updateProductCost: params.updateProductCost,
                      supplierId: params.supplierId,
                      supplierName: params.supplierName,
                      reason: params.reason,
                      operatorName: activeOperatorName,
                      date,
                      time,
                    });

                    const totalCost = roundMoney(params.unitCost * Math.abs(params.quantityDelta));
                    if (
                      params.registerPurchaseInCash &&
                      params.type === 'compra' &&
                      totalCost > 0 &&
                      activeCut &&
                      activeCut.status === 'abierto'
                    ) {
                      await bizuService.createExpenseWithReceipt(uid, activeCut.id, {
                        folio: nextExpenseFolio(date, expenses),
                        shift: activeShift,
                        managerName: activeOperatorName,
                        time,
                        category: 'Insumos',
                        concept: `Compra inv.: ${Math.abs(params.quantityDelta)}x ${params.product.name}${
                          params.supplierName ? ` (${params.supplierName})` : ''
                        }`,
                        amount: totalCost,
                        receiptType: 'nota',
                        receiptNote: params.supplierName ? `Proveedor: ${params.supplierName}` : 'Compra inventario',
                        attachment: null,
                      });
                    }

                    logAudit(
                      'ajuste_inventario',
                      `${params.type.toUpperCase()} ${params.product.name} (${params.quantityDelta > 0 ? '+' : ''}${params.quantityDelta}) → Stock ${res.newStock}`,
                      { amount: totalCost },
                    );
                    notifyOtherDevices(
                      'inventory',
                      params.type === 'compra' ? 'salida' : 'cuenta',
                      `Kardex actualizado: ${params.product.name}`,
                      `Nuevo stock: ${res.newStock} unidad(es)`,
                      { amount: totalCost > 0 ? totalCost : undefined },
                    );
                  }, true);
                }}
                onSyncProductCost={async (product, computedCost) => {
                  await safeRun(async () => {
                    await bizuService.updateProduct(product, {
                      cost: roundMoney(Math.max(0, computedCost)),
                    });
                    logAudit(
                      'ajuste_inventario',
                      `Costo de receta sincronizado: ${product.name} → ${formatCurrency(computedCost)}`,
                      { amount: computedCost },
                    );
                  }, true);
                }}
                onCreateSupplier={async (params) => {
                  await safeRun(async () => {
                    await bizuService.createSupplier(uid, params);
                  }, true);
                }}
                onUpdateSupplier={async (supplier, updates) => {
                  await safeRun(async () => {
                    await bizuService.updateSupplier(supplier, updates);
                  }, true);
                }}
                onDeleteSupplier={async (supplierId) => {
                  await safeRun(async () => {
                    await bizuService.deleteSupplier(supplierId);
                  });
                }}
                onBulkRestockTo100={async (targets) => {
                  let result: { updatedCount: number; kardexLogged?: boolean } = {
                    updatedCount: 0,
                    kardexLogged: false,
                  };
                  await safeRun(async () => {
                    const date = activeCut?.date || getTodayIsoDate();
                    const time = getCurrentHHMM();
                    result = await bizuService.bulkRestockProductsToTarget(uid, {
                      branchId: activeBranch.id,
                      products: targets,
                      targetStock: 100,
                      operatorName: activeOperatorName,
                      date,
                      time,
                    });
                    if (result.updatedCount > 0) {
                      logAudit(
                        'ajuste_inventario',
                        `Restock masivo a 100 unidades aplicado en ${activeBranch.name} (${result.updatedCount} producto(s))`,
                      );
                      notifyOtherDevices(
                        'inventory',
                        'cuenta',
                        `Restock masivo a 100 (${activeBranch.name})`,
                        `${result.updatedCount} producto(s) actualizados a 100 unidades`,
                      );
                    }
                  }, true);
                  return result;
                }}
              />
            ) : effectiveTab === 'preparacion' ? (
              <KitchenRecipesView
                activeBranch={activeBranch}
                businessName={preferences.businessName}
                prepTickets={branchPrepTickets}
                products={products.filter(
                  (p) => p.branchId === 'all' || p.branchId === activeBranch.id,
                )}
                preferences={preferences}
                onCreatePrepTicket={async (params) => {
                  await safeRun(async () => {
                    await bizuService.createPrepTicket(uid, {
                      ...params,
                      cutId: activeCut?.id ?? '',
                    });
                    notifyOtherDevices(
                      'kitchen_kds',
                      'cuenta',
                      `Comanda ${params.folio} creada`,
                      `${params.accountName} · ${params.station}`,
                    );
                  }, true);
                }}
                onUpdatePrepStatus={async (ticketId, status) => {
                  await safeRun(async () => {
                    const targetTicket = branchPrepTickets.find((t) => t.id === ticketId);
                    await bizuService.updatePrepTicketStatus(
                      ticketId,
                      status,
                      status === 'listo' || status === 'entregado' ? getCurrentHHMM() : '',
                    );
                    if (targetTicket) {
                      notifyOtherDevices(
                        'kitchen_kds',
                        'cuenta',
                        `Preparación ${targetTicket.folio}: ${status.toUpperCase()}`,
                        `${targetTicket.accountName} · ${targetTicket.station}`,
                      );
                    }
                  });
                }}
                onDeletePrepTicket={async (ticketId) => {
                  await safeRun(async () => {
                    await bizuService.deletePrepTicket(ticketId);
                  });
                }}
                onPrintPrepTicket={handlePrintPrepTicket}
                onUpdateProduct={async (product, updates) => {
                  await safeRun(async () => {
                    await bizuService.updateProduct(product, updates);
                  });
                }}
              />
            ) : effectiveTab === 'facturacion' ? (
              <SatInvoicingView
                activeBranch={activeBranch}
                cfdiInvoices={branchCfdiInvoices}
                recentOrders={orders}
                customers={customers}
                preselectedCustomer={satPreselectedCustomer}
                onClearPreselectedCustomer={() => setSatPreselectedCustomer(null)}
                preferences={preferences}
                onPreferencesChange={setPreferences}
                onCreateCfdi={async (params) => {
                  await safeRun(async () => {
                    await bizuService.createCfdiInvoice(uid, params);
                    logAudit(
                      'cfdi_registro',
                      `CFDI 4.0 ${params.folio} para ${params.rfcReceptor} (${params.razonSocial})`,
                      { amount: params.total },
                    );
                    notifyOtherDevices(
                      'quote_credit',
                      'cuenta',
                      `Solicitud CFDI ${params.folio}`,
                      `${params.rfcReceptor} · ${formatCurrency(params.total)}`,
                      { amount: params.total },
                    );
                  }, true);
                }}
                onUpdateCfdi={async (invoice, updates) => {
                  await safeRun(async () => {
                    await bizuService.updateCfdiInvoice(invoice, updates);
                  }, true);
                }}
                onDeleteCfdi={async (invoiceId) => {
                  await safeRun(async () => {
                    await bizuService.deleteCfdiInvoice(invoiceId);
                  });
                }}
                onOpenSelfInvoicePortal={() => setSelfInvoicePortalOpen(true)}
              />
            ) : effectiveTab === 'lealtad' ? (
              <LoyaltyPromosRefundsView
                uid={uid}
                businessName={preferences.businessName}
                activeBranch={activeBranch}
                branches={branches}
                activeCut={activeCut}
                orders={orders}
                products={products}
                customers={customers}
                receivables={receivables}
                quotes={quotes}
                cfdiInvoices={cfdiInvoices}
                deliveryOrders={deliveryOrders}
                promotions={promotions}
                refunds={refunds}
                preferences={preferences}
                operatorName={activeOperatorName}
                operatorRole={preferences.operatorRole}
                onUpdatePreferences={setPreferences}
                onJumpToInvoice={(customer) => {
                  setSatPreselectedCustomer(customer);
                  handleSelectSectionGuarded('facturacion');
                }}
                onJumpToQuotes={() => handleSelectSectionGuarded('cotizaciones')}
                onJumpToReceivables={() => handleSelectSectionGuarded('creditos')}
                onNotify={(title, message, amount) =>
                  notifyOtherDevices('staff_loyalty', 'cuenta', title, message, { amount })
                }
              />
            ) : effectiveTab === 'personal' ? (
              <StaffAttendanceTipsView
                uid={uid}
                activeBranch={activeBranch}
                branches={branches}
                activeCut={activeCut}
                businessName={preferences.businessName}
                soundEnabled={preferences.soundEnabled}
                employees={employees}
                attendanceLogs={attendanceLogs}
                tipCommissions={tipCommissions}
                onPostPayrollExpense={async (row, fromDate, toDate) => {
                  if (!activeCut || activeCut.status !== 'abierto') {
                    throw new Error('Abre una jornada de caja primero para pagar nómina.');
                  }
                  const payload = buildPayrollCashExpensePayload(row, fromDate, toDate);
                  if (payload.amount <= 0) {
                    throw new Error('El total a pagar debe ser mayor a $0.00.');
                  }
                  const date = activeCut.date || getTodayIsoDate();
                  const time = getCurrentHHMM();
                  await safeRun(async () => {
                    await bizuService.createExpenseWithReceipt(uid, activeCut.id, {
                      folio: nextExpenseFolio(date, expenses),
                      shift: activeShift,
                      managerName: activeOperatorName,
                      time,
                      category: payload.category,
                      concept: payload.concept,
                      amount: payload.amount,
                      receiptType: 'nota',
                      receiptNote: payload.receiptNote,
                      attachment: null,
                    });
                    logAudit(
                      'checador_asistencia',
                      `${payload.concept} · ${formatCurrency(payload.amount)}`,
                      { amount: payload.amount },
                    );
                    notifyOtherDevices(
                      'cash_exit',
                      'salida',
                      `Pago de nómina: ${row.employee.name}`,
                      `${formatCurrency(payload.amount)} descontado de Caja (Turno ${activeShift})`,
                      { amount: payload.amount },
                    );
                  }, true);
                }}
                onJumpToCashDesk={() => handleSelectSectionGuarded('caja')}
                onNotify={(title, message, amount) =>
                  notifyOtherDevices('staff_loyalty', 'cuenta', title, message, { amount })
                }
              />
            ) : effectiveTab === 'multisucursal' ? (
              <MultiBranchDashboardView
                uid={uid}
                branches={branches}
                activeBranchId={activeBranch.id}
                dailyCuts={cuts}
                liveActiveCutDataset={liveActiveCutDataset}
                products={products}
                receivables={receivables}
                onSwitchToBranch={(branch) => handleUnlockBranch(branch.id)}
              />
            ) : effectiveTab === 'config' ? (
              <SettingsView
                theme={theme}
                onThemeChange={setTheme}
                bgImage={bgImage}
                bgOpacity={bgOpacity}
                onBgImageChange={setBgImage}
                onBgOpacityChange={setBgOpacity}
                ticketWidth={ticketWidth}
                onTicketWidthChange={setTicketWidth}
                includeExpensesOnTicket={includeExpensesOnTicket}
                onIncludeExpensesChange={setIncludeExpensesOnTicket}
                preferences={preferences}
                onPreferencesChange={setPreferences}
                activeBranch={activeBranch}
                branches={branches}
                onSelectBranch={(branchId) => {
                  if (resolvedPermissions.sucursal === false) {
                    handleRestrictedAccess('sucursal', 'Cambiar Sucursal');
                    return;
                  }
                  const target = branches.find((b) => b.id === branchId && b.active);
                  if (!target) return;
                  handleUnlockBranch(target.id, { stayOnCurrentTab: true });
                  pushNotification(
                    'info',
                    'Sucursal cambiada',
                    `Ahora estás operando en ${target.name}.`,
                    { playSound: false },
                  );
                }}
                userEmail={user.email ?? ''}
                uid={uid}
                userDisplayName={resolvedDisplayName}
                onUpdateDisplayName={handleUpdateDisplayName}
                isAdmin={isAdmin}
                cutsCount={cuts.length}
                employees={employees}
                products={products}
                customers={customers}
                suppliers={suppliers}
                onBatchUpsertProducts={async (items) => {
                  let res = { created: 0, updated: 0 };
                  await safeRun(async () => {
                    res = await bizuService.upsertProductsBatch(uid, items);
                  }, true);
                  return res;
                }}
                onCreateProduct={async (params) => {
                  await safeRun(async () => {
                    await bizuService.createProduct(uid, params);
                  }, true);
                }}
                onUpdateProduct={async (product, updates) => {
                  await safeRun(async () => {
                    await bizuService.updateProduct(product, updates);
                  }, true);
                }}
                onDeleteProduct={async (productId) => {
                  await safeRun(async () => {
                    await bizuService.deleteProduct(productId);
                  }, true);
                }}
                onDeleteProductsByCategory={async (options) => {
                  let deleted = 0;
                  await safeRun(async () => {
                    deleted = await bizuService.deleteProductsByCategory(uid, options);
                  }, true);
                  return deleted;
                }}
                onCreateCustomer={async (params) => {
                  await safeRun(async () => {
                    await bizuService.createCustomer(uid, params);
                  }, true);
                }}
                onDeleteCustomer={async (customerId) => {
                  await safeRun(async () => {
                    await bizuService.deleteCustomer(customerId);
                  }, true);
                }}
                onDeleteCustomersBatch={async (options) => {
                  let deleted = 0;
                  await safeRun(async () => {
                    deleted = await bizuService.deleteCustomersBatch(uid, options);
                  }, true);
                  return deleted;
                }}
                onCreateSupplier={async (params) => {
                  await safeRun(async () => {
                    await bizuService.createSupplier(uid, params);
                  }, true);
                }}
                onDeleteSupplier={async (supplierId) => {
                  await safeRun(async () => {
                    await bizuService.deleteSupplier(supplierId);
                  }, true);
                }}
                onDeleteSuppliersBatch={async (options) => {
                  let deleted = 0;
                  await safeRun(async () => {
                    deleted = await bizuService.deleteSuppliersBatch(uid, options);
                  }, true);
                  return deleted;
                }}
                onDeleteSalesByScope={async (options) => {
                  let res = { deletedOrders: 0, affectedCuts: 0 };
                  await safeRun(async () => {
                    res = await bizuService.deleteSalesByScope(uid, {
                      ...options,
                      isAdmin,
                    });
                  }, true);
                  return res;
                }}
                onDeleteExpensesByScope={async (options) => {
                  let res = { deletedExpenses: 0, affectedCuts: 0 };
                  await safeRun(async () => {
                    res = await bizuService.deleteExpensesByScope(uid, {
                      ...options,
                      isAdmin,
                    });
                  }, true);
                  return res;
                }}
                employeesCount={employees.length}
                branchesCount={branches.length}
                registeredUsersCount={registeredUsers.length}
                runtimePlatform={runtimePlatform}
                appUpdateInfo={appUpdateInfo}
                checkingUpdates={checkingUpdates}
                updateCheckFeedback={updateCheckFeedback}
                onCheckForUpdates={() => void handleCheckForUpdates(true)}
                onApplyAppUpdate={() => applyAppUpdate(appUpdateInfo)}
                onSendTestRemoteNotification={handleSendTestRemoteNotification}
                activeOperatorSession={activeOperatorSession}
                securitySettings={securitySettings}
                onSaveSecuritySettings={async (next, options) => {
                  await safeRun(async () => {
                    await extService.saveSecuritySettings(uid, next, options);
                  }, true);
                }}
                onCreateEmployee={async (name, role, options) => {
                  await safeRun(async () => {
                    await bizuService.createEmployee(uid, name, role, options);
                  }, true);
                }}
                onUpdateEmployee={async (emp, updates) => {
                  await safeRun(async () => {
                    await bizuService.updateEmployee(emp, updates);
                  }, true);
                }}
                onRequestOwnerSwitch={() =>
                  setOperatorModalState({ open: true, mandatory: false, defaultTarget: 'owner' })
                }
                onExportLocalBackup={handleExportLocalBackup}
                onBuildEditableTxt={handleBuildEditableTxt}
                onImportEditableTxt={handleImportEditableTxt}
                onDownloadInstallerZip={handleDownloadInstallerZip}
                onSwitchBranch={() => {
                  if (resolvedPermissions.sucursal === false) {
                    handleRestrictedAccess('sucursal', 'Cambiar Sucursal');
                    return;
                  }
                  handleLockBranch();
                }}
                onPrintSampleReceipt={handlePrintCustomerReceipt}
                onOpenSelfInvoicePortal={() => setSelfInvoicePortalOpen(true)}
                onPurgeAllNumericRecords={async () => {
                  let result: { deletedCuts: number; deletedItems: number } | undefined;
                  await safeRun(async () => {
                    result = await bizuService.purgeAllNumericRecords(uid);
                    pendingCreatedCutIdRef.current = null;
                    setSelectedCutId(null);
                  });
                  return result;
                }}
                onFullDatabaseReset={handleFullDatabaseReset}
              />
            ) : effectiveTab === 'base' ? (
              <DatabaseView
                employees={employees}
                branches={branches}
                customers={customers}
                auditLogs={branchAuditLogs}
                activeBranchId={activeBranch.id}
                businessSector={preferences.businessSector}
                businessName={preferences.businessName || 'POS & Data'}
                onAddEmployee={async (name, role, options) => {
                  await safeRun(async () => {
                    await bizuService.createEmployee(uid, name, role, options);
                  });
                }}
                onUpdateEmployee={async (emp, updates) => {
                  await safeRun(async () => {
                    await bizuService.updateEmployee(emp, updates);
                  });
                }}
                onDeleteEmployee={async (id) => {
                  await safeRun(async () => {
                    await bizuService.deleteEmployee(id);
                  });
                }}
                onAddBranch={async (name, address, passcode) => {
                  await safeRun(async () => {
                    await bizuService.createBranch(uid, name, address, passcode);
                  });
                }}
                onUpdateBranch={async (br, updates) => {
                  await safeRun(async () => {
                    await bizuService.updateBranch(br, updates);
                  });
                }}
                onDeleteBranch={async (id) => {
                  await safeRun(async () => {
                    await bizuService.deleteBranch(id);
                    if (id === unlockedBranchId) handleLockBranch();
                  });
                }}
                onAddCustomer={async (params) => {
                  await safeRun(async () => {
                    await bizuService.createCustomer(uid, params);
                  });
                }}
                onUpdateCustomer={async (customer, updates) => {
                  await safeRun(async () => {
                    await bizuService.updateCustomer(customer, updates);
                  });
                }}
                onDeleteCustomer={async (id) => {
                  await safeRun(async () => {
                    await bizuService.deleteCustomer(id);
                  });
                }}
              />
            ) : effectiveTab === 'notebook' ? (
              <NotebookPreviewView
                cut={activeCut}
                summary={daySummary}
                cuts={branchCuts}
                activeBranchName={activeBranch.name}
                businessName={preferences.businessName || 'POS & Data'}
                businessSector={preferences.businessSector}
                orders={orders}
                expenses={expenses}
                movements={movements}
                activeShift={activeShift}
                onActiveShiftChange={setActiveShift}
                onSelectCut={(cutId) => {
                  pendingCreatedCutIdRef.current = null;
                  setSelectedCutId(cutId);
                }}
                onReprintCutTicket={handlePrintTicket}
                onGoToShiftCut={(shift) => {
                  setActiveShift(shift);
                  setActiveTab('corte');
                }}
                onCreateNewCut={() => setActiveTab('caja')}
              />
            ) : effectiveTab === 'estadisticas' ? (
              <StatisticsView
                uid={uid}
                activeBranch={activeBranch}
                cuts={branchCuts}
                liveActiveCutDataset={liveActiveCutDataset}
                products={products}
                posAccounts={branchPosAccounts}
                auditLogs={branchAuditLogs}
                totalAccountAuditCount={auditLogs.length}
                canResetAuditLogs={Boolean(isAdmin || activeOperatorSession?.type === 'owner')}
                onResetAuditLogs={async (scope) => {
                  if (!isAdmin && activeOperatorSession?.type !== 'owner') {
                    throw new Error(
                      'Solo el Dueño o Administrador puede reiniciar la auditoría antifraude.',
                    );
                  }
                  const approval = await requestPinAuthorization(
                    scope === 'all'
                      ? 'Reiniciar toda la base de datos de Auditoría Antifraude'
                      : `Reiniciar lista de Auditoría Antifraude (${activeBranch.name})`,
                    'dueno',
                  );
                  if (!approval) {
                    return { deletedCount: 0, cancelled: true };
                  }
                  let deletedCount = 0;
                  await safeRun(async () => {
                    deletedCount = await bizuService.clearAuditLogs(
                      uid,
                      scope === 'branch' ? { branchId: activeBranch.id } : undefined,
                    );
                  }, true);
                  return { deletedCount };
                }}
                businessName={preferences.businessName || 'POS & Data'}
                businessSector={preferences.businessSector}
                onGoToOpenCut={() => setActiveTab('caja')}
              />
            ) : effectiveTab === 'historial' || !activeCut || !daySummary ? (
              <HistoryAndNewCutView
                uid={uid}
                cuts={branchCuts}
                selectedCutId={selectedCutId}
                liveActiveCutDataset={liveActiveCutDataset}
                activeBranch={activeBranch}
                branches={branches}
                employees={employees}
                isAdmin={Boolean(isAdmin || activeOperatorSession?.type === 'owner')}
                defaultOpeningFund1={preferences.defaultOpeningFund1}
                defaultOpeningFund2={preferences.defaultOpeningFund2}
                onSwitchBranch={handleLockBranch}
                onSelectCut={(cutId) => {
                  pendingCreatedCutIdRef.current = null;
                  setSelectedCutId(cutId);
                  setActiveTab('caja');
                }}
                onCreateCut={async (params) => {
                  await safeRun(async () => {
                    await createValidatedDailyCut(params);
                    setActiveTab('menu');
                  }, true);
                }}
                onFirstTimeSetup={async (params) => {
                  await safeRun(async () => {
                    const { branchId } = await bizuService.seedInitialSetup(
                      uid,
                      params.branchName,
                      params.shift1Manager,
                      params.shift2Manager,
                    );
                    handleUnlockBranch(branchId);
                    const newCutId = await bizuService.createDailyCut(uid, {
                      date: params.date,
                      branchId,
                      branchName: params.branchName,
                      shift1Manager: params.shift1Manager,
                      shift2Manager: params.shift2Manager,
                      shift1OpeningFund: params.openingFund1,
                      shift2OpeningFund: params.openingFund2,
                    });
                    pendingCreatedCutIdRef.current = newCutId;
                    setSelectedCutId(newCutId);
                    setActiveTab('caja');
                  }, true);
                }}
                onDeleteCut={async (cutId) => {
                  const targetCut = branchCuts.find((c) => c.id === cutId);
                  const approval = await requestPinAuthorization(
                    `Eliminar corte del historial (${targetCut?.date || cutId})`,
                    'encargado',
                    { sensitiveKey: 'cancelar_venta_cerrada', referenceFolio: targetCut?.date },
                  );
                  if (!approval) return;
                  await safeRun(async () => {
                    await bizuService.deleteDailyCutWithSubcollections(uid, cutId);
                    logAudit(
                      'eliminacion',
                      `Corte del ${targetCut?.date || cutId} eliminado desde Historial`,
                      {
                        authorizedBy: approval.name,
                        authorizerRole: approval.role,
                        reason: approval.reason,
                        referenceFolio: targetCut?.date,
                      },
                    );
                    if (selectedCutId === cutId) {
                      pendingCreatedCutIdRef.current = null;
                      setSelectedCutId(null);
                    }
                  });
                }}
                onReopenCut={async (cutId) => {
                  if (!ensureCanReopenCut(cutId)) return;
                  const targetCut = branchCuts.find((c) => c.id === cutId);
                  const approval = await requestPinAuthorization(
                    `Reabrir jornada cerrada (${targetCut?.date || cutId})`,
                    'encargado',
                    { sensitiveKey: 'reabrir_cuenta', referenceFolio: targetCut?.date },
                  );
                  if (!approval) return;
                  await safeRun(async () => {
                    await bizuService.reopenDailyCut(cutId);
                    logAudit(
                      'reapertura_jornada',
                      `Jornada ${targetCut?.date || cutId} reabierta desde Historial`,
                      {
                        authorizedBy: approval.name,
                        authorizerRole: approval.role,
                        reason: approval.reason,
                        referenceFolio: targetCut?.date,
                      },
                    );
                    pendingCreatedCutIdRef.current = null;
                    setSelectedCutId(cutId);
                    setActiveTab('caja');
                  });
                }}
                onPurgeAllNumericRecords={async () => {
                  let result: { deletedCuts: number; deletedItems: number } | undefined;
                  await safeRun(async () => {
                    result = await bizuService.purgeAllNumericRecords(uid);
                    pendingCreatedCutIdRef.current = null;
                    setSelectedCutId(null);
                  });
                  return result;
                }}
                onExportExcelPeriod={handleExportExcelPeriod}
              />
            ) : effectiveTab === 'corte' ? (
              <ShiftCutView
                cut={activeCut}
                summary={daySummary}
                movements={movements}
                activeShift={activeShift}
                defaultValidatorName={resolvedDisplayName || activeOperatorName || ''}
                onActiveShiftChange={setActiveShift}
                onUpdateCashValues={async (values) => {
                  await safeRun(async () => {
                    await bizuService.updateDailyCutCashValues(activeCut.id, values);
                  });
                }}
                onRecordShift1Checkpoint={async (params) => {
                  await safeRun(async () => {
                    const res = await bizuService.recordShift1Checkpoint(activeCut.id, {
                      shift1ActualCash: params.shift1ActualCash,
                      checkpointBy: params.checkpointBy,
                      ...(params.transferToShift2Opening
                        ? { shift2OpeningFund: params.shift1ActualCash }
                        : {}),
                    });
                    notifyOtherDevices(
                      'shift_cut',
                      'cuenta',
                      'Checkpoint Turno 1 registrado',
                      `${activeBranch.name} · ${res.checkpointBy} (${res.checkpointAt}) · Jornada abierta en Turno 2`,
                      { amount: params.shift1ActualCash },
                    );
                    if (params.printPartialTicket) {
                      handlePrintShift1CheckpointTicket();
                    }
                    setActiveShift('2');
                  }, true);
                }}
                onPrintShift1Checkpoint={handlePrintShift1CheckpointTicket}
                onAddMovement={async (params) => {
                  await safeRun(async () => {
                    if (!navigator.onLine) {
                      const safeFolio = generateCollisionFreeFolio({
                        prefix: 'MOV',
                        branchName: activeBranch.name,
                        branchId: activeBranch.id,
                        registerCode: preferences.registerCode,
                      });
                      await enqueueOfflineOp({
                        kind: 'cash_movement',
                        label: `${params.concept} (${params.type})`,
                        amount: params.amount,
                        branchId: activeBranch.id,
                        cutId: activeCut.id,
                        folio: safeFolio,
                        payload: params as unknown as Record<string, unknown>,
                      });
                      pushNotification(
                        params.type === 'entrada' ? 'entrada' : 'salida',
                        `Movimiento guardado offline (${safeFolio})`,
                        'Se sincronizará automáticamente al volver internet.',
                        { amount: params.amount },
                      );
                      return;
                    }
                    await bizuService.createCashMovement(uid, activeCut.id, params);
                    notifyOtherDevices(
                      params.type === 'entrada' ? 'cash_entry' : 'cash_exit',
                      params.type === 'entrada' ? 'entrada' : 'salida',
                      params.type === 'entrada'
                        ? 'Entrada de caja'
                        : params.type === 'retiro'
                          ? 'Retiro de caja'
                          : 'Depósito registrado',
                      `${params.concept} · Turno ${params.shift}`,
                      { amount: params.amount },
                    );
                  }, true);
                }}
                onDeleteMovement={async (movementId) => {
                  const targetMov = movements.find((m) => m.id === movementId);
                  const approval = await requestPinAuthorization(
                    `Eliminar movimiento de caja (${targetMov?.concept || movementId})`,
                    'encargado',
                    {
                      sensitiveKey: 'eliminar_pago',
                      affectedAmount: targetMov?.amount,
                    },
                  );
                  if (!approval) return;
                  await safeRun(async () => {
                    await bizuService.deleteCashMovement(activeCut.id, movementId);
                    logAudit(
                      'eliminar_pago',
                      `Movimiento eliminado desde Corte: ${targetMov?.concept || movementId}`,
                      {
                        amount: targetMov?.amount ?? 0,
                        authorizedBy: approval.name,
                        authorizerRole: approval.role,
                        reason: approval.reason,
                      },
                    );
                  });
                }}
              />
            ) : (
              <ClosingAndTicketView
                cut={activeCut}
                summary={daySummary}
                cuts={branchCuts}
                orders={orders}
                expenses={expenses}
                movements={movements}
                ticketWidth={ticketWidth}
                onTicketWidthChange={setTicketWidth}
                includeExpensesOnTicket={includeExpensesOnTicket}
                onIncludeExpensesChange={setIncludeExpensesOnTicket}
                ticketConfig={preferences.ticketConfig}
                isAdmin={Boolean(isAdmin || activeOperatorSession?.type === 'owner')}
                defaultValidatorName={resolvedDisplayName || 'Encargado'}
                onSelectCut={(cutId) => {
                  pendingCreatedCutIdRef.current = null;
                  setSelectedCutId(cutId);
                }}
                onOpenNotebook={() => setActiveTab('notebook')}
                onSaveObservations={async (obs) => {
                  await safeRun(async () => {
                    await bizuService.updateDailyCutObservations(activeCut.id, obs);
                  });
                }}
                onCloseCut={async (closedBy, obs) => {
                  const approval = await requestPinAuthorization(
                    `Cerrar jornada definitiva (${activeCut.date})`,
                    'encargado',
                    { referenceFolio: activeCut.date, affectedAmount: daySummary.totalSales },
                  );
                  if (!approval) return;
                  await safeRun(async () => {
                    await bizuService.closeDailyCut(activeCut.id, closedBy, obs);
                    logAudit('cierre_jornada', `Jornada ${activeCut.date} cerrada por ${closedBy}`, {
                      amount: daySummary.totalSales,
                      authorizedBy: approval.name,
                      authorizerRole: approval.role,
                      reason: approval.reason,
                      referenceFolio: activeCut.date,
                    });
                    notifyOtherDevices(
                      'shift_cut',
                      'cuenta',
                      `Jornada cerrada (${activeCut.date})`,
                      `Validada por ${closedBy}`,
                      { amount: daySummary.totalSales },
                    );
                  });
                }}
                onReopenCut={async () => {
                  if (!ensureCanReopenCut(activeCut.id)) return;
                  const approval = await requestPinAuthorization(
                    `Reabrir jornada cerrada (${activeCut.date})`,
                    'encargado',
                    { sensitiveKey: 'reabrir_cuenta', referenceFolio: activeCut.date },
                  );
                  if (!approval) return;
                  await safeRun(async () => {
                    await bizuService.reopenDailyCut(activeCut.id);
                    logAudit('reapertura_jornada', `Jornada ${activeCut.date} reabierta desde Cierre`, {
                      authorizedBy: approval.name,
                      authorizerRole: approval.role,
                      reason: approval.reason,
                      referenceFolio: activeCut.date,
                    });
                    notifyOtherDevices(
                      'shift_cut',
                      'cuenta',
                      `Jornada reabierta (${activeCut.date})`,
                      `${activeBranch.name} lista para edición`,
                    );
                  });
                }}
                onPrintTicket={handlePrintTicket}
              />
            )}
          </Suspense>
          <footer className="no-print mt-6 pt-3 border-t border-[var(--border-subtle)]/60 flex items-center justify-end">
            <span className="text-[11px] font-mono-num tracking-wide text-[var(--text-muted)]">
              POS &amp; Data v{CURRENT_APP_VERSION} · {runtimePlatform}
            </span>
          </footer>
          </main>
        </div>

      {/* Modal global de autorización con PIN de Encargado / Dueño + motivo obligatorio */}
      <PinAuthModal
        request={pinAuthState?.request ?? null}
        employees={employees}
        ownerName={resolvedDisplayName}
        ownerPasscodeSalt={securitySettings.ownerPasscodeSalt}
        ownerPasscodeHash={securitySettings.ownerPasscodeHash}
        onAuthorized={(authorizer) => {
          const resolver = pinAuthState?.resolve;
          setPinAuthState(null);
          resolver?.(authorizer);
        }}
        onCancel={() => {
          const resolver = pinAuthState?.resolve;
          setPinAuthState(null);
          resolver?.(null);
        }}
      />

      {/* Modal de Gestor de Usuario y Contraseñas por Empleado / Dueño */}
      <OperatorSessionModal
        open={operatorModalState.open}
        mandatory={operatorModalState.mandatory}
        defaultTarget={operatorModalState.defaultTarget}
        ownerDisplayName={resolvedDisplayName}
        employees={employees}
        activeSession={activeOperatorSession}
        securitySettings={securitySettings}
        onSelectSession={handleSelectOperatorSession}
        onChangeOwnPassword={handleChangeOwnPassword}
        onClose={() => setOperatorModalState({ open: false })}
      />

      {/* Sistema de Notificaciones en Tiempo Real (Toasts + Historial del Turno) */}
      <NotificationToastStack
        toasts={activeToasts}
        onDismissToast={(id) => setActiveToasts((prev) => prev.filter((t) => t.id !== id))}
      />
      <NotificationCenterDrawer
        open={notifDrawerOpen}
        notifications={notifications}
        onClose={() => setNotifDrawerOpen(false)}
        onMarkAllRead={() =>
          setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
        }
        onClearAll={() => setNotifications([])}
      />

      {/* Aviso interactivo de nueva actualización (Web, Android APK y Windows EXE) */}
      {updatePromptElement}

      {/* Thermal Ticket Print Mount (Hidden on screen, exclusive content during window.print()) */}
      <Suspense fallback={null}>
        {prepTicketToPrint ? (
          <KitchenPrepTicket
            ticket={prepTicketToPrint}
            branchName={activeBranch.name}
            businessName={preferences.businessName || 'POS & Data'}
            width={ticketWidth}
            ticketConfig={preferences.ticketConfig}
            isPrintMount
          />
        ) : quoteToPrint ? (
          <QuoteThermalTicket
            quote={quoteToPrint}
            width={ticketWidth}
            ticketConfig={preferences.ticketConfig}
            quoteConfig={preferences.quoteImageConfig}
            fallbackBusinessName={preferences.businessName}
            fallbackLogoDataUrl={preferences.businessLogoDataUrl}
            isPrintMount
          />
        ) : customerReceiptToPrint ? (
          <CustomerSaleTicket
            receipt={customerReceiptToPrint}
            width={ticketWidth}
            config={preferences.ticketConfig}
            enableSelfInvoiceQr={preferences.pacConfig.enableTicketSelfInvoiceQr}
            selfInvoiceBaseUrl={preferences.pacConfig.publicPortalBaseUrl}
            issuerFiscal={{
              rfc: preferences.cfdiIssuerRfc,
              name: preferences.cfdiIssuerName || preferences.businessName,
              regimen: preferences.cfdiIssuerRegimen,
              cp: preferences.cfdiIssuerCp,
            }}
            isPrintMount
          />
        ) : (
          activeCut &&
          daySummary && (
            <ThermalTicket
              cut={activeCut}
              summary={daySummary}
              expenses={expenses}
              movements={movements}
              width={ticketWidth}
              includeExpensesDetail={includeExpensesOnTicket}
              config={preferences.ticketConfig}
              scope={cutTicketScopeToPrint}
              isPrintMount
            />
          )
        )}
      </Suspense>
    </>
  );
}
