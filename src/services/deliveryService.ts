import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  DELIVERY_PLATFORM_META,
  type DeliveryIntegrationConfig,
  type DeliveryOrderItemSnapshot,
  type DeliveryOrderRecord,
  type DeliveryOrderStatus,
  type DeliveryPlatform,
  type Product,
} from '../types/bizu';
import { getCurrentHHMM, getTodayIsoDate, roundMoney } from '../utils/calculations';

const DELIVERY_ORDERS_COL = 'deliveryOrders';

export function subscribeDeliveryOrders(
  ownerId: string,
  branchId: string,
  onData: (items: DeliveryOrderRecord[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const q = query(
    collection(db, DELIVERY_ORDERS_COL),
    where('ownerId', '==', ownerId),
    where('branchId', '==', branchId),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: DeliveryOrderRecord[] = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DeliveryOrderRecord, 'id'>),
        }))
        .sort((a, b) => {
          const tA = a.createdAt?.toMillis?.() ?? 0;
          const tB = b.createdAt?.toMillis?.() ?? 0;
          return tB - tA;
        });
      onData(list);
    },
    (err) => {
      if (onError) onError(err as Error);
    },
  );
}

export async function createDeliveryOrder(
  ownerId: string,
  params: {
    branchId: string;
    platform: DeliveryPlatform;
    externalFolio: string;
    customerName: string;
    customerPhone?: string;
    deliveryAddress?: string;
    items: DeliveryOrderItemSnapshot[];
    commissionPercent: number;
    notes?: string;
  },
): Promise<string> {
  const safeItems: DeliveryOrderItemSnapshot[] = (params.items || [])
    .filter((item) => item && typeof item.name === 'string' && item.name.trim().length > 0)
    .map((item) => ({
      name: item.name.trim().slice(0, 80),
      qty: Math.max(1, Math.min(999, Math.round(Number(item.qty) || 1))),
      unitPrice: Math.max(0, Math.min(1000000, roundMoney(Number(item.unitPrice) || 0))),
      ...(item.notes ? { notes: String(item.notes).trim().slice(0, 120) } : {}),
    }));

  // Keep serialized itemsJson valid JSON and <= 8000 chars (Firestore rule limit)
  const boundedItems = [...safeItems];
  let itemsJson = JSON.stringify(boundedItems);
  while (itemsJson.length > 8000 && boundedItems.length > 1) {
    boundedItems.pop();
    itemsJson = JSON.stringify(boundedItems);
  }
  if (itemsJson.length > 8000) {
    itemsJson = '[]';
  }

  const subtotal = roundMoney(
    boundedItems.reduce((sum, item) => sum + item.qty * item.unitPrice, 0),
  );
  const commPct = Math.max(0, Math.min(60, roundMoney(Number(params.commissionPercent) || 0)));
  const commissionAmount = roundMoney((subtotal * commPct) / 100);
  const netAmount = roundMoney(Math.max(0, subtotal - commissionAmount));

  const fallbackFolio = `DLV-${Date.now().toString().slice(-6)}`;
  const externalFolio =
    (params.externalFolio || '').trim().toUpperCase().slice(0, 32) || fallbackFolio;

  const rawBranch = (params.branchId || '').trim();
  const cleanBranchId = /^[a-zA-Z0-9_-]{1,128}$/.test(rawBranch) ? rawBranch : 'principal';

  const payload = {
    ownerId,
    branchId: cleanBranchId,
    platform: params.platform,
    externalFolio,
    customerName: (params.customerName || '').trim().slice(0, 80) || 'Cliente Delivery',
    customerPhone: (params.customerPhone || '').trim().slice(0, 32),
    deliveryAddress: (params.deliveryAddress || '').trim().slice(0, 160),
    itemsJson,
    subtotal,
    commissionPercent: commPct,
    commissionAmount,
    netAmount,
    status: 'entrante' as DeliveryOrderStatus,
    linkedCutId: '',
    linkedOrderId: '',
    notes: (params.notes || '').trim().slice(0, 240),
    date: getTodayIsoDate(),
    time: getCurrentHHMM(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const ref = await addDoc(collection(db, DELIVERY_ORDERS_COL), payload);
  return ref.id;
}

export async function updateDeliveryOrderStatus(
  orderId: string,
  updates: {
    status: DeliveryOrderStatus;
    linkedCutId?: string;
    linkedOrderId?: string;
  },
): Promise<void> {
  const patch: Record<string, unknown> = {
    status: updates.status,
    updatedAt: serverTimestamp(),
  };
  if (typeof updates.linkedCutId === 'string') {
    patch.linkedCutId = updates.linkedCutId;
  }
  if (typeof updates.linkedOrderId === 'string') {
    patch.linkedOrderId = updates.linkedOrderId;
  }
  await updateDoc(doc(db, DELIVERY_ORDERS_COL, orderId), patch);
}

export async function deleteDeliveryOrder(orderId: string): Promise<void> {
  await deleteDoc(doc(db, DELIVERY_ORDERS_COL, orderId));
}

const SANDBOX_CUSTOMERS = [
  { name: 'Sofía Martínez', phone: '55-4812-3901', address: 'Av. Reforma 245, Depto 4B' },
  { name: 'Carlos Mendoza', phone: '55-7390-1124', address: 'Calle Roma Norte 88, PB' },
  { name: 'Valeria Gómez', phone: '55-2041-8890', address: 'Insurgentes Sur 1420, Of. 302' },
  { name: 'Diego Hernández', phone: '55-9182-4410', address: 'Av. Álvaro Obregón 115' },
];

export function buildSimulatedDeliveryOrder(
  platform: DeliveryPlatform,
  products: Product[],
  deliveryConfig: DeliveryIntegrationConfig,
): {
  platform: DeliveryPlatform;
  externalFolio: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  items: DeliveryOrderItemSnapshot[];
  commissionPercent: number;
  notes: string;
} {
  const customer = SANDBOX_CUSTOMERS[Math.floor(Math.random() * SANDBOX_CUSTOMERS.length)];
  const activeProducts = products.filter((p) => p.active && p.price > 0);
  const items: DeliveryOrderItemSnapshot[] = [];

  if (activeProducts.length > 0) {
    const count = Math.min(activeProducts.length, Math.floor(Math.random() * 2) + 2);
    const shuffled = [...activeProducts].sort(() => Math.random() - 0.5).slice(0, count);
    for (const p of shuffled) {
      items.push({
        name: p.name,
        qty: Math.floor(Math.random() * 2) + 1,
        unitPrice: p.price,
      });
    }
  } else {
    items.push(
      { name: 'Latte Grande', qty: 2, unitPrice: 68 },
      { name: 'Chilaquiles Verdes c/ Pollo', qty: 1, unitPrice: 145 },
    );
  }

  const prefix = platform === 'uber_eats' ? 'UE' : platform === 'rappi' ? 'RP' : 'DD';
  const code = String(Math.floor(1000 + Math.random() * 9000));
  const comm =
    deliveryConfig.platforms[platform]?.commissionPercent ??
    DELIVERY_PLATFORM_META[platform].defaultCommission;

  return {
    platform,
    externalFolio: `${prefix}-${code}`,
    customerName: customer.name,
    customerPhone: customer.phone,
    deliveryAddress: customer.address,
    items,
    commissionPercent: comm,
    notes: `[Simulador Sandbox] Pedido entrante de ${DELIVERY_PLATFORM_META[platform].label}. Incluir servilletas y cubiertos.`,
  };
}
