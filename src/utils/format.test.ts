// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import {
  estimateTextDurationSec,
  exportNotesToMarkdown,
  formatDurationHuman,
  formatRelativeTime,
  formatTime,
  getPastDateKeys,
  getTodayDateKey,
  naturalCompare,
  pickCoverPalette,
  splitIntoSentences,
} from './format';
import { resolveZipPath, splitTextIntoChapters } from '../parsers/localImport';
import { parseCustomJsonBook, SAMPLE_CUSTOM_JSON } from '../sources/customJsonProvider';
import { SEED_PUBLIC_DOMAIN_BOOKS } from '../data/seedBooks';
import { sourceRegistry } from '../sources/registry';
import {
  createLibraryBackup,
  DEFAULT_SETTINGS,
  parseLibraryBackup,
} from '../storage/libraryStore';
import {
  CURRENT_SCHEMA_VERSION,
  getV1MigrationSnapshot,
  inferCopyrightStatus,
  KEY_SCHEMA_VERSION,
  migrateBooksV1ToV2,
  rollbackStorageToV1,
  runStorageMigrations,
} from '../storage/migrations';
import {
  cleanExtractedEbookText,
  decompressPalmDoc,
  EBOOK_FORMAT_MATRIX,
} from '../parsers/ebookParsers';
import {
  cleanChapterTextForSpeech,
  DEFAULT_CLEANING_RULES,
} from '../studio/textCleaner';
import { stripId3v2Header, writeId3v2Tag } from '../studio/id3Writer';
import {
  buildFfmetadataText,
  splitTextIntoSynthesisChunks,
} from '../studio/audiobookBuilder';
import { ALL_TTS_ADAPTERS } from '../tts/adapters';
import { auditionWithFallback } from '../tts/manager';
import { parseNovelToDramaScript } from '../drama/scriptParser';
import {
  analyzeCharactersOffline,
  extractKeyTakeawaysOffline,
  organizeNotesOffline,
  retrieveGroundedPassages,
  summarizeChapterOffline,
} from '../ai/offlineAnalyzer';
import { buildWebDavFileUrl } from '../sync/webdavSync';
import { compareSemver } from './updater';
import { parseM4bBuffer } from '../parsers/m4bParser';
import { AudiobookAudioProcessor } from '../player/audioProcessor';
import { pickBestNaturalSystemVoice } from '../player/ttsEngine';
import { ensureLocaleLoaded, resolveLocale, translate, ZH_DICT } from '../i18n';
import { EN_DICT } from '../i18n/en';
import { mapAbsItemDetailToBook } from '../sources/audiobookshelfProvider';
import { parseOpdsFeed } from '../sources/opdsProvider';
import { CURATED_DESKTOP_NEURAL_VOICES } from '../tts/adapters';
import { sortBooksList } from '../views/BookshelfView';
import {
  applyPronunciationRules,
  createPronunciationRule,
  validatePronunciationRule,
} from '../tts/pronunciation';
import {
  buildQuickTextBook,
  cleanMarkdownForListening,
  extractArticleFromHtml,
} from '../parsers/webArticleParser';
import {
  computeChapterSkipBounds,
  computeSleepFadeVolume,
  computeSmartRewindTarget,
} from './audioPlaybackHelpers';
import { ZhPublicDomainProvider } from '../sources/zhPublicDomainProvider';
import {
  applyBookChapterEdits,
  deleteBookChapter,
  mergeBookChapterWithNext,
  moveBookChapter,
  renameBookChapter,
} from '../context/bookStateHelpers';
import {
  mergeBooksByRecency,
  mergeDailyStatsMax,
  preserveLocalSecretsOnReplace,
  shouldTriggerAutoWebDavSync,
} from '../context/backupHelpers';
import {
  accumulateDailyStat,
  buildListeningHeatmap,
} from '../context/playbackStatsHelpers';

