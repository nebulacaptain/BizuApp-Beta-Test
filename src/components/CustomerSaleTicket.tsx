import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import {
  PAYMENT_METHOD_LABELS,
  type PosOrderMetadata,
  type ShiftId,
  type TicketWidth,
} from '../types/bizu';
import {
  DEFAULT_TICKET_CUSTOMIZATION,
  type TicketCustomization,
  type TicketFontSize,
  type TicketSeparatorStyle,
} from '../utils/appPreferences';
import { formatCurrency, formatDateShortEs } from '../utils/calculations';

export interface CustomerReceiptData {
  branchName: string;
  branchAddress?: string;
  folio: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  shift: ShiftId;
  cashierName?: string;
  isPrecheck?: boolean;
  metadata: PosOrderMetadata;
}

interface Props {
  receipt: CustomerReceiptData;
  width: TicketWidth;
  config?: TicketCustomization;
  isPrintMount?: boolean;
  enableSelfInvoiceQr?: boolean;
  selfInvoiceBaseUrl?: string;
  issuerFiscal?: {
    rfc?: string;
    name?: string;
    regimen?: string;
    cp?: string;
  };
  interactiveLogoDrag?: boolean;
  onLogoPositionChange?: (xPercent: number, yPercent: number) => void;
}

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

function getFontSizeClasses(width: TicketWidth, size: TicketFontSize): {
  base: string;
  title: string;
  small: string;
  total: string;
} {
  const is58 = width === '58mm';
  if (size === 'compact') {
    return {
      base: is58 ? 'text-[10.5px] leading-[1.32]' : 'text-[11.5px] leading-[1.35]',
      title: is58 ? 'text-[13px]' : 'text-[14px]',
      small: is58 ? 'text-[10px]' : 'text-[10.5px]',
      total: is58 ? 'text-[12.5px]' : 'text-[13.5px]',
    };
  }
  if (size === 'large') {
    return {
      base: is58 ? 'text-[12.5px] leading-[1.4]' : 'text-[13.5px] leading-[1.42]',
      title: is58 ? 'text-[15.5px]' : 'text-[17px]',
      small: is58 ? 'text-[12px]' : 'text-[12.5px]',
      total: is58 ? 'text-[14.5px]' : 'text-[16px]',
    };
  }
  return {
    base: is58 ? 'text-[11.5px] leading-[1.35]' : 'text-[12.5px] leading-[1.38]',
    title: is58 ? 'text-[14px]' : 'text-[15.5px]',
    small: is58 ? 'text-[11px]' : 'text-[11.5px]',
    total: is58 ? 'text-[13.5px]' : 'text-[14.5px]',
  };
}

