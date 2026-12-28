import type {
  AspectRatio,
  CharacterSheet,
  GenerationDraft,
  LocationSheet,
  PublicationPack,
  SceneCard,
  ScriptChapter,
  StudioProject,
  SubtitleStyleId,
  ThumbnailConcept,
  VisualStyle,
  VoiceName,
} from '../types/studio';

const STORAGE_KEY = 'studio_video_10plus_projects_v1';
const MAX_PROJECTS = 15;
const DRAFT_STORAGE_KEY = 'studio_video_10plus_draft_v1';

const VALID_STYLES: ReadonlyArray<VisualStyle> = ['realiste', 'illustration', 'semi-realiste'];
const VALID_RATIOS: ReadonlyArray<AspectRatio> = ['16:9', '9:16'];
const VALID_VOICES: ReadonlyArray<VoiceName> = ['Charon', 'Kore', 'Fenrir', 'Puck', 'Zephyr'];
const VALID_SUBTITLE_STYLES: ReadonlyArray<SubtitleStyleId> = ['cinema', 'dynamic', 'bandeau'];

function getSafeLocalStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function normalizeCharacters(raw: unknown): CharacterSheet[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((c, idx) => ({
      id: typeof c.id === 'string' && c.id ? c.id : `char-${idx + 1}`,
      name: typeof c.name === 'string' && c.name ? c.name : `Personnage ${idx + 1}`,
      role: typeof c.role === 'string' ? c.role : '',
      age: typeof c.age === 'string' ? c.age : '',
      facialTraits: typeof c.facialTraits === 'string' ? c.facialTraits : '',
      hairstyle: typeof c.hairstyle === 'string' ? c.hairstyle : '',
      wardrobe: typeof c.wardrobe === 'string' ? c.wardrobe : '',
      promptAnchorEn: typeof c.promptAnchorEn === 'string' ? c.promptAnchorEn : '',
    }));
}

function normalizeLocations(raw: unknown): LocationSheet[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((l, idx) => ({
      id: typeof l.id === 'string' && l.id ? l.id : `loc-${idx + 1}`,
      name: typeof l.name === 'string' && l.name ? l.name : `Lieu ${idx + 1}`,
      description: typeof l.description === 'string' ? l.description : '',
      atmosphere: typeof l.atmosphere === 'string' ? l.atmosphere : '',
      promptAnchorEn: typeof l.promptAnchorEn === 'string' ? l.promptAnchorEn : '',
    }));
}

function normalizeChapters(raw: unknown): ScriptChapter[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((ch, idx) => ({
      index: typeof ch.index === 'number' && Number.isFinite(ch.index) ? ch.index : idx + 1,
      title: typeof ch.title === 'string' && ch.title ? ch.title : `Chapitre ${idx + 1}`,
      summary: typeof ch.summary === 'string' ? ch.summary : '',
      targetWords:
        typeof ch.targetWords === 'number' && Number.isFinite(ch.targetWords) ? ch.targetWords : 400,
      text: typeof ch.text === 'string' ? ch.text : '',
      wordCount:
        typeof ch.wordCount === 'number' && Number.isFinite(ch.wordCount) ? ch.wordCount : 0,
      ...(typeof ch.audioUrl === 'string' ? { audioUrl: ch.audioUrl } : {}),
    }));
}

function normalizeScenes(raw: unknown): SceneCard[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((s, idx) => ({
      number: typeof s.number === 'number' && Number.isFinite(s.number) ? s.number : idx + 1,
      timecodeStart: typeof s.timecodeStart === 'string' ? s.timecodeStart : '00:00',
      timecodeEnd: typeof s.timecodeEnd === 'string' ? s.timecodeEnd : '00:10',
      scriptExcerpt: typeof s.scriptExcerpt === 'string' ? s.scriptExcerpt : '',
      charactersPresent: Array.isArray(s.charactersPresent)
        ? s.charactersPresent.filter((n): n is string => typeof n === 'string')
        : [],
      locationName: typeof s.locationName === 'string' ? s.locationName : '',
      emotion: typeof s.emotion === 'string' ? s.emotion : '',
      lighting: typeof s.lighting === 'string' ? s.lighting : '',
      framing: typeof s.framing === 'string' ? s.framing : '',
      cameraMotion: typeof s.cameraMotion === 'string' ? s.cameraMotion : 'Zoom lent avant',
      imagePromptEn: typeof s.imagePromptEn === 'string' ? s.imagePromptEn : '',
      ...(typeof s.generatedImageUrl === 'string' ? { generatedImageUrl: s.generatedImageUrl } : {}),
      ...(typeof s.videoEngineOverride === 'string'
        ? { videoEngineOverride: s.videoEngineOverride as SceneCard['videoEngineOverride'] }
        : {}),
      ...(typeof s.clipDurationSec === 'number' && Number.isFinite(s.clipDurationSec)
        ? { clipDurationSec: s.clipDurationSec }
        : {}),
      ...(typeof s.nativeAudioOverride === 'boolean'
        ? { nativeAudioOverride: s.nativeAudioOverride }
        : {}),
      ...(s.budgetMode === 'video' || s.budgetMode === 'image'
        ? { budgetMode: s.budgetMode }
        : {}),
    }));
}

