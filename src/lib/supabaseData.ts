import {
  CommentItem,
  ContentKind,
  FeedPost,
  LongVideo,
  POST_CATEGORIES,
  PaymentRecord,
  PostCategory,
  Profile,
  ShortItem,
  VIDEO_CATEGORIES,
} from '../types/social';
import { getYouTubeThumbnailUrl } from './media';
import { supabase } from './supabase';

export type PostReactionType = 'like' | 'save' | 'repost';

const DEFAULT_SHORT_POSTER = '/src/assets/images/post_paris_cafe_1797970889272.jpg';
const DEFAULT_VIDEO_THUMB = '/src/assets/images/thumb_tech_video_1798041466361.jpg';
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SAFE_DATA_IMAGE_RE = /^data:image\/(jpeg|jpg|png|webp);base64,/i;

export function isUuid(value: string | null | undefined): boolean {
  return typeof value === 'string' && UUID_RE.test(value.trim());
}

export function isSafeMediaUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return true;
  if (SAFE_DATA_IMAGE_RE.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSafePublicHttpsUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function asPostCategory(raw: unknown): PostCategory {
  if (typeof raw === 'string' && (POST_CATEGORIES as string[]).includes(raw)) {
    return raw as PostCategory;
  }
  return 'Lifestyle';
}

function asVideoCategory(raw: unknown): LongVideo['category'] {
  if (
    typeof raw === 'string' &&
    raw !== 'Tout' &&
    (VIDEO_CATEGORIES as string[]).includes(raw)
  ) {
    return raw as LongVideo['category'];
  }
  return 'Lifestyle';
}

function mapProfileRow(row: Record<string, unknown>, fallbackId: string): Profile {
  const id = typeof row.id === 'string' && row.id ? row.id : fallbackId;
  const rawUsername =
    typeof row.username === 'string' && row.username.trim()
      ? row.username.trim().replace(/^@+/, '')
      : `membre_${id.slice(-6)}`;
  const rawDisplayName =
    typeof row.display_name === 'string' && row.display_name.trim()
      ? row.display_name.trim()
      : rawUsername;
  const rawAvatar = isSafeMediaUrl(row.avatar_url) ? row.avatar_url.trim() : '';

  return {
    id,
    username: rawUsername,
    display_name: rawDisplayName,
    bio: typeof row.bio === 'string' ? row.bio : '',
    avatar_url: rawAvatar,
    created_at:
      typeof row.created_at === 'string' && row.created_at
        ? row.created_at
        : new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// 1. PROFILS (public.profiles) — toujours .maybeSingle(), jamais .single()
// ---------------------------------------------------------------------------

export async function fetchProfileById(userId: string): Promise<{
  profile: Profile | null;
  error: string | null;
}> {
  if (!supabase || !userId) {
    return { profile: null, error: null };
  }
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, username, display_name, bio, avatar_url, created_at')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      console.error(
        `[AgoraSocial] Échec de lecture du profil en base (${userId}) :`,
        error.message || error
      );
      return {
        profile: null,
        error:
          "Impossible de lire votre profil complet depuis Supabase. Vos informations de session sont affichées en secours.",
      };
    }

    if (!data) {
      console.error(
        `[AgoraSocial] Aucune ligne trouvée dans public.profiles pour l'utilisateur ${userId}.`
      );
      return {
        profile: null,
        error:
          "Votre fiche profil n'est pas encore enregistrée en base. Vos informations de session sont affichées en secours.",
      };
    }

    return {
      profile: mapProfileRow(data as Record<string, unknown>, userId),
      error: null,
    };
  } catch (err) {
    console.error(`[AgoraSocial] Erreur réseau lors de la lecture du profil (${userId}) :`, err);
    return {
      profile: null,
      error:
        'Erreur réseau lors du chargement de votre profil. Vos informations de session sont affichées en secours.',
    };
  }
}

