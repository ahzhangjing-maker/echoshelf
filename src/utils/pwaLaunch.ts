import type { ActiveTab } from '../types/book';

const VALID_LAUNCH_TABS = new Set<ActiveTab>([
  'shelf',
  'audiobooks',
  'podcasts',
  'player',
  'music',
  'settings',
  'discover',
  'rankings',
  'import',
  'voices',
  'studio',
  'drama',
  'companion',
  'notes',
  'stats',
]);

export interface ParsedPwaLaunch {
  tab?: ActiveTab;
  sharedUrl?: string;
  sharedText?: string;
  sharedTitle?: string;
}

const URL_IN_TEXT_RE = /https?:\/\/[^\s<>"{}|\\^`[\]]+/i;

/**
 * Parse URL search parameters from PWA App Shortcuts (`?tab=...`) or Web Share Target
 * (`?share_title=...&share_text=...&share_url=...`).
 */
export function parsePwaLaunchParams(search: string): ParsedPwaLaunch {
  if (!search) return {};
  const params = new URLSearchParams(search);
  const out: ParsedPwaLaunch = {};

  const rawTab = params.get('tab')?.trim() as ActiveTab | undefined;
  if (rawTab && VALID_LAUNCH_TABS.has(rawTab)) {
    out.tab = rawTab;
  }

  const shareTitle = params.get('share_title')?.trim() || undefined;
  const shareText = params.get('share_text')?.trim() || undefined;
  let shareUrl = params.get('share_url')?.trim() || undefined;

  // Android Chrome often places the shared URL inside `share_text` instead of `share_url`.
  if (!shareUrl && shareText) {
    const match = shareText.match(URL_IN_TEXT_RE);
    if (match) shareUrl = match[0];
  }

  if (shareTitle) out.sharedTitle = shareTitle;
  if (shareText) out.sharedText = shareText;
  if (shareUrl && /^https?:\/\//i.test(shareUrl)) out.sharedUrl = shareUrl;

  if (!out.tab && (out.sharedUrl || out.sharedText)) {
    out.tab = 'import';
  }

  return out;
}

interface LaunchQueueConsumerParams {
  files?: ReadonlyArray<{ getFile: () => Promise<File> }>;
}

interface WindowWithLaunchQueue extends Window {
  launchQueue?: {
    setConsumer: (consumer: (params: LaunchQueueConsumerParams) => void) => void;
  };
}

/**
 * Register a PWA File Handling API (`window.launchQueue`) consumer so double-clicking
 * `.epub`/`.txt`/`.mp3`/`.m4b` files in the OS opens and imports them directly in EchoShelf.
 */
export function registerPwaFileLaunchConsumer(onFiles: (files: File[]) => void): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as WindowWithLaunchQueue;
  if (!win.launchQueue || typeof win.launchQueue.setConsumer !== 'function') {
    return false;
  }
  win.launchQueue.setConsumer((launchParams) => {
    const handles = launchParams?.files;
    if (!handles || handles.length === 0) return;
    void Promise.all(handles.map((h) => h.getFile()))
      .then((files) => {
        if (files.length > 0) onFiles(files);
      })
      .catch(() => {});
  });
  return true;
}
