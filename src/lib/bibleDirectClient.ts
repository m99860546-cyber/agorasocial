import { GoogleGenAI } from '@google/genai';
import {
  NARRATIVE_TONE_LABELS,
  STYLE_LABELS,
  computeDurationMetrics,
  type ChapterOutline,
  type CharacterSheet,
  type LocationSheet,
  type NarrativeTone,
  type ProjectInputParams,
  type VisualStyle,
} from '../types/studio';
import {
  extractApiErrorMessage,
  extractHttpStatusCode,
  isModelNotFoundError,
} from './geminiModels';

export const BIBLE_FAST_MODELS: ReadonlyArray<string> = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
];

export const BIBLE_TIMEOUT_MS = 90_000;

export interface DirectBibleResult {
  title: string;
  logline: string;
  hook: string;
  characters: CharacterSheet[];
  locations: LocationSheet[];
  chapters: ChapterOutline[];
  targetWords: number;
  sceneCount: number;
  modelUsed: string;
  elapsedSeconds: number;
}

const PART_NAMES_FR = [
  'Ouverture et accroche',
  'Montée de la tension',
  'Révélation et tournant',
  'Résolution finale',
];

const PART_NAMES_EN = [
  'Opening hook',
  'Rising tension',
  'Revelation and turning point',
  'Final resolution',
];

function safeJsonParse<T>(raw: string | undefined | null, fallback: T): T {
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  const candidates = [trimmed];
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) candidates.unshift(fenceMatch[1].trim());
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }
  for (const c of candidates) {
    try {
      return JSON.parse(c) as T;
    } catch {
      // try next candidate
    }
  }
  return fallback;
}

function isThinkingConfigUnsupported(err: unknown): boolean {
  const code = extractHttpStatusCode(err);
  const msg = extractApiErrorMessage(err).toLowerCase();
  if (code !== 400 && !msg.includes('invalid') && !msg.includes('unknown')) return false;
  return (
    msg.includes('thinking') ||
    msg.includes('thinkingconfig') ||
    msg.includes('thinking_config') ||
    msg.includes('thinkingbudget') ||
    msg.includes('thinking_budget')
  );
}

function isTimeoutOrAbortError(err: unknown, timedOut: boolean): boolean {
  if (timedOut) return true;
  const msg = extractApiErrorMessage(err).toLowerCase();
  return msg.includes('aborted') || msg.includes('timeout') || msg.includes('deadline');
}

function buildCompactBibleSchema() {
  return {
    type: 'object',
    properties: {
      title: { type: 'string' },
      logline: { type: 'string' },
      hook: { type: 'string' },
      characters: {
        type: 'array',
        maxItems: 4,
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
            accessories: { type: 'string' },
            promptAnchorEn: { type: 'string' },
          },
          required: ['name', 'role', 'age', 'facialTraits', 'wardrobe', 'promptAnchorEn'],
        },
      },
      locations: {
        type: 'array',
        maxItems: 3,
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            name: { type: 'string' },
            description: { type: 'string' },
            colorPalette: { type: 'string' },
            lighting: { type: 'string' },
            atmosphere: { type: 'string' },
            promptAnchorEn: { type: 'string' },
          },
          required: ['name', 'description', 'atmosphere', 'promptAnchorEn'],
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
  };
}

function buildCompactOutlineSchema() {
  return {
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
  };
}

async function invokeModelFast(params: {
  ai: GoogleGenAI;
  model: string;
  contents: string;
  systemInstruction: string;
  responseJsonSchema: Record<string, unknown>;
  abortSignal: AbortSignal;
}) {
  const baseConfig: Record<string, unknown> = {
    systemInstruction: params.systemInstruction,
    responseMimeType: 'application/json',
    responseJsonSchema: params.responseJsonSchema,
    abortSignal: params.abortSignal,
  };

  try {
    return await params.ai.models.generateContent({
      model: params.model,
      contents: params.contents,
      config: {
        ...baseConfig,
        thinkingConfig: { thinkingBudget: 0 },
      },
    });
  } catch (err) {
    if (isThinkingConfigUnsupported(err)) {
      return await params.ai.models.generateContent({
        model: params.model,
        contents: params.contents,
        config: baseConfig,
      });
    }
    throw err;
  }
}

export class DirectBibleError extends Error {
  model: string;
  elapsedSeconds: number;
  statusCode: number | null;
  code: 'auth' | 'quota' | 'model' | 'timeout' | 'network' | 'other';

