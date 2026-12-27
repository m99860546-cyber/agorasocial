export const TARGET_HASHTAG_COUNT = 12;

const TIMESTAMP_LINE_RE = /^\d{1,2}:\d{2}/;

const FALLBACK_HASHTAGS_BY_LANG: Record<string, ReadonlyArray<string>> = {
  fr: [
    '#Histoire',
    '#Recit',
    '#Storytelling',
    '#Drame',
    '#SecretDeFamille',
    '#Suspense',
    '#Emotion',
    '#Narration',
    '#HistoireCaptivante',
    '#Fiction',
    '#VoixOff',
    '#VideoNarree',
    '#Mystere',
    '#Trahison',
    '#Rebondissement',
  ],
  en: [
    '#Storytelling',
    '#Drama',
    '#Storytime',
    '#Mystery',
    '#PlotTwist',
    '#EmotionalStory',
    '#Suspense',
    '#Narrative',
    '#VoiceOver',
    '#ShortFilm',
    '#LifeLessons',
    '#Secrets',
    '#TrueDrama',
    '#StoryVideo',
    '#Fiction',
  ],
  es: [
    '#Historia',
    '#Relato',
    '#Storytelling',
    '#Drama',
    '#Suspenso',
    '#Misterio',
    '#Emocion',
    '#Narracion',
    '#GiroInesperado',
    '#Secretos',
    '#VozEnOff',
    '#Ficcion',
    '#HistoriaImpactante',
    '#Reflexion',
    '#Cortometraje',
  ],
  pt: [
    '#Historia',
    '#Relato',
    '#Storytelling',
    '#Drama',
    '#Suspense',
    '#Misterio',
    '#Emocao',
    '#Narracao',
    '#Reviravolta',
    '#Segredos',
    '#VozOff',
    '#Ficcao',
    '#LicaoDeVida',
    '#HistoriaReal',
    '#CurtaMetragem',
  ],
  ar: [
    '#قصة',
    '#حكاية',
    '#دراما',
    '#تشويق',
    '#غموض',
    '#قصص_واقعية',
    '#سرد',
    '#مشاعر',
    '#أسرار',
    '#نهاية_غير_متوقعة',
    '#تعليق_صوتي',
    '#فيلم_قصير',
    '#عبرة',
    '#قصص_مؤثرة',
    '#رواية',
  ],
};

export function stripTimestampLines(rawText: string): string {
  if (!rawText || typeof rawText !== 'string') return '';
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  const filtered: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (TIMESTAMP_LINE_RE.test(trimmed)) {
      continue;
    }
    filtered.push(line);
  }

  return filtered
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function composeCleanDescription(
  rawDescription: string,
  chaptersBlock: string
): string {
  const cleanIntro = stripTimestampLines(rawDescription);
  const cleanChapters = (chaptersBlock || '').replace(/\r\n/g, '\n').trim();
  if (!cleanChapters) return cleanIntro;
  if (!cleanIntro) return cleanChapters;
  return `${cleanIntro}\n\n${cleanChapters}`;
}

function normalizeHashtagKey(tag: string): string {
  return tag
    .replace(/^#+/, '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function sanitizeHashtagToken(raw: unknown): string {
  const str = String(raw || '').trim();
  if (!str) return '';
  const withoutHash = str.replace(/^#+/, '').replace(/\s+/g, '');
  const cleaned = withoutHash.replace(/[^\p{L}\p{N}_]/gu, '');
  if (!cleaned || cleaned.length < 2) return '';
  return `#${cleaned}`;
}

function resolveFallbackLanguageBucket(languageHint?: string): string {
  const lower = (languageHint || '').toLowerCase();
  if (lower.includes('en') || lower.includes('english') || lower.includes('anglais')) return 'en';
  if (lower.includes('es') || lower.includes('span') || lower.includes('espagnol')) return 'es';
  if (lower.includes('pt') || lower.includes('portug')) return 'pt';
  if (lower.includes('ar') || lower.includes('arab') || lower.includes('العربية')) return 'ar';
  return 'fr';
}

export function normalizeAndCompleteHashtags(
  rawHashtags: unknown,
  languageHint?: string,
  targetCount: number = TARGET_HASHTAG_COUNT
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  const pushUnique = (candidate: unknown) => {
    if (result.length >= targetCount) return;
    const tag = sanitizeHashtagToken(candidate);
    if (!tag) return;
    const key = normalizeHashtagKey(tag);
    if (!key || seen.has(key)) return;
    seen.add(key);
    result.push(tag);
  };

  if (Array.isArray(rawHashtags)) {
    for (const item of rawHashtags) {
      pushUnique(item);
    }
  }

  if (result.length < targetCount) {
    const bucket = resolveFallbackLanguageBucket(languageHint);
    const defaults = FALLBACK_HASHTAGS_BY_LANG[bucket] || FALLBACK_HASHTAGS_BY_LANG.fr;
    for (const fallbackTag of defaults) {
      pushUnique(fallbackTag);
    }
    // Secondary safety pool if still under targetCount
    for (const fallbackTag of FALLBACK_HASHTAGS_BY_LANG.en) {
      pushUnique(fallbackTag);
    }
  }

  return result;
}
