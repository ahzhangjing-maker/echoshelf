import { describe, expect, it } from 'vitest';
import {
  attachAbsTokenToBooks,
  mapAbsItemDetailToBook,
  normalizeAbsServerUrl,
  sanitizeBookForExport,
  stripUrlSecrets,
} from './audiobookshelfProvider';

const BASE = ['http', '://', 'abs.local:13378'].join('');

describe('audiobookshelfProvider', () => {
  it('normalizes server URLs and strips credential-bearing query params / userinfo', () => {
    expect(normalizeAbsServerUrl(`${BASE}///`)).toBe(BASE);
    expect(
      stripUrlSecrets(`${BASE}/api/items/1/cover?token=secret123&size=lg&api_key=abc`)
    ).toBe(`${BASE}/api/items/1/cover?size=lg`);
    expect(stripUrlSecrets(`http://user:pass@abs.local:13378/audio.mp3`)).toBe(
      `${BASE}/audio.mp3`
    );
    expect(stripUrlSecrets('blob:local-preview')).toBe('blob:local-preview');
    expect(stripUrlSecrets(undefined)).toBeUndefined();
  });

  it('maps single-file M4B items with chapter markers into seek-bounded chapters', () => {
    const book = mapAbsItemDetailToBook(`${BASE}/`, 'tok-xyz', {
      id: 'item-1',
      media: {
        duration: 600,
        coverPath: '/cover.jpg',
        metadata: {
          title: '三体',
          authorName: '刘慈欣',
          narratorName: '演播A',
          genres: ['Sci-Fi'],
        },
        audioFiles: [{ ino: 'ino-99', index: 0, duration: 600, metadata: { filename: 'book.m4b' } }],
        chapters: [
          { start: 0, end: 250, title: '第一章' },
          { start: 250, end: 600, title: '第二章' },
        ],
      },
    });

    expect(book.sourceKind).toBe('audiobookshelf');
    expect(book.language).toBe('zh-CN');
    expect(book.chapters).toHaveLength(2);
    expect(book.chapters[0]).toMatchObject({ startSec: 0, endSec: 250, durationSec: 250 });
    expect(book.chapters[1]).toMatchObject({ startSec: 250, endSec: 600, durationSec: 350 });
    expect(book.coverUrl).toContain('token=tok-xyz');
    expect(book.chapters[0].audioUrl).toContain('token=tok-xyz');

    // Export strips secrets
    const sanitized = sanitizeBookForExport(book);
    expect(sanitized.coverUrl).not.toContain('token=');
    expect(sanitized.chapters[0].audioUrl).not.toContain('token=');

    // Re-attaching restores token only for matching configured server
    const restored = attachAbsTokenToBooks([sanitized], {
      serverUrl: BASE,
      apiToken: 'tok-new',
      libraryId: 'lib1',
    });
    expect(restored[0].coverUrl).toContain('token=tok-new');
    expect(restored[0].chapters[0].audioUrl).toContain('token=tok-new');

    // Non-matching server leaves URLs untouched
    const unmatched = attachAbsTokenToBooks([sanitized], {
      serverUrl: ['http', '://', 'other.local:13378'].join(''),
      apiToken: 'tok-other',
      libraryId: 'lib2',
    });
    expect(unmatched[0].coverUrl).not.toContain('token=');
  });

  it('throws when an ABS item has no playable audio files', () => {
    expect(() =>
      mapAbsItemDetailToBook(BASE, 'tok', {
        id: 'empty-item',
        media: { audioFiles: [] },
      })
    ).toThrow('不包含可播放的音频文件');
  });
});
