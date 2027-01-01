/**
 * Bridge helpers for iOS native EchoShelfNativePlugin:
 * - Dynamic status bar & window background theme synchronization
 * - Receiving files handed to EchoShelf via iOS "Open In..." / Share Sheet
 */

export interface NativeOpenFilePayload {
  name: string;
  mimeType: string;
  base64: string;
}

export interface NativeNowPlayingPayload {
  title: string;
  artist?: string;
  album?: string;
  duration: number;
  elapsedTime: number;
  rate: number;
  isPlaying: boolean;
  artworkUrl?: string;
}

interface EchoShelfNativePluginLike {
  setThemeStyle?: (opts: { theme: 'paper' | 'sepia' | 'vinyl' }) => Promise<void>;
  consumePendingOpenFiles?: () => Promise<{ files?: NativeOpenFilePayload[] }>;
  updateNowPlaying?: (opts: NativeNowPlayingPayload) => Promise<void>;
  clearNowPlaying?: () => Promise<void>;
  addListener?: (
    eventName: 'openFile',
    listener: (payload: NativeOpenFilePayload) => void
  ) => Promise<{ remove: () => Promise<void> | void }> | { remove: () => Promise<void> | void };
}

function getEchoShelfNativePlugin(): EchoShelfNativePluginLike | null {
  if (typeof window === 'undefined') return null;
  const cap = (
    window as Window & {
      Capacitor?: {
        isNativePlatform?: () => boolean;
        Plugins?: { EchoShelfNative?: EchoShelfNativePluginLike };
      };
    }
  ).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap.Plugins?.EchoShelfNative ?? null;
}

/**
 * Syncs native status bar icon contrast & underlying window/WebView background color
 * with the active EchoShelf theme (`paper` | `sepia` | `vinyl`) on iOS & Android.
 */
export function syncNativeThemeStyle(theme: 'paper' | 'sepia' | 'vinyl'): void {
  const plugin = getEchoShelfNativePlugin();
  if (!plugin?.setThemeStyle) return;
  try {
    void plugin.setThemeStyle({ theme }).catch(() => {
      // Ignore on platforms where the native plugin is absent
    });
  } catch {
    // Ignore
  }
}

/**
 * Syncs Lock Screen / Control Center / AirPods Now Playing metadata & scrub bar on iOS.
 */
export function syncNativeNowPlaying(payload: NativeNowPlayingPayload): void {
  const plugin = getEchoShelfNativePlugin();
  if (!plugin?.updateNowPlaying) return;
  try {
    void plugin.updateNowPlaying(payload).catch(() => {
      // Ignore on platforms without updateNowPlaying
    });
  } catch {
    // Ignore
  }
}

export function clearNativeNowPlaying(): void {
  const plugin = getEchoShelfNativePlugin();
  if (!plugin?.clearNowPlaying) return;
  try {
    void plugin.clearNowPlaying().catch(() => {
      // Ignore
    });
  } catch {
    // Ignore
  }
}

/**
 * Converts a base64 payload from the iOS native bridge into a standard browser File object.
 */
export function decodeNativeOpenFilePayload(payload: NativeOpenFilePayload): File | null {
  if (!payload || !payload.name || typeof payload.base64 !== 'string') return null;
  try {
    const clean = payload.base64.replace(/\s+/g, '');
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new File([bytes], payload.name, {
      type: payload.mimeType || 'application/octet-stream',
      lastModified: Date.now(),
    });
  } catch {
    return null;
  }
}

/**
 * Subscribes to iOS "Open In..." file deliveries and drains any cold-start pending files.
 * Returns a cleanup function that removes the native listener.
 */
export function subscribeNativeOpenFiles(onFile: (file: File) => void): () => void {
  const plugin = getEchoShelfNativePlugin();
  if (!plugin) return () => {};

  let disposed = false;
  let removeHandle: (() => void) | null = null;

  const dispatchPayload = (payload: NativeOpenFilePayload) => {
    if (disposed) return;
    const file = decodeNativeOpenFilePayload(payload);
    if (file) onFile(file);
  };

  if (plugin.addListener) {
    try {
      const maybePromise = plugin.addListener('openFile', dispatchPayload);
      if (maybePromise && typeof (maybePromise as Promise<unknown>).then === 'function') {
        void (maybePromise as Promise<{ remove: () => Promise<void> | void }>)
          .then((handle) => {
            if (disposed) {
              void handle.remove();
            } else {
              removeHandle = () => {
                void handle.remove();
              };
            }
          })
          .catch(() => {});
      } else if (maybePromise && typeof (maybePromise as { remove?: () => void }).remove === 'function') {
        removeHandle = () => {
          void (maybePromise as { remove: () => void }).remove();
        };
      }
    } catch {
      // Ignore
    }
  }

  if (plugin.consumePendingOpenFiles) {
    void plugin
      .consumePendingOpenFiles()
      .then((res) => {
        if (disposed || !res?.files) return;
        for (const item of res.files) {
          dispatchPayload(item);
        }
      })
      .catch(() => {});
  }

  return () => {
    disposed = true;
    removeHandle?.();
  };
}
