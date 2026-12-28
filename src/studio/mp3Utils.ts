/**
 * Pure MP3 container detection & stream sanitization helpers.
 *
 * The audiobook export pipeline concatenates per-chapter / per-chunk MP3 streams and re-tags
 * them with ID3v2.3. Concatenating raw streams without cleaning them produces files with:
 * - stale leading VBR headers (Xing / Info / VBRI) that make decoders report the wrong
 *   duration or break seeking, and
 * - trailing ID3v1 (`TAG`) blocks in the middle of the merged stream.
 *
 * It also verifies the actual container magic before writing an `.mp3` file, so local
 * M4A / M4B / WAV / OGG / FLAC sources are never silently mislabeled as MP3.
 *
 * Zero external dependencies; safe to unit test on Node.
 */

import { stripId3v2Header } from './id3Writer';

export type AudioContainerKind =
  | 'mp3'
  | 'm4a'
  | 'wav'
  | 'ogg'
  | 'flac'
  | 'aac'
  | 'webm'
  | 'aiff'
  | 'unknown';

export interface Mp3FrameHeader {
  /** MPEG audio version: 1 (MPEG-1), 2 (MPEG-2), or 2.5 (MPEG-2.5) */
  version: 1 | 2 | 2.5;
  /** Audio layer: 1, 2, or 3 (Layer III = MP3) */
  layer: 1 | 2 | 3;
  bitrateKbps: number;
  sampleRate: number;
  padding: number;
  /** 0 = stereo, 1 = joint stereo, 2 = dual channel, 3 = mono */
  channelMode: number;
  frameLength: number;
}

const BITRATE_TABLE_MPEG1: Record<1 | 2 | 3, number[]> = {
  1: [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448, 0],
  2: [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384, 0],
  3: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0],
};

const BITRATE_TABLE_MPEG2: Record<1 | 2 | 3, number[]> = {
  1: [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256, 0],
  2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0],
  3: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0],
};

const SAMPLE_RATE_TABLE: Record<1 | 2 | 2.5, number[]> = {
  1: [44100, 48000, 32000, 0],
  2: [22050, 24000, 16000, 0],
  2.5: [11025, 12000, 8000, 0],
};

function asciiAt(bytes: Uint8Array, offset: number, len: number): string {
  if (offset < 0 || offset + len > bytes.length) return '';
  let out = '';
  for (let i = 0; i < len; i++) out += String.fromCharCode(bytes[offset + i]);
  return out;
}

/**
 * Parse an MPEG audio frame header at `offset`. Returns null when the bytes do not
 * form a valid Layer I/II/III frame header.
 */
export function parseMp3FrameHeader(bytes: Uint8Array, offset = 0): Mp3FrameHeader | null {
  if (offset < 0 || offset + 4 > bytes.length) return null;
  const b0 = bytes[offset];
  const b1 = bytes[offset + 1];
  const b2 = bytes[offset + 2];
  const b3 = bytes[offset + 3];

  // 11-bit frame sync
  if (b0 !== 0xff || (b1 & 0xe0) !== 0xe0) return null;

  const versionBits = (b1 >> 3) & 0x03;
  if (versionBits === 1) return null; // reserved
  const version: 1 | 2 | 2.5 = versionBits === 3 ? 1 : versionBits === 2 ? 2 : 2.5;

  const layerBits = (b1 >> 1) & 0x03;
  if (layerBits === 0) return null; // reserved (also excludes ADTS AAC, whose layer bits are 00)
  const layer: 1 | 2 | 3 = layerBits === 3 ? 1 : layerBits === 2 ? 2 : 3;

  const bitrateIndex = (b2 >> 4) & 0x0f;
  if (bitrateIndex === 0x0f) return null; // bad
  const sampleRateIndex = (b2 >> 2) & 0x03;
  if (sampleRateIndex === 3) return null; // reserved

  const padding = (b2 >> 1) & 0x01;
  const channelMode = (b3 >> 6) & 0x03;

  const bitrateTable = version === 1 ? BITRATE_TABLE_MPEG1 : BITRATE_TABLE_MPEG2;
  const bitrateKbps = bitrateTable[layer][bitrateIndex];
  if (!bitrateKbps) return null; // free-format bitrate is not supported

  const sampleRate = SAMPLE_RATE_TABLE[version][sampleRateIndex];
  if (!sampleRate) return null;

  let frameLength: number;
  if (layer === 1) {
    frameLength = Math.floor((12 * bitrateKbps * 1000) / sampleRate + padding) * 4;
  } else if (layer === 3 && version !== 1) {
    frameLength = Math.floor((72 * bitrateKbps * 1000) / sampleRate) + padding;
  } else {
    frameLength = Math.floor((144 * bitrateKbps * 1000) / sampleRate) + padding;
  }
  if (frameLength < 4) return null;

  return { version, layer, bitrateKbps, sampleRate, padding, channelMode, frameLength };
}

