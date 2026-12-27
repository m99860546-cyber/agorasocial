export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

export const FALLBACK_GEMINI_MODELS: ReadonlyArray<string> = [
  'gemini-3.8-flash',
  'gemini-3.5-flash',
];

export const GEMINI_MODEL_CANDIDATES: ReadonlyArray<string> = [
  DEFAULT_GEMINI_MODEL,
  ...FALLBACK_GEMINI_MODELS,
];

export class GeminiModelError extends Error {
  model: string;
  apiMessage: string;
  isNotFound: boolean;
  originalError: unknown;

  constructor(
    model: string,
    apiMessage: string,
    isNotFound: boolean,
    originalError: unknown
  ) {
    super(`Dernier modèle testé : ${model} — ${apiMessage}`);
    this.name = 'GeminiModelError';
    this.model = model;
    this.apiMessage = apiMessage;
    this.isNotFound = isNotFound;
    this.originalError = originalError;
  }
}

export function extractApiErrorMessage(err: unknown): string {
  if (err instanceof GeminiModelError) return err.apiMessage;
  if (err instanceof Error && err.message.trim()) return err.message.trim();
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = String((err as { message: unknown }).message || '').trim();
    if (msg) return msg;
  }
  return String(err || 'Erreur inconnue de l’API Gemini.').trim();
}

export function isModelNotFoundError(err: unknown): boolean {
  if (err instanceof GeminiModelError) return err.isNotFound;
  if (err && typeof err === 'object') {
    const rec = err as { status?: unknown; statusCode?: unknown; code?: unknown };
    if (rec.status === 404 || rec.statusCode === 404 || rec.code === 404) {
      return true;
    }
  }
  const msg = extractApiErrorMessage(err).toLowerCase();
  return (
    msg.includes('404') ||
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
 * Essaie DEFAULT_GEMINI_MODEL puis bascule automatiquement sur FALLBACK_GEMINI_MODELS
 * uniquement lorsque l'API renvoie une erreur 404 (modèle introuvable ou indisponible).
 * Conserve et propage le nom exact du dernier modèle testé ainsi que le message renvoyé par l'API.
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
      const is404 = isModelNotFoundError(err);
      const hasNext = i < candidates.length - 1;

      if (is404 && hasNext) {
        continue;
      }

      throw new GeminiModelError(model, apiMessage, is404, err);
    }
  }

  throw new GeminiModelError(
    lastModel,
    extractApiErrorMessage(lastErr),
    isModelNotFoundError(lastErr),
    lastErr
  );
}
