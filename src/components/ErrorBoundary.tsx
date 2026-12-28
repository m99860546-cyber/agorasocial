import React from 'react';
import { AlertTriangle, RotateCcw, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  componentStack: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      componentStack: '',
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      error,
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error('[Studio Vidéo 10+] Erreur interceptée par ErrorBoundary :', error, errorInfo);
    this.setState({
      componentStack: errorInfo?.componentStack || '',
    });
  }

  handleReload = (): void => {
    // Recharge la page sans jamais effacer les projets enregistrés dans localStorage
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  handleRetryRender = (): void => {
    this.setState({
      hasError: false,
      error: null,
      componentStack: '',
    });
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const message =
      this.state.error?.message?.trim() ||
      String(this.state.error || 'Une erreur inattendue est survenue.');

    return (
      <div className="min-h-screen bg-[#0A0A0C] text-[#F2F0EB] flex items-center justify-center p-5">
        <div className="w-full max-w-xl rounded-2xl border border-[#B91C1C]/60 bg-[#141418] p-6 sm:p-8 space-y-5 shadow-2xl shadow-black/60">
          <div className="flex items-start gap-3.5">
            <span className="w-10 h-10 rounded-xl bg-[#B91C1C]/20 border border-[#B91C1C]/50 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-[#F87171]" />
            </span>
            <div className="space-y-1 min-w-0">
              <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#C9A24B]">
                Studio Vidéo 10+ · Récupération
              </p>
              <h1 className="font-display text-xl sm:text-2xl font-semibold text-[#F2F0EB]">
                Un problème d&apos;affichage est survenu
              </h1>
              <p className="text-xs sm:text-sm text-[#9A958C] leading-relaxed">
                Vos projets sauvegardés en local sont intacts et ne seront pas supprimés.
              </p>
            </div>
          </div>

          <div
            role="alert"
            className="rounded-xl border border-[#B91C1C]/40 bg-[#0A0A0C] p-4 space-y-2"
          >
            <p className="text-[10px] font-mono uppercase tracking-wider text-[#C9A24B]">
              Détail exact de l&apos;erreur
            </p>
            <p className="font-mono text-xs sm:text-sm text-[#F87171] break-words leading-relaxed">
              {message}
            </p>
            {(this.state.error?.stack || this.state.componentStack) && (
              <div className="pt-1 space-y-1.5">
                <p className="text-[11px] font-mono text-[#9A958C]">
                  Pile d&apos;appels (stack trace)
                </p>
                <pre className="max-h-56 overflow-auto rounded-lg border border-[#2A2A32] bg-[#141418] p-3 text-[10px] sm:text-[11px] font-mono text-[#D6D3CD] whitespace-pre-wrap break-words leading-relaxed">
                  {this.state.error?.stack || ''}
                  {this.state.componentStack ? `\n\nComposants React :${this.state.componentStack}` : ''}
                </pre>
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            <button
              type="button"
              onClick={this.handleReload}
              className="flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-[#F2F0EB] text-sm font-semibold transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Recharger l&apos;application
            </button>

            <button
              type="button"
              onClick={this.handleRetryRender}
              className="min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#2A2A32] hover:border-[#C9A24B]/50 text-[#F2F0EB] text-sm font-medium transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 text-[#C9A24B]" />
              Réessayer
            </button>
          </div>
        </div>
      </div>
    );
  }
}
