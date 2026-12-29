import type { SavedBookSource } from '../sources/smartBookImport';
import type { AICompanionConfig, AudiobookshelfConfig } from '../types/book';
import type { MusicSourceConfig } from '../types/music';
import { sanitizeRemoteHttpUrl } from './remoteUrlSafety';

export interface EchoShelfConfigBundle {
  schema: 'echoshelf-config-bundle';
  version: 1;
  exportedAt: number;
  includesSecrets: boolean;
  bookSources: SavedBookSource[];
  musicSources: MusicSourceConfig[];
  aiConfig?: Partial<AICompanionConfig>;
  audiobookshelfConfig?: Partial<AudiobookshelfConfig>;
}

export interface BuildConfigBundleInput {
  bookSources: SavedBookSource[];
  musicSources: MusicSourceConfig[];
  aiConfig?: AICompanionConfig;
  audiobookshelfConfig?: AudiobookshelfConfig;
  includeSecrets?: boolean;
}

export interface ConfigBundleImportSummary {
  bookSourcesAdded: number;
  musicSourcesAdded: number;
  aiConfigUpdated: boolean;
  audiobookshelfUpdated: boolean;
}

function normalizeUrlKey(url: string): string {
  return url.trim().replace(/\/+$/, '').toLowerCase();
}

export function buildConfigBundle(input: BuildConfigBundleInput): EchoShelfConfigBundle {
  const includeSecrets = Boolean(input.includeSecrets);

  const bookSources = input.bookSources
    .map((s) => {
      const safeUrl = sanitizeRemoteHttpUrl(s.url);
      if (!safeUrl) return null;
      return { ...s, url: safeUrl };
    })
    .filter((s): s is SavedBookSource => s !== null);

  const musicSources = input.musicSources
    .filter((s) => s.type !== 'local')
    .map((s) => {
      const next: MusicSourceConfig = { ...s };
      if (!includeSecrets && 'password' in next && next.password) {
        next.password = '';
      }
      return next;
    });

  const aiConfig: Partial<AICompanionConfig> | undefined = input.aiConfig
    ? {
        provider: input.aiConfig.provider,
        baseUrl: input.aiConfig.baseUrl,
        model: input.aiConfig.model,
        coverModel: input.aiConfig.coverModel,
        coverStyle: input.aiConfig.coverStyle,
        sttModel: input.aiConfig.sttModel,
        sttLanguage: input.aiConfig.sttLanguage,
        apiKey: includeSecrets ? input.aiConfig.apiKey : '',
      }
    : undefined;

  const audiobookshelfConfig: Partial<AudiobookshelfConfig> | undefined =
    input.audiobookshelfConfig?.serverUrl
      ? {
          serverUrl: input.audiobookshelfConfig.serverUrl,
          libraryId: input.audiobookshelfConfig.libraryId,
          apiToken: includeSecrets ? input.audiobookshelfConfig.apiToken : '',
        }
      : undefined;

  return {
    schema: 'echoshelf-config-bundle',
    version: 1,
    exportedAt: Date.now(),
    includesSecrets: includeSecrets,
    bookSources,
    musicSources,
    aiConfig,
    audiobookshelfConfig,
  };
}

