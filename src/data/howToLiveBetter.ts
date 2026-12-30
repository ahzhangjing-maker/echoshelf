import type { Book, BookChapter } from '../types/book';

export const LIFE_GUIDE_BOOK_ID = 'github-how-to-live-better';
const LIFE_GUIDE_VERSION_KEY = 'echoshelf_life_guide_sha';

interface LifeGuideChapterPayload {
  id: string;
  index: number;
  title: string;
  durationSec: number;
  text: string;
}

export interface LifeGuidePayload {
  id: string;
  title: string;
  author: string;
  narrator: string;
  description: string;
  language: string;
  license: string;
  sourceUrl: string;
  commitSha: string;
  commitDate: string;
  commitMessage?: string;
  syncedAt: string;
  chapterCount: number;
  totalDurationSec: number;
  chapters: LifeGuideChapterPayload[];
}

let cachedPayload: LifeGuidePayload | null = null;
let pendingFetch: Promise<LifeGuidePayload | null> | null = null;

function resolveAssetUrl(): string {
  const base =
    typeof import.meta !== 'undefined' && import.meta.env && typeof import.meta.env.BASE_URL === 'string'
      ? import.meta.env.BASE_URL
      : '/';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return `${normalized}books/how-to-live-better.json`;
}

export async function fetchLifeGuidePayload(forceRefresh = false): Promise<LifeGuidePayload | null> {
  if (!forceRefresh && cachedPayload) return cachedPayload;
  if (!forceRefresh && pendingFetch) return pendingFetch;
  if (typeof fetch !== 'function') return null;

  const url = forceRefresh ? `${resolveAssetUrl()}?t=${Date.now()}` : resolveAssetUrl();
  pendingFetch = fetch(url, { cache: forceRefresh ? 'no-store' : 'default' })
    .then(async (res) => {
      if (!res.ok) return null;
      const data = (await res.json()) as LifeGuidePayload;
      if (!data || !Array.isArray(data.chapters) || data.chapters.length === 0) return null;
      cachedPayload = data;
      return data;
    })
    .catch(() => null)
    .finally(() => {
      pendingFetch = null;
    });

  return pendingFetch;
}

export async function getLifeGuideChapterText(chapterId: string): Promise<string> {
  const payload = await fetchLifeGuidePayload();
  if (!payload) return '';
  return payload.chapters.find((ch) => ch.id === chapterId)?.text ?? '';
}

export async function getLifeGuideChapterTexts(
  chapters: ReadonlyArray<BookChapter>
): Promise<string[]> {
  const payload = await fetchLifeGuidePayload();
  if (!payload) return chapters.map(() => '');
  const map = new Map(payload.chapters.map((ch) => [ch.id, ch.text]));
  return chapters.map((ch) => map.get(ch.id) ?? '');
}

export function formatLifeGuideVersionLabel(payload: Pick<LifeGuidePayload, 'commitDate' | 'commitSha'>): string {
  const shortSha =
    payload.commitSha && payload.commitSha !== 'unknown'
      ? payload.commitSha.slice(0, 7)
      : '';
  const dateLabel = payload.commitDate ? payload.commitDate.slice(0, 10) : '';
  return [dateLabel, shortSha].filter(Boolean).join(' · ');
}

export function hasLifeGuideUpstreamUpdate(
  savedSha: string | null,
  payload: Pick<LifeGuidePayload, 'commitSha'>
): boolean {
  return Boolean(
    savedSha &&
      payload.commitSha &&
      payload.commitSha !== 'unknown' &&
      savedSha !== payload.commitSha
  );
}

export function buildLifeGuideBook(payload: LifeGuidePayload, existing?: Book): Book {
  const chapters: BookChapter[] = payload.chapters.map((ch, idx) => ({
    id: ch.id,
    index: idx,
    title: ch.title,
    durationSec: ch.durationSec,
    // Keep text lazy-loaded from public/books/how-to-live-better.json so localStorage stays tiny.
  }));

  const maxChapterIdx = Math.max(0, chapters.length - 1);
  const updateSuffix = formatLifeGuideVersionLabel(payload);
  const commitSummary = payload.commitMessage?.split('\n')[0]?.trim() ?? '';
  const descLines = [payload.description];
  if (updateSuffix) descLines.push(`最近同步：${updateSuffix}`);
  if (commitSummary) descLines.push(`最新修订：${commitSummary}`);

  return {
    id: LIFE_GUIDE_BOOK_ID,
    title: payload.title,
    author: payload.author,
    narrator: payload.narrator,
    description: descLines.join('\n'),
    language: payload.language,
    tags: ['高性价比', '实用指南', 'CC BY 4.0', '自动更新'],
    collections: existing?.collections,
    sourceKind: 'custom-provider',
    copyrightStatus: 'cc-licensed',
    sourceId: 'github-how-to-live-better',
    sourceUrl: payload.sourceUrl,
    coverPalette: ['#2E5B4D', '#18332B', '#D9EFE7'],
    chapters,
    totalDurationSec: payload.totalDurationSec,
    isFavorite: existing?.isFavorite ?? false,
    addedAt: existing?.addedAt ?? Date.now(),
    lastPlayedAt: existing?.lastPlayedAt,
    updatedAt: Date.now(),
    boundVoicePresetId: existing?.boundVoicePresetId,
    skipIntroSec: existing?.skipIntroSec,
    skipOutroSec: existing?.skipOutroSec,
    progress: existing
      ? {
          ...existing.progress,
          chapterIndex: Math.min(maxChapterIdx, Math.max(0, existing.progress.chapterIndex)),
        }
      : {
          chapterIndex: 0,
          positionSec: 0,
          sentenceIndex: 0,
          mode: 'tts',
          completedChapters: [],
          percent: 0,
        },
  };
}

export function getSavedLifeGuideSha(): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(LIFE_GUIDE_VERSION_KEY) : null;
  } catch {
    return null;
  }
}

export function saveLifeGuideSha(sha: string): void {
  try {
    if (typeof localStorage !== 'undefined' && sha) {
      localStorage.setItem(LIFE_GUIDE_VERSION_KEY, sha);
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}