  constructor(
    message: string,
    opts: {
      model: string;
      elapsedSeconds: number;
      statusCode: number | null;
      code: 'auth' | 'quota' | 'model' | 'timeout' | 'network' | 'other';
    }
  ) {
    super(message);
    this.name = 'DirectBibleError';
    this.model = opts.model;
    this.elapsedSeconds = opts.elapsedSeconds;
    this.statusCode = opts.statusCode;
    this.code = opts.code;
  }
}

function classifyDirectError(
  err: unknown,
  model: string,
  elapsedSeconds: number,
  timedOut: boolean
): DirectBibleError {
  const rawMessage = extractApiErrorMessage(err);
  const statusCode = extractHttpStatusCode(err);
  const lower = rawMessage.toLowerCase();

  if (isTimeoutOrAbortError(err, timedOut)) {
    return new DirectBibleError(
      `Délai dépassé (${elapsedSeconds} s / 90 s max) sur l'étape 1/3 — Modèle appelé : ${model}. Cliquez sur « Réessayer cette étape ».`,
      { model, elapsedSeconds, statusCode: 408, code: 'timeout' }
    );
  }
  if (
    statusCode === 401 ||
    statusCode === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('invalid api key') ||
    lower.includes('permission_denied')
  ) {
    return new DirectBibleError(
      `HTTP ${statusCode ?? 401} · Modèle : ${model} (${elapsedSeconds} s) — ${rawMessage}`,
      { model, elapsedSeconds, statusCode, code: 'auth' }
    );
  }
  if (
    statusCode === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('billing')
  ) {
    return new DirectBibleError(
      `HTTP ${statusCode ?? 429} · Modèle : ${model} (${elapsedSeconds} s) — ${rawMessage}`,
      { model, elapsedSeconds, statusCode, code: 'quota' }
    );
  }
  if (isModelNotFoundError(err)) {
    return new DirectBibleError(
      `HTTP ${statusCode ?? 404} · Modèle : ${model} (${elapsedSeconds} s) — ${rawMessage}`,
      { model, elapsedSeconds, statusCode, code: 'model' }
    );
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return new DirectBibleError(
      `Erreur réseau · Modèle : ${model} (${elapsedSeconds} s) — ${rawMessage}`,
      { model, elapsedSeconds, statusCode, code: 'network' }
    );
  }
  const httpPrefix = statusCode ? `HTTP ${statusCode} · ` : '';
  return new DirectBibleError(
    `${httpPrefix}Modèle : ${model} (${elapsedSeconds} s) — ${rawMessage}`,
    { model, elapsedSeconds, statusCode, code: 'other' }
  );
}

/**
 * Appel direct Gemini côté navigateur en mode BYOK pour l'étape 1/3 (Fiches personnages & décors).
 * - Contourne /api/studio/bible pour éviter tout délai proxy.
 * - Priorité : gemini-3.5-flash-lite (rapide), secours : gemini-3.8-flash.
 * - Schéma JSON compact (max 4 personnages, max 3 décors, 1 à 2 phrases par champ).
 * - Timeout strict de 90 s avec AbortController et diagnostic précis (temps écoulé + modèle appelé).
 */
