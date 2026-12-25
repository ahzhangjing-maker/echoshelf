import { isTauriDesktop } from './nativeFetch';

export type NativeTrayAction = 'toggle-play' | 'prev-chapter' | 'next-chapter' | 'stop';

export interface ScannedLocalFile {
  path: string;
  name: string;
  ext: string;
  sizeBytes: number;
  parentDir: string;
}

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
  const { open } = await import('@tauri-apps/plugin-dialog');
  const selected = await open({
    directory: true,
    multiple: false,
    title: '选择本地有声书 / 电子书文件夹（零拷贝扫描）',
  });
  return typeof selected === 'string' ? selected : null;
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

export async function convertDesktopFileToSrc(filePath: string): Promise<string> {
  const { convertFileSrc } = await import('@tauri-apps/api/core');
  return convertFileSrc(filePath);
}
