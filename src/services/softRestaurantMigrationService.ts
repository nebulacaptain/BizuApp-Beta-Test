import {
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  LIMITS,
  type ActivePaymentMethod,
  type Branch,
  type DailyCut,
  type PosOrderItemSnapshot,
  type PosOrderMetadata,
} from '../types/bizu';
import { generateSafeId, roundMoney } from '../utils/calculations';
import { sanitizeText } from '../utils/media';
import type {
  SoftRestaurantCustomerPreviewRow,
  SoftRestaurantExpensePreviewRow,
  SoftRestaurantSalePreviewRow,
  SoftRestaurantSupplierPreviewRow,
} from '../utils/softRestaurantImport';

export interface MigrationProgress {
  done: number;
  total: number;
  message: string;
}

export interface SalesMigrationResult {
  createdCuts: number;
  reusedCuts: number;
  createdOrders: number;
  skippedDuplicates: number;
  totalAmount: number;
}

export interface ExpensesMigrationResult {
  createdCuts: number;
  reusedCuts: number;
  createdExpenses: number;
  skippedDuplicates: number;
  totalAmount: number;
}

export interface EntityMigrationResult {
  created: number;
  updated: number;
}

function getTodayIsoLocal(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatClosedAtStamp(): string {
  const now = new Date();
  return `${now.toLocaleDateString('es-MX')} ${now.toLocaleTimeString('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })}`.slice(0, 40);
}

function serializeOrderMetadataSafely(params: {
  items: PosOrderItemSnapshot[];
  totalAmount: number;
  paymentMethod: ActivePaymentMethod;
  paymentDetail: string;
  accountName: string;
}): string | undefined {
  if (!params.items || params.items.length === 0) return undefined;
  const trimmed: PosOrderItemSnapshot[] = [];
  const buildMeta = (list: PosOrderItemSnapshot[]): PosOrderMetadata => ({
    items: list,
    subtotal: params.totalAmount,
    discountType: 'none',
    discountValue: 0,
    discountAmount: 0,
    total: params.totalAmount,
    paymentBreakdown: [
      {
        method: params.paymentMethod,
        ...(params.paymentDetail ? { detail: params.paymentDetail } : {}),
        amount: params.totalAmount,
      },
    ],
    cashTendered: params.paymentMethod === 'efectivo' ? params.totalAmount : 0,
    changeDue: 0,
    ...(params.accountName ? { accountName: params.accountName } : {}),
  });

  for (const item of params.items) {
    const cleanItem: PosOrderItemSnapshot = {
      productId: String(item.productId || 'sr_item').slice(0, 64),
      sku: sanitizeText(item.sku || '', LIMITS.SKU_MAX),
      name: sanitizeText(item.name, LIMITS.PRODUCT_NAME_MAX) || 'Producto',
      category: sanitizeText(item.category || 'General', LIMITS.PRODUCT_CATEGORY_MAX) || 'General',
      qty: Math.max(0.01, Math.min(9999, roundMoney(item.qty || 1))),
      unitPrice: Math.max(0, Math.min(LIMITS.MAX_AMOUNT, roundMoney(item.unitPrice || 0))),
      ...(item.unitCost !== undefined
        ? { unitCost: Math.max(0, Math.min(LIMITS.MAX_PRODUCT_PRICE, roundMoney(item.unitCost))) }
        : {}),
      lineTotal: Math.max(0, Math.min(LIMITS.MAX_AMOUNT, roundMoney(item.lineTotal || 0))),
    };
    const nextJson = JSON.stringify(buildMeta([...trimmed, cleanItem]));
    if (nextJson.length > LIMITS.POS_ITEMS_JSON_MAX - 100) break;
    trimmed.push(cleanItem);
  }
  return trimmed.length > 0 ? JSON.stringify(buildMeta(trimmed)) : undefined;
}

async function fetchBranchCutsByDate(
  uid: string,
  branchId: string,
): Promise<Map<string, DailyCut>> {
  const snap = await getDocs(
    query(collection(db, 'dailyCuts'), where('ownerId', '==', uid)),
  );
  const map = new Map<string, DailyCut>();
  for (const d of snap.docs) {
    const data = d.data() as Omit<DailyCut, 'id'>;
    if (data.branchId !== branchId) continue;
    // Prefer an existing cut for that date (open cut first if multiple exist)
    const existing = map.get(data.date);
    if (!existing || (existing.status === 'cerrado' && data.status === 'abierto')) {
      map.set(data.date, { id: d.id, ...data });
    }
  }
  return map;
}

async function ensureWritableCutForDate(params: {
  uid: string;
  branch: Branch;
  date: string;
  defaultManager: string;
  existingCutsByDate: Map<string, DailyCut>;
}): Promise<{ cutId: string; created: boolean; wasClosed: boolean; existingObservations: string }> {
  const existing = params.existingCutsByDate.get(params.date);
  if (existing) {
    const wasClosed = existing.status === 'cerrado';
    if (wasClosed) {
      try {
        await updateDoc(doc(db, 'dailyCuts', existing.id), {
          status: 'abierto',
          closedBy: '',
          closedAt: '',
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `dailyCuts/${existing.id}`);
      }
    }
    return {
      cutId: existing.id,
      created: false,
      wasClosed,
      existingObservations: existing.observations || '',
    };
  }

  const cutId = generateSafeId('cut');
  const cleanManager = sanitizeText(params.defaultManager || 'Migración Soft Restaurant', LIMITS.NAME_MAX);
  const cleanBranchName = sanitizeText(params.branch.name, LIMITS.NAME_MAX) || 'Sucursal';
  try {
    await setDoc(doc(db, 'dailyCuts', cutId), {
      ownerId: params.uid,
      date: params.date,
      branchId: params.branch.id,
      branchName: cleanBranchName,
      shift1Manager: cleanManager,
      shift2Manager: cleanManager,
      shift1OpeningFund: 0,
      shift2OpeningFund: 0,
      shift1ActualCash: 0,
      shift2ActualCash: 0,
      shift1Counted: false,
      shift2Counted: false,
      observations: 'Corte histórico importado desde Soft Restaurant.',
      status: 'abierto',
      closedBy: '',
      closedAt: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `dailyCuts/${cutId}`);
  }

  params.existingCutsByDate.set(params.date, {
    id: cutId,
    ownerId: params.uid,
    date: params.date,
    branchId: params.branch.id,
    branchName: cleanBranchName,
    shift1Manager: cleanManager,
    shift2Manager: cleanManager,
    shift1OpeningFund: 0,
    shift2OpeningFund: 0,
    shift1ActualCash: 0,
    shift2ActualCash: 0,
    shift1Counted: false,
    shift2Counted: false,
    observations: 'Corte histórico importado desde Soft Restaurant.',
    status: 'abierto',
    closedBy: '',
    closedAt: '',
  });

  return {
    cutId,
    created: true,
    wasClosed: false,
    existingObservations: 'Corte histórico importado desde Soft Restaurant.',
  };
}

/**
 * Imports historical sales from Soft Restaurant directly into Firestore:
 * - Groups sales by YYYY-MM-DD
 * - Creates or reuses the branch's DailyCut for each date
 * - Deduplicates against existing orders in Firestore by folio
 * - Writes orders (with posItemsJson so product stats & reports work immediately)
 * - Optionally closes historical past-date cuts cleanly
 */
export async function importSoftRestaurantSalesToFirestore(params: {
  uid: string;
  branch: Branch;
  rows: SoftRestaurantSalePreviewRow[];
  defaultManager: string;
  closeHistoricalCuts: boolean;
  onProgress?: (p: MigrationProgress) => void;
}): Promise<SalesMigrationResult> {
  const actionable = params.rows.filter((r) => r.status === 'new');
  if (actionable.length === 0) {
    return { createdCuts: 0, reusedCuts: 0, createdOrders: 0, skippedDuplicates: 0, totalAmount: 0 };
  }

  const byDate = new Map<string, SoftRestaurantSalePreviewRow[]>();
  for (const row of actionable) {
    const list = byDate.get(row.date);
    if (list) list.push(row);
    else byDate.set(row.date, [row]);
  }

  const datesSorted = Array.from(byDate.keys()).sort((a, b) => a.localeCompare(b));
  params.onProgress?.({
    done: 0,
    total: actionable.length,
    message: 'Consultando cortes existentes en la base de datos...',
  });

  const existingCutsByDate = await fetchBranchCutsByDate(params.uid, params.branch.id);
  const todayIso = getTodayIsoLocal();

  let createdCuts = 0;
  let reusedCuts = 0;
  let createdOrders = 0;
  let skippedDuplicates = 0;
  let totalAmount = 0;
  let processed = 0;

  for (const date of datesSorted) {
    const dayRows = byDate.get(date) ?? [];
    params.onProgress?.({
      done: processed,
      total: actionable.length,
      message: `Importando día ${date} (${dayRows.length} ventas)...`,
    });

    const { cutId, created, wasClosed, existingObservations } = await ensureWritableCutForDate({
      uid: params.uid,
      branch: params.branch,
      date,
      defaultManager: params.defaultManager,
      existingCutsByDate,
    });

    if (created) createdCuts += 1;
    else reusedCuts += 1;

    // Fetch existing folios on this cut to guarantee idempotency / zero duplicate imports
    const existingOrdersSnap = await getDocs(
      query(collection(db, 'dailyCuts', cutId, 'orders'), where('ownerId', '==', params.uid)),
    );
    const existingFolios = new Set<string>();
    for (const d of existingOrdersSnap.docs) {
      const f = String((d.data() as { folio?: string }).folio ?? '').toUpperCase();
      if (f) existingFolios.add(f);
    }

    const toInsert = dayRows.filter((r) => {
      const cleanFolio = r.folio.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 32) || 'SR-001';
      if (existingFolios.has(cleanFolio)) {
        skippedDuplicates += 1;
        return false;
      }
      existingFolios.add(cleanFolio);
      return true;
    });

    const CHUNK = 300;
    for (let i = 0; i < toInsert.length; i += CHUNK) {
      const chunk = toInsert.slice(i, i + CHUNK);
      const batch = writeBatch(db);
      for (const row of chunk) {
        const orderId = generateSafeId('ord');
        const cleanFolio =
          row.folio.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 32) || 'SR-001';
        const cleanTime = /^\d{2}:\d{2}$/.test(row.time) ? row.time : '12:00';
        const cleanAmount = Math.max(0.01, Math.min(LIMITS.MAX_AMOUNT, roundMoney(row.amount)));
        const cleanDesc = sanitizeText(row.description, LIMITS.DESCRIPTION_MAX);
        const cleanDetail =
          row.paymentMethod === 'otro'
            ? sanitizeText(row.paymentDetail, LIMITS.PAYMENT_DETAIL_MAX)
            : '';
        const cleanAccount = sanitizeText(row.accountName, LIMITS.ACCOUNT_NAME_MAX);
        const posItemsJson = serializeOrderMetadataSafely({
          items: row.items,
          totalAmount: cleanAmount,
          paymentMethod: row.paymentMethod,
          paymentDetail: cleanDetail,
          accountName: cleanAccount,
        });

        const payload: Record<string, unknown> = {
          ownerId: params.uid,
          cutId,
          folio: cleanFolio,
          shift: row.shift === '2' ? '2' : '1',
          time: cleanTime,
          description: cleanDesc,
          paymentMethod: row.paymentMethod,
          paymentDetail: cleanDetail,
          amount: cleanAmount,
          createdAt: serverTimestamp(),
        };
        if (posItemsJson) {
          payload.posItemsJson = posItemsJson;
        }
        if (cleanAccount) {
          payload.accountName = cleanAccount;
        }

        batch.set(doc(db, 'dailyCuts', cutId, 'orders', orderId), payload);
        createdOrders += 1;
        totalAmount = roundMoney(totalAmount + cleanAmount);
      }

      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `dailyCuts/${cutId}/orders`);
      }
      processed += chunk.length;
      params.onProgress?.({
        done: processed,
        total: actionable.length,
        message: `Guardadas ${createdOrders} ventas (${date})...`,
      });
    }

    // Re-close historical past cuts if requested or if the existing cut was previously closed
    const shouldClose = wasClosed || (params.closeHistoricalCuts && date < todayIso);
    if (shouldClose) {
      try {
        await updateDoc(doc(db, 'dailyCuts', cutId), {
          status: 'cerrado',
          closedBy: 'Migración Soft Restaurant',
          closedAt: formatClosedAtStamp(),
          observations: sanitizeText(
            existingObservations || 'Corte histórico importado desde Soft Restaurant.',
            LIMITS.OBSERVATIONS_MAX,
          ),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `dailyCuts/${cutId}`);
      }
    }
  }

  params.onProgress?.({
    done: actionable.length,
    total: actionable.length,
    message: 'Importación de ventas completada.',
  });

  return {
    createdCuts,
    reusedCuts,
    createdOrders,
    skippedDuplicates,
    totalAmount,
  };
}

