import type {
  AspectRatio,
  BoostSceneResponse,
  ChannelAuditResult,
  ChapterOutline,
  CharacterSheet,
  DurationMinutes,
  LocationSheet,
  NarrativeTone,
  ProjectInputParams,
  PublicationPack,
  SceneCard,
  ScriptLanguage,
  ThumbnailConcept,
  TikTokAnalysisResult,
  TikTokMetadata,
  ViralVideoAnalysis,
  VisualStyle,
  VoiceName,
} from '../types/studio';
import { loadOptionalApiKeys } from './apiKeysStorage';
import {
  DEFAULT_GEMINI_MODEL,
  FALLBACK_GEMINI_MODELS,
  callGeminiWithFallback,
  cleanGeminiApiKey,
  extractApiErrorMessage,
  extractHttpStatusCode,
} from './geminiModels';

const BIBLE_TIMEOUT_MS = 90_000;

export const API_CALL_TIMEOUT_MS = 90_000;
export const CLIENT_TEXT_MODEL = DEFAULT_GEMINI_MODEL;

export const MISSING_API_KEY_MESSAGE =
  'Clé API Gemini absente ou invalide. Ouvrez la section « Clés » (icône de clé dorée) et collez votre clé API Gemini avant de lancer la génération.';

export type StudioErrorCode =
  | 'missing_key'
  | 'auth'
  | 'model'
  | 'quota'
  | 'timeout'
  | 'network'
  | 'other';

export class StudioApiError extends Error {
  code: StudioErrorCode;
  constructor(message: string, code: StudioErrorCode) {
    super(message);
    this.name = 'StudioApiError';
    this.code = code;
  }
}

export function isMissingApiKeyError(err: unknown): boolean {
  return err instanceof StudioApiError && err.code === 'missing_key';
}

export function getErrorCode(err: unknown): StudioErrorCode {
  if (err instanceof StudioApiError) return err.code;
  return 'other';
}

/**
 * Returns the optional user-entered BYOK Gemini key from localStorage so it can
 * be forwarded to our server endpoint via the `x-byok-gemini-key` header.
 * All Gemini SDK calls execute strictly server-side in `server.ts`.
 */
export function resolveClientGeminiKey(): string {
  try {
    const key = cleanGeminiApiKey(loadOptionalApiKeys().gemini);
    return key.length >= 20 ? key : '';
  } catch {
    return '';
  }
}

export {
  DEFAULT_GEMINI_MODEL,
  FALLBACK_GEMINI_MODELS,
  callGeminiWithFallback,
};

function mapServerError(err: unknown, status?: number): StudioApiError {
  if (err instanceof StudioApiError) return err;
  const rawMessage = extractApiErrorMessage(err);
  const statusCode = status ?? extractHttpStatusCode(err);
  const lower = rawMessage.toLowerCase();

  if (statusCode === 400 && lower.includes('clé api gemini absente')) {
    return new StudioApiError(rawMessage || MISSING_API_KEY_MESSAGE, 'missing_key');
  }
  if (
    statusCode === 401 ||
    statusCode === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('invalid api key') ||
    lower.includes('permission_denied')
  ) {
    return new StudioApiError(rawMessage || MISSING_API_KEY_MESSAGE, 'auth');
  }
  if (
    statusCode === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('billing')
  ) {
    return new StudioApiError(rawMessage || 'Quota Gemini atteint.', 'quota');
  }
  if (statusCode === 404 || lower.includes('not_found') || lower.includes('introuvable')) {
    return new StudioApiError(rawMessage || 'Modèle Gemini introuvable.', 'model');
  }
  if (lower.includes('délai') || lower.includes('timeout') || lower.includes('aborted')) {
    return new StudioApiError(rawMessage || 'Délai dépassé lors de la requête serveur.', 'timeout');
  }
  if (lower.includes('failed to fetch') || lower.includes('network') || lower.includes('coupure réseau')) {
    return new StudioApiError(rawMessage || 'Coupure réseau lors de la communication avec le serveur.', 'network');
  }
  return new StudioApiError(
    rawMessage || 'Une erreur est survenue lors de la communication avec le serveur.',
    'other'
  );
}

