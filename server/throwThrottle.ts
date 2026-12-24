import { SocketRateLimiter, type RateLimitConfig } from './middleware/socketRateLimiter.js';

/**
 * Per-socket flood caps for throwing (Phase 58). Like the projectile relay, and
 * unlike WS_RATE_LIMITS, a refusal is silent: no game_error toast.
 * ThrowManager's own cooldown and limits still apply behind these.
 */
export const THROW_LIMIT: RateLimitConfig = { capacity: 3, refillPerSec: 2 };

/**
 * Loose on purpose: a dropped preference would leave the server disagreeing with
 * the player's switch.
 */
export const THROW_PREFERENCE_LIMIT: RateLimitConfig = { capacity: 10, refillPerSec: 5 };

export function createThrowLimiter(): SocketRateLimiter {
  return new SocketRateLimiter({
    throw_item: THROW_LIMIT,
    set_throw_preference: THROW_PREFERENCE_LIMIT,
  });
}
