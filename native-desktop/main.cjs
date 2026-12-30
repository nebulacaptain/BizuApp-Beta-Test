const { app, BrowserWindow, Menu, dialog, ipcMain, session, shell } = require('electron');
const { execFile, spawn } = require('child_process');
const crypto = require('crypto');
const http = require('http');
const https = require('https');
const net = require('net');
const os = require('os');
const path = require('path');
const fs = require('fs');

if (process.platform === 'win32') {
  app.setAppUserModelId('com.posdata.app');
}

// Optimización para PCs de 2–4 GB de RAM: límites estrictos de heap V8, caché de disco y procesos Chromium
const TOTAL_RAM_BYTES = os.totalmem();
const IS_LOW_RAM_PC = TOTAL_RAM_BYTES <= 4.8 * 1024 * 1024 * 1024;
app.commandLine.appendSwitch('js-flags', IS_LOW_RAM_PC ? '--max-old-space-size=200' : '--max-old-space-size=256');
app.commandLine.appendSwitch('disk-cache-size', IS_LOW_RAM_PC ? '20971520' : '33554432');
app.commandLine.appendSwitch('renderer-process-limit', IS_LOW_RAM_PC ? '1' : '2');
app.commandLine.appendSwitch(
  'disable-features',
  'CalculateNativeWinOcclusion,HardwareMediaKeyHandling,MediaRouter,AutofillServerCommunication',
);
if (IS_LOW_RAM_PC) {
  app.commandLine.appendSwitch('enable-low-end-device-mode');
  app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
}

const DATA_DIR = path.join(app.getPath('documents'), 'POSData');
const TXT_DB_PATH = path.join(DATA_DIR, 'POSData-BaseDeDatos.txt');
const LEGACY_TXT_DB_PATH = path.join(app.getPath('documents'), 'BizuApp', 'BizuApp-BaseDeDatos.txt');
const WEB_DIST_DIR = path.resolve(__dirname, 'web-dist');
const WEB_DIST_PREFIX = WEB_DIST_DIR + path.sep;
const APP_VERSION = app.getVersion() || '1.0.2';
const GITHUB_REPO = (process.env.POSDATA_GITHUB_REPO || 'nebulacaptain/BizuApp-Beta-Test').trim();
const GITHUB_RELEASES_URL = `https://github.com/${GITHUB_REPO}/releases`;
// URL de producción (se actualiza tras desplegar Cloud Run; sobreescribible vía POSDATA_APP_URL)
const LIVE_APP_URL =
  process.env.POSDATA_APP_URL ||
  process.env.BIZU_APP_URL ||
  'https://posdata-bizu.cloud.run';
const PREFERRED_PORT = 41735;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

let mainWindow = null;
let staticServer = null;
let localAppUrl = null;
let usingOfflineFallback = false;

function resolveWindowIconPath() {
  const icoPath = path.join(__dirname, 'build', 'icon.ico');
  if (fs.existsSync(icoPath)) return icoPath;
  const pngPath = path.join(__dirname, 'build', 'icon.png');
  if (fs.existsSync(pngPath)) return pngPath;
  return undefined;
}

function ensureTxtDatabaseFile() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(TXT_DB_PATH)) {
    // Migración automática sin pérdida desde instalación anterior BizuApp si existe
    if (fs.existsSync(LEGACY_TXT_DB_PATH)) {
      fs.copyFileSync(LEGACY_TXT_DB_PATH, TXT_DB_PATH);
      return;
    }
    fs.writeFileSync(
      TXT_DB_PATH,
      [
        '========================================================================',
        `  POS & DATA v${APP_VERSION} · BASE DE DATOS EDITABLE (.TXT)`,
        '========================================================================',
        '# Archivo creado automaticamente al instalar POS & Data en Windows.',
        '# Conectado a la misma base de datos en vivo que tu app Android (.apk).',
        '# Puedes abrirlo con Bloc de notas y sincronizar cambios desde Configuracion.',
        '',
        '[SUCURSALES]',
        '# Formato: ID | Nombre | Direccion | Estado(ACTIVA/INACTIVA) | NuevaClave(opcional)',
        '',
        '[EMPLEADOS]',
        '# Formato: ID | Nombre Completo | Puesto | Estado(ACTIVO/INACTIVO)',
        '',
        '[JORNADAS]',
        '# Formato: ID | Fecha | Sucursal | Estado | RespT1 | RespT2 | FondoT1 | FondoT2 | Observaciones',
        '',
      ].join('\r\n'),
      'utf8',
    );
  }
}

function proxyApiRequest(req, res) {
  const liveOrigin = new URL(LIVE_APP_URL).origin;
  const targetUrl = new URL(req.url || '/api/health', LIVE_APP_URL);
  if (targetUrl.origin !== liveOrigin) {
    res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error: 'Origen API proxy no permitido.' }));
    return;
  }
  const transport = targetUrl.protocol === 'https:' ? https : http;
  const maxBodyBytes = 2 * 1024 * 1024;
  const chunks = [];
  let totalBytes = 0;
  let aborted = false;

  req.on('data', (chunk) => {
    totalBytes += chunk.length;
    if (totalBytes > maxBodyBytes) {
      aborted = true;
      res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: 'Solicitud API excede el límite seguro de 2 MB.' }));
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });

  req.on('end', () => {
    if (aborted) return;
    const bodyBuf = Buffer.concat(chunks);
    const forwardHeaders = {};
    for (const hName of ['content-type', 'authorization', 'x-posdata-token', 'accept']) {
      if (req.headers[hName]) forwardHeaders[hName] = req.headers[hName];
    }
    if (bodyBuf.length > 0) {
      forwardHeaders['content-length'] = String(bodyBuf.length);
    }

    const upstreamReq = transport.request(
      targetUrl,
      {
        method: req.method || 'GET',
        headers: forwardHeaders,
        timeout: 15000,
      },
      (upstreamRes) => {
        const resHeaders = {};
        if (upstreamRes.headers['content-type']) {
          resHeaders['Content-Type'] = upstreamRes.headers['content-type'];
        }
        res.writeHead(upstreamRes.statusCode || 502, resHeaders);
        upstreamRes.pipe(res);
      },
    );

    upstreamReq.on('timeout', () => {
      upstreamReq.destroy();
      if (!res.headersSent) {
        res.writeHead(504, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, offline: true, error: 'Tiempo agotado al contactar el servidor POS & Data.' }));
      }
    });

    upstreamReq.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, offline: true, error: 'Sin conexión con el servidor POS & Data.' }));
      }
    });

    if (bodyBuf.length > 0) upstreamReq.write(bodyBuf);
    upstreamReq.end();
  });
}

