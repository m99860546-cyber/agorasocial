import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Film,
  ImagePlus,
  Loader2,
  Lock,
  Mic,
  MoveRight,
  Music,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Subtitles,
  Trash2,
  Upload,
  Volume2,
  Zap,
} from 'lucide-react';
import type {
  PublicationPack,
  StudioProject,
  SubtitleStyleId,
  ThumbnailConcept,
} from '../types/studio';
import {
  assembleFluidScript,
  buildAutoChaptersBlock,
  buildFullProjectTxt,
  copyTextToClipboard,
  downloadTextFile,
  slugifyFilename,
} from '../lib/studioExport';
import {
  buildAutoShortSubtitles,
  exportCuesToSrt,
  findActiveSubtitleCue,
  formatSecondsCompact,
  parseSrt,
  type SubtitleCue,
} from '../lib/subtitles';
import {
  CROSSFADE_DURATION_SEC,
  computeSceneTimeline,
  decodeAudioDuration,
  drawAnimatedSceneFrame,
  loadImageElement,
  loadVideoElement,
  pickSupportedVideoMimeType,
  type DrawableMedia,
} from '../lib/videoRenderer';
import { resolveLanguage } from '../lib/languages';
import { useI18n } from '../contexts/I18nContext';
import { canExportContinuous, type UserPlan } from '../lib/planService';
import { composeCleanDescription } from '../lib/publicationPackUtils';
import {
  generatePublicationPack,
  generateSceneImage,
  generateThumbnailConcepts,
} from '../lib/studioApi';
import type { OptionalApiKeys } from '../lib/apiKeysStorage';
import { computeRetentionReport } from '../lib/retentionScore';

interface MontageViewProps {
  project: StudioProject;
  apiKeys?: OptionalApiKeys;
  userPlan: UserPlan;
  onOpenUpgrade: (notice?: string) => void;
  onUpdateSubtitleStyle: (style: SubtitleStyleId) => void;
  onSaveSceneImage?: (sceneNumber: number, imageUrl: string) => void;
  onSavePublicationPack?: (pack: PublicationPack) => void;
  onSaveThumbnailConcepts?: (concepts: ThumbnailConcept[]) => void;
  onNotify: (message: string, tone?: 'ok' | 'err') => void;
}

interface SceneMediaItem {
  url: string;
  kind: 'image' | 'video';
  name?: string;
}

interface SceneAudioItem {
  name: string;
  url: string;
  durationSec: number;
}

interface ExportResult {
  url: string;
  extension: 'mp4' | 'webm';
  mimeType: string;
  sizeBytes: number;
  label?: string;
  filenameSuffix?: string;
}

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

