import React, { useState } from 'react';
import {
  Calendar,
  Clock,
  Copy,
  Download,
  FileJson,
  FolderOpen,
  GitBranch,
  Globe,
  Languages,
  Layers,
  Loader2,
  Lock,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { STYLE_LABELS, formatDurationBadge, type StudioProject } from '../types/studio';
import { downloadTextFile, slugifyFilename } from '../lib/studioExport';
import { resolveLanguage } from '../lib/languages';
import { LanguagePicker } from './LanguagePicker';
import { useI18n } from '../contexts/I18nContext';
import {
  canExportContinuous,
  canTranslateProject,
  canUseContinuity,
  type UserPlan,
} from '../lib/planService';

interface ProjectsViewProps {
  projects: StudioProject[];
  activeProjectId: string | null;
  userPlan: UserPlan;
  onOpenUpgrade: (notice?: string) => void;
  onOpenProject: (id: string) => void;
  onDuplicateProject: (id: string) => void;
  onStartSequel: (id: string) => void;
  onMergeProjects: (ids: string[]) => void;
  onTranslateProject: (
    id: string,
    targetLanguageId: string,
    customLanguageName: string
  ) => Promise<void>;
  onDeleteProject: (id: string) => void;
  onExportProject: (project: StudioProject) => void;
  onNewProject: () => void;
}

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  projects,
  activeProjectId,
  userPlan,
  onOpenUpgrade,
  onOpenProject,
  onDuplicateProject,
  onStartSequel,
  onMergeProjects,
  onTranslateProject,
  onDeleteProject,
  onExportProject,
  onNewProject,
}) => {
  const { t } = useI18n();
  const translateAllowed = canTranslateProject(userPlan);
  const continuityAllowed = canUseContinuity(userPlan);
  const exportAllowed = canExportContinuous(userPlan);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [translateTargetProject, setTranslateTargetProject] = useState<StudioProject | null>(null);
  const [targetLangId, setTargetLangId] = useState<string>('en-us');
  const [targetCustomLang, setTargetCustomLang] = useState<string>('');
  const [isTranslating, setIsTranslating] = useState<boolean>(false);
  const [mergeModalOpen, setMergeModalOpen] = useState<boolean>(false);
  const [selectedMergeIds, setSelectedMergeIds] = useState<string[]>([]);

  const formatDate = (iso: string) => {
    try {
      return new Intl.DateTimeFormat('fr-FR', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  const handleConfirmTranslate = async () => {
    if (!translateTargetProject || isTranslating) return;
    setIsTranslating(true);
    try {
      await onTranslateProject(translateTargetProject.id, targetLangId, targetCustomLang);
      setTranslateTargetProject(null);
      setTargetCustomLang('');
    } finally {
      setIsTranslating(false);
    }
  };

  if (projects.length === 0) {
    return (
      <div className="rounded-2xl border border-border-subtle bg-surface overflow-hidden">
        <div className="grid grid-cols-1 md:grid-cols-12 items-center">
          <div className="md:col-span-6 p-7 sm:p-10 space-y-4">
            <p className="text-xs font-mono uppercase tracking-[0.2em] text-gold">
              Sauvegarde locale · navigateur
            </p>
            <h2 className="text-2xl sm:text-3xl font-display font-semibold text-ivory">
              Aucun projet dans « Mes projets » pour l&apos;instant.
            </h2>
            <p className="text-sm sm:text-base text-stone leading-relaxed">
              Chaque vidéo générée est enregistrée automatiquement avec son titre, sa date, sa
              durée cible et sa langue. Vous pourrez ensuite la rouvrir, la dupliquer, la traduire
              dans une autre langue ou télécharger le pack complet (.txt).
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={onNewProject}
                className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-crimson hover:bg-crimson-hover text-ivory text-sm font-semibold transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Créer un premier projet
              </button>
            </div>
          </div>
          <div className="md:col-span-6 h-56 md:h-full min-h-[240px] relative bg-obsidian">
            <img
              src="/src/assets/images/studio_storyboard_desk_1798309314817.jpg"
              alt="Table de storyboard avec bobines et stylo plume"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
            <div className="absolute inset-0 bg-gradient-to-r from-surface/70 via-transparent to-transparent md:block hidden" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-border-subtle pb-5">
        <div>
          <p className="text-xs font-mono uppercase tracking-[0.2em] text-gold mb-1">
            Sauvegarde automatique · localStorage
          </p>
          <h2 className="text-2xl sm:text-3xl font-display font-semibold text-ivory">
            Mes projets ({projects.length})
          </h2>
          <p className="text-sm text-stone mt-1">
            Rouvrez, dupliquez, traduisez (sans régénérer les scènes) ou exportez le pack complet
            (.txt).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {projects.length >= 2 && (
            <button
              type="button"
              onClick={() => {
                if (!continuityAllowed) {
                  onOpenUpgrade(
                    'La fusion de plusieurs projets est réservée aux plans Pro et au mode BYOK.'
                  );
                  return;
                }
                setSelectedMergeIds(projects.slice(0, 2).map((p) => p.id));
                setMergeModalOpen(true);
              }}
              className={`min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                continuityAllowed
                  ? 'border-gold/50 bg-gold/10 hover:bg-gold/15 text-ivory'
                  : 'border-border-strong bg-obsidian/70 hover:border-gold/40 text-stone hover:text-ivory'
              }`}
            >
              {continuityAllowed ? (
                <Layers className="w-4 h-4 text-gold shrink-0" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-gold shrink-0" />
              )}
              <span>Fusionner</span>
              {!continuityAllowed && (
                <span className="px-1.5 py-0.5 rounded border border-gold/50 bg-gold/10 text-[10px] font-mono uppercase text-gold">
                  Pro
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onNewProject}
            className="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-crimson hover:bg-crimson-hover text-ivory text-sm font-semibold transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Nouveau projet
          </button>
        </div>
      </div>

      {/* Modal de fusion de plusieurs projets (Pro / BYOK) */}
      {mergeModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Fusionner plusieurs projets"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg rounded-2xl border border-border-strong bg-[#141418] p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-gold">
                  Continuité narrative · Pro / BYOK
                </p>
                <h3 className="text-xl font-display font-semibold text-ivory mt-1">
                  Fusionner des projets
                </h3>
                <p className="text-xs text-stone mt-1">
                  Sélectionnez au moins 2 projets pour réunir leurs chapitres, personnages et scènes
                  dans une seule vidéo continue.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMergeModalOpen(false)}
                aria-label="Fermer"
                className="p-2 rounded-lg text-stone hover:text-ivory hover:bg-surface-hover cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {projects.map((p) => {
                const checked = selectedMergeIds.includes(p.id);
                return (
                  <label
                    key={p.id}
                    className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm cursor-pointer transition-colors ${
                      checked
                        ? 'border-gold bg-gold/10 text-ivory'
                        : 'border-border-subtle bg-obsidian text-stone hover:border-border-strong'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        setSelectedMergeIds((prev) =>
                          prev.includes(p.id)
                            ? prev.filter((id) => id !== p.id)
                            : [...prev, p.id]
                        );
                      }}
                      className="accent-[#C9A24B]"
                    />
                    <span className="flex-1 min-w-0 truncate font-medium text-ivory">
                      {p.title}
                    </span>
                    <span className="font-mono text-[11px] text-gold shrink-0 tabular-nums">
                      {formatDurationBadge(p.duration)}
                    </span>
                  </label>
                );
              })}
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 pt-2 border-t border-border-subtle">
              <button
                type="button"
                onClick={() => setMergeModalOpen(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-border-subtle text-sm text-stone hover:text-ivory cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={selectedMergeIds.length < 2}
                onClick={() => {
                  onMergeProjects(selectedMergeIds);
                  setMergeModalOpen(false);
                }}
                className="min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-crimson hover:bg-crimson-hover disabled:opacity-50 text-ivory text-sm font-semibold cursor-pointer"
              >
                <Layers className="w-4 h-4" />
                Fusionner ({selectedMergeIds.length})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de traduction de projet */}
      {translateTargetProject && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Traduire le projet dans une autre langue"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg rounded-2xl border border-border-strong bg-[#141418] p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-gold">
                  Duplication multilingue
                </p>
                <h3 className="text-xl font-display font-semibold text-ivory mt-1">
                  Traduire le projet
                </h3>
                <p className="text-xs text-stone mt-1">
                  Seuls le script et les sous-titres (.srt) sont traduits : vos scènes, fiches
                  visuelles et prompts anglais restent identiques.
                </p>
              </div>
              <button
                type="button"
                disabled={isTranslating}
                onClick={() => setTranslateTargetProject(null)}
                aria-label="Fermer"
                className="p-2 rounded-lg text-stone hover:text-ivory hover:bg-surface-hover cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl border border-border-subtle bg-obsidian px-4 py-3 text-xs text-ivory/90">
              Source : <strong className="font-semibold">{translateTargetProject.title}</strong> (
              {resolveLanguage(
                translateTargetProject.language,
                translateTargetProject.customLanguageName
              ).label}
              )
            </div>

            <LanguagePicker
              value={targetLangId}
              customValue={targetCustomLang}
              disabled={isTranslating}
              label="Langue cible"
              onChange={(id, custom) => {
                setTargetLangId(id);
                setTargetCustomLang(custom);
              }}
            />

            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 pt-2 border-t border-border-subtle">
              <button
                type="button"
                disabled={isTranslating}
                onClick={() => setTranslateTargetProject(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-border-subtle text-sm text-stone hover:text-ivory cursor-pointer disabled:opacity-50"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={isTranslating}
                onClick={() => void handleConfirmTranslate()}
                className="min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-crimson hover:bg-crimson-hover disabled:opacity-60 text-ivory text-sm font-semibold cursor-pointer"
              >
                {isTranslating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Traduction en cours…
                  </>
                ) : (
                  <>
                    <Languages className="w-4 h-4" />
                    Traduire et dupliquer
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {projects.map((project) => {
          const isActive = project.id === activeProjectId;
          const isConfirming = confirmDeleteId === project.id;
          const resolvedLang = resolveLanguage(project.language, project.customLanguageName);
          const isRtl = Boolean(project.isRtl ?? resolvedLang.rtl);

          return (
            <article
              key={project.id}
              className={`rounded-2xl border p-5 sm:p-6 flex flex-col justify-between gap-5 transition-colors ${
                isActive
                  ? 'border-gold/60 bg-surface-elevated'
                  : 'border-border-subtle bg-surface hover:border-border-strong'
              }`}
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-stone tabular-nums">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-gold shrink-0" />
                    {formatDate(project.createdAt)}
                  </span>
                  {isActive && (
                    <span className="text-gold font-medium">Projet ouvert</span>
                  )}
                </div>

                <h3
                  dir={isRtl ? 'rtl' : 'ltr'}
                  className={`text-xl font-display font-semibold text-ivory leading-snug ${
                    isRtl ? 'text-right' : 'text-left'
                  }`}
                >
                  {project.title}
                </h3>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-ivory/85 tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-gold" />
                    Cible {formatDurationBadge(project.duration)}
                  </span>
                  <span className="text-stone-dim">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Globe className="w-3.5 h-3.5 text-gold" />
                    {resolvedLang.label}
                    {isRtl ? ' (RTL)' : ''}
                  </span>
                  <span className="text-stone-dim">·</span>
                  <span>{project.aspectRatio}</span>
                </div>

                <p
                  dir={isRtl ? 'rtl' : 'ltr'}
                  className={`text-sm text-stone line-clamp-2 leading-relaxed ${
                    isRtl ? 'text-right' : 'text-left'
                  }`}
                >
                  {project.logline || project.topic}
                </p>

                <p className="text-xs font-mono text-stone-dim tabular-nums">
                  {project.totalWords.toLocaleString('fr-FR')} mots · {project.characters.length}{' '}
                  personnages · {project.scenes.length} scènes ·{' '}
                  {STYLE_LABELS[project.visualStyle]?.label}
                </p>
              </div>

              <div className="space-y-2.5 pt-3 border-t border-border-subtle">
                <button
                  type="button"
                  onClick={() => {
                    if (!exportAllowed) {
                      onOpenUpgrade(
                        "Le téléchargement du pack complet (.txt) est réservé aux plans Pass 7 jours, Pro Mensuel, Pro Annuel et au mode BYOK. La lecture à l'écran et la copie scène par scène restent gratuites."
                      );
                      return;
                    }
                    onExportProject(project);
                  }}
                  className={`w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                    exportAllowed
                      ? 'bg-crimson hover:bg-crimson-hover text-ivory'
                      : 'border border-border-strong bg-obsidian/70 hover:border-gold/45 text-stone hover:text-ivory'
                  }`}
                >
                  {exportAllowed ? (
                    <Download className="w-4 h-4 shrink-0" />
                  ) : (
                    <Lock className="w-3.5 h-3.5 text-gold shrink-0" />
                  )}
                  <span>Télécharger le pack complet (.txt)</span>
                  {!exportAllowed && (
                    <span className="px-1.5 py-0.5 rounded border border-gold/50 bg-gold/10 text-[10px] font-mono uppercase text-gold">
                      Pro
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const filename = `${slugifyFilename(project.title)}-projet.json`;
                    downloadTextFile(
                      filename,
                      JSON.stringify(project, null, 2),
                      'application/json;charset=utf-8'
                    );
                  }}
                  className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-border-strong bg-obsidian/70 hover:border-gold/50 text-xs sm:text-sm font-medium text-ivory transition-colors cursor-pointer"
                >
                  <FileJson className="w-4 h-4 text-gold shrink-0" />
                  <span>Exporter le projet (.json)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!continuityAllowed) {
                      onOpenUpgrade(
                        'Créer une suite (Partie 2) en conservant vos personnages et votre résumé est réservé aux plans Pro et au mode BYOK.'
                      );
                      return;
                    }
                    onStartSequel(project.id);
                  }}
                  className={`w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                    continuityAllowed
                      ? 'border-gold/45 bg-gold/10 hover:bg-gold/15 text-ivory'
                      : 'border-border-strong bg-obsidian/70 hover:border-gold/40 text-stone hover:text-ivory'
                  }`}
                >
                  {continuityAllowed ? (
                    <GitBranch className="w-4 h-4 text-gold shrink-0" />
                  ) : (
                    <Lock className="w-3.5 h-3.5 text-gold shrink-0" />
                  )}
                  <span>Créer la suite / Partie 2</span>
                  {!continuityAllowed && (
                    <span className="px-1.5 py-0.5 rounded border border-gold/50 bg-gold/10 text-[10px] font-mono uppercase text-gold">
                      Pro
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!translateAllowed) {
                      onOpenUpgrade(
                        'La traduction de projet sans régénérer les scènes est réservée aux plans Pro et au mode BYOK.'
                      );
                      return;
                    }
                    setTargetLangId(project.language === 'fr' ? 'en-us' : 'fr');
                    setTargetCustomLang('');
                    setTranslateTargetProject(project);
                  }}
                  className={`w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                    translateAllowed
                      ? 'border-gold/45 bg-gold/10 hover:bg-gold/15 text-ivory'
                      : 'border-border-strong bg-obsidian/70 hover:border-gold/40 text-stone hover:text-ivory'
                  }`}
                >
                  {translateAllowed ? (
                    <Languages className="w-4 h-4 text-gold shrink-0" />
                  ) : (
                    <Lock className="w-3.5 h-3.5 text-gold shrink-0" />
                  )}
                  <span>{t.projects.translateBtn}</span>
                  {!translateAllowed && (
                    <span className="text-[10px] font-mono text-gold uppercase">
                      {t.projects.translateLockedHint}
                    </span>
                  )}
                </button>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenProject(project.id)}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-surface-hover hover:bg-border-subtle text-ivory text-xs sm:text-sm font-medium transition-colors cursor-pointer"
                  >
                    <FolderOpen className="w-4 h-4 text-gold shrink-0" />
                    <span>Ouvrir</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onDuplicateProject(project.id)}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border border-border-strong hover:border-gold/50 text-ivory text-xs sm:text-sm font-medium transition-colors cursor-pointer"
                  >
                    <Copy className="w-4 h-4 text-gold shrink-0" />
                    <span>Dupliquer</span>
                  </button>

                  {isConfirming ? (
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteProject(project.id);
                        setConfirmDeleteId(null);
                      }}
                      className="min-h-[44px] inline-flex items-center justify-center px-2 py-2 rounded-xl bg-crimson hover:bg-crimson-hover text-ivory text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Confirmer
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(project.id)}
                      className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border border-border-subtle hover:border-crimson/50 text-stone hover:text-crimson-soft hover:bg-crimson/10 text-xs sm:text-sm font-medium transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4 shrink-0" />
                      <span>Supprimer</span>
                    </button>
                  )}
                </div>

                {isConfirming && (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="w-full min-h-[40px] rounded-xl border border-border-subtle text-xs text-stone hover:text-ivory transition-colors cursor-pointer"
                  >
                    Annuler la suppression
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