export async function upsertProfile(profile: {
  id: string;
  username: string;
  display_name: string;
  bio?: string;
  avatar_url?: string;
}): Promise<{
  profile: Profile | null;
  error: string | null;
}> {
  if (!supabase || !profile.id) {
    return { profile: null, error: null };
  }
  try {
    const cleanUsername =
      profile.username.trim().replace(/^@+/, '').replace(/\s+/g, '_').slice(0, 32) ||
      `membre_${profile.id.slice(-6)}`;
    const cleanDisplayName = (profile.display_name.trim() || cleanUsername).slice(0, 50);
    const cleanBio = (profile.bio ?? '').trim().slice(0, 280);
    const cleanAvatar = isSafeMediaUrl(profile.avatar_url)
      ? profile.avatar_url.trim()
      : '';

    const { error: upsertError } = await supabase.from('profiles').upsert(
      {
        id: profile.id,
        username: cleanUsername,
        display_name: cleanDisplayName,
        bio: cleanBio,
        avatar_url: cleanAvatar,
      },
      { onConflict: 'id' }
    );

    if (upsertError) {
      console.error(
        `[AgoraSocial] Échec upsert public.profiles (${profile.id}) :`,
        upsertError.message || upsertError
      );
      // Tente malgré tout de lire la ligne existante avec .maybeSingle()
      const readBack = await fetchProfileById(profile.id);
      if (readBack.profile) return readBack;
      return {
        profile: null,
        error:
          "Impossible d'enregistrer votre fiche profil dans Supabase. Vos informations de session restent affichées.",
      };
    }

    return await fetchProfileById(profile.id);
  } catch (err) {
    console.error(`[AgoraSocial] Erreur inattendue upsert public.profiles (${profile.id}) :`, err);
    return {
      profile: null,
      error:
        'Erreur réseau lors de la mise à jour du profil. Vos informations de session restent affichées.',
    };
  }
}

export async function fetchAllProfiles(): Promise<{
  profiles: Profile[];
  error: string | null;
}> {
  if (!supabase) return { profiles: [], error: null };
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, username, display_name, bio, avatar_url, created_at')
      .order('created_at', { ascending: false })
      .limit(200);

    if (error) {
      console.error('[AgoraSocial] Échec lecture public.profiles :', error.message || error);
      return { profiles: [], error: error.message };
    }

    const profiles: Profile[] = [];
    for (const raw of data || []) {
      if (raw && typeof raw === 'object') {
        const row = raw as Record<string, unknown>;
        if (typeof row.id === 'string' && row.id) {
          profiles.push(mapProfileRow(row, row.id));
        }
      }
    }

    return { profiles, error: null };
  } catch (err) {
    console.error('[AgoraSocial] Erreur réseau lecture public.profiles :', err);
    return { profiles: [], error: 'Erreur réseau lors du chargement des profils.' };
  }
}

// ---------------------------------------------------------------------------
// 2. PUBLICATIONS PARTAGÉES (public.posts : kind = 'post' | 'short' | 'video')
// ---------------------------------------------------------------------------

export interface SharedPostsBundle {
  posts: FeedPost[];
  shorts: ShortItem[];
  videos: LongVideo[];
  kindByPostId: Record<string, ContentKind>;
  error: string | null;
}

