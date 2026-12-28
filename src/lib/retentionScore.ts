import type { RetentionBreakdownItem, RetentionReport, SceneCard, StudioProject } from '../types/studio';

const TWIST_KEYWORDS = [
  'mais',
  'soudain',
  'pourtant',
  'en réalité',
  'en verite',
  'en vérité',
  'personne',
  'secret',
  'vérité',
  'verite',
  'preuve',
  'trahi',
  'choc',
  'découvr',
  'decouvr',
  'impossible',
  'sauf',
  'erreur',
  'mensonge',
  'tout change',
  'revirement',
  'rebondissement',
  'suddenly',
  'however',
  'actually',
  'nobody',
  'truth',
  'betray',
  'discover',
  'proof',
  'lie',
  'twist',
  'revealed',
  'pero',
  'secreto',
  'verdad',
  'descubr',
  'حقيقة',
  'سر',
  'فجأة',
  'لكن',
];

type ShotCategory = 'close' | 'medium' | 'wide' | 'other';

function classifyShotCategory(framing: string): ShotCategory {
  const f = (framing || '').toLowerCase();
  if (!f.trim()) return 'other';
  if (
    f.includes('gros plan') ||
    f.includes('très gros') ||
    f.includes('tres gros') ||
    f.includes('rapproché') ||
    f.includes('rapproche') ||
    f.includes('insert') ||
    f.includes('détail') ||
    f.includes('detail') ||
    f.includes('close-up') ||
    f.includes('close up') ||
    f.includes('closeup') ||
    f.includes('extreme close') ||
    f.includes('macro') ||
    f.includes('primer plano')
  ) {
    return 'close';
  }
  if (
    f.includes('plan large') ||
    f.includes('plan d\'ensemble') ||
    f.includes('ensemble') ||
    f.includes('général') ||
    f.includes('general') ||
    f.includes('aérien') ||
    f.includes('aerien') ||
    f.includes('drone') ||
    f.includes('wide') ||
    f.includes('establishing') ||
    f.includes('long shot') ||
    f.includes('panoram')
  ) {
    return 'wide';
  }
  if (
    f.includes('plan moyen') ||
    f.includes('plan américain') ||
    f.includes('plan americain') ||
    f.includes('plan taille') ||
    f.includes('buste') ||
    f.includes('medium') ||
    f.includes('mid shot') ||
    f.includes('over the shoulder') ||
    f.includes('épaule') ||
    f.includes('epaule') ||
    f.includes('plano medio')
  ) {
    return 'medium';
  }
  return 'other';
}

function splitSentences(text: string): string[] {
  return (text || '')
    .split(/[.!?…؟]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);
}

function countWords(text: string): number {
  return (text || '').trim().split(/\s+/).filter(Boolean).length;
}

function toStatus(score: number, maxScore = 25): 'good' | 'warn' | 'low' {
  const ratio = score / Math.max(1, maxScore);
  if (ratio >= 0.78) return 'good';
  if (ratio >= 0.5) return 'warn';
  return 'low';
}

function hasTwistSignal(scene: SceneCard): boolean {
  const haystack = `${scene.scriptExcerpt || ''} ${scene.emotion || ''} ${scene.action || ''}`.toLowerCase();
  if (haystack.includes('?') || haystack.includes('!')) return true;
  return TWIST_KEYWORDS.some((kw) => haystack.includes(kw));
}

