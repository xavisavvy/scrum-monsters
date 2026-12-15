/**
 * Module-level registry of live on-screen projectiles, by kind.
 *
 * Own shots (they fire attack_boss on landing) and boss ring projectiles are
 * never refused. Other players' cosmetic shots are admitted only while the
 * total stays under the quality budget, and are evicted first on overflow.
 * No React: ProjectileSystem calls this from effects and its rAF loop.
 */
export type ProjectileKind = 'own' | 'boss' | 'other';

const counts: Record<ProjectileKind, number> = { own: 0, boss: 0, other: 0 };

export function registerProjectile(kind: ProjectileKind): void {
  counts[kind] += 1;
}

export function releaseProjectile(kind: ProjectileKind): void {
  counts[kind] = Math.max(0, counts[kind] - 1);
}

export function liveProjectileCount(): number {
  return counts.own + counts.boss + counts.other;
}

/** True when another player's cosmetic projectile may be added. */
export function canAdmitOther(maxProjectiles: number): boolean {
  return liveProjectileCount() < maxProjectiles;
}

/** How many 'other' projectiles must be evicted now to get back under the cap. */
export function otherOverflow(maxProjectiles: number): number {
  const over = liveProjectileCount() - maxProjectiles;
  if (over <= 0) return 0;
  return Math.min(over, counts.other);
}

export function resetProjectileBudgetForTests(): void {
  counts.own = 0;
  counts.boss = 0;
  counts.other = 0;
}
