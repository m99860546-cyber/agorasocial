import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Film,
  Home,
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
  LongVideo,
  NotificationItem,
  PostCategory,
  Profile,
  ReportReason,
  ShortItem,
  VideoCategory,
} from './types/social';
import {
  createAgoraPayment,
  loadAgoraState,
  makeContentKey,
  saveAgoraState,
} from './lib/agoraStore';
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
  const [state, setState] = useState<AgoraState>(() => loadAgoraState());
  const [activeTab, setActiveTab] = useState<AppTab>('accueil');
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('pour_vous');
  const [selectedShortId, setSelectedShortId] = useState<string | null>(null);
  const [selectedVideoId, setSelectedVideoId] = useState<string | null>(null);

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

  const profilesById = useMemo(() => {
    const map: Record<string, Profile> = {};
    for (const p of state.profiles) map[p.id] = p;
    return map;
  }, [state.profiles]);

  const currentUser =
    profilesById[state.currentUserId] || state.profiles[0];

  const followingIds = useMemo(() => {
    const set = new Set<string>();
    for (const f of state.follows) {
      if (f.follower_id === state.currentUserId) set.add(f.following_id);
    }
    return set;
  }, [state.follows, state.currentUserId]);

  const likedKeys = useMemo(() => {
    const set = new Set<string>();
    for (const l of state.likes) {
      if (l.user_id === state.currentUserId) set.add(l.key);
    }
    return set;
  }, [state.likes, state.currentUserId]);

  const dislikedKeys = useMemo(() => {
    const set = new Set<string>();
    for (const d of state.dislikes) {
      if (d.user_id === state.currentUserId) set.add(d.key);
    }
    return set;
  }, [state.dislikes, state.currentUserId]);

  const savedKeys = useMemo(() => {
    const set = new Set<string>();
    for (const b of state.bookmarks) {
      if (b.user_id === state.currentUserId) set.add(b.key);
    }
    return set;
  }, [state.bookmarks, state.currentUserId]);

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
      return sorted.filter(
        (p) => followingIds.has(p.user_id) || p.user_id === state.currentUserId
      );
    }
    return sorted;
  }, [state.posts, feedFilter, followingIds, state.currentUserId]);

  const suggestedProfiles = useMemo(
    () =>
      state.profiles
        .filter((p) => p.id !== state.currentUserId && !followingIds.has(p.id))
        .slice(0, 4),
    [state.profiles, state.currentUserId, followingIds]
  );

  const myPayments = useMemo(
    () =>
      [...state.payments]
        .filter((p) => p.user_id === state.currentUserId)
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()),
    [state.payments, state.currentUserId]
  );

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

  // Actions interactives
  const handleToggleFollow = useCallback(
    (targetUserId: string) => {
      if (targetUserId === state.currentUserId) return;
      setState((prev) => {
        const exists = prev.follows.some(
          (f) => f.follower_id === prev.currentUserId && f.following_id === targetUserId
        );
        const follows = exists
          ? prev.follows.filter(
              (f) =>
                !(f.follower_id === prev.currentUserId && f.following_id === targetUserId)
            )
          : [...prev.follows, { follower_id: prev.currentUserId, following_id: targetUserId }];
        return { ...prev, follows };
      });
    },
    [state.currentUserId]
  );

  const handleToggleLike = useCallback((kind: ContentKind, id: string) => {
    const key = makeContentKey(kind, id);
    setState((prev) => {
      const exists = prev.likes.some(
        (l) => l.key === key && l.user_id === prev.currentUserId
      );
      const likes = exists
        ? prev.likes.filter(
            (l) => !(l.key === key && l.user_id === prev.currentUserId)
          )
        : [...prev.likes, { key, user_id: prev.currentUserId }];
      const dislikes = exists
        ? prev.dislikes
        : prev.dislikes.filter(
            (d) => !(d.key === key && d.user_id === prev.currentUserId)
          );
      return { ...prev, likes, dislikes };
    });
  }, []);

  const handleToggleDislike = useCallback((kind: ContentKind, id: string) => {
    const key = makeContentKey(kind, id);
    setState((prev) => {
      const exists = prev.dislikes.some(
        (d) => d.key === key && d.user_id === prev.currentUserId
      );
      const dislikes = exists
        ? prev.dislikes.filter(
            (d) => !(d.key === key && d.user_id === prev.currentUserId)
          )
        : [...prev.dislikes, { key, user_id: prev.currentUserId }];
      const likes = exists
        ? prev.likes
        : prev.likes.filter(
            (l) => !(l.key === key && l.user_id === prev.currentUserId)
          );
      return { ...prev, likes, dislikes };
    });
  }, []);

  const handleToggleSave = useCallback(
    (kind: ContentKind, id: string) => {
      const key = makeContentKey(kind, id);
      let added = false;
      setState((prev) => {
        const exists = prev.bookmarks.some(
          (b) => b.key === key && b.user_id === prev.currentUserId
        );
        added = !exists;
        const bookmarks = exists
          ? prev.bookmarks.filter(
              (b) => !(b.key === key && b.user_id === prev.currentUserId)
            )
          : [...prev.bookmarks, { key, user_id: prev.currentUserId }];
        return { ...prev, bookmarks };
      });
      showToast(added ? 'Ajouté aux enregistrés' : 'Retiré des enregistrés');
    },
    [showToast]
  );

  const handleRepost = useCallback(
    (postId: string) => {
      setState((prev) => {
        const already = prev.repostedByMe.includes(postId);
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
      showToast('Publication repartagée');
    },
    [showToast]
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
    (targetType: ContentKind, targetId: string, content: string) => {
      setState((prev) => ({
        ...prev,
        comments: [
          ...prev.comments,
          {
            id: `cmt-${Date.now()}`,
            target_type: targetType,
            target_id: targetId,
            user_id: prev.currentUserId,
            content,
            created_at: new Date().toISOString(),
          },
        ],
      }));
    },
    []
  );

  const handleDeleteComment = useCallback((commentId: string) => {
    setState((prev) => ({
      ...prev,
      comments: prev.comments.filter((c) => c.id !== commentId),
    }));
  }, []);

  const handlePublishPost = useCallback(
    (payload: { content: string; category: PostCategory; imageUrl: string | null }) => {
      const newPost: FeedPost = {
        id: `post-${Date.now()}`,
        user_id: state.currentUserId,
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
    },
    [state.currentUserId, showToast]
  );

  const handlePublishShort = useCallback(
    (payload: {
      caption: string;
      category: PostCategory;
      videoUrl: string;
      posterUrl: string;
    }) => {
      const newShort: ShortItem = {
        id: `short-${Date.now()}`,
        user_id: state.currentUserId,
        caption: payload.caption,
        category: payload.category,
        video_url: payload.videoUrl,
        poster_url: payload.posterUrl,
        shares_count: 0,
        created_at: new Date().toISOString(),
      };
      setState((prev) => ({ ...prev, shorts: [newShort, ...prev.shorts] }));
      setSelectedShortId(newShort.id);
      setActiveTab('shorts');
      showToast('Short publié !');
    },
    [state.currentUserId, showToast]
  );

  const handlePublishVideo = useCallback(
    (payload: {
      title: string;
      description: string;
      category: Exclude<VideoCategory, 'Tout'>;
      videoUrl: string;
      thumbnailUrl: string;
      duration: string;
    }) => {
      const newVideo: LongVideo = {
        id: `vid-${Date.now()}`,
        user_id: state.currentUserId,
        title: payload.title,
        description: payload.description,
        category: payload.category,
        video_url: payload.videoUrl,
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
      showToast('Vidéo publiée !');
    },
    [state.currentUserId, showToast]
  );

  const handleDeletePost = useCallback(
    (postId: string) => {
      setState((prev) => ({
        ...prev,
        posts: prev.posts.filter((p) => p.id !== postId),
      }));
      showToast('Publication supprimée');
    },
    [showToast]
  );

  const handleUpdateProfile = useCallback(
    (patch: Partial<Pick<Profile, 'display_name' | 'username' | 'bio' | 'avatar_url'>>) => {
      setState((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) =>
          p.id === prev.currentUserId ? { ...p, ...patch } : p
        ),
      }));
      showToast('Profil mis à jour');
    },
    [showToast]
  );

  const handleInitiatePayment = useCallback(
    async (params: { purpose: string; amount: number }) => {
      const record = await createAgoraPayment({
        userId: state.currentUserId,
        purpose: params.purpose,
        amount: params.amount,
      });
      setState((prev) => ({
        ...prev,
        payments: [record, ...prev.payments],
      }));
      return record;
    },
    [state.currentUserId]
  );

  const handleSubmitReport = useCallback(
    (payload: { postId: string; reason: ReportReason; details: string }) => {
      setState((prev) => ({
        ...prev,
        reports: [
          ...prev.reports,
          {
            id: `rep-${Date.now()}`,
            post_id: payload.postId,
            user_id: prev.currentUserId,
            reason: payload.reason,
            details: payload.details,
            created_at: new Date().toISOString(),
          },
        ],
      }));
      showToast('Signalement envoyé, merci.');
    },
    [showToast]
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
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-100 bg-white/95 px-4 backdrop-blur-sm lg:hidden">
        <button
          type="button"
          onClick={() => {
            setActiveTab('accueil');
            setSelectedVideoId(null);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="flex items-center gap-2.5"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-700 font-display text-base font-extrabold text-white shadow-sm">
            A
          </span>
          <span className="font-display text-lg font-extrabold tracking-tight text-slate-900">
            AgoraSocial
          </span>
        </button>

        <div className="flex items-center gap-1">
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
                    onClick={() => {
                      setActiveTab(id);
                      if (id !== 'videos') setSelectedVideoId(null);
                    }}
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
        </aside>

        {/* Colonne principale */}
        <main
          className={`min-w-0 flex-1 ${
            activeTab === 'shorts'
              ? 'pb-[calc(4rem+env(safe-area-inset-bottom,0px))] lg:max-w-[460px] lg:pb-0'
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
                    Aucune publication dans vos abonnements
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    Suivez d&apos;autres membres depuis « Pour vous » ou la recherche.
                  </p>
                  <button
                    type="button"
                    onClick={() => setFeedFilter('pour_vous')}
                    className="mt-4 min-h-[44px] rounded-xl bg-blue-700 px-5 text-sm font-semibold text-white hover:bg-blue-800"
                  >
                    Voir Pour vous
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
                        currentUserId={state.currentUserId}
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
                          setCommentsTarget({
                            kind: 'post',
                            id,
                            title: 'Commentaires',
                          })
                        }
                        onOpenProfile={(userId) => setDrawerProfileId(userId)}
                        onOpenVideoPreview={(kind, targetId) => {
                          if (kind === 'short') jumpToShort(targetId);
                          else jumpToVideo(targetId);
                        }}
                        onOpenReport={(p) => setReportPost(p)}
                        onOpenPayment={(p) => setPaymentPost(p)}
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
              currentUserId={state.currentUserId}
              followingIds={followingIds}
              likedKeys={likedKeys}
              savedKeys={savedKeys}
              likesCountByKey={likesCountByKey}
              commentsCountByKey={commentsCountByKey}
              onToggleFollow={handleToggleFollow}
              onToggleLike={(id) => handleToggleLike('short', id)}
              onToggleSave={(id) => handleToggleSave('short', id)}
              onOpenComments={(id) =>
                setCommentsTarget({
                  kind: 'short',
                  id,
                  title: 'Commentaires du Short',
                })
              }
              onShare={handleShareShort}
              onOpenProfile={(userId) => setDrawerProfileId(userId)}
            />
          )}

          {activeTab === 'publier' && (
            <PublishView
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
              currentUserId={state.currentUserId}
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
            />
          )}

          {activeTab === 'profil' && (
            <ProfileView
              profile={currentUser}
              posts={state.posts}
              shorts={state.shorts}
              videos={state.videos}
              savedKeys={savedKeys}
              followersCount={getFollowersCount(currentUser.id)}
              followingCount={getFollowingCount(currentUser.id)}
              payments={myPayments}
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
                onClick={() => {
                  setActiveTab(id);
                  if (id !== 'videos') setSelectedVideoId(null);
                  if (id === 'accueil') {
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }
                }}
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
      <SearchModal
        open={searchOpen}
        profiles={state.profiles}
        posts={state.posts}
        shorts={state.shorts}
        videos={state.videos}
        currentUserId={state.currentUserId}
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
        currentUserId={state.currentUserId}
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
        currentUserId={state.currentUserId}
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
