import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  type User as FirebaseUser,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { OperationType, auth, db, googleProvider, handleFirestoreError } from '../firebase.ts';
import {
  ADMIN_EMAILS,
  PRIMARY_ADMIN_UID,
  activateVipPlanInFirestore,
  adminPublishInitialCatalog,
  adminSyncVipCatalogOnly,
  bootstrapCatalogIfMissingInFirestore,
  checkIsAdminUser,
  ensureUserProfileExists,
  fetchPublicLandingBundle,
  getLocalDateTime,
  makeEmptyDailyTasks,
  makeReferralCode,
  performDailyTaskClickInFirestore,
  rechargeWalletInFirestore,
  syncExpiredPlansIfNeeded,
  updateUserProfileInFirestore,
  withdrawWalletInFirestore,
} from '../services/firestoreService.ts';
import {
  INITIAL_PLATFORM_CONFIG,
  INITIAL_VIP_CLASSES,
  INITIAL_VIP_PLANS,
  REMOVED_VIP_PLAN_IDS,
} from '../services/adminSeedTemplate.ts';
import type {
  AccountStatus,
  ActivityRecord,
  PlatformConfig,
  PlatformStats,
  RechargeReceiptInfo,
  ReferralRecord,
  UserAccountPublic,
  UserVipPlan,
  VipClassDefinition,
  VipPlanDefinition,
  WalletRequest,
} from '../types/invest.ts';

interface PendingProfileInfo {
  fullName: string;
  phone: string;
  referralCode?: string;
}

