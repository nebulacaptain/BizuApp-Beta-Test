import React, { useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Check,
  Copy,
  ImagePlus,
  LayoutList,
  Move,
  Printer,
  QrCode,
  ReceiptText,
  RotateCcw,
  SlidersHorizontal,
  Type,
  Wifi,
  X,
} from 'lucide-react';
import type {
  Branch,
  CashMovementRecord,
  DailyCut,
  DaySummary,
  ExpenseRecord,
  TicketWidth,
} from '../types/bizu';
import {
  DEFAULT_TICKET_CUSTOMIZATION,
  type TicketCustomization,
  type TicketFontSize,
  type TicketSeparatorStyle,
} from '../utils/appPreferences';
import { getTodayIsoDate } from '../utils/calculations';
import { compressTicketLogo } from '../utils/media';
import {
  copyThermalTicketImageToClipboard,
  renderClosingThermalTicketPng,
  renderCustomerSaleTicketPng,
} from '../utils/thermalTicketCanvas';
import { CustomerSaleTicket, type CustomerReceiptData } from './CustomerSaleTicket';
import { ThermalTicket } from './ThermalTicket';

type EditorTab = 'encabezado' | 'contenido' | 'pie' | 'estilo';
type PreviewMode = 'cliente' | 'corte';

interface Props {
  config: TicketCustomization;
  onChange: (next: TicketCustomization) => void;
  ticketWidth: TicketWidth;
  onTicketWidthChange: (width: TicketWidth) => void;
  includeExpensesOnTicket: boolean;
  onIncludeExpensesChange: (val: boolean) => void;
  activeBranch: Branch | null;
  cashierName: string;
  onPrintSampleReceipt: (receipt: CustomerReceiptData) => void;
}

const EDITOR_TABS: { id: EditorTab; label: string; icon: typeof Type }[] = [
  { id: 'encabezado', label: 'Encabezado y Logo', icon: Type },
  { id: 'contenido', label: 'Campos Visibles', icon: LayoutList },
  { id: 'pie', label: 'Pie, Wi-Fi y QR', icon: Wifi },
  { id: 'estilo', label: 'Estilo y Papel', icon: SlidersHorizontal },
];

const SEPARATOR_OPTIONS: { id: TicketSeparatorStyle; label: string; sample: string }[] = [
  { id: 'dashed', label: 'Guiones', sample: '- - - - - -' },
  { id: 'solid', label: 'Línea continua', sample: '──────────' },
  { id: 'dotted', label: 'Puntos', sample: '············' },
  { id: 'double', label: 'Línea doble', sample: '══════════' },
];

const FONT_SIZE_OPTIONS: { id: TicketFontSize; label: string; hint: string }[] = [
  { id: 'compact', label: 'Compacta', hint: 'Ahorra papel' },
  { id: 'normal', label: 'Estándar', hint: 'Balanceada' },
  { id: 'large', label: 'Grande', hint: 'Más legible' },
];

function ToggleRow({
  checked,
  onChange,
  title,
  description,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  title: string;
  description?: string;
}) {
  return (
    <label className="flex items-start justify-between gap-3 p-3 rounded-xl bizu-subtle cursor-pointer select-none hover:border-[var(--accent-secondary)] border border-transparent transition-colors">
      <div className="min-w-0">
        <div className="text-xs font-semibold text-[var(--text-primary)]">{title}</div>
        {description && (
          <div className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">
            {description}
          </div>
        )}
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="w-4 h-4 mt-0.5 shrink-0 accent-[var(--accent-primary)] cursor-pointer"
      />
    </label>
  );
}

