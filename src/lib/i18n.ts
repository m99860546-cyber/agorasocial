import { FREE_MAX_DURATION_MINUTES } from './planService';

export type UiLanguage = 'fr' | 'en' | 'es' | 'pt' | 'ar';
export type CurrencyCode = 'USD' | 'EUR' | 'XOF';

export interface UiLanguageOption {
  code: UiLanguage;
  label: string;
  shortLabel: string;
  rtl: boolean;
}

export const UI_LANGUAGES: ReadonlyArray<UiLanguageOption> = [
  { code: 'fr', label: 'Français', shortLabel: 'FR', rtl: false },
  { code: 'en', label: 'English', shortLabel: 'EN', rtl: false },
  { code: 'es', label: 'Español', shortLabel: 'ES', rtl: false },
  { code: 'pt', label: 'Português', shortLabel: 'PT', rtl: false },
  { code: 'ar', label: 'العربية', shortLabel: 'AR', rtl: true },
];

export const CURRENCY_OPTIONS: ReadonlyArray<{
  code: CurrencyCode;
  label: string;
  symbol: string;
}> = [
  { code: 'USD', label: 'USD ($)', symbol: '$' },
  { code: 'EUR', label: 'EUR (€)', symbol: '€' },
  { code: 'XOF', label: 'XOF (FCFA)', symbol: 'FCFA' },
];

const UI_LANG_STORAGE_KEY = 'studio_video_10plus_ui_lang_v1';
const CURRENCY_STORAGE_KEY = 'studio_video_10plus_currency_v1';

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

export function detectBrowserUiLanguage(): UiLanguage {
  try {
    if (typeof navigator === 'undefined') return 'en';
    const candidate = navigator.language || navigator.languages?.[0] || 'en';
    const raw = typeof candidate === 'string' ? candidate.toLowerCase() : 'en';
    if (raw.startsWith('fr')) return 'fr';
    if (raw.startsWith('es')) return 'es';
    if (raw.startsWith('pt')) return 'pt';
    if (raw.startsWith('ar')) return 'ar';
  } catch {
    // ignore
  }
  return 'en'; // repli automatique en anglais si non traduite
}

export function loadSavedUiLanguage(): UiLanguage {
  try {
    const storage = getSafeStorage();
    const saved = storage?.getItem(UI_LANG_STORAGE_KEY) as UiLanguage | null;
    if (saved && UI_LANGUAGES.some((l) => l.code === saved)) return saved;
  } catch {
    // ignore
  }
  return detectBrowserUiLanguage();
}

export function saveUiLanguage(lang: UiLanguage): void {
  try {
    const storage = getSafeStorage();
    storage?.setItem(UI_LANG_STORAGE_KEY, lang);
  } catch {
    // ignore
  }
}

const UEMOA_TIMEZONES = new Set([
  'Africa/Dakar',
  'Africa/Abidjan',
  'Africa/Bamako',
  'Africa/Ouagadougou',
  'Africa/Niamey',
  'Africa/Lome',
  'Africa/Porto-Novo',
  'Africa/Bissau',
]);

const UEMOA_REGION_SUFFIXES = ['-sn', '-ci', '-ml', '-bf', '-ne', '-tg', '-bj', '-gw'];

const EURO_LOCALE_HINTS = [
  'fr-fr',
  'fr-be',
  'fr-lu',
  'de-de',
  'de-at',
  'es-es',
  'it-it',
  'pt-pt',
  'nl-nl',
  'nl-be',
  'fi-fi',
  'el-gr',
  'ga-ie',
  'en-ie',
];

export function detectBrowserCurrency(): CurrencyCode {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (UEMOA_TIMEZONES.has(tz)) {
      return 'XOF';
    }
    const rawLang = (
      (typeof navigator !== 'undefined' && (navigator.language || navigator.languages?.[0])) ||
      ''
    ).toLowerCase();

    if (UEMOA_REGION_SUFFIXES.some((suffix) => rawLang.endsWith(suffix))) {
      return 'XOF';
    }
    if (tz.startsWith('Europe/') || EURO_LOCALE_HINTS.some((hint) => rawLang === hint)) {
      return 'EUR';
    }
  } catch {
    // ignore
  }
  return 'USD';
}

export function loadSavedCurrency(): CurrencyCode {
  try {
    const storage = getSafeStorage();
    const saved = storage?.getItem(CURRENCY_STORAGE_KEY) as CurrencyCode | null;
    if (saved && CURRENCY_OPTIONS.some((c) => c.code === saved)) return saved;
  } catch {
    // ignore
  }
  return detectBrowserCurrency();
}

export function saveCurrency(currency: CurrencyCode): void {
  try {
    const storage = getSafeStorage();
    storage?.setItem(CURRENCY_STORAGE_KEY, currency);
  } catch {
    // ignore
  }
}

export function isUiRtl(lang: UiLanguage): boolean {
  return lang === 'ar';
}

export function formatExactPrice(amount: number, currency: CurrencyCode): string {
  if (currency === 'XOF') {
    const formatted = Math.round(amount)
      .toString()
      .replace(/\B(?=(\d{3})+(?!\d))/g, '\u202F');
    return `${formatted} XOF`;
  }
  const hasDecimals = Math.abs(amount - Math.round(amount)) > 0.001;
  const formatted = hasDecimals ? amount.toFixed(2) : String(Math.round(amount));
  return `${formatted} ${currency}`;
}

export function formatIndicativePrice(amountUsd: number, currency: CurrencyCode): string {
  if (amountUsd <= 0) return formatExactPrice(0, currency);
  switch (currency) {
    case 'EUR':
      return formatExactPrice(amountUsd, 'EUR');
    case 'XOF': {
      const xof = Math.round((amountUsd * 625) / 50) * 50;
      return formatExactPrice(xof, 'XOF');
    }
    case 'USD':
    default:
      return formatExactPrice(amountUsd, 'USD');
  }
}

export interface TranslationDict {
  appName: string;
  nav: {
    create: string;
    sheets: string;
    script: string;
    scenes: string;
    edit: string;
    projects: string;
    creer: string;
    fiches: string;
    montage: string;
    projets: string;
    projetsShort: string;
  };
  hero: {
    title: string;
  };
  btn: {
    generate: string;
    copyAll: string;
    exportTxt: string;
    exportSrt: string;
  };
  empty: {
    title: string;
    descSheets: string;
    descScript: string;
    descScenes: string;
    descEdit: string;
    ctaCreate: string;
    ctaOpen: string;
  };
  header: {
    packFull: string;
    packShort: string;
    packTiny: string;
    myProjects: string;
    upgradeBtn: string;
    planFree: string;
    planByok: string;
    planPro: string;
    uiLanguageLabel: string;
  };
  alerts: {
    needProjectFirst: string;
    topicTooShort: string;
    durationLockedFree: string;
    translateLockedFree: string;
    pausedToast: string;
    draftDiscarded: string;
    packDownloaded: string;
    apiKeysSaved: string;
    apiKeysCleared: string;
    licenseActivated: string;
    licenseInvalid: string;
    licenseDeactivated: string;
  };
  create: {
    eyebrow: string;
    heroTitle: string;
    heroSubtitle: string;
    savedProjectsLink: string;
    heroBadgeLeft: string;
    heroBadgeRight: string;
    topicLabel: string;
    topicPlaceholder: string;
    startersTitle: string;
    durationTitle: string;
    durationFreeNote: string;
    unlockLongVideos: string;
    wordsTarget: string;
    scenesEst: string;
    chaptersAi: string;
    singleCall: string;
    formatTitle: string;
    styleTitle: string;
    videoEngineTitle: string;
    generateBtn: string;
    generatingBtn: string;
    pauseBtn: string;
    resumeBtn: string;
    discardDraftBtn: string;
    retryBtn: string;
    pausedBannerTitle: string;
    apiKeysTitle: string;
    apiKeysSubFree: string;
    apiKeysSubByok: string;
    apiKeysByokHint: string;
    geminiKeyLabel: string;
    geminiKeyHint: string;
    saveKeysBtn: string;
    clearKeysBtn: string;
  };
  plans: {
    modalEyebrow: string;
    modalTitle: string;
    modalSubtitle: string;
    currencyLabel: string;
    perMonth: string;
    freeTitle: string;
    freeDesc: string;
    freeItems: string[];
    byokTitle: string;
    byokDesc: string;
    byokPrice: string;
    byokItems: string[];
    byokCta: string;
    proTitle: string;
    proDesc: string;
    proItems: string[];
    proCheckoutBtn: string;
    licenseTitle: string;
    licensePlaceholder: string;
    licenseActivateBtn: string;
    licenseActiveBadge: string;
    licenseDeactivateBtn: string;
    localPlaceholderNote: string;
    close: string;
    payLocalBtn: string;
    payIntlBtn: string;
    payIntlWithCurrencyBtn: string;
    prelaunchNotice: string;
    prelaunchOpenByokBtn: string;
    licenseVerifyingBtn: string;
    licenseExpiresUntil: string;
    licenseEmptyKey: string;
    licenseExpired: string;
    licenseTimeout: string;
    licenseNetworkError: string;
    licenseEndpointInvalid: string;
    payNabooBtn: string;
    payNabooLoadingBtn: string;
    nabooNotConfiguredNotice: string;
    nabooTimeoutError: string;
    nabooNetworkError: string;
    nabooInvalidEndpoint: string;
    nabooInvalidCheckoutUrl: string;
    nabooRedirectFallback: string;
    nabooOpenCheckoutBtn: string;
  };
  pro: {
    title: string;
    subtitle: string;
    pass7: {
      name: string;
      desc: string;
      period: string;
      cta: string;
    };
    monthly: {
      name: string;
      badge: string;
      desc: string;
      period: string;
      cta: string;
    };
    annual: {
      name: string;
      badge: string;
      desc: string;
      period: string;
      cta: string;
    };
    trustNote: string;
    byokBannerTitle: string;
    byokBannerActiveTitle: string;
    byokBannerDesc: string;
  };
  projects: {
    translateBtn: string;
    translateLockedHint: string;
  };
  footer: {
    tagline: string;
    terms: string;
    privacy: string;
    support: string;
    currency: string;
  };
  viral: {
    panelTitle: string;
    panelSubtitle: string;
    introText: string;
    urlLabel: string;
    urlPlaceholder: string;
    modeVideo: string;
    modeChannel: string;
    detectedBadgeVideo: string;
    detectedBadgeChannel: string;
    detectedBadgeUnknown: string;
    settingsToggle: string;
    settingsHint: string;
    transcriptEndpointLabel: string;
    transcriptEndpointPlaceholder: string;
    youtubeApiKeyLabel: string;
    youtubeApiKeyPlaceholder: string;
    settingsSaveBtn: string;
    settingsSavedToast: string;
    fetchVideoBtn: string;
    fetchingVideoBtn: string;
    fetchRelaySuccess: string;
    fetchOembedSuccess: string;
    fetchFallbackNote: string;
    manualStepsTitle: string;
    manualStep1: string;
    manualStep2: string;
    manualStep3: string;
    videoTitleLabel: string;
    videoTitlePlaceholder: string;
    pasteTranscriptLabel: string;
    pasteTranscriptPlaceholder: string;
    importAudioVideoBtn: string;
    mediaSelectedNote: string;
    thumbnailAddBtn: string;
    thumbnailChangeBtn: string;
    refScriptHeading: string;
    copyRefScriptBtn: string;
    copiedToast: string;
    analyzeOriginalBtn: string;
    analyzingBtn: string;
    analyzeSuccessToast: string;
    pillarHook: string;
    pillarTension: string;
    pillarTurningPoint: string;
    pillarPacing: string;
    pillarEmotion: string;
    pillarThumbnail: string;
    originalProposalEyebrow: string;
    prefillTopicBtn: string;
    prefilledToast: string;
    channelNameLabel: string;
    channelNamePlaceholder: string;
    loadYoutubeBtn: string;
    loadingYoutubeBtn: string;
    youtubeNoKeyHint: string;
    youtubeLoadedToast: string;
    channelTitlesLabel: string;
    channelTitlesPlaceholder: string;
    screenshotAddBtn: string;
    screenshotChangeBtn: string;
    runAuditBtn: string;
    auditingBtn: string;
    auditSuccessToast: string;
    auditThemesHeading: string;
    auditFormatHeading: string;
    auditStyleHeading: string;
    auditCadenceHeading: string;
    auditIdeasHeading: string;
    auditLaunchIdeaBtn: string;
    openApiKeysBtn: string;
    invalidImageErr: string;
    imageTooLargeErr: string;
    videoMinInputErr: string;
    channelMinInputErr: string;
  };
}

