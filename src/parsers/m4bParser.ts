/**
 * Pure TypeScript ISO BMFF / MP4 / M4B native metadata, cover art & embedded chapter parser.
 * Zero external dependencies. Supports:
 * - mvhd duration extraction
 * - iTunes ilst metadata: title (©nam), author (©ART), album (©alb), cover art (covr JPEG/PNG)
 * - Nero chpl embedded chapter markers (moov -> udta -> chpl)
 * - QuickTime chap text-track chapters (moov -> trak referenced by tref/chap)
 */

export interface M4bChapterEntry {
  title: string;
  startSec: number;
  endSec: number;
  durationSec: number;
}

export interface M4bParsedMetadata {
  title?: string;
  author?: string;
  album?: string;
  durationSec?: number;
  coverBytes?: Uint8Array;
  coverMime?: string;
  chapters: M4bChapterEntry[];
}

const UTF8_DECODER = new TextDecoder('utf-8');

interface Mp4Box {
  type: string;
  offset: number;
  dataStart: number;
  end: number;
}

function readFourCC(view: DataView, offset: number): string {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3)
  );
}

function readUint64(view: DataView, offset: number): number {
  const hi = view.getUint32(offset, false);
  const lo = view.getUint32(offset + 4, false);
  return hi * 4294967296 + lo;
}

function iterBoxes(view: DataView, start: number, end: number): Mp4Box[] {
  const boxes: Mp4Box[] = [];
  let pos = start;
  while (pos + 8 <= end) {
    let size = view.getUint32(pos, false);
    const type = readFourCC(view, pos + 4);
    let headerLen = 8;

    if (size === 1) {
      if (pos + 16 > end) break;
      size = readUint64(view, pos + 8);
      headerLen = 16;
    } else if (size === 0) {
      size = end - pos;
    }

    if (size < headerLen || pos + size > end) break;
    boxes.push({
      type,
      offset: pos,
      dataStart: pos + headerLen,
      end: pos + size,
    });
    pos += size;
  }
  return boxes;
}

function findBox(view: DataView, start: number, end: number, type: string): Mp4Box | null {
  let pos = start;
  while (pos + 8 <= end) {
    let size = view.getUint32(pos, false);
    const boxType = readFourCC(view, pos + 4);
    let headerLen = 8;

    if (size === 1) {
      if (pos + 16 > end) break;
      size = readUint64(view, pos + 8);
      headerLen = 16;
    } else if (size === 0) {
      size = end - pos;
    }

    if (size < headerLen || pos + size > end) break;
    if (boxType === type) {
      return {
        type: boxType,
        offset: pos,
        dataStart: pos + headerLen,
        end: pos + size,
      };
    }
    pos += size;
  }
  return null;
}

function parseMvhdDuration(view: DataView, box: Mp4Box): number | undefined {
  if (box.dataStart + 4 > box.end) return undefined;
  const version = view.getUint8(box.dataStart);
  if (version === 1) {
    if (box.dataStart + 32 > box.end) return undefined;
    const timescale = view.getUint32(box.dataStart + 20, false);
    const dur = readUint64(view, box.dataStart + 24);
    return timescale > 0 ? dur / timescale : undefined;
  }
  if (box.dataStart + 20 > box.end) return undefined;
  const timescale = view.getUint32(box.dataStart + 12, false);
  const dur = view.getUint32(box.dataStart + 16, false);
  return timescale > 0 ? dur / timescale : undefined;
}

function parseIlst(
  bytes: Uint8Array,
  view: DataView,
  ilstBox: Mp4Box
): Pick<M4bParsedMetadata, 'title' | 'author' | 'album' | 'coverBytes' | 'coverMime'> {
  const out: Pick<M4bParsedMetadata, 'title' | 'author' | 'album' | 'coverBytes' | 'coverMime'> = {};

  for (const item of iterBoxes(view, ilstBox.dataStart, ilstBox.end)) {
    const dataBox = findBox(view, item.dataStart, item.end, 'data');
    if (!dataBox || dataBox.dataStart + 8 > dataBox.end) continue;
    const dataType = view.getUint32(dataBox.dataStart, false);
    const payload = bytes.subarray(dataBox.dataStart + 8, dataBox.end);

    if (item.type === '\u00a9nam') {
      out.title = UTF8_DECODER.decode(payload).trim();
    } else if (item.type === '\u00a9ART') {
      out.author = UTF8_DECODER.decode(payload).trim();
    } else if (item.type === '\u00a9alb') {
      out.album = UTF8_DECODER.decode(payload).trim();
    } else if (item.type === 'covr' && payload.length > 16) {
      out.coverBytes = new Uint8Array(payload);
      out.coverMime = dataType === 14 ? 'image/png' : 'image/jpeg';
    }
  }
  return out;
}