describe('format utilities', () => {
  it('formats audio timestamps accurately', () => {
    expect(formatTime(0)).toBe('00:00');
    expect(formatTime(65)).toBe('01:05');
    expect(formatTime(3661)).toBe('1:01:01');
  });

  it('formats human-readable durations', () => {
    expect(formatDurationHuman(120)).toBe('2 分钟');
    expect(formatDurationHuman(5400)).toBe('1 小时 30 分钟');
  });

  it('naturally orders numbered chapter filenames', () => {
    const names = ['ch10.mp3', 'ch2.mp3', 'ch1.mp3'];
    expect([...names].sort(naturalCompare)).toEqual(['ch1.mp3', 'ch2.mp3', 'ch10.mp3']);
  });

  it('estimates speaking duration for CJK and Latin text', () => {
    expect(estimateTextDurationSec('测试'.repeat(120), 'zh-CN')).toBe(60);
    expect(estimateTextDurationSec('hello '.repeat(150), 'en-US')).toBe(60);
  });

  it('splits Chinese and English prose into TTS-friendly sentences', () => {
    const zh = '道可道，非常道。名可名，非常名！无名天地之始？';
    expect(splitIntoSentences(zh)).toEqual([
      '道可道，非常道。',
      '名可名，非常名！',
      '无名天地之始？',
    ]);

    const en = 'Alice was tired. Suddenly a White Rabbit ran past! Where was it going?';
    expect(splitIntoSentences(en)).toHaveLength(3);
  });

  it('exports notes to structured Markdown', () => {
    const md = exportNotesToMarkdown([
      {
        id: 'n1',
        bookId: 'b1',
        bookTitle: '道德经',
        chapterIndex: 0,
        chapterTitle: '第一章',
        mode: 'tts',
        positionSec: 0,
        sentenceIndex: 0,
        excerpt: '道可道，非常道。',
        note: '开篇即点题',
        tag: '金句',
        createdAt: 1700000000000,
      },
    ]);
    expect(md).toContain('## 《道德经》');
    expect(md).toContain('> 道可道，非常道。');
    expect(md).toContain('开篇即点题');
    expect(md).toContain('`#金句`');
  });

  it('handles invalid and English duration/time inputs', () => {
    expect(formatTime(Number.NaN)).toBe('00:00');
    expect(formatTime(-5)).toBe('00:00');
    expect(formatDurationHuman(Number.POSITIVE_INFINITY)).toBe('约 1 分钟');
    expect(formatDurationHuman(0, 'en')).toBe('~1 min');
    expect(formatDurationHuman(15, 'en')).toBe('1 min');
    expect(formatDurationHuman(3600, 'en')).toBe('1h');
    expect(formatDurationHuman(5400, 'en')).toBe('1h 30m');
    expect(formatDurationHuman(3600)).toBe('1 小时');
  });

  it('formats date keys and rolling past-day keys', () => {
    expect(getTodayDateKey(new Date(2026, 11, 3))).toBe('2026-12-03');
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 11, 3, 12, 0, 0));
      expect(getPastDateKeys(3)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03']);
      expect(getPastDateKeys(0)).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('formats relative listening time across every bucket in both locales', () => {
    vi.useFakeTimers();
    try {
      const now = new Date(2026, 11, 3, 12, 0, 0).getTime();
      vi.setSystemTime(now);
      expect(formatRelativeTime(undefined)).toBe('尚未收听');
      expect(formatRelativeTime(undefined, 'en')).toBe('Not played yet');
      expect(formatRelativeTime(now - 10_000)).toBe('刚刚');
      expect(formatRelativeTime(now - 10_000, 'en')).toBe('Just now');
      expect(formatRelativeTime(now - 5 * 60_000)).toBe('5 分钟前');
      expect(formatRelativeTime(now - 5 * 60_000, 'en')).toBe('5m ago');
      expect(formatRelativeTime(now - 3 * 3600_000)).toBe('3 小时前');
      expect(formatRelativeTime(now - 3 * 3600_000, 'en')).toBe('3h ago');
      expect(formatRelativeTime(now - 2 * 86400_000)).toBe('2 天前');
      expect(formatRelativeTime(now - 2 * 86400_000, 'en')).toBe('2d ago');
      const oldTs = new Date(2025, 4, 9, 12, 0, 0).getTime();
      expect(formatRelativeTime(oldTs)).toBe('5月9日');
      expect(formatRelativeTime(oldTs, 'en')).toMatch(/May 9/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('gently splits long unpunctuated passages and reattaches closing quotes', () => {
    const long = '首句内容，' + '逗号分隔的内容，'.repeat(40);
    const parts = splitIntoSentences(long);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= 140)).toBe(true);
    expect(parts.join('')).toBe(long);

    expect(splitIntoSentences('他说：“早。”，转身离开。')).toEqual([
      '他说：“早。”',
      '，转身离开。',
    ]);
    expect(splitIntoSentences('  \n　 ')).toEqual([]);
  });

  it('picks deterministic cover palettes and exports audio notes with timecodes', () => {
    const p1 = pickCoverPalette('道德经');
    expect(p1).toHaveLength(3);
    expect(p1.every((c) => /^#[0-9A-Fa-f]{6}$/.test(c))).toBe(true);
    expect(pickCoverPalette('道德经')).toEqual(p1);
    expect(pickCoverPalette('庄子')).not.toEqual(p1);

    const md = exportNotesToMarkdown([
      {
        id: 'n2',
        bookId: 'b2',
        bookTitle: '有声书',
        chapterIndex: 1,
        chapterTitle: '第二章',
        mode: 'audio',
        positionSec: 125,
        sentenceIndex: 0,
        excerpt: '',
        note: '转场自然',
        createdAt: 1700000000000,
      },
    ]);
    expect(md).toContain('音频 02:05');
    expect(md).toContain('转场自然');
  });
});

describe('chapter, epub path, backup & source registry', () => {
  it('auto-detects Chinese chapter headings in plain TXT files', () => {
    const raw = `楔子\n这是一个简短的开场介绍段落，用来测试序言识别是否正常。\n\n第一章 初入江湖\n清晨山雾缭绕，少年背起行囊踏上旅途。\n\n第二章 风雨夜归\n夜幕低垂，客栈灯火摇曳。`;
    const chapters = splitTextIntoChapters(raw, '测试小说');
    expect(chapters.length).toBe(3);
    expect(chapters[1].title).toContain('第一章');
    expect(chapters[2].title).toContain('第二章');
  });

  it('resolves relative EPUB zip paths and strips hash anchors', () => {
    expect(resolveZipPath('OEBPS/Text', '../Text/ch01.xhtml#section2')).toBe(
      'OEBPS/Text/ch01.xhtml'
    );
    expect(resolveZipPath('OEBPS', 'chapter%201.xhtml#top')).toBe('OEBPS/chapter 1.xhtml');
  });

  it('creates and validates library backup payloads', () => {
    const backup = createLibraryBackup({
      books: SEED_PUBLIC_DOMAIN_BOOKS,
      notes: [],
      dailyStats: [{ date: '2026-12-24', seconds: 320, sessions: 2, chaptersCompleted: 1 }],
      history: [],
      settings: DEFAULT_SETTINGS,
    });
    const parsed = parseLibraryBackup(JSON.stringify(backup));
    expect(parsed.app).toBe('EchoShelf');
    expect(parsed.books).toHaveLength(3);
    expect(parsed.dailyStats[0].seconds).toBe(320);

    expect(() => parseLibraryBackup('{"app":"Other"}')).toThrow();
    expect(() => parseLibraryBackup('not-json')).toThrow();
  });

  it('parses EchoShelf Open JSON book specification', () => {
    const book = parseCustomJsonBook(SAMPLE_CUSTOM_JSON);
    expect(book.title).toBe('古诗三首 · 声韵夜听');
    expect(book.chapters.length).toBe(2);
    expect(book.progress.mode).toBe('tts');
  });

  it('ships valid public-domain starter books including dual-mode book', () => {
    expect(SEED_PUBLIC_DOMAIN_BOOKS.length).toBe(3);
    const alice = SEED_PUBLIC_DOMAIN_BOOKS.find((b) => b.id === 'demo-alice-wonderland');
    expect(alice).toBeDefined();
    expect(alice?.chapters[0].audioUrl).toContain('archive.org');
    expect(alice?.chapters[0].textContent?.length).toBeGreaterThan(100);
  });

  it('registers default LibriVox public-domain provider', () => {
    const providers = sourceRegistry.getAll();
    expect(providers.some((p) => p.id === 'librivox')).toBe(true);
  });

  it('compares semantic versions accurately for in-app update checks', () => {
    expect(compareSemver('1.3.0', '1.2.5')).toBe(1);
    expect(compareSemver('v1.3.0', '1.3.0')).toBe(0);
    expect(compareSemver('1.2.4', 'v1.3.0')).toBe(-1);
    expect(compareSemver('2.0.0', '1.9.9')).toBe(1);
  });
});

describe('v2 schema migration, rollback & ebook parsers', () => {
  it('infers copyright status and migrates v1 books safely to v2', () => {
    expect(inferCopyrightStatus({ sourceKind: 'librivox' })).toBe('public-domain');
    expect(inferCopyrightStatus({ sourceKind: 'local-pdf' })).toBe('personal-local');
    expect(inferCopyrightStatus({ sourceKind: 'rss' })).toBe('custom-source');

    const migrated = migrateBooksV1ToV2(SEED_PUBLIC_DOMAIN_BOOKS);
    expect(migrated.every((b) => b.copyrightStatus === 'public-domain')).toBe(true);
  });

  it('migrates v1 localStorage to v2 with rollback snapshot and restores cleanly', () => {
    const store = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };
    const orig = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      value: mockStorage,
      configurable: true,
    });
    try {
      const rawV1Books = JSON.stringify([SEED_PUBLIC_DOMAIN_BOOKS[0]]);
      const rawV1Settings = JSON.stringify({ theme: 'sepia', playbackRate: 1.25 });
      mockStorage.setItem('echoshelf_books_v1', rawV1Books);
      mockStorage.setItem('echoshelf_settings_v1', rawV1Settings);

      const res = runStorageMigrations(DEFAULT_SETTINGS);
      expect(res.migrated).toBe(true);
      expect(res.version).toBe(CURRENT_SCHEMA_VERSION);
      expect(mockStorage.getItem(KEY_SCHEMA_VERSION)).toBe('2');

      const snap = getV1MigrationSnapshot();
      expect(snap).not.toBeNull();
      expect(snap?.rawSettings).toBe(rawV1Settings);

      const upgradedSettings = JSON.parse(mockStorage.getItem('echoshelf_settings_v1')!);
      expect(upgradedSettings.theme).toBe('sepia');
      expect(upgradedSettings.shortcuts.togglePlay).toBe('Space');

      // Rollback restores pre-migration snapshot data; schema stays CURRENT so the restored
      // data is not immediately re-migrated on boot.
      expect(rollbackStorageToV1()).toBe(true);
      expect(mockStorage.getItem(KEY_SCHEMA_VERSION)).toBe(String(CURRENT_SCHEMA_VERSION));
      expect(mockStorage.getItem('echoshelf_settings_v1')).toBe(rawV1Settings);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        value: orig,
        configurable: true,
      });
    }
  });

  it('strips sensitive API keys and WebDAV passwords from exported backups', () => {
    const dirtySettings = {
      ...DEFAULT_SETTINGS,
      ttsConfig: { ...DEFAULT_SETTINGS.ttsConfig, compatApiKey: 'sk-secret-tts' },
      aiConfig: { ...DEFAULT_SETTINGS.aiConfig, apiKey: 'sk-secret-ai' },
      webdavConfig: { ...DEFAULT_SETTINGS.webdavConfig, password: 'my-secret-password' },
    };
    const backup = createLibraryBackup({
      books: SEED_PUBLIC_DOMAIN_BOOKS,
      notes: [],
      dailyStats: [],
      history: [],
      settings: dirtySettings,
    });
    expect(backup.schemaVersion).toBe(2);
    expect(backup.settings.ttsConfig.compatApiKey).toBe('');
    expect(backup.settings.aiConfig.apiKey).toBe('');
    expect(backup.settings.webdavConfig.password).toBe('');
  });

  it('cleans extracted ebook text and decompresses PalmDOC LZ77 bytes', () => {
    const raw = '\uFEFF第一章\r\n\r\n- 12 -\r\n\r\nhello\u00ADworld   \n\n\n\n第二段';
    const cleaned = cleanExtractedEbookText(raw);
    expect(cleaned).not.toContain('\uFEFF');
    expect(cleaned).not.toContain('\u00AD');
    expect(cleaned).not.toContain('- 12 -');
    expect(cleaned).toContain('helloworld');

    // PalmDOC test: literal "ABC" + space-compressed 'd' (0x80 | 0x64 = 0xE4 -> " d")
    const encoded = new Uint8Array([0x41, 0x42, 0x43, 0xe4]);
    const decoded = new TextDecoder().decode(decompressPalmDoc(encoded));
    expect(decoded).toBe('ABC d');
    expect(EBOOK_FORMAT_MATRIX.length).toBeGreaterThanOrEqual(6);
  });
});

