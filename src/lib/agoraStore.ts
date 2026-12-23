import { INITIAL_AGORA_STATE } from './seedData';
import { supabase } from './supabaseClient';
import { AgoraState, ContentKind, PaymentRecord } from '../types/social';

export const AGORA_STORAGE_KEY = 'agorasocial_state_v2';

export function makeContentKey(kind: ContentKind, id: string): string {
  return `${kind}:${id}`;
}

export function loadAgoraState(): AgoraState {
  if (typeof window === 'undefined') return INITIAL_AGORA_STATE;
  try {
    const raw = window.localStorage.getItem(AGORA_STORAGE_KEY);
    if (!raw) return INITIAL_AGORA_STATE;
    const parsed = JSON.parse(raw) as Partial<AgoraState>;
    if (
      !parsed ||
      !Array.isArray(parsed.profiles) ||
      !Array.isArray(parsed.posts) ||
      !Array.isArray(parsed.shorts) ||
      !Array.isArray(parsed.videos)
    ) {
      return INITIAL_AGORA_STATE;
    }

    return {
      currentUserId: parsed.currentUserId || INITIAL_AGORA_STATE.currentUserId,
      profiles: parsed.profiles,
      posts: parsed.posts,
      shorts: parsed.shorts,
      videos: parsed.videos,
      comments: Array.isArray(parsed.comments) ? parsed.comments : INITIAL_AGORA_STATE.comments,
      likes: Array.isArray(parsed.likes) ? parsed.likes : INITIAL_AGORA_STATE.likes,
      dislikes: Array.isArray(parsed.dislikes) ? parsed.dislikes : [],
      bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : INITIAL_AGORA_STATE.bookmarks,
      follows: Array.isArray(parsed.follows) ? parsed.follows : INITIAL_AGORA_STATE.follows,
      repostedByMe: Array.isArray(parsed.repostedByMe) ? parsed.repostedByMe : [],
      notifications: Array.isArray(parsed.notifications)
        ? parsed.notifications
        : INITIAL_AGORA_STATE.notifications,
      reports: Array.isArray(parsed.reports) ? parsed.reports : [],
      payments: Array.isArray(parsed.payments) ? parsed.payments : [],
    };
  } catch {
    return INITIAL_AGORA_STATE;
  }
}

export function saveAgoraState(state: AgoraState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AGORA_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Quota plein ou navigation privée : on ignore silencieusement
  }
}

export async function createAgoraPayment(params: {
  userId: string;
  purpose: string;
  amount: number;
}): Promise<PaymentRecord> {
  const orderId = `AGORA-${Date.now()}`;
  const cleanPurpose = params.purpose.trim() || 'Soutien AgoraSocial';
  const fallback: PaymentRecord = {
    id: `pay-${Date.now()}`,
    user_id: params.userId,
    order_id: orderId,
    purpose: cleanPurpose,
    amount: params.amount,
    currency: 'XOF',
    status: 'pending',
    created_at: new Date().toISOString(),
  };

  if (supabase) {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const authUserId = sessionData.session?.user?.id;
      if (authUserId) {
        const { data, error } = await supabase
          .from('payments')
          .insert({
            user_id: authUserId,
            order_id: orderId,
            purpose: cleanPurpose,
            amount: params.amount,
            currency: 'XOF',
            status: 'pending',
          })
          .select('id, user_id, order_id, purpose, amount, currency, status, created_at')
          .single();

        if (!error && data) {
          return {
            id: String(data.id),
            user_id: String(data.user_id),
            order_id: String(data.order_id),
            purpose: String(data.purpose),
            amount: Number(data.amount),
            currency: 'XOF',
            status: data.status === 'paid' ? 'paid' : 'pending',
            created_at: String(data.created_at),
          };
        }
      }
    } catch {
      // Fallback local si aucune session Supabase active
    }
  }

  return fallback;
}