function normalizeThumbnailConcepts(raw: unknown): ThumbnailConcept[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const list: ThumbnailConcept[] = raw
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((c, idx) => ({
      id: typeof c.id === 'string' && c.id ? c.id : `thumb-${idx + 1}`,
      angleLabel: typeof c.angleLabel === 'string' ? c.angleLabel : `Concept ${idx + 1}`,
      format: VALID_RATIOS.includes(c.format as AspectRatio) ? (c.format as AspectRatio) : '16:9',
      overlayText: typeof c.overlayText === 'string' ? c.overlayText : '',
      promptEn: typeof c.promptEn === 'string' ? c.promptEn : '',
      ...(typeof c.generatedImageUrl === 'string' ? { generatedImageUrl: c.generatedImageUrl } : {}),
    }));
  return list.length > 0 ? list : undefined;
}

function normalizePublicationPack(raw: unknown): PublicationPack | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const p = raw as Record<string, unknown>;
  const titles = Array.isArray(p.titles)
    ? p.titles.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    : [];
  const hashtags = Array.isArray(p.hashtags)
    ? p.hashtags.filter((h): h is string => typeof h === 'string' && h.trim().length > 0)
    : [];
  const description = typeof p.description === 'string' ? p.description : '';
  const chaptersBlock = typeof p.chaptersBlock === 'string' ? p.chaptersBlock : '';
  if (titles.length === 0 && !description && hashtags.length === 0) return undefined;
  return {
    generatedAt:
      typeof p.generatedAt === 'string' && p.generatedAt ? p.generatedAt : new Date().toISOString(),
    titles,
    description,
    chaptersBlock,
    hashtags,
  };
}

function normalizeProject(raw: unknown): StudioProject | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  if (typeof item.id !== 'string' || !item.id.trim()) return null;
  if (typeof item.title !== 'string') return null;

  const chapters = normalizeChapters(item.chapters);
  const scenes = normalizeScenes(item.scenes);
  const nowIso = new Date().toISOString();
  const safeDuration =
    typeof item.duration === 'number' && Number.isFinite(item.duration) && item.duration >= 1
      ? item.duration
      : 3;
  const safeTotalWords =
    typeof item.totalWords === 'number' && Number.isFinite(item.totalWords) && item.totalWords >= 0
      ? item.totalWords
      : 0;
  const safeTargetWords =
    typeof item.targetWords === 'number' &&
    Number.isFinite(item.targetWords) &&
    item.targetWords >= 0
      ? item.targetWords
      : safeDuration * 150;
  const visualStyle = VALID_STYLES.includes(item.visualStyle as VisualStyle)
    ? (item.visualStyle as VisualStyle)
    : 'realiste';
  const aspectRatio = VALID_RATIOS.includes(item.aspectRatio as AspectRatio)
    ? (item.aspectRatio as AspectRatio)
    : '16:9';
  const selectedVoice = VALID_VOICES.includes(item.selectedVoice as VoiceName)
    ? (item.selectedVoice as VoiceName)
    : 'Charon';
  const subtitleStyle = VALID_SUBTITLE_STYLES.includes(item.subtitleStyle as SubtitleStyleId)
    ? (item.subtitleStyle as SubtitleStyleId)
    : 'cinema';

  return {
    id: item.id,
    createdAt: typeof item.createdAt === 'string' && item.createdAt ? item.createdAt : nowIso,
    updatedAt: typeof item.updatedAt === 'string' && item.updatedAt ? item.updatedAt : nowIso,
    topic: typeof item.topic === 'string' ? item.topic : '',
    duration: safeDuration,
    language: typeof item.language === 'string' && item.language ? item.language : 'fr',
    ...(typeof item.customLanguageName === 'string'
      ? { customLanguageName: item.customLanguageName }
      : {}),
    ...(typeof item.isRtl === 'boolean' ? { isRtl: item.isRtl } : {}),
    visualStyle,
    aspectRatio,
    title: item.title || 'Projet sans titre',
    logline: typeof item.logline === 'string' ? item.logline : '',
    hook: typeof item.hook === 'string' ? item.hook : '',
    targetWords: safeTargetWords,
    totalWords: safeTotalWords,
    totalDuration: typeof item.totalDuration === 'string' ? item.totalDuration : `${safeDuration} min`,
    characters: normalizeCharacters(item.characters),
    locations: normalizeLocations(item.locations),
    chapters,
    ...(typeof item.assembledScript === 'string' ? { assembledScript: item.assembledScript } : {}),
    scenes,
    selectedVoice,
    ...(typeof item.videoEngineId === 'string'
      ? { videoEngineId: item.videoEngineId as StudioProject['videoEngineId'] }
      : {}),
    ...(typeof item.nativeAudioEnabled === 'boolean'
      ? { nativeAudioEnabled: item.nativeAudioEnabled }
      : {}),
    ...(typeof item.sceneCountTarget === 'number' && Number.isFinite(item.sceneCountTarget)
      ? { sceneCountTarget: item.sceneCountTarget }
      : {}),
    thumbnailConcepts: normalizeThumbnailConcepts(item.thumbnailConcepts),
    publicationPack: normalizePublicationPack(item.publicationPack),
    subtitleStyle,
  };
}