function parseNeroChpl(
  bytes: Uint8Array,
  view: DataView,
  chplBox: Mp4Box,
  totalDurationSec: number
): M4bChapterEntry[] {
  // FullBox: version (1) + flags (3)
  let pos = chplBox.dataStart + 4;
  if (pos + 5 > chplBox.end) return [];
  const version = view.getUint8(chplBox.dataStart);
  let count: number;
  if (version === 1) {
    // reserved (4 bytes) + count (1 byte)
    pos += 4;
    if (pos + 1 > chplBox.end) return [];
    count = view.getUint8(pos);
    pos += 1;
  } else {
    count = view.getUint8(pos);
    pos += 1;
  }

  const rawEntries: { startSec: number; title: string }[] = [];

  for (let i = 0; i < count; i++) {
    if (pos + 9 > chplBox.end) break;
    // Nero timestamp is in 100-nanosecond ticks (1e7 ticks = 1 second)
    const ticks = readUint64(view, pos);
    pos += 8;
    const titleLen = view.getUint8(pos);
    pos += 1;
    if (pos + titleLen > chplBox.end) break;
    const title = UTF8_DECODER.decode(bytes.subarray(pos, pos + titleLen)).trim();
    pos += titleLen;
    rawEntries.push({
      startSec: Math.max(0, ticks / 10_000_000),
      title: title || `第 ${i + 1} 章`,
    });
  }

  return finalizeChapterRanges(rawEntries, totalDurationSec);
}

