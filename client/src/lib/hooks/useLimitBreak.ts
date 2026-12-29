import { useGameState } from '@/lib/stores/useGameState';

/** What the team attack countdown shows, for the desktop overlay and the phone's. Null without one. */
export function useLimitBreak() {
  const countdown = useGameState((state) => state.countdown);

  // Nothing during a gap between the last second and the strike.
  if (!countdown || (!countdown.active && countdown.remainingSeconds > 0)) return null;

  const { active, remainingSeconds, multiplier } = countdown;
  return {
    active,
    remainingSeconds,
    count: active ? remainingSeconds : 'STRIKE!',
    multiplier: `${multiplier.toFixed(1)}x`,
    /** The multiplier is falling fast. */
    dropping: active && remainingSeconds <= 3,
  };
}
