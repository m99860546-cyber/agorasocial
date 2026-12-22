import {
  Comment,
  PaymentRecord,
  Post,
  Profile,
  ReportReason,
  SocialState,
  Topic,
} from '../types/social';
import { DEMO_CURRENT_USER_ID, INITIAL_DEMO_STATE } from './seedData';
import { isSupabaseConfigured, supabase } from './supabaseClient';

const STORAGE_KEY = 'trame_demo_state_v1';
const DEMO_AUTH_KEY = 'trame_demo_session_uid_v1';
const DEMO_CREDENTIALS_KEY = 'trame_demo_creds_v1';
const LOCAL_BOOKMARKS_PREFIX = 'agorasocial_bookmarks_';

interface DemoCredential {
  email: string;
  passwordHash: string;
  userId: string;
}

interface SupabaseProfileRow {
  id: string;
  username: string;
  bio: string | null;
  avatar_url: string | null;
  created_at: string;
}

interface SupabasePostRow {
  id: string;
  user_id: string;
  topic: Topic;
  content: string;
  image_url: string | null;
  video_url: string | null;
  created_at: string;
}

let remoteBookmarksSupported = true;

function isMissingRelationError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    (err.message?.toLowerCase().includes('could not find the table') ?? false)
  );
}

function loadLocalBookmarks(userId: string): { post_id: string; user_id: string }[] {
  try {
    const raw = localStorage.getItem(`${LOCAL_BOOKMARKS_PREFIX}${userId}`);
    if (!raw) return [];
    const ids = JSON.parse(raw) as string[];
    return Array.isArray(ids) ? ids.map((post_id) => ({ post_id, user_id: userId })) : [];
  } catch {
    return [];
  }
}

function saveLocalBookmarkToggle(postId: string, userId: string, remove: boolean): void {
  try {
    const current = loadLocalBookmarks(userId).map((b) => b.post_id);
    const next = remove
      ? current.filter((id) => id !== postId)
      : Array.from(new Set([...current, postId]));
    localStorage.setItem(`${LOCAL_BOOKMARKS_PREFIX}${userId}`, JSON.stringify(next));
  } catch {
    // ignore
  }
}

function mapProfileRow(row: SupabaseProfileRow): Profile {
  return {
    id: row.id,
    username: row.username,
    display_name: row.username,
    bio: row.bio ?? '',
    avatar_url: row.avatar_url ?? '',
    created_at: row.created_at,
  };
}

function mapPostRow(row: SupabasePostRow): Post {
  return {
    id: row.id,
    user_id: row.user_id,
    topic: row.topic,
    content: row.content,
    image_url: row.image_url ?? null,
    image_size_kb: null,
    video_url: row.video_url ?? null,
    created_at: row.created_at,
  };
}

function sanitizeUsername(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '');
  return cleaned.length >= 2 ? cleaned.slice(0, 32) : 'membre';
}

async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function loadDemoState(): SocialState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_DEMO_STATE));
      return structuredClone(INITIAL_DEMO_STATE);
    }
    const parsed = JSON.parse(raw) as SocialState;
    if (!Array.isArray(parsed.profiles) || !Array.isArray(parsed.posts)) {
      throw new Error('Invalid state');
    }
    if (!Array.isArray(parsed.payments)) {
      parsed.payments = [];
    }
    return parsed;
  } catch {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_DEMO_STATE));
    return structuredClone(INITIAL_DEMO_STATE);
  }
}

export function saveDemoState(state: SocialState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Quota plein : ignorer silencieusement plutôt que casser l'UI
  }
}

function loadDemoCreds(): DemoCredential[] {
  try {
    const raw = localStorage.getItem(DEMO_CREDENTIALS_KEY);
    return raw ? (JSON.parse(raw) as DemoCredential[]) : [];
  } catch {
    return [];
  }
}

function saveDemoCreds(creds: DemoCredential[]): void {
  try {
    localStorage.setItem(DEMO_CREDENTIALS_KEY, JSON.stringify(creds));
  } catch {
    // ignore
  }
}

export function getInitialDemoUserId(): string | null {
  try {
    const saved = localStorage.getItem(DEMO_AUTH_KEY);
    if (saved === '__SIGNED_OUT__') return null;
    if (saved) return saved;
    localStorage.setItem(DEMO_AUTH_KEY, DEMO_CURRENT_USER_ID);
    return DEMO_CURRENT_USER_ID;
  } catch {
    return DEMO_CURRENT_USER_ID;
  }
}

