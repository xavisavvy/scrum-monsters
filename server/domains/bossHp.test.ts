import { describe, it, expect } from 'vitest';
import { computeBossMaxHp, expectedRoundMsFor, BOSS_HP_TUNING } from './bossHp';

describe('expectedRoundMsFor', () => {
  it('defaults to 90 s', () => {
    expect(expectedRoundMsFor(undefined)).toBe(90_000);
  });
  it('is half the voting timer, clamped 45-300 s', () => {
    expect(expectedRoundMsFor({ enabled: true, durationMinutes: 5 } as never)).toBe(150_000);
    expect(expectedRoundMsFor({ enabled: true, durationMinutes: 1 } as never)).toBe(45_000);
    expect(expectedRoundMsFor({ enabled: true, durationMinutes: 10 } as never)).toBe(300_000);
  });
});

describe('computeBossMaxHp', () => {
  const base = { voters: 4, expectedRoundMs: 90_000 };
  it('scales with voters and round length', () => {
    const hp = computeBossMaxHp(base);
    expect(Math.abs(computeBossMaxHp({ ...base, voters: 8 }) - hp * 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(computeBossMaxHp({ ...base, expectedRoundMs: 180_000 }) - hp * 2)).toBeLessThanOrEqual(1);
  });
  it('normalises the boss multiplier to 5.8', () => {
    const hp = computeBossMaxHp(base);
    expect(computeBossMaxHp({ ...base, bossHpMultiplier: BOSS_HP_TUNING.referenceHpMultiplier })).toBe(hp);
    expect(Math.abs(computeBossMaxHp({ ...base, bossHpMultiplier: 11.6 }) - hp * 2)).toBeLessThanOrEqual(1);
  });
  it('is at least 1', () => {
    expect(computeBossMaxHp({ voters: 0, expectedRoundMs: 90_000 })).toBeGreaterThanOrEqual(1);
  });
});
