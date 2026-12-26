const { app, BrowserWindow, ipcMain, shell } = require('electron');
const http = require('http');
const os = require('os');
const path = require('path');
const fs = require('fs');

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

const BIZU_DIR = path.join(app.getPath('documents'), 'BizuApp');
const TXT_DB_PATH = path.join(BIZU_DIR, 'BizuApp-BaseDeDatos.txt');
const WEB_DIST_DIR = path.resolve(__dirname, 'web-dist');
const WEB_DIST_PREFIX = WEB_DIST_DIR + path.sep;
// Opcion A: carga directa desde la URL publicada para recibir actualizaciones automaticas sin reinstalar el .exe
const LIVE_APP_URL =
  process.env.BIZU_APP_URL ||
  'https://ais-pre-jeajkcjggjmxvzlpn4dx5q-657257266225.us-east1.run.app';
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
let offlineFallbackUrl = null;
let usingOfflineFallback = false;

function ensureTxtDatabaseFile() {
  if (!fs.existsSync(BIZU_DIR)) {
    fs.mkdirSync(BIZU_DIR, { recursive: true });
  }
  if (!fs.existsSync(TXT_DB_PATH)) {
    fs.writeFileSync(
      TXT_DB_PATH,
      [
        '========================================================================',
        '  BIZUAPP v1.0 · BASE DE DATOS EDITABLE (.TXT)',
        '========================================================================',
        '# Archivo creado automaticamente al instalar BizuApp en Windows.',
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

function startBundledWebServer() {
  return new Promise((resolve) => {
    if (offlineFallbackUrl) {
      resolve(offlineFallbackUrl);
      return;
    }
    const indexPath = path.join(WEB_DIST_DIR, 'index.html');
    if (!fs.existsSync(indexPath)) {
      resolve(null);
      return;
    }

    const server = http.createServer((req, res) => {
      const reqUrl = (req.url || '/').split('?')[0];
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
      res.writeHead(200, { 'Content-Type': contentType });
      fs.createReadStream(filePath).pipe(res);
    });

    server.once('error', () => {
      // Fallback to any available loopback port if PREFERRED_PORT is busy
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        staticServer = server;
        offlineFallbackUrl = `http://127.0.0.1:${addr.port}`;
        resolve(offlineFallbackUrl);
      });
    });

    server.listen(PREFERRED_PORT, '127.0.0.1', () => {
      staticServer = server;
      offlineFallbackUrl = `http://127.0.0.1:${PREFERRED_PORT}`;
      resolve(offlineFallbackUrl);
    });
  });
}

async function createWindow() {
  ensureTxtDatabaseFile();
  usingOfflineFallback = false;

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: 'POSData v1.2.0 · POS y Control Operativo',
    autoHideMenuBar: true,
    backgroundColor: '#120408',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
  });

  // Si la PC arranca sin internet, cambia automaticamente a la copia local empaquetada
  mainWindow.webContents.on('did-fail-load', async (_event, errorCode, _desc, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3 || usingOfflineFallback) return;
    if (validatedURL && validatedURL.startsWith('http://127.0.0.1')) return;
    const localUrl = await startBundledWebServer();
    if (localUrl && mainWindow && !mainWindow.isDestroyed()) {
      usingOfflineFallback = true;
      mainWindow.loadURL(localUrl);
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      const host = parsed.hostname.toLowerCase();
      const isAuthOrInternal =
        host === '127.0.0.1' ||
        host === 'localhost' ||
        host === 'accounts.google.com' ||
        host.endsWith('.firebaseapp.com') ||
        host.endsWith('.google.com') ||
        host.endsWith('.googleapis.com') ||
        host.endsWith('.gstatic.com') ||
        host.endsWith('.run.app');
      if (isAuthOrInternal) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            autoHideMenuBar: true,
            width: 520,
            height: 680,
            backgroundColor: '#120408',
            webPreferences: {
              contextIsolation: true,
              nodeIntegration: false,
              spellcheck: false,
            },
          },
        };
      }
    } catch {
      // ignore invalid URL and open externally
    }
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.loadURL(LIVE_APP_URL);
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.handle('bizu:getTxtDbPath', () => TXT_DB_PATH);
ipcMain.handle('bizu:readTxtDb', () => {
  ensureTxtDatabaseFile();
  return fs.readFileSync(TXT_DB_PATH, 'utf8');
});
ipcMain.handle('bizu:writeTxtDb', (_evt, content) => {
  ensureTxtDatabaseFile();
  fs.writeFileSync(TXT_DB_PATH, String(content || ''), 'utf8');
  return true;
});
ipcMain.handle('bizu:openTxtInNotepad', async () => {
  ensureTxtDatabaseFile();
  await shell.openPath(TXT_DB_PATH);
});
const net = require('net');

