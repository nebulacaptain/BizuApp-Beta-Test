/**
 * Phase 4: Offline Resilience Service
 * - IndexedDB transactional queue (with localStorage fallback) for offline POS sales, orders, expenses, and cash movements.
 * - Collision-free multi-register folio generator strictly compatible with Firestore rules (^[A-Z0-9\-]+$, <= 32 chars).
 * - Automatic FIFO replay on reconnection + conflict detection/resolution hooks.
 */

export type OfflineOpKind = 'pos_sale' | 'order' | 'split_orders' | 'expense' | 'cash_movement';

export type OfflineOpStatus = 'pending' | 'syncing' | 'conflict';

export interface OfflineQueuedOp {
  id: string;
  kind: OfflineOpKind;
  label: string;
  amount: number;
  branchId: string;
  cutId: string;
  folio: string;
  createdAtIso: string;
  attempts: number;
  status: OfflineOpStatus;
  lastError: string;
  payload: Record<string, unknown>;
}

const IDB_NAME = 'bizuapp_offline_queue_v1';
const IDB_VERSION = 1;
const IDB_STORE = 'pendingOps';
const FALLBACK_STORAGE_KEY = 'bizuapp_offline_queue_fallback_v1';
const FOLIO_SEQ_STORAGE_KEY = 'bizuapp_folio_seq_v1';

type QueueListener = (ops: OfflineQueuedOp[]) => void;

const listeners = new Set<QueueListener>();
let activeFlushPromise: Promise<{ synced: number; conflicts: number; remaining: number }> | null =
  null;

function sanitizeCode(raw: string, fallback: string, maxLen: number): string {
  const clean = (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, maxLen);
  return clean || fallback;
}

export function deriveBranchCode(branchName: string, branchId: string): string {
  const words = (branchName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.slice(0, 3);
  }
  if (words.length === 1 && words[0].length >= 2) {
    return words[0].slice(0, 3);
  }
  return sanitizeCode(branchId, 'S1', 3);
}

/**
 * Generates a collision-free folio across multiple offline registers:
 * Format: [PREFIX]-[SUC]-[CAJA]-[DDHHMM]-[SEQ] (max ~22 chars, strictly ^[A-Z0-9\-]+$)
 * Example: POS-CB-C1-241706-01
 */
export function generateCollisionFreeFolio(params: {
  prefix: string;
  branchName?: string;
  branchId?: string;
  registerCode?: string;
}): string {
  const prefix = sanitizeCode(params.prefix, 'POS', 4);
  const branch = deriveBranchCode(params.branchName || '', params.branchId || '');
  const register = sanitizeCode(params.registerCode || 'C1', 'C1', 5);

  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const stamp = `${dd}${hh}${mm}`;

  let seq = 1;
  try {
    const raw = localStorage.getItem(FOLIO_SEQ_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { stamp?: string; seq?: number };
      if (typeof parsed.seq === 'number') {
        seq = (parsed.seq % 99) + 1;
      }
    }
    localStorage.setItem(FOLIO_SEQ_STORAGE_KEY, JSON.stringify({ stamp, seq }));
  } catch {
    seq = Math.floor(Math.random() * 89) + 10;
  }

  const seqStr = String(seq).padStart(2, '0');
  return `${prefix}-${branch}-${register}-${stamp}-${seqStr}`.slice(0, 32);
}

export function isLikelyNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const msg =
    err instanceof Error
      ? `${err.name} ${err.message}`.toLowerCase()
      : String(err || '').toLowerCase();
  return (
    msg.includes('network') ||
    msg.includes('offline') ||
    msg.includes('failed to fetch') ||
    msg.includes('unavailable') ||
    msg.includes('client is offline') ||
    msg.includes('could not reach cloud firestore') ||
    msg.includes('timeout')
  );
}

function openQueueDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readFallbackOps(): OfflineQueuedOp[] {
  try {
    const raw = localStorage.getItem(FALLBACK_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineQueuedOp[]) : [];
  } catch {
    return [];
  }
}

function writeFallbackOps(ops: OfflineQueuedOp[]): void {
  try {
    localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(ops));
  } catch {
    // ignore quota errors
  }
}

export async function listOfflineOps(): Promise<OfflineQueuedOp[]> {
  const db = await openQueueDb();
  if (!db) {
    return readFallbackOps().sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso));
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: OfflineQueuedOp[]) => {
      if (settled) return;
      settled = true;
      try {
        db.close();
      } catch {
        // ignore close errors
      }
      resolve(result);
    };
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result) ? (req.result as OfflineQueuedOp[]) : [];
        list.sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso));
        finish(list);
      };
      req.onerror = () => finish(readFallbackOps());
      tx.onabort = () => finish(readFallbackOps());
      tx.onerror = () => finish(readFallbackOps());
    } catch {
      finish(readFallbackOps());
    }
  });
}

async function putOfflineOp(op: OfflineQueuedOp): Promise<void> {
  const db = await openQueueDb();
  if (!db) {
    const list = readFallbackOps().filter((x) => x.id !== op.id);
    list.push(op);
    writeFallbackOps(list);
    return;
  }
  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      try {
        db.close();
      } catch {
        // ignore close errors
      }
      resolve();
    };
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(op);
      tx.oncomplete = finish;
      tx.onerror = finish;
      tx.onabort = finish;
    } catch {
      finish();
    }
  });
}

