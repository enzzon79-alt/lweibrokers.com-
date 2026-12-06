import {
  collection,
  doc,
  getDoc,
  getDocs,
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
  ActivityRecord,
  DailyTaskState,
  PlatformConfig,
  PlatformStats,
  RechargeReceiptInfo,
  UserAccountPublic,
  UserVipPlan,
  VipClassDefinition,
  VipPlanDefinition,
} from '../types/invest.ts';
import { computeClickGain, formatKz } from '../utils/format.ts';
import {
  INITIAL_PLATFORM_CONFIG,
  INITIAL_PLATFORM_STATS,
  INITIAL_VIP_CLASSES,
  INITIAL_VIP_PLANS,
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
  const duration = Math.max(1, plan.durationDays || 45);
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

export async function checkIsAdminUser(firebaseUser: FirebaseUser): Promise<boolean> {
  if (!firebaseUser.emailVerified) return false;
  if (firebaseUser.email === 'enzzon79@gmail.com') return true;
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

    const batch = writeBatch(db);
    batch.set(userRef, {
      id: uid,
      fullName: safeName,
      email: safeEmail,
      phone: safePhone,
      createdAtIso: nowIso,
      tzOffsetMinutes: cleanTz,
      walletAvailableKz: 0,
      totalSimulatedGainsKz: 0,
      activeVirtualInvestmentKz: 0,
      activePlansCount: 0,
      completedPlansCount: 0,
      dailyTasks: makeEmptyDailyTasks(localDate, 3),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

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

  // Existing user: reset daily tasks if a new local calendar day has started
  const data = snap.data();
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
    (p) => p.status === 'ATIVO' && computeDaysElapsed(p, localDate) >= Math.max(1, p.durationDays || 45),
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
          typeLabel: 'Conclusão de Plano (45 Dias)',
          vipLabel: `${pData.className} · ${pData.vipName}`,
          amountKz: Number(pData.accumulatedGainKz || 0),
          status: 'CONCLUÍDO',
          details: `Ciclo de ${pData.durationDays || 45} dias concluído para ${pData.vipName}.`,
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
  try {
    await updateDoc(doc(db, 'users', user.id), {
      fullName: cleanName,
      phone: cleanPhone,
      tzOffsetMinutes: clampTzOffset(user.tzOffsetMinutes),
      updatedAt: serverTimestamp(),
    });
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
  const rounded = Math.round(amountKz * 100) / 100;
  if (!Number.isFinite(rounded) || rounded < minRechargeKz) {
    throw new Error(`O valor mínimo de recarga é ${formatKz(minRechargeKz)}.`);
  }
  if (rounded > 50_000_000) {
    throw new Error('Valor excede o limite permitido por operação.');
  }

  const cleanMethod = (method || 'Multicaixa Express').trim().slice(0, 100);
  const cleanReceipt = receipt?.fileName ? receipt.fileName.trim().slice(0, 160) : undefined;
  const { localDate, localTime, nowIso } = getLocalDateTime(user.tzOffsetMinutes);

  const userRef = doc(db, 'users', user.id);
  const statsRef = doc(db, 'platform_stats', 'summary');
  const actId = makeReverseChronoId('act');

  const detailsParts = [`Depósito via ${cleanMethod} creditado na carteira.`];
  if (cleanReceipt) {
    detailsParts.push(`Comprovante: ${cleanReceipt}.`);
  }

  const actPayload = buildActivityPayload({
    id: actId,
    userId: user.id,
    userEmail: user.email,
    date: localDate,
    time: localTime,
    timestampIso: nowIso,
    type: 'RECARGA',
    typeLabel: 'Recarga de Saldo',
    vipLabel: cleanMethod,
    amountKz: rounded,
    status: 'CREDITADO',
    details: detailsParts.join(' '),
    receiptFileName: cleanReceipt,
  });

  try {
    await runTransaction(db, async (tx) => {
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) {
        throw new Error('Perfil de utilizador não encontrado na base de dados.');
      }
      const statsSnap = await tx.get(statsRef);

      const currBalance = Number(userSnap.data().walletAvailableKz || 0);
      const nextBalance = Math.round((currBalance + rounded) * 100) / 100;

      tx.update(userRef, {
        walletAvailableKz: nextBalance,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'users', user.id, 'history', actId), actPayload);
      tx.set(doc(db, 'global_activities', actId), actPayload);

      if (statsSnap.exists()) {
        const sData = statsSnap.data();
        tx.update(statsRef, {
          totalWalletBalanceKz:
            Math.round((Number(sData.totalWalletBalanceKz || 0) + rounded) * 100) / 100,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.id}`);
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
  const actId = makeReverseChronoId('act');

  const feePct = Math.round(withdrawFeeRate * 100);
  const actPayload = buildActivityPayload({
    id: actId,
    userId: user.id,
    userEmail: user.email,
    date: localDate,
    time: localTime,
    timestampIso: nowIso,
    type: 'LEVANTAMENTO',
    typeLabel: 'Levantamento de Saldo',
    vipLabel: cleanMethod,
    amountKz: rounded,
    status: 'CONCLUÍDO',
    details: `Levantamento para ${cleanDest} via ${cleanMethod} · Taxa ${feePct}% (${formatKz(
      feeKz,
    )}) · Líquido ${formatKz(netAmountKz)}.`,
  });

  try {
    await runTransaction(db, async (tx) => {
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) {
        throw new Error('Perfil de utilizador não encontrado na base de dados.');
      }
      const statsSnap = await tx.get(statsRef);

      const currBalance = Number(userSnap.data().walletAvailableKz || 0);
      if (rounded > currBalance) {
        throw new Error('O valor solicitado excede o saldo disponível na carteira.');
      }

      const nextBalance = Math.max(0, Math.round((currBalance - rounded) * 100) / 100);
      tx.update(userRef, {
        walletAvailableKz: nextBalance,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'users', user.id, 'history', actId), actPayload);
      tx.set(doc(db, 'global_activities', actId), actPayload);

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
    if (error instanceof Error && error.message.includes('excede o saldo disponível')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `users/${user.id}`);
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

      if (statsSnap.exists()) {
        const sData = statsSnap.data();
        tx.update(statsRef, {
          totalActivePlans: Number(sData.totalActivePlans || 0) + 1,
          totalCapitalInvestedKz:
            Math.round((Number(sData.totalCapitalInvestedKz || 0) + planDef.investmentKz) * 100) /
            100,
          totalWalletBalanceKz: Math.max(
            0,
            Math.round((Number(sData.totalWalletBalanceKz || 0) - planDef.investmentKz) * 100) / 100,
          ),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('Saldo insuficiente')) {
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
          const finishedNow = elapsed >= Math.max(1, p.durationDays || 45);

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
              typeLabel: 'Conclusão de Plano (45 Dias)',
              vipLabel: `${p.className} · ${p.vipName}`,
              amountKz: nextAccumulated,
              status: 'CONCLUÍDO',
              details: `Ciclo de ${p.durationDays || 45} dias concluído para ${p.vipName}.`,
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
        error.message.includes('Nenhum plano'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `users/${user.id}`);
  }

  return resultSummary;
}

// ---------------------------------------------------------------------------
// Admin-Only Database Publishing & Management Helpers
// ---------------------------------------------------------------------------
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
): Promise<void> {
  const safeBalance = Math.max(0, Math.round(newBalanceKz * 100) / 100);
  try {
    await updateDoc(doc(db, 'users', userId), {
      walletAvailableKz: safeBalance,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${userId}`);
  }
}

export function getPlansForClass(
  vipPlans: VipPlanDefinition[],
  classId: VipClassDefinition['id'],
): VipPlanDefinition[] {
  return vipPlans.filter((p) => p.classId === classId);
}