export async function fetchSharedPosts(): Promise<SharedPostsBundle> {
  const empty: SharedPostsBundle = {
    posts: [],
    shorts: [],
    videos: [],
    kindByPostId: {},
    error: null,
  };
  if (!supabase) return empty;

  try {
    const { data, error } = await supabase
      .from('posts')
      .select(
        'id, user_id, kind, category, title, content, image_url, video_url, youtube_id, thumbnail_url, duration, views_count, reposts_count, created_at'
      )
      .order('created_at', { ascending: false })
      .limit(150);

    if (error) {
      console.error('[AgoraSocial] Échec lecture public.posts :', error.message || error);
      return { ...empty, error: error.message };
    }

    const posts: FeedPost[] = [];
    const shorts: ShortItem[] = [];
    const videos: LongVideo[] = [];
    const kindByPostId: Record<string, ContentKind> = {};

    for (const raw of data || []) {
      const row = raw as Record<string, unknown>;
      const id = typeof row.id === 'string' ? row.id : '';
      const userId = typeof row.user_id === 'string' ? row.user_id : '';
      if (!id || !userId) continue;

      const rawKind = row.kind;
      const kind: ContentKind =
        rawKind === 'short' || rawKind === 'video' ? rawKind : 'post';
      kindByPostId[id] = kind;

      const content = typeof row.content === 'string' ? row.content : '';
      const title = typeof row.title === 'string' ? row.title : '';
      const createdAt =
        typeof row.created_at === 'string' && row.created_at
          ? row.created_at
          : new Date().toISOString();
      const youtubeId =
        typeof row.youtube_id === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(row.youtube_id.trim())
          ? row.youtube_id.trim()
          : null;
      const safeImage = isSafeMediaUrl(row.image_url) ? row.image_url.trim() : null;
      const safeVideo = isSafePublicHttpsUrl(row.video_url) ? row.video_url.trim() : '';
      const safeThumb = isSafeMediaUrl(row.thumbnail_url)
        ? row.thumbnail_url.trim()
        : youtubeId
        ? getYouTubeThumbnailUrl(youtubeId)
        : null;

      if (kind === 'short') {
        shorts.push({
          id,
          user_id: userId,
          caption: content || title || 'Short AgoraSocial',
          category: asPostCategory(row.category),
          video_url: safeVideo,
          youtube_id: youtubeId,
          poster_url: safeThumb || safeImage || DEFAULT_SHORT_POSTER,
          is_local_video: false,
          shares_count: Number(row.reposts_count) || 0,
          created_at: createdAt,
        });
      } else if (kind === 'video') {
        videos.push({
          id,
          user_id: userId,
          title: title || content.slice(0, 80) || 'Vidéo AgoraSocial',
          description: content || title,
          category: asVideoCategory(row.category),
          video_url: safeVideo,
          youtube_id: youtubeId,
          is_local_video: false,
          thumbnail_url: safeThumb || safeImage || DEFAULT_VIDEO_THUMB,
          duration:
            typeof row.duration === 'string' && row.duration.trim()
              ? row.duration.trim()
              : youtubeId
              ? 'YouTube'
              : 'Vidéo',
          views_count: Number(row.views_count) || 1,
          is_trending: false,
          created_at: createdAt,
        });
      } else {
        posts.push({
          id,
          user_id: userId,
          content,
          category: asPostCategory(row.category),
          image_url: safeImage,
          video_preview: null,
          reposts_count: Number(row.reposts_count) || 0,
          created_at: createdAt,
        });
      }
    }

    return { posts, shorts, videos, kindByPostId, error: null };
  } catch (err) {
    console.error('[AgoraSocial] Erreur réseau lecture public.posts :', err);
    return { ...empty, error: 'Erreur réseau lors du chargement des publications.' };
  }
}

export async function insertSharedPost(params: {
  userId: string;
  kind: ContentKind;
  category: string;
  title?: string | null;
  content: string;
  imageUrl?: string | null;
  videoUrl?: string | null;
  youtubeId?: string | null;
  thumbnailUrl?: string | null;
  duration?: string | null;
}): Promise<{ id: string | null; created_at: string | null; error: string | null }> {
  if (!supabase || !isUuid(params.userId)) {
    return { id: null, created_at: null, error: null };
  }
  try {
    const safeImage = isSafeMediaUrl(params.imageUrl) ? params.imageUrl.trim() : null;
    // Les URL locales blob: ne fonctionnent que sur le téléphone source : jamais envoyées en base
    const safeVideo = isSafePublicHttpsUrl(params.videoUrl) ? params.videoUrl.trim() : null;
    const safeThumb = isSafeMediaUrl(params.thumbnailUrl) ? params.thumbnailUrl.trim() : null;
    const safeYtId =
      params.youtubeId && /^[a-zA-Z0-9_-]{11}$/.test(params.youtubeId.trim())
        ? params.youtubeId.trim()
        : null;

    const { data, error } = await supabase
      .from('posts')
      .insert({
        user_id: params.userId,
        kind: params.kind,
        category: params.category,
        title: params.title ? params.title.trim().slice(0, 120) : null,
        content: params.content.trim().slice(0, 1200),
        image_url: safeImage,
        video_url: safeVideo,
        youtube_id: safeYtId,
        thumbnail_url: safeThumb,
        duration: params.duration ? params.duration.trim().slice(0, 12) : null,
        views_count: 0,
        reposts_count: 0,
      })
      .select('id, created_at')
      .maybeSingle();

    if (error) {
      console.error('[AgoraSocial] Échec insertion public.posts :', error.message || error);
      return { id: null, created_at: null, error: error.message };
    }

    return {
      id: data?.id ? String(data.id) : null,
      created_at: data?.created_at ? String(data.created_at) : null,
      error: null,
    };
  } catch (err) {
    console.error('[AgoraSocial] Erreur réseau insertion public.posts :', err);
    return { id: null, created_at: null, error: 'Impossible de publier sur le serveur.' };
  }
}

