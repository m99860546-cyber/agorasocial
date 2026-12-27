import type { ExternalKeyProvider } from './videoEngines';

export interface OptionalApiKeys {
  gemini: string;
  fal: string;
  runway: string;
  openai: string;
  youtubeApiKey: string;
}

const KEYS_STORAGE_ID = 'studio_video_10plus_optional_keys_v1';
export const YOUTUBE_API_KEY_LOCAL_STORAGE_KEY = 'youtubeApiKey';
const LEGACY_YOUTUBE_KEY = 'studio_video_10plus_youtube_api_key_v1';

export const EMPTY_OPTIONAL_KEYS: OptionalApiKeys = {
  gemini: '',
  fal: '',
  runway: '',
  openai: '',
  youtubeApiKey: '',
};

function readStoredYoutubeKey(): string {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return '';
    const direct = window.localStorage.getItem(YOUTUBE_API_KEY_LOCAL_STORAGE_KEY);
    if (typeof direct === 'string' && direct.trim()) return direct.trim();
    const legacy = window.localStorage.getItem(LEGACY_YOUTUBE_KEY);
    if (typeof legacy === 'string' && legacy.trim()) return legacy.trim();
  } catch {
    // ignore storage errors
  }
  return '';
}

export function loadOptionalApiKeys(): OptionalApiKeys {
  const youtubeApiKey = readStoredYoutubeKey();
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...EMPTY_OPTIONAL_KEYS, youtubeApiKey };
    }
    const raw = window.localStorage.getItem(KEYS_STORAGE_ID);
    if (!raw) return { ...EMPTY_OPTIONAL_KEYS, youtubeApiKey };
    const parsed = JSON.parse(raw) as Partial<OptionalApiKeys>;
    return {
      gemini: typeof parsed.gemini === 'string' ? parsed.gemini.trim() : '',
      fal: typeof parsed.fal === 'string' ? parsed.fal.trim() : '',
      runway: typeof parsed.runway === 'string' ? parsed.runway.trim() : '',
      openai: typeof parsed.openai === 'string' ? parsed.openai.trim() : '',
      youtubeApiKey:
        youtubeApiKey ||
        (typeof parsed.youtubeApiKey === 'string' ? parsed.youtubeApiKey.trim() : ''),
    };
  } catch {
    return { ...EMPTY_OPTIONAL_KEYS, youtubeApiKey };
  }
}

export function saveOptionalApiKeys(keys: OptionalApiKeys): boolean {
  try {
    const cleanYoutube = typeof keys.youtubeApiKey === 'string' ? keys.youtubeApiKey.trim() : '';
    const sanitized = {
      gemini: keys.gemini.trim(),
      fal: keys.fal.trim(),
      runway: keys.runway.trim(),
      openai: keys.openai.trim(),
    };
    window.localStorage.setItem(KEYS_STORAGE_ID, JSON.stringify(sanitized));
    if (cleanYoutube) {
      window.localStorage.setItem(YOUTUBE_API_KEY_LOCAL_STORAGE_KEY, cleanYoutube);
    } else {
      window.localStorage.removeItem(YOUTUBE_API_KEY_LOCAL_STORAGE_KEY);
    }
    window.localStorage.removeItem(LEGACY_YOUTUBE_KEY);
    return true;
  } catch {
    return false;
  }
}

export function clearOptionalApiKeys(): void {
  try {
    window.localStorage.removeItem(KEYS_STORAGE_ID);
    window.localStorage.removeItem(YOUTUBE_API_KEY_LOCAL_STORAGE_KEY);
    window.localStorage.removeItem(LEGACY_YOUTUBE_KEY);
  } catch {
    // ignore
  }
}

export function hasExternalKeyForProvider(
  keys: OptionalApiKeys,
  provider: ExternalKeyProvider
): boolean {
  if (provider === 'gemini') return true;
  return Boolean(keys[provider]?.trim());
}

export function hasExternalPaidKeyConfigured(
  keys: OptionalApiKeys,
  provider: ExternalKeyProvider
): boolean {
  if (provider === 'gemini') return Boolean(keys.gemini?.trim());
  return Boolean(keys[provider]?.trim());
}
