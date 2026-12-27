import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileAudio,
  ImagePlus,
  KeyRound,
  Link2,
  Loader2,
  Search,
  Settings2,
  Sparkles,
  TrendingUp,
  Tv,
  Video,
  Wand2,
  X,
} from 'lucide-react';
import type {
  ChannelAuditIdea,
  ChannelAuditResult,
  ScriptLanguage,
  ViralVideoAnalysis,
} from '../types/studio';
import { useI18n } from '../contexts/I18nContext';
import { resolveLanguage } from '../lib/languages';
import { analyzeViralVideo, auditChannel, getErrorCode } from '../lib/studioApi';
import {
  detectSocialLink,
  fetchVideoMetadataOrTranscript,
  fetchYoutubeChannelVideos,
  formatChannelVideosForAudit,
  getPlatformLabel,
  loadTranscriptEndpoint,
  loadYoutubeApiKey,
  saveTranscriptEndpoint,
  saveYoutubeApiKey,
  type ChannelVideoEntry,
} from '../lib/viralLinkService';

interface ViralAnalyzerPanelProps {
  language: ScriptLanguage;
  customLanguageName: string;
  externalYoutubeApiKey?: string;
  onYoutubeApiKeyChange?: (key: string) => void;
  onApplyTopic: (idea: string) => void;
  onApplyDuration?: (durationMinutes: number) => void;
  onOpenByokPanel: () => void;
  onNotify: (message: string, tone?: 'ok' | 'err') => void;
}

type AnalyzerMode = 'video' | 'channel';

