import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { GoogleGenAI, type ContentListUnion, type GenerateContentResponse } from '@google/genai';
import {
  DEFAULT_GEMINI_MODEL,
  FALLBACK_GEMINI_MODELS,
  GeminiModelError,
  callGeminiWithFallback,
  cleanGeminiApiKey,
  extractApiErrorMessage,
  extractHttpStatusCode,
  isModelNotFoundError,
} from './src/lib/geminiModels.ts';
import {
  composeCleanDescription,
  normalizeAndCompleteHashtags,
} from './src/lib/publicationPackUtils.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const ROOT_DIR = process.cwd();

const TEXT_MODEL = DEFAULT_GEMINI_MODEL;
const IMAGE_MODEL = 'gemini-3.1-flash-lite-image';
const TTS_MODEL = 'gemini-3.8-flash-lite-tts';

const defaultAi = new GoogleGenAI({
  apiKey: cleanGeminiApiKey(process.env.GEMINI_API_KEY),
  apiVersion: 'v1beta',
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

function extractByokKey(req: Request): string {
  const cleaned = cleanGeminiApiKey(req.header('x-byok-gemini-key'));
  return cleaned.length >= 20 ? cleaned : '';
}

function getAiClient(req: Request): GoogleGenAI {
  const byok = extractByokKey(req);
  if (!byok) return defaultAi;
  return new GoogleGenAI({
    apiKey: byok,
    apiVersion: 'v1beta',
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function readInlineDataPart(
  response: GenerateContentResponse
): { mimeType?: string; data?: string } | null {
  const parts = response.candidates?.[0]?.content?.parts ?? [];
  for (const part of parts) {
    if (part.inlineData?.data) {
      return {
        mimeType: part.inlineData.mimeType,
        data: part.inlineData.data,
      };
    }
  }
  return null;
}

function parseTimecodeSeconds(tc: string): number {
  const parts = tc.split(':').map((p) => Number(p.trim()));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

type DurationMinutes = number;
type ScriptLanguage = string;
type VisualStyle = 'realiste' | 'illustration' | 'semi-realiste';
type AspectRatio = '16:9' | '9:16';
type NarrativeTone = 'dramatique' | 'narratif' | 'documentaire' | 'suspense';

const TONE_DIRECTIVES_EN: Record<NarrativeTone, string> = {
  dramatique:
    'Emotional dramatic tone: intense human stakes, psychological depth, poignant pauses, and a deeply moving climax.',
  narratif:
    'Classic oral storytelling tone: warm, vivid, captivating, fluent transitions, and satisfying narrative arc.',
  documentaire:
    'Investigative documentary tone: precise, grounded, objective tension, intriguing facts, and analytical pacing.',
  suspense:
    'High-suspense thriller tone: ominous tension, mystery clues, sharp twists, cliffhangers, and gripping atmosphere.',
};

function parseTone(raw: unknown): NarrativeTone {
  if (raw === 'narratif' || raw === 'documentaire' || raw === 'suspense') return raw;
  return 'dramatique';
}

const WORDS_PER_MINUTE = 150;
const TARGET_WORDS_PER_CHAPTER = 400;
const SCENE_BATCH_SIZE = 6;

function computeServerDurationConfig(
  rawDuration: number,
  sceneCountOverride?: unknown
): {
  duration: number;
  targetWords: number;
  sceneCount: number;
  chapterWords: number[];
  isSingleShot: boolean;
} {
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

  const overrideNum = Number(sceneCountOverride);
  const sceneCount =
    Number.isFinite(overrideNum) && overrideNum >= 2
      ? Math.min(480, Math.round(overrideNum))
      : recommendedScenes;

  return { duration, targetWords, sceneCount, chapterWords, isSingleShot };
}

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
    .map((s) => normalizeForCompare(s))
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
    if (isDuplicate) {
      dropCount++;
    } else {
      break;
    }
  }

  if (dropCount === 0) return nextText.trim();
  const remainingFirst = firstSentences.slice(dropCount).join(' ').trim();
  const updated = remainingFirst
    ? [remainingFirst, ...nextParagraphs.slice(1)]
    : nextParagraphs.slice(1);
  return updated.join('\n\n').trim();
}

const VISUAL_STYLE_EN: Record<VisualStyle, string> = {
  realiste:
    'cinematic photorealistic 35mm film still, natural skin textures, shallow depth of field, moody chiaroscuro lighting, rich film grain, movie color grading',
  illustration:
    'dramatic editorial digital illustration, painterly brushstrokes, rich chiaroscuro lighting, evocative atmospheric shadows, graphic novel cinematic composition',
  'semi-realiste':
    'semi-realistic cinematic concept art, refined facial proportions, atmospheric volumetric lighting, detailed textures, prestige drama visual tone',
};

const ALLOWED_VOICES = new Set(['Charon', 'Kore', 'Fenrir', 'Puck', 'Zephyr']);

const ALLOWED_MOTIONS = [
  'Zoom lent avant',
  'Zoom arrière',
  'Panoramique gauche → droite',
  'Panoramique droite → gauche',
] as const;

function parseDuration(raw: unknown): DurationMinutes {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 10;
  return Math.max(1, Math.min(240, Math.round(n)));
}

function parseLanguage(raw: unknown): ScriptLanguage {
  if (typeof raw !== 'string') return 'fr';
  const cleaned = raw.trim().slice(0, 80);
  return cleaned || 'fr';
}

function resolveServerLanguageLabel(body: Record<string, unknown> | undefined): {
  code: string;
  targetName: string;
  bcp47: string;
  isFrench: boolean;
} {
  const code = parseLanguage(body?.language);
  const customGeminiName =
    typeof body?.languageName === 'string' && body.languageName.trim()
      ? body.languageName.trim().slice(0, 140)
      : '';
  const bcp47 =
    typeof body?.languageBcp47 === 'string' && body.languageBcp47.trim()
      ? body.languageBcp47.trim().slice(0, 16)
      : code === 'fr'
        ? 'fr-FR'
        : code === 'en' || code === 'en-us'
          ? 'en-US'
          : code;

  const targetName =
    customGeminiName ||
    (code === 'fr'
      ? 'French (français naturel adapté à la narration orale)'
      : code === 'en' || code === 'en-us'
        ? 'American English (natural spoken narration)'
        : `${code} (natural spoken narration)`);

  return {
    code,
    targetName,
    bcp47,
    isFrench: code === 'fr',
  };
}

function parseVisualStyle(raw: unknown): VisualStyle {
  if (raw === 'illustration' || raw === 'semi-realiste') return raw;
  return 'realiste';
}

function parseAspectRatio(raw: unknown): AspectRatio {
  return raw === '9:16' ? '9:16' : '16:9';
}

function ensureApiKey(req: Request, res: Response): boolean {
  const hasByok = Boolean(extractByokKey(req));
  const hasServer = cleanGeminiApiKey(process.env.GEMINI_API_KEY).length >= 20;
  if (!hasByok && !hasServer) {
    res.status(400).json({
      error:
        'Clé API Gemini absente ou invalide. Ouvrez la section « Clés » (icône de clé dorée) et collez votre clé API Gemini avant de lancer la génération.',
    });
    return false;
  }
  return true;
}

function mapGeminiError(err: unknown): { status: number; message: string } {
  const isModelErr = err instanceof GeminiModelError;
  const testedModel = isModelErr ? err.model : TEXT_MODEL;
  const rawMessage = isModelErr ? err.apiMessage : extractApiErrorMessage(err);
  const statusCode = isModelErr ? err.statusCode : extractHttpStatusCode(err);
  const lower = rawMessage.toLowerCase();
  const httpLabel = statusCode ? `HTTP ${statusCode}` : 'HTTP inconnu';
  const metaHeader = `[${httpLabel} · modèle : ${testedModel}]`;
  const apiDetail = rawMessage ? ` Message API : ${rawMessage.slice(0, 320)}` : '';

  if (statusCode === 401 || lower.includes('api_key_invalid') || lower.includes('invalid api key')) {
    return {
      status: 401,
      message: `Clé API Gemini invalide. Vérifiez votre clé dans « Clés » ou GEMINI_API_KEY. ${metaHeader}${apiDetail}`,
    };
  }
  if (statusCode === 403 || lower.includes('permission_denied')) {
    return {
      status: 403,
      message: `Accès refusé par Gemini pour ce modèle. ${metaHeader}${apiDetail}`,
    };
  }
  if (
    statusCode === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('billing')
  ) {
    return {
      status: 429,
      message: `Quota Gemini atteint. ${metaHeader}${apiDetail}`,
    };
  }
  if (statusCode === 404 || isModelNotFoundError(err) || lower.includes('not_found')) {
    return {
      status: 404,
      message: `Modèle introuvable ou indisponible. ${metaHeader}${apiDetail}`,
    };
  }
  if (lower.includes('fetch failed') || lower.includes('failed to fetch') || lower.includes('econnreset')) {
    return {
      status: 502,
      message: `Coupure réseau lors de la communication avec Gemini. ${metaHeader}${apiDetail}`,
    };
  }
  return {
    status: statusCode && statusCode >= 400 && statusCode <= 599 ? statusCode : 502,
    message: `Erreur Gemini ${metaHeader}.${apiDetail || ' Erreur lors de la communication avec Gemini.'}`,
  };
}

function countWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

function formatTimecode(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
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

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
      const nonRetryable =
        isModelNotFoundError(err) ||
        msg.includes('api_key_invalid') ||
        msg.includes('permission_denied') ||
        msg.includes('resource_exhausted') ||
        msg.includes('400') ||
        msg.includes('401') ||
        msg.includes('403');
      if (nonRetryable || attempt === maxAttempts) throw err;
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  throw lastErr;
}

function withTextFallback<T>(invoke: (model: string) => Promise<T>): Promise<T> {
  return callGeminiWithFallback(
    (model) => withRetry(() => invoke(model)),
    [TEXT_MODEL, ...FALLBACK_GEMINI_MODELS]
  );
}

const FAST_BIBLE_MODELS: ReadonlyArray<string> = [
  'gemini-3.5-flash-lite',
  TEXT_MODEL,
];

function isThinkingUnsupportedError(err: unknown): boolean {
  const msg = String((err as { message?: unknown })?.message || err || '').toLowerCase();
  return (
    (msg.includes('400') || msg.includes('invalid') || msg.includes('unknown')) &&
    (msg.includes('thinking') || msg.includes('thinkingbudget') || msg.includes('thinking_budget'))
  );
}

async function generateFastBibleContent(
  ai: GoogleGenAI,
  contents: ContentListUnion,
  config: Record<string, unknown>
): Promise<{ text?: string; modelUsed: string }> {
  let lastErr: unknown = null;
  for (let i = 0; i < FAST_BIBLE_MODELS.length; i++) {
    const model = FAST_BIBLE_MODELS[i];
    try {
      const res = await ai.models.generateContent({
        model,
        contents,
        config: { ...config, thinkingConfig: { thinkingBudget: 0 } },
      });
      return { text: res.text, modelUsed: model };
    } catch (err) {
      if (isThinkingUnsupportedError(err)) {
        try {
          const resRetry = await ai.models.generateContent({
            model,
            contents,
            config,
          });
          return { text: resRetry.text, modelUsed: model };
        } catch (retryErr) {
          lastErr = retryErr;
        }
      } else {
        lastErr = err;
      }
      const canFallback = i < FAST_BIBLE_MODELS.length - 1;
      if (!canFallback) {
        throw lastErr;
      }
    }
  }
  throw lastErr;
}

function buildConsistentPrompt(params: {
  basePrompt: string;
  characters: Array<{ name: string; promptAnchorEn: string; accessories?: string }>;
  locations: Array<{ name: string; promptAnchorEn: string; colorPalette?: string; lighting?: string }>;
  characterNamesPresent: string[];
  locationName: string;
  visualStyle: VisualStyle;
  aspectRatio: AspectRatio;
}): string {
  const parts: string[] = [];
  const cleanBase = params.basePrompt.trim();
  if (cleanBase) parts.push(cleanBase);

  const lowerBase = cleanBase.toLowerCase();

  // Réinjection garantie de chaque fiche personnage présente
  for (const rawName of params.characterNamesPresent) {
    const charObj = params.characters.find(
      (c) => c.name.toLowerCase() === rawName.trim().toLowerCase()
    );
    if (charObj) {
      const anchor = charObj.promptAnchorEn.trim();
      const acc = charObj.accessories?.trim();
      const extras = [anchor, acc ? `distinctive accessories: ${acc}` : ''].filter(Boolean).join(', ');
      if (extras && (!anchor || !lowerBase.includes(anchor.slice(0, 28).toLowerCase()))) {
        parts.push(`Character consistency — ${charObj.name}: ${extras}`);
      }
    }
  }

  // Réinjection garantie de la fiche décor présente
  if (params.locationName) {
    const locObj = params.locations.find(
      (l) => l.name.toLowerCase() === params.locationName.trim().toLowerCase()
    );
    if (locObj) {
      const anchor = locObj.promptAnchorEn.trim();
      const extras = [
        anchor,
        locObj.colorPalette?.trim() ? `color palette: ${locObj.colorPalette.trim()}` : '',
        locObj.lighting?.trim() ? `lighting: ${locObj.lighting.trim()}` : '',
      ]
        .filter(Boolean)
        .join(', ');
      if (extras && (!anchor || !lowerBase.includes(anchor.slice(0, 28).toLowerCase()))) {
        parts.push(`Location consistency — ${locObj.name}: ${extras}`);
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '20mb' }));

  // 1. Santé serveur
  app.get('/api/studio/health', (_req: Request, res: Response) => {
    res.json({ ok: true, hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()) });
  });

  // 2. Étape 1 : Bible narrative (titre, plan en 4 chapitres, fiches personnages & décors fixes)
  app.post('/api/studio/bible', async (req: Request, res: Response) => {
    if (!ensureApiKey(req, res)) return;
    const ai = getAiClient(req);
    try {
      const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim() : '';
      if (topic.length < 8 || topic.length > 2000) {
        res.status(400).json({
          error: 'Veuillez décrire votre idée d’histoire (entre 8 et 2 000 caractères).',
        });
        return;
      }
      const duration = parseDuration(req.body?.duration);
      const lang = resolveServerLanguageLabel(req.body as Record<string, unknown>);
      const tone = parseTone(req.body?.tone);
      const visualStyle = parseVisualStyle(req.body?.visualStyle);
      const aspectRatio = parseAspectRatio(req.body?.aspectRatio);
      const cfg = computeServerDurationConfig(duration, req.body?.sceneCountOverride ?? req.body?.sceneCount);
      const totalChapters = cfg.chapterWords.length;
      const firstOutlineBatchCount = Math.min(totalChapters, 20);
      const bibleStartedAt = Date.now();

      const fastBibleRes = await generateFastBibleContent(
        ai,
        `Story topic: ${topic}\n` +
          `Target language: ${lang.targetName}\n` +
          `Narrative tone: ${tone} (${TONE_DIRECTIVES_EN[tone]})\n` +
          `Target duration: ${cfg.duration} min (~${cfg.targetWords} words), ${totalChapters} chapters\n` +
          `Visual style (English): ${VISUAL_STYLE_EN[visualStyle]} | Format: ${aspectRatio}\n\n` +
          `Return COMPACT JSON (1-2 concise sentences MAX per field):\n` +
          `1. title, logline (1-2 sentences), hook (punchy 5s opening) in ${lang.targetName}.\n` +
          `2. characters: 2 to 4 MAX main characters (role, age, facialTraits, hairstyle, wardrobe, accessories in ${lang.targetName}; promptAnchorEn strictly in concise English).\n` +
          `3. locations: 2 to 3 MAX key locations (description, colorPalette, lighting, atmosphere in ${lang.targetName}; promptAnchorEn strictly in concise English).\n` +
          `4. chapters: numbered outline 1 to ${firstOutlineBatchCount} of ${totalChapters} (short title, 1-sentence summary, short focus in ${lang.targetName}).` +
          (totalChapters === 1
            ? ` Chapter 1 covers the complete arc.`
            : totalChapters > firstOutlineBatchCount
              ? ` Do NOT conclude at chapter ${firstOutlineBatchCount}.`
              : ` Chapter ${totalChapters} delivers a complete resolution.`),
        {
          systemInstruction:
            `Fast senior story architect. Write narrative fields strictly in ${lang.targetName}. ` +
            `Write promptAnchorEn strictly in concise visual English. ` +
            `HARD LIMITS: max 4 characters, max 3 locations, 1 to 2 short sentences per field, zero fluff.`,
          responseMimeType: 'application/json',
          responseJsonSchema: {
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
          },
        }
      );

      const parsed = safeJsonParse<Record<string, unknown> | null>(
        fastBibleRes.text,
        null
      );
      if (!parsed || !Array.isArray(parsed.characters) || !Array.isArray(parsed.chapters)) {
        res.status(502).json({
          error: `Structure incomplète retournée (Modèle : ${fastBibleRes.modelUsed}). Veuillez réessayer cette étape.`,
        });
        return;
      }

      const collectedOutline: Array<{
        index: number;
        title: string;
        summary: string;
        focus: string;
        targetWords: number;
      }> = [];

      const rawFirst = parsed.chapters as Array<Record<string, unknown>>;
      const partNames = lang.isFrench ? PART_NAMES_FR : PART_NAMES_EN;
      for (let idx = 0; idx < firstOutlineBatchCount; idx++) {
        const ch = rawFirst[idx] ?? {};
        const fallbackTitle =
          totalChapters === 1
            ? lang.isFrench
              ? 'Récit complet'
              : 'Complete story'
            : totalChapters <= 4
              ? partNames[idx] || (lang.isFrench ? `Chapitre ${idx + 1}` : `Chapter ${idx + 1}`)
              : lang.isFrench
                ? `Chapitre ${idx + 1}`
                : `Chapter ${idx + 1}`;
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

        const nextOutlineRes = await withTextFallback((model) =>
          ai.models.generateContent({
            model,
            contents:
              `Title: ${String(parsed.title || '')}\n` +
              `Logline: ${String(parsed.logline || '')}\n` +
              `Tone: ${tone}\n` +
              `Total chapters: ${totalChapters} (${cfg.duration} min)\n` +
              `Recent planned chapters:\n${previousPlanDigest}\n\n` +
              `Generate chapters ${start + 1} to ${end}. ` +
              (isLastBatch
                ? `Chapter ${totalChapters} MUST deliver the final revelation/aftermath and complete resolution.`
                : `Do NOT conclude the story yet; build toward the final arc at chapter ${totalChapters}.`),
            config: {
              systemInstruction:
                `Continue the numbered chapter outline exclusively in ${lang.targetName}. ` +
                `Ensure escalating dramatic tension, fresh twists, zero repetition, and exact sequential numbering.`,
              responseMimeType: 'application/json',
              responseJsonSchema: {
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
          })
        );

        const nextParsed = safeJsonParse<{ chapters?: Array<Record<string, unknown>> }>(
          nextOutlineRes.text,
          { chapters: [] }
        );
        const rawBatch = Array.isArray(nextParsed.chapters) ? nextParsed.chapters : [];
        for (let idx = start; idx < end; idx++) {
          const ch = rawBatch[idx - start] ?? {};
          collectedOutline.push({
            index: idx + 1,
            title: String(ch.title || (lang.isFrench ? `Chapitre ${idx + 1}` : `Chapter ${idx + 1}`)),
            summary: String(ch.summary || ''),
            focus: String(ch.focus || ''),
            targetWords: cfg.chapterWords[idx] ?? TARGET_WORDS_PER_CHAPTER,
          });
        }
      }

      res.json({
        title: String(parsed.title || 'Histoire sans titre'),
        logline: String(parsed.logline || ''),
        hook: String(parsed.hook || ''),
        characters: (parsed.characters as Array<Record<string, unknown>>).slice(0, 4).map((c, i) => ({
          id: String(c.id || `char-${i + 1}`),
          name: String(c.name || `Personnage ${i + 1}`),
          role: String(c.role || ''),
          age: String(c.age || ''),
          facialTraits: String(c.facialTraits || ''),
          hairstyle: String(c.hairstyle || ''),
          wardrobe: String(c.wardrobe || ''),
          accessories: String(c.accessories || ''),
          promptAnchorEn: String(c.promptAnchorEn || ''),
        })),
        locations: (Array.isArray(parsed.locations) ? parsed.locations : []).slice(0, 3).map(
          (l: Record<string, unknown>, i: number) => ({
            id: String(l.id || `loc-${i + 1}`),
            name: String(l.name || `Lieu ${i + 1}`),
            description: String(l.description || ''),
            colorPalette: String(l.colorPalette || ''),
            lighting: String(l.lighting || ''),
            atmosphere: String(l.atmosphere || ''),
            promptAnchorEn: String(l.promptAnchorEn || ''),
          })
        ),
        chapters: collectedOutline,
        targetWords: cfg.targetWords,
        sceneCount: cfg.sceneCount,
        modelUsed: fastBibleRes.modelUsed,
        elapsedSeconds: Math.max(1, Math.round((Date.now() - bibleStartedAt) / 1000)),
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      console.error('[Studio] /api/studio/bible error:', mapped.message);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 3. Étape 2 : Génération d'un chapitre complet de voix off (sans didascalies ni lip-sync)
  app.post('/api/studio/script-chapter', async (req: Request, res: Response) => {
    if (!ensureApiKey(req, res)) return;
    const ai = getAiClient(req);
    try {
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim() : '';
      const lang = resolveServerLanguageLabel(req.body as Record<string, unknown>);
      const tone = parseTone(req.body?.tone);
      const chapter = req.body?.chapter as {
        index?: number;
        title?: string;
        summary?: string;
        focus?: string;
        targetWords?: number;
      };
      const characters = Array.isArray(req.body?.characters) ? req.body.characters : [];
      const locations = Array.isArray(req.body?.locations) ? req.body.locations : [];
      const previousTail =
        typeof req.body?.previousTail === 'string' ? req.body.previousTail.slice(-1000) : '';
      const globalPlanLines = Array.isArray(req.body?.globalPlanLines)
        ? (req.body.globalPlanLines as unknown[])
            .map((s) => String(s || '').trim())
            .filter(Boolean)
            .slice(0, 60)
        : [];
      const rollingSummary =
        typeof req.body?.rollingSummary === 'string'
          ? req.body.rollingSummary.trim().slice(0, 1200)
          : '';

      if (!chapter || !chapter.title) {
        res.status(400).json({ error: 'Informations du chapitre manquantes.' });
        return;
      }

      const totalChapters = Math.max(1, Math.min(100, Number(req.body?.totalChapters) || 4));
      const chapterIndex = Math.min(totalChapters, Math.max(1, Number(chapter.index) || 1));
      const targetWords = Math.min(900, Math.max(120, Number(chapter.targetWords) || 400));
      const isFirstPart = chapterIndex === 1;
      const isFinalPart = chapterIndex === totalChapters;
      const langInstruction = `Write EXCLUSIVELY in ${lang.targetName}, using natural, fluid, authentic idioms suitable for spoken voice-over narration. Do not mix in other languages.`;

      const charSummary = characters
        .slice(0, 6)
        .map(
          (c: Record<string, unknown>) =>
            `- ${String(c.name || '')} (${String(c.age || '')}, ${String(c.role || '')}): ${String(c.wardrobe || '')}${c.accessories ? `, ${String(c.accessories)}` : ''}`
        )
        .join('\n');

      const locSummary = locations
        .slice(0, 6)
        .map(
          (l: Record<string, unknown>) =>
            `- ${String(l.name || '')}: ${String(l.description || '')}${l.atmosphere ? ` (${String(l.atmosphere)})` : ''}`
        )
        .join('\n');

      const planBlock =
        globalPlanLines.length > 0
          ? `Global chapter plan (compact context):\n${globalPlanLines.join('\n')}\n\n`
          : '';

      const rollingSummaryBlock = rollingSummary
        ? `Short cumulative summary of chapters already written (max 5 lines — DO NOT repeat or re-introduce these events):\n${rollingSummary}\n\n`
        : '';

      const response = await withTextFallback((model) =>
        ai.models.generateContent({
          model,
          contents:
            `Titre du projet : ${title}\n` +
            `Idée de base : ${topic}\n` +
            `Ton : ${tone}\n\n` +
            `Personnages :\n${charSummary}\n\n` +
            `Lieux :\n${locSummary}\n\n` +
            planBlock +
            rollingSummaryBlock +
            (previousTail && !isFirstPart
              ? `Dernières phrases du chapitre précédent (enchaîne DIRECTEMENT après, sans répéter ni reformuler ces phrases) :\n"""${previousTail}"""\n\n`
              : `C'est le TOUT DÉBUT de la vidéo : frappe fort dès les 5 premières secondes avec une accroche concrète, mystérieuse et une tension immédiate.\n\n`) +
            `Chapitre ${chapterIndex} sur ${totalChapters} — ${chapter.title}\n` +
            `Objectif narratif : ${chapter.summary || ''}\n` +
            `Angle & tension : ${chapter.focus || ''}\n` +
            `Longueur visée : environ ${targetWords} mots (minimum ${Math.round(targetWords * 0.92)} mots). Commence directement par la première phrase de narration.`,
          config: {
            systemInstruction:
              `Tu es un narrateur et conteur d'élite pour des récits dramatiques (de 1 minute à 120 minutes). ` +
              `${langInstruction} ${TONE_DIRECTIVES_EN[tone]} ` +
              `RÈGLES ABSOLUES : ` +
              `1. Écris UNIQUEMENT le texte continu lu en voix off, ponctué pour une lecture orale naturelle. ` +
              `2. AUCUN titre, AUCUN intertitre, AUCUN markdown (#, **), AUCUNE indication technique ni didascalie, AUCUN crochet [...], AUCUN dialogue direct avec tirets. ` +
              `3. Accroche forte dans les 5 premières secondes (au chapitre 1), montée dramatique, rebondissements concrets, zéro répétition. ` +
              `4. ${isFinalPart ? 'Apporte une vraie conclusion marquante, émotionnelle et complète.' : "Ne conclus surtout pas l'histoire ici."} ` +
              `5. LONGUEUR IMPÉRATIVE : écris environ ${targetWords} mots (minimum strict ${Math.round(targetWords * 0.92)} mots).`,
          },
        })
      );

      let text = stripOpeningOverlap(previousTail, cleanNarrationText(response.text || ''));

      if (!text) {
        res.status(502).json({
          error: `Le chapitre ${chapterIndex}/${totalChapters} n'a retourné aucun texte. Veuillez réessayer.`,
        });
        return;
      }

      const maxContinuations = targetWords <= 250 ? 1 : 2;
      for (let attempt = 0; attempt < maxContinuations; attempt++) {
        const currentWords = countWords(text);
        if (currentWords >= Math.round(targetWords * 0.9)) break;

        const missing = Math.max(80, targetWords - currentWords);
        const cont = await withTextFallback((model) =>
          ai.models.generateContent({
            model,
            contents: `Chapitre ${chapterIndex}/${totalChapters} — suite demandée immédiatement après :\n"""${text.slice(-900)}"""`,
            config: {
              systemInstruction:
                `${langInstruction} Poursuis directement ce passage de voix off en ajoutant environ ${missing} mots d'immersion, de détails concrets, de tension psychologique et de progression narrative. ` +
                `Aucun titre, aucune didascalie, aucun markdown, aucun dialogue direct avec tirets. ` +
                `Ne répète pas les dernières phrases données.${
                  isFinalPart ? ' Termine sur une vraie chute émotionnelle.' : " Ne conclus pas l'histoire."
                }`,
            },
          })
        );
        const extra = stripOpeningOverlap(text, cleanNarrationText(cont.text || ''));
        if (extra) {
          text = `${text}\n\n${extra}`;
        } else {
          break;
        }
      }

      let nextRollingSummary = rollingSummary;
      if (!isFinalPart && totalChapters >= 2) {
        try {
          const sumRes = await withTextFallback((model) =>
            ai.models.generateContent({
              model,
              contents:
                `Previous summary:\n${rollingSummary || '(none yet)'}\n\n` +
                `Chapter ${chapterIndex}/${totalChapters} (${chapter.title}):\n${text.slice(0, 2600)}`,
              config: {
                systemInstruction:
                  `Merge the existing story summary with the newly written chapter into a tight cumulative summary in ${lang.targetName}. ` +
                  `STRICT LIMIT: MAXIMUM 5 short lines total (under 500 characters).`,
              },
            })
          );
          const candidate = (sumRes.text || '')
            .replace(/\r\n/g, '\n')
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean)
            .slice(0, 5)
            .join('\n');
          if (candidate) nextRollingSummary = candidate.slice(0, 800);
        } catch {
          const fallbackLine = `Ch.${chapterIndex}: ${chapter.summary || chapter.title}`.slice(0, 140);
          nextRollingSummary = [...(rollingSummary ? rollingSummary.split('\n') : []), fallbackLine]
            .slice(-5)
            .join('\n');
        }
      }

      res.json({
        index: chapterIndex,
        title: chapter.title,
        text,
        wordCount: countWords(text),
        rollingSummary: nextRollingSummary,
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      console.error('[Studio] /api/studio/script-chapter error:', mapped.message);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 4a. Découpage par lots de 6 scènes
  app.post('/api/studio/scenes-batch', async (req: Request, res: Response) => {
    if (!ensureApiKey(req, res)) return;
    const ai = getAiClient(req);
    try {
      const visualStyle = parseVisualStyle(req.body?.visualStyle);
      const aspectRatio = parseAspectRatio(req.body?.aspectRatio);
      const characters = Array.isArray(req.body?.characters)
        ? (req.body.characters as Array<{ name: string; promptAnchorEn: string; accessories?: string }>)
        : [];
      const locations = Array.isArray(req.body?.locations)
        ? (req.body.locations as Array<{ name: string; promptAnchorEn: string; colorPalette?: string; lighting?: string }>)
        : [];
      const rawBatch = Array.isArray(req.body?.batch)
        ? (req.body.batch as Array<{
            number: number;
            scriptExcerpt: string;
            timecodeStart: string;
            timecodeEnd: string;
          }>).slice(0, SCENE_BATCH_SIZE)
        : [];

      if (rawBatch.length === 0) {
        res.status(400).json({ error: 'Lot de scènes vide.' });
        return;
      }

      const charListText = characters
        .map(
          (c) =>
            `- ${c.name}: ${c.promptAnchorEn}${c.accessories ? ` | accessories: ${c.accessories}` : ''}`
        )
        .join('\n');
      const locListText = locations
        .map(
          (l) =>
            `- ${l.name}: ${l.promptAnchorEn}${l.colorPalette ? ` | palette: ${l.colorPalette}` : ''}${l.lighting ? ` | lighting: ${l.lighting}` : ''}`
        )
        .join('\n');

      const batchInput = rawBatch
        .map((c) => `Scene ${c.number} (${c.timecodeStart}–${c.timecodeEnd}): "${String(c.scriptExcerpt || '').slice(0, 420)}"`)
        .join('\n');

      const response = await withTextFallback((model) =>
        ai.models.generateContent({
          model,
          contents:
            `CHARACTER BIBLE (fixed visual anchors):\n${charListText}\n\n` +
            `LOCATION BIBLE (fixed visual anchors):\n${locListText}\n\n` +
            `ASPECT RATIO: ${aspectRatio}\n\n` +
            `SCENES TO VISUALIZE:\n${batchInput}`,
          config: {
            systemInstruction:
              `You are a cinematic storyboard director preparing image/video prompts in ENGLISH and concise French editing hints. ` +
              `Use ONLY exact character names from the Character Bible and exact location names from the Location Bible. ` +
              `Write imagePromptEn strictly in vivid English styled as: ${VISUAL_STYLE_EN[visualStyle]}. ` +
              `Include concise French "action", "musicMood", and "soundEffects". ` +
              `For cameraMotion pick strictly one of: "Zoom lent avant", "Zoom arrière", "Panoramique gauche → droite", "Panoramique droite → gauche".`,
            responseMimeType: 'application/json',
            responseJsonSchema: {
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
                      action: { type: 'string' },
                      emotion: { type: 'string' },
                      lighting: { type: 'string' },
                      framing: { type: 'string' },
                      cameraMotion: { type: 'string' },
                      musicMood: { type: 'string' },
                      soundEffects: { type: 'string' },
                      imagePromptEn: { type: 'string' },
                    },
                    required: [
                      'number',
                      'charactersPresent',
                      'locationName',
                      'action',
                      'emotion',
                      'lighting',
                      'framing',
                      'cameraMotion',
                      'musicMood',
                      'soundEffects',
                      'imagePromptEn',
                    ],
                  },
                },
              },
              required: ['scenes'],
            },
          },
        })
      );

      const parsed = safeJsonParse<{
        scenes?: Array<{
          number: number;
          charactersPresent: string[];
          locationName: string;
          action?: string;
          emotion: string;
          lighting: string;
          framing: string;
          cameraMotion: string;
          musicMood?: string;
          soundEffects?: string;
          imagePromptEn: string;
        }>;
      }>(response.text, { scenes: [] });

      const metaByNum = new Map<number, NonNullable<typeof parsed.scenes>[number]>();
      if (Array.isArray(parsed.scenes)) {
        for (const item of parsed.scenes) {
          if (item && typeof item.number === 'number') {
            metaByNum.set(item.number, item);
          }
        }
      }

      const scenes = rawBatch.map((chunk, idx) => {
        const meta = metaByNum.get(chunk.number);
        const charNames = Array.isArray(meta?.charactersPresent)
          ? meta.charactersPresent.filter((n): n is string => typeof n === 'string')
          : [];
        const locName =
          typeof meta?.locationName === 'string' && meta.locationName.trim()
            ? meta.locationName.trim()
            : locations[0]?.name || '';
        const rawPrompt =
          meta?.imagePromptEn ||
          `Dramatic narrative moment illustrating: ${String(chunk.scriptExcerpt || '').slice(0, 140)}`;

        const consistentPrompt = buildConsistentPrompt({
          basePrompt: rawPrompt,
          characters,
          locations,
          characterNamesPresent: charNames,
          locationName: locName,
          visualStyle,
          aspectRatio,
        });

        const motion =
          meta?.cameraMotion && (ALLOWED_MOTIONS as readonly string[]).includes(meta.cameraMotion)
            ? meta.cameraMotion
            : ALLOWED_MOTIONS[(chunk.number - 1 + idx) % ALLOWED_MOTIONS.length];

        const startSec = parseTimecodeSeconds(chunk.timecodeStart);
        const endSec = parseTimecodeSeconds(chunk.timecodeEnd);
        const clipDurationSec =
          endSec > startSec ? Math.max(8, Math.min(25, Math.round(endSec - startSec))) : 12;

        return {
          number: chunk.number,
          timecodeStart: chunk.timecodeStart,
          timecodeEnd: chunk.timecodeEnd,
          clipDurationSec,
          scriptExcerpt: chunk.scriptExcerpt,
          charactersPresent: charNames,
          locationName: locName,
          action: meta?.action?.trim() || '',
          emotion: meta?.emotion || 'Tension dramatique',
          lighting: meta?.lighting || 'Éclairage contrasté cinématographique',
          framing:
            meta?.framing ||
            (aspectRatio === '9:16' ? 'Plan vertical serré' : 'Plan large cinématographique'),
          cameraMotion: motion,
          musicMood: meta?.musicMood?.trim() || 'Nappe dramatique discrète',
          soundEffects: meta?.soundEffects?.trim() || 'Ambiance naturelle légère',
          imagePromptEn: consistentPrompt,
        };
      });

      res.json({ scenes });
    } catch (err) {
      const mapped = mapGeminiError(err);
      console.error('[Studio] /api/studio/scenes-batch error:', mapped.message);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 4b. Découpage complet (par lots internes de 6 scènes) pour compatibilité directe
  app.post('/api/studio/scenes', async (req: Request, res: Response) => {
    if (!ensureApiKey(req, res)) return;
    const ai = getAiClient(req);
    try {
      const duration = parseDuration(req.body?.duration);
      const visualStyle = parseVisualStyle(req.body?.visualStyle);
      const aspectRatio = parseAspectRatio(req.body?.aspectRatio);
      const cfg = computeServerDurationConfig(duration, req.body?.sceneCount);
      const desiredScenes = cfg.sceneCount;

      const chapters = Array.isArray(req.body?.chapters)
        ? (req.body.chapters as Array<{ index?: number; title?: string; text?: string }>)
        : [];
      const characters = Array.isArray(req.body?.characters)
        ? (req.body.characters as Array<{ name: string; promptAnchorEn: string }>)
        : [];
      const locations = Array.isArray(req.body?.locations)
        ? (req.body.locations as Array<{ name: string; promptAnchorEn: string }>)
        : [];

      const fullScript = chapters
        .map((c) => c.text?.trim() || '')
        .filter(Boolean)
        .join('\n\n');

      if (!fullScript || countWords(fullScript) < 20) {
        res.status(400).json({ error: 'Le script complet est requis pour découper les scènes.' });
        return;
      }

      const charListText = characters
        .map((c) => `- ${c.name}: ${c.promptAnchorEn}`)
        .join('\n');
      const locListText = locations
        .map((l) => `- ${l.name}: ${l.promptAnchorEn}`)
        .join('\n');

      const paragraphs = fullScript
        .split(/\n+/)
        .map((p) => p.trim())
        .filter(Boolean);
      const sentences: string[] = [];
      for (const p of paragraphs) {
        const split = p.match(/[^.!?؟。！？]+[.!?؟。！？]+(?:\s|$)|[^.!?؟。！？]+$/gu);
        if (split) {
          for (const s of split) {
            const cleaned = s.trim();
            if (cleaned) sentences.push(cleaned);
          }
        }
      }

      const actualSceneCount = Math.max(1, Math.min(desiredScenes, Math.max(1, sentences.length)));
      const totalWords = Math.max(1, countWords(fullScript));
      const totalDurationSec = Math.max(10, Math.round((totalWords / WORDS_PER_MINUTE) * 60));
      const wordsPerScene = totalWords / actualSceneCount;

      const chunks: Array<{ number: number; excerpt: string; startSec: number; endSec: number }> = [];
      let cursor = 0;
      let cumulativeWords = 0;
      let prevEndSec = 0;

      for (let i = 0; i < actualSceneCount; i++) {
        const isLast = i === actualSceneCount - 1;
        const targetEndWords = isLast ? totalWords : Math.round((i + 1) * wordsPerScene);
        const picked: string[] = [];

        while (cursor < sentences.length) {
          const s = sentences[cursor];
          const w = countWords(s);
          if (
            !isLast &&
            picked.length > 0 &&
            cumulativeWords + w > targetEndWords &&
            sentences.length - cursor >= actualSceneCount - i
          ) {
            break;
          }
          picked.push(s);
          cumulativeWords += w;
          cursor++;
          if (!isLast && sentences.length - cursor <= actualSceneCount - i - 1) {
            break;
          }
        }

        const startSec = i === 0 ? 0 : prevEndSec;
        const endSec = isLast
          ? totalDurationSec
          : Math.max(startSec + 1, Math.round((cumulativeWords / totalWords) * totalDurationSec));
        prevEndSec = endSec;
        chunks.push({
          number: i + 1,
          excerpt: picked.join(' '),
          startSec,
          endSec,
        });
      }

      const metaByNum = new Map<
        number,
        {
          number: number;
          charactersPresent: string[];
          locationName: string;
          emotion: string;
          lighting: string;
          framing: string;
          cameraMotion: string;
          imagePromptEn: string;
        }
      >();

      for (let start = 0; start < chunks.length; start += SCENE_BATCH_SIZE) {
        const slice = chunks.slice(start, start + SCENE_BATCH_SIZE);
        const batchInput = slice
          .map((c) => `Scene ${c.number}: "${c.excerpt.slice(0, 420)}"`)
          .join('\n');

        const response = await withTextFallback((model) =>
          ai.models.generateContent({
            model,
            contents:
              `CHARACTER BIBLE (fixed visual anchors):\n${charListText}\n\n` +
              `LOCATION BIBLE (fixed visual anchors):\n${locListText}\n\n` +
              `ASPECT RATIO: ${aspectRatio}\n\n` +
              `SCENES TO VISUALIZE:\n${batchInput}`,
            config: {
              systemInstruction:
                `You are a cinematic storyboard director preparing image/video prompts in ENGLISH and concise French editing hints. ` +
                `For every numbered scene below, return a JSON object with an array "scenes". ` +
                `Use ONLY exact character names from the Character Bible and exact location names from the Location Bible. ` +
                `Write imagePromptEn STRICTLY in vivid English styled as: ${VISUAL_STYLE_EN[visualStyle]}. ` +
                `Include concise French "action", "musicMood", and "soundEffects". ` +
                `For cameraMotion, pick strictly one of: "Zoom lent avant", "Zoom arrière", "Panoramique gauche → droite", "Panoramique droite → gauche".`,
              responseMimeType: 'application/json',
              responseJsonSchema: {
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
                        action: { type: 'string' },
                        emotion: { type: 'string' },
                        lighting: { type: 'string' },
                        framing: { type: 'string' },
                        cameraMotion: { type: 'string' },
                        musicMood: { type: 'string' },
                        soundEffects: { type: 'string' },
                        imagePromptEn: { type: 'string' },
                      },
                      required: [
                        'number',
                        'charactersPresent',
                        'locationName',
                        'action',
                        'emotion',
                        'lighting',
                        'framing',
                        'cameraMotion',
                        'musicMood',
                        'soundEffects',
                        'imagePromptEn',
                      ],
                    },
                  },
                },
                required: ['scenes'],
              },
            },
          })
        );

        const parsed = safeJsonParse<{
          scenes?: Array<
            (typeof metaByNum extends Map<number, infer V> ? V : never) & {
              action?: string;
              musicMood?: string;
              soundEffects?: string;
            }
          >;
        }>(response.text, { scenes: [] });
        for (const item of Array.isArray(parsed.scenes) ? parsed.scenes : []) {
          if (item && typeof item.number === 'number') {
            metaByNum.set(item.number, item);
          }
        }
      }

      const scenes = chunks.map((chunk, idx) => {
        const meta = metaByNum.get(chunk.number) as
          | {
              charactersPresent?: string[];
              locationName?: string;
              action?: string;
              emotion?: string;
              lighting?: string;
              framing?: string;
              cameraMotion?: string;
              musicMood?: string;
              soundEffects?: string;
              imagePromptEn?: string;
            }
          | undefined;
        const charNames = Array.isArray(meta?.charactersPresent)
          ? meta.charactersPresent.filter((n): n is string => typeof n === 'string')
          : [];
        const locName =
          typeof meta?.locationName === 'string' && meta.locationName.trim()
            ? meta.locationName.trim()
            : locations[0]?.name || '';
        const rawPrompt =
          meta?.imagePromptEn ||
          `Dramatic narrative moment illustrating: ${chunk.excerpt.slice(0, 140)}`;

        const consistentPrompt = buildConsistentPrompt({
          basePrompt: rawPrompt,
          characters,
          locations,
          characterNamesPresent: charNames,
          locationName: locName,
          visualStyle,
          aspectRatio,
        });

        const motion =
          meta?.cameraMotion && (ALLOWED_MOTIONS as readonly string[]).includes(meta.cameraMotion)
            ? meta.cameraMotion
            : ALLOWED_MOTIONS[idx % ALLOWED_MOTIONS.length];

        return {
          number: chunk.number,
          timecodeStart: formatTimecode(chunk.startSec),
          timecodeEnd: formatTimecode(chunk.endSec),
          clipDurationSec: Math.max(8, Math.min(25, Math.round(chunk.endSec - chunk.startSec))),
          scriptExcerpt: chunk.excerpt,
          charactersPresent: charNames,
          locationName: locName,
          action: meta?.action?.trim() || '',
          emotion: meta?.emotion || 'Tension dramatique',
          lighting: meta?.lighting || 'Éclairage contrasté cinématographique',
          framing:
            meta?.framing ||
            (aspectRatio === '9:16' ? 'Plan vertical serré' : 'Plan large cinématographique'),
          cameraMotion: motion,
          musicMood: meta?.musicMood?.trim() || 'Nappe dramatique discrète',
          soundEffects: meta?.soundEffects?.trim() || 'Ambiance naturelle légère',
          imagePromptEn: consistentPrompt,
        };
      });

      res.json({
        scenes,
        totalDuration: formatTimecode(chunks[chunks.length - 1]?.endSec || totalDurationSec),
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      console.error('[Studio] /api/studio/scenes error:', mapped.message);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 5. Génération d'image de scène (gemini-3.1-flash-lite-image)
  app.post('/api/studio/generate-image', async (req: Request, res: Response) => {
    if (!ensureApiKey(req, res)) return;
    const ai = getAiClient(req);
    try {
      const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
      const aspectRatio = parseAspectRatio(req.body?.aspectRatio);
      if (prompt.length < 10 || prompt.length > 3500) {
        res.status(400).json({ error: 'Prompt d’image invalide.' });
        return;
      }

      const response = await ai.models.generateContent({
        model: IMAGE_MODEL,
        contents: prompt,
        config: {
          responseModalities: ['IMAGE'],
          imageConfig: {
            aspectRatio,
          },
        },
      });

      const img = readInlineDataPart(response);
      if (!img?.data) {
        res.status(502).json({
          error:
            "Aucune image n'a été retournée par le modèle. Vérifiez que votre clé API autorise la génération d'images.",
        });
        return;
      }
      const mimeType = img.mimeType || 'image/png';
      res.json({
        imageUrl: `data:${mimeType};base64,${img.data}`,
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      console.error('[Studio] /api/studio/generate-image error:', mapped.message);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 6. Génération de voix off WAV (gemini-3.8-flash-lite-tts sur v1beta)
  app.post('/api/studio/voiceover', async (req: Request, res: Response) => {
    if (!ensureApiKey(req, res)) return;
    const ai = getAiClient(req);
    try {
      const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      const lang = resolveServerLanguageLabel(req.body as Record<string, unknown>);
      const rawVoice = typeof req.body?.voice === 'string' ? req.body.voice : 'Charon';
      const voice = ALLOWED_VOICES.has(rawVoice) ? rawVoice : 'Charon';

      if (text.length < 10 || text.length > 6000) {
        res.status(400).json({
          error: 'Le texte à lire doit contenir entre 10 et 6 000 caractères par extrait.',
        });
        return;
      }

      const response = await ai.models.generateContent({
        model: TTS_MODEL,
        contents:
          `Read aloud strictly as a calm, dramatic documentary narrator speaking naturally in ${lang.targetName}:\n\n` +
          text,
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            languageCode: lang.bcp47,
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: voice,
              },
            },
          },
        },
      });

      const audio = readInlineDataPart(response);
      if (!audio?.data) {
        res.status(502).json({
          error: 'La synthèse vocale n’a retourné aucun audio. Veuillez réessayer.',
        });
        return;
      }

      res.json({
        audioUrl: `data:${audio.mimeType || 'audio/wav'};base64,${audio.data}`,
        mimeType: audio.mimeType || 'audio/wav',
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      console.error('[Studio] /api/studio/voiceover error:', mapped.message);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 7. Traduction d'un projet existant (script + titres + extraits de scènes) en gardant les prompts visuels en anglais
  app.post('/api/studio/translate-project', async (req: Request, res: Response) => {
    if (!ensureApiKey(req, res)) return;
    const ai = getAiClient(req);
    try {
      const lang = resolveServerLanguageLabel(req.body as Record<string, unknown>);
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const logline = typeof req.body?.logline === 'string' ? req.body.logline.trim() : '';
      const hook = typeof req.body?.hook === 'string' ? req.body.hook.trim() : '';
      const chapters = Array.isArray(req.body?.chapters)
        ? (req.body.chapters as Array<{ index: number; title: string; summary: string; text: string }>)
        : [];
      const sceneExcerpts = Array.isArray(req.body?.sceneExcerpts)
        ? (req.body.sceneExcerpts as Array<{ number: number; scriptExcerpt: string }>)
        : [];

      if (chapters.length === 0) {
        res.status(400).json({ error: 'Aucun script à traduire.' });
        return;
      }

      const metaRes = await withTextFallback((model) =>
        ai.models.generateContent({
          model,
          contents: JSON.stringify({
            title,
            logline,
            hook,
            chapterMeta: chapters.map((c) => ({ index: c.index, title: c.title, summary: c.summary })),
          }),
          config: {
            systemInstruction:
              `You are a senior literary translator specializing in spoken voice-over scripts. ` +
              `Translate faithfully and naturally into ${lang.targetName} with authentic oral storytelling idioms. Return valid JSON only.`,
            responseMimeType: 'application/json',
            responseJsonSchema: {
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
        })
      );

      const translatedMeta = safeJsonParse<{
        title?: string;
        logline?: string;
        hook?: string;
        chapterMeta?: Array<{ index: number; title: string; summary: string }>;
      }>(metaRes.text, {});

      const translatedChapters = await Promise.all(
        chapters.map(async (ch) => {
          const chRes = await withTextFallback((model) =>
            ai.models.generateContent({
              model,
              contents: ch.text,
              config: {
                systemInstruction:
                  `Translate this continuous voice-over narration script faithfully and naturally into ${lang.targetName}. ` +
                  `Keep the EXACT emotional tone, narrative length, and paragraph structure. ` +
                  `NO headings, NO "Chapter"/"Part" labels, NO markdown, NO stage directions, NO brackets.`,
              },
            })
          );
          const metaItem = translatedMeta.chapterMeta?.find((m) => m.index === ch.index);
          const cleanText = cleanNarrationText(chRes.text || ch.text);
          return {
            index: ch.index,
            title: metaItem?.title || ch.title,
            summary: metaItem?.summary || ch.summary,
            text: cleanText,
            wordCount: countWords(cleanText),
          };
        })
      );

      let translatedExcerpts = sceneExcerpts;
      if (sceneExcerpts.length > 0) {
        const scenesRes = await withTextFallback((model) =>
          ai.models.generateContent({
            model,
            contents: JSON.stringify({ excerpts: sceneExcerpts }),
            config: {
              systemInstruction:
                `Translate each numbered narration excerpt into natural spoken ${lang.targetName} for video subtitles (.srt). ` +
                `Preserve exact scene numbers and return JSON only.`,
              responseMimeType: 'application/json',
              responseJsonSchema: {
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
          })
        );
        const parsedScenes = safeJsonParse<{
          excerpts?: Array<{ number: number; scriptExcerpt: string }>;
        }>(scenesRes.text, {});
        if (Array.isArray(parsedScenes.excerpts) && parsedScenes.excerpts.length > 0) {
          translatedExcerpts = parsedScenes.excerpts;
        }
      }

      res.json({
        title: translatedMeta.title || title,
        logline: translatedMeta.logline || logline,
        hook: translatedMeta.hook || hook,
        chapters: translatedChapters,
        sceneExcerpts: translatedExcerpts,
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      console.error('[Studio] /api/studio/translate-project error:', mapped.message);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 8. Analyse structurelle d'une vidéo qui perce (sans copie du texte ni des personnages)
  app.post('/api/studio/analyze-viral', async (req: Request, res: Response) => {
    if (!ensureApiKey(req, res)) return;
    const ai = getAiClient(req);
    try {
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const referenceUrl =
        typeof req.body?.referenceUrl === 'string' ? req.body.referenceUrl.trim() : '';
      const transcriptOrSummary =
        typeof req.body?.transcriptOrSummary === 'string'
          ? req.body.transcriptOrSummary.trim()
          : '';
      const thumbnailDataUrl =
        typeof req.body?.thumbnailDataUrl === 'string' ? req.body.thumbnailDataUrl.trim() : '';
      const languageName =
        typeof req.body?.languageName === 'string' && req.body.languageName.trim()
          ? req.body.languageName.trim()
          : 'French';

      if (!title && transcriptOrSummary.length < 15) {
        res.status(400).json({ error: 'Ajoutez un titre et une description/transcription à analyser.' });
        return;
      }

      const textPrompt =
        `Analyze the NARRATIVE STRUCTURE ONLY of this high-performing video.\n` +
        `STRICT ORIGINALITY RULE: NEVER copy text, names, characters, or specific plot points from the source. ` +
        `Extract only the storytelling mechanism and propose a 100% ORIGINAL story pitch following the same structure.\n` +
        `Respond EXCLUSIVELY in ${languageName}.\n\n` +
        `Source title: ${title}\n` +
        (referenceUrl ? `Reference URL: ${referenceUrl}\n` : '') +
        `Transcript / summary / description:\n"""${transcriptOrSummary.slice(0, 9000)}"""`;

      const imgMatch = thumbnailDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      const contents: ContentListUnion = imgMatch
        ? [
            {
              role: 'user',
              parts: [
                { text: `${textPrompt}\n\nAlso note the visual framing/contrast takeaway of the attached thumbnail.` },
                { inlineData: { mimeType: imgMatch[1], data: imgMatch[2] } },
              ],
            },
          ]
        : textPrompt;

      const response = await withTextFallback((model) =>
        ai.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction:
              `You are a senior viral storytelling strategist. Extract narrative mechanics only (hook 0-15s, tension escalation, turning point, scene pacing, emotional angle, optional thumbnail takeaway) and invent a 100% original story in ${languageName}.`,
            responseMimeType: 'application/json',
            responseJsonSchema: {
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
        })
      );

      const parsed = safeJsonParse<Record<string, unknown>>(response.text, {});
      res.json({
        hookMechanism: String(parsed.hookMechanism || ''),
        tensionEscalation: String(parsed.tensionEscalation || ''),
        turningPoint: String(parsed.turningPoint || ''),
        scenePacing: String(parsed.scenePacing || ''),
        emotionalAngle: String(parsed.emotionalAngle || ''),
        thumbnailTakeaway: parsed.thumbnailTakeaway ? String(parsed.thumbnailTakeaway) : undefined,
        originalStoryTitle: String(parsed.originalStoryTitle || ''),
        originalStoryIdea: String(parsed.originalStoryIdea || ''),
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      console.error('[Studio] /api/studio/analyze-viral error:', mapped.message);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 9. Générateur de 3 concepts de miniatures haute visibilité
  app.post('/api/studio/thumbnail-concepts', async (req: Request, res: Response) => {
    if (!ensureApiKey(req, res)) return;
    const ai = getAiClient(req);
    try {
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const logline = typeof req.body?.logline === 'string' ? req.body.logline.trim() : '';
      const hook = typeof req.body?.hook === 'string' ? req.body.hook.trim() : '';
      const format = parseAspectRatio(req.body?.aspectRatio ?? req.body?.format);
      const visualStyle = parseVisualStyle(req.body?.visualStyle);
      const languageName =
        typeof req.body?.languageName === 'string' && req.body.languageName.trim()
          ? req.body.languageName.trim()
          : 'French';
      const characters = Array.isArray(req.body?.characters)
        ? (req.body.characters as Array<{ name?: string; role?: string; promptAnchorEn?: string }>)
        : [];
      const locations = Array.isArray(req.body?.locations)
        ? (req.body.locations as Array<{ name?: string; promptAnchorEn?: string }>)
        : [];

      const charAnchors = characters
        .slice(0, 4)
        .map((c) => `- ${String(c.name || '')} (${String(c.role || '')}): ${String(c.promptAnchorEn || '')}`)
        .join('\n');
      const locAnchors = locations
        .slice(0, 3)
        .map((l) => `- ${String(l.name || '')}: ${String(l.promptAnchorEn || '')}`)
        .join('\n');

      const response = await withTextFallback((model) =>
        ai.models.generateContent({
          model,
          contents:
            `Title: ${title}\nLogline: ${logline}\nHook: ${hook}\nFormat: ${format}\nStyle: ${VISUAL_STYLE_EN[visualStyle]}\n\n` +
            `CHARACTERS:\n${charAnchors}\n\nLOCATIONS:\n${locAnchors}`,
          config: {
            systemInstruction:
              `You are a high-CTR thumbnail director. Generate exactly 3 ultra-contrasted thumbnail concepts reusing the locked character visual anchors. ` +
              `Emotional close-up, visible trigger clue, dramatic lighting, negative space for text. ` +
              `"overlayText" in ${languageName}: 2 to 4 words MAX. "angleLabel" in ${languageName}. ` +
              `"promptEn" strictly in ENGLISH ending with "no text, no letters, no watermark".`,
            responseMimeType: 'application/json',
            responseJsonSchema: {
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
        })
      );

      const parsed = safeJsonParse<{
        concepts?: Array<{ angleLabel?: string; overlayText?: string; promptEn?: string }>;
      }>(response.text, { concepts: [] });

      const concepts = (Array.isArray(parsed.concepts) ? parsed.concepts : [])
        .slice(0, 3)
        .map((item, idx) => {
          const shortText = String(item.overlayText || '')
            .trim()
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 4)
            .join(' ');
          const basePrompt = String(item.promptEn || '').trim();
          return {
            id: `thumb-${Date.now()}-${idx + 1}`,
            angleLabel: String(item.angleLabel || `Concept ${idx + 1}`),
            format,
            overlayText: shortText || 'SECRET RÉVÉLÉ',
            promptEn: basePrompt.includes('no text')
              ? basePrompt
              : `${basePrompt}, ${VISUAL_STYLE_EN[visualStyle]}, dramatic high-contrast lighting, no text, no letters, no watermark`,
          };
        });

      res.json({ concepts });
    } catch (err) {
      const mapped = mapGeminiError(err);
      console.error('[Studio] /api/studio/thumbnail-concepts error:', mapped.message);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 10. Pack Publication (5 titres, description avec chapitres horodatés, 12 hashtags)
  app.post('/api/studio/publication-pack', async (req: Request, res: Response) => {
    if (!ensureApiKey(req, res)) return;
    const ai = getAiClient(req);
    try {
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const logline = typeof req.body?.logline === 'string' ? req.body.logline.trim() : '';
      const hook = typeof req.body?.hook === 'string' ? req.body.hook.trim() : '';
      const chaptersBlock =
        typeof req.body?.chaptersBlock === 'string' ? req.body.chaptersBlock.trim() : '';
      const scriptDigest =
        typeof req.body?.scriptDigest === 'string' ? req.body.scriptDigest.trim() : '';
      const languageName =
        typeof req.body?.languageName === 'string' && req.body.languageName.trim()
          ? req.body.languageName.trim()
          : 'French';
      const durationMinutes = Number(req.body?.durationMinutes) || 10;

      const response = await withTextFallback((model) =>
        ai.models.generateContent({
          model,
          contents:
            `Title: ${title}\nDuration: ${durationMinutes} min\nLogline: ${logline}\nHook: ${hook}\n\n` +
            `Script digest:\n"""${scriptDigest.slice(0, 4500)}"""`,
          config: {
            systemInstruction:
              `You are a YouTube & social storytelling growth strategist. Write EXCLUSIVELY in ${languageName}. ` +
              `Return 5 honest click-worthy titles, a structured descriptionIntro (no timestamps), and exactly 12 mixed hashtags starting with #.`,
            responseMimeType: 'application/json',
            responseJsonSchema: {
              type: 'object',
              properties: {
                titles: { type: 'array', items: { type: 'string' } },
                descriptionIntro: { type: 'string' },
                hashtags: { type: 'array', items: { type: 'string' } },
              },
              required: ['titles', 'descriptionIntro', 'hashtags'],
            },
          },
        })
      );

      const parsed = safeJsonParse<{
        titles?: string[];
        descriptionIntro?: string;
        hashtags?: string[];
      }>(response.text, {});

      const titles = (Array.isArray(parsed.titles) ? parsed.titles : [])
        .map((s) => String(s || '').trim())
        .filter(Boolean)
        .slice(0, 5);
      const hashtags = normalizeAndCompleteHashtags(
        parsed.hashtags,
        languageName
      );

      const intro = String(parsed.descriptionIntro || logline || '').trim();
      const description = composeCleanDescription(intro, chaptersBlock);

      res.json({
        generatedAt: new Date().toISOString(),
        titles,
        description,
        chaptersBlock,
        hashtags,
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      console.error('[Studio] /api/studio/publication-pack error:', mapped.message);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/studio/audit-channel', async (req: Request, res: Response) => {
    if (!ensureApiKey(req, res)) return;
    const ai = getAiClient(req);

    try {
      const channelUrl = typeof req.body?.channelUrl === 'string' ? req.body.channelUrl.trim() : '';
      const channelName = typeof req.body?.channelName === 'string' ? req.body.channelName.trim() : '';
      const platform = typeof req.body?.platform === 'string' ? req.body.platform.trim() : '';
      const recentVideosText =
        typeof req.body?.recentVideosText === 'string' ? req.body.recentVideosText.trim() : '';
      const screenshotDataUrl =
        typeof req.body?.screenshotDataUrl === 'string' ? req.body.screenshotDataUrl.trim() : '';
      const languageName =
        typeof req.body?.languageName === 'string' && req.body.languageName.trim()
          ? req.body.languageName.trim()
          : 'French';

      if (recentVideosText.length < 10 && !screenshotDataUrl) {
        res.status(400).json({
          error: 'Collez au moins quelques titres de vidéos récentes ou importez une capture de la chaîne.',
        });
        return;
      }

      const textPrompt =
        `Perform a structured content strategy audit of this social video channel/profile.\n` +
        `STRICT ORIGINALITY RULE: NEVER copy existing titles, names, or storylines. ` +
        `Extract abstract patterns ONLY, then invent exactly 5 100% ORIGINAL narrated video ideas ready to produce in Studio Vidéo 10+.\n` +
        `Respond EXCLUSIVELY in ${languageName}.\n\n` +
        (platform ? `Platform: ${platform}\n` : '') +
        (channelName ? `Channel / Profile name: ${channelName}\n` : '') +
        (channelUrl ? `Channel URL: ${channelUrl}\n` : '') +
        `Recent videos:\n"""${recentVideosText.slice(0, 7000)}"""`;

      const imgMatch = screenshotDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      const contents: ContentListUnion = imgMatch
        ? [
            {
              role: 'user',
              parts: [
                { text: `${textPrompt}\n\nAlso analyze the attached screenshot of the channel grid.` },
                { inlineData: { mimeType: imgMatch[1], data: imgMatch[2] } },
              ],
            },
          ]
        : textPrompt;

      const response = await withTextFallback((model) =>
        ai.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction:
              `You are a senior YouTube, TikTok, Instagram Reels & Facebook growth strategist. ` +
              `Deliver a crisp, actionable channel audit exclusively in ${languageName} with recurringThemes (3-5), ` +
              `winningFormatAndDuration, titleAndThumbnailStyle, recommendedCadence, takeawaySummary, and EXACTLY 5 originalIdeas (title, pitch, suggestedDurationMin 1-60).`,
            responseMimeType: 'application/json',
            responseJsonSchema: {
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
        })
      );

      const parsed = safeJsonParse<{
        recurringThemes?: string[];
        winningFormatAndDuration?: string;
        titleAndThumbnailStyle?: string;
        recommendedCadence?: string;
        takeawaySummary?: string;
        originalIdeas?: Array<{ title?: string; pitch?: string; suggestedDurationMin?: number }>;
      }>(response.text, {});

      const originalIdeas = (Array.isArray(parsed.originalIdeas) ? parsed.originalIdeas : [])
        .slice(0, 5)
        .map((item, idx) => ({
          title: String(item?.title || `Idée originale ${idx + 1}`).trim(),
          pitch: String(item?.pitch || '').trim(),
          suggestedDurationMin: Math.max(
            1,
            Math.min(120, Math.round(Number(item?.suggestedDurationMin) || 10))
          ),
        }))
        .filter((item) => item.pitch.length > 0 || item.title.length > 0);

      res.json({
        recurringThemes: (Array.isArray(parsed.recurringThemes) ? parsed.recurringThemes : [])
          .map((s) => String(s || '').trim())
          .filter(Boolean)
          .slice(0, 6),
        winningFormatAndDuration: String(parsed.winningFormatAndDuration || '').trim(),
        titleAndThumbnailStyle: String(parsed.titleAndThumbnailStyle || '').trim(),
        recommendedCadence: String(parsed.recommendedCadence || '').trim(),
        takeawaySummary: String(parsed.takeawaySummary || '').trim(),
        originalIdeas,
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      console.error('[Studio] /api/studio/audit-channel error:', mapped.message);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  const BROWSER_UA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

  const ALLOWED_TIKTOK_HOSTS = new Set([
    'tiktok.com',
    'www.tiktok.com',
    'm.tiktok.com',
    'vm.tiktok.com',
    'vt.tiktok.com',
  ]);

  const ALLOWED_THUMB_HOST_SUFFIXES = [
    'tiktokcdn.com',
    'tiktokcdn-us.com',
    'tiktokcdn-eu.com',
    'tiktok.com',
    'tiktokv.com',
    'ibyteimg.com',
    'byteimg.com',
    'muscdn.com',
  ];

  function isAllowedTikTokHost(hostname: string): boolean {
    const h = hostname.toLowerCase();
    return ALLOWED_TIKTOK_HOSTS.has(h) || h.endsWith('.tiktok.com');
  }

  function isAllowedThumbUrl(rawUrl: string): boolean {
    try {
      const u = new URL(rawUrl);
      if (u.protocol !== 'https:') return false;
      const h = u.hostname.toLowerCase();
      return ALLOWED_THUMB_HOST_SUFFIXES.some((sfx) => h === sfx || h.endsWith(`.${sfx}`));
    } catch {
      return false;
    }
  }

  async function resolveAndFetchTikTokMetadata(rawUrl: string): Promise<{
    ok: boolean;
    status: number;
    httpStatus?: number;
    reason?: string;
    canonicalUrl?: string;
    metadata: {
      url: string;
      canonicalUrl: string;
      title: string;
      authorName: string;
      authorUrl?: string;
      thumbnailUrl?: string;
      hashtags: string[];
    } | null;
  }> {
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      return { ok: false, status: 400, reason: 'Lien TikTok vide.', metadata: null };
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    } catch {
      return { ok: false, status: 400, reason: 'Format de lien invalide.', metadata: null };
    }

    const hostname = parsedUrl.hostname.toLowerCase();
    if (
      (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') ||
      !ALLOWED_TIKTOK_HOSTS.has(hostname)
    ) {
      return {
        ok: false,
        status: 400,
        reason: 'Utilisez un lien TikTok valide (tiktok.com, vt.tiktok.com ou vm.tiktok.com).',
        metadata: null,
      };
    }

    let canonicalUrl = `https://${hostname}${parsedUrl.pathname}${parsedUrl.search}`;
    const isShortOrNonCanonical =
      hostname === 'vt.tiktok.com' ||
      hostname === 'vm.tiktok.com' ||
      !/\/video\/\d+/i.test(parsedUrl.pathname);

    // Résolution des redirections HTTP pour les liens courts vt.tiktok.com / vm.tiktok.com
    if (isShortOrNonCanonical) {
      const resolveController = new AbortController();
      const resolveTimer = setTimeout(() => resolveController.abort(), 8000);
      try {
        const redirectResp = await fetch(canonicalUrl, {
          method: 'GET',
          redirect: 'follow',
          signal: resolveController.signal,
          headers: {
            'User-Agent': BROWSER_UA,
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.8',
          },
        });
        const finalRaw = redirectResp.url || '';
        // Libérer le corps de réponse sans télécharger inutilement toute la page
        try {
          await redirectResp.body?.cancel();
        } catch {
          // ignore
        }
        if (finalRaw) {
          try {
            const finalParsed = new URL(finalRaw);
            if (isAllowedTikTokHost(finalParsed.hostname)) {
              const videoMatch = finalParsed.pathname.match(/^\/@[^/]+\/video\/\d+/);
              canonicalUrl = videoMatch
                ? `https://www.tiktok.com${videoMatch[0]}`
                : `https://${finalParsed.hostname}${finalParsed.pathname}`;
            }
          } catch {
            // keep previous canonicalUrl
          }
        }
      } catch {
        // Ne pas bloquer : on tente quand même oEmbed avec l'URL d'origine
      } finally {
        clearTimeout(resolveTimer);
      }
    }

    // Appel oEmbed côté serveur sur l'URL canonique (puis sans query string si nécessaire)
    const oembedCandidates = Array.from(
      new Set([
        canonicalUrl,
        (() => {
          try {
            const u = new URL(canonicalUrl);
            return `https://${u.hostname}${u.pathname}`;
          } catch {
            return canonicalUrl;
          }
        })(),
        `https://${hostname}${parsedUrl.pathname}`,
      ])
    );

    let lastStatus = 0;
    let lastRawError = '';
    for (const candidateUrl of oembedCandidates) {
      const oembedEndpoint = `https://www.tiktok.com/oembed?url=${encodeURIComponent(candidateUrl)}`;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      try {
        const resp = await fetch(oembedEndpoint, {
          method: 'GET',
          redirect: 'follow',
          signal: controller.signal,
          headers: {
            Accept: 'application/json',
            'User-Agent': BROWSER_UA,
            Referer: 'https://www.tiktok.com/',
          },
        });
        lastStatus = resp.status;
        if (!resp.ok) {
          try {
            const errText = (await resp.text()).trim().slice(0, 180);
            if (errText) lastRawError = errText;
          } catch {
            // ignore
          }
          continue;
        }

        const data = (await resp.json()) as {
          title?: unknown;
          author_name?: unknown;
          author_url?: unknown;
          thumbnail_url?: unknown;
        };
        const title = typeof data?.title === 'string' ? data.title.trim() : '';
        const authorName = typeof data?.author_name === 'string' ? data.author_name.trim() : '';
        const authorUrl = typeof data?.author_url === 'string' ? data.author_url.trim() : undefined;
        const thumbnailUrl =
          typeof data?.thumbnail_url === 'string' && isAllowedThumbUrl(data.thumbnail_url.trim())
            ? data.thumbnail_url.trim()
            : undefined;
        const hashtagMatches = title.match(/#[\p{L}\p{N}_]+/gu) || [];
        const hashtags = Array.from(new Set(hashtagMatches)).slice(0, 12);

        if (title || authorName || thumbnailUrl) {
          return {
            ok: true,
            status: 200,
            canonicalUrl: candidateUrl,
            metadata: {
              url: candidateUrl,
              canonicalUrl: candidateUrl,
              title,
              authorName,
              authorUrl,
              thumbnailUrl,
              hashtags,
            },
          };
        }
      } catch (err) {
        lastRawError = err instanceof Error ? err.message : String(err);
      } finally {
        clearTimeout(timeoutId);
      }
    }

    const detailReason = lastStatus
      ? `HTTP ${lastStatus}${lastRawError ? ` — ${lastRawError}` : ' — Aucune métadonnée publique renvoyée par TikTok oEmbed'}`
      : lastRawError
        ? `Erreur réseau — ${lastRawError}`
        : 'Aucune réponse de TikTok oEmbed (anti-bot / réseau).';

    return {
      ok: false,
      status: 200,
      httpStatus: lastStatus || undefined,
      canonicalUrl,
      reason: detailReason,
      metadata: null,
    };
  }

  async function fetchThumbnailAsInlineData(
    thumbnailUrl: string
  ): Promise<{ mimeType: string; data: string } | null> {
    if (!thumbnailUrl || !isAllowedThumbUrl(thumbnailUrl)) return null;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    try {
      const resp = await fetch(thumbnailUrl, {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'User-Agent': BROWSER_UA,
          Referer: 'https://www.tiktok.com/',
          Accept: 'image/avif,image/webp,image/jpeg,image/png,*/*',
        },
      });
      if (!resp.ok) return null;
      const contentType = (resp.headers.get('content-type') || 'image/jpeg')
        .split(';')[0]
        .trim()
        .toLowerCase();
      if (!contentType.startsWith('image/')) return null;
      const arrayBuf = await resp.arrayBuffer();
      if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > 5 * 1024 * 1024) return null;
      return {
        mimeType: contentType === 'image/jpg' ? 'image/jpeg' : contentType,
        data: Buffer.from(arrayBuf).toString('base64'),
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  // 11a. Résolution dédiée des liens courts TikTok (vt.tiktok.com / vm.tiktok.com) + oEmbed
  app.get('/api/tiktok/resolve', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query?.url === 'string' ? req.query.url : '';
    const result = await resolveAndFetchTikTokMetadata(rawUrl);
    if (!result.ok) {
      res.status(result.status).json({
        ok: false,
        httpStatus: result.httpStatus,
        canonicalUrl: result.canonicalUrl,
        reason: result.reason,
        metadata: null,
      });
      return;
    }
    res.json({
      ok: true,
      canonicalUrl: result.canonicalUrl,
      title: result.metadata?.title || '',
      authorName: result.metadata?.authorName || '',
      authorUrl: result.metadata?.authorUrl,
      thumbnailUrl: result.metadata?.thumbnailUrl,
      hashtags: result.metadata?.hashtags || [],
      metadata: result.metadata,
    });
  });

  // 11b. Alias POST conservé pour compatibilité
  app.post('/api/studio/tiktok-metadata', async (req: Request, res: Response) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
    const result = await resolveAndFetchTikTokMetadata(rawUrl);
    res.status(result.status).json({
      ok: result.ok,
      canonicalUrl: result.canonicalUrl,
      reason: result.reason,
      metadata: result.metadata,
    });
  });

  // 12. Analyse virale avancée TikTok (flux 3 niveaux + multimodal vidéo/image + 3 idées & 3 accroches)
  app.post('/api/studio/analyze-tiktok', async (req: Request, res: Response) => {
    if (!ensureApiKey(req, res)) return;
    const ai = getAiClient(req);
    try {
      const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
      const metadata =
        req.body?.metadata && typeof req.body.metadata === 'object'
          ? (req.body.metadata as {
              canonicalUrl?: string;
              title?: string;
              authorName?: string;
              thumbnailUrl?: string;
              hashtags?: string[];
            })
          : null;
      const transcriptOrSummary =
        typeof req.body?.transcriptOrSummary === 'string'
          ? req.body.transcriptOrSummary.trim()
          : '';
      const mediaDataUrl =
        typeof req.body?.mediaDataUrl === 'string' ? req.body.mediaDataUrl.trim() : '';
      const languageName =
        typeof req.body?.languageName === 'string' && req.body.languageName.trim()
          ? req.body.languageName.trim()
          : 'French';

      const mediaMatch = mediaDataUrl.match(
        /^data:((?:image\/(?:jpeg|jpg|png|webp|gif))|(?:video\/(?:mp4|quicktime|webm|x-m4v)));base64,([A-Za-z0-9+/=\s]+)$/i
      );

      if (mediaDataUrl && !mediaMatch) {
        res.status(400).json({
          error: 'Format de fichier non pris en charge. Utilisez MP4, MOV, WebM ou une image JPG/PNG/WebP.',
        });
        return;
      }

      if (mediaMatch && mediaMatch[2].length > 17_500_000) {
        res.status(413).json({
          error: 'Fichier trop volumineux pour l’analyse directe (max ~12 Mo). Importez une capture d’écran ou collez un résumé.',
        });
        return;
      }

      let resolvedCanonicalUrl = metadata?.canonicalUrl || url;
      let metaTitle = typeof metadata?.title === 'string' ? metadata.title.trim() : '';
      let metaAuthor = typeof metadata?.authorName === 'string' ? metadata.authorName.trim() : '';
      let metaThumbUrl =
        typeof metadata?.thumbnailUrl === 'string' ? metadata.thumbnailUrl.trim() : '';
      let metaTags = Array.isArray(metadata?.hashtags)
        ? metadata.hashtags.map((h) => String(h || '').trim()).filter(Boolean).slice(0, 12)
        : [];

      // Si la section 2 (vidéo/capture) ou la section 3 (transcription/résumé) est remplie,
      // on ignore l'échec du lien TikTok et on passe directement à l'analyse Gemini.
      const hasDirectContent = Boolean(mediaMatch) || transcriptOrSummary.length >= 8;
      if (url && !metaTitle && !metaThumbUrl && !hasDirectContent) {
        const resolved = await resolveAndFetchTikTokMetadata(url);
        if (resolved.ok && resolved.metadata) {
          resolvedCanonicalUrl = resolved.metadata.canonicalUrl || resolvedCanonicalUrl;
          metaTitle = resolved.metadata.title || metaTitle;
          metaAuthor = resolved.metadata.authorName || metaAuthor;
          metaThumbUrl = resolved.metadata.thumbnailUrl || metaThumbUrl;
          metaTags = resolved.metadata.hashtags.length > 0 ? resolved.metadata.hashtags : metaTags;
        }
      }

      // Si aucun fichier vidéo/image n'est importé mais que oEmbed fournit thumbnail_url, on télécharge la miniature en base64
      let autoThumbInline: { mimeType: string; data: string } | null = null;
      if (!mediaMatch && metaThumbUrl) {
        autoThumbInline = await fetchThumbnailAsInlineData(metaThumbUrl);
      }

      if (
        !mediaMatch &&
        !autoThumbInline &&
        transcriptOrSummary.length < 8 &&
        metaTitle.length < 4 &&
        !url
      ) {
        res.status(400).json({
          error: 'Fournissez un lien TikTok avec métadonnées, une vidéo/capture d’écran, ou une transcription/résumé.',
        });
        return;
      }

      const textPrompt =
        `Perform a sharp, actionable viral structure teardown of this TikTok video.\n` +
        `STRICT ORIGINALITY RULE: NEVER copy dialogue, character names, brands, or literal storylines from the source. ` +
        `Extract abstract viral retention mechanics ONLY, then generate:\n` +
        `1) 3 ranked 0-3 second hook variants (with retentionScore from 60 to 99, sorted highest first) for a 100% ORIGINAL video in the same niche.\n` +
        `2) 3 completely ORIGINAL viral video ideas in the same niche mirroring cadence, duration, tension curve, and ending trigger.\n` +
        `Respond EXCLUSIVELY in ${languageName}.\n\n` +
        (resolvedCanonicalUrl ? `TikTok URL: ${resolvedCanonicalUrl}\n` : '') +
        (metaAuthor ? `Creator handle: ${metaAuthor}\n` : '') +
        (metaTitle ? `Public caption / title: ${metaTitle}\n` : '') +
        (metaTags.length > 0 ? `Hashtags: ${metaTags.join(' ')}\n` : '') +
        (transcriptOrSummary
          ? `Transcript or summary:\n"""${transcriptOrSummary.slice(0, 9000)}"""\n`
          : '') +
        (mediaMatch
          ? `An actual ${mediaMatch[1].startsWith('video/') ? 'video clip' : 'screenshot frame'} is attached. Analyze its opening visual hook, framing, pacing cues, and mood directly.`
          : autoThumbInline
            ? `The video's official cover thumbnail image is attached automatically. Analyze its visual framing, contrast, facial expression/emotion, on-screen text cues, and lighting alongside the caption.`
            : '');

      const inlinePart = mediaMatch
        ? {
            mimeType:
              mediaMatch[1].toLowerCase() === 'image/jpg'
                ? 'image/jpeg'
                : mediaMatch[1].toLowerCase(),
            data: mediaMatch[2].replace(/\s+/g, ''),
          }
        : autoThumbInline;

      const contents: ContentListUnion = inlinePart
        ? [
            {
              role: 'user',
              parts: [{ text: textPrompt }, { inlineData: inlinePart }],
            },
          ]
        : textPrompt;

      // Priorité : gemini-3.5-flash-lite (rapide), secours : gemini-3.8-flash
      const response = await generateFastBibleContent(
        ai,
        contents,
        {
          systemInstruction:
            `You are an elite short-form & storytelling viral retention strategist (TikTok, Reels, Shorts, YouTube). ` +
            `Return crisp, concrete analysis strictly in ${languageName} as JSON matching the schema. ` +
            `Never invent fake views/metrics; focus strictly on structural mechanics (hook 0-3s, shot pacing, emotional curve/micro-twists, comment/share trigger, visual/framing/audio style). ` +
            `suggestedTone MUST be one of: dramatique, narratif, documentaire, suspense. ` +
            `suggestedAspectRatio MUST be one of: 9:16, 16:9.`,
          responseMimeType: 'application/json',
          responseJsonSchema: {
            type: 'object',
            properties: {
              hook0to3s: { type: 'string' },
              shotPacing: { type: 'string' },
              emotionalCurveAndTwists: { type: 'string' },
              commentShareTrigger: { type: 'string' },
              visualAudioStyle: { type: 'string' },
              suggestedDurationMin: { type: 'integer' },
              suggestedTone: { type: 'string' },
              suggestedAspectRatio: { type: 'string' },
              hookVariants: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    text: { type: 'string' },
                    angle: { type: 'string' },
                    retentionScore: { type: 'integer' },
                  },
                  required: ['text', 'angle', 'retentionScore'],
                },
              },
              originalIdeas: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    topic: { type: 'string' },
                    durationMin: { type: 'integer' },
                    rationale: { type: 'string' },
                  },
                  required: ['title', 'topic', 'durationMin', 'rationale'],
                },
              },
            },
            required: [
              'hook0to3s',
              'shotPacing',
              'emotionalCurveAndTwists',
              'commentShareTrigger',
              'visualAudioStyle',
              'suggestedDurationMin',
              'suggestedTone',
              'suggestedAspectRatio',
              'hookVariants',
              'originalIdeas',
            ],
          },
        }
      );

      const parsed = safeJsonParse<Record<string, unknown>>(response.text, {});
      const rawHooks = Array.isArray(parsed.hookVariants) ? parsed.hookVariants : [];
      const hookVariants = rawHooks
        .slice(0, 3)
        .map((item) => {
          const obj = (item || {}) as Record<string, unknown>;
          return {
            text: String(obj.text || '').trim(),
            angle: String(obj.angle || 'Accroche forte').trim(),
            retentionScore: Math.max(50, Math.min(99, Math.round(Number(obj.retentionScore) || 82))),
          };
        })
        .filter((h) => h.text.length > 0)
        .sort((a, b) => b.retentionScore - a.retentionScore);

      const rawIdeas = Array.isArray(parsed.originalIdeas) ? parsed.originalIdeas : [];
      const originalIdeas = rawIdeas
        .slice(0, 3)
        .map((item, idx) => {
          const obj = (item || {}) as Record<string, unknown>;
          return {
            title: String(obj.title || `Idée originale ${idx + 1}`).trim(),
            topic: String(obj.topic || '').trim(),
            durationMin: Math.max(1, Math.min(60, Math.round(Number(obj.durationMin) || 3))),
            rationale: String(obj.rationale || '').trim(),
          };
        })
        .filter((idea) => idea.topic.length > 0 || idea.title.length > 0);

      const suggestedTone = parseTone(parsed.suggestedTone);
      const suggestedAspectRatio = parseAspectRatio(parsed.suggestedAspectRatio || '9:16');

      res.json({
        hook0to3s: String(parsed.hook0to3s || '').trim(),
        shotPacing: String(parsed.shotPacing || '').trim(),
        emotionalCurveAndTwists: String(parsed.emotionalCurveAndTwists || '').trim(),
        commentShareTrigger: String(parsed.commentShareTrigger || '').trim(),
        visualAudioStyle: String(parsed.visualAudioStyle || '').trim(),
        suggestedDurationMin: Math.max(
          1,
          Math.min(60, Math.round(Number(parsed.suggestedDurationMin) || 1))
        ),
        suggestedTone,
        suggestedAspectRatio,
        hookVariants,
        originalIdeas,
        canonicalUrl: resolvedCanonicalUrl || undefined,
        thumbnailAnalyzed: Boolean(autoThumbInline),
        modelUsed: response.modelUsed,
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      console.error('[Studio] /api/studio/analyze-tiktok error:', mapped.message);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 13. Dynamisation ciblée d'une seule scène (sans régénérer toute la vidéo)
  app.post('/api/studio/boost-scene', async (req: Request, res: Response) => {
    if (!ensureApiKey(req, res)) return;
    const ai = getAiClient(req);
    try {
      const scene = req.body?.scene && typeof req.body.scene === 'object'
        ? (req.body.scene as Record<string, unknown>)
        : null;
      if (!scene) {
        res.status(400).json({ error: 'Données de scène manquantes.' });
        return;
      }

      const goalRaw = typeof req.body?.goal === 'string' ? req.body.goal.trim().toLowerCase() : 'both';
      const goal = goalRaw === 'shorten' || goalRaw === 'tension' ? goalRaw : 'both';
      const languageName =
        typeof req.body?.languageName === 'string' && req.body.languageName.trim()
          ? req.body.languageName.trim()
          : 'French';

      const goalInstruction =
        goal === 'shorten'
          ? 'Tighten and shorten the voice-over line into crisp, punchy sentences (<= 14 words each) with zero filler.'
          : goal === 'tension'
            ? 'Amplify emotional tension, curiosity gap, and visual energy without changing the story facts.'
            : 'Shorten overly long sentences (<= 14 words each) AND boost dramatic tension/micro-hook energy while preserving continuity.';

      const response = await withTextFallback((model) =>
        ai.models.generateContent({
          model,
          contents:
            `Boost ONLY this single scene. Keep the exact same plot facts and characters.\n` +
            `GOAL: ${goalInstruction}\n` +
            `Write all fields strictly in ${languageName}.\n\n` +
            `Scene #${String(scene.number ?? 1)}\n` +
            `Current voice-over excerpt: """${String(scene.scriptExcerpt || '').slice(0, 1200)}"""\n` +
            `Current emotion: ${String(scene.emotion || '')}\n` +
            `Current framing: ${String(scene.framing || '')}\n` +
            `Current cameraMotion: ${String(scene.cameraMotion || '')}\n` +
            `Current action: ${String(scene.action || '')}\n` +
            `Current musicMood: ${String(scene.musicMood || '')}\n` +
            `Current soundEffects: ${String(scene.soundEffects || '')}`,
          config: {
            systemInstruction:
              `You are a viral video retention editor. Improve a single scene's pacing and impact strictly in ${languageName}. ` +
              `Return a punchier scriptExcerpt, refreshed action, emotion, framing (vary between gros plan / plan moyen / plan large), cameraMotion, musicMood, soundEffects, and a 1-sentence note explaining what improved.`,
            responseMimeType: 'application/json',
            responseJsonSchema: {
              type: 'object',
              properties: {
                scriptExcerpt: { type: 'string' },
                action: { type: 'string' },
                emotion: { type: 'string' },
                framing: { type: 'string' },
                cameraMotion: { type: 'string' },
                musicMood: { type: 'string' },
                soundEffects: { type: 'string' },
                note: { type: 'string' },
              },
              required: ['scriptExcerpt', 'note'],
            },
          },
        })
      );

      const parsed = safeJsonParse<Record<string, unknown>>(response.text, {});
      res.json({
        scriptExcerpt: String(parsed.scriptExcerpt || scene.scriptExcerpt || '').trim(),
        action: parsed.action ? String(parsed.action).trim() : undefined,
        emotion: parsed.emotion ? String(parsed.emotion).trim() : undefined,
        framing: parsed.framing ? String(parsed.framing).trim() : undefined,
        cameraMotion: parsed.cameraMotion ? String(parsed.cameraMotion).trim() : undefined,
        musicMood: parsed.musicMood ? String(parsed.musicMood).trim() : undefined,
        soundEffects: parsed.soundEffects ? String(parsed.soundEffects).trim() : undefined,
        note: String(parsed.note || 'Scène dynamisée.').trim(),
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      console.error('[Studio] /api/studio/boost-scene error:', mapped.message);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // Erreurs JSON sur /api/*
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'Erreur serveur interne.';
    console.error('[Studio] API error:', message);
    res.status(500).json({ error: 'Erreur interne du serveur.' });
  });

  // Montage Vite en développement / fichiers statiques en production
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get(/^(?!\/api\/).*/, (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Studio Vidéo 10+] Serveur démarré sur http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[Studio Vidéo 10+] Échec du démarrage serveur :', err);
  process.exit(1);
});
