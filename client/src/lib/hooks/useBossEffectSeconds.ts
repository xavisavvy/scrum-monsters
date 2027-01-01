import { useEffect, useState } from 'react';
import { useGameState, BOSS_EFFECT_KEY, type ActiveEffectState } from '@/lib/stores/useGameState';

const TICK_MS = 250;

/** The sentence a screen reader hears when a boss effect starts, from its full length. */
export const BOSS_EFFECT_SPOKEN = {
  attack_slow: (seconds: number) => `Boss slowed for ${seconds} seconds`,
  exposed: (seconds: number, percent: number) =>
    `Boss exposed for ${seconds} seconds. It takes ${percent}% more damage.`,
};

export interface BossEffect {
  /** Whole seconds left, rounded up. */
  secondsLeft: number;
  durationMs: number;
  value: number;
}

/** The boss's live `effectType` effect, or null once it ends or the boss is defeated. */
export function useBossEffect(effectType: ActiveEffectState['effectType']): BossEffect | null {
  const effect = useGameState(s =>
    s.activeEffects[BOSS_EFFECT_KEY]?.find(e => e.effectType === effectType),
  );
  const defeated = useGameState(s => !!s.currentLobby?.boss?.defeated);
  const [, setNow] = useState(0);

  // Tick only while the effect is live (T-60-11).
  useEffect(() => {
    if (!effect || defeated || effect.expiresAt <= Date.now()) return;
    setNow(Date.now());
    const id = setInterval(() => {
      setNow(Date.now());
      if (effect.expiresAt <= Date.now()) clearInterval(id);
    }, TICK_MS);
    return () => clearInterval(id);
  }, [effect, defeated]);

  // Read here, not from the last tick, which may be from the effect before a recast.
  const now = Date.now();
  return effect && !defeated && effect.expiresAt > now
    ? {
        secondsLeft: Math.ceil((effect.expiresAt - now) / 1000),
        durationMs: effect.durationMs,
        value: effect.value,
      }
    : null;
}