async function runWithTimeoutAndRetry<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  externalSignal?: AbortSignal,
  label?: string,
  timeoutMs: number = API_CALL_TIMEOUT_MS,
  maxAttempts: number = 2
): Promise<T> {
  let lastError: unknown;
  const startedAt = Date.now();

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (externalSignal?.aborted) {
      throw new DOMException('Opération annulée.', 'AbortError');
    }

    const controller = new AbortController();
    let timedOut = false;
    const timeoutId = globalThis.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    const onExternalAbort = () => controller.abort();
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const result = await operation(controller.signal);
      return result;
    } catch (err) {
      if (externalSignal?.aborted) {
        throw err;
      }
      const elapsedSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
      if (timedOut) {
        lastError = new StudioApiError(
          `Délai dépassé (${elapsedSec} s / ${Math.round(timeoutMs / 1000)} s max) sur ${label || 'la requête'}.`,
          'timeout'
        );
        throw lastError;
      } else {
        lastError = err;
      }

      if (lastError instanceof StudioApiError && ['missing_key', 'auth', 'quota', 'model'].includes(lastError.code)) {
        throw lastError;
      }
      if (attempt < maxAttempts) {
        await new Promise((r) => globalThis.setTimeout(r, 900 * attempt));
        continue;
      }
    } finally {
      globalThis.clearTimeout(timeoutId);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  }

  throw mapServerError(lastError);
}

export interface BibleResponse {
  title: string;
  logline: string;
  hook: string;
  characters: CharacterSheet[];
  locations: LocationSheet[];
  chapters: ChapterOutline[];
  targetWords: number;
  sceneCount: number;
  modelUsed?: string;
  elapsedSeconds?: number;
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
  const timeoutId = globalThis.setTimeout(() => controller.abort(), 4_000);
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
    globalThis.clearTimeout(timeoutId);
  }
}

