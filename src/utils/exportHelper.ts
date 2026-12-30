import { saveDesktopTextFile } from './desktopBridge';
import { isTauriDesktop } from './nativeFetch';

export type ExportTextResult = 'shared' | 'downloaded' | 'saved' | 'copied' | 'cancelled';

/**
 * Reliable clipboard copy with legacy textarea fallback.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fall through to textarea fallback
    }
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function isAbortError(err: unknown): boolean {
  return Boolean(
    err &&
      typeof err === 'object' &&
      'name' in err &&
      (err as { name?: unknown }).name === 'AbortError'
  );
}

/**
 * Cross-platform text export helper:
 * 1. Tauri desktop: native save dialog + direct file write (never touches the clipboard).
 * 2. Mobile WebViews: Web Share API with files; a user-cancelled share (AbortError) stops here.
 * 3. Browser: standard Blob anchor download.
 * 4. Last-resort clipboard copy only for Capacitor WebViews where <a download> is ignored.
 */
export async function exportTextFile(
  filename: string,
  content: string,
  mimeType: string
): Promise<ExportTextResult> {
  const isTauri = isTauriDesktop();
  const isCapacitor = typeof window !== 'undefined' && 'Capacitor' in window;

  // 1) Tauri desktop: native save dialog → direct write, no clipboard overwrite.
  if (isTauri) {
    try {
      const saved = await saveDesktopTextFile(filename, content);
      if (saved === 'cancelled') return 'cancelled';
      return 'saved';
    } catch {
      // Fall through to the browser download path below.
    }
  }

  // 2) Mobile share sheet (only on Capacitor / mobile webviews — not Tauri desktop)
  if (
    !isTauri &&
    isCapacitor &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof File !== 'undefined'
  ) {
    try {
      const file = new File([content], filename, { type: mimeType });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({ title: filename, files: [file] });
        return 'shared';
      }
    } catch (err) {
      // User cancelled the share sheet: stop here, do NOT fall back to a
      // download or silently overwrite the clipboard.
      if (isAbortError(err)) return 'cancelled';
      // Other share errors: fall through to download/copy.
    }
  }

  // 3) Standard browser download
  let downloaded = false;
  try {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    downloaded = true;
  } catch {
    // fall through
  }

  if (!isCapacitor) {
    // Browser & Tauri desktop never overwrite the clipboard.
    return downloaded ? 'downloaded' : 'cancelled';
  }

  // 4) Capacitor WebViews where <a download> may silently be ignored: copy to clipboard.
  const copied = await copyTextToClipboard(content);
  if (copied) return 'copied';
  return 'downloaded';
}

export type ExportBinaryResult = 'shared' | 'downloaded' | 'cancelled';

/**
 * Cross-platform binary file export (e.g. PNG quote cards & report posters):
 * 1. Capacitor / touch mobile WebViews: native Web Share Sheet with File payload (user cancel -> 'cancelled').
 * 2. Desktop / Web browsers: DOM-attached Blob anchor download with automatic ObjectURL cleanup.
 */
export async function exportBinaryFile(
  filename: string,
  blob: Blob
): Promise<ExportBinaryResult> {
  const isTauri = isTauriDesktop();
  const isCapacitor = typeof window !== 'undefined' && 'Capacitor' in window;
  const isMobileUa =
    typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  if (
    !isTauri &&
    (isCapacitor || isMobileUa) &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof File !== 'undefined'
  ) {
    try {
      const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({ title: filename, files: [file] });
        return 'shared';
      }
    } catch (err) {
      if (isAbortError(err)) return 'cancelled';
    }
  }

  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    return 'downloaded';
  } catch {
    return 'cancelled';
  }
}
