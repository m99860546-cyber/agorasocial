import { GoogleGenAI } from '@google/genai';
import type {
  AspectRatio,
  ChannelAuditResult,
  ChapterOutline,
  CharacterSheet,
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
import { loadOptionalApiKeys } from './apiKeysStorage';
import {
  DEFAULT_GEMINI_MODEL,
  FALLBACK_GEMINI_MODELS,
  GeminiModelError,
  callGeminiWithFallback,
  extractApiErrorMessage,
  isModelNotFoundError,
} from './geminiModels';
import {
  composeCleanDescription,
  normalizeAndCompleteHashtags,
} from './publicationPackUtils';
import { countWords } from './studioExport';

export { DEFAULT_GEMINI_MODEL, FALLBACK_GEMINI_MODELS, callGeminiWithFallback };
export const CLIENT_TEXT_MODEL = DEFAULT_GEMINI_MODEL;
export const CLIENT_IMAGE_MODEL = 'gemini-3.1-flash-lite-image';
export const CLIENT_TTS_MODEL = 'gemini-3.8-flash-lite-tts';
export const API_CALL_TIMEOUT_MS = 45_000;
export const NETWORK_RETRY_COUNT = 2;
export const NETWORK_RETRY_DELAY_MS = 1_500;

export const MISSING_API_KEY_MESSAGE =
  'Ajoutez votre clé API Gemini dans Clés API / Mode BYOK pour lancer la génération.';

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
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  if (msg.includes('clé api gemini absente') || msg.includes('ajoutez votre clé api gemini')) {
    return 'missing_key';
  }
  if (msg.includes('délai dépassé') || msg.includes('timeout')) return 'timeout';
  if (msg.includes('api_key_invalid') || msg.includes('invalid api key') || msg.includes('401') || msg.includes('403') || msg.includes('permission_denied')) {
    return 'auth';
  }
  if (msg.includes('not_found') || msg.includes('404') || msg.includes('modèle') && msg.includes('introuvable')) {
    return 'model';
  }
  if (msg.includes('resource_exhausted') || msg.includes('quota') || msg.includes('429')) {
    return 'quota';
  }
  if (msg.includes('failed to fetch') || msg.includes('networkerror') || msg.includes('coupure réseau') || msg.includes('erreur réseau')) {
    return 'network';
  }
  return 'other';
}

export function resolveClientGeminiKey(): string {
  const localKeys = loadOptionalApiKeys();
  if (localKeys.gemini && localKeys.gemini.trim().length >= 20) {
    return localKeys.gemini.trim();
  }
  const viteEnv = (
    import.meta as ImportMeta & { env?: Record<string, string | undefined> }
  ).env;
  const viteKey = viteEnv?.VITE_GEMINI_API_KEY?.trim() || '';
  if (viteKey.length >= 20) {
    return viteKey;
  }
  return '';
}

export function isNetworkFetchError(err: unknown): boolean {
  if (err instanceof DOMException && err.name === 'AbortError') return false;
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('fetch failed') ||
    msg.includes('econnreset')
  );
}

export function mapGeminiClientError(err: unknown, contextModel?: string): StudioApiError {
  if (err instanceof StudioApiError) return err;

  const isModelErr = err instanceof GeminiModelError;
  const testedModel = isModelErr ? err.model : contextModel || DEFAULT_GEMINI_MODEL;
  const rawMessage = isModelErr ? err.apiMessage : extractApiErrorMessage(err);
  const lower = rawMessage.toLowerCase();
  const modelSuffix = testedModel ? ` [modèle : ${testedModel}]` : '';
  const apiDetail = rawMessage ? ` Détail API : ${rawMessage.slice(0, 240)}` : '';

  if (lower.includes('délai dépassé') || lower.includes('timed out')) {
    return new StudioApiError(`${rawMessage}${modelSuffix}`, 'timeout');
  }
  if (
    lower.includes('api_key_invalid') ||
    lower.includes('invalid api key') ||
    lower.includes('api key not valid') ||
    lower.includes('401')
  ) {
    return new StudioApiError(
      `Clé API Gemini invalide. Vérifiez votre clé dans « Clés API / Mode BYOK ».${modelSuffix}${apiDetail}`,
      'auth'
    );
  }
  if (lower.includes('permission_denied') || lower.includes('403')) {
    return new StudioApiError(
      `Accès refusé par Gemini (403). Vérifiez que votre clé API autorise ce modèle.${modelSuffix}${apiDetail}`,
      'auth'
    );
  }
  if (
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('429') ||
    lower.includes('billing')
  ) {
    return new StudioApiError(
      `Quota Gemini atteint (429). Patientez quelques instants ou utilisez une clé API avec facturation activée.${modelSuffix}${apiDetail}`,
      'quota'
    );
  }
  if (isModelNotFoundError(err) || lower.includes('not_found') || lower.includes('404')) {
    return new StudioApiError(
      `Modèle introuvable ou indisponible (404). Dernier modèle testé : ${testedModel}.${apiDetail}`,
      'model'
    );
  }
  if (isNetworkFetchError(isModelErr ? err.originalError : err)) {
    return new StudioApiError(
      `Coupure réseau (« Failed to fetch ») après ${NETWORK_RETRY_COUNT + 1} tentatives.${modelSuffix}${apiDetail}`,
      'network'
    );
  }
  return new StudioApiError(
    `Erreur Gemini (dernier modèle testé : ${testedModel}) : ${rawMessage.slice(0, 260) || 'Erreur inattendue.'}`,
    'other'
  );
}

function createAbortError(): DOMException {
  return new DOMException('Requête annulée par l’utilisateur.', 'AbortError');
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }
    const timer = window.setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(createAbortError());
    };
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function runWithTimeoutAndRetry<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  callerSignal?: AbortSignal,
  contextLabel?: string,
  modelName?: string,
  rethrow404 = false
): Promise<T> {
  let lastError: unknown;
  const maxAttempts = NETWORK_RETRY_COUNT + 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (callerSignal?.aborted) {
      throw createAbortError();
    }

    const controller = new AbortController();
    let timedOut = false;

    const onCallerAbort = () => controller.abort();
    if (callerSignal) {
      callerSignal.addEventListener('abort', onCallerAbort, { once: true });
    }

    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, API_CALL_TIMEOUT_MS);

    try {
      return await operation(controller.signal);
    } catch (err) {
      if (timedOut) {
        throw new StudioApiError(
          `Délai dépassé (> ${Math.round(API_CALL_TIMEOUT_MS / 1000)} s)${contextLabel ? ` sur ${contextLabel}` : ''}. Le service met trop de temps à répondre.`,
          'timeout'
        );
      }
      if (callerSignal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        throw createAbortError();
      }
      if (rethrow404 && isModelNotFoundError(err)) {
        throw err;
      }
      lastError = err;
      const shouldRetry = isNetworkFetchError(err) && attempt < maxAttempts;
      if (!shouldRetry) {
        throw mapGeminiClientError(err, modelName);
      }
      await sleepWithAbort(NETWORK_RETRY_DELAY_MS, callerSignal);
    } finally {
      window.clearTimeout(timeoutId);
      if (callerSignal) {
        callerSignal.removeEventListener('abort', onCallerAbort);
      }
    }
  }

  throw mapGeminiClientError(lastError, modelName);
}

