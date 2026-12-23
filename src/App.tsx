import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Film,
  Home,
  LogIn,
  PlaySquare,
  PlusSquare,
  Search,
  User,
} from 'lucide-react';
import {
  AgoraState,
  AppTab,
  ContentKind,
  FeedFilter,
  FeedPost,
  LocalAccount,
  LongVideo,
  NotificationItem,
  PostCategory,
  Profile,
  PublishFormat,
  ReportReason,
  ShortItem,
  VideoCategory,
} from './types/social';
import {
  AUTH_PROMPT_DISMISSED_KEY,
  createAgoraPayment,
  loadAgoraState,
  makeContentKey,
  safeReadStorage,
  safeWriteStorage,
  saveAgoraState,
} from './lib/agoraStore';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import {
  deleteSharedComment,
  deleteSharedPost,
  fetchAllFollows,
  fetchAllProfiles,
  fetchPostReactions,
  fetchSharedComments,
  fetchSharedPosts,
  fetchUserPayments,
  insertSharedComment,
  insertSharedPost,
  isUuid,
  toggleSharedFollow,
  toggleSharedReaction,
  upsertProfile,
} from './lib/supabaseData';
import { buildFallbackProfile, useAuth } from './context/AuthContext';
import { AuthModal, AuthMode, LoginSuccessPayload } from './components/AuthModal';
import { Avatar } from './components/Avatar';
import { CommentsDrawer } from './components/CommentsDrawer';
import { NotificationsSheet } from './components/NotificationsSheet';
import { PaymentModal } from './components/PaymentModal';
import { PostCard } from './components/PostCard';
import { ProfileDrawer } from './components/ProfileDrawer';
import { ProfileView } from './components/ProfileView';
import { PublishView } from './components/PublishView';
import { OfflineBanner, PWAInstallButton } from './components/PWAInstallButton';
import { ReportModal } from './components/ReportModal';
import { SearchModal } from './components/SearchModal';
import { ShortsView } from './components/ShortsView';
import { VideosView } from './components/VideosView';

const NAV_ITEMS: { id: AppTab; label: string; icon: typeof Home }[] = [
  { id: 'accueil', label: 'Accueil', icon: Home },
  { id: 'shorts', label: 'Shorts', icon: Film },
  { id: 'publier', label: 'Publier', icon: PlusSquare },
  { id: 'videos', label: 'Vidéos', icon: PlaySquare },
  { id: 'profil', label: 'Profil', icon: User },
];

