import { afterEach, describe, expect, it, vi } from 'vitest';
import { probeAudioDuration } from './localImport';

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
