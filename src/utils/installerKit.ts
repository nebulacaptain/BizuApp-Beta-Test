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

function buildKitArtifacts(options: InstallerKitOptions) {
  const baseUrl = resolvePublicAppUrl(options.appUrl);
  const linkedUrl = options.branchId
    ? `${baseUrl}/?branch=${encodeURIComponent(options.branchId)}`
    : baseUrl;

  const businessTitle = options.businessName?.trim() || 'POS & Data';
  const branchLabel = options.branchName || businessTitle;
  const accountLabel = options.accountEmail || 'Tu cuenta de POS & Data';
  const ver = CURRENT_APP_VERSION || '1.0.0';

  const defaultTxt =
    options.initialTxtContent ||
    [
      '========================================================================',
      `  POS & DATA v${ver} — BASE DE DATOS EDITABLE (.TXT)`,
      '========================================================================',
      `# Cuenta vinculada : ${accountLabel}`,
      `# URL sincronizada : ${linkedUrl}`,
      '#',
      '# Puedes abrir este archivo con Bloc de notas, editar nombres, sucursales',
      '# o fondos iniciales y presionar "Aplicar cambios del .txt" dentro de POS & Data.',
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

  const windowsInstallerBat = [
    '@echo off',
    'chcp 65001 >nul',
    'title Instalador POS ^& Data (Windows)',
    'echo ================================================================',
    `echo   INSTALADOR LOCAL DE POS ^& DATA v${ver} (WINDOWS)`,
    'echo ================================================================',
    'echo.',
    'set "POSDATA_DIR=%USERPROFILE%\\Documents\\POSData"',
    'set "TXT_DB=%POSDATA_DIR%\\POSData-BaseDeDatos.txt"',
    `set "APP_URL=${linkedUrl}"`,
    '',
    'if not exist "%POSDATA_DIR%" (',
    '  mkdir "%POSDATA_DIR%"',
    '  echo [OK] Carpeta creada: %POSDATA_DIR%',
    ') else (',
    '  echo [OK] Carpeta existente: %POSDATA_DIR%',
    ')',
    '',
    'if not exist "%TXT_DB%" (',
    '  if exist "%~dp0..\\POSData-BaseDeDatos.txt" (',
    '    copy /Y "%~dp0..\\POSData-BaseDeDatos.txt" "%TXT_DB%" >nul',
    '  ) else (',
    '    echo ========================================================================> "%TXT_DB%"',
    `    echo   POS ^& DATA v${ver} - BASE DE DATOS EDITABLE (.TXT)>> "%TXT_DB%"`,
    '    echo ========================================================================>> "%TXT_DB%"',
    '    echo [SUCURSALES]>> "%TXT_DB%"',
    '    echo [EMPLEADOS]>> "%TXT_DB%"',
    '    echo [JORNADAS]>> "%TXT_DB%"',
    '  )',
    '  echo [OK] Archivo editable de base de datos creado en: %TXT_DB%',
    ') else (',
    '  echo [OK] Base de datos .txt existente conservada en: %TXT_DB%',
    ')',
    '',
    'set "BROWSER="',
    'if exist "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" set "BROWSER=%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe"',
    'if exist "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" set "BROWSER=%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe"',
    'if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" set "BROWSER=%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe"',
    'if exist "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" set "BROWSER=%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe"',
    '',
    'if defined BROWSER (',
    '  powershell -NoProfile -Command "$ws = New-Object -ComObject WScript.Shell; $sc = $ws.CreateShortcut([Environment]::GetFolderPath(\'Desktop\') + \'\\POS & Data.lnk\'); $sc.TargetPath = \'%BROWSER%\'; $sc.Arguments = \'--app=%APP_URL%\'; $sc.WorkingDirectory = \'%POSDATA_DIR%\'; $sc.Description = \'POS & Data - Punto de Venta y Control Operativo\'; $sc.Save()"',
    '  echo [OK] Acceso directo creado en el Escritorio: POS ^& Data',
    '  start "" "%BROWSER%" --app="%APP_URL%"',
    ') else (',
    '  start "" "%APP_URL%"',
    ')',
    'echo.',
    'echo Listo! Archivo vinculado: %TXT_DB%',
    'pause',
  ].join('\r\n');

  const openTxtBat = [
    '@echo off',
    'set "TXT_DB=%USERPROFILE%\\Documents\\POSData\\POSData-BaseDeDatos.txt"',
    'if not exist "%TXT_DB%" (',
    '  echo Primero ejecuta Instalar-POSData-Windows.bat para crear el archivo.',
    '  pause',
    '  exit /b 1',
    ')',
    'start notepad.exe "%TXT_DB%"',
  ].join('\r\n');

  const electronPackageJson = JSON.stringify(
    {
      name: 'posdata-desktop-windows',
      version: ver,
      description: `POS & Data v${ver} - Punto de Venta y Control Operativo (Windows .exe)`,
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
        appId: 'com.posdata.app',
        productName: 'POS & Data',
        compression: 'maximum',
        electronLanguages: ['es', 'es-419', 'en-US'],
        directories: { output: 'dist-win' },
        win: { target: ['nsis', 'portable'] },
        nsis: {
          oneClick: false,
          perMachine: true,
          allowElevation: true,
          allowToChangeInstallationDirectory: true,
          installerLanguages: ['es_ES'],
          language: '1034',
          displayLanguageSelector: false,
          createDesktopShortcut: true,
          createStartMenuShortcut: true,
          menuCategory: 'POS & Data',
          shortcutName: 'POS & Data',
          uninstallDisplayName: `POS & Data ${ver}`,
          runAfterFinish: true,
          deleteAppDataOnUninstall: false,
          artifactName: 'POSData-Setup.exe',
        },
        portable: { artifactName: 'POSData-Portable.exe' },
      },
    },
    null,
    2,
  );

  const electronMainCjs = `const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const POSDATA_APP_URL = process.env.POSDATA_APP_URL || ${JSON.stringify(linkedUrl)};
const DATA_DIR = path.join(app.getPath('documents'), 'POSData');
const TXT_DB_PATH = path.join(DATA_DIR, 'POSData-BaseDeDatos.txt');

app.commandLine.appendSwitch('js-flags', '--max-old-space-size=256');
app.commandLine.appendSwitch('disk-cache-size', '33554432');
app.commandLine.appendSwitch('renderer-process-limit', '2');
if (os.totalmem() <= 4.8 * 1024 * 1024 * 1024) {
  app.commandLine.appendSwitch('enable-low-end-device-mode');
}

let mainWindow = null;

function ensureTxtDatabaseFile() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(TXT_DB_PATH)) {
    fs.writeFileSync(
      TXT_DB_PATH,
      ['POS & DATA v${ver} · BASE DE DATOS EDITABLE (.TXT)', '', '[SUCURSALES]', '[EMPLEADOS]', '[JORNADAS]', ''].join('\\r\\n'),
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
    title: ${JSON.stringify(businessTitle === 'POS & Data' ? `POS & Data v${ver}` : `${businessTitle} · POS & Data v${ver}`)},
    autoHideMenuBar: true,
    backgroundColor: '#141415',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.show();
  });
  mainWindow.loadURL(POSDATA_APP_URL);
  mainWindow.on('closed', () => { mainWindow = null; });
}

ipcMain.handle('bizu:getTxtDbPath', () => TXT_DB_PATH);
ipcMain.handle('bizu:readTxtDb', () => { ensureTxtDatabaseFile(); return fs.readFileSync(TXT_DB_PATH, 'utf8'); });
ipcMain.handle('bizu:writeTxtDb', (_e, c) => { ensureTxtDatabaseFile(); fs.writeFileSync(TXT_DB_PATH, String(c || ''), 'utf8'); return true; });
ipcMain.handle('bizu:openTxtInNotepad', async () => { ensureTxtDatabaseFile(); await shell.openPath(TXT_DB_PATH); });
ipcMain.handle('bizu:getAppVersion', () => app.getVersion());
ipcMain.handle('bizu:getLiveUrl', () => POSDATA_APP_URL);

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
`;

  const electronPreloadCjs = `const { contextBridge, ipcRenderer } = require('electron');

const desktopApi = {
  isDesktop: true,
  getTxtDbPath: () => ipcRenderer.invoke('bizu:getTxtDbPath'),
  readTxtDb: () => ipcRenderer.invoke('bizu:readTxtDb'),
  writeTxtDb: (content) => ipcRenderer.invoke('bizu:writeTxtDb', content),
  openTxtInNotepad: () => ipcRenderer.invoke('bizu:openTxtInNotepad'),
  getAppVersion: () => ipcRenderer.invoke('bizu:getAppVersion'),
  getLiveUrl: () => ipcRenderer.invoke('bizu:getLiveUrl'),
};

contextBridge.exposeInMainWorld('posdataDesktop', desktopApi);
contextBridge.exposeInMainWorld('bizuDesktop', desktopApi);
`;

  const compileExeBat = [
    '@echo off',
    'chcp 65001 >nul',
    'cd /d "%~dp0"',
    'title Compilar POSData-Setup.exe y POSData-Portable.exe',
    'if not exist "package.json" (echo [ERROR] Descomprime el ZIP completo antes de ejecutar este archivo. & pause & exit /b 1)',
    'where node >nul 2>nul || (echo [ERROR] Instala Node.js desde https://nodejs.org & pause & exit /b 1)',
    'set "CSC_IDENTITY_AUTO_DISCOVERY=false"',
    'call npm install && call npm run dist:win',
    'if exist "dist-win" explorer.exe "%~dp0dist-win"',
    'pause',
  ].join('\r\n');

  const androidInstallHtml = `<!doctype html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Instalar POS &amp; Data en Android</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #141415; color: #f5f5f7; margin: 0; padding: 32px 20px; display: flex; justify-content: center; }
    .card { max-width: 560px; width: 100%; background: #1e1e22; border: 1px solid #32323a; border-radius: 16px; padding: 28px; }
    h1 { margin: 0 0 8px; font-size: 22px; }
    p, li { color: #c7c7d1; font-size: 14px; line-height: 1.6; }
    a.btn { display: inline-block; margin-top: 16px; background: #10b981; color: #052e16; font-weight: 700; text-decoration: none; padding: 12px 20px; border-radius: 10px; }
    code { background: #26262c; padding: 2px 6px; border-radius: 4px; color: #34d399; word-break: break-all; }
  </style>
</head>
<body>
  <div class="card">
    <h1>POS &amp; Data en Android (${escapeHtml(branchLabel)})</h1>
    <p>Abre este enlace en <strong>Google Chrome</strong> en tu celular Android, toca el menú (⋮) → <strong>Instalar aplicación</strong> y entra con <code>${escapeHtml(accountLabel)}</code>.</p>
    <a class="btn" href="${escapeHtml(linkedUrl)}">Abrir POS &amp; Data en Android</a>
    <p style="margin-top: 18px; font-size: 12px;">URL vinculada: <code>${escapeHtml(linkedUrl)}</code></p>
  </div>
</body>
</html>`;

  const capacitorPackageJson = JSON.stringify(
    {
      name: 'posdata-android-apk',
      version: ver,
      description: 'Proyecto Capacitor para compilar POSData-Android.apk',
      scripts: {
        'init:android': 'npx cap add android',
        'sync:android': 'npx cap sync android',
        'open:android': 'npx cap open android',
      },
      dependencies: { '@capacitor/android': '^6.1.2', '@capacitor/core': '^6.1.2' },
      devDependencies: { '@capacitor/cli': '^6.1.2' },
    },
    null,
    2,
  );

  const capacitorConfigJson = JSON.stringify(
    {
      appId: 'com.posdata.app',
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
          '*.cloud.run',
        ],
      },
      android: { backgroundColor: '#141415' },
    },
    null,
    2,
  );

  const compileApkBat = [
    '@echo off',
    'chcp 65001 >nul',
    'cd /d "%~dp0"',
    'title Compilar POSData-Android.apk',
    'if not exist "package.json" (echo [ERROR] Descomprime el ZIP completo antes de ejecutar este archivo. & pause & exit /b 1)',
    'where node >nul 2>nul || (echo [ERROR] Instala Node.js desde https://nodejs.org & pause & exit /b 1)',
    'call npm install',
    'if not exist "android" call npx cap add android',
    'call npx cap sync android',
    'pushd android && call gradlew.bat assembleDebug && popd',
    'if exist "android\\app\\build\\outputs\\apk\\debug\\app-debug.apk" copy /Y "android\\app\\build\\outputs\\apk\\debug\\app-debug.apk" "POSData-Android.apk" >nul',
    'pause',
  ].join('\r\n');

  const capacitorReadme = [
    '========================================================================',
    `  COMPILAR APK NATIVO DE ANDROID (POSData-Android.apk · v${ver})`,
    '========================================================================',
    `URL de sincronizacion en vivo: ${linkedUrl}`,
    'Recomendado: usa GitHub Actions (.github/workflows/build-exe-apk.yml).',
  ].join('\r\n');

  const iosInstallHtml = `<!doctype html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Instalar POS &amp; Data v${escapeHtml(ver)} en iPhone y iPad (iOS)</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, system-ui, sans-serif; background: #141415; color: #f5f5f7; margin: 0; padding: 28px 18px; display: flex; justify-content: center; }
    .card { max-width: 560px; width: 100%; background: #1e1e22; border: 1px solid #32323a; border-radius: 18px; padding: 26px; box-sizing: border-box; }
    h1 { margin: 0 0 8px; font-size: 22px; }
    p, li { color: #c7c7d1; font-size: 14px; line-height: 1.6; }
    a.btn { display: block; text-align: center; margin-top: 18px; background: #10b981; color: #052e16; font-weight: 700; text-decoration: none; padding: 14px 20px; border-radius: 12px; }
    code { background: #26262c; padding: 2px 6px; border-radius: 5px; color: #34d399; word-break: break-all; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Instalar POS &amp; Data v${escapeHtml(ver)} en iPhone / iPad</h1>
    <ol>
      <li>Abre este enlace en <strong>Safari</strong>.</li>
      <li>Toca <strong>Compartir</strong> &rarr; <strong>Agregar a pantalla de inicio</strong>.</li>
      <li>Inicia sesión con <code>${escapeHtml(accountLabel)}</code>.</li>
    </ol>
    <a class="btn" href="${escapeHtml(linkedUrl)}">Abrir POS &amp; Data en Safari</a>
  </div>
</body>
</html>`;

  const iosReadme = [
    `POS & Data v${ver} para iPhone/iPad (gratis vía Safari).`,
    `URL: ${linkedUrl}`,
    'Pasos: Safari -> Compartir -> Agregar a pantalla de inicio.',
  ].join('\r\n');

  const readmeMaster = [
    '========================================================================',
    `  POS & DATA v${ver} — KIT COMPLETO WINDOWS (.EXE) + ANDROID (.APK) + iOS`,
    '========================================================================',
    `Sucursal / Entorno : ${branchLabel}`,
    `Cuenta vinculada   : ${accountLabel}`,
    `URL sincronizada   : ${linkedUrl}`,
    '',
    'Compilación automática en GitHub Actions:',
    '  .github/workflows/build-exe-apk.yml',
  ].join('\r\n');

  return {
    ver,
    defaultTxt,
    windowsInstallerBat,
    openTxtBat,
    electronPackageJson,
    electronMainCjs,
    electronPreloadCjs,
    compileExeBat,
    androidInstallHtml,
    capacitorPackageJson,
    capacitorConfigJson,
    compileApkBat,
    capacitorReadme,
    iosInstallHtml,
    iosReadme,
    readmeMaster,
  };
}

