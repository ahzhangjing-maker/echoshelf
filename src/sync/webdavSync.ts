import type { WebDAVConfig } from '../types/book';
import {
  type EchoShelfBackupPayload,
  parseLibraryBackup,
} from '../storage/libraryStore';
import {
  detectWebDavSyncConflicts,
  mergeWebDavBackups,
  type WebDavConflictSummary,
} from '../context/backupHelpers';
import { nativeFetch } from '../utils/nativeFetch';

export function isPrivateNetworkHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h === '::1' || h.endsWith('.local')) return true;
  const v4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!v4) return false;
  const a = Number(v4[1]);
  const b = Number(v4[2]);
  if (a === 127 || a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 169 && b === 254) return true;
  return false;
}

/**
 * Reject plaintext `http://` WebDAV endpoints on public hosts: Basic Auth credentials would be
 * sent in clear text. Only localhost / LAN / .local hosts may use http://.
 */
export function assertWebDavUrlAllowed(endpointUrl: string): void {
  const trimmed = endpointUrl.trim();
  if (!trimmed) {
    throw new Error('请先填写 WebDAV 服务器地址（如坚果云、Nextcloud 或 Alist）');
  }
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error('WebDAV 服务器地址格式无效，请填写以 http(s):// 开头的完整地址。');
  }
  if (url.protocol === 'https:') return;
  if (url.protocol === 'http:') {
    if (isPrivateNetworkHost(url.hostname)) return;
    throw new Error(
      '出于凭据安全考虑，公网 WebDAV 地址必须使用 HTTPS；仅本机或局域网地址允许 http:// 明文连接。'
    );
  }
  throw new Error('WebDAV 仅支持 https:// 或本机/局域网的 http:// 地址。');
}

/**
 * Build a clean full WebDAV file URL from endpointUrl + remotePath.
 */
export function buildWebDavFileUrl(endpointUrl: string, remotePath: string): string {
  assertWebDavUrlAllowed(endpointUrl);
  const base = endpointUrl.trim().replace(/\/+$/, '');
  // Normalize: strip trailing slashes and directory-only forms (e.g. `'/'`
  // or `'/sync/'`) so the URL always points at a concrete file, never a dir.
  const trimmed = remotePath.trim().replace(/^\/+/, '');
  const normalized = trimmed.replace(/\/+$/, '');
  const path = normalized ? `/${normalized}` : '/echoshelf-sync.json';
  return `${base}${path}`;
}

const UTF8_ENCODER = new TextEncoder();

function buildAuthHeaders(config: WebDAVConfig): Record<string, string> {
  const headers: Record<string, string> = {};
  if (config.username || config.password) {
    const raw = `${config.username}:${config.password}`;
    const bytes = UTF8_ENCODER.encode(raw);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    headers.Authorization = `Basic ${btoa(bin)}`;
  }
  return headers;
}

export async function testWebDavConnection(config: WebDAVConfig): Promise<{
  ok: boolean;
  message: string;
}> {
  const base = config.endpointUrl.trim().replace(/\/+$/, '');
  if (!base) {
    return { ok: false, message: '请先填写 WebDAV 服务器地址。' };
  }
  try {
    assertWebDavUrlAllowed(base);
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'WebDAV 服务器地址无效。',
    };
  }
  const headers = buildAuthHeaders(config);

  // Validate/normalize the target file path first: `remotePath` must resolve to
  // a concrete file URL (never a directory URL like `/`).
  const fileUrl = buildWebDavFileUrl(config.endpointUrl, config.remotePath);

  const probe = async (
    method: 'PROPFIND' | 'HEAD' | 'OPTIONS'
  ): Promise<Response | null> => {
    try {
      return await nativeFetch(base, {
        method,
        headers: method === 'PROPFIND' ? { ...headers, Depth: '0' } : headers,
      });
    } catch {
      return null;
    }
  };

  let res = await probe('PROPFIND');
  // HTTP 405 (Method Not Allowed) is NOT success by itself: explicitly fall
  // back to HEAD, then OPTIONS, and judge the connection by that response.
  let viaFallback = false;
  if (!res || res.status === 405) {
    res = await probe('HEAD');
    viaFallback = Boolean(res);
    if (!res || res.status === 405) {
      res = await probe('OPTIONS');
      viaFallback = Boolean(res);
    }
  }

  if (!res) {
    return {
      ok: false,
      message:
        '无法连接到 WebDAV 服务。在网页端使用时，WebDAV 服务器需允许 CORS 跨域（或使用自建 Alist / Nextcloud / 桌面客户端）。',
    };
  }

  if (res.status === 401 || res.status === 403) {
    return { ok: false, message: `鉴权失败（HTTP ${res.status}），请核对用户名与应用专用密码。` };
  }
  if (res.status === 207 || (res.status >= 200 && res.status < 300)) {
    const note = viaFallback ? '，服务器不支持 PROPFIND，已通过备用探测确认' : '';
    return {
      ok: true,
      message: `WebDAV 连接成功（HTTP ${res.status}${note}），同步文件：${fileUrl}`,
    };
  }
  return {
    ok: false,
    message: `WebDAV 响应异常（HTTP ${res.status}），请确认地址为 WebDAV 根目录且同步文件路径有效：${fileUrl}`,
  };
}