async function runTextWithFallback<T>(
  operation: (model: string, signal: AbortSignal) => Promise<T>,
  callerSignal?: AbortSignal,
  contextLabel?: string
): Promise<T> {
  try {
    return await callGeminiWithFallback((model) =>
      runWithTimeoutAndRetry(
        (abortSignal) => operation(model, abortSignal),
        callerSignal,
        contextLabel,
        model,
        true
      )
    );
  } catch (err) {
    if (callerSignal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      throw err;
    }
    throw mapGeminiClientError(err);
  }
}

const WORDS_PER_MINUTE = 150;
const TARGET_WORDS_PER_CHAPTER = 400;
const ALLOWED_MOTIONS = [
  'Zoom lent avant',
  'Zoom arrière',
  'Panoramique gauche → droite',
  'Panoramique droite → gauche',
] as const;

const VISUAL_STYLE_EN: Record<VisualStyle, string> = {
  realiste:
    'cinematic photorealistic 35mm film still, natural skin textures, shallow depth of field, moody chiaroscuro lighting, rich film grain, movie color grading',
  illustration:
    'dramatic editorial digital illustration, painterly brushstrokes, rich chiaroscuro lighting, evocative atmospheric shadows, graphic novel cinematic composition',
  'semi-realiste':
    'semi-realistic cinematic concept art, refined facial proportions, atmospheric volumetric lighting, detailed textures, prestige drama visual tone',
};

const PART_NAMES_FR = [
  'Accroche et introduction',
  'Développement et montée de tension',
  'Révélation principale et retournement',
  'Conséquences et dénouement',
] as const;

const PART_NAMES_EN = [
  'Hook and introduction',
  'Development and rising tension',
  'Main revelation and twist',
  'Consequences and resolution',
] as const;

function getClientAi(apiKey: string, apiVersion?: string): GoogleGenAI {
  if (!apiKey) {
    throw new StudioApiError(MISSING_API_KEY_MESSAGE, 'missing_key');
  }
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
  });
}

function safeJsonParse<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1)) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

