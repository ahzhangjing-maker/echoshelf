import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import pkg from '../../package.json';
import { nativeFetch } from './nativeFetch';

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
/** AltStore / SideStore source feed for the side-loaded iOS build. */
export const ALTSTORE_SOURCE_URL = `https://ahzhangjing-maker.github.io/echoshelf/altstore-source.json`;
export const IGNORED_UPDATE_VERSION_KEY = 'echoshelf_ignored_update_version_v1';
const UPDATE_CHECK_DEBOUNCE_MS = 30_000;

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
  /** Optional SHA-256 (lowercase hex) of the Android APK from the GitHub release asset digest */
  directDownloadSha256?: string;
  /** True when native in-app download + install/relaunch is supported directly */
  canAutoInstall: boolean;
  /** True only when the PWA Service Worker has actually staged a new build */
  pwaReady?: boolean;
  /** True when the user chose to ignore notifications for this exact latestVersion */
  ignored?: boolean;
  /** Internal handle for Tauri native updater object */
  _tauriUpdate?: unknown;
}

interface AndroidAppUpdaterPlugin {
  downloadAndInstall(options: {
    url: string;
    version: string;
    sha256?: string;
  }): Promise<{ startedInstall: boolean }>;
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

interface ParsedSemver {
  core: [number, number, number];
  prerelease: string[];
}

function parseSemver(raw: string): ParsedSemver {
  const cleaned = raw.trim().replace(/^v/i, '').split('+')[0];
  const dash = cleaned.indexOf('-');
  const corePart = dash >= 0 ? cleaned.slice(0, dash) : cleaned;
  const prePart = dash >= 0 ? cleaned.slice(dash + 1) : '';
  const nums = corePart.split('.').map((n) => parseInt(n, 10) || 0);
  return {
    core: [nums[0] ?? 0, nums[1] ?? 0, nums[2] ?? 0],
    prerelease: prePart ? prePart.split('.').filter(Boolean) : [],
  };
}

/**
 * Compare two semver strings (ignoring leading 'v', honoring prerelease precedence).
 * Returns 1 if a > b, -1 if a < b, 0 if equal.
 * E.g. 2.5.0 > 2.5.0-rc.1 > 2.5.0-beta.1.
 */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  for (let i = 0; i < 3; i++) {
    if (pa.core[i] > pb.core[i]) return 1;
    if (pa.core[i] < pb.core[i]) return -1;
  }
  const aPre = pa.prerelease;
  const bPre = pb.prerelease;
  if (aPre.length === 0 && bPre.length === 0) return 0;
  // A stable release always outranks a prerelease of the same core version
  if (aPre.length === 0) return 1;
  if (bPre.length === 0) return -1;

  const len = Math.max(aPre.length, bPre.length);
  for (let i = 0; i < len; i++) {
    const xa = aPre[i];
    const xb = bPre[i];
    if (xa === undefined) return -1;
    if (xb === undefined) return 1;
    if (xa === xb) continue;
    const na = /^\d+$/.test(xa) ? Number(xa) : NaN;
    const nb = /^\d+$/.test(xb) ? Number(xb) : NaN;
    const aNumeric = Number.isFinite(na);
    const bNumeric = Number.isFinite(nb);
    if (aNumeric && bNumeric) return na > nb ? 1 : -1;
    if (aNumeric !== bNumeric) return aNumeric ? -1 : 1; // numeric identifiers < alphanumeric
    return xa > xb ? 1 : -1;
  }
  return 0;
}

interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
  size: number;
  /** GitHub release asset digest, e.g. "sha256:<64 hex>" */
  digest?: string;
}

/** Extract a lowercase SHA-256 hex digest from a GitHub asset `digest` field. */
export function parseSha256Digest(digest: string | undefined): string | undefined {
  if (!digest) return undefined;
  const match = /^sha256:([a-f0-9]{64})$/i.exec(digest.trim());
  return match ? match[1].toLowerCase() : undefined;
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
  const timeout = globalThis.setTimeout(() => controller.abort(), 10000);
  try {
    const res = await nativeFetch(GITHUB_LATEST_API, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
      timeoutMs: 10000,
    });
    if (!res.ok) {
      throw new Error(`无法连接 GitHub Releases（HTTP ${res.status}）`);
    }
    return (await res.json()) as GitHubReleaseResponse;
  } finally {
    globalThis.clearTimeout(timeout);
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
    const timeout = globalThis.setTimeout(() => controller.abort(), 6000);
    try {
      const res = await nativeFetch(STATIC_LATEST_JSON_URL, {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: controller.signal,
        timeoutMs: 6000,
      });
      if (!res.ok) return null;
      const data: unknown = await res.json();
      return isValidStaticManifest(data) ? data : null;
    } finally {
      globalThis.clearTimeout(timeout);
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
    pwaReady,
    canAutoInstall:
      (channel === 'capacitor-android' && Boolean(apkUrl)) ||
      (channel === 'web-pwa' && pwaReady),
  };
}