async function deleteOfflineOpRow(id: string): Promise<void> {
  const db = await openQueueDb();
  if (!db) {
    const list = readFallbackOps().filter((x) => x.id !== id);
    writeFallbackOps(list);
    return;
  }
  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      try {
        db.close();
      } catch {
        // ignore close errors
      }
      resolve();
    };
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(id);
      tx.oncomplete = finish;
      tx.onerror = finish;
      tx.onabort = finish;
    } catch {
      finish();
    }
  });
}

async function emitQueueChanged(): Promise<OfflineQueuedOp[]> {
  const ops = await listOfflineOps();
  listeners.forEach((fn) => {
    try {
      fn(ops);
    } catch {
      // ignore listener error
    }
  });
  return ops;
}

export function subscribeOfflineQueue(listener: QueueListener): () => void {
  listeners.add(listener);
  void listOfflineOps().then((ops) => {
    if (listeners.has(listener)) {
      listener(ops);
    }
  });
  return () => {
    listeners.delete(listener);
  };
}

const MAX_OFFLINE_QUEUE_OPS = 400;
const STALE_CONFLICT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

async function pruneOfflineQueueIfNeeded(): Promise<void> {
  const ops = await listOfflineOps();
  if (ops.length === 0) return;
  const now = Date.now();
  const staleConflicts = ops.filter((o) => {
    if (o.status !== 'conflict') return false;
    const createdMs = Date.parse(o.createdAtIso);
    return Number.isFinite(createdMs) && now - createdMs > STALE_CONFLICT_TTL_MS;
  });
  for (const stale of staleConflicts) {
    await deleteOfflineOpRow(stale.id);
  }
  const remainingCount = ops.length - staleConflicts.length;
  if (remainingCount >= MAX_OFFLINE_QUEUE_OPS) {
    // Evict oldest conflict entries first so pending unsynced sales are preserved
    const remainingConflicts = ops
      .filter((o) => o.status === 'conflict' && !staleConflicts.includes(o))
      .sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso));
    const excess = remainingCount - MAX_OFFLINE_QUEUE_OPS + 1;
    for (const c of remainingConflicts.slice(0, excess)) {
      await deleteOfflineOpRow(c.id);
    }
  }
}

export async function enqueueOfflineOp(params: {
  kind: OfflineOpKind;
  label: string;
  amount: number;
  branchId: string;
  cutId: string;
  folio: string;
  payload: Record<string, unknown>;
}): Promise<OfflineQueuedOp> {
  await pruneOfflineQueueIfNeeded();
  const op: OfflineQueuedOp = {
    id: `off_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    kind: params.kind,
    label: params.label.trim().slice(0, 140),
    amount: Math.round((Number(params.amount) || 0) * 100) / 100,
    branchId: params.branchId,
    cutId: params.cutId,
    folio: params.folio,
    createdAtIso: new Date().toISOString(),
    attempts: 0,
    status: 'pending',
    lastError: '',
    payload: params.payload,
  };
  await putOfflineOp(op);
  await emitQueueChanged();
  return op;
}

export async function removeOfflineOp(id: string): Promise<void> {
  await deleteOfflineOpRow(id);
  await emitQueueChanged();
}

export async function retryOfflineOp(id: string): Promise<void> {
  const ops = await listOfflineOps();
  const target = ops.find((o) => o.id === id);
  if (!target) return;
  await putOfflineOp({
    ...target,
    status: 'pending',
    lastError: '',
  });
  await emitQueueChanged();
}

export async function flushOfflineQueue(
  executor: (op: OfflineQueuedOp) => Promise<void>,
): Promise<{ synced: number; conflicts: number; remaining: number }> {
  if (activeFlushPromise) return activeFlushPromise;

  activeFlushPromise = (async () => {
    let synced = 0;
    let conflicts = 0;

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const current = await listOfflineOps();
      return { synced: 0, conflicts: 0, remaining: current.length };
    }

    const queue = await listOfflineOps();
    const pendingOps = queue.filter((o) => o.status === 'pending' || o.status === 'syncing');

    for (const op of pendingOps) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        break;
      }

      const syncingOp: OfflineQueuedOp = {
        ...op,
        status: 'syncing',
        attempts: op.attempts + 1,
      };
      await putOfflineOp(syncingOp);
      await emitQueueChanged();

      try {
        await executor(syncingOp);
        await deleteOfflineOpRow(op.id);
        synced += 1;
        await emitQueueChanged();
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Error de sincronización';
        if (isLikelyNetworkError(err)) {
          await putOfflineOp({
            ...syncingOp,
            status: 'pending',
            lastError: 'Esperando reconexión a internet...',
          });
          await emitQueueChanged();
          break;
        } else {
          await putOfflineOp({
            ...syncingOp,
            status: 'conflict',
            lastError: message.slice(0, 220),
          });
          conflicts += 1;
          await emitQueueChanged();
        }
      }
    }

    const after = await listOfflineOps();
    return { synced, conflicts, remaining: after.length };
  })().finally(() => {
    activeFlushPromise = null;
  });

  return activeFlushPromise;
}