function cleanNarrationText(raw: string): string {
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

function normalizeForCompare(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripOpeningOverlap(previousText: string, nextText: string): string {
  if (!previousText.trim() || !nextText.trim()) return nextText.trim();
  const prevTailSentences = previousText
    .slice(-1400)
    .split(/(?<=[.!?؟。！？])\s*/u)
    .map(normalizeForCompare)
    .filter((s) => s.length >= 20);
  if (prevTailSentences.length === 0) return nextText.trim();

  const nextParagraphs = nextText.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  if (nextParagraphs.length === 0) return nextText.trim();

  const firstSentences = nextParagraphs[0]
    .split(/(?<=[.!?؟。！？])\s*/u)
    .map((s) => s.trim())
    .filter(Boolean);
  let dropCount = 0;
  for (let i = 0; i < Math.min(3, firstSentences.length); i++) {
    const norm = normalizeForCompare(firstSentences[i]);
    if (norm.length < 20) break;
    const isDuplicate = prevTailSentences.some(
      (tail) => tail === norm || tail.includes(norm) || (tail.length >= 28 && norm.includes(tail))
    );
    if (isDuplicate) dropCount++;
    else break;
  }

  if (dropCount === 0) return nextText.trim();
  const remainingFirst = firstSentences.slice(dropCount).join(' ').trim();
  const updated = remainingFirst
    ? [remainingFirst, ...nextParagraphs.slice(1)]
    : nextParagraphs.slice(1);
  return updated.join('\n\n').trim();
}

function computeClientDurationConfig(rawDuration: number, sceneCountOverride?: number) {
  const duration = Math.max(1, Math.min(240, Math.round(Number(rawDuration) || 10)));
  const targetWords = duration * WORDS_PER_MINUTE;
  const isSingleShot = duration <= 2;
  const chapterCount = isSingleShot
    ? 1
    : Math.max(2, Math.ceil(targetWords / TARGET_WORDS_PER_CHAPTER));
  const baseWords = Math.floor(targetWords / chapterCount);
  const remainder = targetWords - baseWords * chapterCount;
  const chapterWords = Array.from({ length: chapterCount }, (_, idx) =>
    idx < remainder ? baseWords + 1 : baseWords
  );
  const totalSec = duration * 60;
  const recommendedScenes =
    duration <= 5
      ? Math.max(3, Math.round(totalSec / 17.5))
      : Math.max(12, Math.round(totalSec / 25));
  const sceneCount =
    sceneCountOverride && Number.isFinite(sceneCountOverride) && sceneCountOverride >= 2
      ? Math.min(480, Math.round(sceneCountOverride))
      : recommendedScenes;
  return { duration, targetWords, sceneCount, chapterWords, isSingleShot };
}

function buildConsistentPromptClient(params: {
  basePrompt: string;
  characters: Array<{ name: string; promptAnchorEn: string }>;
  locations: Array<{ name: string; promptAnchorEn: string }>;
  characterNamesPresent: string[];
  locationName: string;
  visualStyle: VisualStyle;
  aspectRatio: AspectRatio;
}): string {
  const parts: string[] = [];
  const cleanBase = params.basePrompt.trim();
  if (cleanBase) parts.push(cleanBase);
  const lowerBase = cleanBase.toLowerCase();

  for (const rawName of params.characterNamesPresent) {
    const charObj = params.characters.find(
      (c) => c.name.toLowerCase() === rawName.trim().toLowerCase()
    );
    if (charObj && charObj.promptAnchorEn.trim()) {
      const anchor = charObj.promptAnchorEn.trim();
      if (!lowerBase.includes(anchor.slice(0, 28).toLowerCase())) {
        parts.push(`Character consistency — ${charObj.name}: ${anchor}`);
      }
    }
  }

  if (params.locationName) {
    const locObj = params.locations.find(
      (l) => l.name.toLowerCase() === params.locationName.trim().toLowerCase()
    );
    if (locObj && locObj.promptAnchorEn.trim()) {
      const anchor = locObj.promptAnchorEn.trim();
      if (!lowerBase.includes(anchor.slice(0, 28).toLowerCase())) {
        parts.push(`Location consistency — ${locObj.name}: ${anchor}`);
      }
    }
  }

  const styleClause = VISUAL_STYLE_EN[params.visualStyle];
  if (!lowerBase.includes('lighting') && !lowerBase.includes('cinematic')) {
    parts.push(styleClause);
  } else if (!lowerBase.includes(styleClause.slice(0, 18).toLowerCase())) {
    parts.push(`Style: ${styleClause}`);
  }

  parts.push(
    `Framing: ${
      params.aspectRatio === '9:16'
        ? 'vertical 9:16 portrait composition, subject centered for mobile viewing'
        : 'widescreen 16:9 cinematic composition'
    }, no text, no subtitles, no watermarks, no split screen`
  );

  return parts.join('. ').replace(/\.\./g, '.').trim();
}

export async function generateBibleDirect(
  apiKey: string,
  params: ProjectInputParams & {
    languageName?: string;
    languageBcp47?: string;
    sceneCount?: number;
  },
  signal?: AbortSignal
) {
  const ai = getClientAi(apiKey);
  const topic = params.topic.trim();
  const targetName =
    params.languageName?.trim() ||
    (params.language === 'fr'
      ? 'French (français naturel adapté à la narration orale)'
      : `${params.language} (natural spoken narration)`);
  const isFrench = params.language === 'fr';
  const cfg = computeClientDurationConfig(params.duration, params.sceneCountOverride ?? params.sceneCount);
  const totalChapters = cfg.chapterWords.length;
  const firstOutlineBatchCount = Math.min(totalChapters, 20);

  const interaction = await runTextWithFallback(
    (model, abortSignal) =>
      ai.interactions.create(
        {
          model,
          system_instruction:
            `Tu es un directeur artistique et scénariste senior spécialisé dans les vidéos narrées (courtes de 1 à 5 minutes comme très longues de 10 à 120 minutes). ` +
            `STRICT LANGUAGE RULE: Write ALL narrative fields (title, logline, hook, chapter titles/summaries/focus, character role/age/facialTraits/hairstyle/wardrobe, location description/atmosphere) EXCLUSIVELY in ${targetName}, using natural idiomatic oral storytelling phrasing. ` +
            `VISUAL PROMPT RULE: ALL promptAnchorEn fields MUST ALWAYS remain strictly in precise, concrete visual English.`,
          input:
            `Story topic: ${topic}\n` +
            `Target language: ${targetName}\n` +
            `Target duration: ${cfg.duration} minutes (~${cfg.targetWords} words total)\n` +
            `Total planned chapters: ${totalChapters}\n` +
            `Visual style (English): ${VISUAL_STYLE_EN[params.visualStyle]}\n` +
            `Format: ${params.aspectRatio}\n\n` +
            `Generate:\n` +
            `1. A gripping dramatic title.\n` +
            `2. A short 2-sentence logline.\n` +
            `3. A 15-second voice-over hook.\n` +
            `4. 3 to 4 main characters with fixed English visual anchors (promptAnchorEn).\n` +
            `5. 3 to 4 key locations with fixed English visual anchors (promptAnchorEn).\n` +
            `6. Numbered outline for chapters 1 to ${firstOutlineBatchCount} out of ${totalChapters} total chapters.` +
            (totalChapters === 1
              ? ` Chapter 1 covers the complete arc.`
              : totalChapters > firstOutlineBatchCount
                ? ` Do NOT conclude the story at chapter ${firstOutlineBatchCount}.`
                : ` Chapter ${totalChapters} delivers a complete resolution.`),
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                logline: { type: 'string' },
                hook: { type: 'string' },
                characters: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      id: { type: 'string' },
                      name: { type: 'string' },
                      role: { type: 'string' },
                      age: { type: 'string' },
                      facialTraits: { type: 'string' },
                      hairstyle: { type: 'string' },
                      wardrobe: { type: 'string' },
                      promptAnchorEn: { type: 'string' },
                    },
                    required: [
                      'id',
                      'name',
                      'role',
                      'age',
                      'facialTraits',
                      'hairstyle',
                      'wardrobe',
                      'promptAnchorEn',
                    ],
                  },
                },
                locations: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      id: { type: 'string' },
                      name: { type: 'string' },
                      description: { type: 'string' },
                      atmosphere: { type: 'string' },
                      promptAnchorEn: { type: 'string' },
                    },
                    required: ['id', 'name', 'description', 'atmosphere', 'promptAnchorEn'],
                  },
                },
                chapters: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      index: { type: 'integer' },
                      title: { type: 'string' },
                      summary: { type: 'string' },
                      focus: { type: 'string' },
                    },
                    required: ['index', 'title', 'summary', 'focus'],
                  },
                },
              },
              required: ['title', 'logline', 'hook', 'characters', 'locations', 'chapters'],
            },
          },
        },
        { signal: abortSignal }
      ),
    signal,
    'Fiches & plan numéroté'
  );

  const parsed = safeJsonParse<Record<string, unknown> | null>(interaction.output_text, null);
  if (!parsed || !Array.isArray(parsed.characters) || !Array.isArray(parsed.chapters)) {
    throw new StudioApiError(
      'La structure des fiches retournée par Gemini est incomplète. Veuillez réessayer.',
      'other'
    );
  }

  const collectedOutline: ChapterOutline[] = [];
  const rawFirst = parsed.chapters as Array<Record<string, unknown>>;
  const partNames = isFrench ? PART_NAMES_FR : PART_NAMES_EN;

  for (let idx = 0; idx < firstOutlineBatchCount; idx++) {
    const ch = rawFirst[idx] ?? {};
    const fallbackTitle =
      totalChapters === 1
        ? isFrench ? 'Récit complet' : 'Complete story'
        : totalChapters <= 4
          ? partNames[idx] || (isFrench ? `Chapitre ${idx + 1}` : `Chapter ${idx + 1}`)
          : isFrench ? `Chapitre ${idx + 1}` : `Chapter ${idx + 1}`;
    collectedOutline.push({
      index: idx + 1,
      title: String(ch.title || fallbackTitle),
      summary: String(ch.summary || ''),
      focus: String(ch.focus || ''),
      targetWords: cfg.chapterWords[idx] ?? TARGET_WORDS_PER_CHAPTER,
    });
  }

  for (let start = firstOutlineBatchCount; start < totalChapters; start += 20) {
    const end = Math.min(totalChapters, start + 20);
    const isLastBatch = end === totalChapters;
    const previousPlanDigest = collectedOutline
      .slice(-8)
      .map((c) => `${c.index}. ${c.title}: ${c.summary.slice(0, 120)}`)
      .join('\n');

    const nextOutlineRes = await runTextWithFallback(
      (model, abortSignal) =>
        ai.interactions.create(
          {
            model,
            system_instruction:
              `Continue the numbered chapter outline exclusively in ${targetName}. Ensure escalating dramatic tension, zero repetition, and exact sequential numbering.`,
            input:
              `Title: ${String(parsed.title || '')}\n` +
              `Logline: ${String(parsed.logline || '')}\n` +
              `Total chapters: ${totalChapters} (${cfg.duration} min)\n` +
              `Recent planned chapters:\n${previousPlanDigest}\n\n` +
              `Generate chapters ${start + 1} to ${end}.` +
              (isLastBatch ? ` Chapter ${totalChapters} MUST conclude the story.` : ` Do NOT conclude yet.`),
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  chapters: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        index: { type: 'integer' },
                        title: { type: 'string' },
                        summary: { type: 'string' },
                        focus: { type: 'string' },
                      },
                      required: ['index', 'title', 'summary', 'focus'],
                    },
                  },
                },
                required: ['chapters'],
              },
            },
          },
          { signal: abortSignal }
        ),
      signal,
      `Suite du plan (${start + 1}–${end})`
    );

    const nextParsed = safeJsonParse<{ chapters?: Array<Record<string, unknown>> }>(
      nextOutlineRes.output_text,
      { chapters: [] }
    );
    const rawBatch = Array.isArray(nextParsed.chapters) ? nextParsed.chapters : [];
    for (let idx = start; idx < end; idx++) {
      const ch = rawBatch[idx - start] ?? {};
      collectedOutline.push({
        index: idx + 1,
        title: String(ch.title || (isFrench ? `Chapitre ${idx + 1}` : `Chapter ${idx + 1}`)),
        summary: String(ch.summary || ''),
        focus: String(ch.focus || ''),
        targetWords: cfg.chapterWords[idx] ?? TARGET_WORDS_PER_CHAPTER,
      });
    }
  }

  return {
    title: String(parsed.title || 'Histoire sans titre'),
    logline: String(parsed.logline || ''),
    hook: String(parsed.hook || ''),
    characters: (parsed.characters as Array<Record<string, unknown>>).map((c, i) => ({
      id: String(c.id || `char-${i + 1}`),
      name: String(c.name || `Personnage ${i + 1}`),
      role: String(c.role || ''),
      age: String(c.age || ''),
      facialTraits: String(c.facialTraits || ''),
      hairstyle: String(c.hairstyle || ''),
      wardrobe: String(c.wardrobe || ''),
      promptAnchorEn: String(c.promptAnchorEn || ''),
    })),
    locations: (Array.isArray(parsed.locations) ? parsed.locations : []).map(
      (l: Record<string, unknown>, i: number) => ({
        id: String(l.id || `loc-${i + 1}`),
        name: String(l.name || `Lieu ${i + 1}`),
        description: String(l.description || ''),
        atmosphere: String(l.atmosphere || ''),
        promptAnchorEn: String(l.promptAnchorEn || ''),
      })
    ),
    chapters: collectedOutline,
    targetWords: cfg.targetWords,
    sceneCount: cfg.sceneCount,
  };
}

