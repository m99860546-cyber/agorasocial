export const TRANSCRIPT_ENDPOINT = '';
export const YOUTUBE_API_KEY = '';

export const TRANSCRIPT_ENDPOINT_STORAGE_KEY = 'studio_video_10plus_transcript_endpoint_v1';
export const YOUTUBE_API_KEY_STORAGE_KEY = 'youtubeApiKey';
const LEGACY_YOUTUBE_API_KEY_STORAGE_KEY = 'studio_video_10plus_youtube_api_key_v1';
export const NETWORK_TIMEOUT_MS = 15_000;

export type SocialPlatform = 'youtube' | 'tiktok' | 'instagram' | 'facebook' | 'unknown';
export type SocialLinkType = 'video' | 'channel' | 'unknown';

export interface DetectedSocialLink {
  rawUrl: string;
  normalizedUrl: string;
  platform: SocialPlatform;
  linkType: SocialLinkType;
  isValidUrl: boolean;
  videoId?: string;
  handleOrId?: string;
}

export interface FetchedVideoInfo {
  ok: boolean;
  source: 'relay' | 'oembed' | 'manual';
  title?: string;
  authorName?: string;
  transcript?: string;
  thumbnailUrl?: string;
  error?: string;
  timedOut?: boolean;
}

export interface ChannelVideoEntry {
  id: string;
  title: string;
  durationFormatted: string;
  durationSeconds: number;
  viewCount: number;
  publishedAt: string;
}

export interface FetchedChannelResult {
  ok: boolean;
  channelId?: string;
  channelTitle?: string;
  videos: ChannelVideoEntry[];
  error?: string;
  timedOut?: boolean;
}

function getSafeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadTranscriptEndpoint(): string {
  try {
    const storage = getSafeStorage();
    const saved = storage?.getItem(TRANSCRIPT_ENDPOINT_STORAGE_KEY);
    if (typeof saved === 'string' && saved.trim()) {
      return saved.trim();
    }
  } catch {
    // ignore storage errors
  }
  return TRANSCRIPT_ENDPOINT;
}

