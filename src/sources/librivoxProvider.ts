import type { Book, BookChapter } from '../types/book';
import type { BookSourceProvider, CatalogBookItem } from './types';
import { generateId, naturalCompare, pickCoverPalette } from '../utils/format';
import { nativeFetch } from '../utils/nativeFetch';

/**
 * Escape user input for an Apache Lucene query (archive.org advancedsearch).
 * Lucene treats `+ - && || ! ( ) { } [ ] ^ " ~ * ? : \ /` as syntax, so an
 * unescaped query like `C++` or `(draft)` breaks the search request.
 */
export function escapeLuceneQuery(raw: string): string {
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/(&&|\|\||[+\-!(){}[\]^"~*?:\\/])/g, (match) =>
      match
        .split('')
        .map((ch) => `\\${ch}`)
        .join('')
    );
}

/**
 * Curated public-domain LibriVox classics hosted on Internet Archive (CORS-friendly & 100% Public Domain).
 * Serves both as instant featured recommendations and offline fallback when network is unavailable.
 */
const CURATED_LIBRIVOX_CLASSICS: CatalogBookItem[] = [
  {
    id: 'ia:art_of_war_librivox',
    providerId: 'librivox',
    title: 'The Art of War (孙子兵法 · 英文公版有声书)',
    author: 'Sun Tzu (tr. Lionel Giles)',
    description:
      '中国古代兵学圣典《孙子兵法》经典英译版公版有声书，由 LibriVox 志愿者公益录制，收录完整 13 篇。',
    language: 'en-US',
    tags: ['哲学谋略', 'Public Domain', 'LibriVox'],
    coverUrl: 'https://archive.org/services/img/art_of_war_librivox',
    coverPalette: ['#8F3D3D', '#521E1E', '#F8DFDF'],
    durationLabel: '约 1 小时 12 分',
    externalId: 'art_of_war_librivox',
    sourceUrl: 'https://archive.org/details/art_of_war_librivox',
    license: 'Public Domain (CC0)',
  },
  {
    id: 'ia:pride_and_prejudice_librivox',
    providerId: 'librivox',
    title: 'Pride and Prejudice (傲慢与偏见)',
    author: 'Jane Austen',
    description:
      '简·奥斯汀代表作完整有声书版本，细腻优雅的英文朗读，非常适合精听与日常通勤收听。',
    language: 'en-US',
    tags: ['经典文学', '爱情', 'LibriVox'],
    coverUrl: 'https://archive.org/services/img/pride_and_prejudice_librivox',
    coverPalette: ['#7B4B6A', '#47253B', '#F4E3EE'],
    durationLabel: '约 11 小时 35 分',
    externalId: 'pride_and_prejudice_librivox',
    sourceUrl: 'https://archive.org/details/pride_and_prejudice_librivox',
    license: 'Public Domain (CC0)',
  },
  {
    id: 'ia:adventures_sherlock_holmes_0710_librivox',
    providerId: 'librivox',
    title: 'The Adventures of Sherlock Holmes (福尔摩斯探案集)',
    author: 'Arthur Conan Doyle',
    description:
      '柯南·道尔经典侦探短篇集，收录《波希米亚丑闻》《红发会》《斑点带子案》等十二桩名案。',
    language: 'en-US',
    tags: ['侦探悬疑', '短篇集', 'LibriVox'],
    coverUrl: 'https://archive.org/services/img/adventures_sherlock_holmes_0710_librivox',
    coverPalette: ['#3B4F73', '#1E2A40', '#DEE7F7'],
    durationLabel: '约 10 小时 48 分',
    externalId: 'adventures_sherlock_holmes_0710_librivox',
    sourceUrl: 'https://archive.org/details/adventures_sherlock_holmes_0710_librivox',
    license: 'Public Domain (CC0)',
  },
  {
    id: 'ia:meditations_0708_librivox',
    providerId: 'librivox',
    title: 'Meditations (沉思录)',
    author: 'Marcus Aurelius',
    description:
      '古罗马皇帝马可·奥勒留的斯多葛哲学随笔，静谧深沉，极适合睡前开启定时关闭慢慢聆听。',
    language: 'en-US',
    tags: ['哲学思辨', '睡前推荐', 'LibriVox'],
    coverUrl: 'https://archive.org/services/img/meditations_0708_librivox',
    coverPalette: ['#4B5B45', '#283324', '#E4ECD9'],
    durationLabel: '约 5 小时 20 分',
    externalId: 'meditations_0708_librivox',
    sourceUrl: 'https://archive.org/details/meditations_0708_librivox',
    license: 'Public Domain (CC0)',
  },
  {
    id: 'ia:time_machine_librivox',
    providerId: 'librivox',
    title: 'The Time Machine (时间机器)',
    author: 'H. G. Wells',
    description:
      '威尔斯科幻开山之作，短小精悍，跟随时间旅行者跨越八十万年探索人类文明的未来。',
    language: 'en-US',
    tags: ['科幻经典', '中篇', 'LibriVox'],
    coverUrl: 'https://archive.org/services/img/time_machine_librivox',
    coverPalette: ['#2E5B74', '#183445', '#D6EAF4'],
    durationLabel: '约 3 小时 15 分',
    externalId: 'time_machine_librivox',
    sourceUrl: 'https://archive.org/details/time_machine_librivox',
    license: 'Public Domain (CC0)',
  },
  {
    id: 'ia:grimm_fairy_tales_librivox',
    providerId: 'librivox',
    title: "Grimms' Fairy Tales (格林童话选集)",
    author: 'Jacob & Wilhelm Grimm',
    description:
      '家喻户晓的世界公版童话故事合集，章节独立、节奏轻松，适合亲子或语言学习听读。',
    language: 'en-US',
    tags: ['童话故事', '轻松入门', 'LibriVox'],
    coverUrl: 'https://archive.org/services/img/grimm_fairy_tales_librivox',
    coverPalette: ['#9C6B30', '#5E3D16', '#F7EBD6'],
    durationLabel: '约 9 小时 40 分',
    externalId: 'grimm_fairy_tales_librivox',
    sourceUrl: 'https://archive.org/details/grimm_fairy_tales_librivox',
    license: 'Public Domain (CC0)',
  },
];

interface ArchiveSearchDoc {
  identifier: string;
  title?: string;
  creator?: string | string[];
  description?: string | string[];
  language?: string | string[];
  runtime?: string;
}

interface ArchiveFileEntry {
  name: string;
  format?: string;
  title?: string;
  length?: string;
  track?: string;
}

function parseArchiveLength(raw?: string): number {
  if (!raw) return 0;
  if (/^\d+(\.\d+)?$/.test(raw)) return Math.round(parseFloat(raw));
  const parts = raw.split(':').map((n) => parseFloat(n));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2]);
  if (parts.length === 2) return Math.round(parts[0] * 60 + parts[1]);
  return Math.round(parts[0] || 0);
}

