/**
 * POS & Data v1.0.3 — Servidor Unificado de Producción y Puente Nativo Local
 *
 * Modos de ejecución:
 *  - Puente local en sucursal : node server/production-bridge.mjs (127.0.0.1:41736)
 *  - Producción Cloud Run     : PORT=8080 node server/production-bridge.mjs (sirve dist/ + /api/*)
 *
 * Endpoints:
 *  - GET  /api/health                        -> Estado, versión y capacidades configuradas en servidor
 *  - POST /api/bridge/print-escpos           -> Impresión térmica ESC/POS directa por TCP LAN (puerto 9100)
 *  - POST /api/bridge/open-drawer            -> Apertura silenciosa de cajón RJ11 vía ESC/POS
 *  - POST /api/sat/stamp-cfdi                -> Proxy seguro SAT CFDI 4.0 (Facturapi v2)
 *  - POST /api/autofactura/code              -> Genera código HMAC-SHA256 para QR de autofactura
 *  - POST /api/autofactura/stamp             -> Portal público /autofactura validado con HMAC-SHA256
 *  - POST /api/terminals/payment-intent      -> Proxy seguro Mercado Pago Point / Clip
 *  - POST /api/webhooks/delivery/:platform   -> Webhook fail-closed (HMAC-SHA256) Uber Eats / Rappi / DiDi
 *  - GET  /api/webhooks/delivery/events      -> Eventos recientes normalizados en memoria (autenticado)
 *  - POST /api/suggestions/notify            -> Copia por correo de sugerencias al creador (Resend/Web3Forms/Formspree)
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';

dotenv.config({ quiet: true });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const DIST_INDEX = path.join(DIST_DIR, 'index.html');

const PORT = Number(process.env.PORT || process.env.POSDATA_BRIDGE_PORT || 41736);
const HOST = process.env.POSDATA_BRIDGE_HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');
const BRIDGE_AUTH_TOKEN = (process.env.POSDATA_BRIDGE_TOKEN || '').trim();
const ALLOW_UNAUTH_LOCAL =
  HOST === '127.0.0.1' && process.env.POSDATA_ALLOW_UNAUTH_LOCAL === 'true';

const FIREBASE_PROJECT_ID =
  (process.env.FIREBASE_PROJECT_ID || 'alien-command-ftpdm').trim();
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

const ALLOWED_ORIGINS = new Set(
  (process.env.POSDATA_ALLOWED_ORIGIN || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter((o) => o && o !== '*'),
);

const MAX_DELIVERY_EVENTS = 200;
const deliveryEventsBuffer = [];

const MAX_STAMPED_CACHE = 2000;
const STAMPED_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const autofacturaStampedCache = new Map();
const rateLimiterStores = [];

function parseCsvSet(raw, lowercase = false) {
  return new Set(
    String(raw || '')
      .split(',')
      .map((item) => {
        const clean = item.trim();
        return lowercase ? clean.toLowerCase() : clean;
      })
      .filter(Boolean),
  );
}

function createRateLimiter({ windowMs, maxOrGetter, maxKeys = 5000 }) {
  const hits = new Map();
  rateLimiterStores.push(hits);

  return (req, res, next) => {
    const rawLimit = typeof maxOrGetter === 'function' ? maxOrGetter() : maxOrGetter;
    const limit = Number.isFinite(Number(rawLimit)) && Number(rawLimit) > 0 ? Number(rawLimit) : 60;
    const now = Date.now();
    const key = String(req.ip || req.socket?.remoteAddress || 'unknown');

    const current = hits.get(key);
    if (!current || now >= current.resetAt) {
      if (hits.size >= maxKeys) {
        for (const [k, entry] of hits.entries()) {
          if (now >= entry.resetAt) hits.delete(k);
        }
        while (hits.size >= maxKeys) {
          const oldestKey = hits.keys().next().value;
          if (oldestKey === undefined) break;
          hits.delete(oldestKey);
        }
      }
      hits.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    current.count += 1;
    if (current.count > limit) {
      const retryAfterSec = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        ok: false,
        error: 'Demasiadas solicitudes. Intenta nuevamente en unos momentos.',
      });
      return;
    }
    next();
  };
}

export function resetRateLimitersForTest() {
  for (const store of rateLimiterStores) {
    store.clear();
  }
  autofacturaStampedCache.clear();
}

const publicSensitiveLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxOrGetter: () => Number(process.env.POSDATA_PUBLIC_RATE_LIMIT || 25),
});

const apiMutationLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxOrGetter: () => Number(process.env.POSDATA_API_RATE_LIMIT || 60),
});

const suggestionNotifyLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxOrGetter: () => Number(process.env.POSDATA_SUGGESTIONS_RATE_LIMIT || 8),
});

let cachedCerts = null;
let cachedCertsExpiryMs = 0;
let lastForcedCertRefreshMs = 0;

export function timingSafeEqualStr(aRaw, bRaw) {
  const a = Buffer.from(String(aRaw || ''), 'utf8');
  const b = Buffer.from(String(bRaw || ''), 'utf8');
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function isOriginAllowed(origin, reqHost) {
  if (!origin) return false;
  const cleanOrigin = origin.trim().replace(/\/+$/, '');
  if (ALLOWED_ORIGINS.has(cleanOrigin)) return true;

  try {
    const parsed = new URL(cleanOrigin);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    if (
      reqHost &&
      /^[a-z0-9.-]+(:\d{1,5})?$/i.test(String(reqHost).trim()) &&
      parsed.host.toLowerCase() === String(reqHost).trim().toLowerCase()
    ) {
      return true;
    }
    if (
      HOST === '127.0.0.1' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

function decodeBase64Url(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  return Buffer.from(padded, 'base64');
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 15000) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
  const raw = await res.text();
  let data = null;
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      data = null;
    }
  }
  return { res, data };
}

async function getFirebasePublicCerts(forceRefresh = false) {
  const now = Date.now();
  const canForceRefresh = forceRefresh && now - lastForcedCertRefreshMs >= 60_000;
  if (cachedCerts && now < cachedCertsExpiryMs && !canForceRefresh) {
    return cachedCerts;
  }
  if (canForceRefresh) {
    lastForcedCertRefreshMs = now;
  }
  const { res, data: certs } = await fetchJsonWithTimeout(GOOGLE_CERTS_URL, {}, 10000);
  if (!res.ok || !certs || typeof certs !== 'object') {
    throw new Error(`No se pudieron obtener certificados de Firebase Auth (HTTP ${res.status}).`);
  }
  const cc = res.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cc);
  const maxAgeSec = maxAgeMatch ? Math.min(21600, Math.max(300, Number(maxAgeMatch[1]))) : 3600;
  cachedCerts = certs;
  cachedCertsExpiryMs = now + maxAgeSec * 1000;
  return certs;
}

async function verifyFirebaseIdToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  let header;
  let payload;
  try {
    header = JSON.parse(decodeBase64Url(parts[0]).toString('utf8'));
    payload = JSON.parse(decodeBase64Url(parts[1]).toString('utf8'));
  } catch {
    return null;
  }

  if (header?.alg !== 'RS256' || typeof header?.kid !== 'string') return null;
  const nowSec = Math.floor(Date.now() / 1000);
  if (payload?.aud !== FIREBASE_PROJECT_ID) return null;
  if (payload?.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return null;
  if (typeof payload?.sub !== 'string' || !payload.sub) return null;
  if (typeof payload?.exp !== 'number' || payload.exp <= nowSec) return null;
  if (typeof payload?.iat !== 'number' || payload.iat > nowSec + 300) return null;
  if (payload?.email_verified !== true) return null;

  let certs = await getFirebasePublicCerts(false);
  let certPem = certs?.[header.kid];
  if (!certPem) {
    certs = await getFirebasePublicCerts(true);
    certPem = certs?.[header.kid];
  }
  if (!certPem) return null;

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${parts[0]}.${parts[1]}`);
  verifier.end();
  const sig = decodeBase64Url(parts[2]);
  if (!verifier.verify(certPem, sig)) return null;

  return {
    uid: payload.sub,
    email: payload.email || '',
    emailVerified: true,
  };
}

export function isPrivateLanIpv4(host) {
  if (typeof host !== 'string') return false;
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host.trim());
  if (!match) return false;
  const [a, b, c, d] = match.slice(1).map(Number);
  if ([a, b, c, d].some((n) => n < 0 || n > 255)) return false;
  if (a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

export function computeAutofacturaHmac(secret, folio, dateIso, total) {
  const cleanFolio = String(folio || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  const cleanDate = String(dateIso || '').trim().replace(/[^0-9-]/g, '');
  const cents = Math.round(Math.max(0, Number(total) || 0) * 100);
  const message = `POSDATA40|${cleanFolio}|${cleanDate}|${cents}`;
  const digest = crypto.createHmac('sha256', String(secret)).update(message).digest('hex');
  return `AF-${digest.slice(0, 10).toUpperCase()}`;
}

function validateCfdiInputServer(input) {
  const rfc = String(input?.rfcReceptor || '').trim().toUpperCase();
  const isGeneric = rfc === 'XAXX010101000' || rfc === 'XEXX010101000';
  const rfcOk =
    isGeneric ||
    /^[A-ZÑ&]{3,4}\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[A-Z0-9]{3}$/.test(rfc);
  if (!rfcOk) return 'RFC del receptor inválido.';
  if (!String(input?.razonSocial || '').trim()) return 'Falta Razón Social del receptor.';
  if (!/^\d{5}$/.test(String(input?.codigoPostal || '').trim())) return 'Código Postal fiscal inválido.';
  const total = Number(input?.total || 0);
  if (!Number.isFinite(total) || total <= 0) return 'El total de la factura debe ser mayor a $0.00.';
  return null;
}

export function isAllowedLanPrinterPort(port) {
  const num = Number(port);
  if (!Number.isInteger(num)) return false;
  if (num >= 9100 && num <= 9109) return true;
  const extraRaw = (process.env.POSDATA_ALLOWED_PRINTER_PORTS || '').trim();
  if (!extraRaw) return false;
  for (const part of extraRaw.split(',')) {
    const p = Number(part.trim());
    if (Number.isInteger(p) && p >= 1024 && p <= 65535 && p === num) return true;
  }
  return false;
}

function sendTcpBuffer(host, port, buffer) {
  return new Promise((resolve) => {
    if (!isPrivateLanIpv4(host)) {
      resolve({
        ok: false,
        error:
          'IP rechazada: solo se permiten impresoras en red local privada (192.168.x.x / 10.x.x.x / 172.16-31.x.x).',
      });
      return;
    }
    const requestedPort = port === undefined || port === null || port === '' ? 9100 : Number(port);
    if (!isAllowedLanPrinterPort(requestedPort)) {
      resolve({
        ok: false,
        error:
          'Puerto TCP rechazado: solo se permiten puertos estándar de impresora térmica ESC/POS (9100-9109).',
      });
      return;
    }
    const safePort = requestedPort;

    const socket = new net.Socket();
    let done = false;
    const finish = (payload) => {
      if (done) return;
      done = true;
      try {
        socket.destroy();
      } catch {
        // ignore
      }
      resolve(payload);
    };

    socket.setTimeout(4000);
    socket.on('timeout', () =>
      finish({ ok: false, error: 'Tiempo agotado al conectar con impresora LAN.' }),
    );
    socket.on('error', (err) =>
      finish({ ok: false, error: err?.message || 'Error TCP al imprimir.' }),
    );
    socket.connect(safePort, host.trim(), () => {
      socket.write(buffer, () => {
        socket.end(() => finish({ ok: true }));
      });
    });
  });
}

async function stampWithFacturapiServer(facturapiPayload) {
  const secretKey = (process.env.FACTURAPI_SECRET_KEY || '').trim();
  if (!secretKey) {
    return {
      status: 503,
      body: {
        ok: false,
        error:
          'FACTURAPI_SECRET_KEY no está configurada en el servidor. Configúrala en el entorno del backend para timbrado SAT CFDI 4.0 real.',
      },
    };
  }
  const authHeader = 'Basic ' + Buffer.from(`${secretKey}:`).toString('base64');
  const { res: upstream, data: json } = await fetchJsonWithTimeout('https://www.facturapi.io/v2/invoices', {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(facturapiPayload),
  });
  return {
    status: upstream.status,
    body: {
      ok: upstream.ok,
      data: json,
      ...(upstream.ok ? {} : { error: json?.message || `Facturapi devolvió HTTP ${upstream.status}.` }),
    },
  };
}

export async function requireAuthorizedCaller(req, res, next) {
  // Option 1: explicit bridge token (local LAN bridge or automated client)
  const bridgeHeader = (req.header('x-posdata-token') || '').trim();
  const configuredToken = (process.env.POSDATA_BRIDGE_TOKEN || BRIDGE_AUTH_TOKEN || '').trim();
  if (configuredToken && bridgeHeader && timingSafeEqualStr(bridgeHeader, configuredToken)) {
    req.authCaller = { mode: 'bridge_token' };
    next();
    return;
  }

  // Option 2: verified Firebase ID token (Authorization: Bearer <jwt>)
  const authHeader = (req.header('authorization') || '').trim();
  const bearer = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  if (bearer) {
    if (configuredToken && timingSafeEqualStr(bearer, configuredToken)) {
      req.authCaller = { mode: 'bridge_token' };
      next();
      return;
    }
    let firebaseUser = null;
    try {
      firebaseUser = await verifyFirebaseIdToken(bearer);
    } catch {
      res.status(503).json({ ok: false, error: 'No se pudo validar el token de sesión.' });
      return;
    }
    if (firebaseUser) {
      const allowedEmails = parseCsvSet(process.env.POSDATA_ALLOWED_ADMIN_EMAILS, true);
      const allowedUids = parseCsvSet(process.env.POSDATA_ALLOWED_UIDS, false);
      if (allowedEmails.size > 0 || allowedUids.size > 0) {
        const emailMatch = allowedEmails.has(String(firebaseUser.email || '').toLowerCase());
        const uidMatch = allowedUids.has(firebaseUser.uid);
        if (!emailMatch && !uidMatch) {
          res.status(403).json({
            ok: false,
            error: 'Tu cuenta Google no está autorizada como administradora en este servidor POS & Data.',
          });
          return;
        }
      } else if (HOST !== '127.0.0.1' && !ALLOW_UNAUTH_LOCAL) {
        res.status(403).json({
          ok: false,
          error:
            'Configura POSDATA_ALLOWED_ADMIN_EMAILS o POSDATA_ALLOWED_UIDS en el servidor para habilitar llamadas privilegiadas con sesión Google.',
        });
        return;
      }

      req.authCaller = { mode: 'firebase', user: firebaseUser };
      next();
      return;
    }
  }

  // Explicit opt-in only for local loopback development
  if (ALLOW_UNAUTH_LOCAL) {
    req.authCaller = { mode: 'local_dev' };
    next();
    return;
  }

  res.status(401).json({
    ok: false,
    error: 'Acceso denegado: inicia sesión verificada o proporciona X-POSData-Token válido.',
  });
}

function isValidFormspreeEndpoint(rawUrl) {
  return /^https:\/\/formspree\.io\/f\/[A-Za-z0-9_-]{4,64}$/.test(String(rawUrl || '').trim());
}

function resolveSuggestionsEmailProvider() {
  if ((process.env.RESEND_API_KEY || '').trim()) return 'resend';
  if ((process.env.WEB3FORMS_ACCESS_KEY || '').trim()) return 'web3forms';
  if (isValidFormspreeEndpoint(process.env.FORMSPREE_ENDPOINT)) return 'formspree';
  return null;
}

async function requireVerifiedUserCaller(req, res, next) {
  const bridgeHeader = (req.header('x-posdata-token') || '').trim();
  const configuredToken = (process.env.POSDATA_BRIDGE_TOKEN || BRIDGE_AUTH_TOKEN || '').trim();
  if (configuredToken && bridgeHeader && timingSafeEqualStr(bridgeHeader, configuredToken)) {
    req.authCaller = { mode: 'bridge_token' };
    next();
    return;
  }

  const authHeader = (req.header('authorization') || '').trim();
  const bearer = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  if (bearer) {
    if (configuredToken && timingSafeEqualStr(bearer, configuredToken)) {
      req.authCaller = { mode: 'bridge_token' };
      next();
      return;
    }
    let firebaseUser = null;
    try {
      firebaseUser = await verifyFirebaseIdToken(bearer);
    } catch {
      res.status(503).json({ ok: false, error: 'No se pudo validar el token de sesión.' });
      return;
    }
    if (firebaseUser) {
      req.authCaller = { mode: 'firebase', user: firebaseUser };
      next();
      return;
    }
  }

  if (ALLOW_UNAUTH_LOCAL) {
    req.authCaller = { mode: 'local_dev' };
    next();
    return;
  }

  res.status(401).json({
    ok: false,
    error: 'Inicia sesión verificada para enviar copias por correo.',
  });
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(
  express.json({
    limit: '2mb',
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);

// Return JSON 400 on malformed JSON bodies instead of HTML stack traces
app.use((err, _req, res, next) => {
  if (err && (err.type === 'entity.parse.failed' || err instanceof SyntaxError)) {
    res.status(400).json({ ok: false, error: 'Cuerpo JSON inválido.' });
    return;
  }
  next(err);
});

const CSP_HEADER_VALUE = [
  "default-src 'self'",
  "script-src 'self' https://apis.google.com https://accounts.google.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https://*.googleusercontent.com https://*.gstatic.com",
  "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://securetoken.googleapis.com https://identitytoolkit.googleapis.com http://127.0.0.1:* http://localhost:*",
  `frame-src 'self' https://${FIREBASE_PROJECT_ID}.firebaseapp.com https://accounts.google.com`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "form-action 'self'",
].join('; ');

// HTTP security headers + strict CORS (no wildcard '*')
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=()');
  res.setHeader('Content-Security-Policy', CSP_HEADER_VALUE);

  if (req.secure || String(req.header('x-forwarded-proto') || '').toLowerCase() === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  const origin = req.header('origin');
  if (origin && isOriginAllowed(origin, req.header('host'))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-POSData-Token, X-POSData-Signature',
    );
  }
  if (req.method === 'OPTIONS') {
    if (!origin || isOriginAllowed(origin, req.header('host'))) {
      res.status(204).end();
    } else {
      res.status(403).json({ ok: false, error: 'Origen CORS no permitido.' });
    }
    return;
  }
  next();
});

app.get('/api/health', (_req, res) => {
  const mpConfigured = Boolean((process.env.MP_ACCESS_TOKEN || '').trim());
  const clipConfigured = Boolean((process.env.CLIP_API_KEY || '').trim());
  const allowlistConfigured = Boolean(
    (process.env.POSDATA_ALLOWED_ADMIN_EMAILS || process.env.POSDATA_ALLOWED_UIDS || '').trim(),
  );
  const suggestionsEmailProvider = resolveSuggestionsEmailProvider();
  res.json({
    ok: true,
    service: 'POS & Data Production Server',
    version: '1.0.3',
    authRequired: !ALLOW_UNAUTH_LOCAL,
    capabilities: {
      escPosLanPrint: true,
      cashDrawerKick: true,
      satPacProxyConfigured: Boolean((process.env.FACTURAPI_SECRET_KEY || '').trim()),
      mpTerminalConfigured: mpConfigured,
      clipTerminalConfigured: clipConfigured,
      terminalProxyConfigured: mpConfigured || clipConfigured,
      deliveryWebhookSecretConfigured: Boolean((process.env.DELIVERY_WEBHOOK_SECRET || '').trim()),
      autofacturaHmacConfigured: Boolean((process.env.AUTOFACTURA_HMAC_SECRET || '').trim()),
      adminAllowlistConfigured: allowlistConfigured,
      suggestionsEmailConfigured: Boolean(suggestionsEmailProvider),
      suggestionsEmailProvider: suggestionsEmailProvider || 'none',
    },
    securityPosture: {
      rateLimitEnabled: true,
      idempotencyKeysEnabled: true,
      securityHeadersEnabled: true,
      adminAllowlistConfigured: allowlistConfigured,
    },
    timestamp: new Date().toISOString(),
  });
});

app.post('/api/bridge/print-escpos', apiMutationLimiter, requireAuthorizedCaller, async (req, res) => {
  const { host, port = 9100, bytesBase64 } = req.body || {};
  if (
    typeof bytesBase64 !== 'string' ||
    bytesBase64.length === 0 ||
    bytesBase64.length > 512000 ||
    !/^[A-Za-z0-9+/=\s]+$/.test(bytesBase64)
  ) {
    res.status(400).json({ ok: false, error: 'Payload ESC/POS inválido o vacío.' });
    return;
  }
  const buf = Buffer.from(bytesBase64, 'base64');
  if (buf.length === 0 || buf.length > 384000) {
    res.status(400).json({ ok: false, error: 'Payload ESC/POS decodificado inválido o excede límite.' });
    return;
  }
  const result = await sendTcpBuffer(host, port, buf);
  res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/bridge/open-drawer', apiMutationLimiter, requireAuthorizedCaller, async (req, res) => {
  const { host, port = 9100 } = req.body || {};
  const kickCommand = Buffer.from([0x1b, 0x70, 0x00, 0x19, 0xfa]);
  const result = await sendTcpBuffer(host, port, kickCommand);
  res.status(result.ok ? 200 : 400).json(result);
});

const FACTURAPI_ALLOWED_FIELDS = [
  'type',
  'customer',
  'items',
  'payment_form',
  'payment_method',
  'use',
  'series',
  'folio_number',
  'currency',
  'exchange',
  'conditions',
  'related_documents',
  'export',
  'global',
  'external_id',
  'idempotency_key',
  'pdf_custom_section',
  'date',
  'address',
  'complements',
];

const VALID_CFDI_TYPES = new Set(['I', 'E', 'T', 'N', 'P']);

app.post('/api/sat/stamp-cfdi', apiMutationLimiter, requireAuthorizedCaller, async (req, res) => {
  const payload = req.body;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    res.status(400).json({ ok: false, error: 'Falta el cuerpo de la factura CFDI.' });
    return;
  }
  if (payload.type !== undefined && !VALID_CFDI_TYPES.has(String(payload.type))) {
    res.status(400).json({ ok: false, error: 'Tipo de comprobante CFDI inválido (usa I, E, T, N o P).' });
    return;
  }
  if (
    payload.customer !== undefined &&
    (typeof payload.customer !== 'object' || payload.customer === null || Array.isArray(payload.customer))
  ) {
    res.status(400).json({ ok: false, error: 'Datos de receptor CFDI inválidos.' });
    return;
  }
  if (payload.items !== undefined && (!Array.isArray(payload.items) || payload.items.length > 100)) {
    res.status(400).json({ ok: false, error: 'Conceptos CFDI inválidos (máximo 100 partidas).' });
    return;
  }

  const satPayload = {};
  for (const field of FACTURAPI_ALLOWED_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(payload, field) && payload[field] !== undefined) {
      satPayload[field] = payload[field];
    }
  }
  if (!satPayload.idempotency_key) {
    if (typeof satPayload.external_id === 'string' && satPayload.external_id.trim()) {
      satPayload.idempotency_key = `POSDATA-CFDI-${satPayload.external_id.trim()}`.slice(0, 100);
    } else if (
      satPayload.folio_number !== undefined &&
      satPayload.customer &&
      typeof satPayload.customer.tax_id === 'string'
    ) {
      const cleanTaxId = satPayload.customer.tax_id.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      const cleanFolioNum = String(satPayload.folio_number).trim().replace(/[^A-Z0-9-]/gi, '');
      if (cleanTaxId && cleanFolioNum) {
        satPayload.idempotency_key = `POSDATA-CFDI-${cleanFolioNum}-${cleanTaxId}`.slice(0, 100);
      }
    }
  }
  try {
    const result = await stampWithFacturapiServer(satPayload);
    res.status(result.status).json(result.body);
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Error de conexión con el PAC.',
    });
  }
});

app.post('/api/autofactura/code', apiMutationLimiter, requireAuthorizedCaller, (req, res) => {
  const secret = (process.env.AUTOFACTURA_HMAC_SECRET || '').trim();
  if (!secret) {
    res.status(503).json({
      ok: false,
      error: 'AUTOFACTURA_HMAC_SECRET no está configurada en el servidor.',
    });
    return;
  }
  const { folio, date, total } = req.body || {};
  if (
    !String(folio || '').trim() ||
    !/^\d{4}-\d{2}-\d{2}$/.test(String(date || '').trim()) ||
    !Number.isFinite(Number(total)) ||
    Number(total) <= 0
  ) {
    res.status(400).json({ ok: false, error: 'Datos de ticket inválidos.' });
    return;
  }
  const code = computeAutofacturaHmac(secret, folio, date, total);
  res.json({ ok: true, code });
});

app.post('/api/autofactura/stamp', publicSensitiveLimiter, async (req, res) => {
  const hmacSecret = (process.env.AUTOFACTURA_HMAC_SECRET || '').trim();
  if (!hmacSecret) {
    res.status(503).json({
      ok: false,
      error:
        'El portal de autofactura en producción aún no tiene AUTOFACTURA_HMAC_SECRET configurada en el servidor.',
    });
    return;
  }
  if (!(process.env.FACTURAPI_SECRET_KEY || '').trim()) {
    res.status(503).json({
      ok: false,
      error:
        'El timbrado SAT en producción aún no tiene FACTURAPI_SECRET_KEY configurada en el servidor.',
    });
    return;
  }

  const {
    ticketFolio,
    date,
    total,
    verificationCode,
    receiver,
    payment,
  } = req.body || {};

  const cleanDate = String(date || '').trim();
  if (!String(ticketFolio || '').trim() || !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    res.status(400).json({ ok: false, error: 'Folio o fecha de ticket inválidos (usa YYYY-MM-DD).' });
    return;
  }

  const validationError = validateCfdiInputServer({
    rfcReceptor: receiver?.rfc,
    razonSocial: receiver?.razonSocial,
    codigoPostal: receiver?.codigoPostal,
    total,
  });
  if (validationError) {
    res.status(400).json({ ok: false, error: validationError });
    return;
  }

  const expectedCode = computeAutofacturaHmac(hmacSecret, ticketFolio, cleanDate, total);
  if (!timingSafeEqualStr(String(verificationCode || '').trim().toUpperCase(), expectedCode)) {
    res.status(403).json({
      ok: false,
      error: 'Código de verificación de autofactura inválido para este ticket.',
    });
    return;
  }

  const cleanFolio = String(ticketFolio).trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  const cents = Math.round(Math.max(0, Number(total) || 0) * 100);
  const ticketKey = `${cleanFolio}|${cleanDate}|${cents}`;
  const idempotencyKey = `POSDATA-AF-${cleanFolio}-${cleanDate}-${cents}`.slice(0, 100);
  const now = Date.now();
  const IN_FLIGHT_TTL_MS = 60_000;
  const existingStamp = autofacturaStampedCache.get(ticketKey);
  if (
    existingStamp &&
    ((existingStamp.state === 'in_flight' && now - existingStamp.ts < IN_FLIGHT_TTL_MS) ||
      (existingStamp.state === 'stamped' && now - existingStamp.ts < STAMPED_TTL_MS))
  ) {
    res.status(409).json({
      ok: false,
      error: 'Este ticket ya fue facturado o está siendo procesado.',
    });
    return;
  }

  if (autofacturaStampedCache.size >= MAX_STAMPED_CACHE) {
    for (const [k, entry] of autofacturaStampedCache.entries()) {
      const expired =
        entry.state === 'in_flight'
          ? now - entry.ts >= IN_FLIGHT_TTL_MS
          : now - entry.ts >= STAMPED_TTL_MS;
      if (expired) {
        autofacturaStampedCache.delete(k);
      }
    }
    while (autofacturaStampedCache.size >= MAX_STAMPED_CACHE) {
      const oldestKey = autofacturaStampedCache.keys().next().value;
      if (oldestKey === undefined) break;
      autofacturaStampedCache.delete(oldestKey);
    }
  }
  autofacturaStampedCache.set(ticketKey, { state: 'in_flight', ts: now });

  const serverProductKey =
    String(process.env.FACTURAPI_DEFAULT_PRODUCT_KEY || '90101501').replace(/[^0-9]/g, '') || '90101501';
  const serverUnitKey =
    String(process.env.FACTURAPI_DEFAULT_UNIT_KEY || 'E48').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'E48';
  const serverTaxRate = Math.max(
    0,
    Math.min(0.5, (Number(process.env.FACTURAPI_DEFAULT_TAX_RATE ?? 16) || 16) / 100),
  );
  const rawPaymentForm = String(payment?.formaPago || '01').trim();
  const safePaymentForm = /^(01|02|03|04|28|99)$/.test(rawPaymentForm) ? rawPaymentForm : '01';

  const facturapiPayload = {
    type: 'I',
    external_id: idempotencyKey,
    idempotency_key: idempotencyKey,
    customer: {
      legal_name: String(receiver.razonSocial).trim().toUpperCase(),
      tax_id: String(receiver.rfc).trim().toUpperCase(),
      tax_system: String(receiver.regimenFiscal || '612'),
      address: { zip: String(receiver.codigoPostal).trim() },
      ...(receiver.email ? { email: String(receiver.email).trim() } : {}),
    },
    use: String(receiver.usoCfdi || 'G03'),
    payment_form: safePaymentForm,
    payment_method: payment?.metodoPago === 'PPD' ? 'PPD' : 'PUE',
    items: [
      {
        quantity: 1,
        product: {
          description: `Consumo en establecimiento · Ticket ${cleanFolio}`,
          product_key: serverProductKey,
          unit_key: serverUnitKey,
          price: Math.round(Number(total) * 100) / 100,
          tax_included: true,
          taxes: [
            {
              type: 'IVA',
              rate: serverTaxRate,
            },
          ],
        },
      },
    ],
  };

  try {
    const result = await stampWithFacturapiServer(facturapiPayload);
    if (result.status >= 200 && result.status < 300 && result.body?.ok) {
      autofacturaStampedCache.set(ticketKey, { state: 'stamped', ts: Date.now() });
    } else {
      autofacturaStampedCache.delete(ticketKey);
    }
    res.status(result.status).json(result.body);
  } catch (err) {
    autofacturaStampedCache.delete(ticketKey);
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Error de conexión con Facturapi.',
    });
  }
});

app.post('/api/webhooks/delivery/:platform', publicSensitiveLimiter, (req, res) => {
  const platform = String(req.params.platform || '').toLowerCase();
  if (!['uber_eats', 'rappi', 'didi_food'].includes(platform)) {
    res.status(400).json({ ok: false, error: 'Plataforma de delivery no soportada.' });
    return;
  }
  const secret = (process.env.DELIVERY_WEBHOOK_SECRET || '').trim();
  if (!secret) {
    res.status(503).json({
      ok: false,
      error: 'DELIVERY_WEBHOOK_SECRET no está configurada en el servidor (fail-closed).',
    });
    return;
  }
  const sig = String(req.header('x-posdata-signature') || '').trim().toLowerCase();
  const expected = crypto
    .createHmac('sha256', secret)
    .update(req.rawBody || Buffer.from(''))
    .digest('hex');
  if (!timingSafeEqualStr(sig, expected)) {
    res.status(401).json({ ok: false, error: 'Firma HMAC de webhook inválida o faltante.' });
    return;
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const event = {
    eventId: `dlv_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
    platform,
    externalFolio: String(body.externalFolio || body.order_id || body.id || '').slice(0, 64),
    customerName: String(body.customerName || body.customer?.name || 'Cliente Delivery').slice(0, 80),
    total: Number.isFinite(Number(body.total)) ? Math.round(Number(body.total) * 100) / 100 : 0,
    receivedAt: new Date().toISOString(),
  };
  deliveryEventsBuffer.unshift(event);
  if (deliveryEventsBuffer.length > MAX_DELIVERY_EVENTS) {
    deliveryEventsBuffer.length = MAX_DELIVERY_EVENTS;
  }

  res.json({
    ok: true,
    accepted: true,
    ...event,
  });
});

app.get('/api/webhooks/delivery/events', requireAuthorizedCaller, (_req, res) => {
  res.json({
    ok: true,
    events: deliveryEventsBuffer,
  });
});

app.post('/api/terminals/payment-intent', apiMutationLimiter, requireAuthorizedCaller, async (req, res) => {
  const provider = String(req.body?.provider || '').trim();
  const amount = Math.round(Number(req.body?.amount || 0) * 100) / 100;
  const folio = String(req.body?.folio || '').trim().slice(0, 40);
  const description = String(req.body?.description || `Venta ${folio}`).trim().slice(0, 80);

  if (!Number.isFinite(amount) || amount <= 0) {
    res.status(400).json({ ok: false, error: 'Monto inválido para terminal.' });
    return;
  }

  try {
    if (provider === 'mercado_pago_point') {
      const mpToken = (process.env.MP_ACCESS_TOKEN || '').trim();
      const deviceId = String(req.body?.deviceId || '').trim();
      if (!mpToken) {
        res.status(503).json({
          ok: false,
          error: 'MP_ACCESS_TOKEN no está configurada en el servidor.',
        });
        return;
      }
      if (!deviceId) {
        res.status(400).json({ ok: false, error: 'Falta el Device ID de la terminal Mercado Pago.' });
        return;
      }
      const url = `https://api.mercadopago.com/point/integration-api/devices/${encodeURIComponent(deviceId)}/payment-intents`;
      const mpIdempotencyKey = `posdata-mp-${(folio || 'venta').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32)}-${Math.round(amount * 100)}`;
      const { res: upstream, data } = await fetchJsonWithTimeout(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mpToken}`,
          'X-Idempotency-Key': mpIdempotencyKey,
        },
        body: JSON.stringify({
          amount: Math.round(amount * 100),
          description,
          additional_info: {
            external_reference: folio || `POS-${Date.now()}`,
            print_on_terminal: true,
          },
        }),
      });
      if (!upstream.ok || !data?.id) {
        res.status(upstream.status || 502).json({
          ok: false,
          error: data?.message || `Mercado Pago Point respondió HTTP ${upstream.status}.`,
        });
        return;
      }
      const authCode = String(data.id).slice(-6).toUpperCase();
      res.json({
        ok: true,
        provider,
        authorizationCode: authCode,
        terminalReference: String(data.id),
      });
      return;
    }

    if (provider === 'clip') {
      const clipKey = (process.env.CLIP_API_KEY || '').trim();
      const terminalSerial = String(req.body?.terminalSerial || '').trim();
      if (!clipKey) {
        res.status(503).json({
          ok: false,
          error: 'CLIP_API_KEY no está configurada en el servidor.',
        });
        return;
      }
      if (!terminalSerial) {
        res.status(400).json({ ok: false, error: 'Falta el serial o correo asignado de la terminal Clip.' });
        return;
      }
      const { res: upstream, data } = await fetchJsonWithTimeout('https://api-gw.payclip.com/paymentrequest', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': clipKey,
        },
        body: JSON.stringify({
          amount,
          assigned_user: terminalSerial,
          reference: folio || `POS-${Date.now()}`,
          message: description.slice(0, 60),
        }),
      });
      if (!upstream.ok) {
        res.status(upstream.status || 502).json({
          ok: false,
          error: data?.message || `Clip API respondió HTTP ${upstream.status}.`,
        });
        return;
      }
      const authCode = String(data?.receipt_no || data?.payment_request_id || '')
        .slice(-6)
        .toUpperCase();
      res.json({
        ok: true,
        provider,
        authorizationCode: authCode || 'OK',
        terminalReference: String(data?.payment_request_id || authCode || folio),
      });
      return;
    }

    res.status(400).json({ ok: false, error: 'Proveedor de terminal no soportado.' });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Error de conexión con la terminal bancaria.',
    });
  }
});

const SUGGESTION_CATEGORY_LABELS = {
  nueva_funcion: 'Nueva función',
  mejora: 'Mejora',
  error: 'Reporte de error',
  diseno: 'Diseño / Interfaz',
  otro: 'Otro comentario',
};

app.post('/api/suggestions/notify', suggestionNotifyLimiter, requireVerifiedUserCaller, async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const category = String(body.category || 'mejora').trim();
  if (!Object.prototype.hasOwnProperty.call(SUGGESTION_CATEGORY_LABELS, category)) {
    res.status(400).json({ ok: false, error: 'Categoría de sugerencia no válida.' });
    return;
  }

  const subject = String(body.subject || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 100);
  const message = String(body.message || '').trim().slice(0, 1500);
  if (subject.length < 3 || message.length < 5) {
    res.status(400).json({ ok: false, error: 'Asunto o mensaje demasiado corto.' });
    return;
  }

  const senderName = String(body.senderName || 'Usuario POS & Data').replace(/[\r\n]+/g, ' ').trim().slice(0, 80);
  const tokenEmail = String(req.authCaller?.user?.email || '').trim();
  const senderEmail = (tokenEmail || String(body.senderEmail || '')).replace(/[\r\n]+/g, ' ').trim().slice(0, 120);
  const branchName = String(body.branchName || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 80);
  const appVersion = String(body.appVersion || '1.0.3').replace(/[\r\n]+/g, ' ').trim().slice(0, 24);
  const platformInfo = String(body.platformInfo || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 120);
  const suggestionId = String(body.suggestionId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);

  const provider = resolveSuggestionsEmailProvider();
  if (!provider) {
    res.json({
      ok: true,
      delivered: false,
      configured: false,
      provider: 'none',
    });
    return;
  }

  const toEmailRaw = (process.env.SUGGESTIONS_TO_EMAIL || 'hypnofloyd@gmail.com').trim();
  const toEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmailRaw) ? toEmailRaw : 'hypnofloyd@gmail.com';
  const categoryLabel = SUGGESTION_CATEGORY_LABELS[category];
  const emailSubject = `[POS & Data · ${categoryLabel}] ${subject}`;
  const emailText = [
    `Nueva sugerencia recibida en POS & Data`,
    `========================================`,
    `Folio: ${suggestionId || 'N/A'}`,
    `Categoría: ${categoryLabel}`,
    `Asunto: ${subject}`,
    `Remitente: ${senderName}${senderEmail ? ` (${senderEmail})` : ''}`,
    `Sucursal: ${branchName || 'No especificada'}`,
    `Versión: v${appVersion}`,
    `Dispositivo: ${platformInfo || 'No especificado'}`,
    ``,
    `Mensaje:`,
    message,
  ].join('\n');

  try {
    if (provider === 'resend') {
      const apiKey = (process.env.RESEND_API_KEY || '').trim();
      const fromEmail = (process.env.RESEND_FROM_EMAIL || 'POS & Data <onboarding@resend.dev>').trim();
      const { res: upstream, data } = await fetchJsonWithTimeout('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [toEmail],
          ...(senderEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail) ? { reply_to: senderEmail } : {}),
          subject: emailSubject,
          text: emailText,
        }),
      });
      if (!upstream.ok) {
        res.status(502).json({
          ok: false,
          delivered: false,
          configured: true,
          provider,
          error: data?.message || `Resend respondió HTTP ${upstream.status}.`,
        });
        return;
      }
      res.json({ ok: true, delivered: true, configured: true, provider, messageId: String(data?.id || '') });
      return;
    }

    if (provider === 'web3forms') {
      const accessKey = (process.env.WEB3FORMS_ACCESS_KEY || '').trim();
      const { res: upstream, data } = await fetchJsonWithTimeout('https://api.web3forms.com/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          access_key: accessKey,
          subject: emailSubject,
          from_name: senderName,
          email: senderEmail || toEmail,
          message: emailText,
        }),
      });
      if (!upstream.ok || data?.success === false) {
        res.status(502).json({
          ok: false,
          delivered: false,
          configured: true,
          provider,
          error: data?.message || `Web3Forms respondió HTTP ${upstream.status}.`,
        });
        return;
      }
      res.json({ ok: true, delivered: true, configured: true, provider });
      return;
    }

    if (provider === 'formspree') {
      const endpoint = (process.env.FORMSPREE_ENDPOINT || '').trim();
      const { res: upstream, data } = await fetchJsonWithTimeout(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          _subject: emailSubject,
          email: senderEmail || toEmail,
          name: senderName,
          category: categoryLabel,
          branch: branchName,
          version: `v${appVersion}`,
          message: emailText,
        }),
      });
      if (!upstream.ok) {
        res.status(502).json({
          ok: false,
          delivered: false,
          configured: true,
          provider,
          error: data?.error || `Formspree respondió HTTP ${upstream.status}.`,
        });
        return;
      }
      res.json({ ok: true, delivered: true, configured: true, provider });
      return;
    }

    res.json({ ok: true, delivered: false, configured: false, provider: 'none' });
  } catch (err) {
    res.status(502).json({
      ok: false,
      delivered: false,
      configured: true,
      provider,
      error: err instanceof Error ? err.message : 'Error de red enviando copia por correo.',
    });
  }
});

// Unknown /api/* routes return JSON 404 instead of SPA HTML
app.all('/api/*', (_req, res) => {
  res.status(404).json({ ok: false, error: 'Ruta API no encontrada.' });
});

// Static SPA serving for Cloud Run production
if (fs.existsSync(DIST_INDEX)) {
  app.use(
    express.static(DIST_DIR, {
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('version.json') || filePath.endsWith('index.html')) {
          res.setHeader('Cache-Control', 'no-store');
        }
      },
    }),
  );

  app.get('*', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(DIST_INDEX);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  app.listen(PORT, HOST, () => {
    console.log(`[POS & Data Server v1.0.3] Escuchando en http://${HOST}:${PORT}`);
  });
}

export default app;