/**
 * Imports historical expenses/purchases from Soft Restaurant into dailyCuts/{cutId}/expenses.
 */
export async function importSoftRestaurantExpensesToFirestore(params: {
  uid: string;
  branch: Branch;
  rows: SoftRestaurantExpensePreviewRow[];
  defaultManager: string;
  closeHistoricalCuts: boolean;
  onProgress?: (p: MigrationProgress) => void;
}): Promise<ExpensesMigrationResult> {
  const actionable = params.rows.filter((r) => r.status === 'new');
  if (actionable.length === 0) {
    return { createdCuts: 0, reusedCuts: 0, createdExpenses: 0, skippedDuplicates: 0, totalAmount: 0 };
  }

  const byDate = new Map<string, SoftRestaurantExpensePreviewRow[]>();
  for (const row of actionable) {
    const list = byDate.get(row.date);
    if (list) list.push(row);
    else byDate.set(row.date, [row]);
  }

  const datesSorted = Array.from(byDate.keys()).sort((a, b) => a.localeCompare(b));
  const existingCutsByDate = await fetchBranchCutsByDate(params.uid, params.branch.id);
  const todayIso = getTodayIsoLocal();

  let createdCuts = 0;
  let reusedCuts = 0;
  let createdExpenses = 0;
  let skippedDuplicates = 0;
  let totalAmount = 0;
  let processed = 0;

  for (const date of datesSorted) {
    const dayRows = byDate.get(date) ?? [];
    params.onProgress?.({
      done: processed,
      total: actionable.length,
      message: `Importando gastos del ${date} (${dayRows.length})...`,
    });

    const { cutId, created, wasClosed, existingObservations } = await ensureWritableCutForDate({
      uid: params.uid,
      branch: params.branch,
      date,
      defaultManager: params.defaultManager,
      existingCutsByDate,
    });

    if (created) createdCuts += 1;
    else reusedCuts += 1;

    const existingExpSnap = await getDocs(
      query(collection(db, 'dailyCuts', cutId, 'expenses'), where('ownerId', '==', params.uid)),
    );
    const existingFolios = new Set<string>();
    for (const d of existingExpSnap.docs) {
      const f = String((d.data() as { folio?: string }).folio ?? '').toUpperCase();
      if (f) existingFolios.add(f);
    }

    const toInsert = dayRows.filter((r) => {
      const cleanFolio = r.folio.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 32) || 'GTO-001';
      if (existingFolios.has(cleanFolio)) {
        skippedDuplicates += 1;
        return false;
      }
      existingFolios.add(cleanFolio);
      return true;
    });

    const CHUNK = 300;
    for (let i = 0; i < toInsert.length; i += CHUNK) {
      const chunk = toInsert.slice(i, i + CHUNK);
      const batch = writeBatch(db);
      for (const row of chunk) {
        const expId = generateSafeId('exp');
        const cleanFolio =
          row.folio.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 32) || 'GTO-001';
        const cleanTime = /^\d{2}:\d{2}$/.test(row.time) ? row.time : '12:00';
        const cleanAmount = Math.max(0.01, Math.min(LIMITS.MAX_AMOUNT, roundMoney(row.amount)));
        const cleanConcept = sanitizeText(row.concept, LIMITS.CONCEPT_MAX) || 'Gasto Soft Restaurant';
        const cleanCategory = sanitizeText(row.category, LIMITS.CATEGORY_MAX) || 'Insumos / Compras';
        const cleanManager = sanitizeText(row.managerName || params.defaultManager, LIMITS.NAME_MAX) || 'Caja';
        const cleanNote = sanitizeText(row.receiptNote, LIMITS.RECEIPT_NOTE_MAX);

        batch.set(doc(db, 'dailyCuts', cutId, 'expenses', expId), {
          ownerId: params.uid,
          cutId,
          folio: cleanFolio,
          shift: row.shift === '2' ? '2' : '1',
          managerName: cleanManager,
          time: cleanTime,
          concept: cleanConcept,
          category: cleanCategory,
          amount: cleanAmount,
          receiptType: cleanNote ? 'nota' : 'ninguno',
          receiptNote: cleanNote,
          receiptFileName: '',
          receiptMimeType: '',
          hasAttachment: false,
          createdAt: serverTimestamp(),
        });
        createdExpenses += 1;
        totalAmount = roundMoney(totalAmount + cleanAmount);
      }

      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `dailyCuts/${cutId}/expenses`);
      }
      processed += chunk.length;
    }

    const shouldClose = wasClosed || (params.closeHistoricalCuts && date < todayIso);
    if (shouldClose) {
      try {
        await updateDoc(doc(db, 'dailyCuts', cutId), {
          status: 'cerrado',
          closedBy: 'Migración Soft Restaurant',
          closedAt: formatClosedAtStamp(),
          observations: sanitizeText(
            existingObservations || 'Corte histórico importado desde Soft Restaurant.',
            LIMITS.OBSERVATIONS_MAX,
          ),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `dailyCuts/${cutId}`);
      }
    }
  }

  return {
    createdCuts,
    reusedCuts,
    createdExpenses,
    skippedDuplicates,
    totalAmount,
  };
}

