# LWEI INVEST — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **PII Isolation**: User documents (`/users/{userId}`) contain PII (`email`, `phone`, `fullName`) and financial balances (`walletAvailableKz`). Only the verified account owner (`request.auth.uid == userId`) or a verified administrator (`isAdmin()`) may `get` or `list` user documents.
2. **Master Gate & Relational Integrity**: Subcollections `/users/{userId}/plans/{planInstanceId}` and `/users/{userId}/history/{activityId}` require the parent `/users/{userId}` document to exist (`exists(...)`), enforce `incoming().userId == userId`, and require `isOwner(userId) || isAdmin()`.
3. **Immutable Audit Trail**: History records (`/users/{userId}/history/{activityId}` and `/global_activities/{activityId}`) cannot be updated or deleted by non-admin users. Global activity creation is atomically bound (`existsAfter`) to the user's history subcollection document.
4. **Terminal State Locking**: Once a user's VIP plan reaches `status == 'CONCLUIDO'`, non-admin users cannot mutate or reactivate that plan.
5. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps must match `request.time`; `createdAt` and `id` / `userId` are immutable on updates.
6. **Privilege Escalation Prevention**: Non-admin users cannot write `/admins/*`, `/vip_classes/*`, `/vip_plans/*`, or `/platform_config/*`, and cannot query `/users` or `/global_activities`.
7. **Zero Trust Schema Enforcement**: Every `create` and `update` invokes `isValid*()` enforcing exact keys (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update), strict types, bounded strings, bounded lists, and `isValidId()` regex checks on path IDs.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Shadow Field Injection on User Create**: Creating `/users/usr1` with extra ghost field `isAdmin: true`. -> Expect `PERMISSION_DENIED`.
2. **Identity Spoofing on User Create**: Authenticated as `uidA`, creating `/users/uidB` or setting `id: 'uidB'`. -> Expect `PERMISSION_DENIED`.
3. **PII Blanket Read**: Authenticated non-admin `uidA` attempting `get(/users/uidB)` or `list(/users)`. -> Expect `PERMISSION_DENIED`.
4. **Unverified Admin Email Spoof**: User with `token.email == 'enzzon79@gmail.com'` but `token.email_verified == false` reading `/global_activities`. -> Expect `PERMISSION_DENIED`.
5. **Client Timestamp Forgery**: Creating `/users/uidA` with `createdAt: new Date(0)` instead of `serverTimestamp()`. -> Expect `PERMISSION_DENIED`.
6. **ID Poisoning Attack**: Creating `/users/uidA/plans/${'a'.repeat(500)}` or invalid characters `'../evil'`. -> Expect `PERMISSION_DENIED`.
7. **Non-Admin Catalog Tampering**: Regular investor writing to `/vip_plans/primeira-vip-1` to change `dailyGainKz: 999999`. -> Expect `PERMISSION_DENIED`.
8. **Terminal State Unlocking**: Investor updating a plan with `status == 'CONCLUIDO'` back to `status: 'ATIVO'`. -> Expect `PERMISSION_DENIED`.
9. **Immutable Ledger Tampering**: Investor updating or deleting `/users/uidA/history/act1` to alter `amountKz`. -> Expect `PERMISSION_DENIED`.
10. **Negative Wallet Balance / Value Poisoning**: Investor updating `/users/uidA` with `walletAvailableKz: -500` or string `"1000"`. -> Expect `PERMISSION_DENIED`.
11. **Orphaned Global Activity**: Investor creating `/global_activities/act999` without atomically creating `/users/uidA/history/act999`. -> Expect `PERMISSION_DENIED`.
12. **Unbounded Array / Resource Exhaustion**: Investor creating a plan with `countedDates` containing 50 entries (> `durationDays` 45). -> Expect `PERMISSION_DENIED`.
