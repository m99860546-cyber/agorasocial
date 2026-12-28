export const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';

export const FALLBACK_GEMINI_MODELS: ReadonlyArray<string> = [
  'gemini-3.5-flash-lite',
];

export const GEMINI_MODEL_CANDIDATES: ReadonlyArray<string> = [
  DEFAULT_GEMINI_MODEL,
  ...FALLBACK_GEMINI_MODELS,
];

/**
 * Nettoie une clé API Gemini saisie par l'utilisateur :
 * - supprime les espaces superflus (.trim())
 * - retire les guillemets simples, doubles ou obliques éventuels qui l'entourent
 */
export function cleanGeminiApiKey(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let cleaned = raw.trim();
  while (
    cleaned.length >= 2 &&
    ((cleaned.startsWith('"') && cleaned.endsWith('"')) ||
      (cleaned.startsWith("'") && cleaned.endsWith("'")) ||
      (cleaned.startsWith('`') && cleaned.endsWith('`')))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned;
}

export class GeminiModelError extends Error {
  model: string;
  apiMessage: string;
  statusCode: number | null;
  isNotFound: boolean;
  originalError: unknown;

  constructor(
    model: string,
    apiMessage: string,
    isNotFound: boolean,
    originalError: unknown,
    statusCode: number | null = null
  ) {
    const httpPrefix = statusCode ? `HTTP ${statusCode} · ` : '';
    super(`${httpPrefix}Modèle : ${model} — ${apiMessage}`);
    this.name = 'GeminiModelError';
    this.model = model;
    this.apiMessage = apiMessage;
    this.statusCode = statusCode;
    this.isNotFound = isNotFound;
    this.originalError = originalError;
  }
}

export function extractHttpStatusCode(err: unknown): number | null {
  if (err instanceof GeminiModelError && err.statusCode) return err.statusCode;
  if (err && typeof err === 'object') {
    const rec = err as {
      status?: unknown;
      statusCode?: unknown;
      code?: unknown;
      response?: { status?: unknown };
      error?: { code?: unknown; status?: unknown };
    };
    const candidates = [
      rec.status,
      rec.statusCode,
      rec.code,
      rec.response?.status,
      rec.error?.code,
    ];
    for (const c of candidates) {
      if (typeof c === 'number' && Number.isInteger(c) && c >= 100 && c <= 599) {
        return c;
      }
      if (typeof c === 'string') {
        const parsed = Number(c);
        if (Number.isInteger(parsed) && parsed >= 100 && parsed <= 599) {
          return parsed;
        }
      }
    }
  }
  const msg = extractApiErrorMessage(err);
  const match = msg.match(/\b(400|401|403|404|408|409|429|500|502|503|504)\b/);
  return match ? Number(match[1]) : null;
}

export function extractApiErrorMessage(err: unknown): string {
  if (err instanceof GeminiModelError) return err.apiMessage;
  if (err instanceof Error && err.message.trim()) return err.message.trim();
  if (err && typeof err === 'object') {
    const rec = err as { message?: unknown; error?: { message?: unknown } };
    if (rec.error && typeof rec.error.message === 'string' && rec.error.message.trim()) {
      return rec.error.message.trim();
    }
    if (typeof rec.message === 'string' && rec.message.trim()) {
      return rec.message.trim();
    }
  }
  return String(err || 'Erreur inconnue de l’API Gemini.').trim();
}

export function isModelNotFoundError(err: unknown): boolean {
  if (err instanceof GeminiModelError) return err.isNotFound;
  const code = extractHttpStatusCode(err);
  if (code === 404) return true;
  const msg = extractApiErrorMessage(err).toLowerCase();
  return (
    msg.includes('not_found') ||
    msg.includes('model_not_found') ||
    msg.includes('not found') ||
    msg.includes('modèle introuvable') ||
    msg.includes('does not exist') ||
    msg.includes('is not available') ||
    msg.includes('is no longer available')
  );
}

/**
 * Essaie DEFAULT_GEMINI_MODEL ('gemini-3.8-flash') puis bascule automatiquement
 * sur FALLBACK_GEMINI_MODELS (['gemini-3.5-flash-lite']) en cas d'erreur 404.
 * Conserve et propage le code HTTP, le nom exact du dernier modèle testé et le message brut de l'API.
 */
export async function callGeminiWithFallback<T>(
  invoke: (model: string) => Promise<T>,
  models: ReadonlyArray<string> = GEMINI_MODEL_CANDIDATES
): Promise<T> {
  const candidates = models.length > 0 ? models : [DEFAULT_GEMINI_MODEL];
  let lastModel = candidates[0];
  let lastErr: unknown = null;

  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    lastModel = model;
    try {
      return await invoke(model);
    } catch (err) {
      lastErr = err;
      const apiMessage = extractApiErrorMessage(err);
      const statusCode = extractHttpStatusCode(err);
      const is404 = isModelNotFoundError(err);
      const hasNext = i < candidates.length - 1;

      if (is404 && hasNext) {
        continue;
      }

      throw new GeminiModelError(model, apiMessage, is404, err, statusCode);
    }
  }

  throw new GeminiModelError(
    lastModel,
    extractApiErrorMessage(lastErr),
    isModelNotFoundError(lastErr),
    lastErr,
    extractHttpStatusCode(lastErr)
  );
}
