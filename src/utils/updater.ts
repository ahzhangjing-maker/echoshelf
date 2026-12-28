import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import pkg from '../../package.json';

export const APP_VERSION: string = pkg.version;
export const GITHUB_REPO = 'ahzhangjing-maker/echoshelf';
export const RELEASES_LATEST_URL = `https://github.com/${GITHUB_REPO}/releases/latest`;
const GITHUB_LATEST_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
/**
 * Static manifest published with the GitHub Pages PWA. Reading this first
 * avoids the unauthenticated GitHub REST API rate limit (60 req/h per IP),
 * which frequently 403s on shared networks.
 */
export const STATIC_LATEST_JSON_URL = `https://ahzhangjing-maker.github.io/echoshelf/latest.json`;

export type ClientChannel = 'tauri-desktop' | 'capacitor-android' | 'capacitor-ios' | 'web-pwa';

export interface UpdateProgress {
  percent: number; // 0..100 or -1 if indeterminate
  downloadedBytes: number;
  totalBytes: number;
  stage: 'downloading' | 'installing' | 'restarting';
}

export interface AvailableUpdateInfo {
  channel: ClientChannel;
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseUrl: string;
  notes: string;
  publishedAt?: string;
  directDownloadUrl?: string;
  /** True when native in-app download + install/relaunch is supported directly */
  canAutoInstall: boolean;
  /** Internal handle for Tauri native updater object */
  _tauriUpdate?: unknown;
}

interface AndroidAppUpdaterPlugin {
  downloadAndInstall(options: { url: string; version: string }): Promise<{ startedInstall: boolean }>;
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (data: { percent: number; downloadedBytes: number; totalBytes: number }) => void
  ): Promise<PluginListenerHandle>;
}

const AndroidAppUpdater = registerPlugin<AndroidAppUpdaterPlugin>('AppUpdater');

export function detectClientChannel(): ClientChannel {
  if (typeof window !== 'undefined' && ('__TAURI_INTERNALS__' in window || '__TAURI__' in window)) {
    return 'tauri-desktop';
  }
  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
    return 'capacitor-android';
  }
  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios') {
    return 'capacitor-ios';
  }
  return 'web-pwa';
}

/**
 * Compare two semver strings (ignoring leading 'v').
 * Returns 1 if a > b, -1 if a < b, 0 if equal.
 */
export function compareSemver(a: string, b: string): number {
  const parse = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const na = pa[i] ?? 0;
    const nb = pb[i] ?? 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  return 0;
}

interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
  size: number;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  html_url?: string;
  body?: string;
  published_at?: string;
  assets?: GitHubReleaseAsset[];
}

function pickBestAssetForCurrentOs(assets: GitHubReleaseAsset[]): string | undefined {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent.toLowerCase() : '';
  if (ua.includes('android')) {
    return assets.find((a) => a.name.endsWith('.apk'))?.browser_download_url;
  }
  if (ua.includes('iphone') || ua.includes('ipad')) {
    return assets.find((a) => a.name.endsWith('.ipa'))?.browser_download_url;
  }
  if (ua.includes('win')) {
    return (
      assets.find((a) => a.name.endsWith('-setup.exe'))?.browser_download_url ||
      assets.find((a) => a.name.endsWith('.exe'))?.browser_download_url ||
      assets.find((a) => a.name.endsWith('.msi'))?.browser_download_url
    );
  }
  if (ua.includes('mac')) {
    return assets.find((a) => a.name.endsWith('.dmg'))?.browser_download_url;
  }
  if (ua.includes('linux')) {
    return (
      assets.find((a) => a.name.endsWith('.AppImage'))?.browser_download_url ||
      assets.find((a) => a.name.endsWith('.deb'))?.browser_download_url
    );
  }
  return undefined;
}

async function fetchGitHubLatestRelease(): Promise<GitHubReleaseResponse> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(GITHUB_LATEST_API, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`无法连接 GitHub Releases（HTTP ${res.status}）`);
    }
    return (await res.json()) as GitHubReleaseResponse;
  } finally {
    window.clearTimeout(timeout);
  }
}

/** Static manifest shape written to dist/latest.json by the Pages workflow. */
export interface StaticLatestManifest {
  version?: string;
  notes?: string;
  publishedAt?: string;
  releaseUrl?: string;
  apkUrl?: string;
  ipaUrl?: string;
}