export const ViralAnalyzerPanel: React.FC<ViralAnalyzerPanelProps> = ({
  language,
  customLanguageName,
  externalYoutubeApiKey,
  onYoutubeApiKeyChange,
  onApplyTopic,
  onApplyDuration,
  onOpenByokPanel,
  onNotify,
}) => {
  const { t, isRtlUi } = useI18n();
  const v = t.viral;

  const [open, setOpen] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [manualMode, setManualMode] = useState<AnalyzerMode | null>(null);

  // Optional external relay & YouTube API key settings (persisted in localStorage)
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [transcriptEndpoint, setTranscriptEndpoint] = useState<string>(() =>
    loadTranscriptEndpoint()
  );
  const [youtubeApiKey, setYoutubeApiKey] = useState<string>(() => loadYoutubeApiKey());
  const [endpointDraft, setEndpointDraft] = useState<string>(transcriptEndpoint);
  const [youtubeKeyDraft, setYoutubeKeyDraft] = useState<string>(youtubeApiKey);

  // Video mode state
  const [title, setTitle] = useState('');
  const [transcriptOrSummary, setTranscriptOrSummary] = useState('');
  const [publicThumbUrl, setPublicThumbUrl] = useState<string | null>(null);
  const [thumbnailDataUrl, setThumbnailDataUrl] = useState<string | null>(null);
  const [thumbnailName, setThumbnailName] = useState<string | null>(null);
  const [mediaFileName, setMediaFileName] = useState<string | null>(null);
  const [isFetchingVideo, setIsFetchingVideo] = useState(false);
  const [showManualSteps, setShowManualSteps] = useState(true);
  const [fetchInfoNote, setFetchInfoNote] = useState<string | null>(null);
  const [copiedRefScript, setCopiedRefScript] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<ViralVideoAnalysis | null>(null);

  // Channel mode state
  const [channelName, setChannelName] = useState('');
  const [channelVideosText, setChannelVideosText] = useState('');
  const [loadedChannelVideos, setLoadedChannelVideos] = useState<ChannelVideoEntry[]>([]);
  const [isLoadingChannel, setIsLoadingChannel] = useState(false);
  const [channelScreenshotUrl, setChannelScreenshotUrl] = useState<string | null>(null);
  const [channelScreenshotName, setChannelScreenshotName] = useState<string | null>(null);
  const [isAuditing, setIsAuditing] = useState(false);
  const [auditResult, setAuditResult] = useState<ChannelAuditResult | null>(null);

  // Shared error state
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const thumbInputRef = useRef<HTMLInputElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const screenshotInputRef = useRef<HTMLInputElement | null>(null);

  const resolvedLang = resolveLanguage(language, customLanguageName);
  const isContentRtl = resolvedLang.rtl;

  const detected = useMemo(() => detectSocialLink(urlInput), [urlInput]);
  const effectiveMode: AnalyzerMode = useMemo(() => {
    if (manualMode) return manualMode;
    if (detected.linkType === 'channel') return 'channel';
    return 'video';
  }, [manualMode, detected.linkType]);

  // Sync YouTube API key when updated from Clés API / Mode BYOK panel
  useEffect(() => {
    if (typeof externalYoutubeApiKey === 'string') {
      const cleaned = externalYoutubeApiKey.trim();
      setYoutubeApiKey(cleaned);
      setYoutubeKeyDraft(cleaned);
    }
  }, [externalYoutubeApiKey]);

  // Clear error when switching modes
  useEffect(() => {
    setError(null);
    setErrorCode(null);
  }, [effectiveMode]);

  const platformLabel = getPlatformLabel(detected.platform);
  const hasAnyUrl = urlInput.trim().length > 0;
  const canFetchVideo =
    !isFetchingVideo && detected.isValidUrl && effectiveMode === 'video';
  const canAnalyzeVideo =
    !isAnalyzing &&
    (title.trim().length >= 3 || transcriptOrSummary.trim().length >= 20);
  const canLoadYoutubeChannel =
    !isLoadingChannel &&
    detected.platform === 'youtube' &&
    Boolean(youtubeApiKey.trim());
  const canAuditChannel =
    !isAuditing &&
    (channelVideosText.trim().length >= 10 || Boolean(channelScreenshotUrl));

  const handleUrlChange = (nextUrl: string) => {
    setUrlInput(nextUrl);
    setManualMode(null);
    setFetchInfoNote(null);
    setError(null);
    setErrorCode(null);
  };

  const handleSaveSettings = () => {
    const cleanEp = endpointDraft.trim();
    const cleanYt = youtubeKeyDraft.trim();
    saveTranscriptEndpoint(cleanEp);
    saveYoutubeApiKey(cleanYt);
    setTranscriptEndpoint(cleanEp);
    setYoutubeApiKey(cleanYt);
    onYoutubeApiKeyChange?.(cleanYt);
    setSettingsOpen(false);
    onNotify(v.settingsSavedToast);
  };

  const handleReadImageFile = (
    file: File | null,
    onSuccess: (dataUrl: string, name: string) => void
  ) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify(v.invalidImageErr, 'err');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      onNotify(v.imageTooLargeErr, 'err');
      return;
    }
    try {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          onSuccess(reader.result, file.name);
        }
      };
      reader.onerror = () => {
        onNotify(v.invalidImageErr, 'err');
      };
      reader.readAsDataURL(file);
    } catch {
      onNotify(v.invalidImageErr, 'err');
    }
  };

  const handleClearThumbnail = () => {
    setThumbnailDataUrl(null);
    setThumbnailName(null);
    if (thumbInputRef.current) thumbInputRef.current.value = '';
  };

  const handleClearScreenshot = () => {
    setChannelScreenshotUrl(null);
    setChannelScreenshotName(null);
    if (screenshotInputRef.current) screenshotInputRef.current.value = '';
  };

  const handleMediaFileSelected = (file: File | null) => {
    if (!file) return;
    setMediaFileName(file.name);
    setShowManualSteps(true);
    onNotify(v.mediaSelectedNote);
  };

  const handleFetchVideo = async () => {
    if (!canFetchVideo) return;
    setIsFetchingVideo(true);
    setError(null);
    setErrorCode(null);
    setFetchInfoNote(null);

    try {
      const info = await fetchVideoMetadataOrTranscript(
        urlInput,
        transcriptEndpoint
      );
      if (info.title) setTitle(info.title);
      if (info.thumbnailUrl) setPublicThumbUrl(info.thumbnailUrl);
      if (info.transcript) {
        setTranscriptOrSummary(info.transcript);
        setShowManualSteps(false);
      } else {
        setShowManualSteps(true);
      }

      if (info.ok && info.source === 'relay' && info.transcript) {
        setFetchInfoNote(v.fetchRelaySuccess);
        onNotify(v.fetchRelaySuccess);
      } else if (info.ok && info.source === 'oembed') {
        setFetchInfoNote(v.fetchOembedSuccess);
        onNotify(v.fetchOembedSuccess);
      } else {
        setFetchInfoNote(
          info.error ? `${v.fetchFallbackNote} (${info.error})` : v.fetchFallbackNote
        );
      }
    } catch (err) {
      setShowManualSteps(true);
      setFetchInfoNote(
        err instanceof Error ? `${v.fetchFallbackNote} (${err.message})` : v.fetchFallbackNote
      );
    } finally {
      setIsFetchingVideo(false);
    }
  };

  const handleCopyRefScript = async () => {
    const text = transcriptOrSummary.trim();
    if (!text) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedRefScript(true);
      onNotify(v.copiedToast);
      window.setTimeout(() => setCopiedRefScript(false), 1800);
    } catch {
      onNotify('Copie impossible dans ce navigateur.', 'err');
    }
  };

  const handleAnalyzeVideo = async () => {
    if (!canAnalyzeVideo) {
      onNotify(v.videoMinInputErr, 'err');
      return;
    }
    setIsAnalyzing(true);
    setError(null);
    setErrorCode(null);

    try {
      const result = await analyzeViralVideo({
        title: title.trim() || 'Vidéo de référence',
        referenceUrl: detected.isValidUrl ? detected.normalizedUrl : undefined,
        transcriptOrSummary: transcriptOrSummary.trim() || title.trim(),
        thumbnailDataUrl: thumbnailDataUrl || undefined,
        language,
        languageName: resolvedLang.geminiName,
      });
      setAnalysis(result);
      onNotify(v.analyzeSuccessToast);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Impossible d'analyser cette vidéo pour le moment.";
      setError(msg);
      setErrorCode(getErrorCode(err));
      onNotify(msg, 'err');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleLoadYoutubeChannel = async () => {
    if (!canLoadYoutubeChannel) return;
    setIsLoadingChannel(true);
    setError(null);
    setErrorCode(null);

    try {
      const result = await fetchYoutubeChannelVideos(urlInput, youtubeApiKey);
      if (!result.ok) {
        setError(result.error || 'Impossible de charger la chaîne YouTube.');
        onNotify(result.error || 'Impossible de charger la chaîne YouTube.', 'err');
        return;
      }
      if (result.channelTitle) setChannelName(result.channelTitle);
      setLoadedChannelVideos(result.videos);
      if (result.videos.length > 0) {
        setChannelVideosText(formatChannelVideosForAudit(result.videos));
        onNotify(`${result.videos.length} ${v.youtubeLoadedToast}`);
      } else {
        setError('Aucune vidéo publique récente trouvée sur cette chaîne.');
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Erreur réseau YouTube API.';
      setError(msg);
      onNotify(msg, 'err');
    } finally {
      setIsLoadingChannel(false);
    }
  };

  const handleRunChannelAudit = async () => {
    if (!canAuditChannel) {
      onNotify(v.channelMinInputErr, 'err');
      return;
    }
    setIsAuditing(true);
    setError(null);
    setErrorCode(null);

    try {
      const result = await auditChannel({
        channelUrl: detected.isValidUrl ? detected.normalizedUrl : undefined,
        channelName: channelName.trim() || detected.handleOrId || undefined,
        platform: platformLabel || undefined,
        recentVideosText: channelVideosText.trim(),
        screenshotDataUrl: channelScreenshotUrl || undefined,
        language,
        languageName: resolvedLang.geminiName,
      });
      setAuditResult(result);
      onNotify(v.auditSuccessToast);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Impossible d'auditer cette chaîne pour le moment.";
      setError(msg);
      setErrorCode(getErrorCode(err));
      onNotify(msg, 'err');
    } finally {
      setIsAuditing(false);
    }
  };

  const scrollToTopicInput = () => {
    const topicEl = document.getElementById('story-topic');
    if (topicEl) {
      topicEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      window.setTimeout(() => topicEl.focus(), 320);
    }
  };

  const handleUseOriginalIdea = () => {
    if (!analysis) return;
    const combined = analysis.originalStoryTitle
      ? `${analysis.originalStoryTitle} — ${analysis.originalStoryIdea}`
      : analysis.originalStoryIdea;
    onApplyTopic(combined);
    onNotify(v.prefilledToast);
    scrollToTopicInput();
  };

  const handleLaunchAuditIdea = (idea: ChannelAuditIdea) => {
    const combined = idea.title ? `${idea.title} — ${idea.pitch}` : idea.pitch;
    onApplyTopic(combined);
    if (onApplyDuration && Number.isFinite(idea.suggestedDurationMin)) {
      onApplyDuration(idea.suggestedDurationMin);
    }
    onNotify(v.prefilledToast);
    scrollToTopicInput();
  };

  const pillars = analysis
    ? [
        { label: v.pillarHook, value: analysis.hookMechanism },
        { label: v.pillarTension, value: analysis.tensionEscalation },
        { label: v.pillarTurningPoint, value: analysis.turningPoint },
        { label: v.pillarPacing, value: analysis.scenePacing },
        { label: v.pillarEmotion, value: analysis.emotionalAngle },
      ]
    : [];

  return (
    <section
      dir={isRtlUi ? 'rtl' : 'ltr'}
      className="rounded-2xl border border-border-subtle bg-surface overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="w-full min-h-[58px] px-5 sm:px-6 py-4 flex items-center justify-between gap-4 text-start hover:bg-surface-elevated/60 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-crimson/15 border border-crimson/40 flex items-center justify-center shrink-0">
            <TrendingUp className="w-4 h-4 text-gold" />
          </span>
          <div className="min-w-0">
            <div className="text-sm sm:text-base font-semibold text-ivory">
              {v.panelTitle}
            </div>
            <div className="text-xs text-stone truncate">{v.panelSubtitle}</div>
          </div>
        </div>
        {open ? (
          <ChevronUp className="w-4 h-4 text-stone shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-stone shrink-0" />
        )}
      </button>

      {open && (
        <div className="px-5 sm:px-6 pb-6 pt-4 border-t border-border-subtle space-y-5">
          <p className="text-xs text-stone leading-relaxed">{v.introText}</p>

          {/* Champ URL unique avec détection automatique */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="viral-smart-url"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-ivory"
              >
                <Link2 className="w-3.5 h-3.5 text-gold shrink-0" />
                <span>{v.urlLabel}</span>
              </label>

              <button
                type="button"
                onClick={() => {
                  setEndpointDraft(transcriptEndpoint);
                  setYoutubeKeyDraft(youtubeApiKey);
                  setSettingsOpen((prev) => !prev);
                }}
                className="inline-flex items-center gap-1.5 text-[11px] font-mono text-gold hover:text-gold-soft cursor-pointer"
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span>{v.settingsToggle}</span>
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                id="viral-smart-url"
                type="url"
                dir="ltr"
                value={urlInput}
                onChange={(e) => handleUrlChange(e.target.value)}
                disabled={isFetchingVideo || isLoadingChannel || isAnalyzing || isAuditing}
                placeholder={v.urlPlaceholder}
                className="flex-1 min-h-[46px] rounded-xl bg-obsidian border border-border-subtle focus:border-gold px-3.5 py-2.5 text-sm text-ivory placeholder:text-stone-dim"
              />

              {effectiveMode === 'video' ? (
                <button
                  type="button"
                  disabled={!canFetchVideo}
                  onClick={() => void handleFetchVideo()}
                  className="min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-gold/50 bg-gold/10 hover:bg-gold/20 disabled:opacity-45 text-xs sm:text-sm font-semibold text-gold transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0"
                >
                  {isFetchingVideo ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{v.fetchingVideoBtn}</span>
                    </>
                  ) : (
                    <>
                      <Search className="w-4 h-4" />
                      <span>{v.fetchVideoBtn}</span>
                    </>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!canLoadYoutubeChannel}
                  onClick={() => void handleLoadYoutubeChannel()}
                  className="min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-gold/50 bg-gold/10 hover:bg-gold/20 disabled:opacity-45 text-xs sm:text-sm font-semibold text-gold transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0"
                >
                  {isLoadingChannel ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{v.loadingYoutubeBtn}</span>
                    </>
                  ) : (
                    <>
                      <Tv className="w-4 h-4" />
                      <span>{v.loadYoutubeBtn}</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {/* Détection en direct + sélecteur de mode manuel */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                {hasAnyUrl && (
                  <>
                    <span className="px-2 py-0.5 rounded border border-gold/40 bg-gold/10 text-gold">
                      {platformLabel || v.detectedBadgeUnknown}
                    </span>
                    <span className="px-2 py-0.5 rounded border border-border-strong bg-obsidian text-ivory/90">
                      {detected.linkType === 'video'
                        ? v.detectedBadgeVideo
                        : detected.linkType === 'channel'
                          ? v.detectedBadgeChannel
                          : effectiveMode === 'video'
                            ? v.modeVideo
                            : v.modeChannel}
                    </span>
                  </>
                )}
              </div>

              <div className="inline-flex rounded-xl border border-border-subtle bg-obsidian p-1 gap-1">
                <button
                  type="button"
                  onClick={() => setManualMode('video')}
                  className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    effectiveMode === 'video'
                      ? 'bg-crimson text-ivory'
                      : 'text-stone hover:text-ivory'
                  }`}
                >
                  <Video className="w-3.5 h-3.5" />
                  <span>{v.modeVideo}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setManualMode('channel')}
                  className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    effectiveMode === 'channel'
                      ? 'bg-crimson text-ivory'
                      : 'text-stone hover:text-ivory'
                  }`}
                >
                  <Tv className="w-3.5 h-3.5" />
                  <span>{v.modeChannel}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Paramètres optionnels : TRANSCRIPT_ENDPOINT et YOUTUBE_API_KEY */}
          {settingsOpen && (
            <div className="rounded-xl border border-gold/35 bg-obsidian/80 p-4 space-y-3.5">
              <p className="text-xs text-stone leading-relaxed">{v.settingsHint}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label
                    htmlFor="viral-transcript-endpoint"
                    className="block text-[11px] font-mono text-gold"
                  >
                    {v.transcriptEndpointLabel}
                  </label>
                  <input
                    id="viral-transcript-endpoint"
                    type="url"
                    dir="ltr"
                    value={endpointDraft}
                    onChange={(e) => setEndpointDraft(e.target.value)}
                    placeholder={v.transcriptEndpointPlaceholder}
                    className="w-full min-h-[40px] rounded-lg bg-surface border border-border-subtle focus:border-gold px-3 py-2 text-xs text-ivory placeholder:text-stone-dim font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="viral-youtube-key"
                    className="block text-[11px] font-mono text-gold"
                  >
                    {v.youtubeApiKeyLabel}
                  </label>
                  <input
                    id="viral-youtube-key"
                    type="password"
                    dir="ltr"
                    value={youtubeKeyDraft}
                    onChange={(e) => setYoutubeKeyDraft(e.target.value)}
                    placeholder={v.youtubeApiKeyPlaceholder}
                    className="w-full min-h-[40px] rounded-lg bg-surface border border-border-subtle focus:border-gold px-3 py-2 text-xs text-ivory placeholder:text-stone-dim font-mono"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-border-subtle text-xs text-stone hover:text-ivory cursor-pointer"
                >
                  {t.plans.close}
                </button>
                <button
                  type="button"
                  onClick={handleSaveSettings}
                  className="min-h-[38px] px-4 py-1.5 rounded-lg bg-gold text-obsidian text-xs font-semibold hover:bg-gold-soft cursor-pointer"
                >
                  {v.settingsSaveBtn}
                </button>
              </div>
            </div>
          )}

          {/* MODE 1 : VIDÉO PRÉCISE */}
          {effectiveMode === 'video' && (
            <div className="space-y-4 pt-2 border-t border-border-subtle">
              {fetchInfoNote && (
                <div className="rounded-xl border border-gold/30 bg-gold/5 px-3.5 py-2.5 text-xs text-ivory/90 flex items-center gap-3">
                  {publicThumbUrl && (
                    <img
                      src={publicThumbUrl}
                      alt=""
                      className="w-16 h-10 object-cover rounded border border-border-strong shrink-0"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                  )}
                  <span className="leading-relaxed">{fetchInfoNote}</span>
                </div>
              )}

              {showManualSteps && (
                <div className="rounded-xl border border-border-subtle bg-obsidian/65 p-3.5 space-y-1.5">
                  <p className="text-xs font-semibold text-gold">{v.manualStepsTitle}</p>
                  <p className="text-xs text-stone leading-relaxed">{v.manualStep1}</p>
                  <p className="text-xs text-stone leading-relaxed">{v.manualStep2}</p>
                  <p className="text-xs text-stone leading-relaxed">{v.manualStep3}</p>
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="viral-title" className="block text-xs font-semibold text-ivory">
                  {v.videoTitleLabel}
                </label>
                <input
                  id="viral-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  disabled={isAnalyzing}
                  placeholder={v.videoTitlePlaceholder}
                  className="w-full min-h-[44px] rounded-xl bg-obsidian border border-border-subtle focus:border-gold px-3.5 py-2 text-sm text-ivory placeholder:text-stone-dim"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="viral-transcript"
                  className="block text-xs font-semibold text-ivory"
                >
                  {v.pasteTranscriptLabel}
                </label>
                <textarea
                  id="viral-transcript"
                  rows={4}
                  maxLength={12000}
                  value={transcriptOrSummary}
                  onChange={(e) => setTranscriptOrSummary(e.target.value)}
                  disabled={isAnalyzing}
                  placeholder={v.pasteTranscriptPlaceholder}
                  className="w-full rounded-xl bg-obsidian border border-border-subtle focus:border-gold px-3.5 py-3 text-sm text-ivory placeholder:text-stone-dim leading-relaxed resize-y"
                />
              </div>

              {/* Script de référence lisible + Copier */}
              {transcriptOrSummary.trim().length > 0 && (
                <div className="rounded-xl border border-border-strong bg-obsidian/80 p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-gold">
                      {v.refScriptHeading}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyRefScript()}
                      className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-gold/45 bg-gold/10 hover:bg-gold/20 text-xs font-medium text-gold cursor-pointer"
                    >
                      {copiedRefScript ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{v.copyRefScriptBtn}</span>
                    </button>
                  </div>
                  <p className="text-xs text-ivory/85 whitespace-pre-wrap leading-relaxed max-h-40 overflow-y-auto">
                    {transcriptOrSummary.trim()}
                  </p>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-border-strong bg-surface-elevated hover:border-gold/50 text-xs font-medium text-ivory cursor-pointer">
                    <FileAudio className="w-4 h-4 text-gold shrink-0" />
                    <span>{mediaFileName || v.importAudioVideoBtn}</span>
                    <input
                      ref={mediaInputRef}
                      type="file"
                      accept="audio/*,video/*"
                      disabled={isAnalyzing}
                      className="sr-only"
                      onChange={(e) =>
                        handleMediaFileSelected(e.target.files?.[0] ?? null)
                      }
                    />
                  </label>

                  <label className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-border-strong bg-surface-elevated hover:border-gold/50 text-xs font-medium text-ivory cursor-pointer">
                    <ImagePlus className="w-4 h-4 text-gold shrink-0" />
                    <span>
                      {thumbnailDataUrl ? v.thumbnailChangeBtn : v.thumbnailAddBtn}
                    </span>
                    <input
                      ref={thumbInputRef}
                      type="file"
                      accept="image/*"
                      disabled={isAnalyzing}
                      className="sr-only"
                      onChange={(e) =>
                        handleReadImageFile(e.target.files?.[0] ?? null, (dataUrl, name) => {
                          setThumbnailDataUrl(dataUrl);
                          setThumbnailName(name);
                        })
                      }
                    />
                  </label>

                  {thumbnailDataUrl && (
                    <div className="flex items-center gap-2 rounded-xl border border-border-subtle bg-obsidian px-2.5 py-1.5">
                      <img
                        src={thumbnailDataUrl}
                        alt=""
                        className="w-12 h-7 object-cover rounded border border-border-strong"
                      />
                      <span className="text-[11px] font-mono text-stone max-w-[120px] truncate">
                        {thumbnailName || 'image'}
                      </span>
                      <button
                        type="button"
                        onClick={handleClearThumbnail}
                        aria-label="Remove thumbnail"
                        className="text-stone hover:text-crimson-soft p-0.5 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={!canAnalyzeVideo}
                  onClick={() => void handleAnalyzeVideo()}
                  className="min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-crimson hover:bg-crimson-hover disabled:bg-surface-elevated disabled:text-stone-dim disabled:border disabled:border-border-subtle text-sm font-semibold text-ivory transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0"
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{v.analyzingBtn}</span>
                    </>
                  ) : (
                    <>
                      <Wand2 className="w-4 h-4" />
                      <span>{v.analyzeOriginalBtn}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* MODE 2 : AUDIT DE CHAÎNE / PROFIL */}
          {effectiveMode === 'channel' && (
            <div className="space-y-4 pt-2 border-t border-border-subtle">
              {(!youtubeApiKey.trim() || detected.platform !== 'youtube') && (
                <div className="rounded-xl border border-border-subtle bg-obsidian/65 px-3.5 py-2.5 text-xs text-stone leading-relaxed">
                  {v.youtubeNoKeyHint}
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="viral-channel-name"
                  className="block text-xs font-semibold text-ivory"
                >
                  {v.channelNameLabel}
                </label>
                <input
                  id="viral-channel-name"
                  type="text"
                  value={channelName}
                  onChange={(e) => setChannelName(e.target.value)}
                  disabled={isAuditing}
                  placeholder={v.channelNamePlaceholder}
                  className="w-full min-h-[44px] rounded-xl bg-obsidian border border-border-subtle focus:border-gold px-3.5 py-2 text-sm text-ivory placeholder:text-stone-dim"
                />
              </div>

              {loadedChannelVideos.length > 0 && (
                <div className="rounded-xl border border-gold/30 bg-gold/5 p-3 space-y-1.5 max-h-40 overflow-y-auto">
                  {loadedChannelVideos.map((vid) => (
                    <div
                      key={vid.id || vid.title}
                      className="flex items-center justify-between gap-2 text-xs text-ivory/90"
                    >
                      <span className="truncate">{vid.title}</span>
                      <span className="font-mono text-[11px] text-gold shrink-0 tabular-nums">
                        {vid.durationFormatted}
                        {vid.viewCount > 0 ? ` · ${vid.viewCount.toLocaleString('fr-FR')}` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="viral-channel-titles"
                  className="block text-xs font-semibold text-ivory"
                >
                  {v.channelTitlesLabel}
                </label>
                <textarea
                  id="viral-channel-titles"
                  rows={5}
                  maxLength={8000}
                  value={channelVideosText}
                  onChange={(e) => setChannelVideosText(e.target.value)}
                  disabled={isAuditing}
                  placeholder={v.channelTitlesPlaceholder}
                  className="w-full rounded-xl bg-obsidian border border-border-subtle focus:border-gold px-3.5 py-3 text-sm text-ivory placeholder:text-stone-dim leading-relaxed resize-y"
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-border-strong bg-surface-elevated hover:border-gold/50 text-xs font-medium text-ivory cursor-pointer">
                    <ImagePlus className="w-4 h-4 text-gold shrink-0" />
                    <span>
                      {channelScreenshotUrl
                        ? v.screenshotChangeBtn
                        : v.screenshotAddBtn}
                    </span>
                    <input
                      ref={screenshotInputRef}
                      type="file"
                      accept="image/*"
                      disabled={isAuditing}
                      className="sr-only"
                      onChange={(e) =>
                        handleReadImageFile(e.target.files?.[0] ?? null, (dataUrl, name) => {
                          setChannelScreenshotUrl(dataUrl);
                          setChannelScreenshotName(name);
                        })
                      }
                    />
                  </label>

                  {channelScreenshotUrl && (
                    <div className="flex items-center gap-2 rounded-xl border border-border-subtle bg-obsidian px-2.5 py-1.5">
                      <img
                        src={channelScreenshotUrl}
                        alt=""
                        className="w-12 h-7 object-cover rounded border border-border-strong"
                      />
                      <span className="text-[11px] font-mono text-stone max-w-[140px] truncate">
                        {channelScreenshotName || 'screenshot'}
                      </span>
                      <button
                        type="button"
                        onClick={handleClearScreenshot}
                        aria-label="Remove screenshot"
                        className="text-stone hover:text-crimson-soft p-0.5 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={!canAuditChannel}
                  onClick={() => void handleRunChannelAudit()}
                  className="min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-crimson hover:bg-crimson-hover disabled:bg-surface-elevated disabled:text-stone-dim disabled:border disabled:border-border-subtle text-sm font-semibold text-ivory transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0"
                >
                  {isAuditing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{v.auditingBtn}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>{v.runAuditBtn}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Erreur partagée */}
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-crimson/55 bg-crimson/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 text-xs sm:text-sm text-ivory">
                <AlertTriangle className="w-4 h-4 text-crimson-soft shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
              {(errorCode === 'missing_key' || errorCode === 'auth') && (
                <button
                  type="button"
                  onClick={onOpenByokPanel}
                  className="min-h-[38px] self-start sm:self-center inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-gold/60 bg-gold/10 hover:bg-gold/20 text-xs font-semibold text-gold cursor-pointer shrink-0"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{v.openApiKeysBtn}</span>
                </button>
              )}
            </div>
          )}

          {/* Résultats mode Vidéo */}
          {effectiveMode === 'video' && analysis && (
            <div className="space-y-4 pt-4 border-t border-border-subtle">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {pillars.map((pillar) => (
                  <div
                    key={pillar.label}
                    className="rounded-xl border border-border-subtle bg-obsidian/70 p-3.5 space-y-1"
                  >
                    <p className="text-[10px] font-mono uppercase tracking-wider text-gold">
                      {pillar.label}
                    </p>
                    <p
                      dir={isContentRtl ? 'rtl' : 'ltr'}
                      className={`text-xs sm:text-sm text-ivory/90 leading-relaxed ${
                        isContentRtl ? 'text-right' : 'text-left'
                      }`}
                    >
                      {pillar.value}
                    </p>
                  </div>
                ))}

                {analysis.thumbnailTakeaway && (
                  <div className="rounded-xl border border-gold/30 bg-gold/5 p-3.5 space-y-1">
                    <p className="text-[10px] font-mono uppercase tracking-wider text-gold">
                      {v.pillarThumbnail}
                    </p>
                    <p
                      dir={isContentRtl ? 'rtl' : 'ltr'}
                      className={`text-xs sm:text-sm text-ivory/90 leading-relaxed ${
                        isContentRtl ? 'text-right' : 'text-left'
                      }`}
                    >
                      {analysis.thumbnailTakeaway}
                    </p>
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-gold/45 bg-gold/5 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <p className="text-[10px] font-mono uppercase tracking-[0.18em] text-gold">
                    {v.originalProposalEyebrow} ({resolvedLang.label})
                  </p>
                  <h3
                    dir={isContentRtl ? 'rtl' : 'ltr'}
                    className={`font-display text-lg font-semibold text-ivory ${
                      isContentRtl ? 'text-right' : 'text-left'
                    }`}
                  >
                    {analysis.originalStoryTitle}
                  </h3>
                  <p
                    dir={isContentRtl ? 'rtl' : 'ltr'}
                    className={`text-xs sm:text-sm text-ivory/85 leading-relaxed ${
                      isContentRtl ? 'text-right' : 'text-left'
                    }`}
                  >
                    {analysis.originalStoryIdea}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleUseOriginalIdea}
                  className="min-h-[44px] w-full md:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-crimson hover:bg-crimson-hover text-xs sm:text-sm font-semibold text-ivory transition-colors cursor-pointer shrink-0"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{v.prefillTopicBtn}</span>
                </button>
              </div>
            </div>
          )}

          {/* Résultats mode Chaîne / Audit */}
          {effectiveMode === 'channel' && auditResult && (
            <div className="space-y-4 pt-4 border-t border-border-subtle">
              {auditResult.takeawaySummary && (
                <div className="rounded-xl border border-gold/40 bg-gold/5 p-4">
                  <p
                    dir={isContentRtl ? 'rtl' : 'ltr'}
                    className={`text-xs sm:text-sm text-ivory leading-relaxed ${
                      isContentRtl ? 'text-right' : 'text-left'
                    }`}
                  >
                    {auditResult.takeawaySummary}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-xl border border-border-subtle bg-obsidian/70 p-3.5 space-y-2">
                  <p className="text-[10px] font-mono uppercase tracking-wider text-gold">
                    {v.auditThemesHeading}
                  </p>
                  <ul
                    dir={isContentRtl ? 'rtl' : 'ltr'}
                    className={`space-y-1 text-xs sm:text-sm text-ivory/90 list-disc list-inside ${
                      isContentRtl ? 'text-right' : 'text-left'
                    }`}
                  >
                    {(auditResult.recurringThemes || []).map((theme, idx) => (
                      <li key={idx}>{theme}</li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-border-subtle bg-obsidian/70 p-3.5 space-y-1">
                  <p className="text-[10px] font-mono uppercase tracking-wider text-gold">
                    {v.auditFormatHeading}
                  </p>
                  <p
                    dir={isContentRtl ? 'rtl' : 'ltr'}
                    className={`text-xs sm:text-sm text-ivory/90 leading-relaxed ${
                      isContentRtl ? 'text-right' : 'text-left'
                    }`}
                  >
                    {auditResult.winningFormatAndDuration}
                  </p>
                </div>

                <div className="rounded-xl border border-border-subtle bg-obsidian/70 p-3.5 space-y-1">
                  <p className="text-[10px] font-mono uppercase tracking-wider text-gold">
                    {v.auditStyleHeading}
                  </p>
                  <p
                    dir={isContentRtl ? 'rtl' : 'ltr'}
                    className={`text-xs sm:text-sm text-ivory/90 leading-relaxed ${
                      isContentRtl ? 'text-right' : 'text-left'
                    }`}
                  >
                    {auditResult.titleAndThumbnailStyle}
                  </p>
                </div>

                <div className="rounded-xl border border-border-subtle bg-obsidian/70 p-3.5 space-y-1">
                  <p className="text-[10px] font-mono uppercase tracking-wider text-gold">
                    {v.auditCadenceHeading}
                  </p>
                  <p
                    dir={isContentRtl ? 'rtl' : 'ltr'}
                    className={`text-xs sm:text-sm text-ivory/90 leading-relaxed ${
                      isContentRtl ? 'text-right' : 'text-left'
                    }`}
                  >
                    {auditResult.recommendedCadence}
                  </p>
                </div>
              </div>

              <div className="space-y-3 pt-2">
                <h3 className="text-xs font-mono uppercase tracking-[0.16em] text-gold">
                  {v.auditIdeasHeading}
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(auditResult.originalIdeas || []).map((idea, idx) => (
                    <div
                      key={`${idea.title}-${idx}`}
                      className="rounded-xl border border-border-strong bg-obsidian/75 p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <h4
                            dir={isContentRtl ? 'rtl' : 'ltr'}
                            className={`font-display text-base font-semibold text-ivory ${
                              isContentRtl ? 'text-right' : 'text-left'
                            }`}
                          >
                            {idx + 1}. {idea.title}
                          </h4>
                          <span className="font-mono text-[11px] text-gold px-2 py-0.5 rounded border border-gold/40 bg-gold/10 shrink-0 tabular-nums">
                            {idea.suggestedDurationMin} min
                          </span>
                        </div>
                        <p
                          dir={isContentRtl ? 'rtl' : 'ltr'}
                          className={`text-xs text-ivory/85 leading-relaxed ${
                            isContentRtl ? 'text-right' : 'text-left'
                          }`}
                        >
                          {idea.pitch}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleLaunchAuditIdea(idea)}
                        className="min-h-[40px] w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-crimson hover:bg-crimson-hover text-xs font-semibold text-ivory transition-colors cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{v.auditLaunchIdeaBtn}</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
