/**
 * Phase 0 Security TDD Test Suite for BizuApp Firestore Rules
 * Verifies that all 12 "Dirty Dozen" payloads are denied by firestore.rules.
 * Run against Firebase Emulator with @firebase/rules-unit-testing.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'create' | 'update' | 'delete' | 'get' | 'list';
  path: string;
  actor: { uid: string; email: string; email_verified: boolean };
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
  enforcedByPillar: string;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Identity Spoofing on Employee Create',
    operation: 'create',
    path: '/employees/emp1',
    actor: { uid: 'userA', email: 'a@bizu.com', email_verified: true },
    payload: { ownerId: 'userB', name: 'Carlos', role: 'Barista', active: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByPillar: 'Pillar 2 (Identity Integrity)',
  },
  {
    id: 2,
    name: 'Unverified Email Spoofing Admin',
    operation: 'create',
    path: '/branches/br1',
    actor: { uid: 'attacker', email: 'hypnofloyd@gmail.com', email_verified: false },
    payload: { ownerId: 'attacker', name: 'Centro', address: 'Av 1', active: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByPillar: 'Email Spoofing Test (email_verified == true)',
  },
  {
    id: 3,
    name: 'Shadow Field Injection on DailyCut Update',
    operation: 'update',
    path: '/dailyCuts/cut1',
    actor: { uid: 'userA', email: 'a@bizu.com', email_verified: true },
    payload: { observations: 'Ok', isVerified: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByPillar: 'Pillar 2 (Strict Keys / affectedKeys().hasOnly)',
  },
  {
    id: 4,
    name: 'Orphaned DailyCut Creation (Non-existent Branch)',
    operation: 'create',
    path: '/dailyCuts/cut1',
    actor: { uid: 'userA', email: 'a@bizu.com', email_verified: true },
    payload: { ownerId: 'userA', branchId: 'non-existent-branch', date: '2026-12-21', status: 'abierto' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByPillar: 'Global Consistency Invariant (exists branch)',
  },
  {
    id: 5,
    name: 'Cross-Tenant Branch Hijack',
    operation: 'create',
    path: '/dailyCuts/cut2',
    actor: { uid: 'userA', email: 'a@bizu.com', email_verified: true },
    payload: { ownerId: 'userA', branchId: 'branchOwnedByUserB', date: '2026-12-21', status: 'abierto' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByPillar: 'Global Consistency Invariant (branch ownerId check)',
  },
  {
    id: 6,
    name: 'Terminal State Violation on Closed DailyCut',
    operation: 'update',
    path: '/dailyCuts/closedCut1',
    actor: { uid: 'userA', email: 'a@bizu.com', email_verified: true },
    payload: { status: 'abierto', observations: 'Tampered' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByPillar: 'Terminal State Locking',
  },
  {
    id: 7,
    name: 'Post-Close Order Injection',
    operation: 'create',
    path: '/dailyCuts/closedCut1/orders/ord1',
    actor: { uid: 'userA', email: 'a@bizu.com', email_verified: true },
    payload: { ownerId: 'userA', cutId: 'closedCut1', folio: 'CMD-001', shift: '1', time: '10:00', description: 'Latte', paymentMethod: 'efectivo', amount: 65 },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByPillar: 'Pillar 1 (Master Gate parent status == abierto)',
  },
  {
    id: 8,
    name: 'Orphaned ExpenseReceipt Write Without Expense',
    operation: 'create',
    path: '/dailyCuts/cut1/receipts/exp99',
    actor: { uid: 'userA', email: 'a@bizu.com', email_verified: true },
    payload: { ownerId: 'userA', cutId: 'cut1', expenseId: 'exp99', fileName: 'ticket.jpg', mimeType: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,AAAA' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByPillar: 'Pillar 7 (Atomicity Guarantee existsAfter)',
  },
  {
    id: 9,
    name: 'Value Poisoning (Negative Amount / Oversized String)',
    operation: 'create',
    path: '/dailyCuts/cut1/orders/ord2',
    actor: { uid: 'userA', email: 'a@bizu.com', email_verified: true },
    payload: { ownerId: 'userA', cutId: 'cut1', folio: 'CMD-002', shift: '1', time: '10:05', description: 'x'.repeat(200), paymentMethod: 'efectivo', amount: -50 },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByPillar: 'Pillar 2 (Validation Blueprint & Size Bounds)',
  },
  {
    id: 10,
    name: 'ID Poisoning on Path Variable',
    operation: 'create',
    path: '/employees/bad$id!with*invalid#chars',
    actor: { uid: 'userA', email: 'a@bizu.com', email_verified: true },
    payload: { ownerId: 'userA', name: 'Ana', role: 'Cajera', active: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByPillar: 'Pillar 3 (Path Variable Hardening isValidId)',
  },
  {
    id: 11,
    name: 'Timestamp Forgery & Immutable Field Tampering',
    operation: 'update',
    path: '/branches/br1',
    actor: { uid: 'userA', email: 'a@bizu.com', email_verified: true },
    payload: { ownerId: 'userB', name: 'Renamed' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByPillar: 'Immortal Field & Temporal Integrity',
  },
  {
    id: 12,
    name: 'Self-Admin Privilege Escalation',
    operation: 'create',
    path: '/admins/userB',
    actor: { uid: 'userB', email: 'b@bizu.com', email_verified: true },
    payload: { role: 'admin' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByPillar: 'RBAC Anti-Escalation',
  },
];
