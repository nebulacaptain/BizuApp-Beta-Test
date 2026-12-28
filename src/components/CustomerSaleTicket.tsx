import { useEffect, useState } from 'react';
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
import { buildSelfInvoicePortalUrl } from '../services/pacService';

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

export function CustomerSaleTicket({
  receipt,
  width,
  config = DEFAULT_TICKET_CUSTOMIZATION,
  isPrintMount = false,
  enableSelfInvoiceQr = true,
  selfInvoiceBaseUrl = '',
  issuerFiscal,
}: Props) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [selfInvoiceQrDataUrl, setSelfInvoiceQrDataUrl] = useState<string | null>(null);

  const trimmedQrUrl = config.qrUrl.trim();
  const selfInvoiceInfo =
    !receipt.isPrecheck && enableSelfInvoiceQr && receipt.metadata.total > 0
      ? buildSelfInvoicePortalUrl({
          baseUrl: selfInvoiceBaseUrl,
          folio: receipt.folio,
          date: receipt.date,
          total: receipt.metadata.total,
          branchName: receipt.branchName,
          businessName: config.businessName.trim() || 'POS & Data',
          issuerRfc: issuerFiscal?.rfc,
          issuerName: issuerFiscal?.name,
          issuerRegimen: issuerFiscal?.regimen,
          issuerCp: issuerFiscal?.cp,
        })
      : null;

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

  useEffect(() => {
    let active = true;
    if (!selfInvoiceInfo?.url) {
      setSelfInvoiceQrDataUrl(null);
      return;
    }
    import('qrcode')
      .then((QRCode) =>
        QRCode.toDataURL(selfInvoiceInfo.url, {
          width: 136,
          margin: 1,
          color: {
            dark: '#000000',
            light: '#FFFFFF',
          },
        }),
      )
      .then((url) => {
        if (active && url.startsWith('data:image/png;base64,')) {
          setSelfInvoiceQrDataUrl(url);
        }
      })
      .catch(() => {
        if (active) setSelfInvoiceQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [selfInvoiceInfo?.url]);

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
    Boolean(selfInvoiceInfo) ||
    config.showAppBrandFooter;

  return (
    <div
      className={`${
        isPrintMount
          ? `hidden print-only-ticket ${widthClass}`
          : `mx-auto shadow-sm border border-black/20 p-3.5 ${widthClass}`
      } bg-white text-black font-mono ${typeScale.base} select-text`}
    >
      {/* Header */}
      <div className={`${alignClass} pb-2 ${divider} space-y-0.5`}>
        {config.showLogo && config.logoDataUrl && (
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
              src={config.logoDataUrl}
              alt={businessName}
              referrerPolicy="no-referrer"
              style={{ height: `${config.logoHeightPx}px` }}
              className="w-auto max-w-[82%] object-contain grayscale contrast-125"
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
          <div className={`${typeScale.small} opacity-85`}>{config.subtitle.trim()}</div>
        )}

        {config.showBranchName && receipt.branchName.trim() && (
          <div className="font-semibold mt-0.5">{receipt.branchName.trim()}</div>
        )}

        {resolvedAddress && (
          <div className={`${typeScale.small} opacity-85 whitespace-pre-line`}>{resolvedAddress}</div>
        )}

        {config.phone.trim() && (
          <div className={`${typeScale.small} opacity-85`}>{config.phone.trim()}</div>
        )}

        {config.rfcOrTaxId.trim() && (
          <div className={`${typeScale.small} opacity-85`}>{config.rfcOrTaxId.trim()}</div>
        )}

        {config.headerExtraLine.trim() && (
          <div className={`${typeScale.small} opacity-85`}>{config.headerExtraLine.trim()}</div>
        )}

        {receipt.isPrecheck ? (
          <div className={`${typeScale.small} font-bold pt-1 tracking-wide border-t border-dotted border-black/50 mt-1`}>
            PRECUENTA · NO ES COMPROBANTE DE PAGO
          </div>
        ) : (
          config.customerTitle.trim() && (
            <div className={`${typeScale.small} font-semibold pt-1 tracking-wide`}>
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
        <div className={`flex justify-between ${typeScale.small} font-bold pb-0.5 border-b border-dotted border-black/40`}>
          <span>CANT / PRODUCTO</span>
          <span>IMPORTE</span>
        </div>
        {metadata.items.map((item, idx) => (
          <div key={`${item.productId}_${idx}`} className="space-y-0.5">
            <div className="flex justify-between gap-2 font-semibold">
              <span className="break-words">
                {item.qty}x {item.name}
              </span>
              <span className="shrink-0 tabular-nums">{formatCurrency(item.lineTotal)}</span>
            </div>
            {config.showItemModifiers && item.modifiers && item.modifiers.length > 0 && (
              <div className={`pl-3 ${typeScale.small} opacity-85 space-y-0.5`}>
                {item.modifiers.map((m, mIdx) => (
                  <div key={mIdx} className="flex justify-between gap-1">
                    <span>+ {m.optionName}</span>
                    {m.priceDelta > 0 && (
                      <span className="tabular-nums">+{formatCurrency(m.priceDelta * item.qty)}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
            {config.showItemNotes && item.note?.trim() && (
              <div className={`pl-3 ${typeScale.small} italic opacity-80`}>Nota: {item.note.trim()}</div>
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
            <div className="whitespace-pre-line opacity-85">{config.footerMessage.trim()}</div>
          )}

          {hasWifi && (
            <div className="my-1.5 py-1 px-2 border border-dashed border-black/70 text-center space-y-0.5">
              <div className="font-bold">WI-FI GRATIS</div>
              <div>Red: {config.wifiNetwork.trim()}</div>
              {config.wifiPassword.trim() && <div>Clave: {config.wifiPassword.trim()}</div>}
            </div>
          )}

          {config.socialHandle.trim() && (
            <div className="font-semibold">{config.socialHandle.trim()}</div>
          )}

          {qrDataUrl && (
            <div className="pt-1.5 flex flex-col items-center gap-1">
              <img
                src={qrDataUrl}
                alt={config.qrLabel.trim() || 'Código QR'}
                className="w-24 h-24 object-contain"
              />
              {config.qrLabel.trim() && (
                <div className="opacity-85">{config.qrLabel.trim()}</div>
              )}
            </div>
          )}

          {selfInvoiceInfo && (
            <div className="mt-2 pt-2 border-t border-dashed border-black/75 flex flex-col items-center gap-1">
              <div className="font-bold tracking-wide">AUTOFACTURA CFDI 4.0</div>
              <div className="opacity-90">
                Folio: <strong>{selfInvoiceInfo.code}</strong> · Ticket: <strong>{receipt.folio}</strong>
              </div>
              {selfInvoiceQrDataUrl && (
                <img
                  src={selfInvoiceQrDataUrl}
                  alt="QR de Autofactura CFDI 4.0"
                  className="w-24 h-24 object-contain"
                />
              )}
              <div className="opacity-80">Escanea para generar tu XML y PDF</div>
            </div>
          )}

          {config.showAppBrandFooter && (
            <div className="opacity-70 pt-0.5">{businessName} · POS &amp; Data</div>
          )}
        </div>
      )}
    </div>
  );
}
