import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Compass,
  Home,
  PlusSquare,
  Search,
  User,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import {
  addCommentToPost,
  createPaymentRecord,
  createPost,
  deleteCommentById,
  deletePostById,
  fetchAllData,
  saveDemoState,
  setDemoUserId,
  signInWithEmail,
  signOutAccount,
  signUpWithEmail,
  submitReportRemote,
  toggleBookmarkRemote,
  toggleFollowRemote,
  toggleLikeRemote,
  updateProfileRemote,
} from './lib/socialStore';
import { DEMO_CURRENT_USER_ID } from './lib/seedData';
import { isSupabaseConfigured, supabase } from './lib/supabaseClient';
import {
  AppTab,
  FeedFilter,
  PaymentRecord,
  Post,
  Profile,
  ReportReason,
  SocialState,
  Topic,
  TOPICS,
} from './types/social';
import { Avatar } from './components/Avatar';
import { DiscoverView } from './components/DiscoverView';
import { OfflineBanner, PWAInstallButton } from './components/PWAInstallButton';
import { PaymentModal } from './components/PaymentModal';
import { PostCard } from './components/PostCard';
import { ProfileDrawer } from './components/ProfileDrawer';
import { ProfileView } from './components/ProfileView';
import { PublishView } from './components/PublishView';
import { ReportModal } from './components/ReportModal';

const EMPTY_STATE: SocialState = {
  profiles: [],
  posts: [],
  comments: [],
  likes: [],
  follows: [],
  bookmarks: [],
  reports: [],
  payments: [],
};

const NAV_ITEMS: { id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'accueil', label: 'Accueil', icon: Home },
  { id: 'decouvrir', label: 'Découvrir', icon: Compass },
  { id: 'publier', label: 'Publier', icon: PlusSquare },
  { id: 'profil', label: 'Profil', icon: User },
];

