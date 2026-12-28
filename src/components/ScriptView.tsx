import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Loader2,
  Lock,
  Mic,
  Pencil,
  Play,
  RefreshCw,
  Save,
  Scissors,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import {
  VOICE_OPTIONS,
  computeChapterPlan,
  formatDurationBadge,
  type PublicationPack,
  type ScriptChapter,
  type StudioProject,
  type VoiceName,
} from '../types/studio';
import {
  assembleFluidScript,
  buildAutoChaptersBlock,
  buildFullProjectTxt,
  buildScriptTxt,
  cleanVoiceoverPart,
  copyTextToClipboard,
  countWords,
  dedupeSeam,
  downloadDataUrl,
  downloadTextFile,
  formatReadableDurationFromWords,
  slugifyFilename,
} from '../lib/studioExport';
import {
  findMatchingSpeechVoice,
  getSpeechSynthesisVoices,
  resolveLanguage,
} from '../lib/languages';
import { buildSubtitlesFromScenes, exportCuesToSrt } from '../lib/subtitles';
import {
  generateChapterVoiceover,
  generatePublicationPack,
  generateScriptChapter,
} from '../lib/studioApi';
import { useI18n } from '../contexts/I18nContext';
import { canExportContinuous, type UserPlan } from '../lib/planService';
import { composeCleanDescription } from '../lib/publicationPackUtils';

interface ScriptViewProps {
  project: StudioProject;
  userPlan: UserPlan;
  onOpenUpgrade: (notice?: string) => void;
  onUpdateVoice: (voice: VoiceName) => void;
  onSaveChapterAudio: (chapterIndex: number, audioUrl: string) => void;
  onSaveRegeneratedScript: (
    chapters: ScriptChapter[],
    assembledScript: string,
    totalWords: number
  ) => void;
  onSavePublicationPack: (pack: PublicationPack) => void;
  onOpenMontage: () => void;
  onNotify: (message: string, tone?: 'ok' | 'err') => void;
}

