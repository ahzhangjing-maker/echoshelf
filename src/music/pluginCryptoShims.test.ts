import { describe, expect, it, vi } from 'vitest';
import {
  base64ToBytes,
  bytesToBase64,
  bytesToHex,
  createBufferShim,
  hexToBytes,
  md5Hex,
  withPluginTimeout,
} from './pluginCryptoShims';

describe('pluginCryptoShims', () => {
  it('computes standard RFC 1321 MD5 digests', () => {
    expect(md5Hex('')).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(md5Hex('abc')).toBe('900150983cd24fb0d6963f7d28e17f72');
    expect(md5Hex('message digest')).toBe('f96b697d7cb7938d525a2f31aaf161d0');
    expect(md5Hex('你好EchoShelf')).toHaveLength(32);
  });

  it('round-trips base64 and hex encodings', () => {
    const sample = new Uint8Array([0, 1, 127, 128, 255]);
    expect(Array.from(base64ToBytes(bytesToBase64(sample)))).toEqual(Array.from(sample));
    expect(bytesToHex(sample)).toBe('00017f80ff');
    expect(Array.from(hexToBytes('00:01:7F:80:ff'))).toEqual(Array.from(sample));
  });

  it('resolves, rejects, or times out with withPluginTimeout', async () => {
    await expect(withPluginTimeout(Promise.resolve(42), 1000, 'fast')).resolves.toBe(42);
    await expect(withPluginTimeout(Promise.reject(new Error('boom')), 1000, 'err')).rejects.toThrow(
      'boom'
    );

    vi.useFakeTimers();
    const pending = withPluginTimeout(new Promise<string>(() => {}), 2000, 'slow');
    vi.advanceTimersByTime(2000);
    await expect(pending).rejects.toThrow('slow timed out after 2s.');
    vi.useRealTimers();
  });

  it('provides a working Buffer shim for utf8, base64, hex, isBuffer, and concat', () => {
    const buf = createBufferShim();
    const a = buf.from('hello');
    const b = buf.from(a.toString('base64'), 'base64');
    const c = buf.from('20776f726c64', 'hex');

    expect(buf.isBuffer(a)).toBe(true);
    expect(buf.isBuffer('nope')).toBe(false);
    expect(b.toString('utf8')).toBe('hello');
    expect(c.toString('utf8')).toBe(' world');
    expect(buf.concat([a, c]).toString('utf8')).toBe('hello world');
    expect(buf.from([0xde, 0xad]).toString('hex')).toBe('dead');
  });
});