describe('AI Voice Workshop & Audiobook Studio engines', () => {
  it('cleans noisy PDF/TXT chapters with accurate line removal and line merging stats', () => {
    const noisy = [
      '第 12 页',
      '窗外细雨绵绵',
      '少年推开木门走入长街。',
      '关注微信公众号获取最新章节 https://example.com',
      'Page 13',
      '他说[1]：今夜月色真美！！！',
    ].join('\n');

    const res = cleanChapterTextForSpeech(noisy, {
      ...DEFAULT_CLEANING_RULES,
      removeFootnoteMarkers: true,
    });

    expect(res.stats.removedLines).toBe(3);
    expect(res.stats.mergedLines).toBe(1);
    expect(res.cleanedText).toContain('窗外细雨绵绵少年推开木门走入长街。');
    expect(res.cleanedText).not.toContain('微信公众号');
    expect(res.cleanedText).not.toContain('[1]');
    expect(res.cleanedText).toContain('今夜月色真美！');
  });

  it('writes valid ID3v2.3 header with Unicode metadata + APIC cover and strips cleanly', () => {
    const fakeMp3Frames = new Uint8Array([0xff, 0xfb, 0x90, 0x64, 0x11, 0x22, 0x33, 0x44]);
    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

    const tagged = writeId3v2Tag(fakeMp3Frames, {
      title: '第一章 道德经',
      artist: '老子',
      album: '道德经精读',
      track: '1/3',
      coverBytes: fakeJpeg,
      coverMime: 'image/jpeg',
    });

    // Starts with "ID3" version 3.0
    expect(String.fromCharCode(tagged[0], tagged[1], tagged[2])).toBe('ID3');
    expect(tagged[3]).toBe(3);
    expect(tagged.length).toBeGreaterThan(fakeMp3Frames.length + fakeJpeg.length + 30);

    // Stripping returns original audio frames byte-for-byte
    const stripped = stripId3v2Header(tagged);
    expect(Array.from(stripped)).toEqual(Array.from(fakeMp3Frames));
  });

  it('splits long text on sentence boundaries and builds valid FFMETADATA1 chapters', () => {
    const text = '这是一句很标准的中文测试句子。'.repeat(50);
    const chunks = splitTextIntoSynthesisChunks(text, 200);
    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks.every((c) => c.length <= 200)).toBe(true);

    const ffmeta = buildFfmetadataText(SEED_PUBLIC_DOMAIN_BOOKS[0], [
      { title: '第一章', durationSec: 120 },
      { title: '第二章', durationSec: 90 },
    ]);
    expect(ffmeta).toContain(';FFMETADATA1');
    expect(ffmeta).toContain('START=0');
    expect(ffmeta).toContain('END=120000');
    expect(ffmeta).toContain('START=120000');
    expect(ffmeta).toContain('END=210000');
  });

  it('falls back automatically to fallbackEngine when primary TTS engine fails', async () => {
    const origCompat = ALL_TTS_ADAPTERS['openai-compat'].audition;
    const origBrowser = ALL_TTS_ADAPTERS['browser-web-speech'].audition;
    let fallbackCalled = false;

    ALL_TTS_ADAPTERS['openai-compat'].audition = async () => {
      throw new Error('ECONNREFUSED');
    };
    ALL_TTS_ADAPTERS['browser-web-speech'].audition = async () => {
      fallbackCalled = true;
    };

    try {
      const res = await auditionWithFallback(
        '测试自动故障降级',
        'openai-compat',
        { lang: 'zh-CN', rate: 1, pitch: 1, volume: 0.9 },
        { ...DEFAULT_SETTINGS.ttsConfig, maxRetries: 0, fallbackEngine: 'browser-web-speech' }
      );
      expect(res.fellBack).toBe(true);
      expect(res.usedEngineId).toBe('browser-web-speech');
      expect(fallbackCalled).toBe(true);
    } finally {
      ALL_TTS_ADAPTERS['openai-compat'].audition = origCompat;
      ALL_TTS_ADAPTERS['browser-web-speech'].audition = origBrowser;
    }
  });
});

