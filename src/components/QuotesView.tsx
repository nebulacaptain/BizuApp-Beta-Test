import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Edit3,
  FilePlus2,
  FileText,
  History,
  Image as ImageIcon,
  Layers,
  MessageSquare,
  Palette,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Search,
  ShoppingCart,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import {
  LIMITS,
  QUOTE_STATUS_LABELS,
  parseQuoteItems,
  type ActivePaymentMethod,
  type Branch,
  type CustomerRecord,
  type Product,
  type QuoteItemSnapshot,
  type QuoteRecord,
  type QuoteStatus,
  type TicketWidth,
} from '../types/bizu';
import {
  DEFAULT_QUOTE_IMAGE_CUSTOMIZATION,
  QUOTE_IMAGE_THEMES,
  getSectorConfig,
  type AppPreferences,
  type QuoteImageCustomization,
} from '../utils/appPreferences';
import { formatCurrency, formatDateShortEs, getTodayIsoDate, roundMoney } from '../utils/calculations';
import {
  buildQuoteWhatsAppText,
  copyQuoteImageToClipboard,
  downloadQuoteImage,
  renderQuoteToCanvas,
  resizeLogoFileToDataUrl,
  type QuotePreviewPayload,
  type RenderedQuoteImage,
} from '../utils/quoteCanvas';
import { buildWhatsAppUrl } from '../utils/whatsappShare';
import type { QuoteWriteParams } from '../services/bizuService';
import { QuoteThermalTicket } from './QuoteThermalTicket';

interface QuotesViewProps {
  activeBranch: Branch;
  quotes: QuoteRecord[];
  products: Product[];
  customers: CustomerRecord[];
  preferences: AppPreferences;
  ticketWidth: TicketWidth;
  onTicketWidthChange: (width: TicketWidth) => void;
  onPreferencesChange: (next: AppPreferences) => void;
  onCreateQuote: (params: QuoteWriteParams) => Promise<string>;
  onUpdateQuote: (
    quote: QuoteRecord,
    updates: Partial<Omit<QuoteWriteParams, 'branchId'>>,
  ) => Promise<void>;
  onDeleteQuote: (quoteId: string) => Promise<void>;
  onPrintQuoteTicket: (quote: QuotePreviewPayload) => void;
  onConvertQuoteToPos?: (params: {
    quoteRecord?: QuoteRecord | null;
    payload: QuoteWriteParams;
    depositAmount: number;
    depositMethod: ActivePaymentMethod;
  }) => Promise<void>;
  hasOpenCut?: boolean;
}

type QuotesSubTab = 'editor' | 'customize' | 'history';
type PreviewMode = 'image' | 'ticket';

const ACCENT_SWATCHES = [
  '#DC2626',
  '#FF2E4C',
  '#059669',
  '#2563EB',
  '#7C3AED',
  '#D97706',
  '#0891B2',
  '#111827',
];

