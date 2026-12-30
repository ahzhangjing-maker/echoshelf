// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { copyTextToClipboard, exportBinaryFile, exportTextFile } from './exportHelper';

const { saveDesktopTextFileMock } = vi.hoisted(() => ({
  saveDesktopTextFileMock: vi.fn<(filename: string, content: string) => Promise<string>>(),
}));

vi.mock('./desktopBridge', () => ({
  saveDesktopTextFile: saveDesktopTextFileMock,
}));

interface ShareCall {
  title?: string;
  files?: File[];
}

describe('exportHelper', () => {
  let writeText: ReturnType<typeof vi.fn>;
  let canShare: ReturnType<typeof vi.fn>;
  let share: ReturnType<typeof vi.fn>;
  let execCommand: ReturnType<typeof vi.fn>;
  let createObjectURL: ReturnType<typeof vi.fn<(obj: Blob | MediaSource) => string>>;
  let revokeObjectURL: ReturnType<typeof vi.fn<(url: string) => void>>;
  let clickedAnchors: HTMLAnchorElement[];
  const originalAnchorClick = HTMLAnchorElement.prototype.click;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  function setNavigatorProp(name: string, value: unknown): void {
    Object.defineProperty(navigator, name, {
      configurable: true,
      writable: true,
      value,
    });
  }

  beforeEach(() => {
    vi.useFakeTimers();
    writeText = vi.fn().mockResolvedValue(undefined);
    canShare = vi.fn().mockReturnValue(true);
    share = vi.fn().mockResolvedValue(undefined);
    execCommand = vi.fn().mockReturnValue(true);
    createObjectURL = vi.fn<(obj: Blob | MediaSource) => string>().mockReturnValue(
      'blob:echoshelf-test'
    );
    revokeObjectURL = vi.fn<(url: string) => void>();
    clickedAnchors = [];

    setNavigatorProp('clipboard', { writeText });
    setNavigatorProp('canShare', canShare);
    setNavigatorProp('share', share);
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      writable: true,
      value: execCommand,
    });
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
    HTMLAnchorElement.prototype.click = function () {
      clickedAnchors.push(this);
    };
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
    delete (window as unknown as Record<string, unknown>).__TAURI__;
    delete (window as unknown as Record<string, unknown>).Capacitor;
    saveDesktopTextFileMock.mockReset();
  });

  afterEach(() => {
    HTMLAnchorElement.prototype.click = originalAnchorClick;
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    vi.useRealTimers();
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
    delete (window as unknown as Record<string, unknown>).Capacitor;
  });

  describe('copyTextToClipboard', () => {
    it('uses the async clipboard API when available', async () => {
      await expect(copyTextToClipboard('hello')).resolves.toBe(true);
      expect(writeText).toHaveBeenCalledWith('hello');
      expect(execCommand).not.toHaveBeenCalled();
    });

    it('falls back to a hidden textarea and document.execCommand', async () => {
      writeText.mockRejectedValueOnce(new Error('denied'));
      await expect(copyTextToClipboard('fallback text')).resolves.toBe(true);
      expect(execCommand).toHaveBeenCalledWith('copy');
      expect(document.querySelector('textarea')).toBeNull();
    });

    it('returns false when both clipboard and textarea copy fail', async () => {
      setNavigatorProp('clipboard', undefined);
      execCommand.mockReturnValueOnce(false);
      await expect(copyTextToClipboard('cannot copy')).resolves.toBe(false);

      execCommand.mockImplementationOnce(() => {
        throw new Error('execCommand unavailable');
      });
      await expect(copyTextToClipboard('still cannot copy')).resolves.toBe(false);
    });
  });

  describe('exportTextFile', () => {
    it('writes through the native desktop dialog in Tauri without touching the clipboard', async () => {
      (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
      saveDesktopTextFileMock.mockResolvedValueOnce('saved');
      await expect(exportTextFile('notes.md', '# Notes', 'text/markdown')).resolves.toBe('saved');
      expect(saveDesktopTextFileMock).toHaveBeenCalledWith('notes.md', '# Notes');
      expect(writeText).not.toHaveBeenCalled();
      expect(clickedAnchors).toHaveLength(0);

      saveDesktopTextFileMock.mockResolvedValueOnce('cancelled');
      await expect(exportTextFile('notes.md', '# Notes', 'text/markdown')).resolves.toBe(
        'cancelled'
      );
      expect(clickedAnchors).toHaveLength(0);
    });

    it('falls back to browser download when the native save dialog fails', async () => {
      (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
      saveDesktopTextFileMock.mockRejectedValueOnce(new Error('dialog failed'));
      await expect(exportTextFile('notes.md', '# Notes', 'text/markdown')).resolves.toBe(
        'downloaded'
      );
      expect(clickedAnchors).toHaveLength(1);
      expect(clickedAnchors[0].download).toBe('notes.md');
      expect(writeText).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1500);
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:echoshelf-test');
    });

    it('uses the mobile share sheet with a File when available', async () => {
      (window as unknown as Record<string, unknown>).Capacitor = {};
      await expect(exportTextFile('story.txt', '正文', 'text/plain')).resolves.toBe('shared');
      expect(share).toHaveBeenCalledTimes(1);
      const payload = share.mock.calls[0][0] as ShareCall;
      expect(payload.title).toBe('story.txt');
      expect(payload.files?.[0]).toBeInstanceOf(File);
      expect(payload.files?.[0].name).toBe('story.txt');
      expect(clickedAnchors).toHaveLength(0);
      expect(writeText).not.toHaveBeenCalled();
    });

    it('stops without downloading or copying when the user cancels the share sheet', async () => {
      (window as unknown as Record<string, unknown>).Capacitor = {};
      share.mockRejectedValueOnce(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      await expect(exportTextFile('story.txt', '正文', 'text/plain')).resolves.toBe('cancelled');
      expect(clickedAnchors).toHaveLength(0);
      expect(writeText).not.toHaveBeenCalled();
    });

    it('falls back to clipboard copy in Capacitor WebViews when sharing is unsupported or fails', async () => {
      (window as unknown as Record<string, unknown>).Capacitor = {};
      canShare.mockReturnValueOnce(false);
      await expect(exportTextFile('story.txt', '正文', 'text/plain')).resolves.toBe('copied');
      expect(share).not.toHaveBeenCalled();
      expect(clickedAnchors).toHaveLength(1);
      expect(writeText).toHaveBeenCalledWith('正文');

      share.mockRejectedValueOnce(new Error('share unavailable'));
      await expect(exportTextFile('story.txt', '正文', 'text/plain')).resolves.toBe('copied');
      expect(share).toHaveBeenCalledTimes(1);
    });

    it('returns downloaded when the Capacitor clipboard copy also fails', async () => {
      (window as unknown as Record<string, unknown>).Capacitor = {};
      canShare.mockReturnValueOnce(false);
      writeText.mockRejectedValueOnce(new Error('clipboard denied'));
      execCommand.mockReturnValueOnce(false);
      await expect(exportTextFile('story.txt', '正文', 'text/plain')).resolves.toBe('downloaded');
      expect(clickedAnchors).toHaveLength(1);
    });

    it('returns cancelled when browser download cannot be started', async () => {
      createObjectURL.mockImplementationOnce(() => {
        throw new Error('blob unavailable');
      });
      await expect(exportTextFile('story.txt', '正文', 'text/plain')).resolves.toBe('cancelled');
      expect(clickedAnchors).toHaveLength(0);
      expect(writeText).not.toHaveBeenCalled();
    });
  });

  describe('exportBinaryFile', () => {
    it('shares PNG blob via native Web Share API on Capacitor and respects user cancellation', async () => {
      (window as unknown as Record<string, unknown>).Capacitor = {};
      const blob = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });

      await expect(exportBinaryFile('poster.png', blob)).resolves.toBe('shared');
      expect(share).toHaveBeenCalledTimes(1);
      expect(clickedAnchors).toHaveLength(0);

      share.mockRejectedValueOnce(Object.assign(new Error('cancelled'), { name: 'AbortError' }));
      await expect(exportBinaryFile('poster.png', blob)).resolves.toBe('cancelled');
      expect(clickedAnchors).toHaveLength(0);
    });

    it('falls back to DOM-attached anchor download on desktop browsers', async () => {
      const blob = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });
      await expect(exportBinaryFile('poster.png', blob)).resolves.toBe('downloaded');
      expect(clickedAnchors).toHaveLength(1);
    });
  });
});
