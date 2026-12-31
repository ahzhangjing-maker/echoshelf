import type { Book, DailyListeningStat, ListeningHistoryEntry, PlaybackMode } from '../types/book';
import { generateId, getTodayDateKey } from '../utils/format';

export interface HeatmapCell {
  date: string; // YYYY-MM-DD
  seconds: number;
  minutes: number;
  sessions: number;
  chaptersCompleted: number;
  level: 0 | 1 | 2 | 3 | 4;
  isToday: boolean;
  isFuture: boolean;
}

export interface ListeningHeatmapData {
  weeks: HeatmapCell[][]; // columns (Sun..Sat)
  monthMarkers: { weekIndex: number; labelZh: string; labelEn: string }[];
  activeDays: number;
  totalMinutes: number;
  longestStreak: number;
  currentStreak: number;
  peakDay: { date: string; minutes: number } | null;
}

export function accumulateDailyStat(
  prev: DailyListeningStat[],
  todayKey: string,
  deltaSec: number,
  completedChapter = false,
  newSession = false
): DailyListeningStat[] {
  if (deltaSec <= 0 && !completedChapter && !newSession) return prev;
  const idx = prev.findIndex((s) => s.date === todayKey);
  if (idx === -1) {
    return [
      ...prev,
      {
        date: todayKey,
        seconds: deltaSec,
        sessions: 1,
        chaptersCompleted: completedChapter ? 1 : 0,
      },
    ];
  }
  const copy = [...prev];
  copy[idx] = {
    ...copy[idx],
    seconds: copy[idx].seconds + deltaSec,
    chaptersCompleted: copy[idx].chaptersCompleted + (completedChapter ? 1 : 0),
    sessions: copy[idx].sessions + (newSession ? 1 : 0),
  };
  return copy;
}

/**
 * Records music listening seconds into the separate `musicSeconds` field
 * so existing audiobook/podcast daily goal & heatmap calculations stay backward-compatible.
 */
export function accumulateMusicDailyStat(
  prev: DailyListeningStat[],
  todayKey: string,
  deltaSec: number
): DailyListeningStat[] {
  const rounded = Math.round(deltaSec);
  if (rounded <= 0) return prev;
  const idx = prev.findIndex((s) => s.date === todayKey);
  if (idx === -1) {
    return [
      ...prev,
      {
        date: todayKey,
        seconds: 0,
        sessions: 0,
        chaptersCompleted: 0,
        musicSeconds: rounded,
      },
    ];
  }
  const copy = [...prev];
  copy[idx] = {
    ...copy[idx],
    musicSeconds: (copy[idx].musicSeconds ?? 0) + rounded,
  };
  return copy;
}

export interface MediaDurationBreakdown {
  readingSeconds: number;
  audioPodcastSeconds: number;
  musicSeconds: number;
  totalSeconds: number;
  readingPct: number;
  audioPodcastPct: number;
  musicPct: number;
}

export function computeMediaDurationBreakdown(
  dailyStats: DailyListeningStat[],
  books: Book[]
): MediaDurationBreakdown {
  const audioPodcastSeconds = dailyStats.reduce((sum, d) => sum + (d.seconds ?? 0), 0);
  const musicSeconds = dailyStats.reduce((sum, d) => sum + (d.musicSeconds ?? 0), 0);
  // Estimate reading seconds from reading-book progress (excluding audio/podcast items)
  const readingSeconds = books.reduce((sum, b) => {
    if (
      b.sourceKind === 'rss' ||
      b.sourceKind === 'local-audio' ||
      b.sourceKind === 'audiobookshelf' ||
      b.sourceKind === 'librivox' ||
      b.sourceKind === 'studio-synthesized'
    ) {
      return sum;
    }
    const pct = Math.max(0, Math.min(100, b.progress?.percent ?? 0));
    const total = b.totalDurationSec > 0 ? b.totalDurationSec : 0;
    return sum + Math.round((total * pct) / 100);
  }, 0);
  const totalSeconds = readingSeconds + audioPodcastSeconds + musicSeconds;
  if (totalSeconds <= 0) {
    return {
      readingSeconds: 0,
      audioPodcastSeconds: 0,
      musicSeconds: 0,
      totalSeconds: 0,
      readingPct: 0,
      audioPodcastPct: 0,
      musicPct: 0,
    };
  }
  const readingPct = Math.round((readingSeconds / totalSeconds) * 100);
  const musicPct = Math.round((musicSeconds / totalSeconds) * 100);
  const audioPodcastPct = Math.max(0, 100 - readingPct - musicPct);
  return {
    readingSeconds,
    audioPodcastSeconds,
    musicSeconds,
    totalSeconds,
    readingPct,
    audioPodcastPct,
    musicPct,
  };
}

export function appendListeningHistory(
  prev: ListeningHistoryEntry[],
  book: Book,
  chIndex: number,
  playMode: PlaybackMode,
  nowMs = Date.now()
): ListeningHistoryEntry[] {
  const ch = book.chapters[chIndex];
  if (!ch) return prev;
  const recent = prev[0];
  if (
    recent &&
    recent.bookId === book.id &&
    recent.chapterIndex === chIndex &&
    nowMs - recent.playedAt < 5 * 60 * 1000
  ) {
    return prev;
  }
  const entry: ListeningHistoryEntry = {
    id: generateId('hist'),
    bookId: book.id,
    bookTitle: book.title,
    chapterIndex: chIndex,
    chapterTitle: ch.title,
    mode: playMode,
    playedAt: nowMs,
    durationSec: ch.durationSec ?? 0,
  };
  return [entry, ...prev].slice(0, 80);
}