const FR: TranslationDict = {
  appName: 'Studio Vidéo 10+',
  nav: {
    create: 'Créer',
    sheets: 'Fiches',
    script: 'Script',
    scenes: 'Scènes',
    edit: 'Montage',
    projects: 'Projets',
    creer: 'Créer',
    fiches: 'Fiches',
    montage: 'Montage',
    projets: 'Mes projets',
    projetsShort: 'Projets',
  },
  hero: {
    title: 'Préparez vos histoires de 1 à 120 minutes avec des visages cohérents.',
  },
  btn: {
    generate: 'Générer le projet complet',
    copyAll: 'Tout copier',
    exportTxt: 'Exporter (.txt)',
    exportSrt: 'Sous-titres (.srt)',
  },
  empty: {
    title: 'Aucun projet ouvert',
    descSheets: 'Créez ou ouvrez un projet pour consulter et modifier les fiches personnages et décors.',
    descScript: 'Créez ou ouvrez un projet pour lire, écouter et exporter votre script narré.',
    descScenes: 'Créez ou ouvrez un projet pour accéder aux scènes et copier les prompts vidéo IA.',
    descEdit: 'Créez ou ouvrez un projet pour assembler vos images, voix off et sous-titres.',
    ctaCreate: 'Créer un projet',
    ctaOpen: 'Ouvrir un projet',
  },
  header: {
    packFull: 'Télécharger le pack complet (.txt)',
    packShort: 'Pack complet (.txt)',
    packTiny: 'Pack .txt',
    myProjects: 'Mes projets',
    upgradeBtn: 'Passer à Pro',
    planFree: 'Gratuit',
    planByok: 'BYOK',
    planPro: 'Pro',
    uiLanguageLabel: "Langue de l'interface",
  },
  alerts: {
    needProjectFirst: "Générez ou ouvrez d'abord un projet pour accéder à cette section.",
    topicTooShort: "Décrivez votre idée d'histoire en quelques mots avant de lancer la génération.",
    durationLockedFree: `Le plan Gratuit est limité à ${FREE_MAX_DURATION_MINUTES} min. Passez à Pro ou saisissez votre propre clé Gemini (BYOK) pour débloquer jusqu’à 120 min.`,
    translateLockedFree: 'La traduction de projet est réservée aux plans Pro et BYOK.',
    pausedToast: 'Génération mise en pause. Vous pouvez reprendre à tout moment.',
    draftDiscarded: 'Brouillon supprimé.',
    packDownloaded: 'Pack complet téléchargé (.txt).',
    apiKeysSaved: 'Clés API enregistrées localement dans ce navigateur.',
    apiKeysCleared: 'Clés locales effacées. Retour au plan par défaut.',
    licenseActivated: 'Licence Pro activée sur ce navigateur.',
    licenseInvalid: 'Clé de licence invalide. Vérifiez le format (ex. SV10-PRO-...).',
    licenseDeactivated: 'Licence Pro désactivée.',
  },
  create: {
    eyebrow: 'Production de récits narrés · 1 à 120 min · CapCut',
    heroTitle: 'Préparez vos histoires de 1 à 120 minutes avec des visages cohérents.',
    heroSubtitle:
      'Choisissez librement votre durée. Le studio planifie tous les chapitres, rédige le script complet bloc par bloc sans perte de mémoire, découpe les scènes par lots de 15 et génère les prompts anglais prêts pour le montage.',
    savedProjectsLink: 'Retrouver vos projets sauvegardés',
    heroBadgeLeft: 'Voix off · 1 à 120 min',
    heroBadgeRight: 'Freemium & BYOK',
    topicLabel: "Sujet ou idée de l'histoire",
    topicPlaceholder:
      "Ex. : À la lecture du testament de son père, une sœur découvre une clé de coffre et le nom d'une femme inconnue qui change tout ce qu'elle croyait savoir sur sa famille...",
    startersTitle: 'Idées de départ rapides',
    durationTitle: 'Durée cible libre (1 à 120 min et +)',
    durationFreeNote: `Plan Gratuit : 1 à ${FREE_MAX_DURATION_MINUTES} min · {remainingLabel} · BYOK / Pro : 1 à 120 min`,
    unlockLongVideos: `Débloquer ${FREE_MAX_DURATION_MINUTES + 1}–120 min`,
    wordsTarget: 'Mots cible',
    scenesEst: 'Scènes estimées',
    chaptersAi: 'Chapitres IA',
    singleCall: '1 appel',
    formatTitle: 'Format',
    styleTitle: 'Style visuel',
    videoEngineTitle: 'Moteur vidéo IA',
    generateBtn: 'Générer le projet complet',
    generatingBtn: 'Génération en cours…',
    pauseBtn: 'Mettre en pause',
    resumeBtn: 'Reprendre la génération',
    discardDraftBtn: 'Abandonner',
    retryBtn: 'Réessayer',
    pausedBannerTitle: 'Génération en pause · Sauvegardée en local',
    apiKeysTitle: 'Clés API / Mode BYOK (optionnel)',
    apiKeysSubFree: `Plan Gratuit actif (1–${FREE_MAX_DURATION_MINUTES} min) · saisissez votre clé Gemini pour débloquer 1–120 min`,
    apiKeysSubByok: 'Mode BYOK actif · durées 1 à 120 min débloquées avec vos clés personnelles',
    apiKeysByokHint:
      'Toutes les clés saisies ici restent stockées uniquement dans votre navigateur (localStorage). Votre clé Gemini personnelle débloque immédiatement toutes les durées (1 à 120 min) sans facturer le propriétaire du studio.',
    geminiKeyLabel: 'Gemini API (BYOK — débloque 1–120 min)',
    geminiKeyHint: 'Clé Google AI Studio personnelle (ex. AIza...)',
    saveKeysBtn: 'Enregistrer localement',
    clearKeysBtn: 'Effacer les clés locales',
  },
  plans: {
    modalEyebrow: 'Offres internationales · Sans engagement',
    modalTitle: 'Passer à Pro ou utiliser votre clé API',
    modalSubtitle:
      'Débloquez les vidéos longues jusqu’à 120 minutes, la traduction multilingue et le confort complet.',
    currencyLabel: 'Devise indicative',
    perMonth: '/ mois',
    freeTitle: 'Gratuit',
    freeDesc: 'Idéal pour tester le workflow et créer des formats courts.',
    freeItems: [
      `Vidéos de 1 à ${FREE_MAX_DURATION_MINUTES} minutes`,
      'Script complet + fiches personnages',
      'Exports .txt et sous-titres .srt',
      'Copie des prompts vers tous les moteurs vidéo',
    ],
    byokTitle: 'Mode BYOK',
    byokDesc: 'Utilisez votre propre clé API Gemini et débloquez tout gratuitement côté app.',
    byokPrice: 'Gratuit',
    byokItems: [
      'Toutes durées débloquées (1 à 120 min)',
      'Traduction multilingue incluse',
      'Vos clés restent dans ce navigateur',
      'Aucun quota imposé par le studio',
    ],
    byokCta: 'Configurer ma clé API',
    proTitle: 'Pro',
    proDesc: 'Prêt à l’emploi, sans clé technique à gérer.',
    proItems: [
      'Vidéos longues de 1 à 120 minutes',
      'Traduction de projet sans régénérer les scènes',
      'Export segmenté & pack CapCut prioritaire',
      'Support international prioritaire',
    ],
    proCheckoutBtn: 'Passer à Pro (Paiement sécurisé)',
    licenseTitle: 'Activer une clé de licence',
    licensePlaceholder: 'Ex. : SV10-PRO-XXXX-XXXX',
    licenseActivateBtn: 'Activer',
    licenseActiveBadge: 'Licence Pro active sur cet appareil',
    licenseDeactivateBtn: 'Désactiver la licence locale',
    localPlaceholderNote:
      'Vérification locale prête pour le lancement : le service centralisé pourra être connecté à votre webhook de paiement sécurisé.',
    close: 'Fermer',
    payLocalBtn: 'Payer par Wave / Orange Money (FCFA)',
    payIntlBtn: 'Payer par carte internationale',
    payIntlWithCurrencyBtn: 'Payer par carte internationale (USD / EUR)',
    prelaunchNotice:
      'Paiement bientôt ouvert — utilisez votre clé API Gemini BYOK gratuitement en attendant',
    prelaunchOpenByokBtn: 'Ouvrir le mode BYOK',
    licenseVerifyingBtn: 'Vérification…',
    licenseExpiresUntil: "valable jusqu'au",
    licenseEmptyKey: 'Veuillez saisir une clé de licence.',
    licenseExpired: 'Cette clé de licence a expiré.',
    licenseTimeout: "Le serveur de licence n'a pas répondu à temps (15 s). Veuillez réessayer.",
    licenseNetworkError: 'Impossible de joindre le serveur de vérification de licence.',
    licenseEndpointInvalid: "L'URL du serveur de licence doit être une adresse HTTPS valide.",
    payNabooBtn: 'Payer avec NabooPay (Wave · Orange Money)',
    payNabooLoadingBtn: 'Préparation du paiement…',
    nabooNotConfiguredNotice:
      'Relais serveur NabooPay non configuré — utilisez votre clé API Gemini BYOK gratuitement en attendant',
    nabooTimeoutError: "Le relais NabooPay n'a pas répondu à temps (60 s). Veuillez réessayer.",
    nabooNetworkError: 'Impossible de lancer le paiement NabooPay pour le moment.',
    nabooInvalidEndpoint: "L'URL du relais NabooPay doit être une adresse HTTPS valide.",
    nabooInvalidCheckoutUrl: 'Le lien de paiement renvoyé par le serveur est invalide.',
    nabooRedirectFallback: 'Si la redirection ne démarre pas automatiquement :',
    nabooOpenCheckoutBtn: 'Ouvrir le paiement NabooPay',
  },
  pro: {
    title: 'Créez des vidéos longues sans payer cher',
    subtitle:
      'Commencez gratuitement, puis débloquez les scripts de 1 à 120 minutes quand vous êtes prêt. Aucun abonnement forcé.',
    pass7: {
      name: 'Pass 7 jours',
      desc: 'Idéal pour tester ou finir quelques vidéos cette semaine. Paiement unique, sans renouvellement automatique.',
      period: 'paiement unique',
      cta: 'Choisir le Pass 7 jours',
    },
    monthly: {
      name: 'Pro Mensuel',
      badge: 'Recommandé',
      desc: 'Pour publier chaque semaine : durées de 1 à 120 min, export complet (.txt et .srt), copie de tous les prompts en un clic et traduction multi-langues.',
      period: '/ mois',
      cta: 'Passer à Pro Mensuel',
    },
    annual: {
      name: 'Pro Annuel',
      badge: '4 mois offerts',
      desc: "4 mois offerts pour créer toute l'année à petit prix.",
      period: '/ an',
      cta: 'Choisir Pro Annuel',
    },
    trustNote:
      "Sans engagement, annulation à tout moment. Vous pouvez aussi brancher votre propre clé API (BYOK) pour générer sans surcoût. Le mode économique limite les clips vidéo payants à l'accroche pour protéger votre budget.",
    byokBannerTitle: 'Mode BYOK — Utiliser ma propre clé API (0 surcoût)',
    byokBannerActiveTitle: 'Mode BYOK actif — 1 à 120 min débloquées',
    byokBannerDesc:
      `Plan Gratuit inclus par défaut (vidéos 1 à ${FREE_MAX_DURATION_MINUTES} min, exports .txt / .srt et copie des prompts).`,
  },
  projects: {
    translateBtn: 'Traduire le projet dans une autre langue',
    translateLockedHint: 'Pro / BYOK',
  },
  footer: {
    tagline: 'Studio Vidéo 10+ · Sauvegarde locale · Prêt pour CapCut',
    terms: "Conditions d'utilisation",
    privacy: 'Politique de confidentialité',
    support: 'Support',
    currency: 'Devise',
  },
  viral: {
    panelTitle: "S'inspirer d'une vidéo qui perce",
    panelSubtitle: 'Collez un lien vidéo ou chaîne (YouTube, TikTok, Instagram, Facebook) — 100 % original',
    introText:
      "Collez un lien vidéo précis pour démonter son mécanisme narratif et créer une version originale, ou un lien de chaîne / profil pour obtenir un audit complet et 5 idées prêtes à lancer.",
    urlLabel: 'Lien vidéo ou chaîne (YouTube, Shorts, TikTok, Reels, Facebook)',
    urlPlaceholder: 'https://www.youtube.com/watch?v=... ou https://www.youtube.com/@chaine',
    modeVideo: 'Vidéo précise',
    modeChannel: 'Chaîne / Profil',
    detectedBadgeVideo: 'Vidéo précise détectée',
    detectedBadgeChannel: 'Chaîne / Profil détecté',
    detectedBadgeUnknown: 'Plateforme non reconnue',
    settingsToggle: 'Relais & YouTube API (optionnel)',
    settingsHint:
      'Ces réglages facultatifs sont enregistrés uniquement dans votre navigateur (localStorage). Sans eux, la saisie manuelle et la capture d’écran restent disponibles.',
    transcriptEndpointLabel: 'TRANSCRIPT_ENDPOINT (relais externe sous-titres)',
    transcriptEndpointPlaceholder: 'https://mon-relais.exemple.com/transcript',
    youtubeApiKeyLabel: 'YOUTUBE_API_KEY (Data API v3, lecture chaîne)',
    youtubeApiKeyPlaceholder: 'AIza...',
    settingsSaveBtn: 'Enregistrer',
    settingsSavedToast: 'Paramètres de liens enregistrés localement.',
    fetchVideoBtn: 'Récupérer les infos',
    fetchingVideoBtn: 'Récupération…',
    fetchRelaySuccess: 'Titre et transcription récupérés via le relais.',
    fetchOembedSuccess: 'Titre et miniature publics récupérés depuis YouTube.',
    fetchFallbackNote:
      'Extraction automatique indisponible : suivez les 3 étapes ci-dessous pour coller les sous-titres.',
    manualStepsTitle: 'Coller la transcription ou importer l’audio/vidéo (3 étapes)',
    manualStep1: '1. Sur YouTube : cliquez sur « ... » → « Afficher la transcription » (ou utilisez les sous-titres TikTok / CapCut).',
    manualStep2: '2. Sélectionnez le texte affiché et copiez-le.',
    manualStep3: '3. Collez-le dans la zone ci-dessous ou importez votre fichier audio/vidéo de référence.',
    videoTitleLabel: 'Titre de la vidéo de référence',
    videoTitlePlaceholder: 'Ex. Il découvre une porte secrète sous sa maison…',
    pasteTranscriptLabel: 'Transcription, résumé ou description de la vidéo',
    pasteTranscriptPlaceholder: 'Collez ici la transcription complète ou le résumé détaillé…',
    importAudioVideoBtn: 'Importer audio / vidéo',
    mediaSelectedNote: 'Fichier sélectionné (transcription manuelle recommandée pour un résultat optimal)',
    thumbnailAddBtn: 'Miniature (optionnelle)',
    thumbnailChangeBtn: 'Changer la miniature',
    refScriptHeading: 'Script de référence extrait',
    copyRefScriptBtn: 'Copier le script de référence',
    copiedToast: 'Script de référence copié.',
    analyzeOriginalBtn: 'Analyser et créer une version originale',
    analyzingBtn: 'Analyse en cours…',
    analyzeSuccessToast: 'Structure narrative analysée et histoire originale proposée.',
    pillarHook: 'Accroche (0–15 s)',
    pillarTension: 'Montée de tension',
    pillarTurningPoint: 'Point de retournement',
    pillarPacing: 'Rythme des scènes',
    pillarEmotion: 'Angle émotionnel',
    pillarThumbnail: 'Leçon visuelle miniature',
    originalProposalEyebrow: 'Proposition 100 % originale',
    prefillTopicBtn: 'Pré-remplir le sujet',
    prefilledToast: 'Histoire originale pré-remplie dans le champ sujet.',
    channelNameLabel: 'Nom de la chaîne / profil (optionnel)',
    channelNamePlaceholder: 'Ex. Récits du Soir',
    loadYoutubeBtn: 'Charger via YouTube API',
    loadingYoutubeBtn: 'Chargement…',
    youtubeNoKeyHint:
      'Ajoutez votre YOUTUBE_API_KEY dans les réglages ci-dessus pour importer automatiquement les 10 dernières vidéos YouTube, ou collez 3 à 10 titres ci-dessous.',
    youtubeLoadedToast: 'vidéos récentes chargées depuis YouTube.',
    channelTitlesLabel: 'Titres de 3 à 10 vidéos récentes (1 par ligne)',
    channelTitlesPlaceholder:
      'Titre 1 (optionnel : durée, vues)\nTitre 2\nTitre 3…',
    screenshotAddBtn: 'Capture de la grille chaîne',
    screenshotChangeBtn: 'Changer la capture',
    runAuditBtn: "Lancer l'audit de la chaîne",
    auditingBtn: 'Audit en cours…',
    auditSuccessToast: 'Audit de la chaîne terminé avec 5 idées originales.',
    auditThemesHeading: 'Thèmes récurrents',
    auditFormatHeading: 'Format & durée gagnants',
    auditStyleHeading: 'Style de titres & miniatures',
    auditCadenceHeading: 'Cadence de publication conseillée',
    auditIdeasHeading: '5 idées originales prêtes à lancer',
    auditLaunchIdeaBtn: 'Utiliser cette idée',
    openApiKeysBtn: 'Ouvrir Clés API',
    invalidImageErr: 'Veuillez sélectionner un fichier image valide.',
    imageTooLargeErr: 'Image trop lourde (maximum 5 Mo).',
    videoMinInputErr: 'Ajoutez au moins un titre ou 20 caractères de transcription / résumé.',
    channelMinInputErr: 'Collez au moins quelques titres récents ou importez une capture de la chaîne.',
  },
};

