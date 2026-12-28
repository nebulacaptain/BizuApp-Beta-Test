import {
  LIMITS,
  type Branch,
  type CashMovementRecord,
  type CustomerRecord,
  type DailyCut,
  type Employee,
  type ExpenseRecord,
  type OrderRecord,
  type Product,
} from '../types/bizu';

export interface TxtDatabaseSnapshot {
  accountEmail: string;
  exportedAt: string;
  branches: Branch[];
  employees: Employee[];
  products?: Product[];
  customers?: CustomerRecord[];
  dailyCuts: Array<
    DailyCut & {
      orders?: OrderRecord[];
      expenses?: ExpenseRecord[];
      cashMovements?: CashMovementRecord[];
    }
  >;
}

export interface ParsedTxtBranchEdit {
  id: string; // 'NUEVA' or existing Firestore doc id
  name: string;
  address: string;
  active: boolean;
  newPasscode?: string;
}

export interface ParsedTxtEmployeeEdit {
  id: string; // 'NUEVO' or existing Firestore doc id
  name: string;
  role: string;
  active: boolean;
}

export interface ParsedTxtCutEdit {
  id: string;
  shift1Manager: string;
  shift2Manager: string;
  shift1OpeningFund: number;
  shift2OpeningFund: number;
  observations: string;
}

export interface ParsedTxtDatabase {
  branches: ParsedTxtBranchEdit[];
  employees: ParsedTxtEmployeeEdit[];
  cuts: ParsedTxtCutEdit[];
}

// Browser File System Access API minimal types (Chrome / Edge on Windows)
export interface WritableTxtFileHandle {
  name: string;
  getFile: () => Promise<File>;
  createWritable: () => Promise<{
    write: (data: string) => Promise<void>;
    close: () => Promise<void>;
  }>;
}

declare global {
  interface Window {
    showSaveFilePicker?: (options?: {
      suggestedName?: string;
      types?: Array<{ description: string; accept: Record<string, string[]> }>;
    }) => Promise<WritableTxtFileHandle>;
    showOpenFilePicker?: (options?: {
      multiple?: boolean;
      types?: Array<{ description: string; accept: Record<string, string[]> }>;
    }) => Promise<WritableTxtFileHandle[]>;
    bizuDesktop?: {
      isDesktop: boolean;
      getTxtDbPath: () => Promise<string>;
      writeTxtDb: (content: string) => Promise<boolean>;
      readTxtDb: () => Promise<string>;
      openTxtInNotepad: () => Promise<void>;
      silentPrint?: (deviceName?: string) => Promise<boolean>;
      getAppVersion?: () => Promise<string>;
      getLiveUrl?: () => Promise<string>;
      reloadClean?: () => Promise<boolean>;
      checkGithubUpdate?: () => Promise<{
        ok: boolean;
        source?: 'github-release' | 'github-manifest' | 'none';
        repo?: string;
        version?: string;
        buildId?: string;
        releasedAt?: string;
        releaseUrl?: string;
        windowsSetupUrl?: string;
        androidApkUrl?: string;
        status?: number;
        repoPrivateOrUnreachable?: boolean;
      }>;
      openUpdateDownload?: (url?: string) => Promise<boolean>;
      downloadAndInstallUpdate?: (params: {
        downloadUrl?: string;
        releaseUrl?: string;
        remoteVersion?: string;
      }) => Promise<{
        ok: boolean;
        installed: boolean;
        code?: string;
        message?: string;
        releaseUrl?: string;
      }>;
      cancelUpdateDownload?: () => Promise<boolean>;
      onUpdateDownloadProgress?: (
        callback: (payload: {
          phase: 'checking' | 'downloading' | 'verifying' | 'installing' | 'error' | 'cancelled';
          percent: number;
          receivedBytes: number;
          totalBytes: number;
          message: string;
        }) => void,
      ) => () => void;
    };
  }
}

