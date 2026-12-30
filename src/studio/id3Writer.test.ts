import { describe, expect, it } from 'vitest';
import { stripId3v2Header, writeId3v2Tag } from './id3Writer';

function decodeSynchsafe(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] & 0x7f) << 21) |
    ((bytes[offset + 1] & 0x7f) << 14) |
    ((bytes[offset + 2] & 0x7f) << 7) |
    (bytes[offset + 3] & 0x7f)
  );
}

describe('id3Writer', () => {
  const sampleAudio = new Uint8Array([0xff, 0xfb, 0x90, 0x64, 0x01, 0x02, 0x03, 0x04]);

  it('writes a valid ID3v2.3 header with UTF-16LE Chinese metadata and strips cleanly back to audio', () => {
    const tagged = writeId3v2Tag(sampleAudio, {
      title: '第一章 星海启程',
      artist: '张景',
      album: 'EchoShelf 有声书',
      track: '1/10',
      genre: 'Audiobook',
    });

    expect(tagged[0]).toBe(0x49); // 'I'
    expect(tagged[1]).toBe(0x44); // 'D'
    expect(tagged[2]).toBe(0x33); // '3'
    expect(tagged[3]).toBe(0x03); // v2.3
    const tagSize = decodeSynchsafe(tagged, 6);
    expect(10 + tagSize + sampleAudio.length).toBe(tagged.length);

    const stripped = stripId3v2Header(tagged);
    expect(Array.from(stripped)).toEqual(Array.from(sampleAudio));
  });

  it('embeds APIC cover frame when coverBytes are provided', () => {
    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x11, 0x22]);
    const tagged = writeId3v2Tag(sampleAudio, {
      title: 'Test',
      artist: 'Author',
      album: 'Book',
      coverBytes: fakeJpeg,
      coverMime: 'image/jpeg',
    });

    const asciiHeader = new TextDecoder('latin1').decode(tagged);
    expect(asciiHeader).toContain('TIT2');
    expect(asciiHeader).toContain('TPE1');
    expect(asciiHeader).toContain('TALB');
    expect(asciiHeader).toContain('TCON');
    expect(asciiHeader).toContain('APIC');
    expect(asciiHeader).toContain('image/jpeg');

    // Re-tagging replaces previous ID3v2 header instead of stacking two headers
    const retagged = writeId3v2Tag(tagged, {
      title: 'Updated',
      artist: 'Author',
      album: 'Book',
    });
    expect(Array.from(stripId3v2Header(retagged))).toEqual(Array.from(sampleAudio));
  });

  it('returns input unchanged when no ID3v2 header exists', () => {
    const out = stripId3v2Header(sampleAudio);
    expect(out).toBe(sampleAudio);
  });
});
