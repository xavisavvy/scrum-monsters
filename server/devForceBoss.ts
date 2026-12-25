/**
 * Local-only boss override (Phase 59): DEV_FORCE_BOSS=<boss type> makes every
 * boss that one, so a walkthrough can start any boss on ticket 1.
 *
 * The environment check here is the security boundary. The value comes from the
 * server's environment only; no client message reaches it.
 */

import { BOSS_BEHAVIORS } from './domains/boss-ai/index.js';
import type { BossType } from '../shared/bossTypes.js';
import { gameLogger } from './logger.js';

export interface ForceBossEnv {
  NODE_ENV?: string;
  DEV_FORCE_BOSS?: string;
}

/**
 * Allowlist, not denylist: an unset or unexpected NODE_ENV on a deployed
 * server must fail closed.
 */
function isOverrideAllowed(nodeEnv: string | undefined): boolean {
  return nodeEnv === 'development' || nodeEnv === 'test';
}

export function getForcedBoss(env: ForceBossEnv): BossType | null {
  const value = env.DEV_FORCE_BOSS;
  if (!isOverrideAllowed(env.NODE_ENV) || !value) return null;
  // Own properties only: "__proto__" and "toString" are not bosses.
  return Object.prototype.hasOwnProperty.call(BOSS_BEHAVIORS, value) ? (value as BossType) : null;
}

/** Values already logged, so a game doesn't repeat the line on every ticket. */
const logged = new Set<string>();

/** getForcedBoss, plus one log line per value: what was forced, or what was refused as unknown. */
export function resolveForcedBoss(env: ForceBossEnv): BossType | null {
  const forced = getForcedBoss(env);
  const value = env.DEV_FORCE_BOSS;
  if (!isOverrideAllowed(env.NODE_ENV) || !value || logged.has(value)) return forced;

  logged.add(value);
  if (forced) {
    gameLogger.info({ boss: forced }, 'DEV_FORCE_BOSS is forcing every boss');
  } else {
    gameLogger.warn({ value }, 'DEV_FORCE_BOSS names no boss; ignoring it');
  }
  return forced;
}
