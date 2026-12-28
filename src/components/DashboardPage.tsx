import React from 'react';
import { ArrowRight, Crown } from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext.tsx';
import { INITIAL_PLATFORM_CONFIG } from '../services/adminSeedTemplate.ts';
import type { AppRoute, UserAccountPublic } from '../types/invest.ts';

interface DashboardPageProps {
  user: UserAccountPublic;
  onNavigate: (route: AppRoute) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({ onNavigate }) => {
  const { platformConfig } = useFirebase();
  const howItWorksSteps =
    platformConfig?.howItWorksSteps && platformConfig.howItWorksSteps.length > 0
      ? platformConfig.howItWorksSteps
      : (INITIAL_PLATFORM_CONFIG.howItWorksSteps ?? []);

  return (
    <section className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[#8C7A52] uppercase tracking-[0.12em]">
            Apresentação da Plataforma
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1C2127] mt-1">
            Como funciona a LWEI INVEST
          </h1>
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
            <h2 className="font-display text-lg font-bold text-[#1C2127]">{step.title}</h2>
            <p className="text-sm text-[#6E6A61] leading-relaxed">
              {step.description || step.body}
            </p>
          </div>
        ))}
      </div>

      <div className="pt-2 flex justify-center">
        <button
          type="button"
          onClick={() => onNavigate('classes')}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-xl bg-[#161B24] hover:bg-[#232A38] text-[#FAF7F0] text-sm font-semibold shadow-sm transition-colors cursor-pointer"
        >
          <Crown className="w-4 h-4 text-[#D2C29B]" />
          <span>Ir para Classes</span>
          <ArrowRight className="w-4 h-4 text-[#D2C29B]" />
        </button>
      </div>
    </section>
  );
};
