/**
 * The decisions behind boss mechanics (Phase 59 D-23).
 *
 * Plain values in, plain values out: nothing here holds a CombatManager, reads the
 * clock or rolls its own dice. Callers pass the elapsed time and the random source,
 * so every rule can be tested without starting a fight.
 */

import { BOSS_BEHAVIORS } from './boss-definitions';
import type { BossBehavior, PhaseOutConfig } from './types';

export type PhaseOutState = 'solid' | 'warning' | 'out';

export interface PhaseOutMoment {
  state: PhaseOutState;
  /** Time until the state next changes. */
  remainingMs: number;
}

/**
 * Where a boss is in its phase-out cycle. Each period runs solid, then warning, then
 * out, with half-open windows. This is the only source of truth for misses: timers
 * only announce, so a late one can't leave the boss unhittable (D-02).
 */
export function phaseOutAt(cfg: PhaseOutConfig, elapsedMs: number): PhaseOutMoment {
  const { periodMs, warnMs, durationMs } = cfg;
  const warningStart = periodMs - warnMs - durationMs;
  const outStart = periodMs - durationMs;

  // Before the cycle starts the boss is solid until the first warning.
  if (elapsedMs < 0) return { state: 'solid', remainingMs: warningStart - elapsedMs };

  const time = elapsedMs % periodMs;
  if (time < warningStart) return { state: 'solid', remainingMs: warningStart - time };
  if (time < outStart) return { state: 'warning', remainingMs: outStart - time };
  return { state: 'out', remainingMs: periodMs - time };
}

/** Whether a hit warned now, landing after `delayMs`, would arrive while the boss is out. */
export function landsInWindow(cfg: PhaseOutConfig, elapsedMs: number, delayMs: number): boolean {
  return phaseOutAt(cfg, elapsedMs + delayMs).state === 'out';
}

/**
 * Random targets for a debuff, taken only from players who don't already have it.
 * With 2 or more fighting, at least one of them is always left without it, counting
 * the debuffs already running (D-07). A lone player can be picked.
 */
export function pickDebuffTargets(
  fightingIds: readonly string[],
  silencedIds: ReadonlySet<string>,
  count: number,
  rng: () => number,
): string[] {
  const candidates = fightingIds.filter((id) => !silencedIds.has(id));
  const limit = fightingIds.length >= 2 ? candidates.length - 1 : candidates.length;
  const picks = Math.max(0, Math.min(count, limit));

  // Partial Fisher-Yates: one roll per target picked.
  for (let i = 0; i < picks; i++) {
    const j = i + Math.floor(rng() * (candidates.length - i));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  return candidates.slice(0, picks);
}

/** Damage left after a drain of `percent`, rounded down. Applied before any crit. */
export function applyDrain(rawDamage: number, percent: number): number {
  return Math.floor((rawDamage * (100 - percent)) / 100);
}

export interface PickBossOptions {
  /** 1 for the session's first ticket. */
  ticketNumber: number;
  /** Sprite of the boss on the ticket before, so it isn't repeated (D-14). */
  previousSprite?: string;
  rng: () => number;
  /** Tests pass their own; the game uses the real registry. */
  registry?: Readonly<Record<string, BossBehavior>>;
}

/** The boss for a ticket: every unlocked, available boss has the same odds (D-12, D-13). */
export function pickBoss({
  ticketNumber,
  previousSprite,
  rng,
  registry = BOSS_BEHAVIORS,
}: PickBossOptions): BossBehavior {
  const unlocked = Object.values(registry).filter(
    (boss) => (boss.available ?? true) && ticketNumber >= (boss.unlockTicket ?? 1),
  );
  const fresh = unlocked.filter((boss) => boss.sprite !== previousSprite);
  // Repeating a boss beats having none.
  const candidates = fresh.length > 0 ? fresh : unlocked;
  if (candidates.length === 0) {
    throw new Error(`No boss is available for ticket ${ticketNumber}`);
  }
  return candidates[Math.floor(rng() * candidates.length)];
}
