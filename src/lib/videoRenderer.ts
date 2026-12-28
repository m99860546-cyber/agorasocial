import type { SceneCard, SubtitleStyleId } from '../types/studio';
import { parseTimecodeToSeconds } from './subtitles';

export const CROSSFADE_DURATION_SEC = 0.4;

export interface SceneTimelineItem {
  scene: SceneCard;
  startSec: number;
  endSec: number;
  durationSec: number;
  audioDurationSec?: number;
}

export interface SupportedMimeInfo {
  mimeType: string;
  extension: 'mp4' | 'webm';
  label: string;
}

export type DrawableMedia = HTMLImageElement | HTMLVideoElement;

export function pickSupportedVideoMimeType(): SupportedMimeInfo | null {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    return null;
  }

  const candidates: SupportedMimeInfo[] = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4', label: 'MP4 (H.264)' },
    { mimeType: 'video/mp4', extension: 'mp4', label: 'MP4' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm', label: 'WebM (VP9)' },
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm', label: 'WebM (VP8)' },
    { mimeType: 'video/webm', extension: 'webm', label: 'WebM' },
  ];

  for (const item of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(item.mimeType)) {
        return item;
      }
    } catch {
      // ignore unsupported query error
    }
  }

  return { mimeType: '', extension: 'webm', label: 'WebM' };
}

export function computeSceneTimeline(
  scenes: SceneCard[],
  totalDurationOverride?: number,
  sceneAudioDurations?: Record<number, number>
): { timeline: SceneTimelineItem[]; totalDurationSec: number } {
  if (scenes.length === 0) {
    return { timeline: [], totalDurationSec: 0 };
  }

  const hasPerSceneAudio =
    Boolean(sceneAudioDurations) &&
    scenes.some((s) => (sceneAudioDurations?.[s.number] ?? 0) > 0.2);

  if (hasPerSceneAudio && !totalDurationOverride) {
    let cursor = 0;
    const timeline: SceneTimelineItem[] = scenes.map((scene) => {
      const explicit = sceneAudioDurations?.[scene.number] ?? 0;
      const tcStart = parseTimecodeToSeconds(scene.timecodeStart);
      const tcEnd = parseTimecodeToSeconds(scene.timecodeEnd);
      const fallbackDur =
        tcEnd > tcStart
          ? Math.max(2, tcEnd - tcStart)
          : Math.max(
              4,
              Math.round(
                ((scene.scriptExcerpt || '').trim().split(/\s+/).filter(Boolean).length / 150) * 60
              )
            );
      const durationSec = explicit > 0.2 ? explicit : fallbackDur;
      const startSec = cursor;
      const endSec = cursor + durationSec;
      cursor = endSec;
      return {
        scene,
        startSec,
        endSec,
        durationSec,
        audioDurationSec: explicit > 0.2 ? explicit : undefined,
      };
    });
    return { timeline, totalDurationSec: Math.max(1, cursor) };
  }

  const estimatedTotal = Math.max(
    1,
    parseTimecodeToSeconds(scenes[scenes.length - 1].timecodeEnd || '00:00') ||
      scenes.length * 10
  );
  const targetTotal =
    totalDurationOverride && totalDurationOverride > 1
      ? totalDurationOverride
      : estimatedTotal;
  const scale = targetTotal / estimatedTotal;

  const timeline: SceneTimelineItem[] = scenes.map((scene, idx) => {
    const startSec = idx === 0 ? 0 : parseTimecodeToSeconds(scene.timecodeStart) * scale;
    const rawEnd = parseTimecodeToSeconds(scene.timecodeEnd) * scale;
    const endSec =
      idx === scenes.length - 1
        ? targetTotal
        : rawEnd > startSec
          ? rawEnd
          : startSec + targetTotal / scenes.length;
    const explicit = sceneAudioDurations?.[scene.number] ?? 0;
    return {
      scene,
      startSec,
      endSec,
      durationSec: Math.max(0.5, endSec - startSec),
      audioDurationSec: explicit > 0.2 ? explicit : undefined,
    };
  });

  return { timeline, totalDurationSec: targetTotal };
}

