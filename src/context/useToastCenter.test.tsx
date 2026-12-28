// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useToastCenter, type ToastCenter } from './useToastCenter';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let latest: ToastCenter | null = null;

function Harness() {
  latest = useToastCenter();
  return null;
}

async function mount(): Promise<void> {
  await act(async () => {
    root.render(<Harness />);
  });
}

function current(): ToastCenter {
  if (!latest) throw new Error('hook not mounted');
  return latest;
}

describe('useToastCenter', () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    latest = null;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await mount();
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    vi.useRealTimers();
  });

  it('queues toasts, defaults the level to info and keeps at most four visible', async () => {
    await act(async () => {
      current().showToast('one');
    });
    let toasts = current().toasts;
    expect(toasts).toHaveLength(1);
    expect(toasts[0]).toMatchObject({ message: 'one', level: 'info' });
    expect(toasts[0].id).toBeTruthy();
    expect(toasts[0].createdAt).toBeTypeOf('number');

    await act(async () => {
      current().showToast('two', 'success');
      current().showToast('three', 'warning');
      current().showToast('four', 'error');
      current().showToast('five', 'info');
    });
    toasts = current().toasts;
    expect(toasts.map((t) => t.message)).toEqual(['two', 'three', 'four', 'five']);
    expect(toasts.map((t) => t.level)).toEqual(['success', 'warning', 'error', 'info']);
  });

  it('auto-dismisses info toasts after 3.4s and errors after 4.6s', async () => {
    await act(async () => {
      current().showToast('info message');
    });
    await act(async () => {
      vi.advanceTimersByTimeAsync(3399);
    });
    expect(current().toasts).toHaveLength(1);
    await act(async () => {
      vi.advanceTimersByTimeAsync(1);
    });
    expect(current().toasts).toHaveLength(0);

    await act(async () => {
      current().showToast('something broke', 'error');
    });
    await act(async () => {
      vi.advanceTimersByTimeAsync(3400);
    });
    expect(current().toasts).toHaveLength(1);
    await act(async () => {
      vi.advanceTimersByTimeAsync(1200);
    });
    expect(current().toasts).toHaveLength(0);
  });

  it('dismisses a toast manually and clears its pending timer', async () => {
    await act(async () => {
      current().showToast('first');
    });
    const id = current().toasts[0].id;
    await act(async () => {
      current().dismissToast(id);
    });
    expect(current().toasts).toHaveLength(0);
    // Unknown ids are ignored safely.
    await act(async () => {
      current().dismissToast('missing');
    });
    expect(current().toasts).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears pending timers on unmount', async () => {
    await act(async () => {
      current().showToast('pending');
      current().showToast('pending 2', 'error');
    });
    expect(vi.getTimerCount()).toBe(2);
    await act(async () => {
      root.unmount();
    });
    expect(vi.getTimerCount()).toBe(0);
    // Re-create a root so afterEach unmount does not double-unmount.
    root = createRoot(container);
  });
});
