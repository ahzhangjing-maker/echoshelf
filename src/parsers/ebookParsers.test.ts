import { describe, expect, it } from 'vitest';
import {
  cleanExtractedEbookText,
  decompressPalmDoc,
  importMobiFile,
  MOBI_MAX_RECORD_OUTPUT_BYTES,
} from './ebookParsers';

function makeMobiFile(bytes: Uint8Array): File {
  return new File([bytes as BlobPart], 'malformed.mobi', { type: 'application/octet-stream' });
}

function baseMobiHeader(numRecords: number): Uint8Array {
  const rec0Start = 78 + numRecords * 8;
  const rec0Len = 200;
  const total = rec0Start + rec0Len + 64;
  const buf = new Uint8Array(total);
  const view = new DataView(buf.buffer);
  view.setUint16(76, numRecords, false);
  for (let i = 0; i < numRecords; i++) {
    view.setUint32(78 + i * 8, rec0Start + i * rec0Len, false);
  }
  // rec0: compression=1, textRecordCount=numRecords-1, encryption=0, "MOBI" signature
  view.setUint16(rec0Start, 1, false);
  view.setUint16(rec0Start + 8, numRecords - 1, false);
  view.setUint16(rec0Start + 12, 0, false);
  buf.set([0x4d, 0x4f, 0x42, 0x49], rec0Start + 16);
  return buf;
}

describe('ebook parser hardening', () => {
  it('cleans 50,000 whitespace characters in linear time', () => {
    const input = ' '.repeat(50_000) + 'x\n  - 12 -  \n' + ' '.repeat(50_000) + 'y';
    const start = performance.now();
    const result = cleanExtractedEbookText(input);
    const elapsed = performance.now() - start;
    expect(elapsed).toBeLessThan(20);
    expect(result).not.toContain('12');
    expect(result).toContain('x');
    expect(result).toContain('y');
  });

  it('does not swallow empty lines with cross-line \\s', () => {
    expect(cleanExtractedEbookText('A\n\n\n- 7 -\n\n\nB')).toBe('A\n\nB');
  });

  it('decompresses valid PalmDOC LZ77 records', () => {
    // literal 'A', then back-reference (distance=1, length=3) -> 'AAAA'
    const combined = (1 << 3) | (3 - 3);
    const input = new Uint8Array([0x41, 0x80 | (combined >> 8), combined & 0xff]);
    expect(new TextDecoder().decode(decompressPalmDoc(input))).toBe('AAAA');
  });

  it('rejects LZ77 amplification beyond 64KB per record', () => {
    // 0xBF 0xF8 => distance 2047, length 10; with empty out it is skipped,
    // so seed some literal bytes then amplify repeatedly
    const input = new Uint8Array(20_000);
    input.fill(0x41, 0, 100);
    const combined = (1 << 3) | (10 - 3); // distance=1, length=10
    for (let i = 100; i < input.length; i += 2) {
      input[i] = 0x80 | (combined >> 8);
      input[i + 1] = combined & 0xff;
    }
    expect(() => decompressPalmDoc(input, MOBI_MAX_RECORD_OUTPUT_BYTES)).toThrow(/安全上限/);
  });

  it('rejects truncated MOBI record table without RangeError', async () => {
    const bytes = new Uint8Array(120);
    const view = new DataView(bytes.buffer);
    view.setUint16(76, 20, false);
    await expect(importMobiFile(makeMobiFile(bytes))).rejects.toThrow(/记录表越界/);
  });

  it('rejects overlapping / non-monotonic MOBI record offsets', async () => {
    const bytes = baseMobiHeader(4);
    const view = new DataView(bytes.buffer);
    view.setUint32(78 + 2 * 8, view.getUint32(78 + 1 * 8, false) - 10, false);
    await expect(importMobiFile(makeMobiFile(bytes))).rejects.toThrow(/重叠|越界/);
  });
});
