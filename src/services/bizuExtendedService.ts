import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  LIMITS,
  parseProductRecipe,
  type AttendanceRecord,
  type CustomerRecord,
  type Employee,
  type LiveEventCategory,
  type LiveEventKind,
  type OperatorRole,
  type Product,
  type PromotionRecord,
  type PromotionType,
  type PurchaseOrderItemSnapshot,
  type PurchaseOrderRecord,
  type PurchaseOrderStatus,
  type RecipeIngredientItem,
  type RefundItemSnapshot,
  type RefundMethod,
  type ShiftId,
  type TipCommissionType,
} from '../types/bizu';
import { getRuntimeDeviceLabel } from '../utils/appUpdater';
import {
  generateSafeId,
  getCurrentHHMM,
  roundMoney,
  sanitizeHHMM,
  sanitizeIsoDate,
  splitAmountExactCents,
} from '../utils/calculations';
import { hashBranchPasscode } from '../utils/crypto';
import {
  serializeRolePermissionsPayload,
  type SecuritySettingsRecord,
} from '../utils/securityPermissions';

function sanitizeText(input: string | undefined | null, maxLen: number): string {
  return String(input ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function cleanBranchIdOrAll(branchId: string): string {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(branchId) ? branchId : 'all';
}

const cleanIsoDate = sanitizeIsoDate;
const cleanHHMM = sanitizeHHMM;

// =============================================================================
// 1. PROMOTIONS & LOYALTY
// =============================================================================

export async function createPromotion(
  uid: string,
  params: {
    branchId: string;
    name: string;
    type: PromotionType;
    discountPercent?: number;
    fixedAmount?: number;
    minQty?: number;
    categoryFilter?: string;
    startHour?: string;
    endHour?: string;
    active?: boolean;
    notes?: string;
  },
): Promise<string> {
  const id = generateSafeId('prm');
  const path = `promotions/${id}`;
  const cleanName = sanitizeText(params.name, 80);
  if (!cleanName) throw new Error('Escribe el nombre de la promoción.');

  const startHour = params.startHour ? cleanHHMM(params.startHour, '') : '';
  const endHour = params.endHour ? cleanHHMM(params.endHour, '') : '';

  try {
    await setDoc(doc(db, 'promotions', id), {
      ownerId: uid,
      branchId: cleanBranchIdOrAll(params.branchId),
      name: cleanName,
      type: params.type,
      discountPercent: Math.min(100, Math.max(0, roundMoney(params.discountPercent ?? 0))),
      fixedAmount: Math.min(100000, Math.max(0, roundMoney(params.fixedAmount ?? 0))),
      minQty: Math.min(100, Math.max(1, Math.round(params.minQty ?? 1))),
      categoryFilter: sanitizeText(params.categoryFilter ?? '', 50),
      startHour,
      endHour,
      active: params.active ?? true,
      notes: sanitizeText(params.notes ?? '', 200),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePromotion(
  promo: PromotionRecord,
  updates: Partial<{
    branchId: string;
    name: string;
    type: PromotionType;
    discountPercent: number;
    fixedAmount: number;
    minQty: number;
    categoryFilter: string;
    startHour: string;
    endHour: string;
    active: boolean;
    notes: string;
  }>,
): Promise<void> {
  const path = `promotions/${promo.id}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.branchId !== undefined) payload.branchId = cleanBranchIdOrAll(updates.branchId);
  if (updates.name !== undefined) {
    const clean = sanitizeText(updates.name, 80);
    if (!clean) throw new Error('El nombre de la promoción es obligatorio.');
    payload.name = clean;
  }
  if (updates.type !== undefined) payload.type = updates.type;
  if (updates.discountPercent !== undefined) {
    payload.discountPercent = Math.min(100, Math.max(0, roundMoney(updates.discountPercent)));
  }
  if (updates.fixedAmount !== undefined) {
    payload.fixedAmount = Math.min(100000, Math.max(0, roundMoney(updates.fixedAmount)));
  }
  if (updates.minQty !== undefined) {
    payload.minQty = Math.min(100, Math.max(1, Math.round(updates.minQty)));
  }
  if (updates.categoryFilter !== undefined) {
    payload.categoryFilter = sanitizeText(updates.categoryFilter, 50);
  }
  if (updates.startHour !== undefined) {
    payload.startHour = cleanHHMM(updates.startHour, '');
  }
  if (updates.endHour !== undefined) {
    payload.endHour = cleanHHMM(updates.endHour, '');
  }
  if (updates.active !== undefined) payload.active = Boolean(updates.active);
  if (updates.notes !== undefined) payload.notes = sanitizeText(updates.notes, 200);

  try {
    await updateDoc(doc(db, 'promotions', promo.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePromotion(promotionId: string): Promise<void> {
  const path = `promotions/${promotionId}`;
  try {
    await deleteDoc(doc(db, 'promotions', promotionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adjustCustomerLoyaltyAndCredit(
  customer: CustomerRecord,
  deltas: {
    pointsDelta?: number;
    storeCreditDelta?: number;
  },
): Promise<{ nextPoints: number; nextStoreCredit: number }> {
  const path = `customers/${customer.id}`;
  const pointsDelta = Number.isFinite(deltas.pointsDelta) ? Number(deltas.pointsDelta) : 0;
  const creditDelta = Number.isFinite(deltas.storeCreditDelta) ? Number(deltas.storeCreditDelta) : 0;

  try {
    return await runTransaction(db, async (tx) => {
      const ref = doc(db, 'customers', customer.id);
      const snap = await tx.get(ref);
      const live = snap.exists() ? (snap.data() as Partial<CustomerRecord>) : customer;
      const currentPoints =
        typeof live.loyaltyPoints === 'number' && Number.isFinite(live.loyaltyPoints)
          ? live.loyaltyPoints
          : 0;
      const currentCredit =
        typeof live.storeCreditBalance === 'number' && Number.isFinite(live.storeCreditBalance)
          ? live.storeCreditBalance
          : 0;

      const nextPoints = Math.min(1000000, Math.max(0, roundMoney(currentPoints + pointsDelta)));
      const nextStoreCredit = Math.min(10000000, Math.max(0, roundMoney(currentCredit + creditDelta)));

      tx.update(ref, {
        loyaltyPoints: nextPoints,
        storeCreditBalance: nextStoreCredit,
        updatedAt: serverTimestamp(),
      });
      return { nextPoints, nextStoreCredit };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// =============================================================================
// 2. PARTIAL REFUNDS & STORE CREDIT WITH STOCK RESTORATION
// =============================================================================

export async function createRefundWithEffects(
  uid: string,
  params: {
    branchId: string;
    cutId: string;
    cutIsOpen: boolean;
    shift: ShiftId;
    orderId: string;
    orderFolio: string;
    folio: string;
    date: string;
    time: string;
    customer?: CustomerRecord | null;
    customerName?: string;
    refundMethod: RefundMethod;
    items: RefundItemSnapshot[];
    restoreStock: boolean;
    products: Product[];
    reason: string;
    operatorName: string;
    operatorRole: OperatorRole;
  },
): Promise<{ refundId: string; amount: number }> {
  if (!params.items || params.items.length === 0) {
    throw new Error('Selecciona al menos un artículo para devolver.');
  }
  const cleanReason = sanitizeText(params.reason, 180);
  if (!cleanReason) throw new Error('Escribe el motivo de la devolución.');

  const cleanItems: RefundItemSnapshot[] = params.items
    .filter((i) => i.qty > 0 && i.lineTotal >= 0)
    .map((i) => ({
      ...(i.productId ? { productId: i.productId.slice(0, 128) } : {}),
      name: sanitizeText(i.name, 90) || 'Artículo',
      qty: Math.max(0.01, roundMoney(i.qty)),
      unitPrice: Math.max(0, roundMoney(i.unitPrice)),
      lineTotal: Math.max(0, roundMoney(i.lineTotal)),
    }));
  const totalAmount = Math.min(
    1000000,
    roundMoney(cleanItems.reduce((sum, item) => sum + item.lineTotal, 0)),
  );
  if (totalAmount < 0.01) {
    throw new Error('El monto a devolver debe ser mayor a $0.00.');
  }

  const itemsJson = JSON.stringify(cleanItems);
  if (itemsJson.length > 6000) {
    throw new Error('Demasiados artículos en una sola devolución.');
  }

  const refundId = generateSafeId('dev');
  const cleanBranchId = cleanBranchIdOrAll(params.branchId);
  const cleanDate = cleanIsoDate(params.date);
  const cleanTime = cleanHHMM(params.time);
  const cleanFolio =
    params.folio
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '')
      .slice(0, 32) || 'DEV-001';
  const cleanOperator = sanitizeText(params.operatorName || 'Operador', LIMITS.NAME_MAX) || 'Operador';

  // Prepare stock restoration entries (<= 6 products in initial atomic tx, <= 8 in follow-up txs)
  const initialStockEntries: { prod: Product; cleanDelta: number }[] = [];
  const overflowStockEntries: { prod: Product; cleanDelta: number }[] = [];
  if (params.restoreStock) {
    const qtyByProd = new Map<string, number>();
    for (const item of cleanItems) {
      if (!item.productId) continue;
      qtyByProd.set(item.productId, (qtyByProd.get(item.productId) ?? 0) + item.qty);
    }
    for (const [productId, qty] of qtyByProd.entries()) {
      const prod = params.products.find((p) => p.id === productId);
      if (!prod || !prod.trackStock) continue;
      const cleanDelta = roundMoney(qty);
      if (cleanDelta < 0.01) continue;
      if (initialStockEntries.length < 6) {
        initialStockEntries.push({ prod, cleanDelta });
      } else {
        overflowStockEntries.push({ prod, cleanDelta });
      }
    }
  }

  try {
    await runTransaction(db, async (tx) => {
      // Firestore rule: read all documents before any writes
      const productSnaps = await Promise.all(
        initialStockEntries.map(({ prod }) => tx.get(doc(db, 'products', prod.id))),
      );
      const customerRef =
        params.refundMethod === 'saldo_favor' && params.customer
          ? doc(db, 'customers', params.customer.id)
          : null;
      const customerSnap = customerRef ? await tx.get(customerRef) : null;

      // 1. Refund document
      tx.set(doc(db, 'refunds', refundId), {
        ownerId: uid,
        branchId: cleanBranchId,
        cutId: sanitizeText(params.cutId, 128),
        orderId: sanitizeText(params.orderId, 128),
        orderFolio: sanitizeText(params.orderFolio, 32),
        folio: cleanFolio,
        date: cleanDate,
        time: cleanTime,
        customerId: params.customer?.id ?? '',
        customerName: sanitizeText(params.customer?.name ?? params.customerName ?? '', LIMITS.NAME_MAX),
        refundMethod: params.refundMethod,
        amount: totalAmount,
        itemsJson,
        restoredStock: Boolean(params.restoreStock),
        reason: cleanReason,
        operatorName: cleanOperator,
        createdAt: serverTimestamp(),
      });

      // 2. Restore initial stock & write Kardex entry
      initialStockEntries.forEach(({ prod, cleanDelta }, idx) => {
        const snap = productSnaps[idx];
        if (!snap.exists()) return;
        const liveData = snap.data() as Partial<Product>;
        const prevStock =
          typeof liveData.stock === 'number' && Number.isFinite(liveData.stock)
            ? roundMoney(liveData.stock)
            : typeof prod.stock === 'number' && Number.isFinite(prod.stock)
              ? roundMoney(prod.stock)
              : 0;
        const nextStock = Math.max(-100000, Math.min(LIMITS.MAX_STOCK, roundMoney(prevStock + cleanDelta)));
        tx.update(doc(db, 'products', prod.id), {
          stock: nextStock,
          updatedAt: serverTimestamp(),
        });
        const movId = generateSafeId('kdx');
        const cleanUnitCost = Math.max(0, Math.min(LIMITS.MAX_PRODUCT_PRICE, roundMoney(prod.cost ?? 0)));
        tx.set(doc(db, 'inventoryMovements', movId), {
          ownerId: uid,
          branchId: cleanBranchId,
          productId: prod.id,
          productName: prod.name.slice(0, LIMITS.PRODUCT_NAME_MAX),
          type: 'devolucion',
          quantityDelta: cleanDelta,
          previousStock: prevStock,
          newStock: nextStock,
          unitCost: cleanUnitCost,
          totalCost: Math.min(100000000, roundMoney(cleanUnitCost * cleanDelta)),
          supplierId: '',
          supplierName: '',
          reason: `Devolución ${cleanFolio} (Ticket ${params.orderFolio})`.slice(0, LIMITS.CONCEPT_MAX),
          operatorName: cleanOperator,
          date: cleanDate,
          time: cleanTime,
          createdAt: serverTimestamp(),
        });
      });

      // 3. If cash refund and active cut is open, record cash withdrawal so register reconciles
      if (params.refundMethod === 'efectivo' && params.cutId && params.cutIsOpen) {
        const movId = generateSafeId('mov');
        tx.set(doc(db, 'dailyCuts', params.cutId, 'cashMovements', movId), {
          ownerId: uid,
          cutId: params.cutId,
          shift: params.shift,
          type: 'retiro',
          time: cleanTime,
          concept: sanitizeText(`Devolución ${cleanFolio} · Ticket ${params.orderFolio}`, LIMITS.CONCEPT_MAX),
          amount: totalAmount,
          createdAt: serverTimestamp(),
        });
      }

      // 4. If store credit refund and customer selected, add balance to live customer wallet
      if (customerRef && customerSnap?.exists()) {
        const liveCust = customerSnap.data() as Partial<CustomerRecord>;
        const currentCredit =
          typeof liveCust.storeCreditBalance === 'number' && Number.isFinite(liveCust.storeCreditBalance)
            ? liveCust.storeCreditBalance
            : 0;
        tx.update(customerRef, {
          storeCreditBalance: Math.min(10000000, roundMoney(currentCredit + totalAmount)),
          updatedAt: serverTimestamp(),
        });
      }

      // 5. Audit log entry
      const auditId = generateSafeId('aud');
      tx.set(doc(db, 'auditLogs', auditId), {
        ownerId: uid,
        branchId: cleanBranchId,
        date: cleanDate,
        time: cleanTime,
        actorName: cleanOperator,
        actorRole: params.operatorRole,
        authorizedBy: cleanOperator,
        action: 'devolucion_parcial',
        detail: sanitizeText(
          `Devolución ${cleanFolio} de ticket ${params.orderFolio} (${params.refundMethod}): ${cleanReason}`,
          LIMITS.AUDIT_DETAIL_MAX,
        ),
        amount: totalAmount,
        createdAt: serverTimestamp(),
      });
    });

    for (let i = 0; i < overflowStockEntries.length; i += 8) {
      const slice = overflowStockEntries.slice(i, i + 8);
      await runTransaction(db, async (tx) => {
        const snaps = await Promise.all(slice.map(({ prod }) => tx.get(doc(db, 'products', prod.id))));
        slice.forEach(({ prod, cleanDelta }, idx) => {
          const snap = snaps[idx];
          if (!snap.exists()) return;
          const liveData = snap.data() as Partial<Product>;
          const prevStock =
            typeof liveData.stock === 'number' && Number.isFinite(liveData.stock)
              ? roundMoney(liveData.stock)
              : 0;
          const nextStock = Math.max(-100000, Math.min(LIMITS.MAX_STOCK, roundMoney(prevStock + cleanDelta)));
          tx.update(doc(db, 'products', prod.id), {
            stock: nextStock,
            updatedAt: serverTimestamp(),
          });
          const movId = generateSafeId('kdx');
          const cleanUnitCost = Math.max(0, Math.min(LIMITS.MAX_PRODUCT_PRICE, roundMoney(prod.cost ?? 0)));
          tx.set(doc(db, 'inventoryMovements', movId), {
            ownerId: uid,
            branchId: cleanBranchId,
            productId: prod.id,
            productName: prod.name.slice(0, LIMITS.PRODUCT_NAME_MAX),
            type: 'devolucion',
            quantityDelta: cleanDelta,
            previousStock: prevStock,
            newStock: nextStock,
            unitCost: cleanUnitCost,
            totalCost: Math.min(100000000, roundMoney(cleanUnitCost * cleanDelta)),
            supplierId: '',
            supplierName: '',
            reason: `Devolución ${cleanFolio} (Ticket ${params.orderFolio})`.slice(0, LIMITS.CONCEPT_MAX),
            operatorName: cleanOperator,
            date: cleanDate,
            time: cleanTime,
            createdAt: serverTimestamp(),
          });
        });
      });
    }
    return { refundId, amount: totalAmount };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `refunds/${refundId}`);
  }
}

// =============================================================================
// 3. STAFF ATTENDANCE (CLOCK-IN / CLOCK-OUT) & TIPS / COMMISSIONS
// =============================================================================

function computeMinutesBetween(startHHMM: string, endHHMM: string): number {
  const [sh, sm] = startHHMM.split(':').map(Number);
  const [eh, em] = endHHMM.split(':').map(Number);
  if (!Number.isFinite(sh) || !Number.isFinite(sm) || !Number.isFinite(eh) || !Number.isFinite(em)) {
    return 0;
  }
  let diff = eh * 60 + em - (sh * 60 + sm);
  if (diff < 0) diff += 24 * 60; // overnight shift
  return Math.min(1440, Math.max(0, Math.round(diff)));
}

export async function clockInEmployee(
  uid: string,
  params: {
    branchId: string;
    employee: Employee;
    date: string;
    time: string;
    notes?: string;
  },
): Promise<string> {
  const id = generateSafeId('att');
  const path = `attendanceLogs/${id}`;
  try {
    await setDoc(doc(db, 'attendanceLogs', id), {
      ownerId: uid,
      branchId: cleanBranchIdOrAll(params.branchId),
      employeeId: params.employee.id,
      employeeName: sanitizeText(params.employee.name, LIMITS.NAME_MAX) || 'Empleado',
      date: cleanIsoDate(params.date),
      clockInTime: cleanHHMM(params.time),
      clockOutTime: '',
      workedMinutes: 0,
      status: 'en_turno',
      notes: sanitizeText(params.notes ?? '', 160),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function clockOutEmployee(
  record: AttendanceRecord,
  clockOutTime: string,
  notes?: string,
): Promise<{ workedMinutes: number }> {
  const path = `attendanceLogs/${record.id}`;
  const cleanOut = cleanHHMM(clockOutTime);
  const workedMinutes = computeMinutesBetween(record.clockInTime, cleanOut);
  try {
    await updateDoc(doc(db, 'attendanceLogs', record.id), {
      clockOutTime: cleanOut,
      workedMinutes,
      status: 'completado',
      notes: sanitizeText(notes ?? record.notes, 160),
      updatedAt: serverTimestamp(),
    });
    return { workedMinutes };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAttendanceLog(logId: string): Promise<void> {
  const path = `attendanceLogs/${logId}`;
  try {
    await deleteDoc(doc(db, 'attendanceLogs', logId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateEmployeeCommission(
  employeeId: string,
  commissionPercent: number,
): Promise<void> {
  const path = `employees/${employeeId}`;
  const clean = Math.min(100, Math.max(0, roundMoney(commissionPercent)));
  try {
    await updateDoc(doc(db, 'employees', employeeId), {
      commissionPercent: clean,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createTipCommission(
  uid: string,
  params: {
    branchId: string;
    cutId?: string;
    date: string;
    time: string;
    employeeId: string;
    employeeName: string;
    type: TipCommissionType;
    amount: number;
    sourceFolio?: string;
    notes?: string;
  },
): Promise<string> {
  const cleanAmount = Math.min(1000000, Math.max(0, roundMoney(params.amount)));
  if (cleanAmount < 0.01) throw new Error('El monto debe ser mayor a $0.00.');
  const id = generateSafeId('tip');
  const path = `tipCommissions/${id}`;
  try {
    await setDoc(doc(db, 'tipCommissions', id), {
      ownerId: uid,
      branchId: cleanBranchIdOrAll(params.branchId),
      cutId: sanitizeText(params.cutId ?? '', 128),
      date: cleanIsoDate(params.date),
      time: cleanHHMM(params.time),
      employeeId: sanitizeText(params.employeeId, 128),
      employeeName: sanitizeText(params.employeeName || 'Equipo', LIMITS.NAME_MAX) || 'Equipo',
      type: params.type,
      amount: cleanAmount,
      sourceFolio: sanitizeText(params.sourceFolio ?? '', 32),
      notes: sanitizeText(params.notes ?? '', 160),
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function distributeTipPool(
  uid: string,
  params: {
    branchId: string;
    cutId?: string;
    date: string;
    time: string;
    totalPoolAmount: number;
    recipients: { id: string; name: string }[];
    notes?: string;
  },
): Promise<number> {
  if (params.recipients.length === 0) {
    throw new Error('Selecciona al menos un empleado para repartir las propinas.');
  }
  const total = roundMoney(params.totalPoolAmount);
  if (total < 0.01) throw new Error('Ingresa un monto de propinas mayor a $0.00.');

  const shares = splitAmountExactCents(total, params.recipients.length);
  if (shares.length === 0 || (shares[shares.length - 1] ?? 0) < 0.01) {
    throw new Error('El monto por persona es menor a $0.01.');
  }

  const cleanBranchId = cleanBranchIdOrAll(params.branchId);
  const cleanDate = cleanIsoDate(params.date);
  const cleanTime = cleanHHMM(params.time);
  const cleanNotes = sanitizeText(
    params.notes || `Reparto equitativo de bote (${params.recipients.length} personas)`,
    160,
  );

  try {
    const MAX_RECIPIENTS_PER_BATCH = 15;
    for (let i = 0; i < params.recipients.length; i += MAX_RECIPIENTS_PER_BATCH) {
      const batch = writeBatch(db);
      params.recipients.slice(i, i + MAX_RECIPIENTS_PER_BATCH).forEach((emp, offset) => {
        const shareAmount = shares[i + offset] ?? shares[0];
        const id = generateSafeId('tip');
        batch.set(doc(db, 'tipCommissions', id), {
          ownerId: uid,
          branchId: cleanBranchId,
          cutId: sanitizeText(params.cutId ?? '', 128),
          date: cleanDate,
          time: cleanTime,
          employeeId: emp.id,
          employeeName: sanitizeText(emp.name, LIMITS.NAME_MAX) || 'Empleado',
          type: 'propina',
          amount: shareAmount,
          sourceFolio: 'BOTE',
          notes: cleanNotes,
          createdAt: serverTimestamp(),
        });
      });
      await batch.commit();
    }
    return shares[0] ?? 0;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'tipCommissions');
  }
}

export async function deleteTipCommission(entryId: string): Promise<void> {
  const path = `tipCommissions/${entryId}`;
  try {
    await deleteDoc(doc(db, 'tipCommissions', entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =============================================================================
// 4. RECIPES (BOM) & PURCHASE ORDERS TO SUPPLIERS
// =============================================================================

export async function saveProductRecipe(
  productId: string,
  params: {
    isIngredient?: boolean;
    unitLabel?: string;
    recipeItems?: RecipeIngredientItem[];
    computedCost?: number;
  },
): Promise<void> {
  const path = `products/${productId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (params.isIngredient !== undefined) payload.isIngredient = Boolean(params.isIngredient);
  if (params.unitLabel !== undefined) payload.unitLabel = sanitizeText(params.unitLabel, 20) || 'pz';
  if (params.recipeItems !== undefined) {
    const clean = params.recipeItems
      .filter((r) => r.ingredientId && r.qty > 0)
      .slice(0, 25)
      .map((r) => ({
        ingredientId: r.ingredientId.slice(0, 128),
        ingredientName: sanitizeText(r.ingredientName, 90),
        qty: Math.round(r.qty * 1000) / 1000,
        unit: sanitizeText(r.unit || 'pz', 20) || 'pz',
      }));
    const json = JSON.stringify(clean);
    if (json.length > 3000) throw new Error('La receta es demasiado larga.');
    payload.recipeJson = json;
  }
  if (params.computedCost !== undefined && Number.isFinite(params.computedCost)) {
    payload.cost = Math.min(LIMITS.MAX_PRODUCT_PRICE, Math.max(0, roundMoney(params.computedCost)));
  }

  try {
    await updateDoc(doc(db, 'products', productId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Automatically deducts composite recipe ingredients when finished menu items are sold.
 */
export async function deductRecipeIngredientsOnSale(
  products: Product[],
  soldItems: { productId: string; qty: number }[],
  kardexContext: {
    uid: string;
    branchId: string;
    reference: string;
    operatorName: string;
    date: string;
    time: string;
  },
): Promise<{ lowStockAlerts: { name: string; stock: number; minStock: number }[] }> {
  const ingredientUsage = new Map<string, number>();

  for (const sold of soldItems) {
    if (!sold.productId || !Number.isFinite(sold.qty) || sold.qty <= 0) continue;
    const prod = products.find((p) => p.id === sold.productId);
    if (!prod || !prod.recipeJson) continue;
    const recipe = parseProductRecipe(prod.recipeJson);
    for (const ing of recipe) {
      const usedQty = Math.round(ing.qty * sold.qty * 1000) / 1000;
      if (usedQty <= 0) continue;
      ingredientUsage.set(ing.ingredientId, (ingredientUsage.get(ing.ingredientId) ?? 0) + usedQty);
    }
  }

  if (ingredientUsage.size === 0) return { lowStockAlerts: [] };

  const entries: { ingProd: Product; cleanDelta: number }[] = [];
  for (const [ingredientId, usedQty] of ingredientUsage.entries()) {
    const ingProd = products.find((p) => p.id === ingredientId);
    if (!ingProd) continue;
    const cleanDelta = roundMoney(-usedQty);
    if (Math.abs(cleanDelta) < 0.01) continue;
    entries.push({ ingProd, cleanDelta });
  }
  if (entries.length === 0) return { lowStockAlerts: [] };

  const MAX_INGREDIENTS_PER_TX = 8;
  const lowStockAlerts: { name: string; stock: number; minStock: number }[] = [];

  const cleanBranchId = cleanBranchIdOrAll(kardexContext.branchId);
  const cleanDate = cleanIsoDate(kardexContext.date);
  const cleanTime = cleanHHMM(kardexContext.time);

  try {
    for (let i = 0; i < entries.length; i += MAX_INGREDIENTS_PER_TX) {
      const slice = entries.slice(i, i + MAX_INGREDIENTS_PER_TX);
      const sliceAlerts = await runTransaction(db, async (tx) => {
        const snaps = await Promise.all(
          slice.map(({ ingProd }) => tx.get(doc(db, 'products', ingProd.id))),
        );
        const pendingAlerts: { name: string; stock: number; minStock: number }[] = [];

        slice.forEach(({ ingProd, cleanDelta }, idx) => {
          const snap = snaps[idx];
          if (!snap.exists()) return;
          const liveData = snap.data() as Partial<Product>;
          const prevStock =
            typeof liveData.stock === 'number' && Number.isFinite(liveData.stock)
              ? roundMoney(liveData.stock)
              : typeof ingProd.stock === 'number' && Number.isFinite(ingProd.stock)
                ? roundMoney(ingProd.stock)
                : 0;
          const nextStock = Math.max(
            -100000,
            Math.min(LIMITS.MAX_STOCK, roundMoney(prevStock + cleanDelta)),
          );

          tx.update(doc(db, 'products', ingProd.id), {
            stock: nextStock,
            updatedAt: serverTimestamp(),
          });

          const movId = generateSafeId('kdx');
          const rawCost =
            typeof liveData.cost === 'number' && Number.isFinite(liveData.cost)
              ? liveData.cost
              : ingProd.cost ?? 0;
          const unitCost = Math.max(0, Math.min(LIMITS.MAX_PRODUCT_PRICE, roundMoney(rawCost)));
          const safeIngName = sanitizeText(ingProd.name, LIMITS.PRODUCT_NAME_MAX) || 'Insumo';
          tx.set(doc(db, 'inventoryMovements', movId), {
            ownerId: kardexContext.uid,
            branchId: cleanBranchId,
            productId: ingProd.id,
            productName: safeIngName,
            type: 'venta',
            quantityDelta: cleanDelta,
            previousStock: prevStock,
            newStock: nextStock,
            unitCost,
            totalCost: Math.min(100000000, roundMoney(unitCost * Math.abs(cleanDelta))),
            supplierId: '',
            supplierName: '',
            reason: sanitizeText(`Receta ${kardexContext.reference}`, LIMITS.CONCEPT_MAX),
            operatorName: sanitizeText(kardexContext.operatorName || 'POS', LIMITS.NAME_MAX),
            date: cleanDate,
            time: cleanTime,
            createdAt: serverTimestamp(),
          });

          const minStock =
            typeof liveData.minStock === 'number' && Number.isFinite(liveData.minStock)
              ? liveData.minStock
              : typeof ingProd.minStock === 'number' && Number.isFinite(ingProd.minStock)
                ? ingProd.minStock
                : 0;
          if (minStock > 0 && nextStock <= minStock) {
            pendingAlerts.push({ name: ingProd.name, stock: nextStock, minStock });
          }
        });
        return pendingAlerts;
      });
      lowStockAlerts.push(...sliceAlerts);
    }
    return { lowStockAlerts };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'products/recipe-deduct');
  }
}

export async function createPurchaseOrder(
  uid: string,
  params: {
    branchId: string;
    folio: string;
    date: string;
    supplierId?: string;
    supplierName: string;
    supplierPhone?: string;
    items: PurchaseOrderItemSnapshot[];
    notes?: string;
  },
): Promise<string> {
  if (!params.items || params.items.length === 0) {
    throw new Error('Agrega al menos un producto a la orden de compra.');
  }
  const cleanSupplier = sanitizeText(params.supplierName, LIMITS.NAME_MAX);
  if (!cleanSupplier) throw new Error('Selecciona o escribe el nombre del proveedor.');

  const cleanItems = params.items
    .filter((i) => i.qty > 0)
    .map((i) => ({
      productId: sanitizeText(i.productId, 128),
      name: sanitizeText(i.name, 90) || 'Producto',
      unit: sanitizeText(i.unit || 'pz', 20) || 'pz',
      qty: Math.max(0.01, roundMoney(i.qty)),
      unitCost: Math.max(0, roundMoney(i.unitCost)),
      lineTotal: Math.max(0, roundMoney(i.qty * i.unitCost)),
    }));
  const itemsJson = JSON.stringify(cleanItems);
  if (itemsJson.length > 12000) throw new Error('Demasiados productos en la orden de compra.');

  const totalCost = Math.min(
    100000000,
    roundMoney(cleanItems.reduce((sum, it) => sum + it.lineTotal, 0)),
  );
  const id = generateSafeId('po');
  const path = `purchaseOrders/${id}`;
  const cleanFolio =
    params.folio
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '')
      .slice(0, 32) || 'OC-001';

  try {
    await setDoc(doc(db, 'purchaseOrders', id), {
      ownerId: uid,
      branchId: cleanBranchIdOrAll(params.branchId),
      folio: cleanFolio,
      date: cleanIsoDate(params.date),
      supplierId: sanitizeText(params.supplierId ?? '', 128),
      supplierName: cleanSupplier,
      supplierPhone: sanitizeText(params.supplierPhone ?? '', LIMITS.PHONE_MAX),
      status: 'borrador',
      itemsJson,
      totalCost,
      notes: sanitizeText(params.notes ?? '', LIMITS.CUSTOMER_NOTES_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePurchaseOrderStatus(
  poId: string,
  status: PurchaseOrderStatus,
): Promise<void> {
  const path = `purchaseOrders/${poId}`;
  try {
    await updateDoc(doc(db, 'purchaseOrders', poId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function receivePurchaseOrderIntoStock(
  uid: string,
  po: PurchaseOrderRecord,
  items: PurchaseOrderItemSnapshot[],
  products: Product[],
  context: { date: string; time: string; operatorName: string },
): Promise<number> {
  if (po.status === 'recibida' || po.status === 'cancelada') {
    throw new Error('Esta orden de compra ya fue recibida o cancelada.');
  }
  const cleanDate = cleanIsoDate(context.date);
  const cleanTime = cleanHHMM(context.time);
  const cleanOperator = sanitizeText(context.operatorName || 'Operador', LIMITS.NAME_MAX);

  // Deduplicate by productId so each product gets one atomic stock + Kardex update
  const aggregated = new Map<string, { prod: Product; totalQty: number; unitCost: number }>();
  for (const item of items) {
    if (!item.productId || item.qty <= 0) continue;
    const prod = products.find((p) => p.id === item.productId);
    if (!prod) continue;
    const existing = aggregated.get(prod.id);
    const nextQty = roundMoney((existing?.totalQty ?? 0) + item.qty);
    const nextCost =
      item.unitCost > 0
        ? Math.max(0, Math.min(LIMITS.MAX_PRODUCT_PRICE, roundMoney(item.unitCost)))
        : existing?.unitCost ?? Math.max(0, Math.min(LIMITS.MAX_PRODUCT_PRICE, roundMoney(prod.cost ?? 0)));
    aggregated.set(prod.id, { prod, totalQty: nextQty, unitCost: nextCost });
  }

  const entries = Array.from(aggregated.values()).filter((e) => e.totalQty >= 0.01);
  const MAX_PRODUCTS_PER_TX = 7;

  try {
    const poRef = doc(db, 'purchaseOrders', po.id);
    if (entries.length === 0) {
      await runTransaction(db, async (tx) => {
        const poSnap = await tx.get(poRef);
        if (poSnap.exists()) {
          const liveStatus = (poSnap.data() as Partial<PurchaseOrderRecord>).status;
          if (liveStatus === 'recibida' || liveStatus === 'cancelada') {
            throw new Error('Esta orden de compra ya fue recibida o cancelada.');
          }
        }
        tx.update(poRef, {
          status: 'recibida',
          updatedAt: serverTimestamp(),
        });
      });
      return 0;
    }

    for (let i = 0; i < entries.length; i += MAX_PRODUCTS_PER_TX) {
      const slice = entries.slice(i, i + MAX_PRODUCTS_PER_TX);
      const isFinalBatch = i + MAX_PRODUCTS_PER_TX >= entries.length;

      await runTransaction(db, async (tx) => {
        // Read PO and all chunk product docs live before any writes
        const poSnap = await tx.get(poRef);
        if (poSnap.exists()) {
          const liveStatus = (poSnap.data() as Partial<PurchaseOrderRecord>).status;
          if (liveStatus === 'recibida' || liveStatus === 'cancelada') {
            throw new Error('Esta orden de compra ya fue recibida o cancelada.');
          }
        }
        const prodSnaps = await Promise.all(
          slice.map(({ prod }) => tx.get(doc(db, 'products', prod.id))),
        );

        slice.forEach(({ prod, totalQty, unitCost }, idx) => {
          const snap = prodSnaps[idx];
          const liveData = snap.exists() ? (snap.data() as Partial<Product>) : undefined;
          const cleanDelta = roundMoney(totalQty);
          const prevStock =
            typeof liveData?.stock === 'number' && Number.isFinite(liveData.stock)
              ? roundMoney(liveData.stock)
              : typeof prod.stock === 'number' && Number.isFinite(prod.stock)
                ? roundMoney(prod.stock)
                : 0;
          const nextStock = Math.max(-100000, Math.min(LIMITS.MAX_STOCK, roundMoney(prevStock + cleanDelta)));
          const cleanUnitCost = Math.max(0, Math.min(LIMITS.MAX_PRODUCT_PRICE, roundMoney(unitCost)));

          if (snap.exists()) {
            tx.update(doc(db, 'products', prod.id), {
              stock: nextStock,
              trackStock: true,
              ...(cleanUnitCost > 0 ? { cost: cleanUnitCost } : {}),
              updatedAt: serverTimestamp(),
            });
          }

          const movId = generateSafeId('kdx');
          tx.set(doc(db, 'inventoryMovements', movId), {
            ownerId: uid,
            branchId: cleanBranchIdOrAll(po.branchId),
            productId: prod.id,
            productName: prod.name.slice(0, LIMITS.PRODUCT_NAME_MAX),
            type: 'compra',
            quantityDelta: cleanDelta,
            previousStock: prevStock,
            newStock: nextStock,
            unitCost: cleanUnitCost,
            totalCost: Math.min(100000000, roundMoney(cleanDelta * cleanUnitCost)),
            supplierId: po.supplierId || '',
            supplierName: po.supplierName.slice(0, LIMITS.NAME_MAX),
            reason: sanitizeText(`Recepción Orden ${po.folio}`, LIMITS.CONCEPT_MAX),
            operatorName: cleanOperator,
            date: cleanDate,
            time: cleanTime,
            createdAt: serverTimestamp(),
          });
        });

        if (isFinalBatch) {
          tx.update(poRef, {
            status: 'recibida',
            updatedAt: serverTimestamp(),
          });
        }
      });
    }
    return entries.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `purchaseOrders/${po.id}`);
  }
}

export async function deletePurchaseOrder(poId: string): Promise<void> {
  const path = `purchaseOrders/${poId}`;
  try {
    await deleteDoc(doc(db, 'purchaseOrders', poId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =============================================================================
// 5. LIVE CROSS-DEVICE MOVEMENT NOTIFICATIONS (OTHER OPEN DEVICES ONLY)
// =============================================================================

const DEVICE_SESSION_KEY = 'bizuapp_device_session_id_v1';
let cachedDeviceId: string | null = null;

/**
 * Returns a unique alphanumeric ID for this open window/app instance.
 * Stored in sessionStorage so even two windows/devices on the same account
 * distinguish their own events from events registered on OTHER devices.
 */
export function getCurrentDeviceId(): string {
  if (cachedDeviceId) return cachedDeviceId;
  try {
    const existing = sessionStorage.getItem(DEVICE_SESSION_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      cachedDeviceId = existing;
      return existing;
    }
  } catch {
    // ignore storage errors
  }
  const fresh = generateSafeId('dev').slice(0, 48);
  cachedDeviceId = fresh;
  try {
    sessionStorage.setItem(DEVICE_SESSION_KEY, fresh);
  } catch {
    // ignore storage errors
  }
  return fresh;
}

let liveEventsPublishedSincePrune = 0;
let lastLiveEventsPruneAtMs = 0;
const LIVE_EVENTS_KEEP_COUNT = 40;
const LIVE_EVENTS_PRUNE_INTERVAL_EVENTS = 12;
const LIVE_EVENTS_PRUNE_MIN_MS = 5 * 60 * 1000;

async function pruneStaleLiveEventsBestEffort(uid: string): Promise<void> {
  try {
    const snap = await getDocs(
      query(collection(db, 'liveEvents'), where('ownerId', '==', uid), limit(100)),
    );
    if (snap.docs.length <= LIVE_EVENTS_KEEP_COUNT) return;
    const sorted = snap.docs
      .slice()
      .sort((a, b) => {
        const at = Number((a.data() as { createdAtMs?: number }).createdAtMs ?? 0);
        const bt = Number((b.data() as { createdAtMs?: number }).createdAtMs ?? 0);
        return bt - at;
      });
    const staleDocs = sorted.slice(LIVE_EVENTS_KEEP_COUNT);
    if (staleDocs.length === 0) return;
    const batch = writeBatch(db);
    for (const d of staleDocs) {
      batch.delete(d.ref);
    }
    await batch.commit();
  } catch {
    // Non-blocking maintenance task; never interrupt POS operations
  }
}

export async function publishLiveEvent(
  uid: string,
  params: {
    branchId: string;
    actorName: string;
    category: LiveEventCategory;
    kind: LiveEventKind;
    title: string;
    message: string;
    amount?: number;
  },
): Promise<string | null> {
  if (!uid) return null;
  const id = generateSafeId('evt');
  const cleanAmount = Math.min(100000000, Math.max(0, roundMoney(params.amount ?? 0)));
  const cleanTitle = sanitizeText(params.title || 'Movimiento registrado', 90) || 'Movimiento registrado';
  const cleanMessage = sanitizeText(params.message || 'Actualización en sucursal', 220) || 'Actualización en sucursal';
  const cleanActor = sanitizeText(params.actorName || 'Operador', 80) || 'Operador';
  const cleanDeviceLabel = sanitizeText(getRuntimeDeviceLabel(), 40) || 'Dispositivo';

  try {
    await setDoc(doc(db, 'liveEvents', id), {
      ownerId: uid,
      branchId: cleanBranchIdOrAll(params.branchId),
      sourceDeviceId: getCurrentDeviceId(),
      sourceDeviceLabel: cleanDeviceLabel,
      actorName: cleanActor,
      category: params.category,
      kind: params.kind,
      title: cleanTitle,
      message: cleanMessage,
      amount: cleanAmount,
      time: cleanHHMM(getCurrentHHMM()),
      createdAtMs: Date.now(),
      createdAt: serverTimestamp(),
    });
    liveEventsPublishedSincePrune += 1;
    const now = Date.now();
    if (
      liveEventsPublishedSincePrune >= LIVE_EVENTS_PRUNE_INTERVAL_EVENTS &&
      now - lastLiveEventsPruneAtMs >= LIVE_EVENTS_PRUNE_MIN_MS
    ) {
      liveEventsPublishedSincePrune = 0;
      lastLiveEventsPruneAtMs = now;
      void pruneStaleLiveEventsBestEffort(uid);
    }
    return id;
  } catch (err) {
    // Non-blocking: never interrupt primary POS / cash operations if network or rules fail
    console.warn('[POSData] No se pudo publicar notificación a otros dispositivos:', err);
    return null;
  }
}

// =============================================================================
// 6. SECURITY SETTINGS (OWNER MASTER PASSWORD & PER-ROLE / PER-EMPLOYEE PERMISSIONS)
// =============================================================================

export async function saveSecuritySettings(
  uid: string,
  next: SecuritySettingsRecord,
  options?: {
    newOwnerPasscode?: string;
    clearOwnerPasscode?: boolean;
  },
): Promise<void> {
  if (!uid) throw new Error('Sesión no autenticada.');
  const path = `securitySettings/${uid}`;

  const rolePermissionsJson = serializeRolePermissionsPayload(next);
  const employeePermissionsJson = JSON.stringify(next.employeePermissions);

  if (rolePermissionsJson.length > 16000) {
    throw new Error('La configuración de roles y permisos excede el límite permitido.');
  }
  if (employeePermissionsJson.length > 24000) {
    throw new Error('La configuración de permisos por empleado excede el límite permitido.');
  }

  let salt = next.ownerPasscodeSalt;
  let hash = next.ownerPasscodeHash;

  if (options?.clearOwnerPasscode) {
    salt = undefined;
    hash = undefined;
  } else if (options?.newOwnerPasscode && options.newOwnerPasscode.trim()) {
    const raw = options.newOwnerPasscode.trim();
    if (raw.length < 4 || raw.length > 32) {
      throw new Error('La contraseña del dueño debe tener entre 4 y 32 caracteres.');
    }
    const hashed = await hashBranchPasscode(raw);
    salt = hashed.passcodeSalt;
    hash = hashed.passcodeHash;
  }

  const payload: Record<string, unknown> = {
    ownerId: uid,
    requireUserSelectOnUnlock: Boolean(next.requireUserSelectOnUnlock),
    rolePermissionsJson,
    employeePermissionsJson,
    updatedAt: serverTimestamp(),
  };

  if (salt && hash) {
    payload.ownerPasscodeSalt = salt;
    payload.ownerPasscodeHash = hash;
  }

  try {
    await setDoc(doc(db, 'securitySettings', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

