// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, migrateDesktopSecrets, saveSettings } from './libraryStore';
import { KEY_SETTINGS } from './migrations';
import { setKeychainBridgeForTests } from '../utils/secretStorage';

function stubDesktop(): void {
  vi.stubGlobal('__TAURI_INTERNALS__', {});
}

describe('desktop keychain migration', () => {
  beforeEach(() => {
    localStorage.clear();
    stubDesktop();
  });

  afterEach(() => {
    setKeychainBridgeForTests(null);
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('migrates legacy plaintext secrets into the keychain and strips localStorage', async () => {
    const store = new Map<string, string>();
    const set = vi.fn(async (key: string, value: string) => {
      if (value) store.set(key, value);
      else store.delete(key);
    });
    const get = vi.fn(async (key: string) => store.get(key) ?? null);
    setKeychainBridgeForTests({ get, set });

    localStorage.setItem(
      KEY_SETTINGS,
      JSON.stringify({
        ...DEFAULT_SETTINGS,
        theme: 'vinyl',
        ttsConfig: { ...DEFAULT_SETTINGS.ttsConfig, compatApiKey: 'legacy-tts' },
        webdavConfig: { ...DEFAULT_SETTINGS.webdavConfig, password: 'legacy-dav' },
      })
    );

    const merged = await migrateDesktopSecrets(DEFAULT_SETTINGS);
    expect(merged).toEqual({
      'tts.compatApiKey': 'legacy-tts',
      'ai.apiKey': '',
      'webdav.password': 'legacy-dav',
      'abs.apiToken': '',
    });
    expect(store.get('tts.compatApiKey')).toBe('legacy-tts');
    expect(store.get('webdav.password')).toBe('legacy-dav');

    const persisted = JSON.parse(localStorage.getItem(KEY_SETTINGS) ?? '{}');
    expect(persisted.theme).toBe('vinyl');
    expect(persisted.ttsConfig.compatApiKey).toBe('');
    expect(persisted.webdavConfig.password).toBe('');
  });

  it('keeps plaintext secrets when a keychain write fails', async () => {
    setKeychainBridgeForTests({
      get: async () => null,
      set: async () => {
        throw new Error('keychain locked');
      },
    });

    localStorage.setItem(
      KEY_SETTINGS,
      JSON.stringify({
        ...DEFAULT_SETTINGS,
        aiConfig: { ...DEFAULT_SETTINGS.aiConfig, apiKey: 'must-not-lose' },
      })
    );

    const merged = await migrateDesktopSecrets();
    expect(merged?.['ai.apiKey']).toBe('must-not-lose');
    expect(JSON.parse(localStorage.getItem(KEY_SETTINGS) ?? '{}').aiConfig.apiKey).toBe(
      'must-not-lose'
    );
  });

  it('never persists plaintext secrets on desktop saveSettings', () => {
    setKeychainBridgeForTests(null);
    saveSettings({
      ...DEFAULT_SETTINGS,
      ttsConfig: { ...DEFAULT_SETTINGS.ttsConfig, compatApiKey: 'sk-live' },
      aiConfig: { ...DEFAULT_SETTINGS.aiConfig, apiKey: 'sk-ai' },
      webdavConfig: { ...DEFAULT_SETTINGS.webdavConfig, password: 'pw' },
      audiobookshelfConfig: { ...DEFAULT_SETTINGS.audiobookshelfConfig, apiToken: 'tok' },
    });
    const stored = JSON.parse(localStorage.getItem(KEY_SETTINGS) ?? '{}');
    expect(stored.ttsConfig.compatApiKey).toBe('');
    expect(stored.aiConfig.apiKey).toBe('');
    expect(stored.webdavConfig.password).toBe('');
    expect(stored.audiobookshelfConfig.apiToken).toBe('');
  });

  it('returns null on web builds without a desktop bridge', async () => {
    vi.unstubAllGlobals();
    setKeychainBridgeForTests(null);
    localStorage.setItem(
      KEY_SETTINGS,
      JSON.stringify({
        ...DEFAULT_SETTINGS,
        aiConfig: { ...DEFAULT_SETTINGS.aiConfig, apiKey: 'web-key' },
      })
    );
    expect(await migrateDesktopSecrets()).toBeNull();
    expect(JSON.parse(localStorage.getItem(KEY_SETTINGS) ?? '{}').aiConfig.apiKey).toBe('web-key');
  });
});
