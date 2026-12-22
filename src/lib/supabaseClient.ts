import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Valeurs publiques par défaut (clé publiable navigateur protégée par RLS dans Supabase)
const DEFAULT_SUPABASE_URL = 'https://jncjcpnxtzmuhhubxdmh.supabase.co';
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_Po9WVDQm4WzHs66jNB_4Uw_6-Q-NlGc';

const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '';
const rawAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '';

const supabaseUrl = rawUrl.trim() || DEFAULT_SUPABASE_URL;
const supabaseAnonKey = rawAnonKey.trim() || DEFAULT_SUPABASE_PUBLISHABLE_KEY;

export const isSupabaseConfigured =
  supabaseUrl.length > 0 &&
  supabaseAnonKey.length > 0 &&
  /^https?:\/\//i.test(supabaseUrl);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null;