export function TicketCustomizer({
  config,
  onChange,
  ticketWidth,
  onTicketWidthChange,
  includeExpensesOnTicket,
  onIncludeExpensesChange,
  activeBranch,
  cashierName,
  onPrintSampleReceipt,
}: Props) {
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [editorTab, setEditorTab] = useState<EditorTab>('encabezado');
  const [previewMode, setPreviewMode] = useState<PreviewMode>('cliente');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [presetNotice, setPresetNotice] = useState<string | null>(null);
  const [copyingPreviewImage, setCopyingPreviewImage] = useState(false);
  const [copyPreviewNotice, setCopyPreviewNotice] = useState<{
    kind: 'ok' | 'warn';
    text: string;
  } | null>(null);

  function updateField<K extends keyof TicketCustomization>(
    key: K,
    value: TicketCustomization[K],
  ) {
    onChange({ ...config, [key]: value });
    setPresetNotice(null);
  }

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoError(null);
    setUploadingLogo(true);
    try {
      const dataUrl = await compressTicketLogo(file);
      onChange({ ...config, logoDataUrl: dataUrl, showLogo: true });
      setPresetNotice('Logotipo cargado y optimizado para impresión térmica.');
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'No se pudo cargar el logotipo.');
    } finally {
      setUploadingLogo(false);
      if (logoInputRef.current) logoInputRef.current.value = '';
    }
  }

  function applyQuickPreset(
    kind: 'completo' | 'minimal' | 'wifi-qr' | 'restaurante' | 'fiscal',
  ) {
    if (kind === 'completo') {
      onChange({
        ...config,
        subtitle: config.subtitle || 'Atención y calidad todos los días',
        showBranchName: true,
        showBranchAddress: true,
        showDateTime: true,
        showFolioAndShift: true,
        showCashierName: true,
        showItemModifiers: true,
        showItemNotes: true,
        showPaymentBreakdown: true,
        showCashAndChange: true,
        footerThankYou: config.footerThankYou || '¡Gracias por tu preferencia!',
        footerMessage: config.footerMessage || 'Conserve su ticket · Vuelva pronto',
        separatorStyle: 'dashed',
        fontSize: 'normal',
        headerAlign: 'center',
        logoAlign: 'center',
      });
      setPresetNotice('Plantilla "Completo Estándar" aplicada.');
      return;
    }

    if (kind === 'minimal') {
      onChange({
        ...config,
        showLogo: false,
        subtitle: '',
        headerExtraLine: '',
        showBranchAddress: false,
        showCashierName: false,
        showItemNotes: false,
        showQrCode: false,
        showAppBrandFooter: false,
        footerMessage: '',
        separatorStyle: 'dotted',
        fontSize: 'compact',
        headerAlign: 'center',
        logoAlign: 'center',
      });
      setPresetNotice('Plantilla "Minimalista Rápido" aplicada (ahorro de papel).');
      return;
    }

    if (kind === 'restaurante') {
      onChange({
        ...config,
        customerTitle: 'COMPROBANTE DE CONSUMO',
        subtitle: config.subtitle || 'Servicio en mesa y para llevar',
        showBranchName: true,
        showBranchAddress: true,
        showDateTime: true,
        showFolioAndShift: true,
        showCashierName: true,
        showItemModifiers: true,
        showItemNotes: true,
        showPaymentBreakdown: true,
        showCashAndChange: true,
        footerThankYou: '¡Buen provecho y gracias por tu visita!',
        footerMessage: 'La propina es opcional · Verifica tus platillos al recibir',
        separatorStyle: 'solid',
        fontSize: 'large',
        headerAlign: 'left',
        logoAlign: 'left',
        uppercaseBusinessName: true,
      });
      setPresetNotice('Plantilla "Restaurante / Comanda" aplicada (logo a la izquierda y letra grande).');
      return;
    }

    if (kind === 'fiscal') {
      onChange({
        ...config,
        customerTitle: 'NOTA DE VENTA · CFDI',
        subtitle: config.subtitle || 'Comprobante de compra',
        rfcOrTaxId: config.rfcOrTaxId || 'RFC: XAXX010101000',
        showBranchName: true,
        showBranchAddress: true,
        showDateTime: true,
        showFolioAndShift: true,
        showCashierName: true,
        showItemModifiers: true,
        showItemNotes: false,
        showPaymentBreakdown: true,
        showCashAndChange: true,
        footerThankYou: 'Gracias por su compra',
        footerMessage: 'Solicita tu factura CFDI 4.0 el mismo día de tu consumo con tu folio de ticket.',
        separatorStyle: 'double',
        fontSize: 'normal',
        headerAlign: 'left',
        logoAlign: 'right',
        uppercaseBusinessName: true,
      });
      setPresetNotice('Plantilla "Ejecutivo / Fiscal" aplicada (logo a la derecha y aviso CFDI).');
      return;
    }

    onChange({
      ...config,
      subtitle: config.subtitle || 'Atención y servicio de calidad',
      wifiNetwork: config.wifiNetwork || 'MiNegocio_Clientes',
      wifiPassword: config.wifiPassword || 'clientes2026',
      socialHandle: config.socialHandle || 'Instagram: @minegocio',
      showQrCode: true,
      qrLabel: config.qrLabel || 'Escanea nuestro catálogo y promociones',
      qrUrl: config.qrUrl || 'https://instagram.com/minegocio',
      separatorStyle: 'double',
      fontSize: 'normal',
      headerAlign: 'center',
      logoAlign: 'center',
    });
    setEditorTab('pie');
    setPresetNotice('Plantilla "Con Wi-Fi y QR" aplicada. Personaliza tu red y enlace abajo.');
  }

  const today = useMemo(() => getTodayIsoDate(), []);

  const sampleCustomerReceipt: CustomerReceiptData = useMemo(
    () => ({
      branchName: activeBranch?.name || 'Sucursal Centro',
      branchAddress: activeBranch?.address || 'Av. Reforma 245, Col. Centro',
      folio: 'POS-0042',
      date: today,
      time: '10:24',
      shift: '1',
      cashierName: cashierName || 'Ana Morales',
      metadata: {
        items: [
          {
            productId: 'sample-1',
            sku: 'CAF-01',
            name: 'Latte Vainilla Grande',
            category: 'Café Caliente',
            qty: 1,
            unitPrice: 68,
            modifiers: [
              { groupName: 'Leche', optionName: 'Leche de Avena', priceDelta: 12 },
              { groupName: 'Extras', optionName: 'Shot Extra', priceDelta: 15 },
            ],
            note: 'Bien caliente, poca espuma',
            lineTotal: 95,
          },
          {
            productId: 'sample-2',
            sku: 'PAN-03',
            name: 'Croissant Mantequilla',
            category: 'Panadería',
            qty: 2,
            unitPrice: 42,
            modifiers: [],
            note: '',
            lineTotal: 84,
          },
        ],
        subtotal: 179,
        discountType: 'none',
        discountValue: 0,
        discountAmount: 0,
        total: 179,
        paymentBreakdown: [{ method: 'efectivo', amount: 179 }],
        cashTendered: 200,
        changeDue: 21,
      },
    }),
    [activeBranch?.address, activeBranch?.name, cashierName, today],
  );

  const sampleCut: DailyCut = useMemo(
    () => ({
      id: 'sample-cut',
      ownerId: 'preview',
      date: today,
      branchId: activeBranch?.id || 'sample-branch',
      branchName: activeBranch?.name || 'Sucursal Centro',
      shift1Manager: cashierName || 'Ana Morales',
      shift2Manager: 'Carlos Ruiz',
      shift1OpeningFund: 1000,
      shift2OpeningFund: 1000,
      shift1ActualCash: 3420,
      shift2ActualCash: 2890,
      shift1Counted: true,
      shift2Counted: false,
      observations: 'Jornada sin incidencias. Se entregó retiro parcial a gerencia.',
      status: 'abierto',
      closedBy: '',
      closedAt: '',
    }),
    [activeBranch?.id, activeBranch?.name, cashierName, today],
  );

  const sampleExpenses: ExpenseRecord[] = useMemo(
    () => [
      {
        id: 'exp-1',
        ownerId: 'preview',
        cutId: 'sample-cut',
        shift: '1',
        folio: 'G-01',
        managerName: sampleCut.shift1Manager,
        time: '09:15',
        concept: 'Leche entera y deslactosada',
        category: 'Insumos',
        amount: 280,
        receiptType: 'ninguno',
        receiptNote: '',
        receiptFileName: '',
        receiptMimeType: '',
        hasAttachment: false,
      },
    ],
    [sampleCut.shift1Manager],
  );

  const sampleMovements: CashMovementRecord[] = useMemo(
    () => [
      {
        id: 'mov-1',
        ownerId: 'preview',
        cutId: 'sample-cut',
        shift: '1',
        type: 'retiro',
        concept: 'Retiro parcial a gerencia',
        amount: 500,
        time: '13:40',
      },
    ],
    [],
  );

  const sampleSummary: DaySummary = useMemo(
    () => ({
      shift1: {
        shift: '1',
        managerName: sampleCut.shift1Manager,
        openingFund: 1000,
        cashSales: 2700,
        cardSales: 1450,
        transferSales: 320,
        couponSales: 0,
        otherSales: 0,
        totalSales: 4470,
        nonCashSales: 1770,
        cashEntries: 0,
        expenses: 280,
        withdrawals: 0,
        deposits: 0,
        totalOutflows: 280,
        expectedCash: 3420,
        actualCash: 3420,
        counted: true,
        difference: 0,
        orderCount: 38,
        expenseCount: 1,
      },
      shift2: {
        shift: '2',
        managerName: sampleCut.shift2Manager,
        openingFund: 1000,
        cashSales: 1890,
        cardSales: 980,
        transferSales: 0,
        couponSales: 0,
        otherSales: 0,
        totalSales: 2870,
        nonCashSales: 980,
        cashEntries: 0,
        expenses: 0,
        withdrawals: 0,
        deposits: 0,
        totalOutflows: 0,
        expectedCash: 2890,
        actualCash: 2890,
        counted: false,
        difference: 0,
        orderCount: 24,
        expenseCount: 0,
      },
      totalOpeningFund: 2000,
      totalCashSales: 4590,
      totalCardSales: 2430,
      totalTransferSales: 320,
      totalCouponSales: 0,
      totalOtherSales: 0,
      totalSales: 7340,
      totalNonCashSales: 2750,
      totalCashEntries: 0,
      totalExpenses: 280,
      totalWithdrawals: 0,
      totalDeposits: 0,
      totalOutflows: 280,
      totalExpectedCash: 6310,
      totalActualCash: 6310,
      totalDifference: 0,
      totalOrderCount: 62,
      totalExpenseCount: 1,
    }),
    [sampleCut.shift1Manager, sampleCut.shift2Manager],
  );

  return (
    <section className="bizu-card rounded-2xl p-6 space-y-6">
      {/* Cabecera del Editor Visual de Tickets */}
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
        <div className="flex items-start gap-3">
          <ReceiptText className="w-5 h-5 text-[var(--accent-primary)] mt-0.5 shrink-0" />
          <div>
            <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              Personalizador Visual de Tickets Térmicos
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Diseña tu ticket de cliente (POS) y de corte de caja en tiempo real: logo, encabezado, campos, Wi-Fi, código QR y estilo de papel.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => applyQuickPreset('completo')}
            className="bizu-btn-secondary px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
          >
            Completo
          </button>
          <button
            type="button"
            onClick={() => applyQuickPreset('minimal')}
            className="bizu-btn-secondary px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
          >
            Minimalista
          </button>
          <button
            type="button"
            onClick={() => applyQuickPreset('wifi-qr')}
            className="bizu-btn-secondary px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
          >
            Con Wi-Fi y QR
          </button>
          <button
            type="button"
            onClick={() => applyQuickPreset('restaurante')}
            className="bizu-btn-secondary px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
          >
            Restaurante / Comanda
          </button>
          <button
            type="button"
            onClick={() => applyQuickPreset('fiscal')}
            className="bizu-btn-secondary px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
          >
            Ejecutivo / Fiscal
          </button>
          <button
            type="button"
            onClick={() => {
              onChange({ ...DEFAULT_TICKET_CUSTOMIZATION });
              setPresetNotice('Diseño de ticket restablecido a valores originales.');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] rounded-lg hover:bg-[var(--bg-hover)] transition-colors whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restablecer
          </button>
        </div>
      </div>

      {presetNotice && (
        <p className="text-xs text-[var(--status-ok)]">{presetNotice}</p>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Columna izquierda: Controles organizados en 4 pestañas limpias */}
        <div className="xl:col-span-7 space-y-5">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
            {EDITOR_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = editorTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setEditorTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* TAB 1: ENCABEZADO Y LOGO */}
          {editorTab === 'encabezado' && (
            <div className="space-y-5">
              {/* Carga de logotipo */}
              <div className="p-4 rounded-xl bizu-subtle space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      Logotipo de tu negocio en el ticket
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Se convierte automáticamente a alto contraste blanco y negro para impresoras térmicas.
                    </p>
                  </div>

                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handleLogoUpload(e)}
                    className="hidden"
                  />

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={uploadingLogo}
                      onClick={() => logoInputRef.current?.click()}
                      className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-60"
                    >
                      <ImagePlus className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                      {uploadingLogo
                        ? 'Procesando...'
                        : config.logoDataUrl
                          ? 'Cambiar logo'
                          : 'Subir logo'}
                    </button>

                    {config.logoDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          onChange({ ...config, logoDataUrl: null, showLogo: false })
                        }
                        className="bizu-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5 text-[var(--status-danger)]" />
                        Quitar
                      </button>
                    )}
                  </div>
                </div>

                {logoError && (
                  <p role="alert" className="text-xs text-[var(--status-danger)]">
                    {logoError}
                  </p>
                )}

                {/* Posición del logo (Izquierda / Centro / Derecha / Libre) */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                    Posición del logotipo en el ticket
                  </span>
                  <div className="inline-flex flex-wrap p-0.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                    {(
                      [
                        { id: 'left', label: 'Izquierda', Icon: AlignLeft },
                        { id: 'center', label: 'Centro', Icon: AlignCenter },
                        { id: 'right', label: 'Derecha', Icon: AlignRight },
                      ] as const
                    ).map(({ id, label, Icon }) => {
                      const active =
                        (config.logoPositionMode ?? 'header') === 'header' &&
                        (config.logoAlign ?? 'center') === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() =>
                            onChange({
                              ...config,
                              logoPositionMode: 'header',
                              logoAlign: id,
                            })
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                            active
                              ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewMode('cliente');
                        onChange({
                          ...config,
                          logoPositionMode: 'free',
                        });
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                        (config.logoPositionMode ?? 'header') === 'free'
                          ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Move className="w-3.5 h-3.5" />
                      <span>Libre</span>
                    </button>
                  </div>
                </div>

                {config.logoDataUrl && (
                  <div className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                      <div className="sm:col-span-5 flex items-center gap-3">
                        <div className="h-14 w-24 rounded-lg bg-white border border-black/15 flex items-center justify-center p-1.5 shrink-0">
                          <img
                            src={config.logoDataUrl}
                            alt="Vista previa de logotipo"
                            referrerPolicy="no-referrer"
                            style={{ opacity: Math.min(100, Math.max(5, config.logoOpacity ?? 100)) / 100 }}
                            className="max-h-full max-w-full object-contain grayscale contrast-125"
                          />
                        </div>
                        <label className="flex items-center gap-2 text-xs text-[var(--text-primary)] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={config.showLogo}
                            onChange={(e) => updateField('showLogo', e.target.checked)}
                            className="w-4 h-4 accent-[var(--accent-primary)] cursor-pointer"
                          />
                          Mostrar logo
                        </label>
                      </div>

                      <div className="sm:col-span-7 space-y-2.5">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-[var(--text-secondary)]">Tamaño / altura del logo</span>
                            <span className="font-mono-num font-bold text-[var(--accent-primary)]">
                              {config.logoHeightPx} px
                            </span>
                          </div>
                          <input
                            type="range"
                            min={24}
                            max={220}
                            step={2}
                            value={config.logoHeightPx}
                            onChange={(e) => updateField('logoHeightPx', Number(e.target.value))}
                            className="w-full accent-[var(--accent-primary)] cursor-pointer"
                          />
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-[var(--text-secondary)]">Opacidad del logo</span>
                            <span className="font-mono-num font-bold text-[var(--accent-primary)]">
                              {config.logoOpacity ?? 100}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={5}
                            max={100}
                            step={5}
                            value={config.logoOpacity ?? 100}
                            onChange={(e) => updateField('logoOpacity', Number(e.target.value))}
                            className="w-full accent-[var(--accent-primary)] cursor-pointer"
                          />
                          <p className="text-[10px] text-[var(--text-muted)]">
                            En imagen digital la transparencia es suave; en papel térmico se imprime como marca de agua punteada sin aclarar el texto.
                          </p>
                        </div>
                      </div>
                    </div>

                    {(config.logoPositionMode ?? 'header') === 'free' && (
                      <div className="p-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                            <Move className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                            Posición libre en el ticket del cliente
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                onChange({
                                  ...config,
                                  logoPositionMode: 'free',
                                  logoPosXPercent: 50,
                                  logoPosYPercent: 45,
                                  logoOpacity: Math.min(config.logoOpacity ?? 100, 20),
                                })
                              }
                              className="px-2 py-0.5 text-[10px] font-semibold rounded border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                            >
                              Marca de agua centro
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onChange({
                                  ...config,
                                  logoPositionMode: 'free',
                                  logoPosXPercent: 18,
                                  logoPosYPercent: 10,
                                })
                              }
                              className="px-2 py-0.5 text-[10px] font-semibold rounded border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                            >
                              Arriba izq.
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onChange({
                                  ...config,
                                  logoPositionMode: 'free',
                                  logoPosXPercent: 50,
                                  logoPosYPercent: 86,
                                })
                              }
                              className="px-2 py-0.5 text-[10px] font-semibold rounded border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                            >
                              Pie de ticket
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-[var(--text-secondary)]">Posición horizontal (X)</span>
                              <span className="font-mono-num font-bold text-[var(--accent-primary)]">
                                {config.logoPosXPercent ?? 50}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={1}
                              value={config.logoPosXPercent ?? 50}
                              onChange={(e) => updateField('logoPosXPercent', Number(e.target.value))}
                              className="w-full accent-[var(--accent-primary)] cursor-pointer"
                            />
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-[var(--text-secondary)]">Posición vertical (Y)</span>
                              <span className="font-mono-num font-bold text-[var(--accent-primary)]">
                                {config.logoPosYPercent ?? 35}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={1}
                              value={config.logoPosYPercent ?? 35}
                              onChange={(e) => updateField('logoPosYPercent', Number(e.target.value))}
                              className="w-full accent-[var(--accent-primary)] cursor-pointer"
                            />
                          </div>
                        </div>

                        <p className="text-[10px] text-[var(--text-muted)]">
                          Arrastra el logo directamente con el mouse o el dedo sobre la vista previa del ticket del cliente, o ajústalo con los controles X / Y.
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Campos de texto de encabezado */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="ticket-biz-name"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    Nombre del negocio
                  </label>
                  <input
                    id="ticket-biz-name"
                    type="text"
                    maxLength={60}
                    value={config.businessName}
                    onChange={(e) => updateField('businessName', e.target.value)}
                    placeholder="POS & Data"
                    className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
                  />
                </div>

                <div>
                  <label
                    htmlFor="ticket-subtitle"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    Eslogan o subtítulo (opcional)
                  </label>
                  <input
                    id="ticket-subtitle"
                    type="text"
                    maxLength={80}
                    value={config.subtitle}
                    onChange={(e) => updateField('subtitle', e.target.value)}
                    placeholder="Ej. Calidad y Servicio Todos los Días"
                    className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
                  />
                </div>

                <div>
                  <label
                    htmlFor="ticket-phone"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    Teléfono o WhatsApp
                  </label>
                  <input
                    id="ticket-phone"
                    type="text"
                    maxLength={40}
                    value={config.phone}
                    onChange={(e) => updateField('phone', e.target.value)}
                    placeholder="Ej. Tel: 55 1234 5678"
                    className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
                  />
                </div>

                <div>
                  <label
                    htmlFor="ticket-rfc"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    RFC o identificación fiscal
                  </label>
                  <input
                    id="ticket-rfc"
                    type="text"
                    maxLength={40}
                    value={config.rfcOrTaxId}
                    onChange={(e) => updateField('rfcOrTaxId', e.target.value)}
                    placeholder="Ej. RFC: MNE240101XXX"
                    className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="ticket-address"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    Dirección personalizada (si la dejas vacía, usa la dirección de la sucursal)
                  </label>
                  <input
                    id="ticket-address"
                    type="text"
                    maxLength={120}
                    value={config.customAddress}
                    onChange={(e) => updateField('customAddress', e.target.value)}
                    placeholder={activeBranch?.address || 'Ej. Av. Reforma 245, Col. Centro'}
                    className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="ticket-extra-header"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    Línea extra en encabezado (horario, aviso o sucursal)
                  </label>
                  <input
                    id="ticket-extra-header"
                    type="text"
                    maxLength={90}
                    value={config.headerExtraLine}
                    onChange={(e) => updateField('headerExtraLine', e.target.value)}
                    placeholder="Ej. Lun a Dom · 7:00 am - 9:00 pm"
                    className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
                  />
                </div>

                <div>
                  <label
                    htmlFor="ticket-customer-title"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    Título en ticket de cliente
                  </label>
                  <input
                    id="ticket-customer-title"
                    type="text"
                    maxLength={50}
                    value={config.customerTitle}
                    onChange={(e) => updateField('customerTitle', e.target.value)}
                    placeholder="TICKET DE COMPRA"
                    className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
                  />
                </div>

                <div>
                  <label
                    htmlFor="ticket-cut-title"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    Título en ticket de corte
                  </label>
                  <input
                    id="ticket-cut-title"
                    type="text"
                    maxLength={50}
                    value={config.cutTitle}
                    onChange={(e) => updateField('cutTitle', e.target.value)}
                    placeholder="CORTE DE CAJA DIARIO"
                    className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: CAMPOS VISIBLES */}
          {editorTab === 'contenido' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <ToggleRow
                  checked={config.showBranchName}
                  onChange={(v) => updateField('showBranchName', v)}
                  title="Nombre de la sucursal"
                  description="Imprime la sucursal activa debajo del nombre."
                />
                <ToggleRow
                  checked={config.showBranchAddress}
                  onChange={(v) => updateField('showBranchAddress', v)}
                  title="Dirección de sucursal"
                  description="Muestra la dirección guardada de la sucursal."
                />
                <ToggleRow
                  checked={config.showFolioAndShift}
                  onChange={(v) => updateField('showFolioAndShift', v)}
                  title="Folio y turno"
                  description="Muestra el folio POS y número de turno."
                />
                <ToggleRow
                  checked={config.showDateTime}
                  onChange={(v) => updateField('showDateTime', v)}
                  title="Fecha y hora"
                  description="Imprime la fecha y hora exacta de la venta."
                />
                <ToggleRow
                  checked={config.showCashierName}
                  onChange={(v) => updateField('showCashierName', v)}
                  title="Nombre de quien atendió"
                  description="Muestra al barista o cajero responsable."
                />
                <ToggleRow
                  checked={config.showItemModifiers}
                  onChange={(v) => updateField('showItemModifiers', v)}
                  title="Modificadores de bebidas"
                  description="Detalla tipo de leche, tamaño y extras."
                />
                <ToggleRow
                  checked={config.showItemNotes}
                  onChange={(v) => updateField('showItemNotes', v)}
                  title="Notas por producto"
                  description="Incluye instrucciones como 'sin azúcar' o 'poca espuma'."
                />
                <ToggleRow
                  checked={config.showPaymentBreakdown}
                  onChange={(v) => updateField('showPaymentBreakdown', v)}
                  title="Desglose de métodos de pago"
                  description="Muestra efectivo, tarjeta, transferencia o mixto."
                />
                <ToggleRow
                  checked={config.showCashAndChange}
                  onChange={(v) => updateField('showCashAndChange', v)}
                  title="Efectivo recibido y cambio"
                  description="Imprime el monto entregado por el cliente y su cambio."
                />
                <ToggleRow
                  checked={includeExpensesOnTicket}
                  onChange={onIncludeExpensesChange}
                  title="Folios de gastos en el corte"
                  description="Añade el detalle de compras en el ticket de cierre."
                />
              </div>

              <div className="pt-3 border-t border-[var(--border-subtle)] grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <ToggleRow
                  checked={config.showCutSignatureLine}
                  onChange={(v) => updateField('showCutSignatureLine', v)}
                  title="Línea de firma en corte"
                  description="Espacio para firma al final del ticket de cierre."
                />
                <div>
                  <label
                    htmlFor="ticket-signature-label"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    Texto debajo de la firma
                  </label>
                  <input
                    id="ticket-signature-label"
                    type="text"
                    maxLength={60}
                    disabled={!config.showCutSignatureLine}
                    value={config.cutSignatureLabel}
                    onChange={(e) => updateField('cutSignatureLabel', e.target.value)}
                    placeholder="Firma de Conformidad · POS & Data"
                    className="bizu-input w-full px-3 py-2 text-sm rounded-lg disabled:opacity-50"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: PIE, WI-FI Y QR */}
          {editorTab === 'pie' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="ticket-thank-you"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    Mensaje principal de agradecimiento
                  </label>
                  <input
                    id="ticket-thank-you"
                    type="text"
                    maxLength={80}
                    value={config.footerThankYou}
                    onChange={(e) => updateField('footerThankYou', e.target.value)}
                    placeholder="Gracias por tu preferencia"
                    className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="ticket-footer-msg"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    Nota adicional en pie de ticket (facturación, políticas o promoción)
                  </label>
                  <textarea
                    id="ticket-footer-msg"
                    rows={2}
                    maxLength={160}
                    value={config.footerMessage}
                    onChange={(e) => updateField('footerMessage', e.target.value)}
                    placeholder="Ej. Solicita tu factura el mismo día de tu consumo."
                    className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
                  />
                </div>

                <div>
                  <label
                    htmlFor="ticket-wifi-net"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    Red Wi-Fi para clientes (opcional)
                  </label>
                  <input
                    id="ticket-wifi-net"
                    type="text"
                    maxLength={48}
                    value={config.wifiNetwork}
                    onChange={(e) => updateField('wifiNetwork', e.target.value)}
                    placeholder="Ej. MiNegocio_Clientes"
                    className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
                  />
                </div>

                <div>
                  <label
                    htmlFor="ticket-wifi-pass"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    Contraseña del Wi-Fi
                  </label>
                  <input
                    id="ticket-wifi-pass"
                    type="text"
                    maxLength={48}
                    value={config.wifiPassword}
                    onChange={(e) => updateField('wifiPassword', e.target.value)}
                    placeholder="Ej. clientes2026"
                    className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="ticket-social"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    Redes sociales (Instagram, Facebook o sitio web)
                  </label>
                  <input
                    id="ticket-social"
                    type="text"
                    maxLength={60}
                    value={config.socialHandle}
                    onChange={(e) => updateField('socialHandle', e.target.value)}
                    placeholder="Ej. Instagram: @minegocio · FB: Mi Negocio"
                    className="bizu-input w-full px-3 py-2 text-sm rounded-lg"
                  />
                </div>
              </div>

              {/* Bloque QR */}
              <div className="p-4 rounded-xl bizu-subtle space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <QrCode className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      Código QR imprimible al final del ticket
                    </span>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs text-[var(--text-primary)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={config.showQrCode}
                      onChange={(e) => updateField('showQrCode', e.target.checked)}
                      className="w-4 h-4 accent-[var(--accent-primary)] cursor-pointer"
                    />
                    Activar QR
                  </label>
                </div>

                {config.showQrCode && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label
                        htmlFor="ticket-qr-url"
                        className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1"
                      >
                        Enlace del QR (menú digital, reseñas Google o Instagram)
                      </label>
                      <input
                        id="ticket-qr-url"
                        type="url"
                        maxLength={240}
                        value={config.qrUrl}
                        onChange={(e) => updateField('qrUrl', e.target.value)}
                        placeholder="https://instagram.com/minegocio"
                        className="bizu-input w-full px-3 py-1.5 text-xs font-mono-num rounded-lg"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="ticket-qr-label"
                        className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1"
                      >
                        Texto debajo del QR
                      </label>
                      <input
                        id="ticket-qr-label"
                        type="text"
                        maxLength={60}
                        value={config.qrLabel}
                        onChange={(e) => updateField('qrLabel', e.target.value)}
                        placeholder="Escanea nuestro catálogo"
                        className="bizu-input w-full px-3 py-1.5 text-xs rounded-lg"
                      />
                    </div>
                  </div>
                )}
              </div>

              <ToggleRow
                checked={config.showAppBrandFooter}
                onChange={(v) => updateField('showAppBrandFooter', v)}
                title="Mostrar pie de marca (POS & Data)"
                description="Desactívalo si prefieres un ticket 100% limpio con solo tu marca."
              />
            </div>
          )}

          {/* TAB 4: ESTILO Y PAPEL */}
          {editorTab === 'estilo' && (
            <div className="space-y-5">
              {/* Ancho de rollo */}
              <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bizu-subtle">
                <div>
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    Ancho de rollo térmico
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    Compatible con impresoras térmicas USB/Bluetooth de 80mm y 58mm.
                  </p>
                </div>
                <div className="inline-flex items-center p-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                  {(['80mm', '58mm'] as TicketWidth[]).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => onTicketWidthChange(w)}
                      className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        ticketWidth === w
                          ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Rollo {w}
                    </button>
                  ))}
                </div>
              </div>

              {/* Calibración de impresora térmica (ancho útil y desplazamiento) */}
              <div className="p-4 rounded-xl bizu-subtle space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      Calibración de Impresora Térmica ({ticketWidth})
                    </p>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Alinea al borde izquierdo y ajusta el ancho imprimible real. Si corta números a la derecha, reduce el ancho 1–2 mm.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...config,
                        printableWidthMm80: 70,
                        printableWidthMm58: 48,
                        printOffsetXMm: 0,
                      })
                    }
                    className="text-xs font-semibold text-[var(--accent-primary)] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Restablecer ({ticketWidth === '80mm' ? '70 mm' : '48 mm'} / 0 mm)
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[var(--text-secondary)]">
                        Ancho real imprimible
                      </span>
                      <span className="font-mono-num font-bold text-[var(--text-primary)]">
                        {ticketWidth === '80mm'
                          ? `${config.printableWidthMm80 ?? 70} mm`
                          : `${config.printableWidthMm58 ?? 48} mm`}
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Ancho real imprimible en milímetros"
                      min={ticketWidth === '80mm' ? 60 : 42}
                      max={ticketWidth === '80mm' ? 76 : 54}
                      step={0.5}
                      value={
                        ticketWidth === '80mm'
                          ? (config.printableWidthMm80 ?? 70)
                          : (config.printableWidthMm58 ?? 48)
                      }
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        if (ticketWidth === '80mm') {
                          updateField('printableWidthMm80', val);
                        } else {
                          updateField('printableWidthMm58', val);
                        }
                      }}
                      className="w-full accent-[var(--accent-primary)] cursor-pointer"
                    />
                    <div className="flex justify-between text-[10px] text-[var(--text-muted)] font-mono-num">
                      <span>{ticketWidth === '80mm' ? '60 mm (más angosto)' : '42 mm'}</span>
                      <span>Recomendado: {ticketWidth === '80mm' ? '70 mm' : '48 mm'}</span>
                      <span>{ticketWidth === '80mm' ? '76 mm' : '54 mm'}</span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[var(--text-secondary)]">
                        Desplazamiento horizontal
                      </span>
                      <span className="font-mono-num font-bold text-[var(--text-primary)]">
                        {(config.printOffsetXMm ?? 0) > 0
                          ? `+${config.printOffsetXMm} mm`
                          : `${config.printOffsetXMm ?? 0} mm`}
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Desplazamiento horizontal en milímetros"
                      min={-6}
                      max={8}
                      step={0.5}
                      value={config.printOffsetXMm ?? 0}
                      onChange={(e) => updateField('printOffsetXMm', parseFloat(e.target.value))}
                      className="w-full accent-[var(--accent-primary)] cursor-pointer"
                    />
                    <div className="flex justify-between text-[10px] text-[var(--text-muted)] font-mono-num">
                      <span>-6 mm (izq.)</span>
                      <span>0 mm (borde izq.)</span>
                      <span>+8 mm (der.)</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Tamaño de letra */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Tamaño de letra del ticket
                </span>
                <div className="grid grid-cols-3 gap-2.5">
                  {FONT_SIZE_OPTIONS.map((opt) => {
                    const active = config.fontSize === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateField('fontSize', opt.id)}
                        className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:border-[var(--accent-secondary)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold text-[var(--text-primary)]">
                            {opt.label}
                          </span>
                          {active && <Check className="w-3.5 h-3.5 text-[var(--accent-primary)]" />}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{opt.hint}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Estilo de líneas divisoras */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Estilo de separadores
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {SEPARATOR_OPTIONS.map((opt) => {
                    const active = config.separatorStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateField('separatorStyle', opt.id)}
                        className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:border-[var(--accent-secondary)]'
                        }`}
                      >
                        <div className="text-xs font-bold text-[var(--text-primary)]">
                          {opt.label}
                        </div>
                        <div className="font-mono-num text-[11px] text-[var(--accent-secondary)] mt-1 truncate">
                          {opt.sample}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Alineación y Mayúsculas */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-stretch">
                <div className="p-3.5 rounded-xl bizu-subtle flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Alineación encabezado
                  </span>
                  <div className="inline-flex p-0.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                    <button
                      type="button"
                      onClick={() => updateField('headerAlign', 'center')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                        config.headerAlign === 'center'
                          ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      <AlignCenter className="w-3.5 h-3.5" />
                      Centro
                    </button>
                    <button
                      type="button"
                      onClick={() => updateField('headerAlign', 'left')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                        config.headerAlign === 'left'
                          ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      <AlignLeft className="w-3.5 h-3.5" />
                      Izq.
                    </button>
                  </div>
                </div>

                <ToggleRow
                  checked={config.uppercaseBusinessName}
                  onChange={(v) => updateField('uppercaseBusinessName', v)}
                  title="Nombre en MAYÚSCULAS"
                  description="Resalta el título principal del negocio."
                />
              </div>
            </div>
          )}
        </div>

        {/* Columna derecha: Vista previa térmica interactiva en vivo */}
        <div className="xl:col-span-5 xl:sticky xl:top-20 space-y-3">
          <div className="p-4 rounded-xl bizu-subtle space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center p-0.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setPreviewMode('cliente')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    previewMode === 'cliente'
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Ticket Cliente
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('corte')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    previewMode === 'corte'
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Ticket Corte
                </button>
              </div>

              <div className="inline-flex items-center p-0.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                {(['80mm', '58mm'] as TicketWidth[]).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => onTicketWidthChange(w)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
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

            {previewMode === 'cliente' &&
              config.showLogo &&
              config.logoDataUrl &&
              (config.logoPositionMode ?? 'header') === 'free' && (
                <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--accent-primary-soft)] border border-[var(--accent-primary-border)] text-[11px] text-[var(--accent-primary)] font-medium">
                  <span className="inline-flex items-center gap-1.5">
                    <Move className="w-3.5 h-3.5 shrink-0" />
                    Arrastra el logo directamente sobre el ticket para colocarlo donde quieras.
                  </span>
                  <span className="font-mono-num shrink-0">
                    X:{config.logoPosXPercent ?? 50}% · Y:{config.logoPosYPercent ?? 35}%
                  </span>
                </div>
              )}

            <div className="py-4 px-2 rounded-lg bg-black/25 overflow-x-auto max-h-[560px] overflow-y-auto">
              {previewMode === 'cliente' ? (
                <CustomerSaleTicket
                  receipt={sampleCustomerReceipt}
                  width={ticketWidth}
                  config={config}
                  interactiveLogoDrag={true}
                  onLogoPositionChange={(xPercent, yPercent) =>
                    onChange({
                      ...config,
                      logoPositionMode: 'free',
                      logoPosXPercent: xPercent,
                      logoPosYPercent: yPercent,
                    })
                  }
                />
              ) : (
                <ThermalTicket
                  cut={sampleCut}
                  summary={sampleSummary}
                  expenses={sampleExpenses}
                  movements={sampleMovements}
                  width={ticketWidth}
                  includeExpensesDetail={includeExpensesOnTicket}
                  config={config}
                />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-[var(--text-muted)]">
                Vista previa en vivo · Rollo {ticketWidth}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={copyingPreviewImage}
                  onClick={async () => {
                    setCopyingPreviewImage(true);
                    setCopyPreviewNotice(null);
                    try {
                      const rendered =
                        previewMode === 'cliente'
                          ? await renderCustomerSaleTicketPng({
                              receipt: sampleCustomerReceipt,
                              width: ticketWidth,
                              config,
                            })
                          : await renderClosingThermalTicketPng({
                              cut: sampleCut,
                              summary: sampleSummary,
                              expenses: sampleExpenses,
                              movements: sampleMovements,
                              width: ticketWidth,
                              includeExpensesDetail: includeExpensesOnTicket,
                              config,
                            });
                      const res = await copyThermalTicketImageToClipboard(
                        rendered.blob,
                        previewMode === 'cliente'
                          ? `Ticket_Cliente_${ticketWidth}.png`
                          : `Ticket_Corte_${ticketWidth}.png`,
                      );
                      setCopyPreviewNotice(
                        res.status === 'copied'
                          ? {
                              kind: 'ok',
                              text: 'Imagen copiada al portapapeles. Pégala con Ctrl+V para enviarla.',
                            }
                          : {
                              kind: 'warn',
                              text: 'Se descargó la imagen PNG del ticket (portapapeles bloqueado).',
                            },
                      );
                    } catch {
                      setCopyPreviewNotice({
                        kind: 'warn',
                        text: 'No se pudo generar la imagen del ticket.',
                      });
                    } finally {
                      setCopyingPreviewImage(false);
                    }
                  }}
                  className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  {copyPreviewNotice?.kind === 'ok' ? (
                    <Check className="w-3.5 h-3.5 text-[var(--status-ok)]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  )}
                  {copyingPreviewImage ? 'Copiando...' : 'Copiar imagen'}
                </button>
                <button
                  type="button"
                  onClick={() => onPrintSampleReceipt(sampleCustomerReceipt)}
                  className="bizu-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Imprimir prueba
                </button>
              </div>
            </div>
            {copyPreviewNotice && (
              <div
                className={`px-3 py-2 rounded-lg text-[11px] border ${
                  copyPreviewNotice.kind === 'ok'
                    ? 'bg-[var(--status-ok-bg)] border-[var(--status-ok-border)] text-[var(--status-ok)]'
                    : 'bg-[var(--status-warn-bg)] border-[var(--status-warn-border)] text-[var(--status-warn)]'
                }`}
              >
                {copyPreviewNotice.text}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
