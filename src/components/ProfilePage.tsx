import React, { useState } from 'react';
import { Check, Crown, Mail, Pencil, Phone, ShieldCheck, User, UserPlus } from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext.tsx';
import type { AppRoute, UserAccountPublic } from '../types/invest.ts';
import {
  computePlanMetrics,
  formatDisplayDate,
  formatKz,
  formatPercent,
} from '../utils/format.ts';

interface ProfilePageProps {
  user: UserAccountPublic;
  onNavigate: (route: AppRoute) => void;
  onLogout: () => void;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  user,
  onNavigate,
  onLogout,
}) => {
  const { updateProfileInfo } = useFirebase();
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(user.fullName);
  const [editPhone, setEditPhone] = useState(user.phone);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  const activePlans = user.plans.filter((p) => p.status === 'ATIVO');
  const completedPlans = user.plans.filter((p) => p.status === 'CONCLUIDO');

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveMsg(null);
    setSaving(true);
    try {
      await updateProfileInfo(editName, editPhone);
      setEditing(false);
      setSaveMsg('Perfil atualizado em tempo real.');
    } catch (err) {
      setSaveMsg(err instanceof Error ? err.message : 'Erro ao guardar alterações.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-[#E2DACB] pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#8C7A52] uppercase tracking-wider mb-1">
            Titular da Conta
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1C2127]">
            Perfil
          </h1>
          <p className="text-sm text-[#6E6A61] mt-1">
            Dados pessoais do investidor, segurança da sessão e resumo completo dos seus planos VIP.
          </p>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="h-10 px-4 rounded-xl border border-[#DC2626]/35 bg-white text-[#991B1B] hover:bg-red-50 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Terminar Sessão
        </button>
      </div>

      {/* Contextual Summary Matching Perfil */}
      <section className="bg-white border border-[#E2DACB] rounded-2xl grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#EFE8D8] shadow-[0_2px_10px_rgba(28,33,39,0.03)]">
        <div className="p-5 space-y-1">
          <span className="text-xs text-[#6E6A61] block">Identificação da Conta</span>
          <span className="text-sm font-bold text-[#1C2127] block truncate">{user.fullName}</span>
          <span className="text-xs text-[#6E6A61] block">Conta sincronizada em tempo real</span>
        </div>
        <div className="p-5 space-y-1">
          <span className="text-xs text-[#6E6A61] block">Capital em Planos Ativos</span>
          <span className="font-mono tabular-nums text-base font-bold text-[#8C7A52] block">
            {formatKz(user.activeVirtualInvestmentKz)}
          </span>
          <span className="text-xs text-[#6E6A61] block">
            {activePlans.length} plano{activePlans.length === 1 ? '' : 's'} em execução
          </span>
        </div>
        <div className="p-5 space-y-1">
          <span className="text-xs text-[#6E6A61] block">Ganhos Totais Recebidos</span>
          <span className="font-mono tabular-nums text-base font-bold text-emerald-700 block">
            {formatKz(user.totalSimulatedGainsKz)}
          </span>
          <span className="text-xs text-[#6E6A61] block">
            {user.history.length} movimentos registados
          </span>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-[#E2DACB] rounded-2xl p-6 space-y-5 shadow-[0_2px_10px_rgba(28,33,39,0.03)]">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-[#FAF7F0] border border-[#C9BC9C] flex items-center justify-center text-[#8C7A52]">
                <User className="w-6 h-6" />
              </div>
              <div>
                <h2 className="font-display text-xl font-bold text-[#1C2127]">{user.fullName}</h2>
                <p className="text-xs text-[#6E6A61] inline-flex items-center gap-1.5 mt-0.5">
                  <Mail className="w-3.5 h-3.5 text-[#8C7A52]" />
                  <span>{user.email}</span>
                </p>
              </div>
            </div>

            {!editing && (
              <button
                type="button"
                onClick={() => {
                  setEditName(user.fullName);
                  setEditPhone(user.phone);
                  setSaveMsg(null);
                  setEditing(true);
                }}
                className="h-9 px-3 rounded-xl border border-[#E2DACB] hover:border-[#B5A379] text-xs font-semibold text-[#1C2127] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Pencil className="w-3.5 h-3.5 text-[#8C7A52]" />
                <span>Editar</span>
              </button>
            )}
          </div>

          {saveMsg && (
            <div className="p-3 rounded-xl bg-[#FAF7F0] border border-[#C9BC9C] text-xs text-[#1C2127]">
              {saveMsg}
            </div>
          )}

          {editing ? (
            <form onSubmit={handleSaveProfile} className="space-y-3 pt-2 border-t border-[#EFE8D8]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#1C2127]">Nome completo</label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full h-10 px-3 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl text-sm text-[#1C2127] focus:outline-none focus:border-[#B5A379]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#1C2127]">Telefone</label>
                  <input
                    type="tel"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="+244 923 000 000"
                    className="w-full h-10 px-3 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl text-sm text-[#1C2127] focus:outline-none focus:border-[#B5A379]"
                  />
                </div>
              </div>
              <div className="flex items-center gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="h-9 px-4 rounded-xl border border-[#E2DACB] text-xs font-semibold text-[#6E6A61] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-9 px-4 rounded-xl bg-[#B5A57D] hover:bg-[#A39268] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{saving ? 'A guardar...' : 'Guardar'}</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#EFE8D8] text-sm">
              <div>
                <span className="text-xs text-[#6E6A61] block">Telefone</span>
                <span className="font-mono text-[#1C2127] inline-flex items-center gap-1.5 mt-1">
                  <Phone className="w-3.5 h-3.5 text-[#8C7A52]" />
                  {user.phone || 'Não definido'}
                </span>
              </div>
              <div>
                <span className="text-xs text-[#6E6A61] block">Data de Registo</span>
                <span className="font-mono text-[#1C2127] block mt-1">
                  {formatDisplayDate(user.createdAtIso)}
                </span>
              </div>
              <div>
                <span className="text-xs text-[#6E6A61] block">Saldo Disponível</span>
                <span className="font-mono tabular-nums font-bold text-[#8C7A52] block mt-1">
                  {formatKz(user.walletAvailableKz)}
                </span>
              </div>
              <div>
                <span className="text-xs text-[#6E6A61] block">Planos Ativos / Concluídos</span>
                <span className="font-mono tabular-nums text-[#1C2127] block mt-1">
                  {activePlans.length} ativos · {completedPlans.length} concluídos
                </span>
              </div>
            </div>
          )}
        </section>

        <section className="lg:col-span-5 flex flex-col gap-4">
          <div className="bg-white border border-[#C9BC9C] rounded-2xl p-6 flex flex-col justify-between gap-4 shadow-[0_2px_10px_rgba(28,33,39,0.03)]">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#8C7A52]">
                <UserPlus className="w-4 h-4" />
                <span>Convidar Amigos · 10%</span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-[#1C2127]">
                  Código: <span className="font-mono text-[#9E7928]">{user.referralCode}</span>
                </h2>
                <span className="font-mono text-xs font-bold text-emerald-700">
                  +{formatKz(user.referralEarningsKz)}
                </span>
              </div>
              <p className="text-xs text-[#6E6A61] leading-relaxed">
                {user.referredCount} amigo{user.referredCount === 1 ? '' : 's'} convidado
                {user.referredCount === 1 ? '' : 's'}. Receba 10% sempre que ativarem um plano VIP.
              </p>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('convidar')}
              className="w-full h-11 rounded-xl bg-[#B5A57D] hover:bg-[#A39268] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
            >
              Convidar Amigo e Ver Link
            </button>
          </div>

          <div className="bg-white border border-[#E2DACB] rounded-2xl p-6 flex flex-col justify-between gap-4 shadow-[0_2px_10px_rgba(28,33,39,0.03)]">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#8C7A52]">
                <ShieldCheck className="w-4 h-4" />
                <span>Administração</span>
              </div>
              <h2 className="font-display text-lg font-bold text-[#1C2127]">
                Estatísticas Gerais
              </h2>
              <p className="text-xs text-[#6E6A61] leading-relaxed">
                Consulte as métricas globais da plataforma e gerencie o catálogo diretamente na base
                de dados em tempo real.
              </p>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="w-full h-11 rounded-xl border border-[#C9BC9C] bg-[#FAF7F0] hover:bg-[#EFE8D8] text-[#1C2127] text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
            >
              Aceder às Estatísticas Gerais
            </button>
          </div>
        </section>
      </div>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold text-[#1C2127]">
            Os Meus Planos VIP ({user.plans.length})
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('classes')}
            className="text-xs font-semibold text-[#8C7A52] hover:underline cursor-pointer"
          >
            Ver Classes VIP
          </button>
        </div>

        {user.plans.length === 0 ? (
          <div className="bg-white border border-[#E2DACB] rounded-2xl p-8 text-center text-sm text-[#6E6A61]">
            Nenhum plano VIP associado a esta conta.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {user.plans.map((plan) => {
              const metrics = computePlanMetrics(plan, user.dailyTasks.trustedLocalDate);
              return (
                <article
                  key={plan.instanceId}
                  className="bg-white border border-[#E2DACB] rounded-2xl p-5 space-y-3 shadow-[0_2px_10px_rgba(28,33,39,0.03)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Crown className="w-4 h-4 text-[#8C7A52]" />
                      <h3 className="font-display font-bold text-[#1C2127]">
                        {plan.className} · {plan.vipName}
                      </h3>
                    </div>
                    <span
                      className={`font-mono text-xs font-semibold ${
                        metrics.isCompleted ? 'text-emerald-700' : 'text-[#8C7A52]'
                      }`}
                    >
                      {metrics.isCompleted ? 'CONCLUÍDO' : 'ATIVO'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-[#6E6A61]">Investimento: </span>
                      <span className="font-mono tabular-nums text-[#1C2127] font-semibold">
                        {formatKz(plan.investmentKz)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#6E6A61]">Projeção {plan.durationDays}d: </span>
                      <span className="font-mono tabular-nums text-emerald-700 font-semibold">
                        {formatKz(plan.total45DaysKz)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#6E6A61]">Acumulado: </span>
                      <span className="font-mono tabular-nums text-[#8C7A52] font-semibold">
                        {formatKz(plan.accumulatedGainKz)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#6E6A61]">Restam: </span>
                      <span className="font-mono tabular-nums text-[#1C2127]">
                        {metrics.daysRemaining} dias ({formatPercent(metrics.progressPercent)})
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
