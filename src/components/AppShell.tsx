import React, { useState } from 'react';
import {
  Clock,
  Crown,
  Disc,
  Home,
  LogOut,
  Menu,
  ShieldCheck,
  User,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import type { AppRoute, UserAccountPublic } from '../types/invest.ts';
import { formatKz } from '../utils/format.ts';
import { LweiLogo } from './LweiLogo.tsx';

interface AppShellProps {
  user: UserAccountPublic;
  isAdmin?: boolean;
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  user,
  isAdmin = false,
  activeRoute,
  onNavigate,
  onLogout,
  children,
}) => {
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const navItems: Array<{ id: AppRoute; label: string; icon: React.ReactNode }> = [
    { id: 'inicio', label: 'Início', icon: <Home className="w-4 h-4" /> },
    { id: 'classes', label: 'Classes VIP', icon: <Crown className="w-4 h-4" /> },
    { id: 'tarefas', label: 'Tarefas', icon: <Disc className="w-4 h-4" /> },
    { id: 'carteira', label: 'Carteira', icon: <Wallet className="w-4 h-4" /> },
    { id: 'convidar', label: 'Convidar', icon: <UserPlus className="w-4 h-4" /> },
    { id: 'historico', label: 'Histórico', icon: <Clock className="w-4 h-4" /> },
    { id: 'perfil', label: 'Perfil', icon: <User className="w-4 h-4" /> },
  ];

  const handleNav = (route: AppRoute) => {
    onNavigate(route);
    setMobileDrawerOpen(false);
  };

  return (
    <div className="min-h-screen lwei-canvas text-[#1C2127] flex flex-col">
      {/* Sleek Horizontal Top Bar */}
      <header className="sticky top-0 z-30 h-16 border-b border-[#E2DACB] bg-[#FAF7F0]/95 backdrop-blur-sm">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={() => handleNav('inicio')}
            className="whitespace-nowrap shrink-0 cursor-pointer text-left"
          >
            <LweiLogo compact tone="dark" />
          </button>

          <nav
            className="hidden lg:flex items-center gap-6 text-sm"
            aria-label="Navegação principal"
          >
            {navItems.map((item) => {
              const isActive = activeRoute === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.id)}
                  className={`py-1 font-medium whitespace-nowrap shrink-0 transition-colors border-b-2 cursor-pointer ${
                    isActive
                      ? 'text-[#1C2127] border-[#B5A57D] font-semibold'
                      : 'text-[#6E6A61] border-transparent hover:text-[#1C2127]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            {isAdmin && (
              <button
                type="button"
                onClick={() => handleNav('admin')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activeRoute === 'admin'
                    ? 'bg-[#161B24] text-[#D2C29B]'
                    : 'bg-white border border-[#B5A379] text-[#1C2127] hover:bg-[#FAF7F0]'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#8C7A52]" />
                <span>Painel Adm</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => handleNav('carteira')}
              className="hidden sm:inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-white border border-[#E2DACB] hover:border-[#B5A379] text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span className="text-[#6E6A61]">Saldo</span>
              <span className="font-mono tabular-nums font-bold text-[#8C7A52]">
                {formatKz(user.walletAvailableKz)}
              </span>
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-[#6E6A61] hover:text-[#991B1B] hover:bg-red-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sair</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-xl border border-[#E2DACB] bg-white text-[#1C2127] cursor-pointer"
              aria-label="Abrir menu"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-9 pb-24 lg:pb-12">
        {user.accountStatus === 'SUSPENSO' && (
          <div
            role="alert"
            className="mb-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs sm:text-sm text-red-900"
          >
            <strong>Conta suspensa pela administração:</strong> Depósitos, saques, ativações VIP e
            tarefas diárias encontram-se temporariamente bloqueados.
          </div>
        )}
        {children}
      </main>

      <footer className="hidden lg:block border-t border-[#E2DACB] py-5 px-8 text-xs text-[#6E6A61] bg-[#FAF7F0]/70">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <span>LWEI SDVM, S.A. · LWEI INVEST</span>
          <div className="flex items-center gap-6">
            <span>invest.lweibrokers.com</span>
            <button
              type="button"
              onClick={() => handleNav('admin')}
              className="hover:text-[#1C2127] cursor-pointer"
            >
              Administração
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Navigation */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-[#FAF7F0]/95 backdrop-blur-sm border-t border-[#E2DACB] grid grid-cols-5"
        aria-label="Navegação inferior"
      >
        {(
          [
            { id: 'inicio', label: 'Início', icon: <Home className="w-4 h-4" /> },
            { id: 'classes', label: 'Classes', icon: <Crown className="w-4 h-4" /> },
            { id: 'tarefas', label: 'Tarefas', icon: <Disc className="w-4 h-4" /> },
            { id: 'carteira', label: 'Carteira', icon: <Wallet className="w-4 h-4" /> },
          ] as Array<{ id: AppRoute; label: string; icon: React.ReactNode }>
        ).map((item) => {
          const isActive = activeRoute === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                isActive ? 'text-[#8C7A52] font-semibold' : 'text-[#6E6A61] hover:text-[#1C2127]'
              }`}
            >
              {item.icon}
              <span className="truncate max-w-full px-1">{item.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
            activeRoute === 'convidar' ||
            activeRoute === 'historico' ||
            activeRoute === 'perfil' ||
            activeRoute === 'admin'
              ? 'text-[#8C7A52] font-semibold'
              : 'text-[#6E6A61] hover:text-[#1C2127]'
          }`}
        >
          <Menu className="w-4 h-4" />
          <span>Mais</span>
        </button>
      </nav>

      {/* Mobile Slide-Over Menu */}
      {mobileDrawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <div className="relative ml-auto w-72 max-w-[85vw] h-full bg-[#FAF7F0] border-l border-[#E2DACB] p-5 flex flex-col justify-between">
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <LweiLogo compact tone="dark" />
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  className="w-10 h-10 flex items-center justify-center rounded-lg text-[#6E6A61] hover:text-[#1C2127] cursor-pointer"
                  aria-label="Fechar menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-white border border-[#E2DACB]">
                <p className="text-xs font-semibold text-[#1C2127] truncate">{user.fullName}</p>
                <p className="text-xs text-[#6E6A61] truncate">{user.email}</p>
                <p className="font-mono tabular-nums text-base font-bold text-[#8C7A52] mt-2">
                  {formatKz(user.walletAvailableKz)}
                </p>
              </div>

              <nav className="space-y-1">
                {navItems.map((item) => {
                  const isActive = activeRoute === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNav(item.id)}
                      className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#B5A57D] text-white'
                          : 'text-[#1C2127] hover:bg-[#EFE8D8]'
                      }`}
                    >
                      {item.icon}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => handleNav('admin')}
                  className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                    activeRoute === 'admin'
                      ? 'bg-[#161B24] text-white'
                      : 'text-[#1C2127] hover:bg-[#EFE8D8]'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>Administração</span>
                </button>
              </nav>
            </div>

            <button
              type="button"
              onClick={onLogout}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border border-[#DC2626]/30 text-[#991B1B] bg-white hover:bg-red-50 text-sm font-medium cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Sair</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