export function CustomerSaleTicket({
  receipt,
  width,
  config = DEFAULT_TICKET_CUSTOMIZATION,
  isPrintMount = false,
  interactiveLogoDrag = false,
  onLogoPositionChange,
}: Props) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [isDraggingLogo, setIsDraggingLogo] = useState(false);
  const ticketRef = useRef<HTMLDivElement>(null);
  const dragOffsetRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });

  const trimmedQrUrl = config.qrUrl.trim();

  useEffect(() => {
    let active = true;
    if (!config.showQrCode || !trimmedQrUrl) {
      setQrDataUrl(null);
      return;
    }
    import('qrcode')
      .then((QRCode) =>
        QRCode.toDataURL(trimmedQrUrl, {
          width: 140,
          margin: 1,
          color: {
            dark: '#000000',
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
  }, [config.showQrCode, trimmedQrUrl]);

  const widthClass =
    width === '80mm'
      ? isPrintMount
        ? 'ticket-80mm'
        : 'w-[304px]'
      : isPrintMount
        ? 'ticket-58mm'
        : 'w-[228px]';

  const divider = getDividerClass(config.separatorStyle);
  const typeScale = getFontSizeClasses(width, config.fontSize);
  const alignClass = config.headerAlign === 'left' ? 'text-left' : 'text-center';

  const { metadata } = receipt;
  const businessName = (config.businessName.trim() || 'POS & DATA');
  const resolvedAddress =
    config.customAddress.trim() || (config.showBranchAddress ? receipt.branchAddress?.trim() || '' : '');

  const showMetaSection =
    config.showFolioAndShift ||
    config.showDateTime ||
    (config.showCashierName && Boolean(receipt.cashierName?.trim())) ||
    Boolean(metadata.accountName?.trim()) ||
    Boolean(metadata.customerName?.trim());

  const hasWifi = Boolean(config.wifiNetwork.trim());
  const hasFooterContent =
    Boolean(config.footerThankYou.trim()) ||
    Boolean(config.footerMessage.trim()) ||
    hasWifi ||
    Boolean(config.socialHandle.trim()) ||
    Boolean(qrDataUrl) ||
    config.showAppBrandFooter;

  const logoOpacity = Math.min(100, Math.max(5, config.logoOpacity ?? 100));
  const logoPositionMode = config.logoPositionMode ?? 'header';
  const logoPosXPercent = Math.min(100, Math.max(0, config.logoPosXPercent ?? 50));
  const logoPosYPercent = Math.min(100, Math.max(0, config.logoPosYPercent ?? 35));
  const hasVisibleLogo = Boolean(config.showLogo && config.logoDataUrl);
  const isFreeLogo = hasVisibleLogo && logoPositionMode === 'free';
  const canDragLogo = Boolean(!isPrintMount && interactiveLogoDrag && isFreeLogo && onLogoPositionChange);

  const handleLogoPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!canDragLogo || !ticketRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = ticketRef.current.getBoundingClientRect();
    const logoCenterX = rect.left + (rect.width * logoPosXPercent) / 100;
    const logoCenterY = rect.top + (rect.height * logoPosYPercent) / 100;
    dragOffsetRef.current = {
      dx: e.clientX - logoCenterX,
      dy: e.clientY - logoCenterY,
    };
    setIsDraggingLogo(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore pointer capture failure
    }
  };

  const handleLogoPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isDraggingLogo || !canDragLogo || !ticketRef.current || !onLogoPositionChange) return;
    const rect = ticketRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const targetX = e.clientX - dragOffsetRef.current.dx;
    const targetY = e.clientY - dragOffsetRef.current.dy;
    const nextX = Math.min(100, Math.max(0, Math.round(((targetX - rect.left) / rect.width) * 100)));
    const nextY = Math.min(100, Math.max(0, Math.round(((targetY - rect.top) / rect.height) * 100)));
    onLogoPositionChange(nextX, nextY);
  };

  const handleLogoPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isDraggingLogo) return;
    setIsDraggingLogo(false);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
  };

  const printCalibrationStyle = isPrintMount
    ? ({
        '--ticket-print-width-80': `${config.printableWidthMm80 ?? 70}mm`,
        '--ticket-print-width-58': `${config.printableWidthMm58 ?? 48}mm`,
        '--ticket-print-offset-x': `${config.printOffsetXMm ?? 0}mm`,
      } as CSSProperties)
    : undefined;

  return (
    <div
      ref={ticketRef}
      style={printCalibrationStyle}
      className={`relative overflow-hidden ${
        isPrintMount
          ? `hidden print-only-ticket ${widthClass}`
          : `mx-auto shadow-sm border border-black/20 p-3.5 ${widthClass}`
      } bg-white text-black font-mono ${typeScale.base} ${canDragLogo ? 'select-none' : 'select-text'}`}
    >
      {/* Free-positioned / watermark logo layer behind ticket text */}
      {isFreeLogo && config.logoDataUrl && (
        <div
          className={`absolute inset-0 z-0 overflow-hidden ${
            canDragLogo ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          <div
            onPointerDown={handleLogoPointerDown}
            onPointerMove={handleLogoPointerMove}
            onPointerUp={handleLogoPointerUp}
            onPointerCancel={handleLogoPointerUp}
            title={canDragLogo ? 'Arrastra para mover el logo libremente' : undefined}
            style={{
              left: `${logoPosXPercent}%`,
              top: `${logoPosYPercent}%`,
              transform: 'translate(-50%, -50%)',
            }}
            className={`absolute flex items-center justify-center ${
              canDragLogo
                ? `touch-none cursor-grab active:cursor-grabbing rounded border border-dashed p-1 transition-colors ${
                    isDraggingLogo
                      ? 'border-blue-600 bg-blue-500/10'
                      : 'border-blue-500/55 hover:border-blue-600'
                  }`
                : ''
            }`}
          >
            <img
              data-ticket-logo="true"
              src={config.logoDataUrl}
              alt={businessName}
              referrerPolicy="no-referrer"
              draggable={false}
              style={{
                height: `${config.logoHeightPx}px`,
                opacity: logoOpacity / 100,
              }}
              className="w-auto max-w-[96%] object-contain grayscale contrast-125 pointer-events-none select-none"
            />
          </div>
        </div>
      )}

      {/* Ticket foreground content */}
      <div className={`relative z-10 ${canDragLogo ? 'pointer-events-none' : ''}`}>
      {/* Header */}
      <div className={`${alignClass} pb-2 ${divider} space-y-0.5`}>
        {hasVisibleLogo && !isFreeLogo && config.logoDataUrl && (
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
                height: `${config.logoHeightPx}px`,
                opacity: logoOpacity / 100,
              }}
              className="w-auto max-w-[94%] object-contain grayscale contrast-125"
            />
          </div>
        )}

        <div
          className={`font-bold ${typeScale.title} tracking-wider ${
            config.uppercaseBusinessName ? 'uppercase' : ''
          }`}
        >
          {businessName}
        </div>

        {config.subtitle.trim() && (
          <div className={`${typeScale.small} font-semibold text-black`}>{config.subtitle.trim()}</div>
        )}

        {config.showBranchName && receipt.branchName.trim() && (
          <div className="font-bold mt-0.5 text-black">{receipt.branchName.trim()}</div>
        )}

        {resolvedAddress && (
          <div className={`${typeScale.small} font-medium text-black whitespace-pre-line`}>{resolvedAddress}</div>
        )}

        {config.phone.trim() && (
          <div className={`${typeScale.small} font-medium text-black`}>{config.phone.trim()}</div>
        )}

        {config.rfcOrTaxId.trim() && (
          <div className={`${typeScale.small} font-medium text-black`}>{config.rfcOrTaxId.trim()}</div>
        )}

        {config.headerExtraLine.trim() && (
          <div className={`${typeScale.small} font-semibold text-black`}>{config.headerExtraLine.trim()}</div>
        )}

        {receipt.isPrecheck ? (
          <div className={`${typeScale.small} font-bold pt-1 tracking-wide border-t border-dashed border-black mt-1 text-black`}>
            PRECUENTA · NO ES COMPROBANTE DE PAGO
          </div>
        ) : (
          config.customerTitle.trim() && (
            <div className={`${typeScale.small} font-bold pt-1 tracking-wide text-black`}>
              {config.customerTitle.trim()}
            </div>
          )
        )}
      </div>

      {/* Sale metadata */}
      {showMetaSection && (
        <div className={`py-1.5 ${divider} ${typeScale.small} space-y-0.5`}>
          {config.showFolioAndShift && (
            <div className="flex justify-between gap-2">
              <span>Folio: {receipt.folio}</span>
              <span>Turno {receipt.shift}</span>
            </div>
          )}
          {config.showDateTime && (
            <div className="flex justify-between gap-2">
              <span>Fecha: {formatDateShortEs(receipt.date)}</span>
              <span>Hora: {receipt.time}</span>
            </div>
          )}
          {metadata.accountName?.trim() && (
            <div className="font-semibold">Cuenta: {metadata.accountName.trim()}</div>
          )}
          {metadata.customerName?.trim() && (
            <div>Cliente: {metadata.customerName.trim()}</div>
          )}
          {config.showCashierName && receipt.cashierName?.trim() && (
            <div>Atendió: {receipt.cashierName.trim()}</div>
          )}
        </div>
      )}

      {/* Itemized products */}
      <div className={`py-2 ${divider} space-y-1.5`}>
        <div className={`flex justify-between ${typeScale.small} font-bold pb-0.5 border-b border-dashed border-black text-black`}>
          <span>CANT / PRODUCTO</span>
          <span>IMPORTE</span>
        </div>
        {metadata.items.map((item, idx) => (
          <div key={`${item.productId}_${idx}`} className="space-y-0.5">
            <div className="flex justify-between gap-2 font-bold text-black">
              <span className="break-words">
                {item.qty}x {item.name}
              </span>
              <span className="shrink-0 tabular-nums">{formatCurrency(item.lineTotal)}</span>
            </div>
            {config.showItemModifiers && item.modifiers && item.modifiers.length > 0 && (
              <div className={`pl-2.5 ${typeScale.small} font-semibold text-black space-y-0.5`}>
                {item.modifiers.map((m, mIdx) => (
                  <div key={mIdx} className="flex justify-between gap-1">
                    <span className="break-words">+ {m.optionName}</span>
                    {m.priceDelta > 0 && (
                      <span className="shrink-0 tabular-nums">+{formatCurrency(m.priceDelta * item.qty)}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
            {config.showItemNotes && item.note?.trim() && (
              <div className={`pl-2.5 ${typeScale.small} font-semibold text-black`}>Nota: {item.note.trim()}</div>
            )}
          </div>
        ))}
      </div>

      {/* Totals */}
      <div className={`py-2 ${divider} space-y-1`}>
        {(metadata.discountAmount > 0 || (metadata.taxAmount && metadata.taxAmount > 0)) && (
          <div className={`flex justify-between ${typeScale.small}`}>
            <span>Subtotal</span>
            <span className="tabular-nums">{formatCurrency(metadata.subtotal)}</span>
          </div>
        )}
        {metadata.discountAmount > 0 && (
          <div className={`flex justify-between ${typeScale.small}`}>
            <span>
              Descuento
              {metadata.discountType === 'percent' ? ` (${metadata.discountValue}%)` : ''}
            </span>
            <span className="tabular-nums">-{formatCurrency(metadata.discountAmount)}</span>
          </div>
        )}
        {typeof metadata.taxAmount === 'number' && metadata.taxAmount > 0 && (
          <div className={`flex justify-between ${typeScale.small}`}>
            <span>
              IVA ({metadata.taxRate ?? 16}%{metadata.taxIncluded ? ' incl.' : ''})
            </span>
            <span className="tabular-nums">{formatCurrency(metadata.taxAmount)}</span>
          </div>
        )}
        <div className={`flex justify-between ${typeScale.total} font-bold`}>
          <span>{receipt.isPrecheck ? 'TOTAL ESTIMADO' : 'TOTAL'}</span>
          <span className="tabular-nums">{formatCurrency(metadata.total)}</span>
        </div>
      </div>

      {/* Payment Breakdown */}
      {!receipt.isPrecheck && (config.showPaymentBreakdown || config.showCashAndChange) && (
        <div className={`py-1.5 ${hasFooterContent ? divider : ''} ${typeScale.small} space-y-0.5`}>
          {config.showPaymentBreakdown &&
            metadata.paymentBreakdown.map((p, idx) => (
              <div key={idx} className="flex justify-between gap-2">
                <span>
                  Pago: {PAYMENT_METHOD_LABELS[p.method]}
                  {p.detail ? ` (${p.detail})` : ''}
                </span>
                <span className="tabular-nums font-semibold">{formatCurrency(p.amount)}</span>
              </div>
            ))}
          {config.showCashAndChange && metadata.cashTendered > 0 && (
            <div className="flex justify-between gap-2">
              <span>Efectivo recibido</span>
              <span className="tabular-nums">{formatCurrency(metadata.cashTendered)}</span>
            </div>
          )}
          {config.showCashAndChange && metadata.changeDue > 0 && (
            <div className="flex justify-between gap-2 font-bold pt-0.5">
              <span>CAMBIO</span>
              <span className="tabular-nums">{formatCurrency(metadata.changeDue)}</span>
            </div>
          )}
        </div>
      )}

      {/* Footer */}
      {hasFooterContent && (
        <div className={`text-center pt-2 ${typeScale.small} space-y-1`}>
          {config.footerThankYou.trim() && (
            <div className="font-bold">{config.footerThankYou.trim()}</div>
          )}

          {config.footerMessage.trim() && (
            <div className="whitespace-pre-line font-medium text-black">{config.footerMessage.trim()}</div>
          )}

          {hasWifi && (
            <div className="my-1.5 py-1 px-2 border border-dashed border-black text-center space-y-0.5 text-black">
              <div className="font-bold">WI-FI GRATIS</div>
              <div className="font-semibold">Red: {config.wifiNetwork.trim()}</div>
              {config.wifiPassword.trim() && <div className="font-semibold">Clave: {config.wifiPassword.trim()}</div>}
            </div>
          )}

          {config.socialHandle.trim() && (
            <div className="font-bold text-black">{config.socialHandle.trim()}</div>
          )}

          {qrDataUrl && (
            <div className="pt-1.5 flex flex-col items-center gap-1">
              <img
                src={qrDataUrl}
                alt={config.qrLabel.trim() || 'Código QR'}
                className="w-24 h-24 object-contain"
              />
              {config.qrLabel.trim() && (
                <div className="font-semibold text-black">{config.qrLabel.trim()}</div>
              )}
            </div>
          )}

          {config.showAppBrandFooter && (
            <div className="font-semibold text-black pt-0.5">{businessName} · POS &amp; Data</div>
          )}
        </div>
      )}
      </div>
    </div>
  );
}
