import { useEffect, useState } from 'react';
import { useGameState } from '../stores/useGameState';

/**
 * Seconds left in the Simple auto-reveal countdown (3, 2, 1), or null when
 * there is none. Only meaningful during 'battle' (D-23); the countdown is
 * anchored to the client clock at receipt (see estimation:reveal_countdown).
 */
export function useRevealCountdown(): number | null {
  const phase = useGameState((s) => s.currentLobby?.gamePhase);
  const countdown = useGameState((s) => s.currentLobby?.revealCountdown);
  const [now, setNow] = useState(() => Date.now());
  const active = phase === 'battle' && !!countdown;

  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [active, countdown]);

  if (!active || !countdown) return null;
  const remainingMs = countdown.startedAt + countdown.durationMs - now;
  return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : null;
}
