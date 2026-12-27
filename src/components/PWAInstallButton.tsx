import React from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'compact';
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'compact',
  className = '',
}) => {
  const { isInstallable, install } = usePWAInstall();

  // Affiché uniquement lorsque le navigateur déclenche beforeinstallprompt
  if (!isInstallable) return null;

  if (variant === 'sidebar') {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-gold/45 bg-gold/10 hover:bg-gold/15 text-xs font-medium text-gold transition-colors cursor-pointer ${className}`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Installer l&apos;app</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void install()}
      aria-label="Installer l'app"
      title="Installer l'app"
      className={`min-h-[38px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-gold/45 bg-gold/10 hover:bg-gold/15 text-xs font-medium text-gold whitespace-nowrap transition-colors cursor-pointer ${className}`}
    >
      <Download className="w-3.5 h-3.5 shrink-0" />
      <span className="hidden sm:inline">Installer l&apos;app</span>
    </button>
  );
};