function stripHeavyMedia(projects: StudioProject[]): StudioProject[] {
  return projects.map((project) => ({
    ...project,
    chapters: (Array.isArray(project.chapters) ? project.chapters : []).map(
      ({ audioUrl: _audio, ...rest }) => rest
    ),
    scenes: (Array.isArray(project.scenes) ? project.scenes : []).map(
      ({ generatedImageUrl: _img, ...rest }) => rest
    ),
    ...(Array.isArray(project.thumbnailConcepts)
      ? {
          thumbnailConcepts: project.thumbnailConcepts.map(
            ({ generatedImageUrl: _tImg, ...rest }) => rest
          ),
        }
      : {}),
  }));
}

export function loadProjects(): StudioProject[] {
  const storage = getSafeLocalStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => normalizeProject(item))
      .filter((item): item is StudioProject => item !== null);
  } catch (err) {
    console.error('[Studio] Lecture localStorage impossible :', err);
    return [];
  }
}

export function saveProjects(projects: StudioProject[]): { saved: boolean; strippedMedia: boolean } {
  const storage = getSafeLocalStorage();
  if (!storage) return { saved: false, strippedMedia: true };
  const limited = projects.slice(0, MAX_PROJECTS);

  // On sauvegarde d'abord sans les images/audio base64 très lourds pour garantir la fiabilité du quota sur mobile Android
  const textOnly = stripHeavyMedia(limited);
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(textOnly));
    return { saved: true, strippedMedia: true };
  } catch (err) {
    console.error('[Studio] Quota localStorage dépassé, tentative de réduction :', err);
    try {
      const reduced = textOnly.slice(0, 5);
      storage.setItem(STORAGE_KEY, JSON.stringify(reduced));
      return { saved: true, strippedMedia: true };
    } catch (innerErr) {
      console.error('[Studio] Sauvegarde localStorage impossible :', innerErr);
      return { saved: false, strippedMedia: true };
    }
  }
}

export function upsertProject(list: StudioProject[], project: StudioProject): StudioProject[] {
  const existingIdx = list.findIndex((p) => p.id === project.id);
  const updated: StudioProject = {
    ...project,
    updatedAt: new Date().toISOString(),
  };
  if (existingIdx === -1) {
    return [updated, ...list].slice(0, MAX_PROJECTS);
  }
  const next = [...list];
  next[existingIdx] = updated;
  return next;
}

export function duplicateProject(list: StudioProject[], id: string): {
  next: StudioProject[];
  copy: StudioProject | null;
} {
  const source = list.find((p) => p.id === id);
  if (!source) return { next: list, copy: null };

  const now = new Date().toISOString();
  const baseTitle = source.title.replace(/\s*\(copie(?:\s+\d+)?\)\s*$/i, '').trim() || source.title;
  const copy: StudioProject = {
    ...source,
    id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: `${baseTitle} (copie)`,
    createdAt: now,
    updatedAt: now,
    characters: (source.characters ?? []).map((c) => ({ ...c })),
    locations: (source.locations ?? []).map((l) => ({ ...l })),
    chapters: (source.chapters ?? []).map(({ audioUrl: _audio, ...rest }) => ({ ...rest })),
    scenes: (source.scenes ?? []).map(({ generatedImageUrl: _img, ...rest }) => ({ ...rest })),
  };

  return {
    next: [copy, ...list].slice(0, MAX_PROJECTS),
    copy,
  };
}