export default function App() {
  const {
    currentUser,
    sessionEmail,
    sessionSource,
    profileLoadError,
    setAuthenticatedUser,
    updateAuthenticatedUser,
    setProfileLoadError,
    clearProfileError,
    clearAuthenticatedUser,
  } = useAuth();
  const [state, setState] = useState<AgoraState>(() => loadAgoraState());
  const [activeTab, setActiveTab] = useState<AppTab>('accueil');
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('pour_vous');
  const [selectedShortId, setSelectedShortId] = useState<string | null>(null);
  const [selectedVideoId, setSelectedVideoId] = useState<string | null>(null);
  const [publishPreset, setPublishPreset] = useState<{
    format: PublishFormat;
    focusYoutube: boolean;
  }>({ format: 'post', focusYoutube: false });

  // Modale d'authentification (ouverte au premier lancement si pas encore vue ni connecté)
  const [authModal, setAuthModal] = useState<{
    open: boolean;
    mode: AuthMode;
    reason: string | null;
  }>(() => {
    const initial = loadAgoraState();
    const seenPrompt = safeReadStorage(AUTH_PROMPT_DISMISSED_KEY) === '1';
    return {
      open: !initial.currentUserId && !seenPrompt,
      mode: 'register',
      reason: null,
    };
  });

  // Overlays et modales
  const [searchOpen, setSearchOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [commentsTarget, setCommentsTarget] = useState<{
    kind: ContentKind;
    id: string;
    title: string;
  } | null>(null);
  const [drawerProfileId, setDrawerProfileId] = useState<string | null>(null);
  const [reportPost, setReportPost] = useState<FeedPost | null>(null);
  const [paymentPost, setPaymentPost] = useState<FeedPost | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    saveAgoraState(state);
  }, [state]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 2600);
  }, []);

  const openAuth = useCallback((mode: AuthMode = 'login', reason: string | null = null) => {
    setAuthModal({ open: true, mode, reason });
  }, []);

  const closeAuth = useCallback(() => {
    safeWriteStorage(AUTH_PROMPT_DISMISSED_KEY, '1');
    setAuthModal((prev) => ({ ...prev, open: false, reason: null }));
  }, []);

  const effectiveUserId = currentUser?.id ?? state.currentUserId;

  const requireAuth = useCallback(
    (actionLabel: string): string | null => {
      if (effectiveUserId) return effectiveUserId;
      openAuth(
        'login',
        `Connectez-vous ou créez un compte pour ${actionLabel}.`
      );
      return null;
    },
    [effectiveUserId, openAuth]
  );

  const profilesById = useMemo(() => {
    const map: Record<string, Profile> = {};
    for (const p of state.profiles) {
      if (p && p.id) map[p.id] = p;
    }
    if (currentUser && currentUser.id) {
      map[currentUser.id] = { ...(map[currentUser.id] || {}), ...currentUser };
    }
    return map;
  }, [state.profiles, currentUser]);

  // Synchronise un profil trouvé/reconstruit dans state.profiles sans jamais effacer currentUserId
  const upsertLocalProfile = useCallback((profile: Profile, setAsCurrent = false) => {
    setState((prev) => {
      const exists = prev.profiles.some((p) => p.id === profile.id);
      const profiles = exists
        ? prev.profiles.map((p) => (p.id === profile.id ? { ...p, ...profile } : p))
        : [profile, ...prev.profiles];
      return {
        ...prev,
        profiles,
        ...(setAsCurrent ? { currentUserId: profile.id } : {}),
      };
    });
  }, []);

  // Hydratation immédiate de currentUser au démarrage (locale puis Supabase si session active)
  useEffect(() => {
    if (!state.currentUserId) return;
    if (isSupabaseConfigured && !isUuid(state.currentUserId)) return;
    if (currentUser?.id === state.currentUserId) return;

    const existing = state.profiles.find((p) => p.id === state.currentUserId);
    const matchingAccount = state.accounts.find(
      (a) => a.profile_id === state.currentUserId
    );

    if (existing) {
      setAuthenticatedUser(existing, {
        email: matchingAccount?.email ?? null,
        source: isSupabaseConfigured ? 'supabase' : 'local',
        profileError: null,
        isFallback: false,
      });
      return;
    }

    // Ne jamais remettre currentUser à null : on utilise un profil de secours
    console.error(
      `[AgoraSocial] Profil introuvable dans le stockage local pour l'identifiant : ${state.currentUserId}`
    );
    const fallback = buildFallbackProfile({
      id: state.currentUserId,
      email: matchingAccount?.email ?? null,
      username: matchingAccount?.username ?? null,
      createdAt: matchingAccount?.created_at ?? null,
    });
    const fallbackError =
      "Votre profil complet n'a pas pu être chargé. Vos informations de session sont affichées en secours.";
    setAuthenticatedUser(fallback, {
      email: matchingAccount?.email ?? null,
      source: isSupabaseConfigured ? 'supabase' : 'local',
      profileError: fallbackError,
      isFallback: true,
    });
    upsertLocalProfile(fallback, true);
  }, [
    state.currentUserId,
    state.profiles,
    state.accounts,
    currentUser?.id,
    setAuthenticatedUser,
    upsertLocalProfile,
  ]);

  const stateRef = useRef(state);
  stateRef.current = state;
  const profilesRef = useRef(state.profiles);
  profilesRef.current = state.profiles;
  const sessionSourceRef = useRef(sessionSource);
  sessionSourceRef.current = sessionSource;

  // Charge et fusionne les données partagées Supabase devant les contenus de démo
  const loadSharedData = useCallback(async (activeUserId?: string | null) => {
    if (!isSupabaseConfigured || !supabase) return;

    const [profilesRes, postsRes, followsRes] = await Promise.all([
      fetchAllProfiles(),
      fetchSharedPosts(),
      fetchAllFollows(),
    ]);

    const [commentsRes, reactionsRes, paymentsRes] = await Promise.all([
      fetchSharedComments(postsRes.kindByPostId),
      fetchPostReactions(postsRes.kindByPostId),
      activeUserId && isUuid(activeUserId)
        ? fetchUserPayments(activeUserId)
        : Promise.resolve({ payments: [], error: null }),
    ]);

    setState((prev) => {
      // Profils : distant prioritaire + conservation des profils de démo
      const remoteProfileIds = new Set(profilesRes.profiles.map((p) => p.id));
      const mergedProfiles = [
        ...profilesRes.profiles,
        ...prev.profiles.filter((p) => !remoteProfileIds.has(p.id)),
      ];

      // Posts / Shorts / Vidéos : contenus Supabase triés par date en tête devant la démo
      const remotePostIds = new Set(postsRes.posts.map((p) => p.id));
      const mergedPosts = [
        ...postsRes.posts.map((p) => ({
          ...p,
          reposts_count: Math.max(
            p.reposts_count,
            reactionsRes.repostsCountByPostId[p.id] || 0
          ),
        })),
        ...prev.posts.filter((p) => !remotePostIds.has(p.id) && !isUuid(p.id)),
      ];

      const remoteShortIds = new Set(postsRes.shorts.map((s) => s.id));
      const mergedShorts = [
        ...postsRes.shorts,
        ...prev.shorts.filter((s) => !remoteShortIds.has(s.id) && !isUuid(s.id)),
      ];

      const remoteVideoIds = new Set(postsRes.videos.map((v) => v.id));
      const mergedVideos = [
        ...postsRes.videos,
        ...prev.videos.filter((v) => !remoteVideoIds.has(v.id) && !isUuid(v.id)),
      ];

      // Commentaires : fusion sans doublons
      const remoteCommentIds = new Set(commentsRes.comments.map((c) => c.id));
      const mergedComments = [
        ...prev.comments.filter((c) => !remoteCommentIds.has(c.id) && !isUuid(c.id)),
        ...commentsRes.comments,
      ];

      // Réactions (likes, enregistrements, repartages)
      const localLikes = prev.likes.filter((l) => !isUuid(l.key.split(':')[1]));
      const mergedLikes = [...reactionsRes.likes, ...localLikes];

      const localBookmarks = prev.bookmarks.filter((b) => !isUuid(b.key.split(':')[1]));
      const mergedBookmarks = [...reactionsRes.bookmarks, ...localBookmarks];

      const localReposts = prev.repostedByMe.filter((id) => !isUuid(id));
      const remoteMyReposts = activeUserId
        ? reactionsRes.repostedByUser
            .filter((r) => r.userId === activeUserId)
            .map((r) => r.postId)
        : [];
      const mergedRepostedByMe = Array.from(new Set([...remoteMyReposts, ...localReposts]));

      // Abonnements
      const localFollows = prev.follows.filter(
        (f) => !isUuid(f.follower_id) || !isUuid(f.following_id)
      );
      const followKeys = new Set<string>();
      const mergedFollows: { follower_id: string; following_id: string }[] = [];
      for (const f of [...followsRes.follows, ...localFollows]) {
        const k = `${f.follower_id}:${f.following_id}`;
        if (!followKeys.has(k)) {
          followKeys.add(k);
          mergedFollows.push(f);
        }
      }

      // Paiements
      const remotePaymentIds = new Set(paymentsRes.payments.map((p) => p.id));
      const mergedPayments =
        activeUserId && isUuid(activeUserId)
          ? [
              ...paymentsRes.payments,
              ...prev.payments.filter(
                (p) => !remotePaymentIds.has(p.id) && p.user_id !== activeUserId
              ),
            ]
          : prev.payments;

      return {
        ...prev,
        profiles: mergedProfiles,
        posts: mergedPosts,
        shorts: mergedShorts,
        videos: mergedVideos,
        comments: mergedComments,
        likes: mergedLikes,
        bookmarks: mergedBookmarks,
        repostedByMe: mergedRepostedByMe,
        follows: mergedFollows,
        payments: mergedPayments,
      };
    });
  }, []);

  // Chargement initial des flux partagés dès l'ouverture (visiteur ou connecté)
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    void loadSharedData(null);
  }, [loadSharedData]);

  // Synchronisation avec Supabase Auth : upsert public.profiles + .maybeSingle()
  const hydrateSupabaseUser = useCallback(
    async (sessionUser: {
      id: string;
      email?: string | null;
      user_metadata?: Record<string, unknown>;
      created_at?: string;
    }) => {
      if (!sessionUser || !sessionUser.id) return;

      const meta =
        sessionUser.user_metadata && typeof sessionUser.user_metadata === 'object'
          ? sessionUser.user_metadata
          : {};
      const existing = profilesRef.current.find((p) => p.id === sessionUser.id);
      const immediateProfile =
        existing ||
        buildFallbackProfile({
          id: sessionUser.id,
          email: sessionUser.email ?? null,
          username: typeof meta.username === 'string' ? meta.username : null,
          displayName:
            typeof meta.display_name === 'string'
              ? meta.display_name
              : typeof meta.full_name === 'string'
              ? meta.full_name
              : null,
          bio: typeof meta.bio === 'string' ? meta.bio : null,
          avatarUrl: typeof meta.avatar_url === 'string' ? meta.avatar_url : null,
          createdAt: sessionUser.created_at ?? null,
        });

      // Mise à jour immédiate de currentUser dans le contexte React
      setAuthenticatedUser(immediateProfile, {
        email: sessionUser.email ?? null,
        source: 'supabase',
        profileError: null,
        isFallback: !existing,
      });
      upsertLocalProfile(immediateProfile, true);

      // Upsert puis lecture via .maybeSingle() (jamais .single()) — si échec, on garde currentUser !
      const profileRes = await upsertProfile({
        id: immediateProfile.id,
        username: immediateProfile.username,
        display_name: immediateProfile.display_name,
        bio: immediateProfile.bio,
        avatar_url: immediateProfile.avatar_url,
      });

      if (profileRes.profile) {
        setAuthenticatedUser(profileRes.profile, {
          email: sessionUser.email ?? null,
          source: 'supabase',
          profileError: null,
          isFallback: false,
        });
        upsertLocalProfile(profileRes.profile, true);
      } else if (profileRes.error) {
        setProfileLoadError(profileRes.error, true);
      }

      void loadSharedData(sessionUser.id);
    },
    [loadSharedData, setAuthenticatedUser, setProfileLoadError, upsertLocalProfile]
  );

  useEffect(() => {
    if (!supabase) return;
    let active = true;

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          console.error('[AgoraSocial] Erreur getSession Supabase :', error.message);
          return;
        }
        const sessionUser = data?.session?.user;
        if (sessionUser?.id) {
          void hydrateSupabaseUser({
            id: sessionUser.id,
            email: sessionUser.email,
            user_metadata:
              sessionUser.user_metadata && typeof sessionUser.user_metadata === 'object'
                ? sessionUser.user_metadata
                : undefined,
            created_at: sessionUser.created_at,
          });
        }
      })
      .catch((err) => {
        console.error('[AgoraSocial] Erreur inattendue getSession :', err);
      });

    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'SIGNED_OUT') {
        if (sessionSourceRef.current === 'supabase') {
          clearAuthenticatedUser();
          setState((prev) => ({ ...prev, currentUserId: null }));
        }
        return;
      }
      if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && session?.user?.id) {
        void hydrateSupabaseUser({
          id: session.user.id,
          email: session.user.email,
          user_metadata:
            session.user.user_metadata && typeof session.user.user_metadata === 'object'
              ? session.user.user_metadata
              : undefined,
          created_at: session.user.created_at,
        });
      }
    });

    return () => {
      active = false;
      subscription?.subscription?.unsubscribe();
    };
  }, [clearAuthenticatedUser, hydrateSupabaseUser]);

  const followingIds = useMemo(() => {
    const set = new Set<string>();
    if (!effectiveUserId) return set;
    for (const f of state.follows) {
      if (f.follower_id === effectiveUserId) set.add(f.following_id);
    }
    return set;
  }, [state.follows, effectiveUserId]);

  const likedKeys = useMemo(() => {
    const set = new Set<string>();
    if (!effectiveUserId) return set;
    for (const l of state.likes) {
      if (l.user_id === effectiveUserId) set.add(l.key);
    }
    return set;
  }, [state.likes, effectiveUserId]);

  const dislikedKeys = useMemo(() => {
    const set = new Set<string>();
    if (!effectiveUserId) return set;
    for (const d of state.dislikes) {
      if (d.user_id === effectiveUserId) set.add(d.key);
    }
    return set;
  }, [state.dislikes, effectiveUserId]);

  const savedKeys = useMemo(() => {
    const set = new Set<string>();
    if (!effectiveUserId) return set;
    for (const b of state.bookmarks) {
      if (b.user_id === effectiveUserId) set.add(b.key);
    }
    return set;
  }, [state.bookmarks, effectiveUserId]);

  const likesCountByKey = useMemo(() => {
    const map: Record<string, number> = {};
    for (const l of state.likes) {
      map[l.key] = (map[l.key] || 0) + 1;
    }
    return map;
  }, [state.likes]);

  const commentsCountByKey = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of state.comments) {
      const k = makeContentKey(c.target_type, c.target_id);
      map[k] = (map[k] || 0) + 1;
    }
    return map;
  }, [state.comments]);

  const unreadNotificationsCount = useMemo(
    () => state.notifications.filter((n) => !n.read).length,
    [state.notifications]
  );

  const visiblePosts = useMemo(() => {
    const sorted = [...state.posts].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    if (feedFilter === 'abonnements') {
      if (!effectiveUserId) return [];
      return sorted.filter(
        (p) => followingIds.has(p.user_id) || p.user_id === effectiveUserId
      );
    }
    return sorted;
  }, [state.posts, feedFilter, followingIds, effectiveUserId]);

  const suggestedProfiles = useMemo(
    () =>
      state.profiles
        .filter((p) => p.id !== effectiveUserId && !followingIds.has(p.id))
        .slice(0, 4),
    [state.profiles, effectiveUserId, followingIds]
  );

  const myPayments = useMemo(() => {
    if (!effectiveUserId) return [];
    return [...state.payments]
      .filter((p) => p.user_id === effectiveUserId)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [state.payments, effectiveUserId]);

  const getFollowersCount = useCallback(
    (userId: string) =>
      state.follows.filter((f) => f.following_id === userId).length,
    [state.follows]
  );

  const getFollowingCount = useCallback(
    (userId: string) =>
      state.follows.filter((f) => f.follower_id === userId).length,
    [state.follows]
  );

  // Authentification locale & Supabase
  const handleLoginSuccess = useCallback(
    (payload: LoginSuccessPayload): boolean => {
      if (!payload || !payload.profileId) {
        console.error('[AgoraSocial] Connexion ignorée : session ou identifiant manquant.');
        return false;
      }

      const existingProfile = profilesById[payload.profileId];
      const meta = payload.metadata ?? {};
      const resolvedProfile =
        existingProfile ||
        buildFallbackProfile({
          id: payload.profileId,
          email: payload.email ?? payload.account?.email ?? null,
          username:
            payload.account?.username ??
            (typeof meta.username === 'string' ? meta.username : null),
          displayName:
            typeof meta.display_name === 'string'
              ? meta.display_name
              : typeof meta.full_name === 'string'
              ? meta.full_name
              : null,
          bio: typeof meta.bio === 'string' ? meta.bio : null,
          avatarUrl: typeof meta.avatar_url === 'string' ? meta.avatar_url : null,
          createdAt: payload.account?.created_at ?? null,
        });

      const missingLocalProfile = payload.source === 'local' && !existingProfile;
      const missingLocalError = missingLocalProfile
        ? "Impossible de charger votre profil complet depuis le stockage local. Vos informations de session sont affichées en secours."
        : null;

      if (missingLocalProfile) {
        console.error(
          `[AgoraSocial] Ligne de profil absente pour le compte local ${payload.profileId}. Utilisation des métadonnées de session.`
        );
      }

      // 1. Mise à jour immédiate de currentUser dans le contexte React
      safeWriteStorage(AUTH_PROMPT_DISMISSED_KEY, '1');
      setAuthenticatedUser(resolvedProfile, {
        email: payload.email ?? payload.account?.email ?? null,
        source: payload.source,
        profileError: missingLocalError,
        isFallback: !existingProfile,
      });
      upsertLocalProfile(resolvedProfile, true);

      // 2. Fermeture du formulaire et navigation vers l'onglet Profil
      setAuthModal({ open: false, mode: 'login', reason: null });
      setActiveTab('profil');

      // 3. Toast affiché uniquement une fois la session réellement confirmée
      showToast(
        existingProfile
          ? `Bienvenue, ${resolvedProfile.display_name} !`
          : 'Connexion réussie !'
      );

      // 4. Si connexion Supabase, upsert public.profiles + lecture .maybeSingle() + chargement partagé
      if (payload.source === 'supabase') {
        void upsertProfile({
          id: resolvedProfile.id,
          username: resolvedProfile.username,
          display_name: resolvedProfile.display_name,
          bio: resolvedProfile.bio,
          avatar_url: resolvedProfile.avatar_url,
        }).then(({ profile: dbProfile, error }) => {
          if (dbProfile) {
            setAuthenticatedUser(dbProfile, {
              email: payload.email ?? null,
              source: 'supabase',
              profileError: null,
              isFallback: false,
            });
            upsertLocalProfile(dbProfile, true);
          } else if (error) {
            setProfileLoadError(error, true);
          }
        });
        void loadSharedData(payload.profileId);
      }

      return true;
    },
    [
      loadSharedData,
      profilesById,
      setAuthenticatedUser,
      setProfileLoadError,
      upsertLocalProfile,
      showToast,
    ]
  );

  const handleRegisterSuccess = useCallback(
    (payload: { account: LocalAccount; profile: Profile }): boolean => {
      if (!payload?.account?.id || !payload?.profile?.id) {
        console.error('[AgoraSocial] Inscription incomplète : compte ou profil manquant.');
        return false;
      }

      safeWriteStorage(AUTH_PROMPT_DISMISSED_KEY, '1');
      // Mise à jour immédiate du contexte React avant fermeture de la modale
      setAuthenticatedUser(payload.profile, {
        email: payload.account.email,
        source: 'local',
        profileError: null,
        isFallback: false,
      });
      setState((prev) => ({
        ...prev,
        currentUserId: payload.profile.id,
        accounts: [...prev.accounts, payload.account],
        profiles: [payload.profile, ...prev.profiles],
      }));
      setAuthModal({ open: false, mode: 'login', reason: null });
      setActiveTab('profil');
      showToast(`Compte @${payload.profile.username} créé !`);
      return true;
    },
    [setAuthenticatedUser, showToast]
  );

  const handleLogout = useCallback(() => {
    const wasSupabase = sessionSource === 'supabase';
    clearAuthenticatedUser();
    setState((prev) => ({ ...prev, currentUserId: null }));
    if (wasSupabase && supabase) {
      supabase.auth.signOut().catch((err) => {
        console.error('[AgoraSocial] Erreur lors de la déconnexion Supabase :', err);
      });
    }
    showToast('Vous êtes déconnecté.');
  }, [clearAuthenticatedUser, sessionSource, showToast]);

  // Actions interactives (optimistes + synchronisées avec Supabase quand configuré)
  const handleToggleFollow = useCallback(
    (targetUserId: string) => {
      const uid = requireAuth("vous abonner à ce compte");
      if (!uid || targetUserId === uid) return;
      const currentlyFollowing = stateRef.current.follows.some(
        (f) => f.follower_id === uid && f.following_id === targetUserId
      );
      setState((prev) => {
        const follows = currentlyFollowing
          ? prev.follows.filter(
              (f) => !(f.follower_id === uid && f.following_id === targetUserId)
            )
          : [...prev.follows, { follower_id: uid, following_id: targetUserId }];
        return { ...prev, follows };
      });
      if (isSupabaseConfigured && isUuid(uid) && isUuid(targetUserId)) {
        void toggleSharedFollow({
          followerId: uid,
          followingId: targetUserId,
          currentlyFollowing,
        }).then(({ error }) => {
          if (error) {
            showToast('Impossible de synchroniser cet abonnement.');
          }
        });
      }
    },
    [requireAuth, showToast]
  );

  const handleToggleLike = useCallback(
    (kind: ContentKind, id: string) => {
      const uid = requireAuth("aimer cette publication");
      if (!uid) return;
      const key = makeContentKey(kind, id);
      const currentlyActive = stateRef.current.likes.some(
        (l) => l.key === key && l.user_id === uid
      );
      setState((prev) => {
        const likes = currentlyActive
          ? prev.likes.filter((l) => !(l.key === key && l.user_id === uid))
          : [...prev.likes, { key, user_id: uid }];
        const dislikes = currentlyActive
          ? prev.dislikes
          : prev.dislikes.filter((d) => !(d.key === key && d.user_id === uid));
        return { ...prev, likes, dislikes };
      });
      if (isSupabaseConfigured && isUuid(uid) && isUuid(id)) {
        void toggleSharedReaction({
          postId: id,
          userId: uid,
          reaction: 'like',
          currentlyActive,
        });
      }
    },
    [requireAuth]
  );

  const handleToggleDislike = useCallback(
    (kind: ContentKind, id: string) => {
      const uid = requireAuth("donner votre avis sur cette vidéo");
      if (!uid) return;
      const key = makeContentKey(kind, id);
      setState((prev) => {
        const exists = prev.dislikes.some((d) => d.key === key && d.user_id === uid);
        const dislikes = exists
          ? prev.dislikes.filter((d) => !(d.key === key && d.user_id === uid))
          : [...prev.dislikes, { key, user_id: uid }];
        const likes = exists
          ? prev.likes
          : prev.likes.filter((l) => !(l.key === key && l.user_id === uid));
        return { ...prev, likes, dislikes };
      });
    },
    [requireAuth]
  );

  const handleToggleSave = useCallback(
    (kind: ContentKind, id: string) => {
      const uid = requireAuth("enregistrer ce contenu dans vos favoris");
      if (!uid) return;
      const key = makeContentKey(kind, id);
      const currentlyActive = stateRef.current.bookmarks.some(
        (b) => b.key === key && b.user_id === uid
      );
      setState((prev) => {
        const bookmarks = currentlyActive
          ? prev.bookmarks.filter((b) => !(b.key === key && b.user_id === uid))
          : [...prev.bookmarks, { key, user_id: uid }];
        return { ...prev, bookmarks };
      });
      showToast(!currentlyActive ? 'Ajouté aux enregistrés' : 'Retiré des enregistrés');
      if (isSupabaseConfigured && isUuid(uid) && isUuid(id)) {
        void toggleSharedReaction({
          postId: id,
          userId: uid,
          reaction: 'save',
          currentlyActive,
        });
      }
    },
    [requireAuth, showToast]
  );

  const handleRepost = useCallback(
    (postId: string) => {
      const uid = requireAuth("repartager cette publication");
      if (!uid) return;
      const already = stateRef.current.repostedByMe.includes(postId);
      setState((prev) => {
        const repostedByMe = already
          ? prev.repostedByMe.filter((id) => id !== postId)
          : [...prev.repostedByMe, postId];
        const posts = prev.posts.map((p) =>
          p.id === postId
            ? { ...p, reposts_count: Math.max(0, p.reposts_count + (already ? -1 : 1)) }
            : p
        );
        return { ...prev, repostedByMe, posts };
      });
      showToast(already ? 'Repartage retiré' : 'Publication repartagée');
      if (isSupabaseConfigured && isUuid(uid) && isUuid(postId)) {
        void toggleSharedReaction({
          postId,
          userId: uid,
          reaction: 'repost',
          currentlyActive: already,
        });
      }
    },
    [requireAuth, showToast]
  );

  const handleShareShort = useCallback(
    (shortId: string) => {
      setState((prev) => ({
        ...prev,
        shorts: prev.shorts.map((s) =>
          s.id === shortId ? { ...s, shares_count: s.shares_count + 1 } : s
        ),
      }));
      showToast('Lien du Short prêt à être partagé');
    },
    [showToast]
  );

  const handleAddComment = useCallback(
    (targetType: ContentKind, targetId: string, content: string): boolean => {
      const uid = requireAuth("commenter cette publication");
      if (!uid) return false;
      const tempId = `cmt-${Date.now()}`;
      const now = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        comments: [
          ...prev.comments,
          {
            id: tempId,
            target_type: targetType,
            target_id: targetId,
            user_id: uid,
            content,
            created_at: now,
          },
        ],
      }));
      if (isSupabaseConfigured && isUuid(uid) && isUuid(targetId)) {
        void insertSharedComment({ postId: targetId, userId: uid, content }).then(
          ({ id: remoteId, created_at, error }) => {
            if (error) {
              showToast('Commentaire affiché localement (erreur serveur).');
              return;
            }
            if (remoteId) {
              setState((prev) => ({
                ...prev,
                comments: prev.comments.map((c) =>
                  c.id === tempId
                    ? { ...c, id: remoteId, created_at: created_at || c.created_at }
                    : c
                ),
              }));
            }
          }
        );
      }
      return true;
    },
    [requireAuth, showToast]
  );

  const handleDeleteComment = useCallback(
    (commentId: string) => {
      const uid = effectiveUserId;
      setState((prev) => ({
        ...prev,
        comments: prev.comments.filter((c) => c.id !== commentId),
      }));
      if (isSupabaseConfigured && uid && isUuid(uid) && isUuid(commentId)) {
        void deleteSharedComment(commentId, uid);
      }
    },
    [effectiveUserId]
  );

  const handlePublishPost = useCallback(
    (payload: { content: string; category: PostCategory; imageUrl: string | null }) => {
      const uid = requireAuth("publier un post");
      if (!uid) return;
      const tempId = `post-${Date.now()}`;
      const newPost: FeedPost = {
        id: tempId,
        user_id: uid,
        content: payload.content,
        category: payload.category,
        image_url: payload.imageUrl,
        video_preview: null,
        reposts_count: 0,
        created_at: new Date().toISOString(),
      };
      setState((prev) => ({ ...prev, posts: [newPost, ...prev.posts] }));
      setFeedFilter('pour_vous');
      setActiveTab('accueil');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast('Post publié !');

      if (isSupabaseConfigured && isUuid(uid)) {
        void insertSharedPost({
          userId: uid,
          kind: 'post',
          category: payload.category,
          content: payload.content,
          imageUrl: payload.imageUrl,
        }).then(({ id: remoteId, created_at, error }) => {
          if (error) {
            showToast('Post enregistré localement (erreur de synchronisation).');
            return;
          }
          if (remoteId) {
            setState((prev) => ({
              ...prev,
              posts: prev.posts.map((p) =>
                p.id === tempId
                  ? { ...p, id: remoteId, created_at: created_at || p.created_at }
                  : p
              ),
            }));
          }
        });
      }
    },
    [requireAuth, showToast]
  );

  const handlePublishShort = useCallback(
    (payload: {
      caption: string;
      category: PostCategory;
      videoUrl: string;
      youtubeId: string | null;
      posterUrl: string;
      isLocalVideo: boolean;
    }) => {
      const uid = requireAuth("publier un Short");
      if (!uid) return;
      const tempId = `short-${Date.now()}`;
      const newShort: ShortItem = {
        id: tempId,
        user_id: uid,
        caption: payload.caption,
        category: payload.category,
        video_url: payload.videoUrl,
        youtube_id: payload.youtubeId,
        poster_url: payload.posterUrl,
        is_local_video: payload.isLocalVideo,
        shares_count: 0,
        created_at: new Date().toISOString(),
      };
      setState((prev) => ({ ...prev, shorts: [newShort, ...prev.shorts] }));
      setSelectedShortId(newShort.id);
      setActiveTab('shorts');
      showToast(
        payload.isLocalVideo
          ? 'Short publié localement. Ajoutez un lien YouTube ou public pour les autres téléphones.'
          : 'Short publié !'
      );

      if (isSupabaseConfigured && isUuid(uid)) {
        void insertSharedPost({
          userId: uid,
          kind: 'short',
          category: payload.category,
          content: payload.caption,
          videoUrl: payload.isLocalVideo ? null : payload.videoUrl,
          youtubeId: payload.youtubeId,
          thumbnailUrl: payload.posterUrl,
        }).then(({ id: remoteId, created_at, error }) => {
          if (error) {
            showToast('Short enregistré localement (erreur de synchronisation).');
            return;
          }
          if (remoteId) {
            setState((prev) => ({
              ...prev,
              shorts: prev.shorts.map((s) =>
                s.id === tempId
                  ? { ...s, id: remoteId, created_at: created_at || s.created_at }
                  : s
              ),
            }));
            setSelectedShortId((curr) => (curr === tempId ? remoteId : curr));
          }
        });
      }
    },
    [requireAuth, showToast]
  );

  const handleOpenPublishPreset = useCallback(
    (format: PublishFormat, mode: 'upload' | 'youtube') => {
      if (!requireAuth("publier un contenu")) return;
      setPublishPreset({ format, focusYoutube: mode === 'youtube' });
      setActiveTab('publier');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [requireAuth]
  );

  const handlePublishVideo = useCallback(
    (payload: {
      title: string;
      description: string;
      category: Exclude<VideoCategory, 'Tout'>;
      videoUrl: string;
      youtubeId: string | null;
      isLocalVideo: boolean;
      thumbnailUrl: string;
      duration: string;
    }) => {
      const uid = requireAuth("publier une vidéo");
      if (!uid) return;
      const tempId = `vid-${Date.now()}`;
      const newVideo: LongVideo = {
        id: tempId,
        user_id: uid,
        title: payload.title,
        description: payload.description,
        category: payload.category,
        video_url: payload.videoUrl,
        youtube_id: payload.youtubeId,
        is_local_video: payload.isLocalVideo,
        thumbnail_url: payload.thumbnailUrl,
        duration: payload.duration,
        views_count: 1,
        is_trending: false,
        created_at: new Date().toISOString(),
      };
      setState((prev) => ({ ...prev, videos: [newVideo, ...prev.videos] }));
      setSelectedVideoId(newVideo.id);
      setActiveTab('videos');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast(
        payload.isLocalVideo
          ? 'Vidéo publiée localement. Ajoutez un lien YouTube ou public pour les autres téléphones.'
          : 'Vidéo publiée !'
      );

      if (isSupabaseConfigured && isUuid(uid)) {
        void insertSharedPost({
          userId: uid,
          kind: 'video',
          category: payload.category,
          title: payload.title,
          content: payload.description,
          videoUrl: payload.isLocalVideo ? null : payload.videoUrl,
          youtubeId: payload.youtubeId,
          thumbnailUrl: payload.thumbnailUrl,
          duration: payload.duration,
        }).then(({ id: remoteId, created_at, error }) => {
          if (error) {
            showToast('Vidéo enregistrée localement (erreur de synchronisation).');
            return;
          }
          if (remoteId) {
            setState((prev) => ({
              ...prev,
              videos: prev.videos.map((v) =>
                v.id === tempId
                  ? { ...v, id: remoteId, created_at: created_at || v.created_at }
                  : v
              ),
            }));
            setSelectedVideoId((curr) => (curr === tempId ? remoteId : curr));
          }
        });
      }
    },
    [requireAuth, showToast]
  );

  const handleDeletePost = useCallback(
    (postId: string) => {
      const uid = effectiveUserId;
      setState((prev) => ({
        ...prev,
        posts: prev.posts.filter((p) => p.id !== postId),
      }));
      showToast('Publication supprimée');
      if (isSupabaseConfigured && uid && isUuid(uid) && isUuid(postId)) {
        void deleteSharedPost(postId, uid);
      }
    },
    [effectiveUserId, showToast]
  );

  const handleUpdateProfile = useCallback(
    (patch: Partial<Pick<Profile, 'display_name' | 'username' | 'bio' | 'avatar_url'>>) => {
      const uid = requireAuth("modifier votre profil");
      if (!uid) return;
      const base =
        currentUser && currentUser.id === uid
          ? currentUser
          : buildFallbackProfile({ id: uid, email: sessionEmail });
      const merged: Profile = { ...base, ...patch };
      updateAuthenticatedUser(patch);
      setState((prev) => {
        const exists = prev.profiles.some((p) => p.id === uid);
        if (exists) {
          return {
            ...prev,
            profiles: prev.profiles.map((p) => (p.id === uid ? merged : p)),
          };
        }
        return {
          ...prev,
          profiles: [merged, ...prev.profiles],
        };
      });
      showToast('Profil mis à jour');

      if (isSupabaseConfigured && isUuid(uid)) {
        void upsertProfile({
          id: merged.id,
          username: merged.username,
          display_name: merged.display_name,
          bio: merged.bio,
          avatar_url: merged.avatar_url,
        }).then(({ profile: dbProfile, error }) => {
          if (dbProfile) {
            setAuthenticatedUser(dbProfile, {
              email: sessionEmail,
              source: 'supabase',
              profileError: null,
              isFallback: false,
            });
          } else if (error) {
            setProfileLoadError(error, true);
          }
        });
      }
    },
    [
      requireAuth,
      updateAuthenticatedUser,
      setAuthenticatedUser,
      setProfileLoadError,
      currentUser,
      sessionEmail,
      showToast,
    ]
  );

  const handleInitiatePayment = useCallback(
    async (params: { purpose: string; amount: number }) => {
      const uid = requireAuth("soutenir cette publication");
      if (!uid) {
        throw new Error('Connexion requise pour enregistrer un paiement.');
      }
      const record = await createAgoraPayment({
        userId: uid,
        purpose: params.purpose,
        amount: params.amount,
      });
      setState((prev) => ({
        ...prev,
        payments: [record, ...prev.payments],
      }));
      return record;
    },
    [requireAuth]
  );

  const handleSubmitReport = useCallback(
    (payload: { postId: string; reason: ReportReason; details: string }) => {
      const uid = requireAuth("signaler un contenu");
      if (!uid) return;
      setState((prev) => ({
        ...prev,
        reports: [
          ...prev.reports,
          {
            id: `rep-${Date.now()}`,
            post_id: payload.postId,
            user_id: uid,
            reason: payload.reason,
            details: payload.details,
            created_at: new Date().toISOString(),
          },
        ],
      }));
      showToast('Signalement envoyé, merci.');
    },
    [requireAuth, showToast]
  );

  const handleOpenComments = useCallback(
    (kind: ContentKind, id: string, title: string) => {
      setCommentsTarget({ kind, id, title });
    },
    []
  );

  const handleMarkAllNotificationsRead = useCallback(() => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, read: true })),
    }));
  }, []);

  const handleSelectNotification = useCallback((item: NotificationItem) => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.id === item.id ? { ...n, read: true } : n
      ),
    }));
    setActiveTab(item.target_tab);
    if (item.target_tab === 'videos' && item.target_id) {
      setSelectedVideoId(item.target_id);
    } else if (item.target_tab === 'shorts' && item.target_id) {
      setSelectedShortId(item.target_id);
    } else if (item.target_tab === 'accueil' && item.target_id) {
      window.setTimeout(() => {
        document
          .getElementById(`post-${item.target_id}`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 100);
    }
  }, []);

  const handleNavClick = useCallback(
    (tab: AppTab) => {
      if (tab === 'publier' && !requireAuth("publier un contenu")) {
        return;
      }
      setActiveTab(tab);
      if (tab !== 'videos') setSelectedVideoId(null);
      if (tab === 'accueil') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [requireAuth]
  );

  const jumpToPost = useCallback((postId: string) => {
    setFeedFilter('pour_vous');
    setActiveTab('accueil');
    window.setTimeout(() => {
      document
        .getElementById(`post-${postId}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
  }, []);

  const jumpToShort = useCallback((shortId: string) => {
    setSelectedShortId(shortId);
    setActiveTab('shorts');
  }, []);

  const jumpToVideo = useCallback((videoId: string) => {
    setSelectedVideoId(videoId);
    setActiveTab('videos');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const activeComments = useMemo(() => {
    if (!commentsTarget) return [];
    return state.comments.filter(
      (c) =>
        c.target_type === commentsTarget.kind && c.target_id === commentsTarget.id
    );
  }, [state.comments, commentsTarget]);

  const drawerProfile = drawerProfileId ? profilesById[drawerProfileId] || null : null;

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* En-tête mobile compact */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-slate-100 bg-white/95 px-3.5 backdrop-blur-sm lg:hidden">
        <button
          type="button"
          onClick={() => {
            setActiveTab('accueil');
            setSelectedVideoId(null);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="flex min-w-0 items-center gap-2"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-700 font-display text-base font-extrabold text-white shadow-sm">
            A
          </span>
          <span className="truncate font-display text-lg font-extrabold tracking-tight text-slate-900">
            AgoraSocial
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          {!currentUser && (
            <button
              type="button"
              onClick={() => openAuth('login', null)}
              className="inline-flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-lg border border-blue-700 bg-white px-2.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50"
            >
              <LogIn className="h-3.5 w-3.5 shrink-0" />
              <span>Connexion</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="flex h-10 w-10 items-center justify-center rounded-full text-slate-700 transition-colors hover:bg-slate-100"
            aria-label="Rechercher"
          >
            <Search className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setNotificationsOpen(true)}
            className="relative flex h-10 w-10 items-center justify-center rounded-full text-slate-700 transition-colors hover:bg-slate-100"
            aria-label="Notifications"
          >
            <Bell className="h-5 w-5" />
            {unreadNotificationsCount > 0 && (
              <span className="absolute right-1.5 top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-blue-700 px-1 text-[10px] font-bold text-white">
                {unreadNotificationsCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Mise en page desktop 3 colonnes / mobile plein écran fluide */}
      <div className="mx-auto flex min-h-screen w-full max-w-7xl justify-center lg:gap-8 lg:px-6 lg:py-4">
        {/* Barre latérale gauche desktop */}
        <aside className="hidden lg:sticky lg:top-4 lg:flex lg:h-[calc(100vh-2rem)] lg:w-60 lg:shrink-0 lg:flex-col lg:justify-between">
          <div className="space-y-6">
            <button
              type="button"
              onClick={() => {
                setActiveTab('accueil');
                setSelectedVideoId(null);
              }}
              className="flex items-center gap-3 px-2"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-700 font-display text-lg font-extrabold text-white shadow-sm">
                A
              </span>
              <span className="font-display text-xl font-extrabold tracking-tight text-slate-900">
                AgoraSocial
              </span>
            </button>

            <nav className="space-y-1" aria-label="Navigation principale">
              {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleNavClick(id)}
                    className={`flex min-h-[46px] w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold transition-colors ${
                      active
                        ? 'bg-blue-50 text-blue-700'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="h-5 w-5 shrink-0" />
                    <span>{label}</span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="flex min-h-[46px] w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100"
              >
                <Search className="h-5 w-5 shrink-0" />
                <span>Rechercher</span>
              </button>

              <button
                type="button"
                onClick={() => setNotificationsOpen(true)}
                className="flex min-h-[46px] w-full items-center justify-between rounded-xl px-3 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100"
              >
                <span className="flex items-center gap-3">
                  <Bell className="h-5 w-5 shrink-0" />
                  <span>Notifications</span>
                </span>
                {unreadNotificationsCount > 0 && (
                  <span className="rounded-md bg-blue-700 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-white">
                    {unreadNotificationsCount}
                  </span>
                )}
              </button>
            </nav>

            <PWAInstallButton />
          </div>

          {currentUser ? (
            <button
              type="button"
              onClick={() => setActiveTab('profil')}
              className="flex items-center gap-3 rounded-xl p-2 text-left transition-colors hover:bg-slate-100"
            >
              <Avatar
                name={currentUser.display_name}
                src={currentUser.avatar_url}
                size="md"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-slate-900">
                  {currentUser.display_name}
                </p>
                <p className="truncate text-xs text-slate-500">
                  @{currentUser.username}
                </p>
              </div>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openAuth('login', null)}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-3 text-sm font-bold text-white transition-colors hover:bg-blue-800"
            >
              <LogIn className="h-4 w-4 shrink-0" />
              <span>Se connecter / S&apos;inscrire</span>
            </button>
          )}
        </aside>

        {/* Colonne principale */}
        <main
          className={`min-w-0 flex-1 ${
            activeTab === 'shorts'
              ? 'bg-slate-950 pb-[calc(64px+env(safe-area-inset-bottom,0px))] lg:max-w-[460px] lg:bg-transparent lg:pb-0'
              : activeTab === 'videos'
              ? 'max-w-3xl pb-24 lg:pb-8'
              : 'max-w-2xl pb-24 lg:border-x lg:border-slate-100 lg:pb-8'
          }`}
        >
          {activeTab === 'accueil' && (
            <>
              {/* Sous-onglets Pour vous / Abonnements */}
              <div className="sticky top-14 z-20 grid grid-cols-2 border-b border-slate-100 bg-white/95 backdrop-blur-sm lg:top-0">
                {[
                  { id: 'pour_vous' as const, label: 'Pour vous' },
                  { id: 'abonnements' as const, label: 'Abonnements' },
                ].map((tab) => {
                  const active = feedFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFeedFilter(tab.id)}
                      className={`relative min-h-[48px] text-sm font-semibold transition-colors ${
                        active ? 'text-blue-700' : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <span>{tab.label}</span>
                      {active && (
                        <span className="absolute bottom-0 left-1/4 right-1/4 h-0.5 rounded-full bg-blue-700" />
                      )}
                    </button>
                  );
                })}
              </div>

              {visiblePosts.length === 0 ? (
                <div className="px-6 py-16 text-center">
                  <p className="font-display text-base font-bold text-slate-900">
                    {currentUser
                      ? 'Aucune publication dans vos abonnements'
                      : 'Connectez-vous pour suivre vos abonnements'}
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    {currentUser
                      ? "Suivez d'autres membres depuis « Pour vous » ou la recherche."
                      : 'Parcourez librement « Pour vous » ou créez un compte pour personnaliser votre fil.'}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      currentUser
                        ? setFeedFilter('pour_vous')
                        : openAuth('register', null)
                    }
                    className="mt-4 min-h-[44px] rounded-xl bg-blue-700 px-5 text-sm font-semibold text-white hover:bg-blue-800"
                  >
                    {currentUser ? 'Voir Pour vous' : 'Créer un compte'}
                  </button>
                </div>
              ) : (
                <div>
                  {visiblePosts.map((post) => {
                    const key = makeContentKey('post', post.id);
                    return (
                      <PostCard
                        key={post.id}
                        post={post}
                        author={profilesById[post.user_id]}
                        currentUserId={effectiveUserId}
                        isFollowing={followingIds.has(post.user_id)}
                        isLiked={likedKeys.has(key)}
                        isSaved={savedKeys.has(key)}
                        isReposted={state.repostedByMe.includes(post.id)}
                        likesCount={likesCountByKey[key] || 0}
                        commentsCount={commentsCountByKey[key] || 0}
                        onToggleFollow={handleToggleFollow}
                        onToggleLike={(id) => handleToggleLike('post', id)}
                        onToggleSave={(id) => handleToggleSave('post', id)}
                        onRepost={handleRepost}
                        onOpenComments={(id) =>
                          handleOpenComments('post', id, 'Commentaires')
                        }
                        onOpenProfile={(userId) => setDrawerProfileId(userId)}
                        onOpenVideoPreview={(kind, targetId) => {
                          if (kind === 'short') jumpToShort(targetId);
                          else jumpToVideo(targetId);
                        }}
                        onOpenReport={(p) => {
                          if (requireAuth("signaler ce contenu")) setReportPost(p);
                        }}
                        onOpenPayment={(p) => {
                          if (requireAuth("soutenir cette publication")) setPaymentPost(p);
                        }}
                        onDeletePost={handleDeletePost}
                      />
                    );
                  })}
                </div>
              )}
            </>
          )}

          {activeTab === 'shorts' && (
            <ShortsView
              shorts={state.shorts}
              initialShortId={selectedShortId}
              profilesById={profilesById}
              currentUserId={effectiveUserId}
              followingIds={followingIds}
              likedKeys={likedKeys}
              savedKeys={savedKeys}
              likesCountByKey={likesCountByKey}
              commentsCountByKey={commentsCountByKey}
              onToggleFollow={handleToggleFollow}
              onToggleLike={(id) => handleToggleLike('short', id)}
              onToggleSave={(id) => handleToggleSave('short', id)}
              onOpenComments={(id) =>
                handleOpenComments('short', id, 'Commentaires du Short')
              }
              onShare={handleShareShort}
              onOpenProfile={(userId) => setDrawerProfileId(userId)}
              onOpenPublish={handleOpenPublishPreset}
            />
          )}

          {activeTab === 'publier' && (
            <PublishView
              initialFormat={publishPreset.format}
              focusYoutube={publishPreset.focusYoutube}
              onPublishPost={handlePublishPost}
              onPublishShort={handlePublishShort}
              onPublishVideo={handlePublishVideo}
            />
          )}

          {activeTab === 'videos' && (
            <VideosView
              videos={state.videos}
              selectedVideoId={selectedVideoId}
              profilesById={profilesById}
              currentUserId={effectiveUserId}
              followingIds={followingIds}
              likedKeys={likedKeys}
              dislikedKeys={dislikedKeys}
              savedKeys={savedKeys}
              likesCountByKey={likesCountByKey}
              comments={state.comments}
              onSelectVideo={setSelectedVideoId}
              onToggleFollow={handleToggleFollow}
              onToggleLike={(id) => handleToggleLike('video', id)}
              onToggleDislike={(id) => handleToggleDislike('video', id)}
              onToggleSave={(id) => handleToggleSave('video', id)}
              onAddComment={(videoId, content) =>
                handleAddComment('video', videoId, content)
              }
              onDeleteComment={handleDeleteComment}
              onOpenProfile={(userId) => setDrawerProfileId(userId)}
              onOpenPublish={handleOpenPublishPreset}
            />
          )}

          {activeTab === 'profil' && (
            <ProfileView
              profile={currentUser}
              sessionEmail={sessionEmail}
              profileError={profileLoadError}
              onDismissProfileError={clearProfileError}
              posts={state.posts}
              shorts={state.shorts}
              videos={state.videos}
              savedKeys={savedKeys}
              followersCount={currentUser ? getFollowersCount(currentUser.id) : 0}
              followingCount={currentUser ? getFollowingCount(currentUser.id) : 0}
              payments={myPayments}
              onOpenAuth={(mode) => openAuth(mode, null)}
              onLogout={handleLogout}
              onOpenPublish={(format) => handleOpenPublishPreset(format, 'upload')}
              onUpdateProfile={handleUpdateProfile}
              onInitiatePayment={handleInitiatePayment}
              onSelectPost={jumpToPost}
              onSelectShort={jumpToShort}
              onSelectVideo={jumpToVideo}
            />
          )}
        </main>

        {/* Colonne droite suggestions desktop */}
        {activeTab !== 'shorts' && (
          <aside className="hidden xl:sticky xl:top-4 xl:block xl:h-fit xl:w-72 xl:shrink-0 space-y-5">
            <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4">
              <h2 className="font-display text-sm font-bold text-slate-900">
                Membres à découvrir
              </h2>
              <div className="mt-3 space-y-3">
                {suggestedProfiles.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Vous suivez déjà toute la communauté !
                  </p>
                ) : (
                  suggestedProfiles.map((member) => (
                    <div
                      key={member.id}
                      className="flex items-center justify-between gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => setDrawerProfileId(member.id)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                      >
                        <Avatar
                          name={member.display_name}
                          src={member.avatar_url}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-slate-900">
                            {member.display_name}
                          </p>
                          <p className="truncate text-[11px] text-slate-500">
                            @{member.username}
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleFollow(member.id)}
                        className="min-h-[32px] shrink-0 whitespace-nowrap rounded-lg border border-blue-700 bg-white px-2.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-50"
                      >
                        S&apos;abonner
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* Barre de navigation fixe mobile (5 onglets) */}
      <nav
        aria-label="Navigation mobile"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-sm pb-safe lg:hidden"
      >
        <div className="grid h-16 grid-cols-5">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleNavClick(id)}
                className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
                  active ? 'text-blue-700' : 'text-slate-500 hover:text-slate-800'
                }`}
                aria-current={active ? 'page' : undefined}
              >
                <Icon className={`h-5 w-5 ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modales & tiroirs */}
      <AuthModal
        open={authModal.open}
        initialMode={authModal.mode}
        reasonMessage={authModal.reason}
        accounts={state.accounts}
        profiles={state.profiles}
        onClose={closeAuth}
        onLoginSuccess={handleLoginSuccess}
        onRegisterSuccess={handleRegisterSuccess}
      />

      <SearchModal
        open={searchOpen}
        profiles={state.profiles}
        posts={state.posts}
        shorts={state.shorts}
        videos={state.videos}
        currentUserId={effectiveUserId}
        followingIds={followingIds}
        onClose={() => setSearchOpen(false)}
        onToggleFollow={handleToggleFollow}
        onOpenProfile={(id) => setDrawerProfileId(id)}
        onSelectPost={jumpToPost}
        onSelectShort={jumpToShort}
        onSelectVideo={jumpToVideo}
      />

      <NotificationsSheet
        open={notificationsOpen}
        notifications={state.notifications}
        profilesById={profilesById}
        onClose={() => setNotificationsOpen(false)}
        onMarkAllRead={handleMarkAllNotificationsRead}
        onSelectNotification={handleSelectNotification}
      />

      <CommentsDrawer
        open={Boolean(commentsTarget)}
        targetType={commentsTarget?.kind || 'post'}
        targetId={commentsTarget?.id || ''}
        title={commentsTarget?.title}
        comments={activeComments}
        profilesById={profilesById}
        currentUserId={effectiveUserId}
        onClose={() => setCommentsTarget(null)}
        onAddComment={handleAddComment}
        onDeleteComment={handleDeleteComment}
        onOpenProfile={(id) => setDrawerProfileId(id)}
      />

      <ProfileDrawer
        profile={drawerProfile}
        posts={state.posts}
        shorts={state.shorts}
        videos={state.videos}
        currentUserId={effectiveUserId}
        isFollowing={drawerProfile ? followingIds.has(drawerProfile.id) : false}
        followersCount={drawerProfile ? getFollowersCount(drawerProfile.id) : 0}
        followingCount={drawerProfile ? getFollowingCount(drawerProfile.id) : 0}
        onClose={() => setDrawerProfileId(null)}
        onToggleFollow={handleToggleFollow}
        onSelectPost={jumpToPost}
        onSelectShort={jumpToShort}
        onSelectVideo={jumpToVideo}
      />

      <ReportModal
        post={reportPost}
        authorLabel={
          reportPost
            ? profilesById[reportPost.user_id]?.display_name ||
              profilesById[reportPost.user_id]?.username
            : undefined
        }
        onClose={() => setReportPost(null)}
        onSubmit={handleSubmitReport}
      />

      <PaymentModal
        post={paymentPost}
        authorLabel={
          paymentPost
            ? profilesById[paymentPost.user_id]?.display_name ||
              profilesById[paymentPost.user_id]?.username
            : undefined
        }
        payments={myPayments}
        onClose={() => setPaymentPost(null)}
        onInitiatePayment={handleInitiatePayment}
      />

      <OfflineBanner />

      {toast && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-lg lg:bottom-6"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
