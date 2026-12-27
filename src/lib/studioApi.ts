import type {
  AspectRatio,
  ChannelAuditResult,
  ChapterOutline,
  CharacterSheet,
  DurationMinutes,
  LocationSheet,
  ProjectInputParams,
  PublicationPack,
  SceneCard,
  ScriptLanguage,
  ThumbnailConcept,
  ViralVideoAnalysis,
  VisualStyle,
  VoiceName,
} from '../types/studio';
import {
  DEFAULT_GEMINI_MODEL,
  FALLBACK_GEMINI_MODELS,
  callGeminiWithFallback,
} from './geminiModels';
import {
  API_CALL_TIMEOUT_MS,
  CLIENT_TEXT_MODEL,
  MISSING_API_KEY_MESSAGE,
  StudioApiError,
  analyzeViralVideoDirect,
  auditChannelDirect,
  generateBibleDirect,
  generateChapterVoiceoverDirect,
  generatePublicationPackDirect,
  generateSceneImageDirect,
  generateScenesBatchDirect,
  generateScriptChapterDirect,
  generateThumbnailConceptsDirect,
  getErrorCode,
  isMissingApiKeyError,
  mapGeminiClientError,
  resolveClientGeminiKey,
  runWithTimeoutAndRetry,
  translateProjectDirect,
} from './studioClientAi';

export {
  API_CALL_TIMEOUT_MS,
  CLIENT_TEXT_MODEL,
  DEFAULT_GEMINI_MODEL,
  FALLBACK_GEMINI_MODELS,
  MISSING_API_KEY_MESSAGE,
  StudioApiError,
  callGeminiWithFallback,
  getErrorCode,
  isMissingApiKeyError,
  resolveClientGeminiKey,
};

export interface BibleResponse {
  title: string;
  logline: string;
  hook: string;
  characters: CharacterSheet[];
  locations: LocationSheet[];
  chapters: ChapterOutline[];
  targetWords: number;
  sceneCount: number;
}

export interface ChapterResponse {
  index: number;
  title: string;
  text: string;
  wordCount: number;
  rollingSummary: string;
}

export interface ScenesResponse {
  scenes: SceneCard[];
  totalDuration: string;
}

export interface SceneBatchInputItem {
  number: number;
  scriptExcerpt: string;
  timecodeStart: string;
  timecodeEnd: string;
}

export interface TranslateProjectResponse {
  title: string;
  logline: string;
  hook: string;
  chapters: Array<{ index: number; title: string; summary: string; text: string; wordCount: number }>;
  sceneExcerpts: Array<{ number: number; scriptExcerpt: string }>;
}

let cachedServerHealth: { checkedAt: number; hasGeminiKey: boolean } | null = null;

async function checkServerHasGeminiKey(): Promise<boolean> {
  if (cachedServerHealth && Date.now() - cachedServerHealth.checkedAt < 15_000) {
    return cachedServerHealth.hasGeminiKey;
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 4_000);
  try {
    const res = await fetch('/api/studio/health', {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) {
      cachedServerHealth = { checkedAt: Date.now(), hasGeminiKey: false };
      return false;
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      cachedServerHealth = { checkedAt: Date.now(), hasGeminiKey: false };
      return false;
    }
    const data = (await res.json()) as { ok?: boolean; hasGeminiKey?: boolean };
    const available = Boolean(data?.ok && data?.hasGeminiKey);
    cachedServerHealth = { checkedAt: Date.now(), hasGeminiKey: available };
    return available;
  } catch {
    cachedServerHealth = { checkedAt: Date.now(), hasGeminiKey: false };
    return false;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

async function postJson<T>(url: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const hasServerKey = await checkServerHasGeminiKey();
  if (!hasServerKey) {
    throw new StudioApiError(MISSING_API_KEY_MESSAGE, 'missing_key');
  }

  return runWithTimeoutAndRetry<T>(
    async (attemptSignal) => {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: attemptSignal,
      });

      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }

      if (!response.ok) {
        const serverMsg =
          payload &&
          typeof payload === 'object' &&
          'error' in payload &&
          typeof (payload as { error: unknown }).error === 'string'
            ? (payload as { error: string }).error
            : `Erreur serveur (${response.status}) sur ${url}.`;
        throw mapGeminiClientError(new Error(serverMsg), CLIENT_TEXT_MODEL);
      }

      return payload as T;
    },
    signal,
    url,
    CLIENT_TEXT_MODEL
  );
}

export async function generateBible(
  params: ProjectInputParams & {
    languageName?: string;
    languageBcp47?: string;
    sceneCount?: number;
  },
  signal?: AbortSignal
): Promise<BibleResponse> {
  const clientKey = resolveClientGeminiKey();
  if (clientKey) {
    return generateBibleDirect(clientKey, params, signal);
  }
  return postJson<BibleResponse>('/api/studio/bible', params, signal);
}

export async function generateScriptChapter(
  payload: {
    title: string;
    topic: string;
    language: ScriptLanguage;
    languageName?: string;
    languageBcp47?: string;
    chapter: ChapterOutline;
    totalChapters: number;
    globalPlanLines: string[];
    characters: CharacterSheet[];
    locations: LocationSheet[];
    previousTail: string;
    rollingSummary: string;
  },
  signal?: AbortSignal
): Promise<ChapterResponse> {
  const clientKey = resolveClientGeminiKey();
  if (clientKey) {
    return generateScriptChapterDirect(clientKey, payload, signal);
  }
  return postJson<ChapterResponse>('/api/studio/script-chapter', payload, signal);
}