const EN: TranslationDict = {
  appName: 'Studio Vidéo 10+',
  nav: {
    create: 'Create',
    sheets: 'Sheets',
    script: 'Script',
    scenes: 'Scenes',
    edit: 'Edit',
    projects: 'Projects',
    creer: 'Create',
    fiches: 'Sheets',
    montage: 'Edit',
    projets: 'My Projects',
    projetsShort: 'Projects',
  },
  hero: {
    title: 'Prepare 1 to 120-minute stories with consistent faces.',
  },
  btn: {
    generate: 'Generate full project',
    copyAll: 'Copy all',
    exportTxt: 'Export (.txt)',
    exportSrt: 'Subtitles (.srt)',
  },
  empty: {
    title: 'No project open',
    descSheets: 'Create or open a project to view and edit character and location sheets.',
    descScript: 'Create or open a project to read, listen to, and export your narrated script.',
    descScenes: 'Create or open a project to browse scenes and copy AI video prompts.',
    descEdit: 'Create or open a project to assemble your images, voice-over, and subtitles.',
    ctaCreate: 'Create a project',
    ctaOpen: 'Open a project',
  },
  header: {
    packFull: 'Download full pack (.txt)',
    packShort: 'Full pack (.txt)',
    packTiny: 'Pack .txt',
    myProjects: 'My Projects',
    upgradeBtn: 'Upgrade to Pro',
    planFree: 'Free',
    planByok: 'BYOK',
    planPro: 'Pro',
    uiLanguageLabel: 'Interface language',
  },
  alerts: {
    needProjectFirst: 'Generate or open a project first to access this section.',
    topicTooShort: 'Describe your story idea briefly before starting generation.',
    durationLockedFree: `Free plan is limited to ${FREE_MAX_DURATION_MINUTES} min. Upgrade to Pro or enter your own Gemini API key (BYOK) to unlock up to 120 min.`,
    translateLockedFree: 'Project translation requires Pro or BYOK mode.',
    pausedToast: 'Generation paused. You can resume anytime.',
    draftDiscarded: 'Draft discarded.',
    packDownloaded: 'Full pack downloaded (.txt).',
    apiKeysSaved: 'API keys saved locally in this browser.',
    apiKeysCleared: 'Local keys cleared. Reverted to default plan.',
    licenseActivated: 'Pro license activated on this browser.',
    licenseInvalid: 'Invalid license key. Check the format (e.g. SV10-PRO-...).',
    licenseDeactivated: 'Pro license deactivated.',
  },
  create: {
    eyebrow: 'Narrated Story Studio · 1 to 120 min · CapCut',
    heroTitle: 'Prepare 1 to 120-minute stories with consistent faces.',
    heroSubtitle:
      'Pick any duration freely. The studio outlines every chapter, writes the full voice-over block by block without losing context, batches scenes by 15, and prepares English prompts ready for editing.',
    savedProjectsLink: 'Open your saved projects',
    heroBadgeLeft: 'Voice-over · 1–120 min',
    heroBadgeRight: 'Freemium & BYOK',
    topicLabel: 'Story topic or idea',
    topicPlaceholder:
      'e.g., While reading her father’s will, a sister discovers a safe deposit key and the name of a stranger who changes everything she knew about her family...',
    startersTitle: 'Quick starter ideas',
    durationTitle: 'Flexible target duration (1 to 120+ min)',
    durationFreeNote: `Free plan: 1–${FREE_MAX_DURATION_MINUTES} min · {remaining} min left this month · BYOK / Pro: 1–120 min`,
    unlockLongVideos: `Unlock ${FREE_MAX_DURATION_MINUTES + 1}–120 min`,
    wordsTarget: 'Target words',
    scenesEst: 'Est. scenes',
    chaptersAi: 'AI chapters',
    singleCall: '1 call',
    formatTitle: 'Aspect ratio',
    styleTitle: 'Visual style',
    videoEngineTitle: 'AI video engine',
    generateBtn: 'Generate full project',
    generatingBtn: 'Generating…',
    pauseBtn: 'Pause',
    resumeBtn: 'Resume generation',
    discardDraftBtn: 'Discard',
    retryBtn: 'Retry',
    pausedBannerTitle: 'Generation paused · Saved locally',
    apiKeysTitle: 'API Keys / BYOK Mode (optional)',
    apiKeysSubFree: `Free plan active (1–${FREE_MAX_DURATION_MINUTES} min) · add your own Gemini key to unlock 1–120 min`,
    apiKeysSubByok: 'BYOK mode active · 1–120 min unlocked with your personal API keys',
    apiKeysByokHint:
      'All keys entered here stay stored only in your browser (localStorage). Entering your own Gemini key unlocks every duration (1 to 120 min) immediately with no platform limits.',
    geminiKeyLabel: 'Gemini API (BYOK — unlocks 1–120 min)',
    geminiKeyHint: 'Your personal Google AI Studio key (e.g. AIza...)',
    saveKeysBtn: 'Save locally',
    clearKeysBtn: 'Clear local keys',
  },
  plans: {
    modalEyebrow: 'International plans · Cancel anytime',
    modalTitle: 'Upgrade to Pro or bring your own API key',
    modalSubtitle:
      'Unlock long-form videos up to 120 minutes, instant script translation, and full workflow access.',
    currencyLabel: 'Indicative currency',
    perMonth: '/ month',
    freeTitle: 'Free',
    freeDesc: 'Great for testing the studio and short-form narratives.',
    freeItems: [
      `1 to ${FREE_MAX_DURATION_MINUTES}-minute videos`,
      'Full script + character & location sheets',
      '.txt & .srt subtitle exports',
      'Copy prompts for all external video engines',
    ],
    byokTitle: 'BYOK Mode',
    byokDesc: 'Use your own Gemini API key and unlock every feature locally.',
    byokPrice: 'Free',
    byokItems: [
      'All durations unlocked (1 to 120 min)',
      'Project translation included',
      'Your keys stay inside this browser',
      'No app-level quota limits',
    ],
    byokCta: 'Configure my API key',
    proTitle: 'Pro',
    proDesc: 'Ready to use with no API key setup required.',
    proItems: [
      'Long-form videos from 1 to 120 minutes',
      'Translate scripts without regenerating scenes',
      'Segmented export & CapCut workflow pack',
      'Priority international support',
    ],
    proCheckoutBtn: 'Upgrade to Pro (Secure Checkout)',
    licenseTitle: 'Activate a license key',
    licensePlaceholder: 'e.g. SV10-PRO-XXXX-XXXX',
    licenseActivateBtn: 'Activate',
    licenseActiveBadge: 'Pro license active on this device',
    licenseDeactivateBtn: 'Deactivate local license',
    localPlaceholderNote:
      'Local verification ready for launch: this isolated service can be swapped for a secure payment webhook backend.',
    close: 'Close',
    payLocalBtn: 'Pay with Wave / Orange Money (FCFA)',
    payIntlBtn: 'Pay by international card',
    payIntlWithCurrencyBtn: 'Pay by international card (USD / EUR)',
    prelaunchNotice:
      'Payments opening soon — use your Gemini BYOK API key for free in the meantime',
    prelaunchOpenByokBtn: 'Open BYOK mode',
    licenseVerifyingBtn: 'Verifying…',
    licenseExpiresUntil: 'valid until',
    licenseEmptyKey: 'Please enter a license key.',
    licenseExpired: 'This license key has expired.',
    licenseTimeout: 'License server timed out after 15s. Please try again.',
    licenseNetworkError: 'Unable to reach the license verification server.',
    licenseEndpointInvalid: 'The license server URL must be a valid HTTPS address.',
    payNabooBtn: 'Pay with NabooPay (Wave · Orange Money)',
    payNabooLoadingBtn: 'Preparing checkout…',
    nabooNotConfiguredNotice:
      'NabooPay server relay not configured — use your Gemini BYOK API key for free in the meantime',
    nabooTimeoutError: 'NabooPay relay timed out after 60s. Please try again.',
    nabooNetworkError: 'Unable to start NabooPay checkout right now.',
    nabooInvalidEndpoint: 'The NabooPay relay URL must be a valid HTTPS address.',
    nabooInvalidCheckoutUrl: 'The checkout link returned by the server is invalid.',
    nabooRedirectFallback: 'If the redirect does not start automatically:',
    nabooOpenCheckoutBtn: 'Open NabooPay checkout',
  },
  pro: {
    title: 'Create long narrated videos on a small budget',
    subtitle:
      'Start for free, then unlock 1 to 120-minute scripts whenever you need them. No forced subscription.',
    pass7: {
      name: '7-Day Pass',
      desc: 'Best for a quick test or finishing a few videos this week. One-time pass, no auto-renewal.',
      period: 'one-time pass',
      cta: 'Choose 7-Day Pass',
    },
    monthly: {
      name: 'Pro Monthly',
      badge: 'Recommended',
      desc: 'Built for weekly creators: 1 to 120-min scripts, full .txt and .srt export, one-click copy for all prompts, and multi-language translation.',
      period: '/ month',
      cta: 'Upgrade to Pro Monthly',
    },
    annual: {
      name: 'Pro Annual',
      badge: '4 months free',
      desc: 'Get 4 months free and keep creating all year at the lowest rate.',
      period: '/ year',
      cta: 'Choose Pro Annual',
    },
    trustNote:
      'Cancel anytime, no lock-in. You can also connect your own API key (BYOK) to avoid extra fees. Budget Mode keeps paid video clips for your hook only so you spend less.',
    byokBannerTitle: 'BYOK Mode — Use my own API key (no extra fees)',
    byokBannerActiveTitle: 'BYOK Mode active — 1 to 120 min unlocked',
    byokBannerDesc:
      `Free plan included by default (1 to ${FREE_MAX_DURATION_MINUTES}-min videos, .txt / .srt exports, and prompt copy).`,
  },
  projects: {
    translateBtn: 'Translate project to another language',
    translateLockedHint: 'Pro / BYOK',
  },
  footer: {
    tagline: 'Studio Vidéo 10+ · Local autosave · CapCut ready',
    terms: 'Terms of Use',
    privacy: 'Privacy Policy',
    support: 'Support',
    currency: 'Currency',
  },
  viral: {
    panelTitle: 'Learn from a viral video or channel',
    panelSubtitle: 'Paste any video or channel link (YouTube, TikTok, Instagram, Facebook) — 100% original',
    introText:
      'Paste a specific video URL to break down its storytelling mechanics and create an original pitch, or a channel/profile URL for a full strategy audit and 5 ready-to-launch ideas.',
    urlLabel: 'Video or channel link (YouTube, Shorts, TikTok, Reels, Facebook)',
    urlPlaceholder: 'https://www.youtube.com/watch?v=... or https://www.youtube.com/@channel',
    modeVideo: 'Single video',
    modeChannel: 'Channel / Profile',
    detectedBadgeVideo: 'Video link detected',
    detectedBadgeChannel: 'Channel / Profile detected',
    detectedBadgeUnknown: 'Platform not recognized',
    settingsToggle: 'Relay & YouTube API (optional)',
    settingsHint:
      'These optional settings stay saved locally in your browser (localStorage). Without them, manual paste and screenshot upload still work.',
    transcriptEndpointLabel: 'TRANSCRIPT_ENDPOINT (external subtitle relay)',
    transcriptEndpointPlaceholder: 'https://your-relay.example.com/transcript',
    youtubeApiKeyLabel: 'YOUTUBE_API_KEY (Data API v3 for channel stats)',
    youtubeApiKeyPlaceholder: 'AIza...',
    settingsSaveBtn: 'Save',
    settingsSavedToast: 'Link settings saved locally.',
    fetchVideoBtn: 'Fetch video info',
    fetchingVideoBtn: 'Fetching…',
    fetchRelaySuccess: 'Title and transcript retrieved via relay.',
    fetchOembedSuccess: 'Public title and thumbnail retrieved from YouTube.',
    fetchFallbackNote: 'Automatic extraction unavailable: follow the 3 quick steps below to paste subtitles.',
    manualStepsTitle: 'Paste transcript or import audio/video (3 steps)',
    manualStep1: '1. On YouTube: click “...” → “Show transcript” (or use TikTok / CapCut captions).',
    manualStep2: '2. Select and copy the transcript text.',
    manualStep3: '3. Paste it below or attach your reference audio/video file.',
    videoTitleLabel: 'Reference video title',
    videoTitlePlaceholder: 'e.g. He discovers a hidden door beneath his home…',
    pasteTranscriptLabel: 'Transcript, summary, or description',
    pasteTranscriptPlaceholder: 'Paste the full transcript or detailed summary here…',
    importAudioVideoBtn: 'Import audio / video',
    mediaSelectedNote: 'File selected (pasting transcript text gives best results)',
    thumbnailAddBtn: 'Thumbnail (optional)',
    thumbnailChangeBtn: 'Change thumbnail',
    refScriptHeading: 'Extracted reference script',
    copyRefScriptBtn: 'Copy reference script',
    copiedToast: 'Reference script copied.',
    analyzeOriginalBtn: 'Analyze & create original version',
    analyzingBtn: 'Analyzing…',
    analyzeSuccessToast: 'Narrative structure analyzed and original story created.',
    pillarHook: 'Hook (0–15s)',
    pillarTension: 'Tension escalation',
    pillarTurningPoint: 'Turning point',
    pillarPacing: 'Scene pacing',
    pillarEmotion: 'Emotional angle',
    pillarThumbnail: 'Thumbnail visual insight',
    originalProposalEyebrow: '100% original proposal',
    prefillTopicBtn: 'Pre-fill topic',
    prefilledToast: 'Original story idea pre-filled in the topic field.',
    channelNameLabel: 'Channel / Profile name (optional)',
    channelNamePlaceholder: 'e.g. Midnight Tales',
    loadYoutubeBtn: 'Load via YouTube API',
    loadingYoutubeBtn: 'Loading…',
    youtubeNoKeyHint:
      'Add your YOUTUBE_API_KEY in settings above to auto-load the latest 10 YouTube videos, or paste 3–10 titles below.',
    youtubeLoadedToast: 'recent videos loaded from YouTube.',
    channelTitlesLabel: '3 to 10 recent video titles (one per line)',
    channelTitlesPlaceholder: 'Title 1 (optional: duration, views)\nTitle 2\nTitle 3…',
    screenshotAddBtn: 'Channel grid screenshot',
    screenshotChangeBtn: 'Change screenshot',
    runAuditBtn: 'Run channel audit',
    auditingBtn: 'Auditing…',
    auditSuccessToast: 'Channel audit complete with 5 original ideas.',
    auditThemesHeading: 'Recurring themes',
    auditFormatHeading: 'Winning format & duration',
    auditStyleHeading: 'Title & thumbnail style',
    auditCadenceHeading: 'Recommended cadence',
    auditIdeasHeading: '5 original ideas ready to launch',
    auditLaunchIdeaBtn: 'Use this idea',
    openApiKeysBtn: 'Open API Keys',
    invalidImageErr: 'Please select a valid image file.',
    imageTooLargeErr: 'Image too large (5 MB max).',
    videoMinInputErr: 'Provide a title or at least 20 characters of transcript / summary.',
    channelMinInputErr: 'Paste a few recent video titles or upload a channel screenshot.',
  },
};

