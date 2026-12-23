import { INITIAL_AGORA_STATE } from './seedData';
import { supabase } from './supabase';
import { fetchProfileById } from './supabaseData';
import {
  AgoraState,
  ContentKind,
  LocalAccount,
  PaymentRecord,
  Profile,
} from '../types/social';

export const AGORA_STORAGE_KEY = 'agorasocial_state_v2';
export const AUTH_PROMPT_DISMISSED_KEY = 'agorasocial_auth_prompt_seen_v1';

export function makeContentKey(kind: ContentKind, id: string): string {
  return `${kind}:${id}`;
}

export function safeReadStorage(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeWriteStorage(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Stockage indisponible ou quota atteint
  }
}

function asValidArray<T>(input: unknown, fallback: T[]): T[] {
  if (!Array.isArray(input)) return fallback;
  return input.filter((item): item is T => item !== null && typeof item === 'object');
}

function asStringArray(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  return input.filter((item): item is string => typeof item === 'string');
}

export function loadAgoraState(): AgoraState {
  const raw = safeReadStorage(AGORA_STORAGE_KEY);
  if (!raw) return INITIAL_AGORA_STATE;

  try {
    const parsed = JSON.parse(raw) as Partial<AgoraState> | null;
    if (!parsed || typeof parsed !== 'object') {
      return INITIAL_AGORA_STATE;
    }

    const seedShortById = Object.fromEntries(
      INITIAL_AGORA_STATE.shorts.map((s) => [s.id, s])
    );
    const seedVideoById = Object.fromEntries(
      INITIAL_AGORA_STATE.videos.map((v) => [v.id, v])
    );

    const isLegacyMp4 = (url: unknown) =>
      typeof url === 'string' && /commondatastorage\.googleapis\.com/i.test(url);

    const LEGACY_VIDEO_TITLES = new Set([
      'Mon setup minimaliste pour filmer et monter depuis son téléphone',
      'Une journée complète dans les Calanques de Marseille : itinéraire & lumière',
      'Comment mieux lire, retenir ses idées et prendre des notes efficaces',
      'Visite du marché provençal : choisir les meilleurs légumes de saison',
    ]);

    const LEGACY_SHORT_CAPTIONS = new Set([
      'Matin calme en terrasse avant le rush parisien. Prendre 20 minutes rien que pour soi ☕',
      'Dix minutes dorées au-dessus de la Saône à Lyon. La lumière d’été est imbattable.',
      'Le secret de la ratatouille maison en 3 étapes ultra simples 🍅',
      'Astuce mobile : comment organiser son bureau pour travailler léger et rapide.',
    ]);

    const seedPostById = Object.fromEntries(
      INITIAL_AGORA_STATE.posts.map((p) => [p.id, p])
    );

    const profiles = asValidArray(parsed.profiles, INITIAL_AGORA_STATE.profiles);
    const posts = asValidArray(parsed.posts, INITIAL_AGORA_STATE.posts).map((p) => {
      const seed = seedPostById[p.id];
      if (!seed) return p;
      if (
        p.id === 'post-2' &&
        p.video_preview?.title === 'Mon setup minimaliste pour filmer et monter depuis son téléphone'
      ) {
        return { ...p, content: seed.content, video_preview: seed.video_preview };
      }
      if (
        p.id === 'post-4' &&
        p.video_preview?.title === 'Coucher de soleil sur Lyon en 30 secondes'
      ) {
        return { ...p, video_preview: null };
      }
      if (p.id === 'post-5' && !p.video_preview && seed.video_preview) {
        return { ...p, video_preview: seed.video_preview };
      }
      return p;
    });
    const shorts = asValidArray(parsed.shorts, INITIAL_AGORA_STATE.shorts).map((s) => {
      const seed = seedShortById[s.id];
      if (seed && (isLegacyMp4(s.video_url) || LEGACY_SHORT_CAPTIONS.has(s.caption))) {
        return {
          ...s,
          user_id: seed.user_id,
          caption: seed.caption,
          category: seed.category,
          video_url: '',
          youtube_id: seed.youtube_id,
          poster_url: seed.poster_url,
        };
      }
      if (seed && !s.video_url && !s.youtube_id) {
        return { ...s, video_url: '', youtube_id: seed.youtube_id };
      }
      return s;
    });
    const videos = asValidArray(parsed.videos, INITIAL_AGORA_STATE.videos).map((v) => {
      const seed = seedVideoById[v.id];
      if (seed && (isLegacyMp4(v.video_url) || LEGACY_VIDEO_TITLES.has(v.title))) {
        return {
          ...v,
          user_id: seed.user_id,
          title: seed.title,
          description: seed.description,
          category: seed.category,
          video_url: '',
          youtube_id: seed.youtube_id,
          thumbnail_url: seed.thumbnail_url,
          duration: seed.duration,
        };
      }
      if (seed && !v.video_url && !v.youtube_id) {
        return { ...v, video_url: '', youtube_id: seed.youtube_id };
      }
      return v;
    });
    const accounts = asValidArray<LocalAccount>(parsed.accounts, []);

    // Conserve l'identifiant de session même si la ligne de profil manque encore
    const rawCurrentId =
      typeof parsed.currentUserId === 'string' && parsed.currentUserId.trim().length > 0
        ? parsed.currentUserId.trim()
        : null;
    const validCurrentId = rawCurrentId;

    if (profiles.length === 0) {
      return {
        ...INITIAL_AGORA_STATE,
        currentUserId: validCurrentId,
        accounts,
      };
    }

    return {
      currentUserId: validCurrentId,
      accounts,
      profiles,
      posts,
      shorts,
      videos,
      comments: asValidArray(parsed.comments, INITIAL_AGORA_STATE.comments),
      likes: asValidArray(parsed.likes, INITIAL_AGORA_STATE.likes),
      dislikes: asValidArray(parsed.dislikes, []),
      bookmarks: asValidArray(parsed.bookmarks, INITIAL_AGORA_STATE.bookmarks),
      follows: asValidArray(parsed.follows, INITIAL_AGORA_STATE.follows),
      repostedByMe: asStringArray(parsed.repostedByMe),
      notifications: asValidArray(
        parsed.notifications,
        INITIAL_AGORA_STATE.notifications
      ),
      reports: asValidArray(parsed.reports, []),
      payments: asValidArray(parsed.payments, []),
    };
  } catch {
    return INITIAL_AGORA_STATE;
  }
}