export async function deleteSharedPost(
  postId: string,
  userId: string
): Promise<{ error: string | null }> {
  if (!supabase || !isUuid(postId) || !isUuid(userId)) {
    return { error: null };
  }
  try {
    const { error } = await supabase
      .from('posts')
      .delete()
      .eq('id', postId)
      .eq('user_id', userId);
    if (error) {
      console.error('[AgoraSocial] Échec suppression public.posts :', error.message || error);
      return { error: error.message };
    }
    return { error: null };
  } catch (err) {
    console.error('[AgoraSocial] Erreur réseau suppression public.posts :', err);
    return { error: 'Impossible de supprimer la publication.' };
  }
}

// ---------------------------------------------------------------------------
// 3. COMMENTAIRES (public.comments)
// ---------------------------------------------------------------------------

export async function fetchSharedComments(
  kindByPostId: Record<string, ContentKind>
): Promise<{ comments: CommentItem[]; error: string | null }> {
  if (!supabase) return { comments: [], error: null };
  try {
    const { data, error } = await supabase
      .from('comments')
      .select('id, post_id, user_id, content, created_at')
      .order('created_at', { ascending: true })
      .limit(500);

    if (error) {
      console.error('[AgoraSocial] Échec lecture public.comments :', error.message || error);
      return { comments: [], error: error.message };
    }

    const comments: CommentItem[] = [];
    for (const raw of data || []) {
      const row = raw as Record<string, unknown>;
      const id = typeof row.id === 'string' ? row.id : '';
      const postId = typeof row.post_id === 'string' ? row.post_id : '';
      const userId = typeof row.user_id === 'string' ? row.user_id : '';
      const content = typeof row.content === 'string' ? row.content : '';
      if (!id || !postId || !userId || !content) continue;
      comments.push({
        id,
        target_type: kindByPostId[postId] || 'post',
        target_id: postId,
        user_id: userId,
        content,
        created_at:
          typeof row.created_at === 'string' && row.created_at
            ? row.created_at
            : new Date().toISOString(),
      });
    }
    return { comments, error: null };
  } catch (err) {
    console.error('[AgoraSocial] Erreur réseau lecture public.comments :', err);
    return { comments: [], error: 'Impossible de charger les commentaires.' };
  }
}

export async function insertSharedComment(params: {
  postId: string;
  userId: string;
  content: string;
}): Promise<{ id: string | null; created_at: string | null; error: string | null }> {
  if (!supabase || !isUuid(params.postId) || !isUuid(params.userId)) {
    return { id: null, created_at: null, error: null };
  }
  try {
    const { data, error } = await supabase
      .from('comments')
      .insert({
        post_id: params.postId,
        user_id: params.userId,
        content: params.content.trim().slice(0, 500),
      })
      .select('id, created_at')
      .maybeSingle();

    if (error) {
      console.error('[AgoraSocial] Échec insertion public.comments :', error.message || error);
      return { id: null, created_at: null, error: error.message };
    }

    return {
      id: data?.id ? String(data.id) : null,
      created_at: data?.created_at ? String(data.created_at) : null,
      error: null,
    };
  } catch (err) {
    console.error('[AgoraSocial] Erreur réseau insertion public.comments :', err);
    return { id: null, created_at: null, error: 'Impossible d’envoyer le commentaire.' };
  }
}

