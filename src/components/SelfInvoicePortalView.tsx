import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileCode2,
  FileText,
  Receipt,
  ShieldCheck,
} from 'lucide-react';
import {
  SAT_FORMA_PAGO_CATALOG,
  SAT_REGIMEN_CATALOG,
  SAT_USO_CFDI_CATALOG,
  type PacIntegrationConfig,
} from '../types/bizu';
import {
  buildCfdi40Xml,
  buildCfdiPrintableHtml,
  generateSelfInvoiceCode,
  stampCfdiInvoice,
  triggerDownloadTextFile,
  validateCfdi40Data,
  type CfdiStampResponse,
} from '../services/pacService';
import { stampAutofacturaViaServer } from '../utils/productionBridge';
import { DEFAULT_PAC_CONFIG } from '../utils/appPreferences';
import { formatCurrency, getTodayIsoDate } from '../utils/calculations';

interface Props {
  pacConfig?: PacIntegrationConfig;
  defaultIssuer?: {
    rfc: string;
    name: string;
    regimen: string;
    cp: string;
    businessName: string;
  };
  onExitPortal?: () => void;
}

export function SelfInvoicePortalView({ pacConfig, defaultIssuer, onExitPortal }: Props) {
  const initialParams = useMemo(() => {
    if (typeof window === 'undefined') {
      return {
        folio: '',
        total: '',
        date: getTodayIsoDate(),
        code: '',
        branch: '',
        biz: defaultIssuer?.businessName || 'POS & Data',
        irfc: defaultIssuer?.rfc || '',
        iname: defaultIssuer?.name || '',
        ireg: defaultIssuer?.regimen || '626',
        icp: defaultIssuer?.cp || '06600',
      };
    }
    const sp = new URLSearchParams(window.location.search);
    return {
      folio: (sp.get('folio') || '').trim().toUpperCase(),
      total: (sp.get('total') || '').trim(),
      date: (sp.get('date') || getTodayIsoDate()).trim(),
      code: (sp.get('code') || '').trim().toUpperCase(),
      branch: (sp.get('branch') || '').trim(),
      biz: (sp.get('biz') || defaultIssuer?.businessName || 'POS & Data').trim(),
      irfc: (sp.get('irfc') || defaultIssuer?.rfc || '').trim().toUpperCase(),
      iname: (sp.get('iname') || defaultIssuer?.name || '').trim(),
      ireg: (sp.get('ireg') || defaultIssuer?.regimen || '626').trim(),
      icp: (sp.get('icp') || defaultIssuer?.cp || '06600').trim(),
    };
  }, [defaultIssuer]);

  const effectivePac: PacIntegrationConfig = pacConfig ?? DEFAULT_PAC_CONFIG;

  const [ticketFolio, setTicketFolio] = useState(initialParams.folio);
  const [ticketDate, setTicketDate] = useState(initialParams.date);
  const [ticketTotal, setTicketTotal] = useState(initialParams.total);
  const [verificationCode, setVerificationCode] = useState(initialParams.code);

  const [rfcReceptor, setRfcReceptor] = useState('');
  const [razonSocial, setRazonSocial] = useState('');
  const [codigoPostal, setCodigoPostal] = useState('');
  const [regimenFiscal, setRegimenFiscal] = useState('612');
  const [usoCfdi, setUsoCfdi] = useState('G03');
  const [formaPago, setFormaPago] = useState('01');
  const [email, setEmail] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CfdiStampResponse | null>(null);

  const numericTotal = Math.max(0, parseFloat(ticketTotal) || 0);
  const subtotal = Math.round((numericTotal / 1.16) * 100) / 100;
  const taxAmount = Math.round((numericTotal - subtotal) * 100) / 100;

  const expectedCode = useMemo(() => {
    if (!ticketFolio.trim() || numericTotal <= 0) return '';
    return generateSelfInvoiceCode(ticketFolio, ticketDate || getTodayIsoDate(), numericTotal);
  }, [ticketFolio, ticketDate, numericTotal]);

  const codeMatches = Boolean(
    expectedCode && verificationCode.trim().toUpperCase() === expectedCode,
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!ticketFolio.trim()) {
      setError('Ingresa el folio de tu ticket de compra.');
      return;
    }
    if (numericTotal <= 0) {
      setError('Ingresa el total exacto que aparece en tu ticket.');
      return;
    }
    const cleanCode = verificationCode.trim().toUpperCase();
    if (!effectivePac.sandboxMode && !cleanCode) {
      setError('Ingresa el código de verificación impreso en tu ticket.');
      return;
    }
    if (effectivePac.sandboxMode && cleanCode && !codeMatches) {
      setError(
        'El código de autofactura no coincide con el folio y total del ticket. Verifica los datos impresos.',
      );
      return;
    }

    const validation = validateCfdi40Data({
      rfcReceptor,
      razonSocial,
      codigoPostal,
      regimenFiscal,
      usoCfdi,
      formaPago,
      total: numericTotal,
    });
    if (!validation.valid) {
      setError(validation.errors[0]);
      return;
    }

    setBusy(true);
    try {
      const invoiceFolio = `AF-${ticketFolio.replace(/[^A-Z0-9]/g, '').slice(0, 12) || '001'}`;
      let stamped: CfdiStampResponse;
      if (!effectivePac.sandboxMode) {
        const serverRes = await stampAutofacturaViaServer({
          ticketFolio: ticketFolio.trim(),
          date: ticketDate || getTodayIsoDate(),
          total: numericTotal,
          verificationCode: verificationCode.trim().toUpperCase(),
          receiver: {
            rfc: rfcReceptor.trim().toUpperCase(),
            razonSocial: razonSocial.trim().toUpperCase(),
            regimenFiscal,
            codigoPostal: codigoPostal.trim(),
            usoCfdi,
            email: email.trim(),
          },
          payment: {
            formaPago,
            metodoPago: 'PUE',
          },
          productKeySat: effectivePac.defaultProductKeySat,
          unitKeySat: effectivePac.defaultUnitKeySat,
          taxRatePercent: 16,
        });
        if (!serverRes.ok || !serverRes.data?.uuid) {
          throw new Error(
            serverRes.error ||
              'El servidor de autofactura no pudo timbrar el CFDI. Verifica tu código de ticket o el entorno SAT del servidor.',
          );
        }
        const stampedAtIso = new Date().toISOString();
        stamped = {
          ok: true,
          mode: 'production',
          provider: 'facturapi',
          uuid: serverRes.data.uuid,
          pacInvoiceId: serverRes.data.id || serverRes.data.uuid,
          stampedAtIso,
          xmlContent: buildCfdi40Xml(
            {
              folio: invoiceFolio,
              ticketFolio: ticketFolio.trim(),
              date: ticketDate || getTodayIsoDate(),
              issuer: {
                rfc: initialParams.irfc || 'XAXX010101000',
                name: initialParams.iname || initialParams.biz || 'NEGOCIO EMISOR',
                regimen: initialParams.ireg || '626',
                cp: initialParams.icp || '06600',
              },
              receiver: {
                rfc: rfcReceptor.trim().toUpperCase(),
                razonSocial: razonSocial.trim().toUpperCase(),
                regimenFiscal,
                codigoPostal: codigoPostal.trim(),
                usoCfdi,
                email: email.trim(),
              },
              payment: {
                formaPago,
                metodoPago: 'PUE',
              },
              amounts: {
                subtotal,
                taxAmount,
                total: numericTotal,
                taxRatePercent: 16,
              },
            },
            serverRes.data.uuid,
            stampedAtIso,
            effectivePac,
          ),
          message: `CFDI 4.0 timbrado en servidor · UUID ${serverRes.data.uuid}`,
        };
      } else {
        stamped = await stampCfdiInvoice(
          {
            folio: invoiceFolio,
            ticketFolio: ticketFolio.trim(),
            date: ticketDate || getTodayIsoDate(),
            issuer: {
              rfc: initialParams.irfc || 'XAXX010101000',
              name: initialParams.iname || initialParams.biz || 'NEGOCIO EMISOR',
              regimen: initialParams.ireg || '626',
              cp: initialParams.icp || '06600',
            },
            receiver: {
              rfc: rfcReceptor.trim().toUpperCase(),
              razonSocial: razonSocial.trim().toUpperCase(),
              regimenFiscal,
              codigoPostal: codigoPostal.trim(),
              usoCfdi,
              email: email.trim(),
            },
            payment: {
              formaPago,
              metodoPago: 'PUE',
            },
            amounts: {
              subtotal,
              taxAmount,
              total: numericTotal,
              taxRatePercent: 16,
            },
          },
          effectivePac,
        );
      }
      setResult(stamped);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo timbrar la factura.');
    } finally {
      setBusy(false);
    }
  }

  function handleDownloadXml() {
    if (!result) return;
    triggerDownloadTextFile(
      result.xmlContent,
      `CFDI40_${ticketFolio || 'FACTURA'}_${result.uuid.slice(0, 8)}.xml`,
      'application/xml;charset=utf-8',
    );
  }

  function handleDownloadPdfHtml() {
    if (!result) return;
    const html = buildCfdiPrintableHtml({
      folio: `AF-${ticketFolio || '001'}`,
      ticketFolio,
      date: ticketDate || getTodayIsoDate(),
      uuid: result.uuid,
      isSandbox: result.mode === 'sandbox',
      issuer: {
        rfc: initialParams.irfc || 'XAXX010101000',
        name: initialParams.iname || initialParams.biz,
        regimen: initialParams.ireg || '626',
        cp: initialParams.icp || '06600',
      },
      receiver: {
        rfc: rfcReceptor.trim().toUpperCase(),
        razonSocial: razonSocial.trim().toUpperCase(),
        regimenFiscal,
        codigoPostal: codigoPostal.trim(),
        usoCfdi,
      },
      formaPago,
      metodoPago: 'PUE',
      subtotal,
      taxAmount,
      total: numericTotal,
    });
    triggerDownloadTextFile(
      html,
      `CFDI40_${ticketFolio || 'FACTURA'}_${result.uuid.slice(0, 8)}.html`,
      'text/html;charset=utf-8',
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] py-6 px-4">
      <div className="max-w-2xl mx-auto space-y-4">
        {/* Top Portal Header */}
        <div className="bizu-card p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--accent-secondary)]">
              <ShieldCheck className="w-4 h-4" />
              <span>Portal de autofacturación CFDI 4.0</span>
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[var(--text-primary)]">
              {initialParams.biz}
            </h1>
            <p className="text-xs text-[var(--text-muted)]">
              {initialParams.branch ? `Sucursal: ${initialParams.branch} · ` : ''}
              Genera y descarga tu XML y comprobante PDF al instante.
            </p>
          </div>
          {onExitPortal && (
            <button
              type="button"
              onClick={onExitPortal}
              className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Volver al sistema</span>
            </button>
          )}
        </div>

        {result ? (
          <div className="bizu-card p-6 space-y-4 border border-[var(--status-ok-border)]">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-7 h-7 text-[var(--status-ok)] shrink-0 mt-0.5" />
              <div className="space-y-1 min-w-0">
                <h2 className="font-display text-lg font-medium text-[var(--text-primary)]">
                  Factura CFDI 4.0 timbrada
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">{result.message}</p>
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-[var(--text-muted)]">Folio Fiscal (UUID):</span>
                <span className="font-mono-num font-bold text-[var(--status-ok)] break-all text-right">
                  {result.uuid}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--text-muted)]">Receptor:</span>
                <span className="font-semibold text-right">
                  {razonSocial.toUpperCase()} ({rfcReceptor.toUpperCase()})
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--text-muted)]">Total Facturado:</span>
                <span className="font-mono-num font-bold text-[var(--accent-secondary)]">
                  {formatCurrency(numericTotal)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--text-muted)]">Entorno PAC:</span>
                <span className="font-semibold">
                  {result.mode === 'sandbox' ? 'Sandbox / Simulación (Facturapi)' : 'Producción SAT (Facturapi)'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={handleDownloadXml}
                className="bizu-btn-primary inline-flex items-center justify-center gap-2 px-4 py-3 text-xs font-bold rounded-lg cursor-pointer"
              >
                <FileCode2 className="w-4 h-4" />
                <span>Descargar XML (CFDI 4.0)</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadPdfHtml}
                className="inline-flex items-center justify-center gap-2 px-4 py-3 text-xs font-bold rounded-lg bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)] border border-[var(--accent-secondary-border)] cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                <span>Descargar PDF / Imprimible</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setResult(null)}
              className="w-full py-2 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Facturar otro ticket
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="bizu-card p-5 space-y-4">
            {/* Step 1: Ticket Verification */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                  <Receipt className="w-4 h-4 text-[var(--accent-secondary)]" />
                  <span>1. Datos del ticket</span>
                </h2>
                {verificationCode && (
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded border ${
                      codeMatches
                        ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok)] border-[var(--status-ok-border)]'
                        : 'bg-[var(--status-warn-bg)] text-[var(--status-warn)] border-[var(--status-warn-border)]'
                    }`}
                  >
                    {codeMatches ? 'Código verificado' : 'Verifica el código'}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--text-muted)]">Folio Ticket *</span>
                  <input
                    type="text"
                    value={ticketFolio}
                    onChange={(e) => setTicketFolio(e.target.value.toUpperCase())}
                    placeholder="Ej. POS-014"
                    required
                    className="bizu-input w-full px-2.5 py-2 text-xs font-mono-num rounded-md"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--text-muted)]">Total Ticket ($) *</span>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={ticketTotal}
                    onChange={(e) => setTicketTotal(e.target.value)}
                    placeholder="0.00"
                    required
                    className="bizu-input w-full px-2.5 py-2 text-xs font-mono-num font-bold rounded-md"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--text-muted)]">Fecha</span>
                  <input
                    type="date"
                    value={ticketDate}
                    onChange={(e) => setTicketDate(e.target.value)}
                    className="bizu-input w-full px-2.5 py-2 text-xs font-mono-num rounded-md"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--text-muted)]">Folio Autofactura</span>
                  <input
                    type="text"
                    value={verificationCode}
                    onChange={(e) => setVerificationCode(e.target.value.toUpperCase())}
                    placeholder="Ej. AF-9X4K2A"
                    className="bizu-input w-full px-2.5 py-2 text-xs font-mono-num rounded-md"
                  />
                </label>
              </div>
            </div>

            {/* Step 2: Fiscal Data */}
            <div className="space-y-2.5 pt-3 border-t border-[var(--border-subtle)]">
              <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                2. Tus datos fiscales (Constancia SAT)
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <label className="sm:col-span-4 space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--text-muted)]">RFC *</span>
                  <input
                    type="text"
                    maxLength={13}
                    value={rfcReceptor}
                    onChange={(e) =>
                      setRfcReceptor(e.target.value.toUpperCase().replace(/[^A-Z0-9&Ñ]/g, ''))
                    }
                    placeholder="XAXX010101000"
                    required
                    className="bizu-input w-full px-2.5 py-2 text-xs font-mono-num rounded-md"
                  />
                </label>
                <label className="sm:col-span-5 space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                    Nombre / Razón Social *
                  </span>
                  <input
                    type="text"
                    maxLength={120}
                    value={razonSocial}
                    onChange={(e) => setRazonSocial(e.target.value.toUpperCase())}
                    placeholder="SIN REGIMEN SOCIETARIO"
                    required
                    className="bizu-input w-full px-2.5 py-2 text-xs rounded-md"
                  />
                </label>
                <label className="sm:col-span-3 space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--text-muted)]">CP Fiscal *</span>
                  <input
                    type="text"
                    maxLength={5}
                    value={codigoPostal}
                    onChange={(e) => setCodigoPostal(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="06600"
                    required
                    className="bizu-input w-full px-2.5 py-2 text-xs font-mono-num rounded-md"
                  />
                </label>

                <label className="sm:col-span-6 space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--text-muted)]">Régimen Fiscal *</span>
                  <select
                    value={regimenFiscal}
                    onChange={(e) => setRegimenFiscal(e.target.value)}
                    className="bizu-input w-full px-2.5 py-2 text-xs rounded-md"
                  >
                    {SAT_REGIMEN_CATALOG.map((r) => (
                      <option key={r.code} value={r.code}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="sm:col-span-6 space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--text-muted)]">Uso de CFDI *</span>
                  <select
                    value={usoCfdi}
                    onChange={(e) => setUsoCfdi(e.target.value)}
                    className="bizu-input w-full px-2.5 py-2 text-xs rounded-md"
                  >
                    {SAT_USO_CFDI_CATALOG.map((u) => (
                      <option key={u.code} value={u.code}>
                        {u.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="sm:col-span-5 space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--text-muted)]">Forma de Pago *</span>
                  <select
                    value={formaPago}
                    onChange={(e) => setFormaPago(e.target.value)}
                    className="bizu-input w-full px-2.5 py-2 text-xs rounded-md"
                  >
                    {SAT_FORMA_PAGO_CATALOG.map((f) => (
                      <option key={f.code} value={f.code}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="sm:col-span-7 space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                    Correo electrónico (opcional)
                  </span>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="cliente@correo.com"
                    className="bizu-input w-full px-2.5 py-2 text-xs rounded-md"
                  />
                </label>
              </div>
            </div>

            {numericTotal > 0 && (
              <div className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-xs font-mono-num">
                <span>Subtotal: {formatCurrency(subtotal)}</span>
                <span>IVA (16%): {formatCurrency(taxAmount)}</span>
                <strong className="text-sm text-[var(--accent-secondary)]">
                  Total: {formatCurrency(numericTotal)}
                </strong>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-lg bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-[var(--status-danger)] text-xs font-semibold flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="bizu-btn-primary w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-bold rounded-lg cursor-pointer disabled:opacity-60"
            >
              <Download className="w-4 h-4" />
              <span>
                {busy
                  ? 'Timbrando CFDI 4.0...'
                  : effectivePac.sandboxMode
                    ? 'Generar Factura CFDI 4.0 (Modo Sandbox)'
                    : 'Timbrar y Descargar CFDI 4.0'}
              </span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
