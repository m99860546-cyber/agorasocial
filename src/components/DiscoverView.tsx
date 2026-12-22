import React from 'react';
import { Search, UserCheck, UserPlus, X } from 'lucide-react';
import { Post, Profile, Topic, TOPICS } from '../types/social';
import { Avatar } from './Avatar';
import { PostCard } from './PostCard';

interface DiscoverViewProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedTopic: Topic | 'Tout';
  onTopicChange: (topic: Topic | 'Tout') => void;
  profiles: Profile[];
  posts: Post[];
  currentUserId: string | null;
  follows: { user_id: string; following_id: string }[];
  getPostProps: (post: Post) => Omit<
    React.ComponentProps<typeof PostCard>,
    'post'
  > | null;
  onToggleFollow: (profileId: string) => void;
  onOpenProfile: (profile: Profile) => void;
  onRequireAuth: () => void;
}

export const DiscoverView: React.FC<DiscoverViewProps> = ({
  searchQuery,
  onSearchChange,
  selectedTopic,
  onTopicChange,
  profiles,
  posts,
  currentUserId,
  follows,
  getPostProps,
  onToggleFollow,
  onOpenProfile,
  onRequireAuth,
}) => {
  const normalizedQuery = searchQuery.trim().toLowerCase().replace(/^@/, '');

  const matchingProfiles = profiles
    .filter((p) => p.id !== currentUserId)
    .filter((p) => {
      if (!normalizedQuery) return true;
      return (
        p.display_name.toLowerCase().includes(normalizedQuery) ||
        p.username.toLowerCase().includes(normalizedQuery) ||
        p.bio.toLowerCase().includes(normalizedQuery)
      );
    })
    .sort((a, b) => {
      const af = follows.filter((f) => f.following_id === a.id).length;
      const bf = follows.filter((f) => f.following_id === b.id).length;
      if (bf !== af) return bf - af;
      return a.display_name.localeCompare(b.display_name, 'fr');
    });

  const matchingPosts = posts.filter((post) => {
    if (selectedTopic !== 'Tout' && post.topic !== selectedTopic) return false;
    if (!normalizedQuery) return true;
    const author = profiles.find((p) => p.id === post.user_id);
    return (
      post.content.toLowerCase().includes(normalizedQuery) ||
      post.topic.toLowerCase().includes(normalizedQuery) ||
      (author?.display_name.toLowerCase().includes(normalizedQuery) ?? false) ||
      (author?.username.toLowerCase().includes(normalizedQuery) ?? false)
    );
  });

  const filterOptions: (Topic | 'Tout')[] = ['Tout', ...TOPICS];

  return (
    <div className="space-y-6 pb-8">
      {/* Barre de recherche */}
      <div className="bg-white px-4 py-4 sm:rounded-2xl sm:border sm:border-slate-200/80 sm:px-5">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Rechercher un mot-clé ou un @utilisateur..."
            aria-label="Rechercher des publications ou des profils"
            className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              aria-label="Effacer la recherche"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Filtres par sujets */}
        <div className="no-scrollbar mt-3.5 flex items-center gap-2 overflow-x-auto pb-0.5">
          {filterOptions.map((topic) => {
            const active = selectedTopic === topic;
            return (
              <button
                key={topic}
                type="button"
                onClick={() => onTopicChange(topic)}
                className={`min-h-[38px] shrink-0 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {topic}
              </button>
            );
          })}
        </div>
      </div>

      {/* Profils actifs à suivre en un clic */}
      <section className="bg-white sm:rounded-2xl sm:border sm:border-slate-200/80">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3.5 sm:px-5">
          <h2 className="font-display text-base font-bold text-slate-900">
            Membres de la communauté
          </h2>
          <span className="tabular-nums text-xs font-medium text-slate-500">
            {matchingProfiles.length} membre{matchingProfiles.length > 1 ? 's' : ''}
          </span>
        </div>

        {matchingProfiles.length === 0 ? (
          <p className="px-4 py-6 text-sm text-slate-500 sm:px-5">
            Aucun profil ne correspond à « {searchQuery} ».
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {matchingProfiles.map((profile) => {
              const isFollowing = follows.some(
                (f) => f.user_id === currentUserId && f.following_id === profile.id
              );
              const followerCount = follows.filter(
                (f) => f.following_id === profile.id
              ).length;
              const postCount = posts.filter((p) => p.user_id === profile.id).length;

              return (
                <li
                  key={profile.id}
                  className="flex items-start justify-between gap-3 px-4 py-4 sm:px-5"
                >
                  <button
                    type="button"
                    onClick={() => onOpenProfile(profile)}
                    className="group flex min-w-0 flex-1 items-start gap-3 text-left"
                  >
                    <Avatar
                      name={profile.display_name}
                      src={profile.avatar_url}
                      size="md"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="truncate text-sm font-semibold text-slate-900 group-hover:underline">
                          {profile.display_name}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">@{profile.username}</p>
                      {profile.bio && (
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
                          {profile.bio}
                        </p>
                      )}
                      <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                        <span className="tabular-nums font-medium text-slate-700">
                          {followerCount} abonné{followerCount > 1 ? 's' : ''}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums font-medium text-slate-700">
                          {postCount} publication{postCount > 1 ? 's' : ''}
                        </span>
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      currentUserId ? onToggleFollow(profile.id) : onRequireAuth()
                    }
                    className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                      isFollowing
                        ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        : 'bg-blue-700 text-white hover:bg-blue-800'
                    }`}
                  >
                    {isFollowing ? (
                      <>
                        <UserCheck className="h-3.5 w-3.5 shrink-0" />
                        <span>Abonné</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="h-3.5 w-3.5 shrink-0" />
                        <span>Suivre</span>
                      </>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Publications filtrées */}
      <section className="space-y-3 sm:space-y-4">
        <div className="flex items-center justify-between px-4 sm:px-0">
          <h2 className="font-display text-base font-bold text-slate-900">
            {selectedTopic === 'Tout'
              ? 'Publications récentes'
              : `Sujet : ${selectedTopic}`}
          </h2>
          <span className="tabular-nums text-xs font-medium text-slate-500">
            {matchingPosts.length} résultat{matchingPosts.length > 1 ? 's' : ''}
          </span>
        </div>

        {matchingPosts.length === 0 ? (
          <div className="bg-white px-5 py-10 text-center sm:rounded-2xl sm:border sm:border-slate-200/80">
            <p className="text-sm font-medium text-slate-700">
              Aucune publication ne correspond à votre recherche.
            </p>
            <button
              type="button"
              onClick={() => {
                onSearchChange('');
                onTopicChange('Tout');
              }}
              className="mt-3 min-h-[40px] rounded-lg bg-slate-100 px-4 text-xs font-semibold text-slate-800 hover:bg-slate-200"
            >
              Réinitialiser les filtres
            </button>
          </div>
        ) : (
          <div className="space-y-3 sm:space-y-4">
            {matchingPosts.map((post) => {
              const cardProps = getPostProps(post);
              if (!cardProps) return null;
              return <PostCard key={post.id} post={post} {...cardProps} />;
            })}
          </div>
        )}
      </section>
    </div>
  );
};