function parseQuickTimeChapTrack(
  bytes: Uint8Array,
  view: DataView,
  moovBox: Mp4Box,
  totalDurationSec: number
): M4bChapterEntry[] {
  const traks = iterBoxes(view, moovBox.dataStart, moovBox.end).filter((b) => b.type === 'trak');

  // Find chapter track ID referenced by an audio track's tref -> chap box
  let chapTrackId: number | null = null;
  for (const trak of traks) {
    const tref = findBox(view, trak.dataStart, trak.end, 'tref');
    if (!tref) continue;
    const chap = findBox(view, tref.dataStart, tref.end, 'chap');
    if (chap && chap.dataStart + 4 <= chap.end) {
      chapTrackId = view.getUint32(chap.dataStart, false);
      break;
    }
  }
  if (!chapTrackId) return [];

  // Locate matching trak by tkhd track_ID
  let targetTrak: Mp4Box | null = null;
  for (const trak of traks) {
    const tkhd = findBox(view, trak.dataStart, trak.end, 'tkhd');
    if (!tkhd || tkhd.dataStart + 20 > tkhd.end) continue;
    const ver = view.getUint8(tkhd.dataStart);
    const trackId =
      ver === 1 && tkhd.dataStart + 24 <= tkhd.end
        ? view.getUint32(tkhd.dataStart + 20, false)
        : view.getUint32(tkhd.dataStart + 12, false);
    if (trackId === chapTrackId) {
      targetTrak = trak;
      break;
    }
  }
  if (!targetTrak) return [];

  const mdia = findBox(view, targetTrak.dataStart, targetTrak.end, 'mdia');
  if (!mdia) return [];
  const mdhd = findBox(view, mdia.dataStart, mdia.end, 'mdhd');
  const minf = findBox(view, mdia.dataStart, mdia.end, 'minf');
  if (!mdhd || !minf) return [];
  const stbl = findBox(view, minf.dataStart, minf.end, 'stbl');
  if (!stbl) return [];

  if (mdhd.dataStart + 4 > mdhd.end) return [];
  const mdhdVer = view.getUint8(mdhd.dataStart);
  if (mdhdVer === 1 && mdhd.dataStart + 32 > mdhd.end) return [];
  if (mdhdVer === 0 && mdhd.dataStart + 20 > mdhd.end) return [];
  const timescale =
    mdhdVer === 1
      ? view.getUint32(mdhd.dataStart + 20, false)
      : view.getUint32(mdhd.dataStart + 12, false);
  if (!timescale) return [];

  // Read stts (sample durations)
  const stts = findBox(view, stbl.dataStart, stbl.end, 'stts');
  const durations: number[] = [];
  if (stts && stts.dataStart + 8 <= stts.end) {
    const entryCount = view.getUint32(stts.dataStart + 4, false);
    let p = stts.dataStart + 8;
    for (let i = 0; i < entryCount && p + 8 <= stts.end; i++) {
      const sampleCount = view.getUint32(p, false);
      const sampleDelta = view.getUint32(p + 4, false);
      p += 8;
      for (let k = 0; k < sampleCount && durations.length < 500; k++) {
        durations.push(sampleDelta / timescale);
      }
    }
  }

  // Read stsz (sample byte lengths)
  const stsz = findBox(view, stbl.dataStart, stbl.end, 'stsz');
  const sampleSizes: number[] = [];
  if (stsz && stsz.dataStart + 12 <= stsz.end) {
    const fixedSize = view.getUint32(stsz.dataStart + 4, false);
    const sampleCount = view.getUint32(stsz.dataStart + 8, false);
    let p = stsz.dataStart + 12;
    for (let i = 0; i < sampleCount && i < 500; i++) {
      if (fixedSize > 0) sampleSizes.push(fixedSize);
      else if (p + 4 <= stsz.end) {
        sampleSizes.push(view.getUint32(p, false));
        p += 4;
      }
    }
  }

  // Read stco / co64 (chunk offsets)
  const stco = findBox(view, stbl.dataStart, stbl.end, 'stco');
  const co64 = findBox(view, stbl.dataStart, stbl.end, 'co64');
  const offsets: number[] = [];
  if (stco && stco.dataStart + 8 <= stco.end) {
    const count = view.getUint32(stco.dataStart + 4, false);
    let p = stco.dataStart + 8;
    for (let i = 0; i < count && p + 4 <= stco.end && i < 500; i++) {
      offsets.push(view.getUint32(p, false));
      p += 4;
    }
  } else if (co64 && co64.dataStart + 8 <= co64.end) {
    const count = view.getUint32(co64.dataStart + 4, false);
    let p = co64.dataStart + 8;
    for (let i = 0; i < count && p + 8 <= co64.end && i < 500; i++) {
      offsets.push(readUint64(view, p));
      p += 8;
    }
  }

  if (offsets.length === 0 || sampleSizes.length === 0) return [];

  // Read stsc (sample-to-chunk) to expand chunk offsets into individual sample offsets.
  // FFmpeg/Apple QuickTime `chap` tracks frequently pack multiple chapter samples into one chunk;
  // without stsc expansion only the first chapter of each chunk would be read.
  const stscEntries: { firstChunk: number; samplesPerChunk: number }[] = [];
  const stsc = findBox(view, stbl.dataStart, stbl.end, 'stsc');
  if (stsc && stsc.dataStart + 8 <= stsc.end) {
    const entryCount = Math.min(view.getUint32(stsc.dataStart + 4, false), 1000);
    let p = stsc.dataStart + 8;
    for (let i = 0; i < entryCount && p + 12 <= stsc.end; i++) {
      const firstChunk = view.getUint32(p, false);
      const samplesPerChunk = view.getUint32(p + 4, false);
      p += 12;
      if (firstChunk > 0 && samplesPerChunk > 0 && samplesPerChunk <= 500) {
        stscEntries.push({ firstChunk, samplesPerChunk });
      }
    }
  }
  stscEntries.sort((a, b) => a.firstChunk - b.firstChunk);

  const sampleOffsets: number[] = [];
  let sampleCursor = 0;
  let stscIdx = 0;
  let samplesPerChunk = 1;
  for (let chunkIdx = 0; chunkIdx < offsets.length && sampleOffsets.length < 500; chunkIdx++) {
    while (stscIdx < stscEntries.length && stscEntries[stscIdx].firstChunk <= chunkIdx + 1) {
      samplesPerChunk = stscEntries[stscIdx].samplesPerChunk;
      stscIdx++;
    }
    let cursor = offsets[chunkIdx];
    for (let s = 0; s < samplesPerChunk && sampleCursor < sampleSizes.length; s++) {
      if (cursor < 0 || cursor >= bytes.length) break;
      sampleOffsets.push(cursor);
      cursor += sampleSizes[sampleCursor];
      sampleCursor++;
    }
    if (sampleCursor >= sampleSizes.length) break;
  }

  const rawEntries: { startSec: number; title: string }[] = [];
  let cursorSec = 0;
  const count = Math.min(sampleOffsets.length, sampleSizes.length);

  for (let i = 0; i < count; i++) {
    const off = sampleOffsets[i];
    const sz = sampleSizes[i];
    let title = `第 ${i + 1} 章`;
    if (off >= 0 && off + 2 <= bytes.length && sz >= 2) {
      const strLen = view.getUint16(off, false);
      if (strLen > 0 && off + 2 + strLen <= bytes.length) {
        title = UTF8_DECODER.decode(bytes.subarray(off + 2, off + 2 + strLen)).trim() || title;
      }
    }
    rawEntries.push({ startSec: cursorSec, title });
    cursorSec += durations[i] ?? 0;
  }

  return finalizeChapterRanges(rawEntries, Math.max(totalDurationSec, cursorSec));
}

