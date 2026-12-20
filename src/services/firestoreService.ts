import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import { OperationType, db, handleFirestoreError } from '../firebase.ts';
import type {
  AccountStatus,
  ActivityRecord,
  DailyTaskState,
  OperationStatus,
  PlatformConfig,
  PlatformStats,
  RechargeReceiptInfo,
  UserAccountPublic,
  UserVipPlan,
  VipClassDefinition,
  VipPlanDefinition,
  WalletReceiptDocument,
  WalletRequest,
} from '../types/invest.ts';
import { computeClickGain, formatKz } from '../utils/format.ts';
import {
  INITIAL_PLATFORM_CONFIG,
  INITIAL_PLATFORM_STATS,
  INITIAL_VIP_CLASSES,
  INITIAL_VIP_PLANS,
  REMOVED_VIP_PLAN_IDS,
} from './adminSeedTemplate.ts';

export function clampTzOffset(raw: number): number {
  const parsed = Number.isFinite(raw) ? Math.round(raw) : -60;
  return Math.max(-840, Math.min(720, parsed));
}

export function getLocalDateTime(tzOffsetMinutes: number): {
  localDate: string;
  localTime: string;
  nowIso: string;
} {
  const nowMs = Date.now();
  const localMs = nowMs - clampTzOffset(tzOffsetMinutes) * 60_000;
  const d = new Date(localMs);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const hour = String(d.getUTCHours()).padStart(2, '0');
  const minute = String(d.getUTCMinutes()).padStart(2, '0');
  const second = String(d.getUTCSeconds()).padStart(2, '0');
  return {
    localDate: `${year}-${month}-${day}`,
    localTime: `${hour}:${minute}:${second}`,
    nowIso: new Date(nowMs).toISOString(),
  };
}

export function makeReverseChronoId(prefix: string): string {
  const invertedMs = String(Math.max(0, 9_999_999_999_999 - Date.now())).padStart(13, '0');
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${invertedMs}-${rand}`;
}

export function makeReferralCode(uid: string): string {
  const clean = uid.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return `LWEI-${clean.slice(0, 8) || 'VIP'}`;
}

export function makeEmptyDailyTasks(localDate: string, maxClicks = 3): DailyTaskState {
  return {
    trustedLocalDate: localDate,
    clicksToday: 0,
    maxClicks,
    pendingTodayGainKz: 0,
    creditedTodayGainKz: 0,
    completedToday: false,
  };
}

export function computeDaysElapsed(plan: UserVipPlan, trustedLocalDate: string): number {
  const duration = Math.max(1, plan.durationDays || 25);
  const startMs = Date.parse(`${plan.activatedLocalDate}T00:00:00Z`);
  const currMs = Date.parse(`${trustedLocalDate}T00:00:00Z`);
  const calendarDays =
    Number.isFinite(startMs) && Number.isFinite(currMs)
      ? Math.max(0, Math.floor((currMs - startMs) / 86_400_000))
      : 0;
  return Math.min(duration, Math.max(calendarDays, plan.countedDates.length));
}

function buildActivityPayload(params: {
  id: string;
  userId: string;
  userEmail: string;
  date: string;
  time: string;
  timestampIso: string;
  type: ActivityRecord['type'];
  typeLabel: string;
  vipLabel: string;
  amountKz: number;
  status: ActivityRecord['status'];
  details: string;
  receiptFileName?: string;
}): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    id: params.id,
    userId: params.userId,
    userEmail: params.userEmail.slice(0, 160),
    date: params.date,
    time: params.time,
    timestampIso: params.timestampIso.slice(0, 64),
    type: params.type,
    typeLabel: params.typeLabel.slice(0, 100),
    vipLabel: params.vipLabel.slice(0, 100),
    amountKz: Math.max(0, Math.round(params.amountKz * 100) / 100),
    status: params.status,
    details: params.details.slice(0, 400),
    createdAt: serverTimestamp(),
  };
  if (params.receiptFileName && params.receiptFileName.trim()) {
    payload.receiptFileName = params.receiptFileName.trim().slice(0, 160);
  }
  return payload;
}

export async function fetchPublicLandingBundle(): Promise<{
  config: PlatformConfig | null;
  stats: PlatformStats | null;
}> {
  let config: PlatformConfig | null = null;
  let stats: PlatformStats | null = null;

  try {
    const configSnap = await getDoc(doc(db, 'platform_config', 'settings'));
    if (configSnap.exists()) {
      config = configSnap.data() as PlatformConfig;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'platform_config/settings');
  }

  try {
    const statsSnap = await getDoc(doc(db, 'platform_stats', 'summary'));
    if (statsSnap.exists()) {
      stats = statsSnap.data() as PlatformStats;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'platform_stats/summary');
  }

  return { config, stats };
}

export const PRIMARY_ADMIN_UID = 'eret6PeLUQgJ9OlvA4f7ZObiUwl1';
export const ADMIN_EMAILS = ['enzzon79@gmail.com', 'enzzon25@gmail.com'];

export async function checkIsAdminUser(firebaseUser: FirebaseUser): Promise<boolean> {
  if (firebaseUser.uid === PRIMARY_ADMIN_UID) return true;
  const email = (firebaseUser.email || '').toLowerCase();
  if (!firebaseUser.emailVerified) return false;
  if (ADMIN_EMAILS.includes(email)) return true;
  try {
    const adminSnap = await getDoc(doc(db, 'admins', firebaseUser.uid));
    return adminSnap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `admins/${firebaseUser.uid}`);
  }
}

export async function ensureUserProfileExists(
  firebaseUser: FirebaseUser,
  tzOffsetMinutes: number,
  overrideName?: string,
  overridePhone?: string,
  referralCodeInput?: string,
): Promise<void> {
  const uid = firebaseUser.uid;
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  const cleanTz = clampTzOffset(tzOffsetMinutes);
  const { localDate, nowIso } = getLocalDateTime(cleanTz);
  const myReferralCode = makeReferralCode(uid);

  if (!snap.exists()) {
    const rawName = (overrideName || firebaseUser.displayName || 'Investidor LWEI').trim();
    const safeName = (rawName.length >= 2 ? rawName : 'Investidor LWEI').slice(0, 120);
    const safeEmail = (firebaseUser.email || `${uid}@lwei.ao`).trim().slice(0, 160);
    const safePhone = (overridePhone || firebaseUser.phoneNumber || '').trim().slice(0, 40);

    let statsExists = false;
    let currentTotalUsers = 0;
    try {
      const statsSnap = await getDoc(doc(db, 'platform_stats', 'summary'));
      if (statsSnap.exists()) {
        statsExists = true;
        currentTotalUsers = Number(statsSnap.data().totalUsers || 0);
      }
    } catch {
      statsExists = false;
    }

    let resolvedReferrerUid = '';
    let resolvedReferrerCode = '';
    const candidateCode = (referralCodeInput || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (candidateCode.length >= 4 && candidateCode !== myReferralCode) {
      try {
        const refCodeSnap = await getDoc(doc(db, 'referral_codes', candidateCode));
        if (refCodeSnap.exists()) {
          const ownerUid = String(refCodeSnap.data().ownerUid || '');
          if (ownerUid && ownerUid !== uid) {
            resolvedReferrerUid = ownerUid;
            resolvedReferrerCode = candidateCode;
          }
        }
      } catch {
        resolvedReferrerUid = '';
        resolvedReferrerCode = '';
      }
    }

    let ownCodeDocExists = false;
    try {
      const ownCodeSnap = await getDoc(doc(db, 'referral_codes', myReferralCode));
      ownCodeDocExists = ownCodeSnap.exists();
    } catch {
      ownCodeDocExists = false;
    }

    const batch = writeBatch(db);
    batch.set(userRef, {
      id: uid,
      fullName: safeName,
      email: safeEmail,
      phone: safePhone,
      accountStatus: 'ATIVO',
      createdAtIso: nowIso,
      tzOffsetMinutes: cleanTz,
      walletAvailableKz: 0,
      totalSimulatedGainsKz: 0,
      activeVirtualInvestmentKz: 0,
      activePlansCount: 0,
      completedPlansCount: 0,
      referralCode: myReferralCode,
      referredByUid: resolvedReferrerUid,
      referredByCode: resolvedReferrerCode,
      referredCount: 0,
      referralEarningsKz: 0,
      dailyTasks: makeEmptyDailyTasks(localDate, 3),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (!ownCodeDocExists) {
      batch.set(doc(db, 'referral_codes', myReferralCode), {
        code: myReferralCode,
        ownerUid: uid,
        ownerName: safeName,
        createdAt: serverTimestamp(),
      });
    }

    if (resolvedReferrerUid) {
      batch.set(doc(db, 'users', resolvedReferrerUid, 'referrals', uid), {
        invitedUid: uid,
        referrerUid: resolvedReferrerUid,
        invitedName: safeName,
        invitedEmail: safeEmail,
        joinedAtIso: nowIso,
        totalInvestedKz: 0,
        totalCommissionEarnedKz: 0,
        vipActivationsCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', resolvedReferrerUid), {
        referredCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    }

    if (statsExists) {
      batch.update(doc(db, 'platform_stats', 'summary'), {
        totalUsers: currentTotalUsers + 1,
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }
    return;
  }

  // Existing user: backfill referral code once if absent & reset daily tasks on new calendar day
  const data = snap.data();
  if (!data?.referralCode) {
    let ownCodeDocExists = false;
    try {
      const ownCodeSnap = await getDoc(doc(db, 'referral_codes', myReferralCode));
      ownCodeDocExists = ownCodeSnap.exists();
    } catch {
      ownCodeDocExists = false;
    }

    const legacyBatch = writeBatch(db);
    legacyBatch.update(userRef, {
      referralCode: myReferralCode,
      referredCount: Number(data?.referredCount || 0),
      referralEarningsKz: Number(data?.referralEarningsKz || 0),
      updatedAt: serverTimestamp(),
    });
    if (!ownCodeDocExists) {
      legacyBatch.set(doc(db, 'referral_codes', myReferralCode), {
        code: myReferralCode,
        ownerUid: uid,
        ownerName: String(data?.fullName || 'Investidor LWEI').slice(0, 120),
        createdAt: serverTimestamp(),
      });
    }
    try {
      await legacyBatch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, userPath);
    }
  }

  const storedDate = data?.dailyTasks?.trustedLocalDate;
  if (typeof storedDate === 'string' && localDate > storedDate) {
    try {
      await updateDoc(userRef, {
        dailyTasks: makeEmptyDailyTasks(localDate, 3),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, userPath);
    }
  }
}

export async function syncExpiredPlansIfNeeded(
  user: UserAccountPublic,
): Promise<void> {
  const { localDate, localTime, nowIso } = getLocalDateTime(user.tzOffsetMinutes);
  const expiredActive = user.plans.filter(
    (p) => p.status === 'ATIVO' && computeDaysElapsed(p, localDate) >= Math.max(1, p.durationDays || 25),
  );
  if (expiredActive.length === 0) return;

  const userRef = doc(db, 'users', user.id);
  const statsRef = doc(db, 'platform_stats', 'summary');

  try {
    await runTransaction(db, async (tx) => {
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) return;
      const statsSnap = await tx.get(statsRef);

      const planSnaps = await Promise.all(
        expiredActive.map((p) => tx.get(doc(db, 'users', user.id, 'plans', p.instanceId))),
      );

      let completedNowCount = 0;
      let freedInvestmentKz = 0;

      for (const pSnap of planSnaps) {
        if (!pSnap.exists()) continue;
        const pData = pSnap.data() as UserVipPlan;
        if (pData.status !== 'ATIVO') continue;

        completedNowCount += 1;
        freedInvestmentKz += Number(pData.investmentKz || 0);

        tx.update(pSnap.ref, {
          status: 'CONCLUIDO',
          completedAtIso: nowIso,
          updatedAt: serverTimestamp(),
        });

        const actId = makeReverseChronoId('act');
        const actPayload = buildActivityPayload({
          id: actId,
          userId: user.id,
          userEmail: user.email,
          date: localDate,
          time: localTime,
          timestampIso: nowIso,
          type: 'CONCLUSAO_PLANO',
          typeLabel: `Conclusão de Plano (${pData.durationDays || 25} Dias)`,
          vipLabel: `${pData.className} · ${pData.vipName}`,
          amountKz: Number(pData.accumulatedGainKz || 0),
          status: 'CONCLUÍDO',
          details: `Ciclo de ${pData.durationDays || 25} dias concluído para ${pData.vipName}.`,
        });

        tx.set(doc(db, 'users', user.id, 'history', actId), actPayload);
        tx.set(doc(db, 'global_activities', actId), actPayload);
      }

      if (completedNowCount === 0) return;

      const uData = userSnap.data();
      const nextActiveCount = Math.max(0, Number(uData.activePlansCount || 0) - completedNowCount);
      const nextCompletedCount = Number(uData.completedPlansCount || 0) + completedNowCount;
      const nextActiveInv = Math.max(
        0,
        Math.round((Number(uData.activeVirtualInvestmentKz || 0) - freedInvestmentKz) * 100) / 100,
      );

      tx.update(userRef, {
        activePlansCount: nextActiveCount,
        completedPlansCount: nextCompletedCount,
        activeVirtualInvestmentKz: nextActiveInv,
        updatedAt: serverTimestamp(),
      });

      if (statsSnap.exists()) {
        const sData = statsSnap.data();
        tx.update(statsRef, {
          totalActivePlans: Math.max(0, Number(sData.totalActivePlans || 0) - completedNowCount),
          totalCompletedPlans: Number(sData.totalCompletedPlans || 0) + completedNowCount,
          totalCapitalInvestedKz: Math.max(
            0,
            Math.round((Number(sData.totalCapitalInvestedKz || 0) - freedInvestmentKz) * 100) / 100,
          ),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${user.id}/plans`);
  }
}

