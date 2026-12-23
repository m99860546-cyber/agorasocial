import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  ChevronDown,
  ChevronUp,
  Link2,
  Send,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CommentItem,
  LongVideo,
  Profile,
  VIDEO_CATEGORIES,
  VideoCategory,
} from '../types/social';
import { formatCompactDateFr, formatViewsFr } from '../lib/date';
import {
  getYouTubeEmbedUrl,
  isLiveBlobUrl,
  isSafeVideoUrl,
} from '../lib/media';
import { Avatar } from './Avatar';
import { SafeImage } from './SafeImage';

interface VideosViewProps {
  videos: LongVideo[];
  selectedVideoId: string | null;
  profilesById: Record<string, Profile>;
  currentUserId: string | null;
  followingIds: Set<string>;
  likedKeys: Set<string>;
  dislikedKeys: Set<string>;
  savedKeys: Set<string>;
  likesCountByKey: Record<string, number>;
  comments: CommentItem[];
  onSelectVideo: (videoId: string | null) => void;
  onToggleFollow: (userId: string) => void;
  onToggleLike: (videoId: string) => void;
  onToggleDislike: (videoId: string) => void;
  onToggleSave: (videoId: string) => void;
  onAddComment: (videoId: string, content: string) => boolean;
  onDeleteComment: (commentId: string) => void;
  onOpenProfile: (userId: string) => void;
  onOpenPublish: (format: 'video', mode: 'upload' | 'youtube') => void;
}