export async function generateScenesBatch(
  payload: {
    visualStyle: VisualStyle;
    aspectRatio: AspectRatio;
    characters: CharacterSheet[];
    locations: LocationSheet[];
    batch: SceneBatchInputItem[];
  },
  signal?: AbortSignal
): Promise<{ scenes: SceneCard[] }> {
  const clientKey = resolveClientGeminiKey();
  if (clientKey) {
    return generateScenesBatchDirect(clientKey, payload, signal);
  }
  return postJson<{ scenes: SceneCard[] }>('/api/studio/scenes-batch', payload, signal);
}

export async function generateScenesBreakdown(
  payload: {
    duration: DurationMinutes;
    visualStyle: VisualStyle;
    aspectRatio: AspectRatio;
    sceneCount: number;
    chapters: Array<{ index: number; title: string; text: string }>;
    characters: CharacterSheet[];
    locations: LocationSheet[];
  },
  signal?: AbortSignal
): Promise<ScenesResponse> {
  const clientKey = resolveClientGeminiKey();
  if (clientKey) {
    throw new StudioApiError(
      'Utilisez le découpage par lots de scènes en mode client direct.',
      'other'
    );
  }
  return postJson<ScenesResponse>('/api/studio/scenes', payload, signal);
}

export async function generateSceneImage(
  payload: { prompt: string; aspectRatio: AspectRatio },
  signal?: AbortSignal
): Promise<{ imageUrl: string }> {
  const clientKey = resolveClientGeminiKey();
  if (clientKey) {
    return generateSceneImageDirect(clientKey, payload, signal);
  }
  return postJson<{ imageUrl: string }>('/api/studio/generate-image', payload, signal);
}

export async function generateChapterVoiceover(
  payload: {
    text: string;
    language: ScriptLanguage;
    languageName?: string;
    languageBcp47?: string;
    voice: VoiceName;
  },
  signal?: AbortSignal
): Promise<{ audioUrl: string; mimeType: string }> {
  const clientKey = resolveClientGeminiKey();
  if (clientKey) {
    return generateChapterVoiceoverDirect(clientKey, payload, signal);
  }
  return postJson<{ audioUrl: string; mimeType: string }>('/api/studio/voiceover', payload, signal);
}

export async function translateProject(
  payload: {
    language: ScriptLanguage;
    languageName: string;
    languageBcp47: string;
    title: string;
    logline: string;
    hook: string;
    chapters: Array<{ index: number; title: string; summary: string; text: string }>;
    sceneExcerpts: Array<{ number: number; scriptExcerpt: string }>;
  },
  signal?: AbortSignal
): Promise<TranslateProjectResponse> {
  const clientKey = resolveClientGeminiKey();
  if (clientKey) {
    return translateProjectDirect(clientKey, payload, signal);
  }
  return postJson<TranslateProjectResponse>('/api/studio/translate-project', payload, signal);
}

export async function analyzeViralVideo(
  payload: {
    title: string;
    referenceUrl?: string;
    transcriptOrSummary: string;
    thumbnailDataUrl?: string;
    language: ScriptLanguage;
    languageName: string;
  },
  signal?: AbortSignal
): Promise<ViralVideoAnalysis> {
  const clientKey = resolveClientGeminiKey();
  if (clientKey) {
    return analyzeViralVideoDirect(clientKey, payload, signal);
  }
  return postJson<ViralVideoAnalysis>('/api/studio/analyze-viral', payload, signal);
}

export async function generateThumbnailConcepts(
  payload: {
    title: string;
    logline: string;
    hook: string;
    format: AspectRatio;
    visualStyle: VisualStyle;
    languageName: string;
    characters: CharacterSheet[];
    locations: LocationSheet[];
  },
  signal?: AbortSignal
): Promise<{ concepts: ThumbnailConcept[] }> {
  const clientKey = resolveClientGeminiKey();
  if (clientKey) {
    const concepts = await generateThumbnailConceptsDirect(clientKey, payload, signal);
    return { concepts };
  }
  return postJson<{ concepts: ThumbnailConcept[] }>(
    '/api/studio/thumbnail-concepts',
    payload,
    signal
  );
}

export async function generatePublicationPack(
  payload: {
    title: string;
    logline: string;
    hook: string;
    chaptersBlock: string;
    scriptDigest: string;
    languageName: string;
    durationMinutes: number;
  },
  signal?: AbortSignal
): Promise<PublicationPack> {
  const clientKey = resolveClientGeminiKey();
  if (clientKey) {
    return generatePublicationPackDirect(clientKey, payload, signal);
  }
  return postJson<PublicationPack>('/api/studio/publication-pack', payload, signal);
}

export async function auditChannel(
  payload: {
    channelUrl?: string;
    channelName?: string;
    platform?: string;
    recentVideosText: string;
    screenshotDataUrl?: string;
    language: ScriptLanguage;
    languageName: string;
  },
  signal?: AbortSignal
): Promise<ChannelAuditResult> {
  const clientKey = resolveClientGeminiKey();
  if (clientKey) {
    return auditChannelDirect(clientKey, payload, signal);
  }
  return postJson<ChannelAuditResult>('/api/studio/audit-channel', payload, signal);
}
