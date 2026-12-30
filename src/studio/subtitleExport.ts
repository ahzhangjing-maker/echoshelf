import { splitIntoSentences } from '../utils/format';

export interface SubtitleChapterInput {
  title: string;
  text: string;
  durationSec: number;
}

export interface SubtitleCue {
  index: number;
  startSec: number;
  endSec: number;
  text: string;
}

function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, '0');
}

function pad3(n: number): string {
  return String(Math.floor(n)).padStart(3, '0');
}

export function formatSubtitleTimestamp(sec: number, sep: ',' | '.'): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const totalMs = Math.round(safe * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}${sep}${pad3(ms)}`;
}

/**
 * Build proportionally timed sentence cues across one or more chapters.
 */
export function buildSubtitleCues(chapters: ReadonlyArray<SubtitleChapterInput>): SubtitleCue[] {
  const cues: SubtitleCue[] = [];
  let cursorSec = 0;
  let cueIndex = 1;

  for (const ch of chapters) {
    const sentences = splitIntoSentences(ch.text || '').filter((s) => s.trim().length > 0);
    if (sentences.length === 0) {
      if (ch.durationSec > 0) cursorSec += ch.durationSec;
      continue;
    }

    const totalWeight = sentences.reduce((sum, s) => sum + Math.max(1, s.trim().length), 0);
    const chapterDur =
      ch.durationSec > 0 ? ch.durationSec : Math.max(2, Math.round(totalWeight / 4.2));

    let localOffset = 0;
    for (let i = 0; i < sentences.length; i++) {
      const sentence = sentences[i].trim();
      const weight = Math.max(1, sentence.length);
      const isLast = i === sentences.length - 1;
      const segDur = isLast
        ? Math.max(0.4, chapterDur - localOffset)
        : Math.max(0.4, (weight / totalWeight) * chapterDur);
      const startSec = cursorSec + localOffset;
      const endSec = startSec + segDur;

      cues.push({
        index: cueIndex++,
        startSec,
        endSec,
        text: sentence,
      });
      localOffset += segDur;
    }

    cursorSec += Math.max(chapterDur, localOffset);
  }

  return cues;
}

export function exportChaptersToSrt(chapters: ReadonlyArray<SubtitleChapterInput>): {
  content: string;
  cueCount: number;
} {
  const cues = buildSubtitleCues(chapters);
  const blocks = cues.map(
    (c) =>
      `${c.index}\n${formatSubtitleTimestamp(c.startSec, ',')} --> ${formatSubtitleTimestamp(c.endSec, ',')}\n${c.text}`
  );
  return {
    content: blocks.length > 0 ? `${blocks.join('\n\n')}\n` : '',
    cueCount: cues.length,
  };
}

export function exportChaptersToVtt(chapters: ReadonlyArray<SubtitleChapterInput>): {
  content: string;
  cueCount: number;
} {
  const cues = buildSubtitleCues(chapters);
  const blocks = cues.map(
    (c) =>
      `${formatSubtitleTimestamp(c.startSec, '.')} --> ${formatSubtitleTimestamp(c.endSec, '.')}\n${c.text}`
  );
  return {
    content: blocks.length > 0 ? `WEBVTT\n\n${blocks.join('\n\n')}\n` : 'WEBVTT\n',
    cueCount: cues.length,
  };
}
