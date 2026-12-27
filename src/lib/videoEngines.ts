import type { AspectRatio, SceneCard, StudioProject } from '../types/studio';

export type VideoEngineId =
  | 'veo-3-1'
  | 'kling-3-0'
  | 'runway-gen-4-5'
  | 'seedance-2-0'
  | 'hailuo-minimax'
  | 'luma-dream-machine'
  | 'wan-2-6'
  | 'ltx-2-3'
  | 'pixverse-v6'
  | 'pika-2-5'
  | 'sora-2';

export type ExternalKeyProvider = 'gemini' | 'fal' | 'runway' | 'openai';

export interface VideoEngineMeta {
  id: VideoEngineId;
  name: string;
  tagline: string;
  provider: ExternalKeyProvider;
  providerLabel: string;
  defaultDurationSec: number;
  minDurationSec: number;
  maxDurationSec: number;
  durationChoices: number[];
  supportsNativeAudio: boolean;
  siteUrl: string;
}

export const VIDEO_ENGINES: readonly VideoEngineMeta[] = [
  {
    id: 'veo-3-1',
    name: 'Google Veo 3.1',
    tagline: 'réalisme + audio natif',
    provider: 'gemini',
    providerLabel: 'Gemini / Vertex',
    defaultDurationSec: 8,
    minDurationSec: 4,
    maxDurationSec: 8,
    durationChoices: [4, 6, 8],
    supportsNativeAudio: true,
    siteUrl: 'https://aistudio.google.com',
  },
  {
    id: 'kling-3-0',
    name: 'Kling 3.0 / 4.5',
    tagline: 'mouvement + histoires multi-plans',
    provider: 'fal',
    providerLabel: 'fal.ai',
    defaultDurationSec: 10,
    minDurationSec: 5,
    maxDurationSec: 10,
    durationChoices: [5, 10],
    supportsNativeAudio: true,
    siteUrl: 'https://klingai.com',
  },
  {
    id: 'runway-gen-4-5',
    name: 'Runway Gen-4.5',
    tagline: 'contrôle caméra cinématographique',
    provider: 'runway',
    providerLabel: 'Runway',
    defaultDurationSec: 10,
    minDurationSec: 5,
    maxDurationSec: 10,
    durationChoices: [5, 10],
    supportsNativeAudio: false,
    siteUrl: 'https://runwayml.com',
  },
  {
    id: 'seedance-2-0',
    name: 'Seedance 2.0 / 2.6',
    tagline: 'narration + cohérence personnages',
    provider: 'fal',
    providerLabel: 'fal.ai',
    defaultDurationSec: 8,
    minDurationSec: 5,
    maxDurationSec: 10,
    durationChoices: [5, 8, 10],
    supportsNativeAudio: true,
    siteUrl: 'https://www.byteplus.com',
  },
  {
    id: 'hailuo-minimax',
    name: 'Hailuo AI / MiniMax',
    tagline: 'brouillons rapides',
    provider: 'fal',
    providerLabel: 'fal.ai',
    defaultDurationSec: 6,
    minDurationSec: 5,
    maxDurationSec: 6,
    durationChoices: [5, 6],
    supportsNativeAudio: false,
    siteUrl: 'https://hailuoai.video',
  },
  {
    id: 'luma-dream-machine',
    name: 'Luma Dream Machine',
    tagline: 'image-to-video',
    provider: 'fal',
    providerLabel: 'fal.ai',
    defaultDurationSec: 5,
    minDurationSec: 5,
    maxDurationSec: 9,
    durationChoices: [5, 9],
    supportsNativeAudio: false,
    siteUrl: 'https://lumalabs.ai/dream-machine',
  },
  {
    id: 'wan-2-6',
    name: 'Wan 2.6 / 3.0',
    tagline: 'contrôle image clé via API',
    provider: 'fal',
    providerLabel: 'fal.ai',
    defaultDurationSec: 10,
    minDurationSec: 5,
    maxDurationSec: 10,
    durationChoices: [5, 8, 10],
    supportsNativeAudio: false,
    siteUrl: 'https://wan.video',
  },
  {
    id: 'ltx-2-3',
    name: 'LTX-2.3',
    tagline: "plans plus longs jusqu'à 15-20 s",
    provider: 'fal',
    providerLabel: 'fal.ai',
    defaultDurationSec: 15,
    minDurationSec: 10,
    maxDurationSec: 20,
    durationChoices: [10, 15, 20],
    supportsNativeAudio: true,
    siteUrl: 'https://ltx.studio',
  },
  {
    id: 'pixverse-v6',
    name: 'PixVerse V6 / V7',
    tagline: 'clips courts + audio',
    provider: 'fal',
    providerLabel: 'fal.ai',
    defaultDurationSec: 5,
    minDurationSec: 5,
    maxDurationSec: 8,
    durationChoices: [5, 8],
    supportsNativeAudio: true,
    siteUrl: 'https://app.pixverse.ai',
  },
  {
    id: 'pika-2-5',
    name: 'Pika 2.5',
    tagline: 'format court dynamique',
    provider: 'fal',
    providerLabel: 'fal.ai',
    defaultDurationSec: 5,
    minDurationSec: 3,
    maxDurationSec: 5,
    durationChoices: [3, 5],
    supportsNativeAudio: true,
    siteUrl: 'https://pika.art',
  },
  {
    id: 'sora-2',
    name: 'OpenAI Sora 2',
    tagline: 'ambiance cinématographique',
    provider: 'openai',
    providerLabel: 'OpenAI',
    defaultDurationSec: 10,
    minDurationSec: 5,
    maxDurationSec: 15,
    durationChoices: [5, 10, 15],
    supportsNativeAudio: true,
    siteUrl: 'https://sora.com',
  },
];

