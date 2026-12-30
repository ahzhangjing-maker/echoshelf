// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useModalEscape } from './useModalEscape';

function Harness({ active, onClose }: { active: boolean; onClose: () => void }) {
  useModalEscape(active, onClose);
  return null;
}

describe('useModalEscape', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('calls onClose and stops propagation when active and Escape is pressed', () => {
    const onClose = vi.fn();
    const bubbleListener = vi.fn();
    window.addEventListener('keydown', bubbleListener);

    const root = createRoot(container);
    act(() => {
      root.render(<Harness active onClose={onClose} />);
    });

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(bubbleListener).not.toHaveBeenCalled();

    act(() => {
      root.unmount();
    });
    window.removeEventListener('keydown', bubbleListener);
  });

  it('does not call onClose when inactive or for non-Escape keys', () => {
    const onClose = vi.fn();
    const root = createRoot(container);
    act(() => {
      root.render(<Harness active={false} onClose={onClose} />);
    });

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onClose).not.toHaveBeenCalled();

    act(() => {
      root.render(<Harness active onClose={onClose} />);
    });
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(onClose).not.toHaveBeenCalled();

    act(() => {
      root.unmount();
    });
  });

  it('always invokes the latest onClose callback without re-subscribing', () => {
    const first = vi.fn();
    const second = vi.fn();
    const root = createRoot(container);

    act(() => {
      root.render(<Harness active onClose={first} />);
    });
    act(() => {
      root.render(<Harness active onClose={second} />);
    });

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);

    act(() => {
      root.unmount();
    });
  });
});
