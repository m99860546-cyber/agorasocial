import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { GoogleGenAI } from '@google/genai';
import {
  DEFAULT_GEMINI_MODEL,
  FALLBACK_GEMINI_MODELS,
  GeminiModelError,
  callGeminiWithFallback,
  extractApiErrorMessage,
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
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

const defaultAudioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

function extractByokKey(req: Request): string {
  const raw = req.header('x-byok-gemini-key');
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return trimmed.length >= 20 ? trimmed : '';
}

function getAiClient(req: Request): GoogleGenAI {
  const byok = extractByokKey(req);
  if (!byok) return defaultAi;
  return new GoogleGenAI({
    apiKey: byok,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function getAudioAiClient(req: Request): GoogleGenAI {
  const byok = extractByokKey(req);
  if (!byok) return defaultAudioAi;
  return new GoogleGenAI({
    apiKey: byok,
    apiVersion: 'v1beta',
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

type DurationMinutes = number;
type ScriptLanguage = string;
type VisualStyle = 'realiste' | 'illustration' | 'semi-realiste';
type AspectRatio = '16:9' | '9:16';

const WORDS_PER_MINUTE = 150;
const TARGET_WORDS_PER_CHAPTER = 400;
const SCENE_BATCH_SIZE = 15;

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
  const hasServer = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());
  if (!hasByok && !hasServer) {
    res.status(500).json({
      error:
        "Clé API Gemini absente. Configurez votre propre clé Gemini dans le mode BYOK ou définissez GEMINI_API_KEY côté serveur.",
    });
    return false;
  }
  return true;
}

function mapGeminiError(err: unknown): { status: number; message: string } {
  const isModelErr = err instanceof GeminiModelError;
  const testedModel = isModelErr ? err.model : TEXT_MODEL;
  const rawMessage = isModelErr ? err.apiMessage : extractApiErrorMessage(err);
  const lower = rawMessage.toLowerCase();
  const modelTag = ` [modèle : ${testedModel}]`;
  const apiDetail = rawMessage ? ` Détail API : ${rawMessage.slice(0, 240)}` : '';

  if (lower.includes('api_key_invalid') || lower.includes('invalid api key') || lower.includes('401')) {
    return {
      status: 401,
      message: `Clé API Gemini invalide. Vérifiez GEMINI_API_KEY dans Settings > Secrets.${modelTag}${apiDetail}`,
    };
  }
  if (lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      message: `Accès refusé par Gemini pour ce modèle. Vérifiez les permissions de votre clé API dans Settings > Secrets.${modelTag}${apiDetail}`,
    };
  }
  if (
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('429') ||
    lower.includes('billing')
  ) {
    return {
      status: 429,
      message: `Quota Gemini atteint ou clé API payante requise pour ce modèle.${modelTag}${apiDetail}`,
    };
  }
  if (isModelNotFoundError(err) || lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      message: `Modèle introuvable ou indisponible (404). Dernier modèle testé : ${testedModel}.${apiDetail}`,
    };
  }
  if (lower.includes('fetch failed') || lower.includes('failed to fetch') || lower.includes('econnreset')) {
    return {
      status: 502,
      message: `Coupure réseau lors de la communication avec Gemini.${modelTag}${apiDetail}`,
    };
  }
  return {
    status: 502,
    message: `Erreur Gemini (dernier modèle testé : ${testedModel}) : ${rawMessage.slice(0, 260) || 'Erreur lors de la communication avec Gemini.'}`,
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

function buildConsistentPrompt(params: {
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

  // Réinjection garantie de chaque fiche personnage présente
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

  // Réinjection garantie de la fiche décor présente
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '8mb' }));

  // 1. Santé serveur
  app.get('/api/studio/health', (_req: Request, res: Response) => {
    res.json({ ok: true, hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()) });
  });

  // 2. Étape 1 : Bible narrative (titre, plan en 4 chapitres, fiches personnages & décors fixes)
  app.post('/api/studio/bible', async (req: Request, res: Response) => {
    if (!ensureApiKey(req, res)) return;
    const ai = getAiClient(req);
    const audioAi = getAudioAiClient(req);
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
      const visualStyle = parseVisualStyle(req.body?.visualStyle);
      const aspectRatio = parseAspectRatio(req.body?.aspectRatio);
      const cfg = computeServerDurationConfig(duration, req.body?.sceneCountOverride ?? req.body?.sceneCount);
      const totalChapters = cfg.chapterWords.length;
      const firstOutlineBatchCount = Math.min(totalChapters, 20);

      const interaction = await withTextFallback((model) =>
        ai.interactions.create({
          model,
          system_instruction:
            `Tu es un directeur artistique et scénariste senior spécialisé dans les vidéos narrées (courtes de 1 à 5 minutes comme très longues de 10 à 120 minutes : histoires, drames psychologiques, secrets de famille, mystères réalistes). ` +
            `Tu construis des fiches visuelles ultra-cohérentes qui seront réinjectées mot pour mot dans des générateurs d'images afin de garder exactement les mêmes visages, coiffures et vêtements d'une scène à l'autre. ` +
            `STRICT LANGUAGE RULE: Write ALL narrative fields (title, logline, hook, chapter titles/summaries/focus, character role/age/facialTraits/hairstyle/wardrobe, location description/atmosphere) EXCLUSIVELY in ${lang.targetName}, using natural idiomatic oral storytelling phrasing. ` +
            `VISUAL PROMPT RULE: ALL promptAnchorEn fields MUST ALWAYS remain strictly in precise, concrete visual English (regardless of script language).`,
          input:
            `Story topic: ${topic}\n` +
            `Target language for title, story & chapter titles: ${lang.targetName}\n` +
            `Target duration: ${cfg.duration} minutes (~${cfg.targetWords} words total)\n` +
            `Total planned chapters: ${totalChapters} (${cfg.isSingleShot ? '1 complete short story script' : '~400 words per chapter'})\n` +
            `Visual style (English): ${VISUAL_STYLE_EN[visualStyle]}\n` +
            `Format: ${aspectRatio}\n\n` +
            `Generate:\n` +
            `1. A gripping dramatic title (in ${lang.targetName}).\n` +
            `2. A short 2-sentence logline (in ${lang.targetName}).\n` +
            `3. A 15-second voice-over hook (in ${lang.targetName}).\n` +
            `4. Exactly 3 to 4 main characters with distinct fixed visual descriptions (promptAnchorEn strictly in English).\n` +
            `5. Exactly 3 to 4 key locations with recurring architecture, colors and lighting (promptAnchorEn strictly in English).\n` +
            `6. Numbered narrative outline for chapters 1 to ${firstOutlineBatchCount} out of ${totalChapters} total chapters (pacing arc across the FULL ${totalChapters}-chapter story, strictly in ${lang.targetName}).` +
            (totalChapters === 1
              ? ` Since this is a short ${cfg.duration}-minute video, chapter 1 covers the complete arc (hook, tension, twist, ending).`
              : totalChapters > firstOutlineBatchCount
                ? ` Note: chapters ${firstOutlineBatchCount + 1} to ${totalChapters} will be planned next, so do NOT conclude the story at chapter ${firstOutlineBatchCount}.`
                : ` Make sure chapter ${totalChapters} delivers a complete, memorable resolution.`),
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
                      promptAnchorEn: {
                        type: 'string',
                        description:
                          'Exact recurring English physical description: age, ethnicity/skin tone, face shape, eyes, hair, exact recurring outfit and colors.',
                      },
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
                      promptAnchorEn: {
                        type: 'string',
                        description:
                          'Exact recurring English visual description of architecture, textures, key props, color palette, and lighting.',
                      },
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
        })
      );

      const parsed = safeJsonParse<Record<string, unknown> | null>(
        interaction.output_text,
        null
      );
      if (!parsed || !Array.isArray(parsed.characters) || !Array.isArray(parsed.chapters)) {
        res.status(502).json({
          error: 'La structure des fiches retournée par Gemini est incomplète. Veuillez réessayer.',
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

      // Pour les vidéos très longues (> 20 chapitres, ex. 60 à 120 min), génère la suite du plan par lots de 20
      for (let start = firstOutlineBatchCount; start < totalChapters; start += 20) {
        const end = Math.min(totalChapters, start + 20);
        const isLastBatch = end === totalChapters;
        const previousPlanDigest = collectedOutline
          .slice(-8)
          .map((c) => `${c.index}. ${c.title}: ${c.summary.slice(0, 120)}`)
          .join('\n');

        const nextOutlineRes = await withTextFallback((model) =>
          ai.interactions.create({
            model,
            system_instruction:
              `Continue the numbered chapter outline exclusively in ${lang.targetName}. ` +
              `Ensure escalating dramatic tension, fresh twists, zero repetition, and exact sequential numbering.`,
            input:
              `Title: ${String(parsed.title || '')}\n` +
              `Logline: ${String(parsed.logline || '')}\n` +
              `Total chapters: ${totalChapters} (${cfg.duration} min)\n` +
              `Recent planned chapters:\n${previousPlanDigest}\n\n` +
              `Generate chapters ${start + 1} to ${end}. ` +
              (isLastBatch
                ? `Chapter ${totalChapters} MUST deliver the final revelation/aftermath and complete resolution.`
                : `Do NOT conclude the story yet; build toward the final arc at chapter ${totalChapters}.`),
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
          })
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
    const audioAi = getAudioAiClient(req);
    try {
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim() : '';
      const lang = resolveServerLanguageLabel(req.body as Record<string, unknown>);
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
            `- ${String(c.name || '')} (${String(c.age || '')}, ${String(c.role || '')}): ${String(c.wardrobe || '')}`
        )
        .join('\n');

      const locSummary = locations
        .slice(0, 6)
        .map(
          (l: Record<string, unknown>) =>
            `- ${String(l.name || '')}: ${String(l.description || '')}`
        )
        .join('\n');

      const planBlock =
        globalPlanLines.length > 0
          ? `Global chapter plan (compact context):\n${globalPlanLines.join('\n')}\n\n`
          : '';

      const rollingSummaryBlock = rollingSummary
        ? `Short cumulative summary of chapters already written (max 5 lines — DO NOT repeat or re-introduce these events):\n${rollingSummary}\n\n`
        : '';

      const interaction = await withTextFallback((model) =>
        ai.interactions.create({
          model,
          system_instruction:
            `Tu es un narrateur et conteur d'élite pour des récits dramatiques et histoires de secrets (de 1 minute à 120 minutes). ` +
            `${langInstruction} ` +
            `RÈGLES ABSOLUES : ` +
            `1. Écris UNIQUEMENT le texte continu lu en voix off (style roman audio fluide). ` +
            `2. AUCUN titre, AUCUN intertitre, AUCUN "Chapitre", "Partie", "Étape", "Introduction" ou numéro, AUCUN markdown (#, **), AUCUNE didascalie, AUCUN crochet [...], AUCUN dialogue direct avec tirets ou nom devant une réplique (rapporte toujours les paroles en discours indirect narré). ` +
            `3. Ne résume jamais et ne répète jamais ce qui figure déjà dans le résumé cumulatif. Assure une continuité invisible comme un seul récit d'un seul tenant. ` +
            `4. ${isFinalPart ? "Apporte une vraie conclusion mémorable, émotionnelle et complète." : "Ne conclus surtout pas l'histoire ici : laisse le récit ouvert et en pleine lancée pour le chapitre suivant."} ` +
            `5. LONGUEUR IMPÉRATIVE : écris environ ${targetWords} mots (minimum strict ${Math.round(targetWords * 0.92)} mots).`,
          input:
            `Titre du projet : ${title}\n` +
            `Idée de base : ${topic}\n\n` +
            `Personnages :\n${charSummary}\n\n` +
            `Lieux :\n${locSummary}\n\n` +
            planBlock +
            rollingSummaryBlock +
            (previousTail && !isFirstPart
              ? `Dernières phrases du chapitre précédent (enchaîne DIRECTEMENT après, sans répéter ni reformuler ces phrases) :\n"""${previousTail}"""\n\n`
              : `C'est le TOUT DÉBUT de la vidéo : accroche immédiatement l'auditeur dès les 15 premières secondes avec une scène forte, un mystère concret et une tension immédiate.\n\n`) +
            `Chapitre ${chapterIndex} sur ${totalChapters} — ${chapter.title}\n` +
            `Objectif narratif : ${chapter.summary || ''}\n` +
            `Angle & tension : ${chapter.focus || ''}\n` +
            `Longueur visée : environ ${targetWords} mots (minimum ${Math.round(targetWords * 0.92)} mots). Commence directement par la première phrase de narration.`,
          store: false,
        })
      );

      let text = stripOpeningOverlap(previousTail, cleanNarrationText(interaction.output_text || ''));

      if (!text) {
        res.status(502).json({
          error: `Le chapitre ${chapterIndex}/${totalChapters} n'a retourné aucun texte. Veuillez réessayer.`,
        });
        return;
      }

      // Continuation automatique si le bloc est trop court (< 90% de la cible)
      const maxContinuations = targetWords <= 250 ? 1 : 2;
      for (let attempt = 0; attempt < maxContinuations; attempt++) {
        const currentWords = countWords(text);
        if (currentWords >= Math.round(targetWords * 0.9)) break;

        const missing = Math.max(80, targetWords - currentWords);
        const cont = await withTextFallback((model) =>
          ai.interactions.create({
            model,
            system_instruction:
              `${langInstruction} Poursuis directement ce passage de voix off en ajoutant environ ${missing} mots d'immersion, de détails concrets, de tension psychologique et de progression narrative. ` +
              `Aucun titre, aucun "Chapitre" ou "Partie", aucune didascalie, aucun markdown, aucun dialogue direct avec tirets. ` +
              `Ne répète pas les dernières phrases données : écris uniquement la suite fluide.${
                isFinalPart ? ' Termine sur une vraie chute émotionnelle.' : " Ne conclus pas l'histoire."
              }`,
            input: `Chapitre ${chapterIndex}/${totalChapters} — suite demandée immédiatement après :\n"""${text.slice(-900)}"""`,
            store: false,
          })
        );
        const extra = stripOpeningOverlap(text, cleanNarrationText(cont.output_text || ''));
        if (extra) {
          text = `${text}\n\n${extra}`;
        } else {
          break;
        }
      }

      // Mise à jour compacte du résumé cumulatif (5 lignes max) pour préserver la mémoire sur 30 à 120 minutes
      let nextRollingSummary = rollingSummary;
      if (!isFinalPart && totalChapters >= 2) {
        try {
          const sumRes = await withTextFallback((model) =>
            ai.interactions.create({
              model,
              system_instruction:
                `Merge the existing story summary with the newly written chapter into a tight cumulative summary in ${lang.targetName} (or concise French/English). ` +
                `STRICT LIMIT: MAXIMUM 5 short lines total (under 500 characters). Keep only key revelations, character state, locations, and unresolved clues.`,
              input:
                `Previous summary:\n${rollingSummary || '(none yet)'}\n\n` +
                `Chapter ${chapterIndex}/${totalChapters} (${chapter.title}):\n${text.slice(0, 2600)}`,
              store: false,
            })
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

  // 4a. Découpage par lots de 15 scènes (utilisé par le client pour les vidéos courtes à 120 min sans blocage)
  app.post('/api/studio/scenes-batch', async (req: Request, res: Response) => {
    if (!ensureApiKey(req, res)) return;
    const ai = getAiClient(req);
    const audioAi = getAudioAiClient(req);
    try {
      const visualStyle = parseVisualStyle(req.body?.visualStyle);
      const aspectRatio = parseAspectRatio(req.body?.aspectRatio);
      const characters = Array.isArray(req.body?.characters)
        ? (req.body.characters as Array<{ name: string; promptAnchorEn: string }>)
        : [];
      const locations = Array.isArray(req.body?.locations)
        ? (req.body.locations as Array<{ name: string; promptAnchorEn: string }>)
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
        .map((c) => `- ${c.name}: ${c.promptAnchorEn}`)
        .join('\n');
      const locListText = locations
        .map((l) => `- ${l.name}: ${l.promptAnchorEn}`)
        .join('\n');

      const batchInput = rawBatch
        .map((c) => `Scene ${c.number}: "${String(c.scriptExcerpt || '').slice(0, 420)}"`)
        .join('\n');

      const interaction = await withTextFallback((model) =>
        ai.interactions.create({
          model,
          system_instruction:
            `You are a cinematic storyboard director preparing image prompts in ENGLISH for CapCut editing. ` +
            `For every numbered scene below, return a JSON object with an array "scenes". ` +
            `Use ONLY exact character names from the Character Bible and exact location names from the Location Bible when they appear. ` +
            `Write imagePromptEn STRICTLY in vivid, detailed English describing action, facial expression, emotion, camera framing, lighting, props, and atmosphere, styled as: ${VISUAL_STYLE_EN[visualStyle]}. ` +
            `Do NOT include text overlays or subtitles in prompts. ` +
            `For cameraMotion, pick strictly one of: "Zoom lent avant", "Zoom arrière", "Panoramique gauche → droite", "Panoramique droite → gauche".`,
          input:
            `CHARACTER BIBLE (fixed visual anchors):\n${charListText}\n\n` +
            `LOCATION BIBLE (fixed visual anchors):\n${locListText}\n\n` +
            `ASPECT RATIO: ${aspectRatio}\n\n` +
            `SCENES TO VISUALIZE:\n${batchInput}`,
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
        })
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
            (aspectRatio === '9:16' ? 'Plan vertical serré' : 'Plan large cinématographique'),
          cameraMotion: motion,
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

  // 4b. Découpage complet (par lots internes de 15 scènes) pour compatibilité directe
  app.post('/api/studio/scenes', async (req: Request, res: Response) => {
    if (!ensureApiKey(req, res)) return;
    const ai = getAiClient(req);
    const audioAi = getAudioAiClient(req);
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

        const interaction = await withTextFallback((model) =>
          ai.interactions.create({
            model,
            system_instruction:
              `You are a cinematic storyboard director preparing image prompts in ENGLISH for CapCut editing. ` +
              `For every numbered scene below, return a JSON object with an array "scenes". ` +
              `Use ONLY exact character names from the Character Bible and exact location names from the Location Bible when they appear. ` +
              `Write imagePromptEn STRICTLY in vivid, detailed English describing action, facial expression, emotion, camera framing, lighting, props, and atmosphere, styled as: ${VISUAL_STYLE_EN[visualStyle]}. ` +
              `Do NOT include text overlays or subtitles in prompts. ` +
              `For cameraMotion, pick strictly one of: "Zoom lent avant", "Zoom arrière", "Panoramique gauche → droite", "Panoramique droite → gauche".`,
            input:
              `CHARACTER BIBLE (fixed visual anchors):\n${charListText}\n\n` +
              `LOCATION BIBLE (fixed visual anchors):\n${locListText}\n\n` +
              `ASPECT RATIO: ${aspectRatio}\n\n` +
              `SCENES TO VISUALIZE:\n${batchInput}`,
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
          })
        );

        const parsed = safeJsonParse<{ scenes?: Array<(typeof metaByNum extends Map<number, infer V> ? V : never)> }>(
          interaction.output_text,
          { scenes: [] }
        );
        for (const item of Array.isArray(parsed.scenes) ? parsed.scenes : []) {
          if (item && typeof item.number === 'number') {
            metaByNum.set(item.number, item);
          }
        }
      }

      const scenes = chunks.map((chunk, idx) => {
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
          scriptExcerpt: chunk.excerpt,
          charactersPresent: charNames,
          locationName: locName,
          emotion: meta?.emotion || 'Tension dramatique',
          lighting: meta?.lighting || 'Éclairage contrasté cinématographique',
          framing:
            meta?.framing ||
            (aspectRatio === '9:16' ? 'Plan vertical serré' : 'Plan large cinématographique'),
          cameraMotion: motion,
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
    const audioAi = getAudioAiClient(req);
    try {
      const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
      const aspectRatio = parseAspectRatio(req.body?.aspectRatio);
      if (prompt.length < 10 || prompt.length > 3500) {
        res.status(400).json({ error: 'Prompt d’image invalide.' });
        return;
      }

      const interaction = await ai.interactions.create({
        model: IMAGE_MODEL,
        input: prompt,
        response_format: {
          type: 'image',
          aspect_ratio: aspectRatio,
        },
        store: false,
      });

      const img = interaction.output_image;
      if (!img?.data) {
        res.status(502).json({
          error:
            "Aucune image n'a été retournée par le modèle. Vérifiez que votre clé API autorise la génération d'images.",
        });
        return;
      }
      const mimeType = img.mime_type || 'image/png';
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
    const audioAi = getAudioAiClient(req);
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

      const interaction = await audioAi.interactions.create({
        model: TTS_MODEL,
        input: [
          {
            type: 'text',
            text,
            annotations: [
              {
                type: 'speech_metadata',
                style: `Dramatic documentary narrator speaking naturally in ${lang.targetName}, calm, clear, engaging storytelling cadence`,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: lang.bcp47,
              voice,
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({
          error: 'La synthèse vocale n’a retourné aucun audio. Veuillez réessayer.',
        });
        return;
      }

      res.json({
        audioUrl: `data:${audio.mime_type || 'audio/wav'};base64,${audio.data}`,
        mimeType: audio.mime_type || 'audio/wav',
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
    const audioAi = getAudioAiClient(req);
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

      // Traduction des métadonnées (titre, logline, hook, titres des parties)
      const metaRes = await withTextFallback((model) =>
        ai.interactions.create({
          model,
          system_instruction:
            `You are a senior literary translator specializing in spoken voice-over scripts. ` +
            `Translate faithfully and naturally into ${lang.targetName} with authentic oral storytelling idioms. Return valid JSON only.`,
          input: JSON.stringify({
            title,
            logline,
            hook,
            chapterMeta: chapters.map((c) => ({ index: c.index, title: c.title, summary: c.summary })),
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
        })
      );

      const translatedMeta = safeJsonParse<{
        title?: string;
        logline?: string;
        hook?: string;
        chapterMeta?: Array<{ index: number; title: string; summary: string }>;
      }>(metaRes.output_text, {});

      // Traduction des 4 parties en parallèle pour rapidité et intégrité du volume
      const translatedChapters = await Promise.all(
        chapters.map(async (ch) => {
          const chRes = await withTextFallback((model) =>
            ai.interactions.create({
              model,
              system_instruction:
                `Translate this continuous voice-over narration script faithfully and naturally into ${lang.targetName}. ` +
                `Keep the EXACT emotional tone, narrative length, and paragraph structure. ` +
                `NO headings, NO "Chapter"/"Part" labels, NO markdown, NO stage directions, NO brackets.`,
              input: ch.text,
              store: false,
            })
          );
          const metaItem = translatedMeta.chapterMeta?.find((m) => m.index === ch.index);
          const cleanText = cleanNarrationText(chRes.output_text || ch.text);
          return {
            index: ch.index,
            title: metaItem?.title || ch.title,
            summary: metaItem?.summary || ch.summary,
            text: cleanText,
            wordCount: countWords(cleanText),
          };
        })
      );

      // Traduction des extraits de scènes pour synchroniser immédiatement les sous-titres .srt (prompts visuels inchangés)
      let translatedExcerpts = sceneExcerpts;
      if (sceneExcerpts.length > 0) {
        const scenesRes = await withTextFallback((model) =>
          ai.interactions.create({
            model,
            system_instruction:
              `Translate each numbered narration excerpt into natural spoken ${lang.targetName} for video subtitles (.srt). ` +
              `Preserve exact scene numbers and return JSON only.`,
            input: JSON.stringify({ excerpts: sceneExcerpts }),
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
          })
        );
        const parsedScenes = safeJsonParse<{
          excerpts?: Array<{ number: number; scriptExcerpt: string }>;
        }>(scenesRes.output_text, {});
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
      const inputPayload = imgMatch
        ? [
            { type: 'text' as const, text: `${textPrompt}\n\nAlso note the visual framing/contrast takeaway of the attached thumbnail.` },
            { type: 'image' as const, data: imgMatch[2], mime_type: imgMatch[1] },
          ]
        : textPrompt;

      const interaction = await withTextFallback((model) =>
        ai.interactions.create({
          model,
          system_instruction:
            `You are a senior viral storytelling strategist. Extract narrative mechanics only (hook 0-15s, tension escalation, turning point, scene pacing, emotional angle, optional thumbnail takeaway) and invent a 100% original story in ${languageName}.`,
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
        })
      );

      const parsed = safeJsonParse<Record<string, unknown>>(interaction.output_text, {});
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

      const interaction = await withTextFallback((model) =>
        ai.interactions.create({
          model,
          system_instruction:
            `You are a high-CTR thumbnail director. Generate exactly 3 ultra-contrasted thumbnail concepts reusing the locked character visual anchors. ` +
            `Emotional close-up, visible trigger clue, dramatic lighting, negative space for text. ` +
            `"overlayText" in ${languageName}: 2 to 4 words MAX. "angleLabel" in ${languageName}. ` +
            `"promptEn" strictly in ENGLISH ending with "no text, no letters, no watermark".`,
          input:
            `Title: ${title}\nLogline: ${logline}\nHook: ${hook}\nFormat: ${format}\nStyle: ${VISUAL_STYLE_EN[visualStyle]}\n\n` +
            `CHARACTERS:\n${charAnchors}\n\nLOCATIONS:\n${locAnchors}`,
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
        })
      );

      const parsed = safeJsonParse<{
        concepts?: Array<{ angleLabel?: string; overlayText?: string; promptEn?: string }>;
      }>(interaction.output_text, { concepts: [] });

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

      const interaction = await withTextFallback((model) =>
        ai.interactions.create({
          model,
          system_instruction:
            `You are a YouTube & social storytelling growth strategist. Write EXCLUSIVELY in ${languageName}. ` +
            `Return 5 honest click-worthy titles, a structured descriptionIntro (no timestamps), and exactly 12 mixed hashtags starting with #.`,
          input:
            `Title: ${title}\nDuration: ${durationMinutes} min\nLogline: ${logline}\nHook: ${hook}\n\n` +
            `Script digest:\n"""${scriptDigest.slice(0, 4500)}"""`,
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
        })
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
      const inputPayload = imgMatch
        ? [
            {
              type: 'text' as const,
              text: `${textPrompt}\n\nAlso analyze the attached screenshot of the channel grid.`,
            },
            { type: 'image' as const, data: imgMatch[2], mime_type: imgMatch[1] },
          ]
        : textPrompt;

      const interaction = await withTextFallback((model) =>
        ai.interactions.create({
          model,
          system_instruction:
            `You are a senior YouTube, TikTok, Instagram Reels & Facebook growth strategist. ` +
            `Deliver a crisp, actionable channel audit exclusively in ${languageName} with recurringThemes (3-5), ` +
            `winningFormatAndDuration, titleAndThumbnailStyle, recommendedCadence, takeawaySummary, and EXACTLY 5 originalIdeas (title, pitch, suggestedDurationMin 1-60).`,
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
        })
      );

      const parsed = safeJsonParse<{
        recurringThemes?: string[];
        winningFormatAndDuration?: string;
        titleAndThumbnailStyle?: string;
        recommendedCadence?: string;
        takeawaySummary?: string;
        originalIdeas?: Array<{ title?: string; pitch?: string; suggestedDurationMin?: number }>;
      }>(interaction.output_text, {});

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
