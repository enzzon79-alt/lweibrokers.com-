import { useEffect, useRef, useState } from 'react';
import { AdminPanel } from './components/AdminPanel.tsx';
import { AppShell } from './components/AppShell.tsx';
import { AuthScreen } from './components/AuthScreen.tsx';
import { DailyTasksPage } from './components/DailyTasksPage.tsx';
import { DashboardPage } from './components/DashboardPage.tsx';
import { HistoryPage } from './components/HistoryPage.tsx';
import { InviteFriendsPage } from './components/InviteFriendsPage.tsx';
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
    isAdmin,
    profileLoading,
    userAccount,
    walletRequests,
    referrals,
    platformConfig,
    vipClasses,
    vipPlans,
    logout,
    rechargeWallet,
    withdrawWallet,
    activateVipPlan,
    performDailyTaskClick,
  } = useFirebase();

  const [activeRoute, setActiveRoute] = useState<AppRoute>('carteira');
  const [selectedClassId, setSelectedClassId] = useState<VipClassId | null>(null);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [walletModal, setWalletModal] = useState<{
    mode: WalletModalMode;
    suggestedAmountKz?: number;
  } | null>(null);

  const prevUidRef = useRef<string | null>(null);
  const adminAutoRoutedUidRef = useRef<string | null>(null);

  useEffect(() => {
    const nextUid = firebaseUser?.uid ?? null;
    if (!prevUidRef.current && nextUid) {
      setSelectedClassId(null);
      setAdminModalOpen(false);
      if (isAdmin) {
        adminAutoRoutedUidRef.current = nextUid;
        setActiveRoute('admin');
      } else {
        setActiveRoute('carteira');
      }
    } else if (nextUid && isAdmin && adminAutoRoutedUidRef.current !== nextUid) {
      adminAutoRoutedUidRef.current = nextUid;
      setAdminModalOpen(false);
      setActiveRoute('admin');
    }

    if (!nextUid) {
      adminAutoRoutedUidRef.current = null;
    }
    prevUidRef.current = nextUid;
  }, [firebaseUser?.uid, isAdmin]);

  const handleNavigate = (route: AppRoute) => {
    setActiveRoute(route);
    if (route !== 'classes') {
      setSelectedClassId(null);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = async () => {
    await logout().catch(() => undefined);
    setActiveRoute('carteira');
    setSelectedClassId(null);
  };

  if (!authReady || (firebaseUser && (profileLoading || !userAccount))) {
    return (
      <div className="min-h-screen lwei-canvas text-[#1C2127] flex flex-col items-center justify-center gap-3">
        <span
          className="text-2xl font-bold tracking-tight text-[#9E7928]"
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
      isAdmin={isAdmin}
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
          durationDays={platformConfig?.planDurationDays ?? 25}
        />
      )}

      {activeRoute === 'carteira' && (
        <WalletPage
          user={userAccount}
          walletRequests={walletRequests}
          onNavigate={handleNavigate}
          onOpenWalletModal={(mode, suggestedAmountKz) =>
            setWalletModal({ mode, suggestedAmountKz })
          }
          minRechargeKz={platformConfig?.minRechargeKz ?? 500}
          minWithdrawKz={platformConfig?.minWithdrawKz ?? 700}
          withdrawFeeRate={platformConfig?.withdrawFeeRate ?? 0.15}
        />
      )}

      {activeRoute === 'convidar' && (
        <InviteFriendsPage
          user={userAccount}
          referrals={referrals}
          vipPlans={vipPlans}
          onNavigate={handleNavigate}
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