export const DEFAULT_VIDEO_ENGINE_ID: VideoEngineId = 'veo-3-1';

export function getVideoEngine(id?: string): VideoEngineMeta {
  return VIDEO_ENGINES.find((e) => e.id === id) ?? VIDEO_ENGINES[0];
}

function mapCameraMotionToEn(motionFr: string): {
  phrase: string;
  runwayTag: string;
} {
  const lower = (motionFr || '').toLowerCase();
  if (lower.includes('arrière') || lower.includes('arriere')) {
    return {
      phrase: 'slow steady dolly-out / pull-back camera revealing the surrounding environment',
      runwayTag: 'Camera: smooth dolly out, gentle pull-back, speed 2/10',
    };
  }
  if (lower.includes('gauche → droite') || lower.includes('gauche -> droite')) {
    return {
      phrase: 'smooth horizontal tracking pan from left to right across the scene',
      runwayTag: 'Camera: slow horizontal pan left-to-right, gimbal stabilized, speed 2/10',
    };
  }
  if (lower.includes('droite → gauche') || lower.includes('droite -> gauche')) {
    return {
      phrase: 'smooth horizontal tracking pan from right to left across the scene',
      runwayTag: 'Camera: slow horizontal pan right-to-left, gimbal stabilized, speed 2/10',
    };
  }
  return {
    phrase: 'slow subtle push-in / dolly-in camera focusing on facial emotion and atmosphere',
    runwayTag: 'Camera: slow dolly in, locked focus, gimbal stabilized, speed 2/10',
  };
}

function formatRatioClause(aspectRatio: AspectRatio): string {
  return aspectRatio === '9:16'
    ? '9:16 vertical portrait framing, mobile-safe center composition'
    : '16:9 widescreen cinematic framing';
}

function buildAudioClause(engine: VideoEngineMeta, nativeAudioEnabled: boolean): string {
  if (!engine.supportsNativeAudio) {
    return 'Silent visual track intended for external voice-over narration; no speaking, no lip movement';
  }
  if (nativeAudioEnabled) {
    return 'Audio: subtle realistic ambient soundscape and soft foley matching the environment only. No spoken dialogue, no narration, no lip-sync';
  }
  return 'Audio: OFF / muted (visual track only for external voice-over narration). No dialogue, no speech, no lip-sync';
}

