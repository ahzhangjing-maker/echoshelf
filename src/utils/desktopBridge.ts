import type { ResolvedLocale } from '../i18n';
import { isTauriDesktop } from './nativeFetch';

export type NativeTrayAction =
  | 'play'
  | 'pause'
  | 'toggle-play'
  | 'prev-chapter'
  | 'next-chapter'
  | 'skip-back'
  | 'skip-forward'
  | 'seek-to'
  | 'show-main'
  | 'stop';

export interface ScannedLocalFile {
  path: string;
  name: string;
  ext: string;
  sizeBytes: number;
  parentDir: string;
}

export interface NativeNeuralVoiceInfo {
  name: string;
  shortName: string;
  locale: string;
  gender: string;
  friendlyName: string;
}

export interface MiniBarSyncState {
  title: string;
  chapterTitle: string;
  subtitle: string;
  isPlaying: boolean;
  theme: 'paper' | 'sepia' | 'vinyl';
  accentHex?: string;
  percent: number;
  /** Resolved UI locale ('zh' | 'en') of the main window (P2-11). */
  locale?: ResolvedLocale;
}

export interface DesktopLyricsSyncState {
  trackId: string | null;
  title: string;
  artist: string;
  currentLine: string;
  translationLine?: string;
  nextLine: string;
  hasLyrics: boolean;
  isPlaying: boolean;
  theme: 'paper' | 'sepia' | 'vinyl';
  accentHex?: string;
  lyricsOffsetSec: number;
  locale?: ResolvedLocale;
}

export type DesktopMusicAction =
  | 'toggle-play'
  | 'prev-track'
  | 'next-track'
  | 'nudge-early'
  | 'nudge-late'
  | 'reset-offset'
  | 'show-main'
  | 'unlock-lyrics'
  | 'close-lyrics';

export async function syncDesktopCloseToTray(enabled: boolean): Promise<void> {
  if (!isTauriDesktop()) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('set_close_to_tray', { enabled });
  } catch {
    // ignore outside desktop
  }
}

export async function quitDesktopApp(): Promise<void> {
  if (!isTauriDesktop()) return;
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('quit_app');
}

export async function showDesktopMainWindow(): Promise<void> {
  if (!isTauriDesktop()) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('show_main_window');
  } catch {
    // ignore
  }
}

export async function syncDesktopMediaHotkeys(enabled: boolean): Promise<void> {
  if (!isTauriDesktop()) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('set_media_hotkeys_enabled', { enabled });
  } catch {
    // ignore outside desktop builds
  }
}

export async function toggleDesktopMiniBar(show: boolean): Promise<boolean> {
  if (!isTauriDesktop()) return false;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<boolean>('toggle_mini_bar', { show });
  } catch {
    return false;
  }
}

export async function toggleDesktopLyricsWindow(show: boolean): Promise<boolean> {
  if (!isTauriDesktop()) return false;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<boolean>('toggle_desktop_lyrics', { show });
  } catch {
    return false;
  }
}

export async function setDesktopLyricsClickThrough(ignore: boolean): Promise<boolean> {
  if (!isTauriDesktop()) return false;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<boolean>('set_desktop_lyrics_click_through', { ignore });
  } catch {
    return false;
  }
}

export async function emitDesktopLyricsState(state: DesktopLyricsSyncState): Promise<void> {
  if (!isTauriDesktop()) return;
  try {
    const { emit } = await import('@tauri-apps/api/event');
    await emit('echoshelf://lyrics-state', state);
  } catch {
    // ignore
  }
}

export async function listenDesktopLyricsState(
  handler: (state: DesktopLyricsSyncState) => void
): Promise<() => void> {
  if (!isTauriDesktop()) return () => {};
  try {
    const { listen } = await import('@tauri-apps/api/event');
    return await listen<DesktopLyricsSyncState>('echoshelf://lyrics-state', (ev) => {
      if (ev.payload) handler(ev.payload);
    });
  } catch {
    return () => {};
  }
}

export async function requestDesktopLyricsInitialState(): Promise<void> {
  if (!isTauriDesktop()) return;
  try {
    const { emit } = await import('@tauri-apps/api/event');
    await emit('echoshelf://lyrics-request-state', {});
  } catch {
    // ignore
  }
}

export async function listenDesktopLyricsStateRequests(
  handler: () => void
): Promise<() => void> {
  if (!isTauriDesktop()) return () => {};
  try {
    const { listen } = await import('@tauri-apps/api/event');
    return await listen('echoshelf://lyrics-request-state', () => handler());
  } catch {
    return () => {};
  }
}

export async function emitDesktopMusicAction(action: DesktopMusicAction): Promise<void> {
  if (!isTauriDesktop()) return;
  try {
    const { emit } = await import('@tauri-apps/api/event');
    await emit('echoshelf://music-action', action);
  } catch {
    // ignore
  }
}

