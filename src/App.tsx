import { useState } from 'react';
import { AdminPanel } from './components/AdminPanel.tsx';
import { AppShell } from './components/AppShell.tsx';
import { AuthScreen } from './components/AuthScreen.tsx';
import { DailyTasksPage } from './components/DailyTasksPage.tsx';
import { DashboardPage } from './components/DashboardPage.tsx';
import { HistoryPage } from './components/HistoryPage.tsx';
import { ProfilePage } from './components/ProfilePage.tsx';
import { VipClassesSection } from './components/VipClassesSection.tsx';
import {
  WalletActionModal,
  type WalletModalMode,
} from './components/WalletActionModal.tsx';
import { WalletPage } from './components/WalletPage.tsx';
import { useFirebase } from './contexts/FirebaseContext.tsx';
import type { AppRoute, VipClassId } from './types/invest.ts';

export default function App() {
  const {
    authReady,
    firebaseUser,
    profileLoading,
    userAccount,
    platformConfig,
    vipClasses,
    vipPlans,
    logout,
    rechargeWallet,
    withdrawWallet,
    activateVipPlan,
    performDailyTaskClick,
  } = useFirebase();

  const [activeRoute, setActiveRoute] = useState<AppRoute>('inicio');
  const [selectedClassId, setSelectedClassId] = useState<VipClassId | null>(null);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [walletModal, setWalletModal] = useState<{
    mode: WalletModalMode;
    suggestedAmountKz?: number;
  } | null>(null);

  const handleNavigate = (route: AppRoute) => {
    setActiveRoute(route);
    if (route !== 'classes') {
      setSelectedClassId(null);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = async () => {
    await logout().catch(() => undefined);
    setActiveRoute('inicio');
    setSelectedClassId(null);
  };

  if (!authReady || (firebaseUser && (profileLoading || !userAccount))) {
    return (
      <div className="min-h-screen lwei-canvas text-[#1C2127] flex flex-col items-center justify-center gap-3">
        <span
          className="text-2xl font-bold tracking-tight"
          style={{ fontFamily: 'var(--font-serif)' }}
        >
          LWEI INVEST
        </span>
        <p className="text-xs text-[#6E6A61]">A sincronizar base de dados em tempo real...</p>
      </div>
    );
  }

  if (!firebaseUser || !userAccount) {
    return (
      <>
        <AuthScreen onOpenAdminModal={() => setAdminModalOpen(true)} />
        {adminModalOpen && (
          <AdminPanel isModal onCloseModal={() => setAdminModalOpen(false)} />
        )}
      </>
    );
  }

  return (
    <AppShell
      user={userAccount}
      activeRoute={activeRoute}
      onNavigate={handleNavigate}
      onLogout={() => void handleLogout()}
    >
      {activeRoute === 'inicio' && (
        <DashboardPage user={userAccount} onNavigate={handleNavigate} />
      )}

      {activeRoute === 'classes' && (
        <VipClassesSection
          user={userAccount}
          selectedClassId={selectedClassId}
          onSelectClass={setSelectedClassId}
          onActivatePlan={activateVipPlan}
          onOpenWalletModal={(mode, suggestedAmountKz) =>
            setWalletModal({ mode, suggestedAmountKz })
          }
          vipClasses={vipClasses}
          vipPlans={vipPlans}
          minRechargeKz={platformConfig?.minRechargeKz ?? 500}
        />
      )}

      {activeRoute === 'tarefas' && (
        <DailyTasksPage
          user={userAccount}
          onTaskClick={performDailyTaskClick}
          onNavigate={handleNavigate}
          clicksRequired={
            platformConfig?.dailyTaskClicksRequired ?? userAccount.dailyTasks.maxClicks ?? 3
          }
        />
      )}

      {activeRoute === 'carteira' && (
        <WalletPage
          user={userAccount}
          onNavigate={handleNavigate}
          onOpenWalletModal={(mode, suggestedAmountKz) =>
            setWalletModal({ mode, suggestedAmountKz })
          }
          minRechargeKz={platformConfig?.minRechargeKz ?? 500}
          minWithdrawKz={platformConfig?.minWithdrawKz ?? 700}
          withdrawFeeRate={platformConfig?.withdrawFeeRate ?? 0.15}
        />
      )}

      {activeRoute === 'historico' && (
        <HistoryPage user={userAccount} onNavigate={handleNavigate} />
      )}

      {activeRoute === 'perfil' && (
        <ProfilePage
          user={userAccount}
          onNavigate={handleNavigate}
          onLogout={() => void handleLogout()}
        />
      )}

      {activeRoute === 'admin' && <AdminPanel />}

      {walletModal && (
        <WalletActionModal
          mode={walletModal.mode}
          availableKz={userAccount.walletAvailableKz}
          suggestedAmountKz={walletModal.suggestedAmountKz}
          onClose={() => setWalletModal(null)}
          onRecharge={rechargeWallet}
          onWithdraw={withdrawWallet}
          minRechargeKz={platformConfig?.minRechargeKz ?? 500}
          minWithdrawKz={platformConfig?.minWithdrawKz ?? 700}
          withdrawFeeRate={platformConfig?.withdrawFeeRate ?? 0.15}
        />
      )}
    </AppShell>
  );
}
