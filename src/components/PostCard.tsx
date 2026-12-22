import React, { useState } from 'react';
import {
  Bookmark,
  ExternalLink,
  Flag,
  Heart,
  ImageOff,
  MessageCircle,
  Play,
  Send,
  Trash2,
  UserCheck,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { formatRelativeDateFr } from '../lib/date';
import { formatKb, isSafeImageUrl, parseExternalVideoUrl } from '../lib/media';
import { Comment, Post, Profile } from '../types/social';
import { Avatar } from './Avatar';

interface PostCardProps {
  post: Post;
  author: Profile;
  comments: (Comment & { author?: Profile })[];
  likeCount: number;
  isLiked: boolean;
  isBookmarked: boolean;
  isFollowingAuthor: boolean;
  isOwnPost: boolean;
  currentUserId: string | null;
  onToggleLike: (postId: string) => void;
  onToggleBookmark: (postId: string) => void;
  onToggleFollow: (authorId: string) => void;
  onAddComment: (postId: string, content: string) => Promise<void>;
  onDeleteComment: (commentId: string) => void;
  onDeletePost: (postId: string) => void;
  onOpenReport: (post: Post) => void;
  onOpenPayment: (post: Post) => void;
  onOpenProfile: (profile: Profile) => void;
  onRequireAuth: () => void;
  initialShowComments?: boolean;
}

export const PostCard: React.FC<PostCardProps> = ({
  post,
  author,
  comments,
  likeCount,
  isLiked,
  isBookmarked,
  isFollowingAuthor,
  isOwnPost,
  currentUserId,
  onToggleLike,
  onToggleBookmark,
  onToggleFollow,
  onAddComment,
  onDeleteComment,
  onDeletePost,
  onOpenReport,
  onOpenPayment,
  onOpenProfile,
  onRequireAuth,
  initialShowComments = false,
}) => {
  const [showComments, setShowComments] = useState(initialShowComments);
  const [commentText, setCommentText] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [loadYoutubeEmbed, setLoadYoutubeEmbed] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const safeImage = !imageError && isSafeImageUrl(post.image_url) ? post.image_url : null;
  const videoMeta = post.video_url ? parseExternalVideoUrl(post.video_url) : null;

  const handleCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUserId) {
      onRequireAuth();
      return;
    }
    const clean = commentText.trim();
    if (!clean || submittingComment) return;
    setSubmittingComment(true);
    try {
      await onAddComment(post.id, clean);
      setCommentText('');
      setShowComments(true);
    } finally {
      setSubmittingComment(false);
    }
  };

  return (
    <article className="bg-white px-4 py-5 sm:rounded-2xl sm:border sm:border-slate-200/80 sm:px-5">
      {/* En-tête auteur */}
      <div className="flex items-start justify-between gap-3">
        <button
          type="button"
          onClick={() => onOpenProfile(author)}
          className="group flex min-w-0 items-center gap-3 text-left"
        >
          <Avatar name={author.display_name} src={author.avatar_url} size="md" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="truncate text-[15px] font-semibold text-slate-900 group-hover:underline">
                {author.display_name}
              </span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-slate-500">
              <span className="truncate">@{author.username}</span>
              <span aria-hidden="true">·</span>
              <span className="whitespace-nowrap">{formatRelativeDateFr(post.created_at)}</span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-slate-600 whitespace-nowrap">{post.topic}</span>
            </div>
          </div>
        </button>

        {!isOwnPost ? (
          <button
            type="button"
            onClick={() => (currentUserId ? onToggleFollow(author.id) : onRequireAuth())}
            className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
              isFollowingAuthor
                ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                : 'bg-blue-700 text-white hover:bg-blue-800'
            }`}
          >
            {isFollowingAuthor ? (
              <>
                <UserCheck className="h-3.5 w-3.5 shrink-0" />
                <span>Abonné</span>
              </>
            ) : (
              <>
                <UserPlus className="h-3.5 w-3.5 shrink-0" />
                <span>S&apos;abonner</span>
              </>
            )}
          </button>
        ) : (
          <div className="shrink-0">
            {confirmDelete ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onDeletePost(post.id)}
                  className="min-h-[36px] rounded-lg bg-rose-600 px-2.5 text-xs font-semibold text-white hover:bg-rose-700 whitespace-nowrap"
                >
                  Supprimer
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="min-h-[36px] rounded-lg px-2 text-xs font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap"
                >
                  Annuler
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                aria-label="Supprimer ma publication"
                title="Supprimer ma publication"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Contenu texte */}
      <p className="mt-3.5 whitespace-pre-line text-[15px] leading-relaxed text-slate-800">
        {post.content}
      </p>

      {/* Image compressée optionnelle */}
      {post.image_url && (
        <div className="mt-3.5 overflow-hidden rounded-xl bg-slate-100">
          {safeImage ? (
            <img
              src={safeImage}
              alt={`Image partagée par ${author.display_name}`}
              referrerPolicy="no-referrer"
              loading="lazy"
              onError={() => setImageError(true)}
              className="aspect-[4/3] w-full object-cover"
            />
          ) : (
            <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 bg-slate-100 px-4 text-center text-slate-500">
              <ImageOff className="h-7 w-7 text-slate-400" />
              <span className="text-xs font-medium">Image indisponible hors connexion</span>
            </div>
          )}
          {post.image_size_kb && safeImage && (
            <div className="flex items-center justify-between bg-slate-50 px-3 py-1.5 text-[11px] text-slate-500">
              <span>Image optimisée pour mobile</span>
              <span className="tabular-nums font-medium">{formatKb(post.image_size_kb)}</span>
            </div>
          )}
        </div>
      )}

      {/* Lien vidéo externe léger (sans hébergement vidéo lourd) */}
      {videoMeta && (
        <div className="mt-3.5 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
          {videoMeta.youtubeId && loadYoutubeEmbed ? (
            <div className="aspect-video w-full bg-slate-900">
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${videoMeta.youtubeId}?autoplay=1`}
                title={`Vidéo ${videoMeta.provider} partagée par ${author.display_name}`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="h-full w-full border-0"
              />
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3 p-3.5">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white">
                  <Play className="h-5 w-5 fill-current" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-blue-700">
                    Vidéo externe · {videoMeta.provider}
                  </p>
                  <p className="truncate text-xs text-slate-500">{videoMeta.hostname}</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {videoMeta.youtubeId && (
                  <button
                    type="button"
                    onClick={() => setLoadYoutubeEmbed(true)}
                    className="min-h-[38px] rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
                  >
                    Lire
                  </button>
                )}
                <a
                  href={videoMeta.safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap"
                >
                  <span>Ouvrir</span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                </a>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Barre d'actions */}
      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => (currentUserId ? onToggleLike(post.id) : onRequireAuth())}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium transition-colors ${
              isLiked
                ? 'text-rose-600 hover:bg-rose-50'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
            aria-label={isLiked ? "Retirer J'aime" : "J'aime"}
          >
            <Heart className={`h-[18px] w-[18px] ${isLiked ? 'fill-current' : ''}`} />
            <span className="tabular-nums text-xs font-semibold">{likeCount}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowComments((v) => !v)}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium transition-colors ${
              showComments
                ? 'text-blue-700 bg-blue-50/70'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
            aria-label="Afficher les commentaires"
          >
            <MessageCircle className="h-[18px] w-[18px]" />
            <span className="tabular-nums text-xs font-semibold">{comments.length}</span>
          </button>
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => (currentUserId ? onOpenPayment(post) : onRequireAuth())}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-slate-500 transition-colors hover:bg-blue-50 hover:text-blue-700 whitespace-nowrap"
            aria-label="Soutenir ou payer"
            title="Soutenir / Payer"
          >
            <Wallet className="h-[16px] w-[16px] shrink-0" />
            <span>Payer</span>
          </button>

          <button
            type="button"
            onClick={() => (currentUserId ? onToggleBookmark(post.id) : onRequireAuth())}
            className={`inline-flex h-[44px] w-[44px] items-center justify-center rounded-lg transition-colors ${
              isBookmarked
                ? 'text-blue-700 hover:bg-blue-50'
                : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
            }`}
            aria-label={isBookmarked ? 'Retirer des favoris' : 'Enregistrer en favori'}
            title={isBookmarked ? 'Retirer des favoris' : 'Enregistrer en favori'}
          >
            <Bookmark className={`h-[18px] w-[18px] ${isBookmarked ? 'fill-current' : ''}`} />
          </button>

          {!isOwnPost && (
            <button
              type="button"
              onClick={() => (currentUserId ? onOpenReport(post) : onRequireAuth())}
              className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
              aria-label="Signaler cette publication"
              title="Signaler"
            >
              <Flag className="h-[17px] w-[17px]" />
            </button>
          )}
        </div>
      </div>

      {/* Section commentaires */}
      {showComments && (
        <div className="mt-2 space-y-3 border-t border-slate-100 pt-3">
          {comments.length === 0 ? (
            <p className="py-1 text-xs text-slate-500">
              Aucun commentaire pour l&apos;instant. Lancez la discussion !
            </p>
          ) : (
            <ul className="space-y-2.5">
              {comments.map((cmt) => {
                const cmtAuthor = cmt.author;
                const canDelete = currentUserId === cmt.user_id;
                return (
                  <li key={cmt.id} className="flex items-start gap-2.5">
                    <button
                      type="button"
                      onClick={() => cmtAuthor && onOpenProfile(cmtAuthor)}
                      className="mt-0.5 shrink-0"
                    >
                      <Avatar
                        name={cmtAuthor?.display_name || 'Membre'}
                        src={cmtAuthor?.avatar_url}
                        size="sm"
                      />
                    </button>
                    <div className="min-w-0 flex-1 rounded-xl bg-slate-50 px-3 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-xs font-semibold text-slate-900">
                            {cmtAuthor?.display_name || 'Membre'}
                          </span>
                          <span className="text-[11px] text-slate-400 whitespace-nowrap">
                            · {formatRelativeDateFr(cmt.created_at)}
                          </span>
                        </div>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => onDeleteComment(cmt.id)}
                            className="p-1 text-slate-400 hover:text-rose-600"
                            aria-label="Supprimer le commentaire"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      <p className="mt-0.5 text-sm leading-snug text-slate-700">
                        {cmt.content}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <form onSubmit={handleCommentSubmit} className="flex items-center gap-2 pt-1">
            <input
              type="text"
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder={
                currentUserId
                  ? 'Écrire un commentaire...'
                  : 'Connectez-vous pour commenter'
              }
              maxLength={500}
              className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={!commentText.trim() || submittingComment}
              className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
              aria-label="Envoyer le commentaire"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </article>
  );
};
