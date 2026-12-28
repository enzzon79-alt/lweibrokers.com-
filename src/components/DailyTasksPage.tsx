import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  CheckCircle2,
  Crown,
  Lock,
  Sparkles,
} from 'lucide-react';
import type { AppRoute, UserAccountPublic } from '../types/invest.ts';
import { computeClickGain, formatDisplayDate, formatKz } from '../utils/format.ts';

interface DailyTasksPageProps {
  user: UserAccountPublic;
  onTaskClick: () => Promise<{
    clickNumber: number;
    clickGainKz: number;
    cycleCompleted: boolean;
    creditedNowKz: number;
  }>;
  onNavigate: (route: AppRoute) => void;
  clicksRequired: number;
  durationDays?: number;
}

export const DailyTasksPage: React.FC<DailyTasksPageProps> = ({
  user,
  onTaskClick,
  onNavigate,
  clicksRequired,
  durationDays = 25,
}) => {
  const [spinning, setSpinning] = useState(false);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const activePlans = user.plans.filter((p) => p.status === 'ATIVO');
  const eligiblePlansToday = activePlans.filter(
    (p) => !p.countedDates.includes(user.dailyTasks.trustedLocalDate),
  );

  const totalDailyPotentialKz = activePlans.reduce((sum, p) => sum + p.dailyGainKz, 0);
  const perClickGainKz = computeClickGain(totalDailyPotentialKz, clicksRequired);

  const clicksDone = user.dailyTasks.clicksToday;
  const isCompletedToday =
    user.dailyTasks.completedToday || clicksDone >= clicksRequired;
  const hasActivePlans = activePlans.length > 0;
  const isButtonLocked = !hasActivePlans || isCompletedToday || spinning;

  const handleWheelClick = async () => {
    if (isButtonLocked) return;
    setError(null);
    setSuccessMsg(null);
    setSpinning(true);
    setRotationDeg((prev) => prev + 480);

    try {
      const result = await onTaskClick();
      await new Promise((resolve) => setTimeout(resolve, 650));

      if (result.cycleCompleted) {
        setSuccessMsg(
          `Ciclo ${clicksRequired}/${clicksRequired} concluído. O ganho diário de ${formatKz(
            result.creditedNowKz,
          )} foi creditado na sua carteira.`,
        );
      } else {
        setSuccessMsg(
          `Tarefa ${result.clickNumber}/${clicksRequired} concluída (+${formatKz(
            result.clickGainKz,
          )}). Conclua ${clicksRequired}/${clicksRequired} para receber o crédito completo na carteira.`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao executar a tarefa.');
    } finally {
      setSpinning(false);
    }
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E2DACB] pb-4">
        <div>
          <p className="text-xs font-semibold text-[#8C7A52] uppercase tracking-wider mb-1">
            Ciclo Diário
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1C2127]">
            TAREFAS DIÁRIAS
          </h1>
          <p className="text-sm text-[#6E6A61] mt-1">
            {formatDisplayDate(user.dailyTasks.trustedLocalDate)} · {clicksRequired} cliques por dia
          </p>
        </div>

        <div className="bg-white border border-[#E2DACB] rounded-xl px-4 py-2.5 text-right">
          <span className="text-xs text-[#6E6A61] block">Progresso</span>
          <span className="font-mono tabular-nums text-base font-bold text-[#1C2127]">
            TAREFAS CONCLUÍDAS: {clicksDone}/{clicksRequired}
          </span>
        </div>
      </div>

      {/* Primary Task Wheel placed directly at the top */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-center">
        <div className="lg:col-span-7 bg-white border border-[#E2DACB] rounded-3xl p-6 sm:p-10 flex flex-col items-center justify-center space-y-6 sm:space-y-8 shadow-[0_2px_12px_rgba(28,33,39,0.04)]">
          <div className="text-center space-y-2">
            <p className="font-mono tabular-nums text-lg sm:text-xl font-bold tracking-wide text-[#1C2127]">
              TAREFAS CONCLUÍDAS:{' '}
              <span className={isCompletedToday ? 'text-emerald-700' : 'text-[#DC2626]'}>
                {clicksDone}/{clicksRequired}
              </span>
            </p>
            <div className="flex items-center justify-center gap-2">
              {Array.from({ length: clicksRequired }, (_, idx) => idx + 1).map((step) => (
                <div
                  key={step}
                  className={`h-2 w-16 rounded-full transition-colors ${
                    clicksDone >= step ? 'bg-[#DC2626]' : 'bg-[#EFE8D8]'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="relative w-72 h-72 sm:w-88 sm:h-88 flex items-center justify-center select-none">
            <div className="absolute inset-0 rounded-full border-2 border-[#B5A379] bg-[#161B24] shadow-xl" />

            <motion.div
              animate={{ rotate: rotationDeg }}
              transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
              className="absolute inset-3 rounded-full border border-[#DC2626]/60 overflow-hidden"
              style={{
                background:
                  'conic-gradient(from 0deg, #991B1B 0deg 40deg, #161B24 40deg 80deg, #B91C1C 80deg 120deg, #161B24 120deg 160deg, #991B1B 160deg 200deg, #161B24 200deg 240deg, #DC2626 240deg 280deg, #161B24 280deg 320deg, #B91C1C 320deg 360deg)',
              }}
            >
              <div className="absolute inset-5 rounded-full border border-[#D4AF37]/60 bg-[#11161E]/85" />
              <div className="absolute inset-10 rounded-full border border-white/10" />
            </motion.div>

            <div
              className="absolute -top-1.5 left-1/2 -translate-x-1/2 z-20 w-0 h-0 border-l-[10px] border-l-transparent border-r-[10px] border-r-transparent border-t-[16px] border-t-[#B5A379]"
              aria-hidden="true"
            />

            <motion.button
              type="button"
              onClick={handleWheelClick}
              disabled={isButtonLocked}
              whileHover={!isButtonLocked ? { scale: 1.03 } : undefined}
              whileTap={!isButtonLocked ? { scale: 0.96 } : undefined}
              className={`relative z-20 w-44 h-44 sm:w-48 sm:h-48 rounded-full flex flex-col items-center justify-center text-center px-4 transition-all border-4 ${
                isCompletedToday
                  ? 'bg-[#161B24] border-emerald-500 text-emerald-300 cursor-not-allowed'
                  : !hasActivePlans
                    ? 'bg-[#2B2F36] border-[#6E6A61] text-zinc-300 cursor-not-allowed'
                    : 'bg-gradient-to-b from-[#EF4444] via-[#DC2626] to-[#991B1B] border-[#D4AF37] text-white cursor-pointer shadow-[0_0_40px_rgba(220,38,38,0.45)] hover:shadow-[0_0_55px_rgba(220,38,38,0.65)]'
              }`}
            >
              {isCompletedToday ? (
                <>
                  <Lock className="w-6 h-6 mb-1.5 text-emerald-400" />
                  <span className="font-display text-sm sm:text-base font-bold leading-tight">
                    CONCLUÍDO HOJE
                  </span>
                  <span className="text-[11px] text-emerald-200 mt-1">Regressa amanhã</span>
                </>
              ) : !hasActivePlans ? (
                <>
                  <Lock className="w-6 h-6 mb-1.5 text-zinc-400" />
                  <span className="font-display text-sm font-bold leading-tight">
                    SEM VIP ATIVO
                  </span>
                </>
              ) : (
                <>
                  <Sparkles className="w-5 h-5 mb-1.5 text-[#FDE68A]" />
                  <span className="font-display text-sm sm:text-base font-bold tracking-wide leading-tight">
                    {spinning ? 'A PROCESSAR...' : 'CLICAR PARA GANHAR'}
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-red-100 mt-1.5">
                    +{formatKz(perClickGainKz)} / clique
                  </span>
                </>
              )}
            </motion.button>
          </div>

          {error && (
            <div
              role="alert"
              className="w-full p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm text-red-900 flex items-center gap-3"
            >
              <AlertCircle className="w-5 h-5 shrink-0 text-[#DC2626]" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="w-full p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm text-emerald-900 flex items-center gap-3"
            >
              <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-700" />
              <span>{successMsg}</span>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white border border-[#E2DACB] rounded-2xl p-6 space-y-4 shadow-[0_2px_10px_rgba(28,33,39,0.03)]">
            <h2 className="font-display text-lg font-bold text-[#1C2127]">
              Resumo do Dia
            </h2>

            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between py-2 border-b border-[#EFE8D8]">
                <span className="text-[#6E6A61]">Planos VIP ativos</span>
                <span className="font-mono tabular-nums font-semibold text-[#1C2127]">
                  {activePlans.length}
                </span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-[#EFE8D8]">
                <span className="text-[#6E6A61]">Ganho por clique (1/{clicksRequired})</span>
                <span className="font-mono tabular-nums font-semibold text-[#1C2127]">
                  {formatKz(perClickGainKz)}
                </span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-[#EFE8D8]">
                <span className="text-[#6E6A61]">
                  Ganho diário completo ({clicksRequired}/{clicksRequired})
                </span>
                <span className="font-mono tabular-nums font-bold text-[#8C7A52]">
                  {formatKz(totalDailyPotentialKz)}
                </span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-[#EFE8D8]">
                <span className="text-[#6E6A61]">Acumulado hoje</span>
                <span className="font-mono tabular-nums font-semibold text-[#1C2127]">
                  {formatKz(
                    isCompletedToday
                      ? user.dailyTasks.creditedTodayGainKz
                      : user.dailyTasks.pendingTodayGainKz,
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-[#6E6A61]">Estado</span>
                <span
                  className={`font-mono text-xs font-semibold ${
                    isCompletedToday ? 'text-emerald-700' : 'text-[#8C7A52]'
                  }`}
                >
                  {isCompletedToday ? 'CREDITADO' : 'EM PROGRESSO'}
                </span>
              </div>
            </div>
          </div>

          {activePlans.length > 0 && (
            <div className="bg-white border border-[#E2DACB] rounded-2xl p-6 space-y-3 shadow-[0_2px_10px_rgba(28,33,39,0.03)]">
              <h3 className="font-display text-sm font-bold text-[#1C2127]">
                Planos Elegíveis ({eligiblePlansToday.length}/{activePlans.length})
              </h3>
              <ul className="space-y-2 text-xs">
                {activePlans.map((plan) => {
                  const alreadyCountedToday = plan.countedDates.includes(
                    user.dailyTasks.trustedLocalDate,
                  );
                  return (
                    <li
                      key={plan.instanceId}
                      className="flex items-center justify-between py-2 border-b border-[#EFE8D8] last:border-0"
                    >
                      <span className="text-[#1C2127]">
                        {plan.className} · {plan.vipName}
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-[#8C7A52]">
                        {formatKz(plan.dailyGainKz)}
                        {alreadyCountedToday ? ' (Concluído)' : ''}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </div>

      {!hasActivePlans && (
        <div className="bg-white border border-[#C9BC9C] rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-start gap-3.5">
            <AlertCircle className="w-6 h-6 text-[#8C7A52] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="font-display text-lg font-bold text-[#1C2127]">
                Nenhum plano VIP ativo
              </h2>
              <p className="text-sm text-[#6E6A61]">
                Selecione um plano numa das três Classes VIP para realizar as tarefas diárias.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('classes')}
            className="h-11 px-5 rounded-xl bg-[#B5A57D] hover:bg-[#A39268] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Crown className="w-4 h-4" />
            <span>Consultar Classes VIP</span>
          </button>
        </div>
      )}

      {/* Contextual Info placed below the task wheel */}
      <section className="bg-white border border-[#E2DACB] rounded-2xl grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#EFE8D8] shadow-[0_2px_10px_rgba(28,33,39,0.03)]">
        <div className="p-5 space-y-1">
          <p className="text-xs font-semibold text-[#8C7A52]">
            01. {clicksRequired} Cliques Diários
          </p>
          <p className="text-sm font-bold text-[#1C2127]">Validação na roda de rendimento</p>
          <p className="text-xs text-[#6E6A61] leading-relaxed">
            Cada clique regista 1/{clicksRequired} do ganho diário correspondente aos seus planos VIP ativos.
          </p>
        </div>
        <div className="p-5 space-y-1">
          <p className="text-xs font-semibold text-[#8C7A52]">
            02. Crédito ao {clicksRequired}/{clicksRequired}
          </p>
          <p className="text-sm font-bold text-[#1C2127]">Entrada automática na carteira</p>
          <p className="text-xs text-[#6E6A61] leading-relaxed">
            Ao concluir o último clique, o valor total do dia é transferido para o seu saldo em Kz.
          </p>
        </div>
        <div className="p-5 space-y-1">
          <p className="text-xs font-semibold text-[#8C7A52]">03. Renovação Diária</p>
          <p className="text-sm font-bold text-[#1C2127]">
            Ciclo sincronizado de {durationDays} dias ({durationDays * clicksRequired} tarefas)
          </p>
          <p className="text-xs text-[#6E6A61] leading-relaxed">
            Após completar as {clicksRequired} tarefas, o botão fica bloqueado até ao dia seguinte do calendário.
          </p>
        </div>
      </section>
    </div>
  );
};
