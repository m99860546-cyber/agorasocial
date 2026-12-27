import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  RectangleHorizontal,
  RectangleVertical,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { AspectRatio, StudioProject, ThumbnailConcept } from '../types/studio';
import { resolveLanguage } from '../lib/languages';
import { generateSceneImage, generateThumbnailConcepts } from '../lib/studioApi';
import { copyTextToClipboard, downloadDataUrl, slugifyFilename } from '../lib/studioExport';
import { loadImageElement } from '../lib/videoRenderer';

interface ThumbnailStudioProps {
  project: StudioProject;
  onSaveThumbnailConcepts: (concepts: ThumbnailConcept[]) => void;
  onNotify: (message: string, tone?: 'ok' | 'err') => void;
}

type OverlayColor = '#FFFFFF' | '#D4AF37' | '#E11D48';
type OverlayPosition = 'top' | 'center' | 'bottom';

function drawThumbnailCanvas(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  image: HTMLImageElement | null;
  text: string;
  fontSizeRatio: number;
  color: OverlayColor;
  position: OverlayPosition;
  uppercase: boolean;
  isRtl: boolean;
}): void {
  const {
    ctx,
    width,
    height,
    image,
    text,
    fontSizeRatio,
    color,
    position,
    uppercase,
    isRtl,
  } = params;

  ctx.fillStyle = '#0A0A0C';
  ctx.fillRect(0, 0, width, height);

  if (image && image.complete && image.naturalWidth > 0 && image.naturalHeight > 0) {
    const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
    const drawW = image.naturalWidth * scale;
    const drawH = image.naturalHeight * scale;
    ctx.drawImage(image, (width - drawW) / 2, (height - drawH) / 2, drawW, drawH);
  } else {
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.42,
      Math.min(width, height) * 0.08,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.78
    );
    grad.addColorStop(0, '#2B1115');
    grad.addColorStop(0.6, '#131318');
    grad.addColorStop(1, '#08080A');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  // Vignettage dramatique pour lisibilité maximale
  const edgeVig = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    Math.min(width, height) * 0.25,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.75
  );
  edgeVig.addColorStop(0, 'rgba(0,0,0,0)');
  edgeVig.addColorStop(1, 'rgba(0,0,0,0.58)');
  ctx.fillStyle = edgeVig;
  ctx.fillRect(0, 0, width, height);

  if (position === 'bottom') {
    const bar = ctx.createLinearGradient(0, height * 0.45, 0, height);
    bar.addColorStop(0, 'rgba(0,0,0,0)');
    bar.addColorStop(1, 'rgba(0,0,0,0.72)');
    ctx.fillStyle = bar;
    ctx.fillRect(0, height * 0.45, width, height * 0.55);
  } else if (position === 'top') {
    const bar = ctx.createLinearGradient(0, 0, 0, height * 0.55);
    bar.addColorStop(0, 'rgba(0,0,0,0.72)');
    bar.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = bar;
    ctx.fillRect(0, 0, width, height * 0.55);
  } else {
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(0, 0, width, height);
  }

  const rawText = text.trim();
  if (!rawText) return;
  const displayText = uppercase && !isRtl ? rawText.toUpperCase() : rawText;

  const baseDim = Math.min(width, height);
  const fontSize = Math.round(baseDim * fontSizeRatio);
  const lineHeight = Math.round(fontSize * 1.12);
  const maxTextWidth = width * 0.88;

  ctx.save();
  ctx.direction = isRtl ? 'rtl' : 'ltr';
  ctx.font = `900 ${fontSize}px "Plus Jakarta Sans", "Noto Sans Arabic", Impact, Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  const words = displayText.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let currentLine = '';
  for (const w of words) {
    const test = currentLine ? `${currentLine} ${w}` : w;
    if (ctx.measureText(test).width <= maxTextWidth || !currentLine) {
      currentLine = test;
    } else {
      lines.push(currentLine);
      currentLine = w;
    }
  }
  if (currentLine) lines.push(currentLine);
  const finalLines = lines.slice(0, 3);

  const totalTextHeight = finalLines.length * lineHeight;
  let startY = height * 0.5 - totalTextHeight / 2 + lineHeight / 2;
  if (position === 'top') {
    startY = height * 0.14 + lineHeight / 2;
  } else if (position === 'bottom') {
    startY = height * 0.88 - totalTextHeight + lineHeight / 2;
  }

  const strokeWidth = Math.max(8, Math.round(fontSize * 0.16));
  for (let i = 0; i < finalLines.length; i++) {
    const y = startY + i * lineHeight;

    // Ombre portée marquée
    ctx.shadowColor = 'rgba(0, 0, 0, 0.92)';
    ctx.shadowBlur = Math.round(fontSize * 0.24);
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = Math.round(fontSize * 0.08);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = strokeWidth;
    ctx.strokeText(finalLines[i], width / 2, y);

    // Deuxième passe de contour net sans flou
    ctx.shadowColor = 'transparent';
    ctx.strokeText(finalLines[i], width / 2, y);

    ctx.fillStyle = color;
    ctx.fillText(finalLines[i], width / 2, y);
  }
  ctx.restore();
}

export const ThumbnailStudio: React.FC<ThumbnailStudioProps> = ({
  project,
  onSaveThumbnailConcepts,
  onNotify,
}) => {
  const [format, setFormat] = useState<AspectRatio>(project.aspectRatio);
  const [isGeneratingConcepts, setIsGeneratingConcepts] = useState(false);
  const [conceptsError, setConceptsError] = useState<string | null>(null);
  const [generatingConceptId, setGeneratingConceptId] = useState<string | null>(null);
  const [copiedConceptId, setCopiedConceptId] = useState<string | null>(null);

  const [bgUrl, setBgUrl] = useState<string | null>(null);
  const [bgImgEl, setBgImgEl] = useState<HTMLImageElement | null>(null);
  const safeInitialConcepts = Array.isArray(project.thumbnailConcepts)
    ? project.thumbnailConcepts
    : [];
  const [overlayText, setOverlayText] = useState<string>(
    safeInitialConcepts[0]?.overlayText ||
      String(project.title || '').split(/\s+/).slice(0, 3).join(' ')
  );
  const [fontSizeRatio, setFontSizeRatio] = useState<number>(0.155);
  const [overlayColor, setOverlayColor] = useState<OverlayColor>('#D4AF37');
  const [overlayPosition, setOverlayPosition] = useState<OverlayPosition>('bottom');
  const [uppercase, setUppercase] = useState<boolean>(true);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const uploadObjectUrlRef = useRef<string | null>(null);

  const resolvedLang = useMemo(
    () => resolveLanguage(project.language || 'fr', project.customLanguageName || ''),
    [project.language, project.customLanguageName]
  );
  const isRtl = Boolean(project.isRtl ?? resolvedLang.rtl);

  const concepts = useMemo(
    () => (Array.isArray(project.thumbnailConcepts) ? project.thumbnailConcepts : []),
    [project.thumbnailConcepts]
  );
  const isPortrait = format === '9:16';
  const exportWidth = isPortrait ? 1080 : 1280;
  const exportHeight = isPortrait ? 1920 : 720;
  const previewWidth = isPortrait ? 540 : 960;
  const previewHeight = isPortrait ? 960 : 540;

  const sceneImages = useMemo(
    () =>
      (Array.isArray(project.scenes) ? project.scenes : []).filter((s) =>
        Boolean(s?.generatedImageUrl)
      ),
    [project.scenes]
  );

  // Pick a sensible initial background image when none is chosen
  useEffect(() => {
    if (bgUrl) return;
    const firstConceptImg = concepts.find((c) => c.generatedImageUrl)?.generatedImageUrl;
    const firstSceneImg = sceneImages[0]?.generatedImageUrl;
    if (firstConceptImg) {
      setBgUrl(firstConceptImg);
    } else if (firstSceneImg) {
      setBgUrl(firstSceneImg);
    }
  }, [bgUrl, concepts, sceneImages]);

  useEffect(() => {
    return () => {
      if (uploadObjectUrlRef.current) {
        URL.revokeObjectURL(uploadObjectUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!bgUrl) {
      setBgImgEl(null);
      return;
    }
    void loadImageElement(bgUrl)
      .then((img) => {
        if (!cancelled) setBgImgEl(img);
      })
      .catch(() => {
        if (!cancelled) setBgImgEl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [bgUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawThumbnailCanvas({
      ctx,
      width: previewWidth,
      height: previewHeight,
      image: bgImgEl,
      text: overlayText,
      fontSizeRatio,
      color: overlayColor,
      position: overlayPosition,
      uppercase,
      isRtl,
    });
  }, [
    previewWidth,
    previewHeight,
    bgImgEl,
    overlayText,
    fontSizeRatio,
    overlayColor,
    overlayPosition,
    uppercase,
    isRtl,
  ]);

  const handleGenerateConcepts = async () => {
    setIsGeneratingConcepts(true);
    setConceptsError(null);
    try {
      const res = await generateThumbnailConcepts({
        title: project.title,
        logline: project.logline || project.topic,
        hook: project.hook || '',
        format,
        visualStyle: project.visualStyle,
        languageName: resolvedLang.geminiName,
        characters: project.characters,
        locations: project.locations,
      });
      onSaveThumbnailConcepts(res.concepts);
      if (res.concepts[0]?.overlayText) {
        setOverlayText(res.concepts[0].overlayText);
      }
      onNotify(`${res.concepts.length} concepts de miniatures générés (${format}).`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Impossible de générer les concepts de miniatures.';
      setConceptsError(msg);
      onNotify(msg, 'err');
    } finally {
      setIsGeneratingConcepts(false);
    }
  };

  const handleGenerateConceptImage = async (concept: ThumbnailConcept) => {
    setGeneratingConceptId(concept.id);
    try {
      const res = await generateSceneImage({
        prompt: concept.promptEn,
        aspectRatio: concept.format || format,
      });
      const next = concepts.map((c) =>
        c.id === concept.id ? { ...c, generatedImageUrl: res.imageUrl } : c
      );
      onSaveThumbnailConcepts(next);
      setBgUrl(res.imageUrl);
      setOverlayText(concept.overlayText);
      setFormat(concept.format || format);
      onNotify('Image de miniature générée et chargée dans le compositeur.');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Impossible de générer l'image de cette miniature.";
      onNotify(msg, 'err');
    } finally {
      setGeneratingConceptId(null);
    }
  };

  const handleCopyPrompt = async (concept: ThumbnailConcept) => {
    const ok = await copyTextToClipboard(concept.promptEn);
    if (ok) {
      setCopiedConceptId(concept.id);
      onNotify('Prompt de miniature copié.');
      window.setTimeout(
        () => setCopiedConceptId((id) => (id === concept.id ? null : id)),
        1800
      );
    }
  };

  const handleUploadBg = (file: File | null) => {
    if (!file) return;
    if (uploadObjectUrlRef.current) {
      URL.revokeObjectURL(uploadObjectUrlRef.current);
    }
    const url = URL.createObjectURL(file);
    uploadObjectUrlRef.current = url;
    setBgUrl(url);
    onNotify('Image importée dans le compositeur de miniature.');
  };

  const handleDownloadHighRes = () => {
    const offscreen = document.createElement('canvas');
    offscreen.width = exportWidth;
    offscreen.height = exportHeight;
    const ctx = offscreen.getContext('2d');
    if (!ctx) return;

    drawThumbnailCanvas({
      ctx,
      width: exportWidth,
      height: exportHeight,
      image: bgImgEl,
      text: overlayText,
      fontSizeRatio,
      color: overlayColor,
      position: overlayPosition,
      uppercase,
      isRtl,
    });

    const dataUrl = offscreen.toDataURL('image/png');
    const filename = `${slugifyFilename(project.title)}-miniature-${exportWidth}x${exportHeight}.png`;
    downloadDataUrl(filename, dataUrl);
    onNotify(`Miniature téléchargée (${exportWidth}×${exportHeight} PNG).`);
  };

  const colorOptions: Array<{ id: OverlayColor; label: string; swatch: string }> = [
    { id: '#FFFFFF', label: 'Blanc', swatch: 'bg-white' },
    { id: '#D4AF37', label: 'Or', swatch: 'bg-[#D4AF37]' },
    { id: '#E11D48', label: 'Rouge', swatch: 'bg-[#E11D48]' },
  ];

  return (
    <section className="rounded-2xl border border-gold/35 bg-surface p-5 sm:p-6 space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-border-subtle pb-4">
        <div className="space-y-1">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.18em] text-gold">
            <ImageIcon className="w-3.5 h-3.5" />
            Miniature haute visibilité
          </p>
          <h3 className="text-xl sm:text-2xl font-display font-semibold text-ivory">
            Concepts &amp; compositeur de miniature
          </h3>
          <p className="text-xs sm:text-sm text-stone max-w-2xl leading-relaxed">
            Générez 3 concepts contrastés réutilisant vos fiches personnages verrouillées, puis
            composez votre texte géant et exportez en PNG haute résolution ({exportWidth}×
            {exportHeight}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-border-subtle bg-obsidian p-1">
            {(['16:9', '9:16'] as const).map((fmt) => {
              const Icon = fmt === '16:9' ? RectangleHorizontal : RectangleVertical;
              const active = format === fmt;
              return (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setFormat(fmt)}
                  className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono transition-colors cursor-pointer ${
                    active ? 'bg-surface-elevated text-gold' : 'text-stone hover:text-ivory'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{fmt}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={isGeneratingConcepts}
            onClick={() => void handleGenerateConcepts()}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-crimson hover:bg-crimson-hover disabled:opacity-60 text-xs sm:text-sm font-semibold text-ivory transition-colors cursor-pointer"
          >
            {isGeneratingConcepts ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Génération…
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                {concepts.length > 0 ? 'Régénérer 3 concepts' : 'Générer 3 concepts'}
              </>
            )}
          </button>
        </div>
      </div>

      {conceptsError && (
        <div
          role="alert"
          className="rounded-xl border border-crimson/50 bg-crimson/10 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-crimson-soft"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{conceptsError}</span>
        </div>
      )}

      {concepts.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {concepts.map((concept, idx) => {
            const isGenImg = generatingConceptId === concept.id;
            return (
              <article
                key={concept.id}
                className="rounded-xl border border-border-subtle bg-obsidian/70 p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-wider">
                    <span className="text-gold">Concept {idx + 1} · {concept.format || format}</span>
                    <span className="text-stone-dim truncate max-w-[55%]">{concept.angleLabel}</span>
                  </div>

                  {concept.generatedImageUrl && (
                    <div
                      className={`overflow-hidden rounded-lg border border-border-strong bg-obsidian mx-auto ${
                        (concept.format || format) === '9:16'
                          ? 'aspect-[9/16] max-w-[140px]'
                          : 'aspect-[16/9] w-full'
                      }`}
                    >
                      <img
                        src={concept.generatedImageUrl}
                        alt={concept.angleLabel}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}

                  <div className="space-y-0.5">
                    <p className="text-[10px] font-mono uppercase tracking-wider text-stone-dim">
                      Texte recommandé (2–4 mots)
                    </p>
                    <p
                      dir={isRtl ? 'rtl' : 'ltr'}
                      className={`text-base font-display font-semibold text-ivory ${
                        isRtl ? 'text-right' : 'text-left'
                      }`}
                    >
                      {concept.overlayText}
                    </p>
                  </div>

                  <div className="rounded-lg bg-surface border border-border-subtle p-2.5 font-mono text-[10.5px] text-ivory/80 leading-relaxed max-h-[96px] overflow-y-auto break-words">
                    {concept.promptEn}
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyPrompt(concept)}
                      className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border-strong hover:border-gold/50 text-xs text-ivory cursor-pointer"
                    >
                      {copiedConceptId === concept.id ? (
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
                      disabled={isGenImg}
                      onClick={() => void handleGenerateConceptImage(concept)}
                      className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-crimson hover:bg-crimson-hover disabled:opacity-60 text-xs font-medium text-ivory cursor-pointer"
                    >
                      {isGenImg ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Gén…
                        </>
                      ) : (
                        <>
                          <ImagePlus className="w-3.5 h-3.5" />
                          Générer l&apos;image
                        </>
                      )}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (concept.generatedImageUrl) {
                        setBgUrl(concept.generatedImageUrl);
                      }
                      setOverlayText(concept.overlayText);
                      setFormat(concept.format || format);
                      onNotify(`Concept ${idx + 1} appliqué au compositeur.`);
                    }}
                    className="w-full min-h-[36px] rounded-lg border border-gold/40 bg-gold/5 hover:bg-gold/15 text-[11px] font-medium text-gold cursor-pointer"
                  >
                    Utiliser dans le compositeur
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Compositeur interactif <canvas> */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start pt-2 border-t border-border-subtle">
        <div className="lg:col-span-7 space-y-3">
          <div
            className={`relative mx-auto overflow-hidden rounded-xl border border-border-strong bg-obsidian shadow-xl shadow-black/40 ${
              isPortrait ? 'max-w-[300px] w-full aspect-[9/16]' : 'w-full aspect-[16/9]'
            }`}
          >
            <canvas
              ref={canvasRef}
              width={previewWidth}
              height={previewHeight}
              className="w-full h-full block"
            />
          </div>

          <button
            type="button"
            onClick={handleDownloadHighRes}
            className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-crimson hover:bg-crimson-hover text-sm font-semibold text-ivory transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Télécharger PNG haute résolution ({exportWidth}×{exportHeight})
          </button>
        </div>

        <div className="lg:col-span-5 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="thumb-overlay-text" className="block text-xs font-semibold text-ivory">
              Texte géant de la miniature
            </label>
            <input
              id="thumb-overlay-text"
              type="text"
              dir={isRtl ? 'rtl' : 'ltr'}
              maxLength={48}
              value={overlayText}
              onChange={(e) => setOverlayText(e.target.value)}
              placeholder="Ex. LA VÉRITÉ ÉCLATE"
              className={`w-full min-h-[44px] rounded-xl bg-obsidian border border-border-subtle focus:border-gold px-3.5 py-2 text-sm text-ivory placeholder:text-stone-dim ${
                isRtl ? 'text-right' : 'text-left'
              }`}
            />
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-semibold text-ivory">Couleur du texte</span>
            <div className="grid grid-cols-3 gap-2">
              {colorOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setOverlayColor(opt.id)}
                  className={`min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl border text-xs font-medium cursor-pointer ${
                    overlayColor === opt.id
                      ? 'border-gold bg-gold/10 text-ivory'
                      : 'border-border-subtle bg-obsidian text-stone hover:text-ivory'
                  }`}
                >
                  <span className={`w-3 h-3 rounded-full border border-black/40 ${opt.swatch}`} />
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-ivory">Position</span>
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-border-subtle bg-obsidian p-1">
                {(
                  [
                    { id: 'top' as const, label: 'Haut' },
                    { id: 'center' as const, label: 'Centre' },
                    { id: 'bottom' as const, label: 'Bas' },
                  ] as const
                ).map((pos) => (
                  <button
                    key={pos.id}
                    type="button"
                    onClick={() => setOverlayPosition(pos.id)}
                    className={`min-h-[34px] rounded-lg text-[11px] font-medium cursor-pointer ${
                      overlayPosition === pos.id
                        ? 'bg-surface-elevated text-gold'
                        : 'text-stone hover:text-ivory'
                    }`}
                  >
                    {pos.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="thumb-size" className="font-semibold text-ivory">
                  Taille
                </label>
                <span className="font-mono text-gold tabular-nums">
                  {Math.round(fontSizeRatio * 100)} %
                </span>
              </div>
              <input
                id="thumb-size"
                type="range"
                min={0.09}
                max={0.22}
                step={0.005}
                value={fontSizeRatio}
                onChange={(e) => setFontSizeRatio(Number(e.target.value))}
                className="w-full accent-[#C9A24B] h-2 cursor-pointer mt-2"
              />
            </div>
          </div>

          {!isRtl && (
            <button
              type="button"
              role="switch"
              aria-checked={uppercase}
              onClick={() => setUppercase((v) => !v)}
              className={`min-h-[40px] w-full flex items-center justify-between px-3.5 py-2 rounded-xl border text-xs font-medium cursor-pointer ${
                uppercase
                  ? 'border-gold bg-gold/10 text-ivory'
                  : 'border-border-subtle bg-obsidian text-stone'
              }`}
            >
              <span>Texte en majuscules</span>
              <span className={`font-mono ${uppercase ? 'text-gold' : 'text-stone-dim'}`}>
                {uppercase ? 'ACTIF' : 'NON'}
              </span>
            </button>
          )}

          <div className="space-y-2 pt-2 border-t border-border-subtle">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ivory">Image de fond</span>
              <label className="inline-flex items-center gap-1.5 text-xs text-gold hover:text-gold-soft underline underline-offset-4 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Importer</span>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => {
                    handleUploadBg(e.target.files?.[0] ?? null);
                    e.currentTarget.value = '';
                  }}
                />
              </label>
            </div>

            {sceneImages.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {sceneImages.slice(0, 6).map((sc) => (
                  <button
                    key={sc.number}
                    type="button"
                    onClick={() => setBgUrl(sc.generatedImageUrl!)}
                    className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-mono cursor-pointer ${
                      bgUrl === sc.generatedImageUrl
                        ? 'border-gold bg-gold/15 text-gold'
                        : 'border-border-subtle bg-obsidian text-stone hover:text-ivory'
                    }`}
                  >
                    Scène {String(sc.number).padStart(2, '0')}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
