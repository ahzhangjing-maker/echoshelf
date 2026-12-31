import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ALTSTORE_SOURCE_URL,
  buildUpdateInfoFromStaticManifest,
  checkForAppUpdate,
  compareSemver,
  getIgnoredUpdateVersion,
  installAppUpdate,
  isUpdateVersionIgnored,
  parseSha256Digest,
  resetUpdateCheckCache,
  setIgnoredUpdateVersion,
  type AvailableUpdateInfo,
} from './updater';

const { nativeFetchMock } = vi.hoisted(() => ({ nativeFetchMock: vi.fn() }));

vi.mock('./nativeFetch', () => ({
  nativeFetch: nativeFetchMock,
}));

describe('parseSha256Digest', () => {
  const valid = 'a'.repeat(64);

  it('extracts lowercase hex from a GitHub "sha256:<hex>" digest', () => {
    expect(parseSha256Digest(`sha256:${valid}`)).toBe(valid);
    expect(parseSha256Digest(`sha256:${'A'.repeat(64)}`)).toBe(valid);
  });

  it('returns undefined for missing, malformed, or wrong-algorithm digests', () => {
    expect(parseSha256Digest(undefined)).toBeUndefined();
    expect(parseSha256Digest('')).toBeUndefined();
    expect(parseSha256Digest(valid)).toBeUndefined();
    expect(parseSha256Digest(`sha512:${'b'.repeat(128)}`)).toBeUndefined();
    expect(parseSha256Digest('sha256:not-a-hash')).toBeUndefined();
  });
});

describe('compareSemver (SemVer 2.0 prerelease precedence)', () => {
  it('ignores leading v and build metadata', () => {
    expect(compareSemver('v2.5.0', '2.5.0')).toBe(0);
    expect(compareSemver('2.5.0+build.1', '2.5.0+build.2')).toBe(0);
    expect(compareSemver('2.5.1', '2.5.0')).toBe(1);
    expect(compareSemver('2.4.9', '2.5.0')).toBe(-1);
  });

  it('ranks stable releases above prereleases of the same core version', () => {
    expect(compareSemver('2.5.0', '2.5.0-rc.1')).toBe(1);
    expect(compareSemver('2.5.0-rc.1', '2.5.0')).toBe(-1);
    expect(compareSemver('2.5.0-beta.1', '2.5.0-rc.1')).toBe(-1);
    expect(compareSemver('2.5.0-rc.2', '2.5.0-rc.1')).toBe(1);
    expect(compareSemver('2.5.0-rc.1', '2.5.0-rc.1.1')).toBe(-1);
    expect(compareSemver('2.5.0-alpha.1', '2.5.0-alpha.beta')).toBe(-1);
  });
});

describe('installAppUpdate PWA guard', () => {
  it('refuses reload when pwaReady is false (prevents refresh loop)', async () => {
    const reload = vi.fn();
    vi.stubGlobal('window', {
      location: { reload },
      navigator: { serviceWorker: { getRegistrations: async () => [] } },
    });
    try {
      const info: AvailableUpdateInfo = {
        channel: 'web-pwa',
        currentVersion: '2.5.0',
        latestVersion: '2.6.0',
        hasUpdate: true,
        releaseUrl: 'https://github.com/ahzhangjing-maker/echoshelf/releases/latest',
        notes: '',
        canAutoInstall: false,
        pwaReady: false,
      };
      await expect(installAppUpdate(info, () => {})).rejects.toThrow(/正在部署/);
      expect(reload).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('propagates pwaReady and gates web-pwa canAutoInstall in static manifest results', () => {
    const notReady = buildUpdateInfoFromStaticManifest({ version: '9.9.0' }, 'web-pwa', false);
    expect(notReady.pwaReady).toBe(false);
    expect(notReady.canAutoInstall).toBe(false);

    const ready = buildUpdateInfoFromStaticManifest({ version: '9.9.0' }, 'web-pwa', true);
    expect(ready.pwaReady).toBe(true);
    expect(ready.canAutoInstall).toBe(true);
  });
});


describe('iOS side-loaded update helpers', () => {
  beforeEach(() => {
    resetUpdateCheckCache();
    nativeFetchMock.mockReset();
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    });
  });

  afterEach(() => {
    resetUpdateCheckCache();
    vi.unstubAllGlobals();
  });

  it('exposes the AltStore/SideStore source URL and maps the iOS IPA asset', () => {
    expect(ALTSTORE_SOURCE_URL).toBe(
      'https://ahzhangjing-maker.github.io/echoshelf/altstore-source.json'
    );
    const info = buildUpdateInfoFromStaticManifest(
      {
        version: '9.9.0',
        ipaUrl: 'https://github.com/ahzhangjing-maker/echoshelf/releases/download/v9.9.0/app.ipa',
      },
      'capacitor-ios',
      false
    );
    expect(info.hasUpdate).toBe(true);
    expect(info.directDownloadUrl).toContain('app.ipa');
    expect(info.canAutoInstall).toBe(false);
  });

  it('stores and clears the ignored update version (case-insensitive v prefix)', () => {
    expect(getIgnoredUpdateVersion()).toBeNull();
    setIgnoredUpdateVersion('v3.1.1');
    expect(getIgnoredUpdateVersion()).toBe('3.1.1');
    expect(isUpdateVersionIgnored('3.1.1')).toBe(true);
    expect(isUpdateVersionIgnored('3.1.2')).toBe(false);
    setIgnoredUpdateVersion(null);
    expect(isUpdateVersionIgnored('3.1.1')).toBe(false);
  });

  it('debounces repeated checks and marks a newer version as ignored when dismissed', async () => {
    nativeFetchMock.mockImplementation(async () =>
      new Response(JSON.stringify({ version: '99.0.0', releaseUrl: 'https://example.com/r' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    const first = await checkForAppUpdate();
    expect(first.hasUpdate).toBe(true);
    expect(first.latestVersion).toBe('99.0.0');
    expect(first.ignored).toBe(false);
    expect(nativeFetchMock).toHaveBeenCalledTimes(1);

    // Within the debounce window the cached result is reused (no extra network call).
    const second = await checkForAppUpdate();
    expect(second.latestVersion).toBe('99.0.0');
    expect(nativeFetchMock).toHaveBeenCalledTimes(1);

    // Ignoring the version is reflected without another request, and force bypasses the cache.
    setIgnoredUpdateVersion('99.0.0');
    const third = await checkForAppUpdate();
    expect(third.ignored).toBe(true);
    expect(nativeFetchMock).toHaveBeenCalledTimes(1);

    const forced = await checkForAppUpdate({ force: true });
    expect(forced.ignored).toBe(true);
    expect(nativeFetchMock).toHaveBeenCalledTimes(2);
  });
});
