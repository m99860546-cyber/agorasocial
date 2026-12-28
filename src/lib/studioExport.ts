import {
  STYLE_LABELS,
  type CharacterSheet,
  type LocationSheet,
  type SceneCard,
  type StudioProject,
} from '../types/studio';
import {
  DEFAULT_VIDEO_ENGINE_ID,
  buildOptimizedVideoPrompt,
  getVideoEngine,
} from './videoEngines';
import { resolveLanguage } from './languages';
import { composeCleanDescription } from './publicationPackUtils';

export function countWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

export function formatMinutesFromWords(words: number): string {
  const totalSeconds = Math.max(0, Math.round((words / 150) * 60));
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatReadableDurationFromWords(words: number): string {
  const totalSeconds = Math.max(0, Math.round((words / 150) * 60));
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  if (hours > 0) {
    return `${hours} h ${String(mins).padStart(2, '0')} min`;
  }
  if (mins === 0) return `${secs} s`;
  if (secs === 0) return `${mins} min`;
  return `${mins} min ${String(secs).padStart(2, '0')} s`;
}

export function cleanVoiceoverPart(raw: string): string {
  return raw
    .replace(/\[[^\]]*\]/g, '')
    .replace(/^\s*#{1,6}\s.*$/gm, '')
    .replace(
      /^\s*(?:\*{0,2})(?:chapitre|chapter|partie|part|étape|step|acte|act|section|scène|scene|introduction|dénouement|conclusion|hook|accroche)\s*(?:\d+|i+|v)?\s*[:—–\-].*$/gim,
      ''
    )
    .replace(/^\s*[-—=*_]{3,}\s*$/gm, '')
    .replace(/\*\*/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function normalizeSentence(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function dedupeSeam(prevText: string, nextText: string): string {
  const cleanNext = cleanVoiceoverPart(nextText);
  if (!prevText.trim() || !cleanNext) return cleanNext;

  const prevTailSentences = prevText
    .slice(-1400)
    .split(/(?<=[.!?؟。！？])\s*/u)
    .map(normalizeSentence)
    .filter((s) => s.length >= 20);

  if (prevTailSentences.length === 0) return cleanNext;

  const paragraphs = cleanNext.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  if (paragraphs.length === 0) return cleanNext;

  const firstSentences = paragraphs[0]
    .split(/(?<=[.!?؟。！？])\s*/u)
    .map((s) => s.trim())
    .filter(Boolean);
  let dropCount = 0;
  for (let i = 0; i < Math.min(3, firstSentences.length); i++) {
    const norm = normalizeSentence(firstSentences[i]);
    if (norm.length < 20) break;
    const isDuplicate = prevTailSentences.some(
      (tail) => tail === norm || tail.includes(norm) || (tail.length >= 28 && norm.includes(tail))
    );
    if (isDuplicate) dropCount++;
    else break;
  }

  if (dropCount === 0) return cleanNext;
  const remainingFirst = firstSentences.slice(dropCount).join(' ').trim();
  const rebuilt = remainingFirst ? [remainingFirst, ...paragraphs.slice(1)] : paragraphs.slice(1);
  return rebuilt.join('\n\n').trim();
}

export function assembleFluidScript(chapters: Array<{ text: string }>): string {
  let assembled = '';
  for (const ch of chapters) {
    const part = dedupeSeam(assembled, ch.text || '');
    if (!part) continue;
    assembled = assembled ? `${assembled}\n\n${part}` : part;
  }
  return assembled.trim();
}

export function slugifyFilename(title: string): string {
  const normalized = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return normalized || 'studio-video-10plus';
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Repli ci-dessous
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType = 'text/plain;charset=utf-8'
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadDataUrl(filename: string, dataUrl: string): void {
  const anchor = document.createElement('a');
  anchor.href = dataUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

export function buildScriptTxt(project: StudioProject): string {
  const fluidScript = project.assembledScript?.trim() || assembleFluidScript(project.chapters);
  const words = countWords(fluidScript);
  const lines: string[] = [];
  lines.push(`${project.title.toUpperCase()}`);
  lines.push(
    `Durée estimée : ${formatReadableDurationFromWords(words)} (à 150 mots/min) · ${words} mots · Format : ${project.aspectRatio}`
  );
  const langLabel = resolveLanguage(project.language, project.customLanguageName).label;
  lines.push(`Langue : ${langLabel}`);
  lines.push('');
  lines.push('='.repeat(70));
  lines.push('');
  lines.push(fluidScript);
  lines.push('');

  return lines.join('\n');
}

export function buildAutoChaptersBlock(project: StudioProject): string {
  const scenes = Array.isArray(project?.scenes) ? project.scenes : [];
  if (scenes.length === 0) return '';
  const chapters = Array.isArray(project?.chapters) ? project.chapters : [];
  if (chapters.length > 0 && chapters.length <= scenes.length) {
    return chapters
      .map((ch, idx) => {
        const mappedSceneIdx =
          idx === 0
            ? 0
            : Math.min(
                scenes.length - 1,
                Math.floor((idx / chapters.length) * scenes.length)
              );
        const startTc = scenes[mappedSceneIdx]?.timecodeStart || '00:00';
        const cleanTc = idx === 0 ? '00:00' : startTc;
        const label = (ch?.title || `Chapitre ${ch?.index ?? idx + 1}`).trim();
        return `${cleanTc} ${label}`;
      })
      .join('\n');
  }

  // Repli régulier à partir des scènes (max 8 chapitres)
  const targetCount = Math.min(scenes.length, 8);
  const lines: string[] = [];
  for (let i = 0; i < targetCount; i++) {
    const scIdx = i === 0 ? 0 : Math.floor((i / targetCount) * scenes.length);
    const sc = scenes[scIdx];
    const tc = i === 0 ? '00:00' : sc?.timecodeStart || '00:00';
    const excerptShort = String(sc?.scriptExcerpt || '')
      .split(/\s+/)
      .slice(0, 6)
      .join(' ')
      .replace(/[.,;!?]+$/, '');
    lines.push(`${tc} ${excerptShort || `Scène ${sc?.number ?? i + 1}`}`);
  }
  return lines.join('\n');
}

export function buildFullProjectTxt(project: StudioProject): string {
  const lines: string[] = [];
  const styleLabel = STYLE_LABELS[project.visualStyle]?.label || project.visualStyle;

  const defaultEngine = getVideoEngine(project.videoEngineId ?? DEFAULT_VIDEO_ENGINE_ID);
  const defaultNativeAudio = Boolean(project.nativeAudioEnabled);

  lines.push('STUDIO VIDÉO 10+ — PACK COMPLET DE PRODUCTION');
  lines.push('='.repeat(72));
  lines.push(`Titre          : ${project.title}`);
  lines.push(`Date           : ${new Date(project.createdAt).toLocaleString('fr-FR')}`);
  lines.push(`Durée cible    : ${project.duration} min (durée estimée : ${project.totalDuration})`);
  lines.push(`Nombre de mots : ${project.totalWords} mots (à 150 mots/min)`);
  lines.push(`Langue         : ${resolveLanguage(project.language, project.customLanguageName).label}`);
  lines.push(`Style visuel   : ${styleLabel}`);
  lines.push(`Format         : ${project.aspectRatio}`);
  lines.push(`Moteur vidéo   : ${defaultEngine.name} (${defaultEngine.tagline})`);
  lines.push(`Audio natif    : ${defaultEngine.supportsNativeAudio && defaultNativeAudio ? 'Activé (ambiance)' : 'Coupé (pour voix off)'}`);
  lines.push(`Scènes         : ${project.scenes.length}`);
  lines.push('');
  if (project.logline) {
    lines.push('SYNOPSIS');
    lines.push(project.logline);
    lines.push('');
  }
  if (project.hook) {
    lines.push('ACCROCHE (15 PREMIÈRES SECONDES)');
    lines.push(project.hook);
    lines.push('');
  }

  lines.push('='.repeat(72));
  lines.push('1. FICHES PERSONNAGES (COHÉRENCE VISUELLE)');
  lines.push('='.repeat(72));
  lines.push('');
  for (const c of project.characters) {
    lines.push(`[${c.name}] — ${c.role} (${c.age})`);
    lines.push(`  Traits du visage : ${c.facialTraits}`);
    lines.push(`  Coiffure         : ${c.hairstyle}`);
    lines.push(`  Vêtements        : ${c.wardrobe}`);
    lines.push(`  Ancre EN         : ${c.promptAnchorEn}`);
    lines.push('');
  }

  lines.push('='.repeat(72));
  lines.push('2. FICHES DÉCORS (COHÉRENCE VISUELLE)');
  lines.push('='.repeat(72));
  lines.push('');
  for (const l of project.locations) {
    lines.push(`[${l.name}]`);
    lines.push(`  Description : ${l.description}`);
    lines.push(`  Atmosphère  : ${l.atmosphere}`);
    lines.push(`  Ancre EN    : ${l.promptAnchorEn}`);
    lines.push('');
  }

  lines.push('='.repeat(72));
  lines.push('3. SCRIPT COMPLET DE NARRATION (TEXTE FLUIDE, VOIX OFF SANS LIP-SYNC)');
  lines.push('='.repeat(72));
  lines.push('');
  const fluidScript = project.assembledScript?.trim() || assembleFluidScript(project.chapters);
  lines.push(fluidScript);
  lines.push('');

  lines.push('='.repeat(72));
  lines.push(`4. SCÈNES MINUTÉES & MOUVEMENTS DE CAMÉRA (${project.scenes.length} SCÈNES — CAPCUT)`);
  lines.push('='.repeat(72));
  lines.push('');
  for (const s of project.scenes) {
    const eng = getVideoEngine(s.videoEngineOverride ?? defaultEngine.id);
    const clipSec = s.clipDurationSec ?? eng.defaultDurationSec;
    const optimized = buildOptimizedVideoPrompt({
      scene: s,
      aspectRatio: project.aspectRatio,
      engineId: eng.id,
      clipDurationSec: clipSec,
      nativeAudioEnabled: s.nativeAudioOverride ?? defaultNativeAudio,
    });
    lines.push(`SCÈNE ${String(s.number).padStart(2, '0')} | ${s.timecodeStart} - ${s.timecodeEnd} | Mouvement caméra : ${s.cameraMotion} | Moteur : ${eng.name} (${clipSec}s)`);
    lines.push(`Personnages : ${s.charactersPresent.length > 0 ? s.charactersPresent.join(', ') : 'Aucun personnage visible'}`);
    lines.push(`Lieu        : ${s.locationName || 'Non précisé'}`);
    lines.push(`Ambiance    : ${s.emotion} · ${s.lighting} · ${s.framing}`);
    lines.push(`Extrait voix off :`);
    lines.push(`  "${s.scriptExcerpt}"`);
    lines.push(`Prompt optimisé (EN) :`);
    lines.push(`  ${optimized}`);
    lines.push('');
    lines.push('-'.repeat(50));
    lines.push('');
  }

  lines.push('='.repeat(72));
  lines.push(`5. TOUS LES PROMPTS OPTIMISÉS NUMÉROTÉS (${project.scenes.length} PROMPTS — ${defaultEngine.name})`);
  lines.push('='.repeat(72));
  lines.push('');
  for (const s of project.scenes) {
    const eng = getVideoEngine(s.videoEngineOverride ?? defaultEngine.id);
    const clipSec = s.clipDurationSec ?? eng.defaultDurationSec;
    const optimized = buildOptimizedVideoPrompt({
      scene: s,
      aspectRatio: project.aspectRatio,
      engineId: eng.id,
      clipDurationSec: clipSec,
      nativeAudioEnabled: s.nativeAudioOverride ?? defaultNativeAudio,
    });
    lines.push(`[PROMPT ${String(s.number).padStart(2, '0')} | ${s.timecodeStart} - ${s.timecodeEnd} | ${eng.name} | ${clipSec}s | ${s.cameraMotion}]`);
    lines.push(optimized);
    lines.push('');
  }

  const autoChapters = buildAutoChaptersBlock(project);
  const pack = project.publicationPack;
  const packTitles = Array.isArray(pack?.titles) ? pack.titles : [];
  const packHashtags = Array.isArray(pack?.hashtags) ? pack.hashtags : [];
  const packDesc = typeof pack?.description === 'string' ? pack.description : '';
  if (pack || autoChapters) {
    lines.push('='.repeat(72));
    lines.push('6. PACK PUBLICATION (TITRES, DESCRIPTION, CHAPITRES & HASHTAGS)');
    lines.push('='.repeat(72));
    lines.push('');
    if (pack) {
      if (packTitles.length > 0) {
        lines.push('TITRES PROPOSÉS :');
        packTitles.forEach((title, idx) => {
          lines.push(`  ${idx + 1}. ${title}`);
        });
        lines.push('');
      }
      if (packDesc) {
        lines.push('DESCRIPTION :');
        lines.push(composeCleanDescription(packDesc, pack.chaptersBlock || autoChapters));
        lines.push('');
      }
      if (packHashtags.length > 0) {
        lines.push('HASHTAGS :');
        lines.push(packHashtags.join(' '));
        lines.push('');
      }
    } else if (autoChapters) {
      lines.push('CHAPITRES HORODATÉS :');
      lines.push(autoChapters);
      lines.push('');
    }
  }

  return lines.join('\n').trim() + '\n';
}

export function reinjectAnchorsIntoScenes(
  project: StudioProject,
  characters: CharacterSheet[],
  locations: LocationSheet[]
): SceneCard[] {
  const styleClause = STYLE_LABELS[project.visualStyle].promptEn;
  const framingClause =
    project.aspectRatio === '9:16'
      ? 'vertical 9:16 portrait composition, subject centered for mobile viewing'
      : 'widescreen 16:9 cinematic composition';

  return project.scenes.map((scene) => {
    const baseWithoutAnchors = scene.imagePromptEn
      .replace(/Character consistency\s*[—-]\s*[^.]+\./gi, '')
      .replace(/Location consistency\s*[—-]\s*[^.]+\./gi, '')
      .replace(/Framing:\s*[^.]+\./gi, '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\.$/, '');

    const parts: string[] = [baseWithoutAnchors];

    for (const rawName of scene.charactersPresent) {
      const match = characters.find(
        (c) => c.name.toLowerCase() === rawName.trim().toLowerCase()
      );
      if (match) {
        const extras = [
          match.promptAnchorEn.trim(),
          match.accessories?.trim() ? `distinctive accessories: ${match.accessories.trim()}` : '',
        ]
          .filter(Boolean)
          .join(', ');
        if (extras) {
          parts.push(`Character consistency — ${match.name}: ${extras}`);
        }
      }
    }

    if (scene.locationName) {
      const locMatch = locations.find(
        (l) => l.name.toLowerCase() === scene.locationName.trim().toLowerCase()
      );
      if (locMatch) {
        const extras = [
          locMatch.promptAnchorEn.trim(),
          locMatch.colorPalette?.trim() ? `color palette: ${locMatch.colorPalette.trim()}` : '',
          locMatch.lighting?.trim() ? `lighting: ${locMatch.lighting.trim()}` : '',
        ]
          .filter(Boolean)
          .join(', ');
        if (extras) {
          parts.push(`Location consistency — ${locMatch.name}: ${extras}`);
        }
      }
    }

    if (!baseWithoutAnchors.toLowerCase().includes(styleClause.slice(0, 18).toLowerCase())) {
      parts.push(`Style: ${styleClause}`);
    }

    parts.push(
      `Framing: ${framingClause}, no text, no subtitles, no watermarks, no split screen`
    );

    return {
      ...scene,
      imagePromptEn: parts.filter(Boolean).join('. ').replace(/\.\./g, '.').trim(),
    };
  });
}
