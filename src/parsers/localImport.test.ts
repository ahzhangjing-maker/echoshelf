import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  normalizeImportedText,
  probeAudioDuration,
  splitTextIntoChapters,
} from './localImport';

const originalCreate = URL.createObjectURL;
const originalRevoke = URL.revokeObjectURL;

afterEach(() => {
  URL.createObjectURL = originalCreate;
  URL.revokeObjectURL = originalRevoke;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('probeAudioDuration timeout guard', () => {
  it('resolves 0 after timeout and revokes the ObjectURL when Audio never fires events', async () => {
    vi.useFakeTimers();
    const create = vi.fn(() => 'blob:stuck');
    const revoke = vi.fn();
    URL.createObjectURL = create as typeof URL.createObjectURL;
    URL.revokeObjectURL = revoke;
    vi.stubGlobal(
      'Audio',
      class {
        preload = '';
        src = '';
        onloadedmetadata: (() => void) | null = null;
        onerror: (() => void) | null = null;
      }
    );

    const promise = probeAudioDuration(new Blob(['x']), 6000);
    expect(create).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5999);
    expect(revoke).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await expect(promise).resolves.toBe(0);
    expect(revoke).toHaveBeenCalledWith('blob:stuck');
  });

  it('resolves metadata duration and cleans up', async () => {
    const revoke = vi.fn();
    URL.createObjectURL = (() => 'blob:ok') as typeof URL.createObjectURL;
    URL.revokeObjectURL = revoke;
    vi.stubGlobal(
      'Audio',
      class {
        preload = '';
        onloadedmetadata: (() => void) | null = null;
        onerror: (() => void) | null = null;
        duration = 123.4;
        set src(_v: string) {
          setTimeout(() => this.onloadedmetadata?.(), 0);
        }
        get src() {
          return '';
        }
      }
    );

    await expect(probeAudioDuration(new Blob(['x']), 6000)).resolves.toBe(123);
    expect(revoke).toHaveBeenCalledWith('blob:ok');
  });
});

describe('normalizeImportedText & Chinese chapter detection', () => {
  it('strips invisible control/zero-width chars and collapses excessive blank lines', () => {
    const raw = '\uFEFF第一段\u200B内容\u0007\r\n\r\n\r\n\r\n第二段\u00AD文字   \n\n\n第三段';
    expect(normalizeImportedText(raw)).toBe('第一段内容\n\n第二段文字\n\n第三段');
  });

  it('recognizes indented Chinese chapter titles, 卷/番外/后记 headings', () => {
    const raw = [
      '　　楔子 江南夜雨',
      '开篇段落。',
      '',
      '',
      '',
      '　　第 1 章 初入长安',
      '第一章正文。',
      '卷二 风起云涌',
      '卷二正文。',
      '番外 故人归',
      '番外正文。',
    ].join('\n');
    const chapters = splitTextIntoChapters(raw, '测试小说', { normalizeText: true });
    expect(chapters.map((c) => c.title)).toEqual([
      '楔子 江南夜雨',
      '第 1 章 初入长安',
      '卷二 风起云涌',
      '番外 故人归',
    ]);
  });
});
