import { describe, it, expect } from 'vitest';
import { computeBossMaxHp, exposedFactor, expectedRoundMsFor, sizeFactor, medianClassDps, BOSS_HP_TUNING, CLASS_DPS } from './bossHp';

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
  const base = { classes: ['ranger', 'cleric', 'wizard'] as const, expectedRoundMs: 90_000 };
  it('scales with round length', () => {
    const hp = computeBossMaxHp(base);
    expect(Math.abs(computeBossMaxHp({ ...base, expectedRoundMs: 180_000 }) - hp * 2)).toBeLessThanOrEqual(1);
  });
  it('is class-aware: a damage class gives a tougher boss than a healer', () => {
    expect(computeBossMaxHp({ classes: ['sorcerer'], expectedRoundMs: 90_000 })).toBeGreaterThan(
      computeBossMaxHp({ classes: ['cleric'], expectedRoundMs: 90_000 }),
    );
  });
  it('falls back to the median class for unknown or missing classes', () => {
    const a = computeBossMaxHp({ classes: [null, undefined], expectedRoundMs: 90_000 });
    expect(a).toBeGreaterThan(computeBossMaxHp({ classes: ['cleric', 'cleric'], expectedRoundMs: 90_000 }));
    expect(a).toBeLessThan(computeBossMaxHp({ classes: ['sorcerer', 'sorcerer'], expectedRoundMs: 90_000 }));
  });
  it('sizes an unknown class as the median of the original ten', () => {
    expect(computeBossMaxHp({ classes: [null], expectedRoundMs: expectedRoundMsFor(undefined) })).toBe(1752);
  });
  it('ignores classes outside the original ten when taking the median', () => {
    const withNewSupport = { ...CLASS_DPS, newsupport: 1 };
    expect(medianClassDps(withNewSupport)).toBe(medianClassDps(CLASS_DPS));
    expect(medianClassDps(CLASS_DPS)).toBeCloseTo(15.575, 6);
  });
  it('normalises the boss multiplier to 5.8', () => {
    const hp = computeBossMaxHp(base);
    expect(computeBossMaxHp({ ...base, bossHpMultiplier: BOSS_HP_TUNING.referenceHpMultiplier })).toBe(hp);
    expect(Math.abs(computeBossMaxHp({ ...base, bossHpMultiplier: 11.6 }) - hp * 2)).toBeLessThanOrEqual(1);
  });
  it('is at least 1 with no voters', () => {
    expect(computeBossMaxHp({ classes: [], expectedRoundMs: 90_000 })).toBeGreaterThanOrEqual(1);
  });
  it('sizeFactor grows with party size and is clamped above 8', () => {
    expect(sizeFactor(8)).toBeGreaterThan(sizeFactor(5));
    expect(sizeFactor(5)).toBeGreaterThan(sizeFactor(2));
    expect(sizeFactor(20)).toBe(sizeFactor(8));
    expect(Object.keys(CLASS_DPS)).toHaveLength(11);
  });
});

describe('boss HP for exposers (60-15)', () => {
  const small = { classes: ['paladin', 'ranger'] as const, expectedRoundMs: 90_000 };
  const five = { classes: ['oathbreaker', 'cleric', 'ranger', 'rogue', 'wizard'] as const, expectedRoundMs: 90_000 };

  it.each([
    [small, 3336],
    [five, 15278],
  ])('leaves a party without exposers where it was', (input, hp) => {
    expect(computeBossMaxHp(input)).toBe(hp);
    expect(computeBossMaxHp({ ...input, exposers: 0 })).toBe(hp);
  });

  it.each([
    [1, 1.1],
    [2, 1.2],
    [3, 1.25],
    [8, 1.25],
  ])('%i exposers give a factor of %d, capped at full uptime (T-60-28)', (exposers, factor) => {
    expect(exposedFactor(exposers)).toBeCloseTo(factor, 10);
    const ratio = computeBossMaxHp({ ...five, exposers }) / computeBossMaxHp(five);
    expect(ratio).toBeCloseTo(factor, 3);
  });
});
