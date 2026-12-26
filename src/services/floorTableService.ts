import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  FloorTableRecord,
  FloorTableShape,
  FloorTableStatus,
  PosAccount,
  PosOrderItemSnapshot,
  ServiceCourse,
} from '../types/bizu';
import { parsePosAccountItems, parsePosAccountPayments } from '../types/bizu';
import { generateSafeId, getCurrentHHMM, roundMoney } from '../utils/calculations';
import { createPosAccount, updatePosAccount } from './bizuService';

function sanitizeText(raw: string | undefined, maxLen: number): string {
  return (raw ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function clampCoord(val: number): number {
  if (!Number.isFinite(val)) return 50;
  return Math.round(Math.min(92, Math.max(8, val)) * 10) / 10;
}

function clampCapacity(val: number): number {
  if (!Number.isFinite(val)) return 4;
  return Math.min(30, Math.max(1, Math.round(val)));
}

export async function createFloorTable(
  uid: string,
  params: {
    branchId: string;
    name: string;
    zone: string;
    x: number;
    y: number;
    shape?: FloorTableShape;
    capacity?: number;
  },
): Promise<string> {
  const id = generateSafeId('tbl');
  const path = `floorTables/${id}`;
  const cleanName = sanitizeText(params.name, 40) || 'Mesa';
  const cleanZone = sanitizeText(params.zone, 36) || 'Salón';
  const cleanBranchId = /^[a-zA-Z0-9_-]{1,128}$/.test(params.branchId) ? params.branchId : 'all';

  try {
    await setDoc(doc(db, 'floorTables', id), {
      ownerId: uid,
      branchId: cleanBranchId,
      name: cleanName,
      zone: cleanZone,
      x: clampCoord(params.x),
      y: clampCoord(params.y),
      shape: params.shape ?? 'square',
      capacity: clampCapacity(params.capacity ?? 4),
      status: 'libre' as FloorTableStatus,
      waiterName: '',
      accountId: '',
      openedAt: '',
      activeCourse: '' as '' | ServiceCourse,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFloorTableLayout(
  tableId: string,
  updates: Partial<{
    name: string;
    zone: string;
    x: number;
    y: number;
    shape: FloorTableShape;
    capacity: number;
  }>,
): Promise<void> {
  const path = `floorTables/${tableId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.name !== undefined) payload.name = sanitizeText(updates.name, 40) || 'Mesa';
  if (updates.zone !== undefined) payload.zone = sanitizeText(updates.zone, 36) || 'Salón';
  if (updates.x !== undefined) payload.x = clampCoord(updates.x);
  if (updates.y !== undefined) payload.y = clampCoord(updates.y);
  if (updates.shape !== undefined) payload.shape = updates.shape;
  if (updates.capacity !== undefined) payload.capacity = clampCapacity(updates.capacity);

  try {
    await updateDoc(doc(db, 'floorTables', tableId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateFloorTableOperation(
  tableId: string,
  updates: Partial<{
    status: FloorTableStatus;
    waiterName: string;
    accountId: string;
    openedAt: string;
    activeCourse: '' | ServiceCourse;
  }>,
): Promise<void> {
  const path = `floorTables/${tableId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.status !== undefined) payload.status = updates.status;
  if (updates.waiterName !== undefined) payload.waiterName = sanitizeText(updates.waiterName, 80);
  if (updates.accountId !== undefined) payload.accountId = sanitizeText(updates.accountId, 128);
  if (updates.openedAt !== undefined) payload.openedAt = sanitizeText(updates.openedAt, 40);
  if (updates.activeCourse !== undefined) payload.activeCourse = updates.activeCourse;

  try {
    await updateDoc(doc(db, 'floorTables', tableId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveFloorTablePositionsBatch(
  entries: { id: string; x: number; y: number }[],
): Promise<void> {
  if (entries.length === 0) return;
  const batch = writeBatch(db);
  for (const item of entries.slice(0, 60)) {
    batch.update(doc(db, 'floorTables', item.id), {
      x: clampCoord(item.x),
      y: clampCoord(item.y),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'floorTables');
  }
}

export async function deleteFloorTable(tableId: string): Promise<void> {
  const path = `floorTables/${tableId}`;
  try {
    await deleteDoc(doc(db, 'floorTables', tableId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedDefaultFloorTables(uid: string, branchId: string): Promise<void> {
  const cleanBranchId = /^[a-zA-Z0-9_-]{1,128}$/.test(branchId) ? branchId : 'all';
  const presets: {
    name: string;
    zone: string;
    x: number;
    y: number;
    shape: FloorTableShape;
    capacity: number;
  }[] = [
    { name: 'Mesa 1', zone: 'Salón', x: 20, y: 24, shape: 'square', capacity: 4 },
    { name: 'Mesa 2', zone: 'Salón', x: 50, y: 24, shape: 'square', capacity: 4 },
    { name: 'Mesa 3', zone: 'Salón', x: 80, y: 24, shape: 'round', capacity: 2 },
    { name: 'Mesa 4', zone: 'Salón', x: 24, y: 66, shape: 'rect', capacity: 6 },
    { name: 'Mesa 5', zone: 'Salón', x: 64, y: 66, shape: 'rect', capacity: 8 },
    { name: 'Terraza 1', zone: 'Terraza', x: 25, y: 35, shape: 'round', capacity: 4 },
    { name: 'Terraza 2', zone: 'Terraza', x: 65, y: 35, shape: 'round', capacity: 4 },
    { name: 'Terraza 3', zone: 'Terraza', x: 45, y: 74, shape: 'rect', capacity: 6 },
    { name: 'Barra 1', zone: 'Barra', x: 28, y: 45, shape: 'round', capacity: 2 },
    { name: 'Barra 2', zone: 'Barra', x: 68, y: 45, shape: 'round', capacity: 2 },
  ];

  const batch = writeBatch(db);
  for (const preset of presets) {
    const id = generateSafeId('tbl');
    batch.set(doc(db, 'floorTables', id), {
      ownerId: uid,
      branchId: cleanBranchId,
      name: preset.name,
      zone: preset.zone,
      x: preset.x,
      y: preset.y,
      shape: preset.shape,
      capacity: preset.capacity,
      status: 'libre',
      waiterName: '',
      accountId: '',
      openedAt: '',
      activeCourse: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'floorTables');
  }
}

/**
 * Merges one or more source open tables/accounts into a target table & account.
 * Consolidates all line items, partial payments, and linked orders, then closes source accounts
 * and frees source tables cleanly.
 */
export async function mergeFloorTablesAndAccounts(params: {
  uid: string;
  branchId: string;
  cutId: string;
  targetTable: FloorTableRecord;
  targetAccount: PosAccount | null;
  sourceTables: FloorTableRecord[];
  posAccounts: PosAccount[];
  waiterName: string;
}): Promise<{ targetAccountId: string; mergedCount: number }> {
  const { uid, branchId, cutId, targetTable, sourceTables, posAccounts, waiterName } = params;
  const accountById = new Map(posAccounts.map((a) => [a.id, a]));

  const baseItems: PosOrderItemSnapshot[] = params.targetAccount
    ? [...parsePosAccountItems(params.targetAccount.itemsJson)]
    : [];
  const basePayments = params.targetAccount
    ? [...parsePosAccountPayments(params.targetAccount.paymentsJson)]
    : [];
  const baseLinkedOrderIds = params.targetAccount ? [...params.targetAccount.linkedOrderIds] : [];
  let totalPaid = params.targetAccount ? params.targetAccount.paidAmount : 0;
  const mergedNames: string[] = [];

  const sourceAccountsToClose: { account: PosAccount; sourceTableName: string }[] = [];
  const sourceTablesToFree: FloorTableRecord[] = [];

  for (const srcTable of sourceTables) {
    if (srcTable.id === targetTable.id) continue;
    mergedNames.push(srcTable.name);
    sourceTablesToFree.push(srcTable);
    const srcAcc = srcTable.accountId ? accountById.get(srcTable.accountId) : null;
    if (srcAcc) {
      baseItems.push(...parsePosAccountItems(srcAcc.itemsJson));
      basePayments.push(...parsePosAccountPayments(srcAcc.paymentsJson));
      totalPaid = roundMoney(totalPaid + (srcAcc.paidAmount || 0));
      for (const oid of srcAcc.linkedOrderIds || []) {
        if (!baseLinkedOrderIds.includes(oid)) baseLinkedOrderIds.push(oid);
      }
      sourceAccountsToClose.push({ account: srcAcc, sourceTableName: srcTable.name });
    }
  }

  const mergedNote = `${
    params.targetAccount?.notes ? `${params.targetAccount.notes} · ` : ''
  }Mesas juntas: ${mergedNames.join(', ')}`.slice(0, 200);

  let targetAccountId = params.targetAccount?.id ?? '';
  if (targetAccountId) {
    await updatePosAccount(targetAccountId, {
      name: `${targetTable.name} (+${mergedNames.join(', ')})`.slice(0, 60),
      items: baseItems,
      paidAmount: totalPaid,
      payments: basePayments,
      linkedOrderIds: baseLinkedOrderIds,
      notes: mergedNote,
      status: 'abierta',
    });
  } else {
    targetAccountId = await createPosAccount(uid, {
      branchId,
      cutId,
      name: `${targetTable.name} (+${mergedNames.join(', ')})`.slice(0, 60),
      items: baseItems,
      paidAmount: totalPaid,
      payments: basePayments,
      linkedOrderIds: baseLinkedOrderIds,
      notes: mergedNote,
      openedAt: getCurrentHHMM(),
      status: 'abierta',
    });
  }

  await updateFloorTableOperation(targetTable.id, {
    status: 'ocupada',
    accountId: targetAccountId,
    waiterName: targetTable.waiterName || waiterName,
    openedAt: targetTable.openedAt || new Date().toISOString(),
  });

  for (const { account: srcAcc } of sourceAccountsToClose) {
    await updatePosAccount(srcAcc.id, {
      status: 'cerrada',
      closedAt: getCurrentHHMM(),
      notes: `${srcAcc.notes ? `${srcAcc.notes} · ` : ''}Fusionada con ${targetTable.name}`.slice(
        0,
        200,
      ),
    });
  }
  for (const srcTable of sourceTablesToFree) {
    await updateFloorTableOperation(srcTable.id, {
      status: 'libre',
      accountId: '',
      waiterName: '',
      openedAt: '',
      activeCourse: '',
    });
  }

  return { targetAccountId, mergedCount: mergedNames.length };
}

/**
 * Transfers either the full account OR selected items (by index + qty) from source table/account
 * to a destination table (free or already occupied).
 */
export async function transferTableAccountOrItems(params: {
  uid: string;
  branchId: string;
  cutId: string;
  sourceTable: FloorTableRecord | null;
  sourceAccount: PosAccount;
  targetTable: FloorTableRecord;
  targetAccount: PosAccount | null;
  mode: 'full' | 'items';
  selectedItemQtys?: Record<number, number>; // index -> qty to move
  waiterName: string;
}): Promise<{ targetAccountId: string; movedFullAccount: boolean }> {
  const {
    uid,
    branchId,
    cutId,
    sourceTable,
    sourceAccount,
    targetTable,
    targetAccount,
    mode,
    selectedItemQtys = {},
    waiterName,
  } = params;

  const srcItems = parsePosAccountItems(sourceAccount.itemsJson);

  if (mode === 'full') {
    if (targetAccount && targetAccount.status === 'abierta' && targetAccount.id !== sourceAccount.id) {
      // Combine full source account into occupied target table (write target first)
      const targetItems = [...parsePosAccountItems(targetAccount.itemsJson), ...srcItems];
      const targetPayments = [
        ...parsePosAccountPayments(targetAccount.paymentsJson),
        ...parsePosAccountPayments(sourceAccount.paymentsJson),
      ];
      const targetPaid = roundMoney((targetAccount.paidAmount || 0) + (sourceAccount.paidAmount || 0));
      const linked = Array.from(
        new Set([...(targetAccount.linkedOrderIds || []), ...(sourceAccount.linkedOrderIds || [])]),
      );
      await updatePosAccount(targetAccount.id, {
        items: targetItems,
        payments: targetPayments,
        paidAmount: targetPaid,
        linkedOrderIds: linked,
        notes: `${targetAccount.notes ? `${targetAccount.notes} · ` : ''}Transferida desde ${
          sourceTable?.name || sourceAccount.name
        }`.slice(0, 200),
      });
      await updateFloorTableOperation(targetTable.id, {
        status: 'ocupada',
        accountId: targetAccount.id,
        waiterName: targetTable.waiterName || sourceTable?.waiterName || waiterName,
        openedAt: targetTable.openedAt || sourceTable?.openedAt || new Date().toISOString(),
      });
      await updatePosAccount(sourceAccount.id, {
        status: 'cerrada',
        closedAt: getCurrentHHMM(),
        notes: `Transferida completa a ${targetTable.name}`,
      });
      if (sourceTable) {
        await updateFloorTableOperation(sourceTable.id, {
          status: 'libre',
          accountId: '',
          waiterName: '',
          openedAt: '',
          activeCourse: '',
        });
      }
      return { targetAccountId: targetAccount.id, movedFullAccount: true };
    }

    // Move same account seamlessly to the free target table
    await updatePosAccount(sourceAccount.id, {
      name: targetTable.name,
      notes: `${sourceAccount.notes ? `${sourceAccount.notes} · ` : ''}Cambio desde ${
        sourceTable?.name || sourceAccount.name
      }`.slice(0, 200),
    });
    await updateFloorTableOperation(targetTable.id, {
      status: sourceTable?.status === 'cuenta_pedida' ? 'cuenta_pedida' : 'ocupada',
      accountId: sourceAccount.id,
      waiterName: sourceTable?.waiterName || waiterName,
      openedAt: sourceTable?.openedAt || new Date().toISOString(),
      activeCourse: sourceTable?.activeCourse || '',
    });
    if (sourceTable) {
      await updateFloorTableOperation(sourceTable.id, {
        status: 'libre',
        accountId: '',
        waiterName: '',
        openedAt: '',
        activeCourse: '',
      });
    }
    return { targetAccountId: sourceAccount.id, movedFullAccount: true };
  }

  // Partial item transfer (exact cent preservation on split lines)
  const itemsToMove: PosOrderItemSnapshot[] = [];
  const remainingItems: PosOrderItemSnapshot[] = [];

  srcItems.forEach((item, idx) => {
    const moveQty = Math.min(item.qty, Math.max(0, Math.round(selectedItemQtys[idx] || 0)));
    if (moveQty <= 0) {
      remainingItems.push(item);
      return;
    }
    const movedTotal =
      moveQty === item.qty
        ? item.lineTotal
        : item.qty > 0
          ? roundMoney((item.lineTotal * moveQty) / item.qty)
          : roundMoney(item.unitPrice * moveQty);
    itemsToMove.push({
      ...item,
      qty: moveQty,
      lineTotal: movedTotal,
    });
    const leftQty = item.qty - moveQty;
    if (leftQty > 0) {
      remainingItems.push({
        ...item,
        qty: leftQty,
        lineTotal: roundMoney(Math.max(0, item.lineTotal - movedTotal)),
      });
    }
  });

  if (itemsToMove.length === 0) {
    throw new Error('Selecciona al menos un producto para transferir.');
  }

  const movingAllItems = remainingItems.length === 0;
  const srcPayments = movingAllItems ? parsePosAccountPayments(sourceAccount.paymentsJson) : [];
  const srcPaidAmount = movingAllItems ? roundMoney(sourceAccount.paidAmount || 0) : 0;
  const srcLinkedOrders = movingAllItems ? [...(sourceAccount.linkedOrderIds || [])] : [];

  let destinationAccountId = targetAccount?.id ?? '';
  if (destinationAccountId && targetAccount && targetAccount.status === 'abierta') {
    const existingTargetItems = parsePosAccountItems(targetAccount.itemsJson);
    const existingTargetPayments = parsePosAccountPayments(targetAccount.paymentsJson);
    await updatePosAccount(destinationAccountId, {
      items: [...existingTargetItems, ...itemsToMove],
      ...(movingAllItems
        ? {
            payments: [...existingTargetPayments, ...srcPayments],
            paidAmount: roundMoney((targetAccount.paidAmount || 0) + srcPaidAmount),
            linkedOrderIds: Array.from(
              new Set([...(targetAccount.linkedOrderIds || []), ...srcLinkedOrders]),
            ),
          }
        : {}),
    });
  } else {
    destinationAccountId = await createPosAccount(uid, {
      branchId,
      cutId,
      name: targetTable.name,
      items: itemsToMove,
      ...(movingAllItems
        ? {
            payments: srcPayments,
            paidAmount: srcPaidAmount,
            linkedOrderIds: srcLinkedOrders,
          }
        : {}),
      notes: `Productos transferidos desde ${sourceTable?.name || sourceAccount.name}`,
      openedAt: getCurrentHHMM(),
      status: 'abierta',
    });
  }

  await updateFloorTableOperation(targetTable.id, {
    status: 'ocupada',
    accountId: destinationAccountId,
    waiterName: targetTable.waiterName || sourceTable?.waiterName || waiterName,
    openedAt: targetTable.openedAt || new Date().toISOString(),
  });

  if (movingAllItems) {
    await updatePosAccount(sourceAccount.id, {
      items: [],
      status: 'cerrada',
      closedAt: getCurrentHHMM(),
      notes: `Todos los productos transferidos a ${targetTable.name}`,
    });
    if (sourceTable) {
      await updateFloorTableOperation(sourceTable.id, {
        status: 'libre',
        accountId: '',
        waiterName: '',
        openedAt: '',
        activeCourse: '',
      });
    }
    return { targetAccountId: destinationAccountId, movedFullAccount: true };
  }

  await updatePosAccount(sourceAccount.id, {
    items: remainingItems,
  });
  return { targetAccountId: destinationAccountId, movedFullAccount: false };
}