export async function uploadBackupToWebDav(
  config: WebDAVConfig,
  payload: EchoShelfBackupPayload,
  options?: { keepalive?: boolean; forceOverwrite?: boolean }
): Promise<{
  merged: boolean;
  synced: boolean;
  mergedPayload: EchoShelfBackupPayload;
  conflictSummary?: WebDavConflictSummary;
}> {
  const url = buildWebDavFileUrl(config.endpointUrl, config.remotePath);
  const headers = {
    ...buildAuthHeaders(config),
    'Content-Type': 'application/json; charset=utf-8',
  };

  // 1) Pull the remote snapshot (if any) and capture its ETag for a conditional PUT.
  //    A blind overwrite here is avoided unless the user explicitly requested forceOverwrite.
  let remote: EchoShelfBackupPayload | null = null;
  let etag: string | undefined;
  let remoteExists = false;
  const normEtag = (v: string | null): string | undefined => {
    if (!v) return undefined;
    return v.startsWith('W/') ? v.slice(2) : v;
  };
  if (!options?.forceOverwrite) {
    const getRes = await nativeFetch(url, { method: 'GET', headers }).catch(() => null);
    if (getRes && getRes.ok) {
      remoteExists = true;
      etag = normEtag(getRes.headers.get('etag'));
      try {
        remote = parseLibraryBackup(await getRes.text());
      } catch {
        remote = null; // corrupt remote -> fall back to plain push of ours
      }
    }
  }

  // 2) Field-level merge so a stale device never wipes newer remote progress / notes / playlists.
  let outgoing = payload;
  let merged = false;
  let conflictSummary: WebDavConflictSummary | undefined;
  if (!options?.forceOverwrite && remoteExists && remote) {
    conflictSummary = detectWebDavSyncConflicts(payload, remote);
    outgoing = mergeWebDavBackups(payload, remote);
    merged = true;
  }

  // 3) Conditional PUT (If-Match). If the server rejects with 412, refetch + re-merge + retry once.
  // Serialize once per payload version and reuse across conditional/fallback PUT attempts.
  let body = JSON.stringify(outgoing, null, 2);
  const putOnce = async (ifMatch?: string) => {
    try {
      // Browsers cap keepalive request bodies at ~64KB; only use it when the payload fits.
      const useKeepalive = Boolean(options?.keepalive) && body.length < 60_000;
      return await nativeFetch(url, {
        method: 'PUT',
        headers: ifMatch ? { ...headers, 'If-Match': ifMatch } : headers,
        body,
        keepalive: useKeepalive,
      });
    } catch {
      return null;
    }
  };

  let putRes = (await putOnce(etag)) ?? (await putOnce(undefined));
  if (putRes && putRes.status === 412) {
    const reGet = await nativeFetch(url, { method: 'GET', headers }).catch(() => null);
    if (reGet && reGet.ok) {
      let reRemote: EchoShelfBackupPayload | null = null;
      try {
        reRemote = parseLibraryBackup(await reGet.text());
      } catch {
        reRemote = null;
      }
      if (reRemote) {
        outgoing = mergeWebDavBackups(payload, reRemote);
        body = JSON.stringify(outgoing, null, 2);
      }
      etag = normEtag(reGet.headers.get('etag')) ?? etag;
      putRes = (await putOnce(etag)) ?? (await putOnce(undefined));
    }
  }

  if (!putRes || !putRes.ok) {
    if (putRes && (putRes.status === 401 || putRes.status === 403)) {
      throw new Error(
        `WebDAV 鉴权失败（HTTP ${putRes.status}），请核对用户名与应用专用密码。`
      );
    }
    throw new Error(
      `上传至 WebDAV 失败（HTTP ${putRes?.status ?? 'network'}），请检查目录是否存在及写权限。`
    );
  }
  return { merged, synced: true, mergedPayload: outgoing, conflictSummary };
}

