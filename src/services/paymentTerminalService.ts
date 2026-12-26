import type { PaymentTerminalConfig, TerminalProvider } from '../types/bizu';
import { dispatchTerminalPaymentViaBridge } from '../utils/productionBridge';

export type TerminalStage =
  | 'idle'
  | 'sending'
  | 'waiting_card'
  | 'approved'
  | 'declined'
  | 'error';

export interface TerminalChargeRequest {
  provider: Exclude<TerminalProvider, 'none'>;
  amount: number;
  folio: string;
  description: string;
}

export interface TerminalChargeResult {
  approved: boolean;
  mode: 'sandbox' | 'production';
  provider: Exclude<TerminalProvider, 'none'>;
  authorizationCode: string;
  terminalReference: string;
  cardBrand: string;
  cardLast4: string;
  detailLabel: string;
  message: string;
}

function randomDigits(len: number): string {
  let out = '';
  for (let i = 0; i < len; i += 1) {
    out += Math.floor(Math.random() * 10);
  }
  return out;
}

/**
 * Dispatches an exact card charge amount to Mercado Pago Point or Clip Terminal.
 * - Production mode always routes through /api/terminals/payment-intent so API secrets stay server-side.
 * - Sandbox mode simulates terminal handshakes (sending -> waiting card -> approved) with auth code.
 */
export async function dispatchTerminalPayment(
  req: TerminalChargeRequest,
  config: PaymentTerminalConfig,
  onStageChange?: (stage: TerminalStage, statusText: string) => void,
): Promise<TerminalChargeResult> {
  const amount = Math.round(req.amount * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('El monto a cobrar en terminal debe ser mayor a $0.00.');
  }

  const providerLabel = req.provider === 'mercado_pago_point' ? 'MP Point' : 'Clip';

  if (!config.sandboxMode) {
    onStageChange?.('sending', `Enviando $${amount.toFixed(2)} a terminal ${providerLabel} vía servidor...`);
    const bridgeRes = await dispatchTerminalPaymentViaBridge({
      provider: req.provider,
      amount,
      folio: req.folio,
      description: req.description,
      ...(req.provider === 'mercado_pago_point'
        ? { deviceId: config.mercadoPagoDeviceId.trim() }
        : { terminalSerial: config.clipTerminalSerial.trim() }),
    });
    if (!bridgeRes.ok) {
      throw new Error(
        bridgeRes.error ||
          `No se pudo procesar el cobro con ${providerLabel}. Verifica las llaves en el servidor o activa Modo Sandbox.`,
      );
    }
    const authCode = (bridgeRes.authorizationCode || 'OK').toUpperCase();
    const ref = bridgeRes.terminalReference || authCode;
    onStageChange?.('approved', `Pago aprobado · Auth ${authCode}`);
    return {
      approved: true,
      mode: 'production',
      provider: req.provider,
      authorizationCode: authCode,
      terminalReference: ref,
      cardBrand: 'TARJETA',
      cardLast4: '****',
      detailLabel: `${providerLabel} · Auth ${authCode}`,
      message: `Cobro enviado y confirmado vía servidor en ${providerLabel} (${authCode}).`,
    };
  }

  // Interactive Sandbox / Simulation Flow
  onStageChange?.('sending', `[Sandbox] Conectando con ${providerLabel}...`);
  await new Promise((r) => window.setTimeout(r, 450));
  onStageChange?.(
    'waiting_card',
    `[Sandbox] Monto $${amount.toFixed(2)} en pantalla de ${providerLabel} · Leyendo chip/NFC...`,
  );
  await new Promise((r) => window.setTimeout(r, 700));

  const brands = ['VISA', 'MASTERCARD', 'AMEX'];
  const cardBrand = brands[Math.floor(Math.random() * brands.length)];
  const cardLast4 = randomDigits(4);
  const authCode = randomDigits(6);
  const terminalRef = `${req.provider === 'mercado_pago_point' ? 'MPP' : 'CLP'}-${randomDigits(8)}`;

  onStageChange?.('approved', `Aprobado (${cardBrand} ••••${cardLast4}) · Auth #${authCode}`);

  return {
    approved: true,
    mode: 'sandbox',
    provider: req.provider,
    authorizationCode: authCode,
    terminalReference: terminalRef,
    cardBrand,
    cardLast4,
    detailLabel: `${providerLabel} · ${cardBrand} ${cardLast4} · Auth ${authCode}`,
    message: `[Sandbox] Pago aprobado en ${providerLabel} · ${cardBrand} ••••${cardLast4} · Auth #${authCode}`,
  };
}
