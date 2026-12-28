import { loadOptionalApiKeys, type OptionalApiKeys } from './apiKeysStorage';

export type UserPlan = 'free' | 'byok' | 'pro';

export type CheckoutPlanKey = 'pass7' | 'monthly' | 'annual';
export type PaymentRail = 'naboopay' | 'intl';
export type LicensePlanName = CheckoutPlanKey | 'pro';

/**
 * URL HTTPS optionnelle de votre relais serveur sécurisé NabooPay.
 * Votre backend appelle POST https://api.naboopay.com (API v2, scope checkout) avec la clé secrète
 * côté serveur uniquement, recalcule le montant selon planId/currency et renvoie { checkoutUrl }.
 * Ne stockez et n'exposez JAMAIS votre clé API NabooPay côté navigateur.
 */
export const NABOOPAY_CHECKOUT_ENDPOINT = 'https://studio-video-backend.onrender.com/api/naboopay/checkout';

export const PAYMENT_TIMEOUT_MS = 60_000;

/**
 * URL HTTPS optionnelle du backend qui vérifie une clé de licence SV10-...
 * Reçoit POST { key: string } et renvoie { active: boolean, plan?: string, expiresAt?: string | null }.
 * Si vide (''), la validation locale de démonstration est conservée.
 */
export const LICENSE_VERIFY_ENDPOINT = 'https://studio-video-backend.onrender.com/api/license/verify';

export const LICENSE_VERIFY_TIMEOUT_MS = 15_000;

/**
 * URLs de paiement hébergées internationales optionnelles (Paddle / Polar en USD ou EUR).
 * Utilisées en option secondaire si renseignées. Aucune clé secrète côté client.
 */
export const CHECKOUT_URLS_INTL: Record<CheckoutPlanKey, string> = {
  pass7: '', // 1.50 USD / EUR
  monthly: '', // 4 USD / EUR
  annual: '', // 32 USD / EUR
};

/**
 * Liens légaux internationaux modifiables en un seul endroit.
 */
export const LEGAL_LINKS = {
  termsUrl: 'https://example.com/terms',
  privacyUrl: 'https://example.com/privacy',
  supportUrl: 'mailto:support@example.com',
} as const;

export const FREE_MAX_DURATION_MINUTES = 3;
export const FREE_MONTHLY_MAX_MINUTES = 3;
export const PRO_MONTHLY_PRICE_USD = 4;

export type PricingTierId = 'pass7d' | 'monthly' | 'annual';

export interface PricingTier {
  id: PricingTierId;
  checkoutKey: CheckoutPlanKey;
  recommended?: boolean;
  prices: {
    XOF: number;
    USD: number;
    EUR: number;
  };
}

export const PRICING_TIERS: ReadonlyArray<PricingTier> = [
  {
    id: 'pass7d',
    checkoutKey: 'pass7',
    prices: { XOF: 750, USD: 1.5, EUR: 1.5 },
  },
  {
    id: 'monthly',
    checkoutKey: 'monthly',
    recommended: true,
    prices: { XOF: 2500, USD: 4, EUR: 4 },
  },
  {
    id: 'annual',
    checkoutKey: 'annual',
    prices: { XOF: 20000, USD: 32, EUR: 32 },
  },
];

/**
 * Valide une URL externe et n'autorise strictement que le schéma HTTPS sans identifiants intégrés.
 */
export function getSafeHttpsUrl(rawUrl: string): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function getCheckoutPlanKey(tierId: PricingTierId): CheckoutPlanKey {
  if (tierId === 'pass7d') return 'pass7';
  if (tierId === 'monthly') return 'monthly';
  return 'annual';
}

export function getIntlCheckoutUrl(tierId: PricingTierId): string | null {
  const key = getCheckoutPlanKey(tierId);
  return getSafeHttpsUrl(CHECKOUT_URLS_INTL[key]);
}

export type CheckoutCurrency = 'XOF' | 'USD' | 'EUR';

export type NabooPayErrorCode =
  | 'not_configured'
  | 'invalid_endpoint'
  | 'timeout'
  | 'network'
  | 'invalid_response';

export interface NabooPayCheckoutResult {
  ok: boolean;
  checkoutUrl?: string;
  errorCode?: NabooPayErrorCode;
}

/**
 * Demande une session de paiement NabooPay (Wave, Orange Money) au relais serveur.
 * Envoie uniquement { planId } en POST avec un délai max de 60 s (réveil Render).
 * Le serveur applique les montants officiels et appelle NabooPay avec sa clé privée.
 */
