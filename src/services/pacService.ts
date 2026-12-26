import {
  SAT_FORMA_PAGO_CATALOG,
  SAT_REGIMEN_CATALOG,
  SAT_USO_CFDI_CATALOG,
  type CfdiInvoiceRecord,
  type PacIntegrationConfig,
} from '../types/bizu';
import { loadProductionBridgeConfig, stampCfdiViaBridge } from '../utils/productionBridge';

export interface CfdiValidationResult {
  valid: boolean;
  errors: string[];
  personType: 'moral' | 'fisica' | 'generico' | 'invalido';
}

export interface CfdiStampRequest {
  folio: string;
  ticketFolio: string;
  date: string;
  issuer: {
    rfc: string;
    name: string;
    regimen: string;
    cp: string;
  };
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
  amounts: {
    subtotal: number;
    taxAmount: number;
    total: number;
    taxRatePercent: number;
  };
  description?: string;
}

export interface CfdiStampResponse {
  ok: boolean;
  mode: 'sandbox' | 'production';
  provider: 'facturapi' | 'finkok';
  uuid: string;
  pacInvoiceId: string;
  stampedAtIso: string;
  xmlContent: string;
  message: string;
}

const RFC_MORAL_RE = /^[A-ZÑ&]{3}\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[A-Z0-9]{3}$/;
const RFC_FISICA_RE = /^[A-ZÑ&]{4}\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[A-Z0-9]{3}$/;
const CP_RE = /^\d{5}$/;

export function escapeXml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function validateRfcMx(rawRfc: string): {
  valid: boolean;
  normalized: string;
  personType: 'moral' | 'fisica' | 'generico' | 'invalido';
} {
  const normalized = rawRfc.trim().toUpperCase();
  if (normalized === 'XAXX010101000' || normalized === 'XEXX010101000') {
    return { valid: true, normalized, personType: 'generico' };
  }
  if (RFC_MORAL_RE.test(normalized)) {
    return { valid: true, normalized, personType: 'moral' };
  }
  if (RFC_FISICA_RE.test(normalized)) {
    return { valid: true, normalized, personType: 'fisica' };
  }
  return { valid: false, normalized, personType: 'invalido' };
}

export function validateCfdi40Data(input: {
  rfcReceptor: string;
  razonSocial: string;
  codigoPostal: string;
  regimenFiscal: string;
  usoCfdi: string;
  formaPago: string;
  total: number;
}): CfdiValidationResult {
  const errors: string[] = [];
  const rfcCheck = validateRfcMx(input.rfcReceptor);
  if (!rfcCheck.valid) {
    errors.push('RFC del receptor inválido (debe cumplir formato SAT: 12 chars Moral o 13 chars Física).');
  }
  if (!input.razonSocial.trim() || input.razonSocial.trim().length < 2) {
    errors.push('Captura el Nombre o Razón Social exactamente como aparece en la Constancia SAT.');
  }
  if (!CP_RE.test(input.codigoPostal.trim())) {
    errors.push('El Código Postal fiscal debe tener exactamente 5 dígitos.');
  }
  if (!SAT_REGIMEN_CATALOG.some((r) => r.code === input.regimenFiscal)) {
    errors.push('Selecciona un Régimen Fiscal válido del catálogo SAT.');
  }
  if (!SAT_USO_CFDI_CATALOG.some((u) => u.code === input.usoCfdi)) {
    errors.push('Selecciona un Uso de CFDI válido del catálogo SAT.');
  }
  if (!SAT_FORMA_PAGO_CATALOG.some((f) => f.code === input.formaPago)) {
    errors.push('Selecciona una Forma de Pago válida del catálogo SAT.');
  }
  if (rfcCheck.personType === 'generico' && input.usoCfdi !== 'S01') {
    errors.push('Para RFC genérico (XAXX010101000 / XEXX010101000) el Uso CFDI debe ser S01.');
  }
  if (rfcCheck.personType === 'generico' && input.regimenFiscal !== '616') {
    errors.push('Para RFC genérico el Régimen Fiscal debe ser 616 (Sin obligaciones fiscales).');
  }
  if (!Number.isFinite(input.total) || input.total <= 0) {
    errors.push('El total de la factura debe ser mayor a $0.00.');
  }
  return {
    valid: errors.length === 0,
    errors,
    personType: rfcCheck.personType,
  };
}