export function computeRetentionReport(project: StudioProject): RetentionReport {
  const scenes = Array.isArray(project.scenes) ? project.scenes : [];
  const suggestions: string[] = [];

  // 1. Hook length & punchiness (0–25 pts)
  const hookSource = (project.hook || '').trim() || (scenes[0]?.scriptExcerpt || '').trim();
  const hookWords = countWords(hookSource);
  const hookFirstSentence = splitSentences(hookSource)[0] || hookSource;
  const hookFirstWords = countWords(hookFirstSentence);
  const hookHasTension = /[?!…]/.test(hookSource) || TWIST_KEYWORDS.some((kw) => hookSource.toLowerCase().includes(kw));

  let hookScore = 10;
  if (hookFirstWords >= 5 && hookFirstWords <= 18) {
    hookScore = 21;
  } else if (hookFirstWords >= 4 && hookFirstWords <= 24) {
    hookScore = 16;
  } else if (hookFirstWords > 24 && hookFirstWords <= 34) {
    hookScore = 11;
  } else if (hookFirstWords > 34) {
    hookScore = 6;
  } else if (hookWords > 0) {
    hookScore = 13;
  } else {
    hookScore = 4;
  }
  if (hookHasTension && hookWords > 0) {
    hookScore = Math.min(25, hookScore + 4);
  }
  const hookDetail =
    hookWords === 0
      ? 'Aucune accroche détectée'
      : `${hookFirstWords} mot${hookFirstWords > 1 ? 's' : ''} en ouverture${hookHasTension ? ' · tension active' : ' · tension faible'}`;
  if (hookFirstWords > 20) {
    suggestions.push('Raccourcissez l’accroche (idéal : 6 à 18 mots percutants pour les 3 premières secondes).');
  } else if (!hookHasTension && hookWords > 0) {
    suggestions.push('Ajoutez une question ouverte, un conflit ou une rupture dans la scène 01.');
  }

  // 2. Voice-over sentence rhythm (0–25 pts)
  const allSentences = scenes.flatMap((sc) => splitSentences(sc.scriptExcerpt));
  const sentenceCount = allSentences.length;
  const avgWordsPerSentence =
    sentenceCount > 0
      ? allSentences.reduce((sum, s) => sum + countWords(s), 0) / sentenceCount
      : 0;
  const longSentencesCount = allSentences.filter((s) => countWords(s) > 22).length;
  const longRatio = sentenceCount > 0 ? longSentencesCount / sentenceCount : 0;

  let rhythmScore = 12;
  if (sentenceCount === 0) {
    rhythmScore = 5;
  } else if (avgWordsPerSentence >= 7 && avgWordsPerSentence <= 15 && longRatio <= 0.15) {
    rhythmScore = 24;
  } else if (avgWordsPerSentence >= 6 && avgWordsPerSentence <= 18 && longRatio <= 0.3) {
    rhythmScore = 19;
  } else if (avgWordsPerSentence <= 22) {
    rhythmScore = 13;
  } else {
    rhythmScore = 8;
  }
  if (sentenceCount >= 4 && longRatio === 0) {
    rhythmScore = Math.min(25, rhythmScore + 1);
  }
  const rhythmDetail =
    sentenceCount === 0
      ? 'Aucune phrase analysée'
      : `~${avgWordsPerSentence.toFixed(1)} mots/phrase · ${longSentencesCount} longue${longSentencesCount > 1 ? 's' : ''}`;
  if (longSentencesCount > 0) {
    suggestions.push(
      `Dynamisez les ${longSentencesCount} phrase${longSentencesCount > 1 ? 's' : ''} trop longue${longSentencesCount > 1 ? 's' : ''} (> 22 mots) avec le bouton « Dynamiser cette scène ».`
    );
  }

  // 3. Regular twists & tension resets (0–25 pts)
  let twistCount = 0;
  let emotionShifts = 0;
  let maxDryRun = 0;
  let dryRun = 0;

  for (let i = 0; i < scenes.length; i++) {
    const sc = scenes[i];
    const hasSignal = hasTwistSignal(sc);
    const prevEmotion = i > 0 ? (scenes[i - 1].emotion || '').trim().toLowerCase() : '';
    const currEmotion = (sc.emotion || '').trim().toLowerCase();
    const shifted = i > 0 && prevEmotion && currEmotion && prevEmotion !== currEmotion;
    if (shifted) emotionShifts += 1;
    if (hasSignal || shifted) {
      if (hasSignal) twistCount += 1;
      dryRun = 0;
    } else {
      dryRun += 1;
      if (dryRun > maxDryRun) maxDryRun = dryRun;
    }
  }

  let twistsScore = 6;
  if (scenes.length === 0) {
    twistsScore = 4;
  } else {
    const twistDensity = twistCount / scenes.length;
    const shiftDensity = scenes.length > 1 ? emotionShifts / (scenes.length - 1) : 0.5;
    twistsScore = Math.round(
      Math.min(13, twistDensity * 24) + Math.min(10, shiftDensity * 14) + (maxDryRun <= 2 ? 2 : 0)
    );
    twistsScore = Math.max(4, Math.min(25, twistsScore));
  }
  const twistsDetail =
    scenes.length === 0
      ? 'Aucune scène'
      : `${twistCount} relance${twistCount > 1 ? 's' : ''} · ${emotionShifts} bascule${emotionShifts > 1 ? 's' : ''} d'émotion`;
  if (scenes.length >= 4 && maxDryRun >= 3) {
    suggestions.push(
      `Vous avez ${maxDryRun} scènes consécutives sans relance ni changement d'émotion : ajoutez un micro-rebondissement.`
    );
  }

  // 4. Shot alternation: gros plan / plan moyen / plan large (0–25 pts)
  const categories = scenes.map((sc) => classifyShotCategory(sc.framing));
  const distinctTypes = new Set(categories.filter((c) => c !== 'other'));
  let repeats = 0;
  let comparisons = 0;
  for (let i = 1; i < categories.length; i++) {
    if (categories[i] !== 'other' || categories[i - 1] !== 'other') {
      comparisons += 1;
      if (categories[i] === categories[i - 1]) {
        repeats += 1;
      }
    }
  }
  const alternationRatio = comparisons > 0 ? 1 - repeats / comparisons : 0.5;

  let framingScore = 6;
  if (scenes.length === 0) {
    framingScore = 4;
  } else {
    const diversityBonus = distinctTypes.size === 3 ? 11 : distinctTypes.size === 2 ? 7 : 3;
    const alternationBonus = Math.round(alternationRatio * 14);
    framingScore = Math.max(4, Math.min(25, diversityBonus + alternationBonus));
  }
  const framingLabels = Array.from(distinctTypes).map((cat) =>
    cat === 'close' ? 'gros plan' : cat === 'medium' ? 'plan moyen' : 'plan large'
  );
  const framingDetail =
    framingLabels.length > 0
      ? `${framingLabels.join(', ')}${repeats > 0 ? ` · ${repeats} répétition${repeats > 1 ? 's' : ''}` : ' · bien alternés'}`
      : `${repeats > 0 ? `${repeats} cadrage(s) répété(s)` : 'Cadrages génériques'}`;
  if (distinctTypes.size < 3 && scenes.length >= 3) {
    suggestions.push('Alternez davantage gros plans, plans moyens et plans larges pour relancer l’œil.');
  } else if (repeats >= 2) {
    suggestions.push(`Évitez d'enchaîner deux cadrages identiques (${repeats} répétitions détectées).`);
  }

  const breakdown: RetentionBreakdownItem[] = [
    {
      id: 'hook',
      label: 'Accroche (0–3 s)',
      score: hookScore,
      maxScore: 25,
      detail: hookDetail,
      status: toStatus(hookScore),
    },
    {
      id: 'rhythm',
      label: 'Rythme voix off',
      score: rhythmScore,
      maxScore: 25,
      detail: rhythmDetail,
      status: toStatus(rhythmScore),
    },
    {
      id: 'twists',
      label: 'Relances & tension',
      score: twistsScore,
      maxScore: 25,
      detail: twistsDetail,
      status: toStatus(twistsScore),
    },
    {
      id: 'framing',
      label: 'Alternance des plans',
      score: framingScore,
      maxScore: 25,
      detail: framingDetail,
      status: toStatus(framingScore),
    },
  ];

  const totalScore = Math.max(
    0,
    Math.min(100, breakdown.reduce((sum, item) => sum + item.score, 0))
  );

  const gradeLabel =
    totalScore >= 85
      ? 'Rétention excellente'
      : totalScore >= 70
        ? 'Bon rythme'
        : totalScore >= 50
          ? 'À dynamiser'
          : 'Risque de décrochage';

  return {
    score: totalScore,
    gradeLabel,
    breakdown,
    suggestions: suggestions.slice(0, 3),
  };
}
