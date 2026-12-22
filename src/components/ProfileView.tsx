import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Camera,
  Check,
  LogOut,
  Pencil,
  X,
} from 'lucide-react';
import { compressImageFile, isSafeImageUrl } from '../lib/media';
import { isSupabaseConfigured } from '../lib/supabaseClient';
import { PaymentRecord, Post, Profile } from '../types/social';
import { Avatar } from './Avatar';
import { PaymentPanel } from './PaymentPanel';
import { PostCard } from './PostCard';
import { PWAInstallButton } from './PWAInstallButton';

interface ProfileViewProps {
  currentUser: Profile | null;
  ownPosts: Post[];
  bookmarkedPosts: Post[];
  payments: PaymentRecord[];
  followerCount: number;
  followingCount: number;
  getPostProps: (post: Post) => Omit<
    React.ComponentProps<typeof PostCard>,
    'post'
  > | null;
  onSignIn: (email: string, password: string) => Promise<string | undefined>;
  onSignUp: (params: {
    email: string;
    password: string;
    displayName: string;
    username: string;
  }) => Promise<{ error?: string; notice?: string }>;
  onQuickDemoSignIn: () => void;
  onSignOut: () => Promise<void>;
  onUpdateProfile: (
    updates: Pick<Profile, 'display_name' | 'username' | 'bio' | 'avatar_url'>
  ) => Promise<void>;
  onInitiatePayment: (params: {
    purpose: string;
    amount: number;
  }) => Promise<PaymentRecord>;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  currentUser,
  ownPosts,
  bookmarkedPosts,
  payments,
  followerCount,
  followingCount,
  getPostProps,
  onSignIn,
  onSignUp,
  onQuickDemoSignIn,
  onSignOut,
  onUpdateProfile,
  onInitiatePayment,
}) => {
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [profileTab, setProfileTab] = useState<'posts' | 'bookmarks'>('posts');
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editAvatarUrl, setEditAvatarUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (currentUser) {
      setEditName(currentUser.display_name);
      setEditUsername(currentUser.username);
      setEditBio(currentUser.bio);
      setEditAvatarUrl(currentUser.avatar_url);
    }
  }, [currentUser]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthNotice(null);
    setAuthLoading(true);
    try {
      if (authMode === 'login') {
        const err = await onSignIn(email, password);
        if (err) setAuthError(err);
      } else {
        const res = await onSignUp({
          email,
          password,
          displayName: isSupabaseConfigured ? username : displayName,
          username,
        });
        if (res.error) setAuthError(res.error);
        if (res.notice) setAuthNotice(res.notice);
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setEditError(null);
    try {
      const compressed = await compressImageFile(file, {
        maxDimension: 400,
        quality: 0.78,
      });
      setEditAvatarUrl(compressed.dataUrl);
    } catch (err) {
      setEditError(
        err instanceof Error ? err.message : "Impossible de traiter cette photo."
      );
    } finally {
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditError(null);
    setSaveMessage(null);
    const cleanUsername = editUsername.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    const cleanName = isSupabaseConfigured ? cleanUsername : editName.trim();
    if (!isSupabaseConfigured && cleanName.length < 2) {
      setEditError('Le nom affiché doit contenir au moins 2 caractères.');
      return;
    }
    if (cleanUsername.length < 2) {
      setEditError("Le nom d'utilisateur doit contenir au moins 2 lettres ou chiffres.");
      return;
    }
    if (editAvatarUrl.trim() && !isSafeImageUrl(editAvatarUrl)) {
      setEditError("Utilisez une URL https:// valide ou importez une photo.");
      return;
    }

    setSaving(true);
    try {
      await onUpdateProfile({
        display_name: cleanName,
        username: cleanUsername,
        bio: editBio.trim(),
        avatar_url: editAvatarUrl.trim(),
      });
      setEditing(false);
      setSaveMessage('Profil mis à jour.');
      window.setTimeout(() => setSaveMessage(null), 2500);
    } catch (err) {
      setEditError(
        err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.'
      );
    } finally {
      setSaving(false);
    }
  };

  // Écran Connexion / Inscription
  if (!currentUser) {
    return (
      <div className="space-y-4">
        <div className="bg-white px-5 py-6 sm:rounded-2xl sm:border sm:border-slate-200/80 sm:px-6">
          <h2 className="font-display text-2xl font-bold text-slate-900">
            {authMode === 'login' ? 'Bon retour sur AgoraSocial' : 'Rejoindre AgoraSocial'}
          </h2>
          <p className="mt-1.5 text-sm text-slate-500">
            {authMode === 'login'
              ? 'Connectez-vous pour publier, aimer, commenter et retrouver vos abonnements.'
              : 'Rejoignez la communauté pour partager vos idées, photos et discussions du quotidien.'}
          </p>

          <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setAuthError(null);
              }}
              className={`min-h-[42px] rounded-lg text-sm font-semibold transition-colors ${
                authMode === 'login'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Connexion
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('signup');
                setAuthError(null);
              }}
              className={`min-h-[42px] rounded-lg text-sm font-semibold transition-colors ${
                authMode === 'signup'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Inscription
            </button>
          </div>

          <form onSubmit={handleAuthSubmit} className="mt-5 space-y-4">
            {authMode === 'signup' && (
              <>
                {!isSupabaseConfigured && (
                  <div>
                    <label htmlFor="auth-name" className="block text-xs font-semibold text-slate-700">
                      Nom affiché
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Ex. Thomas Martin"
                      className="mt-1.5 min-h-[46px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                    />
                  </div>
                )}
                <div>
                  <label htmlFor="auth-username" className="block text-xs font-semibold text-slate-700">
                    Nom d&apos;utilisateur
                  </label>
                  <input
                    id="auth-username"
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Ex. thomas_m"
                    className="mt-1.5 min-h-[46px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                  />
                </div>
              </>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-semibold text-slate-700">
                Adresse e-mail
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="vous@exemple.fr"
                className="mt-1.5 min-h-[46px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-xs font-semibold text-slate-700">
                Mot de passe
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="mt-1.5 min-h-[46px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            {authError && (
              <p className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700" role="alert">
                {authError}
              </p>
            )}
            {authNotice && (
              <p className="rounded-xl bg-blue-50 px-3.5 py-2.5 text-xs font-medium text-blue-800" role="status">
                {authNotice}
              </p>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="min-h-[48px] w-full rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
            >
              {authLoading
                ? 'Patientez...'
                : authMode === 'login'
                ? 'Se connecter'
                : 'Créer mon compte'}
            </button>
          </form>

          {!isSupabaseConfigured && (
            <div className="mt-5 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={onQuickDemoSignIn}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100"
              >
                Continuer avec le compte démo (Camille Laurent)
              </button>
              <p className="mt-2.5 text-center text-[11px] leading-relaxed text-slate-500">
                Mode démo local actif. Renseignez <code className="font-mono">VITE_SUPABASE_URL</code> et <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> pour connecter votre base Supabase.
              </p>
            </div>
          )}
        </div>
      </div>
    );
  }

  const displayedPosts = profileTab === 'posts' ? ownPosts : bookmarkedPosts;

  return (
    <div className="space-y-5 pb-8">
      {/* Carte profil */}
      <section className="bg-white px-4 py-5 sm:rounded-2xl sm:border sm:border-slate-200/80 sm:px-6 sm:py-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <Avatar
              name={currentUser.display_name}
              src={currentUser.avatar_url}
              size="xl"
            />
            <div className="min-w-0">
              <h2 className="font-display text-xl font-bold text-slate-900 sm:text-2xl">
                {currentUser.display_name}
              </h2>
              <p className="text-sm text-slate-500">@{currentUser.username}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            title="Déconnexion"
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">Déconnexion</span>
          </button>
        </div>

        {currentUser.bio && (
          <p className="mt-4 text-sm leading-relaxed text-slate-700">{currentUser.bio}</p>
        )}

        {/* Compteurs */}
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
            <span className="tabular-nums font-bold text-slate-900">{ownPosts.length}</span>{' '}
            <span className="text-slate-500">publications</span>
          </div>
        </div>

        {saveMessage && (
          <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
            <Check className="h-4 w-4" />
            {saveMessage}
          </p>
        )}

        {/* Actions */}
        {!editing ? (
          <div className="mt-4 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
            >
              <Pencil className="h-4 w-4" />
              <span>Modifier le profil</span>
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 sm:hidden whitespace-nowrap"
            >
              <LogOut className="h-4 w-4" />
              <span>Déconnexion</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleSaveProfile} className="mt-5 space-y-4 border-t border-slate-100 pt-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900">
                Modifier mon profil
              </h3>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
                aria-label="Fermer l'édition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className={isSupabaseConfigured ? 'grid grid-cols-1 gap-3.5' : 'grid grid-cols-1 gap-3.5 sm:grid-cols-2'}>
              {!isSupabaseConfigured && (
                <div>
                  <label htmlFor="edit-name" className="block text-xs font-semibold text-slate-700">
                    Nom affiché
                  </label>
                  <input
                    id="edit-name"
                    type="text"
                    maxLength={60}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                  />
                </div>
              )}
              <div>
                <label htmlFor="edit-username" className="block text-xs font-semibold text-slate-700">
                  Nom d&apos;utilisateur
                </label>
                <input
                  id="edit-username"
                  type="text"
                  maxLength={32}
                  value={editUsername}
                  onChange={(e) => setEditUsername(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="edit-bio" className="block text-xs font-semibold text-slate-700">
                Biographie
              </label>
              <textarea
                id="edit-bio"
                rows={3}
                maxLength={280}
                value={editBio}
                onChange={(e) => setEditBio(e.target.value)}
                placeholder="Quelques lignes sur vous..."
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="edit-avatar" className="block text-xs font-semibold text-slate-700">
                  Photo de profil (URL ou image compressée)
                </label>
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>Importer</span>
                </button>
              </div>
              <input
                id="edit-avatar"
                type="url"
                value={editAvatarUrl.startsWith('data:') ? '' : editAvatarUrl}
                onChange={(e) => setEditAvatarUrl(e.target.value)}
                placeholder={
                  editAvatarUrl.startsWith('data:')
                    ? 'Image locale compressée prête'
                    : 'https://exemple.fr/photo.jpg'
                }
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            {editError && (
              <p className="rounded-xl bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700" role="alert">
                {editError}
              </p>
            )}

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] flex-1 rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {saving ? 'Enregistrement...' : 'Enregistrer'}
              </button>
            </div>
          </form>
        )}

        <div className="mt-4">
          <PWAInstallButton />
        </div>
      </section>

      {/* Section Soutenir / Paiement */}
      <section className="bg-white px-4 py-5 sm:rounded-2xl sm:border sm:border-slate-200/80 sm:px-6 sm:py-6">
        <h3 className="font-display text-lg font-bold text-slate-900">
          Soutenir / Paiement
        </h3>
        <p className="mt-1 text-sm text-slate-500">
          Soutenez AgoraSocial par Wave ou Orange Money via NabooPay.
        </p>
        <div className="mt-4">
          <PaymentPanel
            payments={payments}
            defaultPurpose="Soutien AgoraSocial"
            onInitiatePayment={onInitiatePayment}
          />
        </div>
      </section>

      {/* Onglets Mes publications / Favoris */}
      <div className="flex border-b border-slate-200 bg-white sm:rounded-t-2xl sm:border sm:border-slate-200/80">
        <button
          type="button"
          onClick={() => setProfileTab('posts')}
          className={`flex min-h-[48px] flex-1 items-center justify-center gap-2 border-b-2 text-sm font-semibold transition-colors ${
            profileTab === 'posts'
              ? 'border-blue-700 text-blue-700'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <span>Mes publications</span>
          <span className="tabular-nums text-xs">{ownPosts.length}</span>
        </button>
        <button
          type="button"
          onClick={() => setProfileTab('bookmarks')}
          className={`flex min-h-[48px] flex-1 items-center justify-center gap-2 border-b-2 text-sm font-semibold transition-colors ${
            profileTab === 'bookmarks'
              ? 'border-blue-700 text-blue-700'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <Bookmark className="h-4 w-4" />
          <span>Favoris</span>
          <span className="tabular-nums text-xs">{bookmarkedPosts.length}</span>
        </button>
      </div>

      {displayedPosts.length === 0 ? (
        <div className="bg-white px-5 py-10 text-center sm:rounded-2xl sm:border sm:border-slate-200/80">
          <p className="text-sm text-slate-500">
            {profileTab === 'posts'
              ? "Vous n'avez encore rien publié."
              : 'Aucune publication enregistrée en favori.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3 sm:space-y-4">
          {displayedPosts.map((post) => {
            const props = getPostProps(post);
            if (!props) return null;
            return <PostCard key={post.id} post={post} {...props} />;
          })}
        </div>
      )}
    </div>
  );
};
