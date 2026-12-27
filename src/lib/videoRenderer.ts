import type { SceneCard, SubtitleStyleId } from '../types/studio';
import { parseTimecodeToSeconds } from './subtitles';

export interface SceneTimelineItem {
  scene: SceneCard;
  startSec: number;
  endSec: number;
  durationSec: number;
}

export interface SupportedMimeInfo {
  mimeType: string;
  extension: 'mp4' | 'webm';
  label: string;
}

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
  totalDurationOverride?: number
): { timeline: SceneTimelineItem[]; totalDurationSec: number } {
  if (scenes.length === 0) {
    return { timeline: [], totalDurationSec: 0 };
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
    return {
      scene,
      startSec,
      endSec,
      durationSec: Math.max(0.5, endSec - startSec),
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
  maxWidth: number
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
  return lines.slice(0, 3);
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
  const fontSize = isPortrait
    ? style === 'dynamic' ? 40 : 34
    : style === 'dynamic' ? 42 : 36;
  const lineHeight = Math.round(fontSize * 1.38);
  const maxWidth = Math.round(width * 0.86);
  const bottomMargin = isPortrait ? 124 : 56;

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
    const padX = isPortrait ? 26 : 30;
    const padY = 14;
    const boxW = Math.min(width - 36, maxLineWidth + padX * 2);
    const boxH = totalHeight + padY * 2 - Math.round(fontSize * 0.14);
    const boxX = (width - boxW) / 2;
    const boxY = startY - fontSize - padY + Math.round(fontSize * 0.12);
    const radius = 14;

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
    ctx.lineWidth = 1.5;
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

      // En RTL, le premier mot logique démarre à droite et progresse vers la gauche
      let cursorX = isRtl ? (width + totalLineW) / 2 : (width - totalLineW) / 2;
      ctx.textAlign = isRtl ? 'right' : 'left';

      for (let wIdx = 0; wIdx < words.length; wIdx++) {
        const word = words[wIdx];
        const wWidth = wordWidths[wIdx];
        const isCurrent = globalWordCursor === activeWordGlobalIdx;

        ctx.strokeStyle = 'rgba(0, 0, 0, 0.96)';
        ctx.lineWidth = isCurrent ? (isPortrait ? 10 : 11) : isPortrait ? 8 : 9;
        ctx.shadowColor = isCurrent
          ? 'rgba(212, 175, 55, 0.42)'
          : 'rgba(0, 0, 0, 0.72)';
        ctx.shadowBlur = isCurrent ? 14 : 10;
        ctx.shadowOffsetY = 2;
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
    ctx.lineWidth = isPortrait ? 8 : 9;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 2;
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
  image: HTMLImageElement | null;
  scene: SceneCard;
  progress: number;
  elapsedInScene: number;
  subtitleText: string;
  showSubtitles: boolean;
  isRtl?: boolean;
  subtitleStyle?: SubtitleStyleId;
  cueProgress?: number;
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
  } = params;
  const eased = easeInOutQuad(progress);

  ctx.fillStyle = '#0A0A0C';
  ctx.fillRect(0, 0, width, height);

  if (image && image.complete && image.naturalWidth > 0 && image.naturalHeight > 0) {
    const imgW = image.naturalWidth;
    const imgH = image.naturalHeight;
    const baseCoverScale = Math.max(width / imgW, height / imgH);

    const motion = (scene.cameraMotion || '').toLowerCase();
    let scaleMult = 1.0;
    let panXRatio = 0;

    if (motion.includes('arrière') || motion.includes('arriere') || motion.includes('zoom out')) {
      scaleMult = 1.15 - eased * 0.14;
    } else if (motion.includes('gauche → droite') || motion.includes('gauche -> droite')) {
      scaleMult = 1.16;
      panXRatio = -1 + eased * 2;
    } else if (motion.includes('droite → gauche') || motion.includes('droite -> gauche')) {
      scaleMult = 1.16;
      panXRatio = 1 - eased * 2;
    } else if (motion.includes('panoramique')) {
      scaleMult = 1.16;
      panXRatio = -1 + eased * 2;
    } else {
      // Zoom lent avant par défaut
      scaleMult = 1.01 + eased * 0.14;
    }

    const drawW = imgW * baseCoverScale * scaleMult;
    const drawH = imgH * baseCoverScale * scaleMult;
    const maxShiftX = Math.max(0, (drawW - width) / 2);
    const drawX = (width - drawW) / 2 - panXRatio * maxShiftX;
    const drawY = (height - drawH) / 2;

    ctx.save();
    ctx.drawImage(image, drawX, drawY, drawW, drawH);
    ctx.restore();
  } else {
    // Carte cinéma élégante si l'utilisateur n'a pas encore importé d'image pour cette scène
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.42,
      Math.min(width, height) * 0.08,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72
    );
    grad.addColorStop(0, '#1D1819');
    grad.addColorStop(1, '#0A0A0C');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    const pad = Math.round(Math.min(width, height) * 0.06);
    ctx.strokeStyle = 'rgba(201, 162, 75, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(pad, pad, width - pad * 2, height - pad * 2);

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#C9A24B';
    ctx.font = `600 ${height > width ? 26 : 24}px "JetBrains Mono", monospace`;
    ctx.fillText(
      `SCÈNE ${String(scene.number).padStart(2, '0')} · ${scene.timecodeStart} - ${scene.timecodeEnd}`,
      width / 2,
      height * 0.42
    );

    ctx.fillStyle = 'rgba(242, 240, 235, 0.8)';
    ctx.font = `500 ${height > width ? 24 : 26}px "Playfair Display", Georgia, serif`;
    ctx.fillText(scene.cameraMotion || 'Zoom lent avant', width / 2, height * 0.5);

    ctx.fillStyle = 'rgba(154, 149, 140, 0.75)';
    ctx.font = `400 ${height > width ? 20 : 18}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(
      'Importez une image pour cette scène dans l’onglet Montage',
      width / 2,
      height * 0.58
    );
    ctx.restore();
  }

  // Léger vignettage cinéma en bas pour renforcer la lisibilité des sous-titres
  if (showSubtitles && subtitleText) {
    const vig = ctx.createLinearGradient(0, height * 0.62, 0, height);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.58)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, height * 0.62, width, height * 0.38);
  }

  // Transition douce en fondu d'entrée sur 0.35 s
  if (elapsedInScene < 0.35) {
    const alpha = Math.max(0, 1 - elapsedInScene / 0.35);
    ctx.fillStyle = `rgba(10, 10, 12, ${alpha})`;
    ctx.fillRect(0, 0, width, height);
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