function finalizeChapterRanges(
  rawEntries: { startSec: number; title: string }[],
  totalDurationSec: number
): M4bChapterEntry[] {
  if (rawEntries.length === 0) return [];
  const sorted = [...rawEntries].sort((a, b) => a.startSec - b.startSec);
  return sorted.map((entry, idx) => {
    const nextStart =
      idx + 1 < sorted.length
        ? sorted[idx + 1].startSec
        : Math.max(entry.startSec + 1, totalDurationSec);
    const endSec = Math.max(entry.startSec + 1, nextStart);
    return {
      title: entry.title,
      startSec: Math.round(entry.startSec * 100) / 100,
      endSec: Math.round(endSec * 100) / 100,
      durationSec: Math.max(1, Math.round(endSec - entry.startSec)),
    };
  });
}

/**
 * Parse MP4 / M4B binary bytes to extract embedded title, author, cover art, duration & chapter list.
 */
export function parseM4bBuffer(buffer: ArrayBuffer | Uint8Array): M4bParsedMetadata {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const result: M4bParsedMetadata = { chapters: [] };

  let moov = findBox(view, 0, bytes.byteLength, 'moov');
  if (!moov) {
    // Partial file range (e.g. tail `moov`) may start mid-box; search by FourCC
    const moovTag = 0x6d6f6f76;
    for (let i = 4; i + 4 <= bytes.byteLength; i++) {
      if (view.getUint32(i, false) !== moovTag) continue;
      const boxStart = i - 4;
      const rawSize = view.getUint32(boxStart, false);
      const headerLen = rawSize === 1 ? 16 : 8;
      const size =
        rawSize === 1
          ? boxStart + 16 <= bytes.byteLength
            ? readUint64(view, boxStart + 8)
            : 0
          : rawSize === 0
            ? bytes.byteLength - boxStart
            : rawSize;
      if (size >= headerLen && boxStart + size <= bytes.byteLength) {
        moov = { type: 'moov', offset: boxStart, dataStart: i + 4, end: boxStart + size };
        break;
      }
    }
  }
  if (!moov) return result;

  const mvhd = findBox(view, moov.dataStart, moov.end, 'mvhd');
  if (mvhd) {
    result.durationSec = parseMvhdDuration(view, mvhd);
  }
  const totalDur = result.durationSec ?? 0;

  const udta = findBox(view, moov.dataStart, moov.end, 'udta');
  if (udta) {
    // 1. iTunes metadata (udta -> meta -> ilst; note meta is a FullBox with 4-byte version+flags)
    const meta = findBox(view, udta.dataStart, udta.end, 'meta');
    if (meta && meta.dataStart + 4 < meta.end) {
      const ilst = findBox(view, meta.dataStart + 4, meta.end, 'ilst');
      if (ilst) {
        Object.assign(result, parseIlst(bytes, view, ilst));
      }
    }

    // 2. Nero chpl chapter table
    const chpl = findBox(view, udta.dataStart, udta.end, 'chpl');
    if (chpl) {
      result.chapters = parseNeroChpl(bytes, view, chpl, totalDur);
    }
  }

  // 3. Fallback to QuickTime chap text track if Nero chpl wasn't present
  if (result.chapters.length === 0) {
    result.chapters = parseQuickTimeChapTrack(bytes, view, moov, totalDur);
  }

  return result;
}