export function setDemoUserId(userId: string | null): void {
  try {
    localStorage.setItem(DEMO_AUTH_KEY, userId ?? '__SIGNED_OUT__');
  } catch {
    // ignore
  }
}

async function ensureSupabaseProfileExists(
  userId: string,
  fallbackUsername: string
): Promise<Profile | null> {
  if (!supabase) return null;
  const { data: existing } = await supabase
    .from('profiles')
    .select('id, username, bio, avatar_url, created_at')
    .eq('id', userId)
    .maybeSingle();

  if (existing) return mapProfileRow(existing as SupabaseProfileRow);

  const baseUsername = sanitizeUsername(fallbackUsername);
  const { data: inserted, error } = await supabase
    .from('profiles')
    .insert({
      id: userId,
      username: baseUsername,
      bio: '',
      avatar_url: '',
    })
    .select('id, username, bio, avatar_url, created_at')
    .single();

  if (!error && inserted) return mapProfileRow(inserted as SupabaseProfileRow);

  // En cas de collision de pseudo, réessayer avec un suffixe court
  const suffixed = `${baseUsername.slice(0, 26)}_${userId.replace(/-/g, '').slice(0, 5)}`;
  const { data: retry } = await supabase
    .from('profiles')
    .insert({
      id: userId,
      username: suffixed,
      bio: '',
      avatar_url: '',
    })
    .select('id, username, bio, avatar_url, created_at')
    .maybeSingle();

  return retry ? mapProfileRow(retry as SupabaseProfileRow) : null;
}

export async function fetchAllData(): Promise<{
  state: SocialState;
  currentUserId: string | null;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      state: loadDemoState(),
      currentUserId: getInitialDemoUserId(),
    };
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();

  const currentUserId = session?.user?.id ?? null;

  if (!currentUserId || !session) {
    return {
      state: {
        profiles: [],
        posts: [],
        comments: [],
        likes: [],
        follows: [],
        bookmarks: [],
        reports: [],
        payments: [],
      },
      currentUserId: null,
    };
  }

  const [
    profilesRes,
    postsRes,
    commentsRes,
    likesRes,
    followsRes,
    bookmarksRes,
    reportsRes,
    paymentsRes,
  ] = await Promise.all([
      supabase.from('profiles').select('id, username, bio, avatar_url, created_at'),
      supabase
        .from('posts')
        .select('id, user_id, topic, content, image_url, video_url, created_at')
        .order('created_at', { ascending: false }),
      supabase
        .from('comments')
        .select('id, post_id, user_id, content, created_at')
        .order('created_at', { ascending: true }),
      supabase.from('likes').select('post_id, user_id'),
      supabase.from('follows').select('user_id, following_id'),
      remoteBookmarksSupported
        ? supabase.from('bookmarks').select('post_id, user_id')
        : Promise.resolve({ data: null, error: null }),
      supabase.from('reports').select('id, post_id, user_id, reason, created_at'),
      supabase
        .from('payments')
        .select('id, user_id, order_id, purpose, amount, currency, status, created_at')
        .eq('user_id', currentUserId)
        .order('created_at', { ascending: false }),
    ]);

  let profiles = ((profilesRes.data as SupabaseProfileRow[] | null) ?? []).map(mapProfileRow);

  // Si l'utilisateur connecté n'a pas encore de ligne dans profiles, la créer
  if (!profiles.some((p) => p.id === currentUserId)) {
    const metaUsername =
      (session.user.user_metadata?.username as string | undefined) ||
      (session.user.email?.split('@')[0] ?? 'membre');
    const createdProfile = await ensureSupabaseProfileExists(currentUserId, metaUsername);
    if (createdProfile) {
      profiles = [...profiles, createdProfile];
    }
  }

  let bookmarks: { post_id: string; user_id: string }[] = [];
  if (remoteBookmarksSupported && isMissingRelationError(bookmarksRes.error)) {
    remoteBookmarksSupported = false;
    bookmarks = loadLocalBookmarks(currentUserId);
  } else if (remoteBookmarksSupported && bookmarksRes.data) {
    bookmarks = bookmarksRes.data as { post_id: string; user_id: string }[];
  } else {
    bookmarks = loadLocalBookmarks(currentUserId);
  }

  return {
    state: {
      profiles,
      posts: ((postsRes.data as SupabasePostRow[] | null) ?? []).map(mapPostRow),
      comments: (commentsRes.data as Comment[] | null) ?? [],
      likes: (likesRes.data as { post_id: string; user_id: string }[] | null) ?? [],
      follows: (followsRes.data as { user_id: string; following_id: string }[] | null) ?? [],
      bookmarks,
      reports: ((reportsRes.data as {
        id: string;
        post_id: string;
        user_id: string;
        reason: ReportReason;
        created_at: string;
      }[] | null) ?? []).map((r) => ({ ...r, details: '' })),
      payments: (paymentsRes.data as PaymentRecord[] | null) ?? [],
    },
    currentUserId,
  };
}

