// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../storage/libraryStore';
import {
  applySettingsSecrets,
  diffSettingsSecrets,
  emptySecretMap,
  extractSettingsSecrets,
  readKeychainSecrets,
  setKeychainBridgeForTests,
  stripSettingsSecrets,
  syncKeychainSecrets,
} from './secretStorage';

const setBridge = setKeychainBridgeForTests;

describe('secretStorage pure transforms', () => {
  it('extracts and strips all four credential slots without mutating settings', () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      ttsConfig: { ...DEFAULT_SETTINGS.ttsConfig, compatApiKey: 'tts-key' },
      aiConfig: { ...DEFAULT_SETTINGS.aiConfig, apiKey: 'ai-key' },
      webdavConfig: { ...DEFAULT_SETTINGS.webdavConfig, password: 'dav-pass' },
      audiobookshelfConfig: { ...DEFAULT_SETTINGS.audiobookshelfConfig, apiToken: 'abs-token' },
    };

    expect(extractSettingsSecrets(settings)).toEqual({
      'tts.compatApiKey': 'tts-key',
      'ai.apiKey': 'ai-key',
      'webdav.password': 'dav-pass',
      'abs.apiToken': 'abs-token',
    });

    const stripped = stripSettingsSecrets(settings);
    expect(stripped.ttsConfig.compatApiKey).toBe('');
    expect(stripped.aiConfig.apiKey).toBe('');
    expect(stripped.webdavConfig.password).toBe('');
    expect(stripped.audiobookshelfConfig.apiToken).toBe('');
    expect(settings.ttsConfig.compatApiKey).toBe('tts-key');
    expect(stripped.theme).toBe(settings.theme);
  });

  it('applies only non-empty secrets and leaves other settings intact', () => {
    const secrets = { ...emptySecretMap(), 'ai.apiKey': 'restored-key' };
    const applied = applySettingsSecrets(DEFAULT_SETTINGS, secrets);
    expect(applied.aiConfig.apiKey).toBe('restored-key');
    expect(applied.ttsConfig.compatApiKey).toBe('');
    expect(applied.theme).toBe(DEFAULT_SETTINGS.theme);
  });

  it('diffs only changed secret slots', () => {
    const prev = DEFAULT_SETTINGS;
    const next = {
      ...DEFAULT_SETTINGS,
      webdavConfig: { ...DEFAULT_SETTINGS.webdavConfig, password: 'new-pass' },
    };
    expect(diffSettingsSecrets(prev, next)).toEqual([
      { key: 'webdav.password', value: 'new-pass' },
    ]);
    expect(diffSettingsSecrets(next, next)).toEqual([]);
  });
});

describe('secretStorage keychain bridge', () => {
  afterEach(() => {
    setBridge(null);
    vi.unstubAllGlobals();
  });

  it('reads all whitelisted keys from the native bridge', async () => {
    const store = new Map<string, string>([['ai.apiKey', 'key-123']]);
    const set = vi.fn(async (key: string, value: string) => {
      if (value) store.set(key, value);
      else store.delete(key);
    });
    const get = vi.fn(async (key: string) => store.get(key) ?? null);
    setBridge({ get, set });

    const secrets = await readKeychainSecrets();
    expect(secrets).toEqual({
      'tts.compatApiKey': '',
      'ai.apiKey': 'key-123',
      'webdav.password': '',
      'abs.apiToken': '',
    });
    expect(get).toHaveBeenCalledTimes(4);
  });

  it('syncs only changed secrets including deletions', async () => {
    const set = vi.fn(async () => {});
    setBridge({ get: async () => null, set });

    const prev = {
      ...DEFAULT_SETTINGS,
      ttsConfig: { ...DEFAULT_SETTINGS.ttsConfig, compatApiKey: 'old' },
      webdavConfig: { ...DEFAULT_SETTINGS.webdavConfig, password: 'keep' },
    };
    const next = {
      ...prev,
      ttsConfig: { ...prev.ttsConfig, compatApiKey: '' },
      webdavConfig: { ...prev.webdavConfig, password: 'keep' },
    };

    expect(await syncKeychainSecrets(prev, next)).toBe(true);
    expect(set).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenCalledWith('tts.compatApiKey', '');
  });

  it('reports failure when the bridge throws or is unavailable', async () => {
    setBridge({
      get: async () => {
        throw new Error('keychain locked');
      },
      set: async () => {
        throw new Error('keychain locked');
      },
    });
    expect(await readKeychainSecrets()).toBeNull();
    expect(
      await syncKeychainSecrets(DEFAULT_SETTINGS, {
        ...DEFAULT_SETTINGS,
        aiConfig: { ...DEFAULT_SETTINGS.aiConfig, apiKey: 'x' },
      })
    ).toBe(false);

    setBridge(null);
    expect(await readKeychainSecrets()).toBeNull();
  });
});
