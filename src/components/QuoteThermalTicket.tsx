import { useEffect, useState, type CSSProperties } from 'react';
import type { TicketWidth } from '../types/bizu';
import {
  DEFAULT_QUOTE_IMAGE_CUSTOMIZATION,
  DEFAULT_TICKET_CUSTOMIZATION,
  type QuoteImageCustomization,
  type TicketCustomization,
  type TicketFontSize,
  type TicketSeparatorStyle,
} from '../utils/appPreferences';
import { formatCurrency, formatDateShortEs } from '../utils/calculations';
import type { QuotePreviewPayload } from '../utils/quoteCanvas';

interface Props {
  quote: QuotePreviewPayload;
  width: TicketWidth;
  ticketConfig?: TicketCustomization;
  quoteConfig?: QuoteImageCustomization;
  fallbackBusinessName?: string;
  fallbackLogoDataUrl?: string | null;
  isPrintMount?: boolean;
}

function getDividerClass(style: TicketSeparatorStyle): string {
  switch (style) {
    case 'solid':
      return 'border-b border-solid border-black/80';
    case 'dotted':
      return 'border-b border-dotted border-black/85';
    case 'double':
      return 'border-b-[3px] border-double border-black/85';
    case 'dashed':
    default:
      return 'border-b border-dashed border-black/80';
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
      base: is58 ? 'text-[9px] leading-[1.28]' : 'text-[10px] leading-[1.3]',
      title: is58 ? 'text-[12px]' : 'text-[13px]',
      small: is58 ? 'text-[8.5px]' : 'text-[9.5px]',
      total: is58 ? 'text-[11px]' : 'text-[12px]',
    };
  }
  if (size === 'large') {
    return {
      base: is58 ? 'text-[10.5px] leading-[1.38]' : 'text-[12px] leading-[1.42]',
      title: is58 ? 'text-[14px]' : 'text-[16px]',
      small: is58 ? 'text-[9.5px]' : 'text-[11px]',
      total: is58 ? 'text-[13px]' : 'text-[15px]',
    };
  }
  return {
    base: is58 ? 'text-[9.5px] leading-[1.32]' : 'text-[11px] leading-[1.35]',
    title: is58 ? 'text-[13px]' : 'text-[14px]',
    small: is58 ? 'text-[9px]' : 'text-[10px]',
    total: is58 ? 'text-[12px]' : 'text-[13px]',
  };
}