function addDaysIso(baseIso: string, days: number): string {
  const parts = baseIso.split('-').map(Number);
  const d =
    parts.length === 3 && !parts.some(Number.isNaN)
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getNextQuoteFolio(quotes: QuoteRecord[]): string {
  let maxNum = 0;
  for (const q of quotes) {
    const match = q.folio.match(/(\d+)$/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `COT-${String(maxNum + 1).padStart(3, '0')}`;
}

function getStatusBadgeClass(status: QuoteStatus): string {
  switch (status) {
    case 'aceptada':
      return 'bg-[var(--status-ok-bg)] text-[var(--status-ok)] border-[var(--status-ok-border)]';
    case 'enviada':
      return 'bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)] border-[var(--accent-secondary-border)]';
    case 'vencida':
      return 'bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]';
    case 'borrador':
    default:
      return 'bg-[var(--status-warn-bg)] text-[var(--status-warn)] border-[var(--status-warn-border)]';
  }
}

export function QuotesView({
  activeBranch,
  quotes,
  products,
  customers,
  preferences,
  ticketWidth,
  onTicketWidthChange,
  onPreferencesChange,
  onCreateQuote,
  onUpdateQuote,
  onDeleteQuote,
  onPrintQuoteTicket,
  onConvertQuoteToPos,
  hasOpenCut = false,
}: QuotesViewProps) {
  const sector = getSectorConfig(preferences.businessSector);
  const quoteConfig = preferences.quoteImageConfig ?? DEFAULT_QUOTE_IMAGE_CUSTOMIZATION;

  const [subTab, setSubTab] = useState<QuotesSubTab>('editor');
  const [previewMode, setPreviewMode] = useState<PreviewMode>('image');

  // Active quote editor state
  const [editingQuoteId, setEditingQuoteId] = useState<string | null>(null);
  const [folio, setFolio] = useState<string>(() => getNextQuoteFolio(quotes));
  const [date, setDate] = useState<string>(() => getTodayIsoDate());
  const [validUntil, setValidUntil] = useState<string>(() => addDaysIso(getTodayIsoDate(), 15));
  const [status, setStatus] = useState<QuoteStatus>('borrador');
  const [customerId, setCustomerId] = useState<string>('');
  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [customerEmail, setCustomerEmail] = useState<string>('');
  const [customerReference, setCustomerReference] = useState<string>('');
  const [items, setItems] = useState<QuoteItemSnapshot[]>([]);
  const [discountType, setDiscountType] = useState<'none' | 'percent' | 'amount'>('none');
  const [discountValue, setDiscountValue] = useState<string>('');
  const [taxEnabled, setTaxEnabled] = useState<boolean>(preferences.taxEnabled);
  const [taxRate, setTaxRate] = useState<string>(String(preferences.taxRatePercent || 16));
  const [taxIncluded, setTaxIncluded] = useState<boolean>(preferences.taxIncludedInPrice);
  const [depositAmount, setDepositAmount] = useState<string>('');
  const [depositMethod, setDepositMethod] = useState<ActivePaymentMethod>('efectivo');
  const [notes, setNotes] = useState<string>('');

  // Catalog picker + custom item form
  const [catalogSearch, setCatalogSearch] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualDesc, setManualDesc] = useState('');
  const [manualQty, setManualQty] = useState('1');
  const [manualPrice, setManualPrice] = useState('');

  // History filters
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<QuoteStatus | 'all'>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Action feedback & live rendered image
  const [saving, setSaving] = useState(false);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err' | 'info'; text: string } | null>(
    null,
  );
  const [renderedImage, setRenderedImage] = useState<RenderedQuoteImage | null>(null);
  const [renderingImg, setRenderingImg] = useState(false);

  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const showFeedback = (type: 'ok' | 'err' | 'info', text: string) => {
    setFeedback({ type, text });
  };

  useEffect(() => {
    if (!feedback) return;
    const t = window.setTimeout(() => setFeedback(null), 5000);
    return () => window.clearTimeout(t);
  }, [feedback]);

  // Keep next folio updated when creating a fresh quote and quotes load
  useEffect(() => {
    if (!editingQuoteId && items.length === 0 && !customerName.trim()) {
      setFolio(getNextQuoteFolio(quotes));
    }
  }, [quotes.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Active products for this branch
  const availableProducts = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return products
      .filter((p) => p.active && (p.branchId === 'all' || p.branchId === activeBranch.id))
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.barcode && p.barcode.toLowerCase().includes(q)),
      )
      .slice(0, 18);
  }, [products, activeBranch.id, catalogSearch]);

  // Totals math
  const totals = useMemo(() => {
    const subtotal = roundMoney(items.reduce((acc, it) => acc + it.lineTotal, 0));
    const parsedDisc = Math.max(0, Number(discountValue) || 0);
    let discountAmount = 0;
    if (discountType === 'percent') {
      const pct = Math.min(100, parsedDisc);
      discountAmount = roundMoney((subtotal * pct) / 100);
    } else if (discountType === 'amount') {
      discountAmount = roundMoney(Math.min(subtotal, parsedDisc));
    }
    const netBase = Math.max(0, roundMoney(subtotal - discountAmount));
    const rate = Math.min(50, Math.max(0, Number(taxRate) || 0));
    let taxAmount = 0;
    let total = netBase;
    if (taxEnabled && rate > 0) {
      if (taxIncluded) {
        taxAmount = roundMoney(netBase - netBase / (1 + rate / 100));
        total = netBase;
      } else {
        taxAmount = roundMoney((netBase * rate) / 100);
        total = roundMoney(netBase + taxAmount);
      }
    }
    return { subtotal, discountValueNum: parsedDisc, discountAmount, taxRateNum: rate, taxAmount, total };
  }, [items, discountType, discountValue, taxEnabled, taxRate, taxIncluded]);

  const previewPayload: QuotePreviewPayload = useMemo(
    () => ({
      folio: folio.trim() || 'COT-001',
      date,
      validUntil,
      status,
      customerName: customerName.trim() || 'Cliente General',
      customerPhone: customerPhone.trim(),
      customerEmail: customerEmail.trim(),
      customerReference: customerReference.trim(),
      items,
      subtotal: totals.subtotal,
      discountType,
      discountValue: totals.discountValueNum,
      discountAmount: totals.discountAmount,
      taxEnabled,
      taxRate: totals.taxRateNum,
      taxIncluded,
      taxAmount: totals.taxAmount,
      total: totals.total,
      notes: notes.trim(),
      branchName: activeBranch.name,
      branchAddress: activeBranch.address,
    }),
    [
      folio,
      date,
      validUntil,
      status,
      customerName,
      customerPhone,
      customerEmail,
      customerReference,
      items,
      totals,
      discountType,
      taxEnabled,
      taxIncluded,
      notes,
      activeBranch.name,
      activeBranch.address,
    ],
  );

  // Sample payload used ONLY in "Personalizar Imagen" if user has no items yet
  const customizerPreviewPayload: QuotePreviewPayload = useMemo(() => {
    if (items.length > 0 || customerName.trim()) {
      return previewPayload;
    }
    return {
      ...previewPayload,
      folio: 'COT-001',
      customerName: 'María González · Empresa Ejemplo',
      customerPhone: '55 1234 5678',
      customerReference: 'Proyecto / Servicio de muestra',
      items: [
        {
          id: 'sample_1',
          name: 'Servicio o Producto Principal',
          description: 'Incluye atención personalizada y garantía directa.',
          qty: 2,
          unitPrice: 450,
          lineTotal: 900,
        },
        {
          id: 'sample_2',
          name: 'Paquete Complementario Premium',
          description: 'Entrega rápida y soporte prioritario.',
          qty: 1,
          unitPrice: 350,
          lineTotal: 350,
        },
      ],
      subtotal: 1250,
      discountType: 'none',
      discountValue: 0,
      discountAmount: 0,
      taxEnabled: false,
      taxRate: 16,
      taxIncluded: true,
      taxAmount: 0,
      total: 1250,
    };
  }, [items.length, customerName, previewPayload]);

  const activeCanvasPayload = subTab === 'customize' ? customizerPreviewPayload : previewPayload;

  // Debounced high-res PNG render for live preview
  useEffect(() => {
    if (subTab === 'history') return;
    let cancelled = false;
    setRenderingImg(true);
    const timer = window.setTimeout(() => {
      renderQuoteToCanvas(activeCanvasPayload, quoteConfig, {
        name: preferences.businessName,
        logoDataUrl: preferences.businessLogoDataUrl,
        address: activeBranch.address,
      })
        .then((res) => {
          if (!cancelled) {
            setRenderedImage(res);
          }
        })
        .catch(() => {
          if (!cancelled) setRenderedImage(null);
        })
        .finally(() => {
          if (!cancelled) setRenderingImg(false);
        });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    subTab,
    activeCanvasPayload,
    quoteConfig,
    preferences.businessName,
    preferences.businessLogoDataUrl,
    activeBranch.address,
  ]);

  const updateQuoteConfig = (patch: Partial<QuoteImageCustomization>) => {
    onPreferencesChange({
      ...preferences,
      quoteImageConfig: {
        ...quoteConfig,
        ...patch,
      },
    });
  };

  const resetEditorToNew = () => {
    setEditingQuoteId(null);
    const today = getTodayIsoDate();
    setFolio(getNextQuoteFolio(quotes));
    setDate(today);
    setValidUntil(addDaysIso(today, 15));
    setStatus('borrador');
    setCustomerId('');
    setCustomerName('');
    setCustomerPhone('');
    setCustomerEmail('');
    setCustomerReference('');
    setItems([]);
    setDiscountType('none');
    setDiscountValue('');
    setTaxEnabled(preferences.taxEnabled);
    setTaxRate(String(preferences.taxRatePercent || 16));
    setTaxIncluded(preferences.taxIncludedInPrice);
    setDepositAmount('');
    setDepositMethod('efectivo');
    setNotes('');
    setManualName('');
    setManualDesc('');
    setManualQty('1');
    setManualPrice('');
    setSubTab('editor');
  };

  const loadQuoteIntoEditor = (quote: QuoteRecord, asDuplicate = false) => {
    setEditingQuoteId(asDuplicate ? null : quote.id);
    setFolio(asDuplicate ? getNextQuoteFolio(quotes) : quote.folio);
    setDate(asDuplicate ? getTodayIsoDate() : quote.date);
    setValidUntil(
      asDuplicate ? addDaysIso(getTodayIsoDate(), 15) : quote.validUntil || addDaysIso(quote.date, 15),
    );
    setStatus(asDuplicate ? 'borrador' : quote.status);
    setCustomerId(quote.customerId || '');
    setCustomerName(quote.customerName || '');
    setCustomerPhone(quote.customerPhone || '');
    setCustomerEmail(quote.customerEmail || '');
    setCustomerReference(quote.customerReference || '');
    setItems(parseQuoteItems(quote.itemsJson));
    setDiscountType(quote.discountType || 'none');
    setDiscountValue(quote.discountValue ? String(quote.discountValue) : '');
    setTaxEnabled(Boolean(quote.taxEnabled));
    setTaxRate(String(quote.taxRate ?? 16));
    setTaxIncluded(Boolean(quote.taxIncluded));
    setDepositAmount(!asDuplicate && quote.depositAmount ? String(quote.depositAmount) : '');
    setNotes(quote.notes || '');
    setSubTab('editor');
    showFeedback(
      'info',
      asDuplicate
        ? `Cotización duplicada con folio ${getNextQuoteFolio(quotes)}.`
        : `Editando cotización ${quote.folio}.`,
    );
  };

  const handleSelectCustomer = (selectedId: string) => {
    setCustomerId(selectedId);
    if (!selectedId) return;
    const found = customers.find((c) => c.id === selectedId);
    if (found) {
      setCustomerName(found.name);
      setCustomerPhone(found.phone || '');
      setCustomerReference(found.reference || '');
    }
  };

  const handleAddProductFromCatalog = (product: Product) => {
    setItems((prev) => {
      const existingIdx = prev.findIndex((it) => it.productId === product.id && !it.description);
      if (existingIdx >= 0) {
        const next = [...prev];
        const cur = next[existingIdx];
        const nextQty = roundMoney(cur.qty + 1);
        next[existingIdx] = {
          ...cur,
          qty: nextQty,
          lineTotal: roundMoney(nextQty * cur.unitPrice),
        };
        return next;
      }
      return [
        ...prev,
        {
          id: `qi_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          productId: product.id,
          name: product.name,
          qty: 1,
          unitPrice: product.price,
          lineTotal: roundMoney(product.price),
        },
      ];
    });
  };

  const handleAddManualItem = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = manualName.trim();
    const qtyNum = Math.max(0.01, Number(manualQty) || 1);
    const priceNum = Math.max(0, Number(manualPrice) || 0);
    if (!cleanName) {
      showFeedback('err', 'Escribe el nombre del producto o servicio a cotizar.');
      return;
    }
    const newItem: QuoteItemSnapshot = {
      id: `qi_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName.slice(0, 90),
      ...(manualDesc.trim() ? { description: manualDesc.trim().slice(0, 160) } : {}),
      qty: roundMoney(qtyNum),
      unitPrice: roundMoney(priceNum),
      lineTotal: roundMoney(qtyNum * priceNum),
    };
    setItems((prev) => [...prev, newItem]);
    setManualName('');
    setManualDesc('');
    setManualQty('1');
    setManualPrice('');
  };

  const handleUpdateItem = (
    id: string,
    patch: Partial<Pick<QuoteItemSnapshot, 'name' | 'description' | 'qty' | 'unitPrice'>>,
  ) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        const nextQty = patch.qty !== undefined ? Math.max(0.01, patch.qty) : it.qty;
        const nextPrice = patch.unitPrice !== undefined ? Math.max(0, patch.unitPrice) : it.unitPrice;
        return {
          ...it,
          ...patch,
          qty: roundMoney(nextQty),
          unitPrice: roundMoney(nextPrice),
          lineTotal: roundMoney(nextQty * nextPrice),
        };
      }),
    );
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  const handleSaveQuote = async () => {
    if (!customerName.trim()) {
      showFeedback('err', 'Ingresa el nombre del cliente antes de guardar la cotización.');
      return;
    }
    if (items.length === 0) {
      showFeedback('err', 'Agrega al menos un producto o servicio a la cotización.');
      return;
    }
    setSaving(true);
    try {
      const payload: QuoteWriteParams = {
        branchId: activeBranch.id,
        folio: folio.trim() || getNextQuoteFolio(quotes),
        date,
        validUntil,
        status,
        customerId,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim(),
        customerReference: customerReference.trim(),
        items,
        subtotal: totals.subtotal,
        discountType,
        discountValue: totals.discountValueNum,
        discountAmount: totals.discountAmount,
        taxEnabled,
        taxRate: totals.taxRateNum,
        taxIncluded,
        taxAmount: totals.taxAmount,
        total: totals.total,
        depositAmount: Math.max(0, roundMoney(Number(depositAmount) || 0)),
        notes: notes.trim(),
      };

      const existing = editingQuoteId ? quotes.find((q) => q.id === editingQuoteId) : null;
      if (existing) {
        await onUpdateQuote(existing, payload);
        showFeedback('ok', `Cotización ${payload.folio} actualizada en la nube.`);
      } else {
        const newId = await onCreateQuote(payload);
        setEditingQuoteId(newId);
        showFeedback('ok', `Cotización ${payload.folio} guardada correctamente.`);
      }
    } catch (err) {
      showFeedback(
        'err',
        err instanceof Error ? err.message : 'No se pudo guardar la cotización.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConvertEditorToPos = async () => {
    if (!onConvertQuoteToPos) return;
    if (!hasOpenCut) {
      showFeedback('err', 'Abre primero la jornada / corte del día para pasar la cotización al POS.');
      return;
    }
    if (!customerName.trim()) {
      showFeedback('err', 'Ingresa el nombre del cliente antes de pasar al POS.');
      return;
    }
    if (items.length === 0) {
      showFeedback('err', 'Agrega al menos un producto o servicio para convertir a venta POS.');
      return;
    }
    setActionBusy('convert-pos');
    try {
      const cleanDeposit = Math.min(totals.total, Math.max(0, roundMoney(Number(depositAmount) || 0)));
      const existing = editingQuoteId ? quotes.find((q) => q.id === editingQuoteId) : null;
      const payload: QuoteWriteParams = {
        branchId: activeBranch.id,
        folio: folio.trim() || getNextQuoteFolio(quotes),
        date,
        validUntil,
        status: 'aceptada',
        customerId,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim(),
        customerReference: customerReference.trim(),
        items,
        subtotal: totals.subtotal,
        discountType,
        discountValue: totals.discountValueNum,
        discountAmount: totals.discountAmount,
        taxEnabled,
        taxRate: totals.taxRateNum,
        taxIncluded,
        taxAmount: totals.taxAmount,
        total: totals.total,
        depositAmount: cleanDeposit,
        notes: notes.trim(),
      };
      await onConvertQuoteToPos({
        quoteRecord: existing,
        payload,
        depositAmount: cleanDeposit,
        depositMethod,
      });
    } catch (err) {
      showFeedback(
        'err',
        err instanceof Error ? err.message : 'No se pudo convertir la cotización al POS.',
      );
    } finally {
      setActionBusy(null);
    }
  };

  const handleConvertRecordToPos = async (q: QuoteRecord) => {
    if (!onConvertQuoteToPos) return;
    if (!hasOpenCut) {
      showFeedback('err', 'Abre primero la jornada / corte del día para pasar la cotización al POS.');
      return;
    }
    setActionBusy(`convert-${q.id}`);
    try {
      const parsed = parseQuoteItems(q.itemsJson);
      const dep = Math.min(q.total, Math.max(0, roundMoney(q.depositAmount ?? 0)));
      await onConvertQuoteToPos({
        quoteRecord: q,
        payload: {
          branchId: q.branchId,
          folio: q.folio,
          date: q.date,
          validUntil: q.validUntil,
          status: 'aceptada',
          customerId: q.customerId,
          customerName: q.customerName,
          customerPhone: q.customerPhone,
          customerEmail: q.customerEmail,
          customerReference: q.customerReference,
          items: parsed,
          subtotal: q.subtotal,
          discountType: q.discountType,
          discountValue: q.discountValue,
          discountAmount: q.discountAmount,
          taxEnabled: q.taxEnabled,
          taxRate: q.taxRate,
          taxIncluded: q.taxIncluded,
          taxAmount: q.taxAmount,
          total: q.total,
          depositAmount: dep,
          notes: q.notes,
        },
        depositAmount: dep,
        depositMethod: 'efectivo',
      });
    } catch (err) {
      showFeedback(
        'err',
        err instanceof Error ? err.message : 'No se pudo pasar la cotización al POS.',
      );
    } finally {
      setActionBusy(null);
    }
  };

  const buildPayloadFromRecord = (q: QuoteRecord): QuotePreviewPayload => ({
    folio: q.folio,
    date: q.date,
    validUntil: q.validUntil,
    status: q.status,
    customerName: q.customerName,
    customerPhone: q.customerPhone,
    customerEmail: q.customerEmail,
    customerReference: q.customerReference,
    items: parseQuoteItems(q.itemsJson),
    subtotal: q.subtotal,
    discountType: q.discountType,
    discountValue: q.discountValue,
    discountAmount: q.discountAmount,
    taxEnabled: q.taxEnabled,
    taxRate: q.taxRate,
    taxIncluded: q.taxIncluded,
    taxAmount: q.taxAmount,
    total: q.total,
    notes: q.notes,
    branchName: activeBranch.name,
    branchAddress: activeBranch.address,
  });

  const handleCopyWhatsAppImage = async (targetPayload: QuotePreviewPayload = activeCanvasPayload) => {
    setActionBusy('copy-img');
    try {
      const img =
        targetPayload === activeCanvasPayload && renderedImage
          ? renderedImage
          : await renderQuoteToCanvas(targetPayload, quoteConfig, {
              name: preferences.businessName,
              logoDataUrl: preferences.businessLogoDataUrl,
              address: activeBranch.address,
            });
      const copied = await copyQuoteImageToClipboard(img.blob);
      if (copied) {
        showFeedback(
          'ok',
          '¡Imagen copiada al portapapeles! Ve a WhatsApp y presiona Pegar (Ctrl+V).',
        );
      } else {
        downloadQuoteImage(img.blob, targetPayload.folio);
        showFeedback(
          'info',
          'Tu navegador bloqueó el copiado directo de imágenes; la descargamos como PNG lista para enviar por WhatsApp.',
        );
      }
    } catch (err) {
      showFeedback(
        'err',
        err instanceof Error ? err.message : 'No fue posible generar la imagen de cotización.',
      );
    } finally {
      setActionBusy(null);
    }
  };

  const handleDownloadPng = async (targetPayload: QuotePreviewPayload = activeCanvasPayload) => {
    setActionBusy('download-img');
    try {
      const img =
        targetPayload === activeCanvasPayload && renderedImage
          ? renderedImage
          : await renderQuoteToCanvas(targetPayload, quoteConfig, {
              name: preferences.businessName,
              logoDataUrl: preferences.businessLogoDataUrl,
              address: activeBranch.address,
            });
      downloadQuoteImage(img.blob, targetPayload.folio);
      showFeedback('ok', `Imagen Cotizacion_${targetPayload.folio}.png descargada.`);
    } catch {
      showFeedback('err', 'No se pudo descargar la imagen PNG.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleCopyWhatsAppText = async (targetPayload: QuotePreviewPayload = activeCanvasPayload) => {
    setActionBusy('copy-text');
    try {
      const bizName = quoteConfig.businessName.trim() || preferences.businessName || 'BizuApp';
      const txt = buildQuoteWhatsAppText(targetPayload, bizName, quoteConfig.footerMessage);
      await navigator.clipboard.writeText(txt);
      showFeedback('ok', 'Resumen en texto copiado para pegar en WhatsApp.');
    } catch {
      showFeedback('err', 'No se pudo copiar el texto al portapapeles.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleUploadQuoteLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeLogoFileToDataUrl(file, 340);
      updateQuoteConfig({ logoDataUrl: dataUrl, showLogo: true });
      showFeedback('ok', 'Logotipo cargado para tus imágenes de cotización.');
    } catch (err) {
      showFeedback('err', err instanceof Error ? err.message : 'Error al subir el logotipo.');
    } finally {
      if (logoInputRef.current) logoInputRef.current.value = '';
    }
  };

  const handleQuickStatusChange = async (quote: QuoteRecord, nextStatus: QuoteStatus) => {
    try {
      await onUpdateQuote(quote, { status: nextStatus });
      if (editingQuoteId === quote.id) {
        setStatus(nextStatus);
      }
      showFeedback('ok', `Cotización ${quote.folio} marcada como ${QUOTE_STATUS_LABELS[nextStatus]}.`);
    } catch {
      showFeedback('err', 'No se pudo actualizar el estado de la cotización.');
    }
  };

  const handleDeleteConfirmed = async (quoteId: string) => {
    try {
      await onDeleteQuote(quoteId);
      if (editingQuoteId === quoteId) {
        resetEditorToNew();
      }
      setConfirmDeleteId(null);
      showFeedback('ok', 'Cotización eliminada.');
    } catch {
      showFeedback('err', 'No se pudo eliminar la cotización.');
    }
  };

  const filteredQuotes = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return quotes.filter((item) => {
      if (historyStatusFilter !== 'all' && item.status !== historyStatusFilter) return false;
      if (!q) return true;
      return (
        item.folio.toLowerCase().includes(q) ||
        item.customerName.toLowerCase().includes(q) ||
        item.customerPhone.toLowerCase().includes(q) ||
        item.customerReference.toLowerCase().includes(q) ||
        item.itemsJson.toLowerCase().includes(q)
      );
    });
  }, [quotes, historySearch, historyStatusFilter]);

  const historyStats = useMemo(() => {
    const totalCount = quotes.length;
    const acceptedCount = quotes.filter((q) => q.status === 'aceptada').length;
    const activeAmount = quotes
      .filter((q) => q.status === 'borrador' || q.status === 'enviada')
      .reduce((acc, q) => acc + q.total, 0);
    const acceptedAmount = quotes
      .filter((q) => q.status === 'aceptada')
      .reduce((acc, q) => acc + q.total, 0);
    return { totalCount, acceptedCount, activeAmount, acceptedAmount };
  }, [quotes]);

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0">
      {/* Header + Sub-tabs */}
      <div className="bizu-card p-3.5 sm:p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-lg sm:text-xl font-bold text-[var(--text-primary)] flex items-center gap-2">
              <FileText className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
              <span>Cotizaciones para Clientes</span>
            </h1>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Crea presupuestos, imprime tickets térmicos y copia una imagen diseñada lista para enviar por WhatsApp.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={resetEditorToNew}
              className="bizu-hud-bevel inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-strong)] hover:border-[var(--accent-secondary)] transition-colors cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>Nueva Cotización</span>
            </button>
          </div>
        </div>

        {/* Sub-tab bar */}
        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => setSubTab('editor')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold transition-colors cursor-pointer rounded-md border ${
              subTab === 'editor'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-transparent'
                : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
            }`}
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>{editingQuoteId ? `Editando ${folio}` : 'Nueva Cotización'}</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('customize')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold transition-colors cursor-pointer rounded-md border ${
              subTab === 'customize'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-transparent'
                : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
            <span>Personalizar Imagen</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold transition-colors cursor-pointer rounded-md border ${
              subTab === 'history'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-transparent'
                : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Historial ({quotes.length})</span>
          </button>
        </div>

        {/* Inline feedback banner */}
        {feedback && (
          <div
            className={`px-3 py-2 rounded-md border text-xs font-semibold flex items-center justify-between gap-2 ${
              feedback.type === 'ok'
                ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok)] border-[var(--status-ok-border)]'
                : feedback.type === 'err'
                  ? 'bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]'
                  : 'bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)] border-[var(--accent-secondary-border)]'
            }`}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="opacity-75 hover:opacity-100 cursor-pointer"
              aria-label="Cerrar aviso"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* ================= TAB 1: EDITOR + LIVE EXPORT HUB ================= */}
      {subTab === 'editor' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* LEFT COLUMN (7 cols): Form + Items */}
          <div className="xl:col-span-7 space-y-4 min-w-0">
            {/* 1. Datos del Cliente & Folio */}
            <div className="bizu-card p-3.5 sm:p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--accent-secondary)] flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4" />
                  <span>1. Datos del Cliente y Vigencia</span>
                </h2>
                {customers.length > 0 && (
                  <select
                    value={customerId}
                    onChange={(e) => handleSelectCustomer(e.target.value)}
                    aria-label="Seleccionar cliente guardado"
                    className="text-xs px-2.5 py-1.5 rounded-md bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-strong)] max-w-[240px]"
                  >
                    <option value="">-- Cargar cliente frecuente --</option>
                    {customers
                      .filter((c) => c.active)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} {c.phone ? `(${c.phone})` : ''}
                        </option>
                      ))}
                  </select>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                    Nombre del Cliente *
                  </label>
                  <input
                    type="text"
                    value={customerName}
                    maxLength={LIMITS.NAME_MAX}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Ej. Carlos Ramírez o Empresa S.A."
                    className="w-full px-3 py-2 text-sm rounded-md bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)] focus:border-[var(--accent-secondary)] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                    Teléfono / WhatsApp
                  </label>
                  <input
                    type="text"
                    value={customerPhone}
                    maxLength={LIMITS.PHONE_MAX}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="Ej. 55 1234 5678"
                    className="w-full px-3 py-2 text-sm rounded-md bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)] focus:border-[var(--accent-secondary)] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                    {sector.customerRefLabel}
                  </label>
                  <input
                    type="text"
                    value={customerReference}
                    maxLength={LIMITS.CUSTOMER_REF_MAX}
                    onChange={(e) => setCustomerReference(e.target.value)}
                    placeholder={sector.customerRefPlaceholder}
                    className="w-full px-3 py-2 text-sm rounded-md bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)] focus:border-[var(--accent-secondary)] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                    Correo electrónico (opcional)
                  </label>
                  <input
                    type="email"
                    value={customerEmail}
                    maxLength={LIMITS.QUOTE_EMAIL_MAX}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="cliente@correo.com"
                    className="w-full px-3 py-2 text-sm rounded-md bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)] focus:border-[var(--accent-secondary)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                    Folio
                  </label>
                  <input
                    type="text"
                    value={folio}
                    maxLength={32}
                    onChange={(e) => setFolio(e.target.value.toUpperCase())}
                    className="w-full px-2.5 py-1.5 text-xs font-mono-num font-bold rounded-md bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                    Fecha
                  </label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded-md bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                    Vigente hasta
                  </label>
                  <input
                    type="date"
                    value={validUntil}
                    onChange={(e) => setValidUntil(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded-md bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                    Estado
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as QuoteStatus)}
                    className="w-full px-2.5 py-1.5 text-xs font-semibold rounded-md bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                  >
                    <option value="borrador">Borrador</option>
                    <option value="enviada">Enviada</option>
                    <option value="aceptada">Aceptada</option>
                    <option value="vencida">Vencida</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-[var(--text-muted)]">Vigencia rápida:</span>
                {[7, 15, 30].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setValidUntil(addDaysIso(date, d))}
                    className="px-2 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-subtle)] hover:border-[var(--accent-secondary)] cursor-pointer"
                  >
                    +{d} días
                  </button>
                ))}
              </div>
            </div>

            {/* 2. Productos y Servicios a Cotizar */}
            <div className="bizu-card p-3.5 sm:p-4 space-y-3.5">
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--accent-secondary)] flex items-center gap-1.5">
                <Layers className="w-4 h-4" />
                <span>2. Productos y Servicios a Cotizar</span>
              </h2>

              {/* Quick Catalog Picker */}
              {products.length > 0 && (
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={catalogSearch}
                      onChange={(e) => setCatalogSearch(e.target.value)}
                      placeholder="Buscar en tu catálogo de productos para agregar en 1 clic..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)] focus:border-[var(--accent-secondary)] focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-[112px] overflow-y-auto pr-1">
                    {availableProducts.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleAddProductFromCatalog(p)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                      >
                        <Plus className="w-3 h-3 text-[var(--accent-primary)] shrink-0" />
                        <span className="truncate max-w-[160px] font-medium">{p.name}</span>
                        <span className="font-mono-num text-[11px] text-[var(--accent-secondary)] font-bold">
                          {formatCurrency(p.price)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Manual custom product/service form */}
              <form
                onSubmit={handleAddManualItem}
                className="p-3 rounded-lg bg-[var(--bg-subtle)]/70 border border-[var(--border-subtle)] space-y-2.5"
              >
                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Agregar producto o servicio personalizado
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <input
                    type="text"
                    value={manualName}
                    maxLength={90}
                    onChange={(e) => setManualName(e.target.value)}
                    placeholder="Nombre del producto o servicio *"
                    className="sm:col-span-6 px-2.5 py-1.5 text-xs rounded-md bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                  />
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    value={manualQty}
                    onChange={(e) => setManualQty(e.target.value)}
                    placeholder="Cant."
                    className="sm:col-span-2 px-2.5 py-1.5 text-xs font-mono-num rounded-md bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={manualPrice}
                    onChange={(e) => setManualPrice(e.target.value)}
                    placeholder="Precio unit. $"
                    className="sm:col-span-2 px-2.5 py-1.5 text-xs font-mono-num rounded-md bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                  />
                  <button
                    type="submit"
                    className="sm:col-span-2 bizu-btn-primary inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-md cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Agregar</span>
                  </button>
                </div>
                <input
                  type="text"
                  value={manualDesc}
                  maxLength={160}
                  onChange={(e) => setManualDesc(e.target.value)}
                  placeholder="Descripción o especificaciones opcionales (ej. incluye instalación, entrega en 3 días...)"
                  className="w-full px-2.5 py-1.5 text-xs rounded-md bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                />
              </form>

              {/* Added Items List */}
              {items.length === 0 ? (
                <div className="text-center py-6 px-3 rounded-lg border border-dashed border-[var(--border-strong)] text-xs text-[var(--text-muted)]">
                  Aún no hay conceptos en esta cotización. Selecciona productos de tu catálogo o agrega uno personalizado arriba.
                </div>
              ) : (
                <div className="space-y-2">
                  {items.map((item) => (
                    <div
                      key={item.id}
                      className="p-2.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center gap-2.5"
                    >
                      <div className="flex-1 min-w-0 space-y-1">
                        <input
                          type="text"
                          value={item.name}
                          maxLength={90}
                          onChange={(e) => handleUpdateItem(item.id, { name: e.target.value })}
                          className="w-full bg-transparent text-xs sm:text-sm font-semibold text-[var(--text-primary)] focus:outline-none focus:underline"
                        />
                        <input
                          type="text"
                          value={item.description || ''}
                          maxLength={160}
                          onChange={(e) =>
                            handleUpdateItem(item.id, { description: e.target.value })
                          }
                          placeholder="+ Agregar descripción opcional..."
                          className="w-full bg-transparent text-[11px] text-[var(--text-muted)] focus:outline-none focus:text-[var(--text-secondary)]"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <div className="flex items-center gap-1">
                          <span className="text-[10px] text-[var(--text-muted)]">Cant</span>
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            value={item.qty}
                            onChange={(e) =>
                              handleUpdateItem(item.id, { qty: Number(e.target.value) || 0.01 })
                            }
                            className="w-16 px-2 py-1 text-xs font-mono-num text-center rounded bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                          />
                        </div>

                        <div className="flex items-center gap-1">
                          <span className="text-[10px] text-[var(--text-muted)]">$</span>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={item.unitPrice}
                            onChange={(e) =>
                              handleUpdateItem(item.id, {
                                unitPrice: Number(e.target.value) || 0,
                              })
                            }
                            className="w-24 px-2 py-1 text-xs font-mono-num text-right rounded bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                          />
                        </div>

                        <div className="w-24 text-right font-mono-num text-xs sm:text-sm font-bold text-[var(--accent-secondary)]">
                          {formatCurrency(item.lineTotal)}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] transition-colors cursor-pointer"
                          title="Quitar concepto"
                          aria-label="Quitar concepto"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Discount, IVA, Notes & Save */}
              <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Discount */}
                  <div className="p-2.5 rounded-md bg-[var(--bg-subtle)]/60 border border-[var(--border-subtle)] space-y-2">
                    <label className="block text-[11px] font-bold text-[var(--text-muted)]">
                      Descuento
                    </label>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={discountType}
                        onChange={(e) =>
                          setDiscountType(e.target.value as 'none' | 'percent' | 'amount')
                        }
                        className="px-2 py-1.5 text-xs rounded bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                      >
                        <option value="none">Sin descuento</option>
                        <option value="percent">Porcentaje (%)</option>
                        <option value="amount">Monto fijo ($)</option>
                      </select>
                      {discountType !== 'none' && (
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={discountValue}
                          onChange={(e) => setDiscountValue(e.target.value)}
                          placeholder={discountType === 'percent' ? '10%' : '$100'}
                          className="w-24 px-2 py-1.5 text-xs font-mono-num rounded bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                        />
                      )}
                    </div>
                  </div>

                  {/* IVA / Tax */}
                  <div className="p-2.5 rounded-md bg-[var(--bg-subtle)]/60 border border-[var(--border-subtle)] space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-bold text-[var(--text-muted)]">
                        Impuesto / IVA
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={taxEnabled}
                          onChange={(e) => setTaxEnabled(e.target.checked)}
                          className="accent-[var(--accent-primary)]"
                        />
                        <span className="text-[var(--text-primary)] font-semibold">Aplicar IVA</span>
                      </label>
                    </div>
                    {taxEnabled && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="number"
                          min="0"
                          max="50"
                          step="0.5"
                          value={taxRate}
                          onChange={(e) => setTaxRate(e.target.value)}
                          className="w-16 px-2 py-1 text-xs font-mono-num rounded bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                        />
                        <span className="text-xs text-[var(--text-muted)]">%</span>
                        <label className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={taxIncluded}
                            onChange={(e) => setTaxIncluded(e.target.checked)}
                            className="accent-[var(--accent-primary)]"
                          />
                          <span>Incluido en precio</span>
                        </label>
                      </div>
                    )}
                  </div>
                </div>

                {/* Anticipo opcional + Notes */}
                <div className="p-2.5 rounded-md bg-[var(--bg-subtle)]/60 border border-[var(--border-subtle)] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                  <div className="sm:col-span-5">
                    <label className="block text-[11px] font-bold text-[var(--text-muted)] mb-1">
                      Anticipo recibido (opcional)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={depositAmount}
                      onChange={(e) => setDepositAmount(e.target.value)}
                      placeholder="$0.00 (se abona en Caja al pasar al POS)"
                      className="w-full px-2.5 py-1.5 text-xs font-mono-num rounded bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-bold text-[var(--text-muted)] mb-1">
                      Método del anticipo
                    </label>
                    <select
                      value={depositMethod}
                      onChange={(e) => setDepositMethod(e.target.value as ActivePaymentMethod)}
                      className="w-full px-2.5 py-1.5 text-xs rounded bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                    >
                      <option value="efectivo">Efectivo</option>
                      <option value="transferencia">Transferencia</option>
                      <option value="tarjeta">Tarjeta</option>
                      <option value="otro">Otro</option>
                    </select>
                  </div>
                  <div className="sm:col-span-3 text-right">
                    {Number(depositAmount) > 0 && (
                      <div className="text-[11px] text-[var(--status-ok)] font-mono-num font-bold">
                        Saldo: {formatCurrency(Math.max(0, totals.total - (Number(depositAmount) || 0)))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Notes */}
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                    Notas o condiciones específicas de esta cotización
                  </label>
                  <textarea
                    rows={2}
                    value={notes}
                    maxLength={LIMITS.QUOTE_NOTES_MAX}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ej. Anticipo del 50%, tiempo de entrega 48 horas, incluye envío local..."
                    className="w-full px-3 py-2 text-xs rounded-md bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)] focus:border-[var(--accent-secondary)] focus:outline-none"
                  />
                </div>

                {/* Summary, Save & Convert to POS buttons */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <div className="space-y-0.5">
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Subtotal {formatCurrency(totals.subtotal)}
                      {totals.discountAmount > 0 && ` · Desc -${formatCurrency(totals.discountAmount)}`}
                      {taxEnabled && totals.taxAmount > 0 && ` · IVA ${formatCurrency(totals.taxAmount)}`}
                    </div>
                    <div className="font-mono-num text-xl font-extrabold text-[var(--accent-secondary)]">
                      Total: {formatCurrency(totals.total)}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSaveQuote()}
                      className="bizu-btn-secondary bizu-hud-bevel inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold cursor-pointer disabled:opacity-60"
                    >
                      <Save className="w-4 h-4" />
                      <span>
                        {saving
                          ? 'Guardando...'
                          : editingQuoteId
                            ? 'Actualizar'
                            : 'Guardar Cotización'}
                      </span>
                    </button>

                    {onConvertQuoteToPos && (
                      <button
                        type="button"
                        disabled={actionBusy === 'convert-pos' || items.length === 0}
                        onClick={() => void handleConvertEditorToPos()}
                        className="bizu-btn-primary bizu-hud-bevel inline-flex items-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-60"
                        title="Convierte esta cotización en cuenta activa del Punto de Venta y registra el anticipo si existe"
                      >
                        <ShoppingCart className="w-4 h-4" />
                        <span>
                          {actionBusy === 'convert-pos' ? 'Pasando al POS...' : 'Pasar al POS (1 clic)'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN (5 cols): LIVE PREVIEW & EXPORT HUB (SAME TAB!) */}
          <div className="xl:col-span-5 space-y-3 min-w-0 xl:sticky xl:top-20">
            <div className="bizu-card p-3.5 sm:p-4 space-y-3">
              {/* Primary Share & Print Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--accent-secondary)]">
                  Enviar por WhatsApp o Imprimir
                </h2>
                <button
                  type="button"
                  onClick={() => setSubTab('customize')}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent-primary)] hover:underline cursor-pointer"
                >
                  <Palette className="w-3.5 h-3.5" />
                  <span>Personalizar diseño</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={actionBusy === 'copy-img'}
                  onClick={() => void handleCopyWhatsAppImage(previewPayload)}
                  className="bizu-btn-primary inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-bold rounded-md cursor-pointer disabled:opacity-60"
                >
                  <Copy className="w-4 h-4 shrink-0" />
                  <span>
                    {actionBusy === 'copy-img' ? 'Generando...' : 'Copiar Imagen WhatsApp'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onPrintQuoteTicket(previewPayload)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-bold rounded-md bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)] border border-[var(--accent-secondary-border)] hover:brightness-110 transition-all cursor-pointer"
                >
                  <Printer className="w-4 h-4 shrink-0" />
                  <span>Imprimir Ticket ({ticketWidth})</span>
                </button>

                <button
                  type="button"
                  disabled={actionBusy === 'download-img'}
                  onClick={() => void handleDownloadPng(previewPayload)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-strong)] hover:border-[var(--accent-secondary)] transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>Descargar PNG</span>
                </button>

                <a
                  href={buildWhatsAppUrl(
                    previewPayload.customerPhone,
                    buildQuoteWhatsAppText(
                      previewPayload,
                      quoteConfig.businessName.trim() || preferences.businessName || 'BizuApp',
                      quoteConfig.footerMessage,
                    ),
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-bold rounded-md bg-[var(--status-ok-bg)] text-[var(--status-ok)] border border-[var(--status-ok-border)] hover:brightness-110 transition-all"
                >
                  <MessageSquare className="w-4 h-4 shrink-0" />
                  <span>Abrir WhatsApp y Enviar Cotización (1 clic)</span>
                </a>

                <button
                  type="button"
                  disabled={actionBusy === 'copy-text'}
                  onClick={() => void handleCopyWhatsAppText(previewPayload)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-strong)] hover:border-[var(--accent-secondary)] transition-colors cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                  <span>Copiar Texto WhatsApp</span>
                </button>
              </div>

              {/* Preview Mode Switcher */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                <div className="inline-flex rounded-md p-0.5 bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
                  <button
                    type="button"
                    onClick={() => setPreviewMode('image')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded transition-colors cursor-pointer ${
                      previewMode === 'image'
                        ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>Imagen WhatsApp</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode('ticket')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded transition-colors cursor-pointer ${
                      previewMode === 'ticket'
                        ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Ticket Térmico</span>
                  </button>
                </div>

                {previewMode === 'ticket' && (
                  <div className="inline-flex rounded-md overflow-hidden border border-[var(--border-subtle)] text-[11px]">
                    {(['58mm', '80mm'] as TicketWidth[]).map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => onTicketWidthChange(w)}
                        className={`px-2 py-1 font-mono-num font-bold cursor-pointer ${
                          ticketWidth === w
                            ? 'bg-[var(--accent-secondary)] text-black'
                            : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                        }`}
                      >
                        {w}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Preview Viewport */}
              <div className="rounded-lg bg-[var(--bg-canvas)]/70 border border-[var(--border-subtle)] p-2.5 max-h-[640px] overflow-y-auto">
                {previewMode === 'image' ? (
                  renderedImage ? (
                    <div className="relative">
                      <img
                        src={renderedImage.dataUrl}
                        alt={`Vista previa cotización ${previewPayload.folio}`}
                        className="w-full h-auto rounded-md shadow-md block"
                      />
                      {renderingImg && (
                        <span className="absolute top-2 right-2 px-2 py-0.5 text-[10px] font-bold rounded bg-black/75 text-white">
                          Actualizando...
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="py-16 text-center text-xs text-[var(--text-muted)]">
                      Generando vista previa de imagen...
                    </div>
                  )
                ) : (
                  <div className="py-2">
                    <QuoteThermalTicket
                      quote={previewPayload}
                      width={ticketWidth}
                      ticketConfig={preferences.ticketConfig}
                      quoteConfig={quoteConfig}
                      fallbackBusinessName={preferences.businessName}
                      fallbackLogoDataUrl={preferences.businessLogoDataUrl}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 2: PERSONALIZAR IMAGEN ================= */}
      {subTab === 'customize' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* Controls */}
          <div className="xl:col-span-6 bizu-card p-3.5 sm:p-4 space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--accent-secondary)] flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" />
                <span>Personalización de Imagen de Cotización</span>
              </h2>
              <button
                type="button"
                onClick={() => {
                  updateQuoteConfig({ ...DEFAULT_QUOTE_IMAGE_CUSTOMIZATION });
                  showFeedback('info', 'Diseño de imagen restaurado a valores predeterminados.');
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Restaurar</span>
              </button>
            </div>

            {/* Theme selector */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-[var(--text-primary)]">
                Plantilla Visual
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {QUOTE_IMAGE_THEMES.map((t) => {
                  const selected = quoteConfig.theme === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() =>
                        updateQuoteConfig({
                          theme: t.id,
                          accentColor: t.swatches[2],
                        })
                      }
                      className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                        selected
                          ? 'border-[var(--accent-secondary)] bg-[var(--accent-secondary-soft)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[var(--text-primary)]">{t.name}</span>
                        <div className="flex items-center gap-1">
                          {t.swatches.map((hex, i) => (
                            <span
                              key={i}
                              className="w-3.5 h-3.5 rounded-full border border-black/25"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] mt-1 leading-snug">
                        {t.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Accent Color */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-[var(--text-primary)]">
                Color de Acento
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {ACCENT_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => updateQuoteConfig({ accentColor: hex })}
                    aria-label={`Color ${hex}`}
                    className={`w-7 h-7 rounded-full border-2 flex items-center justify-center cursor-pointer transition-transform hover:scale-110 ${
                      quoteConfig.accentColor.toLowerCase() === hex.toLowerCase()
                        ? 'border-white ring-2 ring-[var(--accent-secondary)]'
                        : 'border-black/20'
                    }`}
                    style={{ backgroundColor: hex }}
                  >
                    {quoteConfig.accentColor.toLowerCase() === hex.toLowerCase() && (
                      <Check className="w-3.5 h-3.5 text-white drop-shadow" />
                    )}
                  </button>
                ))}
                <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] ml-1 cursor-pointer">
                  <span>Personalizado:</span>
                  <input
                    type="color"
                    value={quoteConfig.accentColor}
                    onChange={(e) => updateQuoteConfig({ accentColor: e.target.value })}
                    className="w-8 h-7 rounded cursor-pointer bg-transparent border border-[var(--border-strong)]"
                  />
                </label>
              </div>
            </div>

            {/* Logo uploader */}
            <div className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--text-primary)]">
                  Logotipo en la Cotización
                </span>
                <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={quoteConfig.showLogo}
                    onChange={(e) => updateQuoteConfig({ showLogo: e.target.checked })}
                    className="accent-[var(--accent-primary)]"
                  />
                  <span>Mostrar logotipo</span>
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {(quoteConfig.logoDataUrl || preferences.businessLogoDataUrl) && (
                  <img
                    src={quoteConfig.logoDataUrl || preferences.businessLogoDataUrl || ''}
                    alt="Logo actual"
                    className="w-12 h-12 rounded-md object-contain bg-white p-1 border border-[var(--border-subtle)]"
                  />
                )}
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleUploadQuoteLogo(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-strong)] hover:border-[var(--accent-secondary)] cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Subir Logotipo</span>
                </button>
                {quoteConfig.logoDataUrl && (
                  <button
                    type="button"
                    onClick={() => updateQuoteConfig({ logoDataUrl: null })}
                    className="text-xs text-[var(--status-danger)] hover:underline cursor-pointer"
                  >
                    Quitar logo propio
                  </button>
                )}
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                Si no subes uno específico aquí, usará automáticamente el logotipo configurado en Marca Blanca (Configuración).
              </p>
            </div>

            {/* Business Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                  Nombre del Negocio (en la imagen)
                </label>
                <input
                  type="text"
                  value={quoteConfig.businessName}
                  maxLength={70}
                  onChange={(e) => updateQuoteConfig({ businessName: e.target.value })}
                  placeholder={preferences.businessName || 'Ej. Mi Negocio'}
                  className="w-full px-2.5 py-1.5 text-xs rounded-md bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                  Eslogan / Subtítulo
                </label>
                <input
                  type="text"
                  value={quoteConfig.tagline}
                  maxLength={100}
                  onChange={(e) => updateQuoteConfig({ tagline: e.target.value })}
                  placeholder="Ej. Calidad y servicio garantizado"
                  className="w-full px-2.5 py-1.5 text-xs rounded-md bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                  Teléfono
                </label>
                <input
                  type="text"
                  value={quoteConfig.phone}
                  maxLength={40}
                  onChange={(e) => updateQuoteConfig({ phone: e.target.value })}
                  placeholder="Ej. 55 1234 5678"
                  className="w-full px-2.5 py-1.5 text-xs rounded-md bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                  WhatsApp del Negocio
                </label>
                <input
                  type="text"
                  value={quoteConfig.whatsapp}
                  maxLength={40}
                  onChange={(e) => updateQuoteConfig({ whatsapp: e.target.value })}
                  placeholder="Ej. +52 55 9876 5432"
                  className="w-full px-2.5 py-1.5 text-xs rounded-md bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                  Correo de contacto
                </label>
                <input
                  type="text"
                  value={quoteConfig.email}
                  maxLength={100}
                  onChange={(e) => updateQuoteConfig({ email: e.target.value })}
                  placeholder="ventas@minegocio.com"
                  className="w-full px-2.5 py-1.5 text-xs rounded-md bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                  Sitio Web / Instagram / Facebook
                </label>
                <input
                  type="text"
                  value={quoteConfig.website}
                  maxLength={100}
                  onChange={(e) => updateQuoteConfig({ website: e.target.value })}
                  placeholder="www.minegocio.com · @minegocio"
                  className="w-full px-2.5 py-1.5 text-xs rounded-md bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                  Dirección del Negocio
                </label>
                <input
                  type="text"
                  value={quoteConfig.address}
                  maxLength={140}
                  onChange={(e) => updateQuoteConfig({ address: e.target.value })}
                  placeholder={activeBranch.address || 'Calle, número, colonia y ciudad'}
                  className="w-full px-2.5 py-1.5 text-xs rounded-md bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                  RFC / ID Fiscal (opcional)
                </label>
                <input
                  type="text"
                  value={quoteConfig.taxId}
                  maxLength={40}
                  onChange={(e) => updateQuoteConfig({ taxId: e.target.value })}
                  placeholder="Ej. XAXX010101000"
                  className="w-full px-2.5 py-1.5 text-xs rounded-md bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                  Título principal
                </label>
                <input
                  type="text"
                  value={quoteConfig.headerTitle}
                  maxLength={40}
                  onChange={(e) => updateQuoteConfig({ headerTitle: e.target.value })}
                  placeholder="COTIZACIÓN"
                  className="w-full px-2.5 py-1.5 text-xs rounded-md bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                  Mensaje de cierre (pie de imagen)
                </label>
                <input
                  type="text"
                  value={quoteConfig.footerMessage}
                  maxLength={160}
                  onChange={(e) => updateQuoteConfig({ footerMessage: e.target.value })}
                  placeholder="¡Gracias por tu preferencia!"
                  className="w-full px-2.5 py-1.5 text-xs rounded-md bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                Condiciones / Términos predeterminados
              </label>
              <textarea
                rows={2}
                value={quoteConfig.defaultTerms}
                maxLength={400}
                onChange={(e) => updateQuoteConfig({ defaultTerms: e.target.value })}
                className="w-full px-2.5 py-1.5 text-xs rounded-md bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
              />
            </div>

            {/* Visibility toggles */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-[var(--border-subtle)] text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={quoteConfig.showUnitPrices}
                  onChange={(e) => updateQuoteConfig({ showUnitPrices: e.target.checked })}
                  className="accent-[var(--accent-primary)]"
                />
                <span>Mostrar columna de precio unitario</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={quoteConfig.showItemDescription}
                  onChange={(e) => updateQuoteConfig({ showItemDescription: e.target.checked })}
                  className="accent-[var(--accent-primary)]"
                />
                <span>Mostrar descripción por concepto</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={quoteConfig.showValidityBadge}
                  onChange={(e) => updateQuoteConfig({ showValidityBadge: e.target.checked })}
                  className="accent-[var(--accent-primary)]"
                />
                <span>Mostrar etiqueta de vigencia</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={quoteConfig.showSignatureBlock}
                  onChange={(e) => updateQuoteConfig({ showSignatureBlock: e.target.checked })}
                  className="accent-[var(--accent-primary)]"
                />
                <span>Incluir espacio de firmas</span>
              </label>
            </div>
          </div>

          {/* Live Preview on Customizer */}
          <div className="xl:col-span-6 bizu-card p-3.5 sm:p-4 space-y-3 min-w-0 xl:sticky xl:top-20">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                Vista Previa en Vivo (1080px HD para WhatsApp)
              </h3>
              <button
                type="button"
                onClick={() => setSubTab('editor')}
                className="bizu-btn-primary px-3 py-1.5 text-xs font-bold rounded-md cursor-pointer"
              >
                Volver a la Cotización
              </button>
            </div>

            <div className="rounded-lg bg-[var(--bg-canvas)]/70 border border-[var(--border-subtle)] p-2.5 max-h-[680px] overflow-y-auto">
              {renderedImage ? (
                <img
                  src={renderedImage.dataUrl}
                  alt="Vista previa diseño de cotización"
                  className="w-full h-auto rounded-md shadow-md block"
                />
              ) : (
                <div className="py-20 text-center text-xs text-[var(--text-muted)]">
                  Renderizando vista previa...
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 3: HISTORIAL DE COTIZACIONES ================= */}
      {subTab === 'history' && (
        <div className="space-y-4">
          {/* KPI strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bizu-card p-3">
              <div className="text-[11px] text-[var(--text-muted)]">Total Cotizaciones</div>
              <div className="font-mono-num text-xl font-bold text-[var(--text-primary)] mt-0.5">
                {historyStats.totalCount}
              </div>
            </div>
            <div className="bizu-card p-3">
              <div className="text-[11px] text-[var(--text-muted)]">En Proceso (Borrador/Enviadas)</div>
              <div className="font-mono-num text-xl font-bold text-[var(--accent-secondary)] mt-0.5">
                {formatCurrency(historyStats.activeAmount)}
              </div>
            </div>
            <div className="bizu-card p-3">
              <div className="text-[11px] text-[var(--text-muted)]">Aceptadas</div>
              <div className="font-mono-num text-xl font-bold text-[var(--status-ok)] mt-0.5">
                {historyStats.acceptedCount}
              </div>
            </div>
            <div className="bizu-card p-3">
              <div className="text-[11px] text-[var(--text-muted)]">Monto Aceptado</div>
              <div className="font-mono-num text-xl font-bold text-[var(--status-ok)] mt-0.5">
                {formatCurrency(historyStats.acceptedAmount)}
              </div>
            </div>
          </div>

          {/* Filters */}
          <div className="bizu-card p-3 flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Buscar por folio, cliente, teléfono, referencia o producto..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-md bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(['all', 'borrador', 'enviada', 'aceptada', 'vencida'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setHistoryStatusFilter(st)}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md border cursor-pointer ${
                    historyStatusFilter === st
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-transparent'
                      : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                  }`}
                >
                  {st === 'all' ? 'Todas' : QUOTE_STATUS_LABELS[st]}
                </button>
              ))}
            </div>
          </div>

          {/* Quotes List */}
          {filteredQuotes.length === 0 ? (
            <div className="bizu-card p-10 text-center space-y-2">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                No hay cotizaciones registradas con este filtro.
              </p>
              <button
                type="button"
                onClick={resetEditorToNew}
                className="bizu-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-md cursor-pointer"
              >
                <FilePlus2 className="w-4 h-4" />
                <span>Crear primera cotización</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredQuotes.map((q) => {
                const parsedItems = parseQuoteItems(q.itemsJson);
                const payload = buildPayloadFromRecord(q);
                return (
                  <div
                    key={q.id}
                    className="bizu-card p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-num text-sm font-extrabold text-[var(--accent-secondary)]">
                          {q.folio}
                        </span>
                        <span className="font-bold text-sm text-[var(--text-primary)] truncate">
                          {q.customerName}
                        </span>
                        <select
                          value={q.status}
                          onChange={(e) =>
                            void handleQuickStatusChange(q, e.target.value as QuoteStatus)
                          }
                          aria-label={`Estado de ${q.folio}`}
                          className={`text-[11px] font-bold px-2 py-0.5 rounded border cursor-pointer ${getStatusBadgeClass(
                            q.status,
                          )}`}
                        >
                          <option value="borrador">Borrador</option>
                          <option value="enviada">Enviada</option>
                          <option value="aceptada">Aceptada</option>
                          <option value="vencida">Vencida</option>
                        </select>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[var(--text-muted)]">
                        <span>Fecha: {formatDateShortEs(q.date)}</span>
                        {q.validUntil && <span>Vigencia: {formatDateShortEs(q.validUntil)}</span>}
                        {q.customerPhone && <span>Tel/WA: {q.customerPhone}</span>}
                        {q.customerReference && <span>Ref.: {q.customerReference}</span>}
                        <span>
                          {parsedItems.length} {parsedItems.length === 1 ? 'concepto' : 'conceptos'}
                        </span>
                        {q.depositAmount && q.depositAmount > 0 && (
                          <span className="text-[var(--status-ok)] font-semibold">
                            Anticipo: {formatCurrency(q.depositAmount)}
                          </span>
                        )}
                        {q.convertedAccountId && (
                          <span className="text-[11px] font-bold text-[var(--accent-secondary)]">
                            · Enviada al POS
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <div className="font-mono-num text-base font-extrabold text-[var(--text-primary)] mr-1">
                        {formatCurrency(q.total)}
                      </div>

                      {onConvertQuoteToPos && (
                        <button
                          type="button"
                          disabled={actionBusy === `convert-${q.id}`}
                          onClick={() => void handleConvertRecordToPos(q)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-md bg-[var(--status-ok-bg)] text-[var(--status-ok)] border border-[var(--status-ok-border)] hover:brightness-110 cursor-pointer disabled:opacity-50"
                          title="Convertir en cuenta activa del Punto de Venta en 1 clic"
                        >
                          <ShoppingCart className="w-3.5 h-3.5" />
                          <span>{q.convertedAccountId ? 'Re-enviar POS' : 'Pasar a POS'}</span>
                        </button>
                      )}

                      <a
                        href={buildWhatsAppUrl(
                          q.customerPhone,
                          buildQuoteWhatsAppText(
                            payload,
                            quoteConfig.businessName.trim() || preferences.businessName || 'BizuApp',
                            quoteConfig.footerMessage,
                          ),
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-md bg-[var(--status-ok-bg)] text-[var(--status-ok)] border border-[var(--status-ok-border)]"
                        title="Abrir WhatsApp directo con esta cotización"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>WhatsApp</span>
                      </a>

                      <button
                        type="button"
                        onClick={() => void handleCopyWhatsAppImage(payload)}
                        className="bizu-btn-primary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-md cursor-pointer"
                        title="Copiar imagen diseñada para WhatsApp"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copiar Img</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onPrintQuoteTicket(payload)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)] border border-[var(--accent-secondary-border)] cursor-pointer"
                        title="Imprimir ticket térmico"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Ticket</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => loadQuoteIntoEditor(q, false)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-strong)] hover:border-[var(--accent-secondary)] cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Editar</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => loadQuoteIntoEditor(q, true)}
                        className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold rounded-md bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] cursor-pointer"
                        title="Duplicar como nueva cotización"
                      >
                        <FilePlus2 className="w-3.5 h-3.5" />
                      </button>

                      {confirmDeleteId === q.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDeleteConfirmed(q.id)}
                            className="px-2 py-1 text-[11px] font-bold rounded bg-[var(--status-danger)] text-black cursor-pointer"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 text-[11px] rounded bg-[var(--bg-subtle)] text-[var(--text-muted)] cursor-pointer"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(q.id)}
                          className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] cursor-pointer"
                          title="Eliminar cotización"
                          aria-label="Eliminar cotización"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