export function parseConfigBundle(rawJson: string): EchoShelfConfigBundle {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('配置文件不是有效的 JSON 格式。');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('配置文件格式不正确。');
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.schema !== 'echoshelf-config-bundle') {
    throw new Error('这不是有效的 EchoShelf 源与 AI 配置文件。');
  }

  const bookSources: SavedBookSource[] = Array.isArray(obj.bookSources)
    ? obj.bookSources
        .filter((item): item is SavedBookSource => {
          if (!item || typeof item !== 'object') return false;
          const s = item as Partial<SavedBookSource>;
          return (
            typeof s.id === 'string' &&
            typeof s.name === 'string' &&
            typeof s.url === 'string' &&
            (s.kind === 'opds' || s.kind === 'rss' || s.kind === 'json')
          );
        })
        .map((s) => {
          const safeUrl = sanitizeRemoteHttpUrl(s.url);
          if (!safeUrl) return null;
          return {
            id: s.id,
            name: s.name.trim() || safeUrl,
            url: safeUrl,
            kind: s.kind,
            addedAt: typeof s.addedAt === 'number' ? s.addedAt : Date.now(),
            lastUsedAt: typeof s.lastUsedAt === 'number' ? s.lastUsedAt : Date.now(),
          };
        })
        .filter((s): s is SavedBookSource => s !== null)
    : [];

  const validMusicTypes = new Set(['subsonic', 'm3u', 'custom-json', 'plugin-js', 'api-manifest']);
  const musicSources: MusicSourceConfig[] = Array.isArray(obj.musicSources)
    ? obj.musicSources.filter((item): item is MusicSourceConfig => {
        if (!item || typeof item !== 'object') return false;
        const m = item as Partial<MusicSourceConfig>;
        return (
          typeof m.id === 'string' &&
          typeof m.name === 'string' &&
          typeof m.type === 'string' &&
          validMusicTypes.has(m.type)
        );
      })
    : [];

  const aiConfig =
    obj.aiConfig && typeof obj.aiConfig === 'object' && !Array.isArray(obj.aiConfig)
      ? (obj.aiConfig as Partial<AICompanionConfig>)
      : undefined;

  const audiobookshelfConfig =
    obj.audiobookshelfConfig &&
    typeof obj.audiobookshelfConfig === 'object' &&
    !Array.isArray(obj.audiobookshelfConfig)
      ? (obj.audiobookshelfConfig as Partial<AudiobookshelfConfig>)
      : undefined;

  return {
    schema: 'echoshelf-config-bundle',
    version: 1,
    exportedAt: typeof obj.exportedAt === 'number' ? obj.exportedAt : Date.now(),
    includesSecrets: Boolean(obj.includesSecrets),
    bookSources,
    musicSources,
    aiConfig,
    audiobookshelfConfig,
  };
}

export function mergeBookSourcesForImport(
  existing: SavedBookSource[],
  incoming: SavedBookSource[]
): { merged: SavedBookSource[]; added: number } {
  const seenUrls = new Set(existing.map((s) => normalizeUrlKey(s.url)));
  const toAdd: SavedBookSource[] = [];
  for (const s of incoming) {
    const key = normalizeUrlKey(s.url);
    if (seenUrls.has(key)) continue;
    seenUrls.add(key);
    toAdd.push(s);
  }
  return {
    merged: [...toAdd, ...existing].slice(0, 30),
    added: toAdd.length,
  };
}

export function mergeMusicSourcesForImport(
  existing: MusicSourceConfig[],
  incoming: MusicSourceConfig[]
): { merged: MusicSourceConfig[]; added: number } {
  const seenIds = new Set(existing.map((s) => s.id));
  const seenUrls = new Set(
    existing.map((s) => (s.url ? normalizeUrlKey(s.url) : '')).filter(Boolean)
  );
  const toAdd: MusicSourceConfig[] = [];
  for (const s of incoming) {
    const urlKey = s.url ? normalizeUrlKey(s.url) : '';
    if (seenIds.has(s.id) || (urlKey && seenUrls.has(urlKey))) continue;
    seenIds.add(s.id);
    if (urlKey) seenUrls.add(urlKey);
    toAdd.push(s);
  }
  return {
    merged: [...toAdd, ...existing],
    added: toAdd.length,
  };
}

export function mergeAiConfigSafe(
  current: AICompanionConfig,
  incoming?: Partial<AICompanionConfig>
): AICompanionConfig {
  if (!incoming) return current;
  return {
    ...current,
    provider: incoming.provider ?? current.provider,
    baseUrl: incoming.baseUrl || current.baseUrl,
    model: incoming.model || current.model,
    coverModel: incoming.coverModel ?? current.coverModel,
    coverStyle: incoming.coverStyle ?? current.coverStyle,
    sttModel: incoming.sttModel ?? current.sttModel,
    sttLanguage: incoming.sttLanguage ?? current.sttLanguage,
    // Never wipe an existing local API key with an empty string from a redacted export.
    apiKey: incoming.apiKey ? incoming.apiKey : current.apiKey,
  };
}

export function mergeAudiobookshelfConfigSafe(
  current: AudiobookshelfConfig | undefined,
  incoming?: Partial<AudiobookshelfConfig>
): AudiobookshelfConfig | undefined {
  if (!incoming || !incoming.serverUrl) return current;
  return {
    serverUrl: incoming.serverUrl,
    libraryId: incoming.libraryId ?? current?.libraryId ?? '',
    // Never wipe an existing local API token with an empty string from a redacted export.
    apiToken: incoming.apiToken ? incoming.apiToken : (current?.apiToken ?? ''),
  };
}