export async function signInWithEmail(
  email: string,
  password: string
): Promise<{ userId: string; error?: string }> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !password) {
    return { userId: '', error: 'Veuillez saisir votre e-mail et votre mot de passe.' };
  }

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });
    if (error || !data.user) {
      return { userId: '', error: error?.message || 'Identifiants incorrects.' };
    }
    return { userId: data.user.id };
  }

  // Mode démo local
  const creds = loadDemoCreds();
  const hash = await sha256Hex(password);
  const found = creds.find((c) => c.email === cleanEmail && c.passwordHash === hash);
  if (found) {
    setDemoUserId(found.userId);
    return { userId: found.userId };
  }
  if (cleanEmail === 'camille@trame.demo') {
    setDemoUserId(DEMO_CURRENT_USER_ID);
    return { userId: DEMO_CURRENT_USER_ID };
  }
  return {
    userId: '',
    error: 'Compte introuvable en mode démo. Créez un compte ci-dessous ou utilisez la connexion rapide.',
  };
}

export async function signUpWithEmail(params: {
  email: string;
  password: string;
  displayName: string;
  username: string;
}): Promise<{ userId: string; profile?: Profile; notice?: string; error?: string }> {
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanName = params.displayName.trim() || params.username.trim();
  const cleanUsername = params.username
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '');

  if (!cleanEmail.includes('@')) {
    return { userId: '', error: 'Adresse e-mail invalide.' };
  }
  if (params.password.length < 6) {
    return { userId: '', error: 'Le mot de passe doit contenir au moins 6 caractères.' };
  }
  if (cleanUsername.length < 2) {
    return { userId: '', error: "Le nom d'utilisateur doit contenir au moins 2 caractères." };
  }

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password: params.password,
      options: {
        data: {
          username: cleanUsername,
        },
      },
    });
    if (error || !data.user) {
      return { userId: '', error: error?.message || "Impossible de créer le compte." };
    }
    if (data.session) {
      await ensureSupabaseProfileExists(data.user.id, cleanUsername);
      return { userId: data.user.id };
    }
    return {
      userId: data.user.id,
      notice:
        'Compte créé ! Vérifiez votre boîte e-mail pour confirmer votre adresse avant de vous connecter.',
    };
  }

  // Mode démo local
  const state = loadDemoState();
  if (state.profiles.some((p) => p.username.toLowerCase() === cleanUsername)) {
    return { userId: '', error: "Ce nom d'utilisateur est déjà utilisé." };
  }
  const creds = loadDemoCreds();
  if (creds.some((c) => c.email === cleanEmail)) {
    return { userId: '', error: 'Un compte existe déjà avec cette adresse e-mail.' };
  }

  const newId = `user-${crypto.randomUUID().slice(0, 8)}`;
  const profile: Profile = {
    id: newId,
    username: cleanUsername,
    display_name: cleanName,
    bio: '',
    avatar_url: '',
    created_at: new Date().toISOString(),
  };

  creds.push({
    email: cleanEmail,
    passwordHash: await sha256Hex(params.password),
    userId: newId,
  });
  saveDemoCreds(creds);

  state.profiles.push(profile);
  saveDemoState(state);
  setDemoUserId(newId);

  return { userId: newId, profile };
}

export async function signOutAccount(): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    await supabase.auth.signOut();
    return;
  }
  setDemoUserId(null);
}

export async function createPost(params: {
  userId: string;
  content: string;
  topic: Topic;
  imageUrl: string | null;
  imageSizeKb: number | null;
  videoUrl: string | null;
}): Promise<Post> {
  const newPost: Post = {
    id: crypto.randomUUID(),
    user_id: params.userId,
    content: params.content.trim(),
    topic: params.topic,
    image_url: params.imageUrl,
    image_size_kb: params.imageSizeKb,
    video_url: params.videoUrl,
    created_at: new Date().toISOString(),
  };

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('posts')
      .insert({
        user_id: params.userId,
        topic: newPost.topic,
        content: newPost.content,
        image_url: newPost.image_url,
        video_url: newPost.video_url,
      })
      .select('id, user_id, topic, content, image_url, video_url, created_at')
      .single();
    if (error) throw new Error(error.message);
    return mapPostRow(data as SupabasePostRow);
  }

  return newPost;
}

