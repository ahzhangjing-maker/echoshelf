import type { Book } from '../types/book';

export interface ShownotesSegment {
  type: 'text' | 'timestamp';
  value: string;
  seconds?: number;
}

const TIMESTAMP_RE = /\b(?:(\d{1,2}):)?([0-5]?\d):([0-5]\d)\b/g;

/**
 * Parse HH:MM:SS or MM:SS timestamp tokens inside plain-text podcast shownotes
 * into safe render segments (no HTML injection / dangerouslySetInnerHTML).
 */
export function parseShownotesSegments(rawText: string): ShownotesSegment[] {
  if (!rawText) return [];
  const segments: ShownotesSegment[] = [];
  let lastIndex = 0;

  for (const match of rawText.matchAll(TIMESTAMP_RE)) {
    const index = match.index ?? 0;
    const raw = match[0];
    if (index > lastIndex) {
      segments.push({ type: 'text', value: rawText.slice(lastIndex, index) });
    }
    const hours = match[1] ? Number.parseInt(match[1], 10) : 0;
    const mins = Number.parseInt(match[2], 10);
    const secs = Number.parseInt(match[3], 10);
    const totalSeconds = hours * 3600 + mins * 60 + secs;
    segments.push({ type: 'timestamp', value: raw, seconds: totalSeconds });
    lastIndex = index + raw.length;
  }

  if (lastIndex < rawText.length) {
    segments.push({ type: 'text', value: rawText.slice(lastIndex) });
  }
  return segments;
}

export interface PodcastInboxItem {
  key: string;
  bookId: string;
  showTitle: string;
  author: string;
  coverUrl?: string;
  coverPalette: [string, string, string];
  chapterIndex: number;
  chapterId: string;
  episodeTitle: string;
  durationSec?: number;
  isCompleted: boolean;
  isCurrent: boolean;
  showLastActivity: number;
}

export interface BuildPodcastInboxOptions {
  unplayedOnly?: boolean;
  perShowLimit?: number;
  maxTotal?: number;
  activeBookId?: string;
  activeChapterIndex?: number;
  query?: string;
}

/**
 * Aggregate the latest episodes across all subscribed RSS podcast shows into a unified inbox.
 * RSS feeds typically store newest episodes first, so we interleave top episodes per show
 * sorted by show recency so one huge feed does not drown out every other subscription.
 */
export function buildPodcastInbox(
  podcastBooks: Book[],
  options?: BuildPodcastInboxOptions
): PodcastInboxItem[] {
  const perShowLimit = Math.max(1, Math.min(20, options?.perShowLimit ?? 5));
  const maxTotal = Math.max(1, Math.min(200, options?.maxTotal ?? 60));
  const unplayedOnly = Boolean(options?.unplayedOnly);
  const needle = (options?.query ?? '').trim().toLowerCase();

  const sortedShows = [...podcastBooks]
    .filter((b) => b.sourceKind === 'rss' && b.chapters.length > 0)
    .sort((a, b) => (b.lastPlayedAt ?? b.addedAt) - (a.lastPlayedAt ?? a.addedAt));

  const perShowBuckets: PodcastInboxItem[][] = sortedShows.map((show) => {
    const completedSet = new Set(show.progress.completedChapters ?? []);
    const items: PodcastInboxItem[] = [];
    for (let idx = 0; idx < show.chapters.length && items.length < perShowLimit; idx++) {
      const ch = show.chapters[idx];
      const isCompleted = completedSet.has(idx);
      if (unplayedOnly && isCompleted) continue;
      if (
        needle &&
        !ch.title.toLowerCase().includes(needle) &&
        !show.title.toLowerCase().includes(needle) &&
        !show.author.toLowerCase().includes(needle)
      ) {
        continue;
      }
      items.push({
        key: `${show.id}:${ch.id}`,
        bookId: show.id,
        showTitle: show.title,
        author: show.author,
        coverUrl: show.coverUrl,
        coverPalette: show.coverPalette,
        chapterIndex: idx,
        chapterId: ch.id,
        episodeTitle: ch.title,
        durationSec: ch.durationSec,
        isCompleted,
        isCurrent:
          options?.activeBookId === show.id && options?.activeChapterIndex === idx,
        showLastActivity: show.lastPlayedAt ?? show.addedAt,
      });
    }
    return items;
  });

  // Round-robin interleave so every subscribed show surfaces near the top
  const out: PodcastInboxItem[] = [];
  for (let round = 0; round < perShowLimit && out.length < maxTotal; round++) {
    for (const bucket of perShowBuckets) {
      if (round < bucket.length) {
        out.push(bucket[round]);
        if (out.length >= maxTotal) return out;
      }
    }
  }
  return out;
}
