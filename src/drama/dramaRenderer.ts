import type { Book, PronunciationRule, TTSEngineConfig } from '../types/book';
import type { DramaRoleCast, DramaScriptLine } from './scriptParser';
import type { AmbientPresetId } from './ambientAudio';
import { synthesizeAudioWithRetry } from '../tts/manager';
import { applyPronunciationRules } from '../tts/pronunciation';
import { isTauriDesktop } from '../utils/nativeFetch';
import { resolveCoverImageBytes, writeId3v2Tag } from '../studio/id3Writer';
import { prepareMp3Stream } from '../studio/mp3Utils';
import { sanitizeFilename } from '../studio/audiobookBuilder';

function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const dataSize = numFrames * numChannels * bytesPerSample;
  const out = new ArrayBuffer(44 + dataSize);
  const view = new DataView(out);

  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([out], { type: 'audio/wav' });
}

function generateProceduralAmbientSamples(
  preset: AmbientPresetId,
  length: number,
  sampleRate: number,
  volume: number
): Float32Array {
  const out = new Float32Array(length);
  if (preset === 'off') return out;
  const gain = Math.max(0.02, Math.min(0.45, volume));

  if (preset === 'tranquil') {
    const freqs = [174.61, 220.0, 261.63];
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      let v = 0;
      for (const f of freqs) v += Math.sin(2 * Math.PI * f * t);
      out[i] = (v / freqs.length) * gain * 0.25;
    }
    return out;
  }

  // Filtered pink/brown noise for rain, fireplace, night-wind
  let b0 = 0, b1 = 0, b2 = 0, lastBrown = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    if (preset === 'fireplace') {
      lastBrown = (lastBrown + 0.02 * white) / 1.02;
      out[i] = lastBrown * gain * 1.4;
    } else if (preset === 'night-wind') {
      const lfo = 0.6 + 0.4 * Math.sin((2 * Math.PI * 0.14 * i) / sampleRate);
      b0 = 0.98 * b0 + white * 0.08;
      out[i] = b0 * gain * lfo * 0.9;
    } else {
      // rain
      b0 = 0.997 * b0 + white * 0.045;
      b1 = 0.985 * b1 + white * 0.06;
      b2 = 0.95 * b2 + white * 0.09;
      out[i] = (b0 + b1 + b2) * gain * 0.45;
    }
  }
  return out;
}

/**
 * Render an entire multi-character Radio Drama chapter to downloadable audio:
 * - When ambientPreset === 'off': outputs clean ID3v2.3-tagged MP3 with cover art.
 * - When ambientPreset !== 'off': decodes synthesized role voices via Web Audio, mixes the chosen
 *   offline procedural ambient soundscape seamlessly underneath, and exports a 16-bit WAV master.
 */