export function isValidStaticManifest(
  data: unknown
): data is StaticLatestManifest & { version: string } {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  const m = data as StaticLatestManifest;
  return typeof m.version === 'string' && /^v?\d+\.\d+\.\d+/.test(m.version.trim());
}

async function fetchStaticLatestManifest(): Promise<(StaticLatestManifest & { version: string }) | null> {
  try {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 6000);
    try {
      const res = await fetch(STATIC_LATEST_JSON_URL, {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!res.ok) return null;
      const data: unknown = await res.json();
      return isValidStaticManifest(data) ? data : null;
    } finally {
      window.clearTimeout(timeout);
    }
  } catch {
    return null;
  }
}

export function buildUpdateInfoFromStaticManifest(
  manifest: StaticLatestManifest,
  channel: ClientChannel,
  pwaReady: boolean
): AvailableUpdateInfo {
  const latestVersion = (manifest.version || APP_VERSION).replace(/^v/i, '');
  const apkUrl =
    typeof manifest.apkUrl === 'string' && manifest.apkUrl ? manifest.apkUrl : undefined;
  const ipaUrl =
    typeof manifest.ipaUrl === 'string' && manifest.ipaUrl ? manifest.ipaUrl : undefined;
  const directDownloadUrl =
    channel === 'capacitor-android' ? apkUrl : channel === 'capacitor-ios' ? ipaUrl : undefined;
  return {
    channel,
    currentVersion: APP_VERSION,
    latestVersion,
    hasUpdate: compareSemver(latestVersion, APP_VERSION) > 0 || pwaReady,
    releaseUrl: manifest.releaseUrl || RELEASES_LATEST_URL,
    notes: manifest.notes || '',
    publishedAt: manifest.publishedAt,
    directDownloadUrl,
    canAutoInstall:
      (channel === 'capacitor-android' && Boolean(apkUrl)) || channel === 'web-pwa',
  };
}

export async function checkForAppUpdate(): Promise<AvailableUpdateInfo> {
  const channel = detectClientChannel();

  // 1. Desktop (Tauri): prefer signed native updater endpoint first
  if (channel === 'tauri-desktop') {
    try {
      const { check } = await import('@tauri-apps/plugin-updater');
      const update = await check();
      if (update && compareSemver(update.version, APP_VERSION) > 0) {
        return {
          channel,
          currentVersion: APP_VERSION,
          latestVersion: update.version.replace(/^v/i, ''),
          hasUpdate: true,
          releaseUrl: RELEASES_LATEST_URL,
          notes: update.body || '包含功能升级与体验优化，点击下方按钮即可在软件内自动下载并重启更新。',
          publishedAt: update.date,
          canAutoInstall: true,
          _tauriUpdate: update,
        };
      }
      // If Tauri updater says up-to-date, also return clean no-update result
      return {
        channel,
        currentVersion: APP_VERSION,
        latestVersion: APP_VERSION,
        hasUpdate: false,
        releaseUrl: RELEASES_LATEST_URL,
        notes: '',
        canAutoInstall: true,
      };
    } catch {
      // Fallback to GitHub Releases API so user still gets notified even if latest.json isn't ready
    }
  }

  // 2. Android / iOS / Web PWA (or Tauri fallback): prefer the statically
  // hosted latest.json (no GitHub REST API rate limit); only fall back to the
  // GitHub Releases API when the static manifest is unavailable/invalid.
  const win = typeof window !== 'undefined'
    ? (window as Window & { __echoShelfPwaUpdateReady?: boolean })
    : undefined;
  const pwaReady = channel === 'web-pwa' && Boolean(win?.__echoShelfPwaUpdateReady);

  const staticManifest = await fetchStaticLatestManifest();
  if (staticManifest) {
    return buildUpdateInfoFromStaticManifest(staticManifest, channel, pwaReady);
  }

  const rel = await fetchGitHubLatestRelease();
  const latestVersion = (rel.tag_name || APP_VERSION).replace(/^v/i, '');
  const semverNewer = compareSemver(latestVersion, APP_VERSION) > 0;
  const assets = rel.assets ?? [];
  const apkUrl = assets.find((a) => a.name.endsWith('.apk'))?.browser_download_url;
  const ipaUrl = assets.find((a) => a.name.endsWith('.ipa'))?.browser_download_url;
  const bestAsset =
    channel === 'capacitor-android'
      ? apkUrl
      : channel === 'capacitor-ios'
        ? ipaUrl
        : pickBestAssetForCurrentOs(assets);

  return {
    channel,
    currentVersion: APP_VERSION,
    latestVersion,
    hasUpdate: semverNewer || pwaReady,
    releaseUrl: rel.html_url || RELEASES_LATEST_URL,
    notes: rel.body || '',
    publishedAt: rel.published_at,
    directDownloadUrl: bestAsset,
    canAutoInstall:
      (channel === 'capacitor-android' && Boolean(apkUrl)) ||
      channel === 'web-pwa',
  };
}