export async function generateBibleDirectByok(
  apiKey: string,
  params: ProjectInputParams & {
    languageName?: string;
    languageBcp47?: string;
    sceneCount?: number;
  },
  externalSignal?: AbortSignal
): Promise<DirectBibleResult> {
  const startedAt = Date.now();
  const getElapsedSec = () => Math.max(1, Math.round((Date.now() - startedAt) / 1000));

  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, BIBLE_TIMEOUT_MS);

  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  const metrics = computeDurationMetrics(params.duration, params.sceneCountOverride ?? params.sceneCount);
  const totalChapters = metrics.chapterCount;
  const firstOutlineBatchCount = Math.min(totalChapters, 20);
  const tone: NarrativeTone = params.tone || 'dramatique';
  const visualStyle: VisualStyle = params.visualStyle || 'realiste';
  const toneInfo = NARRATIVE_TONE_LABELS[tone] || NARRATIVE_TONE_LABELS.dramatique;
  const styleInfo = STYLE_LABELS[visualStyle] || STYLE_LABELS.realiste;
  const targetLangName = (params.languageName || 'French').trim();
  const isFrench = targetLangName.toLowerCase().includes('french') || params.language === 'fr';
  const effectiveSceneCount = params.sceneCount && params.sceneCount >= 2 ? params.sceneCount : metrics.estimatedScenes;

  const ai = new GoogleGenAI({ apiKey });
  let currentModel = BIBLE_FAST_MODELS[0];

  try {
    const promptText =
      `Story topic: ${params.topic.trim()}\n` +
      `Target language: ${targetLangName}\n` +
      `Tone: ${tone} (${toneInfo.promptEn})\n` +
      `Duration: ${params.duration} min (~${metrics.targetWords} words), ${totalChapters} chapters\n` +
      `Visual style: ${styleInfo.promptEn} | Aspect: ${params.aspectRatio}\n\n` +
      `Return COMPACT JSON (1-2 concise sentences MAX per field):\n` +
      `- title, logline (1-2 sentences), hook (punchy 5s opening line) in ${targetLangName}.\n` +
      `- characters: 2 to 4 MAX main characters (role, age, facialTraits, hairstyle, wardrobe, accessories in ${targetLangName}; promptAnchorEn strictly in concise English).\n` +
      `- locations: 2 to 3 MAX key locations (description, colorPalette, lighting, atmosphere in ${targetLangName}; promptAnchorEn strictly in concise English).\n` +
      `- chapters: numbered outline 1 to ${firstOutlineBatchCount} of ${totalChapters} (short title, 1-sentence summary, short focus in ${targetLangName}).` +
      (totalChapters === 1
        ? ' Chapter 1 covers the complete short story arc.'
        : totalChapters > firstOutlineBatchCount
          ? ` Do not conclude yet at chapter ${firstOutlineBatchCount}.`
          : ` Chapter ${totalChapters} resolves the story.`);

    const systemInstruction =
      `Fast senior story architect. Write narrative fields strictly in ${targetLangName}. ` +
      `Write promptAnchorEn strictly in concise visual English. ` +
      `HARD LIMITS: max 4 characters, max 3 locations, 1 to 2 short sentences per field, zero fluff.`;

    let responseText: string | undefined;
    let modelUsed = BIBLE_FAST_MODELS[0];
    let lastErr: unknown = null;

    for (let i = 0; i < BIBLE_FAST_MODELS.length; i++) {
      if (externalSignal?.aborted) {
        throw new DOMException('Opération annulée.', 'AbortError');
      }
      const model = BIBLE_FAST_MODELS[i];
      currentModel = model;
      try {
        const res = await invokeModelFast({
          ai,
          model,
          contents: promptText,
          systemInstruction,
          responseJsonSchema: buildCompactBibleSchema(),
          abortSignal: controller.signal,
        });
        responseText = res.text;
        modelUsed = model;
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        if (externalSignal?.aborted) throw err;
        const canFallback =
          i < BIBLE_FAST_MODELS.length - 1 &&
          (isModelNotFoundError(err) ||
            extractHttpStatusCode(err) === 503 ||
            extractHttpStatusCode(err) === 500 ||
            extractHttpStatusCode(err) === 429);
        if (canFallback && !timedOut) {
          continue;
        }
        throw classifyDirectError(err, model, getElapsedSec(), timedOut);
      }
    }

    if (lastErr && !responseText) {
      throw classifyDirectError(lastErr, currentModel, getElapsedSec(), timedOut);
    }

    const parsed = safeJsonParse<Record<string, unknown> | null>(responseText, null);
    if (!parsed || !Array.isArray(parsed.characters) || !Array.isArray(parsed.chapters)) {
      throw new DirectBibleError(
        `Réponse JSON incomplète — Modèle : ${modelUsed} (${getElapsedSec()} s). Cliquez sur « Réessayer cette étape ».`,
        { model: modelUsed, elapsedSeconds: getElapsedSec(), statusCode: 502, code: 'other' }
      );
    }

    const partNames = isFrench ? PART_NAMES_FR : PART_NAMES_EN;
    const rawChapters = parsed.chapters as Array<Record<string, unknown>>;
    const collectedOutline: ChapterOutline[] = [];

    for (let idx = 0; idx < firstOutlineBatchCount; idx++) {
      const ch = rawChapters[idx] ?? {};
      const fallbackTitle =
        totalChapters === 1
          ? isFrench
            ? 'Récit complet'
            : 'Complete story'
          : totalChapters <= 4
            ? partNames[idx] || (isFrench ? `Chapitre ${idx + 1}` : `Chapter ${idx + 1}`)
            : isFrench
              ? `Chapitre ${idx + 1}`
              : `Chapter ${idx + 1}`;
      collectedOutline.push({
        index: idx + 1,
        title: String(ch.title || fallbackTitle).trim(),
        summary: String(ch.summary || '').trim(),
        focus: String(ch.focus || '').trim(),
        targetWords: metrics.chapterTargetWords[idx] ?? 400,
      });
    }

    for (let start = firstOutlineBatchCount; start < totalChapters; start += 20) {
      if (externalSignal?.aborted) {
        throw new DOMException('Opération annulée.', 'AbortError');
      }
      const end = Math.min(totalChapters, start + 20);
      const isLastBatch = end === totalChapters;
      const previousPlanDigest = collectedOutline
        .slice(-6)
        .map((c) => `${c.index}. ${c.title}: ${c.summary.slice(0, 90)}`)
        .join('\n');

      const nextRes = await invokeModelFast({
        ai,
        model: modelUsed,
        contents:
          `Title: ${String(parsed.title || '')}\nLogline: ${String(parsed.logline || '')}\n` +
          `Recent chapters:\n${previousPlanDigest}\n\n` +
          `Generate compact chapters ${start + 1} to ${end} out of ${totalChapters} in ${targetLangName} (1 short sentence per summary/focus).` +
          (isLastBatch ? ` Chapter ${totalChapters} resolves the story.` : ' Do not conclude yet.'),
        systemInstruction: `Continue numbered chapter outline concisely in ${targetLangName}.`,
        responseJsonSchema: buildCompactOutlineSchema(),
        abortSignal: controller.signal,
      });

      const nextParsed = safeJsonParse<{ chapters?: Array<Record<string, unknown>> }>(
        nextRes.text,
        { chapters: [] }
      );
      const rawBatch = Array.isArray(nextParsed.chapters) ? nextParsed.chapters : [];
      for (let idx = start; idx < end; idx++) {
        const ch = rawBatch[idx - start] ?? {};
        collectedOutline.push({
          index: idx + 1,
          title: String(ch.title || (isFrench ? `Chapitre ${idx + 1}` : `Chapter ${idx + 1}`)).trim(),
          summary: String(ch.summary || '').trim(),
          focus: String(ch.focus || '').trim(),
          targetWords: metrics.chapterTargetWords[idx] ?? 400,
        });
      }
    }

    const characters: CharacterSheet[] = (parsed.characters as Array<Record<string, unknown>>)
      .slice(0, 4)
      .map((c, i) => ({
        id: String(c.id || `char-${i + 1}`),
        name: String(c.name || `Personnage ${i + 1}`).trim(),
        role: String(c.role || '').trim(),
        age: String(c.age || '').trim(),
        facialTraits: String(c.facialTraits || '').trim(),
        hairstyle: String(c.hairstyle || '').trim(),
        wardrobe: String(c.wardrobe || '').trim(),
        accessories: c.accessories ? String(c.accessories).trim() : '',
        promptAnchorEn: String(c.promptAnchorEn || '').trim(),
      }));

    const locations: LocationSheet[] = (Array.isArray(parsed.locations) ? parsed.locations : [])
      .slice(0, 3)
      .map((l: Record<string, unknown>, i: number) => ({
        id: String(l.id || `loc-${i + 1}`),
        name: String(l.name || `Lieu ${i + 1}`).trim(),
        description: String(l.description || '').trim(),
        colorPalette: l.colorPalette ? String(l.colorPalette).trim() : '',
        lighting: l.lighting ? String(l.lighting).trim() : '',
        atmosphere: String(l.atmosphere || '').trim(),
        promptAnchorEn: String(l.promptAnchorEn || '').trim(),
      }));

    return {
      title: String(parsed.title || 'Histoire sans titre').trim(),
      logline: String(parsed.logline || '').trim(),
      hook: String(parsed.hook || '').trim(),
      characters,
      locations,
      chapters: collectedOutline,
      targetWords: metrics.targetWords,
      sceneCount: effectiveSceneCount,
      modelUsed,
      elapsedSeconds: getElapsedSec(),
    };
  } catch (err) {
    if (err instanceof DirectBibleError) throw err;
    if (externalSignal?.aborted) throw err;
    throw classifyDirectError(err, currentModel, getElapsedSec(), timedOut);
  } finally {
    globalThis.clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}
