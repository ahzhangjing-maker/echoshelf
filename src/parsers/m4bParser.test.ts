import { describe, expect, it } from 'vitest';
import { parseM4bBuffer } from './m4bParser';

function box(type: string, payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + payload.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, out.length, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(payload, 8);
  return out;
}

function u32(...values: number[]): Uint8Array {
  const out = new Uint8Array(values.length * 4);
  const view = new DataView(out.buffer);
  values.forEach((v, i) => {
    view.setUint32(i * 4, v, false);
  });
  return out;
}

function indexOfAscii(bytes: Uint8Array, text: string): number {
  for (let i = 0; i + text.length <= bytes.length; i++) {
    let match = true;
    for (let j = 0; j < text.length; j++) {
      if (bytes[i + j] !== text.charCodeAt(j)) {
        match = false;
        break;
      }
    }
    if (match) return i;
  }
  return -1;
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

function chapSample(title: string): Uint8Array {
  const text = new TextEncoder().encode(title);
  const out = new Uint8Array(2 + text.length);
  new DataView(out.buffer).setUint16(0, text.length, false);
  out.set(text, 2);
  return out;
}

describe('m4bParser bounds & QuickTime chap stsc', () => {
  it('expands a single-chunk multi-sample chap track into all chapters', () => {
    const titles = ['第一章', '第二章', '第三章'];
    const samples = titles.map(chapSample);
    const chapDataOffset = 0; // patched below once ftyp + moov length is known

    // FullBox (version+flags) helpers: first u32 = 0
    const mvhd = box('mvhd', concat(u32(0), u32(0, 0, 1000, 30000)));
    const chapTkhd = box('tkhd', concat(u32(0), u32(0, 0, 2, 0, 30000)));
    const audioTkhd = box('tkhd', concat(u32(0), u32(0, 0, 1, 0, 30000)));
    const mdhd = box('mdhd', concat(u32(0), u32(0, 0, 1000, 30000)));
    const stts = box('stts', concat(u32(0, 1), u32(3, 10000)));
    const stsz = box(
      'stsz',
      concat(u32(0, 0, 3), u32(...samples.map((s) => s.length)))
    );
    const stco = box('stco', concat(u32(0, 1), u32(chapDataOffset)));
    // One chunk holds all 3 chapter samples
    const stsc = box('stsc', concat(u32(0, 1), u32(1, 3, 1)));
    const stbl = box('stbl', concat(stts, stsz, stco, stsc));
    const minf = box('minf', stbl);
    const mdia = box('mdia', concat(mdhd, minf));
    const chapTrak = box('trak', concat(chapTkhd, mdia));
    const tref = box('tref', box('chap', u32(2)));
    const audioTrak = box('trak', concat(audioTkhd, tref));
    const moov = box('moov', concat(mvhd, chapTrak, audioTrak));
    const ftyp = box('ftyp', new Uint8Array([0x4d, 0x34, 0x42, 0x20]));
    const chapData = concat(...samples);

    const buffer = concat(ftyp, moov, chapData);
    // Patch stco offset now that we know exact moov length
    const stcoPos = indexOfAscii(buffer, 'stco');
    expect(stcoPos).toBeGreaterThan(0);
    new DataView(buffer.buffer).setUint32(stcoPos + 12, ftyp.length + moov.length, false);

    const parsed = parseM4bBuffer(buffer);
    expect(parsed.durationSec).toBe(30);
    expect(parsed.chapters.map((c) => c.title)).toEqual(titles);
    expect(parsed.chapters.map((c) => c.startSec)).toEqual([0, 10, 20]);
  });

  it('survives truncated mdhd / mvhd without RangeError', () => {
    const mvhd = box('mvhd', u32(0)); // too short for v0 duration
    const mdhd = box('mdhd', u32(0)); // too short
    const stbl = box('stbl', new Uint8Array());
    const minf = box('minf', stbl);
    const mdia = box('mdia', concat(mdhd, minf));
    const tkhd = box('tkhd', concat(u32(0), u32(0, 0, 2, 0, 0)));
    const chapTrak = box('trak', concat(tkhd, mdia));
    const audioTrak = box('trak', box('tref', box('chap', u32(2))));
    const moov = box('moov', concat(mvhd, chapTrak, audioTrak));
    expect(() => parseM4bBuffer(moov)).not.toThrow();
    expect(parseM4bBuffer(moov).chapters).toEqual([]);
  });

  it('locates a tail moov atom from a partial file range', () => {
    const mvhd = box('mvhd', concat(u32(0), u32(0, 0, 1000, 12000)));
    const moov = box('moov', mvhd);
    const prefix = new Uint8Array(2048).fill(0x42); // mid-mdat junk
    const partialTail = concat(prefix, moov);
    const parsed = parseM4bBuffer(partialTail);
    expect(parsed.durationSec).toBe(12);
  });
});