describe('AI Radio Drama, Offline Companion & WebDAV Sync', () => {
  it('extracts narrator and alternating speakers from Chinese and English prose', () => {
    const story = [
      '山林暮色沉沉。王生拱手笑道：“仙长法术高深，还望赐教。”',
      '道士微微颔首道：“切记不可心生贪念，否则穿墙必受其咎！”',
      '“弟子谨记在心！”',
      'Alice asked, "Where is the White Rabbit going?"',
    ].join('\n');

    const { lines, roles } = parseNovelToDramaScript(story);
    expect(lines.some((l) => l.role === '旁白')).toBe(true);
    expect(lines.some((l) => l.role === '王生' && l.type === 'dialogue')).toBe(true);
    expect(lines.some((l) => l.role === '道士' && l.type === 'dialogue')).toBe(true);
    expect(lines.some((l) => l.role === 'Alice' && l.type === 'dialogue')).toBe(true);
    // Third quote without explicit speaker alternates back to 王生
    const thirdQuote = lines.find((l) => l.text.includes('弟子谨记在心'));
    expect(thirdQuote?.role).toBe('王生');
    expect(roles.length).toBeGreaterThanOrEqual(4);
  });

  it('produces offline chapter summary, character co-occurrence graph, grounded quotes & study notes', () => {
    const chText = [
      '王生慕道多年，听闻崂山道士精于仙术，遂登山拜师。',
      '王生与道士在松下对坐论道，道士传授王生穿墙口诀。',
      '王生笑曰：“若能学会此术，归家定可令妻子惊叹。”',
      '道士叹道：“王生心浮气躁，恐难守戒律。”',
    ].join('\n');
    const records = [{ chapterIndex: 0, chapterTitle: '崂山道士', text: chText }];

    const summary = summarizeChapterOffline(0, '崂山道士', chText, 2);
    expect(summary.bullets.length).toBe(2);
    expect(summary.quotes[0].chapterTitle).toBe('崂山道士');

    const graph = analyzeCharactersOffline(records);
    expect(graph.nodes.some((n) => n.name === '王生')).toBe(true);
    expect(graph.nodes.some((n) => n.name === '道士')).toBe(true);
    expect(graph.edges.some((e) => e.weight >= 1)).toBe(true);

    const passages = retrieveGroundedPassages('穿墙口诀', records, 3);
    expect(passages.length).toBeGreaterThan(0);
    expect(passages[0].quote).toContain('穿墙口诀');

    const takeaways = extractKeyTakeawaysOffline(records, 3);
    expect(takeaways.length).toBeGreaterThan(0);

    const md = organizeNotesOffline('聊斋志异', [
      {
        id: 'n1',
        bookId: 'b1',
        bookTitle: '聊斋志异',
        chapterIndex: 0,
        chapterTitle: '崂山道士',
        mode: 'tts',
        positionSec: 0,
        sentenceIndex: 0,
        excerpt: '不可心生贪念',
        note: '做人戒骄戒躁',
        tag: '寓言',
        createdAt: 1700000000000,
      },
    ]);
    expect(md).toContain('## 崂山道士');
    expect(md).toContain('做人戒骄戒躁');
  });

  it('normalizes WebDAV file URLs cleanly', () => {
    expect(buildWebDavFileUrl('https://dav.example.com/root/', 'sync.json')).toBe(
      'https://dav.example.com/root/sync.json'
    );
    expect(buildWebDavFileUrl('https://dav.example.com/root', '/echoshelf-sync.json')).toBe(
      'https://dav.example.com/root/echoshelf-sync.json'
    );
    expect(() => buildWebDavFileUrl('', '/sync.json')).toThrow();
  });
});

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

function makeMp4Box(type: string, payload: Uint8Array): Uint8Array {
  const size = 8 + payload.length;
  const header = new Uint8Array(8);
  const dv = new DataView(header.buffer);
  dv.setUint32(0, size, false);
  for (let i = 0; i < 4; i++) header[4 + i] = type.charCodeAt(i);
  return concatBytes(header, payload);
}