export default function App() {
  const [state, setState] = useState<SocialState>(EMPTY_STATE);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<AppTab>('accueil');
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('pour_vous');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTopic, setSelectedTopic] = useState<Topic | 'Tout'>('Tout');
  const [reportTarget, setReportTarget] = useState<Post | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<Post | null>(null);
  const [drawerProfileId, setDrawerProfileId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 2600);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchAllData();
      setState(result.state);
      setCurrentUserId(result.currentUserId);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();

    if (isSupabaseConfigured && supabase) {
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange(() => {
        void loadData();
      });
      return () => subscription.unsubscribe();
    }
  }, [loadData]);

  const updateState = useCallback((updater: (prev: SocialState) => SocialState) => {
    setState((prev) => {
      const next = updater(prev);
      if (!isSupabaseConfigured) {
        saveDemoState(next);
      }
      return next;
    });
  }, []);

  const profilesById = useMemo(() => {
    const map = new Map<string, Profile>();
    state.profiles.forEach((p) => map.set(p.id, p));
    return map;
  }, [state.profiles]);

  const currentUser = currentUserId ? profilesById.get(currentUserId) ?? null : null;

  const sortedPosts = useMemo(
    () =>
      [...state.posts].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      ),
    [state.posts]
  );

  const feedPosts = useMemo(() => {
    if (feedFilter === 'pour_vous') return sortedPosts;
    if (!currentUserId) return [];
    const followedSet = new Set(
      state.follows
        .filter((f) => f.user_id === currentUserId)
        .map((f) => f.following_id)
    );
    followedSet.add(currentUserId);
    return sortedPosts.filter((p) => followedSet.has(p.user_id));
  }, [feedFilter, sortedPosts, state.follows, currentUserId]);

  const suggestedProfiles = useMemo(() => {
    return state.profiles
      .filter((p) => p.id !== currentUserId)
      .sort((a, b) => {
        const af = state.follows.filter((f) => f.following_id === a.id).length;
        const bf = state.follows.filter((f) => f.following_id === b.id).length;
        if (bf !== af) return bf - af;
        return a.display_name.localeCompare(b.display_name, 'fr');
      })
      .slice(0, 4);
  }, [state.profiles, state.follows, currentUserId]);

  const handleToggleLike = useCallback(
    (postId: string) => {
      if (!currentUserId) return;
      const alreadyLiked = state.likes.some(
        (l) => l.post_id === postId && l.user_id === currentUserId
      );
      updateState((prev) => ({
        ...prev,
        likes: alreadyLiked
          ? prev.likes.filter(
              (l) => !(l.post_id === postId && l.user_id === currentUserId)
            )
          : [...prev.likes, { post_id: postId, user_id: currentUserId }],
      }));
      void toggleLikeRemote(postId, currentUserId, alreadyLiked);
    },
    [currentUserId, state.likes, updateState]
  );

  const handleToggleBookmark = useCallback(
    (postId: string) => {
      if (!currentUserId) return;
      const alreadySaved = state.bookmarks.some(
        (b) => b.post_id === postId && b.user_id === currentUserId
      );
      updateState((prev) => ({
        ...prev,
        bookmarks: alreadySaved
          ? prev.bookmarks.filter(
              (b) => !(b.post_id === postId && b.user_id === currentUserId)
            )
          : [...prev.bookmarks, { post_id: postId, user_id: currentUserId }],
      }));
      showToast(alreadySaved ? 'Retiré des favoris' : 'Enregistré en favori');
      void toggleBookmarkRemote(postId, currentUserId, alreadySaved);
    },
    [currentUserId, state.bookmarks, updateState, showToast]
  );

  const handleToggleFollow = useCallback(
    (targetId: string) => {
      if (!currentUserId || targetId === currentUserId) return;
      const alreadyFollowing = state.follows.some(
        (f) => f.user_id === currentUserId && f.following_id === targetId
      );
      updateState((prev) => ({
        ...prev,
        follows: alreadyFollowing
          ? prev.follows.filter(
              (f) => !(f.user_id === currentUserId && f.following_id === targetId)
            )
          : [...prev.follows, { user_id: currentUserId, following_id: targetId }],
      }));
      const targetName = profilesById.get(targetId)?.display_name;
      if (targetName) {
        showToast(
          alreadyFollowing
            ? `Désabonné de ${targetName}`
            : `Vous suivez ${targetName}`
        );
      }
      void toggleFollowRemote(currentUserId, targetId, alreadyFollowing);
    },
    [currentUserId, state.follows, profilesById, updateState, showToast]
  );

  const handleAddComment = useCallback(
    async (postId: string, content: string) => {
      if (!currentUserId) return;
      const created = await addCommentToPost(postId, currentUserId, content);
      updateState((prev) => ({
        ...prev,
        comments: [...prev.comments, created],
      }));
    },
    [currentUserId, updateState]
  );

  const handleDeleteComment = useCallback(
    (commentId: string) => {
      if (!currentUserId) return;
      updateState((prev) => ({
        ...prev,
        comments: prev.comments.filter((c) => c.id !== commentId),
      }));
      void deleteCommentById(commentId, currentUserId);
    },
    [currentUserId, updateState]
  );

  const handleDeletePost = useCallback(
    (postId: string) => {
      if (!currentUserId) return;
      updateState((prev) => ({
        ...prev,
        posts: prev.posts.filter((p) => p.id !== postId),
        comments: prev.comments.filter((c) => c.post_id !== postId),
        likes: prev.likes.filter((l) => l.post_id !== postId),
        bookmarks: prev.bookmarks.filter((b) => b.post_id !== postId),
      }));
      showToast('Publication supprimée');
      void deletePostById(postId, currentUserId);
    },
    [currentUserId, updateState, showToast]
  );

  const handlePublish = useCallback(
    async (params: {
      content: string;
      topic: Topic;
      imageUrl: string | null;
      imageSizeKb: number | null;
      videoUrl: string | null;
    }) => {
      if (!currentUserId) return;
      const created = await createPost({ userId: currentUserId, ...params });
      updateState((prev) => ({
        ...prev,
        posts: [created, ...prev.posts],
      }));
      setFeedFilter('pour_vous');
      setActiveTab('accueil');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast('Publication partagée');
    },
    [currentUserId, updateState, showToast]
  );

  const handleReportSubmit = useCallback(
    async (postId: string, reason: ReportReason, details: string) => {
      if (!currentUserId) return;
      await submitReportRemote({ postId, userId: currentUserId, reason, details });
      updateState((prev) => ({
        ...prev,
        reports: [
          ...prev.reports,
          {
            id: crypto.randomUUID(),
            post_id: postId,
            user_id: currentUserId,
            reason,
            details,
            created_at: new Date().toISOString(),
          },
        ],
      }));
      showToast('Signalement enregistré, merci.');
    },
    [currentUserId, updateState, showToast]
  );

  const handleSignIn = useCallback(
    async (email: string, password: string): Promise<string | undefined> => {
      const res = await signInWithEmail(email, password);
      if (res.error) return res.error;
      await loadData();
      showToast('Connexion réussie');
      return undefined;
    },
    [loadData, showToast]
  );

  const handleSignUp = useCallback(
    async (params: {
      email: string;
      password: string;
      displayName: string;
      username: string;
    }): Promise<{ error?: string; notice?: string }> => {
      const res = await signUpWithEmail(params);
      if (res.error) return { error: res.error };
      if (res.notice) return { notice: res.notice };
      await loadData();
      showToast('Bienvenue sur AgoraSocial !');
      return {};
    },
    [loadData, showToast]
  );

  const handleQuickDemoSignIn = useCallback(() => {
    setDemoUserId(DEMO_CURRENT_USER_ID);
    void loadData();
    showToast('Connecté en tant que Camille Laurent');
  }, [loadData, showToast]);

  const handleSignOut = useCallback(async () => {
    await signOutAccount();
    if (!isSupabaseConfigured) {
      setCurrentUserId(null);
    } else {
      await loadData();
    }
    showToast('Vous êtes déconnecté');
  }, [loadData, showToast]);

  const handleUpdateProfile = useCallback(
    async (
      updates: Pick<Profile, 'display_name' | 'username' | 'bio' | 'avatar_url'>
    ) => {
      if (!currentUserId) return;
      await updateProfileRemote(currentUserId, updates);
      const nextDisplayName = isSupabaseConfigured ? updates.username : updates.display_name;
      updateState((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) =>
          p.id === currentUserId
            ? { ...p, ...updates, display_name: nextDisplayName }
            : p
        ),
      }));
    },
    [currentUserId, updateState]
  );

  const handleInitiatePayment = useCallback(
    async (params: { purpose: string; amount: number }): Promise<PaymentRecord> => {
      if (!currentUserId) {
        throw new Error('Connectez-vous pour effectuer un paiement.');
      }
      const created = await createPaymentRecord({
        userId: currentUserId,
        purpose: params.purpose,
        amount: params.amount,
      });
      updateState((prev) => ({
        ...prev,
        payments: [created, ...prev.payments],
      }));
      showToast('Paiement initialisé — ouverture de NabooPay');
      return created;
    },
    [currentUserId, updateState, showToast]
  );

  const goToAuth = useCallback(() => {
    setActiveTab('profil');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const getPostProps = useCallback(
    (post: Post) => {
      const author = profilesById.get(post.user_id);
      if (!author) return null;
      const postComments = state.comments
        .filter((c) => c.post_id === post.id)
        .map((c) => ({ ...c, author: profilesById.get(c.user_id) }));
      const likeCount = state.likes.filter((l) => l.post_id === post.id).length;
      const isLiked = !!currentUserId && state.likes.some(
        (l) => l.post_id === post.id && l.user_id === currentUserId
      );
      const isBookmarked = !!currentUserId && state.bookmarks.some(
        (b) => b.post_id === post.id && b.user_id === currentUserId
      );
      const isFollowingAuthor = !!currentUserId && state.follows.some(
        (f) => f.user_id === currentUserId && f.following_id === author.id
      );

      return {
        author,
        comments: postComments,
        likeCount,
        isLiked,
        isBookmarked,
        isFollowingAuthor,
        isOwnPost: currentUserId === author.id,
        currentUserId,
        onToggleLike: handleToggleLike,
        onToggleBookmark: handleToggleBookmark,
        onToggleFollow: handleToggleFollow,
        onAddComment: handleAddComment,
        onDeleteComment: handleDeleteComment,
        onDeletePost: handleDeletePost,
        onOpenReport: (p: Post) => setReportTarget(p),
        onOpenPayment: (p: Post) => setPaymentTarget(p),
        onOpenProfile: (prof: Profile) => setDrawerProfileId(prof.id),
        onRequireAuth: goToAuth,
      };
    },
    [
      profilesById,
      state.comments,
      state.likes,
      state.bookmarks,
      state.follows,
      currentUserId,
      handleToggleLike,
      handleToggleBookmark,
      handleToggleFollow,
      handleAddComment,
      handleDeleteComment,
      handleDeletePost,
      goToAuth,
    ]
  );

  const drawerProfile = drawerProfileId ? profilesById.get(drawerProfileId) ?? null : null;
  const ownPosts = currentUserId
    ? sortedPosts.filter((p) => p.user_id === currentUserId)
    : [];
  const bookmarkedPosts = currentUserId
    ? sortedPosts.filter((p) =>
        state.bookmarks.some((b) => b.post_id === p.id && b.user_id === currentUserId)
      )
    : [];

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#111827]">
      {/* Barre supérieure mobile compacte (h-14 = 56px, <= 15% combiné avec la barre du bas) */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur-md lg:hidden">
        <button
          type="button"
          onClick={() => {
            setActiveTab('accueil');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-700 font-display text-sm font-bold text-white">
            A
          </span>
          <span className="font-display text-lg font-bold tracking-tight text-slate-900">
            AgoraSocial
          </span>
        </button>

        <div className="flex items-center gap-2">
          <PWAInstallButton compact />
          {activeTab === 'accueil' && (
            <button
              type="button"
              onClick={() => setActiveTab('decouvrir')}
              className="flex h-10 w-10 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100"
              aria-label="Rechercher dans Découvrir"
            >
              <Search className="h-5 w-5" />
            </button>
          )}
        </div>
      </header>

      {/* Mise en page multi-colonnes desktop (max-w-6xl) + flux fluide mobile */}
      <div className="mx-auto flex w-full max-w-6xl gap-6 pb-20 lg:px-6 lg:py-6 lg:pb-10">
        {/* Colonne gauche : Navigation desktop */}
        <aside className="hidden lg:flex lg:w-60 lg:shrink-0 lg:flex-col">
          <div className="sticky top-6 flex flex-col gap-6">
            <button
              type="button"
              onClick={() => {
                setActiveTab('accueil');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="flex items-center gap-2.5 px-3 text-left"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-700 font-display text-base font-bold text-white">
                A
              </span>
              <span className="font-display text-2xl font-bold tracking-tight text-slate-900">
                AgoraSocial
              </span>
            </button>

            <nav aria-label="Navigation principale" className="space-y-1">
              {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setActiveTab(id);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className={`flex min-h-[46px] w-full items-center gap-3 rounded-xl px-3.5 text-[15px] font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-blue-50 text-blue-700'
                        : 'text-slate-700 hover:bg-slate-200/60 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-5 w-5 shrink-0" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </nav>

            <PWAInstallButton />

            {currentUser ? (
              <button
                type="button"
                onClick={() => setActiveTab('profil')}
                className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-3 text-left transition-colors hover:bg-slate-50"
              >
                <Avatar
                  name={currentUser.display_name}
                  src={currentUser.avatar_url}
                  size="md"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-900">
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
                onClick={goToAuth}
                className="min-h-[44px] w-full rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
              >
                Se connecter
              </button>
            )}
          </div>
        </aside>

        {/* Colonne centrale principale */}
        <main className="min-w-0 flex-1 lg:max-w-2xl">
          {loading ? (
            <div className="space-y-4 px-4 py-6 sm:px-0">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="animate-pulse rounded-2xl border border-slate-200/80 bg-white p-5"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-full bg-slate-200" />
                    <div className="space-y-2">
                      <div className="h-3.5 w-32 rounded bg-slate-200" />
                      <div className="h-2.5 w-24 rounded bg-slate-100" />
                    </div>
                  </div>
                  <div className="mt-4 h-4 w-full rounded bg-slate-100" />
                  <div className="mt-2 h-4 w-4/5 rounded bg-slate-100" />
                </div>
              ))}
            </div>
          ) : activeTab === 'accueil' ? (
            <div className="space-y-3 sm:space-y-4">
              {/* Deux onglets en haut : Pour vous / Abonnements */}
              <div className="sticky top-14 z-20 flex border-b border-slate-200 bg-white/95 backdrop-blur-md lg:top-0 lg:rounded-2xl lg:border lg:border-slate-200/80">
                <button
                  type="button"
                  onClick={() => setFeedFilter('pour_vous')}
                  className={`flex min-h-[48px] flex-1 items-center justify-center border-b-2 text-sm font-semibold transition-colors whitespace-nowrap ${
                    feedFilter === 'pour_vous'
                      ? 'border-blue-700 text-blue-700'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Pour vous
                </button>
                <button
                  type="button"
                  onClick={() => setFeedFilter('abonnements')}
                  className={`flex min-h-[48px] flex-1 items-center justify-center border-b-2 text-sm font-semibold transition-colors whitespace-nowrap ${
                    feedFilter === 'abonnements'
                      ? 'border-blue-700 text-blue-700'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Abonnements
                </button>
              </div>

              {feedPosts.length === 0 ? (
                <div className="bg-white px-5 py-12 text-center sm:rounded-2xl sm:border sm:border-slate-200/80">
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    {feedFilter === 'abonnements'
                      ? !currentUserId
                        ? 'Connectez-vous pour voir vos abonnements'
                        : 'Votre fil Abonnements est vide'
                      : 'Aucune publication pour le moment'}
                  </h2>
                  <p className="mx-auto mt-2 max-w-sm text-sm text-slate-500">
                    {feedFilter === 'abonnements'
                      ? 'Découvrez des membres de la communauté à suivre en un clic.'
                      : 'Soyez le premier à lancer une conversation sur AgoraSocial.'}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      feedFilter === 'abonnements' && !currentUserId
                        ? goToAuth()
                        : setActiveTab(feedFilter === 'abonnements' ? 'decouvrir' : 'publier')
                    }
                    className="mt-5 min-h-[44px] rounded-xl bg-blue-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-blue-800"
                  >
                    {feedFilter === 'abonnements'
                      ? !currentUserId
                        ? 'Se connecter'
                        : 'Explorer Découvrir'
                      : 'Écrire une publication'}
                  </button>
                </div>
              ) : (
                <div className="space-y-3 sm:space-y-4">
                  {feedPosts.map((post) => {
                    const cardProps = getPostProps(post);
                    if (!cardProps) return null;
                    return <PostCard key={post.id} post={post} {...cardProps} />;
                  })}
                </div>
              )}
            </div>
          ) : activeTab === 'decouvrir' ? (
            <DiscoverView
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              selectedTopic={selectedTopic}
              onTopicChange={setSelectedTopic}
              profiles={state.profiles}
              posts={sortedPosts}
              currentUserId={currentUserId}
              follows={state.follows}
              getPostProps={getPostProps}
              onToggleFollow={handleToggleFollow}
              onOpenProfile={(p) => setDrawerProfileId(p.id)}
              onRequireAuth={goToAuth}
            />
          ) : activeTab === 'publier' ? (
            <PublishView
              currentUser={currentUser}
              onPublish={handlePublish}
              onRequireAuth={goToAuth}
            />
          ) : (
            <ProfileView
              currentUser={currentUser}
              ownPosts={ownPosts}
              bookmarkedPosts={bookmarkedPosts}
              payments={
                currentUserId
                  ? state.payments.filter((p) => p.user_id === currentUserId)
                  : []
              }
              followerCount={
                currentUserId
                  ? state.follows.filter((f) => f.following_id === currentUserId).length
                  : 0
              }
              followingCount={
                currentUserId
                  ? state.follows.filter((f) => f.user_id === currentUserId).length
                  : 0
              }
              getPostProps={getPostProps}
              onSignIn={handleSignIn}
              onSignUp={handleSignUp}
              onQuickDemoSignIn={handleQuickDemoSignIn}
              onSignOut={handleSignOut}
              onUpdateProfile={handleUpdateProfile}
              onInitiatePayment={handleInitiatePayment}
            />
          )}
        </main>

        {/* Colonne droite : Sujets & suggestions (desktop) */}
        <aside className="hidden xl:block xl:w-72 xl:shrink-0">
          <div className="sticky top-6 space-y-5">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
              <h2 className="font-display text-sm font-bold text-slate-900">
                Explorer par sujet
              </h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {TOPICS.map((topic) => (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => {
                      setSelectedTopic(topic);
                      setActiveTab('decouvrir');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                      activeTab === 'decouvrir' && selectedTopic === topic
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {topic}
                  </button>
                ))}
              </div>
            </div>

            {suggestedProfiles.length > 0 && (
              <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
                <h2 className="font-display text-sm font-bold text-slate-900">
                  Membres de la communauté
                </h2>
                <ul className="mt-3 divide-y divide-slate-100">
                  {suggestedProfiles.map((prof) => {
                    const isFollowing =
                      !!currentUserId &&
                      state.follows.some(
                        (f) => f.user_id === currentUserId && f.following_id === prof.id
                      );
                    return (
                      <li key={prof.id} className="flex items-center justify-between gap-2.5 py-2.5 first:pt-0 last:pb-0">
                        <button
                          type="button"
                          onClick={() => setDrawerProfileId(prof.id)}
                          className="group flex min-w-0 items-center gap-2.5 text-left"
                        >
                          <Avatar name={prof.display_name} src={prof.avatar_url} size="sm" />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-slate-900 group-hover:underline">
                              {prof.display_name}
                            </p>
                            <p className="truncate text-[11px] text-slate-500">
                              @{prof.username}
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            currentUserId ? handleToggleFollow(prof.id) : goToAuth()
                          }
                          className={`inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                            isFollowing
                              ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                              : 'bg-blue-700 text-white hover:bg-blue-800'
                          }`}
                        >
                          {isFollowing ? (
                            <>
                              <UserCheck className="h-3 w-3" />
                              <span>Abonné</span>
                            </>
                          ) : (
                            <>
                              <UserPlus className="h-3 w-3" />
                              <span>Suivre</span>
                            </>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            <p className="px-2 text-[11px] leading-relaxed text-slate-400">
              AgoraSocial · Réseau social léger et ouvert à tous.
            </p>
          </div>
        </aside>
      </div>

      {/* Barre de navigation fixe en bas sur mobile (h-16 = 64px) */}
      <nav
        aria-label="Navigation mobile"
        className="pb-safe fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200/80 bg-white/95 backdrop-blur-md lg:hidden"
      >
        <div className="grid h-16 grid-cols-4 items-center">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setActiveTab(id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors ${
                  active ? 'text-blue-700' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="h-[22px] w-[22px]" />
                <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modales & retours */}
      <ReportModal
        post={reportTarget}
        onClose={() => setReportTarget(null)}
        onSubmit={handleReportSubmit}
      />

      <PaymentModal
        post={paymentTarget}
        author={paymentTarget ? profilesById.get(paymentTarget.user_id) ?? null : null}
        payments={
          currentUserId
            ? state.payments.filter((p) => p.user_id === currentUserId)
            : []
        }
        onClose={() => setPaymentTarget(null)}
        onInitiatePayment={handleInitiatePayment}
      />

      <ProfileDrawer
        profile={drawerProfile}
        posts={
          drawerProfile
            ? sortedPosts.filter((p) => p.user_id === drawerProfile.id)
            : []
        }
        followerCount={
          drawerProfile
            ? state.follows.filter((f) => f.following_id === drawerProfile.id).length
            : 0
        }
        followingCount={
          drawerProfile
            ? state.follows.filter((f) => f.user_id === drawerProfile.id).length
            : 0
        }
        isFollowing={
          !!drawerProfile &&
          !!currentUserId &&
          state.follows.some(
            (f) => f.user_id === currentUserId && f.following_id === drawerProfile.id
          )
        }
        isOwnProfile={!!drawerProfile && currentUserId === drawerProfile.id}
        currentUserId={currentUserId}
        onClose={() => setDrawerProfileId(null)}
        onToggleFollow={handleToggleFollow}
        onRequireAuth={() => {
          setDrawerProfileId(null);
          goToAuth();
        }}
      />

      {toast && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-lg lg:bottom-6 whitespace-nowrap"
        >
          {toast}
        </div>
      )}

      <OfflineBanner />
    </div>
  );
}
