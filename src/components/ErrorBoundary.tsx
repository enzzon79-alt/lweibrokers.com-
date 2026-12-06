import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let displayMsg = error.message || 'Ocorreu um erro inesperado na aplicação.';
    try {
      const parsed = JSON.parse(displayMsg) as { error?: string; path?: string; operationType?: string };
      if (parsed && typeof parsed.error === 'string') {
        displayMsg = `Erro de ligação ao banco de dados (${parsed.operationType || 'operação'}${
          parsed.path ? ` em ${parsed.path}` : ''
        }): ${parsed.error}`;
      }
    } catch {
      // Keep raw error message
    }
    return { hasError: true, message: displayMsg };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen lwei-canvas text-[#1C2127] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E2DACB] rounded-2xl p-6 sm:p-8 space-y-5 shadow-lg text-center">
            <div className="w-12 h-12 rounded-2xl bg-red-50 border border-red-200 text-[#DC2626] flex items-center justify-center mx-auto">
              <AlertCircle className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h1 className="font-display text-xl font-bold text-[#1C2127]">
                Ocorreu uma falha de sincronização
              </h1>
              <p className="text-xs sm:text-sm text-[#6E6A61] break-words leading-relaxed">
                {this.state.message}
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full h-11 rounded-xl bg-[#B5A57D] hover:bg-[#A39268] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Recarregar Aplicação</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
