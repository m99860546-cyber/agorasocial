import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  LogIn,
  UserPlus,
  X,
} from 'lucide-react';
import { LocalAccount, Profile } from '../types/social';
import { generateSalt, hashPasswordLocal } from '../lib/agoraStore';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export type AuthMode = 'login' | 'register';

export interface LoginSuccessPayload {
  profileId: string;
  source: 'local' | 'supabase';
  isSignUp?: boolean;
  account?: LocalAccount;
  email?: string | null;
  metadata?: Record<string, unknown>;
}

interface AuthModalProps {
  open: boolean;
  initialMode?: AuthMode;
  reasonMessage?: string | null;
  accounts: LocalAccount[];
  profiles: Profile[];
  onClose: () => void;
  onLoginSuccess: (payload: LoginSuccessPayload) => boolean;
  onRegisterSuccess: (payload: { account: LocalAccount; profile: Profile }) => boolean;
}

const USERNAME_RE = /^[a-zA-Z0-9._-]{3,24}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'E-mail ou mot de passe incorrect.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Votre adresse e-mail n’est pas encore confirmée. Ouvrez le lien reçu par e-mail.';
  }
  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return 'Cette adresse e-mail est déjà associée à un compte. Passez sur « Connexion ».';
  }
  if (lower.includes('password should be at least')) {
    return 'Le mot de passe doit contenir au moins 6 caractères.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Trop de tentatives. Patientez quelques instants avant de réessayer.';
  }
  return message || 'Une erreur est survenue lors de l’authentification.';
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  initialMode = 'login',
  reasonMessage,
  accounts,
  profiles,
  onClose,
  onLoginSuccess,
  onRegisterSuccess,
}) => {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  // Connexion
  const [identifier, setIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Inscription
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [registerPassword, setRegisterPassword] = useState('');
  const [bio, setBio] = useState('');

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setError(null);
    setInfoMessage(null);
    setShowPassword(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, initialMode, onClose]);

  if (!open) return null;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    const cleanedId = identifier.trim().toLowerCase().replace(/^@/, '');
    if (!cleanedId) {
      setError(
        isSupabaseConfigured
          ? 'Veuillez saisir votre adresse e-mail.'
          : 'Veuillez saisir votre adresse e-mail ou votre @pseudo.'
      );
      return;
    }
    if (!loginPassword) {
      setError('Veuillez saisir votre mot de passe.');
      return;
    }

    setSubmitting(true);
    try {
      // Mode Supabase Auth principal
      if (isSupabaseConfigured && supabase) {
        if (!EMAIL_RE.test(cleanedId)) {
          setError('Veuillez saisir une adresse e-mail valide pour vous connecter.');
          return;
        }

        const { data, error: authError } = await supabase.auth.signInWithPassword({
          email: cleanedId,
          password: loginPassword,
        });

        if (authError) {
          console.error('[AgoraSocial] Échec signInWithPassword :', authError.message);
          setError(translateAuthError(authError.message));
          return;
        }

        const sessionUser = data?.session?.user ?? data?.user ?? null;
        if (!data?.session || !sessionUser || !sessionUser.id) {
          console.error('[AgoraSocial] Connexion sans session active retournée.');
          setError(
            'Connexion non finalisée : aucune session active n’a été retournée. Vérifiez la confirmation de votre e-mail.'
          );
          return;
        }

        const accepted = onLoginSuccess({
          profileId: sessionUser.id,
          source: 'supabase',
          isSignUp: false,
          email: sessionUser.email ?? cleanedId,
          metadata:
            sessionUser.user_metadata && typeof sessionUser.user_metadata === 'object'
              ? sessionUser.user_metadata
              : undefined,
        });
        if (!accepted) {
          setError('Impossible d’ouvrir votre session pour le moment.');
          return;
        }

        setIdentifier('');
        setLoginPassword('');
        return;
      }

      // Mode démo local de secours si les variables Supabase manquent
      const account = accounts.find(
        (acc) =>
          acc.email.toLowerCase() === cleanedId ||
          acc.username.toLowerCase() === cleanedId
      );
      if (!account) {
        setError(
          accounts.length === 0
            ? 'Aucun compte créé en mode local. Passez sur « Inscription » pour créer le vôtre.'
            : 'Aucun compte trouvé avec cet e-mail ou ce @pseudo.'
        );
        return;
      }

      const candidateHash = await hashPasswordLocal(loginPassword, account.password_salt);
      if (candidateHash !== account.password_hash) {
        setError('Mot de passe incorrect. Veuillez réessayer.');
        return;
      }

      const accepted = onLoginSuccess({
        profileId: account.profile_id,
        source: 'local',
        account,
        email: account.email,
      });
      if (!accepted) {
        setError('Impossible d’ouvrir votre session pour le moment.');
        return;
      }

      setIdentifier('');
      setLoginPassword('');
    } catch (err) {
      console.error('[AgoraSocial] Erreur inattendue lors de la connexion :', err);
      setError('Impossible de vérifier vos identifiants pour le moment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    const cleanedName = displayName.trim();
    const cleanedUsername = username.trim().replace(/^@+/, '');
    const cleanedEmail = email.trim().toLowerCase();
    const cleanedBio = bio.trim();

    if (cleanedName.length < 2) {
      setError('Veuillez indiquer votre nom complet (au moins 2 caractères).');
      return;
    }
    if (!cleanedUsername || /\s/.test(cleanedUsername)) {
      setError('Le @pseudo est obligatoire et ne doit contenir aucun espace.');
      return;
    }
    if (!USERNAME_RE.test(cleanedUsername)) {
      setError(
        'Le @pseudo doit contenir entre 3 et 24 caractères (lettres, chiffres, point, tiret ou underscore).'
      );
      return;
    }
    if (!EMAIL_RE.test(cleanedEmail)) {
      setError('Veuillez saisir une adresse e-mail valide.');
      return;
    }
    if (registerPassword.length < 6) {
      setError('Le mot de passe doit contenir au moins 6 caractères.');
      return;
    }

    setSubmitting(true);
    try {
      // Mode Supabase Auth principal
      if (isSupabaseConfigured && supabase) {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: cleanedEmail,
          password: registerPassword,
          options: {
            data: {
              display_name: cleanedName,
              username: cleanedUsername,
              bio: cleanedBio || 'Nouveau membre sur AgoraSocial.',
            },
          },
        });

        if (signUpError) {
          console.error('[AgoraSocial] Échec signUp Supabase :', signUpError.message);
          setError(translateAuthError(signUpError.message));
          return;
        }

        const sessionUser = data?.session?.user ?? data?.user ?? null;
        if (!sessionUser || !sessionUser.id) {
          setError('Inscription incomplète : aucun utilisateur n’a été retourné.');
          return;
        }

        // Si la confirmation par e-mail est activée dans Supabase, aucune session immédiate n'est créée
        if (!data?.session) {
          setDisplayName('');
          setUsername('');
          setEmail('');
          setRegisterPassword('');
          setBio('');
          setInfoMessage(
            'Compte créé ! Vérifiez votre boîte e-mail pour confirmer votre inscription, puis connectez-vous.'
          );
          return;
        }

        const accepted = onLoginSuccess({
          profileId: sessionUser.id,
          source: 'supabase',
          isSignUp: true,
          email: sessionUser.email ?? cleanedEmail,
          metadata: {
            display_name: cleanedName,
            username: cleanedUsername,
            bio: cleanedBio || 'Nouveau membre sur AgoraSocial.',
            ...(sessionUser.user_metadata && typeof sessionUser.user_metadata === 'object'
              ? sessionUser.user_metadata
              : {}),
          },
        });
        if (!accepted) {
          setError('Impossible d’ouvrir votre session pour le moment.');
          return;
        }

        setDisplayName('');
        setUsername('');
        setEmail('');
        setRegisterPassword('');
        setBio('');
        return;
      }

      // Mode démo local de secours si les variables Supabase manquent
      const usernameTaken =
        profiles.some((p) => p.username.toLowerCase() === cleanedUsername.toLowerCase()) ||
        accounts.some((a) => a.username.toLowerCase() === cleanedUsername.toLowerCase());
      if (usernameTaken) {
        setError(`Le pseudo @${cleanedUsername} est déjà utilisé. Choisissez-en un autre.`);
        return;
      }
      const emailTaken = accounts.some((a) => a.email.toLowerCase() === cleanedEmail);
      if (emailTaken) {
        setError('Cette adresse e-mail est déjà associée à un compte.');
        return;
      }

      const salt = generateSalt();
      const passwordHash = await hashPasswordLocal(registerPassword, salt);
      const now = new Date().toISOString();
      const idStamp = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const profileId = `user-${idStamp}`;

      const profile: Profile = {
        id: profileId,
        username: cleanedUsername,
        display_name: cleanedName,
        bio: cleanedBio || 'Nouveau membre sur AgoraSocial.',
        avatar_url: '',
        created_at: now,
      };

      const account: LocalAccount = {
        id: `acc-${idStamp}`,
        profile_id: profileId,
        email: cleanedEmail,
        username: cleanedUsername,
        password_hash: passwordHash,
        password_salt: salt,
        created_at: now,
      };

      const accepted = onRegisterSuccess({ account, profile });
      if (!accepted) {
        setError('Impossible de créer votre session pour le moment.');
        return;
      }
      setDisplayName('');
      setUsername('');
      setEmail('');
      setRegisterPassword('');
      setBio('');
    } catch (err) {
      console.error('[AgoraSocial] Erreur lors de la création du compte :', err);
      setError('Impossible de créer le compte pour le moment.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Connexion ou création de compte AgoraSocial"
      onClick={onClose}
    >
      <div
        className="animate-sheet-up flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* En-tête */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-700 font-display text-lg font-extrabold text-white">
              A
            </span>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Bienvenue sur AgoraSocial
              </h2>
              <p className="text-xs text-slate-500">
                Posts, Shorts et Vidéos réunis en un seul lieu
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
            aria-label="Continuer sans se connecter"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Onglets Connexion / Inscription */}
        <div className="grid grid-cols-2 border-b border-slate-100 px-5 pt-2">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
              setInfoMessage(null);
            }}
            className={`relative flex min-h-[44px] items-center justify-center gap-1.5 text-sm font-semibold transition-colors ${
              mode === 'login' ? 'text-blue-700' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <LogIn className="h-4 w-4" />
            <span>Connexion</span>
            {mode === 'login' && (
              <span className="absolute bottom-0 left-3 right-3 h-0.5 rounded-full bg-blue-700" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
              setInfoMessage(null);
            }}
            className={`relative flex min-h-[44px] items-center justify-center gap-1.5 text-sm font-semibold transition-colors ${
              mode === 'register' ? 'text-blue-700' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <UserPlus className="h-4 w-4" />
            <span>Inscription</span>
            {mode === 'register' && (
              <span className="absolute bottom-0 left-3 right-3 h-0.5 rounded-full bg-blue-700" />
            )}
          </button>
        </div>

        {/* Formulaire */}
        <div className="overflow-y-auto px-5 py-4 pb-6 pb-safe">
          {reasonMessage && (
            <p className="mb-3 rounded-xl bg-blue-50 px-3.5 py-2.5 text-xs font-medium text-blue-900">
              {reasonMessage}
            </p>
          )}

          {infoMessage && (
            <div
              role="status"
              className="mb-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>{infoMessage}</span>
            </div>
          )}

          {mode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-3.5" noValidate>
              <div>
                <label
                  htmlFor="login-identifier"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {isSupabaseConfigured ? 'Adresse e-mail' : 'E-mail ou @pseudo'}
                </label>
                <input
                  id="login-identifier"
                  type={isSupabaseConfigured ? 'email' : 'text'}
                  autoComplete={isSupabaseConfigured ? 'email' : 'username'}
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={
                    isSupabaseConfigured
                      ? 'ex. camille@exemple.fr'
                      : 'ex. camille@exemple.fr ou @camille'
                  }
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Mot de passe
                </label>
                <div className="relative mt-1">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Votre mot de passe"
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white pl-3.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
                >
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 text-sm font-bold text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Se connecter</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-3" noValidate>
              <div>
                <label
                  htmlFor="reg-name"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Nom complet
                </label>
                <input
                  id="reg-name"
                  type="text"
                  autoComplete="name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="ex. Thomas Martin"
                  maxLength={50}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <div>
                <label
                  htmlFor="reg-username"
                  className="block text-xs font-semibold text-slate-700"
                >
                  @pseudo (sans espaces)
                </label>
                <div className="relative mt-1">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">
                    @
                  </span>
                  <input
                    id="reg-username"
                    type="text"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value.replace(/^@+/, ''))}
                    placeholder="thomas_m"
                    maxLength={24}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="reg-email"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Adresse e-mail
                </label>
                <input
                  id="reg-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="thomas@exemple.fr"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <div>
                <label
                  htmlFor="reg-password"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Mot de passe (6 caractères minimum)
                </label>
                <div className="relative mt-1">
                  <input
                    id="reg-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={registerPassword}
                    onChange={(e) => setRegisterPassword(e.target.value)}
                    placeholder="••••••••"
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white pl-3.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="reg-bio"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Bio (facultative)
                </label>
                <textarea
                  id="reg-bio"
                  rows={2}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Parlez brièvement de vos centres d'intérêt..."
                  maxLength={220}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
                >
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 text-sm font-bold text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Créer mon compte</span>
              </button>
            </form>
          )}

          <p className="mt-4 text-center text-[11px] leading-relaxed text-slate-500">
            {isSupabaseConfigured
              ? 'Connexion sécurisée via Supabase Auth. Votre profil et vos publications sont partagés sur tous vos appareils.'
              : 'Mode secours local : ajoutez VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY pour synchroniser les comptes entre appareils.'}
          </p>

          <button
            type="button"
            onClick={onClose}
            className="mt-2 min-h-[40px] w-full rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
          >
            Parcourir les fils sans compte
          </button>
        </div>
      </div>
    </div>
  );
};
