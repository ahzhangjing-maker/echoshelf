// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  decodeNativeOpenFilePayload,
  subscribeNativeOpenFiles,
  syncNativeThemeStyle,
  type NativeOpenFilePayload,
} from './nativeBridgeIos';

describe('nativeBridgeIos', () => {
  afterEach(() => {
    delete (window as Window & { Capacitor?: unknown }).Capacitor;
  });

  it('decodes a valid base64 payload into a File with matching name, type, and bytes', async () => {
    const base64 = btoa('Hello EchoShelf');
    const file = decodeNativeOpenFilePayload({
      name: 'sample.txt',
      mimeType: 'text/plain',
      base64,
    });
    expect(file).not.toBeNull();
    expect(file?.name).toBe('sample.txt');
    expect(file?.type).toBe('text/plain');
    expect(file?.size).toBe(15);
  });

  it('returns null for malformed base64 payloads', () => {
    expect(
      decodeNativeOpenFilePayload({
        name: 'broken.epub',
        mimeType: 'application/epub+zip',
        base64: '!!!not-valid-base64!!!',
      })
    ).toBeNull();
  });

  it('forwards theme style changes to EchoShelfNative on native platforms', () => {
    const setThemeStyle = vi.fn().mockResolvedValue(undefined);
    (window as Window & { Capacitor?: unknown }).Capacitor = {
      isNativePlatform: () => true,
      Plugins: { EchoShelfNative: { setThemeStyle } },
    };

    syncNativeThemeStyle('vinyl');
    expect(setThemeStyle).toHaveBeenCalledWith({ theme: 'vinyl' });
  });

  it('drains cold-start pending files and forwards live openFile events', async () => {
    const liveListeners: Array<(payload: NativeOpenFilePayload) => void> = [];
    const remove = vi.fn();
    const consumePendingOpenFiles = vi.fn().mockResolvedValue({
      files: [{ name: 'cold.txt', mimeType: 'text/plain', base64: btoa('cold') }],
    });
    const addListener = vi.fn((_event: 'openFile', cb: (p: NativeOpenFilePayload) => void) => {
      liveListeners.push(cb);
      return Promise.resolve({ remove });
    });

    (window as Window & { Capacitor?: unknown }).Capacitor = {
      isNativePlatform: () => true,
      Plugins: { EchoShelfNative: { consumePendingOpenFiles, addListener } },
    };

    const received: File[] = [];
    const unsubscribe = subscribeNativeOpenFiles((f) => received.push(f));

    await Promise.resolve();
    await Promise.resolve();

    expect(received.map((f) => f.name)).toEqual(['cold.txt']);

    for (const cb of liveListeners) {
      cb({ name: 'live.md', mimeType: 'text/markdown', base64: btoa('# Hi') });
    }
    expect(received.map((f) => f.name)).toEqual(['cold.txt', 'live.md']);

    unsubscribe();
    expect(remove).toHaveBeenCalledTimes(1);
  });
});
