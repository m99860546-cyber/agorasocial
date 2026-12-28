import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  MoveRight,
  RotateCcw,
  Sparkles,
  Video,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type { SceneCard, StudioProject, ThumbnailConcept } from '../types/studio';
import { ThumbnailStudio } from './ThumbnailStudio';
import { copyTextToClipboard, downloadDataUrl, slugifyFilename } from '../lib/studioExport';
import { boostScene, generateSceneImage } from '../lib/studioApi';
import { computeRetentionReport } from '../lib/retentionScore';
import {
  DEFAULT_VIDEO_ENGINE_ID,
  VIDEO_ENGINES,
  buildOptimizedVideoPrompt,
  getVideoEngine,
  type VideoEngineId,
} from '../lib/videoEngines';
import { resolveLanguage } from '../lib/languages';
import {
  hasExternalPaidKeyConfigured,
  type OptionalApiKeys,
} from '../lib/apiKeysStorage';

interface ScenesViewProps {
  project: StudioProject;
  apiKeys: OptionalApiKeys;
  onSaveSceneImage: (sceneNumber: number, imageUrl: string) => void;
  onUpdateProjectVideoSettings: (patch: {
    videoEngineId?: VideoEngineId;
    nativeAudioEnabled?: boolean;
  }) => void;
  onUpdateSceneVideoSettings: (
    sceneNumber: number,
    patch: Partial<
      Pick<
        SceneCard,
        'videoEngineOverride' | 'clipDurationSec' | 'nativeAudioOverride' | 'budgetMode'
      >
    >
  ) => void;
  onUpdateScene?: (sceneNumber: number, patch: Partial<SceneCard>) => void;
  onSaveThumbnailConcepts: (concepts: ThumbnailConcept[]) => void;
  onNotify: (message: string, tone?: 'ok' | 'err') => void;
}

const REVEAL_KEYWORDS = [
  'révél',
  'revel',
  'vérité',
  'verite',
  'truth',
  'secret',
  'découvr',
  'decouvr',
  'discover',
  'avou',
  'confess',
  'mensonge',
  'lie',
  'preuve',
  'proof',
  'trahi',
  'betray',
  'en réalité',
  'actually',
  'jamais',
  'jamás',
  'shock',
  'choc',
  'stupeur',
  'effroi',
  'boulevers',
  'verdad',
  'secreto',
  'descobert',
  'حقيقة',
  'سر',
  'اكتشف',
];