export function buildOptimizedVideoPrompt(params: {
  scene: SceneCard;
  aspectRatio: AspectRatio;
  engineId: VideoEngineId;
  clipDurationSec?: number;
  nativeAudioEnabled?: boolean;
}): string {
  const { scene, aspectRatio, engineId } = params;
  const engine = getVideoEngine(engineId);
  const durationSec = Math.min(
    engine.maxDurationSec,
    Math.max(engine.minDurationSec, params.clipDurationSec ?? engine.defaultDurationSec)
  );
  const audioOn = engine.supportsNativeAudio ? Boolean(params.nativeAudioEnabled) : false;

  const cam = mapCameraMotionToEn(scene.cameraMotion);
  const ratioClause = formatRatioClause(aspectRatio);
  const audioClause = buildAudioClause(engine, audioOn);
  const basePrompt = scene.imagePromptEn
    .replace(/Framing:\s*[^.]+\./gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.$/, '');

  const commonNoArtifacts =
    'natural micro-expressions, consistent face and wardrobe throughout the entire shot, zero lip-sync, no text overlays, no subtitles, no watermarks';

  switch (engine.id) {
    case 'veo-3-1':
      return `${basePrompt}. Live-action video (${durationSec}s, ${aspectRatio}). Shot & lens: realistic 35mm cinema lens, ${cam.phrase}. ${audioClause}. ${commonNoArtifacts}.`;

    case 'kling-3-0':
      return `[Kling ${durationSec}s | ${aspectRatio}] Scene continuity: ${basePrompt}. Motion plan: smooth realistic body and cloth physics, ${cam.phrase}, dramatic multi-shot pacing with seamless end-frame hold. ${audioClause}. ${commonNoArtifacts}.`;

    case 'runway-gen-4-5':
      return `${cam.runwayTag}. Duration: ${durationSec}s. Aspect ratio: ${ratioClause}. Visual direction: ${basePrompt}. Lighting & physics: steady cinematic exposure, organic background motion. ${audioClause}. ${commonNoArtifacts}.`;

    case 'seedance-2-0':
      return `[Character lock & narrative continuity | ${durationSec}s | ${aspectRatio}] ${basePrompt}. Keep exact facial identity, hair, and outfit unchanged from start to end frame. Storytelling motion: ${cam.phrase}, quiet emotional acting without speaking. ${audioClause}. ${commonNoArtifacts}.`;

    case 'hailuo-minimax':
      return `${basePrompt}. Fast draft video (${durationSec}s, ${aspectRatio}). Action: clear readable subject motion, ${cam.phrase}. ${audioClause}. ${commonNoArtifacts}.`;

    case 'luma-dream-machine':
      return `[Image-to-Video | ${durationSec}s | ${aspectRatio}] Animate starting keyframe smoothly: ${basePrompt}. Gentle parallax depth, subtle environmental motion (dust, air, soft light shift), ${cam.phrase}. ${audioClause}. ${commonNoArtifacts}.`;

    case 'wan-2-6':
      return `[Start/End Keyframe Control | ${durationSec}s | ${aspectRatio}] ${basePrompt}. Maintain strict temporal stability between start and end keyframes, minimal warping, ${cam.phrase}. ${audioClause}. ${commonNoArtifacts}.`;

    case 'ltx-2-3':
      return `[Extended Single-Take ${durationSec}s | ${aspectRatio}] ${basePrompt}. Beat progression: (0-${Math.round(durationSec * 0.3)}s) establish mood and subject framing; (${Math.round(durationSec * 0.3)}-${Math.round(durationSec * 0.75)}s) gradual emotional shift with ${cam.phrase}; (${Math.round(durationSec * 0.75)}-${durationSec}s) hold still on atmospheric tension. ${audioClause}. ${commonNoArtifacts}.`;

    case 'pixverse-v6':
      return `[Short Dramatic Clip ${durationSec}s | ${aspectRatio}] ${basePrompt}. Strong cinematic contrast, dynamic atmospheric particle movement, ${cam.phrase}. ${audioClause}. ${commonNoArtifacts}.`;

    case 'pika-2-5':
      return `[Dynamic Short Format ${durationSec}s | ${aspectRatio}] ${basePrompt}. Crisp energetic framing, focused subject motion, ${cam.phrase}. ${audioClause}. ${commonNoArtifacts}.`;

    case 'sora-2':
      return `A ${durationSec}-second atmospheric ${aspectRatio} cinema shot. ${basePrompt}. Shot slowly and deliberately with ${cam.phrase}, authentic film grain, tactile shadows, unhurried dramatic pacing. ${audioClause}. ${commonNoArtifacts}.`;

    default:
      return `${basePrompt}. ${durationSec}s, ${ratioClause}. ${cam.phrase}. ${audioClause}. ${commonNoArtifacts}.`;
  }
}

export function getDefaultEngineForProject(project: StudioProject): VideoEngineId {
  return project.videoEngineId ?? DEFAULT_VIDEO_ENGINE_ID;
}