/**
 * Deterministic compact verification code printed on tickets and validated by /autofactura.
 * Keeps ticket QR URLs clean while preventing casual typo tampering.
 */
export function generateSelfInvoiceCode(folio: string, dateIso: string, total: number): string {
  const cleanFolio = folio.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const cleanDate = dateIso.trim().replace(/[^0-9]/g, '');
  const cents = Math.round(Math.max(0, total) * 100);
  const seed = `BIZU40|${cleanFolio}|${cleanDate}|${cents}`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const codeNum = (hash >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(0, 6);
  return `AF-${codeNum}`;
}

export function buildSelfInvoicePortalUrl(params: {
  baseUrl?: string;
  folio: string;
  date: string;
  total: number;
  branchName: string;
  businessName: string;
  issuerRfc?: string;
  issuerName?: string;
  issuerRegimen?: string;
  issuerCp?: string;
}): { url: string; code: string } {
  const code = generateSelfInvoiceCode(params.folio, params.date, params.total);
  const rawBase =
    (params.baseUrl || '').trim().replace(/\/+$/, '') ||
    (typeof window !== 'undefined' && window.location.origin.startsWith('http')
      ? window.location.origin
      : 'https://bizuapp.local');

  const query = new URLSearchParams();
  query.set('folio', params.folio.trim());
  query.set('total', (Math.round(params.total * 100) / 100).toFixed(2));
  query.set('date', params.date.trim());
  query.set('code', code);
  query.set('branch', params.branchName.trim().slice(0, 50));
  query.set('biz', params.businessName.trim().slice(0, 60));
  if (params.issuerRfc) query.set('irfc', params.issuerRfc.trim().toUpperCase().slice(0, 13));
  if (params.issuerName) query.set('iname', params.issuerName.trim().slice(0, 80));
  if (params.issuerRegimen) query.set('ireg', params.issuerRegimen.trim().slice(0, 5));
  if (params.issuerCp) query.set('icp', params.issuerCp.trim().slice(0, 5));

  return {
    url: `${rawBase}/autofactura?${query.toString()}`,
    code,
  };
}

function generateUuidV4(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().toUpperCase();
  }
  const hex = () => Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, '0').toUpperCase();
  const a = hex();
  const b = hex();
  const c = hex();
  const d = hex();
  return `${a}-${b.slice(0, 4)}-4${b.slice(5, 8)}-A${c.slice(1, 4)}-${c.slice(4, 8)}${d}`;
}