export async function generateScriptChapterDirect(
  apiKey: string,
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
) {
  const ai = getClientAi(apiKey);
  const targetName =
    payload.languageName?.trim() ||
    (payload.language === 'fr'
      ? 'French (français naturel adapté à la narration orale)'
      : `${payload.language} (natural spoken narration)`);
  const chapterIndex = Math.max(1, Math.min(payload.totalChapters, payload.chapter.index || 1));
  const targetWords = Math.min(900, Math.max(120, payload.chapter.targetWords || 400));
  const isFirstPart = chapterIndex === 1;
  const isFinalPart = chapterIndex === payload.totalChapters;

  const charSummary = payload.characters
    .slice(0, 6)
    .map((c) => `- ${c.name} (${c.age}, ${c.role}): ${c.wardrobe}`)
    .join('\n');
  const locSummary = payload.locations
    .slice(0, 6)
    .map((l) => `- ${l.name}: ${l.description}`)
    .join('\n');
  const planBlock =
    payload.globalPlanLines.length > 0
      ? `Global chapter plan:\n${payload.globalPlanLines.slice(0, 60).join('\n')}\n\n`
      : '';
  const summaryBlock = payload.rollingSummary
    ? `Short cumulative summary (max 5 lines — DO NOT repeat):\n${payload.rollingSummary}\n\n`
    : '';
  const langInstruction = `Write EXCLUSIVELY in ${targetName}, using natural fluid idioms suitable for spoken voice-over narration.`;

  const interaction = await runTextWithFallback(
    (model, abortSignal) =>
      ai.interactions.create(
        {
          model,
          system_instruction:
            `Tu es un narrateur d'élite pour des récits dramatiques (1 à 120 minutes). ${langInstruction} ` +
            `Écris UNIQUEMENT le texte continu lu en voix off. Aucun titre, aucun numéro de chapitre, aucun markdown (#, **), aucune didascalie, aucun crochet, aucun dialogue direct avec tirets. ` +
            `${isFinalPart ? 'Apporte une conclusion mémorable.' : "Ne conclus pas encore l'histoire."} ` +
            `Longueur visée : environ ${targetWords} mots (minimum ${Math.round(targetWords * 0.92)} mots).`,
          input:
            `Titre : ${payload.title}\nIdée : ${payload.topic}\n\n` +
            `Personnages :\n${charSummary}\n\nLieux :\n${locSummary}\n\n` +
            planBlock +
            summaryBlock +
            (payload.previousTail && !isFirstPart
              ? `Fin du bloc précédent (enchaîne sans répéter) :\n"""${payload.previousTail.slice(-1000)}"""\n\n`
              : `Début de la vidéo : accroche immédiatement l'auditeur dès les 15 premières secondes.\n\n`) +
            `Chapitre ${chapterIndex}/${payload.totalChapters} — ${payload.chapter.title}\n` +
            `Objectif : ${payload.chapter.summary}\nAngle : ${payload.chapter.focus}\n` +
            `Longueur cible : ~${targetWords} mots.`,
          store: false,
        },
        { signal: abortSignal }
      ),
    signal,
    `Script (bloc ${chapterIndex}/${payload.totalChapters})`
  );

  let text = stripOpeningOverlap(payload.previousTail, cleanNarrationText(interaction.output_text || ''));
  if (!text) {
    throw new StudioApiError(
      `Le chapitre ${chapterIndex}/${payload.totalChapters} n'a retourné aucun texte.`,
      'other'
    );
  }

  let nextRollingSummary = payload.rollingSummary;
  if (!isFinalPart && payload.totalChapters >= 2) {
    try {
      const sumRes = await runTextWithFallback(
        (model, abortSignal) =>
          ai.interactions.create(
            {
              model,
              system_instruction:
                `Merge the previous summary with the new chapter into max 5 short lines (< 500 chars) in ${targetName}.`,
              input: `Previous:\n${payload.rollingSummary || '(none)'}\n\nNew chapter:\n${text.slice(0, 2400)}`,
              store: false,
            },
            { signal: abortSignal }
          ),
        signal,
        'Résumé cumulatif'
      );
      const candidate = (sumRes.output_text || '')
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 5)
        .join('\n');
      if (candidate) nextRollingSummary = candidate.slice(0, 800);
    } catch {
      const line = `Ch.${chapterIndex}: ${payload.chapter.summary || payload.chapter.title}`.slice(0, 140);
      nextRollingSummary = [...(payload.rollingSummary ? payload.rollingSummary.split('\n') : []), line]
        .slice(-5)
        .join('\n');
    }
  }

  return {
    index: chapterIndex,
    title: payload.chapter.title,
    text,
    wordCount: countWords(text),
    rollingSummary: nextRollingSummary,
  };
}

