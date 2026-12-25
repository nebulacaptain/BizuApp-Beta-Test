import { CURRENT_APP_VERSION } from './appUpdater';
import { createZipBlob, triggerBlobDownload } from './zipBuilder';

export interface InstallerKitOptions {
  appUrl: string;
  branchId?: string | null;
  branchName?: string | null;
  businessName?: string | null;
  accountEmail?: string | null;
  initialTxtContent?: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function resolvePublicAppUrl(origin: string): string {
  const cleaned = origin.replace(/\/+$/, '');
  if (cleaned.startsWith('https://ais-dev-')) {
    return cleaned.replace('https://ais-dev-', 'https://ais-pre-');
  }
  return cleaned;
}

export function buildAndDownloadInstallerZip(options: InstallerKitOptions): string {
  const baseUrl = resolvePublicAppUrl(options.appUrl);
  const linkedUrl = options.branchId
    ? `${baseUrl}/?branch=${encodeURIComponent(options.branchId)}`
    : baseUrl;

  const businessTitle = options.businessName?.trim() || 'BizuApp';
  const branchLabel = options.branchName || businessTitle;
  const accountLabel = options.accountEmail || 'Tu cuenta de BizuApp';

  const defaultTxt =
    options.initialTxtContent ||
    [
      '========================================================================',
      '  BIZUAPP · CAFE BIZU — BASE DE DATOS EDITABLE (.TXT)',
      '========================================================================',
      `# Cuenta vinculada : ${accountLabel}`,
      `# URL sincronizada : ${linkedUrl}`,
      '#',
      '# Puedes abrir este archivo con Bloc de notas, editar nombres, sucursales',
      '# o fondos iniciales y presionar "Aplicar cambios del .txt" dentro de BizuApp.',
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
    ].join('\r\n');

  // 1. Instant 1-click Windows Desktop Installer (.bat) — no compilation required
  const windowsInstallerBat = [
    '@echo off',
    'chcp 65001 >nul',
    'title Instalador BizuApp - Cafe Bizu (Windows)',
    'echo ================================================================',
    'echo   INSTALADOR LOCAL DE BIZUAPP - CAFE BIZU (WINDOWS)',
    'echo ================================================================',
    'echo.',
    'set "BIZU_DIR=%USERPROFILE%\\Documents\\BizuApp"',
    'set "TXT_DB=%BIZU_DIR%\\BizuApp-BaseDeDatos.txt"',
    `set "APP_URL=${linkedUrl}"`,
    '',
    'if not exist "%BIZU_DIR%" (',
    '  mkdir "%BIZU_DIR%"',
    '  echo [OK] Carpeta creada: %BIZU_DIR%',
    ') else (',
    '  echo [OK] Carpeta existente: %BIZU_DIR%',
    ')',
    '',
    'if not exist "%TXT_DB%" (',
    '  if exist "%~dp0..\\BizuApp-BaseDeDatos.txt" (',
    '    copy /Y "%~dp0..\\BizuApp-BaseDeDatos.txt" "%TXT_DB%" >nul',
    '  ) else (',
    '    echo ========================================================================> "%TXT_DB%"',
    '    echo   BIZUAPP · CAFE BIZU — BASE DE DATOS EDITABLE (.TXT)>> "%TXT_DB%"',
    '    echo ========================================================================>> "%TXT_DB%"',
    '    echo [SUCURSALES]>> "%TXT_DB%"',
    '    echo [EMPLEADOS]>> "%TXT_DB%"',
    '    echo [JORNADAS]>> "%TXT_DB%"',
    '  )',
    '  echo [OK] Archivo editable de base de datos creado en:',
    '  echo      %TXT_DB%',
    ') else (',
    '  echo [OK] Base de datos .txt existente conservada en:',
    '  echo      %TXT_DB%',
    ')',
    '',
    'set "BROWSER="',
    'if exist "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" set "BROWSER=%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe"',
    'if exist "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" set "BROWSER=%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe"',
    'if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" set "BROWSER=%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe"',
    'if exist "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" set "BROWSER=%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe"',
    '',
    'if defined BROWSER (',
    '  powershell -NoProfile -Command "$ws = New-Object -ComObject WScript.Shell; $sc = $ws.CreateShortcut([Environment]::GetFolderPath(\'Desktop\') + \'\\BizuApp - Cafe Bizu.lnk\'); $sc.TargetPath = \'%BROWSER%\'; $sc.Arguments = \'--app=%APP_URL%\'; $sc.WorkingDirectory = \'%BIZU_DIR%\'; $sc.Description = \'BizuApp - Corte de Caja Diario Cafe Bizu\'; $sc.Save()"',
    '  echo [OK] Acceso directo creado en el Escritorio: BizuApp - Cafe Bizu',
    '  echo.',
    '  echo Abriendo BizuApp en modo programa de escritorio...',
    '  start "" "%BROWSER%" --app="%APP_URL%"',
    ') else (',
    '  echo [AVISO] No se encontro Edge ni Chrome en la ruta estandar. Abriendo en navegador predeterminado...',
    '  start "" "%APP_URL%"',
    ')',
    '',
    'echo.',
    'echo Listo! Para vincular el archivo .txt en vivo dentro de BizuApp:',
    'echo entra a Configuracion -^> PC, Android y .txt y selecciona:',
    'echo %TXT_DB%',
    'echo.',
    'pause',
  ].join('\r\n');

  const openTxtBat = [
    '@echo off',
    'set "TXT_DB=%USERPROFILE%\\Documents\\BizuApp\\BizuApp-BaseDeDatos.txt"',
    'if not exist "%TXT_DB%" (',
    '  echo Primero ejecuta Instalar-BizuApp-Windows.bat para crear el archivo.',
    '  pause',
    '  exit /b 1',
    ')',
    'start notepad.exe "%TXT_DB%"',
  ].join('\r\n');

  // 2. Ready-to-compile Electron project for native Windows .exe (Setup + Portable)
  const electronPackageJson = JSON.stringify(
    {
      name: 'bizuapp-desktop-windows',
      version: CURRENT_APP_VERSION,
      description: 'BizuApp - Corte de Caja Diario Cafe Bizu (Windows .exe con archivo .txt local)',
      main: 'main.cjs',
      scripts: {
        start: 'electron .',
        'dist:win': 'electron-builder --win nsis portable',
      },
      dependencies: {},
      devDependencies: {
        electron: '^33.2.0',
        'electron-builder': '^25.1.8',
      },
      build: {
        appId: 'com.cafebizu.bizuapp',
        productName: 'BizuApp - Cafe Bizu',
        directories: {
          output: 'dist-win',
        },
        win: {
          target: ['nsis', 'portable'],
        },
        nsis: {
          oneClick: false,
          allowToChangeInstallationDirectory: true,
          createDesktopShortcut: true,
          createStartMenuShortcut: true,
          shortcutName: 'BizuApp - Cafe Bizu',
          artifactName: 'BizuApp-Setup.exe',
        },
        portable: {
          artifactName: 'BizuApp-Portable.exe',
        },
      },
    },
    null,
    2,
  );

  const electronMainCjs = `const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');

const BIZU_APP_URL = ${JSON.stringify(linkedUrl)};
const os = require('os');
const BIZU_DIR = path.join(app.getPath('documents'), 'BizuApp');
const TXT_DB_PATH = path.join(BIZU_DIR, 'BizuApp-BaseDeDatos.txt');

// Optimizacion para PCs de 4 GB RAM
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=256');
app.commandLine.appendSwitch('disk-cache-size', '33554432');
app.commandLine.appendSwitch('renderer-process-limit', '2');
app.commandLine.appendSwitch(
  'disable-features',
  'CalculateNativeWinOcclusion,HardwareMediaKeyHandling,MediaRouter',
);
if (os.totalmem() <= 4.8 * 1024 * 1024 * 1024) {
  app.commandLine.appendSwitch('enable-low-end-device-mode');
}

let mainWindow = null;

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
        '# Sincronizado en vivo con tu cuenta y tu app de Android (.apk).',
        '',
        '[SUCURSALES]',
        '[EMPLEADOS]',
        '[JORNADAS]',
        '',
      ].join('\\r\\n'),
      'utf8',
    );
  }
}

function createWindow() {
  ensureTxtDatabaseFile();
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: ${JSON.stringify(`${businessTitle} · BizuApp v1.0`)},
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
      // ignore invalid URL
    }
    shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.loadURL(BIZU_APP_URL);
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
  const ipv4Match = /^(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})$/.exec(clean);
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
        error: 'IP de impresora inválida (solo red local LAN 192.168.x.x / 10.x.x.x / 172.16-31.x.x).',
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
      try { socket.destroy(); } catch {}
      resolve(res);
    };
    socket.setTimeout(4000);
    socket.on('timeout', () => finish({ ok: false, error: 'Tiempo agotado al conectar con impresora LAN.' }));
    socket.on('error', (err) => finish({ ok: false, error: err?.message || 'Error de conexión LAN.' }));
    socket.connect(safePort, host.trim(), () => {
      socket.write(buffer, () => socket.end(() => finish({ ok: true })));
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
  return { ok: false, error: 'Configura la IP LAN o impresora ESC/POS para abrir el cajón RJ11.' };
});

ipcMain.handle('bizu:getAppVersion', () => app.getVersion());
ipcMain.handle('bizu:getLiveUrl', () => BIZU_APP_URL);
ipcMain.handle('bizu:reloadClean', async () => {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  try {
    await mainWindow.webContents.session.clearCache();
    await mainWindow.loadURL(BIZU_APP_URL);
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
    if (process.platform !== 'darwin') app.quit();
  });
}
`;

  const electronPreloadCjs = `const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('bizuDesktop', {
  isDesktop: true,
  getTxtDbPath: () => ipcRenderer.invoke('bizu:getTxtDbPath'),
  readTxtDb: () => ipcRenderer.invoke('bizu:readTxtDb'),
  writeTxtDb: (content) => ipcRenderer.invoke('bizu:writeTxtDb', content),
  openTxtInNotepad: () => ipcRenderer.invoke('bizu:openTxtInNotepad'),
  listPrinters: () => ipcRenderer.invoke('bizu:listPrinters'),
  silentPrint: (deviceName) => ipcRenderer.invoke('bizu:silentPrint', deviceName),
  printEscPosTcp: (params) => ipcRenderer.invoke('bizu:printEscPosTcp', params),
  printEscPosRaw: (params) => ipcRenderer.invoke('bizu:printEscPosRaw', params),
  openCashDrawer: (params) => ipcRenderer.invoke('bizu:openCashDrawer', params),
  getAppVersion: () => ipcRenderer.invoke('bizu:getAppVersion'),
  getLiveUrl: () => ipcRenderer.invoke('bizu:getLiveUrl'),
  reloadClean: () => ipcRenderer.invoke('bizu:reloadClean'),
});
`;

  const compileExeBat = [
    '@echo off',
    'chcp 65001 >nul',
    'title Compilar BizuApp-Setup.exe y BizuApp-Portable.exe',
    'echo ================================================================',
    'echo   GENERADOR 1-CLIC DE BIZUAPP (.EXE) PARA WINDOWS',
    'echo ================================================================',
    'echo.',
    'where node >nul 2>nul',
    'if errorlevel 1 (',
    '  echo [ERROR] Necesitas Node.js instalado. Descargalo gratis en https://nodejs.org',
    '  pause',
    '  exit /b 1',
    ')',
    'set "CSC_IDENTITY_AUTO_DISCOVERY=false"',
    'echo [1/2] Instalando Electron y Electron Builder...',
    'call npm install',
    'if errorlevel 1 (',
    '  echo [ERROR] Fallo npm install.',
    '  pause',
    '  exit /b 1',
    ')',
    'echo [2/2] Compilando BizuApp-Setup.exe y BizuApp-Portable.exe...',
    'call npm run dist:win',
    'if errorlevel 1 (',
    '  echo [ERROR] Fallo la compilacion del .exe.',
    '  pause',
    '  exit /b 1',
    ')',
    'echo.',
    'echo LISTO! Tus ejecutables estan en: %~dp0dist-win\\',
    'if exist "dist-win" explorer.exe "%~dp0dist-win"',
    'pause',
  ].join('\r\n');

  // 3. Android Instant Install + Ready-to-compile Capacitor APK source project
  const androidInstallHtml = `<!doctype html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Instalar BizuApp en Android · Cafe Bizu</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #090612; color: #f5f2ff; margin: 0; padding: 32px 20px; display: flex; justify-content: center; }
    .card { max-width: 560px; width: 100%; background: #130e24; border: 1px solid #2b1f4d; border-radius: 16px; padding: 28px; }
    h1 { margin: 0 0 8px; font-size: 22px; }
    p, li { color: #c5bae0; font-size: 14px; line-height: 1.6; }
    a.btn { display: inline-block; margin-top: 16px; background: #00e599; color: #071a12; font-weight: 700; text-decoration: none; padding: 12px 20px; border-radius: 10px; }
    code { background: #1b1333; padding: 2px 6px; border-radius: 4px; color: #00e599; word-break: break-all; }
  </style>
</head>
<body>
  <div class="card">
    <h1>BizuApp en Android (${escapeHtml(branchLabel)})</h1>
    <p>Este enlace abre BizuApp conectado en tiempo real a la misma base de datos que tu PC Windows.</p>
    <ol>
      <li>Abre este enlace en <strong>Google Chrome</strong> en tu celular Android:</li>
      <li>Toca el menu de Chrome (tres puntos arriba a la derecha) y elige <strong>Instalar aplicacion</strong>.</li>
      <li>Inicia sesion con tu cuenta (<code>${escapeHtml(accountLabel)}</code>) y desbloquea tu sucursal.</li>
    </ol>
    <a class="btn" href="${escapeHtml(linkedUrl)}">Abrir BizuApp en Android</a>
    <p style="margin-top: 18px; font-size: 12px;">URL vinculada: <code>${escapeHtml(linkedUrl)}</code></p>
  </div>
</body>
</html>`;

  const capacitorPackageJson = JSON.stringify(
    {
      name: 'bizuapp-android-apk',
      version: CURRENT_APP_VERSION,
      description: 'Proyecto Capacitor para compilar BizuApp-Android.apk vinculado con Windows',
      scripts: {
        'init:android': 'npx cap add android',
        'sync:android': 'npx cap sync android',
        'open:android': 'npx cap open android',
      },
      dependencies: {
        '@capacitor/android': '^6.1.2',
        '@capacitor/core': '^6.1.2',
      },
      devDependencies: {
        '@capacitor/cli': '^6.1.2',
      },
    },
    null,
    2,
  );

  const capacitorConfigJson = JSON.stringify(
    {
      appId: 'com.cafebizu.bizuapp',
      appName: businessTitle,
      webDir: 'www',
      server: {
        url: linkedUrl,
        cleartext: false,
        allowNavigation: [
          '*.firebaseapp.com',
          'accounts.google.com',
          '*.google.com',
          '*.googleapis.com',
          '*.gstatic.com',
          '*.run.app',
        ],
      },
      android: {
        backgroundColor: '#120408',
      },
    },
    null,
    2,
  );

  const compileApkBat = [
    '@echo off',
    'chcp 65001 >nul',
    'title Compilar BizuApp-Android.apk',
    'echo ================================================================',
    'echo   GENERADOR 1-CLIC DE BIZUAPP-ANDROID.APK',
    'echo ================================================================',
    'echo.',
    'where node >nul 2>nul',
    'if errorlevel 1 (',
    '  echo [ERROR] Necesitas Node.js (https://nodejs.org).',
    '  pause',
    '  exit /b 1',
    ')',
    'echo [1/3] Instalando Capacitor Android...',
    'call npm install',
    'if not exist "android" (',
    '  echo [2/3] Creando proyecto nativo Android...',
    '  call npx cap add android',
    ')',
    'call npx cap sync android',
    'echo [3/3] Compilando APK con Gradle (requiere Java 17 y Android SDK)...',
    'pushd android',
    'call gradlew.bat assembleDebug',
    'set "ERR=%ERRORLEVEL%"',
    'popd',
    'if "%ERR%"=="0" (',
    '  copy /Y "android\\app\\build\\outputs\\apk\\debug\\app-debug.apk" "BizuApp-Android.apk" >nul',
    '  echo.',
    '  echo LISTO! Tu APK esta en: %~dp0BizuApp-Android.apk',
    '  explorer.exe "%~dp0"',
    ') else (',
    '  echo.',
    '  echo [AVISO] Para compilar en local necesitas Android Studio + Java 17.',
    '  echo RECOMENDADO SIN INSTALAR NADA: sincroniza tu proyecto con GitHub desde',
    '  echo AI Studio y ejecuta el flujo automatico "Compilar BizuApp (.exe + .apk)"',
    '  echo en la pestana Actions para descargar ambos instaladores compilados.',
    ')',
    'pause',
  ].join('\r\n');

  const capacitorReadme = [
    '========================================================================',
    '  COMPILAR APK NATIVO DE ANDROID (BizuApp-Android.apk)',
    '========================================================================',
    '',
    `URL de sincronizacion en vivo: ${linkedUrl}`,
    '',
    'FORMAS DE OBTENER TU .APK:',
    '  A) En la nube sin instalar Android Studio (RECOMENDADO):',
    '     Sincroniza este proyecto con GitHub desde AI Studio -> abre tu repo ->',
    '     pestana "Actions" -> ejecuta "Compilar BizuApp (.exe Windows + .apk Android)".',
    '     En ~3 minutos podras descargar BizuApp-Setup.exe, BizuApp-Portable.exe',
    '     y BizuApp-Android.apk listos para instalar y probar.',
    '',
    '  B) En tu propia PC Windows:',
    '     1. Instala Node.js 20+ (https://nodejs.org) y Android Studio.',
    '     2. Haz doble clic en Compilar-BizuApp-APK.bat',
    '     3. Copia el archivo BizuApp-Android.apk generado a tu celular e instalalo.',
    '',
    'Tanto Windows (.exe) como Android (.apk) se conectan en vivo a la misma base',
    'de datos Firebase Firestore con tu misma cuenta y clave de sucursal.',
  ].join('\r\n');

  // 4. iOS (iPhone / iPad) Instant Safari Web App Installer & Guide (100% Free, no App Store needed)
  const iosInstallHtml = `<!doctype html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Instalar BizuApp v1.0 en iPhone y iPad (iOS)</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, system-ui, sans-serif; background: #0d0710; color: #f6f2f8; margin: 0; padding: 28px 18px; display: flex; justify-content: center; }
    .card { max-width: 560px; width: 100%; background: #190f1f; border: 1px solid #3c2247; border-radius: 18px; padding: 26px; box-sizing: border-box; }
    .badge { display: inline-block; font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #ff85b3; background: rgba(255,133,179,0.12); border: 1px solid rgba(255,133,179,0.3); padding: 4px 10px; border-radius: 999px; margin-bottom: 12px; }
    h1 { margin: 0 0 8px; font-size: 22px; line-height: 1.2; }
    p, li { color: #d1c6da; font-size: 14px; line-height: 1.6; }
    ol { padding-left: 20px; margin: 16px 0; }
    li { margin-bottom: 10px; }
    a.btn { display: block; text-align: center; margin-top: 18px; background: #e11d74; color: #ffffff; font-weight: 700; text-decoration: none; padding: 14px 20px; border-radius: 12px; font-size: 15px; }
    .note { margin-top: 16px; padding: 12px 14px; border-radius: 10px; background: rgba(0,229,153,0.08); border: 1px solid rgba(0,229,153,0.28); color: #9cf5d5; font-size: 12px; line-height: 1.5; }
    code { background: #261630; padding: 2px 6px; border-radius: 5px; color: #ffb3d1; word-break: break-all; font-size: 12px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">BizuApp v1.0 · iPhone / iPad (iOS)</div>
    <h1>Instalar BizuApp en iPhone / iPad (${escapeHtml(branchLabel)})</h1>
    <p>100% gratis, sin App Store y sincronizado en tiempo real con tu PC Windows y tu celular Android.</p>
    <ol>
      <li>Abre este enlace directamente en <strong>Safari</strong> en tu iPhone o iPad (es importante usar Safari, no Chrome ni el navegador interno de WhatsApp).</li>
      <li>Toca el botón <strong>Compartir</strong> (el cuadro con una flecha hacia arriba en la barra inferior de Safari).</li>
      <li>Desliza hacia abajo y elige <strong>Agregar a pantalla de inicio</strong> &rarr; <strong>Agregar</strong>.</li>
      <li>Abre el nuevo ícono de <strong>BizuApp</strong> en tu pantalla de inicio, inicia sesión con <code>${escapeHtml(accountLabel)}</code> y desbloquea tu sucursal.</li>
    </ol>
    <a class="btn" href="${escapeHtml(linkedUrl)}">Abrir BizuApp v1.0 en Safari</a>
    <div class="note">
      <strong>Actualizaciones automáticas:</strong> Al abrirse desde tu pantalla de inicio en iOS, BizuApp funciona a pantalla completa como app nativa, sincroniza ventas, cocina, turnos y alertas en vivo y te avisa cuando haya nuevas versiones.
    </div>
    <p style="margin-top: 16px; font-size: 12px;">URL en vivo: <code>${escapeHtml(linkedUrl)}</code></p>
  </div>
</body>
</html>`;

  const iosReadme = [
    '========================================================================',
    '  INSTALAR BIZUAPP v1.0 EN iPHONE Y iPAD (iOS · 100% GRATIS)',
    '========================================================================',
    '',
    `URL de sincronizacion en vivo: ${linkedUrl}`,
    '',
    'PASOS EN TU iPHONE O iPAD (SIN APP STORE Y SIN PAGAR CUENTA APPLE):',
    '  1. Envia este enlace a tu iPhone/iPad (o escanea el QR dentro de BizuApp):',
    `     ${linkedUrl}`,
    '  2. Abrelo en SAFARI (no en Chrome ni dentro de WhatsApp).',
    '  3. Toca el boton COMPARTIR (cuadro con flecha hacia arriba abajo en Safari).',
    '  4. Selecciona "Agregar a pantalla de inicio" -> "Agregar".',
    '  5. Abre el icono de BizuApp desde tu pantalla de inicio e inicia sesion',
    `     con tu cuenta (${accountLabel}).`,
    '',
    'VENTAJAS EN iOS:',
    '  - Abre a pantalla completa como app instalada con su propio icono.',
    '  - Sincroniza en tiempo real con Windows (.exe) y Android (.apk).',
    '  - Se actualiza automaticamente directo desde la URL (Opcion A) sin reinstalar.',
    '',
    'NOTA PARA COMPILACION NATIVA (.IPA) CON MAC + XCODE (OPCIONAL):',
    '  Apple no permite instalar archivos .ipa sin firmar fuera de App Store/TestFlight.',
    '  Si cuentas con Mac y cuenta Apple Developer, puedes agregar iOS en Capacitor:',
    '    npm install @capacitor/ios && npx cap add ios && npx cap open ios',
  ].join('\r\n');

  const readmeMaster = [
    '========================================================================',
    '  BIZUAPP v1.0 — KIT COMPLETO WINDOWS (.EXE) + ANDROID (.APK) + iOS',
    '========================================================================',
    '',
    `Sucursal / Entorno : ${branchLabel}`,
    `Cuenta vinculada   : ${accountLabel}`,
    `URL sincronizada   : ${linkedUrl}`,
    '',
    '------------------------------------------------------------------------',
    '  1) COMPILACION AUTOMATICA EN LA NUBE (.EXE + .APK LISTOS SIN INSTALAR SDK)',
    '------------------------------------------------------------------------',
    'El repositorio de BizuApp ya incluye el flujo automatico:',
    '  .github/workflows/build-exe-apk.yml',
    'Pasos:',
    '  1. En Google AI Studio haz clic en sincronizar con GitHub.',
    '  2. Abre tu repositorio en GitHub -> pestana "Actions".',
    '  3. Selecciona "Compilar BizuApp (.exe Windows + .apk Android en .zip)" y dale "Run workflow".',
    '  4. En ~3 minutos descarga el paquete unico ya compilado:',
    '     - BizuApp-v1.0-Windows-Android-iOS-ZIP (incluye BizuApp-Setup.exe,',
    '       BizuApp-Portable.exe, BizuApp-Android.apk y la guia/lanzador de iOS).',
    'Todos se conectan a la misma URL publicada (Opcion A) y base de datos Firebase',
    'Firestore en tiempo real, con avisos de actualizacion y alertas entre dispositivos.',
    '',
    '------------------------------------------------------------------------',
    '  2) INSTALAR AHORA MISMO EN WINDOWS, ANDROID E iOS (SIN COMPILAR)',
    '------------------------------------------------------------------------',
    'Windows:',
    '  - Ejecuta "Windows-Instalador\\Instalar-BizuApp-Windows.bat".',
    '  - Crea el acceso directo en Escritorio y genera Documentos\\BizuApp\\BizuApp-BaseDeDatos.txt.',
    'Android:',
    '  - Abre "Android-APK\\Instalar-en-Android.html" en Chrome Android (o escanea el QR',
    '    en Configuracion -> PC, Android, iOS y .txt) y toca Menu -> "Instalar aplicacion".',
    'iPhone / iPad (iOS gratis via Safari):',
    '  - Abre "iOS-iPhone-iPad\\Instalar-en-iPhone-iPad.html" o entra a la URL en Safari ->',
    '    Compartir -> "Agregar a pantalla de inicio".',
    '',
    '------------------------------------------------------------------------',
    '  3) COMPILAR .EXE Y .APK LOCALMENTE EN TU PC WINDOWS',
    '------------------------------------------------------------------------',
    '  - Windows .exe: entra a "Windows-Electron-EXE" y ejecuta Compilar-BizuApp-EXE.bat',
    '  - Android .apk: entra a "Android-APK\\capacitor-apk" y ejecuta Compilar-BizuApp-APK.bat',
  ].join('\r\n');

  const zipBlob = createZipBlob([
    { path: 'LEEME-INSTALACION.txt', content: readmeMaster },
    { path: 'BizuApp-BaseDeDatos.txt', content: defaultTxt },
    { path: 'Windows-Instalador/Instalar-BizuApp-Windows.bat', content: windowsInstallerBat },
    { path: 'Windows-Instalador/Abrir-BaseDeDatos-TXT.bat', content: openTxtBat },
    { path: 'Windows-Electron-EXE/package.json', content: electronPackageJson },
    { path: 'Windows-Electron-EXE/main.cjs', content: electronMainCjs },
    { path: 'Windows-Electron-EXE/preload.cjs', content: electronPreloadCjs },
    { path: 'Windows-Electron-EXE/Compilar-BizuApp-EXE.bat', content: compileExeBat },
    { path: 'Android-APK/Instalar-en-Android.html', content: androidInstallHtml },
    { path: 'Android-APK/capacitor-apk/package.json', content: capacitorPackageJson },
    { path: 'Android-APK/capacitor-apk/capacitor.config.json', content: capacitorConfigJson },
    { path: 'Android-APK/capacitor-apk/www/index.html', content: androidInstallHtml },
    { path: 'Android-APK/capacitor-apk/Compilar-BizuApp-APK.bat', content: compileApkBat },
    { path: 'Android-APK/capacitor-apk/README-APK.txt', content: capacitorReadme },
    { path: 'iOS-iPhone-iPad/Instalar-en-iPhone-iPad.html', content: iosInstallHtml },
    { path: 'iOS-iPhone-iPad/README-iOS.txt', content: iosReadme },
  ]);

  const filename = 'BizuApp-v1.0-Windows-Android-iOS-Kit.zip';
  triggerBlobDownload(zipBlob, filename);
  return filename;
}