export const MontageView: React.FC<MontageViewProps> = ({
  project,
  apiKeys,
  userPlan,
  onOpenUpgrade,
  onUpdateSubtitleStyle,
  onSaveSceneImage,
  onSavePublicationPack,
  onSaveThumbnailConcepts,
  onNotify,
}) => {
  const { t } = useI18n();
  const exportAllowed = canExportContinuous(userPlan);
  const subtitleStyle: SubtitleStyleId =
    project.subtitleStyle === 'dynamic' || project.subtitleStyle === 'bandeau'
      ? project.subtitleStyle
      : 'cinema';
  const safeScenes = useMemo(
    () => (Array.isArray(project.scenes) ? project.scenes : []),
    [project.scenes]
  );
  const isPortrait = project.aspectRatio === '9:16';
  const canvasWidth = isPortrait ? 1080 : 1920;
  const canvasHeight = isPortrait ? 1920 : 1080;

  // Map sceneNumber -> image or video media item
  const [sceneMediaMap, setSceneMediaMap] = useState<Record<number, SceneMediaItem>>(() => {
    const initial: Record<number, SceneMediaItem> = {};
    for (const s of safeScenes) {
      if (s?.generatedImageUrl) {
        initial[s.number] = { url: s.generatedImageUrl, kind: 'image' };
      }
    }
    return initial;
  });

  // Per-scene imported voice-over audio files
  const [sceneAudioMap, setSceneAudioMap] = useState<Record<number, SceneAudioItem>>({});
  const [generatingSceneNum, setGeneratingSceneNum] = useState<number | null>(null);
  const [useBrowserVoicePreview, setUseBrowserVoicePreview] = useState<boolean>(false);

  // Synchronize newly generated images from Scènes tab without overwriting user-imported media
  useEffect(() => {
    setSceneMediaMap((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const s of safeScenes) {
        if (s?.generatedImageUrl && !next[s.number]) {
          next[s.number] = { url: s.generatedImageUrl, kind: 'image' };
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [safeScenes]);

  const [voiceFile, setVoiceFile] = useState<{
    name: string;
    url: string;
    durationSec: number;
    isObjectUrl: boolean;
  } | null>(null);

  const [musicFile, setMusicFile] = useState<{
    name: string;
    url: string;
    durationSec: number;
  } | null>(null);
  const [musicVolumePct, setMusicVolumePct] = useState<number>(12);

  const [showSubtitles, setShowSubtitles] = useState<boolean>(true);
  const [customSrtCues, setCustomSrtCues] = useState<SubtitleCue[] | null>(null);
  const [customSrtName, setCustomSrtName] = useState<string | null>(null);

  const [isPreviewing, setIsPreviewing] = useState<boolean>(false);
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(0);

  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportProgressPct, setExportProgressPct] = useState<number>(0);
  const [exportElapsedSec, setExportElapsedSec] = useState<number>(0);
  const [exportDurationSec, setExportDurationSec] = useState<number>(0);
  const [exportSceneCurrent, setExportSceneCurrent] = useState<number>(0);
  const [exportSceneTotal, setExportSceneTotal] = useState<number>(0);
  const [exportLabel, setExportLabel] = useState<string>('');
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportResult, setExportResult] = useState<ExportResult | null>(null);
  const [segmentMinutes, setSegmentMinutes] = useState<number>(10);
  const [showRoadmap, setShowRoadmap] = useState<boolean>(true);
  const [copiedRoadmapKey, setCopiedRoadmapKey] = useState<string | null>(null);
  const [isGeneratingMontagePack, setIsGeneratingMontagePack] = useState<boolean>(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedMediaRef = useRef<Map<number, { url: string; media: DrawableMedia }>>(new Map());
  const objectUrlsToRevokeRef = useRef<Set<string>>(new Set());

  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const voiceSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const sceneAudioSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const musicSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const musicGainRef = useRef<GainNode | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const exportCancelledRef = useRef<boolean>(false);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);
  const previewStartWallRef = useRef<number>(0);
  const previewOffsetRef = useRef<number>(0);
  const lastSpokenSceneRef = useRef<number | null>(null);
  const lastActiveVideoNumRef = useRef<number | null>(null);

  const mimeInfo = useMemo(() => pickSupportedVideoMimeType(), []);
  const resolvedLang = useMemo(
    () => resolveLanguage(project.language, project.customLanguageName),
    [project.language, project.customLanguageName]
  );
  const isRtl = useMemo(
    () => Boolean(project.isRtl ?? resolvedLang.rtl),
    [project.isRtl, resolvedLang.rtl]
  );

  const sceneAudioDurations = useMemo(() => {
    const out: Record<number, number> = {};
    for (const [k, item] of Object.entries(sceneAudioMap)) {
      if (item?.durationSec > 0) out[Number(k)] = item.durationSec;
    }
    return out;
  }, [sceneAudioMap]);

  const { timeline, totalDurationSec } = useMemo(
    () => computeSceneTimeline(project.scenes, voiceFile?.durationSec || undefined, sceneAudioDurations),
    [project.scenes, voiceFile?.durationSec, sceneAudioDurations]
  );

  const perSceneAudioCount = useMemo(
    () => Object.keys(sceneAudioMap).length,
    [sceneAudioMap]
  );

  const isLongVideo = totalDurationSec > 15 * 60;
  const retentionReport = useMemo(() => computeRetentionReport(project), [project]);

  const exportSegments = useMemo(() => {
    const segLenSec = Math.max(60, segmentMinutes * 60);
    if (totalDurationSec <= segLenSec) return [];
    const list: Array<{ index: number; startSec: number; endSec: number; label: string }> = [];
    let cursor = 0;
    let idx = 1;
    while (cursor < totalDurationSec - 0.5) {
      const end = Math.min(totalDurationSec, cursor + segLenSec);
      list.push({
        index: idx,
        startSec: cursor,
        endSec: end,
        label: `Partie ${idx} (${formatSecondsCompact(cursor)} – ${formatSecondsCompact(end)})`,
      });
      cursor = end;
      idx++;
    }
    return list;
  }, [totalDurationSec, segmentMinutes]);

  const generatedAudioChapters = useMemo(
    () => project.chapters.filter((ch) => Boolean(ch.audioUrl)),
    [project.chapters]
  );

  const activeSubtitles = useMemo(() => {
    if (customSrtCues && customSrtCues.length > 0) return customSrtCues;
    return buildAutoShortSubtitles(project.scenes, totalDurationSec, 3, 6);
  }, [customSrtCues, project.scenes, totalDurationSec]);

  const illustratedCount = useMemo(
    () => project.scenes.filter((s) => Boolean(sceneMediaMap[s.number])).length,
    [project.scenes, sceneMediaMap]
  );

  const generatedCount = useMemo(
    () => project.scenes.filter((s) => Boolean(s.generatedImageUrl)).length,
    [project.scenes]
  );

  // Update live music volume during preview/export
  useEffect(() => {
    if (musicGainRef.current && audioCtxRef.current) {
      musicGainRef.current.gain.setTargetAtTime(
        Math.max(0, Math.min(0.3, musicVolumePct / 100)),
        audioCtxRef.current.currentTime,
        0.04
      );
    }
  }, [musicVolumePct]);

  // Preload HTMLImageElement / HTMLVideoElement whenever sceneMediaMap changes
  useEffect(() => {
    let cancelled = false;
    const map = loadedMediaRef.current;

    for (const key of Array.from(map.keys())) {
      if (!sceneMediaMap[key]) {
        const prevEntry = map.get(key);
        if (prevEntry && typeof HTMLVideoElement !== 'undefined' && prevEntry.media instanceof HTMLVideoElement) {
          prevEntry.media.pause();
        }
        map.delete(key);
      }
    }

    const loadAll = async () => {
      await Promise.all(
        Object.entries(sceneMediaMap).map(async ([numStr, item]) => {
          const sceneNum = Number(numStr);
          const existing = map.get(sceneNum);
          if (existing && existing.url === item.url) return;
          try {
            const media =
              item.kind === 'video'
                ? await loadVideoElement(item.url)
                : await loadImageElement(item.url);
            if (!cancelled) {
              map.set(sceneNum, { url: item.url, media });
            }
          } catch {
            // fallback stylized card will render cleanly
          }
        })
      );
      if (!cancelled) {
        drawFrameAtTime(currentTimeSec);
      }
    };

    void loadAll();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sceneMediaMap, canvasWidth, canvasHeight]);

  const drawFrameAtTime = useCallback(
    (timeSec: number, isPlaying = false) => {
      const canvas = canvasRef.current;
      if (!canvas || timeline.length === 0) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const clampedTime = Math.max(0, Math.min(totalDurationSec, timeSec));
      let activeIdx = timeline.length - 1;
      for (let i = 0; i < timeline.length; i++) {
        if (clampedTime >= timeline[i].startSec && clampedTime < timeline[i].endSec) {
          activeIdx = i;
          break;
        }
      }
      const activeItem = timeline[activeIdx];
      const prevItem = activeIdx > 0 ? timeline[activeIdx - 1] : null;

      const elapsedInScene = Math.max(0, clampedTime - activeItem.startSec);
      const progress = Math.max(0, Math.min(1, elapsedInScene / activeItem.durationSec));
      const activeMedia = loadedMediaRef.current.get(activeItem.scene.number)?.media ?? null;
      const prevMedia = prevItem
        ? (loadedMediaRef.current.get(prevItem.scene.number)?.media ?? null)
        : null;

      // Sync HTML5 video clip playback smoothly
      if (isPlaying) {
        if (activeMedia && typeof HTMLVideoElement !== 'undefined' && activeMedia instanceof HTMLVideoElement) {
          if (lastActiveVideoNumRef.current !== activeItem.scene.number) {
            lastActiveVideoNumRef.current = activeItem.scene.number;
            try {
              activeMedia.currentTime = 0;
            } catch {
              // ignore seek error before metadata
            }
          }
          if (activeMedia.paused) {
            void activeMedia.play().catch(() => undefined);
          }
        }
      }

      const activeCue = showSubtitles
        ? findActiveSubtitleCue(activeSubtitles, clampedTime)
        : null;
      const subtitleText = activeCue?.text ?? '';
      const cueProgress = activeCue
        ? Math.max(
            0,
            Math.min(
              1,
              (clampedTime - activeCue.startSec) /
                Math.max(0.05, activeCue.endSec - activeCue.startSec)
            )
          )
        : 0;

      drawAnimatedSceneFrame({
        ctx,
        width: canvasWidth,
        height: canvasHeight,
        image: activeMedia,
        scene: activeItem.scene,
        progress,
        elapsedInScene,
        subtitleText,
        showSubtitles,
        isRtl,
        subtitleStyle,
        cueProgress,
        prevImage: prevMedia,
        prevScene: prevItem?.scene ?? null,
        crossfadeSec: CROSSFADE_DURATION_SEC,
      });
    },
    [
      timeline,
      totalDurationSec,
      canvasWidth,
      canvasHeight,
      showSubtitles,
      activeSubtitles,
      isRtl,
      subtitleStyle,
    ]
  );

  // Redraw static frame when scrubbing, toggling subtitles, changing style or aspect ratio
  useEffect(() => {
    if (!isPreviewing && !isExporting) {
      drawFrameAtTime(currentTimeSec);
    }
  }, [
    currentTimeSec,
    showSubtitles,
    activeSubtitles,
    subtitleStyle,
    isPreviewing,
    isExporting,
    drawFrameAtTime,
  ]);

  const stopAudioAndRaf = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    try {
      voiceSourceRef.current?.stop();
    } catch {
      // already stopped
    }
    for (const src of sceneAudioSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // already stopped
      }
    }
    sceneAudioSourcesRef.current = [];
    try {
      musicSourceRef.current?.stop();
    } catch {
      // already stopped
    }
    voiceSourceRef.current = null;
    musicSourceRef.current = null;
    musicGainRef.current = null;
    lastActiveVideoNumRef.current = null;
    lastSpokenSceneRef.current = null;

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }

    for (const entry of loadedMediaRef.current.values()) {
      if (typeof HTMLVideoElement !== 'undefined' && entry.media instanceof HTMLVideoElement) {
        try {
          entry.media.pause();
        } catch {
          // ignore
        }
      }
    }

    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
  }, []);

  const releaseWakeLock = useCallback(() => {
    const lock = wakeLockRef.current;
    wakeLockRef.current = null;
    if (lock) {
      void lock.release().catch(() => undefined);
    }
  }, []);

  const requestWakeLock = useCallback(async () => {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
      };
      if (nav.wakeLock?.request) {
        wakeLockRef.current = await nav.wakeLock.request('screen');
      }
    } catch {
      // WakeLock non disponible ou refusé : on garde simplement l'avertissement visible
    }
  }, []);

  const stopPreview = useCallback(() => {
    stopAudioAndRaf();
    setIsPreviewing(false);
  }, [stopAudioAndRaf]);

  const cancelExport = useCallback(() => {
    exportCancelledRef.current = true;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    stopAudioAndRaf();
    releaseWakeLock();
    setIsExporting(false);
    setExportProgressPct(0);
    setExportElapsedSec(0);
    onNotify('Export vidéo annulé.');
  }, [stopAudioAndRaf, releaseWakeLock, onNotify]);

  // Cleanup on unmount
  useEffect(() => {
    const urls = objectUrlsToRevokeRef.current;
    return () => {
      exportCancelledRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopAudioAndRaf();
      releaseWakeLock();
      for (const u of urls) {
        URL.revokeObjectURL(u);
      }
      urls.clear();
    };
  }, [stopAudioAndRaf, releaseWakeLock]);

  const prepareAudioGraph = useCallback(
    async (
      offsetSec: number,
      connectToSpeakers: boolean,
      connectToDestination: boolean
    ): Promise<{ ctx: AudioContext; destination: MediaStreamAudioDestinationNode | null }> => {
      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioContextCtor();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      audioCtxRef.current = ctx;

      const destination = connectToDestination ? ctx.createMediaStreamDestination() : null;

      if (voiceFile?.url) {
        const resp = await fetch(voiceFile.url);
        const buf = await resp.arrayBuffer();
        const decoded = await ctx.decodeAudioData(buf);
        const src = ctx.createBufferSource();
        src.buffer = decoded;
        if (connectToSpeakers) src.connect(ctx.destination);
        if (destination) src.connect(destination);
        voiceSourceRef.current = src;
        if (offsetSec < decoded.duration) {
          src.start(0, Math.max(0, offsetSec));
        }
      } else if (Object.keys(sceneAudioMap).length > 0) {
        const created: AudioBufferSourceNode[] = [];
        for (const item of timeline) {
          const audioEntry = sceneAudioMap[item.scene.number];
          if (!audioEntry?.url) continue;
          if (item.endSec <= offsetSec) continue;
          try {
            const resp = await fetch(audioEntry.url);
            const buf = await resp.arrayBuffer();
            const decoded = await ctx.decodeAudioData(buf);
            const src = ctx.createBufferSource();
            src.buffer = decoded;
            if (connectToSpeakers) src.connect(ctx.destination);
            if (destination) src.connect(destination);
            if (item.startSec >= offsetSec) {
              const delay = Math.max(0, item.startSec - offsetSec);
              src.start(ctx.currentTime + delay, 0);
            } else {
              const inClipOffset = Math.min(decoded.duration - 0.05, Math.max(0, offsetSec - item.startSec));
              if (inClipOffset < decoded.duration) {
                src.start(ctx.currentTime, inClipOffset);
              }
            }
            created.push(src);
          } catch {
            // ignore corrupted single-scene audio file
          }
        }
        sceneAudioSourcesRef.current = created;
      }

      if (musicFile?.url) {
        const resp = await fetch(musicFile.url);
        const buf = await resp.arrayBuffer();
        const decoded = await ctx.decodeAudioData(buf);
        const src = ctx.createBufferSource();
        src.buffer = decoded;
        src.loop = true;

        const gain = ctx.createGain();
        gain.gain.value = Math.max(0, Math.min(0.3, musicVolumePct / 100));
        musicGainRef.current = gain;

        src.connect(gain);
        if (connectToSpeakers) gain.connect(ctx.destination);
        if (destination) gain.connect(destination);
        musicSourceRef.current = src;
        src.start(0, decoded.duration > 0 ? offsetSec % decoded.duration : 0);
      }

      return { ctx, destination };
    },
    [voiceFile, sceneAudioMap, timeline, musicFile, musicVolumePct]
  );

  const handleTogglePreview = async () => {
    if (isExporting) return;
    if (isPreviewing) {
      stopPreview();
      return;
    }

    if (timeline.length === 0) {
      onNotify('Aucune scène disponible pour la prévisualisation.', 'err');
      return;
    }

    const startOffset = currentTimeSec >= totalDurationSec - 0.5 ? 0 : currentTimeSec;
    setCurrentTimeSec(startOffset);
    setIsPreviewing(true);
    lastSpokenSceneRef.current = null;

    try {
      let audioCtx: AudioContext | null = null;
      if (voiceFile || perSceneAudioCount > 0 || musicFile) {
        const graph = await prepareAudioGraph(startOffset, true, false);
        audioCtx = graph.ctx;
      }

      previewStartWallRef.current = audioCtx ? audioCtx.currentTime : performance.now() / 1000;
      previewOffsetRef.current = startOffset;

      const tick = () => {
        const now = audioCtx ? audioCtx.currentTime : performance.now() / 1000;
        const elapsed = previewOffsetRef.current + (now - previewStartWallRef.current);

        if (elapsed >= totalDurationSec) {
          drawFrameAtTime(totalDurationSec, false);
          setCurrentTimeSec(0);
          stopAudioAndRaf();
          setIsPreviewing(false);
          return;
        }

        // Optional built-in browser speechSynthesis preview when no voice file is loaded
        if (
          useBrowserVoicePreview &&
          !voiceFile &&
          perSceneAudioCount === 0 &&
          typeof window !== 'undefined' &&
          'speechSynthesis' in window
        ) {
          const currentSceneItem = timeline.find(
            (it) => elapsed >= it.startSec && elapsed < it.endSec
          );
          if (currentSceneItem && lastSpokenSceneRef.current !== currentSceneItem.scene.number) {
            lastSpokenSceneRef.current = currentSceneItem.scene.number;
            try {
              window.speechSynthesis.cancel();
              const utt = new SpeechSynthesisUtterance(currentSceneItem.scene.scriptExcerpt);
              utt.lang = resolvedLang.bcp47;
              utt.rate = 0.98;
              window.speechSynthesis.speak(utt);
            } catch {
              // ignore speech synthesis errors
            }
          }
        }

        drawFrameAtTime(elapsed, true);
        setCurrentTimeSec(elapsed);
        rafRef.current = requestAnimationFrame(tick);
      };

      drawFrameAtTime(startOffset, true);
      rafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      stopAudioAndRaf();
      setIsPreviewing(false);
      onNotify(
        err instanceof Error
          ? err.message
          : 'Impossible de démarrer la prévisualisation audio.',
        'err'
      );
    }
  };

  const handleExportVideo = async (
    segmentStartSec = 0,
    segmentEndSec?: number,
    customLabel?: string,
    filenameSuffix = 'montage'
  ) => {
    if (isExporting || timeline.length === 0) return;

    if (!mimeInfo || typeof MediaRecorder === 'undefined') {
      setExportError(
        "L'export vidéo n'est pas supporté par ce navigateur. Essayez Chrome sur Android ou ordinateur."
      );
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas || typeof canvas.captureStream !== 'function') {
      setExportError(
        "La capture vidéo du canvas n'est pas disponible sur ce navigateur."
      );
      return;
    }

    const clampedStart = Math.max(0, Math.min(totalDurationSec, segmentStartSec));
    const clampedEnd = Math.max(
      clampedStart + 1,
      Math.min(totalDurationSec, segmentEndSec ?? totalDurationSec)
    );
    const clipDurationSec = clampedEnd - clampedStart;

    stopPreview();
    setExportError(null);
    setExportProgressPct(0);
    setExportElapsedSec(0);
    setExportDurationSec(clipDurationSec);
    setExportSceneCurrent(1);
    setExportSceneTotal(timeline.length);
    setExportLabel(customLabel || '');
    exportCancelledRef.current = false;
    setIsExporting(true);

    if (exportResult?.url) {
      URL.revokeObjectURL(exportResult.url);
      objectUrlsToRevokeRef.current.delete(exportResult.url);
      setExportResult(null);
    }

    await requestWakeLock();

    try {
      drawFrameAtTime(clampedStart, true);
      const canvasStream = canvas.captureStream(30);
      const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

      let audioCtx: AudioContext | null = null;
      if (voiceFile || perSceneAudioCount > 0 || musicFile) {
        const graph = await prepareAudioGraph(clampedStart, false, true);
        audioCtx = graph.ctx;
        if (graph.destination) {
          combinedTracks.push(...graph.destination.stream.getAudioTracks());
        }
      }

      const mixedStream = new MediaStream(combinedTracks);
      const options: MediaRecorderOptions = mimeInfo.mimeType
        ? { mimeType: mimeInfo.mimeType, videoBitsPerSecond: isPortrait ? 5_500_000 : 6_500_000 }
        : { videoBitsPerSecond: isPortrait ? 5_500_000 : 6_500_000 };

      const recorder = new MediaRecorder(mixedStream, options);
      mediaRecorderRef.current = recorder;

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const recordingDone = new Promise<Blob>((resolve, reject) => {
        recorder.onstop = () => {
          const finalMime = recorder.mimeType || mimeInfo.mimeType || 'video/webm';
          resolve(new Blob(chunks, { type: finalMime }));
        };
        recorder.onerror = () => {
          reject(new Error("Erreur d'encodage MediaRecorder pendant l'export."));
        };
      });

      recorder.start(500);
      const startTime = audioCtx ? audioCtx.currentTime : performance.now() / 1000;
      let lastUiUpdate = 0;

      const renderLoop = () => {
        if (exportCancelledRef.current) return;
        const now = audioCtx ? audioCtx.currentTime : performance.now() / 1000;
        const elapsed = Math.max(0, now - startTime);
        const absoluteTime = Math.min(clampedEnd, clampedStart + elapsed);

        drawFrameAtTime(absoluteTime, true);

        if (elapsed - lastUiUpdate >= 0.2 || elapsed >= clipDurationSec) {
          lastUiUpdate = elapsed;
          const pct = Math.min(100, Math.round((elapsed / clipDurationSec) * 100));
          const activeItem =
            timeline.find((it) => absoluteTime >= it.startSec && absoluteTime < it.endSec) ??
            timeline[timeline.length - 1];
          setExportSceneCurrent(activeItem?.scene.number ?? 1);
          setExportProgressPct(pct);
          setExportElapsedSec(Math.min(clipDurationSec, elapsed));
          setCurrentTimeSec(absoluteTime);
        }

        if (elapsed >= clipDurationSec) {
          if (recorder.state !== 'inactive') {
            recorder.stop();
          }
          return;
        }

        rafRef.current = requestAnimationFrame(renderLoop);
      };

      rafRef.current = requestAnimationFrame(renderLoop);

      const blob = await recordingDone;
      stopAudioAndRaf();
      releaseWakeLock();
      canvasStream.getTracks().forEach((t) => t.stop());

      if (exportCancelledRef.current) return;

      const actualExt: 'mp4' | 'webm' = blob.type.includes('mp4') ? 'mp4' : 'webm';
      const url = URL.createObjectURL(blob);
      objectUrlsToRevokeRef.current.add(url);

      setExportResult({
        url,
        extension: actualExt,
        mimeType: blob.type || mimeInfo.mimeType || 'video/webm',
        sizeBytes: blob.size,
        label: customLabel,
        filenameSuffix,
      });
      setExportProgressPct(100);
      setExportElapsedSec(clipDurationSec);
      setIsExporting(false);
      onNotify(
        `${customLabel ? `${customLabel} exportée` : 'Vidéo exportée'} (${actualExt.toUpperCase()} · ${formatBytes(blob.size)}).`
      );
    } catch (err) {
      stopAudioAndRaf();
      releaseWakeLock();
      setIsExporting(false);
      if (!exportCancelledRef.current) {
        const msg =
          err instanceof Error ? err.message : "Échec de l'export vidéo dans le navigateur.";
        setExportError(msg);
        onNotify(msg, 'err');
      }
    }
  };

  const handleDownloadCapCutPack = () => {
    if (!exportAllowed) {
      onOpenUpgrade(
        'Le téléchargement du pack CapCut (.srt + .txt) est réservé aux plans Pass 7 jours, Pro Mensuel, Pro Annuel et au mode BYOK.'
      );
      return;
    }
    const srtContent = exportCuesToSrt(activeSubtitles);
    downloadTextFile(`${slugifyFilename(project.title)}-sous-titres.srt`, srtContent);
    downloadTextFile(`${slugifyFilename(project.title)}-pack-complet.txt`, buildFullProjectTxt(project));
    onNotify('Pack CapCut téléchargé (.srt + .txt).');
  };

  const handleImportSingleMedia = (sceneNumber: number, file: File | null) => {
    if (!file) return;
    const isVideo = file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(file.name);
    const url = URL.createObjectURL(file);
    objectUrlsToRevokeRef.current.add(url);
    setSceneMediaMap((prev) => ({
      ...prev,
      [sceneNumber]: { url, kind: isVideo ? 'video' : 'image', name: file.name },
    }));
    onNotify(
      `${isVideo ? 'Vidéo' : 'Image'} importée pour la scène ${String(sceneNumber).padStart(2, '0')}.`
    );
  };

  const handleBulkImportImages = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const sorted = Array.from(files).sort((a, b) =>
      a.name.localeCompare(b.name, 'fr', { numeric: true })
    );
    const nextPatch: Record<number, SceneMediaItem> = {};
    let assigned = 0;
    for (let i = 0; i < sorted.length && i < project.scenes.length; i++) {
      const f = sorted[i];
      const isVideo = f.type.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(f.name);
      const url = URL.createObjectURL(f);
      objectUrlsToRevokeRef.current.add(url);
      nextPatch[project.scenes[i].number] = {
        url,
        kind: isVideo ? 'video' : 'image',
        name: f.name,
      };
      assigned++;
    }
    setSceneMediaMap((prev) => ({ ...prev, ...nextPatch }));
    onNotify(`${assigned} ${assigned > 1 ? 'médias associés' : 'média associé'} aux scènes 01 à ${String(assigned).padStart(2, '0')}.`);
  };

  const handleReuseGeneratedImages = () => {
    const patch: Record<number, SceneMediaItem> = {};
    let count = 0;
    for (const s of project.scenes) {
      if (s.generatedImageUrl) {
        patch[s.number] = { url: s.generatedImageUrl, kind: 'image' };
        count++;
      }
    }
    if (count === 0) {
      onNotify("Aucune image générée trouvée dans l'onglet Scènes.", 'err');
      return;
    }
    setSceneMediaMap((prev) => ({ ...prev, ...patch }));
    onNotify(`${count} ${count > 1 ? 'images générées réutilisées' : 'image générée réutilisée'}.`);
  };

  const handleRemoveSceneMedia = (sceneNumber: number) => {
    setSceneMediaMap((prev) => {
      const next = { ...prev };
      delete next[sceneNumber];
      return next;
    });
  };

  const handleImportSceneAudio = async (sceneNumber: number, file: File | null) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    objectUrlsToRevokeRef.current.add(url);
    const durationSec = await decodeAudioDuration(url);
    setSceneAudioMap((prev) => ({
      ...prev,
      [sceneNumber]: { name: file.name, url, durationSec },
    }));
    onNotify(
      `Voix off importée pour la scène ${String(sceneNumber).padStart(2, '0')}${durationSec > 0 ? ` (${formatSecondsCompact(durationSec)})` : ''}.`
    );
  };

  const handleRemoveSceneAudio = (sceneNumber: number) => {
    setSceneAudioMap((prev) => {
      const next = { ...prev };
      delete next[sceneNumber];
      return next;
    });
  };

  const handleGenerateSceneVisual = async (sceneNumber: number, promptEn: string) => {
    if (!apiKeys?.gemini?.trim()) {
      onNotify(
        'Aucune clé API Gemini renseignée dans « Clés » : la carte visuelle stylisée automatique est utilisée gratuitement.',
        'err'
      );
      return;
    }
    setGeneratingSceneNum(sceneNumber);
    try {
      const res = await generateSceneImage({
        prompt: promptEn,
        aspectRatio: project.aspectRatio,
      });
      if (res?.imageUrl) {
        onSaveSceneImage?.(sceneNumber, res.imageUrl);
        setSceneMediaMap((prev) => ({
          ...prev,
          [sceneNumber]: { url: res.imageUrl, kind: 'image' },
        }));
        onNotify(`Visuel généré pour la scène ${String(sceneNumber).padStart(2, '0')}.`);
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Impossible de générer le visuel — carte stylisée conservée.';
      onNotify(msg, 'err');
    } finally {
      setGeneratingSceneNum(null);
    }
  };

  const handleImportVoice = async (file: File | null) => {
    if (!file) return;
    if (voiceFile?.isObjectUrl) {
      URL.revokeObjectURL(voiceFile.url);
      objectUrlsToRevokeRef.current.delete(voiceFile.url);
    }
    const url = URL.createObjectURL(file);
    objectUrlsToRevokeRef.current.add(url);
    const durationSec = await decodeAudioDuration(url);
    setVoiceFile({ name: file.name, url, durationSec, isObjectUrl: true });
    onNotify(
      `Voix off chargée${durationSec > 0 ? ` (${formatSecondsCompact(durationSec)})` : ''}.`
    );
  };

  const handleUseChapterAudio = async (chapterIndex: number, audioUrl: string) => {
    const durationSec = await decodeAudioDuration(audioUrl);
    setVoiceFile({
      name: `Voix off générée — Chapitre ${chapterIndex}/${project.chapters.length} (.wav)`,
      url: audioUrl,
      durationSec,
      isObjectUrl: false,
    });
    onNotify(`Audio du chapitre ${chapterIndex}/${project.chapters.length} chargé.`);
  };

  const handleImportMusic = async (file: File | null) => {
    if (!file) return;
    if (musicFile?.url) {
      URL.revokeObjectURL(musicFile.url);
      objectUrlsToRevokeRef.current.delete(musicFile.url);
    }
    const url = URL.createObjectURL(file);
    objectUrlsToRevokeRef.current.add(url);
    const durationSec = await decodeAudioDuration(url);
    setMusicFile({ name: file.name, url, durationSec });
    onNotify('Musique de fond chargée.');
  };

  const handleImportSrt = async (file: File | null) => {
    if (!file) return;
    const text = await file.text();
    const parsed = parseSrt(text);
    if (parsed.length === 0) {
      onNotify('Fichier .srt invalide ou vide.', 'err');
      return;
    }
    setCustomSrtCues(parsed);
    setCustomSrtName(file.name);
    setShowSubtitles(true);
    onNotify(`${parsed.length} sous-titres importés.`);
  };

  const handleScrub = (val: number) => {
    if (isExporting) return;
    if (isPreviewing) {
      stopPreview();
    }
    setCurrentTimeSec(val);
  };

  const activeExportTotal = exportDurationSec > 0 ? exportDurationSec : totalDurationSec;
  const remainingSec = Math.max(0, activeExportTotal - exportElapsedSec);

  const handleCopyRoadmapText = async (key: string, text: string, label: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedRoadmapKey(key);
      onNotify(`${label} copié.`);
      window.setTimeout(() => setCopiedRoadmapKey((k) => (k === key ? null : k)), 1800);
    } else {
      onNotify('Impossible de copier automatiquement.', 'err');
    }
  };

  const handleGeneratePackAndThumbnail = async () => {
    setIsGeneratingMontagePack(true);
    try {
      const assembled =
        project.assembledScript && project.assembledScript.trim().length > 0
          ? project.assembledScript.trim()
          : assembleFluidScript(project.chapters);
      if (onSavePublicationPack) {
        const chaptersBlock = buildAutoChaptersBlock(project);
        const pack = await generatePublicationPack({
          title: project.title,
          logline: project.logline || project.topic,
          hook: project.hook || '',
          chaptersBlock,
          scriptDigest: assembled.slice(0, 2600),
          languageName: resolvedLang.geminiName,
          durationMinutes: project.duration,
        });
        onSavePublicationPack(pack);
      }
      if (onSaveThumbnailConcepts && (!project.thumbnailConcepts || project.thumbnailConcepts.length === 0)) {
        const res = await generateThumbnailConcepts({
          title: project.title,
          logline: project.logline || project.topic,
          hook: project.hook || '',
          format: project.aspectRatio,
          visualStyle: project.visualStyle,
          languageName: resolvedLang.geminiName,
          characters: project.characters,
          locations: project.locations,
        });
        onSaveThumbnailConcepts(res.concepts);
      }
      onNotify('Pack Publication & concept de miniature mis à jour.');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Impossible de générer le pack publication.';
      onNotify(msg, 'err');
    } finally {
      setIsGeneratingMontagePack(false);
    }
  };

  const montagePack = project.publicationPack;
  const montageDescription = montagePack
    ? composeCleanDescription(
        montagePack.description,
        montagePack.chaptersBlock || buildAutoChaptersBlock(project)
      )
    : '';
  const montageThumb = project.thumbnailConcepts?.[0] ?? null;

  return (
    <div className="space-y-7">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-border-subtle pb-5">
        <div className="space-y-1.5">
          <p className="text-xs font-mono uppercase tracking-[0.2em] text-gold tabular-nums">
            Assemblage 100 % navigateur · {canvasWidth}×{canvasHeight} · 30 ips ({project.aspectRatio}) ·{' '}
            {illustratedCount}/{project.scenes.length} médias ({project.scenes.length - illustratedCount} cartes auto)
          </p>
          <h2 className="text-2xl sm:text-3xl font-display font-semibold text-ivory">
            Montage vidéo
          </h2>
          <p className="text-sm text-stone max-w-2xl leading-relaxed">
            Mouvement fluide Ken Burns + fondu enchaîné 0,4 s entre scènes, cartes stylisées
            automatiques si aucun média n&apos;est importé, voix off globale ou par scène, et
            export direct Full HD (.webm / .mp4).
          </p>
        </div>

        <p className="text-xs font-mono text-stone-dim tabular-nums">
          Durée totale : {formatSecondsCompact(totalDurationSec)}
          {mimeInfo ? ` · Format d'export : ${mimeInfo.label}` : ''}
        </p>
      </div>

      {/* Avertissement mémoire navigateur mobile si durée > 15 min + export par segments & pack CapCut */}
      {isLongVideo && (
        <section
          aria-live="polite"
          className="rounded-2xl border border-crimson/55 bg-crimson/10 p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs sm:text-sm text-ivory">
              <AlertTriangle className="w-5 h-5 text-crimson-soft shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-ivory">
                  Vidéo longue détectée ({formatSecondsCompact(totalDurationSec)} — plus de 15 min)
                </p>
                <p className="text-ivory/85 leading-relaxed">
                  Sur navigateur mobile, l&apos;export direct complet avec MediaRecorder peut saturer
                  la mémoire. Privilégiez l&apos;<strong>export par segments</strong> ci-dessous
                  (parties de 10 min) ou importez votre pack <strong>.srt + images + audio</strong>{' '}
                  directement dans <strong>CapCut</strong>.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleDownloadCapCutPack}
              className={`min-h-[44px] w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border text-xs sm:text-sm font-medium cursor-pointer ${
                exportAllowed
                  ? 'border-gold/50 bg-gold/10 hover:bg-gold/20 text-ivory'
                  : 'border-border-strong bg-obsidian/70 hover:border-gold/45 text-stone hover:text-ivory'
              }`}
            >
              {exportAllowed ? (
                <Download className="w-4 h-4 text-gold" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-gold" />
              )}
              <span>Pack CapCut (.srt + .txt)</span>
              {!exportAllowed && (
                <span className="px-1.5 py-0.5 rounded border border-gold/50 bg-gold/10 text-[10px] font-mono uppercase text-gold">
                  Pro
                </span>
              )}
            </button>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-crimson/30">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-ivory">Export sécurisé par segments :</span>
              <div className="flex items-center gap-1.5">
                {[5, 10, 15].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    disabled={isExporting}
                    onClick={() => setSegmentMinutes(mins)}
                    className={`min-h-[34px] px-2.5 py-1 rounded-lg border font-mono text-[11px] cursor-pointer ${
                      segmentMinutes === mins
                        ? 'border-gold bg-gold/15 text-gold'
                        : 'border-border-subtle bg-obsidian/70 text-stone hover:text-ivory'
                    }`}
                  >
                    {mins} min
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {exportSegments.map((seg) => (
                <button
                  key={seg.index}
                  type="button"
                  disabled={isExporting}
                  onClick={() =>
                    void handleExportVideo(
                      seg.startSec,
                      seg.endSec,
                      seg.label,
                      `segment-${seg.index}`
                    )
                  }
                  className="min-h-[42px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-border-strong bg-obsidian/80 hover:border-gold/50 disabled:opacity-50 text-xs font-mono text-ivory tabular-nums cursor-pointer"
                >
                  <Film className="w-3.5 h-3.5 text-gold shrink-0" />
                  <span className="truncate">{seg.label}</span>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Studio Montage 2 colonnes sur ordinateur : aperçu canvas à gauche, réglages audio/sous-titres à droite */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Lecteur / Canvas HTML5 + contrôles principaux */}
      <section className="lg:col-span-7 lg:sticky lg:top-6 rounded-2xl border border-border-subtle bg-surface p-4 sm:p-6 space-y-5">
        <div
          className={`relative mx-auto overflow-hidden rounded-xl border border-border-strong bg-obsidian ${
            isPortrait ? 'max-w-[340px] w-full aspect-[9/16]' : 'w-full aspect-[16/9]'
          }`}
        >
          <canvas
            ref={canvasRef}
            width={canvasWidth}
            height={canvasHeight}
            className="w-full h-full block"
          />
        </div>

        {/* Barre de lecture / scrubbing */}
        <div className="space-y-2">
          <input
            type="range"
            min={0}
            max={Math.max(1, totalDurationSec)}
            step={0.1}
            value={Math.min(currentTimeSec, Math.max(1, totalDurationSec))}
            disabled={isExporting}
            onChange={(e) => handleScrub(Number(e.target.value))}
            aria-label="Position dans le montage"
            className="w-full accent-[#C9A24B] h-2 cursor-pointer"
          />
          <div className="flex items-center justify-between text-xs font-mono text-stone tabular-nums">
            <span>{formatSecondsCompact(currentTimeSec)}</span>
            <span>{formatSecondsCompact(totalDurationSec)}</span>
          </div>
        </div>

        {/* Contrôle qualité & Score de rétention avant export */}
        <div className="rounded-xl border border-border-strong bg-obsidian/70 px-4 py-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-ivory">
              <Zap className="w-3.5 h-3.5 text-gold shrink-0" />
              Score de rétention avant export :{' '}
              <span className="font-mono text-gold tabular-nums">
                {retentionReport.score}/100
              </span>
            </span>
            <span className="font-mono text-[11px] text-stone">{retentionReport.gradeLabel}</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-surface-elevated overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-crimson via-crimson-soft to-gold transition-all duration-300"
              style={{ width: `${Math.max(4, Math.min(100, retentionReport.score))}%` }}
            />
          </div>
          {retentionReport.suggestions[0] && (
            <p className="text-[11px] text-stone leading-snug">
              Conseil : {retentionReport.suggestions[0]}
            </p>
          )}
        </div>

        {/* Avertissement écran allumé + boutons Prévisualiser / Exporter */}
        <div className="rounded-xl border border-gold/35 bg-gold/5 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-ivory/90">
          <AlertTriangle className="w-4 h-4 text-gold shrink-0 mt-0.5" />
          <span>
            <strong>Important :</strong> gardez l&apos;écran allumé et cet onglet ouvert pendant
            toute la durée de l&apos;export vidéo (en particulier sur téléphone Android).
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            disabled={isExporting}
            onClick={handleTogglePreview}
            className="min-h-[50px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-border-strong bg-surface-elevated hover:border-gold/50 disabled:opacity-50 text-ivory text-sm sm:text-base font-semibold transition-colors cursor-pointer"
          >
            {isPreviewing ? (
              <>
                <Square className="w-4 h-4 text-gold fill-gold" />
                Arrêter la prévisualisation
              </>
            ) : (
              <>
                <Play className="w-4 h-4 text-gold fill-gold" />
                Prévisualiser
              </>
            )}
          </button>

          {isExporting ? (
            <button
              type="button"
              onClick={cancelExport}
              className="min-h-[50px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-crimson/60 bg-crimson/15 hover:bg-crimson/25 text-ivory text-sm sm:text-base font-semibold transition-colors cursor-pointer"
            >
              <Square className="w-4 h-4 text-crimson-soft" />
              Annuler l&apos;export
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleExportVideo(0, totalDurationSec, undefined, 'montage')}
              className="min-h-[50px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-crimson hover:bg-crimson-hover text-ivory text-sm sm:text-base font-semibold transition-colors shadow-lg shadow-crimson/20 cursor-pointer"
            >
              <Film className="w-4 h-4" />
              {isLongVideo
                ? `Exporter tout (${formatSecondsCompact(totalDurationSec)})`
                : `Exporter la vidéo${mimeInfo ? ` (.${mimeInfo.extension})` : ''}`}
            </button>
          )}
        </div>

        {/* Barre de progression scène par scène */}
        {isExporting && (
          <div
            aria-live="polite"
            className="rounded-xl border border-gold/40 bg-obsidian/80 p-4 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
              <span className="inline-flex items-center gap-2 font-medium text-ivory">
                <Loader2 className="w-4 h-4 text-gold animate-spin" />
                {exportLabel
                  ? `Encodage ${exportLabel} — Scène ${String(exportSceneCurrent).padStart(2, '0')}/${String(exportSceneTotal || timeline.length).padStart(2, '0')}`
                  : `Encodage scène ${String(exportSceneCurrent).padStart(2, '0')} / ${String(exportSceneTotal || timeline.length).padStart(2, '0')}…`}
              </span>
              <span className="font-mono text-gold tabular-nums">
                {exportProgressPct}% · Temps restant : {formatSecondsCompact(remainingSec)}
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-surface-elevated overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-crimson via-crimson-soft to-gold transition-all duration-300"
                style={{ width: `${Math.max(2, Math.min(100, exportProgressPct))}%` }}
              />
            </div>
            <p className="text-[11px] font-mono text-stone tabular-nums">
              {formatSecondsCompact(exportElapsedSec)} / {formatSecondsCompact(activeExportTotal)} · {canvasWidth}×{canvasHeight} · 30 ips
            </p>
          </div>
        )}

        {exportError && (
          <div className="rounded-xl border border-crimson/50 bg-crimson/10 p-4 flex items-start gap-2.5 text-xs sm:text-sm text-crimson-soft">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{exportError}</span>
          </div>
        )}

        {exportResult && (
          <div className="rounded-xl border border-gold/45 bg-gold/5 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="inline-flex items-center gap-2 text-sm font-semibold text-ivory">
                <Check className="w-4 h-4 text-gold" />
                {exportResult.label ? `${exportResult.label} prête` : 'Vidéo prête'} (
                {exportResult.extension.toUpperCase()} · {formatBytes(exportResult.sizeBytes)})
              </p>
              <a
                href={exportResult.url}
                download={`${slugifyFilename(project.title)}-${exportResult.filenameSuffix || 'montage'}.${exportResult.extension}`}
                className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-crimson hover:bg-crimson-hover text-ivory text-sm font-semibold transition-colors"
              >
                <Download className="w-4 h-4" />
                Télécharger la vidéo (.{exportResult.extension})
              </a>
            </div>
            <video
              controls
              src={exportResult.url}
              className={`rounded-xl border border-border-strong bg-obsidian mx-auto ${
                isPortrait ? 'max-h-[420px]' : 'w-full'
              }`}
            />
          </div>
        )}
      </section>

      {/* Audio (Voix off + Musique de fond) & Sous-titres */}
      <section className="lg:col-span-5 space-y-4">
        {/* Voix off */}
        <div className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-ivory">
            <Volume2 className="w-4 h-4 text-gold" />
            <h3>Audio voix off (.mp3 / .wav)</h3>
          </div>

          {voiceFile ? (
            <div className="rounded-xl bg-obsidian border border-border-subtle p-3.5 space-y-2">
              <p className="text-xs sm:text-sm text-ivory font-medium truncate">
                {voiceFile.name}
              </p>
              <p className="text-[11px] font-mono text-gold tabular-nums">
                Durée détectée :{' '}
                {voiceFile.durationSec > 0 ? formatSecondsCompact(voiceFile.durationSec) : 'inconnue'}
              </p>
              <button
                type="button"
                onClick={() => {
                  if (voiceFile.isObjectUrl) {
                    URL.revokeObjectURL(voiceFile.url);
                    objectUrlsToRevokeRef.current.delete(voiceFile.url);
                  }
                  setVoiceFile(null);
                }}
                className="min-h-[38px] inline-flex items-center gap-1.5 text-xs text-stone hover:text-crimson-soft cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Retirer la voix off
              </button>
            </div>
          ) : (
            <p className="text-xs text-stone leading-relaxed">
              Importez votre piste narration complète. Les scènes et les sous-titres s&apos;ajusteront
              automatiquement à sa durée exacte.
            </p>
          )}

          <label className="min-h-[46px] w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-border-strong bg-surface-elevated hover:border-gold/50 text-xs sm:text-sm font-medium text-ivory transition-colors cursor-pointer">
            <Upload className="w-4 h-4 text-gold" />
            <span>{voiceFile ? 'Remplacer le fichier audio' : 'Importer voix off'}</span>
            <input
              type="file"
              accept=".mp3,.wav,audio/mpeg,audio/wav,audio/x-wav,audio/*"
              className="sr-only"
              onChange={(e) => {
                void handleImportVoice(e.target.files?.[0] ?? null);
                e.currentTarget.value = '';
              }}
            />
          </label>

          <button
            type="button"
            role="switch"
            aria-checked={useBrowserVoicePreview}
            onClick={() => setUseBrowserVoicePreview((v) => !v)}
            className={`min-h-[42px] w-full flex items-center justify-between px-3.5 py-2 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
              useBrowserVoicePreview
                ? 'border-gold bg-gold/10 text-ivory'
                : 'border-border-subtle bg-obsidian text-stone hover:text-ivory'
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              <Mic className="w-3.5 h-3.5 text-gold shrink-0" />
              Voix navigateur auto ({resolvedLang.label})
            </span>
            <span className={`font-mono text-[11px] ${useBrowserVoicePreview ? 'text-gold' : 'text-stone-dim'}`}>
              {useBrowserVoicePreview ? 'ON' : 'OFF'}
            </span>
          </button>

          {perSceneAudioCount > 0 && !voiceFile && (
            <p className="text-[11px] font-mono text-gold tabular-nums">
              {perSceneAudioCount} audio(s) par scène actif(s) — durées calées automatiquement.
            </p>
          )}

          {generatedAudioChapters.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-border-subtle">
              <p className="text-[11px] font-mono text-stone-dim">
                Ou utiliser un audio généré :
              </p>
              <div className="flex flex-wrap gap-1.5">
                {generatedAudioChapters.map((ch) => (
                  <button
                    key={ch.index}
                    type="button"
                    onClick={() => void handleUseChapterAudio(ch.index, ch.audioUrl!)}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-border-subtle hover:border-gold/50 text-xs text-ivory bg-obsidian cursor-pointer"
                  >
                    Chap. {ch.index}/{project.chapters.length}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Musique de fond */}
        <div className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-ivory">
            <Music className="w-4 h-4 text-gold" />
            <h3>Musique de fond (optionnelle)</h3>
          </div>

          {musicFile ? (
            <div className="rounded-xl bg-obsidian border border-border-subtle p-3.5 space-y-2">
              <p className="text-xs sm:text-sm text-ivory font-medium truncate">
                {musicFile.name}
              </p>
              <p className="text-[11px] font-mono text-stone tabular-nums">
                Lecture en boucle automatique
              </p>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(musicFile.url);
                  objectUrlsToRevokeRef.current.delete(musicFile.url);
                  setMusicFile(null);
                }}
                className="min-h-[38px] inline-flex items-center gap-1.5 text-xs text-stone hover:text-crimson-soft cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Retirer la musique
              </button>
            </div>
          ) : (
            <p className="text-xs text-stone leading-relaxed">
              Ajoutez une nappe sonore discrète (.mp3 / .wav). Elle tournera en boucle derrière la
              voix off.
            </p>
          )}

          <label className="min-h-[46px] w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-border-strong bg-surface-elevated hover:border-gold/50 text-xs sm:text-sm font-medium text-ivory transition-colors cursor-pointer">
            <Upload className="w-4 h-4 text-gold" />
            <span>{musicFile ? 'Remplacer la musique' : 'Importer une musique'}</span>
            <input
              type="file"
              accept=".mp3,.wav,audio/mpeg,audio/wav,audio/x-wav,audio/*"
              className="sr-only"
              onChange={(e) => {
                void handleImportMusic(e.target.files?.[0] ?? null);
                e.currentTarget.value = '';
              }}
            />
          </label>

          <div className="space-y-2 pt-2 border-t border-border-subtle">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="music-vol" className="text-stone">
                Volume musique (0 % à 30 %)
              </label>
              <span className="font-mono text-gold tabular-nums">{musicVolumePct} %</span>
            </div>
            <input
              id="music-vol"
              type="range"
              min={0}
              max={30}
              step={1}
              value={musicVolumePct}
              onChange={(e) => setMusicVolumePct(Number(e.target.value))}
              className="w-full accent-[#C9A24B] h-2 cursor-pointer"
            />
          </div>
        </div>

        {/* Sous-titres */}
        <div className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-ivory">
            <Subtitles className="w-4 h-4 text-gold" />
            <h3>Sous-titres (bas d&apos;écran)</h3>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={showSubtitles}
            onClick={() => setShowSubtitles((v) => !v)}
            className={`min-h-[46px] w-full flex items-center justify-between px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
              showSubtitles
                ? 'border-gold bg-gold/10 text-ivory'
                : 'border-border-subtle bg-obsidian text-stone'
            }`}
          >
            <span>Afficher les sous-titres</span>
            <span className={`font-mono text-xs ${showSubtitles ? 'text-gold' : 'text-stone-dim'}`}>
              {showSubtitles ? 'ACTIF' : 'MASQUÉ'}
            </span>
          </button>

          <div className="space-y-2">
            <span className="block text-[11px] font-mono uppercase tracking-wider text-stone-dim">
              Style d&apos;incrustation
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'cinema' as const, label: 'Cinéma', hint: 'Blanc + contour' },
                  { id: 'dynamic' as const, label: 'Dynamique', hint: 'Mot actif or' },
                  { id: 'bandeau' as const, label: 'Bandeau', hint: 'Fond sombre' },
                ] as const
              ).map((opt) => {
                const active = subtitleStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onUpdateSubtitleStyle(opt.id);
                      onNotify(`Style de sous-titres : ${opt.label}.`);
                    }}
                    className={`min-h-[48px] rounded-xl border px-2 py-1.5 text-center transition-colors cursor-pointer ${
                      active
                        ? 'border-gold bg-gold/12 text-ivory'
                        : 'border-border-subtle bg-obsidian text-stone hover:text-ivory hover:border-border-strong'
                    }`}
                  >
                    <div className={`text-xs font-semibold ${active ? 'text-gold' : 'text-ivory'}`}>
                      {opt.label}
                    </div>
                    <div className="text-[10px] text-stone-dim leading-tight mt-0.5">
                      {opt.hint}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <p className="text-xs text-stone leading-relaxed">
            {customSrtName
              ? `Source personnalisée : ${customSrtName} (${activeSubtitles.length} blocs).`
              : `Blocs courts auto de 3 à 6 mots, calibrés sur ${voiceFile?.durationSec ? 'votre audio importé' : 'la durée cible'} (${activeSubtitles.length} blocs${isRtl ? ' · RTL' : ''}).`}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
            <label className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-border-strong bg-surface-elevated hover:border-gold/50 text-xs font-medium text-ivory transition-colors cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-gold" />
              <span>Importer un .srt</span>
              <input
                type="file"
                accept=".srt,text/plain"
                className="sr-only"
                onChange={(e) => {
                  void handleImportSrt(e.target.files?.[0] ?? null);
                  e.currentTarget.value = '';
                }}
              />
            </label>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  if (!exportAllowed) {
                    onOpenUpgrade(
                      'Le téléchargement des sous-titres (.srt) est réservé aux plans Pass 7 jours, Pro Mensuel, Pro Annuel et au mode BYOK.'
                    );
                    return;
                  }
                  const blob = new Blob([exportCuesToSrt(activeSubtitles)], {
                    type: 'text/plain;charset=utf-8',
                  });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `${slugifyFilename(project.title)}-sous-titres.srt`;
                  document.body.appendChild(a);
                  a.click();
                  document.body.removeChild(a);
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                  onNotify('Sous-titres .srt téléchargés.');
                }}
                className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-border-subtle hover:border-gold/40 text-xs text-stone hover:text-ivory cursor-pointer"
              >
                {exportAllowed ? (
                  <Download className="w-3.5 h-3.5 text-gold" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-gold" />
                )}
                <span>{t.btn.exportSrt}</span>
                {!exportAllowed && (
                  <span className="px-1 py-0.5 rounded border border-gold/50 bg-gold/10 text-[9px] font-mono uppercase text-gold">
                    Pro
                  </span>
                )}
              </button>

              {customSrtCues && (
                <button
                  type="button"
                  onClick={() => {
                    setCustomSrtCues(null);
                    setCustomSrtName(null);
                    onNotify('Sous-titres réinitialisés depuis le script.');
                  }}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-xl border border-border-subtle text-xs text-stone hover:text-ivory cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Auto
                </button>
              )}
            </div>
          </div>
        </div>
      </section>
      </div>

      {/* Médias & audio par scène (images, vidéos ou cartes stylisées automatiques) */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h3 className="text-xl font-display font-semibold text-ivory">
              Médias &amp; voix par scène ({illustratedCount}/{project.scenes.length})
            </h3>
            <p className="text-xs sm:text-sm text-stone mt-0.5">
              Générez via API, importez image ou vidéo depuis le téléphone, ou laissez la carte visuelle stylisée automatique.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            {generatedCount > 0 && (
              <button
                type="button"
                onClick={handleReuseGeneratedImages}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-border-strong bg-surface-elevated hover:border-gold/50 text-xs sm:text-sm font-medium text-ivory cursor-pointer"
              >
                <RotateCcw className="w-4 h-4 text-gold" />
                Réutiliser les images générées ({generatedCount})
              </button>
            )}

            <label className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-crimson hover:bg-crimson-hover text-xs sm:text-sm font-semibold text-ivory cursor-pointer">
              <ImagePlus className="w-4 h-4" />
              <span>Importer images / vidéos</span>
              <input
                type="file"
                multiple
                accept="image/*,video/*"
                className="sr-only"
                onChange={(e) => {
                  handleBulkImportImages(e.target.files);
                  e.currentTarget.value = '';
                }}
              />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {timeline.map((item) => {
            const numLabel = String(item.scene.number).padStart(2, '0');
            const media = sceneMediaMap[item.scene.number];
            const sceneAudio = sceneAudioMap[item.scene.number];
            const isGen = generatingSceneNum === item.scene.number;

            return (
              <article
                key={item.scene.number}
                className="rounded-xl border border-border-subtle bg-surface overflow-hidden flex flex-col"
              >
                <div
                  className={`relative bg-obsidian border-b border-border-subtle ${
                    isPortrait ? 'aspect-[9/10]' : 'aspect-[16/9]'
                  }`}
                >
                  {media ? (
                    media.kind === 'video' ? (
                      <video
                        src={media.url}
                        muted
                        playsInline
                        loop
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <img
                        src={media.url}
                        alt={`Scène ${numLabel}`}
                        className="w-full h-full object-cover"
                      />
                    )
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#2E0E14] via-[#140B0E] to-[#0A0A0C] text-ivory/90 gap-1.5 p-4 text-center">
                      <span className="text-[10px] font-mono uppercase tracking-wider text-gold">
                        Carte auto stylisée
                      </span>
                      <span className="text-xs font-display font-semibold line-clamp-2">
                        {item.scene.action || item.scene.locationName || item.scene.emotion}
                      </span>
                    </div>
                  )}
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-obsidian/85 text-[11px] font-mono text-gold tabular-nums">
                    {numLabel} · {formatSecondsCompact(item.startSec)}–{formatSecondsCompact(item.endSec)}
                  </span>
                  {media?.kind === 'video' && (
                    <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-crimson/90 text-[10px] font-mono uppercase text-ivory">
                      Clip
                    </span>
                  )}
                </div>

                <div className="p-3.5 space-y-2.5 flex-1 flex flex-col justify-between">
                  <div className="space-y-1">
                    <p className="inline-flex items-center gap-1 text-[11px] font-mono text-stone">
                      <MoveRight className="w-3 h-3 text-gold shrink-0" />
                      <span className="truncate">{item.scene.cameraMotion}</span>
                    </p>
                    <p
                      dir={isRtl ? 'rtl' : 'ltr'}
                      className={`text-xs text-ivory/80 line-clamp-2 leading-relaxed ${
                        isRtl ? 'text-right' : 'text-left'
                      }`}
                    >
                      {item.scene.scriptExcerpt}
                    </p>
                    {sceneAudio && (
                      <p className="text-[11px] font-mono text-gold truncate tabular-nums">
                        Audio : {sceneAudio.name} ({formatSecondsCompact(sceneAudio.durationSec)})
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center gap-1.5">
                      <label className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border-strong bg-surface-elevated hover:border-gold/50 text-xs font-medium text-ivory cursor-pointer">
                        <Upload className="w-3.5 h-3.5 text-gold shrink-0" />
                        <span className="truncate">{media ? 'Remplacer' : 'Image/Vidéo'}</span>
                        <input
                          type="file"
                          accept="image/*,video/*"
                          className="sr-only"
                          onChange={(e) => {
                            handleImportSingleMedia(item.scene.number, e.target.files?.[0] ?? null);
                            e.currentTarget.value = '';
                          }}
                        />
                      </label>

                      <button
                        type="button"
                        disabled={isGen}
                        onClick={() =>
                          void handleGenerateSceneVisual(item.scene.number, item.scene.imagePromptEn)
                        }
                        title="Générer le visuel via l'API configurée"
                        className="min-h-[38px] inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-gold/45 bg-gold/10 hover:bg-gold/20 disabled:opacity-55 text-xs font-medium text-gold cursor-pointer"
                      >
                        {isGen ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        <span className="hidden sm:inline">Générer</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleScrub(item.startSec)}
                        title="Aller à cette scène"
                        className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-border-subtle hover:border-gold/40 text-xs text-stone hover:text-ivory cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 text-gold" />
                      </button>

                      {media && (
                        <button
                          type="button"
                          onClick={() => handleRemoveSceneMedia(item.scene.number)}
                          aria-label={`Retirer le média de la scène ${numLabel}`}
                          className="min-h-[38px] px-2 py-1.5 rounded-lg border border-border-subtle hover:border-crimson/40 text-stone hover:text-crimson-soft cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <label className="flex-1 min-h-[34px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-lg border border-border-subtle bg-obsidian hover:border-gold/40 text-[11px] text-stone hover:text-ivory cursor-pointer">
                        <Volume2 className="w-3 h-3 text-gold shrink-0" />
                        <span className="truncate">
                          {sceneAudio ? 'Remplacer audio scène' : 'Audio voix off scène (.mp3/.wav)'}
                        </span>
                        <input
                          type="file"
                          accept=".mp3,.wav,audio/mpeg,audio/wav,audio/x-wav,audio/*"
                          className="sr-only"
                          onChange={(e) => {
                            void handleImportSceneAudio(item.scene.number, e.target.files?.[0] ?? null);
                            e.currentTarget.value = '';
                          }}
                        />
                      </label>
                      {sceneAudio && (
                        <button
                          type="button"
                          onClick={() => handleRemoveSceneAudio(item.scene.number)}
                          aria-label={`Retirer l'audio de la scène ${numLabel}`}
                          className="min-h-[34px] px-2 py-1 rounded-lg border border-border-subtle hover:border-crimson/40 text-stone hover:text-crimson-soft cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Feuille de route chronologique */}
      <section className="rounded-2xl border border-border-subtle bg-surface overflow-hidden">
        <button
          type="button"
          onClick={() => setShowRoadmap((v) => !v)}
          className="w-full px-5 py-4 flex items-center justify-between gap-3 bg-surface-elevated/60 hover:bg-surface-elevated transition-colors cursor-pointer text-start"
        >
          <div className="space-y-0.5">
            <p className="text-xs font-mono uppercase tracking-[0.18em] text-gold tabular-nums">
              Feuille de route chronologique · {timeline.length} scènes
            </p>
            <p className="text-xs text-stone">
              Correspondance minuteur, voix off, prompt visuel, ambiance musicale et bruitages conseillés.
            </p>
          </div>
          {showRoadmap ? (
            <ChevronUp className="w-4 h-4 text-gold shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-gold shrink-0" />
          )}
        </button>

        {showRoadmap && (
          <div className="divide-y divide-border-subtle">
            {timeline.map((item) => {
              const numLabel = String(item.scene.number).padStart(2, '0');
              const promptKey = `rm-prompt-${item.scene.number}`;
              return (
                <div
                  key={item.scene.number}
                  className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start"
                >
                  <div className="lg:col-span-2 space-y-1">
                    <p className="font-mono text-sm font-semibold text-ivory tabular-nums">
                      Scène {numLabel}
                    </p>
                    <p className="font-mono text-xs text-gold tabular-nums">
                      {formatSecondsCompact(item.startSec)} – {formatSecondsCompact(item.endSec)}
                    </p>
                    <p className="text-[11px] text-stone-dim tabular-nums">
                      ~{Math.round(item.durationSec)} s
                    </p>
                  </div>

                  <div className="lg:col-span-4 space-y-1">
                    <p className="text-[10px] font-mono uppercase tracking-wider text-stone-dim">
                      Voix off
                    </p>
                    <p
                      dir={isRtl ? 'rtl' : 'ltr'}
                      className={`text-xs sm:text-sm text-ivory/90 leading-relaxed ${
                        isRtl ? 'text-right' : 'text-left'
                      }`}
                    >
                      {item.scene.scriptExcerpt}
                    </p>
                  </div>

                  <div className="lg:col-span-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono uppercase tracking-wider text-stone-dim">
                        Prompt visuel
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyRoadmapText(
                            promptKey,
                            item.scene.imagePromptEn,
                            `Prompt scène ${numLabel}`
                          )
                        }
                        className="inline-flex items-center gap-1 text-[11px] text-gold hover:text-gold-soft cursor-pointer"
                      >
                        {copiedRoadmapKey === promptKey ? (
                          <>
                            <Check className="w-3 h-3" />
                            Copié
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            Copier
                          </>
                        )}
                      </button>
                    </div>
                    <p className="rounded-lg bg-obsidian border border-border-subtle p-2.5 font-mono text-[11px] text-ivory/80 leading-snug line-clamp-4 break-words">
                      {item.scene.imagePromptEn}
                    </p>
                  </div>

                  <div className="lg:col-span-3 space-y-2 text-xs">
                    <div>
                      <p className="text-[10px] font-mono uppercase tracking-wider text-gold/85">
                        Ambiance musicale
                      </p>
                      <p className="text-ivory/85 mt-0.5 leading-snug">
                        {item.scene.musicMood || 'Nappe discrète adaptée à l’émotion'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-mono uppercase tracking-wider text-gold/85">
                        Bruitages conseillés
                      </p>
                      <p className="text-stone mt-0.5 leading-snug">
                        {item.scene.soundEffects || 'Ambiance subtile du décor'}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Pack Publication & Concept de miniature */}
      <section className="rounded-2xl border border-gold/35 bg-surface p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.18em] text-gold">
              <Sparkles className="w-3.5 h-3.5" />
              Pack Publication &amp; Miniature
            </p>
            <p className="text-xs text-stone">
              Titre accrocheur, description courte chapitrée, hashtags ciblés et concept de miniature.
            </p>
          </div>
          {(onSavePublicationPack || onSaveThumbnailConcepts) && (
            <button
              type="button"
              disabled={isGeneratingMontagePack}
              onClick={() => void handleGeneratePackAndThumbnail()}
              className="min-h-[40px] w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-crimson hover:bg-crimson-hover disabled:opacity-60 text-xs font-semibold text-ivory transition-colors cursor-pointer"
            >
              {isGeneratingMontagePack ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Génération…
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  {montagePack ? 'Régénérer le pack' : 'Générer le pack & miniature'}
                </>
              )}
            </button>
          )}
        </div>

        {(montagePack || montageThumb) ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-border-subtle">
            {montagePack && (
              <div className="space-y-3">
                {montagePack.titles[0] && (
                  <div className="rounded-xl bg-obsidian/70 border border-border-subtle p-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono uppercase tracking-wider text-gold">
                        Titre accrocheur
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyRoadmapText('mp-title', montagePack.titles[0], 'Titre')
                        }
                        className="inline-flex items-center gap-1 text-[11px] text-stone hover:text-gold cursor-pointer"
                      >
                        {copiedRoadmapKey === 'mp-title' ? <Check className="w-3 h-3 text-gold" /> : <Copy className="w-3 h-3 text-gold" />}
                        Copier
                      </button>
                    </div>
                    <p className="text-sm font-medium text-ivory">{montagePack.titles[0]}</p>
                  </div>
                )}

                <div className="rounded-xl bg-obsidian/70 border border-border-subtle p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-gold">
                      Description &amp; chapitres
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyRoadmapText('mp-desc', montageDescription, 'Description')
                      }
                      className="inline-flex items-center gap-1 text-[11px] text-stone hover:text-gold cursor-pointer"
                    >
                      {copiedRoadmapKey === 'mp-desc' ? <Check className="w-3 h-3 text-gold" /> : <Copy className="w-3 h-3 text-gold" />}
                      Copier
                    </button>
                  </div>
                  <pre className="text-xs text-ivory/85 font-sans whitespace-pre-wrap leading-relaxed max-h-[150px] overflow-y-auto">
                    {montageDescription}
                  </pre>
                </div>

                {montagePack.hashtags.length > 0 && (
                  <div className="rounded-xl bg-obsidian/70 border border-border-subtle p-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono uppercase tracking-wider text-gold">
                        {montagePack.hashtags.length} hashtags
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyRoadmapText(
                            'mp-tags',
                            montagePack.hashtags.join(' '),
                            'Hashtags'
                          )
                        }
                        className="inline-flex items-center gap-1 text-[11px] text-stone hover:text-gold cursor-pointer"
                      >
                        {copiedRoadmapKey === 'mp-tags' ? <Check className="w-3 h-3 text-gold" /> : <Copy className="w-3 h-3 text-gold" />}
                        Copier
                      </button>
                    </div>
                    <p className="text-xs text-gold/95 leading-relaxed">
                      {montagePack.hashtags.join(' ')}
                    </p>
                  </div>
                )}
              </div>
            )}

            {montageThumb && (
              <div className="rounded-xl bg-obsidian/70 border border-border-subtle p-3.5 space-y-2.5 h-fit">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-gold">
                    Concept de miniature
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyRoadmapText(
                        'mp-thumb',
                        montageThumb.promptEn,
                        'Prompt miniature'
                      )
                    }
                    className="inline-flex items-center gap-1 text-[11px] text-stone hover:text-gold cursor-pointer"
                  >
                    {copiedRoadmapKey === 'mp-thumb' ? <Check className="w-3 h-3 text-gold" /> : <Copy className="w-3 h-3 text-gold" />}
                    Copier le prompt
                  </button>
                </div>
                <p className="text-sm font-semibold text-ivory">
                  Texte : « {montageThumb.overlayText} »
                </p>
                <p className="text-xs text-stone leading-relaxed">
                  {montageThumb.angleLabel} · Format {montageThumb.format}
                </p>
                <p className="rounded-lg bg-surface border border-border-subtle p-2.5 font-mono text-[11px] text-ivory/80 leading-snug break-words">
                  {montageThumb.promptEn}
                </p>
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-stone">
            Cliquez sur « Générer le pack &amp; miniature » pour créer votre titre, description chapitrée, hashtags et concept de miniature.
          </p>
        )}
      </section>
    </div>
  );
};