describe('v2.1.0 M4B embedded chapters, Web Audio DSP, natural voice ranking & collections', () => {
  it('parses single-file M4B Nero chpl embedded chapters, duration & iTunes metadata/cover', () => {
    const enc = new TextEncoder();

    // mvhd (version 0): 12 zero bytes + timescale(1000) + duration(300000 = 300s) + padding
    const mvhdPayload = new Uint8Array(24);
    const mvhdView = new DataView(mvhdPayload.buffer);
    mvhdView.setUint32(12, 1000, false);
    mvhdView.setUint32(16, 300000, false);
    const mvhd = makeMp4Box('mvhd', mvhdPayload);

    // ilst items: ©nam, ©ART, covr
    const makeIlstData = (flags: number, bytes: Uint8Array) => {
      const hdr = new Uint8Array(8);
      new DataView(hdr.buffer).setUint32(0, flags, false);
      return makeMp4Box('data', concatBytes(hdr, bytes));
    };
    const namBox = makeMp4Box('\u00a9nam', makeIlstData(1, enc.encode('测试有声书')));
    const artBox = makeMp4Box('\u00a9ART', makeIlstData(1, enc.encode('张作者')));
    const fakeCover = new Uint8Array(24);
    fakeCover.set([0xff, 0xd8, 0xff, 0xe0]);
    const covrBox = makeMp4Box('covr', makeIlstData(13, fakeCover));
    const ilst = makeMp4Box('ilst', concatBytes(namBox, artBox, covrBox));
    const meta = makeMp4Box('meta', concatBytes(new Uint8Array(4), ilst));

    // Nero chpl box (version 1): 4 bytes version/flags + 4 bytes unknown + 1 byte count + entries
    const chEntries = [
      { sec: 0, title: '第一回 缘起' },
      { sec: 90, title: '第二回 奇遇' },
      { sec: 210, title: '第三回 归途' },
    ];
    const entryChunks = chEntries.map((c) => {
      const titleBytes = enc.encode(c.title);
      const buf = new Uint8Array(9 + titleBytes.length);
      const dv = new DataView(buf.buffer);
      const ticks = BigInt(c.sec) * 10_000_000n;
      dv.setUint32(0, Number(ticks >> 32n), false);
      dv.setUint32(4, Number(ticks & 0xffffffffn), false);
      buf[8] = titleBytes.length;
      buf.set(titleBytes, 9);
      return buf;
    });
    const chplHeader = new Uint8Array(9);
    chplHeader[0] = 1; // version 1
    chplHeader[8] = chEntries.length;
    const chpl = makeMp4Box('chpl', concatBytes(chplHeader, ...entryChunks));

    const udta = makeMp4Box('udta', concatBytes(meta, chpl));
    const moov = makeMp4Box('moov', concatBytes(mvhd, udta));

    const parsed = parseM4bBuffer(moov);
    expect(parsed.title).toBe('测试有声书');
    expect(parsed.author).toBe('张作者');
    expect(parsed.durationSec).toBe(300);
    expect(parsed.coverMime).toBe('image/jpeg');
    expect(parsed.coverBytes?.length).toBe(24);
    expect(parsed.chapters).toHaveLength(3);
    expect(parsed.chapters[0]).toMatchObject({ title: '第一回 缘起', startSec: 0, endSec: 90, durationSec: 90 });
    expect(parsed.chapters[1]).toMatchObject({ title: '第二回 奇遇', startSec: 90, endSec: 210, durationSec: 120 });
    expect(parsed.chapters[2]).toMatchObject({ title: '第三回 归途', startSec: 210, endSec: 300, durationSec: 90 });
  });

  it('guards Web Audio DSP strictly to CORS-safe sources to avoid muting remote streams', () => {
    expect(AudiobookAudioProcessor.isCorsSafeSource('blob:http://localhost/abc')).toBe(true);
    expect(AudiobookAudioProcessor.isCorsSafeSource('asset://localhost/book.m4b')).toBe(true);
    expect(AudiobookAudioProcessor.isCorsSafeSource('http://asset.localhost/book.mp3')).toBe(true);
    // Loopback on a different port is cross-origin for Web Audio unless CORS-anonymous is used.
    expect(AudiobookAudioProcessor.isCorsSafeSource('http://127.0.0.1:8880/audio.mp3')).toBe(false);
    expect(AudiobookAudioProcessor.isCorsSafeSource('https://archive.org/download/test.mp3')).toBe(false);
    expect(AudiobookAudioProcessor.isCorsSafeSource('')).toBe(false);
  });

  it('ranks neural and enhanced natural system voices ahead of compact/robotic voices', () => {
    const voices = [
      { voiceURI: 'v1', name: 'Chinese Compact', lang: 'zh-CN', localService: true },
      { voiceURI: 'v2', name: 'Tingting (Enhanced)', lang: 'zh-CN', localService: true },
      { voiceURI: 'v3', name: 'Microsoft Xiaoxiao Online (Natural) - Chinese (Mainland)', lang: 'zh-CN', localService: false },
      { voiceURI: 'v4', name: 'Albert', lang: 'en-US', localService: true },
      { voiceURI: 'v5', name: 'Samantha (Enhanced)', lang: 'en-US', localService: true },
    ];
    expect(pickBestNaturalSystemVoice(voices, 'zh-CN')?.voiceURI).toBe('v3');
    expect(pickBestNaturalSystemVoice(voices, 'en-US')?.voiceURI).toBe('v5');
  });

  it('preserves custom book collections in backup & restore payloads', () => {
    const backup = createLibraryBackup({
      books: SEED_PUBLIC_DOMAIN_BOOKS,
      notes: [],
      dailyStats: [],
      history: [],
      settings: DEFAULT_SETTINGS,
      collections: ['通勤必听', '悬疑推理'],
    });
    const parsed = parseLibraryBackup(JSON.stringify(backup));
    expect(parsed.collections).toEqual(['通勤必听', '悬疑推理']);
  });
});

