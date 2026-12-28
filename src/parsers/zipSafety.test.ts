import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { createSafeZipReader } from './zipSafety';

describe('createSafeZipReader (Zip Bomb guard)', () => {
  it('rejects a single entry whose uncompressed size exceeds 10MB', async () => {
    const zip = new JSZip();
    zip.file('chapter1.xhtml', 'A'.repeat(11 * 1024 * 1024));
    const compressed = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
    expect(compressed.byteLength).toBeLessThan(100 * 1024);
    await expect(createSafeZipReader(compressed)).rejects.toThrow(/10MB/);
  }, 30_000);

  it('rejects archives with excessive total uncompressed size', async () => {
    const zip = new JSZip();
    for (let i = 0; i < 7; i++) {
      zip.file(`chapter${i}.xhtml`, 'B'.repeat(9 * 1024 * 1024));
    }
    const compressed = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
    expect(compressed.byteLength).toBeLessThan(200 * 1024);
    await expect(createSafeZipReader(compressed)).rejects.toThrow(/60MB/);
  }, 60_000);

  it('reads a normal archive and tracks cumulative budget', async () => {
    const zip = new JSZip();
    zip.file('META-INF/container.xml', '<container/>');
    zip.file('OEBPS/ch1.xhtml', '<p>Hello</p>');
    const compressed = await zip.generateAsync({ type: 'uint8array' });
    const reader = await createSafeZipReader(compressed);
    expect(await reader.readText('META-INF/container.xml')).toBe('<container/>');
    expect(await reader.readText('OEBPS/ch1.xhtml')).toBe('<p>Hello</p>');
    expect(await reader.readText('missing.xhtml').catch(() => 'missing')).toBe('missing');
  });
});