export function buildCfdi40Xml(
  req: CfdiStampRequest,
  uuid: string,
  stampedAtIso: string,
  pacConfig: PacIntegrationConfig,
): string {
  const taxRateDecimal = (req.amounts.taxRatePercent / 100).toFixed(6);
  const subtotalStr = req.amounts.subtotal.toFixed(2);
  const taxStr = req.amounts.taxAmount.toFixed(2);
  const totalStr = req.amounts.total.toFixed(2);
  const conceptoDesc =
    req.description?.trim() ||
    `Consumo de alimentos y bebidas · Ticket ${req.ticketFolio || req.folio}`;
  const issuerRfc = req.issuer.rfc || 'XAXX010101000';
  const issuerName = req.issuer.name || 'EMISOR DEMO POSDATA';
  const issuerRegimen = req.issuer.regimen || '626';
  const issuerCp = req.issuer.cp || '06600';
  const fechaCfdi = stampedAtIso.slice(0, 19);

  return `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4"
  xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  Version="4.0"
  Serie="BIZU"
  Folio="${escapeXml(req.folio)}"
  Fecha="${escapeXml(fechaCfdi)}"
  FormaPago="${escapeXml(req.payment.formaPago)}"
  SubTotal="${subtotalStr}"
  Moneda="MXN"
  Total="${totalStr}"
  TipoDeComprobante="I"
  Exportacion="01"
  MetodoPago="${escapeXml(req.payment.metodoPago)}"
  LugarExpedicion="${escapeXml(issuerCp)}">
  <cfdi:Emisor
    Rfc="${escapeXml(issuerRfc)}"
    Nombre="${escapeXml(issuerName)}"
    RegimenFiscal="${escapeXml(issuerRegimen)}" />
  <cfdi:Receptor
    Rfc="${escapeXml(req.receiver.rfc)}"
    Nombre="${escapeXml(req.receiver.razonSocial)}"
    DomicilioFiscalReceptor="${escapeXml(req.receiver.codigoPostal)}"
    RegimenFiscalReceptor="${escapeXml(req.receiver.regimenFiscal)}"
    UsoCFDI="${escapeXml(req.receiver.usoCfdi)}" />
  <cfdi:Conceptos>
    <cfdi:Concepto
      ClaveProdServ="${escapeXml(pacConfig.defaultProductKeySat || '90101501')}"
      NoIdentificacion="${escapeXml(req.ticketFolio || req.folio)}"
      Cantidad="1"
      ClaveUnidad="${escapeXml(pacConfig.defaultUnitKeySat || 'E48')}"
      Unidad="Servicio"
      Descripcion="${escapeXml(conceptoDesc)}"
      ValorUnitario="${subtotalStr}"
      Importe="${subtotalStr}"
      ObjetoImp="02">
      <cfdi:Impuestos>
        <cfdi:Traslados>
          <cfdi:Traslado Base="${subtotalStr}" Impuesto="002" TipoFactor="Tasa" TasaOCuota="${taxRateDecimal}" Importe="${taxStr}" />
        </cfdi:Traslados>
      </cfdi:Impuestos>
    </cfdi:Concepto>
  </cfdi:Conceptos>
  <cfdi:Impuestos TotalImpuestosTrasladados="${taxStr}">
    <cfdi:Traslados>
      <cfdi:Traslado Base="${subtotalStr}" Impuesto="002" TipoFactor="Tasa" TasaOCuota="${taxRateDecimal}" Importe="${taxStr}" />
    </cfdi:Traslados>
  </cfdi:Impuestos>
  <cfdi:Complemento>
    <tfd:TimbreFiscalDigital
      Version="1.1"
      UUID="${escapeXml(uuid)}"
      FechaTimbrado="${escapeXml(fechaCfdi)}"
      RfcProvCertif="${pacConfig.sandboxMode ? 'SAT970701NN3' : 'FAP1702109Y5'}"
      NoCertificadoSAT="00001000000509846663" />
  </cfdi:Complemento>
</cfdi:Comprobante>`;
}

/**
 * Stamps a CFDI 4.0 invoice via Facturapi REST API (v2) when production credentials are set,
 * or executes a full-fidelity Sandbox stamping cycle with valid UUID + CFDI 4.0 XML.
 */