export function saveTranscriptEndpoint(value: string): void {
  try {
    const storage = getSafeStorage();
    if (!storage) return;
    const cleaned = value.trim();
    if (cleaned) {
      storage.setItem(TRANSCRIPT_ENDPOINT_STORAGE_KEY, cleaned);
    } else {
      storage.removeItem(TRANSCRIPT_ENDPOINT_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function loadYoutubeApiKey(): string {
  try {
    const storage = getSafeStorage();
    const saved = storage?.getItem(YOUTUBE_API_KEY_STORAGE_KEY);
    if (typeof saved === 'string' && saved.trim()) {
      return saved.trim();
    }
    const legacy = storage?.getItem(LEGACY_YOUTUBE_API_KEY_STORAGE_KEY);
    if (typeof legacy === 'string' && legacy.trim()) {
      return legacy.trim();
    }
  } catch {
    // ignore storage errors
  }
  return YOUTUBE_API_KEY;
}

export function saveYoutubeApiKey(value: string): void {
  try {
    const storage = getSafeStorage();
    if (!storage) return;
    const cleaned = value.trim();
    if (cleaned) {
      storage.setItem(YOUTUBE_API_KEY_STORAGE_KEY, cleaned);
    } else {
      storage.removeItem(YOUTUBE_API_KEY_STORAGE_KEY);
    }
    storage.removeItem(LEGACY_YOUTUBE_API_KEY_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function normalizeUrlCandidate(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/:?#]|$)/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

export function getPlatformLabel(platform: SocialPlatform): string {
  switch (platform) {
    case 'youtube':
      return 'YouTube';
    case 'tiktok':
      return 'TikTok';
    case 'instagram':
      return 'Instagram';
    case 'facebook':
      return 'Facebook';
    default:
      return '';
  }
}

export function detectSocialLink(rawUrl: string): DetectedSocialLink {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      rawUrl: '',
      normalizedUrl: '',
      platform: 'unknown',
      linkType: 'unknown',
      isValidUrl: false,
    };
  }

  const candidate = normalizeUrlCandidate(trimmed);
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return {
      rawUrl: trimmed,
      normalizedUrl: candidate,
      platform: 'unknown',
      linkType: 'unknown',
      isValidUrl: false,
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      rawUrl: trimmed,
      normalizedUrl: candidate,
      platform: 'unknown',
      linkType: 'unknown',
      isValidUrl: false,
    };
  }

  const host = parsed.hostname.toLowerCase().replace(/^(www|m|mobile|web|music)\./, '');
  const path = parsed.pathname.replace(/\/+$/, '') || '/';
  const segments = path.split('/').filter(Boolean);

  // YouTube
  if (host === 'youtu.be') {
    const vid = segments[0];
    return {
      rawUrl: trimmed,
      normalizedUrl: parsed.toString(),
      platform: 'youtube',
      linkType: vid ? 'video' : 'unknown',
      isValidUrl: true,
      videoId: vid || undefined,
    };
  }

  if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtube-nocookie.com') {
    const watchId = parsed.searchParams.get('v');
    if (watchId) {
      return {
        rawUrl: trimmed,
        normalizedUrl: parsed.toString(),
        platform: 'youtube',
        linkType: 'video',
        isValidUrl: true,
        videoId: watchId,
      };
    }

    const first = segments[0]?.toLowerCase() || '';
    if ((first === 'shorts' || first === 'live' || first === 'embed' || first === 'v') && segments[1]) {
      return {
        rawUrl: trimmed,
        normalizedUrl: parsed.toString(),
        platform: 'youtube',
        linkType: 'video',
        isValidUrl: true,
        videoId: segments[1],
      };
    }

    if (first.startsWith('@')) {
      return {
        rawUrl: trimmed,
        normalizedUrl: parsed.toString(),
        platform: 'youtube',
        linkType: 'channel',
        isValidUrl: true,
        handleOrId: segments[0],
      };
    }

    if ((first === 'channel' || first === 'c' || first === 'user') && segments[1]) {
      return {
        rawUrl: trimmed,
        normalizedUrl: parsed.toString(),
        platform: 'youtube',
        linkType: 'channel',
        isValidUrl: true,
        handleOrId: segments[1],
      };
    }

    if (segments.length === 1 && !['feed', 'results', 'playlist', 'gaming', 'premium'].includes(first)) {
      return {
        rawUrl: trimmed,
        normalizedUrl: parsed.toString(),
        platform: 'youtube',
        linkType: 'channel',
        isValidUrl: true,
        handleOrId: segments[0],
      };
    }

    return {
      rawUrl: trimmed,
      normalizedUrl: parsed.toString(),
      platform: 'youtube',
      linkType: 'unknown',
      isValidUrl: true,
    };
  }

  // TikTok
  if (host === 'vm.tiktok.com' || host === 'vt.tiktok.com') {
    return {
      rawUrl: trimmed,
      normalizedUrl: parsed.toString(),
      platform: 'tiktok',
      linkType: 'video',
      isValidUrl: true,
    };
  }

  if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
    const first = segments[0] || '';
    const second = segments[1]?.toLowerCase() || '';
    if (first.startsWith('@') && (second === 'video' || second === 'photo') && segments[2]) {
      return {
        rawUrl: trimmed,
        normalizedUrl: parsed.toString(),
        platform: 'tiktok',
        linkType: 'video',
        isValidUrl: true,
        videoId: segments[2],
        handleOrId: first,
      };
    }
    if (first === 't' && segments[1]) {
      return {
        rawUrl: trimmed,
        normalizedUrl: parsed.toString(),
        platform: 'tiktok',
        linkType: 'video',
        isValidUrl: true,
      };
    }
    if (first.startsWith('@')) {
      return {
        rawUrl: trimmed,
        normalizedUrl: parsed.toString(),
        platform: 'tiktok',
        linkType: 'channel',
        isValidUrl: true,
        handleOrId: first,
      };
    }
    return {
      rawUrl: trimmed,
      normalizedUrl: parsed.toString(),
      platform: 'tiktok',
      linkType: 'unknown',
      isValidUrl: true,
    };
  }

  // Instagram
  if (host === 'instagram.com' || host.endsWith('.instagram.com') || host === 'instagr.am') {
    const first = segments[0]?.toLowerCase() || '';
    const second = segments[1]?.toLowerCase() || '';
    if (
      (first === 'reel' || first === 'reels' || first === 'p' || first === 'tv') &&
      segments[1]
    ) {
      return {
        rawUrl: trimmed,
        normalizedUrl: parsed.toString(),
        platform: 'instagram',
        linkType: 'video',
        isValidUrl: true,
        videoId: segments[1],
      };
    }
    if (
      segments.length >= 2 &&
      (second === 'reel' || second === 'reels' || second === 'p' || second === 'tv') &&
      segments[2]
    ) {
      return {
        rawUrl: trimmed,
        normalizedUrl: parsed.toString(),
        platform: 'instagram',
        linkType: 'video',
        isValidUrl: true,
        videoId: segments[2],
        handleOrId: segments[0],
      };
    }
    if (
      segments.length >= 1 &&
      !['explore', 'accounts', 'about', 'direct', 'stories', 'developer', 'legal'].includes(first)
    ) {
      return {
        rawUrl: trimmed,
        normalizedUrl: parsed.toString(),
        platform: 'instagram',
        linkType: 'channel',
        isValidUrl: true,
        handleOrId: segments[0],
      };
    }
    return {
      rawUrl: trimmed,
      normalizedUrl: parsed.toString(),
      platform: 'instagram',
      linkType: 'unknown',
      isValidUrl: true,
    };
  }

  // Facebook
  if (host === 'fb.watch') {
    return {
      rawUrl: trimmed,
      normalizedUrl: parsed.toString(),
      platform: 'facebook',
      linkType: 'video',
      isValidUrl: true,
      videoId: segments[0] || undefined,
    };
  }

  if (host === 'facebook.com' || host.endsWith('.facebook.com') || host === 'fb.com') {
    const first = segments[0]?.toLowerCase() || '';
    const watchParam = parsed.searchParams.get('v');
    if ((first === 'watch' && watchParam) || first === 'reel' || first === 'videos') {
      return {
        rawUrl: trimmed,
        normalizedUrl: parsed.toString(),
        platform: 'facebook',
        linkType: 'video',
        isValidUrl: true,
        videoId: watchParam || segments[1] || undefined,
      };
    }
    if (first === 'share' && (segments[1] === 'v' || segments[1] === 'r')) {
      return {
        rawUrl: trimmed,
        normalizedUrl: parsed.toString(),
        platform: 'facebook',
        linkType: 'video',
        isValidUrl: true,
      };
    }
    if (segments.includes('videos') || segments.includes('reels')) {
      return {
        rawUrl: trimmed,
        normalizedUrl: parsed.toString(),
        platform: 'facebook',
        linkType: 'video',
        isValidUrl: true,
      };
    }
    if (segments.length >= 1) {
      return {
        rawUrl: trimmed,
        normalizedUrl: parsed.toString(),
        platform: 'facebook',
        linkType: 'channel',
        isValidUrl: true,
        handleOrId: parsed.searchParams.get('id') || segments[0],
      };
    }
    return {
      rawUrl: trimmed,
      normalizedUrl: parsed.toString(),
      platform: 'facebook',
      linkType: 'unknown',
      isValidUrl: true,
    };
  }

  return {
    rawUrl: trimmed,
    normalizedUrl: parsed.toString(),
    platform: 'unknown',
    linkType: 'unknown',
    isValidUrl: true,
  };
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs: number = NETWORK_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = init.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timerId = globalThis.setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    globalThis.clearTimeout(timerId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

function isAbortLikeError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String((err as { name: unknown }).name) : '';
  const msg = 'message' in err ? String((err as { message: unknown }).message).toLowerCase() : '';
  return name === 'AbortError' || msg.includes('aborted');
}

export async function fetchVideoMetadataOrTranscript(
  rawUrl: string,
  transcriptEndpoint: string
): Promise<FetchedVideoInfo> {
  const detected = detectSocialLink(rawUrl);
  if (!detected.isValidUrl) {
    return {
      ok: false,
      source: 'manual',
      error: 'URL invalide.',
    };
  }

  const endpoint = transcriptEndpoint.trim();
  if (endpoint) {
    try {
      const normalizedEndpoint = normalizeUrlCandidate(endpoint);
      const res = await fetchWithTimeout(normalizedEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: detected.normalizedUrl }),
      });

      if (!res.ok) {
        return {
          ok: false,
          source: 'relay',
          error: `HTTP ${res.status}`,
        };
      }

      const data = (await res.json()) as Record<string, unknown>;
      const transcriptCandidate =
        typeof data.transcript === 'string'
          ? data.transcript
          : typeof data.text === 'string'
            ? data.text
            : typeof data.subtitles === 'string'
              ? data.subtitles
              : Array.isArray(data.segments)
                ? data.segments
                    .map((seg) =>
                      seg && typeof seg === 'object' && 'text' in seg
                        ? String((seg as { text: unknown }).text || '')
                        : ''
                    )
                    .filter(Boolean)
                    .join(' ')
                : '';

      const title = typeof data.title === 'string' ? data.title.trim() : undefined;
      const authorName =
        typeof data.author_name === 'string'
          ? data.author_name.trim()
          : typeof data.author === 'string'
            ? data.author.trim()
            : undefined;
      const thumbnailUrl =
        typeof data.thumbnailUrl === 'string'
          ? data.thumbnailUrl.trim()
          : typeof data.thumbnail_url === 'string'
            ? data.thumbnail_url.trim()
            : typeof data.thumbnail === 'string'
              ? data.thumbnail.trim()
              : undefined;

      return {
        ok: true,
        source: 'relay',
        title,
        authorName,
        transcript: transcriptCandidate.trim() || undefined,
        thumbnailUrl,
      };
    } catch (err) {
      const timedOut = isAbortLikeError(err);
      return {
        ok: false,
        source: 'relay',
        timedOut,
        error: timedOut
          ? 'Timeout (15 s)'
          : err instanceof Error
            ? err.message
            : 'Network error',
      };
    }
  }

  // Fallback oEmbed public YouTube
  if (detected.platform === 'youtube') {
    try {
      const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(detected.normalizedUrl)}&format=json`;
      const res = await fetchWithTimeout(oembedUrl, { method: 'GET' });
      if (!res.ok) {
        return {
          ok: false,
          source: 'manual',
          error: `oEmbed HTTP ${res.status}`,
        };
      }
      const data = (await res.json()) as {
        title?: string;
        author_name?: string;
        thumbnail_url?: string;
      };
      return {
        ok: true,
        source: 'oembed',
        title: typeof data.title === 'string' ? data.title.trim() : undefined,
        authorName: typeof data.author_name === 'string' ? data.author_name.trim() : undefined,
        thumbnailUrl: typeof data.thumbnail_url === 'string' ? data.thumbnail_url.trim() : undefined,
      };
    } catch (err) {
      const timedOut = isAbortLikeError(err);
      return {
        ok: false,
        source: 'manual',
        timedOut,
        error: timedOut
          ? 'Timeout (15 s)'
          : err instanceof Error
            ? err.message
            : 'Network error',
      };
    }
  }

  return {
    ok: false,
    source: 'manual',
  };
}

export function parseIso8601DurationSeconds(iso: string): number {
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/i);
  if (!match) return 0;
  const h = Number(match[1] || 0);
  const m = Number(match[2] || 0);
  const s = Number(match[3] || 0);
  return h * 3600 + m * 60 + s;
}

export function formatSecondsCompact(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export async function fetchYoutubeChannelVideos(
  rawUrl: string,
  apiKey: string
): Promise<FetchedChannelResult> {
  const cleanedKey = apiKey.trim();
  if (!cleanedKey) {
    return { ok: false, videos: [], error: 'YOUTUBE_API_KEY manquante.' };
  }

  const detected = detectSocialLink(rawUrl);
  if (!detected.isValidUrl || detected.platform !== 'youtube') {
    return { ok: false, videos: [], error: 'Lien YouTube invalide.' };
  }

  try {
    let channelLookupUrl = '';
    const path = new URL(detected.normalizedUrl).pathname.replace(/\/+$/, '');
    const segments = path.split('/').filter(Boolean);
    const first = segments[0] || '';

    if (first.toLowerCase() === 'channel' && segments[1]) {
      channelLookupUrl = `https://www.googleapis.com/youtube/v3/channels?part=snippet,contentDetails&id=${encodeURIComponent(segments[1])}&key=${encodeURIComponent(cleanedKey)}`;
    } else if (first.startsWith('@')) {
      channelLookupUrl = `https://www.googleapis.com/youtube/v3/channels?part=snippet,contentDetails&forHandle=${encodeURIComponent(first)}&key=${encodeURIComponent(cleanedKey)}`;
    } else if (first.toLowerCase() === 'user' && segments[1]) {
      channelLookupUrl = `https://www.googleapis.com/youtube/v3/channels?part=snippet,contentDetails&forUsername=${encodeURIComponent(segments[1])}&key=${encodeURIComponent(cleanedKey)}`;
    } else {
      const query = detected.handleOrId || segments[0] || rawUrl.trim();
      const searchUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=channel&maxResults=1&q=${encodeURIComponent(query)}&key=${encodeURIComponent(cleanedKey)}`;
      const searchRes = await fetchWithTimeout(searchUrl);
      if (!searchRes.ok) {
        return { ok: false, videos: [], error: `YouTube API HTTP ${searchRes.status}` };
      }
      const searchJson = (await searchRes.json()) as {
        items?: Array<{ id?: { channelId?: string } }>;
      };
      const foundId = searchJson.items?.[0]?.id?.channelId;
      if (!foundId) {
        return { ok: false, videos: [], error: 'Chaîne YouTube introuvable.' };
      }
      channelLookupUrl = `https://www.googleapis.com/youtube/v3/channels?part=snippet,contentDetails&id=${encodeURIComponent(foundId)}&key=${encodeURIComponent(cleanedKey)}`;
    }

    const chRes = await fetchWithTimeout(channelLookupUrl);
    if (!chRes.ok) {
      return { ok: false, videos: [], error: `YouTube API HTTP ${chRes.status}` };
    }
    const chJson = (await chRes.json()) as {
      items?: Array<{
        id?: string;
        snippet?: { title?: string };
        contentDetails?: { relatedPlaylists?: { uploads?: string } };
      }>;
    };
    const channelItem = chJson.items?.[0];
    const uploadsId = channelItem?.contentDetails?.relatedPlaylists?.uploads;
    if (!uploadsId) {
      return { ok: false, videos: [], error: 'Impossible de trouver les vidéos récentes.' };
    }

    const playlistUrl = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=10&playlistId=${encodeURIComponent(uploadsId)}&key=${encodeURIComponent(cleanedKey)}`;
    const plRes = await fetchWithTimeout(playlistUrl);
    if (!plRes.ok) {
      return { ok: false, videos: [], error: `YouTube API HTTP ${plRes.status}` };
    }
    const plJson = (await plRes.json()) as {
      items?: Array<{
        snippet?: {
          resourceId?: { videoId?: string };
          title?: string;
          publishedAt?: string;
        };
      }>;
    };
    const videoIds = (plJson.items || [])
      .map((item) => item.snippet?.resourceId?.videoId || '')
      .filter(Boolean);

    if (videoIds.length === 0) {
      return {
        ok: true,
        channelId: channelItem?.id,
        channelTitle: channelItem?.snippet?.title,
        videos: [],
      };
    }

    const statsUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,statistics&id=${encodeURIComponent(videoIds.join(','))}&key=${encodeURIComponent(cleanedKey)}`;
    const statsRes = await fetchWithTimeout(statsUrl);
    if (!statsRes.ok) {
      return { ok: false, videos: [], error: `YouTube API HTTP ${statsRes.status}` };
    }
    const statsJson = (await statsRes.json()) as {
      items?: Array<{
        id?: string;
        snippet?: { title?: string; publishedAt?: string };
        contentDetails?: { duration?: string };
        statistics?: { viewCount?: string };
      }>;
    };

    const videos: ChannelVideoEntry[] = (statsJson.items || []).map((item) => {
      const durSec = parseIso8601DurationSeconds(item.contentDetails?.duration || '');
      return {
        id: item.id || '',
        title: item.snippet?.title || 'Sans titre',
        durationSeconds: durSec,
        durationFormatted: formatSecondsCompact(durSec),
        viewCount: Number(item.statistics?.viewCount || 0) || 0,
        publishedAt: item.snippet?.publishedAt || '',
      };
    });

    return {
      ok: true,
      channelId: channelItem?.id,
      channelTitle: channelItem?.snippet?.title,
      videos,
    };
  } catch (err) {
    const timedOut = isAbortLikeError(err);
    return {
      ok: false,
      videos: [],
      timedOut,
      error: timedOut
        ? 'Timeout (15 s)'
        : err instanceof Error
          ? err.message
          : 'Erreur réseau YouTube API.',
    };
  }
}

export function formatChannelVideosForAudit(videos: ChannelVideoEntry[]): string {
  return videos
    .map((v) => {
      const views = v.viewCount > 0 ? ` — ${v.viewCount.toLocaleString('fr-FR')} vues` : '';
      const dur = v.durationFormatted ? ` (${v.durationFormatted})` : '';
      return `${v.title}${dur}${views}`;
    })
    .join('\n');
}
