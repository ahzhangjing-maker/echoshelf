import type { WebDAVConfig } from '../types/book';
import {
  type EchoShelfBackupPayload,
  parseLibraryBackup,
} from '../storage/libraryStore';
import { nativeFetch } from '../utils/nativeFetch';

/**
 * Build a clean full WebDAV file URL from endpointUrl + remotePath.
 */
export function buildWebDavFileUrl(endpointUrl: string, remotePath: string): string {
  const base = endpointUrl.trim().replace(/\/+$/, '');
  const path = remotePath.trim().startsWith('/')
    ? remotePath.trim()
    : `/${remotePath.trim() || 'echoshelf-sync.json'}`;
  if (!base) throw new Error('请先填写 WebDAV 服务器地址（如坚果云、Nextcloud 或 Alist）');
  return `${base}${path}`;
}

function buildAuthHeaders(config: WebDAVConfig): Record<string, string> {
  const headers: Record<string, string> = {};
  if (config.username || config.password) {
    const raw = `${config.username}:${config.password}`;
    const bytes = new TextEncoder().encode(raw);
    let bin = '';
    bytes.forEach((b) => (bin += String.fromCharCode(b)));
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
    const headers = buildAuthHeaders(config);
    const res = await nativeFetch(base, {
      method: 'PROPFIND',
      headers: { ...headers, Depth: '0' },
    }).catch(() => nativeFetch(base, { method: 'HEAD', headers }));

    if (res.status === 401 || res.status === 403) {
      return { ok: false, message: `鉴权失败（HTTP ${res.status}），请核对用户名与应用专用密码。` };
    }
    if (res.ok || res.status === 207 || res.status === 405) {
      return { ok: true, message: `WebDAV 连接成功（HTTP ${res.status}），可进行手动备份与恢复。` };
    }
    return { ok: false, message: `WebDAV 响应异常（HTTP ${res.status}）。` };
  } catch {
    return {
      ok: false,
      message:
        '无法连接到 WebDAV 服务。在网页端使用时，WebDAV 服务器需允许 CORS 跨域（或使用自建 Alist / Nextcloud / 桌面客户端）。',
    };
  }
}

export async function uploadBackupToWebDav(
  config: WebDAVConfig,
  payload: EchoShelfBackupPayload
): Promise<void> {
  const url = buildWebDavFileUrl(config.endpointUrl, config.remotePath);
  const headers = {
    ...buildAuthHeaders(config),
    'Content-Type': 'application/json; charset=utf-8',
  };
  const res = await nativeFetch(url, {
    method: 'PUT',
    headers,
    body: JSON.stringify(payload, null, 2),
  });
  if (!res.ok) {
    throw new Error(`上传至 WebDAV 失败（HTTP ${res.status}），请检查目录是否存在及写权限。`);
  }
}

export async function downloadBackupFromWebDav(
  config: WebDAVConfig
): Promise<EchoShelfBackupPayload> {
  const url = buildWebDavFileUrl(config.endpointUrl, config.remotePath);
  const headers = buildAuthHeaders(config);
  const res = await nativeFetch(url, { method: 'GET', headers });
  if (res.status === 404) {
    throw new Error('远端尚未找到同步文件，请先点击「上传同步快照」。');
  }
  if (!res.ok) {
    throw new Error(`从 WebDAV 拉取失败（HTTP ${res.status}）。`);
  }
  const text = await res.text();
  return parseLibraryBackup(text);
}