function isValidLocalPrinterHost(host) {
  if (typeof host !== 'string') return false;
  const clean = host.trim();
  // Allow only private LAN IPv4 addresses (10.x.x.x, 172.16-31.x.x, 192.168.x.x)
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(clean);
  if (!ipv4Match) return false;
  const [a, b, c, d] = ipv4Match.slice(1).map(Number);
  if ([a, b, c, d].some((n) => n < 0 || n > 255)) return false;
  if (a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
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
    const safePort = Number.isFinite(Number(port)) && Number(port) >= 1 && Number(port) <= 65535
      ? Math.round(Number(port))
      : 9100;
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

ipcMain.handle('bizu:listPrinters', async () => {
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

ipcMain.handle('bizu:silentPrint', async (_evt, deviceName) => {
  if (!mainWindow) return false;
  return new Promise((resolve) => {
    const printOpts = {
      silent: true,
      printBackground: true,
      margins: { marginType: 'none' },
      ...(deviceName ? { deviceName: String(deviceName) } : {}),
    };
    mainWindow.webContents.print(printOpts, (success) => {
      resolve(Boolean(success));
    });
  });
});

ipcMain.handle('bizu:printEscPosTcp', async (_evt, params) => {
  const host = params?.host || '';
  const port = params?.port || 9100;
  const b64 = typeof params?.bytesBase64 === 'string' ? params.bytesBase64 : '';
  if (!b64) return { ok: false, error: 'Sin bytes ESC/POS para enviar.' };
  const buf = Buffer.from(b64, 'base64');
  return sendTcpEscPos(host, port, buf);
});

ipcMain.handle('bizu:printEscPosRaw', async (_evt, params) => {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return { ok: false, error: 'Ventana principal no disponible.' };
  }
  const deviceName = typeof params?.deviceName === 'string' ? params.deviceName.trim() : '';
  return new Promise((resolve) => {
    const printOpts = {
      silent: true,
      printBackground: true,
      margins: { marginType: 'none' },
      ...(deviceName ? { deviceName } : {}),
    };
    mainWindow.webContents.print(printOpts, (success, failureReason) => {
      resolve(success ? { ok: true } : { ok: false, error: failureReason || 'Error al imprimir.' });
    });
  });
});

ipcMain.handle('bizu:openCashDrawer', async (_evt, params) => {
  const kickBuf = Buffer.from([0x1b, 0x70, 0x00, 0x19, 0xfa]);
  if (params?.host) {
    return sendTcpEscPos(params.host, params.port || 9100, kickBuf);
  }
  return { ok: false, error: 'Configura la IP LAN o impresora serial ESC/POS para abrir el cajón RJ11.' };
});

ipcMain.handle('bizu:getAppVersion', () => app.getVersion());
ipcMain.handle('bizu:getLiveUrl', () => LIVE_APP_URL);
ipcMain.handle('bizu:reloadClean', async () => {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  try {
    await mainWindow.webContents.session.clearCache();
    usingOfflineFallback = false;
    await mainWindow.loadURL(LIVE_APP_URL);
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

  app.whenReady().then(createWindow);
  app.on('window-all-closed', () => {
    if (staticServer) {
      staticServer.close();
      staticServer = null;
    }
    if (process.platform !== 'darwin') app.quit();
  });
}
