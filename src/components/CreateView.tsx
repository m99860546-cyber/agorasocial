import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Clock,
  Eye,
  EyeOff,
  Film,
  KeyRound,
  Loader2,
  Lock,
  Pause,
  Play,
  RectangleHorizontal,
  RectangleVertical,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import {
  FREE_MONTHLY_MAX_MINUTES,
  canUseContinuity,
  canUseDuration,
  formatRemainingMinutesLabel,
  type MonthlyUsage,
  type UserPlan,
} from '../lib/planService';
import {
  NARRATIVE_TONE_LABELS,
  QUICK_DURATION_PRESETS,
  STORY_STARTERS,
  STYLE_LABELS,
  clampDurationMinutes,
  computeDurationMetrics,
  formatDurationBadge,
  type AspectRatio,
  type GenerationDraft,
  type GenerationState,
  type NarrativeTone,
  type ProjectInputParams,
  type StudioProject,
  type VisualStyle,
} from '../types/studio';
import { LanguagePicker } from './LanguagePicker';
import { formatReadableDurationFromWords } from '../lib/studioExport';
import {
  VIDEO_ENGINES,
  getVideoEngine,
  type VideoEngineId,
} from '../lib/videoEngines';
import {
  EMPTY_OPTIONAL_KEYS,
  type OptionalApiKeys,
} from '../lib/apiKeysStorage';
import { ViralAnalyzerPanel } from './ViralAnalyzerPanel';
import { TikTokAnalyzerPanel } from './TikTokAnalyzerPanel';

interface CreateViewProps {
  form: ProjectInputParams;
  onChangeForm: (patch: Partial<ProjectInputParams>) => void;
  onGenerate: () => void;
  onCreateFullVideo?: () => void;
  onPause: () => void;
  onCancel: () => void;
  onRetryStep: () => void;
  onResume: () => void;
  onDiscardDraft: () => void;
  savedDraft: GenerationDraft | null;
  generation: GenerationState;
  savedCount: number;
  savedProjects: StudioProject[];
  monthlyUsage: MonthlyUsage;
  onOpenProjects: () => void;
  apiKeys: OptionalApiKeys;
  onSaveApiKeys: (keys: OptionalApiKeys) => void;
  onClearApiKeys: () => void;
  userPlan: UserPlan;
  onOpenUpgrade: (notice?: string) => void;
  onOpenByokPanel: () => void;
  byokOpenSignal: number;
  onNotify: (message: string, tone?: 'ok' | 'err') => void;
}