export async function listenDesktopMusicActions(
  handler: (action: DesktopMusicAction) => void
): Promise<() => void> {
  if (!isTauriDesktop()) return () => {};
  try {
    const { listen } = await import('@tauri-apps/api/event');
    return await listen<string>('echoshelf://music-action', (ev) => {
      if (ev.payload) handler(ev.payload as DesktopMusicAction);
    });
  } catch {
    return () => {};
  }
}

export async function emitMiniBarState(state: MiniBarSyncState): Promise<void> {
  if (!isTauriDesktop()) return;
  try {
    const { emit } = await import('@tauri-apps/api/event');
    await emit('echoshelf://mini-state', state);
  } catch {
    // ignore
  }
}

export async function listenMiniBarState(
  handler: (state: MiniBarSyncState) => void
): Promise<() => void> {
  if (!isTauriDesktop()) return () => {};
  try {
    const { listen } = await import('@tauri-apps/api/event');
    return await listen<MiniBarSyncState>('echoshelf://mini-state', (ev) => {
      if (ev.payload) handler(ev.payload);
    });
  } catch {
    return () => {};
  }
}

export async function emitDesktopTrayAction(action: NativeTrayAction): Promise<void> {
  if (!isTauriDesktop()) return;
  try {
    const { emit } = await import('@tauri-apps/api/event');
    await emit('echoshelf://tray-action', action);
  } catch {
    // ignore
  }
}

export async function requestMiniBarInitialState(): Promise<void> {
  if (!isTauriDesktop()) return;
  try {
    const { emit } = await import('@tauri-apps/api/event');
    await emit('echoshelf://mini-request-state', {});
  } catch {
    // ignore
  }
}

export async function listenMiniBarStateRequests(handler: () => void): Promise<() => void> {
  if (!isTauriDesktop()) return () => {};
  try {
    const { listen } = await import('@tauri-apps/api/event');
    return await listen('echoshelf://mini-request-state', () => handler());
  } catch {
    return () => {};
  }
}

export async function listenDesktopTrayActions(
  handler: (action: NativeTrayAction) => void
): Promise<() => void> {
  if (!isTauriDesktop()) return () => {};
  try {
    const { listen } = await import('@tauri-apps/api/event');
    const unlisten = await listen<string>('echoshelf://tray-action', (event) => {
      const payload = event.payload as NativeTrayAction;
      if (payload) handler(payload);
    });
    return unlisten;
  } catch {
    return () => {};
  }
}

export async function pickDesktopFolder(): Promise<string | null> {
  if (!isTauriDesktop()) return null;
  const { invoke } = await import('@tauri-apps/api/core');
  // Rust opens the native folder picker and records the chosen folder as an authorized root
  // so `scan_local_folder` / `read_local_file_bytes` only ever touch user-selected directories.
  return invoke<string | null>('pick_and_authorize_folder');
}

/**
 * Desktop: ask the OS save dialog for a destination path and write the text
 * file directly (no browser download, never touches the user's clipboard).
 * Returns 'cancelled' if the user dismissed the dialog.
 */
export async function saveDesktopTextFile(
  defaultFileName: string,
  content: string
): Promise<'saved' | 'cancelled'> {
  if (!isTauriDesktop()) throw new Error('saveDesktopTextFile is only available on desktop');
  const { invoke } = await import('@tauri-apps/api/core');
  // Rust opens the native save dialog and records the chosen file as the only path
  // `write_text_file` may write to, so the write command cannot target arbitrary files.
  const selected = await invoke<string | null>('pick_save_file_path', {
    defaultName: defaultFileName,
  });
  if (!selected) return 'cancelled';
  await invoke('write_text_file', { filePath: selected, content });
  return 'saved';
}

export async function scanDesktopFolder(dirPath: string): Promise<ScannedLocalFile[]> {
  if (!isTauriDesktop()) return [];
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<ScannedLocalFile[]>('scan_local_folder', { dirPath });
}

export async function readDesktopFileBytes(
  filePath: string,
  maxBytes?: number
): Promise<Uint8Array> {
  const { invoke } = await import('@tauri-apps/api/core');
  const b64 = await invoke<string>('read_local_file_bytes', { filePath, maxBytes });
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function bytesContainMoov(bytes: Uint8Array): boolean {
  for (let i = 0; i + 4 <= bytes.length; i++) {
    if (
      bytes[i] === 0x6d &&
      bytes[i + 1] === 0x6f &&
      bytes[i + 2] === 0x6f &&
      bytes[i + 3] === 0x76
    ) {
      return true;
    }
  }
  return false;
}

export async function readDesktopFileRange(
  filePath: string,
  offset: number,
  length: number
): Promise<Uint8Array | null> {
  if (!isTauriDesktop()) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    const b64 = await invoke<string>('read_local_file_range', { filePath, offset, length });
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  } catch {
    // Older Rust binary without read_local_file_range
    return null;
  }
}

