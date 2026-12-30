import { nativeFetch } from './nativeFetch';

export interface CoverCandidate {
  id: string;
  title: string;
  author: string;
  coverUrl: string;
  source: string;
}

interface OpenLibraryDoc {
  key: string;
  title?: string;
  author_name?: string[];
  cover_i?: number;
}

/**
 * Search free, open-access book covers via Open Library (no API key required, CORS-enabled).
 */
export async function searchBookCovers(
  title: string,
  author?: string
): Promise<CoverCandidate[]> {
  const qTitle = title.trim();
  if (!qTitle) return [];

  const params = new URLSearchParams({
    title: qTitle,
    limit: '8',
    fields: 'key,title,author_name,cover_i',
  });
  if (author && author.trim() && !/本地|导入|未知|公版/.test(author)) {
    params.set('author', author.trim());
  }

  const controller = new AbortController();
  const timeout = globalThis.setTimeout(() => controller.abort(), 8000);
  try {
    const res = await nativeFetch(`https://openlibrary.org/search.json?${params.toString()}`, {
      signal: controller.signal,
      timeoutMs: 8000,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { docs?: OpenLibraryDoc[] };
    const docs = (data.docs ?? []).filter((d) => typeof d.cover_i === 'number');
    return docs.slice(0, 6).map((d) => ({
      id: `${d.key}-${d.cover_i}`,
      title: d.title || qTitle,
      author: d.author_name?.[0] || author || '',
      coverUrl: `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg`,
      source: 'Open Library',
    }));
  } catch {
    return [];
  } finally {
    globalThis.clearTimeout(timeout);
  }
}
