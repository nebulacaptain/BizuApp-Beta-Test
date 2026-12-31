import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  getDocsFromServer,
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
  PRODUCT_COLOR_SWATCHES,
  parseReceivablePayments,
  type ActivePaymentMethod,
  type AuditActionType,
  type Branch,
  type CashMovementRecord,
  type CashMovementType,
  type CfdiInvoiceRecord,
  type CfdiStatus,
  type CustomerRecord,
  type DailyCut,
  type DaySummary,
  type Employee,
  type EmployeeSalaryType,
  type ExpenseReceiptDoc,
  type ExpenseRecord,
  type InventoryMovementType,
  type ModifierGroup,
  type ModifierOption,
  type ModifierSelectionType,
  type OperatorRole,
  type OrderRecord,
  type PosAccount,
  type PosAccountPaymentEntry,
  type PosOrderItemSnapshot,
  type PosOrderMetadata,
  type PrepTicketItemSnapshot,
  type PrepTicketStatus,
  type Product,
  type QuoteItemSnapshot,
  type QuoteRecord,
  type QuoteStatus,
  type ReceiptType,
  type ReceivablePaymentEntry,
  type ReceivableRecord,
  type ReceivableStatus,
  type ShiftId,
  type SupplierRecord,
} from '../types/bizu';
import {
  computeDaySummary,
  generateSafeId,
  roundMoney,
  sanitizeHHMM,
  sanitizeIsoDate,
} from '../utils/calculations';
import { hashBranchPasscode, validateBranchPasscode } from '../utils/crypto';
import { sanitizeText, type ProcessedAttachment } from '../utils/media';
import {
  parseEditableTxtDatabase,
  serializeDatabaseToTxt,
} from '../utils/txtDatabase';

// --- EMPLOYEES ---

export interface EmployeeDossierInput {
  accessRole?: OperatorRole;
  commissionPercent?: number;
  pin?: string;
  branchId?: string;
  phone?: string;
  email?: string;
  curp?: string;
  rfc?: string;
  nss?: string;
  hireDate?: string;
  salaryType?: EmployeeSalaryType;
  baseSalary?: number;
  shiftSchedule?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  address?: string;
  notes?: string;
}

function applyEmployeeDossierFields(
  payload: Record<string, unknown>,
  options?: EmployeeDossierInput,
) {
  if (!options) return;
  if (options.accessRole !== undefined) {
    payload.accessRole = options.accessRole;
  }
  if (options.commissionPercent !== undefined && Number.isFinite(options.commissionPercent)) {
    payload.commissionPercent = Math.min(100, Math.max(0, roundMoney(options.commissionPercent)));
  }
  if (options.branchId !== undefined) {
    const raw = options.branchId.trim();
    payload.branchId = /^[a-zA-Z0-9_-]{1,128}$/.test(raw) ? raw : '';
  }
  if (options.phone !== undefined) {
    payload.phone = sanitizeText(options.phone, 32);
  }
  if (options.email !== undefined) {
    payload.email = sanitizeText(options.email, 120);
  }
  if (options.curp !== undefined) {
    payload.curp = sanitizeText(options.curp, 24).toUpperCase();
  }
  if (options.rfc !== undefined) {
    payload.rfc = sanitizeText(options.rfc, 16).toUpperCase();
  }
  if (options.nss !== undefined) {
    payload.nss = sanitizeText(options.nss, 20);
  }
  if (options.hireDate !== undefined) {
    const rawDate = options.hireDate.trim();
    payload.hireDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : '';
  }
  if (options.salaryType !== undefined) {
    payload.salaryType = options.salaryType;
  }
  if (options.baseSalary !== undefined && Number.isFinite(options.baseSalary)) {
    payload.baseSalary = Math.min(1000000, Math.max(0, roundMoney(options.baseSalary)));
  }
  if (options.shiftSchedule !== undefined) {
    payload.shiftSchedule = sanitizeText(options.shiftSchedule, 80);
  }
  if (options.emergencyContactName !== undefined) {
    payload.emergencyContactName = sanitizeText(options.emergencyContactName, 80);
  }
  if (options.emergencyContactPhone !== undefined) {
    payload.emergencyContactPhone = sanitizeText(options.emergencyContactPhone, 32);
  }
  if (options.address !== undefined) {
    payload.address = sanitizeText(options.address, 180);
  }
  if (options.notes !== undefined) {
    payload.notes = sanitizeText(options.notes, 300);
  }
}

