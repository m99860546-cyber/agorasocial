import React, { useState } from 'react';
import {
  Bookmark,
  Flag,
  Heart,
  MessageCircle,
  Play,
  Repeat2,
  Trash2,
  Wallet,
} from 'lucide-react';
import { FeedPost, Profile } from '../types/social';
import { formatCompactDateFr } from '../lib/date';
import { isSafeImageUrl } from '../lib/media';
import { Avatar } from './Avatar';
import { SafeImage } from './SafeImage';

interface PostCardProps {
  post: FeedPost;
  author?: Profile;
  currentUserId: string | null;
  isFollowing: boolean;
  isLiked: boolean;
  isSaved: boolean;
  isReposted: boolean;
  likesCount: number;
  commentsCount: number;
  onToggleFollow: (userId: string) => void;
  onToggleLike: (postId: string) => void;
  onToggleSave: (postId: string) => void;
  onRepost: (postId: string) => void;
  onOpenComments: (postId: string) => void;
  onOpenProfile: (userId: string) => void;
  onOpenVideoPreview: (kind: 'short' | 'video', targetId: string) => void;
  onOpenReport: (post: FeedPost) => void;
  onOpenPayment: (post: FeedPost) => void;
  onDeletePost?: (postId: string) => void;
}

export const PostCard: React.FC<PostCardProps> = ({
  post,
  author,
  currentUserId,
  isFollowing,
  isLiked,
  isSaved,
  isReposted,
  likesCount,
  commentsCount,
  onToggleFollow,
  onToggleLike,
  onToggleSave,
  onRepost,
  onOpenComments,
  onOpenProfile,
  onOpenVideoPreview,
  onOpenReport,
  onOpenPayment,
  onDeletePost,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [justLiked, setJustLiked] = useState(false);

function getTruncatedText(raw: string, maxChars = 200): {
  text: string;
  truncated: boolean;
} {
  const normalized = raw.trim();
  const lines = normalized.split('\n');
  const needsTruncate = normalized.length > maxChars || lines.length > 4;
  if (!needsTruncate) {
    return { text: normalized, truncated: false };
  }

  let cut = normalized;
  if (lines.length > 4) {
    cut = lines.slice(0, 4).join('\n');
  }
  if (cut.length > maxChars) {
    const slice = cut.slice(0, maxChars);
    const lastSpace = slice.lastIndexOf(' ');
    cut = lastSpace > 120 ? slice.slice(0, lastSpace) : slice;
  }

  // Supprime toute ponctuation de fin pour éviter les doubles ou quadruples points avant "…"
  cut = cut.replace(/[\s.,;:!?…]+$/g, '');
  return { text: `${cut}…`, truncated: true };
}

  const isMe = Boolean(currentUserId && post.user_id === currentUserId);
  const authorName = author?.display_name || author?.username || 'Membre';
  const authorHandle = author?.username || 'membre';
  const truncatedData = getTruncatedText(post.content);
  const showSeeMore = truncatedData.truncated;
  const hasPhoto = Boolean(post.image_url && isSafeImageUrl(post.image_url));
  const hasVideoPreview = Boolean(post.video_preview);

  const handleLike = () => {
    onToggleLike(post.id);
    if (!isLiked) {
      setJustLiked(true);
      window.setTimeout(() => setJustLiked(false), 320);
    }
  };

  return (
    <article
      id={`post-${post.id}`}
      className="border-b border-slate-100 bg-white px-4 py-4 sm:px-5"
    >
      {/* En-tête auteur */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <button
            type="button"
            onClick={() => onOpenProfile(post.user_id)}
            className="shrink-0"
            aria-label={`Voir le profil de ${authorName}`}
          >
            <Avatar name={authorName} src={author?.avatar_url} size="md" />
          </button>
          <div className="min-w-0 flex-1">
            <button
              type="button"
              onClick={() => onOpenProfile(post.user_id)}
              className="block max-w-full truncate text-left font-display text-sm font-bold text-slate-900 hover:underline"
            >
              {authorName}
            </button>
            <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-slate-500">
              <span className="truncate">
                @{authorHandle} · {formatCompactDateFr(post.created_at)}
              </span>
              <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                {post.category}
              </span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {!isMe ? (
            <button
              type="button"
              onClick={() => onToggleFollow(post.user_id)}
              className={`min-h-[34px] whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition-colors ${
                isFollowing
                  ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  : 'border border-blue-700 bg-white text-blue-700 hover:bg-blue-50'
              }`}
            >
              {isFollowing ? 'Abonné' : "S'abonner"}
            </button>
          ) : (
            onDeletePost && (
              <button
                type="button"
                onClick={() => onDeletePost(post.id)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                aria-label="Supprimer cette publication"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )
          )}
        </div>
      </div>

      {/* Texte de la publication */}
      <div className="mt-3">
        <p className="whitespace-pre-line text-[15px] leading-relaxed text-slate-800">
          {expanded || !showSeeMore ? post.content : truncatedData.text}
        </p>
        {showSeeMore && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="mt-1 text-sm font-semibold text-blue-700 hover:text-blue-800"
          >
            {expanded ? 'Voir moins' : 'Voir plus'}
          </button>
        )}
      </div>

      {/* Photo */}
      {hasPhoto && (
        <div className="mt-3 overflow-hidden rounded-2xl bg-slate-100">
          <SafeImage
            src={post.image_url}
            alt={`Illustration de ${authorName}`}
            className="max-h-[460px] w-full object-cover"
            fallbackClassName="h-52 w-full bg-slate-100"
            fallbackLabel="Image indisponible"
          />
        </div>
      )}

      {/* Aperçu vidéo cliquable */}
      {post.video_preview && hasVideoPreview && (
        <button
          type="button"
          onClick={() =>
            onOpenVideoPreview(post.video_preview!.kind, post.video_preview!.target_id)
          }
          className="group relative mt-3 flex w-full items-center gap-3 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 p-2 text-left transition-colors hover:bg-slate-100"
        >
          <div className="relative h-20 w-32 shrink-0 overflow-hidden rounded-xl bg-slate-900">
            <SafeImage
              src={post.video_preview.thumbnail_url}
              alt={post.video_preview.title}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              fallbackClassName="h-full w-full bg-slate-800 text-slate-400"
            />
            <span className="absolute inset-0 flex items-center justify-center bg-slate-950/30">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-blue-700 shadow">
                <Play className="ml-0.5 h-4 w-4 fill-current" />
              </span>
            </span>
            {post.video_preview.duration && (
              <span className="absolute bottom-1 right-1 rounded bg-slate-950/80 px-1 py-0.5 text-[10px] font-semibold tabular-nums text-white">
                {post.video_preview.duration}
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1 pr-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-700">
              {post.video_preview.kind === 'short' ? 'Short vertical' : 'Vidéo complète'}
            </p>
            <p className="mt-0.5 line-clamp-2 text-sm font-semibold text-slate-900">
              {post.video_preview.title}
            </p>
          </div>
        </button>
      )}

      {/* Barre d'actions */}
      <div className="mt-3 flex items-center justify-between gap-1 border-t border-slate-100 pt-2">
        <div className="flex items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={handleLike}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold transition-colors ${
              isLiked
                ? 'bg-rose-50 text-rose-600'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
            aria-label={isLiked ? "Retirer le J'aime" : "J'aime"}
          >
            <Heart
              className={`h-[18px] w-[18px] ${isLiked ? 'fill-current' : ''} ${
                justLiked ? 'animate-like-pop' : ''
              }`}
            />
            <span className="tabular-nums">{likesCount}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenComments(post.id)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
            aria-label="Commenter"
          >
            <MessageCircle className="h-[18px] w-[18px]" />
            <span className="tabular-nums">{commentsCount}</span>
          </button>

          <button
            type="button"
            onClick={() => onRepost(post.id)}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold transition-colors ${
              isReposted
                ? 'bg-blue-50 text-blue-700'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
            aria-label="Repartager"
          >
            <Repeat2 className="h-[18px] w-[18px]" />
            <span className="tabular-nums">{post.reposts_count}</span>
          </button>
        </div>

        <div className="flex items-center gap-0.5">
          {!isMe && (
            <button
              type="button"
              onClick={() => onOpenPayment(post)}
              className="inline-flex min-h-[40px] items-center gap-1 rounded-xl px-2 text-xs font-medium text-slate-500 transition-colors hover:bg-blue-50 hover:text-blue-700"
              aria-label="Soutenir ou payer"
              title="Payer"
            >
              <Wallet className="h-4 w-4" />
              <span className="hidden sm:inline">Payer</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onToggleSave(post.id)}
            className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
              isSaved
                ? 'bg-blue-50 text-blue-700'
                : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
            }`}
            aria-label={isSaved ? 'Retirer des enregistrés' : 'Enregistrer'}
          >
            <Bookmark className={`h-[18px] w-[18px] ${isSaved ? 'fill-current' : ''}`} />
          </button>
          {!isMe && (
            <button
              type="button"
              onClick={() => onOpenReport(post)}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
              aria-label="Signaler cette publication"
            >
              <Flag className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </article>
  );
};