export async function generateScenesBatchDirect(
  apiKey: string,
  payload: {
    visualStyle: VisualStyle;
    aspectRatio: AspectRatio;
    characters: CharacterSheet[];
    locations: LocationSheet[];
    batch: Array<{
      number: number;
      scriptExcerpt: string;
      timecodeStart: string;
      timecodeEnd: string;
    }>;
  },
  signal?: AbortSignal
): Promise<{ scenes: SceneCard[] }> {
  const ai = getClientAi(apiKey);
  const charListText = payload.characters
    .map((c) => `- ${c.name}: ${c.promptAnchorEn}`)
    .join('\n');
  const locListText = payload.locations
    .map((l) => `- ${l.name}: ${l.promptAnchorEn}`)
    .join('\n');
  const batchInput = payload.batch
    .map((c) => `Scene ${c.number}: "${c.scriptExcerpt.slice(0, 420)}"`)
    .join('\n');

  const interaction = await runTextWithFallback(
    (model, abortSignal) =>
      ai.interactions.create(
        {
          model,
          system_instruction:
            `You are a cinematic storyboard director preparing image prompts in ENGLISH for CapCut editing. ` +
            `Use ONLY exact character/location names from the bibles. Write imagePromptEn strictly in detailed English styled as: ${VISUAL_STYLE_EN[payload.visualStyle]}. ` +
            `For cameraMotion pick one of: "Zoom lent avant", "Zoom arrière", "Panoramique gauche → droite", "Panoramique droite → gauche".`,
          input:
            `CHARACTER BIBLE:\n${charListText}\n\nLOCATION BIBLE:\n${locListText}\n\n` +
            `ASPECT RATIO: ${payload.aspectRatio}\n\nSCENES:\n${batchInput}`,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                scenes: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      number: { type: 'integer' },
                      charactersPresent: { type: 'array', items: { type: 'string' } },
                      locationName: { type: 'string' },
                      emotion: { type: 'string' },
                      lighting: { type: 'string' },
                      framing: { type: 'string' },
                      cameraMotion: { type: 'string' },
                      imagePromptEn: { type: 'string' },
                    },
                    required: [
                      'number',
                      'charactersPresent',
                      'locationName',
                      'emotion',
                      'lighting',
                      'framing',
                      'cameraMotion',
                      'imagePromptEn',
                    ],
                  },
                },
              },
              required: ['scenes'],
            },
          },
        },
        { signal: abortSignal }
      ),
    signal,
    `Lot de scènes`
  );

  const parsed = safeJsonParse<{
    scenes?: Array<{
      number: number;
      charactersPresent: string[];
      locationName: string;
      emotion: string;
      lighting: string;
      framing: string;
      cameraMotion: string;
      imagePromptEn: string;
    }>;
  }>(interaction.output_text, { scenes: [] });

  const metaByNum = new Map<number, NonNullable<typeof parsed.scenes>[number]>();
  for (const item of parsed.scenes ?? []) {
    if (item && typeof item.number === 'number') metaByNum.set(item.number, item);
  }

  const scenes: SceneCard[] = payload.batch.map((chunk, idx) => {
    const meta = metaByNum.get(chunk.number);
    const charNames = Array.isArray(meta?.charactersPresent)
      ? meta.charactersPresent.filter((n): n is string => typeof n === 'string')
      : [];
    const locName = meta?.locationName?.trim() || payload.locations[0]?.name || '';
    const rawPrompt =
      meta?.imagePromptEn ||
      `Dramatic narrative moment illustrating: ${chunk.scriptExcerpt.slice(0, 140)}`;
    const consistentPrompt = buildConsistentPromptClient({
      basePrompt: rawPrompt,
      characters: payload.characters,
      locations: payload.locations,
      characterNamesPresent: charNames,
      locationName: locName,
      visualStyle: payload.visualStyle,
      aspectRatio: payload.aspectRatio,
    });
    const motion =
      meta?.cameraMotion && (ALLOWED_MOTIONS as readonly string[]).includes(meta.cameraMotion)
        ? meta.cameraMotion
        : ALLOWED_MOTIONS[(chunk.number - 1 + idx) % ALLOWED_MOTIONS.length];

    return {
      number: chunk.number,
      timecodeStart: chunk.timecodeStart,
      timecodeEnd: chunk.timecodeEnd,
      scriptExcerpt: chunk.scriptExcerpt,
      charactersPresent: charNames,
      locationName: locName,
      emotion: meta?.emotion || 'Tension dramatique',
      lighting: meta?.lighting || 'Éclairage contrasté cinématographique',
      framing:
        meta?.framing ||
        (payload.aspectRatio === '9:16' ? 'Plan vertical serré' : 'Plan large cinématographique'),
      cameraMotion: motion,
      imagePromptEn: consistentPrompt,
    };
  });

  return { scenes };
}

