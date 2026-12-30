import type React from 'react';
import {
  parsePrepTicketItems,
  type PrepTicketRecord,
  type TicketWidth,
} from '../types/bizu';
import type { TicketCustomization } from '../utils/appPreferences';

interface KitchenPrepTicketProps {
  ticket: PrepTicketRecord;
  branchName: string;
  businessName: string;
  width: TicketWidth;
  ticketConfig?: TicketCustomization;
  isPrintMount?: boolean;
}

export function KitchenPrepTicket({
  ticket,
  branchName,
  businessName,
  width,
  ticketConfig,
  isPrintMount = false,
}: KitchenPrepTicketProps) {
  const items = parsePrepTicketItems(ticket.itemsJson);
  const widthClass =
    width === '58mm'
      ? isPrintMount
        ? 'ticket-58mm text-[11px]'
        : 'w-[58mm] text-[11px]'
      : isPrintMount
        ? 'ticket-80mm text-[12px]'
        : 'w-[80mm] text-[12px]';

  const printCalibrationStyle = isPrintMount
    ? ({
        '--ticket-print-width-80': `${ticketConfig?.printableWidthMm80 ?? 70}mm`,
        '--ticket-print-width-58': `${ticketConfig?.printableWidthMm58 ?? 48}mm`,
        '--ticket-print-offset-x': `${ticketConfig?.printOffsetXMm ?? 0}mm`,
      } as React.CSSProperties)
    : undefined;

  return (
    <div
      style={printCalibrationStyle}
      className={`bizu-thermal-ticket ${
        isPrintMount
          ? `hidden print-only-ticket ${widthClass}`
          : `${widthClass} mx-auto border border-neutral-300 shadow-sm rounded p-2.5`
      } bg-white text-black font-mono leading-snug`}
    >
      <div className="text-center border-b-2 border-dashed border-black pb-1.5 mb-2">
        <div className="text-[10px] uppercase tracking-widest font-bold">
          COMANDA DE PREPARACIÓN
        </div>
        <div className="text-base font-black uppercase tracking-wide mt-0.5">
          {ticket.station || 'GENERAL'}
        </div>
        <div className="text-[10px] mt-0.5">
          {businessName} · {branchName}
        </div>
      </div>

      <div className="space-y-0.5 border-b border-dashed border-black pb-2 mb-2 text-[11px]">
        <div className="flex justify-between gap-2">
          <span className="font-bold">FOLIO: {ticket.folio}</span>
          <span>{ticket.createdTime}</span>
        </div>
        <div className="text-sm font-black uppercase">
          ORDEN: {ticket.accountName}
        </div>
        {ticket.customerName && (
          <div>Cliente: {ticket.customerName}</div>
        )}
      </div>

      <div className="space-y-2 border-b-2 border-dashed border-black pb-2 mb-2">
        {items.map((it, idx) => (
          <div key={idx} className="border-b border-dotted border-neutral-400 pb-1.5 last:border-b-0 last:pb-0">
            <div className="flex items-start gap-2">
              <span className="text-base font-black leading-none shrink-0">
                {it.qty}x
              </span>
              <span className="text-sm font-extrabold uppercase leading-tight">
                {it.name}
              </span>
            </div>
            {it.modifiersSummary && (
              <div className="pl-6 text-[11px] font-bold mt-0.5">
                » {it.modifiersSummary}
              </div>
            )}
            {it.note && (
              <div className="pl-6 text-[11px] italic mt-0.5">
                Nota: {it.note}
              </div>
            )}
          </div>
        ))}
      </div>

      {ticket.notes && (
        <div className="border-b border-dashed border-black pb-2 mb-2">
          <div className="text-[10px] font-bold uppercase">INSTRUCCIONES:</div>
          <div className="text-xs font-bold">{ticket.notes}</div>
        </div>
      )}

      <div className="text-center text-[10px] uppercase tracking-wider pt-1">
        *** SIN PRECIOS · SOLO PRODUCCIÓN ***
      </div>
    </div>
  );
}
