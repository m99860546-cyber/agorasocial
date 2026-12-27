import type { SceneCard } from '../types/studio';

export interface SubtitleCue {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
}

export function parseTimecodeToSeconds(tc: string): number {
  const clean = tc.trim().replace(',', '.');
  const parts = clean.split(':').map((p) => Number(p));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return parts[0] || 0;
}

export function formatSecondsCompact(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatSrtTimestamp(totalSeconds: number): string {
  const totalMs = Math.max(0, Math.round(totalSeconds * 1000));
  const hours = Math.floor(totalMs / 3_600_000);
  const mins = Math.floor((totalMs % 3_600_000) / 60_000);
  const secs = Math.floor((totalMs % 60_000) / 1000);
  const ms = totalMs % 1000;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(
    secs
  ).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function splitIntoSubtitleChunks(text: string, maxChars = 84): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];

  const sentences = cleaned.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [cleaned];
  const chunks: string[] = [];

  for (const rawSentence of sentences) {
    const sentence = rawSentence.trim();
    if (!sentence) continue;
    if (sentence.length <= maxChars) {
      chunks.push(sentence);
      continue;
    }

    const words = sentence.split(/\s+/);
    let current = '';
    for (const word of words) {
      if (!current) {
        current = word;
      } else if (current.length + 1 + word.length <= maxChars) {
        current += ` ${word}`;
      } else {
        chunks.push(current);
        current = word;
      }
    }
    if (current) chunks.push(current);
  }

  return chunks;
}

export function buildSubtitlesFromScenes(
  scenes: SceneCard[],
  totalDurationOverride?: number
): SubtitleCue[] {
  if (scenes.length === 0) return [];

  const rawEnd = Math.max(
    1,
    parseTimecodeToSeconds(scenes[scenes.length - 1].timecodeEnd || '00:00') ||
      scenes.length * 10
  );
  const scale =
    totalDurationOverride && totalDurationOverride > 1
      ? totalDurationOverride / rawEnd
      : 1;

  const cues: SubtitleCue[] = [];
  let cueIdx = 1;

  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    const startSec = parseTimecodeToSeconds(scene.timecodeStart) * scale;
    const endSecRaw = parseTimecodeToSeconds(scene.timecodeEnd) * scale;
    const endSec = endSecRaw > startSec ? endSecRaw : startSec + 6 * scale;
    const sceneDur = Math.max(0.5, endSec - startSec);

    const chunks = splitIntoSubtitleChunks(scene.scriptExcerpt, 84);
    if (chunks.length === 0) continue;

    const totalWeight = chunks.reduce((sum, c) => sum + Math.max(1, c.length), 0);
    let cursor = startSec;

    for (let j = 0; j < chunks.length; j++) {
      const weight = Math.max(1, chunks[j].length) / totalWeight;
      const chunkDur = sceneDur * weight;
      const nextCursor = j === chunks.length - 1 ? endSec : cursor + chunkDur;

      cues.push({
        id: `cue-${cueIdx++}`,
        startSec: cursor,
        endSec: nextCursor,
        text: chunks[j],
      });
      cursor = nextCursor;
    }
  }

  return cues;
}

export function parseSrt(content: string): SubtitleCue[] {
  const blocks = content.replace(/\r\n/g, '\n').trim().split(/\n{2,}/);
  const cues: SubtitleCue[] = [];

  blocks.forEach((block, idx) => {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) return;

    const timingLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timingLineIdx === -1) return;

    const [startRaw, endRaw] = lines[timingLineIdx].split('-->').map((s) => s.trim());
    const startSec = parseTimecodeToSeconds(startRaw);
    const endSec = parseTimecodeToSeconds(endRaw);
    const text = lines.slice(timingLineIdx + 1).join(' ').trim();

    if (text && endSec > startSec) {
      cues.push({
        id: `srt-${idx + 1}`,
        startSec,
        endSec,
        text,
      });
    }
  });

  return cues;
}

export function exportCuesToSrt(cues: SubtitleCue[]): string {
  return cues
    .map(
      (cue, idx) =>
        `${idx + 1}\n${formatSrtTimestamp(cue.startSec)} --> ${formatSrtTimestamp(
          cue.endSec
        )}\n${cue.text}`
    )
    .join('\n\n')
    .concat('\n');
}

function splitIntoWordChunks(text: string, minWords = 3, maxWords = 6): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (words.length === 0) return [];
  if (words.length <= maxWords) return [words.join(' ')];

  const chunks: string[] = [];
  let idx = 0;
  while (idx < words.length) {
    const remaining = words.length - idx;
    if (remaining <= maxWords) {
      chunks.push(words.slice(idx).join(' '));
      break;
    }
    // Évite un dernier bloc orphelin de 1 ou 2 mots
    let take = Math.min(maxWords, Math.max(minWords, 4));
    const afterTake = remaining - take;
    if (afterTake > 0 && afterTake < minWords) {
      take = Math.max(minWords, Math.ceil(remaining / 2));
    }
    chunks.push(words.slice(idx, idx + take).join(' '));
    idx += take;
  }
  return chunks;
}

export function buildAutoShortSubtitles(
  scenes: SceneCard[],
  totalDurationOverride?: number,
  minWords = 3,
  maxWords = 6
): SubtitleCue[] {
  if (!Array.isArray(scenes) || scenes.length === 0) return [];

  const lastScene = scenes[scenes.length - 1];
  const rawEnd = Math.max(
    1,
    parseTimecodeToSeconds(lastScene?.timecodeEnd || '00:00') || scenes.length * 10
  );
  const scale =
    totalDurationOverride && totalDurationOverride > 1
      ? totalDurationOverride / rawEnd
      : 1;

  const cues: SubtitleCue[] = [];
  let cueIdx = 1;

  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    if (!scene) continue;
    const startSec = parseTimecodeToSeconds(scene.timecodeStart || '00:00') * scale;
    const endSecRaw = parseTimecodeToSeconds(scene.timecodeEnd || '00:00') * scale;
    const endSec = endSecRaw > startSec ? endSecRaw : startSec + 6 * scale;
    const sceneDur = Math.max(0.4, endSec - startSec);

    const chunks = splitIntoWordChunks(String(scene.scriptExcerpt || ''), minWords, maxWords);
    if (chunks.length === 0) continue;

    const totalWeight = chunks.reduce((sum, c) => sum + Math.max(1, c.length), 0);
    let cursor = startSec;

    for (let j = 0; j < chunks.length; j++) {
      const weight = Math.max(1, chunks[j].length) / totalWeight;
      const chunkDur = sceneDur * weight;
      const nextCursor = j === chunks.length - 1 ? endSec : cursor + chunkDur;

      cues.push({
        id: `auto-cue-${cueIdx++}`,
        startSec: cursor,
        endSec: nextCursor,
        text: chunks[j],
      });
      cursor = nextCursor;
    }
  }

  return cues;
}

export function findActiveSubtitleCue(
  cues: SubtitleCue[],
  currentSec: number
): SubtitleCue | null {
  if (!Array.isArray(cues)) return null;
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    if (cue && currentSec >= cue.startSec && currentSec < cue.endSec) {
      return cue;
    }
  }
  return null;
}

export function findActiveSubtitle(cues: SubtitleCue[], currentSec: number): string {
  return findActiveSubtitleCue(cues, currentSec)?.text ?? '';
}
