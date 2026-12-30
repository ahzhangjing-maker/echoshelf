// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  customFontBlobKey,
  deriveFontDisplayName,
  importCustomFontFile,
  listCustomFonts,
  MAX_CUSTOM_FONT_BYTES,
  removeCustomFont,
  validateCustomFontFile,
} from './customFontStore';
import { getAudioBlob } from '../storage/mediaDb';

describe('customFontStore (reader local font import)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('validates allowed font extensions and size ceiling', () => {
    expect(validateCustomFontFile({ name: 'LXGWWenKai.ttf', size: 1024 }).valid).toBe(true);
    expect(validateCustomFontFile({ name: 'SourceHanSerif.woff2', size: 2048 }).valid).toBe(true);
    expect(validateCustomFontFile({ name: 'script.js', size: 100 }).valid).toBe(false);
    expect(
      validateCustomFontFile({ name: 'huge.otf', size: MAX_CUSTOM_FONT_BYTES + 1 }).valid
    ).toBe(false);
    expect(deriveFontDisplayName('LXGW_WenKai-Regular.ttf')).toBe('LXGW WenKai Regular');
  });

  it('persists and deletes custom font metadata and IndexedDB blob cleanly', async () => {
    const file = new File([new Uint8Array([0, 1, 2, 3])], 'MySerif-Book.woff2', {
      type: 'font/woff2',
    });
    const meta = await importCustomFontFile(file);
    expect(meta.name).toBe('MySerif Book');
    expect(listCustomFonts()).toHaveLength(1);
    expect(await getAudioBlob(customFontBlobKey(meta.id))).not.toBeNull();

    await removeCustomFont(meta.id);
    expect(listCustomFonts()).toHaveLength(0);
    expect(await getAudioBlob(customFontBlobKey(meta.id))).toBeNull();
  });
});
