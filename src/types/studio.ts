import type { VideoEngineId } from '../lib/videoEngines';

export type DurationMinutes = number;
export type ScriptLanguage = string;
export type VisualStyle = 'realiste' | 'illustration' | 'semi-realiste';
export type NarrativeTone = 'dramatique' | 'narratif' | 'documentaire' | 'suspense';
export type AspectRatio = '16:9' | '9:16';
export type VoiceName = 'Charon' | 'Kore' | 'Fenrir' | 'Puck' | 'Zephyr';

export type StudioTab = 'creer' | 'fiches' | 'script' | 'scenes' | 'montage' | 'projets';

export const QUICK_DURATION_PRESETS: ReadonlyArray<number> = [1, 3, 5, 10, 15, 30, 60];
export const WORDS_PER_MINUTE = 150;
export const TARGET_WORDS_PER_CHAPTER = 400;
export const SCENE_BATCH_SIZE = 6;

export const NARRATIVE_TONE_LABELS: Record<NarrativeTone, { label: string; hint: string; promptEn: string }> = {
  dramatique: {
    label: 'Dramatique',
    hint: 'Émotion forte, enjeux familiaux ou personnels marqués',
    promptEn: 'dramatic, emotionally intense, high personal stakes',
  },
  narratif: {
    label: 'Narratif',
    hint: 'Récit fluide, immersif et captivant façon conteur',
    promptEn: 'fluid, immersive, natural storytelling narrative',
  },
  documentaire: {
    label: 'Documentaire',
    hint: 'Ton posé, factuel, crédible et analytique',
    promptEn: 'measured, credible, factual documentary narration',
  },
  suspense: {
    label: 'Suspense',
    hint: 'Tension constante, indices progressifs et rebondissements',
    promptEn: 'tense, suspenseful, mystery-driven with sharp twists',
  },
};

export interface CharacterSheet {
  id: string;
  name: string;
  role: string;
  age: string;
  facialTraits: string;
  hairstyle: string;
  wardrobe: string;
  accessories?: string;
  promptAnchorEn: string;
}

export interface LocationSheet {
  id: string;
  name: string;
  description: string;
  colorPalette?: string;
  lighting?: string;
  atmosphere: string;
  promptAnchorEn: string;
}

export interface ChapterOutline {
  index: number;
  title: string;
  summary: string;
  focus: string;
  targetWords: number;
}

export interface ScriptChapter {
  index: number;
  title: string;
  summary: string;
  targetWords: number;
  text: string;
  wordCount: number;
  audioUrl?: string;
}

export interface SceneCard {
  number: number;
  timecodeStart: string;
  timecodeEnd: string;
  scriptExcerpt: string;
  charactersPresent: string[];
  locationName: string;
  emotion: string;
  lighting: string;
  framing: string;
  cameraMotion: string;
  action?: string;
  musicMood?: string;
  soundEffects?: string;
  imagePromptEn: string;
  generatedImageUrl?: string;
  videoEngineOverride?: VideoEngineId;
  clipDurationSec?: number;
  nativeAudioOverride?: boolean;
  budgetMode?: 'video' | 'image';
}

export type SubtitleStyleId = 'cinema' | 'dynamic' | 'bandeau';

export interface ThumbnailConcept {
  id: string;
  angleLabel: string;
  format: AspectRatio;
  overlayText: string;
  promptEn: string;
  generatedImageUrl?: string;
}

export interface PublicationPack {
  generatedAt: string;
  titles: string[];
  description: string;
  chaptersBlock: string;
  hashtags: string[];
}

export interface ViralVideoAnalysis {
  hookMechanism: string;
  tensionEscalation: string;
  turningPoint: string;
  scenePacing: string;
  emotionalAngle: string;
  thumbnailTakeaway?: string;
  originalStoryTitle: string;
  originalStoryIdea: string;
}

export interface ChannelAuditIdea {
  title: string;
  pitch: string;
  suggestedDurationMin: number;
}

export interface ChannelAuditResult {
  recurringThemes: string[];
  winningFormatAndDuration: string;
  titleAndThumbnailStyle: string;
  recommendedCadence: string;
  takeawaySummary: string;
  originalIdeas: ChannelAuditIdea[];
}

export interface TikTokMetadata {
  url: string;
  canonicalUrl?: string;
  title: string;
  authorName: string;
  authorUrl?: string;
  thumbnailUrl?: string;
  hashtags: string[];
}

export interface TikTokHookVariant {
  text: string;
  angle: string;
  retentionScore: number;
}

export interface TikTokOriginalIdea {
  title: string;
  topic: string;
  durationMin: number;
  rationale: string;
}

export interface TikTokAnalysisResult {
  hook0to3s: string;
  shotPacing: string;
  emotionalCurveAndTwists: string;
  commentShareTrigger: string;
  visualAudioStyle: string;
  suggestedDurationMin: number;
  suggestedTone: NarrativeTone;
  suggestedAspectRatio: AspectRatio;
  hookVariants: TikTokHookVariant[];
  originalIdeas: TikTokOriginalIdea[];
  canonicalUrl?: string;
  thumbnailAnalyzed?: boolean;
  modelUsed?: string;
}

