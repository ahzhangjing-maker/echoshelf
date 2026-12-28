import { describe, expect, it, vi } from 'vitest';
import { compressImageBlobToDataUrl } from './imageHelper';

describe('compressImageBlobToDataUrl MIME guard', () => {
  it('rejects SVG / HTML blobs injected by untrusted EPUBs', async () => {
    const svg = new Blob(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], {
      type: 'image/svg+xml',
    });
    await expect(compressImageBlobToDataUrl(svg)).rejects.toThrow(/位图/);
    const html = new Blob(['<html/>'], { type: 'text/html' });
    await expect(compressImageBlobToDataUrl(html)).rejects.toThrow(/位图/);
  });

  it('rejects oversized raster images', async () => {
    const big = new Blob([new Uint8Array(21 * 1024 * 1024)], { type: 'image/png' });
    await expect(compressImageBlobToDataUrl(big)).rejects.toThrow(/过大/);
  });

  it('allows small raster blobs through the guarded fallback', async () => {
    vi.stubGlobal(
      'FileReader',
      class {
        result: string | ArrayBuffer | null = 'data:image/png;base64,AAAA';
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        readAsDataURL() {
          this.onload?.();
        }
      }
    );
    try {
      const png = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
      expect(await compressImageBlobToDataUrl(png)).toBe('data:image/png;base64,AAAA');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