export const VideosView: React.FC<VideosViewProps> = ({
  videos,
  selectedVideoId,
  profilesById,
  currentUserId,
  followingIds,
  likedKeys,
  dislikedKeys,
  savedKeys,
  likesCountByKey,
  comments,
  onSelectVideo,
  onToggleFollow,
  onToggleLike,
  onToggleDislike,
  onToggleSave,
  onAddComment,
  onDeleteComment,
  onOpenProfile,
  onOpenPublish,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<VideoCategory>('Tout');
  const [descExpanded, setDescExpanded] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [videoErrorId, setVideoErrorId] = useState<string | null>(null);

  const selectedVideo = useMemo(
    () => videos.find((v) => v.id === selectedVideoId) || null,
    [videos, selectedVideoId]
  );

  useEffect(() => {
    if (selectedVideoId) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [selectedVideoId]);

  const filteredVideos = useMemo(() => {
    if (selectedCategory === 'Tout') return videos;
    if (selectedCategory === 'Tendances') {
      return [...videos]
        .filter((v) => v.is_trending)
        .sort((a, b) => b.views_count - a.views_count);
    }
    return videos.filter((v) => v.category === selectedCategory);
  }, [videos, selectedCategory]);

  // Vue lecteur vidéo complète (style YouTube)
  if (selectedVideo) {
    const author = profilesById[selectedVideo.user_id];
    const key = `video:${selectedVideo.id}`;
    const isLiked = likedKeys.has(key);
    const isDisliked = dislikedKeys.has(key);
    const isSaved = savedKeys.has(key);
    const isMe = Boolean(currentUserId && selectedVideo.user_id === currentUserId);
    const isFollowing = followingIds.has(selectedVideo.user_id);
    const likesCount = likesCountByKey[key] || 0;
    const videoComments = comments
      .filter((c) => c.target_type === 'video' && c.target_id === selectedVideo.id)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    const upNext = videos.filter((v) => v.id !== selectedVideo.id);

    const youtubeEmbedUrl = selectedVideo.youtube_id
      ? getYouTubeEmbedUrl(selectedVideo.youtube_id)
      : null;

    const isExpiredLocalBlob =
      !youtubeEmbedUrl &&
      Boolean(
        (selectedVideo.is_local_video || selectedVideo.video_url.startsWith('blob:')) &&
          !isLiveBlobUrl(selectedVideo.video_url)
      );

    const canPlayHtml5 =
      !youtubeEmbedUrl &&
      !isExpiredLocalBlob &&
      videoErrorId !== selectedVideo.id &&
      selectedVideo.video_url.length > 0 &&
      isSafeVideoUrl(selectedVideo.video_url);

    const handleSubmitComment = (e: React.FormEvent) => {
      e.preventDefault();
      const cleaned = commentText.trim();
      if (!cleaned) return;
      const accepted = onAddComment(selectedVideo.id, cleaned);
      if (accepted) {
        setCommentText('');
      }
    };

    return (
      <div className="scroll-mt-20 bg-white pb-6 pt-1 lg:scroll-mt-6">
        <div className="scroll-mt-20 px-4 py-2.5 sm:px-0">
          <button
            type="button"
            onClick={() => {
              setDescExpanded(false);
              setVideoErrorId(null);
              onSelectVideo(null);
            }}
            className="inline-flex min-h-[40px] scroll-mt-20 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Retour aux vidéos</span>
          </button>
        </div>

        {/* Lecteur 16:9 (YouTube nocookie iframe, <video controls> local, ou lecteur interactif miniature) */}
        <div className="relative aspect-video w-full overflow-hidden bg-slate-950 sm:rounded-2xl">
          {youtubeEmbedUrl ? (
            <iframe
              key={selectedVideo.id}
              src={youtubeEmbedUrl}
              title={selectedVideo.title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="h-full w-full border-0"
            />
          ) : canPlayHtml5 ? (
            <video
              key={selectedVideo.id}
              src={selectedVideo.video_url}
              poster={selectedVideo.thumbnail_url || undefined}
              controls
              playsInline
              onError={() => setVideoErrorId(selectedVideo.id)}
              className="h-full w-full object-contain"
            />
          ) : (
            <div className="relative flex h-full w-full items-center justify-center">
              <SafeImage
                src={selectedVideo.thumbnail_url}
                alt={selectedVideo.title}
                className="h-full w-full object-cover opacity-50"
                fallbackClassName="h-full w-full bg-slate-900"
              />
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/50 px-5 text-center text-white backdrop-blur-[2px]">
                <p className="max-w-md text-sm font-semibold">
                  {isExpiredLocalBlob
                    ? "Ce fichier vidéo local n'est plus disponible après le rechargement de la page."
                    : 'Ajoutez une source vidéo pour lancer la lecture.'}
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onOpenPublish('video', 'upload')}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-blue-700 px-4 text-xs font-bold text-white hover:bg-blue-800"
                  >
                    <Upload className="h-4 w-4" />
                    <span>Importer une vidéo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPublish('video', 'youtube')}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-white px-4 text-xs font-bold text-slate-900 hover:bg-slate-100"
                  >
                    <Link2 className="h-4 w-4 text-blue-700" />
                    <span>Coller un lien YouTube</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Détails et actions */}
        <div className="space-y-4 px-4 pt-4 sm:px-0">
          <div>
            <h1 className="font-display text-lg font-bold leading-snug text-slate-900 sm:text-xl">
              {selectedVideo.title}
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              {formatViewsFr(selectedVideo.views_count)} ·{' '}
              {formatCompactDateFr(selectedVideo.created_at)} · {selectedVideo.category}
            </p>
          </div>

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => onOpenProfile(selectedVideo.user_id)}
              className="flex min-w-0 items-center gap-2.5 text-left"
            >
              <Avatar
                name={author?.display_name || 'Membre'}
                src={author?.avatar_url}
                size="md"
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-slate-900">
                  {author?.display_name || 'Membre'}
                </p>
                <p className="truncate text-xs text-slate-500">
                  @{author?.username || 'membre'}
                </p>
              </div>
            </button>

            {!isMe && (
              <button
                type="button"
                onClick={() => onToggleFollow(selectedVideo.user_id)}
                className={`min-h-[40px] shrink-0 whitespace-nowrap rounded-xl px-4 text-xs font-semibold transition-colors ${
                  isFollowing
                    ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    : 'border border-blue-700 bg-white text-blue-700 hover:bg-blue-50'
                }`}
              >
                {isFollowing ? 'Abonné' : "S'abonner"}
              </button>
            )}
          </div>

          {/* Barre J'aime / Je n'aime pas / Enregistrer */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={() => onToggleLike(selectedVideo.id)}
                className={`inline-flex min-h-[40px] items-center gap-1.5 px-3.5 text-xs font-semibold transition-colors ${
                  isLiked
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <ThumbsUp className={`h-4 w-4 ${isLiked ? 'fill-current' : ''}`} />
                <span className="tabular-nums">{likesCount}</span>
              </button>
              <div className="my-2 w-px bg-slate-200" />
              <button
                type="button"
                onClick={() => onToggleDislike(selectedVideo.id)}
                aria-label="Je n'aime pas"
                className={`inline-flex min-h-[40px] items-center px-3 text-xs font-semibold transition-colors ${
                  isDisliked
                    ? 'bg-slate-200 text-slate-900'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <ThumbsDown className={`h-4 w-4 ${isDisliked ? 'fill-current' : ''}`} />
              </button>
            </div>

            <button
              type="button"
              onClick={() => onToggleSave(selectedVideo.id)}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition-colors ${
                isSaved
                  ? 'border-blue-200 bg-blue-50 text-blue-700'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Bookmark className={`h-4 w-4 ${isSaved ? 'fill-current' : ''}`} />
              <span>{isSaved ? 'Enregistrée' : 'Enregistrer'}</span>
            </button>
          </div>

          {/* Description dépliable */}
          <div className="rounded-xl bg-slate-50 p-3.5">
            <p
              className={`whitespace-pre-line text-sm leading-relaxed text-slate-700 ${
                descExpanded ? '' : 'line-clamp-3'
              }`}
            >
              {selectedVideo.description}
            </p>
            <button
              type="button"
              onClick={() => setDescExpanded((v) => !v)}
              className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800"
            >
              <span>{descExpanded ? 'Réduire' : 'Afficher plus'}</span>
              {descExpanded ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          {/* Commentaires */}
          <section className="border-t border-slate-100 pt-4">
            <h2 className="font-display text-sm font-bold text-slate-900">
              Commentaires ({videoComments.length})
            </h2>

            <form onSubmit={handleSubmitComment} className="mt-3 flex items-center gap-2">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Écrire un commentaire..."
                maxLength={400}
                className="min-h-[44px] flex-1 rounded-xl bg-slate-100 px-3.5 text-sm text-slate-900 placeholder:text-slate-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                disabled={!commentText.trim()}
                aria-label="Publier le commentaire"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white transition-colors hover:bg-blue-800 disabled:bg-slate-200 disabled:text-slate-400"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>

            <ul className="mt-4 space-y-3.5">
              {videoComments.map((cmt) => {
                const cmtAuthor = profilesById[cmt.user_id];
                const isMine = Boolean(currentUserId && cmt.user_id === currentUserId);
                return (
                  <li key={cmt.id} className="flex items-start gap-2.5">
                    <Avatar
                      name={cmtAuthor?.display_name || 'Membre'}
                      src={cmtAuthor?.avatar_url}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs text-slate-500">
                          <span className="font-semibold text-slate-900">
                            {cmtAuthor?.display_name || 'Membre'}
                          </span>{' '}
                          · {formatCompactDateFr(cmt.created_at)}
                        </p>
                        {isMine && (
                          <button
                            type="button"
                            onClick={() => onDeleteComment(cmt.id)}
                            className="flex h-7 w-7 items-center justify-center rounded-full text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            aria-label="Supprimer le commentaire"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      <p className="mt-0.5 text-sm text-slate-800">{cmt.content}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Liste À suivre */}
          {upNext.length > 0 && (
            <section className="border-t border-slate-100 pt-5">
              <h2 className="mb-3 font-display text-sm font-bold text-slate-900">
                À suivre
              </h2>
              <div className="space-y-3">
                {upNext.map((vid) => {
                  const nextAuthor = profilesById[vid.user_id];
                  return (
                    <button
                      key={vid.id}
                      type="button"
                      onClick={() => {
                        setDescExpanded(false);
                        setVideoErrorId(null);
                        onSelectVideo(vid.id);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="flex w-full items-start gap-3 text-left transition-opacity hover:opacity-90"
                    >
                      <div className="relative aspect-video w-36 shrink-0 overflow-hidden rounded-xl bg-slate-200">
                        <SafeImage
                          src={vid.thumbnail_url}
                          alt={vid.title}
                          className={`aspect-video h-full w-full object-cover ${
                            vid.youtube_id === 'R6MlUcmOul8' ? 'scale-[1.32]' : ''
                          }`}
                        />
                        <span className="absolute bottom-1.5 right-1.5 rounded bg-slate-950/85 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white">
                          {vid.duration}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-sm font-semibold leading-snug text-slate-900">
                          {vid.title}
                        </p>
                        <p className="mt-1 truncate text-xs text-slate-500">
                          {nextAuthor?.display_name || 'Membre'}
                        </p>
                        <p className="text-xs text-slate-500">
                          {formatViewsFr(vid.views_count)} · {formatCompactDateFr(vid.created_at)}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>
    );
  }

  // Catalogue vidéo (style YouTube)
  return (
    <div className="pb-6">
      {/* Filtres horizontaux */}
      <div className="no-scrollbar sticky top-14 z-20 flex gap-2 overflow-x-auto border-b border-slate-100 bg-white/95 px-4 py-2.5 backdrop-blur-sm lg:top-0 lg:px-0">
        {VIDEO_CATEGORIES.map((category) => {
          const active = selectedCategory === category;
          return (
            <button
              key={category}
              type="button"
              onClick={() => setSelectedCategory(category)}
              className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-blue-700 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {category}
            </button>
          );
        })}
      </div>

      {filteredVideos.length === 0 ? (
        <div className="px-6 py-16 text-center">
          <p className="text-sm font-semibold text-slate-800">
            Aucune vidéo dans cette catégorie pour le moment.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 px-4 pt-4 sm:grid-cols-2 lg:px-0">
          {filteredVideos.map((vid) => {
            const author = profilesById[vid.user_id];
            return (
              <article key={vid.id} className="group">
                <button
                  type="button"
                  onClick={() => {
                    setVideoErrorId(null);
                    onSelectVideo(vid.id);
                  }}
                  className="block w-full text-left"
                >
                  <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-slate-200">
                    <SafeImage
                      src={vid.thumbnail_url}
                      alt={vid.title}
                      className={`aspect-video h-full w-full object-cover transition-transform duration-300 ${
                        vid.youtube_id === 'R6MlUcmOul8'
                          ? 'scale-[1.32] group-hover:scale-[1.36]'
                          : 'group-hover:scale-[1.03]'
                      }`}
                    />
                    <span className="absolute bottom-2 right-2 rounded-md bg-slate-950/85 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-white">
                      {vid.duration}
                    </span>
                  </div>
                </button>
                <div className="mt-2.5 flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenProfile(vid.user_id)}
                    className="shrink-0"
                  >
                    <Avatar
                      name={author?.display_name || 'Membre'}
                      src={author?.avatar_url}
                      size="md"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setVideoErrorId(null);
                      onSelectVideo(vid.id);
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <h3 className="line-clamp-2 font-display text-sm font-bold leading-snug text-slate-900">
                      {vid.title}
                    </h3>
                    <p className="mt-1 truncate text-xs text-slate-500">
                      {author?.display_name || 'Membre'} · {formatViewsFr(vid.views_count)} ·{' '}
                      {formatCompactDateFr(vid.created_at)}
                    </p>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
