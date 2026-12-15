import { SocketRateLimiter, type RateLimitConfig } from './middleware/socketRateLimiter.js';

/**
 * Cap on cosmetic player_projectile relays per socket. Deliberately separate from
 * WS_RATE_LIMITS: that path emits a game_error toast, but a refused projectile
 * relay is dropped silently (attack_boss carries the damage, not this event).
 */
export const PROJECTILE_RELAY_LIMIT: RateLimitConfig = { capacity: 8, refillPerSec: 8 };

export function createProjectileRelayLimiter(): SocketRateLimiter {
  return new SocketRateLimiter({ player_projectile: PROJECTILE_RELAY_LIMIT });
}