export async function generateSceneImageDirect(
  apiKey: string,
  payload: { prompt: string; aspectRatio: AspectRatio },
  signal?: AbortSignal
): Promise<{ imageUrl: string }> {
  const ai = getClientAi(apiKey);
  const interaction = await runWithTimeoutAndRetry(
    (abortSignal) =>
      ai.interactions.create(
        {
          model: CLIENT_IMAGE_MODEL,
          input: payload.prompt,
          response_format: {
            type: 'image',
            aspect_ratio: payload.aspectRatio,
          },
          store: false,
        },
        { signal: abortSignal }
      ),
    signal,
    "Génération d'image",
    CLIENT_IMAGE_MODEL
  );

  const img = interaction.output_image;
  if (!img?.data) {
    throw new StudioApiError(
      "Aucune image retournée par Gemini. Vérifiez que votre clé API autorise la génération d'images.",
      'other'
    );
  }
  return {
    imageUrl: `data:${img.mime_type || 'image/png'};base64,${img.data}`,
  };
}

export async function generateChapterVoiceoverDirect(
  apiKey: string,
  payload: {
    text: string;
    language: ScriptLanguage;
    languageName?: string;
    languageBcp47?: string;
    voice: VoiceName;
  },
  signal?: AbortSignal
): Promise<{ audioUrl: string; mimeType: string }> {
  const ai = getClientAi(apiKey, 'v1beta');
  const targetName = payload.languageName?.trim() || payload.language;
  const bcp47 = payload.languageBcp47?.trim() || 'fr-FR';

  const interaction = await runWithTimeoutAndRetry(
    (abortSignal) =>
      ai.interactions.create(
        {
          model: CLIENT_TTS_MODEL,
          input: [
            {
              type: 'text',
              text: payload.text.trim().slice(0, 5800),
              annotations: [
                {
                  type: 'speech_metadata',
                  style: `Dramatic documentary narrator speaking naturally in ${targetName}`,
                },
              ],
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [{ language: bcp47, voice: payload.voice }],
          },
          store: false,
        },
        { signal: abortSignal }
      ),
    signal,
    'Synthèse vocale',
    CLIENT_TTS_MODEL
  );

  const audio = interaction.output_audio;
  if (!audio?.data) {
    throw new StudioApiError('La synthèse vocale n’a retourné aucun audio.', 'other');
  }
  const mimeType = audio.mime_type || 'audio/wav';
  return {
    audioUrl: `data:${mimeType};base64,${audio.data}`,
    mimeType,
  };
}

export async function translateProjectDirect(
  apiKey: string,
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
) {
  const ai = getClientAi(apiKey);
  const metaRes = await runTextWithFallback(
    (model, abortSignal) =>
      ai.interactions.create(
        {
          model,
          system_instruction: `Translate faithfully into natural spoken ${payload.languageName}. Return JSON only.`,
          input: JSON.stringify({
            title: payload.title,
            logline: payload.logline,
            hook: payload.hook,
            chapterMeta: payload.chapters.map((c) => ({
              index: c.index,
              title: c.title,
              summary: c.summary,
            })),
          }),
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                logline: { type: 'string' },
                hook: { type: 'string' },
                chapterMeta: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      index: { type: 'integer' },
                      title: { type: 'string' },
                      summary: { type: 'string' },
                    },
                    required: ['index', 'title', 'summary'],
                  },
                },
              },
              required: ['title', 'logline', 'hook', 'chapterMeta'],
            },
          },
        },
        { signal: abortSignal }
      ),
    signal,
    'Traduction métadonnées'
  );

  const meta = safeJsonParse<{
    title?: string;
    logline?: string;
    hook?: string;
    chapterMeta?: Array<{ index: number; title: string; summary: string }>;
  }>(metaRes.output_text, {});

  const chapters = await Promise.all(
    payload.chapters.map(async (ch) => {
      const res = await runTextWithFallback(
        (model, abortSignal) =>
          ai.interactions.create(
            {
              model,
              system_instruction: `Translate this continuous voice-over script naturally into ${payload.languageName}. No headings, no markdown, no brackets.`,
              input: ch.text,
              store: false,
            },
            { signal: abortSignal }
          ),
        signal,
        `Traduction chapitre ${ch.index}`
      );
      const item = meta.chapterMeta?.find((m) => m.index === ch.index);
      const cleanText = cleanNarrationText(res.output_text || ch.text);
      return {
        index: ch.index,
        title: item?.title || ch.title,
        summary: item?.summary || ch.summary,
        text: cleanText,
        wordCount: countWords(cleanText),
      };
    })
  );

  let sceneExcerpts = payload.sceneExcerpts;
  if (payload.sceneExcerpts.length > 0) {
    const scRes = await runTextWithFallback(
      (model, abortSignal) =>
        ai.interactions.create(
          {
            model,
            system_instruction: `Translate each numbered excerpt into natural spoken ${payload.languageName} for .srt subtitles. Preserve exact scene numbers. JSON only.`,
            input: JSON.stringify({ excerpts: payload.sceneExcerpts }),
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  excerpts: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        number: { type: 'integer' },
                        scriptExcerpt: { type: 'string' },
                      },
                      required: ['number', 'scriptExcerpt'],
                    },
                  },
                },
                required: ['excerpts'],
              },
            },
          },
          { signal: abortSignal }
        ),
      signal,
      'Traduction sous-titres'
    );
    const parsedScenes = safeJsonParse<{
      excerpts?: Array<{ number: number; scriptExcerpt: string }>;
    }>(scRes.output_text, {});
    if (Array.isArray(parsedScenes.excerpts) && parsedScenes.excerpts.length > 0) {
      sceneExcerpts = parsedScenes.excerpts;
    }
  }

  return {
    title: meta.title || payload.title,
    logline: meta.logline || payload.logline,
    hook: meta.hook || payload.hook,
    chapters,
    sceneExcerpts,
  };
}