function detectRevealSceneNumber(scenes: SceneCard[]): number | null {
  if (scenes.length <= 3) return null;
  const startIdx = Math.max(3, Math.floor(scenes.length * 0.52));
  const endIdx = Math.min(scenes.length - 1, Math.ceil(scenes.length * 0.88));
  let bestScene: SceneCard | null = null;
  let bestScore = 0;

  for (let i = startIdx; i <= endIdx; i++) {
    const sc = scenes[i];
    if (!sc) continue;
    const haystack = `${sc.scriptExcerpt} ${sc.emotion}`.toLowerCase();
    let score = 0;
    for (const kw of REVEAL_KEYWORDS) {
      if (haystack.includes(kw)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestScene = sc;
    }
  }

  if (bestScene) return bestScene.number;
  const fallbackIdx = Math.min(scenes.length - 1, Math.max(3, Math.round(scenes.length * 0.7)));
  return scenes[fallbackIdx]?.number ?? null;
}

function getEffectiveBudgetMode(
  scene: SceneCard,
  revealSceneNum: number | null
): 'video' | 'image' {
  if (scene.budgetMode === 'video' || scene.budgetMode === 'image') {
    return scene.budgetMode;
  }
  if (scene.number <= 3 || (revealSceneNum !== null && scene.number === revealSceneNum)) {
    return 'video';
  }
  return 'image';
}

function parseTimecodeSec(tc: string): number {
  const parts = tc.trim().split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function estimateSceneDurationSec(scene: SceneCard): number {
  if (scene.clipDurationSec && scene.clipDurationSec >= 1) {
    return Math.round(scene.clipDurationSec);
  }
  const diff = Math.round(parseTimecodeSec(scene.timecodeEnd) - parseTimecodeSec(scene.timecodeStart));
  if (diff >= 1) return Math.min(25, Math.max(8, diff));
  const words = scene.scriptExcerpt.trim().split(/\s+/).filter(Boolean).length;
  return Math.min(25, Math.max(8, Math.round((words / 150) * 60)));
}

export const ScenesView: React.FC<ScenesViewProps> = ({
  project,
  apiKeys,
  onSaveSceneImage,
  onUpdateProjectVideoSettings,
  onUpdateSceneVideoSettings,
  onUpdateScene,
  onSaveThumbnailConcepts,
  onNotify,
}) => {
  const [selectedCharacter, setSelectedCharacter] = useState<string>('ALL');
  const [selectedLocation, setSelectedLocation] = useState<string>('ALL');
  const [budgetFilter, setBudgetFilter] = useState<'ALL' | 'video' | 'image'>('ALL');
  const [copiedSceneNum, setCopiedSceneNum] = useState<number | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);
  const [generatingSceneNum, setGeneratingSceneNum] = useState<number | null>(null);
  const [boostingSceneNum, setBoostingSceneNum] = useState<number | null>(null);
  const [sceneErrors, setSceneErrors] = useState<Record<number, string>>({});

  const defaultEngineId = project.videoEngineId ?? DEFAULT_VIDEO_ENGINE_ID;
  const defaultEngine = getVideoEngine(defaultEngineId);
  const defaultNativeAudio = Boolean(project.nativeAudioEnabled);
  const resolvedLang = useMemo(
    () => resolveLanguage(project.language, project.customLanguageName),
    [project.language, project.customLanguageName]
  );
  const isRtl = Boolean(project.isRtl ?? resolvedLang.rtl);

  const retentionReport = useMemo(() => computeRetentionReport(project), [project]);

  const revealSceneNum = useMemo(
    () => detectRevealSceneNumber(project.scenes),
    [project.scenes]
  );

  const budgetStats = useMemo(() => {
    let videoCount = 0;
    let imageCount = 0;
    let manualOverrideCount = 0;
    for (const scene of project.scenes) {
      if (scene.budgetMode) manualOverrideCount += 1;
      if (getEffectiveBudgetMode(scene, revealSceneNum) === 'video') {
        videoCount += 1;
      } else {
        imageCount += 1;
      }
    }
    return { videoCount, imageCount, manualOverrideCount };
  }, [project.scenes, revealSceneNum]);

  const filteredScenes = useMemo(() => {
    return project.scenes.filter((scene) => {
      const charOk =
        selectedCharacter === 'ALL' ||
        scene.charactersPresent.some(
          (n) => n.toLowerCase() === selectedCharacter.toLowerCase()
        );
      const locOk =
        selectedLocation === 'ALL' ||
        scene.locationName.toLowerCase() === selectedLocation.toLowerCase();
      const budgetOk =
        budgetFilter === 'ALL' ||
        getEffectiveBudgetMode(scene, revealSceneNum) === budgetFilter;
      return charOk && locOk && budgetOk;
    });
  }, [project.scenes, selectedCharacter, selectedLocation, budgetFilter, revealSceneNum]);

  const handleCopyPrompt = async (sceneNum: number, prompt: string, engineName: string) => {
    const ok = await copyTextToClipboard(prompt);
    if (ok) {
      setCopiedSceneNum(sceneNum);
      onNotify(
        `Prompt optimisé pour ${engineName} copié (scène ${String(sceneNum).padStart(2, '0')}).`
      );
      setTimeout(() => setCopiedSceneNum((c) => (c === sceneNum ? null : c)), 1800);
    } else {
      onNotify('Impossible de copier automatiquement.', 'err');
    }
  };

  const handleCopyAllScenes = async () => {
    if (project.scenes.length === 0) {
      onNotify('Aucune scène à copier.', 'err');
      return;
    }
    const blocks = project.scenes.map((scene) => {
      const numLabel = String(scene.number).padStart(2, '0');
      const dur = estimateSceneDurationSec(scene);
      const sceneEngineId = scene.videoEngineOverride ?? defaultEngineId;
      const sceneEngine = getVideoEngine(sceneEngineId);
      const sceneDurationSec = sceneEngine.durationChoices.includes(
        scene.clipDurationSec ?? -1
      )
        ? (scene.clipDurationSec as number)
        : sceneEngine.defaultDurationSec;
      const sceneNativeAudio = sceneEngine.supportsNativeAudio
        ? (scene.nativeAudioOverride ?? defaultNativeAudio)
        : false;
      const prompt = buildOptimizedVideoPrompt({
        scene,
        aspectRatio: project.aspectRatio,
        engineId: sceneEngine.id,
        clipDurationSec: sceneDurationSec,
        nativeAudioEnabled: sceneNativeAudio,
      });

      const lines = [
        `=== SCÈNE ${numLabel} (${scene.timecodeStart} - ${scene.timecodeEnd} · ~${dur}s) ===`,
        `Personnages / Lieu : ${scene.charactersPresent.length > 0 ? scene.charactersPresent.join(', ') : 'Ambiance'}${scene.locationName ? ` · ${scene.locationName}` : ''}`,
        `Cadrage : ${scene.framing} | Mouvement caméra : ${scene.cameraMotion}`,
        `Émotion : ${scene.emotion} | Éclairage : ${scene.lighting}`,
      ];
      if (scene.action) lines.push(`Action : ${scene.action}`);
      if (scene.musicMood) lines.push(`Musique conseillée : ${scene.musicMood}`);
      if (scene.soundEffects) lines.push(`Bruitages : ${scene.soundEffects}`);
      lines.push(`Voix off : ${scene.scriptExcerpt}`);
      lines.push(`Prompt (${sceneEngine.name}) :\n${prompt}`);
      return lines.join('\n');
    });

    const ok = await copyTextToClipboard(blocks.join('\n\n'));
    if (ok) {
      setCopiedAll(true);
      onNotify(`${project.scenes.length} scènes copiées (Scène 01 à ${String(project.scenes.length).padStart(2, '0')}).`);
      window.setTimeout(() => setCopiedAll(false), 2200);
    } else {
      onNotify('Impossible de copier automatiquement.', 'err');
    }
  };

  const handleGenerateImage = async (sceneNum: number, prompt: string) => {
    setGeneratingSceneNum(sceneNum);
    setSceneErrors((prev) => {
      const next = { ...prev };
      delete next[sceneNum];
      return next;
    });

    try {
      const result = await generateSceneImage({
        prompt,
        aspectRatio: project.aspectRatio,
      });
      onSaveSceneImage(sceneNum, result.imageUrl);
      onNotify(`Image de la scène ${String(sceneNum).padStart(2, '0')} générée.`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Impossible de générer l'image pour le moment.";
      setSceneErrors((prev) => ({ ...prev, [sceneNum]: msg }));
      onNotify(msg, 'err');
    } finally {
      setGeneratingSceneNum(null);
    }
  };

  const handleBoostScene = async (scene: SceneCard) => {
    setBoostingSceneNum(scene.number);
    setSceneErrors((prev) => {
      const next = { ...prev };
      delete next[scene.number];
      return next;
    });
    try {
      const res = await boostScene({
        scene: {
          number: scene.number,
          scriptExcerpt: scene.scriptExcerpt,
          emotion: scene.emotion,
          framing: scene.framing,
          cameraMotion: scene.cameraMotion,
          action: scene.action,
          musicMood: scene.musicMood,
          soundEffects: scene.soundEffects,
        },
        languageName: resolvedLang.geminiName,
        goal: 'both',
      });
      const patch: Partial<SceneCard> = {
        scriptExcerpt: res.scriptExcerpt || scene.scriptExcerpt,
        ...(res.action ? { action: res.action } : {}),
        ...(res.emotion ? { emotion: res.emotion } : {}),
        ...(res.framing ? { framing: res.framing } : {}),
        ...(res.cameraMotion ? { cameraMotion: res.cameraMotion } : {}),
        ...(res.musicMood ? { musicMood: res.musicMood } : {}),
        ...(res.soundEffects ? { soundEffects: res.soundEffects } : {}),
      };
      onUpdateScene?.(scene.number, patch);
      onNotify(
        `Scène ${String(scene.number).padStart(2, '0')} dynamisée — ${res.note || 'rythme et tension renforcés.'}`
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Impossible de dynamiser cette scène.';
      setSceneErrors((prev) => ({ ...prev, [scene.number]: msg }));
      onNotify(msg, 'err');
    } finally {
      setBoostingSceneNum(null);
    }
  };

  const isVertical = project.aspectRatio === '9:16';

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-border-subtle pb-5">
        <div className="space-y-1.5">
          <p className="text-xs font-mono uppercase tracking-[0.2em] text-gold tabular-nums">
            Découpage CapCut &amp; Vidéo IA · {project.scenes.length} scènes · {project.totalDuration} · Format {project.aspectRatio}
          </p>
          <h2 className="text-2xl sm:text-3xl font-display font-semibold text-ivory">
            Scènes et prompts optimisés
          </h2>
          <p className="text-sm text-stone max-w-2xl leading-relaxed">
            Choisissez un moteur vidéo IA global ou par scène : chaque prompt anglais s&apos;adapte
            automatiquement (durée du clip, mouvement caméra, format et audio natif coupé pour la
            voix off).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
          <button
            type="button"
            onClick={() => void handleCopyAllScenes()}
            className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-gold/55 bg-gold/10 hover:bg-gold/15 text-xs sm:text-sm font-semibold text-ivory transition-colors cursor-pointer"
          >
            {copiedAll ? (
              <>
                <Check className="w-4 h-4 text-gold" />
                Tout copié !
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-gold" />
                Tout copier (Scène 01 à {String(project.scenes.length).padStart(2, '0')})
              </>
            )}
          </button>

          {(selectedCharacter !== 'ALL' || selectedLocation !== 'ALL' || budgetFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setSelectedCharacter('ALL');
                setSelectedLocation('ALL');
                setBudgetFilter('ALL');
              }}
              className="text-xs text-gold hover:text-gold-soft underline underline-offset-4 cursor-pointer"
            >
              Réinitialiser les filtres ({filteredScenes.length}/{project.scenes.length})
            </button>
          )}
        </div>
      </div>

      {/* Contrôle qualité & Score de rétention / 100 */}
      <section className="rounded-2xl border border-border-strong bg-surface p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.18em] text-gold">
              <Zap className="w-3.5 h-3.5 shrink-0" />
              Contrôle qualité &amp; rétention
            </p>
            <h3 className="font-display text-xl font-semibold text-ivory">
              Score de rétention :{' '}
              <span
                className={`font-mono tabular-nums ${
                  retentionReport.score >= 75
                    ? 'text-gold'
                    : retentionReport.score >= 55
                      ? 'text-ivory'
                      : 'text-crimson-soft'
                }`}
              >
                {retentionReport.score} / 100
              </span>
              <span className="ms-2 text-xs font-sans font-normal text-stone">
                · {retentionReport.gradeLabel}
              </span>
            </h3>
          </div>

          <div className="w-full sm:w-44 h-2.5 rounded-full bg-surface-elevated overflow-hidden shrink-0">
            <div
              className="h-full bg-gradient-to-r from-crimson via-crimson-soft to-gold transition-all duration-300"
              style={{ width: `${Math.max(4, Math.min(100, retentionReport.score))}%` }}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {retentionReport.breakdown.map((item) => (
            <div
              key={item.id}
              className={`rounded-xl border p-3 space-y-1 ${
                item.status === 'good'
                  ? 'border-gold/35 bg-gold/5'
                  : item.status === 'warn'
                    ? 'border-border-strong bg-obsidian/70'
                    : 'border-crimson/45 bg-crimson/10'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-ivory">{item.label}</span>
                <span className="font-mono font-semibold text-gold tabular-nums">
                  {item.score}/{item.maxScore}
                </span>
              </div>
              <p className="text-[11px] text-stone leading-snug">{item.detail}</p>
            </div>
          ))}
        </div>

        {retentionReport.suggestions.length > 0 && (
          <div className="text-xs text-stone space-y-1 pt-1 border-t border-border-subtle">
            {retentionReport.suggestions.map((tip, idx) => (
              <p key={idx} className="leading-relaxed">
                <span className="text-gold me-1.5">•</span>
                {tip}
              </p>
            ))}
          </div>
        )}
      </section>

      {/* Compteur budget "Mode économique" */}
      <section className="rounded-2xl border border-gold/35 bg-gold/5 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.18em] text-gold">
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            Mode économique · Budget vidéo IA
          </p>
          <p className="text-base sm:text-lg font-display font-semibold text-ivory tabular-nums">
            {budgetStats.videoCount}{' '}
            {budgetStats.videoCount > 1 ? 'clips vidéo' : 'clip vidéo'} /{' '}
            {budgetStats.imageCount}{' '}
            {budgetStats.imageCount > 1 ? 'images fixes' : 'image fixe'}
          </p>
          <p className="text-xs text-stone">
            Les 3 premières scènes (accroche) et la révélation principale
            {revealSceneNum !== null ? ` (scène ${String(revealSceneNum).padStart(2, '0')})` : ''}{' '}
            sont marquées prioritaires par défaut.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'ALL' as const, label: `Toutes (${project.scenes.length})` },
              { id: 'video' as const, label: `Clips IA (${budgetStats.videoCount})` },
              { id: 'image' as const, label: `Images fixes (${budgetStats.imageCount})` },
            ] as const
          ).map((chip) => {
            const active = budgetFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setBudgetFilter(chip.id)}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-mono transition-colors cursor-pointer ${
                  active
                    ? 'border-gold bg-gold/15 text-gold'
                    : 'border-border-subtle bg-obsidian/70 text-stone hover:text-ivory hover:border-border-strong'
                }`}
              >
                {chip.label}
              </button>
            );
          })}

          {budgetStats.manualOverrideCount > 0 && (
            <button
              type="button"
              onClick={() => {
                for (const sc of project.scenes) {
                  if (sc.budgetMode) {
                    onUpdateSceneVideoSettings(sc.number, { budgetMode: undefined });
                  }
                }
                onNotify('Répartition Mode économique réinitialisée.');
              }}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border-subtle hover:border-gold/40 text-xs text-stone hover:text-ivory cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-gold" />
              Auto
            </button>
          )}
        </div>
      </section>

      {/* Studio Miniature haute visibilité (concepts + compositeur canvas PNG) */}
      <ThumbnailStudio
        project={project}
        onSaveThumbnailConcepts={onSaveThumbnailConcepts}
        onNotify={onNotify}
      />

      {/* Sélecteur global Moteur vidéo IA + audio natif */}
      <section className="rounded-2xl border border-border-subtle bg-surface p-4 sm:p-5 space-y-3">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-7 space-y-1.5">
            <label
              htmlFor="scenes-global-engine"
              className="flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-gold"
            >
              <Video className="w-3.5 h-3.5" />
              Moteur vidéo IA par défaut (toutes les scènes)
            </label>
            <select
              id="scenes-global-engine"
              value={defaultEngineId}
              onChange={(e) =>
                onUpdateProjectVideoSettings({
                  videoEngineId: e.target.value as VideoEngineId,
                })
              }
              className="w-full min-h-[46px] rounded-xl bg-obsidian border border-border-strong focus:border-gold px-3.5 py-2.5 text-sm text-ivory cursor-pointer"
            >
              {VIDEO_ENGINES.map((engine) => (
                <option key={engine.id} value={engine.id}>
                  {engine.name} ({engine.tagline})
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-5">
            <button
              type="button"
              disabled={!defaultEngine.supportsNativeAudio}
              onClick={() =>
                onUpdateProjectVideoSettings({ nativeAudioEnabled: !defaultNativeAudio })
              }
              className={`w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-medium transition-colors cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${
                defaultEngine.supportsNativeAudio && defaultNativeAudio
                  ? 'border-gold bg-gold/10 text-ivory'
                  : 'border-border-strong bg-obsidian text-stone hover:text-ivory'
              }`}
            >
              {defaultEngine.supportsNativeAudio && defaultNativeAudio ? (
                <>
                  <Volume2 className="w-4 h-4 text-gold shrink-0" />
                  <span>Audio natif activé (ambiance)</span>
                </>
              ) : (
                <>
                  <VolumeX className="w-4 h-4 text-gold shrink-0" />
                  <span>
                    {defaultEngine.supportsNativeAudio
                      ? 'Audio coupé (pour voix off)'
                      : 'Moteur muet (voix off)'}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex items-center gap-2 flex-1">
          <label htmlFor="filter-char" className="text-xs font-mono text-stone shrink-0">
            Personnage :
          </label>
          <select
            id="filter-char"
            value={selectedCharacter}
            onChange={(e) => setSelectedCharacter(e.target.value)}
            className="w-full sm:w-auto min-w-[180px] min-h-[44px] rounded-xl bg-surface border border-border-subtle focus:border-gold px-3 py-2 text-sm text-ivory cursor-pointer"
          >
            <option value="ALL">Tous les personnages</option>
            {project.characters.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 flex-1">
          <label htmlFor="filter-loc" className="text-xs font-mono text-stone shrink-0">
            Lieu :
          </label>
          <select
            id="filter-loc"
            value={selectedLocation}
            onChange={(e) => setSelectedLocation(e.target.value)}
            className="w-full sm:w-auto min-w-[180px] min-h-[44px] rounded-xl bg-surface border border-border-subtle focus:border-gold px-3 py-2 text-sm text-ivory cursor-pointer"
          >
            <option value="ALL">Tous les lieux</option>
            {project.locations.map((l) => (
              <option key={l.id} value={l.name}>
                {l.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {filteredScenes.length === 0 ? (
        <div className="rounded-2xl border border-border-subtle bg-surface p-8 text-center text-sm text-stone">
          Aucune scène ne correspond à cette combinaison de filtres.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-stretch">
          {filteredScenes.map((scene) => {
            const isGenerating = generatingSceneNum === scene.number;
            const sceneErr = sceneErrors[scene.number];
            const numLabel = String(scene.number).padStart(2, '0');

            const sceneEngineId = scene.videoEngineOverride ?? defaultEngineId;
            const sceneEngine = getVideoEngine(sceneEngineId);
            const sceneDurationSec = sceneEngine.durationChoices.includes(
              scene.clipDurationSec ?? -1
            )
              ? (scene.clipDurationSec as number)
              : sceneEngine.defaultDurationSec;
            const sceneNativeAudio = sceneEngine.supportsNativeAudio
              ? (scene.nativeAudioOverride ?? defaultNativeAudio)
              : false;

            const hasExternalKey = hasExternalPaidKeyConfigured(apiKeys, sceneEngine.provider);
            const optimizedPrompt = buildOptimizedVideoPrompt({
              scene,
              aspectRatio: project.aspectRatio,
              engineId: sceneEngine.id,
              clipDurationSec: sceneDurationSec,
              nativeAudioEnabled: sceneNativeAudio,
            });

            const budgetMode = getEffectiveBudgetMode(scene, revealSceneNum);
            const isVideoClip = budgetMode === 'video';
            const priorityReason =
              scene.number <= 3
                ? 'Accroche'
                : revealSceneNum !== null && scene.number === revealSceneNum
                  ? 'Révélation'
                  : null;

            return (
              <article
                key={scene.number}
                className={`rounded-2xl border bg-surface overflow-hidden flex flex-col transition-colors ${
                  isVideoClip ? 'border-gold/45' : 'border-border-subtle'
                }`}
              >
                <div className="px-4 py-3 bg-surface-elevated/70 border-b border-border-subtle space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-sm font-semibold text-ivory tabular-nums">
                      Scène {numLabel}
                    </span>
                    <span className="font-mono text-xs text-gold tabular-nums">
                      {scene.timecodeStart} - {scene.timecodeEnd} · ~{estimateSceneDurationSec(scene)}s
                    </span>
                  </div>

                  {/* Badge budget Mode économique + bascule manuelle */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {isVideoClip ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-gold/55 bg-gold/12 text-[11px] font-semibold text-gold">
                        <Video className="w-3.5 h-3.5 shrink-0" />
                        <span>Clip vidéo IA (prioritaire)</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-border-strong bg-obsidian/70 text-[11px] font-medium text-stone">
                        <ImageIcon className="w-3.5 h-3.5 shrink-0 text-stone" />
                        <span>Image fixe + Zoom lent (0 crédit vidéo)</span>
                      </span>
                    )}

                    {priorityReason && isVideoClip && !scene.budgetMode && (
                      <span className="text-[10px] font-mono uppercase tracking-wider text-crimson-soft">
                        {priorityReason}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const nextMode = isVideoClip ? 'image' : 'video';
                      onUpdateSceneVideoSettings(scene.number, { budgetMode: nextMode });
                      onNotify(
                        nextMode === 'video'
                          ? `Scène ${numLabel} passée en Clip vidéo IA.`
                          : `Scène ${numLabel} passée en Image fixe + Zoom lent (0 crédit vidéo).`
                      );
                    }}
                    className={`w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      isVideoClip
                        ? 'border-border-subtle bg-obsidian/60 text-stone hover:text-ivory hover:border-border-strong'
                        : 'border-gold/40 bg-gold/5 text-gold hover:bg-gold/15'
                    }`}
                  >
                    {isVideoClip ? (
                      <>
                        <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>Passer en image fixe</span>
                      </>
                    ) : (
                      <>
                        <Video className="w-3.5 h-3.5 shrink-0" />
                        <span>Passer en clip vidéo IA</span>
                      </>
                    )}
                  </button>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone pt-0.5">
                    <span className="inline-flex items-center gap-1 min-w-0 truncate">
                      <MoveRight className="w-3 h-3 text-gold shrink-0" />
                      <span className="truncate">{scene.cameraMotion}</span>
                    </span>
                    <span className="font-mono text-stone-dim truncate max-w-full">
                      {scene.charactersPresent.length > 0
                        ? scene.charactersPresent.join(', ')
                        : 'Ambiance'}
                      {scene.locationName ? ` · ${scene.locationName}` : ''}
                    </span>
                  </div>
                </div>

                {scene.generatedImageUrl && (
                  <div className="p-4 pb-0 space-y-2">
                    <div
                      className={`relative overflow-hidden rounded-xl border border-border-strong bg-obsidian mx-auto ${
                        isVertical ? 'aspect-[9/16] max-w-[180px]' : 'aspect-[16/9] w-full'
                      }`}
                    >
                      <img
                        src={scene.generatedImageUrl}
                        alt={`Aperçu de la scène ${numLabel}`}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        downloadDataUrl(
                          `${slugifyFilename(project.title)}-scene-${numLabel}.png`,
                          scene.generatedImageUrl!
                        )
                      }
                      className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-strong hover:border-gold/50 text-xs text-ivory transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-gold" />
                      Télécharger l&apos;image
                    </button>
                  </div>
                )}

                <div className="p-4 flex-1 flex flex-col justify-between gap-3.5">
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <p className="text-[10px] font-mono uppercase tracking-wider text-stone-dim">
                        Extrait voix off
                      </p>
                      <p
                        dir={isRtl ? 'rtl' : 'ltr'}
                        className={`text-sm text-ivory leading-relaxed ${
                          isRtl ? 'text-right' : 'text-left'
                        }`}
                      >
                        {isRtl ? scene.scriptExcerpt : `« ${scene.scriptExcerpt} »`}
                      </p>
                    </div>

                    <div className="space-y-1 text-[11px] text-stone">
                      <p>
                        {scene.emotion} · {scene.lighting} · {scene.framing}
                      </p>
                      {scene.action && (
                        <p className="text-ivory/80 leading-snug">
                          <span className="font-mono uppercase text-[10px] text-gold me-1">Action :</span>
                          {scene.action}
                        </p>
                      )}
                      {(scene.musicMood || scene.soundEffects) && (
                        <p className="text-stone-dim leading-snug">
                          {scene.musicMood && (
                            <span className="me-2">
                              <span className="font-mono uppercase text-[10px] text-gold/80 me-1">Musique :</span>
                              {scene.musicMood}
                            </span>
                          )}
                          {scene.soundEffects && (
                            <span>
                              <span className="font-mono uppercase text-[10px] text-gold/80 me-1">Bruitages :</span>
                              {scene.soundEffects}
                            </span>
                          )}
                        </p>
                      )}
                    </div>

                    {/* Contrôles Moteur vidéo IA par scène */}
                    <div className="rounded-xl border border-border-subtle bg-obsidian/55 p-2.5 space-y-2">
                      <div>
                        <label
                          htmlFor={`scene-engine-${scene.number}`}
                          className="sr-only"
                        >
                          Moteur vidéo IA pour la scène {numLabel}
                        </label>
                        <select
                          id={`scene-engine-${scene.number}`}
                          value={sceneEngine.id}
                          onChange={(e) => {
                            const nextId = e.target.value as VideoEngineId;
                            const nextEngine = getVideoEngine(nextId);
                            onUpdateSceneVideoSettings(scene.number, {
                              videoEngineOverride: nextId,
                              clipDurationSec: nextEngine.defaultDurationSec,
                              nativeAudioOverride: nextEngine.supportsNativeAudio
                                ? sceneNativeAudio
                                : false,
                            });
                          }}
                          className="w-full min-h-[40px] rounded-lg bg-surface border border-border-strong focus:border-gold px-2.5 py-1.5 text-xs text-ivory cursor-pointer"
                        >
                          {VIDEO_ENGINES.map((eng) => (
                            <option key={eng.id} value={eng.id}>
                              {eng.name} ({eng.tagline})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-5 gap-2">
                        <div className="col-span-2">
                          <label
                            htmlFor={`scene-dur-${scene.number}`}
                            className="sr-only"
                          >
                            Durée du clip pour la scène {numLabel}
                          </label>
                          <select
                            id={`scene-dur-${scene.number}`}
                            value={sceneDurationSec}
                            onChange={(e) =>
                              onUpdateSceneVideoSettings(scene.number, {
                                clipDurationSec: Number(e.target.value),
                              })
                            }
                            className="w-full min-h-[38px] rounded-lg bg-surface border border-border-strong focus:border-gold px-2 py-1.5 font-mono text-xs text-ivory cursor-pointer"
                          >
                            {sceneEngine.durationChoices.map((sec) => (
                              <option key={sec} value={sec}>
                                {sec} s
                              </option>
                            ))}
                          </select>
                        </div>

                        <button
                          type="button"
                          disabled={!sceneEngine.supportsNativeAudio}
                          onClick={() =>
                            onUpdateSceneVideoSettings(scene.number, {
                              nativeAudioOverride: !sceneNativeAudio,
                            })
                          }
                          className={`col-span-3 min-h-[38px] inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${
                            sceneNativeAudio
                              ? 'border-gold bg-gold/10 text-ivory'
                              : 'border-border-subtle bg-surface text-stone hover:text-ivory'
                          }`}
                        >
                          {sceneNativeAudio ? (
                            <>
                              <Volume2 className="w-3.5 h-3.5 text-gold shrink-0" />
                              <span className="truncate">Audio ON</span>
                            </>
                          ) : (
                            <>
                              <VolumeX className="w-3.5 h-3.5 text-gold shrink-0" />
                              <span className="truncate">
                                {sceneEngine.supportsNativeAudio ? 'Coupé' : 'Muet'}
                              </span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-mono">
                        <span className="uppercase tracking-wider text-gold">
                          {sceneEngine.name} · {sceneDurationSec}s · {project.aspectRatio}
                        </span>
                        <span className="text-stone-dim">
                          {hasExternalKey ? sceneEngine.providerLabel : 'Mode gratuit'}
                        </span>
                      </div>
                      <div className="rounded-xl bg-obsidian border border-border-subtle p-3 font-mono text-[11px] text-ivory/85 leading-relaxed break-words max-h-[140px] overflow-y-auto">
                        {optimizedPrompt}
                      </div>
                    </div>

                    {sceneErr && (
                      <div className="flex items-start gap-2 rounded-xl border border-crimson/40 bg-crimson/10 px-3 py-2 text-xs text-crimson-soft">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{sceneErr}</span>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-2 pt-1">
                    {onUpdateScene && (
                      <button
                        type="button"
                        disabled={boostingSceneNum === scene.number}
                        onClick={() => void handleBoostScene(scene)}
                        className="min-h-[40px] w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-crimson/55 bg-crimson/12 hover:bg-crimson/22 disabled:opacity-60 text-xs font-semibold text-ivory transition-colors cursor-pointer"
                      >
                        {boostingSceneNum === scene.number ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-gold shrink-0" />
                            <span>Dynamisation…</span>
                          </>
                        ) : (
                          <>
                            <Zap className="w-3.5 h-3.5 text-gold shrink-0" />
                            <span>Dynamiser cette scène</span>
                          </>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        handleCopyPrompt(scene.number, optimizedPrompt, sceneEngine.name)
                      }
                      className="min-h-[42px] w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-gold/55 bg-gold/10 hover:bg-gold/15 text-xs font-semibold text-ivory transition-colors cursor-pointer"
                    >
                      {copiedSceneNum === scene.number ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-gold" />
                          Prompt copié
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-gold" />
                          Copier le prompt optimisé
                        </>
                      )}
                    </button>

                    <div className="grid grid-cols-2 gap-2">
                      <a
                        href={sceneEngine.siteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[40px] inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl border border-border-strong bg-surface-elevated hover:border-gold/50 text-xs text-stone hover:text-ivory transition-colors"
                      >
                        <ExternalLink className="w-3 h-3 text-gold shrink-0" />
                        <span className="truncate">{sceneEngine.name.split(' ')[0]}</span>
                      </a>

                      <button
                        type="button"
                        disabled={isGenerating}
                        onClick={() => handleGenerateImage(scene.number, scene.imagePromptEn)}
                        className="min-h-[40px] inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl bg-crimson hover:bg-crimson-hover disabled:opacity-60 text-xs font-medium text-ivory transition-colors cursor-pointer"
                      >
                        {isGenerating ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                            <span>Gén…</span>
                          </>
                        ) : (
                          <>
                            <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">
                              {scene.generatedImageUrl ? 'Régénérer' : 'Image'}
                            </span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