/**
 * Batch upserts imported Soft Restaurant customers into Firestore.
 */
export async function importSoftRestaurantCustomersToFirestore(params: {
  uid: string;
  branchId: string;
  rows: SoftRestaurantCustomerPreviewRow[];
  onProgress?: (p: MigrationProgress) => void;
}): Promise<EntityMigrationResult> {
  const actionable = params.rows.filter((r) => r.status === 'new' || r.status === 'update');
  const cleanBranchId = /^[a-zA-Z0-9_-]{1,128}$/.test(params.branchId) ? params.branchId : 'all';
  let created = 0;
  let updated = 0;
  const CHUNK = 300;

  for (let i = 0; i < actionable.length; i += CHUNK) {
    const chunk = actionable.slice(i, i + CHUNK);
    const batch = writeBatch(db);

    for (const row of chunk) {
      const cleanName = sanitizeText(row.name, LIMITS.NAME_MAX);
      if (!cleanName) continue;
      const cleanPhone = sanitizeText(row.phone, LIMITS.PHONE_MAX);
      const cleanRef = sanitizeText(row.reference, LIMITS.CUSTOMER_REF_MAX);
      const cleanNotes = sanitizeText(row.notes, LIMITS.CUSTOMER_NOTES_MAX);
      const cleanVisits = Math.max(0, Math.min(1000000, Math.round(row.visitsCount || 0)));
      const cleanSpent = Math.max(0, Math.min(100000000, roundMoney(row.totalSpent || 0)));

      if (row.status === 'update' && row.matchedCustomer) {
        batch.update(doc(db, 'customers', row.matchedCustomer.id), {
          branchId: cleanBranchId,
          name: cleanName,
          phone: cleanPhone,
          reference: cleanRef,
          notes: cleanNotes,
          visitsCount: cleanVisits,
          totalSpent: cleanSpent,
          active: true,
          updatedAt: serverTimestamp(),
        });
        updated += 1;
      } else {
        const id = generateSafeId('cli');
        batch.set(doc(db, 'customers', id), {
          ownerId: params.uid,
          branchId: cleanBranchId,
          name: cleanName,
          phone: cleanPhone,
          reference: cleanRef,
          notes: cleanNotes,
          visitsCount: cleanVisits,
          totalSpent: cleanSpent,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        created += 1;
      }
    }

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'customers');
    }

    params.onProgress?.({
      done: Math.min(actionable.length, i + chunk.length),
      total: actionable.length,
      message: `Guardando clientes (${Math.min(actionable.length, i + chunk.length)}/${actionable.length})...`,
    });
  }

  return { created, updated };
}