describe('v2.2.0 i18n, Audiobookshelf NAS, OPDS catalogs, desktop neural TTS & bookshelf sorting', () => {
  it('maintains 100% key parity between Chinese and English dictionaries', async () => {
    const zhKeys = Object.keys(ZH_DICT).sort();
    const enKeys = Object.keys(EN_DICT).sort();
    expect(enKeys).toEqual(zhKeys);
    for (const k of zhKeys) {
      expect(EN_DICT[k as keyof typeof EN_DICT].trim().length).toBeGreaterThan(0);
    }
    await ensureLocaleLoaded('en');
    expect(resolveLocale('en')).toBe('en');
    expect(resolveLocale('zh')).toBe('zh');
    expect(translate('en', 'nav.shelf')).toBe('Bookshelf');
    expect(translate('zh', 'nav.shelf')).toBe('我的书架');
  });

  it('converts Audiobookshelf single-file M4B item with chapters & strips ABS token from backups', () => {
    const book = mapAbsItemDetailToBook('http://192.168.1.5:13378/', 'abs-secret-token', {
      id: 'li_123',
      media: {
        duration: 600,
        coverPath: '/covers/li_123.jpg',
        metadata: {
          title: 'Dune',
          authorName: 'Frank Herbert',
          narratorName: 'Scott Brick',
          genres: ['Sci-Fi'],
        },
        audioFiles: [{ ino: 'file_001', index: 1, duration: 600 }],
        chapters: [
          { start: 0, end: 250, title: 'Book I' },
          { start: 250, end: 600, title: 'Book II' },
        ],
      },
    });
    expect(book.sourceKind).toBe('audiobookshelf');
    expect(book.chapters).toHaveLength(2);
    expect(book.chapters[0].startSec).toBe(0);
    expect(book.chapters[0].endSec).toBe(250);
    expect(book.chapters[1].startSec).toBe(250);
    expect(book.chapters[0].audioUrl).toContain('/api/items/li_123/file/file_001?token=abs-secret-token');
    expect(book.coverUrl).toContain('/api/items/li_123/cover?token=abs-secret-token');

    const backup = createLibraryBackup({
      books: [],
      notes: [],
      dailyStats: [],
      history: [],
      settings: {
        ...DEFAULT_SETTINGS,
        audiobookshelfConfig: {
          serverUrl: 'http://192.168.1.5:13378',
          apiToken: 'abs-secret-token',
          libraryId: 'lib_1',
        },
      },
    });
    expect(backup.settings.audiobookshelfConfig.apiToken).toBe('');
  });

  it('parses both OPDS 1.2 Atom XML and OPDS 2.0 JSON catalogs accurately', () => {
    const atomXml = `<?xml version="1.0" encoding="utf-8"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <title>Standard Ebooks Test</title>
        <entry>
          <id>urn:book:1</id>
          <title>Pride and Prejudice</title>
          <author><name>Jane Austen</name></author>
          <summary>A classic novel.</summary>
          <link rel="http://opds-spec.org/image" href="/covers/pnp.jpg" type="image/jpeg" />
          <link rel="http://opds-spec.org/acquisition" href="/downloads/pnp.epub" type="application/epub+zip" />
        </entry>
      </feed>`;
    const feed1 = parseOpdsFeed(atomXml, 'https://example.org/opds/root.xml');
    expect(feed1.title).toBe('Standard Ebooks Test');
    expect(feed1.entries).toHaveLength(1);
    expect(feed1.entries[0].title).toBe('Pride and Prejudice');
    expect(feed1.entries[0].author).toBe('Jane Austen');
    expect(feed1.entries[0].coverUrl).toBe('https://example.org/covers/pnp.jpg');
    expect(feed1.entries[0].acquisitions[0]).toMatchObject({
      href: 'https://example.org/downloads/pnp.epub',
      label: 'EPUB',
    });

    const opds2 = JSON.stringify({
      metadata: { title: 'OPDS 2.0 Library' },
      navigation: [{ title: 'Fiction', href: '/opds/fiction.json' }],
      publications: [
        {
          metadata: { title: 'The Time Machine', author: [{ name: 'H. G. Wells' }] },
          links: [{ rel: 'http://opds-spec.org/acquisition', href: '/dl/tm.epub', type: 'application/epub+zip' }],
        },
      ],
    });
    const feed2 = parseOpdsFeed(opds2, 'https://nas.local/opds/index.json');
    expect(feed2.title).toBe('OPDS 2.0 Library');
    expect(feed2.entries).toHaveLength(2);
    expect(feed2.entries[0].navigationHref).toBe('https://nas.local/opds/fiction.json');
    expect(feed2.entries[1].acquisitions[0].label).toBe('EPUB');
  });

  it('registers desktop-neural TTS adapter with curated voices supporting audio export', () => {
    expect(ALL_TTS_ADAPTERS['desktop-neural']).toBeDefined();
    expect(ALL_TTS_ADAPTERS['desktop-neural'].supportsAudioExport).toBe(true);
    expect(CURATED_DESKTOP_NEURAL_VOICES.some((v) => v.id === 'zh-CN-XiaoxiaoNeural')).toBe(true);
    expect(CURATED_DESKTOP_NEURAL_VOICES.some((v) => v.lang === 'en-US')).toBe(true);
  });

  it('sorts bookshelf lists accurately by duration, progress, added date and title', () => {
    const sample = SEED_PUBLIC_DOMAIN_BOOKS.map((b, i) => ({
      ...b,
      addedAt: 1000 + i * 100,
      totalDurationSec: (i + 1) * 500,
      progress: { ...b.progress, percent: (3 - i) * 20 },
    }));
    expect(sortBooksList(sample, 'duration')[0].totalDurationSec).toBe(1500);
    expect(sortBooksList(sample, 'progress')[0].progress.percent).toBe(60);
    expect(sortBooksList(sample, 'added')[0].addedAt).toBe(1200);
  });
});

