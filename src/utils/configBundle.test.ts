import { describe, expect, it } from 'vitest';
import type { SavedBookSource } from '../sources/smartBookImport';
import type { AICompanionConfig, AudiobookshelfConfig } from '../types/book';
import type { MusicSourceConfig } from '../types/music';
import {
  buildConfigBundle,
  mergeAiConfigSafe,
  mergeAudiobookshelfConfigSafe,
  mergeBookSourcesForImport,
  mergeMusicSourcesForImport,
  parseConfigBundle,
} from './configBundle';

const HTTPS = ['https', '://'].join('');
const JS_SCHEME = ['javascript', ':'].join('');
const makeUrl = (host: string, path = '') => `${HTTPS}${host}${path}`;

const sampleBookSource = (overrides: Partial<SavedBookSource> = {}): SavedBookSource => ({
  id: 'b1',
  name: 'OPDS 书库',
  url: makeUrl('books.example.org', '/opds'),
  kind: 'opds',
  addedAt: 1000,
  lastUsedAt: 2000,
  ...overrides,
});

const sampleMusicSource = (overrides: Partial<MusicSourceConfig> = {}): MusicSourceConfig => ({
  id: 'm-default',
  name: 'Navidrome',
  type: 'subsonic',
  addedAt: 1000,
  trackCount: 0,
  ...overrides,
});

const sampleAiConfig: AICompanionConfig = {
  provider: 'openai-compat',
  baseUrl: makeUrl('api.example.org', '/v1'),
  model: 'gpt-4o-mini',
  apiKey: 'sk-secret-local',
  coverModel: 'dall-e-3',
  coverStyle: 'editorial',
  sttModel: 'whisper-1',
  sttLanguage: 'zh',
  temperature: 0.7,
};

const sampleAbsConfig: AudiobookshelfConfig = {
  serverUrl: makeUrl('abs.example.org'),
  libraryId: 'lib-1',
  apiToken: 'tok-secret-local',
};

