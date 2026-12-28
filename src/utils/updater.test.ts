import { describe, expect, it } from 'vitest';
import { parseSha256Digest } from './updater';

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
