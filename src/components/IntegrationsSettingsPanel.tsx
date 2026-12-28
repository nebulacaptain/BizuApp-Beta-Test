import { useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  FileCheck2,
  QrCode,
  Server,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import {
  DELIVERY_PLATFORM_META,
  SAT_REGIMEN_CATALOG,
  type DeliveryPlatform,
  type TerminalProvider,
} from '../types/bizu';
import type { AppPreferences } from '../utils/appPreferences';
import {
  checkProductionBridgeHealth,
  hasElectronDesktopBridge,
  loadProductionBridgeConfig,
  saveProductionBridgeConfig,
  type BridgeHealthResult,
  type ProductionBridgeConfig,
} from '../utils/productionBridge';

interface Props {
  preferences: AppPreferences;
  onPreferencesChange: (next: AppPreferences) => void;
  onOpenSelfInvoicePortal?: () => void;
}

const PLATFORMS: DeliveryPlatform[] = ['uber_eats', 'rappi', 'didi_food'];

export function IntegrationsSettingsPanel({
  preferences,
  onPreferencesChange,
  onOpenSelfInvoicePortal,
}: Props) {
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [bridgeConfig, setBridgeConfig] = useState<ProductionBridgeConfig>(() =>
    loadProductionBridgeConfig(),
  );
  const [bridgeHealth, setBridgeHealth] = useState<BridgeHealthResult | null>(null);
  const [bridgeChecking, setBridgeChecking] = useState(false);

  const updateBridge = (patch: Partial<ProductionBridgeConfig>) => {
    const saved = saveProductionBridgeConfig({ ...bridgeConfig, ...patch });
    setBridgeConfig(saved);
    flashSaved('Configuración de Puente Nativo guardada.');
  };

  const handleTestBridge = async () => {
    setBridgeChecking(true);
    try {
      const res = await checkProductionBridgeHealth(bridgeConfig);
      setBridgeHealth(res);
    } finally {
      setBridgeChecking(false);
    }
  };

  const flashSaved = (msg: string) => {
    setSavedNotice(msg);
    window.setTimeout(() => {
      setSavedNotice((prev) => (prev === msg ? null : prev));
    }, 2600);
  };

  const updatePac = (patch: Partial<AppPreferences['pacConfig']>) => {
    onPreferencesChange({
      ...preferences,
      pacConfig: { ...preferences.pacConfig, ...patch },
    });
    flashSaved('Configuración de PAC SAT guardada.');
  };

  const updateTerminal = (patch: Partial<AppPreferences['terminalConfig']>) => {
    onPreferencesChange({
      ...preferences,
      terminalConfig: { ...preferences.terminalConfig, ...patch },
    });
    flashSaved('Configuración de terminales bancarias guardada.');
  };

  const updateDeliveryPlatform = (
    platform: DeliveryPlatform,
    patch: Partial<AppPreferences['deliveryConfig']['platforms'][DeliveryPlatform]>,
  ) => {
    onPreferencesChange({
      ...preferences,
      deliveryConfig: {
        ...preferences.deliveryConfig,
        platforms: {
          ...preferences.deliveryConfig.platforms,
          [platform]: {
            ...preferences.deliveryConfig.platforms[platform],
            ...patch,
          },
        },
      },
    });
    flashSaved(`Ajustes de ${DELIVERY_PLATFORM_META[platform].label} guardados.`);
  };

  const webhookBaseUrl =
    typeof window !== 'undefined' && window.location.origin.startsWith('http')
      ? `${window.location.origin}/api/webhooks/delivery`
      : 'https://tu-dominio.com/api/webhooks/delivery';

  return (
    <div className="space-y-5">
      {savedNotice && (
        <div className="px-3.5 py-2.5 rounded-lg bg-[var(--status-ok-bg)] border border-[var(--status-ok-border)] text-[var(--status-ok)] text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {/* 1. PAC SAT CFDI 4.0 (Facturapi / Finkok) */}
      <section className="bizu-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-[var(--accent-primary)]" />
              <span>Facturación SAT CFDI 4.0 (PAC Facturapi) y Autofactura QR</span>
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Conecta tu API Key de Facturapi para timbrar CFDI 4.0 reales o usa el Modo Sandbox para probar XML, PDF y el portal /autofactura sin costo.
            </p>
          </div>
          {onOpenSelfInvoicePortal && (
            <button
              type="button"
              onClick={onOpenSelfInvoicePortal}
              className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
              <span>Probar /autofactura</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="space-y-1">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">Proveedor PAC</span>
            <select
              value={preferences.pacConfig.provider}
              onChange={(e) =>
                updatePac({ provider: e.target.value as 'facturapi' | 'finkok' })
              }
              className="bizu-input w-full px-3 py-2 text-xs rounded-lg"
            >
              <option value="facturapi">Facturapi (Recomendado México)</option>
              <option value="finkok">Finkok PAC</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">Entorno PAC</span>
            <select
              value={preferences.pacConfig.sandboxMode ? 'sandbox' : 'production'}
              onChange={(e) => updatePac({ sandboxMode: e.target.value === 'sandbox' })}
              className="bizu-input w-full px-3 py-2 text-xs font-bold rounded-lg"
            >
              <option value="sandbox">Modo Sandbox / Simulación</option>
              <option value="production">Producción SAT (Live API)</option>
            </select>
          </label>

          <div className="sm:col-span-2 p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] flex flex-col justify-center gap-1">
            <span className="text-[11px] font-bold text-[var(--text-primary)]">
              Llave secreta en servidor (FACTURAPI_SECRET_KEY)
            </span>
            <span className="text-[11px] text-[var(--text-muted)]">
              Por seguridad, la llave privada del PAC ya no se guarda en el navegador.{' '}
              <strong
                className={
                  bridgeHealth?.capabilities?.satPacProxyConfigured
                    ? 'text-[var(--status-ok)]'
                    : 'text-[var(--accent-secondary)]'
                }
              >
                {bridgeHealth?.capabilities?.satPacProxyConfigured
                  ? 'Configurada en servidor ✓'
                  : 'Pendiente en entorno del servidor'}
              </strong>
            </span>
          </div>
        </div>

        {/* Emisor fiscal */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-2 border-t border-[var(--border-subtle)]">
          <label className="sm:col-span-3 space-y-1">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">RFC Emisor</span>
            <input
              type="text"
              maxLength={13}
              value={preferences.cfdiIssuerRfc}
              onChange={(e) =>
                onPreferencesChange({
                  ...preferences,
                  cfdiIssuerRfc: e.target.value.toUpperCase().replace(/[^A-Z0-9&Ñ]/g, ''),
                })
              }
              placeholder="XAXX010101000"
              className="bizu-input w-full px-3 py-2 text-xs font-mono-num rounded-lg"
            />
          </label>
          <label className="sm:col-span-4 space-y-1">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">Razón Social Emisor</span>
            <input
              type="text"
              value={preferences.cfdiIssuerName}
              onChange={(e) =>
                onPreferencesChange({
                  ...preferences,
                  cfdiIssuerName: e.target.value.toUpperCase(),
                })
              }
              placeholder="NOMBRE EN CONSTANCIA SAT"
              className="bizu-input w-full px-3 py-2 text-xs rounded-lg"
            />
          </label>
          <label className="sm:col-span-3 space-y-1">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">Régimen Fiscal</span>
            <select
              value={preferences.cfdiIssuerRegimen}
              onChange={(e) =>
                onPreferencesChange({ ...preferences, cfdiIssuerRegimen: e.target.value })
              }
              className="bizu-input w-full px-3 py-2 text-xs rounded-lg"
            >
              {SAT_REGIMEN_CATALOG.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
          <label className="sm:col-span-2 space-y-1">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">CP Expedición</span>
            <input
              type="text"
              maxLength={5}
              value={preferences.cfdiIssuerCp}
              onChange={(e) =>
                onPreferencesChange({
                  ...preferences,
                  cfdiIssuerCp: e.target.value.replace(/[^0-9]/g, ''),
                })
              }
              placeholder="06600"
              className="bizu-input w-full px-3 py-2 text-xs font-mono-num rounded-lg"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <label className="sm:col-span-6 flex items-center gap-2.5 p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] cursor-pointer">
            <input
              type="checkbox"
              checked={preferences.pacConfig.enableTicketSelfInvoiceQr}
              onChange={(e) => updatePac({ enableTicketSelfInvoiceQr: e.target.checked })}
              className="w-4 h-4 accent-[var(--accent-primary)]"
            />
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Imprimir Folio y Código QR de Autofactura (/autofactura) en todos los tickets cobrados
            </span>
          </label>

          <label className="sm:col-span-6 space-y-1">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              URL pública opcional para QR (vacío = usa dominio actual)
            </span>
            <input
              type="url"
              value={preferences.pacConfig.publicPortalBaseUrl}
              onChange={(e) => updatePac({ publicPortalBaseUrl: e.target.value })}
              placeholder="https://mi-restaurante.com"
              className="bizu-input w-full px-3 py-2 text-xs rounded-lg"
            />
          </label>
        </div>
      </section>

      {/* 2. TERMINALES BANCARIAS (MERCADO PAGO POINT & CLIP) */}
      <section className="bizu-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="font-display text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-[var(--accent-secondary)]" />
            <span>Terminales Bancarias (Mercado Pago Point y Clip)</span>
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Envía el monto exacto desde el POS a tu terminal y guarda automáticamente el número de autorización en el ticket y corte.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              Terminal predeterminada al cobrar con Tarjeta
            </span>
            <select
              value={preferences.terminalConfig.defaultProvider}
              onChange={(e) =>
                updateTerminal({ defaultProvider: e.target.value as TerminalProvider })
              }
              className="bizu-input w-full px-3 py-2 text-xs font-bold rounded-lg"
            >
              <option value="none">Manual (seleccionar en POS)</option>
              <option value="mercado_pago_point">Mercado Pago Point</option>
              <option value="clip">Clip Terminal</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              Modo de Operación de Terminales
            </span>
            <select
              value={preferences.terminalConfig.sandboxMode ? 'sandbox' : 'production'}
              onChange={(e) => updateTerminal({ sandboxMode: e.target.value === 'sandbox' })}
              className="bizu-input w-full px-3 py-2 text-xs font-bold rounded-lg"
            >
              <option value="sandbox">Modo Sandbox / Simulador (Pruebas inmediatas)</option>
              <option value="production">Producción (API Real MP Point / Clip)</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-[var(--border-subtle)]">
          {/* Mercado Pago Point */}
          <div className="p-4 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[var(--text-primary)]">Mercado Pago Point</span>
              <span className="text-[10px] font-mono-num text-[var(--accent-secondary)]">
                Point Integration API
              </span>
            </div>
            <div className="text-[11px] text-[var(--text-muted)] px-2.5 py-2 rounded-lg bg-[var(--bg-canvas)]/50 border border-[var(--border-subtle)]">
              Token privado en servidor: <code>MP_ACCESS_TOKEN</code>{' '}
              <strong
                className={
                  bridgeHealth?.capabilities?.mpTerminalConfigured
                    ? 'text-[var(--status-ok)]'
                    : 'text-[var(--accent-secondary)]'
                }
              >
                {bridgeHealth?.capabilities?.mpTerminalConfigured ? '✓ Listo' : '· Pendiente'}
              </strong>
            </div>
            <input
              type="text"
              value={preferences.terminalConfig.mercadoPagoDeviceId}
              onChange={(e) => updateTerminal({ mercadoPagoDeviceId: e.target.value })}
              placeholder="Device ID de la terminal (ej. PAX_A910__SMARTPOS...)"
              className="bizu-input w-full px-3 py-2 text-xs font-mono-num rounded-lg"
            />
          </div>

          {/* Clip */}
          <div className="p-4 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[var(--text-primary)]">Clip Terminal</span>
              <span className="text-[10px] font-mono-num text-[var(--accent-primary)]">
                Clip Payment Request API
              </span>
            </div>
            <div className="text-[11px] text-[var(--text-muted)] px-2.5 py-2 rounded-lg bg-[var(--bg-canvas)]/50 border border-[var(--border-subtle)]">
              Llave privada en servidor: <code>CLIP_API_KEY</code>{' '}
              <strong
                className={
                  bridgeHealth?.capabilities?.clipTerminalConfigured
                    ? 'text-[var(--status-ok)]'
                    : 'text-[var(--accent-secondary)]'
                }
              >
                {bridgeHealth?.capabilities?.clipTerminalConfigured ? '✓ Listo' : '· Pendiente'}
              </strong>
            </div>
            <input
              type="text"
              value={preferences.terminalConfig.clipTerminalSerial}
              onChange={(e) => updateTerminal({ clipTerminalSerial: e.target.value })}
              placeholder="Correo asignado o Serial de terminal Clip"
              className="bizu-input w-full px-3 py-2 text-xs font-mono-num rounded-lg"
            />
          </div>
        </div>
      </section>

      {/* 3. APPS DE DELIVERY (UBER EATS / RAPPI / DIDI FOOD) */}
      <section className="bizu-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Truck className="w-4 h-4 text-[var(--status-ok)]" />
              <span>Apps de Delivery (Uber Eats · Rappi · DiDi Food)</span>
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Define comisiones por plataforma y credenciales webhook para recibir órdenes en el Hub de Delivery.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-md bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--status-ok)]" />
            Webhook: <span className="font-mono-num">{webhookBaseUrl}</span>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex items-center gap-2.5 p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] cursor-pointer">
            <input
              type="checkbox"
              checked={preferences.deliveryConfig.sandboxMode}
              onChange={(e) =>
                onPreferencesChange({
                  ...preferences,
                  deliveryConfig: {
                    ...preferences.deliveryConfig,
                    sandboxMode: e.target.checked,
                  },
                })
              }
              className="w-4 h-4 accent-[var(--accent-primary)]"
            />
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Activar Simulador Sandbox de pedidos entrantes
            </span>
          </label>
          <label className="flex items-center gap-2.5 p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] cursor-pointer">
            <input
              type="checkbox"
              checked={preferences.deliveryConfig.autoRegisterInCutOnAccept}
              onChange={(e) =>
                onPreferencesChange({
                  ...preferences,
                  deliveryConfig: {
                    ...preferences.deliveryConfig,
                    autoRegisterInCutOnAccept: e.target.checked,
                  },
                })
              }
              className="w-4 h-4 accent-[var(--accent-primary)]"
            />
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Registrar venta automáticamente en el corte del día al aceptar
            </span>
          </label>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {PLATFORMS.map((p) => {
            const meta = DELIVERY_PLATFORM_META[p];
            const cfg = preferences.deliveryConfig.platforms[p];
            return (
              <div
                key={p}
                className="p-3.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: meta.accentColor }}
                    />
                    <span className="text-xs font-bold text-[var(--text-primary)]">{meta.label}</span>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cfg.enabled}
                      onChange={(e) => updateDeliveryPlatform(p, { enabled: e.target.checked })}
                      className="accent-[var(--accent-primary)]"
                    />
                    <span>Activa</span>
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-[11px] text-[var(--text-muted)]">Comisión de app (%)</span>
                  <input
                    type="number"
                    min="0"
                    max="60"
                    step="0.5"
                    value={cfg.commissionPercent}
                    onChange={(e) =>
                      updateDeliveryPlatform(p, {
                        commissionPercent: Math.max(0, Math.min(60, parseFloat(e.target.value) || 0)),
                      })
                    }
                    className="bizu-input w-full px-2.5 py-1.5 text-xs font-mono-num font-bold rounded-md"
                  />
                </label>

                <input
                  type="text"
                  value={cfg.storeId}
                  onChange={(e) => updateDeliveryPlatform(p, { storeId: e.target.value })}
                  placeholder={`Store ID ${meta.shortLabel}`}
                  className="bizu-input w-full px-2.5 py-1.5 text-xs font-mono-num rounded-md"
                />
                <div className="text-[10px] text-[var(--text-muted)] px-2.5 py-1.5 rounded-md bg-[var(--bg-canvas)]/50 border border-[var(--border-subtle)]">
                  Firma HMAC en servidor: <code>DELIVERY_WEBHOOK_SECRET</code>{' '}
                  <strong
                    className={
                      bridgeHealth?.capabilities?.deliveryWebhookSecretConfigured
                        ? 'text-[var(--status-ok)]'
                        : 'text-[var(--accent-secondary)]'
                    }
                  >
                    {bridgeHealth?.capabilities?.deliveryWebhookSecretConfigured
                      ? '✓ Activa'
                      : '· Pendiente'}
                  </strong>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. Puente Nativo de Escritorio y Backend de Producción */}
      <section className="bizu-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Server className="w-4 h-4 text-[var(--accent-primary)]" />
              <span>Puente Nativo de Escritorio y Backend de Producción</span>
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Conecta la aplicación web con el servidor local (npm run bridge) o la app de escritorio Electron para impresión térmica ESC/POS silenciosa, apertura de cajón RJ11, timbrado SAT seguro y webhooks reales de delivery.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={bridgeConfig.enabled}
              onChange={(e) => updateBridge({ enabled: e.target.checked })}
              className="accent-[var(--accent-primary)]"
            />
            <span>Activar puente HTTP</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-6">
            <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
              URL del servidor puente local o producción
            </label>
            <input
              type="url"
              value={bridgeConfig.baseUrl}
              onChange={(e) => updateBridge({ baseUrl: e.target.value })}
              placeholder="http://127.0.0.1:41736"
              className="bizu-input w-full px-3 py-2 text-xs font-mono-num rounded-lg"
            />
          </div>
          <div className="sm:col-span-4">
            <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
              Token local (POSDATA_BRIDGE_TOKEN)
            </label>
            <input
              type="password"
              value={bridgeConfig.authToken}
              onChange={(e) => updateBridge({ authToken: e.target.value })}
              placeholder="Obligatorio si no usas sesión Firebase"
              className="bizu-input w-full px-3 py-2 text-xs font-mono-num rounded-lg"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="button"
              onClick={() => void handleTestBridge()}
              disabled={bridgeChecking}
              className="bizu-btn-secondary w-full px-3 py-2 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50"
            >
              {bridgeChecking ? 'Probando...' : 'Probar puente'}
            </button>
          </div>
        </div>

        <div className="text-xs text-[var(--text-secondary)] bg-[var(--bg-subtle)] rounded-lg p-3 space-y-1">
          <div>
            <strong>Modo detectado:</strong>{' '}
            {hasElectronDesktopBridge()
              ? 'Escritorio nativo Electron (impresión ESC/POS RAW USB y TCP LAN integrados).'
              : 'Navegador web / PWA (consume /api/* del servidor seguro o el puente local npm run bridge).'}
          </div>
          {bridgeHealth && (
            <div
              className={
                bridgeHealth.ok
                  ? 'text-[var(--status-ok)] font-medium'
                  : 'text-[var(--status-danger)] font-medium'
              }
            >
              {bridgeHealth.ok
                ? `Conexión verificada (${bridgeHealth.mode === 'electron' ? 'Electron IPC' : `Servidor HTTP v${bridgeHealth.version || '1.0.3'}`}) · SAT: ${bridgeHealth.capabilities?.satPacProxyConfigured ? 'OK' : 'Pendiente'}, Terminales: ${bridgeHealth.capabilities?.terminalProxyConfigured ? 'OK' : 'Pendiente'}, Delivery HMAC: ${bridgeHealth.capabilities?.deliveryWebhookSecretConfigured ? 'OK' : 'Pendiente'}.`
                : bridgeHealth.error}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