/**
 * Detect the real audio container from its magic bytes (ID3v2 prefix is skipped for MP3/AAC).
 */
export function detectAudioContainer(bytes: Uint8Array): AudioContainerKind {
  if (!bytes || bytes.length < 4) return 'unknown';

  const magic4 = asciiAt(bytes, 0, 4);
  if (bytes.length >= 12 && asciiAt(bytes, 4, 4) === 'ftyp') return 'm4a';
  if (magic4 === 'RIFF' && asciiAt(bytes, 8, 4) === 'WAVE') return 'wav';
  if (magic4 === 'OggS') return 'ogg';
  if (magic4 === 'fLaC') return 'flac';
  if (magic4 === 'FORM' && (asciiAt(bytes, 8, 4) === 'AIFF' || asciiAt(bytes, 8, 4) === 'AIFC')) {
    return 'aiff';
  }
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return 'webm';
  }

  const audio = stripId3v2Header(bytes);
  if (parseMp3FrameHeader(audio, 0)) return 'mp3';
  // ADTS AAC: 12-bit sync (0xFFF) with layer bits 00
  if (audio.length >= 2 && audio[0] === 0xff && (audio[1] & 0xf6) === 0xf0) return 'aac';

  return 'unknown';
}

export function describeAudioContainer(kind: AudioContainerKind): string {
  switch (kind) {
    case 'm4a':
      return 'M4A/M4B/MP4 容器';
    case 'wav':
      return 'WAV 容器';
    case 'ogg':
      return 'OGG 容器';
    case 'flac':
      return 'FLAC 容器';
    case 'aac':
      return 'AAC 容器';
    case 'webm':
      return 'WebM 容器';
    case 'aiff':
      return 'AIFF 容器';
    case 'mp3':
      return 'MP3';
    default:
      return '未知格式';
  }
}

/** Remove a trailing 128-byte ID3v1 `TAG` block (if present). */
export function stripTrailingId3v1(bytes: Uint8Array): Uint8Array {
  if (bytes.length >= 128) {
    const tagStart = bytes.length - 128;
    if (
      bytes[tagStart] === 0x54 && // 'T'
      bytes[tagStart + 1] === 0x41 && // 'A'
      bytes[tagStart + 2] === 0x47 // 'G'
    ) {
      return bytes.subarray(0, tagStart);
    }
  }
  return bytes;
}

function isVbrInfoFrame(bytes: Uint8Array, frameOffset: number, header: Mp3FrameHeader): boolean {
  // Side info size depends on MPEG version + channel mode; Xing/Info sits right after it.
  const sideInfoSize =
    header.version === 1
      ? header.channelMode === 3
        ? 17
        : 32
      : header.channelMode === 3
        ? 9
        : 17;
  const xingOffset = frameOffset + 4 + sideInfoSize;
  if (xingOffset + 4 <= bytes.length) {
    const tag = asciiAt(bytes, xingOffset, 4);
    if (tag === 'Xing' || tag === 'Info') return true;
  }
  // VBRI header is always 32 bytes after the frame header
  const vbriOffset = frameOffset + 4 + 32;
  if (vbriOffset + 4 <= bytes.length && asciiAt(bytes, vbriOffset, 4) === 'VBRI') {
    return true;
  }
  return false;
}

/**
 * Drop leading VBR header frames (Xing / Info / VBRI). These are valid MPEG frames carrying
 * stream metadata; leaving them mid-stream corrupts duration / seek calculations.
 */
export function stripLeadingVbrHeaders(bytes: Uint8Array): Uint8Array {
  let pos = 0;
  for (let guard = 0; guard < 4; guard++) {
    const header = parseMp3FrameHeader(bytes, pos);
    if (!header) break;
    if (!isVbrInfoFrame(bytes, pos, header)) break;
    pos += header.frameLength;
  }
  return pos === 0 ? bytes : bytes.subarray(pos);
}

/**
 * Validate that `bytes` is a real MP3 stream and return a clean, concatenation-safe view:
 * ID3v2 header, leading Xing/Info/VBRI frames and trailing ID3v1 tag are stripped.
 * Throws a descriptive error for non-MP3 containers (M4A/M4B/WAV/OGG/FLAC/...).
 */
export function prepareMp3Stream(bytes: Uint8Array): Uint8Array {
  const container = detectAudioContainer(bytes);
  if (container !== 'mp3') {
    throw new Error(
      `音频不是有效的 MP3 格式（检测到 ${describeAudioContainer(container)}），无法拼接导出为 MP3。`
    );
  }

  let audio = stripId3v2Header(bytes);
  audio = stripTrailingId3v1(audio);
  audio = stripLeadingVbrHeaders(audio);

  if (!parseMp3FrameHeader(audio, 0)) {
    throw new Error('MP3 音频数据为空或已损坏，无法拼接导出。');
  }
  return audio;
}