function normalizeVersion(version: string): string {
  return version.trim().replace(/^v/i, '');
}

/** Read the version the user asked to ignore, or null when none is stored. */
export function getIgnoredUpdateVersion(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(IGNORED_UPDATE_VERSION_KEY);
    return raw ? normalizeVersion(raw) : null;
  } catch {
    return null;
  }
}

/** Persist (or clear) the ignored update version. */
export function setIgnoredUpdateVersion(version: string | null): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (!version) {
      localStorage.removeItem(IGNORED_UPDATE_VERSION_KEY);
    } else {
      localStorage.setItem(IGNORED_UPDATE_VERSION_KEY, normalizeVersion(version));
    }
  } catch {
    // ignore storage errors (private mode / quota)
  }
}

export function isUpdateVersionIgnored(version: string | null | undefined): boolean {
  if (!version) return false;
  return getIgnoredUpdateVersion() === normalizeVersion(version);
}

let cachedUpdateCheck: { info: AvailableUpdateInfo; checkedAt: number } | null = null;
let inflightUpdateCheck: Promise<AvailableUpdateInfo> | null = null;

/** Clear the in-memory debounce cache (mainly for tests / explicit refresh flows). */
export function resetUpdateCheckCache(): void {
  cachedUpdateCheck = null;
  inflightUpdateCheck = null;
}

export interface CheckForAppUpdateOptions {
  /** Bypass the debounce cache and hit the network again. */
  force?: boolean;
  /** Custom debounce window; defaults to 30s. */
  maxAgeMs?: number;
}

/**
 * Lightweight update check shared by startup, Settings and About.
 * Concurrent calls share one in-flight request, and repeated calls within the
 * debounce window reuse the cached result unless `force` is set.
 * The result carries `ignored` so UIs can suppress notifications for a version
 * the user explicitly dismissed.
 */
export async function checkForAppUpdate(
  options?: CheckForAppUpdateOptions
): Promise<AvailableUpdateInfo> {
  const force = options?.force === true;
  const maxAgeMs = options?.maxAgeMs ?? UPDATE_CHECK_DEBOUNCE_MS;
  if (!force && cachedUpdateCheck && Date.now() - cachedUpdateCheck.checkedAt < maxAgeMs) {
    return {
      ...cachedUpdateCheck.info,
      ignored: isUpdateVersionIgnored(cachedUpdateCheck.info.latestVersion),
    };
  }
  if (inflightUpdateCheck) {
    const shared = await inflightUpdateCheck;
    return {
      ...shared,
      ignored: isUpdateVersionIgnored(shared.latestVersion),
    };
  }
  const promise = performUpdateCheck();
  inflightUpdateCheck = promise;
  try {
    const info = await promise;
    cachedUpdateCheck = { info, checkedAt: Date.now() };
    return { ...info, ignored: isUpdateVersionIgnored(info.latestVersion) };
  } finally {
    if (inflightUpdateCheck === promise) inflightUpdateCheck = null;
  }
}

async function performUpdateCheck(): Promise<AvailableUpdateInfo> {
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
  const apkAsset = assets.find((a) => a.name.endsWith('.apk'));
  const apkUrl = apkAsset?.browser_download_url;
  const apkSha256 = parseSha256Digest(apkAsset?.digest);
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
    directDownloadSha256: apkSha256,
    pwaReady,
    canAutoInstall:
      (channel === 'capacitor-android' && Boolean(apkUrl)) ||
      (channel === 'web-pwa' && pwaReady),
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
        sha256: info.directDownloadSha256,
      });
      onProgress({ percent: 100, downloadedBytes: 0, totalBytes: 0, stage: 'installing' });
    } finally {
      await handle.remove();
    }
    return;
  }

  // Path 3: Web / PWA instant hot-reload — only when a new SW build is actually staged
  if (info.channel === 'web-pwa') {
    if (!info.pwaReady) {
      throw new Error('新版本正在部署中，请稍后再试一键更新（避免重复刷新）。');
    }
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

  // Fallback: open direct installer URL or GitHub Release page (HTTPS only)
  const targetUrl = info.directDownloadUrl || info.releaseUrl;
  if (!/^https:\/\//i.test(targetUrl)) {
    throw new Error('更新下载链接必须使用安全的 https:// 协议，已阻止打开。');
  }
  if (info.channel === 'tauri-desktop') {
    const { openUrl } = await import('@tauri-apps/plugin-opener');
    await openUrl(targetUrl);
  } else {
    window.open(targetUrl, '_blank', 'noopener,noreferrer');
  }
}