export async function deleteSharedComment(
  commentId: string,
  userId: string
): Promise<{ error: string | null }> {
  if (!supabase || !isUuid(commentId) || !isUuid(userId)) {
    return { error: null };
  }
  try {
    const { error } = await supabase
      .from('comments')
      .delete()
      .eq('id', commentId)
      .eq('user_id', userId);
    if (error) {
      console.error('[AgoraSocial] Échec suppression public.comments :', error.message || error);
      return { error: error.message };
    }
    return { error: null };
  } catch (err) {
    console.error('[AgoraSocial] Erreur réseau suppression public.comments :', err);
    return { error: 'Impossible de supprimer le commentaire.' };
  }
}

// ---------------------------------------------------------------------------
// 4. RÉACTIONS (public.post_reactions : 'like' | 'save' | 'repost')
// ---------------------------------------------------------------------------

export interface SharedReactionsBundle {
  likes: { key: string; user_id: string }[];
  bookmarks: { key: string; user_id: string }[];
  repostedByUser: { postId: string; userId: string }[];
  repostsCountByPostId: Record<string, number>;
  error: string | null;
}

export async function fetchPostReactions(
  kindByPostId: Record<string, ContentKind>
): Promise<SharedReactionsBundle> {
  const empty: SharedReactionsBundle = {
    likes: [],
    bookmarks: [],
    repostedByUser: [],
    repostsCountByPostId: {},
    error: null,
  };
  if (!supabase) return empty;

  try {
    const { data, error } = await supabase
      .from('post_reactions')
      .select('post_id, user_id, reaction')
      .limit(1000);

    if (error) {
      console.error(
        '[AgoraSocial] Échec lecture public.post_reactions :',
        error.message || error
      );
      return { ...empty, error: error.message };
    }

    const likes: { key: string; user_id: string }[] = [];
    const bookmarks: { key: string; user_id: string }[] = [];
    const repostedByUser: { postId: string; userId: string }[] = [];
    const repostsCountByPostId: Record<string, number> = {};

    for (const raw of data || []) {
      const row = raw as Record<string, unknown>;
      const postId = typeof row.post_id === 'string' ? row.post_id : '';
      const userId = typeof row.user_id === 'string' ? row.user_id : '';
      const reaction = row.reaction;
      if (!postId || !userId) continue;

      const kind = kindByPostId[postId] || 'post';
      const key = `${kind}:${postId}`;

      if (reaction === 'like') {
        likes.push({ key, user_id: userId });
      } else if (reaction === 'save') {
        bookmarks.push({ key, user_id: userId });
      } else if (reaction === 'repost') {
        repostedByUser.push({ postId, userId });
        repostsCountByPostId[postId] = (repostsCountByPostId[postId] || 0) + 1;
      }
    }

    return { likes, bookmarks, repostedByUser, repostsCountByPostId, error: null };
  } catch (err) {
    console.error('[AgoraSocial] Erreur réseau lecture public.post_reactions :', err);
    return { ...empty, error: 'Impossible de charger les réactions.' };
  }
}

export async function toggleSharedReaction(params: {
  postId: string;
  userId: string;
  reaction: PostReactionType;
  currentlyActive: boolean;
}): Promise<{ error: string | null }> {
  if (!supabase || !isUuid(params.postId) || !isUuid(params.userId)) {
    return { error: null };
  }
  try {
    if (params.currentlyActive) {
      const { error } = await supabase
        .from('post_reactions')
        .delete()
        .eq('post_id', params.postId)
        .eq('user_id', params.userId)
        .eq('reaction', params.reaction);
      if (error) {
        console.error(
          `[AgoraSocial] Échec suppression réaction (${params.reaction}) :`,
          error.message || error
        );
        return { error: error.message };
      }
    } else {
      const { error } = await supabase.from('post_reactions').upsert(
        {
          post_id: params.postId,
          user_id: params.userId,
          reaction: params.reaction,
        },
        { onConflict: 'post_id,user_id,reaction' }
      );
      if (error) {
        console.error(
          `[AgoraSocial] Échec ajout réaction (${params.reaction}) :`,
          error.message || error
        );
        return { error: error.message };
      }
    }
    return { error: null };
  } catch (err) {
    console.error('[AgoraSocial] Erreur réseau réaction :', err);
    return { error: 'Impossible de synchroniser la réaction.' };
  }
}

