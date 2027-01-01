import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildDailyCutCsv,
  computeDaySummary,
  computeShiftSummary,
  generateSafeId,
  getTodayIsoDate,
  nextExpenseFolio,
  nextOrderFolio,
  roundMoney,
  sanitizeHHMM,
  sanitizeIsoDate,
  splitAmountExactCents,
} from '../src/utils/calculations';
import {
  buildCartLineSignature,
  calcCartTaxAndTotal,
  computeCartLineTotal,
  computeCartSubtotal,
  computeOrderRefundableState,
  computeSplitPaymentBalance,
} from '../src/utils/posCartCalculations';
import { computeDateRangeDays, estimateBasePayForPeriod } from '../src/utils/staffPayrollExport';
import { buildCustomerCrmProfiles } from '../src/utils/customerCrmExport';
import {
  deriveBranchCode,
  enqueueOfflineOp,
  flushOfflineQueue,
  generateCollisionFreeFolio,
  isLikelyNetworkError,
} from '../src/services/offlineSyncQueue';
import {
  mergeLiveCutDataset,
  serializePosMetadataCompact,
} from '../src/services/bizuService';
import { receivePurchaseOrderIntoStock } from '../src/services/bizuExtendedService';
import {
  buildCfdi40Xml,
  validateCfdi40Data,
  validateRfcMx,
} from '../src/services/pacService';
import {
  APP_VERSION,
  DEFAULT_APP_PREFERENCES,
  DEFAULT_PAC_CONFIG,
  loadAppPreferences,
  saveAppPreferences,
} from '../src/utils/appPreferences';
import { compareSemver, isRemoteUpdateNewer } from '../src/utils/appUpdater';
import { PATCH_NOTES, getNextPatchVersion } from '../src/utils/patchNotes';
import { buildPlainTextTicket } from '../src/components/ThermalTicket';
import {
  clearPasscodeFailures,
  getPasscodeLockoutRemainingMs,
  recordPasscodeFailure,
} from '../src/utils/crypto';
import { escapeCsvCell, serializeCsv } from '../src/utils/printHtmlFrame';
import { detectSoftRestaurantColumns } from '../src/utils/softRestaurantImport';
import app, {
  computeAutofacturaHmac,
  isAllowedLanPrinterPort,
  resetRateLimitersForTest,
  timingSafeEqualStr,
} from '../server/production-bridge.mjs';
import type {
  Branch,
  CashMovementRecord,
  CfdiInvoiceRecord,
  CustomerRecord,
  DailyCut,
  DeliveryOrderRecord,
  Employee,
  ExpenseRecord,
  OrderRecord,
  PosOrderMetadata,
  PurchaseOrderRecord,
} from '../src/types/bizu';

const mockCut: DailyCut = {
  id: 'cut-1',
  ownerId: 'u1',
  date: '2026-12-26',
  branchId: 'br-1',
  branchName: 'Sucursal Centro',
  shift1Manager: 'Ana',
  shift2Manager: 'Luis',
  shift1OpeningFund: 1000,
  shift2OpeningFund: 500,
  shift1ActualCash: 1210.3,
  shift2ActualCash: 600,
  shift1Counted: true,
  shift2Counted: false,
  observations: 'Prueba de cuadre',
  status: 'abierto',
  closedBy: '',
  closedAt: '',
};

test('roundMoney resolves IEEE-754 floating-point drift accurately', () => {
  assert.equal(roundMoney(0.1 + 0.2), 0.3);
  assert.equal(roundMoney(1.005), 1.01);
  assert.equal(roundMoney(19.999), 20);
});

test('computeShiftSummary and computeDaySummary reconcile cash across both shifts', () => {
  const orders: OrderRecord[] = [
    {
      id: 'o1',
      ownerId: 'u1',
      cutId: 'cut-1',
      folio: 'CMD-001',
      shift: '1',
      time: '09:00',
      description: 'Latte',
      paymentMethod: 'efectivo',
      amount: 300.3,
    },
    {
      id: 'o2',
      ownerId: 'u1',
      cutId: 'cut-1',
      folio: 'CMD-002',
      shift: '1',
      time: '10:00',
      description: 'Desayuno',
      paymentMethod: 'tarjeta',
      amount: 250,
    },
    {
      id: 'o3',
      ownerId: 'u1',
      cutId: 'cut-1',
      folio: 'CMD-003',
      shift: '2',
      time: '16:00',
      description: 'Frappe',
      paymentMethod: 'efectivo',
      amount: 120,
    },
  ];
  const expenses: ExpenseRecord[] = [
    {
      id: 'e1',
      ownerId: 'u1',
      cutId: 'cut-1',
      folio: 'GTO-20261226-001',
      shift: '1',
      managerName: 'Ana',
      time: '11:00',
      concept: 'Leche',
      category: 'Insumos',
      amount: 90,
      receiptType: 'ninguno',
      receiptNote: '',
      receiptFileName: '',
      receiptMimeType: '',
      hasAttachment: false,
    },
  ];
  const movements: CashMovementRecord[] = [
    {
      id: 'm1',
      ownerId: 'u1',
      cutId: 'cut-1',
      shift: '2',
      type: 'retiro',
      time: '18:00',
      concept: 'Resguardo',
      amount: 100,
    },
  ];

  const s1 = computeShiftSummary('1', mockCut, orders, expenses, movements);
  assert.equal(s1.expectedCash, 1210.3);
  assert.equal(s1.difference, 0);
  assert.equal(s1.totalSales, 550.3);

  const day = computeDaySummary(mockCut, orders, expenses, movements);
  assert.equal(day.totalSales, 670.3);
  assert.equal(day.totalExpectedCash, 1730.3);
  assert.equal(day.totalDifference, 0);

  assert.equal(nextOrderFolio(orders), 'CMD-004');
  assert.equal(nextExpenseFolio('2026-12-26', expenses), 'GTO-20261226-002');

  const csv = buildDailyCutCsv(mockCut, day, orders, expenses);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('POS & DATA - CORTE DE CAJA DIARIO'));
  assert.ok(csv.includes('CMD-003'));
});

test('posCartCalculations handles modifiers, discounts, IVA included/excluded, and split change', () => {
  const line = computeCartLineTotal(60, 2, [{ priceDelta: 15 }]);
  assert.equal(line, 150);
  assert.equal(computeCartSubtotal([{ lineTotal: 150 }, { lineTotal: 50.1 }]), 200.1);

  const sigA = buildCartLineSignature('p1', [{ groupName: 'B', optionName: '2', priceDelta: 0 }, { groupName: 'A', optionName: '1', priceDelta: 0 }], '  Sin Azúcar ');
  const sigB = buildCartLineSignature('p1', [{ groupName: 'A', optionName: '1', priceDelta: 0 }, { groupName: 'B', optionName: '2', priceDelta: 0 }], 'sin azúcar');
  assert.equal(sigA, sigB);

  const included = calcCartTaxAndTotal(116, 'none', 0, {
    taxEnabled: true,
    taxRatePercent: 16,
    taxIncludedInPrice: true,
  });
  assert.equal(included.total, 116);
  assert.equal(included.taxAmount, 16);

  const excluded = calcCartTaxAndTotal(200, 'percent', 10, {
    taxEnabled: true,
    taxRatePercent: 16,
    taxIncludedInPrice: false,
  });
  assert.equal(excluded.discountAmount, 20);
  assert.equal(excluded.taxAmount, 28.8);
  assert.equal(excluded.total, 208.8);

  const split = computeSplitPaymentBalance({ totalDue: 250, cashTendered: 200, otherPaid: 100 });
  assert.equal(split.paidTotal, 300);
  assert.equal(split.remainingDue, 0);
  assert.equal(split.changeDue, 50);
});

test('offlineSyncQueue generates Firestore-safe folios and detects network failures', () => {
  assert.equal(deriveBranchCode('Sucursal Centro Norte', 'br1'), 'SC');
  const folio = generateCollisionFreeFolio({
    prefix: 'POS',
    branchName: 'Sucursal Centro',
    branchId: 'br1',
    registerCode: 'C1',
  });
  assert.ok(folio.length >= 1 && folio.length <= 32);
  assert.match(folio, /^[A-Z0-9-]+$/);
  assert.equal(isLikelyNetworkError(new Error('Failed to fetch')), true);
  assert.equal(isLikelyNetworkError(new Error('permission-denied')), false);
});

test('pacService validates RFC, CFDI 4.0 generic rules, and escapes XML safely', () => {
  assert.equal(validateRfcMx('XAXX010101000').personType, 'generico');
  assert.equal(validateRfcMx('GODE561231GR8').personType, 'fisica');
  assert.equal(validateRfcMx('BADRFC').valid, false);

  const badGeneric = validateCfdi40Data({
    rfcReceptor: 'XAXX010101000',
    razonSocial: 'PUBLICO EN GENERAL',
    codigoPostal: '06600',
    regimenFiscal: '612',
    usoCfdi: 'G03',
    formaPago: '01',
    total: 100,
  });
  assert.equal(badGeneric.valid, false);

  const xml = buildCfdi40Xml(
    {
      folio: 'FAC-1',
      ticketFolio: 'POS-1',
      date: '2026-12-26',
      issuer: { rfc: 'XAXX010101000', name: 'POS & DATA <MX>', regimen: '616', cp: '06600' },
      receiver: {
        rfc: 'XAXX010101000',
        razonSocial: 'CLIENTE "A"',
        regimenFiscal: '616',
        codigoPostal: '06600',
        usoCfdi: 'S01',
      },
      payment: { formaPago: '01', metodoPago: 'PUE' },
      amounts: { subtotal: 86.21, taxAmount: 13.79, total: 100, taxRatePercent: 16 },
    },
    '12345678-1234-4123-8123-1234567890AB',
    '2026-12-26T12:00:00Z',
    DEFAULT_PAC_CONFIG,
  );
  assert.ok(xml.includes('POS &amp; DATA &lt;MX&gt;'));
  assert.ok(xml.includes('CLIENTE &quot;A&quot;'));
  assert.ok(!xml.includes('<MX>'));
});

test('appPreferences scrubs integration secrets on both save and load', () => {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };
  const prevWindow = (globalThis as { window?: unknown }).window;
  const prevLocal = (globalThis as { localStorage?: unknown }).localStorage;
  (globalThis as { window?: unknown }).window = {};
  (globalThis as { localStorage?: unknown }).localStorage = mockStorage;

  try {
    saveAppPreferences({
      ...DEFAULT_APP_PREFERENCES,
      pacConfig: { ...DEFAULT_APP_PREFERENCES.pacConfig, apiKey: 'sk_live_SECRET' },
      terminalConfig: {
        ...DEFAULT_APP_PREFERENCES.terminalConfig,
        mercadoPagoAccessToken: 'APP_USR_SECRET',
        clipApiKey: 'CLIP_SECRET',
      },
      deliveryConfig: {
        ...DEFAULT_APP_PREFERENCES.deliveryConfig,
        platforms: {
          ...DEFAULT_APP_PREFERENCES.deliveryConfig.platforms,
          uber_eats: {
            ...DEFAULT_APP_PREFERENCES.deliveryConfig.platforms.uber_eats,
            webhookSecret: 'WH_SECRET',
          },
        },
      },
    });

    const rawSaved = store.get('bizuapp_preferences_v1') || '';
    assert.ok(!rawSaved.includes('sk_live_SECRET'));
    assert.ok(!rawSaved.includes('APP_USR_SECRET'));
    assert.ok(!rawSaved.includes('CLIP_SECRET'));
    assert.ok(!rawSaved.includes('WH_SECRET'));

    const loaded = loadAppPreferences();
    assert.equal(loaded.pacConfig.apiKey, '');
    assert.equal(loaded.terminalConfig.mercadoPagoAccessToken, '');
    assert.equal(loaded.terminalConfig.clipApiKey, '');
    assert.equal(loaded.deliveryConfig.platforms.uber_eats.webhookSecret, '');
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
    (globalThis as { localStorage?: unknown }).localStorage = prevLocal;
  }
});

