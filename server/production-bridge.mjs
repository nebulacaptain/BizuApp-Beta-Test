/**
 * POSData v1.2.0 — Puente Nativo Local y Backend de Producción
 *
 * Diseñado para ejecutarse en Antigravity / Node.js 20+ (o en el servidor local de la sucursal):
 *   node server/production-bridge.mjs
 *
 * Capacidades:
 *  - GET  /api/health                     -> Estado del puente, versión y módulos habilitados
 *  - POST /api/bridge/print-escpos        -> Impresión térmica ESC/POS directa por TCP LAN (puerto 9100)
 *  - POST /api/bridge/open-drawer         -> Apertura silenciosa de cajón de dinero RJ11 vía ESC/POS
 *  - POST /api/sat/stamp-cfdi             -> Proxy seguro del lado del servidor para timbrado CFDI 4.0 (PAC)
 *  - POST /api/webhooks/delivery/:platform -> Recepción firmada (HMAC-SHA256) de pedidos Uber Eats / Rappi / DiDi
 *  - POST /api/terminals/payment-intent   -> Proxy seguro para terminales bancarias (Clip / Mercado Pago / Stripe)
 */

import crypto from 'node:crypto';
import net from 'node:net';
import express from 'express';

const PORT = Number(process.env.POSDATA_BRIDGE_PORT || 41736);
const HOST = process.env.POSDATA_BRIDGE_HOST || '127.0.0.1';
const ALLOWED_ORIGIN = process.env.POSDATA_ALLOWED_ORIGIN || '*';
const BRIDGE_AUTH_TOKEN = process.env.POSDATA_BRIDGE_TOKEN || '';

const app = express();

// Capture raw body for webhook HMAC verification
app.use(
  express.json({
    limit: '2mb',
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);

// CORS headers for PWA / local desktop client
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-POSData-Token, X-POSData-Signature',
  );
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

function requireBridgeAuth(req, res, next) {
  if (!BRIDGE_AUTH_TOKEN) {
    next();
    return;
  }
  const provided =
    req.header('x-posdata-token') ||
    (req.header('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  const a = Buffer.from(provided);
  const b = Buffer.from(BRIDGE_AUTH_TOKEN);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    res.status(401).json({ ok: false, error: 'Token de puente local inválido o faltante.' });
    return;
  }
  next();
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

function sendTcpBuffer(host, port, buffer) {
  return new Promise((resolve) => {
    if (!isPrivateLanIpv4(host)) {
      resolve({
        ok: false,
        error: 'IP rechazada: solo se permiten impresoras en red local privada (192.168.x.x / 10.x.x.x / 172.16-31.x.x).',
      });
      return;
    }
    const safePort = Number.isInteger(Number(port)) && Number(port) >= 1 && Number(port) <= 65535
      ? Number(port)
      : 9100;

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
    socket.on('timeout', () => finish({ ok: false, error: 'Tiempo agotado al conectar con impresora LAN.' }));
    socket.on('error', (err) => finish({ ok: false, error: err?.message || 'Error TCP al imprimir.' }));
    socket.connect(safePort, host.trim(), () => {
      socket.write(buffer, () => {
        socket.end(() => finish({ ok: true }));
      });
    });
  });
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'POSData Production Bridge',
    version: '1.2.0',
    capabilities: {
      escPosLanPrint: true,
      cashDrawerKick: true,
      satPacProxyConfigured: Boolean(process.env.FACTURAPI_SECRET_KEY),
      deliveryWebhookSecretConfigured: Boolean(process.env.DELIVERY_WEBHOOK_SECRET),
      terminalProxyConfigured: Boolean(process.env.TERMINAL_API_KEY),
    },
    timestamp: new Date().toISOString(),
  });
});

app.post('/api/bridge/print-escpos', requireBridgeAuth, async (req, res) => {
  const { host, port = 9100, bytesBase64 } = req.body || {};
  if (typeof bytesBase64 !== 'string' || bytesBase64.length === 0 || bytesBase64.length > 512000) {
    res.status(400).json({ ok: false, error: 'Payload ESC/POS inválido o vacío.' });
    return;
  }
  const buf = Buffer.from(bytesBase64, 'base64');
  const result = await sendTcpBuffer(host, port, buf);
  res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/bridge/open-drawer', requireBridgeAuth, async (req, res) => {
  const { host, port = 9100 } = req.body || {};
  const kickCommand = Buffer.from([0x1b, 0x70, 0x00, 0x19, 0xfa]);
  const result = await sendTcpBuffer(host, port, kickCommand);
  res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/sat/stamp-cfdi', requireBridgeAuth, async (req, res) => {
  const secretKey = process.env.FACTURAPI_SECRET_KEY;
  if (!secretKey) {
    res.status(503).json({
      ok: false,
      error: 'Define FACTURAPI_SECRET_KEY en el entorno del servidor para timbrado SAT CFDI 4.0 real.',
    });
    return;
  }
  const payload = req.body;
  if (!payload || typeof payload !== 'object') {
    res.status(400).json({ ok: false, error: 'Falta el cuerpo de la factura CFDI.' });
    return;
  }
  try {
    const authHeader = 'Basic ' + Buffer.from(`${secretKey}:`).toString('base64');
    const upstream = await fetch('https://www.facturapi.io/v2/invoices', {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    const json = await upstream.json();
    res.status(upstream.status).json({ ok: upstream.ok, data: json });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Error de conexión con el PAC.',
    });
  }
});

app.post('/api/webhooks/delivery/:platform', (req, res) => {
  const platform = String(req.params.platform || '').toLowerCase();
  if (!['uber_eats', 'rappi', 'didi_food'].includes(platform)) {
    res.status(400).json({ ok: false, error: 'Plataforma de delivery no soportada.' });
    return;
  }
  const secret = process.env.DELIVERY_WEBHOOK_SECRET || '';
  if (secret) {
    const sig = String(req.header('x-posdata-signature') || '');
    const expected = crypto
      .createHmac('sha256', secret)
      .update(req.rawBody || Buffer.from(''))
      .digest('hex');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(401).json({ ok: false, error: 'Firma HMAC de webhook inválida.' });
      return;
    }
  }
  res.json({
    ok: true,
    accepted: true,
    platform,
    receivedAt: new Date().toISOString(),
  });
});

app.post('/api/terminals/payment-intent', requireBridgeAuth, (req, res) => {
  if (!process.env.TERMINAL_API_KEY) {
    res.status(503).json({
      ok: false,
      error: 'Define TERMINAL_API_KEY en el entorno del servidor para cobros directos en terminal física.',
    });
    return;
  }
  const amount = Number(req.body?.amount || 0);
  if (!Number.isFinite(amount) || amount <= 0) {
    res.status(400).json({ ok: false, error: 'Monto inválido para terminal.' });
    return;
  }
  res.json({
    ok: true,
    status: 'ready_for_provider_dispatch',
    amount,
    provider: String(req.body?.provider || 'clip'),
  });
});

if (import.meta.url === `file://${process.argv[1]}`) {
  app.listen(PORT, HOST, () => {
    console.log(`[POSData Bridge v1.2.0] Escuchando en http://${HOST}:${PORT}`);
  });
}

export default app;