export function QuoteThermalTicket({
  quote,
  width,
  ticketConfig = DEFAULT_TICKET_CUSTOMIZATION,
  quoteConfig = DEFAULT_QUOTE_IMAGE_CUSTOMIZATION,
  fallbackBusinessName = 'POS & DATA',
  fallbackLogoDataUrl = null,
  isPrintMount = false,
}: Props) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const trimmedQrUrl = ticketConfig.qrUrl.trim();

  useEffect(() => {
    let active = true;
    if (!ticketConfig.showQrCode || !trimmedQrUrl) {
      setQrDataUrl(null);
      return;
    }
    import('qrcode')
      .then((QRCode) =>
        QRCode.toDataURL(trimmedQrUrl, {
          width: 140,
          margin: 1,
          color: { dark: '#000000', light: '#FFFFFF' },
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
  }, [ticketConfig.showQrCode, trimmedQrUrl]);

  const widthClass =
    width === '80mm'
      ? isPrintMount
        ? 'ticket-80mm'
        : 'w-[304px]'
      : isPrintMount
        ? 'ticket-58mm'
        : 'w-[228px]';

  const divider = getDividerClass(ticketConfig.separatorStyle);
  const typeScale = getFontSizeClasses(width, ticketConfig.fontSize);
  const alignClass = ticketConfig.headerAlign === 'left' ? 'text-left' : 'text-center';

  const businessName =
    quoteConfig.businessName.trim() ||
    ticketConfig.businessName.trim() ||
    fallbackBusinessName.trim() ||
    'POS & DATA';

  const logoSrc =
    (quoteConfig.showLogo && quoteConfig.logoDataUrl) ||
    (ticketConfig.showLogo && ticketConfig.logoDataUrl) ||
    (quoteConfig.showLogo ? fallbackLogoDataUrl : null);

  const resolvedAddress =
    quoteConfig.address.trim() ||
    ticketConfig.customAddress.trim() ||
    (ticketConfig.showBranchAddress ? quote.branchAddress?.trim() || '' : '');

  const resolvedPhone = quoteConfig.phone.trim() || quoteConfig.whatsapp.trim() || ticketConfig.phone.trim();
  const resolvedTaxId = quoteConfig.taxId.trim() || ticketConfig.rfcOrTaxId.trim();
  const effectiveNotes = [quote.notes.trim(), quoteConfig.defaultTerms.trim()]
    .filter(Boolean)
    .join('\n');

  const printCalibrationStyle = isPrintMount
    ? ({
        '--ticket-print-width-80': `${ticketConfig.printableWidthMm80 ?? 70}mm`,
        '--ticket-print-width-58': `${ticketConfig.printableWidthMm58 ?? 48}mm`,
        '--ticket-print-offset-x': `${ticketConfig.printOffsetXMm ?? 0}mm`,
      } as CSSProperties)
    : undefined;

  return (
    <div
      style={printCalibrationStyle}
      className={`${
        isPrintMount
          ? `hidden print-only-ticket ${widthClass}`
          : `mx-auto shadow-sm border border-black/20 p-3.5 ${widthClass}`
      } bg-white text-black font-mono ${typeScale.base} select-text`}
    >
      {/* Header */}
      <div className={`${alignClass} pb-2 ${divider} space-y-0.5`}>
        {logoSrc && (
          <div className={`pb-1.5 flex ${ticketConfig.headerAlign === 'left' ? 'justify-start' : 'justify-center'}`}>
            <img
              src={logoSrc}
              alt={businessName}
              referrerPolicy="no-referrer"
              style={{ height: `${ticketConfig.logoHeightPx}px` }}
              className="w-auto max-w-[82%] object-contain grayscale contrast-125"
            />
          </div>
        )}

        <div
          className={`font-bold ${typeScale.title} tracking-wider ${
            ticketConfig.uppercaseBusinessName ? 'uppercase' : ''
          }`}
        >
          {businessName}
        </div>

        {quoteConfig.tagline.trim() && (
          <div className={`${typeScale.small} opacity-85`}>{quoteConfig.tagline.trim()}</div>
        )}

        {ticketConfig.showBranchName && quote.branchName.trim() && (
          <div className="font-semibold mt-0.5">{quote.branchName.trim()}</div>
        )}

        {resolvedAddress && (
          <div className={`${typeScale.small} opacity-85 whitespace-pre-line`}>{resolvedAddress}</div>
        )}

        {resolvedPhone && <div className={`${typeScale.small} opacity-85`}>Tel/WA: {resolvedPhone}</div>}
        {resolvedTaxId && <div className={`${typeScale.small} opacity-85`}>{resolvedTaxId}</div>}

        <div className={`${typeScale.small} font-bold pt-1 tracking-wide border-t border-dotted border-black/50 mt-1`}>
          {(quoteConfig.headerTitle.trim() || 'COTIZACIÓN').toUpperCase()} · NO ES COMPROBANTE DE PAGO
        </div>
      </div>

      {/* Metadata & Client */}
      <div className={`py-1.5 ${divider} ${typeScale.small} space-y-0.5`}>
        <div className="flex justify-between gap-2 font-bold">
          <span>Folio: {quote.folio || 'COT-001'}</span>
          <span>{formatDateShortEs(quote.date)}</span>
        </div>
        {quote.validUntil && (
          <div className="flex justify-between gap-2">
            <span>Vigencia:</span>
            <span className="font-semibold">{formatDateShortEs(quote.validUntil)}</span>
          </div>
        )}
        <div className="pt-1 border-t border-dotted border-black/30">
          <div className="font-bold">Cliente: {quote.customerName.trim() || 'Cliente General'}</div>
          {quote.customerPhone.trim() && <div>Tel/WA: {quote.customerPhone.trim()}</div>}
          {quote.customerReference.trim() && <div>Ref.: {quote.customerReference.trim()}</div>}
          {quote.customerEmail.trim() && <div>Email: {quote.customerEmail.trim()}</div>}
        </div>
      </div>

      {/* Items */}
      <div className={`py-2 ${divider} space-y-1.5`}>
        <div className={`flex justify-between ${typeScale.small} font-bold pb-0.5 border-b border-dotted border-black/40`}>
          <span>CANT / CONCEPTO</span>
          <span>IMPORTE</span>
        </div>
        {quote.items.length === 0 ? (
          <div className={`${typeScale.small} opacity-75 text-center py-2`}>
            Sin productos o servicios agregados
          </div>
        ) : (
          quote.items.map((item, idx) => (
            <div key={`${item.id}_${idx}`} className="space-y-0.5">
              <div className="flex justify-between gap-2 font-semibold">
                <span className="break-words">
                  {Number.isInteger(item.qty) ? item.qty : item.qty.toFixed(2)}x {item.name}
                </span>
                <span className="shrink-0 tabular-nums">{formatCurrency(item.lineTotal)}</span>
              </div>
              {quoteConfig.showUnitPrices && (
                <div className={`pl-3 ${typeScale.small} opacity-80 flex justify-between gap-1`}>
                  <span>P. Unitario</span>
                  <span className="tabular-nums">{formatCurrency(item.unitPrice)}</span>
                </div>
              )}
              {quoteConfig.showItemDescription && item.description?.trim() && (
                <div className={`pl-3 ${typeScale.small} italic opacity-80`}>
                  {item.description.trim()}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Totals */}
      <div className={`py-2 ${divider} space-y-1`}>
        {(quote.discountAmount > 0 || (quote.taxEnabled && quote.taxAmount > 0)) && (
          <div className={`flex justify-between ${typeScale.small}`}>
            <span>Subtotal</span>
            <span className="tabular-nums">{formatCurrency(quote.subtotal)}</span>
          </div>
        )}
        {quote.discountAmount > 0 && (
          <div className={`flex justify-between ${typeScale.small}`}>
            <span>
              Descuento
              {quote.discountType === 'percent' ? ` (${quote.discountValue}%)` : ''}
            </span>
            <span className="tabular-nums">-{formatCurrency(quote.discountAmount)}</span>
          </div>
        )}
        {quote.taxEnabled && quote.taxAmount > 0 && (
          <div className={`flex justify-between ${typeScale.small}`}>
            <span>
              IVA ({quote.taxRate}%{quote.taxIncluded ? ' incl.' : ''})
            </span>
            <span className="tabular-nums">{formatCurrency(quote.taxAmount)}</span>
          </div>
        )}
        <div className={`flex justify-between ${typeScale.total} font-bold`}>
          <span>TOTAL COTIZADO</span>
          <span className="tabular-nums">{formatCurrency(quote.total)}</span>
        </div>
      </div>

      {/* Notes / Terms */}
      {effectiveNotes && (
        <div className={`py-1.5 ${divider} ${typeScale.small} space-y-0.5`}>
          <div className="font-bold uppercase">{quoteConfig.footerTitle.trim() || 'Condiciones'}</div>
          <div className="whitespace-pre-line opacity-85">{effectiveNotes}</div>
        </div>
      )}

      {/* Footer */}
      <div className={`text-center pt-2 ${typeScale.small} space-y-1`}>
        <div className="font-bold">
          {quoteConfig.footerMessage.trim() || ticketConfig.footerThankYou.trim() || '¡Gracias por tu preferencia!'}
        </div>
        {qrDataUrl && (
          <div className="pt-1 flex flex-col items-center gap-1">
            <img
              src={qrDataUrl}
              alt={ticketConfig.qrLabel.trim() || 'Código QR'}
              className="w-24 h-24 object-contain"
            />
            {ticketConfig.qrLabel.trim() && (
              <div className="opacity-85">{ticketConfig.qrLabel.trim()}</div>
            )}
          </div>
        )}
        {ticketConfig.showAppBrandFooter && (
          <div className="opacity-70 pt-0.5">{businessName} · Cotizaciones</div>
        )}
      </div>
    </div>
  );
}