test('production-bridge enforces fail-closed auth, HMAC webhooks, and server capabilities', async () => {
  const prevToken = process.env.POSDATA_BRIDGE_TOKEN;
  const prevWebhook = process.env.DELIVERY_WEBHOOK_SECRET;
  const prevPac = process.env.FACTURAPI_SECRET_KEY;
  const prevMp = process.env.MP_ACCESS_TOKEN;
  const prevClip = process.env.CLIP_API_KEY;
  const prevAuto = process.env.AUTOFACTURA_HMAC_SECRET;

  process.env.POSDATA_BRIDGE_TOKEN = 'test-bridge-token-123';
  delete process.env.DELIVERY_WEBHOOK_SECRET;
  delete process.env.FACTURAPI_SECRET_KEY;
  delete process.env.MP_ACCESS_TOKEN;
  delete process.env.CLIP_API_KEY;
  delete process.env.AUTOFACTURA_HMAC_SECRET;

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Health endpoint reports capability booleans and updated branding
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as {
      ok: boolean;
      service: string;
      capabilities: Record<string, boolean>;
    };
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.service, 'POS & Data Production Server');
    assert.equal(healthJson.capabilities.satPacProxyConfigured, false);
    assert.equal(healthJson.capabilities.deliveryWebhookSecretConfigured, false);

    // 1b. Malformed JSON returns 400 JSON (not HTML stack trace) and arrays are rejected on stamp-cfdi
    const badJsonRes = await fetch(`${baseUrl}/api/sat/stamp-cfdi`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-POSData-Token': 'test-bridge-token-123',
      },
      body: '{invalid-json',
    });
    assert.equal(badJsonRes.status, 400);
    const badJsonBody = (await badJsonRes.json()) as { ok: boolean; error: string };
    assert.equal(badJsonBody.ok, false);

    const arrayBodyRes = await fetch(`${baseUrl}/api/sat/stamp-cfdi`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-POSData-Token': 'test-bridge-token-123',
      },
      body: '[]',
    });
    assert.equal(arrayBodyRes.status, 400);

    // 2. Protected endpoints fail closed (401) without auth
    const unauthSat = await fetch(`${baseUrl}/api/sat/stamp-cfdi`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(unauthSat.status, 401);

    // 3. Authenticated SAT & terminal return 503 when upstream secrets are unset
    const authSat = await fetch(`${baseUrl}/api/sat/stamp-cfdi`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-POSData-Token': 'test-bridge-token-123',
      },
      body: JSON.stringify({ type: 'I' }),
    });
    assert.equal(authSat.status, 503);

    const authTerm = await fetch(`${baseUrl}/api/terminals/payment-intent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-POSData-Token': 'test-bridge-token-123',
      },
      body: JSON.stringify({ provider: 'clip', amount: 150, folio: 'POS-1', terminalSerial: 'SER1' }),
    });
    assert.equal(authTerm.status, 503);

    // 4. Delivery webhook fails closed (503) without DELIVERY_WEBHOOK_SECRET
    const whMissing = await fetch(`${baseUrl}/api/webhooks/delivery/uber_eats`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ externalFolio: 'UE-1', total: 120 }),
    });
    assert.equal(whMissing.status, 503);

    // 5. With secret set: invalid HMAC -> 401, valid HMAC -> 200 and recorded in events
    process.env.DELIVERY_WEBHOOK_SECRET = 'wh-secret-xyz';
    const rawBody = JSON.stringify({ externalFolio: 'UE-99', customerName: 'Ana', total: 225.5 });
    const whBadSig = await fetch(`${baseUrl}/api/webhooks/delivery/uber_eats`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-posdata-signature': 'badhex' },
      body: rawBody,
    });
    assert.equal(whBadSig.status, 401);

    const validSig = crypto.createHmac('sha256', 'wh-secret-xyz').update(rawBody).digest('hex');
    const whOk = await fetch(`${baseUrl}/api/webhooks/delivery/uber_eats`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-posdata-signature': validSig },
      body: rawBody,
    });
    assert.equal(whOk.status, 200);

    const eventsRes = await fetch(`${baseUrl}/api/webhooks/delivery/events`, {
      headers: { 'X-POSData-Token': 'test-bridge-token-123' },
    });
    assert.equal(eventsRes.status, 200);
    const eventsJson = (await eventsRes.json()) as { events: { externalFolio: string }[] };
    assert.ok(eventsJson.events.some((e) => e.externalFolio === 'UE-99'));

    // 6. Autofactura HMAC helper is deterministic and timingSafeEqualStr checks equality
    const code1 = computeAutofacturaHmac('sec-1', 'POS-10', '2026-12-26', 199.5);
    const code2 = computeAutofacturaHmac('sec-1', 'pos-10', '2026-12-26', 199.5);
    const code3 = computeAutofacturaHmac('sec-1', 'POS-10', '2026-12-26', 200);
    assert.equal(code1, code2);
    assert.notEqual(code1, code3);
    assert.match(code1, /^AF-[A-F0-9]{10}$/);
    assert.equal(timingSafeEqualStr('abc', 'abc'), true);
    assert.equal(timingSafeEqualStr('abc', 'abd'), false);
    assert.equal(timingSafeEqualStr('', ''), false);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    process.env.POSDATA_BRIDGE_TOKEN = prevToken;
    process.env.DELIVERY_WEBHOOK_SECRET = prevWebhook;
    process.env.FACTURAPI_SECRET_KEY = prevPac;
    process.env.MP_ACCESS_TOKEN = prevMp;
    process.env.CLIP_API_KEY = prevClip;
    process.env.AUTOFACTURA_HMAC_SECRET = prevAuto;
  }
});

test('firestore.rules enforces key security invariants statically', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const content = fs.readFileSync(rulesPath, 'utf8');
  assert.ok(!/allow\s+[^;]*:\s*if\s+true\s*;/.test(content), 'No wildcard allow if true allowed');
  assert.ok(content.includes("request.auth.token.get('email_verified', false) == true"));
  assert.ok(content.includes("existing().status == 'abierto'"));
  assert.ok(content.includes("existing().status == 'timbrada'"));
  assert.ok(content.includes('isValidModifierGroupIdList(incoming().modifierGroupIds)'));
  assert.ok(content.includes('isValidLinkedOrderIdList(incoming().linkedOrderIds)'));
  assert.ok(content.includes('ownsBranchOrSentinel'));
  assert.ok(content.includes('resource == null && ownsParentCut(cutId)'));
  assert.ok(!content.includes('\\\\-'), 'Avoid escaped hyphen inside matches() char classes');
});

test('sanitizeIsoDate and sanitizeHHMM enforce valid local dates and 24h times', () => {
  assert.equal(sanitizeIsoDate('2026-12-26'), '2026-12-26');
  assert.equal(sanitizeIsoDate('invalid-date'), getTodayIsoDate());
  assert.equal(sanitizeIsoDate(''), getTodayIsoDate());

  assert.equal(sanitizeHHMM('00:00'), '00:00');
  assert.equal(sanitizeHHMM('23:59'), '23:59');
  assert.equal(sanitizeHHMM('25:00', '12:00'), '12:00');
  assert.equal(sanitizeHHMM('12:99', '09:30'), '09:30');
  assert.equal(sanitizeHHMM(undefined, '08:15'), '08:15');
});

test('serializePosMetadataCompact always outputs valid JSON within 6000 chars', () => {
  const longItems = Array.from({ length: 150 }, (_, idx) => ({
    productId: `prod-${idx}`,
    sku: `SKU-${idx}`,
    name: `Producto artesanal con nombre largo número ${idx} edición especial`,
    category: 'Bebidas',
    qty: 2,
    unitPrice: 75,
    lineTotal: 150,
    note: 'Sin azúcar extra, con leche deslactosada y jarabe de vainilla adicional',
  }));
  const meta: PosOrderMetadata = {
    items: longItems,
    subtotal: 22500,
    discountType: 'none',
    discountValue: 0,
    discountAmount: 0,
    taxAmount: 3600,
    taxRate: 0.16,
    taxIncluded: false,
    total: 26100,
    paymentBreakdown: [{ method: 'efectivo', amount: 26100 }],
    cashTendered: 26100,
    changeDue: 0,
    accountName: 'Mesa 4',
    customerName: 'Cliente Frecuente',
  };

  const json = serializePosMetadataCompact(meta);
  assert.ok(json.length <= 6000, `Expected <= 6000 chars, got ${json.length}`);
  const parsed = JSON.parse(json) as { items: unknown[]; total: number };
  assert.ok(Array.isArray(parsed.items));
  assert.ok(parsed.items.length > 0 && parsed.items.length < longItems.length);
  assert.equal(parsed.total, 26100);
});

test('flushOfflineQueue recovers ops left in syncing state', async () => {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };
  const prevWindow = (globalThis as { window?: unknown }).window;
  const prevLocal = (globalThis as { localStorage?: unknown }).localStorage;
  (globalThis as { window?: unknown }).window = {};
  (globalThis as { localStorage?: unknown }).localStorage = mockStorage;

  try {
    const queued = await enqueueOfflineOp({
      kind: 'pos_sale',
      label: 'Venta prueba offline',
      amount: 120,
      branchId: 'br-1',
      cutId: 'cut-1',
      folio: 'POS-TEST-1',
      payload: { total: 120 },
    });
    const raw = JSON.parse(store.get('bizuapp_offline_queue_fallback_v1') || '[]') as {
      id: string;
      status: string;
    }[];
    raw[0].status = 'syncing';
    store.set('bizuapp_offline_queue_fallback_v1', JSON.stringify(raw));

    const executed: string[] = [];
    const res = await flushOfflineQueue(async (op) => {
      executed.push(op.id);
    });
    assert.deepEqual(executed, [queued.id]);
    assert.equal(res.synced, 1);
    assert.equal(res.remaining, 0);
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
    (globalThis as { localStorage?: unknown }).localStorage = prevLocal;
  }
});

test('receivePurchaseOrderIntoStock rejects already received or cancelled POs', async () => {
  const basePo: PurchaseOrderRecord = {
    id: 'po-1',
    ownerId: 'u1',
    branchId: 'br-1',
    folio: 'OC-001',
    date: '2026-12-26',
    supplierId: 'sup-1',
    supplierName: 'Proveedor Demo',
    supplierPhone: '5512345678',
    status: 'recibida',
    itemsJson: '[]',
    totalCost: 0,
    notes: '',
  };

  await assert.rejects(
    () =>
      receivePurchaseOrderIntoStock('u1', basePo, [], [], {
        date: '2026-12-26',
        time: '12:00',
        operatorName: 'Admin',
      }),
    /ya fue recibida o cancelada/,
  );

  await assert.rejects(
    () =>
      receivePurchaseOrderIntoStock('u1', { ...basePo, status: 'cancelada' }, [], [], {
        date: '2026-12-26',
        time: '12:00',
        operatorName: 'Admin',
      }),
    /ya fue recibida o cancelada/,
  );
});

test('production-bridge serves security headers, enforces rate limits, and blocks autofactura replay', async () => {
  const prevPublicLimit = process.env.POSDATA_PUBLIC_RATE_LIMIT;
  const prevWebhook = process.env.DELIVERY_WEBHOOK_SECRET;
  const prevAuto = process.env.AUTOFACTURA_HMAC_SECRET;
  const prevPac = process.env.FACTURAPI_SECRET_KEY;
  const prevAdminEmails = process.env.POSDATA_ALLOWED_ADMIN_EMAILS;
  const origFetch = globalThis.fetch;

  resetRateLimitersForTest();
  process.env.POSDATA_PUBLIC_RATE_LIMIT = '5';
  process.env.DELIVERY_WEBHOOK_SECRET = 'wh-rate-secret';
  process.env.AUTOFACTURA_HMAC_SECRET = 'auto-hmac-secret';
  process.env.FACTURAPI_SECRET_KEY = 'sk_test_facturapi_dummy';
  process.env.POSDATA_ALLOWED_ADMIN_EMAILS = 'admin@posdata.test';

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const healthRes = await origFetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('x-frame-options'), 'DENY');
    assert.equal(healthRes.headers.get('cross-origin-opener-policy'), 'same-origin-allow-popups');
    assert.ok(healthRes.headers.get('content-security-policy')?.includes("frame-ancestors 'none'"));
    assert.ok(healthRes.headers.get('permissions-policy')?.includes('camera=(self)'));
    const healthData = (await healthRes.json()) as { capabilities: { adminAllowlistConfigured: boolean } };
    assert.equal(healthData.capabilities.adminAllowlistConfigured, true);

    // Stub Facturapi upstream call so autofactura stamp succeeds and gets recorded for anti-replay
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = String(input);
      if (urlStr.includes('facturapi.io')) {
        return new Response(JSON.stringify({ id: 'inv_replay_1', uuid: 'UUID-REPLAY-001' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return origFetch(input, init);
    }) as typeof fetch;

    const validCode = computeAutofacturaHmac('auto-hmac-secret', 'POS-777', '2026-12-26', 350);
    const baseAutoBody = {
      ticketFolio: 'POS-777',
      date: '2026-12-26',
      total: 350,
      verificationCode: validCode,
      receiver: {
        rfc: 'XAXX010101000',
        razonSocial: 'PUBLICO EN GENERAL',
        codigoPostal: '06600',
        regimenFiscal: '616',
        usoCfdi: 'S01',
      },
      payment: { formaPago: '01', metodoPago: 'PUE' },
    };

    const badDateRes = await origFetch(`${baseUrl}/api/autofactura/stamp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...baseAutoBody, date: '26/12/2026' }),
    });
    assert.equal(badDateRes.status, 400);

    const badCodeRes = await origFetch(`${baseUrl}/api/autofactura/stamp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...baseAutoBody, verificationCode: 'AF-WRONG00001' }),
    });
    assert.equal(badCodeRes.status, 403);

    const firstStamp = await origFetch(`${baseUrl}/api/autofactura/stamp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(baseAutoBody),
    });
    assert.equal(firstStamp.status, 200);

    const replayStamp = await origFetch(`${baseUrl}/api/autofactura/stamp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(baseAutoBody),
    });
    assert.equal(replayStamp.status, 409);

    // 5th public call (badDate, badCode, first, replay = 4 + 1 webhook = 5), then 6th triggers 429
    const body5 = JSON.stringify({ externalFolio: 'RL-1', total: 10 });
    const sig5 = crypto.createHmac('sha256', 'wh-rate-secret').update(body5).digest('hex');
    const wh5 = await origFetch(`${baseUrl}/api/webhooks/delivery/uber_eats`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-posdata-signature': sig5 },
      body: body5,
    });
    assert.equal(wh5.status, 200);

    const wh6 = await origFetch(`${baseUrl}/api/webhooks/delivery/uber_eats`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-posdata-signature': sig5 },
      body: body5,
    });
    assert.equal(wh6.status, 429);
    assert.ok(Number(wh6.headers.get('retry-after')) >= 1);
  } finally {
    globalThis.fetch = origFetch;
    resetRateLimitersForTest();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    process.env.POSDATA_PUBLIC_RATE_LIMIT = prevPublicLimit;
    process.env.DELIVERY_WEBHOOK_SECRET = prevWebhook;
    process.env.AUTOFACTURA_HMAC_SECRET = prevAuto;
    process.env.FACTURAPI_SECRET_KEY = prevPac;
    process.env.POSDATA_ALLOWED_ADMIN_EMAILS = prevAdminEmails;
  }
});

test('passcode lockout blocks after 5 failed attempts and resets on clear', () => {
  const scope = 'test_pin_scope';
  clearPasscodeFailures(scope);
  const t0 = 1_000_000;
  for (let i = 1; i <= 4; i += 1) {
    const r = recordPasscodeFailure(scope, t0 + i * 100);
    assert.equal(r.lockedMs, 0);
    assert.equal(r.remainingBeforeLock, 5 - i);
  }
  const locked = recordPasscodeFailure(scope, t0 + 500);
  assert.equal(locked.lockedMs, 60_000);
  assert.ok(getPasscodeLockoutRemainingMs(scope, t0 + 1000) > 50_000);
  clearPasscodeFailures(scope);
  assert.equal(getPasscodeLockoutRemainingMs(scope, t0 + 1000), 0);
});

test('CSV and daily-cut exports neutralize formula injection while keeping negative numbers', () => {
  assert.equal(escapeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"`);
  assert.equal(escapeCsvCell('+1+1'), "'+1+1");
  assert.equal(escapeCsvCell('@SUM(A1:A2)'), "'@SUM(A1:A2)");
  assert.equal(escapeCsvCell('-12.50'), '-12.50');
  assert.equal(escapeCsvCell(-45), '-45');
  assert.equal(escapeCsvCell('-A1'), "'-A1");

  const csv = serializeCsv(['Concepto', 'Monto'], [['=HYPERLINK("http://evil")', '-19.90']]);
  assert.ok(csv.includes(`"'=HYPERLINK(""http://evil"")"`));
  assert.ok(csv.includes('-19.90'));

  const day = computeDaySummary(mockCut, [], [], []);
  const cutCsv = buildDailyCutCsv(
    mockCut,
    day,
    [
      {
        id: 'o-evil',
        ownerId: 'u1',
        cutId: 'cut-1',
        folio: 'CMD-999',
        shift: '1',
        time: '12:00',
        description: '=1+1',
        paymentMethod: 'efectivo',
        amount: 50,
      },
    ],
    [],
  );
  assert.ok(cutCsv.includes("'=1+1"));
});

