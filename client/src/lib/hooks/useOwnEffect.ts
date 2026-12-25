import { useEffect, useState } from 'react';
import { useGameState, type ActiveEffectState } from '@/lib/stores/useGameState';
import type { PlayerDebuffType } from '@shared/abilityTypes';

const TICK_MS = 250;

export interface OwnEffect {
  active: boolean;
  /** Whole seconds left, rounded up; 0 when the effect isn't live. */
  secondsLeft: number;
  /** The effect's value: the damage penalty for Drained. */
  percent: number;
}

const wholeSecondsLeft = (effect: ActiveEffectState | undefined) =>
  effect ? Math.max(0, Math.ceil((effect.expiresAt - Date.now()) / 1000)) : 0;

/** Whether the current player has a live `type` effect right now, for event handlers. */
export function isOwnEffectLive(type: PlayerDebuffType): boolean {
  const { currentPlayer, activeEffects } = useGameState.getState();
  if (!currentPlayer) return false;
  return wholeSecondsLeft(activeEffects[currentPlayer.id]?.find(e => e.effectType === type)) > 0;
}

/** The current player's `type` effect, re-rendering once per second while it is live. */
export function useOwnEffect(type: PlayerDebuffType): OwnEffect {
  const playerId = useGameState(s => s.currentPlayer?.id);
  const effect = useGameState(s =>
    playerId ? s.activeEffects[playerId]?.find(e => e.effectType === type) : undefined,
  );
  const [, setTickedSeconds] = useState(0);
  const secondsLeft = wholeSecondsLeft(effect);

  useEffect(() => {
    let left = wholeSecondsLeft(effect);
    setTickedSeconds(left);
    if (left === 0) return;
    const id = setInterval(() => {
      left = wholeSecondsLeft(effect);
      setTickedSeconds(left);
      if (left === 0) clearInterval(id);
    }, TICK_MS);
    return () => clearInterval(id);
  }, [effect]);

  return { active: secondsLeft > 0, secondsLeft, percent: effect?.value ?? 0 };
}
