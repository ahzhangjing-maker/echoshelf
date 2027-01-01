// @vitest-environment happy-dom
import { act, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { useModalFocusTrap } from './useModalFocusTrap';

function TestModal({ open, id }: { open: boolean; id: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useModalFocusTrap(open, ref);
  if (!open) return null;
  return (
    <div ref={ref} role="dialog" data-testid={id}>
      <button type="button" data-testid={`${id}-first`}>
        First
      </button>
      <button type="button" data-testid={`${id}-last`}>
        Last
      </button>
    </div>
  );
}

describe('useModalFocusTrap', () => {
  let container: HTMLDivElement | null = null;
  let root: ReturnType<typeof createRoot> | null = null;

  afterEach(() => {
    if (root) {
      act(() => root?.unmount());
      root = null;
    }
    container?.remove();
    container = null;
  });

  it('wraps Tab and Shift+Tab within modal and restores focus on close', async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    const trigger = document.createElement('button');
    trigger.textContent = 'Trigger';
    document.body.appendChild(trigger);
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    await act(async () => {
      root?.render(<TestModal open={true} id="m1" />);
      await new Promise((r) => setTimeout(r, 20));
    });

    const first = container.querySelector('[data-testid="m1-first"]') as HTMLButtonElement;
    const last = container.querySelector('[data-testid="m1-last"]') as HTMLButtonElement;
    expect(first).not.toBeNull();
    expect(last).not.toBeNull();

    // Tab from last wraps to first
    last.focus();
    expect(document.activeElement).toBe(last);
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    });
    expect(document.activeElement).toBe(first);

    // Shift+Tab from first wraps to last
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true })
      );
    });
    expect(document.activeElement).toBe(last);

    // Closing restores focus to trigger
    await act(async () => {
      root?.render(<TestModal open={false} id="m1" />);
    });
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });

  it('lets only the topmost stacked modal trap Tab focus', async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => {
      root?.render(
        <>
          <TestModal open={true} id="outer" />
          <TestModal open={true} id="inner" />
        </>
      );
      await new Promise((r) => setTimeout(r, 20));
    });

    const innerFirst = container.querySelector('[data-testid="inner-first"]') as HTMLButtonElement;
    const innerLast = container.querySelector('[data-testid="inner-last"]') as HTMLButtonElement;
    innerLast.focus();

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    });
    // Must wrap inside inner modal, never yanked back to outer modal
    expect(document.activeElement).toBe(innerFirst);
  });
});