export interface BoostSceneResponse {
  scriptExcerpt: string;
  action?: string;
  emotion?: string;
  framing?: string;
  cameraMotion?: string;
  musicMood?: string;
  soundEffects?: string;
  note: string;
}

export interface RetentionBreakdownItem {
  id: 'hook' | 'rhythm' | 'twists' | 'framing';
  label: string;
  score: number;
  maxScore: number;
  detail: string;
  status: 'good' | 'warn' | 'low';
}

export interface RetentionReport {
  score: number;
  gradeLabel: string;
  breakdown: RetentionBreakdownItem[];
  suggestions: string[];
}


export interface StudioProject {
  id: string;
  createdAt: string;
  updatedAt: string;
  topic: string;
  duration: DurationMinutes;
  language: ScriptLanguage;
  customLanguageName?: string;
  isRtl?: boolean;
  visualStyle: VisualStyle;
  tone?: NarrativeTone;
  aspectRatio: AspectRatio;
  title: string;
  logline: string;
  hook: string;
  targetWords: number;
  totalWords: number;
  totalDuration: string;
  characters: CharacterSheet[];
  locations: LocationSheet[];
  chapters: ScriptChapter[];
  assembledScript?: string;
  scenes: SceneCard[];
  selectedVoice: VoiceName;
  videoEngineId?: VideoEngineId;
  nativeAudioEnabled?: boolean;
  sceneCountTarget?: number;
  thumbnailConcepts?: ThumbnailConcept[];
  publicationPack?: PublicationPack;
  subtitleStyle?: SubtitleStyleId;
}

export interface GenerationDraft {
  id: string;
  updatedAt: string;
  form: ProjectInputParams;
  resolvedLanguageName: string;
  resolvedLanguageBcp47: string;
  resolvedIsRtl: boolean;
  bible: {
    title: string;
    logline: string;
    hook: string;
    characters: CharacterSheet[];
    locations: LocationSheet[];
    chapters: ChapterOutline[];
    targetWords: number;
    sceneCount: number;
  };
  completedChapters: ScriptChapter[];
  rollingSummary: string;
  assembledScript: string;
  completedScenes: SceneCard[];
  totalPlannedChapters: number;
  totalPlannedScenes: number;
  phase: 'chapters' | 'scenes';
}

export interface GenerationStep {
  id: string;
  label: string;
  status: 'pending' | 'active' | 'done' | 'error';
  detail?: string;
}

export interface GenerationState {
  isRunning: boolean;
  isPaused: boolean;
  progressPercent: number;
  currentMessage: string;
  phaseLabel: string;
  failedStep: string | null;
  scriptStepCurrent: number;
  scriptStepTotal: number;
  scriptStepLabel: string;
  sceneBatchCurrent: number;
  sceneBatchTotal: number;
  wordsGenerated: number;
  targetWords: number;
  steps: GenerationStep[];
  error: string | null;
  errorCode?: 'missing_key' | 'auth' | 'model' | 'quota' | 'timeout' | 'network' | 'other' | null;
}

export interface ProjectInputParams {
  topic: string;
  duration: DurationMinutes;
  sceneCountOverride: number | null;
  language: ScriptLanguage;
  customLanguageName: string;
  visualStyle: VisualStyle;
  tone?: NarrativeTone;
  aspectRatio: AspectRatio;
  videoEngineId: VideoEngineId;
  nativeAudioEnabled: boolean;
  sourceContinuityProjectId?: string | null;
}

export interface DurationPlanMetrics {
  durationMinutes: number;
  targetWords: number;
  estimatedScenes: number;
  sceneRangeLabel: string;
  secondsPerSceneLabel: string;
  chapterCount: number;
  chapterTargetWords: number[];
  isSingleShot: boolean;
}

export function clampDurationMinutes(raw: number): number {
  if (!Number.isFinite(raw)) return 10;
  return Math.max(1, Math.min(240, Math.round(raw)));
}

export function computeEstimatedScenes(durationMinutes: number): {
  recommended: number;
  min: number;
  max: number;
  rangeLabel: string;
  secondsPerSceneLabel: string;
} {
  const dur = clampDurationMinutes(durationMinutes);
  const totalSec = dur * 60;
  if (dur <= 5) {
    const min = Math.max(3, Math.round(totalSec / 20));
    const max = Math.max(min, Math.round(totalSec / 15));
    const recommended = Math.max(3, Math.round(totalSec / 17.5));
    return {
      recommended,
      min,
      max,
      rangeLabel: min === max ? `${min} scènes` : `${min} à ${max} scènes`,
      secondsPerSceneLabel: '15–20 s / scène',
    };
  }
  const min = Math.max(12, Math.round(totalSec / 30));
  const max = Math.max(min, Math.round(totalSec / 20));
  const recommended = Math.max(12, Math.round(totalSec / 25));
  return {
    recommended,
    min,
    max,
    rangeLabel: `${min} à ${max} scènes`,
    secondsPerSceneLabel: '20–30 s / scène',
  };
}

