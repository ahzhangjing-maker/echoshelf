import { nativeFetch } from '../utils/nativeFetch';
import { sanitizeRemoteHttpUrl } from '../utils/remoteUrlSafety';

export interface PodcastSearchResult {
  id: string;
  title: string;
  author: string;
  feedUrl: string;
  artworkUrl?: string;
  episodeCount?: number;
  genre?: string;
}

interface ItunesPodcastRawItem {
  collectionId?: number;
  collectionName?: string;
  trackName?: string;
  artistName?: string;
  feedUrl?: string;
  artworkUrl600?: string;
  artworkUrl100?: string;
  trackCount?: number;
  primaryGenreName?: string;
}

const ITUNES_SEARCH_BASE = ['https', '://', 'itunes.apple.com', '/search'].join('');

export function normalizeItunesPodcastResults(rawResults: unknown): PodcastSearchResult[] {
  if (!Array.isArray(rawResults)) return [];
  const out: PodcastSearchResult[] = [];
  const seenFeeds = new Set<string>();

  for (const entry of rawResults) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as ItunesPodcastRawItem;
    const rawFeed = typeof item.feedUrl === 'string' ? item.feedUrl.trim() : '';
    const safeFeed = sanitizeRemoteHttpUrl(rawFeed, { allowLocal: false });
    if (!safeFeed || seenFeeds.has(safeFeed)) continue;
    seenFeeds.add(safeFeed);

    const title =
      (typeof item.collectionName === 'string' && item.collectionName.trim()) ||
      (typeof item.trackName === 'string' && item.trackName.trim()) ||
      '';
    if (!title) continue;

    const author =
      (typeof item.artistName === 'string' && item.artistName.trim()) || 'Podcast Creator';
    const rawArtwork = item.artworkUrl600 || item.artworkUrl100 || '';
    const artworkUrl = rawArtwork
      ? sanitizeRemoteHttpUrl(rawArtwork, { allowLocal: false }) ?? undefined
      : undefined;
    const id =
      typeof item.collectionId === 'number' && Number.isFinite(item.collectionId)
        ? `itunes:${item.collectionId}`
        : `itunes:${safeFeed}`;

    out.push({
      id,
      title,
      author,
      feedUrl: safeFeed,
      ...(artworkUrl ? { artworkUrl } : {}),
      ...(typeof item.trackCount === 'number' && item.trackCount > 0
        ? { episodeCount: Math.floor(item.trackCount) }
        : {}),
      ...(typeof item.primaryGenreName === 'string' && item.primaryGenreName.trim()
        ? { genre: item.primaryGenreName.trim() }
        : {}),
    });
  }

  return out;
}

export async function searchPodcastsByName(
  rawTerm: string,
  options?: { limit?: number; timeoutMs?: number }
): Promise<PodcastSearchResult[]> {
  const term = rawTerm.trim();
  if (!term) return [];

  const limit = Math.max(1, Math.min(25, options?.limit ?? 12));
  const timeoutMs = Math.max(2000, Math.min(20_000, options?.timeoutMs ?? 8000));
  const endpoint = `${ITUNES_SEARCH_BASE}?media=podcast&entity=podcast&limit=${limit}&term=${encodeURIComponent(term)}`;

  const res = await nativeFetch(endpoint, { method: 'GET', timeoutMs });
  if (!res.ok) {
    throw new Error(`播客搜索请求失败（HTTP ${res.status}）`);
  }
  const data = (await res.json()) as { results?: unknown };
  return normalizeItunesPodcastResults(data?.results);
}
