export type LanguageCategory =
  | 'Principales'
  | 'Afrique'
  | 'Asie & Moyen-Orient'
  | 'Europe';

export interface LanguageOption {
  id: string;
  label: string;
  nativeName: string;
  bcp47: string;
  category: LanguageCategory;
  rtl?: boolean;
  geminiName: string;
}

export const LANGUAGE_OPTIONS: readonly LanguageOption[] = [
  // Principales
  { id: 'fr', label: 'Français', nativeName: 'Français', bcp47: 'fr-FR', category: 'Principales', geminiName: 'French (français naturel adapté à la narration orale)' },
  { id: 'en-us', label: 'Anglais (US)', nativeName: 'English (US)', bcp47: 'en-US', category: 'Principales', geminiName: 'American English (natural spoken narration)' },
  { id: 'en-gb', label: 'Anglais (UK)', nativeName: 'English (UK)', bcp47: 'en-GB', category: 'Principales', geminiName: 'British English (natural spoken narration)' },
  { id: 'es', label: 'Espagnol', nativeName: 'Español', bcp47: 'es-ES', category: 'Principales', geminiName: 'Spanish (español natural para narración en voz en off)' },
  { id: 'pt-br', label: 'Portugais (Brésil)', nativeName: 'Português (Brasil)', bcp47: 'pt-BR', category: 'Principales', geminiName: 'Brazilian Portuguese (português brasileiro natural para narração)' },
  { id: 'pt-pt', label: 'Portugais (Portugal)', nativeName: 'Português (Portugal)', bcp47: 'pt-PT', category: 'Principales', geminiName: 'European Portuguese (português europeu natural para narração)' },
  { id: 'ar-msa', label: 'Arabe (standard)', nativeName: 'العربية الفصحى', bcp47: 'ar-SA', category: 'Principales', rtl: true, geminiName: 'Modern Standard Arabic (العربية الفصحى الحديثة السلسة للسرد الصوتي)' },
  { id: 'ar-dialect', label: 'Arabe (dialectal)', nativeName: 'العربية العامية', bcp47: 'ar', category: 'Principales', rtl: true, geminiName: 'Natural spoken conversational Arabic (لهجة عربية واضحة ومفهومة للسرد الصوتي)' },
  { id: 'de', label: 'Allemand', nativeName: 'Deutsch', bcp47: 'de-DE', category: 'Principales', geminiName: 'German (natürliches gesprochenes Deutsch für Voice-over)' },
  { id: 'it', label: 'Italien', nativeName: 'Italiano', bcp47: 'it-IT', category: 'Principales', geminiName: 'Italian (italiano naturale per narrazione vocale)' },
  { id: 'ru', label: 'Russe', nativeName: 'Русский', bcp47: 'ru-RU', category: 'Principales', geminiName: 'Russian (естественный русский язык для закадровой озвучки)' },
  { id: 'tr', label: 'Turc', nativeName: 'Türkçe', bcp47: 'tr-TR', category: 'Principales', geminiName: 'Turkish (seslendirme için doğal Türkçe)' },

  // Afrique
  { id: 'wo', label: 'Wolof', nativeName: 'Wolof', bcp47: 'wo', category: 'Afrique', geminiName: 'Wolof (natural spoken Wolof storytelling style)' },
  { id: 'sw', label: 'Swahili', nativeName: 'Kiswahili', bcp47: 'sw-KE', category: 'Afrique', geminiName: 'Swahili (natural spoken Kiswahili narration)' },
  { id: 'ha', label: 'Hausa', nativeName: 'Hausa', bcp47: 'ha-NG', category: 'Afrique', geminiName: 'Hausa (natural spoken Hausa narration)' },
  { id: 'yo', label: 'Yoruba', nativeName: 'Yorùbá', bcp47: 'yo-NG', category: 'Afrique', geminiName: 'Yoruba (natural spoken Yorùbá narration)' },
  { id: 'ig', label: 'Igbo', nativeName: 'Igbo', bcp47: 'ig-NG', category: 'Afrique', geminiName: 'Igbo (natural spoken Igbo narration)' },
  { id: 'am', label: 'Amharique', nativeName: 'አማርኛ', bcp47: 'am-ET', category: 'Afrique', geminiName: 'Amharic (natural spoken Amharic narration)' },
  { id: 'ln', label: 'Lingala', nativeName: 'Lingála', bcp47: 'ln-CD', category: 'Afrique', geminiName: 'Lingala (natural spoken Lingála storytelling narration)' },
  { id: 'bm', label: 'Bambara', nativeName: 'Bamanankan', bcp47: 'bm-ML', category: 'Afrique', geminiName: 'Bambara (natural spoken Bamanankan storytelling narration)' },
  { id: 'ff', label: 'Peul (Fulfulde)', nativeName: 'Fulfulde / Pulaar', bcp47: 'ff', category: 'Afrique', geminiName: 'Fula / Fulfulde / Pulaar (natural spoken narration)' },
  { id: 'zu', label: 'Zoulou', nativeName: 'isiZulu', bcp47: 'zu-ZA', category: 'Afrique', geminiName: 'Zulu (natural spoken isiZulu narration)' },
  { id: 'af', label: 'Afrikaans', nativeName: 'Afrikaans', bcp47: 'af-ZA', category: 'Afrique', geminiName: 'Afrikaans (natural spoken Afrikaans narration)' },

  // Asie & Moyen-Orient
  { id: 'hi', label: 'Hindi', nativeName: 'हिन्दी', bcp47: 'hi-IN', category: 'Asie & Moyen-Orient', geminiName: 'Hindi (natural spoken Hindi narration in Devanagari script)' },
  { id: 'ur', label: 'Urdu', nativeName: 'اردو', bcp47: 'ur-PK', category: 'Asie & Moyen-Orient', rtl: true, geminiName: 'Urdu (natural spoken Urdu narration in Nastaliq/Arabic script)' },
  { id: 'bn', label: 'Bengali', nativeName: 'বাংলা', bcp47: 'bn-BD', category: 'Asie & Moyen-Orient', geminiName: 'Bengali (natural spoken Bengali narration)' },
  { id: 'ta', label: 'Tamoul', nativeName: 'தமிழ்', bcp47: 'ta-IN', category: 'Asie & Moyen-Orient', geminiName: 'Tamil (natural spoken Tamil narration)' },
  { id: 'zh-hans', label: 'Chinois (mandarin simplifié)', nativeName: '简体中文', bcp47: 'zh-CN', category: 'Asie & Moyen-Orient', geminiName: 'Simplified Mandarin Chinese (自然流畅的口语旁白中文)' },
  { id: 'zh-hant', label: 'Chinois (mandarin traditionnel)', nativeName: '繁體中文', bcp47: 'zh-TW', category: 'Asie & Moyen-Orient', geminiName: 'Traditional Mandarin Chinese (自然流暢的口語旁白繁體中文)' },
  { id: 'ja', label: 'Japonais', nativeName: '日本語', bcp47: 'ja-JP', category: 'Asie & Moyen-Orient', geminiName: 'Japanese (自然なナレーション向けの日本語)' },
  { id: 'ko', label: 'Coréen', nativeName: '한국어', bcp47: 'ko-KR', category: 'Asie & Moyen-Orient', geminiName: 'Korean (자연스러운 내레이션용 한국어)' },
  { id: 'id', label: 'Indonésien', nativeName: 'Bahasa Indonesia', bcp47: 'id-ID', category: 'Asie & Moyen-Orient', geminiName: 'Indonesian (Bahasa Indonesia alami untuk narasi)' },
  { id: 'ms', label: 'Malais', nativeName: 'Bahasa Melayu', bcp47: 'ms-MY', category: 'Asie & Moyen-Orient', geminiName: 'Malay (Bahasa Melayu semula jadi untuk narasi)' },
  { id: 'vi', label: 'Vietnamien', nativeName: 'Tiếng Việt', bcp47: 'vi-VN', category: 'Asie & Moyen-Orient', geminiName: 'Vietnamese (Tiếng Việt tự nhiên cho thuyết minh)' },
  { id: 'th', label: 'Thaï', nativeName: 'ไทย', bcp47: 'th-TH', category: 'Asie & Moyen-Orient', geminiName: 'Thai (ภาษาไทยที่เป็นธรรมชาติสำหรับเสียงบรรยาย)' },
  { id: 'tl', label: 'Tagalog', nativeName: 'Tagalog / Filipino', bcp47: 'fil-PH', category: 'Asie & Moyen-Orient', geminiName: 'Tagalog / Filipino (natural spoken narration)' },
  { id: 'fa', label: 'Persan (farsi)', nativeName: 'فارسی', bcp47: 'fa-IR', category: 'Asie & Moyen-Orient', rtl: true, geminiName: 'Persian / Farsi (فارسی روان و طبیعی برای گویندگی)' },

  // Europe
  { id: 'nl', label: 'Néerlandais', nativeName: 'Nederlands', bcp47: 'nl-NL', category: 'Europe', geminiName: 'Dutch (natuurlijk gesproken Nederlands voor voice-over)' },
  { id: 'pl', label: 'Polonais', nativeName: 'Polski', bcp47: 'pl-PL', category: 'Europe', geminiName: 'Polish (naturalny język polski do narracji)' },
  { id: 'ro', label: 'Roumain', nativeName: 'Română', bcp47: 'ro-RO', category: 'Europe', geminiName: 'Romanian (română naturală pentru narațiune)' },
  { id: 'uk', label: 'Ukrainien', nativeName: 'Українська', bcp47: 'uk-UA', category: 'Europe', geminiName: 'Ukrainian (природна українська мова для озвучення)' },
  { id: 'el', label: 'Grec', nativeName: 'Ελληνικά', bcp47: 'el-GR', category: 'Europe', geminiName: 'Greek (φυσικά ελληνικά για αφήγηση)' },
  { id: 'sv', label: 'Suédois', nativeName: 'Svenska', bcp47: 'sv-SE', category: 'Europe', geminiName: 'Swedish (naturlig svenska för berättarröst)' },
  { id: 'no', label: 'Norvégien', nativeName: 'Norsk', bcp47: 'nb-NO', category: 'Europe', geminiName: 'Norwegian (naturlig norsk for fortellerstemme)' },
  { id: 'da', label: 'Danois', nativeName: 'Dansk', bcp47: 'da-DK', category: 'Europe', geminiName: 'Danish (naturligt dansk til fortællerstemme)' },
  { id: 'fi', label: 'Finnois', nativeName: 'Suomi', bcp47: 'fi-FI', category: 'Europe', geminiName: 'Finnish (luonnollinen suomi kertojaäänelle)' },
  { id: 'cs', label: 'Tchèque', nativeName: 'Čeština', bcp47: 'cs-CZ', category: 'Europe', geminiName: 'Czech (přirozená čeština pro vyprávění)' },
  { id: 'hu', label: 'Hongrois', nativeName: 'Magyar', bcp47: 'hu-HU', category: 'Europe', geminiName: 'Hungarian (természetes magyar nyelv narrációhoz)' },
];

