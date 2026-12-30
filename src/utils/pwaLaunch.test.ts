import { describe, expect, it } from 'vitest';
import { parsePwaLaunchParams } from './pwaLaunch';

describe('parsePwaLaunchParams (PWA shortcuts & share_target)', () => {
  it('parses valid PWA shortcut tab and rejects unknown tab names', () => {
    expect(parsePwaLaunchParams('?tab=podcasts')).toEqual({ tab: 'podcasts' });
    expect(parsePwaLaunchParams('?tab=player')).toEqual({ tab: 'player' });
    expect(parsePwaLaunchParams('?tab=not-a-tab')).toEqual({});
  });

  it('extracts shared URL from share_url or Android share_text and routes to import tab', () => {
    expect(
      parsePwaLaunchParams(
        '?share_title=Great+Article&share_text=Check+this+out+https%3A%2F%2Fexample.com%2Fpost'
      )
    ).toEqual({
      tab: 'import',
      sharedTitle: 'Great Article',
      sharedText: 'Check this out https://example.com/post',
      sharedUrl: 'https://example.com/post',
    });

    // Rejects non-http protocols
    expect(parsePwaLaunchParams('?share_url=javascript:alert(1)')).toEqual({});
  });
});
