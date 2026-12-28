import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Ban,
  Check,
  CheckCircle2,
  Database,
  Download,
  Edit3,
  Eye,
  FileText,
  Loader2,
  LogOut,
  Minus,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { useFirebase } from '../contexts/FirebaseContext.tsx';
import { OperationType, db, handleFirestoreError } from '../firebase.ts';
import {
  adminAdjustUserBalanceDelta,
  adminDeleteMovementRecord,
  adminFetchUserMovementsAndPlans,
  adminFetchWalletReceipt,
  adminManageUserPhoneAndStatus,
  adminProcessWalletRequest,
  adminRecalculatePlatformStats,
  adminSavePlatformConfig,
  adminUpdateMovementStatus,
  adminUpdateUserPlanStatus,
} from '../services/firestoreService.ts';
import type {
  AccountStatus,
  ActivityRecord,
  ActivityType,
  AdminUserSummary,
  OperationStatus,
  UserVipPlan,
  WalletReceiptDocument,
  WalletRequest,
  WalletRequestStatus,
} from '../types/invest.ts';
import { formatDisplayDate, formatKz } from '../utils/format.ts';

interface AdminViewProps {
  isModal?: boolean;
  onCloseModal?: () => void;
}

type AdminTab = 'depositos' | 'saques' | 'saldo' | 'utilizadores' | 'movimentos' | 'config';

const ALL_STATUSES: OperationStatus[] = [
  'PENDENTE',
  'CREDITADO',
  'CONCLUÍDO',
  'REGISTADO',
  'REJEITADO',
  'ANULADO',
];

const ACTIVITY_TYPE_LABELS: Array<{ value: 'ALL' | ActivityType; label: string }> = [
  { value: 'ALL', label: 'Todos os Tipos' },
  { value: 'RECARGA', label: 'Depósito / Recarga' },
  { value: 'LEVANTAMENTO', label: 'Saque / Levantamento' },
  { value: 'ATIVACAO_VIP', label: 'Ativação VIP' },
  { value: 'TAREFA_CLIQUE', label: 'Tarefa Diária' },
  { value: 'CREDITO_DIARIO', label: 'Crédito Diário' },
  { value: 'CONCLUSAO_PLANO', label: 'Conclusão de Plano' },
  { value: 'BONUS_CONVITE', label: 'Lucro Convite (10%)' },
  { value: 'AJUSTE_ADMIN', label: 'Ajuste Administrativo' },
];

function getStatusColorClass(status: string): string {
  if (status === 'CREDITADO' || status === 'APROVADO' || status === 'ATIVO') {
    return 'text-emerald-700 font-semibold';
  }
  if (status === 'PENDENTE') {
    return 'text-amber-700 font-semibold';
  }
  if (status === 'REJEITADO' || status === 'SUSPENSO' || status === 'ANULADO') {
    return 'text-[#991B1B] font-semibold';
  }
  return 'text-[#5A564E] font-medium';
}

const DEPOSIT_REJECT_REASONS = [
  'Comprovante ilegível ou cortado',
  'Valor não corresponde ao comprovante',
  'Transferência não localizada na conta',
  'Comprovante duplicado ou inválido',
];

const WITHDRAW_REJECT_REASONS = [
  'IBAN ou número Multicaixa inválido',
  'Dados do destinatário inconsistentes',
  'Saldo insuficiente ou em verificação',
  'Pedido fora das regras operacionais',
];

const MOVEMENT_REJECT_REASONS = [
  'Operação duplicada ou inconsistente',
  'Comprovante ou dados não verificados',
  'Violação das regras da plataforma',
  'Cancelado por revisão administrativa',
];