function startBundledWebServer() {
  return new Promise((resolve) => {
    if (localAppUrl) {
      resolve(localAppUrl);
      return;
    }
    const indexPath = path.join(WEB_DIST_DIR, 'index.html');
    if (!fs.existsSync(indexPath)) {
      resolve(null);
      return;
    }

    const server = http.createServer((req, res) => {
      const reqUrl = (req.url || '/').split('?')[0];
      if (reqUrl.startsWith('/api/')) {
        proxyApiRequest(req, res);
        return;
      }

      let decoded = '/';
      try {
        decoded = decodeURIComponent(reqUrl);
      } catch {
        decoded = '/';
      }
      const relativeRel = decoded.replace(/^[/\\]+/, '');
      let filePath = relativeRel
        ? path.resolve(WEB_DIST_DIR, relativeRel)
        : indexPath;

      if (
        (filePath !== WEB_DIST_DIR && !filePath.startsWith(WEB_DIST_PREFIX)) ||
        !fs.existsSync(filePath) ||
        fs.statSync(filePath).isDirectory()
      ) {
        filePath = indexPath;
      }

      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const headers = { 'Content-Type': contentType };
      if (ext === '.html' || ext === '.json') {
        headers['Cache-Control'] = 'no-store, no-cache, must-revalidate';
      }
      res.writeHead(200, headers);
      fs.createReadStream(filePath).pipe(res);
    });

    server.once('error', () => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        staticServer = server;
        localAppUrl = `http://localhost:${addr.port}`;
        resolve(localAppUrl);
      });
    });

    server.listen(PREFERRED_PORT, '127.0.0.1', () => {
      staticServer = server;
      localAppUrl = `http://localhost:${PREFERRED_PORT}`;
      resolve(localAppUrl);
    });
  });
}

