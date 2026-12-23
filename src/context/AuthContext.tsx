import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { Profile } from '../types/social';

export interface AuthSessionMeta {
  email?: string | null;
  username?: string | null;
  displayName?: string | null;
  bio?: string | null;
  avatarUrl?: string | null;
  createdAt?: string | null;
  source: 'local' | 'supabase';
}

interface AuthContextValue {
  currentUser: Profile | null;
  currentUserId: string | null;
  sessionEmail: string | null;
  sessionSource: 'local' | 'supabase' | null;
  profileLoadError: string | null;
  isProfileFallback: boolean;
  setAuthenticatedUser: (
    user: Profile,
    options?: {
      email?: string | null;
      source?: 'local' | 'supabase';
      profileError?: string | null;
      isFallback?: boolean;
    }
  ) => void;
  updateAuthenticatedUser: (
    patch: Partial<Pick<Profile, 'display_name' | 'username' | 'bio' | 'avatar_url'>>
  ) => void;
  setProfileLoadError: (message: string | null, isFallback?: boolean) => void;
  clearProfileError: () => void;
  clearAuthenticatedUser: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function buildFallbackProfile(params: {
  id: string;
  email?: string | null;
  username?: string | null;
  displayName?: string | null;
  bio?: string | null;
  avatarUrl?: string | null;
  createdAt?: string | null;
}): Profile {
  const email = typeof params.email === 'string' ? params.email.trim() : '';
  const emailPrefix = email.includes('@') ? email.split('@')[0].trim() : '';
  const rawUsername =
    (typeof params.username === 'string' && params.username.trim()) ||
    emailPrefix.replace(/[^a-zA-Z0-9._-]/g, '_') ||
    `membre_${params.id.slice(-6)}`;
  const cleanUsername = rawUsername.replace(/^@+/, '').slice(0, 24) || 'membre';

  const rawDisplayName =
    (typeof params.displayName === 'string' && params.displayName.trim()) ||
    (emailPrefix
      ? emailPrefix
          .replace(/[._-]+/g, ' ')
          .replace(/\b\w/g, (ch) => ch.toUpperCase())
      : '') ||
    cleanUsername;

  return {
    id: params.id,
    username: cleanUsername,
    display_name: rawDisplayName.slice(0, 50),
    bio: typeof params.bio === 'string' ? params.bio : '',
    avatar_url: typeof params.avatarUrl === 'string' ? params.avatarUrl : '',
    created_at:
      typeof params.createdAt === 'string' && params.createdAt
        ? params.createdAt
        : new Date().toISOString(),
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<Profile | null>(null);
  const [sessionEmail, setSessionEmail] = useState<string | null>(null);
  const [sessionSource, setSessionSource] = useState<'local' | 'supabase' | null>(null);
  const [profileLoadError, setProfileLoadErrorState] = useState<string | null>(null);
  const [isProfileFallback, setIsProfileFallback] = useState(false);

  const setAuthenticatedUser = useCallback(
    (
      user: Profile,
      options?: {
        email?: string | null;
        source?: 'local' | 'supabase';
        profileError?: string | null;
        isFallback?: boolean;
      }
    ) => {
      if (!user || !user.id) return;
      setCurrentUser(user);
      if (options && 'email' in options) {
        setSessionEmail(options.email ?? null);
      }
      if (options?.source) {
        setSessionSource(options.source);
      }
      if (options && 'profileError' in options) {
        setProfileLoadErrorState(options.profileError ?? null);
      }
      if (options && 'isFallback' in options) {
        setIsProfileFallback(Boolean(options.isFallback));
      }
    },
    []
  );

  const updateAuthenticatedUser = useCallback(
    (patch: Partial<Pick<Profile, 'display_name' | 'username' | 'bio' | 'avatar_url'>>) => {
      setCurrentUser((prev) => (prev ? { ...prev, ...patch } : prev));
    },
    []
  );

  const setProfileLoadError = useCallback((message: string | null, isFallback = false) => {
    setProfileLoadErrorState(message);
    setIsProfileFallback(isFallback);
  }, []);

  const clearProfileError = useCallback(() => {
    setProfileLoadErrorState(null);
  }, []);

  const clearAuthenticatedUser = useCallback(() => {
    setCurrentUser(null);
    setSessionEmail(null);
    setSessionSource(null);
    setProfileLoadErrorState(null);
    setIsProfileFallback(false);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      currentUser,
      currentUserId: currentUser?.id ?? null,
      sessionEmail,
      sessionSource,
      profileLoadError,
      isProfileFallback,
      setAuthenticatedUser,
      updateAuthenticatedUser,
      setProfileLoadError,
      clearProfileError,
      clearAuthenticatedUser,
    }),
    [
      currentUser,
      sessionEmail,
      sessionSource,
      profileLoadError,
      isProfileFallback,
      setAuthenticatedUser,
      updateAuthenticatedUser,
      setProfileLoadError,
      clearProfileError,
      clearAuthenticatedUser,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