const ES: TranslationDict = {
  ...EN,
  nav: {
    create: 'Crear',
    sheets: 'Fichas',
    script: 'Guion',
    scenes: 'Escenas',
    edit: 'Montaje',
    projects: 'Proyectos',
    creer: 'Crear',
    fiches: 'Fichas',
    montage: 'Montaje',
    projets: 'Mis proyectos',
    projetsShort: 'Proyectos',
  },
  hero: {
    title: 'Prepara historias de 1 a 120 minutos con rostros coherentes.',
  },
  btn: {
    generate: 'Generar proyecto completo',
    copyAll: 'Copiar todo',
    exportTxt: 'Exportar (.txt)',
    exportSrt: 'Subtítulos (.srt)',
  },
  empty: {
    title: 'Ningún proyecto abierto',
    descSheets: 'Crea o abre un proyecto para ver y editar las fichas de personajes y escenarios.',
    descScript: 'Crea o abre un proyecto para leer, escuchar y exportar tu guion narrado.',
    descScenes: 'Crea o abre un proyecto para explorar las escenas y copiar los prompts de video IA.',
    descEdit: 'Crea o abre un proyecto para montar tus imágenes, voz en off y subtítulos.',
    ctaCreate: 'Crear un proyecto',
    ctaOpen: 'Abrir un proyecto',
  },
  header: {
    ...EN.header,
    packFull: 'Descargar paquete completo (.txt)',
    packShort: 'Paquete (.txt)',
    packTiny: 'Pack .txt',
    myProjects: 'Mis proyectos',
    upgradeBtn: 'Pasar a Pro',
    planFree: 'Gratis',
    planByok: 'BYOK',
    planPro: 'Pro',
    uiLanguageLabel: 'Idioma de la interfaz',
  },
  alerts: {
    ...EN.alerts,
    needProjectFirst: 'Genera o abre primero un proyecto para acceder a esta sección.',
    topicTooShort: 'Describe brevemente tu idea antes de iniciar la generación.',
    durationLockedFree: `El plan Gratis llega hasta ${FREE_MAX_DURATION_MINUTES} min. Pasa a Pro o añade tu clave Gemini (BYOK) para desbloquear hasta 120 min.`,
    translateLockedFree: 'La traducción de proyectos requiere el plan Pro o BYOK.',
    pausedToast: 'Generación en pausa. Puedes reanudar en cualquier momento.',
    draftDiscarded: 'Borrador eliminado.',
    packDownloaded: 'Paquete completo descargado (.txt).',
    apiKeysSaved: 'Claves API guardadas localmente en este navegador.',
    apiKeysCleared: 'Claves locales eliminadas.',
    licenseActivated: 'Licencia Pro activada en este navegador.',
    licenseInvalid: 'Clave de licencia inválida (ej. SV10-PRO-...).',
    licenseDeactivated: 'Licencia Pro desactivada.',
  },
  create: {
    ...EN.create,
    eyebrow: 'Historias narradas · 1 a 120 min · CapCut',
    heroTitle: 'Prepara historias de 1 a 120 minutos con rostros coherentes.',
    heroSubtitle:
      'Elige cualquier duración. El estudio planifica todos los capítulos, escribe el guion por bloques sin perder memoria, divide las escenas en lotes de 15 y genera prompts en inglés.',
    savedProjectsLink: 'Ver tus proyectos guardados',
    topicLabel: 'Tema o idea de la historia',
    startersTitle: 'Ideas rápidas',
    durationTitle: 'Duración libre (1 a 120+ min)',
    durationFreeNote: `Plan Gratis: 1–${FREE_MAX_DURATION_MINUTES} min · {remaining} min restantes este mes · BYOK / Pro: 1–120 min`,
    unlockLongVideos: `Desbloquear ${FREE_MAX_DURATION_MINUTES + 1}–120 min`,
    wordsTarget: 'Palabras meta',
    scenesEst: 'Escenas est.',
    chaptersAi: 'Capítulos IA',
    singleCall: '1 llamada',
    formatTitle: 'Formato',
    styleTitle: 'Estilo visual',
    videoEngineTitle: 'Motor de video IA',
    generateBtn: 'Generar proyecto completo',
    generatingBtn: 'Generando…',
    pauseBtn: 'Pausar',
    resumeBtn: 'Reanudar generación',
    discardDraftBtn: 'Descartar',
    retryBtn: 'Reintentar',
    pausedBannerTitle: 'Generación en pausa · Guardado local',
    apiKeysTitle: 'Claves API / Modo BYOK (opcional)',
    saveKeysBtn: 'Guardar localmente',
    clearKeysBtn: 'Borrar claves locales',
  },
  plans: {
    ...EN.plans,
    modalEyebrow: 'Planes internacionales · Sin permanencia',
    modalTitle: 'Pasar a Pro o usar tu propia clave API',
    currencyLabel: 'Moneda indicativa',
    perMonth: '/ mes',
    freeTitle: 'Gratis',
    byokTitle: 'Modo BYOK',
    byokPrice: 'Gratis',
    byokCta: 'Configurar mi clave API',
    proTitle: 'Pro',
    proCheckoutBtn: 'Pasar a Pro (Pago seguro)',
    licenseTitle: 'Activar una clave de licencia',
    licenseActivateBtn: 'Activar',
    licenseActiveBadge: 'Licencia Pro activa en este dispositivo',
    licenseDeactivateBtn: 'Desactivar licencia local',
    close: 'Cerrar',
    payLocalBtn: 'Pagar con Wave / Orange Money (FCFA)',
    payIntlBtn: 'Pagar con tarjeta internacional',
    payIntlWithCurrencyBtn: 'Pagar con tarjeta internacional (USD / EUR)',
    prelaunchNotice:
      'Pagos disponibles pronto — mientras tanto usa tu clave API Gemini BYOK gratis',
    prelaunchOpenByokBtn: 'Abrir modo BYOK',
    licenseVerifyingBtn: 'Verificando…',
    licenseExpiresUntil: 'válida hasta el',
    licenseEmptyKey: 'Introduce una clave de licencia.',
    licenseExpired: 'Esta clave de licencia ha caducado.',
    licenseTimeout: 'El servidor de licencias no respondió a tiempo (15 s). Inténtalo de nuevo.',
    licenseNetworkError: 'No se pudo conectar con el servidor de verificación de licencias.',
    licenseEndpointInvalid: 'La URL del servidor de licencias debe ser una dirección HTTPS válida.',
    payNabooBtn: 'Pagar con NabooPay (Wave · Orange Money)',
    payNabooLoadingBtn: 'Preparando el pago…',
    nabooNotConfiguredNotice:
      'Servidor relais NabooPay no configurado — mientras tanto usa tu clave API Gemini BYOK gratis',
    nabooTimeoutError: 'El servidor NabooPay no respondió a tiempo (60 s). Inténtalo de nuevo.',
    nabooNetworkError: 'No se pudo iniciar el pago con NabooPay en este momento.',
    nabooInvalidEndpoint: 'La URL del servidor NabooPay debe ser una dirección HTTPS válida.',
    nabooInvalidCheckoutUrl: 'El enlace de pago devuelto por el servidor no es válido.',
    nabooRedirectFallback: 'Si la redirección no comienza automáticamente:',
    nabooOpenCheckoutBtn: 'Abrir pago NabooPay',
  },
  pro: {
    title: 'Crea videos largos narrados con poco presupuesto',
    subtitle:
      'Empieza gratis y desbloquea guiones de 1 a 120 minutos cuando lo necesites. Sin suscripción forzada.',
    pass7: {
      name: 'Pase de 7 días',
      desc: 'Ideal para probar o terminar algunos videos esta semana. Pago único, sin renovación automática.',
      period: 'pago único',
      cta: 'Elegir Pase de 7 días',
    },
    monthly: {
      name: 'Pro Mensual',
      badge: 'Recomendado',
      desc: 'Pensado para publicar cada semana: guiones de 1 a 120 min, exportación completa (.txt y .srt), copia de todos los prompts en un clic y traducción multilingüe.',
      period: '/ mes',
      cta: 'Pasar a Pro Mensual',
    },
    annual: {
      name: 'Pro Anual',
      badge: '4 meses gratis',
      desc: 'Llévate 4 meses gratis y crea todo el año al precio más bajo.',
      period: '/ año',
      cta: 'Elegir Pro Anual',
    },
    trustNote:
      'Cancela cuando quieras, sin permanencia. También puedes conectar tu propia clave API (BYOK) para evitar gastos extra. El modo económico reserva los clips de video de pago solo para el gancho.',
    byokBannerTitle: 'Modo BYOK — Usar mi propia clave API (sin coste extra)',
    byokBannerActiveTitle: 'Modo BYOK activo — 1 a 120 min desbloqueados',
    byokBannerDesc:
      `Plan Gratis incluido por defecto (videos de 1 a ${FREE_MAX_DURATION_MINUTES} min, exportación .txt / .srt y copia de prompts).`,
  },
  projects: {
    translateBtn: 'Traducir el proyecto a otro idioma',
    translateLockedHint: 'Pro / BYOK',
  },
  footer: {
    tagline: 'Studio Vidéo 10+ · Guardado local · Listo para CapCut',
    terms: 'Términos de uso',
    privacy: 'Política de privacidad',
    support: 'Soporte',
    currency: 'Moneda',
  },
  viral: {
    panelTitle: 'Inspirarse en un video viral o canal',
    panelSubtitle: 'Pega un enlace de video o canal (YouTube, TikTok, Instagram, Facebook) — 100 % original',
    introText:
      'Pega un enlace de video concreto para analizar su estructura narrativa y crear una historia original, o un enlace de canal/perfil para obtener una auditoría con 5 ideas listas.',
    urlLabel: 'Enlace de video o canal (YouTube, Shorts, TikTok, Reels, Facebook)',
    urlPlaceholder: 'https://www.youtube.com/watch?v=... o https://www.youtube.com/@canal',
    modeVideo: 'Video concreto',
    modeChannel: 'Canal / Perfil',
    detectedBadgeVideo: 'Video detectado',
    detectedBadgeChannel: 'Canal / Perfil detectado',
    detectedBadgeUnknown: 'Plataforma no reconocida',
    settingsToggle: 'Relay y YouTube API (opcional)',
    settingsHint:
      'Estos ajustes opcionales se guardan solo en tu navegador (localStorage). Sin ellos, puedes pegar títulos o subir una captura.',
    transcriptEndpointLabel: 'TRANSCRIPT_ENDPOINT (relay externo de subtítulos)',
    transcriptEndpointPlaceholder: 'https://mi-relay.ejemplo.com/transcript',
    youtubeApiKeyLabel: 'YOUTUBE_API_KEY (Data API v3 para canales)',
    youtubeApiKeyPlaceholder: 'AIza...',
    settingsSaveBtn: 'Guardar',
    settingsSavedToast: 'Ajustes de enlaces guardados localmente.',
    fetchVideoBtn: 'Obtener datos',
    fetchingVideoBtn: 'Obteniendo…',
    fetchRelaySuccess: 'Título y transcripción recuperados mediante relay.',
    fetchOembedSuccess: 'Título y miniatura públicos obtenidos de YouTube.',
    fetchFallbackNote: 'Extracción automática no disponible: sigue los 3 pasos siguientes para pegar los subtítulos.',
    manualStepsTitle: 'Pegar la transcripción o importar audio/video (3 pasos)',
    manualStep1: '1. En YouTube: pulsa «...» → «Mostrar transcripción» (o usa los subtítulos de TikTok / CapCut).',
    manualStep2: '2. Selecciona y copia el texto.',
    manualStep3: '3. Pégalo abajo o adjunta tu archivo de audio/video de referencia.',
    videoTitleLabel: 'Título del video de referencia',
    videoTitlePlaceholder: 'Ej. Descubre una puerta secreta bajo su casa…',
    pasteTranscriptLabel: 'Transcripción, resumen o descripción',
    pasteTranscriptPlaceholder: 'Pega aquí la transcripción completa o el resumen…',
    importAudioVideoBtn: 'Importar audio / video',
    mediaSelectedNote: 'Archivo seleccionado (pegar la transcripción da mejores resultados)',
    thumbnailAddBtn: 'Miniatura (opcional)',
    thumbnailChangeBtn: 'Cambiar miniatura',
    refScriptHeading: 'Guion de referencia extraído',
    copyRefScriptBtn: 'Copiar guion de referencia',
    copiedToast: 'Guion de referencia copiado.',
    analyzeOriginalBtn: 'Analizar y crear versión original',
    analyzingBtn: 'Analizando…',
    analyzeSuccessToast: 'Estructura analizada y propuesta original generada.',
    pillarHook: 'Gancho (0–15 s)',
    pillarTension: 'Escalada de tensión',
    pillarTurningPoint: 'Giro narrativo',
    pillarPacing: 'Ritmo de escenas',
    pillarEmotion: 'Ángulo emocional',
    pillarThumbnail: 'Lección visual miniatura',
    originalProposalEyebrow: 'Propuesta 100 % original',
    prefillTopicBtn: 'Rellenar tema',
    prefilledToast: 'Idea original rellenada en el campo tema.',
    channelNameLabel: 'Nombre del canal / perfil (opcional)',
    channelNamePlaceholder: 'Ej. Relatos Nocturnos',
    loadYoutubeBtn: 'Cargar con YouTube API',
    loadingYoutubeBtn: 'Cargando…',
    youtubeNoKeyHint:
      'Añade tu YOUTUBE_API_KEY arriba para cargar los 10 últimos videos de YouTube, o pega 3 a 10 títulos abajo.',
    youtubeLoadedToast: 'videos recientes cargados desde YouTube.',
    channelTitlesLabel: 'Títulos de 3 a 10 videos recientes (uno por línea)',
    channelTitlesPlaceholder: 'Título 1 (opcional: duración, vistas)\nTítulo 2\nTítulo 3…',
    screenshotAddBtn: 'Captura del canal',
    screenshotChangeBtn: 'Cambiar captura',
    runAuditBtn: 'Lanzar auditoría del canal',
    auditingBtn: 'Auditando…',
    auditSuccessToast: 'Auditoría completada con 5 ideas originales.',
    auditThemesHeading: 'Temas recurrentes',
    auditFormatHeading: 'Formato y duración ganadores',
    auditStyleHeading: 'Estilo de títulos y miniaturas',
    auditCadenceHeading: 'Cadencia recomendada',
    auditIdeasHeading: '5 ideas originales listas para lanzar',
    auditLaunchIdeaBtn: 'Usar esta idea',
    openApiKeysBtn: 'Abrir Claves API',
    invalidImageErr: 'Selecciona un archivo de imagen válido.',
    imageTooLargeErr: 'Imagen demasiado grande (máximo 5 MB).',
    videoMinInputErr: 'Añade un título o al menos 20 caracteres de transcripción / resumen.',
    channelMinInputErr: 'Pega algunos títulos recientes o sube una captura del canal.',
  },
};