export function removeProject(list: StudioProject[], id: string): StudioProject[] {
  return list.filter((p) => p.id !== id);
}

export function loadGenerationDraft(): GenerationDraft | null {
  const storage = getSafeLocalStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      Array.isArray(parsed)
    ) {
      return null;
    }
    const draft = parsed as Record<string, unknown>;
    if (
      !draft.bible ||
      typeof draft.bible !== 'object' ||
      Array.isArray(draft.bible) ||
      !draft.form ||
      typeof draft.form !== 'object' ||
      Array.isArray(draft.form)
    ) {
      return null;
    }
    const bible = draft.bible as Record<string, unknown>;
    const rawForm = draft.form as Record<string, unknown>;
    const safeDuration =
      typeof rawForm.duration === 'number' && Number.isFinite(rawForm.duration) && rawForm.duration >= 1
        ? rawForm.duration
        : 3;
    const completedChapters = normalizeChapters(draft.completedChapters);
    const completedScenes = normalizeScenes(draft.completedScenes);
    const bibleChapters = Array.isArray(bible.chapters)
      ? bible.chapters.filter((ch): ch is GenerationDraft['bible']['chapters'][number] => Boolean(ch) && typeof ch === 'object')
      : [];
    return {
      ...(draft as unknown as GenerationDraft),
      phase: draft.phase === 'scenes' ? 'scenes' : 'chapters',
      totalPlannedChapters:
        typeof draft.totalPlannedChapters === 'number' && Number.isFinite(draft.totalPlannedChapters) && draft.totalPlannedChapters >= 1
          ? draft.totalPlannedChapters
          : Math.max(1, bibleChapters.length),
      totalPlannedScenes:
        typeof draft.totalPlannedScenes === 'number' && Number.isFinite(draft.totalPlannedScenes) && draft.totalPlannedScenes >= 1
          ? draft.totalPlannedScenes
          : Math.max(1, typeof bible.sceneCount === 'number' ? bible.sceneCount : 10),
      form: {
        ...(rawForm as unknown as GenerationDraft['form']),
        topic: typeof rawForm.topic === 'string' ? rawForm.topic : '',
        duration: safeDuration,
        language: typeof rawForm.language === 'string' && rawForm.language ? rawForm.language : 'fr',
        visualStyle: VALID_STYLES.includes(rawForm.visualStyle as VisualStyle)
          ? (rawForm.visualStyle as VisualStyle)
          : 'realiste',
        aspectRatio: VALID_RATIOS.includes(rawForm.aspectRatio as AspectRatio)
          ? (rawForm.aspectRatio as AspectRatio)
          : '16:9',
      },
      bible: {
        title: typeof bible.title === 'string' ? bible.title : 'Brouillon sans titre',
        logline: typeof bible.logline === 'string' ? bible.logline : '',
        hook: typeof bible.hook === 'string' ? bible.hook : '',
        characters: normalizeCharacters(bible.characters),
        locations: normalizeLocations(bible.locations),
        chapters: bibleChapters,
        targetWords: typeof bible.targetWords === 'number' && Number.isFinite(bible.targetWords) ? bible.targetWords : 450,
        sceneCount: typeof bible.sceneCount === 'number' && Number.isFinite(bible.sceneCount) ? bible.sceneCount : 10,
      },
      completedChapters,
      completedScenes,
      rollingSummary: typeof draft.rollingSummary === 'string' ? draft.rollingSummary : '',
      assembledScript: typeof draft.assembledScript === 'string' ? draft.assembledScript : '',
    };
  } catch (err) {
    console.error('[Studio] Lecture du brouillon localStorage impossible :', err);
    return null;
  }
}

export function saveGenerationDraft(draft: GenerationDraft): boolean {
  const storage = getSafeLocalStorage();
  if (!storage) return false;
  try {
    storage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
    return true;
  } catch (err) {
    console.error('[Studio] Sauvegarde du brouillon localStorage impossible :', err);
    return false;
  }
}

export function clearGenerationDraft(): void {
  const storage = getSafeLocalStorage();
  if (!storage) return;
  try {
    storage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // ignore
  }
}
