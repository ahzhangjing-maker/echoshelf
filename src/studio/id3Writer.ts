import { nativeFetch } from '../utils/nativeFetch';

/**
 * Pure TypeScript ID3v2.3 metadata + cover art (APIC) tagger for MP3 files.
 * Zero external dependencies; preserves full Unicode (UTF-16LE with BOM) for Chinese/English titles & authors.
 */

export interface Id3Metadata {
  title: string;
  artist: string;
  album: string;
  track?: string;
  genre?: string;
  coverBytes?: Uint8Array;
  coverMime?: string;
}

function encodeSynchsafeInt(value: number): Uint8Array {
  return new Uint8Array([
    (value >> 21) & 0x7f,
    (value >> 14) & 0x7f,
    (value >> 7) & 0x7f,
    value & 0x7f,
  ]);
}

function encodeUint32BE(value: number): Uint8Array {
  return new Uint8Array([
    (value >>> 24) & 0xff,
    (value >>> 16) & 0xff,
    (value >>> 8) & 0xff,
    value & 0xff,
  ]);
}

function encodeAscii(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    out[i] = str.charCodeAt(i) & 0x7f;
  }
  return out;
}

function encodeUtf16LeWithBom(str: string): Uint8Array {
  const out = new Uint8Array(2 + str.length * 2);
  out[0] = 0xff;
  out[1] = 0xfe;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    out[2 + i * 2] = code & 0xff;
    out[2 + i * 2 + 1] = (code >> 8) & 0xff;
  }
  return out;
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function buildTextFrame(frameId: string, text: string): Uint8Array {
  const encoded = encodeUtf16LeWithBom(text);
  const payload = concatBytes([new Uint8Array([0x01]), encoded]); // 0x01 = UTF-16 with BOM
  return concatBytes([
    encodeAscii(frameId),
    encodeUint32BE(payload.length),
    new Uint8Array([0x00, 0x00]), // flags
    payload,
  ]);
}

function buildApicFrame(imageBytes: Uint8Array, mimeType: string): Uint8Array {
  const mime = encodeAscii(mimeType || 'image/jpeg');
  const payload = concatBytes([
    new Uint8Array([0x00]), // ISO-8859-1 description encoding
    mime,
    new Uint8Array([0x00]), // null terminator for MIME
    new Uint8Array([0x03]), // Picture type 0x03 = Front cover
    new Uint8Array([0x00]), // empty description null terminator
    imageBytes,
  ]);
  return concatBytes([
    encodeAscii('APIC'),
    encodeUint32BE(payload.length),
    new Uint8Array([0x00, 0x00]),
    payload,
  ]);
}

/**
 * Strip existing ID3v2 header from MP3 bytes so concatenated chunks or re-tagged files stay clean.
 */
export function stripId3v2Header(mp3Bytes: Uint8Array): Uint8Array {
  if (
    mp3Bytes.length >= 10 &&
    mp3Bytes[0] === 0x49 && // 'I'
    mp3Bytes[1] === 0x44 && // 'D'
    mp3Bytes[2] === 0x33 // '3'
  ) {
    const size =
      ((mp3Bytes[6] & 0x7f) << 21) |
      ((mp3Bytes[7] & 0x7f) << 14) |
      ((mp3Bytes[8] & 0x7f) << 7) |
      (mp3Bytes[9] & 0x7f);
    const hasFooter = (mp3Bytes[5] & 0x10) !== 0;
    const totalHeader = 10 + size + (hasFooter ? 10 : 0);
    if (totalHeader < mp3Bytes.length) {
      return mp3Bytes.slice(totalHeader);
    }
  }
  return mp3Bytes;
}

/**
 * Prepend a standards-compliant ID3v2.3 header (with optional cover image) onto MP3 audio bytes.
 */
export function writeId3v2Tag(rawMp3Bytes: Uint8Array, meta: Id3Metadata): Uint8Array {
  const audioPayload = stripId3v2Header(rawMp3Bytes);
  const frames: Uint8Array[] = [];

  if (meta.title) frames.push(buildTextFrame('TIT2', meta.title));
  if (meta.artist) frames.push(buildTextFrame('TPE1', meta.artist));
  if (meta.album) frames.push(buildTextFrame('TALB', meta.album));
  if (meta.track) frames.push(buildTextFrame('TRCK', meta.track));
  frames.push(buildTextFrame('TCON', meta.genre || 'Audiobook'));

  if (meta.coverBytes && meta.coverBytes.length > 0) {
    frames.push(buildApicFrame(meta.coverBytes, meta.coverMime || 'image/jpeg'));
  }

  const framesBlob = concatBytes(frames);
  const header = concatBytes([
    encodeAscii('ID3'),
    new Uint8Array([0x03, 0x00]), // ID3v2.3.0
    new Uint8Array([0x00]), // flags
    encodeSynchsafeInt(framesBlob.length),
  ]);

  return concatBytes([header, framesBlob, audioPayload]);
}

/** Max embedded cover art size (ID3 APIC) — guards against huge images. */
const MAX_COVER_BYTES = 5 * 1024 * 1024;
const ALLOWED_COVER_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

function sniffImageMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'image/png';
  }
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
    return 'image/gif';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

/**
 * Decode a cover URL (data: URL or HTTP(S) image URL) to raw bytes + MIME type.
 * Hardened: nativeFetch (works in desktop/needs no CORS workaround), timeout,
 * raster MIME whitelist with magic-byte sniffing (rejects SVG/HTML), 5MB cap.
 */
export async function resolveCoverImageBytes(
  coverUrl?: string
): Promise<{ bytes: Uint8Array; mime: string } | null> {
  if (!coverUrl) return null;
  try {
    const res = await nativeFetch(coverUrl, { method: 'GET', timeoutMs: 8000 });
    if (!res.ok) return null;

    const headerMime = (res.headers.get('content-type') || '')
      .split(';')[0]
      .trim()
      .toLowerCase();
    // Reject SVG up-front (vector payloads are also not valid raster covers).
    if (headerMime.includes('svg')) return null;

    const lenHeader = Number(res.headers.get('content-length') || '');
    if (Number.isFinite(lenHeader) && lenHeader > MAX_COVER_BYTES) return null;

    const buf = await res.arrayBuffer();
    if (buf.byteLength === 0 || buf.byteLength > MAX_COVER_BYTES) return null;

    const bytes = new Uint8Array(buf);
    // Trust the actual magic bytes over the server-provided content-type.
    const sniffed = sniffImageMime(bytes);
    if (!sniffed) return null;
    const mime =
      ALLOWED_COVER_MIMES.has(headerMime) && headerMime !== 'image/jpg' ? headerMime : sniffed;
    return { bytes, mime };
  } catch {
    return null;
  }
}