test('native-desktop Electron main process preserves sandbox, IPC sender check, and URL allowlist', () => {
  const mainPath = path.resolve(process.cwd(), 'native-desktop/main.cjs');
  const content = fs.readFileSync(mainPath, 'utf8');
  assert.ok(content.includes('sandbox: true'));
  assert.ok(content.includes('isTrustedIpcSender'));
  assert.ok(content.includes("mainWindow.webContents.on('will-navigate'"));
  assert.ok(content.includes("parsed.protocol !== 'https:' && parsed.protocol !== 'http:'"));
});

test('roundMoney edge cases and splitAmountExactCents preserve cent conservation', () => {
  assert.equal(roundMoney(-1.005), -1.01);
  assert.equal(Object.is(roundMoney(-0.001), 0), true);
  assert.equal(roundMoney(Number.NaN), 0);
  assert.equal(roundMoney(Number.POSITIVE_INFINITY), 0);

  const split3 = splitAmountExactCents(100, 3);
  assert.deepEqual(split3, [33.34, 33.33, 33.33]);
  assert.equal(
    roundMoney(split3.reduce((s, n) => s + n, 0)),
    100,
  );
  assert.deepEqual(splitAmountExactCents(10, 0), []);
});

test('payroll computeDateRangeDays is DST-safe and zero attendance yields zero base pay', () => {
  assert.equal(computeDateRangeDays('2026-03-07', '2026-03-10'), 4);
  assert.equal(computeDateRangeDays('2026-10-31', '2026-11-02'), 3);

  const emp: Employee = {
    id: 'emp-1',
    ownerId: 'u1',
    branchId: 'br-1',
    name: 'Carlos',
    role: 'Cajero',
    salaryType: 'semanal',
    baseSalary: 2100,
    commissionPercent: 0,
    active: true,
  };
  assert.equal(estimateBasePayForPeriod(emp, 0, 0, 7), 0);
  assert.equal(estimateBasePayForPeriod(emp, 2400, 6, 7), 2100);
});

test('computeOrderRefundableState calculates proportional discount/tax lines and caps against prior refunds', () => {
  // Subtotal 200 -> 10% discount + 16% tax => total 208.80 (effectiveRatio = 1.044)
  const firstRefund = computeOrderRefundableState({
    orderAmount: 208.8,
    posMeta: {
      subtotal: 200,
      total: 208.8,
      items: [
        { productId: 'p1', name: 'Café A', qty: 1, unitPrice: 100, lineTotal: 100 },
        { productId: 'p2', name: 'Café B', qty: 1, unitPrice: 100, lineTotal: 100 },
      ],
    },
    priorRefundsTotal: 0,
    returnQtys: { 0: 1 },
    fallbackDescription: 'Ticket',
  });
  assert.equal(firstRefund.exceedsRemaining, false);
  assert.equal(firstRefund.total, 104.4);
  assert.equal(firstRefund.remainingRefundable, 208.8);

  const overRefund = computeOrderRefundableState({
    orderAmount: 208.8,
    posMeta: {
      subtotal: 200,
      total: 208.8,
      items: [
        { productId: 'p1', name: 'Café A', qty: 1, unitPrice: 100, lineTotal: 100 },
        { productId: 'p2', name: 'Café B', qty: 1, unitPrice: 100, lineTotal: 100 },
      ],
    },
    priorRefundsTotal: 150,
    returnQtys: { 0: 1 },
    fallbackDescription: 'Ticket',
  });
  assert.equal(overRefund.remainingRefundable, 58.8);
  assert.equal(overRefund.exceedsRemaining, true);
});

test('buildCustomerCrmProfiles excludes cancelled CFDIs and cancelled delivery orders from totals', () => {
  const branches: Branch[] = [
    { id: 'br-1', ownerId: 'u1', name: 'Centro', address: 'Calle 1', active: true },
  ];
  const customers: CustomerRecord[] = [
    {
      id: 'c1',
      ownerId: 'u1',
      branchId: 'br-1',
      name: 'María Pérez',
      phone: '5511223344',
      email: 'maria@example.com',
      rfc: 'PEMM900101AB1',
      razonSocial: 'MARIA PEREZ',
      regimenFiscal: '612',
      codigoPostal: '06000',
      usoCfdi: 'G03',
      tags: '',
      reference: '',
      notes: '',
      visitsCount: 3,
      totalSpent: 500,
      loyaltyPoints: 50,
      storeCreditBalance: 20,
      active: true,
    },
  ];
  const cfdiInvoices: CfdiInvoiceRecord[] = [
    {
      id: 'cf-1',
      ownerId: 'u1',
      branchId: 'br-1',
      folio: 'FAC-1',
      ticketFolio: 'POS-1',
      date: '2026-12-20',
      rfcReceptor: 'PEMM900101AB1',
      razonSocial: 'MARIA PEREZ',
      regimenFiscal: '612',
      codigoPostal: '06000',
      usoCfdi: 'G03',
      metodoPago: 'PUE',
      formaPago: '01',
      subtotal: 100,
      taxAmount: 16,
      total: 116,
      status: 'timbrada',
      uuidFiscal: 'UUID-1',
      notes: '',
    },
    {
      id: 'cf-2',
      ownerId: 'u1',
      branchId: 'br-1',
      folio: 'FAC-2',
      ticketFolio: 'POS-2',
      date: '2026-12-21',
      rfcReceptor: 'PEMM900101AB1',
      razonSocial: 'MARIA PEREZ',
      regimenFiscal: '612',
      codigoPostal: '06000',
      usoCfdi: 'G03',
      metodoPago: 'PUE',
      formaPago: '01',
      subtotal: 500,
      taxAmount: 80,
      total: 580,
      status: 'cancelada',
      uuidFiscal: 'UUID-2',
      notes: '',
    },
  ];
  const deliveryOrders: DeliveryOrderRecord[] = [
    {
      id: 'dl-1',
      ownerId: 'u1',
      branchId: 'br-1',
      platform: 'uber_eats',
      externalFolio: 'DL-1',
      customerName: 'María Pérez',
      customerPhone: '5511223344',
      deliveryAddress: 'Calle 1',
      itemsJson: '[]',
      subtotal: 200,
      commissionPercent: 0,
      commissionAmount: 0,
      netAmount: 200,
      status: 'enviado',
      linkedCutId: 'cut-1',
      linkedOrderId: '',
      notes: '',
      date: '2026-12-20',
      time: '12:00',
    },
    {
      id: 'dl-2',
      ownerId: 'u1',
      branchId: 'br-1',
      platform: 'uber_eats',
      externalFolio: 'DL-2',
      customerName: 'María Pérez',
      customerPhone: '5511223344',
      deliveryAddress: 'Calle 1',
      itemsJson: '[]',
      subtotal: 400,
      commissionPercent: 0,
      commissionAmount: 0,
      netAmount: 400,
      status: 'cancelado',
      linkedCutId: 'cut-1',
      linkedOrderId: '',
      notes: '',
      date: '2026-12-21',
      time: '13:00',
    },
  ];

  const profiles = buildCustomerCrmProfiles({
    customers,
    branches,
    receivables: [],
    quotes: [],
    cfdiInvoices,
    deliveryOrders,
    orders: [],
  });
  assert.equal(profiles.length, 1);
  assert.equal(profiles[0].totalCfdiAmount, 116);
  assert.equal(profiles[0].totalDeliveryAmount, 200);
});