export async function createEmployee(
  uid: string,
  name: string,
  role: string,
  options?: EmployeeDossierInput,
): Promise<string> {
  const id = generateSafeId('emp');
  const path = `employees/${id}`;
  const cleanName = sanitizeText(name, LIMITS.NAME_MAX);
  const cleanRole = sanitizeText(role, LIMITS.ROLE_MAX);
  if (!cleanName) throw new Error('El nombre del empleado es obligatorio.');

  const payload: Record<string, unknown> = {
    ownerId: uid,
    name: cleanName,
    role: cleanRole,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  applyEmployeeDossierFields(payload, options);

  const rawPin = options?.pin?.trim() ?? '';
  if (rawPin) {
    if (rawPin.length < 4 || rawPin.length > 32) {
      throw new Error('La contraseña o PIN del empleado debe tener entre 4 y 32 caracteres.');
    }
    const hashed = await hashBranchPasscode(rawPin);
    payload.pinSalt = hashed.passcodeSalt;
    payload.pinHash = hashed.passcodeHash;
  }

  try {
    await setDoc(doc(db, 'employees', id), payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateEmployee(
  employee: Employee,
  updates: EmployeeDossierInput & {
    name?: string;
    role?: string;
    active?: boolean;
    clearPin?: boolean;
  },
): Promise<void> {
  const path = `employees/${employee.id}`;
  const nextName =
    updates.name !== undefined ? sanitizeText(updates.name, LIMITS.NAME_MAX) : employee.name;
  const nextRole =
    updates.role !== undefined ? sanitizeText(updates.role, LIMITS.ROLE_MAX) : employee.role;
  const nextActive = updates.active !== undefined ? updates.active : employee.active;

  if (!nextName) throw new Error('El nombre del empleado no puede quedar vacío.');

  const payload: Record<string, unknown> = {
    name: nextName,
    role: nextRole,
    active: nextActive,
    updatedAt: serverTimestamp(),
  };

  applyEmployeeDossierFields(payload, updates);

  if (updates.clearPin) {
    payload.pinSalt = deleteField();
    payload.pinHash = deleteField();
  } else if (updates.pin && updates.pin.trim()) {
    const rawPin = updates.pin.trim();
    if (rawPin.length < 4 || rawPin.length > 32) {
      throw new Error('La contraseña o PIN del empleado debe tener entre 4 y 32 caracteres.');
    }
    const hashed = await hashBranchPasscode(rawPin);
    payload.pinSalt = hashed.passcodeSalt;
    payload.pinHash = hashed.passcodeHash;
  }

  try {
    await updateDoc(doc(db, 'employees', employee.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteEmployee(employeeId: string): Promise<void> {
  const path = `employees/${employeeId}`;
  try {
    await deleteDoc(doc(db, 'employees', employeeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- BRANCHES ---

export async function createBranch(
  uid: string,
  name: string,
  address: string,
  passcode?: string,
): Promise<string> {
  const id = generateSafeId('br');
  const path = `branches/${id}`;
  const cleanName = sanitizeText(name, LIMITS.NAME_MAX);
  const cleanAddress = sanitizeText(address, LIMITS.ADDRESS_MAX);
  if (!cleanName) throw new Error('El nombre de la sucursal es obligatorio.');

  const payload: Record<string, unknown> = {
    ownerId: uid,
    name: cleanName,
    address: cleanAddress,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (passcode && passcode.trim()) {
    const hashed = await hashBranchPasscode(passcode);
    payload.passcodeSalt = hashed.passcodeSalt;
    payload.passcodeHash = hashed.passcodeHash;
  }

  try {
    await setDoc(doc(db, 'branches', id), payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateBranch(
  branch: Branch,
  updates: { name?: string; address?: string; active?: boolean; passcode?: string },
): Promise<void> {
  const path = `branches/${branch.id}`;
  const nextName =
    updates.name !== undefined ? sanitizeText(updates.name, LIMITS.NAME_MAX) : branch.name;
  const nextAddress =
    updates.address !== undefined
      ? sanitizeText(updates.address, LIMITS.ADDRESS_MAX)
      : branch.address;
  const nextActive = updates.active !== undefined ? updates.active : branch.active;

  if (!nextName) throw new Error('El nombre de la sucursal no puede quedar vacío.');

  const payload: Record<string, unknown> = {
    name: nextName,
    address: nextAddress,
    active: nextActive,
    updatedAt: serverTimestamp(),
  };

  if (updates.passcode && updates.passcode.trim()) {
    const hashed = await hashBranchPasscode(updates.passcode);
    payload.passcodeSalt = hashed.passcodeSalt;
    payload.passcodeHash = hashed.passcodeHash;
  }

  try {
    await updateDoc(doc(db, 'branches', branch.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteBranch(branchId: string): Promise<void> {
  const path = `branches/${branchId}`;
  try {
    await deleteDoc(doc(db, 'branches', branchId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- DAILY CUTS ---

export async function createDailyCut(
  uid: string,
  params: {
    date: string;
    branchId: string;
    branchName: string;
    shift1Manager: string;
    shift2Manager: string;
    shift1OpeningFund?: number;
    shift2OpeningFund?: number;
  },
): Promise<string> {
  const id = generateSafeId('cut');
  const path = `dailyCuts/${id}`;
  const cleanBranchName = sanitizeText(params.branchName, LIMITS.NAME_MAX);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(params.date)) {
    throw new Error('Formato de fecha inválido (YYYY-MM-DD).');
  }
  if (!params.branchId || !cleanBranchName) {
    throw new Error('Debes seleccionar una sucursal válida.');
  }

  try {
    await setDoc(doc(db, 'dailyCuts', id), {
      ownerId: uid,
      date: params.date,
      branchId: params.branchId,
      branchName: cleanBranchName,
      shift1Manager: sanitizeText(params.shift1Manager, LIMITS.NAME_MAX),
      shift2Manager: sanitizeText(params.shift2Manager, LIMITS.NAME_MAX),
      shift1OpeningFund: Math.max(0, Math.min(LIMITS.MAX_FUND, roundMoney(params.shift1OpeningFund ?? 0))),
      shift2OpeningFund: Math.max(0, Math.min(LIMITS.MAX_FUND, roundMoney(params.shift2OpeningFund ?? 0))),
      shift1ActualCash: 0,
      shift2ActualCash: 0,
      shift1Counted: false,
      shift2Counted: false,
      observations: '',
      status: 'abierto',
      closedBy: '',
      closedAt: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateDailyCutManagers(
  cutId: string,
  shift1Manager: string,
  shift2Manager: string,
): Promise<void> {
  const path = `dailyCuts/${cutId}`;
  try {
    await updateDoc(doc(db, 'dailyCuts', cutId), {
      shift1Manager: sanitizeText(shift1Manager, LIMITS.NAME_MAX),
      shift2Manager: sanitizeText(shift2Manager, LIMITS.NAME_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateDailyCutCashValues(
  cutId: string,
  values: Partial<
    Pick<
      DailyCut,
      | 'shift1OpeningFund'
      | 'shift2OpeningFund'
      | 'shift1ActualCash'
      | 'shift2ActualCash'
      | 'shift1Counted'
      | 'shift2Counted'
    >
  >,
): Promise<void> {
  const path = `dailyCuts/${cutId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (values.shift1OpeningFund !== undefined) {
    payload.shift1OpeningFund = Math.max(0, Math.min(LIMITS.MAX_FUND, roundMoney(values.shift1OpeningFund)));
  }
  if (values.shift2OpeningFund !== undefined) {
    payload.shift2OpeningFund = Math.max(0, Math.min(LIMITS.MAX_FUND, roundMoney(values.shift2OpeningFund)));
  }
  if (values.shift1ActualCash !== undefined) {
    payload.shift1ActualCash = Math.max(0, Math.min(LIMITS.MAX_FUND, roundMoney(values.shift1ActualCash)));
  }
  if (values.shift2ActualCash !== undefined) {
    payload.shift2ActualCash = Math.max(0, Math.min(LIMITS.MAX_FUND, roundMoney(values.shift2ActualCash)));
  }
  if (values.shift1Counted !== undefined) {
    payload.shift1Counted = Boolean(values.shift1Counted);
  }
  if (values.shift2Counted !== undefined) {
    payload.shift2Counted = Boolean(values.shift2Counted);
  }

  try {
    await updateDoc(doc(db, 'dailyCuts', cutId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordShift1Checkpoint(
  cutId: string,
  params: {
    shift1ActualCash: number;
    checkpointBy: string;
    shift2OpeningFund?: number;
  },
): Promise<{ checkpointAt: string; checkpointBy: string }> {
  const path = `dailyCuts/${cutId}`;
  const cleanBy = sanitizeText(params.checkpointBy, LIMITS.NAME_MAX) || 'Responsable Turno 1';
  const now = new Date();
  const checkpointAt = `${now.toLocaleDateString('es-MX')} ${now.toLocaleTimeString('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })}`.slice(0, 40);

  const payload: Record<string, unknown> = {
    shift1ActualCash: Math.max(0, Math.min(LIMITS.MAX_FUND, roundMoney(params.shift1ActualCash))),
    shift1Counted: true,
    shift1CheckpointAt: checkpointAt,
    shift1CheckpointBy: cleanBy,
    updatedAt: serverTimestamp(),
  };

  if (params.shift2OpeningFund !== undefined) {
    payload.shift2OpeningFund = Math.max(
      0,
      Math.min(LIMITS.MAX_FUND, roundMoney(params.shift2OpeningFund)),
    );
  }

  try {
    await updateDoc(doc(db, 'dailyCuts', cutId), payload);
    return { checkpointAt, checkpointBy: cleanBy };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateDailyCutObservations(
  cutId: string,
  observations: string,
): Promise<void> {
  const path = `dailyCuts/${cutId}`;
  try {
    await updateDoc(doc(db, 'dailyCuts', cutId), {
      observations: sanitizeText(observations, LIMITS.OBSERVATIONS_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function closeDailyCut(
  cutId: string,
  closedBy: string,
  observations: string,
): Promise<void> {
  const path = `dailyCuts/${cutId}`;
  const cleanClosedBy = sanitizeText(closedBy, LIMITS.NAME_MAX) || 'Responsable de Caja';
  const now = new Date();
  const closedAt = `${now.toLocaleDateString('es-MX')} ${now.toLocaleTimeString('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })}`.slice(0, 40);

  try {
    await updateDoc(doc(db, 'dailyCuts', cutId), {
      status: 'cerrado',
      closedBy: cleanClosedBy,
      closedAt,
      observations: sanitizeText(observations, LIMITS.OBSERVATIONS_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reopenDailyCut(cutId: string): Promise<void> {
  const path = `dailyCuts/${cutId}`;
  try {
    await updateDoc(doc(db, 'dailyCuts', cutId), {
      status: 'abierto',
      closedBy: '',
      closedAt: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- ORDERS (COMANDAS) ---

export async function createOrder(
  uid: string,
  cutId: string,
  params: {
    folio: string;
    shift: ShiftId;
    time: string;
    description: string;
    paymentMethod: ActivePaymentMethod;
    paymentDetail: string;
    amount: number;
  },
): Promise<string> {
  const id = generateSafeId('ord');
  const path = `dailyCuts/${cutId}/orders/${id}`;
  const cleanAmount = roundMoney(params.amount);
  if (!(cleanAmount >= 0.01 && cleanAmount <= LIMITS.MAX_AMOUNT)) {
    throw new Error('El monto de la comanda debe ser mayor a $0.00.');
  }
  const cleanFolio = params.folio.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 32) || 'CMD-001';
  const cleanTime = sanitizeHHMM(params.time);
  const cleanDetail =
    params.paymentMethod === 'otro'
      ? sanitizeText(params.paymentDetail, LIMITS.PAYMENT_DETAIL_MAX)
      : '';

  try {
    await setDoc(doc(db, 'dailyCuts', cutId, 'orders', id), {
      ownerId: uid,
      cutId,
      folio: cleanFolio,
      shift: params.shift,
      time: cleanTime,
      description: sanitizeText(params.description, LIMITS.DESCRIPTION_MAX),
      paymentMethod: params.paymentMethod,
      paymentDetail: cleanDetail,
      amount: cleanAmount,
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createSplitOrders(
  uid: string,
  cutId: string,
  legs: {
    folio: string;
    shift: ShiftId;
    time: string;
    description: string;
    paymentMethod: ActivePaymentMethod;
    paymentDetail: string;
    amount: number;
  }[],
): Promise<string[]> {
  if (!Array.isArray(legs) || legs.length === 0) {
    throw new Error('Debes incluir al menos un método de pago válido.');
  }

  const batch = writeBatch(db);
  const createdIds: string[] = [];

  for (const leg of legs) {
    const cleanAmount = roundMoney(leg.amount);
    if (!(cleanAmount >= 0.01 && cleanAmount <= LIMITS.MAX_AMOUNT)) {
      throw new Error('Cada parte del pago dividido debe ser mayor a $0.00.');
    }
    const id = generateSafeId('ord');
    createdIds.push(id);
    const cleanFolio = leg.folio.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 32) || 'CMD-001';
    const cleanTime = sanitizeHHMM(leg.time);
    const cleanDetail =
      leg.paymentMethod === 'otro'
        ? sanitizeText(leg.paymentDetail, LIMITS.PAYMENT_DETAIL_MAX)
        : '';

    batch.set(doc(db, 'dailyCuts', cutId, 'orders', id), {
      ownerId: uid,
      cutId,
      folio: cleanFolio,
      shift: leg.shift,
      time: cleanTime,
      description: sanitizeText(leg.description, LIMITS.DESCRIPTION_MAX),
      paymentMethod: leg.paymentMethod,
      paymentDetail: cleanDetail,
      amount: cleanAmount,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return createdIds;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `dailyCuts/${cutId}/orders`);
  }
}

export async function updateOrder(
  cutId: string,
  orderId: string,
  params: {
    shift: ShiftId;
    time: string;
    description: string;
    paymentMethod: ActivePaymentMethod;
    paymentDetail: string;
    amount: number;
  },
): Promise<void> {
  const path = `dailyCuts/${cutId}/orders/${orderId}`;
  const cleanAmount = roundMoney(params.amount);
  if (!(cleanAmount >= 0.01 && cleanAmount <= LIMITS.MAX_AMOUNT)) {
    throw new Error('El monto de la comanda debe ser mayor a $0.00.');
  }
  const cleanTime = sanitizeHHMM(params.time);
  const cleanDetail =
    params.paymentMethod === 'otro'
      ? sanitizeText(params.paymentDetail, LIMITS.PAYMENT_DETAIL_MAX)
      : '';

  try {
    await updateDoc(doc(db, 'dailyCuts', cutId, 'orders', orderId), {
      shift: params.shift,
      time: cleanTime,
      description: sanitizeText(params.description, LIMITS.DESCRIPTION_MAX),
      paymentMethod: params.paymentMethod,
      paymentDetail: cleanDetail,
      amount: cleanAmount,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteOrder(cutId: string, orderId: string): Promise<void> {
  const path = `dailyCuts/${cutId}/orders/${orderId}`;
  try {
    await deleteDoc(doc(db, 'dailyCuts', cutId, 'orders', orderId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- EXPENSES & RECEIPTS (COMPRAS Y GASTOS DE CAJA) ---

export async function createExpenseWithReceipt(
  uid: string,
  cutId: string,
  params: {
    folio: string;
    shift: ShiftId;
    managerName: string;
    time: string;
    concept: string;
    category: string;
    amount: number;
    receiptType: ReceiptType;
    receiptNote: string;
    attachment: ProcessedAttachment | null;
  },
): Promise<string> {
  const id = generateSafeId('exp');
  const path = `dailyCuts/${cutId}/expenses/${id}`;
  const cleanAmount = roundMoney(params.amount);
  const cleanConcept = sanitizeText(params.concept, LIMITS.CONCEPT_MAX);
  const cleanManager = sanitizeText(params.managerName, LIMITS.NAME_MAX) || 'Sin asignar';
  const cleanCategory = sanitizeText(params.category, LIMITS.CATEGORY_MAX) || 'Otros Gastos';
  const cleanFolio = params.folio.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 32) || 'GTO-001';
  const cleanTime = sanitizeHHMM(params.time);

  if (!cleanConcept) throw new Error('El concepto de compra es obligatorio.');
  if (!(cleanAmount >= 0.01 && cleanAmount <= LIMITS.MAX_AMOUNT)) {
    throw new Error('La cantidad gastada debe ser mayor a $0.00.');
  }

  const ALLOWED_RECEIPT_MIMES = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
    'text/plain',
  ]);
  const hasAttachment = Boolean(params.attachment);
  let cleanAttachmentFileName = '';
  let cleanAttachmentMimeType = '';
  if (params.attachment) {
    cleanAttachmentMimeType = sanitizeText(params.attachment.mimeType, LIMITS.MIME_MAX).toLowerCase();
    if (!ALLOWED_RECEIPT_MIMES.has(cleanAttachmentMimeType)) {
      throw new Error('Formato de comprobante no permitido (solo JPG, PNG, WebP, PDF o TXT).');
    }
    cleanAttachmentFileName =
      sanitizeText(params.attachment.fileName, LIMITS.FILE_NAME_MAX) || 'comprobante';
  }

  try {
    const batch = writeBatch(db);
    const expenseRef = doc(db, 'dailyCuts', cutId, 'expenses', id);

    batch.set(expenseRef, {
      ownerId: uid,
      cutId,
      folio: cleanFolio,
      shift: params.shift,
      managerName: cleanManager,
      time: cleanTime,
      concept: cleanConcept,
      category: cleanCategory,
      amount: cleanAmount,
      receiptType: params.receiptType,
      receiptNote: sanitizeText(params.receiptNote, LIMITS.RECEIPT_NOTE_MAX),
      receiptFileName: cleanAttachmentFileName,
      receiptMimeType: cleanAttachmentMimeType,
      hasAttachment,
      createdAt: serverTimestamp(),
    });

    if (params.attachment) {
      const receiptRef = doc(db, 'dailyCuts', cutId, 'receipts', id);
      batch.set(receiptRef, {
        ownerId: uid,
        cutId,
        expenseId: id,
        fileName: cleanAttachmentFileName,
        mimeType: cleanAttachmentMimeType,
        dataUrl: params.attachment.dataUrl.slice(0, LIMITS.DATA_URL_MAX),
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateExpense(
  cutId: string,
  expenseId: string,
  params: {
    shift: ShiftId;
    managerName: string;
    time: string;
    concept: string;
    category: string;
    amount: number;
    receiptType: ReceiptType;
    receiptNote: string;
  },
): Promise<void> {
  const path = `dailyCuts/${cutId}/expenses/${expenseId}`;
  const cleanAmount = roundMoney(params.amount);
  const cleanConcept = sanitizeText(params.concept, LIMITS.CONCEPT_MAX);
  const cleanManager = sanitizeText(params.managerName, LIMITS.NAME_MAX) || 'Sin asignar';
  const cleanCategory = sanitizeText(params.category, LIMITS.CATEGORY_MAX) || 'Otros Gastos';
  const cleanTime = sanitizeHHMM(params.time);

  if (!cleanConcept) throw new Error('El concepto de compra es obligatorio.');
  if (!(cleanAmount >= 0.01 && cleanAmount <= LIMITS.MAX_AMOUNT)) {
    throw new Error('La cantidad gastada debe ser mayor a $0.00.');
  }

  try {
    await updateDoc(doc(db, 'dailyCuts', cutId, 'expenses', expenseId), {
      shift: params.shift,
      managerName: cleanManager,
      time: cleanTime,
      concept: cleanConcept,
      category: cleanCategory,
      amount: cleanAmount,
      receiptType: params.receiptType,
      receiptNote: sanitizeText(params.receiptNote, LIMITS.RECEIPT_NOTE_MAX),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchExpenseReceipt(
  cutId: string,
  expenseId: string,
): Promise<ExpenseReceiptDoc | null> {
  const path = `dailyCuts/${cutId}/receipts/${expenseId}`;
  try {
    const snap = await getDoc(doc(db, 'dailyCuts', cutId, 'receipts', expenseId));
    if (!snap.exists()) return null;
    return snap.data() as ExpenseReceiptDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function deleteExpense(
  cutId: string,
  expenseId: string,
  hasAttachment: boolean,
): Promise<void> {
  const path = `dailyCuts/${cutId}/expenses/${expenseId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'dailyCuts', cutId, 'expenses', expenseId));
    if (hasAttachment) {
      batch.delete(doc(db, 'dailyCuts', cutId, 'receipts', expenseId));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- CASH MOVEMENTS (ENTRADAS / REPOSICIONES, RETIROS PARCIALES, DEPÓSITOS) ---

export async function createCashMovement(
  uid: string,
  cutId: string,
  params: {
    shift: ShiftId;
    type: CashMovementType;
    time: string;
    concept: string;
    amount: number;
  },
): Promise<string> {
  const id = generateSafeId('mov');
  const path = `dailyCuts/${cutId}/cashMovements/${id}`;
  const cleanConcept = sanitizeText(params.concept, LIMITS.CONCEPT_MAX);
  const cleanAmount = roundMoney(params.amount);
  const cleanTime = sanitizeHHMM(params.time);

  if (!cleanConcept) throw new Error('Ingresa un concepto para el movimiento.');
  if (!(cleanAmount >= 0.01 && cleanAmount <= LIMITS.MAX_AMOUNT)) {
    throw new Error('El monto debe ser mayor a $0.00.');
  }

  try {
    await setDoc(doc(db, 'dailyCuts', cutId, 'cashMovements', id), {
      ownerId: uid,
      cutId,
      shift: params.shift,
      type: params.type,
      time: cleanTime,
      concept: cleanConcept,
      amount: cleanAmount,
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCashMovement(cutId: string, movementId: string): Promise<void> {
  const path = `dailyCuts/${cutId}/cashMovements/${movementId}`;
  try {
    await deleteDoc(doc(db, 'dailyCuts', cutId, 'cashMovements', movementId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- QUICK INITIALIZATION HELPERS ---

export async function seedInitialSetup(
  uid: string,
  branchName: string,
  shift1Name: string,
  shift2Name: string,
  branchPasscode?: string,
): Promise<{ branchId: string }> {
  const branchId = generateSafeId('br');
  const batch = writeBatch(db);
  const cleanBranch = sanitizeText(branchName, LIMITS.NAME_MAX) || 'Sucursal Matriz';

  const branchPayload: Record<string, unknown> = {
    ownerId: uid,
    name: cleanBranch,
    address: '',
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (branchPasscode && branchPasscode.trim()) {
    const hashed = await hashBranchPasscode(branchPasscode);
    branchPayload.passcodeSalt = hashed.passcodeSalt;
    branchPayload.passcodeHash = hashed.passcodeHash;
  }

  batch.set(doc(db, 'branches', branchId), branchPayload);

  const cleanS1 = sanitizeText(shift1Name, LIMITS.NAME_MAX);
  const cleanS2 = sanitizeText(shift2Name, LIMITS.NAME_MAX);

  if (cleanS1) {
    const emp1Ref = doc(collection(db, 'employees'), generateSafeId('emp'));
    batch.set(emp1Ref, {
      ownerId: uid,
      name: cleanS1,
      role: 'Responsable Turno 1',
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  if (cleanS2 && cleanS2.toLowerCase() !== cleanS1.toLowerCase()) {
    const emp2Ref = doc(collection(db, 'employees'), generateSafeId('emp'));
    batch.set(emp2Ref, {
      ownerId: uid,
      name: cleanS2,
      role: 'Responsable Turno 2',
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return { branchId };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'branches');
  }
}

// --- CLEANUP / DELETE NUMERIC RECORDS (PRESERVES EMPLOYEES & BRANCHES) ---

export async function deleteDailyCutWithSubcollections(
  uid: string,
  cutId: string,
): Promise<number> {
  const cutPath = `dailyCuts/${cutId}`;
  try {
    const cutSnap = await getDoc(doc(db, 'dailyCuts', cutId));
    if (cutSnap.exists()) {
      const cutData = cutSnap.data() as { status?: string };
      if (cutData.status === 'cerrado') {
        await reopenDailyCut(cutId);
      }
    }

    const [ordersSnap, expensesSnap, movementsSnap, accountsSnap] = await Promise.all([
      getDocs(query(collection(db, 'dailyCuts', cutId, 'orders'), where('ownerId', '==', uid))),
      getDocs(query(collection(db, 'dailyCuts', cutId, 'expenses'), where('ownerId', '==', uid))),
      getDocs(
        query(collection(db, 'dailyCuts', cutId, 'cashMovements'), where('ownerId', '==', uid)),
      ),
      getDocs(
        query(
          collection(db, 'posAccounts'),
          where('ownerId', '==', uid),
          where('cutId', '==', cutId),
        ),
      ),
    ]);

    // Pack atomic groups so an expense and its paired receipt are never split across batch chunks
    const groups: ReturnType<typeof doc>[][] = [
      ...ordersSnap.docs.map((d) => [d.ref]),
      ...movementsSnap.docs.map((d) => [d.ref]),
      ...accountsSnap.docs.map((d) => [d.ref]),
    ];

    for (const expDoc of expensesSnap.docs) {
      const data = expDoc.data() as { hasAttachment?: boolean };
      if (data.hasAttachment) {
        groups.push([expDoc.ref, doc(db, 'dailyCuts', cutId, 'receipts', expDoc.id)]);
      } else {
        groups.push([expDoc.ref]);
      }
    }

    // Delete all subcollection documents BEFORE deleting parent cut (required by parentCutIsWritable rule).
    // Cap coupled expense+receipt pairs at <= 8 per batch (1 cut + 8*2 partner existsAfter = 17 <= 20 rule reads).
    const CHUNK = 400;
    const MAX_COUPLED_PAIRS = 8;
    let totalDeleted = 0;
    let currentBatch = writeBatch(db);
    let currentOps = 0;
    let pairedCount = 0;
    for (const group of groups) {
      const isPair = group.length > 1;
      if (
        currentOps > 0 &&
        (currentOps + group.length > CHUNK || (isPair && pairedCount >= MAX_COUPLED_PAIRS))
      ) {
        await currentBatch.commit();
        currentBatch = writeBatch(db);
        currentOps = 0;
        pairedCount = 0;
      }
      for (const ref of group) {
        currentBatch.delete(ref);
        currentOps += 1;
        totalDeleted += 1;
      }
      if (isPair) pairedCount += 1;
    }
    if (currentOps > 0) {
      await currentBatch.commit();
    }

    await deleteDoc(doc(db, 'dailyCuts', cutId));
    return totalDeleted;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, cutPath);
  }
}

export async function purgeAllNumericRecords(
  uid: string,
): Promise<{ deletedCuts: number; deletedItems: number }> {
  try {
    const cutsSnap = await getDocs(
      query(collection(db, 'dailyCuts'), where('ownerId', '==', uid)),
    );
    let deletedItems = 0;
    for (const cutDoc of cutsSnap.docs) {
      const cutData = cutDoc.data() as { status?: string };
      if (cutData.status === 'cerrado') {
        await reopenDailyCut(cutDoc.id);
      }
      deletedItems += await deleteDailyCutWithSubcollections(uid, cutDoc.id);
    }
    return {
      deletedCuts: cutsSnap.docs.length,
      deletedItems,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'dailyCuts');
  }
}

export async function deleteProductsByCategory(
  uid: string,
  options?: { category?: string; branchId?: string },
): Promise<number> {
  try {
    const snap = await getDocs(query(collection(db, 'products'), where('ownerId', '==', uid)));
    const targetCategory = options?.category?.trim().toLowerCase() || '';
    const targetBranch = options?.branchId?.trim() || '';
    const refsToDelete = snap.docs
      .filter((d) => {
        const data = d.data() as { category?: string; branchId?: string };
        if (targetCategory && (data.category ?? 'General').trim().toLowerCase() !== targetCategory) {
          return false;
        }
        if (
          targetBranch &&
          targetBranch !== 'all' &&
          data.branchId &&
          data.branchId !== 'all' &&
          data.branchId !== targetBranch
        ) {
          return false;
        }
        return true;
      })
      .map((d) => d.ref);

    if (refsToDelete.length > 0) {
      await deleteRefsInChunks(refsToDelete);
    }
    return refsToDelete.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'products');
  }
}

export async function deleteCustomersBatch(
  uid: string,
  options?: { branchId?: string },
): Promise<number> {
  try {
    const snap = await getDocs(query(collection(db, 'customers'), where('ownerId', '==', uid)));
    const targetBranch = options?.branchId?.trim() || '';
    const refsToDelete = snap.docs
      .filter((d) => {
        const data = d.data() as { branchId?: string };
        if (
          targetBranch &&
          targetBranch !== 'all' &&
          data.branchId &&
          data.branchId !== 'all' &&
          data.branchId !== targetBranch
        ) {
          return false;
        }
        return true;
      })
      .map((d) => d.ref);

    if (refsToDelete.length > 0) {
      await deleteRefsInChunks(refsToDelete);
    }
    return refsToDelete.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'customers');
  }
}

export async function deleteSuppliersBatch(
  uid: string,
  options?: { branchId?: string; category?: string },
): Promise<number> {
  try {
    const snap = await getDocs(query(collection(db, 'suppliers'), where('ownerId', '==', uid)));
    const targetBranch = options?.branchId?.trim() || '';
    const targetCategory = options?.category?.trim().toLowerCase() || '';
    const refsToDelete = snap.docs
      .filter((d) => {
        const data = d.data() as { branchId?: string; category?: string };
        if (targetCategory && (data.category ?? '').trim().toLowerCase() !== targetCategory) {
          return false;
        }
        if (
          targetBranch &&
          targetBranch !== 'all' &&
          data.branchId &&
          data.branchId !== 'all' &&
          data.branchId !== targetBranch
        ) {
          return false;
        }
        return true;
      })
      .map((d) => d.ref);

    if (refsToDelete.length > 0) {
      await deleteRefsInChunks(refsToDelete);
    }
    return refsToDelete.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'suppliers');
  }
}

export async function deleteSalesByScope(
  uid: string,
  options?: { branchId?: string; isAdmin?: boolean },
): Promise<{ deletedOrders: number; affectedCuts: number }> {
  try {
    const cutsSnap = await getDocs(query(collection(db, 'dailyCuts'), where('ownerId', '==', uid)));
    const targetBranch = options?.branchId?.trim() || '';
    const matchingCuts = cutsSnap.docs.filter((d) => {
      const data = d.data() as { branchId?: string };
      if (targetBranch && targetBranch !== 'all' && data.branchId !== targetBranch) {
        return false;
      }
      return true;
    });

    let deletedOrders = 0;
    let affectedCuts = 0;

    for (const cutDoc of matchingCuts) {
      const cutData = cutDoc.data() as { status?: string };
      const ordersSnap = await getDocs(
        query(collection(db, 'dailyCuts', cutDoc.id, 'orders'), where('ownerId', '==', uid)),
      );
      if (ordersSnap.docs.length === 0) continue;

      if (cutData.status === 'cerrado' && !options?.isAdmin) {
        await reopenDailyCut(cutDoc.id);
      }

      await deleteRefsInChunks(ordersSnap.docs.map((d) => d.ref));
      deletedOrders += ordersSnap.docs.length;
      affectedCuts += 1;
    }

    return { deletedOrders, affectedCuts };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'dailyCuts/orders');
  }
}

export async function deleteExpensesByScope(
  uid: string,
  options?: { branchId?: string; category?: string; isAdmin?: boolean },
): Promise<{ deletedExpenses: number; affectedCuts: number }> {
  try {
    const cutsSnap = await getDocs(query(collection(db, 'dailyCuts'), where('ownerId', '==', uid)));
    const targetBranch = options?.branchId?.trim() || '';
    const targetCategory = options?.category?.trim().toLowerCase() || '';
    const matchingCuts = cutsSnap.docs.filter((d) => {
      const data = d.data() as { branchId?: string };
      if (targetBranch && targetBranch !== 'all' && data.branchId !== targetBranch) {
        return false;
      }
      return true;
    });

    let deletedExpenses = 0;
    let affectedCuts = 0;

    for (const cutDoc of matchingCuts) {
      const cutData = cutDoc.data() as { status?: string };
      const expensesSnap = await getDocs(
        query(collection(db, 'dailyCuts', cutDoc.id, 'expenses'), where('ownerId', '==', uid)),
      );
      const matchingExpenses = expensesSnap.docs.filter((d) => {
        if (!targetCategory) return true;
        const data = d.data() as { category?: string };
        return (data.category ?? '').trim().toLowerCase() === targetCategory;
      });
      if (matchingExpenses.length === 0) continue;

      if (cutData.status === 'cerrado' && !options?.isAdmin) {
        await reopenDailyCut(cutDoc.id);
      }

      // Pack coupled expense+receipt pairs in chunks capped at <= 8 pairs per batch
      const CHUNK = 400;
      const MAX_COUPLED_PAIRS = 8;
      let currentBatch = writeBatch(db);
      let currentOps = 0;
      let pairedCount = 0;

      for (const expDoc of matchingExpenses) {
        const data = expDoc.data() as { hasAttachment?: boolean };
        const group = data.hasAttachment
          ? [expDoc.ref, doc(db, 'dailyCuts', cutDoc.id, 'receipts', expDoc.id)]
          : [expDoc.ref];
        const isPair = group.length > 1;
        if (
          currentOps > 0 &&
          (currentOps + group.length > CHUNK || (isPair && pairedCount >= MAX_COUPLED_PAIRS))
        ) {
          await currentBatch.commit();
          currentBatch = writeBatch(db);
          currentOps = 0;
          pairedCount = 0;
        }
        for (const ref of group) {
          currentBatch.delete(ref);
          currentOps += 1;
        }
        if (isPair) pairedCount += 1;
      }
      if (currentOps > 0) {
        await currentBatch.commit();
      }

      deletedExpenses += matchingExpenses.length;
      affectedCuts += 1;
    }

    return { deletedExpenses, affectedCuts };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'dailyCuts/expenses');
  }
}

// --- LOCAL PC SNAPSHOT BACKUP (JSON) ---

export async function exportLocalDatabaseSnapshot(uid: string): Promise<string> {
  const [
    empSnap,
    brSnap,
    cutsSnap,
    prodSnap,
    modSnap,
    custSnap,
    accSnap,
    quoteSnap,
    recSnap,
    supSnap,
    invMovSnap,
    prepSnap,
    auditSnap,
    cfdiSnap,
  ] = await Promise.all([
    getDocs(query(collection(db, 'employees'), where('ownerId', '==', uid))),
    getDocs(query(collection(db, 'branches'), where('ownerId', '==', uid))),
    getDocs(query(collection(db, 'dailyCuts'), where('ownerId', '==', uid))),
    getDocs(query(collection(db, 'products'), where('ownerId', '==', uid))),
    getDocs(query(collection(db, 'modifierGroups'), where('ownerId', '==', uid))),
    getDocs(query(collection(db, 'customers'), where('ownerId', '==', uid))),
    getDocs(query(collection(db, 'posAccounts'), where('ownerId', '==', uid))),
    getDocs(query(collection(db, 'quotes'), where('ownerId', '==', uid))),
    getDocs(query(collection(db, 'receivables'), where('ownerId', '==', uid))),
    getDocs(query(collection(db, 'suppliers'), where('ownerId', '==', uid))),
    getDocs(query(collection(db, 'inventoryMovements'), where('ownerId', '==', uid))),
    getDocs(query(collection(db, 'prepTickets'), where('ownerId', '==', uid))),
    getDocs(query(collection(db, 'auditLogs'), where('ownerId', '==', uid))),
    getDocs(query(collection(db, 'cfdiInvoices'), where('ownerId', '==', uid))),
  ]);

  const branches = brSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      name: data.name,
      address: data.address,
      active: data.active,
      hasPasscode: Boolean(data.passcodeHash),
    };
  });

  const employees = empSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      name: data.name,
      role: data.role,
      accessRole: data.accessRole ?? 'cajero',
      hasPin: Boolean(data.pinHash),
      active: data.active,
    };
  });

  const products = prodSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const modifierGroups = modSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const customers = custSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const posAccounts = accSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const quotes = quoteSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const receivables = recSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const suppliers = supSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const inventoryMovements = invMovSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const prepTickets = prepSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const auditLogs = auditSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const cfdiInvoices = cfdiSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  const dailyCuts = await Promise.all(
    cutsSnap.docs.map(async (cutDoc) => {
      const [ordersSnap, expensesSnap, movsSnap] = await Promise.all([
        getDocs(query(collection(db, 'dailyCuts', cutDoc.id, 'orders'), where('ownerId', '==', uid))),
        getDocs(query(collection(db, 'dailyCuts', cutDoc.id, 'expenses'), where('ownerId', '==', uid))),
        getDocs(
          query(collection(db, 'dailyCuts', cutDoc.id, 'cashMovements'), where('ownerId', '==', uid)),
        ),
      ]);
      const cutData = cutDoc.data();
      return {
        id: cutDoc.id,
        date: cutData.date,
        branchId: cutData.branchId,
        branchName: cutData.branchName,
        shift1Manager: cutData.shift1Manager,
        shift2Manager: cutData.shift2Manager,
        shift1OpeningFund: cutData.shift1OpeningFund,
        shift2OpeningFund: cutData.shift2OpeningFund,
        shift1ActualCash: cutData.shift1ActualCash,
        shift2ActualCash: cutData.shift2ActualCash,
        status: cutData.status,
        observations: cutData.observations,
        closedBy: cutData.closedBy,
        closedAt: cutData.closedAt,
        orders: ordersSnap.docs.map((o) => ({ id: o.id, ...o.data() })),
        expenses: expensesSnap.docs.map((e) => ({ id: e.id, ...e.data() })),
        cashMovements: movsSnap.docs.map((m) => ({ id: m.id, ...m.data() })),
      };
    }),
  );

  const snapshot = {
    app: 'POS & Data — POS y Control Operativo Multi-Giro',
    exportedAt: new Date().toISOString(),
    branches,
    employees,
    products,
    modifierGroups,
    customers,
    posAccounts,
    quotes,
    receivables,
    suppliers,
    inventoryMovements,
    prepTickets,
    auditLogs,
    cfdiInvoices,
    dailyCuts,
  };

  return JSON.stringify(snapshot, null, 2);
}

// --- REGISTERED USERS DATABASE & FULL ADMIN RESET ---

export async function syncUserProfile(
  uid: string,
  fullName: string,
  email: string,
): Promise<void> {
  const path = `users/${uid}`;
  const cleanEmail = sanitizeText(email, 160);
  if (cleanEmail.length < 3) return;
  const cleanName =
    sanitizeText(fullName, LIMITS.NAME_MAX) ||
    cleanEmail.split('@')[0].slice(0, LIMITS.NAME_MAX) ||
    'Usuario';

  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        fullName: cleanName,
        email: cleanEmail,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data() as { fullName?: string; email?: string };
      if (existing.fullName !== cleanName || existing.email !== cleanEmail) {
        await updateDoc(ref, {
          fullName: cleanName,
          email: cleanEmail,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface FullResetResult {
  deletedUsers: number;
  deletedBranches: number;
  deletedEmployees: number;
  deletedCuts: number;
  deletedItems: number;
}

async function deleteRefsInChunks(refs: ReturnType<typeof doc>[]): Promise<void> {
  const CHUNK = 400;
  for (let i = 0; i < refs.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (const ref of refs.slice(i, i + CHUNK)) {
      batch.delete(ref);
    }
    await batch.commit();
  }
}

export async function wipeEntireDatabaseForAdmin(): Promise<FullResetResult> {
  try {
    // 1. Delete all dailyCuts across every account (subcollections first, then parent cuts)
    const cutsSnap = await getDocs(collection(db, 'dailyCuts'));
    let deletedItems = 0;

    for (const cutDoc of cutsSnap.docs) {
      const cutId = cutDoc.id;
      const [ordersSnap, expensesSnap, movementsSnap] = await Promise.all([
        getDocs(collection(db, 'dailyCuts', cutId, 'orders')),
        getDocs(collection(db, 'dailyCuts', cutId, 'expenses')),
        getDocs(collection(db, 'dailyCuts', cutId, 'cashMovements')),
      ]);

      const groups: ReturnType<typeof doc>[][] = [
        ...ordersSnap.docs.map((d) => [d.ref]),
        ...movementsSnap.docs.map((d) => [d.ref]),
      ];
      for (const expDoc of expensesSnap.docs) {
        const data = expDoc.data() as { hasAttachment?: boolean };
        if (data.hasAttachment) {
          groups.push([expDoc.ref, doc(db, 'dailyCuts', cutId, 'receipts', expDoc.id)]);
        } else {
          groups.push([expDoc.ref]);
        }
      }

      const MAX_OPS = 400;
      const MAX_COUPLED_PAIRS = 8;
      let batch = writeBatch(db);
      let ops = 0;
      let pairedCount = 0;
      for (const group of groups) {
        const isPair = group.length > 1;
        if (ops > 0 && (ops + group.length > MAX_OPS || (isPair && pairedCount >= MAX_COUPLED_PAIRS))) {
          await batch.commit();
          batch = writeBatch(db);
          ops = 0;
          pairedCount = 0;
        }
        for (const ref of group) {
          batch.delete(ref);
          ops += 1;
          deletedItems += 1;
        }
        if (isPair) pairedCount += 1;
      }
      if (ops > 0) {
        await batch.commit();
      }
      await deleteDoc(cutDoc.ref);
    }

    // 2. Delete all branches, employees, products, modifiers, customers, posAccounts, quotes, commercial collections, extended modules, and user profiles.
    // Note: /auditLogs are intentionally preserved because firestore.rules keeps them immutable for compliance.
    const [
      branchesSnap,
      employeesSnap,
      usersSnap,
      productsSnap,
      modifiersSnap,
      customersSnap,
      accountsSnap,
      quotesSnap,
      receivablesSnap,
      suppliersSnap,
      invMovSnap,
      prepSnap,
      cfdiSnap,
      promotionsSnap,
      refundsSnap,
      attendanceSnap,
      tipsSnap,
      purchaseOrdersSnap,
      liveEventsSnap,
      floorTablesSnap,
      deliveryOrdersSnap,
      securitySettingsSnap,
    ] = await Promise.all([
      getDocs(collection(db, 'branches')),
      getDocs(collection(db, 'employees')),
      getDocs(collection(db, 'users')),
      getDocs(collection(db, 'products')),
      getDocs(collection(db, 'modifierGroups')),
      getDocs(collection(db, 'customers')),
      getDocs(collection(db, 'posAccounts')),
      getDocs(collection(db, 'quotes')),
      getDocs(collection(db, 'receivables')),
      getDocs(collection(db, 'suppliers')),
      getDocs(collection(db, 'inventoryMovements')),
      getDocs(collection(db, 'prepTickets')),
      getDocs(collection(db, 'cfdiInvoices')),
      getDocs(collection(db, 'promotions')),
      getDocs(collection(db, 'refunds')),
      getDocs(collection(db, 'attendanceLogs')),
      getDocs(collection(db, 'tipCommissions')),
      getDocs(collection(db, 'purchaseOrders')),
      getDocs(collection(db, 'liveEvents')),
      getDocs(collection(db, 'floorTables')),
      getDocs(collection(db, 'deliveryOrders')),
      getDocs(collection(db, 'securitySettings')),
    ]);

    await deleteRefsInChunks(securitySettingsSnap.docs.map((d) => d.ref));
    await deleteRefsInChunks(deliveryOrdersSnap.docs.map((d) => d.ref));
    await deleteRefsInChunks(floorTablesSnap.docs.map((d) => d.ref));
    await deleteRefsInChunks(liveEventsSnap.docs.map((d) => d.ref));
    await deleteRefsInChunks(purchaseOrdersSnap.docs.map((d) => d.ref));
    await deleteRefsInChunks(tipsSnap.docs.map((d) => d.ref));
    await deleteRefsInChunks(attendanceSnap.docs.map((d) => d.ref));
    await deleteRefsInChunks(refundsSnap.docs.map((d) => d.ref));
    await deleteRefsInChunks(promotionsSnap.docs.map((d) => d.ref));
    await deleteRefsInChunks(cfdiSnap.docs.map((d) => d.ref));
    await deleteRefsInChunks(prepSnap.docs.map((d) => d.ref));
    await deleteRefsInChunks(invMovSnap.docs.map((d) => d.ref));
    await deleteRefsInChunks(suppliersSnap.docs.map((d) => d.ref));
    await deleteRefsInChunks(receivablesSnap.docs.map((d) => d.ref));
    await deleteRefsInChunks(quotesSnap.docs.map((d) => d.ref));
    await deleteRefsInChunks(accountsSnap.docs.map((d) => d.ref));
    await deleteRefsInChunks(customersSnap.docs.map((d) => d.ref));
    await deleteRefsInChunks(productsSnap.docs.map((d) => d.ref));
    await deleteRefsInChunks(modifiersSnap.docs.map((d) => d.ref));
    await deleteRefsInChunks(branchesSnap.docs.map((d) => d.ref));
    await deleteRefsInChunks(employeesSnap.docs.map((d) => d.ref));
    await deleteRefsInChunks(usersSnap.docs.map((d) => d.ref));

    return {
      deletedUsers: usersSnap.docs.length,
      deletedBranches: branchesSnap.docs.length,
      deletedEmployees: employeesSnap.docs.length,
      deletedCuts: cutsSnap.docs.length,
      deletedItems:
        deletedItems +
        quotesSnap.docs.length +
        receivablesSnap.docs.length +
        suppliersSnap.docs.length +
        invMovSnap.docs.length +
        prepSnap.docs.length +
        cfdiSnap.docs.length +
        promotionsSnap.docs.length +
        refundsSnap.docs.length +
        attendanceSnap.docs.length +
        tipsSnap.docs.length +
        purchaseOrdersSnap.docs.length +
        liveEventsSnap.docs.length +
        floorTablesSnap.docs.length +
        deliveryOrdersSnap.docs.length +
        securitySettingsSnap.docs.length +
        accountsSnap.docs.length +
        customersSnap.docs.length +
        productsSnap.docs.length +
        modifiersSnap.docs.length,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'database-reset');
  }
}

// --- EDITABLE .TXT DATABASE (TWO-WAY SYNC FOR WINDOWS NOTEPAD & ANDROID) ---

export interface TxtImportResult {
  createdBranches: number;
  updatedBranches: number;
  createdEmployees: number;
  updatedEmployees: number;
  updatedCuts: number;
}

export async function buildEditableTxtDatabaseSnapshot(
  uid: string,
  accountEmail: string,
): Promise<string> {
  const [empSnap, brSnap, cutsSnap, prodSnap, custSnap] = await Promise.all([
    getDocs(query(collection(db, 'employees'), where('ownerId', '==', uid))),
    getDocs(query(collection(db, 'branches'), where('ownerId', '==', uid))),
    getDocs(query(collection(db, 'dailyCuts'), where('ownerId', '==', uid))),
    getDocs(query(collection(db, 'products'), where('ownerId', '==', uid))),
    getDocs(query(collection(db, 'customers'), where('ownerId', '==', uid))),
  ]);

  const branches: Branch[] = brSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<Branch, 'id'>) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));

  const employees: Employee[] = empSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<Employee, 'id'>) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));

  const products: Product[] = prodSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));

  const customers: CustomerRecord[] = custSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<CustomerRecord, 'id'>) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));

  const dailyCuts = await Promise.all(
    cutsSnap.docs.map(async (cutDoc) => {
      const cutData = { id: cutDoc.id, ...(cutDoc.data() as Omit<DailyCut, 'id'>) };
      const [ordersSnap, expensesSnap, movsSnap] = await Promise.all([
        getDocs(query(collection(db, 'dailyCuts', cutDoc.id, 'orders'), where('ownerId', '==', uid))),
        getDocs(query(collection(db, 'dailyCuts', cutDoc.id, 'expenses'), where('ownerId', '==', uid))),
        getDocs(
          query(collection(db, 'dailyCuts', cutDoc.id, 'cashMovements'), where('ownerId', '==', uid)),
        ),
      ]);
      return {
        ...cutData,
        orders: ordersSnap.docs.map((o) => ({ id: o.id, ...o.data() }) as never),
        expenses: expensesSnap.docs.map((e) => ({ id: e.id, ...e.data() }) as never),
        cashMovements: movsSnap.docs.map((m) => ({ id: m.id, ...m.data() }) as never),
      };
    }),
  );

  dailyCuts.sort((a, b) => b.date.localeCompare(a.date));

  return serializeDatabaseToTxt({
    accountEmail,
    exportedAt: new Date().toLocaleString('es-MX'),
    branches,
    employees,
    products,
    customers,
    dailyCuts,
  });
}

export async function applyEditableTxtDatabaseChanges(
  uid: string,
  txtContent: string,
  currentBranches: Branch[],
  currentEmployees: Employee[],
  currentCuts: DailyCut[],
): Promise<TxtImportResult> {
  const parsed = parseEditableTxtDatabase(txtContent);
  const result: TxtImportResult = {
    createdBranches: 0,
    updatedBranches: 0,
    createdEmployees: 0,
    updatedEmployees: 0,
    updatedCuts: 0,
  };

  const branchById = new Map(currentBranches.map((b) => [b.id, b]));
  for (const row of parsed.branches) {
    const existing = branchById.get(row.id);
    if (!existing) {
      if (row.id.toUpperCase() === 'NUEVA' || row.id.toUpperCase() === 'NUEVO') {
        const safePass =
          row.newPasscode && !validateBranchPasscode(row.newPasscode)
            ? row.newPasscode
            : undefined;
        await createBranch(uid, row.name, row.address, safePass);
        result.createdBranches += 1;
      }
      continue;
    }

    const hasPassChange = Boolean(row.newPasscode && !validateBranchPasscode(row.newPasscode));
    if (
      existing.name !== row.name ||
      existing.address !== row.address ||
      existing.active !== row.active ||
      hasPassChange
    ) {
      await updateBranch(existing, {
        name: row.name,
        address: row.address,
        active: row.active,
        ...(hasPassChange ? { passcode: row.newPasscode } : {}),
      });
      result.updatedBranches += 1;
    }
  }

  const empById = new Map(currentEmployees.map((e) => [e.id, e]));
  for (const row of parsed.employees) {
    const existing = empById.get(row.id);
    if (!existing) {
      if (row.id.toUpperCase() === 'NUEVO' || row.id.toUpperCase() === 'NUEVA') {
        await createEmployee(uid, row.name, row.role);
        result.createdEmployees += 1;
      }
      continue;
    }

    if (
      existing.name !== row.name ||
      existing.role !== row.role ||
      existing.active !== row.active
    ) {
      await updateEmployee(existing, {
        name: row.name,
        role: row.role,
        active: row.active,
      });
      result.updatedEmployees += 1;
    }
  }

  const cutById = new Map(currentCuts.map((c) => [c.id, c]));
  for (const row of parsed.cuts) {
    const existing = cutById.get(row.id);
    if (!existing || existing.status !== 'abierto') continue;

    let cutChanged = false;
    if (
      existing.shift1Manager !== row.shift1Manager ||
      existing.shift2Manager !== row.shift2Manager
    ) {
      await updateDailyCutManagers(existing.id, row.shift1Manager, row.shift2Manager);
      cutChanged = true;
    }

    if (
      Math.abs(existing.shift1OpeningFund - row.shift1OpeningFund) >= 0.005 ||
      Math.abs(existing.shift2OpeningFund - row.shift2OpeningFund) >= 0.005
    ) {
      await updateDailyCutCashValues(existing.id, {
        shift1OpeningFund: row.shift1OpeningFund,
        shift2OpeningFund: row.shift2OpeningFund,
      });
      cutChanged = true;
    }

    if (existing.observations !== row.observations) {
      await updateDailyCutObservations(existing.id, row.observations);
      cutChanged = true;
    }

    if (cutChanged) {
      result.updatedCuts += 1;
    }
  }

  return result;
}

// --- MULTI-CUT DATASET LOADER (STATISTICS & EXCEL REPORTS) ---

export interface CutDataset {
  cut: DailyCut;
  orders: OrderRecord[];
  expenses: ExpenseRecord[];
  movements: CashMovementRecord[];
  summary: DaySummary;
}

async function getDocsPreferServer(q: ReturnType<typeof query>) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return getDocs(q);
  }
  try {
    return await getDocsFromServer(q);
  } catch {
    return getDocs(q);
  }
}

/**
 * Merges a live in-memory CutDataset (from onSnapshot listeners on the active cut)
 * into a list of fetched historical CutDatasets so views reflect entries & exits immediately.
 */
export function mergeLiveCutDataset(
  datasets: CutDataset[],
  liveDataset?: CutDataset | null,
  shouldIncludeLive?: (ds: CutDataset) => boolean,
): CutDataset[] {
  if (!liveDataset) return datasets;
  if (shouldIncludeLive && !shouldIncludeLive(liveDataset)) return datasets;
  let replaced = false;
  const merged = datasets.map((ds) => {
    if (ds.cut.id === liveDataset.cut.id) {
      replaced = true;
      return liveDataset;
    }
    return ds;
  });
  if (!replaced) {
    merged.push(liveDataset);
  }
  return merged.sort((a, b) => b.cut.date.localeCompare(a.cut.date));
}

/**
 * Fetches subcollections (orders, expenses, cashMovements) for a list of cuts
 * owned by the authenticated user in controlled batches, returning full computed summaries.
 */
export async function fetchCutDatasets(uid: string, cuts: DailyCut[]): Promise<CutDataset[]> {
  if (!uid || cuts.length === 0) return [];

  const results: CutDataset[] = [];
  const BATCH_SIZE = 6;

  for (let i = 0; i < cuts.length; i += BATCH_SIZE) {
    const slice = cuts.slice(i, i + BATCH_SIZE);
    const batchDatasets = await Promise.all(
      slice.map(async (cut) => {
        try {
          const [ordersSnap, expensesSnap, movementsSnap] = await Promise.all([
            getDocsPreferServer(
              query(collection(db, 'dailyCuts', cut.id, 'orders'), where('ownerId', '==', uid)),
            ),
            getDocsPreferServer(
              query(collection(db, 'dailyCuts', cut.id, 'expenses'), where('ownerId', '==', uid)),
            ),
            getDocsPreferServer(
              query(
                collection(db, 'dailyCuts', cut.id, 'cashMovements'),
                where('ownerId', '==', uid),
              ),
            ),
          ]);

          const orders: OrderRecord[] = ordersSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<OrderRecord, 'id'>) }))
            .sort((a, b) => a.time.localeCompare(b.time));
          const expenses: ExpenseRecord[] = expensesSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<ExpenseRecord, 'id'>) }))
            .sort((a, b) => a.time.localeCompare(b.time));
          const movements: CashMovementRecord[] = movementsSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<CashMovementRecord, 'id'>) }))
            .sort((a, b) => a.time.localeCompare(b.time));

          const summary = computeDaySummary(cut, orders, expenses, movements);
          return { cut, orders, expenses, movements, summary };
        } catch (error) {
          handleFirestoreError(error, OperationType.LIST, `dailyCuts/${cut.id}`);
        }
      }),
    );
    results.push(...batchDatasets);
  }

  return results.sort((a, b) => b.cut.date.localeCompare(a.cut.date));
}

// --- POS PRODUCTS & MODIFIER GROUPS ---

function sanitizeModifierGroupIds(ids: string[] | undefined): string[] {
  if (!Array.isArray(ids)) return [];
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const raw of ids) {
    const trimmed = String(raw ?? '').trim().slice(0, 128);
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      clean.push(trimmed);
      if (clean.length >= LIMITS.MAX_MODIFIER_GROUPS_PER_PRODUCT) break;
    }
  }
  return clean;
}

function serializeModifierOptions(options: ModifierOption[]): string {
  const clean = options
    .map((o, idx) => ({
      id: (o.id || `opt_${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || `opt_${idx + 1}`,
      name: sanitizeText(o.name, 48),
      priceDelta: Math.max(0, Math.min(LIMITS.MAX_PRODUCT_PRICE, roundMoney(o.priceDelta))),
    }))
    .filter((o) => o.name.length > 0)
    .slice(0, 24);
  const json = JSON.stringify(clean);
  if (json.length > LIMITS.MODIFIER_OPTIONS_JSON_MAX) {
    throw new Error('Demasiadas opciones en el grupo de modificadores. Reduce el número de opciones.');
  }
  return json;
}

export async function createProduct(
  uid: string,
  params: {
    branchId: string;
    sku: string;
    name: string;
    category: string;
    price: number;
    cost?: number;
    stock?: number;
    minStock?: number;
    trackStock?: boolean;
    barcode?: string;
    color: string;
    modifierGroupIds?: string[];
    active?: boolean;
  },
): Promise<string> {
  const id = generateSafeId('prd');
  const path = `products/${id}`;
  const cleanName = sanitizeText(params.name, LIMITS.PRODUCT_NAME_MAX);
  const cleanCategory =
    sanitizeText(params.category || 'General', LIMITS.PRODUCT_CATEGORY_MAX) || 'General';
  const cleanSku = sanitizeText(params.sku, LIMITS.SKU_MAX);
  const cleanBarcode = sanitizeText(params.barcode ?? '', LIMITS.BARCODE_MAX);
  const cleanBranchId = /^[a-zA-Z0-9_-]{1,128}$/.test(params.branchId) ? params.branchId : 'all';
  const cleanColor = sanitizeText(
    params.color || PRODUCT_COLOR_SWATCHES[0],
    LIMITS.PRODUCT_COLOR_MAX,
  );
  const cleanPrice = Math.max(0, Math.min(LIMITS.MAX_PRODUCT_PRICE, roundMoney(params.price)));
  const cleanCost =
    typeof params.cost === 'number' && Number.isFinite(params.cost)
      ? Math.max(0, Math.min(LIMITS.MAX_PRODUCT_PRICE, roundMoney(params.cost)))
      : 0;
  const cleanStock =
    typeof params.stock === 'number' && Number.isFinite(params.stock)
      ? Math.max(-100000, Math.min(LIMITS.MAX_STOCK, roundMoney(params.stock)))
      : 0;
  const cleanMinStock =
    typeof params.minStock === 'number' && Number.isFinite(params.minStock)
      ? Math.max(0, Math.min(LIMITS.MAX_STOCK, roundMoney(params.minStock)))
      : 0;
  if (!cleanName) throw new Error('El nombre del producto es obligatorio.');

  try {
    await setDoc(doc(db, 'products', id), {
      ownerId: uid,
      branchId: cleanBranchId,
      sku: cleanSku,
      name: cleanName,
      category: cleanCategory,
      price: cleanPrice,
      cost: cleanCost,
      stock: cleanStock,
      minStock: cleanMinStock,
      trackStock: Boolean(params.trackStock),
      barcode: cleanBarcode,
      color: cleanColor,
      modifierGroupIds: sanitizeModifierGroupIds(params.modifierGroupIds),
      active: params.active ?? true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProduct(
  product: Product,
  updates: Partial<{
    branchId: string;
    sku: string;
    name: string;
    category: string;
    price: number;
    cost: number;
    stock: number;
    minStock: number;
    trackStock: boolean;
    barcode: string;
    color: string;
    modifierGroupIds: string[];
    active: boolean;
  }>,
): Promise<void> {
  const path = `products/${product.id}`;
  const cleanName = sanitizeText(updates.name ?? product.name, LIMITS.PRODUCT_NAME_MAX);
  const cleanCategory =
    sanitizeText(updates.category ?? product.category, LIMITS.PRODUCT_CATEGORY_MAX) || 'General';
  const cleanSku = sanitizeText(updates.sku ?? product.sku, LIMITS.SKU_MAX);
  const cleanBarcode = sanitizeText(updates.barcode ?? product.barcode ?? '', LIMITS.BARCODE_MAX);
  const rawBranch = updates.branchId ?? product.branchId;
  const cleanBranchId = /^[a-zA-Z0-9_-]{1,128}$/.test(rawBranch) ? rawBranch : 'all';
  const cleanColor = sanitizeText(updates.color ?? product.color, LIMITS.PRODUCT_COLOR_MAX);
  const cleanPrice = Math.max(
    0,
    Math.min(LIMITS.MAX_PRODUCT_PRICE, roundMoney(updates.price ?? product.price)),
  );
  const rawCost = updates.cost ?? product.cost ?? 0;
  const cleanCost = Math.max(
    0,
    Math.min(LIMITS.MAX_PRODUCT_PRICE, roundMoney(Number.isFinite(rawCost) ? rawCost : 0)),
  );
  const rawStock = updates.stock ?? product.stock ?? 0;
  const cleanStock = Math.max(
    -100000,
    Math.min(LIMITS.MAX_STOCK, roundMoney(Number.isFinite(rawStock) ? rawStock : 0)),
  );
  const rawMinStock = updates.minStock ?? product.minStock ?? 0;
  const cleanMinStock = Math.max(
    0,
    Math.min(LIMITS.MAX_STOCK, roundMoney(Number.isFinite(rawMinStock) ? rawMinStock : 0)),
  );
  if (!cleanName) throw new Error('El nombre del producto es obligatorio.');

  try {
    await updateDoc(doc(db, 'products', product.id), {
      branchId: cleanBranchId,
      sku: cleanSku,
      name: cleanName,
      category: cleanCategory,
      price: cleanPrice,
      cost: cleanCost,
      stock: cleanStock,
      minStock: cleanMinStock,
      trackStock: updates.trackStock ?? Boolean(product.trackStock),
      barcode: cleanBarcode,
      color: cleanColor,
      modifierGroupIds: sanitizeModifierGroupIds(
        updates.modifierGroupIds ?? product.modifierGroupIds,
      ),
      active: updates.active ?? product.active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function decrementProductsStockBatch(
  products: Product[],
  soldItems: { productId: string; qty: number }[],
  kardexContext?: {
    uid: string;
    branchId: string;
    reference: string;
    operatorName: string;
    date: string;
    time: string;
  },
): Promise<{ lowStockAlerts: { name: string; stock: number; minStock: number }[] }> {
  const qtyByProduct = new Map<string, number>();
  for (const it of soldItems) {
    if (!it.productId || !Number.isFinite(it.qty) || it.qty <= 0) continue;
    qtyByProduct.set(it.productId, (qtyByProduct.get(it.productId) ?? 0) + it.qty);
  }

  const entries: { prod: Product; cleanDelta: number }[] = [];
  for (const [productId, soldQty] of qtyByProduct.entries()) {
    const prod = products.find((p) => p.id === productId);
    if (!prod || !prod.trackStock) continue;
    const cleanDelta = roundMoney(-soldQty);
    if (Math.abs(cleanDelta) < 0.01) continue;
    entries.push({ prod, cleanDelta });
  }

  const MAX_PRODUCTS_PER_TX = 8;
  const lowStockAlerts: { name: string; stock: number; minStock: number }[] = [];

  try {
    for (let i = 0; i < entries.length; i += MAX_PRODUCTS_PER_TX) {
      const chunk = entries.slice(i, i + MAX_PRODUCTS_PER_TX);
      const chunkAlerts = await runTransaction(db, async (tx) => {
        // Firestore rule: all tx.get() reads must complete before any writes
        const snaps = await Promise.all(
          chunk.map(({ prod }) => tx.get(doc(db, 'products', prod.id))),
        );
        const pendingAlerts: { name: string; stock: number; minStock: number }[] = [];

        chunk.forEach(({ prod, cleanDelta }, idx) => {
          const snap = snaps[idx];
          if (!snap.exists()) return;
          const liveData = snap.data() as Partial<Product> | undefined;
          const liveStock =
            typeof liveData?.stock === 'number' && Number.isFinite(liveData.stock)
              ? roundMoney(liveData.stock)
              : typeof prod.stock === 'number' && Number.isFinite(prod.stock)
                ? roundMoney(prod.stock)
                : 0;
          const nextStock = Math.max(
            -100000,
            Math.min(LIMITS.MAX_STOCK, roundMoney(liveStock + cleanDelta)),
          );
          const prodRef = doc(db, 'products', prod.id);
          tx.update(prodRef, {
            stock: nextStock,
            updatedAt: serverTimestamp(),
          });

          if (kardexContext && kardexContext.uid) {
            const movId = generateSafeId('kdx');
            const rawCost =
              typeof liveData?.cost === 'number' && Number.isFinite(liveData.cost)
                ? liveData.cost
                : prod.cost ?? 0;
            const unitCost = Math.max(0, Math.min(LIMITS.MAX_PRODUCT_PRICE, roundMoney(rawCost)));
            const cleanBranchId = /^[a-zA-Z0-9_-]{1,128}$/.test(kardexContext.branchId)
              ? kardexContext.branchId
              : 'all';
            const cleanDate = sanitizeIsoDate(kardexContext.date);
            const cleanTime = sanitizeHHMM(kardexContext.time);
            tx.set(doc(db, 'inventoryMovements', movId), {
              ownerId: kardexContext.uid,
              branchId: cleanBranchId,
              productId: prod.id,
              productName: sanitizeText(prod.name, LIMITS.PRODUCT_NAME_MAX) || 'Producto',
              type: 'venta',
              quantityDelta: cleanDelta,
              previousStock: liveStock,
              newStock: nextStock,
              unitCost,
              totalCost: Math.min(100000000, roundMoney(unitCost * Math.abs(cleanDelta))),
              supplierId: '',
              supplierName: '',
              reason: sanitizeText(`Venta POS ${kardexContext.reference}`, LIMITS.CONCEPT_MAX),
              operatorName: sanitizeText(kardexContext.operatorName || 'Caja POS', LIMITS.NAME_MAX),
              date: cleanDate,
              time: cleanTime,
              createdAt: serverTimestamp(),
            });
          }

          const minStock =
            typeof liveData?.minStock === 'number' && Number.isFinite(liveData.minStock)
              ? liveData.minStock
              : typeof prod.minStock === 'number' && Number.isFinite(prod.minStock)
                ? prod.minStock
                : 0;
          if (nextStock <= minStock) {
            pendingAlerts.push({ name: prod.name, stock: nextStock, minStock });
          }
        });

        return pendingAlerts;
      });
      lowStockAlerts.push(...chunkAlerts);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'products');
  }

  return { lowStockAlerts };
}

export async function deleteProduct(productId: string): Promise<void> {
  const path = `products/${productId}`;
  try {
    await deleteDoc(doc(db, 'products', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface BatchUpsertProductInput {
  existingProduct?: Product;
  branchId: string;
  sku: string;
  name: string;
  category: string;
  price: number;
  cost?: number;
  stock?: number;
  minStock?: number;
  trackStock?: boolean;
  barcode?: string;
  color: string;
  active: boolean;
}

export async function upsertProductsBatch(
  uid: string,
  items: BatchUpsertProductInput[],
): Promise<{ created: number; updated: number }> {
  let created = 0;
  let updated = 0;
  const CHUNK_SIZE = 350;
  const MAX_BRANCH_READS = 15;
  const chunks: BatchUpsertProductInput[][] = [];
  let pending: BatchUpsertProductInput[] = [];
  let branchSet = new Set<string>();
  for (const item of items) {
    const bId = /^[a-zA-Z0-9_-]{1,128}$/.test(item.branchId) ? item.branchId : 'all';
    const addsBranch = bId !== 'all' && !branchSet.has(bId);
    if (
      pending.length > 0 &&
      (pending.length >= CHUNK_SIZE || (addsBranch && branchSet.size >= MAX_BRANCH_READS))
    ) {
      chunks.push(pending);
      pending = [];
      branchSet = new Set<string>();
    }
    pending.push(item);
    if (bId !== 'all') branchSet.add(bId);
  }
  if (pending.length > 0) chunks.push(pending);

  for (const chunk of chunks) {
    const batch = writeBatch(db);

    for (const item of chunk) {
      const cleanName = sanitizeText(item.name, LIMITS.PRODUCT_NAME_MAX);
      if (!cleanName) continue;
      const cleanCategory =
        sanitizeText(item.category || 'General', LIMITS.PRODUCT_CATEGORY_MAX) || 'General';
      const cleanSku = sanitizeText(item.sku, LIMITS.SKU_MAX);
      const cleanBarcode = sanitizeText(item.barcode ?? '', LIMITS.BARCODE_MAX);
      const cleanBranchId = /^[a-zA-Z0-9_-]{1,128}$/.test(item.branchId) ? item.branchId : 'all';
      const cleanColor = sanitizeText(
        item.color || PRODUCT_COLOR_SWATCHES[0],
        LIMITS.PRODUCT_COLOR_MAX,
      );
      const cleanPrice = Math.max(0, Math.min(LIMITS.MAX_PRODUCT_PRICE, roundMoney(item.price)));
      const cleanCost =
        typeof item.cost === 'number' && Number.isFinite(item.cost)
          ? Math.max(0, Math.min(LIMITS.MAX_PRODUCT_PRICE, roundMoney(item.cost)))
          : undefined;

      if (item.existingProduct) {
        const cleanStock =
          typeof item.stock === 'number' && Number.isFinite(item.stock)
            ? Math.max(-100000, Math.min(LIMITS.MAX_STOCK, roundMoney(item.stock)))
            : undefined;
        const cleanMinStock =
          typeof item.minStock === 'number' && Number.isFinite(item.minStock)
            ? Math.max(0, Math.min(LIMITS.MAX_STOCK, roundMoney(item.minStock)))
            : undefined;
        batch.update(doc(db, 'products', item.existingProduct.id), {
          branchId: cleanBranchId,
          sku: cleanSku || item.existingProduct.sku,
          name: cleanName,
          category: cleanCategory,
          price: cleanPrice,
          ...(cleanCost !== undefined ? { cost: cleanCost } : {}),
          ...(cleanStock !== undefined ? { stock: cleanStock } : {}),
          ...(cleanMinStock !== undefined ? { minStock: cleanMinStock } : {}),
          ...(item.trackStock !== undefined ? { trackStock: Boolean(item.trackStock) } : {}),
          ...(cleanBarcode ? { barcode: cleanBarcode } : {}),
          color: item.existingProduct.color || cleanColor,
          modifierGroupIds: sanitizeModifierGroupIds(item.existingProduct.modifierGroupIds),
          active: item.active,
          updatedAt: serverTimestamp(),
        });
        updated += 1;
      } else {
        const id = generateSafeId('prd');
        batch.set(doc(db, 'products', id), {
          ownerId: uid,
          branchId: cleanBranchId,
          sku: cleanSku,
          name: cleanName,
          category: cleanCategory,
          price: cleanPrice,
          cost: cleanCost ?? 0,
          stock: typeof item.stock === 'number' && Number.isFinite(item.stock) ? Math.max(-100000, Math.min(LIMITS.MAX_STOCK, roundMoney(item.stock))) : 0,
          minStock: typeof item.minStock === 'number' && Number.isFinite(item.minStock) ? Math.max(0, Math.min(LIMITS.MAX_STOCK, roundMoney(item.minStock))) : 0,
          trackStock: Boolean(item.trackStock),
          barcode: cleanBarcode,
          color: cleanColor,
          modifierGroupIds: [],
          active: item.active,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        created += 1;
      }
    }

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'products');
    }
  }

  return { created, updated };
}

export async function createModifierGroup(
  uid: string,
  params: {
    name: string;
    selectionType: ModifierSelectionType;
    required: boolean;
    options: ModifierOption[];
    active?: boolean;
  },
): Promise<string> {
  const id = generateSafeId('mod');
  const path = `modifierGroups/${id}`;
  const cleanName = sanitizeText(params.name, LIMITS.MODIFIER_GROUP_NAME_MAX);
  if (!cleanName) throw new Error('El nombre del grupo de modificadores es obligatorio.');
  const optionsJson = serializeModifierOptions(params.options);
  if (optionsJson === '[]') {
    throw new Error('Agrega al menos una opción al grupo de modificadores.');
  }

  try {
    await setDoc(doc(db, 'modifierGroups', id), {
      ownerId: uid,
      name: cleanName,
      selectionType: params.selectionType,
      required: Boolean(params.required),
      optionsJson,
      active: params.active ?? true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateModifierGroup(
  group: ModifierGroup,
  updates: Partial<{
    name: string;
    selectionType: ModifierSelectionType;
    required: boolean;
    options: ModifierOption[];
    active: boolean;
  }>,
): Promise<void> {
  const path = `modifierGroups/${group.id}`;
  const cleanName = sanitizeText(updates.name ?? group.name, LIMITS.MODIFIER_GROUP_NAME_MAX);
  if (!cleanName) throw new Error('El nombre del grupo es obligatorio.');
  const optionsJson = updates.options
    ? serializeModifierOptions(updates.options)
    : group.optionsJson;

  try {
    await updateDoc(doc(db, 'modifierGroups', group.id), {
      name: cleanName,
      selectionType: updates.selectionType ?? group.selectionType,
      required: updates.required ?? group.required,
      optionsJson,
      active: updates.active ?? group.active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteModifierGroup(groupId: string): Promise<void> {
  const path = `modifierGroups/${groupId}`;
  try {
    await deleteDoc(doc(db, 'modifierGroups', groupId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedDefaultCafeModifiers(
  uid: string,
  existingGroups: ModifierGroup[],
): Promise<number> {
  const existingNames = new Set(existingGroups.map((g) => g.name.trim().toLowerCase()));
  const starters: {
    name: string;
    selectionType: ModifierSelectionType;
    required: boolean;
    options: ModifierOption[];
  }[] = [
    {
      name: 'Tamaño',
      selectionType: 'single',
      required: false,
      options: [
        { id: 'chico', name: 'Chico (12 oz)', priceDelta: 0 },
        { id: 'mediano', name: 'Mediano (16 oz)', priceDelta: 10 },
        { id: 'grande', name: 'Grande (20 oz)', priceDelta: 18 },
      ],
    },
    {
      name: 'Tipo de Leche',
      selectionType: 'single',
      required: false,
      options: [
        { id: 'entera', name: 'Entera', priceDelta: 0 },
        { id: 'deslactosada', name: 'Deslactosada', priceDelta: 8 },
        { id: 'almendra', name: 'Almendra', priceDelta: 15 },
        { id: 'avena', name: 'Avena', priceDelta: 15 },
      ],
    },
    {
      name: 'Extras',
      selectionType: 'multiple',
      required: false,
      options: [
        { id: 'shot', name: 'Shot extra espresso', priceDelta: 18 },
        { id: 'jarabe', name: 'Jarabe (Vainilla / Caramelo)', priceDelta: 12 },
        { id: 'crema', name: 'Crema batida', priceDelta: 10 },
        { id: 'descaf', name: 'Descafeinado', priceDelta: 0 },
      ],
    },
  ];

  const batch = writeBatch(db);
  let added = 0;
  for (const st of starters) {
    if (existingNames.has(st.name.toLowerCase())) continue;
    const id = generateSafeId('mod');
    batch.set(doc(db, 'modifierGroups', id), {
      ownerId: uid,
      name: st.name,
      selectionType: st.selectionType,
      required: st.required,
      optionsJson: serializeModifierOptions(st.options),
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    added += 1;
  }

  if (added === 0) return 0;

  try {
    await batch.commit();
    return added;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'modifierGroups');
  }
}

export function serializePosMetadataCompact(meta: PosOrderMetadata): string {
  let json = JSON.stringify(meta);
  if (json.length <= LIMITS.POS_ITEMS_JSON_MAX) return json;
  const strippedNotes: PosOrderMetadata = {
    ...meta,
    items: meta.items.map((it) => ({ ...it, note: undefined })),
  };
  json = JSON.stringify(strippedNotes);
  if (json.length <= LIMITS.POS_ITEMS_JSON_MAX) return json;
  const minimalItems = strippedNotes.items.map((it) => ({
    productId: it.productId,
    sku: it.sku,
    name: it.name.slice(0, 48),
    category: it.category.slice(0, 32),
    qty: it.qty,
    unitPrice: it.unitPrice,
    lineTotal: it.lineTotal,
  }));
  while (minimalItems.length > 0) {
    const candidate = JSON.stringify({ ...strippedNotes, items: minimalItems });
    if (candidate.length <= LIMITS.POS_ITEMS_JSON_MAX) return candidate;
    minimalItems.pop();
  }
  const emptyCandidate = JSON.stringify({ ...strippedNotes, items: [] });
  return emptyCandidate.length <= LIMITS.POS_ITEMS_JSON_MAX ? emptyCandidate : '{}';
}

export async function createPosSaleOrders(
  uid: string,
  cutId: string,
  params: {
    baseFolio: string;
    shift: ShiftId;
    time: string;
    description: string;
    payments: { method: ActivePaymentMethod; amount: number; detail?: string }[];
    metadata: PosOrderMetadata;
    accountName?: string;
    reopenedCount?: number;
  },
): Promise<string[]> {
  const validPayments = params.payments
    .map((p) => ({
      method: p.method,
      amount: roundMoney(p.amount),
      detail: sanitizeText(p.detail ?? '', LIMITS.PAYMENT_DETAIL_MAX),
    }))
    .filter((p) => p.amount >= 0.01);

  if (validPayments.length === 0) {
    throw new Error('El importe del cobro debe ser mayor a $0.00.');
  }

  const cleanBaseFolio =
    params.baseFolio
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '')
      .slice(0, 28) || 'POS-001';
  const cleanDescription = sanitizeText(params.description, LIMITS.DESCRIPTION_MAX);
  const cleanTime = sanitizeHHMM(params.time);
  const cleanAccountName = sanitizeText(params.accountName ?? '', LIMITS.ACCOUNT_NAME_MAX);
  const cleanReopenedCount =
    typeof params.reopenedCount === 'number' && params.reopenedCount > 0
      ? Math.min(100, Math.round(params.reopenedCount))
      : 0;
  const posItemsJson = serializePosMetadataCompact(params.metadata);
  const isSplit = validPayments.length > 1;
  const createdIds: string[] = [];

  if (!isSplit) {
    const leg = validPayments[0];
    const id = generateSafeId('ord');
    const path = `dailyCuts/${cutId}/orders/${id}`;
    try {
      await setDoc(doc(db, 'dailyCuts', cutId, 'orders', id), {
        ownerId: uid,
        cutId,
        folio: cleanBaseFolio,
        shift: params.shift,
        time: cleanTime,
        description: cleanDescription,
        paymentMethod: leg.method,
        ...(leg.detail ? { paymentDetail: leg.detail } : {}),
        amount: Math.min(LIMITS.MAX_AMOUNT, leg.amount),
        posItemsJson,
        ...(cleanAccountName ? { accountName: cleanAccountName } : {}),
        ...(cleanReopenedCount > 0 ? { reopenedCount: cleanReopenedCount } : {}),
        createdAt: serverTimestamp(),
      });
      return [id];
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  const batch = writeBatch(db);
  const suffixes = ['A', 'B', 'C', 'D'];
  validPayments.forEach((leg, idx) => {
    const id = generateSafeId('ord');
    createdIds.push(id);
    const folio = `${cleanBaseFolio}-${suffixes[idx] ?? idx + 1}`.slice(0, 32);
    const legDesc = sanitizeText(
      `${cleanDescription} (Pago mixto ${idx + 1}/${validPayments.length})`,
      LIMITS.DESCRIPTION_MAX,
    );
    batch.set(doc(db, 'dailyCuts', cutId, 'orders', id), {
      ownerId: uid,
      cutId,
      folio,
      shift: params.shift,
      time: cleanTime,
      description: legDesc,
      paymentMethod: leg.method,
      ...(leg.detail ? { paymentDetail: leg.detail } : {}),
      amount: Math.min(LIMITS.MAX_AMOUNT, leg.amount),
      ...(idx === 0 ? { posItemsJson } : {}),
      ...(cleanAccountName ? { accountName: cleanAccountName } : {}),
      ...(cleanReopenedCount > 0 ? { reopenedCount: cleanReopenedCount } : {}),
      createdAt: serverTimestamp(),
    });
  });

  try {
    await batch.commit();
    return createdIds;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `dailyCuts/${cutId}/orders`);
  }
}

export async function deleteOrdersBatch(cutId: string, orderIds: string[]): Promise<void> {
  const uniqueIds = Array.from(new Set(orderIds.filter((id) => /^[a-zA-Z0-9_-]{1,128}$/.test(id))));
  if (uniqueIds.length === 0) return;
  const batch = writeBatch(db);
  for (const orderId of uniqueIds) {
    batch.delete(doc(db, 'dailyCuts', cutId, 'orders', orderId));
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `dailyCuts/${cutId}/orders`);
  }
}

// --- POS OPEN / CLOSED ACCOUNTS (CUENTAS / COMANDAS ABIERTAS) ---

function serializeAccountItems(items: PosOrderItemSnapshot[]): string {
  const json = JSON.stringify(items);
  if (json.length <= LIMITS.POS_ACCOUNT_ITEMS_JSON_MAX) return json;
  const stripped = items.map((it) => ({
    productId: it.productId,
    sku: it.sku,
    name: it.name.slice(0, 60),
    category: it.category.slice(0, 36),
    qty: it.qty,
    unitPrice: it.unitPrice,
    ...(typeof it.unitCost === 'number' ? { unitCost: it.unitCost } : {}),
    lineTotal: it.lineTotal,
  }));
  let end = stripped.length;
  let candidate = JSON.stringify(stripped);
  while (candidate.length > LIMITS.POS_ACCOUNT_ITEMS_JSON_MAX && end > 1) {
    end -= 1;
    candidate = JSON.stringify(stripped.slice(0, end));
  }
  return candidate.length <= LIMITS.POS_ACCOUNT_ITEMS_JSON_MAX ? candidate : '[]';
}

function serializeAccountPayments(payments: PosAccountPaymentEntry[]): string {
  const compact = payments.slice(0, 40).map((p) => ({
    ...p,
    ...(p.note ? { note: p.note.slice(0, 90) } : {}),
    ...(p.detail ? { detail: p.detail.slice(0, 60) } : {}),
  }));
  let end = compact.length;
  let candidate = JSON.stringify(compact);
  while (candidate.length > LIMITS.POS_ACCOUNT_PAYMENTS_JSON_MAX && end > 0) {
    end -= 1;
    candidate = JSON.stringify(compact.slice(0, end));
  }
  return candidate.length <= LIMITS.POS_ACCOUNT_PAYMENTS_JSON_MAX ? candidate : '[]';
}

const SAFE_DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

function sanitizeOptionalDocId(value?: string): string {
  const clean = sanitizeText(value ?? '', 128);
  return SAFE_DOC_ID_RE.test(clean) ? clean : '';
}

function sanitizeLinkedOrderIds(ids?: string[]): string[] {
  const valid = (ids ?? [])
    .map((x) => sanitizeText(String(x ?? ''), 128))
    .filter((x) => SAFE_DOC_ID_RE.test(x));
  return Array.from(new Set(valid)).slice(0, 40);
}

export async function createPosAccount(
  uid: string,
  params: {
    branchId: string;
    cutId: string;
    name: string;
    customerId?: string;
    customerName?: string;
    items: PosOrderItemSnapshot[];
    discountType?: 'none' | 'percent' | 'amount';
    discountValue?: number;
    notes?: string;
    openedAt: string;
    status?: 'abierta' | 'cerrada';
    paidAmount?: number;
    payments?: PosAccountPaymentEntry[];
    linkedOrderIds?: string[];
    reopenedCount?: number;
    closedAt?: string;
  },
): Promise<string> {
  const id = generateSafeId('acc');
  const path = `posAccounts/${id}`;
  const cleanName = sanitizeText(params.name, LIMITS.ACCOUNT_NAME_MAX) || 'Cuenta POS';
  const cleanCustomerId = sanitizeOptionalDocId(params.customerId);
  const cleanCustomerName = sanitizeText(params.customerName ?? '', LIMITS.NAME_MAX);
  const cleanNotes = sanitizeText(params.notes ?? '', LIMITS.ACCOUNT_NOTES_MAX);
  const itemsJson = serializeAccountItems(params.items);
  const paymentsJson = serializeAccountPayments(params.payments ?? []);
  const linkedOrderIds = sanitizeLinkedOrderIds(params.linkedOrderIds);

  const cleanDiscountType: 'none' | 'percent' | 'amount' =
    params.discountType === 'percent' || params.discountType === 'amount'
      ? params.discountType
      : 'none';
  const rawDiscount = Number.isFinite(params.discountValue) ? (params.discountValue as number) : 0;
  const cleanDiscountValue =
    cleanDiscountType === 'none'
      ? 0
      : Math.min(
          cleanDiscountType === 'percent' ? 100 : LIMITS.MAX_AMOUNT,
          Math.max(0, roundMoney(rawDiscount)),
        );
  const rawPaid = Number.isFinite(params.paidAmount) ? (params.paidAmount as number) : 0;
  const cleanStatus: 'abierta' | 'cerrada' = params.status === 'cerrada' ? 'cerrada' : 'abierta';
  const cleanOpenedAt = sanitizeText(params.openedAt || '', 40);
  const rawClosedAt = sanitizeText(params.closedAt ?? '', 40);
  const cleanClosedAt =
    cleanStatus === 'cerrada' ? rawClosedAt || cleanOpenedAt || '00:00' : rawClosedAt;

  try {
    await setDoc(doc(db, 'posAccounts', id), {
      ownerId: uid,
      branchId: params.branchId,
      cutId: params.cutId,
      name: cleanName,
      customerId: cleanCustomerId,
      customerName: cleanCustomerName,
      status: cleanStatus,
      itemsJson,
      discountType: cleanDiscountType,
      discountValue: cleanDiscountValue,
      paidAmount: Math.min(LIMITS.MAX_AMOUNT, Math.max(0, roundMoney(rawPaid))),
      paymentsJson,
      linkedOrderIds,
      reopenedCount: 0,
      notes: cleanNotes,
      openedAt: cleanOpenedAt,
      closedAt: cleanClosedAt,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePosAccount(
  accountId: string,
  updates: Partial<{
    name: string;
    customerId: string;
    customerName: string;
    status: 'abierta' | 'cerrada';
    items: PosOrderItemSnapshot[];
    discountType: 'none' | 'percent' | 'amount';
    discountValue: number;
    paidAmount: number;
    payments: PosAccountPaymentEntry[];
    linkedOrderIds: string[];
    reopenedCount: number;
    notes: string;
    closedAt: string;
  }>,
): Promise<void> {
  const path = `posAccounts/${accountId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (updates.name !== undefined) {
    payload.name = sanitizeText(updates.name, LIMITS.ACCOUNT_NAME_MAX) || 'Cuenta POS';
  }
  if (updates.customerId !== undefined) {
    payload.customerId = sanitizeOptionalDocId(updates.customerId);
  }
  if (updates.customerName !== undefined) {
    payload.customerName = sanitizeText(updates.customerName, LIMITS.NAME_MAX);
  }
  if (updates.status !== undefined) {
    payload.status = updates.status === 'cerrada' ? 'cerrada' : 'abierta';
  }
  if (updates.items !== undefined) {
    payload.itemsJson = serializeAccountItems(updates.items);
  }
  if (updates.discountType !== undefined) {
    const cleanType =
      updates.discountType === 'percent' || updates.discountType === 'amount'
        ? updates.discountType
        : 'none';
    payload.discountType = cleanType;
    if (cleanType === 'none') {
      payload.discountValue = 0;
    }
  }
  if (updates.discountValue !== undefined) {
    if (updates.discountType === 'none') {
      payload.discountValue = 0;
    } else {
      const cap = updates.discountType === 'percent' ? 100 : LIMITS.MAX_AMOUNT;
      const safeVal = Number.isFinite(updates.discountValue) ? updates.discountValue : 0;
      payload.discountValue = Math.min(cap, Math.max(0, roundMoney(safeVal)));
    }
  }
  if (updates.paidAmount !== undefined) {
    const safePaid = Number.isFinite(updates.paidAmount) ? updates.paidAmount : 0;
    payload.paidAmount = Math.min(LIMITS.MAX_AMOUNT, Math.max(0, roundMoney(safePaid)));
  }
  if (updates.payments !== undefined) {
    payload.paymentsJson = serializeAccountPayments(updates.payments);
  }
  if (updates.linkedOrderIds !== undefined) {
    payload.linkedOrderIds = sanitizeLinkedOrderIds(updates.linkedOrderIds);
  }
  if (updates.reopenedCount !== undefined && Number.isFinite(updates.reopenedCount)) {
    payload.reopenedCount = Math.max(0, Math.min(100, Math.round(updates.reopenedCount)));
  }
  if (updates.notes !== undefined) {
    payload.notes = sanitizeText(updates.notes, LIMITS.ACCOUNT_NOTES_MAX);
  }
  if (updates.closedAt !== undefined) {
    const cleanClosed = sanitizeText(updates.closedAt, 40);
    payload.closedAt =
      updates.status === 'cerrada' ? cleanClosed || '00:00' : cleanClosed;
  } else if (updates.status === 'cerrada') {
    payload.closedAt = '00:00';
  }

  try {
    await updateDoc(doc(db, 'posAccounts', accountId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePosAccount(accountId: string): Promise<void> {
  const path = `posAccounts/${accountId}`;
  try {
    await deleteDoc(doc(db, 'posAccounts', accountId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function reopenClosedPosAccount(account: PosAccount): Promise<void> {
  // Remove linked cash orders so the cut doesn't double-count while editing, then reopen account
  if (account.linkedOrderIds && account.linkedOrderIds.length > 0) {
    await deleteOrdersBatch(account.cutId, account.linkedOrderIds);
  }
  await updatePosAccount(account.id, {
    status: 'abierta',
    paidAmount: 0,
    payments: [],
    linkedOrderIds: [],
    closedAt: '',
    reopenedCount: (account.reopenedCount || 0) + 1,
  });
}

// --- CUSTOMERS (CARTERA DE CLIENTES) ---

export async function createCustomer(
  uid: string,
  params: {
    branchId: string;
    name: string;
    phone?: string;
    email?: string;
    rfc?: string;
    razonSocial?: string;
    codigoPostal?: string;
    regimenFiscal?: string;
    usoCfdi?: string;
    birthday?: string;
    tags?: string;
    reference?: string;
    notes?: string;
  },
): Promise<string> {
  const id = generateSafeId('cli');
  const path = `customers/${id}`;
  const cleanName = sanitizeText(params.name, LIMITS.NAME_MAX);
  if (!cleanName) throw new Error('El nombre del cliente es obligatorio.');
  const cleanBranchId = /^[a-zA-Z0-9_-]{1,128}$/.test(params.branchId) ? params.branchId : 'all';

  const payload: Record<string, unknown> = {
    ownerId: uid,
    branchId: cleanBranchId,
    name: cleanName,
    phone: sanitizeText(params.phone ?? '', LIMITS.PHONE_MAX),
    reference: sanitizeText(params.reference ?? '', LIMITS.CUSTOMER_REF_MAX),
    notes: sanitizeText(params.notes ?? '', LIMITS.CUSTOMER_NOTES_MAX),
    visitsCount: 0,
    totalSpent: 0,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (params.email !== undefined) payload.email = sanitizeText(params.email, 120);
  if (params.rfc !== undefined) payload.rfc = sanitizeText(params.rfc, 16).toUpperCase();
  if (params.razonSocial !== undefined) payload.razonSocial = sanitizeText(params.razonSocial, 120);
  if (params.codigoPostal !== undefined) payload.codigoPostal = sanitizeText(params.codigoPostal, 10);
  if (params.regimenFiscal !== undefined) payload.regimenFiscal = sanitizeText(params.regimenFiscal, 10);
  if (params.usoCfdi !== undefined) payload.usoCfdi = sanitizeText(params.usoCfdi, 10);
  if (params.birthday !== undefined) {
    const rawBday = params.birthday.trim();
    payload.birthday = /^\d{4}-\d{2}-\d{2}$/.test(rawBday) ? rawBday : '';
  }
  if (params.tags !== undefined) payload.tags = sanitizeText(params.tags, 120);

  try {
    await setDoc(doc(db, 'customers', id), payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCustomer(
  customer: CustomerRecord,
  updates: Partial<{
    branchId: string;
    name: string;
    phone: string;
    email: string;
    rfc: string;
    razonSocial: string;
    codigoPostal: string;
    regimenFiscal: string;
    usoCfdi: string;
    birthday: string;
    tags: string;
    reference: string;
    notes: string;
    visitsCount: number;
    totalSpent: number;
    active: boolean;
  }>,
): Promise<void> {
  const path = `customers/${customer.id}`;
  const cleanName = sanitizeText(updates.name ?? customer.name, LIMITS.NAME_MAX);
  if (!cleanName) throw new Error('El nombre del cliente es obligatorio.');
  const rawBranch = updates.branchId ?? customer.branchId;
  const cleanBranchId = /^[a-zA-Z0-9_-]{1,128}$/.test(rawBranch) ? rawBranch : 'all';

  const payload: Record<string, unknown> = {
    branchId: cleanBranchId,
    name: cleanName,
    phone: sanitizeText(updates.phone ?? customer.phone, LIMITS.PHONE_MAX),
    reference: sanitizeText(updates.reference ?? customer.reference, LIMITS.CUSTOMER_REF_MAX),
    notes: sanitizeText(updates.notes ?? customer.notes, LIMITS.CUSTOMER_NOTES_MAX),
    visitsCount: Math.min(1000000, Math.max(0, Math.round(updates.visitsCount ?? customer.visitsCount))),
    totalSpent: Math.min(100000000, Math.max(0, roundMoney(updates.totalSpent ?? customer.totalSpent))),
    active: updates.active ?? customer.active,
    updatedAt: serverTimestamp(),
  };

  if (updates.email !== undefined) payload.email = sanitizeText(updates.email, 120);
  if (updates.rfc !== undefined) payload.rfc = sanitizeText(updates.rfc, 16).toUpperCase();
  if (updates.razonSocial !== undefined) payload.razonSocial = sanitizeText(updates.razonSocial, 120);
  if (updates.codigoPostal !== undefined) payload.codigoPostal = sanitizeText(updates.codigoPostal, 10);
  if (updates.regimenFiscal !== undefined) payload.regimenFiscal = sanitizeText(updates.regimenFiscal, 10);
  if (updates.usoCfdi !== undefined) payload.usoCfdi = sanitizeText(updates.usoCfdi, 10);
  if (updates.birthday !== undefined) {
    const rawBday = updates.birthday.trim();
    payload.birthday = /^\d{4}-\d{2}-\d{2}$/.test(rawBday) ? rawBday : '';
  }
  if (updates.tags !== undefined) payload.tags = sanitizeText(updates.tags, 120);

  try {
    await updateDoc(doc(db, 'customers', customer.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordCustomerPurchase(
  customer: CustomerRecord,
  amountSpent: number,
): Promise<void> {
  const cleanSpent = roundMoney(amountSpent);
  if (!customer || cleanSpent <= 0) return;
  const path = `customers/${customer.id}`;
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'customers', customer.id);
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const data = snap.data() as Partial<CustomerRecord>;
      const liveVisits =
        typeof data.visitsCount === 'number' && Number.isFinite(data.visitsCount)
          ? Math.max(0, Math.round(data.visitsCount))
          : 0;
      const liveSpent =
        typeof data.totalSpent === 'number' && Number.isFinite(data.totalSpent)
          ? Math.max(0, roundMoney(data.totalSpent))
          : 0;
      tx.update(ref, {
        visitsCount: Math.min(1000000, liveVisits + 1),
        totalSpent: Math.min(100000000, roundMoney(liveSpent + cleanSpent)),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCustomer(customerId: string): Promise<void> {
  const path = `customers/${customerId}`;
  try {
    await deleteDoc(doc(db, 'customers', customerId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- QUOTES (COTIZACIONES PARA CLIENTES) ---

function serializeQuoteItems(items: QuoteItemSnapshot[]): string {
  const compact = items.map((it, idx) => ({
    id: sanitizeText(it.id || `qi_${idx + 1}`, 40) || `qi_${idx + 1}`,
    ...(it.productId ? { productId: sanitizeText(it.productId, 128) } : {}),
    name: sanitizeText(it.name, 90) || 'Concepto',
    ...(it.description?.trim() ? { description: sanitizeText(it.description, 160) } : {}),
    qty: Math.max(0.01, Math.round(it.qty * 100) / 100),
    unitPrice: Math.min(100000000, Math.max(0, roundMoney(it.unitPrice))),
    lineTotal: Math.min(100000000, Math.max(0, roundMoney(it.lineTotal))),
  }));
  let end = compact.length;
  let candidate = JSON.stringify(compact);
  while (candidate.length > LIMITS.QUOTE_ITEMS_JSON_MAX && end > 1) {
    end -= 1;
    candidate = JSON.stringify(compact.slice(0, end));
  }
  return candidate.length <= LIMITS.QUOTE_ITEMS_JSON_MAX ? candidate : '[]';
}

function sanitizeQuoteDate(raw: string): string {
  return sanitizeIsoDate(raw);
}

function sanitizeQuoteValidUntil(raw: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : '';
}

export interface QuoteWriteParams {
  branchId: string;
  folio: string;
  date: string;
  validUntil: string;
  status: QuoteStatus;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  customerEmail?: string;
  customerReference?: string;
  items: QuoteItemSnapshot[];
  subtotal: number;
  discountType: 'none' | 'percent' | 'amount';
  discountValue: number;
  discountAmount: number;
  taxEnabled: boolean;
  taxRate: number;
  taxIncluded: boolean;
  taxAmount: number;
  total: number;
  depositAmount?: number;
  convertedAccountId?: string;
  notes?: string;
}

export async function createQuote(uid: string, params: QuoteWriteParams): Promise<string> {
  const id = generateSafeId('cot');
  const path = `quotes/${id}`;
  const cleanName = sanitizeText(params.customerName, LIMITS.NAME_MAX);
  if (!cleanName) throw new Error('El nombre del cliente es obligatorio para guardar la cotización.');
  const cleanFolio =
    params.folio
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '')
      .slice(0, 32) || 'COT-001';
  const cleanBranchId = /^[a-zA-Z0-9_-]{1,128}$/.test(params.branchId) ? params.branchId : 'all';

  const cleanDiscountType = params.discountType;
  const cleanDiscountValue =
    cleanDiscountType === 'none'
      ? 0
      : Math.min(
          cleanDiscountType === 'percent' ? 100 : 100000000,
          Math.max(0, roundMoney(params.discountValue)),
        );
  const cleanDiscountAmount =
    cleanDiscountType === 'none'
      ? 0
      : Math.min(100000000, Math.max(0, roundMoney(params.discountAmount)));
  const cleanTaxEnabled = Boolean(params.taxEnabled);
  const cleanTaxAmount = cleanTaxEnabled
    ? Math.min(100000000, Math.max(0, roundMoney(params.taxAmount)))
    : 0;

  try {
    await setDoc(doc(db, 'quotes', id), {
      ownerId: uid,
      branchId: cleanBranchId,
      folio: cleanFolio,
      date: sanitizeQuoteDate(params.date),
      validUntil: sanitizeQuoteValidUntil(params.validUntil),
      status: params.status,
      customerId: sanitizeText(params.customerId ?? '', 128),
      customerName: cleanName,
      customerPhone: sanitizeText(params.customerPhone ?? '', LIMITS.PHONE_MAX),
      customerEmail: sanitizeText(params.customerEmail ?? '', LIMITS.QUOTE_EMAIL_MAX),
      customerReference: sanitizeText(params.customerReference ?? '', LIMITS.CUSTOMER_REF_MAX),
      itemsJson: serializeQuoteItems(params.items),
      subtotal: Math.min(100000000, Math.max(0, roundMoney(params.subtotal))),
      discountType: cleanDiscountType,
      discountValue: cleanDiscountValue,
      discountAmount: cleanDiscountAmount,
      taxEnabled: cleanTaxEnabled,
      taxRate: Math.min(50, Math.max(0, roundMoney(params.taxRate))),
      taxIncluded: Boolean(params.taxIncluded),
      taxAmount: cleanTaxAmount,
      total: Math.min(100000000, Math.max(0, roundMoney(params.total))),
      depositAmount: Math.min(100000000, Math.max(0, roundMoney(params.depositAmount ?? 0))),
      convertedAccountId: sanitizeText(params.convertedAccountId ?? '', 128),
      notes: sanitizeText(params.notes ?? '', LIMITS.QUOTE_NOTES_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateQuote(
  quote: QuoteRecord,
  updates: Partial<Omit<QuoteWriteParams, 'branchId'>>,
): Promise<void> {
  const path = `quotes/${quote.id}`;
  const cleanName = sanitizeText(updates.customerName ?? quote.customerName, LIMITS.NAME_MAX);
  if (!cleanName) throw new Error('El nombre del cliente es obligatorio.');
  const rawFolio = updates.folio ?? quote.folio;
  const cleanFolio =
    rawFolio
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '')
      .slice(0, 32) || quote.folio;

  const nextDiscountType = updates.discountType ?? quote.discountType;
  const nextDiscountValue =
    nextDiscountType === 'none'
      ? 0
      : Math.min(
          nextDiscountType === 'percent' ? 100 : 100000000,
          Math.max(0, roundMoney(updates.discountValue ?? quote.discountValue)),
        );
  const nextDiscountAmount =
    nextDiscountType === 'none'
      ? 0
      : Math.min(100000000, Math.max(0, roundMoney(updates.discountAmount ?? quote.discountAmount)));
  const nextTaxEnabled = updates.taxEnabled ?? quote.taxEnabled;
  const nextTaxAmount = nextTaxEnabled
    ? Math.min(100000000, Math.max(0, roundMoney(updates.taxAmount ?? quote.taxAmount)))
    : 0;

  if (quote.status === 'aceptada') {
    const acceptedPatch: Record<string, unknown> = {
      notes: sanitizeText(updates.notes ?? quote.notes, LIMITS.QUOTE_NOTES_MAX),
      updatedAt: serverTimestamp(),
    };
    if (updates.convertedAccountId !== undefined) {
      acceptedPatch.convertedAccountId = sanitizeText(updates.convertedAccountId, 128);
    }
    try {
      await updateDoc(doc(db, 'quotes', quote.id), acceptedPatch);
      return;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  try {
    await updateDoc(doc(db, 'quotes', quote.id), {
      folio: cleanFolio,
      date: sanitizeQuoteDate(updates.date ?? quote.date),
      validUntil: sanitizeQuoteValidUntil(updates.validUntil ?? quote.validUntil),
      status: updates.status ?? quote.status,
      customerId: sanitizeText(updates.customerId ?? quote.customerId, 128),
      customerName: cleanName,
      customerPhone: sanitizeText(updates.customerPhone ?? quote.customerPhone, LIMITS.PHONE_MAX),
      customerEmail: sanitizeText(updates.customerEmail ?? quote.customerEmail, LIMITS.QUOTE_EMAIL_MAX),
      customerReference: sanitizeText(
        updates.customerReference ?? quote.customerReference,
        LIMITS.CUSTOMER_REF_MAX,
      ),
      itemsJson:
        updates.items !== undefined ? serializeQuoteItems(updates.items) : quote.itemsJson,
      subtotal: Math.min(100000000, Math.max(0, roundMoney(updates.subtotal ?? quote.subtotal))),
      discountType: nextDiscountType,
      discountValue: nextDiscountValue,
      discountAmount: nextDiscountAmount,
      taxEnabled: nextTaxEnabled,
      taxRate: Math.min(50, Math.max(0, roundMoney(updates.taxRate ?? quote.taxRate))),
      taxIncluded: updates.taxIncluded ?? quote.taxIncluded,
      taxAmount: nextTaxAmount,
      total: Math.min(100000000, Math.max(0, roundMoney(updates.total ?? quote.total))),
      depositAmount: Math.min(
        100000000,
        Math.max(0, roundMoney(updates.depositAmount ?? quote.depositAmount ?? 0)),
      ),
      convertedAccountId: sanitizeText(
        updates.convertedAccountId ?? quote.convertedAccountId ?? '',
        128,
      ),
      notes: sanitizeText(updates.notes ?? quote.notes, LIMITS.QUOTE_NOTES_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteQuote(quoteId: string): Promise<void> {
  const path = `quotes/${quoteId}`;
  try {
    await deleteDoc(doc(db, 'quotes', quoteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- RECEIVABLES (CUENTAS POR COBRAR / CRÉDITOS / FIADOS / APARTADOS) ---

function serializeReceivablePayments(payments: ReceivablePaymentEntry[]): string {
  const compact = payments.slice(0, 40).map((p) => ({
    id: sanitizeText(p.id, 40) || generateSafeId('abn'),
    date: sanitizeIsoDate(p.date),
    time: sanitizeHHMM(p.time),
    amount: Math.min(100000000, Math.max(0.01, roundMoney(p.amount))),
    method: p.method,
    ...(p.note?.trim() ? { note: sanitizeText(p.note, 90) } : {}),
    ...(p.operatorName?.trim() ? { operatorName: sanitizeText(p.operatorName, 60) } : {}),
  }));
  let end = compact.length;
  let candidate = JSON.stringify(compact);
  while (candidate.length > LIMITS.RECEIVABLE_PAYMENTS_JSON_MAX && end > 0) {
    end -= 1;
    candidate = JSON.stringify(compact.slice(0, end));
  }
  return candidate.length <= LIMITS.RECEIVABLE_PAYMENTS_JSON_MAX ? candidate : '[]';
}

export async function createReceivable(
  uid: string,
  params: {
    branchId: string;
    folio: string;
    customerId?: string;
    customerName: string;
    customerPhone?: string;
    concept: string;
    totalAmount: number;
    initialPayment?: ReceivablePaymentEntry | null;
    dueDate?: string;
    notes?: string;
  },
): Promise<string> {
  const id = generateSafeId('cxc');
  const path = `receivables/${id}`;
  const cleanName = sanitizeText(params.customerName, LIMITS.NAME_MAX);
  const cleanConcept = sanitizeText(params.concept, LIMITS.CONCEPT_MAX);
  const cleanTotal = Math.min(100000000, Math.max(0, roundMoney(params.totalAmount)));
  if (!cleanName) throw new Error('El nombre del cliente es obligatorio.');
  if (!cleanConcept) throw new Error('Ingresa el concepto del crédito o apartado.');
  if (cleanTotal < 0.01) throw new Error('El monto total debe ser mayor a $0.00.');

  const cleanFolio =
    params.folio
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '')
      .slice(0, 32) || 'CXC-001';
  const cleanBranchId = /^[a-zA-Z0-9_-]{1,128}$/.test(params.branchId) ? params.branchId : 'all';
  const cleanDueDate = /^\d{4}-\d{2}-\d{2}$/.test(params.dueDate ?? '') ? params.dueDate! : '';

  const initialPayments =
    params.initialPayment && params.initialPayment.amount >= 0.01 ? [params.initialPayment] : [];
  const paidAmount = Math.min(
    cleanTotal,
    roundMoney(initialPayments.reduce((acc, p) => acc + p.amount, 0)),
  );
  const balance = Math.max(0, roundMoney(cleanTotal - paidAmount));
  const status: ReceivableStatus =
    balance <= 0.009 ? 'pagada' : paidAmount > 0 ? 'parcial' : 'pendiente';

  try {
    await setDoc(doc(db, 'receivables', id), {
      ownerId: uid,
      branchId: cleanBranchId,
      folio: cleanFolio,
      customerId: sanitizeText(params.customerId ?? '', 128),
      customerName: cleanName,
      customerPhone: sanitizeText(params.customerPhone ?? '', LIMITS.PHONE_MAX),
      concept: cleanConcept,
      totalAmount: cleanTotal,
      paidAmount,
      balance,
      dueDate: cleanDueDate,
      status,
      paymentsJson: serializeReceivablePayments(initialPayments),
      notes: sanitizeText(params.notes ?? '', LIMITS.CUSTOMER_NOTES_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function addReceivablePayment(
  receivable: ReceivableRecord,
  payment: Omit<ReceivablePaymentEntry, 'id'>,
): Promise<{ paidAmount: number; balance: number; status: ReceivableStatus }> {
  const path = `receivables/${receivable.id}`;
  const cleanAmount = roundMoney(payment.amount);
  if (!(cleanAmount >= 0.01 && cleanAmount <= LIMITS.MAX_AMOUNT)) {
    throw new Error('El abono debe ser mayor a $0.00.');
  }

  try {
    return await runTransaction(db, async (tx) => {
      const ref = doc(db, 'receivables', receivable.id);
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        throw new Error('Esta cuenta por cobrar ya no existe.');
      }
      const live = snap.data() as Partial<ReceivableRecord>;
      const liveTotal = roundMoney(Math.max(0, Number(live.totalAmount ?? receivable.totalAmount) || 0));
      const livePaid = roundMoney(Math.max(0, Number(live.paidAmount ?? 0) || 0));
      const liveBalance = roundMoney(Math.max(0, liveTotal - livePaid));
      if (live.status === 'pagada' || liveBalance < 0.01) {
        throw new Error('Esta cuenta por cobrar ya está liquidada.');
      }
      if (cleanAmount > liveBalance + 0.01) {
        throw new Error('El abono supera el saldo pendiente actual.');
      }
      const appliedAmount = Math.min(cleanAmount, liveBalance);
      const existing = parseReceivablePayments(live.paymentsJson);
      const nextPayments: ReceivablePaymentEntry[] = [
        ...existing,
        {
          ...payment,
          id: generateSafeId('abn'),
          amount: appliedAmount,
        },
      ];
      const paidAmount = Math.min(liveTotal, roundMoney(livePaid + appliedAmount));
      const balance = Math.max(0, roundMoney(liveTotal - paidAmount));
      const status: ReceivableStatus =
        balance <= 0.009 ? 'pagada' : paidAmount > 0 ? 'parcial' : 'pendiente';

      tx.update(ref, {
        paidAmount,
        balance,
        status,
        paymentsJson: serializeReceivablePayments(nextPayments),
        updatedAt: serverTimestamp(),
      });
      return { paidAmount, balance, status };
    });
  } catch (error) {
    if (error instanceof Error && (
      error.message.includes('ya está liquidada') ||
      error.message.includes('supera el saldo') ||
      error.message.includes('ya no existe')
    )) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateReceivable(
  receivable: ReceivableRecord,
  updates: Partial<{
    dueDate: string;
    status: ReceivableStatus;
    notes: string;
    customerPhone: string;
  }>,
): Promise<void> {
  const path = `receivables/${receivable.id}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.dueDate !== undefined) {
    payload.dueDate = /^\d{4}-\d{2}-\d{2}$/.test(updates.dueDate) ? updates.dueDate : '';
  }
  if (updates.status !== undefined) {
    payload.status = updates.status;
  }
  if (updates.notes !== undefined) {
    payload.notes = sanitizeText(updates.notes, LIMITS.CUSTOMER_NOTES_MAX);
  }
  if (updates.customerPhone !== undefined) {
    payload.customerPhone = sanitizeText(updates.customerPhone, LIMITS.PHONE_MAX);
  }
  try {
    await updateDoc(doc(db, 'receivables', receivable.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteReceivable(receivableId: string): Promise<void> {
  const path = `receivables/${receivableId}`;
  try {
    await deleteDoc(doc(db, 'receivables', receivableId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- SUPPLIERS (PROVEEDORES) ---

export async function createSupplier(
  uid: string,
  params: {
    branchId: string;
    name: string;
    contactName?: string;
    phone?: string;
    email?: string;
    category?: string;
    rfc?: string;
    notes?: string;
  },
): Promise<string> {
  const id = generateSafeId('sup');
  const path = `suppliers/${id}`;
  const cleanName = sanitizeText(params.name, LIMITS.NAME_MAX);
  if (!cleanName) throw new Error('El nombre del proveedor es obligatorio.');
  const cleanBranchId = /^[a-zA-Z0-9_-]{1,128}$/.test(params.branchId) ? params.branchId : 'all';

  try {
    await setDoc(doc(db, 'suppliers', id), {
      ownerId: uid,
      branchId: cleanBranchId,
      name: cleanName,
      contactName: sanitizeText(params.contactName ?? '', LIMITS.NAME_MAX),
      phone: sanitizeText(params.phone ?? '', LIMITS.PHONE_MAX),
      email: sanitizeText(params.email ?? '', LIMITS.QUOTE_EMAIL_MAX),
      category: sanitizeText(params.category ?? '', LIMITS.CATEGORY_MAX),
      rfc: sanitizeText((params.rfc ?? '').toUpperCase(), LIMITS.RFC_MAX),
      notes: sanitizeText(params.notes ?? '', LIMITS.CUSTOMER_NOTES_MAX),
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSupplier(
  supplier: SupplierRecord,
  updates: Partial<{
    branchId: string;
    name: string;
    contactName: string;
    phone: string;
    email: string;
    category: string;
    rfc: string;
    notes: string;
    active: boolean;
  }>,
): Promise<void> {
  const path = `suppliers/${supplier.id}`;
  const cleanName = sanitizeText(updates.name ?? supplier.name, LIMITS.NAME_MAX);
  if (!cleanName) throw new Error('El nombre del proveedor es obligatorio.');
  const rawBranch = updates.branchId ?? supplier.branchId;
  const cleanBranchId = /^[a-zA-Z0-9_-]{1,128}$/.test(rawBranch) ? rawBranch : 'all';

  try {
    await updateDoc(doc(db, 'suppliers', supplier.id), {
      branchId: cleanBranchId,
      name: cleanName,
      contactName: sanitizeText(updates.contactName ?? supplier.contactName, LIMITS.NAME_MAX),
      phone: sanitizeText(updates.phone ?? supplier.phone, LIMITS.PHONE_MAX),
      email: sanitizeText(updates.email ?? supplier.email, LIMITS.QUOTE_EMAIL_MAX),
      category: sanitizeText(updates.category ?? supplier.category, LIMITS.CATEGORY_MAX),
      rfc: sanitizeText((updates.rfc ?? supplier.rfc).toUpperCase(), LIMITS.RFC_MAX),
      notes: sanitizeText(updates.notes ?? supplier.notes, LIMITS.CUSTOMER_NOTES_MAX),
      active: updates.active ?? supplier.active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSupplier(supplierId: string): Promise<void> {
  const path = `suppliers/${supplierId}`;
  try {
    await deleteDoc(doc(db, 'suppliers', supplierId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- INVENTORY KARDEX & STOCK ADJUSTMENT ---

export async function recordInventoryMovementAndAdjustStock(
  uid: string,
  params: {
    branchId: string;
    product: Product;
    type: InventoryMovementType;
    /** Signed quantity delta (+ for compra/devolucion/positive ajuste, - for merma/venta/negative ajuste) */
    quantityDelta: number;
    unitCost?: number;
    updateProductCost?: boolean;
    supplierId?: string;
    supplierName?: string;
    reason?: string;
    operatorName: string;
    date: string;
    time: string;
  },
): Promise<{ movementId: string; newStock: number }> {
  const movId = generateSafeId('kdx');
  const cleanDelta = roundMoney(params.quantityDelta);
  if (!Number.isFinite(cleanDelta) || Math.abs(cleanDelta) < 0.001) {
    throw new Error('La cantidad del movimiento debe ser diferente de cero.');
  }

  const cleanUnitCost = Math.max(
    0,
    Math.min(LIMITS.MAX_PRODUCT_PRICE, roundMoney(params.unitCost ?? params.product.cost ?? 0)),
  );
  const cleanTotalCost = Math.min(100000000, roundMoney(cleanUnitCost * Math.abs(cleanDelta)));
  const cleanBranchId = /^[a-zA-Z0-9_-]{1,128}$/.test(params.branchId) ? params.branchId : 'all';
  const cleanDate = sanitizeIsoDate(params.date);
  const cleanTime = sanitizeHHMM(params.time);

  try {
    return await runTransaction(db, async (tx) => {
      const prodRef = doc(db, 'products', params.product.id);
      const snap = await tx.get(prodRef);
      if (!snap.exists()) {
        throw new Error('El producto no existe en inventario.');
      }
      const liveProd = snap.data() as Partial<Product>;
      const previousStock =
        typeof liveProd.stock === 'number' && Number.isFinite(liveProd.stock)
          ? roundMoney(liveProd.stock)
          : typeof params.product.stock === 'number' && Number.isFinite(params.product.stock)
            ? roundMoney(params.product.stock)
            : 0;
      const newStock = Math.max(-100000, Math.min(LIMITS.MAX_STOCK, roundMoney(previousStock + cleanDelta)));

      const productUpdates: Record<string, unknown> = {
        stock: newStock,
        trackStock: true,
        updatedAt: serverTimestamp(),
      };
      if (params.updateProductCost && cleanUnitCost > 0) {
        productUpdates.cost = cleanUnitCost;
      }
      tx.update(prodRef, productUpdates);

      tx.set(doc(db, 'inventoryMovements', movId), {
        ownerId: uid,
        branchId: cleanBranchId,
        productId: params.product.id,
        productName: sanitizeText(params.product.name, LIMITS.PRODUCT_NAME_MAX) || 'Producto',
        type: params.type,
        quantityDelta: cleanDelta,
        previousStock,
        newStock,
        unitCost: cleanUnitCost,
        totalCost: cleanTotalCost,
        supplierId: sanitizeText(params.supplierId ?? '', 128),
        supplierName: sanitizeText(params.supplierName ?? '', LIMITS.NAME_MAX),
        reason: sanitizeText(params.reason ?? '', LIMITS.CONCEPT_MAX),
        operatorName: sanitizeText(params.operatorName || 'Operador', LIMITS.NAME_MAX),
        date: cleanDate,
        time: cleanTime,
        createdAt: serverTimestamp(),
      });

      return { movementId: movId, newStock };
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('no existe en inventario')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `inventoryMovements/${movId}`);
  }
}

export async function bulkRestockProductsToTarget(
  uid: string,
  params: {
    branchId: string;
    products: Product[];
    targetStock?: number;
    operatorName: string;
    date: string;
    time: string;
  },
): Promise<{ updatedCount: number; kardexLogged: boolean }> {
  const safeTarget = Math.max(
    1,
    Math.min(LIMITS.MAX_STOCK, roundMoney(params.targetStock ?? 100)),
  );
  const targets = params.products.filter((p) => {
    if (!p.active) return false;
    const current =
      typeof p.stock === 'number' && Number.isFinite(p.stock) ? roundMoney(p.stock) : 0;
    return current < safeTarget;
  });

  if (targets.length === 0) {
    return { updatedCount: 0, kardexLogged: false };
  }

  const cleanBranchId = /^[a-zA-Z0-9_-]{1,128}$/.test(params.branchId) ? params.branchId : 'all';
  const cleanDate = sanitizeIsoDate(params.date);
  const cleanTime = sanitizeHHMM(params.time);
  const cleanOperator = sanitizeText(params.operatorName || 'Operador', LIMITS.NAME_MAX);
  const reason = sanitizeText(
    `Restock masivo a ${safeTarget} unidades`,
    LIMITS.CONCEPT_MAX,
  );

  // For up to 30 products, atomically log Kardex movements alongside product updates
  // (chunks of 5 products = 15 rule reads <= Firestore's 20 rule-read transaction limit).
  // For larger catalogs (>30), batch-update products directly in chunks of 350 (0 rule reads).
  const logKardexPerItem = targets.length <= 30;
  const chunkSize = logKardexPerItem ? 5 : 350;

  try {
    let updatedCount = 0;
    for (let i = 0; i < targets.length; i += chunkSize) {
      const slice = targets.slice(i, i + chunkSize);
      const batch = writeBatch(db);

      for (const prod of slice) {
        const previousStock =
          typeof prod.stock === 'number' && Number.isFinite(prod.stock)
            ? roundMoney(prod.stock)
            : 0;
        const delta = roundMoney(safeTarget - previousStock);
        const unitCost = Math.max(
          0,
          Math.min(LIMITS.MAX_PRODUCT_PRICE, roundMoney(prod.cost ?? 0)),
        );
        const totalCost = Math.min(100000000, roundMoney(unitCost * Math.abs(delta)));

        batch.update(doc(db, 'products', prod.id), {
          stock: safeTarget,
          trackStock: true,
          updatedAt: serverTimestamp(),
        });

        if (logKardexPerItem && delta > 0) {
          const movId = generateSafeId('kdx');
          batch.set(doc(db, 'inventoryMovements', movId), {
            ownerId: uid,
            branchId: cleanBranchId,
            productId: prod.id,
            productName: sanitizeText(prod.name, LIMITS.PRODUCT_NAME_MAX) || 'Producto',
            type: 'ajuste',
            quantityDelta: delta,
            previousStock,
            newStock: safeTarget,
            unitCost,
            totalCost,
            supplierId: '',
            supplierName: '',
            reason,
            operatorName: cleanOperator,
            date: cleanDate,
            time: cleanTime,
            createdAt: serverTimestamp(),
          });
        }
        updatedCount += 1;
      }

      await batch.commit();
    }

    return { updatedCount, kardexLogged: logKardexPerItem };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'products/bulk-restock');
  }
}

// --- PREP TICKETS (KDS COCINA / BARRA / TALLER) ---

function serializePrepTicketItems(items: PrepTicketItemSnapshot[]): string {
  const compact = items.slice(0, 40).map((it) => ({
    name: sanitizeText(it.name, 80) || 'Producto',
    qty: Math.max(0.01, roundMoney(it.qty)),
    ...(it.modifiersSummary?.trim()
      ? { modifiersSummary: sanitizeText(it.modifiersSummary, 100) }
      : {}),
    ...(it.note?.trim() ? { note: sanitizeText(it.note, 100) } : {}),
    ...(it.course ? { course: it.course } : {}),
    ...(typeof it.seatNumber === 'number' && it.seatNumber >= 1 && it.seatNumber <= 30
      ? { seatNumber: Math.round(it.seatNumber) }
      : {}),
    ...(it.itemStatus ? { itemStatus: it.itemStatus } : {}),
  }));
  let end = compact.length;
  let candidate = JSON.stringify(compact);
  while (candidate.length > LIMITS.PREP_ITEMS_JSON_MAX && end > 1) {
    end -= 1;
    candidate = JSON.stringify(compact.slice(0, end));
  }
  return candidate.length <= LIMITS.PREP_ITEMS_JSON_MAX ? candidate : '[]';
}

export async function createPrepTicket(
  uid: string,
  params: {
    branchId: string;
    cutId?: string;
    folio: string;
    accountName: string;
    customerName?: string;
    station?: string;
    items: PrepTicketItemSnapshot[];
    notes?: string;
    createdTime: string;
  },
): Promise<string> {
  const id = generateSafeId('kds');
  const path = `prepTickets/${id}`;
  if (!params.items || params.items.length === 0) {
    throw new Error('Agrega al menos un producto para enviar a preparación.');
  }
  const cleanFolio =
    params.folio
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '')
      .slice(0, 32) || 'KDS-001';
  const cleanBranchId = /^[a-zA-Z0-9_-]{1,128}$/.test(params.branchId) ? params.branchId : 'all';
  const cleanTime = sanitizeHHMM(params.createdTime);

  try {
    await setDoc(doc(db, 'prepTickets', id), {
      ownerId: uid,
      branchId: cleanBranchId,
      cutId: sanitizeText(params.cutId ?? '', 128),
      folio: cleanFolio,
      accountName: sanitizeText(params.accountName, LIMITS.ACCOUNT_NAME_MAX) || 'Mostrador',
      customerName: sanitizeText(params.customerName ?? '', LIMITS.NAME_MAX),
      station: sanitizeText(params.station ?? 'General', 40) || 'General',
      status: 'pendiente',
      itemsJson: serializePrepTicketItems(params.items),
      notes: sanitizeText(params.notes ?? '', LIMITS.CUSTOMER_NOTES_MAX),
      createdTime: cleanTime,
      completedTime: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePrepTicketStatus(
  ticketId: string,
  status: PrepTicketStatus,
  completedTime?: string,
): Promise<void> {
  const path = `prepTickets/${ticketId}`;
  const cleanCompleted =
    completedTime && /^\d{2}:\d{2}$/.test(completedTime) ? completedTime : '';
  try {
    await updateDoc(doc(db, 'prepTickets', ticketId), {
      status,
      ...(status === 'listo' || status === 'entregado'
        ? { completedTime: cleanCompleted }
        : { completedTime: '' }),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updatePrepTicketItemsAndStatus(
  ticketId: string,
  items: PrepTicketItemSnapshot[],
  status: PrepTicketStatus,
  completedTime?: string,
): Promise<void> {
  const path = `prepTickets/${ticketId}`;
  const cleanCompleted =
    completedTime && /^\d{2}:\d{2}$/.test(completedTime) ? completedTime : '';
  try {
    await updateDoc(doc(db, 'prepTickets', ticketId), {
      itemsJson: serializePrepTicketItems(items),
      status,
      ...(status === 'listo' || status === 'entregado'
        ? { completedTime: cleanCompleted }
        : { completedTime: '' }),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePrepTicket(ticketId: string): Promise<void> {
  const path = `prepTickets/${ticketId}`;
  try {
    await deleteDoc(doc(db, 'prepTickets', ticketId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- AUDIT LOGS (BITÁCORA DE AUDITORÍA) ---

export async function createAuditLog(
  uid: string,
  params: {
    branchId: string;
    date: string;
    time: string;
    actorName: string;
    actorRole: OperatorRole;
    authorizedBy?: string;
    authorizerRole?: OperatorRole | '';
    action: AuditActionType;
    detail: string;
    reason?: string;
    referenceFolio?: string;
    amount?: number;
  },
): Promise<string> {
  const id = generateSafeId('aud');
  const path = `auditLogs/${id}`;
  const cleanBranchId = /^[a-zA-Z0-9_-]{1,128}$/.test(params.branchId) ? params.branchId : 'all';
  const cleanDate = sanitizeIsoDate(params.date);
  const cleanTime = sanitizeHHMM(params.time);
  const cleanDetail = sanitizeText(params.detail, LIMITS.AUDIT_DETAIL_MAX) || params.action;
  const cleanReason = sanitizeText(params.reason ?? '', 200);
  const cleanFolio = sanitizeText(params.referenceFolio ?? '', 40);
  const cleanAuthRole: OperatorRole | '' =
    params.authorizerRole === 'dueno' ||
    params.authorizerRole === 'encargado' ||
    params.authorizerRole === 'cajero'
      ? params.authorizerRole
      : '';

  try {
    await setDoc(doc(db, 'auditLogs', id), {
      ownerId: uid,
      branchId: cleanBranchId,
      date: cleanDate,
      time: cleanTime,
      actorName: sanitizeText(params.actorName || 'Operador', LIMITS.NAME_MAX) || 'Operador',
      actorRole: params.actorRole,
      authorizedBy: sanitizeText(params.authorizedBy ?? '', LIMITS.NAME_MAX),
      authorizerRole: cleanAuthRole,
      action: params.action,
      detail: cleanDetail,
      reason: cleanReason,
      referenceFolio: cleanFolio,
      amount: Math.min(100000000, Math.max(0, roundMoney(params.amount ?? 0))),
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function clearAuditLogs(
  uid: string,
  options?: { branchId?: string },
): Promise<number> {
  const path = 'auditLogs';
  try {
    const snap = await getDocs(
      query(collection(db, 'auditLogs'), where('ownerId', '==', uid)),
    );
    const branchId = options?.branchId?.trim();
    const refs = snap.docs
      .filter((d) => {
        if (!branchId || branchId === 'all') return true;
        const data = d.data() as { branchId?: string };
        return data.branchId === branchId || data.branchId === 'all';
      })
      .map((d) => d.ref);

    if (refs.length === 0) return 0;
    await deleteRefsInChunks(refs);
    return refs.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- CFDI 4.0 INVOICES (FACTURACIÓN ELECTRÓNICA SAT MÉXICO) ---

export async function createCfdiInvoice(
  uid: string,
  params: {
    branchId: string;
    folio: string;
    ticketFolio?: string;
    date: string;
    rfcReceptor: string;
    razonSocial: string;
    regimenFiscal: string;
    codigoPostal: string;
    usoCfdi: string;
    formaPago: string;
    metodoPago: 'PUE' | 'PPD';
    subtotal: number;
    taxAmount: number;
    total: number;
    status?: CfdiStatus;
    uuidFiscal?: string;
    notes?: string;
  },
): Promise<string> {
  const id = generateSafeId('cfdi');
  const path = `cfdiInvoices/${id}`;
  const cleanRfc = params.rfcReceptor.toUpperCase().replace(/[^A-Z0-9&Ñ]/g, '').slice(0, LIMITS.RFC_MAX);
  const cleanRazon = sanitizeText(params.razonSocial.toUpperCase(), 120);
  const cleanCp = params.codigoPostal.replace(/[^0-9]/g, '').slice(0, 5);
  const cleanSubtotal = Math.min(100000000, Math.max(0, roundMoney(params.subtotal)));
  const cleanTaxAmount = Math.min(100000000, Math.max(0, roundMoney(params.taxAmount)));
  const cleanTotal = Math.min(100000000, Math.max(0, roundMoney(params.total)));
  const cleanUuid = sanitizeText((params.uuidFiscal ?? '').toUpperCase(), LIMITS.UUID_FISCAL_MAX);
  if (cleanRfc.length < 12 || cleanRfc.length > 13) {
    throw new Error('El RFC receptor debe tener 12 caracteres (Persona Moral) o 13 (Persona Física).');
  }
  if (!cleanRazon) throw new Error('La Razón Social / Nombre fiscal es obligatoria.');
  if (cleanCp.length !== 5) throw new Error('El Código Postal fiscal debe tener exactamente 5 dígitos.');
  if (cleanTotal < 0.01) throw new Error('El total a facturar debe ser mayor a $0.00.');
  if (Math.abs(cleanTotal - (cleanSubtotal + cleanTaxAmount)) > 0.02) {
    throw new Error('El total CFDI no coincide con subtotal + IVA.');
  }
  if (cleanUuid && !/^[A-F0-9][A-F0-9-]{6,62}[A-F0-9]$/.test(cleanUuid)) {
    throw new Error('El folio UUID fiscal tiene un formato inválido.');
  }

  const cleanFolio =
    params.folio
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '')
      .slice(0, 32) || 'FAC-001';
  const cleanBranchId = /^[a-zA-Z0-9_-]{1,128}$/.test(params.branchId) ? params.branchId : 'all';
  const cleanDate = sanitizeIsoDate(params.date);

  try {
    await setDoc(doc(db, 'cfdiInvoices', id), {
      ownerId: uid,
      branchId: cleanBranchId,
      folio: cleanFolio,
      ticketFolio: sanitizeText((params.ticketFolio ?? '').toUpperCase(), 32),
      date: cleanDate,
      rfcReceptor: cleanRfc,
      razonSocial: cleanRazon,
      regimenFiscal: sanitizeText(params.regimenFiscal || '616', 10),
      codigoPostal: cleanCp,
      usoCfdi: sanitizeText(params.usoCfdi || 'G03', 10),
      formaPago: sanitizeText(params.formaPago || '01', 10),
      metodoPago: params.metodoPago === 'PPD' ? 'PPD' : 'PUE',
      subtotal: cleanSubtotal,
      taxAmount: cleanTaxAmount,
      total: cleanTotal,
      status: 'pendiente',
      uuidFiscal: cleanUuid,
      notes: sanitizeText(params.notes ?? '', LIMITS.CUSTOMER_NOTES_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCfdiInvoice(
  invoice: CfdiInvoiceRecord,
  updates: Partial<{
    status: CfdiStatus;
    uuidFiscal: string;
    notes: string;
    usoCfdi: string;
    regimenFiscal: string;
    formaPago: string;
    metodoPago: 'PUE' | 'PPD';
  }>,
): Promise<void> {
  const path = `cfdiInvoices/${invoice.id}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.status !== undefined) payload.status = updates.status;
  if (updates.uuidFiscal !== undefined) {
    payload.uuidFiscal = sanitizeText(updates.uuidFiscal.toUpperCase(), LIMITS.UUID_FISCAL_MAX);
  }
  if (updates.notes !== undefined) {
    payload.notes = sanitizeText(updates.notes, LIMITS.CUSTOMER_NOTES_MAX);
  }
  if (updates.usoCfdi !== undefined) payload.usoCfdi = sanitizeText(updates.usoCfdi, 10);
  if (updates.regimenFiscal !== undefined) {
    payload.regimenFiscal = sanitizeText(updates.regimenFiscal, 10);
  }
  if (updates.formaPago !== undefined) payload.formaPago = sanitizeText(updates.formaPago, 10);
  if (updates.metodoPago !== undefined) payload.metodoPago = updates.metodoPago;

  try {
    await updateDoc(doc(db, 'cfdiInvoices', invoice.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCfdiInvoice(invoiceId: string): Promise<void> {
  const path = `cfdiInvoices/${invoiceId}`;
  try {
    await deleteDoc(doc(db, 'cfdiInvoices', invoiceId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}