export async function createNabooPayCheckout(
  params: { planId: CheckoutPlanKey },
  endpointOverride?: string
): Promise<NabooPayCheckoutResult> {
  const rawEndpoint = (endpointOverride ?? NABOOPAY_CHECKOUT_ENDPOINT).trim();
  if (!rawEndpoint) {
    return { ok: false, errorCode: 'not_configured' };
  }

  const safeEndpoint = getSafeHttpsUrl(rawEndpoint);
  if (!safeEndpoint) {
    return { ok: false, errorCode: 'invalid_endpoint' };
  }

  const tier = PRICING_TIERS.find((t) => t.checkoutKey === params.planId);
  if (!tier) {
    return { ok: false, errorCode: 'invalid_response' };
  }

  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), PAYMENT_TIMEOUT_MS);

  try {
    const response = await fetch(safeEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ planId: params.planId }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return { ok: false, errorCode: 'network' };
    }

    const data = (await response.json()) as { checkoutUrl?: unknown };
    const safeCheckoutUrl =
      data && typeof data.checkoutUrl === 'string' ? getSafeHttpsUrl(data.checkoutUrl) : null;

    if (!safeCheckoutUrl) {
      return { ok: false, errorCode: 'invalid_response' };
    }

    return { ok: true, checkoutUrl: safeCheckoutUrl };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { ok: false, errorCode: 'timeout' };
    }
    return { ok: false, errorCode: 'network' };
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}

const LICENSE_STORAGE_KEY = 'studio_video_10plus_pro_license_v1';
const MONTHLY_USAGE_KEY_PREFIX = 'studio_video_10plus_usage_';

export interface MonthlyUsage {
  month: string;
  minutesUsed: number;
  projectCount: number;
}

export interface StoredLicense {
  key: string;
  activatedAt: string;
  plan?: LicensePlanName;
  expiresAt?: string | null;
  source?: 'local' | 'remote';
}

const ALLOWED_LICENSE_PLANS: ReadonlySet<string> = new Set(['pass7', 'monthly', 'annual', 'pro']);

function normalizeLicensePlan(value: unknown): LicensePlanName {
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase();
    if (lower === 'pass7d') return 'pass7';
    if (ALLOWED_LICENSE_PLANS.has(lower)) return lower as LicensePlanName;
  }
  return 'pro';
}

function parseValidIsoExpiry(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const timestamp = Date.parse(trimmed);
  if (!Number.isFinite(timestamp)) return null;
  return new Date(timestamp).toISOString();
}

export function isLicenseExpired(expiresAt: string | null | undefined, nowMs: number = Date.now()): boolean {
  if (!expiresAt) return false;
  const timestamp = Date.parse(expiresAt);
  if (!Number.isFinite(timestamp)) return false;
  return timestamp <= nowMs;
}

export function getCurrentMonthKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

function getSafeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }
    return window.localStorage;
  } catch {
    return null;
  }
}

export function getMonthlyUsage(monthKey: string = getCurrentMonthKey()): MonthlyUsage {
  try {
    const storage = getSafeStorage();
    if (!storage) {
      return { month: monthKey, minutesUsed: 0, projectCount: 0 };
    }
    const raw = storage.getItem(`${MONTHLY_USAGE_KEY_PREFIX}${monthKey}`);
    if (!raw) {
      return { month: monthKey, minutesUsed: 0, projectCount: 0 };
    }
    const rawParsed: unknown = JSON.parse(raw);
    if (!rawParsed || typeof rawParsed !== 'object' || Array.isArray(rawParsed)) {
      return { month: monthKey, minutesUsed: 0, projectCount: 0 };
    }
    const parsed = rawParsed as Partial<MonthlyUsage>;
    const minutesUsed =
      typeof parsed.minutesUsed === 'number' && Number.isFinite(parsed.minutesUsed) && parsed.minutesUsed >= 0
        ? Math.round(parsed.minutesUsed * 100) / 100
        : 0;
    const projectCount =
      typeof parsed.projectCount === 'number' && Number.isFinite(parsed.projectCount) && parsed.projectCount >= 0
        ? Math.floor(parsed.projectCount)
        : 0;
    return { month: monthKey, minutesUsed, projectCount };
  } catch {
    return { month: monthKey, minutesUsed: 0, projectCount: 0 };
  }
}

export function getFreeMinutesRemaining(monthKey: string = getCurrentMonthKey()): number {
  const { minutesUsed } = getMonthlyUsage(monthKey);
  return Math.max(0, Math.round((FREE_MONTHLY_MAX_MINUTES - minutesUsed) * 100) / 100);
}

export function formatRemainingMinutesLabel(remainingMinutes: number): string {
  const clean = Math.max(0, Math.round(remainingMinutes * 10) / 10);
  const formatted = Number.isInteger(clean) ? String(clean) : String(clean).replace('.', ',');
  return clean > 1
    ? `${formatted} min restantes ce mois-ci`
    : `${formatted} min restante ce mois-ci`;
}