export const AdminPanel: React.FC<AdminViewProps> = ({ isModal = false, onCloseModal }) => {
  const {
    firebaseUser,
    isAdmin,
    platformConfig,
    platformStats,
    vipClasses,
    vipPlans,
    loginWithGoogle,
    loginWithEmail,
    logout,
    publishInitialCatalog,
  } = useFirebase();

  const [activeTab, setActiveTab] = useState<AdminTab>('depositos');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [adminLoginEmail, setAdminLoginEmail] = useState('');
  const [adminLoginPassword, setAdminLoginPassword] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Live Firestore collections
  const [usersList, setUsersList] = useState<AdminUserSummary[]>([]);
  const [walletRequests, setWalletRequests] = useState<WalletRequest[]>([]);
  const [globalActivities, setGlobalActivities] = useState<
    Array<ActivityRecord & { userEmail: string }>
  >([]);

  // Deposits & Withdrawals filters, notes, receipt viewer & mandatory rejection modal
  const [reqStatusFilter, setReqStatusFilter] = useState<'ALL' | WalletRequestStatus>('ALL');
  const [reqSearch, setReqSearch] = useState('');
  const [requestNotes, setRequestNotes] = useState<Record<string, string>>({});

  const [receiptCache, setReceiptCache] = useState<Record<string, WalletReceiptDocument | null>>({});
  const [receiptLoadingIds, setReceiptLoadingIds] = useState<Record<string, boolean>>({});
  const [receiptErrorIds, setReceiptErrorIds] = useState<Record<string, string>>({});
  const fetchedReceiptIdsRef = useRef<Set<string>>(new Set());

  const [receiptModalReq, setReceiptModalReq] = useState<WalletRequest | null>(null);
  const [receiptModalDoc, setReceiptModalDoc] = useState<WalletReceiptDocument | null>(null);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);

  const [rejectModalReq, setRejectModalReq] = useState<WalletRequest | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);

  // Mandatory rejection modal for any movement record
  const [rejectModalMov, setRejectModalMov] = useState<ActivityRecord | null>(null);
  const [movModalRejectReason, setMovModalRejectReason] = useState('');
  const [movModalRejectError, setMovModalRejectError] = useState<string | null>(null);

  // Dedicated add/remove balance modal (supports choosing any user)
  const [balanceModalOpen, setBalanceModalOpen] = useState(false);
  const [balanceModalUserId, setBalanceModalUserId] = useState<string>('');
  const [balanceModalMode, setBalanceModalMode] = useState<'CREDIT' | 'DEBIT' | 'SET'>('CREDIT');
  const [balanceModalAmount, setBalanceModalAmount] = useState('');
  const [balanceModalReason, setBalanceModalReason] = useState('');
  const [balanceModalError, setBalanceModalError] = useState<string | null>(null);

  // Inline dedicated "Gerir Saldo" tab state
  const [saldoTabUserId, setSaldoTabUserId] = useState<string>('');
  const [saldoTabMode, setSaldoTabMode] = useState<'CREDIT' | 'DEBIT' | 'SET'>('CREDIT');
  const [saldoTabAmount, setSaldoTabAmount] = useState('');
  const [saldoTabReason, setSaldoTabReason] = useState('');
  const [saldoTabError, setSaldoTabError] = useState<string | null>(null);

  // Users tab filters & inline edits
  const [userSearch, setUserSearch] = useState('');
  const [userAccountFilter, setUserAccountFilter] = useState<'ALL' | AccountStatus>('ALL');
  const [editingPhoneUserId, setEditingPhoneUserId] = useState<string | null>(null);
  const [phoneDraft, setPhoneDraft] = useState('');

  // Movements tab state
  const [selectedUserId, setSelectedUserId] = useState<string>('ALL');
  const [userHistory, setUserHistory] = useState<ActivityRecord[]>([]);
  const [userPlans, setUserPlans] = useState<UserVipPlan[]>([]);
  const [loadingUserMovements, setLoadingUserMovements] = useState(false);
  const [movTypeFilter, setMovTypeFilter] = useState<'ALL' | ActivityType>('ALL');
  const [movStatusFilter, setMovStatusFilter] = useState<'ALL' | OperationStatus>('ALL');
  const [movSearch, setMovSearch] = useState('');

  // Inline movement editing & 2-step delete
  const [editingMovId, setEditingMovId] = useState<string | null>(null);
  const [movStatusDraft, setMovStatusDraft] = useState<OperationStatus>('CONCLUÍDO');
  const [movDetailsDraft, setMovDetailsDraft] = useState('');
  const [movRejectionReason, setMovRejectionReason] = useState('');
  const [confirmDeleteMovId, setConfirmDeleteMovId] = useState<string | null>(null);

  // Manual balance/movement form
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualTargetUserId, setManualTargetUserId] = useState('');
  const [manualMode, setManualMode] = useState<'CREDIT' | 'DEBIT' | 'SET'>('CREDIT');
  const [manualAmount, setManualAmount] = useState('');
  const [manualReason, setManualReason] = useState('');

  // Config tab inputs
  const [minRechargeInput, setMinRechargeInput] = useState('');
  const [minWithdrawInput, setMinWithdrawInput] = useState('');
  const [feePercentInput, setFeePercentInput] = useState('');
  const [durationDaysInput, setDurationDaysInput] = useState('');

  useEffect(() => {
    if (platformConfig) {
      setMinRechargeInput(String(platformConfig.minRechargeKz));
      setMinWithdrawInput(String(platformConfig.minWithdrawKz));
      setFeePercentInput(String(Math.round(platformConfig.withdrawFeeRate * 100)));
      setDurationDaysInput(String(platformConfig.planDurationDays));
    }
  }, [platformConfig]);

  // Real-time Firestore subscriptions for Admin only
  useEffect(() => {
    if (!firebaseUser || !isAdmin) {
      setUsersList([]);
      setWalletRequests([]);
      setGlobalActivities([]);
      setReceiptCache({});
      setReceiptLoadingIds({});
      setReceiptErrorIds({});
      fetchedReceiptIdsRef.current.clear();
      return;
    }

    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(500)),
      (snap) => {
        const list: AdminUserSummary[] = snap.docs.map((d) => {
          const u = d.data();
          const aStatus = u.accountStatus === 'SUSPENSO' ? 'SUSPENSO' : 'ATIVO';
          return {
            id: String(u.id || d.id),
            fullName: String(u.fullName || 'Investidor'),
            email: String(u.email || ''),
            phone: String(u.phone || ''),
            accountStatus: aStatus,
            createdAtIso: String(u.createdAtIso || ''),
            walletAvailableKz: Number(u.walletAvailableKz || 0),
            totalSimulatedGainsKz: Number(u.totalSimulatedGainsKz || 0),
            activeVirtualInvestmentKz: Number(u.activeVirtualInvestmentKz || 0),
            activePlansCount: Number(u.activePlansCount || 0),
            completedPlansCount: Number(u.completedPlansCount || 0),
            tasksCompletedToday: Number(u.dailyTasks?.clicksToday || 0),
            referralCode: String(u.referralCode || ''),
            referredCount: Number(u.referredCount || 0),
            referralEarningsKz: Number(u.referralEarningsKz || 0),
          };
        });
        setUsersList(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'users'),
    );

    const unsubRequests = onSnapshot(
      query(collection(db, 'wallet_requests'), orderBy('createdAt', 'desc'), limit(150)),
      (snap) => {
        const reqs = snap.docs.map((d) => {
          const r = d.data();
          return {
            ...(r as WalletRequest),
            id: String(r.id || d.id),
          };
        });
        setWalletRequests(reqs);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'wallet_requests'),
    );

    const unsubActivities = onSnapshot(
      query(collection(db, 'global_activities'), orderBy('createdAt', 'desc'), limit(150)),
      (snap) => {
        const acts = snap.docs.map((d) => {
          const a = d.data();
          return {
            ...(a as ActivityRecord),
            id: String(a.id || d.id),
            userId: String(a.userId || ''),
            userEmail: String(a.userEmail || ''),
          };
        });
        setGlobalActivities(acts);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'global_activities'),
    );

    return () => {
      unsubUsers();
      unsubRequests();
      unsubActivities();
    };
  }, [firebaseUser, isAdmin]);

  const loadUserMovements = useCallback(async (uid: string) => {
    if (!uid || uid === 'ALL') {
      setUserHistory([]);
      setUserPlans([]);
      return;
    }
    setLoadingUserMovements(true);
    try {
      const res = await adminFetchUserMovementsAndPlans(uid);
      setUserHistory(res.history);
      setUserPlans(res.plans);
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao carregar movimentações do utilizador.',
      });
    } finally {
      setLoadingUserMovements(false);
    }
  }, []);

  useEffect(() => {
    if (selectedUserId !== 'ALL') {
      void loadUserMovements(selectedUserId);
      setManualTargetUserId(selectedUserId);
    } else {
      setUserHistory([]);
      setUserPlans([]);
    }
  }, [selectedUserId, loadUserMovements]);

  const usersById = useMemo(() => {
    const map = new Map<string, AdminUserSummary>();
    for (const u of usersList) map.set(u.id, u);
    return map;
  }, [usersList]);

  const pendingDepositsCount = useMemo(
    () => walletRequests.filter((r) => r.status === 'PENDENTE' && r.type === 'DEPOSITO').length,
    [walletRequests],
  );
  const pendingWithdrawsCount = useMemo(
    () => walletRequests.filter((r) => r.status === 'PENDENTE' && r.type === 'SAQUE').length,
    [walletRequests],
  );

  const liveMetrics = useMemo(() => {
    const totalUsers = usersList.length;
    const suspendedUsers = usersList.filter((u) => u.accountStatus === 'SUSPENSO').length;
    const totalActivePlans = usersList.reduce((s, u) => s + u.activePlansCount, 0);
    const totalCompletedPlans = usersList.reduce((s, u) => s + u.completedPlansCount, 0);
    const totalVirtualInvestedKz = usersList.reduce((s, u) => s + u.activeVirtualInvestmentKz, 0);
    const totalSimulatedGainsPaidKz = usersList.reduce((s, u) => s + u.totalSimulatedGainsKz, 0);
    const totalWalletBalanceKz = usersList.reduce((s, u) => s + u.walletAvailableKz, 0);

    return {
      totalUsers,
      suspendedUsers,
      totalActivePlans,
      totalCompletedPlans,
      totalVirtualInvestedKz,
      totalSimulatedGainsPaidKz,
      totalWalletBalanceKz,
      totalCreditsLogged: platformStats?.totalCreditsLogged ?? 0,
      totalTasksClicksLogged: platformStats?.totalTasksClicksLogged ?? 0,
    };
  }, [usersList, platformStats]);

  const sortWalletRequests = useCallback((list: WalletRequest[]) => {
    const rank = (s: WalletRequestStatus) => (s === 'PENDENTE' ? 0 : s === 'APROVADO' ? 1 : 2);
    return [...list].sort((a, b) => {
      const diff = rank(a.status) - rank(b.status);
      if (diff !== 0) return diff;
      return Date.parse(b.timestampIso || '') - Date.parse(a.timestampIso || '');
    });
  }, []);

  const allDeposits = useMemo(
    () => sortWalletRequests(walletRequests.filter((r) => r.type === 'DEPOSITO')),
    [walletRequests, sortWalletRequests],
  );
  const allWithdraws = useMemo(
    () => sortWalletRequests(walletRequests.filter((r) => r.type === 'SAQUE')),
    [walletRequests, sortWalletRequests],
  );

  const filteredDeposits = useMemo(() => {
    const q = reqSearch.trim().toLowerCase();
    return allDeposits.filter((r) => {
      if (reqStatusFilter !== 'ALL' && r.status !== reqStatusFilter) return false;
      if (q) {
        const hay = `${r.userName} ${r.userEmail} ${r.userPhone} ${r.method} ${r.destination} ${r.receiptFileName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allDeposits, reqStatusFilter, reqSearch]);

  const filteredWithdraws = useMemo(() => {
    const q = reqSearch.trim().toLowerCase();
    return allWithdraws.filter((r) => {
      if (reqStatusFilter !== 'ALL' && r.status !== reqStatusFilter) return false;
      if (q) {
        const hay = `${r.userName} ${r.userEmail} ${r.userPhone} ${r.method} ${r.destination}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allWithdraws, reqStatusFilter, reqSearch]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return usersList.filter((u) => {
      if (userAccountFilter !== 'ALL' && u.accountStatus !== userAccountFilter) return false;
      if (q) {
        const hay = `${u.fullName} ${u.email} ${u.phone} ${u.referralCode} ${u.id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [usersList, userAccountFilter, userSearch]);

  const displayedMovements = useMemo(() => {
    const source = selectedUserId === 'ALL' ? globalActivities : userHistory;
    const q = movSearch.trim().toLowerCase();
    return source.filter((m) => {
      if (movTypeFilter !== 'ALL' && m.type !== movTypeFilter) return false;
      if (movStatusFilter !== 'ALL' && m.status !== movStatusFilter) return false;
      if (q) {
        const userObj = m.userId ? usersById.get(m.userId) : undefined;
        const hay = `${m.id} ${m.userEmail || ''} ${userObj?.fullName || ''} ${m.typeLabel} ${m.vipLabel} ${m.details}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [selectedUserId, globalActivities, userHistory, movTypeFilter, movStatusFilter, movSearch, usersById]);

  const selectedUserObj = selectedUserId !== 'ALL' ? usersById.get(selectedUserId) : undefined;

  // Handlers
  const handleGoogleAdminLogin = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Falha na autenticação Google.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleEmailAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminLoginEmail.trim() || !adminLoginPassword) {
      setAuthError('Introduza o email e senha de administração.');
      return;
    }
    setAuthError(null);
    setAuthLoading(true);
    try {
      await loginWithEmail(adminLoginEmail.trim(), adminLoginPassword);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Falha ao iniciar sessão administrativa.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handlePublishCatalog = async () => {
    setActionBusy(true);
    setActionMsg(null);
    try {
      await publishInitialCatalog();
      setActionMsg({
        type: 'ok',
        text: 'Catálogo VIP, configurações e estatísticas sincronizados no Firestore.',
      });
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao publicar catálogo.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleRecalculateStats = async () => {
    setActionBusy(true);
    setActionMsg(null);
    try {
      await adminRecalculatePlatformStats();
      setActionMsg({
        type: 'ok',
        text: 'Estatísticas globais recalculadas em tempo real a partir do Firestore.',
      });
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao recalcular estatísticas.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!platformConfig) return;
    setActionBusy(true);
    setActionMsg(null);
    try {
      const nextMinRecharge = Math.max(100, Number(minRechargeInput) || 500);
      const nextMinWithdraw = Math.max(100, Number(minWithdrawInput) || 700);
      const nextFeeRate = Math.max(0, Math.min(0.5, (Number(feePercentInput) || 0) / 100));
      const nextDuration = Math.max(1, Math.min(365, Math.round(Number(durationDaysInput) || 25)));

      await adminSavePlatformConfig({
        ...platformConfig,
        minRechargeKz: nextMinRecharge,
        minWithdrawKz: nextMinWithdraw,
        withdrawFeeRate: nextFeeRate,
        planDurationDays: nextDuration,
      });
      setActionMsg({
        type: 'ok',
        text: 'Regras operacionais atualizadas no Firestore em tempo real.',
      });
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao atualizar configurações.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const fetchAndCacheReceipt = useCallback(
    async (requestId: string, force = false): Promise<WalletReceiptDocument | null> => {
      if (!force && requestId in receiptCache) {
        return receiptCache[requestId];
      }
      fetchedReceiptIdsRef.current.add(requestId);
      setReceiptLoadingIds((prev) => ({ ...prev, [requestId]: true }));
      setReceiptErrorIds((prev) => {
        if (!(requestId in prev)) return prev;
        const next = { ...prev };
        delete next[requestId];
        return next;
      });
      try {
        const docData = await adminFetchWalletReceipt(requestId);
        const resolved = docData && docData.dataUrl ? docData : null;
        setReceiptCache((prev) => ({ ...prev, [requestId]: resolved }));
        return resolved;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Não foi possível carregar o comprovante.';
        setReceiptErrorIds((prev) => ({ ...prev, [requestId]: msg }));
        throw err;
      } finally {
        setReceiptLoadingIds((prev) => {
          if (!prev[requestId]) return prev;
          const next = { ...prev };
          delete next[requestId];
          return next;
        });
      }
    },
    [receiptCache],
  );

  useEffect(() => {
    if (!firebaseUser || !isAdmin || activeTab !== 'depositos') return;
    const candidates = filteredDeposits
      .slice(0, 30)
      .filter(
        (req) =>
          (req.hasReceiptFile || req.receiptFileName || req.status === 'PENDENTE') &&
          !fetchedReceiptIdsRef.current.has(req.id),
      );
    if (candidates.length === 0) return;

    for (const req of candidates) {
      void fetchAndCacheReceipt(req.id).catch(() => undefined);
    }
  }, [firebaseUser, isAdmin, activeTab, filteredDeposits, fetchAndCacheReceipt]);

  const handleOpenReceiptModal = async (req: WalletRequest) => {
    setReceiptModalReq(req);
    setReceiptError(null);

    const cached = receiptCache[req.id];
    if (cached && cached.dataUrl) {
      setReceiptModalDoc(cached);
      setReceiptLoading(false);
      return;
    }

    setReceiptModalDoc(null);
    setReceiptLoading(true);
    try {
      const docData = await fetchAndCacheReceipt(req.id, true);
      if (!docData || !docData.dataUrl) {
        setReceiptError(
          req.receiptFileName
            ? `Este pedido registou apenas o nome do ficheiro ("${req.receiptFileName}") sem ficheiro de imagem associado.`
            : 'Nenhum ficheiro de comprovante foi anexado a este pedido.',
        );
      } else {
        setReceiptModalDoc(docData);
      }
    } catch (err) {
      setReceiptError(
        err instanceof Error ? err.message : 'Não foi possível carregar o comprovante.',
      );
    } finally {
      setReceiptLoading(false);
    }
  };

  const handleOpenMovementReceipt = (mov: ActivityRecord) => {
    const matchedDeposit = allDeposits.find((d) => d.id === mov.id);
    if (matchedDeposit) {
      void handleOpenReceiptModal(matchedDeposit);
      return;
    }
    const owner = mov.userId ? usersById.get(mov.userId) : undefined;
    const fallbackReq: WalletRequest = {
      id: mov.id,
      userId: mov.userId || '',
      userEmail: mov.userEmail || owner?.email || '',
      userName: owner?.fullName || mov.userEmail || 'Investidor',
      userPhone: owner?.phone || '',
      type: 'DEPOSITO',
      amountKz: mov.amountKz,
      feeKz: 0,
      netAmountKz: mov.amountKz,
      method: mov.vipLabel || 'Recarga',
      destination: 'Tesouraria LWEI INVEST',
      receiptFileName: mov.receiptFileName,
      hasReceiptFile: Boolean(mov.receiptFileName),
      status:
        mov.status === 'REJEITADO' || mov.status === 'ANULADO'
          ? 'REJEITADO'
          : mov.status === 'CREDITADO' || mov.status === 'CONCLUÍDO'
            ? 'APROVADO'
            : 'PENDENTE',
      date: mov.date,
      time: mov.time,
      timestampIso: mov.timestampIso,
    };
    void handleOpenReceiptModal(fallbackReq);
  };

  const handleOpenRejectModal = (req: WalletRequest) => {
    setRejectModalReq(req);
    setRejectReason((requestNotes[req.id] || '').trim());
    setRejectError(null);
  };

  const handleProcessWalletRequest = async (
    req: WalletRequest,
    decision: 'APPROVE' | 'REJECT',
    explicitReason?: string,
  ): Promise<boolean> => {
    if (!firebaseUser) return false;
    const noteToUse = (explicitReason ?? requestNotes[req.id] ?? '').trim();
    if (decision === 'REJECT' && noteToUse.length < 3) {
      setRejectError('É obrigatório indicar o motivo da rejeição (mínimo 3 caracteres).');
      return false;
    }

    setActionBusy(true);
    setActionMsg(null);
    setRejectError(null);
    try {
      await adminProcessWalletRequest({
        request: req,
        decision,
        adminUser: firebaseUser,
        adminNote: noteToUse,
      });
      setRequestNotes((prev) => {
        const next = { ...prev };
        delete next[req.id];
        return next;
      });
      if (rejectModalReq?.id === req.id) {
        setRejectModalReq(null);
        setRejectReason('');
      }
      if (receiptModalReq?.id === req.id) {
        setReceiptModalReq(null);
        setReceiptModalDoc(null);
      }
      const verb = decision === 'APPROVE' ? 'aprovado' : 'rejeitado';
      const label = req.type === 'DEPOSITO' ? 'Depósito' : 'Saque';
      setActionMsg({
        type: 'ok',
        text:
          decision === 'REJECT'
            ? `${label} de ${formatKz(req.amountKz)} (${req.userName}) ${verb} com motivo registado.`
            : `${label} de ${formatKz(req.amountKz)} (${req.userName}) ${verb} em tempo real.`,
      });
      if (selectedUserId === req.userId) {
        void loadUserMovements(req.userId);
      }
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao processar pedido.';
      setActionMsg({ type: 'err', text: msg });
      if (decision === 'REJECT') setRejectError(msg);
      return false;
    } finally {
      setActionBusy(false);
    }
  };

  const handleSaveUserPhone = async (user: AdminUserSummary, nextPhoneValue: string) => {
    setActionBusy(true);
    setActionMsg(null);
    try {
      const nextPhone = nextPhoneValue.trim();
      await adminManageUserPhoneAndStatus({
        userId: user.id,
        phone: nextPhone,
      });
      setEditingPhoneUserId(null);
      setActionMsg({
        type: 'ok',
        text: `Número de ${user.fullName} atualizado em tempo real.`,
      });
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao atualizar número.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleToggleAccountStatus = async (user: AdminUserSummary) => {
    const nextStatus: AccountStatus = user.accountStatus === 'SUSPENSO' ? 'ATIVO' : 'SUSPENSO';
    setActionBusy(true);
    setActionMsg(null);
    try {
      await adminManageUserPhoneAndStatus({
        userId: user.id,
        accountStatus: nextStatus,
      });
      setActionMsg({
        type: 'ok',
        text:
          nextStatus === 'SUSPENSO'
            ? `Conta de ${user.fullName} suspensa para operações financeiras.`
            : `Conta de ${user.fullName} reativada.`,
      });
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao alterar estado da conta.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const openBalanceModal = (
    user: AdminUserSummary | null,
    mode: 'CREDIT' | 'DEBIT' | 'SET',
  ) => {
    const resolvedUser = user ?? usersList[0] ?? null;
    setBalanceModalUserId(resolvedUser?.id ?? '');
    setBalanceModalMode(mode);
    setBalanceModalAmount(
      mode === 'SET' && resolvedUser ? String(resolvedUser.walletAvailableKz) : '',
    );
    setBalanceModalReason('');
    setBalanceModalError(null);
    setBalanceModalOpen(true);
  };

  const applyBalanceAdjustment = async (params: {
    userId: string;
    mode: 'CREDIT' | 'DEBIT' | 'SET';
    amountStr: string;
    reasonStr: string;
    onError: (msg: string) => void;
    onSuccess: () => void;
  }) => {
    const targetUser = usersById.get(params.userId);
    if (!targetUser) {
      params.onError('Selecione um utilizador válido.');
      return;
    }
    const parsedAmount = Number(params.amountStr);
    if (
      !Number.isFinite(parsedAmount) ||
      (params.mode === 'SET' ? parsedAmount < 0 : parsedAmount <= 0)
    ) {
      params.onError(
        params.mode === 'SET'
          ? 'Informe um valor de saldo válido (0 ou superior).'
          : 'Informe um valor em Kz maior que zero.',
      );
      return;
    }
    if (params.mode === 'DEBIT' && parsedAmount > targetUser.walletAvailableKz) {
      params.onError(
        `O valor a remover não pode exceder o saldo atual (${formatKz(
          targetUser.walletAvailableKz,
        )}).`,
      );
      return;
    }
    const cleanReason = params.reasonStr.trim();
    if (cleanReason.length < 3) {
      params.onError('Indique o motivo do ajuste (mínimo 3 caracteres).');
      return;
    }

    setActionBusy(true);
    setActionMsg(null);
    try {
      await adminAdjustUserBalanceDelta({
        userId: targetUser.id,
        mode: params.mode,
        amountKz: parsedAmount,
        reason: cleanReason,
        adminEmail: firebaseUser?.email || 'enzzon79@gmail.com',
      });
      const verb =
        params.mode === 'CREDIT'
          ? `adicionados ${formatKz(parsedAmount)} ao saldo de`
          : params.mode === 'DEBIT'
            ? `removidos ${formatKz(parsedAmount)} do saldo de`
            : `saldo atualizado para ${formatKz(parsedAmount)} para`;
      setActionMsg({
        type: 'ok',
        text: `${targetUser.fullName}: ${verb} com motivo registado.`,
      });
      if (selectedUserId === targetUser.id) void loadUserMovements(targetUser.id);
      params.onSuccess();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao ajustar saldo.';
      params.onError(msg);
      setActionMsg({ type: 'err', text: msg });
    } finally {
      setActionBusy(false);
    }
  };

  const handleSubmitBalanceModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setBalanceModalError(null);
    await applyBalanceAdjustment({
      userId: balanceModalUserId,
      mode: balanceModalMode,
      amountStr: balanceModalAmount,
      reasonStr: balanceModalReason,
      onError: (msg) => setBalanceModalError(msg),
      onSuccess: () => {
        setBalanceModalOpen(false);
        setBalanceModalAmount('');
        setBalanceModalReason('');
      },
    });
  };

  const handleSubmitSaldoTab = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaldoTabError(null);
    await applyBalanceAdjustment({
      userId: saldoTabUserId || usersList[0]?.id || '',
      mode: saldoTabMode,
      amountStr: saldoTabAmount,
      reasonStr: saldoTabReason,
      onError: (msg) => setSaldoTabError(msg),
      onSuccess: () => {
        setSaldoTabAmount('');
        setSaldoTabReason('');
      },
    });
  };

  const handleOpenRejectMovementModal = (mov: ActivityRecord) => {
    setRejectModalMov(mov);
    setMovModalRejectReason('');
    setMovModalRejectError(null);
  };

  const handleConfirmRejectMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectModalMov) return;
    const uid = rejectModalMov.userId || (selectedUserId !== 'ALL' ? selectedUserId : '');
    if (!uid) {
      setMovModalRejectError('Utilizador associado ao movimento não identificado.');
      return;
    }
    const cleanReason = movModalRejectReason.trim();
    if (cleanReason.length < 3) {
      setMovModalRejectError('É obrigatório indicar o motivo da rejeição (mínimo 3 caracteres).');
      return;
    }
    setActionBusy(true);
    setActionMsg(null);
    setMovModalRejectError(null);
    try {
      await adminUpdateMovementStatus({
        userId: uid,
        activityId: rejectModalMov.id,
        newStatus: 'REJEITADO',
        newDetails: rejectModalMov.details,
        rejectionReason: cleanReason,
      });
      setRejectModalMov(null);
      setMovModalRejectReason('');
      setActionMsg({
        type: 'ok',
        text: 'Movimento rejeitado com motivo registado no histórico do utilizador e global.',
      });
      if (selectedUserId !== 'ALL') void loadUserMovements(selectedUserId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao rejeitar movimento.';
      setMovModalRejectError(msg);
      setActionMsg({ type: 'err', text: msg });
    } finally {
      setActionBusy(false);
    }
  };

  const handleSubmitManualMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = manualTargetUserId || (selectedUserId !== 'ALL' ? selectedUserId : '');
    const parsedAmount = Number(manualAmount);
    if (!targetId) {
      setActionMsg({ type: 'err', text: 'Selecione um utilizador para registar o movimento.' });
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setActionMsg({ type: 'err', text: 'Informe um valor em Kz válido.' });
      return;
    }
    setActionBusy(true);
    setActionMsg(null);
    try {
      await adminAdjustUserBalanceDelta({
        userId: targetId,
        mode: manualMode,
        amountKz: parsedAmount,
        reason: manualReason.trim() || 'Ajuste manual pela administração',
        adminEmail: firebaseUser?.email || 'enzzon79@gmail.com',
      });
      setManualAmount('');
      setManualReason('');
      setShowManualForm(false);
      setActionMsg({ type: 'ok', text: 'Movimento administrativo aplicado e registado.' });
      if (selectedUserId === targetId) void loadUserMovements(targetId);
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao registar movimento manual.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleSaveMovementEdit = async (mov: ActivityRecord) => {
    const uid = mov.userId || (selectedUserId !== 'ALL' ? selectedUserId : '');
    if (!uid) {
      setActionMsg({ type: 'err', text: 'Utilizador associado ao movimento não identificado.' });
      return;
    }
    const needsReason = movStatusDraft === 'REJEITADO' || movStatusDraft === 'ANULADO';
    if (needsReason && movRejectionReason.trim().length < 3) {
      setActionMsg({
        type: 'err',
        text: 'Ao rejeitar ou anular um movimento, é obrigatório indicar o motivo.',
      });
      return;
    }

    setActionBusy(true);
    setActionMsg(null);
    try {
      await adminUpdateMovementStatus({
        userId: uid,
        activityId: mov.id,
        newStatus: movStatusDraft,
        newDetails: movDetailsDraft,
        rejectionReason: needsReason ? movRejectionReason.trim() : undefined,
      });
      setEditingMovId(null);
      setMovRejectionReason('');
      setActionMsg({ type: 'ok', text: 'Movimento atualizado no histórico do utilizador e global.' });
      if (selectedUserId !== 'ALL') void loadUserMovements(selectedUserId);
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao atualizar movimento.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleDeleteMovement = async (mov: ActivityRecord) => {
    const uid = mov.userId || (selectedUserId !== 'ALL' ? selectedUserId : '');
    if (!uid) return;
    setActionBusy(true);
    setActionMsg(null);
    try {
      await adminDeleteMovementRecord(uid, mov.id);
      setConfirmDeleteMovId(null);
      setActionMsg({ type: 'ok', text: 'Registo de movimento removido do Firestore.' });
      if (selectedUserId !== 'ALL') void loadUserMovements(selectedUserId);
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao remover registo.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleToggleUserPlanStatus = async (plan: UserVipPlan) => {
    if (selectedUserId === 'ALL') return;
    const nextStatus = plan.status === 'ATIVO' ? 'CONCLUIDO' : 'ATIVO';
    setActionBusy(true);
    setActionMsg(null);
    try {
      await adminUpdateUserPlanStatus(selectedUserId, plan.instanceId, nextStatus);
      setActionMsg({
        type: 'ok',
        text: `Plano ${plan.vipName} atualizado para ${nextStatus}.`,
      });
      void loadUserMovements(selectedUserId);
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao atualizar estado do plano VIP.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const inspectUserMovements = (userId: string) => {
    setSelectedUserId(userId);
    setManualTargetUserId(userId);
    setActiveTab('movimentos');
  };

  const content = !firebaseUser ? (
    <div className="bg-white border border-[#E2DACB] rounded-2xl p-6 sm:p-8 max-w-md w-full mx-auto space-y-5 shadow-xl">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#8C7A52]">
            <ShieldCheck className="w-4 h-4" />
            <span>Acesso Administrativo</span>
          </div>
          <h2 className="font-display text-xl font-bold text-[#1C2127]">Painel Administrativo</h2>
          <p className="text-xs text-[#6E6A61]">
            Autentique-se com a conta administrativa autorizada no Firebase para gerir depósitos,
            comprovantes, saques e movimentações em tempo real.
          </p>
        </div>
        {isModal && onCloseModal && (
          <button
            type="button"
            onClick={onCloseModal}
            className="text-[#6E6A61] hover:text-[#1C2127] p-1 cursor-pointer"
            aria-label="Fechar janela administrativa"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {authError && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900"
        >
          {authError}
        </div>
      )}

      <form onSubmit={handleEmailAdminLogin} className="space-y-3">
        <div className="space-y-1">
          <label className="block text-xs font-semibold text-[#1C2127]" htmlFor="adm-email">
            Email Administrativo
          </label>
          <input
            id="adm-email"
            type="email"
            autoComplete="email"
            value={adminLoginEmail}
            onChange={(e) => setAdminLoginEmail(e.target.value)}
            placeholder="email@admin.com"
            className="w-full h-10 px-3.5 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl text-xs text-[#1C2127] focus:outline-none focus:border-[#B5A379]"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-semibold text-[#1C2127]" htmlFor="adm-pass">
            Senha
          </label>
          <input
            id="adm-pass"
            type="password"
            autoComplete="current-password"
            value={adminLoginPassword}
            onChange={(e) => setAdminLoginPassword(e.target.value)}
            placeholder="Senha da conta"
            className="w-full h-10 px-3.5 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl text-xs text-[#1C2127] focus:outline-none focus:border-[#B5A379]"
          />
        </div>
        <button
          type="submit"
          disabled={authLoading}
          className="w-full h-11 rounded-xl bg-[#B5A57D] hover:bg-[#A39268] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
        >
          <ShieldCheck className="w-4 h-4" />
          <span>{authLoading ? 'A autenticar...' : 'Entrar no Painel Adm'}</span>
        </button>
      </form>

      <div className="flex items-center gap-3">
        <div className="h-px flex-1 bg-[#EFE8D8]" />
        <span className="text-[11px] text-[#8E8A82] uppercase tracking-wider">ou</span>
        <div className="h-px flex-1 bg-[#EFE8D8]" />
      </div>

      <button
        type="button"
        onClick={() => void handleGoogleAdminLogin()}
        disabled={authLoading}
        className="w-full h-11 rounded-xl bg-[#161B24] hover:bg-[#232A38] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
      >
        <ShieldCheck className="w-4 h-4 text-[#D2C29B]" />
        <span>{authLoading ? 'A autenticar...' : 'Entrar com Conta Google Admin'}</span>
      </button>
    </div>
  ) : !isAdmin ? (
    <div className="bg-white border border-[#E2DACB] rounded-2xl p-6 sm:p-8 max-w-md w-full mx-auto space-y-4 shadow-xl text-center">
      <div className="w-11 h-11 rounded-xl bg-red-50 border border-red-200 text-[#991B1B] flex items-center justify-center mx-auto">
        <ShieldCheck className="w-5 h-5" />
      </div>
      <div className="space-y-1">
        <h2 className="font-display text-lg font-bold text-[#1C2127]">Acesso Restrito</h2>
        <p className="text-xs text-[#6E6A61] leading-relaxed">
          A conta <strong>{firebaseUser.email}</strong> não possui privilégios de administração no
          Firestore.
        </p>
      </div>
      <div className="flex items-center gap-2 justify-center">
        {isModal && onCloseModal && (
          <button
            type="button"
            onClick={onCloseModal}
            className="h-10 px-4 rounded-xl border border-[#E2DACB] text-xs font-semibold text-[#1C2127] cursor-pointer whitespace-nowrap"
          >
            Fechar
          </button>
        )}
        <button
          type="button"
          onClick={() => void logout()}
          className="h-10 px-4 rounded-xl bg-[#161B24] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
        >
          Trocar Conta
        </button>
      </div>
    </div>
  ) : (
    <div className="space-y-6 w-full bg-[#FAF7F0] p-4 sm:p-6 rounded-2xl border border-[#E2DACB]">
      {/* Top Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E2DACB] pb-5">
        <div>
          <p className="text-xs font-semibold text-[#8C7A52] uppercase tracking-wider mb-1">
            Administração · Tempo Real ({firebaseUser.email})
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1C2127]">
            Controlo Central LWEI INVEST
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handlePublishCatalog()}
            disabled={actionBusy}
            className="h-9 px-3.5 rounded-xl bg-[#B5A57D] hover:bg-[#A39268] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Database className="w-3.5 h-3.5" />
            <span>
              {vipClasses.length === 0 ? 'Inicializar Catálogo' : 'Sincronizar Catálogo'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => void handleRecalculateStats()}
            disabled={actionBusy}
            className="h-9 px-3.5 rounded-xl border border-[#E2DACB] bg-white text-xs font-medium text-[#1C2127] hover:bg-[#FAF7F0] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${actionBusy ? 'animate-spin' : ''}`} />
            <span>Recalcular Totais</span>
          </button>
          <button
            type="button"
            onClick={() => void logout()}
            className="h-9 px-3.5 rounded-xl border border-[#DC2626]/35 bg-white text-[#991B1B] hover:bg-red-50 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sair</span>
          </button>
          {isModal && onCloseModal && (
            <button
              type="button"
              onClick={onCloseModal}
              className="h-9 w-9 rounded-xl border border-[#E2DACB] bg-white text-[#1C2127] inline-flex items-center justify-center cursor-pointer shrink-0"
              aria-label="Fechar"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Feedback alert */}
      {actionMsg && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            actionMsg.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{actionMsg.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionMsg(null)}
            className="underline shrink-0 cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Live Metrics Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
        <div className="bg-white border border-[#E2DACB] rounded-2xl p-4 sm:p-5 space-y-1">
          <span className="text-xs font-medium text-[#6E6A61]">Total de Usuários</span>
          <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#1C2127]">
            {liveMetrics.totalUsers}
          </p>
          <span className="text-xs text-[#8E8A82] block">
            {liveMetrics.totalUsers - liveMetrics.suspendedUsers} ativos · {liveMetrics.suspendedUsers}{' '}
            suspensos
          </span>
        </div>
        <div className="bg-white border border-[#E2DACB] rounded-2xl p-4 sm:p-5 space-y-1">
          <span className="text-xs font-medium text-[#6E6A61]">Depósitos e Saques Pendentes</span>
          <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-amber-700">
            {pendingDepositsCount + pendingWithdrawsCount}
          </p>
          <span className="text-xs text-[#8E8A82] block">
            {pendingDepositsCount} depósitos · {pendingWithdrawsCount} saques
          </span>
        </div>
      </div>

      {/* Quick Balance Action Bar — always visible on every tab */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          disabled={actionBusy || usersList.length === 0}
          onClick={() => openBalanceModal(null, 'CREDIT')}
          className="h-11 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>Adicionar Saldo</span>
        </button>
        <button
          type="button"
          disabled={actionBusy || usersList.length === 0}
          onClick={() => openBalanceModal(null, 'DEBIT')}
          className="h-11 px-4 rounded-xl bg-[#991B1B] hover:bg-[#7F1D1D] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-sm"
        >
          <Minus className="w-4 h-4" />
          <span>Remover Saldo</span>
        </button>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto border-b border-[#E2DACB] pb-3">
        {(
          [
            {
              id: 'depositos',
              label:
                pendingDepositsCount > 0
                  ? `Depósitos (${pendingDepositsCount})`
                  : `Depósitos (${allDeposits.length})`,
              icon: ArrowDownLeft,
            },
            {
              id: 'saques',
              label:
                pendingWithdrawsCount > 0
                  ? `Saques (${pendingWithdrawsCount})`
                  : `Saques (${allWithdraws.length})`,
              icon: ArrowUpRight,
            },
            {
              id: 'saldo',
              label: 'Gerir Saldo',
              icon: Wallet,
            },
            {
              id: 'utilizadores',
              label: `Usuários (${usersList.length})`,
              icon: Users,
            },
            { id: 'movimentos', label: 'Movimentações', icon: Activity },
            { id: 'config', label: 'Configurações', icon: Settings },
          ] as Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#161B24] text-white'
                  : 'bg-white border border-[#E2DACB] text-[#5A564E] hover:text-[#1C2127]'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#D2C29B]' : 'text-[#8C7A52]'}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* DEDICATED TAB: ADICIONAR / REMOVER SALDO */}
      {activeTab === 'saldo' && (() => {
        const activeUser =
          usersById.get(saldoTabUserId) ?? usersList[0] ?? null;
        const parsedAmt = Number(saldoTabAmount);
        const validAmt = Number.isFinite(parsedAmt) && parsedAmt >= 0;
        const currentBal = activeUser?.walletAvailableKz ?? 0;
        const previewBal = !validAmt
          ? currentBal
          : saldoTabMode === 'CREDIT'
            ? Math.round((currentBal + parsedAmt) * 100) / 100
            : saldoTabMode === 'DEBIT'
              ? Math.max(0, Math.round((currentBal - parsedAmt) * 100) / 100)
              : Math.round(parsedAmt * 100) / 100;

        return (
          <section className="bg-white border border-[#E2DACB] rounded-2xl p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="font-display font-bold text-lg text-[#1C2127]">
                Adicionar ou Remover Saldo
              </h2>
              <p className="text-xs text-[#6E6A61] mt-0.5">
                Selecione o utilizador, escolha se pretende adicionar, remover ou definir o saldo e
                registe o motivo obrigatório.
              </p>
            </div>

            {usersList.length === 0 ? (
              <p className="text-xs text-[#6E6A61]">Nenhum utilizador registado ainda.</p>
            ) : (
              <form onSubmit={handleSubmitSaldoTab} className="space-y-4 max-w-xl">
                <div className="space-y-1.5">
                  <label
                    htmlFor="saldo-tab-user"
                    className="block text-xs font-semibold text-[#1C2127]"
                  >
                    Utilizador *
                  </label>
                  <select
                    id="saldo-tab-user"
                    value={activeUser?.id ?? ''}
                    onChange={(e) => {
                      setSaldoTabUserId(e.target.value);
                      setSaldoTabError(null);
                    }}
                    className="w-full h-11 px-3 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl text-sm text-[#1C2127]"
                  >
                    {usersList.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.fullName} — {u.email} ({formatKz(u.walletAvailableKz)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-2 p-1 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl">
                  {(
                    [
                      { id: 'CREDIT', label: '+ Adicionar' },
                      { id: 'DEBIT', label: '- Remover' },
                      { id: 'SET', label: 'Saldo Exato' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setSaldoTabMode(opt.id);
                        setSaldoTabError(null);
                        if (opt.id === 'SET' && activeUser && !saldoTabAmount) {
                          setSaldoTabAmount(String(activeUser.walletAvailableKz));
                        }
                      }}
                      className={`h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        saldoTabMode === opt.id
                          ? opt.id === 'DEBIT'
                            ? 'bg-[#991B1B] text-white'
                            : opt.id === 'CREDIT'
                              ? 'bg-emerald-700 text-white'
                              : 'bg-[#161B24] text-white'
                          : 'text-[#5A564E] hover:text-[#1C2127]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-[#FAF7F0] border border-[#E2DACB] text-xs">
                  <div>
                    <span className="text-[#6E6A61] block">Saldo atual</span>
                    <span className="font-mono tabular-nums text-base font-bold text-[#1C2127]">
                      {formatKz(currentBal)}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[#6E6A61] block">Novo saldo previsto</span>
                    <span
                      className={`font-mono tabular-nums text-base font-bold ${
                        saldoTabMode === 'DEBIT' ? 'text-[#991B1B]' : 'text-emerald-700'
                      }`}
                    >
                      {formatKz(previewBal)}
                    </span>
                  </div>
                </div>

                {saldoTabError && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-[#991B1B]"
                  >
                    {saldoTabError}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="saldo-tab-amount"
                    className="block text-xs font-semibold text-[#1C2127]"
                  >
                    Valor em Kz *
                  </label>
                  <input
                    id="saldo-tab-amount"
                    type="number"
                    min={saldoTabMode === 'SET' ? '0' : '1'}
                    step="0.01"
                    required
                    value={saldoTabAmount}
                    onChange={(e) => {
                      setSaldoTabAmount(e.target.value);
                      if (saldoTabError) setSaldoTabError(null);
                    }}
                    placeholder="Ex: 10000"
                    className="w-full h-11 px-3 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl font-mono text-sm text-[#1C2127]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="saldo-tab-reason"
                    className="block text-xs font-semibold text-[#1C2127]"
                  >
                    Motivo / Observação *
                  </label>
                  <textarea
                    id="saldo-tab-reason"
                    rows={2}
                    required
                    value={saldoTabReason}
                    onChange={(e) => {
                      setSaldoTabReason(e.target.value);
                      if (saldoTabError) setSaldoTabError(null);
                    }}
                    placeholder="Ex: Bónus, correção de depósito, estorno..."
                    className="w-full p-3 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl text-xs text-[#1C2127]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={actionBusy || saldoTabReason.trim().length < 3}
                  className={`w-full sm:w-auto h-11 px-6 rounded-xl disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer ${
                    saldoTabMode === 'DEBIT'
                      ? 'bg-[#991B1B] hover:bg-[#7F1D1D]'
                      : 'bg-emerald-700 hover:bg-emerald-800'
                  }`}
                >
                  {saldoTabMode === 'DEBIT' ? (
                    <Minus className="w-4 h-4" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                  <span>
                    {actionBusy
                      ? 'A aplicar...'
                      : saldoTabMode === 'CREDIT'
                        ? 'Confirmar Adição de Saldo'
                        : saldoTabMode === 'DEBIT'
                          ? 'Confirmar Remoção de Saldo'
                          : 'Confirmar Novo Saldo'}
                  </span>
                </button>
              </form>
            )}
          </section>
        );
      })()}

      {/* TAB 1 & TAB 2: APROVAÇÃO E REJEIÇÃO DE DEPÓSITOS OU SAQUES */}
      {(activeTab === 'depositos' || activeTab === 'saques') && (() => {
        const isDepTab = activeTab === 'depositos';
        const items = isDepTab ? filteredDeposits : filteredWithdraws;
        const totalOfType = isDepTab ? allDeposits.length : allWithdraws.length;
        const pendingOfType = isDepTab ? pendingDepositsCount : pendingWithdrawsCount;
        const approvedOfType = (isDepTab ? allDeposits : allWithdraws).filter(
          (r) => r.status === 'APROVADO',
        ).length;
        const rejectedOfType = (isDepTab ? allDeposits : allWithdraws).filter(
          (r) => r.status === 'REJEITADO',
        ).length;

        return (
          <section className="space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-lg text-[#1C2127]">
                  {isDepTab
                    ? 'Aprovação e Rejeição de Depósitos'
                    : 'Aprovação e Rejeição de Saques'}
                </h2>
                <p className="text-xs text-[#6E6A61]">
                  {isDepTab
                    ? 'Ao aprovar um depósito, o valor é creditado imediatamente na carteira do utilizador. Ao rejeitar, o pedido é encerrado sem crédito.'
                    : 'Os pedidos de saque reservam o valor na carteira no momento do pedido. Ao aprovar, o saque é concluído; ao rejeitar, o valor é devolvido ao saldo do utilizador.'}
                </p>
              </div>

              <div className="relative shrink-0">
                <Search className="w-3.5 h-3.5 text-[#8E8A82] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={reqSearch}
                  onChange={(e) => setReqSearch(e.target.value)}
                  placeholder={
                    isDepTab
                      ? 'Pesquisar titular, comprovante...'
                      : 'Pesquisar titular, IBAN, telefone...'
                  }
                  className="h-9 pl-8 pr-3 bg-white border border-[#E2DACB] rounded-xl text-xs text-[#1C2127] w-full sm:w-64"
                />
              </div>
            </div>

            {/* Filter chips */}
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'ALL', label: `Todos (${totalOfType})` },
                  { id: 'PENDENTE', label: `Pendentes (${pendingOfType})` },
                  { id: 'APROVADO', label: `Aprovados (${approvedOfType})` },
                  { id: 'REJEITADO', label: `Rejeitados (${rejectedOfType})` },
                ] as Array<{ id: 'ALL' | WalletRequestStatus; label: string }>
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setReqStatusFilter(f.id)}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    reqStatusFilter === f.id
                      ? 'bg-[#B5A57D] text-white'
                      : 'bg-white border border-[#E2DACB] text-[#5A564E] hover:text-[#1C2127]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="bg-white border border-[#E2DACB] rounded-2xl overflow-hidden">
              {items.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#6E6A61] space-y-1">
                  <p className="font-semibold text-[#1C2127]">
                    {isDepTab
                      ? 'Nenhum pedido de depósito encontrado.'
                      : 'Nenhum pedido de saque encontrado.'}
                  </p>
                  <p>
                    {isDepTab
                      ? 'Quando um utilizador enviar um comprovante de recarga na Carteira, o pedido aparecerá aqui com os botões Aprovar e Rejeitar.'
                      : 'Quando um utilizador solicitar um levantamento na Carteira, o pedido aparecerá aqui com os botões Aprovar e Rejeitar.'}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#EFE8D8]">
                  {items.map((req) => {
                    const userObj = usersById.get(req.userId);
                    const isDeposit = req.type === 'DEPOSITO';
                    const cachedReceipt = receiptCache[req.id];
                    const isReceiptLoading = Boolean(receiptLoadingIds[req.id]);
                    const inlineReceiptError = receiptErrorIds[req.id];
                    return (
                      <div
                        key={req.id}
                        className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#FAF7F0]/60"
                      >
                        <div className="space-y-2 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                            <span
                              className={`font-semibold uppercase tracking-wider ${
                                isDeposit ? 'text-emerald-700' : 'text-[#8C7A52]'
                              }`}
                            >
                              {isDeposit ? 'Depósito' : 'Saque'}
                            </span>
                            <span className="text-[#D4CBB8]">·</span>
                            <span className={getStatusColorClass(req.status)}>{req.status}</span>
                            <span className="text-[#D4CBB8]">·</span>
                            <span className="font-mono tabular-nums text-[#6E6A61]">
                              {formatDisplayDate(req.date)} {req.time}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                            <p className="font-semibold text-sm text-[#1C2127]">{req.userName}</p>
                            <span className="text-xs text-[#6E6A61]">{req.userEmail}</span>
                            <span className="text-xs font-mono text-[#5A564E]">
                              Tel: {req.userPhone || userObj?.phone || '—'}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#5A564E]">
                            <span>
                              Método: <strong className="text-[#1C2127]">{req.method}</strong>
                            </span>
                            <span>
                              Destino/Ref:{' '}
                              <strong className="font-mono text-[#1C2127]">{req.destination}</strong>
                            </span>
                            {!isDeposit && (
                              <span className="font-mono tabular-nums">
                                Taxa: {formatKz(req.feeKz)} · Líquido a pagar:{' '}
                                <strong className="text-[#1C2127]">
                                  {formatKz(req.netAmountKz)}
                                </strong>
                              </span>
                            )}
                          </div>

                          {isDeposit && (
                            <div className="pt-1">
                              {isReceiptLoading ? (
                                <div className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-[#E2DACB] bg-[#FAF7F0] text-xs text-[#6E6A61]">
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#8C7A52]" />
                                  <span>A carregar comprovante da recarga...</span>
                                </div>
                              ) : cachedReceipt && cachedReceipt.dataUrl ? (
                                <div className="rounded-xl border border-[#C9BC9C] bg-[#FAF7F0] p-2.5 flex flex-wrap sm:flex-nowrap items-center gap-3 max-w-xl">
                                  {cachedReceipt.mimeType.startsWith('image/') ? (
                                    <button
                                      type="button"
                                      onClick={() => void handleOpenReceiptModal(req)}
                                      className="relative group w-20 h-20 rounded-lg overflow-hidden border border-[#C9BC9C] bg-white shrink-0 cursor-pointer"
                                      title="Clique para ampliar o comprovante"
                                    >
                                      <img
                                        src={cachedReceipt.dataUrl}
                                        alt={`Comprovante de ${req.userName}`}
                                        className="w-full h-full object-cover"
                                      />
                                      <span className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-center justify-center">
                                        <Eye className="w-4 h-4 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                                      </span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => void handleOpenReceiptModal(req)}
                                      className="w-16 h-20 rounded-lg border border-[#C9BC9C] bg-white flex flex-col items-center justify-center gap-1 text-[#991B1B] shrink-0 cursor-pointer hover:bg-[#FAF7F0]"
                                      title="Abrir comprovante PDF"
                                    >
                                      <FileText className="w-5 h-5" />
                                      <span className="text-[10px] font-mono font-bold">PDF</span>
                                    </button>
                                  )}

                                  <div className="min-w-0 flex-1 space-y-1.5">
                                    <div className="min-w-0">
                                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8C7A52]">
                                        Comprovante da Recarga
                                      </p>
                                      <p className="text-xs font-semibold text-[#1C2127] truncate">
                                        {cachedReceipt.fileName || req.receiptFileName || 'comprovante'}
                                      </p>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => void handleOpenReceiptModal(req)}
                                        className="h-7 px-2.5 rounded-lg bg-[#161B24] hover:bg-[#232A38] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                                      >
                                        <Eye className="w-3.5 h-3.5 text-[#D2C29B]" />
                                        <span>Ampliar Comprovante</span>
                                      </button>
                                      <a
                                        href={cachedReceipt.dataUrl}
                                        download={cachedReceipt.fileName || 'comprovante'}
                                        className="h-7 px-2.5 rounded-lg border border-[#C9BC9C] bg-white hover:bg-[#EFE8D8] text-xs font-semibold text-[#1C2127] inline-flex items-center gap-1.5 whitespace-nowrap"
                                      >
                                        <Download className="w-3.5 h-3.5 text-[#8C7A52]" />
                                        <span>Descarregar</span>
                                      </a>
                                    </div>
                                  </div>
                                </div>
                              ) : inlineReceiptError ? (
                                <div className="inline-flex flex-wrap items-center gap-2 px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-xs text-[#991B1B]">
                                  <span>{inlineReceiptError}</span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void fetchAndCacheReceipt(req.id, true).catch(() => undefined)
                                    }
                                    className="font-semibold underline cursor-pointer"
                                  >
                                    Tentar novamente
                                  </button>
                                </div>
                              ) : req.receiptFileName ? (
                                <div className="inline-flex flex-wrap items-center gap-2 px-3 py-2 rounded-xl border border-[#E2DACB] bg-[#FAF7F0] text-xs text-[#5A564E]">
                                  <FileText className="w-3.5 h-3.5 text-[#8C7A52] shrink-0" />
                                  <span>
                                    Comprovante: <strong className="text-[#1C2127]">{req.receiptFileName}</strong>{' '}
                                    (apenas nome registado)
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => void handleOpenReceiptModal(req)}
                                    className="text-[#8C7A52] font-semibold hover:underline cursor-pointer"
                                  >
                                    Verificar
                                  </button>
                                </div>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 text-xs text-[#8E8A82]">
                                  <FileText className="w-3.5 h-3.5" />
                                  <span>Sem imagem de comprovante anexada neste pedido.</span>
                                </span>
                              )}
                            </div>
                          )}

                          {req.adminNote && req.status !== 'PENDENTE' && (
                            <p
                              className={`text-xs ${
                                req.status === 'REJEITADO'
                                  ? 'text-[#991B1B] font-medium'
                                  : 'text-[#6E6A61]'
                              }`}
                            >
                              {req.status === 'REJEITADO' ? 'Motivo da rejeição:' : 'Nota Admin:'}{' '}
                              {req.adminNote}{' '}
                              {req.reviewedByEmail ? `(${req.reviewedByEmail})` : ''}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
                          <div className="text-left sm:text-right">
                            <p className="font-mono tabular-nums text-lg font-bold text-[#1C2127]">
                              {formatKz(req.amountKz)}
                            </p>
                            <button
                              type="button"
                              onClick={() => inspectUserMovements(req.userId)}
                              className="text-xs text-[#8C7A52] hover:underline cursor-pointer"
                            >
                              Ver movimentos
                            </button>
                          </div>

                          {req.status === 'PENDENTE' ? (
                            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                              <input
                                type="text"
                                value={requestNotes[req.id] || ''}
                                onChange={(e) =>
                                  setRequestNotes((prev) => ({
                                    ...prev,
                                    [req.id]: e.target.value,
                                  }))
                                }
                                placeholder="Nota ou motivo da rejeição"
                                className="h-9 px-3 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl text-xs text-[#1C2127] w-full sm:w-48"
                              />
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={actionBusy}
                                  onClick={() => void handleProcessWalletRequest(req, 'APPROVE')}
                                  className="h-9 px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>{isDeposit ? 'Aprovar Depósito' : 'Aprovar Saque'}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={actionBusy}
                                  onClick={() => handleOpenRejectModal(req)}
                                  className="h-9 px-3.5 rounded-xl border border-[#DC2626]/40 bg-white hover:bg-red-50 disabled:opacity-50 text-[#991B1B] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  <span>{isDeposit ? 'Rejeitar Depósito' : 'Rejeitar Saque'}</span>
                                </button>
                              </div>
                            </div>
                          ) : (
                            <span className={`text-xs ${getStatusColorClass(req.status)}`}>
                              {req.status === 'APROVADO' ? 'Já Aprovado' : 'Já Rejeitado'}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        );
      })()}

      {/* TAB 2: MOVIMENTAÇÕES (CONTROLO TOTAL DE MOVIMENTOS POR UTILIZADOR OU GLOBAL) */}
      {activeTab === 'movimentos' && (
        <div className="space-y-5">
          {/* Controls & Filters */}
          <div className="bg-white border border-[#E2DACB] rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-lg text-[#1C2127]">
                  Controlo de Movimentações
                </h2>
                <p className="text-xs text-[#6E6A61]">
                  Inspecione, edite estados, anule registos ou emita créditos/débitos manuais para
                  qualquer utilizador.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {selectedUserId !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => void loadUserMovements(selectedUserId)}
                    disabled={loadingUserMovements}
                    className="h-9 px-3 rounded-xl border border-[#E2DACB] bg-[#FAF7F0] text-xs font-medium text-[#1C2127] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${loadingUserMovements ? 'animate-spin' : ''}`}
                    />
                    <span>Atualizar</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowManualForm((prev) => !prev)}
                  className="h-9 px-3.5 rounded-xl bg-[#161B24] hover:bg-[#232A38] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5 text-[#D2C29B]" />
                  <span>{showManualForm ? 'Fechar Ajuste' : 'Novo Movimento Manual'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <select
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                className="h-10 px-3 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl text-xs text-[#1C2127]"
              >
                <option value="ALL">Visão Global (Últimas 150 operações)</option>
                {usersList.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName} · {u.email}
                  </option>
                ))}
              </select>

              <select
                value={movTypeFilter}
                onChange={(e) => setMovTypeFilter(e.target.value as 'ALL' | ActivityType)}
                className="h-10 px-3 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl text-xs text-[#1C2127]"
              >
                {ACTIVITY_TYPE_LABELS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <select
                value={movStatusFilter}
                onChange={(e) => setMovStatusFilter(e.target.value as 'ALL' | OperationStatus)}
                className="h-10 px-3 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl text-xs text-[#1C2127]"
              >
                <option value="ALL">Todos os Estados</option>
                {ALL_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#8E8A82] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={movSearch}
                  onChange={(e) => setMovSearch(e.target.value)}
                  placeholder="Filtrar por email, plano, ID..."
                  className="w-full h-10 pl-8 pr-3 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl text-xs text-[#1C2127]"
                />
              </div>
            </div>

            {/* Manual Movement Creation Drawer */}
            {showManualForm && (
              <form
                onSubmit={handleSubmitManualMovement}
                className="p-4 rounded-xl bg-[#FAF7F0] border border-[#D4CBB8] space-y-3"
              >
                <p className="text-xs font-semibold text-[#1C2127]">
                  Emitir Movimento Manual Auditado na Carteira
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <select
                    value={manualTargetUserId}
                    onChange={(e) => setManualTargetUserId(e.target.value)}
                    required
                    className="h-10 px-3 bg-white border border-[#E2DACB] rounded-xl text-xs text-[#1C2127]"
                  >
                    <option value="">Selecionar utilizador...</option>
                    {usersList.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.fullName} ({formatKz(u.walletAvailableKz)})
                      </option>
                    ))}
                  </select>

                  <select
                    value={manualMode}
                    onChange={(e) => setManualMode(e.target.value as 'CREDIT' | 'DEBIT' | 'SET')}
                    className="h-10 px-3 bg-white border border-[#E2DACB] rounded-xl text-xs text-[#1C2127]"
                  >
                    <option value="CREDIT">Adicionar Saldo (+)</option>
                    <option value="DEBIT">Remover Saldo (-)</option>
                    <option value="SET">Definir Saldo Exato</option>
                  </select>

                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={manualAmount}
                    onChange={(e) => setManualAmount(e.target.value)}
                    placeholder="Valor em Kz"
                    className="h-10 px-3 bg-white border border-[#E2DACB] rounded-xl font-mono text-xs text-[#1C2127]"
                  />

                  <input
                    type="text"
                    value={manualReason}
                    onChange={(e) => setManualReason(e.target.value)}
                    placeholder="Motivo / observação (ex: Bónus, Estorno)"
                    className="h-10 px-3 bg-white border border-[#E2DACB] rounded-xl text-xs text-[#1C2127]"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowManualForm(false)}
                    className="h-9 px-3 rounded-xl border border-[#E2DACB] bg-white text-xs text-[#5A564E] cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={actionBusy}
                    className="h-9 px-4 rounded-xl bg-[#B5A57D] hover:bg-[#A39268] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Aplicar Movimento
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Selected User Overview & Plans Control */}
          {selectedUserObj && (
            <div className="bg-white border border-[#E2DACB] rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#EFE8D8] pb-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display font-bold text-base text-[#1C2127]">
                      {selectedUserObj.fullName}
                    </h3>
                    <span className={`text-xs ${getStatusColorClass(selectedUserObj.accountStatus)}`}>
                      · Conta {selectedUserObj.accountStatus}
                    </span>
                  </div>
                  <p className="text-xs text-[#6E6A61]">
                    {selectedUserObj.email} · Tel: {selectedUserObj.phone || '—'} · Código:{' '}
                    <span className="font-mono">{selectedUserObj.referralCode || '—'}</span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="text-right mr-1">
                    <span className="text-xs text-[#6E6A61] block">Saldo Disponível</span>
                    <span className="font-mono tabular-nums font-bold text-base text-[#8C7A52]">
                      {formatKz(selectedUserObj.walletAvailableKz)}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => openBalanceModal(selectedUserObj, 'CREDIT')}
                    className="h-9 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Adicionar Saldo</span>
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => openBalanceModal(selectedUserObj, 'DEBIT')}
                    className="h-9 px-3 rounded-xl border border-[#DC2626]/40 bg-white hover:bg-red-50 text-[#991B1B] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Minus className="w-3.5 h-3.5" />
                    <span>Remover Saldo</span>
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleToggleAccountStatus(selectedUserObj)}
                    className={`h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      selectedUserObj.accountStatus === 'SUSPENSO'
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                        : 'border-[#DC2626]/40 bg-white text-[#991B1B] hover:bg-red-50'
                    }`}
                  >
                    <Ban className="w-3.5 h-3.5" />
                    <span>
                      {selectedUserObj.accountStatus === 'SUSPENSO'
                        ? 'Reativar Conta'
                        : 'Suspender Conta'}
                    </span>
                  </button>
                </div>
              </div>

              {/* User VIP Plans */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#5A564E] uppercase tracking-wider">
                  Planos VIP do Utilizador ({userPlans.length})
                </p>
                {userPlans.length === 0 ? (
                  <p className="text-xs text-[#6E6A61]">
                    Este utilizador ainda não ativou planos VIP.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {userPlans.map((plan) => (
                      <div
                        key={plan.instanceId}
                        className="p-3 rounded-xl bg-[#FAF7F0] border border-[#E2DACB] flex items-center justify-between gap-3"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <p className="text-xs font-semibold text-[#1C2127] truncate">
                            {plan.className} · {plan.vipName}
                          </p>
                          <p className="text-xs font-mono tabular-nums text-[#5A564E]">
                            Cap: {formatKz(plan.investmentKz)} · Dia: {formatKz(plan.dailyGainKz)} ·{' '}
                            {plan.countedDates.length}/{plan.durationDays}d
                          </p>
                          <p className={`text-xs ${getStatusColorClass(plan.status)}`}>
                            {plan.status}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleToggleUserPlanStatus(plan)}
                          className="h-8 px-3 rounded-lg border border-[#E2DACB] bg-white hover:bg-[#FAF7F0] text-xs font-semibold text-[#1C2127] cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {plan.status === 'ATIVO' ? 'Marcar Concluído' : 'Reativar Plano'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Movements Ledger Table */}
          <div className="bg-white border border-[#E2DACB] rounded-2xl overflow-hidden">
            {loadingUserMovements ? (
              <div className="p-8 text-center text-xs text-[#6E6A61]">
                A carregar histórico completo de movimentações...
              </div>
            ) : displayedMovements.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#6E6A61]">
                Nenhuma movimentação encontrada para os filtros aplicados.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[#E2DACB] text-xs text-[#6E6A61] bg-[#FAF7F0]">
                    <tr>
                      <th className="py-3 px-4 font-medium">Data · Hora</th>
                      <th className="py-3 px-4 font-medium">Utilizador</th>
                      <th className="py-3 px-4 font-medium">Operação</th>
                      <th className="py-3 px-4 font-medium">Detalhes</th>
                      <th className="py-3 px-4 font-medium text-right">Valor</th>
                      <th className="py-3 px-4 font-medium">Estado</th>
                      <th className="py-3 px-4 font-medium text-right">Controlo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE8D8]">
                    {displayedMovements.map((mov) => {
                      const isEditing = editingMovId === mov.id;
                      const isConfirmDel = confirmDeleteMovId === mov.id;
                      const ownerEmail =
                        mov.userEmail ||
                        (mov.userId ? usersById.get(mov.userId)?.email : '') ||
                        selectedUserObj?.email ||
                        '—';
                      return (
                        <tr key={mov.id} className="hover:bg-[#FAF7F0]/60 align-top">
                          <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#6E6A61] whitespace-nowrap">
                            {formatDisplayDate(mov.date)} · {mov.time}
                          </td>
                          <td className="py-3 px-4 text-xs">
                            {mov.userId && selectedUserId === 'ALL' ? (
                              <button
                                type="button"
                                onClick={() => inspectUserMovements(mov.userId!)}
                                className="text-[#8C7A52] hover:underline font-medium text-left cursor-pointer"
                              >
                                {ownerEmail}
                              </button>
                            ) : (
                              <span className="text-[#5A564E]">{ownerEmail}</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <p className="font-semibold text-[#1C2127]">{mov.typeLabel}</p>
                            <p className="text-[#6E6A61]">{mov.vipLabel}</p>
                          </td>
                          <td className="py-3 px-4 text-xs text-[#5A564E] max-w-xs">
                            {isEditing ? (
                              <input
                                type="text"
                                value={movDetailsDraft}
                                onChange={(e) => setMovDetailsDraft(e.target.value)}
                                className="w-full h-8 px-2 bg-[#FAF7F0] border border-[#B5A379] rounded-lg text-xs text-[#1C2127]"
                              />
                            ) : (
                              <span>{mov.details}</span>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-right text-xs font-semibold text-[#1C2127] whitespace-nowrap">
                            {formatKz(mov.amountKz)}
                          </td>
                          <td className="py-3 px-4 text-xs whitespace-nowrap">
                            {isEditing ? (
                              <div className="space-y-1.5 min-w-[170px]">
                                <select
                                  value={movStatusDraft}
                                  onChange={(e) => {
                                    const val = e.target.value as OperationStatus;
                                    setMovStatusDraft(val);
                                    if (val !== 'REJEITADO' && val !== 'ANULADO') {
                                      setMovRejectionReason('');
                                    }
                                  }}
                                  className="w-full h-8 px-2 bg-[#FAF7F0] border border-[#B5A379] rounded-lg text-xs text-[#1C2127]"
                                >
                                  {ALL_STATUSES.map((s) => (
                                    <option key={s} value={s}>
                                      {s}
                                    </option>
                                  ))}
                                </select>
                                {(movStatusDraft === 'REJEITADO' ||
                                  movStatusDraft === 'ANULADO') && (
                                  <input
                                    type="text"
                                    value={movRejectionReason}
                                    onChange={(e) => setMovRejectionReason(e.target.value)}
                                    placeholder="Motivo obrigatório *"
                                    className="w-full h-8 px-2 bg-red-50 border border-red-300 rounded-lg text-xs text-[#991B1B] placeholder:text-red-400"
                                  />
                                )}
                              </div>
                            ) : (
                              <span className={getStatusColorClass(mov.status)}>{mov.status}</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {isEditing ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={
                                    actionBusy ||
                                    ((movStatusDraft === 'REJEITADO' ||
                                      movStatusDraft === 'ANULADO') &&
                                      movRejectionReason.trim().length < 3)
                                  }
                                  onClick={() => void handleSaveMovementEdit(mov)}
                                  className="h-7 px-2.5 rounded-lg bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                                >
                                  Guardar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMovId(null);
                                    setMovRejectionReason('');
                                  }}
                                  className="h-7 px-2 rounded-lg border border-[#E2DACB] text-xs text-[#6E6A61] cursor-pointer"
                                >
                                  Cancelar
                                </button>
                              </div>
                            ) : isConfirmDel ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={actionBusy}
                                  onClick={() => void handleDeleteMovement(mov)}
                                  className="h-7 px-2.5 rounded-lg bg-[#991B1B] text-white text-xs font-semibold cursor-pointer"
                                >
                                  Confirmar?
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteMovId(null)}
                                  className="h-7 px-2 rounded-lg border border-[#E2DACB] text-xs text-[#6E6A61] cursor-pointer"
                                >
                                  Não
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                {mov.type === 'RECARGA' && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenMovementReceipt(mov)}
                                    className="h-7 px-2 rounded-lg border border-[#C9BC9C] bg-[#FAF7F0] hover:bg-[#EFE8D8] text-xs font-semibold text-[#1C2127] inline-flex items-center gap-1 cursor-pointer"
                                    title="Ver comprovante da recarga"
                                  >
                                    <Eye className="w-3 h-3 text-[#8C7A52]" />
                                    <span>Comprovante</span>
                                  </button>
                                )}
                                {mov.status !== 'REJEITADO' && mov.status !== 'ANULADO' && (
                                  <button
                                    type="button"
                                    disabled={actionBusy}
                                    onClick={() => handleOpenRejectMovementModal(mov)}
                                    className="h-7 px-2 rounded-lg border border-[#DC2626]/40 bg-white hover:bg-red-50 text-xs font-semibold text-[#991B1B] inline-flex items-center gap-1 cursor-pointer"
                                    title="Rejeitar movimento com motivo obrigatório"
                                  >
                                    <XCircle className="w-3 h-3" />
                                    <span>Rejeitar</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMovId(mov.id);
                                    setMovStatusDraft(mov.status);
                                    setMovDetailsDraft(mov.details);
                                    setMovRejectionReason('');
                                    setConfirmDeleteMovId(null);
                                  }}
                                  className="h-7 px-2 rounded-lg border border-[#E2DACB] bg-white hover:bg-[#FAF7F0] text-xs text-[#1C2127] inline-flex items-center gap-1 cursor-pointer"
                                  title="Editar estado ou detalhes"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  <span>Editar</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmDeleteMovId(mov.id);
                                    setEditingMovId(null);
                                  }}
                                  className="h-7 px-2 rounded-lg border border-[#DC2626]/30 bg-white hover:bg-red-50 text-xs text-[#991B1B] inline-flex items-center gap-1 cursor-pointer"
                                  title="Remover registo"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: UTILIZADORES */}
      {activeTab === 'utilizadores' && (
        <section className="space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-lg text-[#1C2127]">
                Todos os Usuários ({filteredUsers.length} de {liveMetrics.totalUsers})
              </h2>
              <p className="text-xs text-[#6E6A61]">
                Edite dados de contacto, suspenda contas se necessário, ajuste saldos e consulte
                todas as movimentações individuais.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={userAccountFilter}
                onChange={(e) => setUserAccountFilter(e.target.value as 'ALL' | AccountStatus)}
                className="h-9 px-3 bg-white border border-[#E2DACB] rounded-xl text-xs text-[#1C2127]"
              >
                <option value="ALL">Conta: Todas</option>
                <option value="ATIVO">Ativas</option>
                <option value="SUSPENSO">Suspensas</option>
              </select>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#8E8A82] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Nome, email, telefone..."
                  className="h-9 pl-8 pr-3 bg-white border border-[#E2DACB] rounded-xl text-xs text-[#1C2127] w-48"
                />
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#E2DACB] rounded-2xl overflow-hidden">
            {filteredUsers.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#6E6A61]">
                Nenhum utilizador corresponde aos filtros selecionados.
              </div>
            ) : (
              <>
                {/* Mobile stacked user cards — Adicionar/Remover Saldo immediately visible */}
                <div className="lg:hidden divide-y divide-[#EFE8D8]">
                  {filteredUsers.map((u) => (
                    <div key={u.id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-semibold text-[#1C2127] text-sm truncate">
                            {u.fullName}
                          </p>
                          <p className="text-xs text-[#6E6A61] truncate">{u.email}</p>
                          <p className="text-[11px] font-mono text-[#8E8A82]">
                            Tel: {u.phone || '—'} ·{' '}
                            <span className={getStatusColorClass(u.accountStatus)}>
                              {u.accountStatus}
                            </span>
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-[11px] text-[#6E6A61] block">Saldo</span>
                          <span className="font-mono tabular-nums text-sm font-bold text-[#8C7A52]">
                            {formatKz(u.walletAvailableKz)}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => openBalanceModal(u, 'CREDIT')}
                          className="h-9 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Adicionar Saldo</span>
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => openBalanceModal(u, 'DEBIT')}
                          className="h-9 px-3 rounded-xl border border-[#DC2626]/40 bg-white hover:bg-red-50 text-[#991B1B] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                          <span>Remover Saldo</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => inspectUserMovements(u.id)}
                          className="flex-1 h-8 px-3 rounded-xl border border-[#E2DACB] bg-[#FAF7F0] text-xs font-semibold text-[#1C2127] cursor-pointer"
                        >
                          Movimentos
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleToggleAccountStatus(u)}
                          className="h-8 px-3 rounded-xl border border-[#E2DACB] bg-white text-xs text-[#6E6A61] cursor-pointer"
                        >
                          {u.accountStatus === 'SUSPENSO' ? 'Reativar' : 'Suspender'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop table */}
                <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[#E2DACB] text-xs text-[#6E6A61] bg-[#FAF7F0]">
                    <tr>
                      <th className="py-3 px-4 font-medium">Titular · Email</th>
                      <th className="py-3 px-4 font-medium">Telefone</th>
                      <th className="py-3 px-4 font-medium">Conta</th>
                      <th className="py-3 px-4 font-medium text-right">Planos · Inv.</th>
                      <th className="py-3 px-4 font-medium text-right">Saldo Carteira</th>
                      <th className="py-3 px-4 font-medium text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE8D8]">
                    {filteredUsers.map((u) => (
                      <tr key={u.id} className="hover:bg-[#FAF7F0]/60 align-top">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-[#1C2127] text-xs sm:text-sm">
                            {u.fullName}
                          </p>
                          <p className="text-xs text-[#6E6A61]">{u.email}</p>
                          <p className="text-[11px] font-mono text-[#8E8A82]">
                            Convite: {u.referralCode || '—'} · {u.referredCount} conv.
                          </p>
                        </td>

                        <td className="py-3 px-4 text-xs whitespace-nowrap">
                          {editingPhoneUserId === u.id ? (
                            <div className="space-y-1.5">
                              <input
                                type="text"
                                value={phoneDraft}
                                onChange={(e) => setPhoneDraft(e.target.value)}
                                className="w-36 h-8 px-2 bg-[#FAF7F0] border border-[#B5A379] rounded-lg font-mono text-xs text-[#1C2127]"
                              />
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={actionBusy}
                                  onClick={() => void handleSaveUserPhone(u, phoneDraft)}
                                  className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                                >
                                  Guardar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingPhoneUserId(null)}
                                  className="text-xs text-[#6E6A61] cursor-pointer"
                                >
                                  Cancelar
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-1">
                              <p className="font-mono text-[#1C2127]">
                                {u.phone || 'Não definido'}
                              </p>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPhoneUserId(u.id);
                                  setPhoneDraft(u.phone);
                                }}
                                className="text-[#8C7A52] hover:underline cursor-pointer"
                              >
                                Editar
                              </button>
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-4 text-xs whitespace-nowrap">
                          <div className="space-y-1">
                            <span className={getStatusColorClass(u.accountStatus)}>
                              {u.accountStatus}
                            </span>
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => void handleToggleAccountStatus(u)}
                              className="block text-[11px] text-[#6E6A61] hover:text-[#1C2127] underline cursor-pointer"
                            >
                              {u.accountStatus === 'SUSPENSO' ? 'Reativar' : 'Suspender'}
                            </button>
                          </div>
                        </td>

                        <td className="py-3 px-4 font-mono tabular-nums text-right text-xs text-[#5A564E] whitespace-nowrap">
                          <p>
                            {u.activePlansCount} ativos · {u.completedPlansCount} concl.
                          </p>
                          <p className="text-[#1C2127] font-semibold">
                            {formatKz(u.activeVirtualInvestmentKz)}
                          </p>
                        </td>

                        <td className="py-3 px-4 font-mono tabular-nums text-right font-semibold text-[#8C7A52] whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openBalanceModal(u, 'CREDIT')}
                            className="hover:underline cursor-pointer"
                            title="Clique para adicionar ou remover saldo"
                          >
                            {formatKz(u.walletAvailableKz)}
                          </button>
                        </td>

                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => openBalanceModal(u, 'CREDIT')}
                              className="h-8 px-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              title="Adicionar saldo"
                            >
                              <Plus className="w-3 h-3" />
                              <span>Saldo</span>
                            </button>
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => openBalanceModal(u, 'DEBIT')}
                              className="h-8 px-2.5 rounded-xl border border-[#DC2626]/40 bg-white hover:bg-red-50 text-[#991B1B] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              title="Remover saldo"
                            >
                              <Minus className="w-3 h-3" />
                              <span>Saldo</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => inspectUserMovements(u.id)}
                              className="h-8 px-3 rounded-xl border border-[#E2DACB] bg-[#FAF7F0] hover:bg-[#EFE8D8] text-xs font-semibold text-[#1C2127] cursor-pointer whitespace-nowrap"
                            >
                              Movimentos
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              </>
            )}
          </div>
        </section>
      )}

      {/* TAB 4: CONFIGURAÇÕES */}
      {activeTab === 'config' && (
        <div className="space-y-5">
          {platformConfig && (
            <form
              onSubmit={handleSaveConfig}
              className="bg-white border border-[#E2DACB] rounded-2xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-display font-bold text-base text-[#1C2127]">
                    Configurações Operacionais no Firestore
                  </h2>
                  <p className="text-xs text-[#6E6A61]">
                    Limites de recarga/saque, taxa de levantamento e duração dos ciclos VIP.
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={actionBusy}
                  className="h-9 px-4 rounded-xl bg-[#161B24] hover:bg-[#232A38] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Save className="w-3.5 h-3.5 text-[#D2C29B]" />
                  <span>Guardar Regras</span>
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="space-y-1">
                  <label className="text-[#6E6A61] block">Recarga Mín. (Kz)</label>
                  <input
                    type="number"
                    value={minRechargeInput}
                    onChange={(e) => setMinRechargeInput(e.target.value)}
                    className="w-full h-10 px-3 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl font-mono text-[#1C2127]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[#6E6A61] block">Levantamento Mín. (Kz)</label>
                  <input
                    type="number"
                    value={minWithdrawInput}
                    onChange={(e) => setMinWithdrawInput(e.target.value)}
                    className="w-full h-10 px-3 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl font-mono text-[#1C2127]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[#6E6A61] block">Taxa Levantamento (%)</label>
                  <input
                    type="number"
                    value={feePercentInput}
                    onChange={(e) => setFeePercentInput(e.target.value)}
                    className="w-full h-10 px-3 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl font-mono text-[#1C2127]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[#6E6A61] block">Duração Ciclo (Dias)</label>
                  <input
                    type="number"
                    value={durationDaysInput}
                    onChange={(e) => setDurationDaysInput(e.target.value)}
                    className="w-full h-10 px-3 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl font-mono text-[#1C2127]"
                  />
                </div>
              </div>
            </form>
          )}

          <div className="bg-white border border-[#E2DACB] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-[#8C7A52] shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <h3 className="text-sm font-semibold text-[#1C2127]">
                  Manutenção de Catálogo e Estatísticas
                </h3>
                <p className="text-xs text-[#6E6A61]">
                  {vipClasses.length} classes VIP · {vipPlans.length} planos carregados ·{' '}
                  {liveMetrics.totalTasksClicksLogged} cliques registados ·{' '}
                  {liveMetrics.totalCreditsLogged} créditos diários.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handlePublishCatalog()}
                disabled={actionBusy}
                className="h-9 px-3.5 rounded-xl bg-[#B5A57D] hover:bg-[#A39268] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                Sincronizar Catálogo Base
              </button>
              <button
                type="button"
                onClick={() => void handleRecalculateStats()}
                disabled={actionBusy}
                className="h-9 px-3.5 rounded-xl border border-[#E2DACB] bg-[#FAF7F0] text-xs font-semibold text-[#1C2127] cursor-pointer whitespace-nowrap"
              >
                Recalcular Totais
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      {isModal ? (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs overflow-y-auto p-4 sm:p-6 flex items-start sm:items-center justify-center"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-6xl">{content}</div>
        </div>
      ) : (
        content
      )}

      {/* MODAL 1: VISUALIZAR COMPROVANTE DE DEPÓSITO */}
      {receiptModalReq && (
        <div
          className="fixed inset-0 z-[60] bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-[#E2DACB] rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-[#EFE8D8] flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8C7A52]">
                  Comprovante de Depósito
                </p>
                <h3 className="font-display text-lg font-bold text-[#1C2127] truncate">
                  {receiptModalReq.userName} · {formatKz(receiptModalReq.amountKz)}
                </h3>
                <p className="text-xs text-[#6E6A61] truncate">
                  {receiptModalReq.method} · {formatDisplayDate(receiptModalReq.date)}{' '}
                  {receiptModalReq.time}
                  {receiptModalReq.receiptFileName
                    ? ` · ${receiptModalReq.receiptFileName}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setReceiptModalReq(null);
                  setReceiptModalDoc(null);
                  setReceiptError(null);
                }}
                className="p-1.5 rounded-lg text-[#6E6A61] hover:text-[#1C2127] cursor-pointer"
                aria-label="Fechar comprovante"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1 bg-[#FAF7F0] flex items-center justify-center min-h-[260px]">
              {receiptLoading ? (
                <div className="flex flex-col items-center gap-2 text-xs text-[#6E6A61]">
                  <Loader2 className="w-6 h-6 animate-spin text-[#8C7A52]" />
                  <span>A carregar comprovante da base de dados...</span>
                </div>
              ) : receiptError ? (
                <div className="bg-white border border-[#E2DACB] rounded-xl p-5 max-w-md text-center space-y-2">
                  <FileText className="w-7 h-7 text-[#8C7A52] mx-auto" />
                  <p className="text-xs text-[#5A564E]">{receiptError}</p>
                </div>
              ) : receiptModalDoc && receiptModalDoc.mimeType.startsWith('image/') ? (
                <img
                  src={receiptModalDoc.dataUrl}
                  alt={`Comprovante de ${receiptModalReq.userName}`}
                  className="max-w-full max-h-[60vh] object-contain rounded-xl border border-[#E2DACB] bg-white shadow-sm"
                />
              ) : receiptModalDoc && receiptModalDoc.mimeType === 'application/pdf' ? (
                <iframe
                  title={`Comprovante PDF de ${receiptModalReq.userName}`}
                  src={receiptModalDoc.dataUrl}
                  className="w-full h-[55vh] rounded-xl border border-[#E2DACB] bg-white"
                />
              ) : null}
            </div>

            <div className="px-5 py-3.5 border-t border-[#EFE8D8] bg-white flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {receiptModalDoc && receiptModalDoc.dataUrl && (
                  <a
                    href={receiptModalDoc.dataUrl}
                    download={receiptModalDoc.fileName || 'comprovante'}
                    className="h-9 px-3.5 rounded-xl border border-[#E2DACB] bg-[#FAF7F0] hover:bg-[#EFE8D8] text-xs font-semibold text-[#1C2127] inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5 text-[#8C7A52]" />
                    <span>Descarregar</span>
                  </a>
                )}
              </div>

              <div className="flex items-center gap-2">
                {receiptModalReq.status === 'PENDENTE' && (
                  <>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleProcessWalletRequest(receiptModalReq, 'APPROVE')}
                      className="h-9 px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Aprovar Depósito</span>
                    </button>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => {
                        const target = receiptModalReq;
                        setReceiptModalReq(null);
                        handleOpenRejectModal(target);
                      }}
                      className="h-9 px-3.5 rounded-xl border border-[#DC2626]/40 bg-white hover:bg-red-50 disabled:opacity-50 text-[#991B1B] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Rejeitar Depósito</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setReceiptModalReq(null);
                    setReceiptModalDoc(null);
                    setReceiptError(null);
                  }}
                  className="h-9 px-3.5 rounded-xl border border-[#E2DACB] text-xs font-semibold text-[#5A564E] cursor-pointer"
                >
                  Fechar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: MOTIVO OBRIGATÓRIO DE REJEIÇÃO */}
      {rejectModalReq && (
        <div
          className="fixed inset-0 z-[70] bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await handleProcessWalletRequest(rejectModalReq, 'REJECT', rejectReason);
            }}
            className="bg-white border border-[#E2DACB] rounded-2xl max-w-md w-full p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#991B1B]">
                  Rejeição Obrigatória com Motivo
                </p>
                <h3 className="font-display text-lg font-bold text-[#1C2127]">
                  {rejectModalReq.type === 'DEPOSITO' ? 'Rejeitar Depósito' : 'Rejeitar Saque'}
                </h3>
                <p className="text-xs text-[#6E6A61] mt-0.5">
                  {rejectModalReq.userName} ·{' '}
                  <span className="font-mono font-semibold text-[#1C2127]">
                    {formatKz(rejectModalReq.amountKz)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setRejectModalReq(null);
                  setRejectError(null);
                }}
                className="p-1 text-[#6E6A61] hover:text-[#1C2127] cursor-pointer"
                aria-label="Cancelar rejeição"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {rejectError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-[#991B1B]"
              >
                {rejectError}
              </div>
            )}

            <div className="space-y-2">
              <span className="block text-xs font-semibold text-[#6E6A61]">
                Motivos frequentes
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(rejectModalReq.type === 'DEPOSITO'
                  ? DEPOSIT_REJECT_REASONS
                  : WITHDRAW_REJECT_REASONS
                ).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setRejectReason(preset);
                      setRejectError(null);
                    }}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                      rejectReason === preset
                        ? 'bg-[#991B1B] text-white border-[#991B1B]'
                        : 'bg-[#FAF7F0] text-[#5A564E] border-[#E2DACB] hover:border-[#991B1B]/40'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="reject-reason-input"
                className="block text-xs font-semibold text-[#1C2127]"
              >
                Motivo da rejeição *
              </label>
              <textarea
                id="reject-reason-input"
                rows={3}
                value={rejectReason}
                onChange={(e) => {
                  setRejectReason(e.target.value);
                  if (rejectError) setRejectError(null);
                }}
                placeholder="Descreva claramente o motivo para o utilizador ver na carteira..."
                className="w-full p-3 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl text-xs text-[#1C2127] focus:outline-none focus:border-[#991B1B]"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setRejectModalReq(null);
                  setRejectError(null);
                }}
                className="h-9 px-4 rounded-xl border border-[#E2DACB] text-xs font-semibold text-[#5A564E] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={actionBusy || rejectReason.trim().length < 3}
                className="h-9 px-4 rounded-xl bg-[#991B1B] hover:bg-[#7F1D1D] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
              >
                {actionBusy ? 'A rejeitar...' : 'Confirmar Rejeição'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 3: ADICIONAR OU REMOVER SALDO */}
      {balanceModalOpen && (() => {
        const balanceModalUser =
          usersById.get(balanceModalUserId) ?? usersList[0] ?? null;
        const currentBal = balanceModalUser?.walletAvailableKz ?? 0;
        const parsedAmt = Number(balanceModalAmount);
        const validAmt = Number.isFinite(parsedAmt) && parsedAmt >= 0;
        const previewBalance = !validAmt
          ? currentBal
          : balanceModalMode === 'CREDIT'
            ? Math.round((currentBal + parsedAmt) * 100) / 100
            : balanceModalMode === 'DEBIT'
              ? Math.max(0, Math.round((currentBal - parsedAmt) * 100) / 100)
              : Math.round(parsedAmt * 100) / 100;

        return (
          <div
            className="fixed inset-0 z-[70] bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
          >
            <form
              onSubmit={handleSubmitBalanceModal}
              className="bg-white border border-[#E2DACB] rounded-2xl max-w-md w-full p-5 sm:p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8C7A52]">
                    Ajuste Auditado de Carteira
                  </p>
                  <h3 className="font-display text-lg font-bold text-[#1C2127]">
                    {balanceModalMode === 'CREDIT'
                      ? 'Adicionar Saldo'
                      : balanceModalMode === 'DEBIT'
                        ? 'Remover Saldo'
                        : 'Definir Saldo Exato'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setBalanceModalOpen(false)}
                  className="p-1 text-[#6E6A61] hover:text-[#1C2127] cursor-pointer"
                  aria-label="Fechar ajuste de saldo"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="balance-modal-user"
                  className="block text-xs font-semibold text-[#1C2127]"
                >
                  Utilizador *
                </label>
                <select
                  id="balance-modal-user"
                  value={balanceModalUser?.id ?? ''}
                  onChange={(e) => {
                    setBalanceModalUserId(e.target.value);
                    setBalanceModalError(null);
                  }}
                  className="w-full h-10 px-3 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl text-xs text-[#1C2127]"
                >
                  {usersList.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName} — {u.email} ({formatKz(u.walletAvailableKz)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl">
                {(
                  [
                    { id: 'CREDIT', label: '+ Adicionar' },
                    { id: 'DEBIT', label: '- Remover' },
                    { id: 'SET', label: 'Exato' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setBalanceModalMode(opt.id);
                      setBalanceModalError(null);
                      if (opt.id === 'SET' && balanceModalUser && !balanceModalAmount) {
                        setBalanceModalAmount(String(balanceModalUser.walletAvailableKz));
                      }
                    }}
                    className={`h-8 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      balanceModalMode === opt.id
                        ? opt.id === 'DEBIT'
                          ? 'bg-[#991B1B] text-white'
                          : opt.id === 'CREDIT'
                            ? 'bg-emerald-700 text-white'
                            : 'bg-[#161B24] text-white'
                        : 'text-[#5A564E] hover:text-[#1C2127]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-[#FAF7F0] border border-[#E2DACB] text-xs">
                <div>
                  <span className="text-[#6E6A61] block">Saldo atual</span>
                  <span className="font-mono tabular-nums font-bold text-[#1C2127]">
                    {formatKz(currentBal)}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[#6E6A61] block">Novo saldo previsto</span>
                  <span
                    className={`font-mono tabular-nums font-bold ${
                      balanceModalMode === 'DEBIT' ? 'text-[#991B1B]' : 'text-emerald-700'
                    }`}
                  >
                    {formatKz(previewBalance)}
                  </span>
                </div>
              </div>

              {balanceModalError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-[#991B1B]"
                >
                  {balanceModalError}
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="balance-modal-amount"
                  className="block text-xs font-semibold text-[#1C2127]"
                >
                  Valor em Kz *
                </label>
                <input
                  id="balance-modal-amount"
                  type="number"
                  min={balanceModalMode === 'SET' ? '0' : '1'}
                  step="0.01"
                  required
                  value={balanceModalAmount}
                  onChange={(e) => {
                    setBalanceModalAmount(e.target.value);
                    if (balanceModalError) setBalanceModalError(null);
                  }}
                  placeholder="Ex: 10000"
                  className="w-full h-10 px-3 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl font-mono text-sm text-[#1C2127] focus:outline-none focus:border-[#B5A379]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="balance-modal-reason"
                  className="block text-xs font-semibold text-[#1C2127]"
                >
                  Motivo / Observação *
                </label>
                <textarea
                  id="balance-modal-reason"
                  rows={2}
                  required
                  value={balanceModalReason}
                  onChange={(e) => {
                    setBalanceModalReason(e.target.value);
                    if (balanceModalError) setBalanceModalError(null);
                  }}
                  placeholder="Ex: Bónus promocional, correção de depósito, estorno..."
                  className="w-full p-3 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl text-xs text-[#1C2127] focus:outline-none focus:border-[#B5A379]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setBalanceModalOpen(false)}
                  className="h-9 px-4 rounded-xl border border-[#E2DACB] text-xs font-semibold text-[#5A564E] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={actionBusy || !balanceModalUser || balanceModalReason.trim().length < 3}
                  className={`h-9 px-4 rounded-xl disabled:opacity-50 text-white text-xs font-semibold cursor-pointer ${
                    balanceModalMode === 'DEBIT'
                      ? 'bg-[#991B1B] hover:bg-[#7F1D1D]'
                      : 'bg-emerald-700 hover:bg-emerald-800'
                  }`}
                >
                  {actionBusy
                    ? 'A aplicar...'
                    : balanceModalMode === 'CREDIT'
                      ? 'Confirmar Adição'
                      : balanceModalMode === 'DEBIT'
                        ? 'Confirmar Remoção'
                        : 'Confirmar Saldo'}
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* MODAL 4: MOTIVO OBRIGATÓRIO DE REJEIÇÃO PARA QUALQUER MOVIMENTO */}
      {rejectModalMov && (
        <div
          className="fixed inset-0 z-[70] bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleConfirmRejectMovement}
            className="bg-white border border-[#E2DACB] rounded-2xl max-w-md w-full p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#991B1B]">
                  Rejeição Obrigatória com Motivo
                </p>
                <h3 className="font-display text-lg font-bold text-[#1C2127]">
                  Rejeitar Movimento
                </h3>
                <p className="text-xs text-[#6E6A61] mt-0.5">
                  {rejectModalMov.typeLabel} ·{' '}
                  <span className="font-mono font-semibold text-[#1C2127]">
                    {formatKz(rejectModalMov.amountKz)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setRejectModalMov(null);
                  setMovModalRejectError(null);
                }}
                className="p-1 text-[#6E6A61] hover:text-[#1C2127] cursor-pointer"
                aria-label="Cancelar rejeição"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {movModalRejectError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-[#991B1B]"
              >
                {movModalRejectError}
              </div>
            )}

            <div className="space-y-2">
              <span className="block text-xs font-semibold text-[#6E6A61]">
                Motivos frequentes
              </span>
              <div className="flex flex-wrap gap-1.5">
                {MOVEMENT_REJECT_REASONS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setMovModalRejectReason(preset);
                      setMovModalRejectError(null);
                    }}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                      movModalRejectReason === preset
                        ? 'bg-[#991B1B] text-white border-[#991B1B]'
                        : 'bg-[#FAF7F0] text-[#5A564E] border-[#E2DACB] hover:border-[#991B1B]/40'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="mov-reject-reason-input"
                className="block text-xs font-semibold text-[#1C2127]"
              >
                Motivo da rejeição *
              </label>
              <textarea
                id="mov-reject-reason-input"
                rows={3}
                value={movModalRejectReason}
                onChange={(e) => {
                  setMovModalRejectReason(e.target.value);
                  if (movModalRejectError) setMovModalRejectError(null);
                }}
                placeholder="Indique claramente o motivo para ficar registado no histórico..."
                className="w-full p-3 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl text-xs text-[#1C2127] focus:outline-none focus:border-[#991B1B]"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setRejectModalMov(null);
                  setMovModalRejectError(null);
                }}
                className="h-9 px-4 rounded-xl border border-[#E2DACB] text-xs font-semibold text-[#5A564E] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={actionBusy || movModalRejectReason.trim().length < 3}
                className="h-9 px-4 rounded-xl bg-[#991B1B] hover:bg-[#7F1D1D] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
              >
                {actionBusy ? 'A rejeitar...' : 'Confirmar Rejeição'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
