/**
 * Cliente para el Puente Nativo (Electron IPC o Servidor Local POSData Bridge).
 * Permite detectar si la app corre con impresión térmica silenciosa nativa,
 * probar la conexión contra /api/health y despachar bytes ESC/POS o apertura de cajón.
 */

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
    deliveryWebhookSecretConfigured: boolean;
    terminalProxyConfigured: boolean;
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
      baseUrl: typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim()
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
  return Boolean((window as unknown as { bizuDesktop?: { isDesktop?: boolean } }).bizuDesktop?.isDesktop);
}

export async function checkProductionBridgeHealth(
  config: ProductionBridgeConfig,
): Promise<BridgeHealthResult> {
  if (hasElectronDesktopBridge()) {
    return {
      ok: true,
      mode: 'electron',
      version: '1.2.0',
      capabilities: {
        escPosLanPrint: true,
        cashDrawerKick: true,
        satPacProxyConfigured: false,
        deliveryWebhookSecretConfigured: false,
        terminalProxyConfigured: false,
      },
    };
  }

  if (!config.baseUrl) {
    return { ok: false, mode: 'browser_only', error: 'Configura la URL del puente local o servidor.' };
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(`${config.baseUrl.replace(/\/+$/, '')}/api/health`, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        ok: false,
        mode: 'http_bridge',
        error: `El puente respondió HTTP ${res.status}.`,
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
      error: 'No se detectó el puente local en ejecución. Ejecuta "npm run bridge" en tu PC o servidor.',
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
  const cfg = loadProductionBridgeConfig();
  if (!cfg.enabled) {
    return { ok: false, error: 'El puente HTTP de producción está desactivado en Configuración.' };
  }
  try {
    const res = await fetch(`${cfg.baseUrl}/api/bridge/print-escpos`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(cfg.authToken ? { 'X-POSData-Token': cfg.authToken } : {}),
      },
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
  const cfg = loadProductionBridgeConfig();
  if (!cfg.enabled) {
    return { ok: false, error: 'El puente HTTP de producción está desactivado.' };
  }
  try {
    const res = await fetch(`${cfg.baseUrl}/api/bridge/open-drawer`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(cfg.authToken ? { 'X-POSData-Token': cfg.authToken } : {}),
      },
      body: JSON.stringify({
        host: params.host,
        port: params.port ?? 9100,
      }),
    });
    return (await res.json()) as { ok: boolean; error?: string };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'No se pudo conectar al puente local para abrir cajón.',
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
  const cfg = loadProductionBridgeConfig();
  if (!cfg.enabled) {
    return { ok: false, error: 'Puente HTTP desactivado.' };
  }
  try {
    const res = await fetch(`${cfg.baseUrl}/api/sat/stamp-cfdi`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(cfg.authToken ? { 'X-POSData-Token': cfg.authToken } : {}),
      },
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
      error: err instanceof Error ? err.message : 'Error al conectar con el puente SAT.',
    };
  }
}
