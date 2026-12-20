import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Crown,
  Gift,
  Link2,
  MessageCircle,
  Share2,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import type {
  AppRoute,
  ReferralRecord,
  UserAccountPublic,
  VipPlanDefinition,
} from '../types/invest.ts';
import { formatDisplayDate, formatKz } from '../utils/format.ts';

interface InviteFriendsPageProps {
  user: UserAccountPublic;
  referrals: ReferralRecord[];
  vipPlans: VipPlanDefinition[];
  onNavigate: (route: AppRoute) => void;
}

export const InviteFriendsPage: React.FC<InviteFriendsPageProps> = ({
  user,
  referrals,
  vipPlans,
  onNavigate,
}) => {
  const [copiedTarget, setCopiedTarget] = useState<'link' | 'code' | null>(null);

  const inviteLink = useMemo(() => {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://invest.lweibrokers.com';
    return `${origin}/?ref=${encodeURIComponent(user.referralCode)}`;
  }, [user.referralCode]);

  const sortedPlans = useMemo(
    () => [...vipPlans].sort((a, b) => a.investmentKz - b.investmentKz),
    [vipPlans],
  );

  const invitedTotalCount = Math.max(user.referredCount || 0, referrals.length);
  const totalCommissionFromList = useMemo(
    () => referrals.reduce((sum, item) => sum + Number(item.totalCommissionEarnedKz || 0), 0),
    [referrals],
  );
  const totalEarningsKz = Math.max(user.referralEarningsKz || 0, totalCommissionFromList);

  const whatsappUrl = useMemo(() => {
    const message = [
      `Olá! Convido-o a investir comigo na LWEI INVEST.`,
      `Registe-se com o meu código de convite ${user.referralCode} através desta ligação:`,
      inviteLink,
    ].join('\n');
    return `https://wa.me/?text=${encodeURIComponent(message)}`;
  }, [inviteLink, user.referralCode]);

  const handleCopy = async (text: string, target: 'link' | 'code') => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const tempInput = document.createElement('input');
        tempInput.value = text;
        document.body.appendChild(tempInput);
        tempInput.select();
        document.execCommand('copy');
        document.body.removeChild(tempInput);
      }
      setCopiedTarget(target);
      window.setTimeout(() => {
        setCopiedTarget((curr) => (curr === target ? null : curr));
      }, 2400);
    } catch {
      setCopiedTarget(null);
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator.share !== 'function') return;
    try {
      await navigator.share({
        title: 'Convite LWEI INVEST',
        text: `Crie a sua conta na LWEI INVEST com o código ${user.referralCode} e comece a investir em planos VIP em Kwanza.`,
        url: inviteLink,
      });
    } catch {
      // User cancelled native share sheet
    }
  };

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="border-b border-[#E2DACB] pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#8C7A52] uppercase tracking-wider mb-1">
            Programa de Parceiros LWEI INVEST
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1C2127]">
            Convidar Amigos · Lucro de 10%
          </h1>
          <p className="text-sm text-[#6E6A61] mt-1">
            Sempre que um amigo convidado criar conta com o seu código e ativar qualquer plano VIP,
            recebe automaticamente 10% do valor do plano diretamente na sua carteira.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('carteira')}
          className="h-10 px-4 rounded-xl border border-[#C9BC9C] bg-white text-[#8C7A52] hover:bg-[#FAF7F0] text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
        >
          <Wallet className="w-4 h-4" />
          <span>Ir para Minha Carteira</span>
        </button>
      </div>

      {/* Main Executive Referral Vault + KPIs */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 relative bg-[#161B24] text-white rounded-3xl p-6 sm:p-8 border border-[#2A313E] shadow-[0_16px_44px_rgba(22,27,36,0.14)] flex flex-col justify-between gap-6 overflow-hidden">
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

          <div className="relative space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#D2C29B]">
              <Gift className="w-4 h-4" />
              <span>O Seu Convite Exclusivo</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white leading-tight">
              Ganhe <span className="text-[#D2C29B]">10%</span> por cada VIP ativado
            </h2>
            <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed max-w-xl">
              Partilhe o seu link ou código pessoal. O bónus de 10% é creditado na hora no seu saldo
              disponível e fica logo pronto para investir ou levantar.
            </p>
          </div>

          <div className="relative space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-5 bg-white/5 border border-white/15 rounded-2xl p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-[11px] uppercase tracking-wider text-zinc-400 block">
                    Código de Convite
                  </span>
                  <span className="font-mono text-base font-bold text-[#D2C29B] tracking-wider block truncate mt-0.5">
                    {user.referralCode}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy(user.referralCode, 'code')}
                  className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                >
                  {copiedTarget === 'code' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar</span>
                    </>
                  )}
                </button>
              </div>

              <div className="sm:col-span-7 bg-white/5 border border-white/15 rounded-2xl p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-[11px] uppercase tracking-wider text-zinc-400 block">
                    Ligação de Convite
                  </span>
                  <span className="font-mono text-xs text-white block truncate mt-1">
                    {inviteLink}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy(inviteLink, 'link')}
                  className="h-9 px-3 rounded-xl bg-[#B5A57D] hover:bg-[#A39268] text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                >
                  {copiedTarget === 'link' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <>
                      <Link2 className="w-3.5 h-3.5" />
                      <span>Copiar Link</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-11 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Partilhar no WhatsApp</span>
              </a>

              {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                <button
                  type="button"
                  onClick={() => void handleNativeShare()}
                  className="h-11 px-5 rounded-xl bg-white/10 border border-white/20 hover:bg-white/15 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Share2 className="w-4 h-4 text-[#D2C29B]" />
                  <span>Partilhar</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right: 3 Live Referral KPIs + Quick Flow */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4 flex-1">
            <div className="bg-white border border-[#E2DACB] rounded-2xl p-5 flex items-center justify-between gap-4 shadow-[0_2px_10px_rgba(28,33,39,0.03)]">
              <div>
                <span className="text-xs text-[#6E6A61] font-medium block">
                  Lucro Total de Convites
                </span>
                <p className="font-mono tabular-nums text-2xl font-bold text-emerald-700 mt-1">
                  {formatKz(totalEarningsKz)}
                </p>
              </div>
              <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
                <Gift className="w-5 h-5" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="bg-white border border-[#E2DACB] rounded-2xl p-5 space-y-2 shadow-[0_2px_10px_rgba(28,33,39,0.03)]">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[#6E6A61] font-medium">Amigos Convidados</span>
                  <Users className="w-4 h-4 text-[#8C7A52]" />
                </div>
                <p className="font-mono tabular-nums text-2xl font-bold text-[#1C2127]">
                  {invitedTotalCount}
                </p>
              </div>

              <div className="bg-white border border-[#E2DACB] rounded-2xl p-5 space-y-2 shadow-[0_2px_10px_rgba(28,33,39,0.03)]">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[#6E6A61] font-medium">Comissão VIP</span>
                  <Crown className="w-4 h-4 text-[#9E7928]" />
                </div>
                <p className="font-mono tabular-nums text-2xl font-bold text-[#9E7928]">10%</p>
              </div>
            </div>
          </div>

          <div className="bg-[#FAF7F0] border border-[#E2DACB] rounded-2xl p-5 space-y-2">
            <p className="text-xs font-semibold text-[#8C7A52] uppercase tracking-wider">
              Como Funciona
            </p>
            <ol className="text-xs text-[#5A564E] space-y-1.5 list-decimal list-inside leading-relaxed">
              <li>Partilhe o seu link ou código {user.referralCode} com um amigo.</li>
              <li>O amigo cria conta na LWEI INVEST com o seu código aplicado.</li>
              <li>Sempre que ele ativar um plano VIP, 10% entra na sua carteira em tempo real.</li>
            </ol>
          </div>
        </div>
      </section>

      {/* Live 10% Commission Projection per VIP Plan */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#1C2127]">
              Tabela de Lucro por VIP Ativado (10%)
            </h2>
            <p className="text-xs text-[#6E6A61]">
              Valores calculados em tempo real a partir dos planos VIP disponíveis na base de dados.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('classes')}
            className="text-xs font-semibold text-[#8C7A52] hover:underline inline-flex items-center gap-1 cursor-pointer self-start sm:self-auto"
          >
            <span>Ver Classes VIP</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {sortedPlans.length === 0 ? (
          <div className="bg-white border border-[#E2DACB] rounded-2xl p-6 text-sm text-[#6E6A61]">
            A carregar tabela de planos VIP da base de dados...
          </div>
        ) : (
          <div className="bg-white border border-[#E2DACB] rounded-2xl overflow-hidden shadow-[0_2px_10px_rgba(28,33,39,0.03)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E2DACB] bg-[#FAF7F0] text-xs text-[#6E6A61]">
                  <tr>
                    <th className="py-3.5 px-4 font-medium">Classe</th>
                    <th className="py-3.5 px-4 font-medium">Plano VIP</th>
                    <th className="py-3.5 px-4 font-medium text-right">Valor do VIP</th>
                    <th className="py-3.5 px-4 font-medium text-right">O Seu Lucro (10%)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8D8]">
                  {sortedPlans.map((plan) => {
                    const bonusKz = Math.round(plan.investmentKz * 0.1 * 100) / 100;
                    return (
                      <tr key={plan.id} className="hover:bg-[#FAF7F0]/60">
                        <td className="py-3 px-4 text-xs text-[#6E6A61] whitespace-nowrap">
                          {plan.className}
                        </td>
                        <td className="py-3 px-4 font-semibold text-[#1C2127] whitespace-nowrap">
                          {plan.vipName}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-right text-[#1C2127] whitespace-nowrap">
                          {formatKz(plan.investmentKz)}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-right font-bold text-emerald-700 whitespace-nowrap">
                          +{formatKz(bonusKz)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Real-Time Invited Friends Table */}
      <section className="space-y-4">
        <div>
          <h2 className="font-display text-lg sm:text-xl font-bold text-[#1C2127]">
            Amigos Convidados ({referrals.length})
          </h2>
          <p className="text-xs text-[#6E6A61]">
            Lista sincronizada em tempo real com todos os amigos registados através do seu convite.
          </p>
        </div>

        <div className="bg-white border border-[#E2DACB] rounded-2xl overflow-hidden shadow-[0_2px_10px_rgba(28,33,39,0.03)]">
          {referrals.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#FAF7F0] border border-[#E2DACB] text-[#8C7A52] flex items-center justify-center mx-auto">
                <UserPlus className="w-5 h-5" />
              </div>
              <p className="text-sm font-semibold text-[#1C2127]">
                Ainda não tem amigos convidados registados
              </p>
              <p className="text-xs text-[#6E6A61] max-w-md mx-auto">
                Copie o seu link exclusivo ou partilhe pelo WhatsApp para começar a receber 10% de
                lucro em cada ativação VIP.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E2DACB] bg-[#FAF7F0] text-xs text-[#6E6A61]">
                  <tr>
                    <th className="py-3.5 px-4 font-medium">Amigo</th>
                    <th className="py-3.5 px-4 font-medium">Registo</th>
                    <th className="py-3.5 px-4 font-medium text-right">VIPs Ativados</th>
                    <th className="py-3.5 px-4 font-medium text-right">Capital VIP</th>
                    <th className="py-3.5 px-4 font-medium text-right">Lucro Recebido (10%)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8D8]">
                  {referrals.map((item) => (
                    <tr key={item.invitedUid} className="hover:bg-[#FAF7F0]/60">
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-[#1C2127] text-xs sm:text-sm">
                          {item.invitedName}
                        </p>
                        {item.invitedEmail && (
                          <p className="text-xs text-[#6E6A61]">{item.invitedEmail}</p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-[#6E6A61] whitespace-nowrap">
                        {formatDisplayDate(item.joinedAtIso)}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-right text-xs sm:text-sm text-[#1C2127] whitespace-nowrap">
                        {item.vipActivationsCount}
                        {item.lastVipName ? (
                          <span className="text-[11px] text-[#8C7A52] block">
                            Último: {item.lastVipName}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-right text-xs sm:text-sm text-[#1C2127] whitespace-nowrap">
                        {formatKz(item.totalInvestedKz)}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-right font-bold text-emerald-700 whitespace-nowrap">
                        +{formatKz(item.totalCommissionEarnedKz)}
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
};
