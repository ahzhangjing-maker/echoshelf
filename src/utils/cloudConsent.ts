/**
 * Explicit first-use consent for sending book text / notes to external cloud services
 * (cloud LLM APIs, third-party cloud TTS, and the desktop built-in Microsoft Edge neural TTS).
 * Consent is remembered per service id in localStorage.
 */

const CONSENT_STORAGE_KEY = 'echoshelf_cloud_consent_v1';

export interface CloudConsentRequest {
  serviceId: string;
  serviceLabel: string;
  host: string;
  dataSummary: string;
}

function readConsents(): Record<string, number> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object') return parsed as Record<string, number>;
  } catch {
    // ignore corrupted consent store
  }
  return {};
}

export function hasCloudConsent(serviceId: string): boolean {
  return Boolean(readConsents()[serviceId]);
}

export function grantCloudConsent(serviceId: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const all = readConsents();
    all[serviceId] = Date.now();
    localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore quota errors
  }
}

export function revokeAllCloudConsents(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(CONSENT_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Throws when the user has not yet consented to sending data to this cloud service and
 * either declines the confirmation prompt or no confirmation UI is available.
 */
export function ensureCloudConsent(req: CloudConsentRequest): void {
  if (hasCloudConsent(req.serviceId)) return;

  // Non-browser contexts (SSR/tests) have no confirmation UI and no real network egress here.
  if (typeof window === 'undefined' || typeof window.confirm !== 'function') return;

  const message = [
    `即将向外部云端服务「${req.serviceLabel}」(${req.host}) 发送数据：`,
    `· ${req.dataSummary}`,
    '',
    'EchoShelf 默认本地优先。是否允许本次及今后的外发？点击“取消”将不发送任何数据。',
  ].join('\n');

  const accepted = window.confirm(message);
  if (!accepted) {
    throw new Error(`已取消向云端服务「${req.serviceLabel}」发送数据，未发送任何内容。`);
  }
  grantCloudConsent(req.serviceId);
}
