# BizuApp (Cafe Bizu) — Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. Every document in `employees`, `branches`, `dailyCuts`, and subcollections belongs strictly to a verified user (`request.auth.token.email_verified == true`) whose UID matches `ownerId`.
2. A `DailyCut` cannot be created unless its referenced `branchId` exists in `/branches/{branchId}` and belongs to `request.auth.uid`.
3. Every subcollection document (`orders`, `expenses`, `receipts`, `cashMovements`) under `/dailyCuts/{cutId}` inherits ownership via Master Gate `get()` on `/dailyCuts/{cutId}`, and writes are rejected once parent `status == 'cerrado'` unless the caller is an admin.
4. Once a `DailyCut` reaches terminal state `status == 'cerrado'`, non-admin users cannot modify or reopen it.
5. An `ExpenseReceipt` at `/dailyCuts/{cutId}/receipts/{expenseId}` cannot be orphaned; creation requires `existsAfter()` on its sibling `/dailyCuts/{cutId}/expenses/{expenseId}` in the same atomic batch.
6. All `createdAt` and `updatedAt` timestamps must equal `request.time`; `ownerId`, `cutId`, and `createdAt` are immutable after creation.
7. Every string field is strictly bounded by `.size()` and every ID path variable is validated by `isValidId()`.
8. No blanket reads or client-delegated `allow list` queries: every `list` rule validates `resource.data.ownerId == request.auth.uid`.

## 2. The "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. **Identity Spoofing on Employee Create**: Authenticated as `userA`, attempt to create `/employees/emp1` with `ownerId: "userB"`.
2. **Unverified Email Write**: Authenticated with `email_verified: false` (even matching admin email `hypnofloyd@gmail.com`), attempt to create `/branches/br1`.
3. **Shadow Field Injection on DailyCut Update**: Attempt to update `/dailyCuts/cut1` adding ghost field `isVerified: true`.
4. **Orphaned DailyCut Creation**: Attempt to create `/dailyCuts/cut1` referencing non-existent `branchId: "missing-branch"`.
5. **Cross-Tenant Branch Hijack**: Attempt to create `/dailyCuts/cut1` referencing `userB`'s branch ID.
6. **Terminal State Violation**: Non-admin attempts to update `observations` or revert `status` to `'abierto'` on a `DailyCut` whose existing `status == 'cerrado'`.
7. **Post-Close Order Injection**: Non-admin attempts to create `/dailyCuts/cut1/orders/ord1` when parent `/dailyCuts/cut1` has `status == 'cerrado'`.
8. **Orphaned Receipt Write**: Attempt to create `/dailyCuts/cut1/receipts/exp99` without creating `/dailyCuts/cut1/expenses/exp99` in the same batch.
9. **Value Poisoning (Negative/Zero Amount & Oversized String)**: Attempt to create an `Order` with `amount: -50` or `description` length > 140 chars.
10. **ID Poisoning**: Attempt to create `/employees/bad$id!with*invalid#chars` or an ID longer than 128 chars.
11. **Timestamp Forgery & Immutable Field Tampering**: Attempt to create an `Expense` with a client-forged `createdAt` not equal to `request.time`, or update `ownerId` on an existing `Branch`.
12. **Unauthorized List Scraping / Self-Admin Escalation**: `userB` attempts to `list` `userA`'s `dailyCuts` without ownership match, or writes `/admins/userB` to self-promote.