function stripTags(input: string): string {
  return input.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

export class LibriVoxArchiveProvider implements BookSourceProvider {
  readonly id = 'librivox';
  readonly name = 'LibriVox 公版有声书库';
  readonly description =
    '基于 Internet Archive 开放 API 检索全球最大公益免费公版有声书库（CC0 / Public Domain），无需登录、合法开源。';
  readonly homepage = 'https://librivox.org';
  readonly licenseNote = '所有音频均属公版领域（Public Domain），由全球志愿者公益录制。';
  readonly capabilities = ['featured', 'search', 'audio'] as const as BookSourceProvider['capabilities'];

  async getFeatured(): Promise<CatalogBookItem[]> {
    return CURATED_LIBRIVOX_CLASSICS;
  }

  async search(query: string): Promise<CatalogBookItem[]> {
    const trimmed = query.trim();
    if (!trimmed) return this.getFeatured();

    // Local quick match against curated list first as fallback
    const localHits = CURATED_LIBRIVOX_CLASSICS.filter(
      (item) =>
        item.title.toLowerCase().includes(trimmed.toLowerCase()) ||
        item.author.toLowerCase().includes(trimmed.toLowerCase()) ||
        item.tags.some((t) => t.toLowerCase().includes(trimmed.toLowerCase()))
    );

    try {
      const luceneQ = escapeLuceneQuery(trimmed);
      const query = encodeURIComponent(`collection:librivoxaudio AND (${luceneQ})`);
      const fields = ['identifier', 'title', 'creator', 'description', 'language', 'runtime']
        .map((f) => `fl%5B%5D=${encodeURIComponent(f)}`)
        .join('&');
      const url =
        `https://archive.org/advancedsearch.php` +
        `?q=${query}&${fields}` +
        `&sort%5B%5D=${encodeURIComponent('downloads desc')}&rows=16&page=1&output=json`;

      const res = await nativeFetch(url, { method: 'GET', timeoutMs: 8000 });

      if (!res.ok) return localHits;
      const json = (await res.json()) as { response?: { docs?: ArchiveSearchDoc[] } };
      const docs = json.response?.docs ?? [];

      const remoteItems: CatalogBookItem[] = docs.map((doc) => {
        const title = doc.title || doc.identifier;
        const creator = Array.isArray(doc.creator)
          ? doc.creator.join(', ')
          : doc.creator || 'LibriVox Volunteer';
        const rawDesc = Array.isArray(doc.description)
          ? doc.description.join(' ')
          : doc.description || 'LibriVox 免费公版有声书';
        const lang = Array.isArray(doc.language)
          ? doc.language[0] || 'en-US'
          : doc.language || 'en-US';

        return {
          id: `ia:${doc.identifier}`,
          providerId: this.id,
          title,
          author: creator,
          description: stripTags(rawDesc).slice(0, 220),
          language: lang,
          tags: ['LibriVox', 'Public Domain'],
          coverUrl: `https://archive.org/services/img/${doc.identifier}`,
          coverPalette: pickCoverPalette(title),
          durationLabel: doc.runtime || undefined,
          externalId: doc.identifier,
          sourceUrl: `https://archive.org/details/${doc.identifier}`,
          license: 'Public Domain (CC0)',
        };
      });

      // Deduplicate by externalId
      const seen = new Set(localHits.map((i) => i.externalId));
      const merged = [...localHits];
      for (const item of remoteItems) {
        if (!seen.has(item.externalId)) {
          seen.add(item.externalId);
          merged.push(item);
        }
      }
      return merged;
    } catch {
      return localHits;
    }
  }

  async resolveBook(item: CatalogBookItem): Promise<Book> {
    const identifier = item.externalId;
    const metaUrl = `https://archive.org/metadata/${encodeURIComponent(identifier)}`;

    let res: Response;
    try {
      res = await nativeFetch(metaUrl, { method: 'GET', timeoutMs: 12000 });
    } catch {
      throw new Error('无法连接 LibriVox 公版书库（网络不可达或请求超时），请稍后重试。');
    }

    if (!res.ok) {
      throw new Error(`无法获取公版书章节列表（HTTP ${res.status}）`);
    }

    const data = (await res.json()) as {
      files?: ArchiveFileEntry[];
      metadata?: { title?: string; creator?: string; description?: string };
    };

    const files = data.files ?? [];
    // Prefer 64kbps MP3 for smooth mobile/PWA streaming; fallback to 128kbps or standard VBR MP3
    let mp3s = files.filter(
      (f) => f.format === '64Kbps MP3' || (f.name.endsWith('_64kb.mp3') && !f.name.includes('__'))
    );
    if (mp3s.length === 0) {
      mp3s = files.filter(
        (f) =>
          (f.format === '128Kbps MP3' || f.format === 'VBR MP3' || f.name.toLowerCase().endsWith('.mp3')) &&
          !f.name.endsWith('_64kb.mp3')
      );
    }

    mp3s.sort((a, b) => {
      const ta = parseInt(a.track || '', 10);
      const tb = parseInt(b.track || '', 10);
      if (!Number.isNaN(ta) && !Number.isNaN(tb) && ta !== tb) return ta - tb;
      return naturalCompare(a.name, b.name);
    });

    if (mp3s.length === 0) {
      throw new Error('该条目未包含可直接流式播放的 MP3 章节文件。');
    }

    const bookId = generateId('lvx');
    const chapters: BookChapter[] = mp3s.map((file, idx) => ({
      id: generateId(`lch${idx}`),
      index: idx,
      title:
        file.title?.trim() ||
        file.name
          .replace(/_64kb\.mp3$/i, '')
          .replace(/\.mp3$/i, '')
          .replace(/[_-]+/g, ' '),
      audioUrl: `https://archive.org/download/${encodeURIComponent(identifier)}/${encodeURIComponent(file.name)}`,
      durationSec: parseArchiveLength(file.length),
    }));

    const totalDurationSec = chapters.reduce((acc, c) => acc + (c.durationSec ?? 0), 0);

    return {
      id: bookId,
      title: item.title,
      author: item.author,
      narrator: 'LibriVox Volunteers',
      description: item.description || stripTags(data.metadata?.description || ''),
      language: item.language || 'en-US',
      tags: [...new Set([...item.tags, `${chapters.length} 章`])],
      sourceKind: 'librivox',
      sourceId: this.id,
      sourceUrl: item.sourceUrl,
      coverUrl: item.coverUrl,
      coverPalette: item.coverPalette,
      chapters,
      totalDurationSec,
      isFavorite: false,
      addedAt: Date.now(),
      progress: {
        chapterIndex: 0,
        positionSec: 0,
        sentenceIndex: 0,
        mode: 'audio',
        completedChapters: [],
        percent: 0,
      },
    };
  }
}