export async function renderAndExportDramaAudio(params: {
  book: Book;
  chapterTitle: string;
  lines: DramaScriptLine[];
  roles: DramaRoleCast[];
  ambientPreset: AmbientPresetId;
  ambientVolume: number;
  ttsConfig: TTSEngineConfig;
  pronunciationRules?: PronunciationRule[];
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
}): Promise<{ filename: string; sizeBytes: number; format: 'mp3' | 'wav' }> {
  const {
    book,
    chapterTitle,
    lines,
    roles,
    ambientPreset,
    ambientVolume,
    ttsConfig,
    pronunciationRules,
    signal,
  } = params;

  const throwIfAborted = () => {
    if (signal?.aborted) throw new DOMException('已取消广播剧导出', 'AbortError');
  };

  const canUseDesktopNeural = isTauriDesktop();
  if (!canUseDesktopNeural && !ttsConfig.compatBaseUrl.trim()) {
    throw new Error('请先在 AI 音色工坊配置本地 Kokoro-FastAPI / Piper 接口，或在桌面客户端启用内置免费神经语音。');
  }
  if (lines.length === 0) {
    throw new Error('当前章节没有可合成的广播剧台词。');
  }

  const roleMap = new Map(roles.map((r) => [r.role, r]));
  const mp3Blobs: Blob[] = [];

  for (let i = 0; i < lines.length; i++) {
    throwIfAborted();
    params.onProgress?.(i, lines.length);
    const line = lines[i];
    const cast = roleMap.get(line.role);
    const spokenLine = applyPronunciationRules(line.text, pronunciationRules ?? [], book.id);
    const { blob } = await synthesizeAudioWithRetry(
      spokenLine,
      {
        voiceId:
          cast?.voiceId ||
          (ttsConfig.primaryEngine === 'desktop-neural'
            ? ttsConfig.desktopNeuralVoice || 'zh-CN-XiaoxiaoNeural'
            : ttsConfig.compatDefaultVoice || 'zf_xiaobei'),
        lang: book.language || 'zh-CN',
        rate: cast?.rate ?? 1.0,
        pitch: cast?.pitch ?? 1.0,
        emotion: line.emotion || cast?.emotion,
        format: 'mp3',
      },
      ttsConfig,
      signal
    );
    mp3Blobs.push(blob);
  }
  params.onProgress?.(lines.length, lines.length);
  throwIfAborted();

  const baseName = `${sanitizeFilename(book.title)}-${sanitizeFilename(chapterTitle)}-广播剧`;

  // Path 1: No ambient soundscape -> fast zero-reencode ID3v2.3 tagged MP3
  if (ambientPreset === 'off') {
    const parts: Uint8Array[] = [];
    for (const b of mp3Blobs) {
      const bytes = new Uint8Array(await b.arrayBuffer());
      parts.push(prepareMp3Stream(bytes));
    }
    const totalLen = parts.reduce((s, p) => s + p.length, 0);
    const merged = new Uint8Array(totalLen);
    let pos = 0;
    for (const p of parts) {
      merged.set(p, pos);
      pos += p.length;
    }
    const cover = await resolveCoverImageBytes(book.coverUrl);
    const tagged = writeId3v2Tag(merged, {
      title: `${chapterTitle}（广播剧）`,
      artist: book.author,
      album: book.title,
      genre: 'Radio Drama',
      coverBytes: cover?.bytes,
      coverMime: cover?.mime,
    });
    const outBlob = new Blob([tagged.buffer as ArrayBuffer], { type: 'audio/mpeg' });
    triggerDownload(outBlob, `${baseName}.mp3`);
    return { filename: `${baseName}.mp3`, sizeBytes: outBlob.size, format: 'mp3' };
  }

  // Path 2: Mix multi-role voices + procedural ambient soundscape via OfflineAudioContext -> WAV.
  // Two sequential passes release decoded buffers between lines so peak memory stays bounded.
  const AudioCtx =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  const gapSec = 0.25;
  let totalSec = 0.5;

  // Pass 1: measure durations only (decoded buffers are dropped each iteration).
  {
    const probeCtx = new AudioCtx();
    try {
      for (const b of mp3Blobs) {
        throwIfAborted();
        const ab = await b.arrayBuffer();
        const decoded = await probeCtx.decodeAudioData(ab.slice(0));
        totalSec += decoded.duration + gapSec;
      }
    } finally {
      await probeCtx.close().catch(() => {});
    }
  }

  throwIfAborted();
  const targetRate = 24000;
  const totalSamples = Math.ceil(totalSec * targetRate);
  const offline = new OfflineAudioContext(1, totalSamples, targetRate);

  // Mix background ambient track
  const ambientBuf = offline.createBuffer(1, totalSamples, targetRate);
  ambientBuf
    .getChannelData(0)
    .set(generateProceduralAmbientSamples(ambientPreset, totalSamples, targetRate, ambientVolume));
  const ambientSrc = offline.createBufferSource();
  ambientSrc.buffer = ambientBuf;
  ambientSrc.connect(offline.destination);
  ambientSrc.start(0);

  // Pass 2: decode one line at a time and schedule it immediately.
  let cursor = 0.2;
  {
    const schedCtx = new AudioCtx();
    try {
      for (const b of mp3Blobs) {
        throwIfAborted();
        const ab = await b.arrayBuffer();
        const buf = await schedCtx.decodeAudioData(ab.slice(0));
        const src = offline.createBufferSource();
        src.buffer = buf;
        src.connect(offline.destination);
        src.start(cursor);
        cursor += buf.duration + gapSec;
      }
    } finally {
      await schedCtx.close().catch(() => {});
    }
  }
  throwIfAborted();

  const rendered = await offline.startRendering();
  throwIfAborted();
  const wavBlob = encodeAudioBufferToWav(rendered);
  triggerDownload(wavBlob, `${baseName}.wav`);
  return { filename: `${baseName}.wav`, sizeBytes: wavBlob.size, format: 'wav' };
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
