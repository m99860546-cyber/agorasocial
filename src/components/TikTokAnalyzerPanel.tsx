import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Film,
  Flame,
  ImagePlus,
  Info,
  Link2,
  Loader2,
  MessageSquare,
  Sparkles,
  Trash2,
  TrendingUp,
  Upload,
  Zap,
} from 'lucide-react';
import {
  NARRATIVE_TONE_LABELS,
  type AspectRatio,
  type NarrativeTone,
  type ProjectInputParams,
  type ScriptLanguage,
  type TikTokAnalysisResult,
  type TikTokMetadata,
} from '../types/studio';
import { resolveLanguage } from '../lib/languages';
import { analyzeTikTokVideo, fetchTikTokMetadata, isMissingApiKeyError } from '../lib/studioApi';

interface TikTokAnalyzerPanelProps {
  language: ScriptLanguage;
  customLanguageName: string;
  onApplySimilarVideo: (patch: Partial<ProjectInputParams>) => void;
  onOpenByokPanel: () => void;
  onNotify: (message: string, tone?: 'ok' | 'err') => void;
}

const MAX_MULTIMODAL_BYTES = 12 * 1024 * 1024; // ~12 Mo max pour base64 direct

function isValidTikTokUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'tiktok.com' ||
      host === 'www.tiktok.com' ||
      host === 'm.tiktok.com' ||
      host === 'vm.tiktok.com' ||
      host === 'vt.tiktok.com'
    );
  } catch {
    return false;
  }
}

