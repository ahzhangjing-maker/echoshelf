import { describe, expect, it } from 'vitest';
import {
  detectAudioContainer,
  parseMp3FrameHeader,
  prepareMp3Stream,
  stripLeadingVbrHeaders,
  stripTrailingId3v1,
} from './mp3Utils';

const FRAME_LEN = 417; // MPEG-1 Layer III, 128 kbps, 44.1 kHz, no padding

function makeFrame(opts?: { xing?: boolean; vbri?: boolean; mono?: boolean }): Uint8Array {
  const frame = new Uint8Array(FRAME_LEN);
  frame[0] = 0xff;
  frame[1] = 0xfb; // MPEG-1, Layer III
  frame[2] = 0x90; // 128 kbps (idx 9), 44.1 kHz (idx 0), no padding
  frame[3] = opts?.mono ? 0xc0 : 0x00;
  for (let i = 4; i < FRAME_LEN; i++) frame[i] = i % 251;
  if (opts?.xing) {
    const offset = 4 + (opts.mono ? 17 : 32);
    frame.set([0x58, 0x69, 0x6e, 0x67], offset); // 'Xing'
  }
  if (opts?.vbri) {
    frame.set([0x56, 0x42, 0x52, 0x49], 36); // 'VBRI'
  }
  return frame;
}

function id3v2Header(payloadSize = 0): Uint8Array {
  const h = new Uint8Array(10);
  h.set([0x49, 0x44, 0x33, 3, 0, 0], 0); // 'ID3' v2.3.0
  h[6] = (payloadSize >> 21) & 0x7f;
  h[7] = (payloadSize >> 14) & 0x7f;
  h[8] = (payloadSize >> 7) & 0x7f;
  h[9] = payloadSize & 0x7f;
  return h;
}

function id3v1Tag(): Uint8Array {
  const tag = new Uint8Array(128);
  tag.set([0x54, 0x41, 0x47], 0); // 'TAG'
  return tag;
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

describe('detectAudioContainer', () => {
  it('detects raw MP3 frames', () => {
    expect(detectAudioContainer(makeFrame())).toBe('mp3');
  });

  it('detects MP3 wrapped in an ID3v2 tag', () => {
    expect(detectAudioContainer(concat(id3v2Header(24), new Uint8Array(24), makeFrame()))).toBe(
      'mp3'
    );
  });

  it('detects common non-MP3 containers by magic bytes', () => {
    const m4a = new Uint8Array(16);
    m4a.set([0x66, 0x74, 0x79, 0x70], 4); // 'ftyp' at offset 4
    expect(detectAudioContainer(m4a)).toBe('m4a');

    const wav = new Uint8Array(12);
    wav.set([0x52, 0x49, 0x46, 0x46], 0); // 'RIFF'
    wav.set([0x57, 0x41, 0x56, 0x45], 8); // 'WAVE'
    expect(detectAudioContainer(wav)).toBe('wav');

    const ogg = new Uint8Array([0x4f, 0x67, 0x67, 0x53, 0, 0, 0, 0]);
    expect(detectAudioContainer(ogg)).toBe('ogg');

    const flac = new Uint8Array([0x66, 0x4c, 0x61, 0x43, 0, 0, 0, 0]);
    expect(detectAudioContainer(flac)).toBe('flac');

    const unknown = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(detectAudioContainer(unknown)).toBe('unknown');
  });
});

describe('parseMp3FrameHeader', () => {
  it('computes the expected frame length for MPEG-1 Layer III 128kbps 44.1kHz', () => {
    const header = parseMp3FrameHeader(makeFrame(), 0);
    expect(header).not.toBeNull();
    expect(header?.frameLength).toBe(FRAME_LEN);
    expect(header?.bitrateKbps).toBe(128);
    expect(header?.sampleRate).toBe(44100);
  });

  it('rejects non-MPEG-sync bytes', () => {
    expect(parseMp3FrameHeader(new Uint8Array([0, 0, 0, 0]), 0)).toBeNull();
  });
});

describe('stripLeadingVbrHeaders', () => {
  it('drops a leading Xing frame and keeps the real audio frame', () => {
    const xing = makeFrame({ xing: true });
    const audio = makeFrame();
    const cleaned = stripLeadingVbrHeaders(concat(xing, audio));
    expect(cleaned.length).toBe(audio.length);
    expect(cleaned[0]).toBe(0xff);
    // ensure the Xing marker did not survive at the start
    expect(cleaned.length).toBe(FRAME_LEN);
  });

  it('drops a leading VBRI frame', () => {
    const vbri = makeFrame({ vbri: true });
    const audio = makeFrame();
    const cleaned = stripLeadingVbrHeaders(concat(vbri, audio));
    expect(cleaned.length).toBe(audio.length);
  });

  it('leaves a normal audio frame untouched', () => {
    const audio = makeFrame();
    expect(stripLeadingVbrHeaders(audio)).toBe(audio);
  });
});

describe('stripTrailingId3v1', () => {
  it('removes a trailing 128-byte ID3v1 TAG block', () => {
    const audio = makeFrame();
    const stripped = stripTrailingId3v1(concat(audio, id3v1Tag()));
    expect(stripped.length).toBe(audio.length);
  });

  it('keeps audio that merely ends with non-TAG bytes intact', () => {
    const audio = makeFrame();
    expect(stripTrailingId3v1(audio)).toBe(audio);
  });
});

describe('prepareMp3Stream', () => {
  it('strips ID3v2 + Xing header + ID3v1 in one pass', () => {
    const xing = makeFrame({ xing: true });
    const audio = makeFrame();
    const input = concat(id3v2Header(20), new Uint8Array(20), xing, audio, id3v1Tag());
    const out = prepareMp3Stream(input);
    expect(out.length).toBe(audio.length);
    expect(out[0]).toBe(0xff);
    expect(out[1]).toBe(0xfb);
    expect(detectAudioContainer(out)).toBe('mp3');
  });

  it('throws a descriptive error for M4A/M4B containers instead of mislabeling them as MP3', () => {
    const m4a = new Uint8Array(16);
    m4a.set([0x66, 0x74, 0x79, 0x70], 4);
    expect(() => prepareMp3Stream(m4a)).toThrow(/MP3/);
    expect(() => prepareMp3Stream(m4a)).toThrow(/M4A/);
  });

  it('throws for empty / corrupted payloads', () => {
    const headerOnly = concat(id3v2Header(4), new Uint8Array(4));
    expect(() => prepareMp3Stream(headerOnly)).toThrow();
  });
});
