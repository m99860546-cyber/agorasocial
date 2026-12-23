export type PostCategory =
  | 'Lifestyle'
  | 'Tech'
  | 'Cuisine'
  | 'Humour'
  | 'Voyage'
  | 'Actualités'
  | 'Discussions';

export const POST_CATEGORIES: PostCategory[] = [
  'Lifestyle',
  'Tech',
  'Cuisine',
  'Humour',
  'Voyage',
  'Actualités',
  'Discussions',
];

export type VideoCategory =
  | 'Tout'
  | 'Tendances'
  | 'Tech'
  | 'Lifestyle'
  | 'Éducation'
  | 'Divertissement';

export const VIDEO_CATEGORIES: VideoCategory[] = [
  'Tout',
  'Tendances',
  'Tech',
  'Lifestyle',
  'Éducation',
  'Divertissement',
];

export type PublishFormat = 'post' | 'short' | 'video';

export type ContentKind = 'post' | 'short' | 'video';

export type AppTab = 'accueil' | 'shorts' | 'publier' | 'videos' | 'profil';
export type FeedFilter = 'pour_vous' | 'abonnements';
export type ProfileSubTab = 'posts' | 'shorts' | 'videos' | 'saved';

export const REPORT_REASONS = [
  'Spam ou publicité',
  'Contenu haineux ou harcèlement',
  'Désinformation',
  'Contenu inapproprié',
  'Autre',
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

export interface Profile {
  id: string;
  username: string;
  display_name: string;
  bio: string;
  avatar_url: string;
  created_at: string;
}

export interface CommentItem {
  id: string;
  target_type: ContentKind;
  target_id: string;
  user_id: string;
  content: string;
  created_at: string;
}

export interface FeedPost {
  id: string;
  user_id: string;
  content: string;
  category: PostCategory;
  image_url: string | null;
  video_preview?: {
    kind: 'short' | 'video';
    target_id: string;
    title: string;
    thumbnail_url: string;
    duration?: string;
  } | null;
  reposts_count: number;
  created_at: string;
}

export interface ShortItem {
  id: string;
  user_id: string;
  caption: string;
  category: PostCategory;
  video_url: string;
  poster_url: string;
  shares_count: number;
  created_at: string;
}

export interface LongVideo {
  id: string;
  user_id: string;
  title: string;
  description: string;
  category: Exclude<VideoCategory, 'Tout'>;
  video_url: string;
  thumbnail_url: string;
  duration: string;
  views_count: number;
  is_trending?: boolean;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  user_id: string; // auteur de l'action
  type: 'like' | 'comment' | 'follow' | 'repost' | 'publish';
  message: string;
  target_tab: AppTab;
  target_id?: string;
  read: boolean;
  created_at: string;
}

export type PaymentStatus = 'pending' | 'paid';

export const PAYMENT_AMOUNTS = [500, 1000, 2000] as const;

export const NABOOPAY_CHECKOUT_URL =
  'https://checkout.naboopay.com/checkout-merchant?org=6b28590a187276d979f27d6f';

export interface PaymentRecord {
  id: string;
  user_id: string;
  order_id: string;
  purpose: string;
  amount: number;
  currency: 'XOF';
  status: PaymentStatus;
  created_at: string;
}

export interface Report {
  id: string;
  post_id: string;
  user_id: string;
  reason: ReportReason;
  details: string;
  created_at: string;
}

export interface AgoraState {
  currentUserId: string;
  profiles: Profile[];
  posts: FeedPost[];
  shorts: ShortItem[];
  videos: LongVideo[];
  comments: CommentItem[];
  likes: { key: string; user_id: string }[]; // key = `${kind}:${id}`
  dislikes: { key: string; user_id: string }[];
  bookmarks: { key: string; user_id: string }[];
  follows: { follower_id: string; following_id: string }[];
  repostedByMe: string[];
  notifications: NotificationItem[];
  reports: Report[];
  payments: PaymentRecord[];
}

export const SAMPLE_VIDEO_OPTIONS = [
  {
    label: 'Balade urbaine (libre de droits)',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4',
  },
  {
    label: 'Atmosphère cinéma (libre de droits)',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
  },
  {
    label: 'Évasion nature (libre de droits)',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
  },
  {
    label: 'Court-métrage animation (libre de droits)',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4',
  },
] as const;