export async function downloadBackupFromWebDav(
  config: WebDAVConfig
): Promise<EchoShelfBackupPayload> {
  const url = buildWebDavFileUrl(config.endpointUrl, config.remotePath);
  const headers = buildAuthHeaders(config);
  const res = await nativeFetch(url, { method: 'GET', headers });
  if (res.status === 404) {
    throw new Error('远端尚未找到同步文件，请先点击「立即智能同步」或「推送覆盖云端」。');
  }
  if (!res.ok) {
    throw new Error(`从 WebDAV 拉取失败（HTTP ${res.status}）。`);
  }
  const text = await res.text();
  return parseLibraryBackup(text);
}

export interface WebDavSyncDiffPreview {
  remoteExists: boolean;
  remoteExportedAt?: string;
  localBooksCount: number;
  remoteBooksCount: number;
  localNotesCount: number;
  remoteNotesCount: number;
  localOnlyBooks: number;
  remoteOnlyBooks: number;
  sharedBooks: number;
  conflictSummary?: WebDavConflictSummary;
}

/**
 * Non-destructive preview before running WebDAV smart sync:
 * fetches the remote snapshot (if any) and compares books, notes, and reading-progress conflicts
 * without uploading or modifying either local or remote state.
 */
export async function previewWebDavSyncDiff(
  config: WebDAVConfig,
  localPayload: EchoShelfBackupPayload
): Promise<WebDavSyncDiffPreview> {
  const url = buildWebDavFileUrl(config.endpointUrl, config.remotePath);
  const headers = buildAuthHeaders(config);
  const res = await nativeFetch(url, { method: 'GET', headers });

  if (res.status === 404) {
    return {
      remoteExists: false,
      localBooksCount: localPayload.books.length,
      remoteBooksCount: 0,
      localNotesCount: localPayload.notes.length,
      remoteNotesCount: 0,
      localOnlyBooks: localPayload.books.length,
      remoteOnlyBooks: 0,
      sharedBooks: 0,
    };
  }
  if (res.status === 401 || res.status === 403) {
    throw new Error(`WebDAV 鉴权失败（HTTP ${res.status}），请核对用户名与应用专用密码。`);
  }
  if (!res.ok) {
    throw new Error(`拉取远端差异失败（HTTP ${res.status}）。`);
  }

  const remote = parseLibraryBackup(await res.text());
  const localIds = new Set(localPayload.books.map((b) => b.id));
  const remoteIds = new Set(remote.books.map((b) => b.id));

  let sharedBooks = 0;
  for (const id of localIds) {
    if (remoteIds.has(id)) sharedBooks += 1;
  }

  return {
    remoteExists: true,
    remoteExportedAt: remote.exportedAt,
    localBooksCount: localPayload.books.length,
    remoteBooksCount: remote.books.length,
    localNotesCount: localPayload.notes.length,
    remoteNotesCount: remote.notes.length,
    localOnlyBooks: localIds.size - sharedBooks,
    remoteOnlyBooks: remoteIds.size - sharedBooks,
    sharedBooks,
    conflictSummary: detectWebDavSyncConflicts(localPayload, remote),
  };
}