describe('v2.4.0 flagship features: pronunciation lexicon, web-to-audiobook, listening ergonomics & Chinese classics', () => {
  it('applies global and book-scoped literal & regex pronunciation rules safely', () => {
    const globalRule = createPronunciationRule({
      pattern: 'Tauri',
      replacement: '陶瑞',
      scope: 'global',
      enabled: true,
    });
    const bookOverride = createPronunciationRule({
      pattern: 'Tauri',
      replacement: '塔乌里',
      scope: 'book-special',
      enabled: true,
    });
    const regexRule = createPronunciationRule({
      pattern: 'v(\\d+)\\.(\\d+)',
      replacement: '第$1点$2版',
      isRegex: true,
      scope: 'global',
      enabled: true,
    });
    const brokenRegex = createPronunciationRule({
      pattern: '[unclosed',
      replacement: 'X',
      isRegex: true,
      scope: 'global',
      enabled: true,
    });
    const disabledRule = createPronunciationRule({
      pattern: 'EchoShelf',
      replacement: 'Ignored',
      scope: 'global',
      enabled: false,
    });

    expect(validatePronunciationRule(regexRule.pattern, true).valid).toBe(true);
    expect(validatePronunciationRule('[unclosed', true).valid).toBe(false);

    const rules = [globalRule, bookOverride, regexRule, brokenRegex, disabledRule];
    const spokenDefault = applyPronunciationRules('EchoShelf uses Tauri v2.4', rules, 'other-book');
    expect(spokenDefault).toBe('EchoShelf uses 陶瑞 第2点4版');

    // Per-book rule takes precedence over global rule
    const spokenSpecial = applyPronunciationRules('Tauri v2.4', rules, 'book-special');
    expect(spokenSpecial).toBe('塔乌里 第2点4版');
  });

  it('extracts clean readable article content from HTML & cleans Markdown into chaptered books', () => {
    const html = `<!doctype html><html><head>
      <title>Ignored Fallback</title>
      <meta property="og:title" content="Deep Listening in 2026" />
      <meta name="author" content="Ada Lovelace" />
      <style>body { color: red; }</style>
    </head><body>
      <nav>Home | About | Login</nav>
      <article>
        <h1>Deep Listening in 2026</h1>
        <p>This is the first substantive paragraph about calm open-source audiobooks and local neural voices that make evening reading restful.</p>
        <p>Second paragraph explains why privacy-first reading tools feel effortless every single evening without accounts or telemetry tracking.</p>
      </article>
      <script>alert('evil')</script>
    </body></html>`;

    const extracted = extractArticleFromHtml(html, 'https://example.org/blog/deep-listening');
    expect(extracted.title).toBe('Deep Listening in 2026');
    expect(extracted.author).toBe('Ada Lovelace');
    expect(extracted.textContent).toContain('first substantive paragraph');
    expect(extracted.textContent).not.toContain('alert(');
    expect(extracted.textContent).not.toContain('Home | About');

    const cleanedMd = cleanMarkdownForListening('# Title\n\nCheck **bold** and [EchoShelf](https://example.com)!\n> Quote');
    expect(cleanedMd).toContain('bold');
    expect(cleanedMd).toContain('EchoShelf');
    expect(cleanedMd).not.toContain('**');
    expect(cleanedMd).not.toContain('https://example.com');

    const book = buildQuickTextBook({
      title: 'Quick Essay',
      author: 'Reader',
      text: '这是一段足够长的 Markdown 文章测试内容，用于验证快速入库后自动估算朗读时长并生成标准有声书对象。',
      sourceUrl: 'https://example.org/essay',
      isMarkdown: true,
    });
    expect(book.title).toBe('Quick Essay');
    expect(book.chapters.length).toBe(1);
    expect(book.progress.mode).toBe('tts');
    expect(book.totalDurationSec).toBeGreaterThanOrEqual(15);
  });

  it('computes studio-grade smart rewind, quadratic sleep fade-out, and safe skip intro/outro bounds', () => {
    const now = 1_700_000_000_000;
    // Smart Rewind: < 5 min pause -> no rewind; >= 5 min pause -> rewind & clamp at chapterStartSec
    expect(
      computeSmartRewindTarget({
        pausedAtMs: now - 2 * 60_000,
        nowMs: now,
        currentTimeSec: 40,
        chapterStartSec: 0,
        smartRewindSec: 8,
      })
    ).toEqual({ shouldRewind: false, targetSec: 40, rewoundBySec: 0 });

    expect(
      computeSmartRewindTarget({
        pausedAtMs: now - 6 * 60_000,
        nowMs: now,
        currentTimeSec: 40,
        chapterStartSec: 0,
        smartRewindSec: 8,
      })
    ).toEqual({ shouldRewind: true, targetSec: 32, rewoundBySec: 8 });

    expect(
      computeSmartRewindTarget({
        pausedAtMs: now - 10 * 60_000,
        nowMs: now,
        currentTimeSec: 13,
        chapterStartSec: 10,
        smartRewindSec: 8,
      })
    ).toEqual({ shouldRewind: true, targetSec: 10, rewoundBySec: 3 });

    // Sleep Fade-Out: outside fade window stays full, mid-fade drops smoothly, 0s -> muted
    expect(computeSleepFadeVolume({ baseVolume: 0.8, remainingSec: 30, fadeOutSec: 15 })).toBe(0.8);
    const midVol = computeSleepFadeVolume({ baseVolume: 0.8, remainingSec: 7.5, fadeOutSec: 15 });
    expect(midVol).toBeCloseTo(0.2, 5);
    expect(computeSleepFadeVolume({ baseVolume: 0.8, remainingSec: 0, fadeOutSec: 15 })).toBe(0);
    expect(computeSleepFadeVolume({ baseVolume: 0.8, remainingSec: 5, fadeOutSec: 0 })).toBe(0.8);

    // Skip Intro / Outro bounds + short-chapter safety guard
    expect(
      computeChapterSkipBounds({
        chapterStartSec: 100,
        chapterDurationSec: 300,
        skipIntroSec: 15,
        skipOutroSec: 20,
      })
    ).toEqual({
      effectiveStartSec: 115,
      outroTriggerSec: 380,
    });
    expect(
      computeChapterSkipBounds({
        chapterStartSec: 0,
        chapterDurationSec: 25,
        skipIntroSec: 15,
        skipOutroSec: 20,
      })
    ).toEqual({
      effectiveStartSec: 0,
      outroTriggerSec: null,
    });
  });

  it('provides curated Chinese public-domain classics & locale-aware time formatting', async () => {
    const zhProvider = new ZhPublicDomainProvider();
    expect(sourceRegistry.get('zh-public-domain')).toBeDefined();

    const featured = await zhProvider.getFeatured();
    expect(featured.length).toBeGreaterThanOrEqual(6);

    const searchHits = await zhProvider.search('赤壁');
    expect(searchHits.length).toBeGreaterThanOrEqual(1);
    const book = await zhProvider.resolveBook(searchHits[0]);
    expect(book.copyrightStatus).toBe('public-domain');
    expect(book.chapters.length).toBeGreaterThanOrEqual(2);
    expect(book.chapters[0].textContent).toContain('壬戌之秋');

    expect(formatDurationHuman(90 * 60, 'en')).toBe('1h 30m');
    expect(formatDurationHuman(120, 'en')).toBe('2 min');
    expect(formatRelativeTime(undefined, 'en')).toBe('Not played yet');
    expect(formatRelativeTime(Date.now() - 10_000, 'en')).toBe('Just now');
  });
});

