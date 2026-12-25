/**
 * Turns a rejected combat action into feedback for the player who tried it.
 *
 * The socket wrapper in websocket.ts used to log every CombatError at debug
 * level and tell the client nothing, so a downed player could press attack
 * forever with no sign that anything was wrong (UAT bug #4). This decides
 * what, if anything, the player is told, and throttles it so a held or
 * mashed key does not flood them with the same message.
 */
import { CombatError, PlayerNotInCombatError, SILENCED_MESSAGE } from './errors/CombatErrors.js';

export interface CombatRejectionNotice {
  message: string;
  code: string;
}

/** How long the same rejection code stays quiet after it was last shown. */
export const COMBAT_REJECTION_THROTTLE_MS = 3000;

/**
 * The message for a rejected combat action, or null when the player should not
 * be told. COMBAT_NOT_ACTIVE stays silent: attack keys pressed while voting or
 * between levels are expected and harmless.
 */
export function describeCombatRejection(
  err: CombatError,
  actingPlayerId: string | undefined,
): CombatRejectionNotice | null {
  switch (err.code) {
    case 'COMBAT_NOT_ACTIVE':
      return null;

    case 'PLAYER_NOT_IN_COMBAT': {
      const { playerId, combatState } = err as PlayerNotInCombatError;
      if (actingPlayerId && playerId !== actingPlayerId) {
        // The target of a heal or revive is the one who can't take it.
        return { code: err.code, message: "That teammate can't be helped right now." };
      }
      if (combatState === 'downed') {
        return { code: err.code, message: "You're down! You can't act until you're revived." };
      }
      if (combatState === 'ghost') {
        return { code: err.code, message: "You've been knocked out of this fight." };
      }
      return { code: err.code, message: "You're not in this fight." };
    }

    case 'NOT_HEALER_CLASS':
    case 'REVIVAL_NOT_ALLOWED':
      return { code: err.code, message: 'Only healer classes can do that.' };

    case 'PLAYER_SILENCED':
      return { code: err.code, message: SILENCED_MESSAGE };

    case 'INVALID_ATTACK':
      return { code: err.code, message: "You can't attack right now." };

    default:
      return { code: err.code, message: "That action isn't allowed right now." };
  }
}

/**
 * One per socket. Returns the notice to emit, or null when it should be
 * dropped (silent code, or the same code was shown within the throttle window).
 */
export function createCombatRejectionNotifier(now: () => number = Date.now) {
  const lastShownAt = new Map<string, number>();

  return (err: CombatError, actingPlayerId: string | undefined): CombatRejectionNotice | null => {
    const notice = describeCombatRejection(err, actingPlayerId);
    if (!notice) return null;

    const key = `${notice.code}:${notice.message}`;
    const t = now();
    const last = lastShownAt.get(key);
    if (last !== undefined && t - last < COMBAT_REJECTION_THROTTLE_MS) return null;

    lastShownAt.set(key, t);
    return notice;
  };
}