/**
 * Locate the `moov` atom of a large M4B via bounded head/tail range reads,
 * avoiding a full 40MB+ file read into WebView memory.
 */
export async function readDesktopM4bMetadataBytes(
  filePath: string,
  sizeBytes: number
): Promise<Uint8Array> {
  const head = await readDesktopFileRange(filePath, 0, 2 * 1024 * 1024);
  if (head && bytesContainMoov(head)) return head;

  if (sizeBytes > 2 * 1024 * 1024) {
    const tailStart = Math.max(0, sizeBytes - 8 * 1024 * 1024);
    const tail = await readDesktopFileRange(filePath, tailStart, 8 * 1024 * 1024);
    if (tail && bytesContainMoov(tail)) return tail;
  }

  const wideHead = await readDesktopFileRange(filePath, 0, 24 * 1024 * 1024);
  if (wideHead && bytesContainMoov(wideHead)) return wideHead;
  if (wideHead) return wideHead;

  // Fallback for older desktop builds
  return readDesktopFileBytes(filePath, 40 * 1024 * 1024);
}

export async function convertDesktopFileToSrc(filePath: string): Promise<string> {
  const { convertFileSrc } = await import('@tauri-apps/api/core');
  return convertFileSrc(filePath);
}

export async function listAuthorizedDesktopFolders(): Promise<string[]> {
  if (!isTauriDesktop()) return [];
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<string[]>('list_authorized_folders');
  } catch {
    return [];
  }
}

export async function revokeAuthorizedDesktopFolder(dirPath: string): Promise<string[]> {
  if (!isTauriDesktop()) return [];
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<string[]>('revoke_authorized_folder', { dirPath });
}

export async function registerDesktopAudioProxyStream(
  url: string,
  headers?: Record<string, string>
): Promise<string | null> {
  if (!isTauriDesktop()) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<string>('register_audio_proxy_stream', {
      url,
      headers: headers && Object.keys(headers).length > 0 ? headers : undefined,
    });
  } catch {
    return null;
  }
}

export async function clearDesktopAudioProxyStreams(): Promise<void> {
  if (!isTauriDesktop()) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('clear_audio_proxy_streams');
  } catch {
    // ignore
  }
}

export async function fetchNativeNeuralVoices(): Promise<NativeNeuralVoiceInfo[]> {
  if (!isTauriDesktop()) return [];
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<NativeNeuralVoiceInfo[]>('native_neural_tts_voices');
}

export async function synthesizeNativeNeuralTts(params: {
  text: string;
  voiceName: string;
  rate?: number;
  pitch?: number;
}): Promise<Blob> {
  if (!isTauriDesktop()) {
    throw new Error('内置免费神经语音仅在桌面客户端中可用。');
  }
  const { invoke } = await import('@tauri-apps/api/core');
  const b64 = await invoke<string>('native_neural_tts_synthesize', {
    req: {
      text: params.text,
      voiceName: params.voiceName,
      rate: params.rate ?? 1.0,
      pitch: params.pitch ?? 1.0,
    },
  });
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes.buffer as ArrayBuffer], { type: 'audio/mpeg' });
}

export interface DesktopOpenFilePayload {
  name: string;
  mimeType: string;
  base64: string;
}

function decodeDesktopOpenFile(payload: DesktopOpenFilePayload): File | null {
  if (!payload || !payload.name || typeof payload.base64 !== 'string') return null;
  try {
    const bin = atob(payload.base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i);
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
 * Subscribes to files opened via desktop OS file association / CLI args
 * (both live single-instance events and cold-start pending files).
 */
export function subscribeDesktopOpenFiles(onFile: (file: File) => void): () => void {
  if (!isTauriDesktop()) return () => {};
  let disposed = false;
  let unlisten: (() => void) | null = null;

  void (async () => {
    try {
      const [{ listen }, { invoke }] = await Promise.all([
        import('@tauri-apps/api/event'),
        import('@tauri-apps/api/core'),
      ]);
      if (disposed) return;
      unlisten = await listen<DesktopOpenFilePayload>('echoshelf://open-file', (ev) => {
        if (disposed || !ev.payload) return;
        const file = decodeDesktopOpenFile(ev.payload);
        if (file) onFile(file);
      });
      if (disposed) {
        unlisten();
        unlisten = null;
        return;
      }
      const pending = await invoke<DesktopOpenFilePayload[]>('consume_pending_desktop_open_files');
      if (disposed || !Array.isArray(pending)) return;
      for (const item of pending) {
        const file = decodeDesktopOpenFile(item);
        if (file) onFile(file);
      }
    } catch {
      // Ignore on older desktop binaries without desktop open-file command
    }
  })();

  return () => {
    disposed = true;
    unlisten?.();
  };
}