function cleanCell(value: string | number | boolean | undefined | null): string {
  return String(value ?? '')
    .replace(/\|/g, '/')
    .replace(/\r?\n/g, ' ')
    .trim();
}

export function serializeDatabaseToTxt(snapshot: TxtDatabaseSnapshot): string {
  const lines: string[] = [];

  lines.push('========================================================================');
  lines.push('  POS & DATA — BASE DE DATOS EDITABLE (.TXT)');
  lines.push('========================================================================');
  lines.push(`# Cuenta vinculada : ${snapshot.accountEmail || 'Sin sesión'}`);
  lines.push(`# Ultima actualiz. : ${snapshot.exportedAt}`);
  lines.push('#');
  lines.push('# COMO EDITAR ESTE ARCHIVO EN BLOC DE NOTAS (WINDOWS):');
  lines.push('# 1. Puedes modificar nombres, puestos, direcciones, fondos o notas.');
  lines.push('# 2. Para agregar un empleado nuevo, añade una linea en [EMPLEADOS]:');
  lines.push('#    NUEVO | Nombre Completo | Puesto | ACTIVO');
  lines.push('# 3. Para agregar una sucursal nueva, añade una linea en [SUCURSALES]:');
  lines.push('#    NUEVA | Nombre Sucursal | Direccion | ACTIVA | ClaveNueva');
  lines.push('# 4. Guarda el archivo .txt y presiona "Aplicar cambios del .txt" en POS & Data.');
  lines.push('#    Los cambios se sincronizaran automaticamente con tu PC y tu Android.');
  lines.push('#    (No borres el caracter "|" que separa cada columna)');
  lines.push('');

  lines.push('[SUCURSALES]');
  lines.push('# Formato: ID | Nombre | Direccion | Estado(ACTIVA/INACTIVA) | NuevaClave(opcional)');
  if (snapshot.branches.length === 0) {
    lines.push('# (Sin sucursales todavia — ejemplo: NUEVA | Mi Negocio Matriz | Centro | ACTIVA | 1234)');
  } else {
    for (const br of snapshot.branches) {
      lines.push(
        `${cleanCell(br.id)} | ${cleanCell(br.name)} | ${cleanCell(br.address)} | ${
          br.active ? 'ACTIVA' : 'INACTIVA'
        } |`,
      );
    }
  }
  lines.push('');

  lines.push('[EMPLEADOS]');
  lines.push('# Formato: ID | Nombre Completo | Puesto | Estado(ACTIVO/INACTIVO)');
  if (snapshot.employees.length === 0) {
    lines.push('# (Sin empleados todavia — ejemplo: NUEVO | Ana Lopez | Barista | ACTIVO)');
  } else {
    for (const emp of snapshot.employees) {
      lines.push(
        `${cleanCell(emp.id)} | ${cleanCell(emp.name)} | ${cleanCell(emp.role)} | ${
          emp.active ? 'ACTIVO' : 'INACTIVO'
        }`,
      );
    }
  }
  lines.push('');

  lines.push('[JORNADAS]');
  lines.push(
    '# Formato: ID | Fecha | Sucursal | Estado | RespT1 | RespT2 | FondoT1 | FondoT2 | Observaciones',
  );
  if (snapshot.dailyCuts.length === 0) {
    lines.push('# (Sin jornadas registradas)');
  } else {
    for (const cut of snapshot.dailyCuts) {
      lines.push(
        [
          cleanCell(cut.id),
          cleanCell(cut.date),
          cleanCell(cut.branchName),
          cleanCell(cut.status.toUpperCase()),
          cleanCell(cut.shift1Manager),
          cleanCell(cut.shift2Manager),
          Number(cut.shift1OpeningFund ?? 0).toFixed(2),
          Number(cut.shift2OpeningFund ?? 0).toFixed(2),
          cleanCell(cut.observations),
        ].join(' | '),
      );
    }
  }
  lines.push('');

  lines.push('[COMANDAS_HISTORIAL]');
  lines.push('# Solo lectura informativa: Fecha | Sucursal | Folio | Turno | Hora | Metodo | Monto | Detalle');
  let orderCount = 0;
  for (const cut of snapshot.dailyCuts) {
    for (const ord of cut.orders ?? []) {
      orderCount += 1;
      lines.push(
        [
          cleanCell(cut.date),
          cleanCell(cut.branchName),
          cleanCell(ord.folio),
          `T${ord.shift}`,
          cleanCell(ord.time),
          cleanCell(ord.paymentMethod),
          Number(ord.amount ?? 0).toFixed(2),
          cleanCell(ord.description),
        ].join(' | '),
      );
    }
  }
  if (orderCount === 0) {
    lines.push('# (Sin comandas registradas)');
  }
  lines.push('');

  lines.push('[GASTOS_Y_COMPRAS]');
  lines.push('# Solo lectura informativa: Fecha | Sucursal | Folio | Turno | Hora | Concepto | Categoria | Monto');
  let expCount = 0;
  for (const cut of snapshot.dailyCuts) {
    for (const exp of cut.expenses ?? []) {
      expCount += 1;
      lines.push(
        [
          cleanCell(cut.date),
          cleanCell(cut.branchName),
          cleanCell(exp.folio),
          `T${exp.shift}`,
          cleanCell(exp.time),
          cleanCell(exp.concept),
          cleanCell(exp.category),
          Number(exp.amount ?? 0).toFixed(2),
        ].join(' | '),
      );
    }
  }
  if (expCount === 0) {
    lines.push('# (Sin compras ni gastos registrados)');
  }
  lines.push('');

  lines.push('[MOVIMIENTOS_EFECTIVO]');
  lines.push('# Solo lectura informativa: Fecha | Sucursal | Turno | Tipo | Hora | Concepto | Monto');
  let movCount = 0;
  for (const cut of snapshot.dailyCuts) {
    for (const mov of cut.cashMovements ?? []) {
      movCount += 1;
      lines.push(
        [
          cleanCell(cut.date),
          cleanCell(cut.branchName),
          `T${mov.shift}`,
          cleanCell(mov.type),
          cleanCell(mov.time),
          cleanCell(mov.concept),
          Number(mov.amount ?? 0).toFixed(2),
        ].join(' | '),
      );
    }
  }
  if (movCount === 0) {
    lines.push('# (Sin movimientos de efectivo registrados)');
  }
  lines.push('');

  if (snapshot.products && snapshot.products.length > 0) {
    lines.push('[CATALOGO_PRODUCTOS]');
    lines.push('# Solo lectura informativa: SKU | Nombre | Categoria | Precio | Costo | Stock | CodigoBarras');
    for (const prod of snapshot.products) {
      lines.push(
        [
          cleanCell(prod.sku),
          cleanCell(prod.name),
          cleanCell(prod.category),
          Number(prod.price ?? 0).toFixed(2),
          Number(prod.cost ?? 0).toFixed(2),
          prod.trackStock ? String(prod.stock ?? 0) : 'Libre',
          cleanCell(prod.barcode ?? ''),
        ].join(' | '),
      );
    }
    lines.push('');
  }

  if (snapshot.customers && snapshot.customers.length > 0) {
    lines.push('[CARTERA_CLIENTES]');
    lines.push('# Solo lectura informativa: Nombre | Telefono | Referencia | Visitas | TotalGastado | Notas');
    for (const cust of snapshot.customers) {
      lines.push(
        [
          cleanCell(cust.name),
          cleanCell(cust.phone),
          cleanCell(cust.reference),
          String(cust.visitsCount ?? 0),
          Number(cust.totalSpent ?? 0).toFixed(2),
          cleanCell(cust.notes),
        ].join(' | '),
      );
    }
    lines.push('');
  }

  return lines.join('\r\n');
}