export async function updateUserProfileInFirestore(
  user: UserAccountPublic,
  fullName: string,
  phone: string,
): Promise<void> {
  const cleanName = fullName.trim().slice(0, 120);
  const cleanPhone = phone.trim().slice(0, 40);
  if (cleanName.length < 2) {
    throw new Error('O nome completo deve ter pelo menos 2 caracteres.');
  }

  const userPath = `users/${user.id}`;
  const payload: Record<string, unknown> = {
    fullName: cleanName,
    phone: cleanPhone,
    tzOffsetMinutes: clampTzOffset(user.tzOffsetMinutes),
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(doc(db, 'users', user.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function rechargeWalletInFirestore(
  user: UserAccountPublic,
  amountKz: number,
  method: string,
  minRechargeKz: number,
  receipt?: RechargeReceiptInfo,
): Promise<void> {
  if (user.accountStatus === 'SUSPENSO') {
    throw new Error('A sua conta encontra-se suspensa. Contacte a administração.');
  }
  const rounded = Math.round(amountKz * 100) / 100;
  if (!Number.isFinite(rounded) || rounded < minRechargeKz) {
    throw new Error(`O valor mínimo de recarga é ${formatKz(minRechargeKz)}.`);
  }
  if (rounded > 50_000_000) {
    throw new Error('Valor excede o limite permitido por operação.');
  }

  const cleanMethod = (method || 'Multicaixa Express').trim().slice(0, 100);
  const cleanReceipt = receipt?.fileName ? receipt.fileName.trim().slice(0, 160) : undefined;
  const allowedReceiptMimes = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'application/pdf',
  ]);
  const hasValidReceiptData =
    Boolean(receipt?.dataUrl) &&
    Boolean(receipt?.mimeType && allowedReceiptMimes.has(receipt.mimeType)) &&
    typeof receipt?.dataUrl === 'string' &&
    /^data:(image\/(jpeg|jpg|png|webp|gif)|application\/pdf);base64,[A-Za-z0-9+/=]+$/.test(
      receipt.dataUrl,
    ) &&
    receipt.dataUrl.length >= 20 &&
    receipt.dataUrl.length <= 750_000;

  if (receipt && !hasValidReceiptData) {
    throw new Error(
      'Comprovante inválido ou demasiado grande. Envie uma imagem ou PDF até 500 KB.',
    );
  }

  const { localDate, localTime, nowIso } = getLocalDateTime(user.tzOffsetMinutes);

  const reqId = makeReverseChronoId('dep');
  const detailsParts = [
    `Pedido de depósito via ${cleanMethod} a aguardar aprovação do administrador.`,
  ];
  if (cleanReceipt) {
    detailsParts.push(`Comprovante: ${cleanReceipt}.`);
  }

  const requestPayload: Record<string, unknown> = {
    id: reqId,
    userId: user.id,
    userEmail: user.email.slice(0, 160),
    userName: user.fullName.slice(0, 120),
    userPhone: (user.phone || 'Não definido').slice(0, 40),
    type: 'DEPOSITO',
    amountKz: rounded,
    feeKz: 0,
    netAmountKz: rounded,
    method: cleanMethod,
    destination: 'Tesouraria LWEI INVEST',
    status: 'PENDENTE',
    date: localDate,
    time: localTime,
    timestampIso: nowIso.slice(0, 64),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanReceipt) {
    requestPayload.receiptFileName = cleanReceipt;
  }
  if (hasValidReceiptData && receipt) {
    requestPayload.receiptMimeType = receipt.mimeType.slice(0, 80);
    requestPayload.hasReceiptFile = true;
  }

  const actPayload = buildActivityPayload({
    id: reqId,
    userId: user.id,
    userEmail: user.email,
    date: localDate,
    time: localTime,
    timestampIso: nowIso,
    type: 'RECARGA',
    typeLabel: 'Pedido de Depósito',
    vipLabel: cleanMethod,
    amountKz: rounded,
    status: 'PENDENTE',
    details: detailsParts.join(' '),
    receiptFileName: cleanReceipt,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, 'wallet_requests', reqId), requestPayload);
  if (hasValidReceiptData && receipt) {
    batch.set(doc(db, 'wallet_receipts', reqId), {
      id: reqId,
      userId: user.id,
      fileName: cleanReceipt || 'comprovante',
      mimeType: receipt.mimeType,
      dataUrl: receipt.dataUrl,
      sizeBytes: Math.max(1, Math.min(750_000, Math.round(receipt.sizeBytes || receipt.dataUrl.length))),
      createdAt: serverTimestamp(),
    });
  }
  batch.set(doc(db, 'users', user.id, 'history', reqId), actPayload);
  batch.set(doc(db, 'global_activities', reqId), actPayload);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `wallet_requests/${reqId}`);
  }
}