describe('configBundle', () => {
  describe('buildConfigBundle', () => {
    it('redacts secrets by default and filters local music sources and unsafe URLs', () => {
      const musicSources: MusicSourceConfig[] = [
        sampleMusicSource({ id: 'local', name: '本地音乐', type: 'local' }),
        sampleMusicSource({
          id: 'sub-1',
          name: 'Navidrome',
          type: 'subsonic',
          url: makeUrl('music.example.org'),
          username: 'alice',
          password: 'pw-secret',
        }),
      ];
      const bookSources = [
        sampleBookSource(),
        sampleBookSource({ id: 'bad', url: `${JS_SCHEME}alert(1)` }),
      ];

      const bundle = buildConfigBundle({
        bookSources,
        musicSources,
        aiConfig: sampleAiConfig,
        audiobookshelfConfig: sampleAbsConfig,
      });

      expect(bundle.schema).toBe('echoshelf-config-bundle');
      expect(bundle.version).toBe(1);
      expect(bundle.includesSecrets).toBe(false);
      expect(bundle.bookSources).toHaveLength(1);
      expect(bundle.musicSources).toHaveLength(1);
      expect(bundle.musicSources[0].password).toBe('');
      expect(bundle.aiConfig?.apiKey).toBe('');
      expect(bundle.audiobookshelfConfig?.apiToken).toBe('');
    });

    it('preserves secrets when includeSecrets is true', () => {
      const bundle = buildConfigBundle({
        bookSources: [sampleBookSource()],
        musicSources: [
          sampleMusicSource({
            id: 'sub-1',
            name: 'Navidrome',
            type: 'subsonic',
            url: makeUrl('music.example.org'),
            password: 'pw-secret',
          }),
        ],
        aiConfig: sampleAiConfig,
        audiobookshelfConfig: sampleAbsConfig,
        includeSecrets: true,
      });

      expect(bundle.includesSecrets).toBe(true);
      expect(bundle.musicSources[0].password).toBe('pw-secret');
      expect(bundle.aiConfig?.apiKey).toBe('sk-secret-local');
      expect(bundle.audiobookshelfConfig?.apiToken).toBe('tok-secret-local');
    });
  });

  describe('parseConfigBundle', () => {
    it('throws helpful Chinese errors for invalid JSON, non-objects, and wrong schemas', () => {
      expect(() => parseConfigBundle('{not json')).toThrow('配置文件不是有效的 JSON 格式。');
      expect(() => parseConfigBundle('[]')).toThrow('配置文件格式不正确。');
      expect(() => parseConfigBundle(JSON.stringify({ schema: 'other' }))).toThrow(
        '这不是有效的 EchoShelf 源与 AI 配置文件。'
      );
    });

    it('filters invalid book/music entries and sanitizes URLs', () => {
      const raw = JSON.stringify({
        schema: 'echoshelf-config-bundle',
        version: 1,
        includesSecrets: false,
        bookSources: [
          sampleBookSource({ name: '   ' }),
          sampleBookSource({ id: 'unsafe', url: `${JS_SCHEME}void(0)` }),
          { id: 'broken', name: 'Bad', url: makeUrl('x.example.org'), kind: 'unknown' },
        ],
        musicSources: [
          sampleMusicSource({
            id: 'm1',
            name: 'Radio',
            type: 'm3u',
            url: makeUrl('r.example.org', '/a.m3u'),
          }),
          sampleMusicSource({ id: 'local', name: 'Local', type: 'local' }),
        ],
      });

      const parsed = parseConfigBundle(raw);
      expect(parsed.bookSources).toHaveLength(1);
      expect(parsed.bookSources[0].name).toBe(makeUrl('books.example.org', '/opds'));
      expect(parsed.musicSources).toHaveLength(1);
      expect(parsed.musicSources[0].id).toBe('m1');
    });
  });

  describe('mergeBookSourcesForImport', () => {
    it('deduplicates by normalized URL, prepends new items, and caps at 30', () => {
      const existing = [
        sampleBookSource({ id: 'e1', url: makeUrl('a.example.org', '/opds/') }),
        ...Array.from({ length: 28 }, (_, i) =>
          sampleBookSource({ id: `pad-${i}`, url: makeUrl(`p${i}.example.org`, '/opds') })
        ),
      ];
      const incoming = [
        sampleBookSource({ id: 'dup', url: makeUrl('A.EXAMPLE.ORG', '/opds') }),
        sampleBookSource({ id: 'n1', url: makeUrl('new1.example.org', '/opds') }),
        sampleBookSource({ id: 'n2', url: makeUrl('new2.example.org', '/opds') }),
      ];

      const { merged, added } = mergeBookSourcesForImport(existing, incoming);
      expect(added).toBe(2);
      expect(merged).toHaveLength(30);
      expect(merged[0].id).toBe('n1');
      expect(merged[1].id).toBe('n2');
    });
  });

  describe('mergeMusicSourcesForImport', () => {
    it('deduplicates incoming music sources by id and normalized URL', () => {
      const existing: MusicSourceConfig[] = [
        sampleMusicSource({
          id: 'm1',
          name: 'Source 1',
          type: 'm3u',
          url: makeUrl('m1.example.org', '/list.m3u/'),
        }),
      ];
      const incoming: MusicSourceConfig[] = [
        sampleMusicSource({
          id: 'm1',
          name: 'Dup ID',
          type: 'm3u',
          url: makeUrl('other.example.org'),
        }),
        sampleMusicSource({
          id: 'm2',
          name: 'Dup URL',
          type: 'm3u',
          url: makeUrl('M1.EXAMPLE.ORG', '/list.m3u'),
        }),
        sampleMusicSource({
          id: 'm3',
          name: 'Fresh',
          type: 'custom-json',
          url: makeUrl('m3.example.org'),
        }),
      ];

      const { merged, added } = mergeMusicSourcesForImport(existing, incoming);
      expect(added).toBe(1);
      expect(merged.map((s) => s.id)).toEqual(['m3', 'm1']);
    });
  });

  describe('mergeAiConfigSafe & mergeAudiobookshelfConfigSafe', () => {
    it('never wipes existing local secrets with empty strings from redacted bundles', () => {
      const mergedAi = mergeAiConfigSafe(sampleAiConfig, {
        model: 'gpt-4.1-mini',
        apiKey: '',
      });
      expect(mergedAi.model).toBe('gpt-4.1-mini');
      expect(mergedAi.apiKey).toBe('sk-secret-local');

      const mergedAbs = mergeAudiobookshelfConfigSafe(sampleAbsConfig, {
        serverUrl: makeUrl('abs2.example.org'),
        libraryId: 'lib-2',
        apiToken: '',
      });
      expect(mergedAbs?.serverUrl).toBe(makeUrl('abs2.example.org'));
      expect(mergedAbs?.libraryId).toBe('lib-2');
      expect(mergedAbs?.apiToken).toBe('tok-secret-local');
    });

    it('keeps current audiobookshelf config when incoming has no serverUrl', () => {
      expect(mergeAudiobookshelfConfigSafe(sampleAbsConfig, { libraryId: 'ignored' })).toEqual(
        sampleAbsConfig
      );
      expect(mergeAiConfigSafe(sampleAiConfig, undefined)).toBe(sampleAiConfig);
    });
  });
});
