/**
 * Cliente para el Puente Nativo (Electron IPC o Servidor POSData /api/*).
 * Adjunta automáticamente el token ID de Firebase del usuario verificado (o X-POSData-Token
 * para el puente local) para nunca exponer llaves de PAC, terminales o webhooks en el navegador.
 */

import { auth } from '../firebase';

const STORAGE_KEY = 'posdata_production_bridge_config_v1';

export interface ProductionBridgeConfig {
  enabled: boolean;
  baseUrl: string;
  authToken: string;
}

export interface BridgeHealthResult {
  ok: boolean;
  mode: 'electron' | 'http_bridge' | 'browser_only';
  version?: string;
  capabilities?: {
    escPosLanPrint: boolean;
    cashDrawerKick: boolean;
    satPacProxyConfigured: boolean;
    mpTerminalConfigured?: boolean;
    clipTerminalConfigured?: boolean;
    deliveryWebhookSecretConfigured: boolean;
    terminalProxyConfigured: boolean;
    autofacturaHmacConfigured?: boolean;
    suggestionsEmailConfigured?: boolean;
    suggestionsEmailProvider?: string;
  };
  error?: string;
}

export const DEFAULT_BRIDGE_CONFIG: ProductionBridgeConfig = {
  enabled: false,
  baseUrl: 'http://127.0.0.1:41736',
  authToken: '',
};

export function loadProductionBridgeConfig(): ProductionBridgeConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_BRIDGE_CONFIG };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_BRIDGE_CONFIG };
    const parsed = JSON.parse(raw) as Partial<ProductionBridgeConfig>;
    return {
      enabled: Boolean(parsed.enabled),
      baseUrl:
        typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim()
          ? parsed.baseUrl.trim().replace(/\/+$/, '')
          : DEFAULT_BRIDGE_CONFIG.baseUrl,
      authToken: typeof parsed.authToken === 'string' ? parsed.authToken.trim() : '',
    };
  } catch {
    return { ...DEFAULT_BRIDGE_CONFIG };
  }
}

export function saveProductionBridgeConfig(next: ProductionBridgeConfig): ProductionBridgeConfig {
  const clean: ProductionBridgeConfig = {
    enabled: Boolean(next.enabled),
    baseUrl: (next.baseUrl || DEFAULT_BRIDGE_CONFIG.baseUrl).trim().replace(/\/+$/, ''),
    authToken: (next.authToken || '').trim(),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // ignore storage quota errors
    }
  }
  return clean;
}

export function hasElectronDesktopBridge(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as {
    posdataDesktop?: { isDesktop?: boolean };
    bizuDesktop?: { isDesktop?: boolean };
  };
  return Boolean(win.posdataDesktop?.isDesktop || win.bizuDesktop?.isDesktop);
}

/**
 * Resolves the API base URL:
 * - For local hardware operations (LAN printing/drawer), requires the local bridge explicitly.
 * - For server APIs (SAT/Terminals/Autofactura/Health), uses configured bridge if enabled or same-origin HTTPS.
 */
export function resolveApiBaseUrl(options?: { requireLocalBridge?: boolean }): string | null {
  const cfg = loadProductionBridgeConfig();
  if (cfg.enabled && cfg.baseUrl) {
    return cfg.baseUrl.replace(/\/+$/, '');
  }
  if (options?.requireLocalBridge) {
    return null;
  }
  if (typeof window !== 'undefined' && window.location.origin.startsWith('http')) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return null;
}

async function buildApiHeaders(includeAuth: boolean): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (!includeAuth) return headers;

  const cfg = loadProductionBridgeConfig();
  if (cfg.authToken) {
    headers['X-POSData-Token'] = cfg.authToken;
  }
  try {
    const idToken = await auth.currentUser?.getIdToken();
    if (idToken) {
      headers.Authorization = `Bearer ${idToken}`;
    }
  } catch {
    // caller may still authenticate via X-POSData-Token on local bridge
  }
  return headers;
}

export async function checkProductionBridgeHealth(
  config: ProductionBridgeConfig,
): Promise<BridgeHealthResult> {
  if (hasElectronDesktopBridge()) {
    return {
      ok: true,
      mode: 'electron',
      version: '1.0.3',
      capabilities: {
        escPosLanPrint: true,
        cashDrawerKick: true,
        satPacProxyConfigured: false,
        deliveryWebhookSecretConfigured: false,
        terminalProxyConfigured: false,
      },
    };
  }

  const baseUrl = config.enabled && config.baseUrl
    ? config.baseUrl.replace(/\/+$/, '')
    : resolveApiBaseUrl();

  if (!baseUrl) {
    return { ok: false, mode: 'browser_only', error: 'Configura la URL del servidor o puente local.' };
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(`${baseUrl}/api/health`, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        ok: false,
        mode: 'http_bridge',
        error: `El servidor respondió HTTP ${res.status}.`,
      };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      version?: string;
      capabilities?: BridgeHealthResult['capabilities'];
    };
    return {
      ok: Boolean(data.ok),
      mode: 'http_bridge',
      version: data.version,
      capabilities: data.capabilities,
    };
  } catch {
    return {
      ok: false,
      mode: 'browser_only',
      error:
        'No se detectó el servidor backend ni el puente local. Ejecuta "npm run bridge" en tu PC o usa el servidor publicado.',
    };
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function dispatchEscPosViaBridge(params: {
  host: string;
  port?: number;
  bytesBase64: string;
}): Promise<{ ok: boolean; error?: string }> {
  const baseUrl = resolveApiBaseUrl({ requireLocalBridge: true });
  if (!baseUrl) {
    return { ok: false, error: 'El puente HTTP local está desactivado en Configuración.' };
  }
  try {
    const res = await fetch(`${baseUrl}/api/bridge/print-escpos`, {
      method: 'POST',
      headers: await buildApiHeaders(true),
      body: JSON.stringify({
        host: params.host,
        port: params.port ?? 9100,
        bytesBase64: params.bytesBase64,
      }),
    });
    return (await res.json()) as { ok: boolean; error?: string };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'No se pudo conectar al puente local.',
    };
  }
}