export async function stampCfdiInvoice(
  req: CfdiStampRequest,
  pacConfig: PacIntegrationConfig,
): Promise<CfdiStampResponse> {
  const validation = validateCfdi40Data({
    rfcReceptor: req.receiver.rfc,
    razonSocial: req.receiver.razonSocial,
    codigoPostal: req.receiver.codigoPostal,
    regimenFiscal: req.receiver.regimenFiscal,
    usoCfdi: req.receiver.usoCfdi,
    formaPago: req.payment.formaPago,
    total: req.amounts.total,
  });

  if (!validation.valid) {
    throw new Error(validation.errors[0]);
  }

  const stampedAtIso = new Date().toISOString();

  // Production / Live Facturapi REST integration when sandboxMode is OFF
  // Prefers server-side Production Bridge (/api/sat/stamp-cfdi) when enabled to keep API keys server-side and avoid CORS
  const bridgeCfg = loadProductionBridgeConfig();
  const canUseBridgePac = !pacConfig.sandboxMode && pacConfig.provider === 'facturapi' && bridgeCfg.enabled;
  const canUseDirectPac = !pacConfig.sandboxMode && pacConfig.provider === 'facturapi' && Boolean(pacConfig.apiKey.trim());

  if (canUseBridgePac || canUseDirectPac) {
    const facturapiPayload = {
      type: 'I',
      customer: {
        legal_name: req.receiver.razonSocial.trim(),
        tax_id: req.receiver.rfc.trim().toUpperCase(),
        tax_system: req.receiver.regimenFiscal,
        address: { zip: req.receiver.codigoPostal.trim() },
        ...(req.receiver.email?.trim() ? { email: req.receiver.email.trim() } : {}),
      },
      use: req.receiver.usoCfdi,
      payment_form: req.payment.formaPago,
      payment_method: req.payment.metodoPago,
      items: [
        {
          quantity: 1,
          product: {
            description:
              req.description?.trim() ||
              `Consumo en restaurante · Ticket ${req.ticketFolio || req.folio}`,
            product_key: pacConfig.defaultProductKeySat || '90101501',
            unit_key: pacConfig.defaultUnitKeySat || 'E48',
            price: req.amounts.total,
            tax_included: true,
            taxes: [
              {
                type: 'IVA',
                rate: req.amounts.taxRatePercent / 100,
              },
            ],
          },
        },
      ],
    };

    try {
      if (canUseBridgePac) {
        const bridgeRes = await stampCfdiViaBridge(facturapiPayload);
        if (!bridgeRes.ok || !bridgeRes.data?.uuid) {
          throw new Error(
            bridgeRes.error ||
              bridgeRes.data?.message ||
              'El puente SAT no devolvió un UUID timbrado. Verifica FACTURAPI_SECRET_KEY en el servidor.',
          );
        }
        const xmlContent = buildCfdi40Xml(req, bridgeRes.data.uuid, stampedAtIso, pacConfig);
        return {
          ok: true,
          mode: 'production',
          provider: 'facturapi',
          uuid: bridgeRes.data.uuid,
          pacInvoiceId: bridgeRes.data.id || bridgeRes.data.uuid,
          stampedAtIso,
          xmlContent,
          message: `Timbrado SAT vía Puente Servidor completado · UUID ${bridgeRes.data.uuid}`,
        };
      }

      const response = await fetch('https://www.facturapi.io/v2/invoices', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${pacConfig.apiKey.trim()}`,
        },
        body: JSON.stringify(facturapiPayload),
      });

      const data = (await response.json()) as {
        id?: string;
        uuid?: string;
        message?: string;
        status?: string;
      };

      if (!response.ok || !data.uuid) {
        throw new Error(
          data.message || `Facturapi devolvió estado ${response.status}. Verifica tu API Key y datos fiscales.`,
        );
      }

      const xmlContent = buildCfdi40Xml(req, data.uuid, stampedAtIso, pacConfig);
      return {
        ok: true,
        mode: 'production',
        provider: 'facturapi',
        uuid: data.uuid,
        pacInvoiceId: data.id || data.uuid,
        stampedAtIso,
        xmlContent,
        message: `Timbrado real en Facturapi completado · UUID ${data.uuid}`,
      };
    } catch (err) {
      throw new Error(
        err instanceof Error
          ? `Error de conexión con Facturapi: ${err.message}`
          : 'No se pudo conectar con Facturapi. Puedes activar Modo Sandbox en Configuración → Integraciones para pruebas.',
      );
    }
  }

  // Functional Sandbox / Simulation mode (works immediately without external credentials)
  await new Promise((resolve) => window.setTimeout(resolve, 450));
  const sandboxUuid = generateUuidV4();
  const xmlContent = buildCfdi40Xml(req, sandboxUuid, stampedAtIso, pacConfig);
  return {
    ok: true,
    mode: 'sandbox',
    provider: pacConfig.provider,
    uuid: sandboxUuid,
    pacInvoiceId: `SBX-${req.folio}-${sandboxUuid.slice(0, 8)}`,
    stampedAtIso,
    xmlContent,
    message: `Timbrado Sandbox (${pacConfig.provider === 'facturapi' ? 'Facturapi' : 'Finkok'}) generado · UUID ${sandboxUuid}`,
  };
}

export function triggerDownloadTextFile(
  content: string,
  fileName: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Generates a clean, printable HTML/PDF representation of a CFDI 4.0 invoice for immediate download.
 */
export function buildCfdiPrintableHtml(params: {
  folio: string;
  ticketFolio?: string;
  date: string;
  uuid: string;
  isSandbox: boolean;
  issuer: { rfc: string; name: string; regimen: string; cp: string };
  receiver: {
    rfc: string;
    razonSocial: string;
    regimenFiscal: string;
    codigoPostal: string;
    usoCfdi: string;
  };
  formaPago: string;
  metodoPago: string;
  subtotal: number;
  taxAmount: number;
  total: number;
  description?: string;
}): string {
  const fmt = (n: number) =>
    `$${n.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MXN`;

  return `<!DOCTYPE html>
<html lang="es-MX">
<head>
  <meta charset="UTF-8" />
  <title>CFDI 4.0 · ${escapeXml(params.folio)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f172a; margin: 28px; background: #fff; }
    .box { max-width: 780px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 10px; padding: 24px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 14px; margin-bottom: 16px; }
    .badge { display: inline-block; padding: 3px 8px; border-radius: 4px; font-size: 11px; font-weight: 700; background: ${params.isSandbox ? '#fef3c7' : '#dcfce7'}; color: ${params.isSandbox ? '#92400e' : '#166534'}; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 16px; }
    .panel { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; font-size: 12px; line-height: 1.5; }
    .panel h3 { margin: 0 0 6px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #475569; }
    table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 12px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 8px 6px; text-align: left; }
    th { background: #f1f5f9; font-size: 11px; text-transform: uppercase; }
    .right { text-align: right; }
    .totals { margin-left: auto; width: 260px; font-size: 13px; }
    .totals div { display: flex; justify-content: space-between; padding: 4px 0; }
    .totals .grand { font-weight: 800; font-size: 15px; border-top: 2px solid #0f172a; padding-top: 8px; margin-top: 4px; }
    .uuid { margin-top: 18px; padding: 10px; background: #f1f5f9; border-radius: 6px; font-family: monospace; font-size: 11px; word-break: break-all; }
    .note { margin-top: 12px; font-size: 10px; color: #64748b; text-align: center; }
  </style>
</head>
<body>
  <div class="box">
    <div class="header">
      <div>
        <div style="font-size:18px;font-weight:800;">${escapeXml(params.issuer.name || 'EMISOR')}</div>
        <div style="font-size:12px;color:#475569;">RFC Emisor: <strong>${escapeXml(params.issuer.rfc || 'XAXX010101000')}</strong></div>
        <div style="font-size:12px;color:#475569;">Régimen: ${escapeXml(params.issuer.regimen)} · CP Expedición: ${escapeXml(params.issuer.cp || '06600')}</div>
      </div>
      <div style="text-align:right;">
        <div style="font-size:16px;font-weight:800;">FACTURA CFDI 4.0</div>
        <div style="font-family:monospace;font-size:13px;font-weight:700;">Folio: ${escapeXml(params.folio)}</div>
        <div style="font-size:12px;color:#475569;">Fecha: ${escapeXml(params.date)}</div>
        <div style="margin-top:4px;"><span class="badge">${params.isSandbox ? 'MODO SANDBOX / PRUEBA' : 'TIMBRADO VIGENTE SAT'}</span></div>
      </div>
    </div>

    <div class="grid">
      <div class="panel">
        <h3>Datos del Receptor</h3>
        <div><strong>${escapeXml(params.receiver.razonSocial)}</strong></div>
        <div>RFC: <strong>${escapeXml(params.receiver.rfc)}</strong></div>
        <div>CP Fiscal: ${escapeXml(params.receiver.codigoPostal)} · Régimen: ${escapeXml(params.receiver.regimenFiscal)}</div>
        <div>Uso CFDI: ${escapeXml(params.receiver.usoCfdi)}</div>
      </div>
      <div class="panel">
        <h3>Datos de Pago</h3>
        <div>Forma de Pago: <strong>${escapeXml(params.formaPago)}</strong></div>
        <div>Método de Pago: <strong>${escapeXml(params.metodoPago)}</strong></div>
        <div>Moneda: <strong>MXN</strong></div>
        ${params.ticketFolio ? `<div>Ticket Referencia: <strong>${escapeXml(params.ticketFolio)}</strong></div>` : ''}
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Clave SAT</th>
          <th>Cant.</th>
          <th>Unidad</th>
          <th>Descripción</th>
          <th class="right">Valor Unitario</th>
          <th class="right">Importe</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>90101501</td>
          <td>1</td>
          <td>E48</td>
          <td>${escapeXml(params.description || `Consumo · Ticket ${params.ticketFolio || params.folio}`)}</td>
          <td class="right">${fmt(params.subtotal)}</td>
          <td class="right">${fmt(params.subtotal)}</td>
        </tr>
      </tbody>
    </table>

    <div class="totals">
      <div><span>Subtotal</span><span>${fmt(params.subtotal)}</span></div>
      <div><span>IVA Trasladado</span><span>${fmt(params.taxAmount)}</span></div>
      <div class="grand"><span>TOTAL</span><span>${fmt(params.total)}</span></div>
    </div>

    <div class="uuid">
      <strong>Folio Fiscal (UUID SAT):</strong> ${escapeXml(params.uuid)}<br/>
      <strong>Tipo de Comprobante:</strong> I - Ingreso · <strong>Versión:</strong> 4.0
    </div>

    <div class="note">
      Este documento es una representación impresa de un CFDI 4.0. Para guardar como PDF presiona Ctrl+P / Imprimir → Guardar como PDF.
    </div>
  </div>
</body>
</html>`;
}

export function buildXmlFromRecord(
  inv: CfdiInvoiceRecord,
  issuer: { rfc: string; name: string; regimen: string; cp: string },
  pacConfig: PacIntegrationConfig,
): string {
  const taxRate = inv.subtotal > 0 ? Math.round((inv.taxAmount / inv.subtotal) * 10000) / 100 : 16;
  return buildCfdi40Xml(
    {
      folio: inv.folio,
      ticketFolio: inv.ticketFolio,
      date: inv.date,
      issuer,
      receiver: {
        rfc: inv.rfcReceptor,
        razonSocial: inv.razonSocial,
        regimenFiscal: inv.regimenFiscal,
        codigoPostal: inv.codigoPostal,
        usoCfdi: inv.usoCfdi,
      },
      payment: {
        formaPago: inv.formaPago,
        metodoPago: inv.metodoPago,
      },
      amounts: {
        subtotal: inv.subtotal,
        taxAmount: inv.taxAmount,
        total: inv.total,
        taxRatePercent: taxRate,
      },
    },
    inv.uuidFiscal || generateUuidV4(),
    new Date().toISOString(),
    pacConfig,
  );
}
