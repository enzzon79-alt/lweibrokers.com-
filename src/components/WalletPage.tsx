import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Clock,
  Crown,
  Disc,
  Gift,
  Search,
  TrendingUp,
  UserPlus,
  Wallet,
} from 'lucide-react';
import type {
  ActivityType,
  AppRoute,
  UserAccountPublic,
  WalletRequest,
} from '../types/invest.ts';
import { formatDisplayDate, formatKz } from '../utils/format.ts';
import type { WalletModalMode } from './WalletActionModal.tsx';

interface WalletPageProps {
  user: UserAccountPublic;
  walletRequests: WalletRequest[];
  onNavigate: (route: AppRoute) => void;
  onOpenWalletModal: (mode: WalletModalMode, suggestedAmountKz?: number) => void;
  minRechargeKz: number;
  minWithdrawKz: number;
  withdrawFeeRate: number;
}

type WalletFilter = 'ALL' | ActivityType;

export const WalletPage: React.FC<WalletPageProps> = ({
  user,
  walletRequests,
  onNavigate,
  onOpenWalletModal,
  minRechargeKz,
  minWithdrawKz,
  withdrawFeeRate,
}) => {
  const [filter, setFilter] = useState<WalletFilter>('ALL');
  const [search, setSearch] = useState('');

  const activePlansCount = user.plans.filter((p) => p.status === 'ATIVO').length;

  const todayGain =
    user.dailyTasks.creditedTodayGainKz > 0
      ? user.dailyTasks.creditedTodayGainKz
      : user.dailyTasks.pendingTodayGainKz;

  const totals = useMemo(() => {
    let rechargedKz = 0;
    let withdrawnKz = 0;
    let creditedKz = 0;

    for (const item of user.history) {
      if (item.type === 'RECARGA' && (item.status === 'CREDITADO' || item.status === 'CONCLUÍDO')) {
        rechargedKz += item.amountKz;
      } else if (
        item.type === 'LEVANTAMENTO' &&
        item.status !== 'REJEITADO' &&
        item.status !== 'ANULADO'
      ) {
        withdrawnKz += item.amountKz;
      } else if (item.type === 'CREDITO_DIARIO' && item.status !== 'ANULADO') {
        creditedKz += item.amountKz;
      }
    }

    return { rechargedKz, withdrawnKz, creditedKz };
  }, [user.history]);

  const pendingRequests = useMemo(
    () => walletRequests.filter((r) => r.status === 'PENDENTE'),
    [walletRequests],
  );
  const rejectedRequests = useMemo(
    () => walletRequests.filter((r) => r.status === 'REJEITADO').slice(0, 5),
    [walletRequests],
  );

  const displayedRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return user.history.filter((item) => {
      if (filter !== 'ALL' && item.type !== filter) return false;
      if (!q) return true;
      return (
        item.typeLabel.toLowerCase().includes(q) ||
        item.vipLabel.toLowerCase().includes(q) ||
        item.details.toLowerCase().includes(q) ||
        item.date.includes(q)
      );
    });
  }, [user.history, filter, search]);

  const counts = useMemo(
    () => ({
      ALL: user.history.length,
      RECARGA: user.history.filter((h) => h.type === 'RECARGA').length,
      LEVANTAMENTO: user.history.filter((h) => h.type === 'LEVANTAMENTO').length,
      CREDITO_DIARIO: user.history.filter((h) => h.type === 'CREDITO_DIARIO').length,
      TAREFA_CLIQUE: user.history.filter((h) => h.type === 'TAREFA_CLIQUE').length,
      ATIVACAO_VIP: user.history.filter((h) => h.type === 'ATIVACAO_VIP').length,
      BONUS_CONVITE: user.history.filter((h) => h.type === 'BONUS_CONVITE').length,
      AJUSTE_ADMIN: user.history.filter((h) => h.type === 'AJUSTE_ADMIN').length,
    }),
    [user.history],
  );

  const feePercent = Math.round(withdrawFeeRate * 100);

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="border-b border-[#E2DACB] pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#8C7A52] uppercase tracking-wider mb-1">
            Tesouraria LWEI INVEST
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1C2127]">
            Minha Carteira
          </h1>
          <p className="text-sm text-[#6E6A61] mt-1">
            Consulte o seu saldo disponível, realize recargas ou levantamentos e acompanhe o extrato.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => onNavigate('convidar')}
            className="h-10 px-4 rounded-xl bg-[#B5A57D] hover:bg-[#A39268] text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Convidar Amigo (10%)</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('classes')}
            className="h-10 px-4 rounded-xl border border-[#C9BC9C] bg-white text-[#8C7A52] hover:bg-[#FAF7F0] text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Crown className="w-4 h-4" />
            <span>Ir para Classes</span>
          </button>
        </div>
      </div>

      {/* Main 2-Zone Executive Wallet Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Primary Balance Vault */}
        <div className="lg:col-span-7 relative bg-[#161B24] text-white rounded-3xl p-6 sm:p-8 border border-[#2A313E] shadow-[0_16px_44px_rgba(22,27,36,0.14)] flex flex-col justify-between gap-7 overflow-hidden">
          <svg
            aria-hidden="true"
            viewBox="0 0 400 300"
            className="pointer-events-none absolute -right-10 -bottom-10 w-64 h-64 opacity-[0.10]"
          >
            <path
              d="M220 270C310 235 335 125 265 25C360 90 375 220 270 280C250 292 232 284 220 270Z"
              fill="#D2C29B"
            />
            <path
              d="M140 270C230 235 255 125 185 25C280 90 295 220 190 280C170 292 152 284 140 270Z"
              fill="#D2C29B"
            />
          </svg>

          <div className="relative flex items-start justify-between gap-4">
            <div className="space-y-2">
              <span className="text-xs font-semibold uppercase tracking-[0.14em] text-[#D2C29B] block">
                Saldo Disponível
              </span>
              <p className="font-mono tabular-nums text-3xl sm:text-4xl lg:text-[44px] font-bold tracking-tight text-white leading-none">
                {formatKz(user.walletAvailableKz)}
              </p>
              <p className="text-xs text-zinc-400">
                Disponível para ativar planos VIP ou solicitar levantamento
              </p>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-[#D2C29B] shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
          </div>

          <div className="relative space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onOpenWalletModal('recharge')}
                className="h-12 px-4 rounded-xl bg-[#B5A57D] hover:bg-[#A39268] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer shadow-sm"
              >
                <ArrowDownLeft className="w-4 h-4" />
                <span>Recarregar</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenWalletModal('withdraw')}
                className="h-12 px-4 rounded-xl bg-white/5 border border-white/20 hover:bg-white/10 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              >
                <ArrowUpRight className="w-4 h-4 text-[#D2C29B]" />
                <span>Levantar</span>
              </button>
            </div>

            <div className="pt-4 border-t border-white/10 grid grid-cols-3 gap-3 text-xs">
              <div>
                <span className="text-zinc-400 block">Recarga mín.</span>
                <span className="font-mono tabular-nums font-semibold text-white mt-0.5 block">
                  {formatKz(minRechargeKz)}
                </span>
              </div>
              <div>
                <span className="text-zinc-400 block">Levantamento mín.</span>
                <span className="font-mono tabular-nums font-semibold text-white mt-0.5 block">
                  {formatKz(minWithdrawKz)}
                </span>
              </div>
              <div>
                <span className="text-zinc-400 block">Taxa levantamento</span>
                <span className="font-mono tabular-nums font-semibold text-[#D2C29B] mt-0.5 block">
                  {feePercent}%
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right: 2x2 Financial Summary Bento + Daily Tasks Shortcut */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-4">
          <div className="grid grid-cols-2 gap-4 flex-1">
            <div className="bg-white border border-[#E2DACB] rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3 shadow-[0_2px_10px_rgba(28,33,39,0.03)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#6E6A61] font-medium">Total Recarregado</span>
                <ArrowDownLeft className="w-4 h-4 text-[#8C7A52] shrink-0" />
              </div>
              <p className="font-mono tabular-nums text-lg sm:text-xl font-bold text-[#1C2127] truncate">
                {formatKz(totals.rechargedKz)}
              </p>
            </div>

            <div className="bg-white border border-[#E2DACB] rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3 shadow-[0_2px_10px_rgba(28,33,39,0.03)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#6E6A61] font-medium">Ganhos Acumulados</span>
                <TrendingUp className="w-4 h-4 text-emerald-700 shrink-0" />
              </div>
              <p className="font-mono tabular-nums text-lg sm:text-xl font-bold text-emerald-700 truncate">
                {formatKz(user.totalSimulatedGainsKz)}
              </p>
            </div>

            <div className="bg-white border border-[#E2DACB] rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3 shadow-[0_2px_10px_rgba(28,33,39,0.03)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#6E6A61] font-medium">Total Levantado</span>
                <ArrowUpRight className="w-4 h-4 text-[#8C7A52] shrink-0" />
              </div>
              <p className="font-mono tabular-nums text-lg sm:text-xl font-bold text-[#1C2127] truncate">
                {formatKz(totals.withdrawnKz)}
              </p>
            </div>

            <div className="bg-white border border-[#E2DACB] rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3 shadow-[0_2px_10px_rgba(28,33,39,0.03)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#6E6A61] font-medium">Capital em Planos</span>
                <Crown className="w-4 h-4 text-[#8C7A52] shrink-0" />
              </div>
              <div>
                <p className="font-mono tabular-nums text-lg sm:text-xl font-bold text-[#1C2127] truncate">
                  {formatKz(user.activeVirtualInvestmentKz)}
                </p>
                <p className="text-[11px] text-[#6E6A61] mt-0.5">
                  {activePlansCount} plano{activePlansCount === 1 ? '' : 's'} ativo
                  {activePlansCount === 1 ? '' : 's'}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-[#FAF7F0] border border-[#E2DACB] rounded-2xl px-5 py-4 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs text-[#6E6A61]">
                Rendimento de hoje ({user.dailyTasks.clicksToday}/3 cliques)
              </p>
              <p className="font-mono tabular-nums text-base font-bold text-[#8C7A52] mt-0.5">
                {formatKz(todayGain)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('tarefas')}
              className="h-9 px-3.5 rounded-xl bg-white border border-[#C9BC9C] hover:border-[#8C7A52] inline-flex items-center gap-1.5 text-xs font-semibold text-[#1C2127] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Disc className="w-3.5 h-3.5 text-[#DC2626]" />
              <span>Tarefas</span>
              <ArrowRight className="w-3.5 h-3.5 text-[#8C7A52]" />
            </button>
          </div>

          <div className="bg-white border border-[#C9BC9C] rounded-2xl px-5 py-4 flex items-center justify-between gap-4 shadow-[0_2px_10px_rgba(28,33,39,0.03)]">
            <div className="min-w-0">
              <p className="text-xs text-[#6E6A61] inline-flex items-center gap-1.5">
                <Gift className="w-3.5 h-3.5 text-[#9E7928]" />
                <span>Convites ({user.referredCount} amigo{user.referredCount === 1 ? '' : 's'}) · 10%</span>
              </p>
              <p className="font-mono tabular-nums text-base font-bold text-emerald-700 mt-0.5">
                +{formatKz(user.referralEarningsKz)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('convidar')}
              className="h-9 px-3.5 rounded-xl bg-[#FAF7F0] border border-[#C9BC9C] hover:border-[#8C7A52] inline-flex items-center gap-1.5 text-xs font-semibold text-[#1C2127] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <UserPlus className="w-3.5 h-3.5 text-[#8C7A52]" />
              <span>Convidar</span>
              <ArrowRight className="w-3.5 h-3.5 text-[#8C7A52]" />
            </button>
          </div>
        </div>
      </section>

      {/* Pending Admin Approval Requests */}
      {pendingRequests.length > 0 && (
        <section className="bg-amber-50/70 border border-amber-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#1C2127]">
                Pedidos a Aguardar Aprovação ({pendingRequests.length})
              </h2>
              <p className="text-xs text-[#6E6A61]">
                Os seus pedidos de depósito e saque são processados pela administração em tempo real.
              </p>
            </div>
          </div>

          <div className="divide-y divide-amber-200/80 bg-white border border-amber-200/80 rounded-xl overflow-hidden">
            {pendingRequests.map((req) => (
              <div
                key={req.id}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[#1C2127]">
                    {req.type === 'DEPOSITO' ? 'Depósito Pendente' : 'Saque Pendente'} · {req.method}
                  </p>
                  <p className="text-[#6E6A61] truncate">
                    {formatDisplayDate(req.date)} · {req.time}
                    {req.type === 'SAQUE' ? ` · Destino: ${req.destination}` : ''}
                    {req.receiptFileName ? ` · Comprovante: ${req.receiptFileName}` : ''}
                  </p>
                </div>
                <div className="text-left sm:text-right shrink-0">
                  <p className="font-mono tabular-nums font-bold text-[#1C2127]">
                    {formatKz(req.amountKz)}
                  </p>
                  <p className="font-mono text-[11px] font-semibold text-amber-700">PENDENTE</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Rejected Requests With Reason */}
      {rejectedRequests.length > 0 && (
        <section className="bg-red-50/70 border border-red-200 rounded-2xl p-5 space-y-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#991B1B]">
              Pedidos Rejeitados ({rejectedRequests.length})
            </h2>
            <p className="text-xs text-[#6E6A61]">
              Consulte o motivo indicado pela administração para cada pedido rejeitado.
            </p>
          </div>

          <div className="divide-y divide-red-200/80 bg-white border border-red-200/80 rounded-xl overflow-hidden">
            {rejectedRequests.map((req) => (
              <div
                key={req.id}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="font-semibold text-[#1C2127]">
                    {req.type === 'DEPOSITO' ? 'Depósito Rejeitado' : 'Saque Rejeitado'} ·{' '}
                    {req.method}
                  </p>
                  <p className="text-[#6E6A61] truncate">
                    {formatDisplayDate(req.date)} · {req.time}
                    {req.receiptFileName ? ` · Comprovante: ${req.receiptFileName}` : ''}
                  </p>
                  <p className="text-[#991B1B] font-medium">
                    Motivo: {req.adminNote || 'Rejeitado pela administração.'}
                  </p>
                </div>
                <div className="text-left sm:text-right shrink-0">
                  <p className="font-mono tabular-nums font-bold text-[#991B1B]">
                    {formatKz(req.amountKz)}
                  </p>
                  <p className="font-mono text-[11px] font-semibold text-[#991B1B]">REJEITADO</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Full Account & Wallet History Section */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#8C7A52]">
              <Clock className="w-3.5 h-3.5" />
              <span>Extrato da Conta</span>
            </div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#1C2127]">
              Histórico da Carteira e Atividades
            </h2>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[#8E8A82] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Pesquisar no histórico..."
              className="w-full h-10 pl-10 pr-4 bg-white border border-[#E2DACB] rounded-xl text-xs text-[#1C2127] placeholder:text-[#8E8A82] focus:outline-none focus:border-[#B5A379]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-white border border-[#E2DACB] rounded-2xl w-full sm:w-fit">
          {(
            [
              { id: 'ALL', label: `Tudo (${counts.ALL})` },
              { id: 'RECARGA', label: `Depósitos (${counts.RECARGA})` },
              { id: 'LEVANTAMENTO', label: `Saques (${counts.LEVANTAMENTO})` },
              { id: 'CREDITO_DIARIO', label: `Créditos (${counts.CREDITO_DIARIO})` },
              { id: 'TAREFA_CLIQUE', label: `Tarefas (${counts.TAREFA_CLIQUE})` },
              { id: 'ATIVACAO_VIP', label: `Ativações (${counts.ATIVACAO_VIP})` },
              { id: 'BONUS_CONVITE', label: `Convites (${counts.BONUS_CONVITE})` },
              { id: 'AJUSTE_ADMIN', label: `Ajustes (${counts.AJUSTE_ADMIN})` },
            ] as Array<{ id: WalletFilter; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-[#161B24] text-[#FAF7F0]'
                  : 'text-[#6E6A61] hover:text-[#1C2127] hover:bg-[#FAF7F0]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="bg-white border border-[#E2DACB] rounded-2xl overflow-hidden shadow-[0_2px_10px_rgba(28,33,39,0.03)]">
          {displayedRows.length === 0 ? (
            <div className="p-10 text-center space-y-4">
              <p className="text-sm text-[#6E6A61]">
                Ainda não existem registos no histórico para este filtro.
              </p>
              <button
                type="button"
                onClick={() => onOpenWalletModal('recharge')}
                className="h-10 px-5 rounded-xl bg-[#B5A57D] hover:bg-[#A39268] text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <ArrowDownLeft className="w-4 h-4" />
                <span>Recarregar Carteira</span>
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#EFE8D8]">
              {displayedRows.map((rec) => {
                const isCredit =
                  rec.status !== 'REJEITADO' &&
                  rec.status !== 'ANULADO' &&
                  rec.status !== 'PENDENTE' &&
                  (rec.type === 'CREDITO_DIARIO' ||
                    rec.type === 'RECARGA' ||
                    rec.type === 'BONUS_CONVITE' ||
                    (rec.type === 'AJUSTE_ADMIN' && rec.status === 'CREDITADO'));
                const isDebit =
                  rec.status !== 'REJEITADO' &&
                  rec.status !== 'ANULADO' &&
                  (rec.type === 'LEVANTAMENTO' ||
                    rec.type === 'ATIVACAO_VIP' ||
                    (rec.type === 'AJUSTE_ADMIN' && rec.status === 'CONCLUÍDO'));
                return (
                  <div
                    key={rec.id}
                    className="px-4 sm:px-5 py-4 flex items-start sm:items-center justify-between gap-4 hover:bg-[#FAF7F0]/60 transition-colors"
                  >
                    <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 sm:mt-0 ${
                          isCredit
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-[#FAF7F0] text-[#1C2127] border border-[#E2DACB]'
                        }`}
                      >
                        {isCredit ? (
                          <ArrowDownLeft className="w-4 h-4" />
                        ) : (
                          <ArrowUpRight className="w-4 h-4" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#1C2127] truncate">
                          {rec.typeLabel}
                        </p>
                        <p className="text-xs text-[#6E6A61] truncate">
                          {formatDisplayDate(rec.date)} · {rec.time} · {rec.vipLabel}
                        </p>
                        <p className="text-xs text-[#8E8A82] line-clamp-2 sm:truncate mt-0.5">
                          {rec.details}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <p
                        className={`font-mono tabular-nums text-sm font-bold ${
                          rec.status === 'REJEITADO' || rec.status === 'ANULADO'
                            ? 'text-[#991B1B]'
                            : rec.status === 'PENDENTE'
                              ? 'text-amber-700'
                              : isCredit
                                ? 'text-emerald-700'
                                : 'text-[#1C2127]'
                        }`}
                      >
                        {isCredit ? '+' : isDebit ? '-' : ''}
                        {formatKz(rec.amountKz)}
                      </p>
                      <p
                        className={`font-mono text-[11px] font-medium ${
                          rec.status === 'REJEITADO' || rec.status === 'ANULADO'
                            ? 'text-[#991B1B]'
                            : rec.status === 'PENDENTE'
                              ? 'text-amber-700'
                              : 'text-[#8C7A52]'
                        }`}
                      >
                        {rec.status}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
