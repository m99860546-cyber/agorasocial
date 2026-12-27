import { countWords } from './studioExport';
import { formatSecondsCompact } from './subtitles';

export interface SceneTextChunk {
  number: number;
  scriptExcerpt: string;
  startSec: number;
  endSec: number;
  timecodeStart: string;
  timecodeEnd: string;
  wordCount: number;
}

/**
 * Splits a full narration script into `desiredSceneCount` balanced verbatim chunks
 * and assigns proportional timestamps based on exact word count (up to `totalDurationSec`
 * or computed at 150 words/minute).
 */
export function buildProportionalSceneChunks(params: {
  fullScript: string;
  desiredSceneCount: number;
  targetDurationMinutes?: number;
}): { chunks: SceneTextChunk[]; totalDurationSec: number; totalDurationLabel: string } {
  const paragraphs = params.fullScript
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const sentences: string[] = [];
  for (const p of paragraphs) {
    const split = p.match(/[^.!?؟。！？]+[.!?؟。！？]+(?:\s|$)|[^.!?؟。！？]+$/gu);
    if (split) {
      for (const s of split) {
        const cleaned = s.trim();
        if (cleaned) sentences.push(cleaned);
      }
    }
  }

  // Fallback for very short scripts or texts without punctuation: split by word windows
  const allWords = params.fullScript.trim().split(/\s+/).filter(Boolean);
  const totalWords = Math.max(1, allWords.length);

  const safeDesired = Math.max(1, Math.min(480, Math.round(params.desiredSceneCount)));

  // Calculate total target duration in seconds proportionally to actual word count at 150 wpm
  const wordBasedDurationSec = (totalWords / 150) * 60;
  const minTargetSec = params.targetDurationMinutes ? params.targetDurationMinutes * 60 : 0;
  const totalDurationSec = Math.max(
    10,
    Math.round(wordBasedDurationSec > 0 ? wordBasedDurationSec : minTargetSec)
  );

  // If there are fewer sentences than desired scenes, split by balanced word slices
  const useWordSlicing = sentences.length < safeDesired && totalWords >= safeDesired * 5;
  const rawChunks: Array<{ excerpt: string; wordCount: number }> = [];

  if (useWordSlicing) {
    const wordsPerChunk = totalWords / safeDesired;
    let wordCursor = 0;
    for (let i = 0; i < safeDesired; i++) {
      const isLast = i === safeDesired - 1;
      const nextCursor = isLast ? totalWords : Math.max(wordCursor + 1, Math.round((i + 1) * wordsPerChunk));
      const slice = allWords.slice(wordCursor, nextCursor);
      if (slice.length > 0) {
        rawChunks.push({ excerpt: slice.join(' '), wordCount: slice.length });
      }
      wordCursor = nextCursor;
    }
  } else {
    const actualCount = Math.max(1, Math.min(safeDesired, sentences.length || 1));
    const wordsPerScene = totalWords / actualCount;
    let cursor = 0;
    let cumulativeWords = 0;

    for (let i = 0; i < actualCount; i++) {
      const isLast = i === actualCount - 1;
      const targetEndWords = isLast ? totalWords : Math.round((i + 1) * wordsPerScene);
      const picked: string[] = [];
      let chunkWords = 0;

      while (cursor < sentences.length) {
        const s = sentences[cursor];
        const w = countWords(s);
        if (
          !isLast &&
          picked.length > 0 &&
          cumulativeWords + w > targetEndWords &&
          sentences.length - cursor >= actualCount - i
        ) {
          break;
        }
        picked.push(s);
        chunkWords += w;
        cumulativeWords += w;
        cursor++;
        if (!isLast && sentences.length - cursor <= actualCount - i - 1) {
          break;
        }
      }

      const excerpt = picked.join(' ').trim();
      if (excerpt) {
        rawChunks.push({ excerpt, wordCount: Math.max(1, chunkWords) });
      }
    }
  }

  const summedWords = Math.max(1, rawChunks.reduce((acc, c) => acc + c.wordCount, 0));
  let cumWords = 0;
  let prevEndSec = 0;

  const chunks: SceneTextChunk[] = rawChunks.map((rc, idx) => {
    cumWords += rc.wordCount;
    const isLast = idx === rawChunks.length - 1;
    const startSec = idx === 0 ? 0 : prevEndSec;
    const rawEnd = isLast
      ? totalDurationSec
      : Math.max(startSec + 1, Math.round((cumWords / summedWords) * totalDurationSec));
    const endSec = isLast ? totalDurationSec : Math.min(totalDurationSec, rawEnd);
    prevEndSec = endSec;

    return {
      number: idx + 1,
      scriptExcerpt: rc.excerpt,
      startSec,
      endSec,
      timecodeStart: formatSecondsCompact(startSec),
      timecodeEnd: formatSecondsCompact(endSec),
      wordCount: rc.wordCount,
    };
  });

  return {
    chunks,
    totalDurationSec,
    totalDurationLabel: formatSecondsCompact(totalDurationSec),
  };
}
