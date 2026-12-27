import React from 'react';
import { FileText, Film, FolderOpen, Scissors, Sparkles, Users } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import type { StudioTab } from '../types/studio';

interface EmptyProjectStateProps {
  tab: Extract<StudioTab, 'fiches' | 'script' | 'scenes' | 'montage'>;
  hasSavedProjects: boolean;
  onCreateProject: () => void;
  onOpenProjects: () => void;
}

export const EmptyProjectState: React.FC<EmptyProjectStateProps> = ({
  tab,
  hasSavedProjects,
  onCreateProject,
  onOpenProjects,
}) => {
  const { t, isRtlUi } = useI18n();

  const meta = {
    fiches: {
      icon: Users,
      sectionLabel: t.nav.sheets,
      description: t.empty.descSheets,
    },
    script: {
      icon: FileText,
      sectionLabel: t.nav.script,
      description: t.empty.descScript,
    },
    scenes: {
      icon: Film,
      sectionLabel: t.nav.scenes,
      description: t.empty.descScenes,
    },
    montage: {
      icon: Scissors,
      sectionLabel: t.nav.edit,
      description: t.empty.descEdit,
    },
  }[tab];

  const Icon = meta.icon;

  return (
    <section
      dir={isRtlUi ? 'rtl' : 'ltr'}
      className="max-w-xl mx-auto mt-6 sm:mt-12 rounded-2xl border border-border-subtle bg-surface p-7 sm:p-10 text-center space-y-5 shadow-xl shadow-black/30"
    >
      <div className="w-14 h-14 mx-auto rounded-2xl border border-gold/40 bg-gold/10 flex items-center justify-center">
        <Icon className="w-6 h-6 text-gold" />
      </div>

      <div className="space-y-2">
        <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-gold">
          {meta.sectionLabel}
        </p>
        <h2 className="text-2xl font-display font-semibold text-ivory">
          {t.empty.title}
        </h2>
        <p className="text-sm text-stone leading-relaxed max-w-md mx-auto">
          {meta.description}
        </p>
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2">
        <button
          type="button"
          onClick={onCreateProject}
          className="min-h-[46px] inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-crimson hover:bg-crimson-hover text-ivory text-sm font-semibold transition-colors shadow-lg shadow-crimson/20 cursor-pointer"
        >
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>{t.empty.ctaCreate}</span>
        </button>

        {hasSavedProjects && (
          <button
            type="button"
            onClick={onOpenProjects}
            className="min-h-[46px] inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl border border-border-strong bg-surface-elevated hover:border-gold/50 text-ivory text-sm font-medium transition-colors cursor-pointer"
          >
            <FolderOpen className="w-4 h-4 text-gold shrink-0" />
            <span>{t.empty.ctaOpen}</span>
          </button>
        )}
      </div>
    </section>
  );
};