export async function withdrawWalletInFirestore(
  user: UserAccountPublic,
  amountKz: number,
  method: string,
  destination: string,
  minWithdrawKz: number,
  withdrawFeeRate: number,
): Promise<{ feeKz: number; netAmountKz: number }> {
  if (user.accountStatus === 'SUSPENSO') {
    throw new Error('A sua conta encontra-se suspensa. Contacte a administração.');
  }
  const rounded = Math.round(amountKz * 100) / 100;
  if (!Number.isFinite(rounded) || rounded < minWithdrawKz) {
    throw new Error(`O levantamento mínimo é de ${formatKz(minWithdrawKz)}.`);
  }
  const cleanDest = destination.trim().slice(0, 120);
  if (cleanDest.length < 6) {
    throw new Error('Indique o IBAN ou número Multicaixa Express de destino.');
  }

  const cleanMethod = (method || 'Multicaixa Express').trim().slice(0, 100);
  const feeKz = Math.round(rounded * withdrawFeeRate * 100) / 100;
  const netAmountKz = Math.max(0, Math.round((rounded - feeKz) * 100) / 100);
  const { localDate, localTime, nowIso } = getLocalDateTime(user.tzOffsetMinutes);

  const userRef = doc(db, 'users', user.id);
  const statsRef = doc(db, 'platform_stats', 'summary');
  const reqId = makeReverseChronoId('saq');

  const feePct = Math.round(withdrawFeeRate * 100);
  const requestPayload: Record<string, unknown> = {
    id: reqId,
    userId: user.id,
    userEmail: user.email.slice(0, 160),
    userName: user.fullName.slice(0, 120),
    userPhone: (user.phone || 'Não definido').slice(0, 40),
    type: 'SAQUE',
    amountKz: rounded,
    feeKz,
    netAmountKz,
    method: cleanMethod,
    destination: cleanDest,
    status: 'PENDENTE',
    date: localDate,
    time: localTime,
    timestampIso: nowIso.slice(0, 64),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const actPayload = buildActivityPayload({
    id: reqId,
    userId: user.id,
    userEmail: user.email,
    date: localDate,
    time: localTime,
    timestampIso: nowIso,
    type: 'LEVANTAMENTO',
    typeLabel: 'Pedido de Saque',
    vipLabel: cleanMethod,
    amountKz: rounded,
    status: 'PENDENTE',
    details: `Pedido de saque para ${cleanDest} via ${cleanMethod} · Taxa ${feePct}% (${formatKz(
      feeKz,
    )}) · Líquido ${formatKz(netAmountKz)} a aguardar aprovação.`,
  });

  try {
    await runTransaction(db, async (tx) => {
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) {
        throw new Error('Perfil de utilizador não encontrado na base de dados.');
      }
      const statsSnap = await tx.get(statsRef);
      const uData = userSnap.data();
      if (uData.accountStatus === 'SUSPENSO') {
        throw new Error('A sua conta encontra-se suspensa. Contacte a administração.');
      }

      const currBalance = Number(uData.walletAvailableKz || 0);
      if (rounded > currBalance) {
        throw new Error('O valor solicitado excede o saldo disponível na carteira.');
      }

      const nextBalance = Math.max(0, Math.round((currBalance - rounded) * 100) / 100);
      tx.update(userRef, {
        walletAvailableKz: nextBalance,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'wallet_requests', reqId), requestPayload);
      tx.set(doc(db, 'users', user.id, 'history', reqId), actPayload);
      tx.set(doc(db, 'global_activities', reqId), actPayload);

      if (statsSnap.exists()) {
        const sData = statsSnap.data();
        tx.update(statsRef, {
          totalWalletBalanceKz: Math.max(
            0,
            Math.round((Number(sData.totalWalletBalanceKz || 0) - rounded) * 100) / 100,
          ),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('excede o saldo disponível') ||
        error.message.includes('encontra-se suspensa'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `wallet_requests/${reqId}`);
  }

  return { feeKz, netAmountKz };
}

export async function activateVipPlanInFirestore(
  user: UserAccountPublic,
  planDef: VipPlanDefinition,
): Promise<void> {
  const { localDate, localTime, nowIso } = getLocalDateTime(user.tzOffsetMinutes);
  const userRef = doc(db, 'users', user.id);
  const statsRef = doc(db, 'platform_stats', 'summary');
  const instanceId = makeReverseChronoId('vip');
  const actId = makeReverseChronoId('act');

  const newPlanPayload: Record<string, unknown> = {
    instanceId,
    userId: user.id,
    planId: planDef.id,
    classId: planDef.classId,
    className: planDef.className,
    vipName: planDef.vipName,
    investmentKz: planDef.investmentKz,
    dailyGainKz: planDef.dailyGainKz,
    total45DaysKz: planDef.total45DaysKz,
    durationDays: planDef.durationDays,
    activatedAtIso: nowIso,
    activatedLocalDate: localDate,
    countedDates: [],
    accumulatedGainKz: 0,
    status: 'ATIVO',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const actPayload = buildActivityPayload({
    id: actId,
    userId: user.id,
    userEmail: user.email,
    date: localDate,
    time: localTime,
    timestampIso: nowIso,
    type: 'ATIVACAO_VIP',
    typeLabel: 'Ativação de Plano VIP',
    vipLabel: `${planDef.className} · ${planDef.vipName}`,
    amountKz: planDef.investmentKz,
    status: 'CONCLUÍDO',
    details: `Plano ${planDef.vipName} ativado com ciclo de ${planDef.durationDays} dias.`,
  });

  try {
    await runTransaction(db, async (tx) => {
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) {
        throw new Error('Perfil de utilizador não encontrado.');
      }
      const statsSnap = await tx.get(statsRef);
      const uData = userSnap.data();
      if (uData.accountStatus === 'SUSPENSO') {
        throw new Error('A sua conta encontra-se suspensa. Contacte a administração.');
      }

      const referredByUid =
        typeof uData.referredByUid === 'string' ? uData.referredByUid.trim() : '';
      const referralLinkRef =
        referredByUid && referredByUid !== user.id
          ? doc(db, 'users', referredByUid, 'referrals', user.id)
          : null;
      const referralLinkSnap = referralLinkRef ? await tx.get(referralLinkRef) : null;

      const currBalance = Number(uData.walletAvailableKz || 0);
      if (currBalance < planDef.investmentKz) {
        throw new Error(
          `Saldo insuficiente para ativar ${planDef.vipName}. Recarregue a sua carteira antes de continuar.`,
        );
      }

      const nextBalance = Math.round((currBalance - planDef.investmentKz) * 100) / 100;
      const nextActiveInv =
        Math.round((Number(uData.activeVirtualInvestmentKz || 0) + planDef.investmentKz) * 100) /
        100;
      const nextActiveCount = Number(uData.activePlansCount || 0) + 1;

      tx.update(userRef, {
        walletAvailableKz: nextBalance,
        activeVirtualInvestmentKz: nextActiveInv,
        activePlansCount: nextActiveCount,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'users', user.id, 'plans', instanceId), newPlanPayload);
      tx.set(doc(db, 'users', user.id, 'history', actId), actPayload);
      tx.set(doc(db, 'global_activities', actId), actPayload);

      // 10% instant referral profit for the referrer when the invited friend activates a VIP
      let commissionKz = 0;
      if (referredByUid && referredByUid !== user.id && referralLinkSnap?.exists()) {
        commissionKz = Math.round(planDef.investmentKz * 0.1 * 100) / 100;
        if (commissionKz > 0) {
          tx.update(doc(db, 'users', referredByUid), {
            walletAvailableKz: increment(commissionKz),
            totalSimulatedGainsKz: increment(commissionKz),
            referralEarningsKz: increment(commissionKz),
            updatedAt: serverTimestamp(),
          });

          const rData = referralLinkSnap.data();
          tx.update(referralLinkSnap.ref, {
            totalInvestedKz:
              Math.round((Number(rData.totalInvestedKz || 0) + planDef.investmentKz) * 100) / 100,
            totalCommissionEarnedKz:
              Math.round((Number(rData.totalCommissionEarnedKz || 0) + commissionKz) * 100) / 100,
            vipActivationsCount: Number(rData.vipActivationsCount || 0) + 1,
            lastVipName: `${planDef.className} · ${planDef.vipName}`,
            lastActivityIso: nowIso,
            updatedAt: serverTimestamp(),
          });

          const bonusActId = makeReverseChronoId('ref');
          const bonusPayload = buildActivityPayload({
            id: bonusActId,
            userId: referredByUid,
            userEmail: user.email,
            date: localDate,
            time: localTime,
            timestampIso: nowIso,
            type: 'BONUS_CONVITE',
            typeLabel: 'Lucro de Convite (10%)',
            vipLabel: `${planDef.className} · ${planDef.vipName}`,
            amountKz: commissionKz,
            status: 'CREDITADO',
            details: `Lucro de 10% pela ativação de ${planDef.vipName} (${formatKz(
              planDef.investmentKz,
            )}) pelo convidado ${user.fullName}.`,
          });

          tx.set(doc(db, 'users', referredByUid, 'history', bonusActId), bonusPayload);
          tx.set(doc(db, 'global_activities', bonusActId), bonusPayload);
        }
      }

      if (statsSnap.exists()) {
        const sData = statsSnap.data();
        const statsUpdate: Record<string, unknown> = {
          totalActivePlans: Number(sData.totalActivePlans || 0) + 1,
          totalCapitalInvestedKz:
            Math.round((Number(sData.totalCapitalInvestedKz || 0) + planDef.investmentKz) * 100) /
            100,
          totalWalletBalanceKz: Math.max(
            0,
            Math.round(
              (Number(sData.totalWalletBalanceKz || 0) - planDef.investmentKz + commissionKz) * 100,
            ) / 100,
          ),
          updatedAt: serverTimestamp(),
        };
        if (commissionKz > 0) {
          statsUpdate.totalGainsPaidKz =
            Math.round((Number(sData.totalGainsPaidKz || 0) + commissionKz) * 100) / 100;
          statsUpdate.totalCreditsLogged = Number(sData.totalCreditsLogged || 0) + 1;
        }
        tx.update(statsRef, statsUpdate);
      }
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Saldo insuficiente') ||
        error.message.includes('encontra-se suspensa'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `users/${user.id}/plans/${instanceId}`);
  }
}

export async function performDailyTaskClickInFirestore(
  user: UserAccountPublic,
  dailyTaskClicksRequired: number,
): Promise<{
  clickNumber: number;
  clickGainKz: number;
  cycleCompleted: boolean;
  creditedNowKz: number;
}> {
  const { localDate, localTime, nowIso } = getLocalDateTime(user.tzOffsetMinutes);
  const eligibleClientPlans = user.plans.filter(
    (p) => p.status === 'ATIVO' && !p.countedDates.includes(localDate),
  );

  if (eligibleClientPlans.length === 0) {
    const anyActive = user.plans.some((p) => p.status === 'ATIVO');
    throw new Error(
      anyActive
        ? 'As tarefas diárias de todos os seus planos ativos já foram contabilizadas hoje.'
        : 'Não possui nenhum plano VIP ativo. Selecione um plano VIP para realizar tarefas diárias.',
    );
  }

  const userRef = doc(db, 'users', user.id);
  const statsRef = doc(db, 'platform_stats', 'summary');

  let resultSummary = {
    clickNumber: 1,
    clickGainKz: 0,
    cycleCompleted: false,
    creditedNowKz: 0,
  };

  try {
    await runTransaction(db, async (tx) => {
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) {
        throw new Error('Conta de utilizador não encontrada.');
      }
      const statsSnap = await tx.get(statsRef);
      const planSnaps = await Promise.all(
        eligibleClientPlans.map((p) => tx.get(doc(db, 'users', user.id, 'plans', p.instanceId))),
      );

      const uData = userSnap.data();
      if (uData.accountStatus === 'SUSPENSO') {
        throw new Error('A sua conta encontra-se suspensa. Contacte a administração.');
      }
      let currentDailyTasks: DailyTaskState = uData.dailyTasks as DailyTaskState;
      if (!currentDailyTasks || currentDailyTasks.trustedLocalDate !== localDate) {
        currentDailyTasks = makeEmptyDailyTasks(localDate, dailyTaskClicksRequired);
      }

      if (
        currentDailyTasks.completedToday ||
        currentDailyTasks.clicksToday >= dailyTaskClicksRequired
      ) {
        throw new Error(
          'Já concluiu as 3 tarefas diárias de hoje. O próximo ciclo reinicia amanhã.',
        );
      }

      const activeSnaps = planSnaps.filter((s) => {
        if (!s.exists()) return false;
        const p = s.data() as UserVipPlan;
        return p.status === 'ATIVO' && !p.countedDates.includes(localDate);
      });

      if (activeSnaps.length === 0) {
        throw new Error(
          'As tarefas diárias de todos os seus planos ativos já foram contabilizadas hoje.',
        );
      }

      const activePlanDatas = activeSnaps.map((s) => ({
        ref: s.ref,
        data: s.data() as UserVipPlan,
      }));

      const totalDailyGainKz = activePlanDatas.reduce((sum, p) => sum + p.data.dailyGainKz, 0);
      const clickGainKz = computeClickGain(totalDailyGainKz, dailyTaskClicksRequired);
      const nextClickNumber = currentDailyTasks.clicksToday + 1;
      const cycleCompleted = nextClickNumber >= dailyTaskClicksRequired;

      const vipSummary =
        activePlanDatas.length === 1
          ? `${activePlanDatas[0].data.className} · ${activePlanDatas[0].data.vipName}`
          : `${activePlanDatas.length} Planos VIP Ativos`;

      const clickActId = makeReverseChronoId('act');
      const clickActPayload = buildActivityPayload({
        id: clickActId,
        userId: user.id,
        userEmail: user.email,
        date: localDate,
        time: localTime,
        timestampIso: nowIso,
        type: 'TAREFA_CLIQUE',
        typeLabel: `Tarefa Diária (${nextClickNumber}/${dailyTaskClicksRequired})`,
        vipLabel: vipSummary,
        amountKz: clickGainKz,
        status: 'CONCLUÍDO',
        details: `Clique ${nextClickNumber} de ${dailyTaskClicksRequired} na roda vermelha concluído.`,
      });

      tx.set(doc(db, 'users', user.id, 'history', clickActId), clickActPayload);
      tx.set(doc(db, 'global_activities', clickActId), clickActPayload);

      const updatedDailyTasks: DailyTaskState = {
        trustedLocalDate: localDate,
        clicksToday: nextClickNumber,
        maxClicks: dailyTaskClicksRequired,
        pendingTodayGainKz: cycleCompleted
          ? 0
          : Math.round(clickGainKz * nextClickNumber * 100) / 100,
        creditedTodayGainKz: cycleCompleted ? totalDailyGainKz : 0,
        completedToday: cycleCompleted,
        lastClickAtIso: nowIso,
      };

      const userUpdate: Record<string, unknown> = {
        dailyTasks: updatedDailyTasks,
        updatedAt: serverTimestamp(),
      };

      let creditsLoggedNow = 0;
      let completedPlansNow = 0;
      let freedInvestmentNow = 0;

      if (cycleCompleted) {
        userUpdate.walletAvailableKz =
          Math.round((Number(uData.walletAvailableKz || 0) + totalDailyGainKz) * 100) / 100;
        userUpdate.totalSimulatedGainsKz =
          Math.round((Number(uData.totalSimulatedGainsKz || 0) + totalDailyGainKz) * 100) / 100;

        for (const item of activePlanDatas) {
          const p = item.data;
          const nextCounted = [...p.countedDates, localDate];
          const nextAccumulated =
            Math.round((Number(p.accumulatedGainKz || 0) + p.dailyGainKz) * 100) / 100;

          const tempPlan: UserVipPlan = { ...p, countedDates: nextCounted };
          const elapsed = computeDaysElapsed(tempPlan, localDate);
          const finishedNow = elapsed >= Math.max(1, p.durationDays || 25);

          const planUpdate: Record<string, unknown> = {
            countedDates: nextCounted,
            accumulatedGainKz: nextAccumulated,
            status: finishedNow ? 'CONCLUIDO' : 'ATIVO',
            updatedAt: serverTimestamp(),
          };
          if (finishedNow) {
            planUpdate.completedAtIso = nowIso;
            completedPlansNow += 1;
            freedInvestmentNow += Number(p.investmentKz || 0);
          }

          tx.update(item.ref, planUpdate);

          creditsLoggedNow += 1;
          const creditActId = makeReverseChronoId(`crd${creditsLoggedNow}`);
          const creditPayload = buildActivityPayload({
            id: creditActId,
            userId: user.id,
            userEmail: user.email,
            date: localDate,
            time: localTime,
            timestampIso: nowIso,
            type: 'CREDITO_DIARIO',
            typeLabel: 'Crédito Diário',
            vipLabel: `${p.className} · ${p.vipName}`,
            amountKz: p.dailyGainKz,
            status: 'CREDITADO',
            details: `Ganho diário completo (${dailyTaskClicksRequired}/${dailyTaskClicksRequired} tarefas) creditado na carteira.`,
          });
          tx.set(doc(db, 'users', user.id, 'history', creditActId), creditPayload);
          tx.set(doc(db, 'global_activities', creditActId), creditPayload);

          if (finishedNow) {
            const doneActId = makeReverseChronoId(`fin${completedPlansNow}`);
            const donePayload = buildActivityPayload({
              id: doneActId,
              userId: user.id,
              userEmail: user.email,
              date: localDate,
              time: localTime,
              timestampIso: nowIso,
              type: 'CONCLUSAO_PLANO',
              typeLabel: `Conclusão de Plano (${p.durationDays || 25} Dias)`,
              vipLabel: `${p.className} · ${p.vipName}`,
              amountKz: nextAccumulated,
              status: 'CONCLUÍDO',
              details: `Ciclo de ${p.durationDays || 25} dias concluído para ${p.vipName}.`,
            });
            tx.set(doc(db, 'users', user.id, 'history', doneActId), donePayload);
            tx.set(doc(db, 'global_activities', doneActId), donePayload);
          }
        }

        if (completedPlansNow > 0) {
          userUpdate.activePlansCount = Math.max(
            0,
            Number(uData.activePlansCount || 0) - completedPlansNow,
          );
          userUpdate.completedPlansCount =
            Number(uData.completedPlansCount || 0) + completedPlansNow;
          userUpdate.activeVirtualInvestmentKz = Math.max(
            0,
            Math.round((Number(uData.activeVirtualInvestmentKz || 0) - freedInvestmentNow) * 100) /
              100,
          );
        }
      }

      tx.update(userRef, userUpdate);

      if (statsSnap.exists()) {
        const sData = statsSnap.data();
        const statsUpdate: Record<string, unknown> = {
          totalTasksClicksLogged: Number(sData.totalTasksClicksLogged || 0) + 1,
          updatedAt: serverTimestamp(),
        };
        if (cycleCompleted) {
          statsUpdate.totalGainsPaidKz =
            Math.round((Number(sData.totalGainsPaidKz || 0) + totalDailyGainKz) * 100) / 100;
          statsUpdate.totalWalletBalanceKz =
            Math.round((Number(sData.totalWalletBalanceKz || 0) + totalDailyGainKz) * 100) / 100;
          statsUpdate.totalCreditsLogged = Number(sData.totalCreditsLogged || 0) + creditsLoggedNow;
          if (completedPlansNow > 0) {
            statsUpdate.totalActivePlans = Math.max(
              0,
              Number(sData.totalActivePlans || 0) - completedPlansNow,
            );
            statsUpdate.totalCompletedPlans =
              Number(sData.totalCompletedPlans || 0) + completedPlansNow;
            statsUpdate.totalCapitalInvestedKz = Math.max(
              0,
              Math.round(
                (Number(sData.totalCapitalInvestedKz || 0) - freedInvestmentNow) * 100,
              ) / 100,
            );
          }
        }
        tx.update(statsRef, statsUpdate);
      }

      resultSummary = {
        clickNumber: nextClickNumber,
        clickGainKz,
        cycleCompleted,
        creditedNowKz: cycleCompleted ? totalDailyGainKz : 0,
      };
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Já concluiu') ||
        error.message.includes('contabilizadas hoje') ||
        error.message.includes('Nenhum plano') ||
        error.message.includes('encontra-se suspensa'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `users/${user.id}`);
  }

  return resultSummary;
}

// ---------------------------------------------------------------------------
// One-time Catalog Bootstrap & Admin Database Management Helpers
// ---------------------------------------------------------------------------
export async function bootstrapCatalogIfMissingInFirestore(): Promise<void> {
  try {
    const [configSnap, statsSnap, classesSnap, plansSnap] = await Promise.all([
      getDoc(doc(db, 'platform_config', 'settings')),
      getDoc(doc(db, 'platform_stats', 'summary')),
      getDocs(query(collection(db, 'vip_classes'), limit(10))),
      getDocs(query(collection(db, 'vip_plans'), limit(30))),
    ]);

    const existingClassIds = new Set(classesSnap.docs.map((d) => d.id));
    const existingPlanIds = new Set(plansSnap.docs.map((d) => d.id));

    const batch = writeBatch(db);
    let hasWrites = false;

    if (!configSnap.exists()) {
      batch.set(doc(db, 'platform_config', 'settings'), {
        ...INITIAL_PLATFORM_CONFIG,
        updatedAt: serverTimestamp(),
      });
      hasWrites = true;
    }

    if (!statsSnap.exists()) {
      batch.set(doc(db, 'platform_stats', 'summary'), {
        ...INITIAL_PLATFORM_STATS,
        updatedAt: serverTimestamp(),
      });
      hasWrites = true;
    }

    for (const cls of INITIAL_VIP_CLASSES) {
      if (!existingClassIds.has(cls.id)) {
        batch.set(doc(db, 'vip_classes', cls.id), {
          ...cls,
          updatedAt: serverTimestamp(),
        });
        hasWrites = true;
      }
    }

    for (const plan of INITIAL_VIP_PLANS) {
      if (!existingPlanIds.has(plan.id)) {
        batch.set(doc(db, 'vip_plans', plan.id), {
          ...plan,
          updatedAt: serverTimestamp(),
        });
        hasWrites = true;
      }
    }

    if (hasWrites) {
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'vip_catalog_bootstrap');
  }
}

export async function adminPublishInitialCatalog(adminUser: FirebaseUser): Promise<void> {
  const batch = writeBatch(db);

  batch.set(doc(db, 'admins', adminUser.uid), {
    uid: adminUser.uid,
    email: (adminUser.email || 'enzzon79@gmail.com').slice(0, 160),
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'platform_config', 'settings'), {
    ...INITIAL_PLATFORM_CONFIG,
    updatedAt: serverTimestamp(),
  });

  for (const cls of INITIAL_VIP_CLASSES) {
    batch.set(doc(db, 'vip_classes', cls.id), {
      ...cls,
      updatedAt: serverTimestamp(),
    });
  }

  for (const plan of INITIAL_VIP_PLANS) {
    batch.set(doc(db, 'vip_plans', plan.id), {
      ...plan,
      updatedAt: serverTimestamp(),
    });
  }

  for (const removedId of REMOVED_VIP_PLAN_IDS) {
    batch.delete(doc(db, 'vip_plans', removedId));
  }

  // Compute live aggregate stats from existing users in Firestore
  let usersDocs: Array<Record<string, unknown>> = [];
  try {
    const usersSnap = await getDocs(query(collection(db, 'users'), limit(500)));
    usersDocs = usersSnap.docs.map((d) => d.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }

  const computedStats = usersDocs.reduce<Omit<PlatformStats, 'updatedAt'>>(
    (acc, u) => ({
      totalUsers: acc.totalUsers + 1,
      totalActivePlans: acc.totalActivePlans + Number(u.activePlansCount || 0),
      totalCompletedPlans: acc.totalCompletedPlans + Number(u.completedPlansCount || 0),
      totalCapitalInvestedKz:
        Math.round(
          (acc.totalCapitalInvestedKz + Number(u.activeVirtualInvestmentKz || 0)) * 100,
        ) / 100,
      totalGainsPaidKz:
        Math.round((acc.totalGainsPaidKz + Number(u.totalSimulatedGainsKz || 0)) * 100) / 100,
      totalWalletBalanceKz:
        Math.round((acc.totalWalletBalanceKz + Number(u.walletAvailableKz || 0)) * 100) / 100,
      totalCreditsLogged: acc.totalCreditsLogged,
      totalTasksClicksLogged: acc.totalTasksClicksLogged,
    }),
    { ...INITIAL_PLATFORM_STATS },
  );

  batch.set(doc(db, 'platform_stats', 'summary'), {
    ...computedStats,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'vip_catalog_seed');
  }
}

export async function adminSyncVipCatalogOnly(): Promise<void> {
  const batch = writeBatch(db);

  batch.set(doc(db, 'platform_config', 'settings'), {
    ...INITIAL_PLATFORM_CONFIG,
    updatedAt: serverTimestamp(),
  });

  for (const cls of INITIAL_VIP_CLASSES) {
    batch.set(doc(db, 'vip_classes', cls.id), {
      ...cls,
      updatedAt: serverTimestamp(),
    });
  }

  for (const plan of INITIAL_VIP_PLANS) {
    batch.set(doc(db, 'vip_plans', plan.id), {
      ...plan,
      updatedAt: serverTimestamp(),
    });
  }

  for (const removedId of REMOVED_VIP_PLAN_IDS) {
    batch.delete(doc(db, 'vip_plans', removedId));
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'vip_catalog_sync_25d');
  }
}

export async function adminSavePlatformConfig(config: PlatformConfig): Promise<void> {
  try {
    await setDoc(doc(db, 'platform_config', 'settings'), {
      ...config,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'platform_config/settings');
  }
}

export async function adminUpdateVipPlan(
  plan: VipPlanDefinition & { order: number },
): Promise<void> {
  try {
    await setDoc(doc(db, 'vip_plans', plan.id), {
      ...plan,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `vip_plans/${plan.id}`);
  }
}

export async function adminRecalculatePlatformStats(): Promise<void> {
  try {
    const [usersSnap, actsSnap] = await Promise.all([
      getDocs(query(collection(db, 'users'), limit(500))),
      getDocs(query(collection(db, 'global_activities'), orderBy('createdAt', 'desc'), limit(500))),
    ]);

    let totalUsers = 0;
    let totalActivePlans = 0;
    let totalCompletedPlans = 0;
    let totalCapitalInvestedKz = 0;
    let totalGainsPaidKz = 0;
    let totalWalletBalanceKz = 0;

    for (const d of usersSnap.docs) {
      const u = d.data();
      totalUsers += 1;
      totalActivePlans += Number(u.activePlansCount || 0);
      totalCompletedPlans += Number(u.completedPlansCount || 0);
      totalCapitalInvestedKz += Number(u.activeVirtualInvestmentKz || 0);
      totalGainsPaidKz += Number(u.totalSimulatedGainsKz || 0);
      totalWalletBalanceKz += Number(u.walletAvailableKz || 0);
    }

    let totalCreditsLogged = 0;
    let totalTasksClicksLogged = 0;
    for (const d of actsSnap.docs) {
      const a = d.data();
      if (a.type === 'CREDITO_DIARIO') totalCreditsLogged += 1;
      if (a.type === 'TAREFA_CLIQUE') totalTasksClicksLogged += 1;
    }

    await setDoc(doc(db, 'platform_stats', 'summary'), {
      totalUsers,
      totalActivePlans,
      totalCompletedPlans,
      totalCapitalInvestedKz: Math.round(totalCapitalInvestedKz * 100) / 100,
      totalGainsPaidKz: Math.round(totalGainsPaidKz * 100) / 100,
      totalWalletBalanceKz: Math.round(totalWalletBalanceKz * 100) / 100,
      totalCreditsLogged,
      totalTasksClicksLogged,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'platform_stats/summary');
  }
}

export async function adminAdjustUserBalance(
  userId: string,
  newBalanceKz: number,
  reason = 'Ajuste direto pela administração.',
  adminEmail = 'enzzon79@gmail.com',
): Promise<void> {
  const safeBalance = Math.max(0, Math.round(newBalanceKz * 100) / 100);
  const userRef = doc(db, 'users', userId);
  const statsRef = doc(db, 'platform_stats', 'summary');

  try {
    await runTransaction(db, async (tx) => {
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) throw new Error('Utilizador não encontrado.');
      const statsSnap = await tx.get(statsRef);
      const uData = userSnap.data();
      const prevBalance = Number(uData.walletAvailableKz || 0);
      const delta = Math.round((safeBalance - prevBalance) * 100) / 100;

      tx.update(userRef, {
        walletAvailableKz: safeBalance,
        updatedAt: serverTimestamp(),
      });

      if (statsSnap.exists()) {
        const sData = statsSnap.data();
        tx.update(statsRef, {
          totalWalletBalanceKz: Math.max(
            0,
            Math.round((Number(sData.totalWalletBalanceKz || 0) + delta) * 100) / 100,
          ),
          updatedAt: serverTimestamp(),
        });
      }

      const tz = typeof uData.tzOffsetMinutes === 'number' ? uData.tzOffsetMinutes : -60;
      const { localDate, localTime, nowIso } = getLocalDateTime(tz);
      const actId = makeReverseChronoId('adm');
      const directionLabel = delta >= 0 ? 'Crédito Administrativo' : 'Débito Administrativo';
      const actPayload = buildActivityPayload({
        id: actId,
        userId,
        userEmail: String(uData.email || `${userId}@lwei.ao`),
        date: localDate,
        time: localTime,
        timestampIso: nowIso,
        type: 'AJUSTE_ADMIN',
        typeLabel: directionLabel,
        vipLabel: `Admin (${adminEmail.slice(0, 40)})`,
        amountKz: Math.abs(delta),
        status: delta >= 0 ? 'CREDITADO' : 'CONCLUÍDO',
        details: `${reason.trim().slice(0, 220)} · Saldo anterior: ${formatKz(
          prevBalance,
        )} -> Novo saldo: ${formatKz(safeBalance)}.`,
      });

      tx.set(doc(db, 'users', userId, 'history', actId), actPayload);
      tx.set(doc(db, 'global_activities', actId), actPayload);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${userId}`);
  }
}

export async function adminAdjustUserBalanceDelta(params: {
  userId: string;
  mode: 'CREDIT' | 'DEBIT' | 'SET';
  amountKz: number;
  reason: string;
  adminEmail: string;
}): Promise<void> {
  const cleanAmount = Math.max(0, Math.round(params.amountKz * 100) / 100);
  const userRef = doc(db, 'users', params.userId);
  const statsRef = doc(db, 'platform_stats', 'summary');

  try {
    await runTransaction(db, async (tx) => {
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) throw new Error('Utilizador não encontrado.');
      const statsSnap = await tx.get(statsRef);
      const uData = userSnap.data();
      const prevBalance = Number(uData.walletAvailableKz || 0);

      let nextBalance = prevBalance;
      if (params.mode === 'CREDIT') nextBalance = Math.round((prevBalance + cleanAmount) * 100) / 100;
      else if (params.mode === 'DEBIT') {
        nextBalance = Math.max(0, Math.round((prevBalance - cleanAmount) * 100) / 100);
      } else {
        nextBalance = cleanAmount;
      }

      const delta = Math.round((nextBalance - prevBalance) * 100) / 100;

      tx.update(userRef, {
        walletAvailableKz: nextBalance,
        updatedAt: serverTimestamp(),
      });

      if (statsSnap.exists()) {
        const sData = statsSnap.data();
        tx.update(statsRef, {
          totalWalletBalanceKz: Math.max(
            0,
            Math.round((Number(sData.totalWalletBalanceKz || 0) + delta) * 100) / 100,
          ),
          updatedAt: serverTimestamp(),
        });
      }

      const tz = typeof uData.tzOffsetMinutes === 'number' ? uData.tzOffsetMinutes : -60;
      const { localDate, localTime, nowIso } = getLocalDateTime(tz);
      const actId = makeReverseChronoId('adm');
      const label =
        params.mode === 'CREDIT'
          ? 'Crédito Manual Admin'
          : params.mode === 'DEBIT'
            ? 'Débito Manual Admin'
            : 'Ajuste de Saldo Admin';

      const actPayload = buildActivityPayload({
        id: actId,
        userId: params.userId,
        userEmail: String(uData.email || `${params.userId}@lwei.ao`),
        date: localDate,
        time: localTime,
        timestampIso: nowIso,
        type: 'AJUSTE_ADMIN',
        typeLabel: label,
        vipLabel: `Admin (${params.adminEmail.slice(0, 40)})`,
        amountKz: Math.abs(delta),
        status: delta >= 0 ? 'CREDITADO' : 'CONCLUÍDO',
        details: `${params.reason.trim().slice(0, 220) || 'Ajuste administrativo'} · ${formatKz(
          prevBalance,
        )} -> ${formatKz(nextBalance)}.`,
      });

      tx.set(doc(db, 'users', params.userId, 'history', actId), actPayload);
      tx.set(doc(db, 'global_activities', actId), actPayload);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${params.userId}`);
  }
}

export async function adminFetchWalletReceipt(
  requestId: string,
): Promise<WalletReceiptDocument | null> {
  try {
    const snap = await getDoc(doc(db, 'wallet_receipts', requestId));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      id: String(d.id || snap.id),
      userId: String(d.userId || ''),
      fileName: String(d.fileName || 'comprovante'),
      mimeType: String(d.mimeType || 'image/jpeg'),
      dataUrl: String(d.dataUrl || ''),
      sizeBytes: Number(d.sizeBytes || 0),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `wallet_receipts/${requestId}`);
  }
}

export async function adminProcessWalletRequest(params: {
  request: WalletRequest;
  decision: 'APPROVE' | 'REJECT';
  adminUser: FirebaseUser;
  adminNote?: string;
}): Promise<void> {
  const { request, decision, adminUser, adminNote } = params;
  const trimmedReason = (adminNote || '').trim();
  if (decision === 'REJECT' && trimmedReason.length < 3) {
    throw new Error('Ao rejeitar um pedido, é obrigatório indicar o motivo (mínimo 3 caracteres).');
  }
  const reqRef = doc(db, 'wallet_requests', request.id);
  const userRef = doc(db, 'users', request.userId);
  const statsRef = doc(db, 'platform_stats', 'summary');
  const userHistRef = doc(db, 'users', request.userId, 'history', request.id);
  const globalActRef = doc(db, 'global_activities', request.id);

  try {
    await runTransaction(db, async (tx) => {
      const [reqSnap, userSnap, statsSnap, userHistSnap, globalActSnap] = await Promise.all([
        tx.get(reqRef),
        tx.get(userRef),
        tx.get(statsRef),
        tx.get(userHistRef),
        tx.get(globalActRef),
      ]);

      if (!reqSnap.exists()) {
        throw new Error('O pedido já não existe na base de dados.');
      }
      const reqData = reqSnap.data() as WalletRequest;
      if (reqData.status !== 'PENDENTE') {
        throw new Error('Este pedido já foi analisado anteriormente.');
      }
      if (!userSnap.exists()) {
        throw new Error('Conta de utilizador associada não encontrada.');
      }

      const uData = userSnap.data();
      const tz = typeof uData.tzOffsetMinutes === 'number' ? uData.tzOffsetMinutes : -60;
      const { localDate, localTime, nowIso } = getLocalDateTime(tz);
      const cleanNote = (adminNote || '').trim().slice(0, 300);
      const nextReqStatus = decision === 'APPROVE' ? 'APROVADO' : 'REJEITADO';

      const reqUpdate: Record<string, unknown> = {
        status: nextReqStatus,
        reviewedByUid: adminUser.uid,
        reviewedByEmail: (adminUser.email || 'admin@lwei.ao').slice(0, 160),
        reviewedAtIso: nowIso.slice(0, 64),
        updatedAt: serverTimestamp(),
      };
      if (cleanNote) {
        reqUpdate.adminNote = cleanNote;
      }
      tx.update(reqRef, reqUpdate);

      const amountKz = Number(reqData.amountKz || 0);
      const currBalance = Number(uData.walletAvailableKz || 0);
      let balanceDelta = 0;
      let nextHistStatus: OperationStatus = 'CONCLUÍDO';
      let nextTypeLabel = '';
      let nextDetails = '';

      if (reqData.type === 'DEPOSITO') {
        if (decision === 'APPROVE') {
          balanceDelta = amountKz;
          nextHistStatus = 'CREDITADO';
          nextTypeLabel = 'Depósito Aprovado';
          nextDetails = `Depósito de ${formatKz(amountKz)} via ${reqData.method} aprovado e creditado na carteira.${
            reqData.receiptFileName ? ` Comprovante: ${reqData.receiptFileName}.` : ''
          }${cleanNote ? ` Nota: ${cleanNote}.` : ''}`;
        } else {
          nextHistStatus = 'REJEITADO';
          nextTypeLabel = 'Depósito Rejeitado';
          nextDetails = `Pedido de depósito de ${formatKz(amountKz)} via ${reqData.method} rejeitado pela administração.${
            cleanNote ? ` Motivo: ${cleanNote}.` : ''
          }`;
        }
      } else {
        if (decision === 'APPROVE') {
          nextHistStatus = 'CONCLUÍDO';
          nextTypeLabel = 'Saque Aprovado';
          nextDetails = `Saque de ${formatKz(amountKz)} (líquido ${formatKz(
            reqData.netAmountKz,
          )}) para ${reqData.destination} via ${reqData.method} aprovado e concluído.${
            cleanNote ? ` Nota: ${cleanNote}.` : ''
          }`;
        } else {
          balanceDelta = amountKz;
          nextHistStatus = 'REJEITADO';
          nextTypeLabel = 'Saque Rejeitado (Devolvido)';
          nextDetails = `Pedido de saque de ${formatKz(
            amountKz,
          )} rejeitado pela administração. O valor foi devolvido à sua carteira.${
            cleanNote ? ` Motivo: ${cleanNote}.` : ''
          }`;
        }
      }

      if (balanceDelta !== 0) {
        tx.update(userRef, {
          walletAvailableKz: Math.max(0, Math.round((currBalance + balanceDelta) * 100) / 100),
          updatedAt: serverTimestamp(),
        });
        if (statsSnap.exists()) {
          const sData = statsSnap.data();
          tx.update(statsRef, {
            totalWalletBalanceKz: Math.max(
              0,
              Math.round((Number(sData.totalWalletBalanceKz || 0) + balanceDelta) * 100) / 100,
            ),
            updatedAt: serverTimestamp(),
          });
        }
      }

      const histType = reqData.type === 'DEPOSITO' ? 'RECARGA' : 'LEVANTAMENTO';
      const fallbackActPayload = buildActivityPayload({
        id: request.id,
        userId: request.userId,
        userEmail: reqData.userEmail,
        date: reqData.date || localDate,
        time: reqData.time || localTime,
        timestampIso: reqData.timestampIso || nowIso,
        type: histType,
        typeLabel: nextTypeLabel,
        vipLabel: reqData.method,
        amountKz,
        status: nextHistStatus,
        details: nextDetails,
        receiptFileName: reqData.receiptFileName,
      });

      if (userHistSnap.exists()) {
        tx.update(userHistRef, {
          typeLabel: nextTypeLabel.slice(0, 100),
          status: nextHistStatus,
          details: nextDetails.slice(0, 400),
        });
      } else {
        tx.set(userHistRef, fallbackActPayload);
      }

      if (globalActSnap.exists()) {
        tx.update(globalActRef, {
          typeLabel: nextTypeLabel.slice(0, 100),
          status: nextHistStatus,
          details: nextDetails.slice(0, 400),
        });
      } else {
        tx.set(globalActRef, fallbackActPayload);
      }
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('analisado anteriormente') ||
        error.message.includes('obrigatório indicar o motivo') ||
        error.message.includes('não existe'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `wallet_requests/${request.id}`);
  }
}

export async function adminManageUserPhoneAndStatus(params: {
  userId: string;
  phone?: string;
  accountStatus?: AccountStatus;
  fullName?: string;
}): Promise<void> {
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof params.phone === 'string') {
    payload.phone = params.phone.trim().slice(0, 40);
  }
  if (params.accountStatus) {
    payload.accountStatus = params.accountStatus;
  }
  if (typeof params.fullName === 'string' && params.fullName.trim().length >= 2) {
    payload.fullName = params.fullName.trim().slice(0, 120);
  }

  try {
    await updateDoc(doc(db, 'users', params.userId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${params.userId}`);
  }
}

export async function adminFetchUserMovementsAndPlans(userId: string): Promise<{
  history: ActivityRecord[];
  plans: UserVipPlan[];
}> {
  try {
    const [histSnap, plansSnap] = await Promise.all([
      getDocs(query(collection(db, 'users', userId, 'history'), limit(150))),
      getDocs(query(collection(db, 'users', userId, 'plans'), limit(100))),
    ]);

    const history = histSnap.docs
      .map((d) => d.data() as ActivityRecord)
      .sort((a, b) => Date.parse(b.timestampIso) - Date.parse(a.timestampIso));
    const plans = plansSnap.docs
      .map((d) => d.data() as UserVipPlan)
      .sort((a, b) => Date.parse(b.activatedAtIso) - Date.parse(a.activatedAtIso));

    return { history, plans };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${userId}/history`);
  }
}

export async function adminUpdateMovementStatus(params: {
  userId: string;
  activityId: string;
  newStatus: OperationStatus;
  newDetails?: string;
  rejectionReason?: string;
}): Promise<void> {
  const { userId, activityId, newStatus, newDetails, rejectionReason } = params;
  const cleanReason = (rejectionReason || '').trim().slice(0, 200);
  if ((newStatus === 'REJEITADO' || newStatus === 'ANULADO') && cleanReason.length < 3) {
    throw new Error(
      'Ao rejeitar ou anular um movimento, é obrigatório indicar o motivo (mínimo 3 caracteres).',
    );
  }

  const userHistRef = doc(db, 'users', userId, 'history', activityId);
  const globalActRef = doc(db, 'global_activities', activityId);

  try {
    await runTransaction(db, async (tx) => {
      const [uSnap, gSnap] = await Promise.all([tx.get(userHistRef), tx.get(globalActRef)]);
      const patch: Record<string, unknown> = { status: newStatus };
      const baseDetails =
        typeof newDetails === 'string' && newDetails.trim().length >= 2
          ? newDetails.trim()
          : String((uSnap.exists() ? uSnap.data().details : gSnap.data()?.details) || '');

      if (cleanReason && (newStatus === 'REJEITADO' || newStatus === 'ANULADO')) {
        const prefix = newStatus === 'REJEITADO' ? 'Motivo da rejeição' : 'Motivo da anulação';
        const combined = baseDetails.includes(cleanReason)
          ? baseDetails
          : `${baseDetails.replace(/\.$/, '')}. ${prefix}: ${cleanReason}.`;
        patch.details = combined.slice(0, 400);
      } else if (typeof newDetails === 'string' && newDetails.trim().length >= 2) {
        patch.details = newDetails.trim().slice(0, 400);
      }

      if (uSnap.exists()) tx.update(userHistRef, patch);
      if (gSnap.exists()) tx.update(globalActRef, patch);
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('obrigatório indicar o motivo')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `users/${userId}/history/${activityId}`);
  }
}

export async function adminDeleteMovementRecord(
  userId: string,
  activityId: string,
): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'users', userId, 'history', activityId));
  batch.delete(doc(db, 'global_activities', activityId));
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${userId}/history/${activityId}`);
  }
}

export async function adminUpdateUserPlanStatus(
  userId: string,
  planInstanceId: string,
  newStatus: 'ATIVO' | 'CONCLUIDO',
): Promise<void> {
  const userRef = doc(db, 'users', userId);
  const planRef = doc(db, 'users', userId, 'plans', planInstanceId);
  const statsRef = doc(db, 'platform_stats', 'summary');

  try {
    await runTransaction(db, async (tx) => {
      const [userSnap, planSnap, statsSnap] = await Promise.all([
        tx.get(userRef),
        tx.get(planRef),
        tx.get(statsRef),
      ]);
      if (!userSnap.exists() || !planSnap.exists()) {
        throw new Error('Plano ou utilizador não encontrado.');
      }
      const pData = planSnap.data() as UserVipPlan;
      if (pData.status === newStatus) return;

      const uData = userSnap.data();
      const invKz = Number(pData.investmentKz || 0);
      const isFinishing = newStatus === 'CONCLUIDO';
      const activeDelta = isFinishing ? -1 : 1;
      const completedDelta = isFinishing ? 1 : -1;
      const invDelta = isFinishing ? -invKz : invKz;

      const planPatch: Record<string, unknown> = {
        status: newStatus,
        updatedAt: serverTimestamp(),
      };
      if (isFinishing) {
        planPatch.completedAtIso = new Date().toISOString();
      }
      tx.update(planRef, planPatch);

      tx.update(userRef, {
        activePlansCount: Math.max(0, Number(uData.activePlansCount || 0) + activeDelta),
        completedPlansCount: Math.max(0, Number(uData.completedPlansCount || 0) + completedDelta),
        activeVirtualInvestmentKz: Math.max(
          0,
          Math.round((Number(uData.activeVirtualInvestmentKz || 0) + invDelta) * 100) / 100,
        ),
        updatedAt: serverTimestamp(),
      });

      if (statsSnap.exists()) {
        const sData = statsSnap.data();
        tx.update(statsRef, {
          totalActivePlans: Math.max(0, Number(sData.totalActivePlans || 0) + activeDelta),
          totalCompletedPlans: Math.max(0, Number(sData.totalCompletedPlans || 0) + completedDelta),
          totalCapitalInvestedKz: Math.max(
            0,
            Math.round((Number(sData.totalCapitalInvestedKz || 0) + invDelta) * 100) / 100,
          ),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${userId}/plans/${planInstanceId}`);
  }
}

export function getPlansForClass(
  vipPlans: VipPlanDefinition[],
  classId: VipClassDefinition['id'],
): VipPlanDefinition[] {
  return vipPlans.filter((p) => p.classId === classId);
}
