import React, { useState } from 'react';
import {
  AlertTriangle,
  CreditCard,
  Crown,
  ExternalLink,
  KeyRound,
  Loader2,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { CURRENCY_OPTIONS, formatExactPrice, type CurrencyCode } from '../lib/i18n';
import {
  PRICING_TIERS,
  createNabooPayCheckout,
  deactivateProLicense,
  getIntlCheckoutUrl,
  loadStoredLicense,
  verifyAndActivateLicense,
  type LicenseActivationErrorCode,
  type LicensePlanName,
  type NabooPayErrorCode,
  type PricingTier,
  type UserPlan,
} from '../lib/planService';

interface UpgradeModalProps {
  open: boolean;
  onClose: () => void;
  userPlan: UserPlan;
  quotaNotice?: string | null;
  onPlanUpdated: () => void;
  onOpenByokPanel: () => void;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}

export const UpgradeModal: React.FC<UpgradeModalProps> = ({
  open,
  onClose,
  userPlan,
  quotaNotice,
  onPlanUpdated,
  onOpenByokPanel,
  onNotify,
}) => {
  const { t, uiLang, currency, setCurrency, isRtlUi } = useI18n();
  const [licenseInput, setLicenseInput] = useState('');
  const [licenseError, setLicenseError] = useState<string | null>(null);
  const [isVerifyingLicense, setIsVerifyingLicense] = useState(false);
  const [loadingTierId, setLoadingTierId] = useState<PricingTier['id'] | null>(null);
  const [checkoutBanner, setCheckoutBanner] = useState<{
    tierName: string;
    tone: 'notice' | 'error' | 'redirect';
    message: string;
    checkoutUrl?: string;
  } | null>(null);

  if (!open) return null;

  const activeLicense = loadStoredLicense();

  const getLicenseErrorMessage = (code?: LicenseActivationErrorCode): string => {
    switch (code) {
      case 'empty':
        return t.plans.licenseEmptyKey;
      case 'expired':
        return t.plans.licenseExpired;
      case 'timeout':
        return t.plans.licenseTimeout;
      case 'network':
        return t.plans.licenseNetworkError;
      case 'invalid_endpoint':
        return t.plans.licenseEndpointInvalid;
      default:
        return t.alerts.licenseInvalid;
    }
  };

  const formatPlanLabel = (plan?: LicensePlanName): string => {
    if (plan === 'pass7') return t.pro.pass7.name;
    if (plan === 'monthly') return t.pro.monthly.name;
    if (plan === 'annual') return t.pro.annual.name;
    return 'Pro';
  };

  const formatExpiryDate = (expiresAt?: string | null): string | null => {
    if (!expiresAt) return null;
    const ms = Date.parse(expiresAt);
    if (!Number.isFinite(ms)) return null;
    try {
      return new Intl.DateTimeFormat(uiLang, { dateStyle: 'medium' }).format(new Date(ms));
    } catch {
      return new Date(ms).toLocaleDateString();
    }
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isVerifyingLicense) return;
    setLicenseError(null);
    setIsVerifyingLicense(true);
    try {
      const res = await verifyAndActivateLicense(licenseInput);
      if (res.ok) {
        setLicenseInput('');
        onPlanUpdated();
        onNotify(t.alerts.licenseActivated);
      } else {
        setLicenseError(getLicenseErrorMessage(res.errorCode));
      }
    } finally {
      setIsVerifyingLicense(false);
    }
  };

  const handleDeactivate = () => {
    deactivateProLicense();
    setLicenseError(null);
    onPlanUpdated();
    onNotify(t.alerts.licenseDeactivated);
  };

  const getNabooErrorMessage = (code?: NabooPayErrorCode): string => {
    switch (code) {
      case 'not_configured':
        return t.plans.nabooNotConfiguredNotice;
      case 'invalid_endpoint':
        return t.plans.nabooInvalidEndpoint;
      case 'timeout':
        return t.plans.nabooTimeoutError;
      case 'invalid_response':
        return t.plans.nabooInvalidCheckoutUrl;
      default:
        return t.plans.nabooNetworkError;
    }
  };

  const handleNabooCheckout = async (tier: PricingTier, tierName: string) => {
    if (loadingTierId) return;
    setCheckoutBanner(null);
    setLoadingTierId(tier.id);
    try {
      const res = await createNabooPayCheckout({
        planId: tier.checkoutKey,
      });

      if (res.ok && res.checkoutUrl) {
        setCheckoutBanner({
          tierName,
          tone: 'redirect',
          message: t.plans.nabooRedirectFallback,
          checkoutUrl: res.checkoutUrl,
        });
        try {
          if (typeof window !== 'undefined' && typeof window.location?.assign === 'function') {
            window.location.assign(res.checkoutUrl);
          }
        } catch {
          // Leave the fallback link banner visible if iframe navigation is blocked
        }
        return;
      }

      const message = getNabooErrorMessage(res.errorCode);
      setCheckoutBanner({
        tierName,
        tone: res.errorCode === 'not_configured' ? 'notice' : 'error',
        message,
      });
      onNotify(message, res.errorCode === 'not_configured' ? 'ok' : 'err');
    } catch {
      const message = t.plans.nabooNetworkError;
      setCheckoutBanner({
        tierName,
        tone: 'error',
        message,
      });
      onNotify(message, 'err');
    } finally {
      setLoadingTierId(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.pro.title}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      <div
        dir={isRtlUi ? 'rtl' : 'ltr'}
        className={`w-full max-w-5xl rounded-2xl border border-border-strong bg-[#121216] p-5 sm:p-7 space-y-5 shadow-2xl my-auto max-h-[94vh] overflow-y-auto ${
          isRtlUi ? 'text-right' : 'text-left'
        }`}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-gold">
              {t.plans.modalEyebrow}
            </p>
            <h2 className="text-2xl sm:text-3xl font-display font-semibold text-ivory">
              {t.pro.title}
            </h2>
            <p className="text-xs sm:text-sm text-stone max-w-2xl leading-relaxed">
              {t.pro.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.plans.close}
            className="p-2 rounded-lg text-stone hover:text-ivory hover:bg-surface-hover cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {quotaNotice && (
          <div
            role="alert"
            className="rounded-xl border border-crimson/60 bg-crimson/15 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-ivory"
          >
            <AlertTriangle className="w-4 h-4 text-crimson-soft shrink-0 mt-0.5" />
            <span className="leading-snug font-medium">{quotaNotice}</span>
          </div>
        )}

        {/* Sélecteur de devise en haut de la fenêtre (XOF / EUR / USD) */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-subtle bg-obsidian/75 px-4 py-3">
          <span className="text-xs font-mono text-stone">
            {t.plans.currencyLabel}
          </span>
          <div dir="ltr" className="flex flex-wrap gap-1.5">
            {CURRENCY_OPTIONS.map((opt) => (
              <button
                key={opt.code}
                type="button"
                onClick={() => setCurrency(opt.code as CurrencyCode)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-lg border font-mono text-xs transition-colors cursor-pointer ${
                  currency === opt.code
                    ? 'border-gold bg-gold/15 text-gold font-semibold'
                    : 'border-border-subtle bg-surface text-stone hover:text-ivory'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Grille tarifaire dynamique reliée aux clés i18n t.pro.* */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
          {PRICING_TIERS.map((tier) => {
            const isRecommended = Boolean(tier.recommended);
            const priceText = formatExactPrice(tier.prices[currency], currency);
            const tierCopy =
              tier.id === 'pass7d'
                ? {
                    name: t.pro.pass7.name,
                    badge: undefined as string | undefined,
                    desc: t.pro.pass7.desc,
                    period: t.pro.pass7.period,
                    cta: t.pro.pass7.cta,
                  }
                : tier.id === 'monthly'
                  ? {
                      name: t.pro.monthly.name,
                      badge: t.pro.monthly.badge,
                      desc: t.pro.monthly.desc,
                      period: t.pro.monthly.period,
                      cta: t.pro.monthly.cta,
                    }
                  : {
                      name: t.pro.annual.name,
                      badge: t.pro.annual.badge,
                      desc: t.pro.annual.desc,
                      period: t.pro.annual.period,
                      cta: t.pro.annual.cta,
                    };

            const isTierLoading = loadingTierId === tier.id;
            const intlUrl = getIntlCheckoutUrl(tier.id);

            return (
              <article
                key={tier.id}
                className={`rounded-2xl border p-5 flex flex-col justify-between gap-5 transition-colors ${
                  isRecommended
                    ? 'border-gold bg-[#1B1314] shadow-lg shadow-crimson/15'
                    : 'border-border-subtle bg-surface'
                }`}
              >
                <div className="space-y-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display text-xl font-semibold text-ivory inline-flex items-center gap-1.5">
                      {isRecommended && <Crown className="w-4 h-4 text-gold shrink-0" />}
                      <span>{tierCopy.name}</span>
                    </h3>
                    {tierCopy.badge && (
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-md border font-mono text-[10px] uppercase tracking-wider ${
                          isRecommended
                            ? 'border-gold/60 bg-gold/15 text-gold'
                            : 'border-crimson/50 bg-crimson/15 text-ivory'
                        }`}
                      >
                        {tierCopy.badge}
                      </span>
                    )}
                  </div>

                  <p className="font-mono text-2xl sm:text-[1.7rem] font-semibold text-ivory tabular-nums leading-tight flex flex-wrap items-baseline gap-2">
                    <span dir="ltr" className="inline-block">
                      {priceText}
                    </span>
                    <span className="text-xs font-normal font-sans text-stone">
                      {tierCopy.period}
                    </span>
                  </p>

                  <p className="text-xs sm:text-sm text-ivory/85 leading-relaxed pt-3 border-t border-border-subtle">
                    {tierCopy.desc}
                  </p>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={Boolean(loadingTierId)}
                    onClick={() => handleNabooCheckout(tier, tierCopy.name)}
                    className={`w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-colors text-center cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                      isRecommended
                        ? 'bg-crimson hover:bg-crimson-hover text-ivory shadow-md shadow-crimson/20'
                        : 'border border-gold/60 bg-gold/15 hover:bg-gold/25 text-ivory'
                    }`}
                  >
                    {isTierLoading ? (
                      <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin text-gold" />
                    ) : (
                      <Smartphone className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span className="leading-snug">
                      {isTierLoading ? t.plans.payNabooLoadingBtn : t.plans.payNabooBtn}
                    </span>
                  </button>

                  {intlUrl ? (
                    <a
                      href={intlUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-border-strong bg-surface-elevated/70 hover:border-gold/45 text-[11px] sm:text-xs font-medium text-stone hover:text-ivory transition-colors text-center"
                    >
                      <CreditCard className="w-3.5 h-3.5 shrink-0" />
                      <span className="leading-snug">{t.plans.payIntlWithCurrencyBtn}</span>
                      <ExternalLink className="w-3 h-3 shrink-0 opacity-80" />
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setCheckoutBanner({
                          tierName: tierCopy.name,
                          tone: 'notice',
                          message: t.plans.prelaunchNotice,
                        });
                        onNotify(t.plans.prelaunchNotice);
                      }}
                      className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-border-strong bg-surface-elevated/70 hover:border-gold/45 text-[11px] sm:text-xs font-medium text-stone hover:text-ivory transition-colors text-center cursor-pointer"
                    >
                      <CreditCard className="w-3.5 h-3.5 shrink-0" />
                      <span className="leading-snug">{t.plans.payIntlWithCurrencyBtn}</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        {checkoutBanner && (
          <div
            role={checkoutBanner.tone === 'error' ? 'alert' : 'status'}
            aria-live="polite"
            className={`rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm text-ivory ${
              checkoutBanner.tone === 'error'
                ? 'border-crimson/60 bg-crimson/15'
                : 'border-gold/60 bg-gold/10'
            }`}
          >
            <div className="space-y-0.5">
              <p
                className={`font-semibold ${
                  checkoutBanner.tone === 'error' ? 'text-crimson-soft' : 'text-gold'
                }`}
              >
                {checkoutBanner.tierName}
              </p>
              <p className="text-ivory/90 leading-snug">{checkoutBanner.message}</p>
            </div>
            {checkoutBanner.tone === 'redirect' && checkoutBanner.checkoutUrl ? (
              <a
                href={checkoutBanner.checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-gold/60 bg-obsidian/70 hover:bg-gold/15 text-xs font-semibold text-gold"
              >
                <span>{t.plans.nabooOpenCheckoutBtn}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setCheckoutBanner(null);
                  onClose();
                  onOpenByokPanel();
                }}
                className="min-h-[38px] shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-gold/60 bg-obsidian/70 hover:bg-gold/15 text-xs font-semibold text-gold cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>{t.plans.prelaunchOpenByokBtn}</span>
              </button>
            )}
          </div>
        )}

        {/* Note de confiance reliée à pro.trustNote */}
        <p className="text-center text-xs sm:text-sm text-ivory/85 leading-relaxed max-w-3xl mx-auto px-2">
          {t.pro.trustNote}
        </p>

        {/* Accès rapide Mode BYOK */}
        <div className="rounded-xl border border-gold/35 bg-gold/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-ivory inline-flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-gold shrink-0" />
              <span>
                {userPlan === 'byok'
                  ? t.pro.byokBannerActiveTitle
                  : t.pro.byokBannerTitle}
              </span>
            </p>
            <p className="text-xs text-stone">
              {t.pro.byokBannerDesc}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenByokPanel();
            }}
            className="min-h-[42px] shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-gold/55 bg-gold/10 hover:bg-gold/20 text-xs sm:text-sm font-semibold text-gold transition-colors cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>{t.plans.byokCta}</span>
          </button>
        </div>

        {/* Activation de clé de licence */}
        <section className="rounded-xl border border-border-subtle bg-obsidian/80 p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-ivory inline-flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-gold" />
              {t.plans.licenseTitle}
            </h4>
            {activeLicense && (
              <span className="text-[11px] font-mono text-gold">
                {t.plans.licenseActiveBadge} — {formatPlanLabel(activeLicense.plan)} ({activeLicense.key})
                {formatExpiryDate(activeLicense.expiresAt)
                  ? ` · ${t.plans.licenseExpiresUntil} ${formatExpiryDate(activeLicense.expiresAt)}`
                  : ''}
              </span>
            )}
          </div>

          {activeLicense ? (
            <button
              type="button"
              onClick={handleDeactivate}
              className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-border-subtle hover:border-crimson/40 text-xs text-stone hover:text-crimson-soft cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {t.plans.licenseDeactivateBtn}
            </button>
          ) : (
            <form onSubmit={handleActivate} className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={licenseInput}
                disabled={isVerifyingLicense}
                onChange={(e) => {
                  setLicenseInput(e.target.value);
                  if (licenseError) setLicenseError(null);
                }}
                placeholder={t.plans.licensePlaceholder}
                className="flex-1 min-h-[44px] rounded-xl bg-surface border border-border-strong focus:border-gold px-4 py-2 font-mono text-xs sm:text-sm text-ivory placeholder:text-stone-dim disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={isVerifyingLicense}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-surface-elevated border border-gold/50 hover:bg-gold/15 text-xs sm:text-sm font-semibold text-ivory cursor-pointer shrink-0 inline-flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isVerifyingLicense && <Loader2 className="w-4 h-4 animate-spin text-gold" />}
                <span>
                  {isVerifyingLicense ? t.plans.licenseVerifyingBtn : t.plans.licenseActivateBtn}
                </span>
              </button>
            </form>
          )}

          {licenseError && (
            <p role="alert" className="text-xs text-crimson-soft">
              {licenseError}
            </p>
          )}

          <p className="text-[11px] text-stone-dim leading-relaxed">
            {t.plans.localPlaceholderNote}
          </p>
        </section>
      </div>
    </div>
  );
};
