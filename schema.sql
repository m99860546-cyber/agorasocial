-- ============================================================================
-- AGORASOCIAL — Schéma PostgreSQL / Supabase avec Row Level Security (RLS)
-- Aligné sur les tables : profiles, posts (post/short/video), comments,
-- post_reactions (like/save/repost), follows et payments.
-- Exécutez ce script dans l'éditeur SQL de votre projet Supabase.
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. TABLES
-- ----------------------------------------------------------------------------

-- Profils utilisateurs (liés à auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text unique not null check (char_length(username) between 2 and 32),
  display_name text not null default '' check (char_length(display_name) <= 50),
  bio text not null default '' check (char_length(bio) <= 280),
  avatar_url text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Publications partagées (Posts, Shorts et Vidéos longues)
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null default 'post' check (kind in ('post', 'short', 'video')),
  category text not null default 'Lifestyle' check (char_length(category) <= 40),
  title text default null check (title is null or char_length(title) <= 120),
  content text not null check (char_length(content) between 1 and 1200),
  image_url text default null,
  video_url text default null,
  youtube_id text default null check (youtube_id is null or youtube_id ~ '^[a-zA-Z0-9_-]{11}$'),
  thumbnail_url text default null,
  duration text default null check (duration is null or char_length(duration) <= 12),
  views_count integer not null default 0 check (views_count >= 0),
  reposts_count integer not null default 0 check (reposts_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint video_url_https check (
    video_url is null or video_url ~* '^https://.*'
  ),
  constraint image_url_safe check (
    image_url is null or image_url ~* '^(https://|/|data:image/(jpeg|jpg|png|webp);base64,).*'
  )
);

-- Commentaires
create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  content text not null check (char_length(content) between 1 and 500),
  created_at timestamptz not null default now()
);

-- Réactions unifiées (J'aime, Enregistrements, Repartages)
create table if not exists public.post_reactions (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  reaction text not null check (reaction in ('like', 'save', 'repost')),
  created_at timestamptz not null default now(),
  unique (post_id, user_id, reaction)
);

-- Abonnements
create table if not exists public.follows (
  id uuid primary key default gen_random_uuid(),
  follower_id uuid not null references public.profiles (id) on delete cascade,
  following_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (follower_id, following_id),
  constraint no_self_follow check (follower_id <> following_id)
);

-- Paiements (Wave / Orange Money via NabooPay)
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  order_id text unique not null,
  purpose text not null check (char_length(purpose) between 1 and 160),
  amount integer not null check (amount > 0),
  currency text not null default 'XOF' check (currency = 'XOF'),
  status text not null default 'pending' check (status in ('pending', 'paid')),
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 2. INDEX
-- ----------------------------------------------------------------------------
create index if not exists idx_posts_created_at on public.posts (created_at desc);
create index if not exists idx_posts_kind on public.posts (kind);
create index if not exists idx_posts_user_id on public.posts (user_id);
create index if not exists idx_comments_post_id on public.comments (post_id, created_at asc);
create index if not exists idx_post_reactions_post_id on public.post_reactions (post_id);
create index if not exists idx_post_reactions_user_id on public.post_reactions (user_id);
create index if not exists idx_follows_follower_id on public.follows (follower_id);
create index if not exists idx_follows_following_id on public.follows (following_id);
create index if not exists idx_payments_user_id on public.payments (user_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 3. DROITS & ROW LEVEL SECURITY (RLS)
-- ----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant select on public.profiles, public.posts, public.comments, public.follows, public.post_reactions to anon;
grant select, insert, update, delete on public.profiles, public.posts, public.comments, public.post_reactions, public.follows to authenticated;
grant select, insert on public.payments to authenticated;

alter table public.profiles enable row level security;
alter table public.posts enable row level security;
alter table public.comments enable row level security;
alter table public.post_reactions enable row level security;
alter table public.follows enable row level security;
alter table public.payments enable row level security;

-- PROFILES
drop policy if exists "profiles_select_public" on public.profiles;
create policy "profiles_select_public"
  on public.profiles for select
  to anon, authenticated
  using (true);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- POSTS
drop policy if exists "posts_select_public" on public.posts;
create policy "posts_select_public"
  on public.posts for select
  to anon, authenticated
  using (true);

drop policy if exists "posts_insert_own" on public.posts;
create policy "posts_insert_own"
  on public.posts for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "posts_update_own" on public.posts;
create policy "posts_update_own"
  on public.posts for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "posts_delete_own" on public.posts;
create policy "posts_delete_own"
  on public.posts for delete
  to authenticated
  using (auth.uid() = user_id);

-- COMMENTS
drop policy if exists "comments_select_public" on public.comments;
create policy "comments_select_public"
  on public.comments for select
  to anon, authenticated
  using (true);

drop policy if exists "comments_insert_own" on public.comments;
create policy "comments_insert_own"
  on public.comments for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "comments_delete_own" on public.comments;
create policy "comments_delete_own"
  on public.comments for delete
  to authenticated
  using (auth.uid() = user_id);

-- POST_REACTIONS (like & repost publics, save privé à l'auteur)
drop policy if exists "post_reactions_select_policy" on public.post_reactions;
create policy "post_reactions_select_policy"
  on public.post_reactions for select
  to anon, authenticated
  using (reaction in ('like', 'repost') or auth.uid() = user_id);

drop policy if exists "post_reactions_insert_own" on public.post_reactions;
create policy "post_reactions_insert_own"
  on public.post_reactions for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "post_reactions_delete_own" on public.post_reactions;
create policy "post_reactions_delete_own"
  on public.post_reactions for delete
  to authenticated
  using (auth.uid() = user_id);

-- FOLLOWS
drop policy if exists "follows_select_public" on public.follows;
create policy "follows_select_public"
  on public.follows for select
  to anon, authenticated
  using (true);

drop policy if exists "follows_insert_own" on public.follows;
create policy "follows_insert_own"
  on public.follows for insert
  to authenticated
  with check (auth.uid() = follower_id);

drop policy if exists "follows_delete_own" on public.follows;
create policy "follows_delete_own"
  on public.follows for delete
  to authenticated
  using (auth.uid() = follower_id);

-- PAYMENTS (strictement privés à l'utilisateur)
drop policy if exists "payments_select_own" on public.payments;
create policy "payments_select_own"
  on public.payments for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "payments_insert_own" on public.payments;
create policy "payments_insert_own"
  on public.payments for insert
  to authenticated
  with check (auth.uid() = user_id and status = 'pending' and currency = 'XOF');