const PT: TranslationDict = {
  ...EN,
  nav: {
    create: 'Criar',
    sheets: 'Fichas',
    script: 'Roteiro',
    scenes: 'Cenas',
    edit: 'Edição',
    projects: 'Projetos',
    creer: 'Criar',
    fiches: 'Fichas',
    montage: 'Edição',
    projets: 'Meus projetos',
    projetsShort: 'Projetos',
  },
  hero: {
    title: 'Prepare histórias de 1 a 120 minutos com rostos consistentes.',
  },
  btn: {
    generate: 'Gerar projeto completo',
    copyAll: 'Copiar tudo',
    exportTxt: 'Exportar (.txt)',
    exportSrt: 'Legendas (.srt)',
  },
  empty: {
    title: 'Nenhum projeto aberto',
    descSheets: 'Crie ou abra um projeto para consultar e editar as fichas de personagens e cenários.',
    descScript: 'Crie ou abra um projeto para ler, ouvir e exportar seu roteiro narrado.',
    descScenes: 'Crie ou abra um projeto para ver as cenas e copiar os prompts de vídeo IA.',
    descEdit: 'Crie ou abra um projeto para montar suas imagens, narração e legendas.',
    ctaCreate: 'Criar um projeto',
    ctaOpen: 'Abrir um projeto',
  },
  header: {
    ...EN.header,
    packFull: 'Baixar pacote completo (.txt)',
    packShort: 'Pacote (.txt)',
    packTiny: 'Pack .txt',
    myProjects: 'Meus projetos',
    upgradeBtn: 'Assinar Pro',
    planFree: 'Grátis',
    planByok: 'BYOK',
    planPro: 'Pro',
    uiLanguageLabel: 'Idioma da interface',
  },
  alerts: {
    ...EN.alerts,
    needProjectFirst: 'Gere ou abra um projeto primeiro para acessar esta seção.',
    topicTooShort: 'Descreva brevemente sua ideia antes de iniciar a geração.',
    durationLockedFree: `O plano Grátis é limitado a ${FREE_MAX_DURATION_MINUTES} min. Assine o Pro ou insira sua chave Gemini (BYOK) para liberar até 120 min.`,
    translateLockedFree: 'A tradução de projetos requer o plano Pro ou BYOK.',
    pausedToast: 'Geração pausada. Você pode retomar quando quiser.',
    draftDiscarded: 'Rascunho descartado.',
    packDownloaded: 'Pacote completo baixado (.txt).',
    apiKeysSaved: 'Chaves API salvas localmente neste navegador.',
    apiKeysCleared: 'Chaves locais removidas.',
    licenseActivated: 'Licença Pro ativada neste navegador.',
    licenseInvalid: 'Chave de licença inválida (ex. SV10-PRO-...).',
    licenseDeactivated: 'Licença Pro desativada.',
  },
  create: {
    ...EN.create,
    eyebrow: 'Histórias narradas · 1 a 120 min · CapCut',
    heroTitle: 'Prepare histórias de 1 a 120 minutos com rostos consistentes.',
    heroSubtitle:
      'Escolha qualquer duração. O estúdio planeja todos os capítulos, escreve o roteiro em blocos sem perder o contexto, divide as cenas em lotes de 15 e gera prompts em inglês.',
    savedProjectsLink: 'Abrir seus projetos salvos',
    topicLabel: 'Tema ou ideia da história',
    startersTitle: 'Ideias rápidas',
    durationTitle: 'Duração livre (1 a 120+ min)',
    durationFreeNote: `Plano Grátis: 1–${FREE_MAX_DURATION_MINUTES} min · {remaining} min restantes neste mês · BYOK / Pro: 1–120 min`,
    unlockLongVideos: `Liberar ${FREE_MAX_DURATION_MINUTES + 1}–120 min`,
    wordsTarget: 'Meta de palavras',
    scenesEst: 'Cenas est.',
    chaptersAi: 'Capítulos IA',
    singleCall: '1 chamada',
    formatTitle: 'Formato',
    styleTitle: 'Estilo visual',
    videoEngineTitle: 'Motor de vídeo IA',
    generateBtn: 'Gerar projeto completo',
    generatingBtn: 'Gerando…',
    pauseBtn: 'Pausar',
    resumeBtn: 'Retomar geração',
    discardDraftBtn: 'Descartar',
    retryBtn: 'Tentar novamente',
    pausedBannerTitle: 'Geração pausada · Salvo localmente',
    apiKeysTitle: 'Chaves API / Modo BYOK (opcional)',
    saveKeysBtn: 'Salvar localmente',
    clearKeysBtn: 'Limpar chaves locais',
  },
  plans: {
    ...EN.plans,
    modalEyebrow: 'Planos internacionais · Sem fidelidade',
    modalTitle: 'Assinar Pro ou usar sua própria chave API',
    currencyLabel: 'Moeda indicativa',
    perMonth: '/ mês',
    freeTitle: 'Grátis',
    byokTitle: 'Modo BYOK',
    byokPrice: 'Grátis',
    byokCta: 'Configurar minha chave API',
    proTitle: 'Pro',
    proCheckoutBtn: 'Assinar Pro (Pagamento seguro)',
    licenseTitle: 'Ativar uma chave de licença',
    licenseActivateBtn: 'Ativar',
    licenseActiveBadge: 'Licença Pro ativa neste dispositivo',
    licenseDeactivateBtn: 'Desativar licença local',
    close: 'Fechar',
    payLocalBtn: 'Pagar com Wave / Orange Money (FCFA)',
    payIntlBtn: 'Pagar com cartão internacional',
    payIntlWithCurrencyBtn: 'Pagar com cartão internacional (USD / EUR)',
    prelaunchNotice:
      'Pagamentos em breve — enquanto isso use sua chave API Gemini BYOK grátis',
    prelaunchOpenByokBtn: 'Abrir modo BYOK',
    licenseVerifyingBtn: 'Verificando…',
    licenseExpiresUntil: 'válida até',
    licenseEmptyKey: 'Informe uma chave de licença.',
    licenseExpired: 'Esta chave de licença expirou.',
    licenseTimeout: 'O servidor de licenças não respondeu a tempo (15 s). Tente novamente.',
    licenseNetworkError: 'Não foi possível acessar o servidor de verificação de licenças.',
    licenseEndpointInvalid: 'A URL do servidor de licenças deve ser um endereço HTTPS válido.',
    payNabooBtn: 'Pagar com NabooPay (Wave · Orange Money)',
    payNabooLoadingBtn: 'Preparando pagamento…',
    nabooNotConfiguredNotice:
      'Servidor relais NabooPay não configurado — enquanto isso use sua chave API Gemini BYOK grátis',
    nabooTimeoutError: 'O servidor NabooPay não respondeu a tempo (60 s). Tente novamente.',
    nabooNetworkError: 'Não foi possível iniciar o pagamento com NabooPay agora.',
    nabooInvalidEndpoint: 'A URL do servidor NabooPay deve ser um endereço HTTPS válido.',
    nabooInvalidCheckoutUrl: 'O link de pagamento retornado pelo servidor é inválido.',
    nabooRedirectFallback: 'Se o redirecionamento não iniciar automaticamente:',
    nabooOpenCheckoutBtn: 'Abrir pagamento NabooPay',
  },
  pro: {
    title: 'Crie vídeos longos narrados gastando pouco',
    subtitle:
      'Comece grátis e desbloqueie roteiros de 1 a 120 minutos quando precisar. Sem assinatura forçada.',
    pass7: {
      name: 'Passe de 7 dias',
      desc: 'Ideal para testar ou finalizar alguns vídeos nesta semana. Pagamento único, sem renovação automática.',
      period: 'pagamento único',
      cta: 'Escolher Passe de 7 dias',
    },
    monthly: {
      name: 'Pro Mensal',
      badge: 'Recomendado',
      desc: 'Feito para quem publica toda semana: roteiros de 1 a 120 min, exportação completa (.txt e .srt), cópia de todos os prompts em um clique e tradução em vários idiomas.',
      period: '/ mês',
      cta: 'Assinar Pro Mensal',
    },
    annual: {
      name: 'Pro Anual',
      badge: '4 meses grátis',
      desc: 'Ganhe 4 meses grátis e continue criando o ano inteiro pelo menor valor.',
      period: '/ ano',
      cta: 'Escolher Pro Anual',
    },
    trustNote:
      'Cancele quando quiser, sem fidelidade. Você também pode conectar sua própria chave API (BYOK) para evitar custos extras. O modo econômico reserva clipes de vídeo pagos apenas para o gancho.',
    byokBannerTitle: 'Modo BYOK — Usar minha própria chave API (sem custo extra)',
    byokBannerActiveTitle: 'Modo BYOK ativo — 1 a 120 min liberados',
    byokBannerDesc:
      `Plano Grátis incluído por padrão (vídeos de 1 a ${FREE_MAX_DURATION_MINUTES} min, exportação .txt / .srt e cópia de prompts).`,
  },
  projects: {
    translateBtn: 'Traduzir o projeto para outro idioma',
    translateLockedHint: 'Pro / BYOK',
  },
  footer: {
    tagline: 'Studio Vidéo 10+ · Salvamento local · Pronto para CapCut',
    terms: 'Termos de uso',
    privacy: 'Política de privacidade',
    support: 'Suporte',
    currency: 'Moeda',
  },
  viral: {
    panelTitle: 'Inspirar-se em um vídeo viral ou canal',
    panelSubtitle: 'Cole um link de vídeo ou canal (YouTube, TikTok, Instagram, Facebook) — 100% original',
    introText:
      'Cole o link de um vídeo para desmontar a estrutura narrativa e gerar uma versão original, ou o link de um canal/perfil para uma auditoria completa com 5 ideias prontas.',
    urlLabel: 'Link de vídeo ou canal (YouTube, Shorts, TikTok, Reels, Facebook)',
    urlPlaceholder: 'https://www.youtube.com/watch?v=... ou https://www.youtube.com/@canal',
    modeVideo: 'Vídeo específico',
    modeChannel: 'Canal / Perfil',
    detectedBadgeVideo: 'Vídeo detectado',
    detectedBadgeChannel: 'Canal / Perfil detectado',
    detectedBadgeUnknown: 'Plataforma não reconhecida',
    settingsToggle: 'Relay e YouTube API (opcional)',
    settingsHint:
      'Estes ajustes opcionais ficam salvos apenas no navegador (localStorage). Sem eles, você pode colar títulos ou enviar uma captura.',
    transcriptEndpointLabel: 'TRANSCRIPT_ENDPOINT (relay externo de legendas)',
    transcriptEndpointPlaceholder: 'https://seu-relay.exemplo.com/transcript',
    youtubeApiKeyLabel: 'YOUTUBE_API_KEY (Data API v3 para canais)',
    youtubeApiKeyPlaceholder: 'AIza...',
    settingsSaveBtn: 'Salvar',
    settingsSavedToast: 'Configurações de links salvas localmente.',
    fetchVideoBtn: 'Buscar informações',
    fetchingVideoBtn: 'Buscando…',
    fetchRelaySuccess: 'Título e transcrição carregados pelo relay.',
    fetchOembedSuccess: 'Título e miniatura públicos obtidos do YouTube.',
    fetchFallbackNote: 'Extração automática indisponível: siga os 3 passos abaixo para colar as legendas.',
    manualStepsTitle: 'Colar a transcrição ou importar áudio/vídeo (3 passos)',
    manualStep1: '1. No YouTube: clique em “...” → “Mostrar transcrição” (ou use as legendas do TikTok / CapCut).',
    manualStep2: '2. Selecione e copie o texto.',
    manualStep3: '3. Cole abaixo ou anexe seu arquivo de áudio/vídeo de referência.',
    videoTitleLabel: 'Título do vídeo de referência',
    videoTitlePlaceholder: 'Ex.: Ele descobre uma porta secreta sob a casa…',
    pasteTranscriptLabel: 'Transcrição, resumo ou descrição',
    pasteTranscriptPlaceholder: 'Cole aqui a transcrição completa ou o resumo…',
    importAudioVideoBtn: 'Importar áudio / vídeo',
    mediaSelectedNote: 'Arquivo selecionado (colar a transcrição garante melhor análise)',
    thumbnailAddBtn: 'Miniatura (opcional)',
    thumbnailChangeBtn: 'Trocar miniatura',
    refScriptHeading: 'Roteiro de referência extraído',
    copyRefScriptBtn: 'Copiar roteiro de referência',
    copiedToast: 'Roteiro de referência copiado.',
    analyzeOriginalBtn: 'Analisar e criar versão original',
    analyzingBtn: 'Analisando…',
    analyzeSuccessToast: 'Estrutura analisada e história original criada.',
    pillarHook: 'Gancho (0–15 s)',
    pillarTension: 'Escalada de tensão',
    pillarTurningPoint: 'Virada narrativa',
    pillarPacing: 'Ritmo das cenas',
    pillarEmotion: 'Ângulo emocional',
    pillarThumbnail: 'Lição visual da miniatura',
    originalProposalEyebrow: 'Proposta 100% original',
    prefillTopicBtn: 'Preencher tema',
    prefilledToast: 'Ideia original preenchida no campo de tema.',
    channelNameLabel: 'Nome do canal / perfil (opcional)',
    channelNamePlaceholder: 'Ex.: Histórias da Noite',
    loadYoutubeBtn: 'Carregar via YouTube API',
    loadingYoutubeBtn: 'Carregando…',
    youtubeNoKeyHint:
      'Adicione sua YOUTUBE_API_KEY acima para buscar os 10 últimos vídeos do YouTube, ou cole 3 a 10 títulos abaixo.',
    youtubeLoadedToast: 'vídeos recentes carregados do YouTube.',
    channelTitlesLabel: 'Títulos de 3 a 10 vídeos recentes (um por linha)',
    channelTitlesPlaceholder: 'Título 1 (opcional: duração, views)\nTítulo 2\nTítulo 3…',
    screenshotAddBtn: 'Captura do canal',
    screenshotChangeBtn: 'Trocar captura',
    runAuditBtn: 'Executar auditoria do canal',
    auditingBtn: 'Auditando…',
    auditSuccessToast: 'Auditoria concluída com 5 ideias originais.',
    auditThemesHeading: 'Temas recorrentes',
    auditFormatHeading: 'Formato e duração vencedores',
    auditStyleHeading: 'Estilo de títulos e miniaturas',
    auditCadenceHeading: 'Cadência recomendada',
    auditIdeasHeading: '5 ideias originais prontas para lançar',
    auditLaunchIdeaBtn: 'Usar esta ideia',
    openApiKeysBtn: 'Abrir Chaves API',
    invalidImageErr: 'Selecione um arquivo de imagem válido.',
    imageTooLargeErr: 'Imagem muito grande (máximo 5 MB).',
    videoMinInputErr: 'Informe um título ou pelo menos 20 caracteres de transcrição / resumo.',
    channelMinInputErr: 'Cole alguns títulos recentes ou envie uma captura do canal.',
  },
};