export function buildAndDownloadWindowsKit(options: InstallerKitOptions): string {
  const k = buildKitArtifacts(options);
  const zipBlob = createZipBlob([
    { path: 'LEEME-WINDOWS.txt', content: k.readmeMaster },
    { path: 'POSData-BaseDeDatos.txt', content: k.defaultTxt },
    { path: 'Windows-Instalador/Instalar-POSData-Windows.bat', content: k.windowsInstallerBat },
    { path: 'Windows-Instalador/Abrir-BaseDeDatos-TXT.bat', content: k.openTxtBat },
    { path: 'Windows-Electron-EXE/package.json', content: k.electronPackageJson },
    { path: 'Windows-Electron-EXE/main.cjs', content: k.electronMainCjs },
    { path: 'Windows-Electron-EXE/preload.cjs', content: k.electronPreloadCjs },
    { path: 'Windows-Electron-EXE/Compilar-POSData-EXE.bat', content: k.compileExeBat },
  ]);
  const filename = `POSData-v${k.ver}-Windows-Instalador.zip`;
  triggerBlobDownload(zipBlob, filename);
  return filename;
}

export function buildAndDownloadAndroidKit(options: InstallerKitOptions): string {
  const k = buildKitArtifacts(options);
  const zipBlob = createZipBlob([
    { path: 'LEEME-ANDROID.txt', content: k.capacitorReadme },
    { path: 'Android-APK/Instalar-en-Android.html', content: k.androidInstallHtml },
    { path: 'Android-APK/capacitor-apk/package.json', content: k.capacitorPackageJson },
    { path: 'Android-APK/capacitor-apk/capacitor.config.json', content: k.capacitorConfigJson },
    { path: 'Android-APK/capacitor-apk/www/index.html', content: k.androidInstallHtml },
    { path: 'Android-APK/capacitor-apk/Compilar-POSData-APK.bat', content: k.compileApkBat },
    { path: 'Android-APK/capacitor-apk/README-APK.txt', content: k.capacitorReadme },
  ]);
  const filename = `POSData-v${k.ver}-Android-APK-Kit.zip`;
  triggerBlobDownload(zipBlob, filename);
  return filename;
}

