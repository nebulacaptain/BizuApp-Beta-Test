import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  Bell,
  Briefcase,
  Building2,
  Check,
  ChevronRight,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  FileArchive,
  FileText,
  FolderSync,
  HardDrive,
  HelpCircle,
  History,
  ImagePlus,
  Keyboard,
  Lock,
  Maximize2,
  MessageSquarePlus,
  Minimize2,
  Monitor,
  Palette,
  Plug,
  Printer,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Store,
  Trash2,
  Upload,
  User,
  Volume2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { localDbPersistenceActive } from '../firebase';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import type {
  BatchUpsertProductInput,
  FullResetResult,
  TxtImportResult,
} from '../services/bizuService';
import {
  LIMITS,
  LIVE_EVENT_CATEGORY_LIST,
  PAYMENT_METHOD_LABELS,
  PRIMARY_PAYMENT_METHODS,
  SENSITIVE_ACTION_META,
  THEME_PRESETS,
  type Branch,
  type CustomerRecord,
  type Employee,
  type LiveEventCategory,
  type Product,
  type SupplierRecord,
  type ThemeId,
  type TicketWidth,
} from '../types/bizu';
import {
  APP_VERSION,
  AUTO_LOCK_OPTIONS,
  CURRENCY_OPTIONS,
  DEFAULT_APP_PREFERENCES,
  DEFAULT_NOTIFICATION_SETTINGS,
  DEFAULT_QUOTE_IMAGE_CUSTOMIZATION,
  DEFAULT_TICKET_CUSTOMIZATION,
  DISPLAY_RESOLUTION_PRESETS,
  OPERATOR_ROLES,
  playActionChime,
  sanitizeQuickAmounts,
  type AppPreferences,
  type DisplayResolutionPreset,
} from '../utils/appPreferences';
import {
  CURRENT_APP_VERSION,
  GITHUB_RELEASES_URL,
  GITHUB_REPO,
  cancelDesktopUpdateDownload,
  openGithubReleaseManually,
  subscribeToDesktopUpdateProgress,
  type AppUpdateDownloadProgress,
  type AppUpdateInfo,
  type ApplyAppUpdateResult,
  type RuntimePlatform,
} from '../utils/appUpdater';
import {
  PATCH_CHANGE_LABELS,
  PATCH_NOTES,
  getNextPatchVersion,
} from '../utils/patchNotes';
import { compressBackgroundImage } from '../utils/media';
import {
  createLinkedTxtFile,
  isFileSystemAccessSupported,
  readTxtFromHandle,
  writeTxtToHandle,
  type WritableTxtFileHandle,
} from '../utils/txtDatabase';
import {
  buildAndDownloadAndroidKit,
  buildAndDownloadWindowsKit,
  resolvePublicAppUrl,
} from '../utils/installerKit';
import {
  connectEscPosSerialPrinter,
  disconnectEscPosSerialPrinter,
  getConnectedEscPosPrinterStatus,
  triggerCashDrawerOpen,
} from '../utils/thermalEscPos';
import type { OperatorRole } from '../types/bizu';
import {
  clearPasscodeFailures,
  getPasscodeLockoutRemainingMs,
  recordPasscodeFailure,
  verifyBranchPasscode,
} from '../utils/crypto';
import {
  createDefaultSecuritySettings,
  type ActiveOperatorSession,
  type SecuritySettingsRecord,
} from '../utils/securityPermissions';
import { PWAInstallButton } from './PWAInstallButton';
import type { CustomerReceiptData } from './CustomerSaleTicket';
import { TicketCustomizer } from './TicketCustomizer';
import { HelpGuideView } from './HelpGuideView';
import { SecuritySettingsPanel } from './SecuritySettingsPanel';
import { PrinterManagerPanel } from './PrinterManagerPanel';
import { IntegrationsSettingsPanel } from './IntegrationsSettingsPanel';
import { SoftRestaurantMigrationPanel } from './SoftRestaurantMigrationPanel';
import { SuggestionsPanel } from './SuggestionsPanel';

type SettingsSection =
  | 'general'
  | 'migracion'
  | 'integraciones'
  | 'notificaciones'
  | 'seguridad'
  | 'apariencia'
  | 'sync'
  | 'impresion'
  | 'sugerencias'
  | 'parches'
  | 'ayuda';

interface Props {
  theme: ThemeId;
  onThemeChange: (theme: ThemeId) => void;
  bgImage: string | null;
  bgOpacity: number;
  onBgImageChange: (dataUrl: string | null) => void;
  onBgOpacityChange: (opacity: number) => void;
  ticketWidth: TicketWidth;
  onTicketWidthChange: (width: TicketWidth) => void;
  includeExpensesOnTicket: boolean;
  onIncludeExpensesChange: (val: boolean) => void;
  preferences: AppPreferences;
  onPreferencesChange: (next: AppPreferences) => void;
  activeBranch: Branch | null;
  branches?: Branch[];
  onSelectBranch?: (branchId: string) => void;
  userEmail: string;
  uid?: string;
  userDisplayName: string;
  onUpdateDisplayName: (newName: string) => Promise<void>;
  isAdmin: boolean;
  cutsCount: number;
  employees?: Employee[];
  products?: Product[];
  customers?: CustomerRecord[];
  suppliers?: SupplierRecord[];
  onBatchUpsertProducts?: (items: BatchUpsertProductInput[]) => Promise<{ created: number; updated: number }>;
  onCreateProduct?: (params: {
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
    active?: boolean;
  }) => Promise<void>;
  onUpdateProduct?: (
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
      active: boolean;
    }>,
  ) => Promise<void>;
  onDeleteProduct?: (productId: string) => Promise<void>;
  onDeleteProductsByCategory?: (options?: {
    category?: string;
    branchId?: string;
  }) => Promise<number>;
  onCreateCustomer?: (params: {
    branchId: string;
    name: string;
    phone?: string;
    reference?: string;
    notes?: string;
  }) => Promise<void>;
  onDeleteCustomer?: (customerId: string) => Promise<void>;
  onDeleteCustomersBatch?: (options?: { branchId?: string }) => Promise<number>;
  onCreateSupplier?: (params: {
    branchId: string;
    name: string;
    contactName?: string;
    phone?: string;
    email?: string;
    category?: string;
    rfc?: string;
    notes?: string;
  }) => Promise<void>;
  onDeleteSupplier?: (supplierId: string) => Promise<void>;
  onDeleteSuppliersBatch?: (options?: {
    branchId?: string;
    category?: string;
  }) => Promise<number>;
  onDeleteSalesByScope?: (options?: {
    branchId?: string;
  }) => Promise<{ deletedOrders: number; affectedCuts: number }>;
  onDeleteExpensesByScope?: (options?: {
    branchId?: string;
    category?: string;
  }) => Promise<{ deletedExpenses: number; affectedCuts: number }>;
  employeesCount: number;
  branchesCount: number;
  registeredUsersCount: number;
  runtimePlatform?: RuntimePlatform;
  appUpdateInfo?: AppUpdateInfo | null;
  checkingUpdates?: boolean;
  updateCheckFeedback?: string | null;
  onCheckForUpdates?: () => void;
  onApplyAppUpdate?: () => Promise<ApplyAppUpdateResult | void>;
  onSendTestRemoteNotification?: () => Promise<boolean>;
  activeOperatorSession?: ActiveOperatorSession;
  securitySettings?: SecuritySettingsRecord;
  onSaveSecuritySettings?: (
    next: SecuritySettingsRecord,
    options?: { newOwnerPasscode?: string; clearOwnerPasscode?: boolean },
  ) => Promise<void>;
  onCreateEmployee?: (
    name: string,
    role: string,
    options?: { accessRole?: OperatorRole; pin?: string },
  ) => Promise<void>;
  onUpdateEmployee?: (
    employee: Employee,
    updates: { accessRole?: OperatorRole; pin?: string; clearPin?: boolean },
  ) => Promise<void>;
  onRequestOwnerSwitch?: () => void;
  onExportLocalBackup: () => Promise<void>;
  onBuildEditableTxt: () => Promise<string>;
  onImportEditableTxt: (txtContent: string) => Promise<TxtImportResult | void>;
  onDownloadInstallerZip: (appUrlOverride?: string) => Promise<void>;
  onSwitchBranch: () => void;
  onPrintSampleReceipt: (receipt: CustomerReceiptData) => void;
  onPurgeAllNumericRecords: () => Promise<{ deletedCuts: number; deletedItems: number } | void>;
  onFullDatabaseReset: () => Promise<FullResetResult | void>;
  onOpenSelfInvoicePortal?: () => void;
}

const SECTION_TABS: {
  id: SettingsSection;
  label: string;
  hint: string;
  icon: typeof SlidersHorizontal;
}[] = [
  {
    id: 'general',
    label: 'Negocio y Caja',
    hint: 'Sucursal, nombre, logo, IVA y caja',
    icon: SlidersHorizontal,
  },
  {
    id: 'migracion',
    label: 'Base de Datos',
    hint: 'Agrega, borra por categoría e importa datos',
    icon: Database,
  },
  {
    id: 'integraciones',
    label: 'Integraciones',
    hint: 'SAT Facturapi, terminales y delivery',
    icon: Plug,
  },
  {
    id: 'notificaciones',
    label: 'Notificaciones',
    hint: 'Alertas en vivo y actualizaciones',
    icon: Bell,
  },
  {
    id: 'seguridad',
    label: 'Seguridad',
    hint: 'Usuarios, contraseñas y permisos',
    icon: ShieldCheck,
  },
  {
    id: 'apariencia',
    label: 'Apariencia',
    hint: 'Temas, resolución y fondo visual',
    icon: Palette,
  },
  {
    id: 'sync',
    label: 'PC, Android, iOS y .txt',
    hint: 'Instaladores y sincronización móvil',
    icon: Smartphone,
  },
  {
    id: 'impresion',
    label: 'Tickets y Datos',
    hint: 'Impresoras ESC/POS, ticket y respaldos',
    icon: Printer,
  },
  {
    id: 'sugerencias',
    label: 'Sugerencias',
    hint: 'Buzón de mejoras, reportes y bandeja',
    icon: MessageSquarePlus,
  },
  {
    id: 'parches',
    label: 'Notas del parche',
    hint: 'Historial breve de versiones y cambios',
    icon: History,
  },
  {
    id: 'ayuda',
    label: 'Ayuda y Guía',
    hint: 'Manual rápido y atajos de teclado',
    icon: HelpCircle,
  },
];