async function postJson<T>(
  url: string,
  body: unknown,
  signal?: AbortSignal,
  opts?: { timeoutMs?: number; maxAttempts?: number; label?: string }
): Promise<T> {
  const byokKey = resolveClientGeminiKey();
  if (!byokKey) {
    const hasServerKey = await checkServerHasGeminiKey();
    if (!hasServerKey) {
      throw new StudioApiError(MISSING_API_KEY_MESSAGE, 'missing_key');
    }
  }

  return runWithTimeoutAndRetry<T>(
    async (attemptSignal) => {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (byokKey) {
        headers['x-byok-gemini-key'] = byokKey;
      }

      const response = await fetch(url, {
        method: 'POST',
        headers,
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
        throw mapServerError(new Error(serverMsg), response.status);
      }

      return payload as T;
    },
    signal,
    opts?.label || url,
    opts?.timeoutMs ?? API_CALL_TIMEOUT_MS,
    opts?.maxAttempts ?? 2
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
  const byokKey = resolveClientGeminiKey();
  if (byokKey) {
    try {
      const { DirectBibleError, generateBibleDirectByok } = await import('./bibleDirectClient');
      try {
        return await generateBibleDirectByok(byokKey, params, signal);
      } catch (err) {
        if (err instanceof DirectBibleError) {
          throw new StudioApiError(err.message, err.code);
        }
        throw mapServerError(err);
      }
    } catch (err) {
      if (err instanceof StudioApiError) throw err;
      throw mapServerError(err);
    }
  }

  return postJson<BibleResponse>('/api/studio/bible', params, signal, {
    timeoutMs: BIBLE_TIMEOUT_MS,
    maxAttempts: 1,
    label: "l'étape 1/3 (gemini-3.5-flash-lite → gemini-3.8-flash)",
  });
}

export async function generateScriptChapter(
  payload: {
    title: string;
    topic: string;
    language: ScriptLanguage;
    languageName?: string;
    languageBcp47?: string;
    tone?: NarrativeTone;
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
  return postJson<ScenesResponse>('/api/studio/scenes', payload, signal);
}

export async function generateSceneImage(
  payload: { prompt: string; aspectRatio: AspectRatio },
  signal?: AbortSignal
): Promise<{ imageUrl: string }> {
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
  return postJson<ChannelAuditResult>('/api/studio/audit-channel', payload, signal);
}

export async function fetchTikTokMetadata(url: string): Promise<{
  ok: boolean;
  httpStatus?: number;
  reason?: string;
  metadata: TikTokMetadata | null;
}> {
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), 14_000);
  try {
    const response = await fetch(`/api/tiktok/resolve?url=${encodeURIComponent(url.trim())}`, {
      method: 'GET',
      signal: controller.signal,
    });
    type TikTokResolveResponse = {
      ok?: boolean;
      httpStatus?: number;
      reason?: string;
      metadata?: TikTokMetadata | null;
      canonicalUrl?: string;
      title?: string;
      authorName?: string;
      authorUrl?: string;
      thumbnailUrl?: string;
      hashtags?: string[];
    };
    let data: TikTokResolveResponse | null = null;
    let rawText = '';
    try {
      rawText = await response.text();
      data = rawText ? (JSON.parse(rawText) as TikTokResolveResponse) : null;
    } catch {
      data = null;
    }

    const meta: TikTokMetadata | null =
      data?.metadata ??
      (data?.ok && (data.title || data.authorName || data.thumbnailUrl)
        ? {
            url: data.canonicalUrl || url.trim(),
            canonicalUrl: data.canonicalUrl,
            title: data.title || '',
            authorName: data.authorName || '',
            authorUrl: data.authorUrl,
            thumbnailUrl: data.thumbnailUrl,
            hashtags: Array.isArray(data.hashtags) ? data.hashtags : [],
          }
        : null);

    const exactHttpStatus =
      typeof data?.httpStatus === 'number'
        ? data.httpStatus
        : !response.ok
          ? response.status
          : undefined;
    const rawReason =
      typeof data?.reason === 'string' && data.reason.trim()
        ? data.reason.trim()
        : !response.ok
          ? `HTTP ${response.status}${rawText.trim() ? ` — ${rawText.trim().slice(0, 180)}` : ''}`
          : undefined;

    return {
      ok: Boolean(data?.ok && meta),
      httpStatus: exactHttpStatus,
      reason: rawReason,
      metadata: meta,
    };
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? 'Délai dépassé (14 s) sur /api/tiktok/resolve'
        : err instanceof Error && err.message.trim()
          ? err.message.trim()
          : String(err || 'Erreur réseau');
    return {
      ok: false,
      reason: msg,
      metadata: null,
    };
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}

export async function analyzeTikTokVideo(
  payload: {
    url?: string;
    metadata?: TikTokMetadata | null;
    transcriptOrSummary?: string;
    mediaDataUrl?: string;
    languageName: string;
  },
  signal?: AbortSignal
): Promise<TikTokAnalysisResult> {
  return postJson<TikTokAnalysisResult>('/api/studio/analyze-tiktok', payload, signal);
}

export async function boostScene(
  payload: {
    scene: Pick<
      SceneCard,
      'number' | 'scriptExcerpt' | 'emotion' | 'framing' | 'cameraMotion' | 'action' | 'musicMood' | 'soundEffects'
    >;
    languageName: string;
    goal?: 'shorten' | 'tension' | 'both';
  },
  signal?: AbortSignal
): Promise<BoostSceneResponse> {
  return postJson<BoostSceneResponse>('/api/studio/boost-scene', payload, signal);
}