export function buildAndDownloadInstallerZip(options: InstallerKitOptions): string {
  const k = buildKitArtifacts(options);
  const zipBlob = createZipBlob([
    { path: 'LEEME-INSTALACION.txt', content: k.readmeMaster },
    { path: 'POSData-BaseDeDatos.txt', content: k.defaultTxt },
    { path: 'Windows-Instalador/Instalar-POSData-Windows.bat', content: k.windowsInstallerBat },
    { path: 'Windows-Instalador/Abrir-BaseDeDatos-TXT.bat', content: k.openTxtBat },
    { path: 'Windows-Electron-EXE/package.json', content: k.electronPackageJson },
    { path: 'Windows-Electron-EXE/main.cjs', content: k.electronMainCjs },
    { path: 'Windows-Electron-EXE/preload.cjs', content: k.electronPreloadCjs },
    { path: 'Windows-Electron-EXE/Compilar-POSData-EXE.bat', content: k.compileExeBat },
    { path: 'Android-APK/Instalar-en-Android.html', content: k.androidInstallHtml },
    { path: 'Android-APK/capacitor-apk/package.json', content: k.capacitorPackageJson },
    { path: 'Android-APK/capacitor-apk/capacitor.config.json', content: k.capacitorConfigJson },
    { path: 'Android-APK/capacitor-apk/www/index.html', content: k.androidInstallHtml },
    { path: 'Android-APK/capacitor-apk/Compilar-POSData-APK.bat', content: k.compileApkBat },
    { path: 'Android-APK/capacitor-apk/README-APK.txt', content: k.capacitorReadme },
    { path: 'iOS-iPhone-iPad/Instalar-en-iPhone-iPad.html', content: k.iosInstallHtml },
    { path: 'iOS-iPhone-iPad/README-iOS.txt', content: k.iosReadme },
  ]);

  const filename = `POSData-v${k.ver}-Windows-Android-iOS-Kit.zip`;
  triggerBlobDownload(zipBlob, filename);
  return filename;
}