export function computeChapterPlan(durationMinutes: number): {
  chapterCount: number;
  chapterTargetWords: number[];
  totalTargetWords: number;
  isSingleShot: boolean;
} {
  const dur = clampDurationMinutes(durationMinutes);
  const totalTargetWords = dur * WORDS_PER_MINUTE;

  if (dur <= 2) {
    return {
      chapterCount: 1,
      chapterTargetWords: [totalTargetWords],
      totalTargetWords,
      isSingleShot: true,
    };
  }

  const chapterCount = Math.max(2, Math.ceil(totalTargetWords / TARGET_WORDS_PER_CHAPTER));
  const baseWords = Math.floor(totalTargetWords / chapterCount);
  const remainder = totalTargetWords - baseWords * chapterCount;
  const chapterTargetWords = Array.from({ length: chapterCount }, (_, idx) =>
    idx < remainder ? baseWords + 1 : baseWords
  );

  return {
    chapterCount,
    chapterTargetWords,
    totalTargetWords,
    isSingleShot: false,
  };
}

export function computeDurationMetrics(
  durationMinutes: number,
  sceneCountOverride?: number | null
): DurationPlanMetrics {
  const dur = clampDurationMinutes(durationMinutes);
  const sceneInfo = computeEstimatedScenes(dur);
  const chapterInfo = computeChapterPlan(dur);
  const effectiveScenes =
    sceneCountOverride && Number.isFinite(sceneCountOverride) && sceneCountOverride >= 2
      ? Math.min(480, Math.round(sceneCountOverride))
      : sceneInfo.recommended;

  return {
    durationMinutes: dur,
    targetWords: chapterInfo.totalTargetWords,
    estimatedScenes: effectiveScenes,
    sceneRangeLabel:
      sceneCountOverride && sceneCountOverride >= 2
        ? `${effectiveScenes} scènes (manuel)`
        : `${effectiveScenes} scènes (${sceneInfo.rangeLabel})`,
    secondsPerSceneLabel: sceneInfo.secondsPerSceneLabel,
    chapterCount: chapterInfo.chapterCount,
    chapterTargetWords: chapterInfo.chapterTargetWords,
    isSingleShot: chapterInfo.isSingleShot,
  };
}

export function formatDurationBadge(minutes: number): string {
  const safe = clampDurationMinutes(minutes);
  if (safe < 60) return `${safe} min`;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')}`;
}

export const STYLE_LABELS: Record<VisualStyle, { label: string; hint: string; promptEn: string }> = {
  realiste: {
    label: 'Réaliste cinématographique',
    hint: 'Rendu pellicule 35 mm, ombres contrastées et textures naturelles',
    promptEn:
      'cinematic photorealistic 35mm film still, natural skin textures, shallow depth of field, moody chiaroscuro lighting, rich film grain, movie color grading',
  },
  illustration: {
    label: 'Illustration dramatique',
    hint: 'Peinture numérique éditoriale et ambiance roman graphique',
    promptEn:
      'dramatic editorial digital illustration, painterly brushstrokes, rich chiaroscuro lighting, evocative atmospheric shadows, graphic novel cinematic composition',
  },
  'semi-realiste': {
    label: 'Semi-réaliste',
    hint: 'Concept art prestige, lumières volumétriques et visages expressifs',
    promptEn:
      'semi-realistic cinematic concept art, refined facial proportions, atmospheric volumetric lighting, detailed textures, prestige drama visual tone',
  },
};

export const VOICE_OPTIONS: Array<{ id: VoiceName; label: string; tone: string }> = [
  { id: 'Charon', label: 'Charon', tone: 'Grave & posée (documentaire)' },
  { id: 'Kore', label: 'Kore', tone: 'Chaleureuse & claire (récit intime)' },
  { id: 'Fenrir', label: 'Fenrir', tone: 'Intense & dramatique (suspense)' },
  { id: 'Puck', label: 'Puck', tone: 'Expressive & fluide (narration)' },
  { id: 'Zephyr', label: 'Zephyr', tone: 'Douce & posée (atmosphère)' },
];

export const STORY_STARTERS: string[] = [
  "Dans un manoir breton hérité à contrecœur, une notaire découvre un double mur contenant trente lettres datées d'après la mort de son grand-père.",
  "Un horloger à la retraite répare une montre de famille et y trouve une adresse qui le conduit au secret que sa sœur lui cache depuis vingt ans.",
  "Pendant une tempête hivernale, quatre amis réunis dans un chalet isolé reçoivent un message anonyme prouvant que l'accident d'il y a dix ans n'en était pas un.",
];
