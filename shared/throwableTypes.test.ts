import { describe, it, expect } from 'vitest';
import { THROWABLE_IDS, THROWABLE_NAMES, THROW_RULES } from './throwableTypes';

describe('throwable registry', () => {
  it('has exactly four items in order (D-09)', () => {
    expect(THROWABLE_IDS).toEqual(['tomato', 'pie', 'snowball', 'mug']);
  });

  it('names every item', () => {
    expect(THROWABLE_NAMES).toEqual({
      tomato: 'Tomato',
      pie: 'Pie',
      snowball: 'Snowball',
      mug: 'Mug',
    });
  });
});

describe('THROW_RULES', () => {
  it('keeps the server cooldown shorter than the client cooldown (D-06)', () => {
    expect(THROW_RULES.cooldownMs).toBe(2000);
    expect(THROW_RULES.serverCooldownMs).toBeLessThan(THROW_RULES.cooldownMs);
  });

  it('raises block chances with mastery, within 0.2 to 0.5 (D-18)', () => {
    const { Novice, Expert, Master } = THROW_RULES.blockChance;
    expect(Expert).toBeGreaterThan(Novice);
    expect(Master).toBeGreaterThan(Expert);
    for (const chance of [Novice, Expert, Master]) {
      expect(chance).toBeGreaterThanOrEqual(0.2);
      expect(chance).toBeLessThanOrEqual(0.5);
    }
  });

  it('sets the hit limit, unlock count and flip lock (D-05, D-07, D-17)', () => {
    expect(THROW_RULES.hitLimit).toBe(5);
    expect(THROW_RULES.hitWindowMs).toBe(10_000);
    expect(THROW_RULES.unlockTickets).toBe(3);
    expect(THROW_RULES.flipLockMs).toBe(1500);
  });
});
