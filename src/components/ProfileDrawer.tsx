import React, { useEffect } from 'react';
import { Film, Play, X } from 'lucide-react';
import { FeedPost, LongVideo, Profile, ShortItem } from '../types/social';
import { formatCompactDateFr, formatViewsFr } from '../lib/date';
import { isSafeImageUrl } from '../lib/media';
import { Avatar } from './Avatar';

interface ProfileDrawerProps {
  profile: Profile | null;
  posts: FeedPost[];
  shorts: ShortItem[];
  videos: LongVideo[];
  currentUserId: string;
  isFollowing: boolean;
  followersCount: number;
  followingCount: number;
  onClose: () => void;
  onToggleFollow: (userId: string) => void;
  onSelectPost: (postId: string) => void;
  onSelectShort: (shortId: string) => void;
  onSelectVideo: (videoId: string) => void;
}

export const ProfileDrawer: React.FC<ProfileDrawerProps> = ({
  profile,
  posts,
  shorts,
  videos,
  currentUserId,
  isFollowing,
  followersCount,
  followingCount,
  onClose,
  onToggleFollow,
  onSelectPost,
  onSelectShort,
  onSelectVideo,
}) => {
  useEffect(() => {
    if (!profile) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [profile, onClose]);

  if (!profile) return null;

  const isMe = profile.id === currentUserId;
  const userPosts = posts.filter((p) => p.user_id === profile.id);
  const userShorts = shorts.filter((s) => s.user_id === profile.id);
  const userVideos = videos.filter((v) => v.user_id === profile.id);
  const totalCount = userPosts.length + userShorts.length + userVideos.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Profil de ${profile.display_name}`}
      onClick={onClose}
    >
      <div
        className="animate-sheet-up flex max-h-[85dvh] w-full max-w-lg flex-col rounded-t-3xl bg-white shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <h2 className="truncate font-display text-base font-bold text-slate-900">
            @{profile.username}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
            aria-label="Fermer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
          <div className="flex items-start gap-4">
            <Avatar name={profile.display_name} src={profile.avatar_url} size="xl" />
            <div className="min-w-0 flex-1">
              <h3 className="truncate font-display text-lg font-bold text-slate-900">
                {profile.display_name}
              </h3>
              <p className="truncate text-xs text-slate-500">@{profile.username}</p>
              {!isMe && (
                <button
                  type="button"
                  onClick={() => onToggleFollow(profile.id)}
                  className={`mt-3 min-h-[38px] rounded-xl px-4 text-xs font-semibold transition-colors ${
                    isFollowing
                      ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      : 'border border-blue-700 bg-white text-blue-700 hover:bg-blue-50'
                  }`}
                >
                  {isFollowing ? 'Abonné' : "S'abonner"}
                </button>
              )}
            </div>
          </div>

          <p className="text-sm leading-relaxed text-slate-700">{profile.bio}</p>

          <div className="grid grid-cols-3 divide-x divide-slate-100 rounded-xl bg-slate-50 py-2.5 text-center">
            <div>
              <p className="font-display text-base font-bold tabular-nums text-slate-900">
                {followersCount}
              </p>
              <p className="text-[11px] text-slate-500">Abonnés</p>
            </div>
            <div>
              <p className="font-display text-base font-bold tabular-nums text-slate-900">
                {followingCount}
              </p>
              <p className="text-[11px] text-slate-500">Abonnements</p>
            </div>
            <div>
              <p className="font-display text-base font-bold tabular-nums text-slate-900">
                {totalCount}
              </p>
              <p className="text-[11px] text-slate-500">Publications</p>
            </div>
          </div>

          {userVideos.length > 0 && (
            <section>
              <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <Play className="h-3.5 w-3.5" />
                <span>Vidéos ({userVideos.length})</span>
              </h4>
              <div className="space-y-2">
                {userVideos.map((vid) => (
                  <button
                    key={vid.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onSelectVideo(vid.id);
                    }}
                    className="flex w-full items-center gap-3 rounded-xl p-1.5 text-left hover:bg-slate-50"
                  >
                    <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded-lg bg-slate-200">
                      {isSafeImageUrl(vid.thumbnail_url) && (
                        <img
                          src={vid.thumbnail_url}
                          alt={vid.title}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-xs font-semibold text-slate-900">
                        {vid.title}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {formatViewsFr(vid.views_count)}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {userShorts.length > 0 && (
            <section>
              <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <Film className="h-3.5 w-3.5" />
                <span>Shorts ({userShorts.length})</span>
              </h4>
              <div className="grid grid-cols-3 gap-2">
                {userShorts.map((short) => (
                  <button
                    key={short.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onSelectShort(short.id);
                    }}
                    className="relative aspect-[9/14] overflow-hidden rounded-xl bg-slate-900 text-left"
                  >
                    {isSafeImageUrl(short.poster_url) && (
                      <img
                        src={short.poster_url}
                        alt={short.caption}
                        className="h-full w-full object-cover"
                      />
                    )}
                  </button>
                ))}
              </div>
            </section>
          )}

          {userPosts.length > 0 && (
            <section>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Posts ({userPosts.length})
              </h4>
              <div className="space-y-2">
                {userPosts.map((post) => (
                  <button
                    key={post.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onSelectPost(post.id);
                    }}
                    className="block w-full rounded-xl bg-slate-50 p-3 text-left hover:bg-slate-100"
                  >
                    <p className="text-[11px] text-slate-500">
                      {post.category} · {formatCompactDateFr(post.created_at)}
                    </p>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-800">
                      {post.content}
                    </p>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