export function recordGeneratedProjectUsage(
  durationMinutes: number,
  monthKey: string = getCurrentMonthKey()
): MonthlyUsage {
  const safeDuration =
    typeof durationMinutes === 'number' && Number.isFinite(durationMinutes) && durationMinutes > 0
      ? Math.round(durationMinutes * 100) / 100
      : 0;
  const current = getMonthlyUsage(monthKey);
  const next: MonthlyUsage = {
    month: monthKey,
    minutesUsed: Math.round((current.minutesUsed + safeDuration) * 100) / 100,
    projectCount: current.projectCount + 1,
  };
  try {
    const storage = getSafeStorage();
    storage?.setItem(
      `${MONTHLY_USAGE_KEY_PREFIX}${monthKey}`,
      JSON.stringify({ minutesUsed: next.minutesUsed, projectCount: next.projectCount })
    );
  } catch {
    // ignore storage errors
  }
  return next;
}

export function loadStoredLicense(): StoredLicense | null {
  try {
    const storage = getSafeStorage();
    if (!storage) return null;
    const raw = storage.getItem(LICENSE_STORAGE_KEY);
    if (!raw) return null;
    const rawParsed: unknown = JSON.parse(raw);
    if (!rawParsed || typeof rawParsed !== 'object' || Array.isArray(rawParsed)) {
      return null;
    }
    const parsed = rawParsed as Partial<StoredLicense>;
    if (typeof parsed.key !== 'string' || parsed.key.trim().length < 8) {
      return null;
    }
    const expiresAt = parseValidIsoExpiry(parsed.expiresAt);
    if (isLicenseExpired(expiresAt)) {
      storage.removeItem(LICENSE_STORAGE_KEY);
      return null;
    }
    return {
      key: parsed.key.trim(),
      activatedAt: typeof parsed.activatedAt === 'string' ? parsed.activatedAt : '',
      plan: parsed.plan ? normalizeLicensePlan(parsed.plan) : 'pro',
      expiresAt,
      source: parsed.source === 'remote' ? 'remote' : 'local',
    };
  } catch {
    return null;
  }
}

export type LicenseActivationErrorCode =
  | 'empty'
  | 'invalid'
  | 'expired'
  | 'timeout'
  | 'network'
  | 'invalid_endpoint';

export interface LicenseActivationResult {
  ok: boolean;
  normalizedKey?: string;
  plan?: LicensePlanName;
  expiresAt?: string | null;
  source?: 'local' | 'remote';
  errorCode?: LicenseActivationErrorCode;
}

function saveStoredLicense(payload: StoredLicense): boolean {
  try {
    const storage = getSafeStorage();
    if (!storage) return false;
    storage.setItem(LICENSE_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/**
 * Validation locale temporaire de démonstration (utilisée uniquement si LICENSE_VERIFY_ENDPOINT est vide).
 * Accepte les clés au format SV10-PRO-... (minimum 12 caractères).
 */
export function activateLicenseKey(rawKey: string): LicenseActivationResult {
  const cleaned = rawKey.trim().toUpperCase();
  if (!cleaned) {
    return { ok: false, errorCode: 'empty' };
  }
  if (cleaned.length > 128 || !/^SV10-PRO-[A-Z0-9-]{4,}$/.test(cleaned)) {
    return { ok: false, errorCode: 'invalid' };
  }
  const saved = saveStoredLicense({
    key: cleaned,
    activatedAt: new Date().toISOString(),
    plan: 'pro',
    expiresAt: null,
    source: 'local',
  });
  if (!saved) {
    return { ok: false, errorCode: 'network' };
  }
  return {
    ok: true,
    normalizedKey: cleaned,
    plan: 'pro',
    expiresAt: null,
    source: 'local',
  };
}

/**
 * Vérifie et active une clé de licence :
 * - Si LICENSE_VERIFY_ENDPOINT est configuré (URL HTTPS), envoie un POST { key } avec délai max de 15 s
 *   et débloque le plan renvoyé jusqu'à expiresAt lorsque active === true.
 * - Sinon, utilise la validation locale de démonstration activateLicenseKey().
 */
export async function verifyAndActivateLicense(
  rawKey: string,
  endpointOverride?: string
): Promise<LicenseActivationResult> {
  const cleaned = rawKey.trim();
  if (!cleaned) {
    return { ok: false, errorCode: 'empty' };
  }
  if (cleaned.length > 128) {
    return { ok: false, errorCode: 'invalid' };
  }

  const rawEndpoint = (endpointOverride ?? LICENSE_VERIFY_ENDPOINT).trim();
  if (!rawEndpoint) {
    return activateLicenseKey(cleaned);
  }

  const safeEndpoint = getSafeHttpsUrl(rawEndpoint);
  if (!safeEndpoint) {
    return { ok: false, errorCode: 'invalid_endpoint' };
  }

  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), LICENSE_VERIFY_TIMEOUT_MS);

  try {
    const response = await fetch(safeEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ key: cleaned }),
      signal: controller.signal,
    });

    if (!response.ok) {
      if (response.status === 400 || response.status === 401 || response.status === 403 || response.status === 404) {
        return { ok: false, errorCode: 'invalid' };
      }
      return { ok: false, errorCode: 'network' };
    }

    const data = (await response.json()) as {
      active?: unknown;
      plan?: unknown;
      expiresAt?: unknown;
    };

    if (!data || data.active !== true) {
      return { ok: false, errorCode: 'invalid' };
    }

    const expiresAt = parseValidIsoExpiry(data.expiresAt);
    if (isLicenseExpired(expiresAt)) {
      return { ok: false, errorCode: 'expired' };
    }

    const plan = normalizeLicensePlan(data.plan);
    const normalizedKey = cleaned.toUpperCase();
    const saved = saveStoredLicense({
      key: normalizedKey,
      activatedAt: new Date().toISOString(),
      plan,
      expiresAt,
      source: 'remote',
    });

    if (!saved) {
      return { ok: false, errorCode: 'network' };
    }

    return {
      ok: true,
      normalizedKey,
      plan,
      expiresAt,
      source: 'remote',
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { ok: false, errorCode: 'timeout' };
    }
    return { ok: false, errorCode: 'network' };
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}