export async function openCashDrawerViaBridge(params: {
  host: string;
  port?: number;
}): Promise<{ ok: boolean; error?: string }> {
  const baseUrl = resolveApiBaseUrl({ requireLocalBridge: true });
  if (!baseUrl) {
    return { ok: false, error: 'El puente HTTP local está desactivado en Configuración.' };
  }
  try {
    const res = await fetch(`${baseUrl}/api/bridge/open-drawer`, {
      method: 'POST',
      headers: await buildApiHeaders(true),
      body: JSON.stringify({
        host: params.host,
        port: params.port ?? 9100,
      }),
    });
    return (await res.json()) as { ok: boolean; error?: string };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : 'No se pudo conectar al puente local para abrir cajón.',
    };
  }
}

export async function stampCfdiViaBridge(
  facturapiPayload: Record<string, unknown>,
): Promise<{
  ok: boolean;
  data?: { id?: string; uuid?: string; message?: string };
  error?: string;
}> {
  const baseUrl = resolveApiBaseUrl();
  if (!baseUrl) {
    return { ok: false, error: 'No hay servidor backend disponible para timbrado SAT.' };
  }
  try {
    const res = await fetch(`${baseUrl}/api/sat/stamp-cfdi`, {
      method: 'POST',
      headers: await buildApiHeaders(true),
      body: JSON.stringify(facturapiPayload),
    });
    return (await res.json()) as {
      ok: boolean;
      data?: { id?: string; uuid?: string; message?: string };
      error?: string;
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error al conectar con el servidor SAT.',
    };
  }
}

export async function stampAutofacturaViaServer(payload: {
  ticketFolio: string;
  date: string;
  total: number;
  verificationCode: string;
  receiver: {
    rfc: string;
    razonSocial: string;
    regimenFiscal: string;
    codigoPostal: string;
    usoCfdi: string;
    email?: string;
  };
  payment: {
    formaPago: string;
    metodoPago: 'PUE' | 'PPD';
  };
  productKeySat?: string;
  unitKeySat?: string;
  taxRatePercent?: number;
  description?: string;
}): Promise<{
  ok: boolean;
  data?: { id?: string; uuid?: string; message?: string };
  error?: string;
}> {
  const baseUrl = resolveApiBaseUrl();
  if (!baseUrl) {
    return { ok: false, error: 'No hay servidor backend disponible para autofactura.' };
  }
  try {
    const res = await fetch(`${baseUrl}/api/autofactura/stamp`, {
      method: 'POST',
      headers: await buildApiHeaders(false),
      body: JSON.stringify(payload),
    });
    return (await res.json()) as {
      ok: boolean;
      data?: { id?: string; uuid?: string; message?: string };
      error?: string;
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error al conectar con el servidor de autofactura.',
    };
  }
}

export async function dispatchTerminalPaymentViaBridge(payload: {
  provider: 'mercado_pago_point' | 'clip';
  amount: number;
  folio: string;
  description: string;
  deviceId?: string;
  terminalSerial?: string;
}): Promise<{
  ok: boolean;
  authorizationCode?: string;
  terminalReference?: string;
  error?: string;
}> {
  const baseUrl = resolveApiBaseUrl();
  if (!baseUrl) {
    return { ok: false, error: 'No hay servidor backend disponible para terminales bancarias.' };
  }
  try {
    const res = await fetch(`${baseUrl}/api/terminals/payment-intent`, {
      method: 'POST',
      headers: await buildApiHeaders(true),
      body: JSON.stringify(payload),
    });
    return (await res.json()) as {
      ok: boolean;
      authorizationCode?: string;
      terminalReference?: string;
      error?: string;
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Error al conectar con el servidor de terminales bancarias.',
    };
  }
}

export async function notifyCreatorSuggestionViaBridge(payload: {
  suggestionId: string;
  category: string;
  subject: string;
  message: string;
  senderName: string;
  senderEmail: string;
  branchName: string;
  appVersion: string;
  platformInfo: string;
}): Promise<{
  ok: boolean;
  delivered: boolean;
  configured: boolean;
  provider?: string;
  error?: string;
}> {
  const baseUrl = resolveApiBaseUrl();
  if (!baseUrl) {
    return { ok: false, delivered: false, configured: false };
  }
  const controller = new AbortController();
  const timeout = typeof window !== 'undefined' ? window.setTimeout(() => controller.abort(), 6000) : null;
  try {
    const res = await fetch(`${baseUrl}/api/suggestions/notify`, {
      method: 'POST',
      headers: await buildApiHeaders(true),
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      return { ok: false, delivered: false, configured: false };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      delivered?: boolean;
      configured?: boolean;
      provider?: string;
      error?: string;
    };
    return {
      ok: Boolean(data.ok),
      delivered: Boolean(data.delivered),
      configured: Boolean(data.configured),
      provider: data.provider,
      error: data.error,
    };
  } catch {
    return { ok: false, delivered: false, configured: false };
  } finally {
    if (timeout !== null && typeof window !== 'undefined') {
      window.clearTimeout(timeout);
    }
  }
}