export async function installAppUpdate(
  info: AvailableUpdateInfo,
  onProgress: (p: UpdateProgress) => void
): Promise<void> {
  // Path 1: Tauri desktop native silent download + verify + install + relaunch
  if (info.channel === 'tauri-desktop' && info._tauriUpdate) {
    type TauriUpdateObj = {
      downloadAndInstall: (
        cb: (event: {
          event: 'Started' | 'Progress' | 'Finished';
          data: { contentLength?: number; chunkLength?: number };
        }) => void
      ) => Promise<void>;
    };
    const update = info._tauriUpdate as TauriUpdateObj;
    let totalBytes = 0;
    let downloadedBytes = 0;

    onProgress({ percent: 0, downloadedBytes: 0, totalBytes: 0, stage: 'downloading' });
    await update.downloadAndInstall((event) => {
      if (event.event === 'Started') {
        totalBytes = event.data.contentLength ?? 0;
        onProgress({ percent: 0, downloadedBytes: 0, totalBytes, stage: 'downloading' });
      } else if (event.event === 'Progress') {
        downloadedBytes += event.data.chunkLength ?? 0;
        const percent =
          totalBytes > 0 ? Math.min(99, Math.round((downloadedBytes / totalBytes) * 100)) : -1;
        onProgress({ percent, downloadedBytes, totalBytes, stage: 'downloading' });
      } else if (event.event === 'Finished') {
        onProgress({ percent: 100, downloadedBytes: totalBytes, totalBytes, stage: 'installing' });
      }
    });

    onProgress({ percent: 100, downloadedBytes: totalBytes, totalBytes, stage: 'restarting' });
    const { relaunch } = await import('@tauri-apps/plugin-process');
    await relaunch();
    return;
  }

  // Path 2: Android native APK download with progress bar -> system package installer
  if (info.channel === 'capacitor-android' && info.directDownloadUrl) {
    onProgress({ percent: 0, downloadedBytes: 0, totalBytes: 0, stage: 'downloading' });
    const handle = await AndroidAppUpdater.addListener('downloadProgress', (data) => {
      onProgress({
        percent: data.percent,
        downloadedBytes: data.downloadedBytes,
        totalBytes: data.totalBytes,
        stage: data.percent >= 100 ? 'installing' : 'downloading',
      });
    });
    try {
      await AndroidAppUpdater.downloadAndInstall({
        url: info.directDownloadUrl,
        version: info.latestVersion,
      });
      onProgress({ percent: 100, downloadedBytes: 0, totalBytes: 0, stage: 'installing' });
    } finally {
      await handle.remove();
    }
    return;
  }

  // Path 3: Web / PWA instant hot-reload
  if (info.channel === 'web-pwa') {
    onProgress({ percent: 100, downloadedBytes: 0, totalBytes: 0, stage: 'restarting' });
    const win = window as Window & { __echoShelfApplyPwaUpdate?: () => Promise<void> };
    if (win.__echoShelfApplyPwaUpdate) {
      await win.__echoShelfApplyPwaUpdate();
    }
    // Clear browser cache storage if Service Worker didn't trigger reload yet
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.update().catch(() => {})));
    }
    window.location.reload();
    return;
  }

  // Fallback: open direct installer URL or GitHub Release page
  const targetUrl = info.directDownloadUrl || info.releaseUrl;
  if (info.channel === 'tauri-desktop') {
    const { openUrl } = await import('@tauri-apps/plugin-opener');
    await openUrl(targetUrl);
  } else {
    window.open(targetUrl, '_blank', 'noopener,noreferrer');
  }
}
