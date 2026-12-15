import { beforeEach, describe, expect, it } from 'vitest';
import {
  canAdmitOther,
  liveProjectileCount,
  otherOverflow,
  registerProjectile,
  releaseProjectile,
  resetProjectileBudgetForTests,
} from './projectileBudget';

describe('projectileBudget', () => {
  beforeEach(() => resetProjectileBudgetForTests());

  it('never refuses own shots and has nothing to evict without other projectiles', () => {
    for (let i = 0; i < 12; i++) registerProjectile('own');
    expect(liveProjectileCount()).toBe(12);
    expect(canAdmitOther(10)).toBe(false);
    expect(otherOverflow(10)).toBe(0);
  });

  it('reports how many other projectiles to evict', () => {
    for (let i = 0; i < 9; i++) registerProjectile('other');
    for (let i = 0; i < 3; i++) registerProjectile('own');
    expect(otherOverflow(10)).toBe(2);
    expect(otherOverflow(60)).toBe(0);
    expect(canAdmitOther(60)).toBe(true);
  });

  it('release lowers the count and never goes negative', () => {
    registerProjectile('boss');
    releaseProjectile('boss');
    releaseProjectile('boss');
    expect(liveProjectileCount()).toBe(0);
  });
});