/**
 * Batch upserts imported Soft Restaurant suppliers into Firestore.
 */
export async function importSoftRestaurantSuppliersToFirestore(params: {
  uid: string;
  branchId: string;
  rows: SoftRestaurantSupplierPreviewRow[];
  onProgress?: (p: MigrationProgress) => void;
}): Promise<EntityMigrationResult> {
  const actionable = params.rows.filter((r) => r.status === 'new' || r.status === 'update');
  const cleanBranchId = /^[a-zA-Z0-9_-]{1,128}$/.test(params.branchId) ? params.branchId : 'all';
  let created = 0;
  let updated = 0;
  const CHUNK = 300;

  for (let i = 0; i < actionable.length; i += CHUNK) {
    const chunk = actionable.slice(i, i + CHUNK);
    const batch = writeBatch(db);

    for (const row of chunk) {
      const cleanName = sanitizeText(row.name, LIMITS.NAME_MAX);
      if (!cleanName) continue;
      const cleanContact = sanitizeText(row.contactName, LIMITS.NAME_MAX);
      const cleanPhone = sanitizeText(row.phone, LIMITS.PHONE_MAX);
      const cleanEmail = sanitizeText(row.email, LIMITS.QUOTE_EMAIL_MAX);
      const cleanCategory = sanitizeText(row.category, LIMITS.PRODUCT_CATEGORY_MAX);
      const cleanRfc = sanitizeText(row.rfc, LIMITS.RFC_MAX).toUpperCase();
      const cleanNotes = sanitizeText(row.notes, LIMITS.CUSTOMER_NOTES_MAX);

      if (row.status === 'update' && row.matchedSupplier) {
        batch.update(doc(db, 'suppliers', row.matchedSupplier.id), {
          branchId: cleanBranchId,
          name: cleanName,
          contactName: cleanContact,
          phone: cleanPhone,
          email: cleanEmail,
          category: cleanCategory,
          rfc: cleanRfc,
          notes: cleanNotes,
          active: true,
          updatedAt: serverTimestamp(),
        });
        updated += 1;
      } else {
        const id = generateSafeId('prv');
        batch.set(doc(db, 'suppliers', id), {
          ownerId: params.uid,
          branchId: cleanBranchId,
          name: cleanName,
          contactName: cleanContact,
          phone: cleanPhone,
          email: cleanEmail,
          category: cleanCategory,
          rfc: cleanRfc,
          notes: cleanNotes,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        created += 1;
      }
    }

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'suppliers');
    }

    params.onProgress?.({
      done: Math.min(actionable.length, i + chunk.length),
      total: actionable.length,
      message: `Guardando proveedores (${Math.min(actionable.length, i + chunk.length)}/${actionable.length})...`,
    });
  }

  return { created, updated };
}