export function saveAgoraState(state: AgoraState): void {
  try {
    const serialized = JSON.stringify(state);
    safeWriteStorage(AGORA_STORAGE_KEY, serialized);
  } catch {
    // Sérialisation ou quota impossible : ne pas bloquer l'interface
  }
}

// Hachage local avec sel aléatoire pour la démo (jamais de mot de passe en clair)
export function generateSalt(): string {
  try {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return `${Date.now().toString(16)}_${Math.random().toString(16).slice(2, 12)}`;
  }
}

export async function hashPasswordLocal(password: string, salt: string): Promise<string> {
  const payload = `${salt}:${password}`;
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const encoded = new TextEncoder().encode(payload);
      const digest = await crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(digest), (b) =>
        b.toString(16).padStart(2, '0')
      ).join('');
    }
  } catch {
    // Repli si Web Crypto n'est pas disponible
  }
  let h1 = 0xdeadbeef ^ payload.length;
  let h2 = 0x41c6ce57 ^ payload.length;
  for (let i = 0; i < payload.length; i++) {
    const ch = payload.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

export async function createAgoraPayment(params: {
  userId: string;
  purpose: string;
  amount: number;
}): Promise<PaymentRecord> {
  const orderId = `AGORA-${Date.now()}`;
  const cleanPurpose = params.purpose.trim() || 'Soutien AgoraSocial';
  const fallback: PaymentRecord = {
    id: `pay-${Date.now()}`,
    user_id: params.userId,
    order_id: orderId,
    purpose: cleanPurpose,
    amount: params.amount,
    currency: 'XOF',
    status: 'pending',
    created_at: new Date().toISOString(),
  };

  if (supabase) {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const authUserId = sessionData.session?.user?.id;
      if (authUserId) {
        const { data, error } = await supabase
          .from('payments')
          .insert({
            user_id: authUserId,
            order_id: orderId,
            purpose: cleanPurpose,
            amount: params.amount,
            currency: 'XOF',
            status: 'pending',
          })
          .select('id, user_id, order_id, purpose, amount, currency, status, created_at')
          .maybeSingle();

        if (!error && data) {
          return {
            id: String(data.id),
            user_id: String(data.user_id),
            order_id: String(data.order_id),
            purpose: String(data.purpose),
            amount: Number(data.amount),
            currency: 'XOF',
            status: data.status === 'paid' ? 'paid' : 'pending',
            created_at: String(data.created_at),
          };
        }
      }
    } catch {
      // Fallback local si aucune session Supabase active
    }
  }

  return fallback;
}

export async function loadSupabaseProfile(userId: string): Promise<{
  profile: Profile | null;
  error: string | null;
}> {
  return fetchProfileById(userId);
}