const AR: TranslationDict = {
  ...EN,
  nav: {
    create: 'إنشاء',
    sheets: 'البطاقات',
    script: 'النص',
    scenes: 'المشاهد',
    edit: 'المونتاج',
    projects: 'المشاريع',
    creer: 'إنشاء',
    fiches: 'البطاقات',
    montage: 'المونتاج',
    projets: 'مشاريعي',
    projetsShort: 'المشاريع',
  },
  hero: {
    title: 'حضّر قصصاً من 1 إلى 120 دقيقة بملامح متناسقة.',
  },
  btn: {
    generate: 'إنشاء المشروع الكامل',
    copyAll: 'نسخ الكل',
    exportTxt: 'تصدير (.txt)',
    exportSrt: 'الترجمة (.srt)',
  },
  empty: {
    title: 'لا يوجد مشروع مفتوح',
    descSheets: 'أنشئ مشروعاً أو افتحه لعرض وتعديل بطاقات الشخصيات والأماكن.',
    descScript: 'أنشئ مشروعاً أو افتحه لقراءة النص المسرود والاستماع إليه وتصديره.',
    descScenes: 'أنشئ مشروعاً أو افتحه لتصفح المشاهد ونسخ أوامر الفيديو بالذكاء الاصطناعي.',
    descEdit: 'أنشئ مشروعاً أو افتحه لتجميع الصور والتعليق الصوتي والترجمة.',
    ctaCreate: 'إنشاء مشروع',
    ctaOpen: 'فتح مشروع',
  },
  header: {
    ...EN.header,
    packFull: 'تنزيل الحزمة الكاملة (.txt)',
    packShort: 'الحزمة (.txt)',
    packTiny: 'حزمة .txt',
    myProjects: 'مشاريعي',
    upgradeBtn: 'الترقية إلى Pro',
    planFree: 'مجاني',
    planByok: 'BYOK',
    planPro: 'Pro',
    uiLanguageLabel: 'لغة الواجهة',
  },
  alerts: {
    ...EN.alerts,
    needProjectFirst: 'أنشئ مشروعاً أو افتحه أولاً للوصول إلى هذا القسم.',
    topicTooShort: 'اكتب فكرة القصة بإيجاز قبل بدء التوليد.',
    durationLockedFree: `الخطة المجانية محدودة بـ ${FREE_MAX_DURATION_MINUTES} دقائق. قم بالترقية إلى Pro أو أضف مفتاح Gemini الخاص بك (BYOK) لفتح حتى 120 دقيقة.`,
    translateLockedFree: 'ترجمة المشروع متاحة في خطتي Pro و BYOK.',
    pausedToast: 'تم إيقاف التوليد مؤقتاً. يمكنك الاستئناف في أي وقت.',
    draftDiscarded: 'تم حذف المسودة.',
    packDownloaded: 'تم تنزيل الحزمة الكاملة (.txt).',
    apiKeysSaved: 'تم حفظ مفاتيح API محلياً في هذا المتصفح.',
    apiKeysCleared: 'تم مسح المفاتيح المحلية.',
    licenseActivated: 'تم تفعيل ترخيص Pro على هذا المتصفح.',
    licenseInvalid: 'مفتاح الترخيص غير صالح (مثال: SV10-PRO-...).',
    licenseDeactivated: 'تم إلغاء تفعيل ترخيص Pro.',
  },
  create: {
    ...EN.create,
    eyebrow: 'إنتاج قصص صوتية · 1 إلى 120 دقيقة · CapCut',
    heroTitle: 'حضّر قصصاً من 1 إلى 120 دقيقة بملامح متناسقة.',
    heroSubtitle:
      'اختر أي مدة بحرية. يخطط الاستوديو الفصول كاملة ويكتب التعليق الصوتي دون فقدان السياق ويقسّم المشاهد على دفعات من 15 مع أوامر إنجليزية جاهزة للمونتاج.',
    savedProjectsLink: 'فتح مشاريعك المحفوظة',
    heroBadgeLeft: 'تعليق صوتي · 1–120 د',
    heroBadgeRight: 'Freemium و BYOK',
    topicLabel: 'موضوع أو فكرة القصة',
    startersTitle: 'أفكار سريعة للبداية',
    durationTitle: 'مدة مرنة (1 إلى 120+ دقيقة)',
    durationFreeNote: `الخطة المجانية: 1–${FREE_MAX_DURATION_MINUTES} د · {remaining} د متبقية هذا الشهر · BYOK / Pro: 1–120 د`,
    unlockLongVideos: `فتح ${FREE_MAX_DURATION_MINUTES + 1}–120 دقيقة`,
    wordsTarget: 'عدد الكلمات',
    scenesEst: 'المشاهد المتوقعة',
    chaptersAi: 'الفصول',
    singleCall: 'طلب واحد',
    formatTitle: 'الأبعاد',
    styleTitle: 'الأسلوب البصري',
    videoEngineTitle: 'محرك الفيديو بالذكاء الاصطناعي',
    generateBtn: 'إنشاء المشروع الكامل',
    generatingBtn: 'جارٍ التوليد…',
    pauseBtn: 'إيقاف مؤقت',
    resumeBtn: 'استئناف التوليد',
    discardDraftBtn: 'حذف المسودة',
    retryBtn: 'إعادة المحاولة',
    pausedBannerTitle: 'التوليد متوقف مؤقتاً · محفوظ محلياً',
    apiKeysTitle: 'مفاتيح API / وضع BYOK (اختياري)',
    saveKeysBtn: 'حفظ محلياً',
    clearKeysBtn: 'مسح المفاتيح المحلية',
  },
  plans: {
    ...EN.plans,
    modalEyebrow: 'خطط دولية · بدون التزام',
    modalTitle: 'الترقية إلى Pro أو استخدام مفتاح API الخاص بك',
    currencyLabel: 'العملة التقريبية',
    perMonth: '/ شهر',
    freeTitle: 'مجاني',
    byokTitle: 'وضع BYOK',
    byokPrice: 'مجاني',
    byokCta: 'إعداد مفتاح API الخاص بي',
    proTitle: 'Pro',
    proCheckoutBtn: 'الترقية إلى Pro (دفع آمن)',
    licenseTitle: 'تفعيل مفتاح الترخيص',
    licenseActivateBtn: 'تفعيل',
    licenseActiveBadge: 'ترخيص Pro مفعّل على هذا الجهاز',
    licenseDeactivateBtn: 'إلغاء الترخيص المحلي',
    close: 'إغلاق',
    payLocalBtn: 'الدفع عبر Wave / Orange Money (FCFA)',
    payIntlBtn: 'الدفع ببطاقة دولية',
    payIntlWithCurrencyBtn: 'الدفع ببطاقة دولية (USD / EUR)',
    prelaunchNotice:
      'الدفع سيفتح قريباً — استخدم مفتاح Gemini BYOK مجاناً في الوقت الحالي',
    prelaunchOpenByokBtn: 'فتح وضع BYOK',
    licenseVerifyingBtn: 'جارٍ التحقق…',
    licenseExpiresUntil: 'صالح حتى',
    licenseEmptyKey: 'يرجى إدخال مفتاح الترخيص.',
    licenseExpired: 'انتهت صلاحية مفتاح الترخيص هذا.',
    licenseTimeout: 'انتهت مهلة خادم الترخيص (15 ثانية). يرجى المحاولة مجدداً.',
    licenseNetworkError: 'تعذر الاتصال بخادم التحقق من الترخيص.',
    licenseEndpointInvalid: 'يجب أن يكون رابط خادم الترخيص بصيغة HTTPS صالحة.',
    payNabooBtn: 'الدفع عبر NabooPay (Wave · Orange Money)',
    payNabooLoadingBtn: 'جارٍ تجهيز الدفع…',
    nabooNotConfiguredNotice:
      'وسيط خادم NabooPay غير مهيأ — استخدم مفتاح Gemini BYOK مجاناً في الوقت الحالي',
    nabooTimeoutError: 'انتهت مهلة خادم NabooPay (60 ثانية). يرجى المحاولة مجدداً.',
    nabooNetworkError: 'تعذر بدء الدفع عبر NabooPay حالياً.',
    nabooInvalidEndpoint: 'يجب أن يكون رابط وسيط NabooPay بصيغة HTTPS صالحة.',
    nabooInvalidCheckoutUrl: 'رابط الدفع الذي أعاده الخادم غير صالح.',
    nabooRedirectFallback: 'إذا لم يبدأ التوجيه تلقائياً:',
    nabooOpenCheckoutBtn: 'فتح دفع NabooPay',
  },
  pro: {
    title: 'أنشئ فيديوهات طويلة مسرودة بتكلفة بسيطة',
    subtitle:
      'ابدأ مجاناً، ثم افتح النصوص من 1 إلى 120 دقيقة متى احتجت إليها. بدون اشتراك إجباري.',
    pass7: {
      name: 'باقة 7 أيام',
      desc: 'مثالية للتجربة أو إنهاء بضعة فيديوهات هذا الأسبوع. دفعة واحدة بدون تجديد تلقائي.',
      period: 'دفعة واحدة',
      cta: 'اختيار باقة 7 أيام',
    },
    monthly: {
      name: 'برو الشهري',
      badge: 'موصى به',
      desc: 'مصممة للنشر الأسبوعي: نصوص من 1 إلى 120 دقيقة، تصدير كامل (.txt و .srt)، نسخ جميع الأوامر بنقرة واحدة وترجمة متعددة اللغات.',
      period: '/ شهر',
      cta: 'الترقية إلى برو الشهري',
    },
    annual: {
      name: 'برو السنوي',
      badge: '4 أشهر مجاناً',
      desc: 'احصل على 4 أشهر مجاناً واستمر في الإبداع طوال العام بأقل سعر.',
      period: '/ سنة',
      cta: 'اختيار برو السنوي',
    },
    trustNote:
      'إلغاء في أي وقت بدون التزام. يمكنك أيضاً ربط مفتاح API الخاص بك (BYOK) لتفادي أي رسوم إضافية. الوضع الاقتصادي يخصص مقاطع الفيديو المدفوعة للمقدمة فقط لتوفير ميزانيتك.',
    byokBannerTitle: 'وضع BYOK — استخدام مفتاح API الخاص بي (بدون رسوم إضافية)',
    byokBannerActiveTitle: 'وضع BYOK مفعّل — 1 إلى 120 دقيقة مفتوحة',
    byokBannerDesc:
      `الخطة المجانية مشمولة تلقائياً (فيديوهات من 1 إلى ${FREE_MAX_DURATION_MINUTES} دقائق وتصدير .txt / .srt ونسخ الأوامر).`,
  },
  projects: {
    translateBtn: 'ترجمة المشروع إلى لغة أخرى',
    translateLockedHint: 'Pro / BYOK',
  },
  footer: {
    tagline: 'Studio Vidéo 10+ · حفظ تلقائي محلي · جاهز لـ CapCut',
    terms: 'شروط الاستخدام',
    privacy: 'سياسة الخصوصية',
    support: 'الدعم',
    currency: 'العملة',
  },
  viral: {
    panelTitle: 'استلهم من فيديو ناجح أو قناة',
    panelSubtitle: 'ألصق رابط فيديو أو قناة (YouTube، TikTok، Instagram، Facebook) — أصلي 100%',
    introText:
      'ألصق رابط فيديو محدد لتحليل بنيته السردية وإنشاء نسخة أصلية، أو رابط قناة/حساب للحصول على تدقيق كامل و5 أفكار جاهزة للبدء.',
    urlLabel: 'رابط فيديو أو قناة (YouTube، Shorts، TikTok، Reels، Facebook)',
    urlPlaceholder: 'https://www.youtube.com/watch?v=... أو https://www.youtube.com/@channel',
    modeVideo: 'فيديو محدد',
    modeChannel: 'قناة / حساب',
    detectedBadgeVideo: 'تم اكتشاف رابط فيديو',
    detectedBadgeChannel: 'تم اكتشاف رابط قناة',
    detectedBadgeUnknown: 'منصة غير معروفة',
    settingsToggle: 'Relay ومفتاح YouTube API (اختياري)',
    settingsHint:
      'تُحفظ هذه الإعدادات الاختيارية محلياً في متصفحك فقط (localStorage). بدونها يمكنك اللصق اليدوي أو رفع لقطة شاشة.',
    transcriptEndpointLabel: 'TRANSCRIPT_ENDPOINT (خادم خارجي للنص)',
    transcriptEndpointPlaceholder: 'https://your-relay.example.com/transcript',
    youtubeApiKeyLabel: 'YOUTUBE_API_KEY (Data API v3 للقنوات)',
    youtubeApiKeyPlaceholder: 'AIza...',
    settingsSaveBtn: 'حفظ',
    settingsSavedToast: 'تم حفظ إعدادات الروابط محلياً.',
    fetchVideoBtn: 'جلب البيانات',
    fetchingVideoBtn: 'جارٍ الجلب…',
    fetchRelaySuccess: 'تم جلب العنوان والنص عبر الخادم.',
    fetchOembedSuccess: 'تم جلب العنوان والصورة المصغرة العامة من YouTube.',
    fetchFallbackNote: 'الاستخراج التلقائي غير متاح: اتبع الخطوات الثلاث أدناه للصق الترجمة.',
    manualStepsTitle: 'لصق النص أو استيراد الصوت/الفيديو (3 خطوات)',
    manualStep1: '1. على YouTube: اضغط «...» ← «إظهار النص» (أو استخدم ترجمة TikTok / CapCut).',
    manualStep2: '2. حدد النص وانسخه.',
    manualStep3: '3. ألصقه أدناه أو أرفق ملف الصوت/الفيديو المرجعي.',
    videoTitleLabel: 'عنوان الفيديو المرجعي',
    videoTitlePlaceholder: 'مثال: اكتشف باباً سرياً تحت منزله…',
    pasteTranscriptLabel: 'النص أو الملخص أو الوصف',
    pasteTranscriptPlaceholder: 'ألصق النص الكامل أو الملخص التفصيلي هنا…',
    importAudioVideoBtn: 'استيراد صوت / فيديو',
    mediaSelectedNote: 'تم اختيار الملف (لصق النص يعطي أفضل نتيجة)',
    thumbnailAddBtn: 'صورة مصغرة (اختياري)',
    thumbnailChangeBtn: 'تغيير الصورة',
    refScriptHeading: 'النص المرجعي المستخرج',
    copyRefScriptBtn: 'نسخ النص المرجعي',
    copiedToast: 'تم نسخ النص المرجعي.',
    analyzeOriginalBtn: 'تحليل وإنشاء نسخة أصلية',
    analyzingBtn: 'جارٍ التحليل…',
    analyzeSuccessToast: 'تم تحليل البنية السردية واقتراح قصة أصلية.',
    pillarHook: 'المقدمة الجاذبة (0–15 ث)',
    pillarTension: 'تصاعد التوتر',
    pillarTurningPoint: 'نقطة التحول',
    pillarPacing: 'إيقاع المشاهد',
    pillarEmotion: 'الزاوية العاطفية',
    pillarThumbnail: 'ملاحظة الصورة المصغرة',
    originalProposalEyebrow: 'اقتراح أصلي 100%',
    prefillTopicBtn: 'تعبئة الموضوع',
    prefilledToast: 'تمت تعبئة القصة الأصلية في حقل الموضوع.',
    channelNameLabel: 'اسم القناة / الحساب (اختياري)',
    channelNamePlaceholder: 'مثال: حكايات المساء',
    loadYoutubeBtn: 'تحميل عبر YouTube API',
    loadingYoutubeBtn: 'جارٍ التحميل…',
    youtubeNoKeyHint:
      'أضف YOUTUBE_API_KEY في الإعدادات أعلاه لجلب آخر 10 فيديوهات، أو ألصق من 3 إلى 10 عناوين أدناه.',
    youtubeLoadedToast: 'فيديوهات حديثة تم تحميلها من YouTube.',
    channelTitlesLabel: 'عناوين 3 إلى 10 فيديوهات حديثة (عنوان في كل سطر)',
    channelTitlesPlaceholder: 'العنوان 1 (اختياري: المدة، المشاهدات)\nالعنوان 2\nالعنوان 3…',
    screenshotAddBtn: 'لقطة شاشة للقناة',
    screenshotChangeBtn: 'تغيير اللقطة',
    runAuditBtn: 'بدء تدقيق القناة',
    auditingBtn: 'جارٍ التدقيق…',
    auditSuccessToast: 'اكتمل تدقيق القناة مع 5 أفكار أصلية.',
    auditThemesHeading: 'المواضيع المتكررة',
    auditFormatHeading: 'الشكل والمدة الأفضل',
    auditStyleHeading: 'أسلوب العناوين والصور المصغرة',
    auditCadenceHeading: 'وتيرة النشر الموصى بها',
    auditIdeasHeading: '5 أفكار أصلية جاهزة للإطلاق',
    auditLaunchIdeaBtn: 'استخدم هذه الفكرة',
    openApiKeysBtn: 'فتح مفاتيح API',
    invalidImageErr: 'يرجى اختيار ملف صورة صالح.',
    imageTooLargeErr: 'حجم الصورة كبير جداً (الحد الأقصى 5 ميغابايت).',
    videoMinInputErr: 'أضف عنواناً أو 20 حرفاً على الأقل من النص / الملخص.',
    channelMinInputErr: 'ألصق بعض العناوين الحديثة أو ارفع لقطة شاشة للقناة.',
  },
};

export const DICTIONARIES: Record<UiLanguage, TranslationDict> = {
  fr: FR,
  en: EN,
  es: ES,
  pt: PT,
  ar: AR,
};