describe('v2.5.0 modular state helpers, chapter editor, WebDAV auto-sync & 52-week heatmap', () => {
  it('renames, reorders, merges, and deletes chapters while clamping progress safely', () => {
    const sample = {
      ...SEED_PUBLIC_DOMAIN_BOOKS[0],
      progress: {
        ...SEED_PUBLIC_DOMAIN_BOOKS[0].progress,
        chapterIndex: 2,
        completedChapters: [0, 1, 2],
      },
    };
    expect(sample.chapters.length).toBeGreaterThanOrEqual(3);

    const renamed = renameBookChapter(sample.chapters, 0, '自定义序章');
    expect(renamed[0].title).toBe('自定义序章');

    const moved = moveBookChapter(renamed, 0, 'down');
    expect(moved[1].title).toBe('自定义序章');
    expect(moved[0].index).toBe(0);
    expect(moved[1].index).toBe(1);

    const merged = mergeBookChapterWithNext(sample.chapters, 0, 'zh-CN');
    expect(merged.length).toBe(sample.chapters.length - 1);
    expect(merged[0].textContent).toContain(sample.chapters[1].textContent?.slice(0, 12) ?? '');

    const edited = applyBookChapterEdits(sample, (chs) => deleteBookChapter(chs, 2));
    expect(edited.chapters.length).toBe(sample.chapters.length - 1);
    // Clamped safely from out-of-bounds index 2 -> 1
    expect(edited.progress.chapterIndex).toBe(1);
    expect(edited.progress.completedChapters).toEqual([0, 1]);

    // Guard prevents deleting the last remaining chapter
    const single = [sample.chapters[0]];
    expect(deleteBookChapter(single, 0)).toHaveLength(1);
  });

  it('preserves local credentials on sanitized backup replace and schedules background WebDAV auto-sync', () => {
    const currentSettings = {
      ...DEFAULT_SETTINGS,
      ttsConfig: { ...DEFAULT_SETTINGS.ttsConfig, compatApiKey: 'local-tts-key' },
      aiConfig: { ...DEFAULT_SETTINGS.aiConfig, apiKey: 'local-ai-key' },
      webdavConfig: {
        ...DEFAULT_SETTINGS.webdavConfig,
        enabled: true,
        endpointUrl: 'https://dav.jianguoyun.com/dav/',
        password: 'local-dav-password',
        autoSyncEnabled: true,
        autoSyncIntervalMin: 30,
        lastSyncedAt: 1_000_000,
      },
      audiobookshelfConfig: {
        ...DEFAULT_SETTINGS.audiobookshelfConfig,
        apiToken: 'local-abs-token',
      },
    };
    const sanitizedIncoming = {
      ...DEFAULT_SETTINGS,
      theme: 'vinyl' as const,
      ttsConfig: { ...DEFAULT_SETTINGS.ttsConfig, compatApiKey: '' },
      aiConfig: { ...DEFAULT_SETTINGS.aiConfig, apiKey: '' },
      webdavConfig: { ...DEFAULT_SETTINGS.webdavConfig, password: '' },
      audiobookshelfConfig: { ...DEFAULT_SETTINGS.audiobookshelfConfig, apiToken: '' },
    };

    const restored = preserveLocalSecretsOnReplace(currentSettings, sanitizedIncoming);
    expect(restored.theme).toBe('vinyl');
    expect(restored.ttsConfig.compatApiKey).toBe('local-tts-key');
    expect(restored.aiConfig.apiKey).toBe('local-ai-key');
    expect(restored.webdavConfig.password).toBe('local-dav-password');
    expect(restored.audiobookshelfConfig.apiToken).toBe('local-abs-token');

    // Auto-sync trigger logic
    expect(shouldTriggerAutoWebDavSync(currentSettings.webdavConfig, 1_000_000 + 10 * 60_000)).toBe(false);
    expect(shouldTriggerAutoWebDavSync(currentSettings.webdavConfig, 1_000_000 + 35 * 60_000)).toBe(true);
    expect(
      shouldTriggerAutoWebDavSync({ ...currentSettings.webdavConfig, autoSyncEnabled: false }, 9_999_999)
    ).toBe(false);

    // Recency merge & daily stats max merge
    const newer = { ...SEED_PUBLIC_DOMAIN_BOOKS[0], lastPlayedAt: 2000, title: 'Updated' };
    const older = { ...SEED_PUBLIC_DOMAIN_BOOKS[0], lastPlayedAt: 1000, title: 'Older' };
    expect(mergeBooksByRecency([older], [newer])[0].title).toBe('Updated');
    expect(
      mergeDailyStatsMax(
        [{ date: '2026-12-25', seconds: 300, sessions: 1, chaptersCompleted: 1 }],
        [{ date: '2026-12-25', seconds: 900, sessions: 2, chaptersCompleted: 2 }]
      )[0].seconds
    ).toBe(900);
  });

  it('builds a 52-week listening heatmap with streaks, active days, intensity levels and peak day', () => {
    const anchor = new Date(2026, 11, 26); // 2026-12-26
    let stats = accumulateDailyStat([], '2026-12-24', 600, false); // 10 min -> level 1
    stats = accumulateDailyStat(stats, '2026-12-25', 2400, true); // 40 min -> level 2
    stats = accumulateDailyStat(stats, '2026-12-26', 6000, true); // 100 min -> level 4

    const hm = buildListeningHeatmap(stats, 52, anchor);
    expect(hm.weeks).toHaveLength(52);
    expect(hm.activeDays).toBe(3);
    expect(hm.longestStreak).toBe(3);
    expect(hm.currentStreak).toBe(3);
    expect(hm.totalMinutes).toBe(150);
    expect(hm.peakDay).toEqual({ date: '2026-12-26', minutes: 100 });

    const flat = hm.weeks.flat();
    expect(flat.find((c) => c.date === '2026-12-24')?.level).toBe(1);
    expect(flat.find((c) => c.date === '2026-12-25')?.level).toBe(2);
    expect(flat.find((c) => c.date === '2026-12-26')?.level).toBe(4);
  });
});
