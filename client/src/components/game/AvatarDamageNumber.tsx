import { useCallback } from 'react';
import { useGameState, type PendingDamageEvent } from '@/lib/stores/useGameState';
import { FloatingDamage } from './FloatingDamage';

/** One damage or heal number over an avatar; clears its store entry when the float ends. */
export function AvatarDamageNumber({ evt, x, y = -84 }: { evt: PendingDamageEvent; x: number; y?: number }) {
  const clearPendingDamage = useGameState(s => s.clearPendingDamage);
  // Stable per event: FloatingDamage restarts its timer when onComplete changes.
  const handleDone = useCallback(() => clearPendingDamage(evt.id), [clearPendingDamage, evt.id]);
  return (
    <FloatingDamage
      amount={evt.amount}
      type={evt.type === 'heal' ? 'heal' : 'damage'}
      centered
      startPosition={{ x, y }}
      onComplete={handleDone}
    />
  );
}
