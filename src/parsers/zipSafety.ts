/**
 * Guarded JSZip loader for untrusted EPUB/DOCX archives.
 * Enforces per-entry and total uncompressed-size budgets before/after extraction
 * to mitigate Zip Bomb memory exhaustion.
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

export async function createSafeZipReader(
  input: File | Blob | ArrayBuffer | Uint8Array,
  limits: SafeZipLimits = {}
): Promise<SafeZipReader> {
  const cfg = { ...DEFAULT_LIMITS, ...limits };
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(input);

  const entries = Object.values(zip.files).filter((e) => !e.dir);
  if (entries.length > cfg.maxEntries) {
    throw new Error(`压缩包内文件数量过多（${entries.length}），已拒绝导入以防内存溢出。`);
  }

  const declaredTotal = entries.reduce((sum, e) => sum + Math.max(0, declaredSize(e)), 0);
  if (declaredTotal > cfg.maxTotalBytes) {
    throw new Error('压缩包解压后体积超出安全上限（60MB），已拒绝导入。');
  }
  for (const entry of entries) {
    if (declaredSize(entry) > cfg.maxEntryBytes) {
      throw new Error(`压缩包内文件「${entry.name}」解压后超过单文件上限（10MB），已拒绝导入。`);
    }
  }

  let consumed = 0;
  const checkBudget = (entry: import('jszip').JSZipObject, actualBytes: number) => {
    if (actualBytes > cfg.maxEntryBytes) {
      throw new Error(`压缩包内文件「${entry.name}」超出单文件安全上限（10MB）。`);
    }
    consumed += actualBytes;
    if (consumed > cfg.maxTotalBytes) {
      throw new Error('压缩包累计解压体积超出安全上限（60MB），已中止导入。');
    }
  };

  const readUint8Array = async (path: string): Promise<Uint8Array> => {
    const entry = zip.file(path);
    if (!entry) throw new Error(`压缩包缺少必需文件：${path}`);
    const declared = declaredSize(entry);
    if (declared > cfg.maxEntryBytes || declared > cfg.maxTotalBytes - consumed) {
      throw new Error(`文件「${path}」超出压缩包安全体积上限，已拒绝解压。`);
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
