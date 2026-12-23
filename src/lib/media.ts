export function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSafeImageUrl(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }
  if (trimmed.startsWith('blob:')) {
    return true;
  }
  if (/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isSafeVideoUrl(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (trimmed.startsWith('blob:')) return true;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function extractYouTubeId(raw: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    parsed = new URL(withProtocol);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.replace(/^(www\.|m\.)/i, '').toLowerCase();
  const ID_RE = /^[a-zA-Z0-9_-]{11}$/;

  if (host === 'youtu.be') {
    const candidate = parsed.pathname.slice(1).split('/')[0];
    return ID_RE.test(candidate) ? candidate : null;
  }

  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const vParam = parsed.searchParams.get('v');
    if (vParam && ID_RE.test(vParam)) return vParam;

    const match = parsed.pathname.match(/^\/(shorts|embed|live)\/([a-zA-Z0-9_-]{11})(?:\/|$)/);
    if (match && ID_RE.test(match[2])) return match[2];
  }

  return null;
}

export function getYouTubeEmbedUrl(
  videoId: string,
  options: { autoplay?: boolean } = {}
): string | null {
  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return null;
  const params = new URLSearchParams({
    rel: '0',
    playsinline: '1',
  });
  if (options.autoplay) {
    params.set('autoplay', '1');
  }
  return `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`;
}

export function getYouTubeThumbnailUrl(videoId: string): string | null {
  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return null;
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

// Suivi en mémoire des URL temporaires (URL.createObjectURL) actives dans la session courante
const activeSessionBlobUrls = new Set<string>();

export function registerSessionBlobUrl(url: string): void {
  if (url.startsWith('blob:')) {
    activeSessionBlobUrls.add(url);
  }
}

export function revokeSessionBlobUrl(url: string | null | undefined): void {
  if (!url || !url.startsWith('blob:')) return;
  activeSessionBlobUrls.delete(url);
  try {
    URL.revokeObjectURL(url);
  } catch {
    // Ignorer si déjà libérée
  }
}

export function isLiveBlobUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  if (!url.startsWith('blob:')) return true;
  return activeSessionBlobUrls.has(url);
}

export interface VideoMeta {
  provider: string;
  hostname: string;
  safeUrl: string;
  youtubeId: string | null;
}

export function parseExternalVideoUrl(raw: string): VideoMeta | null {
  if (!raw || !raw.trim()) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;

  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  let provider = 'Lien vidéo';
  const youtubeId = extractYouTubeId(raw);

  if (youtubeId) {
    provider = 'YouTube';
  } else if (host.includes('vimeo.com')) {
    provider = 'Vimeo';
  } else if (host.includes('dailymotion.com') || host === 'dai.ly') {
    provider = 'Dailymotion';
  } else if (host.includes('tiktok.com')) {
    provider = 'TikTok';
  } else if (host.includes('instagram.com')) {
    provider = 'Instagram';
  } else if (host.includes('twitch.tv')) {
    provider = 'Twitch';
  } else if (host.includes('arte.tv')) {
    provider = 'Arte';
  }

  return {
    provider,
    hostname: host,
    safeUrl: parsed.toString(),
    youtubeId,
  };
}

export interface CompressedImageResult {
  dataUrl: string;
  originalKb: number;
  compressedKb: number;
  width: number;
  height: number;
  savingsPercent: number;
}

/**
 * Compresse une image côté client via Canvas pour réduire fortement la consommation
 * de données mobiles et accélérer l'affichage sur smartphone.
 */
export async function compressImageFile(
  file: File,
  options: { maxDimension?: number; quality?: number } = {}
): Promise<CompressedImageResult> {
  const { maxDimension = 1080, quality = 0.72 } = options;

  if (!file.type.startsWith('image/')) {
    throw new Error('Veuillez sélectionner un fichier image valide (JPG, PNG ou WebP).');
  }

  const originalKb = Math.max(1, Math.round(file.size / 1024));

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Impossible de lire cette image."));
      el.src = bitmapUrl;
    });

    let targetW = img.naturalWidth;
    let targetH = img.naturalHeight;

    if (targetW > maxDimension || targetH > maxDimension) {
      if (targetW >= targetH) {
        targetH = Math.round((targetH * maxDimension) / targetW);
        targetW = maxDimension;
      } else {
        targetW = Math.round((targetW * maxDimension) / targetH);
        targetH = maxDimension;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Compression indisponible sur ce navigateur.');
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Préférer WebP si supporté, sinon JPEG
    let dataUrl = canvas.toDataURL('image/webp', quality);
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }

    const approxBytes = Math.round(((dataUrl.split(',')[1] || '').length * 3) / 4);
    const compressedKb = Math.max(1, Math.round(approxBytes / 1024));
    const savingsPercent = Math.max(0, Math.round((1 - compressedKb / originalKb) * 100));

    return {
      dataUrl,
      originalKb,
      compressedKb,
      width: targetW,
      height: targetH,
      savingsPercent,
    };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export function formatKb(kb: number): string {
  if (kb >= 1024) {
    return `${(kb / 1024).toFixed(1).replace('.', ',')} Mo`;
  }
  return `${kb} Ko`;
}
