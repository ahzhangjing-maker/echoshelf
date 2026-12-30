import { describe, expect, it } from 'vitest';
import { splitBionicSegments } from './bionicReading';

describe('splitBionicSegments (Bionic Reading)', () => {
  it('bolds the leading stem of English words while keeping punctuation and CJK untouched', () => {
    const segs = splitBionicSegments('Reading fast in 中文!');
    expect(segs).toEqual([
      { bold: 'Read', rest: 'ing' },
      { bold: '', rest: ' ' },
      { bold: 'fa', rest: 'st' },
      { bold: '', rest: ' ' },
      { bold: 'i', rest: 'n' },
      { bold: '', rest: ' 中文!' },
    ]);
    // Reconstructing all segments produces the exact original text
    expect(segs.map((s) => s.bold + s.rest).join('')).toBe('Reading fast in 中文!');
  });

  it('handles empty text safely', () => {
    expect(splitBionicSegments('')).toEqual([]);
  });
});