export const TikTokAnalyzerPanel: React.FC<TikTokAnalyzerPanelProps> = ({
  language,
  customLanguageName,
  onApplySimilarVideo,
  onOpenByokPanel,
  onNotify,
}) => {
  const [url, setUrl] = useState('');
  const [showAdvancedLevels, setShowAdvancedLevels] = useState(true);
  const [metadata, setMetadata] = useState<TikTokMetadata | null>(null);
  const [metadataNotice, setMetadataNotice] = useState<string | null>(null);
  const [isFetchingMeta, setIsFetchingMeta] = useState(false);

  const [mediaFileName, setMediaFileName] = useState('');
  const [mediaMimeType, setMediaMimeType] = useState('');
  const [mediaDataUrl, setMediaDataUrl] = useState('');
  const [transcriptOrSummary, setTranscriptOrSummary] = useState('');

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [errorNeedsKey, setErrorNeedsKey] = useState(false);
  const [result, setResult] = useState<TikTokAnalysisResult | null>(null);

  const [selectedIdeaIndex, setSelectedIdeaIndex] = useState<number>(0); // -1 = sujet personnalisé
  const [customTopic, setCustomTopic] = useState<string>('');
  const [selectedHookIndex, setSelectedHookIndex] = useState<number>(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const resolvedLang = useMemo(
    () => resolveLanguage(language, customLanguageName),
    [language, customLanguageName]
  );

  const handleFetchMetadata = async (targetUrl?: string): Promise<TikTokMetadata | null> => {
    const clean = (targetUrl ?? url).trim();
    if (!clean) return null;
    if (!isValidTikTokUrl(clean)) {
      setMetadataNotice('Lien non reconnu : utilisez une URL tiktok.com, vt.tiktok.com ou vm.tiktok.com.');
      return null;
    }
    setIsFetchingMeta(true);
    setMetadataNotice(null);
    try {
      const res = await fetchTikTokMetadata(clean);
      if (res.ok && res.metadata) {
        setMetadata(res.metadata);
        setMetadataNotice(null);
        return res.metadata;
      }
      setMetadata(null);
      const exactDetail =
        res.reason?.trim() ||
        (res.httpStatus
          ? `HTTP ${res.httpStatus}`
          : 'Aucune métadonnée publique renvoyée par /api/tiktok/resolve.');
      setMetadataNotice(exactDetail);
      setShowAdvancedLevels(true);
      return null;
    } finally {
      setIsFetchingMeta(false);
    }
  };

  const QUICK_EXAMPLE_FR =
    "À 0 s, un vieil horloger ouvre la montre cassée d'un inconnu et découvre un reçu de 1998 portant le nom de son fils disparu. Coupes rapides toutes les 2 secondes, micro-tension à 12 s quand le client avoue venir de la gare où le garçon a été vu pour la dernière fois, révélation émouvante finale et question morale ouverte pour déclencher les commentaires.";

  const QUICK_EXAMPLE_EN =
    "At 0s, an old watchmaker opens a stranger's broken watch and discovers a 1998 receipt bearing his missing son's name. Fast cuts every 2 seconds, micro-tension at 12s when the customer admits arriving from the train station where the boy was last seen, emotional reveal at the end and an open moral question to spark comments.";

  const handleFillQuickExample = () => {
    const isEnglish = language === 'en';
    setTranscriptOrSummary(isEnglish ? QUICK_EXAMPLE_EN : QUICK_EXAMPLE_FR);
    setShowAdvancedLevels(true);
    setAnalysisError(null);
    setErrorNeedsKey(false);
    onNotify(
      isEnglish
        ? 'Quick example filled. Click "Analyser la structure virale" to test the full pipeline.'
        : 'Exemple rapide rempli. Cliquez sur « Analyser la structure virale » pour tester toute la chaîne.'
    );
  };

  const handleImportMedia = (file: File | null) => {
    if (!file) return;
    const isVideo =
      file.type.startsWith('video/') || /\.(mp4|mov|webm|m4v)$/i.test(file.name);
    const isImage =
      file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(file.name);

    if (!isVideo && !isImage) {
      onNotify('Format non supporté : importez une vidéo (.mp4/.mov) ou une image (.jpg/.png/.webp).', 'err');
      return;
    }

    if (file.size > MAX_MULTIMODAL_BYTES) {
      onNotify(
        `Fichier trop lourd (${(file.size / (1024 * 1024)).toFixed(1)} Mo — max 12 Mo). Importez plutôt une capture d'écran ou collez un résumé en 2 lignes.`,
        'err'
      );
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setMediaDataUrl(reader.result);
        setMediaFileName(file.name);
        setMediaMimeType(isVideo ? 'video' : 'image');
        setShowAdvancedLevels(true);
        onNotify(
          `${isVideo ? 'Vidéo' : 'Capture'} chargée (${(file.size / (1024 * 1024)).toFixed(1)} Mo).`
        );
      }
    };
    reader.onerror = () => {
      onNotify('Impossible de lire ce fichier sur votre appareil.', 'err');
    };
    reader.readAsDataURL(file);
  };

  const handleClearMedia = () => {
    setMediaDataUrl('');
    setMediaFileName('');
    setMediaMimeType('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleAnalyze = async () => {
    setAnalysisError(null);
    setErrorNeedsKey(false);

    const cleanUrl = url.trim();
    const hasDirectInput = Boolean(mediaDataUrl) || transcriptOrSummary.trim().length >= 8;
    let activeMeta = metadata;

    // Si la section 2 (vidéo/capture) ou 3 (transcription/résumé) est remplie,
    // on ignore l'échec du lien TikTok et on lance directement l'analyse Gemini.
    if (!hasDirectInput) {
      if (cleanUrl && !activeMeta && isValidTikTokUrl(cleanUrl)) {
        activeMeta = await handleFetchMetadata(cleanUrl);
      } else if (cleanUrl && !isValidTikTokUrl(cleanUrl)) {
        setAnalysisError('Entrez un lien TikTok valide (tiktok.com / vt.tiktok.com / vm.tiktok.com), ou importez la vidéo / collez le résumé.');
        return;
      }
    }

    const hasEnoughInput = Boolean(
      hasDirectInput || activeMeta?.title || activeMeta?.thumbnailUrl
    );

    if (!hasEnoughInput) {
      setShowAdvancedLevels(true);
      setAnalysisError(
        'Ajoutez un fichier vidéo/capture (section 2) ou un résumé en 2 lignes (section 3) — ou cliquez sur « Remplir un exemple rapide ».'
      );
      return;
    }

    setIsAnalyzing(true);
    try {
      const analysis = await analyzeTikTokVideo({
        url: cleanUrl || undefined,
        metadata: activeMeta,
        transcriptOrSummary: transcriptOrSummary.trim() || undefined,
        mediaDataUrl: mediaDataUrl || undefined,
        languageName: resolvedLang.geminiName,
      });
      setResult(analysis);
      setSelectedIdeaIndex(analysis.originalIdeas.length > 0 ? 0 : -1);
      setSelectedHookIndex(0);
      onNotify('Structure virale TikTok analysée.');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Impossible d’analyser ce TikTok pour le moment.';
      setAnalysisError(msg);
      setErrorNeedsKey(isMissingApiKeyError(err));
      onNotify(msg, 'err');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleApplySimilar = () => {
    if (!result) return;

    const chosenIdea =
      selectedIdeaIndex >= 0 ? result.originalIdeas[selectedIdeaIndex] : null;
    const chosenHook = result.hookVariants[selectedHookIndex] ?? result.hookVariants[0];

    const baseTopic =
      selectedIdeaIndex === -1
        ? customTopic.trim()
        : (chosenIdea?.topic || chosenIdea?.title || '').trim();

    if (baseTopic.length < 6) {
      onNotify('Choisissez une des 3 idées originales ou saisissez votre propre sujet.', 'err');
      return;
    }

    const enrichedLines = [baseTopic];
    if (chosenHook?.text) {
      enrichedLines.push(`Accroche 0–3 s à utiliser : « ${chosenHook.text} »`);
    }
    enrichedLines.push(
      `Structure virale à reproduire (100 % originale) : rythme ${result.shotPacing}. Tension/relances : ${result.emotionalCurveAndTwists}. Fin conçue pour : ${result.commentShareTrigger}.`
    );

    const nextDuration =
      selectedIdeaIndex >= 0 && chosenIdea?.durationMin
        ? chosenIdea.durationMin
        : result.suggestedDurationMin || 1;
    const nextTone: NarrativeTone = result.suggestedTone || 'suspense';
    const nextAspect: AspectRatio = result.suggestedAspectRatio || '9:16';

    onApplySimilarVideo({
      topic: enrichedLines.join('\n\n').slice(0, 2000),
      duration: Math.max(1, Math.min(60, nextDuration)),
      tone: nextTone,
      aspectRatio: nextAspect,
    });

    onNotify(
      `Formulaire pré-rempli en 100 % original (${nextAspect} · ${nextDuration} min · ${NARRATIVE_TONE_LABELS[nextTone].label}).`
    );

    setTimeout(() => {
      const el = document.getElementById('story-topic');
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el?.focus({ preventScroll: true });
    }, 80);
  };

  return (
    <section
      aria-label="Analyser un TikTok"
      className="rounded-2xl border border-gold/35 bg-surface p-5 sm:p-6 space-y-5 shadow-xl shadow-black/35"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.2em] text-gold">
            <Flame className="w-3.5 h-3.5 shrink-0" />
            Module viral · TikTok
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-semibold text-ivory">
            Analyser un TikTok
          </h2>
          <p className="text-xs sm:text-sm text-stone max-w-2xl leading-relaxed">
            Décryptez l&apos;accroche 0–3 s, le rythme et les relances d&apos;une vidéo TikTok
            (flux en 3 niveaux sans blocage), puis générez une vidéo 100 % originale.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAdvancedLevels((prev) => !prev)}
          className="self-start inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border-strong bg-obsidian/70 hover:border-gold/50 text-xs font-mono text-stone hover:text-ivory transition-colors cursor-pointer shrink-0"
        >
          {showAdvancedLevels ? (
            <>
              <ChevronUp className="w-3.5 h-3.5 text-gold" />
              <span>Masquer niveaux 2 &amp; 3</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5 text-gold" />
              <span>Vidéo / Résumé (niveaux 2 &amp; 3)</span>
            </>
          )}
        </button>
      </div>

      {/* Niveau 1 : Lien TikTok + Bouton principal */}
      <div className="space-y-2.5">
        <label htmlFor="tiktok-url-input" className="block text-xs font-semibold text-ivory">
          1. Lien vidéo TikTok <span className="font-normal text-stone-dim">(tiktok.com, vt.tiktok.com ou vm.tiktok.com)</span>
        </label>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Link2 className="w-4 h-4 text-gold absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="tiktok-url-input"
              type="url"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                if (metadata && e.target.value.trim() !== metadata.url && e.target.value.trim() !== metadata.canonicalUrl) {
                  setMetadata(null);
                }
              }}
              placeholder="https://vt.tiktok.com/... · https://vm.tiktok.com/... · https://www.tiktok.com/@.../video/..."
              className="w-full min-h-[48px] rounded-xl bg-obsidian border border-border-subtle focus:border-gold ps-10 pe-4 py-2.5 text-sm text-ivory placeholder:text-stone-dim transition-colors"
            />
          </div>

          <button
            type="button"
            disabled={isAnalyzing || isFetchingMeta}
            onClick={() => void handleAnalyze()}
            className="min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-crimson hover:bg-crimson-hover disabled:opacity-60 text-sm font-semibold text-ivory transition-colors cursor-pointer shrink-0"
          >
            {isAnalyzing || isFetchingMeta ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>{isFetchingMeta ? 'Lecture du lien…' : 'Analyse en cours…'}</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>Analyser la structure virale</span>
              </>
            )}
          </button>
        </div>

        {/* Résultat niveau 1 : métadonnées oEmbed publiques */}
        {metadata && (
          <div className="rounded-xl border border-gold/35 bg-gold/5 p-3.5 flex items-start gap-3">
            {metadata.thumbnailUrl && (
              <img
                src={metadata.thumbnailUrl}
                alt="Aperçu TikTok"
                referrerPolicy="no-referrer"
                className="w-12 h-16 rounded-lg object-cover border border-border-strong shrink-0"
              />
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-gold">
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>Métadonnées publiques récupérées</span>
                {metadata.authorName && (
                  <span className="text-ivory/85">· @{metadata.authorName.replace(/^@/, '')}</span>
                )}
              </div>
              {metadata.title && (
                <p className="text-xs text-ivory leading-relaxed line-clamp-2">{metadata.title}</p>
              )}
              {metadata.hashtags.length > 0 && (
                <p className="text-[11px] font-mono text-stone truncate">
                  {metadata.hashtags.join(' ')}
                </p>
              )}
              {metadata.canonicalUrl && metadata.canonicalUrl !== url.trim() && (
                <p className="text-[10px] font-mono text-stone-dim truncate">
                  URL résolue : {metadata.canonicalUrl}
                </p>
              )}
              {metadata.thumbnailUrl && !mediaDataUrl && (
                <p className="text-[10px] font-mono text-gold/90">
                  Miniature détectée — sera analysée automatiquement avec la légende.
                </p>
              )}
            </div>
          </div>
        )}

        {metadataNotice && (
          <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 flex items-start gap-2 text-[11px] sm:text-xs text-amber-200/90 leading-relaxed">
            <Info className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <span className="font-mono font-semibold text-amber-300">/api/tiktok/resolve : </span>
              <span className="font-mono break-words">{metadataNotice}</span>
              <span className="text-amber-200/75"> — Utilisez la section 2 ou 3 ci-dessous pour analyser directement.</span>
            </div>
          </div>
        )}
      </div>

      {/* Niveaux 2 & 3 : Import vidéo/capture + Transcription/résumé */}
      {showAdvancedLevels && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-4 border-t border-border-subtle">
          {/* Niveau 2 */}
          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-ivory">
              2. Importer la vidéo (.mp4/.mov) ou une capture <span className="font-normal text-stone-dim">(optionnel, max 12 Mo)</span>
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm,image/*"
              onChange={(e) => handleImportMedia(e.target.files?.[0] ?? null)}
              className="hidden"
            />
            {mediaDataUrl ? (
              <div className="rounded-xl border border-gold/40 bg-obsidian/80 p-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {mediaMimeType === 'image' ? (
                    <img
                      src={mediaDataUrl}
                      alt="Capture importée"
                      className="w-12 h-12 rounded-lg object-cover border border-border-strong shrink-0"
                    />
                  ) : (
                    <span className="w-10 h-10 rounded-lg bg-gold/10 border border-gold/30 flex items-center justify-center shrink-0">
                      <Film className="w-5 h-5 text-gold" />
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-ivory truncate">{mediaFileName}</p>
                    <p className="text-[11px] font-mono text-gold">
                      {mediaMimeType === 'video' ? 'Vidéo prête pour analyse directe' : 'Capture prête pour analyse'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleClearMedia}
                  aria-label="Retirer le fichier"
                  className="p-2 rounded-lg text-stone hover:text-crimson-soft transition-colors cursor-pointer shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full min-h-[96px] rounded-xl border border-dashed border-border-strong hover:border-gold/55 bg-obsidian/55 hover:bg-obsidian/80 px-4 py-4 flex flex-col items-center justify-center gap-1.5 text-center transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 text-gold">
                  <Upload className="w-4 h-4" />
                  <ImagePlus className="w-4 h-4" />
                </div>
                <span className="text-xs font-medium text-ivory">
                  Importer un .mp4 / .mov léger ou une capture d&apos;écran
                </span>
                <span className="text-[11px] text-stone-dim">
                  Analyse multimodale directe côté serveur (non bloquant)
                </span>
              </button>
            )}
          </div>

          {/* Niveau 3 */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="tiktok-transcript" className="block text-xs font-semibold text-ivory">
                3. Transcription ou résumé en 2 lignes <span className="font-normal text-stone-dim">(ignore le lien si rempli)</span>
              </label>
              <button
                type="button"
                onClick={handleFillQuickExample}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-gold/45 bg-gold/10 hover:bg-gold/20 text-[11px] font-mono font-semibold text-gold transition-colors cursor-pointer shrink-0"
              >
                <Zap className="w-3 h-3 shrink-0" />
                <span>Remplir un exemple rapide</span>
              </button>
            </div>
            <textarea
              id="tiktok-transcript"
              rows={4}
              maxLength={9000}
              value={transcriptOrSummary}
              onChange={(e) => setTranscriptOrSummary(e.target.value)}
              placeholder="Ex. : « À 0 s un père ouvre un coffre vide. Coupes toutes les 2 secondes, révélation à mi-vidéo que sa fille a tout vendu pour le sauver. Fin sur une question morale. »"
              className="w-full rounded-xl bg-obsidian border border-border-subtle focus:border-gold px-3.5 py-2.5 text-xs sm:text-sm text-ivory placeholder:text-stone-dim leading-relaxed resize-y"
            />
          </div>
        </div>
      )}

      {/* Erreur d'analyse */}
      {analysisError && (
        <div className="rounded-xl border border-crimson/55 bg-crimson/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-crimson-soft">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{analysisError}</span>
          </div>
          {errorNeedsKey && (
            <button
              type="button"
              onClick={onOpenByokPanel}
              className="self-start sm:self-center shrink-0 px-3 py-1.5 rounded-lg border border-gold/55 bg-gold/10 text-gold font-semibold cursor-pointer"
            >
              Ouvrir Clés API
            </button>
          )}
        </div>
      )}

      {/* Fiche d'analyse structurée + 3 idées & 3 accroches + bouton Créer similaire */}
      {result && (
        <div className="space-y-5 pt-5 border-t border-gold/30">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <h3 className="font-display text-lg font-semibold text-ivory">
                Fiche d&apos;analyse virale
              </h3>
              {(result.thumbnailAnalyzed || result.modelUsed) && (
                <p className="text-[10px] font-mono text-stone-dim">
                  {result.thumbnailAnalyzed ? 'Miniature analysée automatiquement · ' : ''}
                  {result.modelUsed ? `Modèle : ${result.modelUsed}` : ''}
                </p>
              )}
            </div>
            <span className="font-mono text-[11px] text-gold">
              Suggestion : {result.suggestedAspectRatio} · {result.suggestedDurationMin} min ·{' '}
              {NARRATIVE_TONE_LABELS[result.suggestedTone]?.label || result.suggestedTone}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="rounded-xl border border-border-subtle bg-obsidian/70 p-3.5 space-y-1.5">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-gold">
                <Zap className="w-3.5 h-3.5 shrink-0" />
                Accroche (0 à 3 s)
              </p>
              <p className="text-xs sm:text-sm text-ivory/90 leading-relaxed">{result.hook0to3s}</p>
            </div>

            <div className="rounded-xl border border-border-subtle bg-obsidian/70 p-3.5 space-y-1.5">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-gold">
                <Film className="w-3.5 h-3.5 shrink-0" />
                Rythme &amp; durée des plans
              </p>
              <p className="text-xs sm:text-sm text-ivory/90 leading-relaxed">{result.shotPacing}</p>
            </div>

            <div className="rounded-xl border border-border-subtle bg-obsidian/70 p-3.5 space-y-1.5">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-gold">
                <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                Courbe émotionnelle &amp; relances
              </p>
              <p className="text-xs sm:text-sm text-ivory/90 leading-relaxed">
                {result.emotionalCurveAndTwists}
              </p>
            </div>

            <div className="rounded-xl border border-border-subtle bg-obsidian/70 p-3.5 space-y-1.5">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-gold">
                <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                Déclencheur commentaires / partages
              </p>
              <p className="text-xs sm:text-sm text-ivory/90 leading-relaxed">
                {result.commentShareTrigger}
              </p>
            </div>

            <div className="rounded-xl border border-border-subtle bg-obsidian/70 p-3.5 space-y-1.5 md:col-span-1 lg:col-span-2">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-gold">
                <Clapperboard className="w-3.5 h-3.5 shrink-0" />
                Style visuel, cadrages &amp; ambiance sonore
              </p>
              <p className="text-xs sm:text-sm text-ivory/90 leading-relaxed">
                {result.visualAudioStyle}
              </p>
            </div>
          </div>

          {/* 3 variantes d'accroches 0-3 s classées par potentiel de rétention */}
          {result.hookVariants.length > 0 && (
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-ivory">
                Choisissez 1 accroche (0–3 s) classée par potentiel de rétention :
              </p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {result.hookVariants.map((hook, idx) => {
                  const active = selectedHookIndex === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setSelectedHookIndex(idx)}
                      className={`text-left rounded-xl border p-3.5 space-y-2 transition-colors cursor-pointer ${
                        active
                          ? 'border-gold bg-gold/12 text-ivory'
                          : 'border-border-subtle bg-obsidian/70 text-stone hover:border-border-strong hover:text-ivory'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                        <span className="text-gold truncate">{hook.angle}</span>
                        <span className="shrink-0 font-semibold text-ivory tabular-nums">
                          {hook.retentionScore}/100
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm text-ivory leading-snug">
                        « {hook.text} »
                      </p>
                      <div className="flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider text-gold">
                        {active ? (
                          <>
                            <Check className="w-3 h-3" />
                            <span>Sélectionnée</span>
                          </>
                        ) : (
                          <span className="text-stone-dim">Cliquer pour choisir</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Choix du sujet : 3 idées originales OU sujet personnalisé */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-ivory">
              Choisissez une idée 100 % originale (même niche &amp; même mécanique) ou écrivez la vôtre :
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {result.originalIdeas.map((idea, idx) => {
                const active = selectedIdeaIndex === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedIdeaIndex(idx)}
                    className={`text-left rounded-xl border p-3.5 space-y-1.5 transition-colors cursor-pointer ${
                      active
                        ? 'border-gold bg-gold/12 text-ivory'
                        : 'border-border-subtle bg-obsidian/70 text-stone hover:border-border-strong hover:text-ivory'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                      <span className="text-gold">Idée #{idx + 1}</span>
                      <span className="text-stone tabular-nums">{idea.durationMin} min</span>
                    </div>
                    <p className="text-sm font-semibold text-ivory leading-snug">{idea.title}</p>
                    <p className="text-xs text-ivory/80 leading-relaxed">{idea.topic}</p>
                    {idea.rationale && (
                      <p className="text-[11px] text-stone leading-snug pt-0.5">{idea.rationale}</p>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => setSelectedIdeaIndex(-1)}
                className={`text-xs font-mono underline underline-offset-4 cursor-pointer ${
                  selectedIdeaIndex === -1 ? 'text-gold' : 'text-stone hover:text-ivory'
                }`}
              >
                Utiliser mon propre sujet personnalisé
              </button>
              {selectedIdeaIndex === -1 && (
                <textarea
                  rows={2}
                  maxLength={800}
                  value={customTopic}
                  onChange={(e) => setCustomTopic(e.target.value)}
                  placeholder="Écrivez votre propre idée dans la même niche…"
                  className="w-full rounded-xl bg-obsidian border border-gold/50 px-3.5 py-2.5 text-sm text-ivory placeholder:text-stone-dim"
                />
              )}
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={handleApplySimilar}
              className="w-full sm:w-auto min-h-[50px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-crimson hover:bg-crimson-hover text-ivory text-sm sm:text-base font-semibold transition-colors shadow-lg shadow-crimson/20 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>Créer une vidéo similaire (100 % originale)</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
