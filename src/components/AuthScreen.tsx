import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Eye,
  EyeOff,
  ShieldCheck,
  TrendingUp,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import advisorBlueImg from '../assets/images/lwei_advisor_blue_1796537189246.jpg';
import investorManImg from '../assets/images/lwei_investor_man_phone_1796537189202.jpg';
import investorWomanImg from '../assets/images/lwei_investor_woman_phone_1796537188479.jpg';
import { useFirebase } from '../contexts/FirebaseContext.tsx';
import { formatKz } from '../utils/format.ts';
import { LweiLogo } from './LweiLogo.tsx';

interface AuthScreenProps {
  onOpenAdminModal: () => void;
}

type AuthMode = 'login' | 'register';

export const AuthScreen: React.FC<AuthScreenProps> = ({ onOpenAdminModal }) => {
  const {
    initialReferralCode,
    setPendingReferralCode,
    platformConfig,
    platformStats,
    loginWithGoogle,
    loginWithEmail,
    registerWithEmail,
    sendPasswordReset,
  } = useFirebase();

  const [screen, setScreen] = useState<'landing' | 'auth'>(
    initialReferralCode ? 'auth' : 'landing',
  );
  const [mode, setMode] = useState<AuthMode>('register');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPass, setShowPass] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [inviteCode, setInviteCode] = useState(initialReferralCode);

  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetStatus, setResetStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [resetLoading, setResetLoading] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setShowScrollTop(window.scrollY > 420);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const openAuthPage = (targetMode: AuthMode) => {
    setMode(targetMode);
    setError(null);
    setScreen('auth');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao autenticar com Google.');
    } finally {
      setLoading(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!loginEmail.trim() || !loginPassword) {
      setError('Introduza o seu email e senha para continuar.');
      return;
    }

    setLoading(true);
    try {
      await loginWithEmail(loginEmail.trim(), loginPassword);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao iniciar sessão.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (fullName.trim().length < 3) {
      setError('Introduza o seu nome completo (mínimo 3 caracteres).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(regEmail.trim())) {
      setError('Introduza um endereço de email válido.');
      return;
    }
    if (phone.replace(/\D/g, '').length < 7) {
      setError('Introduza um número de telefone válido.');
      return;
    }
    if (regPassword.length < 6) {
      setError('A senha deve conter pelo menos 6 caracteres.');
      return;
    }
    if (regPassword !== confirmPassword) {
      setError('A confirmação da senha não coincide.');
      return;
    }

    setLoading(true);
    try {
      await registerWithEmail(
        fullName.trim(),
        regEmail.trim(),
        phone.trim(),
        regPassword,
        inviteCode.trim(),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar conta.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetStatus(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(resetEmail.trim())) {
      setResetStatus({ type: 'err', text: 'Introduza um endereço de email válido.' });
      return;
    }
    setResetLoading(true);
    try {
      await sendPasswordReset(resetEmail.trim());
      setResetStatus({
        type: 'ok',
        text: 'Enviámos um email de redefinição de senha através do Firebase Authentication.',
      });
      setLoginEmail(resetEmail.trim());
    } catch (err) {
      setResetStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Não foi possível enviar o email de recuperação.',
      });
    } finally {
      setResetLoading(false);
    }
  };

  const landingSteps = platformConfig?.landingSteps ?? [];
  const totalInvestedKz = platformStats?.totalCapitalInvestedKz ?? 0;
  const totalUsersCount = platformStats?.totalUsers ?? 0;
  const totalCustodyKz =
    (platformStats?.totalCapitalInvestedKz ?? 0) + (platformStats?.totalWalletBalanceKz ?? 0);
  const durationDays = platformConfig?.planDurationDays ?? 25;
  const clicksRequired = platformConfig?.dailyTaskClicksRequired ?? 3;

  if (screen === 'auth') {
    return (
      <div className="min-h-screen lwei-canvas text-[#1C2127] flex flex-col justify-between px-4 py-6 sm:py-10">
        <div className="max-w-md w-full mx-auto">
          <button
            type="button"
            onClick={() => {
              setScreen('landing');
              setError(null);
            }}
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#8C7A52] hover:text-[#1C2127] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Voltar à apresentação</span>
          </button>
        </div>

        <div className="flex-1 flex items-center justify-center py-6">
          <div className="w-full max-w-[440px] space-y-6">
            <div className="flex flex-col items-center text-center">
              <LweiLogo />
            </div>

            <div className="bg-white border border-[#E2DACB] rounded-3xl p-6 sm:p-8 space-y-5 shadow-[0_8px_28px_rgba(28,33,39,0.05)]">
              <div className="grid grid-cols-2 p-1 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                  }}
                  className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    mode === 'register'
                      ? 'bg-[#B5A57D] text-white'
                      : 'text-[#6E6A61] hover:text-[#1C2127]'
                  }`}
                >
                  Criar Conta
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                  }}
                  className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    mode === 'login'
                      ? 'bg-[#161B24] text-white'
                      : 'text-[#6E6A61] hover:text-[#1C2127]'
                  }`}
                >
                  Entrar (Login)
                </button>
              </div>

              <div className="text-center space-y-1">
                <h1 className="font-display text-2xl font-bold text-[#1C2127]">
                  {mode === 'register' ? 'Criar Conta' : 'Bem-Vindo de Volta'}
                </h1>
                <p className="text-xs sm:text-sm text-[#6E6A61]">
                  {mode === 'register'
                    ? 'Crie a sua conta para começar a investir em tempo real na LWEI INVEST.'
                    : 'Introduza os seus dados ou entre com Google para aceder à sua conta.'}
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/30 text-xs sm:text-sm text-[#991B1B]"
                >
                  {error}
                </div>
              )}

              <button
                type="button"
                disabled={loading}
                onClick={() => void handleGoogleSignIn()}
                className="w-full h-11 rounded-xl border border-[#E2DACB] bg-[#FAF7F0] hover:bg-[#EFE8D8] disabled:opacity-60 text-[#1C2127] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                <span>Continuar com Google</span>
              </button>

              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-[#EFE8D8]" />
                <span className="text-[11px] text-[#8E8A82] uppercase tracking-wider">ou com email</span>
                <div className="h-px flex-1 bg-[#EFE8D8]" />
              </div>

              {mode === 'login' ? (
                <form onSubmit={handleLoginSubmit} noValidate className="space-y-4">
                  <div className="space-y-1.5">
                    <label
                      className="block text-sm font-semibold text-[#1C2127]"
                      htmlFor="login-email"
                    >
                      Email
                    </label>
                    <input
                      id="login-email"
                      type="email"
                      autoComplete="email"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="seu@email.com"
                      className="w-full h-12 px-4 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl text-sm text-[#1C2127] placeholder:text-[#8E8A82] focus:outline-none focus:border-[#B5A379]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      className="block text-sm font-semibold text-[#1C2127]"
                      htmlFor="login-pass"
                    >
                      Senha
                    </label>
                    <div className="relative">
                      <input
                        id="login-pass"
                        type={showPass ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Introduza sua senha"
                        className="w-full h-12 pl-4 pr-11 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl text-sm text-[#1C2127] placeholder:text-[#8E8A82] focus:outline-none focus:border-[#B5A379]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPass((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6E6A61] hover:text-[#1C2127] p-1 cursor-pointer"
                        aria-label="Mostrar ou ocultar senha"
                      >
                        {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <div className="flex justify-end pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setResetStatus(null);
                          setResetEmail(loginEmail);
                          setForgotOpen(true);
                        }}
                        className="text-xs font-medium text-[#B09E74] hover:text-[#8C7A52] transition-colors cursor-pointer"
                      >
                        Esqueceu a sua senha?
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full h-12 rounded-xl bg-[#B5A57D] hover:bg-[#A39268] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer shadow-[0_4px_14px_rgba(163,146,104,0.28)]"
                  >
                    {loading ? 'A entrar...' : 'Entrar'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleRegisterSubmit} noValidate className="space-y-3.5">
                  <div className="space-y-1">
                    <label
                      className="block text-xs font-semibold text-[#1C2127]"
                      htmlFor="reg-name"
                    >
                      Nome completo
                    </label>
                    <input
                      id="reg-name"
                      type="text"
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Ex.: António Manuel"
                      className="w-full h-11 px-4 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl text-sm text-[#1C2127] placeholder:text-[#8E8A82] focus:outline-none focus:border-[#B5A379]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      className="block text-xs font-semibold text-[#1C2127]"
                      htmlFor="reg-email"
                    >
                      Email
                    </label>
                    <input
                      id="reg-email"
                      type="email"
                      autoComplete="email"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="seu@email.com"
                      className="w-full h-11 px-4 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl text-sm text-[#1C2127] placeholder:text-[#8E8A82] focus:outline-none focus:border-[#B5A379]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      className="block text-xs font-semibold text-[#1C2127]"
                      htmlFor="reg-phone"
                    >
                      Número de telefone
                    </label>
                    <input
                      id="reg-phone"
                      type="tel"
                      autoComplete="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+244 923 000 000"
                      className="w-full h-11 px-4 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl text-sm text-[#1C2127] placeholder:text-[#8E8A82] focus:outline-none focus:border-[#B5A379]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label
                        className="block text-xs font-semibold text-[#1C2127]"
                        htmlFor="reg-pass"
                      >
                        Senha
                      </label>
                      <input
                        id="reg-pass"
                        type={showPass ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Mín. 6 caracteres"
                        className="w-full h-11 px-4 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl text-sm text-[#1C2127] placeholder:text-[#8E8A82] focus:outline-none focus:border-[#B5A379]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        className="block text-xs font-semibold text-[#1C2127]"
                        htmlFor="reg-confirm"
                      >
                        Confirmar senha
                      </label>
                      <input
                        id="reg-confirm"
                        type={showPass ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repetir senha"
                        className="w-full h-11 px-4 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl text-sm text-[#1C2127] placeholder:text-[#8E8A82] focus:outline-none focus:border-[#B5A379]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label
                      className="block text-xs font-semibold text-[#1C2127]"
                      htmlFor="reg-invite"
                    >
                      Código de convite (opcional)
                    </label>
                    <div className="relative">
                      <UserPlus className="w-4 h-4 text-[#8C7A52] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="reg-invite"
                        type="text"
                        value={inviteCode}
                        onChange={(e) => {
                          const next = e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
                          setInviteCode(next);
                          setPendingReferralCode(next);
                        }}
                        placeholder="Ex.: LWEI-XXXXXXXX"
                        className="w-full h-11 pl-10 pr-4 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl font-mono text-sm text-[#1C2127] placeholder:text-[#8E8A82] placeholder:font-sans focus:outline-none focus:border-[#B5A379]"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      className="text-xs text-[#6E6A61] hover:text-[#1C2127] cursor-pointer"
                    >
                      {showPass ? 'Ocultar senhas' : 'Mostrar senhas'}
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full h-12 rounded-xl bg-[#B5A57D] hover:bg-[#A39268] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer shadow-[0_4px_14px_rgba(163,146,104,0.28)]"
                  >
                    {loading ? 'A criar conta...' : 'Criar Conta'}
                  </button>
                </form>
              )}
            </div>

            <div className="flex justify-center">
              <button
                type="button"
                onClick={onOpenAdminModal}
                className="inline-flex items-center gap-1.5 text-xs text-[#8E8A82] hover:text-[#1C2127] transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#8E7D57]" />
                <span>Administração</span>
              </button>
            </div>
          </div>
        </div>

        <footer className="text-center text-[11px] text-[#8E8A82] pt-4">
          LWEI SDVM, S.A. · LWEI INVEST
        </footer>

        {forgotOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-md bg-white border border-[#E2DACB] rounded-2xl p-6 space-y-4 shadow-xl">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#1C2127]">
                    Recuperar Senha
                  </h2>
                  <p className="text-xs text-[#6E6A61] mt-0.5">
                    Introduza o seu email registado para receber uma ligação oficial de reposição.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setForgotOpen(false)}
                  className="text-[#6E6A61] hover:text-[#1C2127] p-1 cursor-pointer"
                  aria-label="Fechar"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {resetStatus && (
                <div
                  className={`p-3 rounded-xl text-xs border ${
                    resetStatus.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-red-50 border-red-200 text-red-800'
                  }`}
                >
                  {resetStatus.text}
                </div>
              )}

              <form onSubmit={handleResetSubmit} noValidate className="space-y-3">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#1C2127]">Email</label>
                  <input
                    type="email"
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    placeholder="seu@email.com"
                    className="w-full h-11 px-3.5 bg-[#FAF7F0] border border-[#E2DACB] rounded-xl text-sm text-[#1C2127] focus:outline-none focus:border-[#B5A379]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={resetLoading}
                  className="w-full h-11 rounded-xl bg-[#B5A57D] hover:bg-[#A39268] text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  {resetLoading ? 'A enviar...' : 'Enviar Email de Recuperação'}
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen lwei-canvas text-[#1C2127] flex flex-col">
      <header className="sticky top-0 z-30 bg-[#FAF7F0]/95 backdrop-blur-md border-b border-[#E2DACB]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="whitespace-nowrap shrink-0 cursor-pointer"
            aria-label="Voltar ao topo da LWEI INVEST"
          >
            <LweiLogo compact tone="dark" />
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#5A564E]">
            <button
              type="button"
              onClick={() => scrollToSection('acesso')}
              className="hover:text-[#1C2127] hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Acesso Digital
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('numeros')}
              className="hover:text-[#1C2127] hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Resultados
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('plataforma')}
              className="hover:text-[#1C2127] hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Como Funciona
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('comecar-investir')}
              className="hover:text-[#1C2127] hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Participar
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => scrollToSection('comecar-investir')}
              className="h-10 px-4 rounded-xl bg-[#161B24] hover:bg-[#232A38] text-[#FAF7F0] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Participar
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* 1. Hero Opening */}
        <section id="acesso" className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 pb-14 sm:pt-12 sm:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <div className="space-y-4">
                <p className="text-xs font-semibold tracking-[0.12em] uppercase text-[#8C7A52]">
                  LWEI SDVM, S.A. · Angola
                </p>
                <h1
                  className="text-4xl sm:text-5xl lg:text-[54px] font-bold tracking-tight leading-[1.06] text-[#1C2127]"
                  style={{ fontFamily: 'var(--font-serif)', textWrap: 'balance' }}
                >
                  {platformConfig?.heroTitle ? (
                    platformConfig.heroTitle
                  ) : (
                    <>
                      <span className="text-[#B5A57D]">LWEI Invest:</span> o seu acesso digital à
                      bolsa de valores
                    </>
                  )}
                </h1>
                <p className="text-base sm:text-lg text-[#5A564E] leading-relaxed max-w-xl">
                  {platformConfig?.heroSubtitle ??
                    'Invista em acções, obrigações e planos VIP em Kwanza — numa só plataforma.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <button
                  type="button"
                  onClick={() => scrollToSection('numeros')}
                  className="h-12 px-7 rounded-xl bg-[#B5A57D] hover:bg-[#A39268] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer shadow-[0_4px_14px_rgba(163,146,104,0.28)]"
                >
                  <span>Conhecer a Plataforma</span>
                  <ArrowDown className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[340px] sm:min-h-[420px] rounded-3xl bg-[#F0E7D4] border border-[#E2DACB] p-4 sm:p-6 flex items-center justify-center overflow-hidden">
                <div
                  className="pointer-events-none absolute inset-4 rounded-2xl border border-[#C9BC9C]/55"
                  aria-hidden="true"
                />
                {!failedImages.heroWoman ? (
                  <img
                    src={investorWomanImg}
                    alt="Investidora angolana a consultar a plataforma LWEI INVEST no telemóvel"
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedImages((prev) => ({ ...prev, heroWoman: true }))
                    }
                    className="relative z-10 w-full h-full max-h-[460px] object-cover object-top rounded-2xl shadow-[0_12px_32px_rgba(28,33,39,0.10)]"
                  />
                ) : (
                  <div className="relative z-10 w-full h-full min-h-[320px] rounded-2xl bg-gradient-to-br from-[#161B24] to-[#2A313E] flex flex-col items-center justify-center p-8 text-center gap-3">
                    <LweiLogo tone="light" />
                    <p className="text-xs text-[#D2C29B]">Acesso Digital em Kwanza</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 2. Live Institutional Figures from Firestore */}
        <section id="numeros" className="bg-white border-y border-[#E2DACB] py-14 sm:py-20">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-10">
            <div className="text-center max-w-2xl mx-auto space-y-3">
              <div className="w-14 h-0.5 bg-[#B5A57D] mx-auto" />
              <h2
                className="text-2xl sm:text-4xl font-bold text-[#B5A57D] leading-tight"
                style={{ fontFamily: 'var(--font-serif)', textWrap: 'balance' }}
              >
                {platformConfig?.welcomeTitle ??
                  'Bem-vindo à LWEI, a distribuidora perfeita para todas as suas necessidades de investimento'}
              </h2>
              <p className="text-sm sm:text-base text-[#6E6A61]">
                {platformConfig?.welcomeSubtitle ?? 'A sua distribuidora de confiança em Angola'}
              </p>
            </div>

            <div className="bg-[#FAF7F0] border border-[#E2DACB] rounded-3xl grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#E2DACB] overflow-hidden">
              <div className="p-7 sm:p-8 text-center space-y-2">
                <div className="w-8 h-0.5 bg-[#B5A57D] mx-auto" />
                <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#B5A57D] pt-1">
                  {formatKz(totalInvestedKz)}
                </p>
                <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#4B5563]">
                  Capital Ativo
                </p>
              </div>

              <div className="p-7 sm:p-8 text-center space-y-2">
                <div className="w-8 h-0.5 bg-[#B5A57D] mx-auto" />
                <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#B5A57D] pt-1">
                  {totalUsersCount}
                </p>
                <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#4B5563]">
                  Contas custódias abertas
                </p>
              </div>

              <div className="p-7 sm:p-8 text-center space-y-2">
                <div className="w-8 h-0.5 bg-[#B5A57D] mx-auto" />
                <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#B5A57D] pt-1">
                  {formatKz(totalCustodyKz)}
                </p>
                <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#4B5563]">
                  Activos sob custódia
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Democratization & How LWEI INVEST Works */}
        <section id="plataforma" className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-20 space-y-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-5">
              <div className="h-full min-h-[320px] rounded-3xl overflow-hidden border border-[#E2DACB] bg-[#EFE8D8]">
                {!failedImages.investorMan ? (
                  <img
                    src={investorManImg}
                    alt="Investidor a gerir a sua carteira LWEI INVEST através do telemóvel"
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedImages((prev) => ({ ...prev, investorMan: true }))
                    }
                    className="w-full h-full max-h-[460px] object-cover object-top"
                  />
                ) : (
                  <div className="w-full h-full min-h-[320px] flex flex-col items-center justify-center p-8 text-center gap-3">
                    <TrendingUp className="w-10 h-10 text-[#8C7A52]" />
                    <p className="text-sm font-semibold text-[#1C2127]">
                      Investimento Digital em Angola
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
              <div className="space-y-3">
                <h2
                  className="text-2xl sm:text-4xl font-bold text-[#B5A57D] leading-tight"
                  style={{ fontFamily: 'var(--font-serif)', textWrap: 'balance' }}
                >
                  Democratizamos o acesso à bolsa de valores angolana
                </h2>
                <p className="text-sm sm:text-base text-[#4B5563] leading-relaxed">
                  Com a LWEI poderá maximizar o retorno das suas poupanças ao investir em títulos,
                  acções e planos VIP disponíveis em Kwanza, de forma fácil e confortável, sem sair
                  de casa.
                </p>
              </div>

              {landingSteps.length > 0 && (
                <div className="divide-y divide-[#E2DACB] border-y border-[#E2DACB]">
                  {landingSteps.map((step) => (
                    <div key={step.index} className="py-4 flex items-start gap-4">
                      <span className="font-mono text-sm font-bold text-[#8C7A52] pt-0.5 shrink-0">
                        {step.index}
                      </span>
                      <div className="space-y-1">
                        <h3 className="font-display text-base font-bold text-[#1C2127]">
                          {step.title}
                        </h3>
                        <p className="text-sm text-[#6E6A61] leading-relaxed">
                          {step.body || step.description}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-5">
              <div className="h-full min-h-[320px] rounded-3xl overflow-hidden border border-[#E2DACB] bg-[#EFE8D8]">
                {!failedImages.advisorBlue ? (
                  <img
                    src={advisorBlueImg}
                    alt="Especialista financeira da LWEI INVEST"
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedImages((prev) => ({ ...prev, advisorBlue: true }))
                    }
                    className="w-full h-full max-h-[440px] object-cover object-top"
                  />
                ) : (
                  <div className="w-full h-full min-h-[320px] flex flex-col items-center justify-center p-8 text-center gap-3">
                    <UserCheck className="w-10 h-10 text-[#8C7A52]" />
                    <p className="text-sm font-semibold text-[#1C2127]">
                      Acompanhamento Especializado
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-7 relative bg-[#161B24] text-white rounded-3xl p-7 sm:p-10 border border-[#2A313E] flex flex-col justify-between gap-8 overflow-hidden">
              <svg
                aria-hidden="true"
                viewBox="0 0 500 320"
                className="pointer-events-none absolute -right-10 -bottom-10 w-80 h-64 opacity-[0.14]"
              >
                <path
                  d="M260 290C365 250 395 130 315 20C425 90 445 235 320 305C295 318 274 308 260 290Z"
                  fill="#D2C29B"
                />
                <path
                  d="M170 290C275 250 305 130 225 20C335 90 355 235 230 305C205 318 184 308 170 290Z"
                  fill="#D2C29B"
                />
              </svg>

              <div className="relative space-y-4">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#D2C29B]">
                  Planeamento e Rendimento
                </p>
                <h2
                  className="text-2xl sm:text-4xl font-bold text-white leading-tight"
                  style={{ fontFamily: 'var(--font-serif)', textWrap: 'balance' }}
                >
                  Visualize o futuro dos seus{' '}
                  <span className="text-[#D2C29B]">investimentos</span>
                </h2>
                <p className="text-sm sm:text-base text-zinc-300 leading-relaxed max-w-xl">
                  Descubra a projeção clara de retorno de cada plano VIP em ciclos sincronizados em
                  tempo real e transforme dados em decisões inteligentes na sua carteira.
                </p>
              </div>

              <div className="relative grid grid-cols-3 gap-4 pt-6 border-t border-white/10">
                <div>
                  <span className="font-mono tabular-nums text-lg sm:text-2xl font-bold text-white block">
                    {platformStats?.totalActivePlans ?? 0}
                  </span>
                  <span className="text-xs text-zinc-400">Planos ativos</span>
                </div>
                <div>
                  <span className="font-mono tabular-nums text-lg sm:text-2xl font-bold text-[#D2C29B] block">
                    {clicksRequired} cliques/dia
                  </span>
                  <span className="text-xs text-zinc-400">Tarefas diárias</span>
                </div>
                <div>
                  <span className="font-mono tabular-nums text-lg sm:text-2xl font-bold text-white block">
                    {durationDays} Dias
                  </span>
                  <span className="text-xs text-zinc-400">Ciclo completo</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4. Final Call to Action */}
        <section
          id="comecar-investir"
          className="bg-white border-t border-[#E2DACB] py-14 sm:py-20 scroll-mt-16"
        >
          <div className="max-w-5xl mx-auto px-4 sm:px-6">
            <div className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-[#6B6E73] via-[#8F8C84] to-[#B7B0A1] text-white p-8 sm:p-12 lg:p-14 border border-[#D8CCB1] shadow-[0_18px_44px_rgba(28,33,39,0.10)]">
              <svg
                aria-hidden="true"
                viewBox="0 0 560 320"
                className="pointer-events-none absolute -top-8 -right-10 w-96 h-72 opacity-50"
              >
                <path
                  d="M0 10C180 55 340 130 560 300M35 0C205 50 365 125 560 280M70 0C235 45 390 120 560 260M105 0C265 40 415 115 560 240M140 0C295 36 440 110 560 220M175 0C325 32 465 105 560 200"
                  fill="none"
                  stroke="#B8A474"
                  strokeWidth="1.5"
                />
              </svg>

              <div className="relative max-w-2xl space-y-6">
                <LweiLogo compact tone="light" />
                <h2
                  className="text-3xl sm:text-4xl lg:text-[42px] font-bold leading-tight text-white"
                  style={{ fontFamily: 'var(--font-serif)', textWrap: 'balance' }}
                >
                  Pronto para elevar o seu futuro financeiro a novos patamares?
                </h2>
                <p className="text-sm sm:text-base text-white/95 leading-relaxed max-w-xl">
                  Conecte-se à bolsa de valores angolana e aos planos VIP da{' '}
                  <strong className="font-semibold">LWEI INVEST</strong>. Abra a sua conta ou
                  entre na sua área de investidor de forma rápida, fácil e 100% digital.
                </p>

                <div className="flex flex-wrap items-center gap-4 pt-2">
                  <button
                    type="button"
                    onClick={() => openAuthPage('register')}
                    className="h-12 px-7 rounded-xl bg-[#B5A57D] hover:bg-[#A39268] text-white text-sm font-semibold inline-flex items-center gap-2.5 transition-colors whitespace-nowrap cursor-pointer shadow-md"
                  >
                    <span>Começar a Investir</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E2DACB] bg-[#FAF7F0] py-6 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#6E6A61]">
          <span>LWEI SDVM, S.A. · LWEI INVEST</span>
          <button
            type="button"
            onClick={onOpenAdminModal}
            className="inline-flex items-center gap-1.5 text-xs text-[#8E8A82] hover:text-[#1C2127] transition-colors cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#8E7D57]" />
            <span>Administração</span>
          </button>
        </div>
      </footer>

      {showScrollTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Voltar ao topo"
          className="fixed bottom-5 right-5 z-20 w-11 h-11 rounded-full bg-[#B5A57D] hover:bg-[#A39268] text-white shadow-lg flex items-center justify-center transition-colors cursor-pointer"
        >
          <ArrowUp className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};