function classifyIntensity(seconds: number): 0 | 1 | 2 | 3 | 4 {
  if (seconds <= 0) return 0;
  const mins = seconds / 60;
  if (mins < 15) return 1;
  if (mins < 45) return 2;
  if (mins < 90) return 3;
  return 4;
}

const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Builds a 52-week GitHub-style listening heatmap grid (Sunday -> Saturday rows)
 * along with annual active days, longest streak, current streak, and peak day.
 */
export function buildListeningHeatmap(
  dailyStats: DailyListeningStat[],
  weekCount = 52,
  anchorDate = new Date()
): ListeningHeatmapData {
  const today = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), anchorDate.getDate());
  const todayKey = getTodayDateKey(today);
  const statMap = new Map(dailyStats.map((d) => [d.date, d]));

  // Align the end of the final column to Saturday of the current week
  const endOfGrid = new Date(today);
  endOfGrid.setDate(today.getDate() + (6 - today.getDay()));

  const totalDays = weekCount * 7;
  const startOfGrid = new Date(endOfGrid);
  startOfGrid.setDate(endOfGrid.getDate() - (totalDays - 1));

  const weeks: HeatmapCell[][] = [];
  const monthMarkers: { weekIndex: number; labelZh: string; labelEn: string }[] = [];
  let lastMarkedMonth = -1;

  let activeDays = 0;
  let totalSeconds = 0;
  let longestStreak = 0;
  let runningStreak = 0;
  let peakDay: { date: string; minutes: number } | null = null;

  const cursorDate = new Date(startOfGrid);
  const todayTime = today.getTime();

  for (let w = 0; w < weekCount; w++) {
    const col: HeatmapCell[] = [];
    for (let dow = 0; dow < 7; dow++) {
      const key = getTodayDateKey(cursorDate);
      const isFuture = cursorDate.getTime() > todayTime;
      const rec = !isFuture ? statMap.get(key) : undefined;
      const secs = rec?.seconds ?? 0;
      const mins = Math.round((secs / 60) * 10) / 10;

      if (dow === 0 && cursorDate.getMonth() !== lastMarkedMonth && !isFuture) {
        lastMarkedMonth = cursorDate.getMonth();
        const prevMarker = monthMarkers[monthMarkers.length - 1];
        if (!prevMarker || w - prevMarker.weekIndex >= 3) {
          monthMarkers.push({
            weekIndex: w,
            labelZh: `${cursorDate.getMonth() + 1}月`,
            labelEn: EN_MONTHS[cursorDate.getMonth()],
          });
        }
      }
      cursorDate.setDate(cursorDate.getDate() + 1);

      if (!isFuture) {
        if (secs > 0) {
          activeDays++;
          totalSeconds += secs;
          runningStreak++;
          if (runningStreak > longestStreak) longestStreak = runningStreak;
          if (!peakDay || mins > peakDay.minutes) {
            peakDay = { date: key, minutes: mins };
          }
        } else {
          runningStreak = 0;
        }
      }

      col.push({
        date: key,
        seconds: secs,
        minutes: mins,
        sessions: rec?.sessions ?? 0,
        chaptersCompleted: rec?.chaptersCompleted ?? 0,
        level: isFuture ? 0 : classifyIntensity(secs),
        isToday: key === todayKey,
        isFuture,
      });
    }
    weeks.push(col);
  }

  // Current streak ending today or yesterday
  const activeDates = new Set(dailyStats.filter((d) => d.seconds > 0).map((d) => d.date));
  let currentStreak = 0;
  const cursor = new Date(today);
  if (!activeDates.has(getTodayDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (activeDates.has(getTodayDateKey(cursor))) {
    currentStreak++;
    cursor.setDate(cursor.getDate() - 1);
  }

  return {
    weeks,
    monthMarkers,
    activeDays,
    totalMinutes: Math.round(totalSeconds / 60),
    longestStreak,
    currentStreak,
    peakDay,
  };
}

/**
 * Compute overall book completion percentage from chapter position + completed chapters.
 * All chapters completed always yields 100% (prevents the last finished chapter resetting to 0%).
 */
export function computeBookPercent(
  book: Book,
  chapterIndex: number,
  mode: PlaybackMode,
  positionSec: number,
  durationSec: number,
  sentenceIndex: number,
  totalSentences: number,
  completedCount: number = book.progress.completedChapters.length
): number {
  const count = book.chapters.length;
  if (count === 0) return 0;
  if (completedCount >= count) return 100;
  let chRatio = 0;
  if (mode === 'audio' && durationSec > 0) {
    chRatio = Math.min(1, Math.max(0, positionSec / durationSec));
  } else if (mode === 'tts' && totalSentences > 0) {
    chRatio = Math.min(1, Math.max(0, (sentenceIndex + 1) / totalSentences));
  }
  return Math.min(100, Math.round(((chapterIndex + chRatio) / count) * 100));
}