export async function deletePostById(postId: string, userId: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase
      .from('posts')
      .delete()
      .eq('id', postId)
      .eq('user_id', userId);
    if (error) throw new Error(error.message);
  }
}

export async function addCommentToPost(
  postId: string,
  userId: string,
  content: string
): Promise<Comment> {
  const clean = content.trim();
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('comments')
      .insert({ post_id: postId, user_id: userId, content: clean })
      .select('id, post_id, user_id, content, created_at')
      .single();
    if (error) throw new Error(error.message);
    return data as Comment;
  }

  return {
    id: crypto.randomUUID(),
    post_id: postId,
    user_id: userId,
    content: clean,
    created_at: new Date().toISOString(),
  };
}

export async function deleteCommentById(commentId: string, userId: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase
      .from('comments')
      .delete()
      .eq('id', commentId)
      .eq('user_id', userId);
    if (error) throw new Error(error.message);
  }
}

export async function toggleLikeRemote(
  postId: string,
  userId: string,
  currentlyLiked: boolean
): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  if (currentlyLiked) {
    await supabase.from('likes').delete().eq('post_id', postId).eq('user_id', userId);
  } else {
    await supabase.from('likes').insert({ post_id: postId, user_id: userId });
  }
}

export async function toggleFollowRemote(
  userId: string,
  followingId: string,
  currentlyFollowing: boolean
): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  if (currentlyFollowing) {
    await supabase
      .from('follows')
      .delete()
      .eq('user_id', userId)
      .eq('following_id', followingId);
  } else {
    await supabase.from('follows').insert({ user_id: userId, following_id: followingId });
  }
}

export async function toggleBookmarkRemote(
  postId: string,
  userId: string,
  currentlyBookmarked: boolean
): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  if (!remoteBookmarksSupported) {
    saveLocalBookmarkToggle(postId, userId, currentlyBookmarked);
    return;
  }

  const res = currentlyBookmarked
    ? await supabase.from('bookmarks').delete().eq('post_id', postId).eq('user_id', userId)
    : await supabase.from('bookmarks').insert({ post_id: postId, user_id: userId });

  if (isMissingRelationError(res.error)) {
    remoteBookmarksSupported = false;
    saveLocalBookmarkToggle(postId, userId, currentlyBookmarked);
  }
}

export async function updateProfileRemote(
  userId: string,
  updates: Pick<Profile, 'display_name' | 'username' | 'bio' | 'avatar_url'>
): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  const { error } = await supabase
    .from('profiles')
    .update({
      username: updates.username.trim().toLowerCase(),
      bio: updates.bio.trim(),
      avatar_url: updates.avatar_url.trim(),
    })
    .eq('id', userId);
  if (error) throw new Error(error.message);
}

export async function submitReportRemote(params: {
  postId: string;
  userId: string;
  reason: ReportReason;
  details: string;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  const cleanDetails = params.details.trim();
  const { error } = await supabase.from('reports').insert({
    post_id: params.postId,
    user_id: params.userId,
    reason: params.reason,
    details: cleanDetails,
  });

  if (error) {
    // Fallback si la table reports n'a pas de colonne details
    if (error.message?.toLowerCase().includes('details')) {
      const retry = await supabase.from('reports').insert({
        post_id: params.postId,
        user_id: params.userId,
        reason: params.reason,
      });
      if (retry.error) throw new Error(retry.error.message);
      return;
    }
    throw new Error(error.message);
  }
}

export async function createPaymentRecord(params: {
  userId: string;
  purpose: string;
  amount: number;
}): Promise<PaymentRecord> {
  const orderId = `AGORA-${Date.now()}`;
  const cleanPurpose = params.purpose.trim().slice(0, 160) || 'Soutien AgoraSocial';
  const validAmount = Number(params.amount);
  if (!Number.isFinite(validAmount) || validAmount <= 0) {
    throw new Error('Montant invalide.');
  }

  const localRecord: PaymentRecord = {
    id: crypto.randomUUID(),
    user_id: params.userId,
    order_id: orderId,
    purpose: cleanPurpose,
    amount: Math.round(validAmount),
    currency: 'XOF',
    status: 'pending',
    created_at: new Date().toISOString(),
  };

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('payments')
      .insert({
        user_id: params.userId,
        order_id: orderId,
        purpose: cleanPurpose,
        amount: localRecord.amount,
        currency: 'XOF',
        status: 'pending',
      })
      .select('id, user_id, order_id, purpose, amount, currency, status, created_at')
      .single();

    if (error) throw new Error(error.message);
    return data as PaymentRecord;
  }

  return localRecord;
}
