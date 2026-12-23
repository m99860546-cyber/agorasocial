import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Film, Play, Search, Users, X } from 'lucide-react';
import {
  FeedPost,
  LongVideo,
  POST_CATEGORIES,
  PostCategory,
  Profile,
  ShortItem,
} from '../types/social';
import { formatCompactDateFr, formatViewsFr } from '../lib/date';
import { isSafeImageUrl } from '../lib/media';
import { Avatar } from './Avatar';

interface SearchModalProps {
  open: boolean;
  profiles: Profile[];
  posts: FeedPost[];
  shorts: ShortItem[];
  videos: LongVideo[];
  currentUserId: string;
  followingIds: Set<string>;
  onClose: () => void;
  onToggleFollow: (targetUserId: string) => void;
  onOpenProfile: (profileId: string) => void;
  onSelectPost: (postId: string) => void;
  onSelectShort: (shortId: string) => void;
  onSelectVideo: (videoId: string) => void;
}

export const SearchModal: React.FC<SearchModalProps> = ({
  open,
  profiles,
  posts,
  shorts,
  videos,
  currentUserId,
  followingIds,
  onClose,
  onToggleFollow,
  onOpenProfile,
  onSelectPost,
  onSelectShort,
  onSelectVideo,
}) => {
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<PostCategory | 'Toutes'>('Toutes');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 60);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const profilesById = useMemo(() => {
    const map: Record<string, Profile> = {};
    for (const p of profiles) map[p.id] = p;
    return map;
  }, [profiles]);

  const normalizedQuery = query.trim().toLowerCase().replace(/^@/, '');

  const matchedProfiles = useMemo(() => {
    return profiles.filter((p) => {
      if (p.id === currentUserId && !normalizedQuery) return false;
      if (!normalizedQuery) return true;
      return (
        p.username.toLowerCase().includes(normalizedQuery) ||
        p.display_name.toLowerCase().includes(normalizedQuery) ||
        p.bio.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [profiles, currentUserId, normalizedQuery]);

  const matchedPosts = useMemo(() => {
    return posts.filter((post) => {
      const catOk = selectedCategory === 'Toutes' || post.category === selectedCategory;
      if (!catOk) return false;
      if (!normalizedQuery) return true;
      const author = profilesById[post.user_id];
      return (
        post.content.toLowerCase().includes(normalizedQuery) ||
        post.category.toLowerCase().includes(normalizedQuery) ||
        (author?.username.toLowerCase().includes(normalizedQuery) ?? false) ||
        (author?.display_name.toLowerCase().includes(normalizedQuery) ?? false)
      );
    });
  }, [posts, selectedCategory, normalizedQuery, profilesById]);

  const matchedShorts = useMemo(() => {
    return shorts.filter((short) => {
      const catOk = selectedCategory === 'Toutes' || short.category === selectedCategory;
      if (!catOk) return false;
      if (!normalizedQuery) return true;
      const author = profilesById[short.user_id];
      return (
        short.caption.toLowerCase().includes(normalizedQuery) ||
        short.category.toLowerCase().includes(normalizedQuery) ||
        (author?.username.toLowerCase().includes(normalizedQuery) ?? false) ||
        (author?.display_name.toLowerCase().includes(normalizedQuery) ?? false)
      );
    });
  }, [shorts, selectedCategory, normalizedQuery, profilesById]);

  const matchedVideos = useMemo(() => {
    return videos.filter((vid) => {
      if (selectedCategory !== 'Toutes' && vid.category !== selectedCategory) return false;
      if (!normalizedQuery) return true;
      const author = profilesById[vid.user_id];
      return (
        vid.title.toLowerCase().includes(normalizedQuery) ||
        vid.description.toLowerCase().includes(normalizedQuery) ||
        vid.category.toLowerCase().includes(normalizedQuery) ||
        (author?.username.toLowerCase().includes(normalizedQuery) ?? false) ||
        (author?.display_name.toLowerCase().includes(normalizedQuery) ?? false)
      );
    });
  }, [videos, selectedCategory, normalizedQuery, profilesById]);

  if (!open) return null;

  const hasResults =
    matchedProfiles.length > 0 ||
    matchedPosts.length > 0 ||
    matchedShorts.length > 0 ||
    matchedVideos.length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/50 sm:pt-10"
      role="dialog"
      aria-modal="true"
      aria-label="Rechercher sur AgoraSocial"
      onClick={onClose}
    >
      <div
        className="flex h-dvh w-full max-w-2xl flex-col bg-white sm:h-[82dvh] sm:rounded-2xl sm:shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Barre de recherche */}
        <div className="border-b border-slate-100 px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                ref={inputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Mot-clé, @pseudo ou catégorie..."
                className="min-h-[44px] w-full rounded-xl bg-slate-100 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100"
              aria-label="Fermer la recherche"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="no-scrollbar mt-3 flex gap-1.5 overflow-x-auto pb-0.5">
            {(['Toutes', ...POST_CATEGORIES] as const).map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-blue-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        {/* Résultats */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-6">
          {!hasResults ? (
            <div className="py-12 text-center">
              <p className="text-sm font-semibold text-slate-800">
                Aucun résultat trouvé
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Essayez un autre mot-clé, un @pseudo ou la catégorie « Toutes ».
              </p>
            </div>
          ) : (
            <>
              {matchedProfiles.length > 0 && (
                <section>
                  <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <Users className="h-3.5 w-3.5" />
                    <span>Membres</span>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {matchedProfiles.slice(0, 5).map((profile) => {
                      const isMe = profile.id === currentUserId;
                      const isFollowing = followingIds.has(profile.id);
                      return (
                        <div
                          key={profile.id}
                          className="flex items-center justify-between gap-3 py-2.5"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenProfile(profile.id);
                            }}
                            className="flex min-w-0 flex-1 items-center gap-3 text-left"
                          >
                            <Avatar
                              name={profile.display_name}
                              src={profile.avatar_url}
                              size="md"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-900">
                                {profile.display_name}
                              </p>
                              <p className="truncate text-xs text-slate-500">
                                @{profile.username}
                              </p>
                            </div>
                          </button>
                          {!isMe && (
                            <button
                              type="button"
                              onClick={() => onToggleFollow(profile.id)}
                              className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition-colors ${
                                isFollowing
                                  ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                  : 'border border-blue-700 bg-white text-blue-700 hover:bg-blue-50'
                              }`}
                            >
                              {isFollowing ? 'Abonné' : "S'abonner"}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {matchedVideos.length > 0 && (
                <section>
                  <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <Play className="h-3.5 w-3.5" />
                    <span>Vidéos</span>
                  </div>
                  <div className="space-y-2.5">
                    {matchedVideos.map((vid) => {
                      const author = profilesById[vid.user_id];
                      return (
                        <button
                          key={vid.id}
                          type="button"
                          onClick={() => {
                            onClose();
                            onSelectVideo(vid.id);
                          }}
                          className="flex w-full items-center gap-3 rounded-xl p-1.5 text-left transition-colors hover:bg-slate-50"
                        >
                          <div className="relative h-16 w-28 shrink-0 overflow-hidden rounded-lg bg-slate-200">
                            {isSafeImageUrl(vid.thumbnail_url) && (
                              <img
                                src={vid.thumbnail_url}
                                alt={vid.title}
                                className="h-full w-full object-cover"
                              />
                            )}
                            <span className="absolute bottom-1 right-1 rounded bg-slate-950/80 px-1 py-0.5 text-[10px] font-semibold tabular-nums text-white">
                              {vid.duration}
                            </span>
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="line-clamp-2 text-sm font-semibold text-slate-900">
                              {vid.title}
                            </p>
                            <p className="mt-0.5 truncate text-xs text-slate-500">
                              {author?.display_name || 'Membre'} · {formatViewsFr(vid.views_count)}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {matchedShorts.length > 0 && (
                <section>
                  <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <Film className="h-3.5 w-3.5" />
                    <span>Shorts</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {matchedShorts.map((short) => {
                      const author = profilesById[short.user_id];
                      return (
                        <button
                          key={short.id}
                          type="button"
                          onClick={() => {
                            onClose();
                            onSelectShort(short.id);
                          }}
                          className="group relative aspect-[9/14] overflow-hidden rounded-xl bg-slate-900 text-left"
                        >
                          {isSafeImageUrl(short.poster_url) && (
                            <img
                              src={short.poster_url}
                              alt={short.caption}
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                          )}
                          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-transparent" />
                          <div className="absolute bottom-2 left-2 right-2">
                            <p className="line-clamp-2 text-xs font-semibold text-white">
                              {short.caption}
                            </p>
                            <p className="mt-0.5 text-[11px] text-white/80">
                              @{author?.username || 'membre'}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {matchedPosts.length > 0 && (
                <section>
                  <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Publications
                  </h3>
                  <div className="divide-y divide-slate-100">
                    {matchedPosts.map((post) => {
                      const author = profilesById[post.user_id];
                      return (
                        <button
                          key={post.id}
                          type="button"
                          onClick={() => {
                            onClose();
                            onSelectPost(post.id);
                          }}
                          className="block w-full py-3 text-left transition-colors hover:bg-slate-50"
                        >
                          <div className="flex items-center gap-2 text-xs text-slate-500">
                            <span className="font-semibold text-slate-900">
                              {author?.display_name || 'Membre'}
                            </span>
                            <span>
                              @{author?.username || 'membre'} · {formatCompactDateFr(post.created_at)}
                            </span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                              {post.category}
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-2 text-sm text-slate-800">
                            {post.content}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