export const ScriptView: React.FC<ScriptViewProps> = ({
  project,
  userPlan,
  onOpenUpgrade,
  onUpdateVoice,
  onSaveChapterAudio,
  onSaveRegeneratedScript,
  onSavePublicationPack,
  onOpenMontage,
  onNotify,
}) => {
  const { t } = useI18n();
  const exportAllowed = canExportContinuous(userPlan);
  const [viewMode, setViewMode] = useState<'fluid' | 'parts'>('fluid');
  const [copiedFull, setCopiedFull] = useState(false);
  const [copiedChapter, setCopiedChapter] = useState<number | null>(null);
  const [loadingAudioIdx, setLoadingAudioIdx] = useState<number | null>(null);
  const [audioErrors, setAudioErrors] = useState<Record<number, string>>({});
  const [isGeneratingPack, setIsGeneratingPack] = useState(false);
  const [packError, setPackError] = useState<string | null>(null);
  const [copiedPackKey, setCopiedPackKey] = useState<string | null>(null);
  const [editingChapterIdx, setEditingChapterIdx] = useState<number | null>(null);
  const [editingText, setEditingText] = useState('');
  const [regenSingleChapterIdx, setRegenSingleChapterIdx] = useState<number | null>(null);

  const [speechVoices, setSpeechVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voicesChecked, setVoicesChecked] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const [regenState, setRegenState] = useState<{
    running: boolean;
    step: number;
    total: number;
    label: string;
    words: number;
    error: string | null;
  }>({
    running: false,
    step: 0,
    total: project.chapters.length || 1,
    label: '',
    words: 0,
    error: null,
  });

  const regenAbortRef = useRef<AbortController | null>(null);

  const resolvedLang = useMemo(
    () => resolveLanguage(project.language, project.customLanguageName),
    [project.language, project.customLanguageName]
  );
  const isRtl = Boolean(project.isRtl ?? resolvedLang.rtl);

  const matchedBrowserVoice = useMemo(
    () => findMatchingSpeechVoice(speechVoices, resolvedLang.bcp47),
    [speechVoices, resolvedLang.bcp47]
  );

  useEffect(() => {
    let active = true;
    void getSpeechSynthesisVoices().then((list) => {
      if (active) {
        setSpeechVoices(list);
        setVoicesChecked(true);
      }
    });
    return () => {
      active = false;
      regenAbortRef.current?.abort();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const assembledScript = useMemo(() => {
    if (project.assembledScript && project.assembledScript.trim().length > 0) {
      return project.assembledScript.trim();
    }
    return assembleFluidScript(project.chapters);
  }, [project.assembledScript, project.chapters]);

  const exactWordCount = useMemo(() => countWords(assembledScript), [assembledScript]);
  const readableDuration = useMemo(
    () => formatReadableDurationFromWords(exactWordCount),
    [exactWordCount]
  );
  const fluidParagraphs = useMemo(
    () =>
      assembledScript
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean),
    [assembledScript]
  );

  const meetsMinimum = exactWordCount >= project.duration * 145;

  const handleToggleBrowserSpeech = (textToSpeak: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      onNotify("La lecture vocale navigateur n'est pas disponible sur cet appareil.", 'err');
      return;
    }

    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(textToSpeak.slice(0, 4500));
    utterance.lang = matchedBrowserVoice?.lang || resolvedLang.bcp47;
    if (matchedBrowserVoice) {
      utterance.voice = matchedBrowserVoice;
    }
    utterance.rate = 0.96;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);

    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const openExportUpgradeNotice = () => {
    onOpenUpgrade(
      "Le bouton « Tout copier », l'export .txt, les sous-titres .srt et le pack complet sont réservés aux plans Pass 7 jours, Pro Mensuel, Pro Annuel et au mode BYOK. La lecture à l'écran et la copie scène par scène restent gratuites."
    );
  };

  const handleCopyScript = async () => {
    if (!exportAllowed) {
      openExportUpgradeNotice();
      return;
    }
    const ok = await copyTextToClipboard(assembledScript);
    if (ok) {
      setCopiedFull(true);
      onNotify('Script fluide complet copié pour votre voix off.');
      setTimeout(() => setCopiedFull(false), 2000);
    } else {
      onNotify('Impossible de copier automatiquement.', 'err');
    }
  };

  const handleCopyChapter = async (idx: number, text: string) => {
    const ok = await copyTextToClipboard(cleanVoiceoverPart(text));
    if (ok) {
      setCopiedChapter(idx);
      onNotify(`Chapitre ${idx}/${project.chapters.length} copié.`);
      setTimeout(() => setCopiedChapter((c) => (c === idx ? null : c)), 1800);
    }
  };

  const handleDownloadScript = () => {
    if (!exportAllowed) {
      openExportUpgradeNotice();
      return;
    }
    const filename = `${slugifyFilename(project.title)}-script.txt`;
    downloadTextFile(filename, buildScriptTxt(project));
    onNotify('Script téléchargé en .txt.');
  };

  const handleDownloadSrt = () => {
    if (!exportAllowed) {
      openExportUpgradeNotice();
      return;
    }
    const cues = buildSubtitlesFromScenes(project.scenes);
    if (cues.length === 0) {
      onNotify('Aucune scène disponible pour générer les sous-titres.', 'err');
      return;
    }
    const filename = `${slugifyFilename(project.title)}-sous-titres.srt`;
    downloadTextFile(filename, exportCuesToSrt(cues));
    onNotify(`Sous-titres téléchargés (${cues.length} répliques .srt).`);
  };

  const handleGenerateAudio = async (chapterIndex: number, chapterText: string) => {
    setLoadingAudioIdx(chapterIndex);
    setAudioErrors((prev) => {
      const next = { ...prev };
      delete next[chapterIndex];
      return next;
    });

    try {
      const cleanChunk = cleanVoiceoverPart(chapterText).slice(0, 5800);
      const result = await generateChapterVoiceover({
        text: cleanChunk,
        language: project.language,
        languageName: resolvedLang.geminiName,
        languageBcp47: resolvedLang.bcp47,
        voice: project.selectedVoice,
      });
      onSaveChapterAudio(chapterIndex, result.audioUrl);
      onNotify(`Voix off du chapitre ${chapterIndex}/${project.chapters.length} prête.`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Impossible de générer la voix off pour le moment.';
      setAudioErrors((prev) => ({ ...prev, [chapterIndex]: msg }));
      onNotify(msg, 'err');
    } finally {
      setLoadingAudioIdx(null);
    }
  };

  const handleRegenerateScript = async () => {
    regenAbortRef.current?.abort();
    const controller = new AbortController();
    regenAbortRef.current = controller;

    const plan = computeChapterPlan(project.duration);
    const totalChapters = Math.max(1, project.chapters.length || plan.chapterCount);
    const globalPlanLines = project.chapters.map(
      (c) => `${c.index}. ${c.title} — ${(c.summary || '').slice(0, 110)}`
    );

    const newChapters: ScriptChapter[] = [];
    let assembledSoFar = '';
    let rollingSummary = '';

    try {
      for (let i = 0; i < totalChapters; i++) {
        const existing = project.chapters[i];
        const targetWords = existing?.targetWords || plan.chapterTargetWords[i] || 400;
        const chTitle = existing?.title || `Chapitre ${i + 1}`;

        setRegenState({
          running: true,
          step: i + 1,
          total: totalChapters,
          label: `${chTitle} (~${targetWords} mots)`,
          words: countWords(assembledSoFar),
          error: null,
        });

        const res = await generateScriptChapter(
          {
            title: project.title,
            topic: project.topic,
            language: project.language,
            languageName: resolvedLang.geminiName,
            languageBcp47: resolvedLang.bcp47,
            tone: project.tone || 'dramatique',
            chapter: {
              index: i + 1,
              title: chTitle,
              summary: existing?.summary || chTitle,
              focus: existing?.summary || chTitle,
              targetWords,
            },
            totalChapters,
            globalPlanLines,
            characters: project.characters,
            locations: project.locations,
            previousTail: assembledSoFar.slice(-1000),
            rollingSummary,
          },
          controller.signal
        );

        const cleanPart = dedupeSeam(assembledSoFar, res.text);
        const partWords = countWords(cleanPart);
        assembledSoFar = assembledSoFar ? `${assembledSoFar}\n\n${cleanPart}` : cleanPart;
        rollingSummary = res.rollingSummary || rollingSummary;

        newChapters.push({
          index: i + 1,
          title: chTitle,
          summary: existing?.summary || chTitle,
          targetWords,
          text: cleanPart,
          wordCount: partWords,
        });

        setRegenState((prev) => ({
          ...prev,
          words: countWords(assembledSoFar),
        }));
      }

      const finalWords = countWords(assembledSoFar);
      onSaveRegeneratedScript(newChapters, assembledSoFar, finalWords);
      setRegenState({
        running: false,
        step: 0,
        total: totalChapters,
        label: '',
        words: finalWords,
        error: null,
      });
      setViewMode('fluid');
      onNotify(
        `Script complet assemblé : ${finalWords.toLocaleString('fr-FR')} mots (~${formatReadableDurationFromWords(finalWords)}).`
      );
    } catch (err) {
      if (controller.signal.aborted) return;
      const msg =
        err instanceof Error ? err.message : 'Erreur lors de la régénération du script.';
      setRegenState((prev) => ({ ...prev, running: false, error: msg }));
      onNotify(msg, 'err');
    } finally {
      if (regenAbortRef.current === controller) {
        regenAbortRef.current = null;
      }
    }
  };

  const handleCancelRegen = () => {
    regenAbortRef.current?.abort();
    regenAbortRef.current = null;
    setRegenState({
      running: false,
      step: 0,
      total: project.chapters.length || 1,
      label: '',
      words: 0,
      error: null,
    });
  };

  const handleStartEditChapter = (chapterIndex: number, text: string) => {
    setEditingChapterIdx(chapterIndex);
    setEditingText(cleanVoiceoverPart(text));
  };

  const handleCancelEditChapter = () => {
    setEditingChapterIdx(null);
    setEditingText('');
  };

  const handleSaveEditChapter = (chapterIndex: number) => {
    const trimmed = editingText.trim();
    if (!trimmed) {
      onNotify('Le texte du chapitre ne peut pas être vide.', 'err');
      return;
    }
    const updatedChapters = project.chapters.map((ch) =>
      ch.index === chapterIndex
        ? { ...ch, text: trimmed, wordCount: countWords(trimmed) }
        : ch
    );
    const nextAssembled = assembleFluidScript(updatedChapters);
    const nextWords = countWords(nextAssembled);
    onSaveRegeneratedScript(updatedChapters, nextAssembled, nextWords);
    setEditingChapterIdx(null);
    setEditingText('');
    onNotify(`Chapitre ${chapterIndex} enregistré (${nextWords.toLocaleString('fr-FR')} mots au total).`);
  };

  const handleRegenerateSingleChapter = async (chapter: ScriptChapter) => {
    setRegenSingleChapterIdx(chapter.index);
    try {
      const totalChapters = Math.max(1, project.chapters.length);
      const chapterPos = project.chapters.findIndex((c) => c.index === chapter.index);
      const prevChapter = chapterPos > 0 ? project.chapters[chapterPos - 1] : null;
      const globalPlanLines = project.chapters.map(
        (c) => `${c.index}. ${c.title} — ${(c.summary || '').slice(0, 110)}`
      );

      const res = await generateScriptChapter({
        title: project.title,
        topic: project.topic,
        language: project.language,
        languageName: resolvedLang.geminiName,
        languageBcp47: resolvedLang.bcp47,
        tone: project.tone || 'dramatique',
        chapter: {
          index: chapter.index,
          title: chapter.title,
          summary: chapter.summary || chapter.title,
          focus: chapter.summary || chapter.title,
          targetWords: chapter.targetWords || 400,
        },
        totalChapters,
        globalPlanLines,
        characters: project.characters,
        locations: project.locations,
        previousTail: prevChapter ? cleanVoiceoverPart(prevChapter.text).slice(-1000) : '',
        rollingSummary: project.logline || '',
      });

      const cleanPart = cleanVoiceoverPart(res.text);
      const updatedChapters = project.chapters.map((ch) =>
        ch.index === chapter.index
          ? { ...ch, text: cleanPart, wordCount: countWords(cleanPart) }
          : ch
      );
      const nextAssembled = assembleFluidScript(updatedChapters);
      const nextWords = countWords(nextAssembled);
      onSaveRegeneratedScript(updatedChapters, nextAssembled, nextWords);
      if (editingChapterIdx === chapter.index) {
        setEditingChapterIdx(null);
        setEditingText('');
      }
      onNotify(`Chapitre ${chapter.index} régénéré (${countWords(cleanPart)} mots).`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Impossible de régénérer ce chapitre.';
      onNotify(msg, 'err');
    } finally {
      setRegenSingleChapterIdx(null);
    }
  };

  const handleCopyPackBlock = async (key: string, text: string, label: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedPackKey(key);
      onNotify(`${label} copié.`);
      window.setTimeout(() => setCopiedPackKey((k) => (k === key ? null : k)), 1800);
    } else {
      onNotify('Impossible de copier automatiquement.', 'err');
    }
  };

  const handleGeneratePublicationPack = async () => {
    setIsGeneratingPack(true);
    setPackError(null);
    try {
      const chaptersBlock = buildAutoChaptersBlock(project);
      const pack = await generatePublicationPack({
        title: project.title,
        logline: project.logline || project.topic,
        hook: project.hook || '',
        chaptersBlock,
        scriptDigest: assembledScript.slice(0, 2600),
        languageName: resolvedLang.geminiName,
        durationMinutes: project.duration,
      });
      onSavePublicationPack(pack);
      onNotify(
        `Pack Publication généré (${pack.titles.length} titres, description chapitrée et ${pack.hashtags.length} hashtags).`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Impossible de générer le pack publication pour le moment.';
      setPackError(msg);
      onNotify(msg, 'err');
    } finally {
      setIsGeneratingPack(false);
    }
  };

  const rawPubPack = project.publicationPack;
  const pubTitles = Array.isArray(rawPubPack?.titles) ? rawPubPack.titles : [];
  const pubHashtags = Array.isArray(rawPubPack?.hashtags) ? rawPubPack.hashtags : [];
  const pubPack =
    rawPubPack && typeof rawPubPack === 'object'
      ? {
          ...rawPubPack,
          titles: pubTitles,
          hashtags: pubHashtags,
          description: typeof rawPubPack.description === 'string' ? rawPubPack.description : '',
          chaptersBlock: typeof rawPubPack.chaptersBlock === 'string' ? rawPubPack.chaptersBlock : '',
        }
      : undefined;
  const pubFullDescription = pubPack
    ? composeCleanDescription(
        pubPack.description,
        pubPack.chaptersBlock || buildAutoChaptersBlock(project)
      )
    : '';
  const pubHashtagsLine = pubPack ? pubPack.hashtags.join(' ') : '';

  return (
    <div className="space-y-6">
      <div className="border-b border-border-subtle pb-5 space-y-2 max-w-3xl">
        <p className="text-xs font-mono uppercase tracking-[0.2em] text-gold tabular-nums">
          Voix off &amp; Sous-titres · {resolvedLang.label}
          {isRtl ? ' · RTL' : ''}
        </p>
        <h2
          dir={isRtl ? 'rtl' : 'ltr'}
          className="text-2xl sm:text-3xl font-display font-semibold text-ivory leading-tight"
        >
          {project.title}
        </h2>
        {project.logline && (
          <p dir={isRtl ? 'rtl' : 'ltr'} className="text-sm text-stone leading-relaxed">
            {project.logline}
          </p>
        )}
      </div>

      {/* Disposition 2 colonnes sur ordinateur : lecture max-w-3xl + panneau latéral métriques & exports */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-6 items-start">
        {/* Colonne latérale (affichée en haut sur mobile, sticky à droite sur ordinateur) */}
        <aside className="lg:order-2 lg:sticky lg:top-6 space-y-4">
          <section className="rounded-2xl border border-border-subtle bg-surface p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-1 gap-3">
              <div>
                <p className="text-[10px] font-mono uppercase tracking-wider text-stone-dim">
                  Compteur exact
                </p>
                <p className="text-xl font-mono font-semibold text-ivory mt-0.5 tabular-nums">
                  {exactWordCount.toLocaleString('fr-FR')} mots
                </p>
              </div>
              <div>
                <p className="text-[10px] font-mono uppercase tracking-wider text-stone-dim">
                  Durée estimée (150 m/min)
                </p>
                <p className="text-xl font-mono font-semibold text-gold mt-0.5 tabular-nums">
                  {readableDuration}
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-border-subtle">
              <p className="text-[10px] font-mono uppercase tracking-wider text-stone-dim">
                Objectif choisi
              </p>
              <p className="text-xs font-mono text-ivory mt-1 tabular-nums">
                {formatDurationBadge(project.duration)} · ~{project.targetWords.toLocaleString('fr-FR')} mots{' '}
                <span className={meetsMinimum ? 'text-gold' : 'text-crimson-soft'}>
                  {meetsMinimum ? '· atteint' : '· à étoffer'}
                </span>
              </p>
            </div>

            <div className="space-y-2 pt-3 border-t border-border-subtle">
              <button
                type="button"
                onClick={handleCopyScript}
                className={`w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                  exportAllowed
                    ? 'bg-crimson hover:bg-crimson-hover text-ivory'
                    : 'border border-border-strong bg-obsidian/70 hover:border-gold/45 text-stone hover:text-ivory'
                }`}
              >
                {copiedFull ? (
                  <>
                    <Check className="w-4 h-4" />
                    Script copié
                  </>
                ) : (
                  <>
                    {exportAllowed ? (
                      <Copy className="w-4 h-4" />
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-gold shrink-0" />
                    )}
                    <span>{t.btn.copyAll}</span>
                    {!exportAllowed && (
                      <span className="px-1.5 py-0.5 rounded border border-gold/50 bg-gold/10 text-[10px] font-mono uppercase text-gold">
                        Pro
                      </span>
                    )}
                  </>
                )}
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleDownloadScript}
                  className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                    exportAllowed
                      ? 'border-border-strong bg-surface-elevated hover:border-gold/50 text-ivory'
                      : 'border-border-subtle bg-obsidian/60 hover:border-gold/40 text-stone hover:text-ivory'
                  }`}
                >
                  {exportAllowed ? (
                    <Download className="w-3.5 h-3.5 text-gold shrink-0" />
                  ) : (
                    <Lock className="w-3 h-3 text-gold shrink-0" />
                  )}
                  <span className="truncate">{t.btn.exportTxt}</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadSrt}
                  className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                    exportAllowed
                      ? 'border-border-strong bg-surface-elevated hover:border-gold/50 text-ivory'
                      : 'border-border-subtle bg-obsidian/60 hover:border-gold/40 text-stone hover:text-ivory'
                  }`}
                >
                  {exportAllowed ? (
                    <Download className="w-3.5 h-3.5 text-gold shrink-0" />
                  ) : (
                    <Lock className="w-3 h-3 text-gold shrink-0" />
                  )}
                  <span className="truncate">{t.btn.exportSrt}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (!exportAllowed) {
                    openExportUpgradeNotice();
                    return;
                  }
                  const filename = `${slugifyFilename(project.title)}-pack-complet.txt`;
                  downloadTextFile(filename, buildFullProjectTxt(project));
                  onNotify('Pack complet téléchargé (.txt).');
                }}
                className={`w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                  exportAllowed
                    ? 'border-gold/50 bg-gold/10 hover:bg-gold/15 text-ivory'
                    : 'border-border-subtle bg-obsidian/60 hover:border-gold/40 text-stone hover:text-ivory'
                }`}
              >
                {exportAllowed ? (
                  <Download className="w-3.5 h-3.5 text-gold shrink-0" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-gold shrink-0" />
                )}
                <span>Pack complet (.txt)</span>
                {!exportAllowed && (
                  <span className="px-1.5 py-0.5 rounded border border-gold/50 bg-gold/10 text-[10px] font-mono uppercase text-gold">
                    Pro
                  </span>
                )}
              </button>

              <button
                type="button"
                disabled={regenState.running}
                onClick={handleRegenerateScript}
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-border-subtle hover:border-gold/40 bg-obsidian text-xs text-stone hover:text-ivory disabled:opacity-50 transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-gold ${regenState.running ? 'animate-spin' : ''}`} />
                Régénérer ({project.chapters.length} chap.)
              </button>
            </div>

            <div className="space-y-1.5 pt-3 border-t border-border-subtle">
              <label htmlFor="voice-select" className="block text-[10px] font-mono uppercase tracking-wider text-stone-dim">
                Voix studio
              </label>
              <select
                id="voice-select"
                value={project.selectedVoice}
                onChange={(e) => onUpdateVoice(e.target.value as VoiceName)}
                className="w-full min-h-[42px] rounded-xl bg-obsidian border border-border-strong focus:border-gold px-3 py-1.5 text-xs text-ivory cursor-pointer"
              >
                {VOICE_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label} — {v.tone}
                  </option>
                ))}
              </select>
            </div>
          </section>
        </aside>

        {/* Colonne principale de lecture confortable (max-w-3xl) */}
        <div className="lg:order-1 max-w-3xl w-full space-y-5">
          {/* Voix navigateur (SpeechSynthesis) adaptative selon la langue */}
          <section className="rounded-2xl border border-border-subtle bg-surface p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-ivory">
                <Mic className="w-4 h-4 text-gold" />
                <span>Lecture vocale navigateur ({resolvedLang.label})</span>
              </div>
              {voicesChecked && matchedBrowserVoice ? (
                <p className="text-xs text-stone">
                  Voix locale sélectionnée :{' '}
                  <strong className="text-ivory font-medium">{matchedBrowserVoice.name}</strong> (
                  {matchedBrowserVoice.lang}).
                </p>
              ) : voicesChecked ? (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-gold/90">
                  <span className="inline-flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    Aucune voix locale détectée pour « {resolvedLang.label} ».
                  </span>
                  <button
                    type="button"
                    onClick={onOpenMontage}
                    className="inline-flex items-center gap-1 text-ivory underline underline-offset-4 hover:text-gold cursor-pointer"
                  >
                    <Scissors className="w-3 h-3" />
                    Ouvrir Montage
                  </button>
                </div>
              ) : (
                <p className="text-xs text-stone">Recherche des voix locales disponibles…</p>
              )}
            </div>

            <button
              type="button"
              onClick={() => handleToggleBrowserSpeech(assembledScript)}
              className="min-h-[42px] w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-border-strong bg-surface-elevated hover:border-gold/50 text-xs font-medium text-ivory cursor-pointer"
            >
              {isSpeaking ? (
                <>
                  <Square className="w-3.5 h-3.5 text-gold fill-gold" />
                  Arrêter
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 text-gold fill-gold" />
                  Écouter
                </>
              )}
            </button>
          </section>

          {/* Pack Publication : 5 titres, description chapitrée et 12 hashtags */}
          <section className="rounded-2xl border border-gold/35 bg-surface p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.18em] text-gold">
                  <Sparkles className="w-3.5 h-3.5" />
                  Pack Publication ({resolvedLang.label})
                </p>
                <p className="text-xs text-stone">
                  5 titres percutants, description avec chapitres chronométrés et 12 hashtags
                  pertinents. Inclus automatiquement dans l&apos;export complet (.txt).
                </p>
              </div>

              <button
                type="button"
                disabled={isGeneratingPack}
                onClick={() => void handleGeneratePublicationPack()}
                className="min-h-[42px] w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-crimson hover:bg-crimson-hover disabled:opacity-60 text-xs sm:text-sm font-semibold text-ivory transition-colors cursor-pointer"
              >
                {isGeneratingPack ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Génération…
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    {pubPack ? 'Régénérer le pack' : 'Générer le pack publication'}
                  </>
                )}
              </button>
            </div>

            {packError && (
              <div
                role="alert"
                className="rounded-xl border border-crimson/50 bg-crimson/10 px-3.5 py-2.5 flex items-start gap-2 text-xs text-crimson-soft"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{packError}</span>
              </div>
            )}

            {pubPack && (
              <div className="space-y-4 pt-2 border-t border-border-subtle">
                {/* 5 titres */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-gold">
                      5 titres recommandés
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyPackBlock(
                          'titles-all',
                          pubPack.titles.join('\n'),
                          'Les 5 titres'
                        )
                      }
                      className="inline-flex items-center gap-1 text-[11px] text-stone hover:text-gold cursor-pointer"
                    >
                      {copiedPackKey === 'titles-all' ? (
                        <>
                          <Check className="w-3 h-3 text-gold" />
                          Copié
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3 text-gold" />
                          Copier les 5
                        </>
                      )}
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    {pubPack.titles.map((titleItem, idx) => {
                      const key = `title-${idx}`;
                      return (
                        <div
                          key={key}
                          className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-obsidian/70 px-3.5 py-2.5"
                        >
                          <p
                            dir={isRtl ? 'rtl' : 'ltr'}
                            className={`text-xs sm:text-sm text-ivory font-medium flex-1 ${
                              isRtl ? 'text-right' : 'text-left'
                            }`}
                          >
                            <span className="font-mono text-gold me-2">{idx + 1}.</span>
                            {titleItem}
                          </p>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyPackBlock(key, titleItem, `Titre ${idx + 1}`)
                            }
                            className="shrink-0 min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border-strong hover:border-gold/50 text-[11px] text-ivory cursor-pointer"
                          >
                            {copiedPackKey === key ? (
                              <Check className="w-3 h-3 text-gold" />
                            ) : (
                              <Copy className="w-3 h-3 text-gold" />
                            )}
                            <span>Copier</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Description + chapitres */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-gold">
                      Description &amp; chapitres
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyPackBlock('description', pubFullDescription, 'Description')
                      }
                      className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border-strong hover:border-gold/50 text-[11px] text-ivory cursor-pointer"
                    >
                      {copiedPackKey === 'description' ? (
                        <>
                          <Check className="w-3 h-3 text-gold" />
                          Copié
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3 text-gold" />
                          Copier
                        </>
                      )}
                    </button>
                  </div>
                  <pre
                    dir={isRtl ? 'rtl' : 'ltr'}
                    className={`rounded-xl border border-border-subtle bg-obsidian/70 p-3.5 text-xs sm:text-sm text-ivory/90 font-sans whitespace-pre-wrap leading-relaxed max-h-[240px] overflow-y-auto ${
                      isRtl ? 'text-right' : 'text-left'
                    }`}
                  >
                    {pubFullDescription}
                  </pre>
                </div>

                {/* Hashtags */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-gold tabular-nums">
                      {pubPack.hashtags.length} hashtags
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyPackBlock('hashtags', pubHashtagsLine, 'Hashtags')
                      }
                      className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border-strong hover:border-gold/50 text-[11px] text-ivory cursor-pointer"
                    >
                      {copiedPackKey === 'hashtags' ? (
                        <>
                          <Check className="w-3 h-3 text-gold" />
                          Copié
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3 text-gold" />
                          Copier
                        </>
                      )}
                    </button>
                  </div>
                  <div
                    dir={isRtl ? 'rtl' : 'ltr'}
                    className={`rounded-xl border border-border-subtle bg-obsidian/70 px-3.5 py-3 text-xs sm:text-sm text-gold/95 leading-relaxed ${
                      isRtl ? 'text-right' : 'text-left'
                    }`}
                  >
                    {pubHashtagsLine}
                  </div>
                </div>
              </div>
            )}
          </section>

          {(regenState.running || regenState.error) && (
            <section
              aria-live="polite"
              className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${
                regenState.error
                  ? 'bg-crimson/10 border-crimson/50'
                  : 'bg-surface border-gold/40'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  {regenState.error ? (
                    <AlertTriangle className="w-4 h-4 text-crimson-soft shrink-0 mt-0.5" />
                  ) : (
                    <Loader2 className="w-4 h-4 text-gold shrink-0 mt-0.5 animate-spin" />
                  )}
                  <div>
                    <p className="text-sm font-semibold text-ivory">
                      {regenState.error
                        ? 'Régénération interrompue'
                        : `Chapitre ${regenState.step} / ${regenState.total} — ${regenState.label}`}
                    </p>
                    <p className="text-xs font-mono text-stone mt-0.5 tabular-nums">
                      {regenState.error
                        ? regenState.error
                        : `${regenState.words.toLocaleString('fr-FR')} mots rédigés · ~${formatReadableDurationFromWords(regenState.words)} à 150 mots/min`}
                    </p>
                  </div>
                </div>
                {regenState.running && (
                  <button
                    type="button"
                    onClick={handleCancelRegen}
                    className="self-start sm:self-center px-3 py-1.5 rounded-lg border border-border-strong text-xs text-ivory hover:bg-surface-hover cursor-pointer"
                  >
                    Annuler
                  </button>
                )}
              </div>

              {!regenState.error && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] font-mono text-stone tabular-nums">
                    <span>Chapitre {regenState.step} / {regenState.total}</span>
                    <span className="text-gold">{Math.round((regenState.step / Math.max(1, regenState.total)) * 100)}%</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-surface-elevated overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-crimson via-crimson-soft to-gold transition-all duration-500"
                      style={{ width: `${Math.round((regenState.step / Math.max(1, regenState.total)) * 100)}%` }}
                    />
                  </div>
                </div>
              )}
            </section>
          )}

          <div
            role="tablist"
            aria-label="Mode d'affichage du script"
            className="inline-flex rounded-xl border border-border-subtle bg-surface p-1 self-start"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'fluid'}
              onClick={() => setViewMode('fluid')}
              className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                viewMode === 'fluid'
                  ? 'bg-surface-elevated text-gold'
                  : 'text-stone hover:text-ivory'
              }`}
            >
              Texte fluide assemblé
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'parts'}
              onClick={() => setViewMode('parts')}
              className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                viewMode === 'parts'
                  ? 'bg-surface-elevated text-gold'
                  : 'text-stone hover:text-ivory'
              }`}
            >
              Voix off par chapitre (1–{project.chapters.length})
            </button>
          </div>

          {viewMode === 'fluid' ? (
            <article
              dir={isRtl ? 'rtl' : 'ltr'}
              className="rounded-2xl border border-border-subtle bg-surface px-6 sm:px-9 py-7 sm:py-9"
            >
              <div className={`space-y-5 ${isRtl ? 'text-right' : 'text-left'}`}>
                {fluidParagraphs.map((para, i) => (
                  <p
                    key={i}
                    className="text-[15px] sm:text-[16.5px] text-ivory/92 leading-[1.88] font-sans"
                  >
                    {para}
                  </p>
                ))}
              </div>
            </article>
          ) : (
        <div className="space-y-5">
          {project.chapters.map((chapter) => {
            const isLoading = loadingAudioIdx === chapter.index;
            const chapterError = audioErrors[chapter.index];
            const metaLabel = chapter.title || `Chapitre ${chapter.index}`;
            const cleanText = cleanVoiceoverPart(chapter.text);
            const paragraphs = cleanText
              .split(/\n{2,}/)
              .map((p) => p.trim())
              .filter(Boolean);
            const partWords = countWords(cleanText);

            return (
              <article
                key={chapter.index}
                className="rounded-2xl border border-border-subtle bg-surface overflow-hidden"
              >
                <header className="px-5 sm:px-7 py-4 bg-surface-elevated/70 border-b border-border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-gold tabular-nums">
                      Chapitre {chapter.index} / {project.chapters.length} · {partWords} mots · ~{formatReadableDurationFromWords(partWords)}
                    </p>
                    <h3
                      dir={isRtl ? 'rtl' : 'ltr'}
                      className="text-lg font-display font-semibold text-ivory mt-0.5"
                    >
                      {metaLabel}
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyChapter(chapter.index, cleanText)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-strong hover:border-gold/50 text-xs text-ivory transition-colors cursor-pointer"
                    >
                      {copiedChapter === chapter.index ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-gold" />
                          Copié
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-gold" />
                          Copier
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={editingChapterIdx === chapter.index}
                      onClick={() => handleStartEditChapter(chapter.index, cleanText)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-strong hover:border-gold/50 disabled:opacity-50 text-xs text-ivory transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5 text-gold" />
                      Modifier
                    </button>

                    <button
                      type="button"
                      disabled={regenSingleChapterIdx !== null || regenState.running}
                      onClick={() => void handleRegenerateSingleChapter(chapter)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-strong hover:border-gold/50 disabled:opacity-55 text-xs text-ivory transition-colors cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 text-gold ${
                          regenSingleChapterIdx === chapter.index ? 'animate-spin' : ''
                        }`}
                      />
                      {regenSingleChapterIdx === chapter.index ? 'Régén…' : 'Régénérer'}
                    </button>

                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => handleGenerateAudio(chapter.index, cleanText)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-crimson/90 hover:bg-crimson disabled:opacity-60 text-xs font-medium text-ivory transition-colors cursor-pointer"
                    >
                      {isLoading ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Synthèse…
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3.5 h-3.5" />
                          {chapter.audioUrl ? 'Régénérer la voix' : 'Générer la voix off'}
                        </>
                      )}
                    </button>
                  </div>
                </header>

                {(chapter.audioUrl || chapterError) && (
                  <div className="px-5 sm:px-7 py-3.5 bg-obsidian/70 border-b border-border-subtle">
                    {chapterError ? (
                      <div className="flex items-start gap-2.5 text-xs text-crimson-soft">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{chapterError}</span>
                      </div>
                    ) : (
                      chapter.audioUrl && (
                        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                          <audio controls src={chapter.audioUrl} className="w-full h-9" />
                          <button
                            type="button"
                            onClick={() =>
                              downloadDataUrl(
                                `${slugifyFilename(project.title)}-partie-${chapter.index}.wav`,
                                chapter.audioUrl!
                              )
                            }
                            className="self-start sm:self-center shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border-strong hover:border-gold/50 text-xs text-ivory transition-colors cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5 text-gold" />
                            .wav
                          </button>
                        </div>
                      )
                    )}
                  </div>
                )}

                <div
                  dir={isRtl ? 'rtl' : 'ltr'}
                  className={`px-5 sm:px-7 py-6 space-y-4 max-w-[74ch] ${isRtl ? 'text-right ml-auto' : 'text-left'}`}
                >
                  {editingChapterIdx === chapter.index ? (
                    <div className="space-y-3">
                      <textarea
                        value={editingText}
                        onChange={(e) => setEditingText(e.target.value)}
                        rows={10}
                        aria-label={`Modifier le texte du chapitre ${chapter.index}`}
                        className="w-full rounded-xl bg-obsidian border border-gold/50 focus:border-gold px-4 py-3 text-[15px] text-ivory leading-[1.75] font-sans focus:outline-none"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-mono text-stone tabular-nums">
                          {countWords(editingText)} mots · ~{formatReadableDurationFromWords(countWords(editingText))}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={handleCancelEditChapter}
                            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-strong text-xs text-stone hover:text-ivory cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            Annuler
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveEditChapter(chapter.index)}
                            className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-crimson hover:bg-crimson-hover text-xs font-semibold text-ivory cursor-pointer"
                          >
                            <Save className="w-3.5 h-3.5" />
                            Enregistrer
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    paragraphs.map((para, i) => (
                      <p
                        key={i}
                        className="text-[15px] sm:text-base text-ivory/90 leading-[1.85] font-sans"
                      >
                        {para}
                      </p>
                    ))
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
        </div>
      </div>
    </div>
  );
};