test('production-bridge reports securityPosture and injects deterministic idempotency keys for SAT & MP', async () => {
  const prevToken = process.env.POSDATA_BRIDGE_TOKEN;
  const prevPac = process.env.FACTURAPI_SECRET_KEY;
  const prevMp = process.env.MP_ACCESS_TOKEN;
  const origFetch = globalThis.fetch;

  process.env.POSDATA_BRIDGE_TOKEN = 'test-idem-token-999';
  process.env.FACTURAPI_SECRET_KEY = 'sk_test_facturapi_dummy';
  process.env.MP_ACCESS_TOKEN = 'TEST_MP_TOKEN_DUMMY';
  resetRateLimitersForTest();

  const capturedCalls: { url: string; headers: Record<string, string>; body: string }[] = [];
  const server = app.listen(0);
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.startsWith(baseUrl)) {
      return origFetch(input, init);
    }
    const hdrs: Record<string, string> = {};
    if (init?.headers && typeof init.headers === 'object' && !Array.isArray(init.headers)) {
      for (const [k, v] of Object.entries(init.headers as Record<string, string>)) {
        hdrs[k] = String(v);
      }
    }
    capturedCalls.push({
      url,
      headers: hdrs,
      body: typeof init?.body === 'string' ? init.body : '',
    });
    return new Response(JSON.stringify({ id: 'ext_ok_1', uuid: 'UUID-1', status: 'valid' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const healthRes = await origFetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as {
      ok: boolean;
      securityPosture?: { rateLimitEnabled: boolean; idempotencyKeysEnabled: boolean };
    };
    assert.equal(health.ok, true);
    assert.equal(health.securityPosture?.rateLimitEnabled, true);
    assert.equal(health.securityPosture?.idempotencyKeysEnabled, true);

    const satRes = await origFetch(`${baseUrl}/api/sat/stamp-cfdi`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-POSData-Token': 'test-idem-token-999',
      },
      body: JSON.stringify({
        type: 'I',
        folio_number: 42,
        customer: { tax_id: 'XAXX010101000', legal_name: 'PUBLICO', tax_system: '616', address: { zip: '06000' } },
      }),
    });
    assert.equal(satRes.status, 200);

    const mpRes = await origFetch(`${baseUrl}/api/terminals/payment-intent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-POSData-Token': 'test-idem-token-999',
      },
      body: JSON.stringify({
        provider: 'mercado_pago_point',
        amount: 250.5,
        folio: 'POS-42',
        deviceId: 'DEV-001',
      }),
    });
    assert.equal(mpRes.status, 200);

    const satCall = capturedCalls.find((c) => c.url.includes('facturapi.io'));
    assert.ok(satCall, 'Expected Facturapi call');
    const satPayload = JSON.parse(satCall.body) as { idempotency_key?: string };
    assert.equal(satPayload.idempotency_key, 'POSDATA-CFDI-42-XAXX010101000');

    const mpCall = capturedCalls.find((c) => c.url.includes('api.mercadopago.com'));
    assert.ok(mpCall, 'Expected Mercado Pago call');
    assert.equal(mpCall.headers['X-Idempotency-Key'], 'posdata-mp-POS-42-25050');
  } finally {
    globalThis.fetch = origFetch;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    process.env.POSDATA_BRIDGE_TOKEN = prevToken;
    process.env.FACTURAPI_SECRET_KEY = prevPac;
    process.env.MP_ACCESS_TOKEN = prevMp;
  }
});

test('Windows NSIS traditional wizard config, build assets, local-first Electron main.cjs, and Android icons are valid', () => {
  const pkgPath = path.resolve(process.cwd(), 'native-desktop/package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
    author?: string;
    scripts?: Record<string, string>;
    build: {
      compression?: string;
      nsis: Record<string, unknown>;
    };
  };
  assert.ok(pkg.author, 'native-desktop/package.json must declare author');
  assert.ok(
    pkg.scripts?.['dist:win']?.includes('ensure-build-assets.cjs'),
    'dist:win must run ensure-build-assets.cjs before electron-builder',
  );
  assert.ok(
    fs.existsSync(path.resolve(process.cwd(), 'native-desktop/ensure-build-assets.cjs')),
    'native-desktop/ensure-build-assets.cjs must exist',
  );
  assert.equal(pkg.build.compression, 'maximum');
  assert.equal(pkg.build.nsis.oneClick, false);
  assert.equal(pkg.build.nsis.perMachine, true);
  assert.equal(pkg.build.nsis.allowElevation, true);
  assert.equal(pkg.build.nsis.allowToChangeInstallationDirectory, true);
  assert.equal(pkg.build.nsis.language, '1034');
  assert.equal(pkg.build.nsis.license, 'build/LICENCIA-ES.txt');
  assert.equal(pkg.build.nsis.include, 'build/installer.nsh');
  assert.equal(pkg.build.nsis.installerSidebar, 'build/installerSidebar.bmp');
  assert.equal(pkg.build.nsis.installerHeader, 'build/installerHeader.bmp');

  const icoBuf = fs.readFileSync(path.resolve(process.cwd(), 'native-desktop/build/icon.ico'));
  assert.equal(icoBuf.subarray(0, 4).toString('hex'), '00000100');

  for (const bmpRel of ['native-desktop/build/installerSidebar.bmp', 'native-desktop/build/installerHeader.bmp']) {
    const bmp = fs.readFileSync(path.resolve(process.cwd(), bmpRel));
    assert.equal(bmp.subarray(0, 2).toString('ascii'), 'BM');
    assert.equal(bmp.readUInt32LE(14), 40, `${bmpRel} must use 40-byte BITMAPINFOHEADER`);
    assert.equal(bmp.readUInt16LE(28), 24, `${bmpRel} must be 24-bit RGB BMP`);
  }

  const licBuf = fs.readFileSync(path.resolve(process.cwd(), 'native-desktop/build/LICENCIA-ES.txt'));
  assert.equal(licBuf[0], 0xef);
  assert.equal(licBuf[1], 0xbb);
  assert.equal(licBuf[2], 0xbf);

  const nsh = fs.readFileSync(path.resolve(process.cwd(), 'native-desktop/build/installer.nsh'), 'utf8');
  assert.ok(nsh.includes('MUI_PAGE_WELCOME'));

  const mainCjs = fs.readFileSync(path.resolve(process.cwd(), 'native-desktop/main.cjs'), 'utf8');
  assert.ok(mainCjs.includes("app.setAppUserModelId('com.posdata.app')"));
  assert.ok(mainCjs.includes('proxyApiRequest'));
  assert.ok(mainCjs.includes('await startBundledWebServer()'));
  assert.ok(mainCjs.includes('sandbox: true'));
  assert.ok(mainCjs.includes('isTrustedIpcSender'));

  assert.ok(
    fs.existsSync(path.resolve(process.cwd(), 'native-android/icons/mipmap-xxxhdpi/ic_launcher.png')),
    'Android xxxhdpi launcher icon must exist',
  );
});

test('buildPlainTextTicket displays only concept and total amount in DETALLE DE SALIDAS (no GTO code or time)', () => {
  const expenses: ExpenseRecord[] = [
    {
      id: 'exp-1',
      ownerId: 'u1',
      cutId: 'cut-1',
      folio: 'GTO-20261226-001',
      shift: '1',
      managerName: 'Ana',
      time: '10:30',
      concept: 'Leche deslactosada 12L',
      category: 'Insumos',
      amount: 285.5,
      receiptType: 'nota',
      receiptNote: '',
      receiptFileName: '',
      receiptMimeType: '',
      hasAttachment: false,
    },
  ];
  const day = computeDaySummary(mockCut, [], expenses, []);
  const txt = buildPlainTextTicket(mockCut, day, expenses, true);
  assert.ok(txt.includes('Leche deslactosada 12L'), 'Expected expense concept in plain-text ticket');
  assert.ok(txt.includes('$285.50'), 'Expected total amount in plain-text ticket');
  assert.ok(!txt.includes('GTO-20261226-001'), 'GTO folio code must not appear in DETALLE DE SALIDAS');
  assert.ok(!txt.includes('10:30'), 'Timestamp must not appear in DETALLE DE SALIDAS');
});

test('mergeLiveCutDataset immediately updates entries and exits across summary datasets', () => {
  const staleSummary = computeDaySummary(mockCut, [], [], []);
  const staleDatasets = [
    { cut: mockCut, orders: [], expenses: [], movements: [], summary: staleSummary },
  ];

  const liveOrders: OrderRecord[] = [
    {
      id: 'ord-live',
      ownerId: 'u1',
      cutId: mockCut.id,
      folio: 'CMD-001',
      shift: '1',
      time: '09:15',
      description: 'Venta en efectivo',
      paymentMethod: 'efectivo',
      amount: 450,
    },
  ];
  const liveExpenses: ExpenseRecord[] = [
    {
      id: 'exp-live',
      ownerId: 'u1',
      cutId: mockCut.id,
      folio: 'GTO-20261226-001',
      shift: '1',
      managerName: 'Ana',
      time: '09:40',
      concept: 'Hielo purificado',
      category: 'Insumos',
      amount: 75,
      receiptType: 'ninguno',
      receiptNote: '',
      receiptFileName: '',
      receiptMimeType: '',
      hasAttachment: false,
    },
  ];
  const liveMovements: CashMovementRecord[] = [
    {
      id: 'mov-live-in',
      ownerId: 'u1',
      cutId: mockCut.id,
      shift: '1',
      type: 'entrada',
      time: '09:50',
      concept: 'Cambio en monedas',
      amount: 200,
    },
  ];
  const liveSummary = computeDaySummary(mockCut, liveOrders, liveExpenses, liveMovements);
  const liveDataset = {
    cut: mockCut,
    orders: liveOrders,
    expenses: liveExpenses,
    movements: liveMovements,
    summary: liveSummary,
  };

  const merged = mergeLiveCutDataset(staleDatasets, liveDataset);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].summary.totalSales, 450);
  assert.equal(merged[0].summary.totalExpenses, 75);
  assert.equal(merged[0].summary.totalCashEntries, 200);
  assert.equal(merged[0].summary.totalExpectedCash, 2075);

  const inserted = mergeLiveCutDataset([], liveDataset);
  assert.equal(inserted.length, 1);
  assert.equal(inserted[0].summary.totalSales, 450);
});

test('version is bumped to 1.0.3 and GitHub-linked update comparison & release pipeline are wired', () => {
  assert.equal(APP_VERSION, '1.0.3');

  const rootPkg = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8'),
  ) as { version: string };
  const desktopPkg = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'native-desktop/package.json'), 'utf8'),
  ) as { version: string };
  const androidPkg = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'native-android/package.json'), 'utf8'),
  ) as { version: string };
  const versionManifest = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'public/version.json'), 'utf8'),
  ) as { version: string; repo?: string };

  assert.equal(rootPkg.version, '1.0.3');
  assert.equal(desktopPkg.version, '1.0.3');
  assert.equal(androidPkg.version, '1.0.3');
  assert.equal(versionManifest.version, '1.0.3');
  assert.equal(versionManifest.repo, 'nebulacaptain/BizuApp-Beta-Test');

  assert.ok(compareSemver('1.0.3', '1.0.2') > 0);
  assert.ok(compareSemver('1.1.0', '1.0.9') > 0);
  assert.equal(compareSemver('v1.0.0', '1.0.0'), 0);
  assert.ok(compareSemver('0.9.9', '1.0.0') < 0);

  assert.equal(
    isRemoteUpdateNewer({
      currentVersion: '1.0.2',
      currentBuildId: '1.0.2-r10-abc12345',
      remoteVersion: '1.0.3',
      remoteBuildId: '1.0.3-r11-def67890',
    }),
    true,
  );
  assert.equal(
    isRemoteUpdateNewer({
      currentVersion: '1.0.0',
      currentBuildId: '1.0.0-r10-abc12345',
      remoteVersion: '1.0.0',
      remoteBuildId: '1.0.0-r11-def67890',
    }),
    true,
  );
  assert.equal(
    isRemoteUpdateNewer({
      currentVersion: '1.0.0',
      currentBuildId: '1.0.0-r10-abc12345',
      remoteVersion: '1.0.0',
      remoteBuildId: '1.0.0-r10-abc12345',
    }),
    false,
  );
  assert.equal(
    isRemoteUpdateNewer({
      currentVersion: '1.0.0',
      currentBuildId: '1.0.0-r10-abc12345',
      remoteVersion: '0.9.9',
      remoteBuildId: '0.9.9-r9',
    }),
    false,
  );

  const workflow = fs.readFileSync(
    path.resolve(process.cwd(), '.github/workflows/build-exe-apk.yml'),
    'utf8',
  );
  assert.ok(workflow.includes('contents: write'));
  assert.ok(workflow.includes('gh release create'));
  assert.ok(workflow.includes('latest-version.json'));

  const mainCjs = fs.readFileSync(
    path.resolve(process.cwd(), 'native-desktop/main.cjs'),
    'utf8',
  );
  assert.ok(mainCjs.includes("ipcMain.handle('bizu:checkGithubUpdate'"));
  assert.ok(mainCjs.includes("ipcMain.handle('bizu:openUpdateDownload'"));
  assert.ok(mainCjs.includes('isAllowedGithubUpdateUrl'));

  const exeBat = fs.readFileSync(
    path.resolve(process.cwd(), 'native-desktop/Compilar-EXE.bat'),
    'utf8',
  );
  assert.ok(exeBat.includes('cd /d "%~dp0"'), 'Compilar-EXE.bat must anchor working directory');
  assert.ok(
    exeBat.includes('CSC_IDENTITY_AUTO_DISCOVERY=false'),
    'Compilar-EXE.bat must disable unsigned code-signing auto-discovery',
  );

  const apkBat = fs.readFileSync(
    path.resolve(process.cwd(), 'native-android/Compilar-APK.bat'),
    'utf8',
  );
  assert.ok(apkBat.includes('cd /d "%~dp0"'), 'Compilar-APK.bat must anchor working directory');
});

test('BranchGateScreen does not snap selectedId back to preselectedBranchId and SettingsView has Negocio y Caja branch switcher', () => {
  const gateSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/BranchGateScreen.tsx'),
    'utf8',
  );
  assert.ok(
    gateSrc.includes('lastAppliedPreselectionRef'),
    'BranchGateScreen must track applied preselection via ref so clicking another branch is not overridden',
  );
  assert.ok(
    !gateSrc.includes('[activeBranches, preselectedBranchId, selectedId]'),
    'BranchGateScreen preselection effect must not re-run on every selectedId change',
  );

  const settingsSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/SettingsView.tsx'),
    'utf8',
  );
  assert.ok(
    settingsSrc.includes('Sucursal Activa y Cambio de Sucursal'),
    'SettingsView Negocio y Caja must expose the branch switcher section',
  );
  assert.ok(
    settingsSrc.includes('id="settings-branch-selector"'),
    'SettingsView must provide an accessible branch selector control',
  );
  assert.ok(
    settingsSrc.includes('id="settings-branch-passcode"') &&
      settingsSrc.includes('verifyBranchPasscode') &&
      !settingsSrc.includes("activeOperatorSession?.type === 'employee' && target.passcodeHash"),
    'SettingsView must always require branch PIN verification regardless of operator role',
  );

  const multiBranchSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/MultiBranchDashboardView.tsx'),
    'utf8',
  );
  assert.ok(
    multiBranchSrc.includes('verifyBranchPasscode') &&
      multiBranchSrc.includes('id="multibranch-pin-input"'),
    'MultiBranchDashboardView must require branch PIN verification before switching branches',
  );
});

test('detectSoftRestaurantColumns prefers selling price over purchase/cost or zero-valued columns', () => {
  const headersWithCostFirst = [
    'Clave',
    'Descripción',
    'Grupo',
    'Precio de Compra',
    'Precio Sin Impuestos',
    'Precio Con Impuestos',
  ];
  const map1 = detectSoftRestaurantColumns(headersWithCostFirst);
  assert.equal(map1.priceCol, 5, 'Should select Precio Con Impuestos over Precio de Compra');
  assert.equal(map1.costCol, 3, 'Should assign Precio de Compra to costCol');

  const headersWithEmptyPrecio = ['Clave', 'Producto', 'Precio', 'Precio 1', 'Costo'];
  const sampleRows = [
    ['001', 'Capuccino', '0', '$65.00 MXN', '18'],
    ['002', 'Latte', '', '$72.50 M.N.', '20'],
  ];
  const map2 = detectSoftRestaurantColumns(headersWithEmptyPrecio, sampleRows);
  assert.equal(
    map2.priceCol,
    3,
    'When sampleRows shows Precio is 0/empty, should auto-select non-zero Precio 1 column',
  );
});

test('SettingsView renames only migracion tab to Base de Datos, enforces Owner/Admin permissions, and POS syncs catalog prices', () => {
  const settingsSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/SettingsView.tsx'),
    'utf8',
  );
  assert.ok(
    settingsSrc.includes("id: 'migracion'") && settingsSrc.includes("label: 'Base de Datos'"),
    'SettingsView migracion tab must be labeled Base de Datos',
  );
  assert.ok(
    !settingsSrc.includes("label: 'Migrar base de datos'"),
    'Old Migrar base de datos tab label must be replaced in SettingsView',
  );

  const dbPanelSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/SoftRestaurantMigrationPanel.tsx'),
    'utf8',
  );
  assert.ok(
    dbPanelSrc.includes("const canManageDatabase = Boolean(isAdmin || activeOperatorSession?.type === 'owner')"),
    'Base de Datos panel must gate add/edit/delete/import actions strictly to Owner or Admin',
  );
  assert.ok(
    dbPanelSrc.includes('xl:grid-cols-12') && dbPanelSrc.includes('xl:col-span-7') && dbPanelSrc.includes('xl:col-span-5'),
    'Base de Datos panel must use a compact 12-column desktop split layout',
  );
  assert.ok(
    dbPanelSrc.includes('handleQuickAddProduct') && dbPanelSrc.includes('handleConfirmBulkDelete'),
    'Base de Datos panel must support both adding and deleting by category',
  );

  const posSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/PointOfSaleView.tsx'),
    'utf8',
  );
  assert.ok(
    posSrc.includes('manualPriceOverride') &&
      posSrc.includes('Keep unsent, non-overridden cart line prices & names synchronized'),
    'PointOfSaleView must keep unsent cart line prices synchronized with registered catalog prices',
  );
  assert.ok(
    posSrc.includes('lg:col-span-8') &&
      posSrc.includes('lg:col-span-4') &&
      posSrc.includes('xl:grid-cols-5 2xl:grid-cols-6'),
    'PointOfSaleView must use optimized 8/4 desktop layout with dense product grid on PC',
  );
});

test('TicketCustomizer includes 2 additional presets and supports left/center/right logo alignment across tickets', () => {
  const customizerSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/TicketCustomizer.tsx'),
    'utf8',
  );
  assert.ok(
    customizerSrc.includes("applyQuickPreset('restaurante')") &&
      customizerSrc.includes("applyQuickPreset('fiscal')"),
    'TicketCustomizer must expose Restaurante / Comanda and Ejecutivo / Fiscal presets',
  );
  assert.ok(
    (customizerSrc.includes("updateField('logoAlign'") || customizerSrc.includes('logoAlign: id')) &&
      customizerSrc.includes('Izquierda') &&
      customizerSrc.includes('Centro') &&
      customizerSrc.includes('Derecha'),
    'TicketCustomizer must allow positioning the logo left, center, or right',
  );

  const saleTicketSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/CustomerSaleTicket.tsx'),
    'utf8',
  );
  const thermalTicketSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/ThermalTicket.tsx'),
    'utf8',
  );
  assert.ok(
    saleTicketSrc.includes("config.logoAlign === 'right'") &&
      saleTicketSrc.includes('justify-end') &&
      thermalTicketSrc.includes("config.logoAlign === 'right'") &&
      thermalTicketSrc.includes('justify-end'),
    'Both CustomerSaleTicket and ThermalTicket must honor left/center/right logoAlign',
  );
});

test('posAccounts Firestore rules short-circuit empty lists to avoid expression-limit PERMISSION_DENIED and client sanitizes payloads', () => {
  const rulesSrc = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.ok(
    !rulesSrc.includes('isValidIdAt(list, 39)'),
    'firestore.rules must not unroll 40 unconditional isValidIdAt calls inside isValidLinkedOrderIdList',
  );
  assert.ok(
    rulesSrc.includes('function isValidLinkedOrderIdList(list)') &&
      rulesSrc.includes('list.size() == 0') &&
      rulesSrc.includes('list.toSet().size() == list.size()'),
    'isValidLinkedOrderIdList must short-circuit empty lists while keeping uniqueness and size/ID guards',
  );

  const svcSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/bizuService.ts'),
    'utf8',
  );
  assert.ok(
    svcSrc.includes('sanitizeOptionalDocId') &&
      svcSrc.includes('sanitizeLinkedOrderIds') &&
      svcSrc.includes('reopenedCount: 0'),
    'createPosAccount/updatePosAccount must sanitize optional IDs, linkedOrderIds, and force reopenedCount=0 on create',
  );
});

test('generateSafeId produces reverse-chronological Firestore-safe IDs so limit(N) always keeps newest records first', async () => {
  const olderId = generateSafeId('acc');
  await new Promise((r) => setTimeout(r, 15));
  const newerId = generateSafeId('acc');

  assert.match(olderId, /^[a-zA-Z0-9_-]{1,128}$/);
  assert.match(newerId, /^[a-zA-Z0-9_-]{1,128}$/);
  assert.ok(
    newerId < olderId,
    `Expected newer ID (${newerId}) to sort lexicographically before older ID (${olderId})`,
  );
  // Must also sort before legacy ascending Date.now().toString(36) IDs like acc_m9x7ab_123456
  assert.ok(
    newerId < 'acc_m9x7ab_123456',
    `Expected reverse-chronological ID (${newerId}) to sort before legacy ascending IDs`,
  );
});

test('production-bridge blocks non-ESC/POS LAN ports, malformed base64, and smuggled SAT CFDI fields', async () => {
  assert.equal(isAllowedLanPrinterPort(9100), true);
  assert.equal(isAllowedLanPrinterPort(9105), true);
  assert.equal(isAllowedLanPrinterPort(22), false);
  assert.equal(isAllowedLanPrinterPort(80), false);
  assert.equal(isAllowedLanPrinterPort(445), false);
  assert.equal(isAllowedLanPrinterPort(5432), false);

  const prevToken = process.env.POSDATA_BRIDGE_TOKEN;
  const prevPac = process.env.FACTURAPI_SECRET_KEY;
  const origFetch = globalThis.fetch;
  process.env.POSDATA_BRIDGE_TOKEN = 'audit-verify-token-77';
  process.env.FACTURAPI_SECRET_KEY = 'sk_test_audit_dummy';
  resetRateLimitersForTest();

  let forwardedBody = '';
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const urlStr = String(input);
    if (urlStr.includes('facturapi.io')) {
      forwardedBody = typeof init?.body === 'string' ? init.body : '';
      return new Response(JSON.stringify({ id: 'inv_clean_1', uuid: 'UUID-CLEAN-1' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return origFetch(input, init);
  }) as typeof fetch;

  try {
    // Reject non-printer LAN port (SSRF to SSH port 22)
    const ssrfPortRes = await origFetch(`${baseUrl}/api/bridge/print-escpos`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-POSData-Token': 'audit-verify-token-77',
      },
      body: JSON.stringify({
        host: '192.168.1.10',
        port: 22,
        bytesBase64: Buffer.from('test').toString('base64'),
      }),
    });
    assert.equal(ssrfPortRes.status, 400);
    const ssrfPortJson = (await ssrfPortRes.json()) as { ok: boolean; error: string };
    assert.equal(ssrfPortJson.ok, false);
    assert.match(ssrfPortJson.error, /9100-9109/);

    // Reject invalid base64 payload
    const badB64Res = await origFetch(`${baseUrl}/api/bridge/print-escpos`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-POSData-Token': 'audit-verify-token-77',
      },
      body: JSON.stringify({
        host: '192.168.1.10',
        port: 9100,
        bytesBase64: '!!!not-valid-base64$$$',
      }),
    });
    assert.equal(badB64Res.status, 400);

    // Reject invalid CFDI type and strip smuggled unexpected fields
    const badTypeRes = await origFetch(`${baseUrl}/api/sat/stamp-cfdi`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-POSData-Token': 'audit-verify-token-77',
      },
      body: JSON.stringify({ type: 'INVALID' }),
    });
    assert.equal(badTypeRes.status, 400);

    const cleanSatRes = await origFetch(`${baseUrl}/api/sat/stamp-cfdi`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-POSData-Token': 'audit-verify-token-77',
      },
      body: JSON.stringify({
        type: 'I',
        folio_number: 99,
        customer: { tax_id: 'XAXX010101000' },
        evilSmuggledField: 'should-be-stripped',
      }),
    });
    assert.equal(cleanSatRes.status, 200);
    const parsedForwarded = JSON.parse(forwardedBody) as Record<string, unknown>;
    assert.equal(parsedForwarded.type, 'I');
    assert.equal(parsedForwarded.evilSmuggledField, undefined);
  } finally {
    globalThis.fetch = origFetch;
    resetRateLimitersForTest();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    process.env.POSDATA_BRIDGE_TOKEN = prevToken;
    process.env.FACTURAPI_SECRET_KEY = prevPac;
  }
});

test('Electron main.cjs, App.tsx, and bizuExtendedService.ts enforce long-term stability & security guards', () => {
  const mainCjs = fs.readFileSync(path.resolve(process.cwd(), 'native-desktop/main.cjs'), 'utf8');
  assert.ok(mainCjs.includes('isValidLocalPrinterPort'));
  assert.ok(mainCjs.includes('cleanDevice.startsWith(\'-\')'));
  assert.ok(mainCjs.includes("'-o', 'raw', '--', tmpDataPath"));
  assert.ok(mainCjs.includes('isAllowedUpdateFetchHost'));
  assert.ok(!mainCjs.includes("host.endsWith('.run.app')"));

  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.ok(!appSrc.includes('handleFirestoreError(err, OperationType.LIST, ordersPath)'));
  assert.ok(!appSrc.includes('handleFirestoreError(err, OperationType.LIST, expensesPath)'));
  assert.ok(!appSrc.includes('handleFirestoreError(err, OperationType.LIST, movementsPath)'));

  const extSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/bizuExtendedService.ts'),
    'utf8',
  );
  assert.ok(extSrc.includes('pruneStaleLiveEventsBestEffort'));
});

test('v1.0.1 closing ticket lists DETALLE DE SALIDAS with compras, retiros, and depositos', () => {
  const expenses: ExpenseRecord[] = [
    {
      id: 'exp-101',
      ownerId: 'u1',
      cutId: 'cut-1',
      folio: 'GTO-20261227-001',
      shift: '1',
      managerName: 'Ana',
      time: '09:15',
      concept: 'Hielo y café en grano',
      category: 'Insumos',
      amount: 320,
      receiptType: 'nota',
      receiptNote: '',
      receiptFileName: '',
      receiptMimeType: '',
      hasAttachment: false,
    },
  ];
  const movements: CashMovementRecord[] = [
    {
      id: 'mov-ret-1',
      ownerId: 'u1',
      cutId: 'cut-1',
      shift: '1',
      type: 'retiro',
      concept: 'Retiro parcial a gerencia',
      amount: 600,
      time: '13:20',
    },
    {
      id: 'mov-dep-1',
      ownerId: 'u1',
      cutId: 'cut-1',
      shift: '2',
      type: 'deposito',
      concept: 'Depósito bancario nocturno',
      amount: 1200,
      time: '20:10',
    },
    {
      id: 'mov-ent-1',
      ownerId: 'u1',
      cutId: 'cut-1',
      shift: '1',
      type: 'entrada',
      concept: 'Fondo adicional de cambio',
      amount: 400,
      time: '08:05',
    },
  ];

  const day = computeDaySummary(mockCut, [], expenses, movements);
  const txt = buildPlainTextTicket(mockCut, day, expenses, true, undefined, movements);

  assert.ok(txt.includes('DETALLE DE SALIDAS (3)'), 'Ticket must render DETALLE DE SALIDAS with compras + retiros + depositos');
  assert.ok(!txt.includes('DETALLE DE COMPRAS'), 'Legacy DETALLE DE COMPRAS heading must be replaced');
  assert.ok(txt.includes('Hielo y café en grano'));
  assert.ok(txt.includes('Retiro parcial a gerencia'));
  assert.ok(txt.includes('Depósito bancario nocturno'));
  assert.ok(!txt.includes('Fondo adicional de cambio'), 'Cash entries must not appear in DETALLE DE SALIDAS');
});

test('v1.0.1 versioning rollover (1.0.1..1.0.15 -> 1.1.0), patch notes tab, calendar picker, bulk restock, and clean homepage', () => {
  assert.equal(getNextPatchVersion('1.0.0'), '1.0.1');
  assert.equal(getNextPatchVersion('1.0.1'), '1.0.2');
  assert.equal(getNextPatchVersion('1.0.14'), '1.0.15');
  assert.equal(getNextPatchVersion('1.0.15'), '1.1.0');
  assert.equal(getNextPatchVersion('1.1.0'), '1.1.1');
  assert.equal(getNextPatchVersion('1.1.15'), '1.2.0');

  assert.equal(PATCH_NOTES[0].version, '1.0.3');
  assert.ok(PATCH_NOTES.some((r) => r.version === '1.0.2'));
  assert.ok(PATCH_NOTES.some((r) => r.version === '1.0.1'));
  assert.ok(PATCH_NOTES.some((r) => r.version === '1.0.0'));

  const settingsSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/SettingsView.tsx'),
    'utf8',
  );
  assert.ok(settingsSrc.includes("id: 'parches'") && settingsSrc.includes("label: 'Notas del parche'"));

  const menuSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/MainMenuGrid.tsx'),
    'utf8',
  );
  assert.ok(!menuSrc.includes('con stock bajo'), 'Homepage MainMenuGrid must not display low stock warning');

  const closingSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/ClosingAndTicketView.tsx'),
    'utf8',
  );
  const notebookSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/NotebookPreviewView.tsx'),
    'utf8',
  );
  assert.ok(closingSrc.includes('CutHistoryCalendarPicker'));
  assert.ok(notebookSrc.includes('CutHistoryCalendarPicker'));

  const invSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/InventorySuppliersView.tsx'),
    'utf8',
  );
  assert.ok(invSrc.includes('Restockear todo a 100'));
});

test('v1.0.2 native Windows updater downloads, verifies MZ header, confines temp path, and launches installer in-app', () => {
  const mainCjs = fs.readFileSync(path.resolve(process.cwd(), 'native-desktop/main.cjs'), 'utf8');
  assert.ok(mainCjs.includes("ipcMain.handle('bizu:downloadAndInstallUpdate'"));
  assert.ok(mainCjs.includes("ipcMain.handle('bizu:cancelUpdateDownload'"));
  assert.ok(mainCjs.includes('isAllowedInstallerDownloadUrl'));
  assert.ok(mainCjs.includes('verifyWindowsPeExecutable'));
  assert.ok(mainCjs.includes('header[0] !== 0x4d || header[1] !== 0x5a'));
  assert.ok(mainCjs.includes('destPath.startsWith(updatesDir + path.sep)'));
  assert.ok(mainCjs.includes('spawn(destPath, []'));
  assert.ok(!mainCjs.includes('shell: true'), 'Installer spawn must never use shell: true');

  const preloadCjs = fs.readFileSync(
    path.resolve(process.cwd(), 'native-desktop/preload.cjs'),
    'utf8',
  );
  assert.ok(preloadCjs.includes('downloadAndInstallUpdate'));
  assert.ok(preloadCjs.includes('cancelUpdateDownload'));
  assert.ok(preloadCjs.includes('onUpdateDownloadProgress'));

  const updaterSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/utils/appUpdater.ts'), 'utf8');
  assert.ok(updaterSrc.includes('window.bizuDesktop?.downloadAndInstallUpdate'));
  assert.ok(updaterSrc.includes('subscribeToDesktopUpdateProgress'));

  const promptSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/AppUpdatePrompt.tsx'),
    'utf8',
  );
  assert.ok(promptSrc.includes('subscribeToDesktopUpdateProgress'));
  assert.ok(promptSrc.includes('cancelDesktopUpdateDownload'));
});

test('v1.0.3 allows only owner/admin to reset antifraud audit list or full audit database with PIN & Firestore rule guards', () => {
  const rulesSrc = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const auditMatchIdx = rulesSrc.indexOf('match /auditLogs/{logId}');
  assert.ok(auditMatchIdx > 0);
  const auditRuleBlock = rulesSrc.slice(auditMatchIdx, auditMatchIdx + 750);
  assert.ok(auditRuleBlock.includes('allow update: if false;'));
  assert.ok(
    auditRuleBlock.includes(
      'allow delete: if (isVerifiedUser() && isValidId(logId) && existing().ownerId == request.auth.uid)',
    ),
    'auditLogs delete rule must restrict deletion to verified owner or admin',
  );

  const auditViewSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/AntifraudAuditView.tsx'),
    'utf8',
  );
  assert.ok(auditViewSrc.includes('canResetAuditLogs'));
  assert.ok(auditViewSrc.includes('Reiniciar auditoría'));
  assert.ok(auditViewSrc.includes('Reiniciar toda la base de datos de auditoría'));

  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.ok(appSrc.includes('canResetAuditLogs={Boolean(isAdmin || activeOperatorSession?.type === \'owner\')}'));
  assert.ok(appSrc.includes('bizuService.clearAuditLogs'));
});

test('v1.0.4 grants every verified account owner full control over their own POS data with strict tenant isolation', () => {
  const rulesSrc = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

  const cutsMatchIdx = rulesSrc.indexOf('match /dailyCuts/{cutId}');
  assert.ok(cutsMatchIdx > 0);
  const cutsReopenBlock = rulesSrc.slice(cutsMatchIdx, cutsMatchIdx + 2400);
  assert.ok(
    cutsReopenBlock.includes('(existing().ownerId == request.auth.uid || isAdmin())'),
    'dailyCuts reopen rule must permit verified account owners to reopen their own closed cuts',
  );
  assert.ok(
    cutsReopenBlock.includes(
      "incoming().diff(existing()).affectedKeys().hasOnly(['status', 'closedBy', 'closedAt', 'updatedAt'])",
    ),
    'dailyCuts reopen rule must preserve strict field allowlist',
  );

  const refundsIdx = rulesSrc.indexOf('match /refunds/{refundId}');
  assert.ok(refundsIdx > 0);
  const refundsBlock = rulesSrc.slice(refundsIdx, refundsIdx + 1400);
  assert.ok(
    refundsBlock.includes(
      'allow delete: if (isVerifiedUser() && isValidId(refundId) && existing().ownerId == request.auth.uid)',
    ),
  );

  const invMovIdx = rulesSrc.indexOf('match /inventoryMovements/{movementId}');
  assert.ok(invMovIdx > 0);
  const invMovBlock = rulesSrc.slice(invMovIdx, invMovIdx + 1500);
  assert.ok(
    invMovBlock.includes(
      'allow delete: if (isVerifiedUser() && isValidId(movementId) && existing().ownerId == request.auth.uid)',
    ),
  );

  const bizuSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/bizuService.ts'), 'utf8');
  const delCutIdx = bizuSrc.indexOf('export async function deleteDailyCutWithSubcollections');
  assert.ok(delCutIdx > 0);
  const delCutSnippet = bizuSrc.slice(delCutIdx, delCutIdx + 450);
  assert.ok(
    delCutSnippet.includes("cutData.status === 'cerrado'") &&
      delCutSnippet.includes('await reopenDailyCut(cutId)'),
  );

  const settingsSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/SettingsView.tsx'),
    'utf8',
  );
  assert.ok(settingsSrc.includes("{isAdmin || activeOperatorSession?.type === 'owner' ? ("));
  assert.ok(settingsSrc.includes('{isAdmin && ('));
});

test('consolidated v1.0.0 simplifies DETALLE DE SALIDAS (no GTO/time) and wires copy-as-image on thermal ticket previews', () => {
  const thermalSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/ThermalTicket.tsx'),
    'utf8',
  );
  assert.ok(
    !thermalSrc.includes('{item.code}'),
    'ThermalTicket DETALLE DE SALIDAS must not render GTO/RET/DEP code',
  );
  assert.ok(
    !thermalSrc.includes('{item.time}'),
    'ThermalTicket DETALLE DE SALIDAS must not render time/date',
  );

  const closingSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/ClosingAndTicketView.tsx'),
    'utf8',
  );
  assert.ok(closingSrc.includes('renderClosingThermalTicketPng'));
  assert.ok(closingSrc.includes('copyThermalTicketImageToClipboard'));
  assert.ok(closingSrc.includes('Copiar imagen del ticket'));

  const customizerSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/TicketCustomizer.tsx'),
    'utf8',
  );
  assert.ok(customizerSrc.includes('renderCustomerSaleTicketPng'));
  assert.ok(customizerSrc.includes('renderClosingThermalTicketPng'));
  assert.ok(customizerSrc.includes('Copiar imagen'));

  const posSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/PointOfSaleView.tsx'),
    'utf8',
  );
  assert.ok(posSrc.includes('renderCustomerSaleTicketPng'));
  assert.ok(posSrc.includes('copyThermalTicketImageToClipboard'));
});

test('v1.0.1 removes XML/PDF self-invoice QR, persists POS draft across tab switches, and enforces solid-black thermal printing', () => {
  const saleTicketSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/CustomerSaleTicket.tsx'),
    'utf8',
  );
  assert.ok(
    !saleTicketSrc.includes('AUTOFACTURA CFDI 4.0') &&
      !saleTicketSrc.includes('Escanea para generar tu XML y PDF'),
    'CustomerSaleTicket must not render XML/PDF self-invoice QR block',
  );
  assert.ok(
    !saleTicketSrc.includes('opacity-85') && !saleTicketSrc.includes('opacity-80'),
    'CustomerSaleTicket must not use gray translucent opacity on thermal print text',
  );

  const canvasSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/utils/thermalTicketCanvas.ts'),
    'utf8',
  );
  assert.ok(
    !canvasSrc.includes('AUTOFACTURA CFDI 4.0') &&
      !canvasSrc.includes('Escanea para generar tu XML y PDF'),
    'thermalTicketCanvas must not render XML/PDF self-invoice QR block',
  );

  const cssSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
  assert.ok(cssSrc.includes('.print-only-ticket *'));
  assert.ok(cssSrc.includes('opacity: 1 !important;'));
  assert.ok(cssSrc.includes('color: #000000 !important;'));

  const posSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/PointOfSaleView.tsx'),
    'utf8',
  );
  assert.ok(posSrc.includes('loadPosComposerDraft'));
  assert.ok(posSrc.includes('savePosComposerDraft'));
  assert.ok(posSrc.includes('clearPosComposerDraft'));
});

test('v1.0.2 keeps POS mounted + table drafts, calibrates 80mm thermal alignment, adds Turno 1 checkpoint, unifies Libreta Ambos, adds Caja calendar, and splits Consolidado by payment method', () => {
  // 1. POS persistent mount + per-table draft persistence
  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.ok(appSrc.includes('posHasVisited') && appSrc.includes("activeTab === 'pos'"));
  assert.ok(appSrc.includes("className={effectiveTab === 'pos' ? '' : 'hidden'}"));
  assert.equal(
    (appSrc.match(/<PointOfSaleView/g) || []).length,
    1,
    'App.tsx must mount exactly one persistent PointOfSaleView instance',
  );

  const posSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/PointOfSaleView.tsx'),
    'utf8',
  );
  assert.ok(posSrc.includes('activeTableId?: string | null'));
  assert.ok(posSrc.includes('getPosDraftStorageKey(branchId, tableId)'));
  assert.ok(posSrc.includes('loadPosComposerDraft(activeBranch.id, activeTableId)'));

  // 2. 80mm / 58mm flush-left alignment, safe default printable width, calibration sliders & Electron scaleFactor 100
  const cssSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
  assert.ok(cssSrc.includes('margin-left: var(--ticket-print-offset-x, 0mm) !important;'));
  assert.ok(cssSrc.includes('width: var(--ticket-print-width-80, 70mm) !important;'));
  assert.ok(cssSrc.includes('width: var(--ticket-print-width-58, 48mm) !important;'));

  const customizerSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/TicketCustomizer.tsx'),
    'utf8',
  );
  assert.ok(customizerSrc.includes('Calibración de Impresora Térmica'));
  assert.ok(customizerSrc.includes('printableWidthMm80') && customizerSrc.includes('printOffsetXMm'));

  const electronMainSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'native-desktop/main.cjs'),
    'utf8',
  );
  assert.ok(electronMainSrc.includes('scaleFactor: 100'));

  // 3. Turno 1 checkpoint without closing the day + Firestore rules + partial ticket
  const shiftCutSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/ShiftCutView.tsx'),
    'utf8',
  );
  assert.ok(shiftCutSrc.includes('onRecordShift1Checkpoint'));
  assert.ok(shiftCutSrc.includes('Checkpoint Turno 1'));

  const rulesSrc = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.ok(rulesSrc.includes('shift1CheckpointAt') && rulesSrc.includes('shift1CheckpointBy'));

  const thermalSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/ThermalTicket.tsx'),
    'utf8',
  );
  assert.ok(thermalSrc.includes('CORTE PARCIAL · TURNO 1'));

  // 4. Unified single-sheet Libreta del Día ("ambos")
  const notebookCanvasSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/utils/notebookCanvas.ts'),
    'utf8',
  );
  assert.ok(notebookCanvasSrc.includes('buildUnifiedDayNotebookSummary'));
  assert.ok(notebookCanvasSrc.includes('Jornada Completa'));
  const notebookViewSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/NotebookPreviewView.tsx'),
    'utf8',
  );
  assert.ok(notebookViewSrc.includes('buildUnifiedDayNotebookSummary'));
  assert.ok(notebookViewSrc.includes('Jornada Completa'));

  // 5. Calendar picker in Entradas y Salidas (UnifiedCashDeskView)
  const cashDeskSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/UnifiedCashDeskView.tsx'),
    'utf8',
  );
  assert.ok(cashDeskSrc.includes('CutHistoryCalendarPicker'));

  // 6. Consolidado Turno 1 vs Turno 2 separated by payment method
  assert.ok(shiftCutSrc.includes('Ventas en Efectivo'));
  assert.ok(shiftCutSrc.includes('Ventas con Tarjeta'));
  assert.ok(shiftCutSrc.includes('Ventas por Transferencia'));

  // 7. Customer ticket logo: larger size (up to 220px), opacity (5-100%), draggable free position & PNG/print support
  assert.ok(cssSrc.includes('*:not([data-ticket-logo])'));
  assert.ok(customizerSrc.includes('max={220}') && customizerSrc.includes('logoOpacity'));
  assert.ok(customizerSrc.includes('logoPositionMode') && customizerSrc.includes('interactiveLogoDrag'));

  const saleTicketSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/CustomerSaleTicket.tsx'),
    'utf8',
  );
  assert.ok(saleTicketSrc.includes('data-ticket-logo="true"'));
  assert.ok(saleTicketSrc.includes('handleLogoPointerDown') && saleTicketSrc.includes('logoPosXPercent'));

  const ticketCanvasSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/utils/thermalTicketCanvas.ts'),
    'utf8',
  );
  assert.ok(ticketCanvasSrc.includes('backgroundLogo') && ticketCanvasSrc.includes('ctx.globalAlpha'));
});

test('v1.0.3 enables flexible multi-payment (2+ methods, auto-remainder, cash change) in POS and Entradas y Salidas', () => {
  const posSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/PointOfSaleView.tsx'),
    'utf8',
  );
  assert.ok(posSrc.includes('interface PosMixPaymentLeg'));
  assert.ok(posSrc.includes('buildDefaultMixLegs'));
  assert.ok(posSrc.includes('assignRemainingToMixLeg'));
  assert.ok(posSrc.includes('addMixLeg'));
  assert.ok(posSrc.includes('mixCashTenderedStr'));
  assert.ok(posSrc.includes('openCheckoutModal(preserveChoice = true)'));

  const cashDeskSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/UnifiedCashDeskView.tsx'),
    'utf8',
  );
  assert.ok(cashDeskSrc.includes("type CashDeskPaymentChoice = ActivePaymentMethod | 'mixto'"));
  assert.ok(cashDeskSrc.includes('buildDefaultCashDeskMixLegs'));
  assert.ok(cashDeskSrc.includes('handleAssignMixRemaining'));
  assert.ok(cashDeskSrc.includes('handleAddMixLeg'));
  assert.ok(cashDeskSrc.includes('Entrada dividida registrada'));
});

test('v1.0.3 audit fixes: T1->T2 cash rollover total, split/offline folio parsing, atomic split saves, offline stock+hardware, responsive overlaps, modal Escape/z-index, and operator lockout', () => {
  // 1. computeDaySummary avoids double-counting T1->T2 carried-over drawer cash
  const rolloverCut: DailyCut = {
    ...mockCut,
    shift1OpeningFund: 1000,
    shift1ActualCash: 1500,
    shift1Counted: true,
    shift2OpeningFund: 1500, // exact rollover from T1 checkpoint
    shift2ActualCash: 2200,
    shift2Counted: true,
  };
  const rolloverOrders: OrderRecord[] = [
    {
      id: 'r1',
      ownerId: 'u1',
      cutId: 'cut-1',
      folio: 'POS-001',
      shift: '1',
      time: '10:00',
      description: 'Café',
      amount: 500,
      paymentMethod: 'efectivo',
    },
    {
      id: 'r2',
      ownerId: 'u1',
      cutId: 'cut-1',
      folio: 'POS-002',
      shift: '2',
      time: '16:00',
      description: 'Tacos',
      amount: 700,
      paymentMethod: 'efectivo',
    },
  ];
  const dayRollover = computeDaySummary(rolloverCut, rolloverOrders, [], []);
  assert.equal(dayRollover.shift1.expectedCash, 1500);
  assert.equal(dayRollover.shift2.expectedCash, 2200);
  assert.equal(dayRollover.totalExpectedCash, 2200, 'Rollover day must not double-count T1 carried cash');
  assert.equal(dayRollover.totalActualCash, 2200, 'Rollover day actual cash must equal latest counted drawer balance');
  assert.equal(dayRollover.totalDifference, 0);

  // 2. nextOrderFolio ignores offline collision-free folios and parses split suffixes (-A/-B/-P1)
  const mixedFolioOrders: OrderRecord[] = [
    { ...rolloverOrders[0], id: 'f1', folio: 'POS-005-A' },
    { ...rolloverOrders[0], id: 'f2', folio: 'POS-005-B' },
    { ...rolloverOrders[0], id: 'f3', folio: 'POS-006-P1' },
    { ...rolloverOrders[0], id: 'f4', folio: 'POS-1-AB12-123456-99' },
  ];
  assert.equal(nextOrderFolio(mixedFolioOrders), 'CMD-007');

  // 3. Atomic split orders in bizuService, offlineSyncQueue, App, and UnifiedCashDeskView
  const bizuSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/bizuService.ts'), 'utf8');
  assert.ok(bizuSrc.includes('export async function createSplitOrders'));

  const queueSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/offlineSyncQueue.ts'), 'utf8');
  assert.ok(queueSrc.includes("'split_orders'"));

  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.ok(appSrc.includes("op.kind === 'split_orders'"));
  assert.ok(appSrc.includes('soldItemsForStock'));
  assert.ok(appSrc.includes('onAddSplitOrders={async'));

  // 4. POS modal Escape/dialog + sticky cart lg:top-[84px]
  const posSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/PointOfSaleView.tsx'), 'utf8');
  assert.ok(posSrc.includes('lg:top-[84px]'));
  assert.ok(posSrc.includes('role="dialog"') && posSrc.includes('aria-modal="true"'));
  assert.ok(posSrc.includes("e.key !== 'Escape'"));

  // 5. Notebook modal Escape/dialog
  const notebookSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/NotebookPreviewView.tsx'), 'utf8');
  assert.ok(notebookSrc.includes('role="dialog"') && notebookSrc.includes("e.key === 'Escape'"));

  // 6. Calendar picker mobile/viewport safety, toast placement, TopCommandBar md polish, and cash desk grid
  const calSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/CutHistoryCalendarPicker.tsx'), 'utf8');
  assert.ok(calSrc.includes('desktopAlign') && calSrc.includes('getBoundingClientRect()'));

  const notifSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/NotificationCenter.tsx'), 'utf8');
  assert.ok(notifSrc.includes('top-[68px]') && notifSrc.includes('lg:bottom-4'));

  const topBarSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/TopCommandBar.tsx'), 'utf8');
  assert.ok(topBarSrc.includes('max-w-[72px] lg:max-w-[112px]'));

  const cashDeskSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/UnifiedCashDeskView.tsx'), 'utf8');
  assert.ok(cashDeskSrc.includes('grid-cols-3 sm:grid-cols-6 lg:grid-cols-3 2xl:grid-cols-6'));

  // 7. PIN & Operator modal z-index elevation + 5-attempt lockout in OperatorSessionModal
  const pinSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/PinAuthModal.tsx'), 'utf8');
  assert.ok(pinSrc.includes('z-[70]'));

  const opModalSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/OperatorSessionModal.tsx'), 'utf8');
  assert.ok(opModalSrc.includes('z-[65]'));
  assert.ok(opModalSrc.includes('getPasscodeLockoutRemainingMs'));
  assert.ok(opModalSrc.includes('recordPasscodeFailure'));
  assert.ok(opModalSrc.includes('clearPasscodeFailures'));
});

test('Suggestions Inbox: Firestore rules, blueprint, Settings tab, and /api/suggestions/notify email forwarding endpoint', async () => {
  // 1. Blueprint & Firestore rules synchronization
  const blueprint = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8'),
  ) as { entities?: Record<string, unknown>; firestore?: Record<string, unknown> };
  assert.ok(blueprint.entities?.AppSuggestion, 'firebase-blueprint.json must define AppSuggestion');
  assert.ok(
    blueprint.firestore?.['/appSuggestions/{suggestionId}'],
    'firebase-blueprint.json must declare /appSuggestions/{suggestionId}',
  );

  const rulesSrc = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.ok(rulesSrc.includes('function isValidAppSuggestion(data)'));
  const sugIdx = rulesSrc.indexOf('match /appSuggestions/{suggestionId}');
  assert.ok(sugIdx > 0);
  const sugBlock = rulesSrc.slice(sugIdx, sugIdx + 2400);
  assert.ok(sugBlock.includes("incoming().status == 'recibida'"));
  assert.ok(sugBlock.includes("incoming().adminNote == ''"));
  assert.ok(sugBlock.includes("affectedKeys().hasOnly(['status', 'adminNote', 'updatedAt'])"));
  assert.ok(sugBlock.includes("affectedKeys().hasOnly(['emailDispatched', 'updatedAt'])"));

  // 2. SettingsView & SuggestionsPanel wiring
  const settingsSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/SettingsView.tsx'),
    'utf8',
  );
  assert.ok(settingsSrc.includes("id: 'sugerencias'") && settingsSrc.includes('<SuggestionsPanel'));

  const panelSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/SuggestionsPanel.tsx'),
    'utf8',
  );
  assert.ok(panelSrc.includes('notifyCreatorSuggestionViaBridge'));
  assert.ok(panelSrc.includes('subscribeAllSuggestionsAdmin'));
  assert.ok(panelSrc.includes('subscribeMySuggestions'));

  // 3. Live Express test for /api/suggestions/notify
  const prevToken = process.env.POSDATA_BRIDGE_TOKEN;
  const prevResend = process.env.RESEND_API_KEY;
  const prevWeb3 = process.env.WEB3FORMS_ACCESS_KEY;
  const prevFormspree = process.env.FORMSPREE_ENDPOINT;
  process.env.POSDATA_BRIDGE_TOKEN = 'sug-test-token-99';
  delete process.env.RESEND_API_KEY;
  delete process.env.WEB3FORMS_ACCESS_KEY;
  delete process.env.FORMSPREE_ENDPOINT;

  resetRateLimitersForTest();
  const origFetch = globalThis.fetch;
  const capturedResendBodies: Record<string, unknown>[] = [];
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  try {
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    // Reject unauthenticated caller
    const unauthRes = await origFetch(`${baseUrl}/api/suggestions/notify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category: 'mejora', subject: 'Hola', message: 'Mensaje de prueba' }),
    });
    assert.equal(unauthRes.status, 401);

    // Reject invalid category
    const badCatRes = await origFetch(`${baseUrl}/api/suggestions/notify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-POSData-Token': 'sug-test-token-99',
      },
      body: JSON.stringify({ category: 'hack', subject: 'Hola', message: 'Mensaje de prueba' }),
    });
    assert.equal(badCatRes.status, 400);

    // Graceful unconfigured response when no email key is set
    const unconfRes = await origFetch(`${baseUrl}/api/suggestions/notify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-POSData-Token': 'sug-test-token-99',
      },
      body: JSON.stringify({
        suggestionId: 'sug_123',
        category: 'mejora',
        subject: 'Atajo en caja',
        message: 'Agregar botón rápido para propina sugerida.',
        senderName: 'Carlos',
        senderEmail: 'carlos@cafe.mx',
        branchName: 'Sucursal Centro',
        appVersion: '1.0.3',
        platformInfo: 'Navegador Web',
      }),
    });
    assert.equal(unconfRes.status, 200);
    const unconfJson = (await unconfRes.json()) as { ok: boolean; delivered: boolean; configured: boolean };
    assert.equal(unconfJson.ok, true);
    assert.equal(unconfJson.delivered, false);
    assert.equal(unconfJson.configured, false);

    // Forward cleanly via Resend when RESEND_API_KEY is configured
    process.env.RESEND_API_KEY = 're_test_mock_key';
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url) === 'https://api.resend.com/emails') {
        capturedResendBodies.push(JSON.parse(String(init?.body || '{}')) as Record<string, unknown>);
        return new Response(JSON.stringify({ id: 'email_ok_1' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return origFetch(url, init);
    }) as typeof fetch;

    const sentRes = await origFetch(`${baseUrl}/api/suggestions/notify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-POSData-Token': 'sug-test-token-99',
      },
      body: JSON.stringify({
        suggestionId: 'sug_456',
        category: 'error',
        subject: 'Impresión térmica',
        message: 'Prueba de envío automático al correo del creador.',
        senderName: 'Ana',
        senderEmail: 'ana@negocio.mx',
        branchName: 'Matriz',
        appVersion: '1.0.3',
        platformInfo: 'App Windows',
      }),
    });
    assert.equal(sentRes.status, 200);
    const sentJson = (await sentRes.json()) as { ok: boolean; delivered: boolean; provider: string };
    assert.equal(sentJson.ok, true);
    assert.equal(sentJson.delivered, true);
    assert.equal(sentJson.provider, 'resend');
    assert.equal(capturedResendBodies.length, 1);
    assert.deepEqual(capturedResendBodies[0].to, ['hypnofloyd@gmail.com']);
    assert.equal(capturedResendBodies[0].reply_to, 'ana@negocio.mx');
  } finally {
    globalThis.fetch = origFetch;
    resetRateLimitersForTest();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    process.env.POSDATA_BRIDGE_TOKEN = prevToken;
    if (prevResend === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevResend;
    if (prevWeb3 === undefined) delete process.env.WEB3FORMS_ACCESS_KEY;
    else process.env.WEB3FORMS_ACCESS_KEY = prevWeb3;
    if (prevFormspree === undefined) delete process.env.FORMSPREE_ENDPOINT;
    else process.env.FORMSPREE_ENDPOINT = prevFormspree;
  }
});



