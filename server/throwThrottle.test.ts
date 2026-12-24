import { describe, expect, it } from 'vitest';
import { THROW_LIMIT, THROW_PREFERENCE_LIMIT, createThrowLimiter } from './throwThrottle';

describe('throw throttle', () => {
  it('allows 3 throws in a burst and refuses the 4th', () => {
    const limiter = createThrowLimiter();
    for (let i = 0; i < 3; i++) expect(limiter.allow('throw_item', 0)).toBe(true);
    expect(limiter.allow('throw_item', 0)).toBe(false);
  });

  it('refills 2 throws a second', () => {
    const limiter = createThrowLimiter();
    for (let i = 0; i < 3; i++) limiter.allow('throw_item', 0);
    for (let i = 0; i < 2; i++) expect(limiter.allow('throw_item', 1000)).toBe(true);
    expect(limiter.allow('throw_item', 1000)).toBe(false);
  });

  it('lets ten quick preference changes through, so the server follows the switch', () => {
    const limiter = createThrowLimiter();
    for (let i = 0; i < 10; i++) expect(limiter.allow('set_throw_preference', 0)).toBe(true);
  });

  it('keeps the documented limits', () => {
    expect(THROW_LIMIT).toEqual({ capacity: 3, refillPerSec: 2 });
    expect(THROW_PREFERENCE_LIMIT).toEqual({ capacity: 10, refillPerSec: 5 });
  });
});
