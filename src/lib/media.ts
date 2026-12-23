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
  let youtubeId: string | null = null;

  if (host === 'youtube.com' || host === 'm.youtube.com') {
    provider = 'YouTube';
    const v = parsed.searchParams.get('v');
    if (v && /^[a-zA-Z0-9_-]{6,15}$/.test(v)) {
      youtubeId = v;
    } else {
      const match = parsed.pathname.match(/\/(shorts|embed)\/([a-zA-Z0-9_-]{6,15})/);
      if (match) youtubeId = match[2];
    }
  } else if (host === 'youtu.be') {
    provider = 'YouTube';
    const id = parsed.pathname.slice(1).split('/')[0];
    if (id && /^[a-zA-Z0-9_-]{6,15}$/.test(id)) {
      youtubeId = id;
    }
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