function parseDataUrlParts(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

export async function analyzeViralVideoDirect(
  apiKey: string,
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
  const ai = getClientAi(apiKey);
  const textPrompt =
    `Analyze the NARRATIVE STRUCTURE ONLY of this high-performing video.\n` +
    `STRICT COPYRIGHT & ORIGINALITY RULE: NEVER copy or reuse any text, names, characters, plot lines, or specific events from the source. ` +
    `Extract ONLY the abstract storytelling mechanism, then invent a 100% ORIGINAL story pitch following the exact same pacing and emotional arc.\n` +
    `Respond EXCLUSIVELY in ${payload.languageName}.\n\n` +
    `Source title: ${payload.title}\n` +
    (payload.referenceUrl ? `Reference link: ${payload.referenceUrl}\n` : '') +
    `Transcript / summary / description:\n"""${payload.transcriptOrSummary.slice(0, 9000)}"""`;

  const imgParts = payload.thumbnailDataUrl ? parseDataUrlParts(payload.thumbnailDataUrl) : null;
  const inputPayload = imgParts
    ? [
        { type: 'text' as const, text: `${textPrompt}\n\nAlso analyze the visual framing/contrast hook of the attached thumbnail image (without copying its people or text).` },
        { type: 'image' as const, data: imgParts.data, mime_type: imgParts.mimeType },
      ]
    : textPrompt;

  const interaction = await runTextWithFallback(
    (model, abortSignal) =>
      ai.interactions.create(
        {
          model,
          system_instruction:
            `You are a senior viral storytelling strategist. Extract narrative mechanics ONLY (hook 0-15s, tension escalation, turning point, scene pacing, emotional angle, optional thumbnail insight), then create a completely original story idea in ${payload.languageName}. Never copy source characters or sentences.`,
          input: inputPayload,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                hookMechanism: { type: 'string' },
                tensionEscalation: { type: 'string' },
                turningPoint: { type: 'string' },
                scenePacing: { type: 'string' },
                emotionalAngle: { type: 'string' },
                thumbnailTakeaway: { type: 'string' },
                originalStoryTitle: { type: 'string' },
                originalStoryIdea: { type: 'string' },
              },
              required: [
                'hookMechanism',
                'tensionEscalation',
                'turningPoint',
                'scenePacing',
                'emotionalAngle',
                'originalStoryTitle',
                'originalStoryIdea',
              ],
            },
          },
        },
        { signal: abortSignal }
      ),
    signal,
    'Analyse de structure virale'
  );

  const parsed = safeJsonParse<Partial<ViralVideoAnalysis>>(interaction.output_text, {});
  if (!parsed.originalStoryIdea) {
    throw new StudioApiError(
      'L’analyse structurelle retournée est incomplète. Veuillez réessayer.',
      'other'
    );
  }
  return {
    hookMechanism: String(parsed.hookMechanism || ''),
    tensionEscalation: String(parsed.tensionEscalation || ''),
    turningPoint: String(parsed.turningPoint || ''),
    scenePacing: String(parsed.scenePacing || ''),
    emotionalAngle: String(parsed.emotionalAngle || ''),
    thumbnailTakeaway: parsed.thumbnailTakeaway ? String(parsed.thumbnailTakeaway) : undefined,
    originalStoryTitle: String(parsed.originalStoryTitle || ''),
    originalStoryIdea: String(parsed.originalStoryIdea || ''),
  };
}

export async function generateThumbnailConceptsDirect(
  apiKey: string,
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
): Promise<ThumbnailConcept[]> {
  const ai = getClientAi(apiKey);
  const charAnchors = payload.characters
    .slice(0, 4)
    .map((c) => `- ${c.name} (${c.role}): ${c.promptAnchorEn}`)
    .join('\n');
  const locAnchors = payload.locations
    .slice(0, 3)
    .map((l) => `- ${l.name}: ${l.promptAnchorEn}`)
    .join('\n');

  const interaction = await runTextWithFallback(
    (model, abortSignal) =>
      ai.interactions.create(
        {
          model,
          system_instruction:
            `You are a high-CTR YouTube/TikTok thumbnail director. Create exactly 3 ultra-contrasted thumbnail concepts reusing the LOCKED character visual anchors. ` +
            `Rules: emotional close-up face, visible inciting trigger object/clue, dramatic high-contrast chiaroscuro lighting, clear negative space for giant overlay text. ` +
            `Write "overlayText" in ${payload.languageName} strictly 2 to 4 impactful words MAX. ` +
            `Write "angleLabel" in ${payload.languageName}. ` +
            `Write "promptEn" strictly in detailed ENGLISH ending with "no text, no letters, no watermark, ultra sharp dramatic lighting".`,
          input:
            `Project Title: ${payload.title}\nLogline: ${payload.logline}\nHook: ${payload.hook}\n` +
            `Format: ${payload.format} (${payload.format === '9:16' ? 'vertical 1080x1920' : 'landscape 1280x720'})\n` +
            `Visual style: ${VISUAL_STYLE_EN[payload.visualStyle]}\n\n` +
            `LOCKED CHARACTERS:\n${charAnchors || '(none)'}\n\n` +
            `KEY LOCATIONS:\n${locAnchors || '(none)'}\n\n` +
            `Generate 3 distinct dramatic concepts (e.g. Choc / Révélation, Confrontation / Secret, Preuve / Mystère).`,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                concepts: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      angleLabel: { type: 'string' },
                      overlayText: { type: 'string' },
                      promptEn: { type: 'string' },
                    },
                    required: ['angleLabel', 'overlayText', 'promptEn'],
                  },
                },
              },
              required: ['concepts'],
            },
          },
        },
        { signal: abortSignal }
      ),
    signal,
    'Concepts de miniatures'
  );

  const parsed = safeJsonParse<{
    concepts?: Array<{ angleLabel?: string; overlayText?: string; promptEn?: string }>;
  }>(interaction.output_text, { concepts: [] });

  const list = Array.isArray(parsed.concepts) ? parsed.concepts.slice(0, 3) : [];
  if (list.length === 0) {
    throw new StudioApiError(
      'Aucun concept de miniature retourné par Gemini. Veuillez réessayer.',
      'other'
    );
  }

  return list.map((item, idx) => {
    const words = String(item.overlayText || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 4)
      .join(' ');
    const basePrompt = String(item.promptEn || '').trim();
    return {
      id: `thumb-${Date.now()}-${idx + 1}`,
      angleLabel: String(item.angleLabel || `Concept ${idx + 1}`),
      format: payload.format,
      overlayText: words || 'SECRET RÉVÉLÉ',
      promptEn: basePrompt.includes('no text')
        ? basePrompt
        : `${basePrompt}, ${VISUAL_STYLE_EN[payload.visualStyle]}, dramatic high-contrast lighting, no text, no letters, no watermark`,
    };
  });
}