export function deactivateProLicense(): void {
  try {
    const storage = getSafeStorage();
    storage?.removeItem(LICENSE_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Détermine le plan actif de l'utilisateur.
 * À terme : remplacer la lecture locale par une session/API backend vérifiée.
 */
export function getUserPlan(keysOverride?: OptionalApiKeys): UserPlan {
  if (loadStoredLicense()) {
    return 'pro';
  }
  const keys = keysOverride ?? loadOptionalApiKeys();
  if (keys.gemini && keys.gemini.trim().length >= 20) {
    return 'byok';
  }
  return 'free';
}

export interface DurationCheckResult {
  allowed: boolean;
  maxAllowedMinutes: number;
  minutesUsed: number;
  remainingMinutes: number;
  reason?: 'per_project_limit' | 'monthly_quota_exceeded';
}

/**
 * Vérifie si la durée demandée respecte à la fois le plafond par projet et le budget mensuel cumulé (3 min / mois en plan Gratuit).
 */
export function canUseDuration(
  durationMinutes: number,
  plan: UserPlan = getUserPlan(),
  monthKey: string = getCurrentMonthKey()
): DurationCheckResult {
  const usage = getMonthlyUsage(monthKey);
  if (plan === 'pro' || plan === 'byok') {
    return {
      allowed: true,
      maxAllowedMinutes: 240,
      minutesUsed: usage.minutesUsed,
      remainingMinutes: Number.POSITIVE_INFINITY,
    };
  }
  const remainingMinutes = Math.max(
    0,
    Math.round((FREE_MONTHLY_MAX_MINUTES - usage.minutesUsed) * 100) / 100
  );
  if (durationMinutes > FREE_MAX_DURATION_MINUTES) {
    return {
      allowed: false,
      maxAllowedMinutes: FREE_MAX_DURATION_MINUTES,
      minutesUsed: usage.minutesUsed,
      remainingMinutes,
      reason: 'per_project_limit',
    };
  }
  if (usage.minutesUsed + durationMinutes > FREE_MONTHLY_MAX_MINUTES) {
    return {
      allowed: false,
      maxAllowedMinutes: FREE_MAX_DURATION_MINUTES,
      minutesUsed: usage.minutesUsed,
      remainingMinutes,
      reason: 'monthly_quota_exceeded',
    };
  }
  return {
    allowed: true,
    maxAllowedMinutes: FREE_MAX_DURATION_MINUTES,
    minutesUsed: usage.minutesUsed,
    remainingMinutes,
  };
}

/**
 * Vérifie si la traduction de projet (sans régénérer les scènes) est autorisée.
 */
export function canTranslateProject(plan: UserPlan = getUserPlan()): boolean {
  return plan === 'pro' || plan === 'byok';
}

/**
 * Réserve la continuité narrative (réutilisation des fiches personnages, création de suite / Partie 2, fusion de projets) aux plans Pro et BYOK.
 */
export function canUseContinuity(plan: UserPlan = getUserPlan()): boolean {
  return plan === 'pro' || plan === 'byok';
}

/**
 * Réserve les exports continus (.srt, pack complet .txt, script .txt et bouton Tout copier) aux plans Pass 7 jours / Pro / BYOK.
 * La lecture à l'écran et la copie scène par scène restent gratuites.
 */
export function canExportContinuous(plan: UserPlan = getUserPlan()): boolean {
  return plan === 'pro' || plan === 'byok';
}