export function SettingsView({
  theme,
  onThemeChange,
  bgImage,
  bgOpacity,
  onBgImageChange,
  onBgOpacityChange,
  ticketWidth,
  onTicketWidthChange,
  includeExpensesOnTicket,
  onIncludeExpensesChange,
  preferences,
  onPreferencesChange,
  activeBranch,
  branches = [],
  onSelectBranch,
  userEmail,
  uid = '',
  userDisplayName,
  onUpdateDisplayName,
  isAdmin,
  cutsCount,
  employees = [],
  products = [],
  customers = [],
  suppliers = [],
  onBatchUpsertProducts,
  onCreateProduct,
  onUpdateProduct,
  onDeleteProduct,
  onDeleteProductsByCategory,
  onCreateCustomer,
  onDeleteCustomer,
  onDeleteCustomersBatch,
  onCreateSupplier,
  onDeleteSupplier,
  onDeleteSuppliersBatch,
  onDeleteSalesByScope,
  onDeleteExpensesByScope,
  employeesCount,
  branchesCount,
  registeredUsersCount,
  runtimePlatform = 'Web',
  appUpdateInfo = null,
  checkingUpdates = false,
  updateCheckFeedback = null,
  onCheckForUpdates,
  onApplyAppUpdate,
  onSendTestRemoteNotification,
  activeOperatorSession,
  securitySettings,
  onSaveSecuritySettings,
  onCreateEmployee,
  onUpdateEmployee,
  onRequestOwnerSwitch,
  onExportLocalBackup,
  onBuildEditableTxt,
  onImportEditableTxt,
  onDownloadInstallerZip,
  onSwitchBranch,
  onPrintSampleReceipt,
  onPurgeAllNumericRecords,
  onFullDatabaseReset,
  onOpenSelfInvoicePortal,
}: Props) {
  const isOnline = useOnlineStatus();
  const fileRef = useRef<HTMLInputElement>(null);
  const logoFileRef = useRef<HTMLInputElement>(null);
  const txtImportRef = useRef<HTMLInputElement>(null);

  const [section, setSection] = useState<SettingsSection>('general');
  const [mobileSectionPicked, setMobileSectionPicked] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);

  // Profile & operation preferences state
  const [nameInput, setNameInput] = useState(userDisplayName);
  const [savingName, setSavingName] = useState(false);
  const [nameMsg, setNameMsg] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);

  const [quickAmountsText, setQuickAmountsText] = useState(() =>
    preferences.quickAmounts.join(', '),
  );
  const [prefsSavedMsg, setPrefsSavedMsg] = useState<string | null>(null);
  const [escPosStatus, setEscPosStatus] = useState(() => getConnectedEscPosPrinterStatus());
  const [escPosMsg, setEscPosMsg] = useState<string | null>(null);
  const [escPosErr, setEscPosErr] = useState<string | null>(null);

  // Branch switcher state (Negocio y Caja)
  const branchPinInputRef = useRef<HTMLInputElement>(null);
  const activeBranches = useMemo(() => branches.filter((b) => b.active), [branches]);
  const [targetBranchId, setTargetBranchId] = useState<string>(activeBranch?.id ?? '');
  const [branchSwitchPasscode, setBranchSwitchPasscode] = useState('');
  const [showBranchSwitchPass, setShowBranchSwitchPass] = useState(false);
  const [branchSwitchBusy, setBranchSwitchBusy] = useState(false);
  const [branchSwitchError, setBranchSwitchError] = useState<string | null>(null);
  const [branchSwitchMsg, setBranchSwitchMsg] = useState<string | null>(null);

  useEffect(() => {
    setTargetBranchId(activeBranch?.id ?? '');
    setBranchSwitchPasscode('');
    setBranchSwitchError(null);
  }, [activeBranch?.id]);

  useEffect(() => {
    setTargetBranchId((prev) => {
      if (prev && activeBranches.some((b) => b.id === prev)) return prev;
      return activeBranch?.id ?? activeBranches[0]?.id ?? '';
    });
  }, [activeBranches, activeBranch?.id]);

  const selectedTargetBranch = useMemo(
    () => activeBranches.find((b) => b.id === targetBranchId) ?? null,
    [activeBranches, targetBranchId],
  );
  const isDifferentTargetBranch = Boolean(
    selectedTargetBranch && selectedTargetBranch.id !== activeBranch?.id,
  );
  const targetBranchHasPasscode = Boolean(
    selectedTargetBranch?.passcodeHash && selectedTargetBranch?.passcodeSalt,
  );
  const needsPasscodeToSwitch = isDifferentTargetBranch && targetBranchHasPasscode;

  async function handleDirectBranchSwitch() {
    setBranchSwitchError(null);
    setBranchSwitchMsg(null);
    const target = activeBranches.find((b) => b.id === targetBranchId);
    if (!target) {
      setBranchSwitchError('Selecciona una sucursal válida.');
      return;
    }
    if (target.id === activeBranch?.id) {
      setBranchSwitchMsg(`Ya estás trabajando en ${target.name}.`);
      return;
    }
    if (!onSelectBranch) {
      onSwitchBranch();
      return;
    }

    const hasPasscode = Boolean(target.passcodeHash && target.passcodeSalt);
    if (!hasPasscode) {
      setBranchSwitchError(
        `${target.name} aún no tiene PIN configurado. Abre "Pantalla de sucursales / Crear nueva" para asignarle su PIN primero.`,
      );
      return;
    }

    const lockScope = `branch_unlock_${target.id}`;
    const lockoutMs = getPasscodeLockoutRemainingMs(lockScope);
    if (lockoutMs > 0) {
      setBranchSwitchError(
        `Demasiados intentos fallidos. Espera ${Math.max(1, Math.ceil(lockoutMs / 1000))}s para volver a intentar.`,
      );
      return;
    }
    if (!branchSwitchPasscode.trim()) {
      setBranchSwitchError(`Digita el PIN o contraseña de ${target.name} para cambiar.`);
      branchPinInputRef.current?.focus();
      return;
    }

    setBranchSwitchBusy(true);
    try {
      const ok = await verifyBranchPasscode(
        branchSwitchPasscode,
        target.passcodeSalt ?? '',
        target.passcodeHash ?? '',
      );
      if (!ok) {
        const failRes = recordPasscodeFailure(lockScope);
        setBranchSwitchError(
          failRes.lockedMs > 0
            ? `Demasiados intentos fallidos. Sucursal bloqueada por ${Math.ceil(failRes.lockedMs / 1000)}s.`
            : `PIN incorrecto (te quedan ${failRes.remainingBeforeLock} intento${failRes.remainingBeforeLock === 1 ? '' : 's'}).`,
        );
        return;
      }
      clearPasscodeFailures(lockScope);
    } finally {
      setBranchSwitchBusy(false);
    }

    onSelectBranch(target.id);
    setBranchSwitchPasscode('');
    setBranchSwitchMsg(`Sucursal cambiada a ${target.name}.`);
  }

  useEffect(() => {
    setNameInput(userDisplayName);
  }, [userDisplayName]);

  useEffect(() => {
    setQuickAmountsText(preferences.quickAmounts.join(', '));
  }, [preferences.quickAmounts]);

  // Appearance & Display state
  const [uploadingBg, setUploadingBg] = useState(false);
  const [bgError, setBgError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false,
  );
  const [fullscreenError, setFullscreenError] = useState<string | null>(null);
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>(() =>
    typeof window !== 'undefined'
      ? { w: window.innerWidth, h: window.innerHeight }
      : { w: 1440, h: 900 },
  );

  useEffect(() => {
    function handleFsChange() {
      setIsFullscreen(Boolean(document.fullscreenElement));
    }
    function handleResize() {
      setViewportSize({ w: window.innerWidth, h: window.innerHeight });
    }
    document.addEventListener('fullscreenchange', handleFsChange);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  async function handleToggleFullscreen() {
    setFullscreenError(null);
    try {
      if (!document.fullscreenElement) {
        if (!document.documentElement.requestFullscreen) {
          setFullscreenError('Tu navegador no admite pantalla completa desde botón; presiona F11.');
          return;
        }
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      setFullscreenError(
        'No se pudo activar pantalla completa en esta vista. Abre la app en una pestaña directa o presiona F11.',
      );
    }
  }

  // Admin maintenance states
  const [confirmPurge, setConfirmPurge] = useState(false);
  const [purging, setPurging] = useState(false);
  const [purgeStatus, setPurgeStatus] = useState<string | null>(null);

  const [confirmFullReset, setConfirmFullReset] = useState(false);
  const [resettingAll, setResettingAll] = useState(false);
  const [fullResetStatus, setFullResetStatus] = useState<string | null>(null);

  // QR, backup, .txt & .zip states
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [exportingBackup, setExportingBackup] = useState(false);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [backupErr, setBackupErr] = useState<string | null>(null);

  const [linkedTxtHandle, setLinkedTxtHandle] = useState<WritableTxtFileHandle | null>(null);
  const [txtBusy, setTxtBusy] = useState(false);
  const [txtFeedback, setTxtFeedback] = useState<string | null>(null);
  const [txtError, setTxtError] = useState<string | null>(null);
  const [zipBusy, setZipBusy] = useState(false);
  const [zipMsg, setZipMsg] = useState<string | null>(null);
  const [zipErr, setZipErr] = useState<string | null>(null);
  const canLinkNativeTxt = isFileSystemAccessSupported();
  const [customOrigin, setCustomOrigin] = useState<string>(() =>
    typeof window !== 'undefined' ? resolvePublicAppUrl(window.location.origin) : '',
  );

  const normalizedOrigin = customOrigin.trim().replace(/\/+$/, '') ||
    (typeof window !== 'undefined' ? resolvePublicAppUrl(window.location.origin) : '');

  const pairingUrl = normalizedOrigin
    ? activeBranch
      ? `${normalizedOrigin}/?branch=${encodeURIComponent(activeBranch.id)}`
      : normalizedOrigin
    : '';

  useEffect(() => {
    let active = true;
    if (!pairingUrl) return;
    import('qrcode')
      .then((QRCode) =>
        QRCode.toDataURL(pairingUrl, {
          width: 220,
          margin: 2,
          color: {
            dark: '#090612',
            light: '#FFFFFF',
          },
        }),
      )
      .then((url) => {
        if (active && url.startsWith('data:image/png;base64,')) {
          setQrDataUrl(url);
        }
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [pairingUrl]);

  const [sendingTestNotif, setSendingTestNotif] = useState(false);
  const [testNotifFeedback, setTestNotifFeedback] = useState<string | null>(null);
  const [applyingUpdateNow, setApplyingUpdateNow] = useState(false);
  const [desktopUpdateProgress, setDesktopUpdateProgress] =
    useState<AppUpdateDownloadProgress | null>(null);
  const [desktopUpdateError, setDesktopUpdateError] = useState<{
    message: string;
    releaseUrl?: string;
  } | null>(null);

  useEffect(() => {
    return subscribeToDesktopUpdateProgress((next) => {
      setDesktopUpdateProgress(next);
      if (next.phase === 'error' || next.phase === 'cancelled') {
        setApplyingUpdateNow(false);
      }
    });
  }, []);

  const notifSettings = preferences.notificationSettings ?? DEFAULT_NOTIFICATION_SETTINGS;

  function updatePref<K extends keyof AppPreferences>(key: K, value: AppPreferences[K]) {
    onPreferencesChange({ ...preferences, [key]: value });
    setPrefsSavedMsg('Preferencia guardada.');
  }

  function updateNotifSettings(patch: Partial<AppPreferences['notificationSettings']>) {
    onPreferencesChange({
      ...preferences,
      notificationSettings: {
        ...notifSettings,
        ...patch,
        categories: {
          ...notifSettings.categories,
          ...(patch.categories ?? {}),
        },
      },
    });
    setPrefsSavedMsg('Preferencia de notificaciones guardada.');
  }

  function toggleNotificationCategory(catId: LiveEventCategory) {
    updateNotifSettings({
      categories: {
        ...notifSettings.categories,
        [catId]: !notifSettings.categories[catId],
      },
    });
  }

  function setAllNotificationCategories(enabled: boolean) {
    const nextCats = { ...notifSettings.categories };
    for (const item of LIVE_EVENT_CATEGORY_LIST) {
      nextCats[item.id] = enabled;
    }
    updateNotifSettings({ categories: nextCats });
  }

  async function handleTriggerTestRemoteNotification() {
    if (!onSendTestRemoteNotification) return;
    setSendingTestNotif(true);
    setTestNotifFeedback(null);
    try {
      const ok = await onSendTestRemoteNotification();
      setTestNotifFeedback(
        ok
          ? 'Aviso de prueba enviado. Aparecerá en los demás dispositivos abiertos con esta cuenta y sucursal (no en este equipo).'
          : 'No se pudo enviar la prueba. Verifica tu conexión a internet.',
      );
    } finally {
      setSendingTestNotif(false);
    }
  }

  function handleSaveQuickAmounts() {
    const nums = quickAmountsText
      .split(/[,;\s]+/)
      .map((s) => parseFloat(s))
      .filter((n) => Number.isFinite(n));
    const sanitized = sanitizeQuickAmounts(nums);
    onPreferencesChange({ ...preferences, quickAmounts: sanitized });
    setQuickAmountsText(sanitized.join(', '));
    setPrefsSavedMsg('Montos rápidos actualizados.');
  }

  async function handleSaveDisplayName(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setNameError('Escribe tu nombre completo.');
      return;
    }
    setSavingName(true);
    setNameError(null);
    setNameMsg(null);
    try {
      await onUpdateDisplayName(trimmed);
      setNameMsg('Nombre actualizado en tu cuenta.');
    } catch (err) {
      setNameError(err instanceof Error ? err.message : 'No se pudo actualizar tu nombre.');
    } finally {
      setSavingName(false);
    }
  }

  async function handleCopyPairingLink() {
    if (!pairingUrl) return;
    try {
      await navigator.clipboard.writeText(pairingUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2400);
    } catch {
      // Clipboard API unavailable
    }
  }

  async function handleBackupDownload() {
    setExportingBackup(true);
    setBackupMsg(null);
    setBackupErr(null);
    try {
      await onExportLocalBackup();
      setBackupMsg('Respaldo local JSON descargado en tu equipo.');
    } catch (err) {
      setBackupErr(err instanceof Error ? err.message : 'No se pudo generar el respaldo JSON.');
    } finally {
      setExportingBackup(false);
    }
  }

  async function handleDownloadZipKit() {
    setZipBusy(true);
    setZipMsg(null);
    setZipErr(null);
    try {
      await onDownloadInstallerZip(normalizedOrigin);
      setZipMsg(
        'Kit POSData-v1.0-Windows-Android-iOS-Kit.zip descargado. Incluye instalador inmediato para Windows, compilador de .exe, proyecto .apk (Android) y guía/lanzador gratis para iPhone/iPad (iOS).',
      );
    } catch (err) {
      setZipErr(err instanceof Error ? err.message : 'No se pudo generar el archivo .zip.');
    } finally {
      setZipBusy(false);
    }
  }

  function formatImportSummary(res: TxtImportResult | void): string {
    if (!res) return 'Cambios del archivo .txt sincronizados.';
    const total =
      res.createdBranches +
      res.updatedBranches +
      res.createdEmployees +
      res.updatedEmployees +
      res.updatedCuts;
    if (total === 0) {
      return 'Archivo .txt leído correctamente: no había diferencias nuevas por aplicar.';
    }
    return `Cambios sincronizados desde .txt: ${res.createdBranches} sucursal(es) nueva(s), ${res.updatedBranches} actualizada(s), ${res.createdEmployees} empleado(s) nuevo(s), ${res.updatedEmployees} actualizado(s), ${res.updatedCuts} jornada(s) actualizada(s).`;
  }

  async function handleLinkOrCreateTxt() {
    setTxtBusy(true);
    setTxtError(null);
    setTxtFeedback(null);
    try {
      const content = await onBuildEditableTxt();
      if (window.bizuDesktop?.isDesktop) {
        await window.bizuDesktop.writeTxtDb(content);
        const path = await window.bizuDesktop.getTxtDbPath();
        setTxtFeedback(`Archivo .txt actualizado en ${path}`);
        return;
      }
      const handle = await createLinkedTxtFile(content);
      if (handle) {
        setLinkedTxtHandle(handle);
        setTxtFeedback(
          `Archivo "${handle.name}" creado y vinculado en tu PC. Puedes editarlo en Bloc de notas y presionar "Aplicar cambios del .txt".`,
        );
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setTxtError(err instanceof Error ? err.message : 'No se pudo crear el archivo .txt.');
    } finally {
      setTxtBusy(false);
    }
  }

  async function handleRefreshLinkedTxt() {
    setTxtBusy(true);
    setTxtError(null);
    setTxtFeedback(null);
    try {
      const content = await onBuildEditableTxt();
      if (window.bizuDesktop?.isDesktop) {
        await window.bizuDesktop.writeTxtDb(content);
        setTxtFeedback('Archivo local POSData-BaseDeDatos.txt actualizado con los últimos datos.');
        return;
      }
      if (linkedTxtHandle) {
        await writeTxtToHandle(linkedTxtHandle, content);
        setTxtFeedback(`Archivo "${linkedTxtHandle.name}" actualizado en tu PC.`);
      }
    } catch (err) {
      setTxtError(err instanceof Error ? err.message : 'No se pudo actualizar el archivo .txt.');
    } finally {
      setTxtBusy(false);
    }
  }

  async function handleApplyFromLinkedTxt() {
    setTxtBusy(true);
    setTxtError(null);
    setTxtFeedback(null);
    try {
      let raw = '';
      if (window.bizuDesktop?.isDesktop) {
        raw = await window.bizuDesktop.readTxtDb();
      } else if (linkedTxtHandle) {
        raw = await readTxtFromHandle(linkedTxtHandle);
      } else {
        return;
      }
      const res = await onImportEditableTxt(raw);
      setTxtFeedback(formatImportSummary(res));
    } catch (err) {
      setTxtError(err instanceof Error ? err.message : 'No se pudieron aplicar los cambios del .txt.');
    } finally {
      setTxtBusy(false);
    }
  }

  async function handleDownloadEditableTxt() {
    setTxtBusy(true);
    setTxtError(null);
    setTxtFeedback(null);
    try {
      const content = await onBuildEditableTxt();
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'POSData-BaseDeDatos.txt';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setTxtFeedback(
        'Archivo POSData-BaseDeDatos.txt descargado. Edítalo en Bloc de notas y súbelo cuando quieras.',
      );
    } catch (err) {
      setTxtError(err instanceof Error ? err.message : 'No se pudo generar el archivo .txt.');
    } finally {
      setTxtBusy(false);
    }
  }

  async function handleUploadEditedTxt(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setTxtBusy(true);
    setTxtError(null);
    setTxtFeedback(null);
    try {
      const raw = await file.text();
      const res = await onImportEditableTxt(raw);
      setTxtFeedback(formatImportSummary(res));
    } catch (err) {
      setTxtError(err instanceof Error ? err.message : 'No se pudo importar el archivo .txt.');
    } finally {
      setTxtBusy(false);
      e.target.value = '';
    }
  }

  async function handleBgFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBgError(null);
    setUploadingBg(true);
    try {
      const compressed = await compressBackgroundImage(file);
      onBgImageChange(compressed);
    } catch (err) {
      setBgError(err instanceof Error ? err.message : 'No se pudo cargar la foto de fondo.');
    } finally {
      setUploadingBg(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function handleLogoFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoError(null);
    try {
      if (!file.type.startsWith('image/')) {
        setLogoError('Selecciona una imagen PNG, JPG o WebP.');
        return;
      }
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const i = new Image();
          i.onload = () => resolve(i);
          i.onerror = () => reject(new Error('No se pudo leer el logotipo.'));
          i.src = String(reader.result);
        };
        reader.onerror = () => reject(new Error('No se pudo abrir la imagen.'));
        reader.readAsDataURL(file);
      });
      const maxDim = 180;
      const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * ratio));
      canvas.height = Math.max(1, Math.round(img.height * ratio));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('No se pudo procesar el logotipo.');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/png', 0.9);
      updatePref('businessLogoDataUrl', dataUrl);
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'No se pudo cargar el logotipo.');
    } finally {
      if (logoFileRef.current) logoFileRef.current.value = '';
    }
  }

  async function handlePurge() {
    setPurging(true);
    setPurgeStatus(null);
    try {
      const res = await onPurgeAllNumericRecords();
      setConfirmPurge(false);
      if (res) {
        setPurgeStatus(
          `Listo: se eliminaron ${res.deletedCuts} jornada(s) y ${res.deletedItems} registro(s) numéricos. Empleados y sucursales intactos.`,
        );
      } else {
        setPurgeStatus('Registros numéricos eliminados.');
      }
    } finally {
      setPurging(false);
    }
  }

  async function handleFullReset() {
    setResettingAll(true);
    setFullResetStatus(null);
    try {
      const res = await onFullDatabaseReset();
      setConfirmFullReset(false);
      if (res) {
        setFullResetStatus(
          `Reinicio total completado: ${res.deletedBranches} sucursal(es), ${res.deletedUsers} usuario(s), ${res.deletedEmployees} empleado(s) y ${res.deletedCuts} jornada(s) eliminados.`,
        );
      } else {
        setFullResetStatus('Base de datos reiniciada por completo desde cero.');
      }
    } finally {
      setResettingAll(false);
    }
  }

  const activeTabMeta =
    SECTION_TABS.find((t) => t.id === section) ?? SECTION_TABS[0];
  const ActiveTabIcon = activeTabMeta.icon;

  function handleSelectSettingsTab(tabId: SettingsSection) {
    setSection(tabId);
    setMobileSectionPicked(true);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Encabezado limpio de Configuración (en móvil/tablet cuando hay una pestaña abierta se reemplaza por la barra de regreso) */}
      <div className={`min-w-0 ${mobileSectionPicked ? 'hidden lg:block' : 'block'}`}>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
          Configuración
        </h1>
        <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-1">
          Selecciona a qué pestaña deseas entrar para ajustar tu negocio, integraciones, seguridad, apariencia o impresoras.
        </p>
      </div>

      {/* Barra superior de regreso en móvil y tablet cuando ya se eligió una pestaña */}
      {mobileSectionPicked && (
        <div className="lg:hidden flex items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => {
              setMobileSectionPicked(false);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="bizu-btn-secondary inline-flex items-center gap-2 px-3.5 min-h-[44px] rounded-xl text-xs font-bold shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
            <span>Configuración</span>
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              <ActiveTabIcon className="w-4 h-4" />
            </span>
            <span className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)] truncate">
              {activeTabMeta.label}
            </span>
          </div>
        </div>
      )}

      {/* Layout maestro: en móvil/tablet primero el selector completo y al elegir solo el contenido; en escritorio lateral compacto + contenido amplio */}
      <div className="grid grid-cols-1 lg:grid-cols-[232px_minmax(0,1fr)] gap-4 lg:gap-5 items-start">
        <nav
          aria-label="Secciones de configuración"
          className={`${
            mobileSectionPicked ? 'hidden lg:grid' : 'grid'
          } grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3 lg:gap-2.5 lg:sticky lg:top-24`}
        >
          {SECTION_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectSettingsTab(tab.id)}
                aria-current={active ? 'page' : undefined}
                className={`group text-left p-4 lg:p-3.5 rounded-xl border transition-colors cursor-pointer flex items-center gap-3.5 lg:gap-3 min-h-[72px] lg:min-h-[62px] ${
                  active
                    ? 'lg:bg-[var(--accent-primary-soft)] lg:border-[var(--accent-primary)] bg-[var(--bg-surface)] border-[var(--border-strong)] shadow-sm'
                    : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] hover:border-[var(--accent-secondary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <span
                  className={`w-11 h-11 lg:w-9 lg:h-9 rounded-xl lg:rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                    active
                      ? 'lg:bg-[var(--accent-primary)] lg:text-[var(--accent-primary-fg)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                      : 'bg-[var(--bg-subtle)] text-[var(--accent-secondary)] group-hover:bg-[var(--accent-primary-soft)] group-hover:text-[var(--accent-primary)]'
                  }`}
                >
                  <Icon className="w-5 h-5 lg:w-4 lg:h-4 shrink-0" />
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={`block font-display text-sm font-bold leading-snug ${
                      active
                        ? 'lg:text-[var(--accent-primary)] text-[var(--text-primary)]'
                        : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {tab.label}
                  </span>
                  <span className="block text-xs lg:text-[11px] text-[var(--text-muted)] leading-snug mt-0.5 line-clamp-2">
                    {tab.hint}
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--accent-primary)] shrink-0 lg:hidden" />
              </button>
            );
          })}
        </nav>

        <div className={`min-w-0 space-y-6 ${mobileSectionPicked ? 'block' : 'hidden lg:block'}`}>
          {/* SECCIÓN 1: NEGOCIO MULTI-GIRO, MARCA BLANCA, CAJA Y PERFIL */}
          {section === 'general' && (
        <div className="space-y-6">
          {/* Cambio rápido de Sucursal Activa */}
          <section className="bizu-card rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
              <div className="flex items-start gap-3 min-w-0">
                <Building2 className="w-5 h-5 text-[var(--accent-secondary)] mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                    Sucursal Activa y Cambio de Sucursal
                  </h2>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    Cambia entre tus sucursales al instante sin perder tus ajustes. Actual:{' '}
                    <span className="font-semibold text-[var(--text-primary)]">
                      {activeBranch?.name || 'Sin sucursal'}
                    </span>
                    {activeBranch?.address ? ` · ${activeBranch.address}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onSwitchBranch}
                className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
                Pantalla de sucursales / Crear nueva
              </button>
            </div>

            {activeBranches.length > 1 ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleDirectBranchSwitch();
                }}
                className="space-y-3.5"
              >
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  <div className={needsPasscodeToSwitch ? 'md:col-span-5' : 'md:col-span-8'}>
                    <label
                      htmlFor="settings-branch-selector"
                      className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                    >
                      Elegir sucursal ({activeBranches.length} activas)
                    </label>
                    <select
                      id="settings-branch-selector"
                      value={targetBranchId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setTargetBranchId(nextId);
                        setBranchSwitchPasscode('');
                        setBranchSwitchError(null);
                        setBranchSwitchMsg(null);
                        if (nextId !== activeBranch?.id) {
                          window.setTimeout(() => branchPinInputRef.current?.focus(), 0);
                        }
                      }}
                      className="bizu-input w-full px-3.5 py-2.5 text-sm rounded-lg cursor-pointer"
                    >
                      {activeBranches.map((br) => (
                        <option key={br.id} value={br.id}>
                          {br.name}
                          {br.id === activeBranch?.id ? ' (Sucursal actual)' : ''}
                          {br.address ? ` — ${br.address}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  {needsPasscodeToSwitch && (
                    <div className="md:col-span-4">
                      <label
                        htmlFor="settings-branch-passcode"
                        className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                      >
                        PIN de {selectedTargetBranch?.name}
                      </label>
                      <div className="flex items-center bizu-input rounded-lg overflow-hidden focus-within:border-[var(--accent-primary)]">
                        <input
                          ref={branchPinInputRef}
                          id="settings-branch-passcode"
                          type={showBranchSwitchPass ? 'text' : 'password'}
                          value={branchSwitchPasscode}
                          onChange={(e) => {
                            setBranchSwitchPasscode(e.target.value);
                            setBranchSwitchError(null);
                          }}
                          placeholder="Digita el PIN de la sucursal"
                          autoComplete="off"
                          className="flex-1 min-w-0 bg-transparent px-3 py-2 text-sm text-[var(--text-primary)] outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowBranchSwitchPass((v) => !v)}
                          className="px-2.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                          aria-label="Mostrar u ocultar PIN"
                        >
                          {showBranchSwitchPass ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className={needsPasscodeToSwitch ? 'md:col-span-3' : 'md:col-span-4'}>
                    <button
                      type="submit"
                      disabled={
                        branchSwitchBusy ||
                        !selectedTargetBranch ||
                        selectedTargetBranch.id === activeBranch?.id
                      }
                      className="bizu-btn-primary w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" />
                      {branchSwitchBusy
                        ? 'Verificando PIN...'
                        : selectedTargetBranch?.id === activeBranch?.id
                          ? 'Sucursal actual'
                          : 'Desbloquear y cambiar'}
                    </button>
                  </div>
                </div>

                {/* Selección rápida de sucursal (siempre solicita PIN arriba antes de cambiar) */}
                {activeBranches.length <= 8 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
                    {activeBranches.map((br) => {
                      const isCurrent = br.id === activeBranch?.id;
                      const isPicked = br.id === targetBranchId;
                      return (
                        <button
                          key={br.id}
                          type="button"
                          disabled={branchSwitchBusy}
                          onClick={() => {
                            setTargetBranchId(br.id);
                            setBranchSwitchPasscode('');
                            setBranchSwitchError(null);
                            setBranchSwitchMsg(null);
                            if (!isCurrent) {
                              window.setTimeout(() => branchPinInputRef.current?.focus(), 0);
                            }
                          }}
                          className={`text-left p-3 rounded-xl border transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                            isCurrent
                              ? 'border-[var(--accent-secondary)] bg-[var(--accent-secondary-soft)]'
                              : isPicked
                                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                              {br.name}
                            </p>
                            <p className="text-[11px] text-[var(--text-muted)] truncate">
                              {br.address || 'Sin dirección'}
                            </p>
                          </div>
                          {isCurrent ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--accent-secondary)] shrink-0">
                              <Check className="w-3.5 h-3.5" />
                              Activa
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text-secondary)] shrink-0">
                              <Lock className="w-3 h-3" />
                              {isPicked ? 'Digita PIN' : 'Seleccionar'}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {branchSwitchError && (
                  <p role="alert" className="text-xs text-[var(--status-danger)]">
                    {branchSwitchError}
                  </p>
                )}
                {branchSwitchMsg && (
                  <p role="status" className="text-xs font-medium text-[var(--status-ok)]">
                    {branchSwitchMsg}
                  </p>
                )}
              </form>
            ) : (
              <p className="text-xs text-[var(--text-muted)]">
                Solo tienes 1 sucursal activa registrada. Usa el botón{' '}
                <strong className="text-[var(--text-secondary)]">Pantalla de sucursales / Crear nueva</strong>{' '}
                o ve a <strong className="text-[var(--text-secondary)]">Base de Datos → Sucursales</strong> para agregar otra y alternar desde aquí.
              </p>
            )}
          </section>

          {/* Multi-Giro, Marca Blanca, Moneda, IVA y Rol */}
          <section className="bizu-card rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex items-start gap-3 pb-4 border-b border-[var(--border-subtle)]">
              <Store className="w-5 h-5 text-[var(--accent-primary)] mt-0.5 shrink-0" />
              <div>
                <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                  Identidad del Negocio y Marca
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Personaliza el nombre de tu negocio, logotipo en la barra superior, moneda, código de caja e IVA.
                </p>
              </div>
            </div>

            {/* Nombre, Logo, Moneda y Rol */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-1">
              <div>
                <label
                  htmlFor="pref-biz-name"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                >
                  Nombre de tu negocio
                </label>
                <input
                  id="pref-biz-name"
                  type="text"
                  maxLength={48}
                  value={preferences.businessName}
                  onChange={(e) =>
                    onPreferencesChange({
                      ...preferences,
                      businessName: e.target.value,
                      ticketConfig: {
                        ...preferences.ticketConfig,
                        businessName: e.target.value || preferences.ticketConfig.businessName,
                      },
                    })
                  }
                  placeholder="Ej. Mi Negocio / Autolavado Express"
                  className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
                />
              </div>

              <div>
                <label
                  htmlFor="pref-currency"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                >
                  Moneda
                </label>
                <select
                  id="pref-currency"
                  value={preferences.currency}
                  onChange={(e) =>
                    updatePref('currency', e.target.value as AppPreferences['currency'])
                  }
                  className="bizu-input w-full px-3 py-2 text-sm rounded-lg cursor-pointer"
                >
                  {CURRENCY_OPTIONS.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="pref-op-role"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5 flex items-center gap-1"
                >
                  <Briefcase className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
                  Rol operativo actual
                </label>
                <select
                  id="pref-op-role"
                  value={preferences.operatorRole}
                  onChange={(e) =>
                    updatePref('operatorRole', e.target.value as AppPreferences['operatorRole'])
                  }
                  className="bizu-input w-full px-3 py-2 text-sm rounded-lg cursor-pointer"
                >
                  {OPERATOR_ROLES.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label} — {r.description}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                  Logotipo en barra superior
                </span>
                <div className="flex items-center gap-2">
                  <input
                    ref={logoFileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleLogoFileChange(e)}
                    className="hidden"
                  />
                  {preferences.businessLogoDataUrl ? (
                    <img
                      src={preferences.businessLogoDataUrl}
                      alt="Logotipo"
                      className="h-9 w-auto max-w-[96px] object-contain shrink-0"
                    />
                  ) : null}
                  <button
                    type="button"
                    onClick={() => logoFileRef.current?.click()}
                    className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {preferences.businessLogoDataUrl ? 'Cambiar' : 'Subir logo'}
                  </button>
                  {preferences.businessLogoDataUrl && (
                    <button
                      type="button"
                      onClick={() => updatePref('businessLogoDataUrl', null)}
                      className="p-2 text-[var(--text-muted)] hover:text-[var(--status-danger)] cursor-pointer"
                      aria-label="Quitar logotipo"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {logoError && <p className="text-[11px] text-[var(--status-danger)] mt-1">{logoError}</p>}
              </div>

              <div className="sm:col-span-2 lg:col-span-4 pt-2 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <label
                    htmlFor="pref-register-code"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Código de Caja / Terminal (folios únicos sin colisión offline)
                  </label>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    Asigna un identificador único a cada caja (ej. C1, C2, BARRA) para evitar folios repetidos al operar sin internet.
                  </p>
                </div>
                <input
                  id="pref-register-code"
                  type="text"
                  maxLength={8}
                  value={preferences.registerCode || 'C1'}
                  onChange={(e) => {
                    const clean = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
                    updatePref('registerCode', clean || 'C1');
                  }}
                  placeholder="C1"
                  className="bizu-input w-full sm:w-36 px-3 py-2 text-sm font-mono-num font-bold uppercase rounded-lg shrink-0"
                />
              </div>
            </div>

            {/* Impuesto / IVA opcional */}
            <div className="p-4 rounded-xl bizu-subtle flex flex-wrap items-center justify-between gap-4">
              <label className="inline-flex items-center gap-2.5 text-xs sm:text-sm font-semibold text-[var(--text-primary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={preferences.taxEnabled}
                  onChange={(e) => updatePref('taxEnabled', e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent-primary)] cursor-pointer"
                />
                Habilitar cálculo y desglose de IVA / Impuesto en cobro POS y ticket
              </label>

              {preferences.taxEnabled && (
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1.5">
                    <label htmlFor="pref-tax-rate" className="text-xs text-[var(--text-secondary)]">
                      Tasa (%):
                    </label>
                    <input
                      id="pref-tax-rate"
                      type="number"
                      min="0"
                      max="50"
                      step="0.5"
                      value={preferences.taxRatePercent}
                      onChange={(e) =>
                        updatePref(
                          'taxRatePercent',
                          Math.min(50, Math.max(0, parseFloat(e.target.value) || 0)),
                        )
                      }
                      className="bizu-input font-mono-num w-20 px-2.5 py-1 text-xs rounded-lg"
                    />
                  </div>
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs">
                    <button
                      type="button"
                      onClick={() => updatePref('taxIncludedInPrice', true)}
                      className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                        preferences.taxIncludedInPrice
                          ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      Incluido en precio
                    </button>
                    <button
                      type="button"
                      onClick={() => updatePref('taxIncludedInPrice', false)}
                      className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                        !preferences.taxIncludedInPrice
                          ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      Sumar al total
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Preferencias de Caja y Operación */}
          <section className="xl:col-span-7 bizu-card rounded-2xl p-6 space-y-6">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
              <div className="flex items-start gap-3">
                <SlidersHorizontal className="w-5 h-5 text-[var(--accent-primary)] mt-0.5 shrink-0" />
                <div>
                  <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                    Operación de Caja y Entradas Rápidas
                  </h2>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    Define valores predeterminados para abrir turnos más rápido y agilizar la pantalla de Entradas y Salidas.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onPreferencesChange({
                    ...DEFAULT_APP_PREFERENCES,
                    ticketConfig: { ...DEFAULT_TICKET_CUSTOMIZATION },
                    quoteImageConfig: { ...DEFAULT_QUOTE_IMAGE_CUSTOMIZATION },
                  });
                  setPrefsSavedMsg('Preferencias restablecidas a valores predeterminados.');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] rounded-lg hover:bg-[var(--bg-hover)] transition-colors whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restablecer
              </button>
            </div>

            {/* Fondos iniciales predeterminados */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="pref-fund1"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                >
                  Fondo inicial sugerido · Turno 1 ($)
                </label>
                <input
                  id="pref-fund1"
                  type="number"
                  min="0"
                  step="50"
                  value={preferences.defaultOpeningFund1}
                  onChange={(e) =>
                    updatePref('defaultOpeningFund1', Math.max(0, parseFloat(e.target.value) || 0))
                  }
                  className="bizu-input font-mono-num w-full px-3.5 py-2 text-sm rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor="pref-fund2"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                >
                  Fondo inicial sugerido · Turno 2 ($)
                </label>
                <input
                  id="pref-fund2"
                  type="number"
                  min="0"
                  step="50"
                  value={preferences.defaultOpeningFund2}
                  onChange={(e) =>
                    updatePref('defaultOpeningFund2', Math.max(0, parseFloat(e.target.value) || 0))
                  }
                  className="bizu-input font-mono-num w-full px-3.5 py-2 text-sm rounded-lg"
                />
              </div>
            </div>

            {/* Método de pago por defecto */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-[var(--text-secondary)]">
                Método de pago predeterminado en Entradas
              </span>
              <div className="flex flex-wrap gap-2">
                {PRIMARY_PAYMENT_METHODS.map((method) => {
                  const active = preferences.defaultPaymentMethod === method;
                  return (
                    <button
                      key={method}
                      type="button"
                      onClick={() => updatePref('defaultPaymentMethod', method)}
                      className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {PAYMENT_METHOD_LABELS[method]}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Botones de montos rápidos */}
            <div className="space-y-2">
              <label
                htmlFor="pref-quick-amounts"
                className="block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Botones de montos rápidos (separados por coma)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id="pref-quick-amounts"
                  type="text"
                  value={quickAmountsText}
                  onChange={(e) => setQuickAmountsText(e.target.value)}
                  placeholder="50, 100, 200, 500"
                  className="bizu-input font-mono-num flex-1 min-w-[200px] px-3.5 py-2 text-sm rounded-lg"
                />
                <button
                  type="button"
                  onClick={handleSaveQuickAmounts}
                  className="bizu-btn-secondary px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                >
                  Aplicar montos
                </button>
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                Activos:{' '}
                <span className="font-mono-num text-[var(--text-secondary)]">
                  {preferences.quickAmounts.map((a) => `+$${a}`).join(' · ')}
                </span>
              </p>
            </div>

            {/* Densidad + Sonido + Atajos */}
            <div className="pt-4 border-t border-[var(--border-subtle)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    Densidad de la interfaz
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    El modo compacto muestra más filas a la vez en pantallas chicas.
                  </p>
                </div>
                <div className="inline-flex items-center p-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
                  <button
                    type="button"
                    onClick={() => updatePref('density', 'comfortable')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                      preferences.density === 'comfortable'
                        ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Cómoda
                  </button>
                  <button
                    type="button"
                    onClick={() => updatePref('density', 'compact')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                      preferences.density === 'compact'
                        ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Compacta
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2.5 text-sm text-[var(--text-primary)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={preferences.soundEnabled}
                    onChange={(e) => updatePref('soundEnabled', e.target.checked)}
                    className="w-4 h-4 accent-[var(--accent-primary)] cursor-pointer"
                  />
                  <span>Sonido sutil de confirmación al registrar entradas o salidas</span>
                </label>
                <button
                  type="button"
                  onClick={() => playActionChime('entrada')}
                  className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  Probar tono
                </button>
              </div>

              <label className="flex items-center gap-2.5 text-sm text-[var(--text-primary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={preferences.keyboardShortcutsEnabled}
                  onChange={(e) => updatePref('keyboardShortcutsEnabled', e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent-primary)] cursor-pointer"
                />
                <span>Activar atajos de teclado rápidos (Alt+M Menú, Alt+1..9, Alt+E, Alt+S)</span>
              </label>

              {prefsSavedMsg && (
                <p className="text-xs text-[var(--status-ok)]">{prefsSavedMsg}</p>
              )}
            </div>

            {/* Seguridad por Inactividad y Alerta de Tope de Efectivo */}
            <div className="pt-5 border-t border-[var(--border-subtle)] space-y-5">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[var(--accent-secondary)] mt-0.5 shrink-0" />
                <div>
                  <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                    Seguridad y Alertas de Caja
                  </h3>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    Protege la caja cuando te alejes del mostrador y recibe un aviso cuando convenga hacer un retiro parcial de efectivo.
                  </p>
                </div>
              </div>

              {/* Auto-bloqueo por inactividad */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Bloqueo automático de sucursal por inactividad
                </span>
                <div className="flex flex-wrap gap-2">
                  {AUTO_LOCK_OPTIONS.map((opt) => {
                    const active = preferences.autoLockMinutes === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => updatePref('autoLockMinutes', opt.value)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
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
                <p className="text-[11px] text-[var(--text-muted)]">
                  {preferences.autoLockMinutes > 0
                    ? `Si no hay actividad durante ${preferences.autoLockMinutes} minutos, se mostrará un aviso de 20 segundos y se pedirá de nuevo la contraseña de la sucursal.`
                    : 'Sin bloqueo automático. Siempre puedes bloquear manualmente desde la barra superior.'}
                </p>
              </div>

              {/* Alerta de tope de efectivo en caja */}
              <div className="p-4 rounded-xl bizu-subtle space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-2.5 text-sm font-medium text-[var(--text-primary)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={preferences.cashAlertEnabled}
                      onChange={(e) => updatePref('cashAlertEnabled', e.target.checked)}
                      className="w-4 h-4 accent-[var(--accent-primary)] cursor-pointer"
                    />
                    <span className="inline-flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-[var(--status-warn)] shrink-0" />
                      Alerta de tope de efectivo en caja
                    </span>
                  </label>
                </div>

                {preferences.cashAlertEnabled && (
                  <div className="space-y-2.5 pt-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <label
                        htmlFor="pref-cash-cap"
                        className="text-xs text-[var(--text-secondary)]"
                      >
                        Avisar al superar ($):
                      </label>
                      <input
                        id="pref-cash-cap"
                        type="number"
                        min={100}
                        step={500}
                        value={preferences.cashAlertThreshold}
                        onChange={(e) =>
                          updatePref(
                            'cashAlertThreshold',
                            Math.max(100, Math.round(parseFloat(e.target.value) || 100)),
                          )
                        }
                        className="bizu-input font-mono-num w-36 px-3 py-1.5 text-sm rounded-lg"
                      />
                      <div className="flex flex-wrap items-center gap-1.5">
                        {[3000, 5000, 8000, 10000].map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => updatePref('cashAlertThreshold', amt)}
                            className={`px-2.5 py-1 text-[11px] font-mono-num font-semibold rounded-md border cursor-pointer ${
                              preferences.cashAlertThreshold === amt
                                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            ${amt.toLocaleString('es-MX')}
                          </button>
                        ))}
                      </div>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Cuando el efectivo teórico del turno activo alcance este monto, verás un aviso con acceso directo para registrar un retiro parcial.
                    </p>
                  </div>
                )}
              </div>

              {/* Seguridad por PIN de Empleados, KDS e Impresión Silenciosa */}
              <div className="p-4 rounded-xl bizu-subtle space-y-3">
                <div className="space-y-2.5">
                  <label className="flex items-start gap-2.5 text-xs sm:text-sm font-medium text-[var(--text-primary)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={preferences.requirePinForSensitiveActions}
                      onChange={(e) => updatePref('requirePinForSensitiveActions', e.target.checked)}
                      className="w-4 h-4 mt-0.5 accent-[var(--accent-primary)] cursor-pointer shrink-0"
                    />
                    <span>
                      Requerir <strong>PIN de Encargado / Dueño</strong> para descuentos en POS, reabrir cuentas y cerrar/reabrir jornadas
                      <span className="block text-[11px] font-normal text-[var(--text-muted)] mt-0.5">
                        Configura el PIN y nivel de acceso de cada empleado en Base de Datos → Empleados.
                      </span>
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 text-xs sm:text-sm font-medium text-[var(--text-primary)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={preferences.autoSendToPrepOnPosSale}
                      onChange={(e) => updatePref('autoSendToPrepOnPosSale', e.target.checked)}
                      className="w-4 h-4 mt-0.5 accent-[var(--accent-primary)] cursor-pointer shrink-0"
                    />
                    <span>
                      Enviar automáticamente a <strong>Pantalla de Preparación (Cocina / Taller KDS)</strong> al cobrar en POS
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 text-xs sm:text-sm font-medium text-[var(--text-primary)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={preferences.silentPrintDesktopEnabled}
                      onChange={(e) => updatePref('silentPrintDesktopEnabled', e.target.checked)}
                      className="w-4 h-4 mt-0.5 accent-[var(--accent-primary)] cursor-pointer shrink-0"
                    />
                    <span>
                      <strong>Impresión térmica directa silenciosa</strong> en Windows (.exe) sin diálogo del sistema
                      <span className="block text-[11px] font-normal text-[var(--text-muted)] mt-0.5">
                        Imprime directamente en la impresora predeterminada al usar la app de escritorio Windows. En navegador usa el diálogo normal.
                      </span>
                    </span>
                  </label>
                </div>

                {employees.filter((e) => e.active).length > 0 && (
                  <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="pref-active-operator"
                      className="text-xs font-semibold text-[var(--text-secondary)]"
                    >
                      Operador activo en turno (para Bitácora):
                    </label>
                    <select
                      id="pref-active-operator"
                      value={preferences.activeOperatorId}
                      onChange={(e) => {
                        const emp = employees.find((x) => x.id === e.target.value);
                        onPreferencesChange({
                          ...preferences,
                          activeOperatorId: emp?.id ?? '',
                          activeOperatorName: emp?.name ?? '',
                        });
                      }}
                      className="bizu-input px-3 py-1.5 text-xs rounded-lg min-w-[200px]"
                    >
                      <option value="">Usar nombre de cuenta ({userDisplayName || 'Usuario'})</option>
                      {employees
                        .filter((e) => e.active)
                        .map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.name} ({emp.role})
                          </option>
                        ))}
                    </select>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Columna derecha: Perfil de cuenta + Guía de Atajos */}
          <div className="xl:col-span-5 space-y-6">
            <section className="bizu-card rounded-2xl p-6 space-y-4">
              <div className="flex items-start gap-3 pb-3 border-b border-[var(--border-subtle)]">
                <User className="w-5 h-5 text-[var(--accent-secondary)] mt-0.5 shrink-0" />
                <div>
                  <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                    Tu Cuenta y Sucursal Activa
                  </h2>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">{userEmail}</p>
                </div>
              </div>

              <form onSubmit={(e) => void handleSaveDisplayName(e)} className="space-y-3">
                <div>
                  <label
                    htmlFor="settings-display-name"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    Nombre Completo
                  </label>
                  <input
                    id="settings-display-name"
                    type="text"
                    maxLength={LIMITS.NAME_MAX}
                    value={nameInput}
                    onChange={(e) => {
                      setNameInput(e.target.value);
                      setNameMsg(null);
                      setNameError(null);
                    }}
                    placeholder="Tu nombre completo"
                    className="bizu-input w-full px-3.5 py-2 text-sm rounded-lg"
                  />
                </div>
                {nameMsg && <p className="text-xs text-[var(--status-ok)]">{nameMsg}</p>}
                {nameError && (
                  <p role="alert" className="text-xs text-[var(--status-danger)]">
                    {nameError}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={savingName}
                    className="bizu-btn-primary px-4 py-2 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    {savingName ? 'Guardando...' : 'Guardar nombre'}
                  </button>
                  <button
                    type="button"
                    onClick={onSwitchBranch}
                    className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
                    Cambiar sucursal
                  </button>
                </div>
              </form>
            </section>

            <section className="bizu-card rounded-2xl p-6 space-y-3">
              <div className="flex items-center gap-2.5 pb-2 border-b border-[var(--border-subtle)]">
                <Keyboard className="w-4 h-4 text-[var(--accent-primary)]" />
                <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                  Atajos de teclado en PC
                </h3>
              </div>
              <div className="grid grid-cols-2 gap-y-2 gap-x-4 text-xs">
                <div className="text-[var(--text-secondary)]">Volver al Menú Principal</div>
                <div className="font-mono-num text-right text-[var(--accent-secondary)]">Backspace / Esc / Alt + M</div>
                <div className="text-[var(--text-secondary)]">Nueva Entrada (en Caja)</div>
                <div className="font-mono-num text-right text-[var(--accent-primary)]">Alt + E</div>
                <div className="text-[var(--text-secondary)]">Nueva Salida (en Caja)</div>
                <div className="font-mono-num text-right text-[var(--accent-primary)]">Alt + S</div>
                <div className="text-[var(--text-secondary)]">Entradas y Salidas</div>
                <div className="font-mono-num text-right text-[var(--text-primary)]">Alt + 1</div>
                <div className="text-[var(--text-secondary)]">Punto de Venta (POS)</div>
                <div className="font-mono-num text-right text-[var(--text-primary)]">Alt + 2</div>
                <div className="text-[var(--text-secondary)]">Mapa de Mesas</div>
                <div className="font-mono-num text-right text-[var(--text-primary)]">Alt + 3</div>
                <div className="text-[var(--text-secondary)]">Pedidos Delivery</div>
                <div className="font-mono-num text-right text-[var(--text-primary)]">Alt + 4</div>
                <div className="text-[var(--text-secondary)]">Cotizaciones</div>
                <div className="font-mono-num text-right text-[var(--text-primary)]">Alt + 5</div>
                <div className="text-[var(--text-secondary)]">Cocina y Recetas</div>
                <div className="font-mono-num text-right text-[var(--text-primary)]">Alt + 6</div>
                <div className="text-[var(--text-secondary)]">Facturación SAT (CFDI 4.0)</div>
                <div className="font-mono-num text-right text-[var(--text-primary)]">Alt + 7</div>
                <div className="text-[var(--text-secondary)]">Créditos y Fiados</div>
                <div className="font-mono-num text-right text-[var(--text-primary)]">Alt + 8</div>
                <div className="text-[var(--text-secondary)]">Inventario y Proveedores</div>
                <div className="font-mono-num text-right text-[var(--text-primary)]">Alt + 9</div>
                <div className="text-[var(--text-secondary)]">Lealtad, Promos y Devoluciones</div>
                <div className="font-mono-num text-right text-[var(--text-primary)]">Alt + 0</div>
              </div>
            </section>
          </div>
        </div>
        </div>
      )}

      {/* SECCIÓN 1B: NOTIFICACIONES EN OTROS DISPOSITIVOS Y ACTUALIZACIONES */}
      {section === 'notificaciones' && (
        <div className="space-y-6">
          {/* Tarjeta 1: Actualizaciones de la aplicación (.exe, .apk y Web) */}
          <section className="bizu-card rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
              <div>
                <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                  Actualizaciones de la aplicación
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Vinculado automáticamente a GitHub Releases (
                  <a
                    href={GITHUB_RELEASES_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline text-[var(--accent-primary)] hover:opacity-80"
                  >
                    {GITHUB_REPO}
                  </a>
                  ) para Windows (.exe), Android (.apk) y versión Web.
                </p>
              </div>
              <span className="text-[11px] font-mono-num px-2.5 py-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                POS &amp; Data v{CURRENT_APP_VERSION} · {runtimePlatform}
              </span>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
              <div>
                <div className="text-sm font-semibold text-[var(--text-primary)]">
                  Avisarme cuando haya una nueva versión disponible
                </div>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Muestra un aviso discreto preguntando si deseas actualizar ahora o dejarlo para más tarde.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={notifSettings.appUpdatesEnabled}
                onClick={() => updateNotifSettings({ appUpdatesEnabled: !notifSettings.appUpdatesEnabled })}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                  notifSettings.appUpdatesEnabled
                    ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)]'
                    : 'bg-[var(--bg-surface)] border-[var(--border-subtle)]'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                    notifSettings.appUpdatesEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {onCheckForUpdates && (
                <button
                  type="button"
                  disabled={checkingUpdates}
                  onClick={onCheckForUpdates}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--accent-primary)] transition-colors cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdates ? 'animate-spin' : ''}`} />
                  {checkingUpdates ? 'Buscando actualizaciones...' : 'Buscar actualizaciones ahora'}
                </button>
              )}

              {appUpdateInfo?.available && onApplyAppUpdate && (
                <button
                  type="button"
                  disabled={applyingUpdateNow}
                  onClick={async () => {
                    setDesktopUpdateError(null);
                    setApplyingUpdateNow(true);
                    try {
                      const res = await onApplyAppUpdate();
                      if (res && !res.ok && res.code !== 'CANCELLED') {
                        setDesktopUpdateError({
                          message: res.message || 'No se pudo descargar la actualización.',
                          releaseUrl: res.releaseUrl || appUpdateInfo.releaseUrl,
                        });
                      }
                    } catch (err) {
                      setDesktopUpdateError({
                        message:
                          err instanceof Error
                            ? err.message
                            : 'No se pudo descargar la actualización.',
                        releaseUrl: appUpdateInfo.releaseUrl,
                      });
                    } finally {
                      setApplyingUpdateNow(false);
                    }
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-60"
                >
                  <Download className="w-3.5 h-3.5" />
                  {applyingUpdateNow
                    ? desktopUpdateProgress?.phase === 'installing'
                      ? 'Iniciando instalador...'
                      : 'Descargando actualización...'
                    : `Descargar e instalar (v${appUpdateInfo.remoteVersion})`}
                </button>
              )}

              {applyingUpdateNow && desktopUpdateProgress?.phase === 'downloading' && (
                <button
                  type="button"
                  onClick={() => void cancelDesktopUpdateDownload()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Cancelar
                </button>
              )}
            </div>

            {desktopUpdateProgress &&
              (desktopUpdateProgress.phase === 'checking' ||
                desktopUpdateProgress.phase === 'downloading' ||
                desktopUpdateProgress.phase === 'verifying' ||
                desktopUpdateProgress.phase === 'installing') && (
                <div className="space-y-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] p-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[var(--text-primary)]">
                      {desktopUpdateProgress.message}
                    </span>
                    {desktopUpdateProgress.totalBytes > 0 && (
                      <span className="tabular-nums text-[var(--text-muted)]">
                        {(desktopUpdateProgress.receivedBytes / (1024 * 1024)).toFixed(1)} MB /{' '}
                        {(desktopUpdateProgress.totalBytes / (1024 * 1024)).toFixed(1)} MB
                      </span>
                    )}
                  </div>
                  <div className="w-full h-2 rounded-full bg-[var(--bg-surface)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--accent-primary)] transition-all duration-150"
                      style={{
                        width: `${
                          desktopUpdateProgress.phase === 'checking'
                            ? 12
                            : Math.max(4, Math.min(100, desktopUpdateProgress.percent || 10))
                        }%`,
                      }}
                    />
                  </div>
                </div>
              )}

            {desktopUpdateError && (
              <div className="text-xs text-[var(--status-danger)] bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] rounded-xl px-3.5 py-2.5 space-y-1.5">
                <p>{desktopUpdateError.message}</p>
                {desktopUpdateError.releaseUrl && (
                  <button
                    type="button"
                    onClick={() => void openGithubReleaseManually(desktopUpdateError.releaseUrl)}
                    className="font-semibold underline cursor-pointer"
                  >
                    Abrir descarga manual en GitHub
                  </button>
                )}
              </div>
            )}

            {updateCheckFeedback && (
              <p className="text-xs text-[var(--text-secondary)] bg-[var(--bg-subtle)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2.5">
                {updateCheckFeedback}
              </p>
            )}
          </section>

          {/* Tarjeta 2: Notificaciones en tiempo real hacia los otros dispositivos abiertos */}
          <section className="bizu-card rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
              <div className="flex items-start gap-3">
                <Bell className="w-5 h-5 text-[var(--accent-primary)] mt-0.5 shrink-0" />
                <div>
                  <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                    Notificaciones de movimientos en otros dispositivos
                  </h2>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    Cuando se registra un movimiento en una caja o celular, la notificación aparece al instante en los
                    demás dispositivos abiertos de esta sucursal (nunca en el equipo donde registraste el movimiento).
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={notifSettings.remoteDevicesEnabled}
                onClick={() => updateNotifSettings({ remoteDevicesEnabled: !notifSettings.remoteDevicesEnabled })}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                  notifSettings.remoteDevicesEnabled
                    ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)]'
                    : 'bg-[var(--bg-subtle)] border-[var(--border-subtle)]'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                    notifSettings.remoteDevicesEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAllNotificationCategories(true)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--accent-primary)] transition-colors cursor-pointer"
                >
                  Activar todas
                </button>
                <button
                  type="button"
                  onClick={() => setAllNotificationCategories(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                >
                  Desactivar todas
                </button>
              </div>

              {onSendTestRemoteNotification && (
                <button
                  type="button"
                  disabled={sendingTestNotif}
                  onClick={() => void handleTriggerTestRemoteNotification()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" />
                  {sendingTestNotif ? 'Enviando...' : 'Probar en otros dispositivos'}
                </button>
              )}
            </div>

            {testNotifFeedback && (
              <p className="text-xs text-[var(--text-secondary)] bg-[var(--bg-subtle)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2.5">
                {testNotifFeedback}
              </p>
            )}

            <div
              className={`grid grid-cols-1 md:grid-cols-2 gap-3 transition-opacity ${
                notifSettings.remoteDevicesEnabled ? 'opacity-100' : 'opacity-50 pointer-events-none'
              }`}
            >
              {LIVE_EVENT_CATEGORY_LIST.map((cat) => {
                const enabled = notifSettings.categories[cat.id] !== false;
                return (
                  <div
                    key={cat.id}
                    className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)]"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[var(--text-primary)]">{cat.label}</div>
                      <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-snug">{cat.description}</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-label={cat.label}
                      aria-checked={enabled}
                      onClick={() => toggleNotificationCategory(cat.id)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                        enabled
                          ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)]'
                          : 'bg-[var(--bg-surface)] border-[var(--border-subtle)]'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                          enabled ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>

            {!notifSettings.remoteDevicesEnabled && (
              <p className="text-xs text-[var(--text-muted)]">
                Las notificaciones remotas están pausadas en este equipo. Activa el interruptor superior para recibir
                avisos cuando otro dispositivo registre movimientos.
              </p>
            )}
          </section>
        </div>
      )}

      {/* SECCIÓN 1C: SEGURIDAD, GESTOR DE CONTRASEÑAS, ANTIFRAUDE Y PERMISOS DE INICIO */}
      {section === 'seguridad' && (
        <div className="space-y-6">
          <section className="bizu-card rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
              <div className="flex items-start gap-2.5 min-w-0">
                <Lock className="w-5 h-5 text-[var(--status-danger)] mt-0.5 shrink-0" />
                <div>
                  <h3 className="font-display text-base sm:text-lg font-bold text-[var(--text-primary)]">
                    Control Antifraude por PIN de Gerente y Bitácora
                  </h3>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    Exige PIN de Encargado o Dueño + motivo obligatorio para acciones sensibles y registra cada movimiento de forma inmutable en Estadísticas → Auditoría / Antifraude.
                  </p>
                </div>
              </div>
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-xs font-bold text-[var(--text-primary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={preferences.requirePinForSensitiveActions}
                  onChange={(e) =>
                    updatePref('requirePinForSensitiveActions', e.target.checked)
                  }
                  className="w-4 h-4 accent-[var(--accent-primary)] cursor-pointer"
                />
                <span>Control antifraude activo</span>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {SENSITIVE_ACTION_META.map((meta) => {
                const enabled = preferences.antifraudActions[meta.id] !== false;
                return (
                  <label
                    key={meta.id}
                    className={`flex items-start gap-2.5 p-3 rounded-xl border transition-colors cursor-pointer select-none ${
                      preferences.requirePinForSensitiveActions && enabled
                        ? 'bg-[var(--bg-subtle)] border-[var(--border-strong)]'
                        : 'bg-[var(--bg-subtle)]/40 border-[var(--border-subtle)] opacity-65'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={!preferences.requirePinForSensitiveActions}
                      checked={enabled}
                      onChange={(e) =>
                        updatePref('antifraudActions', {
                          ...preferences.antifraudActions,
                          [meta.id]: e.target.checked,
                        })
                      }
                      className="w-4 h-4 mt-0.5 accent-[var(--accent-primary)] cursor-pointer shrink-0"
                    />
                    <span className="text-xs leading-snug">
                      <strong className="block text-[var(--text-primary)]">{meta.label}</strong>
                      <span className="text-[var(--text-muted)]">{meta.description}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </section>

          <SecuritySettingsPanel
            activeSession={
              activeOperatorSession ?? {
                type: 'owner',
                name: userDisplayName || 'Dueño',
                role: 'dueno',
              }
            }
            ownerDisplayName={userDisplayName || 'Dueño / Administrador'}
            employees={employees}
            securitySettings={securitySettings ?? createDefaultSecuritySettings('')}
            onSaveSecuritySettings={
              onSaveSecuritySettings ?? (async () => {})
            }
            onCreateEmployee={onCreateEmployee}
            onUpdateEmployee={onUpdateEmployee}
            onRequestOwnerSwitch={onRequestOwnerSwitch ?? (() => {})}
          />
        </div>
      )}

      {/* SECCIÓN 2: APARIENCIA, PANTALLA Y FOTO DE FONDO */}
      {section === 'apariencia' && (
        <div className="space-y-6">
          <section className="bizu-card rounded-2xl p-6 space-y-5">
            <div className="flex items-start gap-3 pb-4 border-b border-[var(--border-subtle)]">
              <Palette className="w-5 h-5 text-[var(--accent-primary)] mt-0.5 shrink-0" />
              <div>
                <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                  Apariencia y Paletas de Color
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Elige entre {THEME_PRESETS.length} paletas diseñadas para POS &amp; Data (incluyendo Skin Legacy de alto contraste). Tu preferencia se guarda automáticamente en este equipo.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {THEME_PRESETS.map((preset) => {
                const active = theme === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      onThemeChange(preset.id);
                      if (preset.id === 'legacy' && bgImage) {
                        onBgImageChange(null);
                      }
                    }}
                    className={`text-left p-4 rounded-xl border transition-colors cursor-pointer flex flex-col justify-between gap-4 ${
                      active
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:border-[var(--accent-secondary)]'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold text-[var(--text-primary)]">
                          {preset.name}
                        </span>
                        {active && (
                          <Check className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                        {preset.description}
                      </p>
                    </div>

                    <div className="grid grid-cols-4 h-6 rounded-lg overflow-hidden border border-black/15">
                      {preset.swatches.map((hex, i) => (
                        <div key={`${preset.id}-${i}`} style={{ backgroundColor: hex }} title={hex} />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Pantalla Completa y Resolución */}
          <section className="bizu-card rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
              <div className="flex items-start gap-3">
                <Monitor className="w-5 h-5 text-[var(--accent-secondary)] mt-0.5 shrink-0" />
                <div>
                  <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                    Pantalla Completa y Resolución
                  </h2>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    Elige la resolución y escala visual desde la lista desplegable o activa el modo pantalla completa.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono-num text-xs text-[var(--text-secondary)]">
                  Ventana: {viewportSize.w} × {viewportSize.h} px
                </span>
                <button
                  type="button"
                  onClick={() => void handleToggleFullscreen()}
                  className="bizu-btn-primary bizu-hud-bevel inline-flex items-center gap-2 px-4 py-2 text-xs font-bold whitespace-nowrap cursor-pointer"
                >
                  {isFullscreen ? (
                    <>
                      <Minimize2 className="w-3.5 h-3.5" />
                      Salir de Pantalla Completa
                    </>
                  ) : (
                    <>
                      <Maximize2 className="w-3.5 h-3.5" />
                      Pantalla Completa
                    </>
                  )}
                </button>
              </div>
            </div>

            {fullscreenError && (
              <p role="alert" className="text-xs text-[var(--status-warn)]">
                {fullscreenError}
              </p>
            )}

            {(() => {
              const currentRes =
                DISPLAY_RESOLUTION_PRESETS.find((o) => o.id === preferences.displayPreset) ??
                DISPLAY_RESOLUTION_PRESETS[0];
              return (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="posdata-resolution-select"
                      className="text-xs font-semibold text-[var(--text-secondary)]"
                    >
                      Resolución y escala de interfaz
                    </label>
                    {preferences.displayPreset !== 'auto' && (
                      <button
                        type="button"
                        onClick={() => updatePref('displayPreset', 'auto')}
                        className="text-xs font-medium text-[var(--accent-secondary)] hover:underline cursor-pointer"
                      >
                        Volver a Automática
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                    <div className="md:col-span-6">
                      <select
                        id="posdata-resolution-select"
                        value={preferences.displayPreset}
                        onChange={(e) =>
                          updatePref('displayPreset', e.target.value as DisplayResolutionPreset)
                        }
                        className="bizu-input w-full px-3.5 py-2.5 text-xs sm:text-sm font-medium rounded-xl cursor-pointer"
                      >
                        {DISPLAY_RESOLUTION_PRESETS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label} — {opt.dimensions}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="md:col-span-6 px-3.5 py-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] flex flex-col justify-center">
                      <span className="font-mono-num text-[11px] font-semibold text-[var(--accent-secondary)]">
                        Activa: {currentRes.label} ({currentRes.dimensions})
                      </span>
                      <span className="text-xs text-[var(--text-muted)] mt-0.5 leading-snug">
                        {currentRes.description}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Modo Ligero para PCs de 4 GB RAM */}
            <div className="pt-4 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 max-w-xl">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-[var(--text-primary)]">
                    Modo Ligero (PC de 4 GB RAM / Bajo Consumo)
                  </span>
                  <span className="text-[11px] font-mono-num font-semibold px-2 py-0.5 rounded bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
                    v{APP_VERSION}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                  Desactiva capas SVG de fondo, transparencias GPU y animaciones para máxima fluidez en computadoras de 4 GB de RAM o tablets básicas. Se activa automáticamente al detectar equipos ligeros.
                </p>
              </div>
              <label className="inline-flex items-center gap-2.5 text-xs font-semibold text-[var(--text-primary)] cursor-pointer select-none px-3.5 py-2 rounded-lg bizu-subtle">
                <input
                  type="checkbox"
                  checked={preferences.lowRamMode}
                  onChange={(e) => updatePref('lowRamMode', e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent-primary)] cursor-pointer"
                />
                {preferences.lowRamMode ? 'Activado (Ahorro RAM)' : 'Desactivado (Efectos completos)'}
              </label>
            </div>
          </section>

          <section className="bizu-card rounded-2xl p-6 space-y-5">
            <div className="flex items-start gap-3 pb-4 border-b border-[var(--border-subtle)]">
              <ImagePlus className="w-5 h-5 text-[var(--accent-secondary)] mt-0.5 shrink-0" />
              <div>
                <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                  Imagen de Fondo Personalizada
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Sube cualquier imagen o fotografía de tu cafetería para colocarla con opacidad ajustable en el fondo de toda la app.
                </p>
              </div>
            </div>

            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handleBgFileChange(e)}
              className="hidden"
            />

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={uploadingBg}
                onClick={() => fileRef.current?.click()}
                className="bizu-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <ImagePlus className="w-4 h-4" />
                {uploadingBg
                  ? 'Procesando foto...'
                  : bgImage
                    ? 'Cambiar foto de fondo'
                    : 'Cargar foto de fondo'}
              </button>

              {bgImage && (
                <button
                  type="button"
                  onClick={() => onBgImageChange(null)}
                  className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <X className="w-3.5 h-3.5 text-[var(--status-danger)]" />
                  Quitar foto
                </button>
              )}
            </div>

            {bgError && <p className="text-xs text-[var(--status-danger)]">{bgError}</p>}

            {bgImage ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center pt-1">
                <div className="lg:col-span-6 relative h-44 rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                  <img
                    src={bgImage}
                    alt="Vista previa de foto de fondo personalizada"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                    style={{ opacity: bgOpacity }}
                  />
                  <div className="absolute inset-0 flex items-center justify-center p-4 pointer-events-none">
                    <div className="px-4 py-2 rounded-lg bg-[var(--bg-surface)]/80 border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)]">
                      Vista previa · Opacidad {Math.round(bgOpacity * 100)}%
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-6 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <label
                      htmlFor="bg-opacity-slider"
                      className="font-medium text-[var(--text-secondary)]"
                    >
                      Nivel de opacidad del fondo
                    </label>
                    <span className="font-mono-num font-bold text-[var(--accent-primary)]">
                      {Math.round(bgOpacity * 100)}%
                    </span>
                  </div>
                  <input
                    id="bg-opacity-slider"
                    type="range"
                    min="0.05"
                    max="0.65"
                    step="0.01"
                    value={bgOpacity}
                    onChange={(e) => onBgOpacityChange(parseFloat(e.target.value))}
                    className="w-full accent-[var(--accent-primary)] cursor-pointer"
                  />
                  <div className="flex justify-between text-[11px] text-[var(--text-muted)]">
                    <span>Sutil (5%)</span>
                    <span>Equilibrado (25%)</span>
                    <span>Intenso (65%)</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-6 rounded-xl bizu-subtle text-center space-y-1">
                <p className="text-xs font-medium text-[var(--text-secondary)]">
                  Sin foto de fondo activa
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  Carga una imagen JPG, PNG o WebP y ajusta la transparencia en tiempo real. No afecta la impresión del ticket térmico.
                </p>
              </div>
            )}
          </section>
        </div>
      )}

      {/* SECCIÓN 3: PC WINDOWS, ANDROID, iOS (SAFARI) Y BASE DE DATOS .TXT */}
      {section === 'sync' && (
        <section className="bizu-card rounded-2xl p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
            <div className="flex items-start gap-3">
              <Smartphone className="w-5 h-5 text-[var(--accent-primary)] mt-0.5 shrink-0" />
              <div>
                <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                  PC Windows, Android, iPhone / iPad (iOS) y Archivo .txt
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Tus datos se guardan localmente para trabajar sin cortes y se sincronizan en tiempo real entre PC Windows, celulares Android y iPhone/iPad vía Safari gratis.
                </p>
              </div>
            </div>
            <PWAInstallButton />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-4 flex flex-col items-center justify-center p-5 rounded-xl bizu-subtle text-center space-y-3">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="Código QR para vincular POS & Data en Android o iPhone"
                  className="w-44 h-44 rounded-lg border border-black/10 bg-white p-1.5"
                />
              ) : (
                <div className="w-44 h-44 rounded-lg bg-[var(--bg-surface)] flex items-center justify-center text-xs text-[var(--text-muted)]">
                  Generando QR...
                </div>
              )}
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Escanea con tu Android o iPhone
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {activeBranch
                    ? `Sucursal vinculada: ${activeBranch.name}`
                    : 'Abre POS & Data en Chrome (Android) o Safari (iOS)'}
                </p>
              </div>
            </div>

            <div className="lg:col-span-8 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bizu-subtle flex items-center gap-3">
                  <HardDrive className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      Base de datos local en PC
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate">
                      {localDbPersistenceActive
                        ? 'Activa (IndexedDB persistente sin conexión)'
                        : 'Activa en sesión actual'}
                    </div>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bizu-subtle flex items-center gap-3">
                  {isOnline ? (
                    <Wifi className="w-4 h-4 text-[var(--status-ok)] shrink-0" />
                  ) : (
                    <WifiOff className="w-4 h-4 text-[var(--status-warn)] shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      Sincronización PC ↔ Android ↔ iPhone
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate">
                      {isOnline
                        ? 'En línea · Sincronizando cambios en vivo'
                        : 'Sin internet · Pendiente de sincronizar'}
                    </div>
                  </div>
                </div>
              </div>

              <ol className="space-y-2 text-xs text-[var(--text-secondary)] list-decimal list-inside leading-relaxed">
                <li>
                  Escanea el QR con tu Android o iPhone, o copia el enlace y ábrelo en{' '}
                  <strong className="text-[var(--text-primary)]">Google Chrome (Android)</strong> o{' '}
                  <strong className="text-[var(--text-primary)]">Safari (iPhone / iPad)</strong>.
                </li>
                <li>
                  Instálalo como app en tu pantalla de inicio (sin pagar cuenta de Apple Developer ni
                  usar App Store).
                </li>
                <li>
                  Inicia sesión con <strong className="text-[var(--text-primary)]">{userEmail}</strong>{' '}
                  e ingresa la contraseña de la sucursal{' '}
                  <strong className="text-[var(--text-primary)]">
                    {activeBranch?.name ?? 'correspondiente'}
                  </strong>
                  .
                </li>
              </ol>

              <div className="space-y-1.5">
                <label
                  htmlFor="settings-pairing-url"
                  className="block text-[11px] font-semibold text-[var(--text-secondary)]"
                >
                  URL pública de vinculación (PC Windows, Android y Safari iPhone/iPad)
                </label>
                <input
                  id="settings-pairing-url"
                  type="url"
                  value={customOrigin}
                  onChange={(e) => setCustomOrigin(e.target.value)}
                  placeholder="https://..."
                  className="bizu-input w-full px-3 py-1.5 text-xs font-mono-num rounded-lg"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={zipBusy}
                  onClick={() => void handleDownloadZipKit()}
                  className="bizu-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <FileArchive className="w-3.5 h-3.5" />
                  <span>
                    {zipBusy ? 'Empaquetando .zip...' : 'Descargar Kit v1.0 Windows + Android + iOS (.zip)'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleCopyPairingLink()}
                  className="bizu-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                >
                  {copiedLink ? (
                    <Check className="w-3.5 h-3.5 text-[var(--status-ok)]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedLink ? 'Enlace copiado' : 'Copiar enlace (Android / iOS)'}</span>
                </button>

                <button
                  type="button"
                  disabled={exportingBackup}
                  onClick={() => void handleBackupDownload()}
                  className="bizu-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <Download className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  <span>{exportingBackup ? 'Generando...' : 'Respaldo (.json)'}</span>
                </button>
              </div>

              {zipMsg && <p className="text-xs text-[var(--status-ok)] leading-relaxed">{zipMsg}</p>}
              {zipErr && (
                <p role="alert" className="text-xs text-[var(--status-danger)]">
                  {zipErr}
                </p>
              )}
              {backupMsg && <p className="text-xs text-[var(--status-ok)]">{backupMsg}</p>}
              {backupErr && (
                <p role="alert" className="text-xs text-[var(--status-danger)]">
                  {backupErr}
                </p>
              )}
            </div>
          </div>

          {/* Instaladores Nativos .EXE, .APK y Guía Gratis para iPhone / iPad (iOS vía Safari) */}
          <div className="pt-6 border-t border-[var(--border-subtle)] space-y-4">
            <div>
              <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                Instalación en Windows (.exe), Android (.apk) y iPhone / iPad (iOS vía Safari Gratis)
              </h3>
              <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-relaxed">
                Todos los dispositivos cargan directamente la URL en vivo y comparten la misma base de datos en tiempo real: ventas, gastos, cocina, cortes, contraseñas y notificaciones.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl bizu-subtle flex flex-col justify-between gap-3">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
                    <Monitor className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                    <span>Windows (.zip / .exe) + ESC/POS</span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                    Incluye el instalador 1-clic para Windows y el proyecto Electron listo para compilar{' '}
                    <code>POSData-Setup.exe</code> / <code>POSData-Portable.exe</code> con impresión térmica silenciosa y cajón RJ11.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const name = buildAndDownloadWindowsKit({
                      appUrl: window.location.origin,
                      branchId: activeBranch?.id ?? null,
                      branchName: activeBranch?.name ?? null,
                      businessName: preferences.businessName,
                      accountEmail: userEmail,
                    });
                    setZipErr(null);
                    setBackupMsg(`Descargado ${name}`);
                  }}
                  className="inline-flex items-center justify-center gap-2 px-3 py-2.5 min-h-[40px] rounded-xl text-xs font-bold bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] hover:opacity-95 transition-opacity cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  Descargar Windows (.zip)
                </button>
              </div>

              <div className="p-4 rounded-xl bizu-subtle flex flex-col justify-between gap-3">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
                    <Smartphone className="w-4 h-4 text-[var(--accent-secondary)] shrink-0" />
                    <span>Android (APK Kit + Chrome)</span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                    Incluye el proyecto Capacitor para generar <code>POSData-Android.apk</code> en 1 clic (local o GitHub Actions) y lanzador directo para instalar en Chrome Android.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const name = buildAndDownloadAndroidKit({
                      appUrl: window.location.origin,
                      branchId: activeBranch?.id ?? null,
                      branchName: activeBranch?.name ?? null,
                      businessName: preferences.businessName,
                      accountEmail: userEmail,
                    });
                    setZipErr(null);
                    setBackupMsg(`Descargado ${name}`);
                  }}
                  className="inline-flex items-center justify-center gap-2 px-3 py-2.5 min-h-[40px] rounded-xl text-xs font-bold bg-[var(--accent-secondary-soft)] border border-[var(--accent-secondary-border)] text-[var(--accent-secondary)] hover:brightness-110 transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  Descargar Android APK Kit (.zip)
                </button>
              </div>

              <div className="p-4 rounded-xl bg-[var(--accent-secondary-soft)] border border-[var(--accent-secondary-border)] space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
                  <Smartphone className="w-4 h-4 text-[var(--accent-secondary)] shrink-0" />
                  <span>iPhone / iPad (iOS vía Safari · 100% Gratis)</span>
                </div>
                <ol className="space-y-1.5 text-[11px] text-[var(--text-secondary)] list-decimal list-inside leading-relaxed">
                  <li>
                    Escanea el código QR de arriba o abre el enlace en{' '}
                    <strong className="text-[var(--text-primary)]">Safari</strong> (debe ser Safari,
                    no Chrome ni WhatsApp).
                  </li>
                  <li>
                    Toca el botón <strong className="text-[var(--text-primary)]">Compartir</strong>{' '}
                    (cuadro con flecha hacia arriba en la barra inferior).
                  </li>
                  <li>
                    Desliza hacia abajo y toca{' '}
                    <strong className="text-[var(--text-primary)]">Agregar a pantalla de inicio</strong>{' '}
                    → <strong className="text-[var(--text-primary)]">Agregar</strong>.
                  </li>
                  <li>
                    Abre el ícono de <strong className="text-[var(--text-primary)]">POS &amp; Data</strong>{' '}
                    desde tu pantalla de inicio, inicia sesión con{' '}
                    <strong className="text-[var(--text-primary)]">{userEmail}</strong> y listo. Se
                    sincroniza al instante y se actualiza sola sin App Store.
                  </li>
                </ol>
              </div>
            </div>
          </div>

          {/* Base de Datos Editable (.txt) en PC Windows */}
          <div className="pt-6 border-t border-[var(--border-subtle)] space-y-4">
            <div className="flex items-start gap-2.5">
              <FileText className="w-4 h-4 text-[var(--accent-primary)] mt-0.5 shrink-0" />
              <div>
                <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                  Base de Datos Editable en Archivo .txt (Bloc de notas)
                </h3>
                <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-relaxed">
                  Genera <code>POSData-BaseDeDatos.txt</code> en tu PC para ver y editar sucursales, empleados o fondos iniciales directamente en texto plano y sincronizar tus cambios con Windows y Android.
                </p>
              </div>
            </div>

            <input
              ref={txtImportRef}
              type="file"
              accept=".txt,text/plain"
              onChange={(e) => void handleUploadEditedTxt(e)}
              className="hidden"
            />

            <div className="flex flex-wrap items-center gap-2.5">
              {canLinkNativeTxt && (
                <button
                  type="button"
                  disabled={txtBusy}
                  onClick={() => void handleLinkOrCreateTxt()}
                  className="bizu-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <FolderSync className="w-3.5 h-3.5" />
                  <span>
                    {linkedTxtHandle
                      ? `Archivo vinculado: ${linkedTxtHandle.name}`
                      : 'Crear / Vincular POSData-BaseDeDatos.txt en mi PC'}
                  </span>
                </button>
              )}

              {(linkedTxtHandle || window.bizuDesktop?.isDesktop) && (
                <>
                  <button
                    type="button"
                    disabled={txtBusy}
                    onClick={() => void handleRefreshLinkedTxt()}
                    className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                    <span>Guardar cambios al .txt</span>
                  </button>
                  <button
                    type="button"
                    disabled={txtBusy}
                    onClick={() => void handleApplyFromLinkedTxt()}
                    className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    <Upload className="w-3.5 h-3.5 text-[var(--status-ok)]" />
                    <span>Aplicar cambios del .txt</span>
                  </button>
                </>
              )}

              <button
                type="button"
                disabled={txtBusy}
                onClick={() => void handleDownloadEditableTxt()}
                className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                <span>Descargar .txt</span>
              </button>

              <button
                type="button"
                disabled={txtBusy}
                onClick={() => txtImportRef.current?.click()}
                className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <Upload className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
                <span>Importar .txt editado</span>
              </button>
            </div>

            {txtFeedback && (
              <p className="text-xs text-[var(--status-ok)] leading-relaxed">{txtFeedback}</p>
            )}
            {txtError && (
              <p role="alert" className="text-xs text-[var(--status-danger)] leading-relaxed">
                {txtError}
              </p>
            )}
          </div>
        </section>
      )}

      {/* SECCIÓN 4: PERSONALIZADOR DE TICKETS Y MANTENIMIENTO DE DATOS */}
      {section === 'impresion' && (
        <div className="space-y-6">
          <PrinterManagerPanel
            preferences={preferences}
            products={products}
            branchName={activeBranch?.name || 'Sucursal Principal'}
            onPreferencesChange={onPreferencesChange}
          />

          <TicketCustomizer
            config={preferences.ticketConfig}
            onChange={(nextTicketConfig) => updatePref('ticketConfig', nextTicketConfig)}
            ticketWidth={ticketWidth}
            onTicketWidthChange={onTicketWidthChange}
            includeExpensesOnTicket={includeExpensesOnTicket}
            onIncludeExpensesChange={onIncludeExpensesChange}
            activeBranch={activeBranch}
            cashierName={userDisplayName}
            onPrintSampleReceipt={onPrintSampleReceipt}
          />

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div className="xl:col-span-5 space-y-6">
              {/* Direct ESC/POS Thermal Printing & RJ11 Cash Drawer */}
              <section className="bizu-card rounded-2xl p-6 space-y-4">
                <div className="flex items-start gap-2.5 pb-3 border-b border-[var(--border-subtle)]">
                  <Printer className="w-5 h-5 text-[var(--accent-primary)] mt-0.5 shrink-0" />
                  <div>
                    <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                      Impresión Térmica Directa (ESC/POS) y Cajón de Dinero
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Imprime tickets al instante sin ventana del navegador y abre el cajón RJ11 automáticamente al cobrar en efectivo.
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <label className="flex items-start gap-2.5 text-xs font-medium text-[var(--text-primary)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={preferences.directEscPosEnabled}
                      onChange={(e) => updatePref('directEscPosEnabled', e.target.checked)}
                      className="w-4 h-4 mt-0.5 accent-[var(--accent-primary)] cursor-pointer shrink-0"
                    />
                    <span>
                      Usar envío directo ESC/POS (USB-Serial / Bluetooth) sin cuadro de diálogo
                    </span>
                  </label>
                  <label className="flex items-start gap-2.5 text-xs font-medium text-[var(--text-primary)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={preferences.autoOpenCashDrawer}
                      onChange={(e) => updatePref('autoOpenCashDrawer', e.target.checked)}
                      className="w-4 h-4 mt-0.5 accent-[var(--accent-primary)] cursor-pointer shrink-0"
                    />
                    <span>
                      Abrir cajón de dinero (pulso RJ11) automáticamente al cobrar en efectivo
                    </span>
                  </label>
                </div>

                <div className="p-3 rounded-xl bizu-subtle text-xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--text-secondary)]">Estado de impresora serial:</span>
                    <span
                      className={`font-bold ${
                        escPosStatus.connected ? 'text-[var(--status-ok)]' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {escPosStatus.connected ? escPosStatus.label : 'Desconectada'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {!escPosStatus.connected ? (
                      <button
                        type="button"
                        onClick={async () => {
                          setEscPosErr(null);
                          setEscPosMsg(null);
                          try {
                            const label = await connectEscPosSerialPrinter(9600);
                            setEscPosStatus(getConnectedEscPosPrinterStatus());
                            setEscPosMsg(`Conectada: ${label}`);
                          } catch (err) {
                            setEscPosErr(
                              err instanceof Error
                                ? err.message
                                : 'No se pudo conectar la impresora serial.',
                            );
                          }
                        }}
                        className="bizu-btn-primary px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer"
                      >
                        Conectar Impresora Térmica
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          await disconnectEscPosSerialPrinter();
                          setEscPosStatus(getConnectedEscPosPrinterStatus());
                          setEscPosMsg('Impresora desconectada.');
                        }}
                        className="bizu-btn-secondary px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Desconectar
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={async () => {
                        setEscPosErr(null);
                        setEscPosMsg(null);
                        const res = await triggerCashDrawerOpen();
                        if (res.ok) setEscPosMsg(res.message);
                        else setEscPosErr(res.message);
                      }}
                      className="bizu-btn-secondary px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Probar Cajón de Dinero
                    </button>
                  </div>
                  {escPosMsg && <p className="text-[11px] text-[var(--status-ok)]">{escPosMsg}</p>}
                  {escPosErr && <p className="text-[11px] text-[var(--status-danger)]">{escPosErr}</p>}
                </div>
              </section>

              <section className="bizu-card rounded-2xl p-6 space-y-2.5">
                <div className="flex items-center gap-2.5">
                  <Monitor className="w-4 h-4 text-[var(--accent-primary)]" />
                  <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                    Consejo de impresión en Windows
                  </h3>
                </div>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                  Al imprimir tickets térmicos desde Windows, selecciona tu impresora de rollo (80mm o 58mm), desactiva “Encabezados y pies de página” y deja los márgenes en “Ninguno”.
                </p>
              </section>
            </div>

            <div className="xl:col-span-7 space-y-6">
            {isAdmin || activeOperatorSession?.type === 'owner' ? (
              <section className="bizu-card rounded-2xl p-6 space-y-4">
                <div className="flex items-start gap-3 pb-3 border-b border-[var(--border-subtle)]">
                  <Database className="w-5 h-5 text-[var(--status-danger)] mt-0.5 shrink-0" />
                  <div>
                    <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                      Limpieza y Mantenimiento de Base de Datos
                    </h2>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Elimina jornadas, comandas, compras y movimientos de prueba conservando tus{' '}
                      <strong className="text-[var(--text-secondary)]">
                        {employeesCount} empleado(s)
                      </strong>{' '}
                      y{' '}
                      <strong className="text-[var(--text-secondary)]">
                        {branchesCount} sucursal(es)
                      </strong>
                      .
                    </p>
                  </div>
                </div>

                {purgeStatus && (
                  <div className="p-3 rounded-lg bg-[var(--status-ok-bg)] border border-[var(--status-ok-border)] text-xs text-[var(--status-ok)]">
                    {purgeStatus}
                  </div>
                )}

                {!confirmPurge ? (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-[var(--text-secondary)]">
                      Actualmente hay{' '}
                      <strong className="font-mono-num text-[var(--text-primary)]">
                        {cutsCount}
                      </strong>{' '}
                      jornada(s) en la base de datos.
                    </span>
                    <button
                      type="button"
                      disabled={cutsCount === 0}
                      onClick={() => {
                        setConfirmPurge(true);
                        setPurgeStatus(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)] disabled:opacity-40 whitespace-nowrap cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Limpiar registros numéricos
                    </button>
                  </div>
                ) : (
                  <div className="p-3.5 rounded-lg bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] space-y-3">
                    <p className="text-xs text-[var(--text-primary)] leading-relaxed">
                      <strong>Confirmación:</strong> Esta acción borrará permanentemente las{' '}
                      <strong>{cutsCount} jornada(s)</strong> y todas sus comandas, gastos y movimientos. Tus empleados y sucursales NO se borrarán.
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={purging}
                        onClick={() => void handlePurge()}
                        className="px-4 py-2 text-xs font-bold rounded-lg bg-[var(--status-danger)] text-white disabled:opacity-60 whitespace-nowrap cursor-pointer"
                      >
                        {purging ? 'Limpiando...' : 'Sí, borrar todos los registros numéricos'}
                      </button>
                      <button
                        type="button"
                        disabled={purging}
                        onClick={() => setConfirmPurge(false)}
                        className="bizu-btn-secondary px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}

                {isAdmin && (
                <div className="pt-4 mt-4 border-t border-[var(--border-subtle)] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-xs font-bold text-[var(--text-primary)]">
                        Reinicio Completo desde Cero (Sucursales + Usuarios + Todo)
                      </h3>
                      <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                        Borra las {branchesCount} sucursal(es), {registeredUsersCount} usuario(s) registrados, {employeesCount} empleado(s) y {cutsCount} jornada(s).
                      </p>
                    </div>

                    {!confirmFullReset && (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmFullReset(true);
                          setFullResetStatus(null);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)] whitespace-nowrap cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Borrar todo y empezar de cero
                      </button>
                    )}
                  </div>

                  {fullResetStatus && (
                    <div className="p-3 rounded-lg bg-[var(--status-ok-bg)] border border-[var(--status-ok-border)] text-xs text-[var(--status-ok)]">
                      {fullResetStatus}
                    </div>
                  )}

                  {confirmFullReset && (
                    <div className="p-3.5 rounded-lg bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] space-y-3">
                      <p className="text-xs text-[var(--text-primary)] leading-relaxed">
                        <strong>Atención:</strong> Se borrarán TODAS las sucursales, empleados, cortes y perfiles de usuarios registrados en Firestore.
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={resettingAll}
                          onClick={() => void handleFullReset()}
                          className="px-4 py-2 text-xs font-bold rounded-lg bg-[var(--status-danger)] text-white disabled:opacity-60 whitespace-nowrap cursor-pointer"
                        >
                          {resettingAll
                            ? 'Reiniciando base de datos...'
                            : 'Sí, reiniciar todo desde cero'}
                        </button>
                        <button
                          type="button"
                          disabled={resettingAll}
                          onClick={() => setConfirmFullReset(false)}
                          className="bizu-btn-secondary px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                )}
              </section>
            ) : (
              <section className="bizu-card rounded-2xl p-6 space-y-2">
                <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Resumen de datos en tu cuenta
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  {branchesCount} sucursal(es) · {employeesCount} empleado(s) · {cutsCount} jornada(s) guardadas.
                </p>
              </section>
            )}
            </div>
          </div>
        </div>
      )}

      {/* SECCIÓN BASE DE DATOS (AGREGAR, BORRAR POR CATEGORÍA E IMPORTAR) */}
      {section === 'migracion' && (
        <SoftRestaurantMigrationPanel
          uid={uid}
          activeBranch={activeBranch}
          defaultManagerName={userDisplayName || 'Caja'}
          products={products}
          customers={customers}
          suppliers={suppliers}
          cutsCount={cutsCount}
          isAdmin={isAdmin}
          activeOperatorSession={activeOperatorSession}
          onRequestOwnerSwitch={onRequestOwnerSwitch}
          onBatchUpsertProducts={
            onBatchUpsertProducts ??
            (async () => ({ created: 0, updated: 0 }))
          }
          onCreateProduct={onCreateProduct}
          onUpdateProduct={onUpdateProduct}
          onDeleteProduct={onDeleteProduct}
          onDeleteProductsByCategory={onDeleteProductsByCategory}
          onCreateCustomer={onCreateCustomer}
          onDeleteCustomer={onDeleteCustomer}
          onDeleteCustomersBatch={onDeleteCustomersBatch}
          onCreateSupplier={onCreateSupplier}
          onDeleteSupplier={onDeleteSupplier}
          onDeleteSuppliersBatch={onDeleteSuppliersBatch}
          onDeleteSalesByScope={onDeleteSalesByScope}
          onDeleteExpensesByScope={onDeleteExpensesByScope}
        />
      )}

      {/* SECCIÓN INTEGRACIONES: SAT PAC, TERMINALES Y DELIVERY */}
      {section === 'integraciones' && (
        <IntegrationsSettingsPanel
          preferences={preferences}
          onPreferencesChange={onPreferencesChange}
          onOpenSelfInvoicePortal={onOpenSelfInvoicePortal}
        />
      )}

      {/* SECCIÓN SUGERENCIAS Y BANDEJA DEL CREADOR */}
      {section === 'sugerencias' && (
        <SuggestionsPanel
          uid={uid}
          userEmail={userEmail}
          userDisplayName={userDisplayName}
          activeBranch={activeBranch}
          isAdmin={isAdmin}
        />
      )}

          {/* SECCIÓN NOTAS DEL PARCHE */}
          {section === 'parches' && (
            <div className="space-y-4">
              <div className="bizu-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
                      <History className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
                      <span>Notas del parche</span>
                    </h2>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Resumen breve de lo añadido, cambiado o eliminado en cada actualización publicada.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="px-2.5 py-1 rounded-md font-mono-num font-bold bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] border border-[var(--accent-primary)]/30">
                      Versión actual: v{CURRENT_APP_VERSION}
                    </span>
                    <span className="px-2.5 py-1 rounded-md font-mono-num text-[var(--text-secondary)] bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
                      Siguiente: v{getNextPatchVersion(CURRENT_APP_VERSION)}
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-[var(--text-muted)] border-t border-[var(--border-subtle)] pt-2.5">
                  Regla de versionado: cada actualización suma un parche desde <strong>1.0.1</strong> hasta{' '}
                  <strong>1.0.15</strong>; la siguiente pasa a <strong>1.1.0</strong> y repite el ciclo.
                </p>
              </div>

              <div className="space-y-3">
                {PATCH_NOTES.map((release, idx) => (
                  <article
                    key={release.version}
                    className="bizu-card p-4 sm:p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-md font-mono-num text-xs font-bold bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]">
                          v{release.version}
                        </span>
                        <h3 className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)]">
                          {release.title}
                        </h3>
                        {idx === 0 && (
                          <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[var(--status-ok-bg)] text-[var(--status-ok)] border border-[var(--status-ok-border)]">
                            Actual
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-mono-num text-[var(--text-muted)]">
                        {release.date}
                      </span>
                    </div>

                    <ul className="space-y-2">
                      {release.changes.map((item, itemIdx) => {
                        const badgeClass =
                          item.kind === 'added'
                            ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok)] border-[var(--status-ok-border)]'
                            : item.kind === 'removed'
                              ? 'bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]'
                              : item.kind === 'changed'
                                ? 'bg-[var(--status-warn-bg)] text-[var(--status-warn)] border-[var(--status-warn-border)]'
                                : 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] border-[var(--accent-primary)]/30';
                        return (
                          <li
                            key={`${release.version}-${itemIdx}`}
                            className="flex items-start gap-2.5 text-xs sm:text-sm text-[var(--text-primary)]"
                          >
                            <span
                              className={`shrink-0 mt-0.5 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide border ${badgeClass}`}
                            >
                              {PATCH_CHANGE_LABELS[item.kind]}
                            </span>
                            <span className="leading-snug text-[var(--text-secondary)]">
                              {item.text}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </article>
                ))}
              </div>
            </div>
          )}

          {/* SECCIÓN 5: AYUDA Y GUÍA DE USO */}
          {section === 'ayuda' && <HelpGuideView />}
        </div>
      </div>
    </div>
  );
}