// ---------------------------------------------------------------------------
// 5. ABONNEMENTS (public.follows)
// ---------------------------------------------------------------------------

export async function fetchAllFollows(): Promise<{
  follows: { follower_id: string; following_id: string }[];
  error: string | null;
}> {
  if (!supabase) return { follows: [], error: null };
  try {
    const { data, error } = await supabase
      .from('follows')
      .select('follower_id, following_id')
      .limit(1000);

    if (error) {
      console.error('[AgoraSocial] Échec lecture public.follows :', error.message || error);
      return { follows: [], error: error.message };
    }

    const follows = (data || [])
      .map((raw) => raw as Record<string, unknown>)
      .filter(
        (row) =>
          typeof row.follower_id === 'string' && typeof row.following_id === 'string'
      )
      .map((row) => ({
        follower_id: row.follower_id as string,
        following_id: row.following_id as string,
      }));

    return { follows, error: null };
  } catch (err) {
    console.error('[AgoraSocial] Erreur réseau lecture public.follows :', err);
    return { follows: [], error: 'Impossible de charger les abonnements.' };
  }
}

export async function toggleSharedFollow(params: {
  followerId: string;
  followingId: string;
  currentlyFollowing: boolean;
}): Promise<{ error: string | null }> {
  if (!supabase || !isUuid(params.followerId) || !isUuid(params.followingId)) {
    return { error: null };
  }
  try {
    if (params.currentlyFollowing) {
      const { error } = await supabase
        .from('follows')
        .delete()
        .eq('follower_id', params.followerId)
        .eq('following_id', params.followingId);
      if (error) {
        console.error('[AgoraSocial] Échec désabonnement public.follows :', error.message || error);
        return { error: error.message };
      }
    } else {
      const { error } = await supabase.from('follows').upsert(
        {
          follower_id: params.followerId,
          following_id: params.followingId,
        },
        { onConflict: 'follower_id,following_id' }
      );
      if (error) {
        console.error('[AgoraSocial] Échec abonnement public.follows :', error.message || error);
        return { error: error.message };
      }
    }
    return { error: null };
  } catch (err) {
    console.error('[AgoraSocial] Erreur réseau public.follows :', err);
    return { error: 'Impossible de synchroniser l’abonnement.' };
  }
}

// ---------------------------------------------------------------------------
// 6. PAIEMENTS (public.payments)
// ---------------------------------------------------------------------------

export async function fetchUserPayments(userId: string): Promise<{
  payments: PaymentRecord[];
  error: string | null;
}> {
  if (!supabase || !isUuid(userId)) {
    return { payments: [], error: null };
  }
  try {
    const { data, error } = await supabase
      .from('payments')
      .select('id, user_id, order_id, purpose, amount, currency, status, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      console.error('[AgoraSocial] Échec lecture public.payments :', error.message || error);
      return { payments: [], error: error.message };
    }

    const payments: PaymentRecord[] = (data || []).map((row) => ({
      id: String(row.id),
      user_id: String(row.user_id),
      order_id: String(row.order_id),
      purpose: String(row.purpose),
      amount: Number(row.amount),
      currency: 'XOF',
      status: row.status === 'paid' ? 'paid' : 'pending',
      created_at: String(row.created_at),
    }));

    return { payments, error: null };
  } catch (err) {
    console.error('[AgoraSocial] Erreur réseau lecture public.payments :', err);
    return { payments: [], error: 'Impossible de charger les paiements.' };
  }
}
