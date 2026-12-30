// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useOnlineStatus } from './useOnlineStatus';

function StatusBadge() {
  const isOnline = useOnlineStatus();
  return <span data-testid="status">{isOnline ? 'online' : 'offline'}</span>;
}

describe('useOnlineStatus', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('reacts to browser offline and online events', () => {
    const root = createRoot(container);
    act(() => {
      root.render(<StatusBadge />);
    });

    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(container.textContent).toBe('offline');

    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(container.textContent).toBe('online');

    act(() => {
      root.unmount();
    });
  });
});
