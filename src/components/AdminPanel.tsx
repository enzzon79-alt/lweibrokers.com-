import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Database,
  LogOut,
  RefreshCw,
  Save,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { useFirebase } from '../contexts/FirebaseContext.tsx';
import { OperationType, db, handleFirestoreError } from '../firebase.ts';
import {
  adminAdjustUserBalance,
  adminRecalculatePlatformStats,
  adminSavePlatformConfig,
} from '../services/firestoreService.ts';
import type { ActivityRecord, AdminUserSummary } from '../types/invest.ts';
import { formatDisplayDate, formatKz } from '../utils/format.ts';

interface AdminViewProps {
  isModal?: boolean;
  onCloseModal?: () => void;
}

export const AdminPanel: React.FC<AdminViewProps> = ({ isModal = false, onCloseModal }) => {
  const {
    firebaseUser,
    isAdmin,
    platformConfig,
    platformStats,
    vipClasses,
    vipPlans,
    loginWithGoogle,
    logout,
    publishInitialCatalog,
  } = useFirebase();

  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [usersList, setUsersList] = useState<AdminUserSummary[]>([]);
  const [globalActivities, setGlobalActivities] = useState<
    Array<ActivityRecord & { userEmail: string }>
  >([]);

  const [minRechargeInput, setMinRechargeInput] = useState<string>('');
  const [minWithdrawInput, setMinWithdrawInput] = useState<string>('');
  const [feePercentInput, setFeePercentInput] = useState<string>('');
  const [durationDaysInput, setDurationDaysInput] = useState<string>('');

  const [editingBalanceId, setEditingBalanceId] = useState<string | null>(null);
  const [balanceDraft, setBalanceDraft] = useState<string>('');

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
      setGlobalActivities([]);
      return;
    }

    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(100)),
      (snap) => {
        const list: AdminUserSummary[] = snap.docs.map((d) => {
          const u = d.data();
          return {
            id: String(u.id || d.id),
            fullName: String(u.fullName || 'Investidor'),
            email: String(u.email || ''),
            phone: String(u.phone || ''),
            createdAtIso: String(u.createdAtIso || ''),
            walletAvailableKz: Number(u.walletAvailableKz || 0),
            totalSimulatedGainsKz: Number(u.totalSimulatedGainsKz || 0),
            activeVirtualInvestmentKz: Number(u.activeVirtualInvestmentKz || 0),
            activePlansCount: Number(u.activePlansCount || 0),
            completedPlansCount: Number(u.completedPlansCount || 0),
            tasksCompletedToday: Number(u.dailyTasks?.clicksToday || 0),
          };
        });
        setUsersList(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'users'),
    );

    const unsubActivities = onSnapshot(
      query(collection(db, 'global_activities'), orderBy('createdAt', 'desc'), limit(40)),
      (snap) => {
        const acts = snap.docs.map((d) => {
          const a = d.data();
          return {
            ...(a as ActivityRecord),
            id: String(a.id || d.id),
            userEmail: String(a.userEmail || ''),
          };
        });
        setGlobalActivities(acts);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'global_activities'),
    );

    return () => {
      unsubUsers();
      unsubActivities();
    };
  }, [firebaseUser, isAdmin]);

  const liveMetrics = useMemo(() => {
    const totalUsers = usersList.length;
    const totalActivePlans = usersList.reduce((s, u) => s + u.activePlansCount, 0);
    const totalCompletedPlans = usersList.reduce((s, u) => s + u.completedPlansCount, 0);
    const totalVirtualInvestedKz = usersList.reduce((s, u) => s + u.activeVirtualInvestmentKz, 0);
    const totalSimulatedGainsPaidKz = usersList.reduce((s, u) => s + u.totalSimulatedGainsKz, 0);
    const totalWalletBalanceKz = usersList.reduce((s, u) => s + u.walletAvailableKz, 0);

    return {
      totalUsers,
      totalActivePlans,
      totalCompletedPlans,
      totalVirtualInvestedKz,
      totalSimulatedGainsPaidKz,
      totalWalletBalanceKz,
      totalCreditsLogged: platformStats?.totalCreditsLogged ?? 0,
      totalTasksClicksLogged: platformStats?.totalTasksClicksLogged ?? 0,
    };
  }, [usersList, platformStats]);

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

  const handlePublishCatalog = async () => {
    setActionBusy(true);
    setActionMsg(null);
    try {
      await publishInitialCatalog();
      setActionMsg({
        type: 'ok',
        text: 'Catálogo VIP (3 classes, 14 planos), configurações e estatísticas sincronizados no Firestore.',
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
        text: 'Estatísticas globais recalculadas em tempo real a partir dos documentos do Firestore.',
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
      const nextDuration = Math.max(1, Math.min(365, Math.round(Number(durationDaysInput) || 45)));

      await adminSavePlatformConfig({
        ...platformConfig,
        minRechargeKz: nextMinRecharge,
        minWithdrawKz: nextMinWithdraw,
        withdrawFeeRate: nextFeeRate,
        planDurationDays: nextDuration,
      });
      setActionMsg({
        type: 'ok',
        text: 'Regras da plataforma atualizadas no Firestore em tempo real.',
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

  const handleSaveUserBalance = async (userId: string) => {
    const parsed = Number(balanceDraft);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    setActionBusy(true);
    try {
      await adminAdjustUserBalance(userId, parsed);
      setEditingBalanceId(null);
      setActionMsg({ type: 'ok', text: 'Saldo atualizado no Firestore em tempo real.' });
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao ajustar saldo.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const content = !firebaseUser ? (
    <div className="bg-white border border-[#E2DACB] rounded-2xl p-6 sm:p-8 max-w-md w-full mx-auto space-y-5 shadow-xl">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#8C7A52]">
            <ShieldCheck className="w-4 h-4" />
            <span>Acesso Administrativo</span>
          </div>
          <h2 className="font-display text-xl font-bold text-[#1C2127]">
            Estatísticas Gerais
          </h2>
          <p className="text-xs text-[#6E6A61]">
            Autentique-se com a conta administrativa autorizada no Firebase para consultar dados
            globais em tempo real.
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

      <button
        type="button"
        onClick={() => void handleGoogleAdminLogin()}
        disabled={authLoading}
        className="w-full h-11 rounded-xl bg-[#161B24] hover:bg-[#232A38] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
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
          A conta <strong>{firebaseUser.email}</strong> não possui privilégios de administração na
          coleção <code className="font-mono">admins</code> do Firestore.
        </p>
      </div>
      <div className="flex items-center gap-2 justify-center">
        {isModal && onCloseModal && (
          <button
            type="button"
            onClick={onCloseModal}
            className="h-10 px-4 rounded-xl border border-[#E2DACB] text-xs font-semibold text-[#1C2127] cursor-pointer"
          >
            Fechar
          </button>
        )}
        <button
          type="button"
          onClick={() => void logout()}
          className="h-10 px-4 rounded-xl bg-[#161B24] text-white text-xs font-semibold cursor-pointer"
        >
          Trocar Conta
        </button>
      </div>
    </div>
  ) : (
    <div className="space-y-6 w-full bg-[#FAF7F0] p-4 sm:p-6 rounded-2xl border border-[#E2DACB]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E2DACB] pb-5">
        <div>
          <p className="text-xs font-semibold text-[#8C7A52] uppercase tracking-wider mb-1">
            Administração · Tempo Real ({firebaseUser.email})
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1C2127]">
            Estatísticas Gerais da Plataforma
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void handlePublishCatalog()}
            disabled={actionBusy}
            className="h-10 px-4 rounded-xl bg-[#B5A57D] hover:bg-[#A39268] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <Database className="w-3.5 h-3.5" />
            <span>
              {vipClasses.length === 0 ? 'Inicializar Catálogo no BD' : 'Sincronizar Catálogo Base'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => void handleRecalculateStats()}
            disabled={actionBusy}
            className="h-10 px-4 rounded-xl border border-[#E2DACB] bg-white text-xs font-medium text-[#1C2127] hover:bg-[#FAF7F0] inline-flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${actionBusy ? 'animate-spin' : ''}`} />
            <span>Recalcular Totais</span>
          </button>
          <button
            type="button"
            onClick={() => void logout()}
            className="h-10 px-4 rounded-xl border border-[#DC2626]/35 bg-white text-[#991B1B] hover:bg-red-50 text-xs font-medium inline-flex items-center gap-2 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sair</span>
          </button>
          {isModal && onCloseModal && (
            <button
              type="button"
              onClick={onCloseModal}
              className="h-10 w-10 rounded-xl border border-[#E2DACB] bg-white text-[#1C2127] inline-flex items-center justify-center cursor-pointer"
              aria-label="Fechar"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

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

      {/* Live Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2DACB] rounded-2xl p-5 space-y-1.5">
          <span className="text-xs text-[#6E6A61]">Contas Registadas</span>
          <p className="font-mono tabular-nums text-2xl font-bold text-[#1C2127]">
            {liveMetrics.totalUsers}
          </p>
          <span className="text-xs text-[#8E8A82]">
            {vipClasses.length} classes · {vipPlans.length} planos no BD
          </span>
        </div>
        <div className="bg-white border border-[#E2DACB] rounded-2xl p-5 space-y-1.5">
          <span className="text-xs text-[#6E6A61]">Capital Ativo</span>
          <p className="font-mono tabular-nums text-2xl font-bold text-[#8C7A52]">
            {formatKz(liveMetrics.totalVirtualInvestedKz)}
          </p>
          <span className="text-xs text-[#8E8A82]">
            {liveMetrics.totalActivePlans} ativos · {liveMetrics.totalCompletedPlans} concluídos
          </span>
        </div>
        <div className="bg-white border border-[#E2DACB] rounded-2xl p-5 space-y-1.5">
          <span className="text-xs text-[#6E6A61]">Ganhos Distribuídos</span>
          <p className="font-mono tabular-nums text-2xl font-bold text-emerald-700">
            {formatKz(liveMetrics.totalSimulatedGainsPaidKz)}
          </p>
          <span className="text-xs text-[#8E8A82]">
            {liveMetrics.totalCreditsLogged} créditos registados
          </span>
        </div>
        <div className="bg-white border border-[#E2DACB] rounded-2xl p-5 space-y-1.5">
          <span className="text-xs text-[#6E6A61]">Saldo em Carteiras</span>
          <p className="font-mono tabular-nums text-2xl font-bold text-[#1C2127]">
            {formatKz(liveMetrics.totalWalletBalanceKz)}
          </p>
          <span className="text-xs text-[#8E8A82]">
            {liveMetrics.totalTasksClicksLogged} tarefas executadas
          </span>
        </div>
      </div>

      {/* Live Firestore Platform Rules Editor */}
      {platformConfig && (
        <form
          onSubmit={handleSaveConfig}
          className="bg-white border border-[#E2DACB] rounded-2xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display font-bold text-base text-[#1C2127]">
              Configurações Operacionais no Firestore
            </h2>
            <button
              type="submit"
              disabled={actionBusy}
              className="h-9 px-4 rounded-xl bg-[#161B24] hover:bg-[#232A38] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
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

      {/* Users Table */}
      <section className="space-y-3">
        <div className="flex items-center gap-2 text-[#1C2127] font-display font-bold text-lg">
          <Users className="w-4 h-4 text-[#8C7A52]" />
          <h2>Contas de Utilizadores ({usersList.length})</h2>
        </div>
        <div className="bg-white border border-[#E2DACB] rounded-2xl overflow-hidden">
          {usersList.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#6E6A61]">
              Nenhuma conta registada no Firestore até ao momento.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E2DACB] text-xs text-[#6E6A61] bg-[#FAF7F0]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Titular · Email</th>
                    <th className="py-3 px-4 font-medium">Telefone</th>
                    <th className="py-3 px-4 font-medium text-right">Planos</th>
                    <th className="py-3 px-4 font-medium text-right">Inv. Ativo</th>
                    <th className="py-3 px-4 font-medium text-right">Saldo Carteira</th>
                    <th className="py-3 px-4 font-medium text-right">Tarefas Hoje</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8D8]">
                  {usersList.map((u) => (
                    <tr key={u.id} className="hover:bg-[#FAF7F0]/60">
                      <td className="py-3 px-4">
                        <p className="font-medium text-[#1C2127]">{u.fullName}</p>
                        <p className="text-xs text-[#6E6A61]">{u.email}</p>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-[#5A564E] whitespace-nowrap">
                        {u.phone || '—'}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-right text-xs text-[#5A564E] whitespace-nowrap">
                        {u.activePlansCount} ativos · {u.completedPlansCount} concl.
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-right text-[#1C2127] whitespace-nowrap">
                        {formatKz(u.activeVirtualInvestmentKz)}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-right font-semibold text-[#8C7A52] whitespace-nowrap">
                        {editingBalanceId === u.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <input
                              type="number"
                              value={balanceDraft}
                              onChange={(e) => setBalanceDraft(e.target.value)}
                              className="w-28 h-8 px-2 border border-[#B5A379] rounded-lg text-xs text-right text-[#1C2127]"
                            />
                            <button
                              type="button"
                              onClick={() => void handleSaveUserBalance(u.id)}
                              className="text-xs text-emerald-700 font-semibold cursor-pointer"
                            >
                              OK
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingBalanceId(null)}
                              className="text-xs text-[#6E6A61] cursor-pointer"
                            >
                              ×
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingBalanceId(u.id);
                              setBalanceDraft(String(u.walletAvailableKz));
                            }}
                            className="hover:underline cursor-pointer"
                            title="Clique para ajustar saldo"
                          >
                            {formatKz(u.walletAvailableKz)}
                          </button>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-right text-xs text-[#5A564E] whitespace-nowrap">
                        {u.tasksCompletedToday}/3
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Global Activity Feed */}
      <section className="space-y-3">
        <h2 className="font-display font-bold text-lg text-[#1C2127]">
          Atividade Global Recente (Tempo Real)
        </h2>
        <div className="bg-white border border-[#E2DACB] rounded-2xl overflow-hidden">
          {globalActivities.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#6E6A61]">
              Ainda não existem operações globais registadas.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E2DACB] text-xs text-[#6E6A61] bg-[#FAF7F0]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Data · Hora</th>
                    <th className="py-3 px-4 font-medium">Email</th>
                    <th className="py-3 px-4 font-medium">Atividade</th>
                    <th className="py-3 px-4 font-medium">Referência</th>
                    <th className="py-3 px-4 font-medium text-right">Valor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8D8]">
                  {globalActivities.slice(0, 20).map((act) => (
                    <tr key={act.id} className="hover:bg-[#FAF7F0]/60">
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#6E6A61] whitespace-nowrap">
                        {formatDisplayDate(act.date)} · {act.time}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#8C7A52] font-medium">
                        {act.userEmail}
                      </td>
                      <td className="py-3 px-4 text-xs sm:text-sm text-[#1C2127]">
                        {act.typeLabel}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#5A564E]">{act.vipLabel}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-right text-xs font-semibold text-emerald-700 whitespace-nowrap">
                        {formatKz(act.amountKz)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );

  if (isModal) {
    return (
      <div
        className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs overflow-y-auto p-4 sm:p-6 flex items-start sm:items-center justify-center"
        role="dialog"
        aria-modal="true"
      >
        <div className="w-full max-w-5xl">{content}</div>
      </div>
    );
  }

  return content;
};