export const CreateView: React.FC<CreateViewProps> = ({
  form,
  onChangeForm,
  onGenerate,
  onCreateFullVideo,
  onPause,
  onCancel,
  onRetryStep,
  onResume,
  onDiscardDraft,
  savedDraft,
  generation,
  savedCount,
  savedProjects,
  monthlyUsage,
  onOpenProjects,
  apiKeys,
  onSaveApiKeys,
  onClearApiKeys,
  userPlan,
  onOpenUpgrade,
  onOpenByokPanel,
  byokOpenSignal,
  onNotify,
}) => {
  const { t } = useI18n();
  const [keysOpen, setKeysOpen] = useState(false);
  const [manualScenesOpen, setManualScenesOpen] = useState(
    Boolean(form.sceneCountOverride && form.sceneCountOverride >= 2)
  );
  const [durationText, setDurationText] = useState<string>(String(form.duration));
  const [draftKeys, setDraftKeys] = useState<OptionalApiKeys>(apiKeys);
  const [showKeyText, setShowKeyText] = useState<
    Record<'gemini' | 'fal' | 'runway' | 'openai' | 'youtubeApiKey', boolean>
  >({
    gemini: false,
    fal: false,
    runway: false,
    openai: false,
    youtubeApiKey: false,
  });
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const byokSectionRef = React.useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    if (!generation.isRunning) {
      return;
    }
    setElapsedSeconds(0);
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [generation.isRunning]);

  React.useEffect(() => {
    setDurationText(String(form.duration));
  }, [form.duration]);

  React.useEffect(() => {
    if (byokOpenSignal > 0) {
      setDraftKeys(apiKeys);
      setKeysOpen(true);
      setTimeout(() => {
        byokSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
    }
  }, [byokOpenSignal, apiKeys]);

  const selectedEngine = getVideoEngine(form.videoEngineId);
  const hasAnyExternalKey = Boolean(
    apiKeys.gemini.trim() ||
      apiKeys.fal.trim() ||
      apiKeys.runway.trim() ||
      apiKeys.openai.trim() ||
      apiKeys.youtubeApiKey.trim()
  );
  const hasByokGemini = apiKeys.gemini.trim().length >= 20;

  const metrics = computeDurationMetrics(form.duration, form.sceneCountOverride);
  const styles: VisualStyle[] = ['realiste', 'illustration', 'semi-realiste'];
  const formats: Array<{ id: AspectRatio; label: string; hint: string }> = [
    { id: '16:9', label: '16:9 (YouTube)', hint: 'Paysage cinéma' },
    { id: '9:16', label: '9:16 (vertical)', hint: 'Mobile & portrait' },
  ];

  const continuityAllowed = canUseContinuity(userPlan);
  const remainingFreeMinutes = Math.max(
    0,
    Math.round((FREE_MONTHLY_MAX_MINUTES - monthlyUsage.minutesUsed) * 100) / 100
  );
  const remainingFreeLabel = formatRemainingMinutesLabel(remainingFreeMinutes);
  const canSubmit = form.topic.trim().length >= 8 && !generation.isRunning;

  const setDuration = (rawMinutes: number) => {
    const safe = clampDurationMinutes(rawMinutes);
    setDurationText(String(safe));
    onChangeForm({ duration: safe });
  };

  const handleDurationInputChange = (raw: string) => {
    setDurationText(raw);
    const parsed = parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed >= 1) {
      onChangeForm({ duration: Math.min(240, parsed) });
    }
  };

  const handleDurationInputBlur = () => {
    const parsed = parseInt(durationText, 10);
    if (!Number.isFinite(parsed) || parsed < 1) {
      setDuration(form.duration || 10);
    } else {
      setDuration(parsed);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (canSubmit) {
      onGenerate();
    }
  };

  const draftWords = savedDraft
    ? savedDraft.completedChapters.reduce((sum, c) => sum + c.wordCount, 0)
    : 0;
  const draftHasProgress = Boolean(
    savedDraft &&
      (savedDraft.completedChapters.length > 0 || savedDraft.completedScenes.length > 0)
  );

  return (
    <div className="space-y-8 md:space-y-10">
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-center">
        <div className="lg:col-span-7 space-y-4">
          <p className="text-xs font-mono uppercase tracking-[0.22em] text-gold">
            {t.create.eyebrow}
          </p>
          <h1 className="text-3xl sm:text-4xl lg:text-[2.85rem] font-display font-semibold leading-[1.12] text-ivory">
            {t.hero.title}
          </h1>
          <p className="text-sm sm:text-base text-stone max-w-2xl leading-relaxed">
            {t.create.heroSubtitle}
          </p>
          {savedCount > 0 && (
            <div className="pt-1">
              <button
                type="button"
                onClick={onOpenProjects}
                className="text-xs sm:text-sm text-gold hover:text-gold-soft underline underline-offset-4 transition-colors cursor-pointer"
              >
                {t.create.savedProjectsLink} ({savedCount})
              </button>
            </div>
          )}
        </div>

        <div className="lg:col-span-5">
          <div className="relative overflow-hidden rounded-2xl border border-border-subtle bg-surface aspect-[16/9] shadow-2xl shadow-black/50">
            <img
              src="/src/assets/images/studio_cinema_hero_1798309314069.jpg"
              alt="Bureau de réalisation cinéma éclairé d'une lumière chaude dorée"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-obsidian/85 via-obsidian/20 to-transparent" />
            <div className="absolute bottom-3.5 left-4 right-4 flex items-center justify-between gap-2 text-[11px] font-mono text-ivory/85">
              <span>{t.create.heroBadgeLeft}</span>
              <span className="text-gold">{t.create.heroBadgeRight}</span>
            </div>
          </div>
        </div>
      </section>

      {/* Carte de reprise si un brouillon en pause existe dans localStorage */}
      {!generation.isRunning && savedDraft && (
        <section
          aria-live="polite"
          className="rounded-2xl border border-gold/50 bg-gold/5 p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-gold">
                Génération en pause · Sauvegardée en local
              </p>
              <h2 className="font-display text-xl font-semibold text-ivory">
                {savedDraft.bible.title}
              </h2>
              <p className="text-xs sm:text-sm text-stone font-mono tabular-nums">
                {savedDraft.phase === 'chapters'
                  ? `Chapitres terminés : ${savedDraft.completedChapters.length} / ${savedDraft.totalPlannedChapters} · ${draftWords.toLocaleString('fr-FR')} mots sauvegardés`
                  : `Script terminé (${draftWords.toLocaleString('fr-FR')} mots) · Scènes : ${savedDraft.completedScenes.length} / ${savedDraft.totalPlannedScenes}`}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onResume}
                className="min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-crimson hover:bg-crimson-hover text-ivory text-sm font-semibold transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4 fill-ivory" />
                Reprendre la génération
              </button>
              <button
                type="button"
                onClick={onDiscardDraft}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-border-subtle hover:border-crimson/40 text-xs text-stone hover:text-crimson-soft transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Abandonner
              </button>
            </div>
          </div>

          {draftHasProgress && (
            <div className="h-2 w-full rounded-full bg-surface-elevated overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-crimson via-crimson-soft to-gold transition-all duration-300"
                style={{
                  width: `${Math.max(
                    4,
                    Math.min(
                      99,
                      savedDraft.phase === 'chapters'
                        ? Math.round(
                            12 +
                              (savedDraft.completedChapters.length /
                                Math.max(1, savedDraft.totalPlannedChapters)) *
                                68
                          )
                        : Math.round(
                            80 +
                              (savedDraft.completedScenes.length /
                                Math.max(1, savedDraft.totalPlannedScenes)) *
                                20
                          )
                    )
                  )}%`,
                }}
              />
            </div>
          )}
        </section>
      )}

      {/* Bandeau de progression en direct */}
      {(generation.isRunning || generation.error) && (
        <section
          aria-live="polite"
          className={`rounded-2xl border p-5 sm:p-6 transition-colors ${
            generation.error
              ? 'bg-crimson/10 border-crimson/50'
              : 'bg-surface border-gold/40'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
            <div className="flex items-start gap-3">
              {generation.error ? (
                <AlertTriangle className="w-5 h-5 text-crimson-soft shrink-0 mt-0.5" />
              ) : (
                <Loader2 className="w-5 h-5 text-gold shrink-0 mt-0.5 animate-spin" />
              )}
              <div>
                <h2 className="font-sans text-base font-semibold text-ivory">
                  {generation.error
                    ? 'La génération a été interrompue'
                    : generation.scriptStepCurrent > 0
                      ? `Chapitre ${generation.scriptStepCurrent} / ${generation.scriptStepTotal} — ${generation.scriptStepLabel}`
                      : generation.sceneBatchCurrent > 0
                        ? `Découpage des scènes · Lot ${generation.sceneBatchCurrent} / ${generation.sceneBatchTotal}`
                        : generation.currentMessage}
                </h2>
                <p className="text-xs sm:text-sm text-stone mt-0.5 tabular-nums font-mono">
                  {generation.error
                    ? `${generation.error}${elapsedSeconds > 0 && !generation.error.includes(' s)') && !generation.error.includes(' s /') ? ` (Temps écoulé : ${elapsedSeconds} s)` : ''}`
                    : `${generation.wordsGenerated.toLocaleString('fr-FR')} / ~${generation.targetWords.toLocaleString('fr-FR')} mots · ~${formatReadableDurationFromWords(generation.wordsGenerated)} à 150 mots/min · ${elapsedSeconds} s`}
                </p>
              </div>
            </div>

            {generation.isRunning ? (
              <button
                type="button"
                onClick={onPause}
                className="min-h-[44px] self-start sm:self-center inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-gold/50 bg-gold/10 hover:bg-gold/20 text-xs sm:text-sm font-medium text-ivory transition-colors cursor-pointer"
              >
                <Pause className="w-4 h-4 text-gold" />
                Mettre en pause
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
                {(generation.errorCode === 'missing_key' || generation.errorCode === 'auth') && (
                  <button
                    type="button"
                    onClick={onOpenByokPanel}
                    className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-gold/60 bg-gold/10 hover:bg-gold/20 text-xs sm:text-sm font-semibold text-gold transition-colors cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    Ouvrir Clés API
                  </button>
                )}
                <button
                  type="button"
                  onClick={onRetryStep}
                  className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-crimson hover:bg-crimson-hover text-xs sm:text-sm font-medium text-ivory transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Réessayer cette étape
                </button>
              </div>
            )}
          </div>

          <div className="space-y-1.5 mb-5">
            <div className="flex items-center justify-between text-[11px] font-mono text-stone tabular-nums">
              <span>
                {generation.scriptStepCurrent > 0
                  ? `Chapitre ${generation.scriptStepCurrent} / ${generation.scriptStepTotal}`
                  : generation.sceneBatchCurrent > 0
                    ? `Scènes · Lot ${generation.sceneBatchCurrent} / ${generation.sceneBatchTotal}`
                    : 'Progression globale'}
              </span>
              <span className="text-gold">
                {Math.min(100, Math.max(0, generation.progressPercent))}%
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-surface-elevated overflow-hidden">
              <div
                className={`h-full transition-all duration-500 ${
                  generation.error
                    ? 'bg-crimson'
                    : 'bg-gradient-to-r from-crimson via-crimson-soft to-gold'
                }`}
                style={{ width: `${Math.max(4, Math.min(100, generation.progressPercent))}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {generation.steps.map((step) => (
              <div
                key={step.id}
                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-xs ${
                  step.status === 'done'
                    ? 'border-gold/30 bg-gold/5 text-ivory'
                    : step.status === 'active'
                      ? 'border-crimson/50 bg-crimson/10 text-ivory'
                      : step.status === 'error'
                        ? 'border-crimson/60 bg-crimson/15 text-ivory'
                        : 'border-border-subtle bg-obsidian/40 text-stone-dim'
                }`}
              >
                <span className="shrink-0">
                  {step.status === 'done' && <Check className="w-3.5 h-3.5 text-gold" />}
                  {step.status === 'active' && (
                    <Loader2 className="w-3.5 h-3.5 text-crimson-soft animate-spin" />
                  )}
                  {step.status === 'error' && (
                    <AlertTriangle className="w-3.5 h-3.5 text-crimson-soft" />
                  )}
                  {step.status === 'pending' && (
                    <span className="block w-2 h-2 rounded-full bg-border-strong ml-0.5 mr-0.5" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{step.label}</div>
                  {step.detail && (
                    <div className="text-[11px] font-mono text-stone truncate tabular-nums">
                      {step.detail}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <TikTokAnalyzerPanel
        language={form.language}
        customLanguageName={form.customLanguageName}
        onApplySimilarVideo={(patch) => {
          if (typeof patch.duration === 'number') {
            setDurationText(String(clampDurationMinutes(patch.duration)));
          }
          onChangeForm(patch);
        }}
        onOpenByokPanel={onOpenByokPanel}
        onNotify={onNotify}
      />

      <ViralAnalyzerPanel
        language={form.language}
        customLanguageName={form.customLanguageName}
        externalYoutubeApiKey={apiKeys.youtubeApiKey}
        onYoutubeApiKeyChange={(ytKey) =>
          onSaveApiKeys({ ...apiKeys, youtubeApiKey: ytKey })
        }
        onApplyTopic={(idea) => onChangeForm({ topic: idea })}
        onApplyDuration={(duration) => setDuration(duration)}
        onOpenByokPanel={onOpenByokPanel}
        onNotify={onNotify}
      />

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-border-subtle bg-surface p-5 sm:p-7 space-y-6 shadow-xl shadow-black/40"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* Colonne gauche sur ordinateur : Sujet, Durée & Langue du script */}
          <div className="lg:col-span-7 space-y-6">
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                <label htmlFor="story-topic" className="text-sm font-semibold text-ivory">
                  {t.create.topicLabel}
                </label>
                <span className="text-[11px] font-mono text-stone tabular-nums">
                  {form.topic.trim().length} / 2 000
                </span>
              </div>
              <textarea
                id="story-topic"
                rows={5}
                maxLength={2000}
                value={form.topic}
                onChange={(e) => onChangeForm({ topic: e.target.value })}
                disabled={generation.isRunning}
                placeholder={t.create.topicPlaceholder}
                className="w-full rounded-xl bg-obsidian border border-border-subtle focus:border-gold px-4 py-3.5 text-base text-ivory placeholder:text-stone-dim leading-relaxed resize-y transition-colors disabled:opacity-60"
              />

              <div className="space-y-2 pt-1">
                <p className="text-[11px] font-mono uppercase tracking-wider text-stone-dim">
                  {t.create.startersTitle}
                </p>
                <div className="flex flex-wrap gap-2">
                  {STORY_STARTERS.map((starter, idx) => (
                    <button
                      key={idx}
                      type="button"
                      disabled={generation.isRunning}
                      onClick={() => onChangeForm({ topic: starter })}
                      className="min-h-[42px] w-full sm:w-auto text-left text-xs text-stone hover:text-ivory bg-surface-elevated hover:bg-surface-hover border border-border-subtle hover:border-gold/40 rounded-lg px-3 py-2 transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      #{idx + 1} · {starter.slice(0, 50)}…
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Durée flexible (1 à 120+ min) avec contrôle plan Gratuit / BYOK / Pro */}
            <div className="space-y-4 pt-5 border-t border-border-subtle">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-ivory">
                  <Clock className="w-4 h-4 text-gold" />
                  <span>{t.create.durationTitle}</span>
                </div>
                <span className="font-mono text-sm font-semibold text-gold tabular-nums">
                  {formatDurationBadge(form.duration)}
                </span>
              </div>

              {savedProjects.length > 0 && (
                <div className="pt-3 border-t border-border-subtle space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="continuity-source-select"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-ivory"
                    >
                      {!continuityAllowed && <Lock className="w-3.5 h-3.5 text-gold shrink-0" />}
                      <span>Continuité narrative (fiches &amp; résumé)</span>
                    </label>
                    {!continuityAllowed && (
                      <span className="px-1.5 py-0.5 rounded border border-gold/50 bg-gold/10 text-[10px] font-mono uppercase tracking-wider text-gold">
                        Pro
                      </span>
                    )}
                  </div>

                  {continuityAllowed ? (
                    <select
                      id="continuity-source-select"
                      value={form.sourceContinuityProjectId ?? ''}
                      disabled={generation.isRunning}
                      onChange={(e) =>
                        onChangeForm({
                          sourceContinuityProjectId: e.target.value || null,
                        })
                      }
                      className="w-full min-h-[42px] rounded-xl bg-obsidian border border-border-strong focus:border-gold px-3.5 py-2 text-xs text-ivory cursor-pointer disabled:opacity-60"
                    >
                      <option value="">Nouveau projet indépendant</option>
                      {savedProjects.map((proj) => (
                        <option key={proj.id} value={proj.id}>
                          Réutiliser : {proj.title} ({proj.characters.length} pers.)
                        </option>
                      ))}
                    </select>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenUpgrade(
                          'La réutilisation des fiches personnages et la continuité narrative sont réservées aux plans Pro et au mode BYOK. En plan Gratuit, chaque projet reste indépendant.'
                        )
                      }
                      className="w-full min-h-[42px] flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-obsidian/55 hover:border-gold/45 px-3.5 py-2 text-xs text-stone hover:text-ivory transition-colors cursor-pointer"
                    >
                      <span className="truncate">
                        Projet indépendant (réutilisation des personnages verrouillée)
                      </span>
                      <span className="inline-flex items-center gap-1 shrink-0 font-mono text-[10px] uppercase text-gold">
                        <Lock className="w-3 h-3" />
                        Pro
                      </span>
                    </button>
                  )}
                </div>
              )}

              {userPlan === 'free' && (
                <div
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                    remainingFreeMinutes <= 0
                      ? 'border-crimson/50 bg-crimson/10'
                      : 'border-gold/30 bg-gold/5'
                  }`}
                >
                  <p className="text-ivory/90 leading-relaxed tabular-nums">
                    {t.create.durationFreeNote
                      .replace('{remainingLabel}', remainingFreeLabel)
                      .replace(
                        '{remaining}',
                        Number.isInteger(remainingFreeMinutes)
                          ? String(remainingFreeMinutes)
                          : String(remainingFreeMinutes).replace('.', ',')
                      )}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenUpgrade(
                        `Budget mensuel du plan Gratuit : ${monthlyUsage.minutesUsed} / ${FREE_MONTHLY_MAX_MINUTES} min utilisées (${remainingFreeLabel}).`
                      )
                    }
                    className="font-mono text-gold hover:text-gold-soft underline underline-offset-4 cursor-pointer shrink-0 self-start sm:self-center"
                  >
                    {t.create.unlockLongVideos}
                  </button>
                </div>
              )}

              {/* Raccourcis rapides */}
              <div className="flex flex-wrap gap-2">
                {QUICK_DURATION_PRESETS.map((preset) => {
                  const active = form.duration === preset;
                  const durationCheck = canUseDuration(preset, userPlan);
                  const locked =
                    !durationCheck.allowed ||
                    (userPlan === 'free' && remainingFreeMinutes <= 0);
                  return (
                    <button
                      key={preset}
                      type="button"
                      disabled={generation.isRunning}
                      onClick={() => {
                        if (locked) {
                          const notice =
                            durationCheck.reason === 'monthly_quota_exceeded' ||
                            remainingFreeMinutes <= 0
                              ? `Plafond mensuel du plan Gratuit atteint (${durationCheck.minutesUsed} / ${FREE_MONTHLY_MAX_MINUTES} min utilisées) — ${formatRemainingMinutesLabel(durationCheck.remainingMinutes)}.`
                              : `${t.alerts.durationLockedFree} (${formatRemainingMinutesLabel(durationCheck.remainingMinutes)}).`;
                          onOpenUpgrade(notice);
                          return;
                        }
                        setDuration(preset);
                      }}
                      className={`min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border font-mono text-xs sm:text-sm font-medium tabular-nums transition-all cursor-pointer disabled:opacity-50 ${
                        locked
                          ? 'border-border-subtle bg-obsidian/40 text-stone-dim hover:border-gold/40 hover:text-stone'
                          : active
                            ? 'border-gold bg-gold/15 text-gold'
                            : 'border-border-subtle bg-obsidian/70 text-stone hover:border-border-strong hover:text-ivory'
                      }`}
                    >
                      {locked && <Lock className="w-3 h-3 text-gold/80 shrink-0" />}
                      <span>{preset} min</span>
                    </button>
                  );
                })}
              </div>

              {/* Curseur + saisie numérique exacte */}
              <div className="rounded-xl border border-border-subtle bg-obsidian/70 p-4 space-y-3.5">
                <div className="flex items-center gap-4">
                  <input
                    type="range"
                    min={1}
                    max={120}
                    step={1}
                    disabled={generation.isRunning}
                    value={Math.min(120, Math.max(1, form.duration))}
                    onChange={(e) => setDuration(Number(e.target.value))}
                    aria-label="Curseur de durée en minutes"
                    className="flex-1 accent-[#C9A24B] h-2 cursor-pointer"
                  />

                  <div className="flex items-center gap-1.5 shrink-0">
                    <input
                      id="custom-duration-input"
                      type="number"
                      min={1}
                      max={240}
                      step={1}
                      inputMode="numeric"
                      disabled={generation.isRunning}
                      value={durationText}
                      onChange={(e) => handleDurationInputChange(e.target.value)}
                      onBlur={handleDurationInputBlur}
                      aria-label="Durée exacte en minutes"
                      className="w-20 min-h-[44px] rounded-lg bg-surface border border-border-strong focus:border-gold px-2.5 text-center font-mono text-sm font-semibold text-ivory tabular-nums"
                    />
                    <span className="text-xs font-mono text-stone">min</span>
                  </div>
                </div>

                {/* Calculs en direct à 150 mots/min */}
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border-subtle text-xs">
                  <div>
                    <p className="text-[10px] font-mono uppercase tracking-wider text-stone-dim">
                      Mots cible
                    </p>
                    <p className="font-mono text-sm font-semibold text-ivory tabular-nums mt-0.5">
                      ~{metrics.targetWords.toLocaleString('fr-FR')}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-mono uppercase tracking-wider text-stone-dim">
                      Scènes estimées
                    </p>
                    <p className="font-mono text-sm font-semibold text-gold tabular-nums mt-0.5">
                      {metrics.estimatedScenes} scènes
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-mono uppercase tracking-wider text-stone-dim">
                      Chapitres IA
                    </p>
                    <p className="font-mono text-sm font-semibold text-ivory tabular-nums mt-0.5">
                      {metrics.isSingleShot ? '1 appel' : `${metrics.chapterCount} blocs`}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <p className="text-[11px] text-stone">
                    Base 150 mots/min · {metrics.secondsPerSceneLabel}
                    {form.duration > 15 && (
                      <span className="text-gold/90 ml-1">
                        · Reprise automatique activée en local
                      </span>
                    )}
                  </p>
                  <button
                    type="button"
                    disabled={generation.isRunning}
                    onClick={() => {
                      const nextOpen = !manualScenesOpen;
                      setManualScenesOpen(nextOpen);
                      if (!nextOpen) {
                        onChangeForm({ sceneCountOverride: null });
                      } else if (!form.sceneCountOverride) {
                        onChangeForm({ sceneCountOverride: metrics.estimatedScenes });
                      }
                    }}
                    className="inline-flex items-center gap-1.5 text-[11px] font-mono text-gold hover:text-gold-soft cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3 h-3" />
                    <span>
                      {manualScenesOpen ? 'Réglage auto des scènes' : 'Ajuster le nombre de scènes'}
                    </span>
                  </button>
                </div>

                {manualScenesOpen && (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border-subtle">
                    <label htmlFor="manual-scenes-input" className="text-xs text-ivory/90">
                      Nombre exact de scènes souhaité :
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id="manual-scenes-input"
                        type="number"
                        min={2}
                        max={480}
                        step={1}
                        inputMode="numeric"
                        disabled={generation.isRunning}
                        value={form.sceneCountOverride ?? metrics.estimatedScenes}
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10);
                          onChangeForm({
                            sceneCountOverride: Number.isFinite(val)
                              ? Math.max(2, Math.min(480, val))
                              : null,
                          });
                        }}
                        className="w-24 min-h-[40px] rounded-lg bg-surface border border-border-strong focus:border-gold px-2.5 text-center font-mono text-sm text-ivory tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setManualScenesOpen(false);
                          onChangeForm({ sceneCountOverride: null });
                        }}
                        className="text-[11px] text-stone hover:text-ivory underline cursor-pointer"
                      >
                        Auto
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="pt-4 border-t border-border-subtle">
              <LanguagePicker
                value={form.language}
                customValue={form.customLanguageName}
                disabled={generation.isRunning}
                onChange={(language, customLanguageName) =>
                  onChangeForm({ language, customLanguageName })
                }
              />
            </div>
          </div>

          {/* Colonne droite sur ordinateur : Ton narratif, Style visuel, Format & Moteur vidéo IA */}
          <div className="lg:col-span-5 space-y-6 pt-5 lg:pt-0 border-t lg:border-t-0 lg:border-s border-border-subtle lg:ps-7">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 text-sm font-semibold text-ivory">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-gold" />
                  <span>Ton narratif</span>
                </div>
                <span className="text-[10px] font-mono uppercase tracking-wider text-gold">
                  Mode gratuit actif
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(['dramatique', 'narratif', 'documentaire', 'suspense'] as NarrativeTone[]).map(
                  (toneId) => {
                    const active = (form.tone ?? 'dramatique') === toneId;
                    return (
                      <button
                        key={toneId}
                        type="button"
                        disabled={generation.isRunning}
                        onClick={() => onChangeForm({ tone: toneId })}
                        className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs sm:text-sm font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                          active
                            ? 'border-gold bg-gold/15 text-gold'
                            : 'border-border-subtle bg-obsidian/70 text-stone hover:border-border-strong hover:text-ivory'
                        }`}
                      >
                        <span className="block font-semibold">{NARRATIVE_TONE_LABELS[toneId].label}</span>
                        <span className="block text-[10px] font-normal text-stone-dim leading-tight mt-0.5">
                          {NARRATIVE_TONE_LABELS[toneId].hint}
                        </span>
                      </button>
                    );
                  }
                )}
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-border-subtle">
              <div className="flex items-center gap-2 text-sm font-semibold text-ivory">
                <Clapperboard className="w-4 h-4 text-gold" />
                <span>Style visuel</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 gap-2.5">
                {styles.map((styleId) => {
                  const info = STYLE_LABELS[styleId];
                  const active = form.visualStyle === styleId;
                  return (
                    <button
                      key={styleId}
                      type="button"
                      disabled={generation.isRunning}
                      onClick={() => onChangeForm({ visualStyle: styleId })}
                      className={`rounded-xl border p-3.5 text-left transition-all cursor-pointer disabled:opacity-50 ${
                        active
                          ? 'border-gold bg-gold/10 text-ivory'
                          : 'border-border-subtle bg-obsidian/70 text-stone hover:border-border-strong hover:text-ivory'
                      }`}
                    >
                      <div className="text-sm font-medium text-ivory">{info.label}</div>
                      <div className="text-xs text-stone mt-0.5 leading-relaxed">{info.hint}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-border-subtle">
              <div className="flex items-center gap-2 text-sm font-semibold text-ivory">
                <Film className="w-4 h-4 text-gold" />
                <span>Format</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {formats.map((fmt) => {
                  const active = form.aspectRatio === fmt.id;
                  const Icon = fmt.id === '16:9' ? RectangleHorizontal : RectangleVertical;
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      disabled={generation.isRunning}
                      onClick={() => onChangeForm({ aspectRatio: fmt.id })}
                      className={`min-h-[52px] rounded-xl border px-3 py-3 text-left transition-all cursor-pointer disabled:opacity-50 ${
                        active
                          ? 'border-gold bg-gold/10 text-ivory'
                          : 'border-border-subtle bg-obsidian/70 text-stone hover:border-border-strong hover:text-ivory'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-sm font-medium text-ivory">
                        <Icon className="w-3.5 h-3.5 text-gold shrink-0" />
                        <span className="truncate">{fmt.id}</span>
                      </div>
                      <div className="text-[11px] text-stone mt-0.5 truncate">{fmt.hint}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-border-subtle">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-ivory">
                  <Video className="w-4 h-4 text-gold" />
                  <label htmlFor="video-engine-select">Moteur vidéo IA</label>
                </div>
                <span className="text-[11px] font-mono text-gold">
                  {selectedEngine.minDurationSec}–{selectedEngine.maxDurationSec} s ·{' '}
                  {selectedEngine.providerLabel}
                </span>
              </div>

              <select
                id="video-engine-select"
                value={form.videoEngineId}
                disabled={generation.isRunning}
                onChange={(e) =>
                  onChangeForm({ videoEngineId: e.target.value as VideoEngineId })
                }
                className="w-full min-h-[48px] rounded-xl bg-obsidian border border-border-subtle focus:border-gold px-4 py-3 text-sm text-ivory cursor-pointer disabled:opacity-60"
              >
                {VIDEO_ENGINES.map((engine) => (
                  <option key={engine.id} value={engine.id}>
                    {engine.name} ({engine.tagline})
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={generation.isRunning || !selectedEngine.supportsNativeAudio}
                onClick={() =>
                  onChangeForm({ nativeAudioEnabled: !form.nativeAudioEnabled })
                }
                className={`w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-medium transition-colors cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${
                  selectedEngine.supportsNativeAudio && form.nativeAudioEnabled
                    ? 'border-gold bg-gold/10 text-ivory'
                    : 'border-border-subtle bg-obsidian/70 text-stone hover:text-ivory'
                }`}
              >
                {selectedEngine.supportsNativeAudio && form.nativeAudioEnabled ? (
                  <>
                    <Volume2 className="w-4 h-4 text-gold shrink-0" />
                    <span>Audio natif activé (ambiance)</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="w-4 h-4 text-gold shrink-0" />
                    <span>
                      {selectedEngine.supportsNativeAudio
                        ? 'Audio coupé (pour voix off)'
                        : 'Moteur muet (voix off)'}
                    </span>
                  </>
                )}
              </button>

              <p className="text-xs text-stone leading-relaxed">
                Les prompts anglais de toutes les scènes s&apos;adaptent automatiquement à{' '}
                <strong className="text-ivory font-medium">{selectedEngine.name}</strong> (durée,
                mouvement caméra, format {form.aspectRatio} et mode audio). Mode gratuit par défaut :
                copiez simplement chaque prompt optimisé.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-border-subtle">
          <p className="text-xs text-stone leading-relaxed">
            Production estimée :{' '}
            <span className="font-mono text-ivory tabular-nums">
              {formatDurationBadge(form.duration)}
            </span>{' '}
            ·{' '}
            <span className="font-mono text-ivory tabular-nums">
              ~{metrics.targetWords.toLocaleString('fr-FR')} mots
            </span>{' '}
            ·{' '}
            <span className="font-mono text-gold tabular-nums">
              {metrics.sceneRangeLabel}
            </span>
          </p>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
            {onCreateFullVideo && (
              <button
                type="button"
                disabled={!canSubmit}
                onClick={onCreateFullVideo}
                className="w-full sm:w-auto min-h-[52px] inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl border border-gold/60 bg-gold/12 hover:bg-gold/20 disabled:bg-surface-elevated disabled:text-stone-dim disabled:border-border-subtle text-gold text-sm sm:text-base font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                <Film className="w-4 h-4 shrink-0" />
                <span>Créer la vidéo complète</span>
              </button>
            )}

            <button
              type="submit"
              disabled={!canSubmit}
              className="w-full sm:w-auto min-h-[52px] inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-xl bg-crimson hover:bg-crimson-hover disabled:bg-surface-elevated disabled:text-stone-dim disabled:border disabled:border-border-subtle text-ivory text-base font-semibold transition-colors shadow-lg shadow-crimson/20 cursor-pointer disabled:cursor-not-allowed"
            >
              {generation.isRunning ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {t.create.generatingBtn}
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  {t.btn.generate}
                </>
              )}
            </button>
          </div>
        </div>

        {/* Retour temps réel sous le bouton pendant la génération */}
        {generation.isRunning && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-xl border border-gold/40 bg-obsidian/80 px-4 py-3.5 space-y-2.5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Loader2 className="w-4 h-4 text-gold animate-spin shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-semibold text-ivory truncate">
                    {generation.phaseLabel || generation.currentMessage || 'Préparation…'}
                  </p>
                  <p className="text-[11px] font-mono text-stone tabular-nums">
                    Temps écoulé : {elapsedSeconds} s · {Math.min(100, Math.max(0, generation.progressPercent))}%
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onCancel}
                className="min-h-[40px] self-start sm:self-center inline-flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-xl border border-crimson/55 bg-crimson/10 hover:bg-crimson/20 text-xs font-semibold text-ivory transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5 text-crimson-soft" />
                <span>Annuler</span>
              </button>
            </div>

            <div className="h-1.5 w-full rounded-full bg-surface-elevated overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-crimson via-crimson-soft to-gold transition-all duration-300"
                style={{ width: `${Math.max(4, Math.min(100, generation.progressPercent))}%` }}
              />
            </div>
          </div>
        )}

        {/* Message d'erreur exact + Réessayer cette étape juste sous le bouton */}
        {!generation.isRunning && generation.error && (
          <div
            role="alert"
            className="rounded-xl border border-crimson/55 bg-crimson/10 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertTriangle className="w-4 h-4 text-crimson-soft shrink-0 mt-0.5" />
              <div className="min-w-0 space-y-0.5">
                {generation.failedStep && (
                  <p className="text-[11px] font-mono uppercase tracking-wider text-gold">
                    {generation.failedStep}
                  </p>
                )}
                <p className="text-xs sm:text-sm text-ivory break-words">
                  {generation.error}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 self-start sm:self-center shrink-0">
              {(generation.errorCode === 'missing_key' || generation.errorCode === 'auth') && (
                <button
                  type="button"
                  onClick={onOpenByokPanel}
                  className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-gold/60 bg-gold/10 hover:bg-gold/20 text-xs sm:text-sm font-semibold text-gold transition-colors cursor-pointer shrink-0"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Ouvrir Clés API</span>
                </button>
              )}
              <button
                type="button"
                onClick={onRetryStep}
                className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-crimson hover:bg-crimson-hover text-xs sm:text-sm font-semibold text-ivory transition-colors cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Réessayer cette étape</span>
              </button>
            </div>
          </div>
        )}
      </form>

      {/* Section Clés API / Mode BYOK (optionnel) enregistrée uniquement en local dans le navigateur */}
      <section
        ref={byokSectionRef}
        className="rounded-2xl border border-border-subtle bg-surface overflow-hidden"
      >
        <button
          type="button"
          onClick={() => {
            setDraftKeys(apiKeys);
            setKeysOpen((prev) => !prev);
          }}
          className="w-full min-h-[56px] px-5 sm:px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-surface-elevated/60 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <KeyRound className="w-4 h-4 text-gold shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-semibold text-ivory">
                {t.create.apiKeysTitle}
              </div>
              <div className="text-xs text-stone truncate">
                {hasByokGemini
                  ? t.create.apiKeysSubByok
                  : hasAnyExternalKey
                    ? 'Clé(s) externe(s) enregistrée(s) localement dans votre navigateur'
                    : t.create.apiKeysSubFree}
              </div>
            </div>
          </div>
          {keysOpen ? (
            <ChevronUp className="w-4 h-4 text-stone shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-stone shrink-0" />
          )}
        </button>

        {keysOpen && (
          <div className="px-5 sm:px-6 pb-6 pt-2 border-t border-border-subtle space-y-5">
            <div className="rounded-xl border border-gold/30 bg-gold/5 px-4 py-3 text-xs text-ivory/90 leading-relaxed">
              {t.create.apiKeysByokHint}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {(
                [
                  {
                    id: 'gemini' as const,
                    label: t.create.geminiKeyLabel,
                    hint: t.create.geminiKeyHint,
                    placeholder: 'AIza...',
                  },
                  {
                    id: 'fal' as const,
                    label: 'fal.ai',
                    hint: 'Kling, Seedance, Hailuo, Luma, Wan, LTX-2.3, PixVerse, Pika',
                    placeholder: 'fal_...',
                  },
                  {
                    id: 'runway' as const,
                    label: 'Runway',
                    hint: 'Runway Gen-4.5',
                    placeholder: 'key_...',
                  },
                  {
                    id: 'openai' as const,
                    label: 'OpenAI',
                    hint: 'OpenAI Sora 2',
                    placeholder: 'sk-...',
                  },
                ] as const
              ).map((field) => (
                <div key={field.id} className="space-y-1.5">
                  <label
                    htmlFor={`opt-key-${field.id}`}
                    className={`block text-xs font-semibold ${
                      field.id === 'gemini' ? 'text-gold' : 'text-ivory'
                    }`}
                  >
                    {field.label}
                  </label>
                  <p className="text-[11px] text-stone-dim leading-snug min-h-[28px]">
                    {field.hint}
                  </p>
                  <div className="relative">
                    <input
                      id={`opt-key-${field.id}`}
                      type={showKeyText[field.id] ? 'text' : 'password'}
                      autoComplete="off"
                      value={draftKeys[field.id]}
                      onChange={(e) =>
                        setDraftKeys((prev) => ({ ...prev, [field.id]: e.target.value }))
                      }
                      placeholder={field.placeholder}
                      className={`w-full min-h-[44px] rounded-xl bg-obsidian border pl-3.5 pr-10 py-2 font-mono text-xs text-ivory placeholder:text-stone-dim ${
                        field.id === 'gemini'
                          ? 'border-gold/50 focus:border-gold'
                          : 'border-border-subtle focus:border-gold'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setShowKeyText((prev) => ({
                          ...prev,
                          [field.id]: !prev[field.id],
                        }))
                      }
                      aria-label={showKeyText[field.id] ? 'Masquer' : 'Afficher'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone hover:text-ivory p-1 cursor-pointer"
                    >
                      {showKeyText[field.id] ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-border-subtle space-y-1.5">
              <label
                htmlFor="opt-key-youtubeApiKey"
                className="block text-xs font-semibold text-ivory"
              >
                YouTube Data API v3 (YOUTUBE_API_KEY)
              </label>
              <p className="text-[11px] text-stone-dim leading-snug">
                Optionnel — charge automatiquement les vidéos récentes lors de l&apos;audit d&apos;une chaîne YouTube. Ne débloque pas les durées 4–120 min (réservées à la clé Gemini BYOK ou au plan Pro).
              </p>
              <div className="relative">
                <input
                  id="opt-key-youtubeApiKey"
                  type={showKeyText.youtubeApiKey ? 'text' : 'password'}
                  autoComplete="off"
                  value={draftKeys.youtubeApiKey}
                  onChange={(e) =>
                    setDraftKeys((prev) => ({ ...prev, youtubeApiKey: e.target.value }))
                  }
                  placeholder="AIza..."
                  className="w-full min-h-[44px] rounded-xl bg-obsidian border border-border-subtle focus:border-gold pl-3.5 pr-10 py-2 font-mono text-xs text-ivory placeholder:text-stone-dim"
                />
                <button
                  type="button"
                  onClick={() =>
                    setShowKeyText((prev) => ({
                      ...prev,
                      youtubeApiKey: !prev.youtubeApiKey,
                    }))
                  }
                  aria-label={showKeyText.youtubeApiKey ? 'Masquer' : 'Afficher'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone hover:text-ivory p-1 cursor-pointer"
                >
                  {showKeyText.youtubeApiKey ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-border-subtle">
              <button
                type="button"
                onClick={() => {
                  setDraftKeys({ ...EMPTY_OPTIONAL_KEYS });
                  onClearApiKeys();
                }}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-border-subtle hover:border-crimson/40 text-xs text-stone hover:text-crimson-soft cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {t.create.clearKeysBtn}
              </button>

              <button
                type="button"
                onClick={() => onSaveApiKeys(draftKeys)}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-crimson hover:bg-crimson-hover text-ivory text-xs sm:text-sm font-semibold cursor-pointer"
              >
                <Check className="w-4 h-4" />
                {t.create.saveKeysBtn}
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
