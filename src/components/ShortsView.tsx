import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Heart,
  Link2,
  MessageCircle,
  Pause,
  Play,
  Share2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Profile, ShortItem } from '../types/social';
import { getYouTubeEmbedUrl, isLiveBlobUrl, isSafeVideoUrl } from '../lib/media';
import { Avatar } from './Avatar';
import { SafeImage } from './SafeImage';

interface ShortCardProps {
  short: ShortItem;
  author?: Profile;
  isActive: boolean;
  isMuted: boolean;
  isMe: boolean;
  isFollowing: boolean;
  isLiked: boolean;
  isSaved: boolean;
  likesCount: number;
  commentsCount: number;
  onToggleMute: () => void;
  onToggleFollow: (userId: string) => void;
  onToggleLike: (shortId: string) => void;
  onToggleSave: (shortId: string) => void;
  onOpenComments: (shortId: string) => void;
  onShare: (shortId: string) => void;
  onOpenProfile: (userId: string) => void;
  onOpenPublish: (mode: 'upload' | 'youtube') => void;
}

const ShortCard: React.FC<ShortCardProps> = ({
  short,
  author,
  isActive,
  isMuted,
  isMe,
  isFollowing,
  isLiked,
  isSaved,
  likesCount,
  commentsCount,
  onToggleMute,
  onToggleFollow,
  onToggleLike,
  onToggleSave,
  onOpenComments,
  onShare,
  onOpenProfile,
  onOpenPublish,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [pausedByUser, setPausedByUser] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [youtubePlaying, setYoutubePlaying] = useState(false);
  const [justLiked, setJustLiked] = useState(false);

  const youtubeEmbedUrl = short.youtube_id
    ? getYouTubeEmbedUrl(short.youtube_id, { autoplay: true })
    : null;

  const isExpiredLocalBlob = Boolean(
    !youtubeEmbedUrl &&
      (short.is_local_video || short.video_url.startsWith('blob:')) &&
      !isLiveBlobUrl(short.video_url)
  );
  const canPlayHtml5 =
    !youtubeEmbedUrl &&
    !isExpiredLocalBlob &&
    !videoError &&
    short.video_url.length > 0 &&
    isSafeVideoUrl(short.video_url);

  const hasNoValidSource = !youtubeEmbedUrl && !canPlayHtml5;

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !canPlayHtml5) return;
    el.muted = isMuted;
    if (isActive && !pausedByUser) {
      el.play().catch(() => {
        // Certains navigateurs bloquent l'autoplay avant interaction
      });
    } else {
      el.pause();
    }
  }, [isActive, isMuted, pausedByUser, canPlayHtml5]);

  useEffect(() => {
    if (!isActive) {
      setPausedByUser(false);
      setYoutubePlaying(false);
    }
  }, [isActive]);

  const handleTapStage = () => {
    if (youtubeEmbedUrl) {
      setYoutubePlaying((prev) => !prev);
      return;
    }
    const el = videoRef.current;
    if (!el || !canPlayHtml5) return;
    if (el.paused) {
      setPausedByUser(false);
      el.play().catch(() => {});
    } else {
      setPausedByUser(true);
      el.pause();
    }
  };

  const handleLikeClick = () => {
    onToggleLike(short.id);
    if (!isLiked) {
      setJustLiked(true);
      window.setTimeout(() => setJustLiked(false), 320);
    }
  };

  return (
    <article
      data-short-id={short.id}
      className="relative flex h-[calc(100dvh-120px-env(safe-area-inset-bottom,0px))] w-full shrink-0 snap-start snap-always items-center justify-center overflow-hidden bg-slate-950 lg:h-[calc(100dvh-2rem)]"
    >
      {/* Cadre vidéo 9:16 plein écran mobile */}
      <div
        className="relative h-full w-full overflow-hidden bg-slate-950 lg:max-w-[460px]"
        onClick={handleTapStage}
      >
        {youtubeEmbedUrl && youtubePlaying ? (
          <iframe
            key={`${short.id}-yt`}
            src={youtubeEmbedUrl}
            title={short.caption}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="h-full w-full border-0 bg-slate-950"
          />
        ) : canPlayHtml5 ? (
          <video
            ref={videoRef}
            src={short.video_url}
            poster={short.poster_url || undefined}
            loop
            playsInline
            muted={isMuted}
            preload={isActive ? 'auto' : 'metadata'}
            onError={() => setVideoError(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="relative h-full w-full">
            <SafeImage
              src={short.poster_url}
              alt={short.caption}
              className={`h-full w-full object-cover ${
                isActive && !youtubePlaying ? 'animate-ken-burns' : ''
              }`}
              fallbackClassName="h-full w-full bg-slate-800 text-slate-400"
            />
            {youtubeEmbedUrl && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/20">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setYoutubePlaying(true);
                  }}
                  aria-label="Lire ce Short sur YouTube"
                  className="pointer-events-auto flex h-16 w-16 items-center justify-center rounded-full bg-blue-700/95 text-white shadow-xl backdrop-blur-sm transition-transform hover:scale-105 hover:bg-blue-700"
                >
                  <Play className="ml-1 h-8 w-8 fill-current" />
                </button>
              </div>
            )}

            {hasNoValidSource && (
              <div
                className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/55 px-6 text-center text-white backdrop-blur-[2px]"
                onClick={(e) => e.stopPropagation()}
              >
                <p className="max-w-xs text-sm font-semibold">
                  {isExpiredLocalBlob
                    ? "Ce fichier vidéo local n'est plus disponible après le rechargement."
                    : 'Aperçu miniature — ajoutez une source vidéo'}
                </p>
                <div className="mt-4 flex flex-col gap-2 w-full max-w-[230px]">
                  <button
                    type="button"
                    onClick={() => onOpenPublish('upload')}
                    className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 text-xs font-bold text-white hover:bg-blue-800"
                  >
                    <Upload className="h-4 w-4" />
                    <span>Importer une vidéo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPublish('youtube')}
                    className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-white/95 px-4 text-xs font-bold text-slate-900 hover:bg-white"
                  >
                    <Link2 className="h-4 w-4 text-blue-700" />
                    <span>Coller un lien YouTube</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Dégradés lisibilité texte (dégradé bas plus haut et soutenu pour les images claires) */}
        {!(youtubeEmbedUrl && youtubePlaying) && (
          <>
            <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-slate-950/55 to-transparent" />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-slate-950/95 via-slate-950/65 to-transparent" />
          </>
        )}

        {/* Indicateur lecture/pause pour vidéo HTML5 */}
        {pausedByUser && canPlayHtml5 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-slate-950/55 text-white backdrop-blur-sm">
              <Play className="ml-1 h-8 w-8 fill-current" />
            </div>
          </div>
        )}

        {/* Contrôles haut droite */}
        <div className="absolute right-4 top-4 flex items-center gap-2">
          {youtubeEmbedUrl && youtubePlaying && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setYoutubePlaying(false);
              }}
              className="flex h-10 items-center gap-1.5 rounded-full bg-slate-950/70 px-3 text-xs font-semibold text-white backdrop-blur-sm hover:bg-slate-950/90"
            >
              <Pause className="h-3.5 w-3.5" />
              <span>Fermer</span>
            </button>
          )}
          {canPlayHtml5 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleTapStage();
                }}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-950/50 text-white backdrop-blur-sm transition-colors hover:bg-slate-950/75"
                aria-label={pausedByUser ? 'Lire la vidéo' : 'Mettre en pause'}
              >
                {pausedByUser ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleMute();
                }}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-950/50 text-white backdrop-blur-sm transition-colors hover:bg-slate-950/75"
                aria-label={isMuted ? 'Activer le son' : 'Couper le son'}
              >
                {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
            </>
          )}
        </div>

        {/* Informations superposées en bas à gauche (badge catégorie au-dessus du pseudo) */}
        {!(youtubeEmbedUrl && youtubePlaying) && (
          <div
            className="absolute bottom-5 left-4 right-20 space-y-2 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <span className="inline-block rounded-md border border-white/25 bg-slate-950/55 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur-sm">
                {short.category}
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => onOpenProfile(short.user_id)}
                className="flex min-w-0 items-center gap-2"
              >
                <Avatar
                  name={author?.display_name || author?.username || 'Membre'}
                  src={author?.avatar_url}
                  size="sm"
                  className="ring-2 ring-white/75"
                />
                <span className="truncate text-sm font-bold text-white drop-shadow">
                  @{author?.username || 'membre'}
                </span>
              </button>
              {!isMe && (
                <button
                  type="button"
                  onClick={() => onToggleFollow(short.user_id)}
                  className={`min-h-[32px] shrink-0 whitespace-nowrap rounded-lg border px-2.5 text-xs font-semibold text-white backdrop-blur-sm transition-colors ${
                    isFollowing
                      ? 'border-white/35 bg-white/20 hover:bg-white/30'
                      : 'border-white/80 bg-slate-950/50 hover:bg-slate-950/70'
                  }`}
                >
                  {isFollowing ? 'Abonné' : "S'abonner"}
                </button>
              )}
            </div>
            <p className="line-clamp-3 text-sm leading-snug text-white drop-shadow">
              {short.caption}
            </p>
          </div>
        )}

        {/* Boutons d'action verticaux à droite */}
        {!(youtubeEmbedUrl && youtubePlaying) && (
          <div
            className="absolute bottom-6 right-3 flex flex-col items-center gap-4 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={handleLikeClick}
              className="flex flex-col items-center gap-1"
              aria-label={isLiked ? "Retirer le J'aime" : 'Aimer ce Short'}
            >
              <span
                className={`flex h-11 w-11 items-center justify-center rounded-full bg-slate-950/50 backdrop-blur-sm transition-colors ${
                  isLiked ? 'text-rose-400' : 'text-white'
                } ${justLiked ? 'animate-like-pop' : ''}`}
              >
                <Heart className={`h-6 w-6 ${isLiked ? 'fill-current' : ''}`} />
              </span>
              <span className="tabular-nums text-[11px] font-semibold drop-shadow">
                {likesCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onOpenComments(short.id)}
              className="flex flex-col items-center gap-1"
              aria-label="Ouvrir les commentaires"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-950/50 text-white backdrop-blur-sm">
                <MessageCircle className="h-6 w-6" />
              </span>
              <span className="tabular-nums text-[11px] font-semibold drop-shadow">
                {commentsCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSave(short.id)}
              className="flex flex-col items-center gap-1"
              aria-label={isSaved ? 'Retirer des enregistrés' : 'Enregistrer'}
            >
              <span
                className={`flex h-11 w-11 items-center justify-center rounded-full bg-slate-950/50 backdrop-blur-sm ${
                  isSaved ? 'text-blue-400' : 'text-white'
                }`}
              >
                <Bookmark className={`h-6 w-6 ${isSaved ? 'fill-current' : ''}`} />
              </span>
              <span className="text-[11px] font-semibold drop-shadow">
                {isSaved ? 'Sauvé' : 'Sauver'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onShare(short.id)}
              className="flex flex-col items-center gap-1"
              aria-label="Partager ce Short"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-950/50 text-white backdrop-blur-sm">
                <Share2 className="h-5 w-5" />
              </span>
              <span className="tabular-nums text-[11px] font-semibold drop-shadow">
                {short.shares_count}
              </span>
            </button>
          </div>
        )}
      </div>
    </article>
  );
};

