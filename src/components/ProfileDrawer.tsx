import React from 'react';
import { UserCheck, UserPlus, X } from 'lucide-react';
import { formatRelativeDateFr } from '../lib/date';
import { isSafeImageUrl } from '../lib/media';
import { Post, Profile } from '../types/social';
import { Avatar } from './Avatar';

interface ProfileDrawerProps {
  profile: Profile | null;
  posts: Post[];
  followerCount: number;
  followingCount: number;
  isFollowing: boolean;
  isOwnProfile: boolean;
  currentUserId: string | null;
  onClose: () => void;
  onToggleFollow: (profileId: string) => void;
  onRequireAuth: () => void;
}

export const ProfileDrawer: React.FC<ProfileDrawerProps> = ({
  profile,
  posts,
  followerCount,
  followingCount,
  isFollowing,
  isOwnProfile,
  currentUserId,
  onClose,
  onToggleFollow,
  onRequireAuth,
}) => {
  if (!profile) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Profil de ${profile.display_name}`}
      onClick={onClose}
    >
      <div
        className="animate-sheet-up flex max-h-[88vh] w-full max-w-lg flex-col rounded-t-3xl bg-white shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-3 h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <span className="text-sm font-semibold text-slate-900">Profil</span>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
            aria-label="Fermer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <Avatar name={profile.display_name} src={profile.avatar_url} size="lg" />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-xl font-bold text-slate-900">
                    {profile.display_name}
                  </h3>
                </div>
                <p className="text-sm text-slate-500">@{profile.username}</p>
              </div>
            </div>

            {!isOwnProfile && (
              <button
                type="button"
                onClick={() => (currentUserId ? onToggleFollow(profile.id) : onRequireAuth())}
                className={`inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold transition-colors whitespace-nowrap ${
                  isFollowing
                    ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    : 'bg-blue-700 text-white hover:bg-blue-800'
                }`}
              >
                {isFollowing ? (
                  <>
                    <UserCheck className="h-4 w-4" />
                    <span>Abonné</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="h-4 w-4" />
                    <span>S&apos;abonner</span>
                  </>
                )}
              </button>
            )}
          </div>

          {profile.bio && (
            <p className="mt-4 text-sm leading-relaxed text-slate-700">{profile.bio}</p>
          )}

          <div className="mt-5 flex items-center gap-6 border-y border-slate-100 py-3.5 text-sm">
            <div>
              <span className="tabular-nums font-bold text-slate-900">{followerCount}</span>{' '}
              <span className="text-slate-500">abonnés</span>
            </div>
            <div>
              <span className="tabular-nums font-bold text-slate-900">{followingCount}</span>{' '}
              <span className="text-slate-500">abonnements</span>
            </div>
            <div>
              <span className="tabular-nums font-bold text-slate-900">{posts.length}</span>{' '}
              <span className="text-slate-500">publications</span>
            </div>
          </div>

          <h4 className="mt-5 text-sm font-semibold text-slate-900">
            Publications récentes
          </h4>
          {posts.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">Aucune publication pour le moment.</p>
          ) : (
            <div className="mt-3 divide-y divide-slate-100">
              {posts.map((p) => (
                <div key={p.id} className="py-3.5">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <span className="font-medium text-slate-700">{p.topic}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatRelativeDateFr(p.created_at)}</span>
                  </div>
                  <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-800">
                    {p.content}
                  </p>
                  {p.image_url && isSafeImageUrl(p.image_url) && (
                    <img
                      src={p.image_url}
                      alt=""
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      className="mt-2.5 aspect-[4/3] w-full rounded-xl object-cover bg-slate-100"
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
