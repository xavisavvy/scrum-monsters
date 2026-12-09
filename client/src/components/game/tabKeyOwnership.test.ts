/**
 * UAT bug #2: BattleScreen and PlayerController both handled Tab on window.
 * On a real key press React flushes the first listener's state update before
 * the next listener runs; PlayerController re-registered its listener
 * mid-dispatch and its Tab handler was skipped, so "Hit Tab for controls"
 * never worked in a team battle. Tab now has one owner: PlayerController's
 * controls modal. This guard fails if another client file starts handling it.
 */
import { describe, it, expect } from 'vitest';

const sources = import.meta.glob(['../../**/*.{ts,tsx}', '!../../**/*.test.{ts,tsx}'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

describe('Tab key ownership', () => {
  it('reads the client sources', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(50);
  });

  it('is handled only by PlayerController', () => {
    const handlers = Object.entries(sources)
      .filter(([, code]) => /(?:\.key|\.code)\s*===\s*['"]Tab['"]/.test(code))
      .map(([path]) => path.split('/').pop());

    expect(handlers).toEqual(['PlayerController.tsx']);
  });
});
