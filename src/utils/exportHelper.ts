/**
 * Cross-platform text export helper:
 * 1. Tries native Web Share API with File when supported on mobile WebViews.
 * 2. Falls back to standard Blob anchor download on desktop browsers.
 * Also provides reliable clipboard copy with legacy textarea fallback.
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

export async function exportTextFile(
  filename: string,
  content: string,
  mimeType: string
): Promise<'shared' | 'downloaded' | 'copied'> {
  const isNative =
    typeof window !== 'undefined' &&
    ('__TAURI_INTERNALS__' in window || '__TAURI__' in window || 'Capacitor' in window);

  // On mobile/native platforms supporting File Share, use system share sheet first
  if (
    isNative &&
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
    } catch {
      // User cancelled or share unsupported; fall back to download/copy
    }
  }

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
    if (!isNative) return 'downloaded';
  } catch {
    // fall through
  }

  // In native WebViews where <a download> may silently be ignored, also copy to clipboard
  if (isNative) {
    const copied = await copyTextToClipboard(content);
    if (copied) return 'copied';
  }
  return 'downloaded';
}
