import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  Camera,
  Check,
  Edit3,
  Film,
  Grid,
  LogIn,
  LogOut,
  Play,
  PlusSquare,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import {
  FeedPost,
  LongVideo,
  PaymentRecord,
  Profile,
  ProfileSubTab,
  PublishFormat,
  ShortItem,
} from '../types/social';
import { formatViewsFr } from '../lib/date';
import { compressImageFile } from '../lib/media';
import { isSupabaseConfigured } from '../lib/supabase';
import { Avatar } from './Avatar';
import { PaymentPanel } from './PaymentPanel';
import { PWAInstallButton } from './PWAInstallButton';
import { SafeImage } from './SafeImage';

interface ProfileViewProps {
  profile: Profile | null;
  sessionEmail?: string | null;
  profileError?: string | null;
  onDismissProfileError?: () => void;
  posts: FeedPost[];
  shorts: ShortItem[];
  videos: LongVideo[];
  savedKeys: Set<string>;
  followersCount: number;
  followingCount: number;
  payments: PaymentRecord[];
  onOpenAuth: (mode: 'login' | 'register') => void;
  onLogout: () => void;
  onOpenPublish: (format: PublishFormat) => void;
  onUpdateProfile: (
    patch: Partial<Pick<Profile, 'display_name' | 'username' | 'bio' | 'avatar_url'>>
  ) => void;
  onInitiatePayment: (params: { purpose: string; amount: number }) => Promise<PaymentRecord>;
  onSelectPost: (postId: string) => void;
  onSelectShort: (shortId: string) => void;
  onSelectVideo: (videoId: string) => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  profile,
  sessionEmail,
  profileError,
  onDismissProfileError,
  posts,
  shorts,
  videos,
  savedKeys,
  followersCount,
  followingCount,
  payments,
  onOpenAuth,
  onLogout,
  onOpenPublish,
  onUpdateProfile,
  onInitiatePayment,
  onSelectPost,
  onSelectShort,
  onSelectVideo,
}) => {
  const [subTab, setSubTab] = useState<ProfileSubTab>('posts');
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(profile?.display_name || '');
  const [draftBio, setDraftBio] = useState(profile?.bio || '');
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const myPosts = useMemo(
    () => (profile ? posts.filter((p) => p.user_id === profile.id) : []),
    [posts, profile]
  );
  const myShorts = useMemo(
    () => (profile ? shorts.filter((s) => s.user_id === profile.id) : []),
    [shorts, profile]
  );
  const myVideos = useMemo(
    () => (profile ? videos.filter((v) => v.user_id === profile.id) : []),
    [videos, profile]
  );

  const savedItems = useMemo(() => {
    const p = posts.filter((item) => savedKeys.has(`post:${item.id}`));
    const s = shorts.filter((item) => savedKeys.has(`short:${item.id}`));
    const v = videos.filter((item) => savedKeys.has(`video:${item.id}`));
    return { posts: p, shorts: s, videos: v };
  }, [posts, shorts, videos, savedKeys]);

  // Vue visiteur non connecté
  if (!profile) {
    return (
      <div className="bg-white px-4 py-10 sm:px-6">
        <div className="mx-auto max-w-md rounded-3xl border border-slate-200 bg-slate-50/70 p-6 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-700 font-display text-2xl font-extrabold text-white shadow-sm">
            A
          </span>
          <h1 className="mt-4 font-display text-xl font-bold text-slate-900">
            Rejoignez AgoraSocial
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
            Créez votre profil personnel pour publier vos posts, Shorts et vidéos,
            commenter, enregistrer vos favoris et suivre vos comptes préférés.
          </p>

          <div className="mt-6 space-y-2.5">
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 text-sm font-bold text-white transition-colors hover:bg-blue-800"
            >
              <UserPlus className="h-4 w-4" />
              <span>Créer un compte</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-blue-700 bg-white px-4 text-sm font-semibold text-blue-700 transition-colors hover:bg-blue-50"
            >
              <LogIn className="h-4 w-4" />
              <span>Se connecter</span>
            </button>
          </div>

          <p className="mt-4 text-[11px] text-slate-500">
            {isSupabaseConfigured
              ? 'Connexion sécurisée via Supabase : vos publications sont partagées entre appareils.'
              : 'Mode secours local : ajoutez vos variables Supabase pour synchroniser les comptes.'}
          </p>
        </div>

        <div className="mx-auto mt-6 max-w-md">
          <PWAInstallButton />
        </div>
      </div>
    );
  }

  const totalPublications = myPosts.length + myShorts.length + myVideos.length;
  const totalSaved =
    savedItems.posts.length + savedItems.shorts.length + savedItems.videos.length;

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, {
        maxDimension: 400,
        quality: 0.78,
      });
      onUpdateProfile({ avatar_url: compressed.dataUrl });
    } catch {
      // Ignore invalid image silently
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateProfile({
      display_name: draftName.trim() || profile.display_name,
      bio: draftBio.trim(),
    });
    setEditing(false);
  };

  return (
    <div className="bg-white pb-8">
      {/* Bandeau discret si la lecture complète du profil a échoué */}
      {profileError && (
        <div
          role="alert"
          className="mx-4 mt-4 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900 sm:mx-5"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <p className="min-w-0 flex-1 leading-relaxed">{profileError}</p>
          {onDismissProfileError && (
            <button
              type="button"
              onClick={onDismissProfileError}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-amber-700 hover:bg-amber-100"
              aria-label="Fermer l'alerte"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* En-tête du profil */}
      <div className="px-4 pt-5 sm:px-5">
        <div className="flex items-start gap-4">
          <div className="relative shrink-0">
            <Avatar
              name={profile.display_name}
              src={profile.avatar_url}
              size="xl"
            />
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              onChange={handleAvatarUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => avatarInputRef.current?.click()}
              className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-blue-700 text-white shadow hover:bg-blue-800"
              aria-label="Changer la photo de profil"
            >
              <Camera className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="min-w-0 flex-1">
            <h1 className="truncate font-display text-xl font-bold text-slate-900">
              {profile.display_name}
            </h1>
            <p className="truncate text-sm text-slate-500">@{profile.username}</p>
            {sessionEmail && (
              <p className="truncate text-xs text-slate-400">{sessionEmail}</p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setDraftName(profile.display_name);
                  setDraftBio(profile.bio);
                  setEditing((v) => !v);
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                {editing ? <X className="h-3.5 w-3.5" /> : <Edit3 className="h-3.5 w-3.5" />}
                <span>{editing ? 'Annuler' : 'Modifier'}</span>
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Se déconnecter</span>
              </button>
              <PWAInstallButton compact />
            </div>
          </div>
        </div>

        {editing ? (
          <form onSubmit={handleSaveProfile} className="mt-4 space-y-3 rounded-2xl bg-slate-50 p-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Nom affiché
              </label>
              <input
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                maxLength={50}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Biographie
              </label>
              <textarea
                rows={3}
                value={draftBio}
                onChange={(e) => setDraftBio(e.target.value)}
                maxLength={220}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-blue-700 px-4 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <Check className="h-4 w-4" />
              <span>Enregistrer</span>
            </button>
          </form>
        ) : (
          <p className="mt-3 text-sm leading-relaxed text-slate-700">
            {profile.bio || 'Aucune biographie pour le moment.'}
          </p>
        )}

        {/* Compteurs */}
        <div className="mt-4 grid grid-cols-3 divide-x divide-slate-100 rounded-2xl border border-slate-100 bg-slate-50 py-3 text-center">
          <div>
            <p className="font-display text-lg font-bold tabular-nums text-slate-900">
              {followersCount}
            </p>
            <p className="text-xs text-slate-500">Abonnés</p>
          </div>
          <div>
            <p className="font-display text-lg font-bold tabular-nums text-slate-900">
              {followingCount}
            </p>
            <p className="text-xs text-slate-500">Abonnements</p>
          </div>
          <div>
            <p className="font-display text-lg font-bold tabular-nums text-slate-900">
              {totalPublications}
            </p>
            <p className="text-xs text-slate-500">Publications</p>
          </div>
        </div>
      </div>

      {/* Sous-onglets */}
      <div className="mt-5 grid grid-cols-4 border-y border-slate-100 bg-white">
        {[
          { id: 'posts' as const, label: 'Posts', count: myPosts.length, icon: Grid },
          { id: 'shorts' as const, label: 'Shorts', count: myShorts.length, icon: Film },
          { id: 'videos' as const, label: 'Vidéos', count: myVideos.length, icon: Play },
          { id: 'saved' as const, label: 'Enregistrés', count: totalSaved, icon: Bookmark },
        ].map(({ id, label, icon: Icon }) => {
          const active = subTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
                active ? 'text-blue-700' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate px-1">{label}</span>
              {active && (
                <span className="absolute bottom-0 left-3 right-3 h-0.5 rounded-full bg-blue-700" />
              )}
            </button>
          );
        })}
      </div>

      {/* Contenu des sous-onglets */}
      <div className="px-4 py-4 sm:px-5">
        {subTab === 'posts' &&
          (myPosts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <Grid className="h-5 w-5" />
              </span>
              <p className="mt-3 text-sm font-semibold text-slate-800">
                Aucun post publié pour le moment.
              </p>
              <p className="mt-1 max-w-xs text-xs text-slate-500">
                Partagez une idée, une photo ou une discussion avec la communauté.
              </p>
              <button
                type="button"
                onClick={() => onOpenPublish('post')}
                className="mt-4 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-blue-700 px-4 text-xs font-bold text-white transition-colors hover:bg-blue-800"
              >
                <PlusSquare className="h-4 w-4" />
                <span>Publier</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {myPosts.map((post) => (
                <button
                  key={post.id}
                  type="button"
                  onClick={() => onSelectPost(post.id)}
                  className="block w-full rounded-2xl border border-slate-100 bg-slate-50 p-3.5 text-left hover:bg-slate-100"
                >
                  <span className="text-[11px] font-semibold text-blue-700">
                    {post.category}
                  </span>
                  <p className="mt-1 line-clamp-2 text-sm text-slate-800">{post.content}</p>
                </button>
              ))}
            </div>
          ))}

        {subTab === 'shorts' &&
          (myShorts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <Film className="h-5 w-5" />
              </span>
              <p className="mt-3 text-sm font-semibold text-slate-800">
                Aucun Short publié pour le moment.
              </p>
              <p className="mt-1 max-w-xs text-xs text-slate-500">
                Ajoutez une vidéo courte 9:16 ou un lien YouTube.
              </p>
              <button
                type="button"
                onClick={() => onOpenPublish('short')}
                className="mt-4 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-blue-700 px-4 text-xs font-bold text-white transition-colors hover:bg-blue-800"
              >
                <PlusSquare className="h-4 w-4" />
                <span>Publier</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {myShorts.map((short) => (
                <button
                  key={short.id}
                  type="button"
                  onClick={() => onSelectShort(short.id)}
                  className="relative aspect-[9/14] overflow-hidden rounded-xl bg-slate-900 text-left"
                >
                  <SafeImage
                    src={short.poster_url}
                    alt={short.caption}
                    className="h-full w-full object-cover"
                    fallbackClassName="h-full w-full bg-slate-800 text-slate-400"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-transparent" />
                  <p className="absolute bottom-2 left-2 right-2 line-clamp-2 text-xs font-semibold text-white">
                    {short.caption}
                  </p>
                </button>
              ))}
            </div>
          ))}

        {subTab === 'videos' &&
          (myVideos.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <Play className="h-5 w-5" />
              </span>
              <p className="mt-3 text-sm font-semibold text-slate-800">
                Aucune vidéo publiée pour le moment.
              </p>
              <p className="mt-1 max-w-xs text-xs text-slate-500">
                Partagez une vidéo longue 16:9 depuis votre appareil ou YouTube.
              </p>
              <button
                type="button"
                onClick={() => onOpenPublish('video')}
                className="mt-4 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-blue-700 px-4 text-xs font-bold text-white transition-colors hover:bg-blue-800"
              >
                <PlusSquare className="h-4 w-4" />
                <span>Publier</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {myVideos.map((vid) => (
                <button
                  key={vid.id}
                  type="button"
                  onClick={() => onSelectVideo(vid.id)}
                  className="flex w-full items-center gap-3 rounded-xl p-1.5 text-left hover:bg-slate-50"
                >
                  <div className="relative h-16 w-28 shrink-0 overflow-hidden rounded-lg bg-slate-200">
                    <SafeImage
                      src={vid.thumbnail_url}
                      alt={vid.title}
                      className="aspect-video h-full w-full object-cover"
                    />
                    <span className="absolute bottom-1 right-1 rounded bg-slate-950/80 px-1 py-0.5 text-[10px] font-semibold text-white">
                      {vid.duration}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-sm font-semibold text-slate-900">
                      {vid.title}
                    </p>
                    <p className="text-xs text-slate-500">{formatViewsFr(vid.views_count)}</p>
                  </div>
                </button>
              ))}
            </div>
          ))}

        {subTab === 'saved' &&
          (totalSaved === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <Bookmark className="h-5 w-5" />
              </span>
              <p className="mt-3 text-sm font-semibold text-slate-800">
                Aucun contenu enregistré pour le moment.
              </p>
              <p className="mt-1 max-w-xs text-xs text-slate-500">
                Gardez vos posts, Shorts et vidéos préférés ou créez une publication.
              </p>
              <button
                type="button"
                onClick={() => onOpenPublish('post')}
                className="mt-4 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-blue-700 px-4 text-xs font-bold text-white transition-colors hover:bg-blue-800"
              >
                <PlusSquare className="h-4 w-4" />
                <span>Publier</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {savedItems.videos.map((vid) => (
                <button
                  key={vid.id}
                  type="button"
                  onClick={() => onSelectVideo(vid.id)}
                  className="flex w-full items-center gap-3 rounded-xl border border-slate-100 bg-slate-50 p-2 text-left hover:bg-slate-100"
                >
                  <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded-lg bg-slate-200">
                    <SafeImage
                      src={vid.thumbnail_url}
                      alt={vid.title}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="text-[11px] font-semibold text-blue-700">Vidéo</span>
                    <p className="line-clamp-2 text-sm font-semibold text-slate-900">
                      {vid.title}
                    </p>
                  </div>
                </button>
              ))}
              {savedItems.shorts.map((short) => (
                <button
                  key={short.id}
                  type="button"
                  onClick={() => onSelectShort(short.id)}
                  className="flex w-full items-center gap-3 rounded-xl border border-slate-100 bg-slate-50 p-2 text-left hover:bg-slate-100"
                >
                  <div className="h-14 w-10 shrink-0 overflow-hidden rounded-lg bg-slate-900">
                    <SafeImage
                      src={short.poster_url}
                      alt={short.caption}
                      className="h-full w-full object-cover"
                      fallbackClassName="h-full w-full bg-slate-800 text-slate-400"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="text-[11px] font-semibold text-blue-700">Short</span>
                    <p className="line-clamp-2 text-sm font-semibold text-slate-900">
                      {short.caption}
                    </p>
                  </div>
                </button>
              ))}
              {savedItems.posts.map((post) => (
                <button
                  key={post.id}
                  type="button"
                  onClick={() => onSelectPost(post.id)}
                  className="block w-full rounded-xl border border-slate-100 bg-slate-50 p-3 text-left hover:bg-slate-100"
                >
                  <span className="text-[11px] font-semibold text-blue-700">
                    Post · {post.category}
                  </span>
                  <p className="mt-0.5 line-clamp-2 text-sm text-slate-800">
                    {post.content}
                  </p>
                </button>
              ))}
            </div>
          ))}
      </div>

      {/* Section Soutenir / Paiement conservée */}
      <section className="mx-4 mt-4 rounded-2xl border border-slate-200 bg-white p-4 sm:mx-5">
        <div className="mb-3 flex items-center gap-2">
          <Wallet className="h-4 w-4 text-blue-700" />
          <h2 className="font-display text-base font-bold text-slate-900">
            Soutenir / Paiement
          </h2>
        </div>
        <PaymentPanel
          payments={payments}
          defaultPurpose="Soutien AgoraSocial"
          onInitiatePayment={onInitiatePayment}
        />
      </section>
    </div>
  );
};
