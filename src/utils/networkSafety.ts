/**
 * Strict local-endpoint detection for privacy/consent decisions.
 * Uses URL hostname equality so lookalikes like `http://localhost.evil.com` are never local.
 */
export function isLocalEndpointUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.localhost')
    );
  } catch {
    return false;
  }
}

/** Extract a safe hostname label for display / consent keys. */
export function endpointHostLabel(url: string): string {
  try {
    return new URL(url.trim()).host.toLowerCase();
  } catch {
    return url.trim().slice(0, 60) || 'unknown-host';
  }
}