function isTrustedNavigationUrl(targetUrl) {
  try {
    const parsed = new URL(targetUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    const liveOrigin = new URL(LIVE_APP_URL).origin;
    if (parsed.origin === liveOrigin) return true;
    if (host === '127.0.0.1' || host === 'localhost') return true;
    return (
      host === 'accounts.google.com' ||
      host.endsWith('.firebaseapp.com') ||
      host.endsWith('.google.com') ||
      host.endsWith('.googleapis.com')
    );
  } catch {
    return false;
  }
}

function isTrustedIpcSender(evt) {
  const senderUrl = evt?.senderFrame?.url || evt?.sender?.getURL?.() || '';
  if (!senderUrl) return false;
  try {
    const parsed = new URL(senderUrl);
    const liveOrigin = new URL(LIVE_APP_URL).origin;
    if (parsed.origin === liveOrigin) return true;
    if (localAppUrl) {
      const localOrigin = new URL(localAppUrl);
      if (parsed.origin === localOrigin.origin) return true;
      if (
        parsed.protocol === 'http:' &&
        (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') &&
        parsed.port === localOrigin.port
      ) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

function assertTrustedIpcSender(evt) {
  if (!isTrustedIpcSender(evt)) {
    throw new Error('Origen IPC no autorizado.');
  }
}

function buildSpanishAppMenu() {
  return Menu.buildFromTemplate([
    {
      label: 'Archivo',
      submenu: [
        {
          label: 'Abrir respaldo editable (.txt)',
          click: () => {
            ensureTxtDatabaseFile();
            void shell.openPath(TXT_DB_PATH);
          },
        },
        {
          label: 'Recargar aplicación',
          accelerator: 'CmdOrCtrl+R',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.reloadIgnoringCache();
            }
          },
        },
        { type: 'separator' },
        { label: 'Salir', role: 'quit' },
      ],
    },
    {
      label: 'Ver',
      submenu: [
        { label: 'Pantalla completa', accelerator: 'F11', role: 'togglefullscreen' },
        { label: 'Acercar', role: 'zoomIn' },
        { label: 'Alejar', role: 'zoomOut' },
        { label: 'Tamaño real', role: 'resetZoom' },
      ],
    },
    {
      label: 'Ayuda',
      submenu: [
        {
          label: 'Abrir versión web en navegador',
          click: () => void shell.openExternal(LIVE_APP_URL),
        },
        {
          label: 'Buscar actualizaciones en GitHub',
          click: () => void shell.openExternal(GITHUB_RELEASES_URL),
        },
        {
          label: `Acerca de POS & Data v${APP_VERSION}`,
          click: () => {
            const installDir = path.dirname(app.getPath('exe'));
            void dialog.showMessageBox(mainWindow ?? undefined, {
              type: 'info',
              title: `POS & Data v${APP_VERSION}`,
              message: `POS & Data v${APP_VERSION} — Edición Nativa Windows`,
              detail: [
                `Carpeta instalada: ${installDir}`,
                `Respaldo editable: ${TXT_DB_PATH}`,
                `Actualizaciones GitHub: ${GITHUB_REPO}`,
              ].join('\n'),
              buttons: ['Aceptar'],
            });
          },
        },
      ],
    },
  ]);
}

async function createWindow() {
  ensureTxtDatabaseFile();
  usingOfflineFallback = false;
  const iconPath = resolveWindowIconPath();

  try {
    const cleanUa = session.defaultSession.getUserAgent().replace(/\s*Electron\/[^\s]+/gi, '');
    session.defaultSession.setUserAgent(cleanUa);
  } catch {
    // ignore UA adjustment error
  }

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: `POS & Data v${APP_VERSION} · POS y Control Operativo`,
    autoHideMenuBar: true,
    backgroundColor: '#141415',
    ...(iconPath ? { icon: iconPath } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
  });

  // Si alguna carga remota falla, respalda con el servidor local empaquetado
  mainWindow.webContents.on('did-fail-load', async (_event, errorCode, _desc, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3 || usingOfflineFallback) return;
    if (validatedURL && (validatedURL.startsWith('http://127.0.0.1') || validatedURL.startsWith('http://localhost'))) {
      return;
    }
    const localUrl = await startBundledWebServer();
    if (localUrl && mainWindow && !mainWindow.isDestroyed()) {
      usingOfflineFallback = true;
      mainWindow.loadURL(localUrl);
    }
  });

  mainWindow.webContents.on('will-navigate', (event, navUrl) => {
    if (!isTrustedNavigationUrl(navUrl)) {
      event.preventDefault();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return { action: 'deny' };
      }
      const host = parsed.hostname.toLowerCase();
      const liveOrigin = new URL(LIVE_APP_URL).origin;
      const isAuthOrInternal =
        parsed.origin === liveOrigin ||
        host === '127.0.0.1' ||
        host === 'localhost' ||
        host === 'accounts.google.com' ||
        host.endsWith('.firebaseapp.com') ||
        host.endsWith('.google.com') ||
        host.endsWith('.googleapis.com') ||
        host.endsWith('.gstatic.com');
      if (isAuthOrInternal) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            autoHideMenuBar: true,
            width: 520,
            height: 680,
            backgroundColor: '#141415',
            ...(iconPath ? { icon: iconPath } : {}),
            webPreferences: {
              contextIsolation: true,
              nodeIntegration: false,
              sandbox: true,
              spellcheck: false,
            },
          },
        };
      }
      shell.openExternal(url);
    } catch {
      // ignore invalid URL
    }
    return { action: 'deny' };
  });

  // Arranque nativo local-first desde archivos instalados en C:\ (y sincronización en la nube)
  const bundledUrl = await startBundledWebServer();
  if (bundledUrl) {
    usingOfflineFallback = true;
    mainWindow.loadURL(bundledUrl);
  } else {
    mainWindow.loadURL(LIVE_APP_URL);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.handle('bizu:getTxtDbPath', (evt) => {
  assertTrustedIpcSender(evt);
  return TXT_DB_PATH;
});
ipcMain.handle('bizu:readTxtDb', (evt) => {
  assertTrustedIpcSender(evt);
  ensureTxtDatabaseFile();
  return fs.readFileSync(TXT_DB_PATH, 'utf8');
});
ipcMain.handle('bizu:writeTxtDb', (evt, content) => {
  assertTrustedIpcSender(evt);
  const text = String(content || '');
  if (Buffer.byteLength(text, 'utf8') > 10 * 1024 * 1024) {
    throw new Error('El respaldo TXT excede el límite seguro de 10 MB.');
  }
  ensureTxtDatabaseFile();
  fs.writeFileSync(TXT_DB_PATH, text, 'utf8');
  return true;
});
ipcMain.handle('bizu:openTxtInNotepad', async (evt) => {
  assertTrustedIpcSender(evt);
  ensureTxtDatabaseFile();
  await shell.openPath(TXT_DB_PATH);
});

function isValidLocalPrinterHost(host) {
  if (typeof host !== 'string') return false;
  const clean = host.trim();
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(clean);
  if (!ipv4Match) return false;
  const [a, b, c, d] = ipv4Match.slice(1).map(Number);
  if ([a, b, c, d].some((n) => n < 0 || n > 255)) return false;
  if (a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

function isValidLocalPrinterPort(port) {
  const num = Number(port);
  return Number.isInteger(num) && num >= 9100 && num <= 9109;
}

function sendTcpEscPos(host, port, buffer) {
  return new Promise((resolve) => {
    if (!isValidLocalPrinterHost(host)) {
      resolve({
        ok: false,
        error: 'IP de impresora inválida (solo se permiten direcciones de red local LAN 192.168.x.x / 10.x.x.x / 172.16-31.x.x).',
      });
      return;
    }
    const requestedPort = port === undefined || port === null || port === '' ? 9100 : Number(port);
    if (!isValidLocalPrinterPort(requestedPort)) {
      resolve({
        ok: false,
        error: 'Puerto TCP rechazado: solo se permiten puertos estándar de impresora térmica ESC/POS (9100-9109).',
      });
      return;
    }
    const safePort = requestedPort;
    const socket = new net.Socket();
    let settled = false;
    const finish = (res) => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch {
        // ignore
      }
      resolve(res);
    };
    socket.setTimeout(4000);
    socket.on('timeout', () => finish({ ok: false, error: 'Tiempo agotado al conectar con impresora LAN.' }));
    socket.on('error', (err) => finish({ ok: false, error: err?.message || 'Error de conexión LAN.' }));
    socket.connect(safePort, host.trim(), () => {
      socket.write(buffer, () => {
        socket.end(() => finish({ ok: true }));
      });
    });
  });
}

function buildWindowsRawSpoolScript() {
  return [
    'param([string]$PrinterName, [string]$FilePath)',
    '$ErrorActionPreference = "Stop"',
    'Add-Type -TypeDefinition @"',
    'using System;',
    'using System.Runtime.InteropServices;',
    'public static class PosDataRawPrinter {',
    '  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]',
    '  public class DOCINFOA {',
    '    [MarshalAs(UnmanagedType.LPStr)] public string pDocName;',
    '    [MarshalAs(UnmanagedType.LPStr)] public string pOutputFile;',
    '    [MarshalAs(UnmanagedType.LPStr)] public string pDataType;',
    '  }',
    '  [DllImport("winspool.drv", EntryPoint="OpenPrinterA", SetLastError=true, CharSet=CharSet.Ansi)]',
    '  public static extern bool OpenPrinter(string szPrinter, out IntPtr hPrinter, IntPtr pd);',
    '  [DllImport("winspool.drv", SetLastError=true)]',
    '  public static extern bool ClosePrinter(IntPtr hPrinter);',
    '  [DllImport("winspool.drv", EntryPoint="StartDocPrinterA", SetLastError=true, CharSet=CharSet.Ansi)]',
    '  public static extern bool StartDocPrinter(IntPtr hPrinter, int level, [In] DOCINFOA di);',
    '  [DllImport("winspool.drv", SetLastError=true)]',
    '  public static extern bool EndDocPrinter(IntPtr hPrinter);',
    '  [DllImport("winspool.drv", SetLastError=true)]',
    '  public static extern bool StartPagePrinter(IntPtr hPrinter);',
    '  [DllImport("winspool.drv", SetLastError=true)]',
    '  public static extern bool EndPagePrinter(IntPtr hPrinter);',
    '  [DllImport("winspool.drv", SetLastError=true)]',
    '  public static extern bool WritePrinter(IntPtr hPrinter, IntPtr pBytes, int dwCount, out int dwWritten);',
    '  public static void SendBytes(string printerName, byte[] bytes) {',
    '    IntPtr hPrinter;',
    '    if (!OpenPrinter(printerName, out hPrinter, IntPtr.Zero))',
    '      throw new Exception("No se pudo abrir la impresora: " + printerName);',
    '    try {',
    '      DOCINFOA di = new DOCINFOA { pDocName = "POSData ESC/POS", pDataType = "RAW" };',
    '      if (!StartDocPrinter(hPrinter, 1, di)) throw new Exception("StartDocPrinter fallo");',
    '      try {',
    '        if (!StartPagePrinter(hPrinter)) throw new Exception("StartPagePrinter fallo");',
    '        try {',
    '          IntPtr ptr = Marshal.AllocCoTaskMem(bytes.Length);',
    '          try {',
    '            Marshal.Copy(bytes, 0, ptr, bytes.Length);',
    '            int written = 0;',
    '            if (!WritePrinter(hPrinter, ptr, bytes.Length, out written))',
    '              throw new Exception("WritePrinter fallo");',
    '          } finally { Marshal.FreeCoTaskMem(ptr); }',
    '        } finally { EndPagePrinter(hPrinter); }',
    '      } finally { EndDocPrinter(hPrinter); }',
    '    } finally { ClosePrinter(hPrinter); }',
    '  }',
    '}',
    '"@',
    '$raw = [System.IO.File]::ReadAllBytes($FilePath)',
    '[PosDataRawPrinter]::SendBytes($PrinterName, $raw)',
  ].join('\r\n');
}

function sendRawBytesToLocalPrinter(deviceName, buffer) {
  return new Promise((resolve) => {
    if (!buffer || buffer.length === 0) {
      resolve({ ok: false, error: 'Sin bytes ESC/POS para enviar.' });
      return;
    }
    if (buffer.length > 512000) {
      resolve({ ok: false, error: 'Trabajo de impresión excede el límite seguro (512 KB).' });
      return;
    }

    const cleanDevice = typeof deviceName === 'string' ? deviceName.trim() : '';
    if (
      cleanDevice &&
      (cleanDevice.startsWith('-') ||
        /[\x00-\x1f\x7f`$|;&<>]/.test(cleanDevice) ||
        cleanDevice.length > 160)
    ) {
      resolve({ ok: false, error: 'Nombre de impresora inválido.' });
      return;
    }
    const token = crypto.randomBytes(6).toString('hex');
    const tmpDataPath = path.join(os.tmpdir(), `posdata-raw-${token}.bin`);
    const tmpScriptPath = path.join(os.tmpdir(), `posdata-spool-${token}.ps1`);

    const cleanup = () => {
      try { if (fs.existsSync(tmpDataPath)) fs.unlinkSync(tmpDataPath); } catch {}
      try { if (fs.existsSync(tmpScriptPath)) fs.unlinkSync(tmpScriptPath); } catch {}
    };

    try {
      fs.writeFileSync(tmpDataPath, buffer);
    } catch (err) {
      cleanup();
      resolve({ ok: false, error: err?.message || 'No se pudo preparar archivo temporal RAW.' });
      return;
    }

    if (process.platform === 'win32') {
      if (!cleanDevice) {
        cleanup();
        resolve({ ok: false, error: 'Selecciona el nombre exacto de la impresora USB de Windows.' });
        return;
      }
      try {
        fs.writeFileSync(tmpScriptPath, buildWindowsRawSpoolScript(), 'utf8');
      } catch (err) {
        cleanup();
        resolve({ ok: false, error: err?.message || 'No se pudo crear helper de cola Windows.' });
        return;
      }
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', tmpScriptPath, '-PrinterName', cleanDevice, '-FilePath', tmpDataPath],
        { timeout: 10000, windowsHide: true },
        (err, _stdout, stderr) => {
          cleanup();
          if (err) {
            resolve({ ok: false, error: (stderr || err.message || 'Error enviando ESC/POS RAW en Windows.').trim() });
          } else {
            resolve({ ok: true });
          }
        },
      );
      return;
    }

    // macOS / Linux RAW printing via CUPS lp
    const args = cleanDevice
      ? ['-d', cleanDevice, '-o', 'raw', '--', tmpDataPath]
      : ['-o', 'raw', '--', tmpDataPath];
    execFile('lp', args, { timeout: 10000 }, (err, _stdout, stderr) => {
      cleanup();
      if (err) {
        resolve({ ok: false, error: (stderr || err.message || 'Error enviando ESC/POS RAW por CUPS.').trim() });
      } else {
        resolve({ ok: true });
      }
    });
  });
}

ipcMain.handle('bizu:listPrinters', async (evt) => {
  assertTrustedIpcSender(evt);
  if (!mainWindow || mainWindow.isDestroyed()) return [];
  try {
    const printers = await mainWindow.webContents.getPrintersAsync();
    return printers.map((p) => ({
      name: p.name,
      displayName: p.displayName || p.name,
      isDefault: Boolean(p.isDefault),
    }));
  } catch {
    return [];
  }
});

ipcMain.handle('bizu:silentPrint', async (evt, deviceName) => {
  assertTrustedIpcSender(evt);
  if (!mainWindow) return false;
  return new Promise((resolve) => {
    const printOpts = {
      silent: true,
      printBackground: true,
      margins: { marginType: 'none' },
      scaleFactor: 100,
      ...(deviceName ? { deviceName: String(deviceName) } : {}),
    };
    mainWindow.webContents.print(printOpts, (success) => {
      resolve(Boolean(success));
    });
  });
});

ipcMain.handle('bizu:printEscPosTcp', async (evt, params) => {
  assertTrustedIpcSender(evt);
  const host = params?.host || '';
  const port = params?.port || 9100;
  const b64 = typeof params?.bytesBase64 === 'string' ? params.bytesBase64 : '';
  if (!b64) return { ok: false, error: 'Sin bytes ESC/POS para enviar.' };
  const buf = Buffer.from(b64, 'base64');
  return sendTcpEscPos(host, port, buf);
});

ipcMain.handle('bizu:printEscPosRaw', async (evt, params) => {
  assertTrustedIpcSender(evt);
  const deviceName = typeof params?.deviceName === 'string' ? params.deviceName.trim() : '';
  const b64 = typeof params?.bytesBase64 === 'string' ? params.bytesBase64 : '';
  // True RAW ESC/POS spooling when bytes are provided and a target printer is named
  if (b64 && deviceName) {
    const buf = Buffer.from(b64, 'base64');
    return sendRawBytesToLocalPrinter(deviceName, buf);
  }
  if (!mainWindow || mainWindow.isDestroyed()) {
    return { ok: false, error: 'Ventana principal no disponible.' };
  }
  return new Promise((resolve) => {
    const printOpts = {
      silent: true,
      printBackground: true,
      margins: { marginType: 'none' },
      scaleFactor: 100,
      ...(deviceName ? { deviceName } : {}),
    };
    mainWindow.webContents.print(printOpts, (success, failureReason) => {
      resolve(success ? { ok: true } : { ok: false, error: failureReason || 'Error al imprimir.' });
    });
  });
});

ipcMain.handle('bizu:openCashDrawer', async (evt, params) => {
  assertTrustedIpcSender(evt);
  const kickBuf = Buffer.from([0x1b, 0x70, 0x00, 0x19, 0xfa]);
  if (params?.host) {
    return sendTcpEscPos(params.host, params.port || 9100, kickBuf);
  }
  if (params?.deviceName) {
    return sendRawBytesToLocalPrinter(params.deviceName, kickBuf);
  }
  return { ok: false, error: 'Configura la IP LAN o el nombre de impresora USB ESC/POS para abrir el cajón RJ11.' };
});

ipcMain.handle('bizu:getAppVersion', (evt) => {
  assertTrustedIpcSender(evt);
  return app.getVersion();
});
ipcMain.handle('bizu:getLiveUrl', (evt) => {
  assertTrustedIpcSender(evt);
  return LIVE_APP_URL;
});
const ALLOWED_UPDATE_FETCH_HOSTS = new Set([
  'api.github.com',
  'github.com',
  'raw.githubusercontent.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
]);

function isAllowedUpdateFetchHost(hostname) {
  return ALLOWED_UPDATE_FETCH_HOSTS.has(String(hostname || '').toLowerCase());
}

function fetchHttpsJson(urlStr, redirectsLeft = 3) {
  return new Promise((resolve) => {
    try {
      const parsed = new URL(urlStr);
      if (parsed.protocol !== 'https:' || !isAllowedUpdateFetchHost(parsed.hostname)) {
        resolve({ ok: false, status: 0, data: null });
        return;
      }
      const req = https.get(
        parsed,
        {
          headers: {
            'User-Agent': `POSData-Desktop/${APP_VERSION}`,
            Accept: 'application/vnd.github+json, application/json',
            'Cache-Control': 'no-cache',
          },
          timeout: 10000,
        },
        (res) => {
          const status = res.statusCode || 0;
          if ((status === 301 || status === 302 || status === 307 || status === 308) && res.headers.location && redirectsLeft > 0) {
            res.resume();
            const nextParsed = new URL(res.headers.location, parsed);
            if (nextParsed.protocol !== 'https:' || !isAllowedUpdateFetchHost(nextParsed.hostname)) {
              resolve({ ok: false, status: 0, data: null });
              return;
            }
            resolve(fetchHttpsJson(nextParsed.toString(), redirectsLeft - 1));
            return;
          }
          const chunks = [];
          let bytes = 0;
          res.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes <= 512 * 1024) chunks.push(chunk);
          });
          res.on('end', () => {
            if (status < 200 || status >= 300) {
              resolve({ ok: false, status, data: null });
              return;
            }
            try {
              const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
              resolve({ ok: true, status, data });
            } catch {
              resolve({ ok: false, status, data: null });
            }
          });
        },
      );
      req.on('timeout', () => {
        req.destroy();
        resolve({ ok: false, status: 0, data: null });
      });
      req.on('error', () => {
        resolve({ ok: false, status: 0, data: null });
      });
    } catch {
      resolve({ ok: false, status: 0, data: null });
    }
  });
}

function isAllowedGithubUpdateUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (host === 'github.com') {
      return parsed.pathname.toLowerCase().startsWith(`/${GITHUB_REPO.toLowerCase()}/`);
    }
    if (host === 'objects.githubusercontent.com' || host === 'release-assets.githubusercontent.com') {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

let activeUpdateDownloadController = null;
const MAX_INSTALLER_DOWNLOAD_BYTES = 300 * 1024 * 1024; // 300 MB hard ceiling
const MIN_INSTALLER_DOWNLOAD_BYTES = 100 * 1024; // 100 KB minimum valid Windows setup

function isAllowedInstallerDownloadUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (host === 'github.com') {
      const lowerPath = parsed.pathname.toLowerCase();
      return (
        lowerPath.startsWith(`/${GITHUB_REPO.toLowerCase()}/releases/download/`) &&
        lowerPath.endsWith('.exe')
      );
    }
    if (host === 'objects.githubusercontent.com' || host === 'release-assets.githubusercontent.com') {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function sendUpdateDownloadProgress(payload) {
  try {
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
      mainWindow.webContents.send('bizu:updateDownloadProgress', payload);
    }
  } catch {
    // ignore if window already closing
  }
}

function resolveLatestWindowsSetupInfo() {
  return fetchHttpsJson(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`).then(
    async (relRes) => {
      if (!relRes.ok || !relRes.data || typeof relRes.data !== 'object') {
        return { ok: false, status: relRes.status || 0, rel: null, windowsSetupUrl: '' };
      }
      const rel = relRes.data;
      const assets = Array.isArray(rel.assets) ? rel.assets : [];
      const setupAsset =
        assets.find((a) => /POSData-Setup\.exe$/i.test(String(a?.name || ''))) ||
        assets.find((a) => /Setup.*\.exe$/i.test(String(a?.name || '')));
      const apkAsset = assets.find((a) => /POSData-Android\.apk$/i.test(String(a?.name || '')));
      const manifestAsset = assets.find((a) => /latest-version\.json$/i.test(String(a?.name || '')));

      let version = String(rel.tag_name || '').trim().replace(/^v/i, '') || APP_VERSION;
      let buildId = String(rel.tag_name || '').trim() || version;
      let releasedAt = typeof rel.published_at === 'string' ? rel.published_at : undefined;
      let windowsSetupUrl = setupAsset?.browser_download_url || '';

      if (manifestAsset?.browser_download_url) {
        const mRes = await fetchHttpsJson(String(manifestAsset.browser_download_url));
        if (mRes.ok && mRes.data && typeof mRes.data === 'object') {
          if (typeof mRes.data.version === 'string' && mRes.data.version.trim()) {
            version = mRes.data.version.trim();
          }
          if (typeof mRes.data.buildId === 'string' && mRes.data.buildId.trim()) {
            buildId = mRes.data.buildId.trim();
          }
          if (typeof mRes.data.releasedAt === 'string' && mRes.data.releasedAt.trim()) {
            releasedAt = mRes.data.releasedAt.trim();
          }
          if (
            !windowsSetupUrl &&
            typeof mRes.data.downloads?.windowsSetup === 'string' &&
            isAllowedInstallerDownloadUrl(mRes.data.downloads.windowsSetup)
          ) {
            windowsSetupUrl = mRes.data.downloads.windowsSetup.trim();
          }
        }
      }

      return {
        ok: true,
        status: relRes.status,
        version,
        buildId,
        releasedAt,
        releaseUrl: typeof rel.html_url === 'string' ? rel.html_url : GITHUB_RELEASES_URL,
        windowsSetupUrl,
        androidApkUrl: apkAsset?.browser_download_url || '',
      };
    },
  );
}

function downloadInstallerWithProgress(urlStr, destPath, onProgress, cancelToken, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    if (cancelToken.cancelled) {
      reject(Object.assign(new Error('Descarga cancelada por el usuario.'), { code: 'CANCELLED' }));
      return;
    }

    let parsed;
    try {
      parsed = new URL(urlStr);
    } catch {
      reject(new Error('URL de instalador inválida.'));
      return;
    }
    if (parsed.protocol !== 'https:' || !isAllowedUpdateFetchHost(parsed.hostname)) {
      reject(new Error('Dominio de descarga no autorizado.'));
      return;
    }

    const req = https.get(
      parsed,
      {
        headers: {
          'User-Agent': `POSData-Desktop/${APP_VERSION}`,
          Accept: 'application/octet-stream, */*',
          'Cache-Control': 'no-cache',
        },
        timeout: 30000,
      },
      (res) => {
        const status = res.statusCode || 0;
        if (
          (status === 301 || status === 302 || status === 303 || status === 307 || status === 308) &&
          res.headers.location &&
          redirectsLeft > 0
        ) {
          res.resume();
          let nextParsed;
          try {
            nextParsed = new URL(res.headers.location, parsed);
          } catch {
            reject(new Error('Redirección inválida al descargar la actualización.'));
            return;
          }
          if (nextParsed.protocol !== 'https:' || !isAllowedUpdateFetchHost(nextParsed.hostname)) {
            reject(new Error('Redirección hacia dominio no autorizado bloqueada.'));
            return;
          }
          downloadInstallerWithProgress(
            nextParsed.toString(),
            destPath,
            onProgress,
            cancelToken,
            redirectsLeft - 1,
          )
            .then(resolve)
            .catch(reject);
          return;
        }

        if (status < 200 || status >= 300) {
          res.resume();
          reject(new Error(`Error HTTP ${status} al descargar el instalador.`));
          return;
        }

        const totalBytes = Number.parseInt(String(res.headers['content-length'] || '0'), 10) || 0;
        if (totalBytes > MAX_INSTALLER_DOWNLOAD_BYTES) {
          res.destroy();
          reject(new Error('El archivo de actualización excede el límite permitido.'));
          return;
        }

        const outStream = fs.createWriteStream(destPath, { flags: 'w' });
        let receivedBytes = 0;
        let lastEmitAt = 0;
        let settled = false;

        const failAndCleanup = (err) => {
          if (settled) return;
          settled = true;
          try {
            res.destroy();
          } catch {
            // ignore
          }
          try {
            outStream.destroy();
          } catch {
            // ignore
          }
          try {
            if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
          } catch {
            // ignore
          }
          reject(err);
        };

        cancelToken.abort = () => {
          cancelToken.cancelled = true;
          req.destroy();
          failAndCleanup(
            Object.assign(new Error('Descarga cancelada por el usuario.'), { code: 'CANCELLED' }),
          );
        };

        res.on('data', (chunk) => {
          if (settled) return;
          if (cancelToken.cancelled) {
            failAndCleanup(
              Object.assign(new Error('Descarga cancelada por el usuario.'), { code: 'CANCELLED' }),
            );
            return;
          }
          receivedBytes += chunk.length;
          if (receivedBytes > MAX_INSTALLER_DOWNLOAD_BYTES) {
            failAndCleanup(new Error('El archivo descargado excede el tamaño máximo permitido.'));
            return;
          }
          const now = Date.now();
          if (now - lastEmitAt >= 120 || (totalBytes > 0 && receivedBytes >= totalBytes)) {
            lastEmitAt = now;
            const percent =
              totalBytes > 0
                ? Math.min(99, Math.max(1, Math.round((receivedBytes / totalBytes) * 100)))
                : 0;
            onProgress({ receivedBytes, totalBytes, percent });
          }
        });

        res.on('error', (err) => failAndCleanup(err));
        outStream.on('error', (err) => failAndCleanup(err));

        outStream.on('finish', () => {
          if (settled) return;
          settled = true;
          resolve({ receivedBytes, totalBytes });
        });

        res.pipe(outStream);
      },
    );

    cancelToken.abort = () => {
      cancelToken.cancelled = true;
      req.destroy();
      reject(Object.assign(new Error('Descarga cancelada por el usuario.'), { code: 'CANCELLED' }));
    };

    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Tiempo de espera agotado al descargar la actualización.'));
    });

    req.on('error', (err) => {
      if (!cancelToken.cancelled) {
        reject(err);
      }
    });
  });
}

function verifyWindowsPeExecutable(filePath) {
  const stat = fs.statSync(filePath);
  if (!stat.isFile() || stat.size < MIN_INSTALLER_DOWNLOAD_BYTES) {
    throw new Error('El instalador descargado está incompleto o dañado.');
  }
  const fd = fs.openSync(filePath, 'r');
  try {
    const header = Buffer.alloc(2);
    fs.readSync(fd, header, 0, 2, 0);
    if (header[0] !== 0x4d || header[1] !== 0x5a) {
      throw new Error('El archivo descargado no es un instalador ejecutable válido de Windows (.exe).');
    }
  } finally {
    fs.closeSync(fd);
  }
  return stat.size;
}

ipcMain.handle('bizu:checkGithubUpdate', async (evt) => {
  assertTrustedIpcSender(evt);
  // 1. Check latest published GitHub Release (carries POSData-Setup.exe & latest-version.json)
  const relInfo = await resolveLatestWindowsSetupInfo();
  if (relInfo.ok) {
    return {
      ok: true,
      source: 'github-release',
      repo: GITHUB_REPO,
      version: relInfo.version,
      buildId: relInfo.buildId,
      releasedAt: relInfo.releasedAt,
      releaseUrl: relInfo.releaseUrl,
      windowsSetupUrl: relInfo.windowsSetupUrl,
      androidApkUrl: relInfo.androidApkUrl,
    };
  }

  // 2. Fallback to raw public/version.json on main / master branch
  for (const branch of ['main', 'master']) {
    const rawRes = await fetchHttpsJson(
      `https://raw.githubusercontent.com/${GITHUB_REPO}/${branch}/public/version.json`,
    );
    if (rawRes.ok && rawRes.data && typeof rawRes.data === 'object') {
      return {
        ok: true,
        source: 'github-manifest',
        repo: GITHUB_REPO,
        version: String(rawRes.data.version || APP_VERSION).trim(),
        buildId: String(rawRes.data.buildId || '').trim(),
        releasedAt: typeof rawRes.data.releasedAt === 'string' ? rawRes.data.releasedAt : undefined,
        releaseUrl: GITHUB_RELEASES_URL,
        windowsSetupUrl: '',
        androidApkUrl: '',
      };
    }
  }

  return {
    ok: false,
    source: 'none',
    repo: GITHUB_REPO,
    status: relInfo.status || 0,
    repoPrivateOrUnreachable: relInfo.status === 404 || relInfo.status === 403,
  };
});

ipcMain.handle('bizu:cancelUpdateDownload', async (evt) => {
  assertTrustedIpcSender(evt);
  if (activeUpdateDownloadController && typeof activeUpdateDownloadController.abort === 'function') {
    activeUpdateDownloadController.abort();
    activeUpdateDownloadController = null;
    sendUpdateDownloadProgress({
      phase: 'cancelled',
      percent: 0,
      receivedBytes: 0,
      totalBytes: 0,
      message: 'Descarga cancelada.',
    });
    return true;
  }
  return false;
});

ipcMain.handle('bizu:downloadAndInstallUpdate', async (evt, params) => {
  assertTrustedIpcSender(evt);

  if (activeUpdateDownloadController) {
    return {
      ok: false,
      installed: false,
      code: 'ALREADY_DOWNLOADING',
      message: 'Ya hay una descarga de actualización en curso.',
      releaseUrl: GITHUB_RELEASES_URL,
    };
  }

  let setupUrl = typeof params?.downloadUrl === 'string' ? params.downloadUrl.trim() : '';
  let remoteVersion = typeof params?.remoteVersion === 'string' ? params.remoteVersion.trim() : '';
  let releaseUrl =
    typeof params?.releaseUrl === 'string' && isAllowedGithubUpdateUrl(params.releaseUrl)
      ? params.releaseUrl.trim()
      : GITHUB_RELEASES_URL;

  sendUpdateDownloadProgress({
    phase: 'checking',
    percent: 0,
    receivedBytes: 0,
    totalBytes: 0,
    message: 'Buscando instalador de Windows en GitHub Releases...',
  });

  // If the caller only had the release page URL (or no .exe URL yet), re-query the latest GitHub Release
  if (!isAllowedInstallerDownloadUrl(setupUrl)) {
    const latest = await resolveLatestWindowsSetupInfo();
    if (latest.ok) {
      if (latest.windowsSetupUrl && isAllowedInstallerDownloadUrl(latest.windowsSetupUrl)) {
        setupUrl = latest.windowsSetupUrl;
      }
      if (latest.version) remoteVersion = latest.version;
      if (latest.releaseUrl && isAllowedGithubUpdateUrl(latest.releaseUrl)) {
        releaseUrl = latest.releaseUrl;
      }
    }
  }

  if (!isAllowedInstallerDownloadUrl(setupUrl)) {
    const msg =
      'El instalador POSData-Setup.exe todavía no está publicado en GitHub Releases (puede seguir compilándose). Intenta en unos minutos.';
    sendUpdateDownloadProgress({
      phase: 'error',
      percent: 0,
      receivedBytes: 0,
      totalBytes: 0,
      message: msg,
    });
    return {
      ok: false,
      installed: false,
      code: 'NO_EXE_ASSET',
      message: msg,
      releaseUrl,
    };
  }

  const updatesDir = path.resolve(app.getPath('temp'), 'POSData-Updates');
  fs.mkdirSync(updatesDir, { recursive: true });
  const safeVersionSlug = (remoteVersion || 'nueva').replace(/[^0-9a-zA-Z.-]/g, '').slice(0, 24) || 'nueva';
  const destPath = path.resolve(updatesDir, `POSData-Setup-v${safeVersionSlug}-${Date.now()}.exe`);
  if (!destPath.startsWith(updatesDir + path.sep)) {
    throw new Error('Ruta de descarga de actualización inválida.');
  }

  const cancelToken = { cancelled: false, abort: null };
  activeUpdateDownloadController = cancelToken;

  try {
    sendUpdateDownloadProgress({
      phase: 'downloading',
      percent: 1,
      receivedBytes: 0,
      totalBytes: 0,
      message: `Descargando POS & Data v${safeVersionSlug}...`,
    });

    const stats = await downloadInstallerWithProgress(
      setupUrl,
      destPath,
      ({ receivedBytes, totalBytes, percent }) => {
        sendUpdateDownloadProgress({
          phase: 'downloading',
          percent,
          receivedBytes,
          totalBytes,
          message:
            totalBytes > 0
              ? `Descargando actualización... ${percent}%`
              : `Descargando actualización... ${(receivedBytes / (1024 * 1024)).toFixed(1)} MB`,
        });
      },
      cancelToken,
    );

    sendUpdateDownloadProgress({
      phase: 'verifying',
      percent: 100,
      receivedBytes: stats.receivedBytes,
      totalBytes: stats.totalBytes || stats.receivedBytes,
      message: 'Verificando instalador descargado...',
    });

    verifyWindowsPeExecutable(destPath);

    sendUpdateDownloadProgress({
      phase: 'installing',
      percent: 100,
      receivedBytes: stats.receivedBytes,
      totalBytes: stats.totalBytes || stats.receivedBytes,
      message: 'Iniciando instalador y cerrando POS & Data...',
    });

    if (process.platform === 'win32') {
      const child = spawn(destPath, [], {
        detached: true,
        stdio: 'ignore',
        windowsHide: false,
      });
      child.unref();
      setTimeout(() => {
        app.quit();
      }, 450);
    } else {
      await shell.openPath(destPath);
    }

    return {
      ok: true,
      installed: true,
      code: 'LAUNCHED',
      message: 'Instalador iniciado correctamente.',
      releaseUrl,
    };
  } catch (err) {
    try {
      if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
    } catch {
      // ignore cleanup errors
    }
    const isCancelled = err && err.code === 'CANCELLED';
    const message = isCancelled
      ? 'Descarga cancelada.'
      : err instanceof Error
        ? err.message
        : 'No se pudo descargar el instalador de actualización.';
    sendUpdateDownloadProgress({
      phase: isCancelled ? 'cancelled' : 'error',
      percent: 0,
      receivedBytes: 0,
      totalBytes: 0,
      message,
    });
    return {
      ok: false,
      installed: false,
      code: isCancelled ? 'CANCELLED' : 'DOWNLOAD_FAILED',
      message,
      releaseUrl,
    };
  } finally {
    activeUpdateDownloadController = null;
  }
});

ipcMain.handle('bizu:openUpdateDownload', async (evt, targetUrl) => {
  assertTrustedIpcSender(evt);
  const candidate = targetUrl || GITHUB_RELEASES_URL;
  if (!isAllowedGithubUpdateUrl(candidate)) {
    throw new Error('URL de descarga de actualización fuera del repositorio oficial.');
  }
  await shell.openExternal(candidate);
  return true;
});

ipcMain.handle('bizu:reloadClean', async (evt) => {
  assertTrustedIpcSender(evt);
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  const targetUrl = localAppUrl || (await startBundledWebServer()) || LIVE_APP_URL;
  try {
    await mainWindow.webContents.session.clearCache();
    usingOfflineFallback = targetUrl !== LIVE_APP_URL;
    await mainWindow.loadURL(targetUrl);
    return true;
  } catch {
    mainWindow.webContents.reloadIgnoringCache();
    return true;
  }
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(buildSpanishAppMenu());
    void createWindow();
  });
  app.on('window-all-closed', () => {
    if (staticServer) {
      staticServer.close();
      staticServer = null;
    }
    if (process.platform !== 'darwin') app.quit();
  });
}
