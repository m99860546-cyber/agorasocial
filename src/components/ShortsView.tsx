import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Heart,
  MessageCircle,
  Pause,
  Play,
  Share2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Profile, ShortItem } from '../types/social';
import { isSafeImageUrl, isSafeVideoUrl } from '../lib/media';
import { Avatar } from './Avatar';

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
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [pausedByUser, setPausedByUser] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [justLiked, setJustLiked] = useState(false);

  const canPlayVideo = !videoError && isSafeVideoUrl(short.video_url);
  const posterSafe = isSafeImageUrl(short.poster_url) ? short.poster_url : undefined;

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !canPlayVideo) return;
    el.muted = isMuted;
    if (isActive && !pausedByUser) {
      el.play().catch(() => {
        // Certains navigateurs bloquent l'autoplay avant interaction
      });
    } else {
      el.pause();
    }
  }, [isActive, isMuted, pausedByUser, canPlayVideo]);

  useEffect(() => {
    if (!isActive) {
      setPausedByUser(false);
    }
  }, [isActive]);

  const handleTapStage = () => {
    const el = videoRef.current;
    if (!el || !canPlayVideo) return;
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
      className="relative flex h-full w-full shrink-0 snap-start snap-always items-center justify-center overflow-hidden bg-slate-950"
    >
      {/* Cadre vidéo 9:16 */}
      <div
        className="relative h-full w-full max-w-[460px] overflow-hidden bg-slate-900"
        onClick={handleTapStage}
      >
        {canPlayVideo ? (
          <video
            ref={videoRef}
            src={short.video_url}
            poster={posterSafe}
            loop
            playsInline
            muted={isMuted}
            preload={isActive ? 'auto' : 'metadata'}
            onError={() => setVideoError(true)}
            className="h-full w-full object-cover"
          />
        ) : posterSafe ? (
          <img
            src={posterSafe}
            alt={short.caption}
            className={`h-full w-full object-cover ${
              isActive && !pausedByUser ? 'animate-ken-burns' : ''
            }`}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-slate-800 text-sm text-white/70">
            Aperçu vidéo indisponible
          </div>
        )}

        {/* Dégradés lisibilité texte */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-slate-950/60 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-transparent" />

        {/* Indicateur lecture/pause au toucher */}
        {pausedByUser && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-slate-950/55 text-white backdrop-blur-sm">
              <Play className="ml-1 h-8 w-8 fill-current" />
            </div>
          </div>
        )}

        {/* Contrôle son & badge haut */}
        <div className="absolute left-4 right-4 top-4 flex items-center justify-between">
          <span className="rounded-md bg-slate-950/50 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-sm">
            {short.category}
          </span>
          <div className="flex items-center gap-2">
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
          </div>
        </div>

        {/* Informations superposées en bas à gauche */}
        <div
          className="absolute bottom-5 left-4 right-20 space-y-2.5 text-white"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onOpenProfile(short.user_id)}
              className="flex items-center gap-2 min-w-0"
            >
              <Avatar
                name={author?.display_name || author?.username || 'Membre'}
                src={author?.avatar_url}
                size="sm"
                className="ring-2 ring-white/70"
              />
              <span className="truncate text-sm font-bold text-white drop-shadow">
                @{author?.username || 'membre'}
              </span>
            </button>
            {!isMe && (
              <button
                type="button"
                onClick={() => onToggleFollow(short.user_id)}
                className={`min-h-[32px] shrink-0 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                  isFollowing
                    ? 'bg-white/20 text-white backdrop-blur-sm hover:bg-white/30'
                    : 'bg-blue-600 text-white hover:bg-blue-700'
                }`}
              >
                {isFollowing ? 'Abonné' : "S'abonner"}
              </button>
            )}
          </div>
          <p className="line-clamp-3 text-sm leading-snug text-white/95 drop-shadow">
            {short.caption}
          </p>
        </div>

        {/* Boutons d'action verticaux à droite */}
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
      </div>
    </article>
  );
};

interface ShortsViewProps {
  shorts: ShortItem[];
  initialShortId?: string | null;
  profilesById: Record<string, Profile>;
  currentUserId: string;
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
      <div className="flex h-[calc(100dvh-7.5rem-env(safe-area-inset-bottom,0px))] items-center justify-center bg-slate-950 px-6 text-center text-white">
        <p className="text-sm font-medium text-white/80">
          Aucun Short disponible pour le moment.
        </p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="h-[calc(100dvh-7.5rem-env(safe-area-inset-bottom,0px))] w-full snap-y snap-mandatory overflow-y-auto overscroll-y-contain bg-slate-950 lg:h-[calc(100dvh-2rem)] lg:rounded-2xl"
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
            isMe={short.user_id === currentUserId}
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
          />
        );
      })}
    </div>
  );
};
