import { describe, expect, it, vi } from 'vitest';
import { compareSemver, installAppUpdate, parseSha256Digest, type AvailableUpdateInfo } from './updater';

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
});
