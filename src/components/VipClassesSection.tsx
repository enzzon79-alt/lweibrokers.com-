import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Crown,
  Database,
  Wallet,
  X,
} from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext.tsx';
import { getPlansForClass } from '../services/firestoreService.ts';
import type {
  UserAccountPublic,
  VipClassDefinition,
  VipClassId,
  VipPlanDefinition,
} from '../types/invest.ts';
import { computeClickGain, formatKz } from '../utils/format.ts';
import type { WalletModalMode } from './WalletActionModal.tsx';

interface VipClassesSectionProps {
  user: UserAccountPublic;
  selectedClassId: VipClassId | null;
  onSelectClass: (classId: VipClassId | null) => void;
  onActivatePlan: (planId: string) => Promise<void>;
  onOpenWalletModal: (mode: WalletModalMode, suggestedAmountKz?: number) => void;
  vipClasses: VipClassDefinition[];
  vipPlans: VipPlanDefinition[];
  minRechargeKz: number;
}

export const VipClassesSection: React.FC<VipClassesSectionProps> = ({
  user,
  selectedClassId,
  onSelectClass,
  onActivatePlan,
  onOpenWalletModal,
  vipClasses,
  vipPlans,
  minRechargeKz,
}) => {
  const { isAdmin, publishInitialCatalog, platformConfig } = useFirebase();
  const [confirmPlan, setConfirmPlan] = useState<VipPlanDefinition | null>(null);
  const [activating, setActivating] = useState(false);
  const [publishingCatalog, setPublishingCatalog] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const clicksRequired = platformConfig?.dailyTaskClicksRequired ?? 3;
  const selectedClass: VipClassDefinition | undefined = vipClasses.find(
    (c) => c.id === selectedClassId,
  );

  const classPlans = selectedClassId ? getPlansForClass(vipPlans, selectedClassId) : [];

  const handleConfirmActivation = async () => {
    if (!confirmPlan) return;
    setActivating(true);
    setFeedback(null);
    try {
      await onActivatePlan(confirmPlan.id);
      setFeedback({
        type: 'success',
        text: `Plano ${confirmPlan.className} · ${confirmPlan.vipName} ativado com sucesso.`,
      });
      setConfirmPlan(null);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Não foi possível ativar o plano VIP.',
      });
      setConfirmPlan(null);
    } finally {
      setActivating(false);
    }
  };

  const handleAdminPublish = async () => {
    setPublishingCatalog(true);
    setFeedback(null);
    try {
      await publishInitialCatalog();
      setFeedback({
        type: 'success',
        text: 'Classes VIP, planos e configurações publicados no Firestore com sucesso.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Não foi possível publicar o catálogo.',
      });
    } finally {
      setPublishingCatalog(false);
    }
  };

  if (selectedClass) {
    return (
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-[#E2DACB]">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                onSelectClass(null);
                setFeedback(null);
              }}
              className="inline-flex items-center gap-2 text-xs font-semibold text-[#8C7A52] hover:underline cursor-pointer mb-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Voltar às {vipClasses.length} Classes VIP</span>
            </button>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1C2127]">
              {selectedClass.title}
            </h2>
            <p className="text-sm text-[#6E6A61]">
              {selectedClass.subtitle} · {classPlans.length} planos disponíveis ·{' '}
              {classPlans[0]?.durationDays ?? 45} dias
            </p>
          </div>

          <div className="text-xs text-[#6E6A61] font-mono tabular-nums">
            Faixa de Capital:{' '}
            <span className="font-semibold text-[#8C7A52]">{selectedClass.rangeLabel}</span>
          </div>
        </div>

        <div className="bg-white border border-[#E2DACB] rounded-2xl grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#EFE8D8] shadow-[0_2px_10px_rgba(28,33,39,0.03)]">
          <div className="p-5 space-y-1">
            <span className="text-xs text-[#6E6A61] block">Planos nesta Classe</span>
            <span className="font-mono tabular-nums text-base font-bold text-[#1C2127]">
              {classPlans.length} planos
              {classPlans.length > 0
                ? ` (${classPlans[0]?.vipName} a ${classPlans[classPlans.length - 1]?.vipName})`
                : ''}
            </span>
          </div>
          <div className="p-5 space-y-1">
            <span className="text-xs text-[#6E6A61] block">Rendimento Diário</span>
            <span className="font-mono tabular-nums text-base font-bold text-[#8C7A52]">
              {formatKz(classPlans[0]?.dailyGainKz ?? 0)} a{' '}
              {formatKz(classPlans[classPlans.length - 1]?.dailyGainKz ?? 0)} / dia
            </span>
          </div>
          <div className="p-5 space-y-1">
            <span className="text-xs text-[#6E6A61] block">
              Retorno em {classPlans[0]?.durationDays ?? 45} Dias
            </span>
            <span className="font-mono tabular-nums text-base font-bold text-emerald-700">
              {formatKz(classPlans[0]?.total45DaysKz ?? 0)} a{' '}
              {formatKz(classPlans[classPlans.length - 1]?.total45DaysKz ?? 0)}
            </span>
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            className={`p-4 rounded-xl border text-sm flex items-center justify-between gap-4 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-xs underline shrink-0 cursor-pointer"
            >
              Fechar
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {classPlans.map((plan) => {
            const activeCount = user.plans.filter(
              (p) => p.planId === plan.id && p.status === 'ATIVO',
            ).length;
            const perClickGain = computeClickGain(plan.dailyGainKz, clicksRequired);

            return (
              <article
                key={plan.id}
                className="bg-white border border-[#E2DACB] hover:border-[#B5A379] rounded-2xl p-6 flex flex-col justify-between gap-6 transition-colors shadow-[0_2px_10px_rgba(28,33,39,0.03)]"
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-[#8C7A52] font-semibold">{plan.className}</p>
                      <h3 className="font-display text-2xl font-bold text-[#1C2127] mt-0.5">
                        {plan.vipName}
                      </h3>
                    </div>
                    {activeCount > 0 && (
                      <span className="text-xs font-mono font-semibold text-emerald-700">
                        {activeCount} ativo{activeCount > 1 ? 's' : ''}
                      </span>
                    )}
                  </div>

                  <div className="space-y-2.5 pt-3 border-t border-[#EFE8D8] text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#6E6A61]">Investimento</span>
                      <span className="font-mono tabular-nums font-semibold text-[#1C2127]">
                        {formatKz(plan.investmentKz)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#6E6A61]">Ganho diário</span>
                      <span className="font-mono tabular-nums font-semibold text-[#8C7A52]">
                        {formatKz(plan.dailyGainKz)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#6E6A61]">Ganho por clique (1/{clicksRequired})</span>
                      <span className="font-mono tabular-nums text-[#1C2127]">
                        {formatKz(perClickGain)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#6E6A61]">Total em {plan.durationDays} dias</span>
                      <span className="font-mono tabular-nums font-bold text-emerald-700">
                        {formatKz(plan.total45DaysKz)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#6E6A61]">Duração</span>
                      <span className="font-mono tabular-nums text-[#1C2127]">
                        {plan.durationDays} dias
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setConfirmPlan(plan)}
                  className="w-full h-11 bg-[#B5A57D] hover:bg-[#A39268] text-white text-xs sm:text-sm font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>ESCOLHER ESTE VIP</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </article>
            );
          })}
        </div>

        {/* Confirmation Modal */}
        {confirmPlan && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-vip-title"
          >
            <div className="w-full max-w-md bg-white border border-[#E2DACB] rounded-2xl p-6 space-y-5 shadow-2xl">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs text-[#8C7A52] font-semibold">{confirmPlan.className}</p>
                  <h3 id="confirm-vip-title" className="font-display text-xl font-bold text-[#1C2127]">
                    Confirmar — {confirmPlan.vipName}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmPlan(null)}
                  className="text-[#6E6A61] hover:text-[#1C2127] p-1 cursor-pointer"
                  aria-label="Cancelar"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="rounded-xl bg-[#FAF7F0] border border-[#E2DACB] p-4 space-y-2.5 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-[#6E6A61]">Plano</span>
                  <span className="font-semibold text-[#1C2127]">
                    {confirmPlan.className} · {confirmPlan.vipName}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#6E6A61]">Investimento</span>
                  <span className="font-mono tabular-nums font-semibold text-[#1C2127]">
                    {formatKz(confirmPlan.investmentKz)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#6E6A61]">Ganho diário</span>
                  <span className="font-mono tabular-nums font-semibold text-[#8C7A52]">
                    {formatKz(confirmPlan.dailyGainKz)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#6E6A61]">Ganho por clique</span>
                  <span className="font-mono tabular-nums text-[#1C2127]">
                    {formatKz(computeClickGain(confirmPlan.dailyGainKz, clicksRequired))}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#6E6A61]">Projeção {confirmPlan.durationDays} dias</span>
                  <span className="font-mono tabular-nums font-bold text-emerald-700">
                    {formatKz(confirmPlan.total45DaysKz)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#6E6A61]">Duração</span>
                  <span className="font-mono tabular-nums text-[#1C2127]">
                    {confirmPlan.durationDays} dias (inicia hoje)
                  </span>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-[#E2DACB]">
                  <span className="text-[#6E6A61]">Seu saldo atual</span>
                  <span
                    className={`font-mono tabular-nums font-semibold ${
                      user.walletAvailableKz >= confirmPlan.investmentKz
                        ? 'text-emerald-700'
                        : 'text-[#DC2626]'
                    }`}
                  >
                    {formatKz(user.walletAvailableKz)}
                  </span>
                </div>
              </div>

              {user.walletAvailableKz < confirmPlan.investmentKz ? (
                <div className="space-y-3">
                  <p className="text-xs text-[#991B1B] bg-red-50 border border-red-200 rounded-xl p-3">
                    Saldo insuficiente. Faltam{' '}
                    <strong className="font-mono">
                      {formatKz(confirmPlan.investmentKz - user.walletAvailableKz)}
                    </strong>{' '}
                    para ativar este plano.
                  </p>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setConfirmPlan(null)}
                      className="flex-1 h-11 rounded-xl border border-[#C9BC9C] text-sm font-semibold text-[#8C7A52] hover:bg-[#FAF7F0] cursor-pointer"
                    >
                      Fechar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const missing = Math.ceil(
                          confirmPlan.investmentKz - user.walletAvailableKz,
                        );
                        setConfirmPlan(null);
                        onOpenWalletModal('recharge', Math.max(minRechargeKz, missing));
                      }}
                      className="flex-1 h-11 rounded-xl bg-[#B5A57D] hover:bg-[#A39268] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Wallet className="w-4 h-4" />
                      <span>Recarregar</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setConfirmPlan(null)}
                    disabled={activating}
                    className="flex-1 h-11 rounded-xl border border-[#C9BC9C] text-sm font-semibold text-[#8C7A52] hover:bg-[#FAF7F0] transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmActivation}
                    disabled={activating}
                    className="flex-1 h-11 rounded-xl bg-[#B5A57D] hover:bg-[#A39268] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
                  >
                    {activating ? 'A ativar...' : 'Confirmar'}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="space-y-6">
      <div className="border-b border-[#E2DACB] pb-4">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1C2127]">
          Classes VIP
        </h1>
        <p className="text-sm text-[#6E6A61] mt-1">
          Selecione uma classe para consultar os planos disponíveis em tempo real.
        </p>
      </div>

      {feedback && (
        <div
          role="status"
          className={`p-4 rounded-xl border text-sm flex items-center justify-between gap-4 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs underline shrink-0 cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}

      {vipClasses.length === 0 ? (
        <div className="bg-white border border-[#E2DACB] rounded-2xl p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#FAF7F0] border border-[#C9BC9C] text-[#8C7A52] flex items-center justify-center mx-auto">
            <Database className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="font-display text-lg font-bold text-[#1C2127]">
              Catálogo ainda não publicado na base de dados
            </h2>
            <p className="text-xs sm:text-sm text-[#6E6A61]">
              As classes e planos VIP são carregados diretamente do Firestore em tempo real.
              {isAdmin
                ? ' Clique abaixo para publicar as 3 Classes VIP e os 14 planos iniciais.'
                : ' Aguarde que a administração publique os planos disponíveis.'}
            </p>
          </div>
          {isAdmin && (
            <button
              type="button"
              disabled={publishingCatalog}
              onClick={() => void handleAdminPublish()}
              className="h-11 px-6 rounded-xl bg-[#B5A57D] hover:bg-[#A39268] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Database className="w-4 h-4" />
              <span>
                {publishingCatalog
                  ? 'A publicar no Firestore...'
                  : 'Publicar Catálogo VIP no Firestore'}
              </span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {vipClasses.map((cls) => {
            const imgErr = failedImages[cls.id];
            const activeInClass = user.plans.filter(
              (p) => p.classId === cls.id && p.status === 'ATIVO',
            ).length;

            return (
              <article
                key={cls.id}
                className="group bg-white border border-[#E2DACB] hover:border-[#B5A379] rounded-2xl overflow-hidden flex flex-col justify-between transition-colors shadow-[0_2px_10px_rgba(28,33,39,0.03)]"
              >
                <div>
                  <div className="relative aspect-[4/3] bg-[#161B24] overflow-hidden border-b border-[#E2DACB]">
                    {!imgErr ? (
                      <img
                        src={cls.imagePath}
                        alt={cls.title}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({
                            ...prev,
                            [cls.id]: true,
                          }))
                        }
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-[#2B261C] via-[#161B24] to-[#3B181A] flex items-center justify-center">
                        <Crown className="w-10 h-10 text-[#D4AF37]" />
                      </div>
                    )}
                  </div>

                  <div className="p-6 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-semibold text-[#8C7A52]">
                        {cls.rangeLabel}
                      </span>
                      {activeInClass > 0 && (
                        <span className="font-mono font-semibold text-emerald-700">
                          {activeInClass} ativo{activeInClass > 1 ? 's' : ''}
                        </span>
                      )}
                    </div>

                    <h3 className="font-display text-xl font-bold text-[#1C2127]">{cls.title}</h3>
                    <p className="text-sm text-[#6E6A61] leading-relaxed">{cls.subtitle}</p>
                  </div>
                </div>

                <div className="px-6 pb-6">
                  <button
                    type="button"
                    onClick={() => onSelectClass(cls.id)}
                    className="w-full h-11 bg-[#B5A57D] hover:bg-[#A39268] text-white text-xs sm:text-sm font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <span>VER PLANOS VIP</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
