/**
 * Guarded JSZip loader for untrusted EPUB / DOCX / audiobook ZIP archives.
 * Enforces path-traversal rejection plus per-entry and total uncompressed-size budgets
 * before and after extraction to mitigate Zip Bomb memory exhaustion.
 */

export interface SafeZipLimits {
  maxEntryBytes?: number;
  maxTotalBytes?: number;
  maxEntries?: number;
}

export interface SafeZipReader {
  zip: import('jszip');
  file(path: string): import('jszip').JSZipObject | null;
  readText(path: string): Promise<string>;
  readArrayBuffer(path: string): Promise<ArrayBuffer>;
  readUint8Array(path: string): Promise<Uint8Array>;
}

const DEFAULT_LIMITS: Required<SafeZipLimits> = {
  maxEntryBytes: 10 * 1024 * 1024,
  maxTotalBytes: 60 * 1024 * 1024,
  maxEntries: 2000,
};

const UTF8_DECODER = new TextDecoder('utf-8');

interface ZipInternalData {
  uncompressedSize?: number;
}

function declaredSize(entry: import('jszip').JSZipObject): number {
  const internal = (entry as unknown as { _data?: ZipInternalData })._data;
  return typeof internal?.uncompressedSize === 'number' ? internal.uncompressedSize : 0;
}

function formatLimitMb(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return Number.isInteger(mb) ? `${mb}MB` : `${mb.toFixed(1)}MB`;
}

/**
 * Validates that a ZIP archive entry path cannot escape its extraction root
 * (rejects `..` segments, leading slashes, Windows drive letters, and NUL bytes).
 */
export function isSafeZipEntryPath(entryName: string): boolean {
  if (!entryName || entryName.includes('\0')) return false;
  if (entryName.startsWith('/') || entryName.startsWith('\\')) return false;
  if (/^[a-zA-Z]:/.test(entryName)) return false;
  const segments = entryName.split(/[/\\]+/);
  return !segments.some((seg) => seg === '..');
}

function getInputByteLength(input: File | Blob | ArrayBuffer | Uint8Array): number {
  if (input instanceof Uint8Array) return input.byteLength;
  if (input instanceof ArrayBuffer) return input.byteLength;
  return typeof input.size === 'number' ? input.size : 0;
}

export async function createSafeZipReader(
  input: File | Blob | ArrayBuffer | Uint8Array,
  limits: SafeZipLimits = {}
): Promise<SafeZipReader> {
  const cfg = { ...DEFAULT_LIMITS, ...limits };
  const totalLimitLabel = formatLimitMb(cfg.maxTotalBytes);
  const entryLimitLabel = formatLimitMb(cfg.maxEntryBytes);

  const rawBytes = getInputByteLength(input);
  if (rawBytes > cfg.maxTotalBytes) {
    throw new Error(
      `压缩包体积（${formatLimitMb(rawBytes)}）超出安全上限（${totalLimitLabel}），为避免浏览器卡死已拒绝导入。`
    );
  }

  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(input);

  const allEntries = Object.values(zip.files);
  for (const entry of allEntries) {
    if (!isSafeZipEntryPath(entry.name)) {
      throw new Error(`压缩包内包含不安全路径「${entry.name}」（疑似路径穿越），已拒绝导入。`);
    }
  }

  const entries = allEntries.filter((e) => !e.dir);
  if (entries.length > cfg.maxEntries) {
    throw new Error(`压缩包内文件数量过多（${entries.length}），已拒绝导入以防内存溢出。`);
  }

  const declaredTotal = entries.reduce((sum, e) => sum + Math.max(0, declaredSize(e)), 0);
  if (declaredTotal > cfg.maxTotalBytes) {
    throw new Error(`压缩包解压后体积超出安全上限（${totalLimitLabel}），已拒绝导入。`);
  }
  for (const entry of entries) {
    if (declaredSize(entry) > cfg.maxEntryBytes) {
      throw new Error(
        `压缩包内文件「${entry.name}」解压后超过单文件上限（${entryLimitLabel}），已拒绝导入。`
      );
    }
  }

  let consumed = 0;
  const checkBudget = (entry: import('jszip').JSZipObject, actualBytes: number) => {
    if (actualBytes > cfg.maxEntryBytes) {
      throw new Error(`压缩包内文件「${entry.name}」超出单文件安全上限（${entryLimitLabel}）。`);
    }
    consumed += actualBytes;
    if (consumed > cfg.maxTotalBytes) {
      throw new Error(`压缩包累计解压体积超出安全上限（${totalLimitLabel}），已中止导入。`);
    }
  };

  const readUint8Array = async (path: string): Promise<Uint8Array> => {
    if (!isSafeZipEntryPath(path)) {
      throw new Error(`压缩包内包含不安全路径「${path}」（疑似路径穿越），已拒绝解压。`);
    }
    const entry = zip.file(path);
    if (!entry) throw new Error(`压缩包缺少必需文件：${path}`);
    const declared = declaredSize(entry);
    if (declared > cfg.maxEntryBytes || declared > cfg.maxTotalBytes - consumed) {
      throw new Error(`文件「${path}」超出压缩包安全体积上限（${totalLimitLabel}），已拒绝解压。`);
    }
    const data = await entry.async('uint8array');
    checkBudget(entry, data.byteLength);
    return data;
  };

  return {
    zip,
    file: (path) => zip.file(path),
    readText: async (path) => UTF8_DECODER.decode(await readUint8Array(path)),
    readArrayBuffer: async (path) => {
      const bytes = await readUint8Array(path);
      if (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength) {
        return bytes.buffer as ArrayBuffer;
      }
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    },
    readUint8Array,
  };
}