export function parseEditableTxtDatabase(rawText: string): ParsedTxtDatabase {
  const branches: ParsedTxtBranchEdit[] = [];
  const employees: ParsedTxtEmployeeEdit[] = [];
  const cuts: ParsedTxtCutEdit[] = [];

  let currentSection = '';
  const rawLines = rawText.split(/\r?\n/);

  for (const rawLine of rawLines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('===')) continue;

    if (line.startsWith('[') && line.endsWith(']')) {
      currentSection = line.slice(1, -1).trim().toUpperCase();
      continue;
    }

    const parts = line.split('|').map((p) => p.trim());

    if (currentSection === 'SUCURSALES' && parts.length >= 2) {
      const id = parts[0];
      const name = (parts[1] ?? '').slice(0, LIMITS.NAME_MAX);
      const address = (parts[2] ?? '').slice(0, LIMITS.ADDRESS_MAX);
      const stateRaw = (parts[3] ?? 'ACTIVA').toUpperCase();
      const newPasscode = (parts[4] ?? '').trim();
      if (!name) continue;
      branches.push({
        id,
        name,
        address,
        active: stateRaw !== 'INACTIVA' && stateRaw !== 'FALSE' && stateRaw !== 'NO',
        ...(newPasscode ? { newPasscode } : {}),
      });
    } else if (currentSection === 'EMPLEADOS' && parts.length >= 2) {
      const id = parts[0];
      const name = (parts[1] ?? '').slice(0, LIMITS.NAME_MAX);
      const role = (parts[2] ?? '').slice(0, LIMITS.ROLE_MAX);
      const stateRaw = (parts[3] ?? 'ACTIVO').toUpperCase();
      if (!name) continue;
      employees.push({
        id,
        name,
        role,
        active: stateRaw !== 'INACTIVO' && stateRaw !== 'FALSE' && stateRaw !== 'NO',
      });
    } else if (currentSection === 'JORNADAS' && parts.length >= 8) {
      const id = parts[0];
      if (!id || id.toUpperCase() === 'NUEVA') continue;
      const shift1Manager = (parts[4] ?? '').slice(0, LIMITS.NAME_MAX);
      const shift2Manager = (parts[5] ?? '').slice(0, LIMITS.NAME_MAX);
      const fund1 = parseFloat((parts[6] ?? '0').replace(',', '.'));
      const fund2 = parseFloat((parts[7] ?? '0').replace(',', '.'));
      const observations = (parts[8] ?? '').slice(0, LIMITS.OBSERVATIONS_MAX);
      cuts.push({
        id,
        shift1Manager,
        shift2Manager,
        shift1OpeningFund: Number.isFinite(fund1) && fund1 >= 0 ? fund1 : 0,
        shift2OpeningFund: Number.isFinite(fund2) && fund2 >= 0 ? fund2 : 0,
        observations,
      });
    }
  }

  return { branches, employees, cuts };
}

export function isFileSystemAccessSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    (Boolean(window.bizuDesktop?.isDesktop) || typeof window.showSaveFilePicker === 'function')
  );
}

export async function createLinkedTxtFile(
  initialContent: string,
): Promise<WritableTxtFileHandle | null> {
  if (typeof window === 'undefined' || typeof window.showSaveFilePicker !== 'function') {
    return null;
  }
  const handle = await window.showSaveFilePicker({
    suggestedName: 'POSData-BaseDeDatos.txt',
    types: [
      {
        description: 'Base de Datos Editable POS & Data (.txt)',
        accept: { 'text/plain': ['.txt'] },
      },
    ],
  });
  await writeTxtToHandle(handle, initialContent);
  return handle;
}

export async function writeTxtToHandle(
  handle: WritableTxtFileHandle,
  content: string,
): Promise<void> {
  const writable = await handle.createWritable();
  await writable.write(content);
  await writable.close();
}

export async function readTxtFromHandle(handle: WritableTxtFileHandle): Promise<string> {
  const file = await handle.getFile();
  return file.text();
}