export const LANGUAGE_CATEGORIES: readonly LanguageCategory[] = [
  'Principales',
  'Afrique',
  'Asie & Moyen-Orient',
  'Europe',
];

export const CUSTOM_LANGUAGE_ID = 'custom';

export interface ResolvedLanguage {
  id: string;
  label: string;
  bcp47: string;
  rtl: boolean;
  geminiName: string;
  isCustom: boolean;
}

const RTL_KEYWORDS = [
  'arabe',
  'arabic',
  'darija',
  'maghrébin',
  'égyptien',
  'urdu',
  'ourdou',
  'persan',
  'farsi',
  'hébreu',
  'hebrew',
  'pachto',
  'pashto',
  'sindhi',
  'sorani',
  'kurde',
];

export function detectRtlFromText(input: string): boolean {
  const lower = input.toLowerCase();
  if (RTL_KEYWORDS.some((kw) => lower.includes(kw))) return true;
  // Plages Unicode arabe / hébreu
  return /[\u0590-\u05FF\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(input);
}

export function resolveLanguage(
  languageId?: string,
  customLanguageName?: string
): ResolvedLanguage {
  const raw = (languageId || 'fr').trim();

  if (raw === CUSTOM_LANGUAGE_ID) {
    const customLabel = (customLanguageName || '').trim() || 'Autre langue';
    return {
      id: CUSTOM_LANGUAGE_ID,
      label: customLabel,
      bcp47: customLabel.slice(0, 2).toLowerCase() || 'en',
      rtl: detectRtlFromText(customLabel),
      geminiName: `${customLabel} (natural spoken voice-over narration phrasing)`,
      isCustom: true,
    };
  }

  // Compatibilité ascendante avec les anciens projets sauvegardés ('en')
  const normalizedId = raw === 'en' ? 'en-us' : raw;
  const found = LANGUAGE_OPTIONS.find((opt) => opt.id === normalizedId);
  if (found) {
    return {
      id: found.id,
      label: found.label,
      bcp47: found.bcp47,
      rtl: Boolean(found.rtl),
      geminiName: found.geminiName,
      isCustom: false,
    };
  }

  // Si c'est déjà un libellé libre stocké
  return {
    id: raw,
    label: raw,
    bcp47: raw.slice(0, 2).toLowerCase() || 'fr',
    rtl: detectRtlFromText(raw),
    geminiName: `${raw} (natural spoken voice-over narration phrasing)`,
    isCustom: true,
  };
}

export function findMatchingSpeechVoice(
  voices: SpeechSynthesisVoice[],
  bcp47: string
): SpeechSynthesisVoice | null {
  if (!voices.length || !bcp47) return null;
  const target = bcp47.toLowerCase();
  const base = target.split('-')[0];

  const exact = voices.find((v) => v.lang.toLowerCase() === target);
  if (exact) return exact;

  const prefix = voices.find((v) => v.lang.toLowerCase().startsWith(`${base}-`) || v.lang.toLowerCase() === base);
  return prefix ?? null;
}

export function getSpeechSynthesisVoices(): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return Promise.resolve([]);
  }
  const existing = window.speechSynthesis.getVoices();
  if (existing.length > 0) {
    return Promise.resolve(existing);
  }
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      resolve(window.speechSynthesis.getVoices());
    }, 600);
    window.speechSynthesis.onvoiceschanged = () => {
      window.clearTimeout(timer);
      resolve(window.speechSynthesis.getVoices());
    };
  });
}
