// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { matchesShortcut } from './contextHelpers';

function keydown(init: KeyboardEventInit): KeyboardEvent {
  return new KeyboardEvent('keydown', init);
}

describe('matchesShortcut', () => {
  it('matches positional bindings by code rather than key', () => {
    // Space often reports key === ' ' while the layout-independent code stays 'Space'.
    expect(matchesShortcut(keydown({ code: 'Space', key: ' ' }), 'Space')).toBe(true);
    expect(matchesShortcut(keydown({ code: 'ArrowLeft', key: 'ArrowLeft' }), 'ArrowLeft')).toBe(
      true
    );
    expect(matchesShortcut(keydown({ code: 'ArrowRight', key: 'ArrowLeft' }), 'ArrowLeft')).toBe(
      false
    );
  });

  it('matches character bindings case-insensitively', () => {
    expect(matchesShortcut(keydown({ code: 'KeyB', key: 'b' }), 'b')).toBe(true);
    expect(matchesShortcut(keydown({ code: 'KeyB', key: 'B' }), 'b')).toBe(true);
    expect(matchesShortcut(keydown({ code: 'BracketLeft', key: '[' }), '[')).toBe(true);
    expect(matchesShortcut(keydown({ code: 'KeyB', key: 'b' }), 'f')).toBe(false);
  });

  it('returns false for an unbound shortcut', () => {
    expect(matchesShortcut(keydown({ code: 'Space', key: ' ' }), '')).toBe(false);
  });
});
