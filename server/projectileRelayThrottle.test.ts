import { describe, expect, it } from 'vitest';
import { PROJECTILE_RELAY_LIMIT, createProjectileRelayLimiter } from './projectileRelayThrottle';

describe('projectile relay throttle', () => {
  it('allows 8 relays in a burst and refuses the 9th', () => {
    const limiter = createProjectileRelayLimiter();
    for (let i = 0; i < 8; i++) expect(limiter.allow('player_projectile', 0)).toBe(true);
    expect(limiter.allow('player_projectile', 0)).toBe(false);
  });

  it('refills 8 relays after a second', () => {
    const limiter = createProjectileRelayLimiter();
    for (let i = 0; i < 8; i++) limiter.allow('player_projectile', 0);
    for (let i = 0; i < 8; i++) expect(limiter.allow('player_projectile', 1000)).toBe(true);
    expect(limiter.allow('player_projectile', 1000)).toBe(false);
  });

  it('keeps the documented limit', () => {
    expect(PROJECTILE_RELAY_LIMIT).toEqual({ capacity: 8, refillPerSec: 8 });
  });
});