interface ShortsViewProps {
  shorts: ShortItem[];
  initialShortId?: string | null;
  profilesById: Record<string, Profile>;
  currentUserId: string | null;
  followingIds: Set<string>;
  likedKeys: Set<string>;
  savedKeys: Set<string>;
  likesCountByKey: Record<string, number>;
  commentsCountByKey: Record<string, number>;
  onToggleFollow: (userId: string) => void;
  onToggleLike: (shortId: string) => void;
  onToggleSave: (shortId: string) => void;
  onOpenComments: (shortId: string) => void;
  onShare: (shortId: string) => void;
  onOpenProfile: (userId: string) => void;
  onOpenPublish: (format: 'short', mode: 'upload' | 'youtube') => void;
}

export const ShortsView: React.FC<ShortsViewProps> = ({
  shorts,
  initialShortId,
  profilesById,
  currentUserId,
  followingIds,
  likedKeys,
  savedKeys,
  likesCountByKey,
  commentsCountByKey,
  onToggleFollow,
  onToggleLike,
  onToggleSave,
  onOpenComments,
  onShare,
  onOpenProfile,
  onOpenPublish,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [activeId, setActiveId] = useState<string>(initialShortId || shorts[0]?.id || '');
  const [isMuted, setIsMuted] = useState(true);

  useEffect(() => {
    if (!initialShortId || !containerRef.current) return;
    const node = containerRef.current.querySelector(
      `[data-short-id="${CSS.escape(initialShortId)}"]`
    );
    if (node) {
      node.scrollIntoView({ behavior: 'auto' });
      setActiveId(initialShortId);
    }
  }, [initialShortId]);

  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            const id = (entry.target as HTMLElement).dataset.shortId;
            if (id) setActiveId(id);
          }
        }
      },
      { root, threshold: [0.6] }
    );

    const nodes = root.querySelectorAll('[data-short-id]');
    nodes.forEach((n) => observer.observe(n));
    return () => observer.disconnect();
  }, [shorts]);

  if (shorts.length === 0) {
    return (
      <div className="flex h-[calc(100dvh-120px-env(safe-area-inset-bottom,0px))] flex-col items-center justify-center gap-4 bg-slate-950 px-6 text-center text-white lg:h-[calc(100dvh-2rem)]">
        <p className="text-sm font-medium text-white/80">
          Aucun Short disponible pour le moment.
        </p>
        <button
          type="button"
          onClick={() => onOpenPublish('short', 'youtube')}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-blue-700 px-4 text-xs font-bold text-white hover:bg-blue-800"
        >
          <Link2 className="h-4 w-4" />
          <span>Publier un Short</span>
        </button>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="h-[calc(100dvh-120px-env(safe-area-inset-bottom,0px))] w-full snap-y snap-mandatory overflow-y-auto overscroll-y-contain bg-slate-950 lg:h-[calc(100dvh-2rem)] lg:rounded-2xl"
    >
      {shorts.map((short) => {
        const key = `short:${short.id}`;
        return (
          <ShortCard
            key={short.id}
            short={short}
            author={profilesById[short.user_id]}
            isActive={activeId === short.id}
            isMuted={isMuted}
            isMe={Boolean(currentUserId && short.user_id === currentUserId)}
            isFollowing={followingIds.has(short.user_id)}
            isLiked={likedKeys.has(key)}
            isSaved={savedKeys.has(key)}
            likesCount={likesCountByKey[key] || 0}
            commentsCount={commentsCountByKey[key] || 0}
            onToggleMute={() => setIsMuted((m) => !m)}
            onToggleFollow={onToggleFollow}
            onToggleLike={onToggleLike}
            onToggleSave={onToggleSave}
            onOpenComments={onOpenComments}
            onShare={onShare}
            onOpenProfile={onOpenProfile}
            onOpenPublish={(mode) => onOpenPublish('short', mode)}
          />
        );
      })}
    </div>
  );
};
