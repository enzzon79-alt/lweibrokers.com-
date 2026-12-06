/**
 * Firestore Security Rules TDD Suite — "Dirty Dozen" Verification
 * Run against Firebase Rules Unit Testing (`@firebase/rules-unit-testing`) when an emulator is available.
 */
export interface DirtyDozenScenario {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_SCENARIOS: DirtyDozenScenario[] = [
  {
    id: 1,
    name: 'Shadow Field Injection on User Create',
    collectionPath: 'users/uidA',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      id: 'uidA',
      fullName: 'Atacante',
      email: 'atacante@test.ao',
      phone: '+244900000000',
      walletAvailableKz: 0,
      isAdmin: true,
    },
  },
  {
    id: 2,
    name: 'Identity Spoofing on User Create',
    collectionPath: 'users/uidB',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'uidB', fullName: 'Outro Utilizador' },
  },
  {
    id: 3,
    name: 'PII Blanket Read / List Users',
    collectionPath: 'users',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Unverified Admin Email Spoof',
    collectionPath: 'global_activities',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Client Timestamp Forgery',
    collectionPath: 'users/uidA',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      id: 'uidA',
      createdAt: '1970-01-01T00:00:00.000Z',
    },
  },
  {
    id: 6,
    name: 'ID Poisoning Attack (Oversized / Invalid Path ID)',
    collectionPath: 'users/uidA/plans/../invalid_id_poisoning',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { instanceId: '../invalid_id_poisoning' },
  },
  {
    id: 7,
    name: 'Non-Admin Catalog Tampering',
    collectionPath: 'vip_plans/primeira-vip-1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { dailyGainKz: 999999 },
  },
  {
    id: 8,
    name: 'Terminal State Unlocking on Concluded Plan',
    collectionPath: 'users/uidA/plans/vip-concluded-1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'ATIVO' },
  },
  {
    id: 9,
    name: 'Immutable Ledger Tampering',
    collectionPath: 'users/uidA/history/act-1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { amountKz: 9999999 },
  },
  {
    id: 10,
    name: 'Negative Wallet Balance / Value Poisoning',
    collectionPath: 'users/uidA',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { walletAvailableKz: -500 },
  },
  {
    id: 11,
    name: 'Orphaned Global Activity Without Subcollection Ledger Match',
    collectionPath: 'global_activities/act-orphan',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'act-orphan', userId: 'uidA', amountKz: 5000 },
  },
  {
    id: 12,
    name: 'Unbounded Array Resource Exhaustion on Plan',
    collectionPath: 'users/uidA/plans/vip-1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: {
      countedDates: Array.from({ length: 50 }, (_, i) => `2026-01-${String((i % 28) + 1).padStart(2, '0')}`),
    },
  },
];