interface FirebaseContextValue {
  authReady: boolean;
  firebaseUser: FirebaseUser | null;
  isAdmin: boolean;
  profileLoading: boolean;
  userAccount: UserAccountPublic | null;
  walletRequests: WalletRequest[];
  referrals: ReferralRecord[];
  initialReferralCode: string;
  setPendingReferralCode: (code: string) => void;
  platformConfig: PlatformConfig | null;
  platformStats: PlatformStats | null;
  vipClasses: VipClassDefinition[];
  vipPlans: VipPlanDefinition[];
  catalogEmpty: boolean;
  loginWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (
    fullName: string,
    email: string,
    phone: string,
    password: string,
    referralCode?: string,
  ) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  updateProfileInfo: (fullName: string, phone: string) => Promise<void>;
  rechargeWallet: (
    amountKz: number,
    method: string,
    receipt?: RechargeReceiptInfo,
  ) => Promise<void>;
  withdrawWallet: (amountKz: number, method: string, destination: string) => Promise<void>;
  activateVipPlan: (planId: string) => Promise<void>;
  performDailyTaskClick: () => Promise<{
    clickNumber: number;
    clickGainKz: number;
    cycleCompleted: boolean;
    creditedNowKz: number;
  }>;
  publishInitialCatalog: () => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

export function formatFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code: unknown }).code)
      : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email ou senha incorretos.';
    case 'auth/email-already-in-use':
      return 'Este endereço de email já está registado.';
    case 'auth/weak-password':
      return 'A senha é demasiado fraca. Utilize pelo menos 6 caracteres.';
    case 'auth/invalid-email':
      return 'O endereço de email introduzido não é válido.';
    case 'auth/too-many-requests':
      return 'Demasiadas tentativas seguidas. Aguarde alguns minutos antes de tentar novamente.';
    case 'auth/popup-closed-by-user':
      return 'A janela de autenticação Google foi fechada antes da conclusão.';
    case 'auth/popup-blocked':
      return 'O navegador bloqueou a janela do Google. Permita pop-ups para continuar.';
    case 'auth/operation-not-allowed':
    case 'auth/admin-restricted-operation':
      return 'O método Email/Senha ainda não está ativado no Firebase Console (Authentication > Sign-in method) para o projeto sara-b6777. Ative-o no Console ou entre com Google.';
    default:
      return err instanceof Error ? err.message : 'Ocorreu um erro de autenticação.';
  }
}

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  const [platformConfig, setPlatformConfig] = useState<PlatformConfig | null>(null);
  const [platformStats, setPlatformStats] = useState<PlatformStats | null>(null);
  const [vipClasses, setVipClasses] = useState<VipClassDefinition[]>([]);
  const [vipPlans, setVipPlans] = useState<VipPlanDefinition[]>([]);

  const [userDocData, setUserDocData] = useState<Omit<UserAccountPublic, 'plans' | 'history'> | null>(
    null,
  );
  const [userPlans, setUserPlans] = useState<UserVipPlan[]>([]);
  const [userHistory, setUserHistory] = useState<ActivityRecord[]>([]);
  const [walletRequests, setWalletRequests] = useState<WalletRequest[]>([]);
  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [profileLoading, setProfileLoading] = useState(false);

  const initialReferralCode = useMemo(() => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams(window.location.search);
    return (params.get('ref') || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  }, []);

  const pendingProfileRef = useRef<PendingProfileInfo | null>(null);
  const pendingReferralCodeRef = useRef<string>(initialReferralCode);
  const ensuredUidRef = useRef<string | null>(null);
  const syncedPlanKeyRef = useRef<string | null>(null);
  const catalogBootstrappedRef = useRef(false);
  const catalogV2SyncedRef = useRef(false);
  const [rawHasRemovedPlan, setRawHasRemovedPlan] = useState(false);
  const [rawCatalogLoaded, setRawCatalogLoaded] = useState(false);

  const setPendingReferralCode = useCallback((code: string) => {
    pendingReferralCodeRef.current = code
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '');
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUser(fbUser);

      if (!fbUser) {
        ensuredUidRef.current = null;
        syncedPlanKeyRef.current = null;
        setUserDocData(null);
        setUserPlans([]);
        setUserHistory([]);
        setWalletRequests([]);
        setReferrals([]);
        setIsAdmin(false);
        setProfileLoading(false);
      } else {
        const email = (fbUser.email || '').toLowerCase();
        const instantAdmin =
          fbUser.uid === PRIMARY_ADMIN_UID ||
          (fbUser.emailVerified && ADMIN_EMAILS.includes(email));
        setIsAdmin(instantAdmin);
      }

      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Unauthenticated public landing config & live aggregate stats (bounded one-time fetch)
  useEffect(() => {
    if (!authReady || firebaseUser) return;

    let cancelled = false;
    fetchPublicLandingBundle()
      .then((bundle) => {
        if (cancelled) return;
        if (bundle.config) setPlatformConfig(bundle.config);
        if (bundle.stats) setPlatformStats(bundle.stats);
      })
      .catch(() => {
        // Error already structured via handleFirestoreError if fatal; landing stays clean
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser]);

  const uid = firebaseUser ? firebaseUser.uid : null;

  // Authenticated real-time listeners (onSnapshot only when authReady && signed-in user)
  useEffect(() => {
    if (!authReady || !uid || !firebaseUser) return;

    let cancelled = false;
    setProfileLoading(true);

    const pending = pendingProfileRef.current;
    if (ensuredUidRef.current !== uid) {
      ensuredUidRef.current = uid;
      const bootstrapPromise = catalogBootstrappedRef.current
        ? Promise.resolve()
        : (() => {
            catalogBootstrappedRef.current = true;
            return bootstrapCatalogIfMissingInFirestore();
          })();

      void bootstrapPromise
        .then(() =>
          ensureUserProfileExists(
            firebaseUser,
            new Date().getTimezoneOffset(),
            pending?.fullName,
            pending?.phone,
            pending?.referralCode || pendingReferralCodeRef.current,
          ),
        )
        .then(() => {
          pendingProfileRef.current = null;
        });
    }

    void checkIsAdminUser(firebaseUser).then((adminStatus) => {
      if (!cancelled) setIsAdmin(adminStatus);
    });

    const unsubConfig = onSnapshot(
      doc(db, 'platform_config', 'settings'),
      (snap) => {
        if (snap.exists()) {
          setPlatformConfig(snap.data() as PlatformConfig);
        } else {
          setPlatformConfig(null);
        }
      },
      (error) => handleFirestoreError(error, OperationType.GET, 'platform_config/settings'),
    );

    const unsubStats = onSnapshot(
      doc(db, 'platform_stats', 'summary'),
      (snap) => {
        if (snap.exists()) {
          setPlatformStats(snap.data() as PlatformStats);
        } else {
          setPlatformStats(null);
        }
      },
      (error) => handleFirestoreError(error, OperationType.GET, 'platform_stats/summary'),
    );

    const unsubClasses = onSnapshot(
      query(collection(db, 'vip_classes'), orderBy('order', 'asc'), limit(10)),
      (snap) => {
        setVipClasses(snap.docs.map((d) => d.data() as VipClassDefinition));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'vip_classes'),
    );

    const unsubPlansCatalog = onSnapshot(
      query(collection(db, 'vip_plans'), orderBy('order', 'asc'), limit(50)),
      (snap) => {
        const docs = snap.docs.map((d) => d.data() as VipPlanDefinition);
        const removedSet = new Set<string>(REMOVED_VIP_PLAN_IDS);
        setRawHasRemovedPlan(docs.some((p) => removedSet.has(p.id)));
        setRawCatalogLoaded(true);
        setVipPlans(docs.filter((p) => !removedSet.has(p.id)));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'vip_plans'),
    );

    const unsubUserDoc = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          const tz = typeof data.tzOffsetMinutes === 'number' ? data.tzOffsetMinutes : -60;
          const { localDate } = getLocalDateTime(tz);
          const accountStatus: AccountStatus =
            data.accountStatus === 'SUSPENSO' ? 'SUSPENSO' : 'ATIVO';

          setUserDocData({
            id: String(data.id || uid),
            fullName: String(data.fullName || 'Investidor LWEI'),
            email: String(data.email || firebaseUser.email || ''),
            phone: String(data.phone || ''),
            accountStatus,
            createdAtIso: String(data.createdAtIso || new Date().toISOString()),
            tzOffsetMinutes: tz,
            walletAvailableKz: Number(data.walletAvailableKz || 0),
            totalSimulatedGainsKz: Number(data.totalSimulatedGainsKz || 0),
            activeVirtualInvestmentKz: Number(data.activeVirtualInvestmentKz || 0),
            activePlansCount: Number(data.activePlansCount || 0),
            completedPlansCount: Number(data.completedPlansCount || 0),
            referralCode: String(data.referralCode || makeReferralCode(uid)),
            referredByUid: typeof data.referredByUid === 'string' ? data.referredByUid : '',
            referredByCode: typeof data.referredByCode === 'string' ? data.referredByCode : '',
            referredCount: Number(data.referredCount || 0),
            referralEarningsKz: Number(data.referralEarningsKz || 0),
            dailyTasks:
              data.dailyTasks ||
              makeEmptyDailyTasks(localDate, platformConfig?.dailyTaskClicksRequired || 3),
          });
        }
        setProfileLoading(false);
      },
      (error) => handleFirestoreError(error, OperationType.GET, `users/${uid}`),
    );

    const unsubUserPlans = onSnapshot(
      query(collection(db, 'users', uid, 'plans'), where('userId', '==', uid), limit(100)),
      (snap) => {
        const docs = snap.docs
          .map((d) => d.data() as UserVipPlan)
          .sort((a, b) => Date.parse(b.activatedAtIso) - Date.parse(a.activatedAtIso));
        setUserPlans(docs);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/plans`),
    );

    const unsubUserHistory = onSnapshot(
      query(collection(db, 'users', uid, 'history'), where('userId', '==', uid), limit(100)),
      (snap) => {
        const docs = snap.docs
          .map((d) => d.data() as ActivityRecord)
          .sort((a, b) => Date.parse(b.timestampIso) - Date.parse(a.timestampIso));
        setUserHistory(docs);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/history`),
    );

    const unsubUserReferrals = onSnapshot(
      query(collection(db, 'users', uid, 'referrals'), where('referrerUid', '==', uid), limit(100)),
      (snap) => {
        const docs = snap.docs
          .map((d) => d.data() as ReferralRecord)
          .sort((a, b) => Date.parse(b.joinedAtIso) - Date.parse(a.joinedAtIso));
        setReferrals(docs);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/referrals`),
    );

    const unsubWalletRequests = onSnapshot(
      query(collection(db, 'wallet_requests'), where('userId', '==', uid), limit(50)),
      (snap) => {
        const docs = snap.docs
          .map((d) => d.data() as WalletRequest)
          .sort((a, b) => Date.parse(b.timestampIso) - Date.parse(a.timestampIso));
        setWalletRequests(docs);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'wallet_requests'),
    );

    return () => {
      cancelled = true;
      unsubConfig();
      unsubStats();
      unsubClasses();
      unsubPlansCatalog();
      unsubUserDoc();
      unsubUserPlans();
      unsubUserHistory();
      unsubUserReferrals();
      unsubWalletRequests();
    };
  }, [authReady, uid, firebaseUser]);

  const userAccount: UserAccountPublic | null = useMemo(() => {
    if (!userDocData) return null;
    const activeVirtualInvestmentKz = userPlans
      .filter((p) => p.status === 'ATIVO')
      .reduce((sum, p) => sum + Number(p.investmentKz || 0), 0);

    return {
      ...userDocData,
      activeVirtualInvestmentKz,
      plans: userPlans,
      history: userHistory,
    };
  }, [userDocData, userPlans, userHistory]);

  // Synchronize expired 25-day plans once per local date (strictly outside onSnapshot)
  useEffect(() => {
    if (!userAccount || userAccount.plans.length === 0) return;
    const syncKey = `${userAccount.id}:${userAccount.dailyTasks.trustedLocalDate}:${userAccount.plans.length}`;
    if (syncedPlanKeyRef.current === syncKey) return;
    syncedPlanKeyRef.current = syncKey;
    void syncExpiredPlansIfNeeded(userAccount);
  }, [userAccount]);

  // One-time auto-migration when admin connects if Firestore lacks VIP 1 (5.000 Kz) or holds outdated values
  const catalogNeedsV2Migration = useMemo(() => {
    if (!rawCatalogLoaded) return false;
    if (rawHasRemovedPlan) return true;
    if (platformConfig && platformConfig.planDurationDays !== 25) return true;
    const firstClass = vipClasses.find((c) => c.id === 'primeira');
    if (firstClass && (!firstClass.rangeLabel.includes('5.000') || firstClass.subtitle.includes('45'))) {
      return true;
    }
    const vip1 = vipPlans.find((p) => p.id === 'primeira-vip-1');
    if (
      !vip1 ||
      vip1.investmentKz !== 5000 ||
      vip1.dailyGainKz !== 1000 ||
      vip1.durationDays !== 25 ||
      vip1.total45DaysKz !== 25000
    ) {
      return true;
    }
    const vip2 = vipPlans.find((p) => p.id === 'primeira-vip-2');
    if (!vip2 || vip2.durationDays !== 25 || vip2.dailyGainKz !== 3000 || vip2.total45DaysKz !== 75000) {
      return true;
    }
    return vipPlans.some((p) => p.durationDays !== 25);
  }, [rawCatalogLoaded, rawHasRemovedPlan, platformConfig, vipClasses, vipPlans]);

  useEffect(() => {
    if (!firebaseUser || !isAdmin || !catalogNeedsV2Migration || catalogV2SyncedRef.current) return;
    catalogV2SyncedRef.current = true;
    void adminSyncVipCatalogOnly().catch(() => {
      catalogV2SyncedRef.current = false;
    });
  }, [firebaseUser, isAdmin, catalogNeedsV2Migration]);

  // Ensure displayed config, classes, and plans reflect the updated 25-day catalog (with VIP 1) even before admin migrates Firestore
  const effectivePlatformConfig = useMemo<PlatformConfig | null>(() => {
    if (!platformConfig) return null;
    if (platformConfig.planDurationDays !== 25) {
      return {
        ...platformConfig,
        ...INITIAL_PLATFORM_CONFIG,
      };
    }
    return platformConfig;
  }, [platformConfig]);

  const effectiveVipClasses = useMemo<VipClassDefinition[]>(() => {
    if (vipClasses.length === 0) return [];
    const firstClass = vipClasses.find((c) => c.id === 'primeira');
    const hasOutdated =
      !firstClass ||
      !firstClass.rangeLabel.includes('5.000') ||
      vipClasses.some((c) => c.subtitle.includes('45'));
    return hasOutdated ? INITIAL_VIP_CLASSES : vipClasses;
  }, [vipClasses]);

  const effectiveVipPlans = useMemo<VipPlanDefinition[]>(() => {
    if (!rawCatalogLoaded) return [];
    const removedSet = new Set<string>(REMOVED_VIP_PLAN_IDS);
    const cleaned = vipPlans.filter((p) => !removedSet.has(p.id));
    const hasVip1 = cleaned.some(
      (p) =>
        p.id === 'primeira-vip-1' &&
        p.investmentKz === 5000 &&
        p.dailyGainKz === 1000 &&
        p.durationDays === 25 &&
        p.total45DaysKz === 25000,
    );
    const hasOutdated =
      cleaned.length === 0 ||
      !hasVip1 ||
      cleaned.some((p) => {
        const expected = INITIAL_VIP_PLANS.find((sp) => sp.id === p.id);
        if (!expected) return p.durationDays !== 25;
        return (
          p.durationDays !== expected.durationDays ||
          p.dailyGainKz !== expected.dailyGainKz ||
          p.total45DaysKz !== expected.total45DaysKz
        );
      });
    return hasOutdated ? INITIAL_VIP_PLANS : cleaned;
  }, [rawCatalogLoaded, vipPlans]);

  const loginWithGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err));
    }
  }, []);

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err));
    }
  }, []);

  const registerWithEmail = useCallback(
    async (
      fullName: string,
      email: string,
      phone: string,
      password: string,
      referralCode?: string,
    ) => {
      try {
        const cleanRef = (referralCode || pendingReferralCodeRef.current || '').trim().toUpperCase();
        pendingProfileRef.current = {
          fullName: fullName.trim(),
          phone: phone.trim(),
          referralCode: cleanRef,
        };
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateProfile(cred.user, { displayName: fullName.trim() });
      } catch (err) {
        pendingProfileRef.current = null;
        throw new Error(formatFirebaseAuthError(err));
      }
    },
    [],
  );

  const sendPasswordReset = useCallback(async (email: string) => {
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err));
    }
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
  }, []);

  const updateProfileInfo = useCallback(
    async (fullName: string, phone: string) => {
      if (!userAccount) throw new Error('Sessão não autenticada.');
      await updateUserProfileInFirestore(userAccount, fullName, phone);
    },
    [userAccount],
  );

  const rechargeWallet = useCallback(
    async (amountKz: number, method: string, receipt?: RechargeReceiptInfo) => {
      if (!userAccount) throw new Error('Sessão não autenticada.');
      const minRechargeKz = platformConfig?.minRechargeKz ?? 500;
      await rechargeWalletInFirestore(userAccount, amountKz, method, minRechargeKz, receipt);
    },
    [userAccount, platformConfig],
  );

  const withdrawWallet = useCallback(
    async (amountKz: number, method: string, destination: string) => {
      if (!userAccount) throw new Error('Sessão não autenticada.');
      const minWithdrawKz = platformConfig?.minWithdrawKz ?? 700;
      const withdrawFeeRate = platformConfig?.withdrawFeeRate ?? 0.15;
      await withdrawWalletInFirestore(
        userAccount,
        amountKz,
        method,
        destination,
        minWithdrawKz,
        withdrawFeeRate,
      );
    },
    [userAccount, platformConfig],
  );

  const activateVipPlan = useCallback(
    async (planId: string) => {
      if (!userAccount) throw new Error('Sessão não autenticada.');
      const planDef = effectiveVipPlans.find((p) => p.id === planId);
      if (!planDef) {
        throw new Error('O plano VIP selecionado não foi encontrado na base de dados.');
      }
      await activateVipPlanInFirestore(userAccount, planDef);
    },
    [userAccount, effectiveVipPlans],
  );

  const performDailyTaskClick = useCallback(async () => {
    if (!userAccount) throw new Error('Sessão não autenticada.');
    const clicksRequired = effectivePlatformConfig?.dailyTaskClicksRequired ?? 3;
    return performDailyTaskClickInFirestore(userAccount, clicksRequired);
  }, [userAccount, effectivePlatformConfig]);

  const publishInitialCatalog = useCallback(async () => {
    if (!firebaseUser || !isAdmin) {
      throw new Error('Apenas contas administrativas podem inicializar o catálogo no Firestore.');
    }
    await adminPublishInitialCatalog(firebaseUser);
  }, [firebaseUser, isAdmin]);

  const value: FirebaseContextValue = {
    authReady,
    firebaseUser,
    isAdmin,
    profileLoading,
    userAccount,
    walletRequests,
    referrals,
    initialReferralCode,
    setPendingReferralCode,
    platformConfig: effectivePlatformConfig,
    platformStats,
    vipClasses: effectiveVipClasses,
    vipPlans: effectiveVipPlans,
    catalogEmpty: effectiveVipClasses.length === 0 || effectiveVipPlans.length === 0,
    loginWithGoogle,
    loginWithEmail,
    registerWithEmail,
    sendPasswordReset,
    logout,
    updateProfileInfo,
    rechargeWallet,
    withdrawWallet,
    activateVipPlan,
    performDailyTaskClick,
    publishInitialCatalog,
  };

  return <FirebaseContext.Provider value={value}>{children}</FirebaseContext.Provider>;
};

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase deve ser usado dentro de FirebaseProvider.');
  }
  return ctx;
}