function easeInOutQuad(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped < 0.5 ? 2 * clamped * clamped : 1 - Math.pow(-2 * clamped + 2, 2) / 2;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3
): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let line = '';

  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      if (line) lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, maxLines);
}

function getMediaDimensions(media: DrawableMedia): { w: number; h: number } | null {
  if (typeof HTMLVideoElement !== 'undefined' && media instanceof HTMLVideoElement) {
    if (media.readyState >= 2 && media.videoWidth > 0 && media.videoHeight > 0) {
      return { w: media.videoWidth, h: media.videoHeight };
    }
    return null;
  }
  const img = media as HTMLImageElement;
  if (img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
    return { w: img.naturalWidth, h: img.naturalHeight };
  }
  return null;
}

const FALLBACK_PALETTES: ReadonlyArray<[string, string, string]> = [
  ['#2E0E14', '#140B0E', '#0A0A0C'],
  ['#1E1912', '#121013', '#0A0A0C'],
  ['#121A24', '#0F131A', '#0A0A0C'],
  ['#241219', '#140E13', '#0A0A0C'],
  ['#1B1612', '#100E10', '#0A0A0C'],
];

function drawStylizedFallbackCard(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scene: SceneCard,
  eased: number
): void {
  const palette = FALLBACK_PALETTES[(Math.max(1, scene.number) - 1) % FALLBACK_PALETTES.length];
  const isPortrait = height > width;
  const cx = width * (0.46 + eased * 0.08);
  const cy = height * (0.38 + (eased - 0.5) * 0.06);

  const grad = ctx.createRadialGradient(
    cx,
    cy,
    Math.min(width, height) * 0.06,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.85
  );
  grad.addColorStop(0, palette[0]);
  grad.addColorStop(0.55, palette[1]);
  grad.addColorStop(1, palette[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle decorative gold frame
  const pad = Math.round(Math.min(width, height) * 0.06);
  ctx.strokeStyle = 'rgba(201, 162, 75, 0.32)';
  ctx.lineWidth = Math.max(2, Math.round(Math.min(width, height) * 0.0025));
  ctx.strokeRect(pad, pad, width - pad * 2, height - pad * 2);

  // Subtle accent bar at top
  const barW = Math.round(width * 0.14);
  const barH = Math.max(3, Math.round(height * 0.004));
  ctx.fillStyle = 'rgba(184, 50, 62, 0.85)';
  ctx.fillRect((width - barW) / 2, height * 0.27, barW, barH);

  // Gentle breathing zoom on the card typography
  const scale = 1 + eased * 0.04;
  ctx.save();
  ctx.translate(width / 2, height * 0.45);
  ctx.scale(scale, scale);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Scene badge
  const badgeSize = isPortrait ? 34 : 32;
  ctx.fillStyle = '#D4AF37';
  ctx.font = `700 ${badgeSize}px "JetBrains Mono", monospace`;
  ctx.fillText(
    `SCÈNE ${String(scene.number).padStart(2, '0')} · ${scene.timecodeStart}–${scene.timecodeEnd}`,
    0,
    -height * 0.11
  );

  // Key title (action > emotion > short excerpt)
  const rawTitle = (
    scene.action ||
    scene.locationName ||
    scene.emotion ||
    scene.scriptExcerpt ||
    `Scène ${scene.number}`
  )
    .replace(/\s+/g, ' ')
    .trim();
  const shortTitle =
    rawTitle.length > 90 ? `${rawTitle.slice(0, 88).trim()}…` : rawTitle;
  const titleSize = isPortrait ? 58 : 60;
  ctx.fillStyle = '#F5F2EB';
  ctx.font = `700 ${titleSize}px "Playfair Display", Georgia, serif`;
  const titleLines = wrapTextLines(ctx, shortTitle, width * 0.78, 3);
  const titleLH = Math.round(titleSize * 1.24);
  const titleStartY = -((titleLines.length - 1) * titleLH) / 2;
  titleLines.forEach((ln, idx) => {
    ctx.fillText(ln, 0, titleStartY + idx * titleLH);
  });

  // Location / mood subtitle
  const metaParts = [scene.locationName, scene.emotion, scene.framing]
    .map((p) => (p || '').trim())
    .filter(Boolean);
  if (metaParts.length > 0) {
    const metaSize = isPortrait ? 28 : 26;
    ctx.fillStyle = 'rgba(201, 162, 75, 0.85)';
    ctx.font = `500 ${metaSize}px "Plus Jakarta Sans", Arial, sans-serif`;
    ctx.fillText(
      metaParts.join(' · ').slice(0, 72),
      0,
      Math.max(height * 0.13, titleLines.length * titleLH * 0.58 + 38)
    );
  }
  ctx.restore();
}

function drawSceneVisualLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  media: DrawableMedia | null,
  scene: SceneCard,
  progress: number,
  alpha = 1
): void {
  const eased = easeInOutQuad(progress);
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));

  const dims = media ? getMediaDimensions(media) : null;
  if (media && dims) {
    const baseCoverScale = Math.max(width / dims.w, height / dims.h);
    const isVideo = typeof HTMLVideoElement !== 'undefined' && media instanceof HTMLVideoElement;

    const motion = (scene.cameraMotion || '').toLowerCase();
    let scaleMult = 1.0;
    let panXRatio = 0;

    if (isVideo) {
      // Keep video clips nearly native with tiny subtle drift
      scaleMult = 1.0 + eased * 0.03;
    } else if (motion.includes('arrière') || motion.includes('arriere') || motion.includes('zoom out')) {
      scaleMult = 1.15 - eased * 0.13;
    } else if (motion.includes('gauche → droite') || motion.includes('gauche -> droite')) {
      scaleMult = 1.15;
      panXRatio = -1 + eased * 2;
    } else if (motion.includes('droite → gauche') || motion.includes('droite -> gauche')) {
      scaleMult = 1.15;
      panXRatio = 1 - eased * 2;
    } else if (motion.includes('panoramique')) {
      scaleMult = 1.15;
      panXRatio = -1 + eased * 2;
    } else {
      // Smooth Ken Burns slow zoom-in by default
      scaleMult = 1.01 + eased * 0.13;
    }

    const drawW = dims.w * baseCoverScale * scaleMult;
    const drawH = dims.h * baseCoverScale * scaleMult;
    const maxShiftX = Math.max(0, (drawW - width) / 2);
    const drawX = (width - drawW) / 2 - panXRatio * maxShiftX;
    const drawY = (height - drawH) / 2;

    ctx.drawImage(media, drawX, drawY, drawW, drawH);
  } else {
    drawStylizedFallbackCard(ctx, width, height, scene, eased);
  }

  ctx.restore();
}

