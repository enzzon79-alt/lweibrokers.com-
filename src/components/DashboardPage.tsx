import React from 'react';
import { ArrowRight, Crown } from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext.tsx';
import type { AppRoute, UserAccountPublic } from '../types/invest.ts';
import {
  computePlanMetrics,
  formatDisplayDate,
  formatKz,
  formatPercent,
} from '../utils/format.ts';
import { LweiLogo } from './LweiLogo.tsx';

interface DashboardPageProps {
  user: UserAccountPublic;
  onNavigate: (route: AppRoute) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  user,
  onNavigate,
}) => {
  const { platformConfig } = useFirebase();
  const completedPlans = user.plans.filter((p) => p.status === 'CONCLUIDO');
  const howItWorksSteps = platformConfig?.howItWorksSteps ?? [];
  const platformPillars = platformConfig?.platformPillars ?? [];
  const durationDays = platformConfig?.planDurationDays ?? 25;
  const clicksRequired = platformConfig?.dailyTaskClicksRequired ?? 3;

  return (
    <div className="space-y-12">
      {/* 1. Official LWEI INVEST Logo Presentation Backdrop */}
      <section className="relative bg-gradient-to-br from-[#FAF7F0] via-[#F4ECDC] to-[#E9DEC5] border border-[#D8CCB1] rounded-3xl overflow-hidden shadow-[0_10px_30px_rgba(28,33,39,0.06)] py-9 px-6 sm:py-12 sm:px-10">
        <svg
          aria-hidden="true"
          viewBox="0 0 800 320"
          className="pointer-events-none absolute inset-0 w-full h-full opacity-[0.14]"
          preserveAspectRatio="xMidYMid slice"
        >
          <defs>
            <linearGradient id="lwei-banner-gold" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#C8B68B" />
              <stop offset="100%" stopColor="#8C7A52" />
            </linearGradient>
          </defs>
          <path
            d="M520 300C655 250 690 115 595 10C725 85 745 245 595 312C565 325 538 316 520 300Z"
            fill="url(#lwei-banner-gold)"
          />
          <path
            d="M380 300C515 250 550 115 455 10C585 85 605 245 455 312C425 325 398 316 380 300Z"
            fill="url(#lwei-banner-gold)"
          />
          <path
            d="M240 300C375 250 410 115 315 10C445 85 465 245 315 312C285 325 258 316 240 300Z"
            fill="url(#lwei-banner-gold)"
          />
        </svg>

        <div
          className="pointer-events-none absolute inset-4 rounded-2xl border border-[#C9BC9C]/55"
          aria-hidden="true"
        />

        <div className="relative z-10 flex flex-col items-center text-center gap-4">
          <LweiLogo tone="dark" />
          <div className="w-16 h-px bg-[#B5A57D]/70" />
          <div className="space-y-1">
            <p
              className="text-base sm:text-lg font-bold tracking-[0.18em] text-[#9E7928]"
              style={{ fontFamily: 'var(--font-serif)' }}
            >
              {platformConfig?.brandName ?? 'LWEI INVEST'}
            </p>
            <p className="text-xs text-[#6E6A61]">
              {platformConfig?.domainLabel ?? 'invest.lweibrokers.com · Kwanza (Kz)'}
            </p>
          </div>
        </div>
      </section>

      {/* 2. How the Platform Works (from Firestore platform_config/settings) */}
      {howItWorksSteps.length > 0 && (
        <section className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[#8C7A52] uppercase tracking-[0.12em]">
                Apresentação da Plataforma
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1C2127] mt-1">
                Como funciona a LWEI INVEST
              </h2>
            </div>
            <p className="text-sm text-[#6E6A61] max-w-md">
              Uma estrutura simples e disciplinada para iniciar, acompanhar e concluir cada plano VIP.
            </p>
          </div>

          <div className="bg-white border border-[#E2DACB] rounded-2xl overflow-hidden shadow-[0_2px_10px_rgba(28,33,39,0.03)] grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-[#EFE8D8]">
            {howItWorksSteps.map((step) => (
              <div key={step.index} className="p-6 space-y-3">
                <span className="font-mono text-sm font-bold text-[#8C7A52] block">
                  {step.index}
                </span>
                <h3 className="font-display text-lg font-bold text-[#1C2127]">{step.title}</h3>
                <p className="text-sm text-[#6E6A61] leading-relaxed">
                  {step.description || step.body}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 3. Institutional Pillars & Platform Structure (from Firestore) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-5 bg-[#161B24] text-white rounded-2xl p-7 sm:p-8 border border-[#2A313E] flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <p className="text-xs font-semibold text-[#D2C29B] uppercase tracking-[0.12em]">
              LWEI SDVM, S.A.
            </p>
            <h2
              className="text-2xl sm:text-3xl font-semibold text-[#FAF7F0] leading-tight"
              style={{ fontFamily: 'var(--font-serif)', textWrap: 'balance' }}
            >
              Rigor financeiro com acesso direto em qualquer dispositivo.
            </h2>
            <p className="text-sm text-zinc-300 leading-relaxed">
              Todas as categorias foram desenhadas para oferecer visibilidade imediata sobre o
              capital aplicado, o retorno diário e a evolução completa ao longo de {durationDays}{' '}
              dias.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-5 border-t border-white/10">
            <div>
              <span className="font-mono tabular-nums text-lg font-bold text-[#D2C29B] block">
                30% ao dia
              </span>
              <span className="text-xs text-zinc-400">
                {clicksRequired} tarefas/dia · 10% por tarefa
              </span>
            </div>
            <div>
              <span className="font-mono tabular-nums text-lg font-bold text-white block">
                {durationDays * 30}% / {durationDays}d
              </span>
              <span className="text-xs text-zinc-400">
                Acumulado ({durationDays * clicksRequired} tarefas)
              </span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-[#E2DACB] rounded-2xl divide-y divide-[#EFE8D8] shadow-[0_2px_10px_rgba(28,33,39,0.03)] flex flex-col justify-between">
          {platformPillars.length > 0 ? (
            platformPillars.map((pillar) => (
              <div key={pillar.title} className="p-6 space-y-1.5">
                <p className="text-xs font-semibold text-[#8C7A52]">{pillar.label}</p>
                <h3 className="font-display text-lg font-bold text-[#1C2127]">{pillar.title}</h3>
                <p className="text-sm text-[#6E6A61] leading-relaxed">{pillar.body}</p>
              </div>
            ))
          ) : (
            <div className="p-6 text-sm text-[#6E6A61]">
              As diretrizes da plataforma estão a ser sincronizadas a partir da base de dados.
            </div>
          )}
        </div>
      </section>

      {/* 4. Active Plans & 25-Day Progress (when user has plans) */}
      {user.plans.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#1C2127]">
              Os Seus Planos em Curso · Ciclo de {durationDays} Dias
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('classes')}
              className="text-xs font-semibold text-[#8C7A52] hover:underline whitespace-nowrap cursor-pointer"
            >
              Ativar novo plano
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {user.plans.map((plan) => {
              const metrics = computePlanMetrics(plan, user.dailyTasks.trustedLocalDate);
              return (
                <article
                  key={plan.instanceId}
                  className="bg-white border border-[#E2DACB] rounded-2xl p-5 space-y-4 shadow-[0_2px_10px_rgba(28,33,39,0.03)]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-[#8C7A52] font-semibold">
                        {plan.className} · Início {formatDisplayDate(plan.activatedLocalDate)}
                      </p>
                      <h3 className="font-display text-lg font-bold text-[#1C2127] mt-0.5">
                        {plan.vipName} — {formatKz(plan.investmentKz)}
                      </h3>
                    </div>
                    <span
                      className={`text-xs font-mono font-semibold ${
                        metrics.isCompleted ? 'text-emerald-700' : 'text-[#8C7A52]'
                      }`}
                    >
                      {metrics.isCompleted ? 'CONCLUÍDO' : 'ATIVO'}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-3 text-xs pt-1">
                    <div>
                      <span className="text-[#6E6A61] block">Ganho diário</span>
                      <span className="font-mono tabular-nums font-semibold text-[#1C2127]">
                        {formatKz(plan.dailyGainKz)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#6E6A61] block">Acumulado</span>
                      <span className="font-mono tabular-nums font-semibold text-emerald-700">
                        {formatKz(plan.accumulatedGainKz)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#6E6A61] block">Dias restantes</span>
                      <span className="font-mono tabular-nums font-semibold text-[#1C2127]">
                        {metrics.daysRemaining} / {plan.durationDays || durationDays}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#6E6A61]">
                        Progresso ({metrics.daysElapsed} de {plan.durationDays || durationDays} dias)
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-[#8C7A52]">
                        {formatPercent(metrics.progressPercent)}
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[#EFE8D8] overflow-hidden">
                      <div
                        className={`h-full transition-all duration-500 ${
                          metrics.isCompleted ? 'bg-emerald-600' : 'bg-[#B5A57D]'
                        }`}
                        style={{ width: `${Math.min(100, metrics.progressPercent)}%` }}
                      />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {completedPlans.length > 0 && (
            <p className="text-xs text-[#6E6A61]">
              Planos concluídos ({completedPlans.length}) encerram automaticamente ao{' '}
              {durationDays}.º dia.
            </p>
          )}
        </section>
      )}

      {/* Bottom Action: Navigate to VIP Classes */}
      <section className="pt-2 flex justify-center">
        <button
          type="button"
          onClick={() => onNavigate('classes')}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-xl bg-[#161B24] hover:bg-[#232A38] text-[#FAF7F0] text-sm font-semibold shadow-sm transition-colors cursor-pointer"
        >
          <Crown className="w-4 h-4 text-[#D2C29B]" />
          <span>Ir para Classes</span>
          <ArrowRight className="w-4 h-4 text-[#D2C29B]" />
        </button>
      </section>
    </div>
  );
};