export async function generatePublicationPackDirect(
  apiKey: string,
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
  const ai = getClientAi(apiKey);
  const interaction = await runTextWithFallback(
    (model, abortSignal) =>
      ai.interactions.create(
        {
          model,
          system_instruction:
            `You are a YouTube & social storytelling growth strategist. Write EXCLUSIVELY in ${payload.languageName}. ` +
            `Return:\n` +
            `1. "titles": exactly 5 click-worthy, honest titles (curiosity, emotion, clear stakes, no lies).\n` +
            `2. "descriptionIntro": a structured 2-3 short paragraph description (hook + stakes + gentle call-to-action). Do NOT invent timestamps — chapters will be appended automatically.\n` +
            `3. "hashtags": exactly 12 relevant hashtags mixed across theme, narrated story format, and target language/audience (each starting with #).`,
          input:
            `Title: ${payload.title}\nDuration: ${payload.durationMinutes} min\nLogline: ${payload.logline}\nHook: ${payload.hook}\n\n` +
            `Script excerpt:\n"""${payload.scriptDigest.slice(0, 4500)}"""`,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                titles: { type: 'array', items: { type: 'string' } },
                descriptionIntro: { type: 'string' },
                hashtags: { type: 'array', items: { type: 'string' } },
              },
              required: ['titles', 'descriptionIntro', 'hashtags'],
            },
          },
        },
        { signal: abortSignal }
      ),
    signal,
    'Pack publication'
  );

  const parsed = safeJsonParse<{
    titles?: string[];
    descriptionIntro?: string;
    hashtags?: string[];
  }>(interaction.output_text, {});

  const titles = (Array.isArray(parsed.titles) ? parsed.titles : [])
    .map((s) => String(s || '').trim())
    .filter(Boolean)
    .slice(0, 5);
  const hashtags = normalizeAndCompleteHashtags(
    parsed.hashtags,
    payload.languageName
  );

  if (titles.length === 0) {
    throw new StudioApiError(
      'Le pack publication retourné par Gemini est incomplet. Veuillez réessayer.',
      'other'
    );
  }

  const intro = String(parsed.descriptionIntro || payload.logline || '').trim();
  const fullDescription = composeCleanDescription(intro, payload.chaptersBlock);

  return {
    generatedAt: new Date().toISOString(),
    titles,
    description: fullDescription,
    chaptersBlock: payload.chaptersBlock,
    hashtags,
  };
}

export async function auditChannelDirect(
  apiKey: string,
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
  const ai = getClientAi(apiKey);
  const textPrompt =
    `Perform a structured content strategy audit of this social video channel/profile.\n` +
    `STRICT ORIGINALITY RULE: NEVER copy or plagiarize existing titles, names, or storylines. ` +
    `Identify abstract patterns ONLY, then invent exactly 5 100% ORIGINAL narrated video ideas ready to produce in Studio Vidéo 10+.\n` +
    `Respond EXCLUSIVELY in ${payload.languageName}.\n\n` +
    (payload.platform ? `Platform: ${payload.platform}\n` : '') +
    (payload.channelName ? `Channel / Profile name: ${payload.channelName}\n` : '') +
    (payload.channelUrl ? `Channel URL: ${payload.channelUrl}\n` : '') +
    `Recent videos (titles, optional durations and view counts):\n"""${payload.recentVideosText.slice(0, 7000)}"""`;

  const imgParts = payload.screenshotDataUrl ? parseDataUrlParts(payload.screenshotDataUrl) : null;
  const inputPayload = imgParts
    ? [
        {
          type: 'text' as const,
          text: `${textPrompt}\n\nAlso analyze the attached screenshot of the channel grid (visual style, thumbnail contrast, recurring title framing, visible topics/durations).`,
        },
        { type: 'image' as const, data: imgParts.data, mime_type: imgParts.mimeType },
      ]
    : textPrompt;

  const interaction = await runTextWithFallback(
    (model, abortSignal) =>
      ai.interactions.create(
        {
          model,
          system_instruction:
            `You are a senior YouTube, TikTok, Instagram Reels & Facebook growth strategist. ` +
            `Deliver a crisp, actionable channel audit exclusively in ${payload.languageName} with: ` +
            `recurringThemes (3 to 5 concise themes), winningFormatAndDuration, titleAndThumbnailStyle, recommendedCadence, takeawaySummary (1–2 punchy sentences), ` +
            `and originalIdeas (EXACTLY 5 100% original narrated story concepts, each with title, pitch of 2–3 sentences, and suggestedDurationMin integer between 1 and 60).`,
          input: inputPayload,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                recurringThemes: { type: 'array', items: { type: 'string' } },
                winningFormatAndDuration: { type: 'string' },
                titleAndThumbnailStyle: { type: 'string' },
                recommendedCadence: { type: 'string' },
                takeawaySummary: { type: 'string' },
                originalIdeas: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      title: { type: 'string' },
                      pitch: { type: 'string' },
                      suggestedDurationMin: { type: 'integer' },
                    },
                    required: ['title', 'pitch', 'suggestedDurationMin'],
                  },
                },
              },
              required: [
                'recurringThemes',
                'winningFormatAndDuration',
                'titleAndThumbnailStyle',
                'recommendedCadence',
                'takeawaySummary',
                'originalIdeas',
              ],
            },
          },
        },
        { signal: abortSignal }
      ),
    signal,
    'Audit de chaîne'
  );

  const parsed = safeJsonParse<Partial<ChannelAuditResult>>(interaction.output_text, {});
  const ideas = (Array.isArray(parsed.originalIdeas) ? parsed.originalIdeas : [])
    .filter((item) => item && typeof item === 'object')
    .slice(0, 5)
    .map((item, idx) => ({
      title: String(item.title || `Idée originale ${idx + 1}`).trim(),
      pitch: String(item.pitch || '').trim(),
      suggestedDurationMin: Math.max(
        1,
        Math.min(120, Math.round(Number(item.suggestedDurationMin) || 10))
      ),
    }))
    .filter((item) => item.pitch.length > 0 || item.title.length > 0);

  if (ideas.length === 0) {
    throw new StudioApiError(
      'L’audit de chaîne retourné par Gemini est incomplet. Veuillez réessayer.',
      'other'
    );
  }

  return {
    recurringThemes: (Array.isArray(parsed.recurringThemes) ? parsed.recurringThemes : [])
      .map((s) => String(s || '').trim())
      .filter(Boolean)
      .slice(0, 6),
    winningFormatAndDuration: String(parsed.winningFormatAndDuration || '').trim(),
    titleAndThumbnailStyle: String(parsed.titleAndThumbnailStyle || '').trim(),
    recommendedCadence: String(parsed.recommendedCadence || '').trim(),
    takeawaySummary: String(parsed.takeawaySummary || '').trim(),
    originalIdeas: ideas,
  };
}