export function drawSubtitleOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  subtitleText: string,
  isRtl = false,
  style: SubtitleStyleId = 'cinema',
  cueProgress = 0
): void {
  const cleanText = subtitleText.replace(/\s+/g, ' ').trim();
  if (!cleanText) return;

  const isPortrait = height > width;
  const scaleFactor = width / (isPortrait ? 720 : 1280);
  const baseFont = isPortrait
    ? style === 'dynamic' ? 40 : 34
    : style === 'dynamic' ? 42 : 36;
  const fontSize = Math.round(baseFont * scaleFactor);
  const lineHeight = Math.round(fontSize * 1.38);
  const maxWidth = Math.round(width * 0.86);
  const bottomMargin = Math.round((isPortrait ? 124 : 56) * scaleFactor);

  ctx.save();
  ctx.direction = isRtl ? 'rtl' : 'ltr';
  ctx.font = `${style === 'dynamic' ? '800' : '700'} ${fontSize}px "Plus Jakarta Sans", "Noto Sans Arabic", Arial, sans-serif`;
  ctx.textBaseline = 'bottom';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  const lines = wrapTextLines(ctx, cleanText, maxWidth);
  const totalHeight = lines.length * lineHeight;
  const startY = height - bottomMargin - totalHeight + lineHeight;

  if (style === 'bandeau') {
    let maxLineWidth = 0;
    for (const line of lines) {
      maxLineWidth = Math.max(maxLineWidth, ctx.measureText(line).width);
    }
    const padX = Math.round((isPortrait ? 26 : 30) * scaleFactor);
    const padY = Math.round(14 * scaleFactor);
    const boxW = Math.min(width - Math.round(36 * scaleFactor), maxLineWidth + padX * 2);
    const boxH = totalHeight + padY * 2 - Math.round(fontSize * 0.14);
    const boxX = (width - boxW) / 2;
    const boxY = startY - fontSize - padY + Math.round(fontSize * 0.12);
    const radius = Math.round(14 * scaleFactor);

    ctx.fillStyle = 'rgba(10, 10, 12, 0.78)';
    ctx.beginPath();
    ctx.moveTo(boxX + radius, boxY);
    ctx.lineTo(boxX + boxW - radius, boxY);
    ctx.quadraticCurveTo(boxX + boxW, boxY, boxX + boxW, boxY + radius);
    ctx.lineTo(boxX + boxW, boxY + boxH - radius);
    ctx.quadraticCurveTo(boxX + boxW, boxY + boxH, boxX + boxW - radius, boxY + boxH);
    ctx.lineTo(boxX + radius, boxY + boxH);
    ctx.quadraticCurveTo(boxX, boxY + boxH, boxX, boxY + boxH - radius);
    ctx.lineTo(boxX, boxY + radius);
    ctx.quadraticCurveTo(boxX, boxY, boxX + radius, boxY);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(212, 175, 55, 0.28)';
    ctx.lineWidth = Math.max(1.5, 1.5 * scaleFactor);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF';
    for (let i = 0; i < lines.length; i++) {
      const y = startY + i * lineHeight;
      ctx.fillText(lines[i], width / 2, y);
    }
    ctx.restore();
    return;
  }

  if (style === 'dynamic') {
    const allWords = lines.flatMap((line) => line.split(' ').filter(Boolean));
    const clampedProgress = Math.max(0, Math.min(0.9999, cueProgress));
    const activeWordGlobalIdx =
      allWords.length > 0 ? Math.floor(clampedProgress * allWords.length) : 0;

    let globalWordCursor = 0;
    const spaceWidth = ctx.measureText(' ').width;

    for (let i = 0; i < lines.length; i++) {
      const words = lines[i].split(' ').filter(Boolean);
      const y = startY + i * lineHeight;
      const wordWidths = words.map((w) => ctx.measureText(w).width);
      const totalLineW =
        wordWidths.reduce((sum, w) => sum + w, 0) +
        spaceWidth * Math.max(0, words.length - 1);

      let cursorX = isRtl ? (width + totalLineW) / 2 : (width - totalLineW) / 2;
      ctx.textAlign = isRtl ? 'right' : 'left';

      for (let wIdx = 0; wIdx < words.length; wIdx++) {
        const word = words[wIdx];
        const wWidth = wordWidths[wIdx];
        const isCurrent = globalWordCursor === activeWordGlobalIdx;

        ctx.strokeStyle = 'rgba(0, 0, 0, 0.96)';
        ctx.lineWidth = Math.round(
          (isCurrent ? (isPortrait ? 10 : 11) : isPortrait ? 8 : 9) * scaleFactor
        );
        ctx.shadowColor = isCurrent
          ? 'rgba(212, 175, 55, 0.42)'
          : 'rgba(0, 0, 0, 0.72)';
        ctx.shadowBlur = Math.round((isCurrent ? 14 : 10) * scaleFactor);
        ctx.shadowOffsetY = Math.round(2 * scaleFactor);
        ctx.strokeText(word, cursorX, y);

        ctx.shadowColor = 'transparent';
        ctx.fillStyle = isCurrent ? '#D4AF37' : '#FFFFFF';
        ctx.fillText(word, cursorX, y);

        cursorX += isRtl ? -(wWidth + spaceWidth) : wWidth + spaceWidth;
        globalWordCursor++;
      }
    }

    ctx.restore();
    return;
  }

  // Style "cinema" par défaut : blanc net avec contour noir cinéma
  ctx.textAlign = 'center';
  for (let i = 0; i < lines.length; i++) {
    const y = startY + i * lineHeight;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.94)';
    ctx.lineWidth = Math.round((isPortrait ? 8 : 9) * scaleFactor);
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = Math.round(10 * scaleFactor);
    ctx.shadowOffsetY = Math.round(2 * scaleFactor);
    ctx.strokeText(lines[i], width / 2, y);

    ctx.shadowColor = 'transparent';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(lines[i], width / 2, y);
  }
  ctx.restore();
}

