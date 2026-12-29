import { useEffect, useState } from 'react';
import { useGameState } from '@/lib/stores/useGameState';

/**
 * Milliseconds left to vote, or null when the timer is off, not running or the
 * phase is not 'battle'. Updates once a second.
 */
export function useVotingTimeLeft(): number | null {
  const currentTimer = useGameState(s => s.currentLobby?.currentTimer);
  const gamePhase = useGameState(s => s.currentLobby?.gamePhase);
  const timerEnabled = useGameState(s => s.currentLobby?.timerSettings?.enabled);
  const [remainingTime, setRemainingTime] = useState<number | null>(null);

  useEffect(() => {
    if (!currentTimer?.isActive || gamePhase !== 'battle') {
      setRemainingTime(null);
      return;
    }

    const updateTimer = () => {
      const elapsed = Date.now() - currentTimer.startedAt;
      const remaining = currentTimer.durationMs - elapsed;
      // startedAt is in the future while a new boss is introduced (D-15).
      setRemainingTime(Math.min(currentTimer.durationMs, Math.max(0, remaining)));
    };

    // Update immediately
    updateTimer();

    // Update every second
    const interval = setInterval(updateTimer, 1000);

    return () => clearInterval(interval);
  }, [currentTimer, gamePhase]);

  if (!timerEnabled || gamePhase !== 'battle') return null;
  return remainingTime;
}

/** `4:12`, `0:29`. */
export function formatTimeLeft(ms: number): string {
  const minutes = Math.floor(ms / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}
