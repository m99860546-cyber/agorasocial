export type Topic =
  | 'Actualités'
  | 'Humour'
  | 'Tech'
  | 'Lifestyle'
  | 'Discussions';

export const TOPICS: Topic[] = [
  'Actualités',
  'Humour',
  'Tech',
  'Lifestyle',
  'Discussions',
];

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

export interface Comment {
  id: string;
  post_id: string;
  user_id: string;
  content: string;
  created_at: string;
  author?: Profile;
}

export interface Post {
  id: string;
  user_id: string;
  content: string;
  topic: Topic;
  image_url: string | null;
  image_size_kb: number | null;
  video_url: string | null;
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

export interface SocialState {
  profiles: Profile[];
  posts: Post[];
  comments: Comment[];
  likes: { post_id: string; user_id: string }[];
  follows: { user_id: string; following_id: string }[];
  bookmarks: { post_id: string; user_id: string }[];
  reports: Report[];
  payments: PaymentRecord[];
}

export type AppTab = 'accueil' | 'decouvrir' | 'publier' | 'profil';
export type FeedFilter = 'pour_vous' | 'abonnements';