export function drawAnimatedSceneFrame(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  image: DrawableMedia | null;
  scene: SceneCard;
  progress: number;
  elapsedInScene: number;
  subtitleText: string;
  showSubtitles: boolean;
  isRtl?: boolean;
  subtitleStyle?: SubtitleStyleId;
  cueProgress?: number;
  prevImage?: DrawableMedia | null;
  prevScene?: SceneCard | null;
  crossfadeSec?: number;
}): void {
  const {
    ctx,
    width,
    height,
    image,
    scene,
    progress,
    elapsedInScene,
    subtitleText,
    showSubtitles,
    isRtl = false,
    subtitleStyle = 'cinema',
    cueProgress = 0,
    prevImage = null,
    prevScene = null,
    crossfadeSec = CROSSFADE_DURATION_SEC,
  } = params;

  ctx.fillStyle = '#0A0A0C';
  ctx.fillRect(0, 0, width, height);

  if (prevScene && elapsedInScene < crossfadeSec) {
    const fadeRatio = Math.max(0, Math.min(1, elapsedInScene / crossfadeSec));
    drawSceneVisualLayer(ctx, width, height, prevImage, prevScene, 1, 1);
    drawSceneVisualLayer(ctx, width, height, image, scene, progress, fadeRatio);
  } else {
    drawSceneVisualLayer(ctx, width, height, image, scene, progress, 1);
    if (!prevScene && elapsedInScene < crossfadeSec) {
      const fadeInAlpha = Math.max(0, 1 - elapsedInScene / crossfadeSec);
      ctx.fillStyle = `rgba(10, 10, 12, ${fadeInAlpha})`;
      ctx.fillRect(0, 0, width, height);
    }
  }

  // Léger vignettage cinéma en bas pour renforcer la lisibilité des sous-titres
  if (showSubtitles && subtitleText) {
    const vig = ctx.createLinearGradient(0, height * 0.62, 0, height);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.62)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, height * 0.62, width, height * 0.38);
  }

  if (showSubtitles && subtitleText) {
    drawSubtitleOverlay(
      ctx,
      width,
      height,
      subtitleText,
      isRtl,
      subtitleStyle,
      cueProgress
    );
  }
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image illisible.'));
    img.src = src;
  });
}

export function loadVideoElement(src: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.muted = true;
    video.playsInline = true;
    video.loop = true;
    video.preload = 'auto';
    video.onloadeddata = () => resolve(video);
    video.onerror = () => reject(new Error('Vidéo illisible.'));
    video.src = src;
    video.load();
  });
}

export async function decodeAudioDuration(fileOrUrl: File | string): Promise<number> {
  const audio = document.createElement('audio');
  audio.preload = 'metadata';
  let revokeUrl: string | null = null;
  if (typeof fileOrUrl === 'string') {
    audio.src = fileOrUrl;
  } else {
    revokeUrl = URL.createObjectURL(fileOrUrl);
    audio.src = revokeUrl;
  }

  return new Promise((resolve) => {
    const done = (val: number) => {
      if (revokeUrl) URL.revokeObjectURL(revokeUrl);
      resolve(Number.isFinite(val) && val > 0 ? val : 0);
    };
    audio.onloadedmetadata = () => done(audio.duration);
    audio.onerror = () => done(0);
  });
}
